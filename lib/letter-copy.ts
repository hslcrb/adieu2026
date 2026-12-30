import type { AccountState } from './account'
import { keySession } from './memory-session'
import type { InboxLetter } from './vault'

export type CopyAccount = Pick<AccountState, 'mode' | 'vault'>
export type CopyAction = 'save' | 'remove'

const locked = '아듀에서 같은 Google 계정으로 로그인하고 보관함을 다시 열어 주세요.'
const unavailable = '통합 편지함에서 결과를 확인한 뒤 다시 시도해 주세요.'

// Only the opened, delivered letter goes through this user-initiated path.
// Never pass a whole inbox object (attachments, retry data or future fields).
export async function changeLetterCopy(item: InboxLetter, account: CopyAccount, action: CopyAction) {
  if (item.unreadable || !/^[\w-]{22}$/.test(item.id) || !item.body?.trim())
    throw new Error('읽을 수 있는 편지를 선택해 주세요.')
  if (!account.vault || !/^[\w-]{43}$/.test(account.vault)) throw new Error(locked)
  const headers = new Headers({ 'X-Adieu-Vault': account.vault })
  if (account.mode === 'sealed') {
    const active = keySession()
    if (!active || active.vault !== account.vault) throw new Error(locked)
    headers.set('X-Adieu-Unlock', active.proof)
  } else if (account.mode !== 'legacy' || keySession()) throw new Error(locked)

  const save = action === 'save'
  if (save) headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch('/api/mesh/letters/' + item.id, {
      method: save ? 'PUT' : 'DELETE',
      headers,
      body: save ? JSON.stringify({ from: item.from, body: item.body }) : undefined,
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'strict-origin',
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    throw new Error(unavailable)
  }
  if (response.status === 401 || response.status === 403) throw new Error(locked)
  if (response.status === 409) throw new Error('통합 편지함이 가득 찼어요. 필요 없는 사본을 지운 뒤 다시 시도해 주세요.')
  if (response.status === 429) throw new Error('요청이 많아요. 잠시 후에 다시 시도해 주세요.')
  if (response.status === 413) throw new Error('이 편지는 통합 편지함에 넣기에는 너무 길어요.')
  if (response.status !== 200 || !response.headers.get('Content-Type')?.includes('application/json'))
    throw new Error(unavailable)
  const result = await response.json().catch(() => null)
  if (result?.ok !== true) throw new Error(unavailable)
}
