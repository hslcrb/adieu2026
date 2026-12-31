# Adieu 2026 · 아듀 2026

[다섯 앱의 Google 로그인과 사설 API 개발기](docs/mesh.md) · [선택한 편지 한 통을 다른 앱에서도 읽기](docs/letter-copy-devlog.md)

[adieu2026.rhee.life](https://adieu2026.rhee.life)에서 한 해의 사진 사이를 지나 [겨울 우체국](https://adieu2026.rhee.life/#post-office)에 도착합니다. 로그인하고 보관함을 열면 첫 화면에서 내 사진, 회고와 받은 편지를 볼 수 있습니다. 친구에게 보여 줄 기록은 연말결산과 미니홈피에서 각각 고릅니다.

![눈 내린 아듀 우체국](public/atelier/station.webp)

- [롤링페이퍼](https://adieu2026.rhee.life/rolling)에서 새해 종이를 만들거나 친구의 16자리 코드와 링크로 참여해요. 아듀의 암호화 방에서는 글꼴을 고르고 손으로도 적을 수 있어요. [저장 방식과 개발기](docs/rolling-paper-design.md)
- [편지와 썰매](https://adieu2026.rhee.life/letters)에서 나나 친구에게 편지를 예약하고, 카카오 기프티콘 선물을 3D 산타·루돌프 썰매에 실어 보내요.
- [2026 회고](https://adieu2026.rhee.life/review)에서 Google·Apple 캘린더와 메모 기록을 불러와 일곱 질문으로 한 해를 엮어요.
- [2026 엽서 달력](https://adieu2026.rhee.life/postcards)에서 날마다 사진 한 장을 올려 앞뒤로 뒤집는 인터랙티브 엽서를 모아요.

[내 계정](https://adieu2026.rhee.life/account) · [내보내기](https://adieu2026.rhee.life/export) · [Blender 작업 원본](art/blender) · [전면 개편 개발기·작업 트래커](docs/overhaul-2026-devlog.md) · [개발기](docs/devlog.md) · [3D 아틀리에 개발기](docs/atelier-3d-devlog.md) · [프로필·보안 강화 개발기](docs/profile-photo-security-devlog.md) · [인수인계 개발기](docs/handover-2026-12.md)

## 로그인과 기억의 열쇠

처음 방문했다면 [그림으로 보는 기록 보호 안내](https://adieu2026.rhee.life/security)에서 보관함과 링크, 편지, 내보낸 파일을 비교할 수 있습니다. [보안 구조와 한계](docs/security.md)에는 실제 저장 항목과 기간, 예외, 위협별 보호 범위, 코드와 시험의 근거를 정리했습니다.

[기록을 잠그는 수학](https://adieu2026.rhee.life/security/math)에서 예제 암호문을 바꿔 보고 패스키의 서명과 PRF, HKDF, AES-GCM, 편지의 타원곡선 연산을 검산할 수 있습니다.

두 기기에서 패스키가 같은 결과를 내는지 [기억의 열쇠 호환성 시험](https://adieu2026-key-check.dlghtp581.workers.dev/)에서 미리 확인할 수 있습니다. 시험용 키와 실제 금고는 서로 독립적입니다. [기기별 검증 기록](docs/security-reform-evidence.md)과 [현재 운영 빌드](https://adieu2026.rhee.life/build-info.json)도 확인할 수 있습니다.

**Google 계정**으로 본인 계정을 확인합니다. 새 보관함에서는 **기억의 열쇠**가 기록을 엽니다. 기기에서 지문이나 얼굴, 화면 잠금으로 패스키 사용을 확인합니다. 브라우저와 패스키 제공자가 모두 [WebAuthn PRF](https://www.w3.org/TR/webauthn-3/#prf-extension)를 지원해야 합니다. 운영 OAuth 설정은 [배포 안내](docs/deploy.md)를 참고하세요.

| 상황 | 진행 방법 |
| --- | --- |
| 처음 가입할 때 | Google 계정으로 로그인하고 **기억의 열쇠 만들기**를 선택합니다. 패스키를 등록하고 같은 열쇠로 두 번 확인합니다. 두 번째 확인에서 임시 사본을 다시 열어 본 뒤 설정을 마칩니다. |
| 기존 보관함을 쓸 때 | 전환 전에는 이전 서버 관리형 열쇠로 기록을 엽니다. 직접 옮기려면 **내 계정 → 기억의 열쇠로 전환 → 동의하고 기록 옮기기**를 선택합니다. Google 재인증이 필요할 수 있습니다. |
| 새 기기에서 열 때 | 같은 Google 계정으로 로그인한 뒤 등록한 패스키를 선택합니다. 패스키 동기화와 PRF 지원 여부는 기기와 브라우저에 따라 다릅니다. 사용할 수 있는 다른 등록 기기나 미리 활성화한 개인 복구 키도 이용할 수 있습니다. |
| 자리를 비울 때 | **내 계정 → 지금 잠그기**를 선택합니다. 새 방식의 금고는 15분간 입력이 없어도 잠깁니다. 보내지 않은 편지는 초안으로 저장되지 않습니다. |

**전환은 본인이 선택합니다.** 기존 기록을 처음 열 때 과거에 사용한 브라우저의 열쇠가 필요한 경우가 있습니다. 이 과정과 패스키 금고로 옮기는 절차는 별개입니다. 이관을 마친 계정은 이전 서버 열쇠로 돌아갈 수 없습니다. 기존에 발행한 링크와 편지함을 유지하며 과거에 만들어진 백업이나 사본의 보호 방식까지 소급해서 바꾸지는 못합니다.

열쇠를 만든 뒤 예비 패스키를 추가하거나 복구 키를 발급해 안전한 곳에 보관하고 활성화하세요. 복구 키는 계정 인증 후 금고를 열 때 씁니다. 등록한 패스키와 사용 가능한 복구 키를 모두 잃으면 다시 로그인해도 기존 기록을 복구할 수 없습니다.

정상 코드에서 패스키의 비밀 출력과 새 금고의 평문 열쇠는 브라우저 안에서만 처리합니다. 변조된 웹 코드, 기기 침해, 내보낸 파일과 공유된 사본은 별도로 고려해야 합니다. [보안 개혁 기획서](docs/security-reform-plan.md) · [암호문 형식](docs/envelopes.md) · [패스키 검증 기록](docs/webauthn-devlog.md)

## 로컬 개발

Node.js 24와 npm을 사용합니다. 저장소 루트에서 시작하세요.

```sh
npm ci
npm run dev
```

Next.js 개발 서버에서 첫 화면과 `/design-system`, 안내 페이지를 볼 수 있습니다. 로그인과 저장 API는 같은 출처에 연결한 Cloudflare Worker가 담당합니다. Next.js만 실행하면 사용할 수 없습니다. 개발용 인증 정보와 데이터는 운영 환경과 분리하세요.

보안 검사와 자동 테스트에는 실제 계정이나 패스키, Cloudflare 토큰이 필요하지 않습니다.

```sh
node scripts/security-preflight.mjs
npm test
npm run typecheck
```

정적 파일은 `out/`, API와 공유 경로를 처리하는 Worker는 `dist/worker.mjs`에 만듭니다. 마지막 명령은 업로드 없이 두 산출물을 검사합니다.

```sh
npm run build
npm run worker
node scripts/deploy.mjs --check
```

운영 배포는 Cloudflare Workers Builds의 `main` 트리거를 사용합니다. 별도 프리뷰는 공개 화면만 제공하고 인증, 저장, 공유 경로를 차단합니다. [설정 예시](.env.example) · [배포 안내](docs/deploy.md) · [운영 점검](docs/operations-security.md) · [개발기](docs/devlog.md)

사진은 기기에서 축소합니다. 개인 기록에는 약 1.4 MB의 저장 한도가 있습니다. 서비스의 저장과 요청량은 [Cloudflare Workers Free와 SQLite Durable Objects의 한도](https://developers.cloudflare.com/durable-objects/platform/pricing/)를 따릅니다.

## 디자인과 자료

[롤링페이퍼 디자인·참고 출처](docs/rolling-paper-design.md)에서 클립보드, 겨울 배경, 한글 손글씨와 직접 쓰기 입력의 작업 기록을 볼 수 있습니다.

[겨울 우체국, 미니룸, CRT 컴퓨터, 기계식 타자기와 소품 3종](art/blender/README.md)은 Blender에서 직접 모델링해 WebGL(Three.js) 실시간 3D 장면으로 구현했습니다. 원본 `.blend`, 웹용 `.glb`, 재질·조명 스크립트까지 함께 공개합니다. 라이트(겨울 낮)·다크(겨울 밤) 테마가 2D 화면과 3D 광원·눈송이 셰이더에 동시에 반영됩니다. 사진첩의 기본 표지는 이 프로젝트를 위해 생성한 추억 사진입니다.

기본 제목과 본문에는 [고운바탕](https://noonnu.cc/font_page/733), 메뉴와 버튼에는 [Pretendard GOV](https://github.com/orioncactus/pretendard)를 씁니다. 두 글꼴은 SIL Open Font License 1.1로 배포하고, 브라우저에서 외부 글꼴 서버에 접속하지 않도록 프로젝트 안에 둡니다. [글자 시편](https://adieu2026.rhee.life/design-system#type)에서 여섯 가지 글자 설정을 비교하고, [피드 예시](https://adieu2026.rhee.life/design-system#feed)에서 가상의 기록으로 화면을 시험할 수 있습니다. 스티커는 자체 제작한 SVG이며 조작 아이콘은 [Lucide](https://lucide.dev/license)를 사용합니다.

[디자인 시스템](https://adieu2026.rhee.life/design-system) · [개인정보처리방침](https://adieu2026.rhee.life/privacy) · [이용약관](https://adieu2026.rhee.life/terms) · [도움말](https://adieu2026.rhee.life/help)

[검색 등록 개념도와 운영 접근 점검](docs/search.md)
