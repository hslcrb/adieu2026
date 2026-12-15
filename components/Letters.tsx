import { useEffect, useState } from 'react'
import { ArrowRight, Mail, MailOpen, RefreshCw, Trash2, Send } from 'lucide-react'
import { listLetters, deleteLetter, type InboxLetter, readShare, sendLetter } from '../lib/vault'
import { checkedPage, type PageData } from '../lib/diary'
import { PageCard } from './Diary'
import { Logo } from './Hero'

function Compose({ recipient, name, onDone }: { recipient: string; name: string; onDone?: () => void }) {
  const [from, setFrom] = useState('')
  const [body, setBody] = useState('')
  const [done, finish] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, note] = useState('')
  if (done)
    return (
      <div className="letter done">
        <MailOpen />
        <h2>편지가 도착했어요</h2>
        <p>{name}의 편지함에 마음을 전했어요</p>
        {onDone && (
          <button className="pill" onClick={onDone}>
            내 편지함으로
          </button>
        )}
      </div>
    )
  return (
    <form
      className="letter"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!body.trim() || busy) return
        setBusy(true)
        note('')
        try {
          await sendLetter(recipient, { from: from.trim() || '익명의 친구', body: body.trim() })
          finish(true)
        } catch (e) {
          note((e as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      <Mail />
      <h2>{name}에게 편지 쓰기</h2>
      <textarea
        rows={6}
        aria-label="편지 내용"
        required
        value={body}
        maxLength={3000}
        onChange={(e) => setBody(e.target.value)}
        placeholder="올해 너와 함께한 순간 중에 말이야,"
      />
      <input
        aria-label="보내는 이름"
        placeholder="보내는 이름 · 비워 두면 익명"
        maxLength={30}
        value={from}
        onChange={(e) => setFrom(e.target.value)}
      />
      <small>받는 사람의 키로 암호화해요. 보낸 뒤에는 취소할 수 없어요</small>
      <button type="submit" disabled={busy || !body.trim()} className="solid">
        <Send />
        {busy ? '보내는 중' : '편지 보내기'}
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

async function loadPage(url: URL) {
  const match = url.pathname.match(/^\/(home|result)\/([\w-]{43})\/?$/)
  if (!match || url.origin !== location.origin || !url.hash)
    throw new Error('주소 끝의 #과 열쇠까지 포함한 전체 링크를 확인해 주세요')
  const { data, publicKey } = await readShare<PageData>(match[2], url.hash.slice(1))
  return { page: checkedPage(data), publicKey }
}

export function Visitor() {
  const [data, set] = useState<Awaited<ReturnType<typeof loadPage>>>()
  const [error, note] = useState('')
  useEffect(() => {
    let active = true
    loadPage(new URL(location.href))
      .then((value) => {
        if (active) set(value)
      })
      .catch((e) => {
        if (active) note(e.message)
      })
    return () => {
      active = false
    }
  }, [])
  return (
    <main className="visitor">
      <Logo />
      {data ? (
        <>
          <PageCard page={data.page} />
          <Compose recipient={data.publicKey} name={data.page.name || '친구'} />
        </>
      ) : (
        <p role="status">{error || '추억을 열고 있어요'}</p>
      )}
      <a className="backLink" href="/">
        내 2026도 기록하기 <ArrowRight size={18} />
      </a>
    </main>
  )
}

export function Inbox({ onHome, flush }: { onHome: () => void; flush: () => Promise<void> }) {
  const [items, set] = useState<InboxLetter[]>([])
  const [busy, lock] = useState(true)
  const [message, note] = useState('')
  const [compose, write] = useState(false)
  const [address, fill] = useState('')
  const [to, choose] = useState<Awaited<ReturnType<typeof loadPage>>>()
  async function refresh() {
    lock(true)
    note('')
    try {
      set(await listLetters())
    } catch (e) {
      note((e as Error).message)
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  function back() {
    write(false)
    choose(undefined)
    note('')
  }
  return (
    <section className="inbox">
      <div className="spread">
        <h2>{compose ? '편지 쓰기' : '도착한 마음'}</h2>
        {compose ? (
          <button className="pill" onClick={back}>
            편지함으로
          </button>
        ) : (
          <button
            className="pill"
            onClick={() => {
              write(true)
              note('')
            }}
          >
            <Send />
            편지 쓰기
          </button>
        )}
      </div>
      {compose ? (
        to ? (
          <Compose name={to.page.name || '친구'} recipient={to.publicKey} onDone={back} />
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              lock(true)
              note('')
              try {
                choose(await loadPage(new URL(address.trim())))
              } catch (e) {
                note(e instanceof TypeError ? '친구의 전체 링크를 확인해 주세요' : (e as Error).message)
              } finally {
                lock(false)
              }
            }}
            className="stack"
          >
            <label>
              친구의 미니홈피 또는 회고 링크
              <input
                placeholder="https://adieu2026.rhee.life/home/…"
                type="url"
                required
                autoComplete="off"
                value={address}
                onChange={(e) => fill(e.target.value)}
              />
            </label>
            <button className="solid" disabled={busy}>
              받는 사람 확인
            </button>
          </form>
        )
      ) : (
        <>
          <div className="spread">
            <small>받은 편지 {items.length}통</small>
            <button className="textBtn" onClick={refresh} disabled={busy}>
              <RefreshCw size={15} />
              새로고침
            </button>
          </div>
          {items.length === 0 && !busy && !message && (
            <div className="empty">
              <Mail size={40} />
              <h3>첫 편지를 기다리고 있어요</h3>
              <p>
                미니홈피 링크를 나누면 친구들이
                <br />
                여기에 편지를 남길 수 있어요
              </p>
              <button className="solid" onClick={onHome}>
                미니홈피 꾸미기
              </button>
            </div>
          )}
          {items.map((l) => (
            <details key={l.id}>
              <summary>
                <Mail size={18} />
                {l.from}
                <small>
                  {new Date(l.createdAt).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}
                </small>
              </summary>
              <p>{l.body}</p>
              <button
                className="textBtn danger"
                onClick={async () => {
                  if (!confirm('이 편지를 영구히 지울까요?')) return
                  try {
                    await flush()
                    await deleteLetter(l.id)
                    await refresh()
                  } catch (e) {
                    note((e as Error).message)
                  }
                }}
              >
                <Trash2 size={15} />
                편지 삭제
              </button>
            </details>
          ))}
          <small>보내는 이름은 친구가 직접 적은 별명이에요</small>
        </>
      )}
      {message && <span role="alert">{message}</span>}
    </section>
  )
}
