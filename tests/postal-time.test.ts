import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import {
  defaultDeliveryTime,
  deliveryTime,
  firstDeliveryTime,
  receiptView,
  timeRemaining,
} from '../lib/postal-time'

test('the date picker offers the next valid Korean minute even at midnight', () => {
  const midnight = Date.UTC(2026, 11, 31, 15)
  assert.equal(firstDeliveryTime(midnight - 1), '2027-01-01T00:00')
  assert.equal(firstDeliveryTime(midnight), '2027-01-01T00:01')
  assert.equal(defaultDeliveryTime(midnight - 1), '2027-01-01T00:00')
  assert.equal(defaultDeliveryTime(midnight), '2027-01-08T09:00')
  assert.equal(defaultDeliveryTime(Date.UTC(2027, 0, 8)), '2027-01-09T09:00')
  assert.equal(deliveryTime('2027-01-01T00:00'), midnight)
  assert.ok(Number.isNaN(deliveryTime('')))
  assert.ok(Number.isNaN(deliveryTime('2027-01-01T00:00Z')))
})

test('a receipt left open past delivery sends the reader to received mail', () => {
  const due = deliveryTime('2026-12-25T09:00')
  assert.equal(receiptView(due, due - 1), 'scheduled')
  assert.equal(receiptView(due, due), null)
  assert.equal(receiptView(due, due + 30_000), null)
  assert.equal(timeRemaining(due, due - 1), '곧 도착해요')
  assert.equal(timeRemaining(due, due), '도착 확인 중')
  assert.equal(timeRemaining(due, due + 30_000), '도착 확인 중')
  assert.equal(timeRemaining(due, due - 90_000), '2분 남았어요')
  assert.equal(timeRemaining(due, due - 3_660_000), '1시간 1분 남았어요')
  assert.equal(timeRemaining(due, due - 90_000_000), '1일 1시간 남았어요')
})
