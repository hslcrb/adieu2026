# 아듀 우체국 모형실

[Adieu-2026.blend](./Adieu-2026.blend)를 Blender에서 열면 카메라가 눈 쌓인 우체국을 바라본다. 창 위쪽의 장면 선택기에서 아래 이름을 고르면 소품별로 재질, 조명, 카메라까지 편집할 수 있다. 각 장면을 다른 작업에 가져올 때는 **File → Append → 해당 .blend → Scene**을 사용한다.

| 장면 | 개별 라이브러리 | 오브젝트 | 웹용 이미지 |
| --- | --- | ---: | --- |
| station | [우체국과 전나무 숲](station.blend) | 1,651 | [첫 화면](../../public/atelier/station.webp) |
| mail | [눈 쌓인 우체통](mail.blend) | 40 | [편지](../../public/atelier/mail.webp) |
| house | [불 켜진 집](house.blend) | 589 | [미니홈피](../../public/atelier/house.webp) |
| book | [금박 회고록](book.blend) | 36 | [회고](../../public/atelier/book.webp) |

[배경이 투명한 원본 PNG 네 장](renders)도 함께 보관한다.

Blender 5.2.3과 Cycles로 작업했다. 모델은 모두 [atelier.py](./atelier.py)에서 직접 만들었다. 무작위 배치는 시드 2026을 쓴다. 나무와 지붕의 눈, 색칠한 금속, 전구, 작은 발자국도 장면 안에 있다. 다운로드할 외부 모델이나 텍스처가 없다.

## 원본에서 다시 만들기

저장소 루트에서 실행한다. 첫 명령은 새 Blender 프로세스에서 모델을 처음부터 다시 만들고 기존 .blend를 덮어쓴다. 편집한 파일을 보관하려면 복사본에서 실행한다. 기존 모형을 렌더링만 하려면 두 번째 명령만 쓴다. Blender와 FFmpeg가 PATH에 있어야 한다.

```sh
blender --background --factory-startup --python-exit-code 1 --python art/blender/atelier.py
blender --background --factory-startup art/blender/Adieu-2026.blend --python-exit-code 1 --python art/blender/render.py
```

렌더링 결과는 먼저 `.scratch/atelier`에 투명 PNG로 생기고, [public/atelier](../../public/atelier)에 WebP로 변환된다. 작업 때 사용한 해상도와 샘플 수는 [render.py](render.py)에 있다. 클라우드 빌드는 완성된 WebP만 배포한다. [눈송이와 별빛](../../components/Snowfall.tsx), [산등성이](../../public/atelier/fells.svg), [종이 결](../../public/atelier/grain.svg), 링크와 한글은 웹에서 별도로 얹는다.
