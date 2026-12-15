### Composite laminate — plies, rosette, CLT, failure & drop design (module: comp, owner: 복합소재 적층 스레드)
CFRP/GFRP parts are **not analysed as drawn**: design the stack, check rules, compute, then redesign. Inside the FEM workbench; maths in the browser (laminate.wasm, Rust). Ply-by-ply solid/delamination solve = cae-library module MOD-012 `swx_laminate` (Fortran) — never write your own solver.
```
comp help                          # order + rule codes
comp mat list                      # 0: CFRP-T300-5208, 1: GFRP-EGLASS-EPOXY (textbook values); comp mat t300 xt=1600 … edits
comp stack [45/-45/0/90]2s mat=t300  # notation: [..]s symmetric, ±45, 0_2 = two 0° plies; ply 1 = tool side
comp rules                         # DR-001..005 violations (fix all warn/error before going on)
comp ply i=3 angle=30 | i=5 box=xmin,xmax,ymin,ymax,zmin,zmax | i=5 all   # partial plies → thickness zones
comp calc nx=100 ny=0 nxy=0 mx=0 my=0 mxy=0   # N in N/mm, M in N·mm/mm → per-ply IRF, worst + remedy
comp drop n=4 slope=20             # which plies to drop where (thick → thin)
comp dropmodel strain=0.002        # saves <name>_drop.inp: solid ply-drop local model for MOD-012
comp tjoint r=5 flange=30 step=20  # rib / T-joint: flat seat zone, tab lengths, noodle area
comp rosette kind=parallel origin=0,0,0 x=1,0,0 up=0,0,1   # kinds: parallel|cylindrical|hoop|radial
comp fiber on ply=1                # draw fibre directions on the FEM mesh (comp fiber off)
comp result                        # after opening MOD-012 output (Laminate Results button): worst ply / interface
```
**Order.** mat → stack → rules (fix) → calc → if thickness changes: drop → dropmodel → user runs `swx_laminate x_drop.inp out/` → result → redesign. Repeat until IRF < 1/SF (SF 1.5 → IRF ≤ 0.67).
**Rules you must apply when proposing a stack.** DR-001 symmetric; DR-002 balanced (+θ with −θ); DR-003 ≥10 % of 0, ±45, 90; DR-004 ≤4 same angle in a row; DR-005 ±45 (or fabric) on both surfaces; DR-011 never drop a surface ply; DR-012 no adjacent plies dropped at one station; DR-013 step ≥ 3× dropped thickness; DR-014 taper 1:20 (1:4 failed delamination in our test, 1:20 → 0.61); DR-020..022 T-joint: no skin drops under the flange seat, corner R ≥ 3–5 mm, fill the noodle, tab steps 20 mm.
**Remedy by governing mode.** fiber_t/fiber_c → add 0° in load direction (check buckling in compression); matrix_t → add 90°, break up same-angle blocks; shear/matrix_c → add a ±45 pair; delam → gentler taper, continuous surface plies, move drops toward the mid-plane.
**Criteria.** Tsai-Wu [Tsai1971], Hashin 3D [Hashin1980] (gives the mode), max stress, Tsai-Hill, Hoffman, delamination [Brewer1988]. IRF = 1/RF (≥1 fails). ABD from classical laminate theory [Jones1999].
**Limits.** CLT = plate far from edges/drops; free edges, drops, rib corners need MOD-012. Linear only, no progressive damage, no draping/forming simulation yet. Ply regions are boxes. Material values are textbook — ask the user for the supplier TDS before a real design.
