// This entry is built only for the isolated diagnostics origin. It never
// uploads an assertion, registration, derived value or credential identifier.
import {
  assertPasskey,
  registerPasskey,
  passkeyAvailable,
  encodePasskeyValue,
  PasskeyError,
} from '../lib/webauthn'

const text = new TextEncoder()
const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
const random = () => encodePasskeyValue(crypto.getRandomValues(new Uint8Array(32)))
const rpID = location.hostname
const local = ['127.0.0.1', 'localhost'].includes(rpID)
const supported =
  (local || /^adieu2026-key-check\.[a-z0-9-]+\.workers\.dev$/.test(rpID)) && passkeyAvailable()
const buttons = Array.from(document.querySelectorAll('button'))
const status = document.querySelector<HTMLElement>('#status')!
const output = document.querySelector<HTMLElement>('output')!
let generation = 0
let pending: { id: string; salt: string; fingerprint?: string } | undefined
let busy = false

function render(message: string) {
  status.textContent = message
  buttons.forEach((button, i) => {
    button.disabled = busy || !supported
    button.hidden = i < 2 ? !!pending : !pending
  })
}
function clear(message: string) {
  generation++
  busy = false
  pending = undefined
  output.textContent = ''
  render(message)
}
async function compare(secret: Uint8Array, id: string) {
  const buf = new Uint8Array([...text.encode('adieu/test-only/proof/' + id + '/'), ...secret])
  try {
    return Array.from((await hash(buf)).subarray(0, 8), (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  } finally {
    buf.fill(0)
    secret.fill(0)
  }
}
async function run(idx: number) {
  if (busy || !supported) return
  if (idx === 3) {
    clear('다시 시작할 수 있어요')
    return
  }
  busy = true
  const epoch = ++generation
  output.textContent = ''
  render('기기에서 본인 확인을 마쳐 주세요')
  try {
    // The salt is fixed and isolated to this test so the user can independently
    // compare two browsers without exchanging files or using a service.
    const salt = encodePasskeyValue(await hash(text.encode('adieu2026/key-check/v1')))
    const options = { rpID, challenge: random(), salt }
    if (idx === 0) {
      const created = await registerPasskey({ ...options, userID: random() })
      const id = created.response.id
      const fingerprint = created.prf ? await compare(created.prf, id) : undefined
      if (epoch !== generation) return
      pending = { id, salt, fingerprint }
      render('시험용 패스키를 만들었어요. 같은 열쇠로 한 번 더 확인하세요')
    } else if (idx === 1) {
      // Select a discoverable credential only on the dedicated test hostname.
      const picked = await navigator.credentials.get({
        publicKey: {
          rpId: rpID,
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          userVerification: 'required',
          timeout: 90000,
        },
      })
      if (epoch !== generation) return
      if (!(picked instanceof PublicKeyCredential)) throw new PasskeyError('cancelled')
      pending = { id: picked.id, salt }
      render('선택한 열쇠로 확인하세요. 같은 기기에서 두 번 대조해요')
    } else if (pending) {
      const { id, fingerprint } = pending
      const proof = await assertPasskey({ ...options, credentialID: id })
      const value = await compare(proof.prf, id)
      if (epoch !== generation) return
      if (!fingerprint) {
        pending = { id, salt, fingerprint: value }
        render('첫 확인을 마쳤어요. 같은 열쇠로 마지막 한 번 더 확인하세요')
      } else if (fingerprint !== value) clear('결과가 달라요. 이 환경에서는 기록을 맡기지 마세요')
      else {
        pending = undefined
        output.textContent = value.match(/.{4}/g)!.join(' ')
        render('두 번 모두 같아요. 다른 기기에서도 위 네 묶음이 모두 같은지 직접 비교하세요')
      }
    }
  } catch (error) {
    if (epoch !== generation) return
    const unsupported = error instanceof PasskeyError && error.code === 'unsupported'
    clear(
      unsupported
        ? '이 환경에서 PRF 결과를 받지 못했어요. 다른 브라우저나 패스키 관리자를 확인하세요'
        : '확인을 마치지 못했어요. 열쇠가 이미 있다면 두 번째 버튼으로 다시 시도하세요',
    )
  } finally {
    if (epoch === generation) {
      busy = false
      render(status.textContent || '')
    }
  }
}
buttons.forEach((b, i) => b.addEventListener('click', () => void run(i)))
const start = supported
  ? '처음이라면 시험용 열쇠 하나를 만드세요'
  : '이 브라우저에서 패스키를 사용할 수 없어요'
clear(start)
window.addEventListener('pagehide', () => clear(start))
