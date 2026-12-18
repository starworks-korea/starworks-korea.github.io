### FEM — structural analysis (module: fem, owner: FEM thread)
After modeling, the same .swcad can go on to a structural analysis (solved by the same Rust solver femsolve in the browser, on the user's PC (VS Code) or own cloud) and robot motion. Faces are chosen by **xmin xmax ymin ymax zmin zmax** (the flat face at that end of the model) or **at=x,y,z** (the face nearest that point).
```
# … modeling lines above …
fem add [name]          # all components (or one) → FEM parts
fem thick 2 [name]      # shell thickness mm for sheet parts (shell = closed bodies as surface shell)
mesh mid <name> t=2     # 2-skin sheet → mid-surface part <name>_mid (1-skin data: use as shell)
analysis project        # default layout per analysis: <Product>.<name>.Analysis_SW = master; <Product>.<name>/solver/<solver>/ (generated .k/.inp), results/<case>_<solver>/ (forming: LS-DYNA d3plot·glstat·matsum·rcforc·d3hsp), report/
analysis project init   # create that folder set in the connected save folder (Product save also writes it when a folder is connected)
analysis k open         # LS-DYNA .k folder (case + *INCLUDE mesh.k) → tree: PART = domain, CONTACT = interaction, rigid motion/load, checks; click a row = it lights up in 3D
analysis k check        # missing ids, contact pairs, curve ranges, thickness, element shape, Δt and mass-scaling %   (analysis k parts, analysis k open C433)
fem material al         # steel | al | ss | abs | pla | cfrp  (or: fem material E=70000 nu=0.33)
fem size 4              # mesh size mm (optional; default = bounding diagonal / 20)
fem mesh                # skips empty parts; also prints mesh quality per part (size, aspect ratio, quality q, angles, bad count)
fem mesh quality        # quality numbers again; verdict ok | warn | bad | inverted
fem fix xmin            # clamp the face at the smallest x
fem force xmax fz=-500  # total force in N, spread over the face (also: fem pressure zmax p=1, fem disp xmax ux=0.1)
# before solve: leave the fixes/loads visible in 3D and ask the user "check first or solve now?" (unless told to solve automatically)
fem solve               # pc in VS Code 0.1.6+: solved on this PC and results open (elsewhere: downloads the .inp); cloud: results come back, colors = von Mises, summary → result.json "fem"
fem result              # max Mises (MPa), max displacement (mm)
fem play deform speed=1 # animate the deformation (fem play steps = time steps; fem stop)
fem vtu                 # save results as .vtu (ParaView: Slice, Plot Over Line, Warp By Vector)
fem view save side      # remember the current 3D viewpoint (position, direction, zoom) as "side"; fem view list
fem video mp4 view=side # MP4 (default) or GIF of one deform cycle; view= saved name or iso|front|top|…, zoom=1.5, fps=20, steps = time steps
                        # the video uses that viewpoint only (screen unchanged), so every re-run can give the same shot
```
Mesh quality (all analysis types, shared SWMeshQ): **check it before `fem solve`**. q = shape quality 0–1 (1 = equilateral triangle / regular tetrahedron / square), AR = aspect ratio (1 = ideal). Bad = AR > 30, q < 0.1, min angle < 5° (tet dihedral) / 10° (faces), or inverted → the answer is not trustworthy: make `fem size` smaller near the bad spot (or a local size), avoid very thin features, then `fem mesh` again. Warn = AR > 10 or q < 0.3 (fine away from the region of interest). `fem solve` adds a ⚠ when bad elements remain. In the window, the bottom-bar mesh view button cycles faces+edges → faces → **quality colour** (green good, yellow warn, red bad) → edges → hidden.

Saving: every analysis (structural, vibration, composite, flow, electromagnetic) is one file type, `<Product>.<analysis name>.Analysis_SW` (JSON; only its `type` differs: static · modal · frf · flow · em_static). It is saved together with the Product (Ctrl+S / File > Save Management shows a row like "FEM.1 · 구조 해석") and comes back when the Product is opened. Results (.frd, .vtk, csv) stay in their result folder; the file only records their names. There is no separate analysis save command.

**Where it solves:** the same Rust solver (femsolve) everywhere — web: in the browser; pc: inside the VS Code extension 0.1.6+, run on the user's PC (fetched once from this site, no install, Windows/Linux/ARM/Mac); cloud: on the user's server. Do not write or download another solver. `fem solve on:web|pc|cloud` picks the place. Phones/tablets default to cloud.
**Screen:** View Mode icons mesh_v_both/faces/quality/edges/hidden switch the mesh view (same as `mesh view both|faces|quality|edges|hidden`). Conditions draw 3D symbols (fixed triangles, load/pressure arrows, T/V dots) and the Analysis Type button shows a type badge.
