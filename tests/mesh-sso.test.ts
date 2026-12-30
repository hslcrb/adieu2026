import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import type { SqlStorage } from '@cloudflare/workers-types'
import { base, meshApi, sites, subject, type Action } from '../mesh/edge.js'
import { handleApi } from '../worker/api'
import { digest, random, runAuth, type AuthCommand } from '../worker/auth'
import { exchange, handleMesh, perform, type MeshEnv } from '../worker/mesh'
import { runMesh, type MeshCommand } from '../worker/mesh-store'
import { oidcKeys, signIdentity } from './oidc-fixture'

const session = '__Host-202627'
const flow = '__Host-202627-flow'
const origin = (app: string) => sites[app][1]
const redirect = (response: Response) => {
  assert.equal(response.status, 303)
  assert.match(response.headers.get('Cache-Control')!, /no-store/)
  assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer')
  return response.headers.get('Location')!
}

// One SQLite database per Durable Object. The RPC adapters fix the audience
// like the production bindings. The browser sends only cookies for this host.
function fixture(t: TestContext) {
  const stores = new Map<string, DatabaseSync>()
  t.after(() => { for (const db of stores.values()) db.close() })
  const namespace = {
    getByName(name: string) {
      const db = stores.get(name) ?? new DatabaseSync(':memory:')
      stores.set(name, db)
      const sql = {
        exec(source: string, ...args: (string | number)[]) {
          const statement = db.prepare(source)
          return source.startsWith('SELECT')
            ? { toArray: () => statement.all(...args) }
            : { rowsWritten: Number(statement.run(...args).changes) }
        },
      } as unknown as SqlStorage
      return {
        auth: async (command: AuthCommand) => runAuth(sql, command),
        mesh: async (command: MeshCommand) => runMesh(sql, command),
      }
    },
  }
  const env = {
    VAULT: namespace as unknown as MeshEnv['VAULT'],
    GOOGLE_CLIENT_ID: 'test-client',
    GOOGLE_CLIENT_SECRET: 'test-only',
    VAULT_WRAPPING_KEY: '45'.repeat(32),
  }
  function browser() {
    const cookies = new Map<string, Map<string, string>>()
    const jar = (app: string) => {
      if (!cookies.has(app)) cookies.set(app, new Map())
      return cookies.get(app)!
    }
    const request = async (app: string, path: string, init: RequestInit = {}) => {
      const url = new URL(path, origin(app) + base)
      assert.equal(url.origin, origin(app))
      const req = new Request(url, init)
      if (req.method !== 'GET' && !req.headers.has('Origin')) req.headers.set('Origin', url.origin)
      if (!req.headers.has('Cookie'))
        req.headers.set('Cookie', [...jar(app)].map(([k, v]) => k + '=' + v).join('; '))
      const MAIL = {
        exchange: (code: string, verifier: string) => exchange(env, app, code, verifier),
        perform: (credential: string, cmd: Action) => perform(env, app, credential, cmd),
      }
      const response = app !== 'adieu' ? await meshApi(req, { MAIL }, app)
        : url.pathname.startsWith(base) ? await handleMesh(req, env)
        : await handleApi(req, env.VAULT, undefined, env)
      for (const cookie of response.headers.getSetCookie()) {
        assert.match(cookie, /^__Host-[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=\d+$/)
        const [name, value] = cookie.split(';')[0].split('=')
        if (value) jar(app).set(name, value)
        else jar(app).delete(name)
      }
      return response
    }
    const authorize = async (app: string, prompt = 'none') => {
      const url = new URL(redirect(await request(app, 'login?prompt=' + prompt)))
      const [state, verifier] = jar(app).get(flow)!.split('.')
      assert.equal(url.origin, origin('adieu'))
      assert.equal(url.searchParams.get('app'), app)
      assert.equal(url.searchParams.get('state'), state)
      assert.equal(url.searchParams.get('challenge'), await digest(verifier))
      assert.ok(!url.href.includes(verifier))
      return url
    }
    const codeFor = async (app: string) => {
      const auth = await authorize(app)
      const callback = new URL(redirect(await request('adieu', auth.href)))
      assert.equal(callback.origin, origin(app))
      const code = callback.searchParams.get('code')!
      assert.ok(code)
      const [state, verifier] = jar(app).get(flow)!.split('.')
      assert.equal(callback.searchParams.get('state'), state)
      return { callback, code, verifier }
    }
    const finish = async (app: string, url: string) => {
      const res = await request(app, url)
      assert.equal(redirect(res), '/?mesh=ready')
      assert.match(res.headers.getSetCookie().find(v => v.startsWith(session + '='))!, /Max-Age=604800$/)
      assert.ok(!jar(app).has(flow))
      return jar(app).get(session)!
    }
    const connect = async (app: string) => finish(app, (await codeFor(app)).callback.href)
    const login = async () => {
      const id = random(), secret = random()
      const result = await namespace.getByName('member:' + id).auth({
        op: 'admit', google: random(), hash: await digest('__Host-adieu/' + secret), placeholder: random(), create: true,
      })
      assert.ok(result.ok)
      jar('adieu').set('__Host-adieu', id + '.' + secret)
      return id
    }
    return { jar, request, authorize, codeFor, finish, connect, login }
  }
  return { browser, env, stores }
}

function post(data: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
}

test('a silent visit stays anonymous, Google login resumes only the initiating app and reuses that session', async t => {
  const { browser, env } = fixture(t)
  const b = browser()
  const silent = await b.authorize('school')
  const guest = redirect(await b.request('adieu', silent.href))
  assert.equal(redirect(await b.request('school', guest)), '/?mesh=guest')
  assert.equal(b.jar('school').has(session), false)
  assert.equal(b.jar('adieu').size, 0)

  const url = await b.authorize('closet', 'login')
  const google = new URL(redirect(await b.request('adieu', url.href)))
  const query = google.searchParams
  assert.equal(google.origin, 'https://accounts.google.com')
  assert.equal(query.get('scope'), 'openid')
  assert.equal(query.get('redirect_uri'), origin('adieu') + '/api/auth/google/callback')
  assert.equal(query.get('code_challenge_method'), 'S256')
  let exchanges = 0
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    if (path === 'https://www.googleapis.com/oauth2/v3/certs') return oidcKeys()
    assert.equal(path, 'https://oauth2.googleapis.com/token')
    const tokenBody = new URLSearchParams(String(init.body))
    assert.equal(await digest(tokenBody.get('code_verifier')!), query.get('code_challenge'))
    assert.equal(tokenBody.get('redirect_uri'), query.get('redirect_uri'))
    exchanges++
    return Response.json({ id_token: signIdentity({ sub: 'test-account', aud: env.GOOGLE_CLIENT_ID, nonce: query.get('nonce')! }) })
  })
  const auth = await b.request('adieu', query.get('redirect_uri') + '?code=fixture&state=' + query.get('state'), {
    headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'document' },
  })
  const landing = new URL(redirect(auth))
  assert.equal(landing.searchParams.get('adieu_google'), 'ready')
  assert.equal(landing.searchParams.get('mesh_resume'), '1')
  assert.equal((await b.request('adieu', '/api/auth/session', post({}))).status, 200)
  const callback = redirect(await b.request('adieu', 'resume'))
  await b.finish('closet', callback)
  assert.equal((await b.request('adieu', 'resume')).status, 400)
  await b.connect('shore')
  assert.equal(exchanges, 1)
  for (const app of ['closet', 'shore']) {
    assert.equal((await (await b.request(app, 'session')).json()).signedIn, true)
    assert.deepEqual([...b.jar(app).keys()], [session])
  }
  assert.equal(b.jar('adieu').has(session), false)
})

test('state, PKCE, audience, expiry and atomic redemption bind a code to exactly one app and browser', async t => {
  const { browser, env } = fixture(t)
  const b = browser()
  await b.login()
  const { code, callback, verifier } = await b.codeFor('school')
  assert.equal((await browser().request('school', callback.href)).status, 403)
  const wrong = new URL(callback)
  wrong.searchParams.set('state', random())
  assert.equal((await b.request('school', wrong.href)).status, 403)
  assert.equal(await exchange(env, 'school', code, random()), null)
  assert.equal(await exchange(env, 'closet', code, verifier), null)
  const results = await Promise.all([exchange(env, 'school', code, verifier), exchange(env, 'school', code, verifier)])
  assert.equal(results.filter(Boolean).length, 1)
  assert.equal(redirect(await b.request('school', callback.href)), '/?mesh=expired')
  assert.equal(b.jar('school').has(session), false)
  const credential = results.find(Boolean)!
  assert.equal(await perform(env, 'closet', credential, { op: 'list' }), null)
  assert.equal(await perform(env, 'school', code, { op: 'list' }), null)
  const old = await b.codeFor('closet')
  const now = Date.now()
  const clock = t.mock.method(Date, 'now', () => now + 61_000)
  assert.equal(await exchange(env, 'closet', old.code, old.verifier), null)
  clock.mock.mockImplementation(() => now + 7 * 86_400_000)
  assert.equal(await perform(env, 'school', credential, { op: 'list' }), null)
  assert.equal((await (await b.request('adieu', 'session')).json()).signedIn, true)
})

test('four app sessions see one personal inbox, separate subjects and no other account; logout revokes all', async t => {
  const { browser, env, stores } = fixture(t)
  const b = browser()
  const id = await b.login()
  const apps = ['school', 'closet', 'countdown', 'shore']
  const subjects = new Set()
  for (const app of apps) {
    const credential = await b.connect(app)
    const reply = await perform(env, app, credential, { op: 'status' })
    assert.ok(reply && 'subject' in reply && reply.subject && reply.subject !== id)
    subjects.add(reply.subject)
    assert.ok(!credential.includes(id))
  }
  assert.equal(subjects.size, 4)
  const body = '한 해 수고했어. 다시 만나자!'
  const write = await b.request('school', 'letters', post({ body, from: 'spoof', source: 'adieu', copy: true }))
  assert.deepEqual(await write.json(), { ok: true })
  const list = await b.request('countdown', 'letters')
  assert.match(list.headers.get('Cache-Control')!, /no-store/)
  const { letters } = await list.json()
  assert.equal(letters.length, 1)
  assert.equal(letters[0].source, 'school')
  assert.equal(letters[0].from, '나에게')
  assert.equal(letters[0].copy, false)
  assert.equal(letters[0].body, body)
  const stored = stores.get('member:' + id)!.prepare('SELECT * FROM mesh_mail').all()
  assert.equal(stored.length, 1)
  assert.ok(!JSON.stringify(stored).includes(body))
  assert.deepEqual((await (await b.request('adieu', 'letters')).json()).letters, letters)

  const other = browser()
  await other.login()
  await other.connect('shore')
  assert.deepEqual(await (await other.request('shore', 'letters')).json(), { letters: [] })
  const path = 'letters/' + letters[0].id
  await other.request('shore', path, { method: 'DELETE' })
  assert.deepEqual((await (await b.request('closet', 'letters')).json()).letters, letters)
  assert.equal((await b.request('shore', path, { method: 'DELETE' })).status, 200)
  assert.deepEqual(await (await b.request('school', 'letters')).json(), { letters: [] })

  const pending = await b.codeFor('school')
  const logout = await b.request('closet', 'logout', { method: 'POST' })
  assert.equal(logout.status, 200)
  assert.ok(!b.jar('closet').has(session))
  assert.equal(await exchange(env, 'school', pending.code, pending.verifier), null)
  for (const app of ['adieu', ...apps]) {
    assert.equal((await (await b.request(app, 'session')).json()).signedIn, false)
    assert.equal((await b.request(app, 'letters')).status, 401)
  }
  assert.equal((await (await other.request('shore', 'session')).json()).signedIn, true)
})

test('unregistered redirects, cross-origin writes, forged copies and malformed requests are rejected', async t => {
  const { browser, env } = fixture(t)
  const b = browser()
  assert.equal((await b.request('school', 'letters')).status, 401)
  await b.login()
  const bad = await b.authorize('school')
  bad.searchParams.set('app', 'unregistered')
  assert.equal((await b.request('adieu', bad.href)).status, 400)
  bad.searchParams.set('app', 'school')
  bad.searchParams.set('redirect_uri', 'https://example.invalid')
  assert.equal((await b.request('adieu', bad.href)).status, 400)
  const token = await b.connect('school')
  const data = { body: '한 줄' }
  const dup = session + '=' + token + '; ' + session + '=' + token
  assert.equal((await b.request('school', 'letters', { headers: { Cookie: dup } })).status, 401)
  for (const [name, value] of [['Origin', origin('closet')], ['Sec-Fetch-Site', 'same-site'], ['Sec-Fetch-Dest', 'document']]) {
    const headers = { 'Content-Type': 'application/json', [name]: value }
    assert.equal((await b.request('school', 'letters', { ...post(data), headers })).status, 403)
  }
  const id = 'x'.repeat(22)
  assert.equal((await b.request('school', 'letters/' + id, { ...post(data), method: 'PUT' })).status, 404)
  assert.equal(await perform(env, 'school', token, { op: 'copy', id, data }), null)
  assert.equal((await b.request('adieu', 'letters/' + id, { ...post(data), method: 'PUT' })).status, 403)
  assert.equal((await b.request('school', 'letters', post({ body: '  ' }))).status, 400)
  assert.equal((await b.request('school', 'letters', post({ body: 'a'.repeat(4001) }))).status, 413)
  assert.equal((await b.request('school', 'letters', { ...post(data), body: '{' })).status, 400)
  assert.deepEqual(await (await b.request('school', 'letters')).json(), { letters: [] })
})

test('during a rolling deployment a missing Adieu entrypoint disables login and leaves other links usable', async () => {
  const env = {
    MAIL: {},
    PEER_ADIEU: { highlight() { throw new Error('entrypoint unavailable') } },
    DIRECTORY: { list() { return { version: 1, site: 'school', items: [{ id: 'closet', detail: '교복실' }] } } },
  }
  const api = (path: string) => meshApi(new Request(origin('school') + base + path), env, 'school')
  assert.deepEqual(await (await api('session')).json(), { signedIn: false, enabled: false })
  const { entries } = await (await api('services')).json()
  assert.equal(entries.length, 4)
  assert.equal(entries.find((item: { id: string }) => item.id === 'adieu').detail, null)
  assert.equal(entries.find((item: { id: string }) => item.id === 'closet').detail, '교복실')
})

test('silent checks in other tabs do not cancel the pending login, and overlapping states stay distinct', async t => {
  const b=fixture(t).browser()
  await b.request('adieu',(await b.authorize('closet','login')).href)
  const resume=b.jar('adieu').get('__Host-202627-resume')
  assert.ok(resume)
  const first=await b.authorize('school')
  const second=await b.authorize('school')
  for(const auth of [first,second]){
    const dest=redirect(await b.request('adieu',auth.href))
    assert.equal(redirect(await b.request('school',dest)),'/?mesh=guest')
  }
  assert.equal(b.jar('adieu').get('__Host-202627-resume'),resume)
  assert.equal(b.jar('school').size,0)
})

test('stale panels cannot read, write or revoke a replacement session', async t => {
  const b=fixture(t).browser()
  await b.login()
  await b.connect('school')
  const state=async(app:string)=>(await b.request(app,'session')).json()
  const rev=(await state('school')).revision
  assert.match(rev,/^[a-zA-Z0-9_-]{43}$/)
  assert.notEqual(rev,(await state('adieu')).revision)
  const headers={'Content-Type':'application/json','X-Mesh-Revision':rev}
  assert.equal((await b.request('school','letters',{headers})).status,200)
  await b.login()
  await b.connect('school')
  assert.notEqual(rev,(await state('school')).revision)
  assert.equal((await b.request('school','letters',{headers})).status,401)
  assert.equal((await b.request('school','letters',{...post({body:'no'}),headers})).status,401)
  assert.equal((await b.request('school','logout',{method:'POST',headers})).status,401)
  assert.equal((await state('school')).signedIn,true)
  assert.deepEqual(await (await b.request('school','letters')).json(),{letters:[]})
})

test('verification redirects are fixed, bound to the initiating flow and use a fresh document policy', async t => {
  const b=fixture(t).browser()
  await b.login()
  const normal=await b.authorize('closet')
  const check=redirect(await b.request('closet','login?check=1&prompt=none'))
  const dest=redirect(await b.request('adieu',check))
  assert.equal(redirect(await b.request('closet',dest)),base+'check?mesh=ready')
  await b.finish('closet',redirect(await b.request('adieu',normal.href)))
  for (const app of Object.keys(sites)){
    const res=await b.request(app,'check?ignored=outside.invalid')
    const csp=res.headers.get('Content-Security-Policy')!
    assert.match(csp,/^default-src 'none'; script-src 'nonce-/)
    assert.match(csp,/frame-ancestors 'none'/)
    const text=await res.text()
    assert.ok(!text.includes('outside.invalid'))
    assert.ok(text.includes('nonce="'+csp.split("'nonce-")[1].split("'")[0]+'"'))
    assert.notEqual(csp,(await b.request(app,'check')).headers.get('Content-Security-Policy'))
  }
})

test('consented check reads return the matching synthetic letter only, leaving ordinary mail private',async t=>{
  const b=fixture(t).browser()
  await b.login()
  await b.connect('closet')
  await b.connect('shore')
  const body='연결 확인용 임시 편지 · '+crypto.randomUUID()
  await b.request('closet','letters',post({body:'private fixture'}))
  await b.request('closet','letters',post({body}))
  await b.request('shore','letters',post({body}))
  async function filtered(text:string) {
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
    return (await b.request('shore','letters',{headers:{'X-Mesh-Check':Buffer.from(bytes).toString('hex')}})).json()
  }
  assert.equal((await filtered(body)).letters.length,1)
  assert.equal((await filtered(body)).letters[0].source,'closet')
  assert.deepEqual(await filtered('private fixture'),{letters:[]})
  assert.equal((await (await b.request('shore','letters')).json()).letters.length,3)
  assert.equal((await b.request('closet','letters',{headers:{'X-Mesh-Check':'bad'}})).status,400)
  const revision=(await (await b.request('adieu','session')).json()).revision
  await b.login()
  const denied=await b.request('adieu','logout',{method:'POST', headers:{'X-Mesh-Revision':revision}})
  assert.equal(denied.status,401)
  assert.equal(denied.headers.has('Set-Cookie'),false)
  assert.equal((await (await b.request('adieu','session')).json()).signedIn,true)
})

test('rolling paper returns only to its fixed page with a flow independent of other tabs', async t => {
  const { browser, env } = fixture(t)
  const b = browser()
  const app = 'countdown'
  const resume = async () => {
    const auth = new URL(redirect(await b.request(app, 'login?return=rolling&prompt=none')))
    assert.equal(auth.origin, origin('adieu'))
    assert.equal(auth.searchParams.get('app'), app)
    assert.equal(auth.searchParams.has('return'), false)
    return redirect(await b.request('adieu', auth.href))
  }
  const guest = await resume()
  assert.equal(redirect(await b.request(app, guest)), '/rolling/?mesh=guest')
  assert.equal(b.jar(app).has(session), false)
  await b.login()
  const paperCallback = await resume()
  const normal = await b.codeFor(app)
  const check = redirect(await b.request(app, 'login?prompt=none&check=1'))
  const checkCallback = redirect(await b.request('adieu', check))
  assert.equal(redirect(await b.request(app, paperCallback)), '/rolling/?mesh=ready')
  assert.equal((await b.request(app, paperCallback)).status, 403)
  assert.equal(redirect(await b.request(app, checkCallback)), base + 'check?mesh=ready')
  await b.finish(app, normal.callback.href)
  const {revision} = await (await b.request(app, 'session')).json() as {revision: string}
  const req = new Request(origin(app) + '/api/rolling', {
    headers: {Cookie: session + '=' + b.jar(app).get(session)},
  })
  const rpc = {MAIL: {perform: (token:string, cmd:Action) => perform(env, app, token, cmd)}}
  const id = await subject(req, rpc, revision)
  assert.ok(id && id.length === 43)
  assert.equal(await subject(req, rpc), id)
  assert.equal(await subject(req, rpc, ''), null)
  assert.equal(await subject(req, rpc, random()), null)
  await b.request(app, 'logout', { method: 'POST' })
  assert.equal(await subject(req, rpc, revision), null)
})

test('return selectors cannot cross apps, replace a URL or combine with consent checks', async t => {
  const b = fixture(t).browser()
  for (const query of ['return=//example.org', 'return=', 'return=rolling&check=1',
    'return=rolling&return=rolling', 'return=%2Frolling%2F', 'return=rolling%3Fnext%3Dother']) {
    const res = await b.request('countdown', 'login?' + query)
    assert.equal(res.status, 400)
    assert.equal(res.headers.get('Location'), null)
    assert.equal(res.headers.get('Set-Cookie'), null)
  }
  for (const client of ['school', 'shore', 'closet'])
    assert.equal((await b.request(client, 'login?return=rolling')).status, 400)
})
