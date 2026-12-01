'use client'

import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { fmt, type MenuItem } from '@/lib/store'
import { cn } from '@/lib/utils'
import { DishPlate, Veg } from './parts'

type Props = { dishes: MenuItem[]; name: (d: MenuItem) => string; about: (d: MenuItem) => string; hours: string; table: string; tagline: string; full: (d: MenuItem) => boolean; onAdd: (d: MenuItem) => void }

// the turning table across the top of the page
export function Hero({ dishes, name, about, hours, table, tagline, full, onAdd }: Props) {
  const ring = dishes.slice(0, 8)
  const [turn, setTurn] = useState(0) // only counts up or down, so the table never spins back
  const [pull, setPull] = useState(0)
  const [added, setAdded] = useState(false)
  const drag = useRef<{ start: number; by: number } | null>(null)
  const dragged = useRef(false)
  const n = ring.length
  if (!n) return null
  const step = 360 / n
  const current = ((turn % n) + n) % n
  const dish = ring[current]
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

  return (
    <section className="hero" id="home" aria-label="Dishes on the table">
      <div className="hero-text">
        <h1>{tagline}</h1>
        <div className="now" aria-live="polite">
          <h2>{name(dish)}</h2>
          <p>{about(dish)}</p>
          <p className="now-price"><Veg veg={dish.veg} /><b>{fmt(dish.price)}</b></p>
        </div>
        <div className="actions">
          <button type="button" className="button" disabled={full(dish)} onClick={() => { onAdd(dish); setAdded(true); setTimeout(() => setAdded(false), 1400) }}>{added ? 'Added to your table' : 'Add to my table'}</button>
          <button type="button" className="round" aria-label="Previous dish" onClick={() => setTurn(turn - 1)}>&#8249;</button>
          <button type="button" className="round" aria-label="Next dish" onClick={() => setTurn(turn + 1)}>&#8250;</button>
        </div>
        <p className="hint">Drag the table to turn it.</p>
        <dl className="facts"><div><dt>Open</dt><dd>{hours}</dd></div><div><dt>You are at</dt><dd>{table}</dd></div></dl>
      </div>
      <div className="stage">
        <div
          className={cn('tray', pull !== 0 && 'dragging')}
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
          {ring.map((d, i) => (
            <div key={d.id} className={cn('slot', i === current && 'on')} style={{ '--at': `${i * step}deg`, '--back': `${-i * step - rotation}deg` } as CSSProperties}>
              <button type="button" aria-label={'Show ' + name(d)} onClick={() => {
                if (dragged.current) return
                let by = (i - current + n) % n
                if (by > n / 2) by -= n // the short way round
                setTurn(turn + by)
              }}><DishPlate dish={d} size={560} /></button>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
