'use client'

import Link from 'next/link'
import { fmt, tableBill, session, useStore, type Order, type State } from '@/lib/store'
import type { RoleKey } from '@/lib/roles'
import { elapsed, orderWhere, useTick } from './common'
import { TurningTable, type Plate } from './TurningTable'

const dishOf = (s: State, id: string) => s.menu.find((m) => m.id === id)
const words: Record<string, string> = { received: 'New order', accepted: 'Waiting to start', preparing: 'Cooking', ready: 'Ready to serve', served: 'Served' }

// one plate for every dish in the given orders
function orderPlates(s: State, orders: Order[], figure: (o: Order) => string): Plate[] {
  return orders.flatMap((o) => o.items.map((i) => ({
    key: o.id + i.id, dish: i.id, emoji: dishOf(s, i.id)?.emoji ?? '🍽️', title: i.name,
    text: `${i.qty} × for ${orderWhere(o)}. ${words[o.status] ?? o.status}.`, figure: figure(o),
  })))
}

// with nothing waiting the table shows the menu, so it is never bare
const menuPlates = (s: State, text: string): Plate[] =>
  s.menu.filter((m) => m.available).map((m) => ({ key: m.id, dish: m.id, emoji: m.emoji, title: m.name, text, figure: fmt(m.price) }))

type Working = Exclude<RoleKey, 'customer'>

function plan(s: State, role: Working, now: number): { kicker: string; plates: Plate[]; href: string; label: string } {
  const open = s.orders.filter((o) => !o.closed && o.status !== 'declined')
  if (role === 'chef') {
    const cooking = open.filter((o) => ['accepted', 'preparing', 'ready'].includes(o.status))
    return { kicker: cooking.length ? 'On the pass' : 'Kitchen is clear', plates: cooking.length ? orderPlates(s, cooking, (o) => elapsed(o.createdAt, now)) : menuPlates(s, 'No orders waiting.'), href: '/chef/stock', label: 'Update stock' }
  }
  if (role === 'staff') {
    const waiting = open.filter((o) => o.status !== 'served').sort((a, b) => Number(b.status === 'ready') - Number(a.status === 'ready'))
    return { kicker: waiting.length ? 'Waiting for you' : 'All served', plates: waiting.length ? orderPlates(s, waiting, (o) => elapsed(o.createdAt, now)) : menuPlates(s, 'No orders waiting.'), href: '/staff/floor', label: 'Take an order' }
  }
  if (role === 'cashier') {
    const billed = s.tables.map((t) => ({ t, b: tableBill(s, t.id), status: session(s, t.id).status })).filter((x) => x.b.orders.length)
    const plates: Plate[] = billed.map(({ t, b, status }) => {
      const first = b.orders[0].items[0]
      return { key: t.id, dish: first?.id ?? '', emoji: dishOf(s, first?.id ?? '')?.emoji ?? '🧾', title: t.label, text: status === 'bill_requested' ? 'The guest has asked for the bill.' : status === 'paid' ? 'Paid. Close the table.' : 'Bill is open.', figure: fmt(b.total) }
    })
    return { kicker: plates.length ? 'Open bills' : 'No open bills', plates: plates.length ? plates : menuPlates(s, 'No bill is open.'), href: '/cashier/delivery', label: 'Delivery orders' }
  }
  const sold = new Map<string, number>()
  for (const o of s.orders) if (o.status !== 'declined') for (const i of o.items) sold.set(i.id, (sold.get(i.id) ?? 0) + i.qty)
  const top = [...sold].sort((a, b) => b[1] - a[1]).flatMap(([id, qty]) => { const m = dishOf(s, id); return m ? [{ key: id, dish: id, emoji: m.emoji, title: m.name, text: `${qty} ordered. ${m.stock} left in stock.`, figure: fmt(m.price) }] : [] })
  const rest = menuPlates(s, 'Not ordered yet.').filter((p) => !sold.has(p.key))
  return { kicker: top.length ? 'Ordered the most' : 'Your menu', plates: [...top, ...rest], href: '/manager/menu', label: 'Menu & stock' }
}

export function RoleHero({ role }: { role: Working }) {
  const s = useStore(); const now = useTick()
  const { kicker, plates, href, label } = plan(s, role, now)
  return <TurningTable compact className="mb-4" kicker={kicker} plates={plates} action={() => <Link className="btn btn-primary !px-5 !py-3" href={href}>{label}</Link>} />
}
