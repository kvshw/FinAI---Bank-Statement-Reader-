import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Singleton pattern - create client once and reuse
let supabaseClient: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient {
  // Return existing client if available (singleton pattern)
  if (supabaseClient) {
    return supabaseClient;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Missing Supabase environment variables. Please check NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are set in apps/web/.env.local'
    );
  }

  // Create client with proper auth configuration
  // Note: Don't use custom storageKey for PKCE flow - it may interfere with code verifier storage
  supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true, // Important for OAuth callbacks
      // Removed custom storageKey - let Supabase use default for PKCE compatibility
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      flowType: 'pkce', // Use PKCE flow for OAuth (more secure)
    },
  });

  return supabaseClient;
}

export function createSupabaseClient(): SupabaseClient {
  return getSupabaseClient();
}

export function createSupabaseAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing Supabase environment variables');
  }

  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
