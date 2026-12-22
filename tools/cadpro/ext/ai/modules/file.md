### Files — open and export (module: file, owner: file-format thread)
Open: File > Open or drag-and-drop; an AI gives the file first with `CAD.useFiles({paths:[…]})`, then the next file dialog receives it. Read formats: Part_SW, Product_SW, Drawing_SW, STEP, IGES, STL, OBJ, PLY, OFF, **3MF**, GLB, CATIA, DXF, DWG, SVG, PDF.
Editing imported files (V233.84): an opened **closed** STL / OBJ / PLY / OFF / 3MF / STEP / IGES body counts as the PartBody solid — Pocket, Hole, Fillet, Chamfer, Shell, Draft etc. go straight onto it (flat triangles are merged into faces, cylinder facets act as one face/edge chain). Open (leaky) meshes are refused with the gap count; then fix the mesh first. After editing, Save STEP writes the edited result (mesh faces), not the original STEP text.
3MF reading: units become mm (micron/cm/inch/foot/m converted); colours from `basematerials` and `m:colorgroup` (each colour becomes its own body in a Part); slicer 3MF with several `.model` files (Bambu Studio, PrusaSlicer `p:path` components) are followed; support objects are skipped. **One build item → Part; two or more → Product** (one component per item, same object = same part, placement from the item transform). Slicer painting (paint_color / mmu_segmentation) and print settings are not read.
```
export 3mf                     # whole document → <name>.3mf (mm, colours, Product = one object per part + placement)
export 3mf Part2.1 Part3.1     # Product: only these components (a sub-product = everything inside it)
export 3mf Part2.1 own         # … placed with the first one at the origin
export stl | export stp        # same choices for STL / STEP
export native                  # .Part_SW / .Product_SW (history kept)
```
Korean alias: `내보내기 3mf`. The file goes to the browser download folder (or the remembered save folder); report the full path and file name to the user. The same choices are in File > Save As (3MF line) and the Product tree right-click "이것만 따로 저장 > 3MF". 3MF is a triangle mesh for 3D printing: history and exact curves are not in it — keep the .Part_SW/.Product_SW for editing.
