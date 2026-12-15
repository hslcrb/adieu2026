import { Logo } from './Hero'
import { ThemeButton } from './Atmosphere'
import Art from './Art'
import type { ReactNode } from 'react'
export default function Guide({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <main className="guide">
      <header>
        <Logo />
        <ThemeButton />
      </header>
      <article>
        <Art
          id={title.includes('개인') ? 'planet' : title.includes('약관') ? 'letter' : 'star'}
          size={68}
        />
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {children}
      </article>
      <nav>
        <a href="/">첫 화면</a>
        <a href="/privacy">개인정보처리방침</a>
        <a href="/terms">이용약관</a>
        <a href="/help">도움말</a>
        <a href="/design-system">디자인 시스템</a>
      </nav>
    </main>
  )
}
