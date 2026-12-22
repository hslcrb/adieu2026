# Adieu 2026 인수인계 개발기 (2026-12-21 기준)

이 문서는 **3D 아틀리에 전면 전환**, **라이트/다크 테마 동기화**, **Google OAuth 2.0 + WebAuthn PRF 패스키 단일 인증 정리**, **Cloudflare Workers 운영 배포 및 DNS 점검**까지 모두 완료된 시점의 최신 운영 스냅샷과 유지보수 기준을 정리한 문서다.

---

## 1. 현재 운영 상태 스냅샷

| 항목 | 현재 상태 (2026-12-21 검증 완료) |
| --- | --- |
| **운영 도메인** | `https://adieu2026.rhee.life` (Cloudflare Worker `adieu2026`) |
| **배포 방식** | GitHub `hslcrb/adieu2026` `main` → **Cloudflare Workers Builds (`Workers Builds: adieu2026`)** 자동 빌드·배포 |
| **인증 방식** | **Google OAuth 2.0 단일 로그인** + WebAuthn PRF 패스키 종단간 암호화(E2EE) 금고 *(카카오·GitHub·이메일 OTP는 운영 단순화를 위해 47장에서 철회)* |
| **Cloudflare MCP 점검** | `adieu2026` 바인딩(`ASSETS`·`VAULT`·`API_LIMIT`), `VAULT_WRAPPING_KEY` 보존, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` 활성, `rhee.life` DNS 및 `_dmarc.rhee.life` 점검 완료 |
| **실운영 상태** | `GET /api/auth/status` 기준 `googleEnabled: true` · `/favicon.ico` HTTP 200 (`image/x-icon`) · `.glb` 7종 모두 HTTP 200 (`model/gltf-binary`) · **미설정 외부 시크릿 0건** |

---

## 2. 현재 아키텍처 지도

### 2.1 Blender 3D 모델링 파이프라인 & 실시간 인터랙티브 3D
정적 `station.webp` 이미지를 없애 브라우저에서 이미지 선택·드래그가 되지 않도록 하고, Blender Cycles 원본 감성을 그대로 유지한 실시간 Three.js(r187) WebGL 장면을 구축했다.

| 영역 | 핵심 파일 | 구현 내용 |
| --- | --- | --- |
| **Blender 원본 & 추출** | [art/blender/export_web.py](../art/blender/export_web.py), [art/blender/atelier_props.py](../art/blender/atelier_props.py), [art/blender/README.md](../art/blender/README.md) | 7종 `.glb` 생성 (`public/atelier/models/{station,house,mail,book,miniroom,computer,typewriter}.glb`). 메쉬 병합 시 하위 스케일 상속으로 바운딩 박스가 팽창하는 버그를 **단위 스케일 컨테이너 병합**으로 해결. |
| **3D 로더 & 보안 MIME** | [lib/three-atelier.ts](../lib/three-atelier.ts), [scripts/security.mjs](../scripts/security.mjs) | GLTF 로더, 텍스처·조명 유틸, `.glb` → `model/gltf-binary` 및 `.ico` → `image/x-icon` MIME 등록. |
| **메인 3D 겨울 우체국** | [components/PostOfficeScene.tsx](../components/PostOfficeScene.tsx), [components/Hero.tsx](../components/Hero.tsx), [components/Keepsake3D.tsx](../components/Keepsake3D.tsx) | 우체통 클릭(밀랍 봉투 투입 + 줌인 → `/letters`), 우체국 건물 클릭(붉은 문 개방 + 실내등 + 줌인 → `/my-home`), 금박 회고록 클릭(표지 펼침 + 줌인 → `/review`), 가로등·전나무·굴뚝 클릭 반응. 그림자 캐스터를 핵심 랜드마크 5종으로 제한해 소프트웨어 WebGL 성능 최적화. |
| **3D 미니룸 & Win95 CRT** | [components/MiniRoom3D.tsx](../components/MiniRoom3D.tsx), [components/Win95Computer.tsx](../components/Win95Computer.tsx), [components/MiniRoom.tsx](../components/MiniRoom.tsx) | 미니룸 책상 위 CRT 컴퓨터 클릭 시 줌인 → 형광선 워밍업 + 레트로 차임 → Windows 95 감성 가상 OS(`아듀 우체국 95`, 시작 메뉴·작업표시줄·테마 전환·편지함 접속 창·전원 종료 소멸 효과). |
| **3D 기계식 타자기** | [components/Typewriter3D.tsx](../components/Typewriter3D.tsx), [components/Typewriter.tsx](../components/Typewriter.tsx) | 키 입력 시 대응 황동 테두리 키캡 눌림, 활자 해머 타격, 리본 스풀 회전, 캐리지 이동, 줄바꿈 리턴 레버 연동. |
| **라이트/다크 테마 동기화** | [components/Atmosphere.tsx](../components/Atmosphere.tsx), [components/Snowfall.tsx](../components/Snowfall.tsx), [app/winter.css](../app/winter.css) | `겨울 밤(dark)` ↔ `겨울 낮(light)` 전환이 2D 토큰, 눈송이 셰이더(`daylight` uniform), 3D 스카이·태양광/달빛·가로등·창문에 동시 반영. |

### 2.2 Google OAuth 2.0 + 패스키 E2EE 인증 · 암호화 프로필 사진 · 보안 강화
| 영역 | 핵심 파일 | 구현 내용 |
| --- | --- | --- |
| **Google OAuth 2.0 (PKCE)** | [worker/google.ts](../worker/google.ts), [worker/auth.ts](../worker/auth.ts), [worker/api.ts](../worker/api.ts) | PKCE(`S256`) + `nonce` + OIDC `id_token` 검증, 1회용 로그인 티켓(`__Host-adieu-google`) → 30일 세션(`__Host-adieu`), 콜백 Rate Limit(`cb:<ip>`). |
| **패스키 금고 & E2EE** | [worker/webauthn.ts](../worker/webauthn.ts), [worker/memory-api.ts](../worker/memory-api.ts), [lib/envelopes.ts](../lib/envelopes.ts) | WebAuthn PRF 기반 클라이언트 금고 암호화, 레코드 도메인 분리(`diary`/`ring`/`owner`/`avatar` 타입 3~6), 레거시 보관함 선택적 이관 지원. |
| **암호화 프로필 사진 백엔드·UI** | [worker/avatar-api.ts](../worker/avatar-api.ts), [lib/avatar.ts](../lib/avatar.ts), [lib/image-security.ts](../lib/image-security.ts), [components/AvatarUploader.tsx](../components/AvatarUploader.tsx) | 전용 `GET`/`PUT`/`DELETE /api/avatar` + 독립 DO(`avatar:<id>`), 매직바이트·픽셀폭탄·EXIF 제거 파이프라인, CAS 동시성, 키 회전 자동 재봉인, 계정 삭제 시 완전 파기, 공유 시 `shareAvatar` 명시적 opt-in. |
| **전 계층 보안 강화** | [worker/web-security.ts](../worker/web-security.ts), [public/_headers](../public/_headers), [scripts/security.mjs](../scripts/security.mjs), [scripts/security-preflight.mjs](../scripts/security-preflight.mjs) | `Sec-Fetch-Site !== 'same-origin'`(타 `*.rhee.life` 서브도메인 차단)·`Sec-Fetch-Dest` 차단, JSON 프로토타입 오염 거부, `COOP`/`CORP`/`OAC`/`X-Permitted-Cross-Domain-Policies` 강제, 정적 DOM XSS 싱크 차단, Cloudflare 엣지 Min TLS 1.2 · Always HTTPS · HSTS 활성화. |
| **원클릭 로그인 UI** | [components/Adieu.tsx](../components/Adieu.tsx), [components/Member.tsx](../components/Member.tsx), [components/member/AccountElements.tsx](../components/member/AccountElements.tsx) | 별도 로그인 모달 없이 첫 화면과 보호 페이지에서 Google 버튼 한 번으로 즉시 로그인. |

---

## 3. Cloudflare 운영 현황 (2026-12-21 `@cloudflare` MCP 검증 완료)

1. **Worker `adieu2026` & Workers Builds**:
   - 커스텀 도메인 `adieu2026.rhee.life`(SSL 활성, `workers.dev` 비활성), `main` 자동 빌드 트리거(`adieu2026 main`) 정상.
   - `Settings → Build` 사용자 빌드 변수 0건 (런타임 시크릿 혼입 없음).
2. **런타임 바인딩 및 키 목록 *(값 미출력)***:
   - 인프라: `ASSETS`(`assets`), `VAULT`(`durable_object_namespace`, `VaultStorage`), `API_LIMIT`(`ratelimit`, 60 req/60s).
   - 변수/시크릿: `SHELL_CSP`(`plain_text`), **`VAULT_WRAPPING_KEY`(`secret_text`, 보존 확인)**, `GOOGLE_CLIENT_ID`(`secret_text`), `GOOGLE_CLIENT_SECRET`(`secret_text`).
   - [scripts/security.mjs](../scripts/security.mjs)의 `keep_bindings: ['secret_text', 'plain_text']`로 재배포 시 모든 런타임 변수·시크릿 유지.
3. **`rhee.life` DNS · 엣지 TLS · 정적 자산**:
   - `adieu2026.rhee.life` `AAAA 100::`(`proxied: true`) 정상.
   - 엣지 보안: `min_tls_version: 1.2`, `always_use_https: on`, `strict_transport_security: enabled (max_age=31536000, nosniff=true)`.
   - 루트 `rhee.life` Cloudflare Email Routing(`MX`/`SPF`/`DKIM`) + `_dmarc.rhee.life`(`v=DMARC1; p=none;`, `DNS only`) 완료.
   - [public/favicon.ico](../public/favicon.ico) 추가 완료 (실운영 HTTP 200).

---

## 4. 절대 깨뜨리면 안 되는 불변 원칙 (Guardrails)

1. **`VAULT_WRAPPING_KEY` 보존**: 기존 Google 레거시 보관함이 남아 있는 한 운영 `VAULT_WRAPPING_KEY`를 절대 회전·삭제하지 않는다.
2. **Build 변수 vs Runtime 시크릿 엄격 분리**: Google OAuth·Vault 비밀값은 오직 Worker 런타임 `Settings → Variables and Secrets`에만 둔다(`scripts/security.mjs`의 `runtimeSecrets`가 빌드 산출물·클라이언트 유출을 감시).
3. **엄격한 CSP 유지**: 외부 CDN·폰트 서버·`unsafe-eval`을 추가하지 않는다. 모든 `.glb`·폰트·Three.js 번들은 동일 출처(`'self'`)에서 서빙한다.
4. **잠금 파일 및 프리플라이트 통과**: 의존성 변경 시 `package-lock.json` v3 무결성과 `node scripts/security-preflight.mjs` 통과를 반드시 확인한다.
5. **Blender `.glb` 재추출 시 단위 스케일 유지**: `art/blender/export_web.py`와 `art/blender/atelier_props.py`의 단위 스케일 컨테이너 병합 방식을 유지해야 웹 카메라 프레이밍이 틀어지지 않는다.

---

## 5. 관련 문서 인덱스

- [docs/devlog.md](devlog.md) — 전체 연대기 개발기 (**43장** 3D 아틀리에, **44~45장** 멀티 인증 실험·감사 기록, **46장** Cloudflare MCP 점검·favicon.ico, **47장** Google 단일 인증 복귀, **48장** 암호화 프로필 사진 및 전 계층 보안 강화, **49장** E2EE 전수 감사·무메타데이터·무백도어 원칙)
- [docs/e2ee-security-audit-devlog.md](e2ee-security-audit-devlog.md) — E2EE 정책 대비 미달·능가 전수 대조표 및 무백도어·영장·위기신호 대응 추론 개발기
- [docs/profile-photo-security-devlog.md](profile-photo-security-devlog.md) — 암호화 프로필 사진 백엔드 대안 비교, 위협 모델링, 전 계층 보안 강화 추론·판단 개발기
- [docs/atelier-3d-devlog.md](atelier-3d-devlog.md) — Blender 모델링, 바운딩 박스 버그 수정, Three.js 상호작용 및 라이트/다크 테마 동기화 상세 개발기
- [docs/deploy.md](deploy.md) — Cloudflare Workers Builds CI/CD 및 Google OAuth 배포 절차
- [art/blender/README.md](../art/blender/README.md) — Blender `.blend` ↔ `.glb` 재생성 명령 안내
- [.env.example](../.env.example) — Worker 런타임 환경 변수 템플릿
