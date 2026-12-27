# 아듀 2026 검색 등록과 접근 점검

운영 주소는 [https://adieu2026.rhee.life/](https://adieu2026.rhee.life/)다. [사이트맵](https://adieu2026.rhee.life/sitemap.xml)은 공개 문서 열 개를 가리킨다. Google과 네이버는 같은 사이트맵을 각자 읽는다.

## 개념도

```mermaid
flowchart TD
  A[사이트 소유자 계정] --> B[Google Search Console]
  A --> C[네이버 서치어드바이저]
  B --> D[Google 소유권 확인]
  C --> E[네이버 소유확인]
  D --> F[각 콘솔에서 사이트맵 제출 및 처리 결과 조회]
  E --> F
  F --> G[URL 발견]
  H[robots.txt의 Sitemap 항목과 공개 링크] --> G
  G --> I[검색 로봇의 접근 정책과 Cloudflare 응답]
  I --> J[문서 수집 및 렌더링]
  J --> K[검색엔진의 대표 URL 선택과 색인 판단]
  K --> L[검색 결과 노출]
  J --> M[검색 기반 AI 서비스의 답변 출처 후보]
```

| 개념 | 확인할 근거 |
| --- | --- |
| 소유권 확인 | 해당 계정의 콘솔에서 속성 소유권 확인이 완료됐는지 본다. HTML 태그가 보인다는 사실만으로는 완료 여부를 알 수 없다. |
| 사이트맵 제출 | 각 콘솔에서 제출한 주소, 처리 상태, 마지막 읽은 날짜를 확인한다. robots.txt에 주소를 쓰면 로봇이 스스로 발견할 수도 있다. |
| 접근과 수집 | HTTP 200은 요청한 클라이언트가 읽을 수 있었다는 뜻이다. 실제 검색 봇의 방문은 봇 분류와 요청 기록을 함께 본다. |
| 색인과 노출 | 색인 여부는 URL 검사로, 실제 노출과 클릭은 검색 실적 보고서로 확인한다. |
| SEO | 검색엔진이 공개 페이지를 발견하고 대표 주소와 내용을 이해하도록 돕는다. |
| AEO | 질문과 그에 대한 직접적인 답을 같은 문단이나 섹션에 둔다. FAQ 구조화 데이터는 보이는 답변과 일치시킨다. |
| GEO | 인용할 수 있는 원문과 고유 주소, 근거와 제한 사항을 제공한다. AI 검색 서비스가 실제로 인용할지는 서비스마다 다르다. |

## 두 콘솔에 등록하는 순서

1. [Google Search Console](https://search.google.com/search-console/welcome)에서 URL 접두어 속성으로 `https://adieu2026.rhee.life/`를 선택한다. HTML 태그 방식에서 `google-site-verification`의 공개 `content` 값을 확인한다. 이미 상위 도메인 속성에서 소유권이 확인됐다면 먼저 해당 계정의 권한을 살펴본다.
2. [네이버 서치어드바이저](https://searchadvisor.naver.com/console/board)에서 같은 사이트를 등록하고 HTML 태그 방식의 `naver-site-verification` 값을 확인한다.
3. Cloudflare Workers Builds의 운영 **빌드 변수**에 각각 `GOOGLE_SITE_VERIFICATION`, `NAVER_SITE_VERIFICATION`을 넣은 뒤 운영 빌드를 실행한다. 두 값은 독립적이다. 태그 전체, 로그인 코드, 쿠키, OAuth 비밀값은 넣지 않는다. 소유권 부여로 이어지므로 승인한 계정이 발급한 값만 사용한다.
4. `python3 scripts/check-public-access.py`로 운영 첫 HTML에 해당 태그가 들어갔는지 확인한다. 콘솔이 발급한 값과 일치하는지 확인하고 각 콘솔에서 소유권 확인을 완료한다. 재검증을 위해 태그를 유지한다.
5. Google의 **색인 생성 → Sitemaps**에서 접두어 아래 `sitemap.xml`을 제출한다. 네이버의 **요청 → 사이트맵 제출**에는 `https://adieu2026.rhee.life/sitemap.xml`을 입력한다. 이미 등록됐다면 처리 상태와 오류를 먼저 확인한다.
6. 첫 화면과 [회고 질문](https://adieu2026.rhee.life/guides/review), [롤링페이퍼 안내](https://adieu2026.rhee.life/guides/rolling-paper), [예약 편지 안내](https://adieu2026.rhee.life/guides/letters)를 URL 검사에서 확인한다. 개인 기록과 실제 초대 주소는 제출하지 않는다.

## Cloudflare에서 적용한 범위

`rhee.life` 영역의 Configuration Rules에서 `adieu2026_public_search_reads` 규칙을 관리한다. 운영 호스트의 GET과 HEAD 중 아래 요청에만 Browser Integrity Check를 끈다.

- 사이트맵에 포함된 공개 문서 열 개의 정확한 경로
- `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/year.webp`, `/favicon.ico`, `/icon.svg`, `/adieu-192.png`, `/adieu-512.png`, `/manifest.webmanifest`
- `/_next/static/`, `/fonts/`, `/atelier/` 아래의 공개 파일

새 공개 문서를 만들 때는 사이트맵과 이 규칙, 검사 목록을 함께 갱신한다. 예외를 되돌리려면 이 규칙만 비활성화한다. 전체 영역의 검사, WAF와 요청 제한은 유지한다. 검색 봇 이름을 내세우는 요청에 특별 권한을 주지 않는다.

[robots.txt](https://adieu2026.rhee.life/robots.txt)는 수집 지침이다. 비공개 자료는 인증과 접근 제어로 보호한다. 개인 화면에는 noindex, 공유 응답에는 noindex와 no-store가 적용된다. 공개 페이지의 검색·참조와 학습용 수집을 구분한다. Cloudflare 관리 정책의 GPTBot과 Google-Extended 제한을 유지하면서 Googlebot, Yeti, OAI-SearchBot 등에는 공개 경로의 일반 수집 규칙을 적용한다. [llms.txt](https://adieu2026.rhee.life/llms.txt)는 공개 문서의 보조 목차다.

## 반복 검사

- `npm run build`는 정적 파일을 만들고 사이트맵, 공개 문서의 대표 주소와 구조화 데이터, 소유권 확인 태그의 위치, 개인 화면의 색인 제외를 검사한다.
- `python3 scripts/check-public-access.py`는 외부 패키지와 로그인 없이 운영 주소에 접속한다. 기본 Python 클라이언트로 1010이 재발하는지 살피고 사이트맵과 공개 문서, 스타일·스크립트·글꼴·이미지 표본을 읽는다. 실제 검색 봇이나 콘솔 계정의 상태는 이 검사로 대체할 수 없다.
- [Google 소유권 확인 안내](https://support.google.com/webmasters/answer/9008080?hl=ko) · [Google 사이트맵 안내](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap?hl=ko) · [네이버 웹마스터 가이드](https://searchadvisor.naver.com/guide) · [Cloudflare Browser Integrity Check](https://developers.cloudflare.com/waf/tools/browser-integrity-check/) · [OpenAI 크롤러 안내](https://platform.openai.com/docs/bots)
