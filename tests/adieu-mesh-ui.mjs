// After npm run build, run node tests/adieu-mesh-ui.mjs with the sibling
// years-counting checkout's Playwright installation. No remote requests.
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(new URL('../../years-counting/package.json', import.meta.url))('playwright')
const output = resolve(process.env.ADIEU_STATIC_DIR || fileURLToPath(new URL('../out', import.meta.url)))
assert.ok(existsSync(resolve(output, 'letters.html')), 'Build Adieu first')
const origin = 'https://adieu2026.rhee.life'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE || undefined })

// Exercise actual compiled React and the shared dialog. Keep account and inbox
// replies in memory. No private keys, provider login, cookies or vault contents.
async function exercise(mode) {
  const badCalls = []
  const revision = 'r'.repeat(43)
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: mode === 'setup' ? { width: 375, height: 790 } : { width: 1200, height: 800 },
  })
  let signedIn = false, pending = false, exchanges = 0, reads = 0
  const vault = 'fixture-vault'
  const letter = '다른 공간에서 남긴 시험용 편지'
  const status = () => ({
    googleEnabled: true, googleLinked: signedIn, signedIn, pending,
    mode: signedIn ? mode : undefined, vault: signedIn ? vault : undefined,
  })
  await ctx.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.href === 'https://accounts.google.com/test-only') {
      pending = true
      return route.fulfill({
        contentType: 'text/html',
        body: '<script>location.replace("' + origin + '/?adieu_google=ready")</script>',
      })
    }
    if (url.origin !== origin) return route.abort()
    const path = decodeURIComponent(url.pathname)
    if (path.startsWith('/api/')) {
      const reply = json => route.fulfill({ json, headers: { 'Cache-Control': 'no-store' } })
      const call = request.method() + ' ' + path
      switch (call) {
        case 'GET /api/auth/status': return reply(status())
        case 'POST /api/auth/google/start': return reply({ url: 'https://accounts.google.com/test-only' })
        case 'POST /api/auth/session':
          if (!pending) break
          pending = false
          signedIn = true
          exchanges++
          return reply(status())
        case 'POST /api/auth/access':
          if (signedIn) return reply(status())
          break
        case 'POST /api/memory/state':
          return reply({
            mode, vault, generation: 1, revision: 1, fresh: true, cleaning: false, recovery: false,
            keys: mode === 'setup' ? [] : [{ id: 'fixture', salt: 'fixture', created: 1 }],
          })
        case 'GET /api/mesh/session':
          return reply({ signedIn, enabled: true, revision: signedIn ? revision : undefined })
        case 'GET /api/mesh/services': return reply({ entries: [] })
        case 'GET /api/mesh/letters':
          if (!signedIn || request.headers()['x-mesh-revision'] !== revision) break
          reads++
          return reply({ letters: [{ source: 'closet', saved: 1, from: '나에게', body: letter }] })
      }
      // In particular, passkey challenges, original mail and vault requests are unexpected.
      badCalls.push(call)
      return route.fulfill({ status: 403, json: { error: 'denied' } })
    }
    const file = resolve(output, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(output + sep)) return route.abort()
    for (const candidate of [file, file + '.html']) {
      if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return route.fulfill({ path: candidate })
    }
    return route.fulfill({ status: 404 })
  })
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(20_000)
    page.on('pageerror', error => badCalls.push(error.name))
    const goto = path => page.goto(origin + path, { waitUntil: 'domcontentloaded' })
    const login = page.locator('[title="Google 계정으로 로그인"]')
    const launcher = page.locator('.pill[data-mesh-open]')
    const dialog = page.locator('mesh-inbox dialog')
    const close = dialog.getByRole('button', { name: '닫기' })
    const assertInbox = async () => {
      await dialog.locator('summary').click()
      assert.equal(await dialog.locator('article').innerText(), letter)
      assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth), true)
    }

    await goto('/')
    const heroLogin = page.locator('header [data-mesh-account]')
    await heroLogin.waitFor()
    assert.equal(await heroLogin.getAttribute('aria-label'), 'Google 계정으로 로그인')
    assert.ok(await heroLogin.evaluate(node => {
      const rect = node.getBoundingClientRect()
      return rect.left >= 0 && rect.right <= innerWidth
    }))
    assert.equal(reads, 0)
    await goto('/letters?connect=1')
    await login.waitFor()
    assert.equal(await dialog.isVisible(), false)
    assert.equal(reads, 0)
    await login.click()
    await assertInbox()
    assert.equal(await dialog.locator('[data-mesh-rolling]').getAttribute('href'), 'https://newyear.rhee.life/rolling/')
    await page.waitForURL(origin + '/letters')
    await close.click()
    await launcher.waitFor()
    assert.equal(exchanges, 1)
    assert.equal(reads, 1)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await launcher.waitFor()
    assert.equal(await dialog.isVisible(), false)
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
    await launcher.click()
    await assertInbox()
    await close.click()

    await goto('/letters?connect=1&connect=1')
    await launcher.waitFor()
    assert.equal(await dialog.isVisible(), false)
    await goto('/account')
    await launcher.click()
    await assertInbox()
    // Another Adieu tab signs out. Invalidate content outside React as well.
    signedIn = false
    const other = await ctx.newPage()
    await other.goto(origin + '/letters', { waitUntil: 'domcontentloaded' })
    await other.evaluate(() => {
      const channel = new BroadcastChannel('adieu:session')
      channel.postMessage('signed-out')
      channel.close()
    })
    await login.waitFor()
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await dialog.locator('article').count(), 0)
    await other.close()

    // A separate site's logout cannot notify this origin via BroadcastChannel.
    signedIn = true
    await goto('/letters?connect=1&view=scheduled')
    await assertInbox()
    await page.waitForURL(origin + '/letters?view=scheduled')
    await close.click()
    await launcher.waitFor()
    signedIn = false
    await login.waitFor({ timeout: 28_000 })
    assert.equal(await launcher.count(), 0)
    assert.equal(exchanges, 1)
    assert.deepEqual(badCalls, [])
    console.log(mode + ' account, inbox navigation, vault isolation and external logout passed.')
  } finally {
    await ctx.close()
  }
}

try {
  await Promise.all([exercise('setup'), exercise('sealed')])
} finally {
  await browser.close()
}
