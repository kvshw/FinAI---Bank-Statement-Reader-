import { createSupabaseServerClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { notFound } from 'next/navigation';
import { format } from 'date-fns';
import { TransactionTable } from '@/components/TransactionTable';

export default async function StatementDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth');
  }

  // Fetch statement
  const { data: statement, error: statementError } = await supabase
    .from('statements')
    .select('*')
    .eq('id', params.id)
    .eq('user_id', user.id)
    .single();

  if (statementError || !statement) {
    notFound();
  }

  // Fetch transactions
  const { data: transactions, error: transactionsError } = await supabase
    .from('transactions')
    .select('*')
    .eq('statement_id', params.id)
    .eq('user_id', user.id)
    .order('date', { ascending: false });

  if (transactionsError) {
    console.error('Error fetching transactions:', transactionsError);
  }

  return (
    <div className="w-full px-2 sm:px-4 lg:px-6 py-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">{statement.file_name}</h1>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 bg-blue-100 text-blue-700 text-sm font-semibold rounded">
            {statement.bank}
          </span>
        </div>
      </div>

      <div className="bg-gray-50 rounded-lg p-6 mb-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <p className="text-sm text-gray-600">Bank</p>
            <p className="font-semibold">{statement.bank}</p>
          </div>
          {statement.period_start && statement.period_end && (
            <>
              <div>
                <p className="text-sm text-gray-600">Period Start</p>
                <p className="font-semibold">
                  {format(new Date(statement.period_start), 'MMM d, yyyy')}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-600">Period End</p>
                <p className="font-semibold">
                  {format(new Date(statement.period_end), 'MMM d, yyyy')}
                </p>
              </div>
            </>
          )}
          <div>
            <p className="text-sm text-gray-600">Uploaded</p>
            <p className="font-semibold">
              {format(new Date(statement.created_at), 'MMM d, yyyy')}
            </p>
          </div>
        </div>
      </div>

      <div className="mb-4">
        <h2 className="text-xl font-semibold mb-4">
          Transactions ({transactions?.length || 0})
        </h2>
        <TransactionTable
          statementId={params.id}
          initialTransactions={transactions || []}
        />
      </div>
    </div>
  );
}
