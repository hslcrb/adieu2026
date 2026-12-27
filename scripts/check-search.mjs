// Inspect the exported HTML before deployment, without executing client JavaScript.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync('out' + path, 'utf8')
const origin = 'https://adieu2026.rhee.life'
const urls = Array.from(read('/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1])
const guides = ['/guides/review', '/guides/rolling-paper', '/guides/letters']
const paths = ['/', ...guides, '/help', '/privacy', '/terms', '/security', '/security/math', '/design-system']
const robots = read('/robots.txt')
const directory = read('/llms.txt')
assert.deepEqual(urls.sort(), paths.map(path => origin + path).sort())
assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'))
for (const prefix of ['home', 'roll', 'result', 'api']) {
  assert.ok(robots.includes('Disallow: /' + prefix + '/'))
  assert.ok(!directory.includes(origin + '/' + prefix + '/'))
}
const titles = new Set()
const descriptions = new Set()
for (const path of paths) {
  const html = read(path === '/' ? '/index.html' : path + '.html')
  const body = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
  for (const provider of ['google', 'naver']) {
    const tag = provider + '-site-verification'
    const value = path === '/' && process.env[provider.toUpperCase() + '_SITE_VERIFICATION']?.trim()
    const tags = body.split('name="' + tag + '"').length - 1
    assert.equal(tags, value ? 1 : 0, path + ' ' + tag)
    if (value) assert.ok(body.split('</head>')[0].includes('name="' + tag + '" content="' + value + '"'), tag)
  }
  assert.equal(body.match(/<h1\b/g)?.length, 1, path)
  assert.ok(body.includes('rel="canonical" href="' + origin + path + '"'), path)
  assert.ok(body.includes('property="og:url" content="' + origin + path + '"'), path)
  assert.ok(body.includes('property="og:image" content="' + origin + '/year.webp"'), path)
  assert.doesNotMatch(body, /name="robots" content="[^"]*noindex/)
  const title = body.match(/<title>([^<]+)<\/title>/)?.[1]
  const description = body.match(/name="description" content="([^"]+)"/)?.[1]
  assert.ok(title && !titles.has(title) && description && !descriptions.has(description), path)
  titles.add(title)
  descriptions.add(description)
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1])
  assert.ok(data['@graph'].some(item => item.url === origin + path && item.description === description), path)
  if (path === '/' || path === '/help') {
    for (const link of guides) assert.ok(body.includes('href="' + link + '"'), link)
  }
  if (path === '/help') {
    const questions = data['@graph'].find(item => item['@type'] === 'FAQPage').mainEntity
    assert.ok(questions.length)
    for (const item of questions) {
      assert.ok(body.includes(item.name) && body.includes(item.acceptedAnswer.text), item.name)
    }
  }
  assert.ok(directory.includes(origin + path), path)
}
for (const path of ['review', 'rolling', 'letters', 'my-home', 'postcards', 'diary', 'account', 'export']) {
  const html = read('/' + path + '.html')
  assert.match(html, /name="robots" content="noindex, nofollow"/)
  assert.doesNotMatch(html, /rel="canonical"|type="application\/ld\+json"/)
}
console.log('Verified public search metadata, visible answers, sitemap and private page exclusions.')
