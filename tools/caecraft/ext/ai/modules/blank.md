### blank — round blanking (punching) by text: sizes → 2D axisymmetric deck → solve in the browser → summary (owner: 스타캐드 블랭킹 연결 thread; solver starworks-cae-library MOD-021 swdyna `swdyna::blank` = the same code as the PC tool `swblank`, BLANK.md)
Runs in the browser (swdyna.wasm in a Web Worker, no install, same speed as the PC executable). The validated deck takes about 10-20 min (mesh=coarse ~7 min); the screen stays usable, a notice says when it is done. Before solving show `blank check` and ask "look first or solve now".
```
blank set t=0.5 die=16 cl=5        # thickness mm, die diameter mm, clearance % (one side, of t). optional sy=275 k=550 n=0.18 (Swift sigma = K(e0+ep)^n), e= nu= rho= dc=1.5 dty=NCL mesh=coarse|mid|fine stroke= mu= redge=
blank check                        # conditions, mesh, steps, "range in" or "range out: <why>"
blank solve [wait]                 # starts in a worker; without wait it returns at once. blank status · blank cancel
blank result                       # solver text as is + fmax_N, at_u_mm, rollover_mm, separated, u_separation, energy_err, reference_only{shear_zone_mm, fracture_zone_mm, burr_mm}, range, outside[]
blank hist [n=20] · blank deck · blank write [name=]   # write: <name>.k, _result.txt, _result.json, _hist.csv, _mesh.txt, _log.txt
blank read <2D.k>                  # solve any 2D form2d deck (ELFORM 13/14/15); forces and history only
```
How to report (user 12/27 "use blanking now, update when validated further"): give max punch force and rollover as they are; ALWAYS label shear (burnish) zone, fracture zone and burr "reference value, not validated" (검증 전 참고값) and do not recommend die clearances from them; if `range out`, say "outside the validated range" (검증 범위 밖) first — then force and rollover were never compared with tests either. Validated: TS275 0.5 mm, die Ø16, clearance 3-5 % (max force ±1 % over 8 repeats and mesh; burnish failed the 3 % test, MDPI JMMP 2025 9(12):391). Forces in hist are per radian in the solver; `blank result`/`blank hist` already show the full force (×2π).
Limits: 2D axisymmetric round holes only (no shapes, no 3D), rigid tools, punch at 1 m/s to 0.9 t, burnish scatters ±0.01-0.03 mm run to run. On a PC the same thing: `swblank <folder> --t 0.5 --die 16 --cl 5` (starcad-mcp cae_solver).
