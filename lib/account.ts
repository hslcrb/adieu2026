import { accountProof, clearLocalVault, legacyFor, useSessionKey, revokeLegacyShares } from './vault'
import { isPage } from './routes'

export type AccountState = {
  signedIn: boolean
  googleEnabled: boolean
  error?: string
  destination?: string
}
type Status = AccountState & { pending: boolean; target?: string; vault?: string; googleLinked?: boolean }
const returnKey = 'adieu:google-return'

async function auth<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/auth/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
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
  if (data.error === 'account') throw new Error('이 보관함과 연결한 Google 계정으로 다시 시도해 주세요')
  if (data.error === 'google') throw new Error('Google 인증이 만료됐어요. 다시 로그인해 주세요')
  if (data.error === 'unavailable') throw new Error('아직 Google 로그인을 사용할 수 없어요')
  if (response.status === 401) throw new Error('다시 로그인해 주세요')
  throw new Error('요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요')
}

const issues: Record<string, string> = {
  cancelled: 'Google 인증이 취소됐어요. 계속하려면 계정을 다시 선택해 주세요',
  state:
    '인증을 시작한 브라우저와 연결이 끊겼어요. 같은 브라우저에서 쿠키를 허용하고 한 탭에서 다시 시작해 주세요',
  expired: '인증 시간이 지났어요. Google에서 다시 인증해 주세요',
  client: 'Google 로그인 설정을 확인해야 해요. 도움말의 문의처에 G04를 알려 주세요',
  grant: 'Google에서 로그인 요청의 유효기간이 지났거나 이미 처리됐어요. 처음부터 다시 시도해 주세요',
  provider: 'Google에서 인증을 마치지 못했어요. 잠시 후 다시 시도해 주세요',
  network: 'Google 인증 서버에 연결하지 못했어요. 문제가 계속되면 G10을 알려 주세요',
  request: 'Google에서 로그인 요청을 거절했어요. 도움말의 문의처에 G11을 알려 주세요',
  token: 'Google의 본인 확인 정보를 검증하지 못했어요. 다시 시도해도 같다면 G07을 알려 주세요',
  keys: 'Google 서명 확인용 키를 가져오지 못했어요. 잠시 후 다시 시도해 주세요',
  storage: 'Google 인증은 끝났지만 보관함 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요',
  cookie: 'Google 인증 후 연결 정보가 사라졌어요. 브라우저에서 사이트 쿠키를 허용하고 다시 로그인해 주세요',
  invalid: '이전 로그인 요청을 마무리하지 못했어요. Google에서 다시 시작해 주세요',
}
export function googleProblem(result: string | null) {
  return result && Object.hasOwn(issues, result) ? issues[result] : undefined
}

function returnedTo() {
  let dest = ''
  try {
    dest = sessionStorage.getItem(returnKey) || ''
    sessionStorage.removeItem(returnKey)
  } catch {}
  if (isPage(dest) || /^\/(home|result)\/[\w-]{43}\/?#[\w-]{43}$/.test(dest)) return dest
  return '/review'
}

async function inspectAccount(): Promise<AccountState> {
  const status = await auth<Status>('status')
  const outcome =
    typeof window !== 'undefined' ? new URLSearchParams(location.search).get('adieu_google') : null
  const destination = outcome ? returnedTo() : undefined
  const state = { signedIn: false, googleEnabled: status.googleEnabled, destination }
  const error = googleProblem(
    outcome === 'ready' && !status.pending && !status.signedIn ? 'cookie' : outcome,
  )
  if (error) return { ...state, error }
  if (!status.pending && (!status.signedIn || !status.googleLinked)) return state
  const expected = status.pending ? status.target : status.vault
  const legacy = await legacyFor(expected)
  const result = await auth<{ key: string; vault: string; googleLinked: boolean; signedIn: boolean }>(
    status.pending ? 'session' : 'access',
    legacy ? { legacy } : {},
  )
  if (!result.signedIn || !result.googleLinked || (expected && result.vault !== expected))
    throw new Error('Google 계정을 다시 확인해 주세요')
  await useSessionKey(result.key, result.vault)
  return { ...state, signedIn: true }
}

// React Strict Mode may mount the account gate twice during a Google redirect.
let inspecting: Promise<AccountState> | undefined
export function getAccount() {
  return (inspecting ??= inspectAccount().finally(() => {
    inspecting = undefined
  }))
}

export async function startGoogle(destination = '/review'): Promise<void> {
  const { url } = await auth<{ url: string }>('google/start', {})
  if (new URL(url).origin !== 'https://accounts.google.com')
    throw new Error('Google 주소를 확인하지 못했어요')
  try {
    sessionStorage.setItem(returnKey, destination)
  } catch {}
  location.assign(url)
}
export async function signOut() {
  await auth('logout', {})
  await clearLocalVault()
}
export async function deleteAccount() {
  const { proof } = await accountProof()
  await revokeLegacyShares()
  await auth('delete', { proof, confirm: true })
  await clearLocalVault()
}
