import test from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { fresh, type Diary } from '../lib/diary'
import { roomLabels } from '../lib/miniroom'
import { archiveHTML, archiveMarkdown, archiveZIP, makeArchive, recordGroups } from '../lib/export'
import { archivePDF, packPages, wrapText } from '../lib/export-pdf'
import { buildFile } from '../lib/export-file'

const photo = 'data:image/webp;base64,QUJD'
const diary: Diary = {
  ...fresh, name: '나의 이름', bio: '오래 간직하기', photos: [photo],
  room: { backdrop: 2, look: 1, pet: 1, mood: 3, song: 2 },
  homeSelection: { include: [true, false, true], sharePhotos: true },
  answers: ['설렘', '숨겨 놓은 이야기', ...fresh.answers.slice(2)],
  entries: [{ title: '비밀 일기', kind: 'book', id: 'internal-id', date: '2026-12-31', note: '안녕', time: '13:10' }],
  home: { id: 'home-id', key: 'private-key', version: 2 },
  result: { id: 'result-id', key: 'result-key', version: 3 },
}
const letter = { id: 'letter-id', from: '나의 친구', body: '편지 한 장', createdAt: Date.UTC(2026, 10, 5, 16) }
const data = makeArchive(diary, [letter], Date.UTC(2026, 11, 31, 16))

test('private exports keep mini-home settings, legacy rows, photos and letters without credentials', async () => {
  assert.equal(data.createdAt, '2027-01-01 01:00 KST')
  assert.equal(data.inbox?.[0].createdAt, '2026-11-06 01:00 KST')
  assert.equal(data.diary.answers[1].answer, '숨겨 놓은 이야기')
  assert.deepEqual(data.diary.room, roomLabels(diary.room))
  for (const format of ['html', 'md', 'json'] as const) {
    const file = await buildFile(data, format, new AbortController().signal, () => {})
    const contents = await file.text()
    for (const text of ['나의 이름', '숨겨 놓은 이야기', '오래 간직하기', '편지 한 장', '비밀 일기', photo, ...Object.values(roomLabels(diary.room))]) {
      assert.ok(contents.includes(text), text + ' missing from ' + format)
    }
    assert.doesNotMatch(contents, /home-id|result-id|private-key|result-key|letter-id|internal-id|homeSelection|sharePhotos/)
  }
})

test('new users never see an empty legacy section or CSV, even with a room and a letter', async () => {
  for (const source of [fresh, { ...diary, entries: [] }]) {
    const record = makeArchive(source, [letter])
    assert.ok(!Object.hasOwn(record, 'calendar'))
    assert.doesNotMatch(JSON.stringify(recordGroups(record)), /달력/)
    assert.doesNotMatch(archiveMarkdown(record) + archiveHTML(record), /달력|calendar/i)
    const file = await archiveZIP(record, new Blob(['PDF']), archiveHTML(record))
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
    assert.ok(!Object.hasOwn(files, 'calendar.csv'))
    assert.doesNotMatch(strFromU8(files['Adieu-2026.json']), /calendar/)
  }
})

test('legacy rows remain unmodified in JSON while ZIP exports neutralize spreadsheet formulas', async () => {
  const entry = { ...diary.entries[0], title: '=2+3', note: '\t@note', date: '2026-01-01' }
  const record = makeArchive({ ...diary, entries: [...diary.entries, entry] }, null)
  assert.equal(record.calendar?.[0].title, entry.title)
  assert.equal(record.calendar?.[0].note, entry.note)
  const file = await archiveZIP(record, new Blob(['PDF']), archiveHTML(record))
  const csv = strFromU8(unzipSync(new Uint8Array(await file.arrayBuffer()))['calendar.csv'])
  assert.ok(csv.includes("'=2+3"))
  assert.ok(csv.includes("'\t@note"))
  assert.doesNotMatch(csv, /internal-id/)
})

test('standalone HTML and Markdown keep inbox content inert; invalid photos are rejected', () => {
  const hostile = { ...letter, from: '<img src=x onerror=alert()>', body: '<script>bad()</script>\n![x](https://example.test/pixel)' }
  const record = makeArchive(diary, [hostile])
  const markup = archiveHTML(record)
  assert.ok(markup.includes("default-src 'none'"))
  assert.match(markup, /&lt;script&gt;/)
  assert.doesNotMatch(markup, /<script>|<img src=x|src="https:/)
  assert.doesNotMatch(archiveMarkdown(record), /!\[x\]\(|<script>|<img src=x/)
  assert.throws(() => makeArchive({ ...diary, photos: ['https://example.test'] }, []), /사진/)
  assert.ok(!archiveHTML(makeArchive(diary, null)).includes('편지 한 장'))
  assert.equal(makeArchive(diary, null).inbox, null)
})

test('ZIP includes standalone documents and safe numbered individual files', async () => {
  const file = await archiveZIP(data, new Blob(['PDF']), archiveHTML(data))
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
  for (const key of ['Adieu-2026.html', 'Adieu-2026.md', 'Adieu-2026.json', 'Adieu-2026.pdf', 'photos/01.webp', 'letters/01.txt', 'calendar.csv']) {
    assert.ok(files[key], key + ' missing from archive')
  }
  assert.equal(strFromU8(files['photos/01.webp']), 'ABC')
  assert.match(strFromU8(files['letters/01.txt']), /편지 한 장/)
  assert.match(strFromU8(files['Adieu-2026.md']), /\(photos\/01.webp\)/)
  assert.match(strFromU8(files['calendar.csv']), /읽은 책/)
  assert.equal(strFromU8(files['Adieu-2026.json']), JSON.stringify(data, null, 2))
})

test('PDF line wrapping preserves Korean, combining characters and blank lines', () => {
  const text = '한해' + '의기억'.repeat(300)
  const lines = wrapText(text, 5, () => 1)
  assert.ok(lines.length > 150)
  assert.equal(lines.join(''), text)
  assert.deepEqual(wrapText('가a\u0308\n\n나', 1, () => 1), ['가', 'a\u0308', '', '나'])
})

test('PDF page tree, binary stream sizes and xref byte offsets match', async () => {
  const payload = new Blob([new Uint8Array([255, 216, 0, 1, 2, 3, 255, 217])])
  const blob = packPages([payload, payload])
  const text = Buffer.from(await blob.arrayBuffer()).toString('latin1')
  assert.equal(blob.type, 'application/pdf')
  assert.ok(text.startsWith('%PDF-1.4'))
  assert.match(text, /\/Count 2 \/Kids \[3 0 R 6 0 R\]/)
  assert.match(text, /\/DCTDecode \/Length 8/)
  const offset = Number(text.match(/startxref\n(\d+)\n%%EOF/)![1])
  assert.equal(text.indexOf('xref'), offset)
  const pointers = text.slice(offset).split('\n').slice(3, 11)
  for (const [index, pointer] of pointers.entries()) {
    const position = parseInt(pointer, 10)
    assert.ok(text.slice(position).startsWith((index + 1) + ' 0 obj'))
  }
})

test('PDF pagination includes every line of a very long letter and every calendar entry', async () => {
  const draws: string[] = []
  const ctx = {
    measureText: () => ({ width: 13 }),
    fillText: (text: string) => draws.push(text),
  }
  const context = new Proxy(ctx, { get: (object, key) => Reflect.get(object, key) || (() => {}) })
  const fakeCanvas = {
    getContext: () => context,
    toBlob: (write: (blob: Blob) => void) => write(new Blob(['test-image'], { type: 'image/jpeg' })),
  }
  const body = '긴 편지\n'.repeat(750) + '마지막 문장'
  const archive = makeArchive({ ...diary, photos: [], marks: [] }, [{ ...letter, body }])
  const pages: number[] = []
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: { createElement: () => fakeCanvas }, configurable: true })
  try {
    const file = await archivePDF(archive, '', n => pages.push(n), new AbortController().signal)
    assert.equal(file.type, 'application/pdf')
    assert.ok(pages.length > 20)
    assert.equal(draws.filter(line => line === '긴 편지').length, 750)
    assert.ok(draws.includes('마지막 문장'))
    assert.ok(draws.includes('비밀 일기'))
    for (const value of Object.values(roomLabels(diary.room))) assert.ok(draws.includes(value))
  } finally {
    if (previous) Object.defineProperty(globalThis, 'document', previous)
    else Reflect.deleteProperty(globalThis, 'document')
  }
})
