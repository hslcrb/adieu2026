'use client'
import { useEffect, useState } from 'react'
import { Archive, LogOut } from 'lucide-react'
import { deleteAccount, signOut } from '../lib/account'
import { Button } from './ui/Button'
import { Notice } from './ui/Notice'
import { motion, useReducedMotion } from 'framer-motion'
import type { Panel } from '../lib/routes'
import { usePageQuery } from '../lib/use-page-query'
import { Keepsake } from './Keepsake'
import { GoogleLogin } from './member/AccountElements'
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
  rolling: ['친구들과 쓰는 롤링페이퍼', 'house'],
  review: ['2026년 돌아보기', 'book'],
  inbox: ['편지와 산타 썰매', 'mail'],
  postcards: ['2026 사진 엽서 달력', 'book'],
  home: ['나의 미니홈피', 'house'],
  diary: ['한 해를 담은 연말결산', 'book'],
  key: ['내 계정', 'house'],
  export: ['내 기록 내보내기', 'book'],
} as const

export function Welcome({
  panel,
  message,
  onLogin,
  busy,
}: {
  panel: Panel
  message: string
  onLogin: () => void
  busy: boolean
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
        <Keepsake kind={keepsake} interactive={!reduce} />
      </motion.div>
      <h2>{title}</h2>
      <Notice>{message}</Notice>
      <GoogleLogin onClick={onLogin} busy={busy} />
      <p>만 14세부터 이용할 수 있어요. 처음 로그인하면 계정이 만들어져요.</p>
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
          <Button variant="pill" onClick={() => document.dispatchEvent(new Event('mesh:open'))}>
            통합 편지함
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
            기록과 받은 편지, 통합 편지함에 저장한 글과 사본, 공유 링크를 지우면 복구할 수 없어요.
            다른 사람에게 보낸 편지는 상대방에게 남아요. 탈퇴하려면 ‘탈퇴’를 입력하세요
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
