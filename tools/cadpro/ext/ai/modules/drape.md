### drape — PCM / fabric hemisphere draping by text: fabric + mesh → deck → solve in the browser → shear angle, draw-in, picture (스타CAE 크래프트 only; owner: 블랭킹 화면 thread; solver starworks-cae-library MOD-021 swdyna `swdyna::drape` = the same code as the PC tool `swdrape`, DRAPE.md)
Runs in the browser (swdyna.wasm in a Web Worker, no install). Woven 6 mm mesh ≈ 1.5-2 min, 4 mm ≈ 15 min, 3 mm ≈ 40 min; the screen stays usable, a notice says when it is done. Before solving show `drape check` and ask "look first or solve now".
```
drape set fabric=woven mesh=6      # woven = one woven ply (MAT_234, locking 45°) · ud090 = two UD plies [0/90] with ply sliding. mesh 2-12 mm. optional time=0.1 (forming time s), friction=coulomb|film, temp=80 (°C, film), vreal=0.5 (real punch mm/s, film)
drape check                        # conditions, mesh, steps, verification state
drape solve [wait]                 # starts in a worker; without wait it returns at once. drape status · drape cancel
drape result                       # solver text as is + shear_max_deg, plies[{ply, angle, shear_max_deg, at_mm, drawin_edge_mm, drawin_corner_mm, rms_fishnet_deg}], energy_ratio, kinetic_pct, quality_ok, validated, status
drape show [ply=1|2] [view=iso|top] # shear-angle picture window (quarter mirrored to the full sheet), 0-45° colour scale
drape deck · drape write [name=]   # write: <name>.k, _shear.csv, _shear.vtk (point data shear_deg, ply), _drawin.csv, _rcforc.csv, _log.txt, _결과.md, _result.txt, _result.json
```
How to report (user card "스타캐드 화면 명령도 같이", 12/27): fixed shape only — hemisphere punch Ø100, depth 50, sheet 240×240, quarter symmetry, die opening R 55 (assumed). Woven single ply is verified (fishnet solution RMS 1.4-1.9°, 6 mm mesh max shear 33.1-33.5°; the public test 39° differs ~6° because die, sheet and material are assumed). ALWAYS label every UD [0/90] number "reference value before validation" (검증 전 참고값) — it changes with forming time. If quality_ok is false (energy ratio outside 1±0.02 or kinetic > 5 %), say so first and suggest `drape set time=0.2`. Shear near 45° (locking) = wrinkle risk.
Limits: one fixed hemisphere tool set, no own geometry yet; rigid tools; cell values can differ 1-2° between computers (wrinkle pattern is sensitive). On a PC the same thing: `swdrape <folder> --fabric woven --mesh 6` (starcad-mcp cae_solver).
