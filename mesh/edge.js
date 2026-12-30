// Canonical source in adieu2026/mesh. Sync with scripts/sync-mesh.mjs.
import { checkPage } from './check.js'
export const sites = Object.freeze({
  adieu: ['아듀 2026', 'https://adieu2026.rhee.life', '/letters'],
  school: ['한봄 3D 탐방', 'https://twin.thehanbom.rhee.life', '/#ribbons'],
  closet: ['교복실', 'https://threeds.hanbomgyobok.rhee.life', '/?view=wear'],
  countdown: ['새해 카운트다운', 'https://newyear.rhee.life', '/'],
  shore: ['12ㆍ29 추모 공간', 'https://memorial1229.kr', '/'],
})
export const base = '/api/mesh/'
const security = {
  'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000',
}
export const json = (body, status = 200) => Response.json(body, { status, headers: security })
export const fail = status => json({ error: status }, status)
export function redirect(target) {
  return new Response(null, {status: 303, headers: {...security, Location: String(target)}})
}
export function cookie(req, name) {
  const parts = (req.headers.get('cookie') || '').split(';').map(s => s.trim()).filter(s => s.startsWith(name + '='))
  return parts.length === 1 ? parts[0].slice(name.length + 1) : ''
}
export function setCookie(res, name, value = '', seconds = 0) {
  res.headers.append('Set-Cookie', name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + seconds)
  return res
}
const as64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')
export const random = () => as64(crypto.getRandomValues(new Uint8Array(32)))
export const digest = async s => as64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const session = '__Host-202627'
const flow = '__Host-202627-flow'
const checkFlow = '__Host-202627-check-flow'
const rollingFlow = '__Host-202627-rolling-flow'
const previousFlow = '__Host-202627-previous-flow'
export const valid = s => typeof s === 'string' && /^[\w-]{43}$/.test(s)
const token = s => typeof s === 'string' && /^[\w-]{40,1200}$/.test(s)
export function sameOrigin(req) {
  const origin = req.headers.get('Origin'), site = req.headers.get('Sec-Fetch-Site')
  const dest = req.headers.get('Sec-Fetch-Dest')
  return (req.method === 'GET' && !origin || origin === new URL(req.url).origin)
    && (!site || site === 'same-origin') && (!dest || dest === 'empty')
}

async function login(url,req) {
  const verifier = random(), state = random()
  const to = new URL(base + 'authorize', sites.adieu[1])
  const app = Object.keys(sites).find(key => sites[key][1] === url.origin)
  to.search = new URLSearchParams({app, state, challenge: await digest(verifier),
    prompt: url.searchParams.get('prompt') === 'none' ? 'none' : 'login'}).toString()
  const checking = url.searchParams.get('check') === '1'
  // Return routes are literals selected on the initiating origin. No caller URL
  // is copied to the provider, the callback or the Location header.
  const rolling = url.searchParams.has('return')
  if (rolling && (app !== 'countdown' || url.searchParams.get('return') !== 'rolling'
      || url.searchParams.getAll('return').length !== 1 || url.searchParams.has('check'))) return fail(400)
  const current = rolling ? rollingFlow : checking ? checkFlow : flow
  const res = setCookie(redirect(to), current, state + '.' + verifier, 600)
  const prior = cookie(req,flow)
  if (current === flow && /^[\w-]{43}\.[\w-]{43}$/.test(prior) && !cookie(req,previousFlow))
    setCookie(res,previousFlow,prior,600)
  return res
}

async function finish(req, rpc) {
  const params = new URL(req.url).searchParams
  const candidates = [flow,previousFlow,checkFlow]
  if (new URL(req.url).origin === sites.countdown[1]) candidates.push(rollingFlow)
  const active = candidates.find(name => cookie(req,name).split('.')[0] === params.get('state'))
  if (!active) return fail(403)
  const [state, verifier] = cookie(req, active).split('.')
  if (!valid(state) || !valid(verifier) || state !== params.get('state') || params.size !== 2) return fail(403)
  const code = params.get('code')
  const back = status => {
    const destination = active === checkFlow ? base+'check?mesh=' : active === rollingFlow ? '/rolling/?mesh=' : '/?mesh='
    return setCookie(redirect(destination + status), active)
  }
  if (!code && params.get('error') === 'login_required') return back('guest')
  if (!token(code)) return fail(400)
  const credential = await rpc.exchange(code, verifier)
  if (!token(credential)) return back('expired')
  return setCookie(back('ready'), session, credential, 604800)
}

// Read a fixed maximum even without Content-Length. Never forward arbitrary
// headers, bearer tokens, URLs, or browser-provided user IDs to a service.
async function payload(req) {
  if (!/^application\/json(;\s*charset=utf-8)?$/i.test(req.headers.get('Content-Type') || '')) return null
  const reader = req.body?.getReader()
  if (!reader) return null
  const bytes = new Uint8Array(24576)
  let n = 0
  for (;;) {
    const {done, value} = await reader.read()
    if (done) break
    if (n + value.length > bytes.length) { void reader.cancel(); return null }
    bytes.set(value, n)
    n += value.length
  }
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(0,n))) }
  catch { return null }
}
// Only the typed, zero-argument RPC crosses the public directory boundary.
// The app owns navigation. No peer supplies a URL or a private mailbox route.
async function directory(app, env) {
  let timer, reply
  try {
    reply = await Promise.race([
      env.DIRECTORY.list(),
      new Promise(resolve=>{ timer = setTimeout(()=>resolve(null),2000) }),
    ])
  } catch {
    // Fail only the summaries. Static links and the separate MAIL binding stay usable.
  } finally { clearTimeout(timer) }
  const valid = reply?.version===1 && reply.site===app && Array.isArray(reply.items) && reply.items.length<=4
  const data = valid ? reply.items : []
  const entries = Object.entries(sites).filter(([id])=>id!==app).map(([id,[title,host,path]])=>{
    const link = new URL(path,host)
    link.searchParams.set('connect','1')
    const matches = data.filter(entry=>entry?.id===id)
    const item = matches.length===1 ? matches[0] : null
    const detail = typeof item?.detail==='string' && item.detail.trim() && item.detail.length<=90
      && !/[\u0000-\u001f\u007f]/.test(item.detail) ? item.detail : null
    if (id==='closet' && detail && typeof item.outfit==='string' && /^[a-z]{1,24}$/.test(item.outfit))
      link.searchParams.set('outfit',item.outfit)
    return {id,title,href:link.href,detail}
  })
  return json({entries,directory:{version:valid?1:0,live:entries.filter(item=>item.detail).length}})
}

export async function subject(req, env, expected) {
  if (expected !== undefined && !valid(expected)) return null
  const credential = cookie(req, session)
  if (!token(credential)) return null
  return (await env.MAIL.perform(credential, expected === undefined ? {op:'status'} : {op:'status',expected}))?.subject || null
}

export async function meshApi(req, env, app, local) {
  try {
    const url = new URL(req.url), { method } = req
    const path = url.pathname.slice(base.length)
    if (url.origin !== sites[app][1]) return fail(403)
    if (path === 'check' && method === 'GET') return checkPage(sites, app, security, random())
    if (path === 'login' && method === 'GET') {
      if (app === 'adieu') return redirect('/account')
      return await login(url,req)
    }
    if (path === 'callback' && method === 'GET' && !local) return await finish(req, env.MAIL)
    if (url.search || !sameOrigin(req)) return fail(403)
    if (path === 'services' && method === 'GET') return await directory(app, env)
    const match = /^letters\/([\w-]{22}|[\w-]{24})$/.exec(path)
    let command
    if (path === 'session' && method === 'GET') command = {op:'status'}
    else if (path === 'logout' && method === 'POST') command = {op:'logout'}
    else if (path === 'letters' && method === 'GET') command = {op:'list'}
    else if (path === 'letters' && method === 'POST') command = {op:'write', data:await payload(req)}
    else if (match && method === 'DELETE') command = {op:'delete', id:match[1]}
    else if (match && match[1].length === 22 && method === 'PUT' && local) command = {op:'copy', id:match[1], data:await payload(req)}
    else return fail(404)
    const proof = req.headers.get('X-Mesh-Check')
    if (proof !== null) {
      if (command.op !== 'list' || !/^[0-9a-f]{64}$/.test(proof)) return fail(400)
      command.data = { proof }
    }
    const expected = req.headers.get('X-Mesh-Revision')
    if (expected !== null) {
      if (!valid(expected)) return fail(400)
      command.expected = expected
    }
    const credential = cookie(req, session)
    const reply = local ? await local(command) : token(credential) ? await env.MAIL.perform(credential, command) : null
    if (reply?.error) return fail(reply.error)
    if (command.op === 'logout') return reply?.ok ? setCookie(json({ok:true}), session) : setCookie(fail(401),session)
    if (command.op === 'status') {
      // A service may already exist during a rolling deployment while its
      // named entrypoints have not been published yet. Never redirect a
      // visitor to a login endpoint until the identity provider is ready.
      let enabled = !!local || !!env.MAIL
      if (!local && !reply && env.PEER_ADIEU) {
        try { enabled = enabled && (await env.PEER_ADIEU.highlight()).id === 'adieu' }
        catch { enabled = false }
      }
      return json({signedIn:!!reply?.subject, enabled, revision:reply?.revision})
    }
    if (!reply) return fail(401)
    // A previous provider release might not yet support filtered reads.
    if (proof !== null && reply.checked !== true) return fail(503)
    return json(command.op === 'list' ? {letters:reply.letters} : {ok:true})
  } catch { return fail(503) }
}
