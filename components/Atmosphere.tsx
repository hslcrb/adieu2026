'use client'
import { useEffect, useState } from 'react'
import { MoonStar, Sun } from 'lucide-react'
const themeKey = 'adieu-theme'
export type Theme = 'dark' | 'light'

function currentTheme(): Theme {
  if (typeof document === 'undefined') return 'dark'
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

function syncThemeColor(theme: Theme) {
  if (typeof document === 'undefined') return
  const color = theme === 'light' ? '#ece2ca' : '#112b42'
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  meta.content = color
}

export function useTheme(): Theme {
  const [theme, setTheme] = useState<Theme>('dark')
  useEffect(() => {
    const read = () => {
      const next = currentTheme()
      setTheme(next)
      syncThemeColor(next)
    }
    read()
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return theme
}

export function setAppTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  syncThemeColor(theme)
  try {
    localStorage.setItem(themeKey, theme)
  } catch {}
}

export function ThemeButton() {
  const theme = useTheme()
  const light = theme === 'light'
  const label = light ? '겨울 밤(다크 모드)으로 전환' : '겨울 낮(라이트 모드)으로 전환'
  return (
    <button
      type="button"
      className="themeSwitch"
      onClick={() => setAppTheme(light ? 'dark' : 'light')}
      aria-label={label}
      title={label}
      aria-pressed={light}
    >
      {light ? <MoonStar size={19} /> : <Sun size={19} />}
    </button>
  )
}
// The browser paints every selected glyph and its contrast background.
// These extra rounded edges are local backgrounds, never a screen overlay.
type SnowLine = { left: number; top: number; width: number; height: number }

function selectionBlock(node: Node) {
  let el = node.parentElement
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.matches('input, textarea, select, [contenteditable], svg, button, dialog')) return null
    const style = getComputedStyle(el)
    if (style.userSelect === 'none') return null
    if (style.display === 'inline' || style.display === 'contents') {
      el = el.parentElement
      continue
    }
    // A pre-existing decoration, rotated box or editing control keeps the
    // normal native highlight. Avoid changing its layout or pseudo-elements.
    if (getComputedStyle(el, '::before').content !== 'none') return null
    if (style.transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(style.transform)
      if (!matrix.is2D || matrix.b || matrix.c || matrix.a <= 0 || matrix.d <= 0) return null
    }
    if (style.position === 'static' && Array.from(el.children).some(child =>
      ['absolute', 'fixed'].includes(getComputedStyle(child).position))) return null
    return el
  }
  return null
}

function snowEdges(el: HTMLElement, rects: DOMRect[], last: boolean) {
  const box = el.getBoundingClientRect()
  if (!box.width || !box.height || !el.clientWidth || !el.clientHeight) return
  const sx = box.width / el.offsetWidth, sy = box.height / el.offsetHeight
  const x = box.left + el.clientLeft * sx, y = box.top + el.clientTop * sy
  const style = getComputedStyle(el)
  const leading = parseFloat(style.lineHeight) || 0
  const rows: SnowLine[] = []
  for (const rect of rects) {
    const left = (rect.left - x) / sx
    const height = Math.max(rect.height / sy, leading)
    const top = (rect.top - y + rect.height * .5) / sy - height * .5
    const width = rect.width / sx
    const prev = rows[rows.length - 1]
    if (prev && Math.abs(prev.top - top) < 2 && Math.abs(prev.left + prev.width - left) < 4) {
      prev.width = left + width - prev.left
    } else {
      rows.push({ left, top, width, height })
    }
  }
  // Native selection includes a small trailing space on a wrapped line.
  const endSpace = Math.min(18, Math.ceil(parseFloat(style.fontSize) * .34))
  const margin = Math.max(0, Math.min(12 + endSpace, Math.floor(box.left), Math.floor(innerWidth - box.right)))
  const width = el.clientWidth + margin * 2, height = el.clientHeight + 18
  let shapes = ''
  for (const row of rows) {
    const extra = last && row === rows[rows.length - 1] ? 0 : endSpace
    shapes += `<rect x="${row.left + margin - 4}" y="${row.top + 8}" width="${row.width + 8 + extra}" height="${row.height + 2}" rx="6" fill="#bde9ff" stroke="#89cdff" stroke-width=".7"/>`
  }
  if (last) {
    const end = rows[rows.length - 1]
    const fx = Math.min(width - 6, end.left + end.width + margin + 4)
    const fy = Math.max(6, Math.min(height - 6, end.top + 8 + (rows.length > 1 ? end.height : 0)))
    const flake = 'M0-5V5M-4.33-2.5L4.33 2.5M4.33-2.5L-4.33 2.5'
    shapes += `<g transform="translate(${fx} ${fy})" stroke-linecap="round"><path d="${flake}" stroke="#2984bf" stroke-width="3.1"/><path d="${flake}" stroke="white" stroke-width="1.45"/></g>`
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${shapes}</svg>`
  el.dataset.winterSelection = style.position === 'static' ? 'anchor' : 'local'
  el.style.setProperty('--winter-margin', margin + 'px')
  el.style.setProperty('--winter-edges', 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")')
}

export function WinterSelection() {
  useEffect(() => {
    const root = document.documentElement
    const media = matchMedia('(prefers-color-scheme: light)')
    const contrast = matchMedia('(forced-colors: active)')
    const sync = () => {
      try {
        root.dataset.theme = localStorage.getItem(themeKey) || (media.matches ? 'light' : 'dark')
      } catch {}
    }
    let frame = 0
    const blocks = new Map<HTMLElement, DOMRect[]>()
    function clear() {
      for (const el of blocks.keys()) {
        delete el.dataset.winterSelection
        el.style.removeProperty('--winter-edges')
        el.style.removeProperty('--winter-margin')
      }
      blocks.clear()
    }
    function paint() {
      frame = 0
      clear()
      const sel = getSelection()
      if (!sel?.rangeCount || sel.isCollapsed || contrast.matches) return
      const range = sel.getRangeAt(0)
      const scope = range.commonAncestorContainer
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
      let node: Node | null = scope.nodeType === Node.TEXT_NODE ? scope : walker.nextNode()
      let count = 0
      while (node && count < 160) {
        if (range.intersectsNode(node) && node.textContent?.trim()) {
          const text = document.createRange()
          text.selectNodeContents(node)
          if (node === range.startContainer) text.setStart(node, range.startOffset)
          if (node === range.endContainer) text.setEnd(node, range.endOffset)
          const rows = Array.from(text.getClientRects()).filter(r =>
            r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight)
          const el = rows.length && selectionBlock(node)
          if (el) {
            if (!blocks.has(el)) blocks.set(el, [])
            blocks.get(el)!.push(...rows)
            count += rows.length
          }
        }
        node = walker.nextNode()
      }
      let index = 0
      for (const [el, rows] of blocks) snowEdges(el, rows, ++index === blocks.size)
    }
    const redraw = () => {
      if (!frame && (blocks.size || document.getSelection()?.isCollapsed === false)) {
        frame = requestAnimationFrame(paint)
      }
    }
    media.addEventListener('change', sync)
    contrast.addEventListener('change', redraw)
    window.addEventListener('storage', sync)
    document.addEventListener('selectionchange', redraw)
    document.fonts.addEventListener('loadingdone', redraw)
    window.addEventListener('resize', redraw)
    window.addEventListener('scroll', redraw, true)
    sync()
    return () => {
      cancelAnimationFrame(frame)
      media.removeEventListener('change', sync)
      contrast.removeEventListener('change', redraw)
      window.removeEventListener('storage', sync)
      document.removeEventListener('selectionchange', redraw)
      document.fonts.removeEventListener('loadingdone', redraw)
      window.removeEventListener('resize', redraw)
      window.removeEventListener('scroll', redraw, true)
      clear()
    }
  }, [])
  return null
}
