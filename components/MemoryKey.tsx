'use client'
import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react'
import { startGoogle, signOut, notifyTabs } from '../lib/account'
import {
  type EnrollmentStep,
  confirmRecovery,
  createRecovery,
  enroll,
  memoryState,
  recover,
  unlock,
} from '../lib/memory'
import { memoryCall, MemoryError } from '../lib/memory-session'
import { passkeyAvailable, PasskeyError } from '../lib/webauthn'
import type { MemoryState, Operation } from '../lib/memory-types'
import { Button } from './ui/Button'
import { MeshInboxButton } from './ui/MeshInboxButton'
import { Notice } from './ui/Notice'
import { SiteLink } from './ui/SiteLinks'
import Art from './Art'
import style from './MemoryKey.module.css'

const progress: Record<EnrollmentStep, string> = {
  register: '패스키를 저장할 곳을 골라 주세요',
  probe: '방금 만든 패스키로 확인해 주세요 (1/2)',
  stage: '기록을 확인하고 있어요',
  check: '같은 패스키로 한 번 더 확인해 주세요 (2/2)',
  commit: '거의 다 됐어요',
}
const operations = {
  initialize: '기억의 열쇠 만들기',
  migrate: '기억의 열쇠로 전환',
  add: '패스키 추가',
  rotate: '금고 키 교체',
} as const
export type MemoryProps = {
  onOpen: () => Promise<void>
  onLock?: () => Promise<void>
  manage?: boolean
  allowSwitch?: boolean
  allowInbox?: boolean
  continueLogin?: { current: boolean }
  flush?: () => Promise<void>
}
export function MemoryKey({
  onOpen, onLock, manage = false, flush, continueLogin, allowSwitch, allowInbox,
}: MemoryProps) {
  const [state, set] = useState<MemoryState>()
  const [params, query] = usePageQuery()
  const reduce = useReducedMotion()
  const view = params.get('view')
  const access = params.get('access')
  const active = state?.mode === 'sealed'
  const setup = state?.mode === 'setup' && !manage
  const operation: Operation | undefined =
    manage && active && (view === 'add' || view === 'rotate')
      ? view
      : manage && state?.mode === 'legacy' && view === 'migrate'
        ? 'migrate'
        : undefined
  const [error, report] = useState('')
  const [note, announce] = useState('')
  const [working, wait] = useState('')
  const recovery = active && (manage ? view === 'backup' : !!state?.recovery && access === 'recover')
  const lost = !manage && access === 'lost'
  const abandon = setup && access === 'cancel'
  const [print, offer] = useState<{ code: string; id: string }>()
  const [remove, confirm] = useState('')
  const [reauth, ask] = useState(false)
  const running = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    memoryCall<MemoryState>('state', {}, undefined, controller.signal)
      .then(set)
      .catch((e) => {
        if (!controller.signal.aborted) report(e.message)
      })
    return () => {
      controller.abort()
      running.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (!recovery) offer(undefined)
    confirm('')
    report('')
    announce('')
    ask(false)
  }, [view, access])
  function reset() {
    if (manage && (operation || recovery)) query({ view: null }, { replace: true })
    if (!manage && access) query({ access: null }, { replace: true })
    offer(undefined)
    confirm('')
    ask(false)
    report('')
    announce('')
    if (input.current) input.current.value = ''
  }
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (running.current) return
    const controller = new AbortController()
    running.current = controller
    wait('열쇠를 확인하고 있어요')
    report('')
    announce('')
    ask(false)
    try {
      await task(controller.signal)
    } catch (e) {
      if (!controller.signal.aborted) {
        if (e instanceof MemoryError && e.issue === 'reauth') ask(true)
        report(
          e instanceof PasskeyError || e instanceof MemoryError
            ? e.message
            : '기록을 열 수 없어요. 새로고침하고 같은 계정과 열쇠로 다시 시도해 주세요',
        )
        try {
          const live = await memoryState()
          if (
            state &&
            (state.vault !== live.vault || state.mode !== live.mode || state.generation !== live.generation)
          ) {
            // A commit can succeed even when its response gets lost. Drop the
            // stale editor and let the current generation request a new unlock.
            notifyTabs()
            window.dispatchEvent(new Event('adieu:session-ended'))
          } else set(live)
        } catch {}
      }
    } finally {
      running.current = null
      wait('')
    }
  }
  const refresh = () =>
    run(async () => {
      set(await memoryState())
      reset()
    })
  const signIn = () =>
    run(async () => {
      if (flush) await flush()
      const shared = /^\/(home|result)\//.test(location.pathname)
      await startGoogle(location.pathname + (shared ? '' : location.search))
    })
  const logout = () =>
    run(async () => {
      await signOut()
      location.replace('/')
    })
  const supported = passkeyAvailable()
  const initiating = setup || operation === 'migrate'
  const needsGoogle = !abandon && (reauth || !!(state && !state.fresh && (initiating || recovery)))
  const busy = !!working
  function submit(action: Operation) {
    if (!state) return
    void run(async (signal) => {
      if (flush) await flush()
      const current = await memoryState()
      if (current.mode !== state.mode || current.vault !== state.vault) throw new MemoryError('conflict')
      const updated = await enroll(current, action, (stage) => wait(progress[stage]), signal)
      set(updated)
      reset()
      notifyTabs()
      await onOpen()
      announce(updated.cleaning ? '이전 열쇠의 정리를 다시 확인하고 있어요' : '새 패스키로 기록을 확인했어요')
    })
  }
  function authenticate(id: string) {
    if (!state) return
    void run(async (signal) => {
      if (manage && flush) await flush()
      await unlock(state, id, signal)
      if (!manage) {
        reset()
        await onOpen()
      } else {
        set(await memoryState())
        announce('본인 확인을 마쳤어요')
      }
    })
  }
  // Consume only a freshly redeemed ticket or an explicit passkey action,
  // never a URL flag, a reload or an idle lock.
  // The platform still requires user verification. Several keys need an explicit choice.
  useEffect(() => {
    if (!state || !continueLogin?.current) return
    continueLogin.current = false
    if (active && !access && supported && state.keys.length === 1 && !manage && !busy)
      authenticate(state.keys[0].id)
  }, [state, continueLogin, active, access, supported, manage, busy])
  const heading = operation
    ? operations[operation]
    : recovery
      ? manage
        ? '복구 키 관리'
        : '복구 키로 열기'
      : manage
        ? '기억의 열쇠'
        : setup
          ? operations.initialize
          : '다시 만난 나의 2026'
  const keys = state?.keys.map((key, i) => (
    <div key={key.id} className={style.key}>
      <Button
        aria-label={i ? '패스키 ' + (i + 1) + '로 열기' : manage ? '패스키로 본인 확인' : '패스키로 열기'}
        onClick={() => authenticate(key.id)}
        disabled={busy || !supported}
      >
        <Fingerprint size={24} />
        <span>
          <strong>
            {manage ? '패스키 ' + (i + 1) : i ? '패스키 ' + (i + 1) + '로 열기' : '패스키로 열기'}
          </strong>
          {(manage || state.keys.length > 1) && (
            <small>{new Date(key.created).toLocaleDateString('ko-KR')} 등록</small>
          )}
        </span>
        <ChevronRight size={18} />
      </Button>
      {manage && state.keys.length > 1 && (
        <Button
          variant="textBtn"
          disabled={busy}
          onClick={() => {
            reset()
            confirm(key.id)
          }}
        >
          해제
        </Button>
      )}
    </div>
  ))
  if (!state && !error) return <div className="entryWait" role="status" aria-label="열쇠 확인 중" />
  return (
    <motion.section
      className={style.panel}
      data-manage={manage}
      aria-busy={busy}
      initial={reduce ? false : { y: 6 }}
      animate={{ y: 0 }}
      transition={{ type: 'spring', stiffness: 350, damping: 23 }}
    >
      <div className={style.heading}>
        {!manage && <Art id={active ? 'planet' : 'star'} size={65} />}
        <div>
          <h2>{heading}</h2>
          {setup && <p>같은 패스키로 두 번 확인하면 준비가 끝나요</p>}
        </div>
      </div>
      {allowInbox && !manage && !busy && !recovery && !lost && !abandon && !print && (
        <div className={style.inbox}>
          <MeshInboxButton />
          <small>나에게 쓴 편지와 저장한 사본은 패스키 없이 읽을 수 있어요. 원본은 금고에 있어요.</small>
        </div>
      )}
      {state?.cleaning && (
        <Notice>
          전환 후 정리 중이에요 <Button onClick={refresh}>다시 확인</Button>
        </Notice>
      )}
      {!supported && <Notice>패스키를 지원하는 다른 브라우저나 기기에서 열어 주세요</Notice>}
      {state &&
        (!operation && !recovery && !print && !remove ? (
          <>
            {active ? (
              <>
                {keys}
                {manage ? (
                  <>
                    <div className={style.actions}>
                      <Button
                        variant="pill"
                        disabled={!supported || busy || state.keys.length >= 8}
                        onClick={() => query({ view: 'add' })}
                      >
                        패스키 추가
                      </Button>
                      <Button
                        variant="pill"
                        disabled={busy || !supported}
                        onClick={() => query({ view: 'rotate' })}
                      >
                        금고 키 교체
                      </Button>
                      <Button variant="pill" disabled={busy} onClick={() => query({ view: 'backup' })}>
                        {state.recovery ? '복구 방법 관리' : '복구 키 만들기'}
                      </Button>
                    </div>
                    <Button
                      variant="solid"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await onLock?.()
                        })
                      }
                    >
                      <Lock size={16} />
                      지금 잠그기
                    </Button>
                    <small>
                      15분 동안 사용하지 않으면 잠겨요. 작성 중인 편지는 보내기 전까지 저장되지 않아요
                    </small>
                  </>
                ) : (
                  <>
                    {state.recovery && (
                      <Button variant="pill" disabled={busy} onClick={() => query({ access: 'recover' })}>
                        복구 키로 열기
                      </Button>
                    )}
                    <Button
                      variant="textBtn"
                      disabled={busy}
                      aria-expanded={lost}
                      onClick={() => query({ access: lost ? null : 'lost' })}
                    >
                      열쇠를 모두 잃어버렸어요
                    </Button>
                    {lost && (
                      <Notice>
                        열쇠를 전부 잃으면 기록을 복구할 수 없어요. 먼저 이전 기기에서 패스키를 찾아보세요
                        <Button
                          variant="pill"
                          disabled={busy}
                          onClick={() => run(() => startGoogle(allowSwitch ? '/' : '/review'))}
                        >
                          다른 Google 계정으로 새로 시작
                        </Button>
                      </Notice>
                    )}
                  </>
                )}
              </>
            ) : (
              <>
                {setup && !abandon && <small>열쇠를 모두 잃으면 기록을 복구할 수 없어요</small>}
                {!needsGoogle && !abandon && (
                  <Button
                    variant="solid"
                    disabled={!supported || busy}
                    onClick={() => (manage ? query({ view: 'migrate' }) : submit('initialize'))}
                  >
                    <KeyRound size={17} />
                    {manage ? operations.migrate : '패스키 등록'}
                    <ArrowRight size={16} />
                  </Button>
                )}
                {setup && (
                  <>
                    <Button
                      variant="textBtn"
                      disabled={busy}
                      onClick={() => query({ access: abandon ? null : 'cancel' })}
                    >
                      {abandon ? '돌아가기' : '가입 취소'}
                    </Button>
                    {abandon && (
                      <Notice>
                        이 계정의 가입 정보를 삭제할까요?
                        {state.fresh ? (
                          <Button
                            variant="pill"
                            disabled={busy}
                            onClick={() =>
                              run(async (signal) => {
                                const res = await fetch('/api/auth/delete-setup', {
                                  method: 'POST',
                                  credentials: 'same-origin',
                                  cache: 'no-store',
                                  redirect: 'error',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ confirm: true }),
                                  signal,
                                })
                                if (!res.ok) throw new MemoryError('conflict')
                                notifyTabs('signed-out')
                                location.replace('/')
                              })
                            }
                          >
                            가입 정보 삭제
                          </Button>
                        ) : (
                          <Button variant="pill" onClick={signIn}>
                            Google 계정 다시 확인
                          </Button>
                        )}
                      </Notice>
                    )}
                  </>
                )}
              </>
            )}
          </>
        ) : operation ? (
          <>
            <p>새 패스키를 등록하고 같은 패스키로 두 번 확인해요</p>
            {operation === 'migrate' && (
              <Notice>
                기록과 편지는 그대로 옮겨요. 전환 후에는 이전 열쇠를 쓸 수 없고, 새 열쇠를 모두 잃으면 복구할
                수 없어요. 과거 백업은 기존 방식으로 보호돼요
              </Notice>
            )}
            {operation === 'rotate' && (
              <Notice>다른 기기는 로그아웃되고 기존 패스키와 복구 키가 모두 해제돼요</Notice>
            )}
            {!needsGoogle && (
              <Button variant="solid" disabled={busy || !supported} onClick={() => submit(operation)}>
                <Fingerprint size={19} />
                {operation === 'migrate'
                  ? '동의하고 기록 옮기기'
                  : operation === 'rotate'
                    ? '새 패스키로 교체'
                    : '패스키 등록'}
              </Button>
            )}
          </>
        ) : remove ? (
          <>
            <p>
              {remove === 'recovery'
                ? '복구 키를 사용 중지할까요?'
                : '선택한 패스키를 이 금고에서 해제할까요?'}{' '}
              다른 기기에서도 로그아웃돼요
            </p>
            <Button
              variant="solid"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  set(
                    await memoryCall<MemoryState>(remove === 'recovery' ? 'disable-recovery' : 'revoke', {
                      id: remove,
                    }),
                  )
                  reset()
                  notifyTabs()
                  announce('해제했어요')
                })
              }
            >
              해제하기
            </Button>
          </>
        ) : print ? (
          <>
            <p>
              아래 키를 종이나 안전한 비밀번호 관리자에 보관해 주세요. 이 화면을 떠나면 다시 표시하지 않아요
            </p>
            <code className={style.code}>{print.code}</code>
            <Button
              variant="solid"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  set(await confirmRecovery(print.id))
                  reset()
                  notifyTabs()
                  announce('보관한 복구 키를 사용할 수 있어요')
                })
              }
            >
              보관했어요 · 복구 키 활성화
            </Button>
          </>
        ) : manage ? (
          !needsGoogle && (
            <>
              <p>패스키를 잃었을 때 쓸 수 있어요. 새 키를 활성화하면 기존 키는 해제돼요</p>
              <Button
                variant="solid"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    offer(await createRecovery())
                  })
                }
              >
                복구 키 발급
              </Button>
              {state.recovery && (
                <Button
                  variant="textBtn"
                  disabled={busy}
                  onClick={() => {
                    confirm('recovery')
                  }}
                >
                  현재 복구 키 해제
                </Button>
              )}
            </>
          )
        ) : (
          !needsGoogle && (
            <form
              className={style.form}
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault()
                void run(async (signal) => {
                  const code = input.current?.value || ''
                  if (input.current) input.current.value = ''
                  await recover(state, code, signal)
                  reset()
                  await onOpen()
                })
              }}
            >
              <label>
                개인 복구 키
                <input
                  ref={input}
                  type="password"
                  required
                  autoComplete="off"
                  placeholder="AD26R-"
                  disabled={busy}
                />
              </label>
              <Button variant="solid" disabled={busy} type="submit">
                기록 열기
              </Button>
            </form>
          )
        ))}
      {working && (
        <p role="status" className={style.working}>
          <ShieldCheck size={18} />
          {working}
        </p>
      )}
      {note && (
        <p role="status">
          <Check size={16} /> {note}
        </p>
      )}
      <Notice>{error}</Notice>
      {needsGoogle &&
        !busy &&
        (active && manage ? (
          <>
            <small>설정을 바꾸려면 등록한 열쇠를 다시 확인하세요</small>
            {keys}
          </>
        ) : (
          <Button variant="pill" onClick={signIn}>
            Google 계정 다시 확인
          </Button>
        ))}
      {!busy && (operation || remove || recovery || print) && (
        <Button variant="textBtn" onClick={reset}>
          <X size={16} />
          취소
        </Button>
      )}
      {error && !busy && !needsGoogle && (
        <Button variant="textBtn" onClick={refresh}>
          다시 확인
        </Button>
      )}
      {allowSwitch && !busy && !needsGoogle && !lost && !recovery && !abandon && (
        <Button variant="textBtn" onClick={signIn}>
          다른 Google 계정으로 로그인
        </Button>
      )}
      {!manage && !busy && (
        <div className={style.links}>
          <SiteLink page="help" newTab>
            도움말
          </SiteLink>
          <SiteLink page="privacy" newTab />
          <Button variant="textBtn" onClick={logout}>
            <LogOut size={15} />
            로그아웃
          </Button>
        </div>
      )}
    </motion.section>
  )
}
