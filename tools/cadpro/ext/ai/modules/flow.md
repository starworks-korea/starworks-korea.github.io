### Flow — 2D flow analysis (module: flow, owner: Flow UI thread)
2D section flow, resin + air, solved **inside the browser** (wasm, no install). General model = fluid region from assembly parts; knife/slot coating = ready examples.
```
flow new                      # GENERAL (default): fluid region from parts, cut by a plane
flow parts                    # list components.  flow add Channel = its shape is FLUID (outline = walls); flow add Block wall = obstacle; flow add all; flow remove <part>
flow plane xy off=0           # cutting plane xy|yz|zx, offset mm
flow set h=0.15 fill=full     # cell size mm (0 = auto), fill=full|empty; resin=vinylester T=25
flow sides                    # (= flow dom) numbered sides, all start as wall
flow side 2 inlet             # (= flow dom 2 inlet) wall|moving|inlet|pinlet|outlet|opening|symmetry
flow example knife            # instant demo, pre-solved result
flow new knife                # example case knife|slot;  flow set G=0.2 mesh=0.7|1|1.5 (knife: G Lk Lpool Ldown Ytop; slot: G hs Ls Lup Ldn Aup Fdn Hair)
flow inlet q=20               # flow rate mm²/s per unit width, or h=50 (resin head mm)
flow moving u=5               # wall speed m/min;  flow rotate rpm=30 d=100 (roll surface)
flow wall theta=45            # contact angle °
flow step add start t=0.004 u=5      # steps: end time s + values (u= q= h= temp=), "ramp" = change gradually; flow step clear
flow quality                  # (= flow mesh) cell size, aspect ratio, neighbour ratio, cells across the narrowest passage; quality colours. flow show quality=on|off
flow option co=0.2 dtmax=1e-5 outdt=0.001 g=on|off hydro=auto|on|off   # solver settings (Courant number, max time step s, frame interval s, gravity, hydrostatic outlet); =default resets; no args = show. flow def = analysis definition text
# ask first: "check conditions in 3D, or solve now?"
flow solve                    # solve and wait; flow solve bg | status | stop
flow info                     # mesh quality, cells, boundaries.  flow result = frames, flow through each Line
flow show color=u stream=14   # color=u|alpha|p|mu, stream=N|off, vector=on|off, mesh=on|off, bnd=on|off; "flow show next" = next view
flow line 0.5,0 0.5,1.2       # line (mm) → flow rate, mean speed, wet thickness.  flow chart = against time
flow time 0.008               # nearest frame.  flow play speed=2 · flow stop
flow view save side           # viewpoint; flow video mp4 view=side zoom=1.5 (or gif, fps=10)
# results as TEXT (APDL style — use these instead of looking at the screen or opening windows):
flow get u at=0.5,0.1 t=0.03  # value at a point: u|v|speed|p|alpha|mu|all (u,v,alpha bilinear from cell centres, p,mu = cell value); "solid" = wall cell.  flow get cells = grid size
flow path 0.5,0 0.5,1.2 n=21 field=u,alpha   # table along a line (s x y values) at frame t= (default = current)
flow hist last=20             # time history + convergence summary: divmax (ok < 1e-6), Δt range, Courant Co, pressure iterations.  flow hist cols · cols=t_s,dt_s,divmax
flow balance t=0.03           # resin mass balance: flux per inlet/outlet/opening (+ = out) vs d(resin area)/dt → imbalance %
flow write frame t=0.03       # cell table csv (i,j,x,y,u,v,p,alpha,mu,celltype) to the result store / work folder; all | hist | grid | model (.flw text)
result read <name>            # read a written file back to check it
flow export                   # optional .flw/.fdom for the PC solver.  flow diag = self-check text (flow diag reset).  flow exit
```
- General order: add a part (its shape is where the fluid is) → flow new → flow add → flow sides → flow side n <kind> → flow inlet/moving → flow step add → flow quality → flow solve → show/line/chart/video.
- Mesh quality (orthogonal grid): aspect ratio ≤5 good, ≤20 caution (cells stretched along the flow in a constant-height passage or thin film: ≤50, ≤100); neighbour size ratio ≤1.3, ≤2; cells across a narrow passage ≥4, ≥2; grade poor = over 5 % poor cells. A line starting with ⚠ in the `flow solve` answer is a mesh warning: tell the user and offer a smaller `flow set h=` before trusting numbers. The Solve button asks first when the grade is poor.
- Check a solve with text, not the screen: flow hist (divmax) → flow balance (imbalance under ~1 %) → flow get / flow path at the places that matter.
- Limits: 2D planar only; sloped/curved sides become stair-steps; one moving-wall direction; no rotating zone or axisymmetry; ≤60,000 cells; in the knife/slot examples the boundary kinds are fixed (values can change).
- Screen: same buttons as structural analysis. Mesh side = parts, domain sets (flow dom), mesh size, generate, display. Analysis side = definition, wall/symmetry, moving wall, inlet, outlet/opening, steps, solver options (flow option), solve, export. Each window = a command above, or `SWFlow.open('setup|dom|mesh|def|bc|step|option|solve|result')`.
- Saving: the setup is saved with the Product as <Product>.<name>.Analysis_SW (type flow); result frames are not stored in it.
- Safety: nothing is sent outside; export and video download files to the user's PC.
