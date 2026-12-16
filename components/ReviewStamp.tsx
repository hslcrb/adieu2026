import { useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

// Each engraving fits the same 92 × 70 cutout. The holes are transparent,
// so the edge picks up the grain and ink of the page beneath it.
function Pine({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        fill="currentColor"
        stroke="none"
        d="M0-41-5-28-2-29-8-19-4-21-10-10-5-13-12-3-1-5-1 0H1V-5L11-3 5-13 9-11 4-21 7-20 2-30 5-28Z"
      />
      <path stroke="var(--stock)" d="m-2-27 2-1m-4 10 5-3m-7 9 5-3m4-6 1 2m-2 5 4 3M-8-6l6-3" />
    </g>
  )
}

function Winter() {
  return (
    <>
      <path d="M0 49Q15 38 47 53T98 49M-1 59Q12 51 28 56M29 66Q54 47 93 44M62 59l11-3m-6 6 13-3" />
      <path fill="currentColor" d="M59 7q-4 10-14 12 10 2 14 12 2-10 13-12Q61 17 59 7Z" />
      <path d="M59 4V0m0 38v-4M39 19h3m33 0h5m-13-9 4-4M51 28l-5 5m21-5 4 4M50 10l-3-3" />
      <Pine x={7} y={52} scale={0.8} />
      <Pine x={22} y={50} scale={1.19} />
      <Pine x={38} y={53} scale={0.67} />
      <Pine x={82} y={45} scale={0.5} />
      <Pine x={89} y={45} scale={0.63} />
    </>
  )
}

function Train() {
  return (
    <>
      <circle cx={66} cy={13} r={7} fill="currentColor" />
      <path d="M-2 39 14 26l7 4L45 9l15 16 8-3 28 17M30 23l15-14 11 13-9-6-4 3-2-2ZM55 31l10-7m-3 8 7-5M2 8h16m4 0h8m-14 4h18" />
      <path fill="currentColor" stroke="none" d="M-1 39h96v6c-23 0-42 8-53 28H11C26 56 45 49 72 44H-1Z" />
      <path
        stroke="var(--stock)"
        d="M49 45 45 46m-9 4-2 1M15 70q18-18 56-25M36 71q12-16 37-23M16 64l29-1m-21-5h28m-19-4h25m-12-4h19m-9-3h15"
      />
      <path fill="var(--stock)" d="M16 42V26Q16 23 22 23H32Q38 23 38 26V42Z" />
      <path d="M17 26h20M17 35h20M26 27v7M19 28h15v5H19Z" />
      <path strokeWidth="3" d="M21 38h.1m11 0h.1" />
      <path d="M0 51h14M8 54H0M67 61h21m-16 4h18" />
      <Pine x={5} y={42} scale={0.8} />
      <Pine x={84} y={42} scale={0.69} />
    </>
  )
}

function Birds() {
  return (
    <>
      <path d="M-1 38Q42 49 96 37M-2 42Q50 52 96 41M8 15h12m5 0h4M3 19h14m51 37h16M58 60h14" />
      {[0, 1].map((i) => (
        <g key={i} transform={i ? 'translate(92 0) scale(-1 1)' : undefined}>
          <path fill="currentColor" d="M12 50 27 31Q32 18 39 24L44 27 40 28Q43 41 32 41L20 42Z" />
          <path stroke="var(--stock)" d="M36 26h.4m-8 6-4 5 8-3m-6 5 8-3" />
          <path d="M30 40v3m4-3v3" />
        </g>
      ))}
      <path d="M46 17v-7m-5 8-4-5m14 5 4-5" />
      <circle cx={75} cy={13} r={7} />
    </>
  )
}

function Flowers() {
  return (
    <>
      <path d="M43 72Q50 49 33 24M40 69Q55 40 65 31M48 71Q47 35 19 42M41 72Q57 56 77 53" />
      <path
        fill="currentColor"
        d="M46 60q-4-13-24-9 8 12 24 9Zm6-11q19 0 19-10-16 0-19 10Zm-6-8q-2-12 5-18 3 10-5 18Zm-4 30Q32 60 16 62q10 8 26 9Z"
      />
      {[
        [31, 20, 1],
        [65, 27, 0.8],
        [16, 39, 0.64],
        [78, 52, 0.55],
      ].map(([x, y, size]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          {Array.from({ length: 9 }, (_, i) => (
            <ellipse
              key={i}
              transform={`rotate(${i * 40})`}
              cx={0}
              cy={-8}
              rx={2.7}
              ry={6.5}
              fill="var(--stock)"
            />
          ))}
          <circle r={4.5} fill="currentColor" />
        </g>
      ))}
    </>
  )
}

function Sail() {
  return (
    <>
      <path d="M0 44h28m35 0h31M13 18h12M9 22h24m38 8h20M43 7v42M16 15q5-1 6 2 2-4 6-4m39-2q3-1 4 1 1-3 6-4" />
      <path fill="currentColor" d="M22 48h49l-7 7H27ZM47 10l21 34H47Zm-3 1L32 8l12-2Z" />
      <path d="M40 17V44H24Q37 32 40 17ZM9 52h9m55-2h16M5 56h14m49 2h10" />
      {[60, 65, 70].map((y, i) => (
        <path
          key={y}
          transform={`translate(${i * 4 - 8} ${y})`}
          d="M-8 0q6-5 12 0t12 0 12 0 12 0 12 0 12 0 12 0 12 0 12 0"
        />
      ))}
    </>
  )
}

function Music() {
  return (
    <>
      <path fill="currentColor" d="M33 39 16 28l7-5q19 11 23 15v11h-6V39Z" />
      <path fill="var(--stock)" d="m23 29 13-14Q47 5 67 10l-7 28q-23 0-33-6Z" />
      <ellipse fill="currentColor" cx={66} cy={24} rx={10} ry={17} transform="rotate(18 66 24)" />
      <path stroke="var(--stock)" d="M61 30q6-6 10-17m-12 15q3-8 9-16" />
      <path d="m32 26 24-11m-22 13 19-6m-17 7 17-2M19 49h46v13H19Zm-3-4h52v4H16Zm1 17h50v3H17Zm12-10h27v7H29ZM7 30v-9l8-2v9m64 20v-9l9-2v9" />
      <path strokeWidth="4" d="M5 30h1m6-2h1m63 20h1m8-2h1" />
    </>
  )
}

function Horizon() {
  return (
    <>
      <path d="M4 49H96M43 48Q18 54 52 57T49 71M37 69Q74 63 44 60T38 48M57 48Q81 38 96 43M38 48Q17 38 0 41M3 55h15M70 58h20m-12 4h16M14 62h9" />
      <path fill="currentColor" d="M29 45a17 17 0 1 1 34 0Z" />
      {Array.from({ length: 17 }, (_, i) => (
        <path key={i} d={i % 2 ? 'M46 24v-8' : 'M46 24V5'} transform={`rotate(${i * 10 - 80} 46 45)`} />
      ))}
      <Pine x={6} y={43} scale={0.83} />
      <Pine x={14} y={46} scale={0.54} />
      <Pine x={86} y={44} scale={0.66} />
    </>
  )
}

const plates = [Winter, Train, Birds, Flowers, Sail, Music, Horizon]
const inks = ['#23554c', '#30567a', '#8c3429', '#873a21', '#275665', '#8a4126', '#a13b27']

export function ReviewStamp({ step, className }: { step: number; className: string }) {
  const scene = useId()
  const mask = useId()
  const reduced = useReducedMotion()
  const Plate = plates[step]
  return (
    <motion.svg
      aria-hidden
      viewBox="0 0 118 98"
      className={className}
      style={{ color: inks[step] }}
      initial={reduced ? false : { opacity: 0, rotate: -6, scale: 1.2 }}
      animate={{ opacity: 1, rotate: step % 2 ? -6 : 6, scale: 1 }}
      transition={{ type: 'spring', stiffness: 390, damping: 23 }}
    >
      <defs>
        <mask id={mask}>
          <rect
            x={4}
            y={4}
            width={110}
            height={90}
            fill="white"
            stroke="black"
            strokeWidth={7}
            strokeDasharray="0 8"
            strokeLinecap="round"
          />
        </mask>
        <clipPath id={scene}>
          <rect width={92} height={70} />
        </clipPath>
      </defs>
      <g mask={`url(#${mask})`}>
        <rect width={118} height={98} fill="var(--stock)" />
        <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          <rect x={11} y={12} width={96} height={74} strokeWidth={1.5} />
          <rect x={13} y={14} width={92} height={70} />
          <g transform="translate(13 14)" clipPath={`url(#${scene})`} strokeWidth={1.3}>
            <Plate />
          </g>
        </g>
      </g>
    </motion.svg>
  )
}
