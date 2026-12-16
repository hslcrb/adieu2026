import type { Sticker } from './diary'

// Work in the proportions of the smallest folded preview. Positions are stored
// as percentages so changing screen size never rewrites the owner's layout.
export function stickerPosition(marks: ReadonlyArray<Pick<Sticker, 'x' | 'y'>>) {
  let best = { x: 10, y: 14 }
  let widest = -1
  function trySpot(x: number, y: number) {
    let gap = Infinity
    for (const mark of marks) {
      gap = Math.min(gap, Math.hypot((mark.x - x) * 2.5, (mark.y - y) * 1.8))
    }
    if (gap > widest) {
      best = { x, y }
      widest = gap
    }
    return gap >= 43
  }

  // Decorate the frame before covering the middle of the photograph.
  for (const columns of [[10, 90], [30, 70, 50]]) {
    for (const y of [14, 86, 38, 62]) {
      for (const x of columns) if (trySpot(x, y)) return best
    }
  }
  // Freehand arrangements need not line up with the slots above.
  for (let x = 10; x <= 90; x += 2) {
    for (let y = 14; y <= 86; y += 2) trySpot(x, y)
  }
  return best
}
