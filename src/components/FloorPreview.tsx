'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { DishPhoto } from './DishPhoto'
import s from './site.module.css'

type Line = { id: string; emoji: string; name: string; qty: number; price: number }
type Table = { id: number; seats: number; state: 'Empty' | 'Cooking' | 'Delivered' | 'Billing'; lines: Line[] }

const paneer = { id: 'm4', emoji: '🍛', name: 'Paneer Butter Masala', price: 260 }
const biryani = { id: 'm5', emoji: '🍚', name: 'Chicken Biryani', price: 320 }
const mojito = { id: 'm1', emoji: '🍹', name: 'Fresh Mint Mojito', price: 140 }
const pizza = { id: 'm7', emoji: '🍕', name: 'Pizza', price: 280 }

// sample data only: a picture of the Tables screen that visitors can tap through
const TABLES: Table[] = [
  { id: 1, seats: 2, state: 'Empty', lines: [] },
  { id: 2, seats: 4, state: 'Cooking', lines: [{ ...paneer, qty: 1 }, { ...biryani, qty: 1 }, { ...mojito, qty: 2 }] },
  { id: 3, seats: 2, state: 'Delivered', lines: [{ ...pizza, qty: 1 }, { ...mojito, qty: 1 }] },
  { id: 4, seats: 6, state: 'Billing', lines: [{ ...biryani, qty: 3 }, { ...paneer, qty: 2 }] },
  { id: 5, seats: 4, state: 'Empty', lines: [] },
  { id: 6, seats: 2, state: 'Cooking', lines: [{ ...pizza, qty: 2 }] },
]

const rupees = (n: number) => '₹' + n.toLocaleString('en-IN')

export function FloorPreview() {
  const [picked, setPicked] = useState(2)
  const table = TABLES.find((t) => t.id === picked) ?? TABLES[0]
  const subtotal = table.lines.reduce((sum, l) => sum + l.qty * l.price, 0)
  const gst = Math.round(subtotal * 0.05)
  return (
    <div className={s.preview}>
      <div className={s.room}>
        <p className={s.roomName}>Tables</p>
        <div className={s.map} role="group" aria-label="Sample floor plan">{TABLES.map((t) => {
          const chairs = <span className={s.chairs}>{Array.from({ length: t.seats / 2 }, (_, i) => <i key={i} />)}</span>
          return (
            <button key={t.id} type="button" className={cn(s.spot, t.seats > 4 && s.long, t.state !== 'Empty' && s.busy)} aria-pressed={t.id === picked} onClick={() => setPicked(t.id)}>
              {chairs}
              <span className={s.top}><b>Table {t.id}</b><small>{t.state}</small></span>
              {chairs}
            </button>
          )
        })}</div>
        <p className={s.roomHint}>Sample screen. Tap a table to see its order.</p>
      </div>
      <div className={s.slip} aria-live="polite">
        <div className={s.slipHead}><h2>Table {table.id}</h2><span>{table.state}</span></div>
        {table.lines.length ? (
          <>
            <ul>{table.lines.map((l) => (
              <li key={l.id}><DishPhoto id={l.id} emoji={l.emoji} className="size-12" /><span>{l.qty} × {l.name}</span><b>{rupees(l.qty * l.price)}</b></li>
            ))}</ul>
            <dl>
              <div><dt>Subtotal</dt><dd>{rupees(subtotal)}</dd></div>
              <div><dt>GST (5%)</dt><dd>{rupees(gst)}</dd></div>
              <div className={s.total}><dt>Total</dt><dd>{rupees(subtotal + gst)}</dd></div>
            </dl>
          </>
        ) : <p className={s.none}>No order yet. Guests scan the code on the table to start one.</p>}
      </div>
    </div>
  )
}
