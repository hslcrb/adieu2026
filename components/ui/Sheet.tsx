'use client'
import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft, LockKeyhole, X } from 'lucide-react'
import { ThemeButton } from '../Atmosphere'
import { IconButton, Button } from './Button'
type Props = {
  panel: string | null
  title: string
  status?: string
  onAccount: () => void
  onBack?: () => void
  onClose?: () => void
  children: ReactNode
}

export function Sheet({ panel, title, status, onBack, onAccount, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (!panel) {
      element.close()
      return
    }
    if (!element.open) element.showModal()
    scroll.current?.scrollTo(0, 0)
  }, [panel, title])
  return (
    <dialog
      ref={dialog}
      aria-label={panel ? title : undefined}
      data-panel={panel}
      onCancel={(e) => {
        e.preventDefault()
        onClose?.()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose?.()
      }}
    >
      {panel && (
        <div className="sheet">
          <div className="bar">
            {onBack && (
              <IconButton label="돌아가기" onClick={onBack}>
                <ArrowLeft size={19} />
              </IconButton>
            )}
            <b>{title}</b>
            <ThemeButton />
            {status && (
              <Button className="saveState" title="복구 코드와 개인정보" onClick={onAccount}>
                <LockKeyhole size={13} />
                {status}
              </Button>
            )}
            {onClose && (
              <IconButton className="close" label="닫기" onClick={onClose}>
                <X size={20} />
              </IconButton>
            )}
          </div>
          <div className="body" ref={scroll}>
            {children}
          </div>
        </div>
      )}
    </dialog>
  )
}
export function Notice({ children }: { children?: ReactNode }) {
  return children ? (
    <div className="notice" role="alert">
      {children}
    </div>
  ) : null
}
