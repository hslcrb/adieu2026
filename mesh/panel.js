import { listenAcrossSites } from './radio.js'
// Canonical source in adieu2026/mesh. No credentials or letter text in web storage.
import { sites, base } from './edge.js'
const ui = `
:host{all:initial;color-scheme:light}*{box-sizing:border-box}
dialog{max-width:calc(100vw - 24px);width:440px;max-height:90dvh;margin:auto;background:#fffdf7;color:#183940;
 border:0;border-radius:23px;box-shadow:0 22px 100px #081d3252;overflow:auto;padding:0;
 font:15px/1.6 system-ui,sans-serif;letter-spacing:-.025em;text-align:left;word-break:keep-all;overflow-wrap:anywhere;
 overscroll-behavior:contain;user-select:text;touch-action:pan-y}
dialog::backdrop{background:#091c28a6;backdrop-filter:blur(6px)}
header{background:#123d43;color:white;padding:22px 24px 19px;border-top:5px solid transparent;
 border-image:repeating-linear-gradient(-45deg,#d87c60 0 13px,#fffaf0 13px 26px,#77b8ba 26px 39px,#fffaf0 39px 52px) 5}
h2,h3,p{margin:0}h2{font-size:23px;font-weight:720}h3{font-size:14px;margin:0 0 8px}
small{font-size:12px;display:block;color:#567077}header small{color:#b9e0dd;letter-spacing:.075em}
footer{padding:12px 24px 18px}section,nav{padding:20px 24px}nav{background:#f1f2ea}
button,a,textarea{font:inherit;letter-spacing:inherit;color:inherit}
button,a{cursor:pointer}button{background:#175957;color:white;border:0;border-radius:11px;padding:9px 14px;font-weight:650;font-size:14px}
button:disabled{opacity:.54;cursor:wait}button:hover{filter:brightness(1.15)}button:focus-visible,a:focus-visible,textarea:focus-visible{outline:3px solid #c7794c;outline-offset:2px}
button.quiet{background:none;color:#3e6768;font-size:13px;padding:7px 0;text-decoration:underline;text-underline-offset:4px}
button.close{background:#ffffff14;font-size:24px;width:38px;height:38px;padding:0;border-radius:50%}
.row,header,a{display:flex;justify-content:space-between;align-items:center;gap:10px}
a{padding:10px 0;font-size:14px;font-weight:650;text-decoration:none;border-top:1px solid #1730391c}a:hover{color:#126561}
a small{font-weight:450}a:after{content:"";width:7px;height:7px;flex:none;transform:rotate(45deg);border:solid #326a65;border-width:2px 2px 0 0;margin-right:5px}
p{font-size:14px;margin:8px 0 12px}textarea{border:1px solid #aac5bb;width:100%;resize:vertical;background:white;border-radius:12px;padding:12px;min-height:84px}
details{padding:12px 0;border-top:1px solid #dce6e1}summary{font-weight:630;cursor:pointer}
article{white-space:pre-wrap;line-height:1.75;padding:10px 0}
aside{color:#9d3527;font-size:14px;padding:0 24px}aside:not(:empty){padding-bottom:12px}
`
const el = (tag, text, cls) => {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (cls) node.className = cls
  return node
}
function button(text, handler, cls) {
  const node = el('button',text,cls)
  node.type = 'button'
  node.addEventListener('click',handler)
  return node
}
async function api(path, method='GET', data, expected) {
  const response = await fetch(base + path, {
    method, mode:'same-origin', credentials:'same-origin', cache:'no-store', redirect:'error',
    referrerPolicy:'strict-origin', signal:AbortSignal.timeout(9000),
    headers:{...(data ? {'Content-Type':'application/json'} : {}), ...(expected ? {'X-Mesh-Revision':expected} : {})},
    body:data ? JSON.stringify(data) : undefined,
  })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

// Same static mark as Adieu's GoogleSymbol. No avatar or Google script is loaded.
function googleMark() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 18 18')
  svg.setAttribute('width','20')
  svg.setAttribute('height','20')
  svg.setAttribute('aria-hidden','true')
  svg.setAttribute('focusable','false')
  for (const [fill,d] of [
    ['#4285F4','M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.797 2.716v2.258h2.909c1.702-1.567 2.684-3.875 2.684-6.614Z'],
    ['#34A853','M9 18c2.43 0 4.467-.806 5.956-2.181l-2.91-2.258c-.805.54-1.835.859-3.046.859-2.344 0-4.328-1.583-5.036-3.711H.957v2.332A9 9 0 0 0 9 18Z'],
    ['#FBBC05','M3.964 10.709A5.41 5.41 0 0 1 3.68 9c0-.594.103-1.17.284-1.709V4.959H.957A9 9 0 0 0 0 9c0 1.45.346 2.824.957 4.041Z'],
    ['#EA4335','M9 3.58c1.321 0 2.507.454 3.44 1.346l2.582-2.582C13.463.89 11.426 0 9 0A9 9 0 0 0 .957 4.959l3.007 2.332C4.672 5.163 6.656 3.58 9 3.58Z'],
  ]) {
    const path = document.createElementNS(ns,'path')
    path.setAttribute('fill',fill)
    path.setAttribute('d',d)
    path.setAttribute('stroke','none')
    svg.append(path)
  }
  return svg
}

export function mountPanel(app, onLogout) {
  if (document.querySelector('mesh-inbox')) return
  const origin = sites[app][1]
  const available = location.origin === origin
  const trigger = document.querySelector('[data-mesh-open]')
  // Adieu already manages its own React Google button and local vault state.
  const account = app === 'adieu' ? null : document.querySelector('[data-mesh-account]')
  if (/^(file:|data:)$/.test(location.protocol)) {
    if (trigger) trigger.hidden = true
    if (account) account.hidden = true
    return
  }
  const host = el('mesh-inbox')
  const shadow = host.attachShadow({mode:'open'})
  const dialog = el('dialog')
  dialog.setAttribute('aria-labelledby','inbox-title')
  dialog.addEventListener('keydown',e=>e.stopPropagation())
  const header = el('header'), brand = el('div'), title = el('h2','통합 편지함')
  title.id = 'inbox-title'
  brand.append(el('small','2026 / 27　·　'+sites[app][0]),title)
  const close = button('×',()=>dialog.close(),'close')
  close.setAttribute('aria-label','닫기')
  header.append(brand,close)
  const main = el('section'), error = el('aside'), links = el('nav')
  error.setAttribute('role','alert')
  main.setAttribute('aria-live','polite')
  links.setAttribute('aria-label','다른 공간')
  // Open the existing explicit check in its own tab. Visiting it cannot write mail.
  const verification = el('footer')
  verification.append(button('다섯 공간 연결 확인',()=>{
    window.open(new URL(base+'check',sites.closet[1]).href,'_blank','noopener,noreferrer')
  },'quiet'),el('small','새 탭에서 검사를 시작하면 임시 편지를 쓰고 연결된 모든 공간에서 로그아웃합니다.'))
  const paper = el('a','함께 쓰는 롤링페이퍼')
  paper.setAttribute('data-mesh-rolling','')
  paper.href = new URL('/rolling/',sites.countdown[1]).href
  paper.referrerPolicy = 'no-referrer'
  verification.prepend(paper)
  dialog.append(header,main,error,links,verification)
  shadow.append(el('style',ui),dialog)
  document.body.append(host)
  listenAcrossSites()
  let epoch = 0, lockTimer, monitor, revision, checking = false
  // An early click must not start a second guest read or cancel silent SSO.
  let connecting = false, reconnect = false, returnPath
  function lockSoon() {
    clearTimeout(lockTimer)
    lockTimer = setTimeout(()=>dialog.close(), 15 * 60 * 1000)
  }
  for (const name of ['keydown','input','pointerdown','scroll']) dialog.addEventListener(name, lockSoon)
  function notice(err) {
    error.textContent = ({
      401:'로그인 시간이 지났어요. 다시 로그인해 주세요.',
      409:'편지함이 가득 찼어요. 60개까지 보관할 수 있어요.',
      429:'잠시 후에 다시 시도해 주세요.',
    })[err.message] || '편지함에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  }
  function signIn(silent) {
    // Restore only a local path. Never send a private room hash to another site.
    try {
      const url = new URL(location.href)
      url.searchParams.delete('connect')
      url.searchParams.delete('mesh')
      if (app !== 'adieu') {
        // Store only public view selectors. Do not persist room invitation keys.
        const safe = new URL('/',origin)
        if (app === 'school') {
          if (/^#[a-z0-9-]{1,48}$/.test(url.hash)) safe.hash = url.hash
          const time = url.searchParams.get('time'), date = url.searchParams.get('date')
          if (/^\d{2}:\d{2}$/.test(time)) safe.searchParams.set('time',time)
          if (date === '2023-02-05' || date === '2026-05-31') safe.searchParams.set('date',date)
        }
        if (app === 'closet') {
          const year = url.searchParams.get('year'), person = url.searchParams.get('person')
          if (['24','25'].includes(year)) safe.searchParams.set('year',year)
          if (['Jun','Yun','both'].includes(person)) safe.searchParams.set('person',person)
        }
        if (app === 'closet') for (const name of ['outfit','view']) {
          const val = url.searchParams.get(name)
          if (val && /^[a-z]{1,24}$/.test(val)) safe.searchParams.set(name,val)
        }
        returnPath = safe.pathname + safe.search + safe.hash
        sessionStorage.setItem('mesh-return',JSON.stringify([returnPath,dialog.open]))
      }
    } catch { if (silent) return false }
    location.replace(base + 'login' + (silent ? '?prompt=none':''))
    return true
  }
  async function directory() {
    links.replaceChildren(el('h3','다른 공간으로'))
    try {
      const {entries} = await api('services')
      for (const {id,href,title,detail} of entries) {
        if (!Object.hasOwn(sites,id) || new URL(href).origin !== sites[id][1]) continue
        const link = el('a'), label = el('span',title)
        link.href = href
        link.referrerPolicy = 'no-referrer'
        label.append(el('small',detail || '사이트로 이동'))
        link.append(label)
        links.append(link)
      }
    } catch { links.append(el('small','다른 공간을 불러오지 못했어요.')) }
  }
  function action(label, handler, style) {
    const b = button(label, async ()=>{
      b.disabled = true
      error.textContent = ''
      const current = epoch
      try { await handler() } catch (e) {
        if (current !== epoch) return
        if (e.message === '401') changed()
        else notice(e)
      }
      finally { b.disabled = false }
    },style)
    return b
  }
  async function refresh() {
    if (!dialog.open) return
    stopWatch()
    const current = ++epoch
    main.replaceChildren(el('p','편지함을 확인하고 있어요…'))
    error.textContent = ''
    if (connecting) return
    if (reconnect) {
      main.replaceChildren(el('p','계정 연결을 확인하지 못했어요. 다시 연결해 주세요.'),
        button('다시 연결',()=>signIn(false)))
      return
    }
    try {
      const {signedIn,enabled,revision:active} = await api('session')
      if (epoch !== current) return
      accountState(signedIn)
      if (!signedIn) {
        main.replaceChildren(el('h3','다섯 곳에서 여는 내 편지함'),
          el('p','나에게 쓴 글과 아듀에서 직접 고른 편지만 보여요. 원본 편지와 금고 열쇠는 아듀에 남아요.'),
          el('p','만 14세부터 이용할 수 있어요. 처음 로그인하면 아듀 계정이 만들어집니다.'))
        if (enabled !== false) main.append(button('Google 계정으로 로그인',()=>signIn(false)))
        else main.append(el('small','로그인 서비스 연결 준비 중입니다.'))
        return
      }
      const {letters} = await api('letters','GET',undefined,active)
      if (epoch !== current) return
      revision = active
      monitor = setInterval(checkSession, 15000)
      const bar = el('div',undefined,'row')
      bar.append(el('h3','내 편지 '+letters.length+' / 60'), action('모든 공간에서 로그아웃',async()=>{
        await api('logout','POST',undefined,active)
        // Let Adieu clear vault state only after the displayed session was revoked.
        if (onLogout) await onLogout()
        location.reload()
      },'quiet'))
      const text = el('textarea')
      text.placeholder = '나에게 남길 편지를 써 보세요'
      text.setAttribute('aria-label','나에게 쓸 편지')
      text.maxLength = 4000
      const controls = el('div',undefined,'row')
      const save = action('보관',async()=>{
        await api('letters','POST',{body:text.value},active)
        await refresh()
      })
      save.disabled = true
      text.oninput = ()=>{ save.disabled = !text.value.trim() }
      controls.append(el('small','서버에 암호화해 보관 · 탭을 벗어나면 작성 중인 글이 사라져요'),save)
      main.replaceChildren(bar,text,controls,el('p','아듀에서 받은 편지는 원본을 열고 사본 저장을 선택하세요.'))
      for (const item of letters) {
        const entry = el('details'), summary = el('summary',item.from || '보낸 이 없음')
        const date = new Date(item.saved).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})
        summary.append(el('small',sites[item.source][0]+' · '+date+(item.copy?' · 사본':'')))
        entry.append(summary,el('article',item.body),
          action(item.copy?'사본 삭제':'편지 삭제', async()=>{
            if (!confirm('통합 편지함에서 삭제할까요? 이 작업은 되돌릴 수 없어요.')) return
            await api('letters/'+item.id,'DELETE',undefined,active)
            await refresh()
          },'quiet'))
        main.append(entry)
      }
    } catch (e) {
      if (current !== epoch) return
      if (e.message === '401') return changed()
      main.replaceChildren(button('다시 시도',refresh))
      notice(e)
    }
  }
  function show() {
    if (!dialog.open) dialog.showModal()
    // A tap can also arrive after location.replace but before the page unloads.
    if (connecting && returnPath) {
      try { sessionStorage.setItem('mesh-return',JSON.stringify([returnPath,true])) } catch {}
    }
    host.setAttribute('open','')
    lockSoon()
    void refresh()
    void directory()
  }
  function stopWatch() {
    clearInterval(monitor)
    revision = undefined
  }
  const clear = ()=>{ epoch++; stopWatch(); main.replaceChildren(); error.textContent = '' }
  function closePanel() {
    clear()
    dialog.close()
  }
  function changed() {
    accountState(false)
    closePanel()
    if (app === 'adieu') window.dispatchEvent(new Event('adieu:session-ended'))
  }
  async function checkSession() {
    if (checking || !dialog.open || document.hidden || !monitor || !main.querySelector('textarea')) return
    const current = epoch
    checking = true
    try {
      const next = await api('session')
      if (current === epoch && (!next.signedIn || next.revision !== revision)) changed()
    } catch {
      // Hide private content if session freshness cannot be established.
      if (current === epoch) closePanel()
    } finally { checking = false }
  }
  for (const event of ['focus','online','pageshow']) window.addEventListener(event,checkSession)
  document.addEventListener('mesh:clear',closePanel)
  dialog.addEventListener('close',()=>{ clearTimeout(lockTimer); host.removeAttribute('open'); clear() })
  window.addEventListener('pagehide',closePanel)
  window.addEventListener('adieu:session-ended',closePanel)
  document.addEventListener('visibilitychange',()=>{
    if (dialog.open) {
      if (document.hidden) clear()
      else void refresh()
    }
  })
  document.addEventListener('click',event=>{if (event.target.closest?.('[data-mesh-open]')) show()})
  document.addEventListener('mesh:open', show)
  document.addEventListener('mesh:refresh', refresh)

  function accountState(signedIn) {
    if (!account) return
    account.toggleAttribute('data-signed-in',!!signedIn)
    account.querySelector('span').textContent = signedIn ? '내 계정' : '로그인'
    account.title = signedIn ? '내 계정 · 통합 편지함과 로그아웃' : 'Google 계정으로 로그인'
    account.setAttribute('aria-label',account.title)
    if (signedIn) account.setAttribute('aria-haspopup','dialog')
    else account.removeAttribute('aria-haspopup')
  }
  if (account) {
    account.replaceChildren(googleMark(),el('span'))
    accountState(false)
    account.setAttribute('aria-description','만 14세부터 이용할 수 있어요. 처음 로그인하면 아듀 계정이 만들어집니다.')
  }
  if (!available || app === 'adieu' || self !== top) {
    account?.addEventListener('click',show)
    return
  }

  // Updating the small account indicator never reads the inbox. Reuse the
  // first-visit session check below. Never poll while a memorial is being viewed.
  let reading
  async function readAccount() {
    if (!reading) reading = api('session').finally(()=>{ reading = null })
    const state = await reading
    accountState(state.signedIn)
    return state
  }
  function updateAccount() {
    if (!account || document.hidden || connecting || dialog.open || reconnect) return
    if (app === 'shore' && !account.hasAttribute('data-signed-in')) return
    void readAccount().catch(()=>accountState(false))
  }
  if (account) {
    window.addEventListener('pageshow',e=>{ if (e.persisted) updateAccount() })
    document.addEventListener('visibilitychange',updateAccount)
    account.addEventListener('click',async()=>{
      if (connecting || reconnect) return show()
      account.disabled = true
      try {
        const state = await readAccount()
        if (state.signedIn || !state.enabled) show()
        else signIn(false)
      } catch { show() }
      finally { account.disabled = false }
    })
  }
  const url = new URL(location.href)
  const result = url.searchParams.get('mesh')
  const linked = url.searchParams.get('connect') === '1'
  try {
    if (result) {
      const [path,reopen] = JSON.parse(sessionStorage.getItem('mesh-return') || '[]')
      sessionStorage.removeItem('mesh-return')
      sessionStorage.setItem('mesh-checked','1')
      reconnect = result === 'expired'
      if (path && new URL(path,origin).origin === origin && path !== '/') {
        if (reopen || reconnect) sessionStorage.setItem('mesh-open',reconnect ? 'retry' : '1')
        location.replace(path)
        return
      }
      history.replaceState(history.state,'','/')
      if (reopen || reconnect) show()
      else if (result === 'ready') void readAccount().catch(()=>accountState(false))
      else updateAccount()
      return
    }
    const pending = sessionStorage.getItem('mesh-open')
    if (pending) {
      sessionStorage.removeItem('mesh-open')
      reconnect = pending === 'retry'
      show()
      return
    }
    // A visit to the memorial by itself must never contact the identity service.
    if (!linked && (app === 'shore' || sessionStorage.getItem('mesh-checked') || (app === 'countdown' && (url.hash || url.search)))) {
      updateAccount()
      return
    }
    connecting = true
    void (async()=>{
      try {
        const {signedIn,enabled} = await readAccount()
        if (enabled && (!signedIn || linked) && signIn(true)) return
        sessionStorage.setItem('mesh-checked','1')
      } catch {
        // On a linked visit don't show a previous account after a failed check.
        reconnect = linked
      }
      connecting = false
      if (dialog.open) void refresh()
    })()
  } catch { /* Disabled storage does not prevent interactive login. */ }
}
