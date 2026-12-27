### Photo underlay — trace a photo on a plane (module: photo, owner: image-underlay thread)
Put a reference photo on XY / YZ / ZX or any made plane (Plane.1 offset or tilted; `photo planes` lists them), scale it to real size, then draw over it in a sketch on the same plane. Coordinates are that plane's sketch H,V in mm (XY: H=X V=Y · YZ: H=Y V=Z · ZX: H=Z V=X; a made plane: H = its u axis, V = n × u), `off` = distance along the normal. Photos stay on the user's computer (browser storage); never upload them.
```
photo add file:front.jpg plane:XY w:300   # or plane:Plane.1; no plane: = the open sketch's plane; no file: = the person picks one
photo planes                               # XY YZ ZX + made planes with origin o, normal n, H axis u
photo list                                 # JSON: id, plane, off, cx, cy, w, h, rot, op, px (image pixels)
photo set cx:0 cy:0 rot:0 op:0.5 off:0     # also w: h: dx: dy: drot: k:(scale) flip: show: plane:
photo match -75,0 75,0 0,0 300,0           # photo points A B (where they are now) -> targets A' B' = move+rotate+scale at once
photo calib -75,0 75,0 len:150             # make A-B exactly 150 mm (scaled about A)
photo pick match | pick calib len:150      # let the person click the points (targets snap to sketch points)
photo edit                                 # mouse: drag move, Shift+drag rotate, Alt+wheel scale, Esc done
photo hide | show | del [id:Photo.2] · photo save name · photo load file:name.Photo_SW
```
Typical: draw a line of known length in `sketch xy` (e.g. `line 0,0 300,0`), `exit`, then `photo match <photo end A> <photo end B> 0,0 300,0`; read photo ends from `photo list` (photo pixel u,v → plane: cx,cy ± w/2) or ask the person to `photo pick match`.
