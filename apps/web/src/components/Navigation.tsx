'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createSupabaseClient } from '@/lib/supabase/client';
import { useEffect, useState, useMemo } from 'react';

export function Navigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  
  const supabase = useMemo(() => createSupabaseClient(), []);

  useEffect(() => {
    // Check initial session
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setUser(session?.user ?? null);
      setLoading(false);
    };

    checkSession();

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
      // Only refresh on sign in/out events, not on every token refresh
      // This prevents flickering when navigating between pages
      if (_event === 'SIGNED_OUT' || _event === 'SIGNED_IN') {
        router.refresh();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, router]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    router.push('/auth');
    // No need to refresh - we're navigating away
  };

  return (
    <nav className="border-b-2 border-gray-200 bg-white shadow-sm">
      <div className="container mx-auto px-4">
        <div className="flex h-20 items-center justify-between">
          <div className="flex items-center space-x-8">
            <Link href="/" className="text-2xl font-bold text-gray-900 hover:text-blue-600 transition">
              Bank Statement Reader
            </Link>
            {user && (
              <>
                <Link
                  href="/statements"
                  className={`text-base font-medium px-3 py-2 rounded-lg transition ${
                    pathname === '/statements'
                      ? 'bg-blue-100 text-blue-700 font-semibold'
                      : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  Statements
                </Link>
                <Link
                  href="/statements/new"
                  className={`text-base font-medium px-3 py-2 rounded-lg transition ${
                    pathname === '/statements/new'
                      ? 'bg-blue-100 text-blue-700 font-semibold'
                      : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  Upload
                </Link>
                <Link
                  href="/transactions"
                  className={`text-base font-medium px-3 py-2 rounded-lg transition ${
                    pathname === '/transactions'
                      ? 'bg-blue-100 text-blue-700 font-semibold'
                      : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  Transactions
                </Link>
              </>
            )}
          </div>
          <div className="flex items-center space-x-4">
            {loading ? (
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-gray-400"></div>
            ) : user ? (
              <>
                <div className="flex items-center space-x-3">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" title="Logged in"></div>
                    <span className="text-sm font-medium text-gray-600 hidden md:block">Online</span>
                  </div>
                  <div className="hidden md:flex items-center space-x-2 px-3 py-1.5 bg-gray-50 rounded-lg border border-gray-200">
                    <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                    <span className="text-sm font-medium text-gray-700">{user.email}</span>
                  </div>
                  <button
                    onClick={handleSignOut}
                    className="rounded-lg bg-red-50 hover:bg-red-100 active:bg-red-200 px-4 py-2 text-sm font-medium text-red-700 transition shadow-sm hover:shadow border border-red-200"
                  >
                    Sign Out
                  </button>
                </div>
              </>
            ) : (
              <Link
                href="/auth"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 px-5 py-2.5 text-base font-semibold text-white shadow-md hover:shadow-lg transition"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
