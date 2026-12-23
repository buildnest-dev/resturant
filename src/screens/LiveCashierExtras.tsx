/** Cashier extras on a live restaurant: typing in delivery orders and printing receipts. */
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery } from '../lib/api/react';
import { api } from '../../server/runtime/api';
import type { Id } from '../../server/types';
import { friendlyError } from '../lib/live/config';
import { fmt, useRestaurant } from '../lib/store';

const field = 'rounded-lg border border-[#4b1d52]/20 px-2 py-1.5 text-xs bg-[#f4eef5]';
const outline = 'px-3 py-1.5 rounded-lg border border-[#4b1d52] text-xs font-semibold cursor-pointer';
const solid = 'px-3 py-1.5 rounded-lg bg-[#4b1d52] text-white text-xs font-semibold cursor-pointer disabled:opacity-50';
const paise = (p: number) => fmt(p / 100);

export const DeliveryEntry: React.FC = () => {
  const { liveSlug, menu } = useRestaurant();
  const enter = useMutation(api.orders.enterDelivery);
  const [open, setOpen] = useState(false);
  const [channel, setChannel] = useState<'zomato' | 'swiggy' | 'direct'>('zomato');
  const [reference, setReference] = useState('');
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lines = Object.entries(picked).filter(([, qty]) => qty > 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await enter({ hostSlug: liveSlug!, channel, reference, lines: lines.map(([id, qty]) => ({ menuItemId: id as Id<'menuItems'>, qty })) });
      setPicked({});
      setReference('');
      setOpen(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  if (!open) return <button type="button" className={`${outline} mt-3`} onClick={() => setOpen(true)}>New delivery order</button>;
  return (
    <form onSubmit={submit} className="mt-3 space-y-2 text-xs">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Delivery platform" className={field} value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
          <option value="zomato">Zomato</option>
          <option value="swiggy">Swiggy</option>
          <option value="direct">Direct</option>
        </select>
        <input aria-label="Order number, last digits" placeholder="Order no. (last digits)" className={`${field} w-40`} maxLength={7} required value={reference} onChange={(e) => setReference(e.target.value)} />
      </div>
      <ul className="max-h-56 overflow-y-auto divide-y divide-[#4b1d52]/10 rounded-lg border border-[#4b1d52]/15">
        {menu.filter((m) => !m.soldOut).map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 px-2 py-1.5">
            <span className="min-w-0 truncate">{m.name} · {fmt(m.price)}</span>
            <input aria-label={`Quantity of ${m.name}`} type="number" min={0} max={20} inputMode="numeric" className={`${field} w-16`} value={picked[m.id] ?? ''} placeholder="0"
              onChange={(e) => setPicked((p) => ({ ...p, [m.id]: Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))) }))} />
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button className={solid} disabled={busy || !reference || lines.length === 0}>{busy ? 'Sending…' : 'Send to kitchen'}</button>
        <button type="button" className={outline} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
};

/** A paid or approved bill on paper. The browser's print dialog picks the printer. */
export const ReceiptDialog: React.FC<{ billId: string; onClose: () => void }> = ({ billId, onClose }) => {
  const { liveSlug } = useRestaurant();
  const r = useQuery(api.bills.receipt, { hostSlug: liveSlug!, billId: billId as Id<'bills'> });
  const row = (label: string, value: string, bold = false) => (
    <div className={`flex justify-between gap-3 ${bold ? 'font-bold text-sm' : ''}`}><span>{label}</span><span>{value}</span></div>
  );
  return createPortal(
    <div className="zaqsa-print-root fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/60 p-4" role="dialog" aria-label="Receipt">
      <style>{`@media print {
        body > *:not(.zaqsa-print-root) { display: none !important; }
        .zaqsa-print-root { position: static !important; background: #fff !important; padding: 0 !important; display: block !important; }
        .zaqsa-no-print { display: none !important; }
      }`}</style>
      <div className="w-full max-w-[80mm] rounded-lg bg-white p-4 text-xs text-black">
        {!r ? <p>Loading…</p> : (
          <>
            <div className="text-center">
              <p className="text-base font-bold">{r.restaurant.tradeName}</p>
              {r.restaurant.name !== r.restaurant.tradeName && <p>{r.restaurant.name}</p>}
              {r.restaurant.address && <p>{r.restaurant.address}</p>}
              {r.restaurant.phone && <p>{r.restaurant.phone}</p>}
              {r.restaurant.gstin && <p>GSTIN {r.restaurant.gstin}</p>}
            </div>
            <div className="my-2 border-y border-dashed border-black py-1">
              <p>{r.invoiceNo ? `Invoice ${r.invoiceNo}` : 'Not paid yet'}</p>
              <p>{new Date(r.paidAt ?? Date.now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' })}</p>
            </div>
            {r.lines.map((l, i) => <React.Fragment key={i}>{row(`${l.qty} × ${l.name}`, paise(l.qty * l.unitPaise))}</React.Fragment>)}
            <div className="mt-2 border-t border-dashed border-black pt-1">
              {row('Subtotal', paise(r.subtotalPaise))}
              {r.discountPaise > 0 && row('Discount', `-${paise(r.discountPaise)}`)}
              {r.serviceChargePaise > 0 && row('Service charge', paise(r.serviceChargePaise))}
              {row(`CGST ${r.gstPercent / 2}%`, paise(r.cgstPaise))}
              {row(`SGST ${r.gstPercent / 2}%`, paise(r.sgstPaise))}
              {r.roundOffPaise !== 0 && row('Round-off', paise(r.roundOffPaise))}
              {row('Total', paise(r.totalPaise), true)}
              {r.payments.map((p, i) => <React.Fragment key={i}>{row(`Paid by ${p.method.toUpperCase()}`, paise(p.amountPaise))}</React.Fragment>)}
            </div>
            <p className="mt-2 text-center">Thank you</p>
          </>
        )}
        <div className="zaqsa-no-print mt-3 flex justify-center gap-2">
          <button type="button" className={solid} disabled={!r} onClick={() => window.print()}>Print</button>
          <button type="button" className={outline} onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
};

/** Bills paid today, so a receipt can be printed even after the table has been closed. */
export const PaidToday: React.FC = () => {
  const { liveSlug } = useRestaurant();
  const bills = useQuery(api.bills.paidToday, { hostSlug: liveSlug! });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-5">
      <h2 className="font-display text-xl font-semibold">Paid today</h2>
      {bills?.length === 0 && <p className="text-xs text-[#75697a] mt-1">No paid bills yet.</p>}
      <ul className="mt-2 divide-y divide-[#4b1d52]/10">
        {bills?.map((b) => (
          <li key={b.id} className="py-2 flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0">{b.tableNumber ? `Table ${b.tableNumber} · ` : ''}{b.invoiceNo} · <span className="font-mono-nums">{paise(b.totalPaise)}</span></span>
            <button type="button" className={outline} aria-label={`Receipt ${b.invoiceNo}`} onClick={() => setOpen(b.id)}>Receipt</button>
          </li>
        ))}
      </ul>
      {open && <ReceiptDialog billId={open} onClose={() => setOpen(null)} />}
    </div>
  );
};
