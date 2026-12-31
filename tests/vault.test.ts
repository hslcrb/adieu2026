import { token } from "./virtual-authenticator";
import { fresh, type Diary } from "../lib/diary";
import { makeArchive } from "../lib/export";
import { installCredentials } from "./credentials-fixture";
import { identityFromKey, sealKey } from "../worker/keys";
import { runSecurity, type SecurityCommand } from "../worker/security-store";
import { digest } from "../worker/auth";
import { enroll, memoryState, unlock, recover, createRecovery, confirmRecovery } from "../lib/memory";
import { forgetMemory, keySession, memoryCall } from "../lib/memory-session";
import { strict as assert } from "node:assert";
import { fixtureEmail, oidcKeys, signIdentity } from "./oidc-fixture";
import { DatabaseSync } from "node:sqlite";
import { after, beforeEach, test } from "node:test";
import type { SqlStorage } from "@cloudflare/workers-types";
import { retryConfirmedRemoval, runAuth, type AuthCommand, type AuthEnv } from "../worker/auth";
import { getAccount, signOut, deleteAccount } from "../lib/account";
import { changeLetterCopy } from "../lib/letter-copy";
import { handleMesh } from "../worker/mesh";
import { runMesh, type MeshCommand } from "../worker/mesh-store";
import { handleApi, initializeStorage, runStorage, type StorageCommand } from "../worker/api";
import {
  suspendDraft,
  useSessionKey,
  accountProof,
  clearLocalVault,
  deleteLetter,
  listLetters,
  readShare,
  readVault,
  resolveConflict,
  revokeShare,
  saveShare,
  sendLetter,
  shareUrl,
  VaultConflictError,
  writeVault,
} from "../lib/vault";

// Run the Worker, real Web Crypto and a separate SQLite database per object.
// A fresh stub accesses the same persisted state on each request.
const stores = new Map<string, DatabaseSync>();
const storesSql = new Map<string, SqlStorage>();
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
    storesSql.set(name, sql);
    return {
      mesh: async (command: MeshCommand) => runMesh(sql, command),
      security: async (command: SecurityCommand) => {
        sqlite.exec("BEGIN");
        try {
          const out = runSecurity(sql, command);
          sqlite.exec("COMMIT");
          return out;
        } catch (e) {
          sqlite.exec("ROLLBACK");
          throw e;
        }
      },
      execute: async (command: StorageCommand) => runStorage(sql, command),
      auth: async (command: AuthCommand) =>
        rejectTicket && command.op === "issue" ? { ok: false } : runAuth(sql, command),
    };
  },
} as unknown as Parameters<typeof handleApi>[1];

function clearStorage() {
  for (const sqlite of stores.values()) sqlite.close();
  stores.clear();
  storesSql.clear();
}
const origin = "https://adieu2026.rhee.life";
const requests: Request[] = [];
const storage = new Map<string, string>();
const previousFetch = globalThis.fetch;
let wrapping: CryptoKey | undefined;
Object.defineProperty(globalThis, "indexedDB", {
  configurable: true,
  value: {
    open() {
      const request = {
        onsuccess() {},
        result: {
          close() {},
          transaction() {
            const tx = {
              oncomplete() {},
              objectStore: () => ({
                get() {
                  const read = { result: wrapping, onsuccess() {} };
                  queueMicrotask(() => {
                    read.onsuccess();
                    tx.oncomplete();
                  });
                  return read;
                },
                add: (key: CryptoKey) => {
                  wrapping = structuredClone(key);
                },
              }),
            };
            return tx;
          },
        },
      };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  },
});
let offline = false;
let loseResponse = false;

Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    get length() {
      return storage.size;
    },
    key: (index: number) => [...storage.keys()][index],
    removeItem: (key: string) => storage.delete(key),
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  },
});
Object.defineProperty(globalThis, "location", { configurable: true, value: { origin } });
const cookies = new Map<string, string>();
const configured = {
  GOOGLE_CLIENT_ID: "fixture",
  GOOGLE_CLIENT_SECRET: "fixture-only",
  VAULT_WRAPPING_KEY: "45".repeat(32),
};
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
    const id_token = signIdentity(
      {
        sub: googleSub,
        aud: configured.GOOGLE_CLIENT_ID,
        nonce,
        ...claimOverrides,
      },
      badSignature,
    );
    return Response.json({ id_token });
  }
  if (!dest.startsWith("/api/")) throw new Error("Unexpected provider endpoint in offline test");
  if (offline) throw new TypeError("disconnected");
  const request = new Request(origin + path, options);
  if (request.method !== "GET" && !request.headers.has("origin")) request.headers.set("Origin", origin);
  request.headers.set(
    "Cookie",
    Array.from(cookies)
      .map(([k, v]) => k + "=" + v)
      .join("; "),
  );
  requests.push(request.clone());
  const response = dest.startsWith("/api/mesh/")
    ? await handleMesh(request, { ...authEnv, VAULT: db })
    : await handleApi(request, db, undefined, authEnv);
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

const jsonPost = (path: string, body: object) =>
  fetch("/api/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const status = async () => (await fetch("/api/auth/status")).json();
const begin = async () => {
  const target = new URL((await (await jsonPost("google/start", {})).json()).url);
  nonce = target.searchParams.get("nonce") ?? "";
  assert.ok(nonce);
  assert.equal(target.searchParams.get("scope"), "openid");
  return target;
};
const finish = (state: string) =>
  fetch("/api/auth/google/callback?code=fixture&state=" + state, { headers: { "Sec-Fetch-Site": "cross-site" } });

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

async function existingAccount() {
  // Construct an actual pre-reform record. No endpoint can create a new
  // server-managed vault after the reform.
  const root = token();
  const google = await digest("adieu/google/" + firstUser);
  const { id, login, mailbox } = await identityFromKey(root);
  const envelope = await sealKey(configured.VAULT_WRAPPING_KEY, google, id, root);
  for (const [name, payload] of [
    ["member:" + id, { login, mailbox, google, sessions: [], shares: [], joined: Date.now() }],
    ["google:" + google, { member: id, envelope }],
  ] as const) {
    db.getByName(name);
    const sql = stores.get(name)!;
    sql.exec("CREATE TABLE identity_record (slot INTEGER PRIMARY KEY, payload TEXT NOT NULL) STRICT");
    sql.prepare("INSERT INTO identity_record VALUES(1, ?)").run(JSON.stringify(payload));
  }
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
  await existingAccount();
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
  return JSON.stringify(
    Array.from(stores, ([name, sqlite]) => [
      name,
      sqlite.prepare("SELECT * FROM document").all(),
      sqlite.prepare("SELECT * FROM letters").all(),
      sqlite.prepare("SELECT * FROM scheduled").all(),
      sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name='memory_items'").get()
        ? sqlite.prepare("SELECT * FROM memory_items").all()
        : [],
      sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='identity_record'").get()
        ? sqlite.prepare("SELECT payload FROM identity_record").all()
        : [],
    ]),
  );
}

test("session-only key, no persistent cache, encrypted reads, CAS and integrity", async () => {
  const data = { thought: "부산 여름바다", schedule: "도서관에서 만나기" };
  assert.equal((await readVault()).version, 0);
  const access = await jsonPost("access", {});
  assert.equal(access.headers.get("Cache-Control"), "private, no-store");
  const { key } = await access.json();
  assert.equal(typeof key, "string");
  assert.equal((await writeVault(data, 0)).version, 1);
  const req = requests.at(-1)!;
  const raw = await req.text();
  assert.ok(!dump().includes(req.headers.get("Authorization")!.slice(7)));
  assert.equal(storage.size, 0);
  assert.equal(wrapping, undefined);
  for (const secret of [key, configured.VAULT_WRAPPING_KEY, ...Object.values(data)]) {
    assert.ok(!raw.includes(secret));
    assert.ok(!dump().includes(secret));
  }
  assert.equal((await status()).key, undefined);
  const vault = [...stores.keys()].find((name) => name.startsWith("vault:"))!;
  assert.equal((await fetch("/api/share/" + vault.slice(6))).status, 404);
  assert.equal((await fetch("/api/vault")).status, 401);
  await clearLocalVault();
  await redeem();
  assert.deepEqual((await readVault()).data, data);
  await assert.rejects(writeVault({ stale: true }, 0), VaultConflictError);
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
    method: "DELETE",
    headers: { Authorization: "Bearer " + share.key },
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
  stores
    .get("keyring:" + publicKey.split(".")[0])!
    .prepare("UPDATE letters SET box = 'AAAA' || SUBSTR(box,5) WHERE id=?")
    .run(inbox[0].id);
  const after = await listLetters();
  assert.equal(after.filter((l) => l.unreadable).length, 1);
  assert.equal(after.find((l) => !l.unreadable)?.body, "두 번째");
  for (const l of after) await deleteLetter(l.id);
  assert.deepEqual(await listLetters(), []);
  await assert.rejects(sendLetter(publicKey, { from: "", body: " " }), /4000/);
});

test("only a selected delivered letter gets a separate encrypted copy, removed on account deletion", async (t) => {
  installCredentials(t, origin);
  const state = await enroll(await memoryState(), "migrate", nop);
  const name = "member:" + state.vault;
  const account = { mode: "sealed" as const, vault: state.vault };
  await sendLetter("self", {
    from: "연말의 나",
    body: "다음 해에 다시 만나자",
    gifticon: { image: "data:image/webp;base64,ZW5jb2RlZA==" },
  });
  await sendLetter("self", { from: "친구", body: "이곳에만 보관" });
  await sendLetter("self", { from: "익명", body: "아직 도착하지 않음" }, Date.now() + 86_400_000);
  const [item] = (await listLetters()).filter((letter) => letter.from === "연말의 나");
  assert.ok(item.gifticon);
  const copies = async () => {
    const response = await fetch("/api/mesh/letters");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    return (await response.json()).letters;
  };
  assert.deepEqual(await copies(), []);
  const save = (vault: string, proof: string) => fetch("/api/mesh/letters/" + item.id, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Adieu-Vault": vault, "X-Adieu-Unlock": proof },
    body: JSON.stringify({ from: item.from, body: item.body }),
  });
  assert.equal((await save(token(), keySession()!.proof)).status, 403);
  assert.equal((await save(state.vault, token())).status, 403);
  assert.deepEqual(await copies(), []);
  await changeLetterCopy(item, account, "save");
  await changeLetterCopy(item, account, "save");
  const stored = stores.get(name)!;
  const rows = stored.prepare("SELECT * FROM mesh_mail").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, item.id);
  assert.ok(!JSON.stringify(rows).includes(item.body));
  assert.ok(!JSON.stringify(rows).includes(item.gifticon.image));
  const letters = await copies();
  assert.equal(letters.length, 1);
  assert.equal(letters[0].from, item.from);
  assert.equal(letters[0].body, item.body);
  assert.ok(!JSON.stringify(letters).includes(item.gifticon.image));
  await changeLetterCopy(item, account, "remove");
  assert.deepEqual(await copies(), []);
  assert.equal((await listLetters()).length, 2);
  await changeLetterCopy(item, account, "save");
  await deleteLetter(item.id);
  assert.equal((await copies()).length, 1);
  await deleteAccount();
  assert.equal(stored.prepare("SELECT name FROM sqlite_master WHERE name='mesh_mail'").get(), undefined);
  assert.equal((await fetch("/api/mesh/letters")).status, 401);
});

test("in-memory retries and retries after a lost acknowledgement are idempotent", async () => {
  offline = true;
  await assert.rejects(readVault(), /서버에/);
  assert.deepEqual(await writeVault("오프라인", 0), { version: 0, offline: true });
  assert.equal((await readVault()).pending, true);
  offline = false;
  assert.deepEqual(await readVault(), {
    data: "오프라인",
    offline: false,
    pending: false,
    version: 1,
    conflict: false,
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
  await writeVault("기존", 0);
  await assert.rejects(writeVault("나중", 0), VaultConflictError);
  const state = await readVault();
  assert.equal(state.conflict, true);
  assert.equal(state.data, "나중");
  assert.equal((await resolveConflict("remote")).data, "기존");
  await assert.rejects(writeVault("선택", 0), VaultConflictError);
  assert.equal((await resolveConflict("local")).data, "선택");
  assert.equal(storage.size, 0);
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
  assert.equal((await fetch(mailbox, { ...options, body: "x".repeat(270000) })).status, 413);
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
  assert.equal((await status()).mode, "setup");
  await assert.rejects(readVault(), /로그인/);
  assert.ok([...stores.values()].every((s) => !s.prepare("SELECT * FROM letters").get()));
});

test("keys alone never give a session, missing wrapping secret blocks legacy access only", async () => {
  const { key } = await (await jsonPost("access", {})).json();
  await signOut();
  assert.equal((await jsonPost("session", { legacy: key })).status, 403);
  assert.equal((await jsonPost("access", {})).status, 401);
  authEnv = { ...configured, VAULT_WRAPPING_KEY: undefined };
  await verifyGoogle();
  assert.equal((await jsonPost("session", {})).status, 503);
  assert.equal((await status()).googleEnabled, true);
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
  assert.equal(target.searchParams.get("scope"), "openid");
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
  const { key, vault: id } = await (await jsonPost("session", { legacy: "A".repeat(43) })).json();
  assert.equal(id, vault);
  assert.notEqual(key, "A".repeat(43));
  await useSessionKey(key, id);

  assert.equal((await status()).pending, false);
  assert.match((await finish(state)).headers.get("Location")!, /adieu_google=state$/);
  await deleteAccount();
  const google = [...stores].find(([name]) => name.startsWith("google:"))![1];
  assert.ok(!google.prepare("SELECT * FROM identity_record").get());
});

test("a verified Google ticket is short-lived, one-use and cannot be replayed concurrently", async (t) => {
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
  assert.deepEqual(both.map((response) => response.status).sort(), [200, 403]);
  cookies.set("__Host-adieu-google", ticket);
  assert.equal((await jsonPost("session", body)).status, 403);
});

test("a different Google user cannot import a linked key or retrieve another vault", async () => {
  const { key, vault } = await (await jsonPost("access", {})).json();
  await writeVault("내 일기", 0);
  await signOut();
  await verifyGoogle("other");
  const other = await (await jsonPost("session", { legacy: key })).json();
  assert.notEqual(other.vault, vault);
  assert.equal(other.key, undefined);
  assert.equal(other.mode, "setup");
  await assert.rejects(readVault(), /로그인/);
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data, "내 일기");
});

test("previous sessions without Google proof cannot regain access", async () => {
  const { vault } = await status();
  const member = stores.get("member:" + vault)!;
  const old = JSON.parse(String(member.prepare("SELECT payload FROM identity_record").get()!.payload));
  delete old.sessions[0].google;
  member.prepare("UPDATE identity_record SET payload=?").run(JSON.stringify(old));
  assert.equal((await jsonPost("access", {})).status, 401);
  await assert.rejects(readVault(), /로그인/);
});

test("old linked vault migrates only with its matching device key, then opens without it", async () => {
  const { key } = await (await jsonPost("access", {})).json();
  await writeVault("옛 기록", 0);
  await signOut();
  const google = [...stores].find(([name]) => name.startsWith("google:"))![1];
  google.prepare("UPDATE identity_record SET payload=json_remove(payload,'$.envelope')").run();
  await verifyGoogle();
  assert.equal((await jsonPost("session", {})).status, 409);
  assert.equal((await jsonPost("session", { legacy: "A".repeat(43) })).status, 409);
  const result = await jsonPost("session", { legacy: key });
  assert.equal(result.status, 200);
  assert.ok(!dump().includes(key));
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data, "옛 기록");
});

test("a changed wrapping secret or envelope cannot expose or silently reset past records", async () => {
  await writeVault("기존", 0);
  authEnv = { ...configured, VAULT_WRAPPING_KEY: "01".repeat(32) };
  assert.equal((await jsonPost("access", {})).status, 503);
  authEnv = configured;
  await signOut();
  await verifyGoogle();
  await redeem();
  assert.equal((await readVault()).data, "기존");
});

test("Google rejection, missing state and expired browser flow never exchange a code", async (t) => {
  await signOut();
  const target = await begin();
  const denied = await fetch(
    "/api/auth/google/callback?error=access_denied&state=" + target.searchParams.get("state"),
    { headers: { "Sec-Fetch-Site": "cross-site" } },
  );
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
    ["invalid_client", "client"],
    ["invalid_grant", "grant"],
    ["server_error", "provider"],
    ["invalid_request", "request"],
    ["invalid_scope", "request"],
    ["offline", "network"],
    ["redirect", "network"],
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

test("key retrieval and ticket storage failures do not issue a login ticket", async (t) => {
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

const nop = () => {};
test("fully protected migration preserves every existing address and ciphertext delivery gate", async (t) => {
  const device = installCredentials(t, origin);
  const result = await saveShare({ title: "친구와의 여름" });
  const home = await saveShare({ title: "우리 집" });
  const recipient = (await readShare(home.id, home.key)).publicKey;
  await sendLetter(recipient, { from: "친구", body: "예전 편지" });
  const now = Date.now();
  await sendLetter(recipient, { from: "이름", body: "예약한 비밀" }, now + 120000);
  const data: Diary = {
    ...fresh,
    home,
    result,
    answers: ["특별한 사진"],
    entries: [
      { id: "1", kind: "book", date: "2026-10-02", title: "기억할 책", note: "첫 장" },
      { id: "2", kind: "buy", date: "2026-11-07", title: "장갑", note: "겨울" },
      { id: "3", kind: "event", date: "2026-11-24", time: "12:00", title: "친구와 점심", note: "약속" },
    ],
    photos: [
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    ],
  };
  await writeVault(data, 0);
  const before = makeArchive(data, await listLetters(), now);
  const oldAccess = await (await jsonPost("access", {})).json();
  const oldToken = requests
    .find((r) => r.url.endsWith("/api/vault") && r.method === "PUT")!
    .headers.get("authorization")!;
  const old = await memoryState();
  assert.equal(old.mode, "legacy");
  const secured = await enroll(old, "migrate", nop);
  assert.equal(secured.mode, "sealed");
  assert.equal(secured.cleaning, false);
  assert.equal(secured.vault, old.vault);
  assert.equal(secured.keys.length, 1);
  const resp = await (await jsonPost("access", { legacy: oldAccess.key })).json();
  assert.equal(resp.key, undefined);
  assert.equal(resp.mode, "sealed");
  assert.equal((await fetch("/api/vault", { headers: { authorization: oldToken } })).status, 403);
  assert.deepEqual((await readVault()).data, data);
  const after = makeArchive((await readVault<Diary>()).data!, await listLetters(), now);
  assert.deepEqual(after, before);
  for (const value of [home.key, result.key, home.id, result.id, "예약한 비밀", keySession()!.proof]) {
    assert.ok(!JSON.stringify(after).includes(value));
  }
  assert.equal((await listLetters()).length, 1);
  assert.equal((await listLetters())[0].body, "예전 편지");
  const refreshed = await saveShare({ title: "집의 새 모습" }, home);
  assert.equal(shareUrl(refreshed), shareUrl(home));
  assert.equal((await readShare(result.id, result.key)).publicKey, recipient);
  assert.equal((await readShare(home.id, home.key)).publicKey, recipient);
  const saved = await writeVault({ ...data, home: refreshed }, 1);
  assert.equal(saved.version, 2);
  const proof = keySession()!.proof;
  const traffic = await Promise.all(
    requests.filter((r) => r.url.includes("/api/memory/")).map((r) => r.clone().text()),
  );
  for (const value of [oldAccess.key, "예전 편지", "예약한 비밀", "기억할 책", ...device.material]) {
    assert.equal(
      traffic.some((r) => r.includes(value)),
      false,
    );
    assert.equal(dump().includes(value), false);
  }
  assert.ok(!dump().includes(proof));
  assert.equal(storage.size, 0);
  await signOut();
  authEnv = { ...configured, VAULT_WRAPPING_KEY: undefined };
  await verifyGoogle();
  const identity = await getAccount();
  assert.equal(identity.mode, "sealed");
  assert.equal(keySession(), undefined);
  await assert.rejects(memoryCall("read"), /열어/);
  await assert.rejects(memoryCall("challenge", { action: "register", reason: "add", confirm: true }));
  const state = await memoryState();
  await unlock(state, state.keys[0].id);
  assert.deepEqual((await readVault()).data, { ...data, home: refreshed });
  assert.equal((await listLetters()).length, 1);
  t.mock.method(Date, "now", () => now + 120000);
  assert.ok((await listLetters()).some((r) => r.body === "예약한 비밀"));
  await deleteAccount();
  assert.equal((await status()).signedIn, false);
  assert.equal(dump().includes(proof), false);
  assert.equal(
    [...stores.values()].some((s) => s.prepare("SELECT * FROM scheduled").get()),
    false,
  );
  await assert.rejects(readShare(result.id, result.key));
});

test("independent new account, second passkey, verified owner recovery, revocation and VMK rotation", async (t) => {
  const device = installCredentials(t, origin);
  await signOut();
  authEnv = { ...configured, VAULT_WRAPPING_KEY: undefined };
  await verifyGoogle("new");
  const signed = await getAccount();
  assert.equal(signed.mode, "setup");
  assert.equal((await (await jsonPost("access", {})).json()).key, undefined);
  await assert.rejects(memoryCall("challenge", { action: "register", reason: "migrate", confirm: true }));
  device.omitPRF = true;
  await assert.rejects(enroll(await memoryState(), "initialize", nop));
  assert.equal((await memoryState()).mode, "setup");
  device.omitPRF = false;
  let state = await enroll(await memoryState(), "initialize", nop);
  const first = state.keys[0].id;
  await writeVault("처음 쓴 기록", 1);
  await assert.rejects(memoryCall("revoke", { id: first }));
  state = await enroll(await memoryState(), "add", nop);
  assert.equal(state.keys.length, 2);
  const recovery = await createRecovery();
  state = await confirmRecovery(recovery.id);
  const second = state.keys[1].id;
  forgetMemory();
  await unlock(state, second);
  assert.equal((await readVault()).data, "처음 쓴 기록");
  await memoryCall("revoke", { id: first });
  forgetMemory();
  await assert.rejects(unlock(state, first));
  state = await memoryState();
  await assert.rejects(recover(state, "AD26R-" + token()));
  await recover(state, recovery.code);
  assert.equal((await readVault()).data, "처음 쓴 기록");
  const oldProof = keySession()!.proof;
  assert.ok(!dump().includes(recovery.code.slice(6)));
  const rotated = await enroll(state, "rotate", nop);
  assert.equal(rotated.generation, 2);
  assert.equal(rotated.recovery, false);
  assert.equal(rotated.keys.length, 1);
  assert.notEqual(oldProof, keySession()!.proof);
  await assert.rejects(memoryCall("read", {}, oldProof));
  await assert.rejects(unlock(rotated, second));
  await assert.rejects(recover(rotated, recovery.code));
  assert.equal((await readVault()).data, "처음 쓴 기록");
});

test("interrupted, inconsistent PRF or racing writes leave the old account readable", async (t) => {
  const device = installCredentials(t, origin);
  await writeVault("원본", 0);
  const state = await memoryState();
  device.changePRF = true;
  await assert.rejects(enroll(state, "migrate", nop));
  assert.equal((await memoryState()).mode, "legacy");
  assert.equal((await readVault()).data, "원본");
  device.changePRF = false;
  const controller = new AbortController();
  await assert.rejects(
    enroll(
      state,
      "migrate",
      (step) => {
        if (step === "check") controller.abort();
      },
      controller.signal,
    ),
  );
  assert.equal((await readVault()).data, "원본");
  const orig = globalThis.fetch;
  try {
    globalThis.fetch = async (path, options) => {
      if (String(path).endsWith("/memory/commit")) await writeVault("다른 기기 변경", 1);
      return orig(path, options);
    };
    await assert.rejects(enroll(state, "migrate", nop));
  } finally {
    globalThis.fetch = orig;
  }
  assert.equal((await readVault()).data, "다른 기기 변경");
  assert.equal((await memoryState()).mode, "legacy");
  assert.ok((await (await jsonPost("access", {})).json()).key);
});

test("locking invalidates server authorization, suspends only ciphertext, and handles a concurrent save", async (t) => {
  installCredentials(t, origin);
  const state = await enroll(await memoryState(), "migrate", nop);
  const proof = keySession()!.proof;
  const draft = suspendDraft("오프라인으로 쓴 한 줄", 1);
  assert.equal(keySession(), undefined);
  await memoryCall("lock");
  await draft;
  assert.equal((await status()).unlocked, false);
  await assert.rejects(memoryCall("read", {}, proof));
  assert.ok(!dump().includes("오프라인으로 쓴 한 줄"));
  assert.equal(storage.size, 0);
  await unlock(state, state.keys[0].id);
  assert.equal((await readVault()).data, "오프라인으로 쓴 한 줄");
  assert.equal((await readVault()).version, 2);
  await writeVault("저장이 먼저 끝난 내용", 2);
  await suspendDraft("저장이 먼저 끝난 내용", 2);
  await unlock(state, state.keys[0].id);
  assert.equal((await readVault()).conflict, false);
  await writeVault("다른 기기의 내용", 3);
  await suspendDraft("저장 대기 중이던 내용", 3);
  await unlock(state, state.keys[0].id);
  assert.equal((await readVault()).conflict, true);
  assert.equal((await resolveConflict("remote")).data, "다른 기기의 내용");
});

test("a stale key capability cannot read or enable recovery in another session", async (t) => {
  installCredentials(t, origin);
  const state = await enroll(await memoryState(), "migrate", nop);
  const oldProof = keySession()!.proof;
  const recovery = await createRecovery();
  await confirmRecovery(recovery.id);
  await signOut();
  await verifyGoogle();
  assert.equal((await status()).needsLegacyKey, false);
  await getAccount();
  await assert.rejects(memoryCall("recovered", { nextProof: oldProof, recoveryProof: token() }));
  await assert.rejects(memoryCall("read", {}, oldProof));
  await assert.rejects(memoryCall("revoke", { id: state.keys[0].id }, oldProof));
  assert.equal((await jsonPost("delete-setup", { confirm: true })).status, 403);
  await recover(await memoryState(), recovery.code);
  const verified = requests.filter((r) => r.url.endsWith("/memory/verify")).at(-1)!;
  await assert.rejects(memoryCall("verify", await verified.clone().json()));
  const now = Date.now();
  let clock = now;
  t.mock.method(Date, "now", () => clock);
  clock += 301000;
  await assert.rejects(memoryCall("challenge", { action: "register", reason: "add", confirm: true }));
  await memoryCall("challenge", { action: "unlock", id: state.keys[0].id });
  clock += 121000;
  await assert.rejects(memoryCall("verify", {}), /시간/);
  clock += 31 * 86400000;
  await assert.rejects(memoryCall("read"), /만료/);
});

test("protected writes and key rotation survive loss, oversized inputs and a lost commit response", async (t) => {
  installCredentials(t, origin);
  const state = await enroll(await memoryState(), "migrate", nop);
  loseResponse = true;
  const saved = await writeVault("전송한 기록", 1);
  assert.equal(saved.offline, true);
  assert.equal((await readVault()).version, 2);
  await assert.rejects(writeVault("x".repeat(1400000), 2));
  const abort = new AbortController();
  await assert.rejects(
    enroll(
      state,
      "rotate",
      (step) => {
        if (step === "check") abort.abort();
      },
      abort.signal,
    ),
  );
  assert.equal((await memoryState()).generation, 1);
  assert.equal((await readVault()).data, "전송한 기록");
  await unlock(state, state.keys[0].id);
  const network = globalThis.fetch;
  try {
    globalThis.fetch = (path, options) => {
      if (String(path).endsWith("/memory/commit")) loseResponse = true;
      return network(path, options);
    };
    await assert.rejects(enroll(await memoryState(), "rotate", nop));
  } finally {
    globalThis.fetch = network;
  }
  forgetMemory();
  const current = await memoryState();
  assert.equal(current.generation, 2);
  await unlock(current, current.keys[0].id);
  assert.equal((await readVault()).data, "전송한 기록");
});

test("a setup-only account can be cancelled, an existing member cannot be silently recreated", async (t) => {
  installCredentials(t, origin);
  await signOut();
  await verifyGoogle("setup-only");
  assert.equal((await getAccount()).mode, "setup");
  assert.equal((await jsonPost("delete-setup", { confirm: false })).ok, false);
  assert.equal((await jsonPost("delete-setup", { confirm: true })).ok, true);
  assert.equal((await status()).signedIn, false);
  await verifyGoogle("setup-only");
  const next = await getAccount();
  await enroll(await memoryState(), "initialize", nop);
  await signOut();
  stores.get("member:" + next.vault)!.exec("DELETE FROM identity_record");
  await verifyGoogle("setup-only");
  assert.equal((await jsonPost("session", {})).status, 403);
  assert.equal((await status()).signedIn, false);
});

test("deletion retry requires a committed owner request, survives logout and is idempotent", async (t) => {
  installCredentials(t, origin);
  const state = await enroll(await memoryState(), "migrate", nop);
  const share = await saveShare({ title: "탈퇴 중단 시험" });
  const name = "member:" + state.vault;
  const sql = storesSql.get(name)!;
  await retryConfirmedRemoval(sql, db);
  assert.equal((await readVault()).version, 1);
  const row = stores.get(name)!.prepare("SELECT payload FROM identity_record").get()!;
  const member = JSON.parse(String(row.payload));
  const remove = { op: "remove", hash: member.sessions[0].hash, member: state.vault } as const;
  assert.equal(runAuth(sql, { ...remove, login: token() }).ok, false);
  assert.ok(runAuth(sql, { ...remove, login: member.login }).ok);
  await signOut();
  await retryConfirmedRemoval(sql, db);
  await retryConfirmedRemoval(sql, db);
  assert.equal(stores.get(name)!.prepare("SELECT payload FROM identity_record").get(), undefined);
  assert.equal(stores.get(name)!.prepare("SELECT name FROM memory_items").get(), undefined);
  await assert.rejects(readShare(share.id, share.key));
});

test("an isolated SQLite restore preserves sealed access, revoked keys and the original mailbox", async (t) => {
  installCredentials(t, origin);
  const link = await saveShare({ title: "같은 편지함" });
  const { publicKey } = await readShare(link.id, link.key);
  await sendLetter(publicKey, { from: "봄", body: "돌아온 기록" });
  await sendLetter(publicKey, { from: "봄", body: "내년의 나" }, Date.now() + 86400000);
  const original = { ...fresh, home: link, name: "은하수" };
  await writeVault(original, 0);
  const start = await enroll(await memoryState(), "migrate", nop);
  const two = await enroll(start, "add", nop);
  await memoryCall("revoke", { id: start.keys[0].id });
  await signOut();

  // Snapshot the synthetic test databases after logout. Restore to new,
  // isolated in-memory stores. Never import a production file or user SQL.
  const tables = ["document", "letters", "scheduled", "migration", "identity_record", "memory_items"] as const;
  const snapshot = Array.from(stores, ([name, db]) => ({
    name,
    tables: tables.flatMap((table) => {
      const schema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table);
      if (!schema) return [];
      return [{ table, schema: String(schema.sql), rows: db.prepare("SELECT * FROM " + table).all() }];
    }),
  }));
  clearStorage();
  for (const item of snapshot) {
    const restored = new DatabaseSync(":memory:");
    for (const { table, schema, rows } of item.tables) {
      restored.exec(schema);
      for (const row of rows) {
        const values = Object.values(row);
        restored
          .prepare("INSERT INTO " + table + " VALUES (" + values.map(() => "?").join(",") + ")")
          .run(...values);
      }
    }
    stores.set(item.name, restored);
  }
  authEnv = { ...configured, VAULT_WRAPPING_KEY: undefined };
  await verifyGoogle();
  assert.equal((await getAccount()).mode, "sealed");
  await assert.rejects(unlock(two, start.keys[0].id));
  const live = await memoryState();
  assert.equal(live.keys.length, 1);
  await unlock(live, live.keys[0].id);
  assert.deepEqual((await readVault()).data, original);
  assert.equal((await readShare(link.id, link.key)).publicKey, publicKey);
  assert.deepEqual(
    (await listLetters()).map((x) => x.body),
    ["돌아온 기록"],
  );
});

test("another valid protected account cannot use an unrelated credential, proof or recovery key", async (t) => {
  installCredentials(t, origin);
  const first = await enroll(await memoryState(), "migrate", nop);
  const recovery = await createRecovery();
  await confirmRecovery(recovery.id);
  const proof = keySession()!.proof;
  await signOut();
  await verifyGoogle("unrelated");
  assert.equal((await getAccount()).mode, "setup");
  const second = await enroll(await memoryState(), "initialize", nop);
  assert.notEqual(first.vault, second.vault);
  await assert.rejects(memoryCall("read", {}, proof));
  await assert.rejects(memoryCall("challenge", { action: "register", reason: "add", confirm: true }, proof));
  await assert.rejects(memoryCall("revoke", { id: first.keys[0].id }, proof));
  await assert.rejects(unlock(second, first.keys[0].id));
  const own = await createRecovery();
  await confirmRecovery(own.id);
  await assert.rejects(recover(await memoryState(), recovery.code));
  assert.deepEqual((await readVault()).data, fresh);
});

test("a missing legacy recipient key or corrupt staged copy never replaces the original vault", async (t) => {
  installCredentials(t, origin);
  const link = await saveShare({ title: "옛 주소" });
  const data = { home: link, name: "마지막 겨울" };
  await writeVault(data, 0);
  const state = await memoryState();
  const parent = stores.get("member:" + state.vault)!;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (path, options) => {
    const response = await realFetch(path, options);
    if (String(path).endsWith("/memory/review") && response.ok) {
      const copy = await response.json();
      copy.docs.diary = (copy.docs.diary[0] === "A" ? "B" : "A") + copy.docs.diary.slice(1);
      return Response.json(copy);
    }
    return response;
  };
  try {
    await assert.rejects(enroll(state, "migrate", nop));
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal((await memoryState()).mode, "legacy");
  assert.deepEqual((await readVault()).data, data);
  const record = parent.prepare("SELECT payload FROM identity_record").get()!;
  const mailbox = JSON.parse(String(record.payload)).mailbox;
  stores.get("keyring:" + mailbox)!.exec("DELETE FROM document");
  await assert.rejects(enroll(state, "migrate", nop));
  assert.equal((await memoryState()).mode, "legacy");
  assert.deepEqual((await readVault()).data, data);
});

test("a passkey owner saves a rolling invitation, reads a guest note and closes the room", async t => {
  const { ClosedRollingRoomError, createRollingRoom, readRollingRoom, postRollingNote, revokeRollingRoom } = await import("../lib/rolling");
  installCredentials(t, origin);
  await enroll(await memoryState(), "migrate", nop);
  const room = await createRollingRoom({ title: "동창회", prompt: "기억나는 날", host: "친구", theme: "cream" });
  const vault = await readVault();
  await writeVault({ ...fresh, rollingRooms: [room] }, vault.version);
  assert.deepEqual((await readVault<Diary>()).data?.rollingRooms, [room]);
  const session = new Map(cookies);
  cookies.clear();
  try {
    assert.equal((await readRollingRoom(room.id, room.key)).meta.title, "동창회");
    const original = { author: "손님", body: "봄 소풍", x: 25, y: 40, tilt: 2, paper: 0 };
    await postRollingNote(room.id, room.key, original);
    await postRollingNote(room.id, room.key, { ...original, body: "겨울 모임", font: "gowun", ink: [[[4, 5], [8, 10]]] });
  } finally {
    for (const [k, v] of session) cookies.set(k, v);
  }
  const notes = (await readRollingRoom(room.id, room.key)).notes;
  assert.equal(notes.find(note => note.body === "봄 소풍")?.font, undefined);
  assert.ok(notes.some(note => note.body === "봄 소풍"));
  const styled = notes.find(note => note.body === "겨울 모임");
  assert.equal(styled?.font, "gowun");
  assert.deepEqual(styled?.ink, [[[4, 5], [8, 10]]]);
  await revokeRollingRoom(room.id, room.key);
  await assert.rejects(readRollingRoom(room.id, room.key), ClosedRollingRoomError);
});
