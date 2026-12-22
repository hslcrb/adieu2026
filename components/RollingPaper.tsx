'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Check,
  Copy,
  Layers,
  MessageCircle,
  Plus,
  RefreshCw,
  Reply,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  createRollingRoom,
  postRollingNote,
  readRollingRoom,
  revokeRollingRoom,
  rollingUrl,
  type RollingNote,
  type RollingPaperTheme,
  type RollingRoomState,
} from '../lib/rolling'
import type { Diary, RollingRoomRef } from '../lib/diary'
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

const seals = ['별', '눈송이', '편지', '촛불', '하트', '종'] as const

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
  const [paper, setPaper] = useState(0)
  const [sticker, setSticker] = useState<string>('별')
  const [replyTo, setReplyTo] = useState<RollingNote | null>(null)
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const threadEndRef = useRef<HTMLDivElement>(null)

  const refresh = useCallback(
    async (silent = false) => {
      if (!silent) setSyncing(true)
      try {
        const next = await readRollingRoom(roomId, roomKey)
        setRoom(next)
        setError('')
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setLoading(false)
        setSyncing(false)
      }
    },
    [roomId, roomKey],
  )

  useEffect(() => {
    setLoading(true)
    void refresh(false)
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh(true)
    }, 5500)
    return () => window.clearInterval(id)
  }, [refresh])

  const shareHref = useMemo(() => {
    if (typeof window === 'undefined') return ''
    return rollingUrl(roomId, roomKey)
  }, [roomId, roomKey])

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(shareHref)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('주소를 복사하지 못했어요. 주소창에서 직접 복사해 주세요')
    }
  }

  async function submitNote(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim() || !author.trim() || sending) return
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
        body: body.trim(),
        paper,
        tilt,
        x,
        y,
        sticker,
        ...(replyTo ? { replyTo: replyTo.author } : {}),
      })
      setBody('')
      setReplyTo(null)
      await refresh(true)
      if (mode === 'thread') {
        requestAnimationFrame(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }))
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
        <p>{error || '주소가 잘못되었거나 이미 닫힌 방이에요'}</p>
      </div>
    )
  }

  return (
    <section className={styles.sheet} data-canvas={room.meta.theme}>
      <header className={styles.sheetHead}>
        <div>
          <p className={styles.eyebrow}>
            E2EE 공동 필사지 · {room.meta.host}의 초대 · {room.notes.length}장의 쪽지
          </p>
          <h1>{room.meta.title}</h1>
          <p className={styles.prompt}>{room.meta.prompt}</p>
        </div>
        <div className={styles.sheetTools}>
          <div className={styles.modeSwitch} role="group" aria-label="보기 방식">
            <button type="button" aria-pressed={mode === 'board'} onClick={() => setMode('board')}>
              <Layers size={15} /> 필사지 보드
            </button>
            <button type="button" aria-pressed={mode === 'thread'} onClick={() => setMode('thread')}>
              <MessageCircle size={15} /> 실시간 대화
            </button>
          </div>
          <Button variant="pill" onClick={copyInvite}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? '초대 링크 복사됨' : '친구에게 돌리기'}
          </Button>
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
                void onRevoke().finally(() => setRevoking(false))
              }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </header>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {mode === 'board' ? (
        <div className={styles.board} aria-label="롤링페이퍼 보드">
          {room.notes.length === 0 ? (
            <div className={styles.blankSheet}>
              <Sparkles size={22} />
              <p>아직 첫 쪽지가 놓이지 않았어요. 아래에서 첫 문장을 남겨 보세요.</p>
            </div>
          ) : (
            room.notes.map((note, idx) => {
              const tint = paperTints[note.paper % paperTints.length]
              return (
                <motion.article
                  key={note.id}
                  className={styles.noteCard}
                  initial={{ opacity: 0, y: 14, rotate: note.tilt * 0.6 }}
                  animate={{ opacity: 1, y: 0, rotate: note.tilt * 0.65 }}
                  whileHover={{ y: -6, rotate: 0, scale: 1.02 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24, delay: Math.min(idx * 0.02, 0.25) }}
                  style={{
                    backgroundColor: tint.bg,
                    color: tint.ink,
                  }}
                >
                  <span className={styles.tape} style={{ backgroundColor: tint.tape }} aria-hidden="true" />
                  <div className={styles.noteTop}>
                    <span className={styles.noteSeal}>{note.sticker || '별'}</span>
                    <time>{formatShortTime(note.createdAt)}</time>
                  </div>
                  {note.replyTo && <p className={styles.replyTag}>@{note.replyTo}에게</p>}
                  <p className={styles.noteBody}>{note.body}</p>
                  <footer className={styles.noteFoot}>
                    <strong>{note.author}</strong>
                    <button
                      type="button"
                      className={styles.replyBtn}
                      onClick={() => setReplyTo(note)}
                    >
                      <Reply size={13} /> 답장
                    </button>
                  </footer>
                </motion.article>
              )
            })
          )}
        </div>
      ) : (
        <div className={styles.thread} aria-label="실시간 롤링페이퍼 대화">
          {room.notes.length === 0 ? (
            <div className={styles.blankSheet}>
              <p>첫 인사를 건네며 2026년 이야기를 시작해 보세요.</p>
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
                    <button type="button" className={styles.replyBtn} onClick={() => setReplyTo(note)}>
                      <Reply size={13} /> 답장
                    </button>
                  </div>
                  {note.replyTo && <p className={styles.replyTag}>@{note.replyTo}에게 이어 쓰기</p>}
                  <p className={styles.noteBody}>{note.body}</p>
                </article>
              )
            })
          )}
          <div ref={threadEndRef} />
        </div>
      )}

      <form className={styles.composer} onSubmit={submitNote}>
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
                aria-pressed={paper === i}
                style={{ backgroundColor: t.bg }}
                onClick={() => setPaper(i)}
              />
            ))}
          </div>
          <div className={styles.sealPicker} role="group" aria-label="인장 선택">
            {seals.map((s) => (
              <button
                key={s}
                type="button"
                className={styles.sealBtn}
                aria-pressed={sticker === s}
                onClick={() => setSticker(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.composerRow}>
          <textarea
            className={styles.bodyInput}
            rows={2}
            maxLength={800}
            placeholder="서로에게 남길 2026년의 한 문장을 적어 종이에 붙여 보세요"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
          />
          <Button variant="solid" type="submit" disabled={sending || !body.trim() || !author.trim()}>
            <Send size={15} /> {sending ? '붙이는 중' : '종이에 붙이기'}
          </Button>
        </div>
      </form>
    </section>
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
    <div className={styles.studio}>
      <aside className={styles.rail}>
        <div className={styles.railHead}>
          <h2>롤링페이퍼</h2>
          <Button variant="pill" onClick={() => setCreating((v) => !v)}>
            <Plus size={15} /> 새 필사지
          </Button>
        </div>
        <p className={styles.railDesc}>
          링크를 받은 친구들과 종이 한 장을 돌려쓰며 실시간으로 마음을 모아요. 모든 쪽지는 열쇠가 담긴 링크 안에서만 복호화됩니다.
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
          <form className={styles.createCard} onSubmit={handleCreate}>
            <p className={styles.eyebrow}>새 롤링페이퍼 펼치기</p>
            <h3>함께 돌려쓸 종이를 준비해요</h3>
            <label className={styles.field}>
              <span>필사지 제목</span>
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
