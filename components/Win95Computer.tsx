'use client'
import { visibleFrames } from '../lib/visible-frames'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Mail, Monitor, Power, Sparkles, SunMoon, X } from 'lucide-react'
import {
  canUseWebGL,
  createRenderer,
  resizeRenderer,
  disposeScene,
  enhanceAtelierMaterials,
  loadAtelierModel,
} from '../lib/three-atelier'
import { setAppTheme, useTheme } from './Atmosphere'
import styles from './Win95Computer.module.css'

type Phase = 'poweron' | 'boot' | 'desktop' | 'shutdown'

function playWin95Chime(kind: 'boot' | 'click' | 'off') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    if (kind === 'click') {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'square'
      osc.frequency.setValueAtTime(160, now)
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.045)
      g.gain.setValueAtTime(0.05, now)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05)
      osc.connect(g).connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.055)
      window.setTimeout(() => void ctx.close().catch(() => {}), 250)
      return
    }
    // Nostalgic warm 90s shimmering chord
    const notes =
      kind === 'boot'
        ? [
            { f: 311.13, t: 0.0, d: 1.4, v: 0.032 },
            { f: 392.0, t: 0.14, d: 1.35, v: 0.032 },
            { f: 466.16, t: 0.28, d: 1.3, v: 0.03 },
            { f: 622.25, t: 0.44, d: 1.5, v: 0.034 },
            { f: 932.33, t: 0.62, d: 1.4, v: 0.022 },
          ]
        : [
            { f: 622.25, t: 0.0, d: 0.4, v: 0.028 },
            { f: 466.16, t: 0.12, d: 0.45, v: 0.026 },
            { f: 311.13, t: 0.25, d: 0.55, v: 0.026 },
          ]
    for (const n of notes) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = n.f
      g.gain.setValueAtTime(0.0001, now + n.t)
      g.gain.linearRampToValueAtTime(n.v, now + n.t + 0.04)
      g.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d)
      osc.connect(g).connect(ctx.destination)
      osc.start(now + n.t)
      osc.stop(now + n.t + n.d + 0.05)
    }
    window.setTimeout(() => void ctx.close().catch(() => {}), 2400)
  } catch {
    /* Purely optional sound */
  }
}

function ComputerBackdrop3D({ phase }: { phase: Phase }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canUseWebGL()) return
    let disposed = false
    const renderer = createRenderer(canvas, true)
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.2, 40)
    cam.position.set(0, 1.72, 4.95)
    cam.lookAt(0, 1.48, 0)

    const hemi = new THREE.HemisphereLight(0xdce8ff, 0x3b2c22, 0.9)
    scene.add(hemi)
    const deskLamp = new THREE.PointLight(0xffb866, 4.8, 12, 1.6)
    deskLamp.position.set(-2.4, 3.2, 2.4)
    scene.add(deskLamp)
    const crtBounce = new THREE.PointLight(0x4fd6cc, 0, 8, 1.8)
    crtBounce.position.set(0, 1.55, 1.6)
    scene.add(crtBounce)

    let pwrLed: THREE.Object3D | null = null
    let hddLed: THREE.Object3D | null = null
    let screenMesh: THREE.Mesh | null = null
    let computerRoot: THREE.Group | null = null

    loadAtelierModel('computer')
      .then((model) => {
        if (disposed) return
        computerRoot = model
        enhanceAtelierMaterials(model, false, false)
        scene.add(model)
        pwrLed = model.getObjectByName('Power_LED') ?? null
        hddLed = model.getObjectByName('HDD_LED') ?? null
        const sc = model.getObjectByName('CRT_Screen')
        sc?.traverse((c) => {
          if (c instanceof THREE.Mesh) screenMesh = c
        })
      })
      .catch(() => {})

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

    const start = performance.now()
    const animate = (now: number) => {
      const t = (now - start) / 1000
      const p = phaseRef.current
      const on = p === 'boot' || p === 'desktop'
      crtBounce.intensity += ((on ? 3.2 : p === 'poweron' ? 5.5 : 0.1) - crtBounce.intensity) * 0.12
      const targetZ = p === 'desktop' ? 3.45 : p === 'boot' ? 3.95 : 4.95
      cam.position.z += (targetZ - cam.position.z) * 0.08
      cam.position.x = Math.sin(t * 0.45) * 0.08
      cam.lookAt(0, 1.48, 0)
      if (pwrLed) pwrLed.visible = p !== 'shutdown'
      if (hddLed) hddLed.visible = p === 'boot' ? Math.sin(t * 28) > 0 : Math.sin(t * 5) > 0.72
      if (screenMesh && screenMesh.material instanceof THREE.MeshStandardMaterial) {
        screenMesh.material.emissive.setHex(on ? 0x1e6b6b : 0x050809)
        screenMesh.material.emissiveIntensity = on ? 1.2 : 0.05
      }
      if (computerRoot) {
        computerRoot.rotation.y = Math.sin(t * 0.35) * 0.03
      }
      renderer.render(scene, cam)
    }
    const stopFrames = visibleFrames(canvas, animate)
    return () => {
      disposed = true
      stopFrames()
      ro.disconnect()
      disposeScene(scene)
      renderer.dispose()
    }
  }, [])

  return <canvas ref={canvasRef} className={styles.bg3d} aria-hidden="true" />
}

export function Win95Computer({
  visitor,
  onEnterMail,
  onClose,
}: {
  visitor: boolean
  onEnterMail: () => void
  onClose: () => void
}) {
  const theme = useTheme()
  const [phase, setPhase] = useState<Phase>('poweron')
  const [startMenu, setStartMenu] = useState(false)
  const [clock, setClock] = useState('오후 11:55')
  const [bootProgress, setBootProgress] = useState(14)

  useEffect(() => {
    const formatClock = () => {
      const d = new Date()
      const h = d.getHours()
      const m = String(d.getMinutes()).padStart(2, '0')
      const ap = h >= 12 ? '오후' : '오전'
      const h12 = h % 12 || 12
      setClock(`${ap} ${h12}:${m}`)
    }
    formatClock()
    const id = window.setInterval(formatClock, 15000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    playWin95Chime('click')
    if (reduce) {
      setPhase('desktop')
      return
    }
    const t1 = window.setTimeout(() => {
      setPhase('boot')
      playWin95Chime('boot')
    }, 420)
    const t2 = window.setTimeout(() => setBootProgress(62), 780)
    const t3 = window.setTimeout(() => setBootProgress(100), 1180)
    const t4 = window.setTimeout(() => setPhase('desktop'), 1480)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearTimeout(t3)
      window.clearTimeout(t4)
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') powerOff()
      else if (e.key === 'Enter' && phase === 'desktop') onEnterMail()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function powerOff() {
    if (phase === 'shutdown') return
    playWin95Chime('off')
    setPhase('shutdown')
    window.setTimeout(onClose, 380)
  }

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={visitor ? '아듀 95 컴퓨터 — 편지 쓰기' : '아듀 95 컴퓨터 — 편지함'}
      data-phase={phase}
      data-theme={theme}
    >
      <ComputerBackdrop3D phase={phase} />

      <div className={styles.bezel}>
        <div className={styles.bezelTop}>
          <span className={styles.brandBadge}>ADIEU · 95 CRT</span>
          <button type="button" className={styles.skipBtn} onClick={onEnterMail}>
            바로 들어가기 →
          </button>
        </div>

        <div className={styles.crtFrame}>
          <div className={styles.crtScreen} data-phase={phase}>
            {/* CRT Power-On / Shutdown Phosphor Flash */}
            {(phase === 'poweron' || phase === 'shutdown') && <div className={styles.phosphorBeam} />}

            {/* Windows 95 Boot Splash */}
            {phase === 'boot' && (
              <div className={styles.bootScreen}>
                <div className={styles.bootClouds}>
                  <div className={styles.bootLogo}>
                    <span className={styles.winFlag} aria-hidden="true">
                      <i className={styles.fRed} />
                      <i className={styles.fGreen} />
                      <i className={styles.fBlue} />
                      <i className={styles.fYellow} />
                    </span>
                    <div>
                      <small>Adieu Post Office</small>
                      <strong>
                        Winter <em>95</em>
                      </strong>
                    </div>
                  </div>
                  <p className={styles.bootSub}>겨울 우체국 암호화 편지함을 여는 중...</p>
                </div>
                <div className={styles.bootBar}>
                  <div className={styles.bootFill} style={{ width: bootProgress + '%' }} />
                </div>
              </div>
            )}

            {/* Interactive Windows 95 Desktop */}
            {phase === 'desktop' && (
              <div className={styles.desktop} onClick={() => setStartMenu(false)}>
                <div className={styles.icons}>
                  <button type="button" className={styles.deskIcon} onClick={onEnterMail}>
                    <span className={styles.iconBox}>
                      <Mail size={22} />
                    </span>
                    <span>{visitor ? '편지 쓰기' : '내 편지함'}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.deskIcon}
                    onClick={(e) => {
                      e.stopPropagation()
                      setAppTheme(theme === 'light' ? 'dark' : 'light')
                    }}
                  >
                    <span className={styles.iconBox}>
                      <SunMoon size={22} />
                    </span>
                    <span>{theme === 'light' ? '겨울 밤' : '겨울 낮'}</span>
                  </button>
                  <button type="button" className={styles.deskIcon} onClick={powerOff}>
                    <span className={styles.iconBox}>
                      <Monitor size={22} />
                    </span>
                    <span>미니룸으로</span>
                  </button>
                </div>

                {/* Foreground Win95 Mail Window */}
                <div className={styles.window} onClick={(e) => e.stopPropagation()}>
                  <div className={styles.titleBar}>
                    <span className={styles.titleLeft}>
                      <Mail size={14} />
                      {visitor ? '아듀 우체국 95 - 친구에게 편지 쓰기' : '아듀 우체국 95 - 내 편지함'}
                    </span>
                    <div className={styles.winControls}>
                      <button type="button" aria-label="최소화" onClick={powerOff}>
                        _
                      </button>
                      <button type="button" aria-label="최대화" onClick={onEnterMail}>
                        □
                      </button>
                      <button type="button" aria-label="닫기" onClick={powerOff}>
                        <X size={11} strokeWidth={3} />
                      </button>
                    </div>
                  </div>
                  <div className={styles.menuBar}>
                    <span>파일(F)</span>
                    <span>편집(E)</span>
                    <span>보기(V)</span>
                    <span>우체국(P)</span>
                  </div>
                  <div className={styles.winBody}>
                    <div className={styles.winHero}>
                      <div className={styles.postalEmblem}>
                        <Mail size={32} />
                        <Sparkles size={14} className={styles.emblemStar} />
                      </div>
                      <div>
                        <h3>{visitor ? '친구의 우체통에 연결했어요' : '2026 겨울 편지함에 접속했어요'}</h3>
                        <p>
                          {visitor
                            ? '타자기로 마음을 담아 보내면 친구의 암호화 우체통에 안전하게 배달돼요.'
                            : '친구들이 보낸 편지와 미래의 나에게 예약한 편지를 확인하거나 새 편지를 써 보세요.'}
                        </p>
                      </div>
                    </div>
                    <div className={styles.statusWell}>
                      <span>● 통신 상태: 안전 연결 완료 (End-to-End)</span>
                      <span>우편국: ADIEU-2026</span>
                    </div>
                    <div className={styles.winActions}>
                      <button type="button" className={styles.winBtnPrimary} onClick={onEnterMail} autoFocus>
                        {visitor ? '타자기로 편지 쓰기' : '편지함 열기'}
                      </button>
                      <button type="button" className={styles.winBtn} onClick={powerOff}>
                        미니룸으로 돌아가기
                      </button>
                    </div>
                  </div>
                </div>

                {/* Start Menu Popup */}
                {startMenu && (
                  <div className={styles.startMenu} onClick={(e) => e.stopPropagation()}>
                    <div className={styles.startBanner}>
                      <span>Adieu<b>95</b></span>
                    </div>
                    <div className={styles.startItems}>
                      <button type="button" onClick={onEnterMail}>
                        <Mail size={15} />
                        {visitor ? '편지 쓰기 열기' : '내 편지함 열기'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAppTheme(theme === 'light' ? 'dark' : 'light')
                          setStartMenu(false)
                        }}
                      >
                        <SunMoon size={15} />
                        {theme === 'light' ? '겨울 밤 테마로 전환' : '겨울 낮 테마로 전환'}
                      </button>
                      <hr />
                      <button type="button" onClick={powerOff}>
                        <Power size={15} />
                        시스템 종료 (미니룸)
                      </button>
                    </div>
                  </div>
                )}

                {/* Win95 Taskbar */}
                <div className={styles.taskbar} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className={styles.startBtn}
                    aria-pressed={startMenu}
                    onClick={() => setStartMenu((v) => !v)}
                  >
                    <span className={styles.startFlag} aria-hidden="true">
                      <i className={styles.fRed} />
                      <i className={styles.fGreen} />
                      <i className={styles.fBlue} />
                      <i className={styles.fYellow} />
                    </span>
                    시작
                  </button>
                  <div className={styles.taskTab}>
                    <Mail size={13} />
                    <span>{visitor ? '편지 쓰기' : '아듀 우체국 95'}</span>
                  </div>
                  <div className={styles.tray}>
                    <span>{clock}</span>
                  </div>
                </div>
              </div>
            )}

            <div className={styles.scanlines} aria-hidden="true" />
            <div className={styles.glassGlare} aria-hidden="true" />
          </div>
        </div>

        <div className={styles.bezelChin}>
          <span className={styles.chinLabel}>TRINITRON · ADIEU 2026</span>
          <div className={styles.chinRight}>
            <span className={styles.led} data-on={phase !== 'shutdown'} aria-hidden="true" />
            <button
              type="button"
              className={styles.powerBtn}
              onClick={powerOff}
              aria-label="컴퓨터 끄고 미니룸으로 돌아가기"
              title="전원 끄기"
            >
              <Power size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
