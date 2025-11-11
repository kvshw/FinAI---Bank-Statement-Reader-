import { createSupabaseServerClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { format } from 'date-fns';

export default async function StatementsPage() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError) {
      console.error('Auth error:', userError);
      redirect('/auth');
    }

    if (!user) {
      redirect('/auth');
    }

    // Get statements
    const { data: statements, error: statementsError } = await supabase
      .from('statements')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (statementsError) {
      console.error('Error fetching statements:', statementsError);
    }

    // Get transaction counts for each statement (separate query to avoid nested query issues)
    const statementsWithCounts = await Promise.all(
      (statements || []).map(async (statement) => {
        try {
          const { count, error: countError } = await supabase
            .from('transactions')
            .select('*', { count: 'exact', head: true })
            .eq('statement_id', statement.id)
            .eq('user_id', user.id);

          if (countError) {
            console.error(`Error getting count for statement ${statement.id}:`, countError);
            return { ...statement, transactionCount: 0 };
          }

          return { ...statement, transactionCount: count ?? 0 };
        } catch (err) {
          console.error(`Error getting count for statement ${statement.id}:`, err);
          return { ...statement, transactionCount: 0 };
        }
      })
    );

    return (
      <div className="w-full px-2 sm:px-4 lg:px-6 py-6">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-gray-900">Statements</h1>
          <Link
            href="/statements/new"
            className="rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 px-6 py-3 text-lg font-semibold text-white shadow-lg hover:shadow-xl transition"
          >
            Upload New
          </Link>
        </div>

        {statementsError ? (
          <div className="bg-red-50 border-2 border-red-200 rounded-lg p-6">
            <p className="text-red-700 font-medium">Error loading statements</p>
            <p className="text-sm text-red-600 mt-2">{statementsError.message}</p>
          </div>
        ) : !statementsWithCounts || statementsWithCounts.length === 0 ? (
          <div className="bg-white rounded-xl border-2 border-gray-200 p-12 text-center">
            <div className="text-6xl mb-4">📄</div>
            <p className="text-xl text-gray-700 mb-4 font-medium">No statements yet</p>
            <Link
              href="/statements/new"
              className="inline-block rounded-lg bg-blue-600 hover:bg-blue-700 px-6 py-3 text-base font-semibold text-white shadow-md hover:shadow-lg transition"
            >
              Upload your first statement
            </Link>
          </div>
        ) : (
          <div className="grid gap-5">
            {statementsWithCounts.map((statement: any) => {
              return (
                <Link
                  key={statement.id}
                  href={`/statements/${statement.id}`}
                  className="block bg-white rounded-xl border-2 border-gray-200 p-6 hover:border-blue-500 hover:shadow-xl transition-all duration-200"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-3 mb-2">
                        <h2 className="text-2xl font-bold text-gray-900">{statement.file_name}</h2>
                        <span className="px-2 py-1 bg-blue-100 text-blue-700 text-xs font-semibold rounded">
                          {statement.bank}
                        </span>
                      </div>
                      {statement.period_start && statement.period_end && (
                        <p className="text-base text-gray-700 mb-2 font-medium">
                          {format(new Date(statement.period_start), 'MMM d')} -{' '}
                          {format(new Date(statement.period_end), 'MMM d, yyyy')}
                        </p>
                      )}
                      <p className="text-base text-gray-600 font-medium">
                        {statement.transactionCount} {statement.transactionCount === 1 ? 'transaction' : 'transactions'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base text-gray-500 font-medium">
                        {format(new Date(statement.created_at), 'MMM d, yyyy')}
                      </p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  } catch (error: any) {
    console.error('Statements page error:', error);
    return (
      <div className="w-full px-2 sm:px-4 lg:px-6 py-6">
        <div className="bg-red-50 border-2 border-red-200 rounded-lg p-6">
          <p className="text-red-700 font-medium">Error loading statements</p>
          <p className="text-sm text-red-600 mt-2">{error.message || 'An unexpected error occurred'}</p>
        </div>
      </div>
    );
  }
}
