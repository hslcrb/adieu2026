export const pages = {
  rolling: { path: '/rolling', title: '롤링페이퍼', short: '롤링페이퍼' },
  inbox: { path: '/letters', title: '편지와 썰매', short: '편지' },
  review: { path: '/review', title: '2026 돌아보기', short: '회고' },
  postcards: { path: '/postcards', title: '2026 엽서 달력', short: '달력' },
  diary: { path: '/diary', title: '나의 연말결산', short: '연말결산' },
  home: { path: '/my-home', title: '나의 미니홈피', short: '미니홈피' },
  key: { path: '/account', title: '내 계정', short: '내 계정' },
  export: { path: '/export', title: '내 기록 내보내기', short: '내보내기' },
} as const
export type Panel = keyof typeof pages
export const artPanels = ['rolling', 'inbox', 'review', 'postcards'] as const
export type ArtPanel = (typeof artPanels)[number]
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
  rolling: { mode: /^(board|thread)$/ },
  review: { view: /^recap$/, step: /^[1-7]$/ },
  postcards: { month: /^(0?[1-9]|1[0-2])$/, day: /^2026-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/ },
  inbox: { view: /^(scheduled|self|write|sleigh)$/, letter: /^[0-9a-f]{32}$/, connect: /^1$/ },
  diary: { tab: /^(edit|share)$/, preview: /^full$/ },
  home: {
    room: /^(room|album|year|profile|decorate|share)$/,
    photo: /^[1-4]$/,
    tab: /^(edit|share)$/,
    preview: /^full$/,
  },
  key: { view: /^(delete|add|migrate|rotate|backup)$/ },
  export: { format: /^(zip|pdf|html|md|json)$/ },
}
export function returnPath(value: string) {
  const [path, search] = value.split('#', 1)[0].split('?', 2)
  const panel = pageOf(path)
  if (path !== '/' && !panel) return pages.review.path
  const input = new URLSearchParams(search)
  const params = new URLSearchParams()
  const selectors = panel ? views[panel] : { feed: /^(all|photos|letters|answers)$/ }
  const allowed = { ...selectors, access: /^(recover|lost|cancel)$/ }
  for (const [name, pattern] of Object.entries(allowed)) {
    const items = input.getAll(name)
    if (items.length === 1 && pattern.test(items[0])) params.set(name, items[0])
  }
  return (panel ? pages[panel].path : '/') + (params.size ? '?' + params : '')
}
