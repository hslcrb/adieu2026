import type { Metadata } from 'next'

export const origin = 'https://adieu2026.rhee.life'
export const brand = '아듀 2026'
export const homeTitle = '아듀 2026 | 연말 회고, 롤링페이퍼와 예약 편지'
export const introduction = '아듀 2026은 일곱 가지 질문으로 한 해를 돌아보고, 친구들과 롤링페이퍼를 쓰거나 미래의 나에게 편지를 예약하는 무료 서비스입니다.'

export const pages = {
  '/': [homeTitle, introduction],
  '/guides/review': ['2026 연말 회고 질문 7가지와 답변 예시', '올해의 한 단어부터 내년의 나에게 남길 문장까지, 아듀의 회고 질문 일곱 가지와 짧은 답변 예시를 읽고 나만의 연말결산을 시작하세요.'],
  '/guides/rolling-paper': ['온라인 롤링페이퍼 만들기와 초대 링크 공유 방법', '친구, 반 친구, 동료와 함께 쓸 질문 예시를 골라 보세요. 방을 만드는 법, 초대받은 친구가 로그인 없이 쪽지를 쓰는 법과 방을 닫는 법을 안내합니다.'],
  '/guides/letters': ['미래의 나에게 편지 쓰기와 예약 방법', '내가 정한 날에 다시 읽을 편지를 써 보세요. 한국 시간으로 배달을 예약하는 방법, 편지를 여는 곳과 취소 가능 여부를 확인할 수 있습니다.'],
  '/help': ['아듀 2026 사용법과 자주 묻는 질문', 'Google 로그인, 패스키 등록과 기기 변경, 회고 저장과 공유, 편지 예약, 기록 내보내기에 관한 질문과 답변입니다.'],
  '/security': ['내 기록은 누가 볼 수 있나요?', '기억의 열쇠, 공유 링크, 예약 편지와 내려받은 파일이 어떻게 보호되는지 그림으로 살펴보세요.'],
  '/security/math': ['기록을 잠그는 수학', '예제 기록으로 로그인 서명과 패스키, HKDF, AES-GCM의 역할을 살펴보고 기록의 한 비트가 바뀌면 검증 결과가 어떻게 달라지는지 확인하세요.'],
  '/privacy': ['개인정보처리방침', '아듀 2026이 수집하는 개인정보, 이용 목적, 보관 기간과 삭제 방법, 운영자 연락처를 안내합니다.'],
  '/terms': ['이용약관', '아듀 2026의 이용 연령, 계정과 기록 관리, 공유할 때 지킬 약속, 탈퇴 조건을 확인하세요.'],
  '/design-system': ['디자인 시스템', '아듀 2026의 색상과 글자, 컴포넌트와 장면을 직접 조작하며 살펴보세요.'],
} as const

export type PublicPath = keyof typeof pages
export function publicMetadata(path: PublicPath): Metadata {
  const [name, description] = pages[path]
  const title = name.includes(brand) ? name : name + ' · ' + brand
  const url = origin + path
  const image = { url: origin + '/year.webp', width: 1254, height: 1254, alt: '아듀 2026의 사계절 사진 모음' }
  return {
    title, description, alternates: { canonical: url },
    robots: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    openGraph: { type: path.startsWith('/guides/') ? 'article' : 'website', siteName: brand, locale: 'ko_KR', url, title, description, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}
