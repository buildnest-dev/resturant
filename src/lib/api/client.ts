/**
 * Talks to /api/rpc. Live screens are kept fresh by polling: all queries on the page go in ONE
 * request every few seconds, and again right after any change this screen makes.
 */

export class ApiError extends Error {
  data: { code?: string; message?: string };
  constructor(data: { code?: string; message?: string }) {
    super(data.message ?? data.code ?? 'Request failed');
    this.data = data;
  }
}

export interface Snapshot {
  data: unknown;
  error: ApiError | null;
}

interface Entry {
  name: string;
  args: Record<string, unknown>;
  snapshot: Snapshot;
  json: string;
  applied: number;
  listeners: Set<() => void>;
}

type Reply = { value?: unknown; error?: { code?: string; message?: string } };

const TOKEN_KEY = 'zaqsa.session';
const EMPTY: Snapshot = { data: undefined, error: null };
export const POLL_MS = 3000;
const MAX_BATCH = 30;

interface Options {
  fetch?: typeof fetch;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  pollMs?: number;
}

export function createClient(options: Options = {}) {
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const storage = options.storage !== undefined ? options.storage : typeof window === 'undefined' ? null : window.localStorage;
  const pollMs = options.pollMs ?? POLL_MS;

  const entries = new Map<string, Entry>();
  const authListeners = new Set<() => void>();
  let token: string | null = storage?.getItem(TOKEN_KEY) ?? null;
  let generation = 0; // bumps when the signed-in person changes; older answers are then ignored
  let sequence = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let queued = false;

  async function post(body: unknown): Promise<any> {
    const response = await doFetch('/api/rpc', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const reply = await response.json().catch(() => null);
    if (!reply) throw new ApiError({ code: 'SERVER_ERROR' });
    if (!response.ok) throw new ApiError(reply.error ?? { code: 'SERVER_ERROR' });
    return reply;
  }

  function setToken(next: string | null) {
    if (next === token) return;
    token = next;
    generation++;
    if (next) storage?.setItem(TOKEN_KEY, next);
    else storage?.removeItem(TOKEN_KEY);
    for (const entry of entries.values()) {
      entry.snapshot = EMPTY;
      entry.json = '';
      entry.listeners.forEach((l) => l());
    }
    authListeners.forEach((l) => l());
    soon();
  }

  /** The server no longer knows this session. A guest's calls carry their own visit token instead. */
  function sessionGone(error: ApiError, args: Record<string, unknown>) {
    if (error.data.code !== 'NOT_SIGNED_IN' || !token || 'visitToken' in args) return false;
    setToken(null);
    return true;
  }

  function apply(entry: Entry, reply: Reply, started: number) {
    if (started < entry.applied) return; // an older request answered late
    // A server fault keeps what is on screen and tries again on the next tick.
    if (reply.error?.code === 'SERVER_ERROR') return;
    entry.applied = started;
    const json = JSON.stringify(reply);
    if (json === entry.json) return;
    entry.json = json;
    entry.snapshot = reply.error ? { data: undefined, error: new ApiError(reply.error) } : { data: reply.value, error: null };
    entry.listeners.forEach((l) => l());
  }

  /** Fetches every query on the page. Network trouble is not an error: the next tick tries again. */
  async function refresh(): Promise<void> {
    const all = [...entries.values()];
    for (let from = 0; from < all.length; from += MAX_BATCH) {
      const batch = all.slice(from, from + MAX_BATCH);
      const started = ++sequence;
      const startedGeneration = generation;
      let results: Reply[];
      try {
        results = (await post({ calls: batch.map((e) => ({ name: e.name, args: e.args })) })).results;
      } catch {
        return;
      }
      if (generation !== startedGeneration) return;
      for (let i = 0; i < batch.length; i++) {
        const { error } = results[i];
        if (error && sessionGone(new ApiError(error), batch[i].args)) return;
        apply(batch[i], results[i], started);
      }
    }
  }

  function schedule() {
    if (timer || entries.size === 0) return;
    timer = setTimeout(async () => {
      timer = null;
      if (typeof document === 'undefined' || !document.hidden) await refresh();
      schedule();
    }, pollMs);
  }

  /** Several queries appearing in the same render go out together. */
  function soon() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      void refresh().then(schedule);
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && entries.size) soon();
    });
  }

  return {
    keyOf: (name: string, args: Record<string, unknown>) => `${name} ${JSON.stringify(args)}`,

    subscribe(name: string, args: Record<string, unknown>, listener: () => void): () => void {
      const key = this.keyOf(name, args);
      let entry = entries.get(key);
      if (!entry) {
        entry = { name, args, snapshot: EMPTY, json: '', applied: 0, listeners: new Set() };
        entries.set(key, entry);
        soon();
      }
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
        if (entry.listeners.size) return;
        entries.delete(key);
        if (!entries.size && timer) {
          clearTimeout(timer);
          timer = null;
        }
      };
    },

    snapshot(name: string, args: Record<string, unknown>): Snapshot {
      return entries.get(this.keyOf(name, args))?.snapshot ?? EMPTY;
    },

    /** A mutation or action. Resolves after the screen's queries have caught up with it. */
    async call(name: string, args: Record<string, unknown> = {}): Promise<any> {
      let value: unknown;
      try {
        value = (await post({ name, args })).value;
      } catch (error) {
        if (error instanceof ApiError) sessionGone(error, args);
        throw error;
      }
      await refresh();
      return value;
    },

    refresh,
    setToken,
    token: () => token,
    onAuthChange(listener: () => void) {
      authListeners.add(listener);
      return () => void authListeners.delete(listener);
    },
  };
}

export type Client = ReturnType<typeof createClient>;
