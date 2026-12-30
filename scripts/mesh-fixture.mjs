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
export async function makeFixture() {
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
  return {runtime,apps,base,origin, setNonce(value){nonce=value}, get exchanges(){return googleCalls}}
}
