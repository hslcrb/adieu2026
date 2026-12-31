import { keySession } from './memory-session'
import type { RollingRoomRef } from './diary'
import { validRollingInk, type RollingInk } from './rolling-ink'

export type RollingPaperTheme = 'cream' | 'midnight' | 'pine' | 'rosewood'

export type RollingRoomMeta = {
  title: string
  prompt: string
  host: string
  theme: RollingPaperTheme
  createdAt: number
}

export const rollingFonts = { gaegu: '개구', gowun: '고운바탕', sans: '고딕' } as const
export type RollingFont = keyof typeof rollingFonts

export type RollingNotePayload = {
  font?: RollingFont
  author: string
  body: string
  paper: number
  tilt: number
  x: number
  y: number
  sticker?: string
  replyTo?: string
  ink?: RollingInk
}

export type RollingNote = RollingNotePayload & {
  id: string
  createdAt: number
  unreadable?: boolean
}

export type RollingRoomState = {
  id: string
  key: string
  meta: RollingRoomMeta
  notes: RollingNote[]
  serverTime: number
}

type Bytes = Uint8Array<ArrayBuffer>
const utf8 = new TextEncoder()
const secretFormat = /^[\w-]{43}$/

function random(length: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(length))
}

function encode(bytes: Bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

function decode(input: string): Bytes {
  const text = atob(input.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

function checkKey(key: string) {
  if (!secretFormat.test(key) || encode(decode(key)) !== key) {
    throw new Error('롤링페이퍼 주소나 열쇠가 올바르지 않아요')
  }
}

async function derive(secret: Bytes, label: string): Promise<Bytes> {
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: utf8.encode('adieu:v1'),
        info: utf8.encode(label),
      },
      material,
      256,
    ),
  )
}

async function seal(data: unknown, key: Bytes, context: string) {
  const plain = utf8.encode(JSON.stringify(data))
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  const iv = random(12)
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: utf8.encode('adieu:v1/' + context) },
      aes,
      plain,
    ),
  )
  const out = new Uint8Array(iv.length + cipher.length)
  out.set(iv)
  out.set(cipher, iv.length)
  return encode(out)
}

async function open<T>(box: string, key: Bytes, context: string): Promise<T> {
  const bytes = decode(box)
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt'])
  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: bytes.subarray(0, 12),
      additionalData: utf8.encode('adieu:v1/' + context),
    },
    aes,
    bytes.subarray(12),
  )
  return JSON.parse(new TextDecoder().decode(plain)) as T
}

async function rollingOwner(secret: string, roomKey: string) {
  const token = encode(await derive(decode(secret), 'owner/rolling/' + roomKey))
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode('adieu:v1/rolling/' + token))
  return { token, id: encode(new Uint8Array(digest)) }
}

function validMeta(m: unknown): m is RollingRoomMeta {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return false
  const o = m as Record<string, unknown>
  return (
    typeof o.title === 'string' &&
    o.title.length >= 1 &&
    o.title.length <= 60 &&
    typeof o.prompt === 'string' &&
    o.prompt.length <= 160 &&
    typeof o.host === 'string' &&
    o.host.length <= 40 &&
    (o.theme === 'cream' || o.theme === 'midnight' || o.theme === 'pine' || o.theme === 'rosewood') &&
    typeof o.createdAt === 'number'
  )
}

function validNote(n: unknown): n is RollingNotePayload {
  if (!n || typeof n !== 'object' || Array.isArray(n)) return false
  const o = n as Record<string, unknown>
  return (
    typeof o.author === 'string' &&
    o.author.trim().length >= 1 &&
    o.author.length <= 32 &&
    typeof o.body === 'string' &&
    o.body.trim().length >= 1 &&
    o.body.length <= 800 &&
    typeof o.paper === 'number' &&
    Number.isInteger(o.paper) &&
    o.paper >= 0 &&
    o.paper <= 7 &&
    typeof o.tilt === 'number' &&
    Number.isFinite(o.tilt) &&
    Math.abs(o.tilt) <= 18 &&
    typeof o.x === 'number' &&
    Number.isFinite(o.x) &&
    o.x >= 0 &&
    o.x <= 100 &&
    typeof o.y === 'number' &&
    Number.isFinite(o.y) &&
    o.y >= 0 &&
    o.y <= 100 &&
    (o.sticker === undefined || (typeof o.sticker === 'string' && o.sticker.length <= 24)) &&
    (o.replyTo === undefined || (typeof o.replyTo === 'string' && o.replyTo.length <= 32)) &&
    (o.font === undefined || (typeof o.font === 'string' && Object.hasOwn(rollingFonts, o.font))) &&
    (o.ink === undefined || validRollingInk(o.ink))
  )
}

export function rollingUrl(id: string, key: string) {
  return location.origin + '/roll/' + id + '#' + key
}

export async function createRollingRoom(input: {
  title: string
  prompt: string
  host: string
  theme: RollingPaperTheme
}): Promise<RollingRoomRef> {
  const active = keySession()
  if (!active) throw new Error('기억의 열쇠를 먼저 열어 주세요')
  const key = encode(random(32))
  const { id, token } = await rollingOwner(active.owner, key)
  const meta: RollingRoomMeta = {
    title: input.title.trim().slice(0, 60) || '우리들의 2026 롤링페이퍼',
    prompt: input.prompt.trim().slice(0, 160) || '올해 서로에게 남기고 싶은 한마디를 적어 주세요',
    host: input.host.trim().slice(0, 40) || '아듀 우체국',
    theme: input.theme,
    createdAt: Date.now(),
  }
  const box = await seal(meta, decode(key), 'rolling/' + id + '/meta/1')
  const headers = new Headers({
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json',
    'X-Adieu-Unlock': active.proof,
  })
  const res = await fetch('/api/rolling/' + id, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ version: 0, box }),
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'strict-origin',
  })
  if (!res.ok) throw new Error('롤링페이퍼 방을 만들지 못했어요')
  return { id, key, title: meta.title, createdAt: meta.createdAt }
}

export class ClosedRollingRoomError extends Error {
  constructor() {
    super('닫혔거나 존재하지 않는 롤링페이퍼예요')
  }
}

export async function readRollingRoom(id: string, key: string): Promise<RollingRoomState> {
  checkKey(id)
  checkKey(key)
  const res = await fetch('/api/rolling/' + id, {
    method: 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'strict-origin',
  })
  if (res.status === 404) throw new ClosedRollingRoomError()
  if (!res.ok) throw new Error('롤링페이퍼를 불러오지 못했어요')
  const raw = (await res.json()) as {
    meta: { version: number; box: string }
    notes: { id: string; createdAt: number; box: string }[]
    serverTime: number
  }
  const keyBytes = decode(key)
  const meta = await open<RollingRoomMeta>(raw.meta.box, keyBytes, 'rolling/' + id + '/meta/' + raw.meta.version)
  if (!validMeta(meta)) throw new Error('롤링페이퍼 정보를 읽을 수 없어요')
  const notes = await Promise.all(
    raw.notes.map(async (row): Promise<RollingNote> => {
      try {
        const note = await open<RollingNotePayload>(row.box, keyBytes, 'rolling/' + id + '/note/' + row.id)
        if (!validNote(note)) throw new Error('invalid')
        return { ...note, id: row.id, createdAt: row.createdAt }
      } catch {
        return {
          id: row.id,
          createdAt: row.createdAt,
          author: '알 수 없음',
          body: '읽을 수 없는 쪽지예요',
          paper: 0,
          tilt: 0,
          x: 50,
          y: 50,
          unreadable: true,
        }
      }
    }),
  )
  return { id, key, meta, notes, serverTime: raw.serverTime }
}

export async function postRollingNote(id: string, key: string, payload: RollingNotePayload): Promise<string> {
  checkKey(id)
  checkKey(key)
  if (!validNote(payload)) throw new Error('이름(32자)과 메시지(1~800자)를 확인해 주세요')
  const noteId = encode(random(16))
  const box = await seal(payload, decode(key), 'rolling/' + id + '/note/' + noteId)
  const res = await fetch('/api/rolling/' + id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: noteId, box }),
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'strict-origin',
  })
  if (res.status === 429) throw new Error('잠시 후 다시 남겨 주세요 (방 한도 또는 속도 제한)')
  if (res.status === 404) throw new Error('이미 닫힌 롤링페이퍼예요')
  if (!res.ok) throw new Error('쪽지를 남기지 못했어요')
  return noteId
}

export async function revokeRollingRoom(id: string, key: string): Promise<void> {
  checkKey(id)
  checkKey(key)
  const active = keySession()
  if (!active) throw new Error('기억의 열쇠를 먼저 열어 주세요')
  const { id: derivedId, token } = await rollingOwner(active.owner, key)
  if (derivedId !== id) throw new Error('내가 만든 롤링페이퍼만 닫을 수 있어요')
  const res = await fetch('/api/rolling/' + id, {
    method: 'DELETE',
    headers: {
      Authorization: 'Bearer ' + token,
      'X-Adieu-Unlock': active.proof,
    },
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'strict-origin',
  })
  if (!res.ok) throw new Error('롤링페이퍼를 닫지 못했어요')
}
