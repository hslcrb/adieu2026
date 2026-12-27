'use client'
import { visibleFrames } from '../lib/visible-frames'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  canUseWebGL,
  createRenderer,
  resizeRenderer,
  disposeScene,
  enhanceAtelierMaterials,
  loadAtelierModel,
} from '../lib/three-atelier'
import { useTheme } from './Atmosphere'
import type { KeepsakeKind } from './Keepsake'

const framing: Record<KeepsakeKind, { pos: [number, number, number]; target: [number, number, number]; fov: number }> = {
  mail: { pos: [2.0, 2.25, 5.4], target: [0, 1.15, 0], fov: 28 },
  house: { pos: [4.2, 4.4, 10.6], target: [0, 1.85, 0], fov: 27 },
  book: { pos: [-1.4, 5.4, 3.8], target: [0, 0.22, 0], fov: 28 },
}

export function Keepsake3D({ kind, size = 200 }: { kind: KeepsakeKind; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const [ready, setReady] = useState(false)
  const [fallback, setFallback] = useState(false)
  const themeRef = useRef(theme)
  themeRef.current = theme

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canUseWebGL()) {
      setFallback(true)
      return
    }
    let disposed = false
    const renderer = createRenderer(canvas, true)
    resizeRenderer(renderer, size, size)
    const scene = new THREE.Scene()
    const cfg = framing[kind]
    const cam = new THREE.PerspectiveCamera(cfg.fov, 1, 0.2, 60)
    cam.position.set(...cfg.pos)
    cam.lookAt(...cfg.target)

    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x627c9e, 1.15)
    scene.add(hemi)
    const key = new THREE.DirectionalLight(0xffefd4, 1.95)
    key.position.set(-4, 9, 6)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xbadcff, 0.95)
    fill.position.set(4, 6, -4)
    scene.add(fill)

    const pivot = new THREE.Group()
    scene.add(pivot)

    let door: THREE.Object3D | null = null
    let cover: THREE.Object3D | null = null
    let hovered = false
    let dragging = false
    let dragX = 0
    let spinOffset = 0

    loadAtelierModel(kind)
      .then((model) => {
        if (disposed) return
        enhanceAtelierMaterials(model, false, false)
        pivot.add(model)
        door = model.getObjectByName('Interactive_PostOffice_Door') ?? null
        cover = model.getObjectByName('Interactive_Book_Cover') ?? null
        setReady(true)
      })
      .catch(() => {
        if (!disposed) setFallback(true)
      })

    const onEnter = () => {
      hovered = true
    }
    const onLeave = () => {
      hovered = false
      dragging = false
    }
    const onDown = (e: PointerEvent) => {
      dragging = true
      dragX = e.clientX
      canvas.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging) return
      spinOffset += (e.clientX - dragX) * 0.015
      dragX = e.clientX
    }
    const onUp = () => {
      dragging = false
    }

    canvas.addEventListener('pointerenter', onEnter)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)

    const start = performance.now()
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const animate = (now: number) => {
      const t = (now - start) / 1000
      const isLight = themeRef.current === 'light'
      hemi.intensity = isLight ? 1.4 : 1.05
      key.intensity = isLight ? 2.1 : 1.75
      const reduce = reducedMotion.matches
      const idle = reduce ? 0 : Math.sin(t * 1.1) * 0.14
      pivot.rotation.y += (idle + spinOffset - pivot.rotation.y) * 0.12
      pivot.position.y = reduce ? 0 : Math.sin(t * 1.8) * 0.04
      if (door) door.rotation.y += ((hovered ? -0.9 : 0) - door.rotation.y) * 0.12
      if (cover) cover.rotation.y += ((hovered ? -0.75 : 0) - cover.rotation.y) * 0.12
      renderer.render(scene, cam)
    }
    const stopFrames = visibleFrames(canvas, animate)

    return () => {
      disposed = true
      stopFrames()
      canvas.removeEventListener('pointerenter', onEnter)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      disposeScene(scene)
      renderer.dispose()
    }
  }, [kind, size, fallback])

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          marginInline: 'auto',
          background: `url(/atelier/${kind}.webp) center / contain no-repeat`,
          userSelect: 'none',
          pointerEvents: 'none',
        }}
      />
    )
  }

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-hidden="true"
      style={{
        display: 'block',
        width: '100%',
        height: 'auto',
        aspectRatio: '1',
        cursor: 'grab',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        opacity: ready ? 1 : 0,
        transition: 'opacity 0.4s ease',
      }}
    />
  )
}
