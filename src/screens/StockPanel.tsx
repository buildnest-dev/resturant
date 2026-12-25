'use client';

import React, { useState } from 'react';
import { useMutation, useQuery } from '../lib/api/react';
import { api } from '../../server/runtime/api';
import type { Id } from '../../server/types';
import { friendlyError } from '../lib/live/config';

const card = 'bg-white border border-[#4b1d52]/12 rounded-2xl p-4';
const input = 'rounded-lg border border-[#4b1d52]/20 px-3 py-2 text-sm bg-white';
const btn = 'px-3 py-2 rounded-lg border border-[#4b1d52] text-xs font-semibold cursor-pointer hover:bg-[#4b1d52] hover:text-[#f4eef5] disabled:opacity-40';
const btnPrimary = 'px-4 py-2 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-semibold cursor-pointer disabled:opacity-50';

const UNITS = ['kg', 'g', 'litre', 'ml', 'pcs', 'packet'];
const COMMON: [string, string][] = [
  ['Potato', 'kg'], ['Onion', 'kg'], ['Garlic', 'kg'], ['Tomato', 'kg'], ['Ginger', 'kg'], ['Green chilli', 'kg'], ['Rice', 'kg'], ['Atta', 'kg'],
  ['Cooking oil', 'litre'], ['Milk', 'litre'], ['Curd', 'kg'], ['Paneer', 'kg'], ['Chicken', 'kg'], ['Eggs', 'pcs'], ['Gas cylinder', 'pcs'],
];
const BADGE = { ok: ['In stock', 'bg-[#dff3e4] text-[#1d5c33]'], low: ['Running low', 'bg-[#fdeccb] text-[#7a4b00]'], finished: ['Finished', 'bg-[#fbdcd8] text-[#8c1d13]'] } as const;

type List = NonNullable<ReturnType<typeof useStockList>>;
type Item = List['items'][number];
const useStockList = (slug: string) => useQuery(api.stock.list, { hostSlug: slug });
const num = (s: string) => (s.trim() === '' ? undefined : Number(s));
const text = (n: number | undefined) => (n === undefined ? '' : String(n));

export const StockPanel: React.FC<{ slug: string }> = ({ slug }) => {
  const data = useStockList(slug);
  const save = useMutation(api.stock.save);
  const [view, setView] = useState<'stock' | 'buy'>('stock');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('kg');
  const [error, setError] = useState<string | null>(null);
  if (!data) return <p className="text-sm text-[#75697a]">Loading…</p>;

  const run = (p: Promise<unknown>) => (setError(null), p.then(() => true, (e) => (setError(friendlyError(e)), false)));
  const have = new Set(data.items.map((i) => i.name.toLowerCase()));
  const short = data.items.filter((i) => i.status !== 'ok');
  const tab = (id: typeof view, label: string) => (
    <button type="button" aria-pressed={view === id} onClick={() => setView(id)} className={view === id ? btnPrimary : btn}>{label}</button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <h2 className="font-display text-xl font-semibold mr-auto">Kitchen stock</h2>
        {tab('stock', 'Stock')}
        {tab('buy', `Shopping list (${short.length})`)}
      </div>
      {error && <p role="alert" className="text-sm text-[#c8332b] print:hidden">{error}</p>}

      {view === 'buy' ? (
        <ShoppingList slug={slug} restaurantName={data.restaurantName} items={short} run={run} />
      ) : (
        <>
          <form className={`${card} space-y-3 text-sm`} onSubmit={(e) => { e.preventDefault(); void run(save({ hostSlug: slug, name, unit })).then((ok) => ok && setName('')); }}>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">Add an item<input className={input} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
              <select aria-label="Unit" className={input} value={unit} onChange={(e) => setUnit(e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
              <button className={btnPrimary}>Add</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COMMON.filter(([n]) => !have.has(n.toLowerCase())).map(([n, u]) => (
                <button key={n} type="button" className="rounded-full border border-[#4b1d52]/20 px-3 py-1.5 text-xs cursor-pointer hover:border-[#4b1d52]" onClick={() => void run(save({ hostSlug: slug, name: n, unit: u }))}>+ {n}</button>
              ))}
            </div>
          </form>
          {data.items.length === 0 && <p className="text-sm text-[#75697a]">Add what your kitchen buys. Then one tap marks it low or finished.</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.items.map((i) => <StockCard key={i.id} slug={slug} item={i} dishes={data.dishes} run={run} />)}
          </div>
        </>
      )}
    </div>
  );
};

type Run = (p: Promise<unknown>) => Promise<boolean>;

/** "Bought": counted items need a number, the rest are simply back. */
function Bought({ slug, item, run }: { slug: string; item: Item; run: Run }) {
  const bought = useMutation(api.stock.bought);
  const [qty, setQty] = useState('');
  const counted = item.qty !== undefined;
  return (
    <form className="flex items-center gap-1.5 print:hidden" onSubmit={(e) => { e.preventDefault(); void run(bought({ hostSlug: slug, stockId: item.id as Id<'stock'>, qty: num(qty) })).then((ok) => ok && setQty('')); }}>
      <input aria-label={`${item.name} bought, in ${item.unit}`} className={`${input} w-24`} inputMode="decimal" placeholder={item.unit} required={counted} value={qty} onChange={(e) => setQty(e.target.value)} />
      <button className={btn}>Bought</button>
    </form>
  );
}

function StockCard({ slug, item, dishes, run }: { slug: string; item: Item; dishes: List['dishes']; run: Run }) {
  const mark = useMutation(api.stock.mark);
  const [open, setOpen] = useState(false);
  const stockId = item.id as Id<'stock'>;
  const [label, colour] = BADGE[item.status];
  return (
    <div className={`${card} space-y-3 text-sm`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{item.name}{item.qty !== undefined && <span className="font-mono-nums font-normal text-[#75697a]"> · {item.qty} {item.unit}</span>}</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${colour}`}>{label}</span>
      </div>
      {item.status === 'finished' && item.usedIn.length > 0 && <p className="text-xs text-[#8c1d13]">Off the menu: {item.usedIn.map((u) => u.name).join(', ')}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        {item.status === 'ok' && <button type="button" className={btn} onClick={() => void run(mark({ hostSlug: slug, stockId, to: 'low' }))}>Running low</button>}
        {item.status !== 'finished' && <button type="button" className={btn} onClick={() => void run(mark({ hostSlug: slug, stockId, to: 'finished' }))}>Finished</button>}
        {item.status !== 'ok' && <Bought slug={slug} item={item} run={run} />}
        <button type="button" className="text-xs underline ml-auto py-2 cursor-pointer" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit'}</button>
      </div>
      {open && <StockEdit slug={slug} item={item} dishes={dishes} run={run} />}
    </div>
  );
}

function StockEdit({ slug, item, dishes, run }: { slug: string; item: Item; dishes: List['dishes']; run: Run }) {
  const save = useMutation(api.stock.save);
  const remove = useMutation(api.stock.remove);
  const setUse = useMutation(api.stock.setUse);
  const stockId = item.id as Id<'stock'>;
  const [f, setF] = useState({ name: item.name, unit: item.unit, qty: text(item.qty), lowAt: text(item.lowAt), fullAt: text(item.fullAt) });
  const [dishId, setDishId] = useState('');
  const [perPlate, setPerPlate] = useState('');
  const field = (key: 'qty' | 'lowAt' | 'fullAt', label: string) => (
    <label className="flex flex-col gap-1 text-xs">{label}<input className={`${input} w-28`} inputMode="decimal" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></label>
  );
  const use = (id: string, qty: number) => run(setUse({ hostSlug: slug, stockId, dishId: id as Id<'menuItems'>, qty }));
  return (
    <div className="space-y-3 border-t border-[#4b1d52]/10 pt-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(save({ hostSlug: slug, stockId, name: f.name, unit: f.unit, qty: num(f.qty), lowAt: num(f.lowAt), fullAt: num(f.fullAt) })); }}>
        <label className="flex flex-col gap-1 text-xs">Name<input className={input} required maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="flex flex-col gap-1 text-xs">Unit<select className={input} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label>
        {field('qty', `Have now (${f.unit})`)}
        {field('lowAt', 'Low at')}
        {field('fullAt', 'Buy up to')}
        <button className={btn}>Save</button>
      </form>
      <div>
        <p className="text-xs font-semibold">One plate uses</p>
        <p className="text-xs text-[#75697a]">Taken out by itself when cooking starts. Needs “Have now”.</p>
        <ul>
          {item.usedIn.map((u) => (
            <li key={u.dishId} className="flex justify-between gap-2 text-xs py-1"><span>{u.name}: {u.qty} {item.unit}</span><button type="button" className="underline cursor-pointer" onClick={() => void use(u.dishId, 0)}>Remove</button></li>
          ))}
        </ul>
        <form className="flex flex-wrap items-center gap-2 mt-1" onSubmit={(e) => { e.preventDefault(); void use(dishId, Number(perPlate)).then((ok) => ok && (setDishId(''), setPerPlate(''))); }}>
          <select aria-label="Dish" className={input} required value={dishId} onChange={(e) => setDishId(e.target.value)}>
            <option value="">Choose a dish</option>
            {dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <input aria-label={`${item.unit} per plate`} className={`${input} w-32`} required inputMode="decimal" placeholder={`${item.unit} per plate`} value={perPlate} onChange={(e) => setPerPlate(e.target.value)} />
          <button className={btn}>Add</button>
        </form>
      </div>
      <button type="button" className="text-xs underline text-[#8c1d13] cursor-pointer" onClick={() => { if (window.confirm(`Remove ${item.name} from the stock list?`)) void run(remove({ hostSlug: slug, stockId })); }}>Remove item</button>
    </div>
  );
}

/** The market slip: printed with empty price columns, to be filled in at the shop. */
function ShoppingList({ slug, restaurantName, items, run }: { slug: string; restaurantName: string; items: Item[]; run: Run }) {
  const [qty, setQty] = useState<Record<string, string>>({});
  const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  if (items.length === 0) return <p className="text-sm text-[#75697a]">Nothing to buy. Items marked low or finished show here.</p>;
  return (
    <div className="space-y-3">
      <button type="button" className={`${btnPrimary} print:hidden`} onClick={() => window.print()}>Print list</button>
      <div className={`${card} print:border-0 print:p-0 print:text-black`}>
        <p className="font-display text-xl font-semibold">{restaurantName}</p>
        <p className="text-sm">Market list · {today}</p>
        <table className="w-full mt-3 text-sm">
          <thead>
            <tr className="text-left border-b border-current">
              <th className="py-1">Item</th><th>Buy</th><th className="hidden print:table-cell">Rate ₹</th><th className="hidden print:table-cell">Amount ₹</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-b border-[#4b1d52]/15">
                <td className="py-2 pr-2">
                  <span className="block mb-1.5 print:mb-0">{i.name}{i.status === 'finished' ? ' (finished)' : ''}</span>
                  <Bought slug={slug} item={i} run={run} />
                </td>
                <td className="pr-2 whitespace-nowrap">
                  <input aria-label={`How much ${i.name} to buy`} className="w-20 border-b border-[#4b1d52]/30 bg-transparent print:border-0" inputMode="decimal" value={qty[i.id] ?? text(i.toBuy)} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} /> {i.unit}
                </td>
                <td className="hidden print:table-cell w-24" />
                <td className="hidden print:table-cell w-28" />
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hidden print:block mt-6 text-sm">Total ₹ ______________ &nbsp;&nbsp; Bought by ______________</p>
      </div>
    </div>
  );
}
