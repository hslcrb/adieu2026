import { strict as assert } from 'node:assert'
import test from 'node:test'
import { questions } from '../lib/diary'
import { chooseMood, longAnswerLimit, reviewStep, yearReading } from '../lib/review'

test('a year reading keeps original chapter positions and omits whitespace and blank pages', () => {
  const answers = Object.freeze(['  ', '우리 집\n  첫눈', '', '', '눈을 감고', '', '안녕'])
  const { pages, missing } = yearReading(answers)
  assert.equal(missing, 0)
  assert.deepEqual(
    pages.map((p) => p.step),
    [1, 4, 6],
  )
  assert.deepEqual(
    pages.map((p) => p.answer),
    ['우리 집\n  첫눈', '눈을 감고', '안녕'],
  )
  assert.equal(pages[2].label, questions[6].label)
  assert.deepEqual(yearReading([]), { pages: [], missing: 0 })
  assert.equal(yearReading(questions.map((q) => q.label)).missing, -1)
})

test('a direct chapter takes priority, invalid bookmarks fall back to a valid saved page', () => {
  assert.equal(reviewStep('7', 0), 6)
  for (const raw of [null, '', '0', '01', '1.2', '8', '1e0']) {
    assert.equal(reviewStep(raw, 3), 3)
    assert.equal(reviewStep(raw, -1), 0)
    assert.equal(reviewStep(raw, questions.length), 0)
  }
})

test('mood stamps toggle, keep a custom note intact and never truncate a full page', () => {
  const [a, b] = questions[3].options!
  const note = '눈 내리는 날,\n  따뜻한 홍차 한 모금\n'
  assert.equal(chooseMood('', a), a)
  assert.equal(chooseMood(note, a), a + '\n' + note)
  assert.equal(chooseMood(a + '\n' + note, a), note)
  assert.equal(chooseMood(a + '\n' + note, b), b + '\n' + note)
  assert.equal(chooseMood('설렘 가득', a), a + '\n설렘 가득')
  assert.equal(chooseMood('가'.repeat(longAnswerLimit), b), null)
  const exact = '가'.repeat(longAnswerLimit - a.length - 1)
  assert.equal(chooseMood(exact, a)?.length, longAnswerLimit)
})
