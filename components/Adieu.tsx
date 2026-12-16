'use client'
import { MemoryKey } from './MemoryKey'
import { keySession, memoryCall, forgetMemory } from '../lib/memory-session'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Notice } from './ui/Notice'
import { PageFrame } from './PageFrame'
import { navigate, usePageQuery } from '../lib/use-page-query'
import { pageOf, pages } from '../lib/routes'
import { Button } from './ui/Button'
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
  clearLocalVault,
  resolveConflict,
  suspendDraft,
  VaultConflictError,
} from '../lib/vault'

import {
  startGoogle,
  pendingDestination,
  getAccount,
  invalidateAccountInspection,
  notifyTabs,
  sessionChanged,
  sessionChannel,
  signOut,
  type AccountState,
} from '../lib/account'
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
  ready: '자동 저장',
  busy: '저장 중',
  saved: '저장됨',
  offline: '저장 대기 중',
  conflict: '동기화 확인',
  error: '저장 확인',
}

export default function Adieu({ initial = null }: { initial?: Panel | null }) {
  const [account, setAccount] = useState<AccountState | null>(null)
  const [failure, fail] = useState('')
  const [starting, begin] = useState(false)
  const startingNow = useRef(false)
  const continueLogin = useRef(false)
  const waitingForFriend = useRef(false)
  const sessionEpoch = useRef(0)
  const loggedOut = useRef(false)
  const [logoutIssue, setLogoutIssue] = useState(false)
  const [lockIssue, setLockIssue] = useState(false)
  const signedIn = account?.signedIn ?? false
  const [unlocked, grant] = useState(false)
  const [params, queryPage] = usePageQuery()
  const protectedAccount = signedIn && account?.mode !== 'legacy'
  const needsKey = protectedAccount && !unlocked
  const offerUnlock = needsKey && account?.mode === 'sealed'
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
    const epoch = sessionEpoch.current
    const task = pending.current.then(async () => {
      if (epoch !== sessionEpoch.current || blocked.current)
        throw new Error('보관함 상태를 먼저 확인해 주세요')
      if (!dirty.current && (!required || synced.current)) return
      const value = draft.current
      update('busy')
      const result = await writeVault(value, version.current)
      if (epoch !== sessionEpoch.current) throw new Error('보관함을 다시 열어 주세요')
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
      if (epoch !== sessionEpoch.current) return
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
    const epoch = sessionEpoch.current
    blocked.current = true
    update('loading')
    note('')
    try {
      await pending.current
      if (epoch !== sessionEpoch.current) return
      const state = choice ? await resolveConflict<Data>(choice) : await readVault<Data>()
      if (epoch !== sessionEpoch.current) return
      draft.current = state.data ?? fresh
      render(draft.current)
      version.current = state.version
      dirty.current = state.pending
      synced.current = !!state.data && !state.offline
      blocked.current = state.conflict
      update(state.conflict ? 'conflict' : state.offline ? 'offline' : state.data ? 'saved' : 'ready')
    } catch (e) {
      if (epoch !== sessionEpoch.current) return
      update('error')
      note((e as Error).message)
    }
  }, [])

  const inspect = useCallback(async () => {
    const epoch = sessionEpoch.current
    fail('')
    const google = new URLSearchParams(location.search).has('adieu_google')
    const target = google ? pendingDestination() : null
    // Shared links and provider returns use the root HTML export. Keep the
    // landing animation out of both, even before the first status response.
    if (!google && /^\/(home|result)\//.test(location.pathname)) visit(true)
    try {
      const state = await getAccount()
      if (epoch !== sessionEpoch.current) return
      if (target) {
        navigate(state.destination || target.destination, true)
        if (state.friendWindow && state.signedIn) window.close()
        continueLogin.current = !!state.continueWithPasskey
      }
      visit(/^\/(home|result)\//.test(location.pathname))
      set(pageOf(location.pathname))
      setAccount(state)
      const ready = state.mode === 'legacy' || (!!keySession() && keySession()?.vault === state.vault)
      grant(ready)
      if (state.signedIn) waitingForFriend.current = false
      if (state.signedIn && ready) await initialize()
    } catch (error) {
      if (epoch !== sessionEpoch.current) return
      fail((error as Error).message)
      if (target) {
        navigate(target.destination, true)
        set(pageOf(location.pathname))
      }
      visit(/^\/(home|result)\//.test(location.pathname))
    }
  }, [initialize])
  useEffect(() => {
    const navigated = () => {
      continueLogin.current = false
      const dest = pageOf(location.pathname)
      set(dest)
      fail('')
      visit(/^\/(home|result)\//.test(location.pathname))
      if (dirty.current && !blocked.current) void save().catch(() => {})
    }
    const recheck = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    const hideSnapshot = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      // A history restore must not display the old account before revalidation.
      document.documentElement.hidden = true
      sessionEpoch.current++
      blocked.current = true
      clearTimeout(timer.current)
      invalidateAccountInspection()
      void clearLocalVault()
    }
    window.addEventListener('popstate', navigated)
    window.addEventListener('pageshow', recheck)
    window.addEventListener('pagehide', hideSnapshot)
    return () => {
      window.removeEventListener('popstate', navigated)
      window.removeEventListener('pageshow', recheck)
      window.removeEventListener('pagehide', hideSnapshot)
    }
  }, [save])
  useEffect(() => {
    if (panel || visiting) delete document.documentElement.dataset.entry
    if (panel) document.title = pages[panel].title + ' · 아듀 2026'
    else document.title = visiting ? '친구의 2026 · 아듀 2026' : 'Adieu 2026 · 아듀 2026'
    if (!panel && !visiting && location.hash === '#countdown') {
      document.getElementById('countdown')?.scrollIntoView({ behavior: 'instant' })
    } else window.scrollTo({ top: 0, behavior: 'instant' })
    document.querySelector<HTMLElement>('.pageTitle h1')?.focus({ preventScroll: true })
  }, [panel, visiting])
  const resetEditor = useCallback(() => {
    sessionEpoch.current++
    continueLogin.current = false
    blocked.current = true
    clearTimeout(timer.current)
    draft.current = fresh
    version.current = 0
    dirty.current = false
    synced.current = false
    render(fresh)
    grant(false)
    update('loading')
    note('')
  }, [])

  const lockNow = useCallback(
    async (remote = false) => {
      if (!keySession()) {
        if (remote) forgetMemory()
        return
      }
      // The vault captures the sealed session for this one encryption and
      // detaches it synchronously. No network call or Web Lock delays the UI.
      const value = draft.current
      const versionAtLock = version.current
      const unsaved = dirty.current
      resetEditor()
      const epoch = sessionEpoch.current
      setLockIssue(false)
      if (!remote) void memoryCall('lock').catch(() => {})
      if (unsaved) {
        void suspendDraft(value, versionAtLock).catch(() => {
          if (epoch === sessionEpoch.current) setLockIssue(true)
        })
      } else forgetMemory()
      if (!remote) notifyTabs('locked')
    },
    [resetEditor],
  )

  const expire = useCallback(
    (signedOut = false) => {
      invalidateAccountInspection()
      resetEditor()
      void clearLocalVault()
      setLockIssue(false)
      setLogoutIssue(false)
      continueLogin.current = false
      loggedOut.current = signedOut
      begin(false)
      startingNow.current = false
      fail('')
      if (signedOut) {
        waitingForFriend.current = false
        setAccount({ signedIn: false, googleEnabled: true })
      } else {
        setAccount(null)
        void inspect()
      }
    },
    [inspect, resetEditor],
  )

  useEffect(() => {
    void inspect()
    const ended = (event: Event) => expire((event as CustomEvent).detail === 'signed-out')
    const failedLogout = () => setLogoutIssue(true)
    const channel = sessionChannel()
    const receive = ({ data }: MessageEvent) => {
      if (data === 'locked') void lockNow(true)
      else if (data === 'changed' || data === 'signed-out') expire(data === 'signed-out')
    }
    channel?.addEventListener('message', receive)
    window.addEventListener('adieu:session-ended', ended)
    window.addEventListener('adieu:logout-failed', failedLogout)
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
      channel?.removeEventListener('message', receive)
      window.removeEventListener('online', online)
      window.removeEventListener('adieu:session-ended', ended)
      window.removeEventListener('adieu:logout-failed', failedLogout)
      window.removeEventListener('beforeunload', protect)
      document.removeEventListener('visibilitychange', hide)
      clearTimeout(timer.current)
    }
  }, [expire, inspect, lockNow, save])

  useEffect(() => {
    if (!account) return
    let active = true
    let checking = false
    const recheck = () => {
      if (document.hidden || checking || loggedOut.current) return
      checking = true
      const epoch = sessionEpoch.current
      void sessionChanged(account)
        .then((changed) => {
          if (changed && active && epoch === sessionEpoch.current) expire()
        })
        .catch(() => {
          // A disconnected browser is not proof that another account signed in.
        })
        .finally(() => {
          checking = false
        })
    }
    window.addEventListener('focus', recheck)
    window.addEventListener('online', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      active = false
      window.removeEventListener('focus', recheck)
      window.removeEventListener('online', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [account, expire])

  const opened = async () => {
    if (!keySession() || keySession()?.vault !== account?.vault) return
    setAccount((old) => (old ? { ...old, mode: 'sealed' } : old))
    grant(true)
    await initialize()
  }
  useEffect(() => {
    if (!unlocked || !protectedAccount) return
    const idleMs = 15 * 60_000
    const channel = sessionChannel()
    let deadline = Date.now() + idleMs
    let timer: ReturnType<typeof setTimeout>
    let lastPulse = 0
    const check = () => {
      clearTimeout(timer)
      const remaining = deadline - Date.now()
      if (remaining <= 0) void lockNow()
      else timer = setTimeout(check, remaining)
    }
    const receive = ({ data }: MessageEvent) => {
      if (data === 'activity' && Date.now() < deadline) deadline = Date.now() + idleMs
    }
    const touch = () => {
      const now = Date.now()
      if (now >= deadline) {
        void lockNow()
        return
      }
      deadline = now + idleMs
      if (now - lastPulse >= 1000) {
        lastPulse = now
        notifyTabs('activity')
      }
    }
    channel?.addEventListener('message', receive)
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel']
    for (const event of events) window.addEventListener(event, touch, { passive: true })
    document.addEventListener('visibilitychange', check)
    check()
    return () => {
      clearTimeout(timer)
      channel?.removeEventListener('message', receive)
      for (const event of events) window.removeEventListener(event, touch)
      document.removeEventListener('visibilitychange', check)
    }
  }, [unlocked, protectedAccount, lockNow])

  const login = async (target: string) => {
    if (startingNow.current) return
    startingNow.current = true
    loggedOut.current = false
    waitingForFriend.current = visiting
    begin(true)
    fail('')
    try {
      await startGoogle(target)
      if (waitingForFriend.current) {
        begin(false)
        startingNow.current = false
      }
    } catch (e) {
      waitingForFriend.current = false
      begin(false)
      startingNow.current = false
      fail((e as Error).message)
    }
  }
  const open = (p: Panel | null, query = '') => {
    if (startingNow.current) return
    continueLogin.current = false
    if (dirty.current && !blocked.current) void save().catch(() => {})
    const path = p ? pages[p].path + query : '/'
    navigate(path)
    fail('')
    if (account?.error) setAccount({ ...account, error: undefined })
    set(p)
  }
  const enter = async (p: Panel) => {
    if (startingNow.current) return
    // A slow session check must not send a returning member to Google again.
    const here = location.href
    const state = account || (await getAccount().catch(() => null))
    if (here !== location.href) return
    if (state?.signedIn) {
      open(p)
      // Only the explicitly labelled passkey action opts into the next
      // prompt. A plain page visit, history change or relock never does.
      if (offerUnlock && state.mode === 'sealed') continueLogin.current = true
    } else await login(pages[p].path)
  }
  const editor = { diary: data, change }
  const warning = logoutIssue ? (
    <Notice>
      화면은 닫았지만 서버 로그아웃을 확인하지 못했어요. 인터넷을 연결한 뒤 다시 시도하세요.{' '}
      <Button
        variant="textBtn"
        onClick={() =>
          void signOut()
            .then(() => location.replace('/'))
            .catch(() => {})
        }
      >
        로그아웃 다시 시도
      </Button>
    </Notice>
  ) : lockIssue ? (
    <Notice>잠그기 전에 마지막 변경 내용을 보관하지 못했어요. 다시 열어 저장 상태를 확인해 주세요</Notice>
  ) : null
  const banner =
    warning ||
    (failure ? (
      <div className="routeBanner" role="alert">
        {failure}
      </div>
    ) : null)
  if (visiting)
    return (
      <>
        {banner}
        {needsKey && params.get('view') === 'write' ? (
          <main className="pageBody">
            <MemoryKey onOpen={opened} />
            <Button variant="textBtn" onClick={() => queryPage({ view: null, access: null })}>
              친구의 페이지로 돌아가기
            </Button>
          </main>
        ) : (
          <Visitor
            canSend={signedIn && !needsKey}
            signedIn={signedIn}
            onJoin={() => {
              if (!signedIn) void login(location.pathname)
            }}
          />
        )}
      </>
    )
  if (!panel)
    return (
      <main id="top">
        {banner}
        <Hero
          signedIn={signedIn}
          unlock={offerUnlock}
          open={open}
          enter={() => void enter('review')}
          hasDraft={data.answers.some((v) => v.trim())}
          overlay={starting}
        />
        <div id="countdown">
          <Countdown onOpen={(date) => open('calendar', '?date=' + date)} />
        </div>
        <Footer onOpen={() => open('key')} />
      </main>
    )
  const ready = !blocked.current && status !== 'loading'
  // A letter isn't a vault draft. Only advertise automatic saves where edits
  // actually update the notebook. Keep sync problems visible on every page.
  const syncAlert = ['offline', 'conflict', 'error'].includes(status)
  const showSync =
    signedIn && !needsKey && (syncAlert || ['diary', 'review', 'calendar', 'home'].includes(panel))
  return (
    <PageFrame
      panel={panel}
      gated={!signedIn || needsKey}
      open={open}
      status={showSync ? statusText[status] : undefined}
      waiting={status === 'loading' || status === 'busy'}
      alert={syncAlert}
    >
      {warning}
      {signedIn && account?.friendReturn && (
        <Notice>
          로그인했어요. 친구의 페이지가 열린 탭으로 돌아가거나 친구가 보낸 링크를 다시 열어 주세요
        </Notice>
      )}
      {signedIn && !needsKey && message && (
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
        <div className="entryWait" role="status" aria-label="로그인 확인 중" />
      ) : !signedIn ? (
        <Welcome
          panel={panel}
          message={failure || account?.error || ''}
          busy={starting}
          onLogin={() => void login(location.pathname + location.search)}
        />
      ) : needsKey ? (
        <MemoryKey onOpen={opened} continueLogin={continueLogin} />
      ) : status === 'loading' ? (
        <div className="entryWait" role="status" aria-label="기록 여는 중" />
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
        <Settings
          unsaved={dirty.current}
          security={<MemoryKey manage onOpen={opened} onLock={() => lockNow()} flush={flush} />}
          flush={flush}
          onExport={() => open('export')}
        />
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
