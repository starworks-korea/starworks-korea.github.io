### topo — topology optimisation by text (169, owner: topology thread)
SIMP (penalty p=3) + sensitivity filter + OC update on the current **static** analysis model (restraints `d`, loads `f`), solved by the browser Rust solver femsolve (`fs_topo`). 2D (CPS/CPE/CAX) and 3D solids (C3D4/C3D10/C3D8); shells not yet. No dialogs. Result = element density 0..1, shown as result colour `dens`.
```
topo status                     # settings and last result
esel s …  →  topo region sel    # design region = selected elements (others stay solid) · topo region all
esel s …  →  topo keep sel      # must stay solid (bolt seats, load faces) · topo void sel = must stay empty · … none = clear
topo vol 0.4                    # volume fraction to keep (of the design region)
topo opt p:3 rmin:3 move:0.2 tol:0.01 maxit:100 keepbc:1   # rmin = filter radius mm (0 = auto 1.5 × mean size); keepbc:1 (default) keeps elements touching loads/restraints solid
topo run [n] [fresh:]           # iterate (n, default maxit); runs in chunks of 10 with a progress line; run again to continue; fresh: restarts at vol
topo refine [thr:0.3] [ring:1]  # stage 2: split only elements with density ≥ thr plus ring neighbour layers (T3/Q4→4, C3D4/C3D10/C3D8→8); hanging nodes tied to the coarse neighbour face by *EQUATION; elements at loads/restraints are not split; densities inherited; filter radius frozen at the coarse value. Can be repeated (2nd level). topo refine off = back to original mesh
topo get c|vol|it|change|gray   # one number (c = compliance N·mm = 2 × strain energy; smaller = stiffer)
topo hist                       # it, c, vol, change per iteration
topo cut 0.5                    # keep density ≥ 0.5 → new .inp (elset TOPO_SOLID); floating pieces not face-connected to a restrained node are removed
topo check                      # re-solve the cut model with real material vs the full block: umax, c, mass saved, stiffness per mass
topo export stl|inp|mesh|hist|dens [file]   # to the result box / work folder; STL = stair-step boundary of the cut 3D mesh
topo reset
```
Flow the user asked for (12/25): solve the full block once → refine only where load goes → continue. Use: `topo run` (coarse) → `topo refine` → `topo run` → `topo cut 0.5` → `topo check`. The refined mesh lives only in the session (changing mesh/loads/region drops it); `topo export mesh` saves it (.inp with ** TOPO_HANG *EQUATION, CalculiX-compatible). 3D refined meshes are heavy in the browser (≈15 k C3D10 ≈ 25 s per iteration) — use ring:0 or a higher thr to keep it small, or a coarser `fem size` first. Always `topo check` before reporting a design and say the cut volume and deflection ratio. Change of mesh resets stored densities.
