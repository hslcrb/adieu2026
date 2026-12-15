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
    [.712, '#91a6bc'], [.76, '#ffb797'], [.83, '#ffd39d'], [1, '#0b1d35'])
  light(sky, w * .27, h * .76, h * .42, '#ffa58455')
  light(sky, w * .89, h * .58, h * .56, '#3a97ff4c')

  // The galaxy slopes into the valley. Its width is in screen heights to keep
  // the core broad on portrait screens without stretching individual stars.
  if (fallback) {
    stars.globalCompositeOperation = 'lighter'
    for (let n = 0; n < 1700; n++) {
      const v = roll() * .76
      const x = (w * (.74 - .84 * v)) + (roll() + roll() + roll() - 1.5) * h * .2
      const color = n % 3 === 0 ? '#dd82770b' : '#66b5ec0b'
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

  ridge(sky, .739, .085, '#6f8499', 63)
  ridge(sky, .754, .09, '#496485', 326)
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

// Synthesize a small set of translucent blades. The veins branch off a
// curved midrib and carry more light through the leaf than the tissue.
function leaflet(variant: number) {
  const w = 236, h = 118
  const c = surface(w, h)
  const pixels = c.createImageData(w, h)
  const roll = random(38491 + variant)
  const sun = variant / 9
  const curl = (roll() - .5) * .52
  const narrow = .65 + .23 * roll()
  const branches = 6.2 + 4 * roll()
  const direction = roll() > .5 ? 1 : -1
  for (let x = 0; x < w; x++) {
    const u = (x + .5) / w
    const arch = Math.sin(u * pi)
    const mid = curl * (arch + .68 * Math.sin(u * tau)) + .031 * Math.sin(u * 10.3)
    const radius = narrow * Math.pow(arch, .76) * (1.2 - .53 * u)
    const teeth = .025 * ((u * 32.5) % 1) + .012 * roll()
    for (let y = 0; y < h; y++) {
      const v = (y + .5) / h * 2 - 1 - mid
      const edge = Math.abs(v) / (radius + teeth)
      if (edge > 1) continue
      const side = v < 0 ? -1 : 1
      const lateral = u - Math.abs(v) * (.109 + .073 * edge) + .038 * u * side
      const fold = Math.abs(Math.sin(lateral * pi * branches))
      const vein = Math.exp(-24 * fold) * (1 - edge) * .46
      const cells = Math.abs(Math.sin((u * 12 + v * 13.6 + fold) * pi))
      const fine = .049 * Math.exp(-8 * cells) + .045 * roll()
      const rib = Math.exp(-61 * Math.abs(v)) * (1.14 - .57 * u)
      const rim = Math.pow(edge, 33)
      const irregular = .07 * Math.sin(u * 34 + side * v * 8) + .06 * Math.sin(u * 53 - v * 11.5)
      const scatter = .72 + .165 * side * direction + .096 * fold + .14 * edge + irregular + fine
      const transmission = rib + vein + .51 * rim
      const index = (y * w + x) * 4
      pixels.data[index] = (6 + 186 * sun ** 1.7) * scatter + transmission * 102
      pixels.data[index + 1] = (48 + 188 * sun) * scatter + transmission * 84
      pixels.data[index + 2] = (19 + 16 * sun) * scatter + transmission * 24
      pixels.data[index + 3] = Math.min(1, (1 - edge) * 35) * 253
    }
  }
  c.putImageData(pixels, 0, 0)
  return c.canvas
}

function spring(sky: Paint, grove: Paint, canopy: Paint) {
  const { width: w, height: h } = sky.canvas
  const roll = random(413)
  const sunX = w * .761, sunY = h * .237
  const size = Math.min(h, w * 1.29)
  const leaves = Array.from({ length: 10 }, (_, variant) => leaflet(variant))
  const shades = ['#024430', '#245824', '#629000', '#9aba22', '#d6df62', '#fffbbb']
  gradient(sky, [0, '#61999a'], [.31, '#c8eeee'], [.55, '#cfe8a2'], [1, '#12542e'])
  for (let i = 0; i < 950; i++) {
    const x = w * (roll() * 1.2 - .1)
    const y = h * (roll() * 1.2 - .1)
    const shade = Math.min(1, Math.hypot(x - sunX, y - sunY) / size)
    const k = Math.min(5, Math.floor(roll() * 3.7 + 2.8 * (1 - shade)))
    light(sky, x, y, size * (.026 + .207 * roll()), shades[k] + 'd2')
  }
  // Blurred gaps between distant leaves form the bokeh. Keep their size
  // consistent with the focal plane and let the sun bleach the brightest gaps.
  for (let i = 0; i < 480; i++) {
    const x = w * roll(), y = h * roll()
    const distance = Math.hypot(x - sunX, y - sunY) / size
    const radius = size * (.018 + .063 * roll() ** 2)
    const soft = .15 + .69 * roll()
    const disc = sky.createRadialGradient(x, y, radius * soft, x, y, radius)
    const color = i % 5 ? (i % 2 ? '#edff98' : '#faffed') : '#8eeaff'
    disc.addColorStop(0, color + 'e8')
    disc.addColorStop(.64, color)
    disc.addColorStop(1, color + '00')
    sky.globalAlpha = (.02 + .56 * roll() ** 3) * Math.max(.18, 1 - distance)
    sky.fillStyle = disc
    sky.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  sky.globalAlpha = 1

  function leaf(c: Paint, x: number, y: number, angle: number, length: number, shade: number) {
    const distance = Math.hypot(x - sunX, y - sunY) / size
    const lightness = 8.6 - 4.8 * Math.min(1.2, distance) + shade + (roll() - .54) * 5.1
    const blade = leaves[Math.max(0, Math.min(9, Math.round(lightness)))]
    const width = length * (.14 + roll() * .52)
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    if (roll() < .5) c.scale(1, -1)
    c.drawImage(blade, 0, -width / 2, length, width)
    c.restore()
  }

  // A smooth arch supports smaller twigs. Leaves alternate sides instead
  // of radiating from a shared pivot, with long shoots trailing in the wind.
  function spray(
    c: Paint, x: number, y: number, theta: number, arc: number,
    span: number, length: number, count: number, shade: number,
  ) {
    const side = Math.cos(theta) < 0 ? -1 : 1
    let px = x, py = y
    for (let j = 0; j <= count; j++) {
      const p = j / count
      const a = theta + p * arc + .045 * Math.sin(9.3 * p)
      const d = (span / count) * (.73 + .52 * roll())
      const nx = px + Math.cos(a) * d, ny = py + Math.sin(a) * d
      const width = Math.max(.65, length * (.046 - .038 * p))
      c.strokeStyle = p < .47 ? '#404d18' : '#838c23'
      c.lineWidth = width
      c.lineCap = 'round'
      c.beginPath()
      c.moveTo(px, py)
      c.lineTo(nx, ny)
      c.stroke()
      if (j > 0) {
        const rotation = a + side * (j % 2 ? 1 : -1) * (.66 + .61 * roll()) * (1.15 - .45 * p)
        leaf(c, px, py, rotation, length * (.61 + roll() * .53) * (1.2 - .39 * p), shade)
      }
      px = nx
      py = ny
    }
    leaf(c, px, py, theta + arc, length * .68, shade)
  }

  for (let i = 0; i < 28; i++) {
    const side = i % 2 ? -1 : 1
    const x = (side > 0 ? -.06 : 1.06) * w
    const y = h * (roll() * 1.32 - .18)
    spray(grove, x, y, (side > 0 ? 0 : pi) + roll() * 1.67 - .82,
      side * (roll() - .5), size * (.12 + .37 * roll()), size * (.04 + roll() * .07), 14, .03)
  }
  for (let i = 0; i < 7; i++) {
    spray(grove, w * roll(), -.11 * h, pi * .51 + roll() - .5,
      .55 * roll(), size * (.13 + roll() * .22), size * .079, 11, 1.8)
  }
  // Depth of field keeps the busy canopy behind the words.
  const blurred = surface(Math.ceil(w * .33), Math.ceil(h * .33))
  blurred.filter = 'blur(' + Math.max(1, size * .0021) + 'px)'
  blurred.drawImage(grove.canvas, 0, 0, blurred.canvas.width, blurred.canvas.height)
  grove.clearRect(0, 0, w, h)
  grove.globalAlpha = .73
  grove.drawImage(blurred.canvas, 0, 0, w, h)
  grove.globalAlpha = 1

  const reach = Math.min(w, h * 1.2)
  const len = Math.min(w * .17, h * .19)
  spray(canopy, -w * .045, h * .053, .68, -.92, reach * .69, len, 16, -.92)
  spray(canopy, -w * .073, h * .295, -.35, .67, reach * .39, len * .88, 10, .48)
  spray(canopy, w * .16, -h * .13, 1.07, -.54, reach * .32, len * 1.11, 8, -.62)
  spray(canopy, w * 1.03, h * -.11, 2.08, .79, reach * .39, len * .79, 13, .48)
  spray(canopy, w * 1.06, h * .74, pi + .17, -.77, reach * .42, len * .83, 11, .4)
  spray(canopy, w * .97, h * 1.08, pi * 1.31, -.53, reach * .51, len * 1.15, 14, -1.23)
  light(canopy, sunX, sunY, size * .135, '#fffec0af')
  light(canopy, sunX, sunY, size * .041, '#fffefcf8')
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
