import test from 'node:test'
import assert from 'node:assert/strict'
import { createDecipheriv, createHash, createHmac, hkdfSync } from 'node:crypto'
import { specimen } from '../app/security/math/specimen'
import { verify } from '../app/security/math/verify'

test('the public worksheet opens through the real vault reader and detects both changes', async () => {
  const { inputs } = specimen()
  const difference = Buffer.from(inputs.altered, 'base64url')
  const original = Buffer.from(inputs.original, 'base64url')
  difference[106] ^= 1
  assert.deepEqual(difference, original)
  assert.equal(await verify(inputs, 'original'), 'opened')
  assert.equal(await verify(inputs, 'bit'), 'rejected')
  assert.equal(await verify(inputs, 'version'), 'rejected')
  assert.equal(await verify({ ...inputs, altered: inputs.original }, 'bit'), 'unexpected')
})

test('a broken control or wrong credential cannot count as a successful tamper demonstration', async () => {
  const { inputs } = specimen()
  const wrong = inputs.material.slice()
  wrong[0] ^= 1
  for (const trial of ['original', 'bit', 'version'] as const) {
    await assert.rejects(verify({ ...inputs, original: inputs.altered }, trial))
    await assert.rejects(verify({ ...inputs, material: wrong }, trial))
  }
})

// Read the two wire formats independently of both the worksheet's encoder
// and the app's Web Crypto decoder. The displayed values must be reproducible.
test('Node HKDF and authenticated decryption reproduce the public calculation', () => {
  const sheet = specimen()
  assert.deepEqual(sheet, specimen())
  const { inputs, lines } = sheet
  const hash = (data: Buffer | string) => createHash('sha256').update(data).digest()
  const sample = (name: string) => hash('adieu-example/' + name)
  const b = (data: Buffer) => data.toString('base64url')
  const vault = b(sample('vault'))
  const credential = b(sample('credential'))
  const salt = sample('salt')
  assert.deepEqual(inputs.context, { vault, generation: 1, kind: 'passkey', credential, salt: b(salt) })
  assert.deepEqual(Buffer.from(inputs.material), sample('mock-prf'))
  const label = (purpose: string, ...fields: (number | string)[]) =>
    Buffer.from(JSON.stringify(['adieu', 2, purpose, vault, 1, ...fields]))
  function open(key: Buffer, box: Buffer, aad: Buffer) {
    const aes = createDecipheriv('aes-256-gcm', key, box.subarray(0, 12))
    aes.setAAD(aad)
    aes.setAuthTag(box.subarray(-16))
    return Buffer.concat([aes.update(box.subarray(12, -16)), aes.final()])
  }

  const envelope = Buffer.from(inputs.masterBox, 'base64url')
  assert.equal(envelope.length, 94)
  assert.deepEqual(envelope.subarray(0, 2), Buffer.of(2, 1))
  assert.deepEqual(envelope.subarray(2, 34), sample('nonce'))
  assert.deepEqual(envelope.subarray(34, 46), sample('iv').subarray(0, 12))
  const fields = [1, 'passkey', credential, b(salt), b(sample('nonce'))]
  const info = hash(label('credential-key', ...fields))
  const x = sample('mock-prf')
  const w = Buffer.from(hkdfSync('sha256', x, salt, info, 32))
  const master = open(w, envelope.subarray(34), label('master', ...fields))
  assert.deepEqual(master, sample('master'))

  const record = Buffer.from(inputs.original, 'base64url')
  const plain = Buffer.from('{"답":"눈"}')
  assert.equal(plain.length, 13)
  assert.equal(record.length, plain.length + 122)
  assert.deepEqual(record.subarray(0, 2), Buffer.of(2, 3))
  const r = record.subarray(2, 34)
  assert.deepEqual(r, sample('record-salt'))
  assert.deepEqual(record.subarray(34, 46), sample('iv1').subarray(0, 12))
  assert.deepEqual(record.subarray(94, 106), sample('iv2').subarray(0, 12))
  const binding = [3, 'diary', 1]
  const kek = Buffer.from(hkdfSync('sha256', master, r, label('record-key', ...binding), 32))
  const dek = open(kek, record.subarray(34, 94), label('dek', ...binding, b(r)))
  assert.deepEqual(dek, sample('dek'))
  const aad = label('data', ...binding, b(r))
  assert.deepEqual(open(dek, record.subarray(94), aad), plain)
  assert.throws(() => open(dek, record.subarray(94), label('data', 3, 'diary', 2, b(r))))

  // Check the visible values without tying the test to translated headings.
  const values = new Set(lines.map(([, value]) => value))
  for (const bytes of [
    plain, x, master, createHmac('sha256', salt).update(x).digest(), w,
    createHmac('sha256', r).update(master).digest(), kek, dek,
    record.subarray(106, -16), record.subarray(-16),
  ]) assert.ok(values.has(bytes.toString('hex')))
  for (const text of [b(envelope), b(record), aad.toString()]) assert.ok(values.has(text))
})

test('the small curve example reaches the same point from both public points', () => {
  type Point = [number, number]
  const mod = (n: number) => ((n % 17) + 17) % 17
  // Only finite points used by the example on y² = x³ + 2x + 2 over F₁₇.
  function add([x, y]: Point, [u, v]: Point): Point {
    const [num, den] = x === u && y === v ? [3 * x * x + 2, 2 * y] : [v - y, u - x]
    assert.notEqual(mod(den), 0)
    const slope = Array.from({ length: 17 }, (_, i) => i).find((i) => mod(i * den - num) === 0)
    assert.ok(slope !== undefined)
    const rx = mod(slope ** 2 - x - u)
    return [rx, mod(slope * (x - rx) - y)]
  }
  const g: Point = [5, 1]
  const a = add(g, g)
  const b = add(a, g)
  assert.deepEqual(a, [6, 3])
  assert.deepEqual(b, [10, 6])
  assert.deepEqual(add(b, b), [16, 13])
  assert.deepEqual(add(add(a, a), a), add(b, b))
})
