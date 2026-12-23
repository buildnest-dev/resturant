/**
 * Every bill number in ZAQSA comes from here: guest view, cashier view, receipt and reports.
 * All money is integer paise. Nothing here reads the database, so it is easy to test.
 */

export interface BillSettings {
  gstPercent: number;
  pricesIncludeGst: boolean;
  serviceChargePercent: number;
  roundOff: boolean;
}

export interface BillLine {
  qty: number;
  unitPaise: number;
}

export interface BillTotals {
  subtotalPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
}

/** Half-up rounding for non-negative paise amounts. */
const pct = (amountPaise: number, percent: number) => Math.round((amountPaise * percent) / 100);

export function computeBill(lines: BillLine[], s: BillSettings, discountPaise = 0): BillTotals {
  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.unitPaise, 0);
  const discount = Math.min(Math.max(0, Math.round(discountPaise)), subtotal);
  const net = subtotal - discount;
  const service = pct(net, s.serviceChargePercent);
  const taxable = net + service;

  // Prices that already include GST: take the tax out of the amount. Otherwise add it on top.
  const tax = s.pricesIncludeGst ? taxable - Math.round((taxable * 100) / (100 + s.gstPercent)) : pct(taxable, s.gstPercent);
  const beforeRound = s.pricesIncludeGst ? taxable : taxable + tax;

  // The two halves always add back to the whole tax: CGST rounds down, SGST takes the odd paisa.
  const cgst = Math.floor(tax / 2);
  const sgst = tax - cgst;

  const total = s.roundOff ? Math.round(beforeRound / 100) * 100 : beforeRound;
  return {
    subtotalPaise: subtotal,
    discountPaise: discount,
    serviceChargePaise: service,
    cgstPaise: cgst,
    sgstPaise: sgst,
    roundOffPaise: total - beforeRound,
    totalPaise: total,
  };
}

/** Equal shares that add up to the total to the paisa: the first few shares carry the extra paise. */
export function splitShares(totalPaise: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count));
  const base = Math.floor(totalPaise / n);
  const extra = totalPaise - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Indian financial year of a moment, e.g. "2026-27" for any date from 1 Apr 2026 to 31 Mar 2027 (IST). */
export function financialYear(ms: number): string {
  const d = new Date(ms + 5.5 * 3_600_000);
  const y = d.getUTCFullYear();
  const start = d.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export const invoiceNumber = (fy: string, n: number) => `ZQ/${fy}/${String(n).padStart(6, '0')}`;
