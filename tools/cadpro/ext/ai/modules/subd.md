### SubD — box modeling by text (module: subd, owner: SubD thread)
SubD (pull a box into a smooth shape, Blender-style) is fully controllable without looking at the screen. Numbers start at 1 (vertex 1…N, face 1…M); an edge is written vertex-vertex (`3-7`, a point on it `3-7@0.25`). Every command that changes the shape answers with the new vertex/edge/face count, closed or open, bounds, and what is selected — read that instead of a screenshot. Selection works like `nsel`: `s` new · `r` reselect · `a` add · `u` remove · `all` · `none`.
```
new part                         # SubD lives in a Part
subd new cube size:40            # cylinder | sphere | plane | torus
subd info                        # counts, bounds, level, mirror, faces by direction
subd list v                      # id x y z  (list e = edges with length, list f = faces with center/normal; add sel = only selected)
subd sel f s top                 # top|bottom|left|right|front|back = outermost faces that way; dir +z = all facing +z
subd sel v s where z>20 x<=0     # also: id 1-4,7 · loc z 20 [max] · box x0,y0,z0 x1,y1,z1 · near x,y,z n:3 · loop 3-7
subd sel v r where x>0           # narrow; ref:5 sets the reference vertex for align
subd extrude 15                  # selected faces along their normal; inset 2 [each]; bevel 2 seg:2 (edges)
subd move 5,0,0                  # to x,y,z (median to a point) · scale 0.5 | 0.5,0.5,1 · rotate z 30 [about:x,y,z] [prop:r]
subd align x ref:9               # set X of all selected vertices = X of vertex 9; also ref:min|max|mid or a number
subd loopcut 1-5 n:3             # cut 3 even rings across edge 1-5 (one ring: at:0.3)
subd subdiv                      # selected faces -> 4 each (times:2)
subd knife 1-2@0.5 3-4@0.5       # split a face between points on its edges (or vertex ids)
subd crease 1                    # selected edges sharp (0 = smooth again); delete · fill · merge
subd mirror x on                 # keep the +X half; edits reflect to -X (off = make both halves real)
subd level 3                     # smoothness 0-4
subd write cup                   # cage -> cup.obj (OBJ: v/f lines + "# sd level|mirror|crease"); result read cup.obj
subd read cup.obj [new]          # load an (edited) OBJ back into this SubD, or as a new SubD
subd done                        # leave SubD edit (subd edit SubD.1 to go back)
```
