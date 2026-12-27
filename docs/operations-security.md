# Adieu 2026 배포 보안과 운영 확인 절차

이 문서는 저장소에 구현한 검사와 운영자가 별도로 확인해야 할 설정을 구분한다. 배포 기록과 해시는 어떤 파일을 올렸는지 대조하는 자료다. 같은 운영자가 앱, 배포 도구, 검증값을 함께 바꿀 수 있으므로 독립적인 코드 서명이나 외부 감사의 효력은 없다.

## 배포 전 확인

Node.js 24와 잠금 파일을 사용한다. [Workers Builds 설정](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)의 운영 트리거는 `main`에만 연결한다. 자동 의존성 설치가 끝난 뒤 빌드 명령을 다음 순서로 실행한다.

```sh
node scripts/security-preflight.mjs && npm test && npm run typecheck && npm run build && npm run worker && node scripts/deploy.mjs --check
```

배포 명령은 기존과 같은 `node scripts/deploy.mjs`다. 배포 직전에도 소스와 산출물을 다시 검사한다. `--check`와 `--check --preview`는 외부 요청 없이 업로드 대상을 메모리에 조립하고 검사한다. 로컬 검사에는 계정이나 토큰이 필요 없다. 실제 업로드는 Workers Builds의 `WORKERS_CI=1`, 커밋 SHA, 빌드 UUID, 브랜치가 모두 있어야 진행된다. 환경변수 자체는 위조할 수 있으므로 배포 권한과 브랜치 보호를 별도로 적용한다. `--first`는 운영 Worker를 처음 생성할 때만 사용한다.

- 사전 검사는 `package-lock.json`의 npm 레지스트리 출처와 SHA-512 무결성 필드, 앱 소스의 비밀값 패턴을 확인한다. 설치와 무결성 검증에는 `npm ci`를 쓴다. 주기적으로 의존성 보안 공지와 `npm audit` 결과도 직접 확인한다. 악성 의존성이나 모든 취약점을 이 검사로 탐지할 수는 없다.
- 산출물 검사는 공개 파일 형식과 경로, 심볼릭 링크, 소스맵, 외부 실행 스크립트, 민감한 환경변수 값, 알려진 비밀값 형식, 공개 빌드 정보, PWA 아이콘과 헤더 제한을 확인한다. 실패해도 일치한 문자열과 인증 응답 본문은 출력하지 않는다. 정상적인 변수 이름과 실제 값은 구분한다.
- Google 인증 비밀과 기존 열쇠 보호용 비밀은 Worker 런타임 Secret으로만 둔다. Workers Builds 변수나 브라우저 공개 변수로 옮기지 않는다. 운영 배포에는 필요한 계정의 `CLOUDFLARE_ACCOUNT_ID`와 최소 권한의 `CLOUDFLARE_API_TOKEN`만 제공한다. 빌드 스크립트 실행 전에 노출된 값은 사후 검사가 막지 못한다.
- 저장소 권한, 기본 브랜치 직접 푸시 제한, 변경 후 재승인과 상태 검사, 운영 계정의 다중 인증, 토큰 사용 범위를 확인한다. 운영 권한을 가진 사람이 검토를 우회할 수 있다면 독립 승인이라고 안내하지 않는다.

## 프리뷰 격리

운영 트리거의 배포 명령을 프리뷰 브랜치에서 실행하지 않는다. 운영 토큰과 비밀값이 없는 별도의 비운영 빌드 환경에서 검토한 브랜치만 사용한다. 출처를 신뢰할 수 없는 외부 기여 코드는 토큰 없이 검사만 한다.

1. `main` 외 브랜치에서 사전 검사와 `--check` 모두에 `--preview`를 추가한다. 테스트, 타입 검사, 두 빌드는 운영과 동일하다.
2. 공개 시연이 필요한 경우에만 별도 계정과 해당 계정에 한정한 토큰을 `ADIEU_PREVIEW_ACCOUNT_ID`, `ADIEU_PREVIEW_API_TOKEN`으로 전달하고 `node scripts/deploy.mjs --preview`를 실행한다. 운영 자격 증명이 함께 주어진 경우 업로드를 거부한다. 자동 주입되는 운영 자격 증명을 분리할 수 없는 환경에서는 프리뷰를 배포하지 않는다.
3. 프리뷰 대상은 `adieu2026-preview`로 고정된다. 새 정적 파일과 공개 전용 Worker만 사용한다. 운영 Worker의 secret, 일반 환경변수, Durable Object, 인증, 편지함, 공유 발행본을 연결하지 않는다. `/api/*`, `/home/*`, `/result/*`, `/roll/*`에는 404를 반환한다. 기존 운영 도메인 및 OAuth 콜백을 연결하지 않는다. `noindex`는 접근 제어가 아니므로 공개해도 되는 자료만 사용한다.

## 응답과 PWA

- 배포 도구는 내보낸 HTML 원문에서 실행할 인라인 스크립트의 SHA-256을 페이지별로 계산한다. 정적 파일 자체는 변경하지 않는다. [Cloudflare 헤더 규칙](https://developers.cloudflare.com/workers/static-assets/headers/)의 덮어쓰기 문법으로 기본 CSP를 문서별 정책으로 교체하고, [Worker 업로드 API](https://developers.cloudflare.com/api/workers/legacy/scripts/methods/update/)의 `assets.config._headers`에 넣는다. 100개 규칙이나 줄당 2,000자 제한을 넘으면 배포를 중단한다. 원본 `out/_headers`만 복사한 별도 호스팅에서는 Next 인라인 스크립트가 차단된다.
- [스크립트 CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src)는 동일 출처 스크립트와 지정된 인라인 해시만 허용한다. 스타일에는 기존 애니메이션과 동적 레이아웃에 필요한 인라인 선언을 허용한다. 배포 뒤 HTML을 자동 수정하는 스크립트 삽입이나 최적화 기능은 사용하지 않는다.
- 공유 경로는 Worker가 첫 화면의 정적 문서를 재사용하므로 빌드 시 생성한 일반 텍스트 바인딩 `SHELL_CSP`를 적용한다. API 응답에는 실행을 차단하는 정책을 적용한다. 비공개 API와 문서, 공유 응답은 `no-store`이며, 버전이 붙은 `/_next/static/*` 리소스만 오래 보관한다. OAuth 리디렉션과 쿠키는 보존한다. 개인 정보가 포함될 수 있는 요청 경로, 쿼리, 헤더, 본문을 로그나 분석 도구로 보내지 않는다.
- [서비스 워커](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)는 쿼리가 없는 첫 화면의 GET 탐색만 네트워크에 요청한다. 실패하면 앱 코드에 포함된 연결 안내를 표시한다. 로그인, 공유, 편지, 다이어리, API는 가로채지 않는다. CacheStorage에 응답을 저장하지 않으며 활성화 시 과거 아듀 캐시만 제거한다. 브라우저가 설치한 서비스 워커 자체와 공개 아이콘은 기기에 남을 수 있다.
- API 테스트에는 가짜 계정과 가짜 기록만 사용한다. 개발자 도구 화면, HAR 파일, 인증 주소, 공유 주소의 프래그먼트, 쿠키, 패스키 응답, 개인 기록이 포함된 캡처를 공개하지 않는다.

## 배포 검증과 장애 대응

1. 같은 출처의 `/build-info.json`에서 `commit`, `buildUUID`, `branch`, `target`을 Workers Builds 이력과 대조한다. `workerSha256`은 실제 업로드하는 Worker 바이트, `headersSha256`은 업로드용 헤더 문자열의 UTF-8, `assetsSha256`은 경로순으로 정렬한 `assets` 배열을 `JSON.stringify`한 UTF-8의 SHA-256이다. 각 항목의 `sha256`은 압축 전 원본 파일에 대응한다. 검증 문서 자체는 자기 참조를 피하기 위해 제외한다. 배포용 Worker 원문이나 계정 식별값은 공개하지 않는다.
2. HTTPS에서 첫 화면과 개인 페이지를 열고 브라우저 콘솔의 CSP 위반과 스크립트 실행을 점검한다. 로그인과 테스트용 공유 링크의 실제 응답에 `no-store`와 `no-referrer`가 있는지 확인한다. 프리뷰에서는 세 제한 경로의 404, 운영에서는 비로그인 금고의 401을 확인한다.
3. 테스트 브라우저에서 서비스 워커 교체 후 예전 아듀 캐시가 없어졌는지 확인한다. 오프라인에서 첫 화면은 연결 안내를 표시하고, 개인 페이지·API·공유 링크는 저장본으로 열리지 않아야 한다. 다시 온라인으로 돌아와 열쇠 잠금과 로그아웃을 확인한다.
4. 문제가 생기면 배포를 중지하고 [배포 이력](https://developers.cloudflare.com/workers/versions-and-deployments/)에서 마지막 검증 버전을 확인한다. 이미 이관한 계정의 새 키 형식과 철회 상태를 모르는 서버로 되돌리지 않는다. 코드와 정적 파일을 되돌려도 데이터와 철회 기록이 함께 돌아가지는 않는다. 유출 의심 자격 증명은 노출 범위를 확인하고 교체하되 기존 암호문을 여는 비밀값은 재포장과 복구 검증을 마치기 전에 폐기하지 않는다.
