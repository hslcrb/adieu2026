// Build-time worksheet only. All inputs are deliberately public, reproducible
// constants, never a source of keys or IVs for actual records.
import { createCipheriv, createHash, createHmac } from 'node:crypto'

const sample = (name: string) => createHash('sha256').update('adieu-example/' + name).digest()
const b = (bytes: Buffer) => bytes.toString('base64url')
const label = (purpose: string, fields: (string | number)[]) =>
  Buffer.from(JSON.stringify(['adieu', 2, purpose, ...fields]))

// RFC 5869 for exactly one SHA-256 output block. Show both results to readers.
function steps(secret: Buffer, salt: Buffer, info: Buffer) {
  const prk = createHmac('sha256', salt).update(secret).digest()
  const key = createHmac('sha256', prk).update(info).update(Buffer.of(1)).digest()
  return { prk, key }
}

function seal(key: Buffer, iv: Buffer, plain: Buffer, aad: Buffer) {
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(aad)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([body, cipher.getAuthTag()])
}

export function specimen() {
  const vault = b(sample('vault'))
  const credential = b(sample('credential'))
  const salt = sample('salt')
  const nonce = sample('nonce')
  const master = sample('master')
  const credentialFields = [vault, 1, 1, 'passkey', credential, b(salt), b(nonce)]
  const info = createHash('sha256').update(label('credential-key', credentialFields)).digest()
  const wrap = steps(sample('mock-prf'), salt, info)
  const iv = sample('iv').subarray(0, 12)
  const wrapped = seal(wrap.key, iv, master, label('master', credentialFields))
  const box = Buffer.concat([Buffer.of(2, 1), nonce, iv, wrapped])

  const plain = Buffer.from(JSON.stringify({ 답: '눈' }))
  const r = sample('record-salt')
  const binding = [vault, 1, 3, 'diary', 1]
  const fields = [...binding, b(r)]
  const record = steps(master, r, label('record-key', binding))
  const dek = sample('dek')
  const iv1 = sample('iv1').subarray(0, 12)
  const iv2 = sample('iv2').subarray(0, 12)
  const locked = seal(record.key, iv1, dek, label('dek', fields))
  const aad = label('data', fields)
  const payload = seal(dek, iv2, plain, aad)
  const bytes = Buffer.concat([Buffer.of(2, 3), r, iv1, locked, iv2, payload])
  const altered = Buffer.from(bytes)
  altered[106] ^= 1 // one bit in the first byte of the encrypted JSON
  return {
    inputs: {
      context: { vault, generation: 1, kind: 'passkey' as const, credential, salt: b(salt) },
      material: [...sample('mock-prf')],
      masterBox: b(box),
      original: b(bytes),
      altered: b(altered),
    },
    lines: [
      ['평문 · UTF-8', plain.toString('hex')],
      ['가상 PRF 출력 X', sample('mock-prf').toString('hex')],
      ['마스터 키 M', master.toString('hex')],
      ['보호 키 추출값 PRK', wrap.prk.toString('hex')],
      ['보호 키 W', wrap.key.toString('hex')],
      ['마스터 키 봉투 · Base64url', b(box)],
      ['기록 키 추출값 PRK', record.prk.toString('hex')],
      ['기록 키를 감싸는 KEK', record.key.toString('hex')],
      ['본문 키 D', dek.toString('hex')],
      ['본문 추가 인증 데이터 · UTF-8로 읽은 값', aad.toString()],
      ['암호문 C', payload.subarray(0, plain.length).toString('hex')],
      ['본문 태그 T', payload.subarray(-16).toString('hex')],
      ['기록 봉투 · Base64url', b(bytes)],
    ],
  }
}

export type Specimen = ReturnType<typeof specimen>['inputs']
