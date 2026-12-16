import test from 'node:test'
import assert from 'node:assert/strict'
import { setPageQuery } from '../lib/use-page-query'

test('screen changes preserve unrelated choices, ignore repeated taps and keep sharing keys in the fragment', (t) => {
  const page = new URL('https://example.org/calendar?date=2026-12-25')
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
  setPageQuery({ view: 'new' })
  setPageQuery({ view: 'new' })
  assert.equal(page.search, '?date=2026-12-25&view=new')
  setPageQuery({ kind: 'book', view: null }, { replace: true })
  assert.equal(page.search, '?date=2026-12-25&kind=book')
  page.href = 'https://example.org/home/' + 'X'.repeat(43) + '#example-fragment'
  setPageQuery({ view: 'write' }, { anchor: 'top' })
  assert.equal(page.search, '?view=write')
  assert.equal(page.hash, '#example-fragment')
  page.href = 'https://example.org/?scene=sea'
  setPageQuery({ day: '2027-01-08' }, { anchor: 'countdown' })
  assert.equal(page.pathname + page.search + page.hash, '/?scene=sea&day=2027-01-08#countdown')
  assert.deepEqual(actions, ['push', 'replace', 'push', 'push'])
  assert.equal(updates, 4)
})
