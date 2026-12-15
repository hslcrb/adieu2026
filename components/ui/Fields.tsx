import type { ReactNode } from 'react'

type CheckProps = {
  className?: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}

export function CheckField({ className, checked, disabled, onChange, children }: CheckProps) {
  return (
    <label className={className}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  )
}

export function CharacterCount({
  value,
  max,
  className,
  as: Tag = 'small',
}: {
  value: string
  max: number
  className?: string
  as?: 'small' | 'span'
}) {
  return (
    <Tag className={className}>
      {value.length.toLocaleString('ko-KR')} / {max.toLocaleString('ko-KR')}
    </Tag>
  )
}
