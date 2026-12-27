'use client'
import PublicIntro from './PublicIntro'
import { useRef, useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { ArrowDown, ArrowRight, Pause, Play, AudioLines, VolumeX } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { AppLink } from './ui/AppLink'
import { GoogleLogin } from './member/AccountElements'
import { ThemeButton } from './Atmosphere'
import { Keepsake } from './Keepsake'
import { SiteLinks } from './ui/SiteLinks'
import { pages, type Panel } from '../lib/routes'
import { Snowfall } from './Snowfall'
import { leanGraphics } from '../lib/visible-frames'
import MemoryField from './MemoryField'
import { navigate } from '../lib/use-page-query'
import type { StationTarget } from './PostOfficeScene'
import { Lettering } from './Lettering'
import s from './Hero.module.css'

const PostOfficeScene = dynamic(() => import('./PostOfficeScene'), {
  ssr: false,
  loading: () => <div className={s.stationPrint} aria-hidden="true" />,
})

export type { Panel } from '../lib/routes'
export { photoStyle } from './MemoryField'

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
  { panel: 'rolling', object: 'house', name: '롤링페이퍼' },
  { panel: 'inbox', object: 'mail', name: '편지와 썰매' },
  { panel: 'review', object: 'book', name: '2026 회고' },
  { panel: 'postcards', object: 'book', name: '엽서 달력' },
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
  onLogin: () => void
  overlay: boolean
  message: string
}

export default function Hero({ open, onLogin, overlay, message }: EntryProps) {
  const reduce = useReducedMotion()
  const [choice, pick] = useState<Panel | null>(null)
  const [hoveredStop, setHoveredStop] = useState<StationTarget | null>(null)
  const [motionOn, toggle] = useState<boolean | null>(null)
  const [approaching, prepare] = useState(false)
  const [atOffice, select] = useState(false)
  const paused = !(motionOn ?? !reduce) || overlay
  const journey = useRef<HTMLDivElement>(null)
  const base = useRef<HTMLElement>(null)
  const greeting = useRef<HTMLHeadingElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const focusing = useRef(false)
  useEffect(() => {
    const root = journey.current!
    const marker = anchor.current!
    const restore = () => {
      if (location.hash === '#post-office') marker.scrollIntoView({ behavior: 'instant' })
    }
    const frame = requestAnimationFrame(restore)
    window.addEventListener('hashchange', restore)
    // Also covers reduced motion, small landscape windows and slow networks.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!root.hasAttribute('data-enhanced')) select(entry.intersectionRatio >= 0.5)
      },
      { threshold: 0.5 },
    )
    observer.observe(marker)
    // On slower phones, keep the printed village during the first swipe.
    // Parsing Three.js while the photos move can stall the entire transition.
    const lean = leanGraphics()
    const threshold = lean ? 0.5 : 0.01
    let pending: number | undefined
    const stopWaiting = () => {
      window.clearTimeout(pending)
      window.removeEventListener('scroll', schedule)
    }
    const load = () => {
      stopWaiting()
      preload.disconnect()
      prepare(true)
    }
    const schedule = () => {
      window.clearTimeout(pending)
      pending = window.setTimeout(load, 180)
    }
    const preload = new IntersectionObserver(entries => {
      stopWaiting()
      if (entries[entries.length - 1].intersectionRatio < threshold) return
      if (!lean) return load()
      window.addEventListener('scroll', schedule, { passive: true })
      schedule()
    }, { threshold })
    preload.observe(marker)
    return () => {
      stopWaiting()
      cancelAnimationFrame(frame)
      window.removeEventListener('hashchange', restore)
      observer.disconnect()
      preload.disconnect()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    if (paused || reduce) return
    let unmount: (() => void) | undefined
    let active = true
    import('./scroll-story')
      .then(({ startStory }) => {
        if (active) unmount = startStory(journey.current!, select)
      })
      .catch(() => {
        /* The two sections remain available without the animation chunk. */
      })
    return () => {
      active = false
      unmount?.()
    }
  }, [paused, reduce])
  useEffect(() => {
    if (atOffice && focusing.current) {
      greeting.current?.focus({ preventScroll: true })
      focusing.current = false
    }
  }, [atOffice])
  function jump(office: boolean) {
    focusing.current = office
    navigate(office ? '/#post-office' : '/')
    const target = office ? anchor : journey
    target.current?.scrollIntoView({ behavior: paused ? 'instant' : 'smooth' })
  }
  function toggleScene() {
    const target = atOffice ? anchor : journey
    toggle(paused)
    // A sticky toolbar can receive focus halfway through the transition.
    // Keep the selected scene fully in view when swapping layouts.
    requestAnimationFrame(() => target.current?.scrollIntoView({ behavior: 'instant' }))
  }
  function visit(panel: Panel) {
    if (timer.current || overlay) return
    pick(panel)
    timer.current = setTimeout(
      () => {
        timer.current = null
        open(panel)
      },
      paused ? 0 : 280,
    )
  }
  return (
    <>
      <main className={s.journey} ref={journey} data-station={atOffice} data-paused={paused}>
        <div className={s.toolbar}>
          <header className={s.header}>
            <Logo onHome={() => jump(false)} />
            <nav aria-label="화면과 계정">
              <MusicBox />
              <button
                aria-label={paused ? '움직임 재생' : '움직임 멈추기'}
                title={paused ? '움직임 재생' : '움직임 멈추기'}
                onClick={toggleScene}
              >
                {paused ? <Play /> : <Pause />}
              </button>
              <ThemeButton />
              <GoogleLogin onClick={onLogin} busy={overlay} />
            </nav>
          </header>
        </div>
        <div className={s.stage} data-stage="">
          <section className={s.past} data-memories="" aria-label="올해의 추억">
            <MemoryField paused={paused || atOffice} />
            <div className={s.invitation} data-invitation="">
              <h1 tabIndex={-1} aria-label="Adieu 2026">
                <Lettering />
              </h1>
              <p>올해의 하루로 돌아간다면, 언제일까요?</p>
              <AppLink className={s.start} href="/review" go={() => open('review')}>
                2026년 돌아보기 <ArrowRight size={18} />
              </AppLink>
              {message && <div className={s.message} role="alert">{message}</div>}
            </div>
            <AppLink className={s.down} data-down="" href="/#post-office" go={() => jump(true)}>
              겨울 우체국 둘러보기 <ArrowDown size={17} />
            </AppLink>
          </section>
          <section
            className={s.hero}
            ref={base}
            data-office=""
            aria-label="겨울 우체국"
            data-paused={paused || !atOffice}
            data-visit={choice ?? ''}
          >
            <div className={s.sky} aria-hidden="true">
              <div className={s.moon} />
              <div data-fells="" className={s.far} />
            </div>
            <div data-village="" className={s.village}>
              {!approaching || (reduce && motionOn !== true) ? (
                <div className={s.stationPrint} aria-hidden="true" />
              ) : (
                <PostOfficeScene
                  paused={paused}
                  active={atOffice}
                  choice={choice}
                  highlighted={hoveredStop}
                  onSelect={(panel) => visit(panel === 'home' ? 'rolling' : panel)}
                />
              )}
            </div>
            <div className={s.veil} aria-hidden="true" />
            {!paused && atOffice && <Snowfall paused={false} parent={base} />}
            <div className={s.grain} aria-hidden="true" />
            <motion.div
              data-greeting=""
              className={s.title}
              initial={false}
              animate={choice && !paused ? { opacity: 0, y: -12 } : { opacity: 1, y: 0 }}
            >
              <h2 ref={greeting} tabIndex={-1}>
                <Star />
                <span>
                  Adieu <em>2026</em>
                </span>
                <Star />
              </h2>
              <p>오늘은 누구에게 편지를 쓸까요?</p>
            </motion.div>
            <nav data-stops="" aria-label="나의 2026" className={s.ticket}>
              {stops.map(({ panel, object, name }) => (
                <AppLink
                  href={pages[panel].path}
                  key={panel}
                  go={() => visit(panel)}
                  aria-label={name}
                  title={name}
                  data-chosen={choice === panel}
                  className={s.stop}
                  onMouseEnter={() =>
                    setHoveredStop(panel === 'inbox' ? 'inbox' : panel === 'rolling' ? 'home' : 'review')
                  }
                  onMouseLeave={() => setHoveredStop(null)}
                  onFocus={() =>
                    setHoveredStop(panel === 'inbox' ? 'inbox' : panel === 'rolling' ? 'home' : 'review')
                  }
                  onBlur={() => setHoveredStop(null)}
                >
                  <motion.span
                    className={s.icon}
                    whileTap={paused ? undefined : { scale: 0.86 }}
                    transition={{ type: 'spring', stiffness: 280, damping: 14 }}
                  >
                    <Keepsake kind={object} />
                  </motion.span>
                  <span>{name}</span>
                </AppLink>
              ))}
            </nav>
          </section>
        </div>
        <div ref={anchor} id="post-office" className={s.anchor} aria-hidden="true" />
      </main>
      <PublicIntro />
      <footer className={s.foot}>
        <small>© 2026 Adieu</small>
        <SiteLinks variant="footer" />
      </footer>
    </>
  )
}
