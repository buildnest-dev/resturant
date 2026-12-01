import { Hind, Rozha_One } from 'next/font/google'

// the public pages: a display face for large headings and a plain face for everything read
const display = Rozha_One({ weight: '400', subsets: ['latin'], variable: '--site-display' })
const text = Hind({ weight: ['400', '500', '600', '700'], subsets: ['latin'], variable: '--site-text' })

export const siteFonts = `${display.variable} ${text.variable}`
