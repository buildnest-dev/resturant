/** The hooks the screens use: useQuery, useMutation, useAction and sign-in. */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { getFunctionName, type FunctionReference, type OptionalRestArgs } from 'convex/server';
import { ApiError, createClient, type Client } from './client';

let shared: Client | null = null;
const client = () => (shared ??= createClient());

type Query = FunctionReference<'query'>;

/** `undefined` while loading. A refusal from the server is thrown, for an error boundary. */
export function useQuery<Q extends Query>(ref: Q, ...rest: [Q['_args'] | 'skip'] | OptionalRestArgs<Q>): Q['_returnType'] | undefined {
  const name = getFunctionName(ref);
  const args = (rest[0] ?? {}) as Record<string, unknown> | 'skip';
  const key = args === 'skip' ? '' : client().keyOf(name, args);
  // `key` stands for name and args, so a new args object with the same values does not resubscribe.
  const subscribe = useCallback((onChange: () => void) => (args === 'skip' ? () => {} : client().subscribe(name, args, onChange)), [key]);
  const read = () => (args === 'skip' ? undefined : client().snapshot(name, args));
  const snapshot = useSyncExternalStore(subscribe, read, () => undefined);
  if (snapshot?.error) throw snapshot.error;
  return snapshot?.data as Q['_returnType'] | undefined;
}

function useCall<F extends FunctionReference<'mutation' | 'action'>>(ref: F) {
  const name = getFunctionName(ref);
  return useMemo(() => (...args: OptionalRestArgs<F>) => client().call(name, (args[0] ?? {}) as Record<string, unknown>) as Promise<F['_returnType']>, [name]);
}
export const useMutation = <F extends FunctionReference<'mutation'>>(ref: F) => useCall<F>(ref);
export const useAction = <F extends FunctionReference<'action'>>(ref: F) => useCall<F>(ref);

export function useAuth(): { isLoading: boolean; isAuthenticated: boolean } {
  const token = useSyncExternalStore(
    (onChange) => client().onAuthChange(onChange),
    () => client().token(),
    () => null
  );
  return { isLoading: false, isAuthenticated: Boolean(token) };
}

const PROVIDERS = {
  'staff-pin': 'auth:staffPin',
  password: 'auth:password',
  'team-setup': 'auth:teamSetup',
  reset: 'auth:reset',
  'owner-setup': 'auth:ownerSetup',
  'kitchen-device': 'auth:kitchenDevice',
} as const;

export function useAuthActions() {
  return useMemo(
    () => ({
      async signIn(provider: keyof typeof PROVIDERS, params: Record<string, string>): Promise<void> {
        const result = (await client().call(PROVIDERS[provider], params)) as { ok: boolean; token?: string; message?: string };
        if (!result.ok || !result.token) throw new ApiError({ code: 'BAD_INPUT', message: result.message });
        client().setToken(result.token);
      },
      async signOut(): Promise<void> {
        // The browser forgets the session even if the server cannot be reached.
        await client().call('auth:signOut', {}).catch(() => {});
        client().setToken(null);
      },
    }),
    []
  );
}
