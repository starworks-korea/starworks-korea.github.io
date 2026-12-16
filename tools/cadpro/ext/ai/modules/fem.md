### FEM — structural analysis (module: fem, owner: FEM thread)
After modeling, the same .swcad can go on to a structural analysis (solved by the Fortran solver on the user's PC (VS Code) or own cloud — never in the browser) and robot motion. Faces are chosen by **xmin xmax ymin ymax zmin zmax** (the flat face at that end of the model) or **at=x,y,z** (the face nearest that point).
```
# … modeling lines above …
fem add                 # all components of the Product → FEM parts (FEM workbench opens)
fem material al         # steel | al | ss | abs | pla | cfrp  (or: fem material E=70000 nu=0.33)
fem size 4              # mesh size mm (optional; default = bounding diagonal / 20)
fem mesh                # also prints mesh quality per part (size, aspect ratio, quality q, angles, bad count)
fem mesh quality        # quality numbers again; verdict ok | warn | bad | inverted
fem fix xmin            # clamp the face at the smallest x
fem force xmax fz=-500  # total force in N, spread over the face (also: fem pressure zmax p=1, fem disp xmax ux=0.1)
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

**Where it solves (12/16):** inside the VS Code extension `fem solve` runs on the user's PC with the library Fortran solver (MOD-004 swx_nlfe; matrix solve MKL PARDISO on Windows x64, MUMPS on Linux/ARM). Order: the extension checks the solver → installs it once if missing or old (solver from the public starworks-cae-bin release, MKL from Intel's NuGet) → solves → opens the .frd. Do not write or download another solver; if install fails, tell the user and leave the .inp. `fem solve on:pc|cloud` picks the place (there is no in-browser solver). Phones/tablets solve on a server. PC solver elements: C3D10, C3D8, C3D4, 2D (MOD-004 0.4.0). Shells (S3/S6) are not supported on the PC solver yet — the error names the element and the .inp is downloaded.
