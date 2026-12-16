export type KeepsakeKind = 'mail' | 'house' | 'book'
export function Keepsake({ kind }: { kind: KeepsakeKind }) {
  return (
    <img
      width="160"
      height="160"
      src={'/atelier/' + kind + '.webp'}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  )
}
