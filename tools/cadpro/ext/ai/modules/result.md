### result — results as text and files, the same on every AI channel (results, owner: code/VS Code thread)
Every channel (Command Terminal, .swcad in VS Code or a connected folder, `CAD.run` in Chrome, MCP `cad_run`, the CAD chat) runs the same commands through one path, and results come back the same way: **command answers + text files**. Never read results from screenshots when a command can give them.

Commands:
- `result` — JSON: last analysis summary + list of stored files (name, size, path)
- `result fem` — analysis summary: nodes, elements, element types, `maxDisp {value, node, at:[x,y,z]}`, `maxMises {…}`, `disp.ux/uy/uz {min, max, nodes, coordinates}`, units mm·N·MPa
- `result list` — stored files; `result read <name> [page:N] [size:N]` — text of a stored file in pages (3000 chars default); `result save [name|all]`; `result clear`
- After every successful `fem solve` / `fem modal` / `analysis solve` the CAD stores by itself: `<Product>_<FEM>_summary.json`, `_nodes.csv` (node,x,y,z + all result columns), the solver input `.inp` (CalculiX syntax) and `.vtu` (ParaView). Files saved by commands (`fem vtu`, `fem video`, `export …`) are stored too.

Where the files go:
- VS Code extension 0.1.8+: folder `<name>_results/` next to the `.swcad`. Homepage CAD with a connected code folder: `<name>_results/` inside that folder.
- Otherwise (Chrome Claude, MCP, older extension): only in the store → read with `result read`; downloads still go to the browser Downloads folder.
- `<name>.result.json` gets `fem` (the summary above) and `out {dir, files[], how}`.

.swcad runs continue instead of restarting (12/25): if the lines that already ran are unchanged, only new lines (and a line that failed last time) run. If only analysis lines (fem·analysis·material·result) changed, the model is kept and the analysis re-runs from the first analysis line. Changing a modeling line, on-screen work the code cannot rebuild, or a `#@full` line → redraw from the start. `result.json` → `run {mode: append|analysis|full, from, reused, note}`; reused lines have `cached: true`.
So: **append** new analysis/result lines at the end instead of editing earlier lines, and keep modeling lines above fem lines.
