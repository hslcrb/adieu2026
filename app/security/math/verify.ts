import { destroyMaster, openRecord, unwrapMaster } from '../../../lib/envelopes'
import type { Specimen } from './specimen'

export type Trial = 'original' | 'bit' | 'version'

// Use the very same open path as a private v2 record, with public values only.
// Always establish a working control before interpreting a rejected specimen.
export async function verify(sample: Specimen, trial: Trial): Promise<'opened' | 'rejected' | 'unexpected'> {
  const { context, masterBox, material, original, altered } = sample
  const master = await unwrapMaster(masterBox, new Uint8Array(material), context)
  try {
    const ctx = { vault: context.vault, generation: context.generation, record: 'diary' as const, version: 1 }
    const data = await openRecord<{ 답: string }>(master, original, ctx)
    if (data.답 !== '눈') return 'unexpected'
    if (trial === 'original') return 'opened'
    try {
      await openRecord(master, trial === 'bit' ? altered : original, {
        ...ctx,
        version: trial === 'version' ? 2 : 1,
      })
      return 'unexpected'
    } catch {
      return 'rejected'
    }
  } finally {
    destroyMaster(master)
  }
}
