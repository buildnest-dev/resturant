/** The guest's own copy of the bill, drawn on their phone and downloaded there. Nothing is sent anywhere. */
export interface Receipt {
  name: string;
  address: string;
  gstin?: string;
  tableNumber: number;
  invoiceNo?: string;
  paidAt?: number;
  lines: { name: string; qty: number; unitPaise: number }[];
  subtotalPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  splitCount: number;
  sharesPaise: number[];
}

type Row = { left: string; right?: string; bold?: boolean; centre?: boolean; rule?: boolean };

const money = (p: number) => `${p < 0 ? '-' : ''}₹${(Math.abs(p) / 100).toFixed(2)}`;

/** What the slip says, top to bottom. */
export function receiptRows(r: Receipt, now = Date.now()): Row[] {
  const when = new Date(r.paidAt ?? now).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  const rule: Row = { left: '', rule: true };
  const extra = (label: string, p: number): Row[] => (p ? [{ left: label, right: money(p) }] : []);
  return [
    { left: r.name, bold: true, centre: true },
    ...(r.address ? [{ left: r.address, centre: true }] : []),
    ...(r.gstin ? [{ left: `GSTIN ${r.gstin}`, centre: true }] : []),
    rule,
    { left: r.invoiceNo ? `Invoice ${r.invoiceNo}` : 'Not paid yet: this is not an invoice', bold: !r.invoiceNo },
    { left: when, right: `Table ${r.tableNumber}` },
    rule,
    ...r.lines.map((l) => ({ left: `${l.qty} × ${l.name} @ ${money(l.unitPaise)}`, right: money(l.qty * l.unitPaise) })),
    rule,
    { left: 'Subtotal', right: money(r.subtotalPaise) },
    ...extra('Discount', -r.discountPaise),
    ...extra('Service charge', r.serviceChargePaise),
    ...extra('CGST', r.cgstPaise),
    ...extra('SGST', r.sgstPaise),
    ...extra('Round-off', r.roundOffPaise),
    { left: 'Total', right: money(r.totalPaise), bold: true },
    ...(r.splitCount > 1 ? [{ left: `Split ${r.splitCount} ways, each up to`, right: money(Math.max(...r.sharesPaise)) }] : []),
  ];
}

export function saveBill(r: Receipt) {
  const width = 720;
  const pad = 32;
  const step = 38;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const font = (bold?: boolean) => `${bold ? '700' : '400'} 24px system-ui, sans-serif`;

  // wrap long names first, so the height is known before drawing
  const lines: Row[] = [];
  for (const row of receiptRows(r)) {
    g.font = font(row.bold);
    const room = width - pad * 2 - (row.right ? g.measureText(row.right).width + 24 : 0);
    let text = '';
    let first = true;
    for (const word of row.left.split(' ')) {
      const next = text ? `${text} ${word}` : word;
      if (text && g.measureText(next).width > room) {
        lines.push({ ...row, left: text, right: first ? row.right : undefined });
        first = false;
        text = word;
      } else text = next;
    }
    lines.push({ ...row, left: text, right: first ? row.right : undefined });
  }

  canvas.width = width;
  canvas.height = pad * 2 + lines.length * step;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, width, canvas.height);
  g.fillStyle = '#1b1420';
  g.textBaseline = 'middle';
  lines.forEach((row, i) => {
    const y = pad + i * step + step / 2;
    if (row.rule) return g.fillRect(pad, y, width - pad * 2, 1);
    g.font = font(row.bold);
    g.textAlign = row.centre ? 'center' : 'left';
    g.fillText(row.left, row.centre ? width / 2 : pad, y);
    if (row.right) {
      g.textAlign = 'right';
      g.fillText(row.right, width - pad, y);
    }
  });

  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bill-${(r.invoiceNo ?? `table-${r.tableNumber}`).replace(/[^A-Za-z0-9-]+/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}
