import type { SqlStorage } from '@cloudflare/workers-types'
import type { Slot, Documents, MemoryStage, MemoryState, Operation } from '../lib/memory-types'
import type { CredentialRecord } from './webauthn'
import type { Member } from './auth'

export type KeyRecord = CredentialRecord & Slot
export type KeyIndex = {
  generation: number
  revision: number
  access: string
  keys: KeyRecord[]
  recovery?: Recovery
  cleaning?: boolean
}
type Challenge = {
  action: 'register' | 'unlock' | 'probe' | 'check'
  credential?: CredentialRecord
  reason?: Operation
  salt: string
  challenge: string
  expires: number
  revision: number
}
type Pending = {
  reason: Operation
  credential: CredentialRecord
  salt: string
  revision: number
  expires: number
  tested?: boolean
  confirmed?: boolean
}
type Stage = MemoryStage & {
  revision: number
  access: string
  mailbox: string
  login: string
  expires: number
  batch: string
}
type Recovery = Slot & { verifier: string }
type Flow = {
  challenge?: Challenge
  verifying?: string
  pending?: Pending
  recent?: number
  recovery?: Recovery
}
type Base = { hash: string; vault: string; access: string }
type Step =
  | { op: 'state' | 'read' | 'lock' | 'discard' | 'cleaned' | 'take' | 'get-recovery' | 'disable-recovery' }
  | {
      op: 'challenge'
      action: Challenge['action']
      reason?: Operation
      id?: string
      challenge: string
      salt: string
      consent: boolean
    }
  | { op: 'verified'; item: Challenge; credential: CredentialRecord }
  | { op: 'stage'; stage: MemoryStage; proofHash: string; mailbox: string; login: string; batch: string }
  | { op: 'review'; batch: string }
  | { op: 'commit'; batch: string; proofHash: string; guardUntil: number }
  | { op: 'write'; generation: number; version: number; box: string }
  | { op: 'revoke'; id: string }
  | { op: 'stage-recovery'; slot: Recovery }
  | { op: 'activate-recovery'; id: string; proofHash: string }
  | { op: 'recovered'; proofHash: string; verifier: string }

export type SecurityCommand = Base & Step
export type Outcome = { status: number; data?: unknown; issue?: string }
const fail = (status = 403, issue = 'denied'): Outcome => ({ status, issue })
const stale = () => fail(409, 'conflict')
const ok = (data: unknown = { ok: true }): Outcome => ({ status: 200, data })

export function setupSecurity(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS memory_items(name TEXT PRIMARY KEY, payload TEXT NOT NULL) STRICT')
}
export function pruneSecurity(sql: SqlStorage, active: string[]) {
  setupSecurity(sql)
  const valid = new Set(active.map((hash) => 'flow:' + hash))
  const names = sql
    .exec<{ name: string }>("SELECT name FROM memory_items WHERE name LIKE 'flow:%'")
    .toArray()
  for (const { name } of names)
    if (!valid.has(name)) sql.exec('DELETE FROM memory_items WHERE name=?', name)
  const stage = sql
    .exec<{ session: string; expires: number }>(
      "SELECT json_extract(payload,'$.session') AS session,json_extract(payload,'$.expires') AS expires FROM memory_items WHERE name='stage'",
    )
    .toArray()[0]
  if (stage && (!active.includes(stage.session) || stage.expires <= Date.now()))
    sql.exec("DELETE FROM memory_items WHERE name='stage'")
}
export function purgeSecurity(sql: SqlStorage) {
  setupSecurity(sql)
  sql.exec('DELETE FROM memory_items')
}

// Each command runs synchronously inside the member DO's transactionSync.
// WebAuthn signatures are verified between take and verified. Neither step
// is allowed to promote an outdated credential or resurrect a revoked session.
export function runSecurity(sql: SqlStorage, c: SecurityCommand): Outcome {
  setupSecurity(sql)
  const row = sql.exec<{ payload: string }>('SELECT payload FROM identity_record WHERE slot=1').toArray()[0]
  if (!row) return fail(401, 'session')
  const member: Member = JSON.parse(row.payload)
  const now = Date.now()
  const session = member.sessions?.find(
    (s) => s.hash === c.hash && s.expires > now && s.google === member.google,
  )
  if (!session || !member.google || member.removing) return fail(401, 'session')
  const save = () => sql.exec('UPDATE identity_record SET payload=? WHERE slot=1', JSON.stringify(member))
  const get = <T>(name: string): T | undefined => {
    const item = sql
      .exec<{ payload: string }>('SELECT payload FROM memory_items WHERE name=?', name)
      .toArray()[0]
    return item && JSON.parse(item.payload)
  }
  const put = (name: string, data: unknown) =>
    sql.exec(
      'INSERT INTO memory_items(name,payload) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET payload=excluded.payload',
      name,
      JSON.stringify(data),
    )
  const remove = (name: string) => sql.exec('DELETE FROM memory_items WHERE name=?', name)
  const index = member.memory
  const revision = index?.revision ?? 0
  const generation = index?.generation ?? 0
  const fresh = !!session.issued && now - session.issued >= 0 && now - session.issued < 600000
  const access = !!index && session.unlocked === generation && index.access === c.access
  const flowKey = 'flow:' + c.hash
  const flow = get<Flow>(flowKey) ?? {}
  const recent = !!flow.recent && now - flow.recent >= 0 && now - flow.recent < 300000
  const pending =
    flow.pending && flow.pending.expires > now && flow.pending.revision === revision
      ? flow.pending
      : undefined
  const saveFlow = () => put(flowKey, flow)
  const state = (): MemoryState => {
    const live = member.memory
    return {
      vault: c.vault,
      mode: live ? 'sealed' : member.setup ? 'setup' : 'legacy',
      revision: live?.revision ?? 0,
      generation: live?.generation ?? 0,
      fresh,
      cleaning: !!live?.cleaning,
      keys: (live?.keys ?? []).map(({ id, salt, created }) => ({ id, salt, created })),
      recovery: !!live?.recovery,
    }
  }
  const canChange = () => access && recent
  function clearFlows() {
    sql.exec("DELETE FROM memory_items WHERE name LIKE 'flow:%' OR name='stage'")
  }
  function changeIndex(revoke = false) {
    if (!index) throw new Error('Missing index')
    index.revision++
    if (revoke) member.sessions = [session!]
    clearFlows()
    save()
  }
  switch (c.op) {
    case 'state':
      pruneSecurity(
        sql,
        member.sessions.filter((s) => s.expires > now).map((s) => s.hash),
      )
      return ok(state())
    case 'cleaned':
      if (index?.cleaning) {
        delete index.cleaning
        save()
      }
      return ok(state())
    case 'lock':
    case 'discard': {
      if (c.op === 'lock') {
        delete session.unlocked
        save()
      }
      remove(flowKey)
      const staged = get<Stage & { session: string }>('stage')
      if (staged?.session === c.hash) remove('stage')
      return ok()
    }
    case 'read': {
      if (!access) return fail(403, 'locked')
      const docs = get<Documents>('records')
      if (!docs) return fail(409, 'damaged')
      return ok({ docs, generation, mailbox: member.mailbox })
    }
    case 'write': {
      if (!access) return fail(403, 'locked')
      const docs = get<Documents>('records')
      if (!docs || generation !== c.generation) return stale()
      if (docs.version === c.version + 1 && docs.diary === c.box) return ok({ version: docs.version })
      if (docs.version !== c.version) return stale()
      docs.diary = c.box
      docs.version++
      put('records', docs)
      index!.revision++
      save()
      return ok({ version: docs.version })
    }
    case 'challenge': {
      const item: Challenge = {
        action: c.action,
        challenge: c.challenge,
        salt: c.salt,
        revision,
        expires: now + 120000,
      }
      if (c.action === 'register') {
        if (!c.consent || !c.reason) return fail()
        if (index) {
          if (!canChange()) return fail(403, 'reauth')
          if (c.reason !== 'add' && c.reason !== 'rotate') return fail()
          if (c.reason === 'add' && index.keys.length >= 8) return fail(409, 'limit')
        } else {
          if (!fresh) return fail(403, 'reauth')
          if (c.reason !== (member.setup ? 'initialize' : 'migrate')) return fail()
        }
        item.reason = c.reason
        delete flow.pending
      } else if (c.action === 'unlock') {
        const key = index?.keys.find((k) => k.id === c.id)
        if (!key) return fail()
        item.credential = { id: key.id, publicKey: key.publicKey, counter: key.counter }
        item.salt = key.salt
      } else {
        if (!pending || pending.credential.id !== c.id) return stale()
        if (c.action === 'check' && !pending.tested) return stale()
        item.credential = pending.credential
        item.salt = pending.salt
      }
      delete flow.verifying
      flow.challenge = item
      saveFlow()
      return ok({
        challenge: item.challenge,
        userID: c.vault,
        credentialID: item.credential?.id ?? '',
        salt: item.salt,
        excludeIDs: index?.keys.map((k) => k.id) ?? [],
      })
    }
    case 'take': {
      const item = flow.challenge
      if (!item) return fail(403, 'challenge')
      flow.verifying = item.challenge
      delete flow.challenge
      saveFlow()
      return item.expires > now && item.revision === revision ? ok(item) : fail(403, 'challenge')
    }
    case 'verified': {
      const { item, credential: key } = c
      if (item.revision !== revision || item.expires <= now || flow.verifying !== item.challenge)
        return stale()
      delete flow.verifying
      if (item.action === 'register') {
        if (!item.reason || index?.keys.some((k) => k.id === key.id)) return fail()
        flow.pending = {
          reason: item.reason,
          credential: key,
          salt: item.salt,
          revision,
          expires: now + 480000,
        }
        saveFlow()
        return ok({ id: key.id })
      }
      if (item.credential?.id !== key.id) return fail()
      if (item.action === 'unlock') {
        const stored = index?.keys.find((k) => k.id === key.id)
        if (!stored || stored.publicKey !== key.publicKey || stored.counter !== item.credential.counter)
          return stale()
        session.unlocked = generation
        stored.counter = key.counter
        save()
        flow.recent = now
        saveFlow()
        return ok({ id: stored.id, box: stored.box, salt: stored.salt, generation })
      }
      if (
        !pending ||
        pending.credential.id !== key.id ||
        pending.credential.counter !== item.credential.counter
      )
        return stale()
      pending.credential = key
      if (item.action === 'check') pending.confirmed = true
      else {
        pending.tested = true
        pending.confirmed = false
      }
      saveFlow()
      return ok()
    }
    case 'stage': {
      const v = c.stage
      if (!pending?.tested || pending.reason !== v.action || pending.credential.id !== v.id) return stale()
      if (index ? !canChange() : !fresh) return fail(403, 'reauth')
      const add = v.action === 'add'
      if (v.generation !== (add ? generation : generation + 1) || add !== !v.docs) return stale()
      if (add && (!access || c.proofHash !== index?.access)) return fail()
      if (!add && index && c.proofHash === index.access) return fail()
      if (!member.setup && !add && (member.mailbox !== c.mailbox || member.login !== c.login)) return fail()
      const held = get<Stage & { session: string }>('stage')
      if (held && held.revision === revision && held.expires > now && held.session !== c.hash)
        return stale()
      pending.confirmed = false
      saveFlow()
      const stage: Stage = {
        ...v,
        access: c.proofHash,
        mailbox: c.mailbox,
        login: c.login,
        revision,
        batch: c.batch,
        expires: pending.expires,
      }
      put('stage', { ...stage, session: c.hash })
      return ok({ batch: c.batch })
    }
    case 'review':
    case 'commit': {
      const stage = get<Stage & { session: string }>('stage')
      if (
        !pending?.tested ||
        !stage ||
        stage.revision !== revision ||
        stage.batch !== c.batch ||
        stage.session !== c.hash ||
        stage.id !== pending.credential.id ||
        stage.expires <= now
      )
        return stale()
      if (index ? !access : !fresh) return fail(403, 'reauth')
      const { action, id, box, generation: next, docs, source } = stage
      if (c.op === 'review') return ok({ action, id, box, generation: next, docs, source })
      if (
        !pending.confirmed ||
        stage.access !== c.proofHash ||
        c.guardUntil <= now ||
        (index && !canChange())
      )
        return fail()
      const credential = { ...pending.credential, salt: pending.salt, created: now, box }
      if (action === 'add') {
        if (!index || !access || index.keys.length >= 8 || index.keys.some((k) => k.id === id))
          return stale()
        index.keys.push(credential)
        changeIndex()
      } else {
        if (!docs || docs.version !== 1) return stale()
        if (action === 'initialize') {
          member.mailbox = stage.mailbox
          member.login = stage.login
        }
        member.memory = {
          generation: next,
          revision: revision + 1,
          keys: [credential],
          access: stage.access,
          cleaning: !index || index.cleaning,
        }
        delete member.setup
        session.unlocked = next
        member.sessions = [session]
        put('records', docs)
        clearFlows()
        save()
      }
      put(flowKey, { recent: now })
      return ok(state())
    }
    case 'revoke': {
      if (!index || !canChange()) return fail(403, 'reauth')
      if (index.keys.length <= 1 || !index.keys.some((k) => k.id === c.id)) return fail(409, 'last')
      index.keys = index.keys.filter((k) => k.id !== c.id)
      changeIndex(true)
      return ok(state())
    }
    case 'stage-recovery':
      if (!index || !canChange()) return fail(403, 'reauth')
      flow.recovery = c.slot
      saveFlow()
      {
        const { id, salt, created, box } = get<Flow>(flowKey)!.recovery!
        return ok({ id, salt, created, box })
      }
    case 'activate-recovery':
      if (
        !index ||
        !canChange() ||
        c.proofHash !== index.access ||
        !flow.recovery ||
        flow.recovery.id !== c.id
      )
        return fail()
      index.recovery = flow.recovery
      changeIndex()
      return ok(state())
    case 'disable-recovery':
      if (!index || !canChange()) return fail(403, 'reauth')
      delete index.recovery
      changeIndex(true)
      return ok(state())
    case 'get-recovery': {
      if (!index?.recovery || !fresh) return fail(403, 'reauth')
      const { id, salt, created, box } = index.recovery
      return ok({ id, salt, created, box, generation })
    }
    case 'recovered':
      if (
        !index?.recovery ||
        !fresh ||
        c.proofHash !== index.access ||
        c.verifier !== index.recovery.verifier
      )
        return fail()
      session.unlocked = generation
      save()
      flow.recent = now
      saveFlow()
      return ok()
  }
}
