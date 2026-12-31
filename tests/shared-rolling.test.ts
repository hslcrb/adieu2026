import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sharedInvitation, sharedRolling } from '../lib/shared-rolling'
import { handleMesh, type MeshEnv } from '../worker/mesh'
import { postRollingNote, type RollingNotePayload } from '../lib/rolling'

const code = 'ABCDEFGHJKLMN234'
const grouped = 'abcd-efgh jklm-n234'
const link = sharedRolling + '#join=' + code

test('friend codes and trusted invite links produce a fixed fragment-only destination', () => {
  for (const value of [code, grouped, link, '  ' + sharedRolling + '#join=' + grouped + '  '])
    assert.equal(sharedInvitation(value), link)
  for (const value of [
    '', '123', code + 'X', code.slice(1), '0' + code.slice(1), 'I' + code.slice(1),
    'O' + code.slice(1), '1' + code.slice(1), 'Ａ' + code.slice(1), link + '&token=extra',
    'https://other.invalid/rolling/#join=' + code, sharedRolling + '?t=1#join=' + code,
    'https://adieu2026.rhee.life/roll/' + 'a'.repeat(43) + '#' + 'b'.repeat(43),
  ]) assert.equal(sharedInvitation(value), null, value)
})

test('Adieu serves only public counters and sends no input to the read-only binding', async () => {
  const summary = { version: 1, publicSheets: 5, latestCount: 7, capacity: 12 }
  let calls = 0
  const env = {
    ROLLING_PUBLIC: {
      async overview(...args: unknown[]) {
        calls++
        assert.deepEqual(args, [])
        return { ...summary, private: 'must not be forwarded' }
      },
    },
  } as unknown as MeshEnv
  const url = 'https://adieu2026.rhee.life/api/mesh/rolling'
  const read = (init?: RequestInit, query = '') => handleMesh(new Request(url + query, init), env)
  const response = await read({ headers: { cookie: 'unused=1' } })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Cache-Control')!, /no-store/)
  assert.deepEqual(await response.json(), summary)
  assert.equal((await read({ method: 'POST' })).status, 405)
  assert.equal((await read({}, '?code=x')).status, 403)
  for (const headers of [
    { Origin: 'https://other.invalid' },
    { 'Sec-Fetch-Site': 'same-site' },
    { 'Sec-Fetch-Dest': 'document' },
  ] as HeadersInit[]) assert.equal((await read({ headers })).status, 403)
  assert.equal(calls, 1)
  summary.latestCount = 13
  assert.equal((await read()).status, 503)
  delete env.ROLLING_PUBLIC
  assert.equal((await read()).status, 503)
})

test('only app fonts can be selected for encrypted notes', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response())
  const key = Buffer.alloc(32).toString('base64url')
  const note = { author: '바다', body: '건강하자', x: 0, y: 0, tilt: 0, paper: 0 }
  for (const font of ['__proto__', 'constructor', 'url(fake)', null, 0])
    await assert.rejects(postRollingNote(key, key, { ...note, font } as RollingNotePayload))
  assert.equal(request.mock.callCount(), 0)
})
