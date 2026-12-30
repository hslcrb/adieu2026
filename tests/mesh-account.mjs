// Run from adieu2026 with the years-counting checkout beside it. No live
// providers, session cookies, sockets, media requests or real letters.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { sites, base } from '../mesh/edge.js'

const { chromium } = createRequire(new URL('../../years-counting/package.json', import.meta.url))('playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined })
const revision = 'r'.repeat(43)
const channel = 'c'.repeat(43)
const header = '<button type="button" data-mesh-account></button><button data-mesh-open>통합 편지함</button>'
const script = '<script type="module" src="/start.js"></script>'

async function visit(app) {
  const origin = sites[app][1]
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: {width:375,height:770} })
  const bad = []
  try {
    let signedIn = false, sessions = 0, logins = 0, reads = 0, logouts = 0
    // Begin as a returning guest so the direct login path is exercised instead
    // of first-visit silent SSO. Keep the channel alive across two navigations.
    await ctx.addInitScript(() => {
      sessionStorage.setItem('mesh-checked','1')
      window.fixtureConnections = []
      window.WebSocket = class {
        constructor(url, protocols) {
          window.fixtureConnections.push([url, protocols, location.hash])
        }
        close() {}
      }
    })
    await ctx.route('**/*',async route=>{
      const req = route.request(), url = new URL(req.url())
      const file = url.pathname
      const js = body=>route.fulfill({contentType:'application/javascript',body})
      const html = body=>route.fulfill({contentType:'text/html',body})
      const json = body=>route.fulfill({json:body})
      if (url.origin !== origin) {
        bad.push('non-local request')
        return route.abort()
      }
      if (file === '/') return html('<meta charset="utf-8">'+header+script)
      if (file === '/start.js') return js('import {mountPanel} from "/mesh/panel.js"; mountPanel("'+app+'")')
      if (/^\/mesh\/(edge|panel|radio|check)\.js$/.test(file))
        return js(readFileSync(new URL('..'+file, import.meta.url)))
      if (file === base+'session') {
        sessions++
        return json({enabled:true,signedIn,revision:signedIn ? revision : undefined})
      }
      if (file === base+'login' && !url.search && req.method() === 'GET') {
        logins++
        signedIn = true
        // location.replace keeps the next document request inside the context's
        // mocked routes, unlike a browser-managed follow of a synthetic HTTP 303.
        return html('<script>location.replace("/?mesh=ready")</script>')
      }
      if (file === base+'services') return json({entries:[]})
      if (signedIn && req.headers()['x-mesh-revision'] === revision) {
        if (file === base+'letters' && req.method() === 'GET') {
          reads++
          return json({letters:[]})
        }
        if (file === base+'logout' && req.method() === 'POST') {
          signedIn = false
          logouts++
          return json({ok:true})
        }
      }
      if (file !== '/favicon.ico') bad.push(req.method()+' '+file)
      return route.abort()
    })
    const page = await ctx.newPage()
    page.on('pageerror', e=>bad.push(e.message))
    page.setDefaultTimeout(9000)
    const assertRemote = async hash=>{
      assert.deepEqual(await page.evaluate(()=>window.fixtureConnections),[
        ['wss://newyear.rhee.life/api/playlist/control',['ny-radio-v1','remote.'+channel],hash],
      ])
      assert.equal(new URL(page.url()).hash,hash)
    }
    await page.goto(origin+'/#ny27='+channel+'&ribbons')
    const account = page.locator('[data-mesh-account]')
    const label = page.getByRole('button',{name:'Google 계정으로 로그인'})
    await label.waitFor()
    await assertRemote('#ribbons')
    if (app === 'shore') assert.equal(sessions,0)
    await label.click()
    await page.locator('[data-mesh-account][data-signed-in]').waitFor()
    assert.equal(logins,1)
    assert.equal(reads,0)
    assert.equal(await account.innerText(),'내 계정')
    await assertRemote(app === 'school' ? '#ribbons' : '')
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('mesh-return')),null)
    await account.click()
    const dialog = page.locator('mesh-inbox dialog')
    await dialog.locator('textarea').waitFor()
    assert.equal(reads,1)
    const paper = dialog.getByRole('link',{name:'함께 쓰는 롤링페이퍼'})
    assert.equal(await paper.getAttribute('href'),sites.countdown[1]+'/rolling/')
    assert.equal(await dialog.getByRole('button',{name:'다섯 공간 연결 확인'}).count(),1)
    await dialog.getByRole('button',{name:'모든 공간에서 로그아웃'}).click()
    await label.waitFor()
    assert.equal(logouts,1)
    assert.equal(reads,1)
    assert.equal(await dialog.isVisible(),false)
    assert.deepEqual(bad,[])
    console.log(app+' direct sign-in, channel, rolling paper and sign-out passed')
  } finally { await ctx.close() }
}

try {
  for (const site of ['school','closet','countdown','shore']) await visit(site)
} finally { await browser.close() }
