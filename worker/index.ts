import type { DurableObjectNamespace } from '@cloudflare/workers-types'
import { protectResponse } from './web-security'
import { handleApi } from './api'
import { VaultStorage } from './storage'

export { VaultStorage }

type Env = {
  SHELL_CSP?: string
  VAULT_WRAPPING_KEY?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  KAKAO_CLIENT_ID?: string
  KAKAO_CLIENT_SECRET?: string
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  RESEND_API_KEY?: string
  EMAIL_FROM?: string
  VAULT: DurableObjectNamespace<VaultStorage>
  ASSETS: { fetch(input: string): Promise<Response> }
  API_LIMIT?: { limit(input: { key: string }): Promise<{ success: boolean }> }
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname.startsWith('/api/')) return handleApi(request, env.VAULT, env.API_LIMIT, env)
  if (/^\/(result|home)\/[a-zA-Z0-9_-]{43}\/?$/.test(url.pathname)) {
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
