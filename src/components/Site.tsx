import Link from 'next/link'
import { PRODUCTS } from '@/lib/products'
import { ROLES } from '@/lib/roles'
import { cn } from '@/lib/utils'
import { FloorPreview } from './FloorPreview'
import { LandingTable } from './LandingTable'
import { siteFonts } from './site-fonts'
import s from './site.module.css'

const product = PRODUCTS.restaurant
const LINKS = [['Features', '/#features'], ['Screens', '/#screens'], ['How it works', '/#how'], ['Plans', '/#plans']]
const root = cn(siteFonts, s.site)

export function Header() {
  return (
    <header className={cn(root, s.header)}>
      <Link href="/" className={s.logo}>ZAQSA</Link>
      <nav aria-label="Sections">{LINKS.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</nav>
      <Link className={cn(s.button, s.quiet)} href="/signin">Sign in</Link>
      <Link className={s.button} href="/demo">Book a demo</Link>
    </header>
  )
}

export const Footer = () => (
  <footer className={cn(root, s.footer)}>
    <p className={s.logo}>ZAQSA</p>
    <p>New Delhi, India. © 2026 ZAQSA</p>
    <a href="https://zaqsa.com/">zaqsa.com</a>
  </footer>
)

const STEPS = [['Book a demo', 'Tell us about your business and the features you want.'], ['We onboard you', 'The ZAQSA team sets up your account and data with you.'], ['Choose your plan', 'Pick only the features you need, monthly or yearly.'], ['Go live', 'Your staff start using it, with our support.']]
const PLANS = [['Monthly', 'Pay month to month. Change features as your business changes.'], ['Yearly', 'One annual payment for your chosen features.']]

export function Landing() {
  const p = product
  return (
    <div className={cn('min-h-screen', root)}>
      <Header />
      <main>
        <section className={s.hero}>
          <div>
            <p className={s.kind}>{p.name}</p>
            <h1>{p.headline}</h1>
            <p className={s.sub}>{p.sub}</p>
            <div className={s.actions}>
              <Link className={s.button} href="/demo">Book a demo</Link>
              <Link className={cn(s.button, s.quiet)} href="/signin">Sign in</Link>
            </div>
          </div>
          <LandingTable />
        </section>

        <section className={s.section}>
          <h2>Your tables at a glance</h2>
          <div className={s.tablesDemo}><FloorPreview /></div>
        </section>

        <section id="features" className={cn(s.section, s.paper)}>
          <h2>Everything included to choose from</h2>
          <ul className={s.features}>{p.features.map(([title, text]) => (
            <li key={title}><h3>{title}</h3><p>{text}</p></li>
          ))}</ul>
        </section>

        <section id="screens" className={s.section}>
          <h2>A screen for everyone</h2>
          <p className={s.lead}>Open any role and look around. No password is needed in this preview.</p>
          <ul className={s.roles}>{ROLES.map((r) => (
            <li key={r.key}>
              <Link href={r.home}>
                <r.icon aria-hidden="true" />
                <b>{r.title}</b>
                <span>{r.pages.slice(0, 3).map((x) => x.label).join(', ')}</span>
                <em>Open</em>
              </Link>
            </li>
          ))}</ul>
        </section>

        <section id="how" className={cn(s.section, s.paper)}>
          <h2>How it works</h2>
          <ol className={s.steps}>{STEPS.map(([title, text]) => (
            <li key={title}><h3>{title}</h3><p>{text}</p></li>
          ))}</ol>
        </section>

        <section id="plans" className={s.section}>
          <h2>Simple plans</h2>
          <p className={s.lead}>Price depends on the features you pick.</p>
          <div className={s.plans}>{PLANS.map(([title, text]) => (
            <div key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
              <Link className={s.button} href={`/demo?plan=${title}`}>Get a quote</Link>
            </div>
          ))}</div>
        </section>

        <section className={cn(s.section, s.closing)}>
          <h2>See it working for your business</h2>
          <Link className={s.button} href="/demo">Book a demo</Link>
        </section>
      </main>
      <Footer />
    </div>
  )
}
