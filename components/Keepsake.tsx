'use client'
import dynamic from 'next/dynamic'

const Keepsake3D = dynamic(() => import('./Keepsake3D').then(m => m.Keepsake3D), {
  ssr: false,
  loading: () => <span aria-hidden="true" style={{ display: 'block', aspectRatio: '1' }} />,
})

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
