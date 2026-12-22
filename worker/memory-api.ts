import type { DurableObjectNamespace } from '@cloudflare/workers-types'
import { activeSession, digest, random, requestProof, type Session } from './auth'
import { verifyRegistration, verifyAssertion } from './webauthn'
import type { VaultStorage } from './storage'
import type { SecurityCommand, Outcome } from './security-store'
import type { MemoryStage, Operation } from '../lib/memory-types'

type Namespace = DurableObjectNamespace<VaultStorage>
type Fields = SecurityCommand extends infer U
  ? U extends SecurityCommand
    ? Omit<U, 'hash' | 'vault' | 'access'>
    : never
  : never
type ChallengeItem = Extract<SecurityCommand, { op: 'verified' }>['item']
const token = (input: unknown): input is string =>
  typeof input === 'string' && /^[A-Za-z0-9_-]{43}$/.test(input)
const credential = (input: unknown): input is string =>
  typeof input === 'string' && /^[A-Za-z0-9_-]{2,1364}$/.test(input)
const number = (input: unknown): input is number =>
  Number.isSafeInteger(input) && Number(input) >= 0 && Number(input) < Number.MAX_SAFE_INTEGER
const box = (v: unknown, max = 126, min = 126): v is string =>
  typeof v === 'string' && v.length <= max && v.length >= min && !/[^\w-]/.test(v)
const nextHash = (value: string) => digest('adieu/v2/unlock/' + value)
const reasons = ['initialize', 'migrate', 'add', 'rotate']
import { hasForbiddenJsonKeys } from './avatar-api'
const send = (status: number, data: unknown) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Permitted-Cross-Domain-Policies': 'none',
    },
  })
const error = (status = 400, issue = 'invalid') => send(status, { error: issue })
const reply = ({ status, data, issue }: Outcome) => (issue ? error(status, issue) : send(status, data))
const plain = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)

async function parse(request: Request, max: number) {
  const contentType = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()
  if (!request.body || contentType !== 'application/json') return null
  const rawLength = request.headers.get('Content-Length')
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength.trim()) || Number(rawLength) > max) return null
  }
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let body = ''
  try {
    for (;;) {
      const r = await reader.read()
      if (r.done) break
      max -= r.value.byteLength
      if (max < 0) {
        void reader.cancel().catch(() => {})
        return null
      }
      body += decoder.decode(r.value, { stream: true })
    }
    body += decoder.decode()
  } catch {
    return null
  }
  try {
    const value: unknown = JSON.parse(body)
    return plain(value) && !hasForbiddenJsonKeys(value) ? value : null
  } catch {
    return null
  }
}

function stageData(body: Record<string, unknown>): MemoryStage | null {
  const { action, id, generation, docs, source } = body
  if (
    !reasons.includes(String(action)) ||
    typeof action !== 'string' ||
    !credential(id) ||
    !number(generation) ||
    !generation ||
    !box(body.box)
  )
    return null
  const s: MemoryStage = { id, generation, action: action as Operation, box: body.box }
  if (action === 'add') return docs || source ? null : s
  if (
    !plain(docs) ||
    !box(docs.diary, 1866830, 164) ||
    !box(docs.owner, 1024, 164) ||
    !box(docs.ring, 4096, 164) ||
    docs.version !== 1
  )
    return null
  s.docs = { diary: docs.diary, owner: docs.owner, ring: docs.ring, version: 1 }
  if (action === 'migrate') {
    if (!plain(source) || !number(source.diary) || !number(source.ring)) return null
    s.source = { diary: source.diary, ring: source.ring }
  }
  return s
}

// Retire the two legacy ciphertexts only after the verified switch is durable.
// The member's mode denies every legacy route even while RPC retries are pending.
async function cleanup(ns: Namespace, session: Session) {
  const { id, google, mailbox } = session
  const answers = await Promise.all([
    ns
      .getByName('google:' + google)
      .auth({ op: 'retire', member: id })
      .then((v) => v.ok),
    ns.getByName('vault:' + id).execute({ op: 'retire', mailbox: false }),
    ns.getByName('avatar:' + id).execute({ op: 'avatar-retire-legacy' }),
    ns.getByName('keyring:' + mailbox).execute({ op: 'retire', mailbox: true }),
  ])
  return answers.every((v) => v === true)
}

export async function memoryApi(request: Request, ns: Namespace) {
  const url = new URL(request.url)
  const action = url.pathname.slice('/api/memory/'.length)
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.origin !== 'https://adieu2026.rhee.life' && !loopback) return error(403, 'origin')
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return error(403, 'origin')
  const session = await activeSession(request, ns)
  if (!session) return error(401, 'session')
  const member = ns.getByName('member:' + session.id)
  const access = await requestProof(request)
  const call = async (command: Fields): Promise<Outcome> =>
    await member.security({ ...command, hash: session.hash, vault: session.id, access })
  const b = await parse(request, action === 'stage' || action === 'write' ? 1900000 : 65536)
  if (!b) return error()
  if (action === 'state') {
    if (session.cleaning) {
      try {
        if (await cleanup(ns, session)) return reply(await call({ op: 'cleaned' }))
      } catch {
        /* Retry on next visit. */
      }
    }
    return reply(await call({ op: 'state' }))
  }
  if (
    action === 'read' ||
    action === 'lock' ||
    action === 'discard' ||
    action === 'get-recovery' ||
    action === 'disable-recovery'
  )
    return reply(await call({ op: action }))
  if (action === 'challenge') {
    const purpose = b.action
    if (purpose !== 'register' && purpose !== 'probe' && purpose !== 'unlock' && purpose !== 'check')
      return error()
    if (purpose === 'register' && (typeof b.reason !== 'string' || !reasons.includes(b.reason)))
      return error()
    const r = await call({
      op: 'challenge',
      action: purpose,
      reason: b.reason as Operation,
      id: credential(b.id) ? b.id : undefined,
      salt: random(),
      challenge: random(),
      consent: b.confirm === true,
    })
    return r.status === 200 ? send(200, { ...(r.data as object), rpID: url.hostname }) : reply(r)
  }
  if (action === 'verify') {
    const r = await call({ op: 'take' })
    if (r.status !== 200) return reply(r)
    const item = r.data as ChallengeItem
    const ceremony = { challenge: item.challenge, origin: url.origin, rpID: url.hostname }
    try {
      const verified =
        item.action === 'register'
          ? await verifyRegistration(ceremony, b.response)
          : {
              ...item.credential!,
              counter: await verifyAssertion(
                { ...ceremony, userID: session.id, credential: item.credential! },
                b.response,
              ),
            }
      return reply(await call({ op: 'verified', item, credential: verified }))
    } catch {
      return error(403, 'verification')
    }
  }
  if (action === 'write') {
    if (!number(b.version) || !number(b.generation) || !box(b.box, 1866830, 164)) return error()
    return reply(await call({ op: 'write', version: b.version, generation: b.generation, box: b.box }))
  }
  if (action === 'stage') {
    const stage = stageData(b)
    if (!stage || !token(b.nextProof)) return error()
    const add = stage.action === 'add'
    if (!add && (!token(b.keyring) || !token(b.login))) return error()
    return reply(
      await call({
        op: 'stage',
        stage,
        batch: random(),
        proofHash: await nextHash(b.nextProof),
        mailbox: add ? '' : await digest('adieu:v1/keyring/' + b.keyring),
        login: add ? '' : await digest('adieu/login/' + b.login),
      }),
    )
  }
  if (action === 'review' || action === 'commit') {
    if (!token(b.batch)) return error()
    const checked = await call({ op: 'review', batch: b.batch })
    if (action === 'review' || checked.status !== 200) return reply(checked)
    if (!token(b.nextProof)) return error()
    const { source } = checked.data as MemoryStage
    const until = Date.now() + 30000
    // A racing write must either precede this version check or be rejected.
    // Interrupted freezes time out automatically without deleting any rows.
    if (source) {
      const [vault, mail] = await Promise.all([
        ns
          .getByName('vault:' + session.id)
          .execute({ op: 'freeze', version: source.diary, batch: b.batch, until }),
        ns
          .getByName('keyring:' + session.mailbox)
          .execute({ op: 'freeze', version: source.ring, batch: b.batch, until }),
      ])
      if (!vault || !mail) return error(409, 'conflict')
    }
    const result = await call({
      op: 'commit',
      batch: b.batch,
      proofHash: await nextHash(b.nextProof),
      guardUntil: until,
    })
    if (result.status !== 200) return reply(result)
    try {
      const next = await activeSession(request, ns)
      if (next?.cleaning && (await cleanup(ns, next))) return reply(await call({ op: 'cleaned' }))
    } catch {
      /* The committed index is authoritative. State requests retry retirement. */
    }
    return reply(result)
  }
  if (action === 'revoke' && credential(b.id)) return reply(await call({ op: 'revoke', id: b.id }))
  if (action === 'stage-recovery' && token(b.recoveryProof) && token(b.id) && token(b.salt) && box(b.box))
    return reply(
      await call({
        op: 'stage-recovery',
        slot: {
          id: b.id,
          salt: b.salt,
          box: b.box,
          created: Date.now(),
          verifier: await digest('adieu/v2/recovery/' + b.recoveryProof),
        },
      }),
    )
  if (action === 'activate-recovery' && token(b.id) && token(b.nextProof))
    return reply(await call({ op: 'activate-recovery', id: b.id, proofHash: await nextHash(b.nextProof) }))
  if (action === 'recovered' && token(b.recoveryProof) && token(b.nextProof))
    return reply(
      await call({
        op: 'recovered',
        proofHash: await nextHash(b.nextProof),
        verifier: await digest('adieu/v2/recovery/' + b.recoveryProof),
      }),
    )
  return error(404)
}
