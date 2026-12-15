### MESH Integrated Control + Material + Analysis Conditions (modules: mesh · material · analysis, owner: FEM thread)
The analysis tools are three groups (same in the toolbar, the tree and the commands). `fem …` and `flow …` still work as before.
- **MESH Integrated Control** (`mesh …`): everything that changes a mesh — analysis meshes and scan meshes (STL/PLY).
- **Material** (`material …`): define a material once (stiffness, density, yield, friction, damping, fluid viscosity) and apply it to parts/meshes.
- **Analysis Conditions** (`analysis …`): the same condition commands for every analysis type, then solve and results.
- Assembly only moves and aligns meshes against each other; it does not edit them.
```
mesh add                 # parts of the Product → analysis parts
mesh size 4              # element size mm
mesh make                # generate the analysis mesh (prints quality)
mesh quality             # size, aspect ratio, quality q, angles, bad/warn/inverted → verdict
mesh view [both|faces|quality|edges|hidden]   # same as the bottom-bar View button; empty = next view
material library         # built-in list (Steel, SUS304, Al6061-T6, Ti-6Al-4V, ABS, PLA, PA66-GF30, CFRP, Rubber, Water, Coating resin)
material define Al lib:Al6061 [E= nu= rho= sy= mu= alpha= beta=]   # solid; fluid: kind:fluid rho= visc= sigma= theta=
material apply Al all     # or part names; material list / material delete <name>
analysis status          # JSON: type, parts, mesh + quality, restraints, loads, result, and "next" step
analysis type static     # static | modal  (flow: use flow …)
analysis model plane_stress t=2   # idealization: auto | 3d | plane_stress | plane_strain | axisym (x = radius) | shell | beam (beam → library MOD-005); 2D needs a flat part in the XY plane
analysis material al
analysis fix xmin
analysis force xmax fz=-1000
analysis solve
analysis result
```
Scan mesh repair (no buttons, text only; owned by the scan thread): `mesh scan` summary, `mesh holes`, `mesh fill`, `mesh clean`, `mesh cut`, `mesh cutball`, `mesh keep`, `mesh reduce faces=…`, `mesh revert`, `mesh apply` (write back to the part), `mesh copy`, `mesh export stl`, `mesh planes`, `mesh rebuild`.

**What is not in the menu is done by the AI** (대표님 12/16): new algorithms, material models, re-meshing during a run.
1. `analysis status` — read where the model is (quality, loads, result, next).
2. Poor or inverted mesh → `mesh size` smaller or a local size (`fem local …`) → `mesh make` → `mesh quality` until no "bad".
3. Need a solver or material the menu lacks → take the module from the starworks-cae-library (its AI_GUIDE says the input format), write the input (`fem export` gives .inp), solve, and open the results folder (`fem result`).
4. Stress peak or no convergence → refine locally there and solve again; report pictures and numbers (max values, where, mesh quality) to the person.

Scan mesh: `mesh plane · block · flatten · align · move` work on scan meshes (see scan).
