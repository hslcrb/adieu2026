import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { fresh, snapshot } from '../lib/diary'
import { sharedPageMatches } from '../lib/share-preview'

const diary = {
  ...fresh,
  name: '여름',
  bio: '반가워',
  answers: fresh.answers.map((_, i) => '회고 ' + i),
  include: fresh.include.map((_, i) => i === 1),
  photos: ['data:image/jpeg;base64,aaaa'],
}

test('private changes do not make an existing result link look out of date', () => {
  const live = structuredClone(snapshot(diary))
  const privateEdit = {
    ...diary,
    answers: diary.answers.map((a, i) => (i === 1 ? a : a + '!')),
    photos: [],
    bio: '미니홈피에만 보여요',
    step: 4,
  }
  assert.equal(sharedPageMatches(live, snapshot(privateEdit)), true)
  assert.equal(sharedPageMatches(snapshot(diary, true), snapshot(privateEdit, true)), false)
})

test('the link must reflect additions, removals and edits to shared content before copying', () => {
  const live = snapshot(diary)
  for (const change of [
    { include: fresh.include },
    { include: fresh.include.map(() => true) },
    { answers: fresh.answers.map(() => '수정') },
    { sharePhotos: true },
    { name: '겨울' },
    { cover: 7 },
    { theme: 1 },
    { marks: [] },
    { marks: diary.marks.map((mark) => ({ ...mark, x: mark.x + 1 })) },
  ]) {
    const updated = snapshot({ ...diary, ...change })
    assert.equal(sharedPageMatches(live, updated), false)
    assert.equal(sharedPageMatches(updated, live), false)
  }
})
