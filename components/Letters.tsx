'use client'

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as PaperEvent,
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
import {
  defaultDeliveryTime,
  deliveryTime,
  firstDeliveryTime,
  occasions,
  receiptView,
  timeRemaining,
} from '../lib/postal-time'
import dynamic from 'next/dynamic'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Clock3,
  Gift,
  Heart,
  LockKeyhole,
  MailOpen,
  RefreshCw,
  Send,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react'
import {
  readMailbox,
  deleteLetter,
  type GifticonAttachment,
  type InboxLetter,
  readShare,
  prepareLetter,
  postLetter,
  type SealedLetter,
} from '../lib/vault'
import { sanitizeGifticon } from '../lib/gifticon'
import { GoogleLogin } from './member/AccountElements'
import { LetterCopy } from './LetterCopy'
import type { CopyAccount } from '../lib/letter-copy'
import post from './Postal.module.css'
import { checkedPage, type PageData } from '../lib/diary'
import { PageCard } from './Diary'
import { Logo } from './Hero'
import { ThemeButton } from './Atmosphere'
import { Postage } from './Postmarks'
import { Typewriter, type Mechanism } from './Typewriter'
import { Button } from './ui/Button'
import { CharacterCount } from './ui/Fields'
import styles from './Letters.module.css'

const SantaDeliveryScene = dynamic(() => import('./SantaDeliveryScene'), { ssr: false })

const bodyLimit = 3000
const spring = { type: 'spring', stiffness: 410, damping: 33 } as const

function PaperTabs<T extends string>({
  label,
  choices,
  selected,
  onSelect,
}: {
  label: string
  choices: readonly { id: T; title: string; count?: number }[]
  selected: T
  onSelect: (id: T) => void
}) {
  const marker = useId()
  const reduce = useReducedMotion()
  return (
    <div className={post.pick} role="group" aria-label={label}>
      {choices.map(({ id, title, count }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === selected}
          onClick={() => id !== selected && onSelect(id)}
        >
          {id === selected && (
            <motion.i aria-hidden layoutId={reduce ? undefined : marker} transition={spring} />
          )}
          {title}
          {count !== undefined && <span>{count}</span>}
        </button>
      ))}
    </div>
  )
}

function Envelope({ small = false, open = false, time }: { small?: boolean; open?: boolean; time?: number }) {
  return (
    <div className={styles.envelope} data-small={small} data-open={open} aria-hidden="true">
      <div className={styles.pocket}>
        <div className={styles.insert} />
        <div className={styles.sides} />
        <div className={styles.bottom} />
        <div className={styles.flap} />
        <div className={styles.seal}>
          <Heart strokeWidth={1.65} />
        </div>
      </div>
      {!small && <Postage time={time} />}
    </div>
  )
}

// A separate mirror locates the last committed character. The browser retains
// its native editing, selection, undo stack and Korean IME composition.
function Writing({
  body,
  onChange,
  disabled,
  hit,
}: {
  hit: Mechanism['strike']
  body: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const mirror = useRef<HTMLDivElement>(null)
  const flash = useRef<HTMLSpanElement>(null)
  const pending = useRef(0)
  const composing = useRef(false)
  useEffect(() => () => cancelAnimationFrame(pending.current), [])

  function strike(command?: 'Enter' | 'Backspace') {
    cancelAnimationFrame(pending.current)
    if (composing.current || disabled) return
    pending.current = requestAnimationFrame(() => {
      const target = input.current,
        measure = mirror.current,
        ink = flash.current
      if (!target || !measure || !ink || composing.current) return
      const before = target.value.slice(0, target.selectionStart)
      const letter = command || Array.from(before).pop()
      if (!letter) return
      if (command === 'Enter' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        hit(letter, 0)
        return
      }
      const mark = document.createElement('span')
      mark.textContent = command ? '\u200b' : letter
      measure.style.width = target.clientWidth + 'px'
      measure.replaceChildren(command ? before : before.slice(0, -letter.length), mark)
      hit(letter, (mark.offsetLeft + mark.offsetWidth) / Math.max(1, target.clientWidth))
      if (command || !letter.trim()) return
      ink.style.left = mark.offsetLeft + 'px'
      ink.style.top = mark.offsetTop - target.scrollTop + 'px'
      ink.textContent = letter
      ink.getAnimations().forEach((animation) => animation.cancel())
      ink.animate(
        [
          { opacity: 0.9, transform: 'translateY(-4px) scale(1.22)', filter: 'blur(1.5px)' },
          { opacity: 0.64, transform: 'translateY(1px) scale(.97)', filter: 'blur(0)', offset: 0.35 },
          { opacity: 0, transform: 'translateY(0) scale(1)' },
        ],
        { duration: 260, easing: 'ease-out' },
      )
      target.animate([{ transform: 'translateY(.8px)' }, { transform: 'none' }], { duration: 126 })
    })
  }

  return (
    <div className={styles.writing}>
      <textarea
        ref={input}
        className={styles.entry}
        aria-label="편지 내용"
        placeholder="문득 떠오르는 장면이 있어"
        aria-required="true"
        maxLength={bodyLimit}
        rows={6}
        required
        readOnly={disabled}
        value={body}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
          strike()
        }}
        onInput={(event) => {
          const native = event.nativeEvent as InputEvent
          if (native.isComposing) return
          if (native.inputType === 'insertText') strike()
          if (native.inputType === 'insertLineBreak') strike('Enter')
          if (native.inputType === 'deleteContentBackward') strike('Backspace')
        }}
      />
      <div className={styles.mirror} aria-hidden="true" ref={mirror} />
      <span className={styles.ink} aria-hidden="true" ref={flash} />
    </div>
  )
}

function ripple(event: PaperEvent<HTMLElement>) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const bounds = event.currentTarget.getBoundingClientRect()
  const drop = event.currentTarget.querySelector<HTMLElement>('[data-ripple]')
  if (!drop) return
  drop.style.left = event.clientX - bounds.left + 'px'
  drop.style.top = event.clientY - bounds.top + 'px'
  drop.getAnimations().forEach((animation) => animation.cancel())
  drop.animate(
    [
      { opacity: 0.48, transform: 'translate(-50%, -50%) scale(.03)' },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1.8)' },
    ],
    { duration: 670, easing: 'ease-out' },
  )
}

type SheetProps = {
  title: string
  children: ReactNode
  signature: ReactNode
  folded?: boolean
  time?: number
}

function LetterSheet({ title, children, signature, folded, time }: SheetProps) {
  return (
    <article className={styles.sheet} onPointerDown={ripple} inert={folded}>
      <div className={styles.heading}>
        <h3>{title}</h3>
        <Postage time={time} />
      </div>
      {children}
      <div className={styles.sign}>{signature}</div>
      <i data-ripple="" className={styles.ripple} aria-hidden="true" />
    </article>
  )
}

type ComposeProps = {
  recipient?: string
  name: string
  defaultText?: string
  defaultFrom?: string
  active?: boolean
  returnLabel?: string
  changeRecipient?: () => void
  onDone?: (id: string, delivery?: number) => void
}

// Align timers to the same minute boundary as the date field. Background
// tabs may miss a tick, so resynchronise when the page comes back into view.
function useMinuteClock(enabled: boolean, offset = 0) {
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    if (!enabled) return
    let timer: number
    function tick() {
      window.clearTimeout(timer)
      if (document.hidden) return
      const time = Date.now() + offset
      setNow(time)
      timer = window.setTimeout(tick, 60_000 - (time % 60_000))
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [enabled, offset])
  return now
}

function koreaTime(ms: number) {
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(ms)
}

function Compose({
  recipient,
  name,
  defaultText = '',
  defaultFrom = '',
  active = true,
  onDone,
  changeRecipient,
  returnLabel = '편지함으로',
}: ComposeProps) {
  const [restart, askRestart] = useState(false)
  const [from, setFrom] = useState(defaultFrom)
  const [body, setBody] = useState(defaultText)
  const [gifticon, setGifticon] = useState<GifticonAttachment | undefined>(undefined)
  const [giftTitle, setGiftTitle] = useState('')
  const [giftBusy, setGiftBusy] = useState(false)
  const giftInputRef = useRef<HTMLInputElement>(null)
  const [phase, step] = useState<'write' | 'check' | 'done'>('write')
  const [busy, setBusy] = useState(false)
  const [error, note] = useState('')
  const preview = recipient === undefined
  const self = recipient === 'self'
  const done = phase === 'done'
  const check = phase === 'check'
  const [timed, schedule] = useState(self)
  const now = useMinuteClock(active && !preview)
  const [date, setDate] = useState(() => defaultDeliveryTime(now))
  const delivery = timed ? deliveryTime(date) : undefined
  const earliest = firstDeliveryTime(now)
  const due = delivery !== undefined && receiptView(delivery, now) === null
  const status = useRef<HTMLHeadingElement>(null)
  const packet = useRef<SealedLetter | null>(null)
  const receiptId = useRef('')
  const sending = useRef(false)
  const machine = useRef<Mechanism>(null)
  const ack = useRef<HTMLHeadingElement>(null)
  const [retrying, retry] = useState(false)
  const expired = !done && !retrying && !busy && due && !!date
  const dateId = useId()
  const reduce = useReducedMotion()
  const unsent = !preview && !done && (!!body.trim() || !!gifticon)
  useEffect(() => {
    if (!unsent) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsent])

  useEffect(() => {
    if (!active) {
      if (done) {
        step('write')
        setDate(defaultDeliveryTime(Date.now()))
        schedule(self)
      }
      return
    }
    const heading = done ? status.current : check ? ack.current : null
    if (heading) {
      heading.focus({ preventScroll: true })
      heading.parentElement?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'instant' : 'smooth' })
    }
  }, [active, check, done, self, reduce])

  async function onPickGifticon(file?: File) {
    if (!file) return
    setGiftBusy(true)
    note('')
    try {
      const cleaned = await sanitizeGifticon(file, { title: giftTitle })
      setGifticon(cleaned)
    } catch (err) {
      note((err as Error).message)
    } finally {
      setGiftBusy(false)
      if (giftInputRef.current) giftInputRef.current.value = ''
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!active || done || sending.current || restart) return
    note('')
    if (preview) {
      step('done')
      return
    }
    if (!body.trim()) return
    if (!packet.current && delivery !== undefined && (!Number.isFinite(delivery) || delivery <= Date.now())) {
      note('미래의 날짜와 시간을 골라 주세요')
      return
    }
    if (!check) {
      step('check')
      return
    }
    sending.current = true
    setBusy(true)
    try {
      const signer = from.trim() || (self ? '그때의 나' : '익명의 친구')
      const attached = gifticon
        ? { ...gifticon, ...(giftTitle.trim() ? { title: giftTitle.trim().slice(0, 60) } : {}) }
        : undefined
      packet.current ??= await prepareLetter(
        recipient,
        { from: signer, body: body.trim(), ...(attached ? { gifticon: attached } : {}) },
        delivery,
      )
      await postLetter(packet.current)
      receiptId.current = packet.current.id
      packet.current = null
      setBody('')
      setFrom('')
      setGifticon(undefined)
      setGiftTitle('')
      retry(false)
      step('done')
    } catch (e) {
      const message = (e as Error).message
      if (packet.current && message.includes('서버에 연결할 수 없어요')) {
        retry(true)
        note('전송을 확인하지 못했어요. 다시 확인해도 한 통만 보내요')
      } else {
        // A definitive refusal after an uncertain retry allows rescheduling.
        // The server checks the packet ID for prior success before the deadline.
        if (message.startsWith('도착 시간이 지났어요')) {
          packet.current = null
          retry(false)
          step('write')
        }
        note(message)
      }
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  // Keep drafts in this unlocked component only while browsing the mailbox.
  if (!active) return null
  return (
    <form className={styles.desk} data-compose={!preview} onSubmit={submit} autoComplete="off">
      {changeRecipient &&
        !check &&
        !done &&
        (restart ? (
          <div className={post.remove} role="group" aria-label="받는 사람 변경 확인">
            <p>받는 사람을 바꾸면 지금 쓴 글은 사라져요</p>
            <Button variant="pill" onClick={() => askRestart(false)}>
              취소
            </Button>
            <Button variant="pill" className="danger" onClick={changeRecipient}>
              지우고 변경
            </Button>
          </div>
        ) : (
          <Button variant="textBtn" onClick={() => (unsent ? askRestart(true) : changeRecipient())}>
            받는 사람 바꾸기
          </Button>
        ))}
      <div className={post.studio} data-complete={done}>
        <div className={styles.parcel} data-folded={done}>
          <LetterSheet
            title={name + '에게'}
            folded={done}
            time={preview ? undefined : (delivery ?? now)}
            signature={
              <>
                <input
                  aria-label="보내는 이름"
                  placeholder={self ? '그때의 나' : '보내는 이름 (비우면 익명)'}
                  autoComplete="off"
                  maxLength={30}
                  value={from}
                  readOnly={busy || check || done}
                  onChange={(event) => setFrom(event.target.value)}
                />
                <CharacterCount as="span" value={body} max={bodyLimit} />
              </>
            }
          >
            {!done && (
              <Writing
                body={body}
                onChange={setBody}
                disabled={busy || check}
                hit={(key, position) => machine.current?.strike(key, position)}
              />
            )}
            {done && <div className={styles.writing} />}
          </LetterSheet>
          {done && (
            <>
              <i className={styles.foldTop} aria-hidden="true" />
              <i className={styles.foldBottom} aria-hidden="true" />
              <Envelope time={preview ? undefined : (delivery ?? now)} />
            </>
          )}
        </div>
        {!done && <Typewriter ref={machine} />}
      </div>
      {done ? (
        <div className={styles.success} role="status">
          {!preview && (
            <SantaDeliveryScene
              mode="dispatch"
              hasGifticon={!!gifticon}
              recipientLabel={self ? '미래의 나에게' : name + '에게'}
              countdownLabel={delivery && !due ? koreaTime(delivery) + ' 도착' : '지금 바로 배달 중'}
            />
          )}
          <h3 ref={status} tabIndex={-1}>
            {preview
              ? '편지를 봉했어요'
              : delivery && !due
                ? '예약한 날에 열 수 있어요'
                : '편지가 도착했어요'}
          </h3>
          {preview ? (
            <Button type="button" variant="pill" onClick={() => step('write')}>
              <MailOpen size={17} /> 편지 다시 펼치기
            </Button>
          ) : (
            <>
              <p>
                {delivery && !due ? (
                  <>
                    <time dateTime={new Date(delivery).toISOString()}>{koreaTime(delivery)} (한국 시간)</time>
                    <br />
                    {self ? '내 편지함' : name + '의 편지함'}에 도착해요
                  </>
                ) : self ? (
                  '받은 편지에서 열어 보세요'
                ) : (
                  name + '에게 마음을 전했어요'
                )}
              </p>
              {onDone && (
                <Button type="button" variant="pill" onClick={() => onDone(receiptId.current, delivery)}>
                  {self ? (due ? '받은 편지 보기' : '도착 예정 보기') : returnLabel}
                </Button>
              )}
            </>
          )}
        </div>
      ) : check ? (
        <motion.div
          className={post.check}
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
        >
          <h3 ref={ack} tabIndex={-1}>
            <LockKeyhole size={19} /> 봉인하기 전에
          </h3>
          <p>
            <strong>{name}에게</strong>
            <br />
            {delivery ? koreaTime(delivery) + ' (한국 시간)' : '지금 바로'}
            {gifticon && (
              <>
                <br />
                <Gift size={14} /> 기프티콘 선물 동봉됨{giftTitle.trim() ? ` · ${giftTitle.trim()}` : ''}
              </>
            )}
          </p>
          <p className={post.warning}>
            {expired
              ? '예약 시각이 지났어요. 도착 시간을 다시 골라 주세요'
              : delivery
                ? '예약하면 수정·취소·삭제할 수 없고 도착한 뒤에만 읽을 수 있어요'
                : '보낸 편지는 취소하거나 수정할 수 없어요'}
          </p>
          <div className={post.buttons}>
            {!retrying && (
              <Button
                type="button"
                disabled={busy}
                variant="pill"
                onClick={() => {
                  step('write')
                  packet.current = null
                  note('')
                }}
              >
                수정하기
              </Button>
            )}
            <Button type="submit" busy={busy} busyLabel="봉인 중" disabled={expired} variant="solid">
              <Send size={16} />
              {retrying ? '접수 다시 확인' : delivery ? '썰매에 싣고 예약하기' : '봉인하고 보내기'}
            </Button>
          </div>
        </motion.div>
      ) : (
        <div className={styles.send}>
          {!preview && (
            <div className={styles.giftBox}>
              <div className={styles.giftHead}>
                <span>
                  <Gift size={16} /> 카카오 기프티콘 선물 동봉 (선택)
                </span>
                <input
                  ref={giftInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => void onPickGifticon(e.target.files?.[0])}
                />
                <Button
                  type="button"
                  variant="pill"
                  disabled={giftBusy || busy}
                  onClick={() => giftInputRef.current?.click()}
                >
                  {giftBusy ? '이미지 정리 중…' : gifticon ? '다른 기프티콘으로 바꾸기' : '기프티콘 이미지 첨부'}
                </Button>
              </div>
              {gifticon ? (
                <div className={styles.giftPreview}>
                  <img src={gifticon.image} alt="첨부된 기프티콘 미리보기" />
                  <div className={styles.giftMeta}>
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="선물 한마디 (예: 따뜻한 라떼 한 잔)"
                      value={giftTitle}
                      onChange={(e) => setGiftTitle(e.target.value)}
                    />
                    <small>메타데이터(EXIF)를 제거한 뒤 편지와 함께 종단간 암호화해 보내요</small>
                    <Button
                      type="button"
                      variant="textBtn"
                      onClick={() => {
                        setGifticon(undefined)
                        setGiftTitle('')
                      }}
                    >
                      <X size={14} /> 첨부 빼기
                    </Button>
                  </div>
                </div>
              ) : (
                <p className={styles.giftHint}>
                  카카오톡에서 구매한 기프티콘 이미지를 첨부하면, 받는 사람이 리본을 풀어 바로 바코드를 스캔할 수 있어요.
                </p>
              )}
            </div>
          )}
          {!preview && (
            <div className={post.when}>
              <div className={post.row}>
                <label htmlFor={timed ? dateId : undefined}>
                  <Clock3 size={17} /> 도착 시간{timed && <small>한국 시간</small>}
                </label>
                {!self && (
                  <PaperTabs
                    label="보내는 시점"
                    choices={[
                      { id: 'now', title: '지금' },
                      { id: 'later', title: '예약' },
                    ]}
                    selected={timed ? 'later' : 'now'}
                    onSelect={(id) => {
                      schedule(id === 'later')
                      note('')
                    }}
                  />
                )}
              </div>
              <fieldset className={post.scheduleBox} disabled={!timed}>
                <AnimatePresence initial={false}>
                  {timed && (
                    <motion.div
                      className={post.schedule}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: reduce ? 0 : 0.22 }}
                    >
                      <SantaDeliveryScene
                        compact
                        mode="cruise"
                        hasGifticon={!!gifticon}
                        recipientLabel={self ? '미래의 나에게 예약' : name + '에게 예약'}
                        countdownLabel={delivery && !expired ? koreaTime(delivery) : undefined}
                      />
                      <input
                        id={dateId}
                        type="datetime-local"
                        required
                        min={earliest}
                        aria-invalid={expired}
                        max="9999-12-31T23:59"
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value)
                          note('')
                        }}
                      />
                      <div className={post.buttons}>
                        {occasions
                          .filter(([, time]) => time >= earliest)
                          .map(([title, time]) => (
                            <motion.button
                              key={time}
                              type="button"
                              aria-pressed={date === time}
                              whileTap={reduce ? undefined : { scale: 0.94 }}
                              transition={spring}
                              onClick={() => {
                                setDate(time)
                                note('')
                              }}
                            >
                              {title}
                            </motion.button>
                          ))}
                      </div>
                      {expired && <small role="alert">지금보다 늦은 시간을 골라 주세요</small>}
                    </motion.div>
                  )}
                </AnimatePresence>
              </fieldset>
            </div>
          )}
          {preview && <small>실제로 보내지 않는 연습용 편지예요</small>}
          <Button type="submit" disabled={restart || expired || (!preview && !body.trim())} variant="solid">
            <MailOpen /> {preview ? '봉투에 넣어 보기' : timed ? '썰매 예약 확인' : '보내기 전 확인'}
          </Button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
export function LetterPaper({
  defaultText = '',
  defaultFrom = '',
}: {
  defaultText?: string
  defaultFrom?: string
}) {
  return <Compose name="친구" defaultText={defaultText} defaultFrom={defaultFrom} />
}

async function loadPage(url: URL) {
  const match = url.pathname.match(/^\/(home|result)\/([\w-]{43})\/?$/)
  if (!match || url.origin !== location.origin || !url.hash)
    throw new Error('친구가 보낸 링크를 끝까지 복사해 주세요')
  const { data, publicKey } = await readShare<PageData>(match[2], url.hash.slice(1))
  return { page: checkedPage(data), publicKey, home: match[1] === 'home' }
}

export function Visitor({
  canSend,
  signedIn = false,
  onJoin,
}: {
  canSend: boolean
  signedIn?: boolean
  onJoin: () => void
}) {
  const [params, setQuery] = usePageQuery()
  const writing = params.get('view') === 'write'
  const wasWriting = useRef(writing)
  useEffect(() => {
    if (wasWriting.current === writing) return
    wasWriting.current = writing
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [writing])
  const [data, set] = useState<Awaited<ReturnType<typeof loadPage>>>()
  const [error, note] = useState('')
  useEffect(() => {
    let current = ''
    function load() {
      const url = new URL(location.href)
      const target = url.pathname + url.hash
      if (current === target) return
      current = target
      set(undefined)
      note('')
      loadPage(url).then(
        (value) => {
          if (current === target) set(value)
        },
        (e) => {
          if (current === target) note(e.message)
        },
      )
    }
    load()
    window.addEventListener('hashchange', load)
    window.addEventListener('popstate', load)
    return () => {
      current = ''
      window.removeEventListener('hashchange', load)
      window.removeEventListener('popstate', load)
    }
  }, [])
  function begin() {
    if (!writing) setQuery({ view: 'write' })
    if (!canSend) onJoin()
  }
  const back = () => setQuery({ view: null })
  const name = data?.page.name.trim() || '친구'
  return (
    <main className={styles.visitor}>
      <div className={styles.brand}>
        <Logo />
        <ThemeButton />
      </div>
      {data ? (
        <>
          {writing ? (
            <Button variant="textBtn" onClick={back}>
              <ArrowLeft size={16} /> 친구의 페이지로
            </Button>
          ) : (
            <PageCard page={data.page} home={data.home} onWrite={() => setQuery({ view: 'write' })} />
          )}
          {canSend && (
            <Compose
              active={writing}
              recipient={data.publicKey}
              name={name}
              onDone={back}
              returnLabel="친구의 페이지로"
            />
          )}
          {((!writing && !data.home) || (writing && !canSend)) && (
            <section className={styles.join}>
              <Envelope />
              {canSend ? (
                <Button variant="solid" onClick={begin}>
                  <Send /> {name}에게 편지 쓰기
                </Button>
              ) : (
                <>
                  <h2>{name}에게 편지 쓰기</h2>
                  {signedIn ? (
                    <Button variant="solid" onClick={begin}>
                      <LockKeyhole /> 잠금 풀고 쓰기
                    </Button>
                  ) : (
                    <GoogleLogin onClick={begin} />
                  )}
                </>
              )}
            </section>
          )}
        </>
      ) : (
        <p role="status">{error || '추억을 열고 있어요'}</p>
      )}
      {!writing && (
        <a className={styles.back} href="/">
          내 2026도 기록하기 <ArrowRight size={18} />
        </a>
      )}
    </main>
  )
}

function Received({ item, account, remove }: {
  item: InboxLetter
  account: CopyAccount | null
  remove: () => Promise<void>
}) {
  const [deleting, setDeleting] = useState(false)
  const [ask, confirmDelete] = useState(false)
  const reduce = useReducedMotion()
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    title.current?.focus()
  }, [])
  return (
    <article className={styles.received}>
      <div className={styles.summary}>
        <Envelope small open />
        <h2 tabIndex={-1} ref={title}>
          {item.from || '익명의 친구'}
        </h2>
        <small>{koreaTime(item.deliverAt ?? item.createdAt)}</small>
      </div>
      <LetterSheet
        title={item.unreadable ? '열 수 없는 편지' : '나에게'}
        time={item.deliverAt ?? item.createdAt}
        signature={<strong>{item.from}</strong>}
      >
        <p className={styles.message}>{item.body}</p>
      </LetterSheet>
      {!ask && <LetterCopy item={item} account={account} className={styles.copy} />}
      {item.deliverAt ? (
        <p className={post.notice}>
          <LockKeyhole size={15} /> 예약으로 도착한 편지
        </p>
      ) : ask ? (
        <motion.div
          className={post.remove}
          role="group"
          aria-label="편지 삭제 확인"
          initial={reduce ? false : { opacity: 0, y: 7 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <p>원본은 되돌릴 수 없어요. 통합 편지함에 저장한 사본은 남아요.</p>
          <Button variant="pill" disabled={deleting} onClick={() => confirmDelete(false)}>
            취소
          </Button>
          <Button
            variant="pill"
            className="danger"
            busy={deleting}
            onClick={async () => {
              setDeleting(true)
              try {
                await remove()
              } finally {
                setDeleting(false)
              }
            }}
          >
            영구 삭제
          </Button>
        </motion.div>
      ) : (
        <Button variant="textBtn" className="danger" onClick={() => confirmDelete(true)}>
          <Trash2 size={15} /> 편지 삭제
        </Button>
      )}
    </article>
  )
}

type Friend = { name: string; publicKey: string }

function Address({ onChoose }: { onChoose: (to: Friend) => void }) {
  const [address, fill] = useState('')
  const [busy, lock] = useState(false)
  const [message, note] = useState('')
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  return (
    <form
      className={styles.address}
      onSubmit={async (event) => {
        event.preventDefault()
        if (busy) return
        lock(true)
        note('')
        try {
          const { page, publicKey } = await loadPage(new URL(address.trim()))
          if (active.current) onChoose({ name: page.name.trim() || '친구', publicKey })
        } catch (e) {
          note(e instanceof TypeError ? '친구의 링크를 확인해 주세요' : (e as Error).message)
        } finally {
          lock(false)
        }
      }}
    >
      <div className={styles.addressHead} aria-hidden="true">
        <span>Adieu Post</span>
        <Postage />
      </div>
      <label>
        친구의 미니홈피 또는 회고 링크
        <input
          type="url"
          required
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          placeholder="친구에게 받은 링크를 붙여 넣어 주세요"
          readOnly={busy}
          value={address}
          onChange={(event) => {
            fill(event.target.value)
            note('')
          }}
        />
      </label>
      {message && <span role="alert">{message}</span>}
      <Button type="submit" variant="solid" disabled={!address.trim()} busy={busy} busyLabel="확인 중">
        편지지 펼치기 <ArrowRight />
      </Button>
    </form>
  )
}

// Derive stable local links without exposing the server's letter IDs.
export async function indexLetter(item: InboxLetter) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('adieu:letter/' + item.id))
  const key = Array.from(new Uint8Array(digest, 0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return { ...item, key }
}

type Mailbox = Omit<Awaited<ReturnType<typeof readMailbox>>, 'letters'> & {
  letters: Awaited<ReturnType<typeof indexLetter>>[]
  observedAt: number
}

function WaitingRoom({
  scheduled,
  onSchedule,
  onHome,
}: {
  scheduled: boolean
  onSchedule: () => void
  onHome: () => void
}) {
  const reduce = useReducedMotion()
  return (
    <div className={styles.waiting}>
      <motion.div
        className={styles.landscape}
        aria-hidden="true"
        initial={reduce ? false : { y: 5, rotate: -2 }}
        animate={{ y: 0, rotate: 0 }}
        whileHover={reduce ? undefined : { y: -3, rotate: 2 }}
        transition={{ type: 'spring', stiffness: 135, damping: 14 }}
      >
        <img src="/atelier/mail.webp" width="320" height="320" alt="" draggable={false} />
        {!reduce &&
          Array.from({ length: 18 }, (_, i) => (
            <i
              key={i}
              style={{
                left: 8 + ((i * 37) % 86) + '%',
                animationDelay: -(i * 0.67) + 's',
                animationDuration: 4 + (i % 5) + 's',
              }}
            />
          ))}
      </motion.div>
      <div className={styles.invite}>
        <h3>{scheduled ? '미래의 나에게, 안녕' : '첫 편지를 기다리고 있어요'}</h3>
        <p>{scheduled ? '아직 도착 예정인 편지가 없어요' : '친구에게 미니홈피를 알려 주세요'}</p>
        <Button variant="pill" onClick={scheduled ? onSchedule : onHome}>
          {scheduled ? '나에게 편지 예약하기' : '미니홈피 열기'} <ArrowRight size={16} />
        </Button>
      </div>
    </div>
  )
}

export function Inbox({ onHome, flush, account }: {
  onHome: () => void
  flush: () => Promise<void>
  account: CopyAccount | null
}) {
  const [params, setQuery] = usePageQuery()
  const view = params.get('view')
  const composing = view === 'self' || view === 'write'
  const scheduled = view === 'scheduled'
  const letter = composing || scheduled ? null : params.get('letter')
  const [mail, set] = useState<Mailbox>()
  const [to, choose] = useState<Friend>()
  const [busy, lock] = useState(true)
  const [message, note] = useState('')
  const [watching, watch] = useState<string[]>([])
  const request = useRef(0)
  const reduce = useReducedMotion()
  const items = mail?.letters ?? []
  const pending = mail?.scheduled ?? []
  const selected = items.find((item) => item.key === letter)
  const now = useMinuteClock(scheduled && !!pending.length, mail ? mail.serverTime - mail.observedAt : 0)
  const arrived = scheduled && items.some((item) => watching.includes(item.id))
  const waiting = !scheduled && pending.some((item) => watching.includes(item.id))
  const box = useRef<HTMLElement>(null)
  const showingDetail = composing || !!letter
  useEffect(() => {
    const node = box.current
    if (node && node.getBoundingClientRect().top < 0) {
      node.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }, [showingDetail, view, letter])
  const refresh = useCallback(async () => {
    const run = ++request.current
    lock(true)
    note('')
    try {
      const inbox = await readMailbox()
      const observedAt = Date.now()
      const indexed = await Promise.all(inbox.letters.map(indexLetter))
      if (run === request.current) set({ ...inbox, letters: indexed, observedAt })
    } catch (e) {
      if (run === request.current) note((e as Error).message)
    } finally {
      if (run === request.current) lock(false)
    }
  }, [])
  useEffect(() => {
    if (!composing) void refresh()
    return () => {
      request.current++
    }
  }, [composing, refresh])
  // Keep the path to the delivered letter visible if the scheduled row
  // disappears while someone is watching it, even with other letters pending.
  useEffect(() => {
    if (!scheduled || !mail?.scheduled.length) return
    watch((ids) => Array.from(new Set([...ids, ...mail.scheduled.map((item) => item.id)])))
  }, [scheduled, mail])
  useEffect(() => {
    if (!mail?.scheduled.length || composing) return
    const elapsed = Math.max(0, Date.now() - mail.observedAt)
    const delay = Math.max(500, mail.scheduled[0].deliverAt - mail.serverTime - elapsed + 300)
    const timer = window.setTimeout(() => void refresh(), Math.min(delay, 2147483647))
    function visible() {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [mail, composing, refresh])
  function show(view: 'self' | 'write' | 'scheduled' | null) {
    watch([])
    setQuery({ view, letter: null })
  }
  function back() {
    show(null)
  }
  return (
    <section ref={box} className={styles.box}>
      {composing || letter ? (
        <div className={post.header}>
          <Button variant="textBtn" onClick={back}>
            <ArrowLeft size={17} /> 편지함으로
          </Button>
          {view === 'write' && !to && <h2>친구에게</h2>}
        </div>
      ) : (
        <div className={post.header}>
          <PaperTabs
            label="편지함"
            selected={scheduled ? 'scheduled' : 'inbox'}
            choices={[
              { id: 'inbox', title: '받은 편지', count: mail && items.length },
              { id: 'scheduled', title: '도착 예정', count: mail && pending.length },
            ]}
            onSelect={(id) => show(id === 'scheduled' ? id : null)}
          />
          <div className={post.buttons}>
            <Button variant="pill" onClick={() => document.dispatchEvent(new Event('mesh:open'))}>
              통합 편지함
            </Button>
            <Button variant="pill" onClick={() => show('self')}>
              <Clock3 /> 미래의 나에게
            </Button>
            <Button variant="solid" onClick={() => show('write')}>
              <Send /> 친구에게 쓰기
            </Button>
          </div>
        </div>
      )}

      <Compose
        active={view === 'self'}
        recipient="self"
        name="미래의 나"
        onDone={(id, delivery) => {
          // The clock may cross the deadline between rendering and clicking.
          watch([id])
          lock(true)
          setQuery(
            { view: delivery ? receiptView(delivery, Date.now()) : null, letter: null },
            { replace: true },
          )
        }}
      />
      {to ? (
        <Compose
          active={view === 'write'}
          name={to.name}
          recipient={to.publicKey}
          changeRecipient={() => choose(undefined)}
          onDone={() => {
            choose(undefined)
            back()
          }}
        />
      ) : (
        view === 'write' && <Address onChoose={choose} />
      )}

      {!composing && (
        <>
          {!letter && (
            <div className={post.tools}>
              <small role="status">
                {busy ? '편지 확인 중' : scheduled ? '한국 시간' : items.length ? '보낸 사람' : ''}
              </small>
              <Button variant="textBtn" onClick={refresh} disabled={busy}>
                <RefreshCw size={15} /> 새로고침
              </Button>
            </div>
          )}
          {message && <p role="alert">{message}</p>}
          {letter ? (
            selected ? (
              <Received
                key={selected.key}
                item={selected}
                account={account}
                remove={async () => {
                  try {
                    await flush()
                    await deleteLetter(selected.id)
                    if (new URLSearchParams(location.search).get('letter') === selected.key) {
                      setQuery({ letter: null }, { replace: true })
                    }
                    await refresh()
                  } catch (e) {
                    note((e as Error).message)
                  }
                }}
              />
            ) : (
              !message && <p role="status">{busy ? '편지를 펼치고 있어요' : '이 편지를 찾지 못했어요'}</p>
            )
          ) : (
            <motion.div
              key={scheduled ? 'scheduled' : 'inbox'}
              initial={reduce ? false : { opacity: 0, x: scheduled ? 14 : -14 }}
              animate={{ opacity: 1, x: 0 }}
              transition={spring}
            >
              {(arrived || waiting) && (
                <motion.div
                  role="status"
                  className={post.arrival}
                  initial={reduce ? false : { opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={spring}
                >
                  <span>{arrived ? '예약 편지가 도착했어요' : '편지를 아직 간직하고 있어요'}</span>
                  <Button variant="pill" onClick={() => show(arrived ? null : 'scheduled')}>
                    {arrived ? '받은 편지 보기' : '도착 예정 보기'} <ArrowRight />
                  </Button>
                </motion.div>
              )}
              {scheduled && pending.length > 0 && (
                <SantaDeliveryScene
                  mode="orbit"
                  hasGifticon
                  recipientLabel={`도착 예정 편지 ${pending.length}통`}
                  countdownLabel={timeRemaining(pending[0].deliverAt, Math.max(now, mail?.serverTime ?? 0))}
                />
              )}
              {scheduled
                ? pending.map((item) => (
                    <div key={item.id} className={post.locked}>
                      <Envelope small />
                      <div>
                        <time dateTime={new Date(item.deliverAt).toISOString()}>
                          {koreaTime(item.deliverAt)}
                        </time>
                        <small>{timeRemaining(item.deliverAt, Math.max(now, mail?.serverTime ?? 0))}</small>
                      </div>
                      <LockKeyhole size={16} aria-label="봉인됨" />
                    </div>
                  ))
                : items.map((item) => (
                    <motion.a
                      className={styles.summary}
                      key={item.key}
                      href={'?letter=' + item.key}
                      whileTap={reduce ? undefined : { scale: 0.985 }}
                      transition={spring}
                      onClick={(event) => {
                        if (
                          event.ctrlKey ||
                          event.metaKey ||
                          event.altKey ||
                          event.shiftKey ||
                          event.button !== 0
                        )
                          return
                        event.preventDefault()
                        setQuery({ letter: item.key, view: null })
                      }}
                    >
                      <Envelope small />
                      <span>
                        {item.from || '익명의 친구'}
                        {item.gifticon && <Gift size={14} className={styles.inlineGift} aria-label="기프티콘 동봉" />}
                      </span>
                      <small>
                        {item.deliverAt && <LockKeyhole size={13} aria-label="예약 편지" />}
                        {new Date(item.deliverAt ?? item.createdAt).toLocaleDateString('ko-KR', {
                          timeZone: 'Asia/Seoul',
                        })}
                      </small>
                      <ChevronRight size={16} aria-hidden />
                    </motion.a>
                  ))}
              {!(scheduled ? pending : items).length && !busy && !message && !arrived && !waiting && (
                <WaitingRoom scheduled={scheduled} onSchedule={() => show('self')} onHome={onHome} />
              )}
            </motion.div>
          )}
        </>
      )}
    </section>
  )
}
