import type { DurableObjectNamespace } from '@cloudflare/workers-types'
import { protectResponse } from './web-security'
import { handleApi } from './api'
import { VaultStorage } from './storage'

import { WorkerEntrypoint } from 'cloudflare:workers'
import { exchange, perform, handleMesh, type MeshEnv } from './mesh'
import type { Action } from '../mesh/edge.js'

export { VaultStorage }
export class MeshDirectory extends WorkerEntrypoint {
  highlight() { return {id:'adieu', detail:'겨울 우체국 · 받은 편지와 예약 발송'} }
}

// The binding, never a request parameter, selects the audience.
function mailbox(app: string) {
  return class extends WorkerEntrypoint<Env> {
    exchange(code:string, verifier:string) { return exchange(this.env,app,code,verifier) }
    perform(token:string, action:Action) { return perform(this.env,app,token,action) }
  }
}
export class SchoolMail extends mailbox('school') {}
export class ClosetMail extends mailbox('closet') {}
export class CountdownMail extends mailbox('countdown') {}
export class ShoreMail extends mailbox('shore') {}

type Env = {
  SHELL_CSP?: string
  ROLLING_PUBLIC?: MeshEnv['ROLLING_PUBLIC']
  VAULT_WRAPPING_KEY?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  VAULT: DurableObjectNamespace<VaultStorage>
  ASSETS: { fetch(input: string): Promise<Response> }
  API_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> }
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname.startsWith('/api/mesh/')) return handleMesh(request, env)
  if (url.pathname.startsWith('/api/')) return handleApi(request, env.VAULT, env.API_LIMIT, env)
  if (/^\/(result|home|roll)\/[a-zA-Z0-9_-]{43}\/?$/.test(url.pathname)) {
    const response = await env.ASSETS.fetch(new URL('/', url).href)
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
    headers.set('Referrer-Policy', 'no-referrer')
    return new Response(response.body, { status: response.status, headers })
  }
  return env.ASSETS.fetch(request.url)
}
export default {
  async fetch(request: Request, env: Env) {
    return protectResponse(await route(request, env), request, env.SHELL_CSP)
  },
}
