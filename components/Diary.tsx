import { Button, IconButton } from './ui/Button'
import { AppLink } from './ui/AppLink'
import { ChoiceGroup } from './ui/ChoiceGroup'
import { CopyButton } from './ui/CopyButton'
import { PaperSwatches, StickerPalette } from './ui/DiaryControls'
import { FileButton } from './ui/FileButton'
import { CheckField } from './ui/Fields'
import Art from './Art'
import { stickerLabel } from '../lib/stickers'
import { stickerPosition } from '../lib/sticker-placement'
import { useEffect, useId, useState, useRef, type CSSProperties, type PointerEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
import { MiniHome } from './MiniHome'
import type { AvatarControls } from './AvatarUploader'
import styles from './Diary.module.css'
import {
  Camera,
  Eraser,
  Undo2,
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
import {
  type PageData,
  type Editor,
  questions,
  ending,
  themes,
  shrink,
  snapshot,
  checkedPage,
  visibility,
  chooseVisibility,
} from '../lib/diary'
import { readShare, revokeShare, saveShare, shareUrl, type Share } from '../lib/vault'
import { sharedPageMatches } from '../lib/share-preview'
import sharing from './Sharing.module.css'
import { photoStyle, type Panel } from './Hero'

function useStickerTools(marks: PageData['marks'], change: Editor['change']) {
  const canvas = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [selected, select] = useState<number | null>(null)
  const [erased, remember] = useState<{
    before: PageData['marks']
    after: PageData['marks']
    index: number
  }>()
  function reveal() {
    canvas.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' })
  }
  function add(icon: string, i: number) {
    if (marks.length >= 18) return
    const angle = ((i * 29 + marks.length * 7) % 50) - 25
    change({ marks: [...marks, { icon, ...stickerPosition(marks), angle }] })
    select(marks.length)
    reveal()
  }
  function remove(index: number) {
    const after = marks.filter((_, j) => j !== index)
    remember({ before: marks, after, index })
    change({ marks: after })
    select(null)
  }
  // Undo only the most recent erasure, never a subsequent move or new sticker.
  const undo =
    erased?.after === marks
      ? () => {
          change({ marks: erased.before })
          select(erased.index)
          remember(undefined)
          reveal()
        }
      : undefined
  return { canvas, selected, select, add, remove, undo }
}

type StickerTools = ReturnType<typeof useStickerTools>
type CardProps = { page: PageData; edit?: Editor['change']; tools?: StickerTools }

function StickerCanvas({ page: d, edit, tools }: CardProps) {
  const drag = useRef<{ id: number; index: number; dx: number; dy: number } | null>(null)
  const active = tools?.selected != null ? d.marks[tools.selected] : undefined
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !edit || e.pointerId !== drag.current.id) return
    const { index, dx, dy } = drag.current
    const rect = e.currentTarget.getBoundingClientRect()
    const clamp = (x: number) => Math.min(94, Math.max(6, Math.round(100 * x)))
    const x = clamp((e.clientX - rect.left) / rect.width - dx)
    const y = clamp((e.clientY - rect.top) / rect.height - dy)
    if (d.marks[index]?.x === x && d.marks[index]?.y === y) return
    edit({ marks: d.marks.map((m, j) => (j === index ? { ...m, x, y } : m)) })
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerId === drag.current?.id) drag.current = null
  }
  return (
    <div
      className="stickerArea"
      ref={tools?.canvas}
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest('button')) tools?.select(null)
      }}
      onPointerMove={move}
      onLostPointerCapture={release}
      onPointerCancel={release}
      onPointerUp={release}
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
            aria-pressed={tools ? tools.selected === i : undefined}
            onClick={() => tools?.select(i)}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return
              tools?.select(i)
              e.currentTarget.setPointerCapture(e.pointerId)
              const rect = e.currentTarget.parentElement!.getBoundingClientRect()
              drag.current = {
                id: e.pointerId,
                index: i,
                dx: (e.clientX - rect.left) / rect.width - m.x / 100,
                dy: (e.clientY - rect.top) / rect.height - m.y / 100,
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') tools?.select(null)
              if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault()
                if (tools) tools.remove(i)
                else edit({ marks: d.marks.filter((_, j) => j !== i) })
                return
              }
              if (!e.key.startsWith('Arrow')) return
              e.preventDefault()
              tools?.select(i)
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
      {tools && active && (
        <IconButton
          className={styles.peel}
          style={{ left: active.x + '%', top: active.y + '%' }}
          data-side={active.x > 75 ? 'left' : 'right'}
          data-below={active.y < 20}
          label={stickerLabel(active.icon) + ' 스티커 떼기'}
          onClick={() => tools.remove(tools.selected!)}
        >
          <X size={15} />
        </IconButton>
      )}
    </div>
  )
}

function Album({ page, edit, tools, children }: CardProps & { children?: React.ReactNode }) {
  const [params, query] = usePageQuery()
  const selected = page.photos.findIndex((_, i) => String(i + 1) === params.get('photo'))
  const viewing = !!edit && selected >= 0
  const image = selected > 0 && !edit ? { ...page, photos: [page.photos[selected]] } : page
  return (
    <div className={styles.album}>
      {viewing ? (
        <img className={styles.enlarged} src={page.photos[selected]} alt={'내 사진 ' + (selected + 1)} />
      ) : (
        <div className={styles.sheet}>
          <div className={'paper ' + styles.folio} style={{ '--tint': themes[page.theme] } as CSSProperties}>
            <StickerCanvas page={image} edit={edit} tools={tools} />
          </div>
        </div>
      )}
      {(!edit || viewing) && page.photos.length > 1 && (
        <div className={styles.photos} role="group" aria-label="사진 고르기">
          {page.photos.map((photo, i) => (
            <Button
              key={i}
              className={styles.pick}
              aria-label={'사진 ' + (i + 1)}
              aria-pressed={i === Math.max(0, selected)}
              onClick={() => query({ photo: String(i + 1) })}
            >
              <img src={photo} alt="" />
            </Button>
          ))}
        </div>
      )}
      {viewing ? (
        <Button variant="pill" onClick={() => query({ photo: null })}>
          <Pencil size={16} /> 사진첩 편집
        </Button>
      ) : children}
    </div>
  )
}

export function PageCard({
  page: d,
  edit,
  tools,
  home,
  onWrite,
}: CardProps & { home?: boolean; onWrite?: () => void }) {
  if (home && onWrite) return <MiniHome page={d} onWrite={onWrite} photos={<Album page={d} />} />
  return (
    <article className={'paper ' + styles.folio} style={{ '--tint': themes[d.theme] } as CSSProperties}>
      <header>
        <span>Adieu 2026</span>
        <span>{d.name.trim() || '나'}의 한 해</span>
      </header>
      <StickerCanvas page={d} edit={edit} tools={tools} />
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
  async function share() {
    try {
      await navigator.share({ url, title: 'Adieu 2026' })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') show(true)
    }
  }
  return (
    <div className={sharing.links}>
      <div className={sharing.actions}>
        <CopyButton value={url} variant="solid" onFallback={() => show(true)}>
          링크 복사
        </CopyButton>
        {typeof navigator !== 'undefined' && !!navigator.share && (
          <Button variant="pill" onClick={share}>
            <Share2 />
            공유
          </Button>
        )}
        <a className="pill" href={url} target="_blank" rel="noopener noreferrer" title="새 탭에서 열기">
          <Globe />
          열기
        </a>
      </div>
      {manual && (
        <label>
          아래 주소를 길게 누르거나 복사해 주세요
          <input autoFocus value={url} aria-label="공유 주소" readOnly onFocus={(e) => e.target.select()} />
        </label>
      )}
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
                onClick={() =>
                  change({
                    photos: photos.filter((_, j) => i !== j),
                    sharePhotos: photos.length > 1 && diary.sharePhotos,
                    homeSelection: {
                      ...visibility(diary, true),
                      sharePhotos: photos.length > 1 && visibility(diary, true).sharePhotos,
                    },
                  })
                }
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

function StickerEditor({ marks, tools }: { marks: PageData['marks']; tools: StickerTools }) {
  const { selected, add, remove, undo } = tools
  return (
    <div className={styles.stickerTools}>
      <div className="spread">
        <b aria-live="polite">스티커 {marks.length} / 18</b>
        <div>
          <IconButton
            variant="textBtn"
            label="스티커 지우기 취소"
            title="스티커 지우기 취소"
            disabled={!undo}
            onClick={undo}
          >
            <Undo2 size={17} />
          </IconButton>
          <Button
            variant="textBtn"
            disabled={!marks.length}
            onClick={() => remove(selected ?? marks.length - 1)}
          >
            <Eraser size={15} />
            {selected === null || selected === marks.length - 1 ? '마지막 지우기' : '선택 지우기'}
          </Button>
        </div>
      </div>
      <StickerPalette disabled={marks.length >= 18} onPick={add} />
    </div>
  )
}

function SharingFields({
  diary,
  change,
  busy,
  home,
  hasAvatar = false,
}: Editor & { busy: boolean; home: boolean; hasAvatar?: boolean }) {
  const selected = visibility(diary, home)
  return (
    <>
      {diary.answers.map(
        (answer, i) =>
          answer.trim() && (
            <CheckField
              key={i}
              disabled={busy}
              className="check"
              checked={selected.include[i]}
              onChange={(checked) =>
                change(
                  chooseVisibility(diary, home, {
                    include: selected.include.map((v, j) => (j === i ? checked : v)),
                  }),
                )
              }
            >
              <b>{questions[i].label}</b>
              <span>{answer}</span>
            </CheckField>
          ),
      )}
      {home && hasAvatar && (
        <CheckField
          className="check"
          disabled={busy}
          checked={!!selected.shareAvatar}
          onChange={(shareAvatar) => change(chooseVisibility(diary, home, { shareAvatar }))}
        >
          프로필 사진 포함
        </CheckField>
      )}
      {diary.photos.length > 0 && (
        <CheckField
          className="check"
          disabled={busy}
          checked={selected.sharePhotos}
          onChange={(sharePhotos) => change(chooseVisibility(diary, home, { sharePhotos }))}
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

function Preview({ page, edit, tools }: CardProps) {
  const [params, setQuery] = usePageQuery()
  const full = params.get('preview') === 'full'
  const reduced = useReducedMotion()
  const card = useId()
  return (
    <div className={'preview ' + styles.preview} data-full={full} data-sharing={!edit}>
      <div className={styles.sheet} id={card}>
        <PageCard page={page} edit={edit} tools={tools} />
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

type Props = Editor & {
  home: boolean
  open: (p: Panel, query?: string) => void
  flush: () => Promise<void>
  avatar?: AvatarControls
}

type Publication = { link: Share; page: PageData } | { link: Share; error: string }
type SharingProps = Props & { busy: boolean; loading: boolean; lock: (busy: boolean) => void }

function Sharing({ diary, change, home, open, flush, busy, loading, lock, avatar }: SharingProps) {
  const link = home ? diary.home : diary.result
  const url = link && shareUrl(link, home ? '/home' : '/result')
  const preview = snapshot(diary, home, avatar?.url)
  const [published, setPublished] = useState<Publication>()
  const [closing, setClosing] = useState(false)
  const [message, note] = useState('')
  const status = useRef<HTMLDivElement>(null)
  const restoreFocus = useRef(false)
  const current = link && published?.link === link ? published : undefined
  const matches = current && 'page' in current && sharedPageMatches(current.page, preview)
  const count = preview.answers.filter((answer) => answer.trim()).length
  const selection = [
    count && '답변 ' + count + '개',
    preview.avatar && '프로필 사진',
    preview.photos.length && '사진 ' + preview.photos.length + '장',
  ]
    .filter(Boolean)
    .join(' · ')

  // On return, compare the actual published card rather than assuming a
  // private autosave also updated the link. The decryption key stays here.
  useEffect(() => {
    if (!link || current) return
    let cancelled = false
    readShare<PageData>(link.id, link.key)
      .then(({ data }) => {
        if (!cancelled) setPublished({ link, page: checkedPage(data) })
      })
      .catch((error: Error) => {
        if (!cancelled) setPublished({ link, error: error.message })
      })
    return () => {
      cancelled = true
    }
  }, [link, current])

  useEffect(() => {
    if (!busy && restoreFocus.current) {
      restoreFocus.current = false
      status.current?.focus()
    }
  }, [busy])

  async function publish(remove = false) {
    if (busy || loading || (remove && (!link || !closing))) return
    lock(true)
    note('')
    restoreFocus.current = true
    try {
      await flush()
      let saved: Share | undefined
      if (remove && link) {
        await revokeShare(link)
        setPublished(undefined)
      } else {
        saved = await saveShare(preview, link)
        setPublished({ link: saved, page: preview })
      }
      change(home ? { home: saved, homeSelection: visibility(diary, true) } : { result: saved })
      await flush()
      note(remove ? '링크를 닫았어요' : link ? '같은 주소에 새 내용을 담았어요' : '링크가 준비됐어요')
    } catch (error) {
      note((error as Error).message)
    } finally {
      setClosing(false)
      lock(false)
    }
  }

  const state = !link
    ? '링크가 있으면 누구나 볼 수 있어요'
    : !current
      ? '링크를 확인하고 있어요'
      : 'error' in current
        ? current.error
        : matches
          ? '지금 보이는 그대로 공유 중이에요'
          : '아직 링크에는 이전 내용이 보여요'

  return (
    <>
      <div className={styles.sharing}>
        <b>친구에게 보여 줄 기록</b>
        <p>{home ? '프로필, 미니룸, 표지와 스티커는 항상 보여요' : '닉네임, 표지와 스티커는 항상 보여요'}</p>
        <SharingFields
          home={home}
          diary={diary}
          hasAvatar={!!avatar?.url}
          change={(patch) => {
            note('')
            change(patch)
          }}
          busy={busy || closing}
        />
      </div>
      <div className={sharing.publish}>
        <div className={sharing.status} ref={status} role="status" tabIndex={-1}>
          <strong>{selection ? selection + ' 선택' : '선택한 답변과 사진이 없어요'}</strong>
          <span>{busy ? (closing ? '링크를 닫고 있어요' : '링크에 담고 있어요') : message || state}</span>
        </div>
        {closing ? (
          <>
            <p>링크를 닫으면 친구도 더는 열 수 없어요</p>
            <div className={sharing.actions}>
              <Button variant="pill" autoFocus disabled={busy} onClick={() => setClosing(false)}>
                취소
              </Button>
              <Button variant="pill" className="danger" busy={busy} onClick={() => publish(true)}>
                링크 닫기
              </Button>
            </div>
          </>
        ) : !link || (current && 'page' in current && !matches) ? (
          <Button variant="solid" busy={busy} disabled={loading} onClick={() => publish()}>
            <Link2 />
            {link ? '기존 링크에 반영하기' : home ? '미니홈피 열기' : '결과 링크 만들기'}
          </Button>
        ) : matches && url && !busy ? (
          <LinkTools url={url} />
        ) : current && 'error' in current ? (
          <Button variant="pill" disabled={busy} onClick={() => setPublished(undefined)}>
            다시 확인하기
          </Button>
        ) : null}
      </div>
      {!closing && (
        <div className={sharing.actions}>
          {url && !matches && current && 'page' in current && (
            <a className="textBtn" href={url} target="_blank" rel="noopener noreferrer">
              이전 내용 보기
            </a>
          )}
          {link && (
            <Button
              variant="textBtn"
              className="danger"
              onClick={() => setClosing(true)}
              disabled={busy || loading}
            >
              <Unlink size={15} />이 링크 닫기
            </Button>
          )}
          {matches && !busy ? (
            <AppLink className="textBtn" href="/letters?view=self" go={() => open('inbox', '?view=self')}>
              <Mail size={16} />
              미래의 나에게 편지 쓰기
            </AppLink>
          ) : (
            !home && (
              <Button variant="textBtn" onClick={() => open('inbox')} disabled={busy}>
                <Mail size={16} />내 편지함
              </Button>
            )
          )}
        </div>
      )}
    </>
  )
}

function Covers({ diary: d, change }: Editor) {
  return (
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
  )
}

export default function Diary({ diary: d, change, home, open, flush, avatar }: Props) {
  const [params, setQuery] = usePageQuery()
  const tab: Tab = params.get('tab') === 'share' ? 'share' : 'edit'
  const reduced = useReducedMotion()
  const editor = useRef<HTMLDivElement>(null)
  const tools = useStickerTools(d.marks, change)
  const switchTab = (next: Tab) => {
    if (next === tab) return
    tools.select(null)
    setQuery({ tab: next, preview: null })
    note('')
    const node = editor.current
    if (node && node.getBoundingClientRect().top < 0)
      node.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
  }
  const [busy, lock] = useState(false)
  const [message, note] = useState('')
  const [loading, photoBusy] = useState(false)
  const upload = async (file?: File) => {
    if (!file) return
    photoBusy(true)
    note('')
    try {
      // An earlier opt-in never covers a newly uploaded photo.
      const photo = await shrink(file)
      change({
        photos: [...d.photos, photo],
        sharePhotos: false,
        homeSelection: { ...visibility(d, true), sharePhotos: false },
      })
    } catch (e) {
      note((e as Error).message)
    } finally {
      photoBusy(false)
    }
  }
  const share = (
    <Sharing
      diary={d}
      change={change}
      home={home}
      open={open}
      flush={flush}
      busy={busy}
      loading={loading}
      lock={lock}
      avatar={avatar}
    />
  )
  const photoTools = (
    <>
      <StickerEditor marks={d.marks} tools={tools} />
      <div className={styles.paperRow}>
        <b>종이 색</b>
        <PaperSwatches value={d.theme} onChange={(theme) => change({ theme })} />
      </div>
      <PhotoEditor diary={d} change={change} loading={loading} upload={upload} />
      <Covers diary={d} change={change} />
    </>
  )
  if (home)
    return (
      <MiniHome
        page={d}
        onWrite={() => open('inbox')}
        owner={{
          change,
          review: () => open('review'),
          invite: share,
          sending: busy || loading,
          preview: snapshot(d, true, avatar?.url),
          avatar,
        }}
        photos={
          <Album page={d} edit={change} tools={tools}>
            <div className={'editing ' + styles.tools}>
              {photoTools}
              {message && (
                <div className="notice" role="status">
                  {message}
                </div>
              )}
            </div>
          </Album>
        }
      />
    )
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
            {photoTools}
            <label>
              닉네임
              <input
                maxLength={20}
                value={d.name}
                placeholder="친구들이 부르는 이름"
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <div className={styles.actions}>
              <Button variant="pill" onClick={() => open('review')}>
                <NotebookPen />
                {d.answers.some((answer) => answer.trim()) ? '회고 수정하기' : '회고 쓰기'}
              </Button>
              <Button variant="solid" onClick={() => switchTab('share')}>
                <Share2 />
                친구와 나누기
              </Button>
            </div>
            <Button variant="textBtn" onClick={() => open('home')}>
              미니홈피 꾸미기
            </Button>
          </>
        ) : (
          share
        )}
        {message && (
          <div className="notice" role="status">
            {message}
          </div>
        )}
      </motion.aside>
      <Preview
        key={'preview-' + tab}
        page={tab === 'edit' ? { ...d, bio: '' } : snapshot(d)}
        edit={tab === 'edit' ? change : undefined}
        tools={tab === 'edit' ? tools : undefined}
      />
    </div>
  )
}
