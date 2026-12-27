### 3D Scan — align a scan to the design, measure deviation, repair or rebuild the scan mesh (module: scan, owner: scan text-command thread)
Works on two components inside a Product (Assembly): the design (reference) and the scan (STL, PLY mesh or point cloud, OBJ). All calculation runs in the browser (Rust devcalc wasm in a Web Worker), so the page keeps responding. Long jobs show progress text. No buttons or windows are needed: everything below is a Command Terminal command and returns JSON or a short line.
Commands (key:value or key=value both work):
```
scan roles
scan ref <component> | scan use <component> | scan swap
scan align [auto|rough|feature [lock]|best [iters:50 samples:30000 keep:90 maxd:0]]
scan align move dx,dy,dz [rx,ry,rz] | scan align pairs sx,sy,sz>rx,ry,rz … (3+ pairs) | scan align undo | scan align reset
scan dev [min:-0.5 max:0.5 steps:0 maxd:0]
scan probe x,y,z
scan inspect [mean:3 band:3]
scan report | scan png | scan export
scan state
scan mesh info | scan mesh holes
scan mesh fill [id] [max:15] [mode:auto|flat|curved|smooth]
scan mesh clean [ratio:5]
scan mesh box x0,y0,z0 x1,y1,z1 | scan mesh keep x0,y0,z0 x1,y1,z1 | scan mesh sphere x,y,z r:5
scan mesh rect id:N [w: h: depth:2] | scan mesh undo
scan mesh apply | scan mesh new [name] | scan mesh reduce faces:200000 | scan mesh save stl|ply
scan mesh plane P1 x,y,z x,y,z x,y,z… | nodes:12,55,90 | box:x0,y0,z0,x1,y1,z1 | block:B1 | c:x,y,z n:nx,ny,nz | xy at:0 [flip] [frame:ref]
scan mesh block B1 x0,y0,z0 x1,y1,z1
scan mesh flatten P1 side:above|below|both band:2 [block:B1|box:…] (or all)
scan mesh align P1 to:xy|xz|yz|P2 [offset:0] [center] [flip] | scan mesh move dx,dy,dz [rx,ry,rz] [about:origin|P1|x,y,z]
scan planes [frac:0.01]
scan solid {"planes":[[nx,ny,nz,d],…],"pockets":[],"base":[],"rounds":[],"fillet":0}
```
Order: put both parts in a Product (File > Open, or `scan insert` = file dialog) → `scan roles` (roles are guessed from names: scan/스캔/fused/.ply = scan, design/설계/STEP = reference; fix with `scan ref`/`scan use`) → `scan align` (plane features → rough → best-fit) → `scan dev` → `scan inspect` → `scan report`.
Mesh repair (on the scan only): `scan mesh info` → `scan mesh clean` (stray pieces) → `scan mesh fill` → `scan mesh apply` (replaces the component mesh; the original file is untouched). `scan mesh new` and `scan mesh reduce` add a NEW component made from the scan at the same place. Rebuild: `scan planes` lists measured planes; `scan solid {}` builds a closed solid from them (or pass your own plane list) as a new component.
Plane work ("pick nodes, make a plane, fit the part above/below it or inside a block onto it"): `scan mesh plane P1 …` (least squares; 3+ given points set the normal by the right-hand rule 1→2→3, "above" = normal side) → `scan mesh flatten P1 side:above band:2` or `block:B1` → check with `scan mesh plane P2 block:B1` (rms) → `scan mesh undo` if wrong → `scan mesh apply`. `align`/`move` move the whole scan mesh (planes follow). Moving parts against each other in an assembly is `scan align`, not these.
Coordinates: align / dev / probe use the reference part frame; mesh box / sphere / keep use the scan file's own frame (see lo/hi in `scan mesh info`).
Signs: deviation + = scan outside the design (extra material), − = inside (missing). Pass rule: mean |dev| ≤ mean tolerance; band = share of points within ±band.
The same mesh-repair work is also offered under the MESH integrated-control entry (mesh …) when that module is present; the names there are listed in its own guide.
Reporting rule: say which result came from the scan (measured, rebuilt from scan planes) and which came from the design file. Never present a design file as a rebuilt scan. Do not upload customer scan files or results anywhere.
Limits (say so to the user): no smoothing yet; point clouds cannot be filled or reduced (use a mesh); `scan solid` makes flat-faced solids from planes (no free-form surfaces); datum 3-2-1 needs clicks on faces and has no text command yet.
