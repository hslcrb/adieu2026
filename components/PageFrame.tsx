'use client'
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
  open: (p: Panel) => void
  status?: string
  waiting?: boolean
  alert?: boolean
  children: ReactNode
}
export function PageFrame({ panel, open, status, waiting, alert, children }: Props) {
  const active = panel === 'export' ? 'key' : panel
  const Status = alert ? CloudAlert : waiting ? LoaderCircle : CloudCheck
  return (
    <div className="notebook" data-page={panel}>
      <header className="pageHead">
        <Logo />
        <nav aria-label="나의 2026">
          {links.map(([p, Icon]) => (
            <a
              key={p}
              href={pages[p].path}
              aria-label={pages[p].short}
              aria-current={active === p ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return
                e.preventDefault()
                open(p)
              }}
            >
              <Icon strokeWidth={1.8} size={19} />
              <span>{pages[p].short}</span>
            </a>
          ))}
        </nav>
        <ThemeButton />
      </header>
      <main className="pageBody">
        <div className="pageTitle">
          <h1 tabIndex={-1}>{pages[panel].title}</h1>
          {status && (
            <div role="status" className="cloudState" data-alert={alert}>
              <Status size={17} strokeWidth={1.9} />
              {status}
            </div>
          )}
        </div>
        <div className="pageContent" key={panel}>
          {children}
        </div>
      </main>
      <footer className="pageFoot">
        <SiteLink page="root">아듀 2026</SiteLink>
        <span />
        <SiteLink page="help" />
        <SiteLink page="privacy" />
        <SiteLink page="design">
          디자인 시스템 <ArrowUpRight size={13} />
        </SiteLink>
      </footer>
    </div>
  )
}
