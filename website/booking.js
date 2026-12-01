// Table booking with a seat map. Tables come from data.js; nothing is sent anywhere.
const floor = R.floor && R.floor.tables.length ? R.floor : null
const picked = new Set() // table numbers the guest has chosen
const held = new Set() // slots requested during this visit
let guests = 2

const iso = (d) => d.toLocaleDateString('en-CA')
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const now = new Date()
const days = Array.from({ length: 21 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i))
  .filter((d) => !(R.closed || []).includes(d.getDay()))
  .filter((d) => iso(d) !== iso(now) || R.times.some((t) => minutes(t) > now.getHours() * 60 + now.getMinutes()))
  .slice(0, 14)
let date = iso(days[0])
let time = ''

const passed = (t) => date === iso(now) && minutes(t) <= now.getHours() * 60 + now.getMinutes()
const slot = (id) => `${date} ${time} ${id}`
// sample bookings: the same day and time always shows the same tables as taken
function mix(text) {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  return (h ^ (h >>> 13)) >>> 0
}
const taken = (id) => held.has(slot(id)) || mix(`${key} ${slot(id)}`) % 100 < (minutes(time) >= 19 * 60 ? 42 : 24)
const chosen = () => (floor ? floor.tables.filter((t) => picked.has(t.id)) : [])
const seatsOf = (list) => list.reduce((sum, t) => sum + t.seats, 0)
const names = (list) => `${list.length > 1 ? 'Tables' : 'Table'} ${list.map((t) => t.id).join(', ').replace(/, (\d+)$/, ' and $1')}`

function showDays() {
  $('days').innerHTML = days.map((d) => {
    const value = iso(d)
    const word = value === iso(now) ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'short' })
    return `<button type="button" data-date="${value}" aria-pressed="${value === date}"><span>${word}</span><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-IN', { month: 'short' })}</span></button>`
  }).join('')
}
function showTimes() {
  if (!time || passed(time)) time = R.times.find((t) => !passed(t))
  $('times').innerHTML = R.times.map((t) => `<button type="button" data-time="${t}" aria-pressed="${t === time}" ${passed(t) ? 'disabled' : ''}>${t}</button>`).join('')
}

const chairs = (n) => `<span class="chairs">${'<i></i>'.repeat(n)}</span>`
function showRoom() {
  if (!floor) return
  let lost = false
  for (const id of picked) if (taken(id)) { picked.delete(id); lost = true }
  $('map').innerHTML = floor.tables.map((t) => {
    const busy = taken(t.id)
    return `<button type="button" class="spot${t.seats > 4 ? ' long' : ''}${t.seats < 3 ? ' small' : ''}" style="grid-column:${t.col} / span ${t.seats > 4 ? 2 : 1};grid-row:${t.row}" data-table="${t.id}" aria-pressed="${picked.has(t.id)}" ${busy ? 'disabled' : ''} aria-label="Table ${t.id}, ${t.seats} seats, ${busy ? 'booked' : 'free'}">${chairs(Math.ceil(t.seats / 2))}<span class="top-of"><b>${t.id}</b><small>${busy ? 'Booked' : t.seats + ' seats'}</small></span>${chairs(Math.floor(t.seats / 2))}</button>`
  }).join('')
  summary(lost)
}
function summary(lost) {
  const list = chosen()
  const seats = seatsOf(list)
  const free = seatsOf(floor.tables.filter((t) => !taken(t.id)))
  let text
  if (free < guests) text = `Only ${free} seats are free at ${time}. Try another time or day.`
  else if (!list.length) text = lost ? 'Your table is booked at this time. Pick another one.' : 'Tap a free table on the plan.'
  else if (seats < guests) text = `${names(list)}: ${seats} seats. Pick one more table for ${guests - seats} more.`
  else text = `${names(list)}, ${seats} seats.`
  $('picked').textContent = text
}

$('days').onclick = (e) => {
  const b = e.target.closest('[data-date]')
  if (!b) return
  date = b.dataset.date
  showDays(); showTimes(); showRoom(); $('result').textContent = ''
  $('days').querySelector('[aria-pressed="true"]').focus({ preventScroll: true })
}
$('times').onclick = (e) => {
  const b = e.target.closest('[data-time]')
  if (!b) return
  time = b.dataset.time
  showTimes(); showRoom(); $('result').textContent = ''
  $('times').querySelector('[aria-pressed="true"]').focus({ preventScroll: true })
}
const most = floor ? Math.min(20, seatsOf(floor.tables)) : 20
function setGuests(n) {
  guests = Math.max(1, Math.min(most, n))
  $('guests').textContent = guests
  $('fewer').disabled = guests === 1
  $('more').disabled = guests === most
  if (floor) summary()
}
$('fewer').onclick = () => setGuests(guests - 1)
$('more').onclick = () => setGuests(guests + 1)

if (floor) {
  $('sideTop').textContent = floor.top
  $('sideBottom').textContent = floor.bottom
  $('map').onclick = (e) => {
    const b = e.target.closest('[data-table]')
    if (!b) return
    const id = Number(b.dataset.table)
    if (picked.has(id)) picked.delete(id)
    else {
      // a table that seats everyone, tapped when seats are already enough, means the guest is moving
      const seats = floor.tables.find((t) => t.id === id).seats
      if (seats >= guests && seatsOf(chosen()) >= guests) picked.clear()
      picked.add(id)
    }
    $('result').textContent = ''
    showRoom()
    $('map').querySelector(`[data-table="${id}"]`).focus({ preventScroll: true })
  }
} else $('room').remove()

$('form').onsubmit = (e) => {
  e.preventDefault()
  const list = chosen()
  if (floor && seatsOf(list) < guests) {
    $('result').textContent = list.length ? 'Pick one more table so everyone has a seat.' : 'Pick a table on the plan first.'
    return
  }
  const day = new Date(date + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
  const done = `${floor ? names(list) + ' for ' : ''}${guests} ${guests > 1 ? 'guests' : 'guest'} on ${day} at ${time}, under ${$('who').value}. This is a sample, so nothing was sent.`
  for (const t of list) held.add(slot(t.id))
  picked.clear()
  showRoom()
  $('result').textContent = done
}

showDays()
showTimes()
setGuests(guests)
showRoom()
