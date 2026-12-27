import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchVerification } from '../lib/search-verification'

test('unconfigured ownership tags are absent and each provider works independently', () => {
  const google = 'a_B-'.repeat(10)
  const naver = '1234567890abcdef'.repeat(2)
  assert.equal(searchVerification(undefined, '  '), undefined)
  assert.deepEqual(searchVerification(' ' + google), { google })
  const other = { 'naver-site-verification': naver }
  assert.deepEqual(searchVerification('', naver), { other })
  assert.deepEqual(searchVerification(google, naver), { google, other })
})

test('reject pasted markup and malformed claims without echoing their contents', () => {
  for (const raw of ['<meta name="google-site-verification" content="not-a-token">', 'x'.repeat(129), 'short']) {
    assert.throws(() => searchVerification(raw), (error: Error) =>
      error.message.includes('Invalid Google') && !error.message.includes(raw))
    assert.throws(() => searchVerification(undefined, raw), /Invalid Naver/)
  }
})
