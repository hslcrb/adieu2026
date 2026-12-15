import { unsealKey, sealKey, identityFromKey, validWrappingKey } from "./keys";
import { exchangeCode, authorizationURL, callbackPath } from "./google";
import type { DurableObjectNamespace, SqlStorage } from "@cloudflare/workers-types";
import type { VaultStorage } from "./storage";

export type AuthEnv = { VAULT_WRAPPING_KEY?: string; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string };
type Namespace = DurableObjectNamespace<VaultStorage>;
type Session = { id: string; hash: string; mailbox: string; google: string };
type Member = {
  login: string; mailbox: string; google?: string; joined: number;
  sessions: { hash: string; expires: number; google?: string }[]; shares: string[]; removing?: boolean;
};
type Google = { envelope?: string; member?: string; ticket?: string; expires?: number };
type AuthReply = { envelope?: string;
  ok: boolean; mailbox?: string; google?: string; member?: string; shares?: string[]; missing?: boolean;
};
export type AuthCommand =
  | { op: "prepare" | "login"; login: string; mailbox: string; google: string; hash: string; create: boolean }
  | { op: "check" | "logout"; hash: string }
  | { op: "track" | "forget"; hash: string; share: string }
  | { op: "remove" | "finish"; hash: string; login: string }
  | { op: "issue" | "ticket" | "cancel"; ticket: string }
  | { op: "link"; member: string; ticket: string; envelope: string }
  | { op: "access"; member: string; envelope?: string }
  | { op: "unlink"; member: string };

const sessionSeconds = 30 * 86400;
const oauthSeconds = 600;
const sessionCookie = "__Host-adieu";
const flowCookie = "__Host-adieu-oauth";
const ticketCookie = "__Host-adieu-google";
const credential = /^[\w-]{43}$/;
const denied = { ok: false };

// A single SQLite row per pseudonymous identity. All updates run synchronously
// inside a Durable Object. The Google record holds a wrapped key, never clear key material.
export function runAuth(sql: SqlStorage, command: AuthCommand): AuthReply {
  sql.exec("CREATE TABLE IF NOT EXISTS identity_record (slot INTEGER PRIMARY KEY, payload TEXT NOT NULL) STRICT");
  const row = sql.exec<{ payload: string }>("SELECT payload FROM identity_record WHERE slot = 1").toArray()[0];
  const store = (value: Member | Google) => {
    sql.exec("INSERT INTO identity_record (slot, payload) VALUES (1, ?) ON CONFLICT(slot) DO UPDATE SET payload = excluded.payload", JSON.stringify(value));
    return { ok: true };
  };
  const drop = () => {
    sql.exec("DELETE FROM identity_record");
    return { ok: true };
  };
  const now = Date.now();
  if (command.op === "access" || command.op === "issue" || command.op === "cancel" || command.op === "ticket" || command.op === "link" || command.op === "unlink") {
    const google: Google = row ? JSON.parse(row.payload) : {};
    if (command.op === "access") {
      if (!google.member || google.member !== command.member) return denied;
      if (!google.envelope && command.envelope) {
        google.envelope = command.envelope;
        store(google);
      }
      return { ok: true, envelope: google.envelope };
    }
    if (command.op === "unlink") return google.member === command.member ? drop() : denied;
    if (command.op === "issue") return store({ ...google, ticket: command.ticket, expires: now + oauthSeconds * 1000 });
    if (google.ticket !== command.ticket || !google.expires || google.expires <= now) return denied;
    if (command.op === "cancel") return google.member ? store({ member: google.member, envelope: google.envelope }) : drop();
    if (command.op === "ticket") return { ok: true, member: google.member, envelope: google.envelope };
    if (command.op !== "link" || (google.member && google.member !== command.member)) return denied;
    // Consume and bind in the same turn. A concurrent redemption sees no ticket.
    return store({ member: command.member, envelope: google.envelope ?? command.envelope });
  }
  let member: Member | undefined = row && JSON.parse(row.payload);
  if (command.op === "prepare" || command.op === "login") {
    if (!credential.test(command.google)) return denied;
    if (!member && !command.create) return { ok: false, missing: true };
    member ??= { login: command.login, mailbox: command.mailbox, sessions: [], shares: [], joined: now };
    if (member.login !== command.login || member.mailbox !== command.mailbox || member.removing ||
        (member.google && member.google !== command.google)) return denied;
    if (command.op === "prepare") return { ok: true };
    member.google = command.google;
    // Earlier releases issued unmarked sessions, including for some linked users.
    // Signing in again must never promote those old sessions to verified sessions.
    member.sessions = member.sessions.filter(s => s.google === command.google && s.expires > now).slice(-9);
    member.sessions.push({ hash: command.hash, google: command.google, expires: now + sessionSeconds * 1000 });
    return { ...store(member), google: member.google };
  }
  if (!("hash" in command) || !member?.google || !credential.test(member.google) ||
      !member.sessions.some(s => s.google === member.google && s.hash === command.hash && s.expires > now)) return denied;
  if (command.op === "logout") {
    member.sessions = member.sessions.filter(s => s.hash !== command.hash && s.expires > now);
    return store(member);
  }
  if (command.op === "remove" || command.op === "finish") {
    if (command.login !== member.login) return denied;
    if (command.op === "finish") return member.removing ? drop() : denied;
    member.removing = true;
    return { ...store(member), mailbox: member.mailbox, shares: member.shares, google: member.google };
  }
  if (member.removing) return denied;
  if (command.op === "track" && !member.shares.includes(command.share)) {
    // Reserve space for the complete deletion cascade within the Free subrequest budget.
    if (member.shares.length >= 32) return denied;
    member.shares.push(command.share);
    return store(member);
  }
  if (command.op === "forget") {
    member.shares = member.shares.filter(id => id !== command.share);
    return store(member);
  }
  return { ok: true, mailbox: member.mailbox, google: member.google };
}

function base64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function random() { return base64(crypto.getRandomValues(new Uint8Array(32))); }

async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(bytes));
}

function cookie(request: Request, name: string) {
  return (request.headers.get("Cookie") ?? "").split(";").map(part => part.trim())
    .find(part => part.startsWith(name + "="))?.slice(name.length + 1);
}

function setCookie(response: Response, name: string, value = "", seconds = 0) {
  response.headers.append("Set-Cookie", name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + seconds);
  return response;
}

function result(data: object, status = 200) {
  return Response.json(data, { status, headers: {
    "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
  } });
}

async function parseCookie(request: Request, name: string) {
  const parts = cookie(request, name)?.split(".");
  if (!parts || parts.length !== 2 || !parts.every(v => credential.test(v))) return null;
  return { id: parts[0], hash: await digest(name + "/" + parts[1]) };
}

export async function activeSession(request: Request, ns: Namespace): Promise<Session | null> {
  const session = await parseCookie(request, sessionCookie);
  if (!session) return null;
  const info = await ns.getByName("member:" + session.id).auth({ op: "check", hash: session.hash });
  return info.ok && info.mailbox && info.google ? { ...session, mailbox: info.mailbox, google: info.google } : null;
}

async function googleTicket(request: Request, ns: Namespace) {
  const ticket = await parseCookie(request, ticketCookie);
  if (!ticket) return null;
  const info = await ns.getByName("google:" + ticket.id).auth({ op: "ticket", ticket: ticket.hash });
  return info.ok ? { ...ticket, member: info.member, envelope: info.envelope } : null;
}


async function start(url: URL, client: string) {
  const verifier = random();
  const state = random();
  const nonce = random();
  const response = result({ url: authorizationURL(url.origin,client,state,nonce,await digest(verifier)) });
  setCookie(response, ticketCookie);
  return setCookie(response, flowCookie, [state, verifier, Date.now(), nonce].join("."), oauthSeconds);
}

async function callback(request: Request, ns: Namespace, env: AuthEnv) {
  const url = new URL(request.url);
  const redirect = (status: string) => {
    const response = new Response(null, { status: 303, headers: {
      Location: url.origin + "/?adieu_google=" + status,
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
    } });
    return setCookie(response, flowCookie);
  };
  const parts = cookie(request, flowCookie)?.split(".");
  const params = url.searchParams;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect("client");
  if (!parts || parts.length !== 4 || !credential.test(parts[0]) || !credential.test(parts[1]) ||
      !credential.test(parts[3]) || !/^\d{13}$/.test(parts[2]) ||
      params.getAll("state").length !== 1 || parts[0] !== params.get("state")) return redirect("state");
  const age = Date.now()-Number(parts[2]);
  if (age < -30000 || age > oauthSeconds * 1000) return redirect("expired");
  if (params.has("error")) return redirect(params.get("error")==="access_denied"?"cancelled":"provider");
  const code = params.get("code");
  if (!code || code.length > 4096 || params.getAll("code").length !== 1 ||
    (params.has("iss") && (params.getAll("iss").length !== 1 || params.get("iss") !== "https://accounts.google.com"))) return redirect("state");
  const identity = await exchangeCode({
    origin:url.origin, client:env.GOOGLE_CLIENT_ID, secret:env.GOOGLE_CLIENT_SECRET, code,
    verifier:parts[1], nonce:parts[3],
  });
  if ("error" in identity) return redirect(identity.error);
  try {
    const google = await digest("adieu/google/" + identity.sub);
    const token = random();
    const issued = await ns.getByName("google:" + google).auth({ op: "issue", ticket: await digest(ticketCookie + "/" + token) });
    if(!issued.ok) return redirect("storage");
    return setCookie(redirect("ready"), ticketCookie, google + "." + token, oauthSeconds);
  } catch {
    return redirect("storage");
  }
}

// Legacy data may only be migrated when its key matches an already authenticated
// Google account. Never assign a browser's unrelated records to a new account.
async function migrate(value: unknown, expected: string) {
  if (typeof value !== "string" || !credential.test(value)) return null;
  const account = await identityFromKey(value);
  return account.id === expected ? value : null;
}

async function access(request: Request, ns: Namespace, body: Record<string, unknown>, kek: string) {
  const session = await activeSession(request, ns);
  if (!session) return result({ error: "login" }, 401);
  const { id, google } = session;
  const identity = ns.getByName("google:" + google);
  let record = await identity.auth({ op: "access", member: id });
  if (!record.ok) return result({ error: "login" }, 401);
  if (!record.envelope) {
    const secret = await migrate(body.legacy, id);
    if (!secret) return result({ error: "migration" }, 409);
    record = await identity.auth({ op: "access", member: id, envelope: await sealKey(kek, google, id, secret) });
  }
  if (!record.ok || !record.envelope) return result({ error: "account" }, 403);
  const key = await unsealKey(kek, google, id, record.envelope);
  return result({ key, vault: id, signedIn: true, googleLinked: true });
}

async function login(request: Request, ns: Namespace, body: Record<string, unknown>, kek: string) {
  const ticket = await googleTicket(request, ns);
  if (!ticket) return result({ error: "google" }, 403);
  const key = !ticket.member ? random() : ticket.envelope
    ? await unsealKey(kek, ticket.id, ticket.member, ticket.envelope)
    : await migrate(body.legacy, ticket.member);
  if (!key) return result({ error: "migration" }, 409);
  const { id, mailbox, login } = await identityFromKey(key);
  if (ticket.member && id !== ticket.member) return result({ error: "account" }, 403);
  const secret = random();
  const hash = await digest(sessionCookie + "/" + secret);
  const member = ns.getByName("member:" + id);
  const identity = ns.getByName("google:" + ticket.id);
  const command = { login, hash, mailbox, google: ticket.id, create: !ticket.member || !!ticket.envelope };
  const prepared = await member.auth({ op: "prepare", ...command });
  if (!prepared.ok) return result({ error: "account" }, 403);
  const envelope = ticket.envelope ?? await sealKey(kek, ticket.id, id, key);
  const linked = await identity.auth({ op: "link", ticket: ticket.hash, member: id, envelope });
  if (!linked.ok) return result({ error: "google" }, 403);
  // Recheck atomically at session creation, in case another Google identity
  // claimed a previously unlinked legacy vault while the ticket was redeemed.
  const registered = await member.auth({ op: "login", ...command });
  if (!registered.ok) {
    if (!ticket.member) await identity.auth({ op: "unlink", member: id });
    return result({ error: "account" }, 403);
  }
  const previous = await parseCookie(request, sessionCookie);
  if (previous) await ns.getByName("member:" + previous.id).auth({ op: "logout", hash: previous.hash });
  const response = result({ key, vault: id, signedIn: true, googleLinked: !!registered.google });
  setCookie(response, ticketCookie);
  return setCookie(response, sessionCookie, id + "." + secret, sessionSeconds);
}

async function remove(request: Request, ns: Namespace, body: Record<string, unknown>) {
  const session = await parseCookie(request, sessionCookie);
  if (!session || body.confirm !== true || typeof body.proof !== "string" || !credential.test(body.proof)) {
    return result({ error: "login" }, 401);
  }
  const member = ns.getByName("member:" + session.id);
  const proof = { hash: session.hash, login: await digest("adieu/login/" + body.proof) };
  const account = await member.auth({ op: "remove", ...proof });
  if (!account.ok || !account.mailbox) return result({ error: "login" }, 401);
  await Promise.all([
    ns.getByName("vault:" + session.id).execute({ op: "purge" }),
    ns.getByName("keyring:" + account.mailbox).execute({ op: "purge" }),
    ...(account.shares ?? []).map(id => ns.getByName("share:" + id).execute({ op: "purge" })),
  ]);
  if (account.google) {
    await ns.getByName("google:" + account.google).auth({ op: "unlink", member: session.id });
  }
  await member.auth({ op: "finish", ...proof });
  return clearCookies();
}

function clearCookies() {
  const response = result({ ok: true });
  for (const name of [sessionCookie, flowCookie, ticketCookie]) setCookie(response, name);
  return response;
}

export async function handleAuth(request: Request, ns: Namespace, env: AuthEnv) {
  const url = new URL(request.url);
  env={VAULT_WRAPPING_KEY: env.VAULT_WRAPPING_KEY?.trim(), GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID?.trim(), GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET?.trim()};
  const enabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && validWrappingKey(env.VAULT_WRAPPING_KEY));
  if (url.pathname === callbackPath && request.method === "GET") return callback(request, ns, env);
  if (url.pathname === "/api/auth/status" && request.method === "GET") {
    const session = await activeSession(request, ns);
    const ticket = enabled ? await googleTicket(request, ns) : null;
    return result({
      signedIn: !!session, googleEnabled: enabled, googleLinked: !!session?.google,
      vault: session?.id, pending: !!ticket, target: ticket?.member,
    });
  }
  if (request.method !== "POST") return result({ error: "method" }, 405);
  if (url.pathname === "/api/auth/logout") {
    const session = await parseCookie(request, sessionCookie);
    if (session) await ns.getByName("member:" + session.id).auth({ op: "logout", hash: session.hash });
    const ticket = await parseCookie(request, ticketCookie);
    if (ticket) await ns.getByName("google:" + ticket.id).auth({ op: "cancel", ticket: ticket.hash });
    return clearCookies();
  }
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json" ||
      Number(request.headers.get("Content-Length")) > 2048) return result({ error: "type" }, 400);
  const reader = request.body?.getReader();
  if (!reader) return result({ error: "input" }, 400);
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (text.length + value.length > 2048) {
      void reader.cancel().catch(() => undefined);
      return result({ error: "size" }, 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  let body;
  try { body = JSON.parse(text); } catch { return result({ error: "input" }, 400); }
  if (!body || typeof body !== "object") return result({ error: "input" }, 400);
  if (url.pathname === "/api/auth/session" || url.pathname === "/api/auth/access") {
    if (!enabled) return result({ error: "google" }, 403);
    return url.pathname.endsWith("/access") ? access(request, ns, body, env.VAULT_WRAPPING_KEY!) : login(request, ns, body, env.VAULT_WRAPPING_KEY!);
  }
  if (url.pathname === "/api/auth/delete") return remove(request, ns, body);
  if (url.pathname === "/api/auth/google/start") {
    if (!enabled) return result({ error: "unavailable" }, 503);
    return start(url, env.GOOGLE_CLIENT_ID!);
  }
  return result({ error: "input" }, 400);
}
