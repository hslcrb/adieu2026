'use client'
import { Keepsake3D } from './Keepsake3D'

export type KeepsakeKind = 'mail' | 'house' | 'book'

export function Keepsake({ kind, interactive = false }: { kind: KeepsakeKind; interactive?: boolean }) {
  if (interactive) return <Keepsake3D kind={kind} />
  return (
    <span
      aria-hidden="true"
      data-keepsake={kind}
      style={{
        display: 'block',
        width: '100%',
        aspectRatio: '1',
        backgroundImage: `url('/atelier/${kind}.webp')`,
        backgroundPosition: 'center',
        backgroundSize: 'contain',
        backgroundRepeat: 'no-repeat',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        pointerEvents: 'none',
      }}
    />
  )
}
