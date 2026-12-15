'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays } from 'lucide-react'
import { countdownAt, occasions } from '../lib/calendar'
import { Button } from './ui/Button'
import s from './Countdown.module.css'

const units = ['일', '시간', '분', '초']

function koreanDate(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  return year + '년 ' + month + '월 ' + date + '일'
}

function useNow() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    let timer: number
    function sync() {
      window.clearTimeout(timer)
      const current = Date.now()
      setNow(current)
      if (document.hidden) return
      timer = window.setTimeout(sync, 1000 - (current % 1000))
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  return now
}

function CountdownClock({ parts }: { parts: string[] }) {
  return (
    <div
      role="timer"
      aria-label={parts.map((value, i) => value + units[i]).join(' ')}
      className={s.clock}
      data-width={Math.min(4, parts[0].length)}
    >
      {parts.map((value, i) => (
        <div aria-hidden="true" className={s.group} key={units[i]}>
          <div className={s.value}>
            {value.split('').map((digit, j) => (
              <span key={j + '-' + digit}>{digit}</span>
            ))}
          </div>
          <span className={s.unit}>{units[i]}</span>
        </div>
      ))}
    </div>
  )
}

export default function Countdown({ onOpen }: { onOpen: () => void }) {
  const [active, setActive] = useState(2)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const now = useNow()
  const id = useId()
  const clocks = occasions.map((day) => (now == null ? null : countdownAt(day.date, now)))
  const occasion = occasions[active]
  const clock = clocks[active]
  const parts = clock?.parts ?? ['––', '––', '––', '––']
  const tab = (index: number) => id + '-tab-' + index

  function navigate(e: KeyboardEvent<HTMLButtonElement>) {
    const last = occasions.length - 1
    const keys: Record<string, number> = {
      Home: 0,
      End: last,
      ArrowRight: active === last ? 0 : active + 1,
      ArrowLeft: active === 0 ? last : active - 1,
    }
    if (!(e.key in keys)) return
    e.preventDefault()
    setActive(keys[e.key])
    buttons.current[keys[e.key]]?.focus()
  }

  return (
    <section className={s.section} aria-labelledby={id + '-title'}>
      <div aria-hidden="true" className={s.stars} />
      <div className={s.inner}>
        <h2 id={id + '-title'} className={s.heading}>
          <i aria-hidden="true" />
          {clock?.passed ? '함께 지나온 시간' : '우리에게 남은 밤'}
          <i aria-hidden="true" />
        </h2>
        <div role="tablist" aria-label="날짜 선택" className={s.tabs}>
          {occasions.map((day, index) => (
            <Button
              type="button"
              key={day.date}
              ref={(el) => {
                buttons.current[index] = el
              }}
              role="tab"
              aria-selected={active === index}
              tabIndex={active === index ? 0 : -1}
              id={tab(index)}
              aria-controls={id + '-panel'}
              onKeyDown={navigate}
              onClick={() => setActive(index)}
            >
              <span>{day.short}</span>
              <span>
                <time dateTime={day.date}>{day.date.slice(5).replace('-', '/')}</time>
                <b>{clocks[index]?.badge || 'D-–'}</b>
              </span>
            </Button>
          ))}
        </div>
        <div role="tabpanel" id={id + '-panel'} aria-labelledby={tab(active)} className={s.panel}>
          <CountdownClock key={active} parts={parts} />
          <p className={s.date} aria-live="polite">
            <strong>{occasion.title}</strong>
            <time dateTime={occasion.date + 'T00:00:00+09:00'}>
              {koreanDate(occasion.date)} 00:00 KST 기준
            </time>
          </p>
        </div>
        <Button type="button" className={s.open} onClick={onOpen}>
          <CalendarDays size={18} strokeWidth={1.7} /> 나의 달력 열기
        </Button>
      </div>
    </section>
  )
}
