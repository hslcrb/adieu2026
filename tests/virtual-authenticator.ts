import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import type { AssertionProof, RegistrationProof } from '../lib/webauthn'
import type { Ceremony } from '../worker/webauthn'

export const token = () => randomBytes(32).toString('base64url')
const encode = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')
const hash = (data: string | Uint8Array) => createHash('sha256').update(data).digest()

type Settings = {
  rpID?: string
  counter?: number
  flags?: number
  client?: Record<string, unknown>
}

// Ephemeral P-256 test authenticator. Never imports a real user credential.
export function virtualAuthenticator() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  if (!x || !y) throw new Error('No EC coordinates')
  const cose = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Uint8Array.from(Buffer.from(x, 'base64url'))],
      [-3, Uint8Array.from(Buffer.from(y, 'base64url'))],
    ]),
  )
  const credentialID = randomBytes(32)
  const id = encode(credentialID)
  const common = { id, rawId: id, type: 'public-key' as const }

  function inputs(ceremony: Ceremony, register: boolean, opts: Settings) {
    const clientData = Buffer.from(
      JSON.stringify({
        type: register ? 'webauthn.create' : 'webauthn.get',
        challenge: ceremony.challenge,
        origin: ceremony.origin,
        crossOrigin: false,
        ...opts.client,
      }),
    )
    const flags = opts.flags ?? 0x05
    const counter = Buffer.alloc(4)
    counter.writeUInt32BE(opts.counter ?? (register ? 0 : 1))
    const authData = Buffer.concat([
      hash(opts.rpID ?? ceremony.rpID),
      Buffer.of(register ? flags | 0x40 : flags),
      counter,
      ...(register ? [Buffer.alloc(16), Buffer.of(0, credentialID.length), credentialID, cose] : []),
    ])
    return { clientData, authData }
  }

  return {
    id,
    publicKey: encode(cose),
    register(ceremony: Ceremony, opts: Settings = {}): RegistrationProof {
      const { clientData, authData } = inputs(ceremony, true, opts)
      const attestation = isoCBOR.encode(
        new Map<string, string | Map<never, never> | Uint8Array>([
          ['fmt', 'none'],
          ['attStmt', new Map<never, never>()],
          ['authData', Uint8Array.from(authData)],
        ]),
      )
      return {
        ...common,
        response: { attestationObject: encode(attestation), clientDataJSON: encode(clientData) },
      }
    },
    assert(ceremony: Ceremony, userHandle?: string, opts: Settings = {}): AssertionProof {
      const { clientData, authData } = inputs(ceremony, false, opts)
      const signature = sign('sha256', Buffer.concat([authData, hash(clientData)]), privateKey)
      return {
        ...common,
        response: {
          clientDataJSON: encode(clientData),
          authenticatorData: encode(authData),
          signature: encode(signature),
          ...(userHandle === undefined ? {} : { userHandle }),
        },
      }
    },
  }
}
