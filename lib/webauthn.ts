type Bytes = Uint8Array<ArrayBuffer>

type Proof<T> = {
  id: string
  rawId: string
  type: 'public-key'
  response: T & { clientDataJSON: string }
}

export type RegistrationProof = Proof<{ attestationObject: string }>
export type AssertionProof = Proof<{
  authenticatorData: string
  signature: string
  userHandle?: string
}>

type RequestOptions = {
  rpID: string
  challenge: string
  salt: string
  signal?: AbortSignal
}
export type RegisterOptions = RequestOptions & { userID: string; excludeIDs?: string[] }
export type AssertOptions = RequestOptions & { credentialID: string }

const messages = {
  unsupported:
    '이 브라우저나 패스키는 기억의 열쇠를 지원하지 않아요. 다른 기기나 패스키로 시도해 주세요',
  cancelled: '패스키 확인이 취소됐거나 시간이 지났어요. 다시 시도해 주세요',
  duplicate: '이미 등록한 패스키예요. 다른 패스키를 선택해 주세요',
  invalid: '패스키 요청을 확인할 수 없어요. 아듀를 다시 열어 주세요',
  verification: '기기 잠금 해제로 본인 확인을 마쳐야 해요. 다시 시도해 주세요',
} as const

export class PasskeyError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code])
    this.name = 'PasskeyError'
  }
}

// These pure wire helpers also run in the Worker. No server package in this file.
export function encodePasskeyValue(value: Uint8Array) {
  let binary = ''
  for (let i = 0; i < value.length; i += 8192) {
    binary += String.fromCharCode(...value.subarray(i, i + 8192))
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function decodePasskeyValue(value: unknown, max: number, min = 1): Bytes {
  if (
    typeof value !== 'string' ||
    value.length > Math.ceil((max * 4) / 3) ||
    value.length % 4 === 1 ||
    !/^[a-zA-Z0-9_-]+$/.test(value)
  ) {
    throw new PasskeyError('invalid')
  }
  const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  // Reject alternate encodings of the same ID, including non-zero padding bits.
  if (bytes.length < min || bytes.length > max || encodePasskeyValue(bytes) !== value) {
    throw new PasskeyError('invalid')
  }
  return bytes
}

export function validPasskeyOrigin(origin: string, rpID: string) {
  try {
    const url = new URL(origin)
    return (
      url.origin === origin &&
      !!rpID &&
      url.hostname === rpID &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && (rpID === 'localhost' || rpID === '127.0.0.1')))
    )
  } catch {
    return false
  }
}

// A positive result only means a ceremony can be attempted, never that PRF works.
export function passkeyAvailable() {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext === true &&
    window.top === window &&
    typeof PublicKeyCredential === 'function' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof navigator.credentials.get === 'function'
  )
}

function check(signal?: AbortSignal) {
  if (signal?.aborted) throw new PasskeyError('cancelled')
}

function request({ rpID, challenge, salt, signal }: RequestOptions) {
  check(signal)
  if (!passkeyAvailable()) throw new PasskeyError('unsupported')
  if (!validPasskeyOrigin(window.location.origin, rpID) || challenge === salt) {
    throw new PasskeyError('invalid')
  }
  const extensions: AuthenticationExtensionsClientInputs & { prf: { eval: { first: Bytes } } } = {
    prf: { eval: { first: decodePasskeyValue(salt, 32, 32) } },
  }
  return { challenge: decodePasskeyValue(challenge, 32, 32), timeout: 90_000, extensions }
}

async function invoke(signal: AbortSignal | undefined, prompt: () => Promise<Credential | null>) {
  try {
    const credential = await prompt()
    check(signal)
    if (!credential) throw new PasskeyError('cancelled')
    if (
      !(credential instanceof PublicKeyCredential) ||
      credential.type !== 'public-key' ||
      !credential.rawId.byteLength ||
      credential.rawId.byteLength > 1023 ||
      credential.id !== encodePasskeyValue(new Uint8Array(credential.rawId))
    ) {
      throw new PasskeyError('invalid')
    }
    return credential
  } catch (error) {
    check(signal)
    if (error instanceof PasskeyError) throw error
    // Keep DOMException payloads, potentially including inputs, out of UI and logs.
    const name = error instanceof Error ? error.name : ''
    if (['AbortError', 'NotAllowedError', 'TimeoutError'].includes(name))
      throw new PasskeyError('cancelled')
    if (name === 'InvalidStateError') throw new PasskeyError('duplicate')
    if (name === 'NotSupportedError' || name === 'TypeError') throw new PasskeyError('unsupported')
    if (name === 'SecurityError' || name === 'DataError') throw new PasskeyError('invalid')
    throw new PasskeyError('verification')
  }
}

function checkFlags(data: ArrayBuffer) {
  // rpIdHash occupies the first 32 bytes. Presence and verification are mandatory.
  if (data.byteLength < 37 || (new Uint8Array(data)[32] & 0x05) !== 0x05) {
    throw new PasskeyError('verification')
  }
}

function readPRF(credential: PublicKeyCredential) {
  if (typeof credential.getClientExtensionResults !== 'function') throw new PasskeyError('unsupported')
  const output = credential.getClientExtensionResults() as {
    prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } }
  }
  if (output.prf?.enabled === false) throw new PasskeyError('unsupported')
  const first = output.prf?.results?.first
  if (first === undefined) return null
  if (!(first instanceof ArrayBuffer) || first.byteLength !== 32) throw new PasskeyError('unsupported')
  return new Uint8Array(first)
}

// Deliberately omit the credential object, extension results, and toJSON().
// The caller posts only .response, then zeroes .prf after importing the key.
function result<T, P extends Bytes | null>(response: T, prf: P) {
  return Object.defineProperty({ response }, 'prf', { value: prf, enumerable: false }) as {
    response: T
    readonly prf: P
  }
}

export async function registerPasskey(options: RegisterOptions) {
  const { signal, userID, rpID, excludeIDs = [] } = options
  const publicKey: PublicKeyCredentialCreationOptions = {
    ...request(options),
    rp: { id: rpID, name: 'Adieu 2026' },
    user: {
      id: decodePasskeyValue(userID, 64),
      name: 'Adieu 2026 · ' + userID.slice(0, 6),
      displayName: '기억의 열쇠',
    },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },
      { type: 'public-key', alg: -257 },
    ],
    authenticatorSelection: {
      userVerification: 'required',
      residentKey: 'required',
      requireResidentKey: true,
    },
    excludeCredentials: excludeIDs.map((id) => ({
      type: 'public-key',
      id: decodePasskeyValue(id, 1023),
    })),
    attestation: 'none',
  }
  const credential = await invoke(signal, () => navigator.credentials.create({ publicKey, signal }))
  check(signal)
  const { response, id } = credential
  if (!(response instanceof AuthenticatorAttestationResponse) || excludeIDs.includes(id)) {
    throw new PasskeyError('invalid')
  }
  if (typeof response.getAuthenticatorData === 'function') checkFlags(response.getAuthenticatorData())
  const proof: RegistrationProof = {
    id,
    rawId: id,
    type: 'public-key',
    response: {
      clientDataJSON: encodePasskeyValue(new Uint8Array(response.clientDataJSON)),
      attestationObject: encodePasskeyValue(new Uint8Array(response.attestationObject)),
    },
  }
  // A supported authenticator may return only prf.enabled on create(). Never
  // activate this credential until a fresh assertion actually returns PRF bytes.
  return result(proof, readPRF(credential))
}

export async function assertPasskey(options: AssertOptions) {
  const { rpID, credentialID, signal } = options
  const publicKey: PublicKeyCredentialRequestOptions = {
    ...request(options),
    rpId: rpID,
    userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: decodePasskeyValue(credentialID, 1023) }],
  }
  const credential = await invoke(signal, () => navigator.credentials.get({ publicKey, signal }))
  check(signal)
  const { response, id } = credential
  if (!(response instanceof AuthenticatorAssertionResponse) || id !== credentialID) {
    throw new PasskeyError('invalid')
  }
  checkFlags(response.authenticatorData)
  const proof: AssertionProof = {
    id,
    rawId: id,
    type: 'public-key',
    response: {
      clientDataJSON: encodePasskeyValue(new Uint8Array(response.clientDataJSON)),
      authenticatorData: encodePasskeyValue(new Uint8Array(response.authenticatorData)),
      signature: encodePasskeyValue(new Uint8Array(response.signature)),
      ...(response.userHandle === null
        ? {}
        : { userHandle: encodePasskeyValue(new Uint8Array(response.userHandle)) }),
    },
  }
  const secret = readPRF(credential)
  if (!secret) throw new PasskeyError('unsupported')
  return result(proof, secret)
}
