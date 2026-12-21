import { type ReactNode, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronRight, Images, Mail, NotebookPen, Paintbrush, Pencil, X } from 'lucide-react'
import { defaultRoom, roomLabels } from '../lib/miniroom'
import { ending, questions, type Editor, type PageData } from '../lib/diary'
import { usePageQuery } from '../lib/use-page-query'
import { photoStyle } from './Hero'
import { AvatarUploader, type AvatarControls } from './AvatarUploader'
import { RoomChoices, MiniRoom } from './MiniRoom'
import { RoomMusic, useRoomMusic } from './RoomMusic'
import { Button, IconButton } from './ui/Button'
import css from './MiniHome.module.css'

const tabs = {
  room: '미니룸',
  album: '사진첩',
  year: '회고',
  profile: '프로필 편집',
  decorate: '방 꾸미기',
  share: '친구 초대',
}
type Tab = keyof typeof tabs
type Owner = {
  change: Editor['change']
  review: () => void
  invite: ReactNode
  sending: boolean
  preview: PageData
  avatar?: AvatarControls
}
type Props = {
  owner?: Owner
  page: PageData
  photos: ReactNode
  onWrite: () => void
}

function Annual({ page, owner }: { page: PageData; owner?: Owner }) {
  return (
    <section className={css.annual}>
      {page.answers[0]?.trim() && (
        <p>
          2026년, 나에겐 <em>{page.answers[0]}</em>
          {ending(page.answers[0])}
        </p>
      )}
      {page.answers.slice(1).map(
        (answer, i) =>
          answer.trim() && (
            <section key={i}>
              <h4>{questions[i + 1].title}</h4>
              <p>{answer}</p>
            </section>
          ),
      )}
      {!page.answers.some((value) => value.trim()) && (
        <p>{owner ? '어떤 순간을 오래 간직하고 싶나요?' : '아직 꺼내 놓은 이야기가 없어요'}</p>
      )}
      {owner && (
        <Button variant="pill" onClick={owner.review}>
          <NotebookPen size={16} />
          회고 쓰러 가기
        </Button>
      )}
    </section>
  )
}

export function MiniHome({ page, owner, photos, onWrite }: Props) {
  const [params, setQuery] = usePageQuery()
  const holder = useRef<HTMLElement>(null)
  const reduce = useReducedMotion()
  const candidate = params.get('room') || (params.get('tab') === 'share' ? 'share' : 'room')
  const primary: Tab[] = ['room', 'album', 'year']
  const navigation: Tab[] = owner ? [...primary, 'share'] : primary
  const tab: Tab =
    Object.hasOwn(tabs, candidate) && (owner || primary.includes(candidate as Tab))
      ? (candidate as Tab)
      : 'room'
  const room = page.room ?? defaultRoom
  const profile = tab === 'share' && owner ? owner.preview : page
  const music = useRoomMusic(room.song)
  const busy = owner?.sending
  const inRoom = tab === 'room' || tab === 'decorate'
  const name = profile.name.trim() || (owner ? '나' : '친구')
  const portrait =
    tab === 'share' && owner
      ? profile.avatar || profile.photos[0]
      : owner?.avatar?.url || profile.avatar || profile.photos[0]
  const labels = roomLabels(room)
  function go(view: Tab) {
    if (tab === view || busy) return
    setQuery({ room: view, tab: null, preview: null, photo: null })
    requestAnimationFrame(() => {
      const root = holder.current
      if (!root) return
      root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
      if (root.getBoundingClientRect().top < 0)
        root.scrollIntoView({ block: 'start', behavior: reduce ? 'instant' : 'smooth' })
    })
  }
  return (
    <article ref={holder} className={css.cover} aria-label={name + '의 미니홈피'}>
      <div className={css.binding}>
        <aside className={css.profile}>
          <div className={css.portrait}>
            {portrait ? (
              <img src={portrait} alt={name + '의 프로필 사진'} />
            ) : (
              <div className="film" role="img" aria-label="프로필 표지" style={photoStyle(profile.cover)} />
            )}
          </div>
          <div className={css.identity}>
            <div>
              <strong>{name}</strong>
              {owner && (
                <IconButton
                  label={tab === 'profile' ? '프로필 편집 마치기' : '프로필 편집'}
                  onClick={() => go(tab === 'profile' ? 'room' : 'profile')}
                  disabled={busy}
                >
                  {tab === 'profile' ? <X size={15} /> : <Pencil size={14} />}
                </IconButton>
              )}
            </div>
            <p className={css.mood}>
              <i data-mood={room.mood} />
              오늘은 {labels.기분}
            </p>
          </div>
          {(profile.bio.trim() || owner) && (
            <p className={css.bio}>{profile.bio.trim() || '오늘도 들러 줘서 고마워'}</p>
          )}
          <RoomMusic {...music} />
          <Button className={css.mail} onClick={onWrite} disabled={busy}>
            <Mail size={17} />
            {owner ? '내 편지함' : '편지 쓰기'}
            <ChevronRight size={14} />
          </Button>
        </aside>
        <div className={css.spine} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <section className={css.leaf}>
          <nav className={css.bookmarks} aria-label="미니홈피 메뉴">
            {navigation.map((id) => (
              <button
                key={id}
                type="button"
                disabled={busy}
                onClick={() => go(id)}
                aria-current={
                  id === tab || (id === 'room' && (tab === 'decorate' || tab === 'profile'))
                    ? 'page'
                    : undefined
                }
              >
                {tabs[id]}
              </button>
            ))}
          </nav>
          <div className={css.title}>
            <h2 tabIndex={-1}>{tab === 'room' ? name + '의 미니룸' : tabs[tab]}</h2>
            {owner && inRoom && (
              <Button className={css.tweak} onClick={() => go(tab === 'room' ? 'decorate' : 'room')}>
                {tab === 'room' ? (
                  <>
                    <Paintbrush size={15} />방 꾸미기
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    완료
                  </>
                )}
              </Button>
            )}
            {tab === 'album' && (
              <small>
                <Images size={14} />
                {page.photos.length || 1}장
              </small>
            )}
            {tab === 'year' && <small>ADIEU · 2026</small>}
            {tab === 'share' && <small>MINI HOME</small>}
          </div>
          <motion.div
            key={inRoom ? 'room' : tab}
            className={css.content}
            initial={reduce ? false : { opacity: 0.65, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.23 }}
          >
            {inRoom && (
              <>
                <MiniRoom
                  room={room}
                  playing={music.playing}
                  toggleMusic={music.toggleMusic}
                  onWrite={onWrite}
                  visitor={!owner}
                />
                {tab === 'decorate' && owner ? (
                  <RoomChoices room={room} change={(value) => owner.change({ room: value })} />
                ) : (
                  <div className={css.location}>
                    <span>{labels.풍경}</span>
                    <span>{labels.친구}와 함께</span>
                  </div>
                )}
              </>
            )}
            {tab === 'album' && photos}
            {tab === 'year' && <Annual page={page} owner={owner} />}
            {tab === 'profile' && owner && (
              <div className={css.personal}>
                {owner.avatar && (
                  <AvatarUploader
                    name={name}
                    cover={page.cover}
                    fallbackPhoto={page.photos[0]}
                    controls={owner.avatar}
                  />
                )}
                <label>
                  닉네임
                  <input
                    autoComplete="off"
                    maxLength={20}
                    value={page.name}
                    placeholder="친구들이 부르는 이름"
                    onChange={(e) => owner.change({ name: e.target.value })}
                  />
                </label>
                <label>
                  대문에 걸어 둘 한마디
                  <textarea
                    maxLength={160}
                    rows={3}
                    value={page.bio}
                    placeholder="오늘도 들러 줘서 고마워"
                    onChange={(e) => owner.change({ bio: e.target.value })}
                  />
                </label>
                <RoomChoices profile room={room} change={(value) => owner.change({ room: value })} />
                <div>
                  <Button variant="textBtn" onClick={() => go('album')}>
                    <Images size={16} />
                    사진첩에서 사진 고르기
                  </Button>
                  <Button variant="solid" onClick={() => go('room')}>
                    <Check size={16} />
                    완료
                  </Button>
                </div>
              </div>
            )}
            {tab === 'share' && <div className={'editing ' + css.share}>{owner?.invite}</div>}
          </motion.div>
        </section>
      </div>
    </article>
  )
}
