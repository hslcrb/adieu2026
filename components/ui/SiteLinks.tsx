const links = {
  root: ['/', '첫 화면'],
  security: ['/security', '기록 보호 안내'],
  privacy: ['/privacy', '개인정보처리방침'],
  terms: ['/terms', '이용약관'],
  help: ['/help', '도움말'],
  design: ['/design-system', '디자인 시스템'],
} as const
const sets = {
  guide: ['root', 'security', 'privacy', 'terms', 'help', 'design'],
  footer: ['help', 'design', 'security', 'privacy', 'terms'],
  account: ['security', 'privacy', 'terms', 'help'],
} as const

export function SiteLink({
  page,
  newTab = false,
  children,
}: {
  page: keyof typeof links
  newTab?: boolean
  children?: React.ReactNode
}) {
  const [href, label] = links[page]
  return (
    <a href={href} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer' : undefined}>
      {children ?? label}
    </a>
  )
}

export function SiteLinks({ variant, showInbox = true }: { variant: keyof typeof sets; showInbox?: boolean }) {
  const account = variant === 'account'
  return (
    <nav aria-label="아듀 2026 안내" className={account ? 'policyLinks' : undefined}>
      {showInbox && variant !== 'guide' && (
        <button type="button" className="textBtn" data-mesh-open="" aria-haspopup="dialog">
          통합 편지함
        </button>
      )}
      {sets[variant].map((page) => (
        <SiteLink key={page} page={page} newTab={account} />
      ))}
    </nav>
  )
}
