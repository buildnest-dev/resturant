'use client';

import React, { useState } from 'react';
import { useAction, useAuth, useAuthActions, useMutation, useQuery } from '../lib/api/react';
import { api } from '../../server/runtime/api';
import type { Id } from '../../server/types';
import { friendlyError } from '../lib/live/config';
import { DEMO_SLUGS } from '../lib/hosts';
import { ForgotPassword, ResetPassword } from './PasswordReset';

const field = 'w-full rounded-lg bg-[#f4eef5] border border-[#4b1d52]/15 px-4 py-3 text-[#231a26] placeholder:text-[#75697a] focus:outline-none focus:border-[#f0a500]';
const primary = 'w-full rounded-lg bg-[#4b1d52] text-white font-semibold py-3 cursor-pointer disabled:opacity-50';
const light = 'rounded-lg border border-[#4b1d52]/25 bg-[#f4eef5] px-3 py-2 text-sm text-[#4b1d52]';
const btn = 'px-3 py-1.5 rounded-lg border border-[#4b1d52] text-xs font-semibold cursor-pointer hover:bg-[#4b1d52] hover:text-white disabled:opacity-40';
const card = 'bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-5';

function Frame({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-[#231a26] flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <p className="font-display text-[#4b1d52] text-2xl mb-6">ZAQSA team</p>
        <h1 className="font-display text-3xl mb-2">{title}</h1>
        {hint && <p className="text-sm text-[#75697a] mb-6">{hint}</p>}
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
      await signIn('password', { email: email.trim().toLowerCase(), password });
    } catch {
      setError('Wrong e-mail or password.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Team sign-in" hint="For the ZAQSA team only.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#231a26]">E-mail</span>
          <input className={`${field} mt-1`} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#231a26]">Password</span>
          <input className={`${field} mt-1`} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#c8332b] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="text-sm mt-5"><a className="text-[#4b1d52] underline" href="/forgot-password">Forgot password?</a></p>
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
        <label className="block mb-4"><span className="text-sm text-[#231a26]">E-mail</span><input className={`${field} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#231a26]">Invite code</span><input className={`${field} mt-1`} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#231a26]">New password (10 or more characters)</span><input className={`${field} mt-1`} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#231a26]">Type it again</span><input className={`${field} mt-1`} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#c8332b] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !email || !code || password.length < 10}>{busy ? 'Saving…' : 'Save password and sign in'}</button>
      </form>
    </Frame>
  );
}

function Approval() {
  const approve = useAction(api.platformAuth.approve);
  const request = useAction(api.platformAuth.request);
  const [asked, setAsked] = useState(false);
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
  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await request({ device: navigator.userAgent });
      if (r.ok) setAsked(true);
      else setError(r.message ?? 'That did not work.');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Approval code" hint="Ask for approval, have an admin approve it on admin.zaqsa.com, then type the code they give you.">
      <form onSubmit={submit}>
        <button type="button" className={`${primary} mb-4`} disabled={busy} onClick={() => void ask()}>{asked ? 'Ask again' : 'Ask for approval'}</button>
        {asked && <p role="status" className="text-sm text-[#17804f] mb-4">Request sent. The code works for 10 minutes after approval.</p>}
        <label className="block mb-4"><span className="text-sm text-[#231a26]">Approval code</span><input className={`${field} mt-1`} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#c8332b] mb-4">{error}</p>}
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
  if (leads.length === 0) return <p className="text-sm text-[#75697a]">No demo requests yet. They appear here when someone fills the form on the public site.</p>;
  return (
    <div className="space-y-3">
      {leads.map((l) => (
        <div key={l.id} className={`${card} flex flex-wrap items-center gap-3`}>
          <div className="flex-1 min-w-[12rem]">
            <p className="font-semibold">{l.restaurantName} <span className="font-normal text-[#75697a]">· {l.city}</span></p>
            <p className="text-sm text-[#75697a]">{l.name} · {[l.phone, l.email].filter(Boolean).join(' · ')}</p>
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

function DemoData({ restaurantId, run }: { restaurantId: Id<'restaurants'>; run: (p: Promise<unknown>, ok: string) => Promise<void> }) {
  const load = useMutation(api.platform.loadDemo);
  const [pin, setPin] = useState('');
  const [waiterPin, setWaiterPin] = useState('');
  return (
    <form className="w-full flex flex-wrap items-end gap-3 text-sm" onSubmit={(e) => { e.preventDefault(); void run(load({ restaurantId, pin, waiterPin }), 'Demo data loaded. Staff IDs: M01, C01, K01, W01.'); }}>
      <label className="flex flex-col gap-1">PIN for M01, C01, K01 (6 digits)<input className={light} type="password" inputMode="numeric" autoComplete="new-password" required value={pin} onChange={(e) => setPin(e.target.value)} /></label>
      <label className="flex flex-col gap-1">Waiter W01 PIN (4 digits)<input className={light} type="password" inputMode="numeric" autoComplete="new-password" required value={waiterPin} onChange={(e) => setWaiterPin(e.target.value)} /></label>
      <button className={btn}>Load demo data</button>
    </form>
  );
}

function Restaurants({ prefill, clearPrefill }: { prefill: { id: Id<'leads'>; restaurantName: string } | null; clearPrefill: () => void }) {
  const list = useQuery(api.platform.listRestaurants);
  const create = useMutation(api.platform.createRestaurant);
  const goLive = useMutation(api.platform.goLive);
  const suspend = useMutation(api.platform.suspend);
  const resume = useMutation(api.platform.resume);
  const retryDomains = useMutation(api.platform.retryDomains);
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
          <button className="px-4 py-2 rounded-lg bg-[#4b1d52] text-white font-semibold cursor-pointer">Create restaurant</button>
          {prefill && <span className="text-xs text-[#75697a]">From the request by {prefill.restaurantName}</span>}
        </div>
      </form>
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {!list ? <p className="text-sm">Loading…</p> : list.length === 0 ? <p className="text-sm text-[#75697a]">No restaurants yet.</p> : (
        <div className="space-y-3">
          {list.map((r) => (
            <div key={r.id} className={`${card} flex flex-wrap items-center gap-3`}>
              <div className="flex-1 min-w-[12rem]">
                <p className="font-semibold">{r.name} <span className="font-normal text-[#75697a]">· {r.slug}</span></p>
                <p className="text-sm text-[#75697a]">{r.status} · setup {r.setupDone} of {r.setupTotal}</p>
                {r.domains && <p className="text-xs text-[#75697a] break-all">Addresses: {r.domains}</p>}
              </div>
              <button className={btn} onClick={() => void run(retryDomains({ restaurantId: r.id }), `Adding the addresses for ${r.name}. Check again in a minute.`)}>Add addresses again</button>
              {r.status !== 'suspended' && r.status !== 'live' && (
                <button className={btn} disabled={r.setupDone < r.setupTotal} onClick={() => void run(goLive({ restaurantId: r.id }), `${r.name} is live.`)}>Open to guests</button>
              )}
              {r.status !== 'suspended' ? (
                <button className={btn} onClick={() => { const reason = window.prompt('Why are you suspending this restaurant?'); if (reason !== null) void run(suspend({ restaurantId: r.id, reason }), `${r.name} is suspended.`); }}>Suspend</button>
              ) : (
                <button className={btn} onClick={() => void run(resume({ restaurantId: r.id }), `${r.name} is back.`)}>Resume</button>
              )}
              {DEMO_SLUGS.has(r.slug) && r.status !== 'suspended' && <DemoData restaurantId={r.id} run={run} />}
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
    <div className="min-h-screen bg-white text-[#231a26]">
      <header className="bg-[#f4eef5] text-[#231a26] px-4 sm:px-8 py-3 flex items-center justify-between">
        <span className="font-display text-[#4b1d52] text-xl">ZAQSA team</span>
        <div className="flex items-center gap-4 text-sm">
          <span>{name}</span>
          <button className="rounded-lg border border-[#4b1d52]/20 px-3 py-1.5 cursor-pointer" onClick={() => void end().finally(() => signOut())}>Sign out</button>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 sm:px-8 py-8 space-y-6">
        <div role="tablist" className="flex gap-2">
          {(['leads', 'restaurants'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${tab === t ? 'bg-[#4b1d52] text-white' : 'bg-[#f4eef5] border border-[#4b1d52]/15'}`}>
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
  const { isLoading, isAuthenticated } = useAuth();
  const me = useQuery(api.platformAuth.me);
  const { signOut } = useAuthActions();
  const path = typeof window === 'undefined' ? '/' : window.location.pathname;
  if (isLoading) return <Frame title="Loading…" />;
  const reset = { Frame, field: `${field} mt-1`, button: primary, link: 'text-[#4b1d52] underline', back: '/' };
  if (!isAuthenticated && path === '/forgot-password') return <ForgotPassword {...reset} />;
  if (!isAuthenticated && path === '/reset-password') return <ResetPassword {...reset} />;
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
