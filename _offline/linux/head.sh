#!/bin/sh
# @TITLE@ @VERSION@ — 리눅스 설치 파일 (인터넷 없이 씀, 관리자 암호 필요 없음)
#   설치:  sh 이_파일.run            (설치 뒤 바로 열지 않으려면 --no-open)
#   지우기: sh 이_파일.run --uninstall
# 이 줄 아래는 압축된 설치 내용입니다.
set -e
command -v xz >/dev/null 2>&1 || { echo "xz 가 필요합니다. 우분투·데비안: sudo apt install xz-utils"; exit 1; }
T=$(mktemp -d "${TMPDIR:-/tmp}/starworks.XXXXXX")
trap 'rm -rf "$T"' EXIT INT TERM
tail -n +@LINES@ "$0" | xz -dc | tar -x -C "$T"
sh "$T/install.sh" "$T" "$@"
exit $?
