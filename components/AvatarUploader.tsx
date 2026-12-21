'use client'
import { useState, type DragEvent } from 'react'
import { Camera, LoaderCircle, ShieldCheck, Trash2 } from 'lucide-react'
import { photoStyle } from './Hero'
import { Button } from './ui/Button'
import { FileButton } from './ui/FileButton'
import css from './MiniHome.module.css'

export type AvatarControls = {
  url?: string
  bytes?: number
  busy: boolean
  error: string
  onUpload: (file: File) => void
  onRemove: () => void
}

function formatKb(bytes?: number) {
  if (!bytes || bytes <= 0) return ''
  return `${Math.max(1, Math.round(bytes / 1024))}KB`
}

export function AvatarUploader({
  name,
  cover,
  fallbackPhoto,
  controls,
}: {
  name: string
  cover: number
  fallbackPhoto?: string
  controls: AvatarControls
}) {
  const [dragging, setDragging] = useState(false)
  const preview = controls.url || fallbackPhoto

  function onDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    if (!controls.busy) setDragging(true)
  }

  function onDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (controls.busy) return
    const file = e.dataTransfer?.files?.[0]
    if (file) controls.onUpload(file)
  }

  return (
    <section
      className={css.avatarEditor}
      data-dragging={dragging || undefined}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      aria-label="프로필 사진 설정"
    >
      <div className={css.avatarThumb}>
        {preview ? (
          <img src={preview} alt={name + '의 프로필 사진 미리보기'} />
        ) : (
          <div className="film" role="img" aria-label="기본 프로필 표지" style={photoStyle(cover)} />
        )}
      </div>
      <div className={css.avatarMeta}>
        <div className={css.avatarHead}>
          <strong>프로필 사진</strong>
          {controls.url && controls.bytes ? <small>{formatKb(controls.bytes)}</small> : null}
        </div>
        <p className={css.avatarNote}>
          <ShieldCheck size={14} aria-hidden="true" />
          기기에서 EXIF·위치 정보를 지우고 암호화해 저장해요
        </p>
        <div className={css.avatarActions}>
          <FileButton
            variant="solid"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={controls.busy}
            busy={controls.busy}
            busyLabel={
              <>
                <LoaderCircle size={15} />
                암호화·저장 중
              </>
            }
            onFile={controls.onUpload}
          >
            <Camera size={15} />
            {controls.url ? '사진 바꾸기' : '사진 올리기'}
          </FileButton>
          {controls.url && (
            <Button
              variant="textBtn"
              className="danger"
              disabled={controls.busy}
              onClick={controls.onRemove}
            >
              <Trash2 size={14} />
              삭제
            </Button>
          )}
        </div>
        {controls.error && (
          <p className={css.avatarError} role="alert">
            {controls.error}
          </p>
        )}
      </div>
    </section>
  )
}
