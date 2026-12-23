import { describe, expect, it } from 'vitest';
import { computeBill, financialYear, invoiceNumber, splitShares } from './billing';

const base = { gstPercent: 5, pricesIncludeGst: false, serviceChargePercent: 0, roundOff: false };

describe('computeBill', () => {
  it('adds GST on top and splits it into CGST and SGST', () => {
    const b = computeBill([{ qty: 2, unitPaise: 15000 }, { qty: 1, unitPaise: 5000 }], base);
    expect(b.subtotalPaise).toBe(35000);
    expect(b.cgstPaise + b.sgstPaise).toBe(1750);
    expect(b.cgstPaise).toBe(875);
    expect(b.totalPaise).toBe(36750);
  });

  it('gives the odd paisa of an odd tax to SGST, never losing one', () => {
    const b = computeBill([{ qty: 1, unitPaise: 10100 }], base); // tax 505
    expect(b.cgstPaise).toBe(252);
    expect(b.sgstPaise).toBe(253);
    expect(b.cgstPaise + b.sgstPaise).toBe(505);
  });

  it('discount reduces the taxable amount and cannot exceed the subtotal', () => {
    const b = computeBill([{ qty: 1, unitPaise: 20000 }], base, 5000);
    expect(b.discountPaise).toBe(5000);
    expect(b.totalPaise).toBe(15750); // 15000 + 5%
    expect(computeBill([{ qty: 1, unitPaise: 1000 }], base, 999999).totalPaise).toBe(0);
    expect(computeBill([{ qty: 1, unitPaise: 1000 }], base, -50).discountPaise).toBe(0);
  });

  it('charges GST on the service charge too', () => {
    const b = computeBill([{ qty: 1, unitPaise: 10000 }], { ...base, serviceChargePercent: 10 });
    expect(b.serviceChargePaise).toBe(1000);
    expect(b.cgstPaise + b.sgstPaise).toBe(550); // 5% of 11000
    expect(b.totalPaise).toBe(11550);
  });

  it('rounds the total to the rupee and records the round-off', () => {
    const b = computeBill([{ qty: 1, unitPaise: 10100 }], { ...base, roundOff: true });
    expect(b.totalPaise).toBe(10600); // 10605 -> 10600
    expect(b.roundOffPaise).toBe(-5);
    const c = computeBill([{ qty: 1, unitPaise: 10150 }], { ...base, roundOff: true }); // 10657.5 -> 10658? paise 10657 -> 10700
    expect(c.totalPaise % 100).toBe(0);
    expect(c.totalPaise - c.roundOffPaise).toBe(10150 + 508);
  });

  it('with GST-inclusive prices the total is the menu total and the tax is taken out of it', () => {
    const b = computeBill([{ qty: 1, unitPaise: 10500 }], { ...base, pricesIncludeGst: true });
    expect(b.totalPaise).toBe(10500);
    expect(b.cgstPaise + b.sgstPaise).toBe(500);
  });

  it('an empty bill is zero', () => {
    expect(computeBill([], base).totalPaise).toBe(0);
  });
});

describe('splitShares', () => {
  it('always adds back to the total to the paisa', () => {
    for (const total of [0, 1, 99, 10000, 36750, 123457]) {
      for (let n = 1; n <= 12; n++) {
        const shares = splitShares(total, n);
        expect(shares.length).toBe(n);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }
    }
  });
  it('treats a bad count as one share', () => {
    expect(splitShares(500, 0)).toEqual([500]);
  });
});

describe('financial year and invoice numbers', () => {
  it('switches on 1 April, India time', () => {
    expect(financialYear(Date.UTC(2026, 3, 1, 0, 0))).toBe('2026-27');
    expect(financialYear(Date.UTC(2026, 2, 31, 12, 0))).toBe('2025-26');
    expect(financialYear(Date.UTC(2026, 2, 31, 19, 0))).toBe('2026-27'); // 00:30 IST on 1 April
    expect(financialYear(Date.UTC(2027, 0, 5))).toBe('2026-27');
    expect(financialYear(Date.UTC(2099, 5, 1))).toBe('2099-00');
  });
  it('pads invoice numbers', () => {
    expect(invoiceNumber('2026-27', 7)).toBe('ZQ/2026-27/000007');
  });
});
