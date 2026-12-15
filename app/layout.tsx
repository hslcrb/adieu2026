import type { Metadata, Viewport } from 'next'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import '@fontsource/dancing-script/latin-700.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'Adieu 2026 · 아듀 2026',
  description: '당신에게 올해는 어떤 의미였나요? 우리의 2026년을 모아 한 권의 다이어리로 남겨요',
  referrer: 'no-referrer',
}
export const viewport: Viewport = { themeColor: '#101017', width: 'device-width', initialScale: 1 }
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
