import test from 'node:test'
import assert from 'node:assert/strict'
import { setPageQuery } from '../lib/use-page-query'

test('screen changes preserve unrelated choices, ignore repeated taps and keep sharing keys in the fragment', (t) => {
  const page = new URL('https://example.org/my-home?tab=edit')
  const actions: string[] = []
  const write = (mode: string) => (state: unknown, _: string, href: string) => {
    assert.equal(state, null)
    actions.push(mode)
    page.href = new URL(href, page).href
  }
  const target = new EventTarget()
  let updates = 0
  target.addEventListener('adieu:navigation', () => updates++)
  for (const [key, value] of Object.entries({
    window: target, location: page, history: { pushState: write('push'), replaceState: write('replace') },
  })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  setPageQuery({ room: 'profile' })
  setPageQuery({ room: 'profile' })
  assert.equal(page.search, '?tab=edit&room=profile')
  setPageQuery({ preview: 'full', room: null }, { replace: true })
  assert.equal(page.search, '?tab=edit&preview=full')
  page.href = 'https://example.org/home/' + 'X'.repeat(43) + '#example-fragment'
  setPageQuery({ view: 'write' })
  assert.equal(page.search, '?view=write')
  assert.equal(page.hash, '#example-fragment')
  assert.deepEqual(actions, ['push', 'replace', 'push'])
  assert.equal(updates, 3)
})
