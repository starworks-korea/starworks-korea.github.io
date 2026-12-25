#!/bin/bash
# 스타웍스 프로그램 한 줄 설치 (맥·리눅스, 터미널)
#
#   모든 프로그램:   curl -fsSL https://starworks-korea.github.io/install.sh | bash
#   프로그램 하나:   curl -fsSL https://starworks-korea.github.io/install.sh | bash -s StarCAD-CAD
#   (CAD·전체는 끝에 AI 앱 연결을 y/N 로 묻습니다. 묻지 않고 연결: 뒤에 ai, 건너뛰기: noai)
#
# 홈페이지 최신 설치판(GitHub Releases)을 받아 SHA-256 으로 확인한 뒤 설치합니다.
# 맥은 응용 프로그램 폴더에 넣으므로 컴퓨터 암호를 한 번 묻습니다. 리눅스는 암호 없이 내 계정에 설치합니다.
# 같은 줄을 다시 넣으면 새 판으로 덮어 설치합니다(만든 파일은 그대로).
set -euo pipefail
p="${1:-all}"; opt="${2:-}"
if ! [[ "$p" =~ ^(all|StarCAD-[A-Za-z0-9-]+)$ ]]; then echo "프로그램 이름이 올바르지 않습니다: $p" >&2; exit 1; fi
case "$(uname -s)" in
  Darwin) suf=Mac.pkg ;;
  Linux) suf=Linux.run ;;
  *) echo "맥과 리눅스용입니다. 윈도우는 PowerShell 한 줄(install.ps1)을 쓰세요." >&2; exit 1 ;;
esac
if [ "$p" = all ]; then f="StarWorks-Offline-$suf"; else f="$p-$suf"; fi
base=https://github.com/starworks-korea/starworks-korea.github.io/releases/latest/download
d=$(mktemp -d "${TMPDIR:-/tmp}/starworks.XXXXXX")
trap 'rm -rf "$d"' EXIT
echo "받는 중: $f"
curl -fsSL -o "$d/sums.txt" "$base/SHA256SUMS.txt"
want=$(awk -v f="$f" '{ n=$2; sub(/^\*/, "", n); if (n == f) print tolower($1) }' "$d/sums.txt" | tail -n 1)
if [ -z "$want" ]; then echo "최신 설치판에 $f 이 없습니다. 툴 페이지에서 이름을 다시 확인해 주세요." >&2; exit 1; fi
curl -fL --progress-bar -o "$d/$f" "$base/$f"
if command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum "$d/$f" | awk '{print $1}'); else got=$(shasum -a 256 "$d/$f" | awk '{print $1}'); fi
if [ "$got" != "$want" ]; then echo "받은 파일의 SHA-256 이 맞지 않아 설치하지 않았습니다. 잠시 뒤 다시 해 보세요." >&2; exit 1; fi
echo "SHA-256 확인. 설치 중…"
if [ "$suf" = Mac.pkg ]; then
  echo "맥 암호를 물으면 넣어 주세요(응용 프로그램 폴더에 넣기 위해 한 번만)."
  sudo installer -pkg "$d/$f" -target /
  echo "설치했습니다. 응용 프로그램 폴더(Launchpad)에서 여세요."
else
  sh "$d/$f" < /dev/null
fi
# CAD(또는 전체)를 깔았을 때만, 고른 경우에만 AI 앱(Claude·Codex·Gemini CLI·Cursor 등)에 CAD 를 연결합니다. 기본은 하지 않음.
if [ "$p" = all ] || [ "$p" = StarCAD-CAD ]; then
  go=no; [ "$opt" = ai ] && go=yes
  if [ $go = no ] && [ "$opt" != noai ] && [ -r /dev/tty ] && [ -w /dev/tty ]; then
    printf 'AI 앱(Claude·Codex·Gemini CLI·Cursor)에 CAD 를 연결할까요? 원래 설정은 사본을 남깁니다 (y/N) ' > /dev/tty
    read -r a < /dev/tty || a=; case "$a" in y|Y*) go=yes ;; esac
  fi
  if [ $go = yes ]; then
    m=https://starworks-korea.github.io/tools/starcad-mcp/; b=starcad-mcp-macos; [ "$suf" = Linux.run ] && b=starcad-mcp-linux-x64
    curl -fsSL -o "$d/mcp.txt" "${m}SHA256SUMS.txt"; curl -fsSL -o "$d/$b" "$m$b"
    mw=$(awk -v f="$b" '$2==f{print tolower($1)}' "$d/mcp.txt")
    if command -v sha256sum >/dev/null 2>&1; then mg=$(sha256sum "$d/$b" | awk '{print $1}'); else mg=$(shasum -a 256 "$d/$b" | awk '{print $1}'); fi
    if [ -z "$mw" ] || [ "$mw" != "$mg" ]; then echo "AI 연결 프로그램의 SHA-256 이 맞지 않아 연결하지 않았습니다." >&2
    else chmod +x "$d/$b"; if [ "$opt" = ai ]; then "$d/$b" setup --yes || echo "AI 앱 연결이 끝나지 않았습니다." >&2; else "$d/$b" setup < /dev/tty || echo "AI 앱 연결이 끝나지 않았습니다." >&2; fi; fi
  fi
fi
