# Cloudflare 배포

## main 자동 배포

GitHub의 `hslcrb/adieu2026`과 Cloudflare Workers Builds를 연결했다. 프로덕션 트리거는 `main`에만 반응한다. 루트에서 패키지를 설치한 뒤 `npm test && npm run typecheck && npm run build && npm run worker`를 실행한다. 어느 단계든 실패하면 뒤로 넘어가지 않는다. 배포 명령은 `node scripts/deploy.mjs`다. [Workers Builds 설정](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)에서 배포 이력과 로그를 확인한다. GitHub Actions는 비활성화했다.

Cloudflare에 등록된 사용자 소유 빌드 토큰을 사용한다. 이 자격 증명은 다른 빌드에서도 쓰므로 삭제하거나 교체할 때 연결된 프로젝트를 함께 확인한다. 배포 권한이 있으므로 main에 병합하기 전에 배포 코드 변경을 검토해야 한다. 앱의 Google 인증 정보와 별개다. 업로드 메타데이터의 `keep_bindings`가 대시보드의 Secret과 일반 텍스트 설정을 유지한다.

## Google 로그인 활성화

1. [Google Cloud에서 웹 클라이언트](https://console.cloud.google.com/auth/clients)를 만들고 승인된 리디렉션 URI를 `https://adieu2026.rhee.life/api/auth/google/callback`으로 등록한다. 외부 사용자에게 제공할 때는 동의 화면에 홈페이지와 이 서비스의 /privacy, /terms 주소를 적고 대상 사용자와 게시 상태를 확인한다.
2. [예시](../.env.example)의 세 값을 Worker **adieu2026 → Settings → Variables and Secrets**에 추가하고 변경을 배포한다. `GOOGLE_CLIENT_ID`와 `GOOGLE_CLIENT_SECRET`은 모두 Secret으로 설정해도 된다. 빌드 변수나 저장소 파일에 실제 값을 넣지 않는다.
3. `VAULT_WRAPPING_KEY`에는 안전한 난수 32바이트를 64자리 16진수로 변환해 Worker Secret으로 한 번만 설정한다. Google Secret과 다른 값이어야 한다. 현재 운영 Worker에는 이미 설정되어 있다. 재배포할 때 새 값으로 덮어쓰지 않는다. 이 값이 바뀌면 기존 계정의 키를 열 수 없다. 교체하려면 두 버전의 키를 준비하고 저장된 키를 다시 감싸는 이관부터 해야 한다.
4. `/api/auth/status`의 `googleEnabled`가 true인지 확인하고 브라우저에서 로그인한다. 새 기록을 쓰고 서버 저장 완료를 본 다음 별도 브라우저에서 같은 Google 계정으로 로그인하여 해당 기록을 확인한다. Google 로그인은 openid와 email 권한만 요청한다. 캘린더와 메일함 접근은 요청하지 않는다. G04는 웹 애플리케이션용 클라이언트 ID와 Secret이 한 쌍인지, 리디렉션 URI가 일치하는지 점검한다. G07은 ID 토큰 검증에 실패한 경우다. 오류 분석을 위해 인증 URL이나 토큰을 수집하지 않는다.

세 값이 모두 있어야 가입과 로그인이 가능하다. 인증 원리와 검증 범위는 [계정 개발기](account-devlog.md)에 있다.

Node.js 24에서 `npm ci`, `npm test`, `npm run typecheck`, `npm run build`, `npm run worker`를 차례로 실행한다. `node scripts/deploy.mjs --check`는 외부 요청 없이 빌드 산출물과 파일 목록을 검사한다. 작업 디렉터리는 저장소 루트다.

## 기존 서비스 업데이트

1. Cloudflare의 대상 계정에 한정된 Workers Scripts Write 권한과 계정 ID를 준비한다. 비밀 저장소에서 배포 프로세스에만 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` 환경 변수를 전달한다. 두 변수 모두 브라우저에 노출되는 `NEXT_PUBLIC_` 접두사를 사용하지 않는다.
2. 위 검증 후 `node scripts/deploy.mjs`를 실행한다. [Direct Upload](https://developers.cloudflare.com/workers/static-assets/direct-upload/) 세션에 변경된 자산을 올리고 발급된 완료 토큰을 Worker 코드에 연결한다. 실행 중인 Worker 이름은 `adieu2026`이다. DNS와 저장소는 유지된다.
3. HTTPS 첫 화면과 `/api/vault`의 미인증 응답 401을 확인한다. 두 기기에서 링크 발행과 열기, 편지 남기기와 받기, 링크 닫기를 점검한다. 검증용 계정에 실사용자의 기록이나 인증 정보를 입력하지 않는다.

## 빈 계정에서 시작할 때

아직 Worker가 없는 계정에만 최초 1회 `node scripts/deploy.mjs --first`를 쓴다. 이때 v1 마이그레이션으로 SQLite 기반 `VaultStorage` 클래스를 만든다. [사용자 지정 도메인](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)은 Workers 설정에서 직접 연결한다. 배포 스크립트는 기존 DNS 레코드를 교체하지 않는다.

정적 파일은 ASSETS, 암호화 문서와 받은 편지는 VAULT, 쓰기 요청 빈도 제한은 API_LIMIT 바인딩을 사용한다. 유료 플랜 전환이나 D1 추가가 필요 없다. 무료 한도가 소진되면 저장과 읽기가 일시 중단될 수 있다. 요청 제한은 Cloudflare 위치별 IP 기준 분당 60회이며 공유 네트워크에서는 여러 사용자가 합산될 수 있다.

## 배포와 보관의 경계

정적 자산과 Worker 코드는 이전 배포 버전으로 되돌릴 수 있다. 이미 받은 편지, 저장한 회고, 발행된 공유 링크는 코드 롤백만으로 되돌아가지 않는다. 암호문 형식, 키 파생 라벨, SQLite 스키마를 변경할 때는 기존 자료를 읽을 수 있도록 호환 마이그레이션을 먼저 준비한다.
