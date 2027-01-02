/* 균열 진전(CTOA) 글 명령 — crack …  (acoustic.js·flowrtm.js 를 틀로, 12/31)
   솔버 = starworks-cae-library MOD-001 swx_fe2d 1.3 (Rust) 의 wasm(swxfe2d.wasm: sw_alloc·sw_free·sw_run(ptr,len,solver)·sw_nfiles·sw_file_name_ptr/len·sw_file_ptr/len·sw_log_ptr/len).
     크롬 안에서 바로 풂(한 스레드). 결과 파일은 네이티브 판과 바이트까지 같음(라이브러리 VERIFICATION.md).
   모델 = CalculiX 문법 .inp 글(**SW CTOA·**SW JINT·**SW CORE·**SW SOLVER 줄 포함). 예제는 치수 값으로 격자를 만들어 씀(사각 격자).
     ct = C(T) 반쪽(라이브러리 verification/ct_rect_test 와 같은 격자), mt = M(T) 1/4 (verification/nasa_tm109024_mt 와 같은 격자·소재).
   명령은 모델을 바꾸고 → write 로 파일, read 로 다시 읽기(대표님 12/25 "파일로 뱉고 다시 읽어 확인"). 화면 창 없음(글 전용), graph 만 결과 그래프 창을 엶. 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.crack';
  const HELP = T(
    'crack example ct|mt|nasa → crack check → crack solve → crack max · crack curve · crack graph\n' +
    '소재·CTOA: crack material [E= nu= sy= hard=iso|kin curve=345:0,390:0.0095,… B=] (곡선 = 응력 MPa:소성 변형률) · crack ctoa <각도> (그 소재·두께의 시험값)\n' +
    '치수·하중 바꾸기(예제 격자를 다시 만듦): crack param W=75 a=19 B=6 U=1.2 ctoa=5 [E= nu= sy= hard=iso|kin mode=stress|strain core=<H mm> nx= ny=] · crack param (지금 값 보기)\n' +
    '결과: crack max (최대 하중·그때 균열 길이·J·CTOA) · crack curve [n=40] (하중–균열 길이 표) · crack pv (하중–하중선 변위) · crack graph (그래프 창) · crack info (솔버 요약)\n' +
    '풀이 방법: crack solve [solver=band|sparse] (기본 sparse — 결과 같음, 2~3배 빠름) · 덱: crack text · crack read <파일.inp> · crack write [name=]',
    'crack example ct|mt|nasa → crack check → crack solve → crack max · crack curve · crack graph\n' +
    'material / CTOA: crack material [E= nu= sy= hard=iso|kin curve=345:0,390:0.0095,… B=] · crack ctoa <deg> (a test value for the material and thickness)\n' +
    'dimensions / load (rebuilds the example mesh): crack param W=75 a=19 B=6 U=1.2 ctoa=5 [E= nu= sy= hard=iso|kin mode=stress|strain core=<H mm> nx= ny=] · crack param (show values)\n' +
    'results: crack max (peak load, crack length, J, CTOA there) · crack curve [n=40] (load vs crack length) · crack pv (load vs load-line displacement) · crack graph (chart window) · crack info (solver summary)\n' +
    'solver: crack solve [solver=band|sparse] (default sparse — same results, 2-3x faster) · deck: crack text · crack read <file.inp> · crack write [name=]');
  const LIMITS = T('한계: 2D(평면응력, 평면변형 코어 선택), 사각 격자 예제(핀 구멍·노치 없음), 정적 하중, 균열은 대칭면을 따라 곧게만 자람. 검증: 같은 예제에서 포트란 판과 결과 파일이 같음, C(T) 컴플라이언스 ASTM 식과 0.4 %, NASA TM 109024 2024-T3 C(T) 최대 하중 시험 10.1 kN ↔ 10.54 kN(코어 2.5 mm), M(T) 시험 41.5 kN ↔ 42.68 kN.',
    'Limits: 2D (plane stress, optional plane-strain core), rectangular example meshes (no pin hole or notch), static load, crack grows straight along the symmetry line. Verified: output files identical to the Fortran reference, C(T) compliance within 0.4 % of ASTM, NASA TM 109024 2024-T3 C(T) peak load test 10.1 kN vs 10.54 kN (2.5 mm core), M(T) test 41.5 kN vs 42.68 kN.');

  /* 예제 값 — ct = 라이브러리 ct_rect_test(tools/ct_test_inp.js), mt = nasa_tm109024_mt 의 B 경우(코어 2.5 mm·등방) */
  const DEF = {
    ct: { kind: 'ct', W: 75, a: 19, B: 6, U: 1.2, ctoa: 5, E: 72000, nu: 0.33, sy: 370, hard: 'kin', mode: 'stress', core: 0, nx: 60, ny: 24, dmax: 14 },
    mt: { kind: 'mt', W: 76.2, a: 12.7, B: 2.3, U: 4.0, ctoa: 6, E: 71400, nu: 0.3, sy: 345, hard: 'iso', mode: 'stress', core: 2.5, nx: 75, H: 114.3 },
    nasa: { kind: 'nasa', B: 2.3, U: 6, ctoa: 6, E: 71400, nu: 0.3, sy: 345, hard: 'iso', mode: 'stress', core: 2.5 }
  };
  /* 공개 시험값 — 예제 기본 소재·CTOA 일 때만 나란히 보임 */
  const TEST = {
    nasa: { lo: 9.6, hi: 10.4, mean: 10.1, src: 'NASA TM 109024 Table 3, C(T) W152.4 B2.3 a/W 0.4, 2024-T3 L-T, 6 tests' },
    mt: { lo: 40.9, hi: 42.0, mean: 41.5, src: 'NASA TM 109024, M(T) W76.2 2a25.4 B2.3, 2024-T3, 13 tests' }
  };
  const CTOA_NOTE = T('※ CTOA(임계 균열 끝 열림각)는 계산으로 나오는 값이 아니라 같은 소재·같은 두께 시편 시험(균열 진전 중 각도 측정, 또는 시험 하중에 맞춘 값)으로 정하는 입력입니다. 예제 값 6° 는 NASA 의 2024-T3 2.3 mm 판 값이라 다른 소재·두께에는 그대로 쓰지 마십시오 — crack ctoa <각도> 로 문헌·시험값을 넣으십시오.',
    '※ CTOA (critical crack-tip opening angle) is not computed: it is an input fixed by tests on the same material and thickness (angle measured during growth, or fitted to a test load). The example 6° is NASA\'s value for 2.3 mm 2024-T3 sheet — do not reuse it for other materials or thicknesses; set a published or tested value with crack ctoa <deg>.');
  let NASA_BASE = null;
  async function nasaBase() { if (NASA_BASE) return NASA_BASE; const r = await fetch(new URL(BASE + 'examples/crack_nasa_ct.inp', location.href).href); if (!r.ok) throw new Error(T('examples/crack_nasa_ct.inp 을 받지 못했습니다', 'cannot fetch examples/crack_nasa_ct.inp')); NASA_BASE = await r.text(); return NASA_BASE; }
  // 소성 곡선 글 "345:0,390:0.0095,…" (σ MPa : εp) → [[σ, εp]…] — εp 는 0 부터 늘어나야 함
  function parseCurve(t) { const c = String(t).split(/[,;\s]+/).filter(Boolean).map(x => x.split(':').map(Number));
    if (c.length < 1 || !c.every(q => q.length === 2 && q.every(isFinite) && q[0] > 0 && q[1] >= 0)) throw new Error(T('curve=σ1:εp1,σ2:εp2,… (MPa:소성 변형률, 첫 점 εp 0) 예: curve=345:0,390:0.0095,430:0.034', 'curve=s1:ep1,s2:ep2,… (MPa:plastic strain, first ep 0) e.g. curve=345:0,390:0.0095,430:0.034'));
    if (c[0][1] !== 0) throw new Error(T('첫 점의 소성 변형률은 0 (항복 응력)', 'first point plastic strain must be 0 (yield stress)'));
    for (let i = 1; i < c.length; i++) if (!(c[i][1] > c[i - 1][1] && c[i][0] >= c[i - 1][0])) throw new Error(T('소성 변형률은 늘고 응력은 줄지 않아야 합니다', 'plastic strain must increase and stress must not drop'));
    return c; }
  // 덱 글의 소재·두께·CTOA·코어·요소·하중 줄 바꾸기 (격자는 그대로) — NASA 예제와 읽은 .inp 에 씀
  function patchDeck(k, p) {
    const L = k.replace(/\r/g, '').split('\n'), out = []; let i = 0, lastB = -1;
    const up = l => l.trim().toUpperCase();
    while (i < L.length) { const l = L[i], u = up(l);
      if (p.E != null && u === '*ELASTIC') { out.push(l, `${p.E}, ${p.nu}`); i += 2; continue; }
      if (u.startsWith('*PLASTIC') && (p.curve || p.sy != null || p.hard)) { const hdr = p.hard ? `*PLASTIC, HARDENING=${p.hard === 'kin' ? 'KINEMATIC' : 'ISOTROPIC'}` : l; out.push(hdr); i++; const old = []; while (i < L.length && /^\s*[\d.+-]/.test(L[i])) old.push(L[i++].split(',').map(Number));
        const c = p.curve || old, s = p.curve || p.sy == null ? 1 : p.sy / old[0][0]; c.forEach(([q, e]) => out.push(`${+(q * s).toPrecision(6)}, ${e === 0 ? '0.0' : e}`)); continue; }
      if (p.B != null && u.startsWith('*SOLID SECTION')) { out.push(l, String(p.B)); i += 2; continue; }
      if (p.B != null && u.startsWith('**SW CTSPEC')) { out.push(l.replace(/B\s*=\s*[\d.eE+-]+/i, 'B=' + p.B)); i++; continue; }
      if (u.startsWith('**SW CORE')) { i++; continue; }
      if (u.startsWith('**SW CTOA')) { if (p.core > 0) out.push(`**SW CORE, H=${p.core}`); else if (p.core == null) { const c0 = L.find(x => up(x).startsWith('**SW CORE')); if (c0) out.push(c0.trim()); } out.push(p.ctoa != null ? l.replace(/ANGLE\s*=\s*[\d.eE+-]+/i, 'ANGLE=' + p.ctoa) : l); i++; continue; }
      if (p.mode && /^\*ELEMENT/i.test(l.trim())) { out.push(l.replace(/TYPE\s*=\s*CP[SE]4/i, 'TYPE=' + (p.mode === 'strain' ? 'CPE4' : 'CPS4'))); i++; continue; }
      if (u === '*BOUNDARY') lastB = out.length;
      out.push(l); i++; }
    if (p.U != null && lastB >= 0) { for (let j = lastB + 1; j < out.length && !out[j].trim().startsWith('*'); j++) if (/^PILOT\s*,\s*2\s*,\s*2\s*,/i.test(out[j].trim())) out[j] = `PILOT, 2, 2, ${p.U}`; }
    return out.join('\n');
  }
  const isDefault = p => p && DEF[p.kind] && !p.curve && Object.keys(DEF[p.kind]).every(k => DEF[p.kind][k] === p[k]);
  const CURVE_2024 = [[345, 0.0], [390, 0.009538], [430, 0.033978], [470, 0.093417], [490, 0.153137]];   // nasa_tm109024 다점 곡선(σ, εp)
  let K = null, PAR = null, RES = null;
  const load = () => { if (K != null) return; try { const s = JSON.parse(localStorage.getItem(LS) || 'null'); if (s) { K = s.k || ''; PAR = s.p || null; } } catch (e) { } if (K == null) K = ''; };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify({ k: K, p: PAR })); } catch (e) { } };
  const nl = a => { const L = []; for (let k = 0; k < a.length; k += 10) L.push(a.slice(k, k + 10).join(', ') + ','); return L; };
  const f9 = x => x.toFixed(9);

  /* C(T) 반쪽 사각 격자 (라이브러리 cad-shell/fem/tools/ct_test_inp.js 와 같은 줄 — 기본값이면 ct_rect_test/input.inp 와 같은 글) */
  function ctDeck(p) {
    const W = p.W, a = p.a, nx = p.nx | 0, ny = p.ny | 0, X0 = -0.25 * W, X1 = W, H = 0.6 * W, N = [], E = [], id = (i, j) => j * (nx + 1) + i + 1, xs = i => X0 + (X1 - X0) * i / nx;
    if (!(a > 0 && a < 0.9 * W)) throw new Error(T('균열 길이 a 는 0 < a < 0.9 W', 'crack length a must be 0 < a < 0.9 W'));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) N.push([xs(i), H * j / ny]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) E.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
    const lig = [], cpath = [], pin = [], fixx = [id(nx, 0)];
    for (let i = 0; i <= nx; i++) { if (xs(i) >= a - 1e-9) lig.push(id(i, 0)); if (xs(i) >= a - 1e-9 && xs(i) <= a + p.dmax) cpath.push(id(i, 0)); }
    for (let i = 0; i <= nx; i++) if (Math.abs(xs(i)) < 0.08 * W) pin.push(id(i, Math.round(ny * 0.45)));
    if (lig.length < 3) throw new Error(T('균열 앞 남은 단면이 격자 한 칸보다 짧습니다 — a 를 줄이거나 nx 를 늘리십시오', 'ligament shorter than the mesh — reduce a or raise nx'));
    const pil = N.length + 1, el = p.mode === 'strain' ? 'CPE4' : 'CPS4';
    const L = ['** Starworks C(T) model - CalculiX syntax (units mm, N, MPa)', '*HEADING', p.title || 'CT test', '**SW MESHINFO, test', `**SW CTSPEC, W=${W}, A=${a}, B=${p.B}`, '*NODE, NSET=NALL'];
    N.forEach((q, i) => L.push(`${i + 1}, ${f9(q[0])}, ${f9(q[1])}`));
    L.push('*NODE, NSET=PILOT', `${pil}, 0.000000000, ${f9(0.275 * W)}`, `*ELEMENT, TYPE=${el}, ELSET=EALL`);
    E.forEach((e, i) => L.push(`${i + 1}, ${e.join(', ')}`));
    for (const [n, v] of [['LIG', lig], ['FIXX', fixx], ['PINTOP', pin], ['CPATH', cpath]]) { L.push(`*NSET, NSET=${n}`); L.push(...nl(v)); }
    L.push('*SURFACE, NAME=SPIN, TYPE=NODE', 'PINTOP', '*COUPLING, REF NODE=' + pil + ', SURFACE=SPIN, CONSTRAINT NAME=PIN', '*KINEMATIC', '2, 2', '*MATERIAL, NAME=MAT1', '*ELASTIC', `${p.E}, ${p.nu}`, `*PLASTIC, HARDENING=${p.hard === 'iso' ? 'ISOTROPIC' : 'KINEMATIC'}`);
    plastic(L, p);
    L.push('*SOLID SECTION, ELSET=EALL, MATERIAL=MAT1', String(p.B), '*BOUNDARY', 'LIG, 2, 2, 0.0', 'FIXX, 1, 1, 0.0', 'PILOT, 1, 1, 0.0');
    if (p.core > 0) L.push(`**SW CORE, H=${p.core}`);
    L.push(`**SW CTOA, NSET=CPATH, ANGLE=${p.ctoa}, DIST=1, RELEASE=3`, '**SW JINT, SYM=2.0, R2=2 3 4', '*STEP, INC=100000', '*STATIC', '0.0025, 1.0, 1e-8, 0.01', '*BOUNDARY', `PILOT, 2, 2, ${p.U}`, '**SW STOP, P=0, UNLOAD=0, MAXIT=25, TOL=1e-7', '*NODE PRINT, NSET=PILOT', 'U, RF', '*EL FILE', 'S, PEEQ', '*NODE FILE', 'U', '*END STEP');
    return { k: L.join('\n') + '\n', nn: pil, ne: E.length };
  }
  /* M(T) 1/4 격자 (라이브러리 verification/nasa_tm109024_mt/make_mt_input.py 와 같은 줄) — x: 0..W/2, y: 0..H, 균열 길 dx 균일, y 는 등비 1.18 */
  function mtDeck(p) {
    const nx = p.nx | 0, dx = (p.W / 2) / nx, xs = [], ys = []; for (let i = 0; i <= nx; i++) xs.push(i * dx);
    for (let j = 0; j <= 10; j++) ys.push(j * dx);
    let h = dx; while (ys[ys.length - 1] < p.H - 1e-9) { h *= 1.18; ys.push(Math.min(ys[ys.length - 1] + h, p.H)); if (p.H - ys[ys.length - 1] < 0.5 * h * 1.18) ys[ys.length - 1] = p.H; }
    const ny = ys.length - 1, nid = (i, j) => j * (nx + 1) + i + 1, ia = Math.round(p.a / dx);
    if (Math.abs(ia * dx - p.a) > 1e-6) throw new Error(T(`반 균열 길이 a 는 격자 간격 ${dx.toFixed(4)} mm 의 정수배여야 합니다 (nx 를 바꾸십시오)`, `half crack a must be a multiple of the mesh step ${dx.toFixed(4)} mm (change nx)`));
    if (ia < 1 || ia >= nx - 2) throw new Error(T('a 는 0 < a < W/2', 'a must be 0 < a < W/2'));
    const L = ['*HEADING', p.title || 'M(T)', '*NODE, NSET=NALL'];
    ys.forEach((y, j) => xs.forEach((x, i) => L.push(`${nid(i, j)}, ${f9(x)}, ${f9(y)}`)));
    const pil = nid(nx, ny) + 1, el = p.mode === 'strain' ? 'CPE4' : 'CPS4';
    L.push('*NODE, NSET=PILOT', `${pil}, 0.0, ${f9(p.H)}`, `*ELEMENT, TYPE=${el}, ELSET=EALL`);
    let k = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { k++; L.push(`${k}, ${nid(i, j)}, ${nid(i + 1, j)}, ${nid(i + 1, j + 1)}, ${nid(i, j + 1)}`); }
    const lig = []; for (let i = ia; i <= nx; i++) lig.push(nid(i, 0));
    const sym = [], top = []; for (let j = 0; j <= ny; j++) sym.push(nid(0, j)); for (let i = 0; i <= nx; i++) top.push(nid(i, ny));
    L.push('*NSET, NSET=LIG', ...nl(lig), '*NSET, NSET=CPATH', ...nl(lig.slice(0, -1)), '*NSET, NSET=SYMX', ...nl(sym), '*NSET, NSET=TOP', ...nl(top),
      '*SURFACE, NAME=STOP_, TYPE=NODE', 'TOP', `*COUPLING, REF NODE=${pil}, SURFACE=STOP_, CONSTRAINT NAME=GRIP`, '*KINEMATIC', '2, 2',
      '*MATERIAL, NAME=MAT1', '*ELASTIC', `${p.E}, ${p.nu}`, `*PLASTIC, HARDENING=${p.hard === 'kin' ? 'KINEMATIC' : 'ISOTROPIC'}`);
    plastic(L, p);
    L.push('*SOLID SECTION, ELSET=EALL, MATERIAL=MAT1', String(p.B), '*BOUNDARY', 'LIG, 2, 2, 0.0', 'SYMX, 1, 1, 0.0', 'PILOT, 1, 1, 0.0', 'PILOT, 6, 6, 0.0');
    if (p.core > 0) L.push(`**SW CORE, H=${p.core}`);
    L.push(`**SW CTOA, NSET=CPATH, ANGLE=${p.ctoa}, DIST=1, RELEASE=3`, '**SW JINT, SYM=2.0, R2=2 3 4', '*STEP, INC=100000', '*STATIC', '0.0025, 1.0, 1e-8, 0.004', '*BOUNDARY', `PILOT, 2, 2, ${p.U}`, '**SW STOP, P=0, UNLOAD=0, MAXIT=25, TOL=1e-7', '*NODE PRINT, NSET=TOP, TOTALS=ONLY', 'RF', '*END STEP');
    return { k: L.join('\n') + '\n', nn: pil, ne: k };
  }
  /* 소성 곡선: ct 기본 = 완전 소성에 가까운 2점(라이브러리 예제와 같음), mt 기본 = 2024-T3 다점 곡선. sy 를 바꾸면 곡선 전체를 sy 비율로 늘임 */
  function plastic(L, p) {
    if (p.curve) { const s = p.sy / p.curve[0][0]; p.curve.forEach(([q, e]) => L.push(`${+(q * s).toPrecision(6)}, ${e === 0 ? '0.0' : e}`)); return; }
    if (p.kind === 'mt') { const s = p.sy / CURVE_2024[0][0]; CURVE_2024.forEach(([q, e]) => L.push(`${+(q * s).toPrecision(6)}, ${e === 0 ? "0.0" : e}`)); }
    else L.push(`${p.sy}, 0.0`, '1000, 1.0');
  }
  const build = p => { if (p.kind === 'nasa') { if (!NASA_BASE) throw new Error('nasa base'); const k = patchDeck(NASA_BASE, p); return { k, nn: 4790, ne: 4602 }; } return p.kind === 'mt' ? mtDeck(p) : ctDeck(p); };

  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swxfe2d.wasm', location.href).href); if (!r.ok) throw new Error(T('swxfe2d.wasm 을 받지 못했습니다', 'cannot fetch swxfe2d.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text, solver) {
    const X = await wasm(), b = new TextEncoder().encode(text), n = Math.max(1, b.length), p = X.sw_alloc(n); new Uint8Array(X.memory.buffer, p, b.length).set(b);
    const rc = X.sw_run(p, b.length, solver); X.sw_free(p, n);
    const str = (q, m) => new TextDecoder().decode(new Uint8Array(X.memory.buffer, q, m).slice()), files = {};
    for (let i = 0; i < X.sw_nfiles(); i++) files[str(X.sw_file_name_ptr(i), X.sw_file_name_len(i))] = str(X.sw_file_ptr(i), X.sw_file_len(i));
    return { rc, files, log: str(X.sw_log_ptr(), X.sw_log_len()) };
  }
  const csv = t => { const L = String(t || '').split('\n').filter(l => l.trim() && !l.startsWith('#')); if (!L.length) return null; const cols = L[0].split(',').map(s => s.trim()); return { cols, rows: L.slice(1).map(l => l.split(',').map(Number)) }; };
  const col = (tb, re) => tb.cols.findIndex(c => re.test(c));
  // 시편 전체 하중 배수: M(T) 1/4 모델은 x=0 대칭(SYMX)이라 솔버 P 가 반쪽 폭 몫 → ×2 (C(T) 반쪽은 핀 힘이 곧 전체 하중)
  const loadFactor = () => ((PAR && PAR.kind === 'mt') || /^\*NSET,\s*NSET=SYMX/im.test(K || '') ? 2 : 1);
  // growth.csv → 하중 단계(event 0) 줄만, da 는 진전량(Δa = da − a0)
  function growRows(R) {
    const g = csv(R.files['growth.csv']); if (!g || !g.rows.length) return [];
    const iU = col(g, /^U_pilot/), iP = col(g, /^P$/), iv = col(g, /^vLL/), ida = col(g, /^da$/), ic = col(g, /^CTOA/), iJ = col(g, /^J_dom3/), iev = col(g, /^event/), a0 = g.rows[0][ida];
    const f = loadFactor();
    return g.rows.filter(r => r[iev] === 0).map(r => ({ U: r[iU], P: r[iP] * f, v: r[iv], a: r[ida], da: r[ida] - a0, ctoa: r[ic], J: r[iJ] }));
  }
  const kN = x => (x / 1000).toFixed(3);
  function maxOf(R) { const g = growRows(R); if (!g.length) return null; return g.reduce((b, r) => (!b || r.P > b.P ? r : b), null); }

  async function cmd(o) {
    load();
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase(), kv = o.kv || {};
    const needK = () => { if (!K) throw new Error(T('먼저 crack example ct|mt 또는 crack read <파일.inp>', 'crack example ct|mt or crack read <file.inp> first')); };
    const need = () => { if (!RES) throw new Error(T('먼저 crack solve', 'crack solve first')); return RES; };
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'ct').toLowerCase(); if (!DEF[w]) throw new Error('crack example ct|mt|nasa');
      if (w === 'nasa') await nasaBase();
      PAR = Object.assign({}, DEF[w]); const d = build(PAR); K = d.k; RES = null; save();
      if (w === 'nasa') return { text: T(`예제 NASA C(T): 2024-T3 판 W152.4 B2.3 a61 mm (a/W 0.4), 핀 O-그리드 반쪽 격자 절점 ${d.nn}·요소 ${d.ne}, 다점 경화 곡선, 평면변형 코어 반높이 2.5 mm, CTOA 6°\n시험 최대 하중 ${TEST.nasa.lo}~${TEST.nasa.hi} kN (평균 ${TEST.nasa.mean}, ${TEST.nasa.src}) — crack solve 뒤 나란히 보임. 치수는 고정, 소재·두께·CTOA·코어는 crack material · crack ctoa · crack param 으로 바꿈`,
        `example NASA C(T): 2024-T3 sheet W152.4 B2.3 a61 mm (a/W 0.4), pin O-grid half mesh ${d.nn} nodes · ${d.ne} elements, multilinear hardening, 2.5 mm plane-strain core, CTOA 6°\ntest peak load ${TEST.nasa.lo}-${TEST.nasa.hi} kN (mean ${TEST.nasa.mean}, ${TEST.nasa.src}) — shown beside the result after crack solve. Dimensions fixed; change material, thickness, CTOA, core with crack material · crack ctoa · crack param`), example: w, nodes: d.nn, elements: d.ne };
      return { text: T(`예제 ${w === 'ct' ? 'C(T) 반쪽' : 'M(T) 1/4'}: 절점 ${d.nn} · 요소 ${d.ne} — crack param 으로 치수·하중 보기/바꾸기 → crack solve`, `example ${w === 'ct' ? 'C(T) half' : 'M(T) quarter'}: ${d.nn} nodes · ${d.ne} elements — crack param to see/change dimensions and load → crack solve`), example: w, nodes: d.nn, elements: d.ne }; }
    if (sub === 'param' || sub === '치수' || sub === '값') { needK(); if (!PAR) throw new Error(T('읽은 .inp 는 치수 값이 없습니다 — crack example 로 시작하거나 crack text 로 글을 보십시오', 'a read .inp has no parameters — start from crack example, or see crack text'));
      if (PAR.kind === 'nasa') await nasaBase();
      const keys = Object.keys(kv); const known = Object.keys(PAR).filter(k => k !== 'kind' && k !== 'curve').concat('curve');
      if (keys.length) { const np = Object.assign({}, PAR);
        keys.forEach(k0 => { const k = known.find(x => x.toLowerCase() === k0.toLowerCase()); if (!k) throw new Error(T(`모르는 값 ${k0} — 있는 것: `, `unknown key ${k0} — have: `) + known.join(' '));
          const v = kv[k0]; if (k === 'hard') { if (!/^(iso|kin)/i.test(v)) throw new Error('hard=iso|kin'); np[k] = /^iso/i.test(v) ? 'iso' : 'kin'; }
          else if (k === 'curve') { np.curve = parseCurve(v); np.sy = np.curve[0][0]; }
          else if (k === 'mode') { if (!/^(stress|strain|응력|변형)/i.test(v)) throw new Error('mode=stress|strain'); np[k] = /^(strain|변형)/i.test(v) ? 'strain' : 'stress'; }
          else { const x = +v; if (!isFinite(x) || (k !== 'core' && x <= 0) || x < 0) throw new Error(`${k}=${v}`); np[k] = x; } });
        const d = build(np); PAR = np; K = d.k; RES = null; save(); }
      const p = PAR, line = known.filter(k => k !== 'curve').map(k => `${k}=${p[k]}`).join(' ') + (p.curve ? ' curve=' + p.curve.map(q => q.join(':')).join(',') : '');
      return { text: T(`${p.kind === 'ct' ? 'C(T)' : 'M(T)'}: `, `${p.kind === 'ct' ? 'C(T)' : 'M(T)'}: `) + line + T('\n(W 폭·a 균열 길이(M(T) 는 반 길이)·B 두께 mm, U 잡는 곳 끌어 올림 mm, ctoa 임계 각 °, E·sy MPa, core 평면변형 코어 반높이 mm(0 = 없음), nx·ny 격자 칸 수)', '\n(W width, a crack length (half length for M(T)), B thickness in mm, U grip displacement mm, ctoa critical angle °, E, sy MPa, core plane-strain core half height mm (0 = none), nx, ny mesh divisions)') + (keys.length ? T(' — 격자를 다시 만들었습니다', ' — mesh rebuilt') : ''), params: Object.assign({}, p) }; }
    if (sub === 'material' || sub === '소재' || sub === 'ctoa') { needK();
      const o2 = {}; if (sub === 'ctoa') { const v = +(a[1] != null ? a[1] : kv.angle); if (!(v > 0 && v < 30)) throw new Error(T('crack ctoa <각도 °> (0 < 각도 < 30)', 'crack ctoa <deg> (0 < deg < 30)')); o2.ctoa = v; }
      else { const ok = ['e', 'nu', 'sy', 'hard', 'curve', 'b']; Object.keys(kv).forEach(k => { if (!ok.includes(k.toLowerCase())) throw new Error(T('crack material E= nu= sy= hard=iso|kin curve=σ:εp,… B=', 'crack material E= nu= sy= hard=iso|kin curve=s:ep,… B=')); o2[k.toLowerCase()] = kv[k]; });
        if (!Object.keys(o2).length) { const L = K.split('\n'), i = L.findIndex(l => l.trim().toUpperCase() === '*ELASTIC'), j = L.findIndex(l => /^\*PLASTIC/i.test(l.trim())), c = []; for (let q = j + 1; q > 0 && q < L.length && /^\s*[\d.]/.test(L[q]); q++) c.push(L[q].trim());
          return { text: T(`소재: E, ν = ${(L[i + 1] || '').trim()} · ${(L[j] || '').trim()}\n곡선(σ MPa, εp): ${c.join(' | ')}\n바꾸기: crack material E=70000 nu=0.33 curve=300:0,340:0.01,380:0.05,400:0.15 [hard=iso|kin] [B=두께] · crack ctoa 5.5`, `material: E, nu = ${(L[i + 1] || '').trim()} · ${(L[j] || '').trim()}\ncurve (s MPa, ep): ${c.join(' | ')}\nchange: crack material E=70000 nu=0.33 curve=300:0,340:0.01,380:0.05,400:0.15 [hard=iso|kin] [B=thickness] · crack ctoa 5.5`), curve: c.length }; } }
      const pp = {}; if (o2.e != null) pp.E = +o2.e; if (o2.nu != null) pp.nu = +o2.nu; if (o2.sy != null) pp.sy = +o2.sy; if (o2.b != null) pp.B = +o2.b; if (o2.hard != null) { if (!/^(iso|kin)/i.test(o2.hard)) throw new Error('hard=iso|kin'); pp.hard = /^iso/i.test(o2.hard) ? 'iso' : 'kin'; }
      if (o2.curve != null) { pp.curve = parseCurve(o2.curve); pp.sy = pp.curve[0][0]; } if (o2.ctoa != null) pp.ctoa = o2.ctoa;
      for (const [k, v] of Object.entries(pp)) if (k !== 'curve' && k !== 'hard' && !(isFinite(v) && v > 0 && (k !== 'nu' || v < 0.5))) throw new Error(`${k}=${v}`);
      if (pp.E != null && pp.nu == null) pp.nu = PAR ? PAR.nu : +((K.split('\n')[K.split('\n').findIndex(l => l.trim().toUpperCase() === '*ELASTIC') + 1] || '0.3').split(',')[1]) || 0.3;
      if (PAR) { if (PAR.kind === 'nasa') await nasaBase(); const np = Object.assign({}, PAR, pp); const d = build(np); PAR = np; K = d.k; } else K = patchDeck(K, pp);
      RES = null; save();
      return { text: (sub === 'ctoa' ? T(`CTOA = ${pp.ctoa}° — crack solve`, `CTOA = ${pp.ctoa}° — crack solve`) : T('소재를 바꿨습니다: ', 'material changed: ') + Object.entries(pp).map(([k, v]) => k + '=' + (k === 'curve' ? v.map(q => q.join(':')).join(',') : v)).join(' ') + ' — crack solve') + '\n' + CTOA_NOTE + (PAR && TEST[PAR.kind] && !isDefault(PAR) ? T('\n(예제 기본값과 달라져 시험 하중과는 비교하지 않습니다)', '\n(differs from the example defaults, so the test load is not compared)') : ''), params: PAR ? Object.assign({}, PAR) : null }; }
    if (sub === 'text' || sub === 'show' || sub === '글') { if (!K) return { text: T('(빈 모델 — crack example 또는 crack read)', '(empty — crack example or crack read)') }; const L = K.split('\n'), num = l => /^\s*\d/.test(l); return { text: L.filter(l => !num(l)).join('\n') + T(`\n(숫자 줄 ${L.filter(num).length}개 줄임 — crack write 로 전부)`, `\n(${L.filter(num).length} numeric lines hidden — crack write for all)`) }; }
    if (sub === 'read' || sub === '읽기') { const nm = a[1]; if (!nm) throw new Error('crack read <file.inp>'); K = await readAny(nm); PAR = null; RES = null; save(); return { text: T(`읽음: ${nm} (${K.split('\n').length}줄) — crack check → crack solve`, `read ${nm} (${K.split('\n').length} lines) — crack check → crack solve`) }; }
    if (sub === 'check' || sub === '확인') { needK();
      const L = K.split('\n'), up = L.map(l => l.trim().toUpperCase()), nN = (() => { let n = 0, on = false; up.forEach(u => { if (u.startsWith('*')) on = u.startsWith('*NODE') && !u.startsWith('*NODE PRINT') && !u.startsWith('*NODE FILE'); else if (on && /^\d/.test(u)) n++; }); return n; })();
      const el = (up.find(u => u.startsWith('*ELEMENT')) || '').replace(/.*TYPE=([A-Z0-9]+).*/, '$1'), g = re => { const l = L.find(x => re.test(x)); return l ? l.trim() : T('(없음)', '(none)'); };
      return { text: [T(`절점 ${nN} · 요소 종류 ${el} (${el === 'CPE4' ? '평면변형' : '평면응력'})`, `${nN} nodes · element ${el} (${el === 'CPE4' ? 'plane strain' : 'plane stress'})`), g(/^\*\*SW CTOA/i), g(/^\*\*SW CORE/i), g(/^\*\*SW CTSPEC/i), T('하중: ', 'load: ') + (L[up.lastIndexOf('*BOUNDARY') + 1] || '').trim(), T('소재: ', 'material: ') + (L[up.findIndex(u => u === '*ELASTIC') + 1] || '').trim() + ' · ' + (L.find(x => /^\*PLASTIC/i.test(x)) || '').trim()].join('\n') + T('\n보고 풀지 / 바로 풀지: crack solve', '\nlook first or solve: crack solve'), nodes: nN, element: el }; }
    if (sub === 'solve' || sub === '풀기') { needK(); const sv = String(kv.solver || a[1] || 'sparse').toLowerCase(), code = /^band|띠/.test(sv) ? 1 : /^input|입력/.test(sv) ? 0 : 2;
      const t0 = performance.now(), R = await run(K, code), ms = performance.now() - t0;
      if (R.rc !== 0 || !R.files['growth.csv']) throw new Error(T('풀이 실패 (코드 ', 'solve failed (code ') + R.rc + ')\n' + R.log.split('\n').slice(-8).join('\n'));
      RES = Object.assign(R, { ms, solver: code === 1 ? 'band' : code === 2 ? 'sparse' : 'input' }); const m = maxOf(RES), g = growRows(RES), last = g[g.length - 1];
      const tst = PAR && TEST[PAR.kind] && isDefault(PAR) ? TEST[PAR.kind] : null, dev = tst ? (m.P / 1000 / tst.mean - 1) * 100 : null;
      const ttx = tst ? T(`\n시험 최대 하중 ${tst.lo}~${tst.hi} kN (평균 ${tst.mean}) ↔ 해석 ${kN(m.P)} kN (평균 대비 ${dev >= 0 ? '+' : ''}${dev.toFixed(1)} %, ${m.P / 1000 >= tst.lo && m.P / 1000 <= tst.hi ? '시험 범위 안' : '시험 범위 밖'}) — ${tst.src}`, `\ntest peak load ${tst.lo}-${tst.hi} kN (mean ${tst.mean}) vs analysis ${kN(m.P)} kN (${dev >= 0 ? '+' : ''}${dev.toFixed(1)} % of mean, ${m.P / 1000 >= tst.lo && m.P / 1000 <= tst.hi ? 'inside' : 'outside'} the test range) — ${tst.src}`) : '';
      return { text: T(`최대 하중 ${kN(m.P)} kN (그때 균열 진전 Δa ${m.da.toFixed(2)} mm, 하중선 변위 ${m.v.toFixed(4)} mm, J ${m.J.toFixed(2)} N/mm, CTOA ${m.ctoa.toFixed(2)}°)\n끝: Δa ${last.da.toFixed(2)} mm · P ${kN(last.P)} kN${loadFactor() > 1 ? ' (1/4 모델 힘 ×2 = 시편 전체)' : ''} · 하중 단계 ${g.length}개 · 크롬 안 ${(ms / 1000).toFixed(1)} s (${RES.solver})${ttx}\n확인: crack max · crack curve · crack pv · crack graph · crack write\n${CTOA_NOTE}`,
        `peak load ${kN(m.P)} kN (crack extension Δa ${m.da.toFixed(2)} mm, load-line displacement ${m.v.toFixed(4)} mm, J ${m.J.toFixed(2)} N/mm, CTOA ${m.ctoa.toFixed(2)}°)\nend: Δa ${last.da.toFixed(2)} mm · P ${kN(last.P)} kN${loadFactor() > 1 ? ' (quarter model force ×2 = whole specimen)' : ''} · ${g.length} load steps · ${(ms / 1000).toFixed(1)} s in the browser (${RES.solver})${ttx}\ncheck: crack max · crack curve · crack pv · crack graph · crack write\n${CTOA_NOTE}`),
        test_mean_kN: tst ? tst.mean : null, test_dev_pct: tst ? +dev.toFixed(2) : null, load_factor: loadFactor(), pmax_kN: +(m.P / 1000).toFixed(4), da_at_pmax: +m.da.toFixed(4), j_at_pmax: +m.J.toFixed(4), ctoa_at_pmax: +m.ctoa.toFixed(4), da_end: +last.da.toFixed(4), steps: g.length, ms: Math.round(ms), files: Object.keys(R.files).length }; }
    if (sub === 'max' || sub === 'peak' || sub === '최대') { const R = need(), m = maxOf(R); return { text: T(`최대 하중 ${kN(m.P)} kN · Δa ${m.da.toFixed(3)} mm (균열 끝 a ${m.a.toFixed(3)} mm) · vLL ${m.v.toFixed(4)} mm · 잡는 곳 U ${m.U.toFixed(4)} mm · J ${m.J.toFixed(3)} N/mm · CTOA ${m.ctoa.toFixed(3)}°`, `peak load ${kN(m.P)} kN · Δa ${m.da.toFixed(3)} mm (tip a ${m.a.toFixed(3)} mm) · vLL ${m.v.toFixed(4)} mm · grip U ${m.U.toFixed(4)} mm · J ${m.J.toFixed(3)} N/mm · CTOA ${m.ctoa.toFixed(3)}°`), pmax_kN: +(m.P / 1000).toFixed(4), da: m.da, a: m.a, vLL: m.v, J: m.J, ctoa: m.ctoa }; }
    if (sub === 'curve' || sub === '곡선' || sub === 'pa') { const g = growRows(need()), n = Math.max(1, +(kv.n || a[1] || 40) | 0), st = Math.max(1, Math.ceil(g.length / n)), rows = g.filter((r, j) => j % st === 0 || j === g.length - 1);
      return { text: T('하중–균열 길이: Δa(mm)\tP(kN)\tJ(N/mm)\tCTOA(°)\n', 'load vs crack length: Δa(mm)\tP(kN)\tJ(N/mm)\tCTOA(°)\n') + rows.map(r => `${r.da.toFixed(3)}\t${kN(r.P)}\t${r.J.toFixed(3)}\t${r.ctoa.toFixed(3)}`).join('\n') + (st > 1 ? T(`\n(${g.length}개 중 ${rows.length} — n= 으로 더, write 로 파일)`, `\n(${rows.length} of ${g.length} — n= for more, write for a file)`) : ''), rows: rows.map(r => ({ da: +r.da.toFixed(4), P: +r.P.toFixed(2) })) }; }
    if (sub === 'pv' || sub === '변위') { const g = growRows(need()), n = Math.max(1, +(kv.n || a[1] || 40) | 0), st = Math.max(1, Math.ceil(g.length / n)), rows = g.filter((r, j) => j % st === 0 || j === g.length - 1), useU = g.every(r => !r.v);
      return { text: (useU ? T('하중–잡는 곳 변위(하중선 변위 없음): U(mm)\tP(kN)\n', 'load vs grip displacement (no load line): U(mm)\tP(kN)\n') : T('하중–하중선 변위: vLL(mm)\tP(kN)\n', 'load vs load-line displacement: vLL(mm)\tP(kN)\n')) + rows.map(r => `${(useU ? r.U : r.v).toFixed(4)}\t${kN(r.P)}`).join('\n'), rows: rows.length }; }
    if (sub === 'graph' || sub === '그래프') { const R = need(); if (!(window.SWFem && SWFem.loadResults)) throw new Error(T('그래프 창(FEM 결과 창)이 없습니다 — crack curve 로 표를 보십시오', 'no chart window (FEM results) — use crack curve'));
      SWFem.loadResults(['growth.csv', 'pv.csv'].filter(n => R.files[n]).map(n => ({ name: n, text: R.files[n] })), false); return { text: T('그래프 창: P–vLL · CTOA–Δa · J–Δa (단계 넘기기)', 'chart window: P–vLL · CTOA–Δa · J–Δa (step through)') }; }
    if (sub === 'info' || sub === '정보') { const R = need(); return { text: (R.files['summary.txt'] || R.log).trim() }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(kv.name || 'crack').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, t, kind) => { const e = await SWOut.put(n2, t, { kind, note: 'crack write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      if (K) await put(nm + '.inp', K, 'model');
      if (RES) for (const f of ['growth.csv', 'pv.csv', 'summary.txt', 'jtable.csv', 'conv.csv']) if (RES.files[f]) await put(nm + '_' + f, RES.files[f], 'result');
      return { text: T('썼습니다: ', 'written: ') + (out.join(', ') || T('(없음)', '(nothing)')) + T(' — crack read <이름>.inp 로 다시 모델로', ' — reload with crack read <name>.inp'), files: out.length }; }
    throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
  }
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }
  window.SWCrack = { cmd, run, build, patchDeck, model: () => { load(); return K; }, result: () => RES, params: () => PAR };
  if (window.SW && SW.defCommand) SW.defCommand('crack', '균열', 'example ct|mt|nasa | material E= curve= … | ctoa <deg> | param W= a= B= U= ctoa= … | check | solve [solver=band|sparse] | max | curve | pv | graph | info | text | read <inp> | write [name=]',
    ['균열 진전 해석 — C(T)·M(T) 시편의 CTOA 균열 자람, 최대 하중, 하중–균열 길이 곡선(브라우저 Rust, MOD-001 swx_fe2d). 예: crack example ct → crack solve → crack curve · crack param a=25 U=1.5 → crack solve',
      'Crack growth — CTOA crack extension, peak load and load vs crack length for C(T) and M(T) specimens (browser Rust, MOD-001 swx_fe2d). e.g. crack example ct → crack solve → crack curve · crack param a=25 U=1.5 → crack solve'], o => cmd(o));
})();
