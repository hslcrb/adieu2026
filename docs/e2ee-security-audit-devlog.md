# 종단간 암호화(E2EE)·보안 정책 전수 감사 및 무백도어·영장·위기신호 판단 개발기

이 문서는 아듀 2026의 기존 보안 구상([docs/security.md](security.md), [docs/envelopes.md](envelopes.md), [docs/operations-security.md](operations-security.md), [app/privacy/page.tsx](../app/privacy/page.tsx))을 기준으로 **현재 코드가 기준을 능가하는 부분과 미달하는 부분을 전수 대조**한 감사 결과, 발견된 미달 항목을 즉시 수정한 내역, 그리고 **"서버 운영자도 알 수 없게 하면서도 수사기관 요청·범법·위기신호에 대응하기 위해 특수 상황 시 열 수 있게 해야 하는가?"** 에 대한 암호학적·법적·설계적 추론 과정을 모두 기록한다.

---

## 1. 전수 대조 감사: 기존 보안 정책 대비 미달(Gap) vs 능가(Exceed)

### 1.1 기준 미달로 식별되어 이번 작업에서 즉시 해소한 5개 항목

| 번호 | 대상 | 정책 기준 | 감사에서 발견한 미달 사항 | 조치 결과 |
| --- | --- | --- | --- | --- |
| **G1** | [worker/avatar-api.ts](../worker/avatar-api.ts) | `document` 테이블처럼 서버 SQLite에는 평문 메타데이터를 남기지 않음 | 직전 구현의 `avatar` 테이블이 `mime`, 정확한 평문 `bytes`, `updatedAt`을 평문 컬럼으로 저장·응답함(브라우저 코덱 지문 + 이미지 크기 핑거프린팅 + 업로드 시각 노출) | `avatar_box(slot, version, generation, box)` 무메타데이터 스키마로 교체하고 기존 `avatar` 테이블 즉시 `DROP`. 요청/응답에 `mime`·`bytes`·`updatedAt` 포함 시 `400` 거부. |
| **G2** | [worker/google.ts](../worker/google.ts) | [docs/security.md](security.md) 명시 과제: 계정 연결에 `sub`만 쓰므로 `email` 권한 제거 | `scope: 'openid email'`로 불필요한 이메일 주소·확인 여부까지 ID 토큰에 실어 수신 | `scope: 'openid'`로 최소 권한 축소. 기존 `sub` 해시 식별자와 100% 호환되면서 이메일 데이터 수신 자체를 원천 차단. |
| **G3** | [worker/memory-api.ts](../worker/memory-api.ts) · [worker/avatar-api.ts](../worker/avatar-api.ts) | 레거시→패스키 이관(`migrate`) 확정 후 서버가 열 수 있던 레거시 암호문 완전 정리 | `cleanup()`이 `vault`/`keyring`/`google`은 정리했지만 `generation = 0` 레거시 아바타를 정리하지 않았고, `GET /api/avatar`가 세대가 다른 구암호문을 그대로 반환함 | `avatar-retire-legacy`(`DELETE ... WHERE generation = 0`) 추가 및 `cleanup()` 연동, `GET /api/avatar`에서 `row.generation !== expectedGeneration`이면 구세대 암호문 반환 차단. |
| **G4** | [lib/avatar.ts](../lib/avatar.ts) | [docs/envelopes.md](envelopes.md): 평문 바이트 즉시 소거(`fill(0)`) + 정규(canonical) Base64URL 검증 | 레거시 아바타 암복호화 경로에 `plain.fill(0)`과 non-zero unused bit 검사가 누락됨 | `finally { plain.fill(0) }` 및 `decodeBase64UrlCanonical()` 추가. |
| **G5** | [docs/envelopes.md](envelopes.md), [docs/security.md](security.md), [app/privacy/page.tsx](../app/privacy/page.tsx) | 문서와 실제 구현의 1:1 일치 + 법적 요청·위기신호 대응 원칙 명시 | Type 6(`avatar`), `openid` 축소, 120+ 서브도메인 격리, 영장·위기신호 정책 미반영 | 규격·보안 문서·개인정보처리방침·도움말(`/help`) 일괄 동기화. |

### 1.2 기존 보안 구상 정책을 능가(Exceed)하는 영역

| 영역 | 기존 정책 기준 | 현재 구현 수준 (기준 능가) |
| --- | --- | --- |
| **아바타 트래픽/크기 분석 완화** | 문서 크기 노출 허용 | **4KB 버킷 패딩(`avatarPaddingBucketBytes = 4096`)** 을 암호문 내부에 적용해 정확한 이미지 바이트 크기 유추 완화 + 서버 평문 메타데이터 0개 |
| **서브도메인 격리** | `Sec-Fetch-Site === 'cross-site'`만 차단 | `rhee.life` 120+ 타 서브도메인 환경에 맞춰 **`Sec-Fetch-Site !== 'same-origin'`(`same-site` 포함)** 및 **`Sec-Fetch-Dest`** 요소 요청(`image`/`document`/`script` 등) 전부 `403` 차단 |
| **이미지 업로드 방어** | `file.type` 문자열만 확인 | 실제 바이너리 **매직바이트 스니핑** + **2,500만 화소 픽셀 폭탄 차단** + 캔버스 재인코딩(EXIF·GPS·폴리글랏 파괴) + 출력 Data URL 앞 18바이트 재검증 |
| **브라우저 프로세스 격리 & 정적 검사** | CSP + 기본 헤더 | `COOP: same-origin`, `CORP: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster: ?1` CI 강제 + `security-preflight.mjs` 정적 DOM XSS 싱크(`eval`/`Function`/`innerHTML`/`document.write`/`javascript:`) 차단 |
| **Cloudflare Edge 전송 보안** | Worker 응답 HSTS만 설정 | `rhee.life` 엣지 **Min TLS 1.2**, **Always Use HTTPS**, 엣지 **HSTS + nosniff**, OAuth 콜백 Rate Limit(`cb:<ip>`) 적용 |

---

## 2. 핵심 추론: "특수 상황(수사기관 요청 · 범법 · 위기신호) 시 서버가 열 수 있어야 할까?"

이 질문은 현대 암호학·보안 공학에서 가장 중요한 설계 갈림길이다. 결론부터 분명히 적고, 거기에 이른 추론 과정을 단계별로 정리한다.

### 결론: **서버/운영자/수사기관용 복호화 백도어(키 에스크로)는 두지 않는다.**

### 왜 "서버 운영자도 모르게"와 "특수 상황 시 서버가 열 수 있게"는 양립할 수 없는가?

1. **수학적 모순 (No "Good-Guy-Only" Backdoor)**:
   - 어떤 암호 체계든 "수사기관 영장이 오면 서버가 열 수 있는 경로"(예: 숨겨진 마스터 키, 키 에스크로, M-of-N 분할 키 보관)를 넣는 순간, **복호화 능력이 시스템 어딘가에 수학적으로 존재**하게 된다.
   - 암호학은 요청자가 "정당한 영장을 든 선의의 기관"인지 "탈취된 관리자 토큰을 든 해커"인지, "강압을 받은 운영자"인지 구별하지 못한다. **황금 열쇠(Golden Key)가 존재하면 그 열쇠는 필연적으로 공격자의 최우선 표적이 된다.**
   - 설령 2-of-3 임계치 서명(Shamir Secret Sharing)이나 외부 HSM에 키를 쪼개 보관하더라도, 이는 "분산 수탁 암호화"이지 **종단간 암호화(Zero-Knowledge E2EE)** 가 아니다.

2. **법적·신뢰적 리스크 (허위 고지 위험)**:
   - 아듀 2026은 이미 `/security`, `/security/math`, `/privacy`, `docs/security.md`에서 *"서버 저장 자료와 운영 비밀값만으로는 새 보관함을 열 수 없다"* 고 공개 약속하고 있고, 실제 오픈소스 코드와 수학 검산 페이지까지 제공하고 있다.
   - 이 약속을 걸어 둔 채 에스크로/백도어를 심는 것은 이용자 신뢰의 치명적 훼손이자 표시·광고 및 개인정보 처리 고지 위반이 된다.
   - 또한 개인 개발자/소규모 운영자가 이용자 전체의 복호화 키(에스크로)를 보관하면, 오히려 **법적 보관·관리·보안 사고 책임이 폭증**한다.

3. **그렇다면 범법·악용·수사 요청·위기신호에는 어떻게 책임 있게 대응하는가? (Signal · WhatsApp · Apple ADP · Proton 표준 모델)**
   E2EE를 깨지 않고도 실무적으로 강력하고 합법적인 4가지 대응 축을 갖춘다.

   | 상황 | E2EE를 깨지 않는 정공법 대응 | 아듀 2026 반영 내용 |
   | --- | --- | --- |
   | **1) 수사기관 영장 (압수수색 / 통신사실확인자료)** | 운영자가 보유하지 않은 키는 제출할 수 없다(기술적 불능). 적법한 한국 법원 영장 접수 시 서버가 실제 보유한 **비내용 최소 메타데이터**(계정 존재 여부, 가입/세션/편지 배달 시각, 복호화 불가 암호문 원형)만 투명하게 제공한다. | [app/privacy/page.tsx](../app/privacy/page.tsx) 4항 및 [docs/security.md](security.md)에 영장 대응 범위와 평문 제공 불가 원칙 명시. |
   | **2) 불법·유해 공유 링크 유포** | 공유 링크(`/home/<id>#<key>`, `/result/<id>#<key>`)는 링크를 가진 제3자가 신고할 수 있다. 신고·법적 명령 확인 시 운영자는 해당 `share:<id>` 암호문을 즉시 삭제(차단)해 확산을 막는다. | `share:<id>` 객체 단위 즉시 파기 가능(타 이용자 금고 접근 없음) + [app/privacy/page.tsx](../app/privacy/page.tsx) 및 [app/help/page.tsx](../app/help/page.tsx)에 신고 절차 명시. |
   | **3) 악성·협박·범법 편지 수신** | 편지의 수신자는 자신의 기기에서 본문을 복호화할 수 있으므로, **피해자(수신자)가 직접 평문 증거를 확보해 수사기관에 제출**할 수 있다(Signal/WhatsApp의 사용자 신고 모델과 동일). | [app/help/page.tsx](../app/help/page.tsx)에 수신자가 `/export`로 배달된 편지 증거를 보존해 수사기관에 제출하는 방법 안내. |
   | **4) 자해·자살 등 위기신호** | 서버가 개인 일기를 감시·스캔하면 E2EE가 무너진다. 대신 서버 전송이나 감시 없이, 사용자가 언제든 즉시 접근할 수 있는 **공적 24시간 위기 상담 채널**을 서비스 안에 명확히 배치한다. | [app/help/page.tsx](../app/help/page.tsx)에 자살예방 상담전화 `109`, 정신건강 상담전화 `1577-0199`, 청소년 전화 `1388`, 긴급신고 `112`/`119` 정적 안내 추가. |

---

## 3. 정직하게 남겨 둔 구조적 한계 (남은 과제)

전수 감사 결과, 현재 아듀 2026의 패스키 금고(`sealed`) + 무메타데이터 아바타(`/api/avatar`) + `openid` 최소 권한 조합은 기존 보안 구상 정책을 충족·능가한다. 다만 아래 4가지는 물리적·구조적 한계이므로 과장 없이 계속 명시한다.

1. **전환 전 `legacy` 보관함**: 기존 `VAULT_WRAPPING_KEY`로 열 수 있는 구형 보관함은 사용자가 직접 패스키로 전환하기 전까지 서버 운영자가 기술적으로 복호화할 수 있다. (신규 가입자는 100% `sealed` 패스키 금고만 생성된다.)
2. **예약 편지 배달 시각 집행**: 편지 본문은 수신자 공개키(P-256 ECDH)로 E2EE 암호화되지만, 도착 시각 집행 자체는 서버 시계에 의존한다.
3. **클라이언트 종단 침해(동일 출처 악성 배포·악성 확장 프로그램·기기 감염)**: 웹 기반 E2EE는 서버가 악의적으로 변조된 JS를 배포하거나 브라우저 환경 자체가 침해된 경우 열려 있는 탭의 키/평문을 막을 수 없다.
4. **내보내기 파일 암호화 미적용**: `/export`의 PDF/HTML/ZIP은 현재 평문 파일로 생성된다(향후 선택형 비밀번호 ZIP 암호화가 추가 과제).
