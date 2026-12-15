import type { ReactNode } from 'react'
export function Notice({ children }: { children?: ReactNode }) {
  return children ? (
    <div className="notice" role="alert">
      {children}
    </div>
  ) : null
}
