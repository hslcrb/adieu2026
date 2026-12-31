import type { DurableObjectNamespace } from '@cloudflare/workers-types'
import { activeSession, digest, hasAccess, random, start, type AuthEnv } from './auth'
import type { VaultStorage } from './storage'
import { validWrappingKey } from './keys'
import { base, cookie, fail, meshApi, redirect, setCookie, sites, valid, type Action } from '../mesh/edge.js'

export type MeshEnv = AuthEnv & {
  VAULT: DurableObjectNamespace<VaultStorage>
  ROLLING_PUBLIC?: { overview(): Promise<{version:number; publicSheets:number; latestCount:number; capacity:number}> }
  API_LIMIT?: {limit(input:{key:string}):Promise<{success:boolean}>}
}
type Ref = { id:string; hash:string }
type Grant = Ref & { expires:number; challenge?:string; nonce?:string }
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8',{fatal:true})
const continuation = '__Host-202627-resume'
const sevenDays = 604800000

// Domain separation from legacy key envelopes and between grants, sessions
// and each account's mailbox. The wrapping secret stays in this Worker.
async function key(env:MeshEnv, purpose:string) {
  const kek = env.VAULT_WRAPPING_KEY?.trim()
  if (!kek || !validWrappingKey(kek)) throw Error('Mesh unavailable')
  const raw = Uint8Array.from(kek.match(/../g)!, pair => parseInt(pair,16))
  const material = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({
    name:'HKDF',hash:'SHA-256',salt:encoder.encode('202627/v1'),info:encoder.encode(purpose)
  },material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function seal(k:CryptoKey, context:string, value:unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const box = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:encoder.encode(context)},k,encoder.encode(JSON.stringify(value)))
  return btoa(String.fromCharCode(...iv,...new Uint8Array(box))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}
async function open(k:CryptoKey, context:string, value:string) {
  const raw = Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0))
  const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:encoder.encode(context)},k,raw.slice(12))
  return JSON.parse(decoder.decode(plain))
}
async function grant(env:MeshEnv, app:string, kind:string, token:string):Promise<Grant|null> {
  if (typeof token !== 'string' || !/^[\w-]{40,1200}$/.test(token)) return null
  const k = await key(env,kind)
  try {
    const data:Grant = await open(k,app,token)
    if (data.expires > Date.now() && valid(data.id) && valid(data.hash)) return data
  } catch { /* Invalid, altered or issued to a different service. */ }
  return null
}

export async function exchange(env:MeshEnv, app:string, code:string, verifier:string) {
  const ticket = await grant(env,app,'code',code)
  if (!ticket || !valid(ticket.nonce) || !valid(verifier) || ticket.challenge !== await digest(verifier)) return null
  const {id,hash,expires} = ticket
  const result = await env.VAULT.getByName('member:'+id).mesh({op:'redeem',key:ticket.nonce,hash,expires})
  if (!result.ok) return null
  return seal(await key(env,'session'),app,{id,hash,expires:Date.now()+sevenDays})
}

async function authorize(req:Request, env:MeshEnv, resume:boolean) {
  const url = new URL(req.url)
  const pending = cookie(req,continuation).split('.')
  const [app,state,challenge,prompt] = resume ? pending : ['app','state','challenge','prompt'].map(k=>url.searchParams.get(k) || '')
  if (req.method !== 'GET' || !Object.hasOwn(sites,app) || app === 'adieu' || !valid(state) || !valid(challenge) ||
    (!resume && (url.searchParams.size !== 4 || !['login','none'].includes(prompt)))) return fail(400)
  const target = new URL(base + 'callback',sites[app][1])
  target.searchParams.set('state',state)
  const session = await activeSession(req,env.VAULT)
  if (!session && !resume && prompt === 'login') {
    const client = env.GOOGLE_CLIENT_ID?.trim()
    if (!client || !env.GOOGLE_CLIENT_SECRET?.trim()) return fail(503)
    // Same PKCE, callback, ID-token validation and session creation as Adieu.
    const initial = await start(url,client)
    const google = new URL((await initial.json() as {url:string}).url)
    const res = redirect(google)
    for (const value of initial.headers.getSetCookie()) res.headers.append('Set-Cookie',value)
    return setCookie(res,continuation,[app,state,challenge,google.searchParams.get('state')].join('.'),600)
  }
  if (session) {
    const {id, hash} = session
    target.searchParams.set('code',await seal(await key(env,'code'), app, {id,hash,challenge,nonce:random(),expires:Date.now()+60000}))
  } else target.searchParams.set('error','login_required')
  // A silent visit in a second tab must not cancel an interactive Google login.
  return resume ? setCookie(redirect(target),continuation) : redirect(target)
}

async function operate(env:MeshEnv, app:string, ref:Ref, cmd:Action) {
  const {id,hash} = ref
  // A short, app-scoped change detector, never a bearer credential or a stable user ID.
  const revision = await digest('mesh/revision/'+app+'/'+hash)
  if (cmd.expected !== undefined && cmd.expected !== revision) return {error:401}
  const member = env.VAULT.getByName('member:'+id)
  if (cmd.op === 'logout') {
    const revoked = await member.auth({op:'logout',hash})
    return revoked.ok ? {ok:true} : {error:401}
  }
  if (cmd.op === 'status') {
    const result = await member.mesh({op:'status',hash})
    return result.ok ? {subject:await digest('mesh/subject/'+app+'/'+id), revision} : null
  }
  const itemId = cmd.id || ''
  const validId = /^[\w-]{22}([\w-]{2})?$/.test(itemId)
  if (cmd.op === 'delete' && validId) return member.mesh({op:'delete',hash,id:itemId})
  if (cmd.op === 'list') {
    const result = await member.mesh({op:'list',hash})
    if (!result.ok) return {error:result.error}
    const k = await key(env,'mail/'+id)
    const letters = await Promise.all((result.items || []).map(async item => ({
      ...await open(k,item.id,item.box),id:item.id,saved:item.saved
    })))
    if (cmd.data !== undefined) {
      const proof = (cmd.data as { proof?:string })?.proof
      if (!proof || !/^[0-9a-f]{64}$/.test(proof)) return {error:400}
      // Nothing from the rest of the inbox crosses the RPC boundary for a check.
      for (const item of letters) {
        if (item.source !== 'closet' || item.copy || !item.body.startsWith('연결 확인용 임시 편지 · ')) continue
        const bytes = await crypto.subtle.digest('SHA-256',encoder.encode(item.body))
        const hex = Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
        if (hex === proof) return {letters:[item],checked:true}
      }
      return {letters:[],checked:true}
    }
    return {letters}
  }
  if (cmd.op === 'write' || (cmd.op === 'copy' && app === 'adieu' && validId && itemId.length === 22)) {
    const data = cmd.data as {from?:string;body?:string}
    const from = cmd.op === 'copy' ? data?.from : '나에게'
    if (typeof from !== 'string' || typeof data?.body !== 'string' || !data.body.trim()) return {error:400}
    if ([...from].length > 60 || [...data.body].length > 4000) return {error:413}
    const mailId = cmd.op === 'copy' ? itemId : random().slice(0,24)
    const box = await seal(await key(env,'mail/'+id), mailId, {from,body:data.body,source:app,copy:cmd.op==='copy'})
    return member.mesh({op:'save',id:mailId,hash,box})
  }
  return {error:403}
}

export async function perform(env:MeshEnv, app:string, token:string, action:Action) {
  const ref = await grant(env,app,'session',token)
  if (!ref || action.op === 'copy') return null
  return operate(env,app,ref,action)
}

export async function handleMesh(req:Request, env:MeshEnv) {
  try {
    const url = new URL(req.url)
    if (url.origin !== sites.adieu[1]) return fail(403)
    const path = url.pathname.slice(base.length)
    if (env.API_LIMIT && !(await env.API_LIMIT.limit({key:'mesh:' + (req.headers.get('CF-Connecting-IP') || 'unknown')})).success)
      return fail(429)
    if (path === 'rolling') {
      if (req.method !== 'GET') return fail(405)
      if (url.search || (req.headers.get('Origin') ?? url.origin) !== url.origin ||
          (req.headers.get('Sec-Fetch-Site') ?? 'same-origin') !== 'same-origin' ||
          (req.headers.get('Sec-Fetch-Dest') ?? 'empty') !== 'empty') return fail(403)
      // No args. This binding only has authority to read public counters.
      if (!env.ROLLING_PUBLIC) return fail(503)
      const { version, publicSheets, latestCount, capacity } = await env.ROLLING_PUBLIC.overview()
      if (version !== 1 || capacity !== 12 || !Number.isSafeInteger(publicSheets) || publicSheets < 1 ||
          !Number.isSafeInteger(latestCount) || latestCount < 0 || latestCount > capacity) return fail(503)
      return Response.json({ version, publicSheets, latestCount, capacity }, {
        headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
      })
    }
    if (path === 'authorize' || path === 'resume') return await authorize(req,env,path === 'resume')
    const res = await meshApi(req,env,'adieu',async cmd=>{
      const ref = await activeSession(req,env.VAULT)
      if (!ref) return null
      const expected = req.headers.get('X-Adieu-Vault')
      if (cmd.op === 'copy' || expected !== null) {
        if (expected !== ref.id || !(await hasAccess(ref,req))) return {error:403}
      }
      return operate(env,'adieu',ref,cmd)
    })
    if (path === 'logout' && res.ok) {
      for (const name of ['__Host-adieu','__Host-adieu-oauth','__Host-adieu-google',continuation]) setCookie(res,name)
    }
    return res
  } catch { return fail(503) }
}
