### EM static — electrostatics, DC current, magnetostatics (module: MOD-007 swem, owner: EM thread)
Rust solver `swem` 0.3.0 (port of the Fortran swx_em 0.1.0, same values to 8 digits; 0.3.0 adds conformal multi-body + better force). Same source runs in the CAD browser (emsolve.wasm), Windows, Linux, ARM. Lengths mm, everything else SI.

In the CAD (text commands, no windows):
```
analysis model 3d                 # EM needs a 3D solid tetra mesh (pad, not a surface extrude)
analysis type em
em type electrostatic             # | current | magnetostatic
material define DIEL E=1 epsr=4   # EM keys: epsr, econd (S/m), mur, br (T, magnetized +Z)
material apply DIEL all
fem size 1.5 / fem mesh
nsel s loc z 0 / cm GND / d GND volt=0      # fixed potential: electrode V, ground, far boundary, odd-symmetry cut
nsel s loc z 4 / cm TOP / d TOP volt=100
analysis solve                    # or: em solve  → text summary
em summary | get summary | get cap | get res | get energy | get bmax
prnsol volt|phi|e_em|h|d_em|j|b [sort] [top:N] · path x,y,z x,y,z n:21 b · get max bmag
em save all                       # input.inp, result.frd, result.vtk, summary.csv, nodes.csv, swem.log
em force <part>                   # force per part (2+ parts or air box)
```
Magnet + steel + air (conformal mesh, parts share interface nodes):
```
em type magnetostatic
analysis option conformal=1 air=30 airh=8   # air box = parts' box + 30 mm, air cells grow to 8 mm
material define MAG E=1 mur=1.05 br=1.2 / material define STEEL E=1 mur=1000
material apply MAG Part1 / material apply STEEL Part2
fem size 2 / fem mesh / analysis solve      # air box faces get phi=0 automatically
get summary                                 # force_E_<part>_z (N), mean_B_E_<part>
```
Result columns: volt (or phi), ex ey ez emag | hx hy hz hmag, dx dy dz dmag | jx jy jz jmag | bx by bz bmag (element values volume-averaged to nodes inside one material).
Summary: ES energy J, capacitance F, max_E, max_D; CURRENT joule_power W, resistance ohm, max_J; MS max_B T, max_H, max_B_<elset>, mean_B_<elset>; force_<elset>_x|y|z N.

Outside the CAD:
```
cargo build --release            # target/release/swem
swem model.inp outdir            # summary.csv, result.vtk, result.frd, nodes.csv, result.json, swem.log
```
Input (.inp, CalculiX style, INPUT.md): *EM, TYPE= · *NODE · *ELEMENT, TYPE=C3D4|C3D10 · *NSET · *ELSET · *EM MATERIAL, ELSET=, EPSR= SIGMA= MUR= BR= MX= MY= MZ= BH= · *BH TABLE, NAME= (H A/m, B T) · *POTENTIAL, NSET=, VALUE= · *EM FORCE, ELSET= · *EM MERGE, TOL=mm (merge coincident nodes) · *CONTROL, TOL= MAXIT= RELAX= CGTOL=.
Unpicked outer faces = natural condition (insulated / even symmetry). Magnets: mesh an air box ~10x the part.

Limits (tell the user): linear tetra (C3D10 midside = average); parts touch only with conformal=1 (no local refinement there yet; curved faces lose ~1 % volume at h = R/7); no coils or space charge; no eddy currents, 2D or axisymmetric (MOD-009 planned); no hysteresis or demagnetization knee.
Verified (VERIFICATION.md): coax capacitor 0.02–0.4 %, coax resistor 0.1 %, 1D nonlinear magnet circuit exact, parallel-plate force and magnet-steel attraction exact, two-hemisphere force 91.2 N vs 90.0 exact (1.3 %), magnet-on-steel action = reaction within 1 % at h 0.6, uniformly magnetized sphere B = 2/3 Br within 0.7 % (fine mesh).
