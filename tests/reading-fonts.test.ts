import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fresh } from '../lib/diary'
import { archiveHTML, makeArchive } from '../lib/export'

const font = (name: string) => readFileSync('public/fonts/' + name + '.woff2')
const license = readFileSync('public/licenses/gowun-batang.txt', 'utf8')
const page = makeArchive(fresh, [], 0)

test('the first view and the standalone yearbook use local Gowun fonts at both weights', () => {
  for (const weight of [400, 700]) {
    const small = font('gowun-first-' + weight)
    const full = font('gowun-' + weight)
    for (const file of [small, full]) assert.equal(file.subarray(0, 4).toString(), 'wOF2')
    assert.ok(small.length < full.length)
  }
  const regular = font('gowun-400').toString('base64')
  const bold = font('gowun-700').toString('base64')
  const output = archiveHTML(page, { regular, bold, license })
  assert.ok(output.includes(regular) && output.includes(bold))
  assert.ok(output.includes('Copyright 2021 The Gowun Batang Project Authors'))
  assert.ok(output.includes('SIL OPEN FONT LICENSE'))
  assert.equal(output.match(/@font-face/g)?.length, 2)
  assert.ok(!output.includes('url("http'))
})

test('the yearbook works without embedded fonts if their license is unavailable', () => {
  const base = { regular: 'd09GMg==', bold: 'd09GMg==' }
  assert.doesNotMatch(archiveHTML(page, { ...base, license: '' }), /@font-face/)
  const malformed = '</style><script>bad()</script>'
  const output = archiveHTML(page, { ...base, regular: malformed, license: license + malformed })
  assert.ok(!output.includes('<script>'))
  assert.equal(output.match(/@font-face/g)?.length, 1)
})
