import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, extname } from 'node:path'

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const headerName = 'Content-Security-Policy'
const type = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.ico': 'image/x-icon',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary',
}
const runtimeSecrets = ['GOOGLE_CLIENT_SECRET', 'VAULT_WRAPPING_KEY']
const uploadSecrets = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'ADIEU_PREVIEW_API_TOKEN', 'ADIEU_PREVIEW_ACCOUNT_ID']

// No shell interpolation, free-form CI values, environment dumps or credentials in build-info.
export function deploymentMode(args, env) {
  const preview = args.includes('--preview')
  const check = args.includes('--check')
  const first = args.includes('--first')
  if (args.some(arg => !['--preview', '--check', '--first'].includes(arg)) || (first && preview)) {
    throw new Error('Unsupported deployment arguments')
  }
  if (runtimeSecrets.some(name => env[name]) || Object.keys(env).some(name =>
    /^NEXT_PUBLIC_.*(?:SECRET|TOKEN|PRIVATE|API_KEY|WRAPPING|PASSWORD)/i.test(name))) {
    throw new Error('Keep runtime secrets out of the build environment')
  }
  const { WORKERS_CI_COMMIT_SHA: commit, WORKERS_CI_BUILD_UUID: build, WORKERS_CI_BRANCH: branch } = env
  const local = check && !env.WORKERS_CI && !commit && !build && !branch
  if (!local && (!/^[0-9a-f]{40}$/i.test(commit ?? '') ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(build ?? '') ||
    !/^[a-z0-9][a-z0-9._/-]{0,99}$/i.test(branch ?? ''))) throw new Error('Missing or invalid Workers Builds identity')
  if (!check && (env.WORKERS_CI !== '1' || (branch === 'main') === preview)) {
    throw new Error('Require main for production, a separate non-main trigger for previews')
  }
  if (preview && (env.CLOUDFLARE_API_TOKEN || env.CLOUDFLARE_ACCOUNT_ID)) {
    throw new Error('Do not provide production credentials to a public preview')
  }
  if (!preview && (env.ADIEU_PREVIEW_API_TOKEN || env.ADIEU_PREVIEW_ACCOUNT_ID)) {
    throw new Error('Preview credentials cannot be used in a production build')
  }
  const target = preview ? 'adieu2026-preview' : 'adieu2026'
  return {
    target, check, first, preview,
    identity: { target, branch: branch ?? null, commit: commit ?? null, buildUUID: build ?? null },
  }
}

// Signature checks are a last line of defence, not a substitute for isolated CI credentials.
export function scanBytes(bytes, env, isWorker = false) {
  if ([...runtimeSecrets, ...uploadSecrets].some(name => env[name] && bytes.includes(env[name]))) {
    throw new Error('Build contains a private deployment value')
  }
  const text = bytes.toString('utf8')
  if (/-----BEGIN (?:[A-Z\d]+ )*PRIVATE KEY-----|GOCSPX-[\w-]{20,}|gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[\w]{50,}|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{20,}|(?:api_token|client_secret|wrapping_key)["']?\s*[:=]\s*["'][\w.-]{16,}/i.test(text) ||
    /AD26R-[\w-]{30,}|\/(?:result|home|roll)\/[\w-]{43}#[\w-]{43}/.test(text) ||
    (!isWorker && /VAULT_WRAPPING_KEY|GOOGLE_CLIENT_SECRET|CLOUDFLARE_(?:ACCOUNT_ID|API_TOKEN)|ADIEU_PREVIEW_(?:ACCOUNT_ID|API_TOKEN)/.test(text))) {
    throw new Error('Potential secret or private link in build artifacts')
  }
}

function walk(dir, prefix, files) {
  if (!lstatSync(dir).isDirectory()) throw new Error('Expected a real build directory')
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name
    const key = prefix + '/' + name
    const path = join(dir, name)
    if (name.startsWith('.') || name.includes('\\') || /[\u0000-\u001f?#]/.test(name) || entry.isSymbolicLink()) {
      throw new Error('Unsupported hidden, ambiguous or linked asset')
    }
    if (entry.isFile() && extname(name) === '.xml' && key !== '/sitemap.xml') throw new Error('Unexpected XML asset')
    if (entry.isDirectory()) walk(path, key, files)
    else if (entry.isFile() && (key === '/_headers' || Object.hasOwn(type, extname(name)))) {
      if (/^\/(?:api|result|home|roll|build-info\.json)(?:\/|$)/.test(key)) throw new Error('Reserved route in static assets')
      files.set(key, readFileSync(path))
    } else throw new Error('Unexpected file type in static assets')
  }
}

// Input is Next's trusted static export, never HTML supplied by a browser or an API.
// The HTML tokenizer normalizes CRLF and CR before the CSP digest is calculated.
export function scriptSources(html, files) {
  const hashes = new Set()
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  if (scripts.length !== (html.match(/<script\b/gi) ?? []).length || /\son[a-z]+\s*=/i.test(html)) {
    throw new Error('Unexpected script markup or inline handler')
  }
  for (const [,attrs,body] of scripts) {
    if (/\bsrc\s*=/i.test(attrs)) {
      const src = /\bsrc="(\/_next\/static\/[^"?#\\]+\.js)"/i.exec(attrs)?.[1]
      if (!src || !files.has(decodeURIComponent(src)) || body) throw new Error('Unexpected script source')
    } else if (body) {
      const hash = createHash('sha256').update(body.replace(/\r\n?/g, '\n')).digest('base64')
      hashes.add("'sha256-" + hash + "'")
    }
  }
  return [...hashes].join(' ')
}

export function generateHeaders(template, files, preview) {
  const [defaults, immutable, ...extra] = template.trim().split(/\r?\n(?=\/)/)
  const base = defaults.match(/^ +Content-Security-Policy: (.+)$/m)?.[1]
  const required = [
    "default-src 'none'", "script-src 'self'", "script-src-attr 'none'", "connect-src 'self'",
    "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "worker-src 'self'",
    "form-action 'self'", "manifest-src 'self'",
  ]
  const directives = base?.split(/;\s*/) ?? []
  if (!defaults.startsWith('/*') || extra.length || !immutable?.startsWith('/_next/static/*') ||
      !/^ +! Cache-Control\r?\n +Cache-Control: public, max-age=31536000, immutable$/m.test(immutable) ||
      !/^ +Cache-Control: no-store$/m.test(defaults) || !/^ +Referrer-Policy: no-referrer$/m.test(defaults) ||
      !/^ +X-Content-Type-Options: nosniff$/m.test(defaults) ||
      !/^ +Cross-Origin-Opener-Policy: same-origin$/m.test(defaults) ||
      !/^ +Cross-Origin-Resource-Policy: same-origin$/m.test(defaults) ||
      !/^ +X-Permitted-Cross-Domain-Policies: none$/m.test(defaults) ||
      !/^ +Origin-Agent-Cluster: \?1$/m.test(defaults) ||
      required.some(value => !directives.includes(value)) ||
      new Set(directives.map(d => d.split(' ')[0])).size !== directives.length ||
      /'unsafe-eval'|script-src[^;]*'unsafe-inline'|script-src-elem/i.test(template)) {
    throw new Error('Unsafe headers template')
  }
  const policies = new Map()
  let headers = template.trimEnd() + '\n'
  if (preview) headers = headers.replace(/^\/\*\r?\n/, '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n')
  for (const [name,data] of files) {
    if (!name.endsWith('.html')) continue
    if (!/^\/[\w/-]+\.html$/.test(name)) throw new Error('Non-literal HTML asset route')
    const route = name.slice(0, -5).replace(/\/index$/, '') || '/'
    const scripts = scriptSources(data.toString('utf8'), files)
    const policy = scripts ? base.replace("script-src 'self';", "script-src 'self' " + scripts + ';') : base
    for (const path of new Set([route, route === '/' ? '/' : route + '/', name])) {
      if (policies.has(path)) throw new Error('Overlapping document routes')
      policies.set(path, policy)
      // Workers Static Assets applies the exact "/" rule before "/*" on
      // the root. Two enforced CSPs intersect, blocking Next hydration even
      // if one policy contains every required hash. Give "/" only one match.
      if (path === '/') continue
      headers += path + '\n  ! ' + headerName + '\n  ' + headerName + ': ' + policy + '\n'
    }
  }
  if (policies.has('/')) headers = headers.replace(base, () => policies.get('/'))
  if (!policies.has('/') || headers.split('\n').some(line => line.length > 2000) ||
      headers.split('\n').filter(line => line.startsWith('/') || line.startsWith('https:')).length > 100) {
    throw new Error('Missing root or Cloudflare header rule limit exceeded')
  }
  return { headers, shell: policies.get('/') }
}

const previewScript = Buffer.from([
  'export default { async fetch(request, env) {',
  '  if (/^\\/(api|result|home|roll)(\\/|$)/.test(new URL(request.url).pathname)) {',
  "    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' } })",
  '  }',
  '  return env.ASSETS.fetch(request)',
  '} }',
].join('\n'))

export function prepareBuild(root, mode, env) {
  const files = new Map()
  walk(join(root, 'out'), '', files)
  for (const name of ['/index.html', '/year.webp', '/_headers', '/manifest.webmanifest', '/icon.svg', '/sw.js']) {
    if (!files.get(name)?.length) throw new Error('Incomplete Next.js export')
  }
  for (const bytes of files.values()) scanBytes(bytes, env)
  let pwa
  try { pwa = JSON.parse(files.get('/manifest.webmanifest').toString('utf8')) }
  catch { throw new Error('Invalid PWA manifest') }
  if (pwa.start_url !== '/' || pwa.scope !== '/' || !Array.isArray(pwa.icons) ||
      pwa.icons.some(icon => !files.has(icon.src)) ||
      ['192x192', '512x512'].some(size => !pwa.icons.some(icon => icon.sizes === size && icon.type === 'image/png'))) {
    throw new Error('Invalid PWA entry point or missing icon')
  }
  const { headers, shell } = generateHeaders(files.get('/_headers').toString('utf8'), files, mode.preview)
  files.delete('/_headers')
  const path = join(root, 'dist', 'worker.mjs')
  if (!lstatSync(path).isFile()) throw new Error('Missing Worker')
  const worker = readFileSync(path)
  if (!worker.length) throw new Error('Empty Worker')
  scanBytes(worker, env, true)
  const script = mode.preview ? previewScript : worker

  // Sorted, unambiguous file list. The provenance document is intentionally outside its own digest.
  const assets = [...files.keys()].sort().map(path => ({
    path, bytes: files.get(path).length, sha256: sha256(files.get(path)),
  }))
  const info = {
    version: 1,
    ...mode.identity,
    assetsSha256: sha256(JSON.stringify(assets)),
    workerSha256: sha256(script),
    headersSha256: sha256(headers),
    assets,
  }
  const provenance = Buffer.from(JSON.stringify(info))
  scanBytes(provenance, env)
  files.set('/build-info.json', provenance)
  const manifest = Object.create(null)
  const blobs = new Map()
  for (const [name,data] of files) {
    const ext = extname(name)
    const hash = createHash('sha256').update(ext).update(data).digest('hex').slice(0, 32)
    manifest[name] = { hash, size: data.length }
    blobs.set(hash, new Blob([data.toString('base64')], { type: type[ext] }))
  }
  const config = {
    _headers: headers,
    html_handling: 'auto-trailing-slash',
    not_found_handling: '404-page',
    run_worker_first: ['/api/*', '/result/*', '/home/*', '/roll/*'],
  }
  const metadata = {
    main_module: 'worker.mjs',
    compatibility_date: '2026-12-15',
    bindings: [{ type: 'assets', name: 'ASSETS' }],
    observability: { enabled: false },
  }
  if (!mode.preview) {
    metadata.keep_bindings = ['secret_text', 'plain_text']
    metadata.bindings.push(
      {"type": "service", "name": "PEER_SCHOOL", "service": "thehanbom-suwon", "entrypoint": "MeshDirectory"},
      {"type": "service", "name": "PEER_CLOSET", "service": "hanbom-gyobok", "entrypoint": "MeshDirectory"},
      {"type": "service", "name": "PEER_COUNTDOWN", "service": "years-counting", "entrypoint": "MeshDirectory"},
      {"type": "service", "name": "PEER_SHORE", "service": "memorial-1229", "entrypoint": "MeshDirectory"},
      { type: 'plain_text', name: 'SHELL_CSP', text: shell },
      { type: 'durable_object_namespace', name: 'VAULT', class_name: 'VaultStorage' },
      { type: 'ratelimit', name: 'API_LIMIT', namespace_id: '26261215', simple: { limit: 60, period: 60 } },
    )
    if (mode.first) {
      metadata.migrations = { new_tag: 'v1', steps: [{ new_sqlite_classes: ['VaultStorage'] }] }
    }
  }
  return { config, metadata, info, blobs, script, manifest }
}
