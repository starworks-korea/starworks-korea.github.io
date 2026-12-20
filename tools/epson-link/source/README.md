# epson_link 0.3.0 — 소스 (Rust)

스타 CAD 크래프트 로봇 작업대의 [실제 로봇 연결] 창과 EPSON T6-B602S 제어기(Remote Ethernet, TCP 5000)를 이어 주는 PC 도우미의 소스입니다.
쓰는 법과 내려받기는 [../index.html](../index.html) (게시 주소 `tools/epson-link/`), CAD 쪽 코드는 `tools/cadpro/ext/robot/robot.js` 와 `tools/cadpro/ext/robot/models/epson_t6b602s.Robot_SW` 입니다 (V233.80).

**시험 단계입니다.** 가짜 제어기(`epson_link sim`, 실제 로봇 아님)로만 시험했습니다. 실제 엡손 로봇을 이 프로그램으로 움직이는 시험은 아직 하지 못했습니다.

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

`../` 에 있는 실행 파일 세 개는 Windows PC 에서 이 소스로 만든 것입니다. `src/main.rs` 는 게시하면서 주석 한 줄(랜 주소 예시)만 바꿨고 동작은 같습니다.

## 시험

가짜 제어기로 CAD 화면까지 한 번에 보는 시험입니다 (실제 로봇 아님).

```
epson_link sim --scenario packing --port 5905 --sim-fast 2
epson_link helper --live --yes --ip 127.0.0.1 --no-open > helper.log
python3 -m http.server 8899 --bind 127.0.0.1          # 이 저장소 맨 위에서
node test/x_epson_link.js <three.min.js r128> helper.log
```

`--yes`(사람 확인 건너뛰기)는 `--ip 127.0.0.1` 일 때만 됩니다. 2026-12-20 Linux 에서 9항목 통과: 연결, 포장 자세에서 이동 거절, [범위 안으로] 뒤 화면 자세 맞춤, `robot program` 의 제어기 좌표, `Pulse 327680, 0, 0, 0`, 재생 중 정지(`$Abort`), 정지 뒤 남은 점을 다시 보내지 않음, 화면 오류 0건.

## 안전 한도 (코드에 들어 있음)

- 움직이는 명령은 `--live` 일 때만 보냄. 실제 제어기는 보내기 전에 yes 를 물음
- 항상 저전력(Power Low), Speed 기본 10 %(최대 30 %), 직선 100 mm/s 이하, 동작 범위 밖 목표는 보내지 않음
- 도우미는 스타 CAD 페이지(`https://starworks-korea.github.io`)와 이 PC 의 페이지(127.0.0.1, localhost)의 요청만 받음 (`--allow-origin` 으로 더함)
- 멈춤은 멈춤 명령($Abort)이며 비상정지 버튼을 대신하지 못함
