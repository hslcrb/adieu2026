// Small winter stationery collection. The old code points are accepted only as lookup keys.
export const stickers = [
  'star',
  'bubble',
  'cherry',
  'letter',
  'bear',
  'ribbon',
  'clover',
  'cake',
  'wave',
  'cat',
  'planet',
  'heart',
  'flower',
  'cloud',
  'mirror',
  'rainbow',
]
const labels = [
  '별사탕',
  '비눗방울',
  '체리',
  '연애편지',
  '곰돌이',
  '실크 리본',
  '네잎클로버',
  '딸기 케이크',
  '파도',
  '고양이',
  '토성',
  '유리 하트',
  '벚꽃',
  '눈구름',
  '미러볼',
  '무지개',
]
const old = [
  0x1f31f, 0x1fae7, 0x1f352, 0x1f48c, 0x1f9f8, 0x1f380, 0x1f340, 0x1f382, 0x1f30a, 0x1f408, 0x1fa90,
  0x1f497, 0x1f338, 0x2601, 0x1faa9, 0x1f308,
]
function index(id: string) {
  const i = stickers.indexOf(id)
  if (i >= 0) return i
  return typeof id === 'string'
    ? old.findIndex((n) => String.fromCodePoint(n) === id.replace(/\ufe0f$/, ''))
    : -1
}
export function knownSticker(id: string) {
  return index(id) >= 0
}
export function stickerLabel(id: string) {
  return labels[index(id)] || labels[0]
}
const dots = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join('')
const gradients = [
  ['gold', 'fffaca', 'ffd044', 'ff962c'],
  ['pink', 'fff0fc', 'ff99b3', 'df3460'],
  ['red', 'ffa6a5', 'f64560', 'ac1646'],
  ['sky', 'efffff', '8be7ff', '7482fb'],
  ['jade', 'eeffc4', '8fe47c', '26a083'],
  ['violet', 'fdeaff', 'c2a4ff', '7762dd'],
  ['cream', 'fff6e4', 'ffddba', 'd58c68'],
  ['ice', 'ffffff', 'e4f6ff', 'b0caed'],
]
const defs = gradients
  .map(
    ([name, a, b, c]) =>
      `<radialGradient id="${name}" cx=".34" cy=".23" r=".8"><stop stop-color="#${a}"/><stop offset=".57" stop-color="#${b}"/><stop offset="1" stop-color="#${c}"/></radialGradient>`,
  )
  .join('')
const path = (d: string, color: string) =>
  `<path d="${d}" fill="${color[0] === '#' || color === 'none' ? color : 'url(#' + color + ')'}"/>`
const ball = (x: number, y: number, r: number, c: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${c})"/>`
const shine = (x: number, y: number, r = 1) =>
  `<path transform="translate(${x} ${y}) scale(${r})" d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9Z" fill="white" stroke="none"/>`
const face =
  '<g fill="#443453" stroke="none"><ellipse cx="25" cy="32" rx="1.8" ry="3"/><ellipse cx="39" cy="32" rx="1.8" ry="3"/><path d="M29 35Q32 39 35 35" stroke="#443453" fill="none" stroke-width="1.7"/><ellipse fill="#ff8696" cx="20" cy="37" rx="4" ry="2"/><ellipse fill="#ff8696" cx="44" cy="37" rx="4" ry="2"/></g>'
const heart = path('M32 56C26 51 5 39 5 22C5 8 22 4 32 18C42 4 59 8 59 22C59 39 38 51 32 56Z', 'red')
const art = [
  path(
    'M27 10Q32-1 37 10L43 21L55 23Q66 24 57 33L48 42L50 54Q51 63 42 58L32 52L20 58Q11 62 14 51L16 41L7 32Q0 24 10 23L22 21Z',
    'gold',
  ) +
    face +
    shine(31, 15, 0.65),
  ball(25, 38, 20, 'sky') +
    ball(46, 16, 11, 'violet') +
    ball(50, 46, 8, 'pink') +
    shine(15, 31) +
    shine(43, 12, 0.55) +
    path('M16 51Q31 56 38 42', 'none').replace(
      'fill="none"',
      'fill="none" stroke="white" stroke-width="3"',
    ),
  '<path stroke="#387962" fill="none" stroke-width="3" d="M16 40Q33 30 34 8Q48 22 47 41"/>' +
    path('M35 11Q18-1 10 18Q26 23 35 11Z', 'jade') +
    ball(19, 42, 14, 'red') +
    ball(45, 45, 13, 'red') +
    shine(14, 37, 0.55) +
    shine(41, 40, 0.6),
  '<g transform="rotate(-12 32 32)"><rect x="5" y="13" width="54" height="39" rx="6" fill="url(#ice)"/>' +
    path('M7 49L32 28L57 49', 'none') +
    path('M6 16L28 36Q32 39 36 36L58 16Q57 13 52 13H12Q7 13 6 16Z', '#fffafa') +
    '<g transform="translate(20 20) scale(.38)">' +
    heart +
    '</g></g>',
  ball(15, 17, 10, 'cream') +
    ball(49, 17, 10, 'cream') +
    ball(15, 17, 5, 'pink') +
    ball(49, 17, 5, 'pink') +
    path('M7 38Q7 12 32 12Q57 12 57 38Q57 56 32 56Q7 56 7 38Z', 'cream') +
    '<ellipse cx="32" cy="39" rx="9" ry="7" fill="#fff6e2" stroke="none"/>' +
    face,
  path('M28 29Q25 45 9 47L20 49L21 57Q30 51 32 37Q34 51 43 57L44 49L55 47Q39 45 36 29Z', 'pink') +
    path('M32 25Q1-9 6 32Q6 47 32 32Q58 47 58 32Q63-9 32 25Z', 'pink') +
    path('M16 26L32 30L48 26', 'none') +
    ball(32, 29, 8, 'red') +
    shine(14, 17, 0.6),
  '<path d="M32 32Q37 53 50 57" fill="none" stroke="#489064" stroke-width="4"/>' +
    dots(
      4,
      (i) =>
        `<g transform="rotate(${90 * i} 32 31)">${path('M32 31Q7 31 8 17Q8 9 16 13C12 3 32-3 32 31Z', 'jade')}</g>`,
    ) +
    shine(17, 18, 0.7),
  path('M6 32L37 18L58 32V49L26 59L6 50Z', 'cream') +
    path('M6 41L26 49L58 39V44L26 54L6 45Z', 'pink') +
    path('M6 28L36 16Q56 17 58 28V34L26 44L6 36Z', 'ice') +
    path('M6 28L26 36L58 28', 'none') +
    ball(35, 18, 10, 'red') +
    path('M35 11L27 5L35 7L41 4L40 11Z', 'jade') +
    shine(31, 16, 0.45),
  path('M4 47C21 44 12 10 40 10Q57 10 58 26C38 15 31 44 57 42C43 58 13 58 4 47Z', 'sky') +
    path('M10 44Q16 40 20 25Q34-2 55 17Q62 24 56 29Q49 32 49 24Q36 23 29 32Q21 45 10 44Z', 'ice') +
    ball(12, 20, 4, 'sky') +
    shine(26, 41, 0.75),
  path('M8 28L9 7Q11 3 24 16Q32 13 40 16Q54 3 55 7L56 28Q66 55 32 55Q-2 55 8 28Z', 'ice') +
    path('M14 21L14 13L21 18M50 21L50 13L43 18', 'pink') +
    face +
    path('M6 35L14 37M6 42L14 40M58 35L50 37M58 42L50 40', 'none'),
  ball(32, 32, 21, 'violet') +
    path('M10 31Q-4 46 24 37Q57 25 51 20C81 18 27 54 6 48Q0 43 10 31Z', 'gold') +
    shine(23, 23) +
    shine(52, 49, 0.72),
  heart +
    shine(18, 20) +
    shine(42, 38, 0.55) +
    '<path d="M42 14Q52 11 55 21" stroke="#ffe4ed" stroke-width="3" fill="none"/>',
  dots(
    5,
    (i) =>
      `<g transform="rotate(${72 * i} 32 32)">${path('M32 34C11 23 17 1 27 6L32 10L37 6C47 1 53 23 32 34Z', 'pink')}</g>`,
  ) +
    ball(32, 32, 8, 'gold') +
    shine(30, 30, 0.55),
  path('M17 49C1 49 1 27 15 26C13 6 45 3 47 25C64 21 65 50 46 49Z', 'ice') +
    face +
    shine(17, 55, 0.55) +
    shine(41, 56, 0.4),
  '<path d="M32 3V11" fill="none"/>' +
    ball(32, 34, 23, 'sky') +
    '<clipPath id="sphere"><circle cx="32" cy="34" r="23"/></clipPath><g clip-path="url(#sphere)" transform="rotate(17 32 34)" stroke="#ffffffaa" stroke-width=".7">' +
    dots(
      49,
      (i) =>
        `<rect x="${4 + (i % 7) * 8}" y="${6 + Math.floor(i / 7) * 8}" width="8" height="8" fill="${['#fff9', '#897dfd8c', '#cdefff22', '#f589f7ae', '#FFFFFF04'][(i * i) % 5]}"/>`,
    ) +
    '</g>' +
    shine(21, 22, 1.2) +
    shine(48, 39, 0.8),
  dots(
    4,
    (i) =>
      `<path fill="none" stroke="url(#${['red', 'gold', 'jade', 'sky'][i]})" stroke-width="6" d="M${7 + i * 5} 46a${25 - i * 5} ${29 - i * 5} 0 1 1 ${50 - i * 10} 0"/>`,
  ) +
    ball(13, 47, 9, 'ice') +
    ball(51, 47, 9, 'ice') +
    shine(34, 18, 0.7),
]
export function stickerSVG(id: string) {
  const drawing = art[index(id)] || art[0]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128"><defs>${defs}</defs><g stroke="#493049" stroke-opacity=".6" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round">${drawing}</g></svg>`
}
