# Adieu 2026 인수인계 개발기 (2026-12-21 기준)

이 문서는 **3D 아틀리에 전면 전환**, **라이트/다크 테마 동기화**, **멀티 인증(카카오 · GitHub · 이메일 OTP · Google) 구축 및 5개 플랫폼 공식 문서 감사**, **Cloudflare Workers 운영 배포**까지 완료된 시점에서 다음 작업자(또는 `@cloudflare` MCP가 연결된 새 에이전트 대화)가 1분 안에 전체 맥락을 파악하고 운영 마무리를 이어갈 수 있도록 작성한 인수인계 개발기다.

---

## 1. 현재 운영 상태 스냅샷

| 항목 | 현재 상태 (2026-12-21 검증 완료) |
| --- | --- |
| **운영 도메인** | `https://adieu2026.rhee.life` (Cloudflare Worker `adieu2026`) |
| **배포 방식** | GitHub `hslcrb/adieu2026` `main` → **Cloudflare Workers Builds (`Workers Builds: adieu2026`)** 자동 빌드·배포 |
| **운영 반영 커밋** | `ada923f` (PR `#5`, `#6` 머지 완료 · 이슈 `#2`, `#3`, `#4` 모두 해결·종료) |
| **최근 운영 빌드** | Build UUID `203eb52f-0ed7-4065-b70f-2d10ce7d6a7a` (`completed / success`, 100% 활성) |
| **자동 검증** | `security-preflight` PASS · `npm test` **120/120 PASS** · `typecheck` PASS · `next build` + `worker` + `deploy.mjs --check` PASS |
| **실운영 브라우저 QA** | `https://adieu2026.rhee.life/#post-office` WebGL 3D 우체국 렌더링, 다크↔라이트 전환, 통합 로그인 모달 정상 확인. **CSP 위반 0건, `.glb` 7종 모두 HTTP 200 (`model/gltf-binary`)** |
| **Cloudflare MCP 점검** | `adieu2026` 바인딩(`ASSETS`·`VAULT`·`API_LIMIT`), `VAULT_WRAPPING_KEY` 보존, `rhee.life` DNS 점검 완료 (`2026-12-21`) |
| **인증 공급자 현황** | `GET /api/auth/status` 기준 `google: true`, `kakao: false`, `github: false`, `email: false` *(신규 3개 공급자 키 등록 대기)* |

---

## 2. 이번에 구현·검증 완료한 전체 아키텍처 지도

### 2.1 Blender 3D 모델링 파이프라인 & 실시간 인터랙티브 3D
정적 `station.webp` 이미지를 없애 브라우저에서 이미지 선택·드래그가 되지 않도록 하고, Blender Cycles 원본 감성을 그대로 유지한 실시간 Three.js(r187) WebGL 장면을 구축했다.

| 영역 | 핵심 파일 | 구현 내용 |
| --- | --- | --- |
| **Blender 원본 & 추출** | [art/blender/export_web.py](../art/blender/export_web.py), [art/blender/atelier_props.py](../art/blender/atelier_props.py), [art/blender/README.md](../art/blender/README.md) | 7종 `.glb` 생성 (`public/atelier/models/{station,house,mail,book,miniroom,computer,typewriter}.glb`). 메쉬 병합 시 하위 스케일 상속으로 바운딩 박스가 팽창하는 버그를 **단위 스케일 컨테이너 병합**으로 해결. |
| **3D 로더 & 보안 MIME** | [lib/three-atelier.ts](../lib/three-atelier.ts), [scripts/security.mjs](../scripts/security.mjs) | GLTF 로더, 텍스처·조명 유틸, `.glb` → `model/gltf-binary` MIME 등록. |
| **메인 3D 겨울 우체국** | [components/PostOfficeScene.tsx](../components/PostOfficeScene.tsx), [components/Hero.tsx](../components/Hero.tsx), [components/Keepsake3D.tsx](../components/Keepsake3D.tsx) | 우체통 클릭(밀랍 봉투 투입 + 줌인 → `/letters`), 우체국 건물 클릭(붉은 문 개방 + 실내등 + 줌인 → `/my-home`), 금박 회고록 클릭(표지 펼침 + 줌인 → `/review`), 가로등·전나무·굴뚝 클릭 반응. 그림자 캐스터를 핵심 랜드마크 5종으로 제한해 소프트웨어 WebGL 성능 최적화. |
| **3D 미니룸 & Win95 CRT** | [components/MiniRoom3D.tsx](../components/MiniRoom3D.tsx), [components/Win95Computer.tsx](../components/Win95Computer.tsx), [components/MiniRoom.tsx](../components/MiniRoom.tsx) | 미니룸 책상 위 CRT 컴퓨터 클릭 시 줌인 → 형광선 워밍업 + 레트로 차임 → Windows 95 감성 가상 OS(`아듀 우체국 95`, 시작 메뉴·작업표시줄·테마 전환·편지함 접속 창·전원 종료 소멸 효과). |
| **3D 기계식 타자기** | [components/Typewriter3D.tsx](../components/Typewriter3D.tsx), [components/Typewriter.tsx](../components/Typewriter.tsx) | 키 입력 시 대응 황동 테두리 키캡 눌림, 활자 해머 타격, 리본 스풀 회전, 캐리지 이동, 줄바꿈 리턴 레버 연동. |
| **라이트/다크 테마 동기화** | [components/Atmosphere.tsx](../components/Atmosphere.tsx), [components/Snowfall.tsx](../components/Snowfall.tsx), [app/winter.css](../app/winter.css) | `겨울 밤(dark)` ↔ `겨울 낮(light)` 전환이 2D 토큰, 눈송이 셰이더(`daylight` uniform), 3D 스카이·태양광/달빛·가로등·창문에 동시 반영. |

### 2.2 멀티 인증(카카오 · GitHub · 이메일 OTP · Google) & 공식 스펙 보강
기존 Google OAuth 2.0과 WebAuthn PRF 기반 종단간 암호화(E2EE) 금고 구조를 100% 보존하면서 3개 로그인 수단을 통합했다.

| 영역 | 핵심 파일 | 구현 및 2026 공식 스펙 보강 내용 |
| --- | --- | --- |
| **카카오 OAuth 2.0 (PKCE)** | [worker/kakao.ts](../worker/kakao.ts) | PKCE(`S256`) + `redirect: 'manual'`. 공식 REST API 필수 헤더 `Content-Type: application/x-www-form-urlencoded;charset=utf-8`을 `GET /v2/user/me`에 반영. 공식 `KOE009`·`KOE010`·`KOE101`·`KOE237`·`KOE303`·`KOE320` 에러 코드 매핑. |
| **GitHub OAuth 2.0 (PKCE)** | [worker/github.ts](../worker/github.ts) | PKCE(`S256`) + `read:user` + `X-GitHub-Api-Version: 2022-11-28` 헤더. `application_suspended`·`incorrect_code_verifier` 매핑. 액세스 토큰 즉시 폐기 구조라 GitHub 2027-01-05 만료형 토큰 의무화 정책에 100% 호환. |
| **이메일 6자리 OTP (Resend)** | [worker/email.ts](../worker/email.ts), [worker/auth.ts](../worker/auth.ts) | 거부 샘플링 CSPRNG 6자리 코드 → Durable Object SQLite(`email-otp:<hash>`)에 솔트 해시만 저장(10분 만료, 1회 소비, 5회 오입력 시 잠금·폐기). Resend HTTP `429`를 `rate_limit`(HTTP 429)으로 구분 반환. |
| **도메인 분리 식별자 격리** | [worker/auth.ts](../worker/auth.ts), [worker/api.ts](../worker/api.ts) | `adieu/google/<sub>`, `adieu/kakao/<id>`, `adieu/github/<id>`, `adieu/email/<email>` 도메인 분리 SHA-256 해시로 공급자 간 동일 숫자 ID 충돌 차단. |
| **통합 로그인 UI & 테스트** | [lib/account.ts](../lib/account.ts), [components/member/AuthDialog.tsx](../components/member/AuthDialog.tsx), [tests/auth-providers.test.ts](../tests/auth-providers.test.ts) | 클라이언트 OAuth 출처 화이트리스트, 공급자별 한국어 오류 안내, 필수 헤더·에러 코드·OTP 잠금·교차 격리 자동 테스트(총 120개 테스트 통과). |

---

## 3. 다음 담당자(및 `@cloudflare` MCP 새 대화) 인수인계 체크리스트

> [!NOTE]
> `cloudflare` 플러그인은 Streamable-HTTP MCP 서버(`https://mcp.cloudflare.com/mcp`)이므로 **새 대화**를 시작해야 MCP 도구가 로드된다. 아래 체크리스트는 새 대화에서 바로 실행할 수 있도록 순서대로 정리했다.

### Step 1. `@cloudflare` MCP로 운영 Worker 및 DNS 현황 점검 ✅ *(2026-12-21 완료)*
1. **Worker `adieu2026` 점검 완료**: `ASSETS`, `VAULT`(`VaultStorage`), `API_LIMIT`(60 req/60s), 커스텀 도메인 `adieu2026.rhee.life`(SSL 활성, `workers.dev` 비활성), Workers Builds `main` 트리거(`adieu2026 main`) 모두 정상.
2. **런타임 키 목록 확인 완료 *(값 미출력)***:
   - 등록됨: `SHELL_CSP`(`plain_text`), `VAULT_WRAPPING_KEY`(`secret_text`, **보존 확인 — 절대 삭제·덮어쓰기 금지**), `GOOGLE_CLIENT_ID`(`secret_text`), `GOOGLE_CLIENT_SECRET`(`secret_text`).
   - 미등록: `KAKAO_CLIENT_ID`, `KAKAO_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`(선택).
   - Build 환경변수 혼입 0건, `keep_bindings: ['secret_text', 'plain_text']`로 재배포 시 보존 확인.
3. **`rhee.life` DNS 점검 및 DMARC 선구성 완료**:
   - `adieu2026.rhee.life` `AAAA 100::`(`proxied: true`) 정상.
   - 루트 `rhee.life` 및 `hanbom.rhee.life`에 Cloudflare Email Routing `MX`/`SPF` 존재.
   - **`_dmarc.rhee.life` 및 `_dmarc.adieu2026.rhee.life`** `TXT "v=DMARC1; p=none;"`(`DNS only`) 선등록·검증 완료 (`rhee.life` 메일 역할 누락 0건).
   - `adieu2026.rhee.life` 메일/Resend 레코드 충돌 없음 → Resend에서 `adieu2026.rhee.life` 추가 후 안내되는 `MX`/`TXT`만 추가하면 즉시 인증 가능.

### Step 2. 외부 플랫폼 자격 증명 준비 (상세 절차: [multi-auth-devlog.md](multi-auth-devlog.md))
| 플랫폼 | 발급 경로 (2026 최신 콘솔) | 핵심 주의 사항 | 등록할 키 |
| --- | --- | --- | --- |
| **카카오** | Kakao Developers → `[앱] > [플랫폼 키] > [REST API 키]` | **신규 REST API 키는 Client Secret 기본 ON** → `KAKAO_CLIENT_SECRET` 미등록 시 `KOE010` 발생! `[Web]` 도메인(`https://adieu2026.rhee.life`) + Redirect URI(`/api/auth/kakao/callback`) + 로그인 ON 필수. | `KAKAO_CLIENT_ID` (Text)<br>`KAKAO_CLIENT_SECRET` (Secret) |
| **GitHub** | GitHub `Settings → Developer settings → OAuth Apps` | Homepage `https://adieu2026.rhee.life`, Callback `https://adieu2026.rhee.life/api/auth/github/callback`, Wildcard OFF 유지. | `GITHUB_CLIENT_ID` (Text)<br>`GITHUB_CLIENT_SECRET` (Secret) |
| **Resend** | Resend `Domains` → `API Keys` (`Sending access`) | Cloudflare DNS에 SPF/DKIM 등록(`Sign in to Cloudflare` 자동 설정 권장). CNAME 사용 시 **반드시 `proxied: false` (회색 구름 DNS only)**! 무료 한도 월 3,000통 · 일 100통(00:00 UTC 리셋) · 초당 10 req/s. | `RESEND_API_KEY` (Secret)<br>`EMAIL_FROM` (Text, 선택) |

### Step 3. Cloudflare Worker 런타임 변수·시크릿 등록 및 검증
- **반드시 `Settings → Variables and Secrets` (Worker 런타임)** 에 등록한다. (`Settings → Build → Build variables and secrets`에 넣으면 런타임 `env.*`에서 읽히지 않으며 보안 프리플라이트가 차단함.)
- 등록 후 즉시 검증:
  ```sh
  curl -sS https://adieu2026.rhee.life/api/auth/status | jq .providers
  ```
  `google`, `kakao`, `github`, `email` 중 설정한 항목이 모두 `true`로 바뀌면 실제 계정으로 각 공급자 로그인 → `기억의 열쇠 만들기` 진입까지 1회씩 시험한다.

### Step 4. 선택 개선 백로그
- **콘솔 `/favicon.ico` 404 정리 ✅ *(2026-12-21 완료)***: [public/favicon.ico](../public/favicon.ico) (16×16·32×32·48×48 다중 해상도 ICO) 추가 및 배포 완료.
- **Resend DNS 자동 설정 *(대기 — Resend 도메인 추가 후 실행)***: DMARC(`_dmarc.rhee.life`, `_dmarc.adieu2026.rhee.life`)는 선등록 완료. Resend에서 `adieu2026.rhee.life` 도메인을 추가한 뒤 안내되는 `MX`/`TXT` 레코드를 `@cloudflare` MCP 또는 `Sign in to Cloudflare`로 등록하면 즉시 완료된다.

---

## 4. 절대 깨뜨리면 안 되는 불변 원칙 (Guardrails)

1. **`VAULT_WRAPPING_KEY` 보존**: 기존 Google 레거시 보관함이 남아 있는 한 운영 `VAULT_WRAPPING_KEY`를 절대 회전·삭제하지 않는다.
2. **Build 변수 vs Runtime 시크릿 엄격 분리**: OAuth/Resend/Vault 비밀값은 오직 Worker 런타임 `Settings → Variables and Secrets`에만 둔다(`scripts/security.mjs`의 `runtimeSecrets`가 빌드 산출물·클라이언트 유출을 감시).
3. **엄격한 CSP 유지**: 외부 CDN·폰트 서버·`unsafe-eval`을 추가하지 않는다. 모든 `.glb`·폰트·Three.js 번들은 동일 출처(`'self'`)에서 서빙한다.
4. **잠금 파일 및 프리플라이트 통과**: 의존성 변경 시 `package-lock.json` v3 무결성과 `node scripts/security-preflight.mjs` 통과를 반드시 확인한다.
5. **Blender `.glb` 재추출 시 단위 스케일 유지**: `art/blender/export_web.py`와 `art/blender/atelier_props.py`의 단위 스케일 컨테이너 병합 방식을 유지해야 웹 카메라 프레이밍이 틀어지지 않는다.

---

## 5. 관련 문서 & 주요 커밋 인덱스

### 세부 개발기 및 운영 문서
- [docs/devlog.md](devlog.md) — 전체 연대기 개발기 (**43장** 3D 겨울 우체국·미니룸·Win95·타자기, **44장** 멀티 인증, **45장** 5개 플랫폼 공식 문서 감사 및 운영 배포)
- [docs/atelier-3d-devlog.md](atelier-3d-devlog.md) — Blender 모델링, 바운딩 박스 버그 수정, Three.js 상호작용 및 라이트/다크 테마 동기화 상세 개발기
- [docs/multi-auth-devlog.md](multi-auth-devlog.md) — 5개 플랫폼 공식 문서 링크, 2026 콘솔 메뉴 경로, 공식 에러 코드(`KOE004`~`KOE320`, GitHub, Resend `401`~`429`, Google `G04`/`G07`) 장애 진단표
- [docs/deploy.md](deploy.md) — Cloudflare Workers Builds CI/CD 및 배포 절차
- [art/blender/README.md](../art/blender/README.md) — Blender `.blend` ↔ `.glb` 재생성 명령 안내
- [.env.example](../.env.example) — Worker 런타임 환경 변수 템플릿

### 최근 주요 커밋 (main)
| 커밋 | 내용 |
| --- | --- |
| `47f0a06` | PR `#6` 머지: 5개 플랫폼 공식 문서 감사 기반 워커 보강(`b8bacae`) + 공식 운영자 가이드·개발기 45장(`5b67620`) |
| `6366466` | PR `#5` 머지: 3D 아틀리에(`f2f8522`, `5864019`, `5f05091`) + 멀티 인증(`fa186df`) + 개발기(`e4a7b95`) — 이슈 `#2`, `#3`, `#4` 해결 |

---

## 6. 새 대화(`@cloudflare` MCP) 바로 시작용 프롬프트

새 대화를 연 뒤 아래 문장을 그대로 붙여넣으면 즉시 이어서 진행할 수 있다.

```text
@cloudflare docs/handover-2026-12.md 읽고 이어서 진행해 줘.
1) adieu2026 Worker 설정·도메인·바인딩·런타임 변수/시크릿 현황(값은 출력하지 말고 키 목록만)과 rhee.life DNS 상태 점검
2) 카카오/GitHub/Resend 활성화에 필요한 Cloudflare 설정(Resend DNS 포함) 바로 도와줘
```
