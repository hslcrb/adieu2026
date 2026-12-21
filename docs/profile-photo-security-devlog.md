# 프로필 사진 암호화 백엔드 설계 및 전 계층 보안 강화 개발기 (추론·판단 기록)

이 문서는 Adieu 2026에 **전용 프로필 사진 업로드 백엔드·프런트엔드(TS/TSX)** 를 구축하고 **Cloudflare Edge → Worker API → HTTP 헤더 → 클라이언트 이미지 파이프라인 → 빌드 프리플라이트** 전 계층의 보안을 강화하면서 거친 **모든 추론, 대안 비교, 위협 모델링, 트레이드오프 판단 과정**을 기록한다.

---

## 1. 출발점: 기존 구조 진단과 숨은 문제 발견

코드를 전수 점검하자 두 가지 명확한 구조적 공백이 드러났다.

1. **프로필 사진의 부재**:
   - [components/MiniHome.tsx](../components/MiniHome.tsx)와 [components/Feed.tsx](../components/Feed.tsx)가 전용 프로필 사진 대신 사진첩 첫 번째 사진(`diary.photos[0]`)을 그대로 재사용하고 있었다.
   - 미니홈피 프로필 편집 탭에도 사진 업로드 수단이 없었고, 사진첩 공유(`sharePhotos`)를 끄면 공유된 미니홈피에서 프로필 사진까지 함께 사라지는 문제가 있었다.
2. **전 계층 보안 점검에서 발견한 실제 공백 5가지**:
   - **동일 루트 도메인(`*.rhee.life`) 타 서브도메인 공격 표면**: `@cloudflare` MCP로 `rhee.life` 존을 확인한 결과 같은 루트 도메인 아래 **120개 이상의 별도 서브도메인(Pages/Vercel/Workers)** 이 공존하고 있었다. 기존 [worker/api.ts](../worker/api.ts)는 `Sec-Fetch-Site === 'cross-site'`만 거부해, 타 서브도메인에서 발생하는 `Sec-Fetch-Site: same-site` 요청과 `<img src="/api/...">` 같은 `Sec-Fetch-Dest` 오용을 명시적으로 차단하지 못했다.
   - **Cloudflare Edge TLS/HTTPS 설정**: `rhee.life` 존의 `min_tls_version`이 `1.0`, `always_use_https`가 `off`, 엣지 `strict_transport_security`가 비활성 상태였다.
   - **이미지 업로드 검증의 MIME 의존**: 기존 [lib/diary.ts](../lib/diary.ts)의 `shrink()`는 브라우저가 보고한 `file.type`만 검사해 실제 바이너리 매직바이트 위조나 초고해상도 픽셀 폭탄(Decompression Bomb)을 사전 차단하지 못했다.
   - **브라우저 프로세스 격리 헤더 누락**: `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `X-Permitted-Cross-Domain-Policies`, `Origin-Agent-Cluster`가 문서/API 공통 정책에 빠져 있었다.
   - **JSON 파싱·콜백 Rate Limit·정적 XSS 싱크 감시 공백**: `Content-Length` 비정규 문자열(`-1`, `abc`), JSON 프로토타입 오염 키(`__proto__`, `constructor`, `prototype`), `GET /api/auth/google/callback` Rate Limit 미적용, 소스 코드 내 DOM XSS 싱크(`eval`, `innerHTML` 등) 정적 검사 부재.

---

## 2. 아키텍처 대안 비교와 최종 선택 (추론 과정)

프로필 사진 백엔드를 어떻게 설계할지 세 가지 대안을 놓고 비교했다.

| 대안 | 구조 | 장점 | 기각/채택 판단 |
| --- | --- | --- | --- |
| **대안 A: 평문 R2/DO 업로드** | `POST /api/avatar`로 원본 WebP/JPEG를 서버에 평문 저장하고 공개 URL 발급 | 구현이 단순하고 브라우저 캐시 활용 쉬움 | **기각.** 얼굴 사진은 민감한 개인정보인데 서버가 평문을 보유하면 Adieu 2026의 **Zero-Knowledge E2EE 불변 원칙**("서버는 사용자 사진 원문을 보지 않는다")이 깨진다. 공개 URL 유출·열거 위험과 신규 R2 바인딩 관리 부담도 생긴다. |
| **대안 B: 기존 `diary` JSON 내부 포함** | `diary.avatar` 필드를 추가해 기존 1.4MB 보관함 문서에 함께 암호화 | 새 API가 필요 없음 | **기각.** 1.4MB 예산이 사진첩 4장과 회고·달력에 이미 빠듯하다. 또한 글자 하나를 고칠 때마다(350ms 자동저장) 프로필 사진 전체가 매번 재암호화·재전송되고, 다이어리 편집과 아바타 업로드가 서로 `409` 충돌을 유발한다. |
| **대안 C: 전용 암호화 `/api/avatar` + 독립 DO 슬롯 (`avatar:<id>`)** | 전용 백엔드 [worker/avatar-api.ts](../worker/avatar-api.ts) + 기존 `VAULT` DO 네임스페이스의 독립 인스턴스 `avatar:<vaultId>` + Envelope v2 Record Type 6 | Zero-Knowledge E2EE 100% 유지, 다이어리 자동저장과 완전 분리, 신규 Cloudflare 바인딩/마이그레이션 불필요, 계정 삭제 시 원자적 파기 가능 | **채택.** |

### 세부 설계에서 내린 핵심 판단들

1. **왜 새 Durable Object 클래스를 만들지 않고 `avatar:<vaultId>` 오브젝트를 썼는가?**
   - Cloudflare Workers에서 새 DO 클래스를 추가하면 SQLite 마이그레이션 태그(`v2`)를 운영 Worker에 적용해야 하고 롤백 경계가 복잡해진다.
   - 기존 `VaultStorage`는 이미 `vault:<id>`, `member:<id>`, `keyring:<id>`, `share:<id>`처럼 **접두사 도메인 분리 인스턴스** 패턴을 쓰고 있다. `avatar:<vaultId>` 오브젝트에 `STRICT` 스키마 테이블(`avatar`)을 두고 `runStorage()`의 `transactionSync` 안에서 실행하면 **무중단 배포 + 단일 스레드 원자적 CAS + 기존 테스트 목과 100% 호환**을 동시에 얻는다.

2. **왜 `lib/envelopes.ts`에 전용 Record Type `6` (`"avatar"`)을 신설했는가?**
   - 기존 `diary`(type 3)와 같은 키/AAD를 공유하면, 악의적인 서버나 중간 변조가 다이어리 암호문을 아바타 슬롯에 끼워 넣는 **교차 레코드 치환 공격(Cross-Record Substitution)** 이 이론적으로 가능해진다.
   - `record: "avatar"`를 타입 번호 `6`과 전용 AAD 튜플 `["adieu", 2, "data", vault, generation, 6, "avatar", version, salt]`로 분리하고, 평문 상한도 다이어리(1.4MB)보다 엄격한 **180KB** 로 묶었다.

3. **왜 `sealed`(v2 패스키)와 `legacy`(v1 Google) 인증을 다르게 검증하는가?**
   - `sealed` 계정은 `activeSession` + `hasAccess`로 세션 쿠키와 `X-Adieu-Unlock` 해시(잠금 해제된 VMK 세대)를 검증하고, 업로드 요청의 `generation`이 현재 세대와 정확히 일치할 때만 수락한다.
   - `legacy` 계정은 세션 쿠키만으로는 부족하므로 `/api/vault`와 동일하게 `Authorization: Bearer <vaultToken>`에서 도출한 소유자 ID(`ownedId === session.id`)를 이중 검증하고, 암호화 키는 `HKDF(root, "key/avatar")`로 다이어리 키(`key/vault`)와 도메인 분리했다.
   - `setup` 상태(아직 패스키 금고 초기화 전)는 아바타 업로드를 `403`으로 차단해 미완성 계정에 고아 데이터가 남지 않게 했다.

4. **왜 VMK 키 회전(`rotate`)과 레거시 이관(`migrate`) 시 아바타를 자동 재봉인하는가?**
   - 아바타가 `generation = 1` 키로 봉인되어 있을 때 사용자가 패스키 마스터 키를 `generation = 2`로 회전하면, 기존 아바타 암호문은 의도적으로 복호화 불가능해진다.
   - 이를 방치하면 키 회전 직후 프로필 사진이 갑자기 사라지는 UX 장애가 생긴다. 따라서 [lib/memory.ts](../lib/memory.ts)의 `enroll()`이 `migrate`/`rotate` 커밋 직전에 현재 아바타를 메모리로 읽고, 새 세대 활성화 직후 새 VMK로 즉시 재암호화해 `PUT /api/avatar`로 갱신하도록 설계했다.

5. **왜 공유 미니홈피의 프로필 사진은 `shareAvatar` 명시적 opt-in + 재업로드 시 자동 해제인가?**
   - 기존 사진첩의 불변 원칙("과거의 공유 동의가 새로 올린 사진에 소급 적용되지 않는다")을 프로필 사진에도 똑같이 적용했다.
   - [lib/diary.ts](../lib/diary.ts)의 `Visibility.shareAvatar`는 기본 `false`이며, 사용자가 미니홈피 공유 화면에서 **"프로필 사진 포함"** 을 직접 체크해야만 공유 스냅샷(`PageData.avatar`)에 포함된다. 또한 새 프로필 사진을 올리거나 삭제하면 [components/Adieu.tsx](../components/Adieu.tsx)가 `shareAvatar`를 즉시 `false`로 되돌린다.
   - 공유 링크의 평문 노출 없이 기존 `#key` E2EE 공유 문서 안에 포함되므로 별도의 비인증 공개 아바타 엔드포인트를 열지 않아도 친구 미니홈피(`/home/<id>#<key>`)에서 프로필 사진이 안전하게 복호화된다.

6. **왜 계정 삭제(`purgeRelated`)에 `avatar:<id>` 파기를 반드시 묶었는가?**
   - 개인정보 삭제 요청 시 `vault`, `keyring`, `share`만 지우고 `avatar`가 남으면 잔존 데이터 위반이 된다.
   - [worker/auth.ts](../worker/auth.ts)의 `purgeRelated()`에 `ns.getByName("avatar:" + id).execute({ op: "purge" })`를 추가해 즉시 삭제와 Durable Object 알람 재시도(`retryConfirmedRemoval`) 모두에서 아바타가 끝까지 파기되도록 보장했다.

---

## 3. 이미지 업로드 위협 모델과 방어 파이프라인 ([lib/image-security.ts](../lib/image-security.ts))

브라우저에서 선택된 파일은 모두 신뢰할 수 없는 입력으로 간주하고 4단계 검증을 거친다.

1. **입력 크기 + 매직바이트 시그니처 스니핑 (`sniffImageMime`)**:
   - 파일 앞 64바이트를 읽어 실제 바이너리 헤더가 JPEG(`FF D8 FF`), PNG(`89 50 4E 47 0D 0A 1A 0A`), WebP(`RIFF....WEBP`), AVIF(`ftyp` + `avif`/`avis`/`mif1`)인지 판별한다.
   - 확장자를 `.jpg`로 바꾼 SVG(`<svg>`), HTML(`<!DOCTYPE html>`), GIF, PDF 등은 디코더에 넘기기도 전에 즉시 거부한다.
2. **픽셀 폭탄 차단 (`validateImageDimensions`)**:
   - `createImageBitmap` 직후 가로·세로 각 `10,000px` 초과 또는 총 픽셀 수 `25,000,000`(2,500만 화소) 초과 시 즉시 해제·거부해 메모리 고갈(DoS)을 막는다.
3. **정사각 크롭 + 캔버스 재인코딩 (EXIF·GPS·폴리글랏 제거)**:
   - 프로필 사진은 중앙 정사각 크롭 후 `384 → 320 → 256 → 192px` 단계로 축소해 새 `<canvas>`에 다시 그린 뒤 `image/webp`(미지원 시 `image/jpeg`)로 재인코딩한다.
   - 이 과정에서 사진에 숨어 있던 **EXIF GPS 좌표, 촬영 기기 정보, ICC 취약 페이로드, 파일 끝 폴리글랏 스크립트가 물리적으로 제거**된다.
   - 기존 사진첩의 `shrink()` 역시 같은 [lib/image-security.ts](../lib/image-security.ts) 파이프라인을 사용하도록 통합해 앱 전체의 이미지 업로드를 함께 강화했다.
4. **출력 Data URL 서명 재검증 (`validateSafeImageDataUrl`)**:
   - 인코딩된 `data:image/(webp|jpeg);base64,...` 문자열의 앞 24자(18바이트)를 다시 디코딩해 실제 출력 바이트 서명이 선언된 MIME과 일치하는지 최종 확인한 뒤 암호화·업로드한다.

---

## 4. 전 계층 보안 강화 상세 판단

### 4.1 Cloudflare Edge (`rhee.life` 존 — `@cloudflare` MCP 적용)
| 설정 | 변경 전 | 변경 후 | 판단 근거 |
| --- | --- | --- | --- |
| `min_tls_version` | `1.0` | **`1.2`** | RFC 8996 폐기 프로토콜(TLS 1.0/1.1) 및 약한 암호군 차단 |
| `always_use_https` | `off` | **`on`** | 엣지에서 평문 HTTP 요청을 즉시 HTTPS 301 리디렉션 |
| `strict_transport_security` | `disabled` | **`enabled` (`max_age=31536000`, `nosniff=true`, `include_subdomains=false`)** | `rhee.life` 아래 120+ 타 서브도메인과의 호환성 위험을 피하면서도 엣지 HSTS 및 MIME 스니핑 방어 활성화 |

### 4.2 Worker API 경계 방어 ([worker/api.ts](../worker/api.ts), [worker/memory-api.ts](../worker/memory-api.ts), [worker/avatar-api.ts](../worker/avatar-api.ts))
- **`Sec-Fetch-Site` 동일 출처 강제**: 비콜백 `/api/*` 요청에서 `Sec-Fetch-Site`가 존재하면서 `same-origin`이 아닌 경우(`cross-site`뿐 아니라 **`same-site` 타 서브도메인 포함**) 모두 `403` 차단. 120개 이상의 `*.rhee.life` 서브도메인이 존재하는 실제 인프라 환경을 반영한 핵심 방어다.
- **`Sec-Fetch-Dest` 화이트리스트 차단**: `document`, `iframe`, `script`, `image`, `style`, `embed`, `object`, `audio`, `video`, `track`, `font` 목적지의 API 호출을 `403`으로 차단해 `<img src="/api/...">`나 최상위 내비게이션 기반 CSRF/정보 유출 경로를 봉쇄했다.
- **엄격한 스트림·JSON 파싱**: `Content-Type` 대소문자·공백 정규화, `Content-Length` 정수 정규식(`/^\d+$/`) 검증, `TextDecoder('utf-8', { fatal: true })`, 재귀적 프로토타입 오염 키(`__proto__`, `constructor`, `prototype`) 차단.
- **OAuth 콜백 Rate Limit 확대**: 기존 비-GET 요청에만 적용되던 `API_LIMIT`을 `GET /api/auth/google/callback`에도 별도 스코프 키(`cb:<ip>`)로 적용해 콜백 플러딩을 완화했다.

### 4.3 브라우저 격리 헤더 & 정적 보안 프리플라이트
- [public/_headers](../public/_headers)와 [worker/web-security.ts](../worker/web-security.ts)에 `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster: ?1`을 추가하고, [scripts/security.mjs](../scripts/security.mjs)의 `generateHeaders()`가 이 4개 헤더 누락 시 빌드를 실패시키도록 CI 불변식을 걸었다.
- [scripts/security-preflight.mjs](../scripts/security-preflight.mjs)에 `checkSinks()`를 추가해 앱 소스 전체에서 `eval(`, `new Function(`, `.innerHTML =`, `.outerHTML =`, `document.write(`, `javascript:` URL 도입을 정적 차단한다.

---

## 5. 자동 검증 결과와 의식적으로 남긴 한계

- **자동 검증**: [tests/avatar-security.test.ts](../tests/avatar-security.test.ts)에 7개 통합·단위 테스트 시나리오(매직바이트·픽셀폭탄·스푸핑 Data URL·Envelope Type 6 도메인 분리·`/api/avatar` 인증/CAS/멱등 재시도/오류 거부/계정 삭제 파기·`Sec-Fetch-Site: same-site` & `Sec-Fetch-Dest` 차단·콜백 Rate Limit·COOP/CORP/OAC 헤더·DOM XSS 싱크 차단)를 추가해 전체 **123/123 테스트**, `security-preflight`, `typecheck`, `next build`, `worker`, `deploy.mjs --check` 통과를 확인했다.
- **정직한 보안 한계 (알고 수용한 트레이드오프)**:
  1. **동일 출처 XSS 및 기기 침해**: 클라이언트 E2EE 구조상 브라우저 세션 자체가 침해되면 메모리에 복호화된 아바타도 노출된다(이는 엄격한 CSP 해시·COOP/CORP·정적 싱크 차단으로 예방한다).
  2. **키 회전 직후 네트워크 단절**: `rotate` 커밋 직후 아바타 재봉인 요청이 네트워크 단절로 실패하면 새 세대에서 기존 아바타는 복호화 불가로 취급되어 빈 슬롯(사진첩 첫 장 폴백)으로 표시되며, 사용자가 새 프로필 사진을 다시 올리면 즉시 복구된다. (키 회전 원자성을 아바타 실패 때문에 깨뜨리지 않기 위한 의도적 트레이드오프다.)
  3. **클라우드플레어 `include_subdomains: false`**: `rhee.life`의 다른 서브도메인 120여 개의 HTTPS 구성을 일괄 강제하지 않기 위해 존 레벨 HSTS에서 서브도메인 포함을 껐고, `adieu2026.rhee.life` 자체는 Worker 헤더와 Always Use HTTPS로 보호한다.
