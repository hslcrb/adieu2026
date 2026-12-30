import type { KeyIndex } from "./security-store";
import { purgeSecurity, pruneSecurity } from "./security-store";
import type { Mode } from "../lib/memory-types";
import { unsealKey, sealKey, identityFromKey, validWrappingKey } from "./keys";
import { exchangeCode, authorizationURL, callbackPath } from "./google";
import type { DurableObjectNamespace, SqlStorage } from "@cloudflare/workers-types";
import type { VaultStorage } from "./storage";

export type AuthEnv = { VAULT_WRAPPING_KEY?: string; GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string };
type Namespace = DurableObjectNamespace<VaultStorage>;
export type Session = {
  generation?: number;
  mode: Mode;
  access?: string;
  cleaning?: boolean;
  id: string;
  hash: string;
  mailbox: string;
  google: string;
};
export type Member = {
  memory?: KeyIndex;
  setup?: boolean;
  login: string;
  mailbox: string;
  google?: string;
  joined: number;
  sessions: { issued?: number; unlocked?: number; hash: string; expires: number; google?: string }[];
  shares: string[];
  removing?: boolean;
  removalId?: string;
};
type Google = {
  provisioning?: boolean;
  modern?: boolean;
  envelope?: string;
  member?: string;
  ticket?: string;
  expires?: number;
};
type AuthReply = {
  generation?: number;
  provisioning?: boolean;
  access?: string;
  mode?: Mode;
  cleaning?: boolean;
  modern?: boolean;
  envelope?: string;
  ok: boolean;
  mailbox?: string;
  google?: string;
  member?: string;
  shares?: string[];
  missing?: boolean;
};
export type AuthCommand =
  | { op: "prepare" | "login"; login: string; mailbox: string; google: string; hash: string; create: boolean }
  | { op: "check" | "logout"; hash: string }
  | { op: "track" | "forget"; hash: string; share: string }
  | { op: "remove"; hash: string; login: string; member: string }
  | { op: "finish"; hash: string; login: string }
  | { op: "issue" | "ticket" | "cancel"; ticket: string }
  | { op: "link"; member: string; ticket: string; envelope?: string; modern?: boolean }
  | { op: "retire"; member: string }
  | { op: "lookup"; google: string }
  | { op: "abandon"; hash: string; member: string }
  | { op: "admit"; google: string; hash: string; create: boolean; placeholder: string }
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
// inside a Durable Object. Only a legacy Google record can hold a wrapped key.
function purgeMesh(sql: SqlStorage) {
  for (const table of ["mesh_mail", "mesh_used", "mesh_limits"]) sql.exec("DROP TABLE IF EXISTS " + table);
}

export function runAuth(sql: SqlStorage, command: AuthCommand): AuthReply {
  sql.exec("CREATE TABLE IF NOT EXISTS identity_record (slot INTEGER PRIMARY KEY, payload TEXT NOT NULL) STRICT");
  const row = sql.exec<{ payload: string }>("SELECT payload FROM identity_record WHERE slot = 1").toArray()[0];
  const store = (value: Member | Google) => {
    sql.exec(
      "INSERT INTO identity_record (slot, payload) VALUES (1, ?) ON CONFLICT(slot) DO UPDATE SET payload = excluded.payload",
      JSON.stringify(value),
    );
    return { ok: true };
  };
  const drop = () => {
    sql.exec("DELETE FROM identity_record");
    return { ok: true };
  };
  const now = Date.now();
  if (
    command.op === "retire" ||
    command.op === "access" ||
    command.op === "issue" ||
    command.op === "cancel" ||
    command.op === "ticket" ||
    command.op === "link" ||
    command.op === "unlink"
  ) {
    const google: Google = row ? JSON.parse(row.payload) : {};
    if (command.op === "retire") {
      if (!google.member || google.member !== command.member) return denied;
      delete google.envelope;
      delete google.provisioning;
      google.modern = true;
      return store(google);
    }
    if (command.op === "access") {
      if (google.modern) return denied;
      if (!google.member || google.member !== command.member) return denied;
      if (!google.envelope && command.envelope) {
        google.envelope = command.envelope;
        store(google);
      }
      return { ok: true, envelope: google.envelope };
    }
    if (command.op === "unlink") return google.member === command.member ? drop() : denied;
    if (command.op === "issue")
      return store({ ...google, ticket: command.ticket, expires: now + oauthSeconds * 1000 });
    if (google.ticket !== command.ticket || !google.expires || google.expires <= now) return denied;
    if (command.op === "cancel")
      return google.member
        ? store({
            member: google.member,
            provisioning: google.provisioning,
            modern: google.modern,
            envelope: google.envelope,
          })
        : drop();
    if (command.op === "ticket")
      return {
        ok: true,
        member: google.member,
        provisioning: google.provisioning,
        modern: google.modern,
        envelope: google.envelope,
      };
    if (command.op !== "link" || (google.member && google.member !== command.member)) return denied;
    // Consume and bind in the same turn. A concurrent redemption sees no ticket.
    if (google.modern && !command.modern) return denied;
    if (command.modern)
      return store({ member: command.member, modern: true, provisioning: !google.member || google.provisioning });
    return store({ member: command.member, envelope: google.envelope ?? command.envelope });
  }
  let member: Member | undefined = row && JSON.parse(row.payload);
  const describe = (m: Member): AuthReply => ({
    ok: true,
    mailbox: m.mailbox,
    google: m.google,
    generation: m.memory?.generation,
    mode: m.memory ? "sealed" : m.setup ? "setup" : "legacy",
    access:
      command.op === "check" &&
      m.sessions.some((s) => s.hash === command.hash && s.unlocked === m.memory?.generation)
        ? m.memory?.access
        : undefined,
    cleaning: m.memory?.cleaning,
  });
  if (command.op === "lookup") {
    if (!member) return { ok: false, missing: true };
    return !member.removing && member.google === command.google ? describe(member) : denied;
  }
  if (command.op === "admit") {
    if (!member && command.create)
      member = {
        setup: true,
        login: command.placeholder,
        mailbox: command.placeholder,
        sessions: [],
        shares: [],
        joined: now,
        google: command.google,
      };
    if (!member || member.google !== command.google || member.removing || (!member.setup && !member.memory))
      return denied;
    member.sessions = member.sessions.filter((s) => s.google === command.google && s.expires > now).slice(-9);
    member.sessions.push({
      hash: command.hash,
      google: command.google,
      issued: now,
      expires: now + sessionSeconds * 1000,
    });
    pruneSecurity(
      sql,
      member.sessions.map((s) => s.hash),
    );
    store(member);
    return describe(member);
  }
  if (command.op === "prepare" || command.op === "login") {
    if (member?.setup || member?.memory) return denied;
    if (!credential.test(command.google)) return denied;
    if (!member && !command.create) return { ok: false, missing: true };
    member ??= { login: command.login, mailbox: command.mailbox, sessions: [], shares: [], joined: now };
    if (
      member.login !== command.login ||
      member.mailbox !== command.mailbox ||
      member.removing ||
      (member.google && member.google !== command.google)
    )
      return denied;
    if (command.op === "prepare") return { ok: true };
    member.google = command.google;
    // Earlier releases issued unmarked sessions, including for some linked users.
    // Signing in again must never promote those old sessions to verified sessions.
    member.sessions = member.sessions.filter((s) => s.google === command.google && s.expires > now).slice(-9);
    member.sessions.push({
      issued: now,
      hash: command.hash,
      google: command.google,
      expires: now + sessionSeconds * 1000,
    });
    pruneSecurity(
      sql,
      member.sessions.map((s) => s.hash),
    );
    return { ...store(member), google: member.google };
  }
  if (
    !("hash" in command) ||
    !member?.google ||
    !credential.test(member.google) ||
    !member.sessions.some((s) => s.google === member.google && s.hash === command.hash && s.expires > now)
  )
    return denied;
  if (command.op === "logout") {
    member.sessions = member.sessions.filter((s) => s.hash !== command.hash && s.expires > now);
    pruneSecurity(
      sql,
      member.sessions.map((s) => s.hash),
    );
    return store(member);
  }
  if (command.op === "abandon") {
    const current = member.sessions.find((s) => s.hash === command.hash);
    if (
      !member.setup ||
      member.memory ||
      !current?.issued ||
      now - current.issued >= 600000 ||
      member.shares.length
    )
      return denied;
    member.removalId = command.member;
    member.removing = true;
    return { ...store(member), google: member.google };
  }
  if (command.op === "remove" || command.op === "finish") {
    if (command.login !== member.login && !(member.setup && member.removing && command.op === "finish"))
      return denied;
    if (
      member.memory &&
      !member.removing &&
      !member.sessions.some((s) => s.hash === command.hash && s.unlocked === member?.memory?.generation)
    )
      return denied;
    if (command.op === "finish") {
      if (!member.removing) return denied;
      purgeSecurity(sql);
      purgeMesh(sql);
      return drop();
    }
    member.removalId = command.member;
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
    member.shares = member.shares.filter((id) => id !== command.share);
    return store(member);
  }
  return describe(member);
}

function base64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function random() {
  return base64(crypto.getRandomValues(new Uint8Array(32)));
}

export async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64(new Uint8Array(bytes));
}

function cookie(request: Request, name: string) {
  return (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + "="))
    ?.slice(name.length + 1);
}

function setCookie(response: Response, name: string, value = "", seconds = 0) {
  response.headers.append(
    "Set-Cookie",
    name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + seconds,
  );
  return response;
}

function result(data: object, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function parseCookie(request: Request, name: string) {
  const parts = cookie(request, name)?.split(".");
  if (!parts || parts.length !== 2 || !parts.every((v) => credential.test(v))) return null;
  return { id: parts[0], hash: await digest(name + "/" + parts[1]) };
}

export async function activeSession(request: Request, ns: Namespace): Promise<Session | null> {
  const session = await parseCookie(request, sessionCookie);
  if (!session) return null;
  const info = await ns.getByName("member:" + session.id).auth({ op: "check", hash: session.hash });
  return info.ok && info.mailbox && info.google
    ? {
        ...session,
        mailbox: info.mailbox,
        google: info.google,
        generation: info.generation,
        mode: info.mode ?? "legacy",
        access: info.access,
        cleaning: info.cleaning,
      }
    : null;
}

async function googleTicket(request: Request, ns: Namespace) {
  const ticket = await parseCookie(request, ticketCookie);
  if (!ticket) return null;
  const info = await ns.getByName("google:" + ticket.id).auth({ op: "ticket", ticket: ticket.hash });
  return info.ok
    ? {
        ...ticket,
        member: info.member,
        envelope: info.envelope,
        modern: info.modern,
        provisioning: info.provisioning,
      }
    : null;
}

export async function start(url: URL, client: string) {
  const verifier = random();
  const state = random();
  const nonce = random();
  const response = result({ url: authorizationURL(url.origin, client, state, nonce, await digest(verifier)) });
  setCookie(response, ticketCookie);
  return setCookie(response, flowCookie, [state, verifier, Date.now(), nonce].join("."), oauthSeconds);
}

async function callback(request: Request, ns: Namespace, env: AuthEnv) {
  const url = new URL(request.url);
  const resume = cookie(request, "__Host-202627-resume")?.split(".")[3];
  const redirect = (status: string) => {
    const mesh = status === "ready" && resume && resume === url.searchParams.get("state");
    const response = new Response(null, {
      status: 303,
      headers: {
        Location: url.origin + "/?adieu_google=" + status + (mesh ? "&mesh_resume=1" : ""),
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
    return setCookie(response, flowCookie);
  };
  const parts = cookie(request, flowCookie)?.split(".");
  const params = url.searchParams;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect("client");
  if (
    !parts ||
    parts.length !== 4 ||
    !credential.test(parts[0]) ||
    !credential.test(parts[1]) ||
    !credential.test(parts[3]) ||
    !/^\d{13}$/.test(parts[2]) ||
    params.getAll("state").length !== 1 ||
    parts[0] !== params.get("state")
  )
    return redirect("state");
  const age = Date.now() - Number(parts[2]);
  if (age < -30000 || age > oauthSeconds * 1000) return redirect("expired");
  if (params.has("error")) return redirect(params.get("error") === "access_denied" ? "cancelled" : "provider");
  const code = params.get("code");
  if (
    !code ||
    code.length > 4096 ||
    params.getAll("code").length !== 1 ||
    (params.has("iss") &&
      (params.getAll("iss").length !== 1 || params.get("iss") !== "https://accounts.google.com"))
  )
    return redirect("state");
  const identity = await exchangeCode({
    origin: url.origin,
    client: env.GOOGLE_CLIENT_ID,
    secret: env.GOOGLE_CLIENT_SECRET,
    code,
    verifier: parts[1],
    nonce: parts[3],
  });
  if ("error" in identity) return redirect(identity.error);
  try {
    const google = await digest("adieu/google/" + identity.sub);
    const token = random();
    const issued = await ns
      .getByName("google:" + google)
      .auth({ op: "issue", ticket: await digest(ticketCookie + "/" + token) });
    if (!issued.ok) return redirect("storage");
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
  if (session.mode !== "legacy")
    return result({ signedIn: true, googleLinked: true, vault: id, mode: session.mode });
  if (!validWrappingKey(kek)) return result({ error: "unavailable" }, 503);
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
  const accountId = ticket.member ?? random();
  const current = ns.getByName("member:" + accountId);
  const info = await current.auth({ op: "lookup", google: ticket.id });
  if (!info.ok && (!info.missing || (!!ticket.member && !ticket.provisioning)))
    return result({ error: "account" }, 403);
  if (!ticket.member || info.mode === "sealed" || info.mode === "setup" || ticket.modern) {
    // A new identity has no data key at the Worker. A partial first login may
    // resume setup; it must never become a server-managed vault.
    const claimed = await ns
      .getByName("google:" + ticket.id)
      .auth({ op: "link", ticket: ticket.hash, member: accountId, modern: true });
    if (!claimed.ok) return result({ error: "google" }, 403);
    const secret = random();
    const admitted = await current.auth({
      op: "admit",
      create: !ticket.member || !!ticket.provisioning,
      placeholder: random(),
      google: ticket.id,
      hash: await digest(sessionCookie + "/" + secret),
    });
    if (!admitted.ok) return result({ error: "account" }, 403);
    if (!ticket.member || ticket.provisioning) {
      const finalized = await ns.getByName("google:" + ticket.id).auth({ op: "retire", member: accountId });
      if (!finalized.ok) return result({ error: "account" }, 403);
    }
    const old = await parseCookie(request, sessionCookie);
    if (old) await ns.getByName("member:" + old.id).auth({ op: "logout", hash: old.hash });
    const response = result({ signedIn: true, googleLinked: true, vault: accountId, mode: admitted.mode });
    setCookie(response, ticketCookie);
    return setCookie(response, sessionCookie, accountId + "." + secret, sessionSeconds);
  }
  if (!validWrappingKey(kek)) return result({ error: "unavailable" }, 503);
  const key = ticket.envelope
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
  const envelope = ticket.envelope ?? (await sealKey(kek, ticket.id, id, key));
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
  const check = await member.auth({ op: "check", hash: session.hash });
  if (check.mode === "sealed" && (!check.access || check.access !== (await requestProof(request))))
    return result({ error: "locked" }, 403);
  const proof = { hash: session.hash, login: await digest("adieu/login/" + body.proof) };
  const account = await member.auth({ op: "remove", member: session.id, ...proof });
  if (!account.ok || !account.mailbox) return result({ error: "login" }, 401);
  await purgeRelated(ns, session.id, account);
  await member.auth({ op: "finish", ...proof });
  return clearCookies();
}

async function purgeRelated(ns: Namespace, id: string, account: AuthReply) {
  await Promise.all([
    ns.getByName("vault:" + id).execute({ op: "purge" }),
    ns.getByName("avatar:" + id).execute({ op: "purge" }),
    ns.getByName("keyring:" + account.mailbox).execute({ op: "purge" }),
    ...(account.shares ?? []).map((id) => ns.getByName("share:" + id).execute({ op: "purge" })),
  ]);
  if (account.google) {
    await ns.getByName("google:" + account.google).auth({ op: "unlink", member: id });
  }
}

// Only an already authorized and committed removal can be retried. This code
// does not rely on the original HTTP request, a live session or any user key.
export async function retryConfirmedRemoval(sql: SqlStorage, ns: Namespace) {
  const read = (): Member | undefined => {
    const row = sql.exec<{ payload: string }>("SELECT payload FROM identity_record WHERE slot = 1").toArray()[0];
    return row && JSON.parse(row.payload);
  };
  const member = read();
  if (!member?.removing || !member.removalId || !member.google || !credential.test(member.removalId)) return;
  const id = member.removalId;
  if (member.setup) await ns.getByName("google:" + member.google).auth({ op: "unlink", member: id });
  else
    await purgeRelated(ns, id, {
      ok: true,
      google: member.google,
      shares: member.shares,
      mailbox: member.mailbox,
    });
  const current = read();
  if (current?.removing && current.removalId === id) {
    purgeSecurity(sql);
    purgeMesh(sql);
    sql.exec("DELETE FROM identity_record");
  }
}

function clearCookies() {
  const response = result({ ok: true });
  for (const name of [sessionCookie, flowCookie, ticketCookie]) setCookie(response, name);
  return response;
}

export async function handleAuth(request: Request, ns: Namespace, env: AuthEnv) {
  const url = new URL(request.url);
  env = {
    VAULT_WRAPPING_KEY: env.VAULT_WRAPPING_KEY?.trim(),
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID?.trim(),
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET?.trim(),
  };
  const enabled = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (url.pathname === callbackPath && request.method === "GET") return callback(request, ns, env);
  if (url.pathname === "/api/auth/status" && request.method === "GET") {
    const session = await activeSession(request, ns);
    const ticket = enabled ? await googleTicket(request, ns) : null;
    let needsLegacyKey = false;
    if (ticket?.member && !ticket.modern && !ticket.envelope) {
      const target = await ns.getByName("member:" + ticket.member).auth({ op: "lookup", google: ticket.id });
      needsLegacyKey = target.mode === "legacy";
    } else if (!ticket && session?.mode === "legacy") {
      const linked = await ns.getByName("google:" + session.google).auth({ op: "access", member: session.id });
      needsLegacyKey = linked.ok && !linked.envelope;
    }
    return result({
      needsLegacyKey,
      generation: session?.generation,
      unlocked: !!session?.access,
      signedIn: !!session,
      googleEnabled: enabled,
      googleLinked: !!session?.google,
      mode: session?.mode,
      vault: session?.id,
      pending: !!ticket,
      target: ticket?.member,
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
  if (
    request.headers.get("Content-Type")?.split(";")[0] !== "application/json" ||
    Number(request.headers.get("Content-Length")) > 2048
  )
    return result({ error: "type" }, 400);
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
  try {
    body = JSON.parse(text);
  } catch {
    return result({ error: "input" }, 400);
  }
  if (!body || typeof body !== "object") return result({ error: "input" }, 400);
  if (url.pathname === "/api/auth/session" || url.pathname === "/api/auth/access") {
    if (!enabled) return result({ error: "google" }, 403);
    return url.pathname.endsWith("/access")
      ? access(request, ns, body, env.VAULT_WRAPPING_KEY!)
      : login(request, ns, body, env.VAULT_WRAPPING_KEY!);
  }
  if (url.pathname === "/api/auth/delete-setup" && body.confirm === true) {
    const raw = await parseCookie(request, sessionCookie);
    if (!raw) return result({ error: "login" }, 401);
    const member = ns.getByName("member:" + raw.id);
    const abandon = await member.auth({ op: "abandon", member: raw.id, hash: raw.hash });
    if (!abandon.ok || !abandon.google) return result({ error: "account" }, 403);
    await ns.getByName("google:" + abandon.google).auth({ op: "unlink", member: raw.id });
    if (!(await member.auth({ op: "finish", hash: raw.hash, login: "" })).ok)
      return result({ error: "account" }, 403);
    return clearCookies();
  }
  if (url.pathname === "/api/auth/delete") return remove(request, ns, body);
  if (url.pathname === "/api/auth/google/start") {
    if (!enabled) return result({ error: "unavailable" }, 503);
    return start(url, env.GOOGLE_CLIENT_ID!);
  }
  return result({ error: "input" }, 400);
}

export async function requestProof(request: Request) {
  const token = request.headers.get("X-Adieu-Unlock");
  return token && credential.test(token) ? digest("adieu/v2/unlock/" + token) : "";
}
export async function hasAccess(session: Session, request: Request) {
  return (
    session.mode === "legacy" ||
    (session.mode === "sealed" && !!session.access && session.access === (await requestProof(request)))
  );
}
