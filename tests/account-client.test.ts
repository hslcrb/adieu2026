import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  googleProblem,
  getAccount,
  startGoogle,
  sessionChanged,
  signOut,
  invalidateAccountInspection,
  notifyTabs,
} from '../lib/account'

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

type TestScope = import('node:test').TestContext

function replace(t: TestScope, key: string, value: unknown) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, key)
  Object.defineProperty(globalThis, key, { configurable: true, value })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, key, prior)
    else Reflect.deleteProperty(globalThis, key)
  })
}

function fakeStorage() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => values.set(name, value),
    removeItem: (name: string) => values.delete(name),
  }
}

test('a share opens an isolated sign-in tab and neither tab persists its link or fragment', async (t) => {
  const parent = fakeStorage()
  const child = fakeStorage()
  const key = 'x'.repeat(43)
  const shared = '/home/' + 'y'.repeat(43) + '#' + key
  parent.setItem('adieu:google-return', shared)
  let destination = ''
  const popup = {
    opener: {} as unknown,
    sessionStorage: child,
    closed: false,
    location: {
      replace(value: string) {
        destination = value
      },
    },
    close() {
      this.closed = true
    },
  }
  replace(t, 'sessionStorage', parent)
  replace(t, 'window', { open: () => popup })
  replace(t, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(popup.opener, null)
    assert.equal(url, '/api/auth/google/start')
    assert.equal(init.body, '{}')
    return Response.json({ url: 'https://accounts.google.com/auth' })
  })
  await startGoogle(shared)
  assert.equal(destination, 'https://accounts.google.com/auth')
  assert.equal(parent.values.size, 0)
  assert.deepEqual([...child.values.values()], ['friend-window'])
})

test('a blocked popup returns to account with an explicit reopen notice, not a saved share', async (t) => {
  const storage = fakeStorage()
  const page = {
    search: '',
    assign: (url: string) => {
      assert.equal(url, 'https://accounts.google.com/auth')
    },
  }
  replace(t, 'window', { open: () => null })
  replace(t, 'location', page)
  replace(t, 'sessionStorage', storage)
  replace(t, 'BroadcastChannel', undefined)
  replace(t, 'fetch', async (url: string) => {
    if (url.endsWith('start')) return Response.json({ url: 'https://accounts.google.com/auth' })
    if (url.endsWith('status')) return Response.json({ pending: true, target: 'new', googleEnabled: true })
    return Response.json({ signedIn: true, googleLinked: true, mode: 'setup', vault: 'new' })
  })
  await startGoogle('/result/' + 'r'.repeat(43) + '#' + 's'.repeat(43))
  assert.deepEqual([...storage.values.values()], ['friend'])
  page.search = '?adieu_google=ready'
  const result = await getAccount()
  assert.equal(result.destination, '/account')
  assert.equal(result.friendReturn, true)
  assert.equal(storage.values.size, 0)
})

test('a pending target can request a legacy device key only with an explicit server signal', async (t) => {
  let reads = 0
  let needsLegacyKey = false
  replace(t, 'localStorage', {
    getItem() {
      reads++
      return null
    },
  })
  replace(t, 'fetch', async (path: string, init: RequestInit) => {
    if (path.endsWith('status'))
      return Response.json({
        signedIn: true,
        mode: 'legacy',
        vault: 'previous',
        pending: true,
        target: 'next',
        needsLegacyKey,
      })
    assert.equal(init.body, '{}')
    return Response.json({ mode: 'sealed', signedIn: true, googleLinked: true, vault: 'next' })
  })
  await getAccount()
  assert.equal(reads, 0)
  needsLegacyKey = true
  await getAccount()
  assert.equal(reads, 1)
})

test('tab focus checks never redeem pending tickets and detect a changed account', async (t) => {
  let pending = true
  replace(t, 'fetch', async (url: string) => {
    assert.equal(url, '/api/auth/status')
    return Response.json({ signedIn: true, mode: 'sealed', vault: 'new', pending })
  })
  const account = { signedIn: true, googleEnabled: true, mode: 'sealed' as const, vault: 'old' }
  assert.equal(await sessionChanged(account), false)
  pending = false
  assert.equal(await sessionChanged(account), true)
  assert.equal(await sessionChanged({ ...account, vault: 'new' }), false)
})

test('a different browser tab leaves pending Google verification to the callback and drops old fragment storage', async (t) => {
  const storage = fakeStorage()
  storage.setItem('adieu:google-return', '/home/' + 'a'.repeat(43) + '#' + 'b'.repeat(43))
  replace(t, 'window', {})
  replace(t, 'location', { search: '' })
  replace(t, 'sessionStorage', storage)
  replace(t, 'fetch', async (url: string) => {
    assert.equal(url, '/api/auth/status')
    return Response.json({ signedIn: false, googleEnabled: true, pending: true, target: 'another' })
  })
  assert.equal((await getAccount()).signedIn, false)
  assert.equal(storage.values.size, 0)
})

test('a stale account inspection cannot restore state after a session boundary', async (t) => {
  replace(t, 'fetch', async () => Response.json({ signedIn: false, googleEnabled: true }))
  const earlier = getAccount()
  invalidateAccountInspection()
  const later = getAccount()
  await assert.rejects(earlier, /계정 상태/)
  assert.equal((await later).signedIn, false)
})

test('local logout and remote-tab notification happen before a failed network request', async (t) => {
  const events: string[] = []
  const page = new EventTarget()
  page.addEventListener('adieu:session-ended', () => events.push('this tab'))
  page.addEventListener('adieu:logout-failed', () => events.push('retry'))
  replace(t, 'window', page)
  let channels = 0
  replace(
    t,
    'BroadcastChannel',
    class {
      constructor() {
        channels++
      }
      postMessage(message: string) {
        events.push(message)
      }
      close() {}
    },
  )
  replace(t, 'fetch', async () => {
    events.push('network')
    throw new Error('offline')
  })
  notifyTabs('activity')
  notifyTabs('locked')
  await assert.rejects(signOut(), /offline/)
  assert.equal(channels, 1)
  assert.deepEqual(events, ['activity', 'locked', 'signed-out', 'this tab', 'network', 'retry'])
})

test('login sends no page details to Google and restores the exact view after cancellation', async (t) => {
  const storage = fakeStorage()
  const page = { search: '', assign: () => {} }
  replace(t, 'window', {})
  replace(t, 'sessionStorage', storage)
  replace(t, 'location', page)
  replace(t, 'fetch', async (path: string, init: RequestInit) => {
    if (path.endsWith('start')) {
      assert.equal(init.body, '{}')
      return Response.json({ url: 'https://accounts.google.com/signin' })
    }
    return Response.json({ pending: false, signedIn: false, googleEnabled: true })
  })
  await startGoogle('/my-home?room=album&body=private#private')
  assert.deepEqual([...storage.values.values()], ['/my-home?room=album'])
  page.search = '?adieu_google=cancelled'
  const result = await getAccount()
  assert.match(result.error!, /취소/)
  assert.equal(result.destination, '/my-home?room=album')
  assert.equal(storage.values.size, 0)
})

test('root login remembers only the feed filter and falls back to the feed without session storage', async (t) => {
  const storage = fakeStorage()
  const page = { search: '', assign: () => {} }
  replace(t, 'window', {})
  replace(t, 'sessionStorage', storage)
  replace(t, 'location', page)
  replace(t, 'BroadcastChannel', undefined)
  replace(t, 'fetch', async (path: string, init: RequestInit) => {
    if (path.endsWith('start')) {
      assert.equal(init.body, '{}')
      return Response.json({ url: 'https://accounts.google.com/signin' })
    }
    if (path.endsWith('status'))
      return Response.json({ pending: true, googleEnabled: true, target: 'same' })
    return Response.json({ signedIn: true, mode: 'sealed', vault: 'same', googleLinked: true })
  })
  await startGoogle()
  assert.deepEqual([...storage.values.values()], ['/'])
  await startGoogle('/?feed=photos&title=private#private')
  assert.deepEqual([...storage.values.values()], ['/?feed=photos'])
  page.search = '?adieu_google=ready'
  const state = await getAccount()
  assert.equal(state.destination, '/?feed=photos')
  assert.equal(state.continueWithPasskey, true)
  assert.equal(storage.values.size, 0)
  assert.equal((await getAccount()).destination, '/')
})

test('a successful return to a question can continue with a passkey only once', async (t) => {
  const storage = fakeStorage()
  const page = { search: '?adieu_google=ready' }
  replace(t, 'window', {})
  replace(t, 'sessionStorage', storage)
  replace(t, 'location', page)
  replace(t, 'BroadcastChannel', undefined)
  storage.setItem('adieu:google-return', '/review?step=4')
  replace(t, 'fetch', async (path: string) => {
    if (path.endsWith('status') && page.search)
      return Response.json({ pending: true, googleEnabled: true, target: 'same' })
    return Response.json({ signedIn: true, mode: 'sealed', vault: 'same', googleLinked: true })
  })
  const state = await getAccount()
  assert.equal(state.destination, '/review?step=4')
  assert.equal(state.continueWithPasskey, true)
  page.search = ''
  assert.equal((await getAccount()).continueWithPasskey, false)
  assert.equal(storage.values.size, 0)
})
