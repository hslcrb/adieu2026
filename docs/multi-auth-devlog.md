# 멀티 인증(카카오 · GitHub · 이메일 OTP · Google) 개발기 및 공식 문서 기반 운영자 설정 안내

기존 Google OAuth 2.0과 WebAuthn PRF 기반 종단간 암호화(E2EE) 보관함 구조를 그대로 유지하면서, **카카오 로그인**, **GitHub 로그인**, **이메일 인증 번호(Passwordless OTP) 로그인**을 안전하게 추가한 설계 기록, 각 플랫폼 **공식 문서 대조 감사 결과**, 그리고 **Cloudflare Workers 운영자 설정 절차**를 정리한다.

---

## 1. 아키텍처와 보안 설계

### 1.1 도메인 분리 식별자 해시로 기존 Google 계정과 완벽 격리
아듀 2026의 서버는 사용자의 이름, 프로필 사진, 이메일 원문, 외부 OAuth 액세스·리프레시 토큰을 저장하지 않는다. 로그인 직후 각 공급자의 고유 식별자만 조회해 도메인 분리된 SHA-256 해시로 익명화한 뒤 외부 토큰은 즉시 폐기한다.

| 공급자 | 식별자 원천 | 서버 저장 해시 입력 | 기존 호환성 |
| --- | --- | --- | --- |
| Google | OIDC `id_token`의 검증된 `sub` | `adieu/google/<sub>` | 100% 유지 (기존 보관함·레거시 이관 동일) |
| 카카오 | `GET https://kapi.kakao.com/v2/user/me`의 정수 `id` | `adieu/kakao/<id>` | 신규 `setup` → 패스키 `sealed` 금고 |
| GitHub | `GET https://api.github.com/user`의 정수 `id` | `adieu/github/<id>` | 신규 `setup` → 패스키 `sealed` 금고 |
| 이메일 | 정규화(`trim().toLowerCase()`)한 이메일 주소 | `adieu/email/<email>` | 신규 `setup` → 패스키 `sealed` 금고 |

- 서로 다른 공급자에서 우연히 같은 숫자 ID(예: 카카오 `99887766`, GitHub `99887766`)가 나와도 접두사 도메인이 다르므로 **완전히 별개의 보관함**에 연결된다.
- 모든 공급자는 인증 직후 10분 만료·1회용 티켓 쿠키(`__Host-adieu-google`)를 발급받고, `POST /api/auth/session`에서 원자적으로 소비한 뒤 30일 세션 쿠키(`__Host-adieu`)를 발급하는 동일한 보안 경계를 통과한다.

### 1.2 OAuth 2.0 PKCE & 리디렉션 차단 (`worker/kakao.ts`, `worker/github.ts`)
- **PKCE (`S256`) + State 검증**: 시작 요청(`POST /api/auth/{kakao|github}/start`)마다 32바이트 CSPRNG `state`, `verifier`, `nonce`와 공급자 태그를 `__Host-adieu-oauth` 쿠키(10분, `HttpOnly`, `Secure`, `SameSite=Lax`)에 저장한다. 콜백에서는 쿠키의 공급자 태그·`state`·유효시간을 모두 대조한다.
- **3xx 리디렉션 즉시 거부**: Cloudflare Workers 환경에서 토큰이나 시크릿이 다른 호스트로 전달되는 것을 막기 위해 모든 외부 토큰 교환 및 사용자 조회 요청에 `redirect: 'manual'`을 강제하고 3xx 응답 시 즉시 실패 처리한다.
- **클라이언트 출처 화이트리스트**: [account.ts](../lib/account.ts)의 `startOAuth()`는 서버가 반환한 인증 URL의 `origin`이 `https://accounts.google.com`, `https://kauth.kakao.com`, `https://github.com` 중 정확히 일치할 때만 브라우저를 이동시킨다.

### 1.3 비밀번호 없는 이메일 6자리 OTP (`worker/email.ts`, `worker/auth.ts`)
비밀번호를 서버에 저장하지 않고도 안전하게 이메일로 로그인할 수 있도록 6자리 일회용 인증 번호 방식을 채택했다.
1. `POST /api/auth/email/start`: 이메일 형식 검증 및 소문자 정규화 후, 거부 샘플링(Rejection Sampling) 기반 `crypto.getRandomValues`로 편향 없는 6자리 숫자 코드를 생성한다.
2. **원자적 Durable Object 저장 (`email-otp:<emailHash>`)**: 평문 코드와 이메일은 저장하지 않는다. 32바이트 무작위 `salt`와 `SHA-256("adieu/email-otp/" + salt + "/" + code)` 해시, 10분 만료 시각, 실패 횟수(`attempts`)만 SQLite에 기록한다.
3. **Resend API 발송**: `POST https://api.resend.com/emails`로 한국어 인증 안내 메일을 발송하며, HTTP `429` 한도 초과 응답은 `rate_limit`(HTTP 429)으로 구분해 사용자에게 정확한 재시도 안내를 보여준다.
4. `POST /api/auth/email/verify`: 단일 스레드 SQLite 트랜잭션 안에서 해시를 검증한다.
   - 일치 시 레코드를 즉시 삭제(재사용·동시 재생 차단)하고 로그인 티켓 쿠키를 발급한다.
   - 불일치 시 `attempts`를 증가시키며, **5회 실패 시 레코드를 즉시 폐기하고 잠금(`locked`)을 반환**해 무차별 대입을 차단한다.

### 1.4 공식 문서 대조 감사 및 워커 보강 사항 (2026년 12월 기준)
각 플랫폼의 최신 공식 문서를 전수 대조해 아래 스펙 정합성 보강을 반영하고 [auth-providers.test.ts](../tests/auth-providers.test.ts)에 자동 검증을 추가했다.

| 플랫폼 | 공식 문서 확인 내용 | 코드 반영 사항 |
| --- | --- | --- |
| **카카오** | `GET /v2/user/me`에 `Content-Type: application/x-www-form-urlencoded;charset=utf-8` 헤더가 공식 **필수(`O`)** 항목임. 신규 REST API 키는 Client Secret이 기본 활성화(`KOE010`). REST API PKCE(`S256`)는 기본 지원됨(DevTalk 공식 답변 확인). | [worker/kakao.ts](../worker/kakao.ts)의 `/v2/user/me`에 필수 `Content-Type` 헤더 추가 및 `KOE009`/`KOE010`/`KOE101`/`KOE237`/`KOE303`/`KOE320` 등 공식 에러 코드 매핑 보강. |
| **GitHub** | PKCE `S256` 공식 강력 권장(`plain` 불가). REST API 호출 시 `X-GitHub-Api-Version: 2022-11-28` 헤더 권장. 2027-01-05부터 신규 앱은 만료형 토큰(8시간)만 발급, 2027-02-01부터 `#` 프래그먼트 콜백 금지. | [worker/github.ts](../worker/github.ts)의 `/user` 요청에 `X-GitHub-Api-Version: 2022-11-28` 헤더 추가 및 `application_suspended`·`incorrect_code_verifier` 에러 매핑 추가. 액세스 토큰을 즉시 폐기하므로 2027 만료 토큰 정책에도 100% 호환. |
| **Resend** | 무료 플랜 월 3,000통 · 일 100통(00:00 UTC 초기화) · 초당 10 req/s. 한도 초과 시 `429`(`rate_limit_exceeded`, `daily_quota_exceeded`, `monthly_quota_exceeded`). Cloudflare DNS의 CNAME 레코드에 주황 구름(Proxied)을 켜면 검증 실패. | [worker/email.ts](../worker/email.ts)와 [worker/auth.ts](../worker/auth.ts)에서 Resend HTTP `429`를 `rate_limit`(HTTP 429)으로 구분해 클라이언트 안내와 일치시킴. |
| **Google** | 콘솔 메뉴가 `Google Auth Platform`(`Branding` / `Audience` / `Data Access` / `Clients`)로 개편됨. `External` 앱은 `Audience`에서 **In production**으로 게시해야 일반 사용자 로그인 가능. | 운영 가이드 경로를 최신 Google Auth Platform 기준으로 갱신. |
| **Cloudflare** | Workers Builds의 **Build variables and secrets**(`Settings → Build`)와 Worker 런타임의 **Variables and Secrets**(`Settings → Variables and Secrets`)는 완전히 분리됨. | 운영 가이드와 [deploy.md](deploy.md)에 두 영역의 경계를 명시하고 `scripts/security.mjs`로 비밀값 교차 유출 차단 유지. |

---

## 2. 플랫폼별 운영자 설정 안내 (공식 문서 기준)

운영 도메인 `https://adieu2026.rhee.life` 기준으로 각 플랫폼 콘솔에서 발급받아 **Cloudflare Workers → `adieu2026` → Settings → Variables and Secrets**에 등록할 항목이다.

> [!IMPORTANT]
> - 모든 **Secret 값**(`GOOGLE_CLIENT_SECRET`, `KAKAO_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`, `VAULT_WRAPPING_KEY`)은 반드시 **Cloudflare Worker 런타임 `Settings → Variables and Secrets`의 Secret(암호화)** 으로만 등록한다.
> - **Workers Builds의 `Settings → Build → Build variables and secrets`에는 절대 넣지 않는다.** 빌드 변수는 CI 컨테이너(`process.env`) 전용이라 Worker 런타임(`env.*`)에서 읽히지 않으며, `scripts/security-preflight.mjs`가 빌드 시 런타임 비밀값 노출을 차단한다.
> - 원하는 공급자만 선택적으로 설정해도 동작한다. 미설정 공급자는 `/api/auth/status`의 `providers`에 `false`로 표시된다.

### 요약표

| 플랫폼 | 콜백 / 발신 설정 | Cloudflare Text (일반 변수) | Cloudflare Secret (암호화) |
| --- | --- | --- | --- |
| **Google** | `https://adieu2026.rhee.life/api/auth/google/callback` | `GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_SECRET` |
| **카카오** | `https://adieu2026.rhee.life/api/auth/kakao/callback` | `KAKAO_CLIENT_ID` *(REST API 키)* | `KAKAO_CLIENT_SECRET` *(신규 앱 기본 ON — 필수)* |
| **GitHub** | `https://adieu2026.rhee.life/api/auth/github/callback` | `GITHUB_CLIENT_ID` | `GITHUB_CLIENT_SECRET` |
| **이메일 (Resend)** | 발신 도메인 Cloudflare DNS(SPF/DKIM) 인증 완료 | `EMAIL_FROM` *(선택)* | `RESEND_API_KEY` |

---

### 2.1 카카오 로그인 (Kakao Developers)

- **공식 문서**:
  - [카카오 로그인 REST API](https://developers.kakao.com/docs/ko/kakaologin/rest-api)
  - [카카오 로그인 에러 코드](https://developers.kakao.com/docs/ko/kakaologin/trouble-shooting)
  - [카카오 데브톡 PKCE REST API 지원 확인](https://devtalk.kakao.com/t/oauth2-pkce/144590)

#### 설정 절차
1. [Kakao Developers 콘솔](https://developers.kakao.com/console/app)에서 앱을 선택하거나 **애플리케이션 추가하기**로 생성한다.
2. **`[앱] > [플랫폼 키] > [REST API 키]`** *(구 메뉴: `[앱 설정] > [앱 키]`)* 로 이동해:
   - **REST API 키** 값을 복사한다. → Cloudflare Text 변수 **`KAKAO_CLIENT_ID`**
   - 같은 화면(또는 `[카카오 로그인] > [보안]`)의 **클라이언트 시크릿(Client Secret)** 코드를 확인해 복사한다. → Cloudflare Secret **`KAKAO_CLIENT_SECRET`**
   > [!WARNING]
   > 카카오 공식 문서에 따라 **신규 생성된 REST API 키는 클라이언트 시크릿 기능이 기본 활성화(ON)** 되어 있다. `KAKAO_CLIENT_SECRET`을 등록하지 않으면 토큰 교환 단계에서 즉시 **`KOE010` (`Bad client credentials`)** 에러가 발생한다.
3. **`[앱] > [플랫폼 키] > [Web]`** *(구 `[플랫폼] > [Web]`)* 에 사이트 도메인을 등록한다:
   ```
   https://adieu2026.rhee.life
   ```
4. **`[제품 설정] > [카카오 로그인] > [일반]`** 으로 이동해:
   - **카카오 로그인 활성화 설정**: **`ON`**
   - **Redirect URI** 등록 (`[앱] > [플랫폼 키] > [REST API 키]`에서도 동일 설정 가능):
     ```
     https://adieu2026.rhee.life/api/auth/kakao/callback
     ```
5. **`[제품 설정] > [카카오 로그인] > [동의항목]`**:
   - 아듀 2026은 카카오 고유 회원번호(`id`)만 SHA-256 해시해 사용하므로 **닉네임·프로필 사진·이메일·전화번호 등 개인정보 필수 동의를 켤 필요가 없다.**

---

### 2.2 GitHub 로그인 (GitHub OAuth App)

- **공식 문서**:
  - [Authorizing OAuth apps — GitHub Docs](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)

#### 설정 절차
1. [GitHub Settings → Developer settings → OAuth Apps](https://github.com/settings/developers)에서 **New OAuth App**을 클릭한다.
2. 아래 값을 정확히 입력한다:
   - **Application name**: `Adieu 2026`
   - **Homepage URL**: `https://adieu2026.rhee.life`
   - **Authorization callback URL**:
     ```
     https://adieu2026.rhee.life/api/auth/github/callback
     ```
   - **Wildcard matching**: 기본값(**비활성화**) 유지 권장(GitHub 2026-08-03 보안 권장 정책에 따라 정확한 콜백 URL만 허용).
3. 생성 후 **Client ID**를 복사한다. → Cloudflare Text 변수 **`GITHUB_CLIENT_ID`**
4. **Generate a new client secret**을 클릭해 비밀값을 생성·복사한다. → Cloudflare Secret **`GITHUB_CLIENT_SECRET`**
5. **권한 및 정책 호환성**:
   - 최소 권한 `read:user`만 요청하며 저장소 접근이나 이메일 저장을 요구하지 않는다.
   - 2027-01-05부터 신규 GitHub OAuth App에 적용되는 **만료형 액세스 토큰(8시간)** 정책은 로그인 시 1회 식별 후 토큰을 즉시 폐기하는 아듀 2026 구조에 영향이 없다.
   - GitHub는 사용자·앱·스코프 조합당 **시간당 최대 10개 토큰** 제한이 있어 같은 계정으로 짧은 시간에 반복 테스트하면 재동의 화면이 표시될 수 있다.

---

### 2.3 이메일 인증 로그인 (Resend + Cloudflare DNS)

- **공식 문서**:
  - [Cloudflare DNS 설정 가이드 — Resend](https://resend.com/docs/guides/dns/cloudflare)
  - [Usage Limits & Rate Limits — Resend](https://resend.com/docs/api-reference/rate-limit)
  - [Errors — Resend](https://resend.com/docs/api-reference/errors)
  - [Pricing & Quotas — Resend](https://resend.com/pricing)

#### 설정 절차
1. [Resend Dashboard → Domains](https://resend.com/domains)에서 **Add Domain**을 클릭하고 발신 전용 서브도메인(예: `adieu2026.rhee.life`) 또는 루트 도메인(`rhee.life`)을 추가한다.
   - *(기존 메일 수신 MX 레코드와 충돌을 피하려면 공식 가이드 권장대로 서브도메인 `adieu2026.rhee.life` 등록을 권장한다.)*
2. **Cloudflare DNS 레코드 등록**:
   - **방법 A — 자동 설정 (권장)**: Resend 도메인 상세 화면의 **`Sign in to Cloudflare`** (Domain Connect) 버튼을 눌러 1클릭으로 DNS 레코드를 자동 등록한다.
   - **방법 B — 수동 설정**: Cloudflare Dashboard → 해당 도메인 → **DNS → Records**에서 Resend가 안내하는 레코드를 추가한다:
     - `MX`: Name `send` (또는 Resend 안내값), Priority `10`, TTL `Auto`
     - `TXT` (SPF): Name `send`, TTL `Auto`
     - `TXT` (DKIM): Name `resend._domainkey`, TTL `Auto`
     - *(Resend Forge를 켜서 `CNAME` 레코드를 등록하는 경우)* **Proxy status를 반드시 `DNS only` (회색 구름)** 으로 설정한다!
     > [!CAUTION]
     > Cloudflare의 **주황 구름(Proxied)** 이 켜진 CNAME 레코드는 Resend 도메인 검증이 영구적으로 실패한다. 반드시 **회색 구름(DNS only)** 상태를 확인한 뒤 Resend에서 **Verify DNS Records**를 눌러 **`Verified`** 상태를 확인한다.
3. **발송 전용 API 키 발급**:
   - [Resend → API Keys](https://resend.com/api-keys) → **Create API Key**
   - **Permission**: **`Sending access`** (전체 권한 `Full access` 불필요)
   - **Domain**: 인증한 도메인으로 범위 제한
   - 발급된 `re_...` 키를 복사한다. → Cloudflare Secret **`RESEND_API_KEY`**
4. **발신자 주소 설정**:
   - Cloudflare Text 변수 **`EMAIL_FROM`** 에 검증된 도메인의 발신 주소를 지정한다:
     ```
     Adieu 2026 <noreply@adieu2026.rhee.life>
     ```
   - *(미설정 시 기본값 `Adieu 2026 <noreply@adieu2026.rhee.life>` 사용. 테스트 도메인 `onboarding@resend.dev`는 Resend 계정 본인 외 다른 수신자에게 발송 시 공식적으로 HTTP `403`을 반환하므로 운영에 사용하지 않는다.)*
5. **무료 플랜 공식 한도 (2026년 12월 기준)**:
   - 월 **3,000통**, 일 **100통** (매일 **00:00 UTC** 초기화), 최대 **3개 도메인**, 팀 전체 **초당 10 요청(10 req/s)**. 한도 초과 시 HTTP `429`가 반환되며 아듀 2026은 이를 사용자 친화적 대기 메시지로 안내한다.

---

### 2.4 Google 로그인 (Google Auth Platform)

- **공식 문서**:
  - [Get started with the Google Auth Platform](https://support.google.com/cloud/answer/15544987)
  - [Manage App Audience](https://support.google.com/cloud/answer/15549945)

#### 설정 절차
1. [Google Cloud Console → Google Auth Platform](https://console.cloud.google.com/auth/overview) *(구 `APIs & Services > OAuth consent screen`)* 로 이동한다.
2. **`Branding`**: 앱 이름(`Adieu 2026`), 홈페이지(`https://adieu2026.rhee.life`), 개인정보처리방침(`https://adieu2026.rhee.life/privacy`), 이용약관(`https://adieu2026.rhee.life/terms`)을 확인한다.
3. **`Audience`**:
   - 대상이 **External**일 때 초기 상태는 **Testing**(테스트 사용자만 로그인 가능)이다.
   - **Publish App**을 눌러 **In production** 상태로 전환한다. 아듀 2026은 비민감 기본 범위(`openid email`)만 사용하므로 별도 Google 앱 심사 없이 즉시 일반 사용자 로그인이 열린다.
4. **`Clients`** → **Create Client** → **Web application**:
   - **Authorized redirect URIs**:
     ```
     https://adieu2026.rhee.life/api/auth/google/callback
     ```
   - **Client ID** → Cloudflare Text 변수 **`GOOGLE_CLIENT_ID`**
   - **Client Secret** → Cloudflare Secret **`GOOGLE_CLIENT_SECRET`**

---

### 2.5 Cloudflare Workers 연결·변수 등록 및 운영 검증

- **공식 문서**:
  - [Cloudflare Workers Builds — Configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
  - [Cloudflare Workers — Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

#### 1) Workers Builds CI/CD vs Worker 런타임 변수 분리
Cloudflare 공식 문서에 따라 두 설정 화면의 역할은 완전히 다르다.

| 설정 위치 | 적용 대상 | `adieu2026`에서 넣을 항목 |
| --- | --- | --- |
| **`Settings → Build → Build variables and secrets`** | GitHub `main` 푸시 시 빌드·배포 컨테이너(`process.env`) | 배포 인증용 `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` *(자동 토큰 사용 시 생략 가능)*. **OAuth·Resend·Vault 시크릿 금지!** |
| **`Settings → Variables and Secrets`** | 운영 Worker 요청 처리 시 런타임(`env.*`) | **Text**: `GOOGLE_CLIENT_ID`, `KAKAO_CLIENT_ID`, `GITHUB_CLIENT_ID`, `EMAIL_FROM`<br>**Secret**: `GOOGLE_CLIENT_SECRET`, `KAKAO_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`, `VAULT_WRAPPING_KEY` *(기존 운영값 절대 덮어쓰기 금지)* |

- `scripts/deploy.mjs`는 `keep_bindings: ['secret_text', 'plain_text']`를 유지하므로, 한 번 등록한 런타임 변수와 시크릿은 이후 `main` 자동 배포(`Workers Builds: adieu2026`)가 실행되어도 삭제되지 않는다.

#### 2) 대시보드 등록 절차
1. [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **`adieu2026`** 선택
2. **Settings → Variables and Secrets** → **+ Add** 클릭
3. 위 표에 맞춰 **Text**와 **Secret**을 정확히 구분해 입력한 뒤 **Deploy**로 즉시 반영한다.

#### 3) 배포 후 동작 검증 체크리스트
1. **배포 버전 및 공급자 활성화 확인**:
   ```sh
   curl -s https://adieu2026.rhee.life/build-info.json | jq '{commit, branch, build}'
   curl -s https://adieu2026.rhee.life/api/auth/status | jq .providers
   ```
   설정 완료된 공급자가 모두 `true`로 응답해야 한다:
   ```json
   {
     "google": true,
     "kakao": true,
     "github": true,
     "email": true
   }
   ```
2. **카카오 로그인 시험**: 로그인 모달 → `카카오로 시작하기` → 카카오 동의 → `/?adieu_auth=ready&provider=kakao` 복귀 → `기억의 열쇠 만들기` 진입 확인.
3. **GitHub 로그인 시험**: 로그인 모달 → `GitHub로 시작하기` → GitHub 승인 → `/?adieu_auth=ready&provider=github` 복귀 → `기억의 열쇠 만들기` 진입 확인.
4. **이메일 OTP 시험**: 로그인 모달 → 이메일 입력 → `인증 번호 받기` → 메일함 6자리 코드 확인 → 오입력 거부 확인 → 정상 코드 로그인 및 동일 코드 재입력 차단 확인.

---

## 3. 플랫폼별 공식 에러 코드 & 빠른 장애 진단표

| 증상 / 플랫폼 에러 코드 | 원인 | 해결 방법 |
| --- | --- | --- |
| `아직 {공급자} 로그인을 사용할 수 없어요` | Worker 런타임 `Settings → Variables and Secrets`에 해당 변수가 없음(또는 Build 변수에 잘못 등록함) | `curl -s https://adieu2026.rhee.life/api/auth/status`로 `providers` 확인 후 **런타임** `Variables and Secrets`에 등록 |
| 카카오 **`KOE004`** | 카카오 로그인 기능이 OFF 상태 | `[제품 설정] > [카카오 로그인] > [일반]`에서 활성화 `ON` |
| 카카오 **`KOE006`** / **`KOE303`** | Redirect URI 미등록 또는 오타 | `[앱] > [플랫폼 키] > [REST API 키]`에 `https://adieu2026.rhee.life/api/auth/kakao/callback` 정확히 등록 |
| 카카오 **`KOE009`** | Web 플랫폼 도메인 미등록 | `[앱] > [플랫폼 키] > [Web]`에 `https://adieu2026.rhee.life` 등록 |
| 카카오 **`KOE010`** (`G04` 표시) | **Client Secret 활성화 상태에서 `KAKAO_CLIENT_SECRET` 누락 또는 불일치** | `[앱] > [플랫폼 키] > [REST API 키]`의 Client Secret 코드를 Cloudflare Secret `KAKAO_CLIENT_SECRET`에 정확히 등록 |
| 카카오 **`KOE320`** | 인가 코드 만료 또는 중복 사용 | 브라우저 뒤로가기/새로고침 대신 처음부터 다시 로그인 |
| 카카오 **`KOE237`** | 토큰 발급 요청 수 제한 초과 | 잠시 후 재시도 |
| GitHub **`redirect_uri_mismatch`** / **`incorrect_client_credentials`** (`G04` 표시) | OAuth App 콜백 URL 오타 또는 `GITHUB_CLIENT_ID`/`SECRET` 불일치 | GitHub OAuth App 설정의 Callback URL과 Cloudflare 변수·시크릿 대조 |
| GitHub **`bad_verification_code`** | 10분 만료 또는 재사용된 인가 코드 | 처음부터 다시 로그인 |
| Resend **`401`** / **`403`** | `RESEND_API_KEY` 오류, 또는 미인증 도메인 / `onboarding@resend.dev`로 타인 이메일 발송 | Resend에서 도메인 `Verified` 상태 확인(Cloudflare CNAME은 반드시 **회색 구름 DNS only**) 및 `EMAIL_FROM` 일치 확인 |
| Resend **`422`** | `EMAIL_FROM` 형식 오류 또는 도메인 불일치 | `Adieu 2026 <noreply@인증도메인>` 형식 확인 |
| Resend **`429`** (`잠시 쉬었다 다시 시도해 주세요`) | 초당 10 req/s 초과 또는 무료 일일 100통(00:00 UTC 초기화) / 월 3,000통 초과 | Resend Dashboard → Logs / Usage에서 한도 확인 |
| Google **`G04`** / **`G07`** / `Access blocked` | 리디렉션 URI 불일치(`G04`), ID 토큰 검증 실패(`G07`), 또는 `Audience`가 `Testing` 상태 | `Google Auth Platform > Audience`를 **In production**으로 게시하고 `Clients`의 Redirect URI 확인 |
