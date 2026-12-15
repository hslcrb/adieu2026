// Separate random per-account keys from the deployment's wrapping secret.
// The authenticated context prevents swapping envelopes across accounts.
const encoder = new TextEncoder()
const bytes = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const encode = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
export const validWrappingKey = (k?: string) => !!k && /^[0-9a-f]{64}$/i.test(k)
async function wrapping(k: string) {
  if (!validWrappingKey(k)) throw new Error('Unavailable wrapping key')
  const raw = Uint8Array.from(k.match(/../g)!, (x) => parseInt(x, 16))
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
function params(iv: Uint8Array<ArrayBuffer>, google: string, id: string) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode('adieu/v2/' + google + '/' + id) }
}
export async function sealKey(k: string, google: string, id: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(params(iv, google, id), await wrapping(k), bytes(secret))
  return 'v1.' + encode(iv) + '.' + encode(ciphertext)
}
export async function unsealKey(k: string, google: string, id: string, envelope: string) {
  if (!/^v1\.[\w-]{16}\.[\w-]{64}$/.test(envelope)) throw new Error('Invalid key envelope')
  const [, iv, box] = envelope.split('.')
  return encode(await crypto.subtle.decrypt(params(bytes(iv), google, id), await wrapping(k), bytes(box)))
}
// Retain existing record names so links and mailboxes survive a migration.
export async function identityFromKey(root: string) {
  const key = await crypto.subtle.importKey('raw', bytes(root), 'HKDF', false, ['deriveBits'])
  const derive = async (label: string) =>
    encode(
      await crypto.subtle.deriveBits(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: encoder.encode('adieu:v1'),
          info: encoder.encode(label),
        },
        key,
        256,
      ),
    )
  const digest = async (prefix: string, label: string) =>
    encode(await crypto.subtle.digest('SHA-256', encoder.encode(prefix + (await derive(label)))))
  const [id, mailbox, login] = await Promise.all([
    digest('adieu:v1/vault/', 'owner/vault/'),
    digest('adieu:v1/keyring/', 'owner/keyring/'),
    digest('adieu/login/', 'account/login'),
  ])
  return { id, mailbox, login }
}
