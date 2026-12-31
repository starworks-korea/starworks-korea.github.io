### flow rtm — RTM / vacuum infusion resin filling by text (owner: 수지 채움 RTM·인퓨전 thread, solver starworks-cae-library MOD-020 swrtm 0.11.0)
Runs in the browser (swrtm.wasm, no install, no dialogs). Model = the solver's .rtm lines; each command adds or replaces a line, `write` saves files, `read` reloads. Before solving, show the lines (`flow rtm text`) and ask "look first or solve now". Pressures are bar ABSOLUTE (atmosphere 1, vacuum vent 0.05).
```
flow rtm example plate|disk|infusion|cure|bag|thick|postfill|race|rtm6|heat|carbon
flow rtm new [empty] · flow rtm text · flow rtm remove <word…> · flow rtm solve · flow rtm judge
flow rtm mesh rect l= w= nx= ny= | disk r= n= · from fem | from inp <f.inp> · thick <mm> · vf <0..1>
flow rtm perm k1=<m2> k2= ang= | ka1= kb1= ka2= kb2= (mm2, K = KA·exp(KB·Vf)) · resin mu=<Pa.s>
flow rtm inlet line x=0 p=3 | inlet x= y= r= p= | q=<cm3/s> · vent line x= p=1 | vent x= y= r= p=0.05
flow rtm race y 195 200 gap=0.3          # edge gap between preform and mold: resin races along it, may trap a dry spot
flow rtm try corner: vent x=400 y=0 r=1 p=1      # extra case; same first word replaces base lines, several lines as [a; b] or a | b (SW.run splits on ";"), "-medium" drops a line
flow rtm void card=CAUSSE2018-TG15N-VE      # void risk: front speed + Ca* = mu v/(gamma cos theta); share inside the low-void speed window, slow (macro voids) / fast (micro voids); try ★ uses it. Cards: CAUSSE2018-TG15N-VE, LECLERC2007-ROVIPLY-VE, ALMAZAN2018-UDGLASS-UP — valid ONLY for that fabric/resin; otherwise void ca=lo,hi gamma= theta= or void v=lo,hi (mm/s) from the user's own tests
flow rtm cure card=RES-HEXCEL-RTM6 | RES-OLIN-AIRSTONE-780E | RES-HEXION-EPIKOTE-50475 | RES-GURIT-PRIME130-FAST | cure A1= E1= … AMU= EMU= AGEL=
flow rtm temp mold=180 | temp mold=80 ramp=2 max=180 (C/min) | temp file=<swtherm _field.csv>
flow rtm heat kz=0.6 [kx=] [tres=80] [hr=] [adv=on|off] [bottom=fixed top=insulated]   # temperature with the fill (needs cure)
flow rtm hold 3600                        # cure after fill (after postfill if present), no flow
flow rtm bag p=1 [card=COMPACT-GLASS-NCF-444-WET] · medium h= k= phi= x 0 750 · postfill inlet=closed · solid layers=8
flow rtm get at=x,y[,z] | node=<id> · list [n=] · hist [last=] · write [name=]
```
Answer keys (solve): filled, trust ok|check|bad, fill_time_s, dry_spots, gel_time_s, fill_to_gel, tries [{name, status, fill_time_s, dry_spots, dry_frac}], best (★ case), heat, T_end_min/max_C, hold_s, gel_first_s, gel_all_s, T_peak_C, time_peak_s, ramp_C_min, postfill t_eq_s, lead_lag_*. The Korean verdict (`judge`) explains each warning; quote it to the user.
Typical flows: (1) placement study: example race → solve → read the try table, ★ = fewest dry spots then fastest. (2) RTM6 aerospace RTM: example rtm6 (180 C isothermal + 80→180 ramp try) → compare fill_time_s with gel_time_s (fill_to_gel < 1). (3) Thick part with cold resin and exotherm: example heat (20 mm, 80 C resin into 160 C mold, 1 h hold) → T_peak_C, gel_first_s. (5) Fill speed for low voids: example void (Causse 2018 plate, 0.5/1/2 v_opt) → result.void.frac_ok and tries[].void_ok_frac, ★ = v_opt. Say which card and that it fits only that fabric/resin. (4) Commercial infusion end to end: example carbon (T300 twill K(Vf) + PRIME 37 viscosity, medium, 3 tries).
Pass-on: `write` → <name>_nodes.tsv (x_mm y_mm z_mm alpha T …) = swtherm *SW_INITIAL_STATE (therm continues the cure); therm `_field.csv` → `flow rtm temp file=`.
Limits (tell the user): shell heat = one through-thickness mean (use solid for gradients); no advected heat while bleeding; no compaction hysteresis; medium as a parallel layer in shells; 3D step cap may shorten fill < 1 % (steps 0 exact); try re-solves every case (slower). Permeability scatters 30–40 % between labs: measure the real fabric when it matters.
Verified (library tests V1–V41): 1D/radial exact ≤ 0.3 %, Boyle 0.7 %, race strip 0.001 %, RTM6 = swcomp and 11–35 % early vs Hexcel table, heat exact 0.04 K, advected heat front 0.2 %, swtherm hand-off 0.3 K, commercial example 1D exact −0.07 %.
