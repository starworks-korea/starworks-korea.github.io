# Install STAR Works programs (Star CAD Craft)

For people and AI assistants. Pick a program id from the table, then run the line for the computer's OS.
Machine-readable version: https://starworks-korea.github.io/install.json

한국어 요약: 표에서 프로그램 id 를 고른 뒤, 윈도우는 명령 프롬프트·PowerShell·실행 창, 맥·리눅스는 터미널에 아래 한 줄을 붙여 넣습니다. 같은 줄을 다시 넣으면 새 판으로 바뀝니다.

## Programs

| id | program | 이름 |
|---|---|---|
| `all` | All STAR Works programs — Every program below, one install | 스타웍스 프로그램 전체 |
| `cad` | Star CAD Craft CAD — 3D modelling and analysis. Only AI chat needs internet | 스타캐드 크래프트 CAD |
| `robot-a0509` | Doosan A0509 robot simulator — Cobot practice and review | 두산 A0509 로봇 시뮬레이터 |
| `robot-t6b602s` | EPSON T6-B602S robot simulator — SCARA practice and review | 엡손 T6-B602S 로봇 시뮬레이터 |
| `2d-cam` | Star CAD Craft 2D CAD CAM — Draw and edit DWG · DXF, toolpaths and NC | 스타캐드 크래프트 2D CAD CAM |
| `cam-engraver` | Star CAD Craft CAM (engraver) — RichAuto coupon machining NC | 스타캐드 크래프트 CAM (조각기) |
| `viewer` | Star CAD Craft viewer — View DWG · DXF · STEP · STL | 스타캐드 크래프트 뷰어 |
| `office-viewer` | Star CAD Craft office viewer — View only: HWP · Word · Excel · PDF | 스타캐드 크래프트 오피스 뷰어 |
| `word-to-hwpx` | Star CAD Craft converter (Word to HWPX) — Convert DOCX to HWPX | 스타캐드 크래프트 변환 (워드→한글) |
| `hwp-editor` | Star CAD Craft HWP editor — Create, edit and save HWP · HWPX | 스타캐드 크래프트 한글 편집기 |
| `word-editor` | Star CAD Craft Word editor — Create, edit and save DOCX | 스타캐드 크래프트 워드 편집기 |
| `excel-editor` | Star CAD Craft Excel editor — Create, edit and save XLSX | 스타캐드 크래프트 엑셀 편집기 |
| `powerpoint-editor` | Star CAD Craft PowerPoint editor — Create, edit and save PPTX | 스타캐드 크래프트 파워포인트 편집기 |

## Install or update (replace `<id>`)

| OS | one line |
|---|---|
| Windows 10/11 | `powershell -c "irm https://starworks-korea.github.io/i/<id>.ps1\|iex"` |
| macOS 11+ | `curl -fsSL https://starworks-korea.github.io/i/<id>.sh \| bash` |
| Linux x86-64 (no root) | `curl -fsSL https://starworks-korea.github.io/i/<id>.sh \| bash` |
| Linux with apt (auto updates) | `curl -fsSL https://github.com/starworks-korea/starworks-korea.github.io/releases/download/apt/setup.sh \| sudo sh && sudo apt install -y starcad-<id>` (all: `starworks-all`) |

Example, Star CAD Craft CAD on Windows: `powershell -c "irm https://starworks-korea.github.io/i/cad.ps1|iex"`

What the line does: downloads the newest edition from GitHub Releases, checks it against https://github.com/starworks-korea/starworks-korea.github.io/releases/latest/download/SHA256SUMS.txt, and installs silently.
Windows needs no admin rights and does not change execution policy or antivirus settings. macOS asks for the login password once.
Required parts (Node.js runtime, launcher) are inside the installer; nothing else has to be installed first.

## Check, open, uninstall

| | Windows | macOS | Linux |
|---|---|---|---|
| installed if this file exists | `%LOCALAPPDATA%\Programs\StarWorksOffline\www\__installed\<key>` | `/Library/Application Support/StarWorksOffline/www/__installed/<key>` | `~/.local/share/StarWorksOffline/www/__installed/<key>` (apt: `/opt/starworks/...`) |
| open | desktop / Start menu shortcut | Applications folder | app menu |
| uninstall one | `"%LOCALAPPDATA%\Programs\StarWorksOffline\uninstall-<key>.exe" /S` | move the app to the Trash | `sh ~/.local/share/StarWorksOffline/uninstall.sh <key>` / `sudo apt remove starcad-<id>` |
| uninstall all | `"%LOCALAPPDATA%\Programs\StarWorksOffline\uninstall.exe" /S` | `sh "/Library/Application Support/StarWorksOffline/uninstall.command"` | `sh ~/.local/share/StarWorksOffline/uninstall.sh --everything` / `sudo apt remove 'starcad-*' 'starworks-*'` |

`<key>` per id: all → all, cad → cad, robot-a0509 → a0509, robot-t6b602s → t6b602s, 2d-cam → cad2d, cam-engraver → cam, viewer → viewer, office-viewer → docview, word-to-hwpx → convert, hwp-editor → hwp, word-editor → word, excel-editor → excel, powerpoint-editor → ppt.

## Connect AI apps to the CAD (optional)

After installing `cad` or `all`, the line asks: connect AI apps (Claude, Codex, Gemini CLI, Cursor)? y/N. Default is no.
To decide in advance on Windows: `powershell -c "& ([scriptblock]::Create((irm https://starworks-korea.github.io/install.ps1))) StarCAD-CAD ai"` (or `noai`); macOS/Linux: `curl -fsSL https://starworks-korea.github.io/install.sh | bash -s StarCAD-CAD ai`.
Details: https://starworks-korea.github.io/tools/starcad-mcp/AI-INSTALL.md

## Notes for AI assistants

- Run one line; do not download and run the installer by hand unless the line fails. Do not disable security settings.
- If the line fails, report its last message. A SHA-256 mismatch means a download problem; retry later.
- The CAD itself also runs in a browser without installing: https://starworks-korea.github.io/tools/cadpro/index.html
