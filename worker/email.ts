const resendEndpoint = 'https://api.resend.com/emails'
const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim().toLowerCase()
  if (!value || value.length > 254 || !emailPattern.test(value)) return null
  return value
}

export function generateOtpCode(): string {
  // Rejection sampling eliminates modulo bias over 0..999999
  const maxUnbiased = Math.floor(0x100000000 / 1_000_000) * 1_000_000
  const buf = new Uint32Array(1)
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0] < maxUnbiased) {
      return String(buf[0] % 1_000_000).padStart(6, '0')
    }
  }
}

export async function sendLoginCode({
  apiKey,
  from,
  to,
  code,
}: {
  apiKey: string
  from?: string
  to: string
  code: string
}): Promise<{ ok: true } | { ok: false; error: 'network' | 'provider' | 'rate_limit' }> {
  const sender = from?.trim() || 'Adieu 2026 <noreply@adieu2026.rhee.life>'
  let response: Response
  try {
    response = await fetch(resendEndpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        from: sender,
        to: [to],
        subject: '[아듀 우체국] 로그인 인증 번호 ' + code,
        text: `아듀 2026 로그인 인증 번호: ${code}\n\n10분 안에 입력해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해 주세요.`,
        html: `<div style="font-family:sans-serif;max-width:440px;margin:0 auto;padding:28px;background:#fcf4e1;color:#382e28;border-radius:12px;border:1px solid #cbbda3">
  <p style="margin:0 0 8px;font-size:13px;color:#70604e">Adieu 2026 · 아듀 우체국</p>
  <h2 style="margin:0 0 18px;font-size:20px">로그인 인증 번호</h2>
  <div style="font-size:32px;font-weight:800;letter-spacing:0.22em;padding:16px 20px;background:#fff9ed;border:1px solid #cbbda3;border-radius:8px;text-align:center;color:#24584c">${code}</div>
  <p style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#70604e">10분 안에 화면에 입력해 주세요. 본인이 요청하지 않았다면 이 메일을 무시해도 안전합니다.</p>
</div>`,
      }),
    })
  } catch {
    return { ok: false, error: 'network' }
  }
  if (response.status >= 300 && response.status < 400) return { ok: false, error: 'network' }
  if (response.status === 429) return { ok: false, error: 'rate_limit' }
  if (!response.ok) return { ok: false, error: 'provider' }
  return { ok: true }
}
