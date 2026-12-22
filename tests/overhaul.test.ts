import { strict as assert } from 'node:assert'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import type { SqlStorage } from '@cloudflare/workers-types'
import { initializeStorage, runStorage, type StorageCommand } from '../worker/api'
import { prepareLetter } from '../lib/vault'
import { mergeEntries, parseAppleOrTextLines, parseIcsText, summarize2026 } from '../lib/import-2026'
import { returnPath } from '../lib/routes'

function setupSql(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const sql = {
    exec(source: string, ...params: (number | string)[]) {
      const stmt = db.prepare(source)
      return source.startsWith('SELECT')
        ? { toArray: () => stmt.all(...params) }
        : { rowsWritten: Number(stmt.run(...params).changes) }
    },
  } as unknown as SqlStorage
  initializeStorage(sql)
  return (cmd: StorageCommand) => runStorage(sql, cmd)
}

test('rolling paper DO storage supports append-only E2EE notes, idempotent retries, and revocation', (t) => {
  const send = setupSql(t)
  assert.equal(send({ op: 'rolling-read' }), null)
  assert.equal(send({ op: 'rolling-post', id: 'n'.repeat(22), box: 'cipher' }), 'missing')

  assert.equal(send({ op: 'write', version: 0, box: 'sealed-room-meta' }), true)
  assert.equal(send({ op: 'rolling-post', id: 'a'.repeat(22), box: 'cipher-note-1' }), true)
  assert.equal(send({ op: 'rolling-post', id: 'a'.repeat(22), box: 'cipher-note-1' }), true)
  assert.equal(send({ op: 'rolling-post', id: 'a'.repeat(22), box: 'tampered-note' }), 'conflict')

  const room = send({ op: 'rolling-read' }) as {
    meta: { version: number; box: string }
    notes: { id: string; box: string }[]
  }
  assert.equal(room.meta.box, 'sealed-room-meta')
  assert.equal(room.notes.length, 1)
  assert.equal(room.notes[0].box, 'cipher-note-1')

  assert.equal(send({ op: 'rolling-revoke' }), true)
  assert.equal(send({ op: 'rolling-read' }), null)
})

test('E2EE letters seal and validate optional Kakao Gifticon image attachments', async () => {
  const ecdh = { name: 'ECDH', namedCurve: 'P-256' }
  const recipient = await crypto.subtle.generateKey(ecdh, true, ['deriveBits'])
  const publicKey =
    'b'.repeat(43) + '.' + Buffer.from(await crypto.subtle.exportKey('raw', recipient.publicKey)).toString('base64url')

  const validGift = {
    image: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
    title: '따뜻한 아메리카노',
  }
  const sealed = await prepareLetter(
    publicKey,
    { from: '산타', body: '올 한 해 고생 많았어!', gifticon: validGift },
    Date.now() + 120_000,
  )
  assert.equal(JSON.stringify(sealed).includes(validGift.title), false)
  assert.equal(JSON.stringify(sealed).includes('UklGR'), false)

  await assert.rejects(
    prepareLetter(publicKey, {
      from: '산타',
      body: '테스트',
      gifticon: { image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
    }),
  )
})

test('Google/Apple 2026 ICS and text importer handles UTC->KST year boundary, folding, cancelled events, and insights', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'DTSTART:20251231T153000Z',
    'SUMMARY:새해 첫 카운트',
    ' 다운',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART:20260815',
    'SUMMARY:여름 바다 여행',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'DTSTART:20260820',
    'SUMMARY:취소된 약속',
    'STATUS:CANCELLED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const fromIcs = parseIcsText(ics, 2026)
  assert.equal(fromIcs.length, 2)
  assert.equal(fromIcs[0].date, '2026-01-01')
  assert.equal(fromIcs[0].time, '00:30')
  assert.equal(fromIcs[0].title, '새해 첫 카운트다운')
  assert.equal(fromIcs[1].date, '2026-08-15')

  const fromNotes = parseAppleOrTextLines('2026-08-15 여름 바다 여행\n8월 22일 친구 생일 파티', 2026)
  const merged = mergeEntries(fromIcs, fromNotes)
  assert.equal(merged.added.length, 1)
  assert.equal(merged.skipped, 1)
  assert.equal(merged.entries.length, 3)

  const insights = summarize2026(merged.entries)
  assert.equal(insights.total, 3)
  assert.equal(insights.busiestMonth, 8)
})

test('new web-art routes preserve only allowlisted OAuth return selectors', () => {
  assert.equal(returnPath('/rolling?mode=thread'), '/rolling?mode=thread')
  assert.equal(returnPath('/rolling?mode=hack#secret'), '/rolling')
  assert.equal(returnPath('/postcards?month=12&day=2026-12-25'), '/postcards?month=12&day=2026-12-25')
  assert.equal(returnPath('/postcards?month=99&day=invalid'), '/postcards')
  assert.equal(returnPath('/letters?view=sleigh'), '/letters?view=sleigh')
})
