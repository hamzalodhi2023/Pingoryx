/**
 * Supabase client for the Pingoryx frontend.
 *
 * Authentication: Clerk is a first-class Supabase third-party auth provider, so every
 * request carries the Clerk session token as a Bearer token. Supabase verifies it and
 * exposes the Clerk user id as `auth.jwt() ->> 'sub'`, which is what every RLS policy
 * compares against. The anon key alone has no table access.
 *
 * The service role key is never used here and must never be added to a VITE_ variable.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const isSupabaseConfigured = (): boolean => Boolean(supabaseUrl && supabaseAnonKey);

/** Human readable explanation of what is missing, or null when configured. */
export const supabaseConfigIssue = (): string | null => {
  if (supabaseUrl && supabaseAnonKey) return null;
  const missing = [
    !supabaseUrl ? 'VITE_SUPABASE_URL' : null,
    !supabaseAnonKey ? 'VITE_SUPABASE_ANON_KEY' : null,
  ].filter(Boolean);
  return `Missing ${missing.join(' and ')}. Add them to frontend/.env.local and restart the dev server.`;
};

export const envStatus = {
  supabaseUrl: Boolean(supabaseUrl),
  supabaseAnonKey: Boolean(supabaseAnonKey),
  configured: isSupabaseConfigured(),
};

let anonClient: SupabaseClient | null = null;

/** Session-less client. Only the public status page RPC works with it. */
export function getAnonClient(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!anonClient) {
    anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return anonClient;
}

/**
 * True when PostgREST rejected the request because it could not verify the JWT
 * signature, e.g. `PGRST301` "No suitable key or wrong key type". That is a
 * Supabase-side configuration problem (the Clerk provider is not registered, or is
 * registered with a different Clerk domain), never an RLS or table problem.
 */
export const isAuthVerificationError = (message: string | null | undefined): boolean => {
  if (!message) return false;
  return /PGRST301|No suitable key or wrong key type|JWT verification failed|invalid JWT/i.test(message);
};

/**
 * Build a client that authenticates every request with a fresh Clerk session token.
 * `getToken` is called per request, so an expired token is never reused.
 */
export function createAuthedClient(getToken: () => Promise<string | null>): SupabaseClient | null {
  if (!supabaseUrl || !supabaseAnonKey) return null;

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    accessToken: async () => {
      try {
        return await getToken();
      } catch {
        return null;
      }
    },
  });
}
