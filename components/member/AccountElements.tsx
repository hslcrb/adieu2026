import type { ReactNode } from 'react'
import Art from '../Art'
import { Button } from '../ui/Button'
import { SiteLink } from '../ui/SiteLinks'
import { CheckField } from '../ui/Fields'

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
export function GoogleLogin({
  enabled,
  disabled,
  onClick,
}: {
  enabled: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <Button variant="pill" className="googleLogin" disabled={!enabled || disabled} onClick={onClick}>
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
      Google로 계속하기{!enabled && ' · 준비 중'}
    </Button>
  )
}

export function ConsentFields({
  terms,
  privacy,
  onTerms,
  onPrivacy,
}: {
  terms: boolean
  privacy: boolean
  onTerms: (v: boolean) => void
  onPrivacy: (v: boolean) => void
}) {
  return (
    <div className="consents">
      <CheckField checked={terms} onChange={onTerms}>
        <span>
          만 14세 이상이며 <SiteLink page="terms" newTab />에 동의해요
        </span>
      </CheckField>
      <CheckField checked={privacy} onChange={onPrivacy}>
        <span>
          <SiteLink page="privacy" newTab>
            개인정보 수집·이용
          </SiteLink>
          에 동의해요
        </span>
      </CheckField>
      <small>
        로그인과 동기화를 위해 Google 계정 식별자의 해시, 인증 정보, 저장 시각과 암호화한 기록을 탈퇴
        시까지 보관해요. 인증 중 전달되는 이메일은 저장하지 않아요. 두 항목에 동의해야 회원 기능을 쓸 수
        있어요
      </small>
    </div>
  )
}
