import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { deploymentMode, generateHeaders, prepareBuild, scanBytes, scriptSources } from '../scripts/security.mjs'
import { checkLock } from '../scripts/security-preflight.mjs'
import { protectResponse } from '../worker/web-security'

const template = readFileSync('public/_headers', 'utf8')
const ci = {
  WORKERS_CI: '1',
  WORKERS_CI_BUILD_UUID: 'eeeeeeee-eeee-41da-bbbb-111111111111',
  WORKERS_CI_COMMIT_SHA: '1'.repeat(40),
  WORKERS_CI_BRANCH: 'main',
}
const preview = { ...ci, WORKERS_CI_BRANCH: 'preview/testing' }
const source = (value: string) => "'sha256-" + createHash('sha256').update(value).digest('base64') + "'"

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'adieu-security-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'out'))
  mkdirSync(join(dir, 'dist'))
  for (const name of ['_headers', 'sw.js', 'manifest.webmanifest', 'adieu-192.png', 'adieu-512.png']) {
    writeFileSync(join(dir, 'out', name), readFileSync('public/' + name))
  }
  writeFileSync(join(dir, 'out/icon.svg'), '<svg/>')
  writeFileSync(join(dir, 'out/year.webp'), 'image')
  writeFileSync(join(dir, 'out/index.html'), '<script>self.__next_f.push([1,"가을"])</script>')
  writeFileSync(join(dir, 'out/help.html'), '<script>self.__next_f.push([2])</script>')
  writeFileSync(join(dir, 'dist/worker.mjs'), 'export default {}')
  return dir
}

test('CSP binds exact inline bytes per route, allows only local Next scripts and respects Cloudflare limits', () => {
  const html = '<script src="/_next/static/main.js"></script><script> a \r\n b </script>'
  const files = new Map([
    ['/_next/static/main.js', Buffer.from('external')],
    ['/index.html', Buffer.from(html)],
    ['/diary.html', Buffer.from('<script>diary()</script>')],
  ])
  const { headers, shell } = generateHeaders(template, files, false)
  assert.ok(shell.includes(source(' a \n b ')))
  assert.ok(!shell.includes(source('diary()')))
  const rootMatches = headers.trim().split(/\r?\n(?=\/)/).filter(rule => ['/', '/*'].includes(rule.split(/\r?\n/)[0]))
  assert.equal(rootMatches.length, 1, 'Root and OAuth landing must match just one enforced policy')
  assert.deepEqual(rootMatches[0].split(/\r?\n/).filter(line => line.trim().startsWith('Content-Security-Policy:')),
    ['  Content-Security-Policy: ' + shell])
  for (const path of ['/diary', '/diary/', '/diary.html']) {
    const rule = headers.split('\n' + path + '\n')[1].split('\n/')[0]
    assert.ok(rule.includes('! Content-Security-Policy'))
    assert.ok(rule.includes(source('diary()')))
    assert.ok(!rule.includes(source(' a \n b ')))
  }
  assert.doesNotMatch(headers, /script-src[^;\n]*unsafe-|unsafe-eval/)
  assert.match(headers, /Cache-Control: no-store/)
  assert.throws(() => generateHeaders(template.replace('no-store', 'public'), files, false))
  assert.throws(() => generateHeaders(template.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"), files, false))
  assert.throws(() => generateHeaders(template.replace("connect-src 'self'", 'connect-src *'), files, false))
  assert.match(headers, /\/_next\/static\/\*\r?\n  ! Cache-Control/)
  assert.throws(() => scriptSources('<script src="https://example.org/app.js"></script>', files))
  assert.throws(() => scriptSources('<script src="/_next/static/missing.js"></script>', files))
  assert.throws(() => scriptSources('<img onerror="handler()">', files))
  files.set('/extra.html', Buffer.from(Array.from({ length: 60 }, (_, i) => '<script>' + i + '</script>').join('')))
  assert.throws(() => generateHeaders(template, files, false), /limit/)
})

test('deployment is main-only with validated CI provenance and static previews have isolated credentials', () => {
  assert.throws(() => deploymentMode([], {}))
  assert.throws(() => deploymentMode([], preview))
  assert.throws(() => deploymentMode(['--preview'], ci))
  assert.throws(() => deploymentMode(['--preview'], { ...preview, CLOUDFLARE_API_TOKEN: 'fixture' }))
  assert.throws(() => deploymentMode(['--preview', '--first'], preview))
  assert.throws(() => deploymentMode(['--typo'], ci))
  assert.throws(() => deploymentMode([], { ...ci, WORKERS_CI_COMMIT_SHA: 'short' }))
  assert.throws(() => deploymentMode([], { ...ci, WORKERS_CI_BUILD_UUID: 'sensitive' }))
  assert.throws(() => deploymentMode(['--check'], { NEXT_PUBLIC_TOKEN: 'fixture' }))
  assert.throws(() => deploymentMode([], { ...ci, VAULT_WRAPPING_KEY: 'fixture' }))
  assert.equal(deploymentMode(['--check'], {}).check, true)
  assert.equal(deploymentMode([], ci).target, 'adieu2026')
  assert.equal(deploymentMode(['--preview'], preview).target, 'adieu2026-preview')
})

test('upload manifest has reproducible digests and excludes runtime credentials and obsolete bindings', t => {
  const dir = fixture(t)
  writeFileSync(join(dir, 'out/handwriting.ttf'), 'font fixture')
  const built = prepareBuild(dir, deploymentMode([], ci), ci)
  const { info, blobs, manifest } = built
  assert.equal(info.commit, ci.WORKERS_CI_COMMIT_SHA)
  assert.equal(info.buildUUID, ci.WORKERS_CI_BUILD_UUID)
  assert.equal(info.workerSha256, createHash('sha256').update('export default {}').digest('hex'))
  assert.equal(info.assetsSha256, createHash('sha256').update(JSON.stringify(info.assets)).digest('hex'))
  assert.ok(manifest['/build-info.json'])
  assert.equal(blobs.get(manifest['/manifest.webmanifest'].hash).type, 'application/manifest+json')
  assert.equal(blobs.get(manifest['/handwriting.ttf'].hash).type, 'font/ttf')
  assert.ok(!manifest['/_headers'])
  assert.ok(!JSON.stringify(info).includes('build-info.json'))
  assert.deepEqual(prepareBuild(dir, deploymentMode([], ci), ci).info, info)
  assert.ok(JSON.stringify(built.metadata).includes('SHELL_CSP'))
  assert.deepEqual(built.metadata.bindings.find((b: { name: string }) => b.name === 'ROLLING_PUBLIC'), {
    type: 'service', name: 'ROLLING_PUBLIC', service: 'years-counting', entrypoint: 'RollingDirectory',
  })
  assert.match(built.config._headers, /script-src 'self' 'sha256-/)
  const safe = prepareBuild(dir, deploymentMode(['--preview'], preview), preview)
  assert.deepEqual(safe.metadata.bindings, [{ type: 'assets', name: 'ASSETS' }])
  assert.doesNotMatch(JSON.stringify(safe.metadata), /keep_bindings|VAULT|secret_text/)
  assert.notEqual(info.workerSha256, safe.info.workerSha256)
  assert.match(safe.config._headers, /X-Robots-Tag: noindex/)
  writeFileSync(join(dir, 'out/debug.js.map'), '{}')
  assert.throws(() => prepareBuild(dir, deploymentMode([], ci), ci))
})

test('all invitation URLs reach the Worker and stay closed on preview', async t => {
  const dir = fixture(t)
  const prod = prepareBuild(dir, deploymentMode([], ci), ci)
  const safe = prepareBuild(dir, deploymentMode(['--preview'], preview), preview)
  const worker = await import('data:text/javascript;base64,' + safe.script.toString('base64'))
  for (const route of ['result', 'home', 'roll']) {
    const prefix = '/' + route + '/'
    assert.ok(prod.config.run_worker_first.includes(prefix + '*'), prefix)
    assert.ok(safe.config.run_worker_first.includes(prefix + '*'), prefix)
    const url = 'https://example.test' + prefix + 'a'.repeat(43)
    const response = await worker.default.fetch(new Request(url), {})
    assert.equal(response.status, 404)
    assert.throws(() => scanBytes(Buffer.from(url + '#' + 'b'.repeat(43)), {}))
  }
})

test('leak checks fail without printing artifact contents', () => {
  const value = 'not-a-real-token-' + 'z'.repeat(16)
  assert.throws(() => scanBytes(Buffer.from(value), { CLOUDFLARE_API_TOKEN: value }), (error: Error) =>
    !error.message.includes(value))
  for (const input of ['GOOGLE_CLIENT_SECRET', '-----BEGIN PRIVATE KEY-----', 'GOCSPX-' + 'x'.repeat(32)]) {
    assert.throws(() => scanBytes(Buffer.from(input), {}))
  }
  assert.doesNotThrow(() => scanBytes(Buffer.from('env.GOOGLE_CLIENT_SECRET'), {}, true))
})

test('the dependency preflight requires locked registry sources with SHA-512 integrity', () => {
  const entry = {
    resolved: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
    integrity: 'sha512-' + createHash('sha512').update('example').digest('base64'),
  }
  const lock = { lockfileVersion: 3, packages: { '': {}, 'node_modules/example': entry } }
  assert.doesNotThrow(() => checkLock(lock))
  entry.resolved = 'https://registry.npmjs.org.example.com/example.tgz'
  assert.throws(() => checkLock(lock))
  entry.resolved = 'https://registry.npmjs.org/package.tgz'
  entry.integrity = ''
  assert.throws(() => checkLock(lock))
})

test('private responses preserve redirect status and all cookies, share documents use the fixed shell CSP', async () => {
  const origin = 'https://example.test'
  const response = new Response(null, { status: 302, headers: { Location: origin } })
  response.headers.append('Set-Cookie', 'A=1; Secure; HttpOnly')
  response.headers.append('Set-Cookie', 'B=2; Secure; HttpOnly')
  const redirect = protectResponse(response, new Request(origin + '/api/auth/google/callback'))
  assert.equal(redirect.status, 302)
  assert.equal(redirect.headers.getSetCookie().length, 2)
  assert.equal(redirect.headers.get('Location'), origin)
  assert.match(redirect.headers.get('Cache-Control')!, /no-store/)
  assert.equal(redirect.headers.get('Referrer-Policy'), 'no-referrer')
  const shell = "script-src 'self' " + source('shell')
  for (const path of ['result', 'home', 'roll']) {
    const share = protectResponse(new Response('shell'), new Request(origin + '/' + path + '/' + 'a'.repeat(43)), shell)
    assert.equal(share.headers.get('Content-Security-Policy'), shell)
    assert.match(share.headers.get('Cache-Control')!, /no-store/)
    assert.match(share.headers.get('X-Robots-Tag')!, /noindex/)
    assert.equal(await share.text(), 'shell')
  }
})

test('no private request is intercepted and only bare-home network errors return the public offline notice', async () => {
  const origin = 'https://example.test'
  type SWEvent = { request?: object; waitUntil?: (promise: Promise<unknown>) => void; respondWith?: (r: Promise<Response>) => void }
  const events = new Map<string, (e: SWEvent) => void>()
  const removed: string[] = []
  let online = false
  let fetched = 0
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Response,
    self: {
      location: { origin },
      addEventListener: (name: string, listener: (e: SWEvent) => void) => events.set(name, listener),
      clients: { claim() {} },
      skipWaiting() {},
    },
    caches: {
      keys: async () => ['adieu2026-shell-v1', 'adieu:v0', 'other-app'],
      delete: async (name: string) => removed.push(name),
    },
    fetch: async (_: unknown, options: RequestInit) => {
      fetched++
      assert.equal(options.cache, 'no-store')
      if (!online) throw new Error('offline')
      return new Response('online')
    },
  })
  let activated: Promise<unknown> | undefined
  events.get('activate')!({ waitUntil: p => { activated = p } })
  await activated
  assert.deepEqual(removed, ['adieu2026-shell-v1', 'adieu:v0'])
  function attempt(path: string, overrides: object = {}) {
    let result: Promise<Response> | undefined
    const request = { url: new URL(path, origin).href, mode: 'navigate', method: 'GET', headers: new Headers(), ...overrides }
    events.get('fetch')!({ request, respondWith: promise => { result = promise } })
    return result
  }
  for (const path of [
    '/api/vault', '/api/auth/google/callback?state=example', '/api/mail', '/result/item', '/home/item', '/roll/item',
    '/account', '/diary', '/calendar', '/review', '/letters', '/my-home', '/export', '/index.html',
    '/?adieu_google=ready', '/#id', 'https://other.example.test/',
  ]) assert.equal(attempt(path), undefined)
  assert.equal(attempt('/', { method: 'POST' }), undefined)
  assert.equal(attempt('/', { mode: 'cors' }), undefined)
  assert.equal(attempt('/', { headers: new Headers({ Authorization: 'example' }) }), undefined)
  assert.equal(fetched, 0)
  const offline = (await attempt('/'))!
  assert.match(offline.headers.get('Content-Security-Policy')!, /default-src 'none'/)
  assert.equal(offline.headers.get('Cache-Control'), 'no-store')
  const page = await offline.text()
  assert.match(page, /인터넷 연결/)
  assert.doesNotMatch(page, /<script|<iframe|\/api\//i)
  online = true
  assert.equal(await (await attempt('/'))!.text(), 'online')
})

test('only the sitemap can ship as XML and its MIME type survives deployment', t => {
  const dir = fixture(t)
  mkdirSync(join(dir, 'out/_next/static/chunks/app/sitemap.xml'), { recursive: true })
  writeFileSync(join(dir, 'out/sitemap.xml'), '<urlset/>')
  const mode = deploymentMode([], ci)
  const { manifest, blobs } = prepareBuild(dir, mode, ci)
  assert.equal(blobs.get(manifest['/sitemap.xml'].hash).type, 'application/xml; charset=utf-8')
  writeFileSync(join(dir, 'out/other.xml'), '<data/>')
  assert.throws(() => prepareBuild(dir, mode, ci), /Unexpected XML asset/)
})
