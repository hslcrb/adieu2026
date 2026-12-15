// Programmatic Direct Upload of Next's export and an ES module Worker.
// Keep credentials in the environment. No account ID or token goes in the build.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { argv, env } from 'node:process'

const workerName = 'adieu2026'
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
}
const manifest = {},
  files = new Map()
for (const file of readdirSync('out', { recursive: true })) {
  const path = join('out', file)
  if (!statSync(path).isFile() || file === '_headers') continue
  const data = readFileSync(path)
  const ext = extname(path)
  const hash = createHash('sha256').update(ext).update(data).digest('hex').slice(0, 32)
  manifest['/' + file.replaceAll('\\', '/')] = { hash, size: data.length }
  files.set(
    hash,
    new Blob([data.toString('base64')], { type: types[ext] || 'application/octet-stream' }),
  )
}
const script = readFileSync('dist/worker.mjs')
const config = {
  _headers: readFileSync('out/_headers', 'utf8'),
  html_handling: 'auto-trailing-slash',
  not_found_handling: '404-page',
  run_worker_first: ['/api/*', '/result/*', '/home/*'],
}
const metadata = {
  keep_bindings: ['secret_text', 'plain_text'],
  main_module: 'worker.mjs',
  compatibility_date: '2026-12-15',
  bindings: [
    { type: 'assets', name: 'ASSETS' },
    { type: 'durable_object_namespace', name: 'VAULT', class_name: 'VaultStorage' },
    {
      type: 'ratelimit',
      name: 'API_LIMIT',
      namespace_id: '26261215',
      simple: { limit: 60, period: 60 },
    },
  ],
  observability: { enabled: false },
}
if (argv.includes('--first'))
  metadata.migrations = { new_tag: 'v1', steps: [{ new_sqlite_classes: ['VaultStorage'] }] }
if (!manifest['/index.html'] || !manifest['/year.webp'] || !script.length)
  throw new Error('Incomplete build')
console.log(workerName, Object.keys(manifest).length, 'assets, worker bytes', script.length)
if (argv.includes('--check')) process.exit(0)

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = env
if (!account?.match(/^[0-9a-f]{32}$/) || !token)
  throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN')
const base = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/'
async function request(method, path, body, auth = token) {
  const headers = { Authorization: 'Bearer ' + auth }
  if (!(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const result = await fetch(base + path, { method, headers, body, redirect: 'error' })
  const payload = await result.json()
  if (!result.ok || !payload.success)
    throw new Error(path + ' failed (' + result.status + '), Cloudflare ' + payload.errors?.[0]?.code)
  return payload.result
}
const target = 'scripts/' + workerName
const upload = await request('POST', target + '/assets-upload-session', { manifest })
let jwt = upload.buckets.length ? undefined : upload.jwt
for (const bucket of upload.buckets) {
  const form = new FormData()
  for (const hash of bucket) form.append(hash, files.get(hash), hash)
  const result = await request('POST', 'assets/upload?base64=true', form, upload.jwt)
  jwt = result?.jwt || jwt
}
if (!jwt) throw new Error('Missing upload completion token')
const form = new FormData()
form.append(
  'metadata',
  new Blob([JSON.stringify({ ...metadata, assets: { config, jwt } })], { type: 'application/json' }),
)
form.append('worker.mjs', new Blob([script], { type: 'application/javascript+module' }), 'worker.mjs')
const published = await request('PUT', target, form)
console.log('Deployed', workerName, published.deployment_id)
