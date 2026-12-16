'use client'
import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import {
  House,
  CloudCheck,
  Mail,
  PenLine,
  CircleUserRound,
  LoaderCircle,
  CloudAlert,
  Newspaper,
} from 'lucide-react'
import { Logo } from './Hero'
import { ThemeButton } from './Atmosphere'
import { pages, type Panel } from '../lib/routes'
import { AppLink } from './ui/AppLink'
import { SiteLink } from './ui/SiteLinks'
const feed = { path: '/', title: '피드', short: '피드' }
const links = [
  ['inbox', Mail],
  ['home', House],
  ['review', PenLine],
] as const
const memberLinks = [[null, Newspaper], ...links] as const

type HeaderProps = {
  panel: Panel | null
  signedIn?: boolean
  open: (p: Panel | null) => void
  gated?: boolean
}
type Props = HeaderProps & {
  status?: string
  waiting?: boolean
  alert?: boolean
  children: ReactNode
}
export function Opening({ label }: { label: string }) {
  return (
    <main className="entryLoading">
      <div className="entryWait" role="status" aria-label={label} />
    </main>
  )
}
export function PageHeader({ panel, open, gated = false, signedIn = !gated }: HeaderProps) {
  const reduce = useReducedMotion()
  const active = panel === 'diary' ? 'review' : panel
  const navigation = signedIn ? memberLinks : links
  return (
    <header className="pageHead" data-member={signedIn}>
      <Logo onHome={() => open(null)} />
      <nav aria-label="나의 2026">
        {navigation.map(([p, Icon]) => {
          const page = p ? pages[p] : feed
          return (
            <AppLink
              key={page.path}
              href={page.path}
              aria-label={page.short}
              aria-current={active === p ? 'page' : undefined}
              go={() => open(p)}
            >
              {active === p && (
                <motion.i
                  aria-hidden="true"
                  className="navCursor"
                  layoutId={reduce ? undefined : 'nav-cursor'}
                  transition={{ type: 'spring', stiffness: 465, damping: 32 }}
                />
              )}
              <Icon strokeWidth={1.8} size={19} />
              <span>{page.short}</span>
            </AppLink>
          )
        })}
      </nav>
      <div className="pageExtras">
        <ThemeButton />
        <AppLink
          className="memberLink"
          href={pages.key.path}
          aria-label={pages.key.short}
          aria-current={active === 'key' || active === 'export' ? 'page' : undefined}
          go={() => open('key')}
        >
          <CircleUserRound size={21} />
        </AppLink>
      </div>
    </header>
  )
}
export function PageFooter() {
  return (
    <footer className="pageFoot">
      <span />
      <SiteLink page="help" newTab />
      <SiteLink page="privacy" newTab />
      <SiteLink page="terms" newTab />
    </footer>
  )
}
export function PageFrame({ panel, signedIn, open, status, waiting, alert, children, gated }: Props) {
  const reduce = useReducedMotion()
  const Status = alert ? CloudAlert : waiting ? LoaderCircle : CloudCheck
  return (
    <div className="notebook" data-page={panel ?? 'feed'} data-gated={gated}>
      <PageHeader panel={panel} open={open} signedIn={signedIn} gated={gated} />
      <main className="pageBody">
        <div className="pageTitle">
          <h1 tabIndex={-1}>{panel ? pages[panel].title : feed.title}</h1>
          {status && (
            <div role="status" className="cloudState" aria-busy={waiting} data-alert={alert}>
              <Status size={17} strokeWidth={1.9} />
              {status}
            </div>
          )}
        </div>
        <motion.div
          className="pageContent"
          key={panel ?? 'feed'}
          initial={reduce ? false : { y: 8, scale: 0.995 }}
          animate={{ y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 330, damping: 25 }}
        >
          {children}
        </motion.div>
      </main>
      {!gated && <PageFooter />}
    </div>
  )
}
