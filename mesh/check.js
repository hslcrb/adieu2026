// Optional first-party browser verification. The three passes exercise real
// host-only cookies without exporting credentials, accounts or personal mail.
// The page uses exactly the same endpoints and authorization as the inbox.
export function checkPage(sites, app, security, nonce) {
  const order = ['closet', 'adieu', 'school', 'countdown', 'shore']
  const origins = order.map(id => sites[id][1])
  const names = order.map(id => sites[id][0])
  const policy = "default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+
    "'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'"
  // All interpolated values come from the fixed registry or the Worker RNG.
  const page = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>다섯 공간 연결 확인</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#eef1e9;color:#123d43;font:16px/1.7 system-ui,sans-serif;word-break:keep-all}
main{background:#fffdf7;max-width:29rem;margin:16px;padding:28px;border-radius:20px;border-top:7px solid #266467;box-shadow:0 16px 56px #17313714}
h1{font-size:25px;margin:6px 0}small{color:#536a6b}button,a{font:inherit;font-weight:600;color:#145052}
button{display:block;border:0;background:#145052;color:white;padding:12px 18px;border-radius:12px;cursor:pointer;width:100%;margin:20px 0}button:disabled{opacity:.55}
#result{white-space:pre-line;font-weight:650}progress{width:100%;accent-color:#286f67}
</style><main>
<small>2026 / 27　·　${sites[app][0]}</small><h1>다섯 공간 연결 확인</h1>
<progress max="15" value="0"></progress><p id="result" role="status">세션을 확인하고 있어요.</p>
<div id="controls"></div><small id="tip">이 탭에서 계속해 주세요. 편지 본문과 계정 정보는 검사 결과에 포함하지 않습니다.</small>
</main>
<script nonce="${nonce}">
'use strict'
const origins=${JSON.stringify(origins)}, names=${JSON.stringify(names)}
const here=origins.indexOf(location.origin)
const base='/api/mesh/', path=base+'check', key='mesh-check-v1'
const view=document.querySelector('#result'), box=document.querySelector('#controls')
const bar=document.querySelector('progress'), tip=document.querySelector('#tip')
const read=()=>JSON.parse(sessionStorage.getItem(key)||'null')
const save=v=>sessionStorage.setItem(key,JSON.stringify(v))
const clear=()=>sessionStorage.removeItem(key)
const valid=s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s)
const fresh=x=>x && x.until>Date.now() && x.until<Date.now()+601000
function button(label,fn) {
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=async()=>{b.disabled=true; try{await fn()}catch{fail()} }
  box.append(b)
}
function fail() {
  view.textContent='확인이 중단됐습니다. 10분 안에 이 탭에서 교복실 검사로 돌아와 시험 편지를 정리하세요. 이후에는 통합 편지함에서 직접 지울 수 있습니다.'
  box.replaceChildren()
  if(here===0) button('교복실에서 다시 확인',()=>location.replace(path))
  else button('교복실로 돌아가기',()=>location.replace(origins[0]+path))
}
async function request(route,method='GET',data,revision,proof) {
  const res=await fetch(base+route,{method,credentials:'same-origin',mode:'same-origin',
    redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000),
    headers:{...(data?{'Content-Type':'application/json'}:{}),...(revision?{'X-Mesh-Revision':revision}:{}),...(proof?{'X-Mesh-Check':proof}:{})},
    body:data?JSON.stringify(data):undefined})
  if(!res.ok) throw new Error(String(res.status))
  return res.json()
}
async function digest(value) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
async function find(rev,proof) {
  const {letters}=await request('letters','GET',undefined,rev,proof)
  for(const item of letters) {
    if(item.source==='closet' && !item.copy && /^[a-zA-Z0-9_-]{24}$/.test(item.id) &&
        item.body.startsWith('연결 확인용 임시 편지 · ') && await digest(item.body)===proof) return item.id
  }
}
function go(i,round,proof,mask) {
  // The fragment contains only a digest of fresh random test text and pass bits.
  location.replace(origins[i]+path+'#'+[round,proof,mask].join('.'))
}
function begin(session) {
  view.textContent='교복실에서 나에게 임시 편지 한 통을 쓴 뒤 다섯 곳에서 같은 글이 보이는지 두 번 확인합니다. 시험 편지만 지우고 다섯 곳에서 로그아웃한 뒤 다시 접근이 막히는지 검사합니다.'
  tip.textContent='만 14세부터 이용할 수 있습니다. 첫 로그인 시 아듀 계정이 생성됩니다. 같은 계정의 다른 탭에서도 로그아웃되니 먼저 작업을 저장하세요. 도중에 닫으면 시험 편지가 남을 수 있습니다.'
  if(!session.signedIn) {
    button('Google 계정으로 로그인',()=>location.assign(base+'login?check=1'))
    return
  }
  button('임시 편지로 확인하고 로그아웃',async()=>{
    if(!session.revision) throw Error()
    box.replaceChildren()
    const body='연결 확인용 임시 편지 · '+crypto.randomUUID()
    const proof=await digest(body)
    const run={proof,rev:session.revision,until:Date.now()+600000,stage:1}
    save(run)
    try {
      await request('letters','POST',{body},run.rev)
      if(!await find(run.rev,proof)) throw Error()
    } catch(e) {
      if(e.message==='409') {
        clear()
        view.textContent='편지함이 가득 차서 검사를 시작할 수 없어요. 기존 편지는 그대로 두었습니다.'
        return
      }
      throw e
    }
    go(1,1,proof,1)
  })
}
async function clean(run) {
  const id=await find(run.rev,run.proof)
  if(id) await request('letters/'+id,'DELETE',undefined,run.rev)
  if(await find(run.rev,run.proof)) throw Error()
  return !!id
}
const bits=mask=>names.filter((_,i)=>mask & (1<<i)).length
async function control(s,round,proof,mask) {
  const run=read()
  if(!fresh(run) || run.proof!==proof || run.stage!==round) throw Error()
  if(round===1) {
    if(!s.signedIn || s.revision!==run.rev) throw Error()
    run.first=mask
    run.stage=2
    save(run)
    go(1,2,proof,await find(run.rev,proof)?1:0)
  } else if(round===2) {
    if(!s.signedIn || s.revision!==run.rev) throw Error()
    run.second=mask
    run.cleaned=await clean(run)
    await request('logout','POST',undefined,run.rev)
    run.stage=3
    save(run)
    go(1,3,proof,await revoked()?1:0)
  } else {
    if(s.signedIn) mask &= ~1
    const checks=[run.first,run.second,mask]
    const success=checks.every(m=>m===31)&&run.cleaned
    bar.value=15
    const rows=['한 번 로그인 후 편지 열기','재방문 후 편지 열기','로그아웃 후 접근 차단']
    view.textContent=(success?'전체 확인 완료':'일부 항목 실패')+'\\n'+rows.map((label,i)=>{
      const missed=names.filter((_,j)=>!(checks[i]&(1<<j)))
      return label+' '+bits(checks[i])+'/5'+(missed.length?' · 미확인 '+missed.join(', '):'')
    }).join('\\n')+'\\n시험 편지 삭제 '+(run.cleaned?'완료':'미확인')
    clear()
    tip.textContent='확인이 끝났어요. 결과에는 개인정보가 없습니다.'
    const link=document.createElement('a')
    link.href='/'
    link.textContent='교복실로 돌아가기'
    box.append(link)
  }
}
async function revoked() {
  if((await request('session')).signedIn) return false
  try { await request('letters'); return false } catch(e) { return e.message==='401' }
}
async function main() {
  if(here<0 || self!==top) throw Error()
  const url=new URL(location.href)
  const token=url.hash.slice(1), returned=url.searchParams.get('mesh')
  history.replaceState(null,'',path)
  let parts=token.split('.')
  const prev=read()
  if(here===0 && !token) {
    const s=await request('session')
    if(fresh(prev) && prev.rev===s.revision && s.signedIn && valid(prev.proof)) {
      view.textContent='진행 중이던 검사가 있습니다. 이 탭에서 만든 시험 편지만 정리할 수 있어요.'
      button('시험 편지 정리 후 다시 시작',async()=>{await clean(prev);clear();location.reload()})
    } else {clear();begin(s)}
    return
  }
  if(here>0 && returned && fresh(prev)) parts=prev.pending||[]
  const [r,proof,m]=parts, round=Number(r), mask=Number(m)
  if(parts.length!==3 || ![1,2,3].includes(round) || !valid(proof) || !Number.isInteger(mask) || mask<0 || mask>=32) throw Error()
  bar.value=(round-1)*5+(here||5)
  view.textContent=['','첫 방문','재방문','로그아웃 확인'][round]+' · '+names[here]
  if(!here) return control(await request('session'),round,proof,mask)
  if(round===1 && !returned && here!==1) {
    save({pending:parts,until:Date.now()+600000})
    location.replace(base+'login?check=1&prompt=none')
    return
  }
  let ok=false
  try {
    if(round===3) ok=await revoked()
    else {
      const s=await request('session')
      const confirmed = round===1 ? (here===1 || returned==='ready')
        : (fresh(prev)&&prev.proof===proof&&prev.rev===s.revision)
      if(s.signedIn && s.revision && confirmed) {
        ok=!!await find(s.revision,proof)
        if(round===1 && ok) save({rev:s.revision,proof,until:Date.now()+600000})
      }
    }
  } catch { /* a transport error cannot count as a pass */ }
  if(round===3) clear()
  go((here+1)%5,round,proof,(mask & ~(1<<here)) | (ok?1<<here:0))
}
main().catch(fail)
</script></html>`
  return new Response(page, {headers:{...security,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':policy,'Cross-Origin-Opener-Policy':'same-origin'}})
}
