import styles from './Letters.module.css'

// An original two-ink miniature. Keep the lettering and the cancel as
// separate impressions so a new date can land on the same perforated stamp.
export function SnowStamp() {
  return (
    <svg className={styles.stamp} viewBox="0 0 52 62" fill="none" aria-hidden="true">
      <path fill="#fff3d6" d="M0 0h52v62H0z" />
      <path fill="#17514b" d="M0 0h52v49H0z" />
      <circle cx="35" cy="13" r="7" fill="#ffd083" />
      <path d="M0 23 9 17l6 3 8-8 7 7 5-1 6 4 6-4 5 2v20H0Z" fill="#7ba195" />
      <path d="m0 23 9-6 6 3 8-8 7 7 5-1 6 4 6-4 5 2-5-1-6 5-6-4-5 1-6-5-.5 4-3-2-6 5-5-4Z" fill="#ffedc9" />
      <path d="M0 28q9-1 24 0t28-2v23H0Z" fill="#fff3d6" />
      {[3, 8, 12, 39, 44, 50].map((x, i) => (
        <g key={x} transform={'translate(' + x + ' ' + [11, 18, 22, 21, 14, 9][i] + ')'}>
          <path d="M0 0q-.8 4-3 7l1-1-2 5h2l-3 5H5l-3-5h2L2 6l1 1Z" fill="#12453d" />
          <path d="m0 1-2 5L0 4l2 2ZM-2 9l1-2-3 4 4-2 3 2-1-2" fill="#fff3d6" />
          <path d="M0 14v4" stroke="#12453d" strokeWidth="1.5" />
        </g>
      ))}
      <path d="M0 40Q24 29 52 38M0 44q27-11 52-3M0 49q24-11 52-4" stroke="#7ba195" />
      <path d="M9 43q12-3 29-1l-7 3-19-1Z" fill="#12453d" opacity=".55" />
      <path d="M16 22h18v19l2 2H14l2-2Zm-2-4h22v4H14Z" fill="#bf4026" />
      <path d="M18 24h14v3H18zM16 38h18v2H16z" fill="#492d26" />
      <path d="M16 19q9-11 18 0Z" fill="#bf4026" />
      <path d="M12 19q4-9 11-7 7-2 15 7l-4 1-2-2-7 2-5-1-2 3-3-3Z" fill="#fff3d6" />
      <path d="M18 28v8M17 21h16M17 41h14" stroke="#e48a57" strokeWidth="1.1" />
      <path d="M22 30h6v4h-6z" fill="#fff3d6" />
      <path d="m22 30 3 2.7 3-2.7" stroke="#bf4026" strokeWidth=".8" />
      <g fill="#fff3d6">
        {[4, 19, 37, 12, 24, 48, 33, 7, 44, 15, 10, 42].map((x, i) => (
          <circle key={x} cx={x} cy={[4, 9, 24, 6, 2, 7, 5, 13, 2, 13, 25, 12][i]} r={i % 3 ? '.7' : '1.1'} />
        ))}
      </g>
      <path d="M10 5l1 3 3 .5-3 1-1 3-1-3-3-1L9 8Z" fill="#ffd083" />
      <text x="2" y="58" fontSize="7" fontWeight="800" letterSpacing="1" fill="#17514b">
        우 편
      </text>
      <text x="50" y="59" textAnchor="end" fontSize="10" fontWeight="850" fill="#b02c18">
        2026
      </text>
    </svg>
  )
}

function dayOfPost(timestamp: number) {
  return new Date(timestamp + 9 * 3_600_000).toISOString().slice(2, 10).replaceAll('-', '·')
}

export function Postage({ time }: { time?: number }) {
  const mark = time && Number.isFinite(time) ? dayOfPost(time) : '2026'
  return (
    <div className={styles.postage} aria-hidden="true">
      <SnowStamp />
      <svg key={mark} className={styles.cancel} viewBox="0 0 124 60" fill="none" stroke="currentColor">
        <path d="M3 19 C21 7 39 33 57 19 M3 26 C21 14 39 40 57 26 M3 33 C21 21 39 47 57 33 M3 40 C21 28 39 54 57 40" />
        <circle cx="86" cy="30" r="26" strokeWidth="1.4" />
        <circle cx="86" cy="30" r="22" strokeDasharray="1 2" />
        <path d="M63 24H109 M63 36H109" />
        <g fill="currentColor" stroke="none" textAnchor="middle" fontWeight="750">
          <text x="86" y="20" fontSize="8" letterSpacing=".65">
            ADIEU
          </text>
          <text x="86" y="33" fontSize="8.8" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {mark}
          </text>
          <text x="86" y="46" fontSize="8" letterSpacing="1">
            서울
          </text>
        </g>
      </svg>
    </div>
  )
}
