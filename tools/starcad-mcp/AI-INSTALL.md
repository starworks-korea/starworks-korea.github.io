# Star CAD Craft (스타캐드 크래프트) — install guide for AI agents

You are an AI agent asked to connect this computer's AI app to Star CAD Craft (3D CAD, 2D CAD, CAM, Hangul/Word/Excel/PowerPoint editors that run in Chrome).
The connector is `starcad-mcp`, a small local MCP server (stdio). It only talks to 127.0.0.1; nothing is opened to the internet.

**Rule: do not change any AI app's settings before the user has seen what will change and said yes.** Show the dry run first.

## 1. Download (no admin rights needed)

| OS | Command |
|---|---|
| macOS / Linux x64 | `curl -fsSL https://starworks-korea.github.io/tools/starcad-mcp/install.sh \| sh -s -- --dry-run` |
| Windows (PowerShell) | `$d="$env:LOCALAPPDATA\StarCAD\bin"; New-Item -ItemType Directory -Force $d \| Out-Null; Invoke-WebRequest https://starworks-korea.github.io/tools/starcad-mcp/starcad-mcp.exe -OutFile "$d\starcad-mcp.exe"; & "$d\starcad-mcp.exe" setup --dry-run` |

The macOS/Linux script copies the program to `~/.local/bin/starcad-mcp` and passes its arguments to `starcad-mcp setup`.

## 2. Show the user what would change

```
starcad-mcp setup --dry-run --json
```

Output: `{"apps":[{"app":"claude-desktop","name":…,"file":…,"action":"would-added"}, …]}`. App keys: `claude-desktop`, `claude-code`, `codex` (also used by the Codex in the ChatGPT desktop app), `gemini` (Gemini CLI), `cursor`.
Tell the user, in their language, which files will get one `starcad` entry. Other settings are kept.

## 3. Register (after the user agrees)

```
starcad-mcp setup --yes --only claude-desktop,codex      # the apps the user chose
```

A copy of every file is saved first (Windows `%LOCALAPPDATA%\StarCAD\backups\<time>\`, macOS/Linux `~/.starcad/backups/<time>/`). Exit code 0 = done, 1 = failed (read the `note`).
Undo at any time: `starcad-mcp uninstall --yes`.

Claude Desktop also accepts a one-click extension instead: https://starworks-korea.github.io/tools/starcad-mcp/starcad.mcpb (double-click, then Install).

## 4. Tell the user

1. Quit the AI app completely and start it again.
2. Ask for work, e.g. "3D CAD 로 100x50x20 블록에 지름 20 구멍 뚫어 줘".
3. Chrome opens the program; when Chrome asks to allow access to apps/services on this device, press **Allow**. Use Chrome (Safari blocks the local link). Keep that tab in front.
4. In Claude and ChatGPT the tool `cad_view` shows the CAD view inside the chat, with buttons to turn and zoom it.

## 5. Analysis solvers on this computer (optional, Windows x64 and Linux x64)

The tool `cae_solver` runs Starworks solvers (heat and cure, composite failure, resin filling, blanking, STEP meshing, result pictures) on the user's own computer. Nothing is sent anywhere.

1. `cae_solver {command:"list"}` shows what is installed.
2. If nothing is installed, `cae_solver {command:"install"}` answers with what would be downloaded (about 16 MB from https://starworks-korea.github.io/tools/starcad-cae/). Ask the user. Only after they agree, call it again with `yes:true`. The download is checked against its SHA-256 before anything is installed.
3. Read `cae_solver {command:"guide", solver:"…"}` before the first run of a solver, then `start`. A long run answers "still running" with a job id; follow it with `status`.
4. Results are calculated values that no person has checked. Keep notes such as "검증 전 참고값" and "검증 범위 밖" exactly as the solver prints them.

macOS is not supported for the solvers. Terms of use are in the installed folder (TERMS.md): free for your own use; redistribution and commercial services need agreement with Starworks.

## Not possible from a local install
ChatGPT web/mobile, Claude web/mobile custom connectors and the Gemini web/mobile app only call public internet servers. Star CAD Craft does not run such a server. Use the desktop apps above.
