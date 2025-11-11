"""Transaction categorization logic"""
from typing import Dict, List, Optional
import os
import json

# Rule-based category mapping
# Keywords are matched case-insensitively in transaction descriptions
CATEGORY_RULES: Dict[str, str] = {
    # Groceries
    "prisma": "Groceries",
    "s-market": "Groceries",
    "s market": "Groceries",
    "k-market": "Groceries",
    "k market": "Groceries",
    "lidl": "Groceries",
    "alepa": "Groceries",
    "sale": "Groceries",
    "k-ruoka": "Groceries",
    "k ruoka": "Groceries",
    "sokos": "Groceries",
    "stockmann": "Groceries",
    "food": "Groceries",
    "ruoka": "Groceries",
    
    # Transport
    "hsl": "Transport",
    "vr": "Transport",
    "matkahuolto": "Transport",
    "uber": "Transport",
    "bolt": "Transport",
    "taxi": "Transport",
    "bussi": "Transport",
    "juna": "Transport",
    "lentokenttä": "Transport",
    "airport": "Transport",
    "parking": "Transport",
    "pysäköinti": "Transport",
    
    # Utilities
    "elisa": "Utilities",
    "dna": "Utilities",
    "telia": "Utilities",
    "fortum": "Utilities",
    "helen": "Utilities",
    "caruna": "Utilities",
    "sähkö": "Utilities",
    "electricity": "Utilities",
    "vesi": "Utilities",
    "water": "Utilities",
    "lämmitys": "Utilities",
    "heating": "Utilities",
    "internet": "Utilities",
    "puhelin": "Utilities",
    "phone": "Utilities",
    
    # Housing
    "vuokra": "Housing",
    "rent": "Housing",
    "asunto": "Housing",
    "asuntooy": "Housing",
    "asuntoyhtiö": "Housing",
    "kiinteistö": "Housing",
    "property": "Housing",
    "vakuutus": "Housing",
    "insurance": "Housing",
    
    # Shopping
    "verkkokauppa": "Shopping",
    "verkkokauppa.com": "Shopping",
    "power": "Shopping",
    "gigantti": "Shopping",
    "h&m": "Shopping",
    "zara": "Shopping",
    "ikea": "Shopping",
    "clas ohlson": "Shopping",
    "clas ohlson": "Shopping",
    "tokmanni": "Shopping",
    "halpa-halli": "Shopping",
    "halpa halli": "Shopping",
    
    # Loans
    "laina": "Loans",
    "loan": "Loans",
    "op laina": "Loans",
    "nordea laina": "Loans",
    "danske laina": "Loans",
    "luotto": "Loans",
    "credit": "Loans",
    "lyhennys": "Loans",
    "payment": "Loans",
    
    # Subscriptions
    "netflix": "Subscriptions",
    "spotify": "Subscriptions",
    "youtube": "Subscriptions",
    "youtube premium": "Subscriptions",
    "disney": "Subscriptions",
    "disney+": "Subscriptions",
    "hbo": "Subscriptions",
    "hbo max": "Subscriptions",
    "viaplay": "Subscriptions",
    "apple": "Subscriptions",
    "apple music": "Subscriptions",
    "amazon prime": "Subscriptions",
    "gym": "Subscriptions",
    "kuntosali": "Subscriptions",
    "sport": "Subscriptions",
    
    # Healthcare
    "apteekki": "Healthcare",
    "pharmacy": "Healthcare",
    "terveys": "Healthcare",
    "health": "Healthcare",
    "lääkäri": "Healthcare",
    "doctor": "Healthcare",
    "sairaala": "Healthcare",
    "hospital": "Healthcare",
    "terveyskeskus": "Healthcare",
    "dental": "Healthcare",
    "hammaslääkäri": "Healthcare",
    
    # Entertainment
    "restaurant": "Entertainment",
    "ravintola": "Entertainment",
    "baari": "Entertainment",
    "bar": "Entertainment",
    "pub": "Entertainment",
    "kino": "Entertainment",
    "cinema": "Entertainment",
    "teatteri": "Entertainment",
    "theater": "Entertainment",
    "konsertti": "Entertainment",
    "concert": "Entertainment",
    "museo": "Entertainment",
    "museum": "Entertainment",
    
    # Salary and Income
    "palkka": "Salary",
    "salary": "Salary",
    "palkka kaudelta": "Salary",
    "palkanmaksu": "Salary",
    "palkkapäivä": "Salary",
    "oulun yliopisto": "Salary",
    "yliopisto": "Salary",
    "university": "Salary",
    "delivery hero": "Salary",
    "hero finland": "Salary",
    "tulot": "Income",
    "income": "Income",
    
    # Transfers
    "siirto": "Transfers",
    "transfer": "Transfers",
    "tilisiirto": "Transfers",
    "tallennus": "Transfers",
    "deposit": "Transfers",
    "nosto": "Transfers",
    "withdrawal": "Transfers",
    "tallettus": "Transfers",
    "tallennus/nosto": "Transfers",
    "tallettus/nosto": "Transfers",
    
    # Fees
    "palvelumaksu": "Fees",
    "service fee": "Fees",
    "pankkikorttimaksu": "Fees",
    "card fee": "Fees",
    "atm": "Fees",
    "pankkiautomaatti": "Fees",
    "maksu": "Fees",
    "fee": "Fees",
    
    # Taxes
    "vero": "Taxes",
    "tax": "Taxes",
    "alv": "Taxes",
    "vat": "Taxes",
    "verottaja": "Taxes",
    "tax office": "Taxes",
}


def categorize_transaction(description: str, merchant: Optional[str] = None, amount: float = 0.0) -> str:
    """
    Categorize transaction using rule-based matching.
    Returns category name.
    
    Args:
        description: Transaction description/name
        merchant: Merchant name (optional)
        amount: Transaction amount (positive for income, negative for expenses)
    """
    # Combine description and merchant for matching
    text = f"{description} {merchant or ''}".lower().strip()
    
    if not text:
        # No description - categorize by amount
        if amount > 0:
            return "Income"
        return "Uncategorized"
    
    # Check rules - prioritize longer/more specific matches first
    # Sort by keyword length (longer first) to match more specific patterns first
    sorted_rules = sorted(CATEGORY_RULES.items(), key=lambda x: len(x[0]), reverse=True)
    
    for keyword, category in sorted_rules:
        if keyword in text:
            return category
    
    # Special handling for TALLETUS/NOSTO (deposit/withdrawal)
    if "tallettus" in text or "tallennus" in text or "nosto" in text:
        # If it's a deposit (positive amount), it's likely a transfer in
        if amount > 0:
            return "Transfers"
        # If it's a withdrawal (negative amount), it's likely a transfer out
        return "Transfers"
    
    # Default: positive amounts are likely income
    if amount > 0:
        return "Income"
    
    # Default: negative amounts are expenses (uncategorized)
    return "Uncategorized"


async def categorize_with_ai(
    transactions: List[Dict],
    openai_api_key: str
) -> List[Dict]:
    """
    Use OpenAI to categorize transactions.
    Returns list of transactions with updated categories.
    """
    if not openai_api_key:
        return transactions
    
    try:
        from openai import OpenAI
        import os
        
        # Create OpenAI client without proxies to avoid version conflicts
        # Remove any proxy-related environment variables temporarily
        proxy_vars = {}
        for key in ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']:
            if key in os.environ:
                proxy_vars[key] = os.environ.pop(key)
        
        try:
            client = OpenAI(api_key=openai_api_key)
        finally:
            # Restore proxy environment variables
            os.environ.update(proxy_vars)
        
        # Prepare batch
        batch = []
        for tx in transactions:
            batch.append({
                "description": tx.get("description", ""),
                "merchant": tx.get("merchant", ""),
                "amount": tx.get("amount", 0),
            })
        
        # Call OpenAI
        prompt = f"""Categorize these Finnish bank transactions into one of these categories:
Groceries, Housing, Utilities, Transport, Subscriptions, Shopping, Healthcare, Entertainment, Salary, Transfers, Taxes, Loans, Fees, Uncategorized.

Transactions:
{json.dumps(batch, indent=2)}

Return JSON array with category for each transaction. Format: [{{"category": "...", "confidence": 0.0-1.0, "merchant": "..."}}]"""
        
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": "You categorize Finnish bank transactions. Reply JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3,
        )
        
        result_text = response.choices[0].message.content
        # Parse JSON from response
        import re
        json_match = re.search(r'\[.*\]', result_text, re.DOTALL)
        if json_match:
            categories = json.loads(json_match.group(0))
            for i, tx in enumerate(transactions):
                if i < len(categories):
                    tx["category"] = categories[i].get("category", "Uncategorized")
                    tx["was_ai_categorized"] = True
                    if categories[i].get("merchant"):
                        tx["merchant"] = categories[i]["merchant"]
    
    except Exception as e:
        # Fallback to rule-based if AI fails
        error_msg = str(e)
        print(f"AI categorization failed: {error_msg}")
        import traceback
        print(f"AI categorization traceback: {traceback.format_exc()}")
        for tx in transactions:
            if not tx.get("category") or tx.get("category") == "Uncategorized":
                tx["category"] = categorize_transaction(
                    tx.get("description", ""),
                    tx.get("merchant"),
                    tx.get("amount", 0)
                )
    
    return transactions

