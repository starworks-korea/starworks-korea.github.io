### remote — where to solve: browser, my PC or Kaggle (module: dispatch, owner: "해석 풀 곳 고르기" thread, plan 178)
The CAD only chooses and shows the place. Sending, waiting and collecting are done on the user's PC by the Rust tool `swdispatch` (starworks-cae-library `tools/swdispatch`) and, in AI apps, by the official **Kaggle connector**. The CAD and swdispatch never hold sign-in data: the user signs in to Kaggle in the AI app's connector screen or with `kaggle auth login`.

Commands:
- `remote` — current place, list of places, how to send, secret mark (JSON in `data`)
- `remote set auto|browser|local|kaggle [yes]` — choose. `auto` = browser or my PC (never Kaggle by itself). `kaggle` first shows the terms note; it is set only with `yes` after the user agreed
- `remote secret on|off` — mark this document secret: it must never leave the PC (also put a `.swsecret` file in the job folder)

swdispatch (terminal on the user's PC, same lines with or without AI):
- `swdispatch where [job.toml]` — places and their state (Kaggle tool found, signed in or not — it never reads the key), time/cost table
- `swdispatch solve job.toml [--where auto|local|kaggle] --yes` — one line: security check → send → wait → download → collect into `out/`
- `swdispatch kaggle-mcp job.toml --yes` — for AI apps with the Kaggle connector: writes `kaggle/sN/mcp_save_notebook.json`
- `swdispatch status|pull|collect job.toml …`

Order for an AI with the Kaggle connector:
1. `remote` (check place and secret) → export the analysis job folder → `swdispatch kaggle-mcp job.toml` **without** `--yes` first: show the user the file list it prints and ask before sending.
2. With the user's OK: `--yes`, then pass each `mcp_save_notebook.json` to `save_notebook` as is (private, internet off).
3. `get_notebook_session_status` with growing gaps until COMPLETE; download `result_sN.tgz` into `kaggle/sN/got/`, `tar xzf` it, then `swdispatch collect job.toml kaggle/s1/got …`.

Limits — say so to the user:
- Kaggle CPU session = 4 vCPU (2 cores × 2 threads), 31 GB, 12 h; one session ≈ 1.5 fast PC cores. GPU T4×2 has the same CPU. TPU v5e-8 ("8" = 8 TPU chips) is not used: our CPU solvers cannot use TPU chips.
- Gemini code execution (Python only, 30 s, no installs) cannot run our solvers. Do not try.
- Kaggle terms may limit use to personal, non-commercial purposes (not confirmed from the original text): always tell the user before using Kaggle; company/customer jobs → my PC or the user's own paid cloud (Google Cloud Spot c3d ≈ $0.011 per vCPU-hour, 64 vCPU ≈ $0.70/h). One account per person. swdispatch `auto` picks Kaggle only with `[kaggle] personal = true`.

Safety: never send a job when `remote` says secret, the folder has `.swsecret`, or swdispatch refuses (exit 2). Exit 3 = waiting for the user's OK.
