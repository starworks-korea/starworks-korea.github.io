### nonlinear — contact, tie, rigid dies, element kill/erosion, controls, 2D remesh, per-increment results (167, owner: nonlinear & contact thread)
Text only. `analysis type nonlinear` + run where = browser → the Rust solver swnl.wasm (cae-library MOD-013 0.2) solves it in a worker. Solid (C3D4/C3D10) and 2D meshes; shells → My PC CalculiX. Names = part names (`Part1` for "Part1 (Part1.1)") or node sets from `cm` (faces whose corner nodes are all in the set).
```
analysis type nonlinear
analysis option nlgeom=on plastic=on hard=1000 inc=0.1 incmax=0.25 nmax=200
nl tie GLUE slave:IF3 master:IF2              # *TIE: slave surface nodes glued to master faces (tol: auto 0.5·h)
nl contact PAIR slave:IF3 master:IF2 mu:0.2   # *CONTACT PAIR node-to-surface, penalty kn auto 100·G/h (kn:), stick
nl rigid plane DIE slave:TOP p:0,0,10 n:0,0,-1 d:0,0,-2 fric:0.1   # rigid die, n points to the body, d = motion in step 1 (fric: μ | stick | m0.3 shear)
nl rigid cyl ROLL slave:Part1 p:0,0,0 a:0,1,0 r:50 side:1 d:0,0,-5
nl move DIE step:2 d:0,0,3                    # die motion in step 2 (steps: step add …)
nl erosion peeq:0.5 [mises:600]               # delete elements past the limit during the solve (nl removed)
nl controls maxit:40 rtol:1e-5 solver:lu fbar:on
nl remesh h:1 [minj:0.3 maxang:160 max:5]     # 2D quads/tris and 3D tets (C3D4/C3D10): stop when distorted → remesh (3D: outer surface → femmesh) → map state (F0, be, PEEQ) → continue. 3D: one body + rigid dies (no part-to-part tie/contact); killed elements are dropped
nl list · nl delete DIE · nl delete all
analysis solve
nl status        # state, reason, per-step table: umax, Mises, PEEQ, ie, we, wc, bal, contact nodes, removed
nl hist umax ie minJ ncont nkilled   # per increment (columns: step,inc,time,dt,iter,umax,mises_max,peeq_max,minJ,maxAR,ncont,nkilled,ie,we,wc,bal)
nl node 614      # one node per increment: ux uy uz usum mises peeq
nl contact · nl quality · nl removed · nl files · nl log
energy           # steps thread command: ie vs we (we = loads + die/contact work)
set 3 → prnsol / get max usum   # any increment as a result stage
```
Steps: load off (`step 2 off F1`), element kill (`step 3 ekill sel`) and re-add (`ealive`) come from the steps module; swnl keeps the deformed state across steps (killed then re-added elements start stress-free). Result files (nl_result.frd, nl_hist.csv, nl_energy.csv, nl_restart.inp, nl_state.swx, …) are in the result store (`result list`, `result read nl_hist.csv`). The same .inp runs in CalculiX for tie/contact/steps; `**SW` lines (rigid dies, erosion) are comments there. Checked: tie vs CalculiX 0.0005 %, contact mean interface uz −0.06 %, rigid die vs prescribed displacement 0.16 % (검수/x_fem_nl.js).
