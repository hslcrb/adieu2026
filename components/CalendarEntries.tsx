import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { BookOpen, CalendarDays, Check, Pencil, Plus, ShoppingBag, Sparkles, Trash2 } from 'lucide-react'
import { kinds, validDay, type Entry } from '../lib/calendar'
import { Button, IconButton } from './ui/Button'
import s from './Calendar.module.css'

type Kind = Entry['kind']
const icons = { event: CalendarDays, book: BookOpen, buy: ShoppingBag }
const placeholders = { event: '무슨 일이 있었나요?', book: '책 제목', buy: '무엇을 샀나요?' }
const choices = Object.keys(kinds) as Kind[]

export function EntryKinds({
  value,
  onChange,
  entries,
  disabled,
}: {
  value: Kind | null
  onChange: (kind: Kind) => void
  entries?: Entry[]
  disabled?: boolean
}) {
  return (
    <div
      className={entries ? s.filters : s.types}
      aria-label={entries ? '이달의 기록' : '기록 종류'}
      role="group"
    >
      {choices.map((kind) => {
        const Icon = icons[kind]
        return (
          <Button
            key={kind}
            data-kind={kind}
            disabled={disabled}
            aria-pressed={value === kind}
            onClick={() => onChange(kind)}
          >
            {entries && <Icon size={16} strokeWidth={2.2} />}
            {kinds[kind]}
            {entries && <b>{entries.filter((item) => item.kind === kind).length}</b>}
          </Button>
        )
      })}
    </div>
  )
}

type EditorProps = {
  entry?: Entry
  date: string
  kind: Kind
  setKind: (kind: Kind) => void
  select: (date: string) => void
  close: () => void
  update: (draft: Entry, remove?: boolean) => string
}

export function EntryEditor({ entry, date, kind, setKind, select, close, update }: EditorProps) {
  const reduce = useReducedMotion()
  const [title, setTitle] = useState(entry?.title ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [time, setTime] = useState(entry?.time ?? '')
  const [clearedDate, setClearedDate] = useState('')
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const draft = {
    id: entry?.id ?? '',
    date: date === clearedDate ? '' : date,
    title,
    note,
    kind,
    ...(time ? { time } : {}),
  }
  return (
    <motion.form
      initial={reduce ? false : { opacity: 0, y: 12, rotate: -0.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      className={s.form}
      onChange={() => {
        setError('')
        setConfirmDelete(false)
      }}
      onSubmit={(e) => {
        e.preventDefault()
        if (!confirmDelete) setError(update(draft))
      }}
    >
      <EntryKinds value={kind} onChange={setKind} />
      <label>
        {kind === 'book' ? '책 제목' : kind === 'buy' ? '물건 이름' : '제목'}
        <input
          autoFocus
          required
          maxLength={300}
          value={title}
          placeholder={placeholders[kind]}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className={s.dates}>
        <label>
          날짜
          <input
            type="date"
            required
            min="1000-01-01"
            max="9999-12-31"
            value={draft.date}
            onChange={(e) => {
              const day = e.target.value
              if (validDay(day)) {
                setClearedDate('')
                select(day)
              } else setClearedDate(date)
            }}
          />
        </label>
        <label>
          시간 <small>선택</small>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <label>
        메모 <small>선택</small>
        <textarea
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="기억하고 싶은 한마디"
        />
      </label>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.actions}>
        {confirmDelete ? (
          <>
            <span>지울까요?</span>
            <Button className={s.link} onClick={() => setConfirmDelete(false)}>
              취소
            </Button>
            <Button className={s.delete} onClick={() => setError(update(draft, true))}>
              삭제
            </Button>
          </>
        ) : (
          <>
            {draft.id && (
              <IconButton className={s.remove} label="기록 삭제" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={18} />
              </IconButton>
            )}
            <Button className={s.outline} onClick={close}>
              취소
            </Button>
            <Button type="submit" className={s.solid}>
              <Check size={17} />
              저장
            </Button>
          </>
        )}
      </div>
    </motion.form>
  )
}

export function EntryList({
  visible,
  filter,
  edit,
  notice,
}: {
  visible: Entry[]
  filter: Kind | null
  edit: (entry?: Entry) => void
  notice: string
}) {
  const reduce = useReducedMotion()
  return (
    <>
      <motion.div
        className={s.entries}
        initial={reduce ? false : { opacity: 0.35, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16 }}
      >
        {visible.map((entry) => {
          const Icon = icons[entry.kind]
          return (
            <Button key={entry.id} className={s.row} onClick={() => edit(entry)}>
              <span className={s.rowIcon} data-kind={entry.kind}>
                <Icon size={18} />
              </span>
              <span>
                <small>
                  {filter ? entry.date.slice(5).replace('-', '/') : kinds[entry.kind]} {entry.time}
                </small>
                <b>{entry.title}</b>
                {entry.note && <span className={s.memo}>{entry.note}</span>}
              </span>
              <Pencil size={15} />
            </Button>
          )
        })}
        {!visible.length && (
          <div className={s.blank}>
            <span>
              <Sparkles size={29} strokeWidth={1.65} />
            </span>
            {filter ? '이달엔 아직 기록이 없어요' : '어떤 하루였나요?'}
          </div>
        )}
      </motion.div>
      <Button className={s.add} onClick={() => edit()}>
        <Plus size={19} strokeWidth={2.6} />
        {filter ? kinds[filter] + ' 추가' : '기록 추가'}
      </Button>
      {notice && (
        <motion.div
          className={s.notice}
          role="status"
          initial={reduce ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
        >
          {notice}
        </motion.div>
      )}
    </>
  )
}
