### Two programs — Star CAD Craft (CAD) and Star CAE Craft (CAE) (module: apps, owner: CAD/CAE split thread, 184)
One homepage, two programs on the same 3D engine. Check which one this page is before you plan the work:
```
app                 # {"app":"cad"|"cae", name, version, other:{app,name,url}, received}
```
- **Star CAD Craft (스타캐드 크래프트, tools/cadpro)** — sketch, part, GSD, SubD, assembly, drafting, measure, 3D scan, robot/CAM, files, MCP. No analysis files are loaded here. Analysis commands (fem, analysis, mesh make, nsel…, blank, flow, therm, post…) answer with a notice that they belong to Star CAE Craft — they do NOT run.
- **Star CAE Craft (스타CAE 크래프트, tools/caecraft)** — everything above for viewing/editing geometry plus mesh, analysis (structural, nonlinear, thermal, flow, EM, blanking…), result viewing and the analysis commands. Its version is separate (CAE-x.y.z).
Move the current shape between them (same browser, nothing is uploaded):
```
cae send            # in CAD: pack the active document into one .Product_SW/.Part_SW and open it in Star CAE Craft (new tab)
cae open | cae url  # open Star CAE Craft empty / print its URL
cad send | cad open # the same from CAE back to CAD
```
After `cae send`, continue in the new tab (with MCP: `cad_window` list → use the new window). External AI via MCP works on both pages; `cae_solver` (PC solvers) is unchanged.
