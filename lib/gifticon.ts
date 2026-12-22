import { sanitizeImageFile } from './image-security'
import type { GifticonAttachment } from './vault'

// Sanitize a Kakao Gifticon screenshot client-side while preserving crisp
// barcode readability (~85-165KB WebP/JPEG, zero EXIF metadata).
export async function sanitizeGifticon(
  file: File,
  meta: { title?: string; brand?: string } = {},
): Promise<GifticonAttachment> {
  const { dataUrl } = await sanitizeImageFile(file, {
    maxInputBytes: 18 * 1024 ** 2,
    maxOutputChars: 175_000,
    sides: [960, 820, 680, 540],
    square: false,
    webpQuality: 0.86,
    jpegQuality: 0.84,
  })
  return {
    image: dataUrl,
    ...(meta.title?.trim() ? { title: meta.title.trim().slice(0, 60) } : {}),
    ...(meta.brand?.trim() ? { brand: meta.brand.trim().slice(0, 40) } : {}),
  }
}
