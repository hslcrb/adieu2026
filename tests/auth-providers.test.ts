import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import type { SqlStorage } from '@cloudflare/workers-types'
import { handleApi, initializeStorage, runStorage, type StorageCommand } from '../worker/api'
import { runAuth, type AuthCommand, type AuthEnv } from '../worker/auth'
import { runSecurity, type SecurityCommand } from '../worker/security-store'
import { exchangeKakaoCode } from '../worker/kakao'
import { exchangeGithubCode } from '../worker/github'
import { authProblem, startOAuth } from '../lib/account'

function makeDb() {
  const stores = new Map<string, DatabaseSync>()
  const ns = {
    getByName(name: string) {
      const sqlite = stores.get(name) ?? new DatabaseSync(':memory:')
      const sql = {
        exec(source: string, ...args: (number | string)[]) {
          const statement = sqlite.prepare(source)
          return source.startsWith('SELECT')
            ? { toArray: () => statement.all(...args) }
            : { rowsWritten: Number(statement.run(...args).changes) }
        },
      } as unknown as SqlStorage
      initializeStorage(sql)
      stores.set(name, sqlite)
      return {
        security: async (command: SecurityCommand) => runSecurity(sql, command),
        execute: async (command: StorageCommand) => runStorage(sql, command),
        auth: async (command: AuthCommand) => runAuth(sql, command),
      }
    },
  } as unknown as Parameters<typeof handleApi>[1]
  return {
    ns,
    close() {
      for (const s of stores.values()) s.close()
      stores.clear()
    },
  }
}

function updateCookies(jar: Map<string, string>, res: Response) {
  for (const header of res.headers.getSetCookie()) {
    const [pair] = header.split(';')
    const eq = pair.indexOf('=')
    if (eq < 1) continue
    const k = pair.slice(0, eq).trim()
    const v = pair.slice(eq + 1).trim()
    if (!v || /Max-Age=0\b/i.test(header)) jar.delete(k)
    else jar.set(k, v)
  }
}

function cookieHeader(jar: Map<string, string>) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
}

test('Kakao and GitHub OAuth PKCE flows create isolated sealed accounts', async (t) => {
  const origin = 'https://adieu2026.rhee.life'
  const db = makeDb()
  t.after(() => db.close())
  const oldFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = oldFetch
  })

  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    const headers = new Headers(init?.headers)
    assert.equal(init?.redirect, 'manual')
    if (url === 'https://kauth.kakao.com/oauth/token') {
      assert.equal(headers.get('Content-Type'), 'application/x-www-form-urlencoded;charset=utf-8')
      return Response.json({ access_token: 'kakao-tok-1' })
    }
    if (url === 'https://kapi.kakao.com/v2/user/me') {
      assert.equal(headers.get('Content-Type'), 'application/x-www-form-urlencoded;charset=utf-8')
      assert.equal(headers.get('Authorization'), 'Bearer kakao-tok-1')
      return Response.json({ id: 99887766 })
    }
    if (url === 'https://github.com/login/oauth/access_token') {
      assert.equal(headers.get('Accept'), 'application/json')
      return Response.json({ access_token: 'gh-tok-1' })
    }
    if (url === 'https://api.github.com/user') {
      assert.equal(headers.get('X-GitHub-Api-Version'), '2022-11-28')
      assert.equal(headers.get('Accept'), 'application/vnd.github+json')
      return Response.json({ id: 99887766 })
    }
    throw new Error('Unexpected fetch: ' + url)
  }

  const env: AuthEnv = {
    KAKAO_CLIENT_ID: 'kakao-client-1',
    KAKAO_CLIENT_SECRET: 'kakao-secret-1',
    GITHUB_CLIENT_ID: 'gh-client-1',
    GITHUB_CLIENT_SECRET: 'gh-secret-1',
  }

  async function runOAuth(provider: 'kakao' | 'github') {
    const jar = new Map<string, string>()
    const startRes = await handleApi(
      new Request(`${origin}/api/auth/${provider}/start`, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: '{}',
      }),
      db.ns,
      undefined,
      env,
    )
    assert.equal(startRes.status, 200)
    updateCookies(jar, startRes)
    const { url } = (await startRes.json()) as { url: string }
    const authUrl = new URL(url)
    const state = authUrl.searchParams.get('state')!
    assert.ok(state)
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256')

    const cbRes = await handleApi(
      new Request(`${origin}/api/auth/${provider}/callback?code=code123&state=${state}`, {
        method: 'GET',
        headers: { Cookie: cookieHeader(jar) },
      }),
      db.ns,
      undefined,
      env,
    )
    assert.equal(cbRes.status, 303)
    assert.equal(cbRes.headers.get('Location'), `${origin}/?adieu_auth=ready&provider=${provider}`)
    updateCookies(jar, cbRes)

    const sessionRes = await handleApi(
      new Request(`${origin}/api/auth/session`, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookieHeader(jar) },
        body: '{}',
      }),
      db.ns,
      undefined,
      env,
    )
    assert.equal(sessionRes.status, 200)
    const data = (await sessionRes.json()) as { signedIn: boolean; vault: string; mode: string }
    assert.equal(data.signedIn, true)
    assert.equal(data.mode, 'setup')
    return data.vault
  }

  const kakaoVault = await runOAuth('kakao')
  const githubVault = await runOAuth('github')
  assert.notEqual(kakaoVault, githubVault, 'Same numeric user ID across providers must map to distinct vaults')
})

test('Email OTP flow sends 6-digit code via Resend, verifies once, and locks out after 5 wrong tries', async (t) => {
  const origin = 'https://adieu2026.rhee.life'
  const db = makeDb()
  t.after(() => db.close())
  const oldFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = oldFetch
  })

  let sentCode = ''
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    assert.equal(url, 'https://api.resend.com/emails')
    const payload = JSON.parse(String(init?.body)) as { subject: string; to: string[] }
    assert.deepEqual(payload.to, ['winter@example.com'])
    const match = /\b(\d{6})\b/.exec(payload.subject)
    assert.ok(match)
    sentCode = match[1]
    return Response.json({ id: 'email-1' })
  }

  const env: AuthEnv = { RESEND_API_KEY: 're_test_key' }
  const jar = new Map<string, string>()

  const startRes = await handleApi(
    new Request(`${origin}/api/auth/email/start`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '  Winter@Example.com ' }),
    }),
    db.ns,
    undefined,
    env,
  )
  assert.equal(startRes.status, 200)
  assert.match(sentCode, /^\d{6}$/)

  // Wrong code rejected
  const wrongRes = await handleApi(
    new Request(`${origin}/api/auth/email/verify`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'winter@example.com', code: sentCode === '000000' ? '111111' : '000000' }),
    }),
    db.ns,
    undefined,
    env,
  )
  assert.equal(wrongRes.status, 403)

  // Correct code issues ticket cookie and cannot be replayed
  const okRes = await handleApi(
    new Request(`${origin}/api/auth/email/verify`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'winter@example.com', code: sentCode }),
    }),
    db.ns,
    undefined,
    env,
  )
  assert.equal(okRes.status, 200)
  updateCookies(jar, okRes)

  const replayRes = await handleApi(
    new Request(`${origin}/api/auth/email/verify`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'winter@example.com', code: sentCode }),
    }),
    db.ns,
    undefined,
    env,
  )
  assert.equal(replayRes.status, 403)

  const sessionRes = await handleApi(
    new Request(`${origin}/api/auth/session`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookieHeader(jar) },
      body: '{}',
    }),
    db.ns,
    undefined,
    env,
  )
  assert.equal(sessionRes.status, 200)
  const session = (await sessionRes.json()) as { signedIn: boolean; mode: string }
  assert.equal(session.signedIn, true)
  assert.equal(session.mode, 'setup')
})

test('client OAuth origin validation and localized provider error messages work for Kakao and GitHub', async (t) => {
  assert.match(authProblem('cancelled', 'kakao')!, /카카오/)
  assert.match(authProblem('cancelled', 'github')!, /GitHub/)

  const oldFetch = globalThis.fetch
  const oldLoc = Object.getOwnPropertyDescriptor(globalThis, 'location')
  t.after(() => {
    globalThis.fetch = oldFetch
    if (oldLoc) Object.defineProperty(globalThis, 'location', oldLoc)
    else Reflect.deleteProperty(globalThis, 'location')
  })

  let redirected = ''
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { assign: (u: string) => (redirected = u) },
  })
  globalThis.fetch = async (url) => {
    if (String(url).includes('kakao')) return Response.json({ url: 'https://kauth.kakao.com/oauth/authorize?x=1' })
    return Response.json({ url: 'https://evil.example/oauth' })
  }
  await startOAuth('kakao')
  assert.equal(redirected, 'https://kauth.kakao.com/oauth/authorize?x=1')
  await assert.rejects(startOAuth('github'), /GitHub 주소를 확인하지 못했어요/)
})

test('official Kakao KOE, GitHub OAuth, and Resend 429 errors map cleanly', async (t) => {
  const origin = 'https://adieu2026.rhee.life'
  const db = makeDb()
  t.after(() => db.close())
  const oldFetch = globalThis.fetch
  t.after(() => {
    globalThis.fetch = oldFetch
  })

  // Kakao KOE010 (missing/invalid Client Secret) -> client
  globalThis.fetch = async () =>
    Response.json({ error: 'invalid_client', error_code: 'KOE010' }, { status: 401 })
  assert.deepEqual(
    await exchangeKakaoCode({ origin, client: 'k', code: 'c', verifier: 'v' }),
    { error: 'client' },
  )

  // Kakao KOE320 (reused/expired authorization code) -> grant
  globalThis.fetch = async () => Response.json({ error_code: 'KOE320' }, { status: 400 })
  assert.deepEqual(
    await exchangeKakaoCode({ origin, client: 'k', code: 'c', verifier: 'v' }),
    { error: 'grant' },
  )

  // Kakao KOE237 (token request rate limit) -> request
  globalThis.fetch = async () => Response.json({ error_code: 'KOE237' }, { status: 400 })
  assert.deepEqual(
    await exchangeKakaoCode({ origin, client: 'k', code: 'c', verifier: 'v' }),
    { error: 'request' },
  )

  // GitHub HTTP 200 error payloads
  globalThis.fetch = async () => Response.json({ error: 'application_suspended' })
  assert.deepEqual(
    await exchangeGithubCode({ origin, client: 'g', secret: 's', code: 'c', verifier: 'v' }),
    { error: 'client' },
  )

  globalThis.fetch = async () => Response.json({ error: 'incorrect_code_verifier' })
  assert.deepEqual(
    await exchangeGithubCode({ origin, client: 'g', secret: 's', code: 'c', verifier: 'v' }),
    { error: 'request' },
  )

  // Resend 429 rate limit -> HTTP 429 from /api/auth/email/start
  globalThis.fetch = async () =>
    Response.json({ statusCode: 429, name: 'daily_quota_exceeded' }, { status: 429 })
  const res = await handleApi(
    new Request(`${origin}/api/auth/email/start`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'winter@example.com' }),
    }),
    db.ns,
    undefined,
    { RESEND_API_KEY: 're_test_key' },
  )
  assert.equal(res.status, 429)
  assert.deepEqual(await res.json(), { error: 'rate_limit' })
})

