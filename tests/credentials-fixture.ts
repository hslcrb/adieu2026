import { createHmac, randomBytes } from 'node:crypto'
import type { TestContext } from 'node:test'
import { virtualAuthenticator } from './virtual-authenticator'
// Only for testing the full request pipeline without prompting a user.
// Real assertion signatures, with a deterministic test PRF and no device secrets.
export function installCredentials(t: TestContext, origin: string) {
  const state = { material: new Set<string>(), changePRF: false, omitPRF: false }
  const devices = new Map<
    string,
    { device: ReturnType<typeof virtualAuthenticator>; secret: Buffer; counter: number; user: string }
  >()
  class Credential {}
  class CreateResponse {}
  class GetResponse {}
  const encode = (v: BufferSource) => Buffer.from(v as ArrayBuffer).toString('base64url')
  const bytes = (v: string) => Uint8Array.from(Buffer.from(v, 'base64url')).buffer
  const make = (
    register: boolean,
    p: PublicKeyCredentialCreationOptions & PublicKeyCredentialRequestOptions,
  ) => {
    if (register) {
      const device = virtualAuthenticator()
      devices.set(device.id, { device, secret: randomBytes(32), counter: 0, user: encode(p.user.id) })
    }
    const id = register ? [...devices.keys()].at(-1)! : encode(p.allowCredentials![0].id)
    const d = devices.get(id)!
    const challenge = { origin, rpID: new URL(origin).hostname, challenge: encode(p.challenge) }
    const answer = register
      ? d.device.register(challenge)
      : d.device.assert(challenge, d.user, { counter: ++d.counter })
    const out = Object.assign(
      register ? new CreateResponse() : new GetResponse(),
      Object.fromEntries(Object.entries(answer.response).map(([k, v]) => [k, bytes(v)])),
    )
    const input = (p.extensions as unknown as { prf: { eval: { first: Uint8Array } } }).prf.eval.first
    const prf =
      state.changePRF && d.counter >= 2
        ? randomBytes(32)
        : createHmac('sha256', d.secret).update(input).digest()
    state.material.add(prf.toString('base64url'))
    return Object.assign(new Credential(), {
      ...answer,
      rawId: bytes(answer.id),
      response: out,
      getClientExtensionResults: () => ({
        prf:
          register || state.omitPRF
            ? { enabled: true }
            : { results: { first: Uint8Array.from(prf).buffer } },
      }),
    })
  }
  const win = Object.assign(new EventTarget(), { location: { origin, search: '' }, isSecureContext: true })
  Object.assign(win, { top: win })
  // Simulate returning on the OAuth callback tab. A Node BroadcastChannel would
  // have no browser lifecycle and would keep the isolated test worker alive.
  const env: Record<string, unknown> = {
    window: win,
    location: { origin, search: '?adieu_google=ready' },
    BroadcastChannel: undefined,
    navigator: {
      credentials: {
        create: async (p: { publicKey: Parameters<typeof make>[1] }) => make(true, p.publicKey),
        get: async (p: { publicKey: Parameters<typeof make>[1] }) => make(false, p.publicKey),
      },
    },
    PublicKeyCredential: Credential,
    AuthenticatorAttestationResponse: CreateResponse,
    AuthenticatorAssertionResponse: GetResponse,
  }
  for (const [k, v] of Object.entries(env)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, k)
    Object.defineProperty(globalThis, k, { configurable: true, value: v })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, k, previous)
      else Reflect.deleteProperty(globalThis, k)
    })
  }
  return state
}
