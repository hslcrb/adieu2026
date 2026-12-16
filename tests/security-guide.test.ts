import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { topics } from '../app/security/topics'
import Postmark from '../app/security/Postmark'
import { SiteLinks } from '../components/ui/SiteLinks'
import { isPage } from '../lib/routes'

test('the public security guide is distinct from authenticated panels and has stable chapter links', () => {
  assert.equal(isPage('/security'), false)
  const manual = readFileSync('docs/security.md', 'utf8')
  for (const variant of ['guide', 'footer', 'account'] as const) {
    const nav = renderToStaticMarkup(h(SiteLinks, { variant }))
    assert.match(nav, /href="\/security"/)
    assert.match(nav, /href="\/privacy"/)
  }
  assert.deepEqual(
    topics.map((t) => t.id),
    ['vault', 'share', 'letter', 'export'],
  )
  for (const topic of topics) {
    assert.ok(manual.includes('/security#' + topic.id))
    assert.ok(isPage(topic.action[1].split('?')[0]))
    assert.equal(topic.steps.length, 3)
    for (const [kind, label, note] of topic.steps) {
      const svg = renderToStaticMarkup(h(Postmark, { kind }))
      assert.match(svg, /aria-hidden="true"/)
      assert.match(svg, /<path /)
      assert.doesNotMatch(svg, /<(?:image|script|foreignObject)\b|href=/i)
      assert.ok(label && note)
    }
  }
})

test('plain language guidance distinguishes old vaults, shared copies, delivery enforcement and exports', () => {
  const [vault, share, letter, file] = topics
  assert.match(vault.detail, /서버가 열쇠를 복원/)
  assert.match(share.title, /누구나/)
  assert.match(share.detail, /같은 링크/)
  assert.match(letter.text, /서버가 시간/)
  assert.match(letter.detail, /도착한 뒤에도/)
  assert.match(file.caveat, /ZIP/)
  assert.match(file.text, /공유하지 않은/)
})
