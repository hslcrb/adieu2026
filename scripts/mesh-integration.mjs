// Node 24. Five sibling projects, local stores, no live network or cloud credentials.
import assert from 'node:assert/strict'
import { makeFixture } from './mesh-fixture.mjs'
const fixture=await makeFixture()
const {runtime,apps,origin,base}=fixture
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
    const { entries: cards,directory } = await send(app, 'services')
    assert.deepEqual(directory,{version:1,live:4})
    const internal = await runtime.getWorker(app+'-directory')
    assert.equal((await internal.fetch('https://unrouted.invalid/')).status,404)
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
  fixture.setNonce(google.searchParams.get('nonce'))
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
  assert.equal(fixture.exchanges, 1)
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
