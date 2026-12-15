'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowLeft, KeyRound, LockKeyhole, X } from 'lucide-react'
import Hero, { type Panel } from './Hero'
import Countdown from './Countdown'
import Footer from './Footer'
import Review from './Review'
import Diary from './Diary'
import { Visitor, Inbox } from './Letters'
import { type Diary as Data, fresh } from '../lib/diary'
import {
  readVault,
  writeVault,
  exportRecovery,
  importRecovery,
  resolveConflict,
  VaultConflictError,
} from '../lib/vault'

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

function Recovery({
  flush,
  retry,
  failed,
}: {
  flush: () => Promise<void>
  retry: () => void
  failed: boolean
}) {
  const [code, setCode] = useState('')
  const [input, fill] = useState('')
  const [message, note] = useState('')
  const [busy, lock] = useState(false)
  const run = async (fn: () => Promise<void>) => {
    note('')
    lock(true)
    try {
      await fn()
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
    }
  }
  return (
    <section className="stack recovery">
      <KeyRound size={32} />
      <h2>기기를 바꿔도 만날 수 있게</h2>
      <p>
        이 기기에서 만든 열쇠로 기록과 편지를 열어요. 브라우저 데이터를 지우거나 기기를 바꾸기 전에 복구
        코드를 비밀번호 관리 앱 등 안전한 곳에 보관해 주세요
      </p>
      <div className="notice">
        코드를 아는 사람은 내 보관함 전체를 열 수 있어요. 친구에게는 공유 링크만 보내 주세요. 열쇠와
        코드를 모두 잃으면 복구할 수 없어요
      </div>
      {code ? (
        <>
          <input aria-label="내 복구 코드" readOnly value={code} onFocus={(e) => e.target.select()} />
          <button className="pill" onClick={() => setCode('')}>
            코드 숨기기
          </button>
        </>
      ) : (
        <button
          disabled={busy || failed}
          className="solid"
          onClick={() =>
            run(async () => {
              await flush()
              setCode(await exportRecovery())
            })
          }
        >
          내 복구 코드 확인
        </button>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (
            confirm(
              '현재 보관함을 떠나 입력한 보관함으로 전환할까요? 현재 기록으로 돌아오려면 기존 코드가 필요해요',
            )
          )
            void run(async () => {
              await importRecovery(input)
              location.reload()
            })
        }}
      >
        <label>
          다른 기기에서 이어 쓰기
          <input
            required
            type="password"
            autoComplete="off"
            placeholder="AD26-로 시작하는 복구 코드"
            value={input}
            onChange={(e) => fill(e.target.value)}
          />
        </label>
        <button disabled={busy || !input.trim()} className="pill">
          코드로 열기
        </button>
      </form>
      {message && <div role="alert">{message}</div>}
      <button className="textBtn" disabled={busy} onClick={retry}>
        저장 상태 다시 확인
      </button>
      <details>
        <summary>어떻게 보호하나요?</summary>
        <p>
          회고, 일정, 사진, 편지 본문을 기기에서 암호화해요. 서버에는 암호문과 식별자, 시각, 크기 등의
          정보가 남아요. 공유 주소의 # 뒤에는 해당 페이지의 열쇠만 들어가요. 링크를 닫아도 이미 복사된
          내용은 회수할 수 없어요.
        </p>
        <p>
          기기 잠금을 사용하고 공용 기기는 피하세요. 감염된 기기나 변조된 웹앱이 화면과 키를 읽는 위험은
          암호화로 막을 수 없어요.
        </p>
      </details>
    </section>
  )
}

export default function Adieu() {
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
    blocked = useRef(false)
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
  useEffect(() => {
    if (/^\/(home|result)\//.test(location.pathname)) {
      visit(true)
      return
    }
    void initialize()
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
      document.removeEventListener('visibilitychange', hide)
      clearTimeout(timer.current)
    }
  }, [initialize, save])
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    if (panel) {
      if (!el.open) el.showModal()
      scroll.current?.scrollTo(0, 0)
    } else el.close()
  }, [panel])
  const open = (p: Panel) => {
    if (dirty.current && !blocked.current) void save().catch(() => {})
    set(p)
  }
  const close = () => {
    set(null)
    if (dirty.current && !blocked.current) void save().catch(() => {})
  }
  if (visiting) return <Visitor />
  const ready = !blocked.current && status !== 'loading'
  const editor = { diary: data, change }
  return (
    <main id="top">
      <Hero open={open} hasDraft={data.answers.some((v) => v.trim())} overlay={!!panel} />
      <div id="countdown">
        <Countdown onOpen={() => open('calendar')} />
      </div>
      <Footer onOpen={() => open('key')} />
      <dialog
        ref={dialog}
        aria-label={panel ? labels[panel] : undefined}
        data-panel={panel}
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
              {panel === 'diary' && (
                <button aria-label="회고로 돌아가기" onClick={() => open('review')}>
                  <ArrowLeft size={19} />
                </button>
              )}
              <b>{labels[panel]}</b>
              <button className="saveState" title="복구 코드와 개인정보" onClick={() => open('key')}>
                <LockKeyhole size={13} />
                {statusText[status]}
              </button>
              <button className="close" aria-label="닫기" onClick={close}>
                <X size={20} />
              </button>
            </div>
            <div ref={scroll} className="body">
              {message && (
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
              {status === 'loading' ? (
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
              ) : panel === 'key' || !ready ? (
                <Recovery
                  failed={!ready}
                  flush={flush}
                  retry={() => {
                    if (!ready) void initialize()
                    else void save(true).catch(() => {})
                  }}
                />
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
    </main>
  )
}
