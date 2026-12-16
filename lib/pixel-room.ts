import type { Room } from './miniroom'

// 320 × 176 is the native grid. Draw at that resolution and scale with nearest
// neighbour so the room has the same small details on a phone and a desktop.
export const grid = { width: 320, height: 176 }
export type RoomFrame = {
  tick: number
  left: number
  walking: boolean
  light: boolean
  playing: boolean
  heart: boolean
  waving: boolean
}

const ink = 0x341f25,
  gold = 0xe6b864,
  white = 0xfff4ce,
  wood = 0x934e32,
  dark = 0x592e27
const skyPalettes = [
  [0x162d5c, 0x5b85b1, 0x263e68, 0x334e78, 0x172844, 0x96b4d1],
  [0xb45b64, 0xffcb7a, 0x904f55, 0xd47f63, 0x653649, 0xd9886d],
  [0x72b0c6, 0xfbe8c9, 0x647b72, 0x82aa92, 0x3a6362, 0xe7b2aa],
]

function mix(a: number, b: number, t: number) {
  const u = 1 - t
  return (
    (((a >> 16) * u + (b >> 16) * t) << 16) |
    ((((a >> 8) & 255) * u + ((b >> 8) & 255) * t) << 8) |
    (((a & 255) * u + (b & 255) * t) | 0)
  )
}

export function paintRoom(pixels: Uint8ClampedArray, room: Room, f: RoomFrame) {
  const { width: w, height: h } = grid
  const { tick, light, playing } = f
  const { backdrop, pet, look } = room
  const buf = new Uint32Array(w * h)
  let seed = 26
  const random = (n: number) => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return Math.floor((n * seed) / 4294967296)
  }
  function rect(x: number, y: number, width: number, height: number, c: number) {
    const start = Math.max(x, 0),
      end = Math.min(w, x + width)
    if (start >= end) return
    for (let i = Math.max(y, 0); i < Math.min(h, y + height); i++) buf.fill(c, start + i * w, end + i * w)
  }
  function box(x: number, y: number, width: number, height: number, c: number, b = ink) {
    rect(x, y, width, height, b)
    rect(x + 1, y + 1, width - 2, height - 2, c)
  }
  function line(x: number, y: number, X: number, Y: number, c: number) {
    const n = Math.max(Math.abs(X - x), Math.abs(Y - y), 1)
    for (let i = 0; i <= n; i++)
      rect(x + Math.round(((X - x) * i) / n), y + Math.round(((Y - y) * i) / n), 1, 1, c)
  }
  function oval(x: number, y: number, a: number, b: number, c: number) {
    for (let dy = -b; dy <= b; dy++) {
      const dx = Math.round(a * Math.sqrt(1 - (dy / b) ** 2))
      rect(x - dx, y + dy, 2 * dx + 1, 1, c)
    }
  }
  function glow(x: number, y: number, r: number, c: number, t: number) {
    for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++)
      for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
        const falloff = 1 - Math.hypot(i - x, j - y) / r
        if (falloff > 0) buf[j * w + i] = mix(buf[j * w + i], c, t * falloff * falloff)
      }
  }
  function sprite(x: number, y: number, rows: string[], colors: Record<string, number>, s = 1) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = colors[row[i]]
        if (c !== undefined) rect(x + s * i, y + s * j, s, s, c)
      }
    })
  }
  function sparkle(x: number, y: number, c: number, size = 1) {
    rect(x - size, y, size * 2 + 1, 1, c)
    rect(x, y - size, 1, size * 2 + 1, c)
  }
  function led(x: number, y: number, c: number) {
    oval(x, y, 2, 2, c)
    glow(x, y, 9, c, 0.58)
    rect(x - 1, y - 1, 2, 2, white)
  }
  function plank(x: number, y: number, a: number, b: number) {
    box(x, y, a, b, wood)
    rect(x + 1, y + 1, a - 2, 1, 0xda9252)
    rect(x + 1, y + b - 2, a - 2, 1, dark)
    for (let i = 0; i < a / 11; i++)
      rect(x + 1 + random(a - 10), y + 2 + random(Math.max(1, b - 4)), random(8), 1, 0xb56b3e)
  }
  function books(x: number, y: number, n: number, scale = 1) {
    const covers = [0x924438, 0xc47944, 0x466357, 0x5a767b, 0xa75137, 0xa78a57, 0xefbd73, 0x72362a]
    let pos = x
    for (let i = 0; i < n; i++) {
      const width = 4 + random(3),
        height = Math.round((10 + random(8)) * scale)
      const col = covers[random(covers.length)]
      box(pos, y - height, width, height, col)
      rect(pos + 1, y - height + 2, width - 2, 1, 0xf8c372)
      rect(pos + 1, y - 3, width - 2, 1, gold)
      rect(pos + 1, y - height + 3, 1, height - 6, mix(col, white, 0.18))
      pos += width - 1
    }
  }
  function plant(x: number, y: number, r: number) {
    box(x - r + 1, y - r * 2, 2 * r - 2, 2 * r, 0xba6734)
    box(x - r, y - r * 2, 2 * r, 3, 0xf3b75e)
    rect(x - r + 2, y - r * 2 + 3, 2, 2 * r - 4, 0xd6894e)
    for (let i = 0; i < 8; i++) {
      const xx = x + random(r * 4) - r * 2,
        yy = y - 2 * r - random(2 * r) - 3
      line(x, y - r * 2, xx, yy, 0x2a4132)
      oval(xx, yy, Math.ceil(r * 0.65), Math.ceil(r * 0.4), 0x253d31)
      rect(xx - 2, yy - 1, 4, 2, i % 2 ? 0x80a450 : 0x5a7c41)
      rect(xx - 1, yy - 2, 2, 1, 0xb8be58)
    }
  }
  // Wallpaper over tongue-and-groove panelling.
  for (let y = 0; y < 125; y++) rect(0, y, w, 1, mix(0x684237, 0xb88556, y / 125))
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 26; i++) {
      const x = i * 13 + (j % 2) * 6,
        y = j * 11 + 2
      sparkle(x, y, 0x935736, 2)
      rect(x - 1, y - 1, 2, 3, 0xc89353)
      line(x + 1, y + 1, x + 6, y + 7, 0x895538)
    }
  rect(0, 87, w, 42, dark)
  for (let i = 0; i < 32; i++) {
    rect(i * 10, 88, 9, 39, 0x81462e)
    rect(i * 10 + 1, 88, 1, 39, 0xa35d37)
  }
  plank(0, 85, w, 6)
  plank(0, 120, w, 8)
  for (let y = 128; y < h; y++) {
    rect(0, y, w, 1, (y - 128) % 9 === 0 ? 0x623329 : mix(0x955130, 0xca814a, random(100) / 100))
  }
  for (let i = -10; i <= 10; i++) line(160 + i * 21, 128, 160 + i * 34, 176, dark)
  for (let i = 0; i < 290; i++) rect(random(w), 129 + random(46), 1 + random(9), 1, 0x9a5a34)
  // A hand-woven crimson carpet.
  oval(155, 147, 112, 23, 0x77402b)
  oval(155, 146, 109, 23, 0xe7b563)
  oval(155, 146, 107, 22, 0x90352c)
  oval(155, 146, 92, 18, 0xcf8347)
  oval(155, 146, 90, 17, 0x873432)
  for (let i = 0; i < 54; i++) {
    const a = (i * Math.PI) / 27
    sparkle(155 + Math.round(100 * Math.cos(a)), 146 + Math.round(20 * Math.sin(a)), 0xffc56d, 1)
  }
  for (let i = -4; i <= 4; i++)
    for (let j = -1; j <= 1; j++) {
      const x = 155 + 18 * i + (j === 0 ? 0 : 6),
        y = 146 + j * 8
      sparkle(x, y, 0xbc5b3b, 2)
      rect(x, y, 1, 1, 0xf8bd62)
    }
  // A tiny moving landscape beyond the window.
  const [sky, horizon, far, near, roof, snow] = skyPalettes[backdrop]
  box(80, 9, 155, 88, dark)
  box(84, 12, 147, 80, 0xd18746)
  for (let j = 0; j < 72; j++) {
    rect(88, j + 16, 139, 1, mix(sky, horizon, j / 72))
  }
  for (let i = 0; i < 60; i++) {
    const x = 94 + random(127),
      y = 16 + random(45)
    if (backdrop !== 2) {
      rect(x, y, 1, 1, 0xf9dba5)
      if ((i + Math.floor(tick / 8)) % 13 === 0) sparkle(x, y, white)
    }
  }
  oval(199, 34, 9, 9, 0xffdeb0)
  oval(199, 34, 8, 8, 0xffefbd)
  if (backdrop === 0) oval(195, 31, 7, 7, mix(sky, horizon, 0.21))
  glow(199, 34, 22, 0xffdc88, 0.35)
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < 139; i++) {
      const y = Math.round(
        56 + layer * 11 + 7 * Math.sin(i * 0.064 + layer) + 3 * Math.sin(i * 0.141 + layer * 2),
      )
      rect(88 + i, y, 1, 88 - y, layer ? near : far)
      if (backdrop === 0) rect(88 + i, y, 1, 1, snow)
    }
  for (let i = 0; i < 17; i++) {
    const x = 90 + i * 8,
      y = 69 + random(14)
    rect(x, y, 8, 90 - y, roof)
    for (let j = 0; j < 6; j++) rect(x - 1 + j, y - j, 11 - 2 * j, 1, snow)
    if (random(4)) rect(x + 2, y + 2, 2 + random(2), 3, 0xffcf77)
    if (i % 4 === 0) rect(x + 1, y - 7, 1, 5, roof)
  }
  for (let i = 0; i < 9; i++) {
    const x = 91 + random(130),
      y = 70 + random(10)
    for (let n = 0; n < 14; n++) {
      const d = Math.floor(n / 3)
      rect(x - d, y + n, 2 * d + 1, 1, n % 4 === 0 && backdrop === 0 ? snow : roof)
    }
  }
  for (let i = 0; i < 55; i++) {
    const x = 93 + Math.floor((random(128) + tick * (0.2 + (i % 3) * 0.15)) % 128),
      y = 17 + Math.floor((random(69) + tick * (0.38 + (i % 2) * 0.42)) % 69)
    if (backdrop !== 1) rect(x, y, 1 + (i % 2), 1, backdrop === 0 ? 0xe1efef : 0xffcec4)
  }
  for (const x of [88, 129, 155, 182, 222]) {
    box(x, 14, 5, 77, wood)
    rect(x + 1, 15, 1, 74, gold)
  }
  plank(86, 47, 142, 4)
  plank(76, 88, 162, 7)
  // Velvet curtains with tiebacks.
  for (const side of [-1, 1])
    for (let y = 12; y < 88; y++) {
      const width = 11 + Math.round(18 * ((y - 61) / 48) ** 2)
      for (let dx = 0; dx < width; dx++) {
        const color = [0x6e2828, 0x853127, 0xba4935, 0xc05531, 0xe48249, 0xaa4130, 0x852d26, 0x622525][
          Math.floor((dx * 23) / width) % 8
        ]
        rect(side < 0 ? 81 + dx : 233 - dx, y, 1, 1, dx === width - 1 || (y >= 59 && y < 63) ? gold : color)
      }
    }
  plant(107, 88, 4)
  rect(199, 78, 9, 10, 0xffffc1)
  box(199, 80, 9, 8, 0xcd6631)
  rect(202, 77, 3, 2, 0xffb34a)
  glow(203, 76, 14, 0xffc452, 0.65)
  // Upper beams, postcards and a brass clock.
  plank(0, 0, w, 8)
  plank(0, 0, 7, 129)
  plank(313, 0, 7, 129)
  for (let i = 0; i < 3; i++) {
    const x = 241 + i * 13,
      y = 54 + random(5)
    box(x, y, 12, 14, white)
    rect(x + 2, y + 2, 8, 8, i === 1 ? 0xba733f : 0x436666)
    sparkle(x + 6, y + 5, 0xffce7d, 2)
    rect(x + 5, y - 1, 2, 2, 0xa43828)
  }
  oval(279, 33, 15, 15, ink)
  oval(279, 33, 14, 14, gold)
  oval(279, 33, 13, 13, wood)
  oval(279, 33, 11, 11, white)
  for (let i = 0; i < 12; i++)
    rect(279 + Math.round(9 * Math.cos(i * 0.524)), 33 + Math.round(9 * Math.sin(i * 0.524)), 1, 1, dark)
  line(279, 33, 274, 30, dark)
  line(279, 33, 281, 26, dark)
  line(
    279,
    33,
    279 + Math.round(8 * Math.sin(tick * 0.013)),
    33 - Math.round(8 * Math.cos(tick * 0.013)),
    0xb42a21,
  )
  rect(278, 32, 3, 3, ink)
  // Walnut bookcase with leaning records and a belt drive turntable.
  box(9, 30, 66, 66, 0x472623)
  for (const y of [33, 57, 81]) plank(8, y, 68, 5)
  books(13, 57, 9)
  books(14, 81, 13)
  box(56, 40, 15, 16, 0xe8b16a)
  box(58, 42, 11, 12, 0x425d5e)
  oval(63, 46, 3, 3, 0xfcd270)
  plant(28, 33, 5)
  for (let i = 0; i < 4; i++) {
    const x = 13 + random(16)
    rect(x, 27, 1, 11 + i * 2, 0x37402c)
    for (let j = 0; j < 5; j++)
      rect(x + (j % 2 ? -1 : 0), 28 + j * (2 + i), 3, 2, j % 2 ? 0x889844 : 0x506030)
  }
  oval(58, 26, 6, 6, 0xa44b2a)
  box(54, 18, 8, 5, 0xc27c40)
  oval(56, 25, 1, 3, 0xe8af5b)
  oval(45, 131, 42, 6, 0x61382c)
  box(9, 99, 67, 31, 0x9f5635)
  plank(6, 95, 73, 6)
  for (const x of [12, 53]) {
    box(x, 103, 19, 24, dark)
    for (let i = 0; i < 8; i++) rect(x + 2 + i * 2, 105, 1, 20, 0xb87542)
  }
  box(32, 103, 20, 24, ink)
  for (let i = 0; i < 8; i++) line(33 + i * 2, 124, 36 + i * 2, 107, i % 3 === 0 ? gold : 0x8d4e3a)
  box(15, 88, 54, 7, 0x6e4b35)
  oval(37, 87, 16, 4, ink)
  oval(37, 87, 8, 2, 0x754935)
  oval(37, 87, 4, 1, playing ? 0xff7060 : 0xcebda1)
  rect(17, 91, 46, 1, dark)
  led(62, 91, playing ? 0x95e668 : 0xe2662c)
  line(63, 84, 58, 84, white)
  line(58, 84, 51, 88, white)
  if (playing) {
    const y = 87 - (tick % 20)
    rect(49, y, 2, 5, white)
    oval(48, y + 5, 2, 1, gold)
    rect(50, y, 3, 1, white)
  }
  // Tufted settee and wool blanket.
  oval(155, 134, 71, 7, 0x542b28)
  for (const x of [93, 211]) box(x, 126, 6, 10, wood)
  box(91, 92, 126, 36, 0x264238)
  box(93, 94, 122, 29, 0x436a51)
  for (let i = 0; i < 10; i++) {
    const x = 98 + i * 12
    rect(x, 96, 8, 1, 0x8a9f5d)
    rect(x, 106, 2, 2, 0x234137)
    rect(x + 1, 108, 1, 1, 0x6f955f)
  }
  for (let i = 0; i < 2; i++) {
    const x = 98 + 56 * i
    box(x, 115, 56, 12, 0x51785c)
    rect(x + 2, 116, 52, 2, 0x92aa6d)
    rect(x + 2, 123, 52, 2, 0x375845)
  }
  for (const x of [84, 207]) {
    box(x, 109, 16, 21, 0x2d4f40)
    box(x - 1, 107, 18, 8, 0x61835d)
    rect(x + 1, 108, 14, 1, 0xafb96d)
  }
  for (const x of [102, 183]) {
    const coral = x === 102
    box(x, 100, 20, 16, coral ? 0xb54930 : 0xe6b864)
    for (let i = 0; i < 4; i++) {
      rect(x + 3 + i * 4, 101, 1, 14, coral ? 0xed9460 : 0xba6433)
      rect(x + 1, 101 + i * 4, 18, 1, coral ? 0xed9460 : 0xba6433)
    }
  }
  rect(113, 115, 18, 15, 0xdd923f)
  for (let j = 0; j < 5; j++) rect(113, 115 + 3 * j, 18, 1, 0xa75731)
  for (let j = 0; j < 9; j++) rect(113 + 2 * j, 130, 1, 3, gold)
  // A vintage CRT displays a letter, with a little key tray below it.
  oval(271, 132, 47, 6, 0x754031)
  for (const x of [231, 306]) box(x, 102, 5, 34, wood)
  plank(227, 102, 88, 6)
  box(275, 108, 31, 25, wood)
  for (let i = 0; i < 3; i++) {
    box(276, 109 + i * 8, 29, 7, 0xb5713d, dark)
    rect(289, 111 + i * 8, 4, 2, gold)
  }
  box(243, 93, 24, 6, 0xb5875c)
  box(234, 71, 42, 25, 0xdcb889)
  rect(235, 72, 40, 1, 0xffdda1)
  box(237, 73, 32, 20, 0x184f4c)
  for (let i = 0; i < 8; i++) rect(239, 75 + 2 * i, 28, 1, 0x28685c)
  box(246, 79, 14, 9, white)
  line(247, 80, 253, 84, 0xab7141)
  line(253, 84, 258, 80, 0xab7141)
  rect(271, 77, 2, 8, 0x946149)
  rect(271, 91, 2, 1, 0xa5dd45)
  glow(252, 83, 20, 0x5affd4, 0.23)
  box(237, 98, 35, 4, 0xdbbb83)
  for (let i = 0; i < 12; i++) rect(239 + i * 2, 99, 1, 2, 0x98734f)
  plant(284, 101, 3)
  // Lamp, lampshade ribs and scalloped fringe.
  box(294, 97, 14, 5, gold)
  rect(300, 68, 3, 30, dark)
  rect(300, 68, 1, 29, gold)
  for (let y = 0; y < 16; y++) {
    const d = 7 + Math.floor(y / 3)
    rect(301 - d, 59 + y, d * 2, 1, light ? 0xe9a84a : 0x6f3b31)
    rect(301 - d + 1, 59 + y, d * 2 - 2, 1, light ? 0xffdf84 : 0xa96843)
    rect(301 - Math.floor(d / 2), 59 + y, 1, 1, 0xd98b43)
    rect(301 + Math.floor(d / 2), 59 + y, 1, 1, 0xd98b43)
  }
  rect(289, 74, 24, 2, wood)
  for (let i = 0; i < 8; i++) rect(290 + i * 3, 76, 1, 2, gold)
  if (light) glow(300, 75, 66, 0xffb645, 0.73)
  // Fairy lights arc from the eaves.
  for (let x = 0; x < w; x++) {
    const y = Math.round(4 + Math.abs(Math.sin((x * Math.PI) / 80)) * 14)
    rect(x, y, 1, 1, ink)
    if (x % 14 === 5) {
      rect(x, y, 1, 3, dark)
      led(x, y + 4, x % 3 ? [0xffcd61, 0xffe49c, 0xf0a34a][(x + Math.floor(tick / 5)) % 3] : 0xed6849)
    }
  }
  // Companion has its own silhouette and a gently swishing tail.
  const fur = [0xe48b39, 0x543333, 0xeee6d7][pet]
  const petX = 214,
    petY = 145
  oval(petX, petY + 4, 20, 4, 0x67362c)
  const tail = 2 + Math.round(Math.sin(tick * 0.42) * 1.6)
  if (pet !== 2) {
    rect(petX + 9, petY - 3, 8, 5, ink)
    rect(petX + 16, petY - 4 - tail, 4, 5 + tail, ink)
    rect(petX + 10, petY - 2, 8, 3, fur)
    rect(petX + 17, petY - 3 - tail, 2, 5 + tail, fur)
  }
  const petEars = [
    ['                ', '  ##        ##  ', '  #o#      #o#  ', '  #or######ro#  '],
    ['                ', '                ', '   ##########   ', ' ##oo######oo## '],
    ['   ###   ###    ', '   #o#   #o#    ', '   #r#   #r#    ', '   #r#####r#    '],
  ][pet]
  if (pet === 2) {
    for (const x of [petX - 7, petX + 5]) {
      oval(x, petY - 23, 4, 8, ink)
      oval(x, petY - 23, 3, 7, white)
      oval(x, petY - 23, 1, 5, 0xf6947c)
    }
  }
  if (pet === 1) {
    for (const x of [petX - 14, petX + 13]) {
      oval(x, petY - 10, 4, 7, ink)
      oval(x, petY - 10, 3, 6, fur)
    }
  }
  sprite(
    petX - 16,
    petY - 22,
    [
      ...petEars,
      ' #ooooowwooooo# ',
      ' #ooowwwwwoooo# ',
      ' #ow#wwwwww#wo# ',
      ' #ow#ww##ww#wo# ',
      '  #wrwwwwwwrw#  ',
      '   #wwwwwwww#   ',
      '   #occyccco#   ',
      '  #oowwwwwooo#  ',
      '  #oowwwwwwoo#  ',
      '  #ww#ooo#www#  ',
      '   ##########   ',
    ],
    { o: fur, w: 0xfff1d4, r: 0xf29479, c: 0xb73726, y: gold, '#': ink },
    2,
  )
  if (f.heart)
    sprite(207, 114, [' rr r r ', 'rrrrrrr', 'rrrrrrr', ' rrrrr ', '  rrr  ', '   r   '], { r: 0xff7356 }, 2)
  // Miniature resident. Each outfit has a different hat, hair and coat.
  const x = f.left,
    y = 149 + (f.walking ? tick % 2 : 0)
  oval(x, 151, 21, 4, 0x662e28)
  const hair = [0x58352c, 0x81432c, 0x593427, 0x271e26][look]
  const coat = [0xba402e, 0x416449, 0xd18646, 0x506e89][look]
  const headwear = [
    [
      '      #######     ',
      '    ##bbbbbbb##   ',
      '   #bbhbbbbbbbb#  ',
      '  #bbbbbbhhbbbbb# ',
      '  #bbbbbwwbbbbbb# ',
    ],
    [
      '     ########     ',
      '   ##hhbbbbbb##   ',
      '  #hhbbbbbbbbbb#  ',
      '  #bbbbbbbbbbbrb# ',
      ' #bbbbbbbbbbbrrrb#',
    ],
    [
      '  ###        ###  ',
      ' #ccw########wcc# ',
      ' #cccccccccccccc# ',
      '  #cc#cccccc#cc#  ',
      ' #cccccc##cccccc# ',
    ],
    [
      '       ###        ',
      '    ###ccc####    ',
      '  ##cccccccccc##  ',
      ' #ccwwcccccccccc# ',
      ' #cccccccccccccc# ',
    ],
  ][look]
  const body = [
    ' #bbbbwbbbbbbbbb# ',
    ' #bbbwsbbssbbbbbb#',
    ' #bbssssbsssssbb# ',
    ' #bssssssssssssb# ',
    ' #bss##ssss##ssb# ',
    ' #sss##ssss##sss# ',
    ' #ssrrss##ssrrss# ',
    '  #ssssssssssss#  ',
    '   ##ssssssss##   ',
    '    #wwwwwwww#    ',
    '   #ccwwccwwcc#   ',
    '  #ccccc##ccccc#  ',
    '  #cccccwwccccc#  ',
    '  #ss#cc##cc#ss#  ',
    '   ##bccwwccb##   ',
    '    #cccccccc#    ',
    '    #bbb##bbb#    ',
    '    #bbb##bbb#    ',
    '   #wwww##wwww#   ',
    '    ####  ####    ',
  ]
  const colors = { b: hair, w: white, h: 0xb96c41, s: 0xffd1a1, '#': 0x2a1820, r: 0xf78367, c: coat }
  if (look === 1) {
    oval(x - 17, y - 18, 4, 7, hair)
    oval(x + 16, y - 18, 4, 7, hair)
  }
  const y0 = y - 50
  sprite(x - 18, y0, [...headwear, ...body], colors, 2)
  if (tick % 40 < 2 && !f.waving) for (const dx of [-8, 4]) rect(x + dx, y0 + 18, 4, 3, colors.s)
  if (look === 0) {
    rect(x - 10, y0 + 28, 20, 4, 0xf05f40)
    rect(x - 10, y0 + 28, 20, 1, 0xff9968)
    rect(x + 4, y0 + 32, 4, 7, 0xdc452d)
    rect(x + 4, y0 + 36, 4, 1, white)
  }
  if (f.waving) {
    const lift = Math.round(Math.sin(tick) * 2)
    box(x + 11, y - 21 + lift, 7, 8, coat)
    box(x + 12, y - 25 + lift, 6, 6, colors.s)
    sparkle(x + 22, y - 28 + lift, white, 2)
  }
  if (f.walking) rect(x + (tick % 2 ? -10 : 3), y - 4, 8, 2, coat)
  // A light pass and a one-pixel paper grain, stable across frames.
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const offset = j * w + i,
        c = buf[offset]
      const night = light ? 0 : 0.35
      const shade = (1 - night) * (1 - 0.000005 * ((i - 160) ** 2 + (j - 88) ** 2))
      const grain = random(9) - 4
      pixels[4 * offset] = (c >> 16) * shade + grain
      pixels[4 * offset + 1] = ((c >> 8) & 255) * shade + grain
      pixels[4 * offset + 2] = (c & 255) * shade + 8 + night * 24 + grain
      pixels[4 * offset + 3] = 255
    }
}
