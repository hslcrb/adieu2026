import assert from 'node:assert/strict'
import test from 'node:test'
import { inkHeight, inkPointLimit, inkWidth, validRollingInk } from '../lib/rolling-ink'
import { postRollingNote, type RollingNotePayload } from '../lib/rolling'

test('손글씨에는 종이 범위 안의 정수 좌표만 정해진 개수만큼 담는다', () => {
  assert.equal(validRollingInk([[[0, 0], [inkWidth, inkHeight]], [[5, 12]]]), true)
  assert.equal(validRollingInk([]), false)
  assert.equal(validRollingInk([[]]), false)
  assert.equal(validRollingInk([[[inkWidth + 1, 0]]]), false)
  assert.equal(validRollingInk([[[1, -1]]]), false)
  assert.equal(validRollingInk([[[1.2, 0]]]), false)
  assert.equal(validRollingInk([[...Array.from({ length: inkPointLimit + 1 }, () => [1, 2])]]), false)
})

test('가장 큰 손글씨와 800자 설명도 기존 Worker 요청 한도 안에 들어간다', async (t) => {
  const existingBoxLimit = 16_000
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 201 }))
  const note: RollingNotePayload = {
    author: '\u0000'.repeat(32),
    body: '\u0000'.repeat(800),
    font: 'gowun',
    paper: 5,
    tilt: 17.123456789012345,
    x: 99.12345678901234,
    y: 99.12345678901234,
    replyTo: '\u0000'.repeat(32),
    sticker: '\u0000'.repeat(24),
    ink: Array.from({ length: inkPointLimit }, () => [[inkWidth, inkHeight]]),
  }
  const fixture = Buffer.alloc(32).toString('base64url')
  await postRollingNote(fixture, fixture, note)
  assert.equal(fetchMock.mock.callCount(), 1)
  const [, request] = fetchMock.mock.calls[0].arguments as unknown as [string, RequestInit]
  assert.ok(Buffer.byteLength(String(request.body)) < existingBoxLimit)
})
