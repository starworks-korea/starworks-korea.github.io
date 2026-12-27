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
## Shell injection filling (no screen, solved in the browser by MOD-016 swshell wasm). Model = solver input lines (.shell)
```
flow shell example disk | plate                 # ready models; or: flow shell new
flow shell mesh rect l=100 w=20 nx=50 ny=4      # or mesh disk r= n= / cyl r= l= ang= / from fem / from inp <file.inp> (S3 S6 S4 S8)
flow shell thick 2 · region x 50 100 h=1        # mm
flow shell gate line x=0 q=10                   # cm3/s; gate x= y= z= q= | gate node=<id> q=
flow shell visc cross n=0.25 tau=3e4 d1=1e12 a1=27 a2=51.6 tstar=373.15 · melt t=230   # or newton eta= / power m= n=
flow shell solve → status, fill_time_s, p_gate_99pct_MPa (V/P switch), volume_error
flow shell get node=1 | at=50,10 · hist last=10 · list n=50 · write name=… · read <file>.shell
```
- Check: status filled, |volume_error| < 0.01. Limits: isothermal, flow-rate gates only, no vents/air traps, no cooling/packing/warpage.

## 1D flow (no screen, solved in the browser by MOD-014 swpipe wasm). The model = solver input lines; each command adds or replaces one line
```
flow pipe new                                  # pipe network, water 20 °C.  flow pipe fluid oil | fluid rho=870 mu=0.087
flow pipe node R h=50                          # fixed head m (or p=kPa with z=m).  flow pipe node A q=10 z=2   (q = demand OUT, L/s)
flow pipe pipe P1 R A L=300 D=200 eps=0.0015 K=0   # L m, D mm, roughness mm, minor loss K.  flow pipe valve V1 A B D=50 K=2 · flow pipe pump PU S M h0=30 qmax=20
flow pipe solve                                # → converged, node imbalance, loop head error + tables (head_m, p_kPa, Q_Ls, v_ms, Re, f, head_loss_m, regime)
flow pipe get P1 · flow pipe list links · flow pipe text · flow pipe remove P1 · flow pipe write name=net · flow pipe read net.pipe
flow gas new                                   # 1D Euler tube (SI), Sod shock tube by default
flow gas state left rho=1 u=0 p=100000 · flow gas tube L=2 n=800 · flow gas bc left wall right open · flow gas tend 0.002
flow gas solve                                 # → mass/energy conservation (+ L1 vs exact Riemann when both ends open)
flow gas get x=0.7 · flow gas path n=21 · flow gas write
```
- Limits: steady networks only (no water hammer); no check/pressure valves; gas tube constant area, no friction/heat, 1st order at shocks. Nothing is drawn in 3D yet.
- General order: add a part (its shape is where the fluid is) → flow new → flow add → flow sides → flow side n <kind> → flow inlet/moving → flow step add → flow quality → flow solve → show/line/chart/video.
- Mesh quality (orthogonal grid): aspect ratio ≤5 good, ≤20 caution (cells stretched along the flow in a constant-height passage or thin film: ≤50, ≤100); neighbour size ratio ≤1.3, ≤2; cells across a narrow passage ≥4, ≥2; grade poor = over 5 % poor cells. A line starting with ⚠ in the `flow solve` answer is a mesh warning: tell the user and offer a smaller `flow set h=` before trusting numbers. The Solve button asks first when the grade is poor.
- Check a solve with text, not the screen: flow hist (divmax) → flow balance (imbalance under ~1 %) → flow get / flow path at the places that matter.
- Axisymmetric (pipes, nozzles, drops): `flow axisym on` (part sections only). x = axis, y = radius ≥ 0 with the axis on section y = 0 (mark that side `symmetry`); inlet q is total mm³/s; hist columns liq_vol_mm3, q_probe1_m3s; balance in mm³/s. No swirl. `flow axisym off` = planar.
- Limits: 2D planar or axisymmetric; sloped/curved sides become stair-steps; one moving-wall direction; no rotating zone; ≤60,000 cells; in the knife/slot examples the boundary kinds are fixed (values can change).
- Screen: same buttons as structural analysis. Mesh side = parts, domain sets (flow dom), mesh size, generate, display. Analysis side = definition, wall/symmetry, moving wall, inlet, outlet/opening, steps, solver options (flow option), solve, export. Each window = a command above, or `SWFlow.open('setup|dom|mesh|def|bc|step|option|solve|result')`.
- Saving: the setup is saved with the Product as <Product>.<name>.Analysis_SW (type flow); result frames are not stored in it.
- Safety: nothing is sent outside; export and video download files to the user's PC.
