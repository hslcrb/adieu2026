const minute = 60_000
const hour = 60 * minute

export const occasions = [
  ['크리스마스', '2026-12-25T09:00'],
  ['새해 첫날', '2027-01-01T00:00'],
  ['졸업식', '2027-01-08T09:00'],
]

// datetime-local has no zone. A traveller and a friend in Seoul must still
// see the same appointment, even across midnight or a change of year.
function pickerTime(ms: number) {
  return new Date(ms + 9 * hour).toISOString().slice(0, 16)
}

export function firstDeliveryTime(now: number) {
  return pickerTime(now + minute)
}

export function defaultDeliveryTime(now: number) {
  return occasions.find(([, time]) => time >= firstDeliveryTime(now))?.[1] ?? pickerTime(now + 24 * hour)
}

export function deliveryTime(value: string) {
  return /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? Date.parse(value + ':00+09:00') : NaN
}

// This only chooses the initial mailbox tab. The server is the sole authority
// for releasing letters, including when the client's clock is wrong.
export function receiptView(deliverAt: number, now: number) {
  return deliverAt > now ? 'scheduled' : null
}

export function timeRemaining(deliverAt: number, now: number) {
  const minutes = Math.ceil((deliverAt - now) / minute)
  if (minutes <= 0) return '도착 확인 중'
  if (minutes <= 1) return '곧 도착해요'
  if (minutes < 60) return minutes + '분 남았어요'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours < 24) return hours + '시간' + (rest ? ' ' + rest + '분' : '') + ' 남았어요'
  const days = Math.floor(hours / 24)
  return days + '일' + (hours % 24 ? ' ' + (hours % 24) + '시간' : '') + ' 남았어요'
}
