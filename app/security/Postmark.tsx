import type { Motif } from './topics'

// The outlines stay dark on both paper colours, like a hand-inked stamp.
const paper = '#fff4d8',
  ink = '#392b23',
  pine = '#347566',
  cherry = '#be4633',
  brass = '#edb85a'
function Keyhole() {
  return <path fill={ink} d="M0 -5a4 4 0 0 1 1.5 7.7l1.1 5h-5.2l1.1-5A4 4 0 0 1 0-5Z" />
}
function Letter() {
  return (
    <g>
      <rect x="18" y="26" width="76" height="48" rx="3" fill={paper} />
      <path d="m19 72 37-29 37 29" fill="#f6dfb0" />
      <path d="m19 28 33 27q4 4 8 0l33-27" fill={paper} />
      <path d="M23 68h64M24 31h64" stroke={cherry} strokeDasharray="6 6" strokeWidth="3" />
      <circle cx="56" cy="53" r="9" fill={cherry} />
      <circle cx="56" cy="53" r="5" stroke="#f5b580" fill="none" strokeWidth="1.5" />
    </g>
  )
}

function Seal() {
  return (
    <g transform="rotate(-33 56 47)">
      <path fill="#b0712e" d="M43 54v-9h52v15h-8v-7h-6v8h-8v-7Z" />
      <path fill={brass} d="M42 51v-9h54v15h-8v-7h-6v8h-8v-7Z" />
      <circle cx="34" cy="49" r="19" fill="#b0712e" />
      <circle cx="35" cy="46" r="19" fill={brass} />
      <circle cx="35" cy="46" r="9" fill={paper} />
      <path d="M23 38q8-11 21-4M55 45h35" stroke="#fff1ac" fill="none" />
    </g>
  )
}

function Illustration({ kind }: { kind: Motif }) {
  switch (kind) {
    case 'journal':
      return (
        <g transform="rotate(-9 56 46)">
          <rect x="25" y="14" width="61" height="69" rx="6" fill="#783126" />
          <rect x="26" y="11" width="60" height="68" rx="5" fill={paper} />
          <rect x="25" y="10" width="61" height="63" rx="5" fill={cherry} />
          <path d="M35 11v61M40 11v61" stroke="#823228" strokeWidth="1.5" />
          <path d="m61 75-.5 13 4-3 4 3 .5-13" fill={pine} />
          <path d="M61 24q2 15 15 17-13 2-15 17-2-15-15-17 13-2 15-17Z" fill="#ffe1a0" />
          <path stroke={paper} d="M50 24v6m3-3h-6m25 24v6m3-3h-6" strokeWidth="1.7" />
        </g>
      )
    case 'safe':
      return (
        <g>
          <path fill="#246055" d="M20 75v8h13v-8m46 0v8h13v-8" />
          <rect x="14" y="15" width="84" height="62" rx="7" fill={pine} />
          <path stroke="#80b398" d="M20 20h70" fill="none" />
          <rect x="24" y="24" width="64" height="44" rx="3" fill="#a4c4a7" />
          <path d="M84 29h7v11h-7zm0 23h7v11h-7z" fill={brass} />
          <circle cx="57" cy="46" r="16" fill={brass} />
          <circle cx="57" cy="46" r="12" fill={paper} strokeWidth="1.25" strokeDasharray="2 3" />
          <g transform="translate(57 45)">
            <Keyhole />
          </g>
          <rect x="29" y="38" width="5" height="16" rx="2" fill={pine} />
        </g>
      )
    case 'key':
      return <Seal />
    case 'envelope':
      return (
        <g transform="rotate(-8 56 50)">
          <Letter />
        </g>
      )
    case 'link':
      return (
        <g transform="rotate(-9 56 46)">
          <rect x="9" y="26" width="94" height="45" rx="7" fill={paper} />
          <path d="M10 37h92" stroke={cherry} />
          <path stroke={pine} strokeWidth="3" d="M18 32h.1m6 0h.1m6 0h.1" />
          <path
            fill="none"
            strokeWidth="4"
            stroke={pine}
            d="M31 47h-4a8 8 0 0 0 0 16h4m9 0h4a8 8 0 0 0 0-16h-4m-11 8h14"
          />
          <path d="M60 52h35m-35 7h23" strokeDasharray="2 4" />
          <g transform="translate(55 -6) scale(.48)">
            <Seal />
          </g>
        </g>
      )
    case 'friends':
      return (
        <g>
          {[0, 1].map((i) => (
            <g key={i} transform={i ? 'translate(40,0)' : 'translate(0,6)'}>
              <path d="M12 74q0-25 23-25t23 25z" fill={i ? pine : cherry} />
              <circle cx="35" cy="37" r="17" fill="#f7c49c" />
              <path fill={i ? cherry : brass} d="M15 34q1-19 20-19t20 19zM14 32h42v6H14Z" />
              <circle cx="35" cy="14" r="5" fill={paper} />
              <path d="M30 43v1m10-1v1m-8 4q3 4 6 0" fill="none" />
              <path d="M26 58q9 6 18 0" stroke={paper} strokeWidth="5" />
            </g>
          ))}
          <g transform="translate(34 50) scale(.4)">
            <Letter />
          </g>
        </g>
      )
    case 'clock':
      return (
        <g>
          <circle cx="56" cy="49" r="33" fill={cherry} />
          <circle cx="56" cy="49" r="26" fill={paper} />
          <path strokeWidth="3" d="M56 31v18l13 7" fill="none" />
          <circle cx="56" cy="49" r="3" fill={brass} />
          <path d="M56 24v3m25 22h-3M56 74v-3M31 49h3M37 77l-4 7m42-7 4 7" />
          <path fill={brass} d="M16 30A16 16 0 0 1 42 12ZM70 12a16 16 0 0 1 26 18Z" />
        </g>
      )
    case 'open':
      return (
        <g transform="rotate(6 56 46)">
          <path d="M20 39 54 9q2-2 4 0l34 30v37H20Z" fill={brass} />
          <rect x="29" y="18" width="54" height="52" rx="3" fill={paper} />
          <path d="M38 28h21m-21 8h36m-36 8h29" stroke={pine} />
          <path d="m20 39 36 23 36-23v40H20Z" fill="#8ab8a2" />
          <path d="m20 79 36-25 36 25Z" fill={pine} />
        </g>
      )
    case 'folder':
      return (
        <g transform="rotate(-6 56 46)">
          <path d="M16 73V20h30l10 9h35v44Z" fill="#bb7434" />
          <rect x="25" y="25" width="56" height="41" rx="2" fill={paper} />
          <rect x="35" y="17" width="43" height="50" rx="2" fill={paper} transform="rotate(11 56 42)" />
          <path d="m44 24 20 4m-21 3 26 5" fill="none" stroke={pine} />
          <path d="M16 76l9-35h76l-9 35Z" fill={brass} />
          <path d="M59 46v17m-7-7 7 7 7-7M48 67h22" strokeWidth="3" fill="none" />
        </g>
      )
  }
}

export default function Postmark({ kind }: { kind: Motif }) {
  return (
    <svg
      viewBox="0 0 112 96"
      width="112"
      height="96"
      aria-hidden="true"
      stroke={ink}
      strokeWidth="2.3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <ellipse cx="56" cy="81" rx="35" ry="4.5" stroke="none" fill="currentColor" opacity=".14" />
      <Illustration kind={kind} />
    </svg>
  )
}
