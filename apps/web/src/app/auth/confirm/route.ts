import { type EmailOtpType } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Handles email confirmation links from Supabase Auth
 * This route exchanges the token_hash for a session
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const next = searchParams.get('next') ?? '/';

  // Create redirect URL without the secret token
  const redirectTo = request.nextUrl.clone();
  redirectTo.pathname = next;
  redirectTo.searchParams.delete('token_hash');
  redirectTo.searchParams.delete('type');
  redirectTo.searchParams.delete('next');

  if (token_hash && type) {
    try {
      const supabase = await createSupabaseServerClient();

      const { error } = await supabase.auth.verifyOtp({
        type,
        token_hash,
      });

      if (!error) {
        // Successfully verified - redirect to home
        return NextResponse.redirect(redirectTo);
      } else {
        console.error('Email confirmation error:', error);
        // Redirect to error page with error message
        redirectTo.pathname = '/auth';
        redirectTo.searchParams.set('error', 'invalid_token');
        return NextResponse.redirect(redirectTo);
      }
    } catch (err) {
      console.error('Email confirmation exception:', err);
      redirectTo.pathname = '/auth';
      redirectTo.searchParams.set('error', 'invalid_token');
      return NextResponse.redirect(redirectTo);
    }
  }

  // Missing token_hash or type - redirect to error
  redirectTo.pathname = '/auth';
  redirectTo.searchParams.set('error', 'missing_token');
  return NextResponse.redirect(redirectTo);
}

