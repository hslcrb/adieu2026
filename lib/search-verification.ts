import type { Metadata } from 'next'

// Public "content" fields from the two webmaster consoles, never OAuth credentials.
export function searchVerification(google?: string, naver?: string): Metadata['verification'] {
  const verification: NonNullable<Metadata['verification']> = {}
  for (const [service, raw] of [['Google', google], ['Naver', naver]] as const) {
    const value = raw?.trim()
    if (!value) continue
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) {
      throw new Error(`Invalid ${service} site verification value. Supply only the public meta tag content.`)
    }
    if (service === 'Google') verification.google = value
    else verification.other = { 'naver-site-verification': value }
  }
  return Object.keys(verification).length ? verification : undefined
}
