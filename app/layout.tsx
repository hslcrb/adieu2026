import type { Metadata, Viewport } from 'next'
import { MotionProvider } from '../components/PublicShell'
import { WinterSelection } from '../components/Atmosphere'
import PublicShell from '../components/PublicShell'
import './globals.css'
import './winter.css'
import './member.css'
import './pages.css'

export const metadata: Metadata = {
  title: 'Adieu 2026 · 아듀 2026',
  description: '당신에게 올해는 어떤 의미였나요? 우리의 2026년을 모아 한 권의 다이어리로 남겨요',
  referrer: 'no-referrer',
  manifest: '/manifest.webmanifest',
  icons: { apple: '/adieu-192.png' },
}
export const viewport: Viewport = { themeColor: '#0a1727', width: 'device-width', initialScale: 1 }
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "if(location.pathname==='/'&&new URLSearchParams(location.search).has('adieu_google')||/^\\/(home|result)\\//.test(location.pathname))document.documentElement.dataset.entry='pending';try{document.documentElement.dataset.theme=localStorage.getItem('adieu-theme')||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark')}catch{document.documentElement.dataset.theme='dark'}",
          }}
        />
      </head>
      <body>
        <div className="entryCurtain" role="status" aria-label="여는 중">
          <i className="entryWait" />
        </div>
        <MotionProvider>{children}</MotionProvider>
        <WinterSelection />
        <PublicShell />
      </body>
    </html>
  )
}
