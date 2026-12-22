'use client'

import { useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Calendar, ImagePlus, RotateCw, Trash2, X } from 'lucide-react'
import { shrinkPostcard, type DailyPostcard, type Diary } from '../lib/diary'
import { Button } from './ui/Button'
import styles from './PostcardCalendar.module.css'

const weekdays = ['일', '월', '화', '수', '목', '금', '토'] as const
const moods = ['포근함', '설렘', '고요함', '반짝임', '그리움', '감사'] as const

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function daysInMonth2026(month: number) {
  const firstDay = new Date(2026, month - 1, 1).getDay()
  const totalDays = new Date(2026, month, 0).getDate()
  return { firstDay, totalDays }
}

type Props = {
  diary: Diary
  change: (patch: Partial<Diary>) => void
}

export default function PostcardCalendar({ diary, change }: Props) {
  const postcards = diary.postcards ?? {}
  const [month, setMonth] = useState(() => {
    const now = new Date()
    return now.getFullYear() === 2026 ? now.getMonth() + 1 : 12
  })
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, sx: 50, sy: 50 })
  const [busyDay, setBusyDay] = useState<string | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const monthCounts = useMemo(() => {
    const counts = Array.from({ length: 12 }, () => 0)
    for (const dateKey of Object.keys(postcards)) {
      if (dateKey.startsWith('2026-')) {
        const m = Number(dateKey.slice(5, 7))
        if (m >= 1 && m <= 12) counts[m - 1]++
      }
    }
    return counts
  }, [postcards])

  const totalPhotos = useMemo(() => Object.keys(postcards).length, [postcards])
  const { firstDay, totalDays } = useMemo(() => daysInMonth2026(month), [month])
  const activeCard: DailyPostcard | undefined = selectedDay ? postcards[selectedDay] : undefined

  async function savePhotoForDay(dayKey: string, file: File) {
    setBusyDay(dayKey)
    setError('')
    try {
      const photo = await shrinkPostcard(file)
      const prev = postcards[dayKey]
      const next: Record<string, DailyPostcard> = {
        ...postcards,
        [dayKey]: {
          photo,
          caption: prev?.caption ?? '',
          mood: prev?.mood ?? moods[0],
          stamp: prev?.stamp ?? ((Number(dayKey.slice(8, 10)) % 6) + 1),
          updatedAt: Date.now(),
        },
      }
      change({ postcards: next })
      setSelectedDay(dayKey)
      setFlipped(false)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyDay(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function updateCard(dayKey: string, patch: Partial<DailyPostcard>) {
    const prev = postcards[dayKey]
    if (!prev) return
    change({
      postcards: {
        ...postcards,
        [dayKey]: { ...prev, ...patch, updatedAt: Date.now() },
      },
    })
  }

  function removeCard(dayKey: string) {
    const copy = { ...postcards }
    delete copy[dayKey]
    change({ postcards: copy })
    setSelectedDay(null)
    setFlipped(false)
  }

  function handleCardMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 16,
      sx: px * 100,
      sy: py * 100,
    })
  }

  return (
    <section className={styles.wrap} aria-label="2026 인터랙티브 사진 엽서 달력">
      <header className={styles.head}>
        <div>
          <p className={styles.eyebrow}>2026 INTERACTIVE PHOTO POSTCARD ARCHIVE</p>
          <h1>2026 엽서 달력</h1>
          <p className={styles.sub}>
            날짜 위에 사진을 끌어다 놓거나 클릭해 하루 한 장의 엽서를 만드세요. 엽서를 뒤집으면 그날의 짧은 문장을 적을 수 있어요.
          </p>
        </div>
        <div className={styles.counter}>
          <Calendar size={16} />
          <span>올해 모은 엽서</span>
          <strong>{totalPhotos}장</strong>
        </div>
      </header>

      <nav className={styles.months} aria-label="2026년 월 선택">
        {Array.from({ length: 12 }, (_, idx) => {
          const m = idx + 1
          return (
            <button
              key={m}
              type="button"
              className={styles.monthBtn}
              aria-current={month === m ? 'true' : undefined}
              onClick={() => {
                setMonth(m)
                setSelectedDay(null)
                setFlipped(false)
              }}
            >
              <span>{m}월</span>
              {monthCounts[idx] > 0 && <em>{monthCounts[idx]}</em>}
            </button>
          )
        })}
      </nav>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.stage}>
        <div className={styles.calendarPlate}>
          <div className={styles.weekdays} aria-hidden="true">
            {weekdays.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className={styles.grid}>
            {Array.from({ length: firstDay }, (_, i) => (
              <div key={`pad-${i}`} className={styles.emptyCell} aria-hidden="true" />
            ))}
            {Array.from({ length: totalDays }, (_, i) => {
              const d = i + 1
              const key = `2026-${pad(month)}-${pad(d)}`
              const card = postcards[key]
              const isSelected = selectedDay === key
              const isBusy = busyDay === key
              return (
                <button
                  key={key}
                  type="button"
                  className={styles.dayCell}
                  data-has-photo={!!card}
                  data-selected={isSelected}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const f = e.dataTransfer.files?.[0]
                    if (f) void savePhotoForDay(key, f)
                  }}
                  onClick={() => {
                    setSelectedDay(key)
                    setFlipped(false)
                  }}
                >
                  {card && <img src={card.photo} alt={`${month}월 ${d}일 엽서`} className={styles.thumb} />}
                  <span className={styles.dayNum}>{d}</span>
                  {isBusy && <span className={styles.busyTag}>정리 중</span>}
                  {card?.caption && <span className={styles.dot} aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        </div>

        <aside className={styles.inspector} aria-label="선택한 날짜 엽서">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f && selectedDay) void savePhotoForDay(selectedDay, f)
            }}
          />

          {!selectedDay ? (
            <div className={styles.placeholder}>
              <ImagePlus size={26} />
              <h3>날짜를 하나 골라 보세요</h3>
              <p>사진을 넣은 날짜는 손으로 기울이고 앞뒤로 뒤집을 수 있는 인터랙티브 엽서가 됩니다.</p>
            </div>
          ) : !activeCard ? (
            <div className={styles.placeholder}>
              <p className={styles.dateBadge}>{selectedDay}</p>
              <h3>이 날의 첫 사진 엽서</h3>
              <p>사진은 브라우저에서 EXIF를 지우고 가볍게 압축한 뒤 암호화 금고에 안전하게 보관해요.</p>
              <Button variant="solid" disabled={busyDay === selectedDay} onClick={() => fileRef.current?.click()}>
                <ImagePlus size={16} /> {busyDay === selectedDay ? '엽서 현상 중…' : '사진 올리기'}
              </Button>
            </div>
          ) : (
            <div className={styles.cardWorkspace}>
              <div className={styles.cardActions}>
                <span className={styles.dateBadge}>{selectedDay}</span>
                <div className={styles.actionBtns}>
                  <Button variant="pill" onClick={() => setFlipped((f) => !f)}>
                    <RotateCw size={14} /> {flipped ? '사진 앞면 보기' : '뒷면 뒤집기'}
                  </Button>
                  <button
                    type="button"
                    className={styles.closeBtn}
                    aria-label="선택 닫기"
                    onClick={() => setSelectedDay(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div
                className={styles.perspective}
                onPointerMove={handleCardMove}
                onPointerLeave={() => setTilt({ rx: 0, ry: 0, sx: 50, sy: 50 })}
              >
                <motion.div
                  className={styles.postcard}
                  animate={{
                    rotateX: flipped ? 0 : tilt.rx,
                    rotateY: flipped ? 180 : tilt.ry,
                  }}
                  transition={{ type: 'spring', stiffness: 220, damping: 22 }}
                >
                  {/* Front: Full-bleed film photograph + vintage Korean postmark */}
                  <div className={styles.front} onClick={() => setFlipped(true)}>
                    <img src={activeCard.photo} alt={`${selectedDay} 엽서 사진`} />
                    <div
                      className={styles.sheen}
                      style={{
                        background: `radial-gradient(circle at ${tilt.sx}% ${tilt.sy}%, rgba(255,255,255,0.28), transparent 58%)`,
                      }}
                    />
                    <div className={styles.postmark}>
                      <span>ADIEU 2026</span>
                      <strong>{selectedDay.replaceAll('-', '.')}</strong>
                    </div>
                    {activeCard.caption && <p className={styles.frontCaption}>{activeCard.caption}</p>}
                  </div>

                  {/* Back: Archival postcard stationery for caption & mood */}
                  <div className={styles.back}>
                    <div className={styles.backTop}>
                      <div>
                        <span className={styles.backEyebrow}>POST CARD · {selectedDay}</span>
                        <div className={styles.moodRow}>
                          {moods.map((m) => (
                            <button
                              key={m}
                              type="button"
                              aria-pressed={activeCard.mood === m}
                              onClick={() => updateCard(selectedDay, { mood: m })}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className={styles.stampBox} aria-hidden="true">
                        <span>2026</span>
                        <strong>우표</strong>
                      </div>
                    </div>
                    <textarea
                      className={styles.captionInput}
                      rows={4}
                      maxLength={200}
                      placeholder="이 사진이 찍힌 날의 공기, 냄새, 혹은 한 문장을 남겨 보세요…"
                      value={activeCard.caption}
                      onChange={(e) => updateCard(selectedDay, { caption: e.target.value })}
                    />
                    <div className={styles.backFoot}>
                      <Button variant="pill" onClick={() => fileRef.current?.click()}>
                        <ImagePlus size={14} /> 사진 바꾸기
                      </Button>
                      <Button variant="textBtn" className="danger" onClick={() => removeCard(selectedDay)}>
                        <Trash2 size={14} /> 엽서 지우기
                      </Button>
                    </div>
                  </div>
                </motion.div>
              </div>
              <p className={styles.flipTip}>사진을 클릭하거나 ‘뒷면 뒤집기’를 눌러 그날의 메모를 적을 수 있어요</p>
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}
