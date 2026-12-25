### sph — SPH impact / plasticity / fracture by text (owner: SPH·입자 모델 thread, solver starworks-cae-library MOD-023 swsph)
Solves solid SPH in the browser (swsph.wasm, no install). Model = solver input lines (.sph); each command adds or replaces a line (dx, tag, opt, run, `mat <id>` replace; shapes and walls add), `solve` runs, `write` saves.
```
sph example taylor|bar|spall          # copper Taylor rod (Abaqus benchmark), 1D bar impact, plate-impact spall
sph new
sph dx 0.4e-3                          # spacing; ≥ 8 particles across the thinnest part
sph mat 1 rho=8970 e=110e9 nu=0.3 sy=314e6 [hard=] [epsf=] [pcut=] [eos=mg c0= s= g0=]
sph cyl part=1 mat=1 r=3.2e-3 h=32.4e-3 v=0,0,-227      # axis z, base c=x,y,z
sph block part=2 mat=1 lo=x,y,z hi=x,y,z [v=]
sph from particle [part= mat= v=]      # particles from `particle … fill … export csv → particle run` (CAD solids, STL)
sph wall n=0,0,1 d=0 [sym]             # rigid frictionless plane (push only); sym = symmetry plane
sph opt h=1.3 cfl=0.3 av=1,2 as=0.3
sph run t=80e-6 [hist=200]
sph solve → sph info | get shortening|widening|max_ep|damaged | files | write [name=]
```
Method: cubic-spline SPH, Monaghan viscosity, Gray artificial stress, Jaumann + J2 (linear hardening), linear or Mie–Grüneisen EOS, failure by `epsf` (plastic strain) or `pcut` (spall tension) = particle keeps compression only. Two-stage midpoint time step.
Check before reporting: energy total vs start (`# energy`), two dx values, impact force from the momentum column (−dP/dt) in `{tag}_hist.tsv` (ghost wall force is low near corners).
Verification (library VERIFICATION.md): 1D bar impact force +1.0 %, contact time −0.9 %; Taylor copper rod shortening 12.52 mm / widening 5.54 mm (Abaqus 12.71–13.18 / 5.52–6.06); spall plane 2.05 mm vs 2.0 mm. CAD test cad-shell/fem/검수/x_sph.js.
Limits: constant h, planar walls only, no friction, same-material bodies stick, energy grows 8–9 % in the Taylor test, single core — big runs on the PC exe (`swsph case.sph outdir`).
