'use client'

import { useState } from 'react'
import { changeLetterCopy, type CopyAccount, type CopyAction } from '../lib/letter-copy'
import type { InboxLetter } from '../lib/vault'
import { Button } from './ui/Button'

type Props = {
  item: InboxLetter
  account: CopyAccount | null
  className?: string
}

export function LetterCopy({ item, account, className }: Props) {
  const [busy, setBusy] = useState<CopyAction>()
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  if (!account?.vault || item.unreadable) return null

  const change = async (action: CopyAction) => {
    if (busy) return
    setBusy(action)
    setResult('')
    setError('')
    try {
      await changeLetterCopy(item, account, action)
      setResult(action === 'save' ? '통합 편지함에 저장했어요.' : '사본을 지웠어요. 원본은 여기에 남아 있어요.')
      document.dispatchEvent(new Event('mesh:refresh'))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(undefined)
    }
  }

  return (
    <details className={className}>
      <summary>다른 앱에서도 이 편지 읽기</summary>
      <p>
        보낸 이름과 본문을 내 통합 편지함에 복사해요. 같은 Google 계정으로 로그인한 다섯 앱에서
        기억의 열쇠 없이 읽을 수 있어요. 기프티콘과 첨부 파일은 여기 남아요.
      </p>
      <p>
        사본은 서버가 내용을 읽고 AES-GCM으로 암호화해 보관해요. 원본과 사본은 따로 지워야 해요.{' '}
        <a href="/privacy#mesh">연결된 앱과 보관 방법</a>
      </p>
      <div>
        <Button variant="pill" disabled={!!busy} busy={busy === 'save'} busyLabel="저장 중…" onClick={() => change('save')}>
          내 사본 저장·갱신
        </Button>
        <Button variant="textBtn" disabled={!!busy} busy={busy === 'remove'} busyLabel="삭제 중…" onClick={() => change('remove')}>
          사본만 삭제
        </Button>
        <Button variant="textBtn" disabled={!!busy} onClick={() => document.dispatchEvent(new Event('mesh:open'))}>
          통합 편지함 열기
        </Button>
      </div>
      {result && <p role="status">{result}</p>}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
