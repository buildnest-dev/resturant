'use client'

import { useState, type FormEvent } from 'react'
import { SITE } from '@/lib/restaurant-site'
import { cn } from '@/lib/utils'

type Table = (typeof SITE.floor.tables)[number]

const iso = (d: Date) => d.toLocaleDateString('en-CA')
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
// sample bookings: the same day and time always shows the same tables as taken
function mix(text: string) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  return (h ^ (h >>> 13)) >>> 0
}
const names = (list: Table[]) => `${list.length > 1 ? 'Tables' : 'Table'} ${list.map((t) => t.id).join(', ').replace(/, (\d+)$/, ' and $1')}`
const seatsOf = (list: Table[]) => list.reduce((sum, t) => sum + t.seats, 0)

// table booking with a seat map, like picking seats at a cinema. A sample: nothing is sent.
export function Booking({ preorder }: { preorder: string }) {
  const [now] = useState(() => new Date())
  const past = (day: string, t: string) => day === iso(now) && minutes(t) <= now.getHours() * 60 + now.getMinutes()
  const days = Array.from({ length: 15 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i))
    .filter((d) => SITE.times.some((t) => !past(iso(d), t)))
    .slice(0, 14)
  const [date, setDate] = useState(() => iso(days[0]))
  const [wanted, setTime] = useState('')
  const [guests, setGuests] = useState(2)
  const [picked, setPicked] = useState<number[]>([])
  const [held, setHeld] = useState<string[]>([])
  const [who, setWho] = useState('')
  const [result, setResult] = useState('')

  const time = wanted && !past(date, wanted) ? wanted : (SITE.times.find((t) => !past(date, t)) ?? SITE.times[0])
  const slot = (id: number) => `${date} ${time} ${id}`
  const taken = (id: number) => held.includes(slot(id)) || mix(slot(id)) % 100 < (minutes(time) >= 19 * 60 ? 42 : 24)
  const tables = SITE.floor.tables
  const chosen = tables.filter((t) => picked.includes(t.id) && !taken(t.id))
  const seats = seatsOf(chosen)
  const free = seatsOf(tables.filter((t) => !taken(t.id)))
  const most = Math.min(20, seatsOf(tables))
  const summary = free < guests ? `Only ${free} seats are free at ${time}. Try another time or day.`
    : !chosen.length ? 'Tap a free table on the plan.'
    : seats < guests ? `${names(chosen)}: ${seats} seats. Pick one more table for ${guests - seats} more.`
    : `${names(chosen)}, ${seats} seats.`

  const tap = (t: Table) => {
    setResult('')
    const ids = chosen.map((x) => x.id)
    if (ids.includes(t.id)) return setPicked(ids.filter((id) => id !== t.id))
    // a table that seats everyone, tapped when seats are already enough, means the guest is moving
    setPicked(t.seats >= guests && seats >= guests ? [t.id] : [...ids, t.id])
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (seats < guests) return setResult(chosen.length ? 'Pick one more table so everyone has a seat.' : 'Pick a table on the plan first.')
    const day = new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
    setResult(`${names(chosen)} for ${guests} ${guests > 1 ? 'guests' : 'guest'} on ${day} at ${time}, under ${who}. This is a sample, so nothing was sent.`)
    setHeld([...held, ...chosen.map((t) => slot(t.id))])
    setPicked([])
  }
  const chairs = (n: number) => <span className="chairs">{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>

  return (
    <section className="book" id="book">
      <header><h2>Book your table</h2><p>{preorder}</p></header>
      <form onSubmit={submit}>
        <div className="when">
          <fieldset><legend>Day</legend><div className="days">{days.map((d) => {
            const value = iso(d)
            return <button key={value} type="button" data-date={value} aria-pressed={value === date} onClick={() => { setDate(value); setResult('') }}><span>{value === iso(now) ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' })}</span><b>{d.getDate()}</b><span>{d.toLocaleDateString('en-IN', { month: 'short' })}</span></button>
          })}</div></fieldset>
          <div className="when-row">
            <fieldset><legend>Time</legend><div className="times">{SITE.times.map((t) => <button key={t} type="button" aria-pressed={t === time} disabled={past(date, t)} onClick={() => { setTime(t); setResult('') }}>{t}</button>)}</div></fieldset>
            <fieldset><legend>Guests</legend><div className="stepper"><button type="button" aria-label="One guest less" disabled={guests === 1} onClick={() => setGuests(guests - 1)}>−</button><output aria-live="polite">{guests}</output><button type="button" aria-label="One guest more" disabled={guests === most} onClick={() => setGuests(guests + 1)}>+</button></div></fieldset>
          </div>
        </div>
        <div className="room">
          <p className="side">{SITE.floor.top}</p>
          <div className="map" role="group" aria-label="Table plan">{tables.map((t) => {
            const busy = taken(t.id)
            return (
              <button key={t.id} type="button" className={cn('spot', t.seats > 4 && 'long', t.seats < 3 && 'small')} style={{ gridColumn: `${t.col} / span ${t.seats > 4 ? 2 : 1}`, gridRow: t.row }} disabled={busy} aria-pressed={!busy && picked.includes(t.id)} aria-label={`Table ${t.id}, ${t.seats} seats, ${busy ? 'booked' : 'free'}`} onClick={() => tap(t)}>
                {chairs(Math.ceil(t.seats / 2))}
                <span className="top-of"><b>{t.id}</b><small>{busy ? 'Booked' : `${t.seats} seats`}</small></span>
                {chairs(Math.floor(t.seats / 2))}
              </button>
            )
          })}</div>
          <p className="side">{SITE.floor.bottom}</p>
          <p className="legend"><span><i />Free</span><span><i className="mine-key" />Your pick</span><span><i className="busy-key" />Booked</span></p>
        </div>
        <div className="slip">
          <p className="picked" role="status">{summary}</p>
          <label>Name<input autoComplete="name" required value={who} onChange={(e) => setWho(e.target.value)} /></label>
          <label>Mobile number<input inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} autoComplete="tel" required /></label>
          <button className="button wide">Request booking</button>
          {result && <p className="result" role="status">{result}</p>}
        </div>
      </form>
    </section>
  )
}
