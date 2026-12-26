#!/bin/bash
# 리눅스 설치 파일(.run) 만들기 — 리눅스에서 실행. 받은 사람은 `sh 파일.run` 한 줄로 설치합니다(관리자 암호 필요 없음).
#   linux/make.sh all     <bundle.mjs 결과> <starworks 실행 파일> <node 실행 파일> <node LICENSE> <판 번호> <나갈 파일.run>
#   linux/make.sh program <bundle.mjs·programs.mjs 결과> <starworks 실행 파일> <key> <판 번호> <나갈 파일.run>
# 윈도우와 같은 짜임: 모든 프로그램이 ~/.local/share/StarWorksOffline 한 폴더의 실행기·화면 서버(47620)를 나눠 쓰고,
# www/__installed/<key>(전체 묶음은 all) 표시 파일로 깔린 것을 압니다. 마지막 하나를 지울 때만 공용 파일을 지웁니다.
set -euo pipefail
MODE=$1; shift
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
P="$W/payload"; mkdir -p "$P/www"

if [ "$MODE" = all ]; then
  STAGE=$(cd "$1" && pwd) EXE=$2 NODE=$3 NODE_LIC=$4 VERSION=$5 OUT=$6
  KEY=all TITLE="스타웍스 프로그램" URL=/
  cp -R "$STAGE/base/." "$P/www/"
  IDS=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).components.map(c=>c.id).join(" "))' "$STAGE/base/apps.json")
  for id in $IDS; do cp -R "$STAGE/$id/." "$P/www/"; done
  mkdir -p "$P/bin"
  install -m 755 "$NODE" "$P/bin/node"; cp "$NODE_LIC" "$P/bin/node-LICENSE.txt"; cp "$HERE/../starcam-latest.mjs" "$P/bin/"
  install -m 755 "$HERE/starcam" "$P/starcam"
  cp "$HERE/../../images/icons/icon-512.png" "$P/icon.png"
  : > "$P/parts.txt"
else
  STAGE=$(cd "$1" && pwd) EXE=$2 KEY=$3 VERSION=$4 OUT=$5
  LINE=$(awk -F'\t' -v k="$KEY" '$1==k' "$STAGE/prog/list.tsv")
  [ -n "$LINE" ] || { echo "programs.json 에 없는 key: $KEY" >&2; exit 1; }
  TITLE=$(printf '%s' "$LINE" | cut -f3) URL=$(printf '%s' "$LINE" | cut -f4)
  cp -R "$STAGE/base/." "$P/www/"
  : > "$P/parts.txt"
  while IFS= read -r part; do
    [ -n "$part" ] || continue
    comp=${part%%/*} rel=${part#*/}
    # 첫 화면(base)에 이미 같은 폴더가 있을 수 있음(예: 오피스 뷰어 아이콘이 든 tools/office) → 폴더면 안으로 합침
    if [ -d "$STAGE/$comp/$rel" ]; then mkdir -p "$P/www/$rel"; cp -R "$STAGE/$comp/$rel/." "$P/www/$rel/"
    else mkdir -p "$P/www/$(dirname "$rel")"; cp "$STAGE/$comp/$rel" "$P/www/$rel"; fi
    printf '%s\n' "$rel" >> "$P/parts.txt"
  done < "$STAGE/prog/$KEY.parts"
  cp "$STAGE/prog/$KEY.png" "$P/icon.png"
fi

install -m 755 "$EXE" "$P/starworks"
install -m 755 "$HERE/install.sh" "$P/install.sh"
install -m 755 "$HERE/uninstall.sh" "$P/uninstall.sh"
q() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }
{ echo "KEY=$(q "$KEY")"; echo "TITLE=$(q "$TITLE")"; echo "URL=$(q "$URL")"; echo "VERSION=$(q "$VERSION")"; } > "$P/meta.env"

tar -C "$P" -cf - . | xz -T0 -6 -c > "$W/payload.tar.xz"
HEAD=$(sed "s|@TITLE@|$TITLE|; s|@VERSION@|$VERSION|" "$HERE/head.sh")
LINES=$(( $(printf '%s\n' "$HEAD" | wc -l) + 1 ))
{ printf '%s\n' "$HEAD" | sed "s/@LINES@/$LINES/"; cat "$W/payload.tar.xz"; } > "$OUT"
chmod 755 "$OUT"
ls -l "$OUT"
