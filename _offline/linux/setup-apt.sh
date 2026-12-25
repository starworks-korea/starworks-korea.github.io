#!/bin/sh
# 스타웍스 프로그램 apt 저장소 등록 (우분투·데비안·민트 등, 64비트 인텔·AMD)
#   curl -fsSL https://github.com/starworks-korea/starworks-korea.github.io/releases/download/apt/setup.sh | sudo sh
# 그다음: sudo apt install starworks-all   (전부)   또는   sudo apt install starcad-cad   (하나만)
# 새 판: sudo apt update && sudo apt upgrade
set -e
REPO=https://github.com/starworks-korea/starworks-korea.github.io/releases/download/apt
FPR=@FPR@
[ "$(id -u)" = 0 ] || { echo "sudo 로 실행해 주세요: curl -fsSL $REPO/setup.sh | sudo sh"; exit 1; }
command -v curl >/dev/null || { apt-get update -q && apt-get install -y -q curl; }
command -v gpg >/dev/null || { apt-get update -q && apt-get install -y -q gpg; }
T=$(mktemp); trap 'rm -f "$T"' EXIT
curl -fsSL "$REPO/starworks.gpg" -o "$T"
gpg --show-keys --with-colons "$T" | grep -q "^fpr:::::::::$FPR:" || { echo "서명 열쇠 지문이 맞지 않습니다. 설치를 멈춥니다."; exit 1; }
install -D -m 644 "$T" /usr/share/keyrings/starworks.gpg
echo "deb [arch=amd64 signed-by=/usr/share/keyrings/starworks.gpg] $REPO ./" > /etc/apt/sources.list.d/starworks.list
apt-get update -q -o Dir::Etc::sourcelist=/etc/apt/sources.list.d/starworks.list -o Dir::Etc::sourceparts=- -o APT::Get::List-Cleanup=0
echo
echo "스타웍스 apt 저장소를 등록했습니다 (서명 열쇠 $FPR)."
echo "  전부 설치:     sudo apt install starworks-all"
echo "  하나만 설치:   sudo apt install starcad-cad   (목록: apt search starcad)"
echo "  새 판 받기:    sudo apt update && sudo apt upgrade"
echo "  지우기:        sudo apt remove 'starcad-*' 'starworks-*' && sudo apt autoremove"
