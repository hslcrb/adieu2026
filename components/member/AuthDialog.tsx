'use client'
import { useEffect } from 'react'
import { X } from 'lucide-react'
import type { AccountState, OAuthProvider, ProviderAvailability } from '../../lib/account'
import { Keepsake } from '../Keepsake'
import { SiteLinks } from '../ui/SiteLinks'
import { LoginPanel } from './AccountElements'

export function AuthDialog({
  open,
  onClose,
  onOAuth,
  onEmailSignedIn,
  busy,
  activeProvider,
  message,
  providers,
}: {
  open: boolean
  onClose: () => void
  onOAuth: (provider: OAuthProvider) => void
  onEmailSignedIn: (state: AccountState) => void
  busy: boolean
  activeProvider: OAuthProvider | null
  message: string
  providers?: ProviderAvailability
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  if (!open) return null

  return (
    <div
      className="authModalBackdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-dialog-title"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div className="authModalCard" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="authModalClose"
          aria-label="로그인 창 닫기"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
        <div className="authModalBadge">
          <Keepsake kind="mail" interactive />
        </div>
        <h2 id="auth-dialog-title">아듀 우체국 로그인</h2>
        <p className="authModalSub">편한 방법으로 나의 겨울 우체국을 열어 보세요</p>
        <LoginPanel
          onOAuth={onOAuth}
          onEmailSignedIn={onEmailSignedIn}
          busy={busy}
          activeProvider={activeProvider}
          message={message}
          providers={providers}
        />
        <p className="authModalFoot">만 14세 이상이면 첫 로그인으로 가입돼요</p>
        <SiteLinks variant="account" />
      </div>
    </div>
  )
}
