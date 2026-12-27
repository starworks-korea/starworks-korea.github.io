### Forming / explicit results — LS-DYNA .k decks and mid-run results (module: forming, owner: forming thread)
Round-punch cups: use `form …` (module live) — it solves inside the CAD and the user sees it live. The commands below are for outside solves and imported .k folders.
Sheet forming (blank, punch, die, holder) is defined in the CAD (Analysis_SW is the master) and solved by LS-DYNA or our Rust swform from the generated .k. Results use LS-DYNA file names.
```
analysis project        # default layout per analysis: <Product>.<name>.Analysis_SW = master; <Product>.<name>/solver/<solver>/ (generated .k/.inp), results/<case>_<solver>/ (forming: LS-DYNA d3plot·glstat·matsum·rcforc·d3hsp), report/
analysis project init   # create that folder set in the connected save folder (Product save also writes it when a folder is connected)
analysis k open         # LS-DYNA .k folder (case + *INCLUDE mesh.k) → tree: PART = domain, CONTACT = interaction, rigid motion/load, checks; click a row = it lights up in 3D
analysis k check        # missing ids, contact pairs, curve ranges, thickness, element shape, Δt and mass-scaling %   (analysis k parts, analysis k open C433)
analysis progress [C433] # user says "중간 결과 보여줘"/"show intermediate results": run this, no questions. Result folder (frames.bin, readable mid-run) → GIFs blank+punch/holder/die/all + blank stress, saved to report/gif_<case>_t<t>s/; opt dt:0.001 t0: t1: mode:stress
```
Order: analysis project → analysis k open → analysis k check → (solve outside: swform/LS-DYNA) → analysis progress (any time, also while solving).
Natural language: "중간 결과 보여줘", "C433 진행 상황", "응력 보여줘", "show intermediate results" all run analysis progress directly — do not ask first, do not click menus.
Limits: progress reads swform results (frames.bin, frames_topology.txt, glstat.csv) and the deck solver/lsdyna/<case>.k; LS-DYNA d3plot alone is not drawn yet. Big runs: default ≤120 frames per GIF; dt:0.001 for every millisecond (slower).
Safety: customer part geometry/GIFs stay in the user's folder; never upload them to public sites.
