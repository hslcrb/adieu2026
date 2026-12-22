import { unzipSync } from 'fflate'
import type { Entry } from './calendar'

export type ImportSummary = {
  added: Entry[]
  skipped: number
  source: 'ics' | 'zip' | 'text'
}

export type YearInsights = {
  total: number
  monthCounts: number[]
  busiestMonth: number | null
  highlights: Entry[]
}

function unfoldIcs(raw: string): string[] {
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n')
}

function unescapeIcs(text: string): string {
  return text
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim()
}

// Convert RFC 5545 DTSTART into YYYY-MM-DD and optional HH:MM in Asia/Seoul (UTC+9).
function parseIcsDate(value: string): { date: string; time?: string } | null {
  const clean = value.trim()
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(clean)
  if (dateOnly) {
    return { date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}` }
  }
  const dateTime = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(clean)
  if (!dateTime) return null
  const [, y, m, d, hh, mm, ss, isUtc] = dateTime
  if (isUtc) {
    const utcMs = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss))
    const kst = new Date(utcMs + 9 * 3600_000)
    const pad = (n: number) => String(n).padStart(2, '0')
    return {
      date: `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`,
      time: `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}`,
    }
  }
  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
  }
}

export function parseIcsText(raw: string, year = 2026): Entry[] {
  const lines = unfoldIcs(raw)
  const out: Entry[] = []
  let inEvent = false
  let summary = ''
  let description = ''
  let dtstart = ''
  let status = ''

  const flush = () => {
    if (!summary || !dtstart || status.toUpperCase() === 'CANCELLED') return
    const parsed = parseIcsDate(dtstart)
    if (!parsed || !parsed.date.startsWith(`${year}-`)) return
    out.push({
      id: `${parsed.date}:${summary.slice(0, 40)}:${parsed.time ?? ''}`,
      date: parsed.date,
      kind: 'event',
      title: summary.slice(0, 100),
      note: description.slice(0, 240),
      ...(parsed.time ? { time: parsed.time } : {}),
    })
  }

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      inEvent = true
      summary = ''
      description = ''
      dtstart = ''
      status = ''
      continue
    }
    if (line === 'END:VEVENT') {
      if (inEvent) flush()
      inEvent = false
      continue
    }
    if (!inEvent) continue
    const sep = line.indexOf(':')
    if (sep < 0) continue
    const key = line.slice(0, sep).split(';')[0].toUpperCase()
    const val = line.slice(sep + 1)
    if (key === 'SUMMARY') summary = unescapeIcs(val)
    else if (key === 'DESCRIPTION') description = unescapeIcs(val)
    else if (key === 'DTSTART') dtstart = val.trim()
    else if (key === 'STATUS') status = val.trim()
  }
  return out
}

export function parseAppleOrTextLines(raw: string, year = 2026): Entry[] {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out: Entry[] = []
  const pad = (n: number) => String(n).padStart(2, '0')
  for (const line of lines) {
    let date: string | null = null
    let rest = line
    const iso = /(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(line)
    const kor = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(line)
    if (iso && Number(iso[1]) === year) {
      date = `${year}-${pad(Number(iso[2]))}-${pad(Number(iso[3]))}`
      rest = line.replace(iso[0], '').replace(/^[\s\-:|,]+/, '').trim()
    } else if (kor) {
      date = `${year}-${pad(Number(kor[1]))}-${pad(Number(kor[2]))}`
      rest = line.replace(kor[0], '').replace(/^[\s\-:|,]+/, '').trim()
    }
    if (!date || !rest) continue
    out.push({
      id: `${date}:${rest.slice(0, 40)}`,
      date,
      kind: 'event',
      title: rest.slice(0, 100),
      note: '',
    })
  }
  return out
}

export function mergeEntries(existing: readonly Entry[], incoming: readonly Entry[]): { entries: Entry[]; added: Entry[]; skipped: number } {
  const seen = new Set(existing.map((e) => `${e.date}|${e.title.trim()}|${e.time ?? ''}`))
  const added: Entry[] = []
  let skipped = 0
  for (const item of incoming) {
    const sig = `${item.date}|${item.title.trim()}|${item.time ?? ''}`
    if (seen.has(sig)) {
      skipped++
      continue
    }
    seen.add(sig)
    added.push(item)
  }
  const entries = [...existing, ...added].sort((a, b) => a.date.localeCompare(b.date))
  return { entries, added, skipped }
}

export async function importCalendarFile(file: File, existing: readonly Entry[], year = 2026): Promise<{ entries: Entry[]; summary: ImportSummary }> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.zip')) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const files = unzipSync(bytes)
    const decoder = new TextDecoder('utf-8')
    const parsed: Entry[] = []
    for (const [entryName, data] of Object.entries(files)) {
      if (entryName.toLowerCase().endsWith('.ics')) {
        parsed.push(...parseIcsText(decoder.decode(data), year))
      }
    }
    const merged = mergeEntries(existing, parsed)
    return { entries: merged.entries, summary: { added: merged.added, skipped: merged.skipped, source: 'zip' } }
  }
  const text = await file.text()
  const isIcs = name.endsWith('.ics') || text.includes('BEGIN:VCALENDAR')
  const parsed = isIcs ? parseIcsText(text, year) : parseAppleOrTextLines(text, year)
  const merged = mergeEntries(existing, parsed)
  return {
    entries: merged.entries,
    summary: { added: merged.added, skipped: merged.skipped, source: isIcs ? 'ics' : 'text' },
  }
}

export function summarize2026(entries: readonly Entry[]): YearInsights {
  const monthCounts = Array.from({ length: 12 }, () => 0)
  const yearEntries = entries.filter((e) => e.date.startsWith('2026-'))
  for (const e of yearEntries) {
    const m = Number(e.date.slice(5, 7))
    if (m >= 1 && m <= 12) monthCounts[m - 1]++
  }
  let busiestMonth: number | null = null
  let max = 0
  monthCounts.forEach((c, idx) => {
    if (c > max) {
      max = c
      busiestMonth = idx + 1
    }
  })
  const highlights = yearEntries.slice(0, 18)
  return { total: yearEntries.length, monthCounts, busiestMonth, highlights }
}
