### apdl — ANSYS-APDL-style commands: pick, list, move and query the mesh and results as text (164, owner: FEM thread)
**Do not open dialogs or look at the screen to check an analysis.** Everything below answers in text. Numbers = solver `.inp` numbers (parts in order, mid-side nodes included for 2nd order); coordinates = `.inp` coordinates. Text commands never pop up the Results window (`post window` opens it for a person).

Typical shell/solid run, no screen:
```
analysis model shell t=1.5        # shell thickness goes to every FEM part (also parts added later)
fem mesh
nsel s loc x 0                    # nodes at x = 0  (APDL NSEL)
cm ROOT                           # node set        (APDL CM)
d ROOT all                        # fix (shell: rotations too)  (APDL D)
nsel s loc x 1000
cm TIP
f TIP fz=-1000 total              # 1000 N split over the TIP nodes  (APDL F)
analysis solve
get max usum                      # → value, node, x,y,z  (APDL *GET)
nsel s loc x 1000
prnsol u                          # table of the selected nodes  (APDL PRNSOL)
path 0,20,20 1000,20,20 n:11 uz   # values along a line  (APDL PATH/PRPATH)
```

Commands:
- `nsel s|r|a|u|all|none` + `loc x|y|z|r min [max]` · `box x0,y0,z0 x1,y1,z1` · `node 1-10,25` · `near x,y,z [n:5]` · `part <name>` · `set <name>` · `where x>990 y<=1` · `[tol:0.001]` — s new, r reselect inside, a add, u remove
- `nlist [page:N size:N]` — id, x, y, z (+ ux uy uz usum mises when solved)
- `esel s|r|a|u|all|none elem 1-20 | part <name> | nodes | type S6` · `elist` — elements (nodes = all nodes selected)
- `nmodif <id> x,y,z` · `nmodif <id|sel> dx= dy= dz=` — move mesh nodes; clears results; `fem mesh` again discards it
- `cm <NAME>` (letters/digits/_) · `cm list` — node set from the selection (one per part: NAME, NAME_2 …)
- `d <set> all | ux=0 uy=0 uz=0 rotx= roty= rotz= | delete` — non-zero values = prescribed displacement
- `f <set> fx= fy= fz= [mx= my= mz=] [total] | delete` — per node; `total` divides by the node count
- `prnsol [u|s|mises|ux|uy|uz|usum] [sort] [top:20]` · `get max|min <value> [sel]` · `get node <id>` · `path p0 p1 [n:21] [value] [tol:mm]`
- `post status` (mesh, selection, sets, conditions, result in one text) · `post window|close`
- `cdwrite [name]` — model to files: `<name>.inp` (CalculiX syntax: mesh, sets, conditions), `_nodes.csv`, `_elems.csv` → result store and the work folder `<name>_results/`; read back with `result read <name>.inp`
- `cdread <name>.inp` — read an .inp (work folder, `<name>_results/`, then result store) as the analysis model; then `analysis solve`

Steps, couplings, time functions, result files (164 part 2):
- `set list|first|next|prev|last|<n>` — pick a result step / increment / mode (APDL SET); then `prnsol`, `get`, `path` read that step. Check every step of a nonlinear or multi-step run this way, not on screen.
- strain and other value names for `prnsol`/`get`: `e` (exx…ezx), `peeq`, `comp` (sxx…szx), `sx sy sz`, `temp`; EM: `volt phi e_em emag h hmag d_em j b bmag`; `get summary` (or `get cap|res|energy|bmax`) for summary values when the solver gives them
- `rp <NAME> x,y,z` · `rp <NAME> center <set>` — reference point (circle centre of the set, else centroid)
- `cerig <RP> <set> [dof:1-6]` — rigid tie (*KINEMATIC) · `rbe3 <RP> <set> [dof:1-3]` — distributing tie; then `f <RP> fz=…` / `d <RP> …` load the RP (one node, no `total` needed)
- `amp <NAME> t,v t,v …` · `amp list` — time function (*AMPLITUDE); attach with `amp:<NAME>` on `f`/`d`. Ramping to 0 removes a load during the step (e.g. `amp OFF 0,0 0.5,1 1,0`)
- `d <set> volt=<V>` — electric potential on a node set for `analysis type em` (3D solid mesh only)
- `post file <name.frd|SWRES|csv>` — read a result file (work folder, `<name>_results/`, result store) onto the current mesh, no dialog; then `set list`
- Multi-step loads (`step`), energy / hourglass (`energy`), element kill and post-processing extras are added by other modules; use the same set names.

Notes: face-based `fem fix xmin` / `fem force xmax` still work; set commands (`d`, `f`) are the precise way. Results stay in memory too: `result fem`, `result read <name>`. If `get`/`prnsol` says "no result", run `analysis solve` first.
