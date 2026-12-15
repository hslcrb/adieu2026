import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "node:test";
import type { SqlStorage } from "@cloudflare/workers-types";
import { handleApi, initializeStorage, runStorage, type StorageCommand } from "../worker/api";
import { prepareLetter } from "../lib/vault";

function setup(t: TestContext) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const sql = {
    exec(source: string, ...params: (number | string)[]) {
      const stmt = db.prepare(source);
      return source.startsWith("SELECT")
        ? { toArray: () => stmt.all(...params) }
        : { rowsWritten: Number(stmt.run(...params).changes) };
    },
  } as unknown as SqlStorage;
  const send = (command: StorageCommand) => runStorage(sql, command);
  const now = 1_802_000_000_000;
  const clock = t.mock.method(Date, "now", () => now);
  initializeStorage(sql);
  send({ op: "write", version: 0, box: "sealed-keyring" });
  return { send, sql, advance: (ms: number) => clock.mock.mockImplementation(() => now + ms), now };
}

test("only server time unlocks ciphertext in mail, including the export endpoint", (t) => {
  const { send, now, advance, sql } = setup(t);
  const deliverAt = now + 60000;
  const id = "a".repeat(22);
  const box = "early-read-must-never-return-this";
  const packet = { op: "post" as const, id, box, deliverAt };
  assert.equal(send({ op: "post", id: "old", box: "legacy" }), true);
  assert.equal(send(packet), true);
  initializeStorage(sql);
  advance(59999);
  assert.equal(JSON.stringify(send({ op: "list" })).includes(box), false);
  const waiting = JSON.parse(JSON.stringify(send({ op: "inbox" })));
  assert.equal(waiting.serverTime, deliverAt - 1);
  assert.deepEqual(waiting.scheduled, [{ id, createdAt: now, deliverAt }]);
  assert.equal(waiting.letters[0].box, "legacy");
  assert.equal(JSON.stringify(waiting).includes(box), false);
  assert.equal(send({ op: "delete", id }), false);
  advance(60000);
  const arrived = JSON.parse(JSON.stringify(send({ op: "inbox" })));
  assert.deepEqual(arrived.scheduled, []);
  assert.deepEqual(arrived.letters[0], { id, createdAt: now, deliverAt, box });
  assert.deepEqual(arrived.letters, JSON.parse(JSON.stringify(send({ op: "list" }))));
  assert.equal(send({ op: "delete", id }), false);
  assert.equal(send({ op: "delete", id: "old" }), true);
  assert.equal(send(packet), true);
  assert.equal(JSON.parse(JSON.stringify(send({ op: "list" }))).length, 1);
  send({ op: "purge" });
  assert.deepEqual(send({ op: "list" }), []);
  assert.equal(send({ ...packet, deliverAt: deliverAt + 5 }), false);
});

test("retries cannot change the contents, timing, or switch between instant and scheduled", (t) => {
  const { send, now } = setup(t);
  const packet = { op: "post" as const, id: "b".repeat(22), box: "sealed", deliverAt: now + 120000 };
  for (const deliverAt of [now, now - 1, NaN, Infinity, now + 0.5, 253402300800000]) {
    assert.equal(send({ ...packet, deliverAt }), "invalid-time");
  }
  assert.equal(send(packet), true);
  assert.equal(send(packet), true);
  assert.equal(send({ ...packet, box: "substitute" }), "conflict");
  assert.equal(send({ ...packet, deliverAt: undefined }), "conflict");
  assert.equal(send({ ...packet, deliverAt: now + 4000 }), "conflict");
  assert.deepEqual(send({ op: "list" }), []);
  for (let i = 0; i < 11; ++i) assert.equal(send({ op: "post", id: String(i), box: "legacy" }), true);
  assert.equal(send({ ...packet, id: "full" }), false);
  assert.equal(send(packet), true);
});

test("anonymous callers cannot enumerate sealed envelopes or schedule messages", async () => {
  const namespace = {} as Parameters<typeof handleApi>[1];
  const origin = "https://example.invalid";
  for (const [path, method] of [["inbox", "GET"], ["x".repeat(43), "POST"], ["a".repeat(22), "DELETE"]]) {
    const request = new Request(origin + "/api/mail/" + path, { method, headers: { Origin: origin } });
    assert.equal((await handleApi(request, namespace)).status, 401);
  }
});

test("a friend's encrypted envelope is bound to its original delivery time", async () => {
  const ecdh = { name: "ECDH", namedCurve: "P-256" };
  const recipient = await crypto.subtle.generateKey(ecdh, true, ["deriveBits"]);
  const publicKey = "a".repeat(43) + "." + Buffer.from(await crypto.subtle.exportKey("raw", recipient.publicKey)).toString("base64url");
  const letter = { from: "그해 겨울의 나", body: "마침내 봄이 왔지" };
  const packet = await prepareLetter(publicKey, letter, Date.now() + 90000);
  assert.equal(JSON.stringify(packet).includes(letter.body), false);
  assert.equal(JSON.stringify(packet).includes(letter.from), false);
  const bytes = Buffer.from(packet.box, "base64url");
  const ephemeral = await crypto.subtle.importKey("raw", bytes.subarray(0, 65), ecdh, false, []);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: ephemeral }, recipient.privateKey, 256);
  const material = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const open = async (deliverAt: number) => {
    const context = "mail/" + publicKey + "/" + packet.id + "/at/" + deliverAt;
    const key = await crypto.subtle.deriveKey({
      name: "HKDF", hash: "SHA-256", salt: Buffer.from("adieu:v1"), info: Buffer.from(context),
    }, material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: bytes.subarray(65, 77), additionalData: Buffer.from("adieu:v1/" + context),
    }, key, bytes.subarray(77));
    return JSON.parse(new TextDecoder().decode(plain));
  };
  assert.deepEqual(await open(packet.deliverAt!), letter);
  await assert.rejects(open(packet.deliverAt! - 1));
  assert.notEqual((await prepareLetter(publicKey, letter, packet.deliverAt)).id, packet.id);
});
