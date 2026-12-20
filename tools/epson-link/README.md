# epson_link 0.4.1 — EPSON T6-B602S 연결·제어 프로그램

스타 CAD 크래프트에서 만든 로봇 동작을 실제 엡손 T6-B602S 로 보내는 프로그램입니다 (Rust, Windows·라즈베리파이 공통).
통신은 엡손 Remote Ethernet (TCP 5000, 글 명령)입니다. 2026-12-20 작성. 0.3.0 에서 스타 CAD 의 [실제 로봇 연결] 창이 부르는 PC 도우미(`helper`)를 넣었습니다 (3장).

## 1. 첫 실물 시험(2026-12-20)에서 안 된 점과 프로그램에 넣은 것

| 번호 | 안 된 점 | 원인 | 0.2.0 에서 |
|---|---|---|---|
| 1 | 로봇에 연결이 안 됨 | 공유기와 제어기 주소가 둘 다 192.168.0.1 이라 글이 Wi-Fi 쪽으로 나감 | 유선 랜 주소를 골라 보냄(`--bind`, 화면은 자동). RC+ 용 중계(`relay`). 0.1.0 부터 있음 |
| 2 | 우리 프로그램으로는 위치 읽기·이동이 안 됨 | 제어기가 "감시 전용" 설정. 제어 장치가 RC+(PC) | 상태를 읽어 "Auto 꺼짐 = 읽기만 됨"과 바꾸는 곳을 알려 줌. 설정은 사람이 바꿈 |
| 3 | 비상정지·안전문 열림이 켜져 있음 | 버튼이 아니라 EMERGENCY 커넥터와 TP 포트가 비어 있었음 | 비상정지·안전문일 때 확인할 곳(커넥터, TP 포트)을 알려 줌 |
| 4 | 리셋해도 비상정지가 안 풀림 | 리셋은 오류만 지움 | `reset` 명령과 화면 버튼에 그 설명을 넣음 |
| 5 | 팔 하나만 움직이는 명령이 거절됨 (오류 4001) | 상자에서 꺼낸 포장 자세가 동작 범위 밖 (J1 -44.3°, J2 154.8°) | `recover`: 범위 밖 관절을 한 번에 범위 안으로 옮김 (속도 1 %). 범위 밖이면 다른 이동은 막음 |
| 6 | 모터가 바로 안 켜짐 (오류 4229 → 2599) | 오래 켜지 않은 로봇은 주 회로 충전에 약 2분 | 모터 켜기가 충전을 기다렸다가 리셋하고 다시 켬 |
| 7 | 홈 자세가 없음 (오류 2228), 펄스 0 자세는 정면이 아님 | 제어기에 홈 미등록. 펄스 0 은 오른쪽(+X) | `home` = 정면 자세(J1 90°, J2 0°, Z 0, U 0)를 직접 지정 |
| 8 | "10초 동안 천천히"를 맞추기 어려움 | 엡손 속도는 % 로만 정함 | `--time 초`: 실제로 잰 빠르기로 속도 % 를 계산 |
| 9 | 프로그램의 첫째 팔 범위가 틀림 | ±132° 로 넣어 두었으나 실제는 -42° ~ 222° | 연결하면 제어기에서 동작 범위를 읽음 (못 읽으면 12-20 에 읽은 값) |
| 10 | 오류 번호의 뜻을 몰라 매번 찾음 | — | 만난 번호(0423, 0502, 1502, 2228, 2599, 4001, 4229 …)의 뜻과 할 일을 보여 줌. RC+ 가 깔린 PC 는 원문도 |
| 11 | 프로그램에서 멈출 방법이 필요함 | — | 멈춤 명령($Abort): 화면의 멈춤 버튼, 명령줄의 Ctrl+C. 비상정지 버튼을 대신하지는 못함 |
| 12 | 제어기를 다시 켜면 화면이 조용히 멈춤 | 연결이 끊김 | 끊겼다고 알리고 1분 뒤 다시 연결하라고 안내 (자동 재연결은 아직 없음) |

## 1-1. 첫 실제 동작(2026-12-20 밤)과 0.4.0 에서 바뀐 것

2026-12-20 21:55 에 이 프로그램으로 실제 T6-B602S 를 처음 움직였습니다. 스타 CAD 에서 만든 원 경로(`epson_circle.swcad` → `robot program`)를
`run epson_circle.result.json --cad-frame --speed 5 --speeds 31 --live` 로 보냈고, 제어기가 동작 7개(Go, Move, Arc3 두 번, Move, Go)를 모두 오류 없이 끝냈다고 답했습니다.
원: 중심 X 0, Y 400, Z -100 (제어기 좌표), 지름 100 mm. 끝난 자리는 정면 자세(X 0, Y 600, Z 0)로 읽혔습니다. 원 모양과 걸린 시간은 사람이 본 것으로 확인해야 합니다.

| 번호 | 실물에서 본 것 | 0.4.0 에서 |
|---|---|---|
| 13 | 위치 읽기(Print)의 답이 `#Execute," 값 … (줄바꿈) "` 로 따옴표 안에 줄바꿈이 있어, 다음 명령의 답이 한 줄씩 밀림 ("응답 12"로 보임) | 따옴표가 닫힐 때까지 이어 읽음. 가짜 제어기도 같은 꼴로 답함 |
| 14 | 스타 CAD 의 원호(`Arc 경유, 끝 CP` 반원 두 줄)를 보내지 못함 | Arc·Arc3 를 읽어 Arc3 로 보냄. 원호 위 36곳의 동작 범위를 먼저 검사. CP 는 쓰지 않아 반원 끝에서 잠깐 섬 |
| 15 | RC+ 가 접속해 있으면 Auto 가 꺼져 `$Reset`·`$Execute` 가 응답 20 으로 거절됨. 제어기를 다시 켜면 RC+ 가 스스로 다시 붙음 | 안내 글에 까닭 둘(RC+ 접속, 제어 장치 설정)과 푸는 곳을 적음. RC+ 는 [Setup]-[PC to Controller Communications]-[Disconnect] |
| 16 | 연결이 로그아웃 없이 끊기면 오류 1504 가 남음 | 움직이기 전에 1502~1504 를 알아서 리셋. 번호 설명 추가 |
| 17 | 원 하나를 그리려고 CAD 파일을 거쳐야 함 | `circle --center X,Y,Z --dia 지름 --time 초`: 지금 자리 → 원 시작점 위 → 내려감 → 원 → 올라옴 → 처음 자리 |
| 18 | 동작이 몇 초 걸렸는지 기록이 없음 | 동작마다 걸린 시간, 원호 합계, 끝난 자리를 적음. `--motor-off` 는 끝나면 모터를 끔 (틀어져 멈추면 늘 끔) |

움직이기 위한 제어기 설정: [Setup]-[System Configuration]-[Controller]-[Configuration] 의 Control Device = Remote Ethernet, [Remote Control]-[Ethernet] 의 Use only for monitoring 끔, Apply 뒤 Close (제어기가 약 40초 다시 켜짐).
터미널에서 사람 확인(yes)을 미리 넣으려면 PowerShell 에서 `'yes' | epson_link … --live` 로 씁니다.
## 1-2. 스타 CAD 창으로 실제 제어기에 붙여 본 것과 0.4.1 에서 바뀐 것 (2026-12-20 22시)

스타 CAD 의 [실제 로봇 연결] 창 → `helper`(읽기 전용) → 실제 T6-B602S 로 연결, PING, 제어기 상태, 자세 읽기를 했습니다. 로봇은 움직이지 않았습니다.
제어기의 정면 자세(X 0, Y 600, Z 0)가 CAD 에서 관절 0, 0, 0, 0 / 끝점 X 600, Y 0, Z 180.5 로 읽혀 90도 좌표 변환이 실물에서 맞았습니다.

| 번호 | 실물에서 본 것 | 0.4.1 에서 |
|---|---|---|
| 18 | 로그인한 채 60초 동안 명령이 없으면 제어기가 로그인을 끊고 오류 1504 를 남김. 그 뒤 명령은 `!…,11` | `helper` 가 연결돼 있는 동안 20초마다 `$GetStatus` 를 보냄. 실물에서 76초 뒤에도 자세가 읽힘. 가짜 제어기도 같은 끊김을 흉내 냄(`--sim-idle 60`) |
| 19 | 1504 기록이 남아 있으면 `helper` 가 연결을 거절함 | 통신이 끊겼던 기록(1502~1504)만 남은 상태는 연결됨. 첫 동작 때 리셋으로 지움 |
| 20 | `$Execute` 없이는 모터·모델·오류 글을 알 수 없음 | 엡손 공식 Node-RED 노드가 쓰는 감시 명령을 넣음: `$GetContVer`, `$GetContType`, `$GetContNo`, `$GetContDev`, `$GetRobotInfo`, `$GetMotor,0`, `$GetCpuLoad`, `$GetPartWarning,1`, `$GetErrMsg,번호,0`, `$GetErrFunc,번호`. 실제 T6-B 가 모두 답함 (`status` 로 봄). `$GetContDev` 는 UNKNOWN 으로 답해 보여 주지 않음 |
| 21 | 제어기 이름·오류 글에 UTF-8 이 아닌 글자가 오면 "응답을 받지 못함"이 될 수 있음 | 응답을 바이트로 읽어 모르는 글자만 바꿈 |
| 22 | 연결 화면(`ui`)은 끊기면 사람이 다시 눌러야 함 | 끊기면 60초를 센 뒤 다시 연결(로그인과 상태 읽기만). [연결 끊기]를 누르면 그만둠. 가짜 제어기로만 봄 |

감시 명령과 화면 다시 연결은 깃허브 공개 사례(Epson-Robots/node-red-contrib-epson-robot, Apache-2.0)를 비교해 넣은 것입니다.
## 2. 쓰는 법

`--live` 를 붙이지 않으면 보여 주기만 하고 보내지 않습니다. 실제 로봇은 보내기 전에 yes 를 묻습니다.

```
epson_link status                       상태, 움직이지 못하는 까닭, 정비 알람
epson_link where                        지금 위치 (관절·펄스·범위 안인지)
epson_link motor on --live              모터 켜기 (충전 기다림, 저전력)   motor off = 끄기
epson_link reset --live                 오류 지우기
epson_link recover --live               범위 밖 관절을 범위 안으로
epson_link home --time 10 --live        정면 자세로 약 10초
epson_link joint 0 90 -50 45 --time 8 --live     관절 값(°, °, mm, °)으로
epson_link run <result.json 또는 SPEL 파일> --live   스타 CAD 동작(Go·Move·Arc) 보내기, 동작마다 걸린 시간을 적음
epson_link circle --center 0,400,-100 --dia 100 --time 10 --live   원 한 바퀴 뒤 처음 자리로 (제어기 좌표 mm)
epson_link shell --live                 한 줄씩 직접 (where, on, recover, home, go, move, stop …)
epson_link ui [--live]                  연결·제어 화면 http://127.0.0.1:8765/
epson_link helper [--live]              스타 CAD 의 [실제 로봇 연결] 창이 부르는 PC 도우미 http://127.0.0.1:8770
epson_link run <파일> --cad-frame       예전 스타 CAD 가 쓴 프로그램(정면 +X)을 제어기 좌표(정면 +Y)로 90° 돌려 보냄
epson_link sim --scenario packing       가짜 제어기 (packing | ready | estop | monitor)
epson_link relay --port 10001 --bind <PC 유선 랜 주소>   RC+ 용 중계
```

PC 에 같은 대역의 랜 주소가 둘(예: Wi-Fi 와 유선)이라 제어기에 닿지 않으면 `--ip <제어기 주소> --bind <PC 유선 랜 주소>` 를 붙입니다.
오류 번호 원문: `--errfile <RC+ 설치 폴더의 ErrmsgE.txt>` (환경 변수 `EPSON_ERRMSG` 도 됨)

안전 한도: 항상 저전력(Power Low), Speed 30 % 이하, SpeedS 100 mm/s 이하, 동작 범위 밖 목표는 보내지 않음. 동작 범위(Range)는 읽기만 하고 넓히지 않습니다.

## 3. 스타 CAD 크래프트에 넣은 것 (0.3.0)

스타 CAD 의 로봇 작업대에는 이미 [실제 로봇 연결] 창과 PC 도우미 방식이 있습니다 (두산용 `sw_robot_link.exe`, 주소 `http://127.0.0.1:8770`, 한 줄 글 명령). 엡손도 같은 길로 넣었습니다. CAD 는 브라우저에서 돌아 로봇에 직접 TCP 를 열 수 없으므로, PC 에서 `epson_link helper` 가 그 주소를 맡고 CAD 가 보내는 줄 명령을 엡손 Remote Ethernet 명령으로 바꿔 보냅니다.

```
epson_cad_helper.bat                    도우미 켜기 (helper --live, 시작할 때 yes 를 물음)
epson_link helper                       보기 전용 (연결·상태·자세 읽기만)
```

| CAD 가 보내는 줄 | 도우미가 하는 일 |
|---|---|
| (연결) `/robot/connect` 본문 `ip port` | 제어기 로그인, 상태 확인. 답 `OK EPSON …` 또는 `ERR 까닭` (포장 자세, 감시 전용 같은 안내 포함) |
| `PING` | 상태를 읽고 `OK PONG` |
| `STATUS` | 상태 11개, 오류 번호와 뜻, 못 움직이는 까닭 |
| `GETJ` | `J q1,q2,q3,q4` (CAD 값: 도, 도, mm 아래로 +, 도) |
| `GETX` | `X x,y,z,u` (CAD 좌표, z 는 플랜지 높이 180.5 를 더한 값) |
| `MJ q1,q2,q3,q4,속도,가속` | 관절 이동. 속도(°/s)를 Speed % 로 바꿔 `Pulse …` |
| `LJ q1,q2,q3,q4,속도,가속` | 그 관절 자세까지 직선. `SpeedS` + `Move JA(…)` |
| `RECOVER` | 포장 자세처럼 범위 밖인 관절을 범위 안으로 (속도 1 %) |
| `MOTOR ON` · `MOTOR OFF` · `RESET` | 모터 켜기(충전 기다림)·끄기, 오류 지우기 |
| `STOP` (`/robot/stop`) | 멈춤 명령($Abort). 이동 중에도 바로 나감 |

좌표 맞춤 (12-20 실물 값과 CAD 모델을 견줘 확인): 스타 CAD 의 T6 모델은 정면이 +X 이고 J1 0° 가 정면, 범위 ±132° 입니다. 실제 제어기는 정면이 +Y 이고 J1 90° 가 정면, 범위 -42° ~ 222° 입니다. 같은 로봇을 90° 돌려 본 것이라 도우미가 `제어기 J1 = CAD J1 + 90°`, `제어기 Z = -CAD J3` 로 바꿉니다. CAD 의 q = (0, 0, 0, 0) 은 12-20 에 맞춘 정면 자세 `Pulse 327680, 0, 0, 0` 과 같습니다.

안전: 움직이는 줄은 `helper --live` 일 때만 받습니다. 항상 저전력, Speed 는 `--speed`(기본 10 %, 최대 30 %) 이하, 직선은 `--speeds`(최대 100 mm/s) 이하, 범위 밖 목표는 보내지 않습니다. 요청은 스타 CAD 페이지(https://starworks-korea.github.io)와 이 PC 의 페이지(127.0.0.1, localhost)에서만 받고 다른 사이트는 403 으로 거절합니다 (`--allow-origin` 으로 더할 수 있음).

CAD 쪽 바꾼 곳은 `CHANGES.md` 에 있습니다 (robot.js 14곳, 로봇 파일 1개). 소스는 `source/` 에 있습니다.

`ui` 화면이 쓰는 주소(`/api/info`, `/api/connect`, `/api/status`, `/api/do`, `/api/stop`, `/api/disconnect`, 포트 8765)는 그대로 있습니다.
## 4. 시험한 것과 못 한 것

- 가짜 제어기(sim, 실제 로봇 아님)로 시험: 포장 자세 읽기 → recover → home, 충전 대기(4229 → 2599 → 리셋 → 켜짐), 비상정지·감시 전용 상태의 거절과 설명, 범위 오류 4001, 범위 밖 점 거절, 시간 지정(10초 요청 → 10.1초), 화면 버튼과 멈춤. 가짜 제어기의 응답 꼴 일부(Print 의 답, 실패한 Execute 의 답)는 짐작입니다.
- 스타 CAD 연동 시험 (가짜 제어기, 실제 로봇 아님): 고친 CAD 화면을 이 PC 주소(127.0.0.1)로 띄워 [실제 로봇 연결] 창에서 연결 → 범위 안으로 → 조그 실시간 → 재생(MJ 는 Pulse, MoveL 은 Move JA 로 나감) → 재생 중 로봇 정지(멈춘 뒤 다음 점으로 다시 출발하지 않음)까지 통과. 게시된 CAD 페이지(https)에서 도우미를 부르는 길은 크롬의 로컬 네트워크 허용이 필요하며, 시험에 쓴 내장 브라우저가 그 허용을 막아 아직 확인하지 못했습니다.
- 실제 제어기로 확인: 도우미의 연결 요청이 제어기에 닿고 "Control Device 가 Remote Ethernet 이 아니어서 읽기만 됨"을 답하는 것, 로그인, 상태 읽기, 정비 알람 읽기($GetAlm), 감시 전용일 때 `$Execute` 가 응답 20 으로 거절되는 것.
- 실제 로봇으로 확인 (12-20 밤): 위치 읽기(where), 리셋, 모터 켜기·끄기, `run` 의 Go·Move·Arc3 (1-1장). `circle` 은 실제 제어기에서 계획 보기(읽기)까지만 했고 보내기는 가짜 제어기로만 했습니다(보내는 명령은 `run` 과 같음).
- 실제 로봇에서 아직 못 한 것: `helper`(스타 CAD 화면 연동)의 이동, `recover`·`home`·`joint`, Ctrl+C 멈춤, 라즈베리파이 실물 실행.
- 12-20 의 실제 이동(범위 안으로, 정면 자세)은 RC+ 명령 창에서 한 것이고, 이 프로그램은 그때 쓴 명령(Pulse, Speed, Motor, Reset)과 같은 것을 보냅니다.

## 5. 빌드

```
cargo build --release
$env:CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER='rust-lld'
$env:CARGO_TARGET_ARMV7_UNKNOWN_LINUX_MUSLEABIHF_LINKER='rust-lld'
cargo build --release --target aarch64-unknown-linux-musl
cargo build --release --target armv7-unknown-linux-musleabihf
```

이 PC 의 Rust(windows-gnu)에는 dlltool 이 없어 windows-sys 0.61 을 쓰는 라이브러리(예: ctrlc)는 빌드되지 않습니다. 그래서 Ctrl+C 처리는 운영체제 함수를 직접 부릅니다.
