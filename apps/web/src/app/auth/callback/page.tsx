'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createSupabaseClient } from '@/lib/supabase/client';

/**
 * Client-side callback page for handling OAuth callbacks
 * Supabase should automatically detect the code in the URL and exchange it
 * when detectSessionInUrl is enabled
 */
export default function AuthCallbackPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createSupabaseClient();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleCallback = async () => {
      try {
        // Wait for Supabase to fully initialize and process the URL
        // This ensures the code verifier is available in localStorage
        await new Promise(resolve => setTimeout(resolve, 500));

        // Check for code parameter (PKCE flow)
        const code = searchParams.get('code');
        
        if (!code) {
          // Check for hash fragments (implicit flow - fallback)
          if (typeof window !== 'undefined') {
            const hash = window.location.hash.substring(1);
            if (hash) {
              const params = new URLSearchParams(hash);
              const access_token = params.get('access_token');
              const refresh_token = params.get('refresh_token');
              const error_description = params.get('error_description');

              if (error_description) {
                router.push(`/auth?error=${encodeURIComponent(error_description)}`);
                return;
              }

              if (access_token && refresh_token) {
                const { data, error: sessionError } = await supabase.auth.setSession({
                  access_token,
                  refresh_token,
                });

                if (!sessionError && data.session) {
                  window.history.replaceState(null, '', '/auth/callback');
                  router.push('/');
                  router.refresh();
                  return;
                }
              }
            }
          }
          
          setError('No authentication code found');
          setTimeout(() => {
            router.push('/auth?error=missing_code');
          }, 2000);
          return;
        }

        // Exchange code for session
        // The code verifier should be in localStorage from when signInWithOAuth was called
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        
        if (exchangeError) {
          console.error('OAuth exchange error:', exchangeError);
          
          // Debug: Log localStorage to see what's stored
          if (typeof window !== 'undefined') {
            console.log('LocalStorage contents:');
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key && (key.includes('supabase') || key.includes('code') || key.includes('auth'))) {
                console.log(`  ${key}: ${localStorage.getItem(key)?.substring(0, 50)}...`);
              }
            }
          }
          
          setError(exchangeError.message);
          setTimeout(() => {
            router.push(`/auth?error=${encodeURIComponent(exchangeError.message)}`);
          }, 3000);
          return;
        }

        if (data.session) {
          // Success - redirect to home
          router.push('/');
          router.refresh();
        } else {
          setError('No session created after exchange');
          setTimeout(() => {
            router.push('/auth?error=no_session');
          }, 3000);
        }
      } catch (err: any) {
        console.error('Callback error:', err);
        setError(err.message || 'An unexpected error occurred');
        setTimeout(() => {
          router.push(`/auth?error=${encodeURIComponent(err.message || 'callback_failed')}`);
        }, 3000);
      }
    };

    handleCallback();
  }, [router, searchParams, supabase]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center max-w-md">
          <div className="bg-red-50 border-2 border-red-200 rounded-lg p-6">
            <p className="text-red-700 font-medium mb-2">Authentication Error</p>
            <p className="text-sm text-red-600 mb-4">{error}</p>
            <p className="text-xs text-red-500">Check browser console for details. Redirecting to sign in page...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
        <p className="text-lg text-gray-700">Completing sign in...</p>
        <p className="text-sm text-gray-500 mt-2">Please wait while we verify your credentials</p>
      </div>
    </div>
  );
}
