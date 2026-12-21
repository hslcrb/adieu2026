'use client'
import { useState, useEffect, useRef, type CSSProperties } from 'react'
import {
  BookHeart,
  ListFilter,
  Check,
  Copy,
  CaseSensitive,
  Mail,
  Newspaper,
  Monitor,
  MousePointer2,
  Orbit,
  Paintbrush,
  RotateCcw,
  Search,
  Smartphone,
  Sticker,
  TextCursorInput,
  ArrowUpRight,
  ChevronRight,
  Grid3X3,
  PanelLeftClose,
  PanelLeftOpen,
  Ruler,
  SlidersHorizontal,
  SquareCheck,
  CodeXml,
  LoaderCircle,
  LockKeyhole,
} from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../../lib/use-page-query'
import { MiniRoom } from '../../components/MiniRoom'
import { RoomMusic, useRoomMusic } from '../../components/RoomMusic'
import { defaultRoom, furnishings, type Room } from '../../lib/miniroom'
import { Keepsake, type KeepsakeKind } from '../../components/Keepsake'
import { House, Box } from 'lucide-react'
import { Logo } from '../../components/Hero'
import { ThemeButton } from '../../components/Atmosphere'
import Art from '../../components/Art'
import { LetterPaper } from '../../components/Letters'
import { FeedPreview } from '../../components/Feed'
import { PageCard } from '../../components/Diary'
import Review from '../../components/Review'
import { Button, IconButton, type ButtonVariant } from '../../components/ui/Button'
import { CheckField } from '../../components/ui/Fields'
import { ChoiceGroup } from '../../components/ui/ChoiceGroup'
import { PaperSwatches, StickerPalette } from '../../components/ui/DiaryControls'
import { fresh, questions, type Diary } from '../../lib/diary'
import { stickerLabel } from '../../lib/stickers'
import s from './studio.module.css'

const objects = { mail: '우체통', house: '작은 집', book: '회고록' } as const

function RoomPreview({ room, write }: { room: Room; write: () => void }) {
  const music = useRoomMusic(room.song)
  return (
    <div style={{ width: 'min(100%, 620px)', display: 'grid', gap: 12 }}>
      <MiniRoom room={room} playing={music.playing} toggleMusic={music.toggleMusic} onWrite={write} visitor />
      <RoomMusic {...music} />
    </div>
  )
}

const stories = [
  { id: 'atelier', group: '그래픽', name: '우체국 모형', label: 'Keepsake', icon: Box },
  {
    id: 'stickers',
    group: '그래픽',
    name: '스티커',
    label: 'Art',
    icon: Sticker,
  },
  {
    id: 'color',
    group: '기본 요소',
    name: '색상',
    label: 'Color',
    icon: Paintbrush,
  },
  {
    id: 'type',
    group: '기본 요소',
    name: '서체와 크기',
    label: 'Typography',
    icon: CaseSensitive,
  },
  {
    id: 'space',
    group: '기본 요소',
    name: '간격과 모서리',
    label: 'Spacing',
    icon: Ruler,
  },
  {
    id: 'motion',
    group: '기본 요소',
    name: '움직임',
    label: 'Framer Motion',
    icon: Orbit,
  },
  {
    id: 'button',
    group: '컴포넌트',
    name: '버튼',
    label: 'Button',
    icon: MousePointer2,
  },
  {
    id: 'choice',
    group: '컴포넌트',
    name: '선택 버튼 묶음',
    label: 'ChoiceGroup',
    icon: ListFilter,
  },
  {
    id: 'field',
    group: '컴포넌트',
    name: '체크박스',
    label: 'CheckField',
    icon: SquareCheck,
  },
  { id: 'feed', group: '장면', name: '피드', label: 'FeedPreview', icon: Newspaper },
  {
    id: 'room',
    group: '장면',
    name: '미니룸',
    label: 'MiniRoom',
    icon: House,
  },
  {
    id: 'review',
    group: '장면',
    name: '회고 질문',
    label: 'Review',
    icon: TextCursorInput,
  },
  {
    id: 'card',
    group: '장면',
    name: '연말결산',
    label: 'PageCard',
    icon: BookHeart,
  },
  {
    id: 'letter',
    group: '장면',
    name: '편지 접기',
    label: 'LetterPaper',
    icon: Mail,
  },
] as const

const palette = [
  ['paper', '종이'],
  ['surface', '패널'],
  ['wash', '바탕'],
  ['mist', '보조 배경'],
  ['ink', '본문'],
  ['muted', '보조 글자'],
  ['line', '경계선'],
  ['focus', '키보드 초점'],
  ['blue', '링크'],
  ['accent', '강조 글자'],
  ['persimmon', '포인트'],
  ['danger', '경고'],
  ['night', '페이지 배경'],
  ['star-text', '페이지 글자'],
  ['selection', '선택 영역'],
  ['selection-text', '선택 글자'],
] as const
const spaces = [1, 2, 3, 4, 6, 8, 12]
const radii = [
  ['control', '기본 버튼과 입력창'],
  ['panel', '패널'],
] as const

const specimens = [
  ['--type-display', '표제', '고운바탕', 400, '36–94px', '남은 빛'],
  ['--type-title', '제목', '고운바탕', 700, '25–38px', '올해의 마지막 편지'],
  ['--type-story', '이야기', '고운바탕', 400, '18–22px', '눈이 오면 네가 제일 먼저 생각나'],
  ['--type-copy', '본문', '고운바탕', 400, '16–18px', '사진 속 우리는 한참을 웃고 있었어'],
  ['--type-action', '버튼', 'Pretendard GOV', 570, '15px', '편지 보내기'],
  ['--type-caption', '보조 글', 'Pretendard GOV', 480, '13px', '2026년 12월 31일 밤 11시 59분'],
] as const

function TypeSamples({ role, text, scale }: { role: string; text: string; scale: number }) {
  return (
    <dl className={s.specimen}>
      {specimens.map(([token, name, family, weight, size, sample]) =>
        !role || token === role ? (
          <div key={token}>
            <dt>
              <strong>{name}</strong>
              <span>{family} {weight} · {size}</span>
              <code>{token}</code>
            </dt>
            <dd style={{ font: 'var(' + token + ')' }}>
              <span style={{ fontSize: scale + '%' }}>{text || sample}</span>
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

function useTokens() {
  const [tokens, set] = useState<Record<string, string>>({})
  useEffect(() => {
    const read = () => {
      const computed = getComputedStyle(document.documentElement)
      const names = [
        ...palette.map(([name]) => name),
        ...spaces.map((i) => 'space-' + i),
        ...radii.map(([r]) => 'radius-' + r),
      ]
      set(Object.fromEntries(names.map((name) => [name, computed.getPropertyValue('--' + name).trim()])))
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return tokens
}

function RangeControl({
  label,
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  suffix: string
}) {
  return (
    <label className={s.range}>
      {label}
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>
        {value}
        {suffix}
      </output>
    </label>
  )
}

const initial = { ...fresh, name: '하루', answers: ['첫걸음', ...fresh.answers.slice(1)] }

function Playground({
  story,
  go,
  reset,
  phone,
  resize,
}: {
  story: (typeof stories)[number]
  go: (id: string) => void
  reset: () => void
  phone: boolean
  resize: (phone: boolean) => void
}) {
  const reduce = useReducedMotion()
  const [stiffness, tension] = useState(380)
  const [damping, damp] = useState(21)
  const [flipped, flip] = useState(false)
  const [size, scale] = useState(184)
  const [angle, rotate] = useState(-12)
  const [image, pick] = useState('star')
  const [sampleText, setSampleText] = useState('')
  const [typeRole, setTypeRole] = useState('')
  const [typeScale, setTypeScale] = useState(100)
  const [space, setSpace] = useState(6)
  const [radius, setRadius] = useState('panel')
  const [diary, write] = useState<Diary>(initial)
  const [active, toggle] = useState(false)
  const [checked, check] = useState(true)
  const [disabled, disable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copied, note] = useState('')
  const [grid, showGrid] = useState(true)
  const [variant, set] = useState<ButtonVariant>('solid')
  const tokens = useTokens()
  const [kind, chooseModel] = useState<KeepsakeKind>('mail')
  const [room, furnish] = useState(defaultRoom)
  const id = story.id
  const change = (patch: Partial<Diary>) => write((v) => ({ ...v, ...patch }))
  useEffect(() => {
    note('')
  }, [id])
  useEffect(() => {
    if (!copied.endsWith('복사 완료')) return
    const timer = window.setTimeout(() => note(''), 2400)
    return () => window.clearTimeout(timer)
  }, [copied])
  async function copy(t: string, label: string) {
    try {
      await navigator.clipboard.writeText(t)
      note(label + ' 복사 완료')
    } catch {
      note('직접 선택해 복사해 주세요 · ' + t)
    }
  }
  const examples = {
    atelier: '<Keepsake kind="' + kind + '" />',
    feed: '<FeedPreview />',
    room:
      '<MiniRoom room={' +
      JSON.stringify(room) +
      '} playing={playing} toggleMusic={toggleMusic} onWrite={write} visitor />',
    motion: `<motion.button onClick={() => flip(!flipped)}
  animate={{ rotate: flipped ? 13 : -13, x: flipped ? 45 : -45 }}
  transition={{ type: 'spring', stiffness: ${stiffness}, damping: ${damping} }}>
  <Art id="planet" size={90} />
</motion.button>`,
    stickers: `<span style={{ display: 'inline-block', rotate: '${angle}deg' }}>\n  <Art id="${image}" size={${size}} />\n</span>`,
    card: '<PageCard page={diary} edit={change} />',
    letter: '<LetterPaper defaultFrom="하루" defaultText="올해의 마지막 눈이 올 때" />',
    review: '<Review embedded diary={diary} change={change} finish={finish} />',
    button: `<Button variant="${variant}" aria-pressed={active} onClick={() => toggle(!active)}${disabled ? ' disabled' : ''}${busy ? ' busy busyLabel="기억하는 중"' : ''}>\n  {active ? '기억했어요' : '기억하기'}\n</Button>`,
    field: `<CheckField checked={checked} onChange={check}${disabled ? ' disabled' : ''}>\n  회고 카드에 이 답변 담기\n</CheckField>`,
    choice: `<ChoiceGroup label="한 단어" options={options} value={answer} onChange={update} className="pills" variant="pill"${disabled ? ' disabled' : ''} />`,
    color: 'color: var(--ink);\nbackground: var(--paper);',
    space: `padding: var(--space-${space});\nborder-radius: var(--radius-${radius});`,
    type: specimens
      .filter(([token]) => !typeRole || token === typeRole)
      .map(([token]) => {
        const selector = '.' + token.slice('--type-'.length)
        const font = selector + ' { font: var(' + token + '); }'
        return typeScale === 100 ? font : font + '\n' + selector + ' > span { font-size: ' + typeScale + '%; }'
      })
      .join('\n'),
  }
  const sample = examples[id]
  const source = id === 'color' || id === 'type' || id === 'space' ? 'CSS' : 'TSX'
  return (
    <div className={s.demo} data-story={id}>
      <section className={s.preview} aria-label="미리 보기">
        <div className={s.tools}>
          <strong>미리 보기</strong>
          <div role="group" aria-label="미리 보기 너비">
            <IconButton
              title="전체 너비"
              label="전체 너비"
              aria-pressed={!phone}
              onClick={() => resize(false)}
            >
              <Monitor />
            </IconButton>
            <IconButton
              title="스마트폰 너비"
              label="스마트폰 너비"
              aria-pressed={phone}
              onClick={() => resize(true)}
            >
              <Smartphone />
            </IconButton>
          </div>
          <IconButton title="점선 격자" label="점선 격자" aria-pressed={grid} onClick={() => showGrid(!grid)}>
            <Grid3X3 />
          </IconButton>
          <IconButton title="예제 초기화" label="예제 초기화" onClick={reset}>
            <RotateCcw />
          </IconButton>
        </div>
        <div className={s.view} data-grid={grid} data-phone={phone}>
          <div className={s.stage} data-id={id}>
            {id === 'atelier' ? (
              <motion.div
                key={kind}
                aria-label={objects[kind]}
                role="img"
                style={{ width: 'min(95%, 340px)' }}
                initial={reduce ? false : { opacity: 0, rotate: -8, y: -15 }}
                animate={{ opacity: 1, rotate: 0, y: 0 }}
                whileHover={reduce ? undefined : { rotate: 5, scale: 1.045 }}
              >
                <Keepsake kind={kind} interactive />
              </motion.div>
            ) : id === 'feed' ? (
              <FeedPreview />
            ) : id === 'room' ? (
              <RoomPreview room={room} write={() => go('letter')} />
            ) : id === 'motion' ? (
              <motion.button
                type="button"
                aria-label="토성 움직이기"
                aria-pressed={flipped}
                onClick={() => flip(!flipped)}
                animate={{ rotate: flipped ? 13 : -13, x: flipped ? 45 : -45 }}
                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness, damping }}
              >
                <Art id="planet" size={90} decorative />
              </motion.button>
            ) : id === 'stickers' ? (
              <figure className={s.figure}>
                <div className={s.cross} style={{ '--degree': angle + 'deg' } as CSSProperties}>
                  <Art id={image} size={size} />
                </div>
                <figcaption>
                  {stickerLabel(image)}
                  <code>{image}</code>
                </figcaption>
              </figure>
            ) : id === 'color' ? (
              <div className={s.colors}>
                {palette.map(([name, role]) => (
                  <Button
                    key={name}
                    onClick={() => copy(tokens[name] || 'var(--' + name + ')', role)}
                    title={role + ' 색상 값 복사'}
                  >
                    <i style={{ background: 'var(--' + name + ')' }} />
                    <strong>{role}</strong>
                    <code>--{name}</code>
                    <code>{tokens[name]}</code>
                  </Button>
                ))}
              </div>
            ) : id === 'type' ? (
              <TypeSamples role={typeRole} text={sampleText} scale={typeScale} />
            ) : id === 'space' ? (
              <div className={s.spacing}>
                <div
                  style={{
                    padding: 'var(--space-' + space + ')',
                    borderRadius: 'var(--radius-' + radius + ')',
                  }}
                >
                  <Art id="letter" size={30} decorative />
                  올해의 마지막 편지
                </div>
                <code>
                  {tokens['space-' + space]} / {tokens['radius-' + radius]}
                </code>
              </div>
            ) : id === 'button' ? (
              <Button
                variant={variant}
                aria-pressed={active}
                disabled={disabled}
                busy={busy}
                busyLabel={
                  <>
                    <LoaderCircle className={s.spinner} size={17} />
                    기억하는 중
                  </>
                }
                onClick={() => toggle(!active)}
              >
                {active ? <Check size={18} /> : <Art id="heart" size={24} decorative />}
                {active ? '기억했어요' : '기억하기'}
              </Button>
            ) : id === 'field' ? (
              <CheckField checked={checked} onChange={check} disabled={disabled}>
                회고 카드에 이 답변 담기
              </CheckField>
            ) : id === 'choice' ? (
              <ChoiceGroup
                className="pills"
                label="한 단어"
                variant="pill"
                options={(questions[0].options || []).map((value) => ({ value, content: value }))}
                value={diary.answers[0]}
                onChange={(word) => change({ answers: [word, ...diary.answers.slice(1)] })}
                disabled={disabled}
              />
            ) : id === 'card' ? (
              <PageCard page={diary} edit={change} />
            ) : id === 'review' ? (
              <div className={s.real}>
                <Review embedded diary={diary} change={change} finish={() => go('card')} />
              </div>
            ) : (
              <div className={s.mail}>
                <LetterPaper defaultFrom="하루" defaultText={'올해의 마지막 눈이 올 때\n네 옆에 있고 싶어'} />
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={s.settings} aria-label="속성" hidden={id === 'feed'}>
        <h2>
          <SlidersHorizontal size={16} />
          속성
        </h2>
        <div className={s.controls}>
          {id === 'atelier' ? (
            <>
              <div className="pills">
                {(Object.keys(objects) as KeepsakeKind[]).map((k) => (
                  <Button key={k} variant="pill" aria-pressed={k === kind} onClick={() => chooseModel(k)}>
                    {objects[k]}
                  </Button>
                ))}
              </div>
              <a
                href="https://github.com/hslcrb/adieu2026/tree/main/art/blender"
                target="_blank"
                rel="noreferrer"
              >
                Blender 모형실 열기 <ArrowUpRight size={15} />
              </a>
            </>
          ) : id === 'room' ? (
            <>
              {(
                [
                  ['backdrop', '창밖'],
                  ['look', '미니미'],
                  ['pet', '단짝'],
                  ['song', '배경 음악'],
                ] as const
              ).map(([k, title]) => (
                <div key={k} role="group" aria-label={title}>
                  <strong>{title}</strong>
                  <div className="pills">
                    {furnishings[k].map((v, i) => (
                      <Button
                        variant="pill"
                        key={v}
                        aria-pressed={room[k] === i}
                        onClick={() => furnish((old) => ({ ...old, [k]: i }))}
                      >
                        {v}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          ) : id === 'motion' ? (
            <>
              <RangeControl label="탄성" min={100} max={600} value={stiffness} onChange={tension} suffix="" />
              <RangeControl label="감쇠" min={10} max={50} value={damping} onChange={damp} suffix="" />
              <Button variant="solid" onClick={() => flip(!flipped)}>
                토성 옮기기
              </Button>
              {reduce && <small>기기에서 동작 줄이기를 사용 중이에요</small>}
            </>
          ) : id === 'stickers' ? (
            <>
              <div className={s.choiceTitle}>
                스티커 <strong>{stickerLabel(image)}</strong>
              </div>
              <StickerPalette className={s.album} size={44} selected={image} onPick={pick} />
              <RangeControl label="크기" min={48} max={208} value={size} onChange={scale} suffix="px" />
              <RangeControl label="기울기" min={-90} max={90} value={angle} onChange={rotate} suffix="°" />
            </>
          ) : id === 'color' ? (
            <>
              <div className={s.contrast}>
                <strong>겨울에 쓰는 편지</strong>
                <small>본문에는 잉크색, 날짜에는 보조 글자색을 써요</small>
                <Button variant="textBtn" onClick={() => go('letter')}>
                  편지 예제 열기
                  <ChevronRight size={15} />
                </Button>
              </div>
            </>
          ) : id === 'type' ? (
            <>
              <label>
                문장
                <input
                  type="text"
                  maxLength={80}
                  placeholder="직접 입력해 보기"
                  value={sampleText}
                  onChange={(e) => setSampleText(e.target.value)}
                />
              </label>
              <label>
                용도
                <select value={typeRole} onChange={(e) => setTypeRole(e.target.value)}>
                  <option value="">전체</option>
                  {specimens.map(([token, name]) => (
                    <option key={token} value={token}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <RangeControl
                label="글자 크기"
                min={75}
                max={150}
                value={typeScale}
                onChange={setTypeScale}
                suffix="%"
              />
            </>
          ) : id === 'space' ? (
            <>
              <label>
                안쪽 여백
                <select value={space} onChange={(e) => setSpace(Number(e.target.value))}>
                  {spaces.map((i) => (
                    <option key={i} value={i}>
                      --space-{i} · {tokens['space-' + i]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                모서리
                <select value={radius} onChange={(e) => setRadius(e.target.value)}>
                  {radii.map(([r, name]) => (
                    <option key={r} value={r}>
                      {name} · {tokens['radius-' + r]}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : id === 'button' || id === 'choice' || id === 'field' ? (
            <>
              {id === 'button' && (
                <>
                  <label>
                    모양
                    <select value={variant} onChange={(e) => set(e.target.value as ButtonVariant)}>
                      <option value="solid">기본 버튼</option>
                      <option value="pill">보조 버튼</option>
                      <option value="textBtn">글자 버튼</option>
                    </select>
                  </label>
                  <CheckField checked={active} onChange={toggle}>
                    선택됨
                  </CheckField>
                  <CheckField checked={busy} onChange={setBusy}>
                    처리 중
                  </CheckField>
                </>
              )}
              {id === 'field' && (
                <CheckField checked={checked} onChange={check}>
                  선택됨
                </CheckField>
              )}
              <CheckField checked={disabled} onChange={disable}>
                비활성
              </CheckField>
              {id === 'choice' && (
                <>
                  <p>선택한 단어 · {diary.answers[0] || '없음'}</p>
                  <Button variant="pill" onClick={() => go('review')}>
                    회고에서 보기
                    <ChevronRight />
                  </Button>
                </>
              )}
            </>
          ) : id === 'card' ? (
            <>
              <div>종이 색</div>
              <PaperSwatches value={diary.theme} onChange={(theme) => change({ theme })} />
              <Button variant="pill" onClick={() => go('review')}>
                회고 답변 바꾸기
                <ChevronRight />
              </Button>
            </>
          ) : id === 'review' ? (
            <>
              <RangeControl
                label="질문"
                min={1}
                max={questions.length}
                value={diary.step + 1}
                onChange={(step) => change({ step: step - 1 })}
                suffix={' / ' + questions.length}
              />
              <Button variant="pill" onClick={() => go('card')}>
                연말결산에서 보기
                <ChevronRight />
              </Button>
            </>
          ) : id === 'letter' ? (
            <p>연습용 편지는 전송되지 않아요</p>
          ) : null}
        </div>
      </section>
      <section className={s.source}>
        <h2>
          <CodeXml size={17} />
          코드 예제 <code>{source}</code>
          <IconButton title="예제 복사" label="예제 복사" onClick={() => copy(sample, '예제')}>
            {copied === '예제 복사 완료' ? <Check size={17} /> : <Copy size={16} />}
          </IconButton>
        </h2>
        <pre>
          <code>{sample}</code>
        </pre>
      </section>
      <div role="status" className={s.feedback}>
        {copied}
        {copied && !copied.endsWith('복사 완료') && <Button onClick={() => note('')}>닫기</Button>}
      </div>
    </div>
  )
}

export default function Studio() {
  const [current, choose] = useState('atelier')
  const [q, search] = useState('')
  const [params, query] = usePageQuery()
  const phone = params.get('size') === 'phone'
  const resize = (small: boolean) => query({ size: small ? 'phone' : null })
  const reduce = useReducedMotion()
  const [key, reset] = useState(0)
  const [hidden, hide] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const navigation = useRef<HTMLElement>(null)

  useEffect(() => {
    const read = () => choose(location.hash.slice(1) || 'atelier')
    const focusSearch = (e: KeyboardEvent) => {
      if (
        e.key !== '/' ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing ||
        (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,[contenteditable]'))
      )
        return
      e.preventDefault()
      hide(false)
      requestAnimationFrame(() => input.current?.focus())
    }
    read()
    window.addEventListener('hashchange', read)
    window.addEventListener('keydown', focusSearch)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('keydown', focusSearch)
    }
  }, [])
  const story = stories.find((item) => item.id === current) || stories[0]
  const found = stories.filter((item) => {
    const keywords = item.id === 'type' ? '글자 폰트 명조 ' + specimens.flat().join(' ') : ''
    return (item.name + item.label + item.group + keywords).toLowerCase().includes(q.trim().toLowerCase())
  })
  const groups = [...new Set(stories.map((item) => item.group))]
  useEffect(() => {
    const nav = navigation.current
    const item = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav && item && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft +=
        item.getBoundingClientRect().left -
        nav.getBoundingClientRect().left +
        (item.offsetWidth - nav.clientWidth) / 2
    }
  }, [current, q, hidden])

  function go(id: string) {
    location.hash = id
    choose(id)
    search('')
    window.scrollTo(0, 0)
  }
  return (
    <main className={s.studio} data-hidden={hidden}>
      <header className={s.top}>
        <Logo />
        <span>디자인 시스템</span>
        <a href="/" aria-label="앱으로 돌아가기">
          앱으로
          <ArrowUpRight size={16} />
        </a>
        <ThemeButton />
      </header>
      <aside className={s.nav} id="studio-nav">
        <label>
          <Search size={17} />
          <input
            ref={input}
            type="search"
            aria-label="컴포넌트 검색"
            aria-keyshortcuts="/"
            placeholder="컴포넌트 검색"
            value={q}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape') search('')
              if (e.key === 'Enter' && found[0]) {
                go(found[0].id)
                input.current?.blur()
              }
            }}
          />
          <kbd>/</kbd>
        </label>
        <nav ref={navigation} aria-label="디자인 시스템 항목">
          {groups.map((group) => {
            const items = found.filter((item) => item.group === group)
            return (
              items.length > 0 && (
                <section key={group}>
                  <h2>{group}</h2>
                  {items.map((item) => (
                    <a
                      key={item.id}
                      href={(phone ? '?size=phone' : '') + '#' + item.id}
                      onClick={(e) => {
                        if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault()
                          go(item.id)
                        }
                      }}
                      aria-current={story === item ? 'page' : undefined}
                    >
                      <item.icon size={17} />
                      {item.name}
                    </a>
                  ))}
                </section>
              )
            )
          })}
          {!found.length && <small role="status">일치하는 항목이 없어요</small>}
        </nav>
      </aside>
      <article className={s.content}>
        <div className={s.crumb}>
          <IconButton
            title="목록 접기 · 펼치기"
            label="목록 접기 · 펼치기"
            aria-controls="studio-nav"
            aria-expanded={!hidden}
            onClick={() => hide(!hidden)}
          >
            {hidden ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </IconButton>
          {story.group} <ChevronRight size={14} /> <span>{story.label}</span>
        </div>
        <motion.h1 key={story.id} initial={reduce ? false : { x: -9 }} animate={{ x: 0 }}>
          {story.name}
        </motion.h1>
        <Playground
          story={story}
          key={key}
          go={go}
          phone={phone}
          resize={resize}
          reset={() => reset(key + 1)}
        />
        <footer>
          <LockKeyhole size={14} />
          예제에 적은 내용은 저장하거나 공유하지 않아요
        </footer>
      </article>
    </main>
  )
}
