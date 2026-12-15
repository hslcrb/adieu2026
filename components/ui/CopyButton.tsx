'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button, type ButtonVariant } from './Button'

type Props = {
  value: string
  children: ReactNode
  onFallback: () => void
  variant?: ButtonVariant
}

export function CopyButton({ value, children, onFallback, variant = 'pill' }: Props) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2400)
    return () => window.clearTimeout(timer)
  }, [copied])
  useEffect(() => setCopied(false), [value])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
    } catch {
      setCopied(false)
      onFallback()
    }
  }

  return (
    <Button variant={variant} onClick={copy} aria-live="polite">
      {copied ? <Check /> : <Copy />}
      {copied ? '복사했어요' : children}
    </Button>
  )
}
