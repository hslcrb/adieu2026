'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  canUseWebGL,
  createRenderer,
  disposeScene,
  enhanceAtelierMaterials,
  loadAtelierModel,
  softGlowTexture,
} from '../lib/three-atelier'
import { useTheme } from './Atmosphere'
import styles from './SantaDeliveryScene.module.css'

export type SleighMode = 'cruise' | 'dispatch' | 'orbit'

type Props = {
  mode?: SleighMode
  hasGifticon?: boolean
  recipientLabel?: string
  countdownLabel?: string
  compact?: boolean
  onRudolphTap?: () => void
}

// Gentle Web Audio sleigh bell harmonics triggered strictly on user gesture
function ringSleighBells(bright = false) {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const freqs = bright ? [1046.5, 1318.5, 1568.0, 2093.0] : [783.99, 987.77, 1174.66]
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      const t = now + idx * 0.055
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.linearRampToValueAtTime(0.036, t + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.65)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.68)
    })
    window.setTimeout(() => void ctx.close().catch(() => {}), 1100)
  } catch {
    /* Decorative sound only */
  }
}

export default function SantaDeliveryScene({
  mode = 'cruise',
  hasGifticon = false,
  recipientLabel,
  countdownLabel,
  compact = false,
  onRudolphTap,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const [ready, setReady] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [whisper, setWhisper] = useState('')
  const propsRef = useRef({ mode, hasGifticon, theme, onRudolphTap })
  propsRef.current = { mode, hasGifticon, theme, onRudolphTap }

  useEffect(() => {
    if (!whisper) return
    const t = window.setTimeout(() => setWhisper(''), 2400)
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
    let raf = 0
    const renderer = createRenderer(canvas, true)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setClearColor(0x000000, 0)

    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.2, 120)
    const baseCam = new THREE.Vector3(0.4, 2.35, 9.2)
    cam.position.copy(baseCam)
    cam.lookAt(0.2, 0.6, 0)

    // Lighting rig: cool moonlight + warm lantern + Rudolph's ruby nose
    const hemi = new THREE.HemisphereLight(0x9ec0ec, 0x26354e, 1.05)
    scene.add(hemi)

    const moonLight = new THREE.DirectionalLight(0xd9e9ff, 1.55)
    moonLight.position.set(-5, 9, 6)
    scene.add(moonLight)

    const rimLight = new THREE.DirectionalLight(0xffd28e, 0.9)
    rimLight.position.set(6, 4, -5)
    scene.add(rimLight)

    const sleighGroup = new THREE.Group()
    scene.add(sleighGroup)

    const rudolphLight = new THREE.PointLight(0xff2b2b, 4.2, 7.5, 1.5)
    rudolphLight.position.set(2.85, 1.05, 0)
    sleighGroup.add(rudolphLight)

    const lanternLight = new THREE.PointLight(0xffbe5c, 3.6, 6.5, 1.5)
    lanternLight.position.set(0.45, 0.8, 0.2)
    sleighGroup.add(lanternLight)

    const glowTex = softGlowTexture()
    const noseHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff3b3b,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    noseHalo.position.set(2.78, 1.01, 0)
    noseHalo.scale.set(0.95, 0.95, 1)
    sleighGroup.add(noseHalo)

    const moonDisc = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xfff0cc,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    moonDisc.position.set(-5.2, 3.8, -14)
    moonDisc.scale.set(7.5, 7.5, 1)
    scene.add(moonDisc)

    // Starfield
    const starCount = 140
    const starPositions = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 34
      starPositions[i * 3 + 1] = (Math.random() - 0.25) * 16
      starPositions[i * 3 + 2] = -6 - Math.random() * 18
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    const starMat = new THREE.PointsMaterial({
      color: 0xf7efe0,
      size: 0.085,
      transparent: true,
      opacity: 0.78,
    })
    scene.add(new THREE.Points(starGeo, starMat))

    // Stardust trail particles behind the sleigh runners
    type Dust = { sprite: THREE.Sprite; vx: number; vy: number; vz: number; age: number; life: number }
    const dusts: Dust[] = []
    const spawnDust = (origin: THREE.Vector3, color = 0xffdf99, burst = false) => {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color,
        transparent: true,
        opacity: burst ? 0.95 : 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      const sprite = new THREE.Sprite(mat)
      sprite.position.copy(origin)
      const sz = burst ? 0.22 + Math.random() * 0.2 : 0.14 + Math.random() * 0.14
      sprite.scale.set(sz, sz, 1)
      scene.add(sprite)
      dusts.push({
        sprite,
        vx: burst ? (Math.random() - 0.5) * 2.4 : -1.9 - Math.random() * 1.1,
        vy: burst ? (Math.random() - 0.3) * 1.8 : (Math.random() - 0.5) * 0.32,
        vz: (Math.random() - 0.5) * 0.4,
        age: 0,
        life: burst ? 1.1 + Math.random() * 0.5 : 1.35 + Math.random() * 0.55,
      })
    }

    let rudolphNode: THREE.Object3D | null = null
    let parcelNode: THREE.Object3D | null = null
    let letterNode: THREE.Object3D | null = null
    let nosePulse = 1.0
    let dispatchProgress = 0
    const pointer = new THREE.Vector2(0, 0)
    const smoothPointer = new THREE.Vector2(0, 0)
    const raycaster = new THREE.Raycaster()
    const clickTargets: { mesh: THREE.Object3D; kind: 'rudolph' | 'parcel' | 'letter' }[] = []

    loadAtelierModel('sleigh')
      .then((model) => {
        if (disposed) return
        enhanceAtelierMaterials(model, false, false)
        sleighGroup.add(model)
        rudolphNode = model.getObjectByName('Interactive_Rudolph') ?? null
        parcelNode = model.getObjectByName('Interactive_GiftParcel') ?? null
        letterNode = model.getObjectByName('Interactive_Letter') ?? null

        const bind = (name: string, kind: 'rudolph' | 'parcel' | 'letter') => {
          model.getObjectByName(name)?.traverse((child) => {
            if (child instanceof THREE.Mesh) clickTargets.push({ mesh: child, kind })
          })
        }
        bind('Interactive_Rudolph', 'rudolph')
        bind('Rudolph_Nose', 'rudolph')
        bind('Interactive_GiftParcel', 'parcel')
        bind('Interactive_Letter', 'letter')
        setReady(true)
      })
      .catch(() => {
        if (!disposed) setFallback(true)
      })

    const resize = () => {
      const w = Math.max(1, container.clientWidth)
      const h = Math.max(1, container.clientHeight)
      renderer.setSize(w, h, false)
      cam.aspect = w / h
      cam.fov = w / h < 1.25 ? 36 : 28
      cam.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
    }

    const onClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(ndc, cam)
      const hits = raycaster.intersectObjects(
        clickTargets.map((t) => t.mesh),
        false,
      )
      if (!hits.length) {
        ringSleighBells(false)
        for (let i = 0; i < 10; i++) spawnDust(sleighGroup.position.clone().add(new THREE.Vector3(-0.6, 0.3, 0)), 0xffdf99, true)
        return
      }
      const found = clickTargets.find((t) => t.mesh === hits[0].object)
      if (found?.kind === 'rudolph') {
        nosePulse = 2.4
        ringSleighBells(true)
        for (let i = 0; i < 16; i++) {
          spawnDust(hits[0].point.clone(), i % 2 === 0 ? 0xff4b4b : 0xffe4a0, true)
        }
        setWhisper('루돌프의 붉은 코가 겨울 밤길을 환하게 비춰요')
        propsRef.current.onRudolphTap?.()
      } else if (found?.kind === 'parcel') {
        ringSleighBells(true)
        for (let i = 0; i < 12; i++) spawnDust(hits[0].point.clone(), 0x8ef2cc, true)
        setWhisper(
          propsRef.current.hasGifticon
            ? '기프티콘 선물이 리본으로 안전하게 묶여 있어요'
            : '기프티콘 이미지를 첨부하면 산타 썰매에 함께 실려요',
        )
      } else {
        ringSleighBells(false)
        setWhisper('밀랍으로 봉인된 편지가 도착 시간을 기다리며 날아가요')
      }
    }

    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('click', onClick)

    let last = performance.now()
    const start = last
    let dustTimer = 0
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const t = (now - start) / 1000
      const { mode: curMode, hasGifticon: hasGift, theme: curTheme } = propsRef.current
      const isLight = curTheme === 'light'

      hemi.intensity += ((isLight ? 1.5 : 1.05) - hemi.intensity) * Math.min(1, dt * 4)
      starMat.opacity = isLight ? 0.28 : 0.82
      moonDisc.material.opacity = isLight ? 0.35 : 0.8

      // Sleigh flight kinematics
      if (curMode === 'dispatch' && !reduceMotion) {
        dispatchProgress = Math.min(1, dispatchProgress + dt * 0.42)
        const arc = Math.sin(dispatchProgress * Math.PI)
        sleighGroup.position.set(-2.2 + dispatchProgress * 6.8, 0.3 + arc * 1.9, -dispatchProgress * 2.2)
        sleighGroup.rotation.z = 0.14 - dispatchProgress * 0.08
        sleighGroup.rotation.y = -0.22 + dispatchProgress * 0.28
      } else {
        dispatchProgress = 0
        const bob = reduceMotion ? 0 : Math.sin(t * 2.1) * 0.16
        const sway = reduceMotion ? 0 : Math.sin(t * 1.15) * 0.055
        sleighGroup.position.set(
          reduceMotion ? 0 : Math.sin(t * 0.55) * 0.35,
          0.35 + bob,
          0,
        )
        sleighGroup.rotation.z = sway
        sleighGroup.rotation.y = -0.28 + (reduceMotion ? 0 : Math.sin(t * 0.4) * 0.12)
      }

      // Rudolph galloping bob & glowing red nose pulse
      if (rudolphNode && !reduceMotion) {
        rudolphNode.position.y = 0.35 + Math.sin(t * 6.4) * 0.075
        rudolphNode.rotation.z = Math.sin(t * 6.4 - 0.6) * 0.06
      }
      nosePulse = Math.max(1.0, nosePulse - dt * 1.8)
      const pulse = (0.85 + 0.18 * Math.sin(t * 4.5)) * nosePulse
      rudolphLight.intensity = 4.2 * pulse
      noseHalo.scale.setScalar(0.88 * pulse)

      // Parcel & floating sealed letter emphasis
      if (parcelNode) {
        parcelNode.visible = true
        const s = hasGift ? 1.12 + Math.sin(t * 3.2) * 0.04 : 0.78
        parcelNode.scale.setScalar(s)
      }
      if (letterNode && !reduceMotion) {
        letterNode.position.y = 1.08 + Math.sin(t * 2.8 + 1.1) * 0.08
        letterNode.rotation.y = Math.sin(t * 1.6) * 0.18
      }

      // Spawn stardust trail
      if (!reduceMotion) {
        dustTimer += dt
        if (dustTimer > (curMode === 'dispatch' ? 0.035 : 0.085)) {
          dustTimer = 0
          const tail = new THREE.Vector3(-1.35, 0.1, (Math.random() - 0.5) * 0.75)
          tail.applyMatrix4(sleighGroup.matrixWorld)
          spawnDust(tail, hasGift && Math.random() > 0.6 ? 0x9ef0d0 : 0xffdf99, false)
        }
        for (let i = dusts.length - 1; i >= 0; i--) {
          const d = dusts[i]
          d.age += dt
          if (d.age >= d.life) {
            scene.remove(d.sprite)
            d.sprite.material.dispose()
            dusts.splice(i, 1)
            continue
          }
          d.sprite.position.x += d.vx * dt
          d.sprite.position.y += d.vy * dt
          d.sprite.position.z += d.vz * dt
          d.sprite.material.opacity = Math.max(0, (1 - d.age / d.life) * 0.82)
        }
      }

      // Smooth pointer parallax camera
      smoothPointer.lerp(reduceMotion ? new THREE.Vector2(0, 0) : pointer, Math.min(1, dt * 3.5))
      cam.position.set(
        baseCam.x + smoothPointer.x * 1.15,
        baseCam.y + smoothPointer.y * 0.52,
        baseCam.z,
      )
      cam.lookAt(0.25 + smoothPointer.x * 0.25, 0.65 + smoothPointer.y * 0.15, 0)

      renderer.render(scene, cam)
    }

    raf = requestAnimationFrame(animate)

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('click', onClick)
      starGeo.dispose()
      starMat.dispose()
      disposeScene(scene)
      renderer.dispose()
    }
  }, [])

  return (
    <div
      ref={wrapRef}
      className={styles.stage}
      data-compact={compact}
      data-ready={ready}
      data-theme={theme}
      aria-label="산타할아버지와 루돌프 3D 배달 썰매"
    >
      {fallback ? (
        <div className={styles.fallback} aria-hidden="true">
          <div className={styles.moon} />
          <p>산타와 루돌프가 겨울 밤하늘을 건너 편지를 전하고 있어요</p>
        </div>
      ) : (
        <canvas ref={canvasRef} className={styles.canvas} />
      )}
      <div className={styles.hud}>
        <div className={styles.badge}>
          <span className={styles.dot} aria-hidden="true" />
          <span>{mode === 'dispatch' ? '산타 썰매가 밤하늘로 출발했어요' : '루돌프 썰매 배달 중'}</span>
        </div>
        {(recipientLabel || countdownLabel) && (
          <div className={styles.meta}>
            {recipientLabel && <strong>{recipientLabel}</strong>}
            {countdownLabel && <span>{countdownLabel}</span>}
          </div>
        )}
      </div>
      <p className={styles.hint}>루돌프의 붉은 코나 선물 상자를 눌러 보세요</p>
      {whisper && (
        <output className={styles.whisper} aria-live="polite">
          {whisper}
        </output>
      )}
    </div>
  )
}
