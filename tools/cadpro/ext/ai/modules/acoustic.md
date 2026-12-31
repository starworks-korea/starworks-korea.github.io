### acoustic — cavity resonances, sound pressure / SPL per frequency, muffler TL, radiation by text (owner: 소음 해석 thread, solver starworks-cae-library MOD-010 swacoustic)
Star CAE Craft only. Runs in the browser (swacoustic.wasm, no install). No dialogs. Model = an LS-DYNA style .k deck (text). `write` saves files, `read` reloads. Before solving, show the conditions (`acoustic check`) and ask "look first or solve now".
```
acoustic example box|tube-open|tube-piston|tube-anechoic|box-source|muffler|sphere|piston
  # room modes · 1 m tubes · room + point source · expansion-chamber muffler · pulsating sphere · baffled piston
Drawn shape (the user's own CAD part = the air volume, mm):
```
fem add · fem size h=50 · fem mesh             # solid mesh (hex C3D8/C3D20 or tet C3D4/C3D10; quadratic → corners)
nsel s loc x 0 · cm INLET · nsel s loc x 1000 · cm OUTLET   # face node sets (apdl commands)
acoustic fem [c=343 rho=1.204 modes=10]        # mesh → air deck, sets kept by name, walls rigid
acoustic face INLET velocity 1e-3 · acoustic face OUTLET open|rhoc|absorb 0.3|pressure 1|impedance Z
acoustic point x,y,z · acoustic source x,y,z Q  # mm, model coordinates
acoustic face PLATE plate [m=1 n=1 v=1e-3 a= b= at=x,y,z]   # simply supported plate mode on a flat face set (cover/panel noise)
acoustic face PLATE wall <x,y,z,ux,uy,uz.csv> kind=D f=<Hz> | kind=V   # vibration result table (mm), normal part, D × ω
acoustic take mode=1 amp=<mm>|v=<m/s> · acoustic take f=<Hz>   # after fem modal / fem harmonic: keep the vibration (a mode has NO size: amp or v required)
acoustic face PLATE vib                         # then on the air mesh: that vibration → normal velocity, frequency set to it
acoustic piston x,y,z nx,ny,nz <r mm> [v]       # rigid disk in a flat wall (loudspeaker)
acoustic pml xmin,ymin,zmin xmax,ymax,zmax      # free field: hex elements outside the inner box absorb (±1e9 = keep side); ≥ 6 layers
acoustic face OUTER radiation x0,y0,z0          # or BGT-1 outer boundary (best on a sphere, ≥ λ/2 from the source)
```
Rigid walls at x=0 / y=0 are symmetry planes: draw a quarter and put the piston/plate centre at the corner. Verified in the browser: baffled piston on-axis 2 % (≤1 kHz, h 20 mm), baffled plate (1,1) vs Rayleigh integral 1.4 %.
After `fem mesh`/`cm` changes run `acoustic fem` again (it rebuilds the deck, conditions reset).
```
acoustic text · acoustic read <deck.k> · acoustic check          # check = conditions + warnings only
acoustic set <KEYWORD> <values>   # replace one keyword block, e.g. set SW_ACOUSTIC_FREQUENCY 50 1000 96 · set SW_ACOUSTIC_EIGEN 20 · set SW_ACOUSTIC_LOSS 0.02 · set SW_ACOUSTIC_RESPONSE 0.5 0.3 0.2
acoustic solve                    # answer: modes[] (Hz), frequencies, points, peak_db, peak_hz, warnings
acoustic modes · acoustic frf [point] [n=40] · acoustic get f=<Hz> [point=] · acoustic peak
acoustic tl                       # muffler transmission loss: response points 1, 2 = inlet microphones, 3 = outlet (equal areas, anechoic outlet)
acoustic info · acoustic write [name=]   # .k + summary, modes, frf, field csv
```
Deck keywords: *MAT_ACOUSTIC MID RO C (air 1.204 343, water 998.2 1481) · *SW_MESH_BOX LX LY LZ NX NY NZ (sets XMIN…ZMAX = 1..6), *SW_MESH_BALL, *NODE/*ELEMENT_SOLID · walls rigid unless set: *SW_ACOUSTIC_PRESSURE SID P (open end), *SW_ACOUSTIC_VELOCITY SID VN, *SW_ACOUSTIC_IMPEDANCE SID Z|RHOC, *SW_ACOUSTIC_ABSORB SID ALPHA, *SW_ACOUSTIC_SOURCE X Y Z Q, *SW_ACOUSTIC_LOSS ETA, *SW_ACOUSTIC_RADIATION SID (free field), *SW_ACOUSTIC_PML box / *SW_ACOUSTIC_PML_SPHERE R0, *SW_ACOUSTIC_PISTON · requests *SW_ACOUSTIC_EIGEN N, *SW_ACOUSTIC_FREQUENCY FMIN FMAX NPTS or *SW_ACOUSTIC_LIST f…, *SW_ACOUSTIC_RESPONSE X Y Z (one per line). Full list: MOD-010 INPUT.md.
Report every `# WARNING`. SPL = 20 log10(|p|/sqrt2/20e-6). 0 Hz in a closed rigid room is a real mode.
Limits (tell the user): linear acoustics, no mean flow, no time domain; one-way coupling (vibration drives air, air does not load the panel: wrong for water or near a cavity resonance — library *SW_ACOUSTIC_STRUCTURE for two-way). Verified: box modes 6e-5, muffler TL 0.18 dB, measured muffler minima 3 %, pulsating sphere 0.5 %, PML 0.7 %.
