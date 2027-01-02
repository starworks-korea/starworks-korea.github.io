### crack — 2D CTOA crack growth for C(T) and M(T) specimens by text: peak load, load vs crack length (owner: 균열 해석 thread, solver starworks-cae-library MOD-001 swx_fe2d 1.3, Rust) — Star CAE Craft only
Runs in the browser (swxfe2d.wasm, no install, one thread). No dialogs. Model = a CalculiX-syntax .inp (text) with `**SW CTOA`, `**SW JINT`, `**SW CORE`. `write` saves files, `read` reloads. Before solving, show the conditions (`crack check`) and ask "look first or solve now".
```
crack example ct|mt                  # ct = C(T) half, rectangular mesh (W75 a19 B6, library verification ct_rect_test); mt = M(T) quarter (NASA TM 109024 W76.2 2a25.4 B2.3, 2024-T3 multilinear curve, 2.5 mm plane-strain core)
crack example nasa                   # NASA TM 109024 C(T) W152.4 B2.3 a61, pin O-grid half mesh (4790 nodes), 2024-T3 curve, 2.5 mm core, CTOA 6°; solve shows the test peak 9.6–10.4 kN (mean 10.1) beside the result
crack material                       # show E, nu, hardening curve
crack material E=70000 nu=0.33 curve=300:0,340:0.01,380:0.05,400:0.15 [hard=iso|kin] [B=]   # another material (curve = stress MPa : plastic strain, first point 0)
crack ctoa 5.5                       # critical CTOA in degrees — a test value for that material and thickness, never tuned silently
crack param                          # show the example values
crack param W=75 a=25 B=6 U=1.5 ctoa=5 [E= nu= sy= hard=iso|kin mode=stress|strain core=<H mm> nx= ny=]   # rebuilds the mesh (mt: a is the half crack and must be a multiple of W/2/nx)
crack check                          # conditions only, no solve
crack solve [solver=sparse|band]     # answer: pmax_kN, da_at_pmax, j_at_pmax, ctoa_at_pmax, da_end, steps, ms
crack max                            # peak load with crack extension, load-line displacement, J, CTOA there
crack curve [n=40]                   # load vs crack extension table (Δa mm, P kN, J, CTOA)
crack pv [n=40]                      # load vs load-line displacement (M(T): grip displacement). Loads are whole-specimen: the M(T) quarter model force is doubled
crack graph                          # opens the FEM chart window (P–vLL, CTOA–Δa, J–Δa)
crack info · crack text · crack read <f.inp> · crack write [name=]   # writes <name>.inp, _growth.csv, _pv.csv, _summary.txt, _jtable.csv, _conv.csv
```
Tell the user every time: CTOA is an input fixed by tests on the same material and thickness (6° is NASA's 2.3 mm 2024-T3 value); the test load is compared only while the example's defaults are unchanged.
Units mm, N, MPa. U = displacement of the pin (C(T)) or grip (M(T)) reference node. `sy` scales the whole hardening curve. `core` = half height of the band |y| < H solved in plane strain (rest plane stress); NASA uses about 2.5 mm for 2.3 mm sheet — do not tune it to match a test.
Solvers: sparse (default) and band give the same printed results; sparse is 2–3x faster.
Limits (tell the user): 2D, static, crack grows straight along the symmetry line, rectangular example meshes (no pin hole or notch); results are for comparing trends unless checked against a test. Verified: output files identical to the Fortran reference on 7 cases, C(T) compliance within 0.4 % of ASTM E647, NASA TM 109024 2024-T3 C(T) peak 10.1 kN test vs 10.54 kN, M(T) 41.5 kN test vs 42.68 kN.
