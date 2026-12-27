'use client'
import { visibleFrames } from '../lib/visible-frames'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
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

export type Typewriter3DHandle = {
  press: (key: string, fraction?: number) => void
}

export function Typewriter3D({
  ref,
  onFallback,
  onKeyTap,
}: {
  ref: Ref<Typewriter3DHandle>
  onFallback: () => void
  onKeyTap?: (key: string) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const [ready, setReady] = useState(false)
  const themeRef = useRef(theme)
  themeRef.current = theme
  const onKeyTapRef = useRef(onKeyTap)
  onKeyTapRef.current = onKeyTap

  // Animation state refs driven imperatively from strike()
  const animRef = useRef({
    carriageTarget: 0.42,
    hammerPulse: 0,
    returnPulse: 0,
    spoolTarget: 0,
    keyPulses: new Map<string, number>(),
  })

  useImperativeHandle(ref, () => ({
    press(key: string, fraction?: number) {
      const a = animRef.current
      if (key) a.keyPulses.set(key, 1.0)
      if (key === 'Enter') {
        a.carriageTarget = 0.42
        a.returnPulse = 1.0
      } else {
        a.hammerPulse = 1.0
        a.spoolTarget += 0.24
        if (fraction !== undefined) {
          a.carriageTarget = 0.42 - Math.min(1, Math.max(0, fraction)) * 0.84
        }
      }
    },
  }))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!canUseWebGL()) {
      onFallback()
      return
    }

    let disposed = false
    let dirty = true
    let lastLight: boolean | undefined
    const renderer = createRenderer(canvas, true)
    const scene = new THREE.Scene()

    const cam = new THREE.PerspectiveCamera(27, 16 / 7.2, 0.2, 40)
    cam.position.set(0, 3.15, 4.35)
    cam.lookAt(0, 0.42, 0.05)

    const hemi = new THREE.HemisphereLight(0xfff1dc, 0x2a3b36, 1.05)
    scene.add(hemi)
    const keyLight = new THREE.DirectionalLight(0xffe9c2, 1.95)
    keyLight.position.set(-2.6, 5.2, 4.2)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(512, 512)
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0xa8d5ff, 0.72)
    rimLight.position.set(3.2, 4.0, -2.5)
    scene.add(rimLight)
    const deskWarm = new THREE.PointLight(0xffb454, 2.2, 8, 1.6)
    deskWarm.position.set(1.8, 2.2, 2.4)
    scene.add(deskWarm)

    let carriage: THREE.Object3D | null = null
    let retLever: THREE.Object3D | null = null
    let hammer: THREE.Object3D | null = null
    let spoolL: THREE.Object3D | null = null
    let spoolR: THREE.Object3D | null = null
    const keys = new Map<string, { node: THREE.Object3D; restY: number }>()
    const clickableKeys: { mesh: THREE.Object3D; key: string }[] = []

    loadAtelierModel('typewriter')
      .then((model) => {
        if (disposed) return
        enhanceAtelierMaterials(model, true, true)
        scene.add(model)

        carriage = model.getObjectByName('Carriage_Group') ?? null
        retLever = model.getObjectByName('Return_Lever') ?? null
        hammer = model.getObjectByName('Typebar_Hammer') ?? null
        spoolL = model.getObjectByName('Spool_L') ?? null
        spoolR = model.getObjectByName('Spool_R') ?? null

        model.traverse((obj) => {
          if (obj.name.startsWith('Key_')) {
            const k = obj.name.slice(4)
            keys.set(k, { node: obj, restY: obj.position.y })
            obj.traverse((c) => {
              if (c instanceof THREE.Mesh) clickableKeys.push({ mesh: c, key: k })
            })
          }
        })
        dirty = true
        setReady(true)
      })
      .catch(() => {
        if (!disposed) onFallback()
      })

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const w = Math.max(1, parent.clientWidth)
      const h = Math.max(1, parent.clientHeight)
      dirty = true
      resizeRenderer(renderer, w, h)
      cam.aspect = w / h
      cam.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const onClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(ndc, cam)
      const hits = raycaster.intersectObjects(
        clickableKeys.map((c) => c.mesh),
        false,
      )
      if (hits.length) {
        const hit = clickableKeys.find((c) => c.mesh === hits[0].object)
        if (hit) {
          animRef.current.keyPulses.set(hit.key, 1.0)
          animRef.current.hammerPulse = 1.0
          animRef.current.spoolTarget += 0.2
          onKeyTapRef.current?.(hit.key)
        }
      }
    }
    canvas.addEventListener('click', onClick)

    let curSpool = 0
    let last = performance.now()
    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const a = animRef.current
      const isLight = themeRef.current === 'light'

      if (
        !dirty && lastLight === isLight && !a.keyPulses.size &&
        a.returnPulse === 0 && a.hammerPulse === 0 &&
        Math.abs(curSpool - a.spoolTarget) < 0.001 &&
        (!carriage || Math.abs(carriage.position.x - a.carriageTarget) < 0.0001)
      ) return
      dirty = false
      lastLight = isLight
      hemi.intensity = isLight ? 1.38 : 0.92
      keyLight.intensity = isLight ? 2.15 : 1.75
      deskWarm.intensity = isLight ? 1.1 : 2.8

      // Carriage smooth horizontal travel
      if (carriage) {
        carriage.position.x += (a.carriageTarget - carriage.position.x) * Math.min(1, dt * 11)
      }

      // Return lever sweep on Enter
      if (a.returnPulse > 0) {
        a.returnPulse = Math.max(0, a.returnPulse - dt * 3.8)
      }
      if (retLever) {
        retLever.rotation.y = Math.sin(a.returnPulse * Math.PI) * 0.42
      }

      // Typebar hammer strike arc
      if (a.hammerPulse > 0) {
        a.hammerPulse = Math.max(0, a.hammerPulse - dt * 9.5)
      }
      if (hammer) {
        hammer.rotation.x = Math.sin(a.hammerPulse * Math.PI) * 1.18
      }

      // Ribbon spools smooth rotation
      curSpool += (a.spoolTarget - curSpool) * Math.min(1, dt * 9)
      if (spoolL) spoolL.rotation.y = curSpool
      if (spoolR) spoolR.rotation.y = curSpool

      // Individual 3D keycap spring depression
      for (const [k, pulse] of a.keyPulses) {
        const next = Math.max(0, pulse - dt * 7.8)
        const entry = keys.get(k)
        if (entry) {
          entry.node.position.y = entry.restY - Math.sin(next * Math.PI) * 0.068
        }
        if (next <= 0) a.keyPulses.delete(k)
        else a.keyPulses.set(k, next)
      }

      renderer.render(scene, cam)
    }

    const stopFrames = visibleFrames(canvas, animate)

    return () => {
      disposed = true
      stopFrames()
      ro.disconnect()
      canvas.removeEventListener('click', onClick)
      disposeScene(scene)
      renderer.dispose()
    }
  }, [onFallback])

  return (
    <canvas
      ref={canvasRef}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        opacity: ready ? 1 : 0,
        transition: 'opacity 0.45s ease',
        cursor: 'pointer',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      aria-hidden="true"
    />
  )
}
