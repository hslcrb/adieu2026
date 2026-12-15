import type { ReactNode } from 'react'
import { Button, type ButtonVariant } from './Button'

type Option<T> = {
  value: T
  label?: string
  content: ReactNode
}
type Props<T extends string | number> = {
  label: string
  value: T
  options: readonly Option<T>[]
  onChange: (value: T) => void
  className?: string
  variant?: ButtonVariant
  disabled?: boolean
}

/** A group of ordinary toggle buttons. Each remains a native keyboard target. */
export function ChoiceGroup<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
  variant,
  disabled,
}: Props<T>) {
  return (
    <div className={className} role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.value}
          variant={variant}
          aria-label={option.label}
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.content}
        </Button>
      ))}
    </div>
  )
}
