import { DemoForm } from '@/components/DemoForm'
import { Footer, Header } from '@/components/Site'

export default async function Page({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const { plan } = await searchParams
  const initialPlan = plan === 'Yearly' ? 'Yearly' : 'Monthly'
  return (
    <div className="app-theme min-h-screen bg-brand">
      <Header />
      <div className="page-turn px-3 py-4"><DemoForm key={initialPlan} initialPlan={initialPlan} /></div>
      <Footer />
    </div>
  )
}
