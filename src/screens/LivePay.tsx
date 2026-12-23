import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Banknote, CreditCard, Smartphone, Users } from 'lucide-react';
import { ReceiptDialog } from './LiveCashierExtras';
import { fmt, useRestaurant, type LiveBill, type PayMethod } from '../lib/store';

const METHODS: { id: PayMethod; label: string; icon: React.ReactNode }[] = [
  { id: 'cash', label: 'Cash', icon: <Banknote className="w-4 h-4" /> },
  { id: 'upi', label: 'UPI', icon: <Smartphone className="w-4 h-4" /> },
  { id: 'card', label: 'Card', icon: <CreditCard className="w-4 h-4" /> },
];

/** Guest side of a live bill: shows what to pay. The guest never marks anything paid; the cashier does. */
export const LivePayPanel: React.FC<{ bill: LiveBill; tableNumber: number }> = ({ bill, tableNumber }) => {
  const { setSplitCount, setGuestTab } = useRestaurant();
  const splitting = bill.splitCount > 1;
  const amount = splitting ? Math.max(...bill.shares) : bill.total;
  const upiUri = bill.upiId
    ? `upi://pay?pa=${encodeURIComponent(bill.upiId)}&pn=${encodeURIComponent(bill.upiPayeeName ?? '')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Table ${tableNumber}`)}`
    : null;
  const canChangeSplit = (bill.status === 'open' || bill.status === 'requested') && bill.paidShares.length === 0;

  return (
    <div className="md:col-span-2 bg-[#07292a] text-[#f5eedc] rounded-2xl p-6 shadow-xl space-y-5">
      <div>
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#e9b938]" />
            <span>Split bill</span>
          </span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                disabled={!canChangeSplit}
                onClick={() => setSplitCount(tableNumber, n)}
                className={`w-7 h-7 rounded-md text-xs font-mono-nums font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                  bill.splitCount === n ? 'bg-[#e9b938] text-[#07292a]' : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        {splitting && (
          <ul className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {bill.shares.map((s, i) => (
              <li
                key={i}
                className={`rounded-lg border px-3 py-2 ${bill.paidShares.includes(i) ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200' : 'bg-white/10 border-white/20'}`}
              >
                Share {i + 1}: <span className="font-mono-nums font-bold">{fmt(s)}</span>
                {bill.paidShares.includes(i) ? ' · paid' : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      {bill.status === 'paid' ? (
        <div className="pt-4 border-t border-white/15 text-center space-y-3">
          <p className="font-display text-xl">Paid. Thank you!</p>
          {bill.invoiceNo && <p className="font-mono-nums text-xs text-[#f5eedc]/75">Invoice {bill.invoiceNo}</p>}
          <button type="button" onClick={() => setGuestTab('thanks')} className="w-full py-3 rounded-lg bg-[#e9b938] text-[#07292a] font-semibold text-sm cursor-pointer">
            Rate your visit
          </button>
        </div>
      ) : bill.status === 'approved' ? (
        <div className="pt-4 border-t border-white/15 space-y-3">
          <p className="text-sm">Pay at the counter, or by UPI. The cashier confirms your payment here.</p>
          {upiUri && (
            <div className="bg-white text-[#172828] rounded-xl p-4 flex flex-col items-center text-center">
              <QRCodeSVG value={upiUri} size={136} bgColor="#ffffff" fgColor="#07292a" level="M" />
              <p className="font-mono-nums text-xs font-bold text-[#07292a] mt-2.5">
                Scan and pay {fmt(amount)}
              </p>
              <p className="text-[11px] text-[#5a6a69] mt-0.5">{bill.upiId}</p>
            </div>
          )}
        </div>
      ) : (
        <p className="pt-4 border-t border-white/15 text-sm text-[#f5eedc]/80">
          {bill.status === 'requested'
            ? 'The cashier has your bill and will confirm it shortly.'
            : 'Ready to pay? Request the bill and the cashier will bring it.'}
        </p>
      )}
    </div>
  );
};

/** Cashier side: discount, then record the money in whatever way it came. */
export const LiveCashierControls: React.FC<{ tableNumber: number }> = ({ tableNumber }) => {
  const { liveBillFor, applyDiscount, recordPayment } = useRestaurant();
  const bill = liveBillFor?.(tableNumber);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [discount, setDiscount] = useState('');
  const [pin, setPin] = useState('');
  const [needsPin, setNeedsPin] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  if (!bill) return null;

  const canDiscount = bill.status === 'open' || bill.status === 'requested';

  const applyIt = async () => {
    const rupees = Number(discount);
    if (!Number.isFinite(rupees) || rupees < 0) return setMessage('Enter the discount in rupees.');
    const r = await applyDiscount?.(tableNumber, rupees, needsPin ? pin : undefined);
    if (r?.ok) {
      setMessage('Discount applied.');
      setNeedsPin(false);
      setPin('');
    } else if (r?.reason === 'OVERRIDE_REQUIRED') {
      setNeedsPin(true);
      setMessage('This discount is above your limit. Ask a manager to type their PIN.');
    } else if (r?.reason === 'OVERRIDE_WRONG') setMessage('That manager PIN is not right.');
    else if (r?.reason === 'OVERRIDE_LOCKED') setMessage('Too many wrong PINs. Try again in 15 minutes.');
  };

  const pay = async (share?: number) => {
    const invoice = await recordPayment?.(tableNumber, method, share);
    setMessage(invoice ? `Paid. Invoice ${invoice}` : 'Payment recorded.');
  };

  return (
    <div className="mt-3 space-y-3 text-xs">
      {bill.id && (bill.status === 'approved' || bill.status === 'paid') && (
        <button type="button" onClick={() => setPrinting(true)} className="underline font-semibold cursor-pointer">Print receipt</button>
      )}
      {printing && bill.id && <ReceiptDialog billId={bill.id} onClose={() => setPrinting(false)} />}
      <dl className="space-y-0.5 text-[#5a6a69]">
        <div className="flex justify-between"><dt>Subtotal</dt><dd className="font-mono-nums">{fmt(bill.subtotal)}</dd></div>
        {bill.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd className="font-mono-nums">-{fmt(bill.discount)}</dd></div>}
        {bill.serviceCharge > 0 && <div className="flex justify-between"><dt>Service charge</dt><dd className="font-mono-nums">{fmt(bill.serviceCharge)}</dd></div>}
        <div className="flex justify-between"><dt>GST (CGST + SGST)</dt><dd className="font-mono-nums">{fmt(bill.gst)}</dd></div>
        {bill.roundOff !== 0 && <div className="flex justify-between"><dt>Round-off</dt><dd className="font-mono-nums">{fmt(bill.roundOff)}</dd></div>}
      </dl>

      {canDiscount && bill.total > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            inputMode="decimal"
            value={discount}
            onChange={(e) => setDiscount(e.target.value)}
            placeholder="Discount ₹"
            aria-label="Discount in rupees"
            className="w-24 rounded-lg border border-[#07292a]/20 px-2 py-1.5"
          />
          {needsPin && (
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Manager PIN"
              aria-label="Manager PIN"
              className="w-28 rounded-lg border border-[#07292a]/20 px-2 py-1.5"
            />
          )}
          <button type="button" onClick={applyIt} className="px-3 py-1.5 rounded-lg border border-[#07292a] font-semibold cursor-pointer">
            Apply discount
          </button>
        </div>
      )}

      {bill.status === 'approved' && (
        <div className="space-y-2">
          <div className="flex gap-1.5" role="radiogroup" aria-label="Payment method">
            {METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMethod(m.id)}
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border cursor-pointer ${method === m.id ? 'bg-[#07292a] text-[#f5eedc] border-[#07292a]' : 'border-[#07292a]/25'}`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>
          {bill.splitCount > 1 ? (
            <div className="flex flex-wrap gap-1.5">
              {bill.shares.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={bill.paidShares.includes(i)}
                  onClick={() => pay(i)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#e9b938] text-[#07292a] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {bill.paidShares.includes(i) ? `Share ${i + 1} paid` : `Record share ${i + 1} · ${fmt(s)}`}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" onClick={() => pay()} className="px-3 py-1.5 rounded-lg bg-[#e9b938] text-[#07292a] font-semibold cursor-pointer">
              Record {fmt(bill.remaining)} received
            </button>
          )}
        </div>
      )}
      {bill.status === 'paid' && bill.invoiceNo && <p className="font-mono-nums font-semibold text-emerald-800">Paid · {bill.invoiceNo}</p>}
      {message && <p role="status" className="text-[#07292a]">{message}</p>}
    </div>
  );
};
