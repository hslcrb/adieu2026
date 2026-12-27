'use client'

import { ArrowUpRight } from 'lucide-react'
import type { Diary } from '../lib/diary'
import { AppLink } from './ui/AppLink'
import { Keepsake } from './Keepsake'
import type { ArtPanel, Panel } from '../lib/routes'
import { PageHeader, PageFooter } from './PageFrame'
import styles from './AtelierGallery.module.css'

type Props = {
  diary: Diary
  open: (p: Panel | null, query?: string) => void
}

const works = [
  { panel: 'rolling', title: '롤링페이퍼', subtitle: '친구를 초대해 한 장에 쪽지를 모아요.', object: 'house' },
  { panel: 'inbox', title: '편지와 썰매', subtitle: '친구나 미래의 나에게 편지를 부쳐요.', object: 'mail' },
  { panel: 'review', title: '2026 돌아보기', subtitle: '달력을 펼쳐 놓고 일곱 가지 질문에 답해요.', object: 'book' },
  { panel: 'postcards', title: '엽서 달력', subtitle: '사진 뒷면에 그날의 이야기를 적어요.', object: null },
] as const

export default function AtelierGallery({ diary, open }: Props) {
  const rollingCount = diary.rollingRooms?.length ?? 0
  const postcardKeys = Object.keys(diary.postcards ?? {}).sort()
  const latestPostcard = postcardKeys.length ? diary.postcards?.[postcardKeys[postcardKeys.length - 1]] : undefined
  const answeredCount = diary.answers.filter((a) => a.trim()).length
  const eventCount = diary.entries.filter((e) => e.date.startsWith('2026-')).length

  const metricFor = (panel: ArtPanel) => {
    if (panel === 'rolling') return rollingCount ? `내 롤링페이퍼 ${rollingCount}장` : '새 종이 펼치기'
    if (panel === 'inbox') return '편지함 열기'
    if (panel === 'review')
      return `답변 ${answeredCount}/7${eventCount ? ` · 일정 ${eventCount}건` : ''}`
    return postcardKeys.length ? `${postcardKeys.length}장의 사진 엽서` : '날짜 고르기'
  }

  return (
    <div className="notebook" data-page="atelier">
      <PageHeader panel={null} signedIn open={open} />
      <main className={styles.hall}>
        <h1 tabIndex={-1}>나의 2026년</h1>
        <section className={styles.gallery} aria-label="내 기록">
          {works.map(({ panel, title, subtitle, object }) => (
            <button
              key={panel}
              type="button"
              className={styles.plate}
              data-work={panel}
              onClick={() => open(panel)}
            >
              <span className={styles.art} aria-hidden="true">
                {object ? <Keepsake kind={object} /> : latestPostcard ? (
                  <img src={latestPostcard.photo} alt="" />
                ) : (
                  <span className="film" />
                )}
              </span>
              <span className={styles.copy}>
                <strong>{title}</strong>
                <span>{subtitle}</span>
                <small>{metricFor(panel)}</small>
              </span>
              <ArrowUpRight size={19} aria-hidden="true" />
            </button>
          ))}
        </section>
        <nav className={styles.personal} aria-label="내 기록과 공유">
          <AppLink href="/diary?tab=share" go={() => open('diary', '?tab=share')}>
            연말결산 공유 <ArrowUpRight size={16} aria-hidden="true" />
          </AppLink>
          <AppLink href="/my-home" go={() => open('home')}>
            미니홈피 <ArrowUpRight size={16} aria-hidden="true" />
          </AppLink>
          <AppLink href="/export" go={() => open('export')}>
            내보내기 <ArrowUpRight size={16} aria-hidden="true" />
          </AppLink>
        </nav>
      </main>
      <PageFooter />
    </div>
  )
}
