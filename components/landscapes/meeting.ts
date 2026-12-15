type Pen = CanvasRenderingContext2D
const tau = 2 * Math.PI
const cycle = 9.4
const contact = 5
const stillTime = 7.22
const mix = (a: number, b: number, f: number) => a + (b - a) * f
function ramp(t: number, start: number, end: number) {
  const f = Math.min(1, Math.max(0, (t - start) / (end - start)))
  return f * f * (3 - 2 * f)
}

// A mask pixel represents one fixed dot. Its red channel indexes a small ink
// palette; the alpha channel controls the size and brightness of the dot.
const night = ['#391f20', '#ff5f5c', '#ff8774', '#ffa982', '#ffcc8c', '#ffe2b8', '#fff2d7', '#ffbe4b']
const day = ['#fff6dc', '#952921', '#cc3c2c', '#b74719', '#b65b0b', '#df6a1e', '#813516', '#dd8615']
const inks = night.map((_, i) => 'rgb(' + (i * 32) + ',0,0)')

function tone(c: Pen, color: number) {
  c.fillStyle = c.strokeStyle = inks[color]
}

function dot(c: Pen, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fill()
}

function stroke(c: Pen, x: number, y: number, x1: number, y1: number, width: number) {
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(x1, y1)
  c.stroke()
}

function shapes() {
  return {
    tuft: new Path2D('M-19 11 L-28 2 L-23 1 L-31 -11 L-23 -10 Q-20 -25 -1 -23 L9 -30 L10 -24 L22 -23 L19 -19 L27 -16 L18 -6 L12 -9 L5 -4 L5 -9 L-7 -1 L-12 -3 L-16 10Z'),
    fringe: new Path2D('M-23 12 Q-33 -20 -9 -25 Q16 -32 23 -9 L16 -10 L15 -6 L5 -12 Q-3 -3 -13 -2 L-16 12Z'),
    tail: new Path2D('M0 0 Q-21 -11 -31 19 Q-36 37 -50 36 Q-31 50 -19 34 Q-8 24 -11 18 Q-5 8 0 9Z'),
    heart: new Path2D('M0 20 C-9 11 -25 2 -23 -10 C-21 -23 -7 -23 0 -13 C7 -23 21 -23 23 -10 C25 2 9 11 0 20Z'),
    coat: new Path2D('M-20 4 Q-20 -6 -5 -7 L10 -5 Q20 -1 19 15 L23 61 Q0 68 -27 60 L-23 38Z'),
  }
}
type Shapes = ReturnType<typeof shapes>

// Figures are drawn in local coordinates facing right. The right figure is
// mirrored once at the root, including its gait, line of sight and hand pose.
function head(c: Pen, paths: Shapes, girl: boolean, yaw: number, tilt: number, breeze: number, blink: boolean) {
  c.save()
  c.rotate(tilt)
  const side = yaw < 0 ? -1 : 1
  c.scale(side, 1)
  const turn = Math.abs(yaw)
  if (girl) {
    c.save()
    c.translate(-16 * turn, -10)
    c.rotate(.94 * breeze - .067)
    c.scale(.48 + .64 * turn, 1)
    tone(c, 3)
    c.fill(paths.tail)
    tone(c, 2)
    dot(c, -6, 1, 6)
    c.restore()
  }
  tone(c, 5)
  dot(c, 0, 0, 22)
  dot(c, 19.4 * turn, 4, 5.6)
  tone(c, girl ? 3 : 1)
  c.fill(girl ? paths.fringe : paths.tuft)
  tone(c, 0)
  const eye = 5 + 6.7 * turn
  if (blink) stroke(c, eye - 3.1, 1, eye + 2, 2, 3.6)
  else dot(c, eye, 1, 3.5)
  if (turn < .38) dot(c, -6, 1, 3.5)
  tone(c, 2)
  dot(c, eye - 4.6, 8, 3.35)
  c.restore()
}

function leg(c: Pen, girl: boolean, side: number, hip: number, gait: number, run: number) {
  const phase = gait + (side < 0 ? Math.PI : 0)
  const footX = side * 14 + (47 * Math.sin(phase) - 9) * run
  const footY = -7 - 38 * Math.max(0, Math.cos(phase)) ** 2 * run
  const hipX = side * 8
  // Two-bone bend from the hip to the foot. During the planted part of the
  // cycle the sole stays on the ground, then the heel lifts on the return.
  const dx = footX - hipX, dy = footY - hip
  const length = Math.max(1, Math.hypot(dx, dy))
  const bend = mix(2.8, Math.sqrt(Math.max(9, 41 ** 2 - length ** 2 / 4)), run)
  const kneeX = hipX + dx / 2 + dy * bend / length
  const kneeY = hip + dy / 2 - dx * bend / length
  tone(c, side < 0 ? (girl ? 3 : 1) : (girl ? 5 : 2))
  stroke(c, hipX, hip, kneeX, kneeY, girl ? 14 : 19)
  stroke(c, kneeX, kneeY, footX, footY, girl ? 12 : 15)
  tone(c, girl ? 4 : 5)
  stroke(c, footX - 2, footY, footX + 13, footY + 1.5, 10)
}

function actor(
  c: Pen, shapes: Shapes, girl: boolean, x: number, ground: number, unit: number,
  t: number, distance: number, lean: number,
) {
  const lag = girl ? .17 : 0
  const turn = ramp(t, .91 + lag, 1.57 + lag)
  const yaw = turn * 2 - 1
  const search = ramp(t, .12 + lag, .51 + lag) * (1 - ramp(t, .86 + lag, 1.32 + lag))
  const see = ramp(t, 1.63 + lag, 1.89 + lag) * (1 - ramp(t, 2.14 + lag, 2.49 + lag))
  const run = ramp(t, 2.41 + lag, 2.91 + lag) * (1 - ramp(t, 4.5, 5))
  const reach = ramp(t, 4.39, 4.99)
  const gait = (t - 2.5 - lag) * 8.19
  const bounce = Math.sin(gait) ** 2
  const breath = Math.sin(t * 2.92 - lag) * 1.65
  const dip = ramp(t, 2.13, 2.37) * (1 - ramp(t, 2.37, 2.71))
  const hip = -82 + breath + (girl ? 3 : 0) - see * 5 + dip * 9 + run * (4 - bounce * 11)
  const bow = .095 * search * yaw + .19 * run + .18 * lean + .138 * dip - .11 * see
  const shoulderX = Math.sin(bow) * 54
  const shoulderY = hip - Math.cos(bow) * 54 + (girl ? 3 : 0)
  const breeze = run * (.92 + .22 * Math.cos(gait)) + .11 * Math.sin(t * 6)
  c.save()
  c.translate(x, ground)
  c.scale(girl ? -unit : unit, unit)

  leg(c, girl, -1, hip, gait, run)
  leg(c, girl, 1, hip, gait, run)

  // The rear arm swings in opposition to the feet. When the run ends it
  // relaxes behind the hip and the front hand reaches towards the other one.
  const angle = .43 - 1.12 * Math.sin(gait) * run
  const rearX = shoulderX - 10
  const elbowX = rearX - 31 * Math.sin(angle)
  const elbowY = shoulderY + 31 * Math.cos(angle)
  tone(c, girl ? 3 : 1)
  stroke(c, rearX, shoulderY, elbowX, elbowY, 14)
  stroke(c, elbowX, elbowY, elbowX + mix(-5, 27 * Math.cos(angle), run),
    elbowY + mix(28, 26 * Math.sin(angle), run), 12)

  c.save()
  c.translate(shoulderX, shoulderY)
  c.rotate(bow)
  tone(c, girl ? 4 : 2)
  c.fill(shapes.coat)
  if (girl) {
    c.beginPath()
    c.moveTo(-17, 26)
    c.quadraticCurveTo(-20, 45, -40 - 17 * breeze, 82 - 10 * run)
    c.quadraticCurveTo(0, 98, 33 - 7 * breeze, 84)
    c.lineTo(15, 26)
    c.fill()
  } else {
    tone(c, 7)
    c.beginPath()
    c.moveTo(-7, -5)
    c.quadraticCurveTo(-40, 4, -48 - 38 * breeze, 29 - 39 * run)
    c.lineTo(-43 - 35 * breeze, 43 - 39 * run)
    c.quadraticCurveTo(-22, 19, 1, 7)
    c.fill()
    stroke(c, -14, -3, 13, -1, 11)
  }
  c.restore()
  const neckX = shoulderX + 4 * yaw + 2.5 * lean
  tone(c, 5)
  stroke(c, shoulderX, shoulderY - 7, neckX, shoulderY - 22, 14)
  c.save()
  c.translate(neckX, shoulderY - 31 + 2 * lean)
  const tilt = (-.27 * search + .098 * Math.sin(t * 7.8) * (1 - turn)) * yaw
    - .22 * see + .089 * run + (girl ? .12 : .38) * lean
  head(c, shapes, girl, yaw, tilt, breeze, t > 6.2 || Math.abs(t - 1.19 - lag) < .07)
  c.restore()

  const frontX = shoulderX + 8 * yaw
  const swing = -Math.sin(gait) * 1.1
  let ex = frontX + mix(12 * yaw, 32 * Math.sin(swing), run)
  let ey = shoulderY + mix(30, 31 * Math.cos(swing), run)
  let hx = ex + mix(3 * yaw, 28 * Math.cos(swing), run)
  let hy = ey + mix(29, -29 * Math.sin(swing), run)
  // The searching hand shades the brow, then comes back to the heart in a
  // brief pause before both characters accelerate.
  ex = mix(mix(ex, -46, search), 41, see)
  ey = mix(mix(ey, shoulderY - 9, search), shoulderY + 17, see)
  hx = mix(mix(hx, -24, search), 15, see)
  hy = mix(mix(hy, shoulderY - 40, search), shoulderY - 1, see)
  hx = mix(hx, Math.min(73, distance - 1), reach)
  hy = mix(hy, -107 - lean * 11 + breath, reach)
  ex = mix(ex, (frontX + hx) * .5, reach)
  ey = mix(ey, hy + 5 + 7 * lean, reach)
  tone(c, girl ? 7 : 1)
  stroke(c, frontX, shoulderY + 4, ex, ey, 15)
  stroke(c, ex, ey, hx, hy, 12)
  tone(c, 6)
  dot(c, hx, hy, 6.4)
  c.restore()
}

function heart(c: Pen, shape: Path2D, x: number, y: number, scale: number, angle = 0) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.rotate(angle)
  c.fill(shape)
  c.restore()
}

function drawMask(c: Pen, paths: Shapes, time: number, ceiling: number) {
  const { width: w, height: h } = c.canvas
  const t = time % cycle
  const shown = ramp(t, 0, .28) * (1 - ramp(t, 8.64, cycle))
  const ground = .947 * h
  const unit = Math.min((ground - ceiling) / 249, w * .00208, h * .00197)
  if (unit <= 0) return
  const meet = ramp(t, 2.47, contact)
  const bow = ramp(t, 5.68, 6.78)
  const distance = mix(Math.min(w * .344 / unit, 561), 58, meet) - bow * 16.9
  const mid = w / 2
  const apart = distance * unit
  const touch = t - contact

  c.clearRect(0, 0, w, h)
  c.lineCap = 'round'
  // Small ember-like lights mark the path. Keep the text column clear.
  tone(c, 4)
  for (let i = 1; i <= 46; i++) {
    const v = (i * .6789 + time * .046) % 1
    const x = (.032 + (i * .1317) % .227) * w
    c.globalAlpha = Math.sin(v * Math.PI) * (.16 + .23 * Math.sin(i * 4.2) ** 2)
    dot(c, (i % 2 ? x : w - x) + unit * 28 * Math.sin(time + i * 6.7), (.948 - v) * h, unit * (i % 4 ? 3.9 : 6.8))
  }

  for (const side of [-1, 1]) {
    const x = mid + side * apart
    const dt = t - (side > 0 ? .17 : 0)
    c.globalAlpha = shown * .27
    tone(c, side < 0 ? 2 : 7)
    c.beginPath()
    c.ellipse(x, ground + unit, 46 * unit, 3 * unit, 0, 0, tau)
    c.fill()

    // Three little hand-drawn rays appear in sequence when their eyes meet.
    if (dt > 1.57 && dt < 2.66) {
      tone(c, 6)
      for (let j = -1; j <= 1; j++) {
        const f = ramp(dt, 1.57 + .055 * (j + 1), 1.91 + .055 * (j + 1))
        c.globalAlpha = f * (1 - ramp(dt, 2.19, 2.66))
        const a = .94 + j * .59
        const ax = -side * Math.sin(a) * unit, ay = -Math.cos(a) * unit
        const y = ground - 169 * unit
        stroke(c, x + ax * 37, y + ay * 37, x + ax * (37 + 17 * f), y + ay * (37 + 17 * f), unit * 4.8)
      }
    }
    c.globalAlpha = shown
    actor(c, paths, side > 0, x, ground, unit, t, distance, bow)
  }

  if (touch >= 0) {
    const pulse = .93 + .075 * Math.cos(touch * 5.1) + .056 * Math.cos(touch * 10.2)
    const bloom = ramp(touch, 0, .43)
    const rise = ramp(touch, .05, 1.24)
    tone(c, 1)
    c.globalAlpha = shown
    heart(c, paths.heart, mid, ground - (110 + 114 * rise) * unit, unit * pulse * bloom)
    // A fine spray radiates from the fingertips, then becomes falling embers.
    for (let i = 0; i < 90; i++) {
      const f = touch / (1.39 + (i % 13) * .127)
      if (f > 1) continue
      const a = i * 2.39996
      const radius = unit * (105 + (i * 47) % 166) * (1 - (1 - f) ** 3)
      const x = mid + Math.sin(a) * radius
      const y = ground - unit * (111 - f * f * 81) + Math.cos(a) * radius * .6
      if (y > ground || y < ceiling || Math.abs(x - mid) < unit * 66) continue
      c.globalAlpha = shown * (.62 + .35 * Math.cos(i)) * Math.sin(f * Math.PI)
      tone(c, i % 2 ? 7 : 2)
      if (i % 14 === 0) heart(c, paths.heart, x, y, unit * .47, Math.sin(i) * .34)
      else dot(c, x, y, unit * 3.8)
    }
  }
  c.globalAlpha = 1
}

export function sandArt(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!
  const mask = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  const paths = shapes()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const quote = canvas.parentElement!.querySelector('blockquote')!
  let cells = new Float32Array(0)
  let color = new Uint8Array(0)
  let raf = 0, last = 0, time = .32
  let visible = false, dirty = true, ceiling = 0
  let pointerX = -1, pointerY = -1
  let originX = 0, originY = 0, ripple = -3

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    const spacing = Math.max(2.8, Math.min(w / 150, h / 148), w / 450)
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3_400_000 / (w * h)))
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    const cols = mask.canvas.width = Math.ceil(w / spacing)
    const rows = mask.canvas.height = Math.ceil(h / spacing)
    canvas.style.backgroundSize = `${w / cols}px ${h / rows}px`
    ceiling = (quote.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top + 14) * rows / h
    cells = new Float32Array(cols * rows)
    color = new Uint8Array(cols * rows)
    c.setTransform(canvas.width / cols, 0, 0, canvas.height / rows, 0, 0)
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
    const dt = last ? (now - last) / 1000 : .033
    if (dt < .03 && !dirty) {
      schedule()
      return
    }
    last = now
    const still = reduce.matches
    if (!still) time += Math.min(.18, dt)
    const t = still ? stillTime : time
    const { width: w, height: h } = mask.canvas
    drawMask(mask, paths, t, ceiling)
    const pixels = mask.getImageData(0, 0, w, h).data
    const palette = document.documentElement.dataset.theme === 'light' ? day : night
    const radius = Math.min(w, h) * .126
    const wave = (time - ripple) * h * .81
    const pulse = !still && wave < h * 1.3
    const decay = Math.exp(-dt * 27)
    c.clearRect(0, 0, w, h)
    for (let i = 0; i < cells.length; i++) {
      const x = i % w, y = (i / w) | 0
      let target = pixels[i * 4 + 3] / 255
      let shade = Math.round(pixels[i * 4] / 32)
      if (pointerX >= 0 && !still) {
        const d = ((x - pointerX) ** 2 + (y - pointerY) ** 2) / (radius * radius)
        if (d < 1 && (1 - d) ** 3 > target) {
          target = (1 - d) ** 3
          shade = 5
        }
      }
      if (pulse) {
        const distance = Math.sqrt((x - originX) ** 2 + (y - originY) ** 2)
        const light = (1 - wave / (h * 1.3)) * (1 - Math.abs(distance - wave) / 5)
        if (light > target) {
          target = light
          shade = 7
        }
      }
      if (!still && !dirty) target = Math.max(target, cells[i] * decay)
      cells[i] = target
      if (target < .023) continue
      if (shade || pixels[i * 4 + 3]) color[i] = shade
      const glow = target * (.94 + .06 * Math.sin(i * 3.41 + t * 4.15))
      c.fillStyle = palette[color[i]]
      c.globalAlpha = glow
      dot(c, x + .5, y + .5, .135 + .298 * Math.sqrt(glow))
    }
    dirty = false
    schedule()
  }
  function follow(event: PointerEvent) {
    const bounds = canvas.getBoundingClientRect()
    pointerX = ((event.clientX - bounds.left) / bounds.width) * mask.canvas.width
    pointerY = ((event.clientY - bounds.top) / bounds.height) * mask.canvas.height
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
    if (!entry.isIntersecting) {
      visible = false
      time = .32
      ripple = -3
      dirty = true
      leave()
    } else if (entry.intersectionRatio >= .42 || innerHeight < entry.boundingClientRect.height * .42) {
      visible = true
    }
    schedule()
  }, { threshold: [0, .42] })
  const theme = new MutationObserver(preference)
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  resize.observe(canvas)
  resize.observe(quote)
  viewport.observe(canvas)
  canvas.addEventListener('pointermove', follow)
  canvas.addEventListener('pointerdown', tap)
  canvas.addEventListener('pointerleave', leave)
  reduce.addEventListener('change', preference)
  document.addEventListener('visibilitychange', schedule)
  return () => {
    cancelAnimationFrame(raf)
    theme.disconnect()
    resize.disconnect()
    viewport.disconnect()
    canvas.removeEventListener('pointermove', follow)
    canvas.removeEventListener('pointerdown', tap)
    canvas.removeEventListener('pointerleave', leave)
    reduce.removeEventListener('change', preference)
    document.removeEventListener('visibilitychange', schedule)
  }
}
