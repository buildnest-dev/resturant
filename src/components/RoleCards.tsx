'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ROLES, type RoleKey } from '@/lib/roles'
import { photoUrl } from '@/lib/photos'
import { cn } from '@/lib/utils'

// a dish photo behind each role
const photos: Record<RoleKey, string> = { customer: 'm7', staff: 'm4', manager: 'm5', cashier: 'm2', chef: 'm6' }

// tall cards that open under the pointer, like the week's nights on the restaurant website
export function RoleCards() {
  const [open, setOpen] = useState<RoleKey>('customer')
  return (
    <div className="mt-8 flex flex-col gap-3 md:h-[460px] md:flex-row">
      {ROLES.map((r) => (
        <Link
          key={r.key} href={r.home} onPointerEnter={() => setOpen(r.key)} onFocus={() => setOpen(r.key)}
          className={cn('relative flex min-h-36 min-w-0 flex-col justify-end overflow-hidden rounded-xl bg-brand-dark p-5 text-white transition-[flex-grow] duration-500 md:basis-0', open === r.key ? 'md:grow-[3.4]' : 'md:grow')}
        >
          <img src={photoUrl(photos[r.key]).replace('w=320&h=320', 'w=700&h=700')} alt="" className="absolute inset-0 size-full object-cover" />
          <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10" />
          <span className={cn('relative text-sm leading-relaxed transition-opacity', open === r.key ? 'opacity-100' : 'md:opacity-0')}>{r.pages.map((p) => p.label).join(', ')}</span>
          <span className="relative mt-1 flex items-center gap-2 font-[family-name:var(--site-display)] text-2xl"><r.icon className="size-6 shrink-0 text-[#f0b23e]" />{r.title}</span>
          <span className="relative text-sm font-semibold text-[#f0b23e]">{r.ask}</span>
        </Link>
      ))}
    </div>
  )
}
