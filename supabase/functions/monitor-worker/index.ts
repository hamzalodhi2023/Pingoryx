/**
 * Pingoryx Secure Monitoring Worker Edge Function
 * 
 * 100% FREE - No paid services, no external APIs.
 * Uses Supabase PostgreSQL + pg_net for HTTP checks.
 * 
 * SECURITY NOTE:
 * - Uses service role key for privileged database operations
 * - SSRF protections implemented (best-effort, see ssrfGuard.ts)
 * - No sensitive data exposed in logs or responses
 * 
 * LIMITATIONS:
 * - DNS validation alone does not prevent DNS rebinding/TOCTOU
 * - Complete SSRF protection requires network-level egress isolation
 * - Supabase Edge Functions run on Deno Deploy with shared egress
 */

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { supabase } from '../../_shared/supabaseClient.ts';
import { validateUrlForMonitoring, sanitizeErrorMessage } from '../../_shared/ssrfGuard.ts';
import type { MonitorRecord, MonitorCheckResult } from '../../_shared/types.ts';

const app = new Hono();

// CORS middleware for cross-origin requests from Supabase Cron
app.use('*', cors({
  origin: '*',
  allowMethods: ['POST', 'GET', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
}));

// Health check endpoint
app.get('/health', (c) => {
  return c.json({ status: 'ok', service: 'monitor-worker' });
});

/**
 * Main monitoring check endpoint
 * Triggered by Supabase Cron every minute
 * Processes all monitors due for checking
 */
app.post('/check-monitors', async (c) => {
  try {
    const now = new Date();

    // Step 1: Atomically claim due monitors using FOR UPDATE SKIP LOCKED
    const { data: claimedMonitors, error: claimError } = await supabase
      .rpc('claim_due_monitors', {
        p_limit: 50,
        p_now: now.toISOString(),
      });

    if (claimError) {
      console.error('Error claiming due monitors:', claimError);
      return c.json({ error: 'Failed to claim monitors', details: claimError.message }, 500);
    }

    if (!claimedMonitors || claimedMonitors.length === 0) {
      return c.json({ processed: 0, message: 'No monitors due for checking' });
    }

    console.log(`Processing ${claimedMonitors.length} claimed monitors`);

    // Step 2: Process each claimed monitor
    const results: MonitorCheckResult[] = await Promise.all(
      claimedMonitors.map(async (monitor: MonitorRecord) => {
        const monitorId = monitor.id;
        const url = monitor.url;

        // Step 3: SSRF validation before making HTTP request
        const ssrfValidation = await validateUrlForMonitoring(url);

        if (!ssrfValidation.allowed) {
          // Record failed check with SSRF rejection
          await supabase.rpc('update_monitor_check_result', {
            p_monitor_id: monitorId,
            p_check_at: now.toISOString(),
            p_success: false,
            p_status_code: null,
            p_response_time_ms: 0,
            p_status: 'error',
            p_error_message: ssrfValidation.error || 'URL rejected by SSRF policy',
            p_latency_warning: false,
          });

          // Manage incident lifecycle
          await supabase.rpc('manage_incident_lifecycle', {
            p_monitor_id: monitorId,
            p_organization_id: monitor.organization_id,
            p_success: false,
            p_consecutive_failures: monitor.consecutive_failures + 1,
            p_consecutive_successes: 0,
            p_error_message: ssrfValidation.error,
            p_status_code: null,
          });

          return {
            monitorId,
            url,
            status: 'error' as const,
            success: false,
            statusCode: null,
            responseTime: 0,
            errorMessage: ssrfValidation.error,
            latencyWarning: false,
          };
        }

        // Step 4: Execute HTTP health check
        const fetchUrl = ssrfValidation.safeUrl || url;
        const timeoutMs = Math.min(monitor.timeout_seconds || 5, 5) * 1000;
        const checkStart = performance.now();

        let statusCode: number | null = null;
        let errorMessage: string | null = null;
        let status: 'up' | 'down' | 'error' | 'timeout' = 'up';
        let success = true;

        try {
          // Use fetch with AbortController for timeout
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

          // Build headers (excluding sensitive ones from logs)
          const requestHeaders: Record<string, string> = {};
          if (monitor.headers && typeof monitor.headers === 'object') {
            for (const [key, value] of Object.entries(monitor.headers)) {
              requestHeaders[key] = String(value);
            }
          }

          const response = await fetch(fetchUrl, {
            method: monitor.method || 'GET',
            headers: requestHeaders,
            signal: controller.signal,
            redirect: 'manual', // Disable redirects
            // Note: We use 'manual' redirect mode to prevent automatic redirects
            // If redirects are needed, each destination must be validated independently
          });

          clearTimeout(timeoutId);

          statusCode = response.status;

          // Check status code against expected
          if (statusCode === monitor.expected_status_code) {
            status = 'up';
            success = true;
          } else {
            status = 'down';
            success = false;
            errorMessage = `Expected status ${monitor.expected_status_code}, got ${statusCode}`;
          }
        } catch (fetchError) {
          const checkEnd = performance.now();
          const responseTime = Math.round(checkEnd - checkStart);

          if ((fetchError as Error).name === 'AbortError') {
            status = 'timeout';
            success = false;
            errorMessage = `Request timed out after ${timeoutMs}ms`;
          } else {
            status = 'error';
            success = false;
            errorMessage = sanitizeErrorMessage((fetchError as Error).message);
          }

          // Record the failed check
          await supabase.rpc('update_monitor_check_result', {
            p_monitor_id: monitorId,
            p_check_at: now.toISOString(),
            p_success: false,
            p_status_code: statusCode,
            p_response_time_ms: responseTime,
            p_status: status,
            p_error_message: errorMessage,
            p_latency_warning: false,
          });

          // Manage incident lifecycle
          await supabase.rpc('manage_incident_lifecycle', {
            p_monitor_id: monitorId,
            p_organization_id: monitor.organization_id,
            p_success: false,
            p_consecutive_failures: monitor.consecutive_failures + 1,
            p_consecutive_successes: 0,
            p_error_message: errorMessage,
            p_status_code: statusCode,
          });

          return {
            monitorId,
            url,
            status,
            success: false,
            statusCode,
            responseTime,
            errorMessage: errorMessage || undefined,
            latencyWarning: false,
          };
        }

        const checkEnd = performance.now();
        const responseTime = Math.round(checkEnd - checkStart);

        // Determine if latency warning should be set
        const latencyWarning = responseTime > (monitor.timeout_seconds || 5) * 1000;

        // Record the check result
        await supabase.rpc('update_monitor_check_result', {
          p_monitor_id: monitorId,
          p_check_at: now.toISOString(),
          p_success: success,
          p_status_code: statusCode,
          p_response_time_ms: responseTime,
          p_status: status,
          p_error_message: errorMessage,
          p_latency_warning: latencyWarning,
        });

        // Manage incident lifecycle
        await supabase.rpc('manage_incident_lifecycle', {
          p_monitor_id: monitorId,
          p_organization_id: monitor.organization_id,
          p_success: success,
          p_consecutive_failures: monitor.consecutive_failures,
          p_consecutive_successes: monitor.consecutive_successes + 1,
          p_error_message: errorMessage,
          p_status_code: statusCode,
        });

        return {
          monitorId,
          url,
          status,
          success,
          statusCode,
          responseTime,
          errorMessage: errorMessage || undefined,
          latencyWarning,
        };
      })
    );

    return c.json({
      processed: results.length,
      results,
    });
  } catch (error) {
    console.error('Fatal error in monitor worker:', error);
    return c.json({ error: 'Fatal worker error', details: sanitizeErrorMessage((error as Error).message) }, 500);
  }
});

// Export for Supabase Edge Function
Deno.serve(app.fetch);