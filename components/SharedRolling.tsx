'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, MailOpen, Plus } from 'lucide-react'
import { sharedInvitation, sharedRolling } from '../lib/shared-rolling'
import styles from './SharedRolling.module.css'

export default function SharedRolling() {
  const [expanded, expand] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [summary, setSummary] = useState('')
  const invite = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    // The public sheet count needs neither a Google session nor any room key.
    void fetch('/api/mesh/rolling', {
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return
      const { publicSheets, latestCount, capacity } = await response.json()
      if (Number.isSafeInteger(publicSheets) && Number.isSafeInteger(latestCount) && capacity === 12)
        setSummary(` · ${publicSheets}번째 장 ${latestCount}/${capacity}`)
    }).catch(() => { /* Links still work without a public count. */ })
    return () => controller.abort()
  }, [])

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = invite.current
    if (!input) return
    const href = sharedInvitation(input.value)
    if (!href) {
      setInvalid(true)
      input.focus()
      return
    }
    window.open(href, '_blank', 'noopener,noreferrer')
    expand(false)
    setInvalid(false)
  }

  return (
    <section className={styles.root} aria-label="새해 롤링페이퍼">
      <div className={styles.bar}>
        <div className={styles.info}>
          <MailOpen aria-hidden="true" size={25} />
          <div>
            <a href={sharedRolling + '#boards'} target="_blank" rel="noopener noreferrer">
              내 새해 롤링페이퍼 <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <p>같은 Google 계정으로 내 종이를 다시 열 수 있어요.</p>
          </div>
        </div>
        <div className={styles.actions}>
          <a href={sharedRolling + '#create'} target="_blank" rel="noopener noreferrer">
            <Plus size={16} aria-hidden="true" /> 내 종이 만들기
          </a>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => { expand(!expanded); setInvalid(false) }}
          >
            {expanded ? '입력 닫기' : '초대 코드로 참여'}
          </button>
        </div>
      </div>
      <a className={styles.public} href={sharedRolling} target="_blank" rel="noopener noreferrer">
        누구나 읽는 공개 종이{summary} <ArrowUpRight size={14} aria-hidden="true" />
      </a>
      {expanded && (
        <form className={styles.entry} onSubmit={join}>
          <label htmlFor="friend-invitation">새해 롤링페이퍼 초대 코드 또는 링크</label>
          <div>
            <input
              id="friend-invitation"
              ref={invite}
              type="text"
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="characters"
              placeholder="16자리 코드나 링크"
              maxLength={140}
              required
              autoFocus
              aria-invalid={invalid}
              aria-describedby={invalid ? 'invite-warning' : undefined}
              onChange={() => setInvalid(false)}
            />
            <button type="submit">열기 <ArrowUpRight size={16} aria-hidden="true" /></button>
          </div>
          {invalid && (
            <p role="alert" id="invite-warning">
              새해 롤링페이퍼의 16자리 코드나 링크를 확인해 주세요. 아듀 초대 링크는 주소창에서 직접 열어 주세요.
            </p>
          )}
        </form>
      )}
    </section>
  )
}
