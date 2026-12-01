import { Footer, Header } from '@/components/Site'
import { RoleCards } from '@/components/RoleCards'

export default function Page() {
  return (
    <div className="app-theme min-h-screen bg-brand">
      <Header />
      <main className="page-turn px-3 py-10 md:px-10">
        <h1 className="text-5xl text-[#fbf2df]">Sign in</h1>
        <p className="mt-3 text-[#fbf2df]">Choose who you are. No password is needed in this preview.</p>
        <RoleCards />
      </main>
      <Footer />
    </div>
  )
}
