// Protocol 2. Only public metadata and ciphertext cross this boundary.
// A WebAuthn extension result must never be serialized.
export type Mode = 'legacy' | 'setup' | 'sealed'
export type Operation = 'initialize' | 'migrate' | 'add' | 'rotate'
export type Slot = { id: string; salt: string; box: string; created: number }
export type Documents = { diary: string; owner: string; ring: string; version: number }
export type MemoryState = {
  mode: Mode
  vault: string
  generation: number
  revision: number
  fresh: boolean
  keys: Pick<Slot, 'id' | 'salt' | 'created'>[]
  recovery: boolean
  cleaning: boolean
}
export type MemoryStage = {
  action: Operation
  generation: number
  id: string
  box: string
  docs?: Documents
  source?: { diary: number; ring: number }
}
export type PublicChallenge = {
  challenge: string
  rpID: string
  userID: string
  salt: string
  credentialID: string
  excludeIDs: string[]
}
export type MemoryRead = { generation: number; docs: Documents; mailbox: string }
