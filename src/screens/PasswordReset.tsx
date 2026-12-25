'use client';

import React, { useState } from 'react';
import { useAuthActions, useMutation } from '../lib/api/react';
import { api } from '../../server/runtime/api';
import { friendlyError } from '../lib/live/config';

/** The team and owner sign-ins look different, so each passes its own frame and classes. */
interface Look {
  Frame: React.ComponentType<{ title: string; hint?: string; children?: React.ReactNode }>;
  field: string;
  button: string;
  link: string;
  back: string;
}

export function ForgotPassword({ Frame, field, button, link, back }: Look) {
  const request = useMutation(api.auth.requestReset);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request({ email });
      setMessage('If that e-mail has an account, a link is on its way. It works once, for 1 hour.');
    } catch (err) {
      setMessage(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Forgot password" hint="Enter the e-mail you sign in with.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm">E-mail</span>
          <input className={field} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {message && <p role="status" className="text-sm mb-4">{message}</p>}
        <button className={button} disabled={busy || !email}>{busy ? 'Sending…' : 'Send reset link'}</button>
        <p className="text-sm mt-5"><a className={link} href={back}>Back to sign-in</a></p>
      </form>
    </Frame>
  );
}

export function ResetPassword({ Frame, field, button, link }: Look) {
  const { signIn } = useAuthActions();
  const params = new URLSearchParams(window.location.search);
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
      await signIn('reset', { email: params.get('email') ?? '', code: params.get('code') ?? '', password });
      window.history.replaceState(null, '', '/');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Frame title="Choose a new password" hint="You will be signed out on every other device.">
      <form onSubmit={submit}>
        <label className="block mb-4"><span className="text-sm">New password (10 or more characters)</span>
          <input className={field} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <label className="block mb-4"><span className="text-sm">Type it again</span>
          <input className={field} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm mb-4">{error}</p>}
        <button className={button} disabled={busy || password.length < 10}>{busy ? 'Saving…' : 'Save password and sign in'}</button>
        <p className="text-sm mt-5"><a className={link} href="/forgot-password">Ask for a new link</a></p>
      </form>
    </Frame>
  );
}
