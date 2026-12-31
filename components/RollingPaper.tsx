'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bell,
  Flame,
  Heart,
  Layers,
  Mail,
  MessageCircle,
  PenLine,
  Plus,
  RefreshCw,
  Reply,
  Send,
  Snowflake,
  Star,
  Trash2,
} from 'lucide-react'
import {
  ClosedRollingRoomError,
  createRollingRoom,
  postRollingNote,
  readRollingRoom,
  revokeRollingRoom,
  rollingUrl,
  rollingFonts,
  type RollingFont,
  type RollingNote,
  type RollingPaperTheme,
  type RollingRoomState,
} from '../lib/rolling'
import type { Diary, RollingRoomRef } from '../lib/diary'
import { inkOnlyBody, type RollingInk } from '../lib/rolling-ink'
import { RollingInkImage, RollingInkPad } from './RollingInk'
import { CopyButton } from './ui/CopyButton'
import { Button } from './ui/Button'
import styles from './RollingPaper.module.css'

const paperTints = [
  { name: '상아지', bg: '#fbf6ea', ink: '#26211c', tape: 'rgba(205, 174, 128, 0.55)' },
  { name: '살구지', bg: '#fae9df', ink: '#2e1f1a', tape: 'rgba(218, 152, 129, 0.52)' },
  { name: '설화지', bg: '#eef4fa', ink: '#1b2938', tape: 'rgba(138, 170, 206, 0.52)' },
  { name: '솔잎지', bg: '#ebf4ee', ink: '#1a2e23', tape: 'rgba(132, 178, 150, 0.52)' },
  { name: '등불지', bg: '#fcf2d4', ink: '#2b2214', tape: 'rgba(214, 180, 102, 0.54)' },
  { name: '장미지', bg: '#f7e9ee', ink: '#2f1c24', tape: 'rgba(196, 138, 159, 0.5)' },
] as const

const canvasThemes: { id: RollingPaperTheme; label: string }[] = [
  { id: 'cream', label: '겨울 한지' },
  { id: 'midnight', label: '별밤 먹지' },
  { id: 'pine', label: '전나무 숲' },
  { id: 'rosewood', label: '난로 벽돌' },
]

const seals = Object.entries({ 별: Star, 눈송이: Snowflake, 편지: Mail, 촛불: Flame, 하트: Heart, 종: Bell })

function NoteMessage({ note }: { note: RollingNote }) {
  return (
    <>
      {note.ink && <RollingInkImage ink={note.ink} label={`${note.author}의 손글씨`} />}
      {(!note.ink || note.body !== inkOnlyBody) && <p className={styles.noteBody} data-note-font={note.font}>{note.body}</p>}
    </>
  )
}

function Snow() {
  return <span className={styles.snow} aria-hidden="true" />
}

function formatShortTime(ts: number) {
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts))
}

type GuestProps = {
  roomId: string
  roomKey: string
  defaultAuthor?: string
  isOwner?: boolean
  onRevoke?: () => Promise<void>
}

export function RollingRoomCanvas({ roomId, roomKey, defaultAuthor = '', isOwner = false, onRevoke }: GuestProps) {
  const [room, setRoom] = useState<RollingRoomState | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [mode, setMode] = useState<'board' | 'thread'>('board')

  const [author, setAuthor] = useState(defaultAuthor)
  const [body, setBody] = useState('')
  const [writingMode, setWritingMode] = useState<'text' | 'ink'>('text')
  const [ink, setInk] = useState<RollingInk>([])
  const [font, setFont] = useState<RollingFont>('gaegu')
  const [paper, setPaper] = useState(0)
  const [sticker, setSticker] = useState<string>('별')
  const [replyTo, setReplyTo] = useState<RollingNote | null>(null)
  const [sending, setSending] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [loadError, setLoadError] = useState('')
  const latestRead = useRef(0)
  const [revoking, setRevoking] = useState(false)
  const threadEndRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLFormElement>(null)
  const hasMessage = writingMode === 'ink' ? ink.length > 0 : body.trim().length > 0

  function reply(note: RollingNote) {
    setReplyTo(note)
    composerRef.current?.focus()
  }

  const refresh = useCallback(
    async (silent = false) => {
      const request = ++latestRead.current
      if (!silent) setSyncing(true)
      try {
        const next = await readRollingRoom(roomId, roomKey)
        if (request !== latestRead.current) return
        setRoom(next)
        setLoadError('')
      } catch (e) {
        if (request !== latestRead.current) return
        if (e instanceof ClosedRollingRoomError) setRoom(null)
        setLoadError((e as Error).message)
      } finally {
        if (request === latestRead.current) {
          setLoading(false)
          setSyncing(false)
        }
      }
    },
    [roomId, roomKey],
  )

  useEffect(() => {
    setLoading(true)
    void refresh()
    return () => {
      latestRead.current++
    }
  }, [refresh])

  const hasRoom = !!room
  useEffect(() => {
    if (!hasRoom) return
    let cancelled = false
    let timer: number
    const schedule = () => {
      window.clearTimeout(timer)
      if (!cancelled && !document.hidden) timer = window.setTimeout(poll, 5500)
    }
    async function poll() {
      await refresh(true)
      schedule()
    }
    const wake = () => {
      window.clearTimeout(timer)
      if (!document.hidden) void poll()
    }
    schedule()
    document.addEventListener('visibilitychange', wake)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [hasRoom, refresh])

  const shareHref = useMemo(() => {
    if (typeof window === 'undefined') return ''
    return rollingUrl(roomId, roomKey)
  }, [roomId, roomKey])

  async function submitNote(e: React.FormEvent) {
    e.preventDefault()
    if (!hasMessage || !author.trim() || sending) return
    setSending(true)
    setError('')
    try {
      const idx = room?.notes.length ?? 0
      const tilt = ((idx * 7) % 9) - 4
      const col = idx % 3
      const row = Math.floor(idx / 3)
      const x = Math.min(88, Math.max(12, 18 + col * 31 + ((idx * 13) % 9) - 4))
      const y = Math.min(88, Math.max(12, 16 + row * 22))
      await postRollingNote(roomId, roomKey, {
        author: author.trim(),
        body: body.trim() || inkOnlyBody,
        ...(font !== 'gaegu' ? { font } : {}),
        ...(writingMode === 'ink' ? { ink } : {}),
        paper,
        tilt,
        x,
        y,
        sticker,
        ...(replyTo ? { replyTo: replyTo.author } : {}),
      })
      setBody('')
      setInk([])
      setReplyTo(null)
      await refresh(true)
      if (mode === 'thread') {
        requestAnimationFrame(() => threadEndRef.current?.scrollIntoView())
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return (
      <div className={styles.loading}>
        <p>종이를 펼치는 중이에요…</p>
      </div>
    )
  }

  if (!room) {
    return (
      <div className={styles.emptyBox}>
        <h2>롤링페이퍼를 열 수 없어요</h2>
        <p role="alert">{roomKey ? loadError : '친구가 보낸 링크를 끝까지 복사해 주세요.'}</p>
        {roomKey && <Button variant="pill" disabled={syncing} onClick={() => void refresh()}>다시 열기</Button>}
        <a className="pill" href="/">아듀 우체국으로</a>
      </div>
    )
  }

  const canvas = (
    <section className={styles.sheet} data-canvas={room.meta.theme}>
      <div className={styles.clip} aria-hidden="true" />
      <header className={styles.sheetHead}>
        <div>
          <p className={styles.eyebrow}>
            {room.meta.host}의 롤링페이퍼 <span aria-hidden="true">/</span> 쪽지 {room.notes.length}장
          </p>
          <h1>{room.meta.title}</h1>
          <p className={styles.prompt}>{room.meta.prompt}</p>
        </div>
        <div className={styles.sheetTools}>
          <div className={styles.modeSwitch} role="group" aria-label="보기 방식">
            <button type="button" aria-pressed={mode === 'board'} onClick={() => setMode('board')}>
              <Layers size={15} /> 종이 모아보기
            </button>
            <button type="button" aria-pressed={mode === 'thread'} onClick={() => setMode('thread')}>
              <MessageCircle size={15} /> 실시간 대화
            </button>
          </div>
          <CopyButton value={shareHref} onFallback={() => setShowInvite(true)}>
            초대 링크 복사
          </CopyButton>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="새로고침"
            title="새 쪽지 확인"
            onClick={() => void refresh(false)}
          >
            <RefreshCw size={15} className={syncing ? styles.spin : undefined} />
          </button>
          {isOwner && onRevoke && (
            <button
              type="button"
              className={styles.iconBtnDanger}
              aria-label="롤링페이퍼 닫기"
              title="이 롤링페이퍼 닫기"
              disabled={revoking}
              onClick={() => {
                if (!window.confirm('이 롤링페이퍼를 닫고 모든 쪽지를 영구 삭제할까요?')) return
                setRevoking(true)
                void onRevoke().catch((e: Error) => setError(e.message)).finally(() => setRevoking(false))
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </header>

      {showInvite && (
        <div className={styles.inviteFallback}>
          <label>
            아래 주소 전체를 복사해 친구에게 보내 주세요.
            <input aria-label="초대 주소" readOnly autoFocus value={shareHref} onFocus={e => e.target.select()} />
          </label>
          <Button variant="pill" onClick={() => setShowInvite(false)}>닫기</Button>
        </div>
      )}
      {loadError && <p className={styles.error} role="alert">{loadError}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {mode === 'board' ? (
        <div className={styles.board} aria-label="롤링페이퍼 보드">
          {room.notes.length === 0 ? (
            <div className={styles.blankSheet}>
              <Snowflake size={28} aria-hidden="true" />
              <p>첫 쪽지를 기다리고 있어요.</p>
              <button type="button" className={styles.replyBtn} onClick={() => composerRef.current?.focus()}>
                <PenLine size={15} /> 첫 쪽지 쓰기
              </button>
            </div>
          ) : (
            room.notes.map((note) => {
              const tint = paperTints[note.paper % paperTints.length]
              const [seal, Seal] = seals.find(([name]) => name === note.sticker) ?? ['별', Star]
              return (
                <article
                  key={note.id}
                  className={styles.noteCard}
                  style={{
                    backgroundColor: tint.bg,
                    color: tint.ink,
                    rotate: `${note.tilt * 0.55}deg`,
                  }}
                >
                  <span className={styles.tape} style={{ backgroundColor: tint.tape }} aria-hidden="true" />
                  <div className={styles.noteTop}>
                    <Seal className={styles.noteSeal} size={19} role="img" aria-label={seal} />
                    <time>{formatShortTime(note.createdAt)}</time>
                  </div>
                  {note.replyTo && <p className={styles.replyTag}>@{note.replyTo}에게</p>}
                  <NoteMessage note={note} />
                  <footer className={styles.noteFoot}>
                    <strong>— {note.author}</strong>
                    <button
                      type="button"
                      className={styles.replyBtn}
                      onClick={() => reply(note)}
                    >
                      <Reply size={13} /> 답장
                    </button>
                  </footer>
                </article>
              )
            })
          )}
        </div>
      ) : (
        <div className={styles.thread} aria-label="실시간 롤링페이퍼 대화">
          {room.notes.length === 0 ? (
            <div className={styles.blankSheet}>
              <p>아직 대화가 없어요.</p>
            </div>
          ) : (
            room.notes.map((note) => {
              const tint = paperTints[note.paper % paperTints.length]
              return (
                <article
                  key={note.id}
                  className={styles.threadItem}
                  style={{ backgroundColor: tint.bg, color: tint.ink }}
                >
                  <div className={styles.threadHead}>
                    <strong>{note.author}</strong>
                    <span>{note.sticker || '별'}</span>
                    <time>{formatShortTime(note.createdAt)}</time>
                    <button type="button" className={styles.replyBtn} onClick={() => reply(note)}>
                      <Reply size={13} /> 답장
                    </button>
                  </div>
                  {note.replyTo && <p className={styles.replyTag}>@{note.replyTo}에게 이어 쓰기</p>}
                  <NoteMessage note={note} />
                </article>
              )
            })
          )}
          <div ref={threadEndRef} />
        </div>
      )}

      <form
        ref={composerRef}
        tabIndex={-1}
        aria-label="내 쪽지 쓰기"
        className={styles.composer}
        style={{ backgroundColor: paperTints[paper].bg, color: paperTints[paper].ink }}
        onSubmit={submitNote}
      >
        <div className={styles.composerHead}>
          <h2>내 쪽지 쓰기</h2>
          <div className={styles.modeSwitch} role="group" aria-label="쪽지 쓰는 방법">
            <button type="button" aria-pressed={writingMode === 'text'} disabled={sending} onClick={() => setWritingMode('text')}>타이핑</button>
            <button type="button" aria-pressed={writingMode === 'ink'} disabled={sending} onClick={() => setWritingMode('ink')}>
              <PenLine size={14} /> 손으로 쓰기
            </button>
          </div>
        </div>
        {replyTo && (
          <div className={styles.replyBanner}>
            <span>
              <strong>@{replyTo.author}</strong>의 쪽지에 이어 쓰는 중
            </span>
            <button type="button" onClick={() => setReplyTo(null)}>
              취소
            </button>
          </div>
        )}
        <div className={styles.composerMeta}>
          <input
            type="text"
            className={styles.authorInput}
            aria-label="내 이름 또는 별명"
            placeholder="내 이름 또는 별명"
            maxLength={32}
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            required
          />
          <div className={styles.swatches} role="group" aria-label="종이 색">
            {paperTints.map((t, i) => (
              <button
                key={t.name}
                type="button"
                className={styles.swatch}
                aria-label={t.name}
                title={t.name}
                aria-pressed={paper === i}
                style={{ backgroundColor: t.bg }}
                onClick={() => setPaper(i)}
              />
            ))}
          </div>
          <div className={styles.sealPicker} role="group" aria-label="인장 선택">
            {seals.map(([name, Seal]) => (
              <button
                key={name}
                type="button"
                className={styles.sealBtn}
                aria-label={name}
                title={name}
                aria-pressed={sticker === name}
                onClick={() => setSticker(name)}
              >
                <Seal size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        {writingMode === 'ink' && <RollingInkPad ink={ink} onChange={setInk} disabled={sending} />}
        <div className={styles.fonts} role="group" aria-label="쪽지 글꼴">
          <span>글꼴</span>
          {(Object.keys(rollingFonts) as RollingFont[]).map((key) => (
            <button
              key={key}
              type="button"
              data-note-font={key}
              aria-pressed={font === key}
              onClick={() => setFont(key)}
              disabled={sending}
            >
              {rollingFonts[key]}
            </button>
          ))}
        </div>
        <div className={styles.composerRow}>
          <textarea
            className={styles.bodyInput}
            data-note-font={font}
            rows={2}
            maxLength={800}
            aria-label={writingMode === 'ink' ? '손글씨 내용을 글로 덧붙이기' : '쪽지 내용'}
            placeholder={writingMode === 'ink' ? '손글씨 내용을 글로 덧붙일 수 있어요 (선택)' : '올해 꼭 전하고 싶었던 말을 적어 보세요.'}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            disabled={sending}
            required={writingMode === 'text'}
          />
          <Button variant="solid" type="submit" disabled={sending || !hasMessage || !author.trim()}>
            <Send size={15} /> {sending ? '붙이는 중' : '종이에 붙이기'}
          </Button>
        </div>
      </form>
    </section>
  )

  return (
    <div className={styles.winterDesk}>
      <Snow />
      {canvas}
    </div>
  )
}

type StudioProps = {
  diary: Diary
  change: (patch: Partial<Diary>) => void
}

export default function RollingPaperStudio({ diary, change }: StudioProps) {
  const rooms = diary.rollingRooms ?? []
  const [selectedId, setSelectedId] = useState<string>(rooms[0]?.id ?? '')
  const [creating, setCreating] = useState(rooms.length === 0)
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [theme, setTheme] = useState<RollingPaperTheme>('cream')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const activeRoom: RollingRoomRef | undefined =
    rooms.find((r) => r.id === selectedId) ?? rooms[0]

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const created = await createRollingRoom({
        title: title.trim() || '우리들의 2026 롤링페이퍼',
        prompt: prompt.trim() || '올해 고마웠던 순간이나 새해 인사를 남겨 주세요',
        host: diary.name || '아듀 우체국',
        theme,
      })
      const nextRooms = [created, ...rooms]
      change({ rollingRooms: nextRooms })
      setSelectedId(created.id)
      setTitle('')
      setPrompt('')
      setCreating(false)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function handleRevoke(room: RollingRoomRef) {
    await revokeRollingRoom(room.id, room.key)
    const remaining = rooms.filter((r) => r.id !== room.id)
    change({ rollingRooms: remaining })
    setSelectedId(remaining[0]?.id ?? '')
    if (remaining.length === 0) setCreating(true)
  }

  return (
    <div className={`${styles.winterDesk} ${styles.studio}`}>
      {creating && <Snow />}
      <aside className={styles.rail}>
        <div className={styles.railHead}>
          <h2>롤링페이퍼</h2>
          <Button variant="pill" onClick={() => setCreating((v) => !v)}>
            <Plus size={15} /> 새 종이
          </Button>
        </div>
        <p className={styles.railDesc}>
          아듀 초대 링크가 있으면 로그인 없이 쪽지를 읽고 쓸 수 있어요. 함께 쓸 친구에게만 보내 주세요.
        </p>
        {rooms.length > 0 && (
          <ul className={styles.roomList}>
            {rooms.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className={styles.roomItem}
                  aria-current={activeRoom?.id === r.id && !creating ? 'true' : undefined}
                  onClick={() => {
                    setSelectedId(r.id)
                    setCreating(false)
                  }}
                >
                  <strong>{r.title}</strong>
                  <span>{formatShortTime(r.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      <div className={styles.main}>
        {creating || !activeRoom ? (
          <form className={`${styles.sheet} ${styles.createCard}`} data-canvas={theme} onSubmit={handleCreate}>
            <div className={styles.clip} aria-hidden="true" />
            <div className={styles.creationIntro}>
              <div>
                <h3>누구와 함께 쓸까요?</h3>
                <p>제목과 질문을 적으면 초대 링크가 생겨요.</p>
              </div>
              <div className={styles.paperSample} aria-hidden="true">
                <span>내년에도 같이<br />바다 보러 가자!</span><Heart size={22} />
              </div>
            </div>
            <label className={styles.field}>
              <span>종이 제목</span>
              <input
                type="text"
                maxLength={60}
                placeholder="예: 2026 겨울, 우리 팀에게"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className={styles.field}>
              <span>친구들에게 건넬 질문</span>
              <input
                type="text"
                maxLength={160}
                placeholder="예: 올해 가장 기억에 남는 장면 하나만 적어 줘"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>
            <div className={styles.field}>
              <span>종이 질감</span>
              <div className={styles.themePills}>
                {canvasThemes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={theme === t.id}
                    onClick={() => setTheme(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <div className={styles.createActions}>
              <Button variant="solid" type="submit" disabled={busy}>
                {busy ? '펼치는 중…' : '새 롤링페이퍼 만들기'}
              </Button>
              {rooms.length > 0 && (
                <Button variant="textBtn" type="button" onClick={() => setCreating(false)}>
                  취소
                </Button>
              )}
            </div>
          </form>
        ) : (
          <RollingRoomCanvas
            key={activeRoom.id}
            roomId={activeRoom.id}
            roomKey={activeRoom.key}
            defaultAuthor={diary.name}
            isOwner
            onRevoke={() => handleRevoke(activeRoom)}
          />
        )}
      </div>
    </div>
  )
}
