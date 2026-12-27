// The lettering and the date mark share one scalable printing area.
export function Lettering() {
  return (
    <svg viewBox="0 0 490 186" fill="none" aria-hidden="true">
      <g transform="rotate(-6 204 104)" fill="currentColor">
        <path d="M10 125C2 152 38 159 74 111C98 80 129 19 149 17C162 16 141 65 128 100C114 139 111 168 139 167C157 166 181 151 201 137C168 168 139 182 119 171C97 159 108 122 120 91L145 23C124 42 104 87 79 115C47 155 8 167 6 139Q5 128 10 125Z"/>
        <path d="M36 128Q31 108 95 102C139 97 168 105 188 94C160 111 85 100 43 124Z"/>
        <path d="M193 106C192 73 133 116 143 142C151 162 183 113 195 95L192 93Q161 143 154 139C145 134 175 89 193 106Z" />
        <path d="M187 129C177 160 215 116 227 101L230 103Q196 146 182 145C160 146 190 66 209 36C222 14 238 13 231 30Q220 61 190 103L192 92Q220 48 229 25C225 27 195 97 187 129Z"/>
        <path d="M228 95Q242 90 235 104C224 127 203 162 260 108L263 110C228 155 188 161 228 95Z"/>
        <ellipse cx="244" cy="75" rx="5" ry="8" transform="rotate(32 244 75)"/>
        <path d="M251 122C292 112 294 83 273 91C250 100 225 154 264 146Q287 142 315 102L312 101C284 137 246 161 255 121C262 97 283 84 276 101Q270 113 251 119Z" fillRule="evenodd"/>
        <path d="M314 92Q325 87 322 97C316 111 286 161 322 128Q344 105 351 92Q364 87 359 98C331 153 357 139 383 119Q401 105 411 108C387 115 338 174 338 129L341 115C307 160 272 164 314 92Z"/>
      </g>
      <g transform="translate(431 56) rotate(13)" stroke="var(--postmark)" strokeWidth="2">
        <circle r="49" />
        <circle r="43" strokeWidth="1" strokeDasharray="2 2" />
        <path d="M-46-15H46M-46 15H46M-11-34H11V-20H-11ZM-11-34L0-26L11-34"/>
        <g fill="var(--postmark)" stroke="none" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="bold">
          <text y="9" fontSize="27" letterSpacing="2">2026</text>
          <text y="32" fontSize="15">12 · 31</text>
        </g>
      </g>
    </svg>
  )
}
