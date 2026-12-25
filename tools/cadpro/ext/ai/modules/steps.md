### steps — multi-step loads (take loads off mid-analysis, kill elements) and energy / hourglass checks (165, owner: FEM steps thread)
Text only, no dialogs. Step 1 = the restraints/loads as defined; `step add` copies the previous step, then change it. At solve time the `.inp` becomes standard CalculiX `*STEP`s (from step 2: `*BOUNDARY/*CLOAD/*DLOAD, OP=NEW` re-listing that step's state, `*MODEL CHANGE, TYPE=ELEMENT, REMOVE|ADD`). The browser Rust solver (linear) solves each step with that step's state (same nodal results as CalculiX 2.21); `.frd` has one block per step, time = cumulative.
```
step conds                      # condition names found in the .inp (** name: comments, N_<name> sets, couplings)
step add                        # step 2 = copy of step 1
step 2 off F1                   # remove load F1 in step 2 (a restraint "off" is released)
step 2 scale F1 0.5             # half load; scale 0 keeps a displacement restraint at 0
step add t:0.5                  # step 3, period 0.5
esel s part Part2               # pick elements (APDL ESEL), then
step 3 ekill sel                # remove them from step 3 on (APDL EKILL)  · step 4 ealive sel|all (EALIVE)
step 2- off all                 # ranges: 2-4, 2- (to the end)
step list                       # table: period, end time, each condition on/off/×factor, removed elements
step show                       # the expanded .inp steps · step clear = single step again
analysis solve
set 2                           # pick result step (APDL SET, results thread) → prnsol / get / path
energy                          # per step: ie strain energy, we external work, balance error, umax, elements; + hourglass table
energy hg                       # hourglass by element type: full integration = none; reduced (…R) in the browser solver = 0 (full integration used); CalculiX does not report hourglass energy
energy file glstat.csv          # swform (forming) LS-DYNA style: max HG/IE and KE/IE with OK/high (10 %)
energy file energy.csv          # swnl (nonlinear) columns step,inc,time,ie,we,wc,ke,hg,bal
```
Notes: condition names ignore case and dots (`Force.1` = `FORCE_1`). A load `off` = line removed (load 0); a restraint `off` = released. Removed elements give no stiffness; nodes only on them drop out. Linear solver: results depend only on the state at that step (no residual stress release when killing — use the nonlinear solver swnl for that). Remeshing mid-analysis is not a step command (mesh again and map results in the nonlinear/forming solver).
