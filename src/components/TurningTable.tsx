'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { DishPhoto } from './DishPhoto'
import s from './table.module.css'

export type Plate = { key: string; dish: string; emoji: string; title: string; text: string; figure?: string }

// A round table of dishes. The chosen plate faces the words; buttons, taps and dragging turn it.
// `whole` shows the full circle with the words under it, for the landing page
export function TurningTable({ plates, kicker, action, className, whole, compact }: { plates: Plate[]; kicker: string; action?: (plate: Plate) => ReactNode; className?: string; whole?: boolean; compact?: boolean }) {
  const ring = plates.slice(0, 8)
  const [turn, setTurn] = useState(0) // only counts up or down, so the table never spins back
  const [pull, setPull] = useState(0)
  const drag = useRef<{ start: number; by: number } | null>(null)
  const dragged = useRef(false)
  const n = ring.length
  if (!n) return null
  const step = 360 / n
  const current = ((turn % n) + n) % n
  const shown = ring[current]
  const rotation = -turn * step + pull

  const angleAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return (Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180) / Math.PI
  }
  const release = () => {
    const d = drag.current
    drag.current = null
    if (!d || !dragged.current) return
    setPull(0)
    setTurn((t) => t - Math.round(d.by / step))
  }
  const choose = (i: number) => {
    if (dragged.current) return
    let by = (i - current + n) % n
    if (by > n / 2) by -= n // the short way round
    setTurn(turn + by)
  }

  return (
    <section className={cn(s.table, whole && s.whole, compact && s.compact, 'print:hidden', className)} aria-label={kicker}>
      <div className={s.words} aria-live="polite">
        <p className={s.kicker}>{kicker}</p>
        <h2>{shown.title}</h2>
        <p>{shown.text}</p>
        {shown.figure && <p className={s.figure}>{shown.figure}</p>}
        <div className={s.actions}>
          {action?.(shown)}
          {n > 1 && <>
            <button type="button" className={s.arrow} aria-label="Previous" onClick={() => setTurn(turn - 1)}><ChevronLeft /></button>
            <button type="button" className={s.arrow} aria-label="Next" onClick={() => setTurn(turn + 1)}><ChevronRight /></button>
          </>}
        </div>
      </div>
      <div className={s.stage}>
        <div
          className={cn(s.tray, pull !== 0 && s.dragging)}
          style={{ transform: `rotate(${rotation}deg)` }}
          onPointerDown={(e) => { drag.current = { start: angleAt(e), by: 0 }; dragged.current = false }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d) return
            d.by = ((angleAt(e) - d.start + 540) % 360) - 180
            if (Math.abs(d.by) > 3) {
              if (!dragged.current) e.currentTarget.setPointerCapture(e.pointerId)
              dragged.current = true
              setPull(d.by)
            }
          }}
          onPointerUp={release}
          onPointerCancel={release}
        >
          {ring.map((p, i) => (
            <div key={p.key} className={cn(s.slot, i === current && s.on)} style={{ '--at': `${i * step}deg`, '--back': `${-i * step - rotation}deg` } as CSSProperties}>
              <button type="button" aria-label={'Show ' + p.title} onClick={() => choose(i)}>
                <DishPhoto id={p.dish} emoji={p.emoji} className={s.plate} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// plates that land on the guest's own table
export function MyTable({ items, empty }: { items: { id: string; emoji: string; qty: number }[]; empty: string }) {
  const shown = items.slice(0, 8)
  return (
    <div className={s.mine}>
      {!shown.length && <p>{empty}</p>}
      {shown.map((item, i) => {
        const angle = (i / shown.length) * 2 * Math.PI - Math.PI / 2
        const radius = shown.length > 1 ? 32 : 0
        return (
          <span key={item.id} className={s.served} style={{ left: `${35.5 + radius * Math.cos(angle)}%`, top: `${35.5 + radius * Math.sin(angle)}%` }}>
            <DishPhoto id={item.id} emoji={item.emoji} className={s.plate} />
            {item.qty > 1 && <b>{item.qty}</b>}
          </span>
        )
      })}
    </div>
  )
}
