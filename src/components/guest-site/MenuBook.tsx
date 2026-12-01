'use client'

import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { fmt, type MenuItem } from '@/lib/store'
import { cn } from '@/lib/utils'
import { Veg } from './parts'

const query = '(max-width: 760px)'
const watch = (change: () => void) => { const m = matchMedia(query); m.addEventListener('change', change); return () => m.removeEventListener('change', change) }

type Props = { restaurant: string; tagline: string; hours: string; dishes: MenuItem[]; name: (d: MenuItem) => string; about: (d: MenuItem) => string }

// a menu that opens like a book: five dishes to a page, so any size of menu fits
export function MenuBook({ restaurant, tagline, hours, dishes, name, about }: Props) {
  const narrow = useSyncExternalStore(watch, () => matchMedia(query).matches, () => false)
  const [wanted, setPage] = useState(0)
  const swipe = useRef<number | null>(null)

  const chapters = [...new Set(dishes.map((d) => d.cat))]
  const startsAt: Record<string, number> = {}
  const sheets: ReactNode[] = []
  for (const c of chapters) {
    const list = dishes.filter((d) => d.cat === c)
    startsAt[c] = sheets.length + 2 // after the cover and the contents page
    for (let i = 0; i < list.length; i += 5) {
      sheets.push(<><h3>{c}{i ? ', continued' : ''}</h3><ul>{list.slice(i, i + 5).map((d) => (
        <li key={d.id} className={d.stock === 0 ? 'out' : ''}><p className="line"><Veg veg={d.veg} /><span>{name(d)}</span><i /><b>{d.stock === 0 ? 'Sold out' : fmt(d.price)}</b></p><p className="about">{about(d)}</p></li>
      ))}</ul></>)
    }
  }
  const pages: ReactNode[] = [
    <div className="cover" key="cover"><p>{restaurant}</p><span>{tagline}</span><button type="button" className="button" onClick={() => setPage(1)}>Open the menu</button></div>,
    <><h3>Inside</h3><ul className="toc">{chapters.map((c) => <li key={c}><button type="button" onClick={() => setPage(startsAt[c])}><span>{c}</span><i /><b>{startsAt[c]}</b></button></li>)}</ul></>,
    ...sheets,
  ]
  if (pages.length % 2) pages.push(<div className="closing"><h3>Come hungry</h3><p>{hours}</p></div>)

  const leaves = pages.length / 2
  const page = Math.min(wanted, pages.length - 1)
  const done = Math.ceil(page / 2) // sheets already turned
  const here = chapters.filter((c) => page >= startsAt[c]).pop()
  // a phone turns one page at a time; a wide screen turns one sheet of two pages
  const turn = (by: number) => {
    if (narrow) return setPage(Math.max(0, Math.min(pages.length - 1, page + by)))
    const sheet = Math.max(0, Math.min(leaves, done + by))
    setPage(sheet ? sheet * 2 - 1 : 0)
  }

  return (
    <section className="story" id="story" aria-label="Menu book">
      <h2>Turn the pages</h2>
      <div className="book-wrap">
        <div className="pages" data-state={narrow ? 'single' : done === 0 ? 'closed' : done === leaves ? 'end' : 'open'}
          onPointerDown={(e) => { swipe.current = e.clientX }}
          onPointerUp={(e) => { if (swipe.current !== null && Math.abs(e.clientX - swipe.current) > 50) turn(e.clientX < swipe.current ? 1 : -1); swipe.current = null }}>
          {Array.from({ length: leaves }, (_, i) => (
            <div key={i} className={cn('leaf', !narrow && i < done && 'turned')} style={{ zIndex: i < done ? i + 1 : leaves - i }}>
              {[0, 1].map((side) => {
                const index = i * 2 + side
                const visible = narrow ? index === page : (side === 0 && i === done) || (side === 1 && i === done - 1)
                return <div key={side} inert={!visible} className={cn('face', side ? 'back' : 'front', index === 0 && 'is-cover', narrow && visible && 'reading')}>{pages[index]}</div>
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="turner">
        <button type="button" className="round" aria-label="Previous page" disabled={page === 0} onClick={() => turn(-1)}>&#8249;</button>
        <div className="chapters" role="group" aria-label="Jump to a chapter">{chapters.map((c) => <button key={c} type="button" aria-pressed={c === here} onClick={() => setPage(startsAt[c])}>{c}</button>)}</div>
        <button type="button" className="round" aria-label="Next page" disabled={narrow ? page === pages.length - 1 : done === leaves} onClick={() => turn(1)}>&#8250;</button>
      </div>
    </section>
  )
}
