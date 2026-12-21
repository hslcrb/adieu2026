# 멀티 인증(카카오 · GitHub · 이메일 OTP) 개발기 및 플랫폼별 운영자 설정 안내

기존 Google OAuth 2.0과 WebAuthn PRF 기반 종단간 암호화(E2EE) 보관함 구조를 그대로 유지하면서, **카카오 로그인**, **GitHub 로그인**, **이메일 인증 번호(Passwordless OTP) 로그인**을 안전하게 추가한 설계 기록과 플랫폼별 운영자 설정 절차를 정리한다.

---

## 1. 아키텍처와 보안 설계

### 1.1 도메인 분리 식별자 해시로 기존 Google 계정과 완벽 격리
아듀 2026의 서버는 사용자의 이름, 프로필 사진, 이메일 원문, 외부 OAuth 토큰을 저장하지 않는다. 각 공급자의 고유 식별자를 도메인 분리된 SHA-256 해시로 변환해 익명화한다.

| 공급자 | 식별자 원천 | 서버 저장 해시 입력 | 기존 호환성 |
| --- | --- | --- | --- |
| Google | OIDC `id_token`의 검증된 `sub` | `adieu/google/<sub>` | 100% 유지 (기존 보관함·레거시 이관 동일) |
| 카카오 | `GET https://kapi.kakao.com/v2/user/me`의 정수 `id` | `adieu/kakao/<id>` | 신규 `setup` → 패스키 `sealed` 금고 |
| GitHub | `GET https://api.github.com/user`의 정수 `id` | `adieu/github/<id>` | 신규 `setup` → 패스키 `sealed` 금고 |
| 이메일 | 정규화(`trim().toLowerCase()`)한 이메일 주소 | `adieu/email/<email>` | 신규 `setup` → 패스키 `sealed` 금고 |

- 서로 다른 공급자에서 우연히 같은 숫자 ID(예: 카카오 `99887766`, GitHub `99887766`)가 나오더라도 접두사 도메인이 다르므로 **완전히 별개의 보관함**에 연결된다.
- 모든 공급자는 인증 직후 10분 만료·1회용 티켓 쿠키(`__Host-adieu-google`)를 발급받고, `POST /api/auth/session`에서 원자적으로 소비한 뒤 30일 세션 쿠키(`__Host-adieu`)를 발급하는 동일한 보안 경계를 통과한다.

### 1.2 OAuth 2.0 PKCE & 리디렉션 차단 (`worker/kakao.ts`, `worker/github.ts`)
- **PKCE (`S256`) + State 검증**: 시작 요청(`POST /api/auth/{kakao|github}/start`)마다 32바이트 CSPRNG `state`, `verifier`, `nonce`와 공급자 이름을 `__Host-adieu-oauth` 쿠키(10분, `HttpOnly`, `Secure`, `SameSite=Lax`)에 저장한다. 콜백에서는 쿠키의 공급자 태그·`state`·유효시간을 모두 대조한다.
- **3xx 리디렉션 즉시 거부**: Cloudflare Workers 환경에서 토큰/시크릿이 다른 호스트로 전달되는 것을 막기 위해 모든 외부 토큰 교환 및 사용자 조회 요청에 `redirect: 'manual'`을 강제하고 3xx 응답 시 즉시 실패 처리한다.
- **클라이언트 출처 화이트리스트**: [account.ts](../lib/account.ts)의 `startOAuth()`는 서버가 반환한 인증 URL의 `origin`이 `https://accounts.google.com`, `https://kauth.kakao.com`, `https://github.com` 중 정확히 일치할 때만 브라우저를 이동시킨다.

### 1.3 비밀번호 없는 이메일 6자리 OTP (`worker/email.ts`, `worker/auth.ts`)
비밀번호를 서버에 저장하지 않고도 안전하게 이메일로 로그인할 수 있도록 6자리 일회용 인증 번호 방식을 채택했다.
1. `POST /api/auth/email/start`: 이메일 형식 검증 및 소문자 정규화 후, 거부 샘플링(Rejection Sampling) 기반 `crypto.getRandomValues`로 편향 없는 6자리 숫자 코드를 생성한다.
2. **원자적 Durable Object 저장 (`email-otp:<emailHash>`)**: 평문 코드와 이메일은 저장하지 않는다. 32바이트 무작위 `salt`와 `SHA-256("adieu/email-otp/" + salt + "/" + code)` 해시, 10분 만료 시각, 실패 횟수(`attempts`)만 SQLite에 기록한다.
3. **Resend API 발송**: `https://api.resend.com/emails`로 한국어 인증 안내 메일을 발송한다.
4. `POST /api/auth/email/verify`: 단일 스레드 SQLite 트랜잭션 안에서 해시를 검증한다.
   - 일치 시 레코드를 즉시 삭제(재사용·동시 재생 차단)하고 로그인 티켓 쿠키를 발급한다.
   - 불일치 시 `attempts`를 증가시키며, **5회 실패 시 레코드를 즉시 폐기하고 잠금(`locked`)을 반환**해 무차별 대입을 차단한다.

### 1.4 프론트엔드 통합 로그인 UX & 보안 스캐너 반영
- 첫 화면 상단의 `로그인` 버튼을 누르면 [AuthDialog.tsx](../components/member/AuthDialog.tsx) 모달이 열리고, 보호된 경로(`/letters`, `/my-home`, `/review` 등) 진입 시 [Member.tsx](../components/Member.tsx)의 `Welcome` 화면에도 동일한 [LoginPanel](../components/member/AccountElements.tsx)이 표시된다.
- [scripts/security.mjs](../scripts/security.mjs)의 `runtimeSecrets`와 `scanBytes`에 `KAKAO_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`를 추가해 빌드 산출물이나 클라이언트 코드로 비밀값이 유출되지 않도록 자동 검사한다.
- [tests/auth-providers.test.ts](../tests/auth-providers.test.ts)에서 카카오/GitHub PKCE 왕복, 동일 숫자 ID 교차 격리, 이메일 OTP 발송·오입력 거부·1회용 재사용 차단·세션 발급, 클라이언트 URL 출처 검증을 자동 테스트한다.

---

## 2. 플랫폼별 운영자 설정 안내

운영 도메인 `https://adieu2026.rhee.life` 기준으로 각 플랫폼 콘솔에서 발급받아 **Cloudflare Workers → Settings → Variables and Secrets**에 등록할 항목이다.

> [!IMPORTANT]
> - 모든 **Secret 값**(`GOOGLE_CLIENT_SECRET`, `KAKAO_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`, `VAULT_WRAPPING_KEY`)은 반드시 **Cloudflare Worker 런타임 Secret(암호화)** 으로만 등록한다.
> - Git 저장소, `NEXT_PUBLIC_*` 변수, Workers Builds 빌드 환경 변수에는 절대 넣지 않는다(`scripts/security-preflight.mjs`가 즉시 차단함).
> - 원하는 공급자만 선택적으로 설정해도 동작한다. 설정되지 않은 공급자는 `/api/auth/status`의 `providers`에 `false`로 표시된다.

### 요약표

| 플랫폼 | 콜백 / 발신 설정 | Cloudflare Variable (일반) | Cloudflare Secret (암호화) |
| --- | --- | --- | --- |
| **Google** | `https://adieu2026.rhee.life/api/auth/google/callback` | `GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_SECRET` |
| **카카오** | `https://adieu2026.rhee.life/api/auth/kakao/callback` | `KAKAO_CLIENT_ID` | `KAKAO_CLIENT_SECRET` *(보안 활성화 시)* |
| **GitHub** | `https://adieu2026.rhee.life/api/auth/github/callback` | `GITHUB_CLIENT_ID` | `GITHUB_CLIENT_SECRET` |
| **이메일 (Resend)** | 발신 도메인 DNS(SPF/DKIM) 인증 | `EMAIL_FROM` *(선택)* | `RESEND_API_KEY` |

---

### 2.1 카카오 로그인 (Kakao Developers)

1. [Kakao Developers](https://developers.kakao.com/console/app)에서 **애플리케이션 추가하기**를 선택한다.
2. **앱 설정 → 앱 키**에서 **REST API 키**를 복사한다. → Cloudflare의 **`KAKAO_CLIENT_ID`**
3. **앱 설정 → 플랫폼 → Web**에 사이트 도메인 `https://adieu2026.rhee.life`를 등록한다.
4. **제품 설정 → 카카오 로그인**으로 이동해:
   - **활성화 설정**: `ON`으로 전환한다.
   - **Redirect URI**: 아래 주소를 정확히 등록한다.
     ```
     https://adieu2026.rhee.life/api/auth/kakao/callback
     ```
5. **제품 설정 → 카카오 로그인 → 보안**으로 이동해 **Client Secret** 코드를 생성하고 **활성화 상태: 사용함**으로 설정한다(권장).
   - 생성된 코드를 복사한다. → Cloudflare의 **`KAKAO_CLIENT_SECRET`** (Secret)
   - *(참고: Client Secret을 사용하지 않음으로 두면 `KAKAO_CLIENT_ID`만으로도 동작하지만, 운영 환경에서는 활성화를 강력 권장한다.)*
6. **제품 설정 → 카카오 로그인 → 동의항목**: 아듀 2026은 회원의 고유 번호(`id`)만 해시해 사용하므로 별도의 개인정보(닉네임·이메일·전화번호 등) 필수 동의를 켤 필요가 없다.

---

### 2.2 GitHub 로그인 (GitHub OAuth App)

1. [GitHub Developer Settings → OAuth Apps](https://github.com/settings/developers)에서 **New OAuth App**을 클릭한다.
2. 아래 값을 입력한다:
   - **Application name**: `Adieu 2026`
   - **Homepage URL**: `https://adieu2026.rhee.life`
   - **Authorization callback URL**:
     ```
     https://adieu2026.rhee.life/api/auth/github/callback
     ```
3. 생성 후 화면의 **Client ID**를 복사한다. → Cloudflare의 **`GITHUB_CLIENT_ID`**
4. **Generate a new client secret**을 눌러 비밀값을 생성해 즉시 복사한다. → Cloudflare의 **`GITHUB_CLIENT_SECRET`** (Secret)
5. 요청 권한은 최소 범위인 `read:user`만 사용하며, 저장소 접근 권한이나 이메일 저장을 요구하지 않는다.

---

### 2.3 이메일 인증 로그인 (Resend)

1. [Resend](https://resend.com/)에 로그인하고 **Domains → Add Domain**에서 운영 도메인(예: `adieu2026.rhee.life` 또는 상위 도메인 `rhee.life`)을 추가한다.
2. Resend가 안내하는 **DNS 레코드(SPF TXT, DKIM TXT, DMARC)** 를 Cloudflare DNS에 등록하고 상태가 **Verified**가 될 때까지 확인한다.
   - *(도메인 인증이 완료되지 않으면 스팸함으로 분류되거나 타인 주소로 메일 발송이 거부된다.)*
3. **API Keys → Create API Key**에서 **Sending access** 권한(대상 도메인으로 범위 제한 권장)으로 키를 발급한다.
   - 발급된 `re_...` 키를 복사한다. → Cloudflare의 **`RESEND_API_KEY`** (Secret)
4. 발신자 주소를 지정하려면 Cloudflare Variable에 **`EMAIL_FROM`** 을 설정한다.
   ```
   Adieu 2026 <noreply@adieu2026.rhee.life>
   ```
   *(미설정 시 기본값 `Adieu 2026 <noreply@adieu2026.rhee.life>` 사용)*

---

### 2.4 Google 로그인 (Google Cloud Console)

1. [Google Cloud Console → OAuth 2.0 클라이언트](https://console.cloud.google.com/auth/clients)에서 웹 애플리케이션 클라이언트를 선택하거나 생성한다.
2. **승인된 리디렉션 URI**에 아래 주소를 등록한다:
   ```
   https://adieu2026.rhee.life/api/auth/google/callback
   ```
3. **클라이언트 ID** → **`GOOGLE_CLIENT_ID`**, **클라이언트 보안 비밀번호** → **`GOOGLE_CLIENT_SECRET`** (Secret).
4. 동의 화면의 홈페이지(`https://adieu2026.rhee.life`), 개인정보처리방침(`/privacy`), 이용약관(`/terms`) 및 게시 상태를 확인한다.

---

### 2.5 Cloudflare Workers에 변수·시크릿 등록 및 점검

#### 대시보드에서 등록
1. Cloudflare Dashboard → **Workers & Pages** → **`adieu2026`** 선택
2. **Settings → Variables and Secrets** → **+ Add** 클릭
3. 아래 항목을 구분해 등록한 뒤 **Deploy**로 반영:
   - **Text (일반 변수)**: `GOOGLE_CLIENT_ID`, `KAKAO_CLIENT_ID`, `GITHUB_CLIENT_ID`, `EMAIL_FROM`
   - **Secret (암호화)**: `GOOGLE_CLIENT_SECRET`, `KAKAO_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`, `VAULT_WRAPPING_KEY` *(기존 운영값 절대 덮어쓰기 금지)*
4. 배포 스크립트(`scripts/security.mjs`)는 `keep_bindings: ['secret_text', 'plain_text']`를 유지하므로, 한 번 등록한 런타임 시크릿은 이후 `main` 자동 배포 시에도 지워지지 않는다.

#### 배포 후 동작 검증 체크리스트
1. 상태 API 확인:
   ```sh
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
2. **카카오 로그인 시험**: 로그인 모달 → `카카오로 시작하기` → 카카오 동의 완료 → `/?adieu_auth=ready&provider=kakao` 복귀 → `기억의 열쇠 만들기` 화면 진입 확인.
3. **GitHub 로그인 시험**: 로그인 모달 → `GitHub로 시작하기` → GitHub 승인 → `/?adieu_auth=ready&provider=github` 복귀 → `기억의 열쇠 만들기` 화면 진입 확인.
4. **이메일 OTP 시험**: 로그인 모달 → 이메일 입력 → `인증 번호 받기` → 메일함에서 6자리 코드 확인 → 오입력 시 거부 확인 → 정상 코드 입력 후 로그인 완료 및 동일 코드 재입력 차단 확인.
5. **장애 시 빠른 진단**:
   - `아직 {공급자} 로그인을 사용할 수 없어요`: 해당 공급자 환경 변수가 Worker 런타임에 등록되지 않음 (`status`의 `providers` 확인).
   - `로그인 설정을 확인해야 해요 (G04)`: 플랫폼 콘솔의 Callback URL 오타, `CLIENT_ID` / `CLIENT_SECRET` 불일치, 또는 카카오 Client Secret 활성화 상태 불일치.
   - 이메일 발송 실패: Resend 도메인 DNS 검증 상태 또는 `EMAIL_FROM` 도메인 일치 여부 확인.
