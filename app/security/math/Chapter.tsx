import type { ReactNode } from 'react'
import { ArrowUp } from 'lucide-react'
import s from './math.module.css'

const chapters = [
  ['example', '한 비트 실험', '“눈”이라는 답을 저장하면'],
  ['hash', '바이트와 해시', '한 글자가 256비트 지문이 되기까지'],
  ['login', 'Google 로그인', 'Google이 확인한 계정을 어떻게 알아볼까요?'],
  ['passkey', '서명과 패스키', '서버가 보는 서명과 기기에 남는 비밀'],
  ['hkdf', '열쇠 만들기', '한 비밀에서 용도별 열쇠를 만드는 법'],
  ['gcm', 'AES와 위변조 검증', '어떻게 내용을 숨기고 변경을 알아낼까요?'],
  ['vault', '보관함의 두 겹', '패스키부터 기록 한 줄까지'],
  ['recovery', '복구와 이전', '열쇠를 잃거나 바꿨을 때'],
  ['share', '공유 링크', '링크를 보내면 누가 무엇을 받을까요?'],
  ['letter', '편지와 타원곡선', '두 기기가 같은 열쇠를 만드는 수학'],
  ['limits', '남아 있는 위험', '어디까지 믿을 수 있을까요?'],
] as const
type Id = (typeof chapters)[number][0]
const repo = 'https://github.com/hslcrb/adieu2026/blob/79dff152a56f8191bd54c3b325a1d230e0d23d9b/'

const references = {
  encoding: ['RFC 4648 §5', 'https://www.rfc-editor.org/rfc/rfc4648#section-5'],
  sha: ['SHA-256 · RFC 6234 §6', 'https://www.rfc-editor.org/rfc/rfc6234#section-6'],
  pkce: ['PKCE · RFC 7636 §4.2', 'https://www.rfc-editor.org/rfc/rfc7636#section-4.2'],
  oidc: ['Google OpenID Connect', 'https://developers.google.com/identity/openid-connect/openid-connect'],
  rsa: ['RSA · RFC 8017 §8.2', 'https://www.rfc-editor.org/rfc/rfc8017#section-8.2'],
  webauthn: ['WebAuthn 인증 검증', 'https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion'],
  prf: ['WebAuthn PRF', 'https://www.w3.org/TR/webauthn-3/#prf-extension'],
  ecc: ['타원곡선 연산과 서명 · RFC 6090', 'https://www.rfc-editor.org/rfc/rfc6090'],
  hmac: ['HMAC · RFC 2104 §2', 'https://www.rfc-editor.org/rfc/rfc2104#section-2'],
  hkdf: ['HKDF · RFC 5869 §2', 'https://www.rfc-editor.org/rfc/rfc5869#section-2'],
  aes: ['AES · FIPS 197', 'https://csrc.nist.gov/pubs/fips/197/final'],
  gcm: ['GCM · NIST SP 800-38D §§6–8', 'https://csrc.nist.gov/pubs/sp/800/38/d/final'],
  webcrypto: ['Web Crypto API', 'https://www.w3.org/TR/webcrypto-2/'],
  fragment: ['주소의 # 뒤 부분 · MDN', 'https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment'],
  curve: ['P-256 · NIST SP 800-186', 'https://csrc.nist.gov/pubs/sp/800/186/final'],
  ecdh: ['ECDH 계산 예 · RFC 5903 §8', 'https://www.rfc-editor.org/rfc/rfc5903#section-8'],
  backup: ['Cloudflare 시점 복구', 'https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api'],
} as const

const order = (index: number) => String(index + 1).padStart(2, '0')

export function Contents() {
  return (
    <nav className={s.index} aria-label="암호 해설 차례" id="contents">
      <h2>차례</h2>
      <ol>
        {chapters.map(([id, short], i) => (
          <li key={id}><a href={'#' + id}><span>{order(i)}</span>{short}</a></li>
        ))}
      </ol>
    </nav>
  )
}

export function Chapter({ id, sources = [], files = [], children }: {
  id: Id
  sources?: (keyof typeof references)[]
  files?: string[]
  children: ReactNode
}) {
  const i = chapters.findIndex(([slug]) => slug === id)
  return (
    <section className={s.chapter} id={id} aria-labelledby={id + '-title'}>
      <header>
        <span>{order(i)} / {chapters.length}</span>
        <a href="#contents">차례 <ArrowUp size={14} aria-hidden="true" /></a>
      </header>
      <h2 id={id + '-title'}><a href={'#' + id}>{chapters[i][2]}</a></h2>
      {children}
      <footer>
        {sources.map((key) => <a key={key} href={references[key][1]} rel="noreferrer">{references[key][0]}</a>)}
        {files.map((file) => <a key={file} href={repo + file} rel="noreferrer">{file}</a>)}
      </footer>
    </section>
  )
}

export function Formula({ children }: { children: string | string[] }) {
  return <div className={s.formula}><code>{Array.isArray(children) ? children.join('\n') : children}</code></div>
}

export function Note({ children }: { children: ReactNode }) {
  return <aside className={s.note}>{children}</aside>
}
