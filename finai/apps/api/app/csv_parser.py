"""CSV statement parser"""
import pandas as pd
import csv
from io import BytesIO, StringIO
from typing import List, Dict, Optional
from datetime import datetime


def parse_csv_statement(csv_bytes: bytes, source_bank: str = "Generic") -> Dict:
    """
    Parse CSV bank statement.
    Returns {'transactions': [...]}
    """
    try:
        # Try to detect encoding
        for encoding in ['utf-8', 'utf-8-sig', 'latin-1', 'iso-8859-1']:
            try:
                csv_text = csv_bytes.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        else:
            csv_text = csv_bytes.decode('utf-8', errors='ignore')
        
        # Try pandas first
        try:
            df = pd.read_csv(StringIO(csv_text), encoding=encoding if 'encoding' in locals() else 'utf-8')
        except:
            # Fallback to manual CSV parsing
            reader = csv.DictReader(StringIO(csv_text))
            df = pd.DataFrame(list(reader))
        
        transactions = []
        
        # Try to auto-detect columns
        # Common column names
        date_cols = ['date', 'txn_date', 'transaction_date', 'pvm', 'päivä']
        desc_cols = ['description', 'desc', 'name', 'merchant', 'selite', 'selitys']
        amount_cols = ['amount', 'sum', 'eur', 'määrä', 'summa']
        balance_cols = ['balance', 'saldo', 'balance_after']
        
        # Find columns
        date_col = None
        desc_col = None
        amount_col = None
        balance_col = None
        
        for col in df.columns:
            col_lower = col.lower().strip()
            if not date_col and any(d in col_lower for d in date_cols):
                date_col = col
            if not desc_col and any(d in col_lower for d in desc_cols):
                desc_col = col
            if not amount_col and any(a in col_lower for a in amount_cols):
                amount_col = col
            if not balance_col and any(b in col_lower for b in balance_cols):
                balance_col = col
        
        # If not found, use first few columns as fallback
        if not date_col and len(df.columns) > 0:
            date_col = df.columns[0]
        if not desc_col and len(df.columns) > 1:
            desc_col = df.columns[1]
        if not amount_col and len(df.columns) > 2:
            amount_col = df.columns[2]
        
        # Parse rows
        for _, row in df.iterrows():
            try:
                # Parse date
                date_str = str(row[date_col]) if date_col and date_col in row else None
                if date_str:
                    # Try various date formats
                    date_iso = None
                    for fmt in ['%Y-%m-%d', '%d.%m.%Y', '%d/%m/%Y', '%Y.%m.%d', '%d-%m-%Y']:
                        try:
                            date_obj = datetime.strptime(date_str.strip(), fmt)
                            date_iso = date_obj.strftime('%Y-%m-%d')
                            break
                        except:
                            continue
                    
                    if not date_iso:
                        continue
                else:
                    continue
                
                # Parse description
                description = str(row[desc_col]).strip() if desc_col and desc_col in row else "Unknown"
                
                # Parse amount
                amount_str = str(row[amount_col]) if amount_col and amount_col in row else "0"
                # Clean amount
                amount_str = amount_str.replace(' ', '').replace(',', '.').replace('\u00A0', '')
                try:
                    amount = float(amount_str)
                except:
                    continue
                
                # Parse balance (optional)
                balance_after = None
                if balance_col and balance_col in row:
                    try:
                        balance_str = str(row[balance_col]).replace(' ', '').replace(',', '.').replace('\u00A0', '')
                        balance_after = float(balance_str)
                    except:
                        pass
                
                transactions.append({
                    "date": date_iso,
                    "description": description,
                    "amount": amount,
                    "currency": "EUR",
                    "balance_after": balance_after,
                })
                
            except Exception as e:
                # Skip invalid rows
                continue
        
        return {
            "transactions": transactions,
        }
        
    except Exception as e:
        return {
            "transactions": [],
            "error": f"CSV parsing failed: {str(e)}",
        }

