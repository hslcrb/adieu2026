import { stickerSVG, stickerLabel } from '../lib/stickers'
export default function Art({
  id,
  size = 32,
  decorative = false,
}: {
  id: string
  size?: number
  decorative?: boolean
}) {
  return (
    <img
      className="art"
      draggable={false}
      alt={decorative ? '' : stickerLabel(id)}
      width={size}
      height={size}
      src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(stickerSVG(id))}
    />
  )
}
