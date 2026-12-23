import { describe, expect, it, vi } from 'vitest';
import { createClient } from './client';

const reply = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const tick = () => new Promise((r) => setTimeout(r, 5));
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

/** A fake server: `answer` gives the result of one query by name. */
function fake(answer: (name: string) => unknown) {
  return vi.fn((_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(init!.body as string);
    if (body.calls) return reply({ results: body.calls.map((c: { name: string }) => answer(c.name)) });
    return reply({ value: 'done' });
  });
}

describe('client', () => {
  it('sends queries of one render in one request and re-reads them after a mutation', async () => {
    let n = 1;
    const fetch = fake(() => ({ value: n }));
    const client = createClient({ fetch: fetch as never, storage: memory(), pollMs: 10_000 });
    const seen = vi.fn();
    const stopA = client.subscribe('a:one', {}, seen);
    const stopB = client.subscribe('b:two', {}, seen);
    await tick();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(client.snapshot('a:one', {}).data).toBe(1);
    n = 2;
    await client.call('a:change');
    expect(client.snapshot('b:two', {}).data).toBe(2);
    stopA();
    stopB();
  });

  it('keeps the old data through a server fault and reports a refusal', async () => {
    let result: unknown = { value: 'first' };
    const client = createClient({ fetch: fake(() => result) as never, storage: memory(), pollMs: 10_000 });
    const stop = client.subscribe('a:one', {}, () => {});
    await tick();
    result = { error: { code: 'SERVER_ERROR' } };
    await client.refresh();
    expect(client.snapshot('a:one', {}).data).toBe('first');
    result = { error: { code: 'FORBIDDEN' } };
    await client.refresh();
    expect(client.snapshot('a:one', {}).error?.data.code).toBe('FORBIDDEN');
    stop();
  });

  it('forgets a session the server no longer knows, but not for a guest call', async () => {
    const storage = memory();
    const fetch = fake(() => ({ error: { code: 'NOT_SIGNED_IN' } }));
    const client = createClient({ fetch: fetch as never, storage, pollMs: 10_000 });
    client.setToken('abc');
    const stopGuest = client.subscribe('visits:guestView', { visitToken: 'v' }, () => {});
    await tick();
    expect(client.token()).toBe('abc');
    stopGuest();
    const stopStaff = client.subscribe('orders:live', { hostSlug: 'x' }, () => {});
    await tick();
    expect(client.token()).toBeNull();
    expect(storage.getItem('zaqsa.session')).toBeNull();
    stopStaff();
  });
});
