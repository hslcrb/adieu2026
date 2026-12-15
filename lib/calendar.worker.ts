import ICAL from 'ical.js'
import { unzipSync } from 'fflate'
import { fromCSV, pad, validDay, type Entry } from './calendar'

const MAX_BYTES = 8 * 1024 * 1024
const tooBig = '파일은 압축을 풀었을 때도 8MB 이하여야 해요'
const tooMany = '일정이 너무 많아요. 캘린더를 나눠서 가져와 주세요'
const badCalendar = '일정 형식을 읽을 수 없어요. 원본 ICS 파일을 확인해 주세요'

type Time = InstanceType<typeof ICAL.Time>
type Component = InstanceType<typeof ICAL.Component>
const zones = new Map<string, Intl.DateTimeFormat>()

// Some calendar exports include TZID without a VTIMEZONE definition.
// In that case use the browser's IANA timezone data at this wall time.
function toUTC(time: Time, tz: string) {
  if (time.zone.tzid !== 'floating') return time.toUnixTime() * 1000
  const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute)
  if (tz === 'Asia/Seoul') return wall - 9 * 3600_000
  if (!zones.has(tz)) {
    zones.set(tz, new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }))
  }
  let instant = wall
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(zones.get(tz)!.formatToParts(instant).map(p => [p.type, +p.value]))
    const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - wall
    if (!offset) break
    instant -= offset
  }
  return instant
}

function dateAndTime(time: Time, tz: string) {
  if (time.isDate) return time.year + '-' + pad(time.month) + '-' + pad(time.day)
  return new Date(toUTC(time, tz) + 9 * 3600_000).toISOString().slice(0, 16)
}

function timezone(component: Component, name: string, fallback: string) {
  return String(component.getFirstProperty(name)?.getParameter('tzid') || fallback)
}

export function parseICS(text: string, year: number): Entry[] {
  const calendar = new ICAL.Component(ICAL.parse(text.trim()))
  if (calendar.name !== 'vcalendar') throw new Error(badCalendar)
  const components = calendar.getAllSubcomponents('vevent')
  const defaultTz = String(calendar.getFirstPropertyValue('x-wr-timezone') || 'Asia/Seoul')
  const exceptions = new Set<string>()
  const entries: Entry[] = []
  // Count moved or cancelled occurrences only once, using the *original* start
  // to suppress the matching occurrence in the recurrence expansion.
  for (const component of components) {
    const original = component.getFirstPropertyValue('recurrence-id') as Time | null
    if (original) {
      const tz = timezone(component, 'recurrence-id', defaultTz)
      exceptions.add(component.getFirstPropertyValue('uid') + '/' + dateAndTime(original, tz))
    }
  }
  let iterations = 0
  for (const component of components) {
    if (component.getFirstPropertyValue('status') === 'CANCELLED') continue
    const event = new ICAL.Event(component, { exceptions: [] })
    if (!event.startDate) continue
    const tz = timezone(component, 'dtstart', defaultTz)
    const title = (event.summary || '').trim() || '제목 없는 일정'
    if (title.length > 300) throw new Error('300자가 넘는 일정 제목을 줄인 다음 다시 시도해 주세요')
    const repeat = event.isRecurring() && !event.isRecurrenceException() ? event.iterator() : null
    let start: Time | null = repeat ? repeat.next() : event.startDate
    while (start) {
      if (++iterations > 100_000) throw new Error(tooMany)
      const stamp = dateAndTime(start, tz)
      if (Number(stamp.slice(0, 4)) > year) break
      if (stamp.startsWith(year + '-') && (!repeat || !exceptions.has(event.uid + '/' + stamp))) {
        const [date, time] = stamp.split('T')
        if (!validDay(date)) throw new Error(badCalendar)
        entries.push({ id: crypto.randomUUID(), title, date, kind: 'event', note: '', ...(time ? { time } : {}) })
        if (entries.length > 3000) throw new Error(tooMany)
      }
      start = repeat ? repeat.next() : null
    }
  }
  return entries
}

export async function readCalendar(file: File, year: number) {
  if (file.size > MAX_BYTES) throw new Error(tooBig)
  const decode = (bytes: Uint8Array) => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      throw new Error('UTF-8 형식으로 저장한 파일을 선택해 주세요')
    }
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (/\.csv$/i.test(file.name)) return fromCSV(decode(bytes))
  let files: Uint8Array[]
  if (/\.zip$/i.test(file.name)) {
    let total = 0
    try {
      files = Object.values(unzipSync(bytes, { filter: item => {
        if (!/\.ics$/i.test(item.name) || /(^|\/)(__MACOSX\/|\._)/.test(item.name)) return false
        total += item.originalSize
        return total <= MAX_BYTES
      } }))
    } catch {
      throw new Error('ZIP을 열 수 없어요. 압축을 풀고 ICS 파일을 선택해 주세요')
    }
    if (total > MAX_BYTES) throw new Error(tooBig)
    if (!files.length) throw new Error('ZIP 안에 ICS 파일이 없어요')
  } else if (/\.ics$/i.test(file.name)) files = [bytes]
  else throw new Error('ICS, ZIP 또는 CSV 파일을 선택해 주세요')

  const entries: Entry[] = []
  for (const data of files) {
    try {
      entries.push(...parseICS(decode(data), year))
    } catch (err) {
      if (err instanceof Error && /[가-힣]/.test(err.message)) throw err
      throw new Error(badCalendar)
    }
    if (entries.length > 3000) throw new Error(tooMany)
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date))
}

if (typeof self !== 'undefined' && typeof document === 'undefined') {
  self.onmessage = async ({ data }: MessageEvent<{ file: File; year: number }>) => {
    try {
      self.postMessage({ entries: await readCalendar(data.file, data.year) })
    } catch (err) {
      self.postMessage({ error: err instanceof Error ? err.message : badCalendar })
    }
  }
}
