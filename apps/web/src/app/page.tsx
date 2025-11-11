'use client';

import Link from 'next/link';
import { useEffect, useState, useMemo } from 'react';
import { createSupabaseClient } from '@/lib/supabase/client';

export default function HomePage() {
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
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-10">
        <h1 className="text-5xl font-bold text-gray-900 mb-4">
          {user ? `Welcome back${user.email ? `, ${user.email.split('@')[0]}` : ''}!` : 'Welcome'}
        </h1>
        <p className="text-xl text-gray-700 leading-relaxed">
          Upload and manage your S-Pankki bank statements with privacy-first extraction.
        </p>
        {!user && (
          <div className="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
            <p className="text-sm text-yellow-800 flex items-center space-x-2">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <span>You are not signed in. Use the navigation bar to sign in.</span>
            </p>
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Link
          href="/statements/new"
          className="bg-white rounded-xl border-2 border-gray-200 p-8 hover:border-blue-500 hover:shadow-xl transition-all duration-200 group"
        >
          <div className="text-4xl mb-4">📄</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-3 group-hover:text-blue-600 transition">
            Upload Statement
          </h2>
          <p className="text-base text-gray-600 leading-relaxed">
            Upload a new PDF statement to extract transactions
          </p>
        </Link>
        <Link
          href="/statements"
          className="bg-white rounded-xl border-2 border-gray-200 p-8 hover:border-blue-500 hover:shadow-xl transition-all duration-200 group"
        >
          <div className="text-4xl mb-4">📋</div>
          <h2 className="text-2xl font-bold text-gray-900 mb-3 group-hover:text-blue-600 transition">
            View Statements
          </h2>
          <p className="text-base text-gray-600 leading-relaxed">
            Browse all your uploaded statements
          </p>
        </Link>
      </div>
    </div>
  );
}
