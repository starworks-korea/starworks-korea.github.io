### MESH Integrated Control + Material + Analysis Conditions (modules: mesh · material · analysis, owner: FEM thread)
Two workbenches at the top (12/16): **Mesh** (mesh + domain only; `mesh on`) and **Analysis** (type, conditions, options/solver, solve, results; `analysis on`). `fem …` and `flow …` still work.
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
mesh elem [quad|tri] [part|all]             # shell element shape: quad = S4/S8 (default, CPS4/8 in 2D), tri = S3/S6; remesh with mesh make
mesh elem [hex|tet] [part|all]              # solid element shape: hex = swept hexahedra C3D8/C3D20 when the part is an extruded shape (constant section; rectangular section -> regular bricks), otherwise tetrahedra; tet = always C3D4/C3D10. Default: hex for linear static/modal, tet for nonlinear/thermal/EM. `mesh elem` alone lists what each part is meshed with
mesh elemview [on|off]                      # on = draw the elements exactly as solved (quad/hex edges), off = also show the display triangulation; bottom-bar button, key Q
material categories      # built-in library = every card of starworks-cae-library (~120: sheet steels DC01–DC06·HSLA·DP·TRIP·CP·MS·HF, stainless, Al sheet/bulk, Mg, Ti, Cu, cast iron, tool steels, Johnson–Cook, ~30 plastics, ~15 rubbers, composites, fluids, EM)
material find sheet DP    # search id / name / alias / category (words AND, e.g. `material find 판재 DP`, `material find PA66`)
material info SPCE        # whole card as text: params (LS-DYNA names), hardening curve, r-values, FLD, thermal, source kind (시험/문헌/규격/가정), estimated fields, references
material define Al lib:Al6061 [E= nu= rho= sy= mu= alpha= beta=]   # solid; fluid: kind:fluid rho= visc= sigma= theta=
material apply Al all     # or part names; material list / material delete <name>
analysis status          # JSON: type, parts, mesh + quality, restraints, loads, result, and "next" step
analysis type thermal    # static | nonlinear | modal | thermal | flow | em_static (no arg = list); flow → other analysis … go to flow
analysis option nlgeom=1 plastic=1 hard=500 inc=0.1 nmax=100 modes=10   # options per type (keys: letters only)
analysis solver web inp=ccx     # web | pc | cloud (same Rust solver) ; inp=ccx (3D) | swx (2D)
analysis model plane_stress t=2   # idealization: auto | 3d | plane_stress | plane_strain | axisym (x = radius) | shell | beam (beam → library MOD-005); 2D needs a flat part in the XY plane
analysis material al
analysis fix xmin
analysis force xmax fz=-1000
# thermal (steady, browser swtherm): analysis temp xmin 20 (°C) · analysis heat xmax 50 (total W) · analysis flux zmax 200 (W/m²) · analysis solve; material … cond= (W/m·K). Solid elements; heat = uniform over the face area; 2nd-order meshes are solved on corner nodes; no convection/radiation here (transient, cure: therm …)
analysis solve
analysis result
```
**Solving = one Rust solver (femsolve) everywhere.** web: in this browser. pc: VS Code (StarCAD Craft extension) runs it on the PC. cloud: the user's own cloud URL + key (kept only in this browser). Phones/tablets default to cloud. Library Fortran modules stay as formula reference and checks. Electrostatics (em): `fix volt=` on faces, `analysis option emtype=electrostatic|current|magnetostatic`, materials epsr= econd= mur= br=; it writes a MOD-007 input to download.
Scan mesh repair (no buttons, text only; owned by the scan thread): `mesh scan` summary, `mesh holes`, `mesh fill`, `mesh clean`, `mesh cut`, `mesh cutball`, `mesh keep`, `mesh reduce faces=…`, `mesh revert`, `mesh apply` (write back to the part), `mesh copy`, `mesh export stl`, `mesh planes`, `mesh rebuild`.

**What is not in the menu is done by the AI** (대표님 12/16): new algorithms, material models, re-meshing during a run.
1. `analysis status` — read where the model is (quality, loads, result, next).
2. Poor or inverted mesh → `mesh size` smaller or a local size (`fem local …`) → `mesh make` → `mesh quality` until no "bad".
3. Need a solver or material the menu lacks → take the module from the starworks-cae-library (its AI_GUIDE says the input format), write the input (`fem export` gives .inp), solve, and open the results folder (`fem result`).
4. Stress peak or no convergence → refine locally there and solve again; report pictures and numbers (max values, where, mesh quality) to the person.

Scan mesh: `mesh plane · block · flatten · align · move` work on scan meshes (see scan).
