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

## 뷰 큐브 (V233.163) / View cube
- 오른쪽 위 큐브: 사람은 끌어서 돌리고, 면·모서리·꼭짓점을 눌러 방향을 맞춤(꼭짓점 = 정확한 등각 35.264°). AI 는 누르지 말고 글로: `viewcube +x-y+z`(꼭짓점) · `viewcube +x+z`(모서리 45°) · `viewcube top` · `viewcube off|on`. 답에 yaw·pitch.
- Top-right cube: people drag it and click faces/edges/corners. AI uses text instead: `viewcube +x-y+z` (corner, true iso) · `viewcube +x+z` (edge, 45°) · `viewcube top` · `viewcube off|on`; replies with yaw/pitch.

## 한 화면 · 4화면 보기 (V233.164) / Single · four views
- 아래 막대 단추 둘: 한 화면(view_single)·4화면(view_quad). 4칸 = 왼쪽 위 상면 · 오른쪽 위 등각 · 왼쪽 아래 정면 · 오른쪽 아래 우측면(3각법). 칸을 누르면 그 칸이 고른 칸(파란 테두리) — 끌기 회전·찍기·뷰 큐브·view/orbit/viewcube 명령이 그 칸에만 듦. 돌림은 칸마다 따로, 확대·이동·맞춤은 네 칸 함께.
- 글로: `quad on` · `quad off` · `quad tl|tr|bl|br`(또는 1~4, top|iso|front|right) 칸 고르기 · `quad`(상태: 고른 칸·칸마다 방향 이름).
- Two buttons on the bottom bar: Single View and Four Views (top-left Top, top-right Iso, bottom-left Front, bottom-right Right). Click a cell to make it active (blue frame); orbit, picking, the view cube and view/orbit/viewcube commands then act on that cell only. Rotation is per cell; zoom/pan/fit are shared.
- By text: `quad on` · `quad off` · `quad tl|tr|bl|br` (or 1–4) · `quad` (status).
