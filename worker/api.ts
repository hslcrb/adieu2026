import { memoryApi } from "./memory-api";
import {
  handleAvatarApi,
  hasForbiddenJsonKeys,
  initializeAvatarStorage,
  runAvatarStorage,
  type AvatarCommand,
} from "./avatar-api";
import { activeSession, hasAccess, handleAuth, type AuthEnv } from "./auth";
import type { DurableObjectNamespace, SqlStorage } from "@cloudflare/workers-types";
import type { VaultStorage } from "./storage";

type Kind = "vault" | "share" | "keyring" | "rolling";
type Limiter = { limit(input: { key: string }): Promise<{ success: boolean }> };
const maxDocument = 1_870_000;
const maxLetter = 260_000;
const maxRollingNote = 16_000;
const idPattern = /^[A-Za-z0-9_-]{43}$/;
const blockedApiDests = new Set([
  "document",
  "iframe",
  "frame",
  "embed",
  "object",
  "script",
  "style",
  "image",
  "audio",
  "video",
  "track",
  "font",
]);

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Permitted-Cross-Domain-Policies": "none",
    },
  });
}

class InvalidRequest extends Error {
  constructor(readonly status: number) {
    super();
  }
}

// Never trust a caller-supplied record ID on owner operations.
async function ownedId(request: Request, kind: Kind) {
  const match = /^Bearer ([\w-]{43})$/.exec(request.headers.get("Authorization") || "");
  if (!match) throw new InvalidRequest(401);
  const input = new TextEncoder().encode(`adieu:v1/${kind}/${match[1]}`);
  const hash = await crypto.subtle.digest("SHA-256", input);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .slice(0, 43);
}

// Limit the stream itself, including requests without a Content-Length header.
async function payload(request: Request, max: number) {
  const reader = request.body?.getReader();
  const contentType = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (!reader || contentType !== "application/json") {
    throw new InvalidRequest(415);
  }
  let left = max + 128;
  const rawLength = request.headers.get("Content-Length");
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength.trim())) throw new InvalidRequest(400);
    if (Number(rawLength) > left) throw new InvalidRequest(413);
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      left -= value.byteLength;
      if (left < 0) {
        // A tee'd body can keep cancellation pending until the other branch drains.
        void reader.cancel().catch(() => undefined);
        throw new InvalidRequest(413);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch (e) {
    if (e instanceof InvalidRequest) throw e;
    throw new InvalidRequest(400);
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new InvalidRequest(400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || hasForbiddenJsonKeys(body)) {
    throw new InvalidRequest(400);
  }
  const box = body?.box;
  if (typeof box !== "string" || box.length < 39 || box.length > max || /[^\w-]/.test(box)) {
    throw new InvalidRequest(400);
  }
  return { box, version: body.version, id: body.id, deliverAt: body.deliverAt };
}

type Namespace = DurableObjectNamespace<VaultStorage>;
type DocumentRow = { version: number; box: string };
type LetterRow = { id: string; createdAt: number; box: string; deliverAt: number | null };

type RollingNoteRow = { id: string; createdAt: number; box: string };

export type StorageCommand =
  | { op: "read" | "exists" | "purge" }
  | { op: "freeze"; batch: string; version: number; until: number }
  | { op: "retire"; mailbox: boolean }
  | { op: "write"; version: number; box: string }
  | { op: "revoke" }
  | { op: "post"; id: string; box: string; deliverAt?: number }
  | { op: "list" | "inbox" }
  | { op: "delete"; id: string }
  | { op: "rolling-read" }
  | { op: "rolling-post"; id: string; box: string }
  | { op: "rolling-revoke" }
  | AvatarCommand;

// Each object owns one encrypted document. The mailbox document contains the
// sealed private key. No raw credentials or user identifiers reach SQLite.
export function initializeStorage(sql: SqlStorage) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS document (slot INTEGER PRIMARY KEY CHECK(slot = 1), version INTEGER NOT NULL, box TEXT NOT NULL) STRICT",
  );
  sql.exec(
    "CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY NOT NULL, createdAt INTEGER NOT NULL, box TEXT NOT NULL) STRICT",
  );
  sql.exec("CREATE INDEX IF NOT EXISTS received ON letters(createdAt DESC)");
  sql.exec(
    "CREATE TABLE IF NOT EXISTS migration (slot INTEGER PRIMARY KEY, batch TEXT NOT NULL, untilTime INTEGER NOT NULL, retired INTEGER NOT NULL) STRICT",
  );
  // Separate table keeps existing mailboxes usable without rewriting old rows.
  sql.exec(
    "CREATE TABLE IF NOT EXISTS scheduled (id TEXT PRIMARY KEY NOT NULL, createdAt INTEGER NOT NULL, deliverAt INTEGER NOT NULL, box TEXT NOT NULL) STRICT",
  );
  sql.exec(
    "CREATE TABLE IF NOT EXISTS rolling_notes (id TEXT PRIMARY KEY NOT NULL, createdAt INTEGER NOT NULL, box TEXT NOT NULL) STRICT",
  );
  sql.exec("CREATE INDEX IF NOT EXISTS rolling_order ON rolling_notes(createdAt ASC)");
  initializeAvatarStorage(sql);
}

// All related reads and writes are synchronous in one object, with no await
// between them. Conditional statements protect against stale browser versions.
export function runStorage(sql: SqlStorage, command: StorageCommand) {
  if (
    command.op === "avatar-read" ||
    command.op === "avatar-write" ||
    command.op === "avatar-delete" ||
    command.op === "avatar-retire-legacy"
  ) {
    return runAvatarStorage(sql, command);
  }
  switch (command.op) {
    case "exists":
      return sql.exec("SELECT 1 FROM document WHERE slot = 1").toArray().length > 0;
    case "freeze": {
      const v =
        sql.exec<{ version: number }>("SELECT version FROM document WHERE slot=1").toArray()[0]?.version ?? 0;
      if (v !== command.version || command.until <= Date.now()) return false;
      const changed = sql.exec(
        "INSERT INTO migration VALUES(1,?,?,0) ON CONFLICT(slot) DO UPDATE SET batch=excluded.batch,untilTime=excluded.untilTime WHERE retired=0 AND (untilTime<=? OR batch=excluded.batch)",
        command.batch,
        command.until,
        Date.now(),
      );
      return changed.rowsWritten === 1;
    }
    case "retire":
      sql.exec("INSERT OR REPLACE INTO migration VALUES(1,'',0,1)");
      if (command.mailbox) sql.exec("INSERT OR REPLACE INTO document VALUES(1,1,'v2')");
      else sql.exec("DELETE FROM document");
      return true;
    case "purge":
      sql.exec("DELETE FROM migration");
      sql.exec("DELETE FROM letters");
      sql.exec("DELETE FROM scheduled");
      sql.exec("DELETE FROM rolling_notes");
      sql.exec("DELETE FROM document");
      sql.exec("DELETE FROM avatar_box");
      sql.exec("DROP TABLE IF EXISTS avatar");
      return true;
    case "read":
      return sql.exec<DocumentRow>("SELECT box, version FROM document WHERE slot = 1").toArray()[0] ?? null;
    case "write": {
      if (sql.exec("SELECT 1 FROM migration WHERE retired=1 OR untilTime>?", Date.now()).toArray().length)
        return false;
      const { version, box } = command;
      const result =
        version === 0
          ? sql.exec(
              "INSERT INTO document (slot, version, box) VALUES (1, 1, ?) ON CONFLICT(slot) DO NOTHING",
              box,
            )
          : sql.exec(
              "UPDATE document SET box = ?, version = version + 1 WHERE slot = 1 AND version = ?",
              box,
              version,
            );
      // A response may have been lost after commit. Only the exact same ciphertext is a retry.
      return (
        result.rowsWritten > 0 ||
        sql.exec("SELECT 1 FROM document WHERE version = ? AND box = ?", version + 1, box).toArray().length > 0
      );
    }
    case "revoke":
      sql.exec("DELETE FROM document WHERE slot = 1");
      return true;
    case "post": {
      const { id, box, deliverAt } = command;
      const now = Date.now();
      // A response lost in transit must be safe to retry even after the deadline.
      const prior = sql
        .exec<{ box: string; deliverAt: number | null }>(
          "SELECT box, deliverAt FROM scheduled WHERE id = ? UNION ALL SELECT box, NULL FROM letters WHERE id = ?",
          id,
          id,
        )
        .toArray()[0];
      if (prior) return prior.box === box && prior.deliverAt === (deliverAt ?? null) ? true : "conflict";
      if (
        deliverAt !== undefined &&
        (!Number.isSafeInteger(deliverAt) || deliverAt <= now || deliverAt > 253402300799999)
      )
        return "invalid-time";
      if (!sql.exec("SELECT 1 FROM document WHERE slot = 1").toArray().length) return false;
      const quota = sql
        .exec<{ total: number; recent: number }>(
          "SELECT COUNT(*) AS total, COUNT(CASE WHEN createdAt > ? THEN 1 END) AS recent FROM " +
            "(SELECT createdAt FROM letters UNION ALL SELECT createdAt FROM scheduled)",
          now - 60_000,
        )
        .toArray()[0];
      if (quota.total >= 200 || quota.recent >= 12) return false;
      if (deliverAt === undefined) {
        sql.exec("INSERT INTO letters (id, createdAt, box) VALUES (?, ?, ?)", id, now, box);
      } else {
        sql.exec(
          "INSERT INTO scheduled (id, createdAt, deliverAt, box) VALUES (?, ?, ?, ?)",
          id,
          now,
          deliverAt,
          box,
        );
      }
      return true;
    }
    case "list":
    case "inbox": {
      // Do not fetch unopened ciphertext into the Worker. Both inbox and export
      // read the same view of delivered rows, at the object's own clock.
      const serverTime = Date.now();
      const letters = sql
        .exec<LetterRow>(
          "SELECT id, createdAt, box, NULL AS deliverAt FROM letters UNION ALL " +
            "SELECT id, createdAt, box, deliverAt FROM scheduled WHERE deliverAt <= ?",
          serverTime,
        )
        .toArray()
        .sort((a, b) => (b.deliverAt ?? b.createdAt) - (a.deliverAt ?? a.createdAt));
      if (command.op === "list") return letters;
      const scheduled = sql
        .exec<{ id: string; createdAt: number; deliverAt: number }>(
          "SELECT id, createdAt, deliverAt FROM scheduled WHERE deliverAt > ? ORDER BY deliverAt",
          serverTime,
        )
        .toArray();
      return { serverTime, letters, scheduled };
    }
    case "delete":
      if (sql.exec("SELECT 1 FROM scheduled WHERE id = ?", command.id).toArray().length) return false;
      sql.exec("DELETE FROM letters WHERE id = ?", command.id);
      return true;
    case "rolling-read": {
      const meta = sql.exec<DocumentRow>("SELECT box, version FROM document WHERE slot = 1").toArray()[0] ?? null;
      if (!meta) return null;
      const notes = sql
        .exec<RollingNoteRow>("SELECT id, createdAt, box FROM rolling_notes ORDER BY createdAt ASC")
        .toArray();
      return { meta, notes, serverTime: Date.now() };
    }
    case "rolling-post": {
      const { id, box } = command;
      const now = Date.now();
      const prior = sql.exec<{ box: string }>("SELECT box FROM rolling_notes WHERE id = ?", id).toArray()[0];
      if (prior) return prior.box === box ? true : "conflict";
      if (!sql.exec("SELECT 1 FROM document WHERE slot = 1").toArray().length) return "missing";
      const quota = sql
        .exec<{ total: number; recent: number }>(
          "SELECT COUNT(*) AS total, COUNT(CASE WHEN createdAt > ? THEN 1 END) AS recent FROM rolling_notes",
          now - 60_000,
        )
        .toArray()[0];
      if (quota.total >= 240 || quota.recent >= 20) return false;
      sql.exec("INSERT INTO rolling_notes (id, createdAt, box) VALUES (?, ?, ?)", id, now, box);
      return true;
    }
    case "rolling-revoke":
      sql.exec("DELETE FROM rolling_notes");
      sql.exec("DELETE FROM document WHERE slot = 1");
      return true;
  }
}

async function documentApi(request: Request, namespace: Namespace, kind: Kind, pathId?: string) {
  const method = request.method;
  if (kind === "share" ? !idPattern.test(pathId || "") : pathId !== undefined) {
    throw new InvalidRequest(404);
  }
  const id = kind === "share" && method === "GET" ? pathId! : await ownedId(request, kind);
  if (pathId && id !== pathId) throw new InvalidRequest(403);
  const session = kind === "share" && method === "GET" ? null : await activeSession(request, namespace);
  if (!session && !(kind === "share" && method === "GET")) throw new InvalidRequest(401);
  if (session && ((kind !== "share" && session.mode !== "legacy") || !(await hasAccess(session, request))))
    throw new InvalidRequest(403);
  if ((kind === "vault" && id !== session?.id) || (kind === "keyring" && id !== session?.mailbox)) {
    throw new InvalidRequest(403);
  }
  const stub = namespace.getByName(kind + ":" + id);
  if (method === "GET") {
    const row = await stub.execute({ op: "read" });
    if (!row && kind === "share") throw new InvalidRequest(404);
    return json(row ?? { box: null, version: 0 });
  }
  if (kind === "share" && method === "DELETE") {
    await stub.execute({ op: "revoke" });
    await namespace.getByName("member:" + session!.id).auth({ op: "forget", hash: session!.hash, share: id });
    return json({ ok: true });
  }
  if (method !== "PUT") throw new InvalidRequest(405);
  const { box, version } = await payload(request, kind === "keyring" ? 2048 : maxDocument);
  if (
    !Number.isSafeInteger(version) ||
    version < 0 ||
    version >= Number.MAX_SAFE_INTEGER ||
    (kind === "keyring" && version !== 0)
  )
    throw new InvalidRequest(400);
  if (kind === "share") {
    const tracked = await namespace
      .getByName("member:" + session!.id)
      .auth({ op: "track", hash: session!.hash, share: id });
    if (!tracked.ok) throw new InvalidRequest(429);
  }
  if (!(await stub.execute({ op: "write", box, version }))) throw new InvalidRequest(409);
  return json({ version: version + 1 });
}

// Collaborative E2EE Rolling Paper room. The room's symmetric key lives only in
// the URL fragment (#key). Anyone invited with the link can read & append
// encrypted notes; only the authenticated room owner can update or close it.
async function rollingApi(request: Request, namespace: Namespace, pathId?: string) {
  if (!pathId || !idPattern.test(pathId)) throw new InvalidRequest(404);
  const stub = namespace.getByName("rolling:" + pathId);
  if (request.method === "GET") {
    const data = await stub.execute({ op: "rolling-read" });
    if (!data) throw new InvalidRequest(404);
    return json(data);
  }
  if (request.method === "POST") {
    const { box, id } = await payload(request, maxRollingNote);
    if (typeof id !== "string" || !/^[\w-]{22}$/.test(id)) throw new InvalidRequest(400);
    const result = await stub.execute({ op: "rolling-post", id, box });
    if (result === "missing") throw new InvalidRequest(404);
    if (result === "conflict") throw new InvalidRequest(409);
    if (!result) throw new InvalidRequest(429);
    return json({ ok: true }, 201);
  }
  const id = await ownedId(request, "rolling");
  if (id !== pathId) throw new InvalidRequest(403);
  const session = await activeSession(request, namespace);
  if (!session) throw new InvalidRequest(401);
  if (!(await hasAccess(session, request))) throw new InvalidRequest(403);
  if (request.method === "DELETE") {
    await stub.execute({ op: "rolling-revoke" });
    return json({ ok: true });
  }
  if (request.method === "PUT") {
    const { box, version } = await payload(request, 16_000);
    if (!Number.isSafeInteger(version) || version < 0 || version >= Number.MAX_SAFE_INTEGER)
      throw new InvalidRequest(400);
    if (!(await stub.execute({ op: "write", box, version }))) throw new InvalidRequest(409);
    return json({ version: version + 1 });
  }
  throw new InvalidRequest(405);
}

async function mailApi(request: Request, namespace: Namespace, pathId?: string) {
  const session = await activeSession(request, namespace);
  if (!session) throw new InvalidRequest(401);
  if (!(await hasAccess(session, request))) throw new InvalidRequest(403);
  if (request.method === "POST" && pathId && idPattern.test(pathId)) {
    const { box, id, deliverAt } = await payload(request, maxLetter);
    if (deliverAt !== undefined && !Number.isSafeInteger(deliverAt)) throw new InvalidRequest(400);
    if (typeof id !== "string" || !/^[\w-]{22}$/.test(id) || box.length < 126) throw new InvalidRequest(400);
    const stub = namespace.getByName("keyring:" + pathId);
    const result = await stub.execute({ op: "post", id, box, deliverAt });
    if (result === "invalid-time") throw new InvalidRequest(422);
    if (result === "conflict") throw new InvalidRequest(409);
    if (!result) throw new InvalidRequest(429);
    return json({ ok: true }, 201);
  }
  if (session.mailbox !== (await ownedId(request, "keyring"))) throw new InvalidRequest(403);
  const stub = namespace.getByName("keyring:" + session.mailbox);
  if (request.method === "GET" && pathId === "inbox") return json(await stub.execute({ op: "inbox" }));
  if (request.method === "GET" && !pathId) {
    return json(await stub.execute({ op: "list" }));
  }
  if (request.method === "DELETE" && pathId && /^[\w-]{22}$/.test(pathId)) {
    if (!(await stub.execute({ op: "delete", id: pathId }))) throw new InvalidRequest(403);
    return json({ ok: true });
  }
  throw new InvalidRequest(405);
}

export async function handleApi(
  request: Request,
  namespace: Namespace,
  limiter?: Limiter,
  env: AuthEnv = {},
): Promise<Response> {
  try {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const secFetchSite = request.headers.get("Sec-Fetch-Site")?.toLowerCase();
    const secFetchDest = request.headers.get("Sec-Fetch-Dest")?.toLowerCase();
    const callback = request.method === "GET" && url.pathname === "/api/auth/google/callback";
    // Block cross-site AND same-site (other *.rhee.life subdomains) API calls,
    // as well as navigation/subresource element requests targeting JSON endpoints.
    if (
      !callback &&
      (((request.method !== "GET" || origin) && origin !== url.origin) ||
        (secFetchSite !== undefined && secFetchSite !== "same-origin") ||
        (secFetchDest !== undefined && blockedApiDests.has(secFetchDest)))
    ) {
      throw new InvalidRequest(403);
    }
    const parts = /^\/api\/(vault|keyring|share|mail|rolling)(?:\/([\w-]+))?$/.exec(url.pathname);

    if (limiter && (request.method !== "GET" || callback)) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const key = callback ? "cb:" + ip : ip;
      if (!(await limiter.limit({ key })).success) throw new InvalidRequest(429);
    }
    if (url.pathname.startsWith("/api/auth/")) return await handleAuth(request, namespace, env);
    if (url.pathname.startsWith("/api/memory/")) return await memoryApi(request, namespace);
    if (url.pathname === "/api/avatar") return await handleAvatarApi(request, namespace);
    if (!parts) throw new InvalidRequest(404);
    if (parts[1] === "mail") return await mailApi(request, namespace, parts[2]);
    if (parts[1] === "rolling") return await rollingApi(request, namespace, parts[2]);
    return await documentApi(request, namespace, parts[1] as Kind, parts[2]);
  } catch (error) {
    // Never put request contents, credentials or raw database errors in responses/logs.
    const status = error instanceof InvalidRequest ? error.status : 503;
    return json({ error: status }, status);
  }
}
