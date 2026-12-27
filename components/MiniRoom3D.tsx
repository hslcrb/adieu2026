'use client'
import { visibleFrames } from '../lib/visible-frames'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import type { Room } from '../lib/miniroom'
import {
  canUseWebGL,
  createRenderer,
  resizeRenderer,
  disposeScene,
  enhanceAtelierMaterials,
  loadAtelierModel,
  softGlowTexture,
} from '../lib/three-atelier'
import { useTheme } from './Atmosphere'

type Props = {
  room: Room
  position: number // 30..286 pixel-room range mapped to room X (-2.2..2.2)
  light: boolean
  playing: boolean
  action?: 'pet' | 'wave'
  zoomingComputer: boolean
  onWalk: (pos: number) => void
  onToggleMusic: () => void
  onToggleLight: () => void
  onOpenComputer: () => void
  onPet: () => void
  onWave: () => void
  onFallback: () => void
}

// Dynamic painted backdrop plane visible right through the 3D window!
function paintWindowBackdrop(ctx: CanvasRenderingContext2D, backdrop: number, t: number) {
  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const grad = ctx.createLinearGradient(0, 0, 0, h)
  if (backdrop === 0) {
    // 첫눈 내린 밤
    grad.addColorStop(0, '#0c203b')
    grad.addColorStop(0.6, '#1a3f62')
    grad.addColorStop(1, '#688ea8')
  } else if (backdrop === 1) {
    // 노을 지는 저녁
    grad.addColorStop(0, '#3a2a54')
    grad.addColorStop(0.45, '#be5c54')
    grad.addColorStop(0.85, '#f6b172')
    grad.addColorStop(1, '#ffe4a8')
  } else {
    // 벚꽃 핀 아침
    grad.addColorStop(0, '#7dbce8')
    grad.addColorStop(0.65, '#c6e5f7')
    grad.addColorStop(1, '#ffe9ef')
  }
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  if (backdrop === 0) {
    // Moon + twinkling stars + falling snow
    ctx.fillStyle = '#fff5cc'
    ctx.beginPath()
    ctx.arc(w * 0.72, h * 0.28, 16, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 73 + t * (12 + (i % 4) * 6)) % (w + 16)) - 8
      const sy = ((i * 47 + t * (22 + (i % 3) * 11)) % (h + 16)) - 8
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 2 + i)
      ctx.beginPath()
      ctx.arc(sx, sy, 1.5 + (i % 3) * 0.7, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  } else if (backdrop === 1) {
    ctx.fillStyle = '#ffdf9e'
    ctx.beginPath()
    ctx.arc(w * 0.48, h * 0.68, 26, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Soft cherry blossom petals
    ctx.fillStyle = '#ffb8cf'
    for (let i = 0; i < 18; i++) {
      const px = ((i * 61 + t * 24 + Math.sin(t + i) * 14) % (w + 20)) - 10
      const py = ((i * 43 + t * 18) % (h + 20)) - 10
      ctx.beginPath()
      ctx.ellipse(px, py, 4, 2.2, t + i, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

export function MiniRoom3D(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const [ready, setReady] = useState(false)
  const stateRef = useRef({ ...props, theme })
  stateRef.current = { ...props, theme }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!canUseWebGL()) {
      stateRef.current.onFallback()
      return
    }

    let disposed = false
    const renderer = createRenderer(canvas, false)
    const scene = new THREE.Scene()
    const background = new THREE.Color(0x2a1f1a)
    scene.background = background

    const baseCamPos = new THREE.Vector3(2.35, 3.65, 7.6)
    const baseLookAt = new THREE.Vector3(-0.05, 1.15, 0.25)
    const cam = new THREE.PerspectiveCamera(31, 320 / 176, 0.2, 60)
    cam.position.copy(baseCamPos)
    cam.lookAt(baseLookAt)

    const hemi = new THREE.HemisphereLight(0xffe9cc, 0x5c4132, 0.9)
    scene.add(hemi)
    const winLight = new THREE.DirectionalLight(0xc2dcff, 1.1)
    winLight.position.set(0.5, 4.5, -5.5)
    scene.add(winLight)
    const roomFill = new THREE.DirectionalLight(0xfff0d6, 0.85)
    roomFill.position.set(4, 6, 5)
    roomFill.castShadow = true
    roomFill.shadow.mapSize.set(512, 512)
    scene.add(roomFill)

    const lampPoint = new THREE.PointLight(0xffbe66, 4.6, 9, 1.5)
    lampPoint.position.set(2.65, 2.05, -1.25)
    scene.add(lampPoint)

    const crtGlowLight = new THREE.PointLight(0x3ad6cc, 1.6, 5, 1.8)
    crtGlowLight.position.set(1.72, 1.48, -0.55)
    scene.add(crtGlowLight)

    // Animated backdrop plane behind the open window (Blender y=+2.4 -> Three z=-2.4)
    const bgCanvas = document.createElement('canvas')
    bgCanvas.width = 256
    bgCanvas.height = 176
    const bgCtx = bgCanvas.getContext('2d')!
    const bgTex = new THREE.CanvasTexture(bgCanvas)
    bgTex.colorSpace = THREE.SRGBColorSpace
    const bgPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.2),
      new THREE.MeshBasicMaterial({ map: bgTex }),
    )
    bgPlane.position.set(0, 1.88, -2.42)
    scene.add(bgPlane)

    // Floating hearts & music notes
    const glowTex = softGlowTexture()
    const particles: { sprite: THREE.Sprite; vy: number; vx: number; age: number; life: number }[] = []
    const spawnSparkle = (pos: THREE.Vector3, colorHex: number) => {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
      const sp = new THREE.Sprite(mat)
      sp.position.copy(pos)
      sp.scale.set(0.32, 0.32, 1)
      scene.add(sp)
      particles.push({ sprite: sp, vy: 0.75 + Math.random() * 0.35, vx: (Math.random() - 0.5) * 0.35, age: 0, life: 1.3 })
    }

    let platter: THREE.Object3D | null = null
    let tonearm: THREE.Object3D | null = null
    let lampShade: THREE.Object3D | null = null
    let minime: THREE.Object3D | null = null
    let armR: THREE.Object3D | null = null
    let legL: THREE.Object3D | null = null
    let legR: THREE.Object3D | null = null
    let petRoot: THREE.Object3D | null = null
    const looks: (THREE.Object3D | null)[] = []
    const pets: (THREE.Object3D | null)[] = []
    const hitTargets: { mesh: THREE.Object3D; kind: 'computer' | 'turntable' | 'lamp' | 'pet' | 'minime' | 'floor' }[] = []

    let meshes: THREE.Object3D[] = []
    loadAtelierModel('miniroom')
      .then((model) => {
        if (disposed) return
        enhanceAtelierMaterials(model, true, true)
        scene.add(model)

        platter = model.getObjectByName('Vinyl_Platter') ?? null
        tonearm = model.getObjectByName('Turntable_Tonearm') ?? null
        lampShade = model.getObjectByName('Lamp_Shade') ?? null
        minime = model.getObjectByName('MiniMe_Root') ?? null
        armR = model.getObjectByName('MiniMe_Arm_R') ?? null
        legL = model.getObjectByName('MiniMe_Leg_L') ?? null
        legR = model.getObjectByName('MiniMe_Leg_R') ?? null
        petRoot = model.getObjectByName('Interactive_Pet') ?? null

        for (let i = 0; i < 4; i++) looks.push(model.getObjectByName('Look_' + i) ?? null)
        for (let i = 0; i < 3; i++) pets.push(model.getObjectByName('Pet_' + i) ?? null)

        const reg = (name: string, kind: 'computer' | 'turntable' | 'lamp' | 'pet' | 'minime') => {
          const obj = model.getObjectByName(name)
          obj?.traverse((c) => {
            if (c instanceof THREE.Mesh) hitTargets.push({ mesh: c, kind })
          })
        }
        reg('Interactive_Computer', 'computer')
        reg('Interactive_Turntable', 'turntable')
        reg('Interactive_Lamp', 'lamp')
        reg('Interactive_Pet', 'pet')
        reg('MiniMe_Root', 'minime')
        model.traverse((c) => {
          if (c instanceof THREE.Mesh && !hitTargets.some((h) => h.mesh === c)) {
            hitTargets.push({ mesh: c, kind: 'floor' })
          }
        })

        meshes = hitTargets.map(target => target.mesh)
        setReady(true)
      })
      .catch(() => {
        if (!disposed) stateRef.current.onFallback()
      })

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const w = Math.max(1, parent.clientWidth)
      const h = Math.max(1, parent.clientHeight)
      resizeRenderer(renderer, w, h)
      cam.aspect = w / h
      cam.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const pick = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(ndc, cam)
      const hits = raycaster.intersectObjects(meshes, false)
      if (!hits.length) return null
      const found = hitTargets.find((h) => h.mesh === hits[0].object)
      return found ? { kind: found.kind, point: hits[0].point } : null
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const hit = pick(e.clientX, e.clientY)
      canvas.style.cursor = hit && hit.kind !== 'floor' ? 'pointer' : 'default'
    }

    const onClick = (e: MouseEvent) => {
      const hit = pick(e.clientX, e.clientY)
      if (!hit) return
      if (hit.kind === 'computer') stateRef.current.onOpenComputer()
      else if (hit.kind === 'turntable') stateRef.current.onToggleMusic()
      else if (hit.kind === 'lamp') stateRef.current.onToggleLight()
      else if (hit.kind === 'pet') stateRef.current.onPet()
      else if (hit.kind === 'minime') stateRef.current.onWave()
      else {
        // Map floor X (-2.4..2.4) back to 30..286
        const clamped = Math.max(-2.1, Math.min(2.1, hit.point.x))
        const mapped = Math.round(((clamped + 2.1) / 4.2) * (286 - 30) + 30)
        stateRef.current.onWalk(mapped)
      }
    }

    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('click', onClick)

    const computerPos = new THREE.Vector3(1.74, 1.56, 0.55)
    const computerLook = new THREE.Vector3(1.74, 1.44, -1.1)
    let lit: boolean | undefined
    let backdrop: number | undefined
    const curCamPos = baseCamPos.clone()
    const curLookAt = baseLookAt.clone()
    let curCharX = 0
    let lastBackdropPaint = 0
    let lastNoteSpawn = 0
    let lastHeartSpawn = 0
    let lastTime = performance.now()
    const startTime = lastTime

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const animate = (now: number) => {
      if (!meshes.length) return
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now
      const t = (now - startTime) / 1000
      const st = stateRef.current
      const reduce = reducedMotion.matches

      // Repaint window backdrop at ~15fps
      if (backdrop !== st.room.backdrop || (!reduce && now - lastBackdropPaint > 66)) {
        backdrop = st.room.backdrop
        lastBackdropPaint = now
        paintWindowBackdrop(bgCtx, st.room.backdrop, reduce ? 1.5 : t)
        bgTex.needsUpdate = true
      }

      // Sync backdrop window lighting + theme + floor lamp
      const winColor = st.room.backdrop === 0 ? 0x9ec4ff : st.room.backdrop === 1 ? 0xffb17c : 0xffe4f0
      winLight.color.setHex(winColor)
      const isLightTheme = st.theme === 'light'
      background.setHex(isLightTheme ? 0x3b2c22 : 0x1e1917)
      hemi.intensity = (st.light ? 1.05 : 0.45) + (isLightTheme ? 0.25 : 0)
      roomFill.intensity = st.light ? 0.92 : 0.28
      lampPoint.intensity += ((st.light ? 5.2 : 0.0) - lampPoint.intensity) * 0.16

      if (lampShade && lit !== st.light) {
        lit = st.light
        lampShade.traverse((c) => {
          if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial) {
            c.material.emissiveIntensity = st.light ? 1.85 : 0.05
          }
        })
      }

      // Sync Look & Pet visibility
      for (let i = 0; i < looks.length; i++) {
        if (looks[i]) looks[i]!.visible = st.room.look === i
      }
      for (let i = 0; i < pets.length; i++) {
        if (pets[i]) pets[i]!.visible = st.room.pet === i
      }

      // Turntable spin & tonearm
      if (platter && st.playing && !reduce) {
        platter.rotation.y -= dt * 2.4
        if (now - lastNoteSpawn > 950) {
          lastNoteSpawn = now
          spawnSparkle(new THREE.Vector3(-2.25, 1.32, -0.85), 0xffd27d)
        }
      }
      if (tonearm) {
        const armGoal = st.playing ? 0.34 : 0.0
        tonearm.rotation.y += (armGoal - tonearm.rotation.y) * 0.1
      }

      // Mini-me walking & waving
      const targetX = ((st.position - 30) / (286 - 30)) * 4.2 - 2.1
      const dx = targetX - curCharX
      const walking = Math.abs(dx) > 0.04
      if (walking) {
        curCharX += reduce ? dx : Math.sign(dx) * Math.min(Math.abs(dx), dt * 2.6)
      }
      if (minime) {
        minime.position.x = curCharX
        minime.position.y = 0.05 + (walking && !reduce ? Math.abs(Math.sin(t * 12)) * 0.08 : 0)
        const targetRot = walking ? (dx > 0 ? 0.45 : -0.45) : 0
        minime.rotation.y += (targetRot - minime.rotation.y) * 0.14
      }
      if (legL && legR) {
        const stride = walking && !reduce ? Math.sin(t * 12) * 0.55 : 0
        legL.rotation.x = stride
        legR.rotation.x = -stride
      }
      if (armR) {
        const wave = st.action === 'wave' && !reduce ? 1.55 + Math.sin(t * 16) * 0.42 : 0
        armR.rotation.z += (wave - armR.rotation.z) * 0.2
      }
      if (petRoot) {
        petRoot.position.y = 0.06 + (st.action === 'pet' && !reduce ? Math.abs(Math.sin(t * 11)) * 0.12 : 0)
        if (st.action === 'pet' && !reduce && now - lastHeartSpawn > 320) {
          lastHeartSpawn = now
          spawnSparkle(new THREE.Vector3(1.15, 0.72, 0.52), 0xff7b88)
        }
      }

      // Floating particles update
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.age += dt
        if (p.age >= p.life) {
          scene.remove(p.sprite)
          p.sprite.material.dispose()
          particles.splice(i, 1)
          continue
        }
        p.sprite.position.y += p.vy * dt
        p.sprite.position.x += p.vx * dt
        p.sprite.material.opacity = Math.max(0, 1 - p.age / p.life)
      }

      // Camera: smoothly zoom right into the desk CRT monitor when computer is clicked!
      const goalPos = st.zoomingComputer ? computerPos : baseCamPos
      const goalLook = st.zoomingComputer ? computerLook : baseLookAt
      curCamPos.lerp(goalPos, Math.min(1, dt * (st.zoomingComputer ? 7.5 : 3.5)))
      curLookAt.lerp(goalLook, Math.min(1, dt * (st.zoomingComputer ? 7.5 : 3.5)))
      cam.position.copy(curCamPos)
      cam.lookAt(curLookAt)

      renderer.render(scene, cam)
    }

    const stopFrames = visibleFrames(canvas, animate)

    return () => {
      disposed = true
      stopFrames()
      ro.disconnect()
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('click', onClick)
      bgTex.dispose()
      disposeScene(scene)
      renderer.dispose()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        borderRadius: 'inherit',
        opacity: ready ? 1 : 0,
        transition: 'opacity 0.45s ease',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      aria-label="3D 미니룸"
    />
  )
}
