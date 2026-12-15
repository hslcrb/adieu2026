import type { ComponentPropsWithRef, ReactNode } from 'react'

export type ButtonVariant = 'solid' | 'pill' | 'textBtn'
export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant
  busy?: boolean
  busyLabel?: ReactNode
}

/** Native markup keeps existing focus, pointer and form behavior. Submits opt in. */
export function Button({
  variant,
  className,
  busy,
  busyLabel,
  disabled,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={[variant, className].filter(Boolean).join(' ') || undefined}
      disabled={busy || disabled}
      aria-busy={busy}
      {...props}
    >
      {busy && busyLabel != null ? busyLabel : children}
    </button>
  )
}

type IconProps = Omit<ButtonProps, 'aria-label' | 'children'> & { label: string; children: ReactNode }

export function IconButton({ label, children, ...props }: IconProps) {
  return (
    <Button {...props} aria-label={label}>
      {children}
    </Button>
  )
}
