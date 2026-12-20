# bracket — 로봇 끝단 드라이버 브래킷 도구 (러스트)

EPSON T6-B602S 끝단 드라이버 브래킷(PRD-M0001_DRIVER-BRKT-T6B, Rev A)의 모델, STEP, 출력용 STL, 간섭 검사, 무게·BOM, 렌더 시트, 확인용 약도를 만드는 프로그램입니다. 2026-12-20 에 파이썬 스크립트(model.py, build.py, render.py, sketch.py)를 러스트로 옮겼습니다. 파이썬과 Open CASCADE 는 쓰지 않습니다.

## 쓰는 법

```
cargo build --release
target/release/bracket build <폴더>        STEP 3개, STL 3개, bom.json, 렌더 시트 PNG·PDF, 뷰 그림 5장
target/release/bracket model <폴더>        렌더 시트 없이 STEP·STL·BOM·검사만
target/release/bracket sketch <그림.png>   확인용 약도
target/release/bracket probe               부품별 면·모서리 수, 부피, 닫힘 확인
```

전체 실행은 4~5초입니다(파이썬 판은 형상 커널을 불러오는 데만 그보다 오래 걸렸습니다).

## 파일

| 파일 | 하는 일 |
|---|---|
| `src/model.rs` | 치수, 부품 형상, 품번·색·밀도·자리 (치수를 고치는 곳) |
| `src/brep.rs` | 면·모서리로 적는 솔리드, 닫힘 검사, 삼각형 나누기, STL 저장 |
| `src/step.rs` | STEP AP242 쓰기(조립 나무·이름·색), 다시 읽어 확인 |
| `src/build.rs` | 전체 순서: STEP → STL → 재읽기 → 간섭 검사 → 무게·BOM → 시트 |
| `src/raster.rs`, `src/sheet.rs` | 뷰 그리기(단면 포함)와 A3 렌더 시트 |
| `src/draw.rs`, `src/sketch.rs` | 글자·치수선 그리기와 확인용 약도 |
| `fonts/` | 나눔고딕(네이버, OFL 1.1). 실행 파일 안에 들어갑니다 |

## 형상을 적는 방식과 한계

파이썬 판은 Open CASCADE 로 상자에서 원통을 빼는 식(불리언)이었습니다. 이 프로그램은 불리언 없이 부품의 면과 모서리를 직접 적습니다(평면, 원통, 원뿔 / 직선, 원호, 쌍곡선, 3차 스플라인). 그래서 가볍고 빠르지만, 새로운 모양(예: 필렛, 비스듬한 구멍)을 넣으려면 그 면과 모서리를 `model.rs` 에 직접 적어야 합니다. 닫힌 솔리드가 아니면 `build` 가 멈추고 이유를 알립니다.

## 파이썬 판과 같은지 확인한 것 (2026-12-20)

- STEP: 조립 나무 27줄·품번·색이 같고, 부품 12종 모두 Open CASCADE 검사에서 유효, 부피가 기존과 0.001 mm³ 안에서 같으며 서로 뺀 부피가 0.
- STL: 꼭짓점이 기존 STEP 면에서 0.000002 mm 안, 삼각형 수와 부피가 기존과 거의 같음(4120/4234, 2788/2996, 2052/2052).
- 간섭 0건, 부품 무게 10종과 조립 질량 654 g, 외형 300 × 93 × 30 이 기존 시트와 같음.
- 다른 점: 원통 면을 반쪽 2장으로 나눠 적어서 STEP 의 면 수가 기존보다 많습니다(모양은 같음).
