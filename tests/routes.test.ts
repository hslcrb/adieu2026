import test from 'node:test'
import assert from 'node:assert/strict'
import { returnPath } from '../lib/routes'

test('personal views have specific OAuth return addresses', () => {
  for (const path of [
    '/',
    '/?feed=all',
    '/?feed=photos',
    '/?feed=letters',
    '/?feed=answers',
    '/?feed=letters&access=recover',
    '/review?step=7',
    '/review?view=recap',
    '/my-home?room=decorate',
    '/my-home?room=share',
    '/my-home?room=album&photo=3',
    '/diary?tab=share',
    '/my-home?tab=edit',
    '/letters?view=self',
    '/letters?connect=1',
    '/letters?letter=' + 'e1'.repeat(16),
    '/export?format=html',
    '/account?view=migrate',
    '/letters?view=write&access=recover',
  ])
    assert.equal(returnPath(path), path)
})

test('only selectors belonging to the destination survive, without free text, fragments or duplicate keys', () => {
  for (const path of [
    'https://example.org/',
    '//example.org',
    '/api/auth/status',
    '/help',
    '/review/../terms',
    '/result/' + '0'.repeat(43) + '#private',
  ])
    assert.equal(returnPath(path), '/review')
  assert.equal(returnPath('/letters?view=import&letter=confidential&access=invalid'), '/letters')
  assert.equal(returnPath('/letters?connect=1&next=https://example.org/#private'), '/letters?connect=1')
  assert.equal(returnPath('/letters?connect=1&connect=1'), '/letters')
  assert.equal(returnPath('/letters?connect=other'), '/letters')
  assert.equal(returnPath('/account?connect=1'), '/account')
  assert.equal(returnPath('/my-home?room=album&photo=5#secret'), '/my-home?room=album')
  assert.equal(returnPath('/calendar/?date=2026-12-31&invite=secret#private'), '/review')
  assert.equal(returnPath('/review?step=1&step=4&view=delete'), '/review')
  assert.equal(returnPath('/diary?tab=edit&adieu_google=ready&title=hello'), '/diary?tab=edit')
  assert.equal(returnPath('/account?view=add%26name%3Dfriend'), '/account')
})

test('the home return address carries only one fixed feed selector', () => {
  assert.equal(returnPath('/?feed=photos&adieu_google=ready&from=name#private'), '/?feed=photos')
  assert.equal(returnPath('/?feed=letters&feed=answers'), '/')
  assert.equal(returnPath('/?access=recover&feed=inbox'), '/?access=recover')
  assert.equal(returnPath('/?access=other&feed=inbox'), '/')
  assert.equal(returnPath('/?feed=all%26secret%3Dx'), '/')
  assert.equal(returnPath('/#private'), '/')
  assert.equal(returnPath('//example.org/?feed=all'), '/review')
})
