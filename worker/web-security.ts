// Static Assets applies _headers to documents. Worker-generated responses need
// their own policy, including shared pages that reuse the root document.
const denied = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

export function protectResponse(response: Response, request: Request, shellCsp?: string): Response {
  const path = new URL(request.url).pathname
  const api = /^\/api(?:\/|$)/.test(path)
  const share = /^\/(?:result|home|roll)\/[\w-]{43}\/?$/.test(path)
  const wrapped = new Response(response.body, response)
  const headers = wrapped.headers
  headers.set('Cache-Control', api ? 'private, no-store' : 'no-store')
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Strict-Transport-Security', 'max-age=31536000')
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  headers.set('X-Permitted-Cross-Domain-Policies', 'none')
  headers.set('Origin-Agent-Cluster', '?1')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), publickey-credentials-create=(self), publickey-credentials-get=(self)')
  if (api || share) headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  if (api) {
    headers.set('Content-Security-Policy', denied)
  } else if (shellCsp && (share || path === '/') && response.ok) {
    // Fixed at build time. Never authorize scripts by hashing a request or a dynamic response.
    headers.set('Content-Security-Policy', shellCsp)
  } else if (!headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', denied)
  }
  return wrapped
}
