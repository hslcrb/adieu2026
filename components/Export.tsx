'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArrowDownToLine,
  BookOpen,
  Braces,
  Check,
  FileText,
  Globe,
  LoaderCircle,
  LockOpen,
  Mail,
  RotateCw,
  X,
} from 'lucide-react'
import { themes, type Diary } from '../lib/diary'
import { makeArchive, stickerURL, type Format } from '../lib/export'
import { listLetters, type InboxLetter } from '../lib/vault'
import { Button, IconButton } from './ui/Button'
import { CheckField } from './ui/Fields'
import { ChoiceGroup } from './ui/ChoiceGroup'
import s from './Export.module.css'

const formats = [
  {
    id: 'zip',
    icon: Archive,
    label: 'ZIP',
    title: '모든 형식 한 번에',
    detail: '아래 네 형식에 사진, 스티커, 편지, 달력 CSV까지 따로 담아요',
  },
  {
    id: 'pdf',
    icon: BookOpen,
    label: 'PDF',
    title: '한 권의 책',
    detail: '사진과 글을 A4 크기의 이미지로 엮어요. 인쇄할 때 좋아요',
  },
  {
    id: 'html',
    icon: Globe,
    label: 'HTML',
    title: '오프라인 웹페이지',
    detail: '인터넷 없이도 사진과 글을 한 페이지에서 볼 수 있어요',
  },
  {
    id: 'md',
    icon: FileText,
    label: 'MD',
    title: '마크다운 노트',
    detail: '글에 사진을 포함해요. 노트 앱에 따라 사진 대신 긴 코드가 보일 수 있어요',
  },
  {
    id: 'json',
    icon: Braces,
    label: 'JSON',
    title: '데이터 파일',
    detail: '다른 도구에서 가공할 수 있도록 사진과 스티커 좌표까지 담아요',
  },
] as const

function ArchivePreview({ diary }: { diary: Diary }) {
  const stamp = diary.marks.at(-1)
  const cover = diary.photos[0]
  return (
    <div className={s.intro}>
      <div className={s.book} style={{ backgroundColor: themes[diary.theme] }} aria-hidden="true">
        <strong>
          Adieu
          <br />
          2026
        </strong>
        {cover ? (
          <img src={cover} className={s.photo} alt="" />
        ) : (
          <div
            className={s.backdrop}
            style={{
              backgroundPosition:
                ((diary.cover % 4) * 100) / 3 + '% ' + (Math.floor(diary.cover / 4) * 100) / 3 + '%',
            }}
          />
        )}
        {stamp && <img className={s.mark} src={stickerURL(stamp.icon)} alt="" />}
      </div>
      <div>
        <h2>
          한 해를 접어
          <br />
          오래 간직하기
        </h2>
        <p>
          회고 {diary.answers.filter((a) => a.trim()).length}개 · 사진 {diary.photos.length}장 · 달력{' '}
          {diary.entries.length}건
        </p>
      </div>
    </div>
  )
}

function FormatPicker({
  value,
  disabled,
  onChange,
}: {
  value: Format
  disabled: boolean
  onChange: (format: Format) => void
}) {
  const current = formats.find((f) => f.id === value)!
  return (
    <>
      <ChoiceGroup
        label="저장 형식"
        className={s.choices}
        value={value}
        disabled={disabled}
        onChange={onChange}
        options={formats.map(({ id, icon: Icon, label, title }) => ({
          value: id,
          label: label + ' ' + title,
          content: (
            <>
              <Icon size={23} strokeWidth={1.7} />
              {label}
              {value === id && (
                <span>
                  <Check size={11} strokeWidth={3} />
                </span>
              )}
            </>
          ),
        }))}
      />
      <p className={s.detail} aria-live="polite">
        <strong>{current.title}</strong>
        {current.detail}
      </p>
    </>
  )
}

type FileLink = { url: string; filename: string }

export default function Export({ diary }: { diary: Diary }) {
  const [format, setFormat] = useState<Format>('zip')
  const [mail, setMail] = useState<InboxLetter[] | 'loading' | 'failed'>('loading')
  const [include, setInclude] = useState(true)
  const [retry, setRetry] = useState(0)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [download, setDownload] = useState<FileLink | null>(null)
  const running = useRef<AbortController | null>(null)
  const downloadLabel = progress || format.toUpperCase() + ' 내려받기'
  const busy = !!progress
  const letters = Array.isArray(mail) ? mail : null
  const unreadable = letters?.filter((item) => item.unreadable).length || 0

  useEffect(() => {
    let closed = false
    listLetters().then(
      (list) => {
        if (!closed) setMail(list)
      },
      () => {
        if (!closed) setMail('failed')
      },
    )
    return () => {
      closed = true
    }
  }, [retry])
  useEffect(() => () => running.current?.abort(), [])
  useEffect(
    () => () => {
      if (download) URL.revokeObjectURL(download.url)
    },
    [download],
  )

  function reset() {
    setDownload(null)
    setError('')
  }

  async function save() {
    if (running.current || (include && !letters)) return
    const job = new AbortController()
    running.current = job
    reset()
    setProgress('기록 모으는 중')
    try {
      const { buildFile } = await import('../lib/export-file')
      job.signal.throwIfAborted()
      const data = makeArchive(diary, include ? letters : null)
      const file = await buildFile(data, format, job.signal, (label) => {
        if (!job.signal.aborted) setProgress(label)
      })
      job.signal.throwIfAborted()
      const filename = 'adieu-2026-' + data.createdAt.slice(0, 10) + '.' + format
      const url = URL.createObjectURL(file)
      setDownload({ filename, url })
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      link.remove()
    } catch {
      if (!job.signal.aborted)
        setError('파일을 만들지 못했어요. 다시 시도하거나 다른 형식을 골라 주세요')
    } finally {
      if (running.current === job) {
        running.current = null
        setProgress('')
      }
    }
  }

  return (
    <div className={s.export}>
      <ArchivePreview diary={diary} />
      <FormatPicker
        value={format}
        disabled={busy}
        onChange={(id) => {
          reset()
          setFormat(id)
        }}
      />
      <div className={s.mail}>
        <CheckField
          checked={include}
          disabled={busy}
          onChange={(value) => {
            reset()
            setInclude(value)
          }}
        >
          <Mail size={18} />
          받은 편지도 담기
        </CheckField>
        <span>
          {mail === 'loading' ? '불러오는 중' : letters ? letters.length + '통' : '연결 실패'}
        </span>
      </div>
      {mail === 'failed' && include && (
        <div role="alert" className={s.warning}>
          편지함에 연결할 수 없어요. 편지를 빼고 저장하려면 체크를 해제해 주세요
          <Button
            type="button"
            onClick={() => {
              setMail('loading')
              setRetry((n) => n + 1)
            }}
          >
            <RotateCw size={15} />
            다시 불러오기
          </Button>
        </div>
      )}
      {!!unreadable && include && (
        <p role="alert" className={s.warning}>
          손상된 편지 {unreadable}통은 받은 날짜만 남아요
        </p>
      )}
      <div className={s.privacy}>
        <LockOpen size={18} strokeWidth={1.8} />
        <p>
          <strong>공유하지 않은 기록까지 담겨요</strong>
          암호화되지 않아 누구나 열 수 있어요. 나만 볼 수 있는 곳에 보관해 주세요. 복구 코드와 공유 키는
          포함하지 않아요
        </p>
      </div>
      <div className={s.actions}>
        <Button
          type="button"
          className={s.save}
          disabled={include && !letters}
          aria-label={downloadLabel}
          busy={busy}
          onClick={save}
        >
          {busy ? <LoaderCircle className={s.spin} size={19} /> : <ArrowDownToLine size={19} />}
          <span role="status">{downloadLabel}</span>
        </Button>
        {busy && (
          <IconButton
            className={s.cancel}
            label="저장 취소"
            onClick={() => {
              running.current?.abort()
              running.current = null
              setProgress('')
            }}
          >
            <X size={19} />
          </IconButton>
        )}
      </div>
      {error && (
        <p role="alert" className={s.warning}>
          {error}
        </p>
      )}
      {download && (
        <p role="status" className={s.success}>
          다운로드가 시작되지 않으면{' '}
          <a download={download.filename} href={download.url}>
            여기를 눌러 저장하세요
          </a>
        </p>
      )}
    </div>
  )
}
