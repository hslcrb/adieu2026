'use client'

import { useMemo, useSyncExternalStore } from 'react'

type Fields = Record<string, string | null>
type Options = { replace?: boolean; anchor?: 'countdown' | 'top' }
const event = 'adieu:navigation'

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(event, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(event, onChange)
  }
}

const search = () => location.search
const serverSearch = () => ''

// The Next static export owns the document. Keep one history entry per user
// choice without unmounting the in-memory vault or synthesizing popstate.
export function navigate(path: string, replace = false) {
  if (path === location.pathname + location.search + location.hash) return
  if (replace) history.replaceState(null, '', path)
  else history.pushState(null, '', path)
  window.dispatchEvent(new Event(event))
}

export function setPageQuery(fields: Fields, options: Options = {}) {
  const params = new URLSearchParams(location.search)
  for (const [key, value] of Object.entries(fields)) {
    if (value === null) params.delete(key)
    else params.set(key, value)
  }
  const query = params.toString()
  // Share keys stay in the original fragment. Never copy them to state or a query.
  const hash = options.anchor && location.pathname === '/' ? '#' + options.anchor : location.hash
  navigate(location.pathname + (query ? '?' + query : '') + hash, options.replace)
}

export function usePageQuery() {
  const value = useSyncExternalStore(subscribe, search, serverSearch)
  return [useMemo(() => new URLSearchParams(value), [value]), setPageQuery] as const
}
