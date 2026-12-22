#!/bin/sh
# 오렌지파이(64비트 리눅스)에 snapcam 설치. 이 폴더에서: sudo sh install.sh
# 다시 돌려도 이미 있는 설정(/etc/snapcam.toml)과 사진은 그대로 둔다.
set -e
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "sudo sh install.sh 로 실행하십시오"; exit 1; }
[ "$(uname -m)" = aarch64 ] || { echo "64비트 ARM 리눅스가 아닙니다: $(uname -m)"; exit 1; }
id snapcam >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin snapcam
install -m 755 snapcam_arm64 /usr/local/bin/snapcam
[ -e /etc/snapcam.toml ] || snapcam init /etc/snapcam.toml
chown root:snapcam /etc/snapcam.toml
chmod 640 /etc/snapcam.toml
install -m 644 snapcam.service /etc/systemd/system/snapcam.service
systemctl daemon-reload
systemctl enable snapcam
systemctl restart snapcam
sleep 1
systemctl --no-pager --lines=5 status snapcam || true
echo "카메라 확인: snapcam list"
