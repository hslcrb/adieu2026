import { useEffect, useId, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
import styles from './Review.module.css'
import Art from './Art'
import { ArrowRight, ChevronLeft, CalendarDays, Check } from 'lucide-react'
import { questions, type Editor } from '../lib/diary'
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
  const step = index >= 0 ? index : props.diary.step
  useEffect(() => {
    if (index < 0 && /^\/review\/?$/.test(location.pathname))
      setQuery({ step: String(step + 1) }, { replace: true })
  }, [index, setQuery, step])

  function go(next: number) {
    if (next === step) return
    setQuery({ step: String(next + 1) })
    props.change({ step: next })
  }

  return <Question {...props} step={step} go={go} />
}

function Question({ diary, step, go, change, finish }: Props & { step: number; go: Jump }) {
  const { answers, entries } = diary
  const reduced = useReducedMotion()
  const previous = useRef(step)
  const direction = Math.sign(step - previous.current)
  useEffect(() => {
    previous.current = step
  }, [step])
  const question = questions[step]
  const answer = answers[step]
  const last = step === questions.length - 1
  const next = () => (last ? finish() : go(step + 1))
  const update = (value: string) => change({ step, answers: answers.map((a, j) => (j === step ? value : a)) })
  return (
    <section className="review">
      <QuestionProgress answers={answers} step={step} go={go} />
      <motion.div
        className="question"
        style={{ animation: 'none' }}
        key={step}
        initial={reduced || !direction ? false : { opacity: 0, x: direction * 26 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      >
        <h2 aria-live="polite">{question.title}</h2>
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
              if (!e.nativeEvent.isComposing && e.key === 'Enter') next()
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
        <Button variant="solid" onClick={next}>
          {last ? '다이어리 꾸미기' : answer.trim() ? '다음' : '건너뛰기'}
          <ArrowRight size={18} />
        </Button>
      </div>
    </section>
  )
}
