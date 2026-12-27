'use client'
import { leanGraphics, visibleFrames } from '../lib/visible-frames'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Panel } from '../lib/routes'
import {
  canUseWebGL,
  createRenderer,
  resizeRenderer,
  disposeScene,
  enhanceAtelierMaterials,
  loadAtelierModel,
  softGlowTexture,
  softSmokeTexture,
} from '../lib/three-atelier'
import { useTheme } from './Atmosphere'
import styles from './PostOfficeScene.module.css'

export type StationTarget = 'inbox' | 'home' | 'review'

type HoverInfo = {
  id: StationTarget | 'lantern' | 'trees' | 'chimney'
  title: string
  subtitle: string
  x: number
  y: number
}

const targetMeta: Record<HoverInfo['id'], { title: string; subtitle: string }> = {
  inbox: { title: '빨간 우체통', subtitle: '편지함으로 들어가기' },
  home: { title: '아듀 우체국', subtitle: '미니홈피 문 열기' },
  review: { title: '금박 회고록', subtitle: '2026년 돌아보기' },
  lantern: { title: '겨울 가로등', subtitle: '불빛 밝기 조절' },
  trees: { title: '눈 쌓인 전나무', subtitle: '눈송이 흔들기' },
  chimney: { title: '벽난로 굴뚝', subtitle: '온기 피우기' },
}

// Gentle Web Audio tactile chimes on 3D object clicks (created strictly on user gesture)
function playBellTone(kind: 'door' | 'mail' | 'book' | 'sparkle') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes =
      kind === 'door'
        ? [523.25, 659.25, 783.99]
        : kind === 'mail'
          ? [659.25, 880, 1046.5]
          : kind === 'book'
            ? [440, 554.37, 659.25]
            : [987.77, 1318.51]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t = now + idx * 0.065
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.linearRampToValueAtTime(0.04, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.72)
    })
    window.setTimeout(() => void ctx.close().catch(() => {}), 1200)
  } catch {
    /* Audio is purely decorative */
  }
}

type Props = {
  paused: boolean
  active: boolean
  choice: Panel | null
  highlighted?: StationTarget | null
  onSelect: (panel: StationTarget) => void
}

export default function PostOfficeScene({ paused, active, choice, highlighted, onSelect }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const [ready, setReady] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [whisper, setWhisper] = useState('')

  const stateRef = useRef({
    paused,
    active,
    choice,
    highlighted: highlighted ?? null,
    theme,
    onSelect,
  })
  stateRef.current = { paused, active, choice, highlighted: highlighted ?? null, theme, onSelect }

  useEffect(() => {
    if (!whisper) return
    const t = window.setTimeout(() => setWhisper(''), 2200)
    return () => window.clearTimeout(t)
  }, [whisper])

  useEffect(() => {
    const container = wrapRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    if (!canUseWebGL()) {
      setFallback(true)
      return
    }

    let disposed = false
    const lean = leanGraphics()
    const renderer = createRenderer(canvas, true)
    renderer.setClearColor(0x000000, 0)
    const scene = new THREE.Scene()

    // Camera positioned to match atelier.py's exact framing (Blender (0, -29, 8.65) -> Three (0, 8.65, 29))
    const baseCamPos = new THREE.Vector3(0, 7.9, 29.2)
    const baseLookAt = new THREE.Vector3(0, 1.55, 0)
    const cam = new THREE.PerspectiveCamera(20.5, 16 / 9, 0.5, 140)
    cam.position.copy(baseCamPos)
    cam.lookAt(baseLookAt)

    // Theme-reactive lighting rig
    const hemi = new THREE.HemisphereLight(0x88a8d4, 0x4b5e7c, 0.92)
    scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xb8d2ff, 1.45)
    keyLight.position.set(-7, 13, 9)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(512, 512)
    keyLight.shadow.camera.near = 2
    keyLight.shadow.camera.far = 38
    keyLight.shadow.camera.left = -10
    keyLight.shadow.camera.right = 10
    keyLight.shadow.camera.top = 8
    keyLight.shadow.camera.bottom = -6
    keyLight.shadow.bias = -0.001
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x6faeff, 0.85)
    rimLight.position.set(7, 9, -6)
    scene.add(rimLight)

    const frontFill = new THREE.DirectionalLight(0xfff1d8, 0.42)
    frontFill.position.set(-0.5, 6.5, 8)
    scene.add(frontFill)

    // Warm practical lights matching atelier.py
    const porchLight = new THREE.PointLight(0xffaa51, 5.4, 11, 1.6)
    porchLight.position.set(0.45, 2.35, 2.35)
    scene.add(porchLight)

    const doorLight = new THREE.PointLight(0xff8432, 3.6, 8, 1.6)
    doorLight.position.set(0.45, 1.15, 1.95)
    if (!lean) scene.add(doorLight)

    const lanternRLight = new THREE.PointLight(0xffb856, 5.8, 11, 1.6)
    lanternRLight.position.set(3.77, 2.95, 1.71)
    scene.add(lanternRLight)

    const lanternLLight = new THREE.PointLight(0xffb856, 4.2, 9, 1.6)
    lanternLLight.position.set(-5.91, 2.45, 0.38)
    scene.add(lanternLLight)

    const postboxLight = new THREE.PointLight(0xffc078, 2.2, 6, 1.7)
    postboxLight.position.set(-3.36, 2.25, 3.7)
    if (!lean) scene.add(postboxLight)

    const bookLight = new THREE.PointLight(0xffd788, 1.6, 5, 1.7)
    bookLight.position.set(3.05, 1.75, 3.3)
    if (!lean) scene.add(bookLight)

    // Soft glow halos on lanterns and porch
    const glowTex = softGlowTexture()
    const makeHalo = (x: number, y: number, z: number, scale: number, opacity: number) => {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffca78,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      const sp = new THREE.Sprite(mat)
      sp.position.set(x, y, z)
      sp.scale.set(scale, scale, 1)
      scene.add(sp)
      return sp
    }
    const haloR = makeHalo(3.77, 3.0, 1.71, 2.5, 0.72)
    const haloL = makeHalo(-5.91, 2.45, 0.38, 1.9, 0.6)
    const haloDoor = makeHalo(0.47, 1.45, 1.5, 2.8, 0.25)

    // 3D chimney smoke puffs
    const smokeTex = softSmokeTexture()
    type SmokePuff = { sprite: THREE.Sprite; age: number; life: number; vx: number; vy: number }
    const puffs: SmokePuff[] = []
    const spawnPuff = (offset = 0) => {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.set(2.2 + (Math.random() - 0.5) * 0.14, 4.95, 0.32 + (Math.random() - 0.5) * 0.14)
      sprite.scale.set(0.35, 0.35, 1)
      scene.add(sprite)
      puffs.push({
        sprite,
        age: offset,
        life: 6.5 + Math.random() * 2.2,
        vx: 0.12 + Math.random() * 0.08,
        vy: 0.34 + Math.random() * 0.12,
      })
    }
    for (let i = 0; i < 6; i++) spawnPuff(i * 1.1)

    // Snow sparkle burst particles (when clicking fir trees!)
    type Sparkle = { sprite: THREE.Sprite; vx: number; vy: number; vz: number; life: number; age: number }
    const sparkles: Sparkle[] = []
    const burstSnow = (origin: THREE.Vector3) => {
      for (let i = 0; i < 18; i++) {
        const mat = new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffffff,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        })
        const sp = new THREE.Sprite(mat)
        sp.position.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 2.4, Math.random() * 2.4, (Math.random() - 0.5) * 1.4))
        const sz = 0.12 + Math.random() * 0.16
        sp.scale.set(sz, sz, 1)
        scene.add(sp)
        sparkles.push({
          sprite: sp,
          vx: (Math.random() - 0.5) * 1.1,
          vy: 0.4 + Math.random() * 0.9,
          vz: (Math.random() - 0.5) * 0.7,
          life: 1.5 + Math.random() * 0.9,
          age: 0,
        })
      }
    }

    // Scene references populated after GLB loads
    let stationRoot: THREE.Group | null = null
    let doorPivot: THREE.Object3D | null = null
    let envelopeObj: THREE.Object3D | null = null
    let bookCover: THREE.Object3D | null = null
    let bookObj: THREE.Object3D | null = null
    let treesL: THREE.Object3D | null = null
    let treesR: THREE.Object3D | null = null
    let emissives: THREE.MeshStandardMaterial[] = []
    const interactiveMeshes: { mesh: THREE.Object3D; id: HoverInfo['id']; anchor: THREE.Vector3 }[] = []

    let pointerNDC = new THREE.Vector2(0, 0)
    let smoothPointer = new THREE.Vector2(0, 0)
    let hoveredId: HoverInfo['id'] | null = null
    let lanternBoost = 1.0
    let treeShakeL = 0
    let treeShakeR = 0
    let doorTargetAngle = 0
    let envelopeProgress = 0
    let bookOpenAngle = 0
    const goalPos = new THREE.Vector3()
    const goalLook = new THREE.Vector3()
    const center = new THREE.Vector2()
    const targets: THREE.Object3D[] = []
    const currentCamPos = baseCamPos.clone()
    const currentLookAt = baseLookAt.clone()
    const raycaster = new THREE.Raycaster()
    const tmpVec = new THREE.Vector3()

    const getAnchor = (id: HoverInfo['id']): THREE.Vector3 => {
      if (id === 'inbox') return new THREE.Vector3(-3.36, 2.55, 2.55)
      if (id === 'home') return new THREE.Vector3(0.47, 3.85, -0.5)
      if (id === 'review') return new THREE.Vector3(3.05, 1.8, 2.72)
      if (id === 'lantern') return new THREE.Vector3(3.77, 3.6, 1.71)
      if (id === 'chimney') return new THREE.Vector3(2.2, 5.2, 0.3)
      return new THREE.Vector3(-6.2, 3.5, 0.4)
    }

    loadAtelierModel('station')
      .then((model) => {
        if (disposed) return
        stationRoot = model
        emissives = enhanceAtelierMaterials(model, false, true)
        for (const caster of [
          'Interactive_PostOffice',
          'Interactive_Postbox',
          'Interactive_Book_Bench',
          'Interactive_Lantern_R',
          'Interactive_Lantern_L',
        ]) {
          model.getObjectByName(caster)?.traverse((c) => {
            if (c instanceof THREE.Mesh) c.castShadow = true
          })
        }
        scene.add(model)

        doorPivot = model.getObjectByName('Interactive_PostOffice_Door') ?? null
        envelopeObj = model.getObjectByName('Interactive_Postbox_Envelope') ?? null
        bookCover = model.getObjectByName('Interactive_Book_Cover') ?? null
        bookObj = model.getObjectByName('Interactive_Book') ?? null
        treesL = model.getObjectByName('Interactive_Trees_L') ?? null
        treesR = model.getObjectByName('Interactive_Trees_R') ?? null

        if (envelopeObj) {
          envelopeObj.userData.restPos = envelopeObj.position.clone()
        }

        const register = (name: string, id: HoverInfo['id']) => {
          const node = model.getObjectByName(name)
          if (!node) return
          const anchor = getAnchor(id)
          node.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              targets.push(child)
              interactiveMeshes.push({ mesh: child, id, anchor })
            }
          })
        }
        register('Interactive_Postbox', 'inbox')
        register('Interactive_PostOffice', 'home')
        register('Interactive_Book_Bench', 'review')
        register('Interactive_Lantern_R', 'lantern')
        register('Interactive_Lantern_L', 'lantern')
        register('Interactive_Chimney', 'chimney')
        register('Interactive_Trees_L', 'trees')
        register('Interactive_Trees_R', 'trees')
      })
      .catch(() => {
        if (!disposed) setFallback(true)
      })

    let slowFrames = 0
    let paintedOnce = false
    const resize = () => {
      if (!container) return
      const w = Math.max(1, container.clientWidth)
      const h = Math.max(1, container.clientHeight)
      resizeRenderer(renderer, w, h, 1.5)
      slowFrames = 0
      paintedOnce = false
      cam.aspect = w / h
      // Widen FOV slightly on narrow portrait screens so postbox, post office, and book stay framed
      const aspectRatio = w / h
      cam.fov = aspectRatio < 1.1 ? Math.min(34, 20.5 * (1.28 / Math.max(0.62, aspectRatio))) : 20.5
      cam.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    const hitTest = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      const x = ((clientX - rect.left) / rect.width) * 2 - 1
      const y = -((clientY - rect.top) / rect.height) * 2 + 1
      pointerNDC.set(x, y)
      if (!interactiveMeshes.length) return null
      raycaster.setFromCamera(pointerNDC, cam)
      const hits = raycaster.intersectObjects(
        targets,
        false,
      )
      if (!hits.length) return null
      const matched = interactiveMeshes.find((e) => e.mesh === hits[0].object)
      return matched ? { ...matched, point: hits[0].point } : null
    }

    const projectToScreen = (world: THREE.Vector3) => {
      const rect = canvas.getBoundingClientRect()
      tmpVec.copy(world).project(cam)
      return {
        x: ((tmpVec.x + 1) * 0.5) * rect.width,
        y: ((-tmpVec.y + 1) * 0.5) * rect.height,
      }
    }

    let pendingPointer: PointerEvent | null = null
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') pendingPointer = e
    }
    const updateHover = (e: PointerEvent) => {
      if (stateRef.current.choice) {
        hoveredId = null
        setHover(null)
        return
      }
      const hit = hitTest(e.clientX, e.clientY)
      if (hit) {
        hoveredId = hit.id
        const pos = projectToScreen(hit.anchor)
        const meta = targetMeta[hit.id]
        setHover({ id: hit.id, title: meta.title, subtitle: meta.subtitle, x: pos.x, y: pos.y })
        canvas.style.cursor = 'pointer'
      } else {
        hoveredId = null
        setHover(null)
        canvas.style.cursor = 'default'
      }
    }

    const onPointerLeave = () => {
      pendingPointer = null
      hoveredId = null
      setHover(null)
      canvas.style.cursor = 'default'
      pointerNDC.set(0, 0)
    }

    let reactUntil = 0
    const onPointerClick = (e: MouseEvent) => {
      if (stateRef.current.choice) return
      const hit = hitTest(e.clientX, e.clientY)
      if (!hit) return
      reactUntil = performance.now() + (hit.id === 'chimney' ? 9000 : 2400)
      if (hit.id === 'inbox') {
        playBellTone('mail')
        stateRef.current.onSelect('inbox')
      } else if (hit.id === 'home') {
        playBellTone('door')
        stateRef.current.onSelect('home')
      } else if (hit.id === 'review') {
        playBellTone('book')
        stateRef.current.onSelect('review')
      } else if (hit.id === 'lantern') {
        playBellTone('sparkle')
        lanternBoost = lanternBoost > 1.25 ? 0.85 : 1.55
        setWhisper(lanternBoost > 1.25 ? '가로등 불빛을 더 따뜻하게 밝혔어요' : '가로등 불빛을 은은하게 낮췄어요')
      } else if (hit.id === 'trees') {
        playBellTone('sparkle')
        if (hit.point.x < 0) treeShakeL = 1.0
        else treeShakeR = 1.0
        burstSnow(hit.point)
        setWhisper('전나무 가지에서 겨울 눈송이가 흩날려요')
      } else if (hit.id === 'chimney') {
        playBellTone('sparkle')
        for (let i = 0; i < 4; i++) spawnPuff(0)
        setWhisper('우체국 벽난로에 따뜻한 장작불이 피어올라요')
      }
    }

    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)
    canvas.addEventListener('click', onPointerClick)

    // Color targets for smooth Dark/Light theme transitions
    const darkSky = new THREE.Color(0x88a8d4)
    const darkGround = new THREE.Color(0x4b5e7c)
    const darkKey = new THREE.Color(0xb8d2ff)
    const lightSky = new THREE.Color(0xd7ecff)
    const lightGround = new THREE.Color(0xb8cde4)
    const lightKey = new THREE.Color(0xfff6e5)

    let lastTime = performance.now()
    const clockStart = lastTime
    let lastRenderedTheme = ''
    let settledFrames = 0

    // Keep the last rendered frame under the scrolling layers. Avoid competing
    // with the gesture for GPU time, including the first shader compilation.
    let lastFocus: Panel | HoverInfo['id'] | null = null
    let scrollUntil = 0
    const scrolling = () => { scrollUntil = performance.now() + 140 }
    if (lean) window.addEventListener('scroll', scrolling, { passive: true })
    const animate = (now: number) => {
      if (!stationRoot || (lean && now < scrollUntil)) return
      const elapsed = now - lastTime
      const dt = Math.min(0.05, elapsed / 1000)
      lastTime = now
      const { paused: isPaused, active: isActive, choice: chosen, highlighted: hi, theme: mode } = stateRef.current
      if (!isActive && paintedOnce) return
      if (pendingPointer) {
        updateHover(pendingPointer)
        pendingPointer = null
      }
      // When even the smaller buffer misses 10 fps repeatedly, spend frames on
      // interactions instead of ambient motion. Reassess only on resize.
      const focus = chosen ?? hi ?? hoveredId
      if (lean && paintedOnce) {
        if (mode !== lastRenderedTheme || focus !== lastFocus) reactUntil = Math.max(reactUntil, now + 1200)
        if (slowFrames < 4) slowFrames = elapsed > 100 ? slowFrames + 1 : 0
        if (slowFrames >= 4 && !chosen && now > reactUntil) return
      }
      lastFocus = focus
      if (mode !== lastRenderedTheme || chosen || hi || hoveredId) {
        settledFrames = 0
        lastRenderedTheme = mode
      }
      if (isPaused && paintedOnce && settledFrames > 18) return
      if (isPaused) settledFrames++

      const t = (now - clockStart) / 1000
      const isLight = mode === 'light'
      const effectiveHover = focus

      // Smoothly transition theme lighting
      const lerpRate = slowFrames >= 4 ? 1 : Math.min(1, dt * 4.5)
      hemi.color.lerp(isLight ? lightSky : darkSky, lerpRate)
      hemi.groundColor.lerp(isLight ? lightGround : darkGround, lerpRate)
      hemi.intensity += ((isLight ? 1.48 : 0.94) - hemi.intensity) * lerpRate
      keyLight.color.lerp(isLight ? lightKey : darkKey, lerpRate)
      keyLight.intensity += ((isLight ? 2.25 : 1.45) - keyLight.intensity) * lerpRate
      rimLight.intensity += ((isLight ? 0.55 : 0.88) - rimLight.intensity) * lerpRate
      frontFill.intensity += ((isLight ? 0.72 : 0.44) - frontFill.intensity) * lerpRate
      renderer.toneMappingExposure += ((isLight ? 1.18 : 1.06) - renderer.toneMappingExposure) * lerpRate

      // Practical lamp flicker & theme balance
      const flicker = isPaused ? 1 : 0.94 + 0.06 * Math.sin(t * 2.8) + 0.03 * Math.sin(t * 6.3)
      const practicalScale = (isLight ? 0.42 : 1.0) * lanternBoost
      porchLight.intensity = (effectiveHover === 'home' ? 8.2 : 5.4) * practicalScale * flicker
      doorLight.intensity = (chosen === 'home' ? 9.5 : effectiveHover === 'home' ? 5.6 : 3.6) * practicalScale * flicker
      lanternRLight.intensity = 5.8 * practicalScale * flicker
      lanternLLight.intensity = 4.2 * practicalScale * flicker
      postboxLight.intensity = (effectiveHover === 'inbox' ? 5.4 : 2.0) * (isLight ? 0.55 : 1.0)
      bookLight.intensity = (effectiveHover === 'review' ? 4.8 : 1.5) * (isLight ? 0.55 : 1.0)

      haloR.material.opacity = (isLight ? 0.24 : 0.72) * Math.min(1.4, lanternBoost) * flicker
      haloL.material.opacity = (isLight ? 0.2 : 0.6) * Math.min(1.4, lanternBoost) * flicker
      haloDoor.material.opacity =
        (chosen === 'home' ? 0.88 : effectiveHover === 'home' ? 0.45 : isLight ? 0.08 : 0.22) * flicker

      // Modulate emissives (windows & fairy bulbs) for day/night balance
      const emitMul = isLight ? 0.65 : 1.15
      for (const m of emissives) {
        const base = (m.userData.baseEmissiveIntensity as number) || 1.6
        m.emissiveIntensity += (base * emitMul - m.emissiveIntensity) * lerpRate
      }

      // Interactive animations: Post Office Door swing, Postbox Envelope glide, Book cover lift
      doorTargetAngle = chosen === 'home' ? -1.42 : effectiveHover === 'home' ? -0.24 : 0
      if (doorPivot) {
        doorPivot.rotation.y += (doorTargetAngle - doorPivot.rotation.y) * Math.min(1, dt * 6.5)
      }

      const envGoal = chosen === 'inbox' ? 1.0 : effectiveHover === 'inbox' ? 0.28 : 0
      envelopeProgress += (envGoal - envelopeProgress) * Math.min(1, dt * 7.0)
      if (envelopeObj && envelopeObj.userData.restPos) {
        const rest = envelopeObj.userData.restPos as THREE.Vector3
        const bob = isPaused ? 0 : Math.sin(t * 2.6) * 0.035 * (1 - envelopeProgress)
        // Slide envelope forward along local -Z into the letter slot (Three.js Y-up: Blender -Y is +Z!)
        envelopeObj.position.set(
          rest.x,
          rest.y + bob + Math.sin(envelopeProgress * Math.PI) * 0.14,
          rest.z - envelopeProgress * 0.42,
        )
        envelopeObj.scale.setScalar(Math.max(0.05, 1 - Math.max(0, envelopeProgress - 0.65) * 2.5))
      }

      bookOpenAngle = chosen === 'review' ? -1.65 : effectiveHover === 'review' ? -0.34 : 0
      if (bookCover) {
        bookCover.rotation.y += (bookOpenAngle - bookCover.rotation.y) * Math.min(1, dt * 6.5)
      }
      if (bookObj && !isPaused) {
        bookObj.position.y = 0.72 + (effectiveHover === 'review' ? 0.06 + Math.sin(t * 3) * 0.02 : 0)
      }

      // Fir tree spring sway
      if (treeShakeL > 0.005 && treesL) {
        treeShakeL *= Math.pow(0.08, dt)
        treesL.rotation.z = Math.sin(t * 26) * 0.03 * treeShakeL
      } else if (treesL) {
        treesL.rotation.z = 0
      }
      if (treeShakeR > 0.005 && treesR) {
        treeShakeR *= Math.pow(0.08, dt)
        treesR.rotation.z = Math.sin(t * 26) * 0.03 * treeShakeR
      } else if (treesR) {
        treesR.rotation.z = 0
      }

      // Chimney smoke puffs
      if (!isPaused) {
        for (let i = puffs.length - 1; i >= 0; i--) {
          const p = puffs[i]
          p.age += dt
          const frac = p.age / p.life
          if (frac >= 1) {
            if (puffs.length > 6) {
              scene.remove(p.sprite)
              p.sprite.material.dispose()
              puffs.splice(i, 1)
            } else {
              p.age = 0
              p.sprite.position.set(2.2 + (Math.random() - 0.5) * 0.14, 4.95, 0.32)
              p.sprite.scale.set(0.32, 0.32, 1)
            }
            continue
          }
          p.sprite.position.x += (p.vx + Math.sin(t * 1.1 + i) * 0.05) * dt
          p.sprite.position.y += p.vy * dt
          const s = 0.35 + frac * 1.45
          p.sprite.scale.set(s, s, 1)
          const op = frac < 0.2 ? (frac / 0.2) * 0.42 : (1 - frac) * 0.42
          p.sprite.material.opacity = op * (isLight ? 0.65 : 0.9)
        }
        // Tree snow burst sparkles
        for (let i = sparkles.length - 1; i >= 0; i--) {
          const sp = sparkles[i]
          sp.age += dt
          if (sp.age >= sp.life) {
            scene.remove(sp.sprite)
            sp.sprite.material.dispose()
            sparkles.splice(i, 1)
            continue
          }
          sp.vy -= 1.6 * dt
          sp.sprite.position.x += sp.vx * dt
          sp.sprite.position.y += sp.vy * dt
          sp.sprite.position.z += sp.vz * dt
          sp.sprite.material.opacity = Math.max(0, 1 - sp.age / sp.life)
        }
      }

      // Camera target: subtle mouse parallax + cinematic dolly-in zoom on click!
      smoothPointer.lerp(isPaused ? center : pointerNDC, Math.min(1, dt * 3.5))
      goalPos.copy(baseCamPos)
      goalLook.copy(baseLookAt)

      if (chosen === 'inbox') {
        goalPos.set(-3.0, 2.35, 7.2)
        goalLook.set(-3.36, 1.48, 2.55)
      } else if (chosen === 'home') {
        goalPos.set(0.7, 2.05, 7.6)
        goalLook.set(0.45, 1.42, 0.5)
      } else if (chosen === 'review') {
        goalPos.set(2.65, 2.55, 6.8)
        goalLook.set(3.05, 0.85, 2.72)
      } else {
        const breathe = isPaused ? 0 : Math.sin(t * 0.55) * 0.14
        goalPos.x += smoothPointer.x * 1.35
        goalPos.y += smoothPointer.y * 0.48 + breathe
        goalLook.x += smoothPointer.x * 0.28
        goalLook.y += smoothPointer.y * 0.12
      }

      const camSpeed = chosen ? 5.2 : 3.2
      currentCamPos.lerp(goalPos, Math.min(1, dt * camSpeed))
      currentLookAt.lerp(goalLook, Math.min(1, dt * camSpeed))
      cam.position.copy(currentCamPos)
      cam.lookAt(currentLookAt)

      renderer.render(scene, cam)
      if (!paintedOnce) {
        paintedOnce = true
        setReady(true)
      }
    }

    const stopFrames = visibleFrames(canvas, animate)

    return () => {
      disposed = true
      stopFrames()
      window.removeEventListener('scroll', scrolling)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      canvas.removeEventListener('click', onPointerClick)
      disposeScene(scene)
      renderer.dispose()
      stationRoot = null
    }
  }, [fallback])

  if (fallback) {
    return (
      <div className={styles.fallback} aria-hidden="true">
        <div className={styles.fallbackScene} />
      </div>
    )
  }

  return (
    <div
      ref={wrapRef}
      className={styles.stage}
      data-ready={ready}
      data-theme={theme}
      aria-label="겨울 우체국 3D 모형"
    >
      <canvas ref={canvasRef} className={styles.canvas} />
      {hover && !choice && (
        <div
          className={styles.signet}
          style={{ left: hover.x + 'px', top: hover.y + 'px' }}
          aria-hidden="true"
        >
          <strong>{hover.title}</strong>
          <span>{hover.subtitle}</span>
        </div>
      )}
      {whisper && (
        <output className={styles.whisper} aria-live="polite">
          {whisper}
        </output>
      )}
    </div>
  )
}
