import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'ZAQSA Restaurant — The Grand Hotel Table Ordering',
  description:
    'Table QR dining menu, interactive plate ordering, live kitchen tracking, and multi-role hospitality operations for The Grand Hotel.',
  openGraph: {
    title: 'ZAQSA Restaurant — The Grand Hotel Table Ordering',
    description:
      'Table QR dining menu, interactive plate ordering, live kitchen tracking, and multi-role hospitality operations for The Grand Hotel.',
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@400..800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-white text-[#231a26] antialiased selection:bg-[#f0a500]/30 selection:text-[#4b1d52]">
        {children}
      </body>
    </html>
  )
}
