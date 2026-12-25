#!/bin/sh
echo "스타웍스 프로그램을 지웁니다. 맥 로그인 암호를 물으면 넣어 주세요."
"/Applications/스타웍스 프로그램.app/Contents/MacOS/starworks" quit
sudo sh -c '
rm -rf "/Applications/스타웍스 프로그램.app" "/Library/Application Support/StarWorksOffline" /usr/local/bin/starcam
for p in $(pkgutil --pkgs="kr\.starworks\.offline\..*"); do pkgutil --forget "$p" >/dev/null; done
' && echo "지웠습니다."
