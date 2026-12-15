import {
  acceptAccountKey,
  accountProof,
  clearLocalVault,
  hasLocalKey,
  revokeLegacyShares,
} from './vault'

export type AccountState = {
  signedIn: boolean
  googleEnabled: boolean
  googleLinked: boolean
  hasLocalKey: boolean
  pending: boolean
  needsKey: boolean
  error?: string
}

type Status = Pick<AccountState, 'signedIn' | 'googleEnabled' | 'googleLinked'> & {
  pending: boolean
  target?: string
  vault?: string
}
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
  if (data.error === 'missing') throw new Error('복구 코드에 해당하는 계정을 찾을 수 없어요')
  if (data.error === 'account') throw new Error('이 보관함과 연결한 Google 계정으로 다시 시도해 주세요')
  if (data.error === 'google')
    throw new Error('Google 인증이 만료됐거나 다른 계정의 보관함이에요. 다시 인증해 주세요')
  if (data.error === 'unavailable') throw new Error('아직 Google 로그인을 사용할 수 없어요')
  if (response.status === 401) throw new Error('다시 로그인해 주세요')
  throw new Error('요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요')
}

function consentRequired(consent: boolean) {
  if (consent !== true) throw new Error('기록 보관과 개인정보 처리 안내를 확인해 주세요')
}

async function connect(status: Status, code?: string): Promise<AccountState> {
  if (!status.googleEnabled || !status.pending)
    throw new Error('Google 인증이 필요해요. Google에서 다시 인증해 주세요')
  const { id, ...tokens } = await accountProof(code)
  if (status.target && id !== status.target) {
    throw new Error('Google 계정에 연결된 복구 코드를 입력해 주세요')
  }
  const details = await auth<{ signedIn: boolean; googleLinked: boolean }>('session', {
    ...tokens,
    consent: true,
    create: code === undefined,
    google: true,
  })
  if (!details.googleLinked || !details.signedIn) throw new Error('Google 연결을 확인하지 못했어요')
  if (code !== undefined) await acceptAccountKey(code)
  return {
    signedIn: true,
    pending: false,
    hasLocalKey: true,
    needsKey: false,
    googleEnabled: status.googleEnabled,
    googleLinked: details.googleLinked,
  }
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
  cookie:
    'Google 인증 후 연결 정보가 사라졌어요. 브라우저에서 사이트 쿠키를 허용하고 다시 로그인해 주세요',
  invalid: '이전 로그인 요청을 마무리하지 못했어요. Google에서 다시 시작해 주세요',
}
export function googleProblem(result: string | null) {
  return result && Object.hasOwn(issues, result) ? issues[result] : undefined
}

async function inspectAccount(): Promise<AccountState> {
  const status = await auth<Status>('status')
  const local = hasLocalKey()
  const current = local ? await accountProof().catch(() => null) : null
  let googleResult: string | null = null
  if (typeof window !== 'undefined') {
    const query = new URLSearchParams(location.search)
    googleResult = query.get('adieu_google')
    if (googleResult) {
      const destination = sessionStorage.getItem(returnKey) ?? '/'
      sessionStorage.removeItem(returnKey)
      if (/^\/(home|result)\/[\w-]{43}\/?#[\w-]{43}$/.test(destination)) {
        history.replaceState(null, '', destination)
      } else {
        history.replaceState(null, '', '/')
      }
    }
  }
  const signedIn = !!(current && status.signedIn && status.googleLinked && current.id === status.vault)
  const state: AccountState = {
    signedIn,
    googleLinked: signedIn,
    googleEnabled: status.googleEnabled,
    hasLocalKey: !!current,
    pending: false,
    needsKey: false,
  }
  const problem = googleProblem(
    googleResult === 'ready' && !status.pending && !signedIn ? 'cookie' : googleResult,
  )
  if (problem) return { ...state, error: problem }
  if (status.pending && status.googleEnabled) {
    // Only a confirmed, previously linked Google subject may reopen this device automatically.
    if (current && status.target === current.id) return connect(status)
    return {
      ...state,
      signedIn: false,
      pending: true,
      googleLinked: !!status.target,
      needsKey: !!status.target || (local && !current),
    }
  }
  return state
}
// React Strict Mode may mount the account gate twice during a Google redirect.
let inspecting: Promise<AccountState> | undefined
export function getAccount() {
  return (inspecting ??= inspectAccount().finally(() => {
    inspecting = undefined
  }))
}

// Exchange the verified Google ticket for a session. A recovery code supplies
// decryption material only and is never sent to the server.
export async function openAfterGoogle(code?: string) {
  if (code !== undefined && !/^(AD26-)?[\w-]{43}$/.test(code.trim()))
    throw new Error('복구 코드를 다시 확인해 주세요')
  return connect(await auth<Status>('status'), code)
}

export async function startGoogle(consent: boolean): Promise<void> {
  consentRequired(consent)
  const { url } = await auth<{ url: string }>('google/start', { consent: true })
  if (new URL(url).origin !== 'https://accounts.google.com')
    throw new Error('Google 주소를 확인하지 못했어요')
  sessionStorage.setItem(returnKey, location.pathname + location.hash)
  location.assign(url)
}

export async function signOut(): Promise<void> {
  await clearLocalVault()
  await auth('logout', {})
}

export async function deleteAccount(): Promise<void> {
  if (!hasLocalKey()) throw new Error('복구 코드로 보관함을 열어 주세요')
  const { proof } = await accountProof()
  await revokeLegacyShares()
  await auth('delete', { proof, confirm: true })
  await clearLocalVault(true)
}
