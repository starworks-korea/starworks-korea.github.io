### Drafting — 2D drawings from the 3D model by text (module: draft, owner: drafting text-command thread)
Makes drawing views, centre lines, dimensions, balloons, BOM, frame + title block and DXF/PDF files. Runs in the browser engine (same commands as the Drafting buttons). Every sub-command starts with `draft`; it opens the Drafting workbench by itself.
Commands:
```
draft sources
draft front Part1
draft proj top
draft proj right
draft list
draft geom V1
draft centerline all
draft dim V1 overall
draft dim V2 dia all
draft frame A3 title:Housing no:SW-001 material:AL6061
draft export dxf pdf
```
- Views: `draft front [doc] [plane:xy|yz|zx or dir:front|top|right|left|back|bottom] [scope:<part>] [at:x,y] [scale:2:1]` · `draft iso` · `draft std [sides:top,right] [iso] [gap:30]` (front + neighbours at once) · `draft proj top|bottom|left|right [of:<view>] [gap:20]` · `draft section <view> h|v [at:<view coord>] [side:top|bottom|left|right]` · `draft detail <view> at:x,y|at:C1 r:5 [scale:2]` · `draft scale <view> 2:1` · `draft move <view> dx,dy [free]` · `draft delete <view>` · `draft hide <view>`.
- View names: V1, V2 … (from `draft list`), the shown name (정면도, 단면도 A-A) or front/top/right/left/iso. Without a view the last one used is taken.
- `draft geom <view>` lists L# lines, C# circles, A# arcs in view coordinates: the view box lower-left is 0,0, real mm (view scale removed). Points for dims: `L3.a` `L3.b` (ends) `L3.m` (middle) `C1` (centre) or `x,y`.
- Dims: `draft dim auto` · `draft dim <view> overall` · `draft dim <view> L3` (length; horizontal/vertical/aligned from the line) · `draft dim <view> h|v|aligned <pt> <pt>` · `draft dim <view> dia C1|all [horiz|vert] [ang:45]` (`horiz` = linear Ø across the circle) · `draft dim <view> rad A1` · `draft dim <view> angle L1 L2`. Options `off:` (paper mm from the view box, default 10, next ones stack outward), `side:top|bottom|left|right`.
- Symbols: `draft centerline all` (circles + hidden-line hole pairs) · `draft centerline <view> C1` · `draft centerline <view> L4 L6` (middle line) · `draft balloon auto [<view>]` · `draft bom` · `draft text "note" at:x,y [h:3.5]` (sheet mm).
- Frame/sheets/files: `draft frame [A0…A4] [en] [port] [title: no: material: author: company: date:]` (no paper = smallest that fits; warns if views stick out) · `draft sheet` · `draft sheet add <name>` · `draft sheet go N` · `draft update` · `draft undo` · `draft export dxf|pdf|svg|swd [name:] [paper:A3] [color]`.
Order: model → draft front → draft proj … → draft geom (read numbers) → draft centerline all → draft dim … → draft frame → draft balloon auto · draft bom (after the frame, so the BOM sits above the title block) → draft export.
Rules (Starworks): the sheet scale stays 1:1 (K only scales text/arrows); dimensions show one decimal; frame and title block are never drawn automatically — only by `draft frame`; front views must not be tilted (use plane:/dir:).
Limits: no GD&T / roughness / weld symbols by text yet (use the buttons); dims are placed outside the view box automatically — check overlaps with `draft list` and a screenshot; files go to the browser download folder; `draft undo` undoes one drawing step.
