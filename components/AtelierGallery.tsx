'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, CalendarHeart, Feather, Mail, ScrollText } from 'lucide-react'
import type { Diary } from '../lib/diary'
import { pages, type ArtPanel, type Panel } from '../lib/routes'
import { PageHeader, PageFooter } from './PageFrame'
import styles from './AtelierGallery.module.css'

type Props = {
  diary: Diary
  open: (p: Panel | null, query?: string) => void
}

const works: {
  panel: ArtPanel
  num: string
  title: string
  subtitle: string
  medium: string
  Icon: typeof Mail
}[] = [
  {
    panel: 'rolling',
    num: '01',
    title: '롤링페이퍼',
    subtitle: '링크 한 장으로 친구들과 종이를 돌려쓰며 실시간으로 마음을 모아요',
    medium: 'E2EE 공동 필사지 · 그룹챗',
    Icon: ScrollText,
  },
  {
    panel: 'inbox',
    num: '02',
    title: '편지와 썰매',
    subtitle: '나와 친구에게 예약 편지를 보내고 카카오 기프티콘 선물을 산타 썰매에 실어요',
    medium: '3D 산타·루돌프 · 기프티콘',
    Icon: Mail,
  },
  {
    panel: 'review',
    num: '03',
    title: '2026 한해 회고',
    subtitle: 'Google·Apple 캘린더와 메모의 기억을 불러와 올해를 일곱 문장으로 엮어요',
    medium: '캘린더·애플 기록 통합',
    Icon: Feather,
  },
  {
    panel: 'postcards',
    num: '04',
    title: '2026 엽서 달력',
    subtitle: '날마다 사진 한 장을 올려 손으로 기울이고 앞뒤로 뒤집는 인터랙티브 엽서',
    medium: '3D 인터랙티브 사진 엽서',
    Icon: CalendarHeart,
  },
]

export default function AtelierGallery({ diary, open }: Props) {
  const reduce = useReducedMotion()
  const rollingCount = diary.rollingRooms?.length ?? 0
  const postcardKeys = Object.keys(diary.postcards ?? {})
  const latestPostcard = postcardKeys.length ? diary.postcards?.[postcardKeys[postcardKeys.length - 1]] : undefined
  const answeredCount = diary.answers.filter((a) => a.trim()).length
  const eventCount = diary.entries.filter((e) => e.date.startsWith('2026-')).length

  const metricFor = (panel: ArtPanel) => {
    if (panel === 'rolling') return rollingCount ? `${rollingCount}개의 필사지 진행 중` : '새 필사지 펼치기'
    if (panel === 'inbox') return '산타 썰매 & 기프티콘 봉인'
    if (panel === 'review')
      return `${answeredCount}/7 문장${eventCount ? ` · 일정 ${eventCount}건` : ''}`
    return postcardKeys.length ? `${postcardKeys.length}장의 사진 엽서` : '첫 사진 엽서 올리기'
  }

  return (
    <div className="notebook" data-page="atelier">
      <PageHeader panel={null} signedIn open={open} />
      <main className={styles.hall}>
        <header className={styles.intro}>
          <p className={styles.kicker}>ADIEU 2026 · DIGITAL ART ATELIER</p>
          <h1 tabIndex={-1}>
            2026년의 마지막 겨울,
            <br />
            네 점의 인터랙티브 엽서
          </h1>
          <p className={styles.lead}>
            모든 기록은 내 패스키 열쇠로 브라우저 안에서만 암호화됩니다. 원하는 작품을 골라 바로 펼쳐 보세요.
          </p>
        </header>

        <section className={styles.gallery} aria-label="아듀 2026 인터랙티브 작품">
          {works.map(({ panel, num, title, subtitle, medium, Icon }, idx) => (
            <motion.button
              key={panel}
              type="button"
              className={styles.plate}
              data-work={panel}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={reduce ? undefined : { y: -5 }}
              transition={{ type: 'spring', stiffness: 280, damping: 24, delay: idx * 0.05 }}
              onClick={() => open(panel)}
            >
              <div className={styles.plateTop}>
                <span className={styles.num}>{num}</span>
                <span className={styles.medium}>{medium}</span>
                <ArrowUpRight size={18} className={styles.arrow} />
              </div>

              <div className={styles.plateBody}>
                <Icon size={24} strokeWidth={1.6} className={styles.icon} />
                <h2>{title}</h2>
                <p>{subtitle}</p>
              </div>

              {panel === 'postcards' && latestPostcard && (
                <div className={styles.miniPreview} aria-hidden="true">
                  <img src={latestPostcard.photo} alt="" />
                </div>
              )}

              <footer className={styles.plateFoot}>
                <span>{metricFor(panel)}</span>
                <small>{pages[panel].path}</small>
              </footer>
            </motion.button>
          ))}
        </section>
      </main>
      <PageFooter />
    </div>
  )
}
