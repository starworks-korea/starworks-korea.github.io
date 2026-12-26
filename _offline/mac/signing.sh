#!/bin/bash
# 애플 서명·공증 (깃허브 맥 러너에서). 비밀값 APPLE_SIGNING 은 apple-signing-setup.sh 가 만듭니다.
#   APPLE_SIGNING=… signing.sh import          열쇠 상자에 인증서를 넣고 SIGN_APP·SIGN_PKG 를 다음 단계로 넘김
#   APPLE_SIGNING=… signing.sh notarize <파일.pkg>…   한꺼번에 공증받고 확인표를 붙임
set -euo pipefail
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT; chmod 700 "$W"
field() { printf '%s' "$APPLE_SIGNING" | base64 -D | /usr/bin/python3 -c 'import json,sys,base64; v=json.load(sys.stdin)[sys.argv[1]]; sys.stdout.buffer.write(base64.b64decode(v) if sys.argv[2:]==["bin"] else v.encode())' "$@"; }

case "$1" in
import)
  K="$RUNNER_TEMP/starworks.keychain-db"; KP=$(openssl rand -hex 16); PP=$(field password); echo "::add-mask::$PP"
  security create-keychain -p "$KP" "$K"; security set-keychain-settings -lut 21600 "$K"; security unlock-keychain -p "$KP" "$K"
  for n in application installer; do
    field $n bin > "$W/$n.p12"
    security import "$W/$n.p12" -P "$PP" -f pkcs12 -k "$K" -T /usr/bin/codesign -T /usr/bin/productbuild -T /usr/bin/productsign >/dev/null
  done
  # 애플 중간 인증서 (러너에 없을 때를 위해)
  curl -fsSL -o "$W/g2.cer" https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer && security import "$W/g2.cer" -k "$K" >/dev/null || true
  security set-key-partition-list -S apple-tool:,apple: -s -k "$KP" "$K" >/dev/null
  security list-keychains -d user -s "$K" login.keychain-db
  id() { security find-identity -p basic "$K" | awk -v n="$1" 'index($0, n) { print $2; exit }'; }
  A=$(id "Developer ID Application")
  I=$(security find-identity -p basic "$K" | sed -n 's/.*"\(Developer ID Installer.*\)".*/\1/p' | head -n 1)   # productbuild 는 이름으로 찾음
  [ -n "$A" ] && [ -n "$I" ] || { echo "::error::인증서 두 장(Developer ID Application, Developer ID Installer)을 찾지 못했습니다"; security find-identity -p basic "$K"; exit 1; }
  { echo "SIGN_APP=$A"; echo "SIGN_PKG=$I"; } >> "$GITHUB_ENV"
  ;;
notarize)
  shift
  field key bin > "$W/key.p8"
  AUTH=(--key "$W/key.p8" --key-id "$(field key_id)" --issuer "$(field issuer)")
  pids=()
  for f in "$@"; do
    ( n="$W/$(basename "$f")"
      for try in 1 2 3; do xcrun notarytool submit "$f" "${AUTH[@]}" --wait --timeout 40m --output-format json > "$n.json" 2> "$n.err" && break; sleep 20; done
      if ! grep -q '"status" *: *"Accepted"' "$n.json"; then
        echo "::error::공증 실패: $f"; cat "$n.json" "$n.err"
        i=$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("id",""))' "$n.json" 2>/dev/null || true)
        [ -z "$i" ] || xcrun notarytool log "$i" "${AUTH[@]}" || true
        exit 1
      fi
      xcrun stapler staple -q "$f" && xcrun stapler validate -q "$f" && spctl --assess --type install "$f" && echo "공증: $f" ) &
    pids+=($!)
  done
  bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done; exit $bad
  ;;
*) echo "signing.sh import | notarize <pkg>…" >&2; exit 2 ;;
esac
