// Node 24, npm ci in this checkout and ../thehanbom. Run from adieu2026:
//   node scripts/directory-resilience.mjs
// Local workerd only. The RPC targets are test doubles, the directory and
// /api/mesh/services handler are production code. No credentials are needed.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

const requireSchool = createRequire(new URL('../../thehanbom/package.json', import.meta.url))
const { Miniflare, convertV4MiniflareOptions } = requireSchool('miniflare')
const { base, sites } = createRequire(import.meta.url)('../mesh/edge.js')
const load = path => readFileSync(new URL('../directory/' + path, import.meta.url), 'utf8')
const config = JSON.parse(load('metadata.json'))
const site = config.bindings.find(b => b.name === 'SITE').text
const peers = Object.keys(sites).filter(id => id !== site)
assert.equal(site, 'adieu')
assert.deepEqual(config.bindings.map(b => b.name).sort(),
  ['SITE', ...peers.map(id => 'PEER_' + id.toUpperCase())].sort())

const workers = []
let outbound = 0
function worker(name, script, serviceBindings = {}, bindings = {}) {
  workers.push({
    name, script, modules: true, compatibilityDate: config.compatibility_date,
    bindings, serviceBindings,
    outboundService() { outbound++; throw Error('Offline test attempted outbound fetch') },
  })
}

// These entrypoints take no input. The long timer keeps the RPC pending
// beyond both deadlines even on runtimes that detect unresolvable promises.
const fake = `
  import { WorkerEntrypoint } from 'cloudflare:workers'
  async function result(env, args) {
    if (args.length) throw Error('Unexpected RPC arguments')
    const {delay, fail, value} = JSON.parse(env.CASE)
    if (delay) await new Promise(resolve => setTimeout(resolve, delay))
    if (fail) throw Error('Simulated service failure')
    return value
  }
  export class MeshDirectory extends WorkerEntrypoint {
    highlight(...args) { return result(this.env, args) }
  }
  export class PublicDirectory extends WorkerEntrypoint {
    list(...args) { return result(this.env, args) }
  }
`
const directoryBindings = {}
function directory(name, cases) {
  const bindings = {}
  for (const id of peers) {
    const key = 'PEER_' + id.toUpperCase()
    const target = name + '-' + id
    const {entrypoint} = config.bindings.find(b => b.name === key)
    assert.equal(entrypoint, 'MeshDirectory')
    worker(target, fake, {}, { CASE: JSON.stringify(cases[id]) })
    bindings[key] = {name:target, entrypoint}
  }
  worker(name, load(config.main_module), bindings, { SITE:site })
  directoryBindings[name] = {name, entrypoint:'PublicDirectory'}
}
function brokenDirectory(name, response) {
  worker(name, fake, {}, { CASE: JSON.stringify(response) })
  directoryBindings[name] = {name, entrypoint:'PublicDirectory'}
}

const school = {id:'school', detail:'가'.repeat(90)}
const closet = {id:'closet', detail:'겨울 착장', outfit:'winter'}
const countdown = {id:'countdown', detail:'새해까지 하루'}
const shore = {id:'shore', detail:'해안 산책'}
const extra = {href:'https://untrusted.invalid/', subject:'private', letters:['private']}
directory('good', {
  school:{value:{...school,...extra,outfit:'ignored'}},
  closet:{value:{...closet,...extra}}, countdown:{value:countdown}, shore:{value:shore},
})
directory('invalid', {
  school:{value:shore},
  closet:{value:{...closet,outfit:'winter&other=1'}},
  countdown:{value:{...countdown,detail:'가'.repeat(91)}},
  shore:{value:{...shore,detail:'invalid\nline'}},
})
directory('partial', {
  school:{value:school,delay:50}, closet:{value:closet,delay:5000},
  countdown:{fail:true}, shore:{value:shore,delay:5000},
})
const reply = {version:1,site,items:[school,closet,countdown,shore]}
brokenDirectory('failed',{fail:true})
brokenDirectory('stalled',{delay:5000,value:reply})
brokenDirectory('wrongsite',{value:{...reply,site:'school'}})
brokenDirectory('oversize',{value:{...reply,items:[...reply.items,shore]}})
brokenDirectory('duplicate',{value:{...reply,items:[school,school,closet]}})

// Inspect the raw RPC too: the HTTP response allowlist could otherwise hide
// accidental propagation of a peer's private fields into the calling Worker.
const { outputFiles } = await build({
  bundle:true, write:false, platform:'browser', format:'esm',
  stdin:{resolveDir:import.meta.dirname,contents:`
    import { meshApi } from '../mesh/edge.js'
    export default {async fetch(req,env) {
      const DIRECTORY = env[req.headers.get('X-Test-Case')]
      if (new URL(req.url).pathname === '/inspect') return Response.json(await DIRECTORY.list())
      let readMail = false
      const scope = {DIRECTORY, get MAIL() {readMail = true;throw Error('Unexpected mail access')}}
      const response = await meshApi(req,scope,'adieu')
      if (readMail) return new Response(null,{status:500})
      return response
    }}
  `},
})
worker('caller',outputFiles[0].text,directoryBindings)
const runtime = new Miniflare(convertV4MiniflareOptions({ cf:false, workers }))
after(async () => { await runtime.dispose(); assert.equal(outbound,0) })
const caller = await runtime.getWorker('caller')
async function request(name, path = base+'services') {
  const response = await caller.fetch(sites[site][1]+path, {headers:{'X-Test-Case':name}})
  assert.equal(response.status,200)
  return response.json()
}
async function check(name, items, version = 1) {
  const started = performance.now()
  const result = await request(name)
  const elapsed = performance.now()-started
  const entries = peers.map(id => {
    const [title,origin,path] = sites[id]
    const link = new URL(path,origin)
    link.searchParams.set('connect','1')
    const item = items.find(entry => entry.id === id)
    if (item?.outfit) link.searchParams.set('outfit',item.outfit)
    return {id,title,href:link.href,detail:item?.detail ?? null}
  })
  assert.deepEqual(result,{entries,directory:{version,live:items.length}})
  return elapsed
}

test('public highlights allow only expected fields and use registered navigation',async()=>{
  assert.deepEqual(await request('good','/inspect'),reply)
  await check('good',reply.items)
})
test('drop wrong identity, 91-character details, controls and unsafe outfit selectors',async()=>{
  const items = [{id:'closet', detail:closet.detail}]
  assert.deepEqual(await request('invalid','/inspect'),{version:1,site,items})
  await check('invalid',items)
})
test('two slow RPCs expire in parallel at 1500 ms and a failed RPC leaves one highlight',async t=>{
  const ms = await check('partial',[school])
  t.diagnostic('Parallel peer deadline: '+Math.round(ms)+' ms')
  assert.ok(ms>=1400 && ms<2400)
})
test('failed directory keeps four static links',()=>check('failed',[],0))
test('pending directory falls back after 2000 ms without mail access',async t=>{
  const ms = await check('stalled',[],0)
  t.diagnostic('Directory deadline: '+Math.round(ms)+' ms')
  assert.ok(ms>=1900 && ms<3000)
})
test('a directory for another site is discarded',()=>check('wrongsite',[],0))
test('more than four peer results invalidates the envelope',()=>check('oversize',[],0))
test('duplicate peer IDs do not suppress a unique valid peer',()=>check('duplicate',[closet]))
