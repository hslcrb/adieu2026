import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { stickers, knownSticker, stickerSVG } from '../lib/stickers'
import { checkedPage, fresh } from '../lib/diary'

test('all illustrated stickers are standalone and legacy marks still resolve', () => {
  assert.equal(new Set(stickers.map(stickerSVG)).size, 16)
  for (const icon of stickers) {
    assert.match(stickerSVG(icon), /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
    assert.doesNotMatch(stickerSVG(icon), /<script|<image|foreignObject|href=/)
  }
  const old = String.fromCodePoint(0x1f497)
  assert.equal(stickerSVG(old), stickerSVG('heart'))
  checkedPage({ ...fresh, marks: [{ icon: old, x: 10, y: 10, angle: 0 }] })
  assert.equal(knownSticker('unrecognized'), false)
  assert.equal(stickerSVG('<untrusted/>'), stickerSVG('star'))
})
