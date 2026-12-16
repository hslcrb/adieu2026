import test from 'node:test'
import assert from 'node:assert/strict'
import { toCSV, type Entry } from '../lib/calendar'

const entry: Entry = {
  id: 'private-entry',
  title: '한 권, "두 권"',
  date: '2026-12-31',
  kind: 'book',
  note: '같이 읽고\n싶은 책',
  time: '21:45',
}

test('legacy CSV keeps the Korean column order, embedded quotes, newlines and optional times without IDs', () => {
  const rows: Entry[] = [
    entry,
    { ...entry, title: '책상', kind: 'buy', time: undefined, note: '' },
    { ...entry, title: '만남', kind: 'event', note: '첫눈' },
  ]
  const csv = toCSV(rows)
  assert.equal(csv, [
    '\uFEFF날짜,종류,제목,메모,시간',
    '"2026-12-31","읽은 책","한 권, ""두 권""","같이 읽고\n싶은 책","21:45"',
    '"2026-12-31","산 것","책상","",""',
    '"2026-12-31","일정","만남","첫눈","21:45"',
  ].join('\r\n'))
  assert.doesNotMatch(csv, /private-entry/)
})

test('calendar exports escape spreadsheet instructions without changing the original notebook', () => {
  for (const text of ['=2+2', ' +3', '  -1', '@오늘', '\t@오늘', '\r=1', '\nfoo', "'메모", '＝2', '＋2', '－2', '＠오늘']) {
    const source = Object.freeze({ ...entry, title: text, note: text })
    const escaped = '"\'' + text + '"'
    assert.ok(toCSV([source]).includes([escaped, escaped].join(',')))
    assert.equal(source.title, text)
    assert.equal(source.note, text)
  }
})
