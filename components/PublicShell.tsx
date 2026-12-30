'use client'

import { useEffect, type ReactNode } from 'react'
import { mountPanel } from '../mesh/panel.js'
import { clearSignedOutAccount } from '../lib/account'
import { MotionConfig } from 'framer-motion'

export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}

export default function PublicShell() {
  useEffect(() => {
    mountPanel('adieu', clearSignedOutAccount)
    if (process.env.NODE_ENV !== 'production' || !window.isSecureContext || !('serviceWorker' in navigator))
      return
    // Never pass the current URL, which may include a share key or an OAuth response.
    void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {
      // A blocked service worker must not affect the online app.
    })
  }, [])
  return null
}
