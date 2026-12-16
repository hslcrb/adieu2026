import { strict as assert } from 'node:assert'
import test from 'node:test'
import { keyRows, typewriterKey } from '../lib/typewriter'

test('a committed syllable strikes its final physical two-set key', () => {
  assert.equal(typewriterKey('나'), 'ㅏ')
  assert.equal(typewriterKey('봄'), 'ㅁ')
  assert.equal(typewriterKey('왜'), 'ㅐ')
  assert.equal(typewriterKey('읽'), 'ㄱ')
  assert.equal(typewriterKey('값'), 'ㅅ')
  assert.equal(typewriterKey('A'), 'ㅁ')
  assert.equal(typewriterKey('M'), 'ㅡ')
  for (let code = 0xac00; code <= 0xd7a3; code++) {
    assert.ok(keyRows.join('').includes(typewriterKey(String.fromCharCode(code))))
  }
})

test('commands and symbols do not strike arbitrary Korean letters', () => {
  assert.equal(typewriterKey('Enter'), 'Enter')
  assert.equal(typewriterKey('Backspace'), 'Backspace')
  assert.equal(typewriterKey(' '), 'Space')
  assert.equal(typewriterKey('?'), '')
})
