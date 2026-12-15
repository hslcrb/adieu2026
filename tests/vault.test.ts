import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { after, beforeEach, test } from "node:test";
import type { SqlStorage } from "@cloudflare/workers-types";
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
    return { execute: async (command: StorageCommand) => runStorage(sql, command) };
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
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
} });
Object.defineProperty(globalThis, "location", { configurable: true, value: { origin } });
globalThis.fetch = async (path, options) => {
  if (offline) throw new TypeError("disconnected");
  const request = new Request(origin + path, options);
  requests.push(request.clone());
  const response = await handleApi(request, db);
  if (loseResponse) {
    loseResponse = false;
    throw new TypeError("response lost");
  }
  return response;
};

beforeEach(() => {
  clearStorage();
  for (const key of storage.keys()) if (!key.endsWith(":root")) storage.delete(key);
  requests.length = 0;
  offline = false;
  loseResponse = false;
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
  assert.deepEqual(await (await fetch("/api/mail", { headers: stranger })).json(), []);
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
  t.mock.method(Date, "now", () => 1_800_000_000_000);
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
