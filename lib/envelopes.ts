// Browser-only v2 envelopes. Every key, record and capability has a separate
// domain. No network, storage, serialization of key handles or legacy fallback.
export type VaultContext = Readonly<{ vault: string; generation: number }>;
export type WrapContext = VaultContext & Readonly<{
  kind: "passkey" | "recovery";
  credential: string;
  salt: string;
}>;
export type RecordContext = VaultContext & Readonly<{
  record: "diary" | "ring" | "owner" | "avatar";
  version: number;
}>;

declare const handle: unique symbol;
export type Master = { readonly [handle]: true };

type Bytes = Uint8Array<ArrayBuffer>;
type MasterState = { root: CryptoKey; memoryKey: CryptoKey; iv: Bytes; copy: ArrayBuffer };
const opened = new WeakMap<Master, MasterState>();
const utf8 = new TextEncoder();
const aes = { name: "AES-GCM", length: 256 };
const format = 2;
const keyBytes = 32;
const ivBytes = 12;
const tagBytes = 16;
const headerBytes = 2 + keyBytes; // format, type, fresh derivation salt
const envelopeBytes = headerBytes + ivBytes + keyBytes + tagBytes;
const recordOverhead = envelopeBytes + ivBytes + tagBytes;
const maxPlaintext = 1_400_000;
const maxAvatarPlaintext = 180_000;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const codePrefix = "AD26R-";
const invalid = "열쇠가 맞지 않거나 보관함 자료가 손상되었어요";

function check(ok: boolean): asserts ok {
  if (!ok) throw new Error(invalid);
}

function random(length: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(length));
}

function combine(...parts: Bytes[]): Bytes {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function encode(input: Bytes): string {
  let binary = "";
  for (let offset = 0; offset < input.length; offset += 16384) {
    binary += String.fromCharCode(...input.subarray(offset, offset + 16384));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function canonical(text: string, minBytes: number, maxBytes = minBytes) {
  check(typeof text === "string" && text.length >= Math.ceil(minBytes * 4 / 3) &&
    text.length <= Math.ceil(maxBytes * 4 / 3) && !/[^A-Za-z0-9_-]/.test(text));
  // Reject aliases with non-zero unused bits. atob alone silently accepts them.
  const rest = text.length % 4;
  const last = alphabet.indexOf(text[text.length - 1]);
  check(rest === 0 || (rest === 2 && !(last & 15)) || (rest === 3 && !(last & 3)));
  return text;
}

function decode(text: string, min: number, max = min): Bytes {
  canonical(text, min, max);
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const result = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; ++i) result[i] = binary.charCodeAt(i);
  return result;
}

function positive(n: number) {
  check(Number.isSafeInteger(n) && n > 0);
  return n;
}

// UTF-8 JSON tuples have fixed field order and bounded ASCII identifiers.
// Never authenticate arbitrary objects or depend on caller property order.
type Binding = ReadonlyArray<string | number>;
function label(purpose: string, binding: Binding): Bytes {
  return utf8.encode(JSON.stringify(["adieu", format, purpose, ...binding]));
}

function vaultBinding(ctx: VaultContext) {
  return [canonical(ctx.vault, keyBytes), positive(ctx.generation)] as const;
}

function wrapBinding(ctx: WrapContext) {
  const { kind, credential, salt } = ctx;
  check(kind === "passkey" || kind === "recovery");
  const id = kind === "passkey" ? canonical(credential, 1, 1023) : canonical(credential, keyBytes);
  const type = kind === "passkey" ? 1 : 2;
  return { type, salt: decode(salt, keyBytes), binding: [...vaultBinding(ctx), type, kind, id, salt] };
}

function recordBinding(ctx: RecordContext) {
  const { record, version } = ctx;
  check(record === "diary" || record === "ring" || record === "owner" || record === "avatar");
  const type = record === "diary" ? 3 : record === "ring" ? 4 : record === "owner" ? 5 : 6;
  const limit = record === "avatar" ? maxAvatarPlaintext : maxPlaintext;
  return { type, limit, binding: [...vaultBinding(ctx), type, record, positive(version)] };
}

function gcm(iv: Bytes, purpose: string, binding: Binding) {
  return { name: "AES-GCM", iv, tagLength: 128, additionalData: label(purpose, binding) };
}

function hkdf(salt: Bytes, purpose: string, binding: Binding) {
  return { name: "HKDF", hash: "SHA-256", salt, info: label(purpose, binding) };
}

function access(master: Master) {
  const state = opened.get(master);
  if (!state) throw new Error("보관함을 다시 열어 주세요");
  return state;
}

// The non-extractable HKDF key handles routine operations. For enrolling a
// second credential, retain a sealed, tab-local copy under a one-use RAM key.
// The extra layer only limits raw-byte lifetime. It does not protect from XSS.
async function hold(secret: Bytes): Promise<Master> {
  try {
    check(secret.length === keyBytes);
    const root = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey", "deriveBits"]);
    const memoryKey = await crypto.subtle.generateKey(aes, false, ["encrypt", "decrypt"]);
    const iv = random(ivBytes);
    const copy = await crypto.subtle.encrypt(gcm(iv, "memory", []), memoryKey, secret);
    const master = Object.freeze(Object.create(null)) as Master;
    opened.set(master, { root, memoryKey, iv, copy });
    return master;
  } finally {
    secret.fill(0);
  }
}

export async function createMaster(): Promise<Master> {
  return hold(random(keyBytes));
}

export function destroyMaster(master: Master): void {
  opened.delete(master);
}

export function generateRecovery(): string {
  const secret = random(keyBytes);
  try {
    return codePrefix + encode(secret);
  } finally {
    secret.fill(0);
  }
}

export function parseRecovery(code: string): Bytes {
  try {
    const input = code.trim();
    check(input.startsWith(codePrefix));
    return decode(input.slice(codePrefix.length), keyBytes);
  } catch {
    throw new Error("복구 코드 전체를 그대로 입력해 주세요");
  }
}

// This is a replayable, vault-generation-scoped authorization capability.
// Transmit only over authenticated TLS. The server should store a hash only.
export async function authorizationProof(master: Master, ctx: VaultContext): Promise<string> {
  const { root } = access(master);
  const binding = vaultBinding(ctx);
  const params = hkdf(decode(binding[0], keyBytes), "authorize", binding);
  const token = new Uint8Array(await crypto.subtle.deriveBits(params, root, 256));
  try {
    return encode(token);
  } finally {
    token.fill(0);
  }
}

async function credentialKey(material: Uint8Array, salt: Bytes, binding: Binding, usage: "encrypt" | "decrypt") {
  check(material instanceof Uint8Array && material.length === keyBytes);
  // Never erase the caller's buffer. Copy synchronously before the first await.
  const local = new Uint8Array(material);
  try {
    const input = await crypto.subtle.importKey("raw", local, "HKDF", false, ["deriveKey"]);
    // WebAuthn credential IDs can exceed the 1024-byte limit that some HKDF
    // implementations impose on info. Hash the entire canonical tuple for all
    // credential lengths. The AES-GCM AAD still contains the full identifier.
    const info = await crypto.subtle.digest("SHA-256", label("credential-key", binding));
    return await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info }, input, aes, false, [usage]);
  } finally {
    local.fill(0);
  }
}

export async function wrapMaster(master: Master, material: Uint8Array, ctx: WrapContext): Promise<string> {
  const state = access(master);
  const { type, binding, salt } = wrapBinding(ctx);
  const nonce = random(keyBytes);
  const iv = random(ivBytes);
  const fields = [...binding, encode(nonce)];
  const key = await credentialKey(material, salt, fields, "encrypt");
  const raw = new Uint8Array(await crypto.subtle.decrypt(gcm(state.iv, "memory", []), state.memoryKey, state.copy));
  try {
    const wrapped = await crypto.subtle.encrypt(gcm(iv, "master", fields), key, raw);
    return encode(combine(Uint8Array.of(format, type), nonce, iv, new Uint8Array(wrapped)));
  } finally {
    raw.fill(0);
  }
}

export async function unwrapMaster(box: string, material: Uint8Array, ctx: WrapContext): Promise<Master> {
  try {
    const { type, binding, salt } = wrapBinding(ctx);
    const raw = decode(box, envelopeBytes);
    check(raw[0] === format && raw[1] === type);
    const fields = [...binding, encode(raw.subarray(2, headerBytes))];
    const key = await credentialKey(material, salt, fields, "decrypt");
    const iv = raw.subarray(headerBytes, headerBytes + ivBytes);
    const secret = await crypto.subtle.decrypt(gcm(iv, "master", fields), key, raw.subarray(headerBytes + ivBytes));
    return await hold(new Uint8Array(secret));
  } catch {
    throw new Error(invalid);
  }
}

function recordKey(root: CryptoKey, salt: Bytes, binding: Binding, usage: "wrapKey" | "unwrapKey") {
  return crypto.subtle.deriveKey(hkdf(salt, "record-key", binding), root, aes, false, [usage]);
}

export async function sealRecord(master: Master, data: unknown, ctx: RecordContext): Promise<string> {
  const { root } = access(master);
  const { type, limit, binding } = recordBinding(ctx);
  let json: string | undefined;
  try {
    json = JSON.stringify(data);
  } catch {
    throw new Error("기록을 저장 가능한 형식으로 바꾸지 못했어요");
  }
  if (json === undefined) throw new Error("저장할 기록이 없어요");
  const plain = utf8.encode(json);
  try {
    if (plain.length > limit) throw new Error("기록이 너무 커요. 사진이나 일정 수를 줄여 주세요");
    const salt = random(keyBytes);
    const keyIV = random(ivBytes);
    const dataIV = random(ivBytes);
    const fields = [...binding, encode(salt)];
    const key = await recordKey(root, salt, binding, "wrapKey");
    // Web Crypto needs a temporarily extractable key to wrap it. Do not export
    // the DEK through JavaScript. A new DEK is generated for every save.
    const dek = await crypto.subtle.generateKey(aes, true, ["encrypt"]);
    const wrapped = await crypto.subtle.wrapKey("raw", dek, key, gcm(keyIV, "dek", fields));
    const encrypted = await crypto.subtle.encrypt(gcm(dataIV, "data", fields), dek, plain);
    return encode(combine(Uint8Array.of(format, type), salt, keyIV, new Uint8Array(wrapped), dataIV, new Uint8Array(encrypted)));
  } finally {
    plain.fill(0);
  }
}

export async function openRecord<T>(master: Master, box: string, ctx: RecordContext): Promise<T> {
  const { root } = access(master);
  try {
    const { type, limit, binding } = recordBinding(ctx);
    const raw = decode(box, recordOverhead + 1, recordOverhead + limit);
    check(raw[0] === format && raw[1] === type);
    const salt = raw.subarray(2, headerBytes);
    const fields = [...binding, encode(salt)];
    const key = await recordKey(root, salt, binding, "unwrapKey");
    const keyIV = raw.subarray(headerBytes, headerBytes + ivBytes);
    const wrapped = raw.subarray(headerBytes + ivBytes, envelopeBytes);
    const dek = await crypto.subtle.unwrapKey("raw", wrapped, key, gcm(keyIV, "dek", fields), aes, false, ["decrypt"]);
    const dataIV = raw.subarray(envelopeBytes, envelopeBytes + ivBytes);
    const plain = new Uint8Array(await crypto.subtle.decrypt(gcm(dataIV, "data", fields), dek, raw.subarray(envelopeBytes + ivBytes)));
    try {
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plain)) as T;
    } finally {
      plain.fill(0);
    }
  } catch {
    throw new Error(invalid);
  }
}
