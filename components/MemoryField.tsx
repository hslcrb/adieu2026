'use client'
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import { leanGraphics } from '../lib/visible-frames'
import s from './MemoryField.module.css'

// Original year.webp print order. Centers and widths are percentages.
// The second arrangement keeps the inner reading area clear on tall screens.
// x, y, width, angle, photo, mobile x, mobile y, mobile width
const frames = [
  [2, 38, 14, -12, 3, 3, 21, 28],
  [19, 24, 17, 9, 1, 32, 19, 31],
  [48, 0, 14, -6, 14],
  [80, 24, 16, -8, 4, 64, 20, 28],
  [99, 38, 15, 10, 0, 96, 21, 30],
  [83, 55, 12, 6, 2, 95, 80, 27],
  [94, 83, 16, -9, 8, 66, 81, 31],
  [71, 92, 15, 8, 5],
  [27, 92, 14, -6, 6, 35, 81, 27],
  [5, 82, 16, 9, 11, 5, 80, 30],
  [17, 55, 14, -7, 7],
] as const

const style = (values: Record<string, string | number | undefined>) => values as CSSProperties

export const photoStyle = (index: number) =>
  style({ '--x': ((index % 4) * 100) / 3 + '%', '--y': (Math.floor(index / 4) * 100) / 3 + '%' })

function MemoryField({ paused }: { paused: boolean }) {
  const field = useRef<HTMLDivElement>(null)
  const [skipArrival] = useState(paused)

  useEffect(() => {
    const root = field.current!
    const videos = leanGraphics() ? [] : root.querySelectorAll('video')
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
      {frames.map(([x, y, width, angle, photo, mx, my, mw], i) => (
        <div
          key={photo}
          className={s.memory}
          data-memory=""
          data-photo={photo}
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
    </div>
  )
}

export default memo(MemoryField)
