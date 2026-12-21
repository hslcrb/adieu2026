# 3D 겨울 우체국·미니룸(Win95 CRT)·기계식 타자기 개발기

정적 WebP/PNG 이미지를 걷어내고, 기존 Blender 모형실의 따뜻한 미니어처 감성을 100% 그대로 유지하는 실시간 웹 3D(WebGL · Three.js) 경험으로 전환한 기록이다. 우체국과 우체통을 직접 누르고, 미니룸의 컴퓨터를 켜면 Windows 95 감성의 가상 화면이 부팅되며, 편지를 칠 때 실제 3D 기계식 타자기가 작동하고, 라이트(겨울 낮)·다크(겨울 밤) 테마가 2D 화면과 3D 광원 전체에 동시에 반영되도록 설계했다.

---

## 1. 왜 정적 렌더에서 실시간 Blender 3D로 전환했는가

기존 첫 화면은 `station.webp` 한 장 위에 HTML 버튼과 CSS 연기를 겹쳐 둔 구조였다.
- 정적 이미지는 드래그·길게 누르기로 선택되거나, 라이트 모드로 바꿔도 밤 조명이 구워진 그림이 그대로 남는 한계가 있었다.
- 우체국이나 우체통을 직접 클릭해도 실제 물체가 반응하는 느낌보다 일반 웹 링크를 누르는 감각에 가까웠다.
- 미니룸의 컴퓨터 역시 누르면 즉시 라우트가 바뀌는 평면 화면 전환이었고, 타자기는 CSS 박스 조합으로만 표현돼 있었다.

목표는 분명했다. **“기존 Cycles 렌더의 손으로 빚은 듯한 미니어처 감성(부드러운 베벨, 무광 에나멜·황동·리넨·눈의 질감, 따뜻한 실내등)은 단 1%도 잃지 않으면서, 모든 핵심 사물이 웹에서 살아 움직이고 손에 닿듯 반응하게 만든다.”**

---

## 2. Blender 3D 모델링 및 웹 최적화 파이프라인

외부 에셋이나 CDN을 전혀 쓰지 않고, 저장소 내부의 Blender Python 스크립트만으로 `.blend` 원본과 웹용 `.glb`를 모두 재현 가능하게 만들었다.

### 2.1 산출물 목록 (`public/atelier/models/`)

| 모델 파일 | Blender 스크립트 | 주요 인터랙션 피벗 / 계층 | 크기 |
| --- | --- | --- | ---: |
| `station.glb` | [export_web.py](../art/blender/export_web.py) | `Interactive_PostOffice`, `Interactive_PostOffice_Door`, `Interactive_Postbox`, `Interactive_Postbox_Envelope`, `Interactive_Book_Bench`, `Interactive_Book_Cover`, `Interactive_Lantern_L/R`, `Interactive_Chimney`, `Interactive_Trees_L/R`, `Environment_Valley` | 3.2 MB |
| `house.glb` | [export_web.py](../art/blender/export_web.py) | 문 경첩 피벗(`Interactive_PostOffice_Door`), 굴뚝(`Interactive_Chimney`) | 934 KB |
| `mail.glb` | [export_web.py](../art/blender/export_web.py) | 밀랍 봉투(`Interactive_Postbox_Envelope`) | 205 KB |
| `book.glb` | [export_web.py](../art/blender/export_web.py) | 표지 경첩 피벗(`Interactive_Book_Cover`) | 119 KB |
| `miniroom.glb` | [atelier_props.py](../art/blender/atelier_props.py) | `Interactive_Computer`, `Interactive_Turntable`(`Vinyl_Platter`, `Turntable_Tonearm`), `Interactive_Lamp`(`Lamp_Shade`), `MiniMe_Root`(팔·다리·4종 의상 `Look_0..3`), `Interactive_Pet`(`Pet_0..2`) | 533 KB |
| `computer.glb` | [atelier_props.py](../art/blender/atelier_props.py) | UV 매핑된 `CRT_Screen`, `Power_LED`, `HDD_LED`, 3.5인치 플로피·키보드·마우스·머그컵·항공우편 봉투 | 770 KB |
| `typewriter.glb` | [atelier_props.py](../art/blender/atelier_props.py) | `Carriage_Group`, `Return_Lever`, `Typebar_Hammer`, `Spool_L`, `Spool_R`, 개별 키캡 `Key_A..Z` · `Key_Space` · `Key_Enter` · `Key_Backspace` | 551 KB |

### 2.2 드로우콜 압축과 정적 자산 보안 준수
- 원본 `station.blend`는 오브젝트가 1,651개에 달해 그대로 WebGL에 올리면 드로우콜이 폭증한다.
- 의미 있는 인터랙션 단위(우체국 본체, 문, 우체통, 봉투, 책 표지, 가로등, 좌/우 전나무, 설원 지형)로만 노드를 보존하고, 각 단위 안의 `CURVE`/`FONT`/베벨 모디파이어를 메쉬로 변환한 뒤 단일 멀티-머티리얼 메쉬로 병합했다. 덕분에 드로우콜을 약 20개 수준으로 낮추면서도 모든 문구(`POST OFFICE`, `POST`, `ADIEU 2026`, `ADIEU 95`)와 둥근 베벨을 유지했다.
- `public/_headers`의 엄격한 CSP(`script-src 'self'`, `connect-src 'self'`, `'unsafe-eval'` 금지)를 깨뜨리지 않도록 Draco WASM 외부 로더나 CDN 없이 순수 `three` + `GLTFLoader`로 로컬 `/atelier/models/*.glb`를 불러온다.
- [security.mjs](../scripts/security.mjs)의 정적 자산 허용 확장자 표에 `'.glb': 'model/gltf-binary'`를 등록해 Cloudflare Workers Static Assets 배포 검사를 통과하도록 맞췄다.

### 2.3 트러블슈팅 실록

#### ① `bpy.ops.object.join()` 스케일 왜곡으로 카메라가 눈 메쉬에 갇힌 문제
- **증상**: 초기 GLB 내보내기 후 브라우저에서 `#post-office`를 열자 화면 전체가 하얀 눈 질감으로 뒤덮였다. GLB 바운딩 박스를 검사해 보니 `station.glb`가 `[-13.39, -4.14, -27] ~ [40.95, 27.03, 52.34]`로 팽창해 카메라 위치(`z = 29.2`)를 통째로 삼키고 있었다.
- **원인**: `bpy.ops.object.join()`은 선택된 첫 번째 활성 오브젝트(`mesh_objs[0]`)의 로컬 좌표계와 스케일을 그대로 상속한다. 비균일 스케일이 걸린 눈더미(`ball`)나 큰 전나무(`h=6.18`)가 활성 오브젝트로 잡히면서 병합된 전체 지형이 왜곡된 것이다.
- **해결**: 병합 직전 `root_obj.matrix_world`와 동일한 위치·회전·단위 스케일 `(1, 1, 1)`을 가진 빈 타겟 메쉬 `target_obj`를 생성해 활성 오브젝트로 지정한 뒤 병합하도록 수정했다. 수정 후 바운딩 박스가 정확히 `station.glb: [-17.5, -1.06, -9.76] ~ [17.5, 6.51, 23]`으로 복원됐다.

#### ② 타자기 정적 활자 막대와 하단 키 열 겹침
- **증상**: 첫 브라우저 시각 점검에서 `typewriter.glb`의 중앙 정적 활자 막대(`Static typebar`)가 상단 `QWERTY` 키 열과 겹쳐 보이고, 하단 `ZXCVBNM` 및 스페이스바가 전면 베젤에 가려 어둡게 보였다.
- **해결**: 활자 바스켓을 후드 안쪽(`y = 0.24, z = 0.72`)으로 정리하고, 3개 자판 열과 스페이스바를 계단식으로 높여 모든 원형 황동 테두리 키캡과 빨간 Enter 키, 크림색 스페이스바, `ADIEU 26` 황동 명판이 또렷하게 드러나도록 보정했다.

#### ③ 전나무 27그루 그림자 패스 최적화
- **원인**: 27그루의 전나무 전체에 `castShadow = true`와 1024px PCF 그림자 맵을 적용하면 매 프레임 6만여 폴리곤을 두 번 렌더링해 저전력 기기·소프트웨어 WebGL에서 부하가 커진다.
- **해결**: [PostOfficeScene.tsx](../components/PostOfficeScene.tsx)에서 핵심 랜드마크(`Interactive_PostOffice`, `Interactive_Postbox`, `Interactive_Book_Bench`, `Interactive_Lantern_*`)만 그림자를 드리우게 하고(512px PCFSoft), `devicePixelRatio` 상한을 `1.5`로 두었으며, 움직임 일시정지 상태에서 조명이 안정되면(`settledFrames > 18`) 불필요한 GPU 렌더링을 멈추도록 했다.

---

## 3. 몰입형 3D 인터랙션 설계

### 3.1 겨울 우체국 ([PostOfficeScene.tsx](../components/PostOfficeScene.tsx))
- **카메라 구도**: `atelier.py`의 원경 직교 구도(`(0, -29, 8.65)` → Three.js Y-up `(0, 7.9, 29.2)`, `FOV 20.5°`)를 망원 원근 카메라로 재현해, 기존 렌더와 동일한 정취를 유지하면서도 마우스 패럴랙스와 클릭 시 입체 돌리인(Dolly-in)을 구현했다.
- **선택 방지**: 캔버스와 스테이지에 `user-select: none`을 적용하고 `<img>` 요소를 완전히 제거해 어떤 브라우저에서도 평면 이미지로 드래그/선택되지 않는다.
- **오브젝트별 연출**:
  - **우체통 (`inbox`)**: 호버 시 밀랍 봉투가 살짝 떠오르며 따뜻한 스포트라이트가 켜지고, 클릭하면 카메라가 우체통 앞으로 이동하면서 봉투가 투입구 안으로 미끄러져 들어간 뒤 편지함으로 진입한다.
  - **우체국 (`home`)**: 호버 시 문이 살짝 열리며 실내 빛이 새어 나오고, 클릭하면 눈 위 발자국을 따라 현관으로 줌인되며 붉은 문(`Interactive_PostOffice_Door`)이 안쪽으로 활짝 열린 뒤 미니홈피로 진입한다.
  - **금박 회고록 (`review`)**: 우측 가로등 앞 눈 덮인 나무 그루터기에 놓인 3D `ADIEU 2026` 앨범을 누르면 표지(`Interactive_Book_Cover`)가 펼쳐지며 회고 화면으로 이동한다.
  - **환경 소품**: 가로등 클릭(불빛 2단계 조절), 전나무 클릭(탄성 흔들림 + 3D 눈송이 파티클 분사), 굴뚝 클릭(따뜻한 연기 추가 피어오름)과 Web Audio 차임벨을 연결했다.
- 하단 종이표(`편지함`, `미니홈피`, `올해의 회고`)에 마우스나 키보드 포커스를 올려도 3D 장면의 해당 사물이 똑같이 반응하고 같은 카메라 전환이 실행된다.

### 3.2 3D 미니룸과 Windows 95 CRT 가상 컴퓨터 ([MiniRoom3D.tsx](../components/MiniRoom3D.tsx) · [Win95Computer.tsx](../components/Win95Computer.tsx))
- **3D 미니룸**: 창문 뒤 별도 오프스크린 캔버스 텍스처로 `첫눈 내린 밤 / 노을 지는 저녁 / 벚꽃 핀 아침`을 실시간 렌더링하고, 미니미 4종 의상과 단짝 3종(치즈 고양이·바둑이·눈토끼), LP 턴테이블 회전·톤암 이동, 플로어 램프 점등을 모두 3D로 반영했다. 바닥을 클릭하거나 방향키를 누르면 미니미가 다리를 번갈아 움직이며 걸어간다. WebGL이 없는 환경에서는 기존 `lib/pixel-room.ts` 2D 캔버스로 자동 전환된다.
- **Windows 95 CRT 전원 시퀀스**: 미니룸의 컴퓨터를 클릭하면 카메라가 책상 위 CRT 모니터로 줌인(390ms)한 뒤, `computer.glb` 3D 배경과 함께 베이지색 `ADIEU · 95 CRT` 모니터 베젤이 열린다.
  1. **전원 점등 (`poweron`)**: 물리 스위치 클릭음 + 녹색 전원 LED 점등 + 수평 형광선이 화면 전체로 펼쳐지는 CRT 워밍업 애니메이션
  2. **부팅 (`boot`)**: 하늘·구름 그라데이션의 `Winter 95` 스플래시, 하단 진행 막대, Web Audio 90년대풍 화음 부팅음
  3. **가상 바탕화면 (`desktop`)**: 클래식 청록(`#008080`, 다크 모드 `#0b4f58`) 배경, 입체 베벨 창(`아듀 우체국 95`), 바탕화면 아이콘(`편지함 / 편지 쓰기`, `겨울 낮/밤`, `미니룸으로`), 시작 메뉴와 실시간 한국어 시계가 있는 작업 표시줄
  4. **종료 (`shutdown`)**: 전원 버튼이나 `Esc`를 누르면 화면이 가운데 흰 점으로 수축하는 CRT 소멸 애니메이션과 종료음 뒤 미니룸으로 복귀한다.

### 3.3 3D 기계식 타자기 ([Typewriter3D.tsx](../components/Typewriter3D.tsx) · [Typewriter.tsx](../components/Typewriter.tsx))
- 기존 `Mechanism.strike(letter, fraction)` 인터페이스를 그대로 유지해 한글 IME 조합 완료 시점과 영문·기호 입력을 손실 없이 연동했다.
- 입력한 글자에 대응하는 3D 키캡(`Key_*`)이 물리적으로 눌렸다 복원되고, 중앙 활자 해머(`Typebar_Hammer`)가 플래튼을 타격하며, 좌우 리본 스풀이 회전하고, 커서 위치(`fraction`)에 맞춰 상단 캐리지가 좌우로 이동한다. `Enter` 입력 시 크롬 리턴 레버가 당겨지며 캐리지가 왼쪽 여백으로 복귀한다.

---

## 4. 라이트(겨울 낮) · 다크(겨울 밤) 테마 동기화

- [Atmosphere.tsx](../components/Atmosphere.tsx)에 `MutationObserver` 기반 `useTheme()` 훅과 `setAppTheme()`을 추가하고, 브라우저 상태 표시줄의 `<meta name="theme-color">`까지 실시간 갱신한다.
- **다크 모드 (겨울 밤)**: 짙은 남색 밤하늘, 보름달, 반짝이는 별빛, 푸른 달빛 방향광과 강한 호박색 실내·가로등·전구 발광.
- **라이트 모드 (겨울 낮)**: 맑은 겨울 아침 하늘 그라데이션(`#6ba7d6 → #faebd3`), 빛나는 겨울 해, [Snowfall.tsx](../components/Snowfall.tsx) 셰이더의 `daylight` 유니폼으로 별빛만 부드럽게 숨기고 흰 눈송이만 유지, 짙은 남색 타이틀과 밝은 태양광 3D 조명으로 전환된다.
- 미니룸, Windows 95 바탕화면, 3D 타자기, 로그인 모달까지 모든 3D·2D 요소가 같은 테마 상태를 따른다.
