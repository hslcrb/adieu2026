'use client'
import PublicIntro from './PublicIntro'
import { homeTitle } from '../lib/public-pages'
import { keySession, memoryCall, forgetMemory } from '../lib/memory-session'
import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Notice } from './ui/Notice'
import { Opening, PageFrame } from './PageFrame'
import { navigate, usePageQuery } from '../lib/use-page-query'
import { pageOf, pages, returnPath, type Panel } from '../lib/routes'
import { Button } from './ui/Button'
import Hero, { Logo } from './Hero'
import { ThemeButton } from './Atmosphere'
import { type Diary as Data, chooseVisibility, fresh, visibility } from '../lib/diary'
import { readAvatar, removeAvatar, uploadAvatar, type AvatarState } from '../lib/avatar'
import type { AvatarControls } from './AvatarUploader'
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

const loading = () => <div className="entryWait" role="status" aria-label="화면 여는 중" />
const MemoryKey = dynamic(() => import('./MemoryKey').then(m => m.MemoryKey), { loading })
const AtelierGallery = dynamic(() => import('./AtelierGallery'), { loading })
const Review = dynamic(() => import('./Review'), { loading })
const Diary = dynamic(() => import('./Diary'), { loading })
const SharedRolling = dynamic(() => import('./SharedRolling'))
const RollingPaperStudio = dynamic(() => import('./RollingPaper'), { loading })
const RollingRoomCanvas = dynamic(() => import('./RollingPaper').then(m => m.RollingRoomCanvas), { loading })
const PostcardCalendar = dynamic(() => import('./PostcardCalendar'), { loading })
const Visitor = dynamic(() => import('./Letters').then(m => m.Visitor), { loading })
const Inbox = dynamic(() => import('./Letters').then(m => m.Inbox), { loading })

const Export = dynamic(() => import('./Export'), {
  loading: () => <p className="empty">기록을 모으고 있어요</p>,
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

function linkedInbox() {
  const flags = new URLSearchParams(location.search).getAll('connect')
  return pageOf(location.pathname) === 'inbox' && flags.length === 1 && flags[0] === '1'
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
  const [visiting, visit] = useState(false)
  const [panel, set] = useState<Panel | null>(initial)
  const [data, render] = useState(fresh)
  const [avatar, setAvatar] = useState<AvatarState | null>(null)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const avatarRef = useRef<AvatarState | null>(null)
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
    setAvatarError('')
    try {
      await pending.current
      if (epoch !== sessionEpoch.current) return
      const [state, nextAvatar] = await Promise.all([
        choice ? resolveConflict<Data>(choice) : readVault<Data>(),
        readAvatar().catch(() => null),
      ])
      if (epoch !== sessionEpoch.current) return
      draft.current = state.data ?? fresh
      render(draft.current)
      avatarRef.current = nextAvatar
      setAvatar(nextAvatar)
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
    if (!google && /^\/(home|result|roll)\//.test(location.pathname)) visit(true)
    try {
      const state = await getAccount()
      if (epoch !== sessionEpoch.current) return
      if (target && state.signedIn && new URLSearchParams(location.search).get('mesh_resume') === '1') {
        location.replace('/api/mesh/resume')
        return
      }
      if (target) {
        navigate(state.destination || target.destination, true)
        if (state.friendWindow && state.signedIn) window.close()
        // A shared inbox link should never trigger the original vault's passkey prompt.
        continueLogin.current = !!state.continueWithPasskey && !linkedInbox()
      }
      visit(/^\/(home|result|roll)\//.test(location.pathname))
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
      visit(/^\/(home|result|roll)\//.test(location.pathname))
    }
  }, [initialize])
  useEffect(() => {
    if (!signedIn || panel !== 'inbox' || !params.has('connect')) return
    const openLinkedInbox = () => {
      if (document.hidden || !linkedInbox()) return
      // Consume the public selector before opening, even under a repeated React effect.
      queryPage({ connect: null }, { replace: true })
      document.dispatchEvent(new Event('mesh:open'))
    }
    openLinkedInbox()
    document.addEventListener('visibilitychange', openLinkedInbox)
    return () => document.removeEventListener('visibilitychange', openLinkedInbox)
  }, [signedIn, panel, params, queryPage])

  useEffect(() => {
    const navigated = () => {
      continueLogin.current = false
      const dest = pageOf(location.pathname)
      set(dest)
      if (account) fail('')
      visit(/^\/(home|result|roll)\//.test(location.pathname))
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
  }, [account, save])
  useEffect(() => {
    // A Google return to the feed stays on the root path throughout the exchange.
    if (panel || visiting || account || failure) delete document.documentElement.dataset.entry
  }, [account, failure, panel, visiting])
  const ready = !blocked.current && status !== 'loading'
  const showFeed = !panel && !visiting && signedIn && !needsKey && ready && status !== 'conflict'
  useEffect(() => {
    if (panel) document.title = pages[panel].title + ' · 아듀 2026'
    else if (visiting) document.title = '친구의 2026 · 아듀 2026'
    else document.title = signedIn ? '나의 2026년 · 아듀 2026' : homeTitle
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.querySelector<HTMLElement>('.pageTitle h1, main h1[tabindex="-1"]')?.focus({ preventScroll: true })
  }, [panel, visiting, signedIn, showFeed])
  const resetEditor = useCallback(() => {
    sessionEpoch.current++
    continueLogin.current = false
    blocked.current = true
    clearTimeout(timer.current)
    draft.current = fresh
    version.current = 0
    dirty.current = false
    synced.current = false
    avatarRef.current = null
    setAvatar(null)
    setAvatarBusy(false)
    setAvatarError('')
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
      // The dialog lives outside React. Invalidate it on a remote account change too.
      document.dispatchEvent(new Event('mesh:clear'))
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
    // A logout on another origin cannot send our BroadcastChannel a message.
    // Visible side-by-side windows may never receive focus or visibility events.
    const timer = account.signedIn ? window.setInterval(recheck, 20_000) : undefined
    return () => {
      active = false
      window.clearInterval(timer)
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
    if (account?.error) setAccount({ ...account, error: undefined })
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
    const path = p ? pages[p].path + query : returnPath('/' + query)
    navigate(path)
    if (account) fail('')
    if (account?.error) setAccount({ ...account, error: undefined })
    set(p)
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
  const loginError = failure || account?.error || ''
  const banner =
    warning ||
    (loginError ? (
      <div className="routeBanner" role="alert">
        {loginError}
      </div>
    ) : null)
  if (visiting) {
    const rollMatch = typeof window !== 'undefined' ? /^\/roll\/([\w-]{43})\/?$/.exec(location.pathname) : null
    if (rollMatch) {
      const roomKey = location.hash.slice(1)
      return (
        <div className="notebook" data-page="rolling">
          <header className="pageHead">
            <Logo onHome={() => (location.href = '/')} />
            <div className="pageExtras">
              <ThemeButton />
            </div>
          </header>
          <main className="pageBody">
            {banner}
            <RollingRoomCanvas roomId={rollMatch[1]} roomKey={roomKey} defaultAuthor={data.name} />
          </main>
        </div>
      )
    }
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
  }
  // Never mount the public animation while resolving a session, or expose a
  // previously opened feed while a different account is being verified.
  if (!panel && !account && !failure && !starting) return <><Opening label="로그인 확인 중" /><PublicIntro opening /></>
  if (!panel && !signedIn)
    return (
      <div id="top">
        {warning}
        <Hero message={warning ? '' : loginError} open={open} onLogin={() => void login('/' + location.search)} overlay={starting} />
      </div>
    )
  // A letter isn't a vault draft. Only advertise automatic saves where edits
  // actually update the notebook. Keep sync problems visible on every page.
  const syncAlert = ['offline', 'conflict', 'error'].includes(status)
  const showSync =
    signedIn &&
    !needsKey &&
    (syncAlert || (!!panel && ['diary', 'review', 'home', 'rolling', 'postcards'].includes(panel)))
  const notices = (
    <>
      {warning}
      {signedIn && account?.friendReturn && (
        <Notice>
          로그인했어요. 친구의 페이지가 열린 탭으로 돌아가거나 친구가 보낸 링크를 다시 열어 주세요
        </Notice>
      )}
      {signedIn && !needsKey && (message || (!panel && status === 'offline')) && (
        <Notice>
          {message || statusText[status]}{' '}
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
    </>
  )
  const avatarControls: AvatarControls = {
    url: avatar?.dataUrl,
    bytes: avatar?.bytes,
    busy: avatarBusy,
    error: avatarError,
    onUpload: (file: File) => {
      const epoch = sessionEpoch.current
      setAvatarBusy(true)
      setAvatarError('')
      void uploadAvatar(file, avatarRef.current?.version)
        .then((saved) => {
          if (epoch !== sessionEpoch.current) return
          avatarRef.current = saved
          setAvatar(saved)
          // Never auto-share a newly uploaded profile photo under an older opt-in.
          if (visibility(draft.current, true).shareAvatar) {
            change(chooseVisibility(draft.current, true, { shareAvatar: false }))
          }
        })
        .catch((err) => {
          if (epoch !== sessionEpoch.current) return
          setAvatarError((err as Error).message)
        })
        .finally(() => {
          if (epoch === sessionEpoch.current) setAvatarBusy(false)
        })
    },
    onRemove: () => {
      const epoch = sessionEpoch.current
      setAvatarBusy(true)
      setAvatarError('')
      void removeAvatar()
        .then(() => {
          if (epoch !== sessionEpoch.current) return
          avatarRef.current = null
          setAvatar(null)
          if (visibility(draft.current, true).shareAvatar) {
            change(chooseVisibility(draft.current, true, { shareAvatar: false }))
          }
        })
        .catch((err) => {
          if (epoch !== sessionEpoch.current) return
          setAvatarError((err as Error).message)
        })
        .finally(() => {
          if (epoch === sessionEpoch.current) setAvatarBusy(false)
        })
    },
  }
  if (!panel && !needsKey && status === 'loading') return <Opening label="기록 여는 중" />
  if (showFeed)
    return (
      <>
        {notices}
        <AtelierGallery diary={data} open={open} />
      </>
    )
  return (
    <PageFrame
      panel={panel}
      signedIn={signedIn}
      gated={!signedIn || needsKey}
      open={open}
      status={showSync ? statusText[status] : undefined}
      waiting={status === 'loading' || status === 'busy'}
      alert={syncAlert}
    >
      {notices}
      {panel === 'rolling' && (account || failure) && (
        <SharedRolling key={account?.vault ?? 'visitor'} />
      )}
      {!account && !failure ? (
        <div className="entryWait" role="status" aria-label="로그인 확인 중" />
      ) : !signedIn && panel ? (
        <Welcome
          panel={panel}
          message={loginError}
          busy={starting}
          onLogin={() => void login(location.pathname + location.search)}
        />
      ) : needsKey ? (
        <MemoryKey onOpen={opened} continueLogin={continueLogin} allowSwitch={!panel} allowInbox />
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
      ) : !ready || !panel ? (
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
      ) : panel === 'rolling' ? (
        <RollingPaperStudio {...editor} />
      ) : panel === 'postcards' ? (
        <PostcardCalendar {...editor} />
      ) : panel === 'review' ? (
        <Review {...editor} finish={() => open('postcards')} />
      ) : panel === 'inbox' ? (
        <Inbox key={account?.vault} account={account} onHome={() => open('home')} flush={flush} />
      ) : (
        <Diary key={panel} {...editor} open={open} home={panel === 'home'} flush={flush} avatar={avatarControls} />
      )}
    </PageFrame>
  )
}
