import { useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check } from 'lucide-react'
import { stickers, themes } from '../../lib/diary'
import { stickerLabel } from '../../lib/stickers'
import Art from '../Art'
import { IconButton } from './Button'

const colors = ['버터', '복숭아', '아이보리', '민트', '하늘']

export function PaperSwatches({ value, onChange }: { value: number; onChange: (index: number) => void }) {
  const id = useId()
  const reduced = useReducedMotion()
  return (
    <div className="pills" role="group" aria-label="종이 색">
      {themes.map((color, index) => (
        <IconButton
          key={color}
          className="swatch"
          label={colors[index] || '종이 색 ' + (index + 1)}
          aria-pressed={value === index}
          style={{ background: color }}
          onClick={() => onChange(index)}
        >
          {value === index && (
            <motion.span
              style={{ display: 'grid' }}
              layoutId={reduced ? undefined : id}
              transition={{ type: 'spring', stiffness: 450, damping: 30 }}
            >
              <Check size={17} />
            </motion.span>
          )}
        </IconButton>
      ))}
    </div>
  )
}

type PaletteProps = {
  selected?: string
  disabled?: boolean
  size?: number
  className?: string
  onPick: (icon: string, index: number) => void
}

export function StickerPalette({
  selected,
  disabled,
  className = 'stickers',
  size = 34,
  onPick,
}: PaletteProps) {
  return (
    <div className={className} role="group" aria-label="스티커">
      {stickers.map((icon, index) => (
        <IconButton
          key={icon}
          label={stickerLabel(icon)}
          title={stickerLabel(icon)}
          aria-pressed={selected == null ? undefined : selected === icon}
          disabled={disabled}
          onClick={() => onPick(icon, index)}
        >
          <Art id={icon} size={size} decorative />
        </IconButton>
      ))}
    </div>
  )
}
