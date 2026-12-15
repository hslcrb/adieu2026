'use client'
import { useEffect, useState } from 'react'
import { MoonStar, Sun } from 'lucide-react'
const themeKey = 'adieu-theme'
export function ThemeButton() {
  const [light, set] = useState(false)
  useEffect(() => {
    const read = () => set(document.documentElement.dataset.theme === 'light')
    read()
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  const label = light ? '다크 모드로 전환' : '라이트 모드로 전환'
  return (
    <button
      type="button"
      className="themeSwitch"
      onClick={() => {
        const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'
        document.documentElement.dataset.theme = theme
        try {
          localStorage.setItem(themeKey, theme)
        } catch {}
      }}
      aria-label={label}
      title={label}
    >
      {light ? <MoonStar size={19} /> : <Sun size={19} />}
    </button>
  )
}
export function WinterSelection() {
  useEffect(() => {
    const root = document.documentElement
    const media = matchMedia('(prefers-color-scheme: light)')
    const sync = () => {
      try {
        root.dataset.theme = localStorage.getItem(themeKey) || (media.matches ? 'light' : 'dark')
      } catch {}
    }
    const selection = document.createElement('div')
    selection.setAttribute('aria-hidden', 'true')
    selection.className = 'snowSelection'
    let frame = 0
    function paint() {
      frame = 0
      const sel = getSelection()
      selection.replaceChildren()
      if (
        !sel?.rangeCount ||
        sel.isCollapsed ||
        document.activeElement?.matches('input,textarea') ||
        matchMedia('(forced-colors: active)').matches
      )
        return
      const range = sel.getRangeAt(0)
      const scope = range.commonAncestorContainer
      const host =
        (scope instanceof Element ? scope : scope.parentElement)?.closest('dialog[open]') ||
        document.body
      if (selection.parentElement !== host) host.appendChild(selection)
      const lines: DOMRect[] = []
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)
      let node: Node | null = scope.nodeType === Node.TEXT_NODE ? scope : walker.nextNode()
      while (node && lines.length < 180) {
        if (range.intersectsNode(node) && node.textContent?.trim()) {
          const r = document.createRange()
          r.selectNodeContents(node)
          if (node === range.startContainer) r.setStart(node, range.startOffset)
          if (node === range.endContainer) r.setEnd(node, range.endOffset)
          for (const rect of r.getClientRects())
            if (rect.width > 1 && rect.bottom > 0 && rect.y < innerHeight) lines.push(rect)
        }
        node = walker.nextNode()
      }
      const rect = host === document.body ? null : host.getBoundingClientRect()
      for (const { x, y, width, height } of lines) {
        const block = document.createElement('i')
        Object.assign(block.style, {
          left: x - (rect?.x || 0) - 2 + 'px',
          top: y - (rect?.y || 0) - 1 + 'px',
          width: width + 4 + 'px',
          height: height + 2 + 'px',
        })
        selection.appendChild(block)
      }
    }
    const redraw = () => {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    media.addEventListener('change', sync)
    window.addEventListener('storage', sync)
    document.addEventListener('selectionchange', redraw)
    window.addEventListener('resize', redraw)
    window.addEventListener('scroll', redraw, true)
    sync()
    return () => {
      cancelAnimationFrame(frame)
      media.removeEventListener('change', sync)
      window.removeEventListener('storage', sync)
      document.removeEventListener('selectionchange', redraw)
      window.removeEventListener('resize', redraw)
      window.removeEventListener('scroll', redraw, true)
      selection.remove()
    }
  }, [])
  return null
}
