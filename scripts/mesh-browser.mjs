// Run after building Adieu. Isolated Chromium profile, loopback TLS and
// disposable .localhost hostnames. Browser handles every Set-Cookie and 303.
// No real DNS, Google session, production secrets or deployed data.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { createServer } from 'node:https'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, resolve, sep, extname } from 'node:path'
import { tmpdir } from 'node:os'
import { makeFixture } from './mesh-fixture.mjs'

const {chromium}=createRequire(new URL('../../years-counting/package.json',import.meta.url))('playwright')
const ordinary=process.argv.includes('--inboxes')
const roots={adieu:'adieu2026/out',school:'thehanbom/dist',closet:'hanbom-gyobok/dist',
  countdown:'years-counting/.cloudflare/output/v1/workers/default/assets',shore:'memorial-12.29/dist'}
const workspace=fileURLToPath(new URL('../../',import.meta.url))
const early={hold:false,waiting:Promise.withResolvers(),release:Promise.withResolvers()}
let stale=false
const identity=()=>'https://provider.identity.localhost:'+port
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'}
const fixture=await makeFixture()
const {origin,apps,runtime}=fixture
const dir=mkdtempSync(join(tmpdir(),'adieu-integration-'))
const cert=join(dir,'cert.pem'), key=join(dir,'temp.pem')
const counters={writes:0,deletes:0,logout:0,denied:0,authorizations:0}
// Negative control: a valid old cookie must not hide a failed return.
const expired=process.argv.includes('--expired-return')
const errors=[]
let server,browser,port
const local=app=>'https://'+(app==='shore'?'shore.coast.localhost':app+'.winter.localhost')+':'+port
function rewrite(value) {
  for (const app of apps) value=value.replaceAll(origin(app),local(app))
  return value
}
async function serve(req,res) {
  const bad=()=>{res.writeHead(404);res.end()}
  if('https://'+req.headers.host===identity()){
    // Cross a third site like a real identity provider without using Google.
    const auth=new URL(req.url,identity())
    assert.equal(auth.origin,identity())
    assert.equal(auth.pathname,'/authorize')
    assert.equal(req.headers.cookie,undefined)
    const state=auth.searchParams.get('state')
    assert.match(state,/^[\w-]{43}$/)
    res.writeHead(303,{Location:local('adieu')+'/api/auth/google/callback?code=fixture&state='+state})
    return res.end()
  }
  const app=apps.find(app=>local(app)==='https://'+req.headers.host)
  if(!app)return bad()
  const url=new URL(req.url,origin(app))
  if(url.origin!==origin(app))return bad()
  const path=url.pathname
  if(!path.startsWith('/api/')){
    if(!ordinary && app!=='adieu')return bad()
    const out=resolve(workspace,roots[app])
    const file=resolve(out,'.'+decodeURIComponent(path))
    if(file!==out&&!file.startsWith(out+sep))return bad()
    const f=[file,file+'.html',join(file,'index.html')].find(v=>v.startsWith(out+sep)&&statSync(v,{throwIfNoEntry:false})?.isFile())
    if(!f)return bad()
    res.writeHead(200,{'Content-Type':mime[extname(f)]||'application/octet-stream'})
    if(ordinary && /\.(html|js)$/.test(f))return res.end(rewrite(readFileSync(f,'utf8')))
    return res.end(readFileSync(f))
  }
  // Public ribbons, chat and the external question board are outside this test.
  if(ordinary && ['/api/ribbons','/api/asked/board'].includes(path)){
    res.writeHead(200,{'Content-Type':'application/json'})
    return res.end(path==='/api/ribbons'?'{"ribbons":[],"revision":0}':'{"items":[]}')
  }
  const headers={}
  for(const name of ['origin','cookie','sec-fetch-site','sec-fetch-dest','content-type','x-mesh-revision','x-mesh-check']){
    if(req.headers[name])headers[name]=req.headers[name]
  }
  if(headers.origin===local(app))headers.origin=origin(app)
  const chunks=[]
  for await(const chunk of req)chunks.push(chunk)
  const r=await runtime.dispatchFetch(url.href,{
    method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined,redirect:'manual'
  })
  const output=Object.fromEntries(r.headers)
  delete output['content-length']
  const setCookies=r.headers.getSetCookie()
  if(setCookies.length)output['set-cookie']=setCookies
  if(output.location?.startsWith('https://accounts.google.com/')){
    // No requests to the provider. The local fixture returns one signed
    // OIDC identity and the Worker verifies the ID token using its test JWKS.
    const q=new URL(output.location).searchParams
    assert.equal(q.get('client_id'),'fixture')
    assert.equal(q.get('code_challenge_method'),'S256')
    assert.equal(q.get('redirect_uri'),origin('adieu')+'/api/auth/google/callback')
    fixture.setNonce(q.get('nonce'))
    output.location=identity()+'/authorize?state='+q.get('state')
  } else if(output.location) output.location=rewrite(output.location)
  if(!ordinary && expired && app==='school' && path.endsWith('/callback') && output.location==='/api/mesh/check?mesh=ready')
    output.location='/api/mesh/check?mesh=expired'
  if(path.endsWith('/authorize'))counters.authorizations++
  if(path.endsWith('/letters')&&req.method==='POST'&&r.ok)counters.writes++
  if(path.includes('/letters/')&&req.method==='DELETE'&&r.ok)counters.deletes++
  if(path.endsWith('/logout')&&r.ok)counters.logout++
  if(path.endsWith('/letters')&&r.status===401)counters.denied++
  if(path.endsWith('/check')) {
    assert.match(output['content-security-policy'],/script-src 'nonce-/)
    assert.match(output['cache-control'],/no-store/)
  }
  const body=Buffer.from(await r.arrayBuffer())
  if(ordinary && early.hold && app==='countdown' && path==='/api/mesh/session'){
    early.hold=false
    assert.equal(JSON.parse(body).signedIn,false)
    early.waiting.resolve()
    await early.release.promise
  }
  // A second visit to the closet already has a valid local cookie. Simulate
  // the new grant expiring before exchange and require a visible retry.
  if(ordinary && expired && !stale && app==='closet' && path.endsWith('/callback')
      && counters.writes===1 && output.location==='/?mesh=ready'){
    stale=true
    output.location='/?mesh=expired'
    delete output['set-cookie']
  }
  res.writeHead(r.status,output)
  if(path.endsWith('/check')||path.endsWith('/services')) return res.end(rewrite(body.toString()))
  res.end(body)
}
try{
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost',
    '-addext','subjectAltName=DNS:*.winter.localhost,DNS:shore.coast.localhost,DNS:provider.identity.localhost','-keyout',key,'-out',cert],{stdio:'ignore'})
  server=createServer({cert:readFileSync(cert),key:readFileSync(key)},(req,res)=>serve(req,res).catch(e=>{
    errors.push(e.name+' at '+req.url.split('?')[0]);res.writeHead(500);res.end()
  }))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  port=server.address().port
  // SwiftShader is needed for the 3D scenes. Routing the 2D countdown
  // through the same software GPU can starve completion of response bodies.
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,
    args:ordinary ? ['--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-accelerated-2d-canvas'] : ['--disable-webgl']})
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block',reducedMotion:'reduce',
    viewport:ordinary?{width:560,height:844}:{width:390,height:844},deviceScaleFactor:ordinary?0.5:1})
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    return url.origin===identity()||apps.some(id=>local(id)===url.origin)?route.continue():route.abort()
  })
  await ctx.routeWebSocket('**/*',()=>{})
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.name))
  page.setDefaultTimeout(ordinary ? 120000 : 30000)
  if(ordinary){
    const { exerciseInboxes }=await import('./mesh-inboxes.mjs')
    await exerciseInboxes({page,local,apps,fixture,counters,early,expired})
    assert.equal(stale,expired)
    assert.deepEqual(errors,[])
    console.log('PASS. Five ordinary inboxes, two visits, one identity.',counters)
  }else await exerciseCheck()

  async function exerciseCheck(){
    await page.goto(local('closet')+'/api/mesh/check')
    assert.equal(counters.writes,0)
    await page.getByRole('button',{name:'Google 계정으로 로그인'}).click()
    const start=page.getByRole('button',{name:'임시 편지로 확인하고 로그아웃'})
    await start.waitFor()
    assert.equal(counters.writes,0)
    await start.click()
    await page.getByText(/전체 확인 완료|일부 항목 실패|확인을 중단했습니다/).waitFor({timeout:55000})
    const result=await page.locator('#result').innerText()
    console.log(result)
    if(expired){
      assert.match(result,/일부 항목 실패/)
      assert.equal(result.match(/4\/5 · 미확인 한봄 3D 탐방/g)?.length,2)
      assert.match(result,/로그아웃 후 접근 차단 5\/5/)
    } else {
      assert.match(result,/전체 확인 완료/)
      assert.equal(result.match(/5\/5/g)?.length,3)
    }
    assert.equal(fixture.exchanges,1)
    assert.deepEqual(counters,{writes:1,deletes:1,logout:1,denied:5,authorizations:4})
    assert.deepEqual(errors,[])
    console.log(expired?'PASS. Stale cookie could not mask a failed callback.':'PASS. Native cookies, one simulated OIDC exchange, two inbox passes, one cleanup and five revocations.')
    if(process.env.MESH_CHECK_SCREENSHOT)await page.screenshot({path:process.env.MESH_CHECK_SCREENSHOT})
  }
} finally {
  early.release.resolve()
  if(errors.length)console.error(errors)
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
  await runtime.dispose()
  rmSync(dir,{recursive:true,force:true})
}
