import assert from 'node:assert/strict'
import test from 'node:test'
import { fresh } from '../lib/diary'
import { stickerPosition } from '../lib/sticker-placement'

test('new stickers fill the border before the middle and fit the smallest preview', () => {
  const marks: { x: number; y: number }[] = []
  for (let i = 0; i < 18; i++) {
    const p = stickerPosition(marks)
    if (i < 8) assert.ok(p.x === 10 || p.x === 90)
    for (const mark of marks) {
      assert.ok(Math.hypot((mark.x - p.x) * 2.5, (mark.y - p.y) * 1.8) >= 43)
    }
    marks.push(p)
  }
})

test('adding to a saved or dragged arrangement leaves all existing stickers intact', () => {
  const old = [...fresh.marks, { x: 10, y: 85 }, { x: 11, y: 85 }, { x: 9, y: 85 }, { x: 90, y: 14 }]
  const copy = structuredClone(old)
  const p = stickerPosition(old)
  assert.deepEqual(old, copy)
  assert.deepEqual(stickerPosition(old), p)
  for (const mark of old) assert.ok(Math.hypot((mark.x - p.x) * 2.5, (mark.y - p.y) * 1.8) >= 43)
})

test('packed freehand stickers use available gaps between the original slots', () => {
  const marks = [18, 47, 76].flatMap((y) => [16, 42, 65, 88].map((x) => ({ x, y })))
  const next = stickerPosition(marks)
  assert.ok(next.x >= 10 && next.x <= 90 && next.y >= 14 && next.y <= 86)
  for (const mark of marks) assert.ok(Math.hypot((mark.x - next.x) * 2.5, (mark.y - next.y) * 1.8) >= 35)
})
