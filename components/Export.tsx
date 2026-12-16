'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { usePageQuery } from '../lib/use-page-query'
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
    title: '사진과 스티커까지 모든 형식 한 번에',
  },
  {
    id: 'pdf',
    icon: BookOpen,
    label: 'PDF',
    title: '인쇄해서 간직할 A4 사진책',
  },
  {
    id: 'html',
    icon: Globe,
    label: 'HTML',
    title: '인터넷 없이 보는 웹페이지',
  },
  {
    id: 'md',
    icon: FileText,
    label: 'MD',
    title: '사진과 글이 담긴 마크다운 노트',
  },
  {
    id: 'json',
    icon: Braces,
    label: 'JSON',
    title: '다른 앱에서 쓸 수 있는 데이터 파일',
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
          회고 {diary.answers.filter((a) => a.trim()).length}개 · 사진 {diary.photos.length}장
          {diary.room || diary.bio ? ' · 미니홈피' : ''}
          {diary.entries?.length ? ' · 예전 달력 ' + diary.entries.length + '건' : ''}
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
  const reduced = useReducedMotion()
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
                <motion.span
                  layoutId={reduced ? undefined : 'export-format-check'}
                  transition={{ type: 'spring', stiffness: 490, damping: 32 }}
                >
                  <Check size={11} strokeWidth={3} />
                </motion.span>
              )}
            </>
          ),
        }))}
      />
      <p className={s.detail} aria-live="polite">
        <motion.strong
          key={value}
          initial={reduced ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.17 }}
        >
          {current.title}
        </motion.strong>
      </p>
    </>
  )
}

type FileLink = { url: string; filename: string }

export default function Export({ diary }: { diary: Diary }) {
  const [params, setQuery] = usePageQuery()
  const format = formats.find((item) => item.id === params.get('format'))?.id ?? 'zip'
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
  useEffect(() => {
    // History navigation can switch formats while a file is being prepared.
    setProgress('')
    setError('')
    setDownload(null)
    return () => {
      running.current?.abort()
      running.current = null
    }
  }, [format])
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
      if (!job.signal.aborted) setError('파일을 만들지 못했어요. 다시 시도하거나 다른 형식을 골라 주세요')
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
          if (id !== format) setQuery({ format: id })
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
        <span>{mail === 'loading' ? '불러오는 중' : letters ? letters.length + '통' : '연결 실패'}</span>
      </div>
      {mail === 'failed' && include && (
        <div role="alert" className={s.warning}>
          편지를 불러오지 못했어요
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
          <strong>비공개 기록도 담겨요</strong>
          누구나 열 수 있는 파일이에요. 나만 볼 수 있는 곳에 보관해 주세요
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
          <a download={download.filename} href={download.url}>
            {download.filename} 다시 받기
          </a>
        </p>
      )}
    </div>
  )
}
