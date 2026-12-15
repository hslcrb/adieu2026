import Art from './Art'
import { ArrowRight, ChevronLeft, CalendarDays, Sparkles } from 'lucide-react'
import { questions, type Editor } from '../lib/diary'

export default function Review({ diary: d, change, finish }: Editor & { finish: () => void }) {
  const i = d.step,
    q = questions[i],
    answer = d.answers[i]
  const update = (value: string) => change({ answers: d.answers.map((a, j) => (j === i ? value : a)) })
  const next = () => (i === questions.length - 1 ? finish() : change({ step: i + 1 }))
  return (
    <section className="review">
      <div className="progress" aria-label="회고 질문">
        {questions.map(({ label }, j) => (
          <button
            key={label}
            onClick={() => change({ step: j })}
            aria-label={label}
            aria-current={i === j ? 'step' : undefined}
            data-filled={!!d.answers[j].trim()}
          />
        ))}
      </div>
      <div className="question" key={i}>
        <b>
          <Sparkles size={16} /> {q.label} &nbsp; {i + 1} / {questions.length}
        </b>
        <h2>{q.title}</h2>
        {q.options && (
          <div className="pills">
            {q.options.map((m, j) => (
              <button key={m} className="pill" aria-pressed={answer === m} onClick={() => update(m)}>
                {i === 3 && (
                  <Art
                    id={['flower', 'wave', 'clover', 'planet', 'star', 'heart'][j]}
                    size={23}
                    decorative
                  />
                )}
                {m}
              </button>
            ))}
          </div>
        )}
        {i === 0 ? (
          <input
            autoComplete="off"
            placeholder={q.hint}
            aria-label={q.label}
            maxLength={18}
            value={answer}
            onChange={(e) => update(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === 'Enter') next()
            }}
          />
        ) : (
          <textarea
            placeholder={q.hint}
            aria-label={q.label}
            rows={4}
            maxLength={500}
            value={answer}
            onChange={(e) => update(e.target.value)}
          />
        )}
        {i > 0 && <small className="counter">{answer.length} / 500</small>}
        {i > 0 && d.entries.length > 0 && (
          <label className="picker">
            <CalendarDays size={18} />
            <select
              aria-label="캘린더에서 떠올리기"
              value=""
              onChange={(e) => {
                const item = d.entries[+e.target.value]
                if (item)
                  update([answer, item.date + ' ' + item.title].filter(Boolean).join('\n').slice(0, 500))
              }}
            >
              <option value="" disabled>
                캘린더에서 떠올리기
              </option>
              {d.entries.map((e, i) => (
                <option key={e.id} value={i}>
                  {e.date} · {e.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="spread">
        <button disabled={!i} className="textBtn" onClick={() => change({ step: i - 1 })}>
          <ChevronLeft size={17} />
          이전
        </button>
        <button className="solid" onClick={next}>
          {i === questions.length - 1 ? '다이어리 꾸미기' : answer.trim() ? '다음' : '건너뛰기'}
          <ArrowRight size={18} />
        </button>
      </div>
    </section>
  )
}
