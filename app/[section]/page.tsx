import Adieu from '../../components/Adieu'
import { pages, pageOf, sections } from '../../lib/routes'
import { notFound } from 'next/navigation'

export const dynamicParams = false
export function generateStaticParams() {
  return sections.map((p) => ({ section: pages[p].path.slice(1) }))
}
type Props = { params: Promise<{ section: string }> }
export async function generateMetadata({ params }: Props) {
  const panel = pageOf('/' + (await params).section)
  return {
    title: panel ? pages[panel].title + ' · 아듀 2026' : '아듀 2026',
    robots: { index: false, follow: false },
  }
}
export default async function PersonalPage({ params }: Props) {
  const panel = pageOf('/' + (await params).section)
  if (!panel) notFound()
  return <Adieu initial={panel} />
}
