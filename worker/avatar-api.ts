import type { DurableObjectNamespace, SqlStorage } from "@cloudflare/workers-types";
import { activeSession, hasAccess } from "./auth";
import type { VaultStorage } from "./storage";

export type AvatarMime = "image/webp" | "image/jpeg";

export type AvatarRecord = {
  box: string;
  version: number;
  generation: number;
  mime: AvatarMime;
  bytes: number;
  updatedAt: number;
};

export type AvatarCommand =
  | { op: "avatar-read" | "avatar-delete" }
  | {
      op: "avatar-write";
      version: number;
      generation: number;
      box: string;
      mime: AvatarMime;
      bytes: number;
    };

type Namespace = DurableObjectNamespace<VaultStorage>;

export const maxAvatarPayload = 260_000;
export const maxAvatarBox = 245_000;
export const maxAvatarBytes = 160_000;
const allowedMimes = new Set<AvatarMime>(["image/webp", "image/jpeg"]);
const forbiddenKeys = new Set(["__proto__", "constructor", "prototype"]);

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

// Reject prototype-pollution keys at any depth before trusting parsed JSON.
export function hasForbiddenJsonKeys(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((item) => hasForbiddenJsonKeys(item, depth + 1));
  for (const key of Object.keys(value)) {
    if (forbiddenKeys.has(key)) return true;
    if (hasForbiddenJsonKeys((value as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

export function initializeAvatarStorage(sql: SqlStorage) {
  sql.exec(
    "CREATE TABLE IF NOT EXISTS avatar (" +
      "slot INTEGER PRIMARY KEY CHECK(slot = 1), " +
      "version INTEGER NOT NULL, " +
      "generation INTEGER NOT NULL, " +
      "box TEXT NOT NULL, " +
      "mime TEXT NOT NULL, " +
      "bytes INTEGER NOT NULL, " +
      "updatedAt INTEGER NOT NULL" +
      ") STRICT",
  );
}

export function runAvatarStorage(sql: SqlStorage, command: AvatarCommand) {
  initializeAvatarStorage(sql);
  switch (command.op) {
    case "avatar-read":
      return (
        sql
          .exec<AvatarRecord>(
            "SELECT box, version, generation, mime, bytes, updatedAt FROM avatar WHERE slot = 1",
          )
          .toArray()[0] ?? null
      );
    case "avatar-delete":
      sql.exec("DELETE FROM avatar WHERE slot = 1");
      return true;
    case "avatar-write": {
      const { version, generation, box, mime, bytes } = command;
      const now = Date.now();
      const result =
        version === 0
          ? sql.exec(
              "INSERT INTO avatar (slot, version, generation, box, mime, bytes, updatedAt) VALUES (1, 1, ?, ?, ?, ?, ?) ON CONFLICT(slot) DO NOTHING",
              generation,
              box,
              mime,
              bytes,
              now,
            )
          : sql.exec(
              "UPDATE avatar SET version = version + 1, generation = ?, box = ?, mime = ?, bytes = ?, updatedAt = ? WHERE slot = 1 AND version = ?",
              generation,
              box,
              mime,
              bytes,
              now,
              version,
            );
      if (result.rowsWritten > 0) return { ok: true as const, version: version + 1, updatedAt: now };
      // Idempotent retry when a previous commit succeeded but the response dropped.
      const existing = sql
        .exec<{ updatedAt: number }>(
          "SELECT updatedAt FROM avatar WHERE slot = 1 AND version = ? AND generation = ? AND box = ? AND mime = ? AND bytes = ?",
          version + 1,
          generation,
          box,
          mime,
          bytes,
        )
        .toArray()[0];
      if (existing) return { ok: true as const, version: version + 1, updatedAt: existing.updatedAt };
      return { ok: false as const };
    }
  }
}

async function legacyVaultOwnerId(request: Request): Promise<string | null> {
  const match = /^Bearer ([\w-]{43})$/.exec(request.headers.get("Authorization") || "");
  if (!match) return null;
  const input = new TextEncoder().encode(`adieu:v1/vault/${match[1]}`);
  const hash = await crypto.subtle.digest("SHA-256", input);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .slice(0, 43);
}

async function readAvatarBody(request: Request) {
  const contentType = request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (!request.body || contentType !== "application/json") return { status: 415 as const };
  const rawLength = request.headers.get("Content-Length");
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength.trim())) return { status: 400 as const };
    if (Number(rawLength) > maxAvatarPayload) return { status: 413 as const };
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let left = maxAvatarPayload;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      left -= value.byteLength;
      if (left < 0) {
        void reader.cancel().catch(() => undefined);
        return { status: 413 as const };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return { status: 400 as const };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { status: 400 as const };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || hasForbiddenJsonKeys(parsed)) {
    return { status: 400 as const };
  }
  return { status: 200 as const, body: parsed as Record<string, unknown> };
}

// Dedicated zero-knowledge encrypted profile photo API.
// The server stores only authenticated ciphertext envelopes and coarse metadata.
export async function handleAvatarApi(request: Request, namespace: Namespace): Promise<Response> {
  const method = request.method;
  if (method !== "GET" && method !== "PUT" && method !== "DELETE") {
    return json({ error: 405 }, 405);
  }

  const session = await activeSession(request, namespace);
  if (!session) return json({ error: 401 }, 401);
  if (session.mode === "setup") return json({ error: 403 }, 403);
  if (!(await hasAccess(session, request))) return json({ error: 403 }, 403);

  // Legacy accounts must also present their derived vault capability token.
  if (session.mode === "legacy") {
    const owned = await legacyVaultOwnerId(request);
    if (!owned || owned !== session.id) return json({ error: 403 }, 403);
  }

  const stub = namespace.getByName("avatar:" + session.id);

  if (method === "GET") {
    const row = (await stub.execute({ op: "avatar-read" })) as AvatarRecord | null;
    if (!row) return json({ box: null, version: 0, generation: 0 });
    return json(row);
  }

  if (method === "DELETE") {
    await stub.execute({ op: "avatar-delete" });
    return json({ ok: true });
  }

  const parsed = await readAvatarBody(request);
  if (parsed.status !== 200) return json({ error: parsed.status }, parsed.status);
  const { box, version, generation, mime, bytes } = parsed.body;

  const expectedGeneration = session.mode === "sealed" ? (session.generation ?? 0) : 0;
  const minBox = session.mode === "sealed" ? 164 : 39;

  if (
    typeof box !== "string" ||
    box.length < minBox ||
    box.length > maxAvatarBox ||
    /[^\w-]/.test(box) ||
    !Number.isSafeInteger(version) ||
    Number(version) < 0 ||
    Number(version) >= Number.MAX_SAFE_INTEGER ||
    !Number.isSafeInteger(generation) ||
    Number(generation) !== expectedGeneration ||
    typeof mime !== "string" ||
    !allowedMimes.has(mime as AvatarMime) ||
    !Number.isSafeInteger(bytes) ||
    Number(bytes) < 1 ||
    Number(bytes) > maxAvatarBytes
  ) {
    return json({ error: 400 }, 400);
  }

  const writeResult = (await stub.execute({
    op: "avatar-write",
    version: Number(version),
    generation: Number(generation),
    box,
    mime: mime as AvatarMime,
    bytes: Number(bytes),
  })) as { ok: true; version: number; updatedAt: number } | { ok: false };

  if (!writeResult.ok) return json({ error: 409 }, 409);
  return json({
    version: writeResult.version,
    generation: expectedGeneration,
    mime,
    bytes: Number(bytes),
    updatedAt: writeResult.updatedAt,
  });
}
