// Client-side image validation and sanitization pipeline.
// Never trust browser-reported file.type alone: verify binary magic bytes,
// block pixel bombs, re-encode via Canvas (stripping EXIF/GPS/ICC/polyglots),
// and re-verify the re-encoded Data URL's magic bytes before encrypting.

export type SupportedInputMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif'
export type SafeOutputMime = 'image/webp' | 'image/jpeg'

export const maxImagePixels = 25_000_000
export const maxImageSide = 10_000

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end))

export function sniffImageMime(bytes: Uint8Array): SupportedInputMime | null {
  if (bytes.length < 12) return null
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  // WebP: RIFF <4 bytes> WEBP
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') {
    return 'image/webp'
  }
  // AVIF (ISO BMFF): <4-byte size> "ftyp" <major-brand or compatible brand>
  if (ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12)
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
    if (brand === 'mif1' && bytes.length >= 20) {
      const scanEnd = Math.min(bytes.length, 64)
      for (let i = 16; i + 4 <= scanEnd; i += 4) {
        const compat = ascii(bytes, i, i + 4)
        if (compat === 'avif' || compat === 'avis') return 'image/avif'
      }
    }
  }
  return null
}

export function validateImageDimensions(width: number, height: number): void {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < 1 ||
    height < 1 ||
    width > maxImageSide ||
    height > maxImageSide ||
    width * height > maxImagePixels
  ) {
    throw new Error('지원하지 않는 크기의 이미지예요. 해상도를 줄인 사진으로 다시 시도해 주세요')
  }
}

export function validateSafeImageDataUrl(
  url: string,
  maxChars: number,
): { mime: SafeOutputMime; bytes: number } {
  if (typeof url !== 'string' || url.length > maxChars) {
    throw new Error('안전한 이미지 형식이 아니에요')
  }
  const match = /^data:(image\/(?:webp|jpeg));base64,([A-Za-z0-9+/]+=*)$/.exec(url)
  if (!match) {
    throw new Error('안전한 이미지 형식이 아니에요')
  }
  const mime = match[1] as SafeOutputMime
  const b64 = match[2]
  if (b64.length < 24 || b64.length % 4 === 1) {
    throw new Error('안전한 이미지 형식이 아니에요')
  }
  // Decode the first 24 Base64 chars (18 bytes) to verify output binary signature.
  const headBin = atob(b64.slice(0, 24))
  const head = new Uint8Array(headBin.length)
  for (let i = 0; i < headBin.length; i++) head[i] = headBin.charCodeAt(i)
  const sniffed = sniffImageMime(head)
  if (sniffed !== mime) {
    throw new Error('이미지 서명이 형식과 맞지 않아요')
  }
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0
  const bytes = Math.floor((b64.length * 3) / 4) - padding
  if (bytes < 16) throw new Error('안전한 이미지 형식이 아니에요')
  return { mime, bytes }
}

export type SanitizeOptions = {
  maxInputBytes: number
  maxOutputChars: number
  sides: readonly number[]
  square?: boolean
  webpQuality?: number
  jpegQuality?: number
  sizeErrorMessage?: string
}

export async function sanitizeImageFile(
  file: File,
  options: SanitizeOptions,
): Promise<{ dataUrl: string; mime: SafeOutputMime; bytes: number }> {
  const maxMb = Math.round(options.maxInputBytes / (1024 * 1024))
  if (!file || file.size < 12 || file.size > options.maxInputBytes) {
    throw new Error(`${maxMb}MB 이하의 JPG, PNG, WebP 또는 AVIF 사진을 골라 주세요`)
  }
  if (file.type && !/^image\/(jpeg|png|webp|avif)$/i.test(file.type)) {
    throw new Error(`${maxMb}MB 이하의 JPG, PNG, WebP 또는 AVIF 사진을 골라 주세요`)
  }
  // Verify actual binary magic bytes before passing untrusted data to the decoder.
  const header = new Uint8Array(await file.slice(0, 64).arrayBuffer())
  const detected = sniffImageMime(header)
  if (!detected) {
    throw new Error('실제 JPG, PNG, WebP 또는 AVIF 사진 파일만 올릴 수 있어요')
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('사진을 읽을 수 없어요. 다른 사진으로 다시 시도해 주세요')
  }
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('사진을 처리할 수 없어요')
  }
  try {
    validateImageDimensions(bitmap.width, bitmap.height)
    const webpQuality = options.webpQuality ?? 0.82
    const jpegQuality = options.jpegQuality ?? 0.78
    for (const side of options.sides) {
      if (options.square) {
        const crop = Math.min(bitmap.width, bitmap.height)
        const sx = Math.floor((bitmap.width - crop) / 2)
        const sy = Math.floor((bitmap.height - crop) / 2)
        const target = Math.min(side, crop)
        canvas.width = Math.max(1, target)
        canvas.height = Math.max(1, target)
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, sx, sy, crop, crop, 0, 0, canvas.width, canvas.height)
      } else {
        const ratio = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      }
      let url = canvas.toDataURL('image/webp', webpQuality)
      if (!url.startsWith('data:image/webp;')) url = canvas.toDataURL('image/jpeg', jpegQuality)
      if (url.length <= options.maxOutputChars) {
        const verified = validateSafeImageDataUrl(url, options.maxOutputChars)
        return { dataUrl: url, ...verified }
      }
    }
    throw new Error(options.sizeErrorMessage ?? '더 작은 사진으로 바꿔 주세요')
  } finally {
    bitmap.close()
  }
}
