### topo — topology optimisation by text (169, owner: topology thread)
SIMP (penalty p=3) + sensitivity filter + OC update on the current **static** analysis model (restraints `d`, loads `f`), solved by the browser Rust solver femsolve (`fs_topo`). 2D (CPS/CPE/CAX) and 3D solids (C3D4/C3D10/C3D8); shells not yet. No dialogs. Result = element density 0..1, shown as result colour `dens`.
```
topo status                     # settings and last result
esel s …  →  topo region sel    # design region = selected elements (others stay solid) · topo region all
esel s …  →  topo keep sel      # must stay solid (bolt seats, load faces) · topo void sel = must stay empty · … none = clear
topo vol 0.4                    # volume fraction to keep (of the design region)
topo opt p:3 rmin:3 move:0.2 tol:0.01 maxit:100 keepbc:1   # rmin = filter radius mm (0 = auto 1.5 × mean size); keepbc:1 (default) keeps elements touching loads/restraints solid
topo run [n] [fresh:]           # iterate (n, default maxit); runs in chunks of 10 with a progress line; run again to continue; fresh: restarts at vol
topo get c|vol|it|change|gray   # one number (c = compliance N·mm = 2 × strain energy; smaller = stiffer)
topo hist                       # it, c, vol, change per iteration
topo cut 0.5                    # keep density ≥ 0.5 → new .inp (elset TOPO_SOLID); floating pieces not face-connected to a restrained node are removed
topo check                      # re-solve the cut model with real material vs the full block: umax, c, mass saved, stiffness per mass
topo export stl|inp|hist|dens [file]   # to the result box / work folder; STL = stair-step boundary of the cut 3D mesh
topo reset
```
Flow the user asked for (12/25): solve the full block once → refine only where load goes → continue. Stage 1 (now) runs on the current mesh; to refine, mesh finer (`fem size`) and `topo run fresh:` — local refinement `topo refine` is stage 2 (plan 169). Always `topo check` before reporting a design and say the cut volume and deflection ratio. Change of mesh resets stored densities.
