import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download, Upload, X } from 'lucide-react'
import { calendarFits, newRecords, toCSV, type Entry } from '../lib/calendar'
import { Button, IconButton } from './ui/Button'
import { FileButton } from './ui/FileButton'
import s from './Calendar.module.css'

export const calendarFull = '기록 공간이 부족해요. CSV로 내려받고 오래된 기록을 정리해 주세요'

function saveCSV(data: Entry[], filename: string) {
  const url = URL.createObjectURL(new Blob([toCSV(data)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export function CalendarTransfer({
  mode,
  entries,
  year,
  onImport,
  close,
}: {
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
      const worker = new Worker(new URL('../lib/calendar.worker.ts', import.meta.url), {
        type: 'module',
      })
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
      const timer = window.setTimeout(
        () => done('파일 처리 시간이 길어져 멈췄어요. 더 작은 파일로 시도해 주세요'),
        15000,
      )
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

  return (
    <section className={s.transfer} aria-label="기록 파일">
      <IconButton className={s.close} label="닫기" onClick={close}>
        <X size={18} />
      </IconButton>
      {mode === 'export' ? (
        <>
          <h3>CSV로 내보내기</h3>
          <p>
            모든 연도의 기록 {entries.length}개를 암호화하지 않은 파일로 저장해요. 나만 볼 수 있는 곳에
            보관해 주세요
          </p>
          <Button
            className={s.solid}
            onClick={() => {
              saveCSV(entries, 'adieu-calendar')
              close()
            }}
          >
            <Download size={16} /> CSV 내려받기
          </Button>
        </>
      ) : (
        <>
          <h3>기록 가져오기</h3>
          <p>
            <a
              target="_blank"
              rel="noreferrer"
              href="https://support.google.com/calendar/answer/37111?hl=ko"
            >
              Google Calendar 내보내기
            </a>
            로 받은 ICS 또는 ZIP에서 {year}년 일정의 제목과 시작 일시만 한국 시간으로 가져와요
          </p>
          <p>
            책과 구매 기록은 연도 제한 없이 CSV로 가져올 수 있어요{' '}
            <Button className={s.link} onClick={() => saveCSV([], 'adieu-template')}>
              CSV 양식 받기
            </Button>
          </p>
          <details>
            <summary>CSV 작성 방법</summary>
            <p>
              첫 줄에 날짜, 종류, 제목, 메모, 시간을 적어 주세요. 날짜(2026-12-24)와 제목은 필수예요.
              종류는 일정, 읽은 책, 산 것 중 하나로, 시간은 18:30처럼 써 주세요. UTF-8 형식으로 저장해
              주세요
            </p>
          </details>
          {parsed && (
            <div className={s.preview} role="status">
              <strong>
                {parsed.length
                  ? '새 기록 ' + added.length + '개 · 중복 ' + (parsed.length - added.length) + '개'
                  : '가져올 기록이 없어요'}
              </strong>
              {added.slice(0, 3).map((item) => (
                <div key={item.id}>
                  {item.date}　{item.title}
                </div>
              ))}
              {added.length > 3 && <div>외 {added.length - 3}개</div>}
              {!fits && <p className={s.error}>{calendarFull}</p>}
            </div>
          )}
          {message && (
            <p role="alert" className={s.error}>
              {message}
            </p>
          )}
          <div className={s.actions}>
            <FileButton className={s.outline} busy={busy} accept=".ics,.zip,.csv" onFile={read}>
              <Upload size={16} />
              {busy ? '읽는 중' : '파일 선택'}
            </FileButton>
            {added.length > 0 && (
              <Button className={s.solid} disabled={!fits} onClick={() => onImport(added)}>
                <Check size={16} />
                {added.length}개 추가
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
