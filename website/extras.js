// Menu book, offers and weekly nights. All of it is built from data.js.
const find = (id) => R.dishes.find((d) => d.id === id)
// an offer or night that points to a removed dish is skipped
const offers = (R.offers || []).filter((o) => find(o.dish))
const nights = (R.nights || []).filter((n) => find(n.dish))

/* sections without data are removed, along with their menu links */
const has = { offers: offers.length, nights: nights.length }
for (const node of document.querySelectorAll('[data-need]')) if (!has[node.dataset.need]) node.remove()

/* menu book: five dishes to a page, so any size of menu fits */
const chapters = categories.slice(1)
const sheets = []
const startsAt = {}
for (const c of chapters) {
  const list = R.dishes.filter((d) => d.cat === c)
  startsAt[c] = sheets.length + 2 // after the cover and the contents page
  for (let i = 0; i < list.length; i += 5) {
    sheets.push(`<h3>${esc(c)}${i ? ', continued' : ''}</h3><ul>${list.slice(i, i + 5).map((d) => `
      <li class="${d.soldOut ? 'out' : ''}"><p class="line">${veg(d)}<span>${esc(d.name)}</span><i></i><b>${d.soldOut ? 'Sold out' : money(d.price)}</b></p><p class="about">${esc(d.text)}</p></li>`).join('')}</ul>`)
  }
}
const pages = [
  `<div class="cover"><p>${esc(R.name)}</p><span>${esc(R.tagline)}</span><button type="button" class="button" data-open>Open the menu</button><small>${esc(R.address)}</small></div>`,
  `<h3>Inside</h3><ul class="contents">${chapters.map((c) => `<li><button type="button" data-go="${startsAt[c]}"><span>${esc(c)}</span><i></i><b>${startsAt[c]}</b></button></li>`).join('')}</ul>`,
  ...sheets,
]
if (pages.length % 2) pages.push(`<div class="closing"><h3>Come hungry</h3><p>${esc(R.hours)}</p><p>${esc(R.address)}</p></div>`)

const leaves = pages.length / 2
$('pages').innerHTML = Array.from({ length: leaves }, (_, i) => `<div class="leaf">${[0, 1].map((side) => `<div class="face ${side ? 'back' : 'front'}${i === 0 && !side ? ' is-cover' : ''}">${pages[i * 2 + side]}</div>`).join('')}</div>`).join('')
$('chapters').innerHTML = chapters.map((c) => `<button type="button" data-go="${startsAt[c]}" data-name="${esc(c)}">${esc(c)}</button>`).join('')

const narrow = matchMedia('(max-width: 760px)')
let page = 0 // the page being read
const turned = () => Math.ceil(page / 2)
function showPage() {
  const single = narrow.matches
  const done = turned()
  const box = $('pages')
  box.dataset.state = single ? 'single' : done === 0 ? 'closed' : done === leaves ? 'end' : 'open'
  ;[...box.children].forEach((leaf, i) => {
    leaf.classList.toggle('turned', !single && i < done)
    leaf.style.zIndex = i < done ? i + 1 : leaves - i
    ;[...leaf.children].forEach((face, side) => {
      const index = i * 2 + side
      const visible = single ? index === page : (side === 0 && i === done) || (side === 1 && i === done - 1)
      face.inert = !visible
      face.classList.toggle('reading', single && visible)
    })
  })
  $('pagePrev').disabled = page === 0
  $('pageNext').disabled = single ? page === pages.length - 1 : done === leaves
  const here = chapters.filter((c) => page >= startsAt[c]).pop()
  for (const b of $('chapters').children) b.setAttribute('aria-pressed', String(b.dataset.name === here))
}
// a phone turns one page at a time; a wide screen turns one sheet of two pages
function turnPage(by) {
  if (narrow.matches) page = Math.max(0, Math.min(pages.length - 1, page + by))
  else {
    const sheet = Math.max(0, Math.min(leaves, turned() + by))
    page = sheet ? sheet * 2 - 1 : 0
  }
  showPage()
}
$('pagePrev').onclick = () => turnPage(-1)
$('pageNext').onclick = () => turnPage(1)
$('story').addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]')
  if (go) { page = Number(go.dataset.go); showPage() }
  else if (e.target.closest('[data-open]')) turnPage(1)
})
let swipe = null
$('pages').addEventListener('pointerdown', (e) => (swipe = e.clientX))
$('pages').addEventListener('pointerup', (e) => {
  if (swipe !== null && Math.abs(e.clientX - swipe) > 50) turnPage(e.clientX < swipe ? 1 : -1)
  swipe = null
})
narrow.addEventListener('change', showPage)
showPage()

/* offers */
if (offers.length) {
  $('offerRail').innerHTML = offers.map((o) => {
    const d = find(o.dish)
    return `<article class="offer">${d.photo ? `<img src="${photo(d, 480, 340)}" alt="${esc(d.name)}" loading="lazy">` : plate(d, 340)}<div><h3>${esc(o.title)}</h3><p>${esc(o.text)}</p></div><p class="valid">${esc(o.when)}</p><button type="button" class="button" data-offer="${d.id}" ${d.soldOut ? 'disabled' : ''}>${d.soldOut ? 'Sold out' : 'Add ' + esc(d.name)}</button></article>`
  }).join('')
  $('offerRail').onclick = (e) => {
    const b = e.target.closest('[data-offer]')
    if (!b) return
    change(b.dataset.offer, 1)
    const label = b.textContent
    b.textContent = 'Added to your table'
    b.disabled = true
    setTimeout(() => { b.textContent = label; b.disabled = false }, 1400)
  }
}

/* weekly nights: hover, tap or keyboard opens one card */
if (nights.length) {
  $('week').innerHTML = nights.map((n, i) => {
    const d = find(n.dish)
    return `<button type="button" class="night" aria-expanded="${i === 0}">${d.photo ? `<img src="${photo(d, 700)}" alt="">` : ''}<span class="day">${esc(n.day)}</span><span class="more"><b>${esc(n.title)}</b><span>${esc(n.text)}</span></span></button>`
  }).join('')
  const open = (card) => { for (const c of $('week').children) c.setAttribute('aria-expanded', String(c === card)) }
  for (const card of $('week').children) for (const type of ['click', 'focus', 'pointerenter']) card.addEventListener(type, () => open(card))
}
