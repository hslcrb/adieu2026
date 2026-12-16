import { Button, IconButton } from './ui/Button'
import { ChoiceGroup } from './ui/ChoiceGroup'
import { CopyButton } from './ui/CopyButton'
import { PaperSwatches, StickerPalette } from './ui/DiaryControls'
import { FileButton } from './ui/FileButton'
import { CheckField } from './ui/Fields'
import Art from './Art'
import { stickerLabel } from '../lib/stickers'
import { useId, useState, useRef, type CSSProperties, type PointerEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
import styles from './Diary.module.css'
import {
  Camera,
  Eraser,
  Globe,
  Link2,
  Mail,
  NotebookPen,
  Share2,
  Unlink,
  X,
  Pencil,
  ChevronDown,
} from 'lucide-react'
import { type PageData, type Editor, questions, ending, themes, shrink, snapshot } from '../lib/diary'
import { revokeShare, saveShare, shareUrl } from '../lib/vault'
import { photoStyle, type Panel } from './Hero'

type CardProps = { page: PageData; edit?: Editor['change'] }

function StickerCanvas({ page: d, edit }: CardProps) {
  const drag = useRef<{ index: number; dx: number; dy: number } | null>(null)
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !edit) return
    const { index, dx, dy } = drag.current
    const rect = e.currentTarget.getBoundingClientRect()
    const clamp = (x: number) => Math.min(94, Math.max(6, Math.round(100 * x)))
    const x = clamp((e.clientX - rect.left) / rect.width - dx)
    const y = clamp((e.clientY - rect.top) / rect.height - dy)
    edit({ marks: d.marks.map((m, j) => (j === index ? { ...m, x, y } : m)) })
  }
  return (
    <div
      className="stickerArea"
      onPointerMove={move}
      onLostPointerCapture={() => (drag.current = null)}
      onPointerUp={() => (drag.current = null)}
    >
      <div className="instant">
        {d.photos.length ? (
          <img src={d.photos[0]} alt="올해의 대표 사진" />
        ) : (
          <div className="film" style={photoStyle(d.cover)} />
        )}
        <span>my favorite moment</span>
      </div>
      {d.marks.map((m, i) => {
        const style = { left: m.x + '%', top: m.y + '%', rotate: m.angle + 'deg' }
        return edit ? (
          <Button
            className="mark"
            style={style}
            key={i}
            aria-label={stickerLabel(m.icon) + ' 스티커, 방향키로 이동, Delete로 지우기'}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              const rect = e.currentTarget.parentElement!.getBoundingClientRect()
              drag.current = {
                index: i,
                dx: (e.clientX - rect.left) / rect.width - m.x / 100,
                dy: (e.clientY - rect.top) / rect.height - m.y / 100,
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Delete' || e.key === 'Backspace')
                edit({ marks: d.marks.filter((_, j) => j !== i) })
              if (!e.key.startsWith('Arrow')) return
              e.preventDefault()
              const clamp = (n: number) => Math.min(94, Math.max(6, n))
              edit({
                marks: d.marks.map((s, j) =>
                  j === i
                    ? {
                        ...s,
                        x: clamp(s.x + (e.key === 'ArrowLeft' ? -3 : e.key === 'ArrowRight' ? 3 : 0)),
                        y: clamp(s.y + (e.key === 'ArrowUp' ? -3 : e.key === 'ArrowDown' ? 3 : 0)),
                      }
                    : s,
                ),
              })
            }}
          >
            <Art id={m.icon} size={53} />
          </Button>
        ) : (
          <span className="mark" key={i} style={style}>
            <Art id={m.icon} size={53} />
          </span>
        )
      })}
    </div>
  )
}

export function PageCard({ page: d, edit }: CardProps) {
  return (
    <article className="paper" style={{ '--tint': themes[d.theme] } as CSSProperties}>
      <header>
        <span>Adieu 2026</span>
        <span>{d.name.trim() || '나'}의 한 해</span>
      </header>
      <StickerCanvas page={d} edit={edit} />
      {d.bio && <div className="bio">{d.bio}</div>}
      {d.answers[0]?.trim() && (
        <h2>
          2026년, 나에겐
          <br />
          <strong>{d.answers[0].trim()}</strong>
          {ending(d.answers[0])}
        </h2>
      )}
      {d.answers.slice(1).map((a, i) =>
        a.trim() ? (
          <section className="memory" key={i}>
            <b>
              <Art id="star" size={18} decorative /> {questions[i + 1].label}
            </b>
            <p>{a}</p>
          </section>
        ) : null,
      )}
      {d.photos.length > 1 && (
        <div className="extra">
          {d.photos.slice(1).map((photo, i) => (
            <img key={i} src={photo} alt={'추억 사진 ' + (i + 2)} />
          ))}
        </div>
      )}
      <div className="signoff">
        with love, {d.name.trim() || 'me'} <Art id="heart" size={24} decorative />
      </div>
    </article>
  )
}

export function LinkTools({ url }: { url: string }) {
  const [manual, show] = useState(false)
  return (
    <div className="links">
      <div className="pills">
        <CopyButton value={url} onFallback={() => show(true)}>
          링크 복사
        </CopyButton>
        {typeof navigator !== 'undefined' && !!navigator.share && (
          <Button
            variant="pill"
            onClick={() => navigator.share({ url, title: 'Adieu 2026' }).catch(() => {})}
          >
            <Share2 />
            공유
          </Button>
        )}
        <a className="pill" href={url} target="_blank" rel="noreferrer">
          <Globe />
          열기
        </a>
      </div>
      {manual && <input aria-label="공유 주소" value={url} readOnly onFocus={(e) => e.target.select()} />}
    </div>
  )
}

function PhotoEditor({
  diary,
  change,
  loading,
  upload,
}: Editor & {
  loading: boolean
  upload: (file: File) => void
}) {
  const { photos } = diary
  return (
    <div>
      <div className="spread">
        <b>내 사진 {photos.length} / 4</b>
        {photos.length < 4 && (
          <FileButton
            className="upload"
            accept="image/jpeg,image/webp,image/png,image/avif"
            busy={loading}
            onFile={upload}
          >
            <Camera size={17} />
            {loading ? '읽는 중' : '사진 추가'}
          </FileButton>
        )}
      </div>
      {photos.length > 0 && (
        <div className={styles.photos} role="group" aria-label="대표 사진">
          {photos.map((photo, i) => (
            <div key={i}>
              <Button
                className={styles.pick}
                disabled={loading}
                aria-pressed={i === 0}
                aria-label={'사진 ' + (i + 1) + ' 대표로 지정'}
                onClick={() => {
                  if (i) change({ photos: [photo, ...photos.filter((_, j) => i !== j)] })
                }}
              >
                <img src={photo} alt="" />
                {i === 0 && <span>대표</span>}
              </Button>
              <IconButton
                label={'사진 ' + (i + 1) + ' 삭제'}
                disabled={loading}
                className={styles.remove}
                onClick={() => change({ photos: photos.filter((_, j) => i !== j) })}
              >
                <X size={14} />
              </IconButton>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StickerEditor({ diary: { marks }, change }: Editor) {
  function add(icon: string, i: number) {
    const x = 12 + ((i * 19 + marks.length * 3) % 76)
    const y = 12 + ((i * 37 + marks.length * 9) % 76)
    const angle = ((i * 29) % 50) - 25
    change({ marks: [...marks, { icon, x, y, angle }] })
  }
  return (
    <div>
      <div className="spread">
        <b>스티커 {marks.length} / 18</b>
        <Button
          variant="textBtn"
          disabled={!marks.length}
          onClick={() => change({ marks: marks.slice(0, -1) })}
        >
          <Eraser size={15} />
          마지막 지우기
        </Button>
      </div>
      <StickerPalette disabled={marks.length >= 18} onPick={add} />
    </div>
  )
}

function SharingFields({ diary, change, busy }: Editor & { busy: boolean }) {
  return (
    <>
      {diary.answers.map(
        (answer, i) =>
          answer.trim() && (
            <CheckField
              key={i}
              disabled={busy}
              className="check"
              checked={diary.include[i]}
              onChange={(checked) =>
                change({ include: diary.include.map((v, j) => (j === i ? checked : v)) })
              }
            >
              <b>{questions[i].label}</b>
              <span>{answer}</span>
            </CheckField>
          ),
      )}
      {diary.photos.length > 0 && (
        <CheckField
          className="check"
          disabled={busy}
          checked={diary.sharePhotos}
          onChange={(sharePhotos) => change({ sharePhotos })}
        >
          내 사진 {diary.photos.length}장 포함
        </CheckField>
      )}
    </>
  )
}

type Tab = 'edit' | 'share'

function EditorTabs({ tab, switchTab, busy }: { tab: Tab; switchTab: (next: Tab) => void; busy: boolean }) {
  const marker = useId()
  const reduced = useReducedMotion()
  const tabs = [
    { value: 'edit', Icon: Pencil, label: '꾸미기' },
    { value: 'share', Icon: Share2, label: '공유' },
  ] as const
  return (
    <div className={styles.toolbar}>
      <ChoiceGroup<Tab>
        label="작업 선택"
        className={styles.tabs}
        value={tab}
        disabled={busy}
        onChange={switchTab}
        options={tabs.map(({ value, Icon, label }) => ({
          value,
          content: (
            <>
              {tab === value && (
                <motion.span
                  aria-hidden
                  layoutId={reduced ? undefined : marker}
                  transition={{ type: 'spring', stiffness: 455, damping: 31 }}
                  className={styles.active}
                />
              )}
              <Icon size={16} /> {label}
            </>
          ),
        }))}
      />
    </div>
  )
}

function Preview({ page, edit }: CardProps) {
  const [params, setQuery] = usePageQuery()
  const full = params.get('preview') === 'full'
  const reduced = useReducedMotion()
  const card = useId()
  return (
    <div className={'preview ' + styles.preview} data-full={full}>
      <div className={styles.sheet} id={card}>
        <PageCard page={page} edit={edit} />
        <Button
          variant="textBtn"
          className={styles.expand}
          aria-expanded={full}
          aria-controls={card}
          onClick={() => setQuery({ preview: full ? null : 'full' })}
        >
          {full ? '접기' : edit ? '전체 펼치기' : '공유할 내용 보기'}
          <motion.span animate={{ rotate: full ? 180 : 0 }} transition={{ duration: reduced ? 0 : 0.18 }}>
            <ChevronDown size={16} />
          </motion.span>
        </Button>
      </div>
    </div>
  )
}

type Props = Editor & { home: boolean; open: (p: Panel) => void; flush: () => Promise<void> }
export default function Diary({ diary: d, change, home, open, flush }: Props) {
  const [params, setQuery] = usePageQuery()
  const tab: Tab = params.get('tab') === 'share' ? 'share' : 'edit'
  const reduced = useReducedMotion()
  const editor = useRef<HTMLDivElement>(null)
  const switchTab = (next: Tab) => {
    if (next === tab) return
    setQuery({ tab: next, preview: null })
    note('')
    const node = editor.current
    if (node && node.getBoundingClientRect().top < 0)
      node.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
  }
  const [busy, lock] = useState(false)
  const [message, note] = useState('')
  const [loading, photoBusy] = useState(false)
  const link = home ? d.home : d.result
  const publish = async (remove = false) => {
    if (busy || loading) return
    if (remove && (!link || !confirm('이 링크를 닫을까요? 이전에 받은 친구도 다시 열 수 없어요'))) return
    lock(true)
    note('')
    try {
      await flush()
      if (remove) await revokeShare(link!)
      const saved = remove ? undefined : await saveShare(snapshot(d, home), link)
      change(home ? { home: saved } : { result: saved })
      await flush()
      note(remove ? '링크를 닫았어요' : link ? '같은 주소에 새 내용을 담았어요' : '링크가 준비됐어요')
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
    }
  }
  const upload = async (file?: File) => {
    if (!file) return
    photoBusy(true)
    note('')
    try {
      change({ photos: [...d.photos, await shrink(file)] })
    } catch (e) {
      note((e as Error).message)
    } finally {
      photoBusy(false)
    }
  }
  return (
    <div className={'editor ' + styles.editor} ref={editor}>
      <EditorTabs tab={tab} switchTab={switchTab} busy={busy} />
      <motion.aside
        key={tab}
        className={'editing ' + styles.tools}
        initial={reduced ? false : { opacity: 0, x: tab === 'edit' ? -12 : 12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ type: 'spring', stiffness: 430, damping: 33 }}
      >
        {tab === 'edit' ? (
          <>
            <label>
              닉네임
              <input
                maxLength={20}
                value={d.name}
                placeholder="친구들이 부르는 이름"
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            {home && (
              <label>
                대문에 걸어 둘 한마디
                <textarea
                  rows={2}
                  value={d.bio}
                  maxLength={160}
                  placeholder="여기까지 와 줘서 고마워"
                  onChange={(e) => change({ bio: e.target.value })}
                />
              </label>
            )}
            <div>
              <b>종이 색</b>
              <PaperSwatches value={d.theme} onChange={(theme) => change({ theme })} />
            </div>
            <div>
              <b>{d.photos.length ? '사진을 뺄 때 쓸 표지' : '표지'}</b>
              <div className="covers">
                {Array.from({ length: 16 }, (_, i) => (
                  <Button
                    key={i}
                    className="film"
                    style={photoStyle(i)}
                    onClick={() => change({ cover: i })}
                    aria-label={'사진 ' + (i + 1)}
                    aria-pressed={i === d.cover}
                  />
                ))}
              </div>
            </div>
            <PhotoEditor diary={d} change={change} loading={loading} upload={upload} />
            <StickerEditor diary={d} change={change} />
            <Button variant="pill" onClick={() => open('review')}>
              <NotebookPen />
              {d.answers.some((answer) => answer.trim()) ? '회고 수정하기' : '회고 쓰기'}
            </Button>
            <Button variant="solid" onClick={() => switchTab('share')}>
              <Share2 />
              친구와 나누기
            </Button>
            <Button variant="textBtn" onClick={() => open(home ? 'diary' : 'home')}>
              {home ? '다이어리로 가기' : '미니홈피 꾸미기'}
            </Button>
          </>
        ) : (
          <>
            <div className={styles.sharing}>
              <b>친구에게 보여 줄 기록</b>
              <p>닉네임, 표지, 스티커{home ? '와 대문 글' : ''}는 항상 보여요</p>
              <SharingFields diary={d} change={change} busy={busy} />
            </div>
            <p className={styles.privacy}>링크가 있으면 누구나 볼 수 있고, 회원은 편지도 보낼 수 있어요</p>
            <Button variant="solid" busy={busy} disabled={loading} onClick={() => publish()}>
              <Link2 />
              {busy ? '처리 중' : link ? '기존 링크에 반영하기' : home ? '미니홈피 열기' : '결과 링크 만들기'}
            </Button>
            {link && (
              <>
                <LinkTools url={shareUrl(link, home ? '/home' : '/result')} />
                <Button variant="textBtn" className="danger" onClick={() => publish(true)} disabled={busy}>
                  <Unlink size={15} />이 링크 닫기
                </Button>
              </>
            )}
            <Button variant="textBtn" onClick={() => open('inbox')}>
              <Mail size={16} />내 편지함
            </Button>
          </>
        )}
        {message && (
          <div className="notice" role="status">
            {message}
          </div>
        )}
      </motion.aside>
      <Preview
        key={'preview-' + tab}
        page={tab === 'edit' ? { ...d, bio: home ? d.bio : '' } : snapshot(d, home)}
        edit={tab === 'edit' ? change : undefined}
      />
    </div>
  )
}
