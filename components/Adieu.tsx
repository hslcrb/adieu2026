'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Notice } from './ui/Notice'
import { PageFrame } from './PageFrame'
import { pageOf, pages } from '../lib/routes'
import { Button } from './ui/Button'
import Hero, { type Panel } from './Hero'
import Countdown from './Countdown'
import Footer from './Footer'
import Review from './Review'
import Diary from './Diary'
import { Visitor, Inbox } from './Letters'
import { type Diary as Data, fresh } from '../lib/diary'
import { readVault, writeVault, clearLocalVault, resolveConflict, VaultConflictError } from '../lib/vault'

import { startGoogle, getAccount, type AccountState } from '../lib/account'
import { Settings, Welcome } from './Member'

const Export = dynamic(() => import('./Export'), {
  loading: () => <p className="empty">기록을 모으고 있어요</p>,
})
const Calendar = dynamic(() => import('./Calendar'), {
  loading: () => <p className="empty">캘린더를 펼치고 있어요</p>,
})

type Status = 'loading' | 'ready' | 'busy' | 'saved' | 'offline' | 'conflict' | 'error'
const statusText = {
  loading: '여는 중',
  ready: '자동 저장 켜짐',
  busy: '저장 중',
  saved: '암호화 저장됨',
  offline: '저장 대기 중',
  conflict: '동기화 확인',
  error: '저장 확인',
}

export default function Adieu({ initial = null }: { initial?: Panel | null }) {
  const [account, setAccount] = useState<AccountState | null>(null)
  const [failure, fail] = useState('')
  const [starting, begin] = useState(false)
  const startingNow = useRef(false)
  const signedIn = account?.signedIn ?? false
  const [visiting, visit] = useState(false)
  const [panel, set] = useState<Panel | null>(initial)
  const [data, render] = useState(fresh)
  const [status, update] = useState<Status>('loading')
  const [message, note] = useState('')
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
        note(result.offline ? '인터넷이 연결되면 다시 저장해요. 그때까지 이 페이지를 열어 두세요' : '')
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
    timer.current = setTimeout(() => void save().catch(() => {}), 350)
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

  const inspect = useCallback(async () => {
    fail('')
    const google = new URLSearchParams(location.search).has('adieu_google')
    try {
      const state = await getAccount()
      if (google) {
        const path = state.error ? '/account' : state.destination || '/review'
        history.replaceState(null, '', path)
      }
      visit(/^\/(home|result)\//.test(location.pathname))
      set(pageOf(location.pathname))
      setAccount(state)
      if (state.signedIn) await initialize()
    } catch (error) {
      fail((error as Error).message)
      if (google) {
        history.replaceState(null, '', '/account')
        set('key')
      }
      visit(/^\/(home|result)\//.test(location.pathname))
    }
  }, [initialize])
  useEffect(() => {
    const navigated = () => {
      const dest = pageOf(location.pathname)
      set(dest)
      visit(/^\/(home|result)\//.test(location.pathname))
      if (dirty.current && !blocked.current) void save().catch(() => {})
    }
    const recheck = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('popstate', navigated)
    window.addEventListener('pageshow', recheck)
    return () => {
      window.removeEventListener('popstate', navigated)
      window.removeEventListener('pageshow', recheck)
    }
  }, [save])
  useEffect(() => {
    if (panel) document.title = pages[panel].title + ' · 아듀 2026'
    else document.title = 'Adieu 2026 · 아듀 2026'
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('.pageTitle h1')?.focus({ preventScroll: true })
  }, [panel])
  useEffect(() => {
    void inspect()
    const expired = () => {
      blocked.current = true
      setAccount(null)
      void clearLocalVault()
      render(fresh)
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

  const login = async (target: string) => {
    if (startingNow.current) return
    startingNow.current = true
    begin(true)
    fail('')
    try {
      await startGoogle(target)
    } catch (e) {
      begin(false)
      startingNow.current = false
      fail((e as Error).message)
    }
  }
  const open = (p: Panel) => {
    if (!signedIn && !panel) {
      void login(visiting ? location.pathname + location.hash : pages[p === 'key' ? 'review' : p].path)
      return
    }
    if (dirty.current && !blocked.current) void save().catch(() => {})
    if (pageOf(location.pathname) !== p) history.pushState(null, '', pages[p].path)
    set(p)
  }
  const editor = { diary: data, change }
  const banner =
    failure || starting ? (
      <div className="routeBanner" role="status">
        {failure || 'Google 로그인으로 이동하고 있어요'}
      </div>
    ) : null
  if (visiting)
    return (
      <>
        {banner}
        <Visitor canSend={signedIn} onJoin={() => open('key')} />
      </>
    )
  if (!panel)
    return (
      <main id="top">
        {banner}
        <Hero
          signedIn={signedIn}
          open={open}
          hasDraft={data.answers.some((v) => v.trim())}
          overlay={starting}
        />
        <div id="countdown">
          <Countdown onOpen={() => open('calendar')} />
        </div>
        <Footer onOpen={() => open('key')} />
      </main>
    )
  const ready = !blocked.current && status !== 'loading'
  return (
    <PageFrame
      panel={panel}
      open={open}
      status={signedIn ? statusText[status] : undefined}
      waiting={status === 'loading' || status === 'busy'}
      alert={['offline', 'conflict', 'error'].includes(status)}
    >
      {signedIn && message && (
        <Notice>
          {message}{' '}
          <Button
            onClick={() => {
              if (blocked.current) void initialize()
              else void save(true).catch(() => {})
            }}
          >
            다시 시도
          </Button>
        </Notice>
      )}
      {!account && !failure ? (
        <p className="empty">계정을 확인하고 있어요</p>
      ) : !signedIn ? (
        <Welcome
          message={failure || account?.error || ''}
          busy={starting}
          onLogin={() => void login(pages[panel].path)}
        />
      ) : status === 'loading' ? (
        <p className="empty">기록을 열고 있어요</p>
      ) : status === 'conflict' ? (
        <section className="stack recovery">
          <h2>두 곳에서 고친 기록이 있어요</h2>
          <p>한쪽을 선택하면 다른 쪽의 변경 내용은 사라져요</p>
          <Button variant="pill" onClick={() => initialize('local')}>
            지금 쓴 기록으로 저장
          </Button>
          <Button variant="pill" onClick={() => initialize('remote')}>
            서버 기록 가져오기
          </Button>
        </section>
      ) : !ready ? (
        <p className="empty">서버 연결을 확인해 주세요</p>
      ) : panel === 'key' ? (
        <Settings flush={flush} onExport={() => open('export')} />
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
    </PageFrame>
  )
}
