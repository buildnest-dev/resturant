'use client'

import Link from 'next/link'
import { useState } from 'react'
import { SITE } from '@/lib/restaurant-site'
import { fmt, useStore, type MenuItem } from '@/lib/store'
import { cn } from '@/lib/utils'
import { photoUrl } from '@/lib/photos'
import { Booking } from './Booking'
import { Hero } from './Hero'
import { MenuBook } from './MenuBook'
import { DishPlate, picture, Veg } from './parts'
import './guest-site.css'

export type GuestSiteProps = {
  table: string; cart: Record<string, number>; change: (id: string, d: number) => void
  hindi: boolean; words: { search: string; add: string; sold: string }
  avoid: string[]; setAvoid: (a: string[]) => void
  ask: (type: string) => void; voice: (heard: (text: string) => void) => void; group: () => void
}

const ASKS = ['Call waiter', 'Water', 'Bill please', 'Clean table']

// the guest's screen is the restaurant's website: everything on it comes from the live menu
export function GuestSite({ table, cart, change, hindi, words, avoid, setAvoid, ask, voice, group }: GuestSiteProps) {
  const s = useStore()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('All')
  const [night, setNight] = useState(0)

  const menu = s.menu.filter((m) => m.available)
  const name = (d: MenuItem) => (hindi ? d.hi : d.name)
  const about = (d: MenuItem) => SITE.about[d.id] ?? `Ready in about ${d.prep} minutes.`
  const full = (d: MenuItem) => (cart[d.id] ?? 0) >= d.stock
  const add = (d: MenuItem) => { if (!full(d)) change(d.id, 1) }
  const tableLabel = s.tables.find((t) => t.id === table)?.label ?? table

  const lines = Object.entries(cart).flatMap(([id, qty]) => { const m = s.menu.find((x) => x.id === id); return m ? [{ ...m, qty }] : [] })
  const total = lines.reduce((sum, d) => sum + d.price * d.qty, 0)
  const count = lines.reduce((sum, d) => sum + d.qty, 0)
  const categories = [...new Set(menu.map((m) => m.cat))]
  const found = menu.filter((m) => (m.name + m.hi).toLowerCase().includes(q.toLowerCase()))
  const courses = categories.filter((c) => (category === 'All' || c === category) && found.some((m) => m.cat === c))
  // an offer or night that points to a removed dish is skipped
  const offers = SITE.offers.flatMap((o) => { const d = menu.find((m) => m.id === o.dish); return d ? [{ ...o, d }] : [] })
  const nights = SITE.nights.filter((n) => menu.some((m) => m.id === n.dish))

  return (
    <div className="gs">
      <Hero dishes={menu.filter((m) => m.stock > 0 && photoUrl(m.id))} name={name} about={about} hours={SITE.hours} table={tableLabel} tagline={SITE.tagline} full={full} onAdd={add} />

      <div className="strip">
        <nav aria-label="Sections"><a href="#story">Menu book</a><a href="#menu">Order</a>{offers.length > 0 && <a href="#offers">Offers</a>}{nights.length > 0 && <a href="#nights">This week</a>}<a href="#book">Book a table</a></nav>
        <div className="asks">{ASKS.map((a) => <button key={a} type="button" onClick={() => ask(a)}>{a}</button>)}</div>
      </div>

      <MenuBook restaurant={s.restaurant.name} tagline={SITE.tagline} hours={SITE.hours} dishes={menu} name={name} about={about} />

      <section className="menu" id="menu">
        <div className="menu-list">
          <h2>Our menu</h2>
          <div className="find">
            <input placeholder={words.search} aria-label={words.search} value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="button" onClick={() => voice(setQ)}>Speak</button>
            <button type="button" onClick={group}>Order together</button>
          </div>
          <div className="avoid"><span>I avoid:</span>{['Nuts', 'Dairy', 'Gluten'].map((a) => <button key={a} type="button" aria-pressed={avoid.includes(a)} onClick={() => setAvoid(avoid.includes(a) ? avoid.filter((x) => x !== a) : [...avoid, a])}>{a}</button>)}</div>
          <div className="tabs" role="group" aria-label="Menu categories">{['All', ...categories].map((c) => <button key={c} type="button" aria-pressed={c === category} onClick={() => setCategory(c)}>{c}</button>)}</div>
          {!courses.length && <p>No dishes found.</p>}
          <div className={cn('courses', courses.length === 1 && 'single')}>{courses.map((c) => {
            const list = found.filter((m) => m.cat === c)
            const shot = list.find((d) => photoUrl(d.id) && d.stock > 0)
            return (
              <section className="course" key={c}>
                {shot && <figure><img src={picture(shot.id, 640, 360)} alt={name(shot)} loading="lazy" /><figcaption>{name(shot)}</figcaption></figure>}
                <h3>{c}</h3>
                <ul>{list.map((d) => {
                  const warn = d.allergens.filter((a) => avoid.includes(a))
                  const out = d.stock === 0
                  return (
                    <li key={d.id} className={cn('dish', out && 'out')}>
                      <p className="line"><Veg veg={d.veg} /><span>{name(d)}</span><i /><b>{fmt(d.price)}</b></p>
                      <p className="about">{about(d)}{!out && d.stock <= 5 && <b> Only {d.stock} left.</b>}{warn.length > 0 && <span className="warn"> Contains {warn.join(', ')}.</span>}</p>
                      {out ? <em>{words.sold}</em> : cart[d.id]
                        ? <span className="qty"><button type="button" aria-label={`One less ${d.name}`} onClick={() => change(d.id, -1)}>−</button><b>{cart[d.id]}</b><button type="button" aria-label={`One more ${d.name}`} disabled={full(d)} onClick={() => change(d.id, 1)}>+</button></span>
                        : <button type="button" className="add" aria-label={`Add ${d.name}`} onClick={() => add(d)}>{words.add}</button>}
                    </li>
                  )
                })}</ul>
              </section>
            )
          })}</div>
          <p className="note">Allergen information is guidance only. Please confirm with staff.</p>
        </div>
        <aside className="mine" aria-label="Your table">
          <h3>Your table</h3>
          <div className="my-table">
            {!lines.length && <p>Add a dish to lay your table.</p>}
            {lines.slice(0, 8).map((d, i, shown) => {
              const angle = (i / shown.length) * 2 * Math.PI - Math.PI / 2
              const radius = shown.length > 1 ? 33 : 0
              return <span key={d.id} className="plate" style={{ left: `${35.5 + radius * Math.cos(angle)}%`, top: `${35.5 + radius * Math.sin(angle)}%` }}>{photoUrl(d.id) ? <img src={picture(d.id, 200)} alt="" /> : <span>{d.name[0]}</span>}</span>
            })}
          </div>
          <ul className="ticket">{lines.map((d) => <li key={d.id}><span>{name(d)}</span><button type="button" aria-label={`Remove one ${d.name}`} onClick={() => change(d.id, -1)}>−</button><b>{d.qty}</b><button type="button" aria-label={`Add one ${d.name}`} disabled={full(d)} onClick={() => change(d.id, 1)}>+</button></li>)}</ul>
          <p className="total"><span>Total, before tax</span><b>{fmt(total)}</b></p>
          <Link className="button wide" href={`/t/${table}/cart`}>Review and order</Link>
        </aside>
      </section>

      {offers.length > 0 && (
        <section className="offers" id="offers">
          <h2>On offer</h2>
          <div className="rail">{offers.map((o) => (
            <article className="offer" key={o.title}>
              {photoUrl(o.d.id) ? <img src={picture(o.d.id, 480, 340)} alt={name(o.d)} loading="lazy" /> : <DishPlate dish={o.d} size={340} />}
              <div><h3>{o.title}</h3><p>{o.text}</p></div>
              <p className="valid">{o.when}</p>
              <button type="button" className="button" disabled={o.d.stock === 0 || full(o.d)} onClick={() => add(o.d)}>{o.d.stock === 0 ? words.sold : `Add ${name(o.d)}`}</button>
            </article>
          ))}</div>
        </section>
      )}

      {nights.length > 0 && (
        <section className="nights" id="nights">
          <h2>This week</h2>
          <div className="week">{nights.map((n, i) => (
            <button key={n.day} type="button" className="night" aria-expanded={i === night} onClick={() => setNight(i)} onFocus={() => setNight(i)} onPointerEnter={() => setNight(i)}>
              {photoUrl(n.dish) && <img src={picture(n.dish, 700)} alt="" />}
              <span className="day">{n.day}</span><span className="more"><b>{n.title}</b><span>{n.text}</span></span>
            </button>
          ))}</div>
        </section>
      )}

      <Booking preorder={count ? `Your dishes so far: ${lines.map((d) => `${d.qty} × ${name(d)}`).join(', ')}. ${fmt(total)} before tax.` : 'Coming back another day? Pick a day, a time and your table.'} />

      <footer><p>{s.restaurant.name}</p><p>Offers, weekly nights, opening hours and booked tables are sample content. Photos are stock images from Unsplash.</p></footer>
      {count > 0 && <Link className="cartbar" href={`/t/${table}/cart`}>{count} on your table, {fmt(total)}</Link>}
    </div>
  )
}
