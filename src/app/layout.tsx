import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { siteFonts } from '@/components/site-fonts'
import './globals.css'

export const metadata: Metadata = {
  title: 'ZAQSA Restaurant',
  description: 'QR and NFC ordering, kitchen display, billing and delivery-app orders together.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={siteFonts}>
      <body>{children}</body>
    </html>
  )
}
