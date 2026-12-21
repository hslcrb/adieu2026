import { keySession } from './memory-session'
import type { Mode } from './memory-types'
import { accountProof, clearLocalVault, legacyFor, useSessionKey, revokeLegacyShares } from './vault'
import { returnPath } from './routes'

export type OAuthProvider = 'google' | 'kakao' | 'github'
export type AuthProvider = OAuthProvider | 'email'
export type ProviderAvailability = Record<AuthProvider, boolean>

export type AccountState = {
  signedIn: boolean
  googleEnabled: boolean
  providers?: ProviderAvailability
  error?: string
  destination?: string
  friendReturn?: boolean
  friendWindow?: boolean
  continueWithPasskey?: boolean
  mode?: Mode
  vault?: string
}
type Status = AccountState & {
  pending: boolean
  target?: string
  vault?: string
  googleLinked?: boolean
  needsLegacyKey?: boolean
  generation?: number
  unlocked?: boolean
}
const returnKey = 'adieu:google-return'

const providerOrigins: Record<OAuthProvider, string> = {
  google: 'https://accounts.google.com',
  kakao: 'https://kauth.kakao.com',
  github: 'https://github.com',
}

const providerNames: Record<AuthProvider, string> = {
  google: 'Google',
  kakao: '카카오',
  github: 'GitHub',
  email: '이메일',
}

async function auth<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/auth/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body
      ? {
          'Content-Type': 'application/json',
          ...(path === 'delete' && keySession() ? { 'X-Adieu-Unlock': keySession()!.proof } : {}),
        }
      : undefined,
    body: body && JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
    keepalive: path === 'logout',
    referrerPolicy: 'strict-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('계정 서버에 연결할 수 없어요')
  }
  const data = await response.json()
  if (response.ok) return data
  if (response.status === 429) throw new Error('잠시 쉬었다 다시 시도해 주세요')
  if (data.error === 'migration')
    throw new Error(
      '이전 기록을 처음 한 번만 옮겨 주세요. 마지막으로 기록을 열었던 브라우저에서 같은 Google 계정으로 로그인하면 자동으로 옮겨져요',
    )
  if (data.error === 'account') throw new Error('이 보관함과 연결한 계정으로 다시 시도해 주세요')
  if (data.error === 'google') throw new Error('Google 인증이 만료됐어요. 다시 로그인해 주세요')
  if (data.error === 'email') throw new Error('올바른 이메일 주소를 입력해 주세요')
  if (data.error === 'code') throw new Error('인증 번호가 맞지 않거나 만료됐어요. 다시 확인해 주세요')
  if (data.error === 'locked') throw new Error('인증 번호를 여러 번 틀렸어요. 새 인증 번호를 받아 주세요')
  if (data.error === 'unavailable') {
    const provider = path.split('/')[0] as AuthProvider
    const name = providerNames[provider] ?? '로그인'
    throw new Error(`아직 ${name} 로그인을 사용할 수 없어요`)
  }
  if (response.status === 401) throw new Error('다시 로그인해 주세요')
  throw new Error('요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요')
}

const issues: Record<string, string> = {
  cancelled: 'Google 인증이 취소됐어요',
  state: '로그인이 끊겼어요. 쿠키를 허용하고 다시 시도해 주세요',
  expired: '인증 시간이 지났어요. Google에서 다시 인증해 주세요',
  client: 'Google 로그인 설정을 확인해야 해요. 도움말의 문의처에 G04를 알려 주세요',
  grant: 'Google에서 로그인 요청의 유효기간이 지났거나 이미 처리됐어요. 처음부터 다시 시도해 주세요',
  provider: 'Google에서 인증을 마치지 못했어요. 잠시 후 다시 시도해 주세요',
  network: 'Google 인증 서버에 연결하지 못했어요. 문제가 계속되면 G10을 알려 주세요',
  request: 'Google에서 로그인 요청을 거절했어요. 도움말의 문의처에 G11을 알려 주세요',
  token: 'Google의 본인 확인 정보를 검증하지 못했어요. 다시 시도해도 같다면 G07을 알려 주세요',
  keys: 'Google에 연결하지 못했어요. 잠시 후 다시 시도해 주세요',
  storage: 'Google 인증은 끝났지만 보관함 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요',
  cookie: 'Google 인증 후 연결 정보가 사라졌어요. 브라우저에서 사이트 쿠키를 허용하고 다시 로그인해 주세요',
  invalid: '이전 로그인 요청을 마무리하지 못했어요. Google에서 다시 시작해 주세요',
}
export function googleProblem(result: string | null) {
  return result && Object.hasOwn(issues, result) ? issues[result] : undefined
}

export function authProblem(result: string | null, provider?: string | null) {
  const base = googleProblem(result)
  if (!base) return undefined
  if (provider === 'kakao' || provider === 'github') {
    return base.replaceAll('Google', providerNames[provider])
  }
  return base
}

const friendReturn = 'friend'
const friendWindow = 'friend-window'
const sharedPath = /^\/(?:home|result)\/[\w-]{43}\/?(?:#.*)?$/
export function pendingDestination() {
  let dest = ''
  try {
    dest = sessionStorage.getItem(returnKey) || ''
  } catch {}
  // Earlier versions stored the whole link. Discard the fragment on sight.
  if (dest === friendWindow) return { destination: '/account', friendReturn: true, friendWindow: true }
  if (dest === friendReturn || sharedPath.test(dest)) return { destination: '/account', friendReturn: true }
  return { destination: returnPath(dest || '/') }
}

let revision = 0
let inspecting: Promise<AccountState> | undefined
export function invalidateAccountInspection() {
  revision++
  inspecting = undefined
}

async function inspectAccount(epoch: number): Promise<AccountState> {
  const assertCurrent = () => {
    if (epoch !== revision) throw new Error('계정 상태가 바뀌었어요. 다시 확인해 주세요')
  }
  const status = await auth<Status>('status')
  assertCurrent()
  const search = typeof window !== 'undefined' ? new URLSearchParams(location.search) : null
  const googleOutcome = search?.get('adieu_google') ?? null
  const genericOutcome = search?.get('adieu_auth') ?? null
  const outcome = googleOutcome ?? genericOutcome
  const providerParam = googleOutcome ? 'google' : search?.get('provider') ?? null
  const route = outcome ? pendingDestination() : {}
  if (typeof window !== 'undefined') {
    try {
      if (outcome || sessionStorage.getItem(returnKey)?.includes('#')) sessionStorage.removeItem(returnKey)
    } catch {}
  }
  const state: AccountState = {
    signedIn: false,
    googleEnabled: status.googleEnabled,
    providers: status.providers,
    ...route,
  }
  const error = authProblem(
    outcome === 'ready' && !status.pending && !status.signedIn ? 'cookie' : outcome,
    providerParam,
  )
  if (error) return { ...state, error }
  const redeem = status.pending === true && (outcome === 'ready' || typeof window === 'undefined')
  if (!redeem && (!status.signedIn || !status.googleLinked)) return state
  const expected = redeem ? status.target : status.vault
  // An active session can belong to a different account than a pending ticket.
  const legacy =
    status.needsLegacyKey === true && expected && (!status.pending || redeem)
      ? await legacyFor(expected)
      : undefined
  assertCurrent()
  const result = await auth<{
    mode?: Mode
    key?: string
    vault: string
    googleLinked: boolean
    signedIn: boolean
  }>(redeem ? 'session' : 'access', legacy ? { legacy } : {})
  assertCurrent()
  if (!result.signedIn || !result.googleLinked || (expected && result.vault !== expected))
    throw new Error('계정 정보를 다시 확인해 주세요')
  const mode = result.mode ?? 'legacy'
  if (mode === 'legacy' && result.key) await useSessionKey(result.key, result.vault)
  else if (mode === 'legacy') throw new Error('이전 기록을 확인할 수 없어요')
  else if (keySession()?.vault !== result.vault) await clearLocalVault()
  assertCurrent()
  if (redeem) notifyTabs()
  return {
    ...state,
    signedIn: true,
    mode,
    vault: result.vault,
    continueWithPasskey: redeem && mode === 'sealed' && !state.friendReturn,
  }
}

// Deduplicate React's repeated mount without letting an old completion clear a newer request.
export function getAccount() {
  if (!inspecting) {
    const epoch = revision
    inspecting = inspectAccount(epoch).finally(() => {
      if (revision === epoch) inspecting = undefined
    })
  }
  return inspecting
}

// Check cookies after returning from a different tab. Never consume a pending OAuth ticket here.
export async function sessionChanged(current: AccountState) {
  const session = keySession()
  const status = await auth<Status>('status')
  if (status.pending || keySession() !== session) return false
  return (
    current.signedIn !== status.signedIn ||
    (current.signedIn &&
      (current.vault !== status.vault ||
        current.mode !== (status.mode ?? 'legacy') ||
        (!!session &&
          (status.unlocked === false ||
            (status.generation !== undefined && session.generation !== status.generation)))))
  )
}

export async function startOAuth(provider: OAuthProvider, destination = '/'): Promise<void> {
  const friend = sharedPath.test(destination)
  // Open synchronously from the gesture. The child starts blank and loses its
  // opener before navigation. Neither window ever sends the link to the other.
  try {
    sessionStorage.removeItem(returnKey)
  } catch {}
  let popup: Window | null = null
  if (friend && typeof window !== 'undefined') {
    try {
      popup = window.open('about:blank', '_blank')
      if (popup) popup.opener = null
    } catch {
      popup?.close()
      popup = null
    }
  }
  try {
    const { url } = await auth<{ url: string }>(`${provider}/start`, {})
    if (new URL(url).origin !== providerOrigins[provider])
      throw new Error(`${providerNames[provider]} 주소를 확인하지 못했어요`)
    const next = popup ? friendWindow : friend ? friendReturn : returnPath(destination)
    if (popup?.closed) throw new Error('로그인 창을 닫았어요. 다시 시도해 주세요')
    try {
      const storage = popup ? popup.sessionStorage : sessionStorage
      storage.setItem(returnKey, next)
    } catch {
      if (friend && !popup)
        throw new Error('팝업을 허용하거나 첫 화면에서 로그인한 뒤 친구의 링크를 다시 열어 주세요')
    }
    if (popup) popup.location.replace(url)
    else location.assign(url)
  } catch (error) {
    popup?.close()
    throw error
  }
}

export async function startGoogle(destination = '/'): Promise<void> {
  return startOAuth('google', destination)
}

export async function startEmailLogin(email: string): Promise<{ expiresIn: number }> {
  return auth<{ ok: true; expiresIn: number }>('email/start', { email })
}

export async function verifyEmailLogin(email: string, code: string): Promise<AccountState> {
  await auth<{ ok: true; pending: true }>('email/verify', { email, code })
  const result = await auth<{
    mode?: Mode
    key?: string
    vault: string
    googleLinked: boolean
    signedIn: boolean
  }>('session', {})
  if (!result.signedIn || !result.googleLinked) throw new Error('이메일 로그인을 완료하지 못했어요')
  const mode = result.mode ?? 'setup'
  if (mode === 'legacy' && result.key) await useSessionKey(result.key, result.vault)
  else if (keySession()?.vault !== result.vault) await clearLocalVault()
  invalidateAccountInspection()
  notifyTabs()
  return {
    signedIn: true,
    googleEnabled: true,
    mode,
    vault: result.vault,
    continueWithPasskey: mode === 'sealed',
  }
}

export type SessionNotice = 'changed' | 'locked' | 'signed-out' | 'activity'
let channel: BroadcastChannel | undefined
// A single channel object per tab prevents a sender from receiving its own
// invalidation during OAuth or registration. Messages carry no user data.
export function sessionChannel() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return
  try {
    return (channel ??= new BroadcastChannel('adieu:session'))
  } catch {
    return
  }
}
export function notifyTabs(message: SessionNotice = 'changed') {
  sessionChannel()?.postMessage(message)
}
export async function signOut() {
  invalidateAccountInspection()
  void clearLocalVault()
  notifyTabs('signed-out')
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('adieu:session-ended', { detail: 'signed-out' }))
  }
  try {
    await auth('logout', {})
  } catch (error) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('adieu:logout-failed'))
    throw error
  }
}
export async function deleteAccount() {
  const { proof } = await accountProof()
  await revokeLegacyShares()
  await auth('delete', { proof, confirm: true })
  invalidateAccountInspection()
  await clearLocalVault()
  notifyTabs('signed-out')
}
