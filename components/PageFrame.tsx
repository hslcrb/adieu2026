'use client'
import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'
import {
  CalendarDays,
  BookHeart,
  House,
  CloudCheck,
  Mail,
  PenLine,
  CircleUserRound,
  LoaderCircle,
  CloudAlert,
  ArrowUpRight,
} from 'lucide-react'
import { Logo } from './Hero'
import { ThemeButton } from './Atmosphere'
import { pages, type Panel } from '../lib/routes'
import { AppLink } from './ui/AppLink'
import { SiteLink } from './ui/SiteLinks'
const links = [
  ['review', PenLine],
  ['diary', BookHeart],
  ['calendar', CalendarDays],
  ['inbox', Mail],
  ['home', House],
  ['key', CircleUserRound],
] as const
type Props = {
  panel: Panel
  open: (p: Panel | null) => void
  gated?: boolean
  status?: string
  waiting?: boolean
  alert?: boolean
  children: ReactNode
}
export function PageFrame({ panel, open, status, waiting, alert, children, gated }: Props) {
  const reduce = useReducedMotion()
  const active = panel === 'export' ? 'key' : panel
  const Status = alert ? CloudAlert : waiting ? LoaderCircle : CloudCheck
  return (
    <div className="notebook" data-page={panel} data-gated={gated}>
      <header className="pageHead">
        <Logo onHome={() => open(null)} />
        <nav aria-label="나의 2026">
          {links.map(([p, Icon]) => (
            <AppLink
              key={p}
              href={pages[p].path}
              aria-label={pages[p].short}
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
              <span>{pages[p].short}</span>
            </AppLink>
          ))}
        </nav>
        <ThemeButton />
      </header>
      <main className="pageBody">
        <div className="pageTitle">
          <h1 tabIndex={-1}>{pages[panel].title}</h1>
          {status && (
            <div role="status" className="cloudState" aria-busy={waiting} data-alert={alert}>
              <Status size={17} strokeWidth={1.9} />
              {status}
            </div>
          )}
        </div>
        <motion.div
          className="pageContent"
          key={panel}
          initial={reduce ? false : { y: 8, scale: 0.995 }}
          animate={{ y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 330, damping: 25 }}
        >
          {children}
        </motion.div>
      </main>
      {!gated && (
        <footer className="pageFoot">
          <span />
          <SiteLink page="help" newTab />
          <SiteLink page="privacy" newTab />
          <SiteLink page="design" newTab>
            디자인 시스템 <ArrowUpRight size={13} />
          </SiteLink>
        </footer>
      )}
    </div>
  )
}
