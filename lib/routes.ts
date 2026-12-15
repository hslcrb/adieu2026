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
