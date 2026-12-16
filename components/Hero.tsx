'use client'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Mail,
  CalendarDays,
  House,
  AudioLines,
  VolumeX,
  Images,
  Waves,
  Sun,
  MoonStar,
} from 'lucide-react'
import dynamic from 'next/dynamic'
import { ThemeButton } from './Atmosphere'
import { CircleUserRound } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { AppLink } from './ui/AppLink'
import { navigate, usePageQuery } from '../lib/use-page-query'
import { pages } from '../lib/routes'
import { IconButton } from './ui/Button'
import styles from './Hero.module.css'

import { GoogleLogin } from './member/AccountElements'
import type { Panel } from '../lib/routes'
export type { Panel } from '../lib/routes'
const Landscapes = dynamic(() => import('./Landscapes'), { ssr: false })
const names = ['추억의 조각들', '한여름의 별밤', '봄의 햇살', '푸른 물결']
const sceneIcons = [Images, MoonStar, Sun, Waves]
// x, y, width, angle, photo, mobile x, mobile y, mobile width
const frames = [
  [8, 32, 10, -9, 3, 3, 26, 20],
  [24, 20, 13, 7, 1, 28, 17, 25],
  [43, 0, 10, -8, 14, 52, 22, 16],
  [68, 16, 10, -8, 4, 78, 19, 21],
  [86, 31, 14, 8, 0, 101, 30, 19],
  [101, 50, 9, 6, 9],
  [75, 54, 9, -6, 2, 99, 65, 19],
  [87, 75, 12, 8, 8, 77, 80, 26],
  [66, 89, 11, -7, 5, 50, 86, 18],
  [53, 107, 13, 5, 10],
  [33, 89, 12, 7, 6, 22, 79, 23],
  [13, 77, 10, -9, 11, 0, 65, 18],
  [21, 53, 14, -6, 7],
  [-2, 55, 9, 10, 12],
  [55, 12, 5, 9, 13],
  [99, 18, 6, -8, 15],
]
const style = (values: Record<string, string | number>) => values as CSSProperties
export const photoStyle = (index: number) =>
  style({ '--x': ((index % 4) * 100) / 3 + '%', '--y': (Math.floor(index / 4) * 100) / 3 + '%' })

function Glint() {
  return (
    <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 40 40" fill="currentColor">
      <path d="M20 0C24 15 25 16 40 20C25 24 24 25 20 40C16 25 15 24 0 20C15 16 16 15 20 0" />
    </svg>
  )
}
export function Logo({ onHome }: { onHome?: () => void } = {}) {
  return (
    <AppLink className={styles.logo} href="/" aria-label="아듀 2026 처음으로" go={onHome}>
      <span>Adieu</span> 2026
      <sup>
        <Glint />
      </sup>
    </AppLink>
  )
}

function MemoryField({ paused }: { paused: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const elm = box.current!
    elm.querySelectorAll('video').forEach((v) => {
      if (paused) v.pause()
      else void v.play().catch(() => {})
    })
    if (paused) return
    const move = (e: PointerEvent) => {
      elm.style.setProperty('--px', String(e.clientX / innerWidth - 0.5))
      elm.style.setProperty('--py', String(e.clientY / innerHeight - 0.5))
    }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [paused])
  return (
    <div ref={box} className={styles.field} aria-hidden>
      {Array.from({ length: 108 }, (_, i) => (
        <i
          key={i}
          className={styles.speck}
          style={style({
            left: ((i * 137.6) % 100) + '%',
            top: ((i * i * 3.89 + 5.3) % 100) + '%',
            animationDelay: -(i % 8) * 0.6 + 's',
            fontSize: 10 + (i % 10),
          })}
        >
          {i % 10 === 0 ? <Glint /> : ''}
        </i>
      ))}
      {frames.map(([x, y, w, a, p, mx, my, mw], i) => (
        <div
          key={p}
          className={styles.float}
          data-small={mx !== undefined}
          style={style({
            '--x1': x + '%',
            '--y1': y + '%',
            '--width': w + 'vw',
            '--a': a + 'deg',
            '--layer': String(w * 3),
            '--mx': mx + '%',
            '--my': my + '%',
            '--mw': mw + 'vw',
            '--d': (i % 6) * 0.072 + 's',
            '--shift': -i * 0.7 + 's',
          })}
        >
          <div className={styles.frame}>
            <div className="film" style={photoStyle(p)}>
              {(p === 6 || p === 4) && (
                <video
                  muted
                  loop
                  playsInline
                  autoPlay={!paused}
                  preload="metadata"
                  src={p === 6 ? '/fireworks.mp4' : '/sparks.mp4'}
                />
              )}
            </div>
          </div>
        </div>
      ))}
      {Array.from({ length: 26 }, (_, i) => (
        <b
          key={i}
          className={styles.fly}
          style={style({ '--angle': i * 137.5 + 'deg', '--delay': i * 0.035 + 's' })}
        >
          <span className="film" style={photoStyle(i % 16)} />
        </b>
      ))}
    </div>
  )
}

function Portal({ kind }: { kind: number }) {
  return (
    <div className={styles.portalVisual} data-kind={kind} aria-hidden>
      {kind === 0 &&
        Array.from({ length: 22 }, (_, i) => (
          <span
            key={i}
            style={style({
              left: ((i * 37.2) % 100) + '%',
              top: ((i * 59.1) % 100) + '%',
              fontSize: 3 + (i % 6) + 'vmin',
              animationDelay: -i * 0.45 + 's',
              rotate: ((i * 123) % 70) - 30 + 'deg',
            })}
          >
            <svg width="1em" height="1em" viewBox="0 0 64 64" fill="currentColor">
              <path d="M32 57Q4 39 4 21C4 5 24 4 32 17C40 4 60 5 60 21Q60 39 32 57" />
            </svg>
          </span>
        ))}
      {kind === 1 &&
        Array.from({ length: 130 }, (_, i) => (
          <i
            key={i}
            style={style({
              '--r': i * 137.51 + 'deg',
              '--h': String([12, 32, 45, 153, 191, 202, 214][i % 7]),
              animationDelay: -i * 0.034 + 's',
            })}
          />
        ))}
    </div>
  )
}

function Music() {
  const [active, set] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  useEffect(
    () => () => {
      void audio.current?.close()
    },
    [],
  )
  useEffect(() => {
    if (!active) return
    const ctx = audio.current!
    const seq = [
      62, 69, 73, 76, 78, 73, 69, 66, 59, 66, 69, 73, 76, 74, 69, 66, 55, 62, 66, 69, 73, 69, 66, 62, 57, 64,
      69, 71, 76, 73, 69, 64,
    ]
    let step = 0
    const note = () => {
      const time = ctx.currentTime
      const freq = 440 * Math.pow(2, (seq[step++ % seq.length] - 69) / 12)
      for (const r of [1, 2.003, 0.5]) {
        const gain = ctx.createGain(),
          osc = ctx.createOscillator()
        osc.frequency.value = freq * r
        gain.gain.setValueAtTime(0, time)
        gain.gain.linearRampToValueAtTime(r === 1 ? 0.043 : 0.011, time + 0.045)
        gain.gain.exponentialRampToValueAtTime(0.00001, time + 3.5)
        osc.connect(gain).connect(ctx.destination)
        osc.start(time)
        osc.stop(time + 3.6)
      }
    }
    note()
    const interval = setInterval(note, 550)
    return () => clearInterval(interval)
  }, [active])
  return (
    <button
      aria-label={active ? '음악 끄기' : '음악 켜기'}
      title={active ? '음악 끄기' : '음악 켜기'}
      onClick={() => {
        if (!active) {
          audio.current ??= new AudioContext()
          void audio.current.resume()
        } else void audio.current?.suspend()
        set(!active)
      }}
    >
      {active ? <AudioLines size={20} /> : <VolumeX size={20} />}
    </button>
  )
}

const sections = [
  { panel: 'calendar', icon: CalendarDays, title: '캘린더' },
  { panel: 'inbox', icon: Mail, title: '편지함' },
  { panel: 'home', icon: House, title: '미니홈피' },
] as const
type Navigation = { open: (panel: Panel) => void; signedIn: boolean; enter: () => void; overlay: boolean }
function MainNav({ open, signedIn, enter, overlay }: Navigation) {
  const link = (p: Panel) => ({ href: pages[p].path, go: () => open(p) })
  return (
    <header className={styles.header}>
      <Logo
        onHome={() => {
          navigate('/')
          window.scrollTo({ top: 0 })
        }}
      />
      <nav aria-label="나의 2026">
        {sections.map(({ panel, title, icon: Icon }) => (
          <AppLink
            key={panel}
            className={panel === 'home' ? styles.home : undefined}
            {...link(panel)}
            aria-label={title}
          >
            <Icon />
            <span>{title}</span>
          </AppLink>
        ))}
        <ThemeButton />
        {signedIn ? (
          <AppLink className={styles.member} {...link('key')} aria-label="내 계정">
            <CircleUserRound />
            <span>내 계정</span>
          </AppLink>
        ) : (
          <GoogleLogin className={styles.member} onClick={enter} busy={overlay} />
        )}
      </nav>
    </header>
  )
}
function BackgroundPicker({ scene, select }: { scene: number; select: (n: number) => void }) {
  const Scene = sceneIcons[scene]
  const reduce = useReducedMotion()
  return (
    <div className={styles.scene}>
      <IconButton label="이전 배경" onClick={() => select((scene + names.length - 1) % names.length)}>
        <ChevronLeft size={17} />
      </IconButton>
      <motion.span
        key={scene}
        initial={reduce ? false : { x: 7 }}
        animate={{ x: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 21 }}
        aria-live="polite"
      >
        <Scene size={16} />
        {names[scene]}
      </motion.span>
      <IconButton label="다음 배경" onClick={() => select((scene + 1) % names.length)}>
        <ChevronRight size={17} />
      </IconButton>
    </div>
  )
}
const scenes = ['memories', 'night', 'spring', 'sea']
export default function Hero({
  enter: onEnter,
  open,
  hasDraft,
  overlay,
  signedIn,
  unlock = false,
}: Navigation & { hasDraft: boolean; unlock?: boolean }) {
  const [params, query] = usePageQuery()
  const picked = scenes.indexOf(params.get('scene') ?? '')
  const [cycle, setCycle] = useState(0)
  const scene = picked >= 0 ? picked : cycle
  const reduce = useReducedMotion()
  const [pause, toggle] = useState(false)
  const [peek, show] = useState(false)
  const [launch, begin] = useState(false)
  const [kind, change] = useState(0)
  const [visible, watch] = useState(true)
  const [loaded, prepare] = useState(false)
  const outer = useRef<HTMLElement>(null)
  const count = useRef(0)
  const locked = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const paused = pause || !visible || overlay
  useEffect(() => {
    toggle(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    const observer = new IntersectionObserver(([entry]) => watch(entry.isIntersecting))
    observer.observe(outer.current!)
    const load = setTimeout(() => prepare(true), 3500)
    return () => {
      observer.disconnect()
      clearTimeout(load)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    if (paused || peek || launch || picked >= 0) return
    const id = setTimeout(() => setCycle((s) => (s + 1) % 4), scene === 0 ? 17000 : 10000)
    return () => clearTimeout(id)
  }, [scene, paused, peek, launch, picked])
  const enter = () => {
    if (locked.current || peek) return
    change(count.current++ % 3)
    show(true)
  }
  const start = () => {
    if (locked.current) return
    locked.current = true
    begin(true)
    timer.current = setTimeout(
      () => {
        onEnter()
        begin(false)
        show(false)
        locked.current = false
      },
      pause || reduce ? 0 : 390,
    )
  }
  return (
    <section
      ref={outer}
      className={styles.hero}
      data-field={!scene}
      data-pause={paused}
      data-launch={launch}
      data-peek={peek || launch}
    >
      <div className={styles.land} data-on={scene > 0}>
        {(scene > 0 || loaded) && (
          <Landscapes scene={Math.max(0, scene - 1) as 0 | 1 | 2} paused={paused || !scene} />
        )}
      </div>
      <div className={styles.memories} data-on={!scene}>
        <MemoryField paused={paused || !!scene} />
      </div>
      <div className={styles.portal}>{(peek || launch) && <Portal kind={kind} />}</div>
      <MainNav open={open} signedIn={signedIn} enter={onEnter} overlay={overlay} />
      <div className={styles.copy}>
        <h1>
          2026년, 나에겐
          <br />
          <span className={styles.answer}>
            <span className={styles.star}>
              <Glint />
              <small>
                <Glint />
              </small>
            </span>
            <span className={styles.word}>{peek || launch ? ['사랑', '빛', '꿈'][kind] : ''}이었다</span>
          </span>
        </h1>
        <p>
          <span>당신에게 올해는 </span>
          <span>어떤 의미였나요?</span>
        </p>
        <motion.button
          className={styles.start}
          disabled={overlay}
          aria-busy={overlay}
          whileHover={reduce ? undefined : { scale: 1.055 }}
          whileTap={reduce ? undefined : { scale: 0.935 }}
          transition={{ type: 'spring', stiffness: 480, damping: 20 }}
          onPointerEnter={enter}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) enter()
          }}
          onBlur={() => show(false)}
          onPointerLeave={() => show(false)}
          onPointerDown={enter}
          onClick={start}
        >
          {overlay
            ? 'Google로 이동 중'
            : unlock
              ? '패스키로 내 기록 열기'
              : hasDraft
                ? '나의 2026 이어 쓰기'
                : '나의 2026 돌아보기'}
          <ArrowRight size={21} strokeWidth={2.3} />
        </motion.button>
      </div>
      <div className={styles.bottom}>
        <BackgroundPicker scene={scene} select={(i) => query({ scene: scenes[i] }, { anchor: 'top' })} />
        <a href={(params.size ? '?' + params : '') + '#countdown'} aria-label="기념일 카운트다운으로">
          <ArrowDown size={21} />
        </a>
        <div className={styles.controls}>
          <button
            aria-label={pause ? '애니메이션 재생' : '애니메이션 일시정지'}
            title={pause ? '재생' : '일시정지'}
            onClick={() => toggle(!pause)}
          >
            {pause ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
          </button>
          <Music />
        </div>
      </div>
    </section>
  )
}
