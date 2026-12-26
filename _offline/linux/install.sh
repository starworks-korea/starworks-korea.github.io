#!/bin/sh
# head.sh 가 푼 폴더에서 실행됩니다: install.sh <푼 폴더> [--no-open | --uninstall]
set -e
S=$1; shift
. "$S/meta.env"
D="${XDG_DATA_HOME:-$HOME/.local/share}/StarWorksOffline"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
OPEN=1
for a in "$@"; do
  case "$a" in
    --no-open) OPEN=0 ;;
    --uninstall) [ -x "$D/uninstall.sh" ] || { echo "깔려 있지 않습니다."; exit 0; }; exec sh "$D/uninstall.sh" "$KEY" ;;
    *) echo "모르는 선택: $a"; exit 2 ;;
  esac
done
[ "$(uname -m)" = x86_64 ] || { echo "64비트 인텔·AMD(x86_64) 리눅스에서만 설치할 수 있습니다."; exit 1; }
echo "$TITLE $VERSION 을(를) 설치합니다: $D"

# 켜져 있는 화면 서버를 끔 (옛 판이면 새 실행기로 바꿔야 함)
if [ -x "$D/starworks" ]; then "$D/starworks" quit 2>/dev/null || true; fi
pkill -f "$D/(update/units/[^ ]*/)?starworks (serve|update)" 2>/dev/null || true

mkdir -p "$D/www/__installed" "$D/icons" "$APPS"
# 이 프로그램의 옛 화면 파일만 지움 (다른 프로그램 파일은 둠)
while IFS= read -r rel; do [ -n "$rel" ] && rm -rf "$D/www/$rel"; done < "$S/parts.txt"
cp -R "$S/www/." "$D/www/"
install -m 755 "$S/starworks" "$D/starworks"
install -m 755 "$S/uninstall.sh" "$D/uninstall.sh"
printf '%s' "$VERSION" > "$D/www/__installed/$KEY"
mkdir -p "$D/parts"; cp "$S/parts.txt" "$D/parts/$KEY.txt"   # 지울 때 이 프로그램만 쓰는 파일을 알려고
cp "$S/icon.png" "$D/icons/$KEY.png"

if [ "$KEY" = all ]; then   # 터미널용 CAM (starcam)
  rm -rf "$D/bin"; cp -R "$S/bin" "$D/bin"
  mkdir -p "$HOME/.local/bin"; install -m 755 "$S/starcam" "$HOME/.local/bin/starcam"
fi

# 프로그램 메뉴와 바탕화면 아이콘 (.desktop)
esc() { printf '%s' "$1" | sed -e 's/\\/\\\\\\\\/g' -e 's/"/\\\\"/g' -e 's/`/\\\\`/g' -e 's/\$/\\\\$/g' -e 's/%/%%/g'; }
F="$APPS/starworks-$KEY.desktop"
cat > "$F" <<D
[Desktop Entry]
Type=Application
Version=1.0
Name=$TITLE
Comment=STAR Works $VERSION (offline)
Exec="$(esc "$D/starworks")" open "$(esc "$URL")"
Icon=$D/icons/$KEY.png
Terminal=false
Categories=Graphics;Engineering;Office;
StartupNotify=false
X-StarWorks-Key=$KEY
D
chmod 755 "$F"
DESK=$(xdg-user-dir DESKTOP 2>/dev/null || true); [ -n "$DESK" ] || DESK="$HOME/Desktop"
if [ -d "$DESK" ]; then
  cp "$F" "$DESK/$TITLE.desktop"; chmod 755 "$DESK/$TITLE.desktop"
  gio set "$DESK/$TITLE.desktop" metadata::trusted true 2>/dev/null || true   # 그놈: 눌러서 바로 열리게
fi
update-desktop-database "$APPS" 2>/dev/null || true

echo "설치했습니다. 프로그램 메뉴나 바탕화면의 「$TITLE」을 누르면 크롬으로 열립니다."
echo "지우기: sh \"$D/uninstall.sh\" $KEY   (모두 지우기: sh \"$D/uninstall.sh\" --everything)"
[ "$KEY" = all ] && echo "터미널용 CAM: starcam (~/.local/bin 이 PATH 에 있어야 함)"
if [ $OPEN = 1 ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
  "$D/starworks" open "$URL" || true
fi
