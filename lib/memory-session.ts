import { destroyMaster, type Master } from './envelopes'

export type KeySession = {
  master: Master
  vault: string
  generation: number
  proof: string
  owner: string
  ring: { privateKey: JsonWebKey; publicKey: string }
}

let current: KeySession | undefined
let epoch = 0
export function keySession() {
  return current
}
export function lockEpoch() {
  return epoch
}
export function forgetMemory() {
  epoch++
  if (current) destroyMaster(current.master)
  current = undefined
}
export function rememberMemory(value: KeySession, expected: number) {
  if (expected !== epoch) {
    destroyMaster(value.master)
    throw new Error('다시 잠금 해제해 주세요')
  }
  if (current?.master !== value.master && current) destroyMaster(current.master)
  current = value
}

export class MemoryError extends Error {
  constructor(readonly issue: string) {
    const copy: Record<string, string> = {
      verification: '패스키 확인을 마치지 못했어요. 같은 기기에서 다시 시도해 주세요',
      challenge: '인증 시간이 지났어요. 다시 시작해 주세요',
      reauth: '보호 설정을 바꾸려면 다시 본인 확인이 필요해요',
      locked: '기억의 열쇠로 다시 열어 주세요',
      session: 'Google 로그인이 만료됐어요',
      last: '마지막 패스키는 지울 수 없어요. 먼저 다른 패스키를 등록해 주세요',
      conflict: '다른 기기에서 변경했거나 시간이 지났어요. 새로고침 후 다시 확인해 주세요',
      limit: '패스키는 8개까지 등록할 수 있어요',
      denied: '이 계정에서 사용할 수 없는 열쇠예요',
      offline: '서버에 연결하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요',
      damaged: '암호화된 기록을 확인할 수 없어요. 원본은 그대로 두었어요',
      rate: '요청이 많아요. 잠시 후 다시 시도해 주세요',
    }
    super(copy[issue] || '기억의 열쇠를 확인하지 못했어요. 다시 시도해 주세요')
  }
}

export async function memoryCall<T>(
  action: string,
  body: object = {},
  proof = current?.proof,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    const timeout = AbortSignal.timeout(30000)
    response = await fetch('/api/memory/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(proof ? { 'X-Adieu-Unlock': proof } : {}) },
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify(body),
      signal: signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal ?? timeout),
    })
  } catch (e) {
    if (signal?.aborted) throw e
    throw new MemoryError('offline')
  }
  if (response.status === 401 && typeof window !== 'undefined')
    window.dispatchEvent(new Event('adieu:session-ended'))
  if (response.status === 429) throw new MemoryError('rate')
  if (response.status >= 500 || !response.headers.get('Content-Type')?.includes('application/json'))
    throw new MemoryError('offline')
  let data
  try {
    data = await response.json()
  } catch {
    throw new MemoryError('offline')
  }
  if (
    response.status === 403 &&
    data.error === 'locked' &&
    current &&
    current.proof === proof &&
    (action === 'read' || action === 'write') &&
    typeof window !== 'undefined'
  )
    window.dispatchEvent(new Event('adieu:session-ended'))
  if (!response.ok) throw new MemoryError(typeof data.error === 'string' ? data.error : 'denied')
  return data as T
}
