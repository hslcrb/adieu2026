import type { ComponentPropsWithoutRef } from 'react'

// Keep native link actions (copy, middle-click, new tab) while retaining the
// unlocked session for an ordinary navigation within the notebook.
export function AppLink({
  go,
  ...props
}: Omit<ComponentPropsWithoutRef<'a'>, 'onClick'> & {
  href: string
  go?: () => void
}) {
  return (
    <a
      {...props}
      onClick={(e) => {
        if (!go || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0)
          return
        e.preventDefault()
        go()
      }}
    />
  )
}
