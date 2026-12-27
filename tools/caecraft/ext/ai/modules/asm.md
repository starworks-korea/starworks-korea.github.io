### Assembly — insert, place, constrain and check parts by text (module: asm, owner: assembly-commands thread)
Works in a Product (assembly) document; geometry and constraint solving run in the browser engine (WASM). Never drag with the mouse — every step below is a command. Scan meshes (STL/PLY parts) are moved and aligned the same way; mesh repair belongs to the mesh commands, scan best-fit and deviation to the scan commands.
Faces are written `<part>:<face>`: `top bottom left right front back` (= `zmax zmin xmin xmax ymin ymax`, the outermost plane facing that way), `xy yz zx` (the part's own reference planes), `cyl` `cyl2` … (cylinders, largest first), `face12` (number from `asm faces`), `near=x,y,z` (closest face). Part names: instance (`Part2.1`) or part number (`Part2`) when there is only one.
Commands:
```
asm list                      parts: origin, rotation (deg X→Y→Z), size, [fixed], (hidden)
asm faces Part2 [plane|cyl]   face numbers, centre, normal / axis + radius, area (assembly mm)
newpart enter                 new part inside the product, then sketch/pad it, then: back
asm insert file | url:https://… | <open Part name>   insert an existing STEP/STL/3MF/Part_SW …
asm move Part2 x:30 z:100     relative move (also: asm move Part2 30,0,100)
asm move Part2 to x:0 y:0 z:0 [rx:0 ry:0 rz:90]   absolute placement
asm rotate Part2 axis:z angle:90 [about:origin]   turn about the part centre
asm fix Part1                 fix the base part first (asm unfix Part1 to release)
asm contact Part1:top Part2:bottom      faces touch (opposite normals)
asm coincide Part1:cyl Part2:cyl        same axis (planes: same plane)
asm offset Part1:left Part2:left value:10      distance in mm
asm angle Part1:front Part2:front value:30     angle in degrees
asm quick Part1:top Part2:bottom        engine picks contact/coincidence/offset/angle
asm snap Part1:right Part2:left         move only, no constraint
asm cons                      constraints with values and met / NOT met
asm setcon Offset.3 value:15  change a value · asm delcon Offset.3 · asm update
asm measure Part1:top Part2:bottom      angle + distance between two faces
asm check                     fixed part, unconstrained parts, bounding-box overlaps
asm hide Part3 · asm show Part3 · asm show all
asm explode [coef:1.5] [name:Exploded]   new auto exploded scene (assembly itself is not moved)
asm explode list · on <scene> · off · auto · coef 2 · lines on|off · rename <scene> <new> · delete <scene>
asm explode move Part3 x:60 [z:20]  manual leg (repeat = bent leader line) · along:30 · reset Part3
```
Exploded scenes are saved with the Product and drawing views use them by scene name. While a scene is on, asm list shows scene positions and asm move is refused — use asm explode off first, or asm explode move for the scene.
Order: insert or newpart → `asm fix <base>` → rough `asm move` → constraints (the part of the SECOND face moves) → `asm cons` + `asm check` → report positions with `asm list`.
Also: `editpart <part>` / `back` (edit in place), `fixtogether A B`, `multi <part> count:N spacing:mm axis:x`, `subproduct`.
Limits: a fixed part cannot be moved; `top/left/…` need a plane facing exactly that way — after rotating use `asm faces` and `face<N>`; STL meshes have one face per triangle (pick by `near=` or number); `asm check` overlap is bounding boxes only, not true interference; `asm insert file` opens the browser file chooser (the user, or Claude in Chrome with CAD.useFiles, chooses the file). Say "not available" for anything not listed.
