export const kakaoCallbackPath = '/api/auth/kakao/callback'
const authEndpoint = 'https://kauth.kakao.com/oauth/authorize'
const tokenEndpoint = 'https://kauth.kakao.com/oauth/token'
const userEndpoint = 'https://kapi.kakao.com/v2/user/me'

async function safeFetch(url: string, options: RequestInit) {
  const response = await fetch(url, { ...options, redirect: 'manual' })
  if (response.status >= 300 && response.status < 400) {
    throw new Error('Kakao endpoint returned a redirect')
  }
  return response
}

export function kakaoAuthorizationURL(
  origin: string,
  client: string,
  state: string,
  challenge: string,
) {
  const params = new URLSearchParams({
    client_id: client,
    redirect_uri: origin + kakaoCallbackPath,
    response_type: 'code',
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })
  return authEndpoint + '?' + params
}

type KakaoGrant = {
  origin: string
  client: string
  secret?: string
  code: string
  verifier: string
}

type KakaoIdentity =
  | { sub: string }
  | { error: 'client' | 'grant' | 'provider' | 'network' | 'request' | 'token' }

export async function exchangeKakaoCode({
  origin,
  client,
  secret,
  code,
  verifier,
}: KakaoGrant): Promise<KakaoIdentity> {
  let tokenRes: Response
  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: client,
      redirect_uri: origin + kakaoCallbackPath,
      code,
      code_verifier: verifier,
    })
    if (secret) body.set('client_secret', secret)
    tokenRes = await safeFetch(tokenEndpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
        Accept: 'application/json',
      },
      body: body.toString(),
    })
  } catch {
    return { error: 'network' }
  }

  let accessToken: string
  try {
    const body = (await tokenRes.json()) as {
      error?: string
      error_code?: string
      access_token?: string
    }
    if (!tokenRes.ok) {
      if (
        body.error === 'invalid_client' ||
        body.error === 'unauthorized_client' ||
        body.error_code === 'KOE009' ||
        body.error_code === 'KOE010' ||
        body.error_code === 'KOE101' ||
        body.error_code === 'KOE114' ||
        body.error_code === 'KOE126' ||
        body.error_code === 'KOE127'
      ) {
        return { error: 'client' }
      }
      if (
        body.error === 'invalid_grant' ||
        body.error_code === 'KOE303' ||
        body.error_code === 'KOE320' ||
        body.error_code === 'KOE322'
      ) {
        return { error: 'grant' }
      }
      if (
        body.error === 'invalid_request' ||
        body.error === 'invalid_scope' ||
        body.error_code === 'KOE201' ||
        body.error_code === 'KOE205' ||
        body.error_code === 'KOE237' ||
        body.error_code === 'KOE310'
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
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
        Accept: 'application/json',
      },
    })
  } catch {
    return { error: 'network' }
  }

  try {
    if (!userRes.ok) return { error: 'provider' }
    const profile = (await userRes.json()) as { id?: number | string }
    const id = typeof profile.id === 'number' && Number.isSafeInteger(profile.id) && profile.id > 0
      ? String(profile.id)
      : typeof profile.id === 'string' && /^\d{1,30}$/.test(profile.id)
        ? profile.id
        : ''
    if (!id) return { error: 'token' }
    return { sub: id }
  } catch {
    return { error: 'token' }
  }
}
