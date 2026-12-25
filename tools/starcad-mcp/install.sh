#!/bin/sh
# 스타캐드 크래프트 외부 AI 연결 설치 (맥, 리눅스)
#   curl -fsSL https://starworks-korea.github.io/tools/starcad-mcp/install.sh | sh
#   미리 보기만: curl -fsSL …/install.sh | sh -s -- --dry-run
set -eu
base="${STARCAD_BASE:-https://starworks-korea.github.io/tools/starcad-mcp}"
case "$(uname -s)-$(uname -m)" in
  Darwin-*) f=starcad-mcp-macos ;;
  Linux-x86_64) f=starcad-mcp-linux-x64 ;;
  *) echo "이 컴퓨터용 파일이 아직 없습니다: $(uname -s) $(uname -m)"; exit 1 ;;
esac
bin="$HOME/.local/bin"; mkdir -p "$bin"
tmp="$bin/.starcad-mcp.$$"; trap 'rm -f "$tmp"' EXIT
curl -fsSL "$base/$f" -o "$tmp"
chmod 755 "$tmp"
"$tmp" --version
# 켜져 있는 옛 판을 건드리지 않게 이름만 바꿔 넣는다
mv -f "$tmp" "$bin/starcad-mcp"
# 찾은 AI 앱마다 바꿀지 묻습니다(터미널). 선택: --yes --only claude-desktop,codex --dry-run --json  되돌리기: starcad-mcp uninstall
"$bin/starcad-mcp" setup "$@"
