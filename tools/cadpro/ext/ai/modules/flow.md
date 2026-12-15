### Flow — coating-flow analysis screen (module: flow, owner: Flow UI thread)
2D section flow (knife coating, slot die; resin + air, moving web). The case is prepared, **solved inside the browser** (Rust/wasm port of swx_flow2d, in a Worker; nothing to install) and shown here. About 6 s of computing per 1 ms of flow time on the coarse mesh; one step reaches steady state in about 10–15 ms. Six buttons only (Setup, Boundary, Steps, Solve, Results, Exit) — everything else is these text commands. Boundary colors: inlet green, outlet red, opening cyan, wall grey, moving/rotating wall purple, symmetry yellow.
```
flow example knife                # one-shot demo: sets up knife coating (3 steps) and plays a pre-solved result — use this to show the whole flow
flow new knife                    # knife | slot — opens the Flow workbench, builds the section and its boundaries
flow set G=0.2 resin=vinylester T=25 mesh=L1   # section sizes in mm (knife: G Lk Lpool Ldown Ytop; slot: G hs Ls Lup Ldn Aup Fdn Hair), mesh=0.7|1|1.5 (coarse default|normal|fine)
flow inlet h=50                   # knife: resin head mm.  slot: flow inlet q=20  (mm²/s per unit width)
flow moving u=5                   # web speed m/min (moving wall)
flow rotate rpm=30 d=100          # the same wall as a roll: surface speed = π·d·rpm
flow wall theta=45                # contact angle °
flow step add start t=0.004 u=5 first     # steps before solving: end time s, values that change in that step
flow step add accel t=0.008 u=10 ramp     # ramp = change gradually during the step (also q= h= temp=)
flow step add steady t=0.012
flow solve                        # solves in the browser and waits; frames appear while it runs. flow solve bg = start and return, flow solve status, flow solve stop
flow export                       # optional: saves <name>.flw for the PC solver swx_flow2d
flow info                         # cells, boundaries and their values
flow diag                         # self-check (icons, coatflow.wasm, camera, last error, the step where the page froze last time) — report this text to the developer; flow diag reset clears the safe-skip
flow result                       # frames, time range, flow through each Line
flow show color=u stream=14       # color=u|alpha|p|mu, stream=N|off (streamlines), vector=on|off
flow show mesh=on bnd=off         # mesh lines / boundary symbols over the result; "flow show next" cycles boundaries → mesh+boundaries → mesh → result only (same as the [보기] button on the bottom playback bar)
flow line 0.5,0 0.5,1.2           # a line across the flow (mm) → flow rate mm²/s, mean speed, wet thickness
flow chart                        # flow rate and film thickness against time, with step marks
flow time 0.008                   # jump to the frame nearest that time
flow play speed=2                 # flow stop.  While it plays, the view can be turned and zoomed
flow view save side               # remember the current viewpoint; flow view list
flow video mp4 view=side zoom=1.5 # MP4 (default) or gif, fps=10; uses that viewpoint only, so every re-run gives the same shot
flow exit
```
- Order: new → set/inlet/moving/wall → step add … → solve → show/line/chart → video.
- Limits: the boundary kind at each place is fixed by the section type (values can be changed); symmetry, axisymmetric and periodic are not available yet; rotation = a rolling wall only (no rotating zone); results are viewing only — use the .vtk files in ParaView for sections and probes.
- Safety: nothing is sent outside; `flow export` and `flow video` download files to the user's PC.
