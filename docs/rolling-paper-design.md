# 롤링페이퍼 디자인 기록

## 겨울 우체국에서 돌려 쓰는 한 장

링크를 연 친구가 먼저 보는 것은 스테인리스 클립에 물린 종이 한 장이다. 종이 위에 제목과 질문을 손글씨로 적고, 친구들의 쪽지는 종이 질감과 테이프 각도를 조금씩 달리해 붙인다. 눈은 종이 바깥의 창가처럼 보이는 여백에만 내린다. 화면 폭이 좁아지면 쪽지가 한 열로 이어져 읽는 순서가 유지된다.

```text
                [ 금속 클립 ]
 ╭────────────────────────────────────╮
 │ 우리 제목                         │
 │ 친구들에게 건넬 질문     링크 복사 │
 │                                    │
 │ [테이프 쪽지] [도트 쪽지] [민무늬] │
 │                                    │
 │ 내 쪽지 쓰기    [타이핑] [손으로 쓰기]
 ╰────────────────────────────────────╯
```

- **색**: 겨울 하늘 `#E7EEF6`, 창가의 보랏빛 `#E9E1EF`, 라벤더 보드 `#B3A0B7`, 상아 종이 `#FFFCF5`, 장미 쪽지 `#F7E9EE`, 잉크 `#313144`. 별밤·전나무·장밋빛 테마는 보드와 바탕 종이 색을 바꾼다.
- **글자**: 제목·본문·서명은 한글 손글씨체 Gaegu, 버튼과 시간은 기존 UI 글꼴을 쓴다. Gaegu는 로컬 서빙하며 라이선스는 [public/licenses/gaegu.txt](../public/licenses/gaegu.txt)에 있다.
- **레이아웃**: 클립만 가운데 놓는다. 제목과 본문은 왼쪽 정렬한다. 처음 검토한 균일 카드 그리드는 모든 쪽지가 같은 UI 카드처럼 보여, 갓 붙인 종이 같은 각도와 줄지·도트·민무늬를 섞는 방향으로 바꿨다.
- **입력**: 타이핑하면 손글씨체로 인쇄된다. 직접 쓰기는 마우스·터치·펜으로 그린 획을 SVG로 재현한다. 마지막 획을 되돌리거나 지울 수 있고, 원하면 손글씨 내용을 읽을 수 있는 텍스트로 덧붙일 수 있다. 탭 입력은 계속 지원한다.
- **동작**: 기존 작성자·초대 링크·답장·대화 보기 흐름을 유지한다. 새 획 배열은 쪽지의 암호화된 본문 안에 선택 항목으로 저장한다. 이전 텍스트 쪽지도 열리고 Worker 요청 크기 및 저장 형식은 그대로다. 동작 줄이기 설정에서는 눈송이가 정지한다.

## Pinterest 검색 기록

2026-12-22에 Pinterest를 직접 열어 아래 주제로 검색했다. 첫 검색 화면에 광고가 있었지만 로그인 안내에 가려 개별 결과를 레퍼런스로 검증할 수 없었다. 아래는 재검색 가능한 주소이며, 개별 핀이나 제작자를 확인했다는 뜻은 아니다.

| 조사할 요소 | Pinterest 검색 |
| --- | --- |
| 종이에 물린 클립과 겹치는 그림자 | [클립보드와 손글씨 메모](https://kr.pinterest.com/search/pins/?q=handwritten%20pastel%20notes%20clipboard%20scrapbook) |
| 문장 크기, 행간, 짧은 서명 | [손편지](https://kr.pinterest.com/search/pins/?q=handwritten%20letter%20aesthetic) |
| 붙인 종이와 반투명 테이프 | [파스텔 마스킹 테이프 스크랩북](https://kr.pinterest.com/search/pins/?q=pastel%20washi%20tape%20scrapbook) |
| 옅은 겨울빛과 눈이 쌓이는 여백 | [겨울 저널·눈 스크랩북](https://kr.pinterest.com/search/pins/?q=winter%20journal%20snow%20scrapbook) |

## 확인한 공개 원출처

| 출처 | 화면에 반영한 점 |
| --- | --- |
| Saunders, [Standard Clipboards](https://saunders-usa.com/collections/standard-clipboards) | 판보다 작고 중앙에 붙은 고정 장치, 판과 종이의 두 겹 경계 |
| Saunders, [보라색 재활용 플라스틱 클립보드](https://saunders-usa.com/collections/standard-clipboards/products/recycled-plastic-clipboard-letter-a4-purple-21606) | 장식이 적은 라벤더 보드와 실버 클립의 조합 |
| MIDORI, [Letter Writing Set](https://www.midori-japan.co.jp/english/products/letter-writing-set/) | 편지의 인쇄 장식은 작게 두고 문장 주변에 여백을 남김 |
| MIDORI, [Sticky Notes](https://www.midori-japan.co.jp/english/products/sticky-notes/) | 다른 쪽지끼리 질감과 붙는 위치를 달리함 |
| cutetape, [Solid Color Washi Tape](https://www.washitape.com/collections/solid-color-washi-tape) | 한 번 붙인 듯한 얇은 반투명 테이프와 종이색의 겹침 |
| Hobonichi, [Techo Lineup](https://www.1101.com/store/techo/en/lineup/) | 문구류의 색은 가볍게 두고 조작부는 정보 중심으로 구성 |
| National Gallery, Claude Monet, [Snow Scene at Argenteuil](https://www.nationalgallery.org.uk/paintings/claude-monet-snow-scene-at-argenteuil) | 겨울 그림자에 푸른빛과 보랏빛을 함께 사용 |
| Gaegu Project Authors, [Gaegu](https://fonts.google.com/specimen/Gaegu) · [배포 원본](https://github.com/google/fonts/tree/main/ofl/gaegu) | 손으로 적은 한글의 느슨한 획과 글자 높이 |

클립·테이프·눈송이는 CSS로 제작했다. 레퍼런스 이미지를 복제하거나 사이트에서 불러오지 않는다.

## 검증

- 격리된 테스트 방을 브라우저에서 열어 기존 텍스트 쪽지와 로컬 Gaegu가 표시되고, 직접 쓴 획이 저장 후 다시 나타나는지 확인했다. 보드와 대화 보기를 전환하고 390px 화면에서 가로 스크롤이 없는지도 확인했다.
- [손글씨 테스트](../tests/rolling-ink.test.ts)는 좌표 유효성과 손글씨·800자 설명을 함께 보냈을 때의 기존 Worker 요청 한도를 검증한다. [배포 검사](../tests/build-security.test.ts)는 TrueType 글꼴이 `font/ttf`로 패키징되는지 확인한다.

## 2026년 12월 31일 · 새해 종이를 아듀에서 여는 과정

기존 [아듀 작업실](https://adieu2026.rhee.life/rolling)에 들어가면 먼저 Google 계정과 금고 열쇠를 확인했다. 그런데 친구가 새해 서비스에서 만든 종이에 참여하는 데는 아듀의 암호화 일기를 열 이유가 없다. 공통 페이지로 가는 길은 통합 편지함 하단의 링크 한 곳뿐이었다. 작업실 상단으로 입구를 옮기고 기존 편지함 링크도 그대로 뒀다.

| 이용 상황 | 열리는 화면 | 보관 위치 |
| --- | --- | --- |
| 새해 종이 만들기, 친구가 보낸 코드나 링크로 참여하기 | [내 새해 롤링페이퍼](https://newyear.rhee.life/rolling/#boards)에서 Google 계정 확인 | 새해 롤링페이퍼 서비스 |
| 누구나 읽을 수 있는 인사 남기기 | [새해 공개 종이](https://newyear.rhee.life/rolling/) | 새해 공개 종이 서비스 |
| 링크를 가진 친구가 로그인 없이 쪽지를 붙이기 | 아듀가 발행한 기존 `/roll/방번호#열쇠` | 아듀의 암호화 방 |

### 아듀 탭에 남는 정보

[새해 입구](../components/SharedRolling.tsx)는 로그인 전, 로그인 후 금고가 잠긴 상태, 잠금을 푼 작업실에서 모두 보인다. 새 탭에서 여므로 기존 일기를 작성하던 탭은 유지한다. 기존 아듀의 초대 링크를 열 때는 이 입구를 띄우지 않는다. 암호화 방의 방문자가 주소의 열쇠를 다른 서비스에 제출할 필요가 없다.

[초대 처리 코드](../lib/shared-rolling.ts)는 16자리 코드나 새해 서비스의 전체 초대 링크를 받는다. 공백과 하이픈을 제거하고 대소문자를 통일한 뒤 혼동하기 쉬운 0, 1, I, O를 거른다. 붙여넣은 주소를 그대로 따라가지 않고 등록된 카운트다운 출처와 검증된 코드로만 `/rolling/#join=코드` 주소를 새로 만든다. 코드가 HTTP 요청 주소나 아듀 로그인 복귀 주소에 들어가지 않는다. 입력값은 아듀의 기기 저장소나 서버에 저장하지 않는다. 계정이 바뀌거나 입력을 닫으면 입력칸도 지운다. 코드는 다른 사람이 참여할 수 있는 정보이므로 초대할 사람에게만 공유한다.

### 서비스 간 요청

아듀가 필요한 정보는 공개 종이의 마지막 장 번호와 그 장의 쪽지 수다. [운영용 배포 설정](../scripts/security.mjs)에 `years-counting`의 읽기 전용 진입점 `RollingDirectory`를 `ROLLING_PUBLIC`으로 연결했다. **새해 서비스에 이 진입점이 배포된 뒤 아듀를 배포한다.** 공개 전용 프리뷰에는 이 바인딩을 넣지 않는다.

1. 아듀의 롤링페이퍼 화면이 열리면 브라우저가 쿠키를 제외한 `GET /api/mesh/rolling`을 한 번 보낸다.
2. [아듀 Worker](../worker/mesh.ts)가 요청 출처와 메서드, 쿼리 유무를 확인한 뒤 인자 없이 `overview()`를 부른다. 새해 서비스에는 방 번호, 로그인 세션, 이름, 초대 코드, 쪽지 본문이 전달되지 않는다.
3. 응답에서 버전 1과 숫자 세 개만 검증해 보낸다. 예를 들어 첫 장 12자리가 모두 찼을 때는 두 번째 장의 0/12를 표시한다. 바인딩이 없거나 응답이 잘못되면 수치만 생략한다. 종이 만들기와 초대 링크는 이 요청이 끝나기 전에도 사용할 수 있다.

### 아듀에서 직접 만든 암호화 방

기존의 타이핑과 손글씨에 글꼴 선택을 추가했다. 개구, 고운바탕, 고딕 세 종류를 쓸 수 있다. 아듀에 포함된 로컬 글꼴만 사용하며 글꼴 이름을 임의 CSS로 실행하지 않는다. [쪽지 자료형](../lib/rolling.ts)의 선택 항목으로 글꼴을 넣어 본문과 함께 암호화했다. 예전 쪽지는 종전과 같이 개구체로 보인다. 종이 모아보기와 실시간 대화에서 같은 서체를 사용한다. 마우스와 터치, 펜으로 적은 내용에도 글꼴을 골라 설명을 덧붙일 수 있다.

익명 방문이 가능한 이 방은 기존 방식대로 한 번에 전체 쪽지를 불러온다. 방당 240장, 1분에 20장, 쪽지마다 글 800자와 손글씨 좌표 500점 한도를 유지한다. Google 계정으로 계속 새 종이에 쓰거나 초대 코드를 공유하려면 작업실 상단의 새해 롤링페이퍼를 연다. 두 종류의 종이 사이에서 기존 기록을 복사하거나 옮기지 않았다.

### 다시 확인하는 방법

- `npm test`의 [초대와 서비스 경계 테스트](../tests/shared-rolling.test.ts)는 코드 정규화, 허용하지 않은 주소 거부, 계정 정보 없이 읽는 RPC, 추가 응답 필드 제거, 잘못된 글꼴 거부를 다룬다. [금고 테스트](../tests/vault.test.ts)는 실제 암호화·복호화를 거쳐 과거 쪽지와 글꼴·손글씨를 포함한 쪽지를 함께 읽고 방을 닫는다.
- `npm run typecheck`, `npm run build`, `npm run worker`, `npm run security:check`, `node scripts/deploy.mjs --check --preview`로 타입과 운영·프리뷰용 묶음 및 바인딩을 확인한다.
- [브라우저 테스트](../tests/rolling-ui.mjs)는 옆 저장소 years-counting의 Playwright를 쓴다. 아듀를 빌드한 뒤 `CHROMIUM_EXECUTABLE=/usr/bin/chromium node tests/rolling-ui.mjs`를 실행한다. 원격 요청을 차단하고 컴파일한 화면에 모의 로그인 상태와 일회용 테스트 방을 넣는다. 쿠키를 보내지 않는 공개 정보 조회, 서비스 응답 실패 시 코드 입력, 잘못된 링크 거부, 새 탭의 주소 조각과 참조 정보, 글꼴과 직접 쓴 획의 재방문 표시를 확인한다.

이번에는 단위 테스트 158개와 타입 검사, 정적 페이지 23개 빌드, Worker 번들, 운영·프리뷰 배포 전 검사를 통과했다. 처음 320px에서 초대 입력란을 열면 페이지 폭이 369px까지 늘었다. 잠금 화면의 그리드 최소 폭을 0으로 설정하고 좁은 폭에서는 열기 버튼을 다음 줄로 내렸다. 수정 후 Chromium 320px, 375px, 1200px에서 가로 스크롤 없이 코드와 링크로 새 탭을 열었다. 기존 암호화 방에서 고운바탕과 손글씨를 함께 저장한 뒤 페이지를 다시 열고 대화 보기에서도 확인했다. 실제 사용자 초대나 운영 쪽지를 작성하지 않았다.
