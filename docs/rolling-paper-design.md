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
