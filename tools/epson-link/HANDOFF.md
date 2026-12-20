# 스타 CAD 크래프트 엡손 로봇 연동 — 이관 묶음 (2026-12-20)

EPSON_Robot_Connect 프로젝트에서 만든 것을 스타 CAD 크래프트 개발 프로젝트로 넘기는 폴더입니다.
스타 CAD 의 로봇 작업대 > [실제 로봇 연결] 창에서 엡손 T6-B602S 를 연결, 조그, 재생, 정지하게 하는 변경입니다.

## 1. 들어 있는 것

| 폴더·파일 | 내용 | 받는 쪽에서 할 일 |
|---|---|---|
| `cad\ext\robot\robot.js` | 고친 로봇 작업대 스크립트 (원본 v233.69 에서 14곳) | CAD 저장소 `tools/cadpro/ext/robot/robot.js` 와 바꿈 |
| `cad\ext\robot\models\epson_t6b602s.Robot_SW` | 고친 엡손 로봇 파일 (comm, ctrlYaw 90) | CAD 저장소 `tools/cadpro/ext/robot/models/` 의 같은 파일과 바꿈 |
| `cad\CHANGES.md` | 바꾼 곳 전부 (바꾸기 전·후), 넣는 법, 알아 둘 것 | 먼저 읽기 |
| `cad\make_patch.ps1` | 원본에 같은 변경을 다시 넣는 스크립트 | 저장소의 robot.js 가 v233.69 보다 새것일 때 씀 |
| `cad\cad_link_window_sim.jpg` | 고친 CAD 의 [실제 로봇 연결] 창 (가짜 제어기 시험) | 참고 |
| `helper\epson_link_windows_x64.exe` | PC 도우미 epson_link 0.4.0 (Windows) | 홈페이지 내려받기 자리(두산용 sw_robot_link.exe 가 있는 곳)에 올림 |
| `helper\epson_link_rpi_arm64`, `epson_link_rpi_armv7` | 같은 프로그램의 0.3.0, 라즈베리파이 64비트·32비트 (0.4.0 으로 다시 빌드하지 않음) | 실물 라즈베리파이에서는 아직 돌려 보지 않음 |
| `helper\epson_cad_helper.bat` | 도우미 켜기 (`helper --live`) | exe 와 같은 폴더에 둠 |
| `helper\README.md` | epson_link 설명서 (명령, 줄 명령 표, 시험 내용) | 참고 |
| `src\epson_link\` | epson_link 소스 (Rust, Cargo.toml + src) | CAD 저장소의 도구 폴더에 넣음. 원본은 EPSON_Robot_Connect 의 `D:\epson\epson_link` |

## 2. 넣는 순서

1. `cad\CHANGES.md` 를 읽습니다.
2. CAD 저장소의 robot.js 버전을 확인합니다. v233.69 이면 `cad\ext\robot\` 의 두 파일로 바꿉니다. 더 새것이면 덮어쓰지 말고 아래처럼 다시 만듭니다 (바꿀 곳을 정확히 한 번씩 찾지 못하면 멈추고 어느 곳인지 알려 줍니다).

   ```
   powershell -ExecutionPolicy Bypass -File cad\make_patch.ps1 -Orig <저장소의 tools\cadpro 폴더> -Out <새 폴더>
   ```

3. `index.html` 에서 robot.js 의 `?v=` 값을 올립니다.
4. CAD 안내서(CLAUDE.md 의 Robot 절, `ext/ai/modules/robot.md`)에 엡손 실시간 연동과 좌표 90° 차이를 적습니다 (아래 3장). 이 묶음은 안내서를 고치지 않았습니다.
5. 게시한 뒤 4장의 시험을 합니다.

## 3. 꼭 알아야 할 것

- **좌표 90° 차이.** CAD 의 T6 모델은 정면이 +X (J1 0° = 정면, 범위 ±132°), 실제 제어기는 정면이 +Y (J1 90° = 정면, 범위 -42° ~ 222°) 입니다. 같은 로봇을 90° 돌려 본 것입니다.
  - 제어기 J1 = CAD J1 + 90°, 제어기 (X, Y, U) = (-y, x, u + 90), 제어기 Z = -CAD J3.
  - 실시간 연동은 도우미가 바꿉니다. `robot program` 의 SPEL+ 는 로봇 파일의 `ctrlYaw` 로 바꿔 내고 첫머리에 `' frame: controller` 줄을 답니다.
  - **지금 게시된 CAD(v233.69)가 쓰는 SPEL+ 프로그램은 실제 로봇에서 90° 돌아간 자리로 갑니다.** 그런 파일은 `epson_link run <파일> --cad-frame` 으로 돌려 보냅니다.
- **정지 보완 (모든 로봇 공통, CHANGES 의 R12~R14).** 전에는 robot play·궤적 재생 중에 정지를 눌러도 지금 구간만 멈추고 다음 점으로 다시 출발했습니다. 가짜 엡손 제어기로 본 것이고 두산으로는 확인하지 않았습니다.
- **연동 방식.** 엡손은 로봇에 넣는 통신 프로그램이 없습니다. 제어기의 Remote Ethernet(TCP 5000)에 PC 도우미가 붙습니다. 제어기에서 Control Device 를 Remote Ethernet 으로 하고 감시 전용(Use only for monitoring)을 꺼야 움직입니다. 그 전에는 연결 요청에 "읽기만 됨"이라고 답합니다.
- **도우미 주소.** `http://127.0.0.1:8770` (두산 도우미와 같은 주소라 둘을 함께 켤 수 없음, `--helper-port` 로 바꿀 수는 있으나 CAD 는 8770 만 부름). 요청은 `https://starworks-korea.github.io` 와 이 PC(127.0.0.1, localhost) 페이지에서만 받습니다. CAD 주소가 바뀌면 `--allow-origin <주소>` 를 붙입니다.
- **안전 한도.** 항상 저전력, Speed 기본 10 % (최대 30 %), 직선 100 mm/s 이하, 범위 밖 목표는 보내지 않음, 움직이는 줄은 `helper --live` 일 때만.
- LS6 (`epson_ls6b602s.Robot_SW`) 는 고치지 않았습니다. 실물로 좌표를 확인한 뒤 같은 방법으로 넣을 수 있습니다.

## 4. 시험한 것과 못 한 것

| 항목 | 결과 |
|---|---|
| 도우미 줄 명령 전부 (가짜 제어기 `epson_link sim`) | 통과 |
| 고친 CAD 화면 → 도우미 → 가짜 제어기: 연결, 범위 안으로, 조그 실시간, 재생(MoveJ·MoveL), 재생 중 정지 | 통과 (CAD 를 이 PC 주소 127.0.0.1 로 띄워 시험) |
| 모의 로봇(화면 안)으로 4축 MJ·LJ | 통과 |
| 실제 제어기: 도우미 연결 요청이 닿고 "읽기만 됨"을 답함 | 확인 (움직임 없음) |
| 게시된 CAD 페이지(https)에서 도우미 부르기 | **못 함.** 크롬의 로컬 네트워크 허용이 필요하고, 시험에 쓴 내장 브라우저가 막음. 게시 뒤 크롬에서 확인할 것 |
| 실제 엡손 로봇을 터미널(`epson_link run`)로 움직이기 | 통과 (12-20 밤: 스타 CAD 에서 만든 지름 100 원 1회 + 정면 복귀, helper\README.md 1-1장) |
| 실제 엡손 로봇을 CAD 화면의 도우미(helper)로 움직이기 | **못 함.** 패치가 게시되지 않아 CAD 화면에서 부를 수 없음. 제어기는 이제 Remote Ethernet 제어 상태 |
| 두산 로봇에서 R12~R14(정지 보완)와 다른 변경의 영향 | **못 함.** 두산 쪽 줄(`doosan-drl-line-v2`)은 바꾸지 않았으나 goTo·Link.stop 은 공통 |
| VS Code 확장 화면에서 도우미 부르기 | 못 함 |
| 라즈베리파이 실물 실행 | 못 함 |

게시 뒤 시험 순서: 가짜 제어기 `epson_link sim --scenario packing --port 5905` → 도우미 `epson_link helper --live --yes` (`--yes` 는 127.0.0.1 에만 연결됨) → CAD 에서 로봇 작업대 > 실제 로봇 연결 > 연결 대상 "실제 로봇 (PC 도우미)", IP 127.0.0.1, 포트 5905 → 연결 → 범위 안으로 → 재생 → 정지.

## 5. 실제 로봇 메모 (2026-12-20, T6-B602S, 펌웨어 7.5.59.0)

- 제어기 주소 192.168.0.1, 포트 5000, 비밀번호 없음. 공유기와 주소가 겹쳐 PC 유선 랜을 192.168.0.199 로 고정해 둠.
- 상자에서 꺼낸 포장 자세는 동작 범위 밖 (J1 -44.3°, J2 154.8°) → [범위 안으로] 를 먼저 눌러야 함.
- 오래 켜지 않은 로봇은 모터 켜기에 주 회로 충전 약 2분 (오류 4229 → 2599 → 리셋 → 다시 켬, 도우미가 기다림).
- 12-20 밤에 Control Device 를 Remote Ethernet 으로 바꾸고 감시 전용을 껐음. RC+ 가 접속해 있으면 도우미의 이동 명령이 거절되므로 RC+ 는 Disconnect 해 둘 것.
- 누를 수 있는 비상정지 버튼이 아직 없음 (EMERGENCY 점퍼 커넥터와 TP 포트 덮개로 시험). 실제 구동 전에 비상정지 버튼을 달 것.
