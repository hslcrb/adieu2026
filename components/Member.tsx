'use client'
import { useState } from 'react'
import { KeyRound, Copy, Archive, LogOut, ShieldCheck, ArrowRight, Check } from 'lucide-react'
import { type AccountState, signIn, signUp, signOut, deleteAccount, startGoogle } from '../lib/account'
import { exportRecovery } from '../lib/vault'
import Art from './Art'
import type { Panel } from './Hero'
export const returnPanel = 'adieu:open'
function useAction() {
  const [busy, lock] = useState(false)
  const [message, note] = useState('')
  async function run(task: () => Promise<void>) {
    if (busy) return
    lock(true)
    note('')
    try {
      await task()
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
    }
  }
  return { busy, message, run }
}
function Links() {
  return (
    <div className="policyLinks">
      <a href="/privacy" target="_blank" rel="noreferrer">
        개인정보처리방침
      </a>
      <a href="/terms" target="_blank" rel="noreferrer">
        이용약관
      </a>
      <a href="/help" target="_blank" rel="noreferrer">
        도움말
      </a>
    </div>
  )
}
function Google({
  disabled,
  enabled,
  onClick,
  link = false,
}: {
  disabled: boolean
  enabled: boolean
  onClick: () => void
  link?: boolean
}) {
  return (
    <>
      <button
        className="pill googleLogin"
        type="button"
        disabled={!enabled || disabled}
        onClick={onClick}
      >
        <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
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
        {link ? 'Google 계정 연결' : 'Google로 계속하기'}
        {!enabled && ' · 준비 중'}
      </button>
    </>
  )
}
export function Gate({
  account,
  panel,
  done,
}: {
  account: AccountState
  panel: Panel
  done: (state: AccountState, newKey: boolean) => Promise<void>
}) {
  const [terms, acceptTerms] = useState(false)
  const [privacy, acceptPrivacy] = useState(false)
  const [restore, toggle] = useState(account.needsKey)
  const [code, fill] = useState('')
  const consent = terms && privacy
  const { busy, message, run } = useAction()
  return (
    <section className="recovery stack join">
      <div className="joinHeading">
        <Art id={restore ? 'planet' : 'letter'} size={65} />
        <div>
          <h2>
            {restore
              ? '다시 만난 나의 2026'
              : account.hasLocalKey
                ? '쓰던 기록을 이어 갈까요?'
                : '나만의 한 해를 간직해요'}
          </h2>
          <p>
            {account.needsKey
              ? '이 보관함을 열려면 원래 기기의 복구 코드가 필요해요'
              : restore
                ? '비밀번호 관리 앱 등에 보관한 코드를 붙여 넣어 주세요'
                : account.hasLocalKey
                  ? '이 기기의 열쇠로 이전 기록을 연결해요'
                  : '회원가입 후 기기에서 암호화한 기록을 보관해요'}
          </p>
        </div>
      </div>
      <div className="consents">
        <label>
          <input type="checkbox" checked={terms} onChange={(e) => acceptTerms(e.target.checked)} />
          <span>
            만 14세 이상이며{' '}
            <a href="/terms" target="_blank" rel="noreferrer">
              이용약관
            </a>
            에 동의해요
          </span>
        </label>
        <label>
          <input type="checkbox" checked={privacy} onChange={(e) => acceptPrivacy(e.target.checked)} />
          <span>
            <a href="/privacy" target="_blank" rel="noreferrer">
              개인정보 수집·이용
            </a>
            에 동의해요
          </span>
        </label>
        <small>
          로그인과 동기화를 위해 계정 식별값, 인증 정보, 저장 시각과 암호화한 기록을 탈퇴 시까지
          보관해요. Google 선택 시 계정 식별값의 해시를 사용해요. 두 항목은 필수이며 동의하지 않으면 회원
          기능을 쓸 수 없어요
        </small>
      </div>
      {restore ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => done(await signIn(code, consent), false))
          }}
        >
          <input
            type="password"
            autoComplete="off"
            required
            aria-label="복구 코드"
            placeholder="AD26-로 시작하는 복구 코드"
            value={code}
            onChange={(e) => fill(e.target.value)}
          />
          <button className="solid" disabled={busy || !consent || !code.trim()}>
            코드로 로그인
            <ArrowRight />
          </button>
        </form>
      ) : (
        <>
          <Google
            enabled={account.googleEnabled}
            disabled={busy || !consent}
            onClick={() =>
              run(async () => {
                sessionStorage.setItem(returnPanel, panel)
                await startGoogle(consent)
              })
            }
          />
          <button
            className="solid"
            disabled={busy || !consent}
            onClick={() => run(async () => done(await signUp(consent), true))}
          >
            <KeyRound />
            {account.hasLocalKey ? '이 기기의 열쇠로 계속하기' : '복구 코드로 회원가입'}
          </button>
        </>
      )}
      {!account.needsKey && (
        <button type="button" disabled={busy} className="textBtn" onClick={() => toggle(!restore)}>
          {restore ? '가입 · 로그인으로 돌아가기' : '이미 코드가 있어요 · 로그인'}
        </button>
      )}
      {(message || account.error) && (
        <div className="notice" role="alert">
          {message || account.error}
        </div>
      )}
      <Links />
    </section>
  )
}
function Code({ code }: { code: string }) {
  const [copied, note] = useState(false)
  return (
    <div className="stack">
      <div className="notice">
        이 코드를 아는 사람은 내 기록과 편지를 모두 열 수 있어요. 비밀번호 관리 앱 등 안전한 곳에
        보관하고, 친구에게는 공유 링크만 보내세요
      </div>
      <input value={code} aria-label="내 복구 코드" readOnly onFocus={(e) => e.target.select()} />
      <button
        className="pill"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code)
            note(true)
          } catch {
            document.querySelector<HTMLInputElement>('[aria-label="내 복구 코드"]')?.select()
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? '복사했어요' : '코드 복사'}
      </button>
    </div>
  )
}
export function SaveKey({ code, done }: { code: string; done: () => void }) {
  return (
    <section className="recovery stack">
      <Art id="star" size={58} />
      <h2>나만 갖는 열쇠를 저장해 주세요</h2>
      <p>
        로그아웃하거나 기기를 바꾸면 Google로 로그인해도 코드가 필요해요. 열쇠를 모두 잃어버리면 운영자도
        복구할 수 없어요
      </p>
      <Code code={code} />
      <button className="solid" onClick={done}>
        안전하게 보관했어요
        <ArrowRight />
      </button>
    </section>
  )
}
export function Settings({
  account,
  flush,
  onExport,
}: {
  account: AccountState
  flush: () => Promise<void>
  onExport: () => void
}) {
  const { busy, run, message } = useAction()
  const [code, show] = useState('')
  const [remove, ask] = useState(false)
  const [confirmText, fill] = useState('')
  return (
    <section className="recovery stack">
      <div className="joinHeading">
        <Art id="bear" size={59} />
        <div>
          <h2>내 계정</h2>
          <p>
            {account.googleLinked ? 'Google 계정이 연결되어 있어요' : '복구 코드로 연결된 보관함이에요'}
          </p>
        </div>
      </div>
      <button className="solid" onClick={onExport}>
        <Archive />내 기록 내보내기
      </button>
      <button
        className="pill"
        disabled={busy}
        onClick={() => run(async () => show(code ? '' : await exportRecovery()))}
      >
        <KeyRound />
        {code ? '코드 숨기기' : '내 복구 코드 확인'}
      </button>
      {code && <Code code={code} />}
      {account.googleEnabled && !account.googleLinked && (
        <Google
          link
          enabled
          disabled={busy}
          onClick={() =>
            run(async () => {
              await flush()
              sessionStorage.setItem(returnPanel, 'key')
              await startGoogle(true)
            })
          }
        />
      )}
      <p>
        <ShieldCheck size={16} /> Google 로그인도 새 기기에서는 복구 코드가 필요해요. 기록을 수정하면
        자동으로 암호화해 서버에 저장해요
      </p>
      <Links />
      <div className="spread">
        <button
          className="textBtn"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (confirm('이 기기의 열쇠를 지울까요? 다시 로그인하려면 복구 코드가 필요해요')) {
                await flush()
                await signOut()
                location.replace('/')
              }
            })
          }
        >
          <LogOut size={16} />
          로그아웃
        </button>
        <button className="textBtn danger" disabled={busy} onClick={() => ask(!remove)}>
          {remove ? '취소' : '회원 탈퇴'}
        </button>
      </div>
      {remove && (
        <div className="stack">
          <label>
            기록과 받은 편지, 공유 링크를 지우면 복구할 수 없어요. 이미 전달한 편지와 사본은 상대방에게
            남아요. 탈퇴하려면 ‘탈퇴’를 입력하세요
            <input
              autoComplete="off"
              placeholder="탈퇴"
              value={confirmText}
              onChange={(e) => fill(e.target.value)}
            />
          </label>
          <button
            className="pill danger"
            disabled={busy || confirmText !== '탈퇴'}
            onClick={() =>
              run(async () => {
                await flush()
                await deleteAccount()
                location.replace('/')
              })
            }
          >
            모든 기록 삭제하고 탈퇴
          </button>
        </div>
      )}
      {message && (
        <div role="alert" className="notice">
          {message}
        </div>
      )}
    </section>
  )
}
