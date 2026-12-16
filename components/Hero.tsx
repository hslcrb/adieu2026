'use client'
import { useRef, useState, useEffect, type CSSProperties } from 'react'
import { CircleUserRound, Pause, Play, AudioLines, VolumeX } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { AppLink } from './ui/AppLink'
import { GoogleLogin } from './member/AccountElements'
import { ThemeButton } from './Atmosphere'
import { Keepsake } from './Keepsake'
import { SiteLinks } from './ui/SiteLinks'
import { pages, type Panel } from '../lib/routes'
import { Snowfall } from './Snowfall'
import s from './Hero.module.css'

export type { Panel } from '../lib/routes'
export const photoStyle = (i: number) =>
  ({
    '--x': ((i % 4) * 100) / 3 + '%',
    '--y': (Math.floor(i / 4) * 100) / 3 + '%',
  }) as CSSProperties

function Postmark() {
  return (
    <svg
      width="53"
      height="35"
      viewBox="0 0 60 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
      strokeLinejoin="round"
    >
      <g transform="rotate(-11 37 20)">
        <circle cx="38" cy="20" r="18" />
        <circle cx="38" cy="20" r="15.3" strokeWidth=".8" strokeDasharray="1.4 1.7" />
        <path d="M28 14H48V27H28z M28 14l10 8 10-8M28 27l7-7m13 7-7-7" />
      </g>
      {[13, 18, 23, 28].map((y) => (
        <path key={y} transform={'translate(0 ' + y + ')'} d="M1 1Q6-2 12 0T23 0" />
      ))}
    </svg>
  )
}
export function Logo({ onHome }: { onHome?: () => void } = {}) {
  return (
    <AppLink className={s.logo} href="/" aria-label="아듀 2026 처음으로" go={onHome}>
      <Postmark />
      <span>아듀 우체국</span>
    </AppLink>
  )
}

function MusicBox() {
  const [playing, setPlaying] = useState(false)
  const instrument = useRef<AudioContext | null>(null)
  useEffect(
    () => () => {
      void instrument.current?.close()
    },
    [],
  )
  useEffect(() => {
    const ctx = instrument.current
    if (!playing || !ctx) return
    const melody = [
      74, 78, 81, 0, 78, 76, 73, 69, 71, 74, 76, 78, 0, 74, 73, 0, 66, 69, 74, 0, 71, 69, 66, 62, 64, 69, 73,
      76, 0, 69, 74, 0,
    ]
    let index = 0
    function ring() {
      if (!ctx || document.hidden) return
      const key = melody[index++ % melody.length]
      if (!key) return
      for (const partial of [1, 2.003, 3.998]) {
        const note = ctx.createOscillator(),
          gain = ctx.createGain()
        const t = ctx.currentTime
        note.frequency.value = 440 * 2 ** ((key - 69) / 12) * partial
        gain.gain.setValueAtTime(0, t)
        gain.gain.linearRampToValueAtTime(0.045 / (partial * partial), t + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.00001, t + 2.65 / partial)
        note.connect(gain).connect(ctx.destination)
        note.start(t)
        note.stop(t + 2.7)
      }
    }
    ring()
    const id = setInterval(ring, 465)
    return () => clearInterval(id)
  }, [playing])
  const label = playing ? '음악 끄기' : '오르골 켜기'
  return (
    <button
      aria-label={label}
      title={label}
      aria-pressed={playing}
      onClick={async () => {
        if (playing) await instrument.current?.suspend()
        else {
          instrument.current ??= new AudioContext()
          await instrument.current.resume()
        }
        setPlaying(!playing)
      }}
    >
      {playing ? <AudioLines /> : <VolumeX />}
    </button>
  )
}
const stops = [
  { panel: 'inbox', object: 'mail', name: '편지함' },
  { panel: 'home', object: 'house', name: '미니홈피' },
  { panel: 'review', object: 'book', name: '올해의 회고' },
] as const

function Star() {
  return (
    <svg viewBox="0 0 34 44" fill="currentColor" aria-hidden="true">
      <path d="M17 0C18.8 17 20.2 19.7 34 22Q19 24 17 44Q14.8 24 0 22Q15 20 17 0Z" />
    </svg>
  )
}

type EntryProps = {
  open: (p: Panel) => void
  enter: (p: Panel) => void
  unlock?: boolean
  overlay: boolean
  hasDraft: boolean
  signedIn: boolean
}

export default function Hero({ open, enter, unlock, overlay, hasDraft, signedIn }: EntryProps) {
  const reduce = useReducedMotion()
  const [choice, pick] = useState<Panel | null>(null)
  const [motionOn, toggle] = useState<boolean | null>(null)
  const paused = !(motionOn ?? !reduce) || overlay
  const base = useRef<HTMLElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  function visit(panel: Panel) {
    if (timer.current || overlay) return
    pick(panel)
    timer.current = setTimeout(
      () => {
        timer.current = null
        if (signedIn) enter(panel)
        else open(panel)
      },
      reduce || paused ? 0 : 300,
    )
  }
  return (
    <>
      <section
        className={s.hero}
        ref={base}
        aria-label="아듀 2026"
        data-paused={paused}
        data-visit={choice ?? ''}
      >
        <div className={s.sky} aria-hidden="true">
          <div className={s.moon} />
          <div className={s.far} />
        </div>
        <div className={s.terrain} aria-hidden="true">
          <img
            src="/atelier/station.webp"
            width="2160"
            height="972"
            alt=""
            fetchPriority="high"
            draggable={false}
          />
          <i className={s.lamp} />
          <div className={s.smoke}>
            {[0, 1, 2, 3, 4].map((i) => (
              <i key={i} style={{ animationDelay: -1.9 * i + 's' }} />
            ))}
          </div>
        </div>
        <div className={s.veil} />
        <Snowfall paused={paused} parent={base} />
        <div className={s.grain} aria-hidden="true" />
        <header className={s.header}>
          <Logo onHome={() => window.scrollTo({ top: 0 })} />
          <nav aria-label="화면과 계정">
            <MusicBox />
            <button
              aria-label={paused ? '움직임 재생' : '움직임 멈추기'}
              title={paused ? '움직임 재생' : '움직임 멈추기'}
              onClick={() => toggle(paused)}
            >
              {paused ? <Play /> : <Pause />}
            </button>
            <ThemeButton />
            {signedIn ? (
              <AppLink className={s.member} href="/account" go={() => open('key')}>
                <CircleUserRound />내 계정
              </AppLink>
            ) : (
              <GoogleLogin onClick={() => enter('review')} busy={overlay} />
            )}
          </nav>
        </header>
        <motion.div
          className={s.title}
          initial={false}
          animate={choice && !paused ? { opacity: 0, y: -12 } : { opacity: 1, y: 0 }}
        >
          <h1>
            <Star />
            <span>
              Adieu <em>2026</em>
            </span>
            <Star />
          </h1>
          <p>한 해의 끝에서, 마음을 부칩니다</p>
        </motion.div>
        <nav aria-label="나의 2026" className={s.ticket}>
          {stops.map(({ panel, object, name }) => (
            <AppLink
              href={pages[panel].path}
              key={panel}
              go={() => visit(panel)}
              aria-label={name}
              title={unlock ? '패스키로 ' + name + ' 열기' : name}
              data-chosen={choice === panel}
              className={s.stop}
            >
              <motion.span
                className={s.icon}
                whileTap={paused ? undefined : { scale: 0.86 }}
                transition={{ type: 'spring', stiffness: 280, damping: 14 }}
              >
                <Keepsake kind={object} />
              </motion.span>
              <span>{panel === 'review' && hasDraft ? '회고 이어쓰기' : name}</span>
            </AppLink>
          ))}
        </nav>
      </section>
      <footer className={s.foot}>
        <small>© 2026 Adieu</small>
        <SiteLinks variant="footer" />
      </footer>
    </>
  )
}
