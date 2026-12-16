'use client'

import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import s from './MemoryField.module.css'

// Original year.webp print order. Centers and widths are percentages.
// The second arrangement keeps the inner reading area clear on tall screens.
// x, y, width, angle, photo, mobile x, mobile y, mobile width
const frames = [
  [7, 32, 10, -9, 3, 3, 20, 19],
  [22, 22, 12.5, 7, 1, 26, 18, 24],
  [41, 1, 10, -8, 14, 50, 20, 16],
  [66, 14, 10, -8, 4, 74, 18, 22],
  [87, 31, 13.5, 8, 0, 98, 20, 19],
  [100, 50, 9, 6, 9],
  [80, 54, 9.5, -6, 2, 99, 80, 19],
  [88, 76, 12, 8, 8, 75, 84, 24],
  [67, 89, 11, -7, 5, 51, 80, 17],
  [39, 99, 8.5, 5, 10],
  [27.5, 89, 11, 7, 6, 26, 83, 24],
  [12, 77, 10, -9, 11, 2, 80, 18],
  [17, 53, 14, -6, 7],
  [0, 55, 9, 10, 12],
  [55, 11, 5.5, 9, 13],
  [99, 16, 6, -8, 15],
] as const

const style = (values: Record<string, string | number | undefined>) => values as CSSProperties

export const photoStyle = (index: number) =>
  style({ '--x': ((index % 4) * 100) / 3 + '%', '--y': (Math.floor(index / 4) * 100) / 3 + '%' })

function Glint() {
  return (
    <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 40 40" fill="currentColor">
      <path d="M20 0C24 15 25 16 40 20C25 24 24 25 20 40C16 25 15 24 0 20C15 16 16 15 20 0" />
    </svg>
  )
}

function MemoryField({ paused }: { paused: boolean }) {
  const field = useRef<HTMLDivElement>(null)
  const [skipArrival] = useState(paused)

  useEffect(() => {
    const root = field.current!
    const videos = root.querySelectorAll('video')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
    let inView = false
    let frame = 0
    let x = 0
    let y = 0

    const move = (event: PointerEvent) => {
      x = event.clientX / innerWidth - 0.5
      y = event.clientY / innerHeight - 0.5
      if (!frame) {
        frame = requestAnimationFrame(() => {
          root.style.setProperty('--px', String(x))
          root.style.setProperty('--py', String(y))
          frame = 0
        })
      }
    }
    const stopPointer = () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
      frame = 0
    }
    const sync = () => {
      const running = !paused && !document.hidden && inView && !reduce.matches
      root.dataset.running = String(running)
      videos.forEach((video) => {
        if (running)
          void video.play().catch(() => {}) // A still remains under each clip.
        else video.pause()
      })
      if (running && fine.matches) window.addEventListener('pointermove', move, { passive: true })
      else stopPointer()
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting
      sync()
    })
    observer.observe(root)
    document.addEventListener('visibilitychange', sync)
    reduce.addEventListener('change', sync)
    fine.addEventListener('change', sync)
    sync()
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      reduce.removeEventListener('change', sync)
      fine.removeEventListener('change', sync)
      stopPointer()
      videos.forEach((video) => video.pause())
    }
  }, [paused])

  return (
    <div ref={field} className={s.field} data-skip={skipArrival} aria-hidden="true">
      {Array.from({ length: 108 }, (_, i) => (
        <i
          key={i}
          className={s.speck}
          style={{
            left: ((i * 137.6) % 100) + '%',
            top: ((i * i * 3.89 + 5.3) % 100) + '%',
            animationDelay: -(i % 8) * 0.6 + 's',
            fontSize: 9 + (i % 7),
          }}
        >
          {i % 10 === 0 && <Glint />}
        </i>
      ))}
      {frames.map(([x, y, width, angle, photo, mx, my, mw], i) => (
        <div
          key={photo}
          className={s.memory}
          data-memory=""
          data-x={x}
          data-y={y}
          data-mobile-x={mx}
          data-mobile-y={my}
          style={style({
            '--cx': x,
            '--cy': y,
            '--width': width + 'vw',
            '--tilt': angle + 'deg',
            '--mx': mx,
            '--my': my,
            '--mw': mw === undefined ? undefined : mw + 'vw',
            '--delay': (i % 6) * 0.072 + 's',
            '--shift': -i * 0.7 + 's',
          })}
        >
          <div className={s.arrival}>
            <div className={s.print}>
              <div className="film" style={photoStyle(photo)}>
                {(photo === 6 || photo === 4) && (
                  <video
                    muted
                    loop
                    playsInline
                    preload="none"
                    disablePictureInPicture
                    src={photo === 6 ? '/fireworks.mp4' : '/sparks.mp4'}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
      {!skipArrival &&
        Array.from({ length: 26 }, (_, i) => (
          <b
            key={i}
            className={s.fly}
            style={style({ '--angle': i * 137.5 + 'deg', '--delay': i * 0.035 + 's' })}
          >
            <span className="film" style={photoStyle(i % 16)} />
          </b>
        ))}
    </div>
  )
}

export default memo(MemoryField)
