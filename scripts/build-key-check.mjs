// Separate static preview for real-device acceptance. No application Worker,
// database, session, OAuth or credential verification endpoint is deployed.
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { scanBytes, sha256 } from './security.mjs'
const source = (name) => readFileSync('preview/' + name, 'utf8')
const client = (
  await build({
    entryPoints: ['preview/key-check.ts'],
    bundle: true,
    minify: true,
    platform: 'browser',
    write: false,
    target: 'es2022',
  })
).outputFiles[0].text
if (
  /\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|WebSocket|caches)\b/.test(
    client,
  )
)
  throw Error('Diagnostics must stay local')
const assets = {
  '/': ['text/html; charset=utf-8', source('index.html')],
  '/check.css': ['text/css; charset=utf-8', source('check.css')],
  '/check.js': ['text/javascript; charset=utf-8', client],
  '/key.svg': ['image/svg+xml', source('key.svg')],
  '/manifest.webmanifest': [
    'application/manifest+json',
    JSON.stringify({
      name: '아듀 열쇠 시험',
      short_name: '열쇠 시험',
      display: 'standalone',
      start_url: '/',
      theme_color: '#16413a',
      background_color: '#f0f4ed',
      icons: [{ src: '/key.svg', sizes: 'any', type: 'image/svg+xml' }],
    }),
  ],
}
const headers = {
  'Content-Security-Policy':
    "default-src 'none'; connect-src 'none'; img-src 'self'; manifest-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'",
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy':
    'camera=(),microphone=(),geolocation=(),publickey-credentials-get=(self),publickey-credentials-create=(self)',
}
const worker = [
  'const assets=' + JSON.stringify(assets),
  'const policy=' + JSON.stringify(headers),
  'export default {fetch(request){',
  ' const url=new URL(request.url), name=url.pathname',
  ' if(!["localhost","127.0.0.1"].includes(url.hostname)&&!/^adieu2026-key-check[.][a-z0-9-]+[.]workers[.]dev$/.test(url.hostname))return new Response(null,{status:404,headers:policy})',
  ' if(!["GET","HEAD"].includes(request.method)||url.search||!Object.hasOwn(assets,name))return new Response(null,{status:404,headers:policy})',
  ' const [type,body]=assets[name]',
  ' return new Response(request.method==="HEAD"?null:body,{headers:{...policy,"Content-Type":type}})',
  '}}',
].join('\n')
scanBytes(Buffer.from(worker), process.env, true)
mkdirSync('dist', { recursive: true })
writeFileSync('dist/key-check.mjs', worker)
console.log('Isolated PRF check SHA-256', sha256(worker))
