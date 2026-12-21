# Cloudflare 배포 안내

운영 대상은 `main`에서 Workers Builds를 통과한 버전이다. [공개된 빌드 정보](https://adieu2026.rhee.life/build-info.json)와 [검증 기록](security-reform-evidence.md)을 대조한다. 기존 계정은 직접 전환을 선택하고 검증을 마친 뒤에만 새 보호 방식을 사용한다.

### 보존하는 기기 시험 페이지

[기억의 열쇠 호환성 시험](https://adieu2026-key-check.dlghtp581.workers.dev/)은 별도 Worker `adieu2026-key-check`와 전용 출처를 계속 사용한다. 일회성 프리뷰 정리 대상에서 제외한다. 주소가 바뀌면 이전에 만든 시험용 패스키를 대조할 수 없다. 이 Worker를 앱, OAuth 또는 다른 프리뷰의 배포 대상으로 재사용하지 않는다. 운영 앱의 배포와 롤백은 시험 페이지에 영향을 주지 않는다.

시험 페이지의 원본은 `preview/`에 있다. `node scripts/build-key-check.mjs`로 `dist/key-check.mjs`를 만든다. 별도 정적 Worker로만 배포하며 바인딩은 비워 둔다. 업데이트 후 실주소의 HTML, JS, CSS, 아이콘과 매니페스트를 로컬 산출물과 비교하고, 데이터 요청 차단과 두 기기의 기존 시험 키 재현을 확인한다. 기존 PRF 입력이나 비교 형식을 바꾸면 이전 결과와 호환되지 않는다.

## 배포 대상

| 구분 | 운영 | 공개 프리뷰 |
| --- | --- | --- |
| Worker | `adieu2026` | `adieu2026-preview` |
| 브랜치 | `main` | 검토한 `main` 외 브랜치 |
| 내용 | 정적 화면, API, 공유 경로, SQLite Durable Objects | 공개 정적 화면과 제한 경로를 차단하는 별도 Worker |
| 업로드 자격 증명 | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | 별도 계정의 `ADIEU_PREVIEW_ACCOUNT_ID`, `ADIEU_PREVIEW_API_TOKEN` |
| 도메인 | `adieu2026.rhee.life` | 운영 도메인과 OAuth 콜백을 연결하지 않음 |

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)에서 `hslcrb/adieu2026` 저장소와 연결한 트리거를 확인한다. 운영 권한은 대상 계정에 한정한다. 승인되지 않은 브랜치나 외부 기여의 코드는 토큰 없이 검사만 한다. 업로드할 때 운영과 프리뷰 자격 증명이 함께 있으면 배포 도구가 중단된다. 빌드 시스템이 운영 토큰을 자동 주입한다면 프리뷰를 격리할 수 있는 별도 환경을 먼저 준비한다.

## 로컬에서 검사하기

Node.js 24와 npm이 있는 환경에서 저장소 루트를 작업 디렉터리로 사용한다. 실제 계정과 비밀값은 필요 없다. 단계가 실패하면 다음 명령을 실행하기 전에 문제를 해결한다.

```sh
npm ci
node scripts/security-preflight.mjs
npm test
npm run typecheck
npm run build
npm run worker
node scripts/deploy.mjs --check
```

`security-preflight.mjs`는 잠금 파일의 의존성 출처와 무결성 정보, 소스의 비밀값 패턴을 검사한다. `deploy.mjs --check`는 사전 검사를 반복하고 `out/`과 `dist/worker.mjs`를 읽어 업로드용 헤더, 정적 파일 목록과 공개 빌드 정보를 메모리에서 구성한다. 프리뷰 검사도 두 산출물이 필요하다. 아래 두 명령은 배포 요청을 보내지 않는다.

```sh
node scripts/security-preflight.mjs --preview
node scripts/deploy.mjs --check --preview
```

패스키 검증, 암호문 형식, 배포 정책만 확인하려면 의존성을 설치한 뒤 다음 명령을 실행한다.

```sh
node --import tsx --test tests/webauthn.test.ts tests/envelopes.test.ts tests/build-security.test.ts
```

`npm run dev`는 Next.js 화면을 확인하는 용도다. Worker API와 SQLite를 실행하지 않는다. 로그인과 저장을 함께 시험할 때는 격리된 로컬 workerd에 `VaultStorage`를 SQLite 클래스로 연결한다. [패스키 검증 기록](webauthn-devlog.md)에서는 테스트용 RSA 공개키와 서명된 응답을 사용했고 Google과 운영 서버에 접속하지 않았다. 실제 브라우저 시험과 자동 단위 시험의 범위는 서로 다르다.

## Workers Builds 명령

루트에서 잠금 파일에 따라 패키지를 설치한 뒤 운영 빌드 명령을 아래처럼 설정한다. `&&`로 연결하면 앞 단계가 실패할 때 배포용 산출물을 만들거나 검사하는 다음 단계를 건너뛴다.

```sh
node scripts/security-preflight.mjs && npm test && npm run typecheck && npm run build && npm run worker && node scripts/deploy.mjs --check
```

운영 배포 명령은 `node scripts/deploy.mjs`다. 실제 업로드에는 `WORKERS_CI=1`과 유효한 `WORKERS_CI_COMMIT_SHA`, `WORKERS_CI_BUILD_UUID`, `WORKERS_CI_BRANCH`가 필요하다. 로컬 업로드를 위해 이 값을 임의로 만들지 않는다. 배포 권한 관리와 브랜치 검토도 필요하다. 환경 변수 검사만으로 소스의 출처를 증명할 수는 없다.

공개 프리뷰의 빌드 명령에는 검사 두 곳에 모두 `--preview`를 붙인다.

```sh
node scripts/security-preflight.mjs --preview && npm test && npm run typecheck && npm run build && npm run worker && node scripts/deploy.mjs --check --preview
```

검토한 프리뷰를 실제로 공개할 때의 배포 명령은 `node scripts/deploy.mjs --preview`다. 이 대상은 `/api/*`, `/home/*`, `/result/*`에 404를 반환한다. 로그인과 패스키 등록, 편지와 공유 링크 시험은 공개 프리뷰에서 진행할 수 없다. 검색 색인 제외 설정은 접근을 차단하지 않으므로 공개할 수 있는 자료만 넣는다.

## Worker 런타임과 로그인

아듀 2026은 **Google · 카카오 · GitHub · 이메일(Resend OTP)** 네 가지 로그인 수단을 지원한다. 필요한 공급자만 선택해 등록할 수 있으며, 각 플랫폼 공식 문서 대조 결과와 에러 코드별 장애 진단은 [멀티 인증 개발기 및 공식 문서 기반 운영자 설정 안내](multi-auth-devlog.md)를 참고한다.

| 플랫폼 | 리디렉션 URI / 사전 설정 | 일반 변수 (Text) | 암호화 Secret |
| --- | --- | --- | --- |
| **Google** | `https://adieu2026.rhee.life/api/auth/google/callback` (`Audience`: **In production**) | `GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_SECRET` |
| **카카오** | `https://adieu2026.rhee.life/api/auth/kakao/callback` (로그인 ON · Web 도메인 등록) | `KAKAO_CLIENT_ID` *(REST API 키)* | `KAKAO_CLIENT_SECRET` *(신규 키 기본 ON — 필수)* |
| **GitHub** | `https://adieu2026.rhee.life/api/auth/github/callback` (OAuth App · `read:user` · 와일드카드 OFF) | `GITHUB_CLIENT_ID` | `GITHUB_CLIENT_SECRET` |
| **이메일 (Resend)** | Cloudflare DNS SPF/DKIM 검증 완료 (CNAME은 **DNS only 회색 구름**) | `EMAIL_FROM` *(선택, 기본 `Adieu 2026 <noreply@adieu2026.rhee.life>`)* | `RESEND_API_KEY` *(Sending access)* |

1. **Google Auth Platform**: [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients)에 웹 클라이언트 콜백 URI를 등록하고 `Branding`(홈페이지, `/privacy`, `/terms`)과 `Audience`의 **In production** 게시 상태를 확인한다(범위: `openid email`).
2. **Kakao Developers**: [내 애플리케이션](https://developers.kakao.com/console/app)의 **`[앱] > [플랫폼 키] > [REST API 키]`** 에서 REST API 키(`KAKAO_CLIENT_ID`)와 기본 활성화된 **Client Secret**(`KAKAO_CLIENT_SECRET`)을 복사하고, `[플랫폼 키] > [Web]`에 `https://adieu2026.rhee.life`, `[카카오 로그인] > [일반]` 활성화 ON 및 Redirect URI를 등록한다.
3. **GitHub OAuth Apps**: [Developer settings → OAuth Apps](https://github.com/settings/developers)에서 새 앱을 만들고 Homepage URL(`https://adieu2026.rhee.life`)과 정확한 Callback URL(와일드카드 비활성화 권장)을 입력한 뒤 `GITHUB_CLIENT_ID`와 `GITHUB_CLIENT_SECRET`을 발급받는다.
4. **Resend (이메일 로그인)**: [Resend Domains](https://resend.com/domains)에서 `Sign in to Cloudflare` 자동 설정 또는 수동 DNS(MX/TXT SPF/TXT DKIM, CNAME 사용 시 반드시 **DNS only 회색 구름**)로 도메인을 검증한 뒤 `Sending access` 전용 API 키를 `RESEND_API_KEY`로, 발신 주소를 `EMAIL_FROM`으로 등록한다(무료 플랜 월 3,000통 · 일 100통 00:00 UTC 초기화 · 초당 10 req/s).
5. **Cloudflare Workers 등록 (빌드 변수와 런타임 변수 구분)**: 운영 Worker의 **`Settings → Variables and Secrets`** (런타임 전용, `Settings → Build → Build variables and secrets`가 아님!)에서 [설정 예시](../.env.example)에 맞춰 일반 변수(Text)와 [Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)를 구분해 등록한다. 런타임 비밀값을 빌드 변수나 `NEXT_PUBLIC_` 변수로 복사하지 않는다(`scripts/security-preflight.mjs`가 차단한다).
6. **기존 `VAULT_WRAPPING_KEY` 보존**: 이전 방식 계정이 남아 있으면 기존 `VAULT_WRAPPING_KEY`(64자리 16진수)를 그대로 유지한다. 덮어쓰면 이전 기록의 열쇠를 풀 수 없다. 새 패스키 금고는 이 값을 쓰지 않는다.
7. **배포 후 점검**: `GET /api/auth/status`의 `providers` 객체(`google`, `kakao`, `github`, `email`)가 설정한 공급자마다 `true`인지 확인하고, 각 공급자로 실제 로그인·패스키 등록·재열기를 시험한다. G04는 클라이언트 ID/Secret(또는 카카오 `KOE010`)·콜백 URI 불일치, G07은 ID 토큰 검증 실패다. 인증 주소·응답 원문·쿠키·이메일 원문은 로그로 수집하지 않는다.

운영 Worker는 정적 파일에 `ASSETS`, SQLite에 `VAULT`, 요청 제한에 `API_LIMIT`을 쓴다. 배포 도구가 생성하는 `SHELL_CSP`와 문서별 헤더가 있어야 Next.js 스크립트를 올바르게 허용한다. `out/_headers`만 다른 호스트로 복사하면 인라인 스크립트가 차단될 수 있다. 기존 운영 배포에서는 `keep_bindings`로 런타임 Secret과 일반 설정을 유지한다.

운영 Worker를 빈 계정에 처음 만들 때에만 Workers Builds 운영 배포 명령에 `--first`를 추가한다. 이때 `v1` 마이그레이션이 SQLite 기반 `VaultStorage`를 만든다. 기존 Worker 업데이트에는 사용하지 않는다. [사용자 지정 도메인](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)은 별도로 연결한다. 업로드 스크립트가 DNS 레코드를 교체하지 않는다.

## 패스키 전환과 배포 후 확인

- 새 계정은 Google 인증 후 `setup` 상태에서 시작한다. PRF를 지원하는 패스키를 등록하고 같은 패스키로 두 번 확인해 임시 사본을 여는 데 성공해야 `sealed`로 바뀐다. Google 인증만으로 새 금고가 열리지 않는지 점검한다.
- 기존 `legacy` 계정은 자동 전환하지 않는다. **내 계정 → 기억의 열쇠로 전환 → 동의하고 기록 옮기기**에서 사용자가 시작한다. 시험용 계정으로 이관 취소·재시도와 전환 후 다시 열기를 확인한다. 기존 공유 링크, 사진, 달력, 받은 편지와 예약 편지도 대조한다.
- 이전 열쇠 정리 상태가 남아 있으면 다음 상태 조회에서 정리를 다시 시도한다. 전환을 마친 계정은 과거 서버 관리형 키 반환 경로를 다시 활성화하지 않는다. 전환 전 백업과 외부로 내보낸 사본의 보호 수준은 그대로다.
- 다른 기기와 패스키 제공자의 동기화는 별도로 시험한다. 패스키가 보여도 PRF가 재현된다는 보장은 없다. 추가 패스키와 선택형 복구 키로도 다시 열리는지 확인한다. 모든 복구 수단을 잃으면 운영자가 복원해 줄 수 없다.
- `/build-info.json`의 커밋, 빌드 UUID, 브랜치, 대상과 해시를 배포 이력과 대조한다. HTTPS 화면, CSP, API의 `no-store`, 로그아웃과 유휴 잠금, 서비스 워커 갱신도 확인한다. 무료 한도 소진이나 공유 네트워크에서의 요청 제한은 별도로 살핀다.

문제가 생기면 배포를 중지하고 마지막 검증 버전을 확인한다. 코드와 정적 파일을 되돌려도 계정의 암호문과 철회 상태까지 돌아가지는 않는다. 전환한 금고를 처리할 수 없는 이전 서버로 되돌리지 않는다. [운영 보안 점검](operations-security.md)과 [암호문 형식](envelopes.md)을 함께 확인한다.
