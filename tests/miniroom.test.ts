import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { defaultRoom, furnishings, roomKeys, roomLabels } from '../lib/miniroom'
import { chooseVisibility, editAnswer, visibility, snapshot, checkedPage, fresh } from '../lib/diary'
import { sharedPageMatches } from '../lib/share-preview'
import { paintRoom, grid } from '../lib/pixel-room'

const diary = {
  ...fresh,
  room: { ...defaultRoom, backdrop: 2, look: 1, song: 2, mood: 4 },
  answers: fresh.answers.map((_, i) => (i === 0 ? '봄' : '친구')),
  include: fresh.include.map((_, i) => i === 0),
  sharePhotos: true,
  photos: ['data:image/webp;base64,aaaa'],
}

test('room and result have independent opt-ins and clearing an answer removes both', () => {
  const result = snapshot(diary)
  const home = snapshot(diary, true)
  assert.equal(home.photos.length, 0)
  assert.equal(home.answers.join(''), '')
  assert.equal(result.room, undefined)
  assert.equal(result.answers.join(''), '봄')
  assert.deepEqual(home.room, diary.room)
  assert.equal(roomLabels(home.room).기분, '쉬고 싶어')
  const invited = {
    ...diary,
    ...chooseVisibility(diary, true, { include: diary.include.map((_, i) => i <= 1) }),
  }
  const updated = { ...invited, ...editAnswer(invited, 0, '') }
  assert.equal(snapshot(updated, true).answers.join(''), '친구')
  assert.equal(snapshot(updated).answers.join(''), '')
  assert.equal(visibility(updated, true).include[0], false)
  assert.equal(visibility(updated, false).include[0], false)
})

test('updating the result leaves a previously shared legacy home intact', () => {
  const old = { ...diary, room: undefined, home: { id: 'example', key: 'example', version: 1 } }
  const legacy = snapshot(old, true)
  assert.equal(checkedPage(legacy).room, undefined)
  assert.equal(legacy.photos.length, 1)
  const edited = { ...old, ...chooseVisibility(old, false, { include: fresh.include, sharePhotos: false }) }
  assert.deepEqual(snapshot(edited, true), legacy)
  assert.equal(snapshot(edited).photos.length, 0)
  assert.equal(sharedPageMatches(legacy, { ...legacy, room: defaultRoom }), true)
  assert.equal(sharedPageMatches(legacy, { ...legacy, room: diary.room }), false)
})

test('untrusted home options must match each available item', () => {
  const card = snapshot(diary, true)
  assert.deepEqual(checkedPage(card), card)
  for (const key of roomKeys) {
    for (const invalid of [-1, 1.6, null, '0', furnishings[key].length]) {
      assert.throws(() => checkedPage({ ...card, room: { ...diary.room, [key]: invalid } }))
    }
  }
  assert.throws(() =>
    checkedPage({ ...card, room: { ...diary.room, href: 'https://example.com' } as typeof diary.room }),
  )
})

test('the native room paints opaque pixels and responds to player and ambience changes', () => {
  const frame = {
    tick: 2,
    left: 155,
    walking: false,
    light: true,
    playing: false,
    heart: false,
    waving: false,
  }
  function paint(options = diary.room, f = frame) {
    const pixels = new Uint8ClampedArray(grid.width * grid.height * 4)
    paintRoom(pixels, options, f)
    return pixels
  }
  const origin = paint()
  assert(origin.every((n, i) => i % 4 !== 3 || n === 255))
  assert.deepEqual(origin, paint())
  for (const key of ['backdrop', 'look', 'pet'] as const)
    assert.notDeepEqual(origin, paint({ ...diary.room, [key]: 1 - (diary.room[key] % 2) }))
  for (const patch of [
    { left: 56 },
    { light: false },
    { playing: true },
    { heart: true },
    { waving: true },
    { tick: 39 },
  ]) {
    assert.notDeepEqual(origin, paint(diary.room, { ...frame, ...patch }))
  }
})
