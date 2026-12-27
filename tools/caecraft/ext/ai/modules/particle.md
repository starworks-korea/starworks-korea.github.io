### particle — SPH / DEM particle models by text (owner: SPH·입자 모델 thread, solver starworks-cae-library MOD-022 swpart)
Builds particle models in the browser (swpart.wasm, no install) and runs sphere DEM. No dialogs. Model = the solver input lines (.part); each command adds or replaces a line, `run` solves, `write` saves files, `read` reloads.
Three ways to make particles — pick by the job, no mesh is needed for 1 and 3:
1. Closed solid + lattice (SPH fluid/solid): `particle from part` (current CAD part/product surface) | `from stl <f>` | `box lo=x,y,z hi=x,y,z` | `sphere c= r=` | `cyl r= h=` → `fill lattice dx=<spacing> [fcc] [cellvol] [gap=]` or `fill relax dx= [iters=200]` (pushes particles even to the wall). = LS-DYNA *DEFINE_SPH_MESH_BOX/SURFACE.
2. Mesh elements → particles: `particle from inp <f.inp|f.k>` → `fill mesh n=3 [dem]` (C3D8 → n³, C3D4 → n(n+1)(n+2)/6, volume kept). = *DEFINE_DE_MESH_VOLUME, Abaqus element conversion.
3. Size distribution (DEM powder/electrode): `fill psd d50= d10= d90= [dmin= dmax=] phi=0.35` | `classes=5:0.2,8:0.3` (diameter:volume fraction) | `d=` (one size). Random fill jams at phi ≈ 0.30–0.38: densify with `dem press` or `dem settle`.
```
particle example sph|dem|sphere|electrode|binder       # ready models
particle new · particle text · particle remove <word>
particle export k [sph|dem] [pid=1] [rho=] [file=]   # LS-DYNA *NODE + *ELEMENT_SPH_VOLUME | *ELEMENT_DISCRETE_SPHERE (mass, inertia 0.4mr², radius)
particle export lammps|csv|pack|stl [rho=] [file=]
particle dem press model=tn p=19.82,42.71 vel=3 vpress=2 hset=180 [nrelax=25000] muside=0 [box=60 z0=330]   # old electrode calendering (Thornton–Ning), report peakN/finalN porosity
particle dem press … bond sb=1.35e5 sigc=3e4 [fb=0.24 st= tauc= sigy= lam=1]   # binder bonds (BPM, Potyondy–Cundall): form at end of rest, break in tension/shear, yield in compression; report `# bonds=` and broken per stage. Unbreakable bonds (sigc=0) spring the bed back — always give sigc. Electrode: lifts C1/C2 porosity 0.369/0.342 → 0.406/0.376 (tests 0.416/0.372)
particle dem const vel=5 steps=…   # constant-speed top plate (Hertz)
particle dem settle g=0,0,-9.81e-3 steps=…   # gravity settling inside the container surface
   DEM keys: e= nu= rest= mu= py= dt= gam= skin= xt= rho= tag= model=hertz|tn  (defaults = old NMC case, μm·μs·pg, pressure MPa in reports)
particle seed <n>                   # random seed (psd)
particle run                        # solve; answer lists particles, solid_volume, particle_volume_sum, nn_cv, phi_reached, files
particle info · particle get <key> · particle files · particle write [name=] · particle read <f.part>
```
Check before reporting: `particle_volume_sum` vs `solid_volume` (lattice keeps them equal unless `cellvol`), `nn_cv` (spacing spread, < 0.1 good), `phi_reached` vs phi asked, `skipped` (RSA jammed). Units: one consistent set (mm·t·s for SPH parts; μm·μs·pg for the electrode DEM).
Limits: no SPH solver yet (export to LS-DYNA); DEM = spheres, one material, binder bond values are fitted (assumption); `from part` needs a closed surface; big DEM runs (2,000 particles × 500 k steps ≈ 2–3 min native) are slow in the browser — use the library exe on PC for those (`swpart case.part outdir`).
Verification (library VERIFICATION.md): Hertz overlap 16.103 nm vs theory 16.106, Tsuji e = old Fortran, electrode C1–C4 porosity within 0.003 of the Fortran solver. CAD test cad-shell/fem/검수/x_particle.js 19/19.
