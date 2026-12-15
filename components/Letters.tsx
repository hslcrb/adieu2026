'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent as PaperEvent,
} from 'react'
import { ArrowRight, Heart, MailOpen, RefreshCw, Send, Trash2 } from 'lucide-react'
import { listLetters, deleteLetter, type InboxLetter, readShare, sendLetter } from '../lib/vault'
import { checkedPage, type PageData } from '../lib/diary'
import { PageCard } from './Diary'
import { Logo } from './Hero'
import { ThemeButton } from './Atmosphere'
import Art from './Art'
import { Button } from './ui/Button'
import { CharacterCount } from './ui/Fields'
import styles from './Letters.module.css'

const bodyLimit = 3000

function Postage() {
  return (
    <div className={styles.postage} aria-hidden="true">
      <div className={styles.stamp}>
        <Art id="flower" size={29} />
        <span>2026</span>
      </div>
      <svg className={styles.cancel} viewBox="0 0 124 60" fill="none" stroke="currentColor">
        <path d="M3 19 C20 8 39 33 57 19 M3 26 C20 15 39 40 57 26 M3 33 C20 22 39 47 57 33 M3 40 C20 29 39 54 57 40" />
        <circle cx="86" cy="30" r="26" strokeWidth="1.4" />
        <circle cx="86" cy="30" r="22" strokeDasharray="1 2" />
        <path d="M64 24H108 M64 36H108" />
        <g fill="currentColor" stroke="none" textAnchor="middle" fontWeight="700">
          <text x="86" y="20" fontSize="8">
            ADIEU
          </text>
          <text x="86" y="33" fontSize="9" letterSpacing="1">
            2026
          </text>
          <text x="86" y="46" fontSize="8">
            서울
          </text>
        </g>
      </svg>
    </div>
  )
}

function Envelope({ small = false, open = false }: { small?: boolean; open?: boolean }) {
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
      {!small && <Postage />}
    </div>
  )
}

// A separate mirror locates the last committed character. The browser retains
// its native editing, selection, undo stack and Korean IME composition.
function Writing({
  body,
  onChange,
  disabled,
}: {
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

  function strike() {
    cancelAnimationFrame(pending.current)
    if (composing.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    pending.current = requestAnimationFrame(() => {
      const target = input.current,
        measure = mirror.current,
        ink = flash.current
      if (!target || !measure || !ink || composing.current) return
      const before = target.value.slice(0, target.selectionStart)
      const letter = Array.from(before).pop()
      if (!letter || !letter.trim()) return
      const mark = document.createElement('span')
      mark.textContent = letter
      measure.style.width = target.clientWidth + 'px'
      measure.replaceChildren(before.slice(0, -letter.length), mark)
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
        placeholder="올해 너와 함께한 순간 중에 말이야,"
        aria-required="true"
        maxLength={bodyLimit}
        rows={6}
        required
        readOnly={disabled}
        value={body}
        onChange={(event) => onChange(event.target.value)}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
          strike()
        }}
        onInput={(event) => {
          const native = event.nativeEvent as InputEvent
          if (!native.isComposing && native.inputType === 'insertText') strike()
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
}

function LetterSheet({ title, children, signature, folded }: SheetProps) {
  return (
    <article className={styles.sheet} onPointerDown={ripple} inert={folded}>
      <div className={styles.heading}>
        <h3>{title}</h3>
        <Postage />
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
  onDone?: () => void
}

function Compose({ recipient, name, defaultText = '', defaultFrom = '', onDone }: ComposeProps) {
  const [from, setFrom] = useState(defaultFrom)
  const [body, setBody] = useState(defaultText)
  const [done, finish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, note] = useState('')
  const preview = recipient === undefined
  const status = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (done) status.current?.focus({ preventScroll: true })
  }, [done])

  return (
    <form
      className={styles.desk}
      onSubmit={async (event) => {
        event.preventDefault()
        if (done || busy) return
        if (preview) {
          finish(true)
          return
        }
        if (!body.trim()) return
        setBusy(true)
        note('')
        try {
          await sendLetter(recipient, { from: from.trim() || '익명의 친구', body: body.trim() })
          finish(true)
        } catch (e) {
          note((e as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <div className={styles.parcel} data-folded={done}>
        <LetterSheet
          title={name + '에게'}
          folded={done}
          signature={
            <>
              <input
                aria-label="보내는 이름"
                placeholder="이름을 비워 두면 익명"
                autoComplete="off"
                maxLength={30}
                value={from}
                readOnly={busy || done}
                onChange={(event) => setFrom(event.target.value)}
              />
              <CharacterCount as="span" value={body} max={bodyLimit} />
            </>
          }
        >
          <Writing body={body} onChange={setBody} disabled={busy || done} />
        </LetterSheet>
        {done && (
          <>
            <i className={styles.foldTop} aria-hidden="true" />
            <i className={styles.foldBottom} aria-hidden="true" />
            <Envelope />
          </>
        )}
      </div>
      {done ? (
        <div className={styles.success} role="status">
          <h3 ref={status} tabIndex={-1}>
            {preview ? '마음을 담아 봉인했어요' : '편지가 도착했어요'}
          </h3>
          {preview ? (
            <Button type="button" variant="pill" onClick={() => finish(false)}>
              <MailOpen size={17} /> 편지 다시 펼치기
            </Button>
          ) : (
            <>
              <p>{name}의 편지함에 마음을 전했어요</p>
              {onDone && (
                <Button type="button" variant="pill" onClick={onDone}>
                  내 편지함으로
                </Button>
              )}
            </>
          )}
        </div>
      ) : (
        <div className={styles.send}>
          <small>
            {preview
              ? '연습용 편지예요. 저장하거나 보내지 않아요'
              : '받는 사람의 키로 암호화해요. 보낸 뒤에는 취소할 수 없어요'}
          </small>
          <Button
            type={preview ? 'button' : 'submit'}
            onClick={preview ? () => finish(true) : undefined}
            busy={busy}
            disabled={!preview && !body.trim()}
            variant="solid"
          >
            <Send /> {preview ? '봉투에 넣어 보기' : busy ? '보내는 중' : '편지 보내기'}
          </Button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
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
    throw new Error('주소 끝의 #과 열쇠까지 포함한 전체 링크를 확인해 주세요')
  const { data, publicKey } = await readShare<PageData>(match[2], url.hash.slice(1))
  return { page: checkedPage(data), publicKey }
}

export function Visitor({ canSend, onJoin }: { canSend: boolean; onJoin: () => void }) {
  const [data, set] = useState<Awaited<ReturnType<typeof loadPage>>>()
  const [error, note] = useState('')
  useEffect(() => {
    let active = true
    loadPage(new URL(location.href))
      .then((value) => {
        if (active) set(value)
      })
      .catch((e) => {
        if (active) note(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  return (
    <main className={styles.visitor}>
      <div className={styles.brand}>
        <Logo />
        <ThemeButton />
      </div>
      {data ? (
        <>
          <PageCard page={data.page} />
          {canSend ? (
            <Compose recipient={data.publicKey} name={data.page.name || '친구'} />
          ) : (
            <section className={styles.join}>
              <Envelope />
              <h2>{data.page.name || '친구'}에게 편지 쓰기</h2>
              <p>로그인하면 이곳에 답장을 남길 수 있어요</p>
              <Button type="button" variant="solid" onClick={onJoin}>
                <MailOpen /> 로그인하고 편지 쓰기
              </Button>
            </section>
          )}
        </>
      ) : (
        <p role="status">{error || '추억을 열고 있어요'}</p>
      )}
      <a className={styles.back} href="/">
        내 2026도 기록하기 <ArrowRight size={18} />
      </a>
    </main>
  )
}

function Received({ item, remove }: { item: InboxLetter; remove: () => Promise<void> }) {
  const [open, toggle] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const target = useId()
  return (
    <article className={styles.received}>
      <Button
        className={styles.summary}
        type="button"
        aria-expanded={open}
        aria-controls={target}
        onClick={() => toggle(!open)}
      >
        <Envelope small open={open} />
        <span>{item.from}</span>
        <small>
          {new Date(item.createdAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}
        </small>
      </Button>
      <div id={target} hidden={!open}>
        {open && (
          <>
            <LetterSheet
              title={item.unreadable ? '열 수 없는 편지' : '나에게'}
              signature={<strong>{item.from}</strong>}
            >
              <p className={styles.message}>{item.body}</p>
            </LetterSheet>
            <Button
              type="button"
              variant="textBtn"
              className="danger"
              busy={deleting}
              onClick={async () => {
                if (!confirm('이 편지를 영구히 지울까요?')) return
                setDeleting(true)
                try {
                  await remove()
                } finally {
                  setDeleting(false)
                }
              }}
            >
              <Trash2 size={15} /> 편지 삭제
            </Button>
          </>
        )}
      </div>
    </article>
  )
}

export function Inbox({ onHome, flush }: { onHome: () => void; flush: () => Promise<void> }) {
  const [items, set] = useState<InboxLetter[]>([])
  const [busy, lock] = useState(true)
  const [message, note] = useState('')
  const [compose, write] = useState(false)
  const [address, fill] = useState('')
  const [to, choose] = useState<Awaited<ReturnType<typeof loadPage>>>()
  async function refresh() {
    lock(true)
    note('')
    try {
      set(await listLetters())
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  function back() {
    write(false)
    choose(undefined)
    note('')
  }
  return (
    <section className={styles.box}>
      <div className="spread">
        <h2>{compose ? '편지 쓰기' : '도착한 마음'}</h2>
        {compose ? (
          <Button variant="pill" onClick={back} disabled={busy}>
            편지함으로
          </Button>
        ) : (
          <Button
            variant="pill"
            disabled={busy}
            onClick={() => {
              write(true)
              note('')
            }}
          >
            <Send /> 편지 쓰기
          </Button>
        )}
      </div>
      {compose ? (
        to ? (
          <Compose name={to.page.name || '친구'} recipient={to.publicKey} onDone={back} />
        ) : (
          <form
            onSubmit={async (event) => {
              event.preventDefault()
              if (busy) return
              lock(true)
              note('')
              try {
                choose(await loadPage(new URL(address.trim())))
              } catch (e) {
                note(e instanceof TypeError ? '친구의 전체 링크를 확인해 주세요' : (e as Error).message)
              } finally {
                lock(false)
              }
            }}
            className={styles.address}
          >
            <Envelope />
            <label>
              친구의 미니홈피 또는 회고 링크
              <input
                placeholder="https://adieu2026.rhee.life/home/…"
                type="url"
                required
                autoComplete="off"
                value={address}
                onChange={(event) => fill(event.target.value)}
              />
            </label>
            <Button type="submit" variant="solid" busy={busy} busyLabel="확인하는 중">
              받는 사람 확인
            </Button>
          </form>
        )
      ) : (
        <>
          <div className="spread">
            <small>{busy ? '편지를 불러오고 있어요' : '받은 편지 ' + items.length + '통'}</small>
            <Button variant="textBtn" onClick={refresh} disabled={busy}>
              <RefreshCw size={15} /> 새로고침
            </Button>
          </div>
          {items.length === 0 && !busy && !message && (
            <div className={styles.join}>
              <Envelope />
              <h3>첫 편지를 기다리고 있어요</h3>
              <p>
                미니홈피 링크를 나누면 친구들이
                <br />
                여기에 편지를 남길 수 있어요
              </p>
              <Button variant="solid" onClick={onHome}>
                미니홈피 꾸미기
              </Button>
            </div>
          )}
          <div>
            {items.map((item) => (
              <Received
                key={item.id}
                item={item}
                remove={async () => {
                  try {
                    await flush()
                    await deleteLetter(item.id)
                    await refresh()
                  } catch (e) {
                    note((e as Error).message)
                  }
                }}
              />
            ))}
          </div>
          <small>보내는 이름은 친구가 직접 적은 별명이에요</small>
        </>
      )}
      {message && <span role="alert">{message}</span>}
    </section>
  )
}
