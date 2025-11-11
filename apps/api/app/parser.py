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
# Format: TXID (15-20 digits) + space + A/space + ddmm + name + TAPNRO? + amount + +/-
# Amount can have thousands separator (space or dot) and decimal (comma)
# Amount must be at the end (with optional sign) to avoid matching middle columns
# The name pattern should stop before numeric columns (TAPNRO) that come before the amount
# We use a more restrictive pattern: name stops before a number followed by amount pattern
# Note: The sign is optional in the regex to catch transactions that might not have it
ROW_REGEX = re.compile(
    r'(?P<txid>\d{15,20})\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*(?P<sign>[+-])?\s*$'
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
                # Pattern: TXID + date + name + amount (sign optional)
                alt_pattern = re.compile(
                    r'(?P<txid>\d{15,20})\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*$'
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
        
        # Debug: Log lines containing salary keywords to understand the format
        salary_keywords_debug = ['OULUN', 'YLIOPISTO', 'DELIVERY HERO', 'PALKKA', 'HERO FINLAND', 'DELIVERY']
        if any(keyword in line.upper() for keyword in salary_keywords_debug):
            print(f'DEBUG: Found salary transaction line: {line[:200]}')
            
        # Try to match transaction pattern on this line
        # Also try without requiring sign - some transactions might not have explicit sign
        match = ROW_REGEX.search(line)
        if not match:
            # Try alternative pattern without sign requirement
            alt_pattern = re.compile(
                r'(?P<txid>\d{15,20})\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)\s+(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*$'
            )
            match = alt_pattern.search(line)
        
        # If still no match, try a more lenient pattern that might catch salary transactions
        # Pattern: TXID + date + name (flexible) + amount (anywhere in line)
        if not match:
            lenient_pattern = re.compile(
                r'(?P<txid>\d{15,20})\s+[A ]\s+(?P<dd>\d{2})(?P<mm>\d{2})\s+(?P<name>.*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})'
            )
            match = lenient_pattern.search(line)
            if match:
                print(f'DEBUG: Lenient pattern matched: {line[:150]}')
        
        # If still no match, try an even more lenient pattern that might catch transactions
        # where the date might be embedded in TXID or missing
        # Pattern: TXID + name (with OULUN/YLIOPISTO or PALKKA/salary keywords) + amount
        very_lenient_match = None
        salary_keywords = ['OULUN', 'YLIOPISTO', 'DELIVERY HERO', 'PALKKA', 'HERO FINLAND', 'DELIVERY']
        has_salary_keyword = any(keyword in line.upper() for keyword in salary_keywords)
        
        if not match and has_salary_keyword:
            print(f'DEBUG: Trying very lenient pattern for salary transaction: {line[:150]}')
            # Try pattern: TXID + optional space + optional number + name + amount
            # This handles cases like: "240610390006829139 1006 DELIVERY HERO FINLAND LOGISTICS 4 946,39+"
            # First try with keyword in name
            very_lenient_pattern = re.compile(
                r'(?P<txid>\d{15,20})\s+(?P<name>.*?(?:' + '|'.join(salary_keywords) + r').*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?'
            )
            very_lenient_match = very_lenient_pattern.search(line)
            if very_lenient_match:
                print(f'DEBUG: Very lenient pattern matched (with keyword in name)')
            
            # If that doesn't work, try an even more flexible pattern
            # Pattern: TXID + any text + amount (for salary transactions ending with amount)
            if not very_lenient_match:
                print(f'DEBUG: First pattern failed, trying ultra lenient pattern')
                # Remove $ anchor to allow trailing content after amount
                ultra_lenient_pattern = re.compile(
                    r'(?P<txid>\d{15,20})\s+(?P<name>.*?)(?P<amount>\d{1,3}(?:[\s.]\d{3})*,\d{2})\s*([+-])?'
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
                    if re.match(r'^\d{15,20}\s+[A ]\s+\d{4}', next_line):
                        break
                    if re.search(r'\d{1,3}(?:[\s.]\d{3})*,\d{2}\s*[+-]?\s*$', next_line) and re.match(r'^\d{15,20}', next_line):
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
                
                # Stop if next line looks like a new transaction (starts with TXID pattern)
                if re.match(r'^\d{15,20}\s+[A ]\s+\d{4}', next_line):
                    break
                
                # Stop if next line has an amount pattern at the end AND starts with TXID (another transaction)
                if re.search(r'\d{1,3}(?:[\s.]\d{3})*,\d{2}\s*[+-]?\s*$', next_line):
                    if re.match(r'^\d{15,20}', next_line):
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


def parse_statement(pdf_bytes: bytes, bank: str = 'S-Pankki') -> Dict:
    """
    Parse PDF bank statement.
    Returns {'period': {...}, 'transactions': [...]}
    
    Args:
        pdf_bytes: PDF file content as bytes
        bank: Bank name ('S-Pankki', 'Nordea', 'OP', etc.)
    """
    # Only apply S-Pankki-specific parsing for S-Pankki
    if bank != 'S-Pankki':
        # For other banks, return empty result with message
        # TODO: Implement parsers for other banks
        return {
            'transactions': [],
            'error': f'Parser for {bank} is not yet implemented. Currently only S-Pankki is supported.',
        }

    pdf_io = BytesIO(pdf_bytes)
    period = None
    all_transactions = []
    period_end_year = None

    with pdfplumber.open(pdf_io) as pdf:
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

