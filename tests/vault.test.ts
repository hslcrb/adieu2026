import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { after, beforeEach, test } from "node:test";
import type { SqlStorage } from "@cloudflare/workers-types";
import { runAuth, type AuthCommand, type AuthEnv } from "../worker/auth";
import { getAccount, signUp, signIn, signOut, deleteAccount } from "../lib/account";
import { handleApi, initializeStorage, runStorage, type StorageCommand } from "../worker/api";
import {
  deleteLetter, exportRecovery, importRecovery, listLetters, readShare, readVault,
  resolveConflict, revokeShare, saveShare, sendLetter, shareUrl, VaultConflictError, writeVault,
} from "../lib/vault";

// Run the Worker, real Web Crypto and a separate SQLite database per object.
// A fresh stub accesses the same persisted state on each request.
const stores = new Map<string, DatabaseSync>();
const db = {
  getByName(name: string) {
    const sqlite = stores.get(name) ?? new DatabaseSync(":memory:");
    const sql = {
      exec(source: string, ...args: (number | string)[]) {
        const statement = sqlite.prepare(source);
        return source.startsWith("SELECT")
          ? { toArray: () => statement.all(...args) }
          : { rowsWritten: Number(statement.run(...args).changes) };
      },
    } as unknown as SqlStorage;
    initializeStorage(sql);
    stores.set(name, sqlite);
    return {
      execute: async (command: StorageCommand) => runStorage(sql, command),
      auth: async (command: AuthCommand) => runAuth(sql, command),
    };
  },
} as unknown as Parameters<typeof handleApi>[1];

function clearStorage() {
  for (const sqlite of stores.values()) sqlite.close();
  stores.clear();
}
const origin = "https://adieu.example";
const requests: Request[] = [];
const storage = new Map<string, string>();
const previousFetch = globalThis.fetch;
let wrapping: CryptoKey | undefined;
Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: {
  open() {
    const request = { onsuccess() {}, result: {
      close() {},
      transaction() {
        const tx = { oncomplete() {}, objectStore: () => ({
          get() {
            const read = { result: wrapping, onsuccess() {} };
            queueMicrotask(() => { read.onsuccess(); tx.oncomplete(); });
            return read;
          },
          add: (key: CryptoKey) => { wrapping = structuredClone(key); },
        }) };
        return tx;
      },
    } };
    queueMicrotask(() => request.onsuccess());
    return request;
  },
} });
let offline = false;
let loseResponse = false;

Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  get length() { return storage.size; },
  key: (index: number) => [...storage.keys()][index],
  removeItem: (key: string) => storage.delete(key),
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
} });
Object.defineProperty(globalThis, "location", { configurable: true, value: { origin } });
const cookies = new Map<string, string>();
let authEnv: AuthEnv = {};
let exchange: URLSearchParams | undefined;
globalThis.fetch = async (path, options) => {
  if (String(path) === "https://oauth2.googleapis.com/token") {
    exchange = options?.body as URLSearchParams;
    return Response.json({ access_token: "fixture" });
  }
  if (String(path) === "https://openidconnect.googleapis.com/v1/userinfo") {
    assert.equal((options?.headers as Record<string, string>).Authorization, "Bearer fixture");
    return Response.json({ sub: "test-google-account-id" });
  }
  if (offline) throw new TypeError("disconnected");
  const request = new Request(origin + path, options);
  if (request.method !== "GET" && !request.headers.has("origin")) request.headers.set("Origin", origin);
  request.headers.set("Cookie", Array.from(cookies).map(([k, v]) => k + "=" + v).join("; "));
  requests.push(request.clone());
  const response = await handleApi(request, db, undefined, authEnv);
  for (const cookie of response.headers.getSetCookie()) {
    assert.match(cookie, /; Path=\/; Secure; HttpOnly; SameSite=Lax/);
    const [key, value] = cookie.split(";")[0].split("=");
    if (value) cookies.set(key, value);
    else cookies.delete(key);
  }
  if (loseResponse) {
    loseResponse = false;
    throw new TypeError("response lost");
  }
  return response;
};

beforeEach(async () => {
  cookies.clear();
  authEnv = {};
  exchange = undefined;
  clearStorage();
  for (const key of storage.keys()) if (!key.endsWith(":root")) storage.delete(key);
  requests.length = 0;
  offline = false;
  loseResponse = false;
  await signUp(true);
  requests.length = 0;
});

after(() => {
  clearStorage();
  globalThis.fetch = previousFetch;
  Reflect.deleteProperty(globalThis, "location");
  Reflect.deleteProperty(globalThis, "indexedDB");
  Reflect.deleteProperty(globalThis, "localStorage");
});

function dump() {
  return JSON.stringify(Array.from(stores, ([name, sqlite]) => [
    name, sqlite.prepare("SELECT * FROM document").all(), sqlite.prepare("SELECT * FROM letters").all(),
  ]));
}

test("vault encrypts before local and remote writes and validates recovery", async () => {
  const data = { thought: "부산 여름바다", schedule: "도서관에서 만나기" };
  assert.equal((await readVault()).version, 0);
  const code = await exportRecovery();
  assert.equal(wrapping?.extractable, false);
  assert.ok(!JSON.stringify([...storage.values()]).includes(code.slice(5)));
  assert.equal((await writeVault(data, 0)).version, 1);
  const req = requests.at(-1)!;
  const raw = await req.text();
  const headerToken = req.headers.get("Authorization")!.slice(7);
  assert.ok(!dump().includes(headerToken));
  assert.ok(!raw.includes(code.slice(5)) && !dump().includes(code.slice(5)));
  for (const secret of Object.values(data)) {
    assert.ok(!raw.includes(secret));
    assert.ok(!dump().includes(secret));
    assert.ok(!JSON.stringify([...storage.values()]).includes(secret));
  }
  const vault = [...stores.keys()].find(name => name.startsWith("vault:"))!;
  assert.equal((await fetch("/api/share/" + vault.slice(6))).status, 404);
  assert.equal((await fetch("/api/vault")).status, 401);
  await assert.rejects(importRecovery("AD26-" + "A".repeat(43)), /복구/);
  storage.clear();
  await importRecovery(code);
  assert.deepEqual((await readVault()).data, data);
  await assert.rejects(writeVault({ stale: true }, 0), VaultConflictError);
  const tampered = stores.get(vault)!.prepare("UPDATE document SET box='BBBB' || SUBSTR(box,5)");
  tampered.run();
  await assert.rejects(importRecovery(code), /손상/);
});

test("shares use independent fragment keys, CAS, and owner-only update and revocation", async () => {
  const share = await saveShare({ name: "푸른 별" });
  const link = new URL(shareUrl(share));
  assert.equal(link.hash, "#" + share.key);
  assert.equal(link.pathname, "/result/" + share.id);
  const first = await readShare(share.id, share.key);
  assert.deepEqual(first.data, { name: "푸른 별" });
  await assert.rejects(readShare(share.id, "A".repeat(43)), /손상/);
  for (const req of requests) {
    assert.ok(!req.url.includes(share.key));
    const raw = await req.text();
    assert.ok(!raw.includes(share.key) && !raw.includes("푸른 별") && !raw.includes(first.publicKey));
  }
  const unauthorized = await fetch("/api/share/" + share.id, {
    method: "DELETE", headers: { Authorization: "Bearer " + share.key },
  });
  assert.equal(unauthorized.status, 403);
  const updated = await saveShare({ name: "붉은 별" }, share);
  assert.equal(shareUrl(share), shareUrl(updated));
  await assert.rejects(saveShare({ name: "오래된 기록" }, share), VaultConflictError);
  assert.deepEqual((await readShare(share.id, share.key)).data, { name: "붉은 별" });
  await revokeShare(updated);
  await assert.rejects(readShare(share.id, share.key), /공유/);
  await assert.rejects(saveShare({ stale: true }, updated), VaultConflictError);
});

test("letters require the recipient keyring, deduplicate retries and isolate malformed mail", async () => {
  const share = await saveShare({ name: "겨울" });
  const { publicKey } = await readShare(share.id, share.key);
  const letter = { from: "다정한 친구", body: "행복한 날이었어" };
  await sendLetter(publicKey, letter);
  const post = requests.at(-1)!;
  const raw = await post.clone().text();
  assert.ok(!raw.includes(letter.from) && !raw.includes(letter.body));
  assert.ok(!dump().includes(letter.body) && !dump().includes(letter.from));
  assert.ok(!dump().includes(publicKey));
  assert.equal(post.headers.get("Authorization"), null);
  assert.equal((await handleApi(post, db)).status, 201);
  const inbox = await listLetters();
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].body, letter.body);
  assert.equal(inbox[0].from, letter.from);
  const stranger = { Authorization: "Bearer " + share.key };
  assert.equal((await fetch("/api/mail", { headers: stranger })).status, 403);
  await fetch("/api/mail/" + inbox[0].id, { method: "DELETE", headers: stranger });
  assert.equal((await listLetters()).length, 1);
  await sendLetter(publicKey, { from: "", body: "두 번째" });
  stores.get("keyring:" + publicKey.split(".")[0])!.prepare("UPDATE letters SET box = 'AAAA' || SUBSTR(box,5) WHERE id=?").run(inbox[0].id);
  const after = await listLetters();
  assert.equal(after.filter(l => l.unreadable).length, 1);
  assert.equal(after.find(l => !l.unreadable)?.body, "두 번째");
  for (const l of after) await deleteLetter(l.id);
  assert.deepEqual(await listLetters(), []);
  await assert.rejects(sendLetter(publicKey, { from: "", body: " " }), /4000/);
});

test("offline cache sync and retries after a lost acknowledgement are idempotent", async () => {
  offline = true;
  assert.equal((await readVault()).offline, true);
  assert.deepEqual(await writeVault("오프라인", 0), { version: 0, offline: true });
  assert.equal((await readVault()).pending, true);
  offline = false;
  assert.deepEqual(await readVault(), {
    data: "오프라인", offline: false, pending: false, version: 1, conflict: false,
  });
  loseResponse = true;
  assert.equal((await writeVault("두 번째", 1)).offline, true);
  const retry = requests.at(-1)!;
  assert.equal((await handleApi(retry, db)).status, 200);
  const next = await readVault();
  assert.equal(next.version, 2);
  assert.equal(next.pending, false);
});

test("conflicting drafts are retained until an explicit decision", async () => {
  for (const choice of ["local", "remote"] as const) {
    const { version } = await readVault();
    offline = true;
    await writeVault("local", version);
    const cacheKey = [...storage.keys()].find(key => key.includes(":cache:"))!;
    const draft = storage.get(cacheKey)!;
    storage.delete(cacheKey);
    offline = false;
    await writeVault("remote", version);
    storage.set(cacheKey, draft);
    const conflict = await readVault();
    assert.equal(conflict.conflict, true);
    assert.equal(conflict.data, "local");
    assert.equal((await resolveConflict(choice)).data, choice);
    assert.equal((await readVault()).data, choice);
  }
});

test("input bounds, cross-origin rejection and anonymous mail quotas", async (t) => {
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const share = await saveShare("home");
  const path = "/api/share/" + share.id;
  assert.equal((await fetch(path, { headers: { Origin: "https://elsewhere.example" } })).status, 403);
  await assert.rejects(writeVault("a".repeat(1_400_001), 0), /커요/);
  const { publicKey } = await readShare(share.id, share.key);
  const mailbox = "/api/mail/" + publicKey.split(".")[0];
  const options = { method: "POST", headers: { "Content-Type": "application/json" } };
  assert.equal((await fetch(mailbox, { ...options, body: "bad json" })).status, 400);
  assert.equal((await fetch(mailbox, { ...options, body: "x".repeat(37000) })).status, 413);
  for (let i = 0; i < 12; i++) {
    const body = JSON.stringify({ id: String(i).padStart(22, "0"), box: "Z".repeat(150) });
    assert.equal((await fetch(mailbox, { ...options, body })).status, 201);
  }
  await assert.rejects(sendLetter(publicKey, { from: "", body: "안녕" }), /요청/);
});

test("session-bound access, explicit consent, logout, code restore, and complete deletion", async () => {
  await assert.rejects(signUp(false), /안내/);
  await assert.rejects(signIn("bad", true), /복구/);
  const state = await getAccount();
  assert.equal(state.signedIn, true);
  assert.equal(state.googleEnabled, false);
  const code = await exportRecovery();
  const home = await saveShare({ name: "집" });
  const page = await readShare(home.id, home.key);
  await sendLetter(page.publicKey, { from: "별", body: "고마워" });
  await writeVault({ home, diary: "함께" }, 0);
  const saved = requests.at(-1)!;
  const privateHeaders = { Authorization: saved.headers.get("Authorization")! };
  const session = cookies.get("__Host-adieu")!;
  assert.ok(!dump().includes(session.split(".")[1]));
  await signOut();
  assert.equal((await getAccount()).signedIn, false);
  assert.equal(storage.size, 0);
  assert.equal((await handleApi(saved, db)).status, 401);
  assert.equal((await fetch("/api/vault", { headers: privateHeaders })).status, 401);
  assert.equal((await readShare(home.id, home.key)).publicKey, page.publicKey);
  await assert.rejects(sendLetter(page.publicKey, { from: "별", body: "안녕" }), /로그인/);
  await signUp(true);
  assert.equal((await fetch("/api/vault", { headers: privateHeaders })).status, 403);
  await signOut();
  await signIn(code, true);
  assert.deepEqual((await readVault()).data, { home, diary: "함께" });
  assert.equal((await listLetters()).length, 1);
  await deleteAccount();
  assert.equal(storage.size, 0);
  await assert.rejects(readShare(home.id, home.key), /공유/);
  await assert.rejects(signIn(code, true), /복구/);
  assert.ok([...stores.values()].every(s => !s.prepare("SELECT * FROM letters").get()));
});

test("existing vault bearer holders can associate pre-account encrypted data", async () => {
  const code = await exportRecovery();
  await writeVault("작년 초안", 0);
  await signOut();
  for (const [name, sqlite] of stores) {
    if (name.startsWith("member:")) sqlite.prepare("DELETE FROM identity_record").run();
  }
  await signIn(code, true);
  assert.equal((await readVault()).data, "작년 초안");
});

test("Google authorization validates state, binds PKCE and still needs the recovery key on a new device", async () => {
  const code = await exportRecovery();
  const start = () => fetch("/api/auth/google/start", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: '{"consent":true}',
  });
  assert.equal((await start()).status, 503);
  authEnv = { GOOGLE_CLIENT_ID: "fixture", GOOGLE_CLIENT_SECRET: "fixture-only" };
  const begin = async () => new URL((await (await start()).json()).url);
  const finish = (state: string) => fetch("/api/auth/google/callback?code=fixture&state=" + state,
    { headers: { "Sec-Fetch-Site": "cross-site" } });
  await begin();
  assert.match((await finish("wrong")).headers.get("Location")!, /invalid/);
  assert.equal(exchange, undefined);
  const target = await begin();
  assert.equal(target.origin, "https://accounts.google.com");
  assert.equal(target.searchParams.get("redirect_uri"), origin + "/api/auth/google/callback");
  assert.equal(target.searchParams.get("scope"), "openid");
  assert.equal(target.searchParams.get("code_challenge_method"), "S256");
  const state = target.searchParams.get("state")!;
  assert.match((await finish(state)).headers.get("Location")!, /ready/);
  const verifier = (exchange as URLSearchParams | undefined)?.get("code_verifier");
  assert.ok(verifier);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  assert.equal(target.searchParams.get("code_challenge"), Buffer.from(hash).toString("base64url"));
  assert.equal((await getAccount()).googleLinked, true);
  assert.match((await finish(state)).headers.get("Location")!, /invalid/);
  await signOut();
  const next = await begin();
  await finish(next.searchParams.get("state")!);
  const status = await getAccount();
  assert.equal(status.needsKey, true);
  assert.equal(status.signedIn, false);
  await assert.rejects(signIn("AD26-" + "A".repeat(43), true), /Google/);
  assert.equal((await signIn(code, true)).googleLinked, true);
  await deleteAccount();
  const google = [...stores].find(([name]) => name.startsWith("google:"))![1];
  assert.ok(!google.prepare("SELECT * FROM identity_record").get());
});

test("a new account can be restored without ever saving a diary", async () => {
  const code = await exportRecovery();
  assert.equal([...stores.keys()].some(key => key.startsWith("vault:")), false);
  await signOut();
  assert.equal((await signIn(code, true)).signedIn, true);
  assert.equal((await readVault()).data, null);
  await deleteAccount();
  await assert.rejects(signIn(code, true), /복구/);
});
