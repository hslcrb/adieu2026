'use client'
import { useEffect, useState } from 'react'
import { Archive, LogOut } from 'lucide-react'
import {
  deleteAccount,
  signOut,
  type AccountState,
  type OAuthProvider,
  type ProviderAvailability,
} from '../lib/account'
import { Button } from './ui/Button'
import { Notice } from './ui/Notice'
import { motion, useReducedMotion } from 'framer-motion'
import type { Panel } from '../lib/routes'
import { usePageQuery } from '../lib/use-page-query'
import { Keepsake } from './Keepsake'
import { LoginPanel } from './member/AccountElements'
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

const invitations = {
  review: ['다시 만난 나의 2026', 'book'],
  inbox: ['나의 편지함', 'mail'],
  home: ['나의 미니홈피', 'house'],
  diary: ['한 해를 담은 연말결산', 'book'],
  key: ['내 계정', 'house'],
  export: ['나의 2026 간직하기', 'book'],
} as const

export function Welcome({
  panel,
  message,
  onLogin,
  onEmailSignedIn,
  busy,
  activeProvider,
  providers,
}: {
  panel: Panel
  message: string
  onLogin: (provider: OAuthProvider) => void
  onEmailSignedIn: (state: AccountState) => void
  busy: boolean
  activeProvider?: OAuthProvider | null
  providers?: ProviderAvailability
}) {
  const [params] = usePageQuery()
  const [label, keepsake] = invitations[panel]
  const view = params.get('view')
  const title =
    panel === 'inbox' && view === 'self'
      ? '미래의 나에게'
      : panel === 'inbox' && view === 'write'
        ? '친구에게 쓰는 편지'
        : panel === 'inbox' && view === 'scheduled'
          ? '곧 도착할 편지'
          : label
  const reduce = useReducedMotion()
  return (
    <section className="welcome">
      <motion.div
        className="keepsake"
        initial={reduce ? false : { y: -14, rotate: -5 }}
        animate={{ y: 0, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 210, damping: 17 }}
      >
        <Keepsake kind={keepsake} interactive />
      </motion.div>
      <h2>{title}</h2>
      <LoginPanel
        onOAuth={onLogin}
        onEmailSignedIn={onEmailSignedIn}
        busy={busy}
        activeProvider={activeProvider}
        message={message}
        providers={providers}
      />
      <p>만 14세 이상이면 첫 로그인으로 가입돼요</p>
      <SiteLinks variant="account" />
    </section>
  )
}
export function Settings({
  flush,
  onExport,
  security,
  unsaved,
}: {
  security: React.ReactNode
  flush: () => Promise<void>
  onExport: () => void
  unsaved: boolean
}) {
  const { busy, run, message } = useAction()
  const [params, setQuery] = usePageQuery()
  const remove = params.get('view') === 'delete'
  const [confirmText, fill] = useState('')
  useEffect(() => {
    if (!remove) fill('')
  }, [remove])
  return (
    <section className="recovery stack">
      {!remove && (
        <>
          <Button variant="solid" onClick={onExport}>
            <Archive />내 기록 내보내기
          </Button>
          {security}
          <SiteLinks variant="account" />
        </>
      )}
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
        <Button
          className="textBtn danger"
          disabled={busy}
          onClick={() => setQuery({ view: remove ? null : 'delete' })}
        >
          {remove ? '취소' : '회원 탈퇴'}
        </Button>
      </div>
      {remove && (
        <div className="stack">
          <h2>회원 탈퇴</h2>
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
