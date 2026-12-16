import { Chapter, Formula, Note } from './Chapter'
import s from './math.module.css'

// A tiny prime field for hand calculation. Discrete points, not a continuous curve.
function PointDiagram() {
  const points = []
  for (let x = 0; x < 17; x++) {
    for (let y = 0; y < 17; y++) {
      if ((y * y - x ** 3 - 2 * x - 2) % 17 === 0) points.push([x, y])
    }
  }
  const marked = [[5, 1, 'G'], [6, 3, '2G'], [10, 6, '3G'], [16, 13, '6G']] as const
  return (
    <figure className={s.points}>
      <svg viewBox="-21 -18 243 238" role="img" aria-labelledby="curve-title curve-description">
        <title id="curve-title">17로 나눈 나머지로 그린 연습용 타원곡선</title>
        <desc id="curve-description">좌표가 있는 점 18개 중 기준점 G, 두 공개점 2G와 3G, 양쪽이 계산한 공통점 6G를 강조했습니다.</desc>
        {Array.from({ length: 17 }, (_, i) => (
          <g key={i}>
            <path d={'M0 ' + i*12 + 'h192M' + i*12 + ' 0v192'} stroke="currentColor" opacity=".19" strokeWidth=".65" />
            {i % 4 === 0 && <>
              <text x={i*12} y="207" textAnchor="middle">{i}</text>
              <text x="-8" y={196-i*12} textAnchor="end">{i}</text>
            </>}
          </g>
        ))}
        {points.map(([x, y]) => <circle key={x + '-' + y} cx={x*12} cy={192-y*12} r="3" fill="currentColor" opacity=".55" />)}
        {marked.map(([x, y, label]) => (
          <g key={label} transform={'translate(' + x*12 + ' ' + (192-y*12) + ')'}
            style={{ color: label === '6G' ? 'var(--persimmon)' : 'var(--accent)' }}>
            <circle r="6.5" fill="var(--paper)" stroke="currentColor" strokeWidth="1.5"/>
            <circle r="3.6" fill="currentColor"/>
            <text x={label === 'G' ? -10 : 9} y="-6" textAnchor={label === 'G' ? 'end' : 'start'} fontWeight="800">{label}</text>
          </g>
        ))}
      </svg>
      <figcaption>
        <strong>같은 점에 도착하는 두 경로</strong>
        <span>보내는 쪽　2 × (10, 6)</span>
        <span>받는 쪽　3 × (6, 3)</span>
        <b>공통점 6G = (16, 13)</b>
        <span>여기서 ×는 점을 거듭 더한다는 뜻이에요. 좌표마다 수를 곱하지 않습니다.</span>
      </figcaption>
    </figure>
  )
}

export default function Delivery() {
  return (
    <>
      <Chapter id="share" sources={['fragment', 'hkdf']} files={['lib/diary.ts', 'lib/vault.ts', 'worker/api.ts']}>
        <p>
          내 금고 전체를 여는 M과 별개로, 공개하기로 고른 사본 한 건에 새 난수 키 S 32바이트를 줍니다.
          공유와 편지는 기존 주소와 호환되도록 v1 규칙을 씁니다. 아래 D₁은 두 기능에서 사용하는 HKDF의 축약식입니다.
          O는 소유권을 관리하는 별도 비밀값으로, 새 보관함에서는 owner 문서 안에 잠겨 있어요.
        </p>
        <Formula>{[
          'D₁(X, 이름) = K(X, U("adieu:v1"), U(이름))',
          't = B(D₁(O, "owner/share/" + B(S)))',
          'id = B(H(U("adieu:v1/share/" + t)))',
          '공유 주소 = 사이트 + "/result/" 또는 "/home/" 경로 + id + "#" + B(S)',
        ]}</Formula>
        <p>
          id로 서버에서 암호문을 찾습니다. t는 발행·수정 권한을 확인하는 데 사용하고 링크에 넣지 않습니다.
          갱신하거나 닫으려면 계정 접근 확인과 함께 t에서 다시 계산한 id도 맞아야 해요.
          방문자는 앞의 id로 암호문을 받고 # 뒤에서 얻은 S로 읽습니다.
        </p>
        <Formula>{[
          'P = U(JSON.stringify({data, publicKey}))',
          'A = U("adieu:v1/share/" + id + "/" + 버전)',
          '공유 봉투 = B(IV ∥ GCM(S, IV, P, A))',
        ]}</Formula>
        <p>
          data는 공개용 사본이고 publicKey에는 편지 수신 주소와 공개키가 들어갑니다.
          공개 항목을 다시 발행하면 버전이 오르고 IV는 바뀌지만 S와 주소는 같습니다.
          원본을 고치는 것만으로 예전 발행본이 바뀌지는 않아요.
        </p>
        <Note>
          일반적인 HTTP 요청에는 # 뒤의 열쇠가 포함되지 않습니다. 페이지에서 실행되는 코드와 전체 주소를
          복사한 메신저, 클립보드나 방문 기록에는 노출될 수 있어요.
          잘못 보냈다면 <a href="/security#share">기존 링크를 먼저 닫고</a> 새로 발행하세요.
          누군가 보관한 암호문과 열쇠까지 회수할 수는 없습니다.
        </Note>
      </Chapter>

      <Chapter id="letter" sources={['curve', 'ecc', 'ecdh']} files={['lib/vault.ts', 'worker/api.ts']}>
        <p>
          받는 사람은 공개키 Q를 알려 주고 개인키 d를 보관합니다. 보내는 기기는 편지마다 임시 개인키 e와
          공개키 E를 새로 만들어요. 각자 자신의 비밀과 상대의 공개키를 조합해 같은 점을 구하는 연산이
          타원곡선 디피·헬먼 키 합의(ECDH)입니다.
        </p>
        <Formula>{[
          'Q = dG,   E = eG',
          '보내는 기기  eQ = e(dG) = (ed)G',
          '받는 기기  dE = d(eG) = (de)G',
          '공유 비밀 Z = x(eQ) = x(dE)의 32바이트 표현',
        ]}</Formula>
        <p>
          G를 거듭 더한 결과를 알고도 몇 번 더했는지 거꾸로 알아내기는 큰 곡선에서 어렵다고 여겨져요.
          공개된 G, Q, E만으로 공통점을 계산하기 어렵다는 가정에 기댑니다. 실제 앱의 P-256은
          소수 p로 나눈 나머지 위에서 아래 식을 만족하는 점과 항등점 ∞를 씁니다.
          b, G와 G의 차수 n은 NIST 표준에 정해져 있어요. 좌표는 p, 스칼라는 n을 기준으로 계산합니다.
        </p>
        <Formula>{[
          'p = 2²⁵⁶ − 2²²⁴ + 2¹⁹² + 2⁹⁶ − 1',
          'y² ≡ x³ − 3x + b  (mod p)',
        ]}</Formula>
        <h3>작은 수로 직접 검산해 볼까요?</h3>
        <p>
          연습에만 소수 17과 y² ≡ x³ + 2x + 2를 씁니다. G = (5, 1)은 오른쪽이 137이고
          17로 나눈 나머지가 1이라 이 곡선 위에 있습니다. 그림에는 이 식에 맞는 점만 찍었습니다.
          실제 기록에는 이렇게 작은 수를 쓰지 않아요.
        </p>
        <PointDiagram />
        <p>
          y² ≡ x³ + ax + b에서 두 점의 합을 (x₃, y₃)라고 할게요. 다른 두 점이라면 두 점을 잇는 기울기,
          같은 점이라면 접선의 기울기를 씁니다. 나누기는 <a href="#hash">역원</a>을 곱하는 연산입니다.
          아래 계산은 모두 해당 소수로 나눈 나머지예요.
        </p>
        <Formula>{[
          '서로 다른 x일 때  λ = (y₂ − y₁)(x₂ − x₁)⁻¹',
          '같은 점을 두 배 할 때  λ = (3x₁² + a)(2y₁)⁻¹',
          'x₃ = λ² − x₁ − x₂',
          'y₃ = λ(x₁ − x₃) − y₁',
        ]}</Formula>
        <p>
          분모가 0인 수직선의 경우 결과는 ∞입니다. 어떤 점에 ∞를 더해도 원래 점이에요.
          연습 곡선에서는 a = 2입니다. 2G의 기울기는 (3 × 5² + 2) × 9 ≡ 13이므로
          x = 13² − 10 ≡ 6, y = 13(5 − 6) − 1 ≡ 3입니다. 같은 방식으로 3G = (10, 6), 4G = (3, 1)을 얻어요.
        </p>
        <ol>
          <li><strong>보내는 사람의 e = 2</strong>로 공개점 3G를 두 배 합니다. λ = (3 × 10² + 2) × 12⁻¹ ≡ 13 × 10 ≡ 11입니다. x ≡ 11² − 20 ≡ 16, y ≡ 11(10 − 16) − 6 ≡ 13입니다.</li>
          <li><strong>받는 사람의 d = 3</strong>으로 공개점 2G를 세 번 더합니다. 4G + 2G의 λ = (3 − 1) × (6 − 3)⁻¹ ≡ 2 × 6 ≡ 12예요. x ≡ 12² − 3 − 6 ≡ 16, y ≡ 12(3 − 16) − 1 ≡ 13입니다.</li>
        </ol>
        <h3>공통점에서 실제 편지 봉투 만들기</h3>
        <p>
          P-256의 x좌표를 앞쪽 0까지 포함해 큰자리 우선 32바이트로 읽습니다. 이 출력 길이와 공격에 필요한
          작업량은 다른 개념이에요. 공개점은 0x04 뒤에 x, y를 32바이트씩 붙인 65바이트입니다.
          j는 무작위 16바이트를 B로 바꾼 편지 번호이고 D₁은 <a href="#share">앞 장의 키 파생식</a>입니다.
        </p>
        <Formula>{[
          'R = 편지함 ID + "." + B(수신 공개점 Q의 65바이트)',
          'c = "mail/" + R + "/" + j',
          '예약일 때만  c ← c + "/at/" + 예약 시각(Unix 밀리초)',
          '편지 키 = D₁(Z, c)',
          'P = U(JSON.stringify({from, body}))',
          'A = U("adieu:v1/" + c)',
          '편지 봉투 = B(임시 공개점 E의 65바이트 ∥ IV ∥ GCM(편지 키, IV, P, A))',
        ]}</Formula>
        <p>
          이름과 본문 이외에 임시 공개키 65바이트, IV 12바이트, 태그 16바이트가 붙어 93바이트가 더해져요.
          예약 시각은 키와 태그 양쪽에 반영되지만 서버가 나중에 기록한 접수 시각은 포함되지 않습니다.
          예약 시각을 바꿔 열려고 하면 키와 태그가 맞지 않습니다.
        </p>
        <Note>
          <strong>배달 시각은 서버가 지켜야 합니다.</strong> 도착 전에는 번호와 접수·예정 시각만 보내며,
          서버 시각이 예약 시각에 이르면 암호문도 건넵니다. 서버가 원래 시각 정보와 암호문을 미리 건넨다면
          수신자는 일찍 열 수 있어요. 예약은 발송 후 취소하거나 한 통씩 삭제할 수 없습니다.
        </Note>
        <p>
          발신인이 적은 이름에는 신원을 보증하는 서명이 없어요. 수신자의 장기 개인키 d가 유출되면
          보관해 둔 과거 편지의 E로도 공통점을 계산할 수 있습니다. 보관함 열쇠 교체만으로 수신 키 쌍이 바뀌지 않아요.
          수신자가 전환 전 보관함을 쓰면 운영자도 편지를 열 수 있습니다.
        </p>
      </Chapter>
    </>
  )
}
