import PublicSchema from '../../components/PublicSchema'
import { publicMetadata } from '../../lib/public-pages'
import { ArrowUpRight, ChevronDown, KeyRound, Link2, Mail, FolderDown } from 'lucide-react'
import SecurityShell from './SecurityShell'
import Postmark from './Postmark'
import { topics } from './topics'
import s from './security.module.css'

export const metadata = publicMetadata('/security')

const icons = { vault: KeyRound, share: Link2, letter: Mail, export: FolderDown }
const answers = [
  [
    '운영자도 내 글을 읽을 수 있나요?',
    <>
      기억의 열쇠를 쓰면 서버에 보관된 자료와 운영자가 가진 비밀값만으로 보관함 원본을 풀 수 없어요.
      이전 보관함과 <a href="/privacy#mesh">통합 편지함</a>에 저장한 내용은 서버에서 열 수 있어요.
      기기가 감염되거나 사이트 코드가 변조되면 열어 본 글이 노출될 수 있어요.
    </>,
  ],
  [
    '글을 잠가도 무엇이 남나요?',
    <>
      아듀는 Google 계정별 번호를 변환해 같은 사람을 알아봐요. 이메일 주소는 요청하지 않아요.
      서버는 기록의 크기와 버전, 받는 편지함과 접수·도착 시각을 알아요. 접속을 처리하는
      Cloudflare에는 IP 주소와 접속 경로도 보여요.
    </>,
  ],
  [
    '공용 컴퓨터에서는 어떻게 해야 하나요?',
    <>
      저장을 확인한 뒤 아듀에서 로그아웃하세요. 같은 로그인으로 연결한 앱의 접근도 함께 끝나요.
      기억의 열쇠를 쓰는 보관함은 15분 동안 활동이 없으면 잠금을 시도하지만 통합 편지함이 계속 열릴 수
      있어요. 사용한 브라우저를 닫고 복사한 링크나 내려받은 파일이 남아 있지 않은지도 확인하세요.
    </>,
  ],
  [
    '휴대전화를 잃어버리면 어떻게 하죠?',
    <>
      같은 Google 계정으로 로그인한 뒤 다른 기기에 동기화한 패스키나 미리 준비한 예비 열쇠를 쓰세요. 쓸 수
      있는 열쇠와 열린 기기가 모두 없으면 운영자도 새 보관함을 복구할 수 없어요.{' '}
      <a href="/help">열쇠를 준비하는 방법</a>
    </>,
  ],
  [
    '친구에게 보낸 편지는 어디에 남나요?',
    <>
      내가 탈퇴해도 친구의 편지함에 남아요. 예약 시각까지 서버가 본문을 보류해요. 시각 자체가 암호를 푸는
      열쇠는 아니에요. 보낸 사람의 이름은 직접 적는 별명이니 중요한 부탁은 따로 확인해 주세요.
    </>,
  ],
  [
    '탈퇴하면 모두 지워지나요?',
    <>
      내 보관함, 받은 편지와 통합 편지함에 저장한 사본, 연결된 공유 페이지를 지워요. 다른 사람에게 보낸 편지와
      이미 내려받은 자료는 남아요.
      삭제 처리가 늦어지거나 Cloudflare의 복구용 사본에 삭제 전 자료가 최대 30일간 남을 수 있어요.{' '}
      <a href="/privacy#deletion">삭제 범위 자세히 보기</a>
    </>,
  ],
] as const

function RouteLine() {
  return (
    <svg
      viewBox="0 0 100 26"
      aria-hidden="true"
      fill="none"
      className={s.arrow}
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2.4"
    >
      <path d="M3 18Q47 -2 95 15" strokeDasharray="3 6" />
      <path d="m87 7 9 8-11 4" strokeLinejoin="round" />
    </svg>
  )
}

export default function SecurityPage() {
  return (
    <SecurityShell>
      <PublicSchema path="/security" />
      <div className={s.wrap}>
        <h1>내 기록은 누가 볼 수 있나요?</h1>
        <div className={s.book}>
          <nav className={s.tabs} aria-label="보호 방식을 살펴볼 항목">
            {topics.map(({ id, label }) => {
              const Icon = icons[id]
              return (
                <a key={id} href={'#' + id}>
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </a>
              )
            })}
          </nav>
          {topics.map(({ id, title, steps, text, caveat, detail, action, ...extra }) => (
            <section key={id} id={id} className={s.sheet} aria-labelledby={id + '-title'} tabIndex={-1}>
              <h2 id={id + '-title'}>{title}</h2>
              <ol aria-label="기록이 이동하는 순서" className={s.path}>
                {steps.map(([kind, caption, sub], index) => (
                  <li key={kind}>
                    {index > 0 && <RouteLine />}
                    <Postmark kind={kind} />
                    <strong>{caption}</strong>
                    <span>{sub}</span>
                  </li>
                ))}
              </ol>
              <p className={s.explain}>{text}</p>
              <div className={s.limit}>
                <div>
                  <h3>{caveat}</h3>
                  <p>{detail}</p>
                </div>
                <div className={s.actions}>
                  <a href={action[1]}>
                    {action[0]} <ArrowUpRight size={16} aria-hidden="true" />
                  </a>
                  {'secondary' in extra && (
                    <a href={extra.secondary[1]}>
                      {extra.secondary[0]} <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </section>
          ))}
        </div>
        <a className={s.math} href="/security/math">
          <Postmark kind="key" />
          <span>
            <strong>기록을 잠그는 수학</strong>
            암호문에서 한 비트만 바꾸면 어떻게 될까요? 예제로 직접 확인하고 수식을 따라가 보세요.
          </span>
          <ArrowUpRight size={21} aria-hidden="true" />
        </a>
        <section className={s.faq} aria-label="자주 묻는 질문">
          {answers.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <ChevronDown size={19} aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>
        <aside className={s.contact}>
          <h2>개인정보 문의</h2>
          <p>
            이호세 · <a href="mailto:rheehose@rheehose.com">rheehose@rheehose.com</a>
          </p>
          <p>문의할 때는 복구 키, 인증 코드, 공유 링크 전체를 보내지 마세요.</p>
          <a href="https://github.com/hslcrb/adieu2026/blob/main/docs/security.md" rel="noreferrer">
            보안 설계와 한계 읽기 <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </aside>
      </div>
    </SecurityShell>
  )
}
