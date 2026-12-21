'use client'

import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Images, LockKeyhole, Mail, PencilLine, Plus, Send, Share2 } from 'lucide-react'
import { fresh, questions, type Diary } from '../lib/diary'
import { pages, type Panel } from '../lib/routes'
import { usePageQuery } from '../lib/use-page-query'
import { readMailbox } from '../lib/vault'
import { PageFooter, PageHeader } from './PageFrame'
import { photoStyle } from './MemoryField'
import { indexLetter } from './Letters'
import { AppLink } from './ui/AppLink'
import s from './Feed.module.css'

const filters = [
  ['all', '전체'],
  ['photos', '사진'],
  ['answers', '회고'],
  ['letters', '편지'],
] as const
type Filter = (typeof filters)[number][0]
type Props = { diary: Diary; avatar?: string; open: (p: Panel | null, query?: string) => void }
type Address = { href: string; go: () => void }
type Destination = (panel: Panel, query?: string) => Address

function Portrait({ diary, avatar }: { diary: Diary; avatar?: string }) {
  const src = avatar || diary.photos[0]
  return src ? (
    <img className={s.avatar} src={src} alt="" />
  ) : (
    <span className={'film ' + s.avatar} style={photoStyle(diary.cover)} />
  )
}

type Envelope = { key: string; name: string; date: number }

function MailStream({ link, preview }: { link: Destination; preview: boolean }) {
  const [mail, set] = useState<Envelope[] | null>(
    preview ? [{ key: '', name: '겨울의 나', date: Date.UTC(2026, 11, 24) }] : null,
  )
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (preview) return
    let active = true
    async function load() {
      const { letters } = await readMailbox()
      if (!active) return
      const rows = await Promise.all(
        letters.map(async (letter) => ({
          key: (await indexLetter(letter)).key,
          name: letter.unreadable ? '열 수 없는 편지' : letter.from.trim() || '이름 없는 친구',
          date: letter.deliverAt ?? letter.createdAt,
        })),
      )
      if (active) set(rows.sort((a, b) => b.date - a.date))
    }
    void load().catch(() => {
      if (active) fail(true)
    })
    return () => {
      active = false
    }
  }, [preview])
  if (failed)
    return (
      <p role="alert">
        편지를 불러오지 못했어요{' '}
        <AppLink className={s.link} {...link('inbox')}>
          편지함에서 다시 보기
        </AppLink>
      </p>
    )
  if (!mail) return <p role="status">편지함을 열고 있어요</p>
  return (
    <>
      {mail.length === 0 && (
        <div className={s.empty}>
          <img src="/atelier/mail.webp" alt="" width="108" height="108" />
          <h3>아직 도착한 편지가 없어요</h3>
          <AppLink className={s.link} {...link('home', '?room=share')}>
            친구 초대하기 <ArrowRight />
          </AppLink>
        </div>
      )}
      {mail.map(({ key, name, date }) => (
        <AppLink className={s.envelope} key={key} {...link('inbox', key ? '?letter=' + key : '')}>
          <img src="/atelier/mail.webp" width="57" height="57" alt="" />
          <strong>{name}</strong>
          <time dateTime={new Date(date).toISOString()}>
            {new Date(date).toLocaleDateString('ko-KR', {
              month: 'long',
              day: 'numeric',
              timeZone: 'Asia/Seoul',
            })}
          </time>
          <ArrowRight size={17} />
        </AppLink>
      ))}
      <AppLink className={s.link} {...link('inbox', '?view=scheduled')}>
        도착 예정 편지 <ArrowRight />
      </AppLink>
    </>
  )
}

function Stream({
  diary,
  avatar,
  link,
  filter,
  select,
  preview = false,
}: {
  diary: Diary
  avatar?: string
  link: Destination
  filter: Filter
  select: (value: Filter) => void
  preview?: boolean
}) {
  const reduce = useReducedMotion()
  const answers = questions.flatMap((q, i) => (diary.answers[i]?.trim() ? [{ ...q, i }] : []))
  const blank = diary.answers.findIndex((answer) => !answer.trim())
  const photos = preview ? [1, 7, 8, 6] : diary.photos
  const profile = diary.name.trim() || '나'
  const next = blank < 0 ? link('diary', '?tab=edit') : link('review', '?step=' + (blank + 1))
  const choose = (value: Filter) => ({
    href: value === 'all' ? '/' : '/?feed=' + value,
    go: () => select(value),
  })
  return (
    <div className={s.grid}>
      <aside className={s.profile} aria-label="내 프로필">
        <AppLink className={s.person} {...link('home', '?room=profile')} aria-label="프로필 편집">
          <Portrait diary={diary} avatar={avatar} />
          <div>
            <strong>{profile}</strong>
            <p>{diary.bio.trim() || '한 줄 소개 쓰기'}</p>
          </div>
        </AppLink>
        <nav className={s.stats} aria-label="내 기록">
          <AppLink {...choose('photos')}>
            사진 <b>{photos.length}</b>
          </AppLink>
          <AppLink {...choose('answers')}>
            회고 <b>{answers.length}</b>
          </AppLink>
          <AppLink {...link('home')}>
            미니홈피 <ArrowRight size={15} />
          </AppLink>
        </nav>
        <div className={s.contacts}>
          <AppLink {...link('home', '?room=share')}>
            <Share2 /> 친구 초대
          </AppLink>
          <AppLink {...link('inbox', '?view=self')}>
            <Send /> 편지 예약
          </AppLink>
        </div>
      </aside>
      <section className={s.stream} aria-label="내 피드">
        <div className={s.heading}>
          <h1 tabIndex={-1}>나의 2026</h1>
          <small>
            <LockKeyhole size={13} /> 나만 보는 피드
          </small>
        </div>
        <AppLink className={s.compose} {...next}>
          <Portrait diary={diary} />
          <span>
            {blank < 0
              ? '다 모았어요, 올해의 한 장을 꾸며 볼까요?'
              : questions[blank].title.replace('\n', ' ')}
          </span>
          <PencilLine size={20} />
        </AppLink>
        <nav className={s.filters} aria-label="피드 보기">
          {filters.map(([key, label]) => (
            <AppLink key={key} {...choose(key)} aria-current={filter === key ? 'page' : undefined}>
              {label}
              {filter === key && (
                <motion.i layoutId={reduce ? undefined : preview ? 'demo-filter' : 'feed-filter'} />
              )}
            </AppLink>
          ))}
        </nav>
        <motion.div
          className={s.posts}
          key={filter}
          initial={reduce ? false : { opacity: 0.65, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
        >
          {(filter === 'photos' || (filter === 'all' && photos.length > 0)) && (
            <article className={s.album}>
              <header>
                <h2>올해의 사진</h2>
                <AppLink className={s.link} {...link('diary', '?tab=edit')}>
                  {photos.length < 4 ? <Plus /> : <Images />} {photos.length < 4 ? '사진 추가' : '사진 편집'}
                </AppLink>
              </header>
              {photos.length > 0 ? (
                <div className={s.photos} data-count={photos.length}>
                  {photos.map((photo, i) => (
                    <AppLink
                      key={i}
                      {...link('home', '?room=album&photo=' + (i + 1))}
                      aria-label={'사진 ' + (i + 1) + ' 크게 보기'}
                    >
                      {typeof photo === 'number' ? (
                        <span className="film" style={photoStyle(photo)} />
                      ) : (
                        <img src={photo} alt="" />
                      )}
                    </AppLink>
                  ))}
                </div>
              ) : (
                <AppLink className={s.empty} {...link('diary', '?tab=edit')}>
                  <Images size={30} />
                  <h3>올해를 닮은 사진 한 장을 골라요</h3>
                </AppLink>
              )}
            </article>
          )}
          {(filter === 'all' || filter === 'answers') && (
            <>
              {answers.length === 0 && (
                <article className={s.prompt}>
                  <div aria-hidden="true">
                    <span className="film" style={photoStyle(7)} />
                    <span className="film" style={photoStyle(diary.cover)} />
                  </div>
                  <h2>
                    올해의 나에게
                    <br />
                    남기는 첫마디
                  </h2>
                  <AppLink className={s.link} {...next}>
                    한 단어 적기 <ArrowRight />
                  </AppLink>
                </article>
              )}
              {answers.map(({ i, label, title }) => (
                <article className={s.post} key={i}>
                  <header>
                    <AppLink {...link('home')}>
                      <Portrait diary={diary} avatar={avatar} /> <strong>{profile}</strong>
                    </AppLink>
                    <small>{label}</small>
                  </header>
                  <h2>{title.replace('\n', ' ')}</h2>
                  <p>{diary.answers[i]}</p>
                  <AppLink className={s.link} {...link('review', '?step=' + (i + 1))}>
                    <PencilLine /> 이어 쓰기
                  </AppLink>
                </article>
              ))}
              {!!answers.length && (
                <AppLink className={s.link} {...link('diary', '?tab=share')}>
                  <Share2 /> 친구에게 보여 줄 회고 고르기
                </AppLink>
              )}
            </>
          )}
          {filter === 'all' && (
            <AppLink className={s.envelope} {...choose('letters')}>
              <Mail size={21} />
              <strong>받은 편지</strong>
              <ArrowRight size={18} />
            </AppLink>
          )}
          {filter === 'letters' && <MailStream link={link} preview={preview} />}
        </motion.div>
      </section>
    </div>
  )
}

export default function Feed({ diary, avatar, open }: Props) {
  const [params, setQuery] = usePageQuery()
  const filter = filters.find(([key]) => params.get('feed') === key)?.[0] ?? 'all'
  const link: Destination = (panel, query = '') => ({
    href: pages[panel].path + query,
    go: () => open(panel, query),
  })
  return (
    <div className="notebook" data-page="feed">
      <PageHeader panel={null} open={open} />
      <main className={s.feed}>
        <Stream
          diary={diary}
          avatar={avatar}
          link={link}
          filter={filter}
          select={(key) => setQuery({ feed: key === 'all' ? null : key })}
        />
      </main>
      <PageFooter />
    </div>
  )
}

// A public specimen never opens the vault, fetches mail or navigates to member routes.
export function FeedPreview() {
  const [filter, select] = useState<Filter>('all')
  const [destination, show] = useState('')
  const sample = {
    ...fresh,
    name: '여울',
    bio: '필름 한 롤에 담은 사계절',
    answers: ['첫걸음', '첫눈이 온 저녁, 집까지 함께 걸었던 날', ...fresh.answers.slice(2)],
  }
  return (
    <div className={s.demo}>
      <div role="status">{destination && '미리보기 · ' + destination}</div>
      <Stream
        diary={sample}
        preview
        filter={filter}
        select={(value) => {
          show('')
          select(value)
        }}
        link={(panel) => ({ href: '#feed', go: () => show(pages[panel].title) })}
      />
    </div>
  )
}
