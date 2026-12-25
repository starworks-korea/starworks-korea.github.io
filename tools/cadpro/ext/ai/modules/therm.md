### therm — transient heat, mold contact, resin cure exotherm, cure-stage spring-in by text (owner: 열전달·경화 thread, solver starworks-cae-library MOD-011 swtherm)
Runs in the browser (swtherm.wasm, no install). No dialogs. Thermal model = an LS-DYNA style .k deck (text); spring-in model = a .pid deck. `write` saves files, `read` reloads. Before solving, show the conditions (`therm check`) and ask "look first or solve now".
```
therm example cure-plate|nafems-t3|nafems-t4     # ready decks (PCM plate in 120 C steel mold with EPIKOTE 50475 cure; NAFEMS T3/T4)
therm read <deck.k> · therm text · therm check   # check = conditions only, no solve
therm solve                                      # answer: T_end_min/max, T_peak, cure_parts, history_rows, nodes
therm get T|alpha|T_peak|t_peak|eps_th|eps_cure|eta_mpas|tg|eps1..3 [max|min | x y z | node=]
therm hist [last=10] · therm info · therm write [name=]   # writes <name>.k, _summary.txt, _history.tsv, _field.csv
therm springin example                           # AS4/8552 UD 1 mm, 270 deg C-section cured in an aluminium tube
therm springin text|read <f.pid>|write [name=]
therm springin solve                             # answer: springin_deg (arc opening = flange angle closing), eq90_deg, stages
therm springin cure node=<id> agel=<a> [dref=1] [demold=END|VITR|<s>] [troom=20] [toolnode=0]   # stages from the last therm solve history: gel (alpha>=agel) -> vitrification (Tg(alpha)>=T) rubbery on tool, -> demold glassy on tool, release, cool
```
Deck keywords (LS-DYNA names): *NODE *ELEMENT_SOLID *PART *MAT_THERMAL_ISOTROPIC|ORTHOTROPIC *BOUNDARY_TEMPERATURE_SET|FLUX|CONVECTION *INITIAL_TEMPERATURE_SET *DEFINE_CURVE *CONTROL_TERMINATION *CONTROL_THERMAL_SOLVER|TIMESTEP|NONLINEAR *DATABASE_TPRINT *DATABASE_HISTORY_NODE; ours: *SW_UNITS mm-t-s|si, *SW_CURE PID card VR ROR ALPHA0 VSH (built-in cards RES-HEXION-EPIKOTE-50475, RES-OLIN-AIRSTONE-780E, RES-GURIT-PRIME130-FAST, or paste a card with *SW_CARD), *SW_EXPANSION PID ALPHA TREF [ALPHA2 ALPHA3 CS1 CS2 CS3 AGEL], *SW_EXPANSION_AXES, *SW_THERMAL_CONTACT slave master H0 … (mold contact conductance). Temperatures in C. For `springin cure` the deck needs the node in *DATABASE_HISTORY_NODE and a resin card with TG0 TGINF LAM.
Spring-in deck: *SW_PID_SECTION R T PHI LF NTH NF NR OUTER|INNER UD|CROSS · *SW_PID_MAT RUBBERY|GLASSY E1 E2 E3 NU12 NU13 NU23 G12 G13 G23 A1 A2 A3 B1 B2 B3 · *SW_PID_TOOL ALPHA_TOOL MU P TAUMAX [ZHOLD] · *SW_PID_STAGE NAME STATE ONTOOL DT FBETA DT_TOOL (or *SW_PID_CURE).
Pass-on: therm write → _field.csv (T, alpha, eps per node) feeds structure (swnl `**SW EIGENSTRAIN, FILE=`) and resin filling (`flow rtm temp file=`).
Limits (tell the user): conduction only (no radiation, latent heat, advection); hex/tet elements; spring-in is a 2D curved section (arc + flanges), linear within a stage, history from one node. 8552 cure kinetics not in the library yet (card has viscosity/Tg only). Verified: NAFEMS T3 36.59 vs 36.60 C, T4 18.247 vs 18.25 C; spring-in AS4/8552 C-sections 1-4 mm within -10…+9 % of published tests.
