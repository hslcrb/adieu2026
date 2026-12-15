// Browser-only vault. No data-bearing request uses query parameters or follows redirects.
export type Share = { id: string; key: string; version: number };
export type Letter = { from: string; body: string };
export type InboxLetter = Letter & { id: string; createdAt: number; unreadable?: boolean };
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
const noSpace = "기기 저장 공간이 부족해요. 공간을 비운 뒤 다시 시도해 주세요";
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

let deviceKey: Promise<CryptoKey> | undefined;

// Store a non-exportable wrapping key separately from the encrypted cache.
// A read/write transaction makes first use atomic even in concurrent tabs.
async function loadDeviceKey() {
  const initial = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return new Promise<CryptoKey>((resolve, reject) => {
    const request = indexedDB.open("adieu:v1", 1);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => request.result.createObjectStore("keys");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("keys", "readwrite");
      const store = tx.objectStore("keys");
      const get = store.get("device");
      get.onsuccess = () => {
        if (!get.result) store.add(initial, "device");
      };
      tx.oncomplete = () => {
        db.close();
        resolve(get.result ?? initial);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

async function wrappingKey() {
  if (!globalThis.crypto?.subtle) throw new Error("암호화하려면 HTTPS로 접속해 주세요");
  try {
    return await (deviceKey ??= loadDeviceKey());
  } catch {
    deviceKey = undefined;
    throw new Error("이 브라우저에서 사이트 데이터 저장을 허용해 주세요");
  }
}

async function storeRoot(secret: string) {
  const iv = random(12);
  const cipher = await crypto.subtle.encrypt({
    name: "AES-GCM", iv, additionalData: utf8.encode(rootKey),
  }, await wrappingKey(), decode(secret));
  const wrapped = encode(join(iv, new Uint8Array(cipher)));
  localStorage.setItem(rootKey, wrapped);
  sessionRoot = wrapped;
}

async function root(create = false) {
  const key = await wrappingKey();
  const stored = localStorage.getItem(rootKey);
  if (sessionRoot && sessionRoot !== stored) {
    throw new Error("다른 창에서 기록 보관함을 바꿨어요. 새로고침해 주세요");
  }
  if (!stored) {
    if (!create) throw new Error("로그인 후 기록을 열어 주세요");
    const secret = encode(random(32));
    await storeRoot(secret);
    return secret;
  }
  try {
    const wrapped = decode(stored);
    const secret = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: wrapped.subarray(0, 12), additionalData: utf8.encode(rootKey),
    }, key, wrapped.subarray(12));
    sessionRoot = stored;
    return encode(new Uint8Array(secret));
  } catch {
    throw new Error("기기 키를 잃어버렸어요. 복구 코드로 기록을 다시 열어 주세요");
  }
}

async function derive(secret: Bytes, label: string) {
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({
    name: "HKDF", hash: "SHA-256", salt: utf8.encode("adieu:v1"), info: utf8.encode(label),
  }, material, 256));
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
  const encrypted = await crypto.subtle.encrypt({
    name: "AES-GCM", iv, additionalData: utf8.encode("adieu:v1/" + context),
  }, aes, plain);
  return join(iv, new Uint8Array(encrypted));
}

async function open<T>(box: Bytes, key: Bytes, context: string): Promise<T> {
  try {
    const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: box.subarray(0, 12), additionalData: utf8.encode("adieu:v1/" + context),
    }, aes, box.subarray(12));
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
  if (token) headers.set("Authorization", "Bearer " + token);
  if (body) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch("/api/" + path, {
      method, headers, body: body && JSON.stringify(body),
      cache: "no-store", credentials: "same-origin", redirect: "error", referrerPolicy: "strict-origin",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new OfflineError();
  }
  if (response.status === 401) {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("adieu:session-ended"));
    throw new Error("다시 로그인해 주세요");
  }
  if (response.status === 403) throw new Error("이 보관함의 복구 코드가 맞는지 확인해 주세요");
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
  const record = await api<RecordBox>(path, token);
  if (record?.version === 0 && record.box === null) return null;
  if (!record || !Number.isSafeInteger(record.version) || record.version < 1 || typeof record.box !== "string") {
    throw new Error(damaged);
  }
  return record;
}

async function put(path: string, token: string, record: RecordBox) {
  const result = await api<{ version: number }>(path, token, "PUT", {
    version: record.version - 1, box: record.box,
  });
  if (result.version !== record.version) throw new Error(damaged);
}

// Web Locks serialize writes across tabs. The API also enforces compare-and-swap.
let localQueue = Promise.resolve();
async function locked<T>(run: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return await navigator.locks.request(rootKey, run);
  const next = localQueue.then(run);
  localQueue = next.then(() => undefined, () => undefined);
  return next;
}

function cacheKey(owner: Owner) {
  return "adieu:v1:cache:" + owner.id;
}

function cached(owner: Owner): Cache | null {
  const value = localStorage.getItem(cacheKey(owner));
  return value ? JSON.parse(value) : null;
}

function cache(owner: Owner, record: RecordBox, pending: boolean) {
  try {
    localStorage.setItem(cacheKey(owner), JSON.stringify({ ...record, pending }));
  } catch {
    throw new Error(noSpace);
  }
}

function unsealVault<T>(access: Owner, record: RecordBox) {
  return open<T>(decode(record.box), access.key, "vault/" + access.id + "/" + record.version);
}

async function localState<T>(access: Owner, local: Cache | null, conflict = false): Promise<VaultState<T>> {
  return {
    data: local ? await unsealVault<T>(access, local) : null,
    version: local ? local.version - Number(local.pending) : 0,
    offline: true, pending: !!local?.pending, conflict,
  };
}

async function save<T>(data: T, version: number, access: Owner) {
  const box = encode(await seal(data, access.key, "vault/" + access.id + "/" + (version + 1)));
  const record = { version: version + 1, box };
  // Persist an encrypted draft first, including while the HTTP request is in flight.
  cache(access, record, true);
  try {
    await put("vault", access.token, record);
  } catch (error) {
    if (error instanceof OfflineError) return { version, offline: true };
    throw error;
  }
  cache(access, record, false);
  return { version: version + 1, offline: false };
}

export function readVault<T>(): Promise<VaultState<T>> {
  return locked(async () => {
    const access = await owner("vault", await root());
    const local = cached(access);
    try {
      let remote = await fetchBox("vault", access.token);
      if (local?.pending && (remote?.version ?? 0) === local.version - 1) {
        await unsealVault(access, local);
        await put("vault", access.token, local);
        remote = local;
      }
      if (local && (
        !remote || local.version > remote.version ||
        (local.pending && local.box !== remote.box) ||
        (local.version === remote.version && local.box !== remote.box)
      )) return localState<T>(access, local, true);
      const data = remote ? await unsealVault<T>(access, remote) : null;
      if (remote) cache(access, remote, false);
      return { data, version: remote?.version ?? 0, offline: false, pending: false, conflict: false };
    } catch (error) {
      if (error instanceof OfflineError || error instanceof VaultConflictError) {
        return localState<T>(access, local, error instanceof VaultConflictError);
      }
      throw error;
    }
  });
}

export function writeVault<T>(data: T, version: number): Promise<{ version: number; offline: boolean }> {
  return locked(async () => {
    const access = await owner("vault", await root());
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
    return { data, version: remote.version, offline: false, pending: false, conflict: false };
  });
}

export function exportRecovery() {
  return locked(async () => "AD26-" + await root());
}

export function importRecovery(code: string): Promise<void> {
  return locked(async () => {
    const secret = code.trim().replace(/^AD26-/, "");
    validateSecret(secret);
    const access = await owner("vault", secret);
    const remote = await fetchBox("vault", access.token);
    if (!remote) throw new Error("복구 코드를 확인해 주세요. 서버에 저장된 기록이 없어요");
    await unsealVault(access, remote);
    const previous = await root().catch(() => null);
    if ((previous && cached(await owner("vault", previous))?.pending) || cached(access)?.pending) {
      throw new Error("이 기기에서 저장을 마친 뒤에 복구해 주세요");
    }
    cache(access, remote, false);
    await storeRoot(secret);
  });
}

async function readRing(access: Owner): Promise<Ring | null> {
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
    decode(record.box), decode(key), "share/" + id + "/" + record.version,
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

function validLetter(letter: Letter) {
  return typeof letter?.from === "string" && letter.from.length <= 60 &&
    typeof letter.body === "string" && !!letter.body.trim() && letter.body.length <= 4000;
}

export async function sendLetter(publicKey: string, letter: Letter): Promise<void> {
  if (!publicFormat.test(publicKey)) throw new Error("편지함 주소를 확인해 주세요");
  if (!validLetter(letter)) throw new Error("보내는 이름은 60자, 편지 내용은 1자에서 4000자까지 적어 주세요");
  const [recipient, raw] = publicKey.split(".");
  const ephemeral = await crypto.subtle.generateKey(ecdh, false, ["deriveBits"]);
  const id = encode(random(16));
  const context = "mail/" + publicKey + "/" + id;
  const key = await letterKey(ephemeral.privateKey, decode(raw), context);
  const encrypted = await seal({ from: letter.from, body: letter.body }, key, context);
  const box = encode(join(await exportPublic(ephemeral.publicKey), encrypted));
  await api("mail/" + recipient, undefined, "POST", { id, box });
}

export async function listLetters(): Promise<InboxLetter[]> {
  const access = await locked(async () => owner("keyring", await root()));
  const ring = await readRing(access);
  if (!ring) return [];
  const privateKey = await crypto.subtle.importKey("jwk", ring.privateKey, ecdh, false, ["deriveBits"]);
  const rows = await api<{ id: string; createdAt: number; box: string }[]>("mail", access.token);
  return Promise.all(rows.map(async ({ id, createdAt, box }) => {
    try {
      const bytes = decode(box);
      const context = "mail/" + ring.publicKey + "/" + id;
      const key = await letterKey(privateKey, bytes.subarray(0, 65), context);
      const letter = await open<Letter>(bytes.subarray(65), key, context);
      if (!validLetter(letter)) throw new Error(damaged);
      return { id, createdAt, from: letter.from, body: letter.body };
    } catch {
      // One malformed anonymous submission must not block deletion or other letters.
      return { id, createdAt, unreadable: true, from: "", body: "손상되어 읽을 수 없는 편지예요" };
    }
  }));
}

export async function deleteLetter(id: string): Promise<void> {
  if (!/^[\w-]{22}$/.test(id)) throw new Error("편지 번호를 확인해 주세요");
  const access = await locked(async () => owner("keyring", await root()));
  await api("mail/" + id, access.token, "DELETE");
}

// Authentication proofs are derived independently of the keys used to seal data.
// The browser never supplies its recovery code or any AES key to the Worker.
export function hasLocalKey() {
  return !!localStorage.getItem(rootKey);
}

export function accountProof(code?: string) {
  return locked(async () => {
    const secret = code === undefined ? await root(true) : code.trim().replace(/^AD26-/, "");
    validateSecret(secret);
    const vault = await owner("vault", secret);
    const ring = await owner("keyring", secret);
    if (code !== undefined && hasLocalKey()) {
      const old = await root().catch(() => null);
      if (old && old !== secret && cached(await owner("vault", old))?.pending) {
        throw new Error("기기에 남은 기록을 먼저 저장해 주세요");
      }
    }
    const proof = encode(await derive(decode(secret), "account/login"));
    return { id: vault.id, vault: vault.token, keyring: ring.token, proof };
  });
}

export function acceptAccountKey(code: string) {
  return locked(async () => {
    const secret = code.trim().replace(/^AD26-/, "");
    validateSecret(secret);
    await storeRoot(secret);
  });
}

// Existing pre-account diaries only know their share references on the client.
// Revoke them before deleting the account. New shares are also tracked server-side.
export async function revokeLegacyShares() {
  const { data, offline } = await readVault<{ result?: Share; home?: Share }>();
  if (offline) throw new Error("기록을 동기화한 뒤 탈퇴할 수 있어요");
  for (const share of [data?.home, data?.result]) {
    if (share) await revokeShare(share);
  }
}

export function clearLocalVault(force = false) {
  return locked(async () => {
    if (!force && hasLocalKey()) {
      const original = await root().catch(() => null);
      if (original && cached(await owner("vault", original))?.pending) {
        throw new Error("기기에 남은 기록을 먼저 저장해 주세요");
      }
    }
    const keys = [rootKey];
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (name?.startsWith("adieu:v1:cache:")) keys.push(name);
    }
    for (const key of keys) localStorage.removeItem(key);
    sessionRoot = undefined;
    deviceKey = undefined;
    if (typeof indexedDB.deleteDatabase === "function") {
      await new Promise<void>(resolve => {
        const request = indexedDB.deleteDatabase("adieu:v1");
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      });
    }
  });
}
