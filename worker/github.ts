export const githubCallbackPath = '/api/auth/github/callback'
const authEndpoint = 'https://github.com/login/oauth/authorize'
const tokenEndpoint = 'https://github.com/login/oauth/access_token'
const userEndpoint = 'https://api.github.com/user'

async function safeFetch(url: string, options: RequestInit) {
  const response = await fetch(url, { ...options, redirect: 'manual' })
  if (response.status >= 300 && response.status < 400) {
    throw new Error('GitHub endpoint returned a redirect')
  }
  return response
}

export function githubAuthorizationURL(
  origin: string,
  client: string,
  state: string,
  challenge: string,
) {
  const params = new URLSearchParams({
    client_id: client,
    redirect_uri: origin + githubCallbackPath,
    scope: 'read:user',
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })
  return authEndpoint + '?' + params
}

type GithubGrant = {
  origin: string
  client: string
  secret: string
  code: string
  verifier: string
}

type GithubIdentity =
  | { sub: string }
  | { error: 'client' | 'grant' | 'provider' | 'network' | 'request' | 'token' }

export async function exchangeGithubCode({
  origin,
  client,
  secret,
  code,
  verifier,
}: GithubGrant): Promise<GithubIdentity> {
  let tokenRes: Response
  try {
    tokenRes = await safeFetch(tokenEndpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        client_id: client,
        client_secret: secret,
        code,
        redirect_uri: origin + githubCallbackPath,
        code_verifier: verifier,
      }).toString(),
    })
  } catch {
    return { error: 'network' }
  }

  let accessToken: string
  try {
    const body = (await tokenRes.json()) as { error?: string; access_token?: string }
    if (!tokenRes.ok || body.error) {
      if (
        body.error === 'incorrect_client_credentials' ||
        body.error === 'redirect_uri_mismatch' ||
        body.error === 'application_suspended'
      ) {
        return { error: 'client' }
      }
      if (body.error === 'bad_verification_code' || body.error === 'expired_token') return { error: 'grant' }
      if (
        body.error === 'access_denied' ||
        body.error === 'incorrect_code_verifier' ||
        body.error === 'invalid_request'
      ) {
        return { error: 'request' }
      }
      return { error: 'provider' }
    }
    if (typeof body.access_token !== 'string' || !body.access_token || body.access_token.length > 4096) {
      return { error: 'token' }
    }
    accessToken = body.access_token
  } catch {
    return { error: 'provider' }
  }

  let userRes: Response
  try {
    userRes = await safeFetch(userEndpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + accessToken,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'Adieu-2026',
      },
    })
  } catch {
    return { error: 'network' }
  }

  try {
    if (!userRes.ok) return { error: 'provider' }
    const profile = (await userRes.json()) as { id?: number }
    if (typeof profile.id !== 'number' || !Number.isSafeInteger(profile.id) || profile.id <= 0) {
      return { error: 'token' }
    }
    return { sub: String(profile.id) }
  } catch {
    return { error: 'token' }
  }
}
