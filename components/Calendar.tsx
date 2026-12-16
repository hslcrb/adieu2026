'use client'

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  PartyPopper,
  Sparkles,
  Trees,
  Upload,
  X,
} from 'lucide-react'
import {
  atMidnight,
  calendarFits,
  isoDay,
  kinds,
  koreaToday,
  milestones,
  monthGrid,
  shiftMonth,
  validDay,
  type Entry,
} from '../lib/calendar'
import { usePageQuery } from '../lib/use-page-query'
import { Button, IconButton } from './ui/Button'
import { ChoiceGroup } from './ui/ChoiceGroup'
import { EntryEditor, EntryKinds, EntryList } from './CalendarEntries'
import { CalendarTransfer, calendarFull } from './CalendarTransfer'
import s from './Calendar.module.css'

type Kind = Entry['kind']
type Props = { entries: Entry[]; onChange: (entries: Entry[]) => void }
const labels = ['일', '월', '화', '수', '목', '금', '토']
const choices = Object.keys(kinds) as Kind[]
const spring = { type: 'spring', stiffness: 450, damping: 31 } as const
const closePanel = { view: null, year: null, entry: null }

function dayLabel(date: string) {
  const d = atMidnight(date)
  return d.getUTCMonth() + 1 + '월 ' + d.getUTCDate() + '일 ' + labels[d.getUTCDay()] + '요일'
}

function markIcon(date: string) {
  if (date === '2026-12-25') return Trees
  if (date === '2027-01-01') return PartyPopper
  if (date === '2027-01-08') return GraduationCap
  return Sparkles
}

function Pager({
  unit,
  step,
  children,
  first,
  last,
}: {
  unit: '달' | '해'
  step: (delta: number) => void
  children: ReactNode
  first?: boolean
  last?: boolean
}) {
  return (
    <div className={s.controls}>
      <IconButton disabled={first} label={'이전 ' + unit} onClick={() => step(-1)}>
        <ChevronLeft size={20} />
      </IconButton>
      {children}
      <IconButton disabled={last} label={'다음 ' + unit} onClick={() => step(1)}>
        <ChevronRight size={20} />
      </IconButton>
    </div>
  )
}

function MonthPicker({
  date,
  year,
  onYear,
  select,
}: {
  date: string
  year: number
  onYear: (year: number) => void
  select: (date: string) => void
}) {
  const yearOffset = (year - Number(date.slice(0, 4))) * 12
  const month = Number(date.slice(5, 7))
  return (
    <div className={s.picker}>
      <Pager unit="해" first={year <= 1000} last={year >= 9999} step={(delta) => onYear(year + delta)}>
        <strong>{year}년</strong>
      </Pager>
      <ChoiceGroup
        className={s.months}
        label="월 선택"
        value={yearOffset ? 0 : month}
        options={Array.from({ length: 12 }, (_, index) => ({
          value: index + 1,
          content: index + 1 + '월',
        }))}
        onChange={(number) => select(shiftMonth(date, yearOffset + number - month))}
      />
    </div>
  )
}

export default function Calendar({ entries, onChange }: Props) {
  const [params, setQuery] = usePageQuery()
  const reduce = useReducedMotion()
  const layoutId = useId()
  const [today, setToday] = useState(koreaToday)
  const view = params.get('view')
  const transfer = view === 'import' || view === 'export' ? view : null
  const requestedYear = params.get('year') || ''
  const pickerYear = /^[1-9]\d{3}$/.test(requestedYear) ? Number(requestedYear) : null
  const entryId = params.get('entry')
  const entry = view === 'edit' ? entries.find((item) => item.id === entryId) : undefined
  const editing = view === 'new' || !!entry
  const requestedDay = params.get('date') || ''
  const date = validDay(requestedDay) ? requestedDay : entry?.date || today
  const kind = choices.find((k) => k === params.get('kind')) ?? null
  const filter = editing ? null : kind
  const [notice, setNotice] = useState('')
  const selected = useRef<HTMLButtonElement>(null)
  const month = date.slice(0, 7)
  const year = +date.slice(0, 4)
  const monthNum = +date.slice(5, 7)
  const monthEntries = useMemo(
    () =>
      entries
        .filter((item) => item.date.startsWith(month))
        .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))),
    [entries, month],
  )
  const perDay = useMemo(() => {
    const days = new Map<string, Entry[]>()
    for (const item of entries) {
      if (!days.has(item.date)) days.set(item.date, [])
      days.get(item.date)!.push(item)
    }
    return days
  }, [entries])
  const visible = monthEntries.filter((item) => (filter ? item.kind === filter : item.date === date))
  const Mark = markIcon(date)
  useEffect(() => {
    const interval = window.setInterval(() => setToday(koreaToday()), 60000)
    return () => window.clearInterval(interval)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  function select(day: string, keepFilter = false, replace = false) {
    if (!validDay(day)) return
    setNotice('')
    setQuery(
      { date: day, year: null, kind: keepFilter || editing ? kind : null },
      { replace: editing || pickerYear !== null || replace },
    )
  }
  function navigate(e: KeyboardEvent) {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (!(e.key in deltas)) return
    e.preventDefault()
    const day = atMidnight(date)
    day.setUTCDate(day.getUTCDate() + deltas[e.key])
    select(isoDay(day), false, e.repeat)
    requestAnimationFrame(() => selected.current?.focus())
  }
  function edit(entry?: Entry) {
    setNotice('')
    setQuery({
      view: entry ? 'edit' : 'new',
      entry: entry?.id ?? null,
      year: null,
      date: entry?.date ?? date,
      kind: entry ? null : filter,
    })
  }
  function showDay(day: string) {
    setQuery({ ...closePanel, kind: null, date: day }, { replace: true })
  }
  function toggleTransfer(mode: 'import' | 'export') {
    const closing = mode === transfer
    setQuery(
      { ...closePanel, view: closing ? null : mode, date },
      { replace: closing || pickerYear !== null },
    )
  }
  function update(draft: Entry, remove = false) {
    const entry = { ...draft, title: draft.title.trim(), id: draft.id || crypto.randomUUID() }
    if (!remove && (!validDay(draft.date) || !entry.title)) {
      return '날짜와 제목을 확인해 주세요'
    }
    const next = entries.filter((item) => item.id !== draft.id)
    if (!remove) next.push(entry)
    if (!remove && !calendarFits(next)) return calendarFull
    onChange(next)
    showDay(remove ? date : entry.date)
    setNotice(remove ? '기록을 지웠어요' : '기록을 저장했어요')
    return ''
  }

  return (
    <div className={s.shell}>
      <div className={s.toolbar}>
        <Button
          className={s.monthName}
          aria-expanded={pickerYear !== null}
          onClick={() =>
            setQuery(
              { date, year: pickerYear === null ? String(year) : null },
              { replace: editing || pickerYear !== null },
            )
          }
        >
          {year}년 {monthNum}월
          <motion.span
            className={s.chevron}
            initial={false}
            animate={{ rotate: pickerYear === null ? 0 : 180 }}
            transition={reduce ? { duration: 0 } : spring}
          >
            <ChevronDown size={19} />
          </motion.span>
        </Button>
        <Pager
          unit="달"
          first={month === '1000-01'}
          last={month === '9999-12'}
          step={(delta) => select(shiftMonth(date, delta), true)}
        >
          <Button onClick={() => select(today)}>오늘</Button>
        </Pager>
        <div className={s.files}>
          <Button
            disabled={editing}
            onClick={() => toggleTransfer('import')}
            aria-expanded={transfer === 'import'}
          >
            <Upload size={16} />
            가져오기
          </Button>
          <Button
            disabled={editing || (!entries.length && transfer !== 'export')}
            onClick={() => toggleTransfer('export')}
            aria-expanded={transfer === 'export'}
          >
            <Download size={16} />
            내보내기
          </Button>
        </div>
      </div>
      {transfer && (
        <CalendarTransfer
          key={transfer + year}
          mode={transfer}
          entries={entries}
          year={year}
          close={() => toggleTransfer(transfer)}
          onImport={(added) => {
            onChange(entries.concat(added))
            showDay(added[0].date)
            setNotice(added.length + '개를 가져왔어요')
          }}
        />
      )}
      <div className={s.spread}>
        <div className={s.left}>
          {pickerYear !== null ? (
            <MonthPicker
              date={date}
              year={pickerYear}
              onYear={(year) => setQuery({ year: String(year) }, { replace: true })}
              select={(day) => select(day, true)}
            />
          ) : (
            <div className={s.page}>
              <div className={s.week}>
                {labels.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
              <motion.div
                key={month}
                initial={reduce ? false : { opacity: 0.55, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={spring}
                className={s.grid}
                onKeyDown={navigate}
                role="group"
                aria-label="날짜 선택"
              >
                {monthGrid(date).map((day) => {
                  const active = day === date
                  const items = perDay.get(day) || []
                  const Sticker = markIcon(day)
                  return (
                    <Button
                      className={s.day}
                      key={day}
                      aria-pressed={active}
                      ref={active ? selected : undefined}
                      tabIndex={active ? 0 : -1}
                      aria-current={day === today ? 'date' : undefined}
                      aria-label={
                        validDay(day)
                          ? dayLabel(day) + ' ' + (milestones[day] || '') + ' 기록 ' + items.length + '개'
                          : undefined
                      }
                      data-adjacent={!day.startsWith(month)}
                      disabled={!validDay(day)}
                      onClick={() => select(day)}
                    >
                      {active && (
                        <motion.span
                          aria-hidden
                          className={s.selection}
                          layoutId={reduce ? undefined : layoutId + month}
                          transition={spring}
                        />
                      )}
                      {milestones[day] && (
                        <span className={s.sticker}>
                          <Sticker size={15} strokeWidth={2.4} />
                        </span>
                      )}
                      <span className={s.number}>{validDay(day) ? Number(day.slice(-2)) : ''}</span>
                      <span className={s.dots}>
                        {choices.map(
                          (kind) =>
                            items.some((item) => item.kind === kind) && <i key={kind} data-kind={kind} />,
                        )}
                      </span>
                    </Button>
                  )
                })}
              </motion.div>
            </div>
          )}
          <EntryKinds
            value={filter}
            entries={monthEntries}
            disabled={editing}
            onChange={(kind) => {
              setQuery({ ...closePanel, date, kind: filter === kind ? null : kind })
              setNotice('')
            }}
          />
        </div>
        <section className={s.notes}>
          <div className={s.noteTop}>
            <h3 aria-live="polite">{filter ? monthNum + '월의 ' + kinds[filter] : dayLabel(date)}</h3>
            {editing || filter ? (
              <IconButton
                label={editing ? '작성 취소' : '필터 해제'}
                onClick={() => showDay(entry?.date ?? date)}
              >
                <X size={19} />
              </IconButton>
            ) : (
              <span>{visible.length}개</span>
            )}
          </div>
          {!filter && milestones[date] && (
            <div className={s.milestone}>
              <Mark size={18} />
              {milestones[date]}
            </div>
          )}
          {editing ? (
            <EntryEditor
              key={entry?.id ?? 'new'}
              entry={entry}
              date={date}
              kind={kind || entry?.kind || 'event'}
              setKind={(kind) => setQuery({ kind }, { replace: true })}
              select={select}
              close={() => showDay(entry?.date ?? date)}
              update={update}
            />
          ) : (
            <EntryList
              key={filter ? month + filter : date}
              visible={visible}
              filter={filter}
              edit={edit}
              notice={view === 'edit' ? '기록을 찾을 수 없어요' : notice}
            />
          )}
        </section>
      </div>
    </div>
  )
}
