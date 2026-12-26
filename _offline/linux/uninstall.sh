#!/bin/sh
# 스타웍스 프로그램 지우기 (리눅스)
#   sh uninstall.sh <key>        그 프로그램만 (전체 묶음은 all). 마지막 하나면 공용 파일도 지움
#   sh uninstall.sh --everything 깔린 것 모두
D="${XDG_DATA_HOME:-$HOME/.local/share}/StarWorksOffline"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
DESK=$(xdg-user-dir DESKTOP 2>/dev/null || true); [ -n "$DESK" ] || DESK="$HOME/Desktop"
drop() {   # 그 프로그램의 메뉴·바탕화면 아이콘·표시 파일
  f="$APPS/starworks-$1.desktop"
  if [ -f "$f" ]; then
    name=$(sed -n 's/^Name=//p' "$f" | head -n 1)
    [ -n "$name" ] && rm -f "$DESK/$name.desktop"
    rm -f "$f"
  fi
  rm -f "$D/www/__installed/$1" "$D/icons/$1.png"
  # 이 프로그램의 화면 파일 중 남은 프로그램이 쓰지 않는 것만 지움 (전체 묶음이 깔려 있으면 둠)
  if [ -f "$D/parts/$1.txt" ] && [ ! -f "$D/www/__installed/all" ]; then
    while IFS= read -r rel; do
      [ -n "$rel" ] || continue
      used=0
      for k in "$D/www/__installed"/*; do
        [ -f "$k" ] && grep -qxF "$rel" "$D/parts/$(basename "$k").txt" 2>/dev/null && used=1
      done
      [ $used = 0 ] && rm -rf "$D/www/$rel"
    done < "$D/parts/$1.txt"
  fi
  rm -f "$D/parts/$1.txt"
}
[ -n "$1" ] || { echo "지울 프로그램을 적어 주세요: sh uninstall.sh <key> 또는 --everything"; exit 2; }
if [ "$1" = --everything ]; then
  for f in "$APPS"/starworks-*.desktop; do [ -f "$f" ] && drop "$(sed -n 's/^X-StarWorks-Key=//p' "$f")"; done
  rm -rf "$D/www/__installed"
else
  drop "$1"
  [ "$1" = all ] && { rm -rf "$D/bin"; rm -f "$HOME/.local/bin/starcam"; }
fi
if [ -z "$(ls -A "$D/www/__installed" 2>/dev/null)" ]; then
  [ -x "$D/starworks" ] && "$D/starworks" quit 2>/dev/null
  pkill -f "$D/(update/units/[^ ]*/)?starworks (serve|update)" 2>/dev/null
  rm -rf "$D"; rm -f "$HOME/.local/bin/starcam"
  echo "모두 지웠습니다."
else
  echo "지웠습니다. 남은 프로그램: $(ls "$D/www/__installed" | tr '\n' ' ')"
fi
update-desktop-database "$APPS" 2>/dev/null || true
exit 0
