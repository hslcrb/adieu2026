import {
  archiveHTML, archiveMarkdown, archiveZIP, type Archive, type Format,
} from './export'

const registered = new Set<number>()
async function prepareFont(weight: 400 | 700, embed: boolean, signal: AbortSignal) {
  try {
    if (registered.has(weight) && !embed) return ''
    const response = await fetch('/fonts/gowun-' + weight + '.woff2', { credentials: 'omit', signal })
    if (!response.ok) return ''
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'wOF2') return ''
    if (!registered.has(weight)) {
      const face = new FontFace('Adieu Gowun', bytes, { weight: String(weight) })
      document.fonts.add(await face.load())
      registered.add(weight)
    }
    if (!embed) return ''
    let binary = ''
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
    return btoa(binary)
  } catch {
    // A missing webfont should not prevent an offline export.
    signal.throwIfAborted()
    return ''
  }
}

async function prepareFonts(embed: boolean, signal: AbortSignal) {
  const [regular, bold, license] = await Promise.all([
    prepareFont(400, embed, signal),
    prepareFont(700, embed, signal),
    embed ? fetch('/licenses/gowun-batang.txt', { credentials: 'omit', signal })
      .then(response => response.ok ? response.text() : '').catch(() => '') : '',
  ])
  signal.throwIfAborted()
  return { regular, bold, license }
}

export async function buildFile(
  data: Archive, format: Format, signal: AbortSignal, progress: (text: string) => void,
) {
  if (format === 'json') return new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  if (format === 'md') return new Blob([archiveMarkdown(data)], { type: 'text/markdown;charset=utf-8' })
  const { archivePDF, defaultCover } = await import('./export-pdf')
  const [font, cover] = await Promise.all([
    prepareFonts(format !== 'pdf', signal),
    data.diary.photos.length ? '' : defaultCover(data.diary.cover),
  ])
  signal.throwIfAborted()
  if (format === 'html') return new Blob([archiveHTML(data, font, cover)], { type: 'text/html;charset=utf-8' })
  const pdf = await archivePDF(data, cover, page => progress(`PDF ${page}쪽 만드는 중`), signal)
  if (format === 'pdf') return pdf
  progress('파일 묶는 중')
  await new Promise(resolve => setTimeout(resolve, 30))
  signal.throwIfAborted()
  return archiveZIP(data, pdf, archiveHTML(data, font, cover))
}
