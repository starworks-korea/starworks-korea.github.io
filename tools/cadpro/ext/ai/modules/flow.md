### Flow — 2D flow analysis (module: flow, owner: Flow UI thread)
2D section flow, resin + air, solved **inside the browser** (wasm Worker, nothing to install). General model = fluid region from assembly parts; knife/slot coating are ready-made examples.
```
flow new                      # GENERAL (default): fluid region from parts, cut by a plane
flow parts                    # list components.  flow add Channel = its shape is FLUID (outline = walls); flow add Block wall = obstacle; flow add all; flow remove <part>
flow plane xy off=0           # cutting plane xy|yz|zx, offset mm
flow set h=0.15 fill=full     # cell size mm (0 = auto), fill=full|empty; resin=vinylester T=25
flow sides                    # numbered sides (all start as wall)
flow side 2 inlet             # wall|moving|inlet|pinlet|outlet|opening|symmetry
flow example knife            # instant demo with a pre-solved result
flow new knife                # example case knife|slot;  flow set G=0.2 mesh=0.7|1|1.5 (knife: G Lk Lpool Ldown Ytop; slot: G hs Ls Lup Ldn Aup Fdn Hair)
flow inlet q=20               # flow rate mm²/s per unit width, or h=50 (resin head mm)
flow moving u=5               # wall speed m/min;  flow rotate rpm=30 d=100 (roll surface)
flow wall theta=45            # contact angle °
flow step add start t=0.004 u=5      # steps: end time s + values (u= q= h= temp=), "ramp" = change gradually; flow step clear
flow quality                  # (= flow mesh) cell size, aspect ratio, neighbour size ratio, cells across the narrowest passage, good/caution/poor share; switches to quality colours. flow show quality=on|off
flow solve                    # solve and wait; flow solve bg | status | stop
flow info                     # mesh quality, cells, boundaries.  flow result = frames, flow through each Line
flow show color=u stream=14   # color=u|alpha|p|mu, stream=N|off, vector=on|off, mesh=on|off, bnd=on|off; "flow show next" = the bottom [보기] button
flow line 0.5,0 0.5,1.2       # line (mm) → flow rate, mean speed, wet thickness.  flow chart = against time
flow time 0.008               # nearest frame.  flow play speed=2 · flow stop
flow view save side           # viewpoint; flow video mp4 view=side zoom=1.5 (or gif, fps=10)
flow export                   # optional .flw/.fdom for the PC solver.  flow diag = self-check text (flow diag reset).  flow exit
```
- General order: add a part (its shape is where the fluid is) → flow new → flow add → flow sides → flow side n <kind> → flow inlet/moving → flow step add → flow quality → flow solve → show/line/chart/video. The user can also drag a part onto Flow.1 and click a side in 3D.
- Mesh quality (orthogonal grid): aspect ratio ≤5 good, ≤20 caution (cells stretched along the flow in a constant-height passage or thin film: ≤50, ≤100); neighbour size ratio ≤1.3, ≤2; cells across a narrow passage ≥4, ≥2; grade poor = over 5 % poor cells. A line starting with ⚠ in the `flow solve` answer is a mesh warning: tell the user and offer a smaller `flow set h=` before trusting numbers. The Solve button asks first when the grade is poor.
- Limits: 2D planar only; sloped/curved sides become stair-steps; one moving-wall direction; no rotating zone or axisymmetry; ≤60,000 cells; in the knife/slot examples the boundary kinds are fixed (values can change).
- Screen: the Flow toolbar uses the same buttons and groups as structural analysis (MESH: bring parts, domain sets, mesh size, generate, display · Conditions: definition, fixed = wall/symmetry, velocity = moving wall, flow rate = inlet, pressure = outlet/opening, steps, solve, export); each opens the flow window. `SWFlow.view('quality')` / `mesh view` also switch the view.
- Saving: the setup is saved with the Product as <Product>.<name>.Analysis_SW (type flow); result frames are not stored in it.
- Safety: nothing is sent outside; export and video download files to the user's PC.
