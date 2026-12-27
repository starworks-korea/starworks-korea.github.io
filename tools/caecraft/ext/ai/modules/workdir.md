### workdir · precision — work folder and modeling standard first, by command (owner: common/start thread, 12/25 대표님: "실행하면 우선 작업 폴더부터" + "작업 폴더·모델링 기준도 그냥 커맨드로 다 돼야지")
At startup the CAD shows **"작업 폴더부터 정하세요"**, then the **Precision** window. An AI never clicks them — both are settled with commands (each command closes its window):
1. `workdir` — JSON `{mode, folder, remembered, results, startWindow, precisionWindow, canPick, canBrowser}`; mode = `folder` (disk folder) | `browser` (browser storage) | `vscode` (extension: the opened folder) | `none` | `unsupported`.
2. Choose one:
   - `workdir last` — the remembered disk folder. No click while the browser still allows it (Chrome "Allow on every visit", installed app). Otherwise the answer has `needsClick: true`: ask the user to press "…로 시작" once, or use `workdir browser`.
   - `workdir browser` — folder `StarCAD` in the browser's own storage. **Never needs a click** (fully automatic). Not visible in Finder/Explorer: `workdir files [sub]`, `workdir read <path> [page:N]`, `workdir get <path>` (download).
   - `workdir pick` — new disk folder: only a person can choose (browser rule); the command opens the window and answers `needsClick`.
   - `workdir none` — no folder (files only in the result store / Downloads). `workdir off` — disconnect.
3. `precision fast | 0.1 | 0.01 [mult:N] [kernel:mesh|brep] [ask:off]` — modeling standard (fast · 3D printing 0.1 mm · mould 0.01 mm, mesh limit). `precision` alone = state JSON (and closes an open Precision window with the saved values). Changing `kernel` reopens the page (~3 s).
- Fully automatic start from the address: `…/tools/cadpro/index.html?workdir=browser&precision=0.1` (also `workdir=last|none`, `kernel=mesh|brep`) — no window appears.
- Everything goes to the work folder: `.swcad` (saved → runs), `<name>_results/` (summary, nodes.csv, .inp, .vtu, exports) and the AI guide files (CLAUDE.md, AGENTS.md, GEMINI.md, SWCAD_GUIDE.md).
