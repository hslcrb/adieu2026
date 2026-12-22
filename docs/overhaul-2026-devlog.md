# 아듀 2026 전면 개편 개발기 & 작업 트래커 (Web Art Overhaul)

> **목적**: 기존의 다중 페이지 "웹사이트/플랫폼"(피드·미니홈피·연말결산·다이어리 등)을 해체하고, 검증된 종단간 암호화(E2EE) 백엔드(Google OAuth + WebAuthn PRF 패스키 금고 + Cloudflare Durable Objects SQLite)는 100% 유지하면서 **4가지 순수 인터랙티브 디지털 예술 작품**으로 전면 탈바꿈하는 전 과정과 의사결정 사유를 기록한다.

---

## 1. 작업 진척도 트래커 (Work Tracker)

| 단계 | 작업 영역 | 상태 | 핵심 산출물 | 검증 기준 |
| :--- | :--- | :---: | :--- | :--- |
| **Phase 1** | 전면 개편 아키텍처 설계 및 개발기 트래커 구축 | ✅ 완료 | `docs/overhaul-2026-devlog.md`, `lib/routes.ts`, `lib/diary.ts` | 라우트·데이터 스키마 하위 호환성 유지 |
| **Phase 2** | E2EE 백엔드 확장 (롤링페이퍼 공동 방 + 기프티콘 첨부 편지) | ✅ 완료 | `worker/api.ts`, `worker/index.ts`, `worker/web-security.ts`, `lib/vault.ts`, `lib/rolling.ts`, `lib/gifticon.ts` | Zero-metadata E2EE 유지, 단위 테스트 통과 |
| **Phase 3** | 3D 산타·루돌프 썰매 모델링(Blender 스크립트 + GLB) & 인터랙티브 씬 | ✅ 완료 | `art/blender/sleigh.py`, `public/atelier/models/sleigh.glb`, `components/SantaDeliveryScene.tsx` | WebGL 실시간 렌더링, 루돌프·선물 클릭 인터랙션 및 Web Audio 종소리 |
| **Phase 4** | 작품 ① 롤링페이퍼 공동 필사지 (그룹챗형 돌려쓰기 아트 보드) | ✅ 완료 | `components/RollingPaper.tsx`, `components/RollingPaper.module.css` | E2EE 링크 공유(`/roll/<id>#<key>`), 5.5초 실시간 폴링, 보드/대화 전환 |
| **Phase 5** | 작품 ② 편지와 썰매 (나에게/친구에게 예약 + 기프티콘 선물 언박싱 + 산타 모션) | ✅ 완료 | `components/Letters.tsx`, `components/Letters.module.css`, `lib/gifticon.ts` | EXIF 제거 이미지 압축, 리본 언래핑/바코드 확대, 산타 3D 배달 극장 |
| **Phase 6** | 작품 ③ 2026 한해 회고 (Google·Apple 캘린더/사진 통합) & 작품 ④ 사진 엽서 달력 | ✅ 완료 | `lib/import-2026.ts`, `components/Review.tsx`, `components/PostcardCalendar.tsx` | 클라이언트 전용 `.ics`/`.zip`/텍스트 파싱, 3D 틸트 앞뒤 인터랙티브 엽서 |
| **Phase 7** | 순수 웹아트 공간 셸 통합, 전체 테스트·보안 프리플라이트·빌드 검증 | ✅ 완료 | `components/Adieu.tsx`, `components/AtelierGallery.tsx`, `components/PageFrame.tsx`, `components/Hero.tsx`, `tests/overhaul.test.ts` | `tsc --noEmit`, 128개 테스트, `build`, `worker`, `security:check` 통과 |

---

## 2. 핵심 설계 판단과 사유 (Architectural & Aesthetic Decisions)

### 2.1. "플랫폼"에서 "디지털 예술 작품"으로: Anti-AI-Slop 미학 원칙
- **문제 진단**: 기존 아듀 2026은 피드(`Feed`), 미니홈피(`MiniHome`), 연말결산(`Diary`), 편지함(`Letters`), 회고(`Review`)가 전통적인 웹사이트 탭/서브페이지 구조로 나열되어 있어 "서비스/플랫폼" 인상이 강했다.
- **전면 개편 원칙**:
  1. **네 개의 독립된 공간 작품만 남긴다**: ① 롤링페이퍼(함께 돌려쓰는 그룹 필사지), ② 편지와 썰매(자기/타인/예약 + 산타·루돌프 3D + 카카오 기프티콘 첨부), ③ 2026 회고(구글/애플 캘린더·사진 통합), ④ 2026 사진 엽서 달력(날마다 사진 1장, 앞뒤로 뒤집는 인터랙티브 엽서).
  2. **AI 슬롭(AI Slop) 철저 배제**: 흔한 보라/네온 그라데이션, SaaS 랜딩 히어로, 3열 기능 카드, 이모지 남발, 기계적인 글래스모피즘 대시보드를 일절 쓰지 않는다.
  3. **촉각적 인쇄물 + 겨울 디오라마(Editorial Atelier)**: 로컬 호스팅된 `고운바탕(Gowun Batang)` 세리프와 `Pretendard GOV` 산세리프, 종이 입자 질감(`grain.svg`), 활판 인쇄선, 밀랍 인장(wax seal), 소인(postmark), Web Audio 오르골/종소리, 그리고 실시간 Three.js 3D 겨울 우체국·산타 썰매를 하나의 연속된 전시장(Atelier Stage)으로 엮는다.
  4. **기존 E2EE 보안·법적 페이지 보존**: `/account`, `/export`, `/security`, `/privacy`, `/terms`, `/help`는 메인 UI를 어지럽히지 않는 조용한 콜로폰/금고 서랍으로 접근 가능하게 두어 보안 감사 및 기존 124개 테스트 무결성을 유지한다.

### 2.2. 롤링페이퍼(그룹챗형 돌려쓰기)의 E2EE 백엔드 설계
- **고민과 선택지**:
  - *안 A*: 기존 단일 문서 `/api/share/<id>`를 덮어쓰기(PUT)로 공유 → 여러 친구가 동시에 쓰면 버전 충돌(409) 발생 및 타인이 기존 글을 덮어쓸 위험.
  - *안 B (채택)*: Cloudflare Durable Object(`VaultStorage`)에 **추가 전용(Append-only) E2EE 롤링페이퍼 테이블(`rolling_notes`)**과 `/api/rolling/<roomId>` 엔드포인트 신설.
- **채택 사유**:
  - 방 생성 시 브라우저에서 32바이트 대칭키 `K`를 무작위 생성하고 URL 해시(`/roll/<roomId>#<K>`)로만 공유한다. 서버는 해시 뒤의 `K`를 절대 받지 못한다.
  - 각 메모는 브라우저에서 `AES-GCM`으로 암호화(`AAD = "adieu:v1/rolling/<roomId>/<noteId>"`)되어 서버에 추가된다. 동시 작성 시 충돌이 전혀 없으며, 실시간 그룹챗처럼 5초 주기 자동 폴링으로 친구의 새 엽서가 화면에 자연스럽게 내려앉는다.
  - 스팸/남용 방지를 위해 방당 최대 240개 메모, 분당 20건 속도 제한 및 1메모당 12KB 상한을 Durable Object 내부에서 원자적으로 강제한다.

### 2.3. 예약 편지 + 카카오 기프티콘 이미지 첨부 + 산타·루돌프 3D 모션
- **기프티콘 첨부 사유 및 보안 설계**:
  - 기존 `maxLetter`는 `36,000` 바이트로 텍스트 전용이었다. 카카오 기프티콘(바코드/쿠폰 스크린샷)을 선명하게 읽을 수 있는 수준(WebP/JPEG 900px, 약 80~140KB)으로 첨부하려면 서버 상한을 `260,000` 바이트로 상향해야 한다.
  - **보안 무결성**: 모든 첨부 기프티콘 이미지는 기존 `sanitizeImageFile` 파이프라인(매직바이트 검증 → 캔버스 재인코딩으로 EXIF/메타데이터 완전 소거)을 거친 뒤, 편지 본문과 함께 수신자 ECDH 공개키로 종단간 암호화된다. 서버는 기프티콘이 들었는지조차 알 수 없다.
  - **UX**: 단순 이미지 태그가 아니라, 편지 봉투 안에서 **리본으로 묶인 선물 카드**로 등장하며 리본을 풀어 바코드를 확대해 실제 매장에서 스캔할 수 있게 한다.
- **산타할아버지와 루돌프 3D 인터랙션**:
  - 예약 편지를 단순한 "예약 발송 완료" 토스트로 끝내지 않고, `art/blender/sleigh.py`(Blender 4.0+ 원본 생성 스크립트)와 실제 `public/atelier/models/sleigh.glb` 3D 모델을 제작해 `SantaDeliveryScene.tsx`에서 인터랙티브 3D 겨울 밤하늘 디오라마로 연출한다.
  - 루돌프의 붉게 빛나는 코(PointLight + 발광 셰이더), 산타의 썰매, 묶인 선물 상자(기프티콘), 밀랍 봉인된 편지가 별빛 궤적을 따라 날아가며, 마우스/터치로 시점과 바람을 조절하고 루돌프를 클릭하면 종소리와 별가루가 터진다.

### 2.4. 2026 회고: 구글 캘린더 · 애플 앱 통합 불러오기
- **왜 서버 OAuth 스코프 확장 대신 클라이언트 전용 통합 파서를 택했는가?**
  - 본 저장소는 최근 보안 감사(`e345f3a`)에서 Google OAuth 스코프를 `openid` 단일 범위로 엄격히 축소했다. 서버에 `calendar.readonly` 토큰을 저장하면 Zero-Knowledge 원칙이 깨진다.
  - 대신 브라우저 로컬 메모리에서만 동작하는 **통합 2026 메모리 임포터(`lib/import-2026.ts`)**를 구현한다:
    1. **Google Calendar**: 원클릭 내보내기 바로가기 + `.ics` / `.zip` 드래그앤드롭 파싱 (RFC 5545 줄바꿈 폴딩, UTC→KST 변환, 2026년 일정 필터링, 중복 제거).
    2. **Apple 캘린더 / iCloud / 미리 알림**: Apple Calendar `.ics` 파일 및 Apple 앱 텍스트/CSV 붙여넣기 파싱.
    3. **Apple 사진 / 갤러리**: 2026년 사진 여러 장을 드롭하면 브라우저에서 파일 타임스탬프와 월별 분포를 로컬 분석해 회고 타임라인과 사진 엽서 달력에 자동 배치.

### 2.5. 2026 사진 엽서 달력 (Interactive Postcards)
- **설계 판단**:
  - 기존 `Diary` 타입에 `postcards?: Record<string, DailyPostcard>` (키: `YYYY-MM-DD`, 값: `{ photo, caption, mood, stamp }`)를 선택 필드로 추가한다. 기존 암호화 금고 데이터와 100% 하위 호환된다.
  - 금고 전체 평문 한도(`1.4MB`) 안에서 1년치 사진을 넉넉히 담을 수 있도록 달력 엽서 사진은 `sanitizeImageFile`로 420px WebP(약 14~22KB)로 최적화한다.
  - 각 날짜를 클릭하면 3D 원근 틸트(`rotateX`/`rotateY`)와 미세한 광택(sheen)이 반응하는 **실물 엽서**가 펼쳐지고, 한 번 클릭으로 앞면(사진·날짜 소인)과 뒷면(손글씨 메모·우표·공유/편지 연결)을 뒤집을 수 있다.

---

## 3. 작업 일지 (Chronological Worklog)

### [2026-12-22] Phase 1 시작 — 기존 코드베이스 전수 조사 및 개편 설계 확정
- **확인 사항**:
  - `npm ci` 후 기존 124개 테스트(`npm test`) 및 `npm run typecheck` 전량 통과 확인.
  - 기존 Blender 3D 파이프라인(`art/blender/*.py`, `public/atelier/models/*.glb`)과 `lib/three-atelier.ts`, `components/PostOfficeScene.tsx`의 완성도가 매우 높음을 확인. 이를 폐기하지 않고 전면 개편의 중심 무대로 계승·발전시키기로 결정.
  - `scripts/security-preflight.mjs`와 `scripts/security.mjs`의 CSP 해시 검증, 금지 싱크(`innerHTML`, `eval` 등) 검사, 허용 정적 확장자(`.glb`, `.webp`, `.svg` 등) 규칙을 사전에 확인해 모든 신규 코드가 보안 게이트를 통과하도록 설계.
- **다음 단계**: `lib/routes.ts`, `lib/diary.ts` 스키마 확장 후 Phase 2(E2EE 백엔드 확장) 착수.

### [2026-12-22] Phase 2 완료 — E2EE 롤링페이퍼 공동 방 & 기프티콘 편지 백엔드 확장
- **변경 파일**: `worker/api.ts`, `worker/index.ts`, `worker/web-security.ts`, `app/layout.tsx`, `lib/vault.ts`, `lib/rolling.ts`, `lib/gifticon.ts`
- **판단 사유**:
  - 기존 `/calendar/` 경로는 `tests/routes.test.ts`에서 비허용 경로로 검증되고 있어, 사진 엽서 달력의 정체성을 더 잘 살리면서도 기존 회귀 테스트를 100% 보존하기 위해 `/postcards` 경로를 채택했다.
  - 롤링페이퍼는 여러 친구가 동시에 작성하므로 단일 문서 덮어쓰기 대신 Durable Object `rolling_notes` 테이블의 추가 전용(append-only) 설계를 채택하고, 방 열쇠는 URL 프래그먼트(`#key`)에만 남겨 서버의 Zero-Knowledge를 유지했다.
  - 카카오 기프티콘은 바코드 선명도를 유지하면서도 1.4MB 이하·EXIF 완전 제거를 보장하기 위해 `lib/gifticon.ts`를 신설하고 `maxLetter`를 `260,000` 바이트로 확장했다(`tests/vault.test.ts` 상한 테스트도 동기화).

### [2026-12-22] Phase 3 완료 — 산타·루돌프 3D 썰매 모델 및 인터랙티브 배달 극장
- **변경 파일**: `art/blender/sleigh.py`, `public/atelier/models/sleigh.glb` (55KB), `components/SantaDeliveryScene.tsx`, `components/SantaDeliveryScene.module.css`
- **판단 사유**:
  - 예약 편지가 단순한 "예약 완료" 텍스트가 아닌 살아 움직이는 디지털 예술 작품이 되도록, `art/blender/sleigh.py`로 PBR glTF 2.0 바이너리(`sleigh.glb`)를 결정론적으로 생성했다.
  - Three.js 씬에 루돌프의 붉게 맥박치는 코(`PointLight` + 가산 블렌딩 헤일로), 썰매 날 뒤로 흐르는 별가루 파티클, 기프티콘 동봉 여부에 반응하는 선물 상자, 마우스 시점 패럴랙스, 그리고 클릭 시 울리는 Web Audio 썰매 종소리를 결합했다.

### [2026-12-22] Phase 4~6 완료 — 롤링페이퍼 · 기프티콘 편지 · 2026 회고 통합 임포터 · 3D 엽서 달력
- **변경 파일**: `components/RollingPaper.tsx`, `components/Letters.tsx`, `lib/import-2026.ts`, `components/Review.tsx`, `components/PostcardCalendar.tsx`
- **판단 사유**:
  - **롤링페이퍼**: '필사지 보드(종이 테이프·기울기·인장)'와 '실시간 대화(그룹챗 스레드)' 두 모드를 한 작품 안에서 전환할 수 있게 하여 돌려쓰기의 아날로그 감성과 실시간 채팅의 생동감을 동시에 구현했다.
  - **편지와 썰매**: 받는 편지 화면에서 기프티콘을 바로 노출하지 않고 리본으로 묶인 선물 패키지를 클릭해 푸는 인터랙션과 '바코드 크게 보기' 확대를 제공해 실제 매장 사용성까지 챙겼다.
  - **2026 회고**: Google OAuth `openid` 단일 스코프 보안 원칙을 지키기 위해 서버 토큰 연동 대신 브라우저 내 `fflate` 기반 `.zip`/`.ics` 파서와 Apple 메모·미리 알림 줄 파서를 구현했다.
  - **2026 엽서 달력**: 날짜 셀에 사진을 바로 드래그앤드롭할 수 있게 하고, 선택한 날짜의 엽서는 포인터 위치에 따라 3D 원근 틸트와 종이 광택이 반응하며 클릭 시 뒷면(메모·기분·우표)으로 뒤집히도록 구현했다.

### [2026-12-22] Phase 7 완료 — 순수 웹아트 공간 셸 통합 및 전수 검증
- **변경 파일**: `components/AtelierGallery.tsx`, `components/PageFrame.tsx`, `components/Hero.tsx`, `components/Adieu.tsx`, `components/Member.tsx`, `tests/overhaul.test.ts`
- **판단 사유**:
  - 로그인 후 피드(`Feed`)와 미니홈피(`MiniHome`) 탭을 메인 내비게이션에서 완전히 걷어내고, 4개의 핵심 인터랙티브 작품(`롤링페이퍼`, `편지와 썰매`, `2026 회고`, `2026 엽서 달력`)을 전시실 도록처럼 여는 `AtelierGallery`로 전면 교체했다.
- **검증 결과**:
  - `npm run typecheck` (`tsc --noEmit`): 통과
  - `npm test` (보안 프리플라이트 + 128개 단위 테스트, 신규 `tests/overhaul.test.ts` 4개 포함): 128/128 통과
  - `npm run build && npm run worker && npm run security:check`: 정적 산출물, CSP 해시, Worker 번들 검증 완료
