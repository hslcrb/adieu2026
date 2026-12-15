// Only a bare home navigation may use the public offline notice. No request,
// application document, credential or response is written to CacheStorage.
const home = new URL('/', self.location.origin).href
const offline = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>인터넷 연결을 기다리는 중 · Adieu 2026</title>
<style>
body{margin:0;display:grid;place-items:center;min-height:100svh;text-align:center;background:#0a1727;color:#fffcf1;font:1rem/1.7 system-ui,sans-serif;word-break:keep-all}
main{padding:1.8rem;max-width:24rem}h1{font-size:1.55rem;letter-spacing:-.05em}
small{color:#ffcf76;font-weight:700}a{display:inline-block;margin-top:1rem;background:#ffcf76;color:#0a1727;text-decoration:none;font-weight:700;padding:.65rem 1.4rem;border-radius:3rem}
</style></head>
<body><main><small>Adieu 2026</small><h1>인터넷 연결을 기다리고 있어요</h1>
<p>소중한 기록과 편지는 온라인에서만 열 수 있어요<br>연결되면 다시 찾아와 주세요</p>
<a href="/">다시 열기</a></main></body></html>`

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    // Do not touch another app's stores when using a shared development host.
    await Promise.all(names.filter(name => /^adieu(?:2026)?(?:$|[-:_.])/i.test(name)).map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.mode !== 'navigate' || request.url !== home ||
      request.headers.has('Authorization') || request.headers.has('Range')) return
  event.respondWith(fetch(request, { cache: 'no-store' }).catch(() => new Response(offline, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  })))
})
