import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
import styles from './Review.module.css'
import Art from './Art'
import { ArrowRight, ChevronLeft, CalendarDays, Check } from 'lucide-react'
import { questions, editAnswer, type Editor } from '../lib/diary'
import type { Entry } from '../lib/calendar'
import { Button } from './ui/Button'
import { CharacterCount } from './ui/Fields'
import { ChoiceGroup } from './ui/ChoiceGroup'

const answerLimit = 500
const moods = ['flower', 'wave', 'clover', 'planet', 'star', 'heart']

function CalendarPrompt({ entries, onPick }: { entries: Entry[]; onPick: (entry: Entry) => void }) {
  if (!entries.length) return null
  return (
    <label className="picker">
      <CalendarDays size={18} />
      <select
        aria-label="캘린더에서 떠올리기"
        value=""
        onChange={(e) => {
          const item = entries[+e.target.value]
          if (item) onPick(item)
        }}
      >
        <option value="" disabled>
          캘린더에서 떠올리기
        </option>
        {entries.map((entry, index) => (
          <option key={entry.id} value={index}>
            {entry.date} · {entry.title}
          </option>
        ))}
      </select>
    </label>
  )
}

const chapterArt = ['star', 'wave', 'bear', 'flower', 'clover', 'heart', 'letter']

type Jump = (step: number) => void

function QuestionProgress({ answers, step, go }: { answers: string[]; step: number; go: Jump }) {
  const marker = useId()
  const reduced = useReducedMotion()
  return (
    <div className={styles.chapters} role="group" aria-label="회고 질문">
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
              <motion.span
                className={styles.marker}
                aria-hidden="true"
                layoutId={reduced ? undefined : marker}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <motion.span
              className={styles.stamp}
              animate={{ rotate: selected && !reduced ? -9 : 0, scale: selected && !reduced ? 1.14 : 1 }}
              transition={{ type: 'spring', stiffness: 460, damping: 22 }}
            >
              <Art id={chapterArt[index]} size={28} decorative />
              {filled && <Check aria-hidden size={12} strokeWidth={3.5} />}
            </motion.span>
            {label}
          </Button>
        )
      })}
    </div>
  )
}

type Props = Editor & { finish: () => void; embedded?: boolean }

export default function Review(props: Props) {
  if (props.embedded)
    return <Question {...props} step={props.diary.step} go={(step) => props.change({ step })} />
  return <ReviewPage {...props} />
}

function ReviewPage(props: Props) {
  const [params, setQuery] = usePageQuery()
  const raw = params.get('step')
  const index = questions.findIndex((_, i) => String(i + 1) === raw)
  const saved = props.diary.step
  const step = index >= 0 ? index : saved
  useEffect(() => {
    // Back/forward and direct links also select a chapter. Ignore stale
    // effects if a second navigation has already changed the address.
    if (!/^\/review\/?$/.test(location.pathname) || new URLSearchParams(location.search).get('step') !== raw)
      return
    if (index < 0) setQuery({ step: String(step + 1) }, { replace: true })
    else if (step !== saved) props.change({ step })
  }, [index, raw, saved, setQuery, step, props.change])

  function go(next: number) {
    if (next === step) return
    setQuery({ step: String(next + 1) })
  }

  return <Question {...props} step={step} go={go} />
}

function Question({ diary, step, go, change, finish, embedded }: Props & { step: number; go: Jump }) {
  const { answers, entries } = diary
  const reduced = useReducedMotion()
  const previous = useRef(step)
  const title = useRef<HTMLHeadingElement>(null)
  const sheet = useRef<HTMLElement>(null)
  const direction = Math.sign(step - previous.current)
  useLayoutEffect(() => {
    if (previous.current === step) return
    previous.current = step
    if (embedded) return
    title.current?.focus({ preventScroll: true })
    if (sheet.current && sheet.current.getBoundingClientRect().top < 0) {
      sheet.current.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
    }
  }, [step, embedded, reduced])
  const question = questions[step]
  const answer = answers[step]
  const last = step === questions.length - 1
  const next = () => (last ? finish() : go(step + 1))
  const update = (value: string) => change(editAnswer(diary, step, value))
  return (
    <section className="review" ref={sheet}>
      <QuestionProgress answers={answers} step={step} go={go} />
      <motion.div
        className="question"
        style={{ animation: 'none' }}
        key={step}
        initial={reduced || !direction ? false : { opacity: 0, x: direction * 26 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      >
        <h2 ref={title} tabIndex={-1}>
          {question.title}
        </h2>
        {question.options && (
          <ChoiceGroup
            label={question.label + ' 선택'}
            className="pills"
            variant="pill"
            value={step === 3 ? answer.split('\n')[0] : answer}
            onChange={(word) => {
              if (step !== 3 || !answer) return update(word)
              const [head, ...rest] = answer.split('\n')
              const body = question.options!.includes(head) ? rest.join('\n') : answer
              const text = body ? word + '\n' + body : word
              if (text.length <= answerLimit) update(text)
            }}
            options={question.options.map((value, index) => ({
              value,
              content: (
                <>
                  {step === 3 && <Art id={moods[index]} size={23} decorative />}
                  {value}
                </>
              ),
            }))}
          />
        )}
        {step === 0 ? (
          <input
            autoComplete="off"
            placeholder={question.hint}
            aria-label={question.label}
            maxLength={18}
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
          <>
            <textarea
              placeholder={question.hint}
              aria-label={question.label}
              rows={4}
              maxLength={answerLimit}
              value={answer}
              onChange={(e) => update(e.target.value)}
              onKeyDown={(e) => {
                if (
                  (e.metaKey || e.ctrlKey) &&
                  e.key === 'Enter' &&
                  !e.repeat &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault()
                  next()
                }
              }}
            />
            <CharacterCount className="counter" value={answer} max={answerLimit} />
            <CalendarPrompt
              entries={entries}
              onPick={(item) => {
                const text = [answer, item.date + ' ' + item.title].filter(Boolean).join('\n')
                update(text.slice(0, answerLimit))
              }}
            />
          </>
        )}
      </motion.div>
      <div className={'spread ' + styles.actions}>
        <Button disabled={!step} variant="textBtn" onClick={() => go(step - 1)}>
          <ChevronLeft size={17} />
          이전
        </Button>
        <span className={styles.count} aria-label={questions.length + '개 질문 중 ' + (step + 1) + '번째'}>
          {step + 1} / {questions.length}
        </span>
        <Button variant="solid" key={step} onClick={next}>
          {last ? '다이어리 꾸미기' : answer.trim() ? '다음' : '건너뛰기'}
          <ArrowRight size={18} />
        </Button>
      </div>
    </section>
  )
}
