"""
S-Pankki PDF statement parser.

Uses pdfplumber first, then regex fallback for row extraction.
"""
import re
import pdfplumber
from typing import List, Dict, Optional
from io import BytesIO
from datetime import datetime

# Period regex: dd.mm.yyyy - dd.mm.yyyy
PERIOD_REGEX = re.compile(
    r'(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})'
)

# Transaction row regex (fallback)
# Format: TXID (15-20 digits, optionally followed by " K") + space + A/space + ddmm + name + TAPNRO? + amount + +/-
# Amount can have thousands separator (space or dot) and decimal (comma)
# Amount must be at the end (with optional sign) to avoid matching middle columns
# The name pattern should stop before numeric columns (TAPNRO) that come before the amount
# We use a more restrictive pattern: name stops before a number followed by amount pattern
# Note: The sign is optional in the regex to catch transactions that might not have it
# Updated to handle TXID with optional " K" suffix (e.g., "221019395370960551 K")
ROW_REGEX = re.compile(
    r'(?P<txid>\d{15,20})(?:\s+K)?\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*(?P<sign>[+-])?\s*$'
)

# Additional regex to extract amount more precisely, avoiding TAPNRO/row number columns
# This pattern looks for the rightmost valid amount pattern (with comma and two decimals)
# and optionally a sign. It should be at the end of the line.
AMOUNT_EXTRACTION_REGEX = re.compile(
    r'(\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?\s*$'
)

# Pattern to find all amount-like patterns in a string (for validation)
# This pattern looks for amounts that are clearly separated (word boundaries or end of line)
ALL_AMOUNT_PATTERNS = re.compile(
    r'(?:^|\s)(\d{1,3}(?:[\s.]\d{3})*,\d{2})(?:\s|$|[+-])'
)

# Strict pattern: Amount must be at the end, followed by sign or end of line
# This is the most reliable pattern to avoid TAPNRO
# Pattern matches: 1-3 digits, then optionally groups of separator+3digits (for thousands), comma, 2 decimals
# Examples: "250,00", "1.000,00", "2.500,00", "1 234,56"
STRICT_AMOUNT_END = re.compile(
    r'(\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])\s*$'
)

# Alternative pattern for amounts without sign at end (less common)
STRICT_AMOUNT_NO_SIGN = re.compile(
    r'(\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*$'
)


def normalize_amount_fi(amount_str: str, sign: Optional[str] = None) -> float:
    """
    Normalize Finnish amount string to number.
    Handles Finnish format: thousands separator (space or dot), decimal (comma).
    Examples: "2.192,22" = 2192.22, "1 234,56" = 1234.56
    """
    # Remove spaces and NBSP (thousands separator)
    cleaned = amount_str.replace(' ', '').replace('\u00A0', '').strip()

    # Handle dot as thousands separator
    # If there's a comma (decimal separator), dots before it are thousands separators
    if ',' in cleaned:
        # Split by comma: "2.192,22" -> ["2.192", "22"]
        parts = cleaned.split(',')
        if len(parts) == 2:
            # Remove dots from the integer part (thousands separator)
            integer_part = parts[0].replace('.', '')
            decimal_part = parts[1]
            # Reconstruct as "2192.22"
            normalized = f'{integer_part}.{decimal_part}'
        else:
            # Fallback: just replace comma with dot
            normalized = cleaned.replace(',', '.')
    else:
        # No comma - might be integer or already normalized
        # Remove dots (could be thousands separator)
        normalized = cleaned.replace('.', '')

    # Parse as float
    value = float(normalized)

    # Apply sign
    if sign == '-':
        return -value
    return value


def date_from_ddmm(ddmm: str, year: int) -> str:
    """
    Convert compact ddmm date + year to ISO date.
    """
    if len(ddmm) != 4:
        raise ValueError(f'Invalid ddmm format: {ddmm}')

    day = int(ddmm[0:2])
    month = int(ddmm[2:4])

    if day < 1 or day > 31 or month < 1 or month > 12:
        raise ValueError(f'Invalid date values: day={day}, month={month}')

    return f'{year}-{month:02d}-{day:02d}'


def parse_period(text: str) -> Optional[Dict[str, str]]:
    """
    Parse period from header text.
    Returns {'start': 'yyyy-mm-dd', 'end': 'yyyy-mm-dd'} or None.
    """
    match = PERIOD_REGEX.search(text)
    if not match:
        return None

    d1, m1, y1, d2, m2, y2 = match.groups()

    def format_date(day: str, month: str, year: str) -> str:
        return f'{year}-{int(month):02d}-{int(day):02d}'

    return {
        'start': format_date(d1, m1, y1),
        'end': format_date(d2, m2, y2),
    }


def parse_rows_pdfplumber(page) -> List[Dict]:
    """
    Extract transaction rows using pdfplumber table extraction.
    S-Pankki-specific: includes amount cleanup to handle extra columns.
    """
    transactions = []
    tables = page.extract_tables()

    for table in tables:
        for row in table:
            if not row or len(row) < 4:
                continue

            # Try to identify transaction rows
            # S-Pankki format varies, but typically has: TXID, date, name, amount
            row_text = ' '.join(str(cell) if cell else '' for cell in row).strip()
            if not row_text or len(row_text) < 10:
                continue

            # Try regex match on the row
            # Also try matching without requiring sign at end (some transactions might not have it)
            match = ROW_REGEX.search(row_text)
            if not match:
                # Try without requiring sign - some transactions might not have explicit sign
                # Pattern: TXID (with optional " K") + date + name + amount (sign optional)
                alt_pattern = re.compile(
                    r'(?P<txid>\d{15,20})(?:\s+K)?\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*$'
                )
                match = alt_pattern.search(row_text)
            
            # If still no match, try a more lenient pattern that might catch salary transactions
            # Pattern: TXID + date + name (flexible) + amount (anywhere in line)
            if not match:
                lenient_pattern = re.compile(
                    r'(?P<txid>\d{15,20})\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})'
                )
                match = lenient_pattern.search(row_text)
            
            if match:
                txid = match.group('txid')
                ddmm = match.group('dd') + match.group('mm')
                name = match.group('name').strip()
                amount_str = match.group('amount')
                sign = match.group('sign') or '+'
                
                # HARD FIX: Extract amount ONLY from the end of line, after sign
                # This prevents any TAPNRO/row number from being appended
                # Pattern: amount must be at the very end, followed by +/- sign
                # Handles amounts >= 1000 with thousands separators (e.g., "1.000,00", "2.500,00")
                amount_str = None
                sign = '+'
                
                # Try strict pattern first: amount at end with sign
                strict_match = STRICT_AMOUNT_END.search(row_text)
                if strict_match:
                    amount_str = strict_match.group(1)
                    sign = strict_match.group(2)
                else:
                    # Fallback: amount at end without sign
                    no_sign_match = STRICT_AMOUNT_NO_SIGN.search(row_text)
                    if no_sign_match:
                        amount_str = no_sign_match.group(1)
                        # Try to find sign before the amount
                        before_amount = row_text[:no_sign_match.start()]
                        sign_match = re.search(r'([+-])\s*$', before_amount)
                        if sign_match:
                            sign = sign_match.group(1)
                    else:
                        # Last resort: find all amount patterns and take the rightmost
                        # This handles cases where the pattern might not match perfectly
                        all_matches = re.finditer(r'(\d{1,3}(?:[\s.]\d{3})*,\d{2})', row_text)
                        matches_list = list(all_matches)
                        if matches_list:
                            # Take the last match (rightmost) - this is the actual transaction amount
                            last_match = matches_list[-1]
                            amount_str = last_match.group(1)
                            # Check if there's a sign after it
                            after_pos = last_match.end()
                            remaining = row_text[after_pos:].strip()
                            if remaining.startswith('+') or remaining.startswith('-'):
                                sign = remaining[0]
                            else:
                                # Try to find sign before the amount
                                before_pos = last_match.start()
                                before_text = row_text[:before_pos].rstrip()
                                sign_before = re.search(r'([+-])\s*$', before_text)
                                if sign_before:
                                    sign = sign_before.group(1)
                
                # If still no amount found, use the original regex match (shouldn't happen)
                if not amount_str:
                    amount_str = match.group('amount')
                    sign = match.group('sign') or '+'
                
                # HARD STOP: Validate amount is clean (no TAPNRO prefix)
                # Split by spaces and take only the part with comma (the actual amount)
                amount_clean = amount_str.strip() if amount_str else ''
                
                # If amount has spaces, it might have TAPNRO prefix - extract only the comma part
                if ' ' in amount_clean and ',' in amount_clean:
                    # Split and find the part with comma
                    parts = amount_clean.split()
                    for part in reversed(parts):
                        if ',' in part and re.match(r'^\d.*,\d{2}$', part):
                            amount_clean = part
                            break
                
                # Normalize thousands separators
                if ',' in amount_clean:
                    parts = amount_clean.split(',')
                    if len(parts) == 2:
                        integer_part = parts[0].replace('.', '').replace(' ', '').replace('\u00A0', '')
                        decimal_part = parts[1].strip()
                        amount_clean = f'{integer_part},{decimal_part}'
                    else:
                        # Multiple commas - take the rightmost valid amount
                        parts_with_comma = [p for p in amount_clean.split() if ',' in p and re.match(r'^\d.*,\d{2}$', p)]
                        if parts_with_comma:
                            amount_clean = parts_with_comma[-1]

                transactions.append({
                    'txid': txid,
                    'ddmm': ddmm,
                    'name': name,
                    'amount_str': amount_clean,
                    'sign': sign,
                    'source_line': row_text,
                })

    return transactions


def parse_rows_regex(text: str) -> List[Dict]:
    """
    Extract transaction rows using regex fallback.
    S-Pankki-specific: uses S-Pankki row format regex.
    Handles multi-line transactions where description continues on next lines.
    """
    transactions = []
    lines = text.split('\n')
    
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        
        # Debug: Log lines containing transaction keywords to understand the format
        transaction_keywords_debug = ['OULUN', 'YLIOPISTO', 'DELIVERY HERO', 'PALKKA', 'HERO FINLAND', 'DELIVERY', 'TALLETUS', 'NOSTO']
        if any(keyword in line.upper() for keyword in transaction_keywords_debug):
            print(f'DEBUG: Found transaction line with keyword: {line[:200]}')
            
        # Try to match transaction pattern on this line
        # Also try without requiring sign - some transactions might not have explicit sign
        match = ROW_REGEX.search(line)
        if not match:
            # Try alternative pattern without sign requirement (with optional " K" suffix)
            alt_pattern = re.compile(
                r'(?P<txid>\d{15,20})(?:\s+K)?\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*$'
            )
            match = alt_pattern.search(line)
        
        # If still no match, try a more lenient pattern that might catch salary transactions
        # Pattern: TXID (with optional " K") + date + name (flexible) + amount (anywhere in line)
        if not match:
            lenient_pattern = re.compile(
                r'(?P<txid>\d{15,20})(?:\s+K)?\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})'
            )
            match = lenient_pattern.search(line)
            if match:
                print(f'DEBUG: Lenient pattern matched: {line[:150]}')
        
        # Try pattern for TALLETUS/NOSTO transactions (deposit/withdrawal)
        # These might have a different format - date might come right after TXID without "A"
        if not match:
            # Pattern 1: TXID K + date (ddmm) + TALLETUS/NOSTO + amount
            talletus_pattern1 = re.compile(
                r'(?P<txid>\d{15,20})(?:\s+K)?\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?TALLETUS.*?|.*?NOSTO.*?)\s*(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?'
            )
            match = talletus_pattern1.search(line)
            if match:
                print(f'DEBUG: TALLETUS/NOSTO pattern 1 matched: {line[:150]}')
            
            # Pattern 2: TXID K + space + date (ddmm) + TALLETUS/NOSTO + amount (without "A")
            if not match:
                talletus_pattern2 = re.compile(
                    r'(?P<txid>\d{15,20})(?:\s+K)?\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?(?:TALLETUS|NOSTO).*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?'
                )
                match = talletus_pattern2.search(line)
                if match:
                    print(f'DEBUG: TALLETUS/NOSTO pattern 2 matched: {line[:150]}')
        
        # If still no match, try an even more lenient pattern that might catch transactions
        # where the date might be embedded in TXID or missing
        # Pattern: TXID + name (with OULUN/YLIOPISTO or PALKKA/salary keywords or TALLETUS/NOSTO) + amount
        very_lenient_match = None
        salary_keywords = ['OULUN', 'YLIOPISTO', 'DELIVERY HERO', 'PALKKA', 'HERO FINLAND', 'DELIVERY', 'TALLETUS', 'NOSTO']
        has_salary_keyword = any(keyword in line.upper() for keyword in salary_keywords)
        
        if not match and has_salary_keyword:
            print(f'DEBUG: Trying very lenient pattern for salary transaction: {line[:150]}')
            # Try pattern: TXID (with optional " K") + optional space + optional number + name + amount
            # This handles cases like: "240610390006829139 1006 DELIVERY HERO FINLAND LOGISTICS 4 946,39+"
            # First try with keyword in name
            very_lenient_pattern = re.compile(
                r'(?P<txid>\d{15,20})(?:\s+K)?\s+(?P<name>.*?(?:' + '|'.join(salary_keywords) + r').*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?'
            )
            very_lenient_match = very_lenient_pattern.search(line)
            if very_lenient_match:
                print(f'DEBUG: Very lenient pattern matched (with keyword in name)')
            
            # If that doesn't work, try an even more flexible pattern
            # Pattern: TXID (with optional " K") + any text + amount (for salary transactions ending with amount)
            if not very_lenient_match:
                print(f'DEBUG: First pattern failed, trying ultra lenient pattern')
                # Remove $ anchor to allow trailing content after amount
                ultra_lenient_pattern = re.compile(
                    r'(?P<txid>\d{15,20})(?:\s+K)?\s+(?P<name>.*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?'
                )
                ultra_match = ultra_lenient_pattern.search(line)
                if ultra_match:
                    name_check = ultra_match.group('name').upper()
                    # Check if amount is at the end or near the end (within last 20 chars)
                    amount_pos = ultra_match.end()
                    remaining_chars = len(line) - amount_pos
                    
                    if any(keyword in name_check for keyword in salary_keywords):
                        print(f'DEBUG: Ultra lenient pattern matched with keyword in name, remaining chars: {remaining_chars}')
                        very_lenient_match = ultra_match
                    elif has_salary_keyword and remaining_chars <= 20:
                        # If the line contains salary keywords anywhere and amount is near the end, use it
                        print(f'DEBUG: Ultra lenient pattern matched - line contains salary keyword, remaining chars: {remaining_chars}')
                        very_lenient_match = ultra_match
                    else:
                        print(f'DEBUG: Ultra lenient pattern matched but rejected: keyword in name={any(keyword in name_check for keyword in salary_keywords)}, has_keyword={has_salary_keyword}, remaining_chars={remaining_chars}')
                else:
                    print(f'DEBUG: Ultra lenient pattern did not match at all')
            if very_lenient_match:
                # Extract date from TXID if possible, or use a default
                txid = very_lenient_match.group('txid')
                ddmm = None
                
                # Try to extract date from TXID
                # Format might be: YYMMDD... or DDMMYY... or other
                if len(txid) >= 6:
                    try:
                        # Try DDMMYY format (first 6 digits: 240610 = 24/06/10 = June 24, 2010)
                        # But more likely it's: 240610 = 24/06/10 = June 24, 2024? (assuming 24 is year)
                        # Actually, let's try: 240610 = 24/06/10 = 24th day, 06th month, 10th year?
                        # More likely: 240610 = 24/06/10 = dd=24, mm=06, and we need to figure out year
                        
                        # Try DDMM format first (most common in S-Pankki TXIDs)
                        dd = int(txid[:2])
                        mm = int(txid[2:4])
                        if 1 <= dd <= 31 and 1 <= mm <= 12:
                            ddmm = f'{dd:02d}{mm:02d}'
                        else:
                            # Try YYMMDD format
                            yy = int(txid[:2])
                            mm = int(txid[2:4])
                            dd = int(txid[4:6])
                            if 1 <= mm <= 12 and 1 <= dd <= 31:
                                # Create ddmm from YYMMDD
                                ddmm = f'{dd:02d}{mm:02d}'
                    except:
                        pass
                
                # If we couldn't extract date from TXID, try to find it in the line
                if not ddmm:
                    # Look for 4-digit date pattern (ddmm) in the line
                    date_match = re.search(r'\b(\d{2})(\d{2})\b', line)
                    if date_match:
                        potential_dd = int(date_match.group(1))
                        potential_mm = int(date_match.group(2))
                        if 1 <= potential_dd <= 31 and 1 <= potential_mm <= 12:
                            ddmm = date_match.group(1) + date_match.group(2)
                    else:
                        # Last resort: try to extract from TXID as DDMM (first 4 digits)
                        if len(txid) >= 4:
                            try:
                                dd = int(txid[:2])
                                mm = int(txid[2:4])
                                if 1 <= dd <= 31 and 1 <= mm <= 12:
                                    ddmm = f'{dd:02d}{mm:02d}'
                            except:
                                pass
                
                if not ddmm:
                    # Skip if we can't find a date
                    print(f'DEBUG: Could not extract date for transaction: {line[:100]}')
                    i += 1
                    continue
                
                # Use the very lenient match data
                name = very_lenient_match.group('name').strip()
                amount_str = very_lenient_match.group('amount')
                sign = very_lenient_match.group(4) or '+'
                
                # HARD FIX: Re-extract amount from the END of the line to avoid column numbers
                # This prevents numbers like "4" from being appended to "946,39"
                # Find the rightmost amount pattern in the line
                amount_str = None
                sign = '+'
                
                # Try strict pattern first: amount at end with sign
                strict_match = STRICT_AMOUNT_END.search(line)
                if strict_match:
                    amount_str = strict_match.group(1)
                    sign = strict_match.group(2)
                else:
                    # Fallback: amount at end without sign
                    no_sign_match = STRICT_AMOUNT_NO_SIGN.search(line)
                    if no_sign_match:
                        amount_str = no_sign_match.group(1)
                        # Try to find sign before the amount
                        before_amount = line[:no_sign_match.start()]
                        sign_match = re.search(r'([+-])\s*$', before_amount)
                        if sign_match:
                            sign = sign_match.group(1)
                    else:
                        # Last resort: find all amount patterns and take the rightmost
                        all_matches = re.finditer(r'(\d{1,3}(?:[\s.]\d{3})*,\d{2})', line)
                        matches_list = list(all_matches)
                        if matches_list:
                            # Take the last match (rightmost) - this is the actual transaction amount
                            last_match = matches_list[-1]
                            amount_str = last_match.group(1)
                            # Check if there's a sign after it
                            after_pos = last_match.end()
                            remaining = line[after_pos:].strip()
                            if remaining.startswith('+') or remaining.startswith('-'):
                                sign = remaining[0]
                            else:
                                # Try to find sign before the amount
                                before_pos = last_match.start()
                                before_text = line[:before_pos].rstrip()
                                sign_before = re.search(r'([+-])\s*$', before_text)
                                if sign_before:
                                    sign = sign_before.group(1)
                
                # If still no amount found, use the original regex match
                if not amount_str:
                    amount_str = very_lenient_match.group('amount')
                    sign = very_lenient_match.group(4) or '+'
                
                # Debug: Log the match
                print(f'DEBUG: Very lenient match for salary transaction: txid={txid}, ddmm={ddmm}, name={name[:50]}, amount={amount_str}, sign={sign}')
                
                # HARD STOP: Validate amount is clean (no TAPNRO/column number prefix)
                amount_clean = amount_str.strip() if amount_str else ''
                
                # If amount has spaces, extract only the comma part
                if ' ' in amount_clean and ',' in amount_clean:
                    parts = amount_clean.split()
                    for part in reversed(parts):
                        if ',' in part and re.match(r'^\d.*,\d{2}$', part):
                            amount_clean = part
                            break
                
                # Normalize thousands separators
                if ',' in amount_clean:
                    parts = amount_clean.split(',')
                    if len(parts) == 2:
                        integer_part = parts[0].replace('.', '').replace(' ', '').replace('\u00A0', '')
                        decimal_part = parts[1].strip()
                        amount_clean = f'{integer_part},{decimal_part}'
                    else:
                        # Multiple commas - take the rightmost valid amount
                        parts_with_comma = [p for p in amount_clean.split() if ',' in p and re.match(r'^\d.*,\d{2}$', p)]
                        if parts_with_comma:
                            amount_clean = parts_with_comma[-1]
                
                # Collect multi-line description
                full_name = name
                source_lines = [line]
                j = i + 1
                while j < len(lines):
                    next_line = lines[j].strip()
                    if not next_line:
                        j += 1
                        continue
                    if re.match(r'^\d{15,20}(?:\s+K)?\s+[A ]\s+\d{4}', next_line):
                        break
                    if re.search(r'\d{1,3}(?:[\s.]\d{3})*,\d{2}\s*[+-]?\s*$', next_line) and re.match(r'^\d{15,20}(?:\s+K)?', next_line):
                        break
                    full_name += ' ' + next_line
                    source_lines.append(next_line)
                    j += 1
                
                transactions.append({
                    'txid': txid,
                    'ddmm': ddmm,
                    'name': full_name.strip(),
                    'amount_str': amount_clean,
                    'sign': sign,
                    'source_line': '\n'.join(source_lines),
                })
                i = j
                continue
        
        if match:
            txid = match.group('txid')
            ddmm = match.group('dd') + match.group('mm')
            name = match.group('name').strip()
            amount_str = match.group('amount')
            sign = match.group('sign') or '+'
            
            # HARD FIX: Extract amount ONLY from the end of line, after sign
            # This prevents any TAPNRO/row number from being appended
            # Handles amounts >= 1000 with thousands separators (e.g., "1.000,00", "2.500,00")
            amount_str = None
            sign = '+'
            
            # Try strict pattern first: amount at end with sign
            strict_match = STRICT_AMOUNT_END.search(line)
            if strict_match:
                amount_str = strict_match.group(1)
                sign = strict_match.group(2)
            else:
                # Fallback: amount at end without sign
                no_sign_match = STRICT_AMOUNT_NO_SIGN.search(line)
                if no_sign_match:
                    amount_str = no_sign_match.group(1)
                    # Try to find sign before the amount
                    before_amount = line[:no_sign_match.start()]
                    sign_match = re.search(r'([+-])\s*$', before_amount)
                    if sign_match:
                        sign = sign_match.group(1)
                else:
                    # Last resort: find all amount patterns and take the rightmost
                    all_matches = re.finditer(r'(\d{1,3}(?:[\s.]\d{3})*,\d{2})', line)
                    matches_list = list(all_matches)
                    if matches_list:
                        # Take the last match (rightmost) - this is the actual transaction amount
                        last_match = matches_list[-1]
                        amount_str = last_match.group(1)
                        # Check if there's a sign after it
                        after_pos = last_match.end()
                        remaining = line[after_pos:].strip()
                        if remaining.startswith('+') or remaining.startswith('-'):
                            sign = remaining[0]
                        else:
                            # Try to find sign before the amount
                            before_pos = last_match.start()
                            before_text = line[:before_pos].rstrip()
                            sign_before = re.search(r'([+-])\s*$', before_text)
                            if sign_before:
                                sign = sign_before.group(1)
            
            # If still no amount found, use the original regex match (shouldn't happen)
            if not amount_str:
                amount_str = match.group('amount')
                sign = match.group('sign') or '+'
            
            # HARD STOP: Validate amount is clean (no TAPNRO prefix)
            amount_clean = amount_str.strip() if amount_str else ''
            
            # If amount has spaces, extract only the comma part
            if ' ' in amount_clean and ',' in amount_clean:
                parts = amount_clean.split()
                for part in reversed(parts):
                    if ',' in part and re.match(r'^\d.*,\d{2}$', part):
                        amount_clean = part
                        break
            
            # Normalize thousands separators
            if ',' in amount_clean:
                parts = amount_clean.split(',')
                if len(parts) == 2:
                    integer_part = parts[0].replace('.', '').replace(' ', '').replace('\u00A0', '')
                    decimal_part = parts[1].strip()
                    amount_clean = f'{integer_part},{decimal_part}'
                else:
                    parts_with_comma = [p for p in amount_clean.split() if ',' in p and re.match(r'^\d.*,\d{2}$', p)]
                    if parts_with_comma:
                        amount_clean = parts_with_comma[-1]
            
            # Collect multi-line description
            # Look ahead for continuation lines (lines that don't match transaction pattern)
            # and don't start with TXID pattern
            # This handles cases like salary transactions that span multiple lines
            full_name = name
            source_lines = [line]
            
            # Check next lines for continuation
            j = i + 1
            while j < len(lines):
                next_line = lines[j].strip()
                if not next_line:
                    j += 1
                    continue
                
                # Stop if next line looks like a new transaction (starts with TXID pattern, with optional " K")
                if re.match(r'^\d{15,20}(?:\s+K)?\s+[A ]\s+\d{4}', next_line):
                    break
                
                # Stop if next line has an amount pattern at the end AND starts with TXID (another transaction)
                if re.search(r'\d{1,3}(?:[\s.]\d{3})*,\d{2}\s*[+-]?\s*$', next_line):
                    if re.match(r'^\d{15,20}(?:\s+K)?', next_line):
                        # This is definitely a new transaction
                        break
                    # If it doesn't start with TXID, it might be part of the description
                    # Continue collecting (this handles cases where amount-like text appears in description)
                
                # Collect continuation lines (description, references, etc.)
                # Examples: "3107 PALKKA", "Palkka kaudelta 7/2025", "MAKSAJAN VIITE", etc.
                full_name += ' ' + next_line
                source_lines.append(next_line)
                j += 1
            
            i = j  # Skip processed lines
            
            transactions.append({
                'txid': txid,
                'ddmm': ddmm,
                'name': full_name.strip(),
                'amount_str': amount_clean,
                'sign': sign,
                'source_line': '\n'.join(source_lines),
            })
        else:
            i += 1

    return transactions


# OP Bank specific regex patterns
# Period format: "18 - 31 August 2025" or "18 - 31 August 2025"
OP_PERIOD_REGEX = re.compile(
    r'(\d{1,2})\s*-\s*(\d{1,2})\s+(\w+)\s+(\d{4})'
)

# OP transaction pattern: Date (dd.mm.yyyy or dd mm yyyy) + Amount (with +/-) + Description
# Examples: "18 Aug 2025" + "+100.00" + "BANK TRANSFER"
# Amount can be: "+100.00", "-100.00", "+2,192.22", "-454.87"
OP_TRANSACTION_REGEX = re.compile(
    r'(?P<day>\d{1,2})\s+(?P<month>\w+)\s+(?P<year>\d{4})\s+(?P<amount>[+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})\s+(?P<description>.*?)(?:\s+Filing number:|\s+Reference:|\s+Payee|$)'
)

# Alternative pattern for OP transactions in table format
# Pattern: Date + Amount + Description (more flexible)
OP_TRANSACTION_TABLE_REGEX = re.compile(
    r'(?P<date>\d{1,2}\s+\w+\s+\d{4})\s+(?P<amount>[+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})\s+(?P<description>.*?)(?:\s+Reference:|\s+Filing number:|\s+Payee|$)'
)

# Month name to number mapping
MONTH_NAMES = {
    'january': 1, 'february': 2, 'march': 3, 'april': 4, 'may': 5, 'june': 6,
    'july': 7, 'august': 8, 'september': 9, 'october': 10, 'november': 11, 'december': 12,
    'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
    'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12,
    # Finnish months
    'tammikuu': 1, 'helmikuu': 2, 'maaliskuu': 3, 'huhtikuu': 4, 'toukokuu': 5, 'kesäkuu': 6,
    'heinäkuu': 7, 'elokuu': 8, 'syyskuu': 9, 'lokakuu': 10, 'marraskuu': 11, 'joulukuu': 12,
    'tammi': 1, 'helmi': 2, 'maalis': 3, 'huhti': 4, 'touko': 5, 'kesä': 6,
    'heinä': 7, 'elo': 8, 'syys': 9, 'loka': 10, 'marras': 11, 'joulu': 12,
}


def parse_op_period(text: str) -> Optional[Dict[str, str]]:
    """
    Parse OP bank period from header text.
    Format: "18 - 31 August 2025" or "18-31 August 2025"
    Returns {'start': 'yyyy-mm-dd', 'end': 'yyyy-mm-dd'} or None.
    """
    match = OP_PERIOD_REGEX.search(text)
    if not match:
        return None
    
    start_day, end_day, month_name, year = match.groups()
    month_name_lower = month_name.lower()
    
    month_num = MONTH_NAMES.get(month_name_lower)
    if not month_num:
        return None
    
    try:
        start_day_int = int(start_day)
        end_day_int = int(end_day)
        year_int = int(year)
        
        return {
            'start': f'{year_int}-{month_num:02d}-{start_day_int:02d}',
            'end': f'{year_int}-{month_num:02d}-{end_day_int:02d}',
        }
    except ValueError:
        return None


def normalize_op_amount(amount_str: str) -> float:
    """
    Normalize OP bank amount string to number.
    OP uses: "+100.00", "-100.00", "+2,192.22", "-454.87"
    Note: OP uses comma as thousands separator and dot as decimal (opposite of S-Pankki!)
    Examples: "2,192.22" = 2192.22, "100.00" = 100.00
    """
    # Remove spaces
    cleaned = amount_str.replace(' ', '').replace('\u00A0', '').strip()
    
    # Extract sign
    sign = 1
    if cleaned.startswith('+'):
        cleaned = cleaned[1:]
        sign = 1
    elif cleaned.startswith('-'):
        cleaned = cleaned[1:]
        sign = -1
    
    # OP format: comma as thousands separator, dot as decimal
    # "2,192.22" -> 2192.22
    # "100.00" -> 100.00
    if ',' in cleaned and '.' in cleaned:
        # Has both comma and dot - comma is thousands, dot is decimal
        # "2,192.22" -> remove comma, keep dot
        cleaned = cleaned.replace(',', '')
    elif ',' in cleaned and '.' not in cleaned:
        # Only comma - might be decimal separator (unlikely in OP but handle it)
        # Check if it's at the end (decimal) or middle (thousands)
        parts = cleaned.split(',')
        if len(parts) == 2 and len(parts[1]) == 2:
            # Likely decimal: "100,00"
            cleaned = cleaned.replace(',', '.')
        else:
            # Likely thousands: "2,192" -> "2192"
            cleaned = cleaned.replace(',', '')
    
    # Parse as float
    try:
        value = float(cleaned)
        return value * sign
    except ValueError:
        return 0.0


def parse_op_date(date_str: str) -> Optional[str]:
    """
    Parse OP date string to ISO format.
    Format: "18 Aug 2025" or "18 August 2025"
    Returns 'yyyy-mm-dd' or None.
    """
    # Pattern: day month_name year
    date_pattern = re.compile(r'(\d{1,2})\s+(\w+)\s+(\d{4})')
    match = date_pattern.search(date_str)
    if not match:
        return None
    
    day, month_name, year = match.groups()
    month_name_lower = month_name.lower()
    
    month_num = MONTH_NAMES.get(month_name_lower)
    if not month_num:
        return None
    
    try:
        day_int = int(day)
        year_int = int(year)
        return f'{year_int}-{month_num:02d}-{day_int:02d}'
    except ValueError:
        return None


def parse_op_transactions_pdfplumber(page) -> List[Dict]:
    """
    Extract OP bank transaction rows using pdfplumber table extraction.
    """
    transactions = []
    tables = page.extract_tables()
    
    for table in tables:
        for row in table:
            if not row or len(row) < 3:
                continue
            
            # Join row cells into text
            row_text = ' '.join(str(cell) if cell else '' for cell in row).strip()
            if not row_text or len(row_text) < 10:
                continue
            
            # Skip header rows
            if any(keyword in row_text.upper() for keyword in ['ENTRY DATE', 'VALUE DATE', 'AMOUNT', 'DESCRIPTION', 'REFERENCE']):
                continue
            
            # Skip balance rows
            if 'Balance' in row_text and re.search(r'\d{1,2}\.\d{1,2}\.\d{4}', row_text):
                continue
            
            # Try to match OP transaction pattern
            # Pattern: Date + Amount + Description
            match = OP_TRANSACTION_TABLE_REGEX.search(row_text)
            if not match:
                # Try alternative: look for date pattern and amount pattern separately
                date_match = re.search(r'(\d{1,2}\s+\w+\s+\d{4})', row_text)
                amount_match = re.search(r'([+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})', row_text)
                
                if date_match and amount_match:
                    date_str = date_match.group(1)
                    amount_str = amount_match.group(1)
                    # Description is everything between date and amount, or after amount
                    date_pos = date_match.end()
                    amount_pos = amount_match.start()
                    description = row_text[date_pos:amount_pos].strip()
                    if not description:
                        description = row_text[amount_match.end():].strip()
                    
                    transactions.append({
                        'date_str': date_str,
                        'amount_str': amount_str,
                        'description': description,
                        'source_line': row_text,
                    })
                continue
            
            date_str = match.group('date')
            amount_str = match.group('amount')
            description = match.group('description').strip()
            
            transactions.append({
                'date_str': date_str,
                'amount_str': amount_str,
                'description': description,
                'source_line': row_text,
            })
    
    return transactions


def parse_op_transactions_regex(text: str) -> List[Dict]:
    """
    Extract OP bank transaction rows using regex fallback.
    """
    transactions = []
    lines = text.split('\n')
    
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        
        # Skip header rows
        if any(keyword in line.upper() for keyword in ['ENTRY DATE', 'VALUE DATE', 'AMOUNT', 'DESCRIPTION', 'REFERENCE', 'FILING NUMBER']):
            i += 1
            continue
        
        # Skip balance rows
        if 'Balance' in line and re.search(r'\d{1,2}\.\d{1,2}\.\d{4}', line):
            i += 1
            continue
        
        # Try to match OP transaction pattern
        match = OP_TRANSACTION_TABLE_REGEX.search(line)
        if not match:
            # Try alternative: look for date and amount separately
            date_match = re.search(r'(\d{1,2}\s+\w+\s+\d{4})', line)
            amount_match = re.search(r'([+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2})', line)
            
            if date_match and amount_match:
                date_str = date_match.group(1)
                amount_str = amount_match.group(1)
                # Description is everything between date and amount, or after amount
                date_pos = date_match.end()
                amount_pos = amount_match.start()
                description = line[date_pos:amount_pos].strip()
                if not description:
                    description = line[amount_match.end():].strip()
                
                # Collect multi-line description
                full_description = description
                j = i + 1
                while j < len(lines):
                    next_line = lines[j].strip()
                    if not next_line:
                        j += 1
                        continue
                    # Stop if next line looks like a new transaction
                    if re.search(r'\d{1,2}\s+\w+\s+\d{4}', next_line) and re.search(r'[+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}', next_line):
                        break
                    # Stop if next line has "Filing number" or "Reference" (end of transaction)
                    if 'Filing number' in next_line or 'Reference' in next_line or 'Payee' in next_line:
                        break
                    full_description += ' ' + next_line
                    j += 1
                
                transactions.append({
                    'date_str': date_str,
                    'amount_str': amount_str,
                    'description': full_description.strip(),
                    'source_line': '\n'.join(lines[i:j]),
                })
                i = j
                continue
            
            i += 1
            continue
        
        date_str = match.group('date')
        amount_str = match.group('amount')
        description = match.group('description').strip()
        
        # Collect multi-line description
        full_description = description
        j = i + 1
        while j < len(lines):
            next_line = lines[j].strip()
            if not next_line:
                j += 1
                continue
            # Stop if next line looks like a new transaction
            if re.search(r'\d{1,2}\s+\w+\s+\d{4}', next_line) and re.search(r'[+-]?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}', next_line):
                break
            # Stop if next line has "Filing number" or "Reference"
            if 'Filing number' in next_line or 'Reference' in next_line or 'Payee' in next_line:
                break
            full_description += ' ' + next_line
            j += 1
        
        transactions.append({
            'date_str': date_str,
            'amount_str': amount_str,
            'description': full_description.strip(),
            'source_line': '\n'.join(lines[i:j]),
        })
        i = j
    
    return transactions


def validate_op_statement(pdf_bytes: bytes) -> tuple:
    """
    Validate if PDF is actually an OP bank statement.
    Returns (is_valid, error_message)
    """
    # Create a new BytesIO for validation (don't reuse the one from parsing)
    pdf_io = BytesIO(pdf_bytes)
    
    try:
        pdf = pdfplumber.open(pdf_io)
    except Exception as e:
        error_msg = str(e)
        # Only return error for clearly invalid PDFs
        # For other errors, let the main parser handle it (it has better error messages)
        if "No /Root object" in error_msg or "Is this really a PDF" in error_msg:
            # This is clearly not a PDF, but let's be lenient and let the main parser confirm
            # The main parser will give a better error message
            return (True, None)
        elif "password" in error_msg.lower() or "encrypted" in error_msg.lower():
            return (False, "PDF is password protected. Please remove the password and try again.")
        # If we can't open it for validation, let the main parser handle the error
        # The main parser has better error handling and will provide more accurate messages
        return (True, None)
    
    try:
        with pdf:
            if len(pdf.pages) == 0:
                return (False, "PDF appears to be empty or invalid.")
            
            # Check first few pages for OP-specific markers
            op_markers = [
                'OP',
                'OP-POHJOLA',
                'OP-POHJOLA GROUP',
                'OP YRITYSPANKKI',
                'OP KOTIPANKKI',
                'OP-TILIOTE',
                'TILIOTE OP',
                'OP-TILI',
            ]
            
            # Also check for OP account number patterns (Finnish IBAN starts with FI)
            # OP account numbers often appear in specific formats
            op_account_patterns = [
                r'FI\d{2}\s*\d{4}\s*\d{4}\s*\d{4}',  # IBAN format
                r'OP\d{6,}',  # OP account number
            ]
            
            # Check for OP transaction patterns (date formats used by OP)
            op_date_patterns = [
                r'\d{1,2}\s*-\s*\d{1,2}\s+\w+\s+\d{4}',  # OP period format: "18 - 31 August 2025"
                r'\d{1,2}\.\d{1,2}\.\d{4}',  # OP date format: "18.08.2025"
            ]
            
            found_markers = []
            all_text = ""
            for page_num, page in enumerate(pdf.pages[:3]):  # Check first 3 pages
                page_text = page.extract_text() or ''
                page_text_upper = page_text.upper()
                all_text += page_text_upper + " "
                
                # Check for OP markers
                for marker in op_markers:
                    if marker in page_text_upper:
                        found_markers.append(marker)
                        break  # Found at least one marker
                
                # Check for OP account patterns
                for pattern in op_account_patterns:
                    if re.search(pattern, page_text, re.IGNORECASE):
                        found_markers.append('OP account number')
                        break
                
                # Check for OP date patterns
                for pattern in op_date_patterns:
                    if re.search(pattern, page_text):
                        found_markers.append('OP date pattern')
                        break
            
            # Get first page text for additional checks
            first_page_text = ""
            if len(pdf.pages) > 0:
                first_page_text = (pdf.pages[0].extract_text() or '').upper()
            
            # Check for S-Pankki markers, but only if they appear in header context
            # "SPANKKI" might appear in transaction descriptions in OP statements, so we need to be careful
            # Only flag as S-Pankki if we see strong S-Pankki indicators AND no strong OP indicators
            s_pankki_markers = ['S-PANKKI', 'SPANKKI', 'SÄÄSTÖPANKKI', 'S-PANKKI OYJ']
            has_s_pankki_marker = any(marker in first_page_text for marker in s_pankki_markers)
            
            # Check for strong OP indicators first
            has_op_structure = 'CURRENT ACCOUNT' in all_text and 'FOR PERIOD' in all_text
            has_op_account = bool(re.search(r'FI\d{2}\s*\d{4}\s*\d{4}\s*\d{4}\s*\d{2}', all_text))
            has_op_period = bool(re.search(r'\d{1,2}\s*-\s*\d{1,2}\s+\w+\s+\d{4}', all_text))
            
            # Only flag as S-Pankki if we have S-Pankki markers AND no strong OP indicators
            if has_s_pankki_marker and not (has_op_structure or has_op_account or has_op_period):
                # Check if S-Pankki marker appears in header area (first 1000 chars) - more likely to be actual bank name
                first_1000_chars = first_page_text[:1000]
                s_pankki_in_header = any(marker in first_1000_chars for marker in s_pankki_markers)
                if s_pankki_in_header:
                    return (False, "This appears to be an S-Pankki statement, not an OP statement. Please select 'S-Pankki' as the bank.")
            
            # Check for other common Finnish banks
            if 'NORDEA' in first_page_text:
                return (False, "This appears to be a Nordea statement, not an OP statement. Please select 'Nordea' as the bank.")
            if 'DANSKE' in first_page_text or 'DANSKE BANK' in first_page_text:
                return (False, "This appears to be a Danske Bank statement, not an OP statement. Please select 'Danske Bank' as the bank.")
            
            # If we found OP markers, it's likely an OP statement
            # But we need to be more strict - require at least one strong OP marker
            strong_op_markers = ['OP-POHJOLA', 'OP-POHJOLA GROUP', 'OP YRITYSPANKKI', 'OP KOTIPANKKI', 'OP-TILIOTE', 'TILIOTE OP']
            has_strong_marker = any(marker in all_text for marker in strong_op_markers)
            
            if found_markers:
                # If we have strong markers or multiple markers, it's definitely OP
                if has_strong_marker or len(found_markers) >= 2:
                    return (True, None)
                # If we only found "OP" (which is too generic), check for OP-specific patterns
                if 'OP' in all_text and ('OP account number' in found_markers or 'OP date pattern' in found_markers):
                    return (True, None)
                # If we only found "OP" without other indicators, be cautious
                if len(found_markers) == 1 and 'OP' in str(found_markers[0]):
                    # Check if "OP" appears in a banking context (not just random text)
                    if 'OP-TILI' in all_text or 'OP-TILIOTE' in all_text or re.search(r'OP\s+\d{6,}', all_text):
                        return (True, None)
            
            # If no OP markers found at all, it's definitely not an OP statement
            return (False, "This PDF does not appear to be an OP bank statement. Please ensure you've selected the correct bank and uploaded the correct file.")
            
    except Exception as e:
        # If validation fails, log but allow parsing to continue (better to try than to block)
        print(f"Warning: OP validation check failed: {str(e)}")
        import traceback
        print(f"Validation traceback: {traceback.format_exc()}")
        return (True, None)
    
    return (True, None)


def parse_op_statement(pdf_bytes: bytes) -> Dict:
    """
    Parse OP bank PDF statement.
    Returns {'period': {...}, 'transactions': [...]}
    """
    # Validate that this is actually an OP statement
    is_valid, error_msg = validate_op_statement(pdf_bytes)
    if not is_valid and error_msg:
        return {
            'transactions': [],
            'error': error_msg,
        }
    
    # Try to parse first, then validate if needed
    # This way valid PDFs that can't be validated won't be blocked
    pdf_io = BytesIO(pdf_bytes)
    period = None
    all_transactions = []

    # Check if file is empty first
    if len(pdf_bytes) == 0:
        print("ERROR OP Parser: PDF file is empty (0 bytes)")
        return {
            'transactions': [],
            'error': 'The uploaded file is empty. Please ensure the file was uploaded correctly and try again.',
        }
    
    # Check if file actually starts with PDF header first
    is_pdf_format = len(pdf_bytes) >= 4 and pdf_bytes[:4] == b'%PDF'
    
    # Debug logging
    print(f"DEBUG OP Parser: PDF file size: {len(pdf_bytes)} bytes")
    print(f"DEBUG OP Parser: PDF header check: {is_pdf_format} (first 4 bytes: {pdf_bytes[:4] if len(pdf_bytes) >= 4 else 'too short'})")
    
    try:
        pdf = pdfplumber.open(pdf_io)
    except Exception as e:
        error_msg = str(e)
        print(f"DEBUG OP Parser: pdfplumber.open() failed with error: {error_msg}")
        print(f"DEBUG OP Parser: is_pdf_format={is_pdf_format}, error contains 'No /Root'={'No /Root' in error_msg}, error contains 'Is this really'={'Is this really' in error_msg}")
        
        # If file has PDF header, it's a valid PDF - just can't be read by pdfplumber
        if is_pdf_format:
            # This is a valid PDF but pdfplumber can't read it
            # Don't say it's corrupted - say we can't parse it
            print(f"Warning: pdfplumber failed to open valid PDF: {error_msg}")
            # Clean up error message to remove words like "corrupted" that might be in pdfplumber's error
            clean_error = error_msg.replace('corrupted', 'unreadable').replace('Corrupted', 'Unreadable')
            return {
                'transactions': [],
                'error': f'This appears to be a valid PDF file, but we are unable to read it with our current parser. Error: {clean_error[:150]}. This may be due to the PDF format or structure. Please try:\n1. Re-downloading the statement from your bank\n2. Ensuring the PDF is not password-protected\n3. Checking if the PDF opens correctly in a PDF viewer\n\nIf the issue persists, the PDF format may not be fully compatible with our parser.',
            }
        
        # Only say "Invalid PDF" if it's clearly not a PDF file (no PDF header)
        # But even then, be cautious - if pdfplumber says it's not a PDF, it might still be valid
        if not is_pdf_format and ("No /Root object" in error_msg or "Is this really a PDF" in error_msg):
            return {
                'transactions': [],
                'error': 'This file does not appear to be a valid PDF document. Please ensure you are uploading a PDF file downloaded from your bank.',
            }
        elif "password" in error_msg.lower() or "encrypted" in error_msg.lower():
            return {
                'transactions': [],
                'error': 'PDF is password protected. Please remove the password and try again.',
            }
        else:
            # Unknown error - be cautious and don't say it's invalid
            print(f"Warning: pdfplumber failed to open file: {error_msg}")
            return {
                'transactions': [],
                'error': f'Unable to read this file. Error: {error_msg[:150]}. Please ensure this is a valid PDF file and try downloading it again from your bank.',
            }
    
    try:
        with pdf:
            # First pass: extract period from first page
            if len(pdf.pages) > 0:
                first_page = pdf.pages[0]
                first_text = first_page.extract_text() or ''

                # Try to find period (OP format)
                period = parse_op_period(first_text)

            # Extract transactions from all pages
            for page_num, page in enumerate(pdf.pages):
                page_text = page.extract_text() or ''

                # Try pdfplumber table extraction first
                pdfplumber_transactions = parse_op_transactions_pdfplumber(page)

                # Always try regex as well to catch any missed transactions
                regex_transactions = parse_op_transactions_regex(page_text)

                # Combine transactions, deduplicate by date+description+amount
                seen_signatures = set()

                # Add pdfplumber transactions
                for tx in pdfplumber_transactions:
                    sig = (tx.get('date_str', ''), tx.get('description', '').strip()[:50], tx.get('amount_str', ''))
                    seen_signatures.add(sig)

                # Add regex transactions that aren't duplicates
                for tx in regex_transactions:
                    sig = (tx.get('date_str', ''), tx.get('description', '').strip()[:50], tx.get('amount_str', ''))
                    if sig not in seen_signatures:
                        pdfplumber_transactions.append(tx)
                        seen_signatures.add(sig)

                all_transactions.extend(pdfplumber_transactions)
    except Exception as e:
        error_msg = str(e)
        # If we got here, the PDF was successfully opened, so it's not "Invalid PDF"
        # The error is in parsing/extracting content
        print(f"Error during OP PDF parsing: {error_msg}")
        import traceback
        print(f"OP parsing traceback: {traceback.format_exc()}")
        return {
            'transactions': [],
            'error': f'Error while parsing PDF content: {error_msg[:200]}. The PDF file appears to be valid, but we encountered an issue extracting transactions. Please try downloading the statement again from your bank.',
        }

    # Convert transactions to final format
    final_transactions = []
    for tx in all_transactions:
        try:
            # Validate required fields
            if not tx.get('date_str') or not tx.get('amount_str'):
                print(f'Skipping OP transaction with missing fields: date={tx.get("date_str")}, amount={tx.get("amount_str")}')
                continue

            date_iso = parse_op_date(tx['date_str'])
            if not date_iso:
                print(f'Skipping OP transaction with invalid date: {tx["date_str"]}')
                continue

            try:
                amount_eur = normalize_op_amount(tx['amount_str'])
            except Exception as amount_error:
                print(f'Skipping OP transaction with invalid amount: {tx["amount_str"]}, error: {amount_error}')
                continue

            # Extract merchant/payer from description if possible
            description = tx.get('description', '').strip()
            merchant = None
            # Try to extract merchant from common patterns
            # OP format often has: "BANK TRANSFER" from "NAME" or "SALARY" from "COMPANY"
            if ' from ' in description.lower():
                parts = description.split(' from ', 1)
                if len(parts) == 2:
                    merchant = parts[1].strip()
            elif ' to ' in description.lower():
                parts = description.split(' to ', 1)
                if len(parts) == 2:
                    merchant = parts[1].strip()

            final_transactions.append({
                'txid': None,  # OP statements may not have TXID in the same format
                'date': date_iso,
                'name': description,
                'description': description,
                'amount_eur': amount_eur,
                'currency': 'EUR',
                'merchant': merchant,
                'source_line': tx.get('source_line', ''),
            })
        except Exception as e:
            # Skip invalid transactions but log
            print(f'Skipping invalid OP transaction: {e}, tx data: {tx.get("description", "unknown")}, amount: {tx.get("amount_str", "N/A")}')
            continue

    result = {
        'transactions': final_transactions,
    }

    if period:
        result['period'] = period
    
    # If no transactions were found, provide a helpful error message
    if not final_transactions:
        # Check if we found any transactions at all (before validation)
        if not all_transactions:
            # Don't re-validate - we already know the PDF opened successfully
            # Re-validation might fail and give confusing errors
            # Just provide a helpful message
            return {
                'transactions': [],
                'error': "No transactions found in this OP statement. This could mean:\n1. The statement is from a different bank (please check your bank selection)\n2. The statement format is not recognized\n3. The statement contains no transactions for this period\n\nPlease verify that you've selected 'OP' as the bank and that this is a valid OP bank statement.",
            }
        else:
            # We found transactions but they were all invalid
            # Log some examples for debugging
            print(f"DEBUG: Found {len(all_transactions)} raw transactions but none passed validation")
            if len(all_transactions) > 0:
                print(f"DEBUG: Example transaction: {all_transactions[0]}")
            
            # Don't re-validate - we already know the PDF opened successfully
            # Just provide a helpful message
            return {
                'transactions': [],
                'error': "Found transactions in the PDF but couldn't parse them correctly. This might indicate:\n1. The statement format is different than expected\n2. The statement may be from a different bank\n\nPlease verify that you've selected 'OP' as the bank and that this is a valid OP bank statement.",
            }

    return result


def validate_s_pankki_statement(pdf_bytes: bytes) -> tuple:
    """
    Validate if PDF is actually an S-Pankki bank statement.
    Returns (is_valid, error_message)
    """
    pdf_io = BytesIO(pdf_bytes)
    
    try:
        pdf = pdfplumber.open(pdf_io)
    except Exception as e:
        # If we can't open it, let the main parser handle the error
        print(f"DEBUG S-Pankki Validation: Could not open PDF: {str(e)}")
        return (True, None)
    
    try:
        with pdf:
            if len(pdf.pages) == 0:
                return (False, "PDF appears to be empty or invalid.")
            
            # Check first few pages for S-Pankki-specific markers
            s_pankki_markers = [
                'S-PANKKI',
                'S-PANKKI',
                'SPANKKI',
                'SÄÄSTÖPANKKI',
                'S-PANKKI OYJ',
            ]
            
            found_markers = []
            for page_num, page in enumerate(pdf.pages[:3]):  # Check first 3 pages
                page_text = (page.extract_text() or '').upper()
                
                # Check for S-Pankki markers
                for marker in s_pankki_markers:
                    if marker.upper() in page_text:
                        found_markers.append(marker)
            
            print(f"DEBUG S-Pankki Validation: Found S-Pankki markers: {found_markers}")
            
            # If we found S-Pankki markers, it's likely an S-Pankki statement
            if found_markers:
                return (True, None)
            
            # If no S-Pankki markers found, check if it might be OP or other bank
            # Use the already-opened PDF instead of re-opening
            first_page_text = (pdf.pages[0].extract_text() or '').upper()
            all_pages_text = first_page_text
            # Also check a few more pages for OP patterns
            for page in pdf.pages[1:min(3, len(pdf.pages))]:
                all_pages_text += " " + ((page.extract_text() or '').upper())
                
            print(f"DEBUG S-Pankki Validation: Checking for OP patterns. First 200 chars: {all_pages_text[:200]}")
            
            # Check for OP markers (explicit bank name)
            op_markers = ['OP', 'OP-POHJOLA', 'OP-POHJOLA GROUP', 'OP YRITYSPANKKI', 'OP KOTIPANKKI', 'OP-TILIOTE', 'TILIOTE OP']
            for marker in op_markers:
                if marker in all_pages_text:
                    print(f"DEBUG S-Pankki Validation: Found OP marker '{marker}' - rejecting as OP statement")
                    return (False, "This appears to be an OP statement, not an S-Pankki statement. Please select 'OP' as the bank.")
            
            # Check for OP-specific patterns that indicate OP bank statements
            # OP period format: "1 - 30 September 2025" or "18 - 31 August 2025"
            op_period_pattern = re.search(r'\d{1,2}\s*-\s*\d{1,2}\s+\w+\s+\d{4}', all_pages_text)
            if op_period_pattern:
                print(f"DEBUG S-Pankki Validation: Found OP period pattern: {op_period_pattern.group()}")
                # Also check for OP account number pattern (FI42 5744 5020 0903 45)
                op_account_pattern = re.search(r'FI\d{2}\s*\d{4}\s*\d{4}\s*\d{4}\s*\d{2}', all_pages_text)
                if op_account_pattern:
                    print(f"DEBUG S-Pankki Validation: Found OP account pattern: {op_account_pattern.group()} - rejecting as OP statement")
                    return (False, "This appears to be an OP statement, not an S-Pankki statement. Please select 'OP' as the bank.")
            
            # Check for OP transaction date format: "18 Aug 2025" or "31 Aug 2025"
            op_date_pattern = re.search(r'\d{1,2}\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{4}', all_pages_text, re.IGNORECASE)
            if op_date_pattern:
                print(f"DEBUG S-Pankki Validation: Found OP date pattern: {op_date_pattern.group()}")
                # If we also see "Current account" and "For period" (OP statement structure)
                if 'CURRENT ACCOUNT' in all_pages_text and 'FOR PERIOD' in all_pages_text:
                    print(f"DEBUG S-Pankki Validation: Found OP structure (Current account + For period) - rejecting as OP statement")
                    return (False, "This appears to be an OP statement, not an S-Pankki statement. Please select 'OP' as the bank.")
            
            # Check for other common Finnish banks
            if 'NORDEA' in all_pages_text:
                return (False, "This appears to be a Nordea statement, not an S-Pankki statement. Please select 'Nordea' as the bank.")
            if 'DANSKE' in all_pages_text or 'DANSKE BANK' in all_pages_text:
                return (False, "This appears to be a Danske Bank statement, not an S-Pankki statement. Please select 'Danske Bank' as the bank.")
            
            print(f"DEBUG S-Pankki Validation: No OP patterns found, allowing to proceed")
            
            # If no bank markers found at all, it might not be a bank statement
            return (False, "This PDF does not appear to be an S-Pankki bank statement. Please ensure you've selected the correct bank and uploaded the correct file.")
            
    except Exception as e:
        # If validation fails, allow parsing to continue (better to try than to block)
        print(f"Warning: S-Pankki validation check failed: {str(e)}")
        return (True, None)
    
    return (True, None)


def parse_statement(pdf_bytes: bytes, bank: str = 'S-Pankki') -> Dict:
    """
    Parse PDF bank statement.
    Returns {'period': {...}, 'transactions': [...]}
    
    Args:
        pdf_bytes: PDF file content as bytes
        bank: Bank name ('S-Pankki', 'Nordea', 'OP', etc.)
    """
    # Route to appropriate parser based on bank
    if bank == 'OP':
        return parse_op_statement(pdf_bytes)
    elif bank != 'S-Pankki':
        # For other banks, return empty result with message
        # TODO: Implement parsers for other banks
        return {
            'transactions': [],
            'error': f'Parser for {bank} is not yet implemented. Currently only S-Pankki and OP are supported.',
        }

    # Validate that this is actually an S-Pankki statement
    is_valid, error_msg = validate_s_pankki_statement(pdf_bytes)
    if not is_valid and error_msg:
        return {
            'transactions': [],
            'error': error_msg,
        }

    pdf_io = BytesIO(pdf_bytes)
    period = None
    all_transactions = []
    period_end_year = None

    # Check if file is empty first
    if len(pdf_bytes) == 0:
        print("ERROR S-Pankki Parser: PDF file is empty (0 bytes)")
        return {
            'transactions': [],
            'error': 'The uploaded file is empty. Please ensure the file was uploaded correctly and try again.',
        }
    
    # Check if file actually starts with PDF header first
    is_pdf_format = len(pdf_bytes) >= 4 and pdf_bytes[:4] == b'%PDF'

    try:
        pdf = pdfplumber.open(pdf_io)
    except Exception as e:
        error_msg = str(e)
        
        # If file has PDF header, it's a valid PDF - just can't be read by pdfplumber
        if is_pdf_format:
            # This is a valid PDF but pdfplumber can't read it
            print(f"Warning: pdfplumber failed to open valid PDF (S-Pankki): {error_msg}")
            # Clean up error message to remove words like "corrupted" that might be in pdfplumber's error
            clean_error = error_msg.replace('corrupted', 'unreadable').replace('Corrupted', 'Unreadable')
            return {
                'transactions': [],
                'error': f'This appears to be a valid PDF file, but we are unable to read it with our current parser. Error: {clean_error[:150]}. This may be due to the PDF format or structure. Please try:\n1. Re-downloading the statement from your bank\n2. Ensuring the PDF is not password-protected\n3. Checking if the PDF opens correctly in a PDF viewer\n\nIf the issue persists, the PDF format may not be fully compatible with our parser.',
            }
        
        # Only say "Invalid PDF" if it's clearly not a PDF file (no PDF header)
        # But even then, be cautious - if pdfplumber says it's not a PDF, it might still be valid
        if not is_pdf_format and ("No /Root object" in error_msg or "Is this really a PDF" in error_msg):
            return {
                'transactions': [],
                'error': 'This file does not appear to be a valid PDF document. Please ensure you are uploading a PDF file downloaded from your bank.',
            }
        elif "password" in error_msg.lower() or "encrypted" in error_msg.lower():
            return {
                'transactions': [],
                'error': 'PDF is password protected. Please remove the password and try again.',
            }
        else:
            # Unknown error - be cautious and don't say it's invalid
            print(f"Warning: pdfplumber failed to open file (S-Pankki): {error_msg}")
            return {
                'transactions': [],
                'error': f'Unable to read this file. Error: {error_msg[:150]}. Please ensure this is a valid PDF file and try downloading it again from your bank.',
            }
    
    try:
        with pdf:
            # First pass: extract period from first page
            if len(pdf.pages) > 0:
                first_page = pdf.pages[0]
                first_text = first_page.extract_text() or ''

                # Try to find period (S-Pankki format)
                period = parse_period(first_text)
                if period:
                    period_end_year = int(period['end'].split('-')[0])

            # Extract transactions from all pages (S-Pankki-specific)
            for page_num, page in enumerate(pdf.pages):
                page_text = page.extract_text() or ''
                
                # Debug: Log page text for troubleshooting (first 1000 chars)
                if 'OULUN' in page_text.upper() or 'YLIOPISTO' in page_text.upper():
                    print(f'DEBUG: Found OULUN/YLIOPISTO on page {page_num + 1}')
                    print(f'DEBUG: Page text sample (first 500 chars): {page_text[:500]}')

                # Try pdfplumber table extraction first (with S-Pankki-specific cleanup)
                pdfplumber_transactions = parse_rows_pdfplumber(page)

                # Always try regex as well to catch multi-line transactions and any missed by pdfplumber
                regex_transactions = parse_rows_regex(page_text)
                
                # Debug: Log found transactions for salary keywords
                salary_debug_keywords = ['OULUN', 'YLIOPISTO', 'DELIVERY HERO', 'PALKKA', 'HERO FINLAND', 'DELIVERY']
                has_salary_content = any(keyword in page_text.upper() for keyword in salary_debug_keywords)
                
                if has_salary_content:
                    print(f'DEBUG: Page {page_num + 1} contains salary keywords')
                    print(f'DEBUG: pdfplumber found {len(pdfplumber_transactions)} transactions')
                    print(f'DEBUG: regex found {len(regex_transactions)} transactions')
                    for tx in regex_transactions:
                        tx_name = tx.get('name', '').upper()
                        if any(keyword in tx_name for keyword in salary_debug_keywords):
                            print(f'DEBUG: Found salary transaction in regex: {tx}')
                    for tx in pdfplumber_transactions:
                        tx_name = tx.get('name', '').upper()
                        if any(keyword in tx_name for keyword in salary_debug_keywords):
                            print(f'DEBUG: Found salary transaction in pdfplumber: {tx}')

                # Combine transactions more carefully to avoid missing any
                # Use TXID to deduplicate, but also check by date+name+amount for transactions without TXID
                seen_txids = {tx.get('txid') for tx in pdfplumber_transactions if tx.get('txid')}
                seen_signatures = set()
                
                # Add pdfplumber transactions
                for tx in pdfplumber_transactions:
                    if tx.get('txid'):
                        seen_signatures.add(('txid', tx.get('txid')))
                    else:
                        # For transactions without TXID, create a signature from date+name+amount
                        sig = (tx.get('ddmm'), tx.get('name', '').strip()[:50], tx.get('amount_str', ''))
                        seen_signatures.add(('sig', sig))
                
                # Add regex transactions that aren't duplicates
                for tx in regex_transactions:
                    is_duplicate = False
                    
                    if tx.get('txid'):
                        if tx.get('txid') in seen_txids:
                            is_duplicate = True
                    else:
                        # Check by signature
                        sig = (tx.get('ddmm'), tx.get('name', '').strip()[:50], tx.get('amount_str', ''))
                        if ('sig', sig) in seen_signatures:
                            is_duplicate = True
                    
                    if not is_duplicate:
                        pdfplumber_transactions.append(tx)
                        if tx.get('txid'):
                            seen_txids.add(tx.get('txid'))
                            seen_signatures.add(('txid', tx.get('txid')))
                        else:
                            sig = (tx.get('ddmm'), tx.get('name', '').strip()[:50], tx.get('amount_str', ''))
                            seen_signatures.add(('sig', sig))

                all_transactions.extend(pdfplumber_transactions)
    except Exception as e:
        error_msg = str(e)
        # If we got here, the PDF was successfully opened, so it's not "corrupted"
        # The error is in parsing/extracting content
        print(f"Error during S-Pankki PDF parsing: {error_msg}")
        import traceback
        print(f"S-Pankki parsing traceback: {traceback.format_exc()}")
        return {
            'transactions': [],
            'error': f'Error while parsing PDF content: {error_msg[:200]}. The PDF file appears to be valid, but we encountered an issue extracting transactions. Please try downloading the statement again from your bank.',
        }

    # Convert transactions to final format
    if not period_end_year:
        # Use current year if period not found
        period_end_year = datetime.now().year

    final_transactions = []
    for tx in all_transactions:
        try:
            # Validate required fields before processing
            if not tx.get('ddmm') or not tx.get('amount_str'):
                tx_name = tx.get('name', 'unknown')
                salary_keywords = ['OULUN', 'YLIOPISTO', 'DELIVERY HERO', 'PALKKA', 'HERO FINLAND']
                if any(keyword in tx_name.upper() for keyword in salary_keywords):
                    print(f'DEBUG: Skipping salary transaction with missing fields: name={tx_name}, ddmm={tx.get("ddmm")}, amount_str={tx.get("amount_str")}')
                else:
                    print(f'Skipping transaction with missing required fields: {tx_name}')
                continue
                
            date_iso = date_from_ddmm(tx['ddmm'], period_end_year)
            amount_eur = normalize_amount_fi(tx['amount_str'], tx.get('sign', '+'))

            final_transactions.append({
                'txid': tx.get('txid'),
                'date': date_iso,
                'name': tx.get('name', '').strip(),
                'amount_eur': amount_eur,
                'currency': 'EUR',
                'source_line': tx.get('source_line', ''),
            })
        except Exception as e:
            # Skip invalid transactions but log (in production, use proper logging)
            print(f'Skipping invalid transaction: {e}, tx data: {tx.get("name", "unknown")}, amount: {tx.get("amount_str", "N/A")}')
            continue

    result = {
        'transactions': final_transactions,
    }

    if period:
        result['period'] = period

    return result


def render_page_to_png(pdf_path: str, page_num: int) -> str:
    """
    Render a PDF page to PNG.
    Returns path to PNG file.
    """
    try:
        from pdf2image import convert_from_path

        images = convert_from_path(pdf_path, first_page=page_num + 1, last_page=page_num + 1, dpi=120)

        if not images:
            raise ValueError(f'Failed to render page {page_num}')

        # Save to temp file
        import tempfile
        import os

        temp_dir = tempfile.gettempdir()
        png_path = os.path.join(temp_dir, f'statement_page_{page_num}.png')

        images[0].save(png_path, 'PNG')
        return png_path
    except ImportError:
        raise ImportError('pdf2image not installed. Install with: pip install pdf2image')
    except Exception as e:
        raise ValueError(f'Failed to render page: {str(e)}')

