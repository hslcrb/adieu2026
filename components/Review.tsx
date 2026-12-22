'use client'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ExternalLink,
  Feather,
  PencilLine,
  RotateCw,
  Sparkles,
  Upload,
} from 'lucide-react'
import { usePageQuery } from '../lib/use-page-query'
import { questions, editAnswer, ending, type Editor } from '../lib/diary'
import { chooseMood, shortAnswerLimit, longAnswerLimit, reviewStep, yearReading } from '../lib/review'
import {
  importCalendarFile,
  mergeEntries,
  parseAppleOrTextLines,
  summarize2026,
} from '../lib/import-2026'
import { Button } from './ui/Button'
import { CharacterCount } from './ui/Fields'
import { ChoiceGroup } from './ui/ChoiceGroup'
import { ReviewStamp } from './ReviewStamp'
import s from './Review.module.css'

type Props = Editor & { finish: () => void; embedded?: boolean }
type Jump = (step: number) => void
type Navigation = { step: number; go: Jump; reading?: boolean; read?: () => void }
const spring = { type: 'spring', stiffness: 370, damping: 29 } as const

// The small prompts are optional. They never type into the writer's answer.
const prompts = [
  ['올해에 책 제목을 붙인다면?', '처음 해 본 일 중 가장 뿌듯했던 건?', '올해를 닮은 계절이나 색은?'],
  [
    '휴대폰 속 올해 첫 사진에는 뭐가 있나요?',
    '그날 곁에서 들리던 소리가 있나요?',
    '한 번만 더 걷고 싶은 길은 어디인가요?',
  ],
  ['별말 없이도 마음이 놓인 순간이 있나요?', '그 사람에게 자주 들은 말은?', '아직 못다 한 인사가 있나요?'],
  [
    '한밤중에 자주 떠오르던 생각은?',
    '그 마음이 조금씩 달라진 때가 있나요?',
    '나를 가장 편안하게 해 준 건 뭐였나요?',
  ],
  [
    '두려웠지만 한 번 해 본 일이 있나요?',
    '그만두는 데도 용기가 필요했던 일은?',
    '조용히 견뎌 낸 하루가 있었나요?',
  ],
  ['어느새 단골이 된 가게가 있나요?', '가장 자주 반복해서 들은 곡은?', '좋아하는 사람이 알려 준 취향은?'],
  [
    '내년에도 그대로였으면 하는 건?',
    '이제 그만 놓아주고 싶은 것이 있나요?',
    '지친 날 누군가 해 주길 바랐던 말은?',
  ],
]

function Chapters({ answers, step, go }: { answers: string[]; step: number; go: Jump }) {
  const marker = useId()
  const reduced = useReducedMotion()
  return (
    <div className={s.chapters} role="group" aria-label="회고 질문">
      {questions.map(({ label }, index) => {
        const selected = step === index
        const filled = !!answers[index].trim()
        return (
          <Button
            key={label}
            onClick={() => go(index)}
            aria-label={label}
            aria-description={filled ? '작성함' : '비어 있음'}
            aria-current={selected ? 'step' : undefined}
          >
            {selected && (
              <motion.i
                className={s.marker}
                aria-hidden
                layoutId={reduced ? undefined : marker}
                transition={spring}
              />
            )}
            <span className={s.numeral} aria-hidden>
              {filled ? (
                <motion.i
                  initial={reduced ? false : { opacity: 0, scale: 1.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={spring}
                >
                  <Check size={13} strokeWidth={3} />
                </motion.i>
              ) : (
                String(index + 1).padStart(2, '0')
              )}
            </span>
            {label}
          </Button>
        )
      })}
    </div>
  )
}

export default function Review(props: Props) {
  if (props.embedded)
    return <Yearbook {...props} step={props.diary.step} go={(step) => props.change({ step })} />
  return <ReviewPage {...props} />
}

function ReviewPage(props: Props) {
  const [params, setQuery] = usePageQuery()
  const raw = params.get('step')
  const reading = params.get('view') === 'recap'
  const saved = props.diary.step
  const step = reviewStep(raw, saved)
  useEffect(() => {
    // Keep the last writing position while reading the recap. Ignore effects
    // queued before a newer navigation or a switch to another notebook.
    if (
      !/^\/review\/?$/.test(location.pathname) ||
      params.toString() !== new URLSearchParams(location.search).toString()
    )
      return
    if (reading) {
      if (raw !== null) setQuery({ step: null }, { replace: true })
      return
    }
    const number = String(step + 1)
    if (raw !== number || params.has('view')) setQuery({ step: number, view: null }, { replace: true })
    if (step !== saved) props.change({ step })
  }, [params, raw, reading, saved, setQuery, step, props.change])

  return (
    <Yearbook
      {...props}
      step={step}
      reading={reading}
      go={(next) => setQuery({ step: String(next + 1), view: null })}
      read={() => setQuery({ view: 'recap', step: null })}
    />
  )
}

function MemoryImporter({ diary, change }: Editor) {
  const [open, setOpen] = useState(false)
  const [paste, setPaste] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const insights = useMemo(() => summarize2026(diary.entries), [diary.entries])
  const maxMonth = Math.max(1, ...insights.monthCounts)

  async function handleFile(file?: File) {
    if (!file) return
    setBusy(true)
    setNotice('')
    try {
      const { entries, summary } = await importCalendarFile(file, diary.entries, 2026)
      change({ entries })
      setNotice(
        summary.added.length
          ? `2026년 일정 ${summary.added.length}건을 불러왔어요${summary.skipped ? ` (중복 ${summary.skipped}건 제외)` : ''}`
          : '새로 추가할 2026년 일정이 없었어요',
      )
    } catch {
      setNotice('파일을 읽지 못했어요. Google/Apple 캘린더의 .ics 또는 .zip 파일을 선택해 주세요')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function handlePaste() {
    if (!paste.trim()) return
    const parsed = parseAppleOrTextLines(paste, 2026)
    const merged = mergeEntries(diary.entries, parsed)
    change({ entries: merged.entries })
    setPaste('')
    setNotice(
      merged.added.length
        ? `메모에서 2026년 기억 ${merged.added.length}건을 가져왔어요`
        : '날짜(예: 2026-05-12 또는 5월 12일)가 포함된 줄을 찾지 못했어요',
    )
  }

  return (
    <div className={s.importer}>
      <div className={s.importerBar}>
        <div className={s.importerTitle}>
          <Calendar size={16} />
          <strong>2026 기억 불러오기</strong>
          <span>
            {insights.total > 0
              ? `${insights.total}개의 일정${insights.busiestMonth ? ` · 가장 바빴던 ${insights.busiestMonth}월` : ''}`
              : 'Google · Apple 캘린더 / 메모 연동'}
          </span>
        </div>
        <Button variant="pill" onClick={() => setOpen((v) => !v)}>
          <Sparkles size={14} /> {open ? '접기' : '캘린더·애플 기록 연결'}
        </Button>
      </div>

      {insights.total > 0 && (
        <div className={s.rhythm} aria-label="2026년 월별 기록 밀도">
          {insights.monthCounts.map((count, i) => (
            <div key={i} className={s.rhythmCol} title={`${i + 1}월 · ${count}건`}>
              <span
                className={s.rhythmBar}
                style={{ height: `${Math.max(12, Math.round((count / maxMonth) * 100))}%` }}
                data-empty={count === 0}
              />
              <em>{i + 1}</em>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className={s.importerBody}>
          <p className={s.importerDesc}>
            모든 파일은 서버로 전송되지 않고 내 브라우저 안에서만 읽힌 뒤 암호화 금고에 저장됩니다.
          </p>
          <div className={s.importerActions}>
            <input
              ref={fileRef}
              type="file"
              accept=".ics,.zip,.txt,.csv,text/calendar"
              hidden
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <Button variant="solid" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Upload size={15} /> {busy ? '읽는 중…' : 'Google / Apple .ics · .zip 불러오기'}
            </Button>
            <a
              className={s.extLink}
              href="https://calendar.google.com/calendar/u/0/r/settings/export"
              target="_blank"
              rel="noreferrer"
            >
              Google 캘린더 내보내기 열기 <ExternalLink size={13} />
            </a>
          </div>
          <div className={s.pasteRow}>
            <textarea
              rows={2}
              placeholder="Apple 메모·미리 알림에서 복사한 줄을 붙여넣어도 돼요 (예: 2026-08-15 부산 바다, 10월 3일 가을 소풍)"
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
            />
            <Button variant="pill" type="button" disabled={!paste.trim()} onClick={handlePaste}>
              줄 불러오기
            </Button>
          </div>
          {insights.highlights.length > 0 && (
            <div className={s.chips} aria-label="불러온 2026년 주요 순간">
              {insights.highlights.slice(0, 10).map((e) => (
                <span key={e.id} className={s.chip}>
                  <time>{e.date.slice(5)}</time> {e.title}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {notice && (
        <p className={s.importNotice} role="status">
          {notice}
        </p>
      )}
    </div>
  )
}

function Yearbook({ diary, change, step, go, read, reading, embedded, finish }: Props & Navigation) {
  const reduced = useReducedMotion()
  const page = reading ? questions.length : step
  const previous = useRef(page)
  const sheet = useRef<HTMLElement>(null)
  const direction = Math.sign(page - previous.current)
  useLayoutEffect(() => {
    if (previous.current === page) return
    previous.current = page
    const book = sheet.current
    if (embedded || !book) return
    book.querySelector('h2')?.focus({ preventScroll: true })
    if (book.getBoundingClientRect().top < 0) {
      book.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
    }
  }, [page, embedded, reduced])

  return (
    <section className={s.book} ref={sheet} aria-label="나의 2026 회고록">
      {!embedded && <MemoryImporter diary={diary} change={change} />}
      <div className={s.paper}>
        <Chapters answers={diary.answers} step={page} go={go} />
        <motion.div
          className={s.leaf}
          key={page}
          initial={reduced || !direction ? false : { opacity: 0, x: direction * 13, rotateY: direction * 11 }}
          animate={{ opacity: 1, x: 0, rotateY: 0 }}
          transition={spring}
        >
          {reading ? (
            <Reading answers={diary.answers} step={step} go={go} finish={finish} />
          ) : (
            <Question diary={diary} change={change} step={step} go={go} read={read} finish={finish} />
          )}
        </motion.div>
      </div>
    </section>
  )
}

function Question({ diary, change, step, go, read, finish }: Props & Navigation) {
  const { answers } = diary
  const question = questions[step]
  const answer = answers[step]
  const last = step === questions.length - 1
  const next = () => (last ? (read || finish)() : go(step + 1))
  const [idea, setIdea] = useState(-1)
  const [overLimit, setOverLimit] = useState(false)
  const titleId = useId()
  const word = step === 0
  const options = question.options
  const selected = word ? answer : answer.split('\n')[0]
  const count = answers.filter((line) => line.trim()).length

  const update = (value: string) => {
    setOverLimit(false)
    change(editAnswer(diary, step, value))
  }
  const select = (choice: string) => {
    if (word) return update(choice === answer ? '' : choice)
    const text = chooseMood(answer, choice)
    if (text === null) setOverLimit(true)
    else update(text)
  }

  return (
    <>
      <div className={s.prompt}>
        <h2 tabIndex={-1} id={titleId}>
          {question.title}
        </h2>
        <ReviewStamp step={step} className={s.stamp} />
      </div>
      {options && (
        <ChoiceGroup
          label={question.label + ' 선택'}
          className={s.choices}
          value={selected}
          onChange={select}
          options={options.map((value) => ({ value, content: value }))}
        />
      )}
      {overLimit && (
        <p role="alert" className={s.limit}>
          마음도 함께 담으려면 글을 조금 줄여 주세요
        </p>
      )}
      {word ? (
        <input
          className={s.words}
          autoComplete="off"
          enterKeyHint="next"
          placeholder={question.hint}
          aria-label={question.label}
          aria-describedby={titleId}
          maxLength={shortAnswerLimit}
          value={answer}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (!e.repeat && !e.nativeEvent.isComposing && e.key === 'Enter') {
              e.preventDefault()
              next()
            }
          }}
        />
      ) : (
        <textarea
          className={s.words}
          placeholder={question.hint}
          aria-label={question.label}
          aria-describedby={titleId}
          rows={4}
          maxLength={longAnswerLimit}
          value={answer}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) {
              e.preventDefault()
              next()
            }
          }}
        />
      )}
      <div className={s.margin}>
        <Button
          className={s.hint}
          onClick={() => setIdea((value) => (value + 1 === prompts[step].length ? -1 : value + 1))}
          aria-label={idea < 0 ? undefined : idea + 1 === prompts[step].length ? '힌트 접기' : '힌트 바꾸기'}
        >
          {idea < 0 ? <Feather aria-hidden size={16} /> : <RotateCw aria-hidden size={14} />}
          <span aria-live="polite">{idea < 0 ? '기억이 잘 안 난다면' : prompts[step][idea]}</span>
        </Button>
        <CharacterCount value={answer} max={word ? shortAnswerLimit : longAnswerLimit} />
      </div>
      <div className={s.actions}>
        <Button disabled={!step} className={s.secondary} onClick={() => go(step - 1)}>
          <ChevronLeft size={16} /> 이전
        </Button>
        {read && !last ? (
          <Button className={s.contents} onClick={read} aria-description={count + '개 작성'}>
            <BookOpen size={16} /> 모아 읽기
          </Button>
        ) : (
          <span className={s.count} aria-label={questions.length + '개 질문 중 ' + (step + 1) + '번째'}>
            {step + 1} / {questions.length}
          </span>
        )}
        <Button className={s.primary} onClick={next}>
          {last ? (read ? '모아 읽기' : '결산 꾸미기') : answer.trim() ? '다음' : '건너뛰기'}
          <ArrowRight size={17} />
        </Button>
      </div>
    </>
  )
}

function Reading({
  answers,
  step,
  go,
  finish,
}: Pick<Navigation, 'step' | 'go'> & {
  answers: string[]
  finish: () => void
}) {
  const { pages, missing } = yearReading(answers)
  const headline = answers[0]?.trim()
  const passages = pages.filter((page) => page.step > 0)
  return (
    <>
      <div className={s.intro}>
        <div>
          <p>2026 · 나의 연말 결산</p>
          <h2 tabIndex={-1}>
            {headline ? (
              <>
                올해는 나에게
                <br />
                <em>{headline}</em>
                {ending(headline)}
              </>
            ) : pages.length ? (
              '내가 간직한 순간들'
            ) : (
              '어느 장부터 써 볼까요?'
            )}
          </h2>
          {headline && (
            <Button className={s.edit} onClick={() => go(0)}>
              <PencilLine size={14} /> 한 단어 고치기
            </Button>
          )}
        </div>
        <img src="/atelier/book.webp" width={165} height={165} alt="" />
      </div>
      {passages.length > 0 && (
        <div className={s.reading}>
          {passages.map(({ label, step, answer }) => (
            <section key={label}>
              <Button className={s.edit} onClick={() => go(step)} aria-label={label + ' 고치기'}>
                <span>{String(step + 1).padStart(2, '0')}</span> {label}
                <PencilLine size={14} />
              </Button>
              <p>{answer}</p>
            </section>
          ))}
        </div>
      )}
      <div className={s.actions}>
        <Button className={s.secondary} onClick={() => go(missing < 0 ? step : missing)}>
          <ChevronLeft size={17} />
          {pages.length === 0 ? '첫 장 쓰기' : missing < 0 ? '고쳐 쓰기' : '빈 장 채우기'}
        </Button>
        <Button className={s.primary} onClick={finish}>
          결산 꾸미기 <ArrowRight size={17} />
        </Button>
      </div>
    </>
  )
}
