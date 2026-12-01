const $ = (id) => document.getElementById(id)
const money = (n) => '₹' + n.toLocaleString('en-IN')
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const photo = (d, w, h = w) => `https://images.unsplash.com/photo-${d.photo}?w=${w}&h=${h}&fit=crop&q=75`
// a dish without a photo gets a letter plate, so no menu ever looks broken
const plate = (d, size) => `<span class="plate">${d.photo ? `<img src="${photo(d, size)}" alt="" draggable="false">` : `<span>${esc(d.name[0])}</span>`}</span>`
const veg = (d) => `<i class="veg${d.veg ? '' : ' no'}" role="img" aria-label="${d.veg ? 'Vegetarian' : 'Non-vegetarian'}"></i>`

const params = new URLSearchParams(location.search)
const key = window.RESTAURANTS[params.get('r')] ? params.get('r') : 'spice'
const R = window.RESTAURANTS[key]
const stars = R.dishes.filter((d) => d.signature && !d.soldOut).slice(0, 8)
// with no signature dishes marked, the table shows the first dishes on the menu
const ring = stars.length ? stars : R.dishes.filter((d) => !d.soldOut).slice(0, 8)
const order = {}
let category = 'All'
let turn = 0 // how many places the table has turned; it only counts up or down, so it never spins back

for (const [name, value] of Object.entries(R.theme)) document.documentElement.style.setProperty(name, value)
document.title = `${R.name}: menu and table booking`
$('brand').textContent = R.name
$('tagline').textContent = R.tagline
$('hours').textContent = R.hours
$('address').textContent = R.address
$('foot').textContent = `${R.name}, ${R.address}`

/* turning table */
const tray = $('tray')
const hero = $('home')
const step = 360 / ring.length
const front = () => Number(getComputedStyle(hero).getPropertyValue('--front'))
const current = () => ((turn % ring.length) + ring.length) % ring.length
tray.innerHTML = ring.map((d, i) => `<div class="slot"><button type="button" data-turn="${i}" aria-label="Show ${esc(d.name)}">${plate(d, 560)}</button></div>`).join('')
const slots = [...tray.children]

function place(extra = 0) {
  const rotation = -turn * step + extra
  const radius = tray.offsetWidth * 0.355
  tray.style.transform = `rotate(${rotation}deg)`
  slots.forEach((slot, i) => {
    const angle = front() + i * step
    // turn out to the slot's place, then turn back so the plate stays upright
    slot.style.transform = `translate(-50%, -50%) rotate(${angle}deg) translate(${radius}px) rotate(${-angle - rotation}deg)`
    slot.classList.toggle('on', i === current())
  })
}

function showDish() {
  const d = ring[current()]
  $('nowName').textContent = d.name
  $('nowText').textContent = d.text
  $('nowPrice').textContent = money(d.price)
  $('nowVeg').innerHTML = veg(d)
  place()
}

const move = (by) => { turn += by; showDish() }
$('prev').onclick = () => move(-1)
$('next').onclick = () => move(1)
$('nowAdd').onclick = () => { change(ring[current()].id, 1); $('nowAdd').textContent = 'Added to your table'; setTimeout(() => ($('nowAdd').textContent = 'Add to my table'), 1400) }

let drag = null
const angleAt = (e) => { const box = tray.parentElement.getBoundingClientRect(); return Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2) * 180 / Math.PI }
tray.addEventListener('pointerdown', (e) => { drag = { start: angleAt(e), by: 0 } })
window.addEventListener('pointermove', (e) => {
  if (!drag) return
  drag.by = ((angleAt(e) - drag.start + 540) % 360) - 180
  if (Math.abs(drag.by) > 3) { tray.classList.add('dragging'); place(drag.by) }
})
function release() {
  if (!drag) return
  const by = drag.by
  drag = null
  const dragged = tray.classList.contains('dragging')
  tray.classList.remove('dragging')
  if (!dragged) return
  tray.dataset.justDragged = '1'
  setTimeout(() => delete tray.dataset.justDragged, 60)
  move(-Math.round(by / step))
}
window.addEventListener('pointerup', release)
window.addEventListener('pointercancel', release)
tray.addEventListener('click', (e) => {
  const button = e.target.closest('[data-turn]')
  if (!button || tray.dataset.justDragged) return
  // shortest way round to the plate that was tapped
  const n = ring.length
  let by = (Number(button.dataset.turn) - current() + n) % n
  if (by > n / 2) by -= n
  move(by)
})
window.addEventListener('resize', () => place())

/* menu */
const categories = ['All', ...R.categories.filter((c) => R.dishes.some((d) => d.cat === c))]
function showTabs() {
  $('tabs').innerHTML = categories.map((c) => `<button type="button" aria-pressed="${c === category}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')
}
// printed like a menu card: one photo per course, then name, leader and price
function showMenu() {
  const courses = categories.slice(1).filter((c) => category === 'All' || c === category)
  $('dishes').classList.toggle('single', courses.length === 1)
  $('dishes').innerHTML = courses.map((c) => {
    const list = R.dishes.filter((d) => d.cat === c)
    const shot = list.find((d) => d.photo && !d.soldOut)
    return `<section class="course">
      ${shot ? `<figure><img src="${photo(shot, 640, 360)}" alt="${esc(shot.name)}" loading="lazy"><figcaption>${esc(shot.name)}</figcaption></figure>` : ''}
      <h3>${esc(c)}</h3>
      <ul>${list.map((d) => `
        <li class="dish${d.soldOut ? ' out' : ''}">
          <p class="line">${veg(d)}<span>${esc(d.name)}</span><i></i><b>${money(d.price)}</b></p>
          <p class="about">${esc(d.text)}</p>
          ${d.soldOut ? '<em>Sold out</em>' : `<button type="button" class="add" data-add="${d.id}" aria-label="Add ${esc(d.name)}">Add</button>`}
        </li>`).join('')}</ul>
    </section>`
  }).join('')
}
$('tabs').onclick = (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; category = b.dataset.cat; showTabs(); showMenu(); $('tabs').querySelector('[aria-pressed="true"]').focus({ preventScroll: true }) }
$('dishes').onclick = (e) => { const b = e.target.closest('[data-add]'); if (b) change(b.dataset.add, 1) }

/* the guest's own table */
const onTable = new Map()
function change(id, by) {
  order[id] = Math.max(0, (order[id] || 0) + by)
  if (!order[id]) delete order[id]
  showOrder()
}
function showOrder() {
  const lines = Object.entries(order).map(([id, qty]) => ({ ...R.dishes.find((d) => d.id === id), qty }))
  const total = lines.reduce((sum, d) => sum + d.price * d.qty, 0)
  const count = lines.reduce((sum, d) => sum + d.qty, 0)
  const table = $('myTable')
  // keep plates already on the table, so only a new one drops in
  for (const [id, node] of onTable) if (!order[id]) { node.remove(); onTable.delete(id) }
  table.querySelector('p')?.remove()
  const shown = lines.slice(0, 8)
  shown.forEach((d, i) => {
    let node = onTable.get(d.id)
    if (!node) { table.insertAdjacentHTML('beforeend', plate(d, 200)); node = table.lastElementChild; onTable.set(d.id, node) }
    const angle = (i / shown.length) * 2 * Math.PI - Math.PI / 2
    const radius = shown.length > 1 ? 33 : 0
    node.style.left = `${35.5 + radius * Math.cos(angle)}%`
    node.style.top = `${35.5 + radius * Math.sin(angle)}%`
  })
  if (!lines.length) table.insertAdjacentHTML('beforeend', '<p>Add a dish to lay your table.</p>')
  $('ticket').innerHTML = lines.map((d) => `<li><span>${esc(d.name)}</span><button type="button" data-id="${d.id}" data-by="-1" aria-label="One less ${esc(d.name)}">−</button><b>${d.qty}</b><button type="button" data-id="${d.id}" data-by="1" aria-label="One more ${esc(d.name)}">+</button></li>`).join('')
  $('total').textContent = money(total)
  $('preorder').textContent = count ? `Your order goes with the booking: ${lines.map((d) => `${d.qty} × ${d.name}`).join(', ')}. ${money(total)} before tax.` : 'Pick a day and time. You can also add dishes from the menu first.'
  $('cartbar').hidden = !count
  $('cartbar').textContent = `${count} on your table, ${money(total)}`
  $('cartbar').href = '#myTable'
}
$('ticket').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) change(b.dataset.id, Number(b.dataset.by)) }

showTabs()
showMenu()
showOrder()
showDish()
