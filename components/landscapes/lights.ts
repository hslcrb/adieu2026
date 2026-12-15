import { type Layers, type Paint, type Season, horizon, light } from './layers'

const tau = Math.PI * 2

function meteors(c: Paint, t: number) {
  const { width: w, height: h } = c.canvas
  for (const [x, y, delay, period, speed] of [
    [.838, .098, .42, 4.8, .34], [.262, .188, 1.9, 5.9, .23],
    [.417, -.03, 1.53, 4.9, .19], [.971, .326, 3.14, 7.27, .26],
    [.632, .07, 2.87, 6.3, .32],
  ]) {
    const progress = (t + delay) % period
    if (progress >= 1) continue
    const size = Math.min(w * .53, h * speed)
    const length = size * (.17 + .38 * progress)
    const alpha = Math.sin(progress * Math.PI)
    c.save()
    c.translate(w * x - progress * size, h * y + progress * size * .56)
    c.rotate(-.51)
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = alpha
    light(c, 0, 0, h * .019, '#72a9ff99')
    light(c, 0, 0, h * .0042, '#fffff9')
    const streak = c.createLinearGradient(0, 0, length, 0)
    streak.addColorStop(0, '#ffffff')
    streak.addColorStop(.48, '#b8ddff88')
    streak.addColorStop(1, '#83cfff00')
    c.fillStyle = streak
    c.beginPath()
    c.moveTo(0, -h * .00135)
    c.lineTo(length, 0)
    c.lineTo(0, h * .00135)
    c.fill()
    c.restore()
  }
}

export function particles(c: Paint, scene: Season, time: number, x: number, y: number) {
  const { width: w, height: h } = c.canvas
  if (scene === 2) return
  if (scene === 0) meteors(c, time)
  c.save()
  c.globalCompositeOperation = 'lighter'
  const spring = scene === 1
  const count = Math.min(101, w / h * 66)
  for (let i = 1; i <= count; i++) {
    const phase = i * 87.46
    const depth = (1 + Math.sin(phase + .2)) * .5
    const pulse = Math.sin(time * (.3 + depth) + phase)
    const r = h * (.00072 + .00115 * depth)
    const drift = Math.sin(time * .83 + i * 6.591)
    const cx = w * ((i * .3765 + (spring ? time * .007 : 0)) % 1) + h * (.023 * drift - x * .02)
    const v = (i * .197215) % 1
    const cy = (spring ? v : .673 + .332 * v) * h + h * (.024 * pulse - y * .025)
    const alpha = Math.max(0, .4 + Math.sin(phase * 1.8 + time * 1.74) * .58)
    c.globalAlpha = alpha
    if (spring && i % 6 === 0) {
      c.globalAlpha *= .25
      light(c, cx, cy, r * 19, '#ffffba')
    } else if (alpha > .04) {
      light(c, cx, cy, r * 5.8, spring ? '#ffffcf5e' : '#deff687d')
      c.fillStyle = spring ? '#fffdea' : '#fff99b'
      c.beginPath()
      c.arc(cx, cy, r, 0, tau)
      c.fill()
    }
  }
  c.restore()
}

function surf(c: Paint, t: number, w: number, h: number) {
  let seed = 732
  const roll = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
  c.beginPath()
  c.rect(0, h * horizon, w, h * (1 - horizon))
  c.clip()
  for (let i = 0; i < 3150; i++) {
    const u = roll(), v = ((roll() + t * .019) % 1) ** 2
    const cx = (u + .008 * Math.sin(i + t)) * w
    const swell = Math.cos(v * 57 + u * 6 + Math.sin(u * 11) - t * 2)
    const cy = h * (horizon + v * (1 - horizon) + .004 * swell)
    const width = h * (.0018 + v * .044) * (roll() + .48)
    const wave = roll() - .45 + .6 * swell
    const glint = Math.abs(u - .813) < roll() * .32 && wave > .73
    c.fillStyle = glint || (wave > .75 && v > .54) ? '#feffff' : wave > .07 ? '#abf6ff' : '#04508d'
    c.globalAlpha = glint ? .97 : .08 + .34 * Math.max(0, Math.sin(i + t))
    c.beginPath()
    c.ellipse(cx, cy, glint ? width * .36 : width, h * (.00063 + v * .004 * roll()), .065 * Math.sin(i), 0, tau)
    c.fill()
  }
}

// The 2D path reuses generated geometry, translates each plane separately and
// animates the spring light shafts / sea ripples without requiring a GPU.
export function fallbackFrame(c: Paint, scene: Season, layers: Layers, t: number, x: number, y: number) {
  const { width: w, height: h } = c.canvas
  c.save()
  c.translate(-w * .021, -h * .021)
  c.scale(1.042, 1.042)
  c.drawImage(layers[0], 0, 0, w, h)
  c.save()
  if (scene === 2) {
    c.beginPath()
    c.rect(0, 0, w, h * horizon)
    c.clip()
  }
  c.globalAlpha = scene === 0 ? .9 + .1 * Math.sin(t * 1.66) : 1
  c.drawImage(layers[1], (Math.sin(t * .43) - x) * w * .005, -y * h * .004, w, h)
  c.restore()
  if (scene === 0) {
    for (let i = Math.floor(h * .53); i < h; i += 2) {
      const f = i / h
      const breeze = Math.sin(t * 1.93 + i * .032) * Math.max(0, f - .82)
      c.drawImage(layers[2], 0, i, w, 2, -x * w * .009 + breeze * w * .05, i - y * h * .01, w, 2)
    }
  } else if (scene === 1) {
    c.drawImage(layers[2], (Math.sin(t) - x) * w * .01, (Math.cos(t * .84) - y) * h * .01, w, h)
    c.translate(w * .761, h * .237)
    c.rotate(Math.sin(t * .17) * .04)
    const shine = c.createRadialGradient(0, 0, 0, 0, 0, h * .65)
    shine.addColorStop(0, '#fffde247')
    shine.addColorStop(1, '#fffde200')
    c.fillStyle = shine
    for (let i = 0; i < 37; i++) {
      c.rotate(.159 + Math.sin(i * 34.5) * .122)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(-.083 * h, h)
      c.lineTo((.054 + Math.cos(i * 13) * .051) * h, h)
      c.fill()
    }
    light(c, 0, 0, .39 * h, '#fffde2d9')
  } else {
    c.drawImage(layers[2], 0, 0, w, h)
    surf(c, t, w, h)
  }
  c.restore()
}
