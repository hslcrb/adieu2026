import type { ReactNode } from 'react'
import Art from '../Art'
import { Button } from '../ui/Button'

export function AccountHeading({
  icon,
  title,
  children,
}: {
  icon: string
  title: string
  children: ReactNode
}) {
  return (
    <div className="joinHeading">
      <Art id={icon} size={icon === 'bear' ? 59 : 65} />
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
    </div>
  )
}
export function GoogleSymbol() {
  return (
    <svg focusable="false" width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.205c0-.638-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.797 2.716v2.258h2.909c1.702-1.567 2.684-3.875 2.684-6.614Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.467-.806 5.956-2.181l-2.91-2.258c-.805.54-1.835.859-3.046.859-2.344 0-4.328-1.583-5.036-3.711H.957v2.332A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.709A5.41 5.41 0 0 1 3.68 9c0-.594.103-1.17.284-1.709V4.959H.957A9 9 0 0 0 0 9c0 1.45.346 2.824.957 4.041Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.321 0 2.507.454 3.44 1.346l2.582-2.582C13.463.89 11.426 0 9 0A9 9 0 0 0 .957 4.959l3.007 2.332C4.672 5.163 6.656 3.58 9 3.58Z"
      />
    </svg>
  )
}

export function GoogleLogin({
  onClick,
  disabled = false,
  busy = false,
  className = '',
}: {
  onClick: () => void
  disabled?: boolean
  busy?: boolean
  className?: string
}) {
  return (
    <Button
      className={'googleLogin ' + className}
      aria-label="로그인"
      title="Google 계정으로 로그인"
      disabled={disabled}
      busy={busy}
      onClick={onClick}
    >
      <GoogleSymbol />
      <span>로그인</span>
    </Button>
  )
}
