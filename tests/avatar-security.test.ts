import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import type { SqlStorage } from '@cloudflare/workers-types'
import {
  sniffImageMime,
  validateImageDimensions,
  validateSafeImageDataUrl,
} from '../lib/image-security'
import { createMaster, destroyMaster, openRecord, sealRecord } from '../lib/envelopes'
import { checkedPage, chooseVisibility, fresh, snapshot } from '../lib/diary'
import { sharedPageMatches } from '../lib/share-preview'
import { handleApi, initializeStorage, runStorage, type StorageCommand } from '../worker/api'
import { digest, runAuth, type AuthCommand } from '../worker/auth'
import { runSecurity, type SecurityCommand } from '../worker/security-store'
import { protectResponse } from '../worker/web-security'
import { checkSinks } from '../scripts/security-preflight.mjs'

const origin = 'https://adieu2026.rhee.life'

function makeWebpBytes() {
  // Minimal valid RIFF....WEBP header + dummy VP8 chunk bytes
  const buf = new Uint8Array(32)
  buf.set([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20])
  return buf
}

function makeJpegBytes() {
  const buf = new Uint8Array(24)
  buf.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
  return buf
}

function toDataUrl(mime: 'image/webp' | 'image/jpeg', bytes: Uint8Array) {
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
}

function makeMemoryNamespace() {
  const stores = new Map<string, DatabaseSync>()
  const ns = {
    getByName(name: string) {
      const sqlite = stores.get(name) ?? new DatabaseSync(':memory:')
      const sql = {
        exec(source: string, ...args: (number | string)[]) {
          const stmt = sqlite.prepare(source)
          return source.startsWith('SELECT')
            ? { toArray: () => stmt.all(...args) }
            : { rowsWritten: Number(stmt.run(...args).changes) }
        },
      } as unknown as SqlStorage
      initializeStorage(sql)
      stores.set(name, sqlite)
      return {
        execute: async (command: StorageCommand) => runStorage(sql, command),
        auth: async (command: AuthCommand) => runAuth(sql, command),
        security: async (command: SecurityCommand) => runSecurity(sql, command),
      }
    },
  }
  return {
    ns: ns as unknown as Parameters<typeof handleApi>[1],
    stores,
    close() {
      for (const db of stores.values()) db.close()
      stores.clear()
    },
  }
}

async function seedSealedMember(
  ns: Parameters<typeof handleApi>[1],
  vaultId: string,
  unlockProof: string,
  sessionSecret: string,
  generation = 1,
) {
  const sessionHash = await digest('__Host-adieu/' + sessionSecret)
  const accessHash = await digest('adieu/v2/unlock/' + unlockProof)
  const loginProof = 'L'.repeat(43)
  const loginHash = await digest('adieu/login/' + loginProof)
  const mailboxId = 'M'.repeat(43)
  const googleId = 'G'.repeat(43)

  // Seed identity_record directly via auth table bootstrap + member record
  const memberStub = ns.getByName('member:' + vaultId)
  await memberStub.auth({ op: 'check', hash: 'bootstrap' })

  // Access underlying DB indirectly via test helper? Instead use runAuth setup path:
  return { sessionHash, accessHash, loginProof, loginHash, mailboxId, googleId }
}

test('image magic-byte sniffing accepts real JPEG/PNG/WebP/AVIF and rejects SVG/HTML/polyglots', () => {
  assert.equal(sniffImageMime(makeJpegBytes()), 'image/jpeg')
  assert.equal(sniffImageMime(makeWebpBytes()), 'image/webp')
  assert.equal(
    sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])),
    'image/png',
  )
  const avif = new Uint8Array(24)
  avif.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])
  assert.equal(sniffImageMime(avif), 'image/avif')

  const mif1Avif = new Uint8Array(28)
  mif1Avif.set([
    0, 0, 0, 28,
    0x66, 0x74, 0x79, 0x70, // ftyp
    0x6d, 0x69, 0x66, 0x31, // mif1
    0, 0, 0, 0,
    0x61, 0x76, 0x69, 0x66, // avif compatible brand
  ])
  assert.equal(sniffImageMime(mif1Avif), 'image/avif')

  // Reject SVG, HTML, GIF, PDF, truncated files
  assert.equal(sniffImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null)
  assert.equal(sniffImageMime(new TextEncoder().encode('<!DOCTYPE html><script>alert(1)</script>')), null)
  assert.equal(sniffImageMime(new TextEncoder().encode('GIF89a........')), null)
  assert.equal(sniffImageMime(new TextEncoder().encode('%PDF-1.7\n...')), null)
  assert.equal(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff])), null)
})

test('pixel-bomb dimensions and spoofed image Data URLs are rejected', () => {
  assert.doesNotThrow(() => validateImageDimensions(384, 384))
  assert.doesNotThrow(() => validateImageDimensions(4000, 3000))
  assert.throws(() => validateImageDimensions(0, 100))
  assert.throws(() => validateImageDimensions(10_001, 10))
  assert.throws(() => validateImageDimensions(6000, 6000))

  const validWebpUrl = toDataUrl('image/webp', makeWebpBytes())
  const validJpegUrl = toDataUrl('image/jpeg', makeJpegBytes())
  assert.equal(validateSafeImageDataUrl(validWebpUrl, 145_000).mime, 'image/webp')
  assert.equal(validateSafeImageDataUrl(validJpegUrl, 145_000).mime, 'image/jpeg')

  // Spoofed MIME: declares image/webp but bytes are SVG or JPEG
  const spoofedSvg = `data:image/webp;base64,${Buffer.from('<svg onload=alert(1)></svg>').toString('base64')}`
  const spoofedJpegAsWebp = `data:image/webp;base64,${Buffer.from(makeJpegBytes()).toString('base64')}`
  assert.throws(() => validateSafeImageDataUrl(spoofedSvg, 145_000))
  assert.throws(() => validateSafeImageDataUrl(spoofedJpegAsWebp, 145_000))
  assert.throws(() => validateSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 145_000))
  assert.throws(() => validateSafeImageDataUrl(validWebpUrl, 20))
})

test('v2 envelope record type 6 (avatar) enforces strict domain separation and 180KB cap', async () => {
  const master = await createMaster()
  const vault = 'A'.repeat(43)
  try {
    const payload = { v: 1, dataUrl: toDataUrl('image/webp', makeWebpBytes()), mime: 'image/webp', bytes: 32 }
    const avatarBox = await sealRecord(master, payload, {
      vault,
      generation: 1,
      record: 'avatar',
      version: 1,
    })
    const opened = await openRecord<typeof payload>(master, avatarBox, {
      vault,
      generation: 1,
      record: 'avatar',
      version: 1,
    })
    assert.deepEqual(opened, payload)

    // Cross-record, cross-generation, and cross-version replay must fail
    await assert.rejects(
      openRecord(master, avatarBox, { vault, generation: 1, record: 'diary', version: 1 }),
    )
    await assert.rejects(
      openRecord(master, avatarBox, { vault, generation: 2, record: 'avatar', version: 1 }),
    )
    await assert.rejects(
      openRecord(master, avatarBox, { vault, generation: 1, record: 'avatar', version: 2 }),
    )

    // Avatar record enforces tighter 180KB plaintext cap than diary
    await assert.rejects(
      sealRecord(master, { blob: 'x'.repeat(185_000) }, { vault, generation: 1, record: 'avatar', version: 1 }),
    )
  } finally {
    destroyMaster(master)
  }
})

test('shared mini-home avatar requires explicit opt-in and checkedPage rejects invalid avatars', () => {
  const avatarUrl = toDataUrl('image/webp', makeWebpBytes())
  const offSnap = snapshot(fresh, true, avatarUrl)
  assert.equal(offSnap.avatar, undefined)

  const optedIn = { ...fresh, ...chooseVisibility(fresh, true, { shareAvatar: true }) }
  const onSnap = snapshot(optedIn, true, avatarUrl)
  assert.equal(onSnap.avatar, avatarUrl)
  assert.equal(checkedPage(onSnap).avatar, avatarUrl)
  assert.equal(sharedPageMatches(offSnap, onSnap), false)
  assert.equal(sharedPageMatches(onSnap, { ...onSnap }), true)

  // Result link never includes avatar even if home shareAvatar is checked
  assert.equal(snapshot(optedIn, false, avatarUrl).avatar, undefined)

  // Reject SVG or oversized avatar in untrusted shared payload
  assert.throws(() => checkedPage({ ...onSnap, avatar: 'data:image/svg+xml;base64,PHN2Zz4=' }))
  assert.throws(() => checkedPage({ ...onSnap, avatar: 'data:image/webp;base64,' + 'A'.repeat(160_000) }))
})

import {
  avatarPaddingBucketBytes,
  buildPaddedAvatarPayload,
} from '../lib/avatar'

test('avatar plaintext payload is padded to exact 4KB buckets to resist image-size fingerprinting', () => {
  const p1 = buildPaddedAvatarPayload(toDataUrl('image/webp', makeWebpBytes()), 'image/webp', 32, 1700000000000)
  const p2 = buildPaddedAvatarPayload(
    `data:image/webp;base64,${Buffer.from(makeWebpBytes()).toString('base64')}${'A'.repeat(200)}`,
    'image/webp',
    182,
    1700000000000,
  )
  const len1 = new TextEncoder().encode(JSON.stringify(p1)).length
  const len2 = new TextEncoder().encode(JSON.stringify(p2)).length
  assert.equal(len1 % avatarPaddingBucketBytes, 0)
  assert.equal(len2 % avatarPaddingBucketBytes, 0)
  assert.equal(len1, len2)
})

test('backend /api/avatar enforces zero-metadata storage, auth, CAS concurrency, generation isolation, legacy retirement, and deletion purge', async () => {
  const { ns, stores, close } = makeMemoryNamespace()
  const master = await createMaster()
  try {
    const vaultId = Buffer.alloc(32, 0x56).toString('base64url')
    const sessionSecret = Buffer.alloc(32, 0x53).toString('base64url')
    const unlockProof = Buffer.alloc(32, 0x55).toString('base64url')
    const { sessionHash, accessHash, loginProof, loginHash, mailboxId, googleId } = await seedSealedMember(
      ns,
      vaultId,
      unlockProof,
      sessionSecret,
    )

    const memberDb = stores.get('member:' + vaultId)!
    const memberRecord = {
      google: googleId,
      mailbox: mailboxId,
      login: loginHash,
      shares: [],
      sessions: [
        {
          hash: sessionHash,
          google: googleId,
          expires: Date.now() + 600_000,
          issued: Date.now(),
          unlocked: 1,
        },
      ],
      memory: {
        generation: 1,
        revision: 1,
        access: accessHash,
        keys: [],
      },
    }
    memberDb
      .prepare('INSERT OR REPLACE INTO identity_record (slot, payload) VALUES (1, ?)')
      .run(JSON.stringify(memberRecord))

    const cookieHeader = `__Host-adieu=${vaultId}.${sessionSecret}`
    const authHeaders = {
      Origin: origin,
      Cookie: cookieHeader,
      'X-Adieu-Unlock': unlockProof,
      'Sec-Fetch-Site': 'same-origin',
      'Sec-Fetch-Dest': 'empty',
    }

    // 1. Unauthenticated request -> 401
    const unauth = await handleApi(new Request(origin + '/api/avatar', { headers: { Origin: origin } }), ns)
    assert.equal(unauth.status, 401)

    // 2. Sealed session missing unlock proof -> 403
    const locked = await handleApi(
      new Request(origin + '/api/avatar', { headers: { Origin: origin, Cookie: cookieHeader } }),
      ns,
    )
    assert.equal(locked.status, 403)

    // 3. Initial GET -> empty slot
    const empty = await handleApi(new Request(origin + '/api/avatar', { headers: authHeaders }), ns)
    assert.equal(empty.status, 200)
    assert.deepEqual(await empty.json(), { box: null, version: 0, generation: 0 })

    // 4. Legacy (generation 0) avatar is hidden from sealed GET and purged by avatar-retire-legacy
    await ns.getByName('avatar:' + vaultId).execute({
      op: 'avatar-write',
      version: 0,
      generation: 0,
      box: 'A'.repeat(180),
    })
    const staleHidden = await handleApi(new Request(origin + '/api/avatar', { headers: authHeaders }), ns)
    assert.equal(staleHidden.status, 200)
    assert.deepEqual(await staleHidden.json(), { box: null, version: 1, generation: 0 })

    await ns.getByName('avatar:' + vaultId).execute({ op: 'avatar-retire-legacy' })
    const afterRetire = await handleApi(new Request(origin + '/api/avatar', { headers: authHeaders }), ns)
    assert.deepEqual(await afterRetire.json(), { box: null, version: 0, generation: 0 })

    // 5. PUT valid zero-metadata encrypted avatar v0 -> v1
    const box1 = await sealRecord(
      master,
      buildPaddedAvatarPayload(toDataUrl('image/webp', makeWebpBytes()), 'image/webp', 32, 1700000000000),
      { vault: vaultId, generation: 1, record: 'avatar', version: 1 },
    )
    const put1 = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ box: box1, version: 0, generation: 1 }),
      }),
      ns,
    )
    assert.equal(put1.status, 200)
    const saved1 = (await put1.json()) as Record<string, unknown>
    assert.deepEqual(saved1, { version: 1, generation: 1 })

    // 6. avatar-retire-legacy must NOT delete sealed (generation >= 1) avatar
    await ns.getByName('avatar:' + vaultId).execute({ op: 'avatar-retire-legacy' })
    const read1 = await handleApi(new Request(origin + '/api/avatar', { headers: authHeaders }), ns)
    assert.equal(read1.status, 200)
    const readBody = (await read1.json()) as Record<string, unknown>
    assert.deepEqual(readBody, { box: box1, version: 1, generation: 1 })

    // 7. Idempotent retry with identical (version: 0, box1) succeeds
    const retry1 = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ box: box1, version: 0, generation: 1 }),
      }),
      ns,
    )
    assert.equal(retry1.status, 200)

    // 8. Conflicting CAS write at stale version 0 with different ciphertext -> 409
    const box2 = await sealRecord(
      master,
      buildPaddedAvatarPayload(toDataUrl('image/jpeg', makeJpegBytes()), 'image/jpeg', 24, 1700000000001),
      { vault: vaultId, generation: 1, record: 'avatar', version: 2 },
    )
    const conflict = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ box: box2, version: 0, generation: 1 }),
      }),
      ns,
    )
    assert.equal(conflict.status, 409)

    // 9. Reject wrong generation, unexpected plaintext metadata fields, prototype pollution, malformed Content-Length, oversized
    const badGen = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ box: box2, version: 1, generation: 99 }),
      }),
      ns,
    )
    assert.equal(badGen.status, 400)

    const extraMeta = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ box: box2, version: 1, generation: 1, mime: 'image/webp', bytes: 24 }),
      }),
      ns,
    )
    assert.equal(extraMeta.status, 400)

    const protoPollute = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: `{"__proto__":{"admin":true},"box":"${box2}","version":1,"generation":1}`,
      }),
      ns,
    )
    assert.equal(protoPollute.status, 400)

    const badLength = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json', 'Content-Length': '-10' },
        body: JSON.stringify({ box: box2, version: 1, generation: 1 }),
      }),
      ns,
    )
    assert.equal(badLength.status, 400)

    const tooLarge = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json', 'Content-Length': '300000' },
        body: JSON.stringify({ box: box2, version: 1, generation: 1 }),
      }),
      ns,
    )
    assert.equal(tooLarge.status, 413)

    // 10. DELETE /api/avatar removes avatar, then re-PUT succeeds at version 0
    const delAvatar = await handleApi(
      new Request(origin + '/api/avatar', { method: 'DELETE', headers: authHeaders }),
      ns,
    )
    assert.equal(delAvatar.status, 200)
    const afterDel = await handleApi(new Request(origin + '/api/avatar', { headers: authHeaders }), ns)
    assert.deepEqual(await afterDel.json(), { box: null, version: 0, generation: 0 })

    const rePut = await handleApi(
      new Request(origin + '/api/avatar', {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ box: box1, version: 0, generation: 1 }),
      }),
      ns,
    )
    assert.equal(rePut.status, 200)

    // 11. Account deletion purges avatar:<vaultId> DO completely
    const delAccount = await handleApi(
      new Request(origin + '/api/auth/delete', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, proof: loginProof }),
      }),
      ns,
    )
    assert.equal(delAccount.status, 200)
    const avatarRowAfterDelete = await ns.getByName('avatar:' + vaultId).execute({ op: 'avatar-read' })
    assert.equal(avatarRowAfterDelete, null)
  } finally {
    destroyMaster(master)
    close()
  }
})

test('API boundary blocks same-site cross-subdomain calls, disallowed Sec-Fetch-Dest, and rate-limits OAuth callback', async () => {
  const { ns, close } = makeMemoryNamespace()
  try {
    // Same-site subdomain (e.g. another *.rhee.life site) must be blocked on GET/POST APIs
    const sameSite = await handleApi(
      new Request(origin + '/api/auth/status', {
        headers: { 'Sec-Fetch-Site': 'same-site', 'Sec-Fetch-Dest': 'empty' },
      }),
      ns,
    )
    assert.equal(sameSite.status, 403)

    // Navigation / image element targeting JSON API must be blocked
    const destImg = await handleApi(
      new Request(origin + '/api/avatar', {
        headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'image' },
      }),
      ns,
    )
    assert.equal(destImg.status, 403)

    const destDoc = await handleApi(
      new Request(origin + '/api/auth/status', {
        headers: { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'document' },
      }),
      ns,
    )
    assert.equal(destDoc.status, 403)

    // OAuth callback is rate-limited with scoped key cb:<ip>
    let capturedKey = ''
    const deniedLimiter = {
      async limit({ key }: { key: string }) {
        capturedKey = key
        return { success: false }
      },
    }
    const cbLimited = await handleApi(
      new Request(origin + '/api/auth/google/callback?state=x&code=y', {
        headers: { 'CF-Connecting-IP': '203.0.113.9' },
      }),
      ns,
      deniedLimiter,
    )
    assert.equal(cbLimited.status, 429)
    assert.equal(capturedKey, 'cb:203.0.113.9')
  } finally {
    close()
  }
})

test('protectResponse sets COOP, CORP, X-Permitted-Cross-Domain-Policies, and Origin-Agent-Cluster; preflight blocks DOM XSS sinks', () => {
  const res = protectResponse(new Response('ok'), new Request(origin + '/api/avatar'))
  assert.equal(res.headers.get('Cross-Origin-Opener-Policy'), 'same-origin')
  assert.equal(res.headers.get('Cross-Origin-Resource-Policy'), 'same-origin')
  assert.equal(res.headers.get('X-Permitted-Cross-Domain-Policies'), 'none')
  assert.equal(res.headers.get('Origin-Agent-Cluster'), '?1')

  assert.throws(() => checkSinks('eval("alert(1)")', 'test.ts'), /eval/)
  assert.throws(() => checkSinks('new Function("return 1")', 'test.ts'), /Function/)
  assert.throws(() => checkSinks('el.innerHTML = userInput', 'test.ts'), /innerHTML/)
  assert.throws(() => checkSinks('document.write(x)', 'test.ts'), /document\.write/)
  assert.throws(() => checkSinks('const href = "javascript:alert(1)"', 'test.ts'), /javascript-url/)
  assert.doesNotThrow(() => checkSinks('const safe = "https://adieu2026.rhee.life"', 'test.ts'))
})
