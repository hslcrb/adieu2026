import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { checkedPage, editAnswer, ending, fresh, snapshot } from '../lib/diary'

test('clearing an answer withdraws just its sharing choice, even for stale empty drafts', () => {
  const draft = {
    ...fresh,
    answers: ['봄', '눈 내린 날', ...fresh.answers.slice(2)],
    include: fresh.include.map((_, index) => index < 2),
  }
  const erased = { ...draft, ...editAnswer(draft, 1, '  ') }
  assert.deepEqual(erased.include.slice(0, 2), [true, false])
  for (const item of [erased, { ...erased, include: draft.include }]) {
    const next = { ...item, ...editAnswer(item, 1, '나만의 기억') }
    assert.equal(snapshot(next).answers.join(''), '봄')
    assert.equal(next.step, 1)
    assert.equal(next.answers[1], '나만의 기억')
  }
  assert.equal(draft.include[1], true)
  assert.equal(snapshot({ ...draft, ...editAnswer(draft, 1, '고친 글') }).answers[1], '고친 글')
})

test('friend pages expose only opted-in answers and images, with no private capabilities', () => {
  const d = {
    ...fresh,
    name: '서연',
    bio: '나의 대문',
    entries: [
      { id: 'priv', kind: 'event' as const, title: '비공개 약속', date: '2026-03-24', note: '' },
    ],
    home: { id: 'me', key: 'K', version: 1 },
    photos: ['data:image/jpeg;base64,aaaa'],
    answers: fresh.answers.map((_, i) => (i === 3 ? '바다' : '비공개')),
    include: fresh.answers.map((_, i) => i === 3),
  }
  const published = checkedPage(snapshot(d))
  assert.equal(published.answers.join(''), '바다')
  assert.equal(published.bio, '')
  assert.equal(published.photos.length, 0)
  assert.doesNotMatch(JSON.stringify(published), /비공개|entries|home|key/)
  const home = checkedPage(snapshot({ ...d, sharePhotos: true }, true))
  assert.deepEqual(home.photos, d.photos)
  assert.equal(home.bio, d.bio)
})

test('untrusted shared cards reject tracking URLs, markup stickers and invalid coordinates', () => {
  const p = snapshot(fresh)
  assert.throws(() => checkedPage({ ...p, photos: ['https://example.org/pixel.png'] }))
  assert.throws(() => checkedPage({ ...p, marks: [{ icon: '<svg>', x: 50, y: 50, angle: 0 }] }))
  assert.throws(() => checkedPage({ ...p, marks: [{ icon: '🌟', x: NaN, y: 50, angle: 0 }] }))
  assert.throws(() => checkedPage({ ...p, answers: [] }))
})

test('Korean endings reflect final consonants', () => {
  assert.equal(ending('용기'), '였다')
  assert.equal(ending('처음'), '이었다')
})
