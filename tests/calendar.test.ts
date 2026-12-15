import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { calendarFits, countdownAt, fromCSV, monthGrid, newRecords, shiftMonth, toCSV, validDay, type Entry } from '../lib/calendar'
import { parseICS, readCalendar } from '../lib/calendar.worker'

const calendar = (...events: string[]) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-TIMEZONE:Asia/Seoul',
  ...events.map(text => 'BEGIN:VEVENT\n' + text + '\nEND:VEVENT'),
  'END:VCALENDAR',
].join('\n').replaceAll('\n', '\r\n')

const event = 'UID:kst\nDTSTART:20261231T150000Z\nSUMMARY:새해'
const entry: Entry = {
  id: 'one', title: '한 권, "두 권"', date: '2026-12-31', kind: 'book', note: '같이 읽고\n싶은 책', time: '21:45',
}

test('countdown crosses midnight KST on the correct second and resets D-day by date', () => {
  const newYear = Date.parse('2026-12-31T15:00:00Z')
  const at = (delta: number) => countdownAt('2027-01-01', newYear + delta)
  assert.deepEqual(at(-1), { passed: false, badge: 'D-1', parts: ['00', '00', '00', '01'] })
  assert.deepEqual(at(0), { passed: true, badge: 'D-Day', parts: ['00', '00', '00', '00'] })
  assert.deepEqual(at(86400_000 - 1), { passed: true, badge: 'D-Day', parts: ['00', '23', '59', '59'] })
  assert.equal(at(86400_000).badge, 'D+1')
})

test('month boundaries and Sundays use calendar days regardless of system timezone', () => {
  const december = monthGrid('2026-12-15')
  assert.equal(december.length, 35)
  assert.equal(december[0], '2026-11-29')
  assert.equal(december.at(-1), '2027-01-02')
  assert.equal(shiftMonth('2026-01-31', 1), '2026-02-28')
  assert.equal(shiftMonth('2028-03-30', -1), '2028-02-29')
  assert.equal(shiftMonth('2026-12-25', 1), '2027-01-25')
  assert.equal(validDay('2026-02-29'), false)
})

test('CSV export escapes formulas and roundtrips multiline Korean notes and quotes', () => {
  const entries: Entry[] = [
    entry, { ...entry, kind: 'buy', title: '=2+2', note: "'메모" },
    { ...entry, kind: 'event', title: '+산책', note: '\t@오늘' },
  ]
  const text = toCSV(entries)
  assert.ok(text.includes("'=2+2"))
  const result = fromCSV(text)
  assert.deepEqual(result.map((record) => ({ ...record, id: 'one' })), entries)
  assert.equal(newRecords([entry], [...result, ...result]).length, 2)
  assert.equal(calendarFits(result), true)
  assert.equal(calendarFits(Array(3000).fill(entry)), false)
})

test('CSV fails safely on invalid dates, missing fields and unknown kinds', () => {
  assert.equal(fromCSV('date,title\n2026-11-27,저녁 산책')[0].kind, 'event')
  assert.throws(() => fromCSV('date,title\n2026-02-30,아이디어'), /2행/)
  assert.throws(() => fromCSV('제목\n읽은 책'), /첫 줄/)
  assert.throws(() => fromCSV('날짜,제목,종류\n2026-12-12,책,???'), /종류/)
  assert.throws(() => fromCSV('날짜,제목\n2026-12-12,"책'), /큰따옴표/)
})

test('ICS uses KST for year boundaries, preserves all-day dates and folds text', () => {
  const text = calendar(event,
    'UID:all\nDTSTART;VALUE=DATE:20261224\nSUMMARY:크리스\n 마스 이브',
    'UID:la\nDTSTART;TZID=America/Los_Angeles:20260710T150000\nSUMMARY:방학',
    'UID:local\nDTSTART;TZID=Asia/Seoul:20261229T091500\nSUMMARY:아침',
  )
  assert.deepEqual(parseICS(text, 2026).map(e => [e.title, e.date, e.time]), [
    ['크리스마스 이브', '2026-12-24', undefined],
    ['방학', '2026-07-11', '07:00'],
    ['아침', '2026-12-29', '09:15'],
  ])
  assert.equal(parseICS(text, 2027)[0].time, '00:00')
})

test('ICS respects recurrence exclusions, moved occurrences and cancellations', () => {
  const text = calendar(
    'UID:series\nDTSTART:20261201T100000\nRRULE:FREQ=DAILY;COUNT=5\nEXDATE:20261203T100000\nSUMMARY:독서',
    'UID:series\nRECURRENCE-ID:20261202T100000\nDTSTART:20261202T110000\nSUMMARY:늦은 독서',
    'UID:series\nRECURRENCE-ID:20261204T100000\nDTSTART:20261204T100000\nSTATUS:CANCELLED',
  )
  assert.deepEqual(parseICS(text, 2026).map(e => [e.date, e.time]).sort(), [
    ['2026-12-01', '10:00'], ['2026-12-02', '11:00'], ['2026-12-05', '10:00'],
  ])
})

test('Google Calendar ZIP reads nested ICS only and refuses an empty archive', async () => {
  const data = zipSync({
    '내 캘린더/a.ics': strToU8(calendar(event)),
    'b.ICS': strToU8(calendar('UID:x\nDTSTART;VALUE=DATE:20270108\nSUMMARY:졸업')),
    'readme.md': strToU8('not a calendar'),
  })
  const zip = new File([new Uint8Array(data)], 'calendar.zip')
  const records = await readCalendar(zip, 2027)
  assert.deepEqual(records.map(e => e.title), ['새해', '졸업'])
  await assert.rejects(() => readCalendar(new File([new Uint8Array(zipSync({}))], 'empty.zip'), 2027), /ICS/)
  await assert.rejects(() => readCalendar(new File(['unsupported'], 'bad.ics'), 2027), /ICS/)
})
