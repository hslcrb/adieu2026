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
  description:
    '한 해의 마지막 우체국에서 편지를 부치고, 친구의 미니홈피를 찾아가고, 나의 2026년을 돌아보세요',
  referrer: 'no-referrer',
  manifest: '/manifest.webmanifest',
  icons: { apple: '/adieu-192.png' },
}
export const viewport: Viewport = { themeColor: '#112b42', width: 'device-width', initialScale: 1 }
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link rel="preload" as="font" href="/fonts/gowun-first-400.woff2" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" as="font" href="/fonts/gowun-first-700.woff2" type="font/woff2" crossOrigin="anonymous" />
        <script
          dangerouslySetInnerHTML={{
            __html:
              "if(location.pathname==='/'&&(new URLSearchParams(location.search).has('adieu_google')||new URLSearchParams(location.search).has('adieu_auth'))||/^\\/(home|result)\\//.test(location.pathname))document.documentElement.dataset.entry='pending';try{document.documentElement.dataset.theme=localStorage.getItem('adieu-theme')||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark')}catch{document.documentElement.dataset.theme='dark'}",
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
