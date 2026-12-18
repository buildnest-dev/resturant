'use client'

import dynamic from 'next/dynamic'

// the whole app runs in the browser: it reads browser storage and talks to Firebase
const App = dynamic(() => import('../../App'), { ssr: false })

export function ClientOnly() {
  return <App />
}
