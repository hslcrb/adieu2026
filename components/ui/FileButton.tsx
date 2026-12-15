'use client'

import { useRef } from 'react'
import { Button, type ButtonProps } from './Button'

type Props = Omit<ButtonProps, 'type' | 'onClick'> & {
  accept: string
  onFile: (file: File) => void
}

/** Reset after selection so the same file can be chosen again, including after a parse error. */
export function FileButton({ accept, onFile, ...props }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        disabled={props.disabled || props.busy}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
      <Button {...props} onClick={() => input.current?.click()} />
    </>
  )
}
