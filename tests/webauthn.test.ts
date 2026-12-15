import assert from 'node:assert/strict'
import { test } from 'node:test'
import { token, virtualAuthenticator } from './virtual-authenticator'
import { verifyRegistration, verifyAssertion, type Ceremony } from '../worker/webauthn'
import {
  registerPasskey,
  assertPasskey,
  passkeyAvailable,
  PasskeyError,
  validPasskeyOrigin,
  decodePasskeyValue,
} from '../lib/webauthn'

const rpID = 'adieu.example'
const origin = 'https://' + rpID
const challenge = (): Ceremony => ({ origin, rpID, challenge: token() })

test('passkey registration stores only validated COSE public key, credential ID and counter', async () => {
  const device = virtualAuthenticator()
  const start = challenge()
  const credential = await verifyRegistration(start, device.register(start))
  assert.deepEqual(credential, { id: device.id, publicKey: device.publicKey, counter: 0 })
  const next = { ...challenge(), userID: token(), credential }
  assert.equal(await verifyAssertion(next, device.assert(next, next.userID)), 1)
  assert.equal(await verifyAssertion(next, device.assert(next, undefined, { counter: 0 })), 0)
  await assert.rejects(
    verifyAssertion({ ...next, credential: { ...credential, counter: 1 } }, device.assert(next)),
  )
})

test('registration rejects cross-site, non-UV, missing presence, RP and credential mismatches', async () => {
  const device = virtualAuthenticator()
  const start = challenge()
  const valid = device.register(start)
  const other = token()
  for (const invalid of [
    device.register(challenge()),
    device.register(start, { flags: 1 }),
    device.register(start, { flags: 4 }),
    device.register(start, { rpID: 'example' }),
    device.register(start, { client: { origin: 'https://other.example' } }),
    device.register(start, { client: { crossOrigin: true, topOrigin: origin } }),
    device.register(start, { client: { type: 'webauthn.get' } }),
    { ...valid, rawId: other },
    { ...valid, id: other, rawId: other },
    { ...valid, clientExtensionResults: {} },
    {
      ...valid,
      response: { ...valid.response, attestationObject: valid.response.attestationObject + '=' },
    },
    { ...valid, response: { ...valid.response, extra: 1 } },
    null,
  ]) {
    await assert.rejects(verifyRegistration(start, invalid), /^Error: Invalid passkey registration$/)
  }
})

test('assertions require matching account, credential, challenge, origin, signature and UV', async () => {
  const device = virtualAuthenticator()
  const start = challenge()
  const credential = await verifyRegistration(start, device.register(start))
  const next = { ...challenge(), credential, userID: token() }
  const valid = device.assert(next, next.userID)
  const second = virtualAuthenticator()
  for (const invalid of [
    device.assert(next, token()),
    device.assert(challenge(), next.userID),
    device.assert(next, next.userID, { client: { origin: 'https://other.example' } }),
    device.assert(next, next.userID, { client: { crossOrigin: true } }),
    device.assert(next, next.userID, { client: { type: 'webauthn.create' } }),
    device.assert(next, next.userID, { flags: 1 }),
    device.assert(next, next.userID, { flags: 4 }),
    device.assert(next, next.userID, { rpID: 'example' }),
    { ...valid, id: second.id, rawId: second.id },
    { ...valid, rawId: second.id },
    { ...valid, response: { ...valid.response, signature: second.assert(next).response.signature } },
    { ...valid, response: { ...valid.response, prf: { results: { first: 'not-a-public-proof' } } } },
    { ...valid, clientExtensionResults: {} },
    { ...valid, type: 'other' },
  ]) {
    await assert.rejects(verifyAssertion(next, invalid), /^Error: Invalid passkey assertion$/)
  }
  await assert.rejects(
    verifyAssertion({ ...next, credential: { ...credential, publicKey: second.publicKey } }, valid),
  )
  await assert.rejects(verifyAssertion({ ...next, credential: { ...credential, counter: NaN } }, valid))
})

test('the RP is the exact HTTPS host with no frame or parent domain exceptions', () => {
  assert(validPasskeyOrigin(origin, rpID))
  assert(validPasskeyOrigin('http://localhost:4197', 'localhost'))
  assert(!validPasskeyOrigin('http://adieu.example', rpID))
  assert(!validPasskeyOrigin(origin, 'example'))
  assert(!validPasskeyOrigin(origin + '/', rpID))
  assert(!validPasskeyOrigin('https://user@adieu.example', rpID))
  assert(!validPasskeyOrigin('file:///local', ''))
  assert.throws(() => decodePasskeyValue('AB', 32))
  assert.throws(() => decodePasskeyValue('AA==', 32))
  assert.throws(() => decodePasskeyValue('AAAA', 2))
})

test('browser enforces per-credential UV, handles deferred PRF and never serializes extension data', async (t) => {
  const userID = token(),
    salt = token(),
    credentialID = token()
  const request = { rpID, challenge: token(), salt, userID }
  const completion = { rpID, challenge: token(), salt, credentialID }
  const synthetic = new Uint8Array(32).fill(170).buffer
  let prf: unknown = { enabled: true }
  let flags = 5
  let error: Error | undefined
  let afterPrompt: (() => void) | undefined
  let boundID = credentialID
  const raw = (value: string) => Uint8Array.from(Buffer.from(value, 'base64url')).buffer
  const data = () => {
    const value = new Uint8Array(37)
    value[32] = flags
    return value.buffer
  }
  class Registration {
    clientDataJSON = raw(token())
    attestationObject = raw(token())
    getAuthenticatorData() {
      return data()
    }
  }
  class Assertion {
    clientDataJSON = raw(token())
    signature = raw(token())
    userHandle = raw(userID)
    authenticatorData = data()
  }
  class Credential {
    id = boundID
    rawId = raw(boundID)
    type = 'public-key'
    constructor(readonly response: Registration | Assertion) {}
    getClientExtensionResults() {
      return { prf, extra: 'must-never-serialize' }
    }
    toJSON() {
      throw new Error('Credential must not be serialized')
    }
  }
  let createOptions: CredentialCreationOptions | undefined
  let getOptions: CredentialRequestOptions | undefined
  const credentials = {
    async create(options: CredentialCreationOptions) {
      createOptions = options
      if (error) throw error
      return new Credential(new Registration())
    },
    async get(options: CredentialRequestOptions) {
      getOptions = options
      afterPrompt?.()
      if (error) throw error
      return new Credential(new Assertion())
    },
  }
  const frame = { isSecureContext: true, location: { origin } }
  const stubs = {
    window: Object.assign(frame, { top: frame }),
    navigator: { credentials },
    PublicKeyCredential: Credential,
    AuthenticatorAttestationResponse: Registration,
    AuthenticatorAssertionResponse: Assertion,
  }
  for (const [name, value] of Object.entries(stubs)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  const fails = (code: PasskeyError['code']) => (err: unknown) =>
    err instanceof PasskeyError && err.code === code
  assert(passkeyAvailable())
  const registered = await registerPasskey({ ...request, excludeIDs: [token()] })
  assert.equal(registered.prf, null)
  assert.deepEqual(Object.keys(registered.response.response).sort(), [
    'attestationObject',
    'clientDataJSON',
  ])
  assert.equal(createOptions?.publicKey?.authenticatorSelection?.userVerification, 'required')
  assert.equal(createOptions?.publicKey?.authenticatorSelection?.residentKey, 'required')
  assert.equal(createOptions?.publicKey?.rp.id, rpID)
  assert.equal(createOptions?.publicKey?.excludeCredentials?.length, 1)
  prf = undefined
  assert.equal((await registerPasskey(request)).prf, null)
  await assert.rejects(assertPasskey(completion), fails('unsupported'))
  prf = { enabled: false }
  await assert.rejects(registerPasskey(request), fails('unsupported'))
  prf = { results: { first: new ArrayBuffer(31) } }
  await assert.rejects(assertPasskey(completion), fails('unsupported'))
  prf = { enabled: true, results: { first: synthetic } }
  const immed = await registerPasskey(request)
  assert.equal(immed.prf?.length, 32)
  prf = { results: { first: synthetic } }
  const unlocked = await assertPasskey(completion)
  assert.equal(unlocked.prf.length, 32)
  assert.equal(getOptions?.publicKey?.userVerification, 'required')
  assert.equal(getOptions?.publicKey?.rpId, rpID)
  assert.deepEqual(getOptions?.publicKey?.allowCredentials, [
    { type: 'public-key', id: new Uint8Array(raw(credentialID)) },
  ])
  for (const options of [createOptions, getOptions]) {
    assert.deepEqual(options?.publicKey?.extensions, {
      prf: { eval: { first: new Uint8Array(raw(salt)) } },
    })
  }
  for (const answer of [registered, immed, unlocked]) {
    assert.deepEqual(Object.keys(answer), ['response'])
    assert.deepEqual(Object.keys(answer.response).sort(), ['id', 'rawId', 'response', 'type'])
    assert.doesNotMatch(
      JSON.stringify(answer),
      /"prf"|"clientExtensionResults"|must-never-serialize|qqqqqqqqq/,
    )
    assert(!('prf' in structuredClone(answer)))
  }
  flags = 1
  await assert.rejects(assertPasskey(completion), fails('verification'))
  await assert.rejects(registerPasskey(request), fails('verification'))
  flags = 5
  boundID = token()
  await assert.rejects(assertPasskey(completion), fails('invalid'))
  boundID = credentialID
  await assert.rejects(registerPasskey({ ...request, rpID: 'example' }), fails('invalid'))
  await assert.rejects(registerPasskey({ ...request, challenge: salt }), fails('invalid'))
  error = new DOMException('silent', 'NotSupportedError')
  await assert.rejects(registerPasskey(request), fails('unsupported'))
  error = new DOMException('silent', 'InvalidStateError')
  await assert.rejects(registerPasskey(request), fails('duplicate'))
  error = new DOMException('silent', 'NotAllowedError')
  await assert.rejects(assertPasskey(completion), fails('cancelled'))
  error = undefined
  const controller = new AbortController()
  afterPrompt = () => controller.abort()
  await assert.rejects(assertPasskey({ ...completion, signal: controller.signal }), fails('cancelled'))
  assert.equal(getOptions?.signal, controller.signal)
  await assert.rejects(registerPasskey({ ...request, signal: controller.signal }), fails('cancelled'))
  frame.isSecureContext = false
  assert.equal(passkeyAvailable(), false)
  await assert.rejects(registerPasskey(request), fails('unsupported'))
})
