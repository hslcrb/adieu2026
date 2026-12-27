// Schedule only while the canvas is on screen. Pass real timestamps so the
// scene's delta-time interpolation stays independent of the refresh rate.
export function visibleFrames(canvas: HTMLCanvasElement, draw: FrameRequestCallback) {
  let visible = false
  let disposed = false
  let frame: number | undefined
  let last = -Infinity
  const tick = (now: number) => {
    frame = undefined
    if (disposed || !visible || document.hidden) return
    if (now - last >= 1000 / 60 - 0.5) {
      last = now
      draw(now)
    }
    sync()
  }
  const sync = () => {
    if (visible && !document.hidden && !disposed) {
      frame ??= requestAnimationFrame(tick)
    } else if (frame !== undefined) {
      cancelAnimationFrame(frame)
      frame = undefined
    }
  }
  const observer = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting
    sync()
  })
  observer.observe(canvas)
  document.addEventListener('visibilitychange', sync)
  return () => {
    disposed = true
    sync()
    observer.disconnect()
    document.removeEventListener('visibilitychange', sync)
  }
}

// Cap backing buffers independently of CSS layout on large and high-DPI screens.
export function pixelRatio(width: number, height: number, maxRatio: number, pixels: number) {
  return Math.min(window.devicePixelRatio || 1, maxRatio, Math.sqrt(pixels / Math.max(1, width * height)))
}

// Restrict the cheaper rendering path to touch devices reporting limited resources.
export function leanGraphics(device: Pick<Navigator, 'maxTouchPoints' | 'hardwareConcurrency'> & { deviceMemory?: number } = navigator) {
  return device.maxTouchPoints > 0 &&
    (device.hardwareConcurrency <= 4 || (device.deviceMemory ?? Infinity) <= 4)
}
