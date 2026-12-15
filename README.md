# Adieu 2026 · 아듀 2026

[adieu2026.rhee.life](https://adieu2026.rhee.life)에서 올해의 한 장면, 사람, 마음을 기록하고 친구와 나눕니다. 한국 시각을 기준으로 한 해의 끝과 새해를 셉니다.

![추억 사진과 함께 시작하는 아듀 2026](docs/memories.jpg)

- **돌아보기**에서 일곱 질문을 순서대로 쓰거나 질문을 건너뜁니다. 달력에 저장한 제목을 불러올 수도 있습니다.
- **다이어리**에 내 사진을 최대 네 장 올리고, 스티커를 붙이고 옮깁니다. 공유 미리보기에서 친구에게 보여 줄 답변과 사진을 직접 선택합니다.
- **미니홈피**에서 대문 글을 쓰고 별도의 주소를 만듭니다. 결과와 미니홈피는 꾸미기 설정과 원본을 함께 쓰되 각각 발행한 시점의 내용만 보여 줍니다.
- **편지함**에서 받은 편지를 열고 친구의 링크로 편지를 보냅니다. 공유 페이지를 읽은 친구는 로그인하고 보관함을 연 뒤 답장을 보낼 수 있습니다. 보내는 이름은 본인 인증을 거치지 않은 별명입니다.
- **캘린더**에 일정, 책, 구입한 물건을 기록합니다. [가져오기 안내](docs/calendar.md)대로 Google Calendar의 ICS 또는 ZIP 파일을 쓰거나 CSV를 주고받습니다. Google 로그인 시 캘린더 접근 권한을 요청하지 않으며 일정은 자동으로 동기화되지 않습니다.

[회고](https://adieu2026.rhee.life/review) · [다이어리](https://adieu2026.rhee.life/diary) · [캘린더](https://adieu2026.rhee.life/calendar) · [편지함](https://adieu2026.rhee.life/letters) · [미니홈피](https://adieu2026.rhee.life/my-home) · [내 계정](https://adieu2026.rhee.life/account) · [내보내기](https://adieu2026.rhee.life/export)

**예약 편지**는 미래의 나에게 또는 친구의 링크를 통해 보냅니다. 서버의 도착 시각이 되면 편지함에 나타납니다. 접수한 예약 편지는 수정하거나 취소하거나 개별 삭제할 수 없습니다. 수신자 계정이 삭제되면 편지함도 함께 삭제됩니다.

공유 주소는 `/result/<id>#<key>`와 `/home/<id>#<key>`입니다. 앱이 자동으로 만료시키지 않습니다. 전체 주소를 받은 사람은 누구나 읽을 수 있으므로 믿을 수 있는 친구에게만 보내세요. 공유를 닫아도 이미 저장한 사본은 회수할 수 없습니다. 공유를 위해 별도로 발행한 사본은 개인 금고를 잠가도 계속 열립니다.

**내 계정 → 내 기록 내보내기**에서 PDF, ZIP, Markdown, HTML, JSON을 내려받습니다. 계정 키와 공유 링크의 열쇠는 파일에 넣지 않습니다. 내려받은 파일에는 선택한 기록이 평문으로 들어가므로 보관과 전달에 주의하세요.

## 로그인과 기억의 열쇠

두 기기에서 패스키가 같은 결과를 내는지 [기억의 열쇠 호환성 시험](https://adieu2026-key-check.dlghtp581.workers.dev/)에서 미리 확인할 수 있습니다. 시험용 키와 실제 금고는 서로 독립적입니다. [기기별 검증 기록](docs/security-reform-evidence.md)과 [현재 운영 빌드](https://adieu2026.rhee.life/build-info.json)도 확인할 수 있습니다.

Google은 계정을 확인합니다. 새 보관함에서는 **기억의 열쇠**가 기록을 엽니다. 기기에서 지문이나 얼굴, 화면 잠금으로 패스키 사용을 확인합니다. 브라우저와 패스키 제공자가 모두 [WebAuthn PRF](https://www.w3.org/TR/webauthn-3/#prf-extension)를 지원해야 합니다.

| 상황 | 진행 방법 |
| --- | --- |
| 처음 가입할 때 | Google로 로그인하고 **기억의 열쇠 만들기**를 선택합니다. 패스키를 등록하고 같은 열쇠로 두 번 확인합니다. 두 번째 확인에서 임시 사본을 다시 열어 본 뒤 설정을 마칩니다. |
| 기존 보관함을 쓸 때 | 전환 전에는 이전 서버 관리형 열쇠로 기록을 엽니다. 직접 옮기려면 **내 계정 → 기억의 열쇠로 전환 → 동의하고 기록 옮기기**를 선택합니다. Google 재인증이 필요할 수 있습니다. |
| 새 기기에서 열 때 | 같은 Google 계정으로 로그인한 뒤 등록한 패스키를 선택합니다. 패스키 동기화와 PRF 지원 여부는 기기와 브라우저에 따라 다릅니다. 사용할 수 있는 다른 등록 기기나 미리 활성화한 개인 복구 키도 이용할 수 있습니다. |
| 자리를 비울 때 | **내 계정 → 지금 잠그기**를 선택합니다. 새 방식의 금고는 15분간 입력이 없어도 잠깁니다. 보내지 않은 편지는 초안으로 저장되지 않습니다. |

**전환은 본인이 선택합니다.** 기존 기록을 처음 열 때 과거에 사용한 브라우저의 열쇠가 필요한 경우가 있습니다. 이 과정과 패스키 금고로 옮기는 절차는 별개입니다. 이관을 마친 계정은 이전 서버 열쇠로 돌아갈 수 없습니다. 기존에 발행한 링크와 편지함을 유지하며 과거에 만들어진 백업이나 사본의 보호 방식까지 소급해서 바꾸지는 못합니다.

열쇠를 만든 뒤 예비 패스키를 추가하거나 복구 키를 발급해 안전한 곳에 보관하고 활성화하세요. 복구 키는 Google 인증 후 금고를 열 때 씁니다. 등록한 패스키와 사용 가능한 복구 키를 모두 잃으면 Google에 다시 로그인해도 기존 기록을 복구할 수 없습니다.

정상 코드에서 패스키의 비밀 출력과 새 금고의 평문 열쇠는 브라우저 안에서만 처리합니다. 변조된 웹 코드, 기기 침해, 내보낸 파일과 공유된 사본은 별도로 고려해야 합니다. [보안 개혁 기획서](docs/security-reform-plan.md) · [암호문 형식](docs/envelopes.md) · [패스키 검증 기록](docs/webauthn-devlog.md)

## 로컬 개발

Node.js 24와 npm을 사용합니다. 저장소 루트에서 시작하세요.

```sh
npm ci
npm run dev
```

Next.js 개발 서버에서 첫 화면과 `/design-system`, 안내 페이지를 볼 수 있습니다. 로그인과 저장 API는 같은 출처에 연결한 Cloudflare Worker가 담당합니다. Next.js만 실행하면 사용할 수 없습니다. 개발용 인증 정보와 데이터는 운영 환경과 분리하세요.

보안 검사와 자동 테스트에는 실제 Google 계정이나 패스키, Cloudflare 토큰이 필요하지 않습니다.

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

사진은 기기에서 축소합니다. 캘린더를 포함한 개인 기록에는 약 1.4 MB의 저장 한도가 있습니다. 서비스의 저장과 요청량은 [Cloudflare Workers Free와 SQLite Durable Objects의 한도](https://developers.cloudflare.com/durable-objects/platform/pricing/)를 따릅니다.

## 디자인과 자료

![한여름의 별밤과 은하수](docs/midsummer.jpg)

첫 화면은 사용자가 제공한 Luma 화면과 녹화본의 인터랙션을 참고했습니다. 참고 자료 자체는 배포하지 않습니다. 추억 사진은 이 프로젝트용으로 생성한 이미지이며 불꽃 영상, 배경과 푸터의 입자 효과는 코드로 만들었습니다. 푸터 문구와 귀속 표기는 의뢰인이 제공한 한국어 카피입니다. 노벨 강연의 공식 번역 여부는 확인하지 못했습니다.

글꼴은 [Pretendard GOV](https://github.com/orioncactus/pretendard)를 사용합니다. SIL Open Font License 1.1로 배포됩니다. 스티커는 자체 제작한 SVG이며 조작 아이콘은 [Lucide](https://lucide.dev/license)를 사용합니다.

[디자인 시스템](https://adieu2026.rhee.life/design-system) · [개인정보처리방침](https://adieu2026.rhee.life/privacy) · [이용약관](https://adieu2026.rhee.life/terms) · [도움말](https://adieu2026.rhee.life/help)
