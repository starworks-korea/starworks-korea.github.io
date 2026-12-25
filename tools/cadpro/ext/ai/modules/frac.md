### frac — composite fracture & energy absorption by text (owner: 복합소재 파괴·에너지 흡수 thread, solver starworks-cae-library MOD-018 swfrac)
Runs in the browser (swfrac.wasm, one thread, no install). Model = solver input card lines (.frac); a `*CARD …` command adds or replaces that card, `solve` runs.
ALWAYS tell the user: results are NOT design values, trends/comparisons only (ply-damage strength −6..+15 % vs tests with the recommended set, coefficients fitted on one coupon; delamination within 4 % of LEFM). Every solve/summary answer starts with this warning; keep it in your reply.
```
frac example dcb|mmb|enf|strip|oht|comp    # literature coupons with test values (*COMPARE)
frac new · frac text · frac remove *CARD · frac read <f.frac> · frac write [name=]
frac *OHT D=2 W=12                         # open-hole plate (D=0 = unnotched strip), membrane laminate
frac *LAYUP 90 0.25 0 0.25 45 0.25 -45 0.25
frac *SOFT EXP FXT=0.25 FGT=0.15 · frac *NONLOCAL R=0.5     # recommended set for fiber tension
frac *CRITERION LARC · frac *LOAD COMP     # LaRC03 kinking/matrix plane, compression
frac *SPECIMEN TYPE=DCB|ENF|MMB L= B= H= A0= C=  + *ELASTIC + *COHESIVE T= S= GIC= GIIC= ETA=
frac solve → p_max_n | sigma_max_mpa, diff_vs_test_pct, design_values:false
frac summary · frac curve [n=20]
```
Big ply-damage plates are slow in the browser (keep holes 2–4 mm); run larger ones with PC swfrac. Material values: from composite cards; never invent, say "assumed".
