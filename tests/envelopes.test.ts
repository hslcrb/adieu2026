import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  authorizationProof, createMaster, destroyMaster, generateRecovery, openRecord, parseRecovery,
  sealRecord, unwrapMaster, wrapMaster, type Master, type WrapContext, type RecordContext,
} from "../lib/envelopes";

const id = (size = 32) => randomBytes(size).toString("base64url");
const prf = () => crypto.getRandomValues(new Uint8Array(32));
const vault = id();
const generation = 1;
const passkey: WrapContext = { vault, generation, kind: "passkey", credential: id(72), salt: id() };
const diary: RecordContext = { vault, generation, record: "diary", version: 3 };
const data = { weather: "눈이 오던 밤 ❄", words: ["여름", "겨울"], status: { count: 2 } };
const corrupt = (text: string, offset: number) => {
  const bytes = Buffer.from(text, "base64url");
  bytes[offset] ^= 1;
  return bytes.toString("base64url");
};

test("second passkey and recovery can independently open the same master and unchanged records", async () => {
  const master = await createMaster();
  const box = await sealRecord(master, data, diary);
  const first = prf();
  const second = prf();
  const next = { ...passkey, salt: id(), credential: id(1023) };
  const recovery = { ...passkey, kind: "recovery" as const, salt: id(), credential: id() };
  const code = generateRecovery();
  assert.match(code, /^AD26R-[\w-]{43}$/);
  assert.notEqual(generateRecovery(), code);
  const token = await authorizationProof(master, diary);
  const primary = await wrapMaster(master, first, passkey);
  const fromPrimary = await unwrapMaster(primary, first, passkey);
  const backup = await wrapMaster(fromPrimary, second, next);
  const emergency = await wrapMaster(fromPrimary, parseRecovery(code), recovery);
  destroyMaster(master);
  destroyMaster(fromPrimary);
  const fromBackup = await unwrapMaster(backup, second, next);
  const fromRecovery = await unwrapMaster(emergency, parseRecovery(" " + code + "\n"), recovery);
  for (const restored of [fromBackup, fromRecovery]) {
    assert.equal(await authorizationProof(restored, diary), token);
    assert.deepEqual(await openRecord(restored, box, diary), data);
  }
  await assert.rejects(unwrapMaster(emergency, parseRecovery(generateRecovery()), recovery));
  await assert.rejects(unwrapMaster(backup, first, next));
  await assert.rejects(unwrapMaster(primary, second, passkey));
});

test("AAD binds credential ID, salt, unlock method, generation and vault even for identical material", async () => {
  const master = await createMaster();
  const material = prf();
  const ctx = { ...passkey, credential: id() };
  const box = await wrapMaster(master, material, ctx);
  const recovery = { ...ctx, kind: "recovery" as const };
  const bytes = Buffer.from(box, "base64url");
  bytes[1] = 2;
  await assert.rejects(unwrapMaster(bytes.toString("base64url"), material, recovery));
  for (const changed of [
    { ...ctx, salt: id() }, { ...ctx, credential: id() }, recovery,
    { ...ctx, generation: 2 }, { ...ctx, vault: id() },
  ]) await assert.rejects(unwrapMaster(box, material, changed));
  const reordered = { kind: ctx.kind, salt: ctx.salt, generation, credential: ctx.credential, vault };
  assert.equal(await authorizationProof(await unwrapMaster(box, material, reordered), diary),
    await authorizationProof(master, diary));
});

test("diary, mailbox private key and owner record never substitute for one another", async () => {
  const master = await createMaster();
  const records = ["diary", "ring", "owner"] as const;
  for (const record of records) {
    const ctx = { ...diary, record };
    const box = await sealRecord(master, data, ctx);
    const bytes = Buffer.from(box, "base64url");
    assert.equal(bytes[0], 2);
    assert.equal(bytes[1], records.indexOf(record) + 3);
    assert.deepEqual(await openRecord(master, box, { version: 3, generation, vault, record }), data);
    for (const changed of [{ ...ctx, generation: 2 }, { ...ctx, vault: id() }, { ...ctx, version: 4 }]) {
      await assert.rejects(openRecord(master, box, changed));
    }
    for (const other of records) {
      if (other === record) continue;
      bytes[1] = records.indexOf(other) + 3;
      await assert.rejects(openRecord(master, bytes.toString("base64url"), { ...ctx, record: other }));
    }
  }
});

test("same-version retries independently randomize salts, IVs, wrapped keys and data", async () => {
  const master = await createMaster();
  const secret = prf();
  const boxes = await Promise.all(Array.from({ length: 12 }, () => sealRecord(master, data, diary)));
  const keys = await Promise.all(Array.from({ length: 12 }, () => wrapMaster(master, secret, passkey)));
  const unique = (boxes: string[], start: number, end?: number) =>
    new Set(boxes.map(b => Buffer.from(b, "base64url").subarray(start, end).toString("hex"))).size;
  for (const group of [boxes, keys]) {
    assert.equal(unique(group, 2, 34), group.length);
    assert.equal(unique(group, 34, 46), group.length);
    assert.equal(unique(group, 46, 94), group.length);
  }
  assert.equal(unique(boxes, 94, 106), boxes.length);
  assert.equal(unique(boxes, 106), boxes.length);
  const a = Buffer.from(boxes[0], "base64url");
  const b = Buffer.from(boxes[1], "base64url");
  const spliced = Buffer.concat([a.subarray(0, 94), b.subarray(94)]).toString("base64url");
  await assert.rejects(openRecord(master, spliced, diary));
});

test("tampering with either header, every salt, IV, key, payload or tag fails closed", async () => {
  const master = await createMaster();
  const material = prf();
  const key = await wrapMaster(master, material, passkey);
  const record = await sealRecord(master, data, diary);
  for (const offset of [0, 1, 2, 33, 34, 45, 46, 77, 78, 93]) {
    await assert.rejects(unwrapMaster(corrupt(key, offset), material, passkey));
    await assert.rejects(openRecord(master, corrupt(record, offset), diary));
  }
  for (const offset of [94, 105, 106, Buffer.from(record, "base64url").length - 1]) {
    await assert.rejects(openRecord(master, corrupt(record, offset), diary));
  }
  for (const fail of ["", key + "=", key.slice(0, -1), key + "\n", record]) {
    await assert.rejects(unwrapMaster(fail, material, passkey));
  }
  for (const fail of ["", key, record + "=", record.slice(0, -1), "x".repeat(1_866_831)]) {
    await assert.rejects(openRecord(master, fail, diary));
  }
});

test("authorization capabilities are domain separated, scoped and unusable as KEKs", async () => {
  const master = await createMaster();
  const secret = prf();
  const box = await wrapMaster(master, secret, passkey);
  const token = await authorizationProof(master, diary);
  assert.match(token, /^[\w-]{43}$/);
  assert.notEqual(await authorizationProof(master, { vault: id(), generation }), token);
  assert.notEqual(await authorizationProof(master, { vault, generation: 2 }), token);
  assert.notEqual(await authorizationProof(await createMaster(), diary), token);
  await assert.rejects(unwrapMaster(box, Buffer.from(token, "base64url"), passkey));
  assert.equal(JSON.stringify(master), "{}");
  assert.deepEqual(Reflect.ownKeys(master), []);
  await assert.rejects(authorizationProof(structuredClone(master), diary));
  await assert.rejects(authorizationProof({} as Master, diary));
  destroyMaster(master);
  destroyMaster(master);
  await assert.rejects(authorizationProof(master, diary));
  await assert.rejects(wrapMaster(master, secret, passkey));
  await assert.rejects(sealRecord(master, data, diary));
  assert.equal(await authorizationProof(await unwrapMaster(box, secret, passkey), diary), token);
});

test("re-encrypting under a fresh VMK and DEK isolates both generations", async () => {
  const old = await createMaster();
  const next = await createMaster();
  const original = await sealRecord(old, data, diary);
  const updated = { ...diary, generation: 2, version: 1 };
  const migrated = await sealRecord(next, await openRecord(old, original, diary), updated);
  assert.deepEqual(await openRecord(next, migrated, updated), data);
  await assert.rejects(openRecord(old, migrated, updated));
  await assert.rejects(openRecord(next, original, diary));
  await assert.rejects(openRecord(next, migrated, diary));
  assert.deepEqual(await openRecord(old, original, diary), data);
});

test("length limits are measured in UTF-8 including JSON framing", async () => {
  const master = await createMaster();
  const key = await wrapMaster(master, prf(), passkey);
  assert.equal(key.length, 126);
  assert.match(key, /^[\w-]+$/);
  const minimal = await sealRecord(master, 0, diary);
  assert.equal(minimal.length, 164);
  assert.equal(await openRecord(master, minimal, diary), 0);
  const largest = "눈".repeat(466666);
  const full = await sealRecord(master, largest, diary);
  assert.equal(full.length, 1_866_830);
  assert.equal(await openRecord(master, full, diary), largest);
  await assert.rejects(sealRecord(master, largest + "a", diary), /너무 커요/);
  await assert.rejects(sealRecord(master, undefined, diary));
  await assert.rejects(sealRecord(master, 1n, diary));
  const circular: unknown[] = [];
  circular.push(circular);
  await assert.rejects(sealRecord(master, circular, diary));
});

test("bad lengths, type confusion, noncanonical identifiers and padding aliases are rejected", async () => {
  const master = await createMaster();
  const secret = prf();
  for (const material of [new Uint8Array(0), randomBytes(31), randomBytes(33)]) {
    await assert.rejects(wrapMaster(master, material, passkey));
  }
  const bad = "A".repeat(42) + "B";
  for (const code of ["x", "AD26-" + id(), "AD26R-" + bad, "AD26R-" + id() + "=", "AD26R-" + id(31)]) {
    assert.throws(() => parseRecovery(code));
  }
  for (const ctx of [
    { ...passkey, credential: "" }, { ...passkey, credential: id(1024) },
    { ...passkey, credential: "x" }, { ...passkey, kind: "recovery" as const },
    { ...passkey, salt: bad }, { ...passkey, salt: id(31) }, { ...passkey, vault: bad },
    { ...passkey, kind: "other" as "recovery" },
  ]) await assert.rejects(wrapMaster(master, secret, ctx));
  for (const n of [0, -1, 1.2, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, "1" as unknown as number]) {
    await assert.rejects(wrapMaster(master, secret, { ...passkey, generation: n }));
    await assert.rejects(sealRecord(master, data, { ...diary, version: n }));
    await assert.rejects(authorizationProof(master, { vault, generation: n }));
  }
  await assert.rejects(sealRecord(master, data, { ...diary, record: "unknown" as "diary" }));
  const key = await wrapMaster(master, secret, passkey);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const alias = key.slice(0,-1) + alphabet[alphabet.indexOf(key.at(-1)!) + 1];
  assert.deepEqual(Buffer.from(key, "base64url"), Buffer.from(alias, "base64url"));
  await assert.rejects(unwrapMaster(alias, secret, passkey));
});

test("fixed v2 wire format interoperates with independent Node HKDF and AES-GCM operations", async () => {
  const fixed = (byte: number, n = 32) => Buffer.alloc(n, byte);
  const context = { vault: fixed(1).toString("base64url"), generation: 7, credential: "AQ",
    salt: fixed(2).toString("base64url"), kind: "passkey" as const };
  const label = (purpose: string, ...fields: (string|number)[]) =>
    Buffer.from(JSON.stringify(["adieu", 2, purpose, context.vault, 7, ...fields]));
  const nonce = fixed(3);
  const iv = fixed(4, 12);
  const input = fixed(5);
  const raw = fixed(6);
  const args = [1, "passkey", "AQ", context.salt, nonce.toString("base64url")];
  const info = createHash("sha256").update(label("credential-key", ...args)).digest();
  const kek = hkdfSync("sha256", input, fixed(2), info, 32);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(kek), iv);
  cipher.setAAD(label("master", ...args));
  const box = Buffer.concat([Buffer.from([2,1]), nonce, iv, cipher.update(raw), cipher.final(), cipher.getAuthTag()]);
  const master = await unwrapMaster(box.toString("base64url"), input, context);
  const expected = hkdfSync("sha256", raw, fixed(1), label("authorize"), 32);
  assert.equal(await authorizationProof(master, context), Buffer.from(expected).toString("base64url"));
  const record = { vault: context.vault, generation: 7, record: "owner" as const, version: 4 };
  const bytes = Buffer.from(await sealRecord(master, data, record), "base64url");
  const fields = [5, "owner", 4];
  const salt = bytes.subarray(2,34);
  const wk = hkdfSync("sha256", raw, salt, label("record-key", ...fields), 32);
  const unwrap = createDecipheriv("aes-256-gcm", Buffer.from(wk), bytes.subarray(34,46));
  unwrap.setAAD(label("dek", ...fields, salt.toString("base64url")));
  unwrap.setAuthTag(bytes.subarray(78,94));
  const dek = Buffer.concat([unwrap.update(bytes.subarray(46,78)), unwrap.final()]);
  const open = createDecipheriv("aes-256-gcm", dek, bytes.subarray(94,106));
  open.setAAD(label("data", ...fields, salt.toString("base64url")));
  open.setAuthTag(bytes.subarray(-16));
  const json = Buffer.concat([open.update(bytes.subarray(106,-16)), open.final()]);
  assert.deepEqual(JSON.parse(json.toString("utf8")), data);
});
