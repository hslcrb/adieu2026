import { openRecord, sealRecord } from './envelopes'
import { MemoryError, keySession } from './memory-session'
import {
  sanitizeImageFile,
  validateSafeImageDataUrl,
  type SafeOutputMime,
} from './image-security'
import { avatarCredentials } from './vault'

export type AvatarState = {
  dataUrl: string
  version: number
  generation: number
  mime: SafeOutputMime
  bytes: number
  updatedAt: number
}

type AvatarApiReply = {
  box: string | null
  version: number
  generation: number
}

type AvatarEnvelopePayload = {
  v: 1
  dataUrl: string
  mime: SafeOutputMime
  bytes: number
  updatedAt: number
  pad: string
}

const utf8 = new TextEncoder()
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export const maxAvatarDataUrlChars = 145_000
export const avatarPaddingBucketBytes = 4096
const maxAvatarInputBytes = 12 * 1024 * 1024
const avatarSides = [384, 320, 256, 192] as const

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function decodeBase64UrlCanonical(input: string): Uint8Array<ArrayBuffer> {
  if (typeof input !== 'string' || input.length < 39 || /[^A-Za-z0-9_-]/.test(input)) {
    throw new Error('열쇠가 맞지 않거나 프로필 사진 자료가 손상되었어요')
  }
  // Reject non-canonical aliases with non-zero unused trailing bits.
  const rest = input.length % 4
  const last = alphabet.indexOf(input[input.length - 1])
  if (rest === 1 || (rest === 2 && (last & 15) !== 0) || (rest === 3 && (last & 3) !== 0)) {
    throw new Error('열쇠가 맞지 않거나 프로필 사진 자료가 손상되었어요')
  }
  const text = atob(input.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

// Pad serialized avatar plaintext up to a 4KB bucket boundary so ciphertext length
// never fingerprints an exact image file size on the wire or in Durable Object SQLite.
export function buildPaddedAvatarPayload(
  dataUrl: string,
  mime: SafeOutputMime,
  bytes: number,
  updatedAt = Date.now(),
): AvatarEnvelopePayload {
  const base: AvatarEnvelopePayload = { v: 1, dataUrl, mime, bytes, updatedAt, pad: '' }
  const rawLength = utf8.encode(JSON.stringify(base)).length
  const remainder = rawLength % avatarPaddingBucketBytes
  const padChars = remainder === 0 ? 0 : avatarPaddingBucketBytes - remainder
  return { ...base, pad: '0'.repeat(padChars) }
}

async function sealLegacyAvatar(
  payload: AvatarEnvelopePayload,
  key: Uint8Array<ArrayBuffer>,
  id: string,
  version: number,
): Promise<string> {
  const plain = utf8.encode(JSON.stringify(payload))
  try {
    const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: utf8.encode(`adieu:v1/avatar/${id}/${version}`),
      },
      aes,
      plain,
    )
    const out = new Uint8Array(iv.length + encrypted.byteLength)
    out.set(iv)
    out.set(new Uint8Array(encrypted), iv.length)
    return encodeBase64Url(out)
  } finally {
    plain.fill(0)
  }
}

async function openLegacyAvatar(
  box: string,
  key: Uint8Array<ArrayBuffer>,
  id: string,
  version: number,
): Promise<AvatarEnvelopePayload> {
  const raw = decodeBase64UrlCanonical(box)
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: raw.subarray(0, 12),
        additionalData: utf8.encode(`adieu:v1/avatar/${id}/${version}`),
      },
      aes,
      raw.subarray(12),
    ),
  )
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain)) as AvatarEnvelopePayload
  } finally {
    plain.fill(0)
  }
}

async function avatarFetch<T>(
  method: 'GET' | 'PUT' | 'DELETE',
  creds: Awaited<ReturnType<typeof avatarCredentials>>,
  body?: object,
): Promise<T> {
  const headers = new Headers()
  if (creds.mode === 'sealed') headers.set('X-Adieu-Unlock', creds.session.proof)
  else headers.set('Authorization', 'Bearer ' + creds.token)
  if (body) headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await fetch('/api/avatar', {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      referrerPolicy: 'strict-origin',
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error('서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요')
  }
  if (response.status === 401) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('adieu:session-ended'))
    throw new Error('다시 로그인해 주세요')
  }
  if (response.status === 403) {
    if (creds.mode === 'sealed') throw new MemoryError('locked')
    throw new Error('프로필 사진을 처리할 권한이 없어요')
  }
  if (response.status === 409) throw new Error('CONFLICT')
  if (response.status === 413) throw new Error('프로필 사진이 너무 커요. 더 작은 사진을 골라 주세요')
  if (response.status === 429) throw new Error('요청이 많아요. 잠시 후 다시 시도해 주세요')
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('프로필 사진을 처리하지 못했어요. 잠시 후 다시 시도해 주세요')
  }
  return (await response.json()) as T
}

export async function prepareAvatarFile(
  file: File,
): Promise<{ dataUrl: string; mime: SafeOutputMime; bytes: number }> {
  return sanitizeImageFile(file, {
    maxInputBytes: maxAvatarInputBytes,
    maxOutputChars: maxAvatarDataUrlChars,
    sides: avatarSides,
    square: true,
    webpQuality: 0.82,
    jpegQuality: 0.8,
    sizeErrorMessage: '프로필 사진이 너무 커요. 더 작은 사진으로 바꿔 주세요',
  })
}

export async function readAvatar(): Promise<AvatarState | null> {
  const creds = await avatarCredentials()
  const reply = await avatarFetch<AvatarApiReply>('GET', creds)
  if (!reply.box || reply.version < 1) return null

  let payload: AvatarEnvelopePayload
  try {
    if (creds.mode === 'sealed') {
      if (reply.generation !== creds.session.generation) return null
      payload = await openRecord<AvatarEnvelopePayload>(creds.session.master, reply.box, {
        vault: creds.session.vault,
        generation: creds.session.generation,
        record: 'avatar',
        version: reply.version,
      })
    } else {
      if (reply.generation !== 0) return null
      payload = await openLegacyAvatar(reply.box, creds.key, creds.id, reply.version)
    }
  } catch {
    return null
  }
  if (payload?.v !== 1 || typeof payload.dataUrl !== 'string') return null
  const verified = validateSafeImageDataUrl(payload.dataUrl, maxAvatarDataUrlChars)
  return {
    dataUrl: payload.dataUrl,
    version: reply.version,
    generation: reply.generation,
    mime: verified.mime,
    bytes: verified.bytes,
    updatedAt: Number.isSafeInteger(payload.updatedAt) ? payload.updatedAt : 0,
  }
}

export async function saveAvatarDataUrl(
  dataUrl: string,
  expectedVersion?: number,
): Promise<AvatarState> {
  const verified = validateSafeImageDataUrl(dataUrl, maxAvatarDataUrlChars)
  const updatedAt = Date.now()
  const payload = buildPaddedAvatarPayload(dataUrl, verified.mime, verified.bytes, updatedAt)

  let version = expectedVersion
  for (let attempt = 0; attempt < 2; attempt++) {
    const creds = await avatarCredentials()
    if (version === undefined) {
      const current = await avatarFetch<AvatarApiReply>('GET', creds)
      version = current.version
    }
    const nextVersion = version + 1
    const generation = creds.mode === 'sealed' ? creds.session.generation : 0
    const box =
      creds.mode === 'sealed'
        ? await sealRecord(creds.session.master, payload, {
            vault: creds.session.vault,
            generation,
            record: 'avatar',
            version: nextVersion,
          })
        : await sealLegacyAvatar(payload, creds.key, creds.id, nextVersion)

    if (creds.mode === 'sealed' && keySession() !== creds.session) {
      throw new MemoryError('locked')
    }
    try {
      const saved = await avatarFetch<{ version: number; generation: number }>('PUT', creds, {
        box,
        version,
        generation,
      })
      return {
        dataUrl,
        version: saved.version,
        generation: saved.generation,
        mime: verified.mime,
        bytes: verified.bytes,
        updatedAt,
      }
    } catch (error) {
      if ((error as Error).message === 'CONFLICT' && attempt === 0) {
        version = undefined
        continue
      }
      if ((error as Error).message === 'CONFLICT') {
        throw new Error('다른 기기에서 프로필 사진을 방금 바꿨어요. 다시 시도해 주세요')
      }
      throw error
    }
  }
  throw new Error('프로필 사진을 저장하지 못했어요')
}

export async function uploadAvatar(file: File, currentVersion?: number): Promise<AvatarState> {
  const prepared = await prepareAvatarFile(file)
  return saveAvatarDataUrl(prepared.dataUrl, currentVersion)
}

export async function removeAvatar(): Promise<void> {
  const creds = await avatarCredentials()
  await avatarFetch<{ ok: true }>('DELETE', creds)
}
