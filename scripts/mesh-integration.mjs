// Run with Node 24 from adieu2026 after npm ci here and in ../thehanbom:
//   node scripts/mesh-integration.mjs
// All five checkouts must be siblings. No cloud credentials, published
// Workers, DNS or live Google endpoints are used. All stores are temporary.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const requireLocal = createRequire(import.meta.url)
const { oidcKeys, signIdentity } = requireLocal('../tests/oidc-fixture.ts')
const { base, sites } = requireLocal('../mesh/edge.js')
const requireSchool = createRequire(new URL('../../thehanbom/package.json', import.meta.url))
const { Miniflare, convertV4MiniflareOptions, Response: RuntimeResponse } = requireSchool('miniflare')
const entries = {
  adieu: { path: 'adieu2026/worker/index.ts', date: '2026-12-15', objects: { VAULT: 'VaultStorage' } },
  school: {
    path: 'thehanbom/worker/index.js', date: '2026-01-01', mail: 'SchoolMail',
    objects: { PRESENCE: 'PresenceRoom', FENCE_WALL: 'FenceWall' },
  },
  closet: { path: 'hanbom-gyobok/worker/index.js', date: '2026-02-12', mail: 'ClosetMail' },
  countdown: {
    path: 'years-counting/worker/index.js', date: '2026-12-17', mail: 'CountdownMail',
    objects: { ROOM: 'CountdownRoom', GALLERY: 'PresetGallery', HUMAN: 'HumanExchange' },
  },
  shore: {
    path: 'memorial-12.29/worker/production.ts', date: '2026-12-17', mail: 'ShoreMail',
    objects: { RIBBONS: 'MemorialRibbons' },
  },
}
const apps = Object.keys(entries)
assert.deepEqual(new Set(apps), new Set(Object.keys(sites)))
const origin = app => sites[app][1]
let nonce, googleCalls = 0

async function mockProvider(req) {
  if (req.url === 'https://www.googleapis.com/oauth2/v3/certs') return RuntimeResponse.json(await oidcKeys().json())
  if (req.url === 'https://oauth2.googleapis.com/token') {
    googleCalls++
    return RuntimeResponse.json({ id_token: signIdentity({ sub: 'test-account', aud: 'fixture', nonce }) })
  }
  throw new Error('Unexpected outbound request in offline test')
}

async function worker(name) {
  const { path, date, mail, objects = {} } = entries[name]
  const entry = fileURLToPath(new URL('../../' + path, import.meta.url))
  const { outputFiles } = await build({
    entryPoints: [entry], bundle: true, format: 'esm', write: false, platform: 'browser',
    external: ['cloudflare:*'], loader: { '.sql': 'text' },
  })
  const serviceBindings = {}
  for (const peer of apps) {
    if (peer !== name) serviceBindings['PEER_' + peer.toUpperCase()] = { name: peer, entrypoint: 'MeshDirectory' }
  }
  if (mail) serviceBindings.MAIL = { name: 'adieu', entrypoint: mail }
  return {
    name, routes: [new URL(origin(name)).hostname + '/*'], modules: true,
    script: outputFiles[0].text, compatibilityDate: date, serviceBindings,
    durableObjects: Object.fromEntries(
      Object.entries(objects).map(([id, className]) => [id, { className, useSQLite: true }]),
    ),
    bindings: name === 'adieu' ? {
      GOOGLE_CLIENT_ID: 'fixture', GOOGLE_CLIENT_SECRET: 'fixture-only', VAULT_WRAPPING_KEY: '45'.repeat(32),
    } : {},
    outboundService: mockProvider,
  }
}

const workers = await Promise.all(apps.map(worker))
const runtime = new Miniflare(convertV4MiniflareOptions({ cf: false, workers }))
const jars = new Map(apps.map(app => [app, new Map()]))

// Route all requests in-process, never following the canonical production URLs.
async function send(app, path, { body, method = body ? 'POST' : 'GET', status = 200 } = {}) {
  const url = new URL(path, origin(app) + base)
  assert.equal(url.origin, origin(app))
  const jar = jars.get(app)
  const headers = { Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; ') }
  if (method !== 'GET') headers.Origin = url.origin
  if (body) headers['Content-Type'] = 'application/json'
  const res = await runtime.dispatchFetch(url.href, { method, headers, body: JSON.stringify(body), redirect: 'manual' })
  assert.equal(res.status, status, app + ' ' + method + ' ' + url.pathname + ' returned ' + res.status)
  for (const cookie of res.headers.getSetCookie()) {
    assert.match(cookie, /^__Host-[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax;/)
    const [name, value] = cookie.split(';')[0].split('=')
    if (value) jar.set(name, value)
    else jar.delete(name)
  }
  if (status === 303) return res.headers.get('Location')
  return res.json()
}

const follow = (app, path) => send(app, path, { status: 303 })

try {
  // All 20 directed directory edges must actually execute their RPC. An
  // unavailable binding leaves a null detail even though the route returns 200.
  for (const app of apps) {
    const guest = await send(app, 'session')
    assert.equal(guest.signedIn, false)
    assert.equal(guest.enabled, true)
    const { entries: cards } = await send(app, 'services')
    assert.deepEqual(cards.map(c => c.id).sort(), apps.filter(id => id !== app).sort())
    for (const card of cards) {
      assert.equal(new URL(card.href).origin, origin(card.id))
      assert.ok(card.detail?.length, app + ' → ' + card.id + ' missing highlight')
    }
  }
  console.log('All 20 directory RPCs returned live details.')

  const auth = await follow('school', 'login')
  const google = new URL(await follow('adieu', auth))
  assert.equal(google.origin, 'https://accounts.google.com')
  nonce = google.searchParams.get('nonce')
  const landing = await follow('adieu', '/api/auth/google/callback?code=fixture&state=' + google.searchParams.get('state'))
  assert.equal(new URL(landing).searchParams.get('mesh_resume'), '1')
  assert.equal((await send('adieu', '/api/auth/session', { body: {} })).signedIn, true)
  const callback = await follow('adieu', 'resume')
  const school = jars.get('school')
  const flow = school.get('__Host-202627-flow')
  assert.equal(await follow('school', callback), '/?mesh=ready')
  // Replay with the original state and verifier exercises SQLite's actual
  // INSERT OR IGNORE result, including index writes on first redemption.
  school.set('__Host-202627-flow', flow)
  assert.equal(await follow('school', callback), '/?mesh=expired')
  jars.get('closet').set('__Host-202627', school.get('__Host-202627'))
  await send('closet', 'letters', { status: 401 })
  jars.get('closet').clear()
  for (const app of ['closet', 'shore', 'countdown']) {
    const next = await follow('adieu', await follow(app, 'login?prompt=none'))
    assert.equal(await follow(app, next), '/?mesh=ready')
  }
  assert.equal(googleCalls, 1)
  for (const app of apps) assert.ok((await send(app, 'session')).signedIn, app + ' is not signed in')
  console.log('One simulated Google exchange authorized all five apps.')

  const note = { slot: 12, kind: 'ribbon', color: '#83cdf2', message: '함께 걸었던 길' }
  await send('school', '/api/fence', { body: note, status: 201 })
  const { items } = await send('school', '/api/fence')
  assert.equal(items[0].mine, 1)
  assert.equal(items[0].message, note.message)
  const wall = (await send('shore', 'services')).entries.find(card => card.id === 'school')
  assert.match(wall.detail, /1개/)
  assert.ok(!wall.detail.includes(note.message))

  await send('school', 'letters', { body: { body: '새해에 다시 만나자' } })
  const { letters } = await send('countdown', 'letters')
  assert.equal(letters.length, 1)
  assert.equal(letters[0].body, '새해에 다시 만나자')
  for (const app of apps) assert.deepEqual((await send(app, 'letters')).letters, letters)
  await send('closet', 'letters/' + letters[0].id, { method: 'DELETE' })
  assert.deepEqual((await send('shore', 'letters')).letters, [])
  await send('shore', 'logout', { method: 'POST' })
  for (const app of apps) assert.equal((await send(app, 'session')).signedIn, false)
  await send('school', '/api/fence', { body: note, status: 401 })
  console.log('Fence ownership, shared inbox and session revocation passed with real Worker entrypoints.')
} finally {
  await runtime.dispose()
}
