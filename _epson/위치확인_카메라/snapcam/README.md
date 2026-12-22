# snapcam

로봇 위치를 사진 한 장씩으로 확인하는 카메라 서버입니다. USB 카메라(UVC, MJPEG)를 부를 때마다 열어 새로 한 장 찍고 닫습니다.

```
cargo build --release      # 64비트 리눅스 전용
cargo test --release
snapcam sim ./사진폴더      # 카메라 없이 모의 사진으로 켜기 → http://127.0.0.1:8790
snapcam list | init | shot | serve
```

오렌지파이(arm64)용 빌드:

```
rustup target add aarch64-unknown-linux-musl
RUSTFLAGS="-C linker=rust-lld -C link-self-contained=yes" cargo build --release --target aarch64-unknown-linux-musl
```

나온 `snapcam` 파일을 `deploy/snapcam_arm64` 로 두고 `deploy/install.sh` 를 씁니다.

| 파일 | 내용 |
|---|---|
| `src/v4l2.rs` | 커널 V4L2 로 한 장 찍기 |
| `src/pic.rs` | JPEG 검사, 눈금·십자·설명 줄 |
| `src/calib.rs` | 사진 점과 로봇 좌표(mm) 맞추기 |
| `src/sim.rs` | T6-B602S 모의 사진 |
| `src/main.rs`, `src/ui.html` | 서버와 화면 |

글꼴: 나눔고딕(OFL, `fonts/OFL.txt`).
