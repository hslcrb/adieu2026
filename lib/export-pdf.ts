import { recordGroups, stickerURL, type Archive } from './export'

const w = 595
const h = 842
const scale = 2

// A raster page keeps the same Korean line breaks even on devices without
// Korean fonts. Keep JPEG payloads as separate Blobs to avoid base64 copies.
export function packPages(images: Blob[]) {
  if (!images.length) throw new Error('PDF에 담을 쪽이 없어요')
  const parts: BlobPart[] = []
  const offsets = [0]
  const encoder = new TextEncoder()
  let offset = 0
  function append(chunk: string | Blob) {
    if (typeof chunk === 'string') {
      const bytes = encoder.encode(chunk)
      offset += bytes.byteLength
      parts.push(bytes)
    } else {
      offset += chunk.size
      parts.push(chunk)
    }
  }
  function object(id: number, contents: string, stream?: Blob) {
    offsets[id] = offset
    append(id + ' 0 obj\n' + contents)
    if (stream) {
      append('\nstream\n')
      append(stream)
      append('\nendstream')
    }
    append('\nendobj\n')
  }
  append('%PDF-1.4\n%âãÏÓ\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  const kids = images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ')
  object(2, `<< /Type /Pages /Count ${images.length} /Kids [${kids}] >>`)
  images.forEach((jpeg, index) => {
    const id = 3 + index * 3
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${id + 1} 0 R /Resources << /XObject << /Picture ${id + 2} 0 R >> >> >>`)
    const command = new Blob([`q ${w} 0 0 ${h} 0 0 cm /Picture Do Q`])
    object(id + 1, `<< /Length ${command.size} >>`, command)
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${w * scale} /Height ${h * scale} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>`, jpeg)
  })
  const xref = offset
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const number of offsets.slice(1)) append(String(number).padStart(10, '0') + ' 00000 n \n')
  append(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

const segments = new Intl.Segmenter('ko', { granularity: 'grapheme' })
export function wrapText(text: string, width: number, measure: (part: string) => number) {
  const lines: string[] = []
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = ''
    let length = 0
    for (const { segment } of segments.segment(paragraph)) {
      const advance = measure(segment)
      if (line && length + advance > width) {
        lines.push(line)
        line = ''
        length = 0
      }
      line += segment
      length += advance
    }
    lines.push(line)
  }
  return lines
}

async function image(url: string) {
  const picture = new Image()
  picture.src = url
  await picture.decode()
  return picture
}

export async function defaultCover(index: number) {
  try {
    const photo = await image('/year.webp')
    const output = document.createElement('canvas')
    output.width = Math.floor(photo.width / 4)
    output.height = Math.floor(photo.height / 4)
    output.getContext('2d')!.drawImage(photo, output.width * (index % 4), output.height * Math.floor(index / 4),
      output.width, output.height, 0, 0, output.width, output.height)
    return output.toDataURL('image/jpeg', .9)
  } catch {
    return ''
  }
}

export async function archivePDF(
  archive: Archive,
  cover: string,
  progress: (page: number) => void,
  signal: AbortSignal,
) {
  const { diary } = archive
  const canvas = document.createElement('canvas')
  canvas.width = w * scale
  canvas.height = h * scale
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('이 기기에서는 PDF를 만들 수 없어요')
  const pages: Blob[] = []
  const ink = '#152b42'
  const berry = '#145f90'
  const dim = '#516a7e'
  const left = 48
  const width = w - left * 2
  const bottom = h - 70
  let y = 0
  ctx.scale(scale, scale)

  function font(size: number, weight: number) {
    ctx!.font = `${weight} ${size}px "Adieu GOV", "Pretendard GOV", "Pretendard GOV Variable", "Pretendard Variable", "Malgun Gothic", sans-serif`
    ctx!.textBaseline = 'middle'
  }
  function text(line: string, x: number, y: number, size: number, weight: number,
                fill = ink, align: CanvasTextAlign = 'left', maxWidth = width) {
    font(size, weight)
    ctx!.fillStyle = fill
    ctx!.textAlign = align
    ctx!.fillText(line, x, y, maxWidth)
  }
  function fill(color: string) {
    ctx!.fillStyle = color
    ctx!.fillRect(0, 0, w, h)
  }
  function rule(y: number, color = '#d4e0e7') {
    ctx!.fillStyle = color
    ctx!.fillRect(left, y, width, .65)
  }
  function star(x: number, y: number, r: number) {
    ctx!.fillStyle = berry
    ctx!.beginPath()
    ctx!.moveTo(x, y - r)
    ctx!.quadraticCurveTo(x, y, x + r, y)
    ctx!.quadraticCurveTo(x, y, x, y + r)
    ctx!.quadraticCurveTo(x, y, x - r, y)
    ctx!.quadraticCurveTo(x, y, x, y - r)
    ctx!.fill()
  }
  async function flush() {
    signal.throwIfAborted()
    if (pages.length) {
      rule(h - 54)
      text('Adieu 2026', left, h - 34, 11, 730, berry)
      text(String(pages.length + 1).padStart(2, '0'), w - left, h - 34, 11, 640, dim, 'right')
    }
    progress(pages.length + 1)
    pages.push(await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(file => file?.type === 'image/jpeg' ? resolve(file) : reject(new Error('PDF 이미지 변환에 실패했어요')), 'image/jpeg', .9)
    }))
  }
  function sheet(section: string) {
    fill('#fffefa')
    star(left + 6, 43, 8)
    text(section, left + 22, 43, 12, 710, berry)
    text(diary.name || '나의 한 해', w - left, 43, 11, 540, dim, 'right', width / 2)
    rule(65)
    y = 96
  }
  function photo(pic: HTMLImageElement, x: number, y: number, boxW: number, boxH: number) {
    const ratio = Math.min(boxW / pic.naturalWidth, boxH / pic.naturalHeight)
    const drawW = pic.naturalWidth * ratio
    const drawH = pic.naturalHeight * ratio
    ctx!.drawImage(pic, x + (boxW - drawW) / 2, y + (boxH - drawH) / 2, drawW, drawH)
  }

  try {
    fill(diary.paper)
    for (let x = 10; x < w; x += 18) for (let y = 10; y < h; y += 18) {
      ctx.fillStyle = '#163b5722'
      ctx.fillRect(x, y, 1, 1)
    }
    star(w / 2, 73, 15)
    text('한 해를 접어 오래 간직하기', w / 2, 112, 14, 620, berry, 'center')
    text('Adieu 2026', w / 2, 187, 78, 850, ink, 'center')
    ctx.save()
    ctx.translate(w / 2, 433)
    ctx.rotate(-.08)
    ctx.shadowColor = '#0b2b4630'
    ctx.shadowBlur = 32
    ctx.shadowOffsetY = 14
    ctx.fillStyle = '#fff'
    ctx.fillRect(-176, -150, 352, 302)
    ctx.shadowBlur = ctx.shadowOffsetY = 0
    ctx.shadowColor = 'transparent'
    const front = diary.photos[0] || cover
    if (front) photo(await image(front), -164, -138, 328, 242)
    else text('2026', 0, -10, 72, 810, berry, 'center')
    text('my favorite moment', 0, 128, 12, 530, dim, 'center')
    ctx.restore()
    for (const mark of diary.marks) {
      const sticker = await image(stickerURL(mark.icon))
      ctx.save()
      ctx.translate(left + width * mark.x / 100, 260 + 3.4 * mark.y)
      ctx.rotate(mark.angle * Math.PI / 180)
      ctx.drawImage(sticker, -33, -33, 66, 66)
      ctx.restore()
    }
    text((diary.name || '나') + '의 한 해', w / 2, 673, 27, 740, ink, 'center')
    text(archive.createdAt, w / 2, 719, 13, 540, dim, 'center')
    text('개인 보관용', w / 2, h - 44, 11, 560, dim, 'center')
    await flush()

    const advances = new Map<string, number>()
    function lines(value: string, size: number, weight: number) {
      font(size, weight)
      return wrapText(value, width - 4, glyph => {
        const key = size + '/' + glyph
        if (!advances.has(key)) advances.set(key, ctx!.measureText(glyph).width)
        return advances.get(key)!
      })
    }
    for (const [index, group] of recordGroups(archive).entries()) {
      sheet(group.title)
      text(group.title, left, y + 8, 28, 790)
      y += 63
      if (!group.rows.length) text(group.empty, left, y, 13, 530, dim)
      for (const row of group.rows) {
        const head = lines(row.heading, 12, 720)
        const body = lines(row.body, 13, 470)
        const block = head.length * 20 + body.length * 22 + 42
        if (y + Math.min(block, head.length * 20 + 70) > bottom ||
            (y + block > bottom && block < bottom - 96)) {
          await flush()
          sheet(group.title)
        }
        for (const line of head) {
          if (y > bottom) { await flush(); sheet(group.title) }
          text(line, left, y, 12, 720, berry)
          y += 20
        }
        y += 6
        for (const line of body) {
          if (y > bottom) { await flush(); sheet(group.title) }
          text(line, left, y, 13, 470)
          y += 22
        }
        if (y + 6 < bottom) rule(y + 4, '#e6eff5')
        y += 28
      }
      await flush()
      if (index === 0) {
        for (const [i, url] of diary.photos.entries()) {
          sheet('다시 보고 싶은 장면')
          photo(await image(url), left, y, width, bottom - y - 34)
          text((i + 1) + ' / ' + diary.photos.length, w / 2, bottom - 4, 11, 580, dim, 'center')
          await flush()
        }
      }
    }
    signal.throwIfAborted()
    return packPages(pages)
  } finally {
    canvas.width = canvas.height = 1
  }
}
