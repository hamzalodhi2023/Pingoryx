import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth, useUser } from '@clerk/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createAuthedClient,
  isAuthVerificationError,
  isSupabaseConfigured,
  supabaseConfigIssue,
} from '../lib/supabase';
import {
  createWorkspace as createWorkspaceApi,
  fetchMemberships,
  fetchWorkspaces,
  syncProfile,
} from '../lib/api';
import type { Profile, Workspace, WorkspaceKind, WorkspaceRole } from '../lib/types';

const storageKey = (userId: string) => `pingoryx:workspace:${userId}`;

function toMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : 'Something went wrong.';
}

/** Keep the database error, but add the one thing that actually fixes it. */
function withAuthHint(message: string): string {
  if (!isAuthVerificationError(message)) return message;
  return `${message} — Supabase could not verify the Clerk session token. Register Clerk under Authentication → Sign In / Providers → Third-Party Auth in the Supabase dashboard (domain: <your-instance>.clerk.accounts.dev) and make sure Clerk session tokens carry the "role": "authenticated" claim.`;
}

export function isSchemaMissing(message: string | null | undefined): boolean {
  if (!message) return false;
  return /does not exist|permission denied for schema public|Could not find the (table|function)/i.test(message);
}

interface AppContextValue {
  client: SupabaseClient | null;
  ready: boolean;
  error: string | null;
  configurationIssue: string | null;
  profile: Profile | null;
  workspaces: Workspace[];
  workspace: Workspace | null;
  role: WorkspaceRole | null;
  canWrite: boolean;
  isAdmin: boolean;
  needsWorkspace: boolean;
  switchWorkspace: (id: string) => void;
  createWorkspace: (
    kind: WorkspaceKind,
    data: { name?: string | null; slug?: string | null; logoUrl?: string | null; description?: string | null },
  ) => Promise<Workspace>;
  refresh: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const { user } = useUser();

  // `useAuth().getToken()` is the documented source for the Clerk session token. It is
  // resolved per request, so an expired token is never reused and a token is never
  // cached from an older session.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const [profile, setProfile] = useState<Profile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [roles, setRoles] = useState<Record<string, WorkspaceRole>>({});
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configurationIssue = useMemo(() => supabaseConfigIssue(), []);

  const client = useMemo(() => {
    if (!isLoaded || !isSignedIn) return null;
    return createAuthedClient(async () => {
      const token = await getTokenRef.current();
      // Returning null would silently send the request as an anonymous caller and turn a
      // session problem into a confusing "permission denied" error.
      if (!token) throw new Error('Clerk did not return a session token. Reload the page and try again.');
      return token;
    });
  }, [isLoaded, isSignedIn]);

  const load = useCallback(async () => {
    if (!client || !userId) {
      setReady(true);
      return;
    }

    if (!isSupabaseConfigured()) {
      setError(supabaseConfigIssue());
      setReady(true);
      return;
    }

    try {
      const [nextWorkspaces, memberships] = await Promise.all([
        fetchWorkspaces(client),
        fetchMemberships(client),
      ]);

      const roleMap: Record<string, WorkspaceRole> = {};
      for (const membership of memberships) {
        if (membership.status === 'active') roleMap[membership.organization_id] = membership.role;
      }

      setWorkspaces(nextWorkspaces);
      setRoles(roleMap);
      setError(null);

      // Alert emails link to /dashboard, /monitors/:id and /incidents with
      // ?workspace=<organization id>. Honour it once so the recipient lands in the
      // workspace that owns the monitor, persist it, and then remove the parameter so
      // a later manual workspace switch is not overridden on the next refresh.
      let requestedWorkspace: string | null = null;
      try {
        requestedWorkspace = new URL(window.location.href).searchParams.get('workspace');
      } catch {
        requestedWorkspace = null;
      }
      const requestedIsMember =
        requestedWorkspace !== null && nextWorkspaces.some((w) => w.id === requestedWorkspace);

      if (requestedIsMember && requestedWorkspace) {
        try {
          window.localStorage.setItem(storageKey(userId), requestedWorkspace);
        } catch {
          // ignore unavailable storage
        }
      }

      setCurrentId((previous) => {
        const stored = window.localStorage.getItem(storageKey(userId));
        const candidate =
          requestedIsMember && requestedWorkspace ? requestedWorkspace : (previous ?? stored);
        if (candidate && nextWorkspaces.some((w) => w.id === candidate)) return candidate;
        return nextWorkspaces[0]?.id ?? null;
      });

      if (requestedIsMember) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('workspace');
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore history failures
        }
      }
    } catch (loadError) {
      setError(withAuthHint(toMessage(loadError)));
    } finally {
      setReady(true);
    }
  }, [client, userId]);

  const syncAttempts = useRef(0);
  const syncedUser = useRef<string | null>(null);

  const refreshProfile = useCallback(async () => {
    if (!client || !user) return;
    const synced = await syncProfile(client, {
      email: user.primaryEmailAddress?.emailAddress ?? '',
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.imageUrl,
    });
    setProfile(synced);
  }, [client, user]);

  useEffect(() => {
    if (!client || !user) return;
    if (syncedUser.current === user.id) return;

    let cancelled = false;

    (async () => {
      try {
        await refreshProfile();
        if (cancelled) return;
        syncedUser.current = user.id;
        syncAttempts.current = 0;
        await load();
      } catch (syncError) {
        if (cancelled) return;
        // A brand new session may not be ready for the first request; retry a few times.
        if (syncAttempts.current < 3) {
          syncAttempts.current += 1;
          window.setTimeout(() => {
            if (!cancelled) void load();
          }, 1200);
        } else {
          setError(withAuthHint(toMessage(syncError)));
          setReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [client, user, refreshProfile, load]);

  useEffect(() => {
    if (!client) return;
    void load();
  }, [client, load]);

  const switchWorkspace = useCallback(
    (id: string) => {
      setCurrentId(id);
      if (userId) {
        try {
          window.localStorage.setItem(storageKey(userId), id);
        } catch {
          // ignore unavailable storage
        }
      }
    },
    [userId],
  );

  const createWorkspace = useCallback(
    async (
      kind: WorkspaceKind,
      data: { name?: string | null; slug?: string | null; logoUrl?: string | null; description?: string | null },
    ) => {
      if (!client) throw new Error('Not signed in.');
      const workspace = await createWorkspaceApi(client, kind, data);
      await load();
      switchWorkspace(workspace.id);
      return workspace;
    },
    [client, load, switchWorkspace],
  );

  const workspace = useMemo(
    () => workspaces.find((candidate) => candidate.id === currentId) ?? null,
    [workspaces, currentId],
  );

  const role = currentId ? roles[currentId] ?? null : null;
  const needsWorkspace = ready && workspaces.length === 0;

  const value = useMemo<AppContextValue>(
    () => ({
      client,
      ready,
      error,
      configurationIssue,
      profile,
      workspaces,
      workspace,
      role,
      canWrite: role !== null && role !== 'viewer',
      isAdmin: role === 'owner' || role === 'admin',
      needsWorkspace,
      switchWorkspace,
      createWorkspace,
      refresh: load,
      refreshProfile,
    }),
    [
      client,
      ready,
      error,
      configurationIssue,
      profile,
      workspaces,
      workspace,
      role,
      needsWorkspace,
      switchWorkspace,
      createWorkspace,
      load,
      refreshProfile,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}

/** Client guaranteed non-null inside authenticated, configured screens. */
export function useClient(): SupabaseClient {
  const { client } = useApp();
  if (!client) throw new Error('Supabase client is not available');
  return client;
}
