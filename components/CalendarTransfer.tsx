import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Download, Upload, X } from 'lucide-react'
import { calendarFits, newRecords, toCSV, type Entry } from '../lib/calendar'
import { Button, IconButton } from './ui/Button'
import { FileButton } from './ui/FileButton'
import s from './Calendar.module.css'

export const calendarFull = '달력이 가득 찼어요. 기록을 내려받고 오래된 항목을 정리해 주세요'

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
  const reduce = useReducedMotion()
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
    <motion.section
      className={s.transfer}
      aria-label={mode === 'import' ? '기록 가져오기' : '기록 내보내기'}
      initial={reduce ? false : { opacity: 0.5, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 390, damping: 28 }}
    >
      <IconButton className={s.close} label="닫기" onClick={close}>
        <X size={18} />
      </IconButton>
      {mode === 'export' ? (
        <>
          <h3>{entries.length ? '전체 기록 ' + entries.length + '개' : '내보낼 기록이 없어요'}</h3>
          {entries.length > 0 && <p>누구나 열 수 있는 파일이에요. 안전한 곳에 보관해 주세요</p>}
          <Button
            className={s.solid}
            disabled={!entries.length}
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
          <p>Google 캘린더의 {year}년 일정(ICS·ZIP) 또는 모든 연도의 기록(CSV)</p>
          {parsed && (
            <motion.div
              className={s.preview}
              role="status"
              initial={reduce ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <strong>
                {!parsed.length
                  ? '가져올 기록이 없어요'
                  : !added.length
                    ? '이미 모두 달력에 있어요'
                    : '새 기록 ' +
                      added.length +
                      '개' +
                      (added.length === parsed.length
                        ? ''
                        : ' · 중복 ' + (parsed.length - added.length) + '개 제외')}
              </strong>
              {added.slice(0, 3).map((item) => (
                <div key={item.id}>
                  {item.date}　{item.title}
                </div>
              ))}
              {added.length > 3 && <div>외 {added.length - 3}개</div>}
              {!fits && <p className={s.error}>{calendarFull}</p>}
            </motion.div>
          )}
          {message && (
            <p role="alert" className={s.error}>
              {message}
            </p>
          )}
          <div className={s.actions}>
            <FileButton
              className={added.length ? s.outline : s.solid}
              busy={busy}
              accept=".ics,.zip,.csv"
              onFile={read}
            >
              <Upload size={16} />
              {busy ? '읽는 중' : parsed ? '다시 선택' : '파일 선택'}
            </FileButton>
            {added.length > 0 && (
              <Button className={s.solid} disabled={!fits} onClick={() => onImport(added)}>
                <Check size={16} />
                {added.length}개 추가
              </Button>
            )}
            {!parsed && (
              <>
                <a
                  target="_blank"
                  rel="noreferrer"
                  href="https://support.google.com/calendar/answer/37111?hl=ko"
                >
                  Google 캘린더에서 받기
                </a>
                <Button className={s.link} onClick={() => saveCSV([], 'adieu-template')}>
                  CSV 양식 받기
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </motion.section>
  )
}
