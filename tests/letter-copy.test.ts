import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { LetterCopy } from '../components/LetterCopy'
import { changeLetterCopy } from '../lib/letter-copy'
import { createMaster } from '../lib/envelopes'
import { forgetMemory, lockEpoch, rememberMemory } from '../lib/memory-session'

const item = {
  id: 'a'.repeat(22),
  createdAt: 1,
  deliverAt: 2,
  from: '작년의 나',
  body: '한 해 고생했어.\n새해 복 많이 받아!',
  gifticon: { image: 'private-barcoded-image' },
  mood: 'winter',
}
const legacy = { mode: 'legacy', vault: 'v'.repeat(43) } as const
const sealed = { ...legacy, mode: 'sealed' } as const

function mockApi(t: TestContext, respond = () => Response.json({ ok: true })) {
  const calls: { url: string; init: RequestInit }[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return respond()
  })
  return calls
}

test('opening a letter makes no request and does not leak its contents into the copy controls', t => {
  const calls = mockApi(t)
  const render = (unreadable: boolean) =>
    renderToStaticMarkup(createElement(LetterCopy, { account: sealed, item: { ...item, unreadable } }))
  assert.equal(render(true), '')
  const html = render(false)
  assert.match(html, /<details>/)
  assert.match(html, /사본만 삭제/)
  assert.match(html, /AES-GCM/)
  for (const hidden of [item.id, item.from, item.body, item.gifticon.image, legacy.vault])
    assert.ok(!html.includes(hidden))
  assert.equal(calls.length, 0)
})

test('the copy replaces only sender and text, and deletion sends no text', async t => {
  const calls = mockApi(t)
  await changeLetterCopy(item, legacy, 'save')
  await changeLetterCopy(item, legacy, 'remove')
  assert.deepEqual(calls.map(call => call.init.method), ['PUT', 'DELETE'])
  for (const { url, init } of calls) {
    assert.equal(url, '/api/mesh/letters/' + item.id)
    assert.equal(init.mode, 'same-origin')
    assert.equal(init.credentials, 'same-origin')
    assert.equal(init.redirect, 'error')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.referrerPolicy, 'strict-origin')
    const headers = new Headers(init.headers)
    assert.equal(headers.get('X-Adieu-Vault'), legacy.vault)
    assert.equal(headers.has('X-Adieu-Unlock'), false)
    assert.equal(headers.has('Authorization'), false)
  }
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { from: item.from, body: item.body })
  assert.equal(calls[1].init.body, undefined)
})

test('only the current unlocked vault may copy a delivered, readable letter', async t => {
  const calls = mockApi(t)
  await assert.rejects(changeLetterCopy(item, sealed, 'save'))
  await assert.rejects(changeLetterCopy(item, { ...legacy, mode: 'setup' }, 'save'))
  await assert.rejects(changeLetterCopy({ ...item, unreadable: true }, legacy, 'save'))
  await assert.rejects(changeLetterCopy({ ...item, id: '../another' }, legacy, 'save'))
  await assert.rejects(changeLetterCopy({ ...item, body: '  ' }, legacy, 'save'))
  assert.equal(calls.length, 0)
  t.after(forgetMemory)
  rememberMemory({
    master: await createMaster(),
    generation: 1,
    vault: sealed.vault,
    proof: 'p'.repeat(43),
    owner: 'never-export',
    ring: { publicKey: 'local-only', privateKey: {} },
  }, lockEpoch())
  await assert.rejects(changeLetterCopy(item, { ...sealed, vault: 'w'.repeat(43) }, 'save'))
  await assert.rejects(changeLetterCopy(item, legacy, 'save'))
  assert.equal(calls.length, 0)
  for (const action of ['save', 'remove'] as const) await changeLetterCopy(item, sealed, action)
  for (const { init } of calls) {
    assert.equal(new Headers(init.headers).get('X-Adieu-Unlock'), 'p'.repeat(43))
    assert.doesNotMatch(String(init.body), /never-export|local-only|private-barcoded-image/)
  }
  forgetMemory()
  await assert.rejects(changeLetterCopy(item, sealed, 'remove'))
  assert.equal(calls.length, 2)
})

test('failed requests and fallback HTML never produce false acknowledgments or raw server errors', async t => {
  const responses = [
    Response.json({ error: 'secret' }, { status: 403 }),
    new Response('<h1>secret</h1>'),
    Response.json({ ok: false, error: 'secret' }),
    Response.json({ error: 'secret' }, { status: 429 }),
    new Response('{', { headers: { 'Content-Type': 'application/json' } }),
  ]
  mockApi(t, () => responses.shift()!)
  for (const message of [/Google/, /편지함/, /편지함/, /요청/, /편지함/]) {
    await assert.rejects(changeLetterCopy(item, legacy, 'save'), error => {
      assert.match(String(error), message)
      assert.doesNotMatch(String(error), /secret/)
      return true
    })
  }
})
