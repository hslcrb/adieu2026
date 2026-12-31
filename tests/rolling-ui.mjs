// Run after npm run build. Use the same Playwright checkout as adieu-mesh-ui.
// All requests stay inside route fixtures. The mock room's key lasts one run.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(new URL('../../years-counting/package.json', import.meta.url))('playwright')
const output = resolve(process.env.ADIEU_STATIC_DIR || fileURLToPath(new URL('../out', import.meta.url)))
const origin = 'https://adieu2026.rhee.life'
const countdown = 'https://newyear.rhee.life/rolling/'
const code = 'ABCDEFGHJKLMN234'
const invite = countdown + '#join=' + code
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined })

async function exercise(width) {
  const ctx = await browser.newContext({
    serviceWorkers: 'block', reducedMotion: 'reduce', viewport: { width, height: 820 },
    colorScheme: width < 700 ? 'light' : 'dark',
  })
  const errors = []
  const id = randomBytes(32).toString('base64url')
  const secret = randomBytes(32)
  const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt'])
  const iv = randomBytes(12)
  const meta = { title: '겨울 모임', host: '하늘', prompt: '새해 인사', theme: 'cream', createdAt: Date.now() }
  const cipher = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: Buffer.from('adieu:v1/rolling/' + id + '/meta/1'),
  }, key, Buffer.from(JSON.stringify(meta)))
  const box = Buffer.concat([iv, Buffer.from(cipher)]).toString('base64url')
  const notes = []
  let signedIn = false
  let overviews = 0
  let navigations = 0
  await ctx.route('**/*', async route => {
    const req = route.request()
    const u = new URL(req.url())
    if (u.href.includes(code)) errors.push('invitation leaked to HTTP')
    if (u.href === countdown) {
      navigations++
      assert.equal(req.headers().referer, undefined)
      return route.fulfill({ contentType: 'text/html', body: 'fixture' })
    }
    if (u.origin !== origin) {
      errors.push('unexpected request')
      return route.abort()
    }
    const path = decodeURIComponent(u.pathname)
    if (path.startsWith('/api/')) {
      const respond = json => route.fulfill({ json, headers: { 'Cache-Control': 'no-store' } })
      if (path === '/api/auth/status' || path === '/api/auth/access')
        return respond({ googleEnabled: true, googleLinked: signedIn, signedIn,
          mode: signedIn ? 'sealed' : undefined, vault: signedIn ? 'fixture' : undefined })
      if (path === '/api/memory/state') return respond({
        mode: 'sealed', vault: 'fixture', generation: 1, revision: 1, fresh: true,
        cleaning: false, recovery: false, keys: [{ id: 'fixture', salt: 'fixture', created: 1 }],
      })
      if (path === '/api/mesh/rolling') {
        overviews++
        assert.equal(u.search, '')
        assert.equal(req.headers().cookie, undefined)
        if (signedIn) return route.fulfill({ status: 503, json: { error: 503 } })
        return respond({ version: 1, publicSheets: 2, latestCount: 4, capacity: 12 })
      }
      if (path === '/api/rolling/' + id) {
        if (req.method() === 'GET') return respond({ meta: { box, version: 1 }, notes, serverTime: Date.now() })
        if (req.method() === 'POST') {
          const note = req.postDataJSON()
          assert.deepEqual(Object.keys(note).sort(), ['box', 'id'])
          notes.push({ ...note, createdAt: Date.now() })
          return respond({ ok: true })
        }
      }
      errors.push(req.method() + ' ' + path)
      return route.fulfill({ status: 403, json: { error: 403 } })
    }
    const file = resolve(output, '.' + (path.startsWith('/roll/') ? '/index.html' : path))
    if (!file.startsWith(output + sep)) return route.abort()
    for (const candidate of [file, file + '.html']) {
      if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ path: candidate })
    }
    return route.fulfill({ status: 404 })
  })
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(10_000)
    page.on('pageerror', error => errors.push(error.message))
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const shared = page.getByRole('region', { name: '새해 롤링페이퍼' })
    const show = async () => {
      await page.goto(origin + '/rolling', { waitUntil: 'domcontentloaded' })
      await shared.waitFor()
      assert.equal(await shared.getByRole('link', { name: '새해 롤링페이퍼' }).getAttribute('href'), countdown + '#boards')
      assert.equal(await shared.getByRole('link', { name: '내 종이 만들기' }).getAttribute('href'), countdown + '#create')
      await fits()
      await shared.getByRole('button', { name: '초대 코드로 참여' }).click()
    }
    const input = shared.getByRole('textbox')
    const submit = shared.getByRole('button', { name: '열기' })
    async function enter(value) {
      await input.fill(value)
      const next = ctx.waitForEvent('page', { timeout: 6000 })
      await submit.click()
      const tab = await next
      await tab.waitForURL(invite, { timeout: 6000 })
      assert.equal(await tab.evaluate(() => window.opener), null)
      await tab.close()
      assert.equal(await input.count(), 0)
      assert.ok(await page.evaluate(key => ![localStorage, sessionStorage].some(s => JSON.stringify(s).includes(key)), code))
    }
    await ctx.addCookies([{ url: origin, name: 'test', value: 'private' }])
    await show()
    await shared.getByText(/2번째 장 4\/12/).waitFor()
    await input.fill('https://other.invalid/rolling/#join=' + code)
    await submit.click()
    await shared.getByRole('alert').waitFor()
    await fits()
    assert.equal(navigations, 0)
    await input.fill('')
    if (process.env.ROLLING_PROOF)
      await page.screenshot({ path: process.env.ROLLING_PROOF + '-' + width + '.png' })
    await enter('abcd-efgh-jklm-n234')
    signedIn = true
    await show()
    await enter(invite)
    assert.equal(navigations, 2)
    assert.equal(overviews, 2)
    signedIn = false
    await page.goto(origin + '/roll/' + id + '#' + secret.toString('base64url'), { waitUntil: 'domcontentloaded' })
    const composer = page.getByRole('form', { name: '내 쪽지 쓰기' })
    await composer.waitFor()
    assert.equal(await shared.count(), 0)
    await composer.getByLabel('내 이름 또는 별명').fill('겨울')
    await composer.getByRole('button', { name: '고운바탕' }).click()
    await composer.getByRole('button', { name: '손으로 쓰기' }).click()
    await composer.locator('svg[role=img]').click()
    await composer.locator('textarea').fill('첫눈')
    await composer.getByRole('button', { name: '종이에 붙이기' }).click()
    await page.locator('article [data-note-font=gowun]').waitFor()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: '실시간 대화' }).click()
    const message = page.locator('article [data-note-font=gowun]')
    assert.equal(await message.innerText(), '첫눈')
    assert.match(await message.evaluate(el => getComputedStyle(el).fontFamily), /Gowun/)
    await page.getByRole('img', { name: '겨울의 손글씨' }).waitFor()
    await fits()
    if (process.env.ROLLING_PROOF)
      await page.screenshot({ path: process.env.ROLLING_PROOF + '-native-' + width + '.png', fullPage: true })
    assert.equal(overviews, 2)
    assert.deepEqual(errors, [])
    console.log(width + 'px: guest, locked vault, invite handoff, fallback, encrypted handwriting & font passed')
  } finally {
    await ctx.close()
  }
}

try {
  await Promise.all([exercise(320), exercise(375), exercise(1200)])
} finally {
  await browser.close()
}
