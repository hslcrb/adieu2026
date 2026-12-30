// Run with node scripts/mesh-browser.mjs --inboxes after building all five apps.
import assert from 'node:assert/strict'
import { join } from 'node:path'

export async function exerciseInboxes({page,local,apps,fixture,counters,early,expired}){
  const dialog=page.locator('mesh-inbox dialog[open]')
  const selector=page.locator('[data-mesh-open]:visible').first()
  const letter='올해를 기억할게.\n내년에도 함께 걷자 ☃'
  function on(app){
    return page.waitForURL(url=>url.origin===local(app)&&!url.pathname.includes('/api/'),{waitUntil:'domcontentloaded'})
  }
  async function ready(app){
    await on(app)
    await page.locator('mesh-inbox').waitFor({state:'attached'})
    if(app!=='adieu')await page.waitForFunction(()=>sessionStorage.getItem('mesh-checked')&&!sessionStorage.getItem('mesh-return')&&!location.search.includes('connect=')&&!location.search.includes('mesh='))
    if(app==='shore'){
      await page.waitForFunction(()=>document.querySelector('#loading')?.style.opacity==='0',null,{timeout:120000})
      await page.keyboard.press('h')
      await page.locator('#sheet[open] #info summary').filter({hasText:'다른 공간과 내 편지'}).click()
    }
    if(app==='school') await page.locator('#loading').waitFor({state:'detached',timeout:120000})
    if(app!=='adieu')await selector.click({timeout:90000})
    await dialog.waitFor()
  }
  async function read(app){
    await dialog.locator('summary').first().click()
    assert.equal(await dialog.locator('article').innerText(),letter)
    assert.equal(await dialog.locator('article').count(),1)
    assert.equal(fixture.exchanges,1)
    // The optional verification stays distinct from the four navigation
    // links, and being visible must not submit mail or end the session.
    const footer=dialog.locator('footer')
    assert.equal(await footer.getByRole('button',{name:'다섯 공간 연결 확인',exact:true}).count(),1)
    assert.match(await footer.innerText(),/임시 편지.*로그아웃/)
    if(process.env.MESH_EVIDENCE_DIR)await dialog.screenshot({path:join(process.env.MESH_EVIDENCE_DIR,app+'.png'),scale:'css'})
    assert.equal(await dialog.locator('[data-mesh-rolling]').getAttribute('href'),local('countdown')+'/rolling/')
    await dialog.locator('nav a').nth(3).waitFor()
    const links=await dialog.locator('nav a').evaluateAll(list=>list.map(a=>new URL(a.href).origin))
    assert.deepEqual(links.sort(),apps.filter(k=>k!==app).map(local).sort())
    console.log('READ',app,'links',links.length,'authorizations',counters.authorizations)
  }
  async function next(app){
    await dialog.locator('nav a[href^="'+local(app)+'/"]').click()
    if(expired && app==='closet'){
      await on(app)
      const retry=dialog.getByRole('button',{name:'다시 연결'})
      await retry.waitFor()
      assert.equal(await dialog.locator('article,textarea').count(),0)
      await retry.click()
    }else await ready(app)
    await read(app)
  }
  await page.goto(local('closet')+'/?view=wear&year=24&person=Jun&outfit=school',{waitUntil:'domcontentloaded'})
  await ready('closet')
  await dialog.getByRole('button',{name:'Google 계정으로 로그인'}).click()
  await dialog.locator('textarea').waitFor()
  assert.equal(new URL(page.url()).searchParams.get('person'),'Jun')
  assert.equal(new URL(page.url()).searchParams.get('year'),'24')
  await dialog.locator('textarea').fill(letter)
  await dialog.getByRole('button',{name:'보관'}).click()
  await read('closet')

  // Open the envelope before releasing the first guest session response.
  early.hold=true
  await dialog.locator('nav a[href^="'+local('countdown')+'/"]').click()
  await on('countdown')
  await selector.waitFor()
  await Promise.race([early.waiting.promise,page.waitForTimeout(4000)])
  assert.equal(early.hold,false)
  await selector.evaluate(button=>button.click())
  await dialog.waitFor()
  assert.equal(await dialog.locator('textarea,article').count(),0)
  early.release.resolve()
  await read('countdown')
  for(const id of ['adieu','school','shore','closet','countdown','adieu','school','shore'])await next(id)
  page.once('dialog',d=>d.accept())
  await dialog.getByRole('button',{name:'편지 삭제'}).click()
  await dialog.getByText('내 편지 0 / 60').waitFor()
  await Promise.all([page.waitForEvent('load'),dialog.getByRole('button',{name:'모든 공간에서 로그아웃'}).click()])
  for(const app of apps){
    await page.goto(local(app)+'/api/mesh/check',{waitUntil:'domcontentloaded'})
    const access=await page.evaluate(async()=>{
      const session=await (await fetch('/api/mesh/session')).json()
      return [session.signedIn,(await fetch('/api/mesh/letters')).status]
    })
    assert.deepEqual(access,[false,401])
    console.log('LOGOUT',app,access)
  }
  assert.equal(fixture.exchanges,1)
  assert.deepEqual(counters,{writes:1,deletes:1,logout:1,denied:5,authorizations:expired?10:9})
}
