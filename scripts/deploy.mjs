// Direct Upload. All checks complete before a network connection is opened.
import { argv, env, cwd } from 'node:process'
import { deploymentMode, prepareBuild } from './security.mjs'
import { preflight } from './security-preflight.mjs'

const mode = deploymentMode(argv.slice(2), env)
preflight(cwd(), env)
const { config, metadata, info, script, manifest, blobs } = prepareBuild(cwd(), mode, env)
console.log(mode.target, info.assets.length, 'assets SHA-256', info.assetsSha256, 'Worker SHA-256', info.workerSha256)
if (mode.check) process.exit(0)

const account = mode.preview ? env.ADIEU_PREVIEW_ACCOUNT_ID : env.CLOUDFLARE_ACCOUNT_ID
const token = mode.preview ? env.ADIEU_PREVIEW_API_TOKEN : env.CLOUDFLARE_API_TOKEN
if (!account?.match(/^[0-9a-f]{32}$/) || !token)
  throw new Error('Missing credentials for this deployment target')
const base = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/'
async function request(method, path, body, auth = token) {
  const headers = { Authorization: 'Bearer ' + auth }
  if (!(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const result = await fetch(base + path, { method, headers, body, redirect: 'error' })
    .catch(() => { throw new Error('Cloudflare upload request failed') })
  const payload = await result.json().catch(() => null)
  if (!result.ok || !payload?.success)
    throw new Error('Cloudflare upload failed with status ' + result.status)
  return payload.result
}
const target = 'scripts/' + mode.target
const upload = await request('POST', target + '/assets-upload-session', { manifest })
let jwt = upload.buckets.length ? undefined : upload.jwt
for (const bucket of upload.buckets) {
  const form = new FormData()
  for (const hash of bucket) form.append(hash, blobs.get(hash), hash)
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
console.log('Deployed', mode.target, published.deployment_id)
