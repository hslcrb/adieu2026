'use client'

import { useEffect, useRef } from 'react'
import { ArrowUp, KeyRound } from 'lucide-react'
import styles from './Footer.module.css'

const turn = 2 * Math.PI
function ease(value: number) {
  const f = Math.max(0, Math.min(1, value))
  return f * f * (3 - 2 * f)
}

// Profiles are local to this canvas. Both look towards their outstretched hand.
function puppet() {
  const boy = new Path2D(`
    M -9 44 Q -17 40 -21 30 L -25 33 L -22 23 L -27 22 L -20 15
    L -22 8 L -13 10 Q -6 -1 9 4 L 16 0 L 17 7 L 25 8 L 21 15
    L 18 18 L 23 28 L 19 29 Q 19 42 8 40 L 8 48
    Q 18 52 17 68 L 16 97 L 21 112 L -25 112 L -19 90
    Q -23 52 -9 48 Z`)
  const girl = new Path2D(`
    M -9 44 Q -20 37 -18 21 Q -18 4 -2 3 Q 20 1 21 18 L 17 17
    L 18 23 L 22 26 L 18 28 Q 18 41 8 39 L 7 47
    Q 19 51 16 75 L 13 86 Q 25 116 29 132 Q -9 145 -43 127
    Q -24 106 -17 85 Q -25 55 -8 47 Z`)
  const hair = new Path2D('M0 0 Q -13 -13 -21 4 C -28 18 -24 34 -47 45 Q -14 53 -11 22 Q -10 12 0 9 Z')
  const leg = new Path2D('M-11 0 L11 0 L9 37 L7 78 Q20 79 20 87 L-8 87 L-8 39 Z')
  const heart = new Path2D('M0 22 C-45 -9 -15 -34 0 -13 C15 -34 45 -9 0 22 Z')
  return { boy, girl, hair, leg, heart }
}

type Drawing = CanvasRenderingContext2D
type Puppet = ReturnType<typeof puppet>

function figure(
  c: Drawing, parts: Puppet, girl: boolean, x: number, ground: number, scale: number,
  step: number, reach: number, t: number,
) {
  c.save()
  c.translate(x, ground)
  c.scale(girl ? -scale : scale, scale)
  c.translate(0, -200 + (girl ? 9 : 0) + Math.abs(step) * 3)
  if (girl) c.scale(1, .955)
  for (const side of [-1, 1]) {
    c.save()
    c.translate(side * 7, 111)
    c.rotate(side * (step * .44 - .052))
    c.scale(girl ? .73 : 1, 1)
    c.fill(parts.leg)
    c.restore()
  }
  if (girl) {
    c.save()
    c.translate(-14, 17)
    c.rotate(.09 * Math.sin(t * 3.5))
    c.fill(parts.hair)
    c.restore()
  }
  c.fill(girl ? parts.girl : parts.boy)
  c.lineCap = 'round'
  c.lineWidth = 13
  c.beginPath()
  c.moveTo(-12, 57)
  c.quadraticCurveTo(-16, 79, -25 + step * 19, 104)
  c.moveTo(9, 57)
  const handX = 21 + 32 * reach - step * 14
  const handY = 105 - 23 * reach - (girl ? 5 : 0)
  c.quadraticCurveTo(19, 82, handX, handY)
  c.stroke()
  c.restore()
}

// Read a silhouette at one pixel per grid point. The points themselves stay put.
// Charge lingers after the silhouette moves, like a trail of luminous sand.
function drawMask(c: Drawing, parts: Puppet, time: number, still: boolean) {
  const { width: w, height: h } = c.canvas
  c.clearRect(0, 0, w, h)
  const p = still ? .79 : (time % 17) / 17
  const approach = ease((p - .05) / .49)
  const shown = ease(p * 14) * ease((1 - p) * 11)
  const reach = ease((p - .384) / .15)
  const unit = Math.min(h * .355, w * .47) / 200
  const ground = h * .965
  const distance = w * .33 * (1 - approach) + unit * 55 * approach
  const stride = Math.sin(time * 6) * (1 - reach) * ease(p * 15)
  c.globalAlpha = shown
  figure(c, parts, false, w * .5 - distance, ground, unit, stride, reach, time)
  figure(c, parts, true, w * .5 + distance, ground, unit, -stride, reach, time)

  const bloom = ease((p - .51) / .095)
  if (bloom > 0) {
    c.save()
    c.translate(w / 2, ground - unit * (119 + bloom * 43))
    const size = unit * bloom * (1.17 + .103 * Math.sin(time * 4.7))
    c.scale(size, size)
    c.fill(parts.heart)
    c.restore()
  }
  // Stray lights rise from the two sides and drift around the words.
  for (let i = 0; i < 16; i++) {
    const f = (i * .378 + time * .038) % 1
    const edge = .085 + .168 * Math.sin(i * 72.1) ** 2
    const x = w * ((i % 2 ? edge : 1 - edge) + Math.sin(i + time * .61) * .031)
    c.save()
    c.globalAlpha = (.23 + .14 * Math.cos(i * 5.88)) * Math.sin(f * Math.PI)
    c.translate(x, h * (.97 - f))
    const size = unit * (.14 + .35 * Math.sin(i * 36.7) ** 2)
    c.scale(size, size)
    c.rotate(.46 * Math.sin(i + time * .9))
    c.fill(parts.heart)
    c.restore()
  }
  c.globalAlpha = 1
  return c.getImageData(0, 0, w, h).data
}

function sandArt(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!
  const mask = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const parts = puppet()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let cells = new Float32Array(0)
  let palette: string[][] = []
  let raf = 0, last = 0, time = .95
  let visible = false, dirty = true
  let pointerX = -1, pointerY = -1
  let originX = 0, originY = 0, ripple = -3

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    const spacing = Math.max(4.1, Math.min(w / 148, 7.1), w / 286)
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3_400_000 / (w * h)))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    const cols = mask.canvas.width = Math.ceil(w / spacing)
    const rows = mask.canvas.height = Math.ceil(h / spacing)
    canvas.style.backgroundSize = `${w / cols}px ${h / rows}px`
    cells = new Float32Array(cols * rows)
    c.setTransform(canvas.width / cols, 0, 0, canvas.height / rows, 0, 0)
    palette = Array.from({ length: cols }, (_, i) =>
      Array.from({ length: 9 }, (_, k) => `hsl(${304 + 102 * i / cols} 92% ${44 + k * 4.5}%)`)
    )
    dirty = true
    schedule()
  }

  function schedule() {
    if (!visible || document.hidden) {
      cancelAnimationFrame(raf)
      last = raf = 0
    } else if (!raf && cells.length && (dirty || !reduce.matches)) raf = requestAnimationFrame(paint)
  }
  function paint(now: number) {
    raf = 0
    const dt = last ? (now - last) / 1000 : .05
    if (dt < .039 && !dirty) {
      schedule()
      return
    }
    last = now
    const still = reduce.matches
    if (!still) time += Math.min(.08, dt)
    const pixels = drawMask(mask, parts, time, still)
    const { width: w, height: h } = mask.canvas
    const radius = Math.min(w, h) * .164
    const wave = (time - ripple) * h * .62
    const pulse = !still && wave < h * 1.47
    c.clearRect(0, 0, w, h)
    for (let i = 0; i < cells.length; i++) {
      const x = i % w, y = (i / w) | 0
      let target = pixels[i * 4 + 3] / 255
      if (pointerX >= 0 && !still) {
        const d = ((x - pointerX) ** 2 + (y - pointerY) ** 2) / (radius * radius)
        if (d < 1) target = Math.max(target, (1 - d) ** 3)
      }
      if (pulse) {
        const distance = Math.hypot(x - originX, y - originY)
        target = Math.max(target, (1 - wave / (h * 1.47)) * (1 - Math.abs(distance - wave) / 4.1))
      }
      const charge = cells[i] += (target - cells[i]) * (still || dirty ? 1 : target > cells[i] ? .58 : .177)
      if (charge < .019) continue
      const glow = charge * (.82 + .18 * Math.sin(i * 4.3 + time * 3.45))
      c.fillStyle = palette[x][Math.round(glow * 8)]
      c.globalAlpha = glow * .94
      c.beginPath()
      c.arc(x + .5, y + .5, .143 + .267 * Math.sqrt(glow), 0, turn)
      c.fill()
    }
    dirty = false
    schedule()
  }
  function follow(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect()
    pointerX = (event.clientX - bounds.left) / bounds.width * mask.canvas.width
    pointerY = (event.clientY - bounds.top) / bounds.height * mask.canvas.height
  }
  function tap(event: PointerEvent) {
    follow(event)
    originX = pointerX
    originY = pointerY
    ripple = time
  }
  function leave() { pointerX = -1 }
  function preference() {
    dirty = true
    schedule()
  }

  const resize = new ResizeObserver(size)
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  })
  resize.observe(canvas)
  viewport.observe(canvas)
  canvas.addEventListener('pointermove', follow)
  canvas.addEventListener('pointerdown', tap)
  canvas.addEventListener('pointerleave', leave)
  reduce.addEventListener('change', preference)
  document.addEventListener('visibilitychange', schedule)
  return () => {
    cancelAnimationFrame(raf)
    resize.disconnect()
    viewport.disconnect()
    canvas.removeEventListener('pointermove', follow)
    canvas.removeEventListener('pointerdown', tap)
    canvas.removeEventListener('pointerleave', leave)
    reduce.removeEventListener('change', preference)
    document.removeEventListener('visibilitychange', schedule)
  }
}

export default function Footer({ onOpen }: { onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => sandArt(canvas.current!), [])

  return (
    <footer className={styles.footer}>
      <div className={styles.stage}>
        <canvas ref={canvas} aria-hidden="true" className={styles.dots} />
        <blockquote className={styles.quote}>
          <p>사랑은 사라지지 않는다!<br />그것은 다른 형태로 우리 안에 남아<br />언어가 되어 다시 살아난다.</p>
          <cite>《앤 카슨 2026 노벨문학상》</cite>
        </blockquote>
      </div>
      <div className={styles.bar}>
        <span className={styles.signature}>Adieu 2026</span>
        <button type="button" onClick={onOpen}><KeyRound aria-hidden size={15} />보관함과 개인정보</button>
        <a href="#top" aria-label="맨 위로"><span>맨 위로</span><ArrowUp aria-hidden size={17} /></a>
      </div>
    </footer>
  )
}
