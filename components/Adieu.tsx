'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowLeft, LockKeyhole, X } from 'lucide-react'
import Hero, { type Panel } from './Hero'
import Countdown from './Countdown'
import Footer from './Footer'
import Review from './Review'
import Diary from './Diary'
import { Visitor, Inbox } from './Letters'
import { type Diary as Data, fresh } from '../lib/diary'
import { readVault, writeVault, exportRecovery, resolveConflict, VaultConflictError } from '../lib/vault'

import { getAccount, type AccountState } from '../lib/account'
import { Gate, SaveKey, Settings, returnPanel } from './Member'
import { ThemeButton } from './Atmosphere'
const Export = dynamic(() => import('./Export'), {
  loading: () => <p className="empty">기록을 모으고 있어요</p>,
})
const Calendar = dynamic(() => import('./Calendar'), {
  loading: () => <p className="empty">캘린더를 펼치고 있어요</p>,
})
const labels = {
  calendar: '캘린더',
  home: '나의 미니홈피',
  review: '2026 돌아보기',
  diary: '나의 다이어리',
  inbox: '편지함',
  key: '보관함과 개인정보',
  export: '내 기록 내보내기',
}
type Status = 'loading' | 'ready' | 'busy' | 'saved' | 'offline' | 'conflict' | 'error'
const statusText = {
  loading: '여는 중',
  ready: '나만의 보관함',
  busy: '저장 중',
  saved: '암호화 저장됨',
  offline: '이 기기에만 저장',
  conflict: '동기화 확인',
  error: '저장 확인',
}

export default function Adieu() {
  const [account, setAccount] = useState<AccountState | null>(null)
  const [failure, fail] = useState('')
  const [code, show] = useState('')
  const signedIn = account?.signedIn ?? false
  const [visiting, visit] = useState(false)
  const [panel, set] = useState<Panel | null>(null)
  const [data, render] = useState(fresh)
  const [status, update] = useState<Status>('loading')
  const [message, note] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const draft = useRef(fresh),
    version = useRef(0),
    dirty = useRef(false),
    blocked = useRef(true)
  const pending = useRef(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const synced = useRef(false)
  const save = useCallback((required = false) => {
    clearTimeout(timer.current)
    const task = pending.current.then(async () => {
      if (blocked.current) throw new Error('보관함 상태를 먼저 확인해 주세요')
      if (!dirty.current && (!required || synced.current)) return
      const value = draft.current
      update('busy')
      const result = await writeVault(value, version.current)
      version.current = result.version
      synced.current = !result.offline
      if (value === draft.current) {
        dirty.current = result.offline
        update(result.offline ? 'offline' : 'saved')
        note('')
      }
      if (required && result.offline) throw new Error('서버에 연결한 뒤 다시 시도해 주세요')
    })
    pending.current = task.catch((e) => {
      if (e instanceof VaultConflictError) {
        blocked.current = true
        update('conflict')
      } else if (!blocked.current) {
        note(e.message)
        update('error')
      }
    })
    return task
  }, [])
  const flush = () => save(true)
  const change = (patch: Partial<Data>) => {
    if (blocked.current) return
    const next = { ...draft.current, ...patch }
    render(next)
    draft.current = next
    dirty.current = true
    update('busy')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save().catch(() => {}), 650)
  }
  const initialize = useCallback(async (choice?: 'local' | 'remote') => {
    blocked.current = true
    update('loading')
    note('')
    try {
      await pending.current
      const state = choice ? await resolveConflict<Data>(choice) : await readVault<Data>()
      draft.current = state.data ?? fresh
      render(draft.current)
      version.current = state.version
      dirty.current = state.pending
      synced.current = !!state.data && !state.offline
      blocked.current = state.conflict
      update(state.conflict ? 'conflict' : state.offline ? 'offline' : state.data ? 'saved' : 'ready')
    } catch (e) {
      update('error')
      note((e as Error).message)
    }
  }, [])
  const connected = useCallback(
    async (state: AccountState, backup: boolean) => {
      setAccount(state)
      if (state.signedIn) {
        if (backup) show(await exportRecovery())
        await initialize()
      }
    },
    [initialize],
  )
  const inspect = useCallback(async () => {
    fail('')
    const google = new URLSearchParams(location.search).has('adieu_google')
    try {
      const state = await getAccount()
      const visitor = /^\/(home|result)\//.test(location.pathname)
      visit(visitor)
      if (google || state.needsKey || state.error) {
        const destination = sessionStorage.getItem(returnPanel)
        sessionStorage.removeItem(returnPanel)
        set(destination && Object.hasOwn(labels, destination) ? (destination as Panel) : 'key')
      }
      await connected(state, google && state.signedIn && !state.error)
    } catch (error) {
      fail((error as Error).message)
      visit(/^\/(home|result)\//.test(location.pathname))
    }
  }, [connected])
  useEffect(() => {
    void inspect()
    const expired = () => {
      blocked.current = true
      setAccount(null)
      show('')
      void inspect()
    }
    window.addEventListener('adieu:session-ended', expired)
    const protect = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', protect)
    const online = () => {
      if (!blocked.current && dirty.current) void save().catch(() => {})
    }
    const hide = () => {
      if (document.hidden) online()
    }
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('adieu:session-ended', expired)
      window.removeEventListener('beforeunload', protect)
      document.removeEventListener('visibilitychange', hide)
      clearTimeout(timer.current)
    }
  }, [inspect, save])
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (panel) {
      if (!el.open) el.showModal()
      scroll.current?.scrollTo(0, 0)
    } else el.close()
  }, [panel, code, signedIn])
  const open = (p: Panel) => {
    if (dirty.current && !blocked.current) void save().catch(() => {})
    set(p)
  }
  const close = () => {
    if (code) return
    set(null)
    if (dirty.current && !blocked.current) void save().catch(() => {})
  }

  const ready = !blocked.current && status !== 'loading'
  const editor = { diary: data, change }
  return (
    <>
      {visiting ? (
        <Visitor canSend={signedIn && !code} onJoin={() => open('key')} />
      ) : (
        <main id="top">
          <Hero
            signedIn={signedIn}
            open={open}
            hasDraft={data.answers.some((v) => v.trim())}
            overlay={!!panel}
          />
          <div id="countdown">
            <Countdown onOpen={() => open('calendar')} />
          </div>
          <Footer onOpen={() => open('key')} />
        </main>
      )}
      <dialog
        ref={dialog}
        aria-label={
          code ? '복구 코드 저장' : !signedIn ? '로그인 · 회원가입' : panel ? labels[panel] : undefined
        }
        data-panel={signedIn && !code ? panel : 'key'}
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
        onClick={(e) => {
          if (e.target === dialog.current) close()
        }}
      >
        {panel && (
          <div className="sheet">
            <div className="bar">
              {signedIn && !code && (panel === 'diary' || panel === 'export') && (
                <button
                  aria-label="돌아가기"
                  onClick={() => open(panel === 'export' ? 'key' : 'review')}
                >
                  <ArrowLeft size={19} />
                </button>
              )}
              <b>{code ? '복구 코드 저장' : signedIn ? labels[panel] : '로그인 · 회원가입'}</b>
              <ThemeButton />
              {signedIn && !code && (
                <button className="saveState" title="복구 코드와 개인정보" onClick={() => open('key')}>
                  <LockKeyhole size={13} />
                  {statusText[status]}
                </button>
              )}
              {!code && (
                <button className="close" aria-label="닫기" onClick={close}>
                  <X size={20} />
                </button>
              )}
            </div>
            <div ref={scroll} className="body">
              {signedIn && message && (
                <div role="alert" className="notice">
                  {message}{' '}
                  <button
                    onClick={() => {
                      if (blocked.current) void initialize()
                      else void save(true).catch(() => {})
                    }}
                  >
                    다시 시도
                  </button>
                </div>
              )}
              {code ? (
                <SaveKey
                  code={code}
                  done={() => {
                    show('')
                    if (visiting) set(null)
                  }}
                />
              ) : !account ? (
                failure ? (
                  <section className="recovery stack">
                    <p role="alert">계정 서버에 연결하지 못했어요</p>
                    <button className="pill" onClick={() => void inspect()}>
                      다시 시도
                    </button>
                  </section>
                ) : (
                  <p className="empty">계정을 확인하고 있어요</p>
                )
              ) : !signedIn ? (
                <Gate
                  account={account}
                  panel={panel}
                  done={async (state, newKey) => {
                    await connected(state, newKey)
                    if (visiting && !newKey) set(null)
                  }}
                />
              ) : status === 'loading' ? (
                <p className="empty">보관함을 열고 있어요</p>
              ) : status === 'conflict' ? (
                <section className="stack recovery">
                  <h2>두 곳에서 고친 기록이 있어요</h2>
                  <p>한쪽을 선택하면 다른 쪽의 변경 내용은 사라져요</p>
                  <button className="pill" onClick={() => initialize('local')}>
                    이 기기 기록으로 저장
                  </button>
                  <button className="pill" onClick={() => initialize('remote')}>
                    서버 기록 가져오기
                  </button>
                </section>
              ) : !ready ? (
                <p className="empty">보관함 상태를 확인해 주세요</p>
              ) : panel === 'key' ? (
                <Settings account={account} flush={flush} onExport={() => open('export')} />
              ) : panel === 'export' ? (
                <Export diary={data} />
              ) : panel === 'review' ? (
                <Review {...editor} finish={() => open('diary')} />
              ) : panel === 'calendar' ? (
                <Calendar entries={data.entries} onChange={(entries) => change({ entries })} />
              ) : panel === 'inbox' ? (
                <Inbox onHome={() => open('home')} flush={flush} />
              ) : (
                <Diary key={panel} {...editor} open={open} home={panel === 'home'} flush={flush} />
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
