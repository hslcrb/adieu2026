'use client'

import { AppLink } from './ui/AppLink'
import { SiteLinks } from './ui/SiteLinks'
import { useEffect, useRef } from 'react'
import { ArrowUp, KeyRound } from 'lucide-react'
import { createMist } from './landscapes/mist'
import { sandArt } from './landscapes/meeting'
import styles from './Footer.module.css'

function ease(value: number) {
  const f = Math.max(0, Math.min(1, value))
  return f * f * (3 - 2 * f)
}

// A translucent, turbulent brush stamped along the moving edge of each line.
// The text stays in the DOM and is always available to assistive technology.
function plume() {
  const field = new Float32Array(128 * 128)
  let seed = 1208
  for (let i = 0; i < field.length; i++)
    field[i] = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const sample = (x: number, y: number) => field[(x & 127) + (y & 127) * 128]
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = ease(x - i),
      b = ease(y - j)
    return (
      ((1 - a) * sample(i, j) + a * sample(i + 1, j)) * (1 - b) +
      ((1 - a) * sample(i, j + 1) + a * sample(i + 1, j + 1)) * b
    )
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 160
  const c = canvas.getContext('2d')!
  const image = c.createImageData(160, 160)
  for (let y = 0; y < 160; y++) {
    for (let x = 0; x < 160; x++) {
      const i = (y * 160 + x) * 4
      const r2 = ((x - 80) ** 2 + (y - 80) ** 2) / 6400
      if (r2 > 1) continue
      const u = (x + noise(x * 0.024, y * 0.023) * 52) * 0.037
      const v = (y + noise(y * 0.027, x * 0.017) * 58) * 0.037
      const n =
        0.49 * noise(u, v) +
        0.28 * noise(u * 2, v * 2) +
        0.17 * noise(u * 4.5, v * 4.5) +
        0.06 * noise(u * 11, v * 11)
      image.data[i] = 255
      image.data[i + 1] = 210 + 38 * n
      image.data[i + 2] = 219 + 36 * n
      image.data[i + 3] = 255 * ease(1 - r2) * ease((n - 0.21) * 1.43)
    }
  }
  c.putImageData(image, 0, 0)
  return canvas
}

function reveal(quote: HTMLElement, canvas: HTMLCanvasElement) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const lines = Array.from(quote.querySelectorAll('span'))
  const credit = quote.querySelector('cite')!
  const c = canvas.getContext('2d')!
  const stage = canvas.parentElement!
  let brush: HTMLCanvasElement | undefined
  let mist: ReturnType<typeof createMist> | undefined
  let active = false,
    raf = 0,
    started = 0
  let pointerX = -999,
    pointerY = -999,
    wind = 0
  let baselines: number[] = []
  let widths: number[] = []
  let width = 0,
    height = 0,
    lineHeight = 0

  function measure() {
    width = stage.clientWidth
    height = stage.clientHeight
    const ratio = Math.min(1, 1024 / width)
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    lineHeight = lines[0].offsetHeight
    const top = quote.getBoundingClientRect().top - stage.getBoundingClientRect().top
    baselines = lines.map((line) => top + line.offsetTop + lineHeight)
    widths = lines.map((line) => line.offsetWidth)
  }
  function finish() {
    cancelAnimationFrame(raf)
    raf = started = 0
    for (const line of lines) line.style.removeProperty('--cleared')
    credit.style.removeProperty('opacity')
    c.clearRect(0, 0, width, height)
  }
  function paint(now: number) {
    if (!started) started = now
    const t = (now - started) / 1000
    if (t > 4 || motion.matches) return finish()
    const plumeFrame = mist?.frame(t) ?? (brush ??= plume())
    c.clearRect(0, 0, width, height)
    wind *= 0.944
    lines.forEach((line, i) => {
      const local = t - i * 0.62
      const p = ease(local / 1.36)
      line.style.setProperty('--cleared', p.toFixed(3))
      if (local < -0.16 || local > 2.72) return
      const fade = ease((local + 0.16) * 4) * (1 - ease((local - 0.46) / 2.16))
      for (let j = 0; j < 17; j++) {
        const phase = i * 21 + j * 31.19
        const f = j / 16
        const age = Math.max(0, local - 0.24 * Math.sin(phase))
        const swell = 0.83 + 0.28 * Math.cos(phase) + age * 0.4
        const x =
          width * 0.5 + (f - 0.5) * widths[i] + Math.sin(phase + age) * lineHeight * (0.17 + age * 0.57)
        const y =
          baselines[i] -
          lineHeight * (p + age * (0.63 + 0.34 * Math.sin(phase * 0.61)) + 0.17 * Math.cos(phase))
        const r = Math.hypot(x - pointerX, y - pointerY)
        const gust = wind * Math.exp(-r / (lineHeight * 2.3))
        c.save()
        c.translate(x + Math.sign(x - pointerX) * gust * lineHeight, y - gust * lineHeight * 1.7)
        c.rotate(0.36 * Math.sin(phase + age * 1.36))
        c.scale(swell * lineHeight, swell * lineHeight * (0.6 + age * 0.08))
        c.globalAlpha = 0.31 * fade * (1 - 0.8 * gust)
        c.drawImage(plumeFrame, -1.37, -1, 2.74, 2)
        c.restore()
      }
    })
    credit.style.opacity = ease((t - 2.15) * 1.28).toString()
    raf = requestAnimationFrame(paint)
  }
  function clear(event: PointerEvent) {
    if (!raf) return
    const bounds = stage.getBoundingClientRect()
    pointerX = event.clientX - bounds.left
    pointerY = event.clientY - bounds.top
    wind = 1
  }
  function preference() {
    if (motion.matches) finish()
  }
  const io = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) {
        active = false
        finish()
      } else if (!active && entry.intersectionRatio >= 0.14) {
        active = true
        if (motion.matches) return
        measure()
        if (mist === undefined) mist = createMist()
        raf = requestAnimationFrame(paint)
      }
    },
    { threshold: [0, 0.14] },
  )
  const size = new ResizeObserver(measure)
  size.observe(quote)
  size.observe(stage)
  stage.addEventListener('pointermove', clear)
  stage.addEventListener('pointerdown', clear)
  motion.addEventListener('change', preference)
  io.observe(stage)
  return () => {
    finish()
    mist?.dispose()
    io.disconnect()
    size.disconnect()
    motion.removeEventListener('change', preference)
    stage.removeEventListener('pointermove', clear)
    stage.removeEventListener('pointerdown', clear)
  }
}

export default function Footer({ onOpen }: { onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const mist = useRef<HTMLCanvasElement>(null)
  const words = useRef<HTMLQuoteElement>(null)
  useEffect(() => sandArt(canvas.current!), [])
  useEffect(() => reveal(words.current!, mist.current!), [])

  return (
    <footer className={styles.footer}>
      <div className={styles.stage}>
        <canvas ref={canvas} aria-hidden="true" className={styles.dots} />
        <blockquote ref={words} className={styles.quote}>
          <p>
            <span>사랑은 사라지지 않는다!</span>
            <span>그것은 다른 형태로 우리 안에 남아</span>
            <span>언어가 되어 다시 살아난다.</span>
          </p>
          <cite>《앤 카슨 2026 노벨문학상》</cite>
        </blockquote>
        <canvas ref={mist} aria-hidden="true" className={styles.mist} />
      </div>
      <div className={styles.bar}>
        <span className={styles.signature}>
          Adieu <i>2026</i>
        </span>
        <AppLink href="/account" className={styles.account} go={onOpen}>
          <KeyRound aria-hidden size={15} />내 계정
        </AppLink>
        <SiteLinks variant="footer" />
        <a className={styles.toTop} href="#top" aria-label="맨 위로">
          <span>맨 위로</span>
          <ArrowUp aria-hidden size={17} />
        </a>
      </div>
    </footer>
  )
}
