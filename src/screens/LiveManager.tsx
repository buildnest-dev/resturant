import React, { useMemo, useState } from 'react';
import { useMutation, useQuery } from '../lib/api/react';
import { ApiError } from '../lib/api/client';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../../server/runtime/api';
import type { Id } from '../../server/types';
import { guestQrUrl, friendlyError } from '../lib/live/config';
import { StockPanel } from './StockPanel';
import { fmt } from '../lib/store';

type Tab = 'owner' | 'today' | 'stock' | 'menu' | 'tables' | 'team' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'menu', label: 'Menu' },
  { id: 'stock', label: 'Stock' },
  { id: 'tables', label: 'Tables and QR' },
  { id: 'team', label: 'Team' },
  { id: 'settings', label: 'Settings' },
];

const card = 'bg-white border border-[#4b1d52]/12 rounded-2xl p-5';
const input = 'rounded-lg border border-[#4b1d52]/20 px-3 py-2 text-sm bg-white';
const btn = 'px-3 py-1.5 rounded-lg border border-[#4b1d52] text-xs font-semibold cursor-pointer hover:bg-[#4b1d52] hover:text-[#f4eef5]';
const btnPrimary = 'px-4 py-2 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-semibold cursor-pointer disabled:opacity-50';
const paise = (p: number) => fmt(p / 100);
const CHANNEL: Record<string, string> = { dine_in: 'Dine-in', zomato: 'Zomato', swiggy: 'Swiggy', direct: 'Direct' };

function useNotice() {
  const [text, setText] = useState<string | null>(null);
  return { text, say: (t: string | null) => setText(t), fail: (e: unknown) => setText(friendlyError(e)) };
}

export const LiveManagerScreen: React.FC<{ slug: string }> = ({ slug }) => {
  const isOwner = useQuery(api.staff.me)?.role === 'owner';
  const [picked, setTab] = useState<Tab | null>(null);
  const tab = picked ?? (isOwner ? 'owner' : 'today');
  const tabs = isOwner ? [{ id: 'owner' as const, label: 'Business' }, ...TABS] : TABS;
  return (
    <div className="bg-[#faf7fb] text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-[1240px] mx-auto space-y-6">
        <div className="print:hidden">
          <h1 className="font-display text-3xl font-semibold">{isOwner ? 'Owner overview' : 'Manager overview'}</h1>
          <p className="text-sm text-[#75697a]">Sales, menu, tables, team and settings for your restaurant.</p>
        </div>
        <div role="tablist" className="flex flex-wrap gap-2 print:hidden">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${tab === t.id ? 'bg-[#4b1d52] text-[#f4eef5]' : 'bg-white border border-[#4b1d52]/15'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="print:hidden empty:hidden"><SetupBanner slug={slug} /></div>
        {tab === 'owner' && <OwnerPanel slug={slug} />}
        {tab === 'today' && <TodayPanel slug={slug} />}
        {tab === 'menu' && <MenuPanel slug={slug} />}
        {tab === 'stock' && <StockPanel slug={slug} />}
        {tab === 'tables' && <TablesPanel slug={slug} />}
        {tab === 'team' && (
          <>
            <TeamPanel slug={slug} />
            <KitchenScreens slug={slug} />
          </>
        )}
        {tab === 'settings' && <SettingsPanel slug={slug} />}
      </div>
    </div>
  );
};

/* ---------------- Setup checklist (until the restaurant is open to guests) ---------------- */
const SetupBanner: React.FC<{ slug: string }> = ({ slug }) => {
  const list = useQuery(api.restaurants.checklist, { hostSlug: slug });
  const goLive = useMutation(api.restaurants.goLive);
  const n = useNotice();
  if (!list || list.status === 'live') return null;
  const ready = list.items.every((i) => i.done);
  return (
    <div className={`${card} border-[#f0a500]`} role="region" aria-label="Setup checklist">
      <h2 className="font-display text-xl font-semibold">Guests cannot order yet</h2>
      <p className="text-sm text-[#75697a]">Finish these steps, then open your restaurant to guests.</p>
      <ul className="mt-3 space-y-1 text-sm">
        {list.items.map((i) => (
          <li key={i.key}>{i.done ? 'Done' : 'To do'}: {i.label}</li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <button className={btnPrimary} disabled={!ready} onClick={() => goLive({ hostSlug: slug }).then(() => n.say('Your restaurant is open to guests.')).catch(n.fail)}>Open for guests</button>
        {n.text && <span role="status" className="text-sm">{n.text}</span>}
      </div>
    </div>
  );
};

/* ---------------- Business (owner only) ---------------- */
const METHOD: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card', other: 'Other' };

const OwnerPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const [days, setDays] = useState<7 | 30>(7);
  const r = useQuery(api.reports.owner, { hostSlug: slug, days });
  const max = Math.max(1, ...(r?.byDay.map((d) => d.salesPaise) ?? []));
  const collected = Math.max(1, r?.methods.reduce((s, m) => s + m.paise, 0) ?? 0);
  return (
    <div className="space-y-6">
      <div className="flex gap-2" role="group" aria-label="Period">
        {([7, 30] as const).map((n) => (
          <button key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={`${btn} ${days === n ? 'bg-[#4b1d52] text-[#f4eef5]' : ''}`}>Last {n} days</button>
        ))}
      </div>
      {!r ? <p className="text-sm text-[#75697a]">Loading…</p> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ['Sales (paid bills)', paise(r.salesPaise)],
              ['Bills paid', String(r.billsPaid)],
              ['GST collected', paise(r.gstPaise)],
              ['Discounts given', paise(r.discountPaise)],
            ].map(([label, value]) => (
              <div key={label} className={card}>
                <p className="text-xs text-[#75697a]">{label}</p>
                <p className="font-mono-nums text-2xl font-bold mt-1">{value}</p>
              </div>
            ))}
          </div>
          <div className={card}>
            <h2 className="font-display text-xl font-semibold">Sales by day</h2>
            <div className="mt-3 flex items-end gap-1 h-32" role="img" aria-label={`Sales for each of the last ${days} days`}>
              {r.byDay.map((d) => (
                <div key={d.date} title={`${d.date} · ${paise(d.salesPaise)} · ${d.bills} bills`} className="flex-1 bg-[#4b1d52] rounded-t" style={{ height: `${Math.max(3, Math.round((d.salesPaise / max) * 100))}%`, opacity: d.salesPaise ? 1 : 0.2 }} />
              ))}
            </div>
            <div className="flex justify-between text-xs text-[#75697a] mt-1"><span>{r.byDay[0]?.date}</span><span>Today</span></div>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className={card}>
              <h2 className="font-display text-xl font-semibold">How guests paid</h2>
              {r.methods.length === 0 ? <p className="text-sm text-[#75697a] mt-3">No payments in this period.</p> : (
                <ul className="mt-3 space-y-3">
                  {r.methods.map((m) => (
                    <li key={m.method}>
                      <div className="flex justify-between text-sm"><span>{METHOD[m.method]}</span><span className="font-mono-nums">{paise(m.paise)}</span></div>
                      <div className="h-2 rounded bg-[#4b1d52]/10 mt-1"><div className="h-2 rounded bg-[#f0a500]" style={{ width: `${Math.round((m.paise / collected) * 100)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className={card}>
              <h2 className="font-display text-xl font-semibold">Guest ratings</h2>
              <p className="text-sm text-[#75697a] mt-1">{r.ratingCount ? `${r.ratingAvg} out of 5 from ${r.ratingCount}` : 'No ratings in this period.'}</p>
              <ul className="mt-2 divide-y divide-[#4b1d52]/10 text-sm">
                {r.recent.map((f, i) => (
                  <li key={i} className="py-2"><span className="font-semibold">{f.rating} / 5</span> <span className="text-xs text-[#75697a]">{f.date}</span>{f.comment && <p>{f.comment}</p>}</li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/* ---------------- Today ---------------- */
const TodayPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const r = useQuery(api.reports.today, { hostSlug: slug });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const rows = useQuery(api.reports.range, from && to ? { hostSlug: slug, from, to } : 'skip');
  if (!r) return <p className="text-sm text-[#75697a]">Loading…</p>;
  const maxHour = Math.max(1, ...r.hourly);
  const total = Math.max(1, r.byChannel.reduce((s, c) => s + c.salesPaise, 0));

  const downloadCsv = () => {
    if (!rows) return;
    const lines = ['date,orders,sales_rupees,gst_rupees,avg_prep_minutes', ...rows.map((x) => `${x.date},${x.ordersCount},${(x.salesPaise / 100).toFixed(2)},${(x.gstPaise / 100).toFixed(2)},${x.avgPrepMinutes}`)];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ['Sales (paid bills)', paise(r.salesPaise)],
          ['Orders today', String(r.ordersCount)],
          ['Average bill', paise(r.avgTicketPaise)],
          ['GST collected', paise(r.gstPaise)],
          ['Tables in use', `${r.openTables} of ${r.totalTables}`],
        ].map(([label, value]) => (
          <div key={label} className={card}>
            <p className="text-xs text-[#75697a]">{label}</p>
            <p className="font-mono-nums text-2xl font-bold mt-1">{value}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={card}>
          <h2 className="font-display text-xl font-semibold">Where orders come from</h2>
          {r.byChannel.length === 0 ? <p className="text-sm text-[#75697a] mt-3">No orders yet today.</p> : (
            <ul className="mt-3 space-y-3">
              {r.byChannel.map((c) => (
                <li key={c.channel}>
                  <div className="flex justify-between text-sm"><span>{CHANNEL[c.channel] ?? c.channel}</span><span className="font-mono-nums">{paise(c.salesPaise)} · {c.orders}</span></div>
                  <div className="h-2 rounded bg-[#4b1d52]/10 mt-1"><div className="h-2 rounded bg-[#4b1d52]" style={{ width: `${Math.round((c.salesPaise / total) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={card}>
          <h2 className="font-display text-xl font-semibold">Top dishes</h2>
          {r.topItems.length === 0 ? <p className="text-sm text-[#75697a] mt-3">Nothing sold yet.</p> : (
            <ol className="mt-3 space-y-2 text-sm">
              {r.topItems.slice(0, 5).map((d, i) => (
                <li key={d.name} className="flex justify-between"><span>{i + 1}. {d.name}</span><span className="font-mono-nums">{d.qty} sold · {paise(d.salesPaise)}</span></li>
              ))}
            </ol>
          )}
        </div>
        <div className={card}>
          <h2 className="font-display text-xl font-semibold">Busy hours</h2>
          <div className="mt-3 flex items-end gap-0.5 h-24" aria-label="Orders per hour">
            {r.hourly.map((n, h) => (
              <div key={h} title={`${h}:00 · ${n} orders`} className="flex-1 bg-[#f0a500] rounded-t" style={{ height: `${Math.max(4, Math.round((n / maxHour) * 100))}%`, opacity: n ? 1 : 0.25 }} />
            ))}
          </div>
          <p className="text-xs text-[#75697a] mt-2">Average kitchen time {r.avgPrepMinutes} min · {r.feedbackCount ? `Rating ${r.feedbackAvg} from ${r.feedbackCount}` : 'No ratings yet'}</p>
        </div>
      </div>
      <div className={card}>
        <h2 className="font-display text-xl font-semibold">Download past sales</h2>
        <p className="text-xs text-[#75697a]">Days are saved every night at 4 AM. Pick up to 3 months.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} />
          <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className={input} />
          <button className={btnPrimary} disabled={!rows || rows.length === 0} onClick={downloadCsv}>Download CSV</button>
          {from && to && rows && <span className="text-xs text-[#75697a]">{rows.length} saved days</span>}
        </div>
      </div>
    </div>
  );
};

/* ---------------- Menu ---------------- */
type Dish = NonNullable<ReturnType<typeof useMenu>>['items'][number];
const useMenu = (slug: string) => useQuery(api.menu.manage, { hostSlug: slug });
const ALLERGENS = ['Nuts', 'Dairy', 'Gluten'];

const MenuPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const data = useMenu(slug);
  const upsert = useMutation(api.menu.upsertItem);
  const uploadUrl = useMutation(api.menu.generateUploadUrl);
  const setImage = useMutation(api.menu.setImage);
  const setSoldOut = useMutation(api.menu.setSoldOut);
  const n = useNotice();
  const [editing, setEditing] = useState<Dish | 'new' | null>(null);
  if (!data) return <p className="text-sm text-[#75697a]">Loading…</p>;

  const save = async (f: { name: string; description: string; price: string; category: string; veg: boolean; allergens: string[]; prep: string; bestseller: boolean; active: boolean }, file: File | null) => {
    try {
      const id = await upsert({
        hostSlug: slug, itemId: editing && editing !== 'new' ? (editing.id as Id<'menuItems'>) : undefined, name: f.name, description: f.description,
        pricePaise: Math.round(Number(f.price) * 100), category: f.category, veg: f.veg, allergens: f.allergens, prepMinutes: Math.round(Number(f.prep)),
        bestseller: f.bestseller, active: f.active,
      });
      if (file) {
        if (file.size > 1_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
          n.say('Dish saved, but the photo must be a JPEG, PNG or WebP under 1 MB.');
        } else {
          const url = await uploadUrl({ hostSlug: slug });
          const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
          const reply = await res.json();
          if (!res.ok) throw new ApiError(reply.error ?? {});
          const storageId = reply.storageId as Id<'_storage'>;
          const r = await setImage({ hostSlug: slug, itemId: id, storageId });
          n.say(r.ok ? 'Saved.' : r.message);
        }
      } else n.say('Saved.');
      setEditing(null);
    } catch (e) {
      n.fail(e);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">Menu ({data.items.length} dishes)</h2>
        <button className={btnPrimary} onClick={() => setEditing('new')}>Add dish</button>
      </div>
      {n.text && <p role="status" className="text-sm">{n.text}</p>}
      {editing && <DishForm key={editing === 'new' ? 'new' : editing.id} dish={editing === 'new' ? null : editing} categories={data.categories} onSave={save} onCancel={() => setEditing(null)} />}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {data.items.map((d) => (
          <div key={d.id} className={`${card} flex gap-3 ${d.active ? '' : 'opacity-60'}`}>
            {d.image ? <img src={d.image} alt="" className="w-16 h-16 rounded-lg object-cover" /> : <div className="w-16 h-16 rounded-lg bg-[#4b1d52]/10" />}
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{d.name}</p>
              <p className="text-xs text-[#75697a]">{d.category} · {paise(d.pricePaise)} · {d.veg ? 'Veg' : 'Non-veg'}{d.active ? '' : ' · Hidden'}</p>
              <div className="mt-2 flex gap-2">
                <button className={btn} onClick={() => setEditing(d)}>Edit</button>
                <button className={btn} onClick={() => setSoldOut({ hostSlug: slug, itemId: d.id as Id<'menuItems'>, soldOut: !d.soldOut }).catch(n.fail)}>{d.soldOut ? 'Mark available' : 'Mark sold out'}</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const DishForm: React.FC<{ dish: Dish | null; categories: string[]; onSave: (f: any, file: File | null) => void; onCancel: () => void }> = ({ dish, categories, onSave, onCancel }) => {
  const [f, setF] = useState({
    name: dish?.name ?? '', description: dish?.description ?? '', price: dish ? String(dish.pricePaise / 100) : '180', category: dish?.category ?? categories[0] ?? 'Meals',
    veg: dish?.veg ?? true, allergens: dish?.allergens ?? [], prep: String(dish?.prepMinutes ?? 10), bestseller: dish?.bestseller ?? false, active: dish?.active ?? true,
  });
  const [file, setFile] = useState<File | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <form className={`${card} grid grid-cols-1 md:grid-cols-3 gap-3 text-sm`} onSubmit={(e) => { e.preventDefault(); onSave(f, file); }}>
      <label className="flex flex-col gap-1">Name<input className={input} required maxLength={60} value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
      <label className="flex flex-col gap-1">Price (₹)<input className={input} required inputMode="decimal" value={f.price} onChange={(e) => set('price', e.target.value)} /></label>
      <label className="flex flex-col gap-1">Category<input className={input} required list="cats" value={f.category} onChange={(e) => set('category', e.target.value)} /><datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
      <label className="flex flex-col gap-1 md:col-span-2">Description<input className={input} maxLength={200} value={f.description} onChange={(e) => set('description', e.target.value)} /></label>
      <label className="flex flex-col gap-1">Kitchen time (minutes)<input className={input} inputMode="numeric" value={f.prep} onChange={(e) => set('prep', e.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-4 md:col-span-2">
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.veg} onChange={(e) => set('veg', e.target.checked)} />Vegetarian</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.bestseller} onChange={(e) => set('bestseller', e.target.checked)} />Bestseller</label>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} />Shown on the menu</label>
        {ALLERGENS.map((a) => (
          <label key={a} className="flex items-center gap-1.5"><input type="checkbox" checked={f.allergens.includes(a)} onChange={(e) => set('allergens', e.target.checked ? [...f.allergens, a] : f.allergens.filter((x) => x !== a))} />Contains {a.toLowerCase()}</label>
        ))}
      </div>
      <label className="flex flex-col gap-1">Photo (JPEG, PNG or WebP, under 1 MB)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      <div className="md:col-span-3 flex gap-2"><button className={btnPrimary}>Save dish</button><button type="button" className={btn} onClick={onCancel}>Cancel</button></div>
    </form>
  );
};

/* ---------------- Tables and QR ---------------- */
const TablesPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const floor = useQuery(api.tables.floor, { hostSlug: slug });
  const add = useMutation(api.tables.add);
  const update = useMutation(api.tables.update);
  const rotate = useMutation(api.tables.rotateQr);
  const n = useNotice();
  const [seats, setSeats] = useState('4');
  if (!floor) return <p className="text-sm text-[#75697a]">Loading…</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <h2 className="font-display text-xl font-semibold mr-auto">Tables and QR codes</h2>
        <input aria-label="Seats for the new table" className={`${input} w-20`} inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value)} />
        <button className={btnPrimary} onClick={() => add({ hostSlug: slug, seats: Number(seats) }).then((num) => n.say(`Table ${num} added.`)).catch(n.fail)}>Add table</button>
        <button className={btn} onClick={() => window.print()}>Print QR sheet</button>
      </div>
      {n.text && <p role="status" className="text-sm print:hidden">{n.text}</p>}
      <p className="text-xs text-[#75697a] print:hidden">Each code opens only its own table. If a code is shared or stolen, make a new one and reprint it.</p>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
        {floor.map((t) => (
          <div key={t.number} className={`${card} text-center`}>
            {t.qrToken && <QRCodeSVG value={guestQrUrl(slug, t.qrToken)} size={140} level="M" fgColor="#4b1d52" className="mx-auto" />}
            <p className="font-display text-lg font-semibold mt-2">Table {t.number}</p>
            <p className="text-xs text-[#75697a]">{t.seats} seats{t.occupied ? ' · in use' : ''}</p>
            <div className="mt-2 flex justify-center gap-2 print:hidden">
              <button className={btn} onClick={() => rotate({ hostSlug: slug, tableNumber: t.number }).then(() => n.say(`New code made for table ${t.number}. Print it.`)).catch(n.fail)}>New code</button>
              <button className={btn} onClick={() => update({ hostSlug: slug, tableNumber: t.number, seats: t.seats, label: t.label, active: false }).catch(n.fail)}>Switch off</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- Team ---------------- */
const KitchenScreens: React.FC<{ slug: string }> = ({ slug }) => {
  const screens = useQuery(api.devices.list, { hostSlug: slug });
  const create = useMutation(api.devices.createPairingCode);
  const revoke = useMutation(api.devices.revoke);
  const n = useNotice();
  const [label, setLabel] = useState('');
  const [made, setMade] = useState<{ label: string; code: string } | null>(null);
  return (
    <div className={`${card} space-y-3 text-sm`}>
      <div>
        <h2 className="font-display text-xl font-semibold">Kitchen screens</h2>
        <p className="text-[#75697a]">A tablet on the kitchen wall that shows only the order queue. Open /kitchen on it and type the code.</p>
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); n.say(null); create({ hostSlug: slug, label }).then((r) => { setMade(r); setLabel(''); }).catch(n.fail); }}>
        <label className="flex flex-col gap-1">Screen name<input className={input} required maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
        <button className={btnPrimary}>Make pairing code</button>
      </form>
      {made && <p role="status">Code for {made.label}: <b className="font-mono-nums text-lg tracking-widest">{made.code}</b> (10 minutes, one use)</p>}
      {n.text && <p role="alert">{n.text}</p>}
      <ul className="divide-y divide-[#4b1d52]/10">
        {screens?.map((s) => (
          <li key={s.id} className="py-2 flex items-center justify-between gap-3">
            <span>{s.label} · {s.paired ? 'paired' : 'waiting for the code'}</span>
            <button type="button" className={btn} aria-label={`Remove ${s.label}`} onClick={() => revoke({ hostSlug: slug, id: s.id }).catch(n.fail)}>Remove</button>
          </li>
        ))}
      </ul>
    </div>
  );
};

const TeamPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const staff = useQuery(api.staff.list, { hostSlug: slug });
  const add = useMutation(api.staff.add);
  const reset = useMutation(api.staff.resetPin);
  const unlock = useMutation(api.staff.unlock);
  const deactivate = useMutation(api.staff.deactivate);
  const n = useNotice();
  const [name, setName] = useState('');
  const [role, setRole] = useState<'waiter' | 'kitchen' | 'cashier' | 'manager'>('waiter');
  const [code, setCode] = useState<{ staffId: string; setupCode: string } | null>(null);
  if (!staff) return <p className="text-sm text-[#75697a]">Loading…</p>;
  return (
    <div className="space-y-4">
      <form className={`${card} flex flex-wrap items-end gap-3`} onSubmit={(e) => { e.preventDefault(); add({ hostSlug: slug, name, role }).then((r) => { setCode(r); setName(''); }).catch(n.fail); }}>
        <label className="flex flex-col gap-1 text-sm">Name<input className={input} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-sm">Role
          <select className={input} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="waiter">Waiter</option><option value="kitchen">Kitchen</option><option value="cashier">Cashier</option><option value="manager">Manager</option>
          </select>
        </label>
        <button className={btnPrimary}>Add person</button>
      </form>
      {code && (
        <div role="status" className="bg-[#f0a500]/25 border border-[#f0a500] rounded-xl p-4 text-sm">
          Staff ID <b className="font-mono-nums">{code.staffId}</b>, setup code <b className="font-mono-nums tracking-widest">{code.setupCode}</b>. It works once and for 24 hours. Give it to them now; it is not shown again.
          <button className="ml-3 underline cursor-pointer" onClick={() => setCode(null)}>Done</button>
        </div>
      )}
      {n.text && <p role="status" className="text-sm">{n.text}</p>}
      <div className={`${card} divide-y divide-[#4b1d52]/10`}>
        {staff.map((s) => (
          <div key={s.id} className={`py-3 flex flex-wrap items-center gap-3 text-sm ${s.active ? '' : 'opacity-50'}`}>
            <span className="font-mono-nums font-bold w-12">{s.staffId}</span>
            <span className="flex-1 min-w-[8rem]">{s.name} <span className="text-[#75697a]">· {s.role}{!s.active ? ' · inactive' : s.locked ? ' · locked' : (s.role === 'owner' ? s.setupPending : !s.hasPin) ? ' · setup pending' : ''}</span></span>
            {s.active && s.role !== 'owner' && (
              <div className="flex gap-2">
                <button className={btn} onClick={() => reset({ hostSlug: slug, id: s.id }).then((r) => setCode(r)).catch(n.fail)}>New setup code</button>
                {s.locked && <button className={btn} onClick={() => unlock({ hostSlug: slug, id: s.id }).catch(n.fail)}>Unlock</button>}
                <button className={btn} onClick={() => deactivate({ hostSlug: slug, id: s.id }).catch(n.fail)}>Remove</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- Settings ---------------- */
const SettingsPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const data = useQuery(api.restaurants.manage, { hostSlug: slug });
  const saveSettings = useMutation(api.restaurants.updateSettings);
  const saveProfile = useMutation(api.restaurants.updateProfile);
  const n = useNotice();
  if (!data) return <p className="text-sm text-[#75697a]">Loading…</p>;
  return <SettingsForms key={JSON.stringify(data)} slug={slug} data={data} saveSettings={saveSettings} saveProfile={saveProfile} n={n} />;
};

const SettingsForms: React.FC<{ slug: string; data: NonNullable<ReturnType<typeof useSettings>>; saveSettings: any; saveProfile: any; n: ReturnType<typeof useNotice> }> = ({ slug, data, saveSettings, saveProfile, n }) => {
  const s = data.settings;
  const a = s.automations;
  const [p, setP] = useState({ legalName: data.legalName ?? '', gstin: data.gstin ?? '', address: data.address, phone: data.phone ?? '', upiId: data.upiId ?? '', upiPayeeName: data.upiPayeeName ?? '' });
  const [t, setT] = useState({
    gst: String(s.gstPercent), service: String(s.serviceChargePercent), discount: String(s.discountLimitPercent), include: s.pricesIncludeGst, round: s.roundOff, seated: s.requireSeatedBeforeGuestOrder,
    accept: a.autoAcceptSec === null ? '' : String(a.autoAcceptSec), start: a.autoStartSec === null ? '' : String(a.autoStartSec),
    approve: a.autoApproveBillSec === null ? '' : String(a.autoApproveBillSec), close: a.autoCloseTableSec === null ? '' : String(a.autoCloseTableSec),
    late: String(a.lateAfterPrepFactor), alerts: a.alerts,
  });
  const sec = (v: string) => (v.trim() === '' ? null : Number(v));
  const timers: [keyof typeof t, string, string][] = [
    ['accept', 'Accept new orders after (seconds)', 'Leave empty to accept by hand.'],
    ['start', 'Start cooking after accepting (seconds)', 'Leave empty so the kitchen starts by hand.'],
    ['approve', 'Approve a requested bill after (seconds)', 'Leave empty so the cashier approves by hand.'],
    ['close', 'Close a paid table after (seconds)', 'Leave empty so the cashier closes by hand.'],
  ];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form className={`${card} space-y-3 text-sm`} onSubmit={(e) => { e.preventDefault(); saveProfile({ hostSlug: slug, ...p }).then(() => n.say('Details saved.')).catch(n.fail); }}>
        <h2 className="font-display text-xl font-semibold">Details on the bill</h2>
        {([['legalName', 'Legal name'], ['gstin', 'GSTIN'], ['address', 'Address'], ['phone', 'Phone'], ['upiId', 'UPI ID (name@bank)'], ['upiPayeeName', 'Name shown when guests pay']] as const).map(([k, label]) => (
          <label key={k} className="flex flex-col gap-1">{label}<input className={input} value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} /></label>
        ))}
        <button className={btnPrimary}>Save details</button>
      </form>
      <form
        className={`${card} space-y-3 text-sm`}
        onSubmit={(e) => {
          e.preventDefault();
          saveSettings({
            hostSlug: slug, gstPercent: Number(t.gst), pricesIncludeGst: t.include, serviceChargePercent: Number(t.service), roundOff: t.round, discountLimitPercent: Number(t.discount),
            requireSeatedBeforeGuestOrder: t.seated, autoAcceptSec: sec(t.accept), autoStartSec: sec(t.start), autoApproveBillSec: sec(t.approve), autoCloseTableSec: sec(t.close),
            lateAfterPrepFactor: Number(t.late), alerts: t.alerts,
          }).then(() => n.say('Settings saved.')).catch(n.fail);
        }}
      >
        <h2 className="font-display text-xl font-semibold">Billing and automatic steps</h2>
        <div className="grid grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">GST %<input className={input} inputMode="numeric" value={t.gst} onChange={(e) => setT({ ...t, gst: e.target.value })} /></label>
          <label className="flex flex-col gap-1">Service charge %<input className={input} inputMode="numeric" value={t.service} onChange={(e) => setT({ ...t, service: e.target.value })} /></label>
          <label className="flex flex-col gap-1">Cashier discount limit %<input className={input} inputMode="numeric" value={t.discount} onChange={(e) => setT({ ...t, discount: e.target.value })} /></label>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={t.include} onChange={(e) => setT({ ...t, include: e.target.checked })} />Menu prices already include GST</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={t.round} onChange={(e) => setT({ ...t, round: e.target.checked })} />Round each bill to the nearest rupee</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={t.seated} onChange={(e) => setT({ ...t, seated: e.target.checked })} />Guests can order only after a waiter opens their table</label>
        <hr className="border-[#4b1d52]/10" />
        {timers.map(([k, label, hint]) => (
          <label key={k} className="flex flex-col gap-1">{label}<input className={`${input} w-32`} inputMode="numeric" value={t[k] as string} onChange={(e) => setT({ ...t, [k]: e.target.value })} /><span className="text-xs text-[#75697a]">{hint}</span></label>
        ))}
        <label className="flex flex-col gap-1">Warn when an order takes longer than this many times its kitchen time<input className={`${input} w-24`} inputMode="decimal" value={t.late} onChange={(e) => setT({ ...t, late: e.target.value })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={t.alerts} onChange={(e) => setT({ ...t, alerts: e.target.checked })} />Show alerts to staff (late orders, ready dishes, waiting requests)</label>
        <button className={btnPrimary}>Save settings</button>
      </form>
      {n.text && <p role="status" className="text-sm lg:col-span-2">{n.text}</p>}
    </div>
  );
};
const useSettings = (slug: string) => useQuery(api.restaurants.manage, { hostSlug: slug });
void useMemo;
