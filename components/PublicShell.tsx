'use client'

import { useEffect } from 'react'

export default function PublicShell() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !window.isSecureContext || !('serviceWorker' in navigator)) return
    // Never pass the current URL, which may include a share key or an OAuth response.
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // A blocked service worker must not affect the online app.
    })
  }, [])
  return null
}
