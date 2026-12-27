import PublicSchema from '../../../components/PublicSchema'
import { publicMetadata } from '../../../lib/public-pages'
import { ArrowLeft } from 'lucide-react'
import SecurityShell from '../SecurityShell'
import Postmark from '../Postmark'
import { Chapter, Contents, Formula, Note } from './Chapter'
import Foundations from './Foundations'
import Records from './Records'
import Delivery from './Delivery'
import InkTest from './InkTest'
import { specimen } from './specimen'
import s from './math.module.css'

export const metadata = publicMetadata('/security/math')

function Example() {
  const { inputs, lines } = specimen()
  return (
    <Chapter id="example" files={['lib/envelopes.ts', 'tests/envelopes.test.ts']}>
      <p>
        올해를 한 글자로 적었다고 해 봐요. 예제에서는 <code>{'{"답":"눈"}'}</code>만 담아
        실제 개인 보관함과 같은 형식으로 잠갔어요. 원래 다이어리에는 다른 답변과 꾸미기 정보도 함께 들어갑니다.
      </p>
      <figure className={s.lab}>
        <ol className={s.process} aria-label="예제 한 건의 크기 변화">
          <li><Postmark kind="journal" /><strong>원문 <b>13바이트</b></strong><span>글과 JSON 기호</span></li>
          <li><Postmark kind="safe" /><strong>봉투 <b>135바이트</b></strong><span>암호화 정보 포함</span></li>
          <li><Postmark kind="envelope" /><strong>저장 문자열 <b>180자</b></strong><span>Base64url 변환</span></li>
        </ol>
        <InkTest sample={inputs} />
        <figcaption>공개 예제만 이 브라우저에서 검증해요. 로그인하거나 개인 기록을 불러올 필요가 없어요.</figcaption>
      </figure>
      <p>
        ‘답’과 ‘눈’은 UTF-8로 각각 3바이트, 따옴표와 중괄호, 쌍점은 합쳐서 7바이트입니다.
        본문을 잠근 뒤 열쇠와 검증에 필요한 122바이트가 붙어요. 암호문에서 한 비트를 바꾸면 본문 검증이,
        버전만 바꾸면 본문 열쇠를 여는 단계가 실패합니다. <a href="#vault">봉투의 각 칸</a>에서 크기를 더해 볼 수 있어요.
      </p>
      <details className={s.values}>
        <summary>예제의 입력값과 중간 계산값 대조하기</summary>
        <p>
          이 예제에서만 고정된 공개 바이트를 씁니다. 이름마다 아래 S를 계산하세요.
          가상 PRF 출력은 실제 인증기 없이 계산을 재현하기 위한 값입니다. 서비스에서는 키와 IV에 새 난수를 씁니다.
          예제 키를 개인 기록에 사용하지 마세요.
        </p>
        <Formula>{[
          'S(name) = SHA-256(UTF8("adieu-example/" + name))',
          'V = B(S("vault")), g = v = 1, id = B(S("credential"))',
          'X = S("mock-prf"), s = S("salt"), n = S("nonce")',
          'M = S("master"), r = S("record-salt"), D = S("dek")',
          'IV, IV₁, IV₂ = S("iv"), S("iv1"), S("iv2")의 각 앞 12바이트',
        ]}</Formula>
        <p>각 이름의 따옴표는 입력에 포함되지 않아요. 7장의 패스키와 diary 공식을 적용합니다. 별도 표기가 없는 결과는 16진수예요.</p>
        <dl>{lines.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd><code>{value}</code></dd></div>
        ))}</dl>
        <a href="https://github.com/hslcrb/adieu2026/blob/main/app/security/math/specimen.ts" rel="noreferrer">예제 계산 코드</a>
      </details>
    </Chapter>
  )
}

export default function MathPage() {
  return (
    <SecurityShell>
      <PublicSchema path="/security/math" />
      <div className={s.manual}>
        <header className={s.cover}>
          <a href="/security"><ArrowLeft size={16} aria-hidden="true" /> 그림으로 보는 보호 안내</a>
          <h1>기록을 잠그는 수학</h1>
          <p>Google은 나를 알아보는데, 왜 내 글은 바로 열리지 않을까요?</p>
          <p>한 글자를 저장하는 순간부터 친구에게 편지를 보낼 때까지, 열쇠와 암호문이 만들어지는 과정을 따라가 봅니다.</p>
          <small>2026년 12월 16일 기준 · 개인 보관함 v2와 공유·편지 v1</small>
        </header>
        <Contents />
        <article className={s.text}>
          <Example />
          <Foundations />
          <Records />
          <Delivery />
          <Chapter id="limits" sources={['backup']} files={['lib/export.ts', 'worker/web-security.ts', 'scripts/security.mjs']}>
            <p>
              <strong>저장소만 복사한 경우</strong>를 먼저 생각해 보세요. 새 보관함에는 마스터 키를 감싼 사본,
              공개값, 권한 확인용 해시와 암호문이 남아요. 정상적으로 동작하는 앱에서는 운영자에게 있는 서버 비밀값까지 더해도
              패스키 출력이나 복구 키 없이 마스터 키를 꺼내는 경로가 없습니다. 이전 보관함은 <a href="#recovery">8장의 예외</a>에 해당해요.
            </p>
            <h3>내용을 감춰도 남는 정보</h3>
            <p>
              암호문 길이를 보면 원문의 바이트 수를 추정할 수 있어요. 서버는 계정 연결값, 접속 IP와 시각,
              요청 경로, 문서 버전, 편지를 받을 편지함과 배달 시각도 처리합니다. 발송할 때는 로그인 계정과
              수신함을 함께 처리하므로 편지 행에 발신 계정이 없어도 익명 발송을 보장할 수 없어요.
            </p>
            <h3>계산이 맞아도 보호되지 않는 상황</h3>
            <ul>
              <li><strong>변조된 앱과 감염된 기기</strong>는 열기 전후의 비밀값이나 글을 볼 수 있습니다. HTTPS와 스크립트 허용 정책은 위험을 줄이지만 배포 권한 자체를 장악한 상대까지 막지 못해요.</li>
              <li><strong>과거 사본</strong>에는 당시의 유효한 태그가 있어요. 서버의 버전 검사는 동시 저장 충돌을 막지만 악의적으로 버전과 암호문을 함께 되돌리면 GCM만으로 최신성을 증명할 수 없어요.</li>
              <li><strong>내보내기</strong>는 기기에서 잠금을 풀어 PDF·ZIP·Markdown·HTML·JSON 파일로 만듭니다. 별도 암호가 없고 공유에서 뺀 답변과 사진도 들어가요. 받은 편지를 포함하면 이미 도착한 편지도 담깁니다.</li>
              <li><strong>탈퇴</strong>해도 다른 사람의 편지함과 내려받은 사본은 남습니다. 운영 데이터베이스에서 지운 자료가 Cloudflare의 시점 복구 범위에 최대 30일간 남을 수 있어요.</li>
            </ul>
            <Note>
              이 글은 실제 코드와 공개 표준을 대조한 기술 해설입니다. 독립적인 보안 감사는 받지 않았습니다.
              계정별 보호 상태는 <a href="/account">내 계정</a>에서, 수집 항목과 보관 기간은 <a href="/privacy#deletion">개인정보처리방침</a>에서 확인하세요.
            </Note>
            <p><a href="https://github.com/hslcrb/adieu2026/blob/main/docs/security.md" rel="noreferrer">보안 구조와 한계</a> · <a href="https://github.com/hslcrb/adieu2026/blob/main/docs/envelopes.md" rel="noreferrer">암호문 규격</a> · <a href="/build-info.json">현재 배포 정보</a></p>
          </Chapter>
        </article>
      </div>
    </SecurityShell>
  )
}
