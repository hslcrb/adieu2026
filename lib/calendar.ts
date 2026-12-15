export const kinds = { event: '일정', book: '읽은 책', buy: '산 것' } as const
export type Entry = {
  id: string
  date: string
  kind: keyof typeof kinds
  title: string
  note: string
  time?: string
}

export const occasions = [
  { date: '2026-12-25', short: '크리스마스', title: '크리스마스' },
  { date: '2026-12-26', short: '마지막 주말', title: '올해의 마지막 주말' },
  { date: '2027-01-01', short: '08년생의 새해', title: '08년생, 어른이 되는 날' },
  { date: '2027-01-08', short: '한봄고 졸업식', title: '한봄고등학교 졸업식' },
] as const

export const milestones: Record<string, string> = {
  ...Object.fromEntries(occasions.map(day => [day.date, day.title])),
  '2026-12-27': '올해의 마지막 주말',
}

export const pad = (n: number) => String(n).padStart(2, '0')
export const isoDay = (date: Date) => date.toISOString().slice(0, 10)
export const koreaToday = () => isoDay(new Date(Date.now() + 9 * 3600_000))
export const atMidnight = (day: string) => new Date(day + 'T00:00:00Z')

export function countdownAt(day: string, now: number) {
  const target = Date.parse(day + 'T00:00:00+09:00')
  const seconds = Math.ceil((target - now) / 1000)
  const duration = Math.abs(seconds)
  // D-days count calendar dates. The clock counts whole 24-hour periods.
  const days = Math.ceil(seconds / 86400)
  return {
    badge: days === 0 ? 'D-Day' : days > 0 ? 'D-' + days : 'D+' + -days,
    passed: seconds <= 0,
    parts: [
      Math.floor(duration / 86400), Math.floor(duration / 3600) % 24,
      Math.floor(duration / 60) % 60, duration % 60,
    ].map(pad),
  }
}

export function validDay(day: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) return false
  const date = atMidnight(day)
  return Number.isFinite(date.getTime()) && isoDay(date) === day
}

export function shiftMonth(day: string, delta: number) {
  const date = atMidnight(day)
  date.setUTCMonth(date.getUTCMonth() + delta + 1, 0)
  if (date.getUTCFullYear() < 1000 || date.getUTCFullYear() > 9999) return day
  date.setUTCDate(Math.min(Number(day.slice(-2)), date.getUTCDate()))
  return isoDay(date)
}

export function monthGrid(day: string) {
  const first = atMidnight(day.slice(0, 8) + '01')
  const last = new Date(first)
  last.setUTCMonth(first.getUTCMonth() + 1, 0)
  const n = Math.ceil((first.getUTCDay() + last.getUTCDate()) / 7) * 7
  first.setUTCDate(1 - first.getUTCDay())
  return Array.from({ length: n }, (_, i) => isoDay(new Date(+first + i * 86400_000)))
}

/** Keep room for other diary data in the encrypted document. */
export function calendarFits(entries: Entry[]) {
  return new TextEncoder().encode(JSON.stringify(entries)).byteLength <= 300_000
}

export function newRecords(existing: Entry[], incoming: Entry[]) {
  const key = ({ date, kind, time, title, note }: Entry) =>
    JSON.stringify([date, kind, time || '', title, note])
  const known = new Set(existing.map(key))
  return incoming.filter(entry => {
    const fingerprint = key(entry)
    if (known.has(fingerprint)) return false
    known.add(fingerprint)
    return true
  })
}

// Prefix spreadsheet instructions with a literal apostrophe on export.
// Escape real apostrophes too so the import can undo exactly one prefix.
function quoteCell(text: string) {
  const literal = /^(?:'|\s*[=+\-@])/.test(text) ? "'" + text : text
  return '"' + literal.replaceAll('"', '""') + '"'
}

export function toCSV(entries: Entry[]) {
  return '\uFEFF날짜,종류,제목,메모,시간\r\n' + entries.map(entry =>
    [entry.date, kinds[entry.kind], entry.title, entry.note, entry.time || '']
      .map(quoteCell).join(',')
  ).join('\r\n')
}

function readRows(source: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n'
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') {
      cell += '"'
      i++
    } else if (char === '"' && (quoted || !cell)) {
      quoted = !quoted
    } else if (!quoted && (char === ',' || char === '\n')) {
      row.push(cell.replace(/^'(?='|\s*[=+\-@])/, ''))
      cell = ''
      if (row.length > 100) throw new Error('CSV를 100열 이내로 나눠 주세요')
      if (char === '\n') {
        if (row.some(value => value.trim())) rows.push(row)
        row = []
      }
      if (rows.length > 3001) throw new Error('CSV를 3천 행 이내로 나눠 주세요')
    } else {
      cell += char
    }
  }
  if (quoted) throw new Error('CSV에서 닫히지 않은 큰따옴표를 확인해 주세요')
  return rows
}

const kindLabels = new Map<string, Entry['kind']>([
  ['event', 'event'], ['일정', 'event'], ['', 'event'],
  ['book', 'book'], ['책', 'book'], ['읽은 책', 'book'],
  ['buy', 'buy'], ['구매', 'buy'], ['산 것', 'buy'],
])

export function fromCSV(text: string): Entry[] {
  const [head, ...rows] = readRows(text)
  const columns = head?.map(field => field.trim().toLowerCase()) || []
  const find = (...names: string[]) => columns.findIndex(field => names.includes(field))
  const dateIndex = find('date', '날짜')
  const titleIndex = find('title', '제목')
  const noteIndex = find('note', '메모')
  const kindIndex = find('kind', '종류')
  const timeIndex = find('time', '시간')
  if (dateIndex < 0 || titleIndex < 0) throw new Error('CSV 첫 줄에 날짜와 제목 열이 필요해요')
  return rows.map((row, index) => {
    const date = row[dateIndex]?.trim()
    const title = row[titleIndex]?.trim()
    const note = row[noteIndex] || ''
    const time = row[timeIndex]?.trim()
    const kind = kindLabels.get(row[kindIndex]?.trim().toLowerCase() || '')
    if (!validDay(date) || !kind || !title || title.length > 300 || note.length > 2000 ||
        (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
      throw new Error('CSV ' + (index + 2) + '행의 날짜, 종류, 시간, 제목(300자), 메모(2천 자)를 확인해 주세요')
    }
    return { id: crypto.randomUUID(), kind, date, title, note, ...(time ? { time } : {}) }
  })
}
