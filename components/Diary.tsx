import Art from './Art'
import { stickerLabel } from '../lib/stickers'
import { useState, useRef, type CSSProperties, type PointerEvent } from 'react'
import {
  Camera,
  Check,
  Copy,
  Eraser,
  Globe,
  Link2,
  Mail,
  NotebookPen,
  Share2,
  Unlink,
  X,
  Pencil,
  Eye,
} from 'lucide-react'
import {
  type PageData,
  type Editor,
  stickers,
  questions,
  ending,
  themes,
  shrink,
  snapshot,
} from '../lib/diary'
import { revokeShare, saveShare, shareUrl } from '../lib/vault'
import { photoStyle, type Panel } from './Hero'

export function PageCard({ page: d, edit }: { page: PageData; edit?: Editor['change'] }) {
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
    <article className="paper" style={{ '--tint': themes[d.theme] } as CSSProperties}>
      <header>
        <span>Adieu 2026</span>
        <span>{d.name.trim() || '나'}의 한 해</span>
      </header>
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
            <button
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
            </button>
          ) : (
            <span className="mark" key={i} style={style}>
              <Art id={m.icon} size={53} />
            </span>
          )
        })}
      </div>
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
  const [copied, note] = useState(false)
  const [manual, show] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      note(true)
      setTimeout(() => note(false), 2400)
    } catch {
      show(true)
    }
  }
  return (
    <div className="links">
      <div className="pills">
        <button type="button" className="pill" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? '복사했어요' : '링크 복사'}
        </button>
        {typeof navigator !== 'undefined' && !!navigator.share && (
          <button
            className="pill"
            onClick={() => navigator.share({ url, title: 'Adieu 2026' }).catch(() => {})}
          >
            <Share2 />
            공유
          </button>
        )}
        <a className="pill" href={url} target="_blank" rel="noreferrer">
          <Globe />
          열기
        </a>
      </div>
      {manual && (
        <input aria-label="공유 주소" value={url} readOnly onFocus={(e) => e.target.select()} />
      )}
    </div>
  )
}

type Props = Editor & { home: boolean; open: (p: Panel) => void; flush: () => Promise<void> }
export default function Diary({ diary: d, change, home, open, flush }: Props) {
  const [tab, switchTab] = useState<'edit' | 'share'>('edit')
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
    <div className="editor">
      <aside className="editing">
        <div className="modes">
          <button aria-pressed={tab === 'edit'} onClick={() => switchTab('edit')}>
            <Pencil />
            꾸미기
          </button>
          <button aria-pressed={tab === 'share'} onClick={() => switchTab('share')}>
            <Eye />
            공유 미리보기
          </button>
        </div>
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
              <div className="pills">
                {themes.map((c, i) => (
                  <button
                    aria-label={['버터', '분홍', '라벤더', '민트', '하늘'][i]}
                    aria-pressed={d.theme === i}
                    key={i}
                    className="swatch"
                    style={{ background: c }}
                    onClick={() => change({ theme: i })}
                  >
                    {d.theme === i && <Check size={17} />}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <b>기본 표지</b>
              <div className="covers">
                {Array.from({ length: 16 }, (_, i) => (
                  <button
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
            <div>
              <div className="spread">
                <b>내 사진 {d.photos.length} / 4</b>
                {d.photos.length < 4 && (
                  <label className="upload">
                    <Camera size={17} />
                    {loading ? '읽는 중' : '사진 추가'}
                    <input
                      type="file"
                      accept="image/jpeg,image/webp,image/png,image/avif"
                      disabled={loading}
                      onChange={(e) => {
                        void upload(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                )}
              </div>
              {d.photos.length > 0 && (
                <>
                  <div className="photos">
                    {d.photos.map((p, i) => (
                      <div key={i}>
                        <img src={p} alt={'추억 ' + (i + 1)} />
                        <button
                          aria-label="사진 삭제"
                          onClick={() => change({ photos: d.photos.filter((_, j) => i !== j) })}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <small>첫 사진이 기본 표지 위에 놓여요</small>
                </>
              )}
            </div>
            <div>
              <div className="spread">
                <b>스티커</b>
                <button
                  className="textBtn"
                  disabled={!d.marks.length}
                  onClick={() => change({ marks: d.marks.slice(0, -1) })}
                >
                  <Eraser size={15} />
                  마지막 지우기
                </button>
              </div>
              <div className="stickers">
                {stickers.map((icon, i) => (
                  <button
                    key={icon}
                    disabled={d.marks.length >= 18}
                    onClick={() =>
                      change({
                        marks: [
                          ...d.marks,
                          {
                            icon,
                            x: 12 + ((i * 19 + d.marks.length * 3) % 76),
                            y: 12 + ((i * 37 + d.marks.length * 9) % 76),
                            angle: ((i * 29) % 50) - 25,
                          },
                        ],
                      })
                    }
                  >
                    <Art id={icon} size={34} />
                  </button>
                ))}
              </div>
              <small>붙인 스티커를 끌어서 옮겨 보세요</small>
            </div>
            <button className="pill" onClick={() => open('review')}>
              <NotebookPen />
              회고 쓰기 · 수정
            </button>
            <button className="solid" onClick={() => switchTab('share')}>
              <Share2 />
              친구와 나누기
            </button>
            <button className="textBtn" onClick={() => open(home ? 'diary' : 'home')}>
              {home ? '다이어리로 가기' : '미니홈피 꾸미기'}
            </button>
          </>
        ) : (
          <>
            <div>
              <b>어디까지 보여 줄까요?</b>
              <p>
                이름과 표지, 스티커{home ? '와 대문 글' : ''}는 함께 보여요. 아래에서 선택한 기록만
                추가할게요
              </p>
            </div>
            {d.answers.map(
              (a, i) =>
                a.trim() && (
                  <label key={i} className="check">
                    <input
                      type="checkbox"
                      checked={d.include[i]}
                      onChange={() => change({ include: d.include.map((v, j) => (j === i ? !v : v)) })}
                    />
                    <b>{questions[i].label}</b>
                    <span>{a}</span>
                  </label>
                ),
            )}
            {d.photos.length > 0 && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={d.sharePhotos}
                  onChange={(e) => change({ sharePhotos: e.target.checked })}
                />
                내 사진 {d.photos.length}장 포함
              </label>
            )}
            <p className="notice">
              전체 링크를 가진 사람은 누구나 이 페이지를 읽을 수 있고, 회원은 편지도 보낼 수 있어요.
              답변이나 사진을 바꿨다면 링크를 업데이트해 주세요
            </p>
            <button className="solid" disabled={busy || loading} onClick={() => publish()}>
              <Link2 />
              {busy
                ? '처리 중'
                : link
                  ? '같은 링크 업데이트'
                  : home
                    ? '미니홈피 열기'
                    : '결과 링크 만들기'}
            </button>
            {link && (
              <>
                <LinkTools url={shareUrl(link, home ? '/home' : '/result')} />
                <button className="textBtn danger" onClick={() => publish(true)} disabled={busy}>
                  <Unlink size={15} />이 링크 닫기
                </button>
              </>
            )}
            <button className="textBtn" onClick={() => open('inbox')}>
              <Mail size={16} />내 편지함
            </button>
          </>
        )}
        {message && (
          <div className="notice" role="status">
            {message}
          </div>
        )}
      </aside>
      <div className="preview">
        <PageCard
          page={tab === 'edit' ? { ...d, bio: home ? d.bio : '' } : snapshot(d, home)}
          edit={tab === 'edit' ? change : undefined}
        />
      </div>
    </div>
  )
}
