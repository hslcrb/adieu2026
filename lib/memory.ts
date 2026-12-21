import {
  type MemoryState,
  type MemoryStage,
  type MemoryRead,
  type Slot,
  type Operation,
  type PublicChallenge,
  type Documents,
} from './memory-types'
import { memoryCall, keySession, lockEpoch, rememberMemory, MemoryError } from './memory-session'
import {
  authorizationProof,
  createMaster,
  destroyMaster,
  generateRecovery,
  parseRecovery,
  wrapMaster,
  unwrapMaster,
  sealRecord,
  openRecord,
  type Master,
  type WrapContext,
  type VaultContext,
} from './envelopes'
import { registerPasskey, assertPasskey, encodePasskeyValue } from './webauthn'
import { finishUpgrade, migrationSnapshot, verifyRing } from './vault'
import { readAvatar, saveAvatarDataUrl } from './avatar'
import { fresh } from './diary'

type PublicSlot = Pick<Slot, 'box' | 'salt' | 'id'> & { generation: number }
type Snapshot = Awaited<ReturnType<typeof migrationSnapshot>>
export type EnrollmentStep = 'register' | 'probe' | 'stage' | 'check' | 'commit'
type Report = (step: EnrollmentStep) => void
const random = () => encodePasskeyValue(crypto.getRandomValues(new Uint8Array(32)))
const damaged = () => new MemoryError('damaged')
const bind = (
  ctx: VaultContext,
  id: string,
  salt: string,
  kind: 'passkey' | 'recovery' = 'passkey',
): WrapContext => ({ ...ctx, salt, credential: id, kind })

export function memoryState() {
  return memoryCall<MemoryState>('state')
}
async function challenge(
  action: 'unlock' | 'probe' | 'check' | 'register',
  state: MemoryState,
  id?: string,
  reason?: Operation,
  signal?: AbortSignal,
) {
  const result = await memoryCall<PublicChallenge>(
    'challenge',
    { action, id, reason, confirm: !!reason },
    undefined,
    signal,
  )
  if (state.vault !== result.userID || (id && result.credentialID !== id)) throw damaged()
  return result
}
async function assertion(
  action: 'unlock' | 'probe' | 'check',
  state: MemoryState,
  id: string,
  signal?: AbortSignal,
) {
  const options = await challenge(action, state, id, undefined, signal)
  const { prf, response } = await assertPasskey({ ...options, signal })
  try {
    const result = await memoryCall<PublicSlot>('verify', { response }, undefined, signal)
    return { result, prf, salt: options.salt }
  } catch (error) {
    prf.fill(0)
    throw error
  }
}
async function openDocuments(master: Master, ctx: VaultContext, docs: Documents) {
  const args = (record: 'diary' | 'owner' | 'ring') => ({
    ...ctx,
    record,
    version: record === 'diary' ? docs.version : 1,
  })
  const [owner, ring, diary] = await Promise.all([
    openRecord<string>(master, docs.owner, args('owner')),
    openRecord<Snapshot['value']['ring']>(master, docs.ring, args('ring')),
    openRecord<unknown>(master, docs.diary, args('diary')),
  ])
  return { owner, diary, ring }
}
async function activate(master: Master, ctx: VaultContext, epoch: number, signal?: AbortSignal) {
  const proof = await authorizationProof(master, ctx)
  const bundle = await memoryCall<MemoryRead>('read', {}, proof, signal)
  if (bundle.generation !== ctx.generation) throw damaged()
  const { owner, ring } = await openDocuments(master, ctx, bundle.docs)
  await verifyRing(owner, ring, bundle.mailbox)
  if (signal?.aborted) throw new MemoryError('locked')
  rememberMemory({ ...ctx, owner, ring, proof, master }, epoch)
  finishUpgrade()
}
export async function unlock(state: MemoryState, id: string, signal?: AbortSignal) {
  const epoch = lockEpoch()
  const { prf, result, salt } = await assertion('unlock', state, id, signal)
  let master: Master | undefined
  try {
    if (result.id !== id || result.salt !== salt || result.generation !== state.generation) throw damaged()
    const ctx = { generation: result.generation, vault: state.vault }
    master = await unwrapMaster(result.box, prf, bind(ctx, id, salt))
    await activate(master, ctx, epoch, signal)
    master = undefined
  } finally {
    prf.fill(0)
    if (master) destroyMaster(master)
  }
}

async function encrypt(master: Master, ctx: VaultContext, source: Snapshot['value']): Promise<Documents> {
  const args = (record: 'owner' | 'diary' | 'ring') => ({ ...ctx, record, version: 1 })
  const [owner, ring, diary] = await Promise.all([
    sealRecord(master, source.owner, args('owner')),
    sealRecord(master, source.ring, args('ring')),
    sealRecord(master, source.diary, args('diary')),
  ])
  return { owner, ring, diary, version: 1 }
}

export async function enroll(state: MemoryState, action: Operation, report: Report, signal?: AbortSignal) {
  const epoch = lockEpoch()
  const current = keySession()
  const add = action === 'add'
  if ((add || action === 'rotate') && (!current || current.vault !== state.vault))
    throw new MemoryError('locked')
  const ctx = { vault: state.vault, generation: add ? state.generation : state.generation + 1 }
  let local: Master | undefined
  let trial: Master | undefined
  let first: Uint8Array | undefined
  let second: Uint8Array | undefined
  let created: Uint8Array | null | undefined
  let committed = false
  try {
    report('register')
    const options = await challenge('register', state, undefined, action, signal)
    const registration = await registerPasskey({ ...options, signal })
    created = registration.prf
    const { id } = await memoryCall<{ id: string }>(
      'verify',
      { response: registration.response },
      undefined,
      signal,
    )
    report('probe')
    const probe = await assertion('probe', state, id, signal)
    first = probe.prf
    if (options.salt !== probe.salt || (created && encodePasskeyValue(created) !== encodePasskeyValue(first)))
      throw damaged()
    const key = add ? current!.master : (local = await createMaster())
    const wrapped = await wrapMaster(key, first, bind(ctx, id, options.salt))
    first.fill(0)
    created?.fill(0)
    const nextProof = await authorizationProof(key, ctx)
    const source = add ? undefined : await migrationSnapshot(action === 'initialize', fresh)
    const priorAvatar =
      action === 'migrate' || action === 'rotate' ? await readAvatar().catch(() => null) : null
    const docs = source ? await encrypt(key, ctx, source.value) : undefined
    const stage: MemoryStage = {
      id,
      box: wrapped,
      generation: ctx.generation,
      action,
      docs,
      source: action === 'migrate' ? source?.source : undefined,
    }
    report('stage')
    const { batch } = await memoryCall<{ batch: string }>(
      'stage',
      { ...stage, nextProof, keyring: source?.keyring, login: source?.login },
      undefined,
      signal,
    )
    const staged = await memoryCall<MemoryStage>('review', { batch }, undefined, signal)
    if (
      staged.id !== id ||
      staged.generation !== ctx.generation ||
      staged.action !== action ||
      staged.box !== wrapped ||
      JSON.stringify(staged.source) !== JSON.stringify(stage.source)
    )
      throw damaged()
    report('check')
    const check = await assertion('check', state, id, signal)
    second = check.prf
    if (check.salt !== options.salt) throw damaged()
    trial = await unwrapMaster(staged.box, second, bind(ctx, id, check.salt))
    second.fill(0)
    if (nextProof !== (await authorizationProof(trial, ctx))) throw damaged()
    if (source) {
      if (!staged.docs || staged.docs.version !== 1) throw damaged()
      const restored = await openDocuments(trial, ctx, staged.docs)
      await verifyRing(restored.owner, restored.ring, source.mailbox)
      if (JSON.stringify(restored) !== JSON.stringify(source.value)) throw damaged()
    }
    if (signal?.aborted || epoch !== lockEpoch()) throw new MemoryError('locked')
    report('commit')
    const updated = await memoryCall<MemoryState>('commit', { batch, nextProof }, undefined, signal)
    committed = true
    if (updated.generation !== ctx.generation || updated.mode !== 'sealed') throw damaged()
    await activate(trial, ctx, epoch, signal)
    trial = undefined
    if (priorAvatar?.dataUrl) {
      // Best-effort re-sealing of the profile photo onto the new VMK generation.
      await saveAvatarDataUrl(priorAvatar.dataUrl, priorAvatar.version).catch(() => {})
    }
    return updated
  } finally {
    created?.fill(0)
    first?.fill(0)
    second?.fill(0)
    if (local) destroyMaster(local)
    if (trial) destroyMaster(trial)
    if (!committed) await memoryCall('discard').catch(() => {})
  }
}

// A normal unlock capability cannot be replayed to activate recovery in a
// different Google session. The additional verifier is derived only on recovery.
async function recoveryProof(material: Uint8Array<ArrayBuffer>, id: string) {
  const key = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveBits'])
  const params = {
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new TextEncoder().encode(id),
    info: new TextEncoder().encode('adieu/v2/recovery-verifier'),
  }
  const bits = new Uint8Array(await crypto.subtle.deriveBits(params, key, 256))
  try {
    return encodePasskeyValue(bits)
  } finally {
    bits.fill(0)
  }
}

export async function createRecovery() {
  const session = keySession()
  if (!session) throw new MemoryError('locked')
  const code = generateRecovery()
  const material = parseRecovery(code)
  let test: Master | undefined
  try {
    const id = random(),
      salt = random()
    const ctx = bind({ vault: session.vault, generation: session.generation }, id, salt, 'recovery')
    const box = await wrapMaster(session.master, material, ctx)
    const copy = await memoryCall<Slot>('stage-recovery', {
      id,
      salt,
      box,
      recoveryProof: await recoveryProof(material, id),
    })
    if (copy.id !== id || copy.salt !== salt) throw damaged()
    test = await unwrapMaster(copy.box, material, ctx)
    if ((await authorizationProof(test, session)) !== session.proof) throw damaged()
    return { code, id }
  } finally {
    material.fill(0)
    if (test) destroyMaster(test)
  }
}
export async function confirmRecovery(id: string) {
  return memoryCall<MemoryState>('activate-recovery', { id, nextProof: keySession()?.proof })
}
export async function recover(state: MemoryState, code: string, signal?: AbortSignal) {
  const epoch = lockEpoch()
  const material = parseRecovery(code)
  let master: Master | undefined
  try {
    const record = await memoryCall<PublicSlot>('get-recovery', {}, undefined, signal)
    if (record.generation !== state.generation) throw damaged()
    const ctx = { vault: state.vault, generation: state.generation }
    master = await unwrapMaster(record.box, material, bind(ctx, record.id, record.salt, 'recovery'))
    const proof = await authorizationProof(master, ctx)
    await memoryCall(
      'recovered',
      { nextProof: proof, recoveryProof: await recoveryProof(material, record.id) },
      undefined,
      signal,
    )
    await activate(master, ctx, epoch, signal)
    master = undefined
  } finally {
    material.fill(0)
    if (master) destroyMaster(master)
  }
}
