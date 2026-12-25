### post — result viewing as text: threshold, iso-surface, cut plane, volume/surface values, symmetry/axisymmetric/cyclic expansion (165, owner: result-viewing thread)
**Do not look at the screen to read results.** Every command answers with numbers (count, volume, area, average, min, max and where). Names follow Fluent / ParaView / APDL; they do not clash with `nsel prnsol get path post` (apdl module). Works on any solved result in the FEM container (structure, modal, flow, EM). Values use element shape functions inside the element (corner nodes, linear), not the nearest node.

```
fields                              # value names in the current result + ranges + post mesh  → pick names from here
thresh mises > 235                  # elements whose mean value is in range (Fluent iso-clip / ParaView Threshold) → t1: count, volume, mass, max @ x,y,z, centroid
thresh VOF >= 0.5 rho:1e-6 name:liq # two-phase liquid volume and mass  (rho in your unit, e.g. t/mm³ or kg/mm³)
vint mises in:t1                    # volume integral / average / min / max inside t1 (Fluent volume-integrals)
iso uz -0.1,-0.2                    # iso-surfaces (iso-lines on shells/2D) → area, average
slice x=500 color:mises             # cut plane → area, avg/min/max; with ux uy uz also ∫u·n dA (flow rate)
slice p 0,0,0 n 1,1,0               # any plane
sint s1 uz                          # other value on a surface made by iso/slice (Fluent surface-integrals)
expand mirror yz                    # view-only mirror about x=0 (twice for 1/4 model). at:<value> moves the plane
expand axis y deg:360 n:72          # 2D axisymmetric (x = radius, y = axis) revolved into 3D
expand cyclic z n:12 c:0,0,0        # 12 sectors about z through c
vint x full                         # full = multiply by the expansion (mirror ×2, cyclic ×n, axisymmetric 2πr)
expand list | expand off            # thresh list | thresh off [name]
postsave view1                      # all post commands of this session → view1.swpost (result store / work folder)
postread view1                      # replay on another result / step → compare cases
postout t1                          # CSV: thresh = element ids, iso/slice = x,y,z,value
```
- `path` (apdl module) uses the same in-element interpolation when this module is loaded.
- Expansion is drawing only: values, mesh and `prnsol` stay those of the solved part. Component colours (ux…) are not sign-flipped on mirrored copies.
- thresh keeps an element when the mean of its corner values is in range (no cutting); volume is therefore within one element layer of the exact iso-volume.
- Not yet: particles/streamlines (`seed stream ptrack`, step 2), mirrored component sign flip, `expand auto`.
