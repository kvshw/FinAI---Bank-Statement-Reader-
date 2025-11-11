import { ParseResult, TransactionDraft } from '@bank-statement-reader/shared';

const PARSER_API_URL = process.env.NEXT_PUBLIC_PARSER_API_URL || 'http://localhost:8000';

/**
 * Transform API response from snake_case to camelCase
 */
function transformTransaction(apiTx: any): TransactionDraft {
  // Validate and transform with safe defaults
  const amountEur = apiTx.amount_eur ?? apiTx.amountEur ?? 0;
  const amount = typeof amountEur === 'number' ? amountEur : parseFloat(amountEur) || 0;

  return {
    txid: apiTx.txid || undefined,
    date: apiTx.date || new Date().toISOString().split('T')[0],
    name: apiTx.name || '',
    amountEur: amount,
    currency: apiTx.currency || 'EUR',
    sourceLine: apiTx.source_line || apiTx.sourceLine || undefined,
  };
}

export async function parseStatement(file: File, bank: string = 'S-Pankki'): Promise<ParseResult> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('bank', bank);

  try {
    const response = await fetch(`${PARSER_API_URL}/parse/statement`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('API Error Response:', errorText);
      throw new Error(`Failed to parse statement: ${errorText}`);
    }

    const data = await response.json();
    console.log('Raw API Response:', data);

    // Validate response structure
    if (!data || typeof data !== 'object') {
      throw new Error('Invalid API response format');
    }

    // Check for error message from API (e.g., unsupported bank)
    if (data.error) {
      throw new Error(data.error);
    }

    // Transform transactions from snake_case to camelCase
    const transactions = Array.isArray(data.transactions) ? data.transactions : [];
    const transformedTransactions: TransactionDraft[] = transactions.map(
      transformTransaction
    );

    console.log('Transformed transactions:', transformedTransactions);

    return {
      period: data.period,
      transactions: transformedTransactions,
    };
  } catch (error) {
    console.error('Error parsing statement:', error);
    throw error;
  }
}

