'use client'
import { useState, useRef } from 'react'
import { KeyRound, Archive, LogOut, ShieldCheck, ArrowRight } from 'lucide-react'
import { type AccountState, openAfterGoogle, signOut, deleteAccount, startGoogle } from '../lib/account'
import { exportRecovery } from '../lib/vault'
import Art from './Art'
import type { Panel } from './Hero'
import { Button } from './ui/Button'
import { CopyButton } from './ui/CopyButton'
import { Notice } from './ui/Sheet'
import { SiteLinks } from './ui/SiteLinks'
import { ConsentFields, AccountHeading, GoogleLogin } from './member/AccountElements'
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

type GateProps = {
  account: AccountState
  panel: Panel
  done: (state: AccountState, newKey: boolean) => Promise<void>
}

function VaultChoice({
  account,
  busy,
  open,
}: {
  account: AccountState
  busy: boolean
  open: (code?: string) => void
}) {
  const [restore, toggle] = useState(false)
  const [code, fill] = useState('')
  const needsCode = restore || account.needsKey
  const title = needsCode
    ? '이제 기록을 열어 볼까요?'
    : account.hasLocalKey
      ? '쓰던 기록을 이어 갈까요?'
      : '어떤 보관함을 열까요?'
  return (
    <>
      <AccountHeading icon="planet" title={title}>
        <ShieldCheck size={15} /> Google 인증을 마쳤어요
      </AccountHeading>
      {needsCode ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            open(code)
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
          <Button type="submit" variant="solid" busy={busy} disabled={!code.trim()}>
            <KeyRound />
            보관함 열기
          </Button>
          {!account.needsKey && (
            <Button
              variant="textBtn"
              disabled={busy}
              onClick={() => {
                fill('')
                toggle(false)
              }}
            >
              다른 보관함 선택
            </Button>
          )}
        </form>
      ) : (
        <>
          <p>
            {account.hasLocalKey
              ? '이 기기에 있는 보관함을 지금 인증한 Google 계정에 연결해요. 앞으로 같은 계정으로 로그인해 주세요'
              : '처음이라면 새 보관함을 만들어 주세요. 이미 기록이 있다면 기존 보관함을 먼저 연결해 주세요'}
          </p>
          <Button variant="solid" busy={busy} onClick={() => open()}>
            {account.hasLocalKey ? '이 기기의 보관함 연결' : '새 보관함 만들기'}
            <ArrowRight />
          </Button>
          <Button variant="pill" disabled={busy} onClick={() => toggle(true)}>
            <KeyRound />
            {account.hasLocalKey ? '다른 보관함 연결' : '기존 보관함 연결'}
          </Button>
        </>
      )}
    </>
  )
}

export function Gate({ account, panel, done }: GateProps) {
  const [terms, acceptTerms] = useState(false)
  const [privacy, acceptPrivacy] = useState(false)
  const consent = terms && privacy
  const { busy, message, run } = useAction()
  const launch = () =>
    run(async () => {
      sessionStorage.setItem(returnPanel, panel)
      await startGoogle(account.pending || consent)
    })
  return (
    <section className="recovery stack join">
      {account.pending ? (
        <VaultChoice
          account={account}
          busy={busy}
          open={(code) => void run(async () => done(await openAfterGoogle(code), code === undefined))}
        />
      ) : (
        <>
          <AccountHeading
            icon="letter"
            title={account.hasLocalKey ? '다시 만난 나의 2026' : '나만의 한 해를 간직해요'}
          >
            Google 계정으로 가입하고 로그인해요
          </AccountHeading>
          <ConsentFields
            terms={terms}
            privacy={privacy}
            onTerms={acceptTerms}
            onPrivacy={acceptPrivacy}
          />
        </>
      )}
      <Notice>{message || account.error}</Notice>
      {account.pending ? (
        <Button variant="textBtn" disabled={busy} onClick={launch}>
          Google 계정 다시 선택
        </Button>
      ) : (
        <>
          <GoogleLogin enabled={account.googleEnabled} disabled={busy || !consent} onClick={launch} />
          {!account.googleEnabled && (
            <p role="status">현재 Google 로그인에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요</p>
          )}
        </>
      )}
      <SiteLinks variant="account" />
    </section>
  )
}

function Code({ code }: { code: string }) {
  const field = useRef<HTMLInputElement>(null)
  return (
    <div className="stack">
      <div className="notice">
        복구 코드는 Google 인증 후 내 기록과 편지를 여는 열쇠예요. 비밀번호 관리 앱 등 안전한 곳에
        보관하고, 친구에게는 공유 링크만 보내세요
      </div>
      <input
        ref={field}
        value={code}
        aria-label="내 복구 코드"
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <CopyButton value={code} onFallback={() => field.current?.select()}>
        코드 복사
      </CopyButton>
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
      <Button variant="solid" onClick={done}>
        안전하게 보관했어요
        <ArrowRight />
      </Button>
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
      <AccountHeading icon="bear" title="내 계정">
        Google 계정으로 로그인했어요
      </AccountHeading>
      <Button variant="solid" onClick={onExport}>
        <Archive />내 기록 내보내기
      </Button>
      <Button
        variant="pill"
        disabled={busy}
        onClick={() => run(async () => show(code ? '' : await exportRecovery()))}
      >
        <KeyRound />
        {code ? '코드 숨기기' : '내 복구 코드 확인'}
      </Button>
      {code && <Code code={code} />}

      <p>
        <ShieldCheck size={16} /> 새 기기에서는 Google 인증 후 복구 코드가 필요해요. 기록을 수정하면
        자동으로 암호화해 서버에 저장해요
      </p>
      <SiteLinks variant="account" />
      <div className="spread">
        <Button
          variant="textBtn"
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
        </Button>
        <Button className="textBtn danger" disabled={busy} onClick={() => ask(!remove)}>
          {remove ? '취소' : '회원 탈퇴'}
        </Button>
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
          <Button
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
          </Button>
        </div>
      )}
      <Notice>{message}</Notice>
    </section>
  )
}
