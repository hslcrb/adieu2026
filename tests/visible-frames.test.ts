import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leanGraphics, pixelRatio, visibleFrames } from '../lib/visible-frames'

test('3D canvases stop out of view, resume once and release their scheduled frame', t => {
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const callbacks = new Map<number, FrameRequestCallback>()
  let notify!: (entries: { isIntersecting: boolean }[]) => void
  let disconnected = false
  let id = 0
  const globals = {
    document: doc,
    IntersectionObserver: class {
      constructor(cb: typeof notify) { notify = cb }
      observe() {}
      disconnect() { disconnected = true }
    },
    requestAnimationFrame(cb: FrameRequestCallback) {
      callbacks.set(++id, cb)
      return id
    },
    cancelAnimationFrame(key: number) { callbacks.delete(key) },
  }
  for (const [key, value] of Object.entries(globals)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const rendered: number[] = []
  const stop = visibleFrames({} as HTMLCanvasElement, now => rendered.push(now))
  const step = (now: number) => {
    const pending = [...callbacks.values()]
    callbacks.clear()
    for (const cb of pending) cb(now)
  }
  step(0)
  notify([{ isIntersecting: true }])
  notify([{ isIntersecting: true }])
  assert.equal(callbacks.size, 1)
  step(10)
  step(18)
  step(27)
  notify([{ isIntersecting: false }])
  assert.equal(callbacks.size, 0)
  doc.hidden = true
  notify([{ isIntersecting: true }])
  step(50)
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  step(70)
  stop()
  doc.dispatchEvent(new Event('visibilitychange'))
  notify([{ isIntersecting: true }])
  assert.equal(callbacks.size, 0)
  assert.equal(disconnected, true)
  assert.deepEqual(rendered, [10, 27, 70])
})

test('high-DPI backing buffers respect pixel budgets without upscaling small canvases past the cap', t => {
  Object.defineProperty(globalThis, 'window', { value: { devicePixelRatio: 3 }, configurable: true })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  assert.equal(pixelRatio(200, 200, 2, 2400000), 2)
  for (const budget of [1200000, 2400000]) {
    const dpr = pixelRatio(3840, 2160, 2, budget)
    assert.ok(Math.floor(3840 * dpr) * Math.floor(2160 * dpr) <= budget)
  }
})

test('graphics budget is limited to touch devices with a low CPU or memory report', () => {
  const phone = { maxTouchPoints: 5, hardwareConcurrency: 8 }
  assert.equal(leanGraphics(phone), false)
  assert.equal(leanGraphics({ ...phone, deviceMemory: 4 }), true)
  assert.equal(leanGraphics({ ...phone, hardwareConcurrency: 4 }), true)
  assert.equal(leanGraphics({ maxTouchPoints: 0, hardwareConcurrency: 2 }), false)
})
