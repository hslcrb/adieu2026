export const pages = {
  review: { path: '/review', title: '2026 돌아보기', short: '회고' },
  diary: { path: '/diary', title: '나의 다이어리', short: '다이어리' },
  calendar: { path: '/calendar', title: '캘린더', short: '캘린더' },
  inbox: { path: '/letters', title: '편지함', short: '편지함' },
  home: { path: '/my-home', title: '나의 미니홈피', short: '미니홈피' },
  key: { path: '/account', title: '내 계정', short: '내 계정' },
  export: { path: '/export', title: '내 기록 내보내기', short: '내보내기' },
} as const
export type Panel = keyof typeof pages
export const sections = Object.keys(pages) as Panel[]
export function pageOf(url: string) {
  return sections.find((p) => pages[p].path === url.replace(/\/$/, '')) ?? null
}
export function isPage(url: string) {
  return pageOf(url) !== null
}

// Only public view selectors may cross the trip to Google. Build a relative
// path from a known page, never from a URL, arbitrary query, or share fragment.
const views: Record<Panel, Record<string, RegExp>> = {
  review: { step: /^[1-7]$/ },
  calendar: {
    date: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
    kind: /^(event|book|buy)$/,
    view: /^(import|export|new|edit)$/,
    year: /^\d{4}$/,
    entry: /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i,
  },
  inbox: { view: /^(scheduled|self|write)$/, letter: /^[0-9a-f]{32}$/ },
  diary: { tab: /^(edit|share)$/, preview: /^full$/ },
  home: { tab: /^(edit|share)$/, preview: /^full$/ },
  key: { view: /^(delete|add|migrate|rotate|backup)$/ },
  export: { format: /^(zip|pdf|html|md|json)$/ },
}
export function returnPath(value: string) {
  const [path, search] = value.split('#', 1)[0].split('?', 2)
  const panel = pageOf(path)
  if (!panel) return pages.review.path
  const input = new URLSearchParams(search)
  const params = new URLSearchParams()
  const allowed = { ...views[panel], access: /^(recover|lost|cancel)$/ }
  for (const [name, pattern] of Object.entries(allowed)) {
    const items = input.getAll(name)
    if (items.length === 1 && pattern.test(items[0])) params.set(name, items[0])
  }
  return pages[panel].path + (params.size ? '?' + params : '')
}
