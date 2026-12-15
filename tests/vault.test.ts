import { strict as assert } from "node:assert";
import { fixtureEmail, oidcKeys, signIdentity } from "./oidc-fixture";
import { DatabaseSync } from "node:sqlite";
import { after, beforeEach, test } from "node:test";
import type { SqlStorage } from "@cloudflare/workers-types";
import { runAuth, type AuthCommand, type AuthEnv } from "../worker/auth";
import { getAccount, signOut, deleteAccount } from "../lib/account";
import { handleApi, initializeStorage, runStorage, type StorageCommand } from "../worker/api";
import {
  useSessionKey, accountProof, clearLocalVault, deleteLetter, listLetters, readShare, readVault,
  resolveConflict, revokeShare, saveShare, sendLetter, shareUrl, VaultConflictError, writeVault,
} from "../lib/vault";

// Run the Worker, real Web Crypto and a separate SQLite database per object.
// A fresh stub accesses the same persisted state on each request.
const stores = new Map<string, DatabaseSync>();
let rejectTicket = false;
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
      auth: async (command: AuthCommand) => rejectTicket && command.op === "issue" ? { ok: false } : runAuth(sql, command),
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
const configured = { GOOGLE_CLIENT_ID: "fixture", GOOGLE_CLIENT_SECRET: "fixture-only", VAULT_WRAPPING_KEY: "45".repeat(32) };
const firstUser = "test-google-account-id";
let googleSub = firstUser;
let authEnv: AuthEnv = {};
let exchange: URLSearchParams | undefined;
let nonce = "";
let badSignature = false;
let keysUnavailable = false;
let claimOverrides: Partial<Parameters<typeof signIdentity>[0]> = {};
let tokenError = "";
globalThis.fetch = async (path, options) => {
  const dest = path instanceof Request ? path.url : String(path);
  if (dest === "https://www.googleapis.com/oauth2/v3/certs") {
    assert.equal(options?.redirect, "manual");
    assert.equal(new Request(path, options).method, "GET");
    return keysUnavailable ? new Response(null, { status: 503 }) : oidcKeys();
  }
  if (dest === "https://oauth2.googleapis.com/token") {
    const request = new Request(path, options);
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "manual");
    assert.match(request.headers.get("Content-Type")!, /^application\/x-www-form-urlencoded/i);
    exchange = new URLSearchParams(await request.text());
    assert.equal(exchange.get("client_id"), configured.GOOGLE_CLIENT_ID);
    assert.equal(exchange.get("client_secret"), configured.GOOGLE_CLIENT_SECRET);
    assert.equal(exchange.get("redirect_uri"), origin + "/api/auth/google/callback");
    assert.equal(exchange.get("grant_type"), "authorization_code");
    if (tokenError === "offline") throw new TypeError("unreachable");
    if (tokenError === "redirect") return Response.redirect("https://example.invalid", 307);
    if (tokenError) {
      return Response.json({ error: tokenError }, { status: tokenError === "server_error" ? 503 : 400 });
    }
    const id_token = signIdentity({
      sub: googleSub, aud: configured.GOOGLE_CLIENT_ID, nonce, ...claimOverrides,
    }, badSignature);
    return Response.json({ id_token });
  }
  if (!dest.startsWith("/api/")) throw new Error("Unexpected provider endpoint in offline test");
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

const jsonPost = (path: string, body: object) => fetch("/api/auth/" + path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
const status = async () => (await fetch("/api/auth/status")).json();
const begin = async () => {
  const target = new URL((await (await jsonPost("google/start", {})).json()).url);
  nonce = target.searchParams.get("nonce") ?? "";
  assert.ok(nonce);
  assert.equal(target.searchParams.get("scope"), "openid email");
  return target;
};
const finish = (state: string) => fetch("/api/auth/google/callback?code=fixture&state=" + state,
  { headers: { "Sec-Fetch-Site": "cross-site" } });

async function verifyGoogle(sub = firstUser) {
  googleSub = sub;
  const target = await begin();
  const response = await finish(target.searchParams.get("state")!);
  assert.match(response.headers.get("Location")!, /ready/);
}

async function redeem() {
  const state = await getAccount();
  assert.ok(state.signedIn);
}

beforeEach(async () => {
  cookies.clear();
  authEnv = configured;
  rejectTicket = false;
  keysUnavailable = false;
  tokenError = "";
  badSignature = false;
  claimOverrides = {};
  clearStorage();
  storage.clear();
  await clearLocalVault();
  offline = false;
  loseResponse = false;
  await verifyGoogle();
  await redeem();
  exchange = undefined;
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
    sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='identity_record'").get()
      ? sqlite.prepare("SELECT payload FROM identity_record").all() : [],
  ]));
}

test("session-only key, no persistent cache, encrypted reads, CAS and integrity", async () => {
  const data = { thought: "부산 여름바다", schedule: "도서관에서 만나기" };
  assert.equal((await readVault()).version, 0);
  const access = await jsonPost("access", {});
  assert.equal(access.headers.get("Cache-Control"),"private, no-store");
  const { key } = await access.json();
  assert.equal(typeof key, "string");
  assert.equal((await writeVault(data, 0)).version, 1);
  const req = requests.at(-1)!;
  const raw = await req.text();
  assert.ok(!dump().includes(req.headers.get("Authorization")!.slice(7)));
  assert.equal(storage.size,0);
  assert.equal(wrapping, undefined);
  for (const secret of [key, configured.VAULT_WRAPPING_KEY,...Object.values(data)]) {
    assert.ok(!raw.includes(secret));
    assert.ok(!dump().includes(secret));
  }
  assert.equal((await status()).key,undefined);
  const vault = [...stores.keys()].find(name => name.startsWith("vault:"))!;
  assert.equal((await fetch("/api/share/" + vault.slice(6))).status, 404);
  assert.equal((await fetch("/api/vault")).status, 401);
  await clearLocalVault();
  await redeem();
  assert.deepEqual((await readVault()).data,data);
  await assert.rejects(writeVault({ stale:true },0), VaultConflictError);
  // Resolve the pending edit first so the next read opens the server ciphertext.
  assert.deepEqual((await resolveConflict("remote")).data, data);
  stores.get(vault)!.prepare("UPDATE document SET box='BBBB' || SUBSTR(box,5)").run();
  await assert.rejects(readVault(), /손상/);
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

test("in-memory retries and retries after a lost acknowledgement are idempotent", async () => {
  offline = true;
  await assert.rejects(readVault(),/서버에/);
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

test("concurrent changes keep the unacknowledged draft until an explicit decision", async () => {
  await writeVault("기존",0);
  await assert.rejects(writeVault("나중",0),VaultConflictError);
  const state=await readVault();
  assert.equal(state.conflict,true);
  assert.equal(state.data,"나중");
  assert.equal((await resolveConflict("remote")).data,"기존");
  await assert.rejects(writeVault("선택",0),VaultConflictError);
  assert.equal((await resolveConflict("local")).data,"선택");
  assert.equal(storage.size,0);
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

test("session-bound access, logout, automatic Google sync, and complete deletion", async () => {
  const state = await status();
  assert.equal(state.signedIn, true);
  assert.equal(state.googleEnabled, true);
  const home = await saveShare({ name: "집" });
  const page = await readShare(home.id, home.key);
  await sendLetter(page.publicKey, { from: "별", body: "고마워" });
  await writeVault({ home, diary: "함께" }, 0);
  const saved = requests.at(-1)!;
  const privateHeaders = { Authorization: saved.headers.get("Authorization")! };
  const session = cookies.get("__Host-adieu")!;
  assert.ok(!dump().includes(session.split(".")[1]));
  await signOut();
  assert.equal((await status()).signedIn, false);
  assert.equal(storage.size, 0);
  assert.equal((await handleApi(saved, db)).status, 401);
  assert.equal((await fetch("/api/vault", { headers: privateHeaders })).status, 401);
  assert.equal((await readShare(home.id, home.key)).publicKey, page.publicKey);
  await assert.rejects(sendLetter(page.publicKey, { from: "별", body: "안녕" }), /로그인/);
  await verifyGoogle("another-google-id");
  await redeem();
  assert.equal((await fetch("/api/vault", { headers: privateHeaders })).status, 403);
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.deepEqual((await readVault()).data, { home, diary: "함께" });
  assert.equal((await listLetters()).length, 1);
  await deleteAccount();
  assert.equal(storage.size, 0);
  await assert.rejects(readShare(home.id, home.key), /공유/);
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data, null);
  assert.ok([...stores.values()].every(s => !s.prepare("SELECT * FROM letters").get()));
});

test("account keys alone never give access to a session, missing server secret fails closed",async()=>{
  const {key}=await (await jsonPost("access",{})).json();
  await signOut();
  assert.equal((await jsonPost("session",{legacy:key})).status,403);
  assert.equal((await jsonPost("access",{})).status,401);
  authEnv={...configured, VAULT_WRAPPING_KEY:undefined};
  assert.equal((await jsonPost("google/start",{})).status,503);
  assert.equal((await status()).googleEnabled,false);
});

test("Google checks state and PKCE, restores only its linked key", async () => {

  const { vault } = await status();
  await signOut();
  await begin();
  const oldNonce = nonce;
  assert.match((await finish("wrong")).headers.get("Location")!, /adieu_google=state$/);
  assert.equal(exchange, undefined);
  const target = await begin();
  assert.notEqual(nonce, oldNonce);
  assert.equal(target.origin, "https://accounts.google.com");
  assert.equal(target.searchParams.get("redirect_uri"), origin + "/api/auth/google/callback");
  assert.equal(target.searchParams.get("scope"), "openid email");
  assert.equal(target.searchParams.get("code_challenge_method"), "S256");
  const state = target.searchParams.get("state")!;
  assert.match((await finish(state)).headers.get("Location")!, /ready/);
  const verifier = (exchange as URLSearchParams | undefined)?.get("code_verifier");
  assert.ok(verifier);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  assert.equal(target.searchParams.get("code_challenge"), Buffer.from(hash).toString("base64url"));
  const waiting = await status();
  assert.equal(waiting.signedIn, false);
  assert.equal(waiting.pending, true);
  assert.equal(waiting.target, vault);
  assert.ok(!dump().includes(firstUser));
  assert.ok(!dump().includes(fixtureEmail));
  const {key,vault:id} = await (await jsonPost("session", {legacy: "A".repeat(43)})).json();
  assert.equal(id,vault);
  assert.notEqual(key,"A".repeat(43));
  await useSessionKey(key,id);

  assert.equal((await status()).pending, false);
  assert.match((await finish(state)).headers.get("Location")!, /adieu_google=state$/);
  await deleteAccount();
  const google = [...stores].find(([name]) => name.startsWith("google:"))![1];
  assert.ok(!google.prepare("SELECT * FROM identity_record").get());
});

test("a verified Google ticket is short-lived, one-use and cannot be replayed concurrently", async t => {
  await signOut();
  const body = {};
  const now = Date.now();
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  await verifyGoogle();
  clock += 600_001;
  assert.equal((await status()).pending, false);
  assert.equal((await jsonPost("session", body)).status, 403);
  await verifyGoogle();
  const abandoned = cookies.get("__Host-adieu-google")!;
  await jsonPost("logout", {});
  cookies.set("__Host-adieu-google", abandoned);
  assert.equal((await jsonPost("session", body)).status, 403);
  await verifyGoogle();
  const ticket = cookies.get("__Host-adieu-google")!;
  const both = await Promise.all([jsonPost("session", body), jsonPost("session", body)]);
  assert.deepEqual(both.map(response => response.status).sort(), [200, 403]);
  cookies.set("__Host-adieu-google", ticket);
  assert.equal((await jsonPost("session", body)).status, 403);
});

test("a different Google user cannot import a linked key or retrieve another vault",async()=>{
  const {key, vault}=await (await jsonPost("access",{})).json();
  await writeVault("내 일기",0);
  await signOut();
  await verifyGoogle("other");
  const other=await (await jsonPost("session",{legacy:key})).json();
  assert.notEqual(other.vault,vault);
  assert.notEqual(other.key,key);
  await useSessionKey(other.key,other.vault);
  assert.equal((await readVault()).data,null);
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data,"내 일기");
});

test("previous sessions without Google proof cannot regain access",async()=>{
  const {vault}=await status();
  const member=stores.get("member:"+vault)!;
  const old = JSON.parse(String(member.prepare("SELECT payload FROM identity_record").get()!.payload));
  delete old.sessions[0].google;
  member.prepare("UPDATE identity_record SET payload=?").run(JSON.stringify(old));
  assert.equal((await jsonPost("access",{})).status,401);
  await assert.rejects(readVault(),/로그인/);
});

test("old linked vault migrates only with its matching device key, then opens without it",async()=>{
  const {key}=await (await jsonPost("access",{})).json();
  await writeVault("옛 기록",0);
  await signOut();
  const google = [...stores].find(([name])=>name.startsWith("google:"))![1];
  google.prepare("UPDATE identity_record SET payload=json_remove(payload,'$.envelope')").run();
  await verifyGoogle();
  assert.equal((await jsonPost("session",{})).status,409);
  assert.equal((await jsonPost("session",{legacy:"A".repeat(43)})).status,409);
  const result=await jsonPost("session",{legacy:key});
  assert.equal(result.status,200);
  assert.ok(!dump().includes(key));
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data,"옛 기록");
});

test("a changed wrapping secret or envelope cannot expose or silently reset past records",async()=>{
  await writeVault("기존",0);
  authEnv={...configured, VAULT_WRAPPING_KEY:"01".repeat(32)};
  assert.equal((await jsonPost("access",{})).status,503);
  authEnv=configured;
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data,"기존");
});

test("Google rejection, missing state and expired browser flow never exchange a code", async t => {
  await signOut();
  const target = await begin();
  const denied = await fetch("/api/auth/google/callback?error=access_denied&state=" + target.searchParams.get("state"),
    { headers: { "Sec-Fetch-Site": "cross-site" } });
  assert.match(denied.headers.get("Location")!, /adieu_google=cancelled$/);
  await begin();
  const missing = await fetch("/api/auth/google/callback?code=fixture");
  assert.match(missing.headers.get("Location")!, /adieu_google=state$/);
  const old = await begin();
  const future = Date.now() + 620_000;
  t.mock.method(Date, "now", () => future);
  assert.match((await finish(old.searchParams.get("state")!)).headers.get("Location")!, /adieu_google=expired$/);
  assert.equal(exchange, undefined);
  assert.equal((await status()).pending, false);
  assert.equal((await status()).signedIn, false);
});

test("token exchange failures expose only actionable error categories", async () => {
  await signOut();
  for (const [provider, code] of [
    ["invalid_client", "client"], ["invalid_grant", "grant"], ["server_error", "provider"],
    ["invalid_request", "request"], ["invalid_scope", "request"],
    ["offline", "network"], ["redirect", "network"],
  ]) {
    tokenError = provider;
    const target = await begin();
    const response = await finish(target.searchParams.get("state")!);
    assert.equal(response.headers.get("Location"), origin + "/?adieu_google=" + code);
    assert.equal((await status()).pending, false);
    assert.equal((await status()).signedIn, false);
  }
});

test("a signed ID token must match the nonce, timestamps, issuer, client and signature", async () => {
  await signOut();
  const now = Math.floor(Date.now() / 1000);
  const cases: [string, typeof claimOverrides][] = [
    ["nonce", { nonce: "different-nonce" }],
    ["expired token", { iat: now - 7200, exp: now - 3600 }],
    ["too old", { iat: now - 1800 }],
    ["future issuance", { iat: now + 1800 }],
    ["empty subject", { sub: "" }],
    ["wrong authorized party", { azp: "another-client" }],
    ["issuer", { iss: "https://example.invalid" }],
    ["audience", { aud: "different-client" }],
    ["signature", {}],
  ];
  for (const [label, overrides] of cases) {
    claimOverrides = overrides;
    badSignature = label === "signature";
    const target = await begin();
    const response = await finish(target.searchParams.get("state")!);
    assert.equal(response.headers.get("Location"), origin + "/?adieu_google=token", label);
    const user = await status();
    assert.equal(user.pending, false, label);
    assert.equal(user.signedIn, false, label);
  }
  assert.ok(!dump().includes(firstUser));
  assert.ok(!dump().includes(fixtureEmail));
});

test("key retrieval and ticket storage failures do not issue a login ticket", async t => {
  await signOut();
  rejectTicket = true;
  const start = await begin();
  const noStorage = await finish(start.searchParams.get("state")!);
  assert.equal(noStorage.headers.get("Location"), origin + "/?adieu_google=storage");
  assert.equal((await status()).pending, false);
  rejectTicket = false;
  // Move beyond the cached JWKS lifetime without waiting or contacting a provider.
  const future = Date.now() + 3_600_000;
  t.mock.method(Date, "now", () => future);
  keysUnavailable = true;
  const retry = await begin();
  const noKeys = await finish(retry.searchParams.get("state")!);
  assert.equal(noKeys.headers.get("Location"), origin + "/?adieu_google=keys");
  assert.equal((await status()).pending, false);
  assert.equal((await status()).signedIn, false);
});
