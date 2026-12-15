'use client'
import { useEffect, useRef, useState } from 'react'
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
import { confirmRecovery, createRecovery, enroll, memoryState, recover, unlock } from '../lib/memory'
import { memoryCall, MemoryError } from '../lib/memory-session'
import { passkeyAvailable, PasskeyError } from '../lib/webauthn'
import type { MemoryState, Operation } from '../lib/memory-types'
import { Button } from './ui/Button'
import { Notice } from './ui/Notice'
import { SiteLink } from './ui/SiteLinks'
import Art from './Art'
import style from './MemoryKey.module.css'

const operations = {
  initialize: ['기억의 열쇠 만들기', '처음 한 번, 기록을 여는 패스키를 만들어요'],
  migrate: ['기억의 열쇠로 전환', '기존 기록, 다이어리 주소와 편지함은 그대로 이어져요'],
  add: ['패스키 추가', '새 패스키로도 이 기록을 열 수 있게 해요'],
  rotate: ['금고 키 교체', '새 패스키와 새 암호화 키로 모든 개인 기록을 다시 암호화해요'],
} as const
export type MemoryProps = {
  onOpen: () => Promise<void>
  onLock?: () => Promise<void>
  manage?: boolean
  flush?: () => Promise<void>
}
export function MemoryKey({ onOpen, onLock, manage = false, flush }: MemoryProps) {
  const [state, set] = useState<MemoryState>()
  const [operation, choose] = useState<Operation>()
  const [error, report] = useState('')
  const [note, announce] = useState('')
  const [working, wait] = useState('')
  const [recovery, show] = useState(false)
  const [lost, explain] = useState(false)
  const [abandon, leave] = useState(false)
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
  function reset() {
    choose(undefined)
    offer(undefined)
    show(false)
    explain(false)
    leave(false)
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
  const signIn = () => run(() => startGoogle(location.pathname + location.hash))
  const logout = () =>
    run(async () => {
      await signOut()
      location.replace('/')
    })
  const supported = passkeyAvailable()
  const active = state?.mode === 'sealed'
  const initiating = operation === 'initialize' || operation === 'migrate'
  const needsGoogle = reauth || !!(state && !state.fresh && (initiating || recovery))
  const busy = !!working
  function submit(action: Operation) {
    if (!state) return
    void run(async (signal) => {
      if (flush) await flush()
      const current = await memoryState()
      if (current.mode !== state.mode || current.vault !== state.vault) throw new MemoryError('conflict')
      const updated = await enroll(current, action, wait, signal)
      set(updated)
      reset()
      notifyTabs()
      await onOpen()
      announce(
        updated.cleaning ? '이전 열쇠의 정리를 다시 확인하고 있어요' : '새 패스키로 기록을 확인했어요',
      )
    })
  }
  function authenticate(id: string) {
    if (!state) return
    void run(async (signal) => {
      if (manage && flush) await flush()
      await unlock(state, id, signal)
      reset()
      if (!manage) await onOpen()
      else announce('본인 확인을 마쳤어요. 보호 설정을 다시 선택해 주세요')
    })
  }
  const heading = operation
    ? operations[operation][0]
    : manage
      ? '기억의 열쇠'
      : active
        ? '다시 만난 나의 2026'
        : '나만 열 수 있는 기록'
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
          <small>
            {new Date(key.created).toLocaleDateString('ko-KR')} 등록{manage ? ' · 다시 확인' : ''}
          </small>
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
  return (
    <section className={style.panel} data-manage={manage} aria-busy={busy}>
      <div className={style.heading}>
        {!manage && <Art id={active ? 'planet' : 'star'} size={65} />}
        <div>
          <h2>{heading}</h2>
          {state && (
            <p>
              {operation
                ? operations[operation][1]
                : active
                  ? manage
                    ? '잠금, 추가 패스키와 복구 방법을 관리해요'
                    : '등록한 패스키를 선택해 기록을 열어 주세요'
                  : state.mode === 'legacy'
                    ? '이전 기록은 서버가 관리하는 열쇠로 보호되고 있어요'
                    : 'Google로 로그인했어요. 이제 패스키로 기록을 보호해요'}
            </p>
          )}
        </div>
      </div>
      {!state && !error && <p role="status">보호 설정을 확인하고 있어요</p>}
      {state?.cleaning && (
        <Notice>
          새 방식으로 전환했어요. 이전 서버 열쇠를 정리하고 있어요{' '}
          <Button onClick={refresh}>다시 확인</Button>
        </Notice>
      )}
      {!supported && (
        <Notice>
          이 환경에서는 패스키를 사용할 수 없어요. 패스키의 PRF 기능을 지원하는 브라우저나 등록한 다른
          기기에서 열어 주세요
        </Notice>
      )}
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
                        onClick={() => {
                          reset()
                          choose('add')
                        }}
                      >
                        패스키 추가
                      </Button>
                      <Button
                        variant="pill"
                        disabled={busy || !supported}
                        onClick={() => {
                          reset()
                          choose('rotate')
                        }}
                      >
                        금고 키 교체
                      </Button>
                      <Button
                        variant="pill"
                        disabled={busy}
                        onClick={() => {
                          reset()
                          show(true)
                        }}
                      >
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
                      <Button variant="pill" disabled={busy} onClick={() => show(true)}>
                        복구 키로 열기
                      </Button>
                    )}
                    <small>새 기기라면 같은 패스키가 동기화되었는지 먼저 확인해 주세요</small>
                    <Button variant="textBtn" disabled={busy} onClick={() => explain(!lost)}>
                      열쇠를 모두 잃어버렸어요
                    </Button>
                    {lost && (
                      <Notice>
                        패스키나 복구 키가 하나도 없으면 기존 기록을 되살릴 수 없어요. 기존 금고는 그대로
                        남겨 두고 아듀에 가입하지 않은 다른 Google 계정으로 빈 금고를 만들 수 있어요. 나중에
                        열쇠를 찾으면 원래 계정에서 기록을 다시 열 수 있어요
                        <Button
                          variant="pill"
                          disabled={busy}
                          onClick={() => run(() => startGoogle('/review'))}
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
                <p>기기 화면 잠금이나 얼굴·지문으로 확인해요. 아듀는 생체정보와 기기 PIN을 받지 않아요</p>
                <Button
                  variant="solid"
                  disabled={!supported || busy}
                  onClick={() => {
                    reset()
                    choose(manage ? 'migrate' : 'initialize')
                  }}
                >
                  <KeyRound size={17} />
                  {manage ? '기억의 열쇠로 전환' : '기억의 열쇠 만들기'}
                  <ArrowRight size={16} />
                </Button>
                {!manage && state.mode === 'setup' && (
                  <>
                    <Button variant="textBtn" disabled={busy} onClick={() => leave(!abandon)}>
                      가입 취소
                    </Button>
                    {abandon && (
                      <Notice>
                        금고를 아직 만들지 않은 이 계정의 가입 정보를 삭제해요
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
            <ul className={style.details}>
              <li>패스키를 등록한 뒤 같은 열쇠로 두 번 확인해요. 두 번째 확인까지 성공해야 적용돼요</li>
              <li>
                다른 기기에서도 같은 패스키가 필요해요. 등록 후 예비 패스키나 복구 키를 따로 준비해 주세요
              </li>
              <li>모든 열쇠를 잃으면 Google에 로그인해도 운영자가 기록을 복구해 드릴 수 없어요</li>
              {operation === 'migrate' && (
                <li>
                  전환하면 이전 서버 열쇠로 열 수 없어요. 이미 남은 백업과 과거 사본에는 이전 보호 방식이
                  적용될 수 있어요
                </li>
              )}
              {operation === 'rotate' && (
                <li>
                  이전 패스키와 복구 키가 모두 해제되고 다른 세션에서 로그아웃돼요. 교체한 다음 복구 방법을
                  새로 준비하세요
                </li>
              )}
            </ul>
            {initiating && (
              <p>
                아래 버튼을 누르면 위 방식으로{' '}
                {operation === 'migrate'
                  ? '기존 기록을 옮기고 이전 열쇠를 해제하는 데'
                  : '기록을 보호하는 데'}{' '}
                동의하게 돼요
              </p>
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
              다른 기기의 로그인도 종료돼요. 이미 복제된 열쇠까지 무효화해야 한다면 새 금고 키로 교체하세요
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
          <>
            <p>
              패스키를 잃어버렸을 때 사용할 예비 열쇠예요. 다른 사람이 볼 수 없는 곳에 보관해 주세요. 새
              키를 활성화하면 이전 코드는 사용할 수 없어요
            </p>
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
                  reset()
                  confirm('recovery')
                }}
              >
                현재 복구 키 해제
              </Button>
            )}
          </>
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
    </section>
  )
}
