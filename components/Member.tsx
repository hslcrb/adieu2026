'use client'
import { useEffect, useState } from 'react'
import { Archive, LogOut } from 'lucide-react'
import { deleteAccount, signOut } from '../lib/account'
import { Button } from './ui/Button'
import { Notice } from './ui/Notice'
import { motion, useReducedMotion } from 'framer-motion'
import { validDay } from '../lib/calendar'
import type { Panel } from '../lib/routes'
import { usePageQuery } from '../lib/use-page-query'
import Art from './Art'
import { photoStyle } from './Hero'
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
  review: ['다시 만난 나의 2026', 'star', 1, 4],
  calendar: ['기억하고 싶은 날들', 'cake', 8, 9],
  inbox: ['내게 온 편지', 'letter', 14, 1],
  home: ['친구를 초대할 내 공간', 'cat', 6, 2],
  diary: ['한 해를 담은 다이어리', 'clover', 13, 8],
  key: ['내 계정', 'bear', 11, 7],
  export: ['나의 2026 간직하기', 'ribbon', 12, 10],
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
  const [label, sticker, left, right] = invitations[panel]
  const day = params.get('date') || ''
  const view = params.get('view')
  const title =
    panel === 'calendar' && validDay(day)
      ? Number(day.slice(5, 7)) + '월 ' + Number(day.slice(8)) + '일의 기록'
      : panel === 'inbox' && view === 'self'
        ? '미래의 나에게'
        : panel === 'inbox' && view === 'write'
          ? '친구에게 쓰는 편지'
          : panel === 'inbox' && view === 'scheduled'
            ? '곧 도착할 편지'
            : label
  const reduce = useReducedMotion()
  return (
    <section className="welcome">
      <div className="postcards" aria-hidden="true">
        {[left, right].map((photo, index) => (
          <motion.div
            className="postcard"
            key={photo}
            initial={reduce ? false : { y: 6, rotate: 0, x: 0 }}
            animate={{ y: 0, rotate: index ? 11 : -13, x: index ? '32%' : '-32%' }}
            transition={{ type: 'spring', stiffness: 240, damping: 17, delay: index * 0.06 }}
          >
            <div className="film" style={photoStyle(photo)} />
          </motion.div>
        ))}
        <motion.div
          className="postmark"
          initial={reduce ? false : { scale: 0.5 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 370, damping: 15, delay: 0.12 }}
        >
          <Art id={sticker} size={66} decorative />
        </motion.div>
      </div>
      <h2>{title}</h2>
      <Notice>{message}</Notice>
      <GoogleLogin onClick={onLogin} busy={busy} />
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
