#!/bin/bash
# 맥 설치 파일(.pkg) 만들기 — 맥에서 실행
#   mac/build.sh <bundle.mjs 결과> <starworks 실행 파일(겸용)> <node-arm64> <node-x64> <node LICENSE> <판 번호> <나갈 파일.pkg>
set -euo pipefail
STAGE=$(cd "$1" && pwd) EXE=$2 NODE_ARM=$3 NODE_X64=$4 NODE_LIC=$5 VERSION=$6 OUT=$7
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
# 애플 인증서가 있으면(signing.sh import 가 SIGN_APP·SIGN_PKG 를 넘김) 정식 서명, 없으면 임시 서명
sign() { if [ -n "${SIGN_APP:-}" ]; then codesign --force --options runtime --timestamp --sign "$SIGN_APP" "$1"; else codesign --force --sign - "$1"; fi; }
SHARE="Library/Application Support/StarWorksOffline"
ID=kr.starworks.offline
mkdir -p "$W/pkgs" "$W/res" "$W/scripts"

# 1. 응용 프로그램과 첫 화면
APP="$W/base/Applications/스타웍스 프로그램.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$W/base/$SHARE/www" "$W/icon.iconset"
cp "$EXE" "$APP/Contents/MacOS/starworks"; chmod 755 "$APP/Contents/MacOS/starworks"
for s in 16 32 128 256 512; do
  sips -z $s $s "$HERE/../../images/icons/icon-512.png" --out "$W/icon.iconset/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2)); [ $d -le 512 ] && sips -z $d $d "$HERE/../../images/icons/icon-512.png" --out "$W/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$W/icon.iconset" -o "$APP/Contents/Resources/app.icns"
sed "s/@VERSION@/$VERSION/g" "$HERE/Info.plist" > "$APP/Contents/Info.plist"
sign "$APP"          # 애플 실리콘은 서명 없는 실행 파일을 돌리지 않음(임시 서명)
cp -R "$STAGE/base/." "$W/base/$SHARE/www/"
mkdir -p "$W/base/$SHARE/www/__installed"; printf %s "$VERSION" > "$W/base/$SHARE/www/__installed/all"   # 전체 묶음 표시 (첫 화면·프로그램별 설치판이 봄)
install -m 755 "$HERE/uninstall.command" "$W/base/$SHARE/uninstall.command"
install -m 755 "$HERE/preinstall" "$W/scripts/preinstall"
pkgbuild --analyze --root "$W/base" "$W/base.plist" >/dev/null
/usr/libexec/PlistBuddy -c "Set :0:BundleIsRelocatable false" "$W/base.plist"   # 늘 응용 프로그램 폴더에
pkgbuild --root "$W/base" --component-plist "$W/base.plist" --scripts "$W/scripts" --identifier $ID.base --version "$VERSION" --install-location / "$W/pkgs/base.pkg"

# 2. 프로그램마다 하나씩
part() { pkgbuild --root "$W/$1" --identifier "$ID.$1" --version "$VERSION" --install-location / "$W/pkgs/$1.pkg"; }
IDS=$(/usr/bin/python3 -c 'import json,sys;print(" ".join(c["id"] for c in json.load(open(sys.argv[1]))["components"]))' "$STAGE/base/apps.json")
for id in $IDS; do
  mkdir -p "$W/$id/$SHARE/www"; cp -R "$STAGE/$id/." "$W/$id/$SHARE/www/"; part "$id"
done
# 3. 터미널용 CAM
mkdir -p "$W/starcam/$SHARE/bin" "$W/starcam/$SHARE/www/tools/cam" "$W/starcam/usr/local/bin"
install -m 755 "$NODE_ARM" "$W/starcam/$SHARE/bin/node-arm64"
install -m 755 "$NODE_X64" "$W/starcam/$SHARE/bin/node-x86_64"
cp "$NODE_LIC" "$W/starcam/$SHARE/bin/node-LICENSE.txt"; cp "$HERE/../starcam-latest.mjs" "$W/starcam/$SHARE/bin/"
cp -R "$STAGE/cam2d/tools/cam/." "$W/starcam/$SHARE/www/tools/cam/"
install -m 755 "$HERE/starcam" "$W/starcam/usr/local/bin/starcam"
part starcam

cp "$HERE/welcome.html" "$HERE/conclusion.html" "$W/res/"
/usr/bin/python3 "$HERE/distribution.py" "$STAGE/base/apps.json" "$VERSION" > "$W/distribution.xml"
productbuild --distribution "$W/distribution.xml" --package-path "$W/pkgs" --resources "$W/res" ${SIGN_PKG:+--sign "$SIGN_PKG" --timestamp} "$OUT"
ls -l "$OUT"
