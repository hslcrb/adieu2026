// Build each layer from a repeatable landscape seed, once per scene or large resize.
export type Season = 0 | 1 | 2
export type Paint = CanvasRenderingContext2D
export type Layers = [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement]
const pi = Math.PI
const tau = pi * 2

function random(seed: number) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
}

export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  // Rasterize this one-time texture on the CPU. A GPU readback here blocks
  // the WebGL upload, particularly for the thousands of translucent leaves.
  return canvas.getContext('2d', { willReadFrequently: true })!
}

export function light(c: Paint, x: number, y: number, radius: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

function gradient(c: Paint, ...stops: [number, string][]) {
  const g = c.createLinearGradient(0, 0, 0, c.canvas.height)
  for (const [p, color] of stops) g.addColorStop(p, color)
  c.fillStyle = g
  c.fillRect(0, 0, c.canvas.width, c.canvas.height)
}

function ridge(c: Paint, base: number, amplitude: number, color: string, seed: number, lights = false) {
  const { width: w, height: h } = c.canvas
  const roll = random(seed)
  const points = [roll(), roll()]
  // Midpoint displacement keeps each ridge sharp, including the distant peaks.
  for (let d = 1.2; points.length < w; d *= .59) {
    for (let i = points.length - 1; i > 0; i--) {
      points.splice(i, 0, (points[i - 1] + points[i]) * .5 + (roll() - .5) * d)
    }
  }
  c.fillStyle = color
  c.beginPath()
  c.moveTo(0, h)
  points.forEach((v, i) => {
    const x = i / (points.length - 1)
    const valley = Math.cos((x - .5) * tau) * .19
    const y = h * (base + amplitude * (valley + v - .5))
    c.lineTo(x * w, y)
  })
  c.lineTo(w, h)
  c.fill()
  if (!lights) return
  for (let i = 0; i < Math.min(65, w / h * 51); i++) {
    const n = Math.floor(roll() * (points.length - 1))
    const x = n / (points.length - 1)
    const valley = Math.cos((x - .5) * tau) * .19
    const y = h * (base + amplitude * (valley + points[n] - .5) + .007 + .025 * roll())
    const color = roll() > .45 ? '#ffe3b5' : '#9bc7ff'
    for (let j = 0; j < roll() * 7; j++) {
      const cx = x * w + h * .011 * roll(), cy = y + roll() * h * .004
      light(c, cx, cy, h * .0037, color + '33')
      c.fillStyle = color + 'a8'
      c.fillRect(cx, cy, h * .001, h * .0008)
    }
  }
}

function night(sky: Paint, stars: Paint, hill: Paint, fallback: boolean) {
  const { width: w, height: h } = sky.canvas
  let roll = random(202612)
  gradient(sky, [0, '#050922'], [.24, '#0c1950'], [.51, '#223778'], [.64, '#5669ad'],
    [.712, '#ba91bc'], [.76, '#ffb797'], [.83, '#ffd39d'], [1, '#0b1d35'])
  light(sky, w * .27, h * .76, h * .42, '#ffa58455')
  light(sky, w * .89, h * .58, h * .56, '#3a97ff4c')

  // The galaxy slopes into the valley. Its width is in screen heights to keep
  // the core broad on portrait screens without stretching individual stars.
  if (fallback) {
    stars.globalCompositeOperation = 'lighter'
    for (let n = 0; n < 1700; n++) {
      const v = roll() * .76
      const x = (w * (.74 - .84 * v)) + (roll() + roll() + roll() - 1.5) * h * .2
      const color = n % 3 === 0 ? '#dd82770b' : '#6788ec0b'
      light(stars, x, v * h, (.01 + .055 * roll()) * h, color)
    }
    stars.globalCompositeOperation = 'source-over'
  }
  const density = Math.min(1.7, w / h) * 7400
  for (let i = 0; i < density; i++) {
    const y = roll() * .71
    const x = i < density * .44 ? w * roll()
      : (w * (.74 - .84 * y)) + (roll() + roll() + roll() - 1.5) * h * .19
    const power = Math.pow(roll(), 12)
    const r = (.00042 + power * .00074) * h
    const color = i % 4 ? (i % 3 ? '#fffffa' : '#c2ddff') : '#ffe5de'
    stars.globalAlpha = (.26 + roll() * .5 + power * .25) * Math.min(1, (.71 - y) * 6)
    if (power > .71) {
      light(stars, x, y * h, r * 6, '#86bbff88')
      if (power > .95) {
        light(stars, x, y * h, r * 14, '#679eff40')
        stars.fillStyle = '#d4e8ff85'
        stars.fillRect(x - .38 * r, y * h - 3.5 * r, .76 * r, 7 * r)
        stars.fillRect(x - 3 * r, y * h - .26 * r, 6 * r, .52 * r)
      }
    }
    stars.fillStyle = color
    stars.fillRect(x - r * .7, y * h - r * .7, r * 1.4, r * 1.4)
  }
  stars.globalAlpha = 1

  ridge(sky, .739, .085, '#897299', 63)
  ridge(sky, .754, .09, '#625f8e', 326)
  ridge(sky, .773, .09, '#404976', 519, true)
  ridge(sky, .81, .1, '#24375c', 822, true)
  ridge(sky, .828, .075, '#172845', 352)

  const ground = (x: number) => h * (.824 + .033 * Math.sin((x - .12) * 6)
    + .008 * Math.sin(x * 16) + .0012 * Math.sin(x * 134) + .0016 * Math.cos(x * 83))
  const ink = '#050f20'
  const g = hill.createLinearGradient(0, h * .77, 0, h)
  g.addColorStop(0, '#134050')
  g.addColorStop(.45, '#092237')
  g.addColorStop(1, '#030917')
  hill.fillStyle = g
  hill.beginPath()
  hill.moveTo(0, h)
  for (let i = 0; i <= w; i++) hill.lineTo(i, ground(i / w))
  hill.lineTo(w, h)
  hill.fill()

  // A windswept solitary tree, recursive branches with irregular leaf clumps.
  // Use the same tree even when the number of stars changes with screen size.
  roll = random(1413706348)
  function branch(x: number, y: number, angle: number, len: number, level: number) {
    const heading = Math.max(-1.91, Math.min(1.76, angle))
    const nx = x + Math.sin(heading) * len
    const ny = y - Math.cos(heading) * len
    hill.lineWidth = Math.max(.5, len * .172)
    hill.beginPath()
    hill.moveTo(x, y)
    hill.quadraticCurveTo((x + nx) / 2 + len * (roll() * .22 - .11), (y + ny) * .5, nx, ny)
    hill.stroke()
    if (level > 0) {
      branch(nx, ny, heading * .87 + roll() - .36, len * (.56 + .32 * roll()), level - 1)
      branch(nx, ny, heading * .86 - roll(), len * (.53 + .32 * roll()), level - 1)
      if (level === 5 || level === 3) branch(nx, ny, heading + .81, len * .76, level - 1)
    } else {
      for (let n = 0; n < 36; n++) {
        const r = h * (.00055 + .0023 * roll())
        hill.beginPath()
        hill.ellipse(nx + (roll() - .5) * h * .024, ny + (roll() - .5) * h * .017,
          1.22 * r, .88 * r, -.25, 0, tau)
        hill.fill()
      }
    }
  }
  hill.strokeStyle = hill.fillStyle = ink
  hill.lineCap = 'round'
  const treeX = w / h < .75 ? .774 : .82
  branch(w * treeX, ground(treeX) + h * .003, .04, h * .032, 6)

  // Rows of backlit grass in bands of varying depth.
  for (let n = 0; n < w * 6; n++) {
    const x = roll()
    const depth = n / (w * 6)
    const y = ground(x) + h * depth * .255
    const blade = (.003 + depth * .088) * h * (.3 + roll()) + h * .006 * roll()
    const bend = blade * (.5 * Math.sin(19 * x + depth * 16) + roll() - .12)
    const width = Math.max(.55, (.0004 + depth * .0029) * h * roll())
    hill.fillStyle = roll() > .8 ? (depth < .55 ? '#50969b66' : '#17405877') : ink + 'cc'
    hill.beginPath()
    hill.moveTo(x * w - width, y)
    hill.quadraticCurveTo(x * w, y - blade * .6, x * w + bend, y - blade)
    hill.quadraticCurveTo(x * w + width, y - blade * .5, x * w + width, y)
    hill.fill()
    if (n % 13 === 0) {
      hill.beginPath()
      hill.ellipse(x * w + bend, y - blade, width * .82, blade * .109, Math.atan2(bend, blade), 0, tau)
      hill.fill()
    }
  }
}

function spring(sky: Paint, grove: Paint, canopy: Paint) {
  const { width: w, height: h } = sky.canvas
  const roll = random(413)
  const sunX = w * .759, sunY = h * .233
  gradient(sky, [0, '#79cacc'], [.27, '#ddf8eb'], [.62, '#ddf190'], [1, '#408a34'])
  const greens = ['#013e30', '#1c7a34', '#539835', '#85b624', '#b4db10', '#d3e933']
  // Defocused foliage behind the branches.
  for (let i = 0; i < 2500; i++) {
    const x = roll(), y = 1.2 * roll() - .1
    const depth = Math.min(1, Math.hypot((x - .76) * w / h, y - .25))
    if (roll() > depth * 1.5) continue
    const k = Math.min(5, Math.floor(roll() * 3 + 3.9 - depth * 2.7))
    const radius = h * (.017 + .152 * Math.pow(roll(), 2))
    light(sky, x * w, y * h, radius, greens[k] + 'e0')
  }
  for (let i = 0; i < 570; i++) {
    const x = roll(), y = roll()
    const radius = h * (.002 + .044 * Math.pow(roll(), 1.6))
    const distance = Math.hypot((x - .76) * w / h, y - .27)
    const alpha = .05 + roll() * Math.max(.05, .4 - distance * .3)
    sky.fillStyle = i % 2 ? '#ffffcc' : '#e1ff52'
    sky.strokeStyle = '#fffff6'
    sky.lineWidth = radius * .08
    sky.globalAlpha = alpha
    sky.beginPath()
    sky.arc(w * x, y * h, radius, 0, tau)
    sky.fill()
    if (i % 3 === 0) sky.stroke()
  }
  sky.globalAlpha = 1

  function leaf(c: Paint, x: number, y: number, len: number, angle: number) {
    const half = len * (.074 + roll() * .25)
    const vein = half * (roll() - .5)
    const brightness = 1 - Math.min(1, Math.hypot(x - sunX, y - sunY) / h)
    const k = Math.min(4, Math.floor(roll() * 3 + brightness * 2.6))
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.globalAlpha = .71 + .29 * roll()
    const color = c.createLinearGradient(0, -half, 0, half)
    color.addColorStop(0, '#ddfa61')
    color.addColorStop(.09, greens[k + 1])
    color.addColorStop(.48, greens[k])
    color.addColorStop(.52, greens[Math.max(0, k - 1)])
    color.addColorStop(1, greens[k])
    c.fillStyle = color
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(.28 * len, -half, .57 * len, -half * 1.41, len, vein)
    c.bezierCurveTo(.65 * len, half * .84, .22 * len, half * 1.48, 0, 0)
    c.fill()
    if (len > .026 * h) {
      c.lineWidth = .012 * len
      c.strokeStyle = '#edff5e88'
      c.beginPath()
      c.moveTo(0, 0)
      c.quadraticCurveTo(len * .49, -vein, len, vein)
      c.stroke()
      c.lineWidth = .005 * len
      for (let j = 1; j <= 5; j++) {
        const d = j * .126
        const cy = vein * (3 * d * d - 2 * d)
        for (const sign of [-1, 1]) {
          c.beginPath()
          c.moveTo(d * len, cy)
          c.quadraticCurveTo((d + .1) * len, cy + sign * half * .27, (d + .2) * len, sign * half * .62)
          c.stroke()
        }
      }
    }
    c.restore()
  }
  function bough(c: Paint, x: number, y: number, a: number, len: number, level: number) {
    const nx = x + len * Math.cos(a), ny = y + len * Math.sin(a)
    c.lineWidth = Math.max(.65, len * (level + 1) * .019)
    c.strokeStyle = level > 2 ? '#243e24' : '#3b6921'
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(x + len * .37 * Math.cos(a), y + len * .37 * Math.sin(a) - len * .1, nx, ny)
    c.stroke()
    if (level > 0) {
      bough(c, nx, ny, a + roll() * 1.2 - .28, len * (.58 + roll() * .28), level - 1)
      bough(c, nx, ny, a - roll() * 1.14, len * (.59 + roll() * .33), level - 1)
      if (level === 3 || level === 1) bough(c, nx, ny, a + .79, len * .57, level - 1)
    }
    if (level < 3) {
      const count = level === 0 ? 7 : 3
      for (let i = 0; i < count; i++) {
        const offset = i / count
        leaf(c, nx - (nx - x) * offset, ny - (ny - y) * offset,
          Math.min(h, w * 1.41) * (.024 + .06 * roll()) * (c === canopy ? 1.19 : .65),
          a + (roll() - .41) * pi)
      }
    }
  }
  grove.lineCap = canopy.lineCap = 'round'
  bough(grove, w * 1.08, h * .62, pi + .24, Math.min(w * .10, h * .178), 5)
  bough(grove, w * .69, -h * .18, pi / 2 + .14, h * .13, 5)
  bough(grove, -w * .04, h * .84, -.46, Math.min(w * .114, h * .147), 5)
  bough(canopy, -h * .06, -h * .026, .588, Math.min(w * .292, h * .219), 5)
  bough(canopy, w * 1.05, -h * .01, pi * .93, Math.min(w * .152, h * .158), 4)
  bough(canopy, w * 1.04, h * 1.06, pi * 1.24, Math.min(w * .21, h * .17), 5)
  light(canopy, sunX, sunY, h * .22, '#fffbcfb2')
  light(canopy, sunX, sunY, h * .08, '#fffefeec')
}

export const horizon = .576

function coast(sky: Paint, clouds: Paint, islands: Paint) {
  const { width: w, height: h } = sky.canvas
  const roll = random(617)
  gradient(sky, [0, '#0553b9'], [.25, '#208ce6'], [.48, '#72ccfc'], [horizon, '#cffaff'],
    [horizon + .002, '#0767b9'], [.68, '#009dd2'], [.86, '#1bcad0'], [1, '#92e2d0'])
  light(sky, w * .777, h * .3, h * .57, '#dbefff66')
  // A cloud bank is a cascade of lobes with a sunlit rim and a blue underside.
  function puff(x: number, y: number, size: number, level: number) {
    const grad = clouds.createRadialGradient(x - size * .14, y - size * .62, 0, x, y, size)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(.39, '#fffef9')
    grad.addColorStop(.89, level === 0 ? '#e5f3ff' : '#b7d6ef')
    grad.addColorStop(1, '#e8faff00')
    clouds.fillStyle = grad
    clouds.globalAlpha = level === 0 ? .35 : level === 1 ? .57 : .96
    clouds.fillRect(x - size, y - size, size * 2, size * 2)
    if (!level) return
    for (let i = 0; i < 7; i++) {
      const a = .18 + roll() * 2.84
      const r = size * (.63 + .3 * roll())
      puff(x + r * Math.cos(a), y - r * Math.sin(a), size * (.12 + roll() * .37), level - 1)
    }
  }
  clouds.save()
  clouds.scale(1.32, .84)
  for (let n = 0; n < 85; n++) {
    const x = roll()
    const size = h * (.006 + roll() * .037)
    puff(x * w / 1.32, (h * (.562 - roll() * .023)) / .84, size, 2)
  }
  for (const [x, y, size] of [
    [-.016, .422, .162], [.076, .474, .118], [.146, .472, .089], [.192, .481, .079],
    [.23, .486, .066], [.281, .492, .048], [.809, .491, .054], [.911, .457, .106],
    [1.024, .481, .143], [.737, .497, .033],
  ]) puff(x * w / 1.32, y * h / .84, h * size * Math.min(1, w / h), 3)
  clouds.restore()
  const fade = clouds.createLinearGradient(0, h * .44, 0, h * horizon)
  fade.addColorStop(0, '#b2dfff00')
  fade.addColorStop(1, '#b2dfff')
  clouds.fillStyle = fade
  clouds.fillRect(0, h * .44, w, h * .14)
  islands.fillStyle = '#4d84be'
  islands.beginPath()
  islands.moveTo(0, horizon * h)
  let drift = 0
  for (let x = 0; x < w * .27; x++) {
    const f = 1 - x / (w * .27)
    drift = (drift + roll() - .5) * .95
    const rise = .036 + .014 * Math.sin(f * 11) + .007 * Math.sin(f * 32)
    islands.lineTo(x, h * (horizon - f * rise) + drift)
  }
  islands.lineTo(w * .27, horizon * h)
  islands.fill()
}

export function buildLayers(season: Season, width: number, height: number, fallback: boolean): Layers {
  const [a, b, c] = [surface(width, height), surface(width, height), surface(width, height)]
  if (season === 0) night(a, b, c, fallback)
  else if (season === 1) spring(a, b, c)
  else coast(a, b, c)
  return [a.canvas, b.canvas, c.canvas]
}
