import { verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server'
import { decodeAttestationObject } from '@simplewebauthn/server/helpers'
import { decodePasskeyValue, encodePasskeyValue, validPasskeyOrigin } from '../lib/webauthn'

export type CredentialRecord = { id: string; publicKey: string; counter: number }

// Only the caller supplies expected values, after identifying the Google session
// and consuming its single-use challenge for this specific operation.
export type Ceremony = { origin: string; rpID: string; challenge: string }
type Assertion = Ceremony & { credential: CredentialRecord; userID: string }

function requireProof(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid passkey proof')
}

function object(value: unknown): asserts value is Record<string, unknown> {
  requireProof(value !== null && typeof value === 'object' && !Array.isArray(value))
}

function fields(data: Record<string, unknown>, names: string[]) {
  requireProof(Object.keys(data).every((key) => names.includes(key)))
}

function wire(value: unknown, maxBytes: number) {
  requireProof(typeof value === 'string')
  decodePasskeyValue(value, maxBytes)
  return value
}

function parse(ceremony: Ceremony, input: unknown, type: 'webauthn.create' | 'webauthn.get') {
  requireProof(validPasskeyOrigin(ceremony.origin, ceremony.rpID))
  decodePasskeyValue(ceremony.challenge, 32, 32)
  object(input)
  fields(input, ['id', 'rawId', 'type', 'response'])
  const id = wire(input.id, 1023)
  requireProof(input.rawId === id && input.type === 'public-key')
  const data = input.response
  object(data)
  const clientDataJSON = data.clientDataJSON
  requireProof(typeof clientDataJSON === 'string')
  const client: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(decodePasskeyValue(clientDataJSON, 4096)),
  )
  object(client)
  requireProof(
    client.type === type &&
      client.challenge === ceremony.challenge &&
      client.origin === ceremony.origin,
  )
  requireProof(
    (client.crossOrigin === undefined || client.crossOrigin === false) &&
      client.topOrigin === undefined,
  )
  return {
    id,
    data,
    clientDataJSON,
    expected: {
      expectedChallenge: ceremony.challenge,
      expectedOrigin: ceremony.origin,
      expectedRPID: ceremony.rpID,
      expectedType: type,
      requireUserVerification: true,
    },
  }
}

function counter(value: number) {
  requireProof(Number.isInteger(value) && value >= 0 && value <= 0xffffffff)
  return value
}

// All parse and library failures collapse to one error. In particular, never
// forward an exception containing attacker-controlled clientData to a logger.
export async function verifyRegistration(
  ceremony: Ceremony,
  response: unknown,
): Promise<CredentialRecord> {
  try {
    const { id, data, clientDataJSON, expected } = parse(ceremony, response, 'webauthn.create')
    fields(data, ['clientDataJSON', 'attestationObject'])
    // The client requests no attestation. Reject other formats before certificate parsing.
    const attestationObject = data.attestationObject
    requireProof(typeof attestationObject === 'string')
    const attestation = decodeAttestationObject(decodePasskeyValue(attestationObject, 16_384))
    requireProof(attestation.get('fmt') === 'none')
    const verification = await verifyRegistrationResponse({
      ...expected,
      requireUserPresence: true,
      supportedAlgorithmIDs: [-7, -257],
      response: {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: { clientDataJSON, attestationObject },
      },
    })
    requireProof(verification.verified)
    const { credential, userVerified, fmt } = verification.registrationInfo
    requireProof(userVerified && fmt === 'none' && credential.id === id)
    requireProof(credential.publicKey.length > 0 && credential.publicKey.length <= 4096)
    return {
      id,
      publicKey: encodePasskeyValue(credential.publicKey),
      counter: counter(credential.counter),
    }
  } catch {
    throw new Error('Invalid passkey registration')
  }
}

export async function verifyAssertion(ceremony: Assertion, response: unknown): Promise<number> {
  try {
    const { credential, userID } = ceremony
    const { id, data, clientDataJSON, expected } = parse(ceremony, response, 'webauthn.get')
    fields(data, ['clientDataJSON', 'authenticatorData', 'signature', 'userHandle'])
    decodePasskeyValue(userID, 64)
    requireProof(id === credential.id)
    // An allowCredentials assertion can legitimately omit the user handle.
    // When supplied, it must agree with this account's server-side handle.
    if (data.userHandle !== undefined) requireProof(data.userHandle === userID)
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      ...expected,
      credential: {
        id,
        publicKey: decodePasskeyValue(credential.publicKey, 4096),
        counter: counter(credential.counter),
      },
      response: {
        id,
        rawId: id,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
          clientDataJSON,
          authenticatorData: wire(data.authenticatorData, 8192),
          signature: wire(data.signature, 1024),
          ...(data.userHandle === undefined ? {} : { userHandle: userID }),
        },
      },
    })
    requireProof(verified && authenticationInfo.userVerified && authenticationInfo.credentialID === id)
    return counter(authenticationInfo.newCounter)
  } catch {
    throw new Error('Invalid passkey assertion')
  }
}
