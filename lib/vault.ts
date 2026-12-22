import { openRecord, sealRecord } from "./envelopes";
import { memoryCall, keySession, forgetMemory, lockEpoch, MemoryError } from "./memory-session";
import type { MemoryRead } from "./memory-types";
// Browser encryption. The authenticated server is the source of truth.
export type Share = { id: string; key: string; version: number };
export type GifticonAttachment = { image: string; title?: string; brand?: string };
export type Letter = { from: string; body: string; gifticon?: GifticonAttachment; mood?: string };
export type InboxLetter = Letter & { id: string; createdAt: number; unreadable?: boolean; deliverAt?: number };
export type VaultState<T> = {
  data: T | null;
  version: number;
  offline: boolean;
  pending: boolean;
  conflict: boolean;
};
type RecordBox = { box: string; version: number };
type Cache = RecordBox & { pending: boolean };
type Owner = { id: string; token: string; key: Uint8Array<ArrayBuffer> };
type Ring = { privateKey: JsonWebKey; publicKey: string };
type Bytes = Uint8Array<ArrayBuffer>;

const utf8 = new TextEncoder();
const rootKey = "adieu:v1:root";
const ecdh = { name: "ECDH", namedCurve: "P-256" };
const secretFormat = /^[\w-]{43}$/;
const publicFormat = /^[\w-]{43}\.[\w-]{87}$/;
const damaged = "키가 맞지 않거나 기록이 손상되어 열 수 없어요";
let sessionRoot: string | undefined;

function random(length: number) {
  return crypto.getRandomValues(new Uint8Array(length));
}

function join(a: Bytes, b: Bytes) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

function encode(bytes: Bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decode(input: string) {
  const text = atob(input.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function validateSecret(key: string) {
  if (!secretFormat.test(key) || encode(decode(key)) !== key) throw new Error(damaged);
}

// A previous release stored a wrapped key locally. Read it only for an
// existing matching Google identity. New accounts never create device keys.
async function oldDeviceKey() {
  return new Promise<CryptoKey | undefined>((resolve, reject) => {
    const request = indexedDB.open("adieu:v1", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("keys")) {
        db.close();
        resolve(undefined);
        return;
      }
      const get = db.transaction("keys", "readonly").objectStore("keys").get("device");
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => reject(get.error);
      db.close();
    };
  });
}
export async function legacyFor(member?: string) {
  if (!member) return;
  try {
    const old = localStorage.getItem(rootKey);
    if (!old) return;
    const device = await oldDeviceKey();
    if (!device) return;
    const wrapped = decode(old);
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: wrapped.subarray(0, 12),
        additionalData: utf8.encode(rootKey),
      },
      device,
      wrapped.subarray(12),
    );
    const secret = encode(new Uint8Array(plain));
    if ((await owner("vault", secret)).id === member) return secret;
  } catch {
    /* A blocked storage API must not prevent account access. */
  }
}

async function root() {
  const active = keySession();
  if (active) return active.owner;
  if (!sessionRoot) throw new Error("Google 계정으로 로그인해 주세요");
  return sessionRoot;
}

export async function avatarCredentials() {
  const active = keySession();
  if (active) {
    return {
      mode: "sealed" as const,
      session: active,
    };
  }
  if (!sessionRoot) throw new Error("Google 계정으로 로그인해 주세요");
  const access = await owner("vault", sessionRoot);
  const key = await derive(decode(sessionRoot), "key/avatar");
  return {
    mode: "legacy" as const,
    id: access.id,
    token: access.token,
    key,
  };
}

export async function useSessionKey(secret: string, expected: string) {
  forgetMemory();
  validateSecret(secret);
  const access = await owner("vault", secret);
  if (access.id !== expected) throw new Error(damaged);
  if (sessionRoot !== secret) drafts.clear();
  sessionRoot = secret;
  try {
    const old = localStorage.getItem(cacheKey(access));
    if (old) {
      const record = JSON.parse(old) as Cache;
      if (record.pending && !drafts.has(access.id)) {
        await unsealVault(access, record);
        drafts.set(access.id, record);
      }
    }
  } catch {
    /* Never delete an unreadable legacy draft. */
  }
}
async function derive(secret: Bytes, label: string) {
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: utf8.encode("adieu:v1"),
        info: utf8.encode(label),
      },
      material,
      256,
    ),
  );
}

async function owner(kind: "vault" | "keyring" | "share", secret: string, shareKey?: string): Promise<Owner> {
  const token = encode(await derive(decode(secret), "owner/" + kind + "/" + (shareKey ?? "")));
  const digest = await crypto.subtle.digest("SHA-256", utf8.encode("adieu:v1/" + kind + "/" + token));
  const key = shareKey ? decode(shareKey) : await derive(decode(secret), "key/" + kind);
  return { token, id: encode(new Uint8Array(digest)), key };
}

async function seal(data: unknown, key: Bytes, context: string) {
  const plain = utf8.encode(JSON.stringify(data));
  if (plain.length > 1_400_000) throw new Error("기록이 너무 커요. 사진이나 일정 수를 줄여 주세요");
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const iv = random(12);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: utf8.encode("adieu:v1/" + context),
    },
    aes,
    plain,
  );
  return join(iv, new Uint8Array(encrypted));
}

async function open<T>(box: Bytes, key: Bytes, context: string): Promise<T> {
  try {
    const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: box.subarray(0, 12),
        additionalData: utf8.encode("adieu:v1/" + context),
      },
      aes,
      box.subarray(12),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error(damaged);
  }
}

export class VaultConflictError extends Error {
  constructor() {
    super("다른 기기에서도 기록을 바꿨어요. 어느 기록을 남길지 선택해 주세요");
  }
}

class OfflineError extends Error {
  constructor() {
    super("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요");
  }
}

async function api<T>(path: string, token?: string, method = "GET", body?: object): Promise<T> {
  const headers = new Headers();
  const active = keySession();
  if (active && !(method === "GET" && path.startsWith("share/"))) headers.set("X-Adieu-Unlock", active.proof);
  if (token) headers.set("Authorization", "Bearer " + token);
  if (body) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch("/api/" + path, {
      method,
      headers,
      body: body && JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      referrerPolicy: "strict-origin",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new OfflineError();
  }
  if (response.status === 401 || (response.status === 403 && path === "vault" && !active)) {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("adieu:session-ended"));
    throw new Error("다시 로그인해 주세요");
  }
  if (response.status === 422 && path.startsWith("mail/"))
    throw new Error("도착 시간이 지났어요. 미래의 시간을 다시 선택해 주세요");
  if (response.status === 403) throw new Error("이 기록을 열 수 없어요. 로그인한 Google 계정을 확인해 주세요");
  if (response.status === 409) throw new VaultConflictError();
  if (response.status === 413) throw new Error("저장할 내용이 너무 커요");
  if (response.status === 429) throw new Error("요청이 많거나 편지함이 가득 찼어요. 잠시 후 다시 시도해 주세요");
  if (response.status === 404 && path.startsWith("share/")) throw new Error("공유가 끝났거나 없는 페이지예요");
  if (response.status >= 500 || !response.headers.get("Content-Type")?.includes("application/json")) {
    throw new OfflineError();
  }
  if (!response.ok) throw new Error("이 요청을 처리하지 못했어요");
  try {
    return await response.json();
  } catch {
    throw new OfflineError();
  }
}

async function fetchBox(path: string, token?: string): Promise<RecordBox | null> {
  if (path === "vault" && keySession()) {
    const session = keySession()!;
    const data = await memoryCall<MemoryRead>("read").catch((e) => {
      if (e instanceof MemoryError && e.issue === "offline") throw new OfflineError();
      throw e;
    });
    if (session !== keySession() || session.generation !== data.generation) throw new MemoryError("locked");
    return { box: data.docs.diary, version: data.docs.version };
  }
  const record = await api<RecordBox>(path, token);
  if (record?.version === 0 && record.box === null) return null;
  if (!record || !Number.isSafeInteger(record.version) || record.version < 1 || typeof record.box !== "string") {
    throw new Error(damaged);
  }
  return record;
}

async function put(path: string, token: string, record: RecordBox) {
  if (path === "vault" && keySession()) {
    const session = keySession()!;
    try {
      const saved = await memoryCall<{ version: number }>("write", {
        generation: session.generation,
        version: record.version - 1,
        box: record.box,
      });
      if (saved.version !== record.version || session !== keySession()) throw new Error(damaged);
    } catch (e) {
      if (e instanceof MemoryError && e.issue === "conflict") throw new VaultConflictError();
      if (e instanceof MemoryError && e.issue === "offline") throw new OfflineError();
      throw e;
    }
    return;
  }
  const result = await api<{ version: number }>(path, token, "PUT", {
    version: record.version - 1,
    box: record.box,
  });
  if (result.version !== record.version) throw new Error(damaged);
}

// Web Locks serialize writes across tabs. The API also enforces compare-and-swap.
let localQueue = Promise.resolve();
async function locked<T>(run: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return await navigator.locks.request(rootKey, run);
  const next = localQueue.then(run);
  localQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function cacheKey(owner: Owner) {
  return "adieu:v1:cache:" + owner.id;
}

// Only keep an in-flight write in RAM. Never mark a change saved before
// the server acknowledges it. A retry reuses its ciphertext and version.
const drafts = new Map<string, Cache>();
function cached(access: Owner) {
  return drafts.get(access.id) ?? null;
}
function cache(access: Owner, record: RecordBox, pending: boolean) {
  if (pending) drafts.set(access.id, { ...record, pending });
  else drafts.delete(access.id);
}
async function finishMigration(access: Owner, acknowledged: RecordBox | null, resolved = false) {
  if (keySession()) return;
  try {
    const old = localStorage.getItem(cacheKey(access));
    if (old) {
      const entry = JSON.parse(old) as Cache;
      if (entry.pending && !resolved && entry.box !== acknowledged?.box) return;
      if (!acknowledged && !resolved) return;
      localStorage.removeItem(cacheKey(access));
    }
    if (localStorage.getItem(rootKey) && (await legacyFor(access.id)) === sessionRoot) {
      localStorage.removeItem(rootKey);
      indexedDB.deleteDatabase("adieu:v1");
    }
  } catch {
    /* Restricted storage is fine on a new browser. */
  }
}
function unsealVault<T>(access: Owner, record: RecordBox) {
  const session = keySession();
  if (session)
    return openRecord<T>(session.master, record.box, {
      vault: session.vault,
      generation: session.generation,
      record: "diary",
      version: record.version,
    });
  return open<T>(decode(record.box), access.key, "vault/" + access.id + "/" + record.version);
}

async function localState<T>(access: Owner, local: Cache | null, conflict = false): Promise<VaultState<T>> {
  return {
    data: local ? await unsealVault<T>(access, local) : null,
    version: local ? local.version - Number(local.pending) : 0,
    offline: true,
    pending: !!local?.pending,
    conflict,
  };
}

async function save<T>(data: T, version: number, access: Owner) {
  const session = keySession();
  let box = session
    ? await sealRecord(session.master, data, {
        vault: session.vault,
        generation: session.generation,
        record: "diary",
        version: version + 1,
      })
    : encode(await seal(data, access.key, "vault/" + access.id + "/" + (version + 1)));
  const draft = cached(access);
  if (draft?.version === version + 1 && JSON.stringify(await unsealVault(access, draft)) === JSON.stringify(data))
    box = draft.box;
  if (session !== keySession()) throw new MemoryError("locked");
  const record = { version: version + 1, box };
  cache(access, record, true);
  try {
    await put("vault", access.token, record);
  } catch (error) {
    if (error instanceof OfflineError) return { version, offline: true };
    throw error;
  }
  if (session !== keySession()) throw new MemoryError("locked");
  cache(access, record, false);
  await finishMigration(access, record, true);
  return { version: version + 1, offline: false };
}

// Start Web Crypto before dropping the master handle. A suspended draft
// stays encrypted in this tab until the same vault is reopened or signed out.
let suspended: Promise<void> | undefined;
let eviction = 0;
export function suspendDraft(value: unknown, version: number): Promise<void> {
  const session = keySession();
  if (!session) return Promise.reject(new MemoryError("locked"));
  const epoch = eviction;
  const sealing = sealRecord(session.master, value, {
    vault: session.vault,
    generation: session.generation,
    record: "diary",
    version: version + 1,
  });
  const identity = owner("vault", session.owner);
  forgetMemory();
  suspended = Promise.all([identity, sealing]).then(([access, box]) => {
    if (epoch === eviction) drafts.set(access.id, { box, version: version + 1, pending: true });
  });
  return suspended;
}
export function readVault<T>(): Promise<VaultState<T>> {
  const epoch = lockEpoch();
  return locked(async () => {
    await suspended?.catch(() => {});
    if (epoch !== lockEpoch()) throw new MemoryError("locked");
    const access = await owner("vault", await root());
    const local = cached(access);
    try {
      let remote = await fetchBox("vault", access.token);
      if (local?.pending && (remote?.version ?? 0) === local.version - 1) {
        await unsealVault(access, local);
        await put("vault", access.token, local);
        remote = local;
      }
      // An in-flight write may already have succeeded with another fresh IV.
      if (local?.pending && remote?.version === local.version && local.box !== remote.box) {
        const [pending, stored] = await Promise.all([unsealVault(access, local), unsealVault(access, remote)]);
        if (JSON.stringify(pending) === JSON.stringify(stored)) cache(access, remote, false);
      }
      if (
        local &&
        cached(access) &&
        (!remote ||
          local.version > remote.version ||
          (local.pending && local.box !== remote.box) ||
          (local.version === remote.version && local.box !== remote.box))
      )
        return localState<T>(access, local, true);
      const data = remote ? await unsealVault<T>(access, remote) : null;
      if (remote) cache(access, remote, false);
      await finishMigration(access, remote);
      return { data, version: remote?.version ?? 0, offline: false, pending: false, conflict: false };
    } catch (error) {
      if (local && (error instanceof OfflineError || error instanceof VaultConflictError)) {
        return localState<T>(access, local, error instanceof VaultConflictError);
      }
      throw error;
    }
  });
}

export function writeVault<T>(data: T, version: number): Promise<{ version: number; offline: boolean }> {
  const epoch = lockEpoch();
  return locked(async () => {
    const access = await owner("vault", await root());
    if (epoch !== lockEpoch()) throw new MemoryError("locked");
    const local = cached(access);
    if (local && local.version - Number(local.pending) !== version) throw new VaultConflictError();
    return save(data, version, access);
  });
}

export function resolveConflict<T>(choice: "local" | "remote"): Promise<VaultState<T>> {
  return locked(async () => {
    const access = await owner("vault", await root());
    const remote = await fetchBox("vault", access.token);
    const local = cached(access);
    if (choice === "local" && local) {
      const data = await unsealVault<T>(access, local);
      const result = await save(data, remote?.version ?? 0, access);
      return { ...result, data, pending: result.offline, conflict: false };
    }
    if (!remote) throw new Error("서버에 보관된 기록이 없어요");
    const data = await unsealVault<T>(access, remote);
    cache(access, remote, false);
    await finishMigration(access, remote, true);
    return { data, version: remote.version, offline: false, pending: false, conflict: false };
  });
}
async function readRing(access: Owner): Promise<Ring | null> {
  const openSession = keySession();
  if (openSession) return openSession.ring;
  const record = await fetchBox("keyring", access.token);
  if (!record) return null;
  return open<Ring>(decode(record.box), access.key, "keyring/" + access.id);
}

async function exportPublic(key: CryptoKey) {
  return new Uint8Array(await crypto.subtle.exportKey("raw", key));
}

async function mailbox(secret: string) {
  const access = await owner("keyring", secret);
  const existing = await readRing(access);
  if (existing) return existing.publicKey;
  const pair = await crypto.subtle.generateKey(ecdh, true, ["deriveBits"]);
  const ring: Ring = {
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
    publicKey: access.id + "." + encode(await exportPublic(pair.publicKey)),
  };
  const box = encode(await seal(ring, access.key, "keyring/" + access.id));
  try {
    await put("keyring", access.token, { box, version: 1 });
    return ring.publicKey;
  } catch (error) {
    // Two devices may initialize the same mailbox concurrently.
    if (error instanceof VaultConflictError) {
      const winner = await readRing(access);
      if (winner) return winner.publicKey;
    }
    throw error;
  }
}

export function saveShare<T>(data: T, previous?: Share): Promise<Share> {
  return locked(async () => {
    const secret = await root();
    const key = previous?.key ?? encode(random(32));
    validateSecret(key);
    const { id, token } = await owner("share", secret, key);
    if (previous && id !== previous.id) throw new Error("이 보관함에서 만든 공유 페이지가 아니에요");
    const version = (previous?.version ?? 0) + 1;
    const publicKey = await mailbox(secret);
    const box = encode(await seal({ data, publicKey }, decode(key), "share/" + id + "/" + version));
    await put("share/" + id, token, { version, box });
    return { id, version, key };
  });
}

export function shareUrl(share: Share, prefix = "/result") {
  return location.origin + prefix.replace(/\/$/, "") + "/" + share.id + "#" + share.key;
}

export async function readShare<T>(id: string, key: string): Promise<{ data: T; publicKey: string }> {
  validateSecret(id);
  validateSecret(key);
  const record = await fetchBox("share/" + id);
  if (!record) throw new Error("공유가 끝났거나 없는 페이지예요");
  const page = await open<{ data: T; publicKey: string }>(
    decode(record.box),
    decode(key),
    "share/" + id + "/" + record.version,
  );
  if (!publicFormat.test(page.publicKey)) throw new Error(damaged);
  return page;
}

export function revokeShare(share: Share): Promise<void> {
  return locked(async () => {
    const { token, id } = await owner("share", await root(), share.key);
    if (id !== share.id) throw new Error("이 보관함에서 만든 공유 페이지가 아니에요");
    await api("share/" + id, token, "DELETE");
  });
}

async function letterKey(privateKey: CryptoKey, publicBytes: Bytes, context: string) {
  const publicKey = await crypto.subtle.importKey("raw", publicBytes, ecdh, false, []);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, privateKey, 256);
  return derive(new Uint8Array(bits), context);
}

const safeGifticonImage = /^data:image\/(jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/;

function validGifticon(gifticon: unknown): gifticon is GifticonAttachment {
  if (!gifticon || typeof gifticon !== "object" || Array.isArray(gifticon)) return false;
  const g = gifticon as Record<string, unknown>;
  return (
    typeof g.image === "string" &&
    g.image.length <= 185_000 &&
    safeGifticonImage.test(g.image) &&
    (g.title === undefined || (typeof g.title === "string" && g.title.length <= 60)) &&
    (g.brand === undefined || (typeof g.brand === "string" && g.brand.length <= 40))
  );
}

function validLetter(letter: Letter) {
  return (
    typeof letter?.from === "string" &&
    letter.from.length <= 60 &&
    typeof letter.body === "string" &&
    !!letter.body.trim() &&
    letter.body.length <= 4000 &&
    (letter.gifticon === undefined || validGifticon(letter.gifticon)) &&
    (letter.mood === undefined || (typeof letter.mood === "string" && letter.mood.length <= 24))
  );
}

export type SealedLetter = { recipient: string; id: string; box: string; deliverAt?: number };
export type ScheduledLetter = { id: string; createdAt: number; deliverAt: number };
type MailRow = { id: string; createdAt: number; deliverAt?: number | null; box: string };

function mailContext(publicKey: string, id: string, deliverAt?: number | null) {
  return "mail/" + publicKey + "/" + id + (deliverAt == null ? "" : "/at/" + deliverAt);
}

export async function prepareLetter(
  destination: string,
  letter: Letter,
  deliverAt?: number,
): Promise<SealedLetter> {
  if (deliverAt !== undefined && (!Number.isSafeInteger(deliverAt) || deliverAt < 1)) {
    throw new Error("도착할 날짜와 시간을 확인해 주세요");
  }
  const publicKey = destination === "self" ? await locked(async () => mailbox(await root())) : destination;
  if (!publicFormat.test(publicKey)) throw new Error("편지함 주소를 확인해 주세요");
  if (!validLetter(letter)) throw new Error("보내는 이름은 60자, 편지 내용은 1자에서 4000자까지 적어 주세요");
  const [recipient, raw] = publicKey.split(".");
  const ephemeral = await crypto.subtle.generateKey(ecdh, false, ["deriveBits"]);
  const id = encode(random(16));
  const context = mailContext(publicKey, id, deliverAt);
  const key = await letterKey(ephemeral.privateKey, decode(raw), context);
  const payloadData: Letter = {
    from: letter.from,
    body: letter.body,
    ...(letter.gifticon ? { gifticon: letter.gifticon } : {}),
    ...(letter.mood ? { mood: letter.mood } : {}),
  };
  const encrypted = await seal(payloadData, key, context);
  const box = encode(join(await exportPublic(ephemeral.publicKey), encrypted));
  return { recipient, id, box, deliverAt };
}

export async function postLetter({ recipient, id, box, deliverAt }: SealedLetter): Promise<void> {
  validateSecret(recipient);
  await api("mail/" + recipient, undefined, "POST", { id, box, deliverAt });
}

export async function sendLetter(publicKey: string, letter: Letter, deliverAt?: number): Promise<void> {
  await postLetter(await prepareLetter(publicKey, letter, deliverAt));
}

async function openLetters(rows: MailRow[], ring: Ring): Promise<InboxLetter[]> {
  const privateKey = await crypto.subtle.importKey("jwk", ring.privateKey, ecdh, false, ["deriveBits"]);
  return Promise.all(
    rows.map(async ({ id, createdAt, box, deliverAt }) => {
      const metadata = deliverAt == null ? { id, createdAt } : { id, createdAt, deliverAt };
      try {
        const bytes = decode(box);
        const context = mailContext(ring.publicKey, id, deliverAt);
        const key = await letterKey(privateKey, bytes.subarray(0, 65), context);
        const letter = await open<Letter>(bytes.subarray(65), key, context);
        if (!validLetter(letter)) throw new Error(damaged);
        return {
          ...metadata,
          from: letter.from,
          body: letter.body,
          ...(letter.gifticon ? { gifticon: letter.gifticon } : {}),
          ...(letter.mood ? { mood: letter.mood } : {}),
        };
      } catch {
        // One malformed anonymous submission must not block deletion or other letters.
        return { ...metadata, unreadable: true, from: "", body: "손상되어 읽을 수 없는 편지예요" };
      }
    }),
  );
}

// Export deliberately uses the delivered-only API. No drafts, future rows,
// recipient addresses or retry packets are included in an archive.
export async function listLetters(): Promise<InboxLetter[]> {
  const access = await locked(async () => owner("keyring", await root()));
  const ring = await readRing(access);
  return ring ? openLetters(await api<MailRow[]>("mail", access.token), ring) : [];
}

export async function readMailbox() {
  const access = await locked(async () => owner("keyring", await root()));
  const ring = await readRing(access);
  const { serverTime, scheduled, letters } = await api<{
    serverTime: number;
    scheduled: ScheduledLetter[];
    letters: MailRow[];
  }>("mail/inbox", access.token);
  return { serverTime, scheduled, letters: ring ? await openLetters(letters, ring) : [] };
}

export async function deleteLetter(id: string): Promise<void> {
  if (!/^[\w-]{22}$/.test(id)) throw new Error("편지 번호를 확인해 주세요");
  const access = await locked(async () => owner("keyring", await root()));
  await api("mail/" + id, access.token, "DELETE");
}

export async function accountProof() {
  const secret = await root();
  return { proof: encode(await derive(decode(secret), "account/login")) };
}

// Revoke them before deleting the account. New shares are also tracked server-side.
export async function revokeLegacyShares() {
  const { data, offline } = await readVault<{ result?: Share; home?: Share }>();
  if (offline) throw new Error("기록을 동기화한 뒤 탈퇴할 수 있어요");
  for (const share of [data?.home, data?.result]) {
    if (share) await revokeShare(share);
  }
}

export async function clearLocalVault() {
  eviction++;
  suspended = undefined;
  drafts.clear();
  sessionRoot = undefined;
  forgetMemory();
}

export async function verifyRing(secret: string, ring: Ring, mailbox: string) {
  validateSecret(secret);
  const access = await owner("keyring", secret);
  if (access.id !== mailbox || !publicFormat.test(ring.publicKey) || !ring.publicKey.startsWith(access.id + "."))
    throw new Error(damaged);
  const secretKey = await crypto.subtle.importKey("jwk", ring.privateKey, ecdh, false, ["deriveBits"]);
  const probe = await crypto.subtle.generateKey(ecdh, false, ["deriveBits"]);
  const publicKey = await crypto.subtle.importKey("raw", decode(ring.publicKey.split(".")[1]), ecdh, false, []);
  const a = await crypto.subtle.deriveBits({ name: "ECDH", public: probe.publicKey }, secretKey, 256);
  const b = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, probe.privateKey, 256);
  if (encode(new Uint8Array(a)) !== encode(new Uint8Array(b))) throw new Error(damaged);
}

// Own the previous storage identifiers and recipient key. Do not use this
// previous root to encrypt the new records, even on a server-managed upgrade.
export async function migrationSnapshot(create: boolean, empty: unknown) {
  return locked(async () => {
    const secret = create ? encode(random(32)) : await root();
    const keys = await owner("keyring", secret);
    const diary = await owner("vault", secret);
    if (drafts.size) throw new Error("먼저 저장을 완료한 후에 열쇠를 바꿔 주세요");
    const previous = create ? null : await fetchBox("vault", diary.token);
    const data = previous ? await unsealVault(diary, previous) : empty;
    const old = create ? null : await readRing(keys);
    // A published page already points to a mailbox. Never replace a missing
    // recipient private key with a fresh, incompatible pair.
    if (
      !old &&
      data &&
      typeof data === "object" &&
      (("home" in data && data.home) || ("result" in data && data.result))
    )
      throw new Error(damaged);
    if (!create && !keySession()) {
      let prior: string | null = null;
      try {
        prior = localStorage.getItem(cacheKey(diary));
      } catch {
        /* legacy storage may be disabled */
      }
      if (prior && JSON.parse(prior)?.pending) throw new Error("이전 기기에서 먼저 저장을 마쳐 주세요");
    }
    let ring = old;
    if (!ring) {
      const pair = await crypto.subtle.generateKey(ecdh, true, ["deriveBits"]);
      ring = {
        privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
        publicKey: keys.id + "." + encode(await exportPublic(pair.publicKey)),
      };
    }
    await verifyRing(secret, ring, keys.id);
    const proof = encode(await derive(decode(secret), "account/login"));
    return {
      value: { owner: secret, diary: data, ring },
      keyring: keys.token,
      login: proof,
      mailbox: keys.id,
      source: { diary: previous?.version ?? 0, ring: old ? 1 : 0 },
    };
  });
}

export function finishUpgrade() {
  if (sessionRoot) drafts.clear();
  sessionRoot = undefined;
}
