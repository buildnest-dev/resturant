'use client';

import React, { useState } from 'react';
import { useAuth, useAuthActions, useMutation, useQuery } from '../api/react';
import { api } from '../../../server/runtime/api';
import { friendlyError } from './config';
import { ForgotPassword, ResetPassword } from '../../screens/PasswordReset';
import { LiveRestaurantProvider } from './LiveRestaurantProvider';
import type { RoleView } from '../store';
import { CashierScreen, ChefScreen, ManagerScreen, StaffScreen } from '../../screens/RoleScreens';

const SCREEN: Record<string, { view: RoleView; label: string }> = {
  waiter: { view: 'staff', label: 'Waiter' },
  kitchen: { view: 'chef', label: 'Kitchen' },
  cashier: { view: 'cashier', label: 'Cashier' },
  manager: { view: 'manager', label: 'Manager' },
  owner: { view: 'manager', label: 'Owner' },
};

const field = 'w-full rounded-lg bg-[#2f1134] border border-white/15 px-4 py-3 text-[#f4eef5] placeholder:text-[#f4eef5]/40 focus:outline-none focus:border-[#f0a500]';
const primary = 'w-full rounded-lg bg-[#f0a500] text-[#4b1d52] font-semibold py-3 cursor-pointer disabled:opacity-50';

function Frame({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#4b1d52] text-[#f4eef5] flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <p className="font-display text-[#f0a500] text-2xl mb-6">ZAQSA</p>
        <h1 className="font-display text-3xl mb-2">{title}</h1>
        {hint && <p className="text-sm text-[#f4eef5]/70 mb-6">{hint}</p>}
        {children}
      </div>
    </div>
  );
}

/** A keypad that also takes the keyboard. A PIN is digits only. */
function PinField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="block mb-4">
      <span className="text-sm text-[#f4eef5]/80">{label}</span>
      <input
        className={`${field} mt-1 tracking-[0.5em] text-center text-xl`}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      />
      <div className="grid grid-cols-3 gap-2 mt-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => (
          <button
            key={k}
            type="button"
            aria-label={k === '⌫' ? 'Delete last digit' : `Digit ${k}`}
            onClick={() => onChange(k === '⌫' ? value.slice(0, -1) : (value + k).slice(0, 6))}
            className={`rounded-lg bg-white/10 hover:bg-white/20 py-3 text-lg cursor-pointer ${k === '0' ? 'col-start-2' : ''}`}
          >
            {k}
          </button>
        ))}
      </div>
    </label>
  );
}

function SignIn({ slug }: { slug: string }) {
  const { signIn } = useAuthActions();
  const [staffId, setStaffId] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn('staff-pin', { slug, staffId, pin });
    } catch {
      setError('Wrong Staff ID, PIN or address. After 5 wrong tries the ID is locked for 15 minutes.');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame title="Staff sign-in" hint="Use the Staff ID and PIN your manager gave you.">
      <form onSubmit={submit}>
        <label className="block mb-4">
          <span className="text-sm text-[#f4eef5]/80">Staff ID</span>
          <input className={`${field} mt-1 uppercase`} autoComplete="username" placeholder="W01" value={staffId} onChange={(e) => setStaffId(e.target.value)} />
        </label>
        <PinField label="PIN" value={pin} onChange={setPin} />
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !staffId || pin.length < 4}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="text-sm text-[#f4eef5]/70 mt-5">
          First time? <a className="text-[#f0a500] underline" href="/setup-pin">Choose your PIN</a>
        </p>
        <p className="text-sm text-[#f4eef5]/70 mt-2">
          Restaurant owner? <a className="text-[#f0a500] underline" href="/owner-sign-in">Sign in with e-mail</a>
        </p>
        <p className="text-sm text-[#f4eef5]/70 mt-2">
          Kitchen screen? <a className="text-[#f0a500] underline" href="/kitchen">Pair it with a code</a>
        </p>
      </form>
    </Frame>
  );
}

function SetupPin({ slug }: { slug: string }) {
  const complete = useMutation(api.staffAuth.completeSetup);
  const [staffId, setStaffId] = useState('');
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin !== again) return setMessage({ ok: false, text: 'The two PINs are different.' });
    setBusy(true);
    try {
      const r = await complete({ slug, staffId, setupCode: code, pin });
      setMessage(r.ok ? { ok: true, text: 'PIN saved. You can sign in now.' } : { ok: false, text: r.message });
    } catch {
      setMessage({ ok: false, text: 'Those details did not work. Ask your manager for a new setup code.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame title="Choose your PIN" hint="Enter your Staff ID and the setup code your manager gave you. The code works once.">
      <form onSubmit={submit}>
        <label className="block mb-4">
          <span className="text-sm text-[#f4eef5]/80">Staff ID</span>
          <input className={`${field} mt-1 uppercase`} value={staffId} onChange={(e) => setStaffId(e.target.value)} />
        </label>
        <label className="block mb-4">
          <span className="text-sm text-[#f4eef5]/80">Setup code</span>
          <input className={`${field} mt-1`} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
        </label>
        <PinField label="New PIN" value={pin} onChange={setPin} />
        <PinField label="Type the PIN again" value={again} onChange={setAgain} />
        {message && <p role="alert" className={`text-sm mb-4 ${message.ok ? 'text-[#9fe3b1]' : 'text-[#ffb4a8]'}`}>{message.text}</p>}
        <button className={primary} disabled={busy || !staffId || !code || pin.length < 4}>{busy ? 'Saving…' : 'Save PIN'}</button>
        <p className="text-sm mt-5"><a className="text-[#f0a500] underline" href="/sign-in">Back to sign-in</a></p>
      </form>
    </Frame>
  );
}

function OwnerSignIn({ slug }: { slug: string }) {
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
  void slug;
  return (
    <Frame title="Owner sign-in" hint="Use the e-mail and password you chose from your invite.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">E-mail</span>
          <input className={`${field} mt-1`} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">Password</span>
          <input className={`${field} mt-1`} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="text-sm mt-5"><a className="text-[#f0a500] underline" href="/sign-in">Staff sign-in with Staff ID</a></p>
        <p className="text-sm mt-2"><a className="text-[#f0a500] underline" href="/forgot-password">Forgot password?</a></p>
      </form>
    </Frame>
  );
}

function SetupOwner({ slug }: { slug: string }) {
  const { signIn } = useAuthActions();
  const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState(params.get('code') ?? '');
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
      await signIn('owner-setup', { slug, email, code, password });
      window.history.replaceState(null, '', '/');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Choose your password" hint="This sets up your owner account. The invite works once and for 24 hours.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">E-mail</span>
          <input className={`${field} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">Invite code</span>
          <input className={`${field} mt-1`} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">New password (10 or more characters)</span>
          <input className={`${field} mt-1`} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">Type it again</span>
          <input className={`${field} mt-1`} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || !email || !code || password.length < 10}>{busy ? 'Saving…' : 'Save password and sign in'}</button>
      </form>
    </Frame>
  );
}

function PairScreen({ slug }: { slug: string }) {
  const { signIn } = useAuthActions();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn('kitchen-device', { slug, code });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Pair this kitchen screen" hint="Ask your manager for a pairing code (Manager, Team, Kitchen screens). It works for 10 minutes.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm text-[#f4eef5]/80">Pairing code</span>
          <input className={`${field} mt-1 uppercase tracking-widest`} autoComplete="off" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[#ffb4a8] mb-4">{error}</p>}
        <button className={primary} disabled={busy || code.trim().length < 8}>{busy ? 'Pairing…' : 'Pair screen'}</button>
        <p className="text-sm mt-5"><a className="text-[#f0a500] underline" href="/sign-in">Staff sign-in with Staff ID</a></p>
      </form>
    </Frame>
  );
}

function Shell({ slug }: { slug: string }) {
  const { signOut } = useAuthActions();
  const me = useQuery(api.staff.me);
  if (me === undefined) return <Frame title="Loading…" />;
  if (me === null || me.restaurantSlug !== slug) {
    // A person from another restaurant, or one who was deactivated, is signed out.
    void signOut();
    return <Frame title="Signing out…" />;
  }
  const screen = me.device ? { view: 'chef' as RoleView, label: 'Kitchen screen' } : (SCREEN[me.role] ?? SCREEN.waiter);
  const Screen = { staff: StaffScreen, chef: ChefScreen, cashier: CashierScreen, manager: ManagerScreen }[screen.view as 'staff'];
  return (
    <LiveRestaurantProvider mode={{ kind: 'staff', slug, role: screen.view, device: me.device }}>
      <div className="min-h-screen flex flex-col bg-[#4b1d52]">
        <header className="print:hidden bg-[#2f1134] text-[#f4eef5] border-b border-white/10 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="font-display text-[#f0a500] text-xl">ZAQSA</span>
            <div className="leading-tight">
              <p className="text-sm font-semibold">{me.restaurantName}</p>
              <p className="text-xs text-[#f4eef5]/70">{screen.label} · {me.name}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {!me.device && <AlertBell slug={slug} />}
            <button type="button" onClick={() => void signOut()} className="text-sm rounded-lg border border-white/20 px-3 py-1.5 hover:bg-white/10 cursor-pointer">
              Sign out
            </button>
          </div>
        </header>
        <main className="flex-1"><Screen /></main>
      </div>
    </LiveRestaurantProvider>
  );
}

export function LiveStaffApp({ slug }: { slug: string }) {
  const { isLoading, isAuthenticated } = useAuth();
  const path = typeof window === 'undefined' ? '/' : window.location.pathname;
  const info = useQuery(api.restaurants.publicInfo, { slug });
  const reset = { Frame, field: `${field} mt-1`, button: primary, link: 'text-[#f0a500] underline', back: '/owner-sign-in' };
  if (info?.suspended) return <Frame title="Temporarily unavailable" hint="This restaurant's ZAQSA account is paused. Please contact ZAQSA." />;
  if (path === '/forgot-password' && !isAuthenticated) return <ForgotPassword {...reset} />;
  if (path === '/reset-password' && !isAuthenticated) return <ResetPassword {...reset} />;
  if (path === '/setup-pin') return <SetupPin slug={slug} />;
  if (isLoading) return <Frame title="Loading…" />;
  if (path === '/setup-owner' && !isAuthenticated) return <SetupOwner slug={slug} />;
  if (!isAuthenticated && path === '/kitchen') return <PairScreen slug={slug} />;
  if (!isAuthenticated) return path === '/owner-sign-in' ? <OwnerSignIn slug={slug} /> : <SignIn slug={slug} />;
  return <Shell slug={slug} />;
}

/** Server alerts for my role: late orders, dishes waiting to be served, requests nobody answered. */
const AlertBell: React.FC<{ slug: string }> = ({ slug }) => {
  const alerts = useQuery(api.alerts.mine, { hostSlug: slug });
  const dismiss = useMutation(api.alerts.dismiss);
  const [open, setOpen] = React.useState(false);
  const count = alerts?.length ?? 0;
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={count ? `${count} alerts` : 'No alerts'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative text-sm rounded-lg border border-white/20 px-3 py-1.5 hover:bg-white/10 cursor-pointer"
      >
        Alerts
        {count > 0 && <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-[#f0a500] px-1.5 text-xs font-bold text-[#4b1d52]">{count}</span>}
      </button>
      {open && (
        <div role="region" aria-label="Alerts" className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-[#f4eef5] text-[#4b1d52] shadow-xl p-3 z-50 space-y-2">
          {count === 0 ? <p className="text-sm">Nothing needs attention.</p> : alerts!.map((a) => (
            <div key={a.id} className="flex items-start justify-between gap-3 text-sm border-b border-[#4b1d52]/10 pb-2 last:border-0">
              <span>{a.text}</span>
              <button type="button" className="text-xs underline cursor-pointer shrink-0" onClick={() => void dismiss({ hostSlug: slug, alertId: a.id })}>Dismiss</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
