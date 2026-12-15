# Adieu 2026 · 아듀 2026

[adieu2026.rhee.life](https://adieu2026.rhee.life)에서 올해의 한 장면, 사람, 마음을 기록하고 친구와 나눕니다. 한국 시각을 기준으로 한 해의 끝과 새해를 셉니다.

![추억 사진과 함께 시작하는 아듀 2026](docs/memories.jpg)

- **돌아보기**에서 일곱 질문을 순서대로 쓰거나 질문을 건너뜁니다. 달력에 저장한 제목을 불러올 수도 있습니다.
- **다이어리**에 내 사진을 최대 네 장 올리고, 스티커를 붙이고 옮깁니다. 공유 미리보기에서 친구에게 보여 줄 답변과 사진을 직접 선택합니다.
- **미니홈피**에서 대문 글을 쓰고 별도의 주소를 만듭니다. 결과와 미니홈피는 꾸미기 설정과 원본을 함께 쓰되 각각 발행한 시점의 내용만 보여 줍니다.
- **편지함**에서 받은 편지를 열고 친구의 링크로 편지를 보냅니다. 공유 페이지를 읽은 친구는 로그인 후 봉투에 담아 보낼 수 있습니다. 보내는 이름은 본인 인증을 거치지 않은 별명입니다.
- **캘린더**에 일정, 책, 구입한 물건을 기록합니다. [가져오기 안내](docs/calendar.md)대로 Google Calendar의 ICS 또는 ZIP 파일을 쓰거나 CSV를 주고받습니다. Google 로그인 시 캘린더 접근 권한을 요청하지 않으며 일정은 자동으로 동기화되지 않습니다.

## 로그인과 기록

첫 화면에서 Google 심볼 옆 **로그인**을 선택합니다. 처음이면 계정이 만들어지고, 다른 기기에서도 같은 Google 계정으로 인증하면 서버에 저장한 기록을 이어서 엽니다. 이전 버전에서 Google에 연결한 보관함은 쓰던 브라우저에서 처음 한 번 열면 자동 이관됩니다. 브라우저에만 남아 있던 열쇠가 없어졌다면 과거 기록을 자동으로 여는 데 한계가 있습니다.

[회고](https://adieu2026.rhee.life/review) · [다이어리](https://adieu2026.rhee.life/diary) · [캘린더](https://adieu2026.rhee.life/calendar) · [편지함](https://adieu2026.rhee.life/letters) · [미니홈피](https://adieu2026.rhee.life/my-home) · [내 계정](https://adieu2026.rhee.life/account) · [내보내기](https://adieu2026.rhee.life/export)

**예약 편지**는 미래의 나에게 또는 친구의 링크를 통해 보냅니다. 서버의 도착 시각이 되면 편지함에 나타납니다. 접수한 예약 편지는 수정하거나 취소하거나 개별 삭제할 수 없습니다. 수신자 계정이 삭제되면 편지함도 함께 삭제됩니다.

공유 주소는 `/result/<id>#<key>`와 `/home/<id>#<key>`입니다. 앱이 자동으로 만료시키지 않습니다. 전체 주소를 받은 사람은 누구나 읽을 수 있으므로 믿을 수 있는 친구에게만 보내세요. 공유를 닫아도 이미 저장한 사본은 회수할 수 없습니다. 보호 범위와 한계는 [보안 설계](docs/security.md)에 적었습니다.

## 개발

Node.js 24와 npm을 사용합니다.

```sh
npm ci
npm run dev
```

Next 개발 서버만 실행하면 랜딩, 디자인 시스템 및 안내 페이지를 볼 수 있습니다. 전체 서비스는 Next.js의 정적 빌드와 같은 출처의 Cloudflare Worker를 함께 사용합니다.

가입과 로그인을 사용하려면 [설정 예시](.env.example)의 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VAULT_WRAPPING_KEY`을 Worker에 설정해야 합니다. 운영 환경의 Google OAuth 리디렉션 URI는 `https://adieu2026.rhee.life/api/auth/google/callback`입니다. 실제 인증 정보는 저장소나 클라이언트 번들에 넣지 마세요. 인증 정보가 없으면 회원가입과 로그인을 사용할 수 없습니다.

```sh
npm test
npm run typecheck
npm run build
npm run worker
```

`out/`은 정적 파일, `dist/worker.mjs`는 API와 공유 경로를 처리하는 번들입니다. [배포 안내](docs/deploy.md)와 [개발기](docs/devlog.md)를 참고하세요. 원본 사진을 기기에서 축소한 뒤 캘린더를 포함한 개인 보관함 전체에 약 1.4 MB의 제한을 적용합니다. 저장 한도와 트래픽은 [Cloudflare Workers Free와 SQLite Durable Objects의 제한](https://developers.cloudflare.com/durable-objects/platform/pricing/)을 따릅니다.

## 디자인과 자료

![한여름의 별밤과 은하수](docs/midsummer.jpg)

첫 화면은 사용자가 제공한 Luma 화면과 녹화본의 인터랙션을 참고했습니다. 참고 자료 자체는 배포하지 않습니다. 추억 사진은 이 프로젝트용으로 생성한 이미지이며 불꽃 영상, 배경과 푸터의 입자 효과는 코드로 만들었습니다. 푸터 문구와 귀속 표기는 의뢰인이 제공한 한국어 카피입니다. 노벨 강연의 공식 번역으로 검증한 문장은 아닙니다.

글꼴은 [Pretendard GOV](https://github.com/orioncactus/pretendard)를 사용합니다. SIL Open Font License 1.1로 배포됩니다. 스티커는 자체 제작한 SVG이며 조작 아이콘은 [Lucide](https://lucide.dev/license)를 사용합니다.


[디자인 시스템](https://adieu2026.rhee.life/design-system) · [개인정보처리방침](https://adieu2026.rhee.life/privacy) · [이용약관](https://adieu2026.rhee.life/terms) · [도움말](https://adieu2026.rhee.life/help)

‘내 계정 → 내 기록 내보내기’에서 PDF, ZIP, Markdown, HTML, JSON을 내려받을 수 있습니다. 계정 키와 공유 링크 열쇠는 포함되지 않습니다. 내보낸 파일은 평문입니다. [설정 예시](.env.example)와 [배포 안내](docs/deploy.md)를 확인하세요. 프로덕션은 Cloudflare Workers Builds에서 main에 푸시할 때 자동으로 빌드합니다.
