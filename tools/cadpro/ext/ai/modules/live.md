### live / form / report — solver monitor, in-browser sheet forming, reports (module: live, plan 186)
Every solve opens the「해석 진행」panel by default (live on). It shows live 3D, force graph, conditions with who set them (AI / user / default), your command log, solver log. The user watches your work here: set conditions with commands (not by editing files elsewhere), and solve inside the CAD when it can.
```
live status | pause | resume | stop | restart | acts [n=] | field thin|ep|mises|fld | section on|off | on|off
live set bhf=5000 mu=0.08 speed=0.5 depth=20 thfail=30   # forming, while solving: applied from the next step. Other names wait for live restart
form set blank=100x100|d70 t=1 punch=30 depth=30 bhf=9807 mu=0.12 mat=al6061-t6|al5052-o|dc01|dc04|sus304 [rp= rd= clear= h= thfail=%] | sy= k= n= r= e=   # mm, N (whole model), MPa
form check → form solve (returns at once; form solve wait blocks) → form status → form result · form hist n=20
form converge [h=1.5,1.25,1.0]  # mesh study up to first tear, in the background; form converge show. Run it before a report: the table goes in
form deck · form write name= · form read <.k> [thfail= sym=1]   # LS-DYNA-style shell forming deck
report style=doc|phone|both     # last solve: A4 .docx + phone .html with animation (model, FE model, element and solver choice, material card, mesh, convergence, functions, contact, results)
```
Order for "딥드로잉 해석해 줘": form set (state which values you assumed) → form check → form solve → form result → form converge → form solve → report style=both. 2~5 min per solve at h=1.
Say once: computed, not compared with a test. Tear criterion (thinning %) is assumed; the forming limit line is an estimate from the card or n-value. Round blanks (d…) are experimental. Speed only changes the explicit loading rate, not material rate effects.
Limits: round punch, square or round blank, 1/4 symmetry, rigid tools, no springback. nonlinear `analysis solve` also streams each converged increment to the 3D view and can pause between increments.
