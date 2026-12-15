'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import {
  BookOpen, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Download,
  GraduationCap, PartyPopper, Pencil, Plus, ShoppingBag, Sparkles, Trash2, Trees, Upload, X,
} from 'lucide-react'
import {
  atMidnight, calendarFits, isoDay, kinds, koreaToday, milestones, monthGrid,
  newRecords, shiftMonth, toCSV, validDay, type Entry,
} from '../lib/calendar'
import s from './Calendar.module.css'

type Kind = Entry['kind']
type Props = { entries: Entry[]; onChange: (entries: Entry[]) => void }
const labels = ['일', '월', '화', '수', '목', '금', '토']
const icons = { event: CalendarDays, book: BookOpen, buy: ShoppingBag }
const placeholders = { event: '무슨 일이 있었나요?', book: '책 제목', buy: '무엇을 샀나요?' }
const choices = Object.keys(kinds) as Kind[]
const full = '기록 공간이 부족해요. CSV로 내려받고 오래된 기록을 정리해 주세요'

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

function saveCSV(data: Entry[], filename: string) {
  const url = URL.createObjectURL(new Blob([toCSV(data)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

function Transfer({ mode, entries, year, onImport, close }: {
  mode: 'import' | 'export'
  entries: Entry[]
  year: number
  onImport: (added: Entry[]) => void
  close: () => void
}) {
  const [parsed, setParsed] = useState<Entry[] | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const stopReading = useRef<(() => void) | null>(null)
  const added = useMemo(() => newRecords(entries, parsed || []), [entries, parsed])
  const fits = calendarFits(entries.concat(added))
  useEffect(() => () => stopReading.current?.(), [])

  function read(file: File) {
    setParsed(null)
    setMessage('')
    setBusy(true)
    try {
      const worker = new Worker(new URL('../lib/calendar.worker.ts', import.meta.url), { type: 'module' })
      stopReading.current = () => {
        worker.terminate()
        window.clearTimeout(timer)
      }
      const done = (error = '') => {
        stopReading.current?.()
        stopReading.current = null
        setBusy(false)
        setMessage(error)
      }
      const timer = window.setTimeout(() => done('파일 처리 시간이 길어져 멈췄어요. 더 작은 파일로 시도해 주세요'), 15000)
      worker.onmessage = ({ data }) => {
        done(data.error)
        if (data.entries) setParsed(data.entries)
      }
      worker.onerror = () => done('파일을 읽지 못했어요. 새로고침한 뒤 다시 시도해 주세요')
      worker.postMessage({ file, year })
    } catch {
      stopReading.current?.()
      setBusy(false)
      setMessage('이 브라우저에서는 파일을 열 수 없어요')
    }
  }

  const fileInput = useRef<HTMLInputElement>(null)
  return (
    <section className={s.transfer} aria-label="기록 파일">
      <button className={s.close} aria-label="닫기" onClick={close}><X size={18} /></button>
      {mode === 'export' ? <>
        <h3>CSV로 내보내기</h3>
        <p>모든 연도의 기록 {entries.length}개를 암호화하지 않은 파일로 저장해요. 나만 볼 수 있는 곳에 보관해 주세요</p>
        <button className={s.solid} onClick={() => { saveCSV(entries, 'adieu-calendar'); close() }}>
          <Download size={16} /> CSV 내려받기
        </button>
      </> : <>
        <h3>기록 가져오기</h3>
        <p>
          <a target="_blank" rel="noreferrer" href="https://support.google.com/calendar/answer/37111?hl=ko">Google Calendar 내보내기</a>
          로 받은 ICS 또는 ZIP에서 {year}년 일정의 제목과 시작 일시만 한국 시간으로 가져와요
        </p>
        <p>책과 구매 기록은 연도 제한 없이 CSV로 가져올 수 있어요{' '}
          <button className={s.link} onClick={() => saveCSV([], 'adieu-template')}>CSV 양식 받기</button>
        </p>
        <details>
          <summary>CSV 작성 방법</summary>
          <p>첫 줄에 날짜, 종류, 제목, 메모, 시간을 적어 주세요. 날짜(2026-12-24)와 제목은 필수예요. 종류는 일정, 읽은 책, 산 것 중 하나로, 시간은 18:30처럼 써 주세요. UTF-8 형식으로 저장해 주세요</p>
        </details>
        <input hidden ref={fileInput} type="file" accept=".ics,.zip,.csv" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) read(file)
        }} />
        {parsed && <div className={s.preview} role="status">
          <strong>{parsed.length ? '새 기록 ' + added.length + '개 · 중복 ' + (parsed.length - added.length) + '개' : '가져올 기록이 없어요'}</strong>
          {added.slice(0, 3).map(item => <div key={item.id}>{item.date}　{item.title}</div>)}
          {added.length > 3 && <div>외 {added.length - 3}개</div>}
          {!fits && <p className={s.error}>{full}</p>}
        </div>}
        {message && <p role="alert" className={s.error}>{message}</p>}
        <div className={s.actions}>
          <button className={s.outline} disabled={busy} onClick={() => fileInput.current?.click()}>
            <Upload size={16} />{busy ? '읽는 중' : '파일 선택'}
          </button>
          {added.length > 0 && <button className={s.solid} disabled={!fits} onClick={() => onImport(added)}>
            <Check size={16} />{added.length}개 추가
          </button>}
        </div>
      </>}
    </section>
  )
}

export default function Calendar({ entries, onChange }: Props) {
  const [today, setToday] = useState(koreaToday)
  const [date, setDate] = useState(today)
  const [filter, setFilter] = useState<Kind | null>(null)
  const [pickerYear, setPickerYear] = useState<number | null>(null)
  const [draft, setDraft] = useState<Entry | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [transfer, setTransfer] = useState<'import' | 'export' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const selected = useRef<HTMLButtonElement>(null)
  const month = date.slice(0, 7)
  const year = +date.slice(0, 4)
  const monthNum = +date.slice(5, 7)
  const monthEntries = useMemo(() => entries.filter(item => item.date.startsWith(month))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))), [entries, month])
  const perDay = useMemo(() => {
    const days = new Map<string, Entry[]>()
    for (const item of entries) {
      if (!days.has(item.date)) days.set(item.date, [])
      days.get(item.date)!.push(item)
    }
    return days
  }, [entries])
  const visible = monthEntries.filter(item => filter ? item.kind === filter : item.date === date)
  const Mark = markIcon(date)
  useEffect(() => {
    const interval = window.setInterval(() => setToday(koreaToday()), 60000)
    return () => window.clearInterval(interval)
  }, [])

  function select(day: string, keepFilter = false) {
    if (!validDay(day)) return
    setDate(day)
    setPickerYear(null)
    setNotice('')
    if (draft) setDraft({ ...draft, date: day })
    if (!keepFilter) setFilter(null)
  }
  function navigate(e: KeyboardEvent) {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (!(e.key in deltas)) return
    e.preventDefault()
    const day = atMidnight(date)
    day.setUTCDate(day.getUTCDate() + deltas[e.key])
    select(isoDay(day))
    requestAnimationFrame(() => selected.current?.focus())
  }
  function edit(entry?: Entry) {
    setTransfer(null)
    setNotice('')
    setConfirmDelete(false)
    setError('')
    setDraft(entry || { id: '', date, kind: filter || 'event', title: '', note: '' })
    if (entry) setDate(entry.date)
    setFilter(null)
  }
  function update(remove = false) {
    if (!draft) return
    const entry = { ...draft, title: draft.title.trim(), id: draft.id || crypto.randomUUID() }
    if (!remove && (!validDay(draft.date) || !entry.title)) {
      setError('날짜와 제목을 확인해 주세요')
      return
    }
    const next = entries.filter(item => item.id !== draft.id)
    if (!remove) next.push(entry)
    if (!remove && !calendarFits(next)) return setError(full)
    onChange(next)
    if (!remove) select(entry.date)
    setDraft(null)
    setNotice(remove ? '기록을 지웠어요' : '기록을 저장했어요')
  }

  return (
    <div className={s.shell}>
      <div className={s.toolbar}>
        <button className={s.monthName} aria-expanded={pickerYear !== null} onClick={() => setPickerYear(pickerYear === null ? year : null)}>
          {year}년 {monthNum}월 <ChevronDown size={19} />
        </button>
        <div className={s.controls}>
          <button aria-label="이전 달" onClick={() => select(shiftMonth(date, -1), true)}><ChevronLeft size={20} /></button>
          <button onClick={() => select(today)}>오늘</button>
          <button aria-label="다음 달" onClick={() => select(shiftMonth(date, 1), true)}><ChevronRight size={20} /></button>
        </div>
        <div className={s.files}>
          <button disabled={!!draft} onClick={() => setTransfer(transfer === 'import' ? null : 'import')} aria-expanded={transfer === 'import'}>
            <Upload size={16} />가져오기
          </button>
          <button disabled={!!draft || !entries.length} onClick={() => setTransfer(transfer === 'export' ? null : 'export')} aria-expanded={transfer === 'export'}>
            <Download size={16} />내보내기
          </button>
        </div>
      </div>
      {transfer && <Transfer key={transfer + year} mode={transfer} entries={entries} year={year}
        close={() => setTransfer(null)} onImport={added => {
          onChange(entries.concat(added))
          select(added[0].date)
          setNotice(added.length + '개를 가져왔어요')
          setTransfer(null)
        }} />}
      <div className={s.spread}>
        <div className={s.left}>
          {pickerYear !== null ? <div className={s.picker}>
            <div className={s.controls}>
              <button disabled={pickerYear <= 1000} aria-label="이전 해" onClick={() => setPickerYear(pickerYear - 1)}><ChevronLeft size={20} /></button>
              <strong>{pickerYear}년</strong>
              <button disabled={pickerYear >= 9999} aria-label="다음 해" onClick={() => setPickerYear(pickerYear + 1)}><ChevronRight size={20} /></button>
            </div>
            <div className={s.months}>
              {Array.from({ length: 12 }, (_, i) => <button key={i} aria-pressed={year === pickerYear && monthNum === i + 1} onClick={() => select(shiftMonth(date, (pickerYear - year) * 12 + i + 1 - monthNum))}>{i + 1}월</button>)}
            </div>
          </div> : <div className={s.page}>
            <div className={s.week}>{labels.map(label => <span key={label}>{label}</span>)}</div>
            <div className={s.grid} onKeyDown={navigate} role="group" aria-label="날짜 선택">
              {monthGrid(date).map(day => {
                const active = day === date
                const items = perDay.get(day) || []
                const Sticker = markIcon(day)
                return <button className={s.day} key={day} aria-pressed={active}
                  ref={active ? selected : undefined} tabIndex={active ? 0 : -1}
                  aria-current={day === today ? 'date' : undefined}
                  aria-label={validDay(day) ? dayLabel(day) + ' ' + (milestones[day] || '') + ' 기록 ' + items.length + '개' : undefined}
                  data-adjacent={!day.startsWith(month)} disabled={!validDay(day)} onClick={() => select(day)}>
                  {milestones[day] && <span className={s.sticker}><Sticker size={15} strokeWidth={2.4} /></span>}
                  <span className={s.number}>{validDay(day) ? Number(day.slice(-2)) : ''}</span>
                  <span className={s.dots}>
                    {choices.map(kind => items.some(item => item.kind === kind) && <i key={kind} data-kind={kind} />)}
                  </span>
                </button>
              })}
            </div>
          </div>}
          <div className={s.filters} aria-label="이달의 기록">
            {choices.map(kind => {
              const Icon = icons[kind]
              return <button key={kind} data-kind={kind} disabled={!!draft} aria-pressed={filter === kind} onClick={() => {
                setFilter(filter === kind ? null : kind)
                setNotice('')
              }}>
                <Icon size={16} strokeWidth={2.2} />{kinds[kind]}<b>{monthEntries.filter(item => item.kind === kind).length}</b>
              </button>
            })}
          </div>
        </div>
        <section className={s.notes}>
          <div className={s.noteTop}>
            <h3 aria-live="polite">{filter ? monthNum + '월의 ' + kinds[filter] : dayLabel(date)}</h3>
            {draft || filter ? <button aria-label={draft ? '작성 취소' : '필터 해제'} onClick={() => { setDraft(null); setFilter(null) }}><X size={19} /></button>
              : <span>기록 {visible.length}</span>}
          </div>
          {!filter && milestones[date] && <div className={s.milestone}><Mark size={18} />{milestones[date]}</div>}
          {draft ? <form className={s.form} onSubmit={e => { e.preventDefault(); update() }}>
            <div className={s.types} aria-label="기록 종류">
              {choices.map(kind => <button key={kind} type="button" data-kind={kind} aria-pressed={draft.kind === kind}
                onClick={() => setDraft({ ...draft, kind })}>{kinds[kind]}</button>)}
            </div>
            <label>{draft.kind === 'book' ? '책 제목' : '제목'}
              <input autoFocus required maxLength={300} value={draft.title} placeholder={placeholders[draft.kind]}
                onChange={e => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <div className={s.dates}>
              <label>날짜<input type="date" required min="1000-01-01" max="9999-12-31" value={draft.date} onChange={e => {
                const day = e.target.value
                if (validDay(day)) select(day)
                else setDraft({ ...draft, date: day })
              }} /></label>
              <label>시간 <small>선택</small><input type="time" value={draft.time || ''} onChange={e => setDraft({ ...draft, time: e.target.value })} /></label>
            </div>
            <label>메모 <small>선택</small>
              <textarea rows={3} maxLength={2000} value={draft.note} onChange={e => setDraft({ ...draft, note: e.target.value })} placeholder="기억하고 싶은 한마디" />
            </label>
            {error && <p className={s.error} role="alert">{error}</p>}
            <div className={s.actions}>
              {confirmDelete ? <>
                <span>지울까요?</span>
                <button type="button" className={s.link} onClick={() => setConfirmDelete(false)}>취소</button>
                <button type="button" className={s.delete} onClick={() => update(true)}>삭제</button>
              </> : <>
                {draft.id && <button className={s.remove} type="button" aria-label="기록 삭제" onClick={() => setConfirmDelete(true)}><Trash2 size={18} /></button>}
                <button type="button" className={s.outline} onClick={() => setDraft(null)}>취소</button>
                <button type="submit" className={s.solid}><Check size={17} />저장</button>
              </>}
            </div>
          </form> : <>
            <div className={s.entries}>
              {visible.map(entry => {
                const Icon = icons[entry.kind]
                return <button key={entry.id} className={s.row} onClick={() => edit(entry)}>
                  <span className={s.rowIcon} data-kind={entry.kind}><Icon size={18} /></span>
                  <span>
                    <small>{filter ? entry.date.slice(5).replace('-', '/') : kinds[entry.kind]} {entry.time}</small>
                    <b>{entry.title}</b>
                    {entry.note && <span className={s.memo}>{entry.note}</span>}
                  </span>
                  <Pencil size={15} />
                </button>
              })}
              {!visible.length && <div className={s.blank}>
                <span><Sparkles size={29} strokeWidth={1.65} /></span>
                {filter ? '이달엔 아직 기록이 없어요' : '이날은 무엇을 남길까요?'}
              </div>}
            </div>
            <button className={s.add} onClick={() => edit()}><Plus size={19} strokeWidth={2.6} />{filter ? kinds[filter] + ' 추가' : '기록 추가'}</button>
            {notice && <div className={s.notice} role="status">{notice}</div>}
          </>}
        </section>
      </div>
    </div>
  )
}
