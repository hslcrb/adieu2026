// Run with Node 24 from adieu2026 after npm ci here and in ../thehanbom:
//   node scripts/mesh-integration.mjs
// All five checkouts must be siblings. No cloud credentials, published
// Workers, DNS or live Google endpoints are used. All stores are temporary.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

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

  function directory(name) {
    const folder = new URL('../../'+entries[name].path.split('/')[0]+'/directory/', import.meta.url)
    const config = JSON.parse(readFileSync(new URL('metadata.json',folder),'utf8'))
    const production = {adieu:'adieu2026',school:'thehanbom-suwon',closet:'hanbom-gyobok',countdown:'years-counting',shore:'memorial-1229'}
    const serviceBindings = {}
    assert.equal(config.bindings.length,5)
    assert.deepEqual(config.bindings.find(item=>item.name==='SITE'),{type:'plain_text',name:'SITE',text:name})
    for (const peer of apps.filter(app=>app!==name)) {
      const key='PEER_'+peer.toUpperCase()
      const binding=config.bindings.find(item=>item.name===key)
      assert.deepEqual(binding,{name:key,type:'service',service:production[peer],entrypoint:'MeshDirectory'})
      serviceBindings[key]={name:peer,entrypoint:binding.entrypoint}
    }
    return {name:name+'-directory', modules:true, compatibilityDate:config.compatibility_date,
      script:readFileSync(new URL('worker.mjs',folder),'utf8'),serviceBindings,bindings:{SITE:name},
      outboundService:()=>{throw Error('A private directory cannot use external URLs')}}
  }

  async function worker(name) {
    const { path, date, mail, objects = {} } = entries[name]
    const entry = fileURLToPath(new URL('../../' + path, import.meta.url))
    const { outputFiles } = await build({
      entryPoints: [entry], bundle: true, format: 'esm', write: false, platform: 'browser',
      external: ['cloudflare:*'], loader: { '.sql': 'text' },
    })
    const serviceBindings = {DIRECTORY:{name:name+'-directory',entrypoint:'PublicDirectory'}}
    if (mail) serviceBindings.PEER_ADIEU = {name:'adieu',entrypoint:'MeshDirectory'}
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
  workers.push(...apps.map(directory))
  const runtime = new Miniflare(convertV4MiniflareOptions({ cf: false, workers }))
  return {runtime,apps,base,origin, setNonce(value){nonce=value}, get exchanges(){return googleCalls}}
}
