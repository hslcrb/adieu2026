import { sites } from '../mesh/edge.js'

export const sharedRolling = new URL('/rolling/', sites.countdown[1]).href

// Only the invite code can cross to the countdown. Never forward an Adieu room
// URL, diary key, arbitrary destination, query string, or other fragment.
export function sharedInvitation(value: string) {
  const input = value.trim()
  const prefix = sharedRolling + '#join='
  const raw = input.startsWith(prefix) ? input.slice(prefix.length) : input
  if (!/^[a-zA-Z2-9 -]+$/.test(raw)) return null
  const code = raw.toUpperCase().replace(/[ -]/g, '')
  return /^[A-HJ-NP-Z2-9]{16}$/.test(code) ? prefix + code : null
}
