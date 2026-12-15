import { SiteLinks } from './ui/SiteLinks'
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
      <SiteLinks variant="guide" />
    </main>
  )
}
