'use client'
import { useState, useEffect, type CSSProperties } from 'react'
import {
  BookHeart,
  Check,
  Copy,
  CaseSensitive,
  Mail,
  Monitor,
  MousePointer2,
  Paintbrush,
  RotateCcw,
  Search,
  Smartphone,
  Sticker,
  TextCursorInput,
  ArrowUpRight,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { Logo } from '../../components/Hero'
import { ThemeButton } from '../../components/Atmosphere'
import Art from '../../components/Art'
import { LetterPaper } from '../../components/Letters'
import { PageCard } from '../../components/Diary'
import Review from '../../components/Review'
import { fresh, stickers, themes, type Diary } from '../../lib/diary'
import { stickerLabel } from '../../lib/stickers'
import s from './studio.module.css'
const stories = [
  {
    id: 'stickers',
    group: '그림',
    name: '스티커',
    label: 'Art',
    desc: '그림을 하나 골라 크기와 각도를 바꿔 보세요',
    icon: Sticker,
  },
  {
    id: 'color',
    group: '기본 요소',
    name: '색상',
    label: 'Color',
    desc: '색을 누르면 지금 테마의 색상 값을 복사해요',
    icon: Paintbrush,
  },
  {
    id: 'type',
    group: '기본 요소',
    name: '글자와 선택',
    label: 'Type',
    desc: '문장을 드래그하면 눈송이가 내려앉아요',
    icon: CaseSensitive,
  },
  {
    id: 'button',
    group: '컴포넌트',
    name: '버튼',
    label: 'Button',
    desc: '눌렀다 놓을 때의 탄성과 선택 여부를 확인하세요',
    icon: MousePointer2,
  },
  {
    id: 'review',
    group: '컴포넌트',
    name: '회고 질문',
    label: 'Review',
    desc: '일곱 개의 질문을 넘기며 한 해에 이름을 붙여요',
    icon: TextCursorInput,
  },
  {
    id: 'card',
    group: '장면',
    name: '다이어리',
    label: 'PageCard',
    desc: '종이 색을 바꾸거나 그림을 직접 끌어서 옮겨 보세요',
    icon: BookHeart,
  },
  {
    id: 'letter',
    group: '장면',
    name: '편지 접기',
    label: 'LetterPaper',
    desc: '직접 적은 편지를 봉투에 넣어 보세요',
    icon: Mail,
  },
]
const initial = { ...fresh, name: '하루', answers: ['첫걸음', ...fresh.answers.slice(1)] }
function Playground({ story, go }: { story: (typeof stories)[number]; go: (id: string) => void }) {
  const [size, scale] = useState(128),
    [angle, rotate] = useState(-12),
    [image, pick] = useState('star')
  const [value, type] = useState('눈이 오면 네가 제일 먼저 생각나')
  const [diary, write] = useState<Diary>(initial)
  const [active, toggle] = useState(false),
    [disabled, disable] = useState(false),
    [copied, note] = useState('')
  const [variant, set] = useState('solid')
  const id = story.id
  const change = (patch: Partial<Diary>) => write((v) => ({ ...v, ...patch }))
  async function copy(t: string, label: string) {
    try {
      await navigator.clipboard.writeText(t)
      note(label + ' 복사 완료')
    } catch {
      note(t)
    }
  }
  const sample =
    id === 'stickers'
      ? '<Art id="' + image + '" size={' + size + '} />'
      : id === 'card'
        ? '<PageCard page={diary} edit={change} />'
        : id === 'letter'
          ? '<LetterPaper />'
          : id === 'review'
            ? '<Review diary={diary} change={change} finish={finish} />'
            : id === 'button'
              ? '<button className="' +
                variant +
                '" aria-pressed={selected}' +
                (disabled ? ' disabled' : '') +
                '>기억하기</button>'
              : id === 'color'
                ? 'color: var(--ink); background: var(--paper);'
                : "font-family: 'Pretendard GOV', sans-serif;"
  return (
    <>
      <div className={s.stage} data-id={id}>
        {id === 'stickers' ? (
          <div className={s.sheet}>
            <div className={s.focus}>
              <div className={s.cross} style={{ '--degree': angle + 'deg' } as CSSProperties}>
                <Art id={image} size={size} />
              </div>
              <span>{stickerLabel(image)}</span>
            </div>
            <div className={s.album}>
              {stickers.map((icon) => (
                <button
                  type="button"
                  key={icon}
                  aria-pressed={image === icon}
                  onClick={() => pick(icon)}
                  title={stickerLabel(icon)}
                >
                  <Art id={icon} size={52} />
                </button>
              ))}
            </div>
          </div>
        ) : id === 'color' ? (
          <div className={s.colors}>
            {[
              'paper',
              'ink',
              'muted',
              'iris',
              'wash',
              'line',
              'night',
              'star-text',
              'accent',
              'danger',
            ].map((v) => (
              <button
                key={v}
                onClick={() =>
                  copy(
                    getComputedStyle(document.documentElement)
                      .getPropertyValue('--' + v)
                      .trim(),
                    v,
                  )
                }
              >
                <i style={{ background: 'var(--' + v + ')' }} />
                <span>--{v}</span>
              </button>
            ))}
          </div>
        ) : id === 'type' ? (
          <div className={s.specimen}>
            {[840, 660, 460].map((w, i) => (
              <div key={w}>
                <small>Pretendard GOV · {w}</small>
                <p style={{ fontWeight: w, fontSize: ['clamp(28px,3vw,48px)', '24px', '16px'][i] }}>
                  {value || 'Adieu 2026'}
                </p>
              </div>
            ))}
          </div>
        ) : id === 'button' ? (
          <button
            className={variant}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => toggle(!active)}
          >
            {active ? <Check /> : <Art id="heart" size={24} decorative />}
            {active ? '기억했어요' : '기억하기'}
          </button>
        ) : id === 'card' ? (
          <PageCard page={diary} edit={change} />
        ) : id === 'review' ? (
          <div className={s.real}>
            <Review diary={diary} change={change} finish={() => go('card')} />
          </div>
        ) : (
          <div className={s.mail}>
            <LetterPaper
              defaultFrom="하루"
              defaultText={'올해의 마지막 눈이 올 때\n네 옆에 있고 싶어'}
            />
          </div>
        )}
      </div>
      <div className={s.settings}>
        <h3>속성</h3>
        {id === 'stickers' ? (
          <>
            <label>
              크기{' '}
              <input
                aria-label="크기"
                type="range"
                min={48}
                max={176}
                value={size}
                onChange={(e) => scale(+e.target.value)}
              />
              <output>{size}px</output>
            </label>
            <label>
              기울기{' '}
              <input
                aria-label="기울기"
                type="range"
                min={-90}
                max={90}
                value={angle}
                onChange={(e) => rotate(+e.target.value)}
              />
              <output>{angle}°</output>
            </label>
          </>
        ) : id === 'color' ? (
          <span>상단에서 라이트 모드와 다크 모드를 바꿀 수 있어요</span>
        ) : id === 'type' ? (
          <label>
            문장
            <input type="text" maxLength={80} value={value} onChange={(e) => type(e.target.value)} />
          </label>
        ) : id === 'button' ? (
          <>
            <label>
              모양
              <select value={variant} onChange={(e) => set(e.target.value)}>
                <option value="solid">채운 버튼</option>
                <option value="pill">테두리 버튼</option>
                <option value="textBtn">글자 버튼</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={disabled} onChange={(e) => disable(e.target.checked)} />
              비활성
            </label>
          </>
        ) : id === 'card' ? (
          <div className="pills">
            {themes.map((color, i) => (
              <button
                key={color}
                className="swatch"
                aria-label={'종이 색 ' + (i + 1)}
                onClick={() => change({ theme: i })}
                style={{ background: color }}
              >
                {diary.theme === i && <Check size={16} />}
              </button>
            ))}
          </div>
        ) : id === 'review' ? (
          <label>
            질문
            <input
              type="range"
              min="1"
              max="7"
              value={diary.step + 1}
              onChange={(e) => change({ step: +e.target.value - 1 })}
            />
            <output>{diary.step + 1} / 7</output>
          </label>
        ) : (
          <span>연습용 편지지 · 서버로 전송되지 않아요</span>
        )}
      </div>
      <section className={s.source}>
        <code>{sample}</code>
        <button aria-label="예제 복사" onClick={() => copy(sample, '예제')}>
          <Copy size={16} />
        </button>
      </section>
      <div role="status" className={s.feedback}>
        {copied}
      </div>
    </>
  )
}
export default function Studio() {
  const [current, choose] = useState('stickers'),
    [q, search] = useState(''),
    [phone, resize] = useState(false),
    [key, reset] = useState(0),
    [hidden, hide] = useState(false)
  useEffect(() => {
    const read = () => choose(location.hash.slice(1) || 'stickers')
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  const story = stories.find((x) => x.id === current) || stories[0]
  const found = stories.filter((x) =>
    (x.name + x.label + x.group).toLowerCase().includes(q.trim().toLowerCase()),
  )
  function go(id: string) {
    location.hash = id
    choose(id)
  }
  return (
    <main className={s.studio} data-hidden={hidden}>
      <header className={s.top}>
        <Logo />
        <span>디자인 시스템</span>
        <a href="/">
          앱으로
          <ArrowUpRight size={16} />
        </a>
        <ThemeButton />
      </header>
      <aside className={s.nav}>
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="컴포넌트 검색"
            placeholder="컴포넌트 검색"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <nav>
          {['기본 요소', '그림', '컴포넌트', '장면'].map((group) => {
            const items = found.filter((item) => item.group === group)
            return (
              items.length > 0 && (
                <section key={group}>
                  <h3>{group}</h3>
                  {items.map((item) => (
                    <a
                      key={item.id}
                      href={'#' + item.id}
                      aria-current={story === item ? 'page' : undefined}
                    >
                      <item.icon size={18} />
                      {item.name}
                    </a>
                  ))}
                </section>
              )
            )
          })}
          {!found.length && <small>일치하는 항목이 없어요</small>}
        </nav>
        <p>
          여기서 쓴 글은 이 화면에만 남아요
          <br />
          예제를 초기화하면 모두 지워져요
        </p>
      </aside>
      <div className={s.content}>
        <div className={s.toolbar}>
          <button
            title="목록 접기 · 펼치기"
            aria-label="목록 접기 · 펼치기"
            onClick={() => hide(!hidden)}
          >
            {hidden ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <small>
            {story.group} &nbsp; / &nbsp; {story.label}
          </small>
          <button
            title="전체 너비"
            aria-label="전체 너비"
            aria-pressed={!phone}
            onClick={() => resize(false)}
          >
            <Monitor />
          </button>
          <button
            title="스마트폰 너비"
            aria-label="스마트폰 너비"
            aria-pressed={phone}
            onClick={() => resize(true)}
          >
            <Smartphone />
          </button>
          <button title="예제 초기화" aria-label="예제 초기화" onClick={() => reset(key + 1)}>
            <RotateCcw />
          </button>
        </div>
        <div className={s.story} data-phone={phone}>
          <h1>{story.name}</h1>
          <p>{story.desc}</p>
          <Playground story={story} key={key} go={go} />
          <footer>Adieu 2026 &nbsp; / &nbsp; 이곳에서 쓴 내용은 저장하거나 공유하지 않아요</footer>
        </div>
      </div>
    </main>
  )
}
