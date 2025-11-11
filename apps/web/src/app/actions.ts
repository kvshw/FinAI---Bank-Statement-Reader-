'use server';

import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ParseResult } from '@bank-statement-reader/shared';
import { redirect } from 'next/navigation';

export async function saveStatement(
  fileName: string,
  bank: string,
  parseResult: ParseResult,
  fileData?: string // Base64 encoded file data (optional)
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth');
  }

  try {
    // Create statement record
    const statementData = {
      user_id: user.id,
      bank: bank,
      period_start: parseResult.period?.start || null,
      period_end: parseResult.period?.end || null,
      file_name: fileName,
      parsed_json: parseResult,
      parse_confidence: 0.9, // TODO: calculate actual confidence
      // Optionally store file bytes if provided
      // file_bytes: fileData ? Buffer.from(fileData, 'base64') : null,
    };

    const { data: statement, error: statementError } = await supabase
      .from('statements')
      .insert(statementData)
      .select()
      .single();

    if (statementError || !statement) {
      console.error('Statement creation error:', statementError);
      throw new Error(`Failed to create statement: ${statementError?.message || 'Unknown error'}`);
    }

    // Create transaction records
    if (parseResult.transactions && parseResult.transactions.length > 0) {
      const transactions = parseResult.transactions.map((tx) => ({
        statement_id: statement.id,
        user_id: user.id,
        txid: tx.txid || null,
        date: tx.date,
        name: tx.name,
        amount_eur: tx.amountEur,
        currency: tx.currency || 'EUR',
        source_line: tx.sourceLine || null,
        corrected: false,
      }));

      const { error: transactionsError } = await supabase
        .from('transactions')
        .insert(transactions);

      if (transactionsError) {
        // Rollback statement if transactions fail
        await supabase.from('statements').delete().eq('id', statement.id);
        console.error('Transactions creation error:', transactionsError);
        throw new Error(
          `Failed to create transactions: ${transactionsError.message}`
        );
      }
    }

    return { success: true, statementId: statement.id, fileName };
  } catch (error: any) {
    console.error('Save statement error:', error);
    throw error;
  }
}

export async function updateTransaction(
  transactionId: string,
  updates: {
    date?: string;
    name?: string;
    amountEur?: number;
    txid?: string;
  }
) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth');
  }

  const { data, error } = await supabase
    .from('transactions')
    .update({
      ...updates,
      amount_eur: updates.amountEur,
      corrected: true, // Mark as corrected when updated
    })
    .eq('id', transactionId)
    .eq('user_id', user.id) // Ensure user owns this transaction
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to update transaction: ${error.message}`);
  }

  return data;
}
