'use client'
import { useState, type FormEvent } from 'react'
import { KeyRound, LoaderCircle, LogIn, Mail } from 'lucide-react'
import {
  startEmailLogin,
  verifyEmailLogin,
  type AccountState,
  type OAuthProvider,
  type ProviderAvailability,
} from '../../lib/account'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'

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

export function KakaoSymbol() {
  return (
    <svg focusable="false" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        fill="#191919"
        d="M10 2.6C5.58 2.6 2 5.39 2 8.83c0 2.22 1.49 4.17 3.74 5.28l-.95 3.52c-.08.3.26.54.52.36l4.18-2.79c.17.01.34.02.51.02 4.42 0 8-2.79 8-6.39S14.42 2.6 10 2.6Z"
      />
    </svg>
  )
}

export function GithubSymbol() {
  return (
    <svg focusable="false" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10 1.5A8.5 8.5 0 0 0 7.31 18.06c.43.08.58-.18.58-.41v-1.45c-2.37.52-2.87-1.14-2.87-1.14-.39-.98-.95-1.24-.95-1.24-.77-.53.06-.52.06-.52.86.06 1.31.88 1.31.88.76 1.3 1.99.93 2.48.71.08-.55.3-.93.54-1.14-1.89-.21-3.88-.95-3.88-4.21 0-.93.33-1.69.88-2.29-.09-.22-.38-1.08.08-2.26 0 0 .72-.23 2.34.87a8.18 8.18 0 0 1 4.26 0c1.62-1.1 2.34-.87 2.34-.87.46 1.18.17 2.04.08 2.26.55.6.88 1.36.88 2.29 0 3.27-1.99 4-3.89 4.21.31.26.58.78.58 1.58v2.34c0 .23.15.49.59.41A8.5 8.5 0 0 0 10 1.5Z"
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
      title="카카오 · Google · GitHub · 이메일로 로그인"
      disabled={disabled}
      busy={busy}
      busyLabel={
        <>
          <LoaderCircle size={18} />
          로그인 중
        </>
      }
      onClick={onClick}
    >
      <LogIn size={17} />
      <span>로그인</span>
    </Button>
  )
}

export function LoginPanel({
  onOAuth,
  onEmailSignedIn,
  busy = false,
  activeProvider,
  message = '',
  providers,
}: {
  onOAuth: (provider: OAuthProvider) => void
  onEmailSignedIn: (state: AccountState) => void
  busy?: boolean
  activeProvider?: OAuthProvider | null
  message?: string
  providers?: ProviderAvailability
}) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [emailBusy, setEmailBusy] = useState(false)
  const [localMsg, setLocalMsg] = useState('')
  const [sentNotice, setSentNotice] = useState('')

  const locked = busy || emailBusy

  async function requestCode(e: FormEvent) {
    e.preventDefault()
    const trimmed = email.trim()
    if (!trimmed) {
      setLocalMsg('이메일 주소를 입력해 주세요')
      return
    }
    setEmailBusy(true)
    setLocalMsg('')
    setSentNotice('')
    try {
      await startEmailLogin(trimmed)
      setStep('code')
      setCode('')
      setSentNotice(`${trimmed}로 6자리 인증 번호를 보냈어요. 10분 안에 입력해 주세요.`)
    } catch (err) {
      setLocalMsg((err as Error).message)
    } finally {
      setEmailBusy(false)
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault()
    const cleaned = code.replace(/\s+/g, '')
    if (!/^\d{6}$/.test(cleaned)) {
      setLocalMsg('이메일로 받은 6자리 숫자를 입력해 주세요')
      return
    }
    setEmailBusy(true)
    setLocalMsg('')
    try {
      const state = await verifyEmailLogin(email.trim(), cleaned)
      onEmailSignedIn(state)
    } catch (err) {
      setLocalMsg((err as Error).message)
    } finally {
      setEmailBusy(false)
    }
  }

  const combinedError = localMsg || message

  return (
    <div className="authStack">
      <Notice>{combinedError}</Notice>
      {sentNotice && !combinedError && (
        <p className="authInfo" role="status">
          {sentNotice}
        </p>
      )}
      <div className="oauthGroup">
        <Button
          className="authBtn kakaoLogin"
          disabled={locked}
          busy={busy && activeProvider === 'kakao'}
          busyLabel={
            <>
              <LoaderCircle size={18} />
              카카오로 이동 중
            </>
          }
          onClick={() => {
            setLocalMsg('')
            onOAuth('kakao')
          }}
        >
          <KakaoSymbol />
          <span>카카오로 시작하기</span>
        </Button>

        <Button
          className="authBtn googleLogin"
          disabled={locked}
          busy={busy && activeProvider === 'google'}
          busyLabel={
            <>
              <LoaderCircle size={18} />
              Google로 이동 중
            </>
          }
          onClick={() => {
            setLocalMsg('')
            onOAuth('google')
          }}
        >
          <GoogleSymbol />
          <span>Google로 시작하기</span>
        </Button>

        <Button
          className="authBtn githubLogin"
          disabled={locked}
          busy={busy && activeProvider === 'github'}
          busyLabel={
            <>
              <LoaderCircle size={18} />
              GitHub로 이동 중
            </>
          }
          onClick={() => {
            setLocalMsg('')
            onOAuth('github')
          }}
        >
          <GithubSymbol />
          <span>GitHub로 시작하기</span>
        </Button>
      </div>

      <div className="authDivider" aria-hidden="true">
        <span>또는 이메일로 시작하기</span>
      </div>

      {step === 'email' ? (
        <form className="emailForm" onSubmit={requestCode} noValidate>
          <label className="emailLabel">
            <span className="srOnly">이메일 주소</span>
            <Mail size={16} aria-hidden="true" />
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              disabled={locked}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <Button
            type="submit"
            className="authBtn emailSubmit"
            disabled={locked || !email.trim()}
            busy={emailBusy}
            busyLabel={
              <>
                <LoaderCircle size={17} />
                인증 번호 보내는 중
              </>
            }
          >
            이메일로 인증 번호 받기
          </Button>
        </form>
      ) : (
        <form className="emailForm" onSubmit={submitCode} noValidate>
          <label className="emailLabel">
            <span className="srOnly">6자리 인증 번호</span>
            <KeyRound size={16} aria-hidden="true" />
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6자리 인증 번호"
              value={code}
              disabled={locked}
              onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ''))}
              autoFocus
            />
          </label>
          <Button
            type="submit"
            className="authBtn emailSubmit"
            disabled={locked || code.length < 6}
            busy={emailBusy}
            busyLabel={
              <>
                <LoaderCircle size={17} />
                확인 중
              </>
            }
          >
            인증하고 우체국 들어가기
          </Button>
          <div className="emailSubActions">
            <button
              type="button"
              className="textBtn"
              disabled={locked}
              onClick={() => {
                setStep('email')
                setCode('')
                setLocalMsg('')
                setSentNotice('')
              }}
            >
              이메일 바꾸기
            </button>
            <button type="button" className="textBtn" disabled={locked} onClick={requestCode}>
              번호 다시 받기
            </button>
          </div>
        </form>
      )}
      {providers &&
        !providers.google &&
        !providers.kakao &&
        !providers.github &&
        !providers.email && (
          <p className="authHint">서버 환경 변수가 설정되면 즉시 로그인할 수 있어요</p>
        )}
    </div>
  )
}
