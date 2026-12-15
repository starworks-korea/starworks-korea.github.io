### Modal — natural frequencies and mode shapes (module: modal, owner: vibration thread)
Vibration basics run in the browser (built-in Rust solver femsolve, `*FREQUENCY` step). It uses the same FEM model as `fem` (parts, mesh, material, fixed faces); loads are ignored. With no `fem fix` the part is free–free and the first 6 modes are rigid (0 Hz).
```
fem add
fem material steel      # density is taken from the material (steel 7.85e-9, al 2.7e-9 t/mm³ …)
fem mesh
fem fix xmin            # optional: clamp; leave out for a free–free part
fem modal 6             # first 6 natural frequencies (Hz); each mode becomes one result step
fem play deform         # animate the mode shown in the Results window (pick mode 1, 2, … there); fem stop
fem video gif           # record the mode shape like any result
```
Order: add → material → mesh → (fix) → modal → play/video. Saving the Product stores it as the same FEM analysis file (<Product>.FEM1.Analysis_SW) with type "modal" and model.modal.n; `fem solve` switches it back to type "static".
result: the command returns `modal.freq_Hz`, `modal.meff_xyz` (effective-mass ratio per mode, x y z), `modal.sturm` (1 = Sturm check passed, no missed mode), `modal.dof`.
Limits: solids and flat 2D only (no shell bending, no beams); couplings and contact are ignored; one browser thread, about 20 000 DOF in ~10 s. Frequency response (harmonic forcing, base shaking), bigger models and the reference solver are in the library module MOD-006 `swx_modal` (Fortran, PC or rented server) — say so to the user when they need those.
