### workdir — work folder first (owner: common/start thread, 12/25 대표님: "실행하면 우선 작업 폴더부터", the CAD default)
At startup the CAD first shows **"작업 폴더부터 정하세요"** (before the precision window). The chosen folder is the one place for everything: `.swcad` code (saved → runs at once), `<name>_results/` (analysis summary, nodes.csv, .inp, .vtu, exports made by commands) and the AI guide files (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `SWCAD_GUIDE.md`, `SWCAD_RULES.md`). The last folder is remembered; next time one click ("…로 시작") reconnects it.

Commands:
- `workdir` — JSON `{mode, folder, remembered, results, canPick}`; mode = `folder` (connected) | `vscode` (inside the VS Code extension: the opened folder is the work folder) | `none` (no folder yet) | `unsupported` (Safari, Firefox, phones, artifact frame → files go to Downloads, read results with `result read`).
- `workdir pick` — choose a folder; `workdir reconnect` — the remembered folder; `workdir off`. A browser lets only a person choose or allow a folder: when an AI sends these, the CAD opens the work folder window and the person presses the button.

AI order: 1) `workdir` → if `none`, ask the user to set the work folder (Tools > Work Folder...) and wait; 2) then model / analyse with commands; 3) read results from `<name>_results/` or `result read`.
