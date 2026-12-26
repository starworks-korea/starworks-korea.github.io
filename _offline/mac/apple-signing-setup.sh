#!/bin/bash
# 애플 개발자 프로그램에 가입한 뒤, 맥에서 한 번만 실행합니다. 깃허브 비밀값 APPLE_SIGNING 에 넣을 글을 만들어 클립보드에 담습니다.
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/starworks-korea/starworks-korea.github.io/main/_offline/mac/apple-signing-setup.sh)"
# 열쇠는 이 맥의 ~/StarWorks-Apple 에만 있습니다. 화면에 찍거나 어디로 보내지 않습니다.
set -euo pipefail
D="$HOME/StarWorks-Apple"; DL="${DOWNLOADS:-$HOME/Downloads}"
SECRETS=https://github.com/starworks-korea/starworks-korea.github.io/settings/secrets/actions/new
umask 077; mkdir -p "$D"; cd "$D"
newest() { ls -t "$DL"/$1 2>/dev/null | head -n 1 || true; }

if [ ! -f private.key ]; then
  openssl req -new -newkey rsa:2048 -nodes -keyout private.key -out StarWorks.certSigningRequest -subj "/CN=STAR Works/C=KR" 2>/dev/null
fi
# 받은 인증서 (.cer 이름은 애플이 정함)
app=$(newest 'developerID_application*.cer') ins=$(newest 'developerID_installer*.cer') key=$(newest 'AuthKey_*.p8')
if [ -z "$app" ] || [ -z "$ins" ] || [ -z "$key" ]; then
  cat <<T

[1단계] 아래 세 가지를 받아 「다운로드」 폴더에 둔 뒤, 이 줄을 다시 실행하세요.

  1. $([ -n "$app" ] && echo "받음 " || echo "아직 ") 인증서 「Developer ID Application」
  2. $([ -n "$ins" ] && echo "받음 " || echo "아직 ") 인증서 「Developer ID Installer」
     https://developer.apple.com/account/resources/certificates/add 에서 종류를 고르고,
     파일을 올리라고 하면 $D/StarWorks.certSigningRequest 를 올립니다(두 번 모두 같은 파일).
  3. $([ -n "$key" ] && echo "받음 " || echo "아직 ") 공증용 키 AuthKey_….p8
     https://appstoreconnect.apple.com/access/integrations/api 의 「팀 키」에서 만들고 권한은 「개발자」. 한 번만 받을 수 있습니다.
     같은 화면의 Issuer ID 를 다음 단계에서 묻습니다.

T
  if command -v open >/dev/null; then open "$D"; open https://developer.apple.com/account/resources/certificates/add; fi
  exit 0
fi

pass=$(openssl rand -hex 16)
want=$(openssl rsa -in private.key -pubout 2>/dev/null)
pack() {   # <.cer> <이름> <인증서에 있어야 할 글>
  openssl x509 -inform DER -in "$1" -out "$2.pem"
  openssl x509 -in "$2.pem" -noout -subject | grep -q "$3" || { echo "$(basename "$1") 은 「$3」 인증서가 아닙니다." >&2; exit 1; }
  [ "$(openssl x509 -in "$2.pem" -noout -pubkey)" = "$want" ] || { echo "$(basename "$1") 은 $D/StarWorks.certSigningRequest 로 만든 인증서가 아닙니다." >&2; exit 1; }
  openssl pkcs12 -export -inkey private.key -in "$2.pem" -name "$3" -out "$2.p12" -passout "pass:$pass"
}
pack "$app" application "Developer ID Application"
pack "$ins" installer "Developer ID Installer"
kid=$(basename "$key" .p8); kid=${kid#AuthKey_}; kid=${kid%% *}
printf 'Issuer ID 를 붙여 넣고 Enter: '; read -r iss
[[ "$iss" =~ ^[0-9a-fA-F-]{36}$ ]] || { echo "Issuer ID 모양이 아닙니다 (예: 69a6de7e-….)" >&2; exit 1; }
b() { base64 < "$1" | tr -d '\n'; }
printf '{"application":"%s","installer":"%s","password":"%s","key":"%s","key_id":"%s","issuer":"%s"}' \
  "$(b application.p12)" "$(b installer.p12)" "$pass" "$(b "$key")" "$kid" "$iss" | base64 | tr -d '\n' > secret.txt
if command -v pbcopy >/dev/null; then pbcopy < secret.txt; fi
cat <<T

[2단계] 클립보드에 담았습니다. 열리는 깃허브 화면에서
  Name 에   APPLE_SIGNING
  Secret 에 붙여 넣기(⌘V)
한 뒤 「Add secret」을 누르면 끝입니다. 다른 곳(대화창 등)에는 붙여 넣지 마세요.
$D 폴더는 5년 뒤 갱신 때까지 이 맥에 보관하세요.

T
rm -f application.p12 installer.p12 secret.txt
if command -v open >/dev/null; then open "$SECRETS"; fi
