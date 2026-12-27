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

## 인증값은 어디서 받나요?

아듀만 관리한다면 Google은 **도메인 속성 + Cloudflare TXT**, 네이버는 **HTML 태그**로 등록하는 방법을 권한다. Google에서 HTML 태그를 받고 싶다면 도메인 대신 **URL 접두어**를 선택한다. Google 방식 두 개를 모두 진행할 필요는 없다.

| 방식 | 등록 화면에 입력할 값 | 복사할 부분 | 적용 위치 |
| --- | --- | --- | --- |
| [Google 도메인](https://search.google.com/search-console/welcome) | `adieu2026.rhee.life` | `google-site-verification=`으로 시작하는 **한 줄 전체** | Cloudflare DNS의 TXT 레코드 |
| [Google URL 접두어](https://search.google.com/search-console/welcome) | `https://adieu2026.rhee.life/` | `google-site-verification` 태그의 `content` 값 | Workers Builds의 `GOOGLE_SITE_VERIFICATION` |
| [네이버 웹마스터 도구](https://searchadvisor.naver.com/console/board) | `https://adieu2026.rhee.life` | `naver-site-verification` 태그의 `content` 값 | Workers Builds의 `NAVER_SITE_VERIFICATION` |

인증값은 관리할 계정으로 로그인해서 받는다. 계정별 값이므로 제삼자가 발급한 값을 대신 올리면 그 사람에게 소유권을 줄 수 있다. 비밀번호, 일회용 로그인 코드, 쿠키, API 키는 필요하지 않다.

### Google 도메인 속성을 Cloudflare DNS로 확인하기

1. [Search Console](https://search.google.com/search-console/welcome)에 로그인한다. 처음이면 속성 유형 선택 화면이 열린다. 기존 사용자라면 왼쪽 위 속성 목록을 열고 **속성 추가**를 누른다. 이미 인증된 속성이 있으면 해당 속성의 **설정 → 소유권 확인**에서 상태부터 확인한다.
2. **도메인**에 `adieu2026.rhee.life`만 입력하고 **계속**을 누른다. 프로토콜과 마지막 슬래시는 빼고 입력한다. 이 속성은 이 호스트와 그 하위 도메인의 모든 프로토콜을 포함한다. 다른 서비스까지 관리할 의도가 없다면 상위 도메인 `rhee.life`를 선택하지 않는다.
3. DNS 인증 화면에서 **TXT**를 선택하고 **복사**를 누른다. 제공업체 자동 연결이 먼저 나오면 **다른 방법으로 확인** 또는 DNS 제공업체 목록의 일반 수동 설정을 선택한다. Cloudflare 연결을 직접 승인하는 자동 인증 절차를 마쳤다면 같은 레코드를 수동으로 더 추가할 필요가 없다.
4. 수동 설정은 [Cloudflare 대시보드](https://dash.cloudflare.com/)에서 **rhee.life → DNS → Records → Add record**를 연다. 아래 표대로 새 레코드를 저장한다. 기존 AAAA, MX, TXT 레코드는 그대로 둔다.

| Cloudflare 입력란 | 설정 |
| --- | --- |
| Type | `TXT` |
| Name | `adieu2026` (저장 후 이름은 `adieu2026.rhee.life`) |
| Content | Google이 발급한 `google-site-verification=…` 한 줄 전체. 따옴표를 직접 붙이지 않는다. |
| TTL | Auto |

5. [공개 DNS의 TXT 조회](https://dns.google/resolve?name=adieu2026.rhee.life&type=TXT)에서 `Answer`의 `data`에 발급값이 보이는지 확인한다. 응답에 아직 없으면 전파 후 다시 조회한다. `@`는 이 영역에서 `rhee.life`를 뜻하므로 이 서브도메인 방식에는 쓰지 않는다.
6. Search Console으로 돌아가 **확인**을 누른다. 소유권이 확인되면 레코드를 유지한다. 수동 TXT 등록에는 앱 빌드나 배포가 필요 없다.

[Google 소유권 확인 안내](https://support.google.com/webmasters/answer/9008080?hl=ko) · [Google의 인증값 발급 및 확인 원리](https://developers.google.com/site-verification/v1/getting_started) · [Cloudflare DNS 레코드 추가 안내](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/)

### Google HTML 태그 받기

1. [Search Console](https://search.google.com/search-console/welcome)에서 **속성 추가 → URL 접두어**를 선택하고 `https://adieu2026.rhee.life/`를 입력한 뒤 **계속**을 누른다.
2. **다른 확인 방법 → HTML 태그**를 펼치고 **복사**를 누른다. HTML 파일 다운로드와 구분한다. 도메인 속성에는 HTML 태그 선택지가 없다. 자동으로 확인됐다면 새 태그 없이 해당 속성을 사용할 수 있다.
3. 복사한 태그에서 `content="…"`의 따옴표 안쪽만 빌드 변수에 넣는다. 아래의 **HTML 태그 적용과 검증**을 마친 뒤 원래 확인 창에서 **확인**을 누른다.

### 네이버 HTML 태그 받기

1. [서치어드바이저 웹마스터 도구](https://searchadvisor.naver.com/console/board)에 네이버 계정으로 로그인한다. [첫 화면](https://searchadvisor.naver.com/)에서 들어가면 **웹마스터 도구**를 누른다.
2. **사이트 등록**에 `https://adieu2026.rhee.life`를 입력하고 입력칸 오른쪽 등록 버튼을 누른다. 경로를 붙이지 않는다. 이미 목록에 있다면 소유확인 상태부터 확인한다.
3. **사이트 소유확인 → HTML 태그**를 선택하고 그 아래에 표시된 `<meta name="naver-site-verification" content="…">`를 복사한다. 아래 절차로 적용한 뒤 **소유확인**을 누르고 보안 확인이 표시되면 완료한다.
4. 네이버 공식 안내의 방식은 **HTML 태그**와 **HTML 파일 업로드**다. Cloudflare DNS에 TXT를 추가해도 네이버 웹마스터 도구의 소유확인을 대신할 수 없다. 파일 방식을 고른다면 발급된 원본 파일을 파일명 그대로 사이트 루트에 배포해야 한다.

[네이버 HTML 태그 발급 안내](https://help.naver.com/service/30010/contents/17595?lang=ko) · [파일 방식 안내](https://help.naver.com/service/30010/contents/17594?lang=ko) · [소유확인 방식과 주의 사항](https://searchadvisor.naver.com/guide/seo-basic-intro) · [네이버 검증 FAQ](https://searchadvisor.naver.com/guide/faq-start-register)

### HTML 태그 적용과 검증

1. [Cloudflare](https://dash.cloudflare.com/)에서 **Workers & Pages → adieu2026 → Settings → Build** [Build variables and secrets](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)를 연다. 위 표에서 선택한 변수에 `content`의 값만 넣는다. 전체 태그나 TXT의 `google-site-verification=` 접두어는 넣지 않는다. 이 앱은 빌드 때 정적 HTML을 만들기 때문에 Worker 런타임에만 넣으면 반영되지 않는다.
2. 값을 저장하고 최신 `main`으로 운영 빌드를 다시 실행한다. [배포 정보](https://adieu2026.rhee.life/build-info.json)에서 새 빌드가 반영됐는지 확인한다.
3. [첫 화면](https://adieu2026.rhee.life/)에서 **페이지 소스 보기**를 열고 `site-verification`을 찾는다. 최초 응답의 `<head>` 안에 맞는 이름과 발급값이 있는지 대조한다. 특히 네이버는 소유확인 때 자바스크립트를 실행하지 않는다.
4. 해당 콘솔로 돌아가 확인을 완료한다. 태그는 재확인을 위해 유지한다.

### 사이트맵 제출

- Google에서 인증한 속성의 **색인 생성 → Sitemaps → 새 사이트맵 추가**를 연다. 접두어가 표시된 입력칸에는 `sitemap.xml`만, 전체 주소를 요구하는 입력칸에는 `https://adieu2026.rhee.life/sitemap.xml`을 넣고 **제출**한다.
- 네이버 웹마스터 도구에서 등록한 사이트를 선택한 뒤 **요청 → 사이트맵 제출**에 `https://adieu2026.rhee.life/sitemap.xml`을 넣고 **확인**한다.
- 두 콘솔에서 제출 목록과 처리 상태를 확인한다. 이미 목록에 있다면 오류와 마지막 읽은 시각부터 살펴본다. 개인 기록과 초대 주소는 제출하지 않는다.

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
