# 아듀 우체국 모형실

[Adieu-2026.blend](./Adieu-2026.blend)를 Blender에서 열면 카메라가 눈 쌓인 우체국을 바라본다. 창 위쪽의 장면 선택기에서 아래 이름을 고르면 소품별로 재질, 조명, 카메라까지 편집할 수 있다. 각 장면을 다른 작업에 가져올 때는 **File → Append → 해당 .blend → Scene**을 사용한다.

| 장면 / 모델 | 개별 라이브러리 | 웹용 3D GLB | 용도 |
| --- | --- | --- | --- |
| station | [우체국과 전나무 숲](station.blend) | [station.glb](../../public/atelier/models/station.glb) | 첫 화면 인터랙티브 3D 겨울 우체국 |
| mail | [눈 쌓인 우체통](mail.blend) | [mail.glb](../../public/atelier/models/mail.glb) | 편지함 · 로그인 3D 모형 |
| house | [불 켜진 집](house.blend) | [house.glb](../../public/atelier/models/house.glb) | 미니홈피 3D 모형 |
| book | [금박 회고록](book.blend) | [book.glb](../../public/atelier/models/book.glb) | 회고 3D 모형 |
| miniroom | [미니룸 디오라마](miniroom.blend) | [miniroom.glb](../../public/atelier/models/miniroom.glb) | 3D 미니룸 (의상 4종 · 단짝 3종 · 전축 · 램프 · 컴퓨터) |
| computer | [레트로 CRT 컴퓨터](computer.blend) | [computer.glb](../../public/atelier/models/computer.glb) | 미니룸 Windows 95 CRT 몰입 전환 배경 |
| typewriter | [기계식 타자기](typewriter.blend) | [typewriter.glb](../../public/atelier/models/typewriter.glb) | 편지 작성 실시간 3D 타자기 |

[배경이 투명한 원본 PNG 네 장](renders)과 WebP 폴백 자산도 함께 보관한다. 모든 지오메트리·재질·눈·글자·피벗은 외부 모델 없이 [atelier.py](./atelier.py), [export_web.py](./export_web.py), [atelier_props.py](./atelier_props.py)에서 직접 생성한다.

## 원본에서 웹용 GLB 다시 만들기

저장소 루트에서 Blender 4.0 이상으로 실행한다.

```sh
blender --background --factory-startup --python-exit-code 1 --python art/blender/export_web.py
blender --background --factory-startup --python-exit-code 1 --python art/blender/atelier_props.py
```

기존 Cycles 스틸 렌더를 재생성하려면 아래 명령을 사용한다.

```sh
blender --background --factory-startup --python-exit-code 1 --python art/blender/atelier.py
blender --background --factory-startup art/blender/Adieu-2026.blend --python-exit-code 1 --python art/blender/render.py
```

상세한 피벗 설계, 메쉬 병합 최적화와 트러블슈팅은 [3D 아틀리에 개발기](../../docs/atelier-3d-devlog.md)에 기록했다.
