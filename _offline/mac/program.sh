#!/bin/bash
# 프로그램 하나만 까는 맥 설치 파일(.pkg) 만들기 — 맥에서 실행
#   mac/program.sh <bundle.mjs·programs.mjs 결과> <starworks 실행 파일(겸용)> <key> <판 번호> <나갈 파일.pkg>
# 모든 프로그램이 /Library/Application Support/StarWorksOffline/www 를 나눠 쓰고, 프로그램마다 응용 프로그램 폴더에 앱 하나를 둡니다.
# 앱 안 Contents/Resources/start.txt 에 처음 열 화면 주소가 있습니다(실행기가 읽음).
set -euo pipefail
STAGE=$(cd "$1" && pwd) EXE=$2 KEY=$3 VERSION=$4 OUT=$5
HERE=$(cd "$(dirname "$0")" && pwd)
LINE=$(awk -F'\t' -v k="$KEY" '$1==k' "$STAGE/prog/list.tsv")
[ -n "$LINE" ] || { echo "programs.json 에 없는 key: $KEY" >&2; exit 1; }
TITLE=$(printf '%s' "$LINE" | cut -f3) URL=$(printf '%s' "$LINE" | cut -f4)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
# 애플 인증서가 있으면(signing.sh import 가 SIGN_APP·SIGN_PKG 를 넘김) 정식 서명, 없으면 임시 서명
sign() { if [ -n "${SIGN_APP:-}" ]; then codesign --force --options runtime --timestamp --sign "$SIGN_APP" "$1"; else codesign --force --sign - "$1"; fi; }
SHARE="Library/Application Support/StarWorksOffline"
ID=kr.starworks.offline
mkdir -p "$W/pkgs" "$W/scripts" "$W/base/$SHARE/www" "$W/part/$SHARE/www/__installed"

# 1. 같이 쓰는 첫 화면·실행기 제거 도구 (전체 묶음과 같은 식별자)
cp -R "$STAGE/base/." "$W/base/$SHARE/www/"
install -m 755 "$HERE/uninstall.command" "$W/base/$SHARE/uninstall.command"
pkgbuild --root "$W/base" --identifier $ID.base --version "$VERSION" --install-location / "$W/pkgs/base.pkg"

# 2. 이 프로그램의 화면 파일과 표시 파일
{
  echo '#!/bin/sh'
  echo '# 켜져 있는 화면 서버를 끄고, 이 프로그램의 옛 화면 파일만 지움 (다른 프로그램 파일은 둠)'
  echo 'pkill -f "/starworks (serve|update)" 2>/dev/null; sleep 1'
} > "$W/scripts/preinstall"
while IFS= read -r part; do
  [ -n "$part" ] || continue
  comp=${part%%/*} rel=${part#*/}
  mkdir -p "$W/part/$SHARE/www/$(dirname "$rel")"
  cp -R "$STAGE/$comp/$rel" "$W/part/$SHARE/www/$rel"
  printf 'rm -rf "/%s/www/%s"\n' "$SHARE" "$rel" >> "$W/scripts/preinstall"
done < "$STAGE/prog/$KEY.parts"
echo 'exit 0' >> "$W/scripts/preinstall"; chmod 755 "$W/scripts/preinstall"
printf '%s' "$VERSION" > "$W/part/$SHARE/www/__installed/$KEY"
pkgbuild --root "$W/part" --scripts "$W/scripts" --identifier "$ID.prog.$KEY" --version "$VERSION" --install-location / "$W/pkgs/part.pkg"

# 3. 응용 프로그램 폴더의 앱
APP="$W/app/Applications/$TITLE.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$W/icon.iconset"
cp "$EXE" "$APP/Contents/MacOS/starworks"; chmod 755 "$APP/Contents/MacOS/starworks"
printf '%s\n' "$URL" > "$APP/Contents/Resources/start.txt"
for s in 16 32 128 256; do
  sips -z $s $s "$STAGE/prog/$KEY.png" --out "$W/icon.iconset/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2)); [ $d -le 256 ] && sips -z $d $d "$STAGE/prog/$KEY.png" --out "$W/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$W/icon.iconset" -o "$APP/Contents/Resources/app.icns"
esc() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }
sed "s/@VERSION@/$VERSION/g" "$HERE/Info.plist" > "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier $ID.app.$KEY" -c "Set :CFBundleName \"$TITLE\"" "$APP/Contents/Info.plist"
plutil -lint "$APP/Contents/Info.plist" >/dev/null
sign "$APP"
pkgbuild --analyze --root "$W/app" "$W/app.plist" >/dev/null
/usr/libexec/PlistBuddy -c "Set :0:BundleIsRelocatable false" "$W/app.plist"
pkgbuild --root "$W/app" --component-plist "$W/app.plist" --identifier "$ID.app.$KEY" --version "$VERSION" --install-location / "$W/pkgs/app.pkg"

# 4. 하나로 묶기 (고를 것 없음)
T=$(esc "$TITLE")
cat > "$W/distribution.xml" <<X
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
<title>$T</title><options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/>
<domains enable_localSystem="true" enable_anywhere="false" enable_currentUserHome="false"/>
<volume-check><allowed-os-versions><os-version min="11.0"/></allowed-os-versions></volume-check>
<choices-outline><line choice="main"/></choices-outline>
<choice id="main" title="$T"><pkg-ref id="$ID.base"/><pkg-ref id="$ID.prog.$KEY"/><pkg-ref id="$ID.app.$KEY"/></choice>
<pkg-ref id="$ID.base" version="$VERSION">base.pkg</pkg-ref>
<pkg-ref id="$ID.prog.$KEY" version="$VERSION">part.pkg</pkg-ref>
<pkg-ref id="$ID.app.$KEY" version="$VERSION">app.pkg</pkg-ref>
</installer-gui-script>
X
productbuild --distribution "$W/distribution.xml" --package-path "$W/pkgs" ${SIGN_PKG:+--sign "$SIGN_PKG" --timestamp} "$OUT"
ls -l "$OUT"
