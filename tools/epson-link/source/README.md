# epson_link 0.4.2 — 소스 (Rust)

스타 CAD 크래프트 로봇 작업대의 [실제 로봇 연결] 창과 EPSON T6-B602S 제어기(Remote Ethernet, TCP 5000)를 이어 주는 PC 도우미의 소스입니다.
쓰는 법과 내려받기는 [../index.html](../index.html) (게시 주소 `tools/epson-link/`), CAD 쪽 코드는 `tools/cadpro/ext/robot/robot.js` 와 `tools/cadpro/ext/robot/models/epson_t6b602s.Robot_SW` 입니다 (V233.80).

**시험 단계입니다.** CAD 창을 거치는 연결·조그·재생·정지는 가짜 제어기(`epson_link sim`, 실제 로봇 아님)로 시험했습니다. 실제 T6-B602S 제어기로는 CAD 창 → 보기 전용 도우미로 연결, 상태·자세 읽기까지 확인했습니다(2026-12-20, 로봇은 움직이지 않음). CAD 창에서 도우미로 실제 로봇을 움직이는 시험은 아직 하지 못했습니다.

## 구성

```
Cargo.toml · Cargo.lock    의존 라이브러리는 socket2 하나
src/main.rs                명령줄, 제어기 통신, 가짜 제어기(sim), 연결 화면(ui), CAD 도우미(helper), RC+ 중계(relay)
src/ui.html                연결·제어 화면 (ui 명령이 127.0.0.1:8765 에서 보여 줌)
test/x_epson_link.js       CAD 화면 → 도우미 → 가짜 제어기 통합 시험 (Playwright)
```

## 빌드

```
cargo build --release
cargo build --release --target aarch64-unknown-linux-musl        # 라즈베리파이 64비트
cargo build --release --target armv7-unknown-linux-musleabihf    # 라즈베리파이 32비트
```

Windows 에서 라즈베리파이 판을 만들 때는 링커를 `rust-lld` 로 줍니다 (`CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER`, `CARGO_TARGET_ARMV7_UNKNOWN_LINUX_MUSLEABIHF_LINKER`).
Ctrl+C 처리는 라이브러리 없이 운영체제 함수를 직접 부릅니다 (windows-gnu 에서 dlltool 없이도 빌드되게).

`../` 에 있는 실행 파일 세 개는 Windows PC 에서 0.4.1 소스로 만든 것입니다 (0.4.2 는 실물 시험 뒤에 바꿉니다).

## 0.3.0 뒤에 바뀐 것

- 0.4.0: 위치 읽기 답(따옴표 안 줄바꿈)을 끝까지 이어 읽음, 스타 CAD 의 원호(Arc·Arc3)를 Arc3 로 보냄(원호 위 36곳의 동작 범위를 먼저 검사), `circle` 명령, 동작마다 걸린 시간 기록과 `--motor-off`, 통신이 끊겼던 기록(1502~1504)은 움직이기 전에 리셋
- 0.4.1: 도우미가 연결돼 있는 동안 20초마다 `$GetStatus` 를 보냄(제어기는 60초 동안 명령이 없으면 로그인을 끊고 오류 1504 를 남김), 1502~1504 만 남은 상태에서는 도우미 연결을 막지 않음, 감시 명령(`$GetContVer`·`$GetRobotInfo`·`$GetMotor`·`$GetErrMsg` 등)으로 상태 설명 보강, UTF-8 이 아닌 응답도 읽음, 연결 화면(`ui`)은 끊기면 60초 뒤 다시 연결
- 가짜 제어기는 `--sim-idle 초` 로 같은 끊김을 흉내 냅니다(기본 60)
- 0.4.2: 입출력 명령 `io get N`(입력 읽기), `io set N on|off --live`(출력, 핸드 I/O 12~15 번만). 전동 드라이버만 돌려 보는 `driver test [--out 12 --stop 18 --max 5] [--live]`: 출력을 켜고 멈춤 신호(입력)를 기다린 뒤 출력을 끔. 시간 초과·통신 오류·Ctrl+C 에도 출력을 끄고 끝냄. 로봇 팔은 움직이지 않음. 가짜 제어기는 출력 12 를 켜면 1.5초 뒤 입력 18 이 켜지는 드라이버를 흉내 냄. 가짜 제어기로 시험했고, 실제 제어기로는 입력 읽기(`io get`, `driver test` 의 읽기 단계)까지 확인(2026-12-21, 출력은 켜지 않음)

## 시험

가짜 제어기로 CAD 화면까지 한 번에 보는 시험입니다 (실제 로봇 아님).

```
epson_link sim --scenario packing --port 5905 --sim-fast 2
epson_link helper --live --yes --ip 127.0.0.1 --no-open > helper.log
python3 -m http.server 8899 --bind 127.0.0.1          # 이 저장소 맨 위에서
node test/x_epson_link.js <three.min.js r128> helper.log
```

`--yes`(사람 확인 건너뛰기)는 `--ip 127.0.0.1` 일 때만 됩니다. 단위 시험은 `cargo test` (11개). 2026-12-20 Linux 에서 0.4.1 로 단위 시험 11개와 아래 9항목 통과: 연결, 포장 자세에서 이동 거절, [범위 안으로] 뒤 화면 자세 맞춤, `robot program` 의 제어기 좌표, `Pulse 327680, 0, 0, 0`, 재생 중 정지(`$Abort`), 정지 뒤 남은 점을 다시 보내지 않음, 화면 오류 0건.

## 안전 한도 (코드에 들어 있음)

- 움직이는 명령은 `--live` 일 때만 보냄. 실제 제어기는 보내기 전에 yes 를 물음
- 항상 저전력(Power Low), Speed 기본 10 %(최대 30 %), 직선 100 mm/s 이하, 동작 범위 밖 목표는 보내지 않음
- 도우미는 스타 CAD 페이지(`https://starworks-korea.github.io`)와 이 PC 의 페이지(127.0.0.1, localhost)의 요청만 받음 (`--allow-origin` 으로 더함)
- 멈춤은 멈춤 명령($Abort)이며 비상정지 버튼을 대신하지 못함
