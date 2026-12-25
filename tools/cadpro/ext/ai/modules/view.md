### View — camera without the mouse (module: view, file ext/view/viewcmd.js, V233.119)
Do not take screenshots to check work. Every view command replies with the camera in text: centre (mm), yaw/pitch (°), distance, visible width × height at the centre (mm), view size (px), nearest named direction, and which world axes are screen right/up. For a picture in a report, save it with `shot` (a file in the result store / results folder) instead of a screenshot.
```
view                      # current camera as text (also: cam)
view iso | front | back | top | bottom | left | right [fit]
view yaw:30 pitch:20      # absolute angles (front = yaw -90 pitch 0, right = yaw 0, top = pitch ~88)
orbit yaw:15 pitch:-10    # turn from where it is (orbit 90 = yaw:90)
zoom in [N] | zoom out [N]   # ×1.25 per step (sketch/drawing: 2D zoom)
zoom 2 | zoom 0.5         # factor (2 = twice as close)
zoom width:200 | height:80   # show 200 mm across (at the centre)
zoom fit | fit            # everything
zoom Pad.1                # fit one shape (name from tree / measure items)
zoom box:x1,y1,z1,x2,y2,z2
pan x:50 y:-20            # move the view centre in screen mm (right/up +); px:N py:N in pixels
pan to:0,0,100 | focus 0,0,100   # centre on a point, distance kept
focus Pad.1 [fit]         # centre on a shape
cam set t:0,0,0 yaw:-45 pitch:30 dist:800 | width:300
cam save shot1 | cam load shot1 | cam list   # retake the same picture later
shot deflection_iso.png [w:1600] [fit]   # image file of the 3D/drawing view (labels included) → result list / result save
```
Display modes: `shade`, `edges`, `wire`; mesh lines: `mesh view`. Robot workbench has its own view (robot commands).
