### Modeling — Sketch, Part Design and GSD by text (module: modeling, owner: sketch/part/GSD command thread)
Everything the Sketch, Part Design and GSD toolbars do has a command here — do not fill dialogs with the mouse. Sketch elements are named by a point ON them (x,y in sketch mm); `skinfo` lists every element (G#), curve (K#) and dimension (D#) with coordinates. Tree names (Sketch.1, Pad.1, Point.2 …) come from `tree`; put names with spaces in quotes. Value names may hold digits (l1:1000, a1:90, t1, dir1). A value name the command does not use is an ERR, not a silent default: fix the name (see `help <cmd>` / `gsd fields <name>`), `undo` anything the ERR says was made, run again.
```
sketch xy                      # or yz | zx | Plane.1
rect 0,0 80,40                 # line, circle 20,20 r:5, profile 0,0 60,0 60,30 close
arc 100,0 110,0 100,10         # center start end · arc3 start end through · circle3
ellipse 0,0 20,0 0,8           # spline 0,0 10,8 20,0 [closed] · hexagon c v · crect c corner
slot 0,0 30,0 r:5              # point 5,5 [fix] · axis 0,-10 0,50 (revolve axis)
dim 40,0 value:80              # length / distance (2 points) / circle; dim D3 value:25
con h 40,0                     # fix h v coincidence distance length radius angle midpoint
                               # parallel perpendicular tangent concentric equal symmetry
fillet 80,20 60,40 r:4         # in a sketch = Corner of two lines; chamfer 0,0 size:3
trim 30,0 20,10                # two lines, clicked sides stay; trim quick 15,0
mirror 20,25 axis:-20,0        # elements at points, axis line; add move = Symmetry
offset 100,100 dist:2          # toward the point; sel:x,y;x,y limits it
move 0,0 0,10 sel:20,25        # rotate c ref to sel:… · scale c ref new sel:…
project all                    # 3D edges on the plane; project x,y one edge
construction 20,25             # autocon · break x,y x,y · skinfo
exit
pad length:20                  # pocket depth:5 | through · hole d:6 depth:10 x:10 y:5
shaft angle:360                # groove angle:360; axis = sketch axis line (or axis:x|y|z)
rib center:Sketch.2            # slot center:Sketch.2 (outside a sketch)
pattern rect nx:3 sx:20 objects:Pocket.1     # pattern circ count:6 axis:z objects:Hole.1
mirror plane:yz                # stiffener t:3 · split cutter:xy [other]
bool remove tool:Body.2        # add | remove | intersect | assemble
pd thin_pad length:12 t1:1.5   # any Part dialog by name: pd list · pd fields shaft
point 0,0,0                    # 3D point; line3d Point.1 Point.2; plane xy offset:15
extrude Sketch.1 l1:30         # revolve Sketch.1 a1:360 ax:z · fill Sketch.3
helix pt:Point.1 axis:Line.1 pitch:5 height:30
sweep profile:Sketch.2 guide:Helix.1          # spring = circle + helix
loft secs:Sketch.3,Sketch.4    # join els:Fill.1,Extrude.1 · offset surf:Extrude.1 offset:3
split elem:Extrude.1 cut:Plane.1 [other|both] # other = keep the opposite side; trim s1:… s2:… · projection · intersection
sphere c:0,0,0 radius:10       # cylinder c:0,0,0 radius:8 height:20 · boundary · blend
gsd fields sweep               # every GSD dialog: gsd list · gsd <name> key:value …
```
Order: sketch → shapes → dim/con → exit → pad/pocket/shaft → hole/fillet/pattern; GSD needs points/sketches first. `pd fields X` and `gsd fields X` show each value name and its default; anything not given keeps the dialog default.
result: each command answers OK with the engine message and the new tree names (e.g. Shaft.1), or ERR with the reason; check with `skinfo` and `tree`.
Limits: commands that need a 3D face or edge clicked (Thread/Tap, Draft, Thickness, Remove Face, edge-picked fillets, face sketch support) are not by text yet — say so and ask the user to click the face, then run the dialog command; whole-body `fillet r:3` / `chamfer size:2` do work.
