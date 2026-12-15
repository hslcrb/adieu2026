'use client'

import { useEffect, useRef } from 'react'
import { buildLayers, type Layers, type Season } from './landscapes/layers'
import { renderer } from './landscapes/webgl'
import { fallbackFrame, particles } from './landscapes/lights'

type Props = { scene: Season; paused: boolean }

const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' } as const

export default function Landscapes({ scene, paused }: Props) {
  const base = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const pause = useRef(paused)
  const refresh = useRef<(() => void) | null>(null)

  useEffect(() => {
    pause.current = paused
    refresh.current?.()
  }, [paused])

  useEffect(() => {
    const canvas = base.current!
    const top = overlay.current!
    const c = top.getContext('2d')!
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const mobile = window.matchMedia('(pointer: coarse)').matches
    const frameInterval = mobile ? 1000 / 24 : 1000 / 30
    let gpu: ReturnType<typeof renderer> | undefined
    let layers: Layers | undefined
    let frame = 0, pendingSize = 0
    let lastWidth = 0, lastHeight = 0
    let last = 0, time = 0
    let mx = 0, my = 0, x = 0, y = 0
    let onScreen = true, dirty = true
    let slowFrames = 0, resolution = 1

    function schedule() {
      if (document.hidden || !onScreen) {
        cancelAnimationFrame(frame)
        frame = 0
        last = 0
        return
      }
      if (!frame && (dirty || !(pause.current || motion.matches))) frame = requestAnimationFrame(render)
    }
    function resize() {
      dirty = true
      schedule()
    }
    function start() {
      try {
        const gl = canvas.getContext('webgl', {
          alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'low-power',
        })
        if (gl && !gl.isContextLost()) gpu = renderer(gl, scene)
      } catch {
        gpu = undefined
      }
      canvas.style.visibility = gpu ? 'visible' : 'hidden'
      resize()
    }
    function lost(event: Event) {
      event.preventDefault()
      gpu = undefined
      canvas.style.visibility = 'hidden'
      resize()
    }
    function track(event: PointerEvent) {
      if (event.pointerType === 'touch' || motion.matches || !onScreen) return
      mx = event.clientX / window.innerWidth * 2 - 1
      my = event.clientY / window.innerHeight * 2 - 1
    }
    function render(now: number) {
      frame = 0
      const still = pause.current || motion.matches
      if (still && !dirty) {
        last = 0
        return
      }
      const delta = last ? now - last : frameInterval
      if (delta < frameInterval - 1 && !dirty) {
        schedule()
        return
      }
      if (dirty) {
        dirty = false
        const w = canvas.clientWidth, h = canvas.clientHeight
        lastWidth = w
        lastHeight = h
        if (!w || !h) return
        const budget = mobile ? 830_000 : 1_960_000
        const scale = Math.min(devicePixelRatio, Math.sqrt(budget / (w * h)), 2600 / Math.max(w, h))
        const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale))
        top.width = width
        top.height = height
        canvas.width = Math.max(1, Math.round(width * resolution))
        canvas.height = Math.max(1, Math.round(height * resolution))
        const generated = buildLayers(scene, width, height, !gpu)
        if (gpu) gpu.upload(generated)
        layers = gpu ? undefined : generated
      } else if (gpu && delta > frameInterval * 1.7 && resolution > .55) {
        // Adapt only the shader pass. Keep particles and original textures crisp.
        slowFrames += delta > 140 ? 4 : 1
        if (slowFrames > 14) {
          resolution *= .74
          canvas.width = Math.max(1, Math.round(top.width * resolution))
          canvas.height = Math.max(1, Math.round(top.height * resolution))
          slowFrames = 0
        }
      } else if (slowFrames > 0) slowFrames--
      last = still ? 0 : now
      if (!still) {
        time += Math.min(delta / 1000, .1)
        x += (mx - x) * .083
        y += (my - y) * .083
      }
      if (scene !== 2 || !gpu) c.clearRect(0, 0, top.width, top.height)
      if (gpu) gpu.frame(time, x, y)
      else if (layers) fallbackFrame(c, scene, layers, time, x, y)
      particles(c, scene, time, x, y)
      schedule()
    }
    const size = new ResizeObserver(() => {
      // Let the browser stretch the current frame while its address bar moves.
      window.clearTimeout(pendingSize)
      if (canvas.clientWidth === lastWidth && canvas.clientHeight === lastHeight) return
      pendingSize = window.setTimeout(resize, 130)
    })
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      schedule()
    })
    size.observe(canvas)
    visibility.observe(canvas)
    motion.addEventListener('change', schedule)
    window.addEventListener('pointermove', track, { passive: true })
    document.addEventListener('visibilitychange', schedule)
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', start)
    refresh.current = schedule
    start()
    return () => {
      window.clearTimeout(pendingSize)
      cancelAnimationFrame(frame)
      refresh.current = null
      size.disconnect()
      visibility.disconnect()
      motion.removeEventListener('change', schedule)
      window.removeEventListener('pointermove', track)
      document.removeEventListener('visibilitychange', schedule)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', start)
      gpu?.dispose()
    }
  }, [scene])

  return (
    <>
      <canvas ref={base} aria-hidden="true" style={fill} />
      <canvas ref={overlay} aria-hidden="true" style={fill} />
    </>
  )
}
