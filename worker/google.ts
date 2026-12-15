import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose'

export const callbackPath = '/api/auth/google/callback'
const issuer = 'https://accounts.google.com'
const keyEndpoint = new URL('https://www.googleapis.com/oauth2/v3/certs')
const keys = createRemoteJWKSet(keyEndpoint, {
  timeoutDuration: 8000,
  cacheMaxAge: 10 * 60 * 1000,
  [customFetch]: (url, options) => fetch(String(url), { ...options, redirect: 'error' }),
})

export function authorizationURL(
  origin: string,
  client: string,
  state: string,
  nonce: string,
  challenge: string,
) {
  const params = new URLSearchParams({
    client_id: client,
    response_type: 'code',
    scope: 'openid email',
    redirect_uri: origin + callbackPath,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    prompt: 'select_account',
  })
  return issuer + '/o/oauth2/v2/auth?' + params
}

type Grant = {
  origin: string
  client: string
  secret: string
  code: string
  verifier: string
  nonce: string
}
type Identity = { sub: string } | { error: 'client' | 'grant' | 'provider' | 'keys' | 'token' }

// Only receive tokens directly from the Google token endpoint. Do not log
// the response or return any Google tokens/profile fields to the browser.
export async function exchangeCode({
  origin,
  client,
  secret,
  code,
  verifier,
  nonce,
}: Grant): Promise<Identity> {
  let token: string
  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        client_id: client,
        client_secret: secret,
        grant_type: 'authorization_code',
        redirect_uri: origin + callbackPath,
        code_verifier: verifier,
        code,
      }),
    })
    const body = (await response.json()) as { error?: string; id_token?: string }
    if (!response.ok) {
      if (
        body.error === 'invalid_client' ||
        body.error === 'unauthorized_client' ||
        body.error === 'redirect_uri_mismatch'
      )
        return { error: 'client' }
      if (body.error === 'invalid_grant') return { error: 'grant' }
      return { error: 'provider' }
    }
    if (typeof body.id_token !== 'string' || !body.id_token || body.id_token.length > 16384)
      return { error: 'token' }
    token = body.id_token
  } catch {
    return { error: 'provider' }
  }
  let fetchingKey = false
  try {
    const { payload } = await jwtVerify(
      token,
      async (header, jws) => {
        fetchingKey = true
        const key = await keys(header, jws)
        fetchingKey = false
        return key
      },
      {
        algorithms: ['RS256'],
        issuer: [issuer, 'accounts.google.com'],
        audience: client,
        requiredClaims: ['iss', 'aud', 'iat', 'exp', 'nonce', 'sub'],
        clockTolerance: 15,
        maxTokenAge: 600,
        currentDate: new Date(Date.now()),
      },
    )
    if (
      payload.nonce !== nonce ||
      payload.aud !== client ||
      (payload.azp !== undefined && payload.azp !== client) ||
      typeof payload.sub !== 'string' ||
      !/^[\x21-\x7e]{1,255}$/.test(payload.sub)
    )
      return { error: 'token' }
    return { sub: payload.sub }
  } catch {
    return { error: fetchingKey ? 'keys' : 'token' }
  }
}
