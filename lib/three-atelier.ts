import * as THREE from 'three'
import { leanGraphics, pixelRatio } from './visible-frames'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const loader = new GLTFLoader()
const gltfCache = new Map<string, Promise<THREE.Group>>()

let webglChecked: boolean | null = null
export function canUseWebGL(): boolean {
  if (typeof window === 'undefined') return false
  if (webglChecked !== null) return webglChecked
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    webglChecked = !!gl
  } catch {
    webglChecked = false
  }
  return webglChecked
}

export function loadAtelierModel(name: string): Promise<THREE.Group> {
  const url = '/atelier/models/' + name + '.glb'
  let pending = gltfCache.get(url)
  if (!pending) {
    // Drop loader/parser state once decoded. A transient failure must be retryable.
    pending = loader.loadAsync(url).then(gltf => gltf.scene).catch(error => {
      if (gltfCache.get(url) === pending) gltfCache.delete(url)
      throw error
    })
  }
  gltfCache.delete(url)
  gltfCache.set(url, pending)
  if (gltfCache.size > 2) gltfCache.delete(gltfCache.keys().next().value!)
  return pending.then(scene => scene.clone(true))
}

let cachedGlow: THREE.CanvasTexture | null = null
export function softGlowTexture(): THREE.CanvasTexture {
  if (cachedGlow) return cachedGlow
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255, 240, 198, 1)')
  grad.addColorStop(0.28, 'rgba(255, 204, 120, 0.56)')
  grad.addColorStop(0.62, 'rgba(255, 160, 74, 0.14)')
  grad.addColorStop(1, 'rgba(255, 140, 60, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  cachedGlow = tex
  return tex
}

let cachedSmoke: THREE.CanvasTexture | null = null
export function softSmokeTexture(): THREE.CanvasTexture {
  if (cachedSmoke) return cachedSmoke
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 96
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(48, 48, 4, 48, 48, 46)
  grad.addColorStop(0, 'rgba(238, 244, 248, 0.72)')
  grad.addColorStop(0.55, 'rgba(220, 232, 242, 0.28)')
  grad.addColorStop(1, 'rgba(220, 232, 242, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 96, 96)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  cachedSmoke = tex
  return tex
}

let cachedGrain: THREE.CanvasTexture | null = null
export function ceramicGrainTexture(): THREE.CanvasTexture {
  if (cachedGrain) return cachedGrain
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(size, size)
  let seed = 2026
  const next = () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(118 + next() * 28)
    img.data[i] = v
    img.data[i + 1] = v
    img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 6)
  cachedGrain = tex
  return tex
}

export function createRenderer(canvas: HTMLCanvasElement, alpha = true): THREE.WebGLRenderer {
  const lean = leanGraphics()
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha,
    antialias: !lean,
    powerPreference: 'default',
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = !lean
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  return renderer
}

export function resizeRenderer(renderer: THREE.WebGLRenderer, w: number, h: number, maxRatio = 2) {
  const ratio = leanGraphics() ? pixelRatio(w, h, 1, 480_000) : pixelRatio(w, h, maxRatio, 2_400_000)
  if (renderer.domElement.width !== Math.floor(w * ratio) ||
      renderer.domElement.height !== Math.floor(h * ratio) || renderer.getPixelRatio() !== ratio) {
    renderer.setDrawingBufferSize(w, h, ratio)
  }
}

export function enhanceAtelierMaterials(root: THREE.Object3D, castShadow = true, receiveShadow = true) {
  const emissiveMaterials: THREE.MeshStandardMaterial[] = []
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    obj.castShadow = castShadow
    obj.receiveShadow = receiveShadow
    const mats = Array.isArray(obj.material) ? obj.material.slice() : [obj.material]
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i]
      if (m instanceof THREE.MeshStandardMaterial) {
        // Clone so per-scene theme lighting tweaks don't mutate cached GLTF materials
        const copy = m.clone()
        copy.envMapIntensity = 0.65
        if (copy.emissive && copy.emissive.getHex() !== 0) {
          copy.userData.baseEmissiveIntensity = copy.emissiveIntensity || 1.6
          emissiveMaterials.push(copy)
        }
        mats[i] = copy
      }
    }
    obj.material = Array.isArray(obj.material) ? mats : mats[0]
  })
  return emissiveMaterials
}

export function disposeScene(scene: THREE.Scene) {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Light) obj.dispose()
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) m?.dispose()
    } else if (obj instanceof THREE.Sprite) {
      obj.material?.dispose()
    }
  })
}
