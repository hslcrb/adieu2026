import test from 'node:test'
import assert from 'node:assert/strict'
import { returnPath } from '../lib/routes'

test('personal views have specific OAuth return addresses', () => {
  for (const path of [
    '/review?step=7',
    '/calendar?date=2027-01-08&kind=event&view=new',
    '/calendar?view=import&year=2026',
    '/calendar?view=edit&entry=2c4b7457-5476-42df-8263-59a74b725649',
    '/diary?tab=share',
    '/my-home?tab=edit',
    '/letters?view=self',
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
  assert.equal(returnPath('/calendar/?date=2026-12-31&invite=secret#private'), '/calendar?date=2026-12-31')
  assert.equal(returnPath('/review?step=1&step=4&view=delete'), '/review')
  assert.equal(returnPath('/diary?tab=edit&adieu_google=ready&title=hello'), '/diary?tab=edit')
  assert.equal(returnPath('/account?view=add%26name%3Dfriend'), '/account')
})
