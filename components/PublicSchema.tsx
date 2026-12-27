import { brand, origin, pages, type PublicPath } from '../lib/public-pages'

type Answer = { question: string; answer: string }
export default function PublicSchema({ path, answers }: { path: PublicPath; answers?: Answer[] }) {
  const [name, description] = pages[path]
  const url = origin + path
  const site = { '@type': 'WebSite', '@id': origin + '/#website', url: origin + '/', name: brand, alternateName: 'Adieu 2026', inLanguage: 'ko-KR' }
  const graph: object[] = [site, {
    '@type': answers ? 'FAQPage' : 'WebPage', '@id': url + '#page', url, name, description,
    inLanguage: 'ko-KR', isPartOf: { '@id': site['@id'] },
    mainEntity: answers?.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  }]
  if (path === '/') graph.push({
    '@type': 'WebApplication', name: brand, alternateName: 'Adieu 2026', url, description,
    applicationCategory: 'LifestyleApplication', operatingSystem: 'Web', inLanguage: 'ko-KR',
    isAccessibleForFree: true, image: origin + '/year.webp', mainEntityOfPage: { '@id': url + '#page' },
  })
  else graph.push({
    '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: brand, item: origin + '/' },
      { '@type': 'ListItem', position: 2, name, item: url },
    ],
  })
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
}
