import { introduction } from '../lib/public-pages'

export default function PublicIntro({ opening = false }: { opening?: boolean }) {
  return (
    <section className="publicIntro" aria-label="아듀 2026 이용 안내">
      {opening && <h1>아듀 2026 · Adieu 2026</h1>}
      <p>{introduction}</p>
      <nav aria-label="시작하기 전에">
        <a href="/guides/review">연말 회고 질문 7가지</a>
        <a href="/guides/rolling-paper">롤링페이퍼 만들기</a>
        <a href="/guides/letters">미래의 나에게 편지 쓰기</a>
        <a href="/help">자주 묻는 질문</a>
      </nav>
    </section>
  )
}
