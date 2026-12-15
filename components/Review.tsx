import Art from './Art'
import { ArrowRight, ChevronLeft, CalendarDays, Sparkles } from 'lucide-react'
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

function QuestionProgress({ diary, change }: Editor) {
  return (
    <div className="progress" role="group" aria-label="회고 질문">
      {questions.map(({ label }, index) => (
        <Button
          key={label}
          onClick={() => change({ step: index })}
          aria-label={label}
          aria-current={diary.step === index ? 'step' : undefined}
          data-filled={!!diary.answers[index].trim()}
        />
      ))}
    </div>
  )
}

export default function Review({ diary, change, finish }: Editor & { finish: () => void }) {
  const { step, answers, entries } = diary
  const question = questions[step]
  const answer = answers[step]
  const last = step === questions.length - 1
  const next = () => (last ? finish() : change({ step: step + 1 }))
  const update = (value: string) => change({ answers: answers.map((a, j) => (j === step ? value : a)) })
  return (
    <section className="review">
      <QuestionProgress diary={diary} change={change} />
      <div className="question" key={step}>
        <b>
          <Sparkles size={16} /> {question.label} &nbsp; {step + 1} / {questions.length}
        </b>
        <h2>{question.title}</h2>
        {question.options && (
          <ChoiceGroup
            label={question.label + ' 선택'}
            className="pills"
            variant="pill"
            value={answer}
            onChange={update}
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
      </div>
      <div className="spread">
        <Button disabled={!step} variant="textBtn" onClick={() => change({ step: step - 1 })}>
          <ChevronLeft size={17} />
          이전
        </Button>
        <Button variant="solid" onClick={next}>
          {last ? '다이어리 꾸미기' : answer.trim() ? '다음' : '건너뛰기'}
          <ArrowRight size={18} />
        </Button>
      </div>
    </section>
  )
}
