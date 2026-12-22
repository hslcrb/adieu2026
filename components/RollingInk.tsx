'use client'

import { useId, useRef, useState, type PointerEvent } from 'react'
import { inkHeight, inkPointLimit, inkWidth, type InkPoint, type RollingInk } from '../lib/rolling-ink'
import styles from './RollingPaper.module.css'

const viewBox = `0 0 ${inkWidth} ${inkHeight}`

function Strokes({ ink }: { ink: RollingInk }) {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      {ink.map((stroke, index) => stroke.length === 1 ? (
        <circle key={index} cx={stroke[0][0]} cy={stroke[0][1]} r="1.4" fill="currentColor" stroke="none" />
      ) : (
        <polyline key={index} points={stroke.map(([x, y]) => `${x},${y}`).join(' ')} />
      ))}
    </g>
  )
}

export function RollingInkImage({ ink, label }: { ink: RollingInk; label: string }) {
  return (
    <svg className={styles.inkImage} viewBox={viewBox} role="img" aria-label={label}>
      <Strokes ink={ink} />
    </svg>
  )
}

export function RollingInkPad({ ink, onChange, disabled }: {
  ink: RollingInk
  onChange: (ink: RollingInk) => void
  disabled: boolean
}) {
  const heading = useId()
  const pointer = useRef<number | null>(null)
  const draft = useRef<InkPoint[]>([])
  const [activeStroke, setActiveStroke] = useState<InkPoint[]>([])
  const available = inkPointLimit - ink.reduce((total, stroke) => total + stroke.length, 0)
  const atLimit = activeStroke.length >= available

  function addPoint(event: PointerEvent<SVGSVGElement>) {
    if (draft.current.length >= available) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.round((event.clientX - rect.left) / rect.width * inkWidth)
    const y = Math.round((event.clientY - rect.top) / rect.height * inkHeight)
    const point: InkPoint = [Math.max(0, Math.min(inkWidth, x)), Math.max(0, Math.min(inkHeight, y))]
    const last = draft.current.at(-1)
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < 3) return
    draft.current = [...draft.current, point]
    setActiveStroke(draft.current)
  }

  function finish(event: PointerEvent<SVGSVGElement>, commit: boolean) {
    if (event.pointerId !== pointer.current) return
    if (commit && draft.current.length) onChange([...ink, draft.current])
    pointer.current = null
    draft.current = []
    setActiveStroke([])
  }

  return (
    <div className={styles.inkEditor}>
      <p id={heading}>펜, 손가락 또는 마우스로 종이 위에 적어 보세요.</p>
      <svg
        className={styles.inkPad}
        viewBox={viewBox}
        preserveAspectRatio="none"
        role="img"
        aria-labelledby={heading}
        onPointerDown={(event) => {
          if (disabled || !available || event.button !== 0 || pointer.current !== null) return
          event.currentTarget.setPointerCapture(event.pointerId)
          pointer.current = event.pointerId
          addPoint(event)
        }}
        onPointerMove={(event) => {
          if (event.pointerId === pointer.current) addPoint(event)
        }}
        onPointerUp={(event) => {
          if (event.pointerId === pointer.current) addPoint(event)
          finish(event, true)
        }}
        onPointerCancel={(event) => finish(event, false)}
        onLostPointerCapture={(event) => finish(event, true)}
      >
        <rect width={inkWidth} height={inkHeight} fill="transparent" />
        <Strokes ink={activeStroke.length ? [...ink, activeStroke] : ink} />
      </svg>
      <div className={styles.inkTools}>
        <button type="button" disabled={disabled || !ink.length || !!activeStroke.length} onClick={() => onChange(ink.slice(0, -1))}>한 획 되돌리기</button>
        <button type="button" disabled={disabled || !ink.length || !!activeStroke.length} onClick={() => onChange([])}>모두 지우기</button>
        {atLimit && <span role="status">이 종이는 꽉 찼어요.</span>}
      </div>
    </div>
  )
}
