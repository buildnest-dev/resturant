'use client';

import React, { useState } from 'react';
import { useMutation } from '../lib/api/react';
import { api } from '../../server/runtime/api';

const input = 'w-full rounded-lg border border-[#4b1d52]/25 bg-white px-3 py-2.5 text-[#4b1d52] focus:outline-none focus:border-[#4b1d52]';

const POINTS = [
  ['Guests scan the table QR', 'No app and no sign-up. They see the menu, order, call the waiter and pay by UPI from their own phone.'],
  ['Every role gets its own screen', 'The kitchen sees tickets as they arrive, the waiter sees what is ready, the cashier sees who wants the bill.'],
  ['Bills and sales without a spreadsheet', 'GST invoices with running numbers, split bills, and a sales report that is ready when you open the restaurant.'],
];

const TICKET: [string, string][] = [
  ['Order placed', 'Table 5'],
  ['Kitchen accepts', '15 s'],
  ['Preparing', 'Dal, Naan'],
  ['Ready', 'Waiter alerted'],
  ['Bill paid', 'UPI'],
];

function DemoForm() {
  const submit = useMutation(api.leads.submit);
  const [f, setF] = useState({ name: '', restaurantName: '', city: '', phone: '', email: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const r = await submit({ ...f, phone: f.phone || undefined, email: f.email || undefined, website: f.website || undefined });
      setResult(r.ok ? { ok: true, text: 'Thank you. We will call or write to you soon.' } : { ok: false, text: r.message ?? 'Something went wrong. Please try again.' });
      if (r.ok) setF({ name: '', restaurantName: '', city: '', phone: '', email: '', website: '' });
    } catch {
      setResult({ ok: false, text: 'We could not send that. Please try again in a moment.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4" aria-label="Ask for a demo">
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block text-sm">Your name<input className={`${input} mt-1`} required maxLength={60} autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="block text-sm">Restaurant<input className={`${input} mt-1`} required maxLength={80} value={f.restaurantName} onChange={(e) => set('restaurantName', e.target.value)} /></label>
        <label className="block text-sm">City<input className={`${input} mt-1`} required maxLength={40} value={f.city} onChange={(e) => set('city', e.target.value)} /></label>
        <label className="block text-sm">Phone<input className={`${input} mt-1`} inputMode="tel" autoComplete="tel" maxLength={20} value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        <label className="block text-sm sm:col-span-2">E-mail (or a phone number above)<input className={`${input} mt-1`} type="email" autoComplete="email" maxLength={254} value={f.email} onChange={(e) => set('email', e.target.value)} /></label>
      </div>
      {/* honeypot: people never see or fill this */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', height: 0, overflow: 'hidden' }}>
        <label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} /></label>
      </div>
      {result && <p role="status" className={`text-sm ${result.ok ? 'text-[#1d6b3a]' : 'text-[#a32d2d]'}`}>{result.text}</p>}
      <button disabled={busy} className="rounded-lg bg-[#4b1d52] text-[#f4eef5] font-semibold px-6 py-3 cursor-pointer disabled:opacity-50">{busy ? 'Sending…' : 'Ask for a demo'}</button>
    </form>
  );
}

export function PublicSite() {
  return (
    <div className="min-h-screen bg-[#f4eef5] text-[#4b1d52]">
      <header className="max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between">
        <span className="font-display text-2xl text-[#4b1d52]">ZAQSA</span>
        <nav className="flex items-center gap-5 text-sm">
          <a href="/demo" className="underline underline-offset-4">Try the demo</a>
          <a href="#get-started" className="rounded-lg bg-[#4b1d52] text-[#f4eef5] px-4 py-2 font-semibold">Ask for a demo</a>
        </nav>
      </header>

      <main>
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-8 pb-16 grid lg:grid-cols-[1.1fr_0.9fr] gap-12 items-center">
          <div>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl leading-[1.05]">The order reaches the kitchen before the guest puts the phone down.</h1>
            <p className="mt-6 text-lg max-w-xl text-[#4b1d52]/80">ZAQSA lets guests order and pay from a table QR, and gives your kitchen, waiters, cashier and manager one live screen each. Made for Indian restaurants: GST, UPI and a daily sales report built in.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="/demo" className="rounded-lg bg-[#f0a500] text-[#4b1d52] font-semibold px-6 py-3">Try the live demo</a>
              <a href="#get-started" className="rounded-lg border border-[#4b1d52] px-6 py-3 font-semibold">Ask for a demo</a>
            </div>
          </div>
          <div className="rounded-2xl bg-[#4b1d52] text-[#f4eef5] p-6 sm:p-8" aria-label="An order moving through the restaurant">
            <p className="text-sm text-[#f4eef5]/70">Order #12 · Table 5</p>
            <ol className="mt-4">
              {TICKET.map(([step, note], i) => (
                <li key={step} className="flex items-center gap-4 py-3 border-t border-white/10 first:border-0">
                  <span className={`h-3 w-3 rounded-full ${i < 4 ? 'bg-[#f0a500]' : 'border border-[#f0a500]'}`} aria-hidden="true" />
                  <span className="flex-1 font-medium">{step}</span>
                  <span className="text-sm text-[#f4eef5]/70">{note}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="bg-white/60">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14 grid md:grid-cols-3 gap-8">
            {POINTS.map(([title, text]) => (
              <div key={title}>
                <h2 className="font-display text-xl">{title}</h2>
                <p className="mt-2 text-[#4b1d52]/80">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="get-started" className="max-w-3xl mx-auto px-5 sm:px-8 py-16">
          <h2 className="font-display text-3xl">Ask for a demo</h2>
          <p className="mt-2 mb-8 text-[#4b1d52]/80">Tell us about your restaurant. We will show you ZAQSA on your own menu and set up your tables.</p>
          <DemoForm />
        </section>
      </main>

      <footer className="max-w-6xl mx-auto px-5 sm:px-8 py-8 text-sm text-[#4b1d52]/70">© ZAQSA</footer>
    </div>
  );
}
