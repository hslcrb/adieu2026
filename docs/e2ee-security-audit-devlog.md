# 종단간 암호화(E2EE)·보안 정책 전수 감사 및 작업일지형 개발기

이 문서는 아듀 2026의 2026년 12월 운영 점검·인증 단순화·프로필 사진 암호화 백엔드·E2EE 정책 전수 감사까지의 **전체 작업 경과, 파일·스키마·프로토콜 변경 명세, 설계 판단 및 결정 이유, 자동 테스트·운영 배포·라이브 검증 일지**를 시간 순서대로 상세히 기록한 개발기(작업일지)다.

---

## 1. 작업 범위와 감사 기준선

전수 감사와 구현 검증은 다음 다섯 가지 기준 문서를 1:1 대조하는 방식으로 진행했다.

| 기준 문서 | 핵심 검증 항목 |
| --- | --- |
| [docs/security.md](security.md) | 패스키(WebAuthn PRF) 금고의 서버 무지식(Zero-Knowledge), 최소 권한 OAuth, 계정 삭제 완전 파기, 구조적 한계의 정직한 고지 |
| [docs/envelopes.md](envelopes.md) | Envelope v2 도메인 분리(Record Type · AAD 튜플), 정규(canonical) Base64URL 검증, 평문 버퍼 즉시 소거(`fill(0)`) |
| [docs/operations-security.md](operations-security.md) | 런타임 시크릿 분리, Cloudflare Edge 전송 보안, 응답 헤더 정책, 배포 전 보안 프리플라이트 강제 |
| [app/privacy/page.tsx](../app/privacy/page.tsx) | 수집 항목 최소화, 서버 미열람 원칙, 법적 요청(영장) 대응 범위의 투명한 공개 |
| [app/help/page.tsx](../app/help/page.tsx) | 이용자 보호 안내(불법 공유 링크 신고, 수신자 증거 보존, 위기 상담 안내) |

---

## 2. 전체 작업 경과 타임라인 (2026-12-21 ~ 2026-12-22)

### Phase 1 · Cloudflare MCP 운영 점검, DMARC 선구성, `favicon.ico` 404 해소 (`fbb4ef7`)
- **배경**: [docs/handover-2026-12.md](handover-2026-12.md)에 남아 있던 Worker 바인딩·도메인·DNS 점검 및 브라우저 콘솔 `/favicon.ico` 404 백로그 정리.
- **작업 내역**:
  1. `@cloudflare` MCP로 운영 Worker `adieu2026`의 커스텀 도메인(`adieu2026.rhee.life`), Workers Builds 자동 트리거(`main`), 런타임 바인딩 7종(`API_LIMIT`, `ASSETS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SHELL_CSP`, `VAULT`, `VAULT_WRAPPING_KEY`) 보존 여부 확인(시크릿 값은 조회·출력하지 않음).
  2. `rhee.life` DNS 점검 결과 비어 있던 DMARC 정책을 보완하기 위해 `_dmarc.rhee.life` TXT(`v=DMARC1; p=none;`, DNS only) 등록.
  3. [public/adieu-192.png](../public/adieu-192.png) 기반으로 16×16·32×32·48×48 다중 해상도 [public/favicon.ico](../public/favicon.ico) 생성 및 커밋(`fbb4ef7`).
- **결정 이유**: 기존 이메일 라우팅 설정에 영향을 주지 않도록 DMARC는 모니터링 모드(`p=none`)로 시작했고, 운영 Worker의 기존 `VAULT_WRAPPING_KEY`와 바인딩은 덮어쓰기 위험을 피하기 위해 읽기 전용 확인만 수행했다.

### Phase 2 · 카카오·GitHub·이메일 OTP 철회 및 Google 단일 인증 복귀 (`7a415f3`)
- **배경**: 외부 콘솔 3곳(Kakao, GitHub, Resend)의 시크릿·도메인 관리 복잡도를 제거하고 Google OAuth 2.0 + 패스키 단일 인증으로 단순화하기로 결정.
- **작업 내역**:
  1. `worker/kakao.ts`, `worker/github.ts`, `worker/email.ts`, `components/member/AuthDialog.tsx`, `app/member.css`, `tests/auth-providers.test.ts`, `docs/multi-auth-devlog.md` 등 멀티 인증 전용 파일 삭제(총 21개 파일 정리, `-1,995`줄).
  2. [worker/auth.ts](../worker/auth.ts), [worker/api.ts](../worker/api.ts), [worker/index.ts](../worker/index.ts), [lib/account.ts](../lib/account.ts), [components/Member.tsx](../components/Member.tsx), [components/Adieu.tsx](../components/Adieu.tsx)에서 다중 공급자 분기와 OTP 엔드포인트를 제거하고 Google 단일 로그인 흐름으로 복원(3D 아틀리에 장면 및 인터랙티브 3D `<Keepsake>` 보존).
  3. Resend 전용으로 선등록했던 `_dmarc.adieu2026.rhee.life` DNS 레코드를 `@cloudflare` MCP로 삭제(루트 `_dmarc.rhee.life` 유지).
- **결정 이유**: 미사용 외부 OAuth/OTP 경로와 환경 변수 분기를 제거해 공격 표면과 운영 시크릿 관리 부담을 최소화했다.

### Phase 3 · 전용 암호화 프로필 사진 백엔드·UI 구축 및 전 계층 보안 강화 (Issue `#7`, PR `#8`, `f48a991`)
- **작업 내역**:
  1. **백엔드 (`48ca831`)**: [worker/avatar-api.ts](../worker/avatar-api.ts) 신설, `VAULT` DO 네임스페이스의 독립 인스턴스 `avatar:<vaultId>`와 `GET`/`PUT`/`DELETE /api/avatar` 구현, [lib/envelopes.ts](../lib/envelopes.ts)에 Record Type `6`(`"avatar"`, 180KB 상한) 추가, [worker/auth.ts](../worker/auth.ts) 계정 삭제(`purgeRelated`)에 `avatar:<id>` 파기 연결.
  2. **클라이언트·UI (`2d4b78c`)**: [lib/image-security.ts](../lib/image-security.ts)(매직바이트 스니핑, 2,500만 화소 픽셀 폭탄 차단, Canvas 재인코딩 EXIF/GPS 제거, 출력 Data URL 서명 재검증), [lib/avatar.ts](../lib/avatar.ts), [components/AvatarUploader.tsx](../components/AvatarUploader.tsx), [lib/memory.ts](../lib/memory.ts) VMK 이관·회전 시 아바타 재봉인, 공유 미니홈피 `shareAvatar` 명시적 opt-in 구현.
  3. **전 계층 보안 강화**: [worker/api.ts](../worker/api.ts)에 `Sec-Fetch-Site !== 'same-origin'`(타 `*.rhee.life` 서브도메인 `same-site` 포함) 및 `Sec-Fetch-Dest` 차단, 프로토타입 오염 키 차단, OAuth 콜백 Rate Limit(`cb:<ip>`) 적용. [public/_headers](../public/_headers) · [worker/web-security.ts](../worker/web-security.ts)에 `COOP`/`CORP`/`Origin-Agent-Cluster`/`X-Permitted-Cross-Domain-Policies` 추가, [scripts/security-preflight.mjs](../scripts/security-preflight.mjs) 정적 DOM XSS 싱크 검사 추가. Cloudflare `rhee.life` 엣지 `min_tls_version: 1.2`, `always_use_https: on`, HSTS(`max_age=31536000, nosniff=true, include_subdomains=false`) 적용.
  4. **검증 및 배포 (`b036594`, `6e222f7`, `f48a991`)**: [tests/avatar-security.test.ts](../tests/avatar-security.test.ts) 추가, PR `#8` 머지 및 운영 배포 완료. (상세 기록: [docs/profile-photo-security-devlog.md](profile-photo-security-devlog.md))

### Phase 4 · E2EE·보안 정책 전수 감사 및 미달 5건 완전 해소 (Issue `#9`, PR `#10`, `60617d4`)
- **배경**: 직전 배포(`f48a991`) 이후 코드베이스 전체가 기존 보안 구상 정책을 능가하는지 또는 미달하는지 전수 점검하고, "서버 운영자도 알 수 없게 하면서 특수 상황(수사기관 요청·범법·위기신호) 시 열 수 있어야 하는가"에 대한 정책적·기술적 결정을 코드와 문서에 반영.
- **실행 순서**:
  1. GitHub Issue `#9` 생성 및 작업 브랜치 `fix/e2ee-audit-zero-metadata-hardening` 분기.
  2. 코드베이스 전수 대조를 통해 기준 미달 5건(G1~G5)과 기준 능가 5건을 분류.
  3. 커밋 `2132a10` (백엔드·암호화·OAuth 수정) → `80307bb` (보안 회귀 테스트 보강) → `8312e93` (정책·도움말·문서·개발기 동기화) 순으로 3개 원자적 커밋 작성.
  4. `security-preflight` · `npm test`(124/124) · `typecheck` · `next build` · `worker` · `deploy.mjs --check` 전 항목 통과 확인.
  5. PR `#10` 생성, 보안 체크리스트 코멘트 기록 후 `main`(`60617d4`) 병합 및 Issue `#9` 자동 종료.
  6. Cloudflare Workers Builds 자동 배포(`c5f8defa-c81c-43e8-a00c-98516ac016b1`) 완료 후 라이브 엔드포인트 및 Worker 바인딩 7종 무결성 검증.

---

## 3. 전수 대조 감사표: 기준 미달(5건 해소) vs 기준 능가(5건)

### 3.1 기준 미달로 식별되어 즉시 해소한 5건 (G1~G5)

| 코드 | 대상 파일 | 기존 보안 정책 기준 | 감사에서 발견된 미달 사항 | 조치 내역 |
| --- | --- | --- | --- | --- |
| **G1** | [worker/avatar-api.ts](../worker/avatar-api.ts), [worker/api.ts](../worker/api.ts), [lib/avatar.ts](../lib/avatar.ts) | 서버 SQLite에는 평문 메타데이터를 남기지 않음 | 직전 `avatar` 테이블이 `mime`, 평문 `bytes`, `updatedAt`을 평문 컬럼으로 저장·응답(코덱 지문·정확한 용량·업로드 시각 노출) | 무메타데이터 `avatar_box(slot, version, generation, box) STRICT` 테이블로 전환, 구 `avatar` 테이블 `DROP`, `PUT /api/avatar` 추가 필드 `400` 거부, 암호문 내부 **4KB 버킷 패딩** 적용 |
| **G2** | [worker/google.ts](../worker/google.ts), [tests/vault.test.ts](../tests/vault.test.ts) | [docs/security.md](security.md): 계정 식별에 `sub`만 쓰므로 `email` 권한 제거 | `scope: 'openid email'` 유지로 이메일 주소·확인 여부 클레임 수신 | `scope: 'openid'`로 최소 권한 축소. 기존 `sub` 해시 식별자와 100% 호환되면서 이메일 수신 자체 차단 |
| **G3** | [worker/memory-api.ts](../worker/memory-api.ts), [worker/avatar-api.ts](../worker/avatar-api.ts), [worker/api.ts](../worker/api.ts) | `legacy → sealed` 이관 확정 후 레거시 키 암호문 완전 파기 및 세대 격리 | `cleanup()`이 `generation = 0` 레거시 아바타를 삭제하지 않았고, `GET /api/avatar`가 현재 세대와 다른 구암호문을 반환함 | `avatar-retire-legacy`(`DELETE FROM avatar_box WHERE slot = 1 AND generation = 0`) 추가 및 `cleanup()` 연동, `GET /api/avatar`에서 `row.generation !== expectedGeneration`이면 `box: null` 반환 |
| **G4** | [lib/avatar.ts](../lib/avatar.ts) | [docs/envelopes.md](envelopes.md): 평문 즉시 소거(`fill(0)`) 및 정규 Base64URL 검증 | 레거시 아바타 암복호화 경로에 `plain.fill(0)` 소거와 non-zero unused bit 검증 누락 | `finally { plain.fill(0) }` 메모리 소거 및 `decodeBase64UrlCanonical()` 검증 추가 |
| **G5** | [docs/envelopes.md](envelopes.md), [docs/security.md](security.md), [docs/deploy.md](deploy.md), [app/privacy/page.tsx](../app/privacy/page.tsx), [app/help/page.tsx](../app/help/page.tsx), [app/security/math/Foundations.tsx](../app/security/math/Foundations.tsx) | 문서·UI와 실제 구현 1:1 일치 + 법적 요청·위기신호 대응 원칙 공개 | Type 6 아바타 명세, `openid` 단독 스코프, 영장 제출 범위 및 24시간 위기 상담 안내 미반영 | 규격 문서, 보안 문서, 배포 문서, 개인정보처리방침 제4조, 도움말 위기 상담·증거 보존 안내 일괄 반영 |

### 3.2 기존 보안 구상 정책을 능가하는 5개 영역

| 영역 | 기존 정책 기준 | 현재 구현 수준 |
| --- | --- | --- |
| **아바타 무메타데이터 + 4KB 패딩** | 문서 크기·수정 시각 노출 허용 | 서버 평문 메타데이터 0개(`avatar_box`) + 암호문 내부 4KB 버킷 패딩(`avatarPaddingBucketBytes = 4096`)으로 정확한 이미지 용량 유추 완화 |
| **서브도메인 격리** | `Sec-Fetch-Site === 'cross-site'`만 차단 | `Sec-Fetch-Site !== 'same-origin'`(`same-site` 타 서브도메인 포함) 및 `Sec-Fetch-Dest` 비정상 요소 요청 전면 `403` 차단 |
| **이미지 업로드 방어** | `file.type` 문자열 확인 | 실제 바이너리 매직바이트 스니핑 + 2,500만 화소 픽셀 폭탄 차단 + Canvas 재인코딩(EXIF·GPS·폴리글랏 제거) + 출력 Data URL 서명 재검증 |
| **브라우저 격리 & 정적 검사** | CSP + 기본 헤더 | `COOP`, `CORP`, `Origin-Agent-Cluster`, `X-Permitted-Cross-Domain-Policies` CI 강제 + `security-preflight.mjs` 정적 DOM XSS 싱크 차단 |
| **Cloudflare Edge 전송 보안** | Worker 응답 HSTS 중심 | `rhee.life` 엣지 `min_tls_version: 1.2`, `always_use_https: on`, 엣지 HSTS + `nosniff`, OAuth 콜백 Rate Limit(`cb:<ip>`) |

---

## 4. 항목별 기술 명세 및 설계 판단 (결정 이유)

### 4.1 무메타데이터 `avatar_box` 스키마와 4KB 버킷 패딩
- **변경 명세 ([worker/avatar-api.ts](../worker/avatar-api.ts), [lib/avatar.ts](../lib/avatar.ts))**:
  - SQLite 테이블을 `avatar_box(slot INTEGER PRIMARY KEY CHECK (slot = 1), version INTEGER NOT NULL, generation INTEGER NOT NULL, box TEXT NOT NULL) STRICT`로 재정의하고 `ensureAvatarSchema()`에서 `DROP TABLE IF EXISTS avatar`를 함께 실행한다.
  - `PUT /api/avatar`는 본문 키 집합이 `{ box, version, generation }`의 부분집합인지 엄격히 검사해 `mime`, `bytes`, `updatedAt` 등 어떤 추가 필드라도 들어오면 `400`을 반환한다.
  - 클라이언트([lib/avatar.ts](../lib/avatar.ts))는 `mime`, `bytes`, `updatedAt`, `dataUrl`을 모두 평문 JSON 내부에 봉인한 뒤, `buildPaddedAvatarPayload()`로 `4096`바이트 배수까지 공백 패딩(`pad`)을 채워 암호화한다.
- **결정 이유**: 기존 `avatar` 테이블을 `ALTER TABLE`로 바꾸는 대신 새 테이블명 `avatar_box`로 전환하고 구 테이블을 `DROP`함으로써, Cloudflare Durable Object 마이그레이션 태그 없이도 기존 인스턴스에서 컬럼 불일치 없이 무중단 전환되도록 했다. 또한 메타데이터를 암호문 내부로 옮기고 4KB 단위로 패딩해 서버 운영자가 이미지 형식·정확한 용량·수정 시각을 추정할 수 없게 차단했다.

### 4.2 Google OAuth `openid` 최소 권한 축소
- **변경 명세 ([worker/google.ts](../worker/google.ts))**:
  - `authorizeUrl()`의 `scope` 파라미터를 `'openid email'`에서 `'openid'`로 변경했다.
  - [tests/vault.test.ts](../tests/vault.test.ts)의 인가 URL 스코프 검증을 `'openid'` 기준으로 갱신했다.
- **결정 이유**: 계정 연결과 보관함 식별은 Google ID 토큰의 불변 `sub` 클레임 해시(`adieu/google/<sub-hash>`)만으로 완결되며 이메일 주소는 저장도 표시도 하지 않는다. 따라서 `email` 스코프를 제거해 Google로부터 불필요한 개인정보 자체를 수신하지 않도록 최소 권한 원칙을 충족했다.

### 4.3 `legacy → sealed` 전환 시 구세대 아바타 파기와 세대 격리
- **변경 명세 ([worker/avatar-api.ts](../worker/avatar-api.ts), [worker/api.ts](../worker/api.ts), [worker/memory-api.ts](../worker/memory-api.ts))**:
  - `avatar-retire-legacy` 스토리지 연산(`DELETE FROM avatar_box WHERE slot = 1 AND generation = 0`)을 추가하고, [worker/memory-api.ts](../worker/memory-api.ts)의 `cleanup()`에 연결했다.
  - `GET /api/avatar`는 현재 계정의 기대 세대(`sealed`는 현재 VMK `generation`, `legacy`는 `0`)와 저장된 `row.generation`이 일치하지 않으면 암호문(`box`)을 반환하지 않고 `{ box: null, version: row.version, generation: 0 }`으로 응답한다.
- **결정 이유**: 레거시 계정이 패스키 금고로 이관을 마친 뒤에도 `generation = 0` 아바타가 남아 있으면 서버가 구형 키 경로로 접근할 수 있는 잔존 데이터가 된다. `cleanup()`에서 `generation = 0` 슬롯만 선택 삭제하고 `GET` 단계에서도 세대 일치를 강제해 구세대 노출을 차단하면서도, 새 세대(`generation >= 1`)로 이미 재봉인된 아바타는 보존했다.

### 4.4 레거시 아바타 클라이언트 암호 위생 강화
- **변경 명세 ([lib/avatar.ts](../lib/avatar.ts))**:
  - `encryptLegacyAvatar()`와 `decryptLegacyAvatar()`에 `try ... finally { plain.fill(0) }`를 추가했다.
  - 복호화 시 `decodeBase64UrlCanonical()`로 Base64URL 패딩 비트(non-zero unused bits)와 길이를 엄격 검증하도록 보강했다.
- **결정 이유**: [docs/envelopes.md](envelopes.md)가 요구하는 메모리 잔존 평문 최소화 및 비정규 인코딩 거부 규칙을 Envelope v2 경로와 레거시 아바타 경로에 동일하게 적용하기 위해서다.

### 4.5 핵심 정책 판단: 수사기관 요청 · 범법 · 위기신호 시 서버 백도어 도입 여부
- **결론**: **서버·운영자·수사기관용 복호화 백도어(또는 키 에스크로)는 두지 않는다.**
- **결정 이유**:
  - "서버 운영자도 알 수 없게"와 "특수 상황 시 서버가 열 수 있게"는 암호학적으로 양립할 수 없다. 어떤 형태든 서버 측 복호화 경로(마스터 키, 키 에스크로, 분할 수탁 키)가 존재하면 그 열쇠는 운영자·내부자·침해 공격자 모두에게 전체 이용자 기록을 여는 단일 실패점이 된다.
  - 아듀 2026은 `/security`, `/security/math`, `/privacy`에서 서버가 원문을 열 수 없음을 공개 보증하고 있어, 예외 복호화 경로를 추가하면 공개 고지 위반과 신뢰 붕괴로 이어진다.
  - 따라서 Signal · WhatsApp · Apple ADP · Proton과 동일한 글로벌 E2EE 표준 모델을 채택해, **암호화를 훼손하지 않는 4가지 합법적·실질적 대응 체계**를 코드와 UI에 반영했다.

| 대응 상황 | 채택한 E2EE 비훼손 대응 | 반영 위치 |
| --- | --- | --- |
| **수사기관 적법 영장** | 보유하지 않은 복호화 키는 제출 불가함을 투명하게 고지하고, 적법한 법원 영장 제시 시 서버가 실제 보유한 최소 비내용 정보(계정 식별자 해시, 공유 링크 식별자, 복호화 불가 암호문 원형)만 제출 가능 | [app/privacy/page.tsx](../app/privacy/page.tsx) 제4조, [docs/security.md](security.md) |
| **불법·유해 공유 링크 유포** | 신고·법적 명령 확인 시 문제가 된 `share:<id>` 암호문만 즉시 삭제·차단(타 이용자 금고 비접근) | [app/privacy/page.tsx](../app/privacy/page.tsx), [app/help/page.tsx](../app/help/page.tsx) |
| **악성·협박·범법 편지 수신** | 수신자가 본인 기기에서 복호화한 뒤 `/export`로 내보내 수사기관에 직접 증거 제출 | [app/help/page.tsx](../app/help/page.tsx) |
| **자해·자살 등 위기신호** | 서버의 본문 감시·스캔 없이 공적 24시간 위기 상담 채널(`109` 자살예방 상담전화, `1577-0199` 정신건강 상담전화, `1388` 청소년 전화, `112`/`119`)을 상시 배치 | [app/help/page.tsx](../app/help/page.tsx) |

---

## 5. 검증·배포 일지 (로컬 · GitHub · Cloudflare 운영)

### 5.1 로컬 자동 검증 결과
실행 명령:
```bash
node scripts/security-preflight.mjs && npm test && npm run typecheck && npm run build && npm run worker && node scripts/deploy.mjs --check
```
- `scripts/security-preflight.mjs`: **PASS** (시크릿 혼입, 응답 헤더, DOM XSS 싱크 이상 없음)
- `npm test`: **124 / 124 PASS** (`0 fail`, `0 skipped` — [tests/avatar-security.test.ts](../tests/avatar-security.test.ts)의 4KB 버킷 패딩·평문 메타데이터 `400` 거부·구세대 미반환·`avatar-retire-legacy` 검증 및 [tests/vault.test.ts](../tests/vault.test.ts)의 `openid` 단독 스코프 검증 포함)
- `npm run typecheck`: **PASS** (`tsc --noEmit`)
- `npm run build`: **PASS** (`16/16` 정적 페이지 생성)
- `npm run worker`: **PASS** (`dist/worker.mjs 772.5kb`)
- `node scripts/deploy.mjs --check`: **PASS** (`139 assets`)

### 5.2 GitHub 워크플로 기록
- **이슈**: [#9](https://github.com/hslcrb/adieu2026/issues/9) (`CLOSED`)
- **PR**: [#10](https://github.com/hslcrb/adieu2026/pull/10) (`MERGED`, 브랜치 `fix/e2ee-audit-zero-metadata-hardening` 삭제)
- **커밋 이력**:
  - `2132a10` `security(e2ee): enforce zero-metadata avatar_box, 4KB padding, legacy retirement, and openid-only scope`
  - `80307bb` `test(security): cover zero-metadata avatar storage, 4KB padding, legacy retirement, and openid scope`
  - `8312e93` `docs(security): document E2EE audit, zero-backdoor policy, lawful request handling, and crisis helplines`
  - `60617d4` `Merge pull request #10 from hslcrb/fix/e2ee-audit-zero-metadata-hardening`

### 5.3 Cloudflare 운영 배포 및 라이브 프로브 결과 (`https://adieu2026.rhee.life`)
- **Workers Builds**: `Workers Builds: adieu2026` — `completed / success` (Build ID `c5f8defa-c81c-43e8-a00c-98516ac016b1`, Deployment `c1a09d8c-7a02-4d52-85a5-2380a330850a`, 100% 트래픽)
- **`/build-info.json`**: `commit: 60617d469b494c06253e0309e12327549ecfd067` 일치 확인
- **`POST /api/auth/google/start`**: 반환 URL 검증 결과 `host: accounts.google.com`, `scope: ['openid']`, `has_pkce: True` (`email` 스코프 완전 제거 확인)
- **`GET /api/avatar`**: 미인증 요청 `HTTP 401`, `Sec-Fetch-Site: same-site` 요청 `HTTP 403` 확인
- **`/privacy` · `/help`**: `HTTP/2 200`, 보안 헤더(`strict-transport-security`, `cross-origin-opener-policy`, `cross-origin-resource-policy`, `origin-agent-cluster`, `x-content-type-options`, `x-frame-options`, `x-permitted-cross-domain-policies`) 및 신규 안내 문구(`영장`, `4KB`, `openid`, `109`, `1577-0199`, `1388`, `112`, `119`) 반영 확인
- **Worker 바인딩 보존**: `@cloudflare` MCP 확인 결과 7개 바인딩(`API_LIMIT`, `ASSETS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SHELL_CSP`, `VAULT`, `VAULT_WRAPPING_KEY`) 100% 유지

---

## 6. 정직하게 남겨 둔 구조적 한계

1. **전환 전 `legacy` 보관함**: 사용자가 패스키 금고(`sealed`)로 전환하기 전까지는 기존 `VAULT_WRAPPING_KEY` 기반 보호 모델이 유지된다(신규 가입자는 100% `sealed` 패스키 금고만 생성).
2. **예약 편지 배달 시각 집행**: 편지 본문은 수신자 공개키(P-256 ECDH)로 종단간 암호화되지만, 도착 시각 집행 자체는 서버 시계에 의존한다.
3. **클라이언트 종단 침해 및 동일 출처 배포 신뢰**: 웹 기반 E2EE는 브라우저 자체가 침해되거나 변조된 JS가 배포되는 상황까지 막을 수 없으므로, `/build-info.json` 해시 대조와 공개 소스 검증으로 보완한다.
4. **네트워크 계층 비내용 메타데이터**: HTTPS 서버 특성상 접속 IP, 요청 시각, 암호문 존재 여부는 통신 경로상 완전히 0으로 만들 수 없다.
5. **내보내기 파일 암호화 미적용**: `/export`의 PDF/HTML/ZIP은 평문 파일로 생성되며, 선택형 비밀번호 ZIP 암호화는 향후 과제로 남긴다.
