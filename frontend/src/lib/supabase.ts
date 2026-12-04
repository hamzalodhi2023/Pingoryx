/**
 * Supabase client for Pingoryx frontend.
 * 
 * Initialization is safe even when environment variables are missing.
 * When credentials are not configured, the client is created in a "disabled" state
 * where database operations will fail gracefully with a clear error message
 * rather than crashing the application.
 * 
 * Required environment variables (set via Vite):
 * - VITE_SUPABASE_URL: Your Supabase project URL
 * - VITE_SUPABASE_ANON_KEY: Your Supabase anonymous key
 * 
 * These are injected by Vite at build time. Never commit actual keys to the repository.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Read environment variables at module level (Vite injects import.meta.env)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Track whether Supabase is configured
let supabaseClient: SupabaseClient | null = null;
let isSupabaseReady = false;

// Create client only if both credentials are provided
if (supabaseUrl && supabaseAnonKey) {
  supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  isSupabaseReady = true;
} else {
  // Client not created - database operations will use the disabled client
  isSupabaseReady = false;
}

/**
 * Get the Supabase client instance.
 * Returns a disabled client if credentials are not configured.
 * Callers should check isSupabaseConfigured() before attempting database operations.
 */
export const getSupabaseClient = (): SupabaseClient | null => {
  return supabaseClient;
};

/**
 * Check if Supabase has been properly configured with valid credentials.
 * 
 * @returns true if Supabase URL and anon key are both set and client is ready
 */
export const isSupabaseConfigured = (): boolean => {
  return isSupabaseReady && !!supabaseClient;
};

/**
 * Check if Supabase is missing credentials.
 * 
 * @returns true if VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY are not set
 */
export const isSupabaseMissingCreds = (): boolean => {
  return !supabaseUrl || !supabaseAnonKey;
};

/**
 * Safe database query that handles missing credentials gracefully.
 * Returns an error object instead of throwing when Supabase is not configured.
 * 
 * @param fn Async function that uses the supabase client
 * @returns Result with data/error, where error indicates missing credentials
 */
export const safeSupabaseQuery = async <T>(
  fn: (client: SupabaseClient) => PromiseLike<any>
): Promise<{ data: T | null; error: string | null }> => {
  if (!isSupabaseConfigured()) {
    return { data: null, error: 'Supabase not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.' };
  }
  
  try {
    const result = await fn(supabaseClient!);
    return { data: result.data, error: result.error?.message ?? null };
  } catch (err: any) {
    return { data: null, error: err.message ?? 'Unknown error during Supabase operation' };
  }
};

/**
 * Export the supabase client as a named export for direct use,
 * but provide the safe alternatives above as preferred.
 */
export const supabase = supabaseClient !== null ? supabaseClient : null;

/**
 * Environment variable status for display to users
 */
export const envStatus = {
  supabaseUrl: !!supabaseUrl,
  supabaseAnonKey: !!supabaseAnonKey,
  configured: isSupabaseConfigured(),
};