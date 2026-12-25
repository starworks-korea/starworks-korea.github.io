#!/usr/bin/env python3
"""워드·엑셀·파워포인트 편집기(tools/office-editor/) 갱신 — ibisOffice 웹판(AGPL-3.0)을 고치지 않고 그대로 넣음.

사용: python3 _tools/make_office_editor.py 0.8.13
  1) GitHub 릴리스의 ibisOffice-<판>-Web.zip 을 받아 SHA-256 확인
  2) tools/office-editor/app/<판>/ 에 풀고, 92MB wasm 은 gzip 20MB 조각으로 나눔(GitHub 파일 한도 100MB)
     — 원본에 들어 있는 조각 읽기 기능(chunked-fetch.js, loader-manifest.json)을 씀
  3) tools/office-editor/index.html 의 VER 를 새 판으로 바꾸고 옛 판 폴더를 지움
"""
import gzip, hashlib, io, json, re, shutil, sys, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "tools" / "office-editor"
REPO = "https://github.com/ibisjp/ibis-office"
CHUNK = 20 * 1024 * 1024
WASM = "pkg/ibis_office_app_bg.wasm"


def get(url):
    with urllib.request.urlopen(url) as r:
        return r.read()


def main(ver):
    if not re.fullmatch(r"\d+\.\d+\.\d+", ver):
        sys.exit("판 번호는 0.8.13 처럼 적습니다")
    name = f"ibisOffice-{ver}-Web.zip"
    data = get(f"{REPO}/releases/download/v{ver}/{name}")
    want = get(f"{REPO}/releases/download/v{ver}/{name}.sha256").decode().split()[0].lower()
    if hashlib.sha256(data).hexdigest() != want:
        sys.exit("SHA-256 이 다릅니다. 받은 파일을 쓰지 않습니다")

    app = ROOT / "app" / ver
    if app.exists():
        shutil.rmtree(app)
    app.mkdir(parents=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        z.extractall(app)

    wasm = app / WASM
    raw = wasm.read_bytes()
    packed = gzip.compress(raw, 9, mtime=0)
    tag = hashlib.sha256(raw).hexdigest()[:16]
    chunks = []
    for i in range(0, len(packed), CHUNK):
        part = packed[i:i + CHUNK]
        rel = f"{WASM}.{tag}.{i // CHUNK}.part"
        (app / rel).write_bytes(part)
        chunks.append({"name": rel, "size": len(part), "sha256": hashlib.sha256(part).hexdigest()})
    wasm.unlink()
    (app / "loader-manifest.json").write_text(json.dumps({
        "schema": 1, "app": ver, "encoding": "gzip", "chunkSize": CHUNK,
        "files": [{"role": "wasm", "path": WASM, "contentType": "application/wasm", "size": len(raw), "chunks": chunks}],
    }, indent=1) + "\n")
    (ROOT / "LICENSE").write_bytes(get(f"https://raw.githubusercontent.com/ibisjp/ibis-office/v{ver}/LICENSE"))
    (ROOT / "NOTICE").write_bytes(get(f"https://raw.githubusercontent.com/ibisjp/ibis-office/v{ver}/NOTICE"))

    page = ROOT / "index.html"
    html, n = re.subn(r"const VER = '[^']*'", f"const VER = '{ver}'", page.read_text(encoding="utf-8"))
    if n != 1:
        sys.exit("index.html 에서 VER 를 찾지 못했습니다")
    page.write_text(html, encoding="utf-8")
    for old in (ROOT / "app").iterdir():
        if old.name != ver:
            shutil.rmtree(old)
    print(f"{ver}: wasm {len(raw):,} → {len(packed):,} 바이트, 조각 {len(chunks)}개")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) == 2 else sys.exit(__doc__))
