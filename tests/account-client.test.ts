import assert from 'node:assert/strict'
import { test } from 'node:test'
import { googleProblem, getAccount, startGoogle } from '../lib/account'

test('a login click goes straight to Google, an anonymous page has no session', async () => {
  const old = globalThis.fetch
  const loc = Object.getOwnPropertyDescriptor(globalThis, 'location')
  let goto = ''
  try {
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: {
        assign: (url: string) => {
          goto = url
        },
      },
    })
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith('status')) return Response.json({ signedIn: false, googleEnabled: true })
      assert.equal(url, '/api/auth/google/start')
      assert.deepEqual(JSON.parse(String(init?.body)), {})
      return Response.json({ url: 'https://accounts.google.com/signin' })
    }
    assert.equal((await getAccount()).signedIn, false)
    await startGoogle()
    assert.equal(goto, 'https://accounts.google.com/signin')
  } finally {
    globalThis.fetch = old
    if (loc) Object.defineProperty(globalThis, 'location', loc)
    else Reflect.deleteProperty(globalThis, 'location')
  }
})
test('only a verified Google pending ticket is redeemed, empty legacy storage is fine', async () => {
  const old = globalThis.fetch
  const paths: string[] = []
  try {
    globalThis.fetch = async (url) => {
      paths.push(String(url))
      return String(url).endsWith('status')
        ? Response.json({ signedIn: false, googleEnabled: true, pending: true })
        : Response.json({ error: 'google' }, { status: 403 })
    }
    await assert.rejects(getAccount(), /Google/)
    assert.deepEqual(paths, ['/api/auth/status', '/api/auth/session'])
  } finally {
    globalThis.fetch = old
  }
})

test('callback messages distinguish account, cookie and provider failures without reflecting arbitrary input', () => {
  assert.match(googleProblem('cookie')!, /쿠키/)
  assert.match(googleProblem('cancelled')!, /취소/)
  assert.match(googleProblem('client')!, /G04/)
  assert.match(googleProblem('token')!, /G07/)
  for (const key of ['ready', '__proto__', 'malicious text', '', null])
    assert.equal(googleProblem(key), undefined)
})
