#!/bin/sh
echo "스타웍스 프로그램(전체 묶음과 프로그램별로 깐 것 모두)을 지웁니다. 맥 로그인 암호를 물으면 넣어 주세요."
echo "프로그램 하나만 지우려면 응용 프로그램 폴더에서 그 앱을 휴지통으로 옮기면 됩니다."
pkill -f "/starworks (serve|update)" 2>/dev/null
rm -rf "$HOME/Library/Application Support/StarWorksOffline"   # 자동 업데이트로 받은 것
sudo sh -c '
for a in /Applications/*.app; do
  case "$(/usr/bin/defaults read "$a/Contents/Info" CFBundleIdentifier 2>/dev/null)" in
    kr.starworks.offline|kr.starworks.offline.app.*) rm -rf "$a" ;;
  esac
done
rm -rf "/Library/Application Support/StarWorksOffline" /usr/local/bin/starcam
for p in $(pkgutil --pkgs="kr\.starworks\.offline\..*"); do pkgutil --forget "$p" >/dev/null; done
' && echo "지웠습니다."
