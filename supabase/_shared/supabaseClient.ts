/**
 * Supabase client for Edge Functions.
 *
 * Uses the service role key, which bypasses RLS. This key is injected by the Supabase
 * runtime and is never sent to the browser.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

if (!supabaseUrl || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
}

export const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export const isConfigured = (): boolean => Boolean(supabaseUrl && serviceRoleKey);
export const serviceRoleSecret = serviceRoleKey;
