import { introduction, origin, pages } from '../../lib/public-pages'

export const dynamic = 'force-static'
export function GET() {
  const links = Object.entries(pages).slice(1).map(([path, [title, description]]) =>
    `- [${title}](${origin}${path}): ${description}`)
  return new Response(`# 아듀 2026 (Adieu 2026)

> ${introduction}

홈페이지는 ${origin}/ 입니다. 만 14세 이상 이용할 수 있습니다.

## 공개 안내

${links.join('\n')}
`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
