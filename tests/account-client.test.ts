import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getAccount, openAfterGoogle, startGoogle } from '../lib/account'

test('neither a local key nor a recovery code can start an unauthenticated session', async () => {
  const original = globalThis.fetch
  const requests: string[] = []
  try {
    globalThis.fetch = async (url) => {
      requests.push(String(url))
      return Response.json({ googleEnabled: true, pending: false, signedIn: false })
    }
    await assert.rejects(startGoogle(false), /개인정보/)
    await assert.rejects(openAfterGoogle(), /Google 인증/)
    await assert.rejects(openAfterGoogle('AD26-' + 'A'.repeat(43)), /Google 인증/)
    assert.deepEqual(requests, ['/api/auth/status', '/api/auth/status'])
  } finally {
    globalThis.fetch = original
  }
})

test('a Google ticket without a matching key pauses for an explicit vault choice', async () => {
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const original = globalThis.fetch
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: () => null },
    })
    for (const target of [undefined, 'B'.repeat(43)]) {
      globalThis.fetch = async (url) => {
        assert.equal(url, '/api/auth/status')
        return Response.json({ googleEnabled: true, pending: true, target, signedIn: false })
      }
      const state = await getAccount()
      assert.equal(state.signedIn, false)
      assert.equal(state.pending, true)
      assert.equal(state.needsKey, !!target)
    }
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage)
    else Reflect.deleteProperty(globalThis, 'localStorage')
    globalThis.fetch = original
  }
})
