'use client';

import React, { useState } from 'react';
import { useAction, useConvexAuth, useMutation, useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { friendlyError } from '../lib/live/config';

const field = 'w-full rounded-lg bg-[#041d1e] border border-white/15 px-4 py-3 text-[#f5eedc] placeholder:text-[#f5eedc]/40 focus:outline-none focus:border-[#e9b938]';
const primary = 'w-full rounded-lg bg-[#e9b938] text-[#07292a] font-semibold py-3 cursor-pointer disabled:opacity-50';
const light = 'rounded-lg border border-[#07292a]/25 bg-white px-3 py-2 text-sm text-[#07292a]';
const btn = 'px-3 py-1.5 rounded-lg border border-[#07292a] text-xs font-semibold cursor-pointer hover:bg-[#07292a] hover:text-[#f5eedc] disabled:opacity-40';
const card = 'bg-white border border-[#07292a]/12 rounded-2xl p-5';

function Frame({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#07292a] text-[#f5eedc] flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <p className="font-display text-[#e9b938] text-2xl mb-6">ZAQSA team</p>
        <h1 className="font-display text-3xl mb-2">{title}</h1>
        {hint && <p className="text-sm text-[#f5eedc]/70 mb-6">{hint}</p>}
        {children}
      </div>
    </div>
  );
}

function SignInForm() {
  const { signIn } = useAuthActions();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn('password', { flow: 'signIn', email: email.trim().toLowerCase(), password });
    } catch {
      setError('Wrong e-mail or password.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Team sign-in" hint="For the ZAQSA team only.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">E-mail</span>
          <input className={`${field} mt-1`} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">Password</span>
          <input className={`${field} mt-1`} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </Frame>
  );
}

function SetupTeam() {
  const { signIn } = useAuthActions();
  const p = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const [email, setEmail] = useState(p.get('email') ?? '');
  const [code, setCode] = useState(p.get('code') ?? '');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) return setError('The two passwords are different.');
    setBusy(true);
    setError(null);
    try {
      await signIn('team-setup', { email, code, password });
      window.history.replaceState(null, '', '/platform');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Choose your password" hint="Your invite works once and for 24 hours.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">E-mail</span><input className={`${field} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">Invite code</span><input className={`${field} mt-1`} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">New password (10 or more characters)</span><input className={`${field} mt-1`} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">Type it again</span><input className={`${field} mt-1`} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !email || !code || password.length < 10}>{busy ? 'Saving…' : 'Save password and sign in'}</button>
      </form>
    </Frame>
  );
}

function Approval() {
  const approve = useAction(api.platformAuth.approve);
  const { signOut } = useAuthActions();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await approve({ code });
      if (!r.ok) setError(r.message ?? 'That did not work.');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Approval code" hint="Open admin.zaqsa.com, approve this sign-in, then type the code it shows.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#f5eedc]/80">Approval code</span><input className={`${field} mt-1`} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !code}>{busy ? 'Checking…' : 'Continue'}</button>
        <button type="button" className="mt-4 text-sm underline cursor-pointer" onClick={() => void signOut()}>Sign out</button>
      </form>
    </Frame>
  );
}

const STAGES = ['new', 'contacted', 'demo', 'won', 'lost'];

function Leads({ onCreate }: { onCreate: (l: { id: Id<'leads'>; restaurantName: string }) => void }) {
  const leads = useQuery(api.platform.listLeads);
  const update = useMutation(api.platform.updateLead);
  if (!leads) return <p className="text-sm">Loading…</p>;
  if (leads.length === 0) return <p className="text-sm text-[#5a6a69]">No demo requests yet. They appear here when someone fills the form on the public site.</p>;
  return (
    <div className="space-y-3">
      {leads.map((l) => (
        <div key={l.id} className={`${card} flex flex-wrap items-center gap-3`}>
          <div className="flex-1 min-w-[12rem]">
            <p className="font-semibold">{l.restaurantName} <span className="font-normal text-[#5a6a69]">· {l.city}</span></p>
            <p className="text-sm text-[#5a6a69]">{l.name} · {[l.phone, l.email].filter(Boolean).join(' · ')}</p>
          </div>
          <select aria-label={`Stage for ${l.restaurantName}`} className={light} value={l.stage} onChange={(e) => void update({ leadId: l.id, stage: e.target.value, notes: l.notes })}>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button className={btn} onClick={() => onCreate({ id: l.id, restaurantName: l.restaurantName })}>Create restaurant</button>
        </div>
      ))}
    </div>
  );
}

function Restaurants({ prefill, clearPrefill }: { prefill: { id: Id<'leads'>; restaurantName: string } | null; clearPrefill: () => void }) {
  const list = useQuery(api.platform.listRestaurants);
  const create = useMutation(api.platform.createRestaurant);
  const goLive = useMutation(api.platform.goLive);
  const suspend = useMutation(api.platform.suspend);
  const resume = useMutation(api.platform.resume);
  const [f, setF] = useState({ name: prefill?.restaurantName ?? '', slug: '', ownerName: '', ownerEmail: '', gstin: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const run = (p: Promise<unknown>, ok: string) => p.then(() => setMsg(ok)).catch((e) => setMsg(friendlyError(e)));

  return (
    <div className="space-y-6">
      <form
        className={`${card} grid sm:grid-cols-2 gap-3 text-sm`}
        onSubmit={(e) => {
          e.preventDefault();
          void run(create({ ...f, gstin: f.gstin || undefined, leadId: prefill?.id }).then(() => { clearPrefill(); setF({ name: '', slug: '', ownerName: '', ownerEmail: '', gstin: '' }); }), 'Restaurant created. The owner has been sent an invite.');
        }}
      >
        <h2 className="font-display text-xl font-semibold sm:col-span-2">New restaurant</h2>
        <label className="flex flex-col gap-1">Restaurant name<input className={light} required value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="flex flex-col gap-1">Address name (3 to 30 letters or digits)<input className={light} required value={f.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} /></label>
        <label className="flex flex-col gap-1">Owner name<input className={light} required value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} /></label>
        <label className="flex flex-col gap-1">Owner e-mail<input className={light} type="email" required value={f.ownerEmail} onChange={(e) => set('ownerEmail', e.target.value)} /></label>
        <label className="flex flex-col gap-1">GSTIN (optional)<input className={light} value={f.gstin} onChange={(e) => set('gstin', e.target.value)} /></label>
        <div className="sm:col-span-2 flex items-center gap-3">
          <button className="px-4 py-2 rounded-lg bg-[#07292a] text-[#f5eedc] font-semibold cursor-pointer">Create restaurant</button>
          {prefill && <span className="text-xs text-[#5a6a69]">From the request by {prefill.restaurantName}</span>}
        </div>
      </form>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {!list ? <p className="text-sm">Loading…</p> : list.length === 0 ? <p className="text-sm text-[#5a6a69]">No restaurants yet.</p> : (
        <div className="space-y-3">
          {list.map((r) => (
            <div key={r.id} className={`${card} flex flex-wrap items-center gap-3`}>
              <div className="flex-1 min-w-[12rem]">
                <p className="font-semibold">{r.name} <span className="font-normal text-[#5a6a69]">· {r.slug}</span></p>
                <p className="text-sm text-[#5a6a69]">{r.status} · setup {r.setupDone} of {r.setupTotal}</p>
              </div>
              {r.status !== 'suspended' && r.status !== 'live' && (
                <button className={btn} disabled={r.setupDone < r.setupTotal} onClick={() => void run(goLive({ restaurantId: r.id }), `${r.name} is live.`)}>Open to guests</button>
              )}
              {r.status !== 'suspended' ? (
                <button className={btn} onClick={() => { const reason = window.prompt('Why are you suspending this restaurant?'); if (reason !== null) void run(suspend({ restaurantId: r.id, reason }), `${r.name} is suspended.`); }}>Suspend</button>
              ) : (
                <button className={btn} onClick={() => void run(resume({ restaurantId: r.id }), `${r.name} is back.`)}>Resume</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Panel({ name }: { name: string }) {
  const { signOut } = useAuthActions();
  const end = useMutation(api.platformAuth.endApproval);
  const [tab, setTab] = useState<'leads' | 'restaurants'>('leads');
  const [prefill, setPrefill] = useState<{ id: Id<'leads'>; restaurantName: string } | null>(null);
  return (
    <div className="min-h-screen bg-[#f6f1e7] text-[#172828]">
      <header className="bg-[#041d1e] text-[#f5eedc] px-4 sm:px-8 py-3 flex items-center justify-between">
        <span className="font-display text-[#e9b938] text-xl">ZAQSA team</span>
        <div className="flex items-center gap-4 text-sm">
          <span>{name}</span>
          <button className="rounded-lg border border-white/20 px-3 py-1.5 cursor-pointer" onClick={() => void end().finally(() => signOut())}>Sign out</button>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div role="tablist" className="flex gap-2">
          {(['leads', 'restaurants'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${tab === t ? 'bg-[#07292a] text-[#f5eedc]' : 'bg-white border border-[#07292a]/15'}`}>
              {t === 'leads' ? 'Demo requests' : 'Restaurants'}
            </button>
          ))}
        </div>
        {tab === 'leads' ? <Leads onCreate={(l) => { setPrefill(l); setTab('restaurants'); }} /> : <Restaurants key={prefill?.id ?? 'none'} prefill={prefill} clearPrefill={() => setPrefill(null)} />}
      </main>
    </div>
  );
}

export function TeamApp() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.platformAuth.me);
  const { signOut } = useAuthActions();
  const path = typeof window === 'undefined' ? '/' : window.location.pathname;
  if (isLoading) return <Frame title="Loading…" />;
  if (!isAuthenticated) return path === '/setup-team' ? <SetupTeam /> : <SignInForm />;
  if (me === undefined) return <Frame title="Loading…" />;
  if (me === null) {
    return (
      <Frame title="Not on the team" hint="This account is not a ZAQSA team account.">
        <button className={primary} onClick={() => void signOut()}>Sign out</button>
      </Frame>
    );
  }
  if (!me.approved) return <Approval />;
  return <Panel name={me.name} />;
}
