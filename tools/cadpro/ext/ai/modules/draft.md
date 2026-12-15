### Drafting — 2D drawings from the 3D model by text (module: draft, owner: drafting text-command thread)
Views, centre lines, dimensions, GD&T/roughness/weld symbols, assembly and exploded views, balloons, BOM, frame + title block, DXF/PDF. Same engine as the Drafting buttons; `draft …` opens the workbench by itself.
Commands:
```
draft front Part1
draft proj top
draft geom V1
draft dim V1 overall
draft gdt V1 L2 flatness 0.05
draft exploded scene:분해.1
draft frame A3 title:Housing
draft export dxf pdf
```
- Views: `draft front [doc] [plane:xy|yz|zx or dir:front|top|right|left|back|bottom] [scope:<part>] [at:x,y] [scale:2:1]` · `draft iso` · `draft std [sides:top,right] [iso]` · `draft proj top|bottom|left|right [of:<view>]` · `draft section <view> h|v [at:]` · `draft detail <view> at:C1 r:5 [scale:2]` · `draft scale|move|delete|hide <view> …` · `draft list` · `draft sources`.
- View names: V1… (`draft list`), 정면도, or front/top/right/iso; default = last used.
- `draft geom <view>` lists L# lines, C# circles, A# arcs; view box lower-left is 0,0, real mm. Targets/points: `L3` `L3.a` `L3.b` `L3.m` `C1` or `x,y`.
- Dims: `draft dim auto` · `draft dim <view> overall` · `draft dim <view> L3` · `draft dim <view> h|v|aligned <pt> <pt>` · `draft dim <view> dia C1|all [horiz|vert]` · `draft dim <view> rad A1` · `draft dim <view> angle L1 L2` · options `off:` (paper mm), `side:`.
- Marks: `draft centerline all|<view> [C1|L4 L6]` · `draft balloon auto [<view>]` · `draft bom` · `draft text "note" at:x,y`.
- GD&T etc.: `draft gdt <view> <target> <kind> <tol> [dia] [datum:A,B] [row2:parallelism/0.02/A]` (kind: position flatness straightness circularity cylindricity parallelism perpendicularity angularity concentricity symmetry line_profile surface_profile runout total_runout) · `draft datum <view> <target> A` · `draft rough <view> <target> [Ra1.6] [any|no] [s2:grind]` · `draft weld <view> <target> [v] [s:a4_L50]` · `draft leader <view> <target> "M8 tap"`. Placed outside the view, away from other views, view titles and earlier marks; `at:x,y` (view coords) to force.
- Assembly (Product source): `draft assembly [Product1] [sides:top,right] [noiso] [noballoons] [nobom]` = std views + iso + balloons + BOM. Exploded: make the scene first in the Product tab with `asm explode` (scene 분해.1), then `draft exploded [scene:분해.1] [notrails] [noballoons] [nobom] [at:x,y] [scale:1:2]`. `draft scene <view> 분해.1|assembled` switches an existing view.
- Frame/files: `draft frame [A0…A4] [en] [port] [title: no: material: author:]` (no paper = smallest that fits) · `draft sheet [add <name>|go N]` · `draft update` · `draft undo` · `draft export dxf|pdf|svg|swd [name:] [paper:A3]`.
Order: model → front/proj (or assembly/exploded) → geom → centerline → dim → gdt/datum/rough → frame → balloon · bom → export.
Rules (Starworks): sheet scale 1:1 (K scales text only); one decimal; frame/title block only by `draft frame`; front views never tilted.
Limits: rough is drawn upward from the edge (use top/right edges); check overlaps with a screenshot; files go to the download folder.
