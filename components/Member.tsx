'use client'
import { useState } from 'react'
import { Archive, LogOut, ShieldCheck } from 'lucide-react'
import { deleteAccount, signOut } from '../lib/account'
import { Button } from './ui/Button'
import { Notice } from './ui/Notice'
import { AccountHeading, GoogleLogin } from './member/AccountElements'
import { SiteLinks } from './ui/SiteLinks'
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

export function Welcome({
  message,
  onLogin,
  busy,
}: {
  message: string
  onLogin: () => void
  busy: boolean
}) {
  return (
    <section className="recovery welcome stack">
      <AccountHeading icon="letter" title="올해의 나를 만나러">
        Google 계정 하나로 어디서든 이어 써요
      </AccountHeading>
      <Notice>{message}</Notice>
      <GoogleLogin onClick={onLogin} busy={busy} />
      <p>
        처음 로그인하면 계정이 만들어져요
        <br />만 14세 이상부터 이용할 수 있어요
      </p>
      <SiteLinks variant="account" />
    </section>
  )
}
export function Settings({ flush, onExport }: { flush: () => Promise<void>; onExport: () => void }) {
  const { busy, run, message } = useAction()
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
      <p>
        <ShieldCheck size={16} /> 기록은 암호화해 서버에 저장해요. 다른 기기에서도 같은 Google 계정으로
        로그인하면 이어서 쓸 수 있어요
      </p>
      <SiteLinks variant="account" />
      <div className="spread">
        <Button
          variant="textBtn"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await flush()
              await signOut()
              location.replace('/')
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
