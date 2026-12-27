### Vibration — modal and harmonic response (module: modal, owner: vibration thread)
Both run in the browser (Rust solver femsolve) on the same FEM model as `fem` (parts, mesh, material with density, fixed faces). Analysis type: `analysis type modal` or `analysis type harmonic`.

**Modal** — natural frequencies and mode shapes. You choose how many modes; supports are optional (no `fem fix` = free–free, first 6 modes are rigid, 0 Hz). Loads are ignored.
```
fem add; fem material steel; fem mesh
fem fix xmin            # optional
fem modal 6             # first 6 natural frequencies (Hz); each mode = one result step
fem play deform         # animate the mode picked in the Results window; fem stop
```
result: `modal.freq_Hz`, `modal.meff_xyz`, `modal.sturm` (1 = no missed mode), `modal.dof`.

**Harmonic response** — steady response to a sinusoidal excitation over a frequency range (mode superposition, like ANSYS Harmonic Response). Needs an excitation: `fem force` / `fem pressure` (amplitude), or base shaking `base=x|y|z acc=<mm/s²>` (9810 = 1 G) with at least one `fem fix`.
```
fem fix xmin
fem force xmax fz=-10
fem harmonic fmin=10 fmax=3000 points=200 zeta=0.02 modes=10   # all optional; fmax default = 0.8 × the highest solved mode
fem response at=100,25,10 dir=z kind=u    # node nearest to x,y,z (or node=N); dir x|y|z|mag; kind u|v|a; add csv for the table
fem shape f=1655.8      # deformation amplitude at that frequency as a result (then fem play deform)
```
`fem harmonic` opens the response window: amplitude and phase graphs for one node, peaks, natural frequencies as dashed lines. The user can press "3D 에서 절점 찍기" and click the mesh to change the node. Changing node, range, points or damping does not solve again.
result: `harmonic.natural_Hz`, `harmonic.peaks` [{f_Hz, amp}], `harmonic.node`, `harmonic.zeta`; `response.peaks`, `response.csv`.
Check before reporting: peaks sit at natural frequencies; far below the first one the amplitude equals the static deflection; at resonance it is about 1/(2·zeta) times that.
Saving the Product stores type "modal" (model.modal.n) or "frf" (model.frf f1 f2 np damp out) in the same FEM analysis file.
Limits: solids and flat 2D only (no shell bending, no beams); one constant damping ratio; all loads in phase; couplings and contact ignored; about 20 000 DOF in ~10 s; include enough modes (highest mode ≥ 1.5 × fmax, else a warning). Rayleigh damping, bigger models and the reference solver: library module MOD-006 `swx_modal`.
