# Cloudflare 배포

Node.js 24에서 `npm ci`, `npm test`, `npm run typecheck`, `npm run build`, `npm run worker`를 차례로 실행한다. `node scripts/deploy.mjs --check`는 외부 요청 없이 빌드 산출물과 파일 목록을 검사한다. 작업 디렉터리는 저장소 루트다.

## 기존 서비스 업데이트

1. Cloudflare의 대상 계정에 한정된 Workers Scripts Write 권한과 계정 ID를 준비한다. 비밀 저장소에서 배포 프로세스에만 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` 환경 변수를 전달한다. 두 변수 모두 브라우저에 노출되는 `NEXT_PUBLIC_` 접두사를 사용하지 않는다.
2. 위 검증 후 `node scripts/deploy.mjs`를 실행한다. [Direct Upload](https://developers.cloudflare.com/workers/static-assets/direct-upload/) 세션에 변경된 자산을 올리고 발급된 완료 토큰을 Worker 코드에 연결한다. 실행 중인 Worker 이름은 `adieu2026`이다. DNS와 저장소는 유지된다.
3. HTTPS 첫 화면과 `/api/vault`의 미인증 응답 401을 확인한다. 두 기기에서 링크 발행과 열기, 편지 남기기와 받기, 링크 닫기를 점검한다. 검증용 계정에 실사용자의 기록이나 복구 코드를 입력하지 않는다.

## 빈 계정에서 시작할 때

아직 Worker가 없는 계정에만 최초 1회 `node scripts/deploy.mjs --first`를 쓴다. 이때 v1 마이그레이션으로 SQLite 기반 `VaultStorage` 클래스를 만든다. [사용자 지정 도메인](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)은 Workers 설정에서 직접 연결한다. 배포 스크립트는 기존 DNS 레코드를 교체하지 않는다.

정적 파일은 ASSETS, 암호화 문서와 받은 편지는 VAULT, 쓰기 요청 빈도 제한은 API_LIMIT 바인딩을 사용한다. 유료 플랜 전환이나 D1 추가가 필요 없다. 무료 한도가 소진되면 저장과 읽기가 일시 중단될 수 있다. 요청 제한은 Cloudflare 위치별 IP 기준 분당 60회이며 공유 네트워크에서는 여러 사용자가 합산될 수 있다.

## 배포와 보관의 경계

정적 자산과 Worker 코드는 이전 배포 버전으로 되돌릴 수 있다. 이미 받은 편지, 저장한 회고, 발행된 공유 링크는 코드 롤백만으로 되돌아가지 않는다. 암호문 형식, 키 파생 라벨, SQLite 스키마를 변경할 때는 기존 자료를 읽을 수 있도록 호환 마이그레이션을 먼저 준비한다.
