import type { ReactNode } from 'react'
import { Logo } from '../../components/Hero'
import { ThemeButton } from '../../components/Atmosphere'
import { SiteLinks } from '../../components/ui/SiteLinks'
import s from './security.module.css'

export default function SecurityShell({ children }: { children: ReactNode }) {
  return (
    <main className={s.page}>
      <header className={s.bar}>
        <Logo />
        <div>
          <a href="/privacy">개인정보처리방침</a>
          <ThemeButton />
        </div>
      </header>
      {children}
      <SiteLinks variant="guide" />
    </main>
  )
}
