'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, ShieldX, RotateCcw } from 'lucide-react'
import type { Specimen } from './specimen'
import { type Trial, verify } from './verify'
import s from './math.module.css'

const trials = [
  ['original', '원본 열기', '열렸어요. 두 인증 태그가 모두 맞아 “눈”을 읽을 수 있어요.'],
  ['bit', '1비트 바꾸기', '열리지 않아요. 본문 키는 풀렸지만 암호문이 달라져 본문 태그 검증에 실패해요.'],
  ['version', '버전 바꾸기', '열리지 않아요. 버전을 1에서 2로 바꾸면 본문 키를 풀 때부터 다른 키와 인증 데이터를 써요.'],
] as const

export default function InkTest({ sample }: { sample: Specimen }) {
  const [selected, select] = useState<Trial>()
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [success, setSuccess] = useState(false)

  async function run([trial, , explanation]: (typeof trials)[number]) {
    select(trial)
    setBusy(true)
    setSuccess(false)
    setStatus('예제 봉투를 확인하고 있어요')
    try {
      const result = await verify(sample, trial)
      setSuccess(result === 'opened')
      setStatus(result === 'unexpected' ? '예상과 결과가 달라요. 예제와 브라우저를 확인해 주세요.' : explanation)
    } catch {
      setStatus('이 브라우저에서 원본을 확인하지 못했어요. 아래 계산 예시로 과정을 볼 수 있어요.')
    } finally {
      setBusy(false)
    }
  }

  const byte = atob(sample.original.replaceAll('-', '+').replaceAll('_', '/')).charCodeAt(106)
  const bits = byte.toString(2).padStart(8, '0')
  const Icon = success ? Check : ShieldX
  return (
    <div className={s.test}>
      <div className={s.readout}>
        <span>암호문 첫 바이트</span>
        <code>{bits.slice(0, 7)}<b>{(byte & 1) ^ Number(selected === 'bit')}</b></code>
        <span>버전 <b>{selected === 'version' ? 2 : 1}</b></span>
      </div>
      <div className={s.buttons} role="group" aria-label="예제 기록 검증">
        {trials.map((option) => (
          <motion.button key={option[0]} type="button" aria-pressed={selected === option[0]}
            whileTap={{ scale: 0.97 }} disabled={busy} onClick={() => run(option)}>
            {option[0] === 'original' && selected && <RotateCcw size={14} aria-hidden="true" />}
            {option[1]}
          </motion.button>
        ))}
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className={s.result}>
        {selected && !busy && <Icon size={20} aria-hidden="true" />}
        {status || '원본을 열거나 한 가지를 바꿔 보세요. 매번 같은 원본에서 시작해요.'}
      </p>
    </div>
  )
}
