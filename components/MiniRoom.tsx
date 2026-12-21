'use client'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import dynamic from 'next/dynamic'
import { useReducedMotion } from 'framer-motion'
import { furnishings, roomLabels, type Room } from '../lib/miniroom'
import { grid, paintRoom } from '../lib/pixel-room'
import { IconButton } from './ui/Button'
import { Lightbulb, MoonStar, Sun } from 'lucide-react'
import css from './MiniHome.module.css'

const MiniRoom3D = dynamic(() => import('./MiniRoom3D').then((m) => m.MiniRoom3D), { ssr: false })
const Win95Computer = dynamic(() => import('./Win95Computer').then((m) => m.Win95Computer), { ssr: false })

type Props = {
  room: Room
  playing: boolean
  toggleMusic: () => void
  onWrite: () => void
  visitor: boolean
}

export function MiniRoom({ room, playing, toggleMusic, onWrite, visitor }: Props) {
  const display = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const [light, switchLight] = useState(true)
  const [position, move] = useState(155)
  const [action, reactTo] = useState<'pet' | 'wave'>()
  const [fallback2D, setFallback2D] = useState(false)
  const [zoomingComputer, setZoomingComputer] = useState(false)
  const [computerOn, setComputerOn] = useState(false)
  const zoomTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const current = useRef(155)
  const labels = roomLabels(room)

  useEffect(
    () => () => {
      if (zoomTimer.current) clearTimeout(zoomTimer.current)
    },
    [],
  )

  useEffect(() => {
    if (!action) return
    const clear = window.setTimeout(() => reactTo(undefined), 1850)
    return () => window.clearTimeout(clear)
  }, [action])

  // Keep native pixel-room canvas as automatic fallback when WebGL is unavailable
  useEffect(() => {
    if (!fallback2D) return
    const canvas = display.current
    const ctx = canvas?.getContext('2d', { alpha: false })
    if (!canvas || !ctx) return
    const frame = ctx.createImageData(grid.width, grid.height)
    let inView = true
    const draw = () => {
      if (document.hidden || !inView) return
      const dx = position - current.current
      current.current += reduce ? dx : Math.sign(dx) * Math.min(9, Math.abs(dx))
      paintRoom(frame.data, room, {
        tick: reduce ? 7 : Math.floor(performance.now() / 125) % 2400,
        left: current.current,
        walking: !reduce && !!dx,
        light,
        playing,
        heart: action === 'pet',
        waving: action === 'wave',
      })
      ctx.putImageData(frame, 0, 0)
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      if (inView) draw()
    })
    observer.observe(canvas)
    draw()
    const timer = reduce ? undefined : window.setInterval(draw, 125)
    document.addEventListener('visibilitychange', draw)
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', draw)
    }
  }, [fallback2D, position, light, room, action, playing, reduce])

  function walk(event: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    move((x) => Math.max(30, Math.min(286, x + (event.key === 'ArrowRight' ? 16 : -16))))
  }

  function powerOnComputer() {
    if (computerOn || zoomingComputer) return
    if (reduce || fallback2D) {
      setComputerOn(true)
      return
    }
    setZoomingComputer(true)
    zoomTimer.current = setTimeout(() => {
      zoomTimer.current = null
      setComputerOn(true)
    }, 390)
  }

  return (
    <>
      <div className={css.stage} role="group" aria-label="미니룸" onKeyDown={walk}>
        {fallback2D ? (
          <canvas
            ref={display}
            width={grid.width}
            height={grid.height}
            aria-label={labels.풍경 + ' 창가의 내 방, ' + labels.미니미 + ' 미니미와 ' + labels.친구}
            onPointerUp={(e) => {
              const bounds = e.currentTarget.getBoundingClientRect()
              const x = Math.round(((e.clientX - bounds.left) * grid.width) / bounds.width)
              move(Math.max(30, Math.min(286, x)))
            }}
          />
        ) : (
          <MiniRoom3D
            room={room}
            position={position}
            light={light}
            playing={playing}
            action={action}
            zoomingComputer={zoomingComputer}
            onWalk={move}
            onToggleMusic={toggleMusic}
            onToggleLight={() => switchLight((v) => !v)}
            onOpenComputer={powerOnComputer}
            onPet={() => {
              move(196)
              reactTo('pet')
            }}
            onWave={() => reactTo('wave')}
            onFallback={() => setFallback2D(true)}
          />
        )}
        <button
          type="button"
          className={css.record}
          aria-label={playing ? '전축 끄기' : '전축 켜기'}
          aria-pressed={playing}
          onClick={toggleMusic}
        >
          <span>{playing ? '음악 끄기' : '음악 듣기'}</span>
        </button>
        <button
          type="button"
          className={css.computer}
          aria-label={visitor ? '컴퓨터 켜고 편지 쓰기' : '컴퓨터 켜고 편지함 열기'}
          onClick={powerOnComputer}
        >
          <span>{visitor ? '편지 쓰기 (95)' : '편지함 (95)'}</span>
        </button>
        <IconButton
          className={css.lamp}
          label={light ? '조명 끄기' : '조명 켜기'}
          onClick={() => switchLight(!light)}
          aria-pressed={light}
        >
          <span>
            <Lightbulb size={12} />
            {light ? '끄기' : '켜기'}
          </span>
        </IconButton>
        <button
          type="button"
          className={css.pet}
          onClick={() => {
            move(196)
            reactTo('pet')
          }}
          aria-label={labels.친구 + ' 쓰다듬기'}
        >
          <span>{action === 'pet' ? ['야옹', '멍멍', '깡총'][room.pet] : '쓰다듬기'}</span>
        </button>
        <button
          type="button"
          className={css.person}
          style={{ left: (position / grid.width) * 100 + '%' }}
          onClick={() => reactTo('wave')}
          aria-label="미니미 인사하기"
        >
          <span>{action === 'wave' ? '반가워!' : '인사하기'}</span>
        </button>
        <output className={css.bubble} aria-live="polite">
          {action === 'wave' ? '반가워!' : action === 'pet' ? ['야옹', '멍멍', '깡총'][room.pet] : ''}
        </output>
      </div>
      {computerOn && (
        <Win95Computer
          visitor={visitor}
          onEnterMail={() => {
            setComputerOn(false)
            setZoomingComputer(false)
            onWrite()
          }}
          onClose={() => {
            setComputerOn(false)
            setZoomingComputer(false)
          }}
        />
      )}
    </>
  )
}

export function RoomChoices({
  room,
  change,
  profile = false,
}: {
  room: Room
  change: (room: Room) => void
  profile?: boolean
}) {
  const rows: [keyof Room, string][] = profile
    ? [['mood', '오늘 기분']]
    : [
        ['backdrop', '창밖'],
        ['look', '미니미'],
        ['pet', '단짝'],
        ['song', '배경 음악'],
      ]
  return (
    <div className={css.choices}>
      {rows.map(([prop, label]) => (
        <fieldset key={prop}>
          <legend>{label}</legend>
          <div>
            {furnishings[prop].map((value, i) => (
              <button
                key={value}
                type="button"
                aria-pressed={room[prop] === i}
                onClick={() => change({ ...room, [prop]: i })}
              >
                {prop === 'backdrop' && (i === 0 ? <MoonStar size={14} /> : <Sun size={14} />)}
                {value}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
