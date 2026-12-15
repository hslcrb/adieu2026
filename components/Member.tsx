'use client'
import { useState } from 'react'
import { KeyRound, Copy, Archive, LogOut, ShieldCheck, ArrowRight, Check } from 'lucide-react'
import { type AccountState, openAfterGoogle, signOut, deleteAccount, startGoogle } from '../lib/account'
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
}: {
  disabled: boolean
  enabled: boolean
  onClick: () => void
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
        Google로 계속하기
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
  const [restore, toggle] = useState(false)
  const [code, fill] = useState('')
  const consent = terms && privacy
  const { busy, message, run } = useAction()
  const launch = (confirmed: boolean) =>
    run(async () => {
      sessionStorage.setItem(returnPanel, panel)
      await startGoogle(confirmed)
    })
  const problem = message || account.error
  if (account.pending) {
    const needsCode = restore || account.needsKey
    return (
      <section className="recovery stack join">
        <div className="joinHeading">
          <Art id="planet" size={65} />
          <div>
            <h2>
              {needsCode
                ? '이제 기록을 열어 볼까요?'
                : account.hasLocalKey
                  ? '쓰던 기록을 이어 갈까요?'
                  : '어떤 보관함을 열까요?'}
            </h2>
            <p>
              <ShieldCheck size={15} /> Google 인증을 마쳤어요
            </p>
          </div>
        </div>
        {needsCode ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => done(await openAfterGoogle(code), false))
            }}
          >
            <p>
              {account.googleLinked
                ? '이 Google 계정과 연결된 보관함을 열려면 원래 기기의 복구 코드가 필요해요'
                : '기존 복구 코드를 입력하면 이 Google 계정에 보관함을 연결해요'}
            </p>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              aria-label="복구 코드"
              placeholder="AD26-로 시작하는 복구 코드"
              value={code}
              onChange={(e) => fill(e.target.value)}
            />
            <button className="solid" disabled={busy || !code.trim()}>
              <KeyRound />
              보관함 열기
            </button>
            {!account.needsKey && (
              <button
                className="textBtn"
                type="button"
                disabled={busy}
                onClick={() => {
                  fill('')
                  toggle(false)
                }}
              >
                다른 보관함 선택
              </button>
            )}
          </form>
        ) : (
          <>
            <p>
              {account.hasLocalKey
                ? '이 기기에 있는 보관함을 지금 인증한 Google 계정에 연결해요. 앞으로 같은 계정으로 로그인해 주세요'
                : '처음이라면 새 보관함을 만들어 주세요. 이미 기록이 있다면 기존 보관함을 먼저 연결해 주세요'}
            </p>
            <button
              className="solid"
              disabled={busy}
              onClick={() => run(async () => done(await openAfterGoogle(), true))}
            >
              {account.hasLocalKey ? '이 기기의 보관함 연결' : '새 보관함 만들기'}
              <ArrowRight />
            </button>
            <button className="pill" disabled={busy} onClick={() => toggle(true)}>
              <KeyRound />
              {account.hasLocalKey ? '다른 보관함 연결' : '기존 보관함 연결'}
            </button>
          </>
        )}
        {problem && (
          <div className="notice" role="alert">
            {problem}
          </div>
        )}
        <button className="textBtn" type="button" disabled={busy} onClick={() => launch(true)}>
          Google 계정 다시 선택
        </button>
        <Links />
      </section>
    )
  }
  return (
    <section className="recovery stack join">
      <div className="joinHeading">
        <Art id="letter" size={65} />
        <div>
          <h2>{account.hasLocalKey ? '다시 만난 나의 2026' : '나만의 한 해를 간직해요'}</h2>
          <p>Google 계정으로 가입하고 로그인해요</p>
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
          로그인과 동기화를 위해 Google 계정 식별값의 해시, 인증 정보, 저장 시각과 암호화한 기록을 탈퇴
          시까지 보관해요. 두 항목은 필수이며 동의하지 않으면 회원 기능을 쓸 수 없어요
        </small>
      </div>
      <Google
        enabled={account.googleEnabled}
        disabled={busy || !consent}
        onClick={() => launch(consent)}
      />
      {!account.googleEnabled && (
        <p role="status">현재 Google 로그인에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요</p>
      )}
      {problem && (
        <div className="notice" role="alert">
          {problem}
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
        복구 코드는 Google 인증 후 내 기록과 편지를 여는 열쇠예요. 비밀번호 관리 앱 등 안전한 곳에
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
        로그아웃하거나 기기를 바꾸면 Google 인증 후에 코드가 필요해요. 열쇠를 모두 잃어버리면 운영자도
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
export function Settings({ flush, onExport }: { flush: () => Promise<void>; onExport: () => void }) {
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
          <p>Google 계정으로 로그인했어요</p>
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

      <p>
        <ShieldCheck size={16} /> 새 기기에서는 Google 인증 후 복구 코드가 필요해요. 기록을 수정하면
        자동으로 암호화해 서버에 저장해요
      </p>
      <Links />
      <div className="spread">
        <button
          className="textBtn"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (
                confirm(
                  '이 기기의 열쇠를 지울까요? 다음 Google 로그인 후 보관함을 열려면 복구 코드가 필요해요',
                )
              ) {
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
