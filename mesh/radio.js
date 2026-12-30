// A service visit opens alongside the playing page. Remote tabs never stream audio.
const player = 'https://newyear.rhee.life'
const url = 'wss://newyear.rhee.life/api/playlist/control'
const origins = [player, 'https://adieu2026.rhee.life', 'https://twin.thehanbom.rhee.life',
  'https://threeds.hanbomgyobok.rhee.life', 'https://memorial1229.kr']
const storage = 'newyear.remote.v1'
const valid = key => typeof key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key)
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace('=','')
const pack = (url, channel) => {
  const target = new URL(url)
  target.hash = 'ny27=' + channel + (target.hash ? '&' + target.hash.slice(1) : '')
  return target.href
}

export function listenAcrossSites() {
  if (!origins.includes(location.origin) || self !== top || window.__ny27Audio) return
  window.__ny27Audio = true
  let channel, owner, socket, attempts = 0, ended, remote, retry, lastState, hostReady
  const onClock = location.origin === player && location.pathname === '/'
  const match = location.hash.match(/^#ny27=([\w-]{43})(?:&(.*))?$/)
  if (match) {
    const clean = new URL(location.href)
    clean.hash = match[2] || ''
    history.replaceState(history.state,'',clean.href)
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) || 'null')
    channel = match?.[1] || (saved?.until > Date.now() && valid(saved.channel) ? saved.channel : null)
    if (match) sessionStorage.setItem(storage, JSON.stringify({channel, until:Date.now()+3600000}))
  } catch { channel = match?.[1] }
  const dismiss = () => {
    ended = true
    clearTimeout(retry)
    remote?.remove()
    channel = null
    socket?.close()
    try { sessionStorage.removeItem(storage) } catch {}
  }
  function controller(data) {
    if (data.mode === 'ended') return dismiss()
    if (!remote) {
      remote = document.createElement('ny-player')
      const root = remote.attachShadow({mode:'open'})
      const style = document.createElement('style')
      style.textContent = `
        :host{all:initial;position:fixed;z-index:2147483000;bottom:max(14px,env(safe-area-inset-bottom));left:12px;color:#fff;
          display:flex;align-items:center;border-radius:26px;padding:5px 7px 5px 5px;max-width:min(268px,72vw);gap:8px;
          box-shadow:0 6px 23px #03082052;background:#121822f7;border:1px solid #ffffff3d;font:13px/1.35 system-ui,sans-serif}
        span{min-width:0}b,small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}small{color:#bfcede}
        button{width:34px;height:34px;border:0;border-radius:50%;background:white;color:#151c2a;cursor:pointer;flex:none}
        button:last-child{font:20px system-ui;width:25px;background:none;color:#e5eafa}
      `
      const play = document.createElement('button')
      const label = document.createElement('span')
      const close = document.createElement('button')
      play.type = close.type = 'button'
      close.setAttribute('aria-label', '재생 리모컨 닫기')
      close.textContent = '×'
      label.append(document.createElement('b'), document.createElement('small'))
      root.append(style, play, label, close)
      root.querySelector('button').onclick = () => {
        if (socket?.readyState === 1) socket.send(lastState.mode === 'paused' ? 'play' : 'pause')
      }
      root.querySelector('button:last-child').onclick = dismiss
      document.body.append(remote)
    }
    lastState = data
    const root = remote.shadowRoot
    root.querySelector('b').textContent = data.title
    const wait = data.mode === 'armed', paused = data.mode === 'paused'
    root.querySelector('small').textContent = wait ? '자정 예약 중' : data.artist
    const key = root.querySelector('button')
    key.textContent = paused ? '▶' : 'Ⅱ'
    key.setAttribute('aria-label', wait ? '자정 예약 해제' : paused ? '재생' : '일시 정지')
    remote.title = '원래 창에서 재생 중 · ' + data.title
  }
  function connect() {
    clearTimeout(retry)
    if (ended || !channel || socket && socket.readyState < 2) return
    const ws = socket = new WebSocket(url, ['ny-radio-v1', owner ? 'host.'+owner.secret : 'remote.'+channel])
    ws.onopen = () => { attempts = 0; publish() }
    ws.onmessage = event => {
      if (ws !== socket) return
      if (owner) {
        if (['play','pause'].includes(event.data)) owner.control(event.data)
      } else {
        try { controller(JSON.parse(event.data)) } catch { /* ignore incomplete state */ }
      }
    }
    ws.onclose = event => {
      if (ws !== socket || ended) return
      if (event.code === 1000 && !owner) return dismiss()
      if (!owner && attempts >= 5) return dismiss()
      retry = setTimeout(connect, Math.min(30000, 400 * 2 ** Math.min(7, attempts++)))
    }
  }
  let timer
  function publish() {
    if (owner && socket?.readyState === 1) socket.send(JSON.stringify(owner.read()))
  }
  if (channel) connect()
  document.addEventListener('ny:transport', event => {
    if (!onClock) return
    if (!owner) {
      if (channel && socket?.readyState === 1) socket.send('pause')
      dismiss()
      ended = false
      remote = null
      socket = null
      const secret = encode(crypto.getRandomValues(new Uint8Array(32)))
      owner = {secret, read:event.detail.read, control:event.detail.control}
      crypto.subtle.digest('SHA-256', new TextEncoder().encode('playing:' + secret)).then(bytes => {
        channel = encode(new Uint8Array(bytes))
        hostReady = true
        if (owner.read().mode !== 'ended') connect()
      })
    }
    clearTimeout(timer)
    timer = setTimeout(() => {
      publish()
      if (owner.read().mode === 'ended') {
        ended = true
        socket?.close(1000)
      } else if (hostReady) { ended = false; connect() }
    },145)
  })
  // Use a real new browsing context without an opener, so COOP and site-specific
  // Google redirects never take down the sole audio element. Only the controller
  // handle is passed in a fragment, stripped on entry and never sent as a URL.
  document.addEventListener('click', event => {
    if (!channel || ended || event.defaultPrevented || event.button !== 0) return
    const anchor = event.composedPath().find(node => node.tagName === 'A' && node.href)
    if (!anchor || anchor.hasAttribute('download')) return
    const next = new URL(anchor.href)
    if (!origins.includes(next.origin) || next.pathname.startsWith('/api/') || next.username || next.password) return
    if (next.origin === location.origin && (!owner || next.pathname === location.pathname && next.hash)) return
    if (owner && !['playing','armed'].includes(owner.read().mode)) return
    const before = [anchor.href, anchor.target, anchor.rel]
    if (owner) { anchor.target = '_blank'; anchor.rel = 'noopener noreferrer' }
    // For a page of a different service the original fragment is kept intact.
    anchor.href = pack(next,channel)
    setTimeout(() => { [anchor.href, anchor.target, anchor.rel] = before }, 0)
  },true)
  window.addEventListener('pagehide', () => { clearTimeout(retry); const ws=socket; socket=null; ws?.close(1000) })
  window.addEventListener('pageshow', event => { if(event.persisted) connect() })
  window.addEventListener('online', connect)
}

// The incoming fragment is a short-lived capability. Consume it before a game
// route or a login redirect can replace the current URL. After authentication
// mountPanel picks it back up from this tab's origin-scoped sessionStorage.
if (typeof window !== 'undefined' &&
    (location.pathname.startsWith('/rolling/') || location.hash.startsWith('#ny27='))) listenAcrossSites()
