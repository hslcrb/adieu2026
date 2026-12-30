// node --use-env-proxy --use-system-ca scripts/mesh-check-links.mjs [--live] [--screenshots]
// The default run uses built apps under intercepted origins, with NO network.
// --live permits only public GETs in isolated anonymous contexts. Never click
// through the check, start authentication, join chat, or access private mail.
import {chromium} from '../../years-counting/node_modules/playwright/index.mjs'
import {sites, base} from '../mesh/edge.js'
import {checkPage} from '../mesh/check.js'
import {fileURLToPath} from 'node:url'
import {mkdirSync, statSync, writeFileSync} from 'node:fs'
import {extname, join, resolve, sep} from 'node:path'
import {randomBytes} from 'node:crypto'

const workspace=fileURLToPath(new URL('../../',import.meta.url))
const live=process.argv.includes('--live')
const screenshots=process.argv.includes('--screenshots')
const root={
  adieu:'adieu2026/out',school:'thehanbom/dist',closet:'hanbom-gyobok/dist',
  countdown:'years-counting/.cloudflare/output/v1/workers/default/assets',
  shore:'memorial-12.29/dist'
}
const mime={
  '.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript',
  '.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json',
  '.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp',
  '.avif':'image/avif','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon',
  '.wasm':'application/wasm','.bin':'application/octet-stream','.glb':'model/gltf-binary',
  '.gltf':'model/gltf+json','.ktx2':'image/ktx2','.hdr':'application/octet-stream',
  '.txt':'text/plain','.mp4':'video/mp4','.mp3':'audio/mpeg'
}
const origin=id=>sites[id][1]
const target=origin('closet')+base+'check'
const mode=live?'live':'built-assets'
const evidence=resolve(process.env.MESH_EVIDENCE_DIR || join(workspace, '202627-evidence','links-'+mode))
mkdirSync(evidence,{recursive:true})
const report={mode,startedAt:new Date().toISOString(),guestOnly:true,
  silentSSOPrechecked:true,accountAndPublicFeedStubs:true,
  checkOrigin:origin('closet'),checkPath:base+'check',checks:[]}
function save() {
  report.passed=report.checks.filter(t=>t.pass).length
  writeFileSync(join(evidence,'check-links.json'),JSON.stringify(report,null,2)+'\n')
}
function ensure(value) { if (!value) throw Error('assertion') }
function localPage(route,id,path) {
  const dir=resolve(workspace,root[id])
  const name=resolve(dir,'.'+decodeURIComponent(path))
  const file=[name,name+'.html',join(name,'index.html')].find(f=>
    f.startsWith(dir+sep)&&statSync(f,{throwIfNoEntry:false})?.isFile())
  if(!file)return route.fulfill({status:404,body:''})
  return route.fulfill({path:file,contentType:mime[extname(file)]||'application/octet-stream'})
}
async function localMesh(route,id,path) {
  if(path===base+'check'){
    const doc=checkPage(sites,'closet',{},randomBytes(32).toString('base64url'))
    return route.fulfill({body:await doc.text(),headers:Object.fromEntries(doc.headers)})
  }
  if(path===base+'session')return route.fulfill({json:{enabled:true,signedIn:false}})
  const entries=Object.keys(sites).filter(i=>i!==id).map(i=>({
    id:i,title:sites[i][0],href:new URL(sites[i][2],origin(i)).href,detail:null
  }))
  return route.fulfill({json:{entries,directory:{version:0,live:0}}})
}
const stubs=new Map([
  ['/api/auth/status',{signedIn:false,pending:false,googleEnabled:true}],
  ['/api/fence',{items:[],signedIn:false}],
  ['/api/ribbons',{ribbons:[],revision:0}],
  ['/api/asked/board',{items:[]}]
])
async function run(browser,id){
  const result={app:id,pass:false,stage:'setup',attempts:{login:0,logout:0,mail:0,otherMesh:0},
    forwardedGets:0,blockedUnrelatedNonGet:0,checkRequests:0,popupSessions:0,scriptErrors:0}
  report.checks.push(result)
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:680,height:1024},
    deviceScaleFactor:0.65,reducedMotion:'reduce',locale:'ko-KR'})
  ctx.setDefaultTimeout(60000)
  ctx.on('page',p=>p.on('pageerror',()=>{result.scriptErrors++}))
  // Skip each client's ordinary automatic first-visit SSO. The test covers
  // opening the inbox > checking the link, not the separate first-login flow.
  await ctx.addInitScript(()=>{try {sessionStorage.setItem('mesh-checked','1')}catch{}})
  await ctx.routeWebSocket('**/*',()=>{})
  let clicked=false
  const page=await ctx.newPage()
  await ctx.route('**/*',async route=>{
    try{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      const get=req.method()==='GET'
      const sender=url.origin===origin(id)
      const popup=clicked&&url.origin===origin('closet')
      const here=sender||popup
      const block=()=>route.abort('blockedbyclient')
      if(url.hostname==='accounts.google.com'||/^\/api\/(mesh\/(login|authorize|resume|callback)|auth\/(google|session))\b/.test(path)){
        result.attempts.login++;return await block()
      }
      if(/^\/api\/(mesh|auth)\/logout\b/.test(path)){result.attempts.logout++;return await block()}
      if(/^\/api\/(mesh\/letters|mail)\b/.test(path)){result.attempts.mail++;return await block()}
      if(!get) {
        if(path.startsWith(base)||path.startsWith('/api/auth/'))result.attempts.otherMesh++
        else result.blockedUnrelatedNonGet++
        return await block()
      }
      if(!here)return await block()
      if(stubs.has(path))return await route.fulfill({json:stubs.get(path)})
      if(path.startsWith('/api/')){
        if(popup&&url.href===target&&req.isNavigationRequest()){
          result.checkRequests++
          result.noRefererHeader=!req.headers().referer
        } else if(path===base+'session'&&!url.search){
          if(popup&&req.frame().page()!==page)result.popupSessions++
        } else if(!(sender&&path===base+'services'&&!url.search)){
          if(path.startsWith(base)||path.startsWith('/api/auth/'))result.attempts.otherMesh++
          return await block()
        }
        if(!live)return await localMesh(route,id,path)
      }else{
        if(!sender||!(path==='/'||Object.hasOwn(mime,extname(path))))return await block()
        if(!live)return await localPage(route,id,path)
      }
      // No implicit redirect forwarding, cookies or browser credentials.
      result.forwardedGets++
      const incoming=req.headers(), forwarded={}
      for(const key of ['accept','sec-fetch-site','sec-fetch-mode','sec-fetch-dest','user-agent']) {
        if(incoming[key])forwarded[key]=incoming[key]
      }
      const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(45000),headers:forwarded})
      if(response.status>=300&&response.status<400)return await block()
      const headers=Object.fromEntries(response.headers)
      for(const key of ['set-cookie','content-encoding','content-length','transfer-encoding','connection'])delete headers[key]
      await route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())})
    }catch{await route.abort().catch(()=>{})}
  })
  try {
    result.stage='app'
    const home=await page.goto(origin(id)+'/',{waitUntil:'domcontentloaded',timeout:60000})
    result.appStatus=home.status()
    ensure(home.ok())
    result.stage='inbox-mount'
    await page.locator('mesh-inbox').waitFor({state:'attached'})
    result.stage='scene-ready'
    if(id==='school')await page.locator('#loading').waitFor({state:'detached',timeout:120000})
    if(id==='shore'){
      await page.waitForFunction(()=>document.querySelector('#loading')?.style.opacity==='0',null,{timeout:120000})
      await page.keyboard.press('h')
      await page.locator('#sheet[open] #info summary').filter({hasText:'다른 공간과 내 편지'}).click()
    }
    result.stage='inbox-trigger'
    await page.locator('[data-mesh-open]:visible').first().click({timeout:60000})
    result.stage='guest-dialog'
    const dialog=page.locator('mesh-inbox dialog[open]')
    const guest={name:'Google 계정으로 로그인',exact:true}
    await dialog.getByRole('button',guest).waitFor()
    ensure((await dialog.locator('textarea,article').count())===0)
    result.stage='link'
    const label={name:'다섯 공간 연결 확인',exact:true}
    const link=dialog.getByRole('button',label)
    await link.waitFor()
    await dialog.locator('footer small').filter({hasText:/임시 편지.*로그아웃/}).waitFor()
    await dialog.locator('nav a').nth(3).waitFor()
    result.fourLinks=await dialog.locator('nav a').count()===4
    ensure(result.fourLinks)
    await link.scrollIntoViewIfNeeded()
    if(screenshots){
      const name='link-'+id+'.png'
      result.warningVisible=await dialog.evaluate(element=>{
        const footer=element.querySelector('footer small').getBoundingClientRect()
        const bounds=element.getBoundingClientRect()
        return footer.top>=bounds.top && footer.bottom<=bounds.bottom && footer.bottom<=innerHeight
      })
      ensure(result.warningVisible)
      await dialog.screenshot({path:join(evidence,name),animations:'disabled',scale:'css'})
      result.inboxScreenshot=name
    }
    result.stage='popup'
    const before=page.url()
    clicked=true
    const [check]=await Promise.all([ctx.waitForEvent('page'),link.click()])
    await check.waitForURL(target,{waitUntil:'domcontentloaded'})
    result.exactTarget=check.url()===target
    result.noOpener=await check.evaluate(()=>window.opener===null)
    result.noReferrer=await check.evaluate(()=>document.referrer==='')
    ensure(result.exactTarget&&result.noOpener&&result.noReferrer&&result.noRefererHeader)
    result.stage='guest-check'
    await check.getByRole('heading',label).waitFor()
    await check.getByRole('button',guest).waitFor()
    // Allow a deferred click handler to run, without interacting with the guest login control.
    await check.waitForTimeout(350)
    result.guestOnly=await check.getByRole('button').count()===1&&
      await check.locator('progress').evaluate(node=>node.value===0)
    result.sourceUnchanged=ctx.pages().length===2&&page.url()===before&&!page.isClosed()
    if(screenshots&&id==='closet'){
      const name='link-guest-check.png'
      await check.locator('main').screenshot({path:join(evidence,name),scale:'css'})
      result.checkScreenshot=name
    }
    result.stage='request-check'
    ensure(result.guestOnly&&result.sourceUnchanged&&result.checkRequests===1&&result.popupSessions===1)
    ensure(Object.values(result.attempts).every(n=>n===0)&&result.scriptErrors===0)
    result.stage='done';result.pass=true
  }catch(e){result.error=e.name==='TimeoutError'?'timeout':'failed'}
  finally{
    await ctx.close()
    if(Object.values(result.attempts).some(Boolean))result.pass=false
    console.log(mode,id,result.pass?'PASS':'FAIL',result.stage)
    save()
  }
}
let browser
try{
  save()
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',
    args:['--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-accelerated-2d-canvas',
      ...(!live?['--host-resolver-rules=MAP * ~NOTFOUND']:[])]})
  for(const id of Object.keys(sites))await run(browser,id)
}catch{
  report.runtimeError=true
}finally{
  await browser?.close()
  report.finishedAt=new Date().toISOString()
  save()
  if(report.passed!==5||report.runtimeError)process.exitCode=1
}
