/* 스타캐드 크래프트 — FEM 작업대 초안 (120번 기획서, 대표님 12/14 18:34 KST)
   "모델링은 일반 모델러, 메쉬로 넘기면 별도의 틀에서 격자가 생성되고 FEM 모델 다른 트리가 된다.
    어셈블리 구속 조건 아래에 FEM 트리가 생기고, FEM 을 누르면 창이 바뀌고, 메쉬를 짤 때 파트를 땡겨온다."
   - Product 트리(Constraints 다음)에 FEM.1 줄을 붙인다(asm.js 는 고치지 않고 #tree 가 다시 그려질 때마다 덧붙임).
   - FEM.1 을 두 번 누르면 FEM 모드: Assembly 도구 막대가 FEM 도구로 바뀜. Product 줄 두 번 / fem_exit = 어셈블리로.
   - 격자 계산은 Rust(femmesh.wasm). 파트 원본 메쉬는 엔진 scan op mesh 창구(STL b64), 자리는 N.ext.scan.comps[].m.
   - 3D 는 #view 위 겹 WebGL2 캔버스(카메라 = 엔진 nativeCamFull). 엔진 문서는 건드리지 않음 → FEM 정의는 .Fem_SW(JSON)로 따로.
   - 내보내기: 사람이 읽는 글자 해석 입력(.inp, Abaqus 식) → 자체 포트란 솔버. 결과(SWRES 글자)를 불러와 색으로.
   규칙(46번): eval·동적 import 없음, 알림은 say/notice, 글자로 판별하지 않음. */
(() => {
'use strict';
if (typeof WB === 'undefined' || typeof ACT === 'undefined') return;
const BASE = 'ext/fem/', LSKEY = 'swcad.fem.';
const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
const ko = () => !(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (ko() ? k : e);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $id = id => document.getElementById(id);
const tell = t => { if (typeof window.say === 'function') window.say(t); else { const m = $id('msg'); if (m) m.textContent = t; } };
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const f3 = v => (isFinite(v) ? (+v).toFixed(3) : '—');
const fmtN = n => Number(n).toLocaleString('en-US');

/* ───── 도구·아이콘 ───── */
const ICONS = {
  fem_add_part: ['파트 가져오기 (조립 트리에서 고른 부품 → FEM)', 'Add Part to FEM (selected component)'],
  fem_size: ['격자 크기 (파트별 h·최소·성장비)', 'Mesh Size (per part h · min · growth)'],
  fem_mat: ['소재 (정의: 강성·마찰·감쇠·유체 → 파트·격자에 적용)', 'Material (define stiffness, friction, damping, fluid → apply to parts)'],
  fem_local: ['국부 격자 영역 (3D 에서 점 찍고 반지름·크기)', 'Local Mesh Size (pick a point, radius, size)'],
  fem_mesh: ['격자 생성 (Rust)', 'Generate Mesh (Rust)'],
  fem_show: ['격자 보기 (면+선 → 면만 → 품질 색 → 선만 → 숨김)', 'Mesh Display (faces+edges → faces only → quality colour → edges only → hidden)'],
  fem_fixed: ['고정 (면 찍기)', 'Fixed (pick faces)'],
  fem_disp: ['변위 지정 (면 찍기)', 'Prescribed Displacement (pick faces)'],
  fem_force: ['힘 (면 찍기, 합력)', 'Force (pick faces, total)'],
  fem_pressure: ['압력 (면 찍기)', 'Pressure (pick faces)'],
  fem_coupling: ['결합 (구멍 커플링 → 파일럿 노드 · 세트 커플링 → 기준점)', 'Coupling (hole → pilot node · node set → reference point)'],
  fem_dim: ['치수 표기 (두 점 거리)', 'Dimension (distance between two points)'],
  fem_def: ['해석 유형·정의 (구조·비선형·진동·열전달·유동·전자기장 고르기, 2D/3D, 8항목)', 'Analysis Type & Definition (structural, nonlinear, modal, heat, flow, EM; 2D/3D; 8 items)'],
  fem_export: ['해석 입력 내보내기 (.inp 글자 파일)', 'Export Solver Input (.inp text)'],
  fem_result: ['결과 폴더 열기 (모든 단계 한 번에, 기본 = 마지막 결과)', 'Open Results Folder (all steps at once, last step by default)'],
  fem_save: ['FEM 정의 저장 (.Fem_SW)', 'Save FEM Definition (.Fem_SW)'],
  fem_open: ['폴더 열기 (해석 입력 .inp 와 결과를 폴더에서 찾음)', 'Open Folder (finds the .inp and its results)'],
  fem_exit: ['FEM 나가기 (어셈블리로)', 'Exit FEM (back to Assembly)'],
  fem_solver: ['해석 옵션·솔버 설정 (증분·큰 변형·소성·모드 수 · 실행 위치)', 'Analysis Options & Solver (increments, large deformation, plasticity, modes · where to solve)'],
  fem_solve: ['풀기 (PC 솔버 실행 → 결과 폴더)', 'Solve (run the PC solver → result folder)'],
  fem_nset: ['절점 세트 (면·곡면·테두리·절점·블록·상자·번호·좌표 조건)', 'Node Set (face, edge, node, block, box, numbers, coordinates)'],
  fem_rp: ['기준점 RP (좌표 또는 원 가운데)', 'Reference Point (coordinates or circle centre)'],
  fem_nbc: ['세트 구속·하중 (고정·변위·속도·힘, 시간 이력)', 'Set Restraint / Load (fixed, displacement, velocity, force, time history)'],
  fem_amp: ['시간 이력 (시간–배율 표·그래프)', 'Time History (time–factor table and chart)'],
  fem_scp: ['세트 커플링 (세트 → 기준점)', 'Set Coupling (node set → reference point)'],
};
// 묶음 순서는 늘 FEM File → Solver → FEM Mesh → Restraints & Loads → Couplings & Dimensions (대표님 12/15), 모두 오른쪽 막대
// 12/16 대표님: 「MESH 통합 제어」(격자 만들기·도메인) + 「해석 조건」(모든 해석 공통 조건·풀기·결과), 기획 137번. 단추 24 → 21 (fem_save 는 Product 저장으로, fem_scp 는 결합에 합침)
// 12/16 대표님(그림 두 장): "이쪽(FEM)은 격자만 짜고 도메인 정리만, 해석 쪽에서 유체·구조·전자기장·열전달·비선형 + 해석 옵션·솔버 설정, 창은 모두 커맨드로" (기획 138번)
//   → 위 단추 둘: 「메쉬」(FEM_MODE 'mesh') · 「해석」(FEM_MODE 'ana'). 해석 막대는 해석 유형마다 그 유형에 맞는 조건 단추만
let FEM_MODE = 'mesh';
const MESH_TB = 'fem_open | fem_add_part fem_nset fem_rp fem_size fem_local fem_mesh fem_show fem_dim';
const ANA_TB = {
  static: 'fem_def fem_mat | fem_fixed fem_disp fem_force fem_pressure fem_nbc fem_amp fem_coupling | fem_result fem_solver fem_solve fem_export',
  nonlinear: 'fem_def fem_mat | fem_fixed fem_disp fem_force fem_pressure fem_nbc fem_amp fem_coupling | fem_result fem_solver fem_solve fem_export',
  modal: 'fem_def fem_mat | fem_fixed fem_nbc fem_coupling | fem_result fem_solver fem_solve fem_export',
  frf: 'fem_def fem_mat | fem_fixed fem_force fem_pressure fem_nbc fem_coupling | fem_result fem_solver fem_solve fem_export',   // 하모닉 응답(141번): 구속 + 가진(힘·압력), 결과 = 절점 응답 그래프
  thermal: 'fem_def fem_mat | fem_fixed fem_force fem_pressure | fem_result fem_solver fem_solve fem_export',
  em_static: 'fem_def fem_mat | fem_fixed | fem_result fem_solver fem_solve fem_export',
  flow: 'fem_def fem_mat | fem_fixed fem_disp fem_force fem_pressure fem_amp | fem_result fem_solver fem_solve fem_export',   // 유동(유동 스레드 SWFlow.enter({shell:false}) 가 있을 때) — 같은 단추가 유동 창을 엶
};
/* 해석 유형(물리) — 하나의 해석 작업대, 유형만 바뀜 (135·137·138번). 브라우저 = 브라우저 안 솔버로 풀리는지 */
const PHYS = () => [['static', T('구조 — 선형 정적', 'Structural — linear static'), 1], ['nonlinear', T('구조 — 비선형 (큰 변형·소성·접촉)', 'Structural — nonlinear (large deformation, plasticity, contact)'), 1], ['modal', T('진동 — 고유 진동수 (모달)', 'Vibration — natural frequencies (modal)'), 1], ['frf', T('진동 — 하모닉 응답 (가진·주파수)', 'Vibration — harmonic response (forced, frequency sweep)'), 1],
  ['thermal', T('열전달 — 정상 상태', 'Heat transfer — steady state'), 0], ['flow', T('유동 — 2D 단면', 'Fluid flow — 2D section'), 1], ['em_static', T('전자기장', 'Electromagnetics'), 0]];
const PHYSKEY = { static: 'static', linear: 'static', '구조': 'static', '정적': 'static', nonlinear: 'nonlinear', nl: 'nonlinear', '비선형': 'nonlinear', modal: 'modal', vibration: 'modal', '진동': 'modal', '모달': 'modal', frf: 'frf', harmonic: 'frf', harm: 'frf', '하모닉': 'frf', '주파수응답': 'frf', '조화': 'frf',
  thermal: 'thermal', heat: 'thermal', '열': 'thermal', '열전달': 'thermal', flow: 'flow', fluid: 'flow', cfd: 'flow', '유동': 'flow', '유체': 'flow', em: 'em_static', em_static: 'em_static', '전자기': 'em_static', '전자기장': 'em_static' };
const phys = () => MODEL.type || 'static';
const PHYSBADGE = { static: ['구조', 'STR'], nonlinear: ['비선형', 'NL'], modal: ['진동', 'MOD'], frf: ['하모닉', 'HARM'], thermal: ['열', 'HEAT'], flow: ['유동', 'FLOW'], em_static: ['전기', 'EM'] };   // [해석 종류] 단추 위 글자 — 지금 종류가 바로 보이게 (대표님 12/16)
const physName = k => (PHYS().find(x => x[0] === (k || phys())) || [0, k])[1];
function femTb() { const ex = window.FEM_TB_EXTRA || '', cr = / ?comp_result\b/.test(ex);
  if (FEM_MODE === 'mesh') return MESH_TB + ex.replace(/ ?comp_result\b/, '');
  const p = phys(); return (ANA_TB[p] || ANA_TB.static) + (cr && (p === 'static' || p === 'nonlinear') ? ' comp_result' : ''); }
// 열전달은 같은 단추를 열 조건으로 (고정 = 온도, 힘 = 열량, 압력 = 열유속)
const THERM_IC = { fem_fixed: ['온도 고정 (면 찍기, °C)', 'Fixed Temperature (pick faces, °C)'], fem_force: ['열량 (면 찍기, 합계 W)', 'Heat (pick faces, total W)'], fem_pressure: ['열유속 (면 찍기, W/m²)', 'Heat Flux (pick faces, W/m²)'] };
// 전자기장(MOD-007)은 조건이 전위 고정 하나 (*POTENTIAL) — 같은 [고정] 단추를 씀
const EM_IC = { fem_fixed: ['전위 고정 (면 찍기, V)', 'Fixed Potential (pick faces, V)'] };
const icName = n => (phys() === 'thermal' && THERM_IC[n]) || (phys() === 'em_static' && EM_IC[n]) || ICONS[n];
// 묶음 이름은 index.html GNAME(첫 아이콘 기준) — fem_save 'FEM File' 등
/* 아이콘 줄 수 기본값으로 한 번 되돌림: PC 3개씩, 휴대폰 1개씩 (대표님 12/15) */
try { if (localStorage.getItem('swcad.tbc23312') !== '1') { localStorage.setItem('swcad.tbc23312', '1'); localStorage.removeItem('swcad.tbcols'); if (typeof tbColsApply === 'function') tbColsApply(); } } catch (e) { }
/* FEM 묶음은 늘 기본 순서로: 켤 때마다 FEM 묶음 자리 기억(asm:fem_…)을 지움 */
function tbFemReset() { try { if (typeof TB === 'undefined') return; let ch = false; Object.keys(TB).forEach(k => { if (/^asm:fem_/.test(k)) { delete TB[k]; ch = true; } }); if (ch && typeof tbSave === 'function') tbSave(); } catch (e) { } }
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
const BCT = { fixed: ['고정', 'Fixed', [0.18, 0.42, 0.95]], disp: ['변위', 'Displacement', [0.05, 0.7, 0.85]], force: ['힘', 'Force', [0.93, 0.25, 0.22]], pressure: ['압력', 'Pressure', [0.95, 0.58, 0.08]] };
/* 조건 이름은 해석 종류 말로 보임 (대표님 12/27 "열전달인데 Force·Load 로 나온다"): 저장 이름은 그대로 두고 기본 이름(Fixed.1·Force.1 …)만 바꿔 보여 줌, 사용자가 붙인 이름은 그대로 */
const TH_NM = { fixed: ['온도', 'Temperature'], force: ['열량', 'Heat'], pressure: ['열유속', 'Heat Flux'] };
const bcName = b => { const m = /^(?:Fixed|Displacement|Force|Pressure)\.(\d+)$/.exec(b.name || ''); return m && phys() === 'thermal' && TH_NM[b.type] ? T(...TH_NM[b.type]) + '.' + m[1] : b.name; };
const colName = c => (c === 'temp' ? T('온도 °C', 'Temperature °C') : c);
const C_MESH = [0.56, 0.8, 0.64], C_CP = [0.62, 0.32, 0.9], C_PRE = [1, 0.75, 0.1];

/* ───── 상태 ───── */
let ELV = true;                   // 요소 모양 보기: true = 솔버가 푸는 요소 변만(사각형·육면체 그대로), false = 그림용 삼각형 분할까지 (대표님 12/26)
let FEM_ON = false, SHOW = 1;     // SHOW: 1 면+선, 3 면만(컨투어), 2 선만, 0 숨김 — 대표님 12/15 "선 없이 면만"
let MODEL = blank();              // FEM 정의 (저장 대상)
const MESH = new Map();           // comp → {nodes F64, tets U32, btri U32, nodes2, tets10, st, adj, bn, gl}
let SEL = null;                   // 트리에서 고른 줄 {k, id}
let TOOL = null, PREV = null;     // 찍기 도구, 미리보기 {comp, faces:Set}
let RES = null;                   // 결과 {name, cols, data: Map comp → Float32Array per node, col}
let ECAM = null, PROD = '';
function blank() {
  return { v: 1, name: 'FEM.1', parts: [], locals: [], bcs: [], cps: [], dims: [], nsets: [], rps: [], scps: [], nbcs: [], amps: [], mats: [], order: 2, maxel: 1500000,
    def: { target: '', solver: '자체 포트란 솔버 (swx_fem.f90, gfortran -O3)', eq: '선형 탄성 ∇·σ + f = 0, σ = D:ε (소변형)', bc: '', geom: '', mesh: '', size: '', conv: '' } };
}
let NID = 1; const nid = () => NID++;
const nm = (k, n) => k + '.' + n;
/* 실제로 내보내는 차수: 비선형 솔버(swnl)는 사각형을 1차(CPS4·CPE4·CAX4)까지만 풀므로, 비선형 + 사각형 격자면 2차를 골라도 1차로 냄 (12/26) */
const ORD2 = () => MODEL.order === 2 && !(phys() === 'nonlinear' && [...MESH.values()].some(M => M.quad || M.hex));
const etype = M => ORD2() ? M.ty2 : M.ty1;
const SOLVERS = { ccx: ['CalculiX ccx (오픈 소스, GPL)', 'CalculiX ccx (open source, GPL)'], swx: ['자체 포트란 솔버 swx_fem (gfortran -O3)', 'Own Fortran solver swx_fem (gfortran -O3)'] };
const nextNo = (arr, pre) => { let n = 1; while (arr.some(x => x.name === pre + '.' + n)) n++; return pre + '.' + n; };

/* ───── 엔진 ───── */
const st = () => (window.SW && SW.state ? SW.state() : null);
const comps = () => { const s = st(); return (s && s.ext && s.ext.scan && s.ext.scan.comps) || []; };
const compOf = id => comps().find(c => c.id === id) || null;
const isProd = () => { const s = st(), a = s && s.ext && s.ext.asm; return !!(a && a.kind === 'prod'); };
const prodName = () => { const s = st(); return (s && s.ext && s.ext.scan && s.ext.scan.prod) || ''; };
let MSEQ = 700000, MW = null;
/* 엔진에 파트 메쉬를 청함. 기다리는 자리(MW)가 하나라 청이 겹치면 앞 청이 영영 안 끝나 「격자 생성」이 멈췄음(12/26) → 한 번에 하나씩 줄 세움, 30초 넘으면 꼭 끝냄 */
let MQ = Promise.resolve();
function engineMesh(comp) { const p = MQ.then(() => engineMesh1(comp), () => engineMesh1(comp)); MQ = p.catch(() => null); return p; }
function engineMesh1(comp) {
  return new Promise(res => { const seq = ++MSEQ; const t = setTimeout(() => { if (MW && MW.seq === seq) MW = null; res(null); }, 30000);
    MW = { seq, f: m => { clearTimeout(t); if (!m || m.err || !m.b64) return res(null); const b = atob(m.b64), u8 = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i); res(u8); } };
    try { SW.send({ t: 'scan', op: 'mesh', comp, seq }); } catch (e) { clearTimeout(t); MW = null; res(null); } });
}
function onState() {
  const s = st(), sc = s && s.ext && s.ext.scan;
  if (sc && sc.mesh && MW && sc.mesh.seq === MW.seq) { const w = MW; MW = null; try { SW.send({ t: 'scan', op: 'meshAck', seq: sc.mesh.seq }); } catch (e) { } w.f(sc.mesh); }
  const p = prodName(); if (p && p !== PROD) { PROD = p; loadLS(); }
  femShellState(s);
  if (FEM_ON && !isProd()) { /* 다른 문서로 가면 FEM 모드 끔 */ if (s && s.ext && s.ext.asm && s.ext.asm.kind && s.ext.asm.kind !== 'prod') exitFem(true); }
}
function hook() {
  if (hook.done || !(window.SW && SW.onState)) return; hook.done = true;
  SW.onState(onState);
  const prev = window.nativeCamFull; const fn = c => { if (c && isFinite(c.dist)) { ECAM = c; if (FEM_ON) draw(); } if (prev) try { prev(c); } catch (e) { } };
  window.nativeCamFull = fn;
  // 다른 확장(scan.js 등)이 뒤에 다시 감싸도 사슬로 이어짐. 엔진에 카메라 한 번 요청
  try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
}
// AI 가 따로 연 창(cad_window new)은 해석 정의를 창마다 따로 둠: 이름이 같은 Product1 끼리 덮어쓰던 것 (12/27)
const STO = () => (sessionStorage.getItem('swmcp.own') === '1' ? sessionStorage : localStorage);
const saveLS = () => { try { if (PROD) STO().setItem(LSKEY + PROD, JSON.stringify(MODEL)); } catch (e) { } };
function loadLS() { try { const s = STO().getItem(LSKEY + PROD); MODEL = s ? Object.assign(blank(), JSON.parse(s)) : blank(); } catch (e) { MODEL = blank(); } MESH.clear(); RES = null; NID = 1 + Math.max(0, ...allItems().map(x => x.id || 0)); redrawTree(); draw(); }
const allItems = () => [...MODEL.locals, ...MODEL.bcs, ...MODEL.cps, ...MODEL.dims];

/* ───── Rust 격자 (femmesh.wasm) ───── */
let WM = null;
async function wasm() {
  if (WM) return WM;
  const r = await fetch(new URL(BASE + 'femmesh.wasm' + VERQ, location.href).href); const buf = await r.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(buf, {}); WM = instance.exports; return WM;
}
function put(E, arr, Ty) { const b = new Ty(arr); const p = E.fm_alloc(b.byteLength); new Uint8Array(E.memory.buffer, p, b.byteLength).set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); return [p, b.byteLength]; }
async function meshPart(P) {
  const c = compOf(P.comp); if (!c) throw new Error(T('조립에 없는 부품: ', 'Component not in assembly: ') + P.name);
  const stl = await engineMesh(P.comp); if (!stl) throw new Error(T('엔진에서 부품 메쉬를 받지 못했습니다: ', 'No mesh from engine: ') + P.name);
  const E = await wasm();
  const loc = MODEL.locals.filter(l => l.comp == null || l.comp === P.comp);
  const prm = [P.h, P.hmin, P.grow, MODEL.maxel, loc.length]; loc.forEach(l => prm.push(l.c[0], l.c[1], l.c[2], l.r, l.h)); prm.push(P.forceShell ? 1 : 0, P.meth === 'fill' ? 0 : 1, elemOf(P) === 'quad' ? 1 : 0, solidOf(P) === 'hex' ? 1 : 0);
  P.sig = stlSig(stl);
  const [ps, ns] = put(E, stl, Uint8Array), [pm] = put(E, c.m, Float64Array), [pp, np] = put(E, prm, Float64Array);
  const t0 = performance.now(); const rc = E.fm_mesh(ps, ns, pm, pp, prm.length); const ms = performance.now() - t0;
  E.fm_free(ps, ns); E.fm_free(pm, 128); E.fm_free(pp, np);
  if (rc !== 0) { const m = new TextDecoder().decode(new Uint8Array(E.memory.buffer, E.fm_err_ptr(), E.fm_err_len())); throw new Error(P.name + ': ' + m); }
  const nn = E.fm_nn(), ne = E.fm_ne(), nb = E.fm_nb(), nn2 = E.fm_nn2();
  const cp = (ptr, n, Ty) => new Ty(E.memory.buffer, ptr, n).slice();
  const shell = !!(E.fm_kind && E.fm_kind() === 1);
  const M = { nodes: cp(E.fm_nodes(), nn * 3, Float64Array), tets: cp(E.fm_tets(), ne * 4, Uint32Array), btri: cp(E.fm_btri(), nb * 3, Uint32Array),
    nodes2: shell ? null : cp(E.fm_nodes2(), nn2 * 3, Float64Array), tets10: shell ? null : cp(E.fm_tets10(), ne * 10, Uint32Array), st: Array.from(cp(E.fm_stats(), 16, Float64Array)), ms, m: c.m.slice(), shell, stale: false, meth: shell ? -1 : (E.fm_method ? E.fm_method() : 0) };
  const nq = shell && E.fm_nq ? E.fm_nq() : 0;
  const nh = !shell && E.fm_nh ? E.fm_nh() : 0;
  if (nh) { M.hexes = cp(E.fm_hexes(), nh * 8, Uint32Array); const nbq = E.fm_nq(); M.bq = cp(E.fm_quads(), nbq * 4, Uint32Array); M.bfe = cp(E.fm_bfe(), nbq * 2, Uint32Array); M.hex = true; M.meth = 4; hex20(M); }
  if (nq) { M.quads = cp(E.fm_quads(), nq * 4, Uint32Array); M.quad = true; quad8(M); } else if (shell) shellQuad(M);
  // 요소 배열(1차·2차) — 육면체(밀어낸 형상): C3D8/C3D20, 사면체: C3D4/C3D10, 쉘: S3/S6, 사각형 쉘: S4/S8 (btri 는 그림·찍기용, 사각형 q = 삼각형 2q·2q+1)
  Object.assign(M, M.hex ? { E1: M.hexes, E2: M.hex20, per1: 8, per2: 20, ty1: 'C3D8', ty2: 'C3D20', mp: HEXE } : M.quad ? { E1: M.quads, E2: M.quad8, per1: 4, per2: 8, ty1: 'S4', ty2: 'S8', mp: [[0, 1], [1, 2], [2, 3], [3, 0]] } : shell ? { E1: M.btri, E2: M.tri6, per1: 3, per2: 6, ty1: 'S3', ty2: 'S6', mp: [[0, 1], [1, 2], [2, 0]] } : { E1: M.tets, E2: M.tets10, per1: 4, per2: 10, ty1: 'C3D4', ty2: 'C3D10', mp: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]] });
  prepMesh(M); await qualMesh(M); MESH.set(P.comp, M); return M;
}
/* 맞물린 격자 (기획 167번, 대표님 12/16 카드 "영구자석·엔코더, 흡착력 우선"): 파트 여러 개 + 공기 상자를 한 번에 들로네로 짜서 맞닿은 면 절점을 같은 좌표로.
   파트마다 MESH 에 나눠 담음(맞닿은 면 절점은 파트마다 사본 → .inp 번호·nsel·결과 읽기는 그대로), 공기는 AIRM. 전자기 .inp 는 *EM MERGE 로 사본을 합쳐 풂 */
let AIRM = null;
async function meshConformal(list, log) {
  const O = optGet(), E = await wasm(); if (!E.fm_mesh_multi) throw new Error(T('femmesh.wasm 이 옛 판입니다 (fm_mesh_multi 없음)', 'old femmesh.wasm (no fm_mesh_multi)'));
  const stls = [], mats = [], hs = [], L0 = list; list = [];
  for (const p of L0) { const c = compOf(p.comp); if (!c) throw new Error(T('조립에 없는 부품: ', 'Component not in assembly: ') + p.name); const s = await engineMesh(p.comp); if (!s || s.length < 134) { log.push(p.name + T(': 형상이 없어 건너뜀', ': no geometry, skipped')); continue; } p.sig = stlSig(s); stls.push(s); mats.push(...c.m); hs.push(+p.h); list.push(p); }
  if (!list.length || (list.length < 2 && !(O.air > 0))) throw new Error(T('맞물린 격자: 형상 있는 파트가 둘 이상이거나 공기(air=여유 mm)가 있어야 합니다', 'conformal mesh: needs two or more solid parts, or air=<margin mm>'));
  busy(true, T('맞물린 격자 생성 중: ', 'Conformal meshing: ') + list.map(p => p.name).join(' + ') + (O.air > 0 ? T(' + 공기', ' + air') : ''));
  await new Promise(r => setTimeout(r, 30));
  const all = new Uint8Array(stls.reduce((a, s) => a + s.length, 0)); let o = 0; stls.forEach(s => { all.set(s, o); o += s.length; });
  const prm = [Math.min(...list.map(p => +p.hmin || +p.h / 10)), Math.max(...list.map(p => +p.grow || 1.3)), MODEL.maxel, +O.air || 0, +O.airh || 0];
  const [ps, ns] = put(E, all, Uint8Array), [pl, nl] = put(E, stls.map(s => s.length), Float64Array), [pm, nm] = put(E, mats, Float64Array), [ph, nh] = put(E, hs, Float64Array), [pp, np] = put(E, prm, Float64Array);
  const t0 = performance.now(); const rc = E.fm_mesh_multi(ps, ns, pl, list.length, pm, ph, pp, prm.length); const ms = performance.now() - t0;
  E.fm_free(ps, ns); E.fm_free(pl, nl); E.fm_free(pm, nm); E.fm_free(ph, nh); E.fm_free(pp, np);
  if (rc !== 0) throw new Error(T('맞물린 격자: ', 'conformal mesh: ') + new TextDecoder().decode(new Uint8Array(E.memory.buffer, E.fm_err_ptr(), E.fm_err_len())));
  const nr = E.fm_multi_n(), tok = Math.random().toString(36).slice(2), cp = (ptr, n, Ty) => new Ty(E.memory.buffer, ptr, n).slice();
  for (let r = 0; r < nr; r++) { E.fm_multi_pick(r); const nn = E.fm_nn(), ne = E.fm_ne(), nb = E.fm_nb(), nn2 = E.fm_nn2();
    const M = { nodes: cp(E.fm_nodes(), nn * 3, Float64Array), tets: cp(E.fm_tets(), ne * 4, Uint32Array), btri: cp(E.fm_btri(), nb * 3, Uint32Array), nodes2: cp(E.fm_nodes2(), nn2 * 3, Float64Array), tets10: cp(E.fm_tets10(), ne * 10, Uint32Array), st: Array.from(cp(E.fm_stats(), 16, Float64Array)), ms, shell: false, stale: false, meth: 3, conf: tok };
    if (r >= list.length) { const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < nn; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], M.nodes[i * 3 + k]); hi[k] = Math.max(hi[k], M.nodes[i * 3 + k]); } AIRM = Object.assign(M, { lo, hi });
      log.push(T('공기', 'Air') + ` [${T('여유', 'margin')} ${O.air} mm]: ${T('절점', 'nodes')} ${fmtN(nn)}, ${T('요소', 'elements')} ${fmtN(ne)}, q_min ${M.st[3].toFixed(3)}`); continue; }
    const p = list[r]; M.m = compOf(p.comp).m.slice();
    Object.assign(M, { E1: M.tets, E2: M.tets10, per1: 4, per2: 10, ty1: 'C3D4', ty2: 'C3D10', mp: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]] });
    prepMesh(M); await qualMesh(M); MESH.set(p.comp, M);
    log.push(`${p.name} [${methName(3)}]: ${T('절점', 'nodes')} ${fmtN(nn)}, ${T('요소', 'elements')} ${fmtN(ne)}, ${M.q ? SWMeshQ.short(M.q) : 'q_min ' + M.st[3].toFixed(3)}, ${(ms / 1000).toFixed(1)} s`); }
  const fl = (AIRM || MESH.get(list[0].comp)).st; log.push(T(`맞닿은 면 대각선 뒤집기 ${fl[12]}, 남은 틈 ${fl[15]}`, `interface flips ${fl[12]}, gaps left ${fl[15]}`));
}
const confOK = P => { const t = P.length && MESH.get(P[0].comp) && MESH.get(P[0].comp).conf; return t && P.every(p => MESH.get(p.comp).conf === t) ? t : null; };
/* 격자 품질 (공용 SWMeshQ = Rust meshq.wasm, 기획 136번) — 크기·가로세로 비·모양 품질 q·최소 각, 절점 색용 둘레 최악 q */
const ekind = (ty, n) => { const t = String(ty).toUpperCase().replace(/H$/, ''); if (/^C3D/.test(t)) return n === 4 ? 10 : n === 8 ? 8 : n === 6 ? 6 : 0; return n === 3 ? 3 : n === 4 ? 4 : 0; };
async function qualMesh(M) {
  if (!window.SWMeshQ || !M) return null;
  try {
    let R;
    if (M.imported) {
      if (!IMP || !IMP.el) return null;
      const ord = IMP.order, ix = new Map(); ord.forEach((id, i) => ix.set(id, i));
      const X = new Float64Array(ord.length * 3); ord.forEach((id, i) => { const p = IMP.all.get(id) || [0, 0, 0]; X[i * 3] = p[0]; X[i * 3 + 1] = p[1]; X[i * 3 + 2] = p[2] || 0; });
      const ne = IMP.el.length, conn = new Uint32Array(ne * 8), kinds = new Uint32Array(ne);
      IMP.el.forEach((c, e) => { kinds[e] = IMP.ek ? IMP.ek[e] : 0; for (let i = 0; i < c.length && i < 8; i++) { const j = ix.get(c[i]); conn[e * 8 + i] = j == null ? 4294967295 : j; } });
      R = await SWMeshQ.compute(X, { conn, kinds });
      M.qn = Float32Array.from(M.ids, id => { const i = ix.get(id); return i == null ? 1 : R.nq[i]; }); M.qf = Uint8Array.from(M.ids, id => { const i = ix.get(id); return i == null ? 0 : R.nf[i]; });
    } else {
      const E = M.E1, per = M.per1, ne = E.length / per, conn = new Uint32Array(ne * 8), kinds = new Uint32Array(ne).fill(M.shell ? per : M.hex ? 8 : 10);
      for (let e = 0; e < ne; e++) for (let i = 0; i < per; i++) conn[e * 8 + i] = E[e * per + i];
      R = await SWMeshQ.compute(M.nodes, { conn, kinds }); M.qn = R.nq; M.qf = R.nf;
    }
    M.q = R.s; M.qe = R.q; M.qflag = R.flag; if (M.gl) M.gl.sig = ''; return R.s;
  } catch (e) { console.warn('meshq', e); return null; }
}
function qualWarn() { let bad = 0, inv = 0; MESH.forEach(M => { if (!M.q || (M.imported && !IMP)) return; bad += M.q.bad; inv += M.q.inv; });
  if (!bad && !inv) return '';
  return T(`격자 품질: 나쁜 요소 ${bad}개${inv ? ` (뒤집힘 ${inv})` : ''} — 답이 틀릴 수 있습니다. 아래 [격자 보기]를 눌러 품질 색으로 보고 격자를 고치십시오`, `Mesh quality: ${bad} bad element(s)${inv ? ` (${inv} inverted)` : ''} — results may be wrong; use the quality colour view and remesh`); }
function qualList() { const L = []; MODEL.parts.forEach(p => { const M = MESH.get(p.comp); if (M && M.q) L.push({ name: p.name, ...M.q, verdict: SWMeshQ.verdict(M.q) }); }); const I = MESH.get(IKEY); if (I && I.q && IMP) L.push({ name: IMP.name, ...I.q, verdict: SWMeshQ.verdict(I.q) }); return L; }
/* 쉘 2차(S6): 모서리 가운데 절점 (Abaqus/CalculiX 순서 1-2-3, 4(1-2) 5(2-3) 6(3-1)) */
/* 요소 모양 (대표님 12/26 "실제 해석 알고리즘이랑 똑같은 격자"): 쉘은 사각형(S4/S8)이 기본, tri = 삼각형(S3/S6). 파트마다 p.elem, 없으면 MODEL.elem */
const elemOf = p => { const k = (p && p.elem) || MODEL.elem; return k === 'tri' ? 'tri' : 'quad'; };
/* 고체 요소 모양 (대표님 12/26 "솔리드도 육면체로", 기획 181번): hex = 밀어낸 형상이면 육면체(C3D8/C3D20)로 쓸어 짜고 아니면 사면체, tet = 늘 사면체.
   정하지 않았으면(auto) 선형 구조·진동 해석에서만 육면체 — 비선형·전자기·열 솔버는 2차 육면체가 없어 사면체가 기본 */
const solidOf = p => { const k = (p && p.selem) || MODEL.selem; return k === 'tet' ? 'tet' : k === 'hex' ? 'hex' : (/^(static|modal)$/.test(phys()) ? 'hex' : 'tet'); };
const HEXE = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
/* 육면체 2차(C3D20): 꼭짓점 1~8, 아래 변 9~12, 위 변 13~16, 세로 변 17~20 + 그림용 요소 변(겉면 사각형의 변) */
function hex20(M) {
  const N = M.nodes, H = M.hexes, nh = H.length / 8, X = Array.from(N), mid = new Map(), h20 = new Uint32Array(nh * 20);
  for (let e = 0; e < nh; e++) { for (let k = 0; k < 8; k++) h20[e * 20 + k] = H[e * 8 + k];
    for (let k = 0; k < 12; k++) { const a = H[e * 8 + HEXE[k][0]], b = H[e * 8 + HEXE[k][1]], key = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(key);
      if (m == null) { m = X.length / 3; X.push((N[a * 3] + N[b * 3]) / 2, (N[a * 3 + 1] + N[b * 3 + 1]) / 2, (N[a * 3 + 2] + N[b * 3 + 2]) / 2); mid.set(key, m); } h20[e * 20 + 8 + k] = m; } }
  const Q = M.bq, nq = Q.length / 4, be = new Uint32Array(nq * 8);
  for (let f = 0; f < nq; f++) for (let k = 0; k < 4; k++) { be[f * 8 + k * 2] = Q[f * 4 + k]; be[f * 8 + k * 2 + 1] = Q[f * 4 + (k + 1) % 4]; }
  M.nodes2 = new Float64Array(X); M.hex20 = h20; M.bedge = be; M.tets = new Uint32Array(0); M.tets10 = null;
}
/* 사각형 쉘 2차(S8): 꼭짓점 1~4, 가운데 5(1-2) 6(2-3) 7(3-4) 8(4-1) + 그림용 요소 변 */
function quad8(M) {
  const N = M.nodes, Q = M.quads, nq = Q.length / 4, X = Array.from(N), mid = new Map(), q8 = new Uint32Array(nq * 8), be = new Uint32Array(nq * 8);
  for (let e = 0; e < nq; e++) { for (let k = 0; k < 4; k++) q8[e * 8 + k] = Q[e * 4 + k];
    for (let k = 0; k < 4; k++) { const a = Q[e * 4 + k], b = Q[e * 4 + (k + 1) % 4], key = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(key); be[e * 8 + k * 2] = a; be[e * 8 + k * 2 + 1] = b;
      if (m == null) { m = X.length / 3; X.push((N[a * 3] + N[b * 3]) / 2, (N[a * 3 + 1] + N[b * 3 + 1]) / 2, (N[a * 3 + 2] + N[b * 3 + 2]) / 2); mid.set(key, m); } q8[e * 8 + 4 + k] = m; } }
  M.nodes2 = new Float64Array(X); M.quad8 = q8; M.bedge = be;
}
function shellQuad(M) {
  const N = M.nodes, B = M.btri, nb = B.length / 3, X = Array.from(N), mid = new Map(), t6 = new Uint32Array(nb * 6);
  for (let f = 0; f < nb; f++) { for (let k = 0; k < 3; k++) t6[f * 6 + k] = B[f * 3 + k];
    for (let k = 0; k < 3; k++) { const a = B[f * 3 + k], b = B[f * 3 + (k + 1) % 3], key = a < b ? a * 4194304 + b : b * 4194304 + a; let m = mid.get(key);
      if (m == null) { m = X.length / 3; X.push((N[a * 3] + N[b * 3]) / 2, (N[a * 3 + 1] + N[b * 3 + 1]) / 2, (N[a * 3 + 2] + N[b * 3 + 2]) / 2); mid.set(key, m); } t6[f * 6 + 3 + k] = m; } }
  M.nodes2 = new Float64Array(X); M.tri6 = t6;
}
/* 엔진 메쉬가 바뀌었는지(격자 뒤 파트를 고침) 알아보는 지문 */
function stlSig(u8) { if (!u8) return ''; let h = 2166136261 >>> 0; const st = Math.max(1, Math.floor(u8.length / 4096)); for (let i = 84; i < u8.length; i += st) { h ^= u8[i]; h = Math.imul(h, 16777619) >>> 0; } return u8.length + ':' + h.toString(16); }
async function checkStale() {
  let n = 0; for (const p of MODEL.parts) { const M = MESH.get(p.comp); if (!M || !p.sig) continue; const u8 = await engineMesh(p.comp); if (!u8) continue; const s2 = stlSig(u8); M.stale = s2 !== p.sig; if (M.stale) n++; }
  if (n) { redrawTree(); tell(T(`격자를 만든 뒤 파트 형상이 바뀌었습니다 (${n}개) — [격자 생성]을 다시 누르십시오`, `${n} part(s) changed since meshing — press Generate Mesh again`)); }
  return n;
}
/* 겉면 법선·이웃·찍기용 상자 */
function prepMesh(M) {
  const N = M.nodes, B = M.btri, nb = B.length / 3, fn = new Float32Array(nb * 3), lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  const em = new Map(), adj = new Int32Array(nb * 3).fill(-1);
  for (let f = 0; f < nb; f++) {
    const a = B[f * 3] * 3, b = B[f * 3 + 1] * 3, c = B[f * 3 + 2] * 3;
    const ux = N[b] - N[a], uy = N[b + 1] - N[a + 1], uz = N[b + 2] - N[a + 2], vx = N[c] - N[a], vy = N[c + 1] - N[a + 1], vz = N[c + 2] - N[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; fn[f * 3] = x / l; fn[f * 3 + 1] = y / l; fn[f * 3 + 2] = z / l;
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], N[i + k]); hi[k] = Math.max(hi[k], N[i + k]); }
    for (let e = 0; e < 3; e++) { const p = B[f * 3 + e], q = B[f * 3 + (e + 1) % 3], k = p < q ? p * 4194304 + q : q * 4194304 + p; const o = em.get(k);
      if (o == null) em.set(k, f * 3 + e); else { adj[f * 3 + e] = (o / 3) | 0; adj[o] = f; } }
  }
  M.fn = fn; M.adj = adj; M.lo = lo; M.hi = hi; M.gl = null;
  if (M.shell || M.imported) { const E = [], ve = new Map(); for (let f = 0; f < nb; f++) for (let e = 0; e < 3; e++) if (adj[f * 3 + e] < 0) { const a = B[f * 3 + e], b = B[f * 3 + (e + 1) % 3], i = E.length / 3; E.push(a, b, f); [a, b].forEach(v => { const l = ve.get(v) || []; l.push(i); ve.set(v, l); }); }
    M.bed = E; M.ve = ve; }
}
/* 면 고르기: 찍은 삼각형에서 키움. flat = 같은 평면(법선 4°), smooth = 매끈하게 이어진 곳(이웃 각 25° 아래, 구멍 면) */
const ANG0 = { flat: 4, smooth: 25, edge: 30, eline: 3 };   // 각도 기준 기본값(°) — 대표님 12/15 "일정 각도 이내 자동 선택"
const angOf = (it, mode) => { const a = it && +it.ang; return a > 0 && a < 180 ? a : ANG0[mode] || 25; };
function grow(M, seed, mode, ang) {
  const fn = M.fn, out = new Set([seed]), st = [seed], c0 = Math.cos((mode === 'flat' && ang ? ang : 4) * Math.PI / 180), c1 = Math.cos((mode !== 'flat' && ang ? ang : 25) * Math.PI / 180);
  const s = [fn[seed * 3], fn[seed * 3 + 1], fn[seed * 3 + 2]];
  while (st.length) { const f = st.pop(); for (let e = 0; e < 3; e++) { const g = M.adj[f * 3 + e]; if (g < 0 || out.has(g)) continue;
      const d = mode === 'flat' ? fn[g * 3] * s[0] + fn[g * 3 + 1] * s[1] + fn[g * 3 + 2] * s[2] : fn[g * 3] * fn[f * 3] + fn[g * 3 + 1] * fn[f * 3 + 1] + fn[g * 3 + 2] * fn[f * 3 + 2];
      if (d >= (mode === 'flat' ? c0 : c1)) { out.add(g); st.push(g); } } }
  return out;
}
function nearestFace(M, p) {   // 찍은 점(씨앗)에서 가장 가까운 겉면 삼각형 (다시 격자를 짠 뒤 선택을 되살림)
  const N = M.nodes, B = M.btri; let best = -1, bd = 1e300;
  for (let f = 0; f < B.length / 3; f++) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { const i = B[f * 3 + k] * 3; x += N[i]; y += N[i + 1]; z += N[i + 2]; }
    const d = (x / 3 - p[0]) ** 2 + (y / 3 - p[1]) ** 2 + (z / 3 - p[2]) ** 2; if (d < bd) { bd = d; best = f; } }
  return best;
}
function facesOf(item) {   // 줄(구속·하중·커플링) → 고른 겉면 삼각형 (씨앗마다 다시 키움)
  const M = MESH.get(item.comp); if (!M) return null; const s = new Set();
  if (item.mode === 'edge' || item.mode === 'eline') { edgesOf(item).forEach(i => s.add(M.bed[i * 3 + 2])); return s; }
  if (item.mode === 'nset') { const L = new Set(setLocal(item)); const B = M.btri; for (let f = 0; f < B.length / 3; f++) if (L.has(B[f * 3]) && L.has(B[f * 3 + 1]) && L.has(B[f * 3 + 2])) s.add(f); return s; }
  (item.seeds || []).forEach(sd => { const f = nearestFace(M, sd.p); if (f >= 0) grow(M, f, item.mode || 'flat', angOf(item, item.mode || 'flat')).forEach(x => s.add(x)); });
  return s;
}
/* 쉘 테두리선 고르기: 찍은 점에서 가장 가까운 테두리 모서리 → 꺾임 30° 아래로 이어진 사슬 (구멍 둘레는 한 바퀴) */
function edgeChain(M, p, ang, line) {
  const E = M.bed, N = M.nodes; if (!E || !E.length) return []; let best = -1, bd = 1e300;
  for (let i = 0; i < E.length / 3; i++) { const a = E[i * 3] * 3, b = E[i * 3 + 1] * 3, d = [N[b] - N[a], N[b + 1] - N[a + 1], N[b + 2] - N[a + 2]], w = [p[0] - N[a], p[1] - N[a + 1], p[2] - N[a + 2]], L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
    const t = Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / L)), q = [w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t], dd = q[0] ** 2 + q[1] ** 2 + q[2] ** 2; if (dd < bd) { bd = dd; best = i; } }
  const dir = i => { const a = E[i * 3] * 3, b = E[i * 3 + 1] * 3, d = [N[b] - N[a], N[b + 1] - N[a + 1], N[b + 2] - N[a + 2]], l = Math.hypot(...d) || 1; return d.map(x => x / l); };
  // line = 직선 구간: 찍은 모서리 방향과 ang 안 / 아니면 이웃 모서리끼리 꺾임 ang 안 (원·구멍 둘레는 한 바퀴)
  const c30 = Math.cos((ang || 30) * Math.PI / 180), out = new Set([best]), st = [best], d0 = dir(best);
  while (st.length) { const i = st.pop(), di = line ? d0 : dir(i); for (const v of [E[i * 3], E[i * 3 + 1]]) for (const j of (M.ve.get(v) || [])) { if (out.has(j)) continue; const dj = dir(j); if (Math.abs(di[0] * dj[0] + di[1] * dj[1] + di[2] * dj[2]) >= c30) { out.add(j); st.push(j); } } }
  return [...out];
}
function edgesOf(item) { const M = MESH.get(item.comp); if (!M || !M.bed) return []; const s = new Set(); (item.seeds || []).forEach(sd => edgeChain(M, sd.p, angOf(item, item.mode), item.mode === 'eline').forEach(i => s.add(i))); return [...s]; }
/* 줄 → 절점 (테두리선 모드면 사슬 절점, 아니면 고른 면 절점) */
function nodesOf(item) { const M = MESH.get(item.comp); if (!M) return [];
  if (item.mode === 'edge' || item.mode === 'eline') { const s = new Set(); edgesOf(item).forEach(i => { s.add(M.bed[i * 3]); s.add(M.bed[i * 3 + 1]); }); return [...s]; }
  if (item.mode === 'nset') return setLocal(item);
  const fs = facesOf(item); return fs ? faceNodes(M, fs) : []; }
function halfOk(c, x) { if (!c.half || !c.c) return true; const k = 'xyz'.indexOf(c.half[1]), sg = c.half[0] === '-' ? -1 : 1; return sg * (x[k] - c.c[k]) > 1e-9 * (1 + Math.abs(c.r || 1)); }
function cpNodes(M, c) { return nodesOf(c).filter(v => halfOk(c, [M.nodes[v * 3], M.nodes[v * 3 + 1], M.nodes[v * 3 + 2]])); }
function faceNodes(M, faces) { const s = new Set(); faces.forEach(f => { for (let k = 0; k < 3; k++) s.add(M.btri[f * 3 + k]); }); return [...s]; }

/* 쉘 구멍 테두리: 평면(뉴얼) + 원(Kasa 최소제곱) */
function circleFit(M, ns) {
  if (ns.length < 5) return null; const P = ns.map(v => [M.nodes[v * 3], M.nodes[v * 3 + 1], M.nodes[v * 3 + 2]]), n = P.length, c0 = [0, 1, 2].map(k => P.reduce((a, p) => a + p[k], 0) / n);
  let Sxx = 0, Sxy = 0, Sxz = 0, Syy = 0, Syz = 0, Szz = 0; P.forEach(p => { const x = p[0] - c0[0], y = p[1] - c0[1], z = p[2] - c0[2]; Sxx += x * x; Sxy += x * y; Sxz += x * z; Syy += y * y; Syz += y * z; Szz += z * z; });
  // 가장 작은 고유값 방향 = 평면 법선 (거듭제곱법을 역행렬 없이: 세 축 후보 중 외적 큰 것)
  const r0 = [Sxx, Sxy, Sxz], r1 = [Sxy, Syy, Syz], r2 = [Sxz, Syz, Szz], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let ax = [cr(r0, r1), cr(r0, r2), cr(r1, r2)].sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0]; const la = Math.hypot(...ax); if (!la) return null; ax = ax.map(x => x / la);
  const u0 = Math.abs(ax[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = cr(ax, u0), lu = Math.hypot(...u), e1 = u.map(x => x / lu), e2 = cr(ax, e1);
  let A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bb = [0, 0, 0]; const q = P.map(p => { const d = [p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]]; return [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]]; });
  q.forEach(([x, y]) => { const r = [x, y, 1], w = x * x + y * y; for (let i = 0; i < 3; i++) { bb[i] += r[i] * w; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } });
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(A); if (Math.abs(D) < 1e-30) return null;
  const sol = [0, 1, 2].map(k => det(A.map((row, i) => row.map((v, j) => (j === k ? bb[i] : v)))) / D), cx = sol[0] / 2, cy = sol[1] / 2, r = Math.sqrt(Math.max(0, sol[2] + cx * cx + cy * cy));
  const c = [0, 1, 2].map(k => c0[k] + e1[k] * cx + e2[k] * cy), rms = Math.sqrt(q.reduce((a, [x, y]) => a + (Math.hypot(x - cx, y - cy) - r) ** 2, 0) / n);
  return { c, ax, r, rms };
}
/* ───── 원통 맞춤 (Rust fm_cyl) ───── */
async function cylFit(M, faces) {
  const E = await wasm(), ns = faceNodes(M, faces), P = [], Nn = [];
  const vn = new Map(); faces.forEach(f => { for (let k = 0; k < 3; k++) { const v = M.btri[f * 3 + k], a = vn.get(v) || [0, 0, 0]; a[0] += M.fn[f * 3]; a[1] += M.fn[f * 3 + 1]; a[2] += M.fn[f * 3 + 2]; vn.set(v, a); } });
  ns.forEach(v => { P.push(M.nodes[v * 3], M.nodes[v * 3 + 1], M.nodes[v * 3 + 2]); const a = vn.get(v), l = Math.hypot(...a) || 1; Nn.push(a[0] / l, a[1] / l, a[2] / l); });
  const [pp, np] = put(E, P, Float64Array), [pn, nn] = put(E, Nn, Float64Array), po = E.fm_alloc(64);
  const rc = E.fm_cyl(pp, pn, ns.length, po); const o = Array.from(new Float64Array(E.memory.buffer, po, 8)); E.fm_free(pp, np); E.fm_free(pn, nn); E.fm_free(po, 64);
  if (rc !== 0) return null;
  // 축 방향 가운데: 절점의 축 좌표 평균
  let tmin = 1e30, tmax = -1e30; ns.forEach(v => { const t = (M.nodes[v * 3] - o[0]) * o[3] + (M.nodes[v * 3 + 1] - o[1]) * o[4] + (M.nodes[v * 3 + 2] - o[2]) * o[5]; tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); });
  const tm = (tmin + tmax) / 2; return { c: [o[0] + o[3] * tm, o[1] + o[4] * tm, o[2] + o[5] * tm], ax: [o[3], o[4], o[5]], r: o[6], rms: o[7], len: tmax - tmin, n: ns.length };
}

/* ───── 도구 막대 바꾸기 (FEM 모드) ───── */
let ASM0 = null;
function swapBars(on) {
  if (on && !ASM0) {
    ASM0 = WB.asm;   // 스캔 등 다른 확장이 FEM 동안 tb 를 써 넣어도 원래 Assembly 막대는 건드리지 않음
    WB.asm = { icon: 'wb_assembly', ins: 'FEM', mode: '3d', doc: ASM0.doc, get tb() { return femTb(); }, get name() { return FEM_MODE === 'mesh' ? 'MESH Integrated Control' : 'Analysis Workbench'; }, set tb(v) { } };
  } else if (!on && ASM0) {
    WB.asm = ASM0; ASM0 = null;
  }
  if (on) tbFemReset();
  if (typeof bars === 'function') try { bars(); } catch (e) { }
  markBars();
}
/* 아래 막대 [보기] 한 단추 (대표님 12/16 "메쉬 보기 쉽게 바꾸기. 아래에") — 공용 SWMeshBar, 유동·스캔과 같은 자리 */
const SHOWNM = () => ({ 1: T("면+선", "faces+edges"), 3: T("면만", "faces only"), 4: T("품질 색", "quality colour"), 2: T("선만", "edges only"), 0: T("숨김", "hidden") });
const SHOWKEY = { both: 1, faces: 3, face: 3, quality: 4, q: 4, edges: 2, edge: 2, lines: 2, hidden: 0, hide: 0, off: 0, "면+선": 1, "면만": 3, "품질": 4, "선만": 2, "숨김": 0 };
function femBar() { if (!window.SWMeshBar) return; if (!FEM_ON) return SWMeshBar.clear("fem");
  const L = MESH.size ? qualList() : [], rank = { ok: 0, warn: 1, bad: 2, inverted: 3 }, w = L.reduce((g, q) => (rank[q.verdict] > rank[g] ? q.verdict : g), "ok");
  SWMeshBar.set({ owner: "fem", elem: ELV, label: SHOWNM()[SHOW], title: T("누를 때마다 면+선 → 면만 → 품질 색 → 선만 → 숨김 (글 명령: mesh view)", "Cycles faces+edges → faces only → quality colour → edges only → hidden (command: mesh view)"), onNext: () => ACT.fem_show(), cur: ({ 1: 'both', 3: 'faces', 4: 'quality', 2: 'edges', 0: 'hidden' })[SHOW], onSet: k => showSet(k),
    grade: L.length ? w : "", info: L.length ? L.map(q => q.name + " " + SWMeshQ.short(q)).join(" · ") : (MESH.size ? "" : T("격자 생성 전", "not meshed")), infoTitle: L.map(q => q.name + ": " + SWMeshQ.text(q)).join("\n") }); }
/* 요소 모양 보기 단추(mesh_elemview)·글쇠 Q·글 명령 mesh elemview: 솔버 요소 변 ↔ 그림용 삼각형 분할 */
function elemKinds() { const s = new Set(); MESH.forEach((M, k) => { if (M.imported) { if (IMP && IMP.ty) s.add(String(IMP.ty)); } else s.add(M.hex ? 'C3D8' : M.quad ? 'S4' : M.shell ? 'S3' : 'C3D4'); }); return [...s]; }
function elemView(v) { const k = String(v == null ? '' : v).toLowerCase(); ELV = /^(on|elem|element|quad|요소|켜기|1|true)$/.test(k) ? true : /^(off|tri|triangle|삼각형|끄기|0|false)$/.test(k) ? false : !ELV; markBars(); draw();
  const tri = [...MESH.values()].some(M => !M.imported && !M.quad && !M.hex), ty = elemKinds().join(', ');
  const msg = ELV ? T('요소 모양 보기: 솔버가 푸는 요소 그대로', 'Element view: elements as solved') + (ty ? ' (' + ty + ')' : '') + (tri ? T(' — 삼각형·사면체로 짠 격자는 솔버도 그대로 풉니다. 쉘을 사각형으로 풀려면 mesh elem quad, 밀어낸 고체를 육면체로 풀려면 mesh elem hex 뒤 격자를 다시 만드십시오', ' — triangle/tet meshes are solved as such; use mesh elem quad (shells) or mesh elem hex (extruded solids) and remesh') : '') : T('삼각형 분할 보기: 화면에 그릴 때 쓰는 삼각형까지 보임 (솔버 요소 아님)', 'Triangle view: display triangulation (not the solver elements)');
  tell(msg); return msg; }
function elemSet(kind, nm) { const sk = /^(hex|hexa|c3d8|육면체)$/i.test(String(kind || '')) ? 'hex' : /^(tet|tetra|c3d4|사면체)$/i.test(String(kind || '')) ? 'tet' : null;
  if (sk) { const key = nm && String(nm).toLowerCase(), all = !key || /^(all|전부)$/.test(key), P = MODEL.parts.filter(p => all || p.name.toLowerCase() === key || p.name.toLowerCase().split(' (')[0] === key);
    if (key && !P.length) throw new Error(T('파트 없음: ', 'no part: ') + nm);
    if (all) MODEL.selem = sk; P.forEach(p => { p.selem = sk; const M = MESH.get(p.comp); if (M && !M.shell && !M.imported && (!!M.hex) !== (sk === 'hex')) M.stale = true; }); saveLS(); redrawTree();
    return sk === 'hex' ? T('고체 요소 모양 = 육면체(C3D8·C3D20) — 밀어낸 형상만 육면체로 쓸어 짜고, 그 밖의 형상은 사면체 그대로. mesh make 로 다시 격자', 'solid element shape = hexahedra (C3D8/C3D20) for extruded shapes, tetrahedra otherwise — remesh with mesh make') : T('고체 요소 모양 = 사면체(C3D4·C3D10) — mesh make 로 다시 격자', 'solid element shape = tetrahedra — remesh with mesh make'); }
  const k = /^(tri|triangle|s3|삼각형)$/i.test(String(kind || '')) ? 'tri' : /^(quad|s4|사각형)$/i.test(String(kind || '')) ? 'quad' : null;
  if (!k) return T('요소 모양(쉘 / 고체): ', 'element shape (shell / solid): ') + (MODEL.parts.map(p => { const M = MESH.get(p.comp); return p.name + ' ' + elemOf(p) + ' / ' + solidOf(p) + (M && !M.imported ? T(' → 지금 격자 ', ' → meshed ') + (M.hex ? 'C3D8' : M.quad ? 'S4' : M.shell ? 'S3' : 'C3D4') : ''); }).join(', ') || elemOf(null) + ' / ' + solidOf(null));
  const key = nm && String(nm).toLowerCase(), P = MODEL.parts.filter(p => !key || /^(all|전부)$/.test(key) || p.name.toLowerCase() === key || p.name.toLowerCase().split(' (')[0] === key);
  if (key && !P.length) throw new Error(T('파트 없음: ', 'no part: ') + nm);
  if (!key || /^(all|전부)$/.test(key)) MODEL.elem = k; P.forEach(p => { const o = elemOf(p); p.elem = k; const M = MESH.get(p.comp); if (o !== k && M && M.shell) M.stale = true; }); saveLS(); redrawTree();
  return T(`쉘 요소 모양 = ${k === 'quad' ? '사각형(S4·S8)' : '삼각형(S3·S6)'} — mesh make 로 다시 격자`, `shell element shape = ${k} — remesh with mesh make`); }
function showSet(m) { const k = typeof m === "number" ? m : SHOWKEY[String(m || "").toLowerCase()]; if (k == null || !(k in SHOWNX)) { SHOW = SHOWNX[SHOW]; } else SHOW = k; markBars(); draw(); return SHOWNM()[SHOW]; }
function markBars() {
  document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return;
    b.classList.toggle('on', (n === 'fem_show' && SHOW > 0) || TOOL === n || (n === 'fem_result' && !!RES));
    const ic = icName(n); b.setAttribute('aria-label', T(ic[0], ic[1])); b.title = T(ic[0], ic[1]) + (n === 'fem_def' ? ' — ' + physName() : '');
    if (n === 'fem_def') b.dataset.badge = FEM_ON && FEM_MODE === 'ana' ? T(...(PHYSBADGE[phys()] || PHYSBADGE.static)) : ''; });
  document.querySelectorAll('.ib[data-n="mesh_elemview"]').forEach(b => b.classList.toggle('on', ELV));
  femBar();
}
function enterFem() {
  if (!isProd()) return tell(T('FEM 은 Product(조립) 문서에서 씁니다', 'FEM works in a Product (assembly) document'));
  hook(); FEM_ON = true; swapBars(true); setTimeout(paintTop, 0); ensureView(); view.hidden = false; redrawTree(); draw(); if (MESH.size) setTimeout(() => checkStale(), 300);
  try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
  tell(T('FEM: 조립 트리의 부품을 FEM.1 로 끌어 놓거나, 부품을 고르고 [파트 가져오기] → [격자 생성]', 'FEM: drag components onto FEM.1 (or select and Add Part) → Generate Mesh'));
}
function exitFem(quiet) { if (!FEM_ON) return; if (flowHost() && flowOn()) try { SWFlow.exit(); } catch (e) { } FEM_ON = false; if (window.SWMeshBar) SWMeshBar.clear("fem"); setTimeout(paintTop, 0); setTool(null); swapBars(false); if (view) view.hidden = true; SEL = null; redrawTree();
  if (!quiet) { selProd(); tell(T('어셈블리로 돌아왔습니다 — Product 선택됨, New Part 로 새 파트를 만들 수 있습니다 (FEM.1 을 두 번 누르면 다시 FEM)', 'Back to Assembly — Product selected (double-click FEM.1 to return)')); } }
// 어셈블리로 돌아오면 Product 줄을 선택 색으로 (대표 12/14 23:35)
function selProd() { setTimeout(() => { const r = document.querySelector('#tree .row.k-prod'); if (r && !r.classList.contains('sel')) try { r.click(); } catch (e) { } }, 60); }
// FEM 중 Product 줄(또는 위 Product 탭)을 두 번 누르면 어셈블리로 — 첫 클릭에 트리가 다시 그려져 줄이 바뀌어도 되게 문서 단계에서 받음
function bindBack() {
  if (bindBack.on) return; bindBack.on = true;
  const isBack = t => { if (!t || !t.closest) return false; if (t.closest('#tree .row.k-prod')) return true;
    const tab = t.closest('.doctab'); if (!tab || t.closest('.x, .close')) return false; const n = (tab.textContent || '').replace(/[×✕]/g, '').trim(); const pn = prodName();
    return !!n && (n === pn || /^Product/i.test(n) && !/\.CAT/i.test(n)); };
  const go = e => { if (!FEM_ON || !isBack(e.target)) return; e.stopImmediatePropagation(); e.preventDefault(); exitFem(); };
  document.addEventListener('click', e => { if (e.detail >= 2) go(e); }, true);
  document.addEventListener('dblclick', go, true);
}
const setWB0 = window.setWB;
if (typeof setWB0 === 'function') window.setWB = (k, m) => { if (FEM_ON && k !== 'asm') exitFem(true); setWB0(k, m); setTimeout(() => { try { paintTop(); } catch (e) { } }, 0); };

/* ───── 트리: Product 아래 FEM.1 ───── */
const GL = { fem: '▦', grp: '▸', part: '◧', mesh: '▲', loc: '◎', bc: '⊥', cp: '⊕', dim: '↔', def: '≡' };
const CLOSED = {};
let treeBusy = false;
function rowEl(cls, label, glyph, kids, id, extra) {
  const li = document.createElement('li'), r = document.createElement('div');
  r.className = 'row femrow ' + cls + (SEL && SEL.id === id ? ' sel' : ''); r.dataset.femid = id;
  r.innerHTML = `<span class="tw">${kids ? (CLOSED[id] ? '+' : '−') : ''}</span><span class="gl">${glyph}</span><span class="nm">${label}${extra ? ` <small style="opacity:.75;font-weight:normal">${extra}</small>` : ''}</span>`;
  li.append(r); r.querySelector('.tw').onclick = e => { e.stopPropagation(); CLOSED[id] = !CLOSED[id]; redrawTree(); };
  return [li, r];
}
function buildFemTree() {
  const P = MODEL.parts, MS = [...MESH.values()];
  const [root, rr] = rowEl('k-fem', esc(MODEL.name), GL.fem, true, 'fem', FEM_ON ? T('작업 중', 'active') : T('두 번 누르면 FEM', 'double-click'));
  rr.title = T('두 번 누르면 FEM 작업대 / 부품 줄을 여기로 끌어 놓으면 FEM 파트로', 'Double-click: FEM workbench · drop components here');
  rr.ondblclick = e => { e.stopPropagation(); FEM_ON ? tell(T('FEM 작업 중 — Product 줄을 두 번 누르면 어셈블리로', 'In FEM — double-click the Product row to go back')) : enterFem(); };
  rr.onclick = e => { e.stopPropagation(); pick({ k: 'fem', id: 'fem' }); };
  rr.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: FEM_ON ? T('FEM 나가기', 'Exit FEM') : T('FEM 작업대로', 'Enter FEM'), fn: () => (FEM_ON ? exitFem() : enterFem()) }, { sep: true },
    { label: T('고른 부품 가져오기', 'Add Selected Component'), fn: ACT.fem_add_part }, { label: T('격자 생성', 'Generate Mesh'), fn: ACT.fem_mesh }, { label: T('해석 입력 내보내기 (.inp)', 'Export Solver Input (.inp)'), fn: ACT.fem_export },
    { sep: true }, { label: T('FEM 정의 저장', 'Save FEM Definition'), fn: ACT.fem_save }, { label: T('FEM 정의 열기', 'Open FEM Definition'), fn: ACT.fem_open }, { label: T('FEM 모두 지우기', 'Clear FEM'), fn: () => { MODEL = blank(); MESH.clear(); RES = null; saveLS(); redrawTree(); draw(); } }], e.clientX, e.clientY); };
  // 끌어 놓기: asm.js 가 부품 줄 dragstart 때 text/plain 에 부품 번호를 넣음
  rr.ondragover = e => { e.preventDefault(); rr.classList.add('dropok'); };
  rr.ondragleave = () => rr.classList.remove('dropok');
  rr.ondrop = e => { e.preventDefault(); e.stopPropagation(); rr.classList.remove('dropok'); let id = NaN; try { id = parseInt(e.dataTransfer.getData('text/plain'), 10); } catch (x) { } if (isFinite(id)) addPart(id); };
  if (CLOSED.fem) return root;
  const ul = document.createElement('ul'); root.append(ul);
  const group = (key, label, glyph, items, mk, extra) => { const [li, r] = rowEl('k-femg', label, glyph, items.length, 'g:' + key, extra != null ? extra : (items.length ? items.length + T('개', '') : T('없음', 'none')));
    r.onclick = e => { e.stopPropagation(); pick({ k: 'grp', id: 'g:' + key }); };
    if (items.length && !CLOSED['g:' + key]) { const u = document.createElement('ul'); items.forEach(it => u.append(mk(it))); li.append(u); } ul.append(li); };
  const miss = defMissing();
  { const [li, r] = rowEl('k-femdef', 'Analysis Definition', GL.def, false, 'def', miss ? T(`8항목 중 ${miss}칸 비어 있음`, `${miss} of 8 empty`) : T('8항목 모두 적음', 'all 8 filled'));
    r.onclick = e => { e.stopPropagation(); pick({ k: 'def', id: 'def' }); }; r.ondblclick = e => { e.stopPropagation(); ACT.fem_def(); }; ul.append(li); }
  group('parts', 'Parts', GL.grp, P, p => { const [li, r] = rowEl('k-femp', esc(p.name), GL.part, false, 'p:' + p.comp, `${MESH.get(p.comp) && MESH.get(p.comp).shell ? T('쉘 두께 ', 'shell t ') + (p.t || 1) + ' mm · ' : ''}h ${p.h} / min ${p.hmin} / ${T('성장', 'growth')} ${p.grow} · E ${p.E} · ν ${p.nu}`);
    r.onclick = e => { e.stopPropagation(); pick({ k: 'part', id: 'p:' + p.comp, comp: p.comp }); }; r.ondblclick = e => { e.stopPropagation(); sizeDlg(p); };
    r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: T('격자 크기...', 'Mesh Size...'), fn: () => sizeDlg(p) }, { label: T('이 파트만 격자 생성', 'Mesh This Part'), fn: () => doMesh([p]) }, { sep: true }, { label: T('FEM 에서 빼기', 'Remove from FEM'), fn: () => delPart(p) }], e.clientX, e.clientY); };
    return li; });
  group('mesh', 'Mesh', GL.grp, P.filter(p => MESH.has(p.comp)), p => { const M = MESH.get(p.comp), s = M.st;
    const [li, r] = rowEl('k-femm' + (M.stale ? ' femstale' : ''), esc(p.name) + (M.shell ? (M.quad ? ' Quad' : ' Tri') + ' Shell Mesh (' + T('두께 ', 't ') + (p.t || 1) + ' mm)' : M.hex ? ' Hexa Mesh' : ' Tetra Mesh'), GL.mesh, false, 'm:' + p.comp, (M.stale ? T('⚠ 파트가 바뀜 — 다시 생성 · ', '⚠ part changed — remesh · ') : '') + `${T('절점', 'nodes')} ${fmtN(MODEL.order === 2 ? M.nodes2.length / 3 : s[0])} · ${T('요소', 'elem')} ${fmtN(s[1])} · ${etype(M)}${M.shell ? ' t ' + (p.t || 1) + ' mm' : ''} · ${M.q ? SWMeshQ.short(M.q) : 'q ' + s[3].toFixed(2)}${M.shell ? '' : ' · ' + methShort(M.meth)}`); r.title = (M.shell ? '' : T('격자 방식: ', 'Meshing: ') + methName(M.meth) + '\n') + (M.q ? SWMeshQ.text(M.q) : '');
    r.onclick = e => { e.stopPropagation(); pick({ k: 'mesh', id: 'm:' + p.comp, comp: p.comp }); }; return li; }, MS.length ? null : T('격자 생성 전', 'not meshed'));
  group('loc', 'Local Sizes', GL.grp, MODEL.locals, l => item(l, GL.loc, `r ${l.r} · h ${l.h}`, () => localDlg(l)));
  // 읽은 .inp 의 구속·하중·결합도 같은 묶음에 (대표님 12/15 "위쪽 속성과 통합")
  const imp = ks => (IMP ? IMP.items.map((it, i) => ({ imp: i, it })).filter(o => ks.includes(o.it.k)) : []);
  MX(); group('bc', phys() === 'thermal' ? T('온도 조건', 'Temperatures') : 'Restraints', GL.grp, [...MODEL.bcs.filter(b => b.type === 'fixed' || b.type === 'disp'), ...MODEL.nbcs.filter(c => c.type !== 'force').map(c => ({ nb: c })), ...imp(['bc'])], b => b.it ? impRow(b.imp) : b.nb ? nbcRow(b.nb) : item(b, GL.bc, bcText(b), () => bcDlg(b)));
  group('ld', phys() === 'thermal' ? T('열 조건 (열량·열유속)', 'Heat (total, flux)') : 'Loads', GL.grp, [...MODEL.bcs.filter(b => b.type === 'force' || b.type === 'pressure'), ...MODEL.nbcs.filter(c => c.type === 'force').map(c => ({ nb: c })), ...imp(['ld', 'pr'])], b => b.it ? impRow(b.imp) : b.nb ? nbcRow(b.nb) : item(b, GL.bc, bcText(b), () => bcDlg(b)));
  group('cp', 'Couplings', GL.grp, [...MODEL.cps, ...MODEL.scps.map(c => ({ sc: c })), ...imp(['cp', 'eq'])], c => c.it ? impRow(c.imp) : c.sc ? scpRow(c.sc) : item(c, GL.cp, `Ø${f3(c.r * 2)} → ${c.rp} · ${c.kind === 'dist' ? 'Distributing' : 'Kinematic'}${cpLoadText(c)}`, () => cpDlg(c)));
  const autoDims = P.map(p => { const M = MESH.get(p.comp); return M ? { id: 'ad:' + p.comp, name: p.name, auto: true, txt: `${f3(M.hi[0] - M.lo[0])} × ${f3(M.hi[1] - M.lo[1])} × ${f3(M.hi[2] - M.lo[2])} mm` } : null; }).filter(Boolean);
  group('dim', 'Dimensions', GL.grp, [...autoDims, ...MODEL.dims, ...MODEL.cps.map(c => ({ id: 'cd:' + c.id, name: c.name, auto: true, txt: `Ø ${f3(c.r * 2)} mm (rms ${f3(c.rms)})` }))], d => d.auto
    ? rowEl('k-femd', esc(d.name), GL.dim, false, d.id, d.txt)[0] : item(d, GL.dim, `${f3(d.val)} mm`, () => dimDlg(d)));
  setTreeRows(group); matRows(group); setTimeout(femBar, 0);
  if (IMP) { const [gli, gr] = rowEl('k-femg', IMP.fmt === 'k' ? 'Imported .k (LS-DYNA)' : 'Imported .inp', '⇩', false, 'g:imp', `${esc(IMP.name)} · ${T('절점', 'nodes')} ${fmtN(IMP.nn)} · ${T('요소', 'elem')} ${fmtN(IMP.ne)} (${esc(IMP.ty)})`);
    gr.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: T('읽은 .inp 닫기', 'Close imported .inp'), fn: () => { IMP = null; MESH.delete(IKEY); RES = null; redrawTree(); draw(); } }], e.clientX, e.clientY); };
    if (IMP.fmt === 'k' && !CLOSED['g:imp']) { const u = document.createElement('ul'); IMP.items.forEach((it, i) => { if (/^k[pcmx]$/.test(it.k)) u.append(impRow(i)); }); gli.append(u); }
    ul.append(gli); }
  femExtraRows(ul);
  if (RES) { const [li, r] = rowEl('k-femr', T('결과: ', 'Result: ') + esc(RES.name), '▤', false, 'res', `${colName(RES.col)} · ${f3(RES.min)} ~ ${f3(RES.max)}`); r.onclick = e => { e.stopPropagation(); resDlg(); }; ul.append(li); }
  // 12/16 대표님: 두 머리줄 — 「MESH 통합 제어」(파트·격자·도메인 세트·기준점·치수) / 「해석 조건」(정의·구속·하중·결합·시간 이력·풀기·결과), 137번
  { const fid = li => (li.querySelector(':scope > .row') || {}).dataset?.femid || '', isMesh = li => /^g:(parts|mesh|loc|dim|ns|rp)/i.test(fid(li)), isMat = li => /^g:mat/.test(fid(li)), kids = [...ul.children];
    const TY = { static: T('구조', 'Structural'), modal: T('진동', 'Vibration'), frf: T('주파수 응답', 'Frequency response'), flow: T('유동', 'Flow'), em_static: T('전자기장', 'Electromagnetic') };
    const head = (id, label, glyph, list, extra) => { const [li, r] = rowEl('k-femh', label, glyph, list.length, id, extra); r.onclick = e => { e.stopPropagation(); pick({ k: 'grp', id }); }; if (list.length && !CLOSED[id]) { const u = document.createElement('ul'); list.forEach(x => u.append(x)); li.append(u); } return li; };
    ul.replaceChildren(head('h:mesh', T('MESH 통합 제어', 'MESH Integrated Control'), '▦', kids.filter(isMesh), ''), head('h:mat', T('소재', 'Material'), '◆', kids.filter(isMat), ''), head('h:ana', T('해석 조건', 'Analysis Conditions'), '⚙', kids.filter(l => !isMesh(l) && !isMat(l)), physName().replace(/ — /, ' ') + (MODEL.ideal && MODEL.ideal !== 'auto' ? ' · ' + idealName(MODEL.ideal) : '') + (optText() ? ' · ' + optText() : ''))); }
  return root;
}
/* 자유도 번호를 말로 — 대표님 12/15 "1 2 3 이 무엇인지 설명 가능하게" */
const DOFW = d => ({ 1: T('X 이동', 'X move'), 2: T('Y 이동', 'Y move'), 3: T('Z 이동', 'Z move'), 4: T('X축 회전', 'X rot'), 5: T('Y축 회전', 'Y rot'), 6: T('Z축 회전', 'Z rot') }[d] || String(d));
function dofWords(d1, d2) { const a = []; for (let d = d1; d <= (d2 || d1); d++) a.push(d); if (a.every(d => d <= 3)) return a.map(d => 'XYZ'[d - 1]).join('·') + T(' 방향', ' dir'); return a.map(DOFW).join('·'); }
function setRole(it) {   // 세트 이름·절점 수로 역할 짐작 (C(T) 관례)
  const n = String(it.set || '').toUpperCase(), one = it.nodes && it.nodes.length === 1;
  const isRP = one && IMP && IMP.items.some(o => o.k === 'cp' && o.cpl && +o.cpl.rp === +it.nodes[0]);
  if (/^LIG|SYM|LIGAMENT/.test(n)) return T('대칭면 (균열 앞 리거먼트 — 반쪽 모델의 잘린 면)', 'Symmetry plane (ligament ahead of crack)');
  if (/^FIX/.test(n)) return T('강체 이동 막기 (한 점만 잡아 미끄러지지 않게)', 'Stops rigid-body motion');
  if (/PINTOP|LOAD|TOP/.test(n)) return T('하중점 (핀을 당기는 자리)', 'Load point (pin pulled here)');
  if (/PILOT|^RP/.test(n) || isRP) return T('핀 기준점 (RP — 핀 구멍 둘레가 이 점에 묶임)', 'Pin reference point (RP)');
  return '';
}
function bcWords(it) { const w = dofWords(it.d1, it.d2); return it.v ? T(`${w} ${it.v} mm 강제 이동`, `${w} displaced ${it.v} mm`) : T(`${w} 고정`, `${w} fixed`); }
function impLabel(it) {
  if (it.k === 'bc') return `${it.set} · ${bcWords(it)}`;
  if (it.k === 'ld') return `${it.set} · ${dofWords(it.d)} ${T('힘', 'force')} ${it.v} N${it.nodes && it.nodes.length > 1 ? ' ×' + it.nodes.length : ''}`;
  return it.label;
}
function impRow(i) {
  const it = IMP.items[i], [li, r] = rowEl('k-femi', esc(impLabel(it)) + (setRole(it) ? ' <small style="opacity:.75">— ' + esc(setRole(it).split(' (')[0]) + '</small>' : '') + ' <small style="opacity:.6">(' + (IMP.fmt === 'k' ? '.k' : '.inp') + ')</small>', { bc: '⊥', ld: '↓', pr: '⇊', cp: '⊕', eq: '=', kp: '▣', kc: '⇄', km: '↕', kx: it.lvl === 'err' ? '✖' : it.lvl === 'warn' ? '!' : '✓' }[it.k], false, 'imp:' + i, it.nodes ? `${T('절점', 'nodes')} ${it.nodes.length}` : it.elems ? `${T('요소', 'elem')} ${it.elems.length}` : '');
  r.onclick = e => { e.stopPropagation(); SEL = { k: 'imp', id: 'imp:' + i, i }; redrawTree(); draw(); if ($id('femwin-prop')) impProp(i); };
  r.ondblclick = e => { e.stopPropagation(); SEL = { k: 'imp', id: 'imp:' + i, i }; redrawTree(); draw(); impProp(i); };
  r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: T('속성...', 'Properties...'), fn: () => impProp(i) }, { label: T('지우기', 'Delete'), shortcut: 'Del', fn: () => delImp(i) }, { label: it.off ? T('켜기 (내보내기에 다시 넣음)', 'Turn on') : T('끄기 (내보낼 때 주석으로 — 직접 다시 넣어 볼 때)', 'Turn off (commented out on export)'), fn: () => { it.off = !it.off; redrawTree(); draw(); } }], e.clientX, e.clientY); };
  if (it.off) { r.style.opacity = '.45'; r.querySelector('.nm').style.textDecoration = 'line-through'; }
  return li;
}
/* 읽은 .inp 줄의 속성 창 — 값을 고치면 .inp 원문 줄도 고쳐짐(다시 내보내기에 반영) */
function impProp(i) {
  const it = IMP.items[i]; if (!it) return; const M = MESH.get(IKEY), P = id => { const j = M && M.idx.get(+id); return j == null ? null : [M.nodes[j * 3], M.nodes[j * 3 + 1], M.nodes[j * 3 + 2]]; };
  const kind = { bc: T('구속 (*BOUNDARY)', 'Restraint (*BOUNDARY)'), ld: T('절점 힘 (*CLOAD)', 'Nodal force (*CLOAD)'), pr: T('분포 하중 (*DLOAD)', 'Distributed load (*DLOAD)'), cp: T('결합 (*COUPLING)', 'Coupling (*COUPLING)'), eq: '*EQUATION', kp: T('파트·도메인 (*PART)', 'Part / domain (*PART)'), kc: T('상호작용 (*CONTACT)', 'Interaction (*CONTACT)'), km: T('금형 운동·하중', 'Tool motion / load'), kx: T('점검', 'Check') }[it.k];
  const DOF = d => ({ 1: 'ux', 2: 'uy', 3: 'uz', 4: 'rx', 5: 'ry', 6: 'rz' }[d] || d);
  const ns = it.nodes || (it.cpl ? [] : []), list = ns.slice(0, 400).join(', ') + (ns.length > 400 ? ' …' : '');
  const inp = (k, v, w) => `<input data-k="${k}" value="${esc(String(v))}" style="width:${w || 80}px">`;
  let rows = `<p class="nt"><b>${kind}</b></p>`;
  if (it.set != null) rows += `<label>${T('절점·요소 세트 ', 'Set ')}<b>${esc(it.set)}</b></label>`;
  const role = setRole(it); if (role) rows += `<label>${T('역할 ', 'Role ')}<b>${esc(role)}</b></label>`;
  if (it.k === 'bc') rows += `<label>${T('뜻 ', 'Meaning ')}<b>${esc(bcWords(it))}</b></label><label>${T('자유도 번호 ', 'DOF no. ')}${inp('d1', it.d1, 40)} ~ ${inp('d2', it.d2, 40)} <small>(${esc(dofWords(it.d1, it.d2))})</small></label><label>${T('변위 값 (mm, 0 = 고정) ', 'Displacement (mm, 0 = fixed) ')}${inp('v', it.v)}</label>`;
  if (it.k === 'ld') rows += `<label>${T('방향 번호 ', 'Direction no. ')}${inp('d', it.d, 40)} <small>(${esc(dofWords(it.d))})</small></label><label>${T('힘 N (절점마다) ', 'Force N (per node) ')}${inp('v', it.v)}</label>`;
  if (it.k === 'pr') rows += `<label>${esc(it.lab)} ${T('값 ', 'value ')}${inp('v', it.v)}</label>`;
  if (it.k === 'cp') { const c = it.cpl, p = P(c.rp); rows += `<label>${T('기준점 RP ', 'Reference node ')}<b>${esc(c.rp)}</b>${p ? ` (${p.map(f3).join(', ')})` : ''}</label><label>${T('면 ', 'Surface ')}<b>${esc(c.surf)}</b> · ${c.kind === 'KINEMATIC' ? 'Kinematic' : 'Distributing'}</label>`; }
  if (it.k === 'bc' || it.k === 'ld') rows += `<p class="nt" style="margin:2px 0">${T('자유도 번호: 1 = X 이동, 2 = Y 이동, 3 = Z 이동, 4·5·6 = X·Y·Z 축 회전', 'DOF: 1 = X, 2 = Y, 3 = Z move, 4·5·6 = rotation about X·Y·Z')}</p>`;
  if (ns.length === 1) { const p = P(ns[0]); rows += `<label>${T('절점 번호 ', 'Node no. ')}<b>${esc(ns[0])}</b>${p ? ` (${p.map(f3).join(', ')} mm)` : ''}</label>`; }
  else if (ns.length) rows += `<label>${T('절점 번호', 'Node numbers')} (${ns.length}${T('개', '')})</label><div style="max-height:90px;overflow:auto;font:11px monospace;background:#fff;border:1px solid #ccd;padding:3px;word-break:break-all">${esc(list)}</div>`;
  if (it.elems) rows += `<label>${T('요소', 'Elements')} ${it.elems.length}${T('개', '')}</label>`;
  if (it.info) rows += it.info.map(x => `<label>${esc(x)}</label>`).join('');
  if (it.ln != null && IMP.lines) rows += `<label>${T('.inp 원문 줄 ', '.inp line ')}${it.ln + 1}</label><div data-k="raw" style="font:11px monospace;background:#fff;border:1px solid #ccd;padding:3px">${esc(IMP.lines[it.ln])}</div>`;
  if (it.k === 'bc' || it.k === 'ld' || it.k === 'pr') rows += `<p class="nt">${T('값을 고치면 바로 .inp 줄에 들어갑니다 — [해석 입력 내보내기]로 저장', 'Edits go straight into the .inp line — save with Export')}</p>`;
  const b = fwin('prop', T('속성 — ', 'Properties — ') + impLabel(it), rows);
  b.querySelectorAll('input[data-k]').forEach(e => e.onchange = () => {
    const g = k => { const x = b.querySelector(`[data-k=${k}]`); return x ? x.value.trim() : ''; }, num = k => +g(k);
    if (it.k === 'bc') { if (![num('d1'), num('d2'), num('v')].every(isFinite)) return; it.d1 = num('d1'); it.d2 = num('d2'); it.v = num('v'); IMP.lines[it.ln] = `${it.set}, ${it.d1}, ${it.d2}, ${it.v}`; it.label = impLabel(it); }
    if (it.k === 'ld') { if (![num('d'), num('v')].every(isFinite)) return; it.d = num('d'); it.v = num('v'); IMP.lines[it.ln] = `${it.set}, ${it.d}, ${it.v}`; it.label = impLabel(it); }
    if (it.k === 'pr') { if (!isFinite(num('v'))) return; it.v = num('v'); IMP.lines[it.ln] = `${it.set}, ${it.lab}, ${it.v}`; it.label = `${it.set} · ${it.lab} = ${it.v}`; }
    IMP.text = IMP.lines.join('\n'); IMP.dirty = true; redrawTree(); draw(); impProp(i); tell(T('.inp 줄을 고쳤습니다 — [해석 입력 내보내기]로 저장하십시오', '.inp line changed — save with Export'));
  });
}
function item(o, glyph, extra, edit) {
  const [li, r] = rowEl('k-femi', esc(BCT[o.type] ? bcName(o) : o.name), glyph, false, o.id, extra);
  r.onclick = e => { e.stopPropagation(); pick({ k: 'item', id: o.id }); };
  r.ondblclick = e => { e.stopPropagation(); edit(); };
  r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); pick({ k: 'item', id: o.id }); menu([{ label: T('정의...', 'Definition...'), fn: edit }, { label: T('지우기', 'Delete'), shortcut: 'Del', fn: () => delItem(o.id) }], e.clientX, e.clientY); };
  return li;
}
const bcText = b => phys() === 'em_static' && b.type === 'fixed' ? `V = ${b.volt || 0} V` : phys() === 'thermal' ? (b.type === 'fixed' ? `T = ${b.temp == null ? 20 : b.temp} °C` : b.type === 'force' ? `Q = ${b.q || 0} W` : b.type === 'pressure' ? `q = ${b.qf || 0} W/m²` : '—') : b.type === 'fixed' ? T('면 고정', 'faces fixed') : b.type === 'disp' ? `u = (${['ux', 'uy', 'uz'].map(k => b[k] === '' || b[k] == null ? '–' : b[k]).join(', ')})`
  : b.type === 'force' ? `F = (${b.fx || 0}, ${b.fy || 0}, ${b.fz || 0}) N` : `p = ${b.p || 0} MPa`;
const cpLoadText = c => { const u = ['ux', 'uy', 'uz', 'rx', 'ry', 'rz'].filter(k => c[k] !== '' && c[k] != null), f = ['fx', 'fy', 'fz'].filter(k => +c[k]); return (u.length ? ` · u(${u.map(k => k + '=' + c[k]).join(',')})` : '') + (f.length ? ` · F(${f.map(k => k + '=' + c[k]).join(',')})` : ''); };
const defMissing = () => ['target', 'solver', 'eq', 'bc', 'geom', 'mesh', 'size', 'conv'].filter(k => !String(MODEL.def[k] || '').trim() && !autoDef(k)).length;
function autoDef(k) {   // 트리에서 자동으로 채울 수 있는 칸
  if (k === 'bc') return MODEL.bcs.length || MODEL.cps.length ? MODEL.bcs.map(b => bcName(b) + ' ' + bcText(b)).concat(MODEL.cps.map(c => c.name + ' Ø' + f3(c.r * 2) + ' → ' + c.rp + cpLoadText(c))).join('; ') : '';
  if (k === 'mesh') { const L = MODEL.parts.filter(p => MESH.has(p.comp)).map(p => { const M = MESH.get(p.comp), s = M.st; return `${p.name}: ${etype(M)} ${fmtN(s[1])}, ` + (M.q ? SWMeshQ.text(M.q) : `q_min ${s[3].toFixed(3)}, q_avg ${s[4].toFixed(3)}`) + (M.shell ? `, 두께 ${p.t || 1} mm` : `, 음수 부피 ${s[6]}`); }); return L.join('; '); }
  if (k === 'geom') { const L = MODEL.parts.filter(p => MESH.has(p.comp)).map(p => { const M = MESH.get(p.comp); return `${p.name}: ${f3(M.hi[0] - M.lo[0])}×${f3(M.hi[1] - M.lo[1])}×${f3(M.hi[2] - M.lo[2])} mm, ` + (M.shell ? `A ${f3(M.st[11])} mm²` : `V ${f3(M.st[11])} mm³`); }).concat(MODEL.dims.map(d => `${d.name} ${f3(d.val)}`)); return L.join('; '); }
  if (k === 'size') return MODEL.parts.map(p => { const M = MESH.get(p.comp); return `${p.name} h ${p.h}` + (M && M.q ? ` (실제 평균 변 ${M.q.havg.toFixed(3)}, ${M.q.hmin.toFixed(3)}~${M.q.hmax.toFixed(3)} mm)` : ''); }).concat(MODEL.locals.map(l => `${l.name} h ${l.h} (r ${l.r})`)).join('; ');
  return '';
}
function redrawTree() {
  const box = $id('tree'); if (!box) return;
  const old = box.querySelector('li.femroot'); if (old) old.remove();
  const rootRow = box.querySelector(':scope > ul > li > .row.k-prod'); if (!rootRow) return;
  if (!isProd()) return;
  if (!FEM_ON) return;   // 트리에는 FEM 을 켰을 때만 (대표 12/15: 위 [FEM] 단추를 누르면 트리 아래에 생김)
  const li0 = rootRow.parentElement; let ul = li0.querySelector(':scope > ul'); if (!ul) return;   // Product 줄이 접혀 있으면 붙이지 않음
  treeBusy = true; try { const li = buildFemTree(); li.classList.add('femroot'); ul.append(li); } finally { treeBusy = false; }
  // FEM 모드에서 Product 줄 두 번 = 어셈블리로
}
function watchTree() {
  const box = $id('tree'); if (!box || watchTree.on) return; watchTree.on = true;
  new MutationObserver(() => { if (treeBusy) return; if (!box.querySelector('li.femroot')) redrawTree(); }).observe(box, { childList: true });
}
function pick(s) { SEL = s; redrawTree(); draw(); }
function menu(items, x, y) { if (typeof closeMenus === 'function') closeMenus(); if (typeof popMenu === 'function') popMenu(items, x, y); }

/* ───── 파트 ───── */
function selComp() {
  const s = st(), a = s && s.ext && s.ext.asm; const id = a && a.sel && !a.sel.group ? a.sel.id : null;
  if (id != null && compOf(id)) return id;
  const M = window.SW && SW.selection ? SW.selection() : []; for (const m of M) { const c = compOf(typeof m.id === 'number' ? m.id : parseInt(String(m.id).replace(/\D+/g, ''), 10)); if (c) return c.id; }
  return null;
}
function addPart(id) {
  const c = compOf(id); if (!c) return tell(T('부품(파트) 줄을 끌어 놓으십시오', 'Drop a component row'));
  if (MODEL.parts.some(p => p.comp === id)) return tell(c.name + T(' 은(는) 이미 FEM 에 있습니다', ' is already in FEM'));
  dropImp(T('새 파트를 넣어', 'a part was added'));
  MODEL.parts.push({ comp: id, name: c.name, h: 0, hmin: 0, grow: 1.3, E: 210000, nu: 0.3, mat: 'Steel', ...(MODEL.ideal === 'shell' && +MODEL.thick > 0 ? { t: +MODEL.thick } : {}) });   // 12/25 164번: analysis model shell t= 뒤에 넣는 파트도 그 두께
  const p = MODEL.parts[MODEL.parts.length - 1];
  // 기본 h: 외곽 대각선/20 (메쉬를 받아 상자를 알기 전에는 엔진 삼각형 수로 어림 못 하므로 첫 격자 때 정함)
  saveLS(); redrawTree(); tell(c.name + T(' → FEM 파트. 크기를 정하지 않으면 외곽 대각선/20 으로 짭니다', ' → FEM part. Default size = bounding diagonal / 20'));
  return p;
}
/* 읽은 .inp 와 CAD 파트 격자는 한 모델에 섞지 않음 — 대표님 12/15 "기존 해석 지우고 했는데 쓸데없는 구속이 남음" */
function dropImp(why) { if (!IMP) return; const n = IMP.name; IMP = null; MESH.delete(IKEY); RES = null; GROW = null; STG = null; MX(); MODEL.nsets = MODEL.nsets.filter(s => s.comp !== IKEY);
  tell(T(`${why} 읽었던 해석 입력(${n})과 그 구속·하중·결합을 트리에서 뺐습니다`, `Imported .inp (${n}) and its BCs were removed because ${why}`)); }
/* 읽은 .inp 구속 줄 지우기: 원문 줄을 주석으로 (결합은 *KINEMATIC·자유도 줄까지) */
function delImp(i) { const it = IMP && IMP.items[i]; if (!it) return; if (it.ln != null && IMP.lines) { const L = IMP.lines, ks = [it.ln]; if (it.k === 'cp') for (let j = it.ln + 1; j < L.length; j++) { const t = L[j].trim(); if (/^\*(KINEMATIC|DISTRIBUTING)/i.test(t) || (t && t[0] !== '*' && !t.startsWith('**'))) ks.push(j); else if (t && t[0] === '*' && !t.startsWith('**')) break; }
    ks.forEach(j => { L[j] = '** deleted: ' + L[j]; }); IMP.text = L.join('\n'); IMP.dirty = true; }
  IMP.items.splice(i, 1); SEL = null; $id('femwin-prop')?.remove(); redrawTree(); draw(); tell(T(`지웠습니다: ${it.label} — [해석 입력 내보내기]에서 그 줄은 주석으로 나갑니다`, `Deleted: ${it.label}`)); }
function delPart(p) { MODEL.parts = MODEL.parts.filter(x => x !== p); MESH.delete(p.comp); ['locals', 'bcs', 'cps'].forEach(k => { MODEL[k] = MODEL[k].filter(x => x.comp !== p.comp); }); saveLS(); redrawTree(); draw(); }
function delItem(id) { MX(); ['locals', 'bcs', 'cps', 'dims', 'nsets', 'rps', 'scps', 'nbcs', 'amps'].forEach(k => { MODEL[k] = MODEL[k].filter(x => x.id !== id); }); if (SEL && SEL.id === id) SEL = null; saveLS(); redrawTree(); draw(); }
ACT.fem_add_part = () => { const id = selComp(); if (id == null) return tell(T('조립 트리나 3D 에서 부품을 먼저 고르십시오 (또는 부품 줄을 FEM.1 로 끌어 놓기)', 'Select a component first (or drag its row onto FEM.1)')); addPart(id); };

/* ───── 창 ───── */
function dlg(title, html, ok, keep) {   // keep: 확인 = 적용(창 유지), 취소 = 닫기 — 대표님 12/15 결과 창
  const d = typeof win === 'function' ? win(title) : null; if (!d) return null;
  const b = document.createElement('div'); b.className = 'femdlg'; b.innerHTML = html; d.append(b);
  const bt = document.createElement('div'); bt.className = 'fembtn'; bt.innerHTML = keep ? `<button data-a="ok">${T('적용', 'Apply')}</button><button data-a="no">${T('닫기', 'Close')}</button>` : `<button data-a="ok">OK</button><button data-a="no">${T('취소', 'Cancel')}</button>`; d.append(bt);
  bt.querySelector('[data-a=ok]').onclick = () => { if (ok(b) !== false && !keep) { d.remove(); setTool(null); } };
  bt.querySelector('[data-a=no]').onclick = () => { d.remove(); setTool(null); PREV = null; draw(); };
  // 찍는 동안 형상을 가리지 않게 3D 오른쪽 위(도구 막대 옆)로
  requestAnimationFrame(() => requestAnimationFrame(() => { const v = $id('view'), rt = $id('rtb'); if (!v) return; const r = v.getBoundingClientRect(), w = d.offsetWidth, x0 = rt && rt.getBoundingClientRect().width ? rt.getBoundingClientRect().left : r.right;
    d.style.left = Math.max(8, x0 - w - 12) + 'px'; d.style.top = Math.max(8, r.top + 8) + 'px'; }));
  return b;
}
const inp = (k, label, v, unit, w) => `<label>${label}<input data-k="${k}" value="${esc(v == null ? '' : v)}" style="width:${w || 80}px">${unit ? ' <span class="u">' + unit + '</span>' : ''}</label>`;
const val = (b, k) => { const e = b.querySelector(`[data-k="${k}"]`); return e ? e.value.trim() : ''; };
/* ───── 소재 (대표님 12/16 "소재 부분을 넣고 소재에 대한 정의 하는 것을 따로", "강성·마찰·감쇠 … 파트나 메쉬에 적용", 137번 8장) ─────
   MODEL.mats = [{ name, kind:'solid'|'fluid', E MPa, nu, rho t/mm³, sy MPa(항복, 비선형 때), mu(마찰), alpha·beta(레일리 감쇠),
                   visc Pa·s, vmodel:'newton'|'power'|'carreau', k·n(멱법칙), sigma N/m(표면장력), theta °(접촉각), note }]
   파트에는 p.matRef = 소재 이름, 옛 코드와 맞게 p.mat·E·nu·rho 도 복사. 단위 mm·t·s·N·MPa (유체 점도·표면장력은 SI 그대로) */
/* 12/25 대표님 "소재 물성 … 쭉 다 올려놔야 돼", "나중에 리서치해서 찾으면 늦다, 기본으로 갖고 있어야": 기본 소재 목록 = 해석 라이브러리
   starworks-cae-library 의 소재 카드 전부(ext/fem/matlib.js, `swcae cadlib` 로 만듦). 카드 하나 = 소재 하나, 값마다 출처·시험/문헌/규격/가정 구분.
   목록 줄: { name: 카드 id, title, cat, status, srcKind, alias[], cardId, + 아래 간단 칸(E nu rho sy mu alpha beta cond …) }. 경화 곡선·r값·FLD 등 전체는 SWFem.matCard(id). */
const MATCARDS = (window.SWMatLib && window.SWMatLib.cards) || [];
function libFromCard(c) {
  const P = c.params || {}, num = v => (v == null || v === '' || isNaN(+v) ? undefined : +v), md = String(c.model || '');
  const o = { name: c.id, title: c.name, cat: ({ composite: '복합재', lamina: '복합재 장(lamina)', constituent: '복합재 섬유·수지', forming: '복합재 성형', cohesive: '복합재 접착(cohesive)', fluid: '유체', metal: '금속', rubber: '고무', polymer: '플라스틱', sheet: '판재', em: '전자기', eos: '상태 방정식' })[(c.cad && c.cad.category) || ''] || (c.cad && c.cad.category) || '', status: c.status || '', srcKind: (c.source && c.source.kind) || '', alias: (c.cad && c.cad.alias) || [], cardId: c.id, model: md, kind: 'solid' };
  if (md.startsWith('SW_01')) {   // 유체: SI 단위 카드
    o.kind = 'fluid'; o.rho = num(P.RHO) != null ? P.RHO * 1e-12 : undefined; o.visc = num(P.ETA0); o.sigma = num(P.SIGMA); o.theta = num(P.THETA);
    const law = String(P.LAW || 'NEWTON').toLowerCase(); o.vmodel = law.startsWith('power') ? 'power' : (law.startsWith('carreau') || law.startsWith('cross')) ? 'carreau' : 'newton'; if (num(P.N) != null) o.n = +P.N;
  } else if (md.startsWith('SW_03')) {   // 전자기
    o.E = num(P.E) || 1; o.nu = num(P.PR) != null ? +P.PR : 0.3; o.epsr = num(P.EPSR); o.econd = num(P.SIGMA); o.mur = num(P.MUR); o.br = num(P.BR);
  } else {
    let E = num(P.E) != null ? +P.E : num(P.EA);
    if (E == null && /^MAT_027/.test(md)) E = 6 * ((+P.A || 0) + (+P.B || 0));
    if (E == null && /^MAT_077_H/.test(md)) E = 6 * ((+P.C10 || 0) + (+P.C01 || 0));
    if (E == null && /^MAT_077_O/.test(md) && Array.isArray(P.MU)) E = 1.5 * P.MU.reduce((s, m, i) => s + m * ((P.ALPHA || [])[i] || 0), 0);
    if (E == null && c.props && num(c.props.E0) != null) E = +c.props.E0;
    o.E = E != null ? +(+E).toPrecision(6) : undefined;
    let nu = num(P.PR) != null ? +P.PR : num(P.PRBA) != null && num(P.EB) ? undefined : 0.3; if (nu == null) nu = 0.3;
    if (nu > 0.49) { o.nuCard = nu; nu = 0.49; }   // 선형 풀이용(거의 비압축 고무는 0.49 로), 카드 값은 nuCard
    o.nu = nu;
    o.rho = num(P.RO); o.sy = num(P.SIGY) != null ? +P.SIGY : (c.props && num(c.props.SIGY) != null) ? +c.props.SIGY : /^MAT_015/.test(md) ? num(P.A) : (() => { const cv = c.curve && (c.curve.LCSS || c.curve.LCID || c.curve.HLCID); return cv && cv.sig && cv.sig.length ? +cv.sig[0] : undefined; })();   // 판재(MAT_036)는 경화 곡선 첫 점
  }
  if (c.contact && num(c.contact.FS) != null) o.mu = +c.contact.FS;
  if (c.damping) { if (num(c.damping.ALPHA) != null) o.alpha = +c.damping.ALPHA; if (num(c.damping.BETA) != null) o.beta = +c.damping.BETA; }
  if (c.thermal && num(c.thermal.TC) != null) o.cond = +c.thermal.TC;
  if (String(c.units || '').toUpperCase() === 'SI' && o.kind !== 'fluid') { if (o.rho != null) o.rho *= 1e-12; ['E', 'sy'].forEach(k => { if (o[k] != null && !(k === 'E' && md.startsWith('SW_03') && (c.params || {}).E == null)) o[k] = +(o[k] * 1e-6).toPrecision(6); }); }   // SI 카드(EOS·전자기 스레드) → mm-t-s-N-MPa
  Object.keys(o).forEach(k => { if (o[k] === undefined) delete o[k]; });
  return o;
}
const MATLIB_OLD = [   // 카드가 없던 때의 기본값 — 같은 이름(별칭)의 카드가 있으면 카드가 이김
  { name: 'Steel', kind: 'solid', E: 210000, nu: 0.3, rho: 7.85e-9, sy: 250, mu: 0.15, cond: 50 },
  { name: 'SUS304', kind: 'solid', E: 193000, nu: 0.29, rho: 7.93e-9, sy: 215, mu: 0.2, cond: 16.2 },
  { name: 'Al6061-T6', kind: 'solid', E: 68900, nu: 0.33, rho: 2.7e-9, sy: 276, mu: 0.3, cond: 167 },
  { name: 'Ti-6Al-4V', kind: 'solid', E: 113800, nu: 0.342, rho: 4.43e-9, sy: 880, mu: 0.3, cond: 6.7 },
  { name: 'ABS', kind: 'solid', E: 2200, nu: 0.35, rho: 1.04e-9, sy: 40, mu: 0.4, cond: 0.17 },
  { name: 'PLA', kind: 'solid', E: 3500, nu: 0.36, rho: 1.24e-9, sy: 60, mu: 0.4, cond: 0.13 },
  { name: 'PA66-GF30', kind: 'solid', E: 9000, nu: 0.35, rho: 1.36e-9, sy: 150, mu: 0.3, cond: 0.3 },
  { name: 'CFRP (quasi-iso)', kind: 'solid', E: 70000, nu: 0.3, rho: 1.55e-9, mu: 0.25, cond: 5 },
  { name: 'Rubber (NR)', kind: 'solid', E: 5, nu: 0.49, rho: 0.95e-9, mu: 0.8, cond: 0.15 },
  { name: 'Water 20°C', kind: 'fluid', rho: 0.998e-9, visc: 1.0e-3, vmodel: 'newton', sigma: 0.0728, theta: 70, cond: 0.6 },
  { name: 'Coating resin', kind: 'fluid', rho: 1.1e-9, visc: 1.0, vmodel: 'newton', sigma: 0.035, theta: 30, cond: 0.2 },
];
const MATLIB = (() => {
  const L = MATCARDS.map(libFromCard).map(m => (m.kind === 'fluid' || +m.E > 0 ? m : Object.assign(m, { data: true }))),   // data = E 없는 값 카드(수지 경화·투과율 등): 찾기·보기만, 파트 적용은 해석 명령이
    has = n => L.some(m => m.name === n || (m.alias || []).includes(n));
  MATLIB_OLD.forEach(m => { if (!has(m.name)) L.push(Object.assign({ cat: m.kind === 'fluid' ? '유체' : '옛 기본값', status: '옛 기본값(출처 미기재)', srcKind: '가정', alias: [] }, m)); });
  return L;
})();
const matKey = s => String(s || '').toLowerCase().replace(/[\s_\-()/·.]+/g, '');
function matLibFind(q) {   // 이름·카드 id·별칭이 같으면 그것, 아니면 앞부분이 같은 첫 것
  const k = matKey(q); if (!k) return null;
  return MATLIB.find(m => matKey(m.name) === k || (m.alias || []).some(a => matKey(a) === k)) || MATLIB.find(m => matKey(m.name).startsWith(k) || (m.alias || []).some(a => matKey(a).startsWith(k))) || null;
}
const MATCAT_EN = { '판재': 'sheet', '플라스틱': 'plastic polymer', '고무': 'rubber elastomer', '알루미늄': 'aluminium aluminum', '알루미늄 주조': 'aluminium aluminum casting', '스테인리스': 'stainless steel', '금형강': 'tool steel die mold', '구조용 강': 'structural steel', '기계 구조용 강': 'machine steel', '복합재': 'composite', '유체': 'fluid', '주철': 'cast iron', '티타늄': 'titanium', '구리 합금': 'copper brass', '마그네슘': 'magnesium', '금속': 'metal', '고속 변형(JC)': 'johnson cook jc high rate' };
function matSearch(q) {   // 낱말마다 이름·제목·분류·별칭·모델에 들어 있으면(모두 만족)
  const W = String(q || '').toLowerCase().split(/\s+/).filter(Boolean).map(matKey);
  return MATLIB.filter(m => { const h = matKey([m.name, m.title, m.cat, MATCAT_EN[m.cat] || '', m.model, m.status, ...(m.alias || [])].join(' ')); return W.every(w => h.includes(w)); });
}
const matCard = id => { const c = MATCARDS.find(x => x.id === id) || (matLibFind(id) && MATCARDS.find(x => x.id === matLibFind(id).cardId)); return c ? JSON.parse(JSON.stringify(c)) : null; };
function matInfo(id) {   // 글로 보는 카드 전체 (AI·사람이 화면 없이 확인)
  const m = matLibFind(id); if (!m) throw new Error(T('소재 목록에 없음: ', 'not in library: ') + id + T(' — material find <글>', ' — try material find <text>'));
  const c = matCard(m.cardId || ''), R = (window.SWMatLib && SWMatLib.refs) || {}, MM = (window.SWMatLib && SWMatLib.models) || {}, kv = t => Object.entries(t || {}).map(([k, v]) => k + ' = ' + (Array.isArray(v) ? '[' + v.join(', ') + ']' : v)).join(', ');
  const out = [`${m.name} — ${m.title || ''}`, `${T('분류', 'category')}: ${m.cat || '-'} · ${T('상태', 'status')}: ${m.status || '-'} · ${T('출처 종류', 'source kind')}: ${m.srcKind || '-'}${m.alias && m.alias.length ? ' · ' + T('별칭', 'alias') + ': ' + m.alias.join(', ') : ''}`];
  if (!c) { out.push(T('카드 없음(옛 기본값): ', 'no card (old default): ') + matText(m)); return out.join('\n'); }
  const mi = MM[c.model] || {}; out.push(`${T('재료 모델', 'model')}: ${c.model} ${mi.card || ''} ${mi.title ? '— ' + mi.title : ''}${mi.status ? ' (' + mi.status + ')' : ''} · ${T('단위', 'units')} ${c.units}`);
  out.push('params: ' + kv(c.params));
  ['props', 'thermal', 'expansion', 'contact', 'damping'].forEach(k => { if (c[k]) out.push(k + ': ' + kv(c[k])); });
  Object.entries(c.curve || {}).forEach(([k, v]) => { const xs = v.eps || v.e2 || [], ys = v.sig || v.e1 || []; out.push(`curve.${k}: ${xs.length} ${T('점', 'pts')} — ` + xs.map((x, i) => x + '→' + ys[i]).join(', ')); });
  Object.entries(c.table || {}).forEach(([k, v]) => out.push(`table.${k}: ${v.axis} = [${(v.values || []).join(', ')}]`));
  const s = c.source || {};
  if (s.estimated && s.estimated.length) out.push(T('추정·가정한 칸: ', 'estimated fields: ') + s.estimated.join(', '));
  out.push(T('출처: ', 'sources: ') + ((s.refs || []).map(k => `[${k}] ${R[k] || ''}`).join(' ; ') || T('없음(가정)', 'none (assumed)')));
  if (s.note) out.push(T('메모: ', 'note: ') + s.note); if (s.condition) out.push(T('조건: ', 'condition: ') + s.condition);
  out.push(T('파일: ', 'file: ') + (c.file || '') + ' (starworks-cae-library)');
  return out.join('\n');
}
const MATK = ['E', 'nu', 'rho', 'sy', 'mu', 'alpha', 'beta', 'visc', 'k', 'n', 'sigma', 'theta', 'cond', 'epsr', 'econd', 'mur', 'br'];   // 전자기: 비유전율 εr, 전기 전도율 σe (S/m), 비투자율 μr, 잔류 자속 Br (T)   // cond = 열전도율 W/(m·K) (138번 열전달)
const matOf = p => (MODEL.mats || []).find(m => m.name === (p && p.matRef));
const matNew = base => { let n = base, i = 2; while ((MODEL.mats || []).some(m => m.name === n)) n = base + ' ' + i++; return n; };
function matCopy(p, m) { p.matRef = m.name; p.mat = m.name; if (m.kind !== 'fluid') { p.E = +m.E || p.E; p.nu = m.nu != null && m.nu !== '' ? +m.nu : p.nu; } if (+m.rho > 0) p.rho = +m.rho; else delete p.rho; }
function matSyncLib(nm, p) {   // 12/25 V233.134: 파트 재질 이름 → 목록 값. 이름·카드 별칭·옛 기본값(카드에 가려진 것) 순으로 찾되 E·ν 가 같을 때만
  //   (기본 파트 'Steel' E 210000 은 카드 STL-SS400(별칭 Steel, E 206000)과 E 가 달라 σy 가 빠졌음 → 옛 기본값 Steel σy 250 으로. 사용자가 E·ν 를 고친 재질은 어느 것과도 안 맞아 값 그대로)
  const same = x => x && x.kind !== 'fluid' && +x.E === +p.E && +x.nu === +p.nu;
  const C = [MATLIB.find(x => x.name === nm), matLibFind(nm), MATLIB_OLD.find(x => x.name === nm)];
  const lib = C.find(same); return lib ? JSON.parse(JSON.stringify(lib)) : null;
}
function matSync() {   // 옛 모델·옛 명령(fem material)으로 생긴 파트 재질도 소재 목록에
  if (!MODEL.mats) MODEL.mats = [];
  MODEL.parts.forEach(p => { if (matOf(p)) return; const nm = p.mat || ('E' + p.E);
    let m = MODEL.mats.find(x => x.name === nm && +x.E === +p.E && +x.nu === +p.nu);
    if (!m) { const lib = matSyncLib(nm, p); m = Object.assign({}, lib || { kind: 'solid', E: +p.E, nu: +p.nu }, { name: MODEL.mats.some(x => x.name === nm) ? matNew(nm) : nm }); if (+p.rho > 0) m.rho = +p.rho; MODEL.mats.push(m); }
    matCopy(p, m); });
}
function matDefine(o) {   // o: {name, lib, kind, E, nu, …} — 있으면 고치고 없으면 만듦
  matSync(); const lib = o.lib ? matLibFind(o.lib) : null;
  if (o.lib && !lib) { const near = matSearch(o.lib).slice(0, 8).map(x => x.name); throw new Error(T('소재 목록에 없음: ', 'not in library: ') + o.lib + (near.length ? T(' — 비슷한 것: ', ' — similar: ') + near.join(', ') : T(' — material find <글> 로 찾으십시오', ' — use material find <text>'))); }
  const name = o.name || (lib && lib.name); if (!name) throw new Error(T('소재 이름이 필요합니다', 'material name needed'));
  let m = MODEL.mats.find(x => x.name === name); if (!m) { m = { name, kind: 'solid' }; MODEL.mats.push(m); }
  if (lib && lib.data && !(+o.E > 0)) throw new Error(T('값 카드(E 없음)라 바로 적용할 수 없습니다 — material info ', 'data card (no E) — see material info ') + lib.name);
  if (lib) Object.assign(m, JSON.parse(JSON.stringify(lib)), { name });
  if (o.kind) m.kind = o.kind === 'fluid' ? 'fluid' : 'solid'; if (o.vmodel) m.vmodel = o.vmodel; if (o.note != null) m.note = o.note;
  MATK.forEach(k => { if (o[k] != null && o[k] !== '') { const v = +o[k]; if (!isFinite(v)) throw new Error(k + ' = ' + o[k]); m[k] = v; } });
  if (m.kind === 'solid' && !(+m.E > 0)) throw new Error(T('고체 소재는 E(MPa) 가 필요합니다', 'solid material needs E (MPa)'));
  MODEL.parts.filter(p => p.matRef === m.name).forEach(p => matCopy(p, m)); saveLS(); redrawTree(); return m;
}
function matApply(name, parts) {   // parts: 파트 이름 목록 또는 비면 모두
  const m = (MODEL.mats || []).find(x => x.name === name); if (!m) throw new Error(T('소재 없음: ', 'no material: ') + name);
  const L = !parts || !parts.length || parts.includes('all') ? MODEL.parts : MODEL.parts.filter(p => parts.some(n => p.name === n || p.name.startsWith(n)));
  if (!L.length) throw new Error(T('적용할 파트가 없습니다', 'no parts to apply to'));
  L.forEach(p => matCopy(p, m)); saveLS(); redrawTree(); return L.map(p => p.name);
}
function matDelete(name) { matSync(); if (MODEL.parts.some(p => p.matRef === name)) throw new Error(T('쓰고 있는 소재는 지울 수 없습니다 — 먼저 다른 소재를 적용하십시오', 'material in use — apply another first')); MODEL.mats = MODEL.mats.filter(m => m.name !== name); saveLS(); redrawTree(); }
const matText = m => m.kind === 'fluid' ? `${T('유체', 'fluid')} · ρ ${m.rho || '–'} · μ ${m.visc != null ? m.visc + ' Pa·s' : '–'}${m.sigma != null ? ' · σ ' + m.sigma : ''}${m.theta != null ? ' · θ ' + m.theta + '°' : ''}`
  : `E ${m.E} · ν ${m.nu}${m.rho ? ' · ρ ' + m.rho : ''}${m.sy ? ' · σy ' + m.sy : ''}${m.mu != null ? ' · μ ' + m.mu : ''}${m.alpha || m.beta ? ' · α ' + (m.alpha || 0) + ' β ' + (m.beta || 0) : ''}${m.cond ? ' · k ' + m.cond + ' W/m·K' : ''}${m.epsr ? ' · εr ' + m.epsr : ''}${m.econd ? ' · σe ' + m.econd + ' S/m' : ''}${m.mur ? ' · μr ' + m.mur : ''}${m.br ? ' · Br ' + m.br + ' T' : ''}`;
function matDlg(m) {
  matSync(); if (!m) { const p = MODEL.parts.find(x => x.comp === selComp()); m = (p && matOf(p)) || MODEL.mats[0] || null; }
  const fresh = !m; if (fresh) m = { name: matNew('Material'), kind: 'solid', E: 210000, nu: 0.3 };
  const old = m.name, v = k => (m[k] == null ? '' : m[k]);
  const b = dlg(T('소재 — ', 'Material — ') + m.name, `<p class="nt">${T('소재를 정의하고 아래에서 적용할 파트(격자)를 고릅니다. 단위 mm·t·s·N·MPa (밀도 t/mm³, 유체 점도 Pa·s, 표면장력 N/m)', 'Define the material, then tick the parts (meshes) to apply it to. Units mm·t·s·N·MPa (density t/mm³, viscosity Pa·s, surface tension N/m)')}</p>`
    + `<label>${T('목록에서 ', 'Library ')}<select data-k="lib" style="max-width:340px"><option value="">—</option>${[...new Set(MATLIB.map(x => x.cat || ''))].map(g => `<optgroup label="${esc(g || '-')}">` + MATLIB.filter(x => (x.cat || '') === g).map(x => `<option value="${esc(x.name)}" title="${esc((x.status || '') + ' · ' + (x.srcKind || ''))}">${esc(x.name + (x.title ? ' — ' + x.title : ''))}</option>`).join('') + '</optgroup>').join('')}</select></label> `
    + `<label>${T('종류 ', 'Kind ')}<select data-k="kind"><option value="solid"${m.kind !== 'fluid' ? ' selected' : ''}>${T('고체', 'Solid')}</option><option value="fluid"${m.kind === 'fluid' ? ' selected' : ''}>${T('유체', 'Fluid')}</option></select></label><br>`
    + inp('name', T('이름 ', 'Name '), m.name, '', 150) + `<hr>`
    + `<b>${T('강성', 'Stiffness')}</b> ` + inp('E', 'E ', v('E'), 'MPa') + inp('nu', 'ν ', v('nu'), '', 60) + inp('rho', T('밀도 ρ ', 'Density ρ '), v('rho'), 't/mm³', 90) + inp('sy', T('항복 σy ', 'Yield σy '), v('sy'), 'MPa', 60) + `<br>`
    + `<b>${T('마찰·감쇠', 'Friction · damping')}</b> ` + inp('mu', T('마찰 계수 μ ', 'Friction μ '), v('mu'), '', 50) + inp('alpha', T('감쇠 α ', 'Damping α '), v('alpha'), '1/s', 60) + inp('beta', 'β ', v('beta'), 's', 60) + `<br>`
    + `<b>${T('열', 'Thermal')}</b> ` + inp('cond', T('열전도율 k ', 'Conductivity k '), v('cond'), 'W/(m·K)', 60) + `<br>`
    + `<b>${T('전자기', 'EM')}</b> ` + inp('epsr', T('비유전율 εr ', 'Rel. permittivity εr '), v('epsr'), '', 50) + inp('econd', T('전기 전도율 σe ', 'El. conductivity σe '), v('econd'), 'S/m', 80) + inp('mur', T('비투자율 μr ', 'Rel. permeability μr '), v('mur'), '', 50) + inp('br', T('잔류 자속 Br ', 'Remanence Br '), v('br'), 'T', 45) + `<br>`
    + `<b>${T('유체', 'Fluid')}</b> ` + `<label>${T('점도 모델 ', 'Viscosity ')}<select data-k="vmodel">${[['newton', T('뉴턴', 'Newtonian')], ['power', T('멱법칙', 'Power law')], ['carreau', 'Carreau']].map(([k, l]) => `<option value="${k}"${(m.vmodel || 'newton') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
    + inp('visc', T('점도 μ₀ ', 'Viscosity μ₀ '), v('visc'), 'Pa·s', 70) + inp('n', 'n ', v('n'), '', 45) + inp('sigma', T('표면장력 σ ', 'Surface tension σ '), v('sigma'), 'N/m', 60) + inp('theta', T('접촉각 θ ', 'Contact angle θ '), v('theta'), '°', 45)
    + `<hr><b>${T('적용할 파트 (격자)', 'Apply to parts (meshes)')}</b><br>` + (MODEL.parts.length ? MODEL.parts.map((p, i) => `<label><input type="checkbox" data-p="${i}"${p.matRef === old && !fresh ? ' checked' : ''}> ${esc(p.name)} <span class="u">(${esc(p.matRef || '–')})</span></label><br>`).join('') : `<span class="u">${T('FEM 파트가 아직 없습니다', 'no FEM parts yet')}</span>`)
    + `<p class="nt">${T('빔 단면·커플링 강성 같은 요소 속성도 앞으로 여기에 둡니다. 목록에 없는 소재 모델(초탄성·소성·복합재 적층)은 AI 가 라이브러리에서 받아 씁니다.', 'Beam sections and coupling stiffness will live here too. Material models not listed (hyperelastic, plastic, laminate) are fetched by AI from the library.')}</p>`,
    b => { const o = { name: val(b, 'name') || old, kind: val(b, 'kind'), vmodel: val(b, 'vmodel') }; MATK.forEach(k => { o[k] = val(b, k); });
      if (!fresh && o.name !== old) { MODEL.mats.filter(x => x.name === old).forEach(x => { x.name = o.name; }); MODEL.parts.forEach(p => { if (p.matRef === old) p.matRef = o.name; }); }
      MATK.forEach(k => { if (o[k] === '') { const x = MODEL.mats.find(y => y.name === o.name); if (x) delete x[k]; delete o[k]; } });
      try { matDefine(o); const on = [...b.querySelectorAll('[data-p]')].filter(c => c.checked).map(c => MODEL.parts[+c.dataset.p].name); if (on.length) matApply(o.name, on); }
      catch (e) { tell(String(e.message || e)); return false; }
      tell(T('소재 ', 'Material ') + o.name + T(' 저장', ' saved')); });
  if (!b) return; const sel = b.querySelector('[data-k=lib]');
  sel.onchange = () => { const x = MATLIB.find(y => y.name === sel.value); if (!x) return; MATK.forEach(k => { const e = b.querySelector(`[data-k="${k}"]`); if (e) e.value = x[k] == null ? '' : x[k]; });
    b.querySelector('[data-k=kind]').value = x.kind; if (x.vmodel) b.querySelector('[data-k=vmodel]').value = x.vmodel; const nm = b.querySelector('[data-k=name]'); if (fresh || /^Material/.test(nm.value)) nm.value = x.name; };
}
ACT.fem_mat = () => matDlg(null);
function matRows(group) {   // 트리 「소재」 묶음
  matSync(); group('mat', 'Materials', GL.grp, MODEL.mats, m => { const use = MODEL.parts.filter(p => p.matRef === m.name).map(p => p.name);
    const [li, r] = rowEl('k-femi', esc(m.name), m.kind === 'fluid' ? '≈' : '◆', false, 'mat:' + m.name, matText(m) + (use.length ? ' → ' + use.join(', ') : T(' · 안 씀', ' · unused')));
    r.onclick = e => { e.stopPropagation(); pick({ k: 'mat', id: 'mat:' + m.name }); }; r.ondblclick = e => { e.stopPropagation(); matDlg(m); };
    r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: T('정의·적용...', 'Define / Apply...'), fn: () => matDlg(m) }, { label: T('새 소재...', 'New Material...'), fn: () => matDlg({ name: matNew('Material'), kind: 'solid', E: 210000, nu: 0.3, _new: 1 }) }, { sep: true }, { label: T('지우기', 'Delete'), fn: () => { try { matDelete(m.name); } catch (x) { tell(x.message); } } }], e.clientX, e.clientY); };
    return li; });
}
function sizeDlg(p) {
  if (!p) { const id = selComp(); p = MODEL.parts.find(x => x.comp === id) || MODEL.parts[0]; }
  if (!p) return tell(T('FEM 파트가 없습니다 — 먼저 파트를 가져오십시오', 'No FEM part — add a part first'));
  dlg(T('격자 크기 — ', 'Mesh Size — ') + p.name, `<p class="nt">${T('영역별 격자: 파트 전체 크기 h, 국부 영역(Local Sizes)은 그 안에서 작게. 성장비 = 국부 영역에서 멀어질 때 크기가 늘어나는 비율', 'Per-part size h; Local Sizes refine inside; growth = size increase rate away from local regions')}</p>`
    + inp('h', T('요소 크기 h ', 'Element size h '), p.h || '', 'mm') + inp('hmin', T('최소 크기 ', 'Min size '), p.hmin || '', 'mm') + inp('grow', T('성장비 ', 'Growth '), p.grow, '')
    + `<hr><span class="u">${T('소재: ', 'Material: ')}${esc(p.matRef || p.mat || '–')} — ${T('[소재] 단추에서 정의·적용', 'define and apply with the [Material] button')}</span>`
    + `<hr>` + inp('t', T('쉘 두께 t ', 'Shell thickness t '), p.t || 1, T('mm (두께 없는 면일 때)', 'mm (surfaces only)')) + `<label><input type="checkbox" data-k="fs"${p.forceShell ? ' checked' : ''}> ${T('닫힌 형상도 겉면 쉘로', 'Mesh closed bodies as surface shell')}</label>`
    + `<br><label>${T('쉘 요소 모양 ', 'Shell element shape ')}<select data-k="elem"><option value="quad"${elemOf(p) === 'quad' ? ' selected' : ''}>${T('사각형 S4·S8 (기본 — 성형·쉘 솔버와 같은 요소)', 'Quadrilateral S4/S8 (default)')}</option><option value="tri"${elemOf(p) === 'tri' ? ' selected' : ''}>${T('삼각형 S3·S6', 'Triangle S3/S6')}</option></select></label>`
    + `<br><label>${T('고체 요소 모양 ', 'Solid element shape ')}<select data-k="selem"><option value=""${!p.selem ? ' selected' : ''}>${T('자동 — 선형 구조·진동은 육면체, 그 밖은 사면체', 'Auto — hexahedra for linear static/modal, else tetrahedra')}</option><option value="hex"${p.selem === 'hex' ? ' selected' : ''}>${T('육면체 C3D8·C3D20 (밀어낸 형상만, 아니면 사면체)', 'Hexahedra C3D8/C3D20 (extruded shapes only)')}</option><option value="tet"${p.selem === 'tet' ? ' selected' : ''}>${T('사면체 C3D4·C3D10', 'Tetrahedra C3D4/C3D10')}</option></select></label>`
    + `<hr><label>${T('격자 방식 ', 'Meshing method ')}<select data-k="meth"><option value="bf"${p.meth !== 'fill' ? ' selected' : ''}>${T('경계 우선 — 테두리·모서리를 그대로 따라감 (기본)', 'Boundary first — follows edges exactly (default)')}</option><option value="fill"${p.meth === 'fill' ? ' selected' : ''}>${T('안에서 채우기 — 빠름, 모서리가 조금 깎임', 'Fill from inside — fast, edges slightly chamfered')}</option></select></label><br>`
    + `<label>${T('요소 차수 ', 'Order ')}<select data-k="order"><option value="2"${MODEL.order === 2 ? ' selected' : ''}>${T('2차', '2nd')} (C3D20·C3D10 · ${T('쉘', 'shell')} S8·S6)</option><option value="1"${MODEL.order === 1 ? ' selected' : ''}>${T('1차', '1st')} (C3D8·C3D4 · ${T('쉘', 'shell')} S4·S3)</option></select></label>`
    + inp('maxel', T('요소 수 상한 ', 'Max elements '), MODEL.maxel, ''),
    b => { p.h = num(val(b, 'h'), 0); p.hmin = num(val(b, 'hmin'), 0); p.grow = Math.max(1.01, num(val(b, 'grow'), 1.3)); p.t = Math.max(1e-6, num(val(b, 't'), p.t || 1)); p.forceShell = !!(b.querySelector('[data-k=fs]') || {}).checked; const om = p.meth; p.meth = val(b, 'meth') === 'fill' ? 'fill' : 'bf'; if (om !== p.meth && MESH.get(p.comp)) MESH.get(p.comp).stale = true; { const os = solidOf(p), v = val(b, 'selem'); p.selem = v === 'hex' || v === 'tet' ? v : undefined; const Ms = MESH.get(p.comp); if (os !== solidOf(p) && Ms && !Ms.shell) Ms.stale = true; } { const oe = elemOf(p); p.elem = val(b, 'elem') === 'tri' ? 'tri' : 'quad'; const Mq = MESH.get(p.comp); if (oe !== p.elem && Mq && Mq.shell) Mq.stale = true; }
      MODEL.order = +val(b, 'order') === 1 ? 1 : 2; MODEL.maxel = Math.max(1000, num(val(b, 'maxel'), MODEL.maxel)); saveLS(); redrawTree(); });
}
ACT.fem_size = () => sizeDlg(MODEL.parts.find(x => x.comp === selComp()) || null);
function localDlg(l, fresh) {
  dlg(T('국부 격자 영역 — ', 'Local Mesh Size — ') + l.name, `<p class="nt">${T('3D 에서 격자 면을 찍으면 중심이 바뀝니다. 중심에서 반지름 r 안은 크기 h, 밖으로는 성장비만큼 커짐 (C(T) 균열 끝 등)', 'Click the mesh to move the centre. Size h within radius r, growing outside (e.g. crack tip)')}</p>`
    + inp('cx', 'X ', f3(l.c[0]), '') + inp('cy', 'Y ', f3(l.c[1]), '') + inp('cz', 'Z ', f3(l.c[2]), '') + '<br>' + inp('r', T('반지름 r ', 'Radius r '), l.r, 'mm') + inp('h', T('크기 h ', 'Size h '), l.h, 'mm'),
    b => { l.c = [num(val(b, 'cx'), 0), num(val(b, 'cy'), 0), num(val(b, 'cz'), 0)]; l.r = Math.max(0, num(val(b, 'r'), l.r)); l.h = Math.max(1e-3, num(val(b, 'h'), l.h)); if (fresh && !MODEL.locals.includes(l)) MODEL.locals.push(l); saveLS(); redrawTree(); draw(); tell(T('국부 영역을 바꿨습니다 — [격자 생성]을 다시 누르십시오', 'Local size changed — press Generate Mesh again')); });
  LOCEDIT = l; setTool('fem_local');
}
let LOCEDIT = null;
ACT.fem_local = () => { if (!MESH.size) return tell(T('먼저 격자를 한 번 생성하십시오 (거친 격자 위에서 점을 찍습니다)', 'Generate a mesh first (pick on the coarse mesh)'));
  const p = MODEL.parts[0], M = MESH.get(p.comp), c = [(M.lo[0] + M.hi[0]) / 2, (M.lo[1] + M.hi[1]) / 2, (M.lo[2] + M.hi[2]) / 2];
  const l = { id: nid(), name: nextNo(MODEL.locals, 'Local'), comp: null, c, r: Math.max(1, (p.h || 1) * 1.5), h: Math.max(0.05, (p.h || 1) / 5) }; localDlg(l, true); };

/* 구속·하중: 도구를 켜고 격자 면 찍기(Shift = 더하기) → 창 값 → OK */
let EDIT = null;
function bcDlg(b, fresh) {
  EDIT = b; PREV = { comp: b.comp, faces: facesOf(b) || new Set() };
  const ty = b.type, TH = phys() === 'thermal', EM = phys() === 'em_static', f = EM && ty === 'fixed' ? `<p class="nt">${T('전극·접지·먼 경계·홀수 대칭 잘린 면에 전위(정자기는 벡터 퍼텐셜 φ)를 고정. 찍지 않은 겉면 = 절연·짝수 대칭', 'Fixed potential on electrodes, ground, far boundary or odd-symmetry cut planes. Unpicked faces = insulated / even symmetry')}</p>` + inp('volt', T('전위 ', 'Potential '), b.volt == null ? 0 : b.volt, 'V') : TH && ty === 'fixed' ? inp('temp', T('온도 ', 'Temperature '), b.temp == null ? 20 : b.temp, '°C') : TH && ty === 'force' ? `<p class="nt">${T('열량 합계(W): 고른 면 절점에 나눠 걸림 (+ = 들어감)', 'Total heat (W) split over the face nodes (+ = in)')}</p>` + inp('q', T('열량 ', 'Heat '), b.q || 0, 'W') : TH && ty === 'pressure' ? inp('qf', T('열유속 ', 'Heat flux '), b.qf || 0, T('W/m² (+ = 들어감)', 'W/m² (+ = in)'))
    : ty === 'fixed' ? `<p class="nt">${T('고른 면의 모든 절점 변위 0 (ux=uy=uz=0)', 'All nodes on the faces: ux=uy=uz=0')}</p>`
    : ty === 'disp' ? `<p class="nt">${T('빈칸 = 자유. 값은 mm', 'Blank = free. mm')}</p>` + inp('ux', 'ux ', b.ux, '') + inp('uy', 'uy ', b.uy, '') + inp('uz', 'uz ', b.uz, '')
    : ty === 'force' ? `<p class="nt">${T('합력(N): 고른 면 절점에 나눠 걸림', 'Total force (N) split over the face nodes')}</p>` + inp('fx', 'Fx ', b.fx || 0, 'N') + inp('fy', 'Fy ', b.fy || 0, 'N') + inp('fz', 'Fz ', b.fz || 0, 'N')
    : inp('p', T('압력 ', 'Pressure '), b.p || 0, T('MPa (면을 누르는 쪽 +)', 'MPa (+ = into the face)'));
  const bx0 = dlg((icName('fem_' + ty) !== ICONS['fem_' + ty] ? T(icName('fem_' + ty)[0], icName('fem_' + ty)[1]).replace(/ \(.*/, '') : T(BCT[ty][0], BCT[ty][1])) + ' — ' + bcName(b), `<p class="nt">${T('3D 에서 격자 면을 찍으십시오 (같은 평면까지 자동으로 넓힘, Shift+찍기 = 더하기). 쉘은 테두리선을 고를 수 있습니다', 'Click mesh faces (grows to the flat face; Shift+click adds). Shells: pick boundary edges')}</p>`
    + pickRow(b, true) + `<p class="cnt"></p>` + f, bx => {
    if (b.mode === 'nset') { const r = bcFromSet(b, bx, ty, fresh); if (r === false) return false; if (r) return; }
    else if (!b.seeds || !b.seeds.length) { tell(T('면을 찍지 않았습니다', 'No face picked')); return false; }
    ['ux', 'uy', 'uz'].forEach(k => { if (ty === 'disp') b[k] = val(bx, k) === '' ? '' : num(val(bx, k), 0); });
    if (EM) { if (ty === 'fixed') b.volt = num(val(bx, 'volt'), 0); } else if (TH) { if (ty === 'fixed') b.temp = num(val(bx, 'temp'), 20); if (ty === 'force') b.q = num(val(bx, 'q'), 0); if (ty === 'pressure') b.qf = num(val(bx, 'qf'), 0); } else { ['fx', 'fy', 'fz'].forEach(k => { if (ty === 'force') b[k] = num(val(bx, k), 0); }); if (ty === 'pressure') b.p = num(val(bx, 'p'), 0); }
    if (fresh && !MODEL.bcs.includes(b)) MODEL.bcs.push(b); PREV = null; saveLS(); redrawTree(); draw(); });
  modeSel(bx0, b);
  setTool('fem_' + ty); cntText();
}
/* 고르기 줄: 면·곡면(각도)·테두리선·직선 구간·절점 세트 + 각도 기준 (대표님 12/15) */
function pickRow(it, sets) { MX(); const L = setList().filter(x => !x.rp), m = it.mode || 'flat';
  const opts = [['flat', T('면 (찍은 면과 각도 안)', 'Face (within angle of picked face)')], ['smooth', T('곡면 (이웃 면 꺾임이 각도 안 — 원통·구멍 한 번에)', 'Smooth (neighbour angle — whole cylinder/hole)')], ['edge', T('테두리선 (원·구멍 둘레 한 번에)', 'Edge chain (whole circle/hole)')], ['eline', T('테두리 직선 구간', 'Straight edge run')]].concat(sets ? [['nset', T('절점 세트 (미리 만든 세트)', 'Node set (made beforehand)')]] : []);
  return `<label>${T('고르기 ', 'Pick ')}<select data-k="pmode">${opts.map(([v, l]) => `<option value="${v}"${m === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label> `
    + `<label data-k="angrow">${T('각도 기준 ', 'Angle ')}<input data-k="ang" style="width:44px" value="${it.ang || ''}" placeholder="${ANG0[m] || ''}">°</label>`
    + (sets ? `<label data-k="setrow" style="display:${m === 'nset' ? '' : 'none'}"> ${T('세트 ', 'Set ')}<select data-k="pset">${L.map(x => `<option${x.name === it.set ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '');
}
function modeSel(bx, it) { const e = bx && bx.querySelector('[data-k=pmode]'); if (!e) return; const a = bx.querySelector('[data-k=ang]'), sr = bx.querySelector('[data-k=setrow]'), ps = bx.querySelector('[data-k=pset]');
  const upd = () => { if (it.mode === 'nset') { it.set = ps && ps.value; const st = findSet(it.set); if (st && !st.rp) it.comp = st.comp; } PREV = { comp: it.comp, faces: facesOf(it) || new Set() }; cntText(); draw(); };
  e.onchange = () => { it.mode = e.value; it.modeSet = true; if (a) a.placeholder = ANG0[it.mode] || ''; if (sr) sr.style.display = it.mode === 'nset' ? '' : 'none'; if (it.mode === 'nset' && ps && !ps.options.length) tell(T('절점 세트가 없습니다 — 먼저 [절점 세트]를 만드십시오', 'No node sets — make one first')); upd(); };
  if (a) a.oninput = () => { const v = +a.value; it.ang = v > 0 && v < 180 ? v : null; upd(); };
  if (ps) ps.onchange = upd; if (it.mode === 'nset') upd(); }
/* 힘·변위·고정 창에서 절점 세트를 고르면 세트 구속·하중(nbc)으로 바꿔 넣음 (압력은 세트 안 겉면) */
function bcFromSet(b, bx, ty, fresh) {
  const st = findSet(b.set); if (!st || st.rp && ty === 'pressure') { tell(T('절점 세트를 고르십시오', 'Pick a node set')); return false; }
  if (ty === 'pressure') { b.p = num(val(bx, 'p'), 0); if (!(facesOf(b) || new Set()).size) { tell(T('이 세트에는 겉면 삼각형이 없습니다 (압력은 면이 필요)', 'This set has no surface faces (pressure needs faces)')); return false; } return null; }
  const n = st.rp ? 1 : setPts(st).length; if (!n) { tell(T('세트에 절점이 없습니다', 'The set is empty')); return false; }
  const v = {}; if (ty === 'fixed') { v[1] = 0; v[2] = 0; v[3] = 0; }
  else if (ty === 'disp') ['ux', 'uy', 'uz'].forEach((k, i) => { const t = val(bx, k); if (t !== '' && isFinite(+t)) v[i + 1] = +t; });
  else ['fx', 'fy', 'fz'].forEach((k, i) => { const t = num(val(bx, k), 0); if (t) v[i + 1] = t / n; });
  if (!Object.keys(v).length) { tell(T('값을 한 방향 이상 넣으십시오', 'Enter at least one value')); return false; }
  const c = { id: b.id, name: b.name, set: st.name, type: ty === 'disp' ? 'disp' : ty, v, amp: '' };
  MX(); const i = MODEL.bcs.indexOf(b); if (i >= 0) MODEL.bcs.splice(i, 1); MODEL.nbcs.push(c); PREV = null; EDIT = null; saveLS(); redrawTree(); draw();
  tell(T(`${b.name}: 세트 ${st.name} (절점 ${n}개)에 ${NBT[c.type][0]}`, `${b.name}: ${NBT[c.type][0]} on set ${st.name} (${n} nodes)`) + (ty === 'force' ? T(` — 합력을 절점 ${n}개에 나눔 (절점마다 ${Object.values(v).map(x => +x.toPrecision(4)).join('/')} N)`, ` — total split over ${n} nodes`) : ''));
  return true; }
function newBc(ty) { if (!MESH.size) return tell(T('먼저 격자를 생성하십시오', 'Generate a mesh first')); bcDlg({ id: nid(), name: nextNo(MODEL.bcs, T(BCT[ty][1], BCT[ty][1])), type: ty, comp: null, seeds: [], mode: 'flat' }, true); }
ACT.fem_fixed = () => newBc('fixed'); ACT.fem_disp = () => newBc('disp'); ACT.fem_force = () => newBc('force'); ACT.fem_pressure = () => newBc('pressure');
function cpDlg(c, fresh) {
  EDIT = c; PREV = { comp: c.comp, faces: facesOf(c) || new Set() };
  dlg(T('구멍 커플링 — ', 'Hole Coupling — ') + c.name, `<p class="nt">${T('구멍 안쪽 면을 찍으면 매끈하게 이어진 원통 면을 골라 원통을 맞추고, 축 가운데에 파일럿 노드(RP)를 둡니다. RP 에 변위·힘을 겁니다 (C(T) 핀 하중)', 'Click the inside of a hole: the cylinder is fitted and a pilot node (RP) is placed on the axis centre. Apply displacement/force to the RP (e.g. C(T) pin load)')}</p><p class="cnt"></p>`
    + `<label>${T('종류 ', 'Type ')}<select data-k="kind"><option value="kin"${c.kind !== 'dist' ? ' selected' : ''}>Kinematic (${T('강체 핀', 'rigid pin')})</option><option value="dist"${c.kind === 'dist' ? ' selected' : ''}>Distributing</option></select></label>`
    + `<label>${T(' 결합 범위 ', ' Arc ')}<select data-k="half">${[['', T('둘레 전체', 'full circle')], ['+x', '+X ' + T('쪽 반원호', 'half')], ['-x', '−X ' + T('쪽 반원호', 'half')], ['+y', '+Y ' + T('쪽 반원호', 'half')], ['-y', '−Y ' + T('쪽 반원호', 'half')], ['+z', '+Z ' + T('쪽 반원호', 'half')], ['-z', '−Z ' + T('쪽 반원호', 'half')]].map(([v, l]) => `<option value="${v}"${(c.half || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
    + `<p class="nt">${T('반원호 = 핀이 닿는 쪽만 결합(당기는 방향 쪽, C(T) ct_bc.f90 식 C.1 과 같음). 쉘은 구멍 테두리선을 찍습니다', 'Half arc = couple only the pin-contact side (C(T)). Shells: click the hole edge')}</p><hr>`
    + `<p class="nt">${T('파일럿 노드 변위 (빈칸 = 자유, mm)', 'Pilot displacement (blank = free, mm)')}</p>` + inp('ux', 'ux ', c.ux, '') + inp('uy', 'uy ', c.uy, '') + inp('uz', 'uz ', c.uz, '')
    + `<p class="nt">${T('파일럿 노드 회전 (빈칸 = 자유, rad) — 핀 축 회전만 자유로 두려면 나머지 두 축에 0', 'Pilot rotation (blank = free, rad) — set 0 on the two axes other than the pin axis')}</p>` + inp('rx', 'θx ', c.rx == null ? '' : c.rx, '') + inp('ry', 'θy ', c.ry == null ? '' : c.ry, '') + inp('rz', 'θz ', c.rz == null ? '' : c.rz, '')
    + `<p class="nt">${T('파일럿 노드 힘 (N)', 'Pilot force (N)')}</p>` + inp('fx', 'Fx ', c.fx || 0, '') + inp('fy', 'Fy ', c.fy || 0, '') + inp('fz', 'Fz ', c.fz || 0, ''),
    b => { if (!c.seeds || !c.seeds.length || !c.r) { tell(T('구멍 면을 찍지 않았습니다', 'No hole face picked')); return false; }
      c.kind = val(b, 'kind') === 'dist' ? 'dist' : 'kin'; c.half = val(b, 'half'); ['ux', 'uy', 'uz', 'rx', 'ry', 'rz'].forEach(k => { c[k] = val(b, k) === '' ? '' : num(val(b, k), 0); }); ['fx', 'fy', 'fz'].forEach(k => { c[k] = num(val(b, k), 0); });
      if (fresh && !MODEL.cps.includes(c)) MODEL.cps.push(c); PREV = null; saveLS(); redrawTree(); draw(); });
  setTool('fem_coupling'); cntText();
}
ACT.fem_coupling = (ev) => { if (!ev || ev.direct !== true) { const b = document.querySelector('.ib[data-n="fem_coupling"]'), r = b && b.getBoundingClientRect(); if (r && setList().length && MODEL.rps.length) return menu([{ label: T('구멍 커플링 (구멍 면 찍기 → 파일럿 노드)', 'Hole Coupling (pick hole faces → pilot node)'), fn: () => ACT.fem_coupling({ direct: true }) }, { label: T('세트 커플링 (절점 세트 → 기준점)', 'Set Coupling (node set → reference point)'), fn: () => ACT.fem_scp() }], r.left, r.bottom); }
  ACT.fem_coupling0(); };
ACT.fem_coupling0 = () => { if (!MESH.size) return tell(T('먼저 격자를 생성하십시오', 'Generate a mesh first')); const n = nextNo(MODEL.cps, 'Coupling'); cpDlg({ id: nid(), name: n, rp: 'RP.' + n.split('.')[1], comp: null, seeds: [], mode: 'smooth', kind: 'kin', ux: '', uy: '', uz: '', fx: 0, fy: 0, fz: 0 }, true); };
let DIMP = null;
function dimDlg(d, fresh) {
  dlg(T('치수 — ', 'Dimension — ') + d.name, `<p class="nt">${T('3D 에서 점 두 개를 찍으십시오 (격자 면 위)', 'Click two points on the mesh')}</p><p class="cnt">${d.a && d.b ? T('거리 ', 'Distance ') + f3(d.val) + ' mm' : ''}</p>` + inp('label', T('이름(예: W, a, B) ', 'Label (e.g. W, a, B) '), d.label || '', ''),
    b => { if (!(d.a && d.b)) { tell(T('점 두 개를 찍지 않았습니다', 'Pick two points')); return false; } d.label = val(b, 'label'); if (d.label) d.name = d.label; if (fresh && !MODEL.dims.includes(d)) MODEL.dims.push(d); DIMP = null; saveLS(); redrawTree(); draw(); });
  DIMP = d; setTool('fem_dim');
}
ACT.fem_dim = () => { if (!MESH.size) return tell(T('먼저 격자를 생성하십시오', 'Generate a mesh first')); dimDlg({ id: nid(), name: nextNo(MODEL.dims, 'Dim'), a: null, b: null, val: 0 }, true); };
function cntText() { const e = document.querySelector('.femdlg .cnt'); if (!e) return; if (EDIT && PREV && PREV.faces) { const M = MESH.get(PREV.comp); const nn = M ? nodesOf(EDIT).length : 0; e.textContent = EDIT.mode === 'nset' ? T(`세트 ${EDIT.set || '—'} · 절점 ${nn}개`, `set ${EDIT.set || '—'} · ${nn} nodes`) : PREV.faces.size ? ((EDIT.mode === 'edge' || EDIT.mode === 'eline') ? T(`고른 테두리선 절점 ${nn}개`, `${nn} edge nodes`) : T(`고른 면 삼각형 ${PREV.faces.size}개 · 절점 ${nn}개`, `${PREV.faces.size} faces · ${nn} nodes`)) + (EDIT.r ? ` · Ø${f3(EDIT.r * 2)} mm (rms ${f3(EDIT.rms)})` : '') : T('아직 고른 면 없음', 'nothing picked'); }
  { const e = document.querySelector('.femdlg .cnt'), M = PREV && MESH.get(PREV.comp), p = PREV && MODEL.parts.find(x => x.comp === PREV.comp); if (e && M && M.shell && p && !/두께|thick/.test(e.textContent)) e.textContent += T(` · 쉘 두께 ${p.t || 1} mm`, ` · shell thickness ${p.t || 1} mm`); } }
ACT.fem_def = () => {
  const D = MODEL.def, L = [['target', T('1. 목표 해 (판정 기준 숫자)', '1. Target solution'), 'C(T) K_I, 하중선 변위–하중 곡선, 최대 응력'], ['solver', T('2. 해석 소프트웨어 (덧붙일 말)', '2. Solver (notes)'), ''], ['eq', T('3. 지배방정식', '3. Governing equations'), ''],
    ['bc', T('4. 구속조건 (비우면 트리에서 자동)', '4. Boundary conditions (auto)'), autoDef('bc')], ['geom', T('5. 형상 검증 (비우면 자동)', '5. Geometry check (auto)'), autoDef('geom')], ['mesh', T('6. 격자 검증 (비우면 자동)', '6. Mesh check (auto)'), autoDef('mesh')],
    ['size', T('7. 격자 크기 검증 (2~3단계)', '7. Mesh size study'), autoDef('size')], ['conv', T('8. 해석 수렴 방법', '8. Convergence'), 'PCG 잔차 1e-8, 최대 반복 5000']];
  const PH = phys(); dlg(T('해석 유형·정의', 'Analysis Type & Definition'), `<label><b>${T('해석 종류 ', 'Physics ')}</b><select data-k="phys">${PHYS().map(([k, l, w]) => `<option value="${k}"${PH === k ? ' selected' : ''}>${esc(l)}${w ? '' : T(' — PC·AI 로 풂', ' — solved on PC / by AI')}</option>`).join('')}</select></label><br><span class="u">${T('브라우저 안에서 바로 풀리는 것: 선형 정적·진동·유동. 비선형·열전달 = .inp 를 PC(CalculiX)·내 클라우드로, 전자기장 = AI 가 라이브러리 MOD-007 로. 해석 옵션·솔버는 [해석 옵션·솔버 설정] 단추', 'Solved in the browser: linear static, modal, flow. Nonlinear & heat = .inp on PC (CalculiX) / cloud, EM = AI with library MOD-007. Options & solver: the Options & Solver button')}</span><hr><label>${T('2D/3D 유형 ', 'Idealization ')}<select data-k="ideal">${IDEALS().map(([k, l]) => `<option value="${k}"${(MODEL.ideal || 'auto') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label> ${inp('thick', T('2D 두께 ', '2D thickness '), MODEL.thick || '', T('mm (평면 응력·변형, 비우면 파트 두께)', 'mm (plane stress/strain; empty = part t)'), 50)}<p class="nt">${T('2D(평면 응력·평면 변형·축대칭)는 XY 평면 위 면 파트를 씁니다. 축대칭은 x = 반지름(≥ 0), y = 축. 1D 빔은 AI 가 라이브러리(MOD-005)로 풉니다.', '2D (plane stress/strain, axisymmetric) uses a flat surface part in the XY plane; axisymmetric: x = radius (≥ 0), y = axis. 1D beam: AI with library MOD-005.')}</p><label>${T('해석 모듈 ', 'Solver ')}<select data-k="slv">${Object.keys(SOLVERS).map(k => `<option value="${k}"${(MODEL.solver || 'ccx') === k ? ' selected' : ''}>${T(SOLVERS[k][0], SOLVERS[k][1])}</option>`).join('')}</select></label><p class="nt">${T('입력 파일은 두 모듈 모두 CalculiX 문법(.inp) 하나로 냅니다. CalculiX 는 ccx -i 이름, 자체 포트란은 swx_fem 이름.inp', 'One CalculiX-syntax .inp for both: ccx -i name, or swx_fem name.inp')}</p>` + L.map(([k, l, ph]) => `<label class="w">${l}<textarea data-k="${k}" rows="2" placeholder="${esc(ph)}">${esc(D[k] || '')}</textarea></label>`).join(''),
    b => { const ph = val(b, 'phys'); if (ph && ph !== phys()) setTimeout(() => { try { setPhys(ph); tell(T('해석 종류: ', 'Physics: ') + physName(ph)); refitElems().then(m => { if (m) tell(T('해석 종류: ', 'Physics: ') + physName(ph) + m); }); } catch (e) { tell(e.message); } }, 0); MODEL.solver = val(b, 'slv') || 'ccx'; MODEL.ideal = val(b, 'ideal') || 'auto'; MODEL.thick = num(val(b, 'thick'), 0) || ''; L.forEach(([k]) => { D[k] = val(b, k); }); saveLS(); redrawTree(); });
};

/* ───── 격자 생성 ───── */
let MESHING = false;
async function doMesh(list) {
  if (MESHING) return; list = list || MODEL.parts; if (!list.length) return tell(T('FEM 파트가 없습니다 — 부품 줄을 FEM.1 로 끌어 놓으십시오', 'No FEM parts — drag a component onto FEM.1'));
  dropImp(T('CAD 파트로 격자를 만들어', 'a CAD part was meshed'));
  MESHING = true; busy(true, T('격자 생성 중 (Rust)…', 'Meshing (Rust)…'));
  const log = []; AIRM = null; const OC = optGet(), CONF = !!OC.conformal && (list.length > 1 || OC.air > 0);
  try {
    for (const p of list) {
      if (!(p.h > 0)) { // 기본 크기: 엔진 메쉬 상자 대각선/20 — 거친 격자로 상자를 먼저 앎
        const stl = await engineMesh(p.comp); const bb = stlBox(stl, (compOf(p.comp) || {}).m); if (bb) { p.h = +(Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]) / 20).toPrecision(2); p.hmin = +(p.h / 10).toPrecision(2); }
      }
      if (!(p.hmin > 0)) p.hmin = +(p.h / 10).toPrecision(2);
      if (CONF) continue;   // 맞물린 격자: 크기만 정하고 아래에서 한 번에
      busy(true, T('격자 생성 중: ', 'Meshing: ') + p.name);
      await new Promise(r => setTimeout(r, 30));
      // 12/18 성형해석: 형상이 없는 부품(예: 새 Product 의 빈 Part1)이 하나 있으면 전체가 실패하던 것 → 그 부품만 건너뜀
      const eStl = await engineMesh(p.comp); if (!eStl || eStl.length < 84 + 50) { log.push(p.name + T(': 형상이 없어 건너뜀', ': no geometry, skipped')); continue; }
      const M = await meshPart(p), s = M.st;
      if (M.meth === 2) log.push(p.name + T(': 경계 우선이 안 되어 안에서 채우기로 만들었습니다', ': boundary-first failed, used fill-from-inside'));
      log.push(`${p.name} [${M.shell ? T('쉘', 'shell') : methName(M.meth)}]: ${T('절점', 'nodes')} ${fmtN(ORD2() ? M.nodes2.length / 3 : s[0])}, ${T('요소', 'elements')} ${fmtN(s[1])}, ${M.q ? SWMeshQ.short(M.q) + ', AR ' + T('평균 ', 'avg ') + M.q.aravg.toFixed(2) : 'q_min ' + s[3].toFixed(3) + ' q_avg ' + s[4].toFixed(3)}, ${T('세분', 'refine')} ${s[8]}${T('회', 'x')}, ${(M.ms / 1000).toFixed(1)} s${s[9] ? T(' (요소 수 한도로 h 키움 → ', ' (h enlarged to ') + s[7].toPrecision(3) + ')' : ''}${s[10] ? T(' · 요소 수 상한 도달', ' · element cap reached') : ''}`);
    }
    if (CONF) await meshConformal(list, log);
    saveLS(); const dg = viewDiag(), qw = qualWarn(); tell(T('격자 생성 끝 — ', 'Mesh done — ') + log.join(' | ') + (qw ? ' ⚠ ' + qw : '') + (dg ? ' ⚠ ' + dg : '')); try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
  } catch (e) { tell(T('격자 생성 실패: ', 'Meshing failed: ') + (e && e.message || e)); if (window.notice) notice(T('격자 생성', 'Mesh'), String(e && e.message || e)); }
  MESHING = false; busy(false); redrawTree(); draw();
}
function methShort(m) { return m === 3 ? T('맞물림', 'conf') : m === 1 ? T('경계', 'bnd') : T('채움', 'fill'); }
function methName(m) { return m === 4 ? T('육면체 쓸어 짜기 (밀어낸 형상)', 'swept hexahedra (extruded shape)') : m === 3 ? T('맞물린 격자 (파트끼리 절점 맞춤)', 'conformal (shared interface nodes)') : m === 1 ? T('경계 우선', 'boundary first') : m === 2 ? T('안에서 채우기 — 경계 우선 실패', 'fill (boundary-first failed)') : T('안에서 채우기', 'fill from inside'); }
function stlBox(u8, m) { if (!u8 || u8.length < 84) return null; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = dv.getUint32(80, true); if (84 + n * 50 !== u8.length) return null;
  const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) { const o = 84 + i * 50 + 12 + v * 12, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
    const p = m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
  return [...lo, ...hi]; }
ACT.fem_mesh = () => doMesh();
const SHOWNX = { 1: 3, 3: 4, 4: 2, 2: 0, 0: 1 };   // 4 = 격자 품질 색 (136번)
ACT.fem_show = () => { SHOW = SHOWNX[SHOW]; markBars(); draw(); tell([T('격자 숨김', 'Mesh hidden'), T('격자 면+요소선', 'Mesh faces + edges'), T('요소선만', 'Edges only'), T('면만 (요소선 없이 컨투어 색)', 'Faces only (contour, no edges)'), T('격자 품질 색 — ', 'Mesh quality colour — ') + (window.SWMeshQ ? SWMeshQ.legend() + qualList().map(q => ' · ' + q.name + ' ' + SWMeshQ.short(q)).join('') : '')][SHOW] + T(' — 다시 누르면 다음 보기', ' — press again for next view')); };
ACT.fem_exit = () => exitFem();

/* ───── 내보내기: 해석 입력 (.inp, 사람이 읽는 글자) ───── */
/* 해석 유형(이상화): 3D 고체 · 평면 응력 · 평면 변형 · 축대칭 · 2.5D 쉘 · 1D 빔 (대표님 12/16, 137번 8장)
   2D(평면 응력·변형·축대칭)는 XY 평면 위 면 격자(쉘 격자)를 CPS/CPE/CAX 3·6 요소로 냄. 축대칭은 x = 반지름, y = 축. 빔은 아직 메뉴에 없음 → AI 가 라이브러리 MOD-005 swx_beam */
const IDEALS = () => [['auto', T('자동 (격자대로: 고체 → 3D, 면 → 쉘)', 'Auto (from mesh: solid → 3D, surface → shell)')], ['3d', T('3D 고체', '3D solid')], ['plane_stress', T('평면 응력 (얇은 판, 두께 방향 응력 0)', 'Plane stress (thin plate)')], ['plane_strain', T('평면 변형 (두꺼운·긴 물체, 두께 방향 변형 0)', 'Plane strain (thick / long body)')], ['axisym', T('축대칭 (x = 반지름, y = 축)', 'Axisymmetric (x = radius, y = axis)')], ['shell', T('2.5D 쉘 (면 + 두께)', '2.5D shell (surface + thickness)')], ['beam', T('1D 빔 (선 + 단면)', '1D beam (line + section)')]];
const idealName = k => (IDEALS().find(x => x[0] === (k || 'auto')) || [0, k])[1].replace(/ \(.*$/, '');
/* 12/25 대표님 「플레인 스트레스·플레인 스트레인 잘 구분, 2D 엑시스메트리 잘 확인」: 고른 2D 유형이 형상과 안 맞아 보이면 이유를 알림(막지는 않음).
   판단 기준(교과서 이상화): 평면 응력 = 두께 ≪ 면 안 크기, 평면 변형 = 깊이(두께 방향)가 단면보다 충분히 긺, 축대칭 = x = 반지름 ≥ 0, 축 위 절점은 u_r = 0 */
function idealAdvice(Pin) {
  const id = MODEL.ideal || 'auto', W = []; if (!['plane_stress', 'plane_strain', 'axisym'].includes(id)) return W;
  const P = (Pin || MODEL.parts).filter(p => MESH.has(p.comp) && MESH.get(p.comp).shell);
  P.forEach(p => { const X = MESH.get(p.comp).nodes; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, nax = 0;
    for (let i = 0; i < X.length; i += 3) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, X[i + 1]); y1 = Math.max(y1, X[i + 1]); if (Math.abs(X[i]) <= 1e-6) nax++; }
    const a = Math.min(x1 - x0, y1 - y0), t = +MODEL.thick || +p.t || 0, nm = p.name;
    if (id === 'plane_stress' && t > 0 && t > 0.2 * a) W.push(T(`${nm}: 평면 응력은 얇은 판용인데 두께 ${t} mm 가 면 안 크기 ${+a.toFixed(2)} mm 의 20 % 를 넘습니다 — 두께 방향 응력이 생길 수 있음. 두께(깊이) 방향으로 긴 물체(폭 넓은 판의 단면 등)면 plane_strain, 회전체면 axisym`, `${nm}: plane stress is for thin plates but t = ${t} mm exceeds 20 % of the in-plane size ${+a.toFixed(2)} mm — use plane_strain for a long/wide body cross-section, axisym for a body of revolution`));
    if (id === 'plane_strain' && +MODEL.thick > 0 && +MODEL.thick < a) W.push(T(`${nm}: 평면 변형은 두께(깊이) 방향으로 긴 물체(폭 넓은 판의 단면·긴 롤러)용인데 깊이 ${+MODEL.thick} mm 가 단면 크기 ${+a.toFixed(2)} mm 보다 작습니다 — 얇은 판의 면 안 해석이면 plane_stress`, `${nm}: plane strain is for bodies long in depth, but depth ${+MODEL.thick} mm < section size ${+a.toFixed(2)} mm — a thin plate in-plane problem is plane_stress`));
    if (id === 'axisym') { if (x0 > 1e-6 && x0 > 20 * (x1 - x0)) W.push(T(`${nm}: 축대칭 단면이 축(x = 0)에서 ${+x0.toFixed(2)} mm 떨어진 얇은 고리입니다 — x 가 반지름이 맞는지 확인(축이 다른 곳이면 단면을 옮기십시오)`, `${nm}: axisymmetric section is a thin ring ${+x0.toFixed(2)} mm from the axis — check that x really is the radius`));
      if (nax) W.push(T(`${nm}: 축(x = 0) 위 절점 ${nax}개 — 반지름 방향 변위는 저절로 0 (따로 막지 않아도 됨). 하중·반력은 360° 전체 값 (CalculiX .dat 반력은 2° 조각 값이라 ×180)`, `${nm}: ${nax} nodes on the axis (x = 0) — radial displacement is zero by itself. Loads and reactions are full 360° values (CalculiX .dat reactions are per 2°, ×180)`)); } });
  return W;
}
function idealCheck(P) {
  const id = MODEL.ideal || 'auto';
  if (id === 'beam') throw new Error(T('1D 빔은 아직 화면 메뉴에 없습니다 — AI 에게 「빔 해석」을 시키면 라이브러리 MOD-005 swx_beam 으로 풉니다', '1D beam is not in the menu yet — ask the AI (library MOD-005 swx_beam)'));
  if (id === 'shell' && P.some(p => !MESH.get(p.comp).shell)) throw new Error(T('쉘 해석은 면(쉘) 격자가 필요합니다 — 격자 크기 창 「닫힌 형상도 겉면 쉘로」 또는 면 파트', 'shell analysis needs a surface mesh'));
  if (['plane_stress', 'plane_strain', 'axisym'].includes(id)) P.forEach(p => { const M = MESH.get(p.comp);
    if (!M.shell) throw new Error(T('2D 해석은 XY 평면 위 면 파트가 필요합니다 — ', '2D analysis needs a flat surface part in the XY plane — ') + p.name);
    const X = M.nodes; let z0 = X[2], bad = false, xmin = Infinity; for (let i = 0; i < X.length; i += 3) { if (Math.abs(X[i + 2] - z0) > 1e-6) bad = true; xmin = Math.min(xmin, X[i]); }
    if (bad) throw new Error(T('2D 해석은 면이 XY 평면(z 일정)에 있어야 합니다 — ', '2D analysis: the surface must lie in the XY plane — ') + p.name);
    if (id === 'axisym' && xmin < -1e-6) throw new Error(T('축대칭은 x ≥ 0 (x = 반지름) 이어야 합니다 — ', 'axisymmetric needs x ≥ 0 (x = radius) — ') + p.name); });
}
function buildInp() {
  const L = [], o2 = ORD2() && phys() !== 'em_static', D = MODEL.def, solver = MODEL.solver || 'ccx';
  const P = MODEL.parts.filter(p => MESH.has(p.comp));
  if (!P.length) throw new Error(T('격자가 없습니다', 'No mesh'));
  const sname = s => String(s).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'X';
  const anyShell = P.some(p => MESH.get(p.comp).shell);
  const ID2 = { plane_stress: 'CPS', plane_strain: 'CPE', axisym: 'CAX' }[MODEL.ideal], is2 = !!ID2;   // 해석 유형 (대표님 12/16 "평면 변형·평면 응력·1D 빔·2.5D 쉘 구분")
  idealCheck(P);
  const PH = phys(), TH = PH === 'thermal', NL = PH === 'nonlinear', O = optGet(), eTy = t => (TH ? 'D' + t.replace(/^CP[SE]/, 'C2D') : t);   // 해석 종류 (138번): 열전달 = DC 요소·온도 자유도 11
  const EM = PH === 'em_static';   // 전자기장 = 라이브러리 MOD-007 swx_em 입력 (*EM, *EM MATERIAL, *POTENTIAL)
  if (EM && (anyShell || is2)) throw new Error(T('전자기장(MOD-007)은 3D 고체(사면체) 격자만 됩니다 — analysis model 3d 뒤 fem mesh 를 다시 하십시오', 'EM (MOD-007) needs a 3D solid (tetra) mesh — run analysis model 3d, then fem mesh again'));
  if (PH === 'flow') throw new Error(T('유동은 유동 화면에서 풉니다', 'flow is solved in the flow screen'));
  if (TH && anyShell && !is2) throw new Error(T('열전달은 고체(3D) 격자나 2D 면 격자만 됩니다 — 쉘 열전달은 AI 에게', 'heat transfer needs a solid or 2D mesh — shell heat transfer: ask the AI'));
  // CalculiX(ccx 2.21) 문법 — 자체 포트란 솔버 swx_fem 도 같은 글을 읽음(같은 키워드 부분 집합)
  L.push('*HEADING', `Starworks StarCAD Craft FEM export  ${new Date().toISOString()}  model ${MODEL.name}  product ${PROD}`);
  if (MODEL.order === 2 && !ORD2() && phys() === 'nonlinear') L.push('** ' + T('비선형 + 사각형·육면체 격자: 솔버가 푸는 1차 요소(CPS4·C3D8 등)로 냄 (2차 사각형·육면체는 비선형에서 아직 못 풂)', 'nonlinear + quad/hex mesh: written as 1st-order elements (no 2nd-order quad/hex in the nonlinear solver yet)'));
  const IW = idealAdvice(P); IW.forEach(w => L.push('** ' + T('확인: ', 'check: ') + w));   // 12/25 2D 유형이 형상과 맞는지 (막지 않음)
  L.push('** 문법 / Syntax: CalculiX ccx 2.21 (.inp, Abaqus 계열). 단위 / Units: mm, N, MPa, t (tonne)');
  L.push(`** 해석 모듈 / Solver: ${SOLVERS[solver][0]}`);
  L.push(solver === 'ccx' ? '** 풀기 / Run:  ccx -i <이 파일 이름에서 .inp 를 뺀 것>   → 결과 <이름>.frd (CAD 의 [결과 불러오기]로 엶), <이름>.dat (RP 반력)' : '** 풀기 / Run:  swx_fem <이 파일>.inp   → 결과 <이름>.swres (CAD 의 [결과 불러오기]로 엶)');
  L.push('** 이 파일은 사람이 읽는 글자 해석 입력입니다. 같은 파일을 Claude(클라우드)·Windows·Linux 어디서 돌려도 결과가 같아야 합니다.');
  L.push('** ---- 해석 8항목 / 8 analysis items ----');
  const DEF1 = TH && /^선형 탄성/.test(D.eq || '') ? { ...D, eq: '정상 열전도 ∇·(k∇T) = 0, 면 열유속 q = Q/A' } : D;   // 열전달에 구조 식이 적히던 것 (12/27)
  [['target', '1 목표 해'], ['solver', '2 해석 소프트웨어'], ['eq', '3 지배방정식'], ['bc', '4 구속조건'], ['geom', '5 형상 검증'], ['mesh', '6 격자 검증'], ['size', '7 격자 크기 검증'], ['conv', '8 수렴 방법']]
    .forEach(([k, l]) => L.push(`** ${l}: ${String((k === 'solver' ? SOLVERS[solver][0] + (D[k] ? ' / ' + D[k] : '') : DEF1[k]) || autoDef(k) || '(비어 있음)').replace(/\n/g, ' / ')}`));
  if (EM) L.push('** 전자기장 / EM: 포트란 솔버 MOD-007 swx_em (starworks-cae-library). 풀기: swx_em <이 파일> <결과 폴더> → result.vtk·summary.csv', `*EM, TYPE=${({ electrostatic: 'ELECTROSTATIC', current: 'CURRENT', magnetostatic: 'MAGNETOSTATIC' })[O.emtype] || 'ELECTROSTATIC'}`);
  let nOff = 0, eOff = 0; const base = new Map();
  P.forEach(p => { const M = MESH.get(p.comp), nn = (o2 ? M.nodes2 : M.nodes).length / 3, ne = M.E1.length / M.per1; base.set(p.comp, { n: nOff, e: eOff }); nOff += nn; eOff += ne; });
  // 맞물린 격자 (167번): 파트 사이 같은 좌표 절점을 솔버가 합침, 공기 상자는 맨 끝
  const CF = EM && confOK(P), AIR = CF && AIRM && AIRM.conf === CF && O.emtype !== 'current' ? AIRM : null;
  if (EM && P.some(p => MESH.get(p.comp).conf) && !CF) throw new Error(T('맞물린 격자가 일부 파트에만 있습니다 — fem mesh 를 다시 하십시오', 'conformal mesh covers only some parts — run fem mesh again'));
  if (CF) L.push('*EM MERGE, TOL=1e-6   ** ' + T('맞물린 격자: 파트 사이 같은 좌표 절점을 하나로', 'conformal mesh: merge coincident nodes between parts'));
  const airB = AIR ? { n: nOff, e: eOff } : null; if (AIR) { nOff += AIR.nodes.length / 3; eOff += AIR.tets.length / 4; }
  L.push('*NODE, NSET=NALL');
  P.forEach(p => { const M = MESH.get(p.comp), X = o2 ? M.nodes2 : M.nodes, b = base.get(p.comp).n; L.push(`** part ${p.name}: nodes ${b + 1} ~ ${b + X.length / 3}`);
    for (let i = 0; i < X.length / 3; i++) L.push(`${b + i + 1}, ${X[i * 3].toFixed(6)}, ${X[i * 3 + 1].toFixed(6)}, ${X[i * 3 + 2].toFixed(6)}`); });
  if (AIR) { const X = AIR.nodes, b = airB.n; L.push(`** air box: nodes ${b + 1} ~ ${b + X.length / 3}`); for (let i = 0; i < X.length / 3; i++) L.push(`${b + i + 1}, ${X[i * 3].toFixed(6)}, ${X[i * 3 + 1].toFixed(6)}, ${X[i * 3 + 2].toFixed(6)}`); }
  P.forEach(p => { const M = MESH.get(p.comp), bb = base.get(p.comp), es = 'E_' + sname(p.name);
    L.push(`*ELEMENT, TYPE=${eTy(is2 ? ID2 + (M.quad ? (o2 ? 8 : 4) : (o2 ? 6 : 3)) : o2 ? M.ty2 : M.ty1)}, ELSET=${es}`);
    const per = o2 ? M.per2 : M.per1, A = o2 ? M.E2 : M.E1;
    const X0 = o2 ? M.nodes2 : M.nodes, ord = is2 ? (per === 8 ? [0, 3, 2, 1, 7, 6, 5, 4] : per === 4 ? [0, 3, 2, 1] : per === 6 ? [0, 2, 1, 5, 4, 3] : [0, 2, 1]) : null;   // 2D 요소는 반시계 방향이어야 함 → 넓이가 음수면 뒤집음
    for (let e = 0; e < A.length / per; e++) { const r = [bb.e + e + 1]; let idx = [...Array(per).keys()];
      if (ord) { const a0 = A[e * per], a1 = A[e * per + 1], a2 = A[e * per + 2]; const ar = (X0[a1 * 3] - X0[a0 * 3]) * (X0[a2 * 3 + 1] - X0[a0 * 3 + 1]) - (X0[a2 * 3] - X0[a0 * 3]) * (X0[a1 * 3 + 1] - X0[a0 * 3 + 1]); if (ar < 0) idx = ord; }
      idx.forEach(k => r.push(bb.n + A[e * per + k] + 1)); if (r.length > 16) L.push(r.slice(0, 16).join(', ') + ',', r.slice(16).join(', ')); else L.push(r.join(', ')); } });   // CalculiX: 한 줄에 16개까지 → C3D20 은 두 줄(첫 줄 끝 쉼표)
  if (AIR) { L.push('*ELEMENT, TYPE=C3D4, ELSET=E_AIR'); const A = AIR.tets, b = airB; for (let e = 0; e < A.length / 4; e++) L.push(`${b.e + e + 1}, ${b.n + A[e * 4] + 1}, ${b.n + A[e * 4 + 1] + 1}, ${b.n + A[e * 4 + 2] + 1}, ${b.n + A[e * 4 + 3] + 1}`);
    L.push(`*EM MATERIAL, ELSET=E_AIR, ${O.emtype === 'magnetostatic' ? 'MUR=1' : 'EPSR=1'}   ** ${T('공기', 'air')}`); }
  P.forEach(p => { const M = MESH.get(p.comp), es = 'E_' + sname(p.name), mt = 'M_' + sname(p.name);
    const mm = matOf(p);
    if (EM) { const g = (k, d) => (mm && mm[k] != null && mm[k] !== '' ? +mm[k] : d), ty = O.emtype;
      if (ty === 'current' && !(g('econd', 0) > 0)) throw new Error(T('통전: 소재에 전기 전도율 σe(S/m)가 없습니다 — [소재]에서 넣으십시오: ', 'DC current: material has no conductivity σe (S/m): ') + p.name);
      L.push(`*EM MATERIAL, ELSET=${es}, ` + (ty === 'current' ? `SIGMA=${g('econd', 0)}` : ty === 'magnetostatic' ? `MUR=${g('mur', 1)}` + (g('br', 0) ? `, BR=${g('br', 0)}, MZ=1` : '') : `EPSR=${g('epsr', 1)}`) + `   ** ${p.mat || ''}`); return; }
    L.push(`*MATERIAL, NAME=${mt}`, `** ${p.mat || ''}${mm ? ' · ' + matText(mm) : ''}`, '*ELASTIC', `${p.E}, ${p.nu}`);
    if (TH) { const k = +((mm && mm.cond) || p.cond); if (!(k > 0)) throw new Error(T('열전달: 소재에 열전도율 k(W/m·K)가 없습니다 — [소재]에서 넣으십시오: ', 'heat transfer: material has no conductivity k (W/m·K): ') + p.name); L.push('*CONDUCTIVITY', `${k}`, `** k ${k} W/(m·K) = mW/(mm·K) (mm·N·s 단위에서 같은 숫자)`); }
    if (NL && O.plastic) { const sy = +(mm && mm.sy); if (sy > 0) L.push('*PLASTIC', `${sy}, 0.0`, ...(+O.hard > 0 ? [`${sy + O.hard * 0.5}, 0.5`] : [])); else L.push(`** ${p.name}: σy 가 없어 탄성으로만 (소성 끔)`); }
    if (is2) L.push(`*SOLID SECTION, ELSET=${es}, MATERIAL=${mt}`, ...(ID2 === 'CAX' ? [] : [`${+MODEL.thick || p.t || 1}`])); else if (M.shell) L.push(`*SHELL SECTION, ELSET=${es}, MATERIAL=${mt}`, `${p.t || 1}`); else L.push(`*SOLID SECTION, ELSET=${es}, MATERIAL=${mt}`); });
  if (P.length > 1 && !(NL && window.SWFemNL)) L.push('** 주의: 파트 사이 묶음(Tie)·접촉은 비선형(nl tie·nl contact)에서만 — 여기서는 파트마다 따로 구속해야 합니다');
  // 절점 집합 (2차면 모서리 중간 절점 포함, 커플링 반원호면 그쪽만)
  const nsetOf = (it) => { const M = MESH.get(it.comp); if (!M) return []; const lin = nodesOf(it); if (!lin.length) return []; const b = base.get(it.comp).n, s = new Set(lin), X = o2 ? M.nodes2 : M.nodes;
    if (o2) { const mid = midMap(M), on = new Set(lin); const addE = (a, c) => { const m = mid.get(a < c ? a * 4194304 + c : c * 4194304 + a); if (m != null) s.add(m); };
      if (it.mode === 'edge') edgesOf(it).forEach(i => addE(M.bed[i * 3], M.bed[i * 3 + 1]));
      else { const fs = facesOf(it); fs && fs.forEach(f => { for (let k = 0; k < 3; k++) { const a = M.btri[f * 3 + k], c = M.btri[f * 3 + (k + 1) % 3]; if (on.has(a) && on.has(c)) addE(a, c); } }); } }
    let out = [...s]; if (it.rp && it.half) out = out.filter(v => halfOk(it, [X[v * 3], X[v * 3 + 1], X[v * 3 + 2]]));
    return out.sort((x, y) => x - y).map(v => v + b + 1); };
  const wrap = a => { const o = []; for (let i = 0; i < a.length; i += 16) o.push(a.slice(i, i + 16).join(', ')); return o; };
  const sets = new Map(), shellOf = it => { const M = MESH.get(it.comp); return !!(M && M.shell); };
  [...MODEL.bcs, ...MODEL.cps].forEach(it => { if (!base.has(it.comp)) return; const ns = nsetOf(it); sets.set(it.id, ns); if (ns.length) L.push(`*NSET, NSET=N_${sname(it.name)}`, ...wrap(ns)); });
  if (EM) { const pl = []; MX(); MODEL.nbcs.filter(c => c.type === 'volt').forEach(c => { const s = MODEL.nsets.find(x => x.name.toUpperCase() === String(c.set).toUpperCase()); const bb = s && base.get(s.comp); if (!bb || !s.ids.length) return pl.push(`** ${c.name}: ${T('세트 없음', 'no set')} ${c.set}`); const nm = sname(c.name); pl.push(`*NSET, NSET=NV_${nm}`); const ids = s.ids.map(v => bb.n + v + 1).sort((x, y) => x - y); for (let i = 0; i < ids.length; i += 16) pl.push(ids.slice(i, i + 16).join(', ')); pl.push(`*POTENTIAL, NSET=NV_${nm}, VALUE=${+c.volt || 0}`); });
    MODEL.bcs.forEach(b => { if (!sets.has(b.id) || !sets.get(b.id).length) return; if (b.type === 'fixed') pl.push(`*POTENTIAL, NSET=N_${sname(b.name)}, VALUE=${+b.volt || 0}`); else pl.push(`** ${b.name}: ${T('전자기장에서 쓰지 않는 조건', 'not used in EM')}`); });
    if (AIR && O.emtype === 'magnetostatic') { const X = AIR.nodes, ids = []; for (let i = 0; i < X.length / 3; i++) if ([0, 1, 2].some(k => Math.abs(X[i * 3 + k] - AIR.lo[k]) < 1e-9 || Math.abs(X[i * 3 + k] - AIR.hi[k]) < 1e-9)) ids.push(airB.n + i + 1);
      pl.push('** ' + T('공기 상자 겉면 φ = 0 (먼 경계, 정자기)', 'air box faces φ = 0 (far boundary, magnetostatic)'), '*NSET, NSET=NV_AIRBOX', ...wrap(ids), '*POTENTIAL, NSET=NV_AIRBOX, VALUE=0'); }
    if (!pl.some(x => x[0] === '*')) throw new Error(T('전자기장: [전위 고정]이 하나도 없습니다 — 전극·접지 면을 찍으십시오', 'EM: no Fixed Potential — pick electrode / ground faces'));
    L.push(...pl);
    if ((P.length > 1 || AIR) && O.emtype !== 'current') P.forEach(p => L.push(`*EM FORCE, ELSET=E_${sname(p.name)}   ** ${T('흡착력(Maxwell 응력) — 둘레에 공기 요소가 있어야 함', 'force (Maxwell stress) — needs air elements around')}`));   // swem 0.2.0 (포트란 0.1.0 은 이 줄을 건너뜀)
    return { text: L.join('\n') + '\n', miss: defMissing(), nodes: nOff, elems: eOff, solver: 'swem' }; }
  // 커플링: 파일럿 노드(RP)
  let rp = nOff; const rpId = new Map(), warn = [];
  if (TH && MODEL.cps.length) L.push('** 열전달: 결합(커플링)은 쓰지 않음');
  (TH ? [] : MODEL.cps).forEach(c => { if (!sets.has(c.id) || !sets.get(c.id).length) return; rp++; rpId.set(c.id, rp); const nm2 = sname(c.name), shell = shellOf(c);
    L.push(`** ${c.name}: Ø${f3(c.r * 2)} mm, axis (${(c.ax || [0, 0, 1]).map(f3).join(', ')}), fit rms ${f3(c.rms)}${c.half ? ', ' + c.half + ' 쪽 반원호만 결합' : ''}, 절점 ${sets.get(c.id).length}`,
      `*NODE, NSET=${sname(c.rp)}`, `${rp}, ${c.c[0].toFixed(6)}, ${c.c[1].toFixed(6)}, ${c.c[2].toFixed(6)}`);
    let dist = c.kind === 'dist' && !shell;
    if (c.kind === 'dist' && shell) warn.push(`** 주의: ${c.name} 쉘 테두리는 Distributing 대신 Kinematic 으로 냄`);
    if (dist) { const M = MESH.get(c.comp), fs = facesOf(c), fe = faceElems(M), eb = base.get(c.comp).e, lines = [];
      fs && fs.forEach(f => { const r = fe(f); if (!r) return; const cen = [0, 1, 2].map(k => (M.nodes[M.btri[f * 3] * 3 + k] + M.nodes[M.btri[f * 3 + 1] * 3 + k] + M.nodes[M.btri[f * 3 + 2] * 3 + k]) / 3); if (halfOk(c, cen)) lines.push(`${eb + r[0] + 1}, S${r[1]}`); });
      if (lines.length) L.push(`*SURFACE, TYPE=ELEMENT, NAME=S_${nm2}`, ...new Set(lines)); else dist = false; }
    if (!dist) L.push(`*SURFACE, TYPE=NODE, NAME=S_${nm2}`, `N_${nm2}`);
    L.push(`*COUPLING, CONSTRAINT NAME=CP_${nm2}, REF NODE=${rp}, SURFACE=S_${nm2}`, dist ? '*DISTRIBUTING' : '*KINEMATIC', '1, 3'); });
  L.push(...warn);
  if (rpId.size) L.push('*NSET, NSET=RPALL', ...wrap([...rpId.values()]));
  // 압력: 사면체 = 요소 면(P1~P4), 육면체 = 요소 면(P1~P6), 쉘 = 요소 자체(P, 법선 쪽 +)
  const presLines = [];
  MODEL.bcs.filter(b => b.type === 'pressure' && base.has(b.comp)).forEach(b => { const M = MESH.get(b.comp), faces = facesOf(b), eb = base.get(b.comp).e; if (!faces) return;
    if (!is2) presLines.push(`** ${b.name}: ${TH ? T('열유속', 'heat flux') : T('압력', 'pressure')}`);   // 165번: 스텝 명령이 압력 줄의 조건을 알아보게
    if (is2) { L.push(`** ${b.name}: ${TH ? T('2D 열전달에서는 열유속 대신 열량(절점 세트)을 쓰십시오', 'use heat (node set) in 2D') : T('2D 해석에서는 면 압력 대신 테두리 힘(절점 세트)을 쓰십시오', 'use edge forces (node set) in 2D')}`); return; }
    if (TH) { const fe = faceElems(M), sn = new Set(); faces.forEach(f => { const r = fe(f); if (!r) return; const ln = `${eb + r[0] + 1}, S${r[1]}, ${(+b.qf || 0) * 1e-3}`; if (!sn.has(ln)) { sn.add(ln); presLines.push(ln); } }); return; }   // W/m² → mW/mm²
    if (M.shell) { const es = new Set(); faces.forEach(f => es.add(M.quad ? f >> 1 : f)); [...es].sort((x, y) => x - y).forEach(f => presLines.push(`${eb + f + 1}, P, ${b.p}`)); return; }
    const fe = faceElems(M), sn = new Set(); faces.forEach(f => { const r = fe(f); if (!r) return; const ln = `${eb + r[0] + 1}, P${r[1]}, ${b.p}`; if (!sn.has(ln)) { sn.add(ln); presLines.push(ln); } }); });   // 육면체는 면 하나가 그림 삼각형 둘 → 한 번만
  const SO = setLinesOut(s => { const bb = base.get(s.comp); if (!bb) return []; const M = MESH.get(s.comp), on = new Set(s.ids), out = new Set(s.ids.map(v => bb.n + v + 1)); if (o2) midMap(M).forEach((m, key) => { const a = Math.floor(key / 4194304), c = key % 4194304; if (on.has(a) && on.has(c)) out.add(bb.n + m + 1); }); return [...out].sort((x, y) => x - y); }, rp + 1, sname);
  L.push(...SO.pre);
  if (NL && window.SWFemNL) {   // 12/25 비선형·접촉 (ext/fem/femnl.js): 강체 금형·Tie·접촉 쌍·침식·풀이 설정 줄 — 이름 = 파트 이름 또는 절점 세트(cm) 이름
    const nlPart = key => P.find(p => p.name.toUpperCase() === key) || P.find(p => p.name.toUpperCase().split(' (')[0] === key);   // 「Part1 (Part1.1)」 은 Part1 로도
    const nlSurf = nm => { const key = String(nm).toUpperCase(), part = nlPart(key), set = !part && (MX(), MODEL.nsets.find(s => s.name.toUpperCase() === key));
      if (!part && !set) throw new Error(T(`비선형: 파트·세트 없음 — ${nm}`, `nonlinear: no part/set ${nm}`)); const comp = part ? part.comp : set.comp, M = MESH.get(comp);
      if (!M || !base.has(comp)) throw new Error(T(`비선형: ${nm} 격자 없음`, `nonlinear: ${nm} has no mesh`)); if (M.shell || is2) throw new Error(T('비선형 면(접촉·Tie)은 3D 고체 격자만 됩니다 — 2D 는 강체 금형(nl rigid)으로', 'nonlinear surfaces (contact/tie) need a 3D solid mesh — in 2D use rigid dies (nl rigid)'));
      const fe = faceElems(M), eb = base.get(comp).e, on = set ? new Set(set.ids) : null, faces = [], nodes = new Set(), mid = o2 ? midMap(M) : null, nb = base.get(comp).n;
      for (let f = 0; f < M.btri.length / 3; f++) { const a = M.btri[f * 3], b = M.btri[f * 3 + 1], c = M.btri[f * 3 + 2]; if (on && !(on.has(a) && on.has(b) && on.has(c))) continue; const r = fe(f); if (!r) continue; faces.push(`${eb + r[0] + 1}, S${r[1]}`);
        [a, b, c].forEach(v => nodes.add(nb + v + 1)); if (mid) [[a, b], [b, c], [c, a]].forEach(([p, q]) => { const m = mid.get(p < q ? p * 4194304 + q : q * 4194304 + p); if (m != null) nodes.add(nb + m + 1); }); }
      return { faces: [...new Set(faces)], nodes: [...nodes].sort((x, y) => x - y) }; };
    const nlNodes = nm => { if (!is2) { try { return nlSurf(nm).nodes; } catch (e) { } } const key = String(nm).toUpperCase(), part = nlPart(key);   // 강체 금형 상대 절점: 3D = 겉면, 2D = 파트 전체 또는 세트
      if (part) { const M = MESH.get(part.comp), b = base.get(part.comp).n, n = (o2 ? M.nodes2 : M.nodes).length / 3; return [...Array(n).keys()].map(v => b + v + 1); }
      MX(); const set = MODEL.nsets.find(s => s.name.toUpperCase() === key); if (!set || !base.has(set.comp)) throw new Error(T(`비선형: 파트·세트 없음 — ${nm}`, `nonlinear: no part/set ${nm}`)); return set.ids.map(v => base.get(set.comp).n + v + 1).sort((x, y) => x - y); };
    const kauto = Math.max(...P.map(p => { const M = MESH.get(p.comp), h = (M && M.q && M.q.havg) || +p.h || 1; return 100 * (+p.E || 2e5) / (2 * (1 + (+p.nu || 0.3))) / h; }));   // 접촉 벌칙 기본 = 100·G/h (N/mm³), swnl 과 ccx 에 같은 값
    L.push(...SWFemNL.inpLines({ surf: nlSurf, nodes: nlNodes, sname, is2, wrap, kauto: +kauto.toPrecision(3), parts: P.map(p => p.name) })); }
  if (TH) L.push('*STEP', '*HEAT TRANSFER, STEADY STATE', '1., 1.');
  else if (NL) L.push(`*STEP${O.nlgeom ? ', NLGEOM' : ''}, INC=${O.nmax}`, '*STATIC', `${O.inc}, 1., ${O.incmin}, ${O.incmax}`);
  else L.push('*STEP', '*STATIC');
  const bl = [];
  MODEL.bcs.forEach(b => { if (!sets.has(b.id) || !sets.get(b.id).length) return; const n = `N_${sname(b.name)}`;
    if (TH) { if (b.type === 'fixed') bl.push(`${n}, 11, 11, ${+b.temp || 0}`); return; }
    if (b.type === 'fixed') bl.push(`${n}, 1, ${is2 ? 2 : shellOf(b) ? 6 : 3}, 0.0`);
    if (b.type === 'disp') (is2 ? ['ux', 'uy'] : ['ux', 'uy', 'uz']).forEach((k, i) => { if (b[k] !== '' && b[k] != null) bl.push(`${n}, ${i + 1}, ${i + 1}, ${b[k]}`); }); });
  MODEL.cps.forEach(c => { if (!rpId.has(c.id)) return; ['ux', 'uy', 'uz', 'rx', 'ry', 'rz'].forEach((k, i) => { if (c[k] !== '' && c[k] != null) bl.push(`${rpId.get(c.id)}, ${i + 1}, ${i + 1}, ${c[k]}`); }); });
  if (bl.length) L.push('*BOUNDARY', ...bl);
  const cl = [];
  MODEL.bcs.forEach(b => { if (b.type !== 'force' || !sets.has(b.id)) return; const ns = sets.get(b.id); if (!ns.length) return; if (TH) { if (+b.q) cl.push(`** ${b.name}: ${b.q} W ${T('를 절점', 'over')} ${ns.length}${T('개에 고르게', ' nodes')} (mW)`, `N_${sname(b.name)}, 11, ${(+b.q * 1000 / ns.length).toExponential(6)}`); return; } cl.push(`** ${b.name}: ${T('합력을 절점', 'total over')} ${ns.length}${T('개에 고르게', ' nodes')}`);
    (is2 ? ['fx', 'fy'] : ['fx', 'fy', 'fz']).forEach((k, i) => { if (+b[k]) cl.push(`N_${sname(b.name)}, ${i + 1}, ${(+b[k] / ns.length).toExponential(6)}`); }); });
  MODEL.cps.forEach(c => { if (!rpId.has(c.id)) return; ['fx', 'fy', 'fz'].forEach((k, i) => { if (+c[k]) cl.push(`${rpId.get(c.id)}, ${i + 1}, ${+c[k]}`); }); });
  if (cl.length) L.push(TH ? '*CFLUX' : '*CLOAD', ...cl);
  if (presLines.length) L.push(TH ? '*DFLUX' : '*DLOAD', ...presLines);
  if (TH) { if (SO.stp.length) L.push('** 열전달: 세트 구속·하중(변위 자유도)은 쓰지 않음'); L.push('*NODE FILE', 'NT', '*EL FILE', 'HFL', '*END STEP'); return { text: L.join('\n') + '\n', miss: defMissing(), nodes: nOff, elems: eOff, solver }; }
  L.push(...SO.stp);
  L.push(anyShell ? '*NODE FILE, OUTPUT=2D' : '*NODE FILE', 'U, RF', anyShell ? '*EL FILE, OUTPUT=2D' : '*EL FILE', NL ? 'S, E, PEEQ' : 'S');
  if (rpId.size) L.push('*NODE PRINT, NSET=RPALL', 'U, RF');
  MODEL.bcs.forEach(b => { if ((b.type === 'fixed' || b.type === 'disp') && sets.has(b.id) && sets.get(b.id).length) L.push(`*NODE PRINT, NSET=N_${sname(b.name)}, TOTALS=ONLY`, 'RF'); });
  L.push('*END STEP');
  const miss = defMissing();
  return { text: L.join('\n') + '\n', miss, nodes: nOff + rpId.size, elems: eOff, solver, warn: IW };
}
function midMap(M) { if (M._mid) return M._mid; const m = new Map(), A = M.E2, per = M.per2, pr = M.mp, nc = M.per1;
  for (let e = 0; e < A.length / per; e++) pr.forEach(([a, b], i) => { const p = A[e * per + a], q = A[e * per + b]; m.set(p < q ? p * 4194304 + q : q * 4194304 + p, A[e * per + nc + i]); }); M._mid = m; return m; }
function faceElems(M) {   // 겉면 삼각형 → (요소, Abaqus/CalculiX 면 번호 S1~S4)
  if (M.shell) return f => [M.quad ? f >> 1 : f, 1];
  if (M.hex) return f => [M.bfe[(f >> 1) * 2], M.bfe[(f >> 1) * 2 + 1]];   // 겉면 사각형 q = 삼각형 2q·2q+1 → (요소, 면 S1~S6)
  if (!M._fe) { const T4 = M.tets, map = new Map(), fl = [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];
    const onB = new Uint8Array(M.nodes.length / 3); for (const v of M.btri) onB[v] = 1;
    for (let e = 0; e < T4.length / 4; e++) { let c = 0; for (let k = 0; k < 4; k++) c += onB[T4[e * 4 + k]]; if (c < 3) continue;
      fl.forEach((f, i) => { const a = [T4[e * 4 + f[0]], T4[e * 4 + f[1]], T4[e * 4 + f[2]]].sort((x, y) => x - y); map.set(a.join(','), [e, i + 1]); }); }
    M._fe = map; }
  return f => M._fe.get([M.btri[f * 3], M.btri[f * 3 + 1], M.btri[f * 3 + 2]].sort((x, y) => x - y).join(',')) || null;
}
ACT.fem_export = async () => {
  if (IMP && IMP.fmt === 'k' && !MODEL.parts.length) return tell(T('읽은 .k 는 원문 그대로 둡니다. .k 는 해석 정의(Analysis_SW)에서 만들어 냅니다 — 156번 3단계', 'An imported .k stays as is; .k decks are generated from the Analysis_SW definition'));
  if (IMP && !MODEL.parts.length) { const name = IMP.name.split('/').pop().replace(/\.inp$/i, '') + (impChanged() ? '_edit' : '') + '.inp'; let txt; try { txt = impChanged() ? impExportText() : (IMP.lines ? IMP.lines.join('\n') : IMP.text); } catch (e) { return tell(T('내보내기 실패: ', 'Export failed: ') + e.message); } await dl(name, txt); return tell(T(`해석 입력 저장: ${name} (읽은 .inp${IMP.dirty ? ' + 고친 구속·하중' : ''})`, `Solver input saved: ${name} (imported .inp${IMP.dirty ? ' + edited loads' : ''})`)); }
  let r; try { r = buildInp(); } catch (e) { return tell(T('내보내기 실패: ', 'Export failed: ') + e.message); }
  const name = (PROD || 'Product1').replace(/\.[^.]*$/, '') + '_' + MODEL.name.replace(/\W+/g, '') + '.inp';
  if (await checkStale()) return;
  await dl(name, r.text);
  const run = r.solver === 'ccx' ? `ccx -i ${name.replace(/\.inp$/, '')}` : `swx_fem ${name}`;
  tell(T(`해석 입력 저장(CalculiX 문법): ${name} (절점 ${fmtN(r.nodes)}, 요소 ${fmtN(r.elems)}) · 풀기: ${run} → 결과 파일을 [결과 불러오기]`, `Solver input saved (CalculiX syntax): ${name} (${fmtN(r.nodes)} nodes, ${fmtN(r.elems)} elements) · run: ${run}, then Load Results`) + (r.miss ? T(` — 8항목 중 ${r.miss}칸 비어 있음`, ` — ${r.miss} of 8 items empty`) : ''));
};
async function dl(name, text) {
  const blob = new Blob([text], { type: 'text/plain' });
  if (window.SW && SW.download) { try { await SW.download(name, new Uint8Array(await blob.arrayBuffer())); return; } catch (e) { } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function pickTexts(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = accept; i.onchange = async () => { const o = []; for (const f of i.files || []) o.push({ name: f.name, text: await f.text() }); res(o); }; i.click(); }); }
function pickText(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { const f = i.files && i.files[0]; res(f ? { name: f.name, text: await f.text() } : null); }; i.click(); }); }
/* 폴더 고르기 — 대표님 12/15 "폴더만 지정하면 끝나도록, 여러 개 찍게 하지 말고" (하위 폴더까지 한 번에) */
const FTXT = /\.(inp|csv|frd|swres|dat|txt|fem_sw|json|k|key|dyn|analysis_sw)$/i;
function pickFolder() { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.webkitdirectory = true; i.multiple = true; i.setAttribute('webkitdirectory', ''); i.onchange = () => { const o = []; for (const f of i.files || []) { const p = f.webkitRelativePath || f.name; if (FTXT.test(f.name) && f.size < 200e6) o.push({ name: f.name, path: p, depth: p.split('/').length, file: f }); } res(o); }; i.oncancel = () => res([]); i.click(); }); }
const readF = async f => { if (f.text == null) f.text = await f.file.text(); return f; };
/* 해석 입력 고르기: 가장 위 폴더의 .inp (여럿이면 이름순 첫째) */
function pickInp(list) { const a = list.filter(f => /\.inp$/i.test(f.name)).sort((x, y) => x.depth - y.depth || x.path.localeCompare(y.path)); return a[0] || null; }
ACT.fem_save = async () => { const name = (PROD || 'Product1').replace(/\.[^.]*$/, '') + '.Fem_SW'; await dl(name, JSON.stringify(MODEL, null, 1)); tell(T('FEM 정의 저장: ', 'FEM definition saved: ') + name + T(' (격자는 [격자 생성]으로 다시 만듭니다)', ' (meshes are regenerated)')); };
ACT.fem_open = async () => {
  const list = await pickFolder(); if (!list.length) return tell(T('폴더에 .inp·.Fem_SW·결과 파일이 없습니다', 'No .inp/.Fem_SW/result files in that folder'));
  const inp = pickInp(list);
  if (!inp && list.some(f => /\.(k|key|dyn)$/i.test(f.name))) { try { await openKList(list); } catch (e) { tell(T('.k 를 읽지 못했습니다: ', 'Cannot read .k: ') + (e.message || e)); } return; }
  if (inp) { await readF(inp); try { importInp(inp.path, inp.text); } catch (e) { return tell(T('.inp 를 읽지 못했습니다: ', 'Cannot read .inp: ') + e.message); }
    const n = list.filter(f => /\.inp$/i.test(f.name)).length; if (n > 1) tell(T(`해석 입력 ${inp.path} 를 열었습니다 (폴더에 .inp ${n}개 — 가장 위 폴더 것)`, `Opened ${inp.path} (${n} .inp in folder — top-most used)`));
    if (stagesOf(list).length || list.some(f => /^(growth|pv)\.csv$/i.test(f.name))) await loadFolder(list, true); return; }
  const def = list.filter(f => /\.(fem_sw|json)$/i.test(f.name)).sort((x, y) => x.depth - y.depth)[0];
  if (def) { await readF(def); openDef(def); return; }
  tell(T('폴더에 해석 입력(.inp)이나 FEM 정의(.Fem_SW)가 없습니다', 'No .inp or .Fem_SW in that folder'));
};
function openDef(f) { try { const o = JSON.parse(f.text); if (!o || !Array.isArray(o.parts)) throw new Error('형식'); MODEL = Object.assign(blank(), o); MESH.clear(); RES = null; NID = 1 + Math.max(0, ...allItems().map(x => x.id || 0));
  const lost = MODEL.parts.filter(p => !compOf(p.comp)); saveLS(); redrawTree(); draw(); tell(T('FEM 정의를 열었습니다 — [격자 생성]을 누르십시오', 'FEM definition opened — press Generate Mesh') + (lost.length ? T(` (조립에 없는 부품 ${lost.length}개)`, ` (${lost.length} missing components)`) : '')); } catch (e) { tell(T('FEM 정의를 읽지 못했습니다: ', 'Cannot read FEM definition: ') + e.message); } };


/* ───── .inp 읽어 보기 (CalculiX·Abaqus 문법, 자체 포트란 솔버 입력도) — 대표님 12/14 "하중·구속이 어디 들어갔는지 CAD 화면에서 봐야" ─────
   절점·요소(C3D4/10, C3D6/15, C3D8/20, S3/S6/S4/S8, CPS·CPE·CAX 3/4/6/8)·NSET·ELSET(GENERATE)·BOUNDARY·CLOAD·DLOAD·COUPLING·EQUATION 을 읽어
   겉면을 그리고, 구속·하중·결합 절점을 색 표시로 보여 줌. 결과(.frd·.swres)는 원래 절점 번호로 맞춤. */
let IMP = null;
const IKEY = 'imp';
function importInp(name, text) {
  const nodes = new Map(), elems = [], nset = new Map(), elset = new Map(), surf = new Map(), items = []; let kw = null, prm = {}, cur = null, cpl = null;
  const add = (m, k, v) => { k = k.toUpperCase(); let a = m.get(k); if (!a) { a = []; m.set(k, a); } a.push(v); };
  const nodesIn = t => { t = String(t).trim(); if (/^-?\d+$/.test(t)) return [+t]; return nset.get(t.toUpperCase()) || []; };
  const elemsIn = t => { t = String(t).trim(); if (/^-?\d+$/.test(t)) return [+t]; return elset.get(t.toUpperCase()) || []; };
  const pmap = line => { const o = {}; line.split(',').slice(1).forEach(x => { const [k, v] = x.split('='); if (k && k.trim()) o[k.trim().toUpperCase()] = v == null ? true : v.trim(); }); return o; };
  const ECORN = { C3D4: 4, C3D10: 4, C3D6: 6, C3D15: 6, C3D8: 8, C3D8R: 8, C3D8I: 8, C3D20: 8, C3D20R: 8, S3: 3, S3R: 3, S6: 3, STRI65: 3, S4: 4, S4R: 4, S8R: 4, S8: 4, CPS3: 3, CPE3: 3, CAX3: 3, CPS6: 3, CPE6: 3, CAX6: 3, CPS4: 4, CPE4: 4, CPS4R: 4, CPE4R: 4, CAX4: 4, CPS8: 4, CPE8: 4, CPS8R: 4, CPE8R: 4, CAX8: 4, M3D3: 3, M3D4: 4 };
  const lines = text.split(/\r?\n/); let gen = false, pend = null;
  for (let li = 0; li < lines.length; li++) { const raw = lines[li];
    const ln = raw.trim(); if (!ln || ln.startsWith('**')) continue;
    if (ln[0] === '*') { pend = null; kw = ln.split(',')[0].slice(1).trim().toUpperCase(); prm = pmap(ln); gen = !!prm.GENERATE; cur = null;
      if (kw === 'ELEMENT') cur = { ty: String(prm.TYPE || '').toUpperCase(), set: prm.ELSET };
      if (kw === 'NSET' || kw === 'ELSET') cur = (prm.NSET || prm.ELSET || '').toUpperCase();
      if (kw === 'SURFACE') cur = { name: (prm.NAME || '').toUpperCase(), type: String(prm.TYPE || 'ELEMENT').toUpperCase(), rows: [] }, surf.set(cur.name, cur);
      if (kw === 'COUPLING') { cpl = { ln: li, rp: prm['REF NODE'], surf: (prm.SURFACE || '').toUpperCase(), name: prm['CONSTRAINT NAME'] || 'Coupling' }; }
      if ((kw === 'KINEMATIC' || kw === 'DISTRIBUTING') && cpl) { cpl.kind = kw; items.push({ k: 'cp', kw: 'COUPLING', ln: cpl.ln, label: `${cpl.name} → RP ${cpl.rp} (${kw === 'KINEMATIC' ? 'Kinematic' : 'Distributing'})`, cpl }); cpl = null; }
      if (kw === 'EQUATION') pend = { n: 0, terms: [] };
      continue; }
    const f = ln.split(',').map(x => x.trim()).filter(x => x !== '');
    if (kw === 'NODE') { const id = +f[0]; nodes.set(id, [+f[1] || 0, +f[2] || 0, +f[3] || 0]); if (prm.NSET) add(nset, prm.NSET, id); }
    else if (kw === 'ELEMENT' && cur) { if (cur.cont) { cur.cont.c.push(...f.map(Number)); if (cur.cont.c.length >= cur.cont.need) cur.cont = null; continue; }
      const nc = ECORN[cur.ty.replace(/H$/, '')] || 0; const e = { id: +f[0], ty: cur.ty, c: f.slice(1).map(Number) }; const full = { C3D10: 10, C3D20: 20, C3D20R: 20, C3D15: 15 }[cur.ty] || 0;
      if (full && e.c.length < full) { cur.cont = e; e.need = full; } if (nc) elems.push(e); if (cur.set) add(elset, cur.set, e.id); }
    else if (kw === 'NSET' && cur) { if (gen) { for (let i = +f[0]; i <= +f[1]; i += (+f[2] || 1)) add(nset, cur, i); } else f.forEach(t => nodesIn(t).forEach(n => add(nset, cur, n))); }
    else if (kw === 'ELSET' && cur) { if (gen) { for (let i = +f[0]; i <= +f[1]; i += (+f[2] || 1)) add(elset, cur, i); } else f.forEach(t => elemsIn(t).forEach(n => add(elset, cur, n))); }
    else if (kw === 'SURFACE' && cur) cur.rows.push(f);
    else if (kw === 'BOUNDARY') { const ns = nodesIn(f[0]), d1 = +f[1], d2 = +(f[2] || f[1]), v = f[3] != null ? +f[3] : 0; if (!isFinite(d1)) continue;
      items.push({ k: 'bc', label: `${f[0]} · ${T('자유도', 'dof')} ${d1}${d2 !== d1 ? '~' + d2 : ''} = ${v}`, nodes: ns, d1, d2, v, ln: li, set: f[0], kw: 'BOUNDARY' }); }
    else if (kw === 'CLOAD') { const ns = nodesIn(f[0]), d = +f[1], v = +f[2]; items.push({ k: 'ld', label: `${f[0]} · F${d} = ${v} N${ns.length > 1 ? ' ×' + ns.length : ''}`, nodes: ns, d, v, ln: li, set: f[0], kw: 'CLOAD' }); }
    else if (kw === 'DLOAD') { const es = elemsIn(f[0]); items.push({ k: 'pr', label: `${f[0]} · ${f[1]} = ${f[2]}`, elems: es, lab: (f[1] || '').toUpperCase(), v: +f[2], ln: li, set: f[0], kw: 'DLOAD' }); }
    else if (kw === 'EQUATION' && pend) { if (!pend.n) { pend.n = +f[0]; continue; } for (let i = 0; i + 2 < f.length + 1; i += 3) if (f[i] != null) pend.terms.push(+f[i]); if (pend.terms.length >= pend.n) { items.push({ k: 'eq', label: `*EQUATION ${pend.n}${T('항', ' terms')}: ${T('절점', 'nodes')} ${pend.terms.join(', ')}`.slice(0, 120), nodes: pend.terms }); pend = { n: 0, terms: [] }; } }
  }
  if (!nodes.size || !elems.length) throw new Error(T('절점·요소를 읽지 못했습니다', 'no nodes/elements'));
  // 겉면: 3D 요소 면 중 한 번만 나오는 것, 2D·쉘 요소는 그대로
  const FACES = { 4: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]], 6: [[0, 2, 1], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], 8: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] };
  const fc = new Map(), tris = [], triE = [], pe = [];   // pe: 요소의 실제 변(사각형은 4변, 그림용 대각선 빼고)
  const pushPoly = (poly, eid) => { for (let i = 1; i + 1 < poly.length; i++) { tris.push(poly[0], poly[i], poly[i + 1]); triE.push(eid); } for (let i = 0; i < poly.length; i++) pe.push(poly[i], poly[(i + 1) % poly.length]); };
  elems.forEach(e => { const nc = ECORN[e.ty.replace(/H$/, '')]; const c = e.c.slice(0, nc);
    if (/^C3D/.test(e.ty)) FACES[nc].forEach(fl => { const poly = fl.map(i => c[i]), key = [...poly].sort((a, b) => a - b).join(','); const o = fc.get(key); if (o) o.n++; else fc.set(key, { n: 1, poly, e: e.id }); });
    else pushPoly(c, e.id); });
  fc.forEach(v => { if (v.n === 1) pushPoly(v.poly, v.e); });
  const used = [...new Set(tris)].filter(id => nodes.has(id)), idx = new Map(); used.forEach((id, i) => idx.set(id, i));
  // 구속 절점 중 겉면에 없는 것(안쪽·RP)도 그림에 들어가게 절점 배열에 더함
  const extra = new Set(); items.forEach(it => (it.nodes || []).forEach(n => { if (!idx.has(n) && nodes.has(n)) extra.add(n); })); items.forEach(it => { if (it.cpl && nodes.has(+it.cpl.rp) && !idx.has(+it.cpl.rp)) extra.add(+it.cpl.rp); });
  extra.forEach(n => { idx.set(n, used.length); used.push(n); });
  const N = new Float64Array(used.length * 3); used.forEach((id, i) => { const p = nodes.get(id); N[i * 3] = p[0]; N[i * 3 + 1] = p[1]; N[i * 3 + 2] = p[2]; });
  const B = new Uint32Array(tris.length); let k = 0; for (let i = 0; i < tris.length; i += 3) { if (!idx.has(tris[i]) || !idx.has(tris[i + 1]) || !idx.has(tris[i + 2])) continue; B[k++] = idx.get(tris[i]); B[k++] = idx.get(tris[i + 1]); B[k++] = idx.get(tris[i + 2]); }
  const BE = []; for (let i = 0; i < pe.length; i += 2) if (idx.has(pe[i]) && idx.has(pe[i + 1])) BE.push(idx.get(pe[i]), idx.get(pe[i + 1]));
  const M = { bedge: Uint32Array.from(BE), nodes: N, btri: B.slice(0, k), tets: new Uint32Array(0), ids: Int32Array.from(used), idx, st: [used.length, elems.length, k / 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], imported: true, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  prepMesh(M);
  // 결합: 면(요소 면) 또는 절점 표면 → 절점
  const EB = new Map(elems.map(e => [e.id, e]));
  items.forEach(it => { if (!it.cpl) return; const sf = surf.get(it.cpl.surf); const ns = new Set(); if (sf) sf.rows.forEach(r => { if (sf.type === 'NODE') nodesIn(r[0]).forEach(n => ns.add(n)); else { const fe = elemsIn(r[0]), fn = +String(r[1] || 'S1').replace(/\D/g, '') - 1; fe.forEach(eid => { const e = EB.get(eid); if (!e) return; const nc = ECORN[e.ty.replace(/H$/, '')], fl = (FACES[nc] || [])[fn]; (fl || []).forEach(i => ns.add(e.c[i])); }); } });
    it.nodes = [...ns]; const rp = nodes.get(+it.cpl.rp); it.rpP = rp || null; });
  const ty = [...new Set(elems.map(e => e.ty))].join('·');
  MESH.set(IKEY, M); IMP = { all: nodes, nsets: nset, elsets: elset, lines, name, items, ty, nn: nodes.size, ne: elems.length, h: avgEdge(M), text, sw: swLines(text),
    order: [...nodes.keys()], el: elems.map(e => e.c.slice(0, ECORN[e.ty.replace(/H$/, '')])), ek: elems.map(e => ekind(e.ty, ECORN[e.ty.replace(/H$/, '')])) }; RES = null; DEF = 0; GROW = null; qualMesh(M).then(() => { redrawTree(); draw(); });
  redrawTree(); draw(); fitImp();
  tell(T(`읽음: ${name} — 절점 ${fmtN(nodes.size)}, 요소 ${fmtN(elems.length)} (${ty}), 구속·하중·결합 ${items.length}줄. 트리 "Imported" 줄을 누르면 그 절점이 빛납니다`, `Read ${name}: ${fmtN(nodes.size)} nodes, ${fmtN(elems.length)} elements (${ty}), ${items.length} BC/load/coupling lines`));
}
function avgEdge(M) { const N = M.nodes, B = M.btri; let s = 0, n = 0; for (let f = 0; f < B.length / 3 && n < 3000; f += Math.max(1, Math.floor(B.length / 9000))) { const a = B[f * 3] * 3, b = B[f * 3 + 1] * 3; s += Math.hypot(N[a] - N[b], N[a + 1] - N[b + 1], N[a + 2] - N[b + 2]); n++; } return n ? s / n : 1; }
const IMPC = { bc: [0.18, 0.42, 0.95], ld: [0.93, 0.25, 0.22], pr: [0.95, 0.58, 0.08], cp: [0.62, 0.32, 0.9], eq: [0.1, 0.75, 0.75], kp: [0.2, 0.7, 0.3], kc: [0.62, 0.32, 0.9], km: [0.93, 0.25, 0.22], kx: [0.95, 0.58, 0.08] };
function impLines(addL) {   // 구속 = 파란 세모 표시, 힘 = 빨간 화살, 결합 = 보라 거미줄, 식 = 청록 점
  const M = MESH.get(IKEY); if (!IMP || !M) return; const h = IMP.h * 0.6, hl = SEL && SEL.k === 'imp' ? SEL.i : -1;
  const dk = DEF > 0 && M.du && RES ? DEF : 0;   // 변형 배율을 주면 표시도 절점과 함께 움직임
  // RP(핀 기준점)은 요소에 없어 결과 변위가 비는 일이 많음 → 묶인 절점들의 평균 이동을 씀
  const rpDu = new Map(); if (dk) IMP.items.forEach(o => { if (o.k !== 'cp' || !o.cpl || !o.nodes) return; const j = M.idx.get(+o.cpl.rp); if (j != null && Math.hypot(M.du[j * 3], M.du[j * 3 + 1], M.du[j * 3 + 2]) > 0) return; const m = [0, 0, 0]; let n = 0; for (const id of o.nodes) { const q = M.idx.get(+id); if (q == null) continue; m[0] += M.du[q * 3]; m[1] += M.du[q * 3 + 1]; m[2] += M.du[q * 3 + 2]; n++; } if (n) rpDu.set(+o.cpl.rp, m.map(x => x / n)); });
  const P0 = id => { const j = M.idx.get(+id); if (j == null) return null; const o = j * 3, u = rpDu.get(+id); return dk ? [M.nodes[o] + dk * (u ? u[0] : M.du[o]), M.nodes[o + 1] + dk * (u ? u[1] : M.du[o + 1]), M.nodes[o + 2] + dk * (u ? u[2] : M.du[o + 2])] : [M.nodes[o], M.nodes[o + 1], M.nodes[o + 2]]; };
  IMP.items.forEach((it, i) => { if (it.off) return; if (/^k[pcmx]$/.test(it.k) && i !== hl) return; const col = i === hl ? [1, 0.85, 0.1] : IMPC[it.k]; const P = P0;
    const ns = it.nodes || [], step = Math.max(1, Math.floor(ns.length / (i === hl ? 4000 : 400)));
    if (it.k === 'cp' && it.rpP) { const rp = P(it.cpl.rp) || it.rpP; for (let q = 0; q < ns.length; q += Math.max(1, Math.floor(ns.length / 60))) { const p = P(ns[q]); if (p) addL(rp, p, col); } return; }
    if (it.k === 'pr') { return; }
    for (let q = 0; q < ns.length; q += step) { const p = P(ns[q]); if (!p) continue;
      if (it.k === 'ld') { const d = [0, 0, 0]; d[(it.d - 1) % 3] = Math.sign(it.v || 1) * h * 2.5; addL([p[0] - d[0], p[1] - d[1], p[2] - d[2]], p, col); }
      else { const ax = it.k === 'bc' ? (it.d1 - 1) % 3 : 0, o = [0, 0, 0]; o[ax] = -h; const a = [p[0] + o[0], p[1] + o[1], p[2] + o[2]], w = (ax + 1) % 3, b1 = a.slice(), b2 = a.slice(); b1[w] += h * 0.6; b2[w] -= h * 0.6; addL(p, b1, col); addL(p, b2, col); addL(b1, b2, col); } } });
}
ACT.fem_open_inp = async () => { const f = await pickText('.inp'); if (!f) return; try { if (!FEM_ON) enterFem(); importInp(f.name, f.text); } catch (e) { tell(T('.inp 를 읽지 못했습니다: ', 'Cannot read .inp: ') + e.message); } };
/* ───── 결과 불러오기: SWRES (글자) 또는 CSV — 절점 번호(내보낸 .inp 번호) + 값 열 ─────
   SWRES 1
   COLUMNS node ux uy uz mises
   1 0.0 0.0 -1.2e-3 12.5
   … (공백·쉼표 모두 됨, ** 로 시작하면 주석) */
/* CalculiX .frd (글자): 마지막 단계의 DISP(ux uy uz)·STRESS(sxx syy szz sxy syz szx → mises) — 절점 번호 = 내보낸 .inp 번호 */
/* 주응력·주변형률·등가 변형률 덧붙임 — 대표님 12/15 "스트레인도, 프린시펄 스트레스도"
   대칭 3×3 고윳값(삼각 함수 풀이). 없는 성분(szz·syz·szx 등)은 0 으로 봄(평면 응력). 큰 순서 1 ≥ 2 ≥ 3 */
function eig3(a, b, c, d, e, f) {   // [[a,d,f],[d,b,e],[f,e,c]]
  const p1 = d * d + e * e + f * f; if (p1 < 1e-30) return [a, b, c].sort((x, y) => y - x);
  const q = (a + b + c) / 3, p2 = (a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * p1, p = Math.sqrt(p2 / 6);
  const B = [(a - q) / p, d / p, f / p, d / p, (b - q) / p, e / p, f / p, e / p, (c - q) / p];
  const r = (B[0] * (B[4] * B[8] - B[5] * B[7]) - B[1] * (B[3] * B[8] - B[5] * B[6]) + B[2] * (B[3] * B[7] - B[4] * B[6])) / 2;
  const ph = r <= -1 ? Math.PI / 3 : r >= 1 ? 0 : Math.acos(r) / 3, l1 = q + 2 * p * Math.cos(ph), l3 = q + 2 * p * Math.cos(ph + 2 * Math.PI / 3);
  return [l1, 3 * q - l1 - l3, l3];
}
/* 평면(2D) 값이면(yz·zx 성분 0) 면 안 주값 1·2 + 3 = zz (대표님 "2D 면 응력이면 S1·S2"), 아니면 3D 고윳값 */
function prin(a, b, c, d, e, f) {
  if (Math.abs(e) + Math.abs(f) <= 1e-12 * (Math.abs(a) + Math.abs(b) + Math.abs(d) + 1e-30)) { const m = (a + b) / 2, r = Math.hypot((a - b) / 2, d); return [m + r, m - r, c]; }
  return eig3(a, b, c, d, e, f);
}
function enrich(R) {
  const c = R.cols, g = k => c.indexOf(k), z = (r, i) => (i >= 0 && isFinite(r[i]) ? r[i] : 0);
  const S = ['sxx', 'syy', 'szz', 'sxy', 'syz', 'szx'].map(g), E = ['exx', 'eyy', 'ezz', 'exy', 'eyz', 'ezx'].map(g), add = [];
  if (S[0] >= 0 && S[1] >= 0 && !c.includes('s1')) add.push(['s1', 's2', 's3'], r => { if (!isFinite(r[S[0]])) return [NaN, NaN, NaN]; return prin(z(r, S[0]), z(r, S[1]), z(r, S[2]), z(r, S[3]), z(r, S[4]), z(r, S[5])); });
  if (S[0] >= 0 && S[1] >= 0 && g('mises') < 0 && g('seq') < 0) add.push(['mises'], r => { const [a, b, cc, d, e, f] = S.map(i => z(r, i)); return [Math.sqrt(0.5 * ((a - b) ** 2 + (b - cc) ** 2 + (cc - a) ** 2) + 3 * (d * d + e * e + f * f))]; });
  if (E[0] >= 0 && E[1] >= 0 && !c.includes('e1')) add.push(['e1', 'e2', 'e3'], r => { if (!isFinite(r[E[0]])) return [NaN, NaN, NaN]; return prin(z(r, E[0]), z(r, E[1]), z(r, E[2]), z(r, E[3]), z(r, E[4]), z(r, E[5])); });
  if (E[0] >= 0 && E[2] >= 0 && !c.includes('eeq')) add.push(['eeq'], r => { const [a, b, cc, d, e, f] = E.map(i => z(r, i)), m = (a + b + cc) / 3, A = a - m, B = b - m, C = cc - m; return [Math.sqrt(2 / 3 * (A * A + B * B + C * C + 2 * (d * d + e * e + f * f)))]; });
  for (let i = 0; i < add.length; i += 2) { const ks = add[i], fn = add[i + 1]; R.cols = R.cols.concat(ks); R.rows.forEach(r => r.push(...fn(r))); }
  return R;
}
/* .frd 증분별로 나눔 (1PSTEP 줄마다 새 증분) → [{inc, time, cols, rows}] */
function frdSteps(text) {
  const out = [], lines = text.split(/\r?\n/); let cur = null, buf = [];
  const flush = () => { if (cur && buf.length) { try { const R = parseFrd(buf.join('\n')); out.push(Object.assign(cur, R)); } catch (e) { } } buf = []; };
  // 증분 = 100CL 줄의 시간 값이 바뀔 때, 또는 같은 시간에 DISP 가 다시 나올 때
  let seenU = false;
  for (const ln of lines) { if (/^\s*1PSTEP/.test(ln)) continue;
    if (/^\s*100C/.test(ln)) { const t = +ln.slice(12, 24); if (!cur || (isFinite(t) && t !== cur.time)) { flush(); cur = { inc: out.length + 1, time: isFinite(t) ? t : 0 }; seenU = false; } }
    if (cur && /^\s*-4\s+DISP/.test(ln)) { if (seenU) { flush(); cur = { inc: out.length + 1, time: cur.time }; } seenU = true; }
    if (cur) buf.push(ln); }
  flush(); out.forEach((o, i) => { o.inc = i + 1; }); if (!out.length) { try { out.push(Object.assign({ inc: 1, time: 1 }, parseFrd(text))); } catch (e) { } }
  return out;
}
function parseFrd(text) {
  const lines = text.split(/\r?\n/), by = new Map(); let blk = null, wid = 10, hasE = false, hasP = false, hasU = false, hasS = false, hasT = false, hasTh = false;
  // 전자기(MOD-007 swem): -4 EMPOT(V|PHI) · EMFLD(EX..|HX..) · EMFLX(DX..|JX..|BX..) — 열 이름 volt|phi, ex ey ez, hx hy hz, dx dy dz, jx jy jz, bx by bz (+ emag hmag dmag jmag bmag)
  const em = new Map(), emC = []; let emB = null;
  const row = n => { let r = by.get(n); if (!r) { r = [n, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN, NaN]; by.set(n, r); } return r; };
  for (const ln of lines) {
    if (/^\s*-4\s+EM(POT|FLD|FLX)\b/.test(ln)) { blk = 'em'; emB = []; continue; }
    if (blk === 'em' && /^\s*-5\s/.test(ln)) { const c = ln.trim().split(/\s+/)[1].toLowerCase(), nm = c === 'v' ? 'volt' : c; emB.push(nm); if (!emC.includes(nm)) emC.push(nm); continue; }
    if (blk === 'em' && /^ -1/.test(ln)) { const nlong = ln.length >= 13 && (ln.length - 13) % 12 === 0, w = nlong ? 10 : 5, n = +ln.slice(3, 3 + w); let r = em.get(n); if (!r) em.set(n, (r = {})); for (let o = 3 + w, q = 0; o + 12 <= ln.length && q < emB.length; o += 12, q++) r[emB[q]] = +ln.slice(o, o + 12); continue; }
    if (/^\s*-4\s+DISP/.test(ln)) { blk = 'u'; hasU = true; continue; } if (/^\s*-4\s+STRESS/.test(ln)) { blk = 's'; hasS = true; continue; } if (/^\s*-4\s+NDTEMP/.test(ln)) { blk = 't'; hasT = true; continue; } if (/^\s*-4\s+TOSTRAIN/.test(ln)) { blk = 'e'; hasE = true; continue; } if (/^\s*-4\s+PE\b/.test(ln)) { blk = 'p'; hasP = true; continue; } if (/^\s*-4\s+THICK\b/.test(ln)) { blk = 'th'; hasTh = true; continue; } if (/^\s*-4\s/.test(ln)) { blk = null; continue; }
    if (/^\s*-3/.test(ln)) { blk = null; continue; }
    if (!blk || !/^ -1/.test(ln)) continue;
    // 고정 폭: ' -1' + 절점(I10 또는 I5) + 값 E12.5
    const nlong = ln.length >= 13 && (ln.length - 13) % 12 === 0; wid = nlong ? 10 : 5; const n = +ln.slice(3, 3 + wid), v = []; for (let o = 3 + wid; o + 12 <= ln.length; o += 12) v.push(+ln.slice(o, o + 12));
    const r = row(n); if (blk === 'u') { r[1] = v[0]; r[2] = v[1]; r[3] = v[2]; }
    else if (blk === 'e') { for (let q = 0; q < 6; q++) r[11 + q] = v[q]; }
    else if (blk === 'p') { r[17] = v[0]; }
    else if (blk === 't') { r[18] = v[0]; }
    else if (blk === 'th') { r[19] = v[0]; }   // swnl 평면응력(CPS) 두께 비 t/t0 (12/25)
    else { const [a, b, c, d, e, f] = v; r[4] = a; r[5] = b; r[6] = c; r[7] = d; r[8] = e; r[9] = f; r[10] = Math.sqrt(0.5 * ((a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2) + 3 * (d * d + e * e + f * f)); } }
  if (!by.size && !em.size) throw new Error(T('.frd 에 DISP·STRESS·NDTEMP·EM 결과가 없습니다', 'no DISP/STRESS/NDTEMP/EM results in .frd'));
  if (em.size) { em.forEach((_, n) => row(n)); ['e', 'h', 'd', 'j', 'b'].forEach(k => { if (emC.includes(k + 'x')) emC.push(k + 'mag'); }); }
  let cols = ['node', 'ux', 'uy', 'uz', 'sxx', 'syy', 'szz', 'sxy', 'syz', 'szx', 'mises', 'exx', 'eyy', 'ezz', 'exy', 'eyz', 'ezx', 'peeq', 'temp', 'thick'], rows = [...by.values()];
  const drop = []; if (!hasU) drop.push(1, 2, 3); if (!hasS) drop.push(4, 5, 6, 7, 8, 9, 10); if (!hasE) drop.push(11, 12, 13, 14, 15, 16); if (!hasP) drop.push(17); if (!hasT) drop.push(18); if (!hasTh) drop.push(19);
  if (drop.length) { const keep = cols.map((_, i) => i).filter(i => !drop.includes(i)); cols = keep.map(i => cols[i]); rows = rows.map(r => keep.map(i => r[i])); }
  if (em.size) { cols = cols.concat(emC); rows.forEach(r => { const o = em.get(r[0]) || {}; emC.forEach(c => { const m = /^([ehdjb])mag$/.exec(c); r.push(m ? Math.hypot(o[m[1] + 'x'] || 0, o[m[1] + 'y'] || 0, o[m[1] + 'z'] || 0) : o[c] != null ? o[c] : NaN); }); }); }
  return enrich({ cols, rows });
}
function parseRes(text) {
  const lines = text.split(/\r?\n/); let cols = null; const rows = [];
  let meta = ''; for (const ln of lines) { const s = ln.trim(); if (!s || s.startsWith('**') || /^SWRES/i.test(s)) continue; if (s[0] === '#') { meta += s.slice(1).trim() + ' '; continue; }
    if (/^COLUMNS\b/i.test(s)) { cols = s.split(/[\s,]+/).slice(1).map(x => x.toLowerCase()); continue; }
    const p = s.includes(',') ? s.split(',').map(x => x.trim()).filter((x, i, a) => x !== '' || i < a.length - 1) : s.split(/[\s;]+/); if (!cols && isNaN(+p[0])) { cols = p.map(x => x.toLowerCase().replace(/\(.*$/, '')); continue; }
    const v = p.map(Number); if (v.every(isFinite)) rows.push(v); }
  if (!rows.length) throw new Error(T('숫자 줄이 없습니다', 'no numeric rows'));
  cols = cols || ['node', ...rows[0].slice(1).map((_, i) => 'v' + (i + 1))];
  return { cols, rows, meta: meta.trim() };
}
ACT.fem_result = async () => { if (RES && STG) { resDlg(); return; } await pickResFolder(); };
async function pickResFolder() {
  const list = await pickFolder(); if (!list.length) return;
  try { if (!MESH.size) { const inp = pickInp(list); if (inp) { await readF(inp); importInp(inp.path, inp.text); } } await loadFolder(list, false); }
  catch (e) { tell(T('결과를 읽지 못했습니다: ', 'Cannot read results: ') + e.message); }
}
/* ───── 결과 단계 목록 (ANSYS Read Results 의 Load Step/Substep, CFX 시간 단계처럼) — 대표님 12/15 "다 불러와서 내가 선택, 기본은 마지막" ─────
   시리즈 = SWX-FE 결과 폴더(disp_/field_ 단계 T1·daNN) 또는 .frd 파일 하나(증분마다 한 단계). 기본 = 마지막 시리즈의 마지막 단계. */
let STG = null;
const tagKey = t => /^t(\d+)$/i.test(t) ? -1000 + +t.slice(1) : /^da(\d+(?:\.\d+)?)$/i.test(t) ? +t.slice(2) : 1e6;
const tagLab = t => /^t\d+$/i.test(t) ? T('첫 하중 ', 'first load ') + t : /^da/i.test(t) ? 'Δa ' + (+t.slice(2)) + ' mm' : t;
function stagesOf(list) {
  const out = [], swx = new Map();
  list.forEach(f => { const m = /^(disp|field)_(.+)\.csv$/i.exec(f.name); if (!m) return; const dir = f.path.slice(0, f.path.length - f.name.length) || './', k = dir + '|' + m[2]; let g = swx.get(k); if (!g) { g = { series: dir, tag: m[2], files: [] }; swx.set(k, g); } g.files.push(f); });
  [...swx.values()].sort((a, b) => a.series.localeCompare(b.series) || tagKey(a.tag) - tagKey(b.tag)).forEach(g => out.push({ kind: 'swx', series: 'SWX-FE · ' + g.series, tag: g.tag, label: tagLab(g.tag), files: g.files }));
  list.filter(f => /\.(frd|swres)$/i.test(f.name)).sort((a, b) => a.path.localeCompare(b.path)).forEach(f => out.push({ kind: /\.frd$/i.test(f.name) ? 'frd' : 'one', series: (/\.frd$/i.test(f.name) ? (/^In_the_browser/.test(f.path) ? T('브라우저 솔버 · ', 'Browser solver · ') : T('결과 파일 · ', 'Result file · ')) : '') + f.path, label: f.name, files: [f] }));
  return out;
}
async function loadFolder(list, quiet) {
  GROW = null; const gp = list.filter(f => /^(growth|pv)\.csv$/i.test(f.name)); for (const f of gp) await readF(f);
  let st = stagesOf(list);
  // .frd 는 증분마다 한 단계로 펼침
  const ex = []; for (const s of st) { if (s.kind !== 'frd') { ex.push(s); continue; } await readF(s.files[0]); const f0 = s.files[0], steps = (f0.steps = f0.steps || frdSteps(f0.text)); if (!steps.length) continue; const md = /^\s*100CL.*MODAL/m.test(f0.text), fq = /^\s*100CL.*FREQ /m.test(f0.text); if (md) s.modal = true;
    steps.forEach((p, i) => ex.push({ kind: 'frd', series: s.series, modal: md, label: md ? T('모드 ', 'mode ') + p.inc + ' · ' + (+p.time).toPrecision(5) + ' Hz' : fq ? (+p.time).toPrecision(5) + ' Hz' : T('증분 ', 'inc ') + p.inc + ' · t=' + (+p.time).toPrecision(4), files: s.files, at: i, n: steps.length })); }
  st = ex; if (!st.length && !gp.length) throw new Error(T('폴더에 결과(disp_·field_ csv, .frd, SWRES)가 없습니다', 'no results (disp_/field_ csv, .frd, SWRES) in folder'));
  if (gp.length) loadResults(gp.map(f => ({ name: f.name, text: f.text })), true);
  STG = { list: st, at: st.length && st[0].modal ? 0 : st.length - 1 };  if (st.length) await loadStage(STG.at, true);   // 모드는 1번부터, 나머지는 마지막 단계
  if (GROW && GROW.grow) draw();
  if (!CMDQ()) { if (st.length) resDlg(); else if (GROW) growDlg(); }   // 164번: 글 명령 중에는 결과 창을 띄우지 않음(post window 로 엶)
  tell(T(`결과 ${st.length}단계를 읽었습니다 — 지금 보는 것: ${st.length ? stLabel(st[STG.at]) : '그래프'} (결과 창에서 단계 고르기)`, `${st.length} result steps read — showing ${st.length ? stLabel(st[STG.at]) : 'charts'} (pick a step in the Results window)`));
}
const stLabel = s => s.series.replace(/\/$/, '') + ' — ' + s.label;
let PREVR = null;
const hasCol = (R, c) => (c === '|u|' ? R.cols.includes('ux') : R.cols.includes(c));
async function loadStage(i, quiet) {
  const s = STG && STG.list[i]; if (!s) return; STG.at = i; PREVR = RES ? { col: RES.col, lo: RES.lo, hi: RES.hi } : null; for (const f of s.files) await readF(f);
  if (s.kind === 'frd') { const f0 = s.files[0], R = (f0.steps = f0.steps || frdSteps(f0.text))[s.at]; if (!MESH.size) return tell(T('격자를 먼저 만들거나 .inp 를 여십시오', 'Generate a mesh or open the .inp first')); const keep = RES && hasCol(R, RES.col) ? RES.col : null; RES = { name: stLabel(s), cols: R.cols, rows: R.rows, col: keep || (R.cols.includes('mises') ? 'mises' : R.cols[R.cols.length - 1]) }; applyRes(); }
  else { const keep = RES && RES.col; loadResults(s.files.map(f => ({ name: f.name, text: f.text })), true); if (RES) { RES.name = stLabel(s); if (keep && hasCol(RES, keep)) { RES.col = keep; applyRes(); } } }
  if (RES && PREVR && RES.col === PREVR.col) { RES.lo = PREVR.lo; RES.hi = PREVR.hi; MESH.forEach(M => { M.gl = null; }); draw(); }
  // 균열 진전 표와 맞춤: Δa 단계면 그래프 표시 줄도 그 Δa 로
  if (s.kind === 'swx' && GROW && GROW.grow) { const g = GROW.grow, di = g.cols.indexOf('da'); const want = /^da/i.test(s.tag) ? +s.tag.slice(2) : 0; let b = 0; g.rows.forEach((r, k) => { if (Math.abs(r[di] - want) < Math.abs(g.rows[b][di] - want) || (Math.abs(r[di] - want) === Math.abs(g.rows[b][di] - want) && /^da/i.test(s.tag))) b = k; }); GROW.at = /^t/i.test(s.tag) ? 0 : b; redrawTree(); draw(); }
}
/* 결과 창 맨 위: 시리즈·단계 고르기 + 처음/이전/다음/마지막 + 다른 폴더 */
function stgHtml() {
  if (!STG || !STG.list.length) return `<p class="nt"><button type="button" data-st="folder">${T('결과 폴더 고르기…', 'Pick results folder…')}</button></p>`;
  const groups = []; STG.list.forEach((s, i) => { let g = groups[groups.length - 1]; if (!g || g.name !== s.series) { g = { name: s.series, items: [] }; groups.push(g); } g.items.push([i, s.label]); });
  const opt = groups.map(g => `<optgroup label="${esc(g.name)}">${g.items.map(([i, l]) => `<option value="${i}"${i === STG.at ? ' selected' : ''}>${esc(l)}${i === STG.list.length - 1 ? T(' (마지막)', ' (last)') : ''}</option>`).join('')}</optgroup>`).join('');
  const b = (k, t, e) => `<button type="button" data-st="${k}" title="${e}">${t}</button>`;
  return `<label>${T('결과 단계 ', 'Result step ')}<select data-k="stg" style="max-width:260px">${opt}</select></label><p class="nt" style="margin:4px 0">${b('first', '|◀', T('처음', 'First'))} ${b('prev', '◀', T('이전', 'Previous'))} ${b('next', '▶', T('다음', 'Next'))} ${b('last', '▶|', T('마지막', 'Last'))} ${STG.at + 1}/${STG.list.length} ${b('folder', T('다른 폴더…', 'Other folder…'), T('결과 폴더 다시 고르기', 'Pick another results folder'))}${GROW ? ' ' + b('graph', T('그래프', 'Graph'), 'P–vLL · CTOA · J') : ''}</p>`;
}
async function goStage(i, cs) {
  if (cs && RES && hasCol(RES, cs.value) && cs.value !== RES.col) { RES.col = cs.value; RES.lo = RES.hi = null; }
  i = Math.max(0, Math.min(STG.list.length - 1, i)); await loadStage(i); resDlg(); if ($id('femwin-graph')) growDlg();
}
function stgWire(box) {
  const cs = box.querySelector('[data-k=col]'); if (cs) cs.onchange = () => { if (!RES) return; RES.col = cs.value; RES.lo = RES.hi = null; applyRes(); resDlg(); };
  const go = async i => { if (!STG) return; await goStage(i, cs); };
  const sel = box.querySelector('[data-k=stg]'); if (sel) sel.onchange = () => go(+sel.value);
  box.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { const k = b.dataset.st; if (k === 'folder') { pickResFolder(); return; } if (k === 'graph') { growDlg(); return; } if (k === 'auto' || k === 'p95') { if (!RES) return; if (k === 'auto') { RES.lo = RES.hi = null; } else { const v = []; MESH.forEach(M => { if (M.res) for (const x of M.res) if (isFinite(x)) v.push(x); }); v.sort((a, c) => a - c); RES.lo = null; RES.hi = v.length ? +v[Math.floor(v.length * 0.95)].toPrecision(4) : null; } MESH.forEach(M => { M.gl = null; }); draw(); redrawTree(); resDlg(); return; } if (!STG) return; go(k === 'first' ? 0 : k === 'last' ? STG.list.length - 1 : STG.at + (k === 'next' ? 1 : -1)); });
}
function applyRes() {
  if (!RES) return; const o2 = ORD2(), ci = RES.cols.indexOf(RES.col), ui = ['ux', 'uy', 'uz'].map(k => RES.cols.indexOf(k));
  const mag = RES.col === '|u|' || RES.col === 'umag'; let mn = 1e300, mx = -1e300, off = 0; const byN = new Map(); RES.rows.forEach(r => byN.set(r[0], r));
  const IM = MESH.get(IKEY); if (IM) { const nn = IM.nodes.length / 3, v = new Float32Array(nn).fill(NaN); for (let i = 0; i < nn; i++) { const r = byN.get(IM.ids[i]); if (!r) continue; const x = mag ? Math.hypot(...ui.map(k => (k >= 0 ? r[k] : 0))) : r[ci]; v[i] = x; if (isFinite(x)) { mn = Math.min(mn, x); mx = Math.max(mx, x); } } IM.res = v; IM.gl = null;
    IM.du = null; if (ui[0] >= 0 || ui[1] >= 0) { const du = new Float32Array(nn * 3); let um = 0; for (let i = 0; i < nn; i++) { const r = byN.get(IM.ids[i]); if (!r) continue; for (let k = 0; k < 3; k++) { const x = ui[k] >= 0 ? r[ui[k]] : 0; du[i * 3 + k] = isFinite(x) ? x : 0; } um = Math.max(um, Math.hypot(du[i * 3], du[i * 3 + 1], du[i * 3 + 2])); } IM.du = du; IM.umax = um; } }
  if (!IM) MODEL.parts.filter(p => MESH.has(p.comp)).forEach(p => { const M = MESH.get(p.comp), nn = M.nodes.length / 3, cnt = (o2 ? M.nodes2.length : M.nodes.length) / 3, v = new Float32Array(nn).fill(NaN);
    for (let i = 0; i < nn; i++) { const r = byN.get(off + i + 1); if (!r) continue; const x = mag ? Math.hypot(...ui.map(k => (k >= 0 ? r[k] : 0))) : r[ci]; v[i] = x; if (isFinite(x)) { mn = Math.min(mn, x); mx = Math.max(mx, x); } }
    M.du = null; if (ui[0] >= 0 || ui[1] >= 0) { const du = new Float32Array(nn * 3); let um = 0; for (let i = 0; i < nn; i++) { const r = byN.get(off + i + 1); if (!r) continue; for (let k = 0; k < 3; k++) { const x = ui[k] >= 0 ? r[ui[k]] : 0; du[i * 3 + k] = isFinite(x) ? x : 0; } um = Math.max(um, Math.hypot(du[i * 3], du[i * 3 + 1], du[i * 3 + 2])); } M.du = du; M.umax = um; }
    M.res = v; M.gl = null; off += cnt; });
  RES.min = mn; RES.max = mx; if (SHOW === 1 && !RES.shown) SHOW = 3; RES.shown = true; markBars(); redrawTree(); draw();
}
/* 떠 있는 창 (결과·그래프) — 대표님 12/15: 바꾸면 바로 반영, 아래는 [닫기] 하나, 닫기 전까지 항상 위, 두 창 함께 */
function fwin(key, title, html) {
  let d = $id('femwin-' + key), first = !d;
  if (first) { d = document.createElement('div'); d.id = 'femwin-' + key; d.className = 'femwin';
    d.innerHTML = '<div class="dt"><span></span><button aria-label="close" style="margin-left:auto">×</button></div><div class="femdlg"></div><div class="fembtn"><button data-a="close"></button></div>';
    document.body.append(d); const close = () => d.remove(); d.querySelector('.dt button').onclick = close; d.querySelector('[data-a=close]').onclick = close;
    const t = d.querySelector('.dt'); let o = null; t.onpointerdown = e => { if (e.target.tagName === 'BUTTON') return; t.setPointerCapture(e.pointerId); const r = d.getBoundingClientRect(); o = [e.clientX - r.left, e.clientY - r.top]; };
    t.onpointermove = e => { if (!o) return; d.style.left = Math.max(-d.offsetWidth + 60, Math.min(innerWidth - 60, e.clientX - o[0])) + 'px'; d.style.top = Math.max(0, Math.min(innerHeight - 30, e.clientY - o[1])) + 'px'; }; t.onpointerup = () => { o = null; };
    const n = document.querySelectorAll('.femwin').length - 1, v = $id('view'), rt = $id('rtb'); const r = v ? v.getBoundingClientRect() : { top: 60, right: innerWidth }; const x0 = rt && rt.getBoundingClientRect().width ? rt.getBoundingClientRect().left : r.right;
    d.style.left = Math.max(8, x0 - 420 - 12 - n * 430) + 'px'; d.style.top = Math.max(8, r.top + 8) + 'px'; }
  d.querySelector('.dt span').textContent = title; d.querySelector('[data-a=close]').textContent = T('닫기', 'Close');
  const b = d.querySelector('.femdlg'); b.innerHTML = html; return b;
}
function resDlg() {
  if (!RES) { const w = $id('femwin-res'); if (w) w.remove(); return; } const opts = [...RES.cols.filter(c => c !== 'node'), ...(RES.cols.includes('ux') ? ['|u|'] : [])];
  const IM = MESH.get(IKEY) || {};
  const box = fwin('res', T('해석 결과 — ', 'Results — ') + RES.name, stgHtml() + playHtml() + `<label>${T('색으로 볼 값 ', 'Value ')}<select data-k="col">${opts.map(c => `<option value="${esc(c)}"${c === RES.col ? ' selected' : ''}>${esc(colName(c))}</option>`).join('')}</select></label><p class="nt">${T('범위', 'Range')} ${f3(RES.min)} ~ ${f3(RES.max)} · ${T('레인보우(파랑→빨강)', 'rainbow (blue→red)')}</p><label>${T('색 범위 최소 ', 'Colour min ')}<input data-k="lo" type="number" step="any" value="${RES.lo != null ? RES.lo : ''}" placeholder="${T('자동', 'auto')}" style="width:80px"> ${T('최대 ', 'max ')}<input data-k="hi" type="number" step="any" value="${RES.hi != null ? RES.hi : ''}" placeholder="${T('자동', 'auto')}" style="width:80px"></label><p class="nt" style="margin:2px 0"><button type="button" data-st="auto">${T('자동 (전체)', 'Auto (full)')}</button> <button type="button" data-st="p95" title="${T('값이 큰 쪽 5 % 를 빨강으로 묶어 나머지 차이를 잘 보이게', 'clip the top 5 % to red so the rest shows')}">${T('위 5 % 묶기', 'Clip top 5 %')}</button> <small>${T('빈칸 = 자동, 넘는 값은 빨강·파랑으로', 'blank = auto, values beyond are clamped')}</small></p>${IM.du ? `<label>${T('변형 모양 배율 ×', 'Deformed shape ×')}<input data-k="def" type="number" min="0" step="1" value="${DEF}" style="width:70px"> <small>${T('0 = 원래 모양, 최대 변위', '0 = undeformed, max |u|')} ${f3(IM.umax || 0)} mm</small></label>` : ''}<label><input type="checkbox" data-k="off"> ${T('결과 색 끄기', 'Turn off result colours')}</label>`);
  stgWire(box); playWire(box);
  const num = k => { const e = box.querySelector(`[data-k=${k}]`); if (!e) return null; const v = e.value.trim(); return v === '' || !isFinite(+v) ? null : +v; };
  const regl = () => { MESH.forEach(M => { M.gl = null; }); draw(); redrawTree(); };
  ['lo', 'hi'].forEach(k => { const e = box.querySelector(`[data-k=${k}]`); e.onchange = () => { RES.lo = num('lo'); RES.hi = num('hi'); regl(); }; });
  const de = box.querySelector('[data-k=def]'); if (de) de.onchange = () => { DEF = Math.max(0, +de.value || 0); regl(); };
  box.querySelector('[data-k=off]').onchange = () => { RES = null; MESH.forEach(M => { M.res = null; M.gl = null; }); markBars(); redrawTree(); draw(); resDlg(); };
}

/* ───── SWX-FE(자체 포트란 swx_fe2d) 결과 열기 — 대표님 12/15 "CAD 프로그램에서 열 수 있는지" ─────
   한 번에 여러 파일을 골라도 됨(같은 단계의 field_daNN.csv + disp_daNN.csv 등).
   - disp_*.csv  : node,x,y,ux,uy        (node = 입력 파일 순서 번호 → 읽은 .inp 의 절점에 맞춤, x·y 로 확인)
   - field_*.csv : elem,xc,yc,eqp,sxx,syy,szz,sxy,seq  (요소 값 → 둘러싼 요소 평균으로 절점 값)
   - growth.csv  : 균열 진전 표(Δa·tip_x·CTOA·J) → 그래프 창 + 3D 에 균열 끝 표시
   - pv.csv      : 하중–변위 표 → 그래프 창
   - .frd·SWRES  : 예전대로 */
let DEF = 0, GROW = null;
/* ───── 결과 재생(애니메이션)·영상 저장·VTU 내보내기 — 대표님 12/16 "애니메이션으로, 플레이 기능", "단면 같은 건 여기서 만들지 말고 결과 파일로 별도 프로그램에서" (124번 기획서)
   재생: 변형 = 변형 배율 0 → 최대 → 0 왕복(배율 0 이면 모델 크기의 5 % 로 자동), 단계 = 결과 단계를 차례로. 속도·반복. 영상 = 한 바퀴를 .webm 으로.
   VTU = ParaView·Rust/파이썬 스크립트로 단면·그래프 등 자세한 리뷰 */
let PLAY = null;
const playHtml = () => `<div class=row style="flex-wrap:wrap;gap:4px"><b>${T('재생', 'Play')}</b> <select data-k=pm><option value=def${!PLAY || PLAY.mode === 'def' ? ' selected' : ''}>${T('변형', 'Deform')}</option><option value=stg${PLAY && PLAY.mode === 'stg' ? ' selected' : ''}${STG && STG.list.length > 1 ? '' : ' disabled'}>${T('단계', 'Steps')}</option></select>
  <button data-k=play>${PLAY ? T('■ 멈춤', '■ Stop') : T('▶ 재생', '▶ Play')}</button> <select data-k=ps>${[0.5, 1, 2, 4].map(v => `<option value=${v}${(PLAY ? PLAY.speed : 1) === v ? ' selected' : ''}>×${v}</option>`).join('')}</select>
  <label><input type=checkbox data-k=loop${!PLAY || PLAY.loop ? ' checked' : ''}> ${T('반복', 'Loop')}</label> <button data-k=rec>${T('영상 저장', 'Save video')}</button><select data-k=vf><option value=mp4>MP4</option><option value=gif>GIF</option></select> <button data-k=vtu>${T('VTU 내보내기', 'Export VTU')}</button></div>
  <p class=nt>${T('단면·그래프 등 자세한 리뷰는 .vtu 를 ParaView(무료)·스크립트로 여십시오', 'For sections and plots, open the .vtu in ParaView (free) or a script')}</p>`;
function playWire(box) {
  const g = k => box.querySelector(`[data-k=${k}]`);
  g('play').onclick = () => (PLAY ? playStop() : playStart({ mode: g('pm').value, speed: +g('ps').value, loop: g('loop').checked }));
  g('ps').onchange = () => { if (PLAY) PLAY.speed = +g('ps').value; }; g('loop').onchange = () => { if (PLAY) PLAY.loop = g('loop').checked; };
  g('rec').onclick = () => recVideo({ mode: g('pm').value, speed: +g('ps').value, format: g('vf').value });
  g('vtu').onclick = () => exportVtu();
}
function autoDef() {   // 최대 변위가 모델 크기의 5 % 로 보이는 배율
  let um = 0, lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300];
  MESH.forEach(M => { if (M.umax) um = Math.max(um, M.umax); const N = M.nodes; for (let i = 0; i < N.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], N[i + k]); hi[k] = Math.max(hi[k], N[i + k]); } });
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); return um > 0 && isFinite(size) ? +(0.05 * size / um).toPrecision(2) : 1;
}
function playStart(o) {
  playStop(true); if (!RES) return tell(T('결과가 없습니다', 'No results'));
  if (o.mode === 'stg' && !(STG && STG.list.length > 1)) o.mode = 'def';
  if (o.mode === 'def' && ![...MESH.values()].some(M => M.du)) return tell(T('변위(ux·uy) 가 없는 결과라 변형 재생을 못 합니다', 'No displacement in this result'));
  PLAY = { ...o, def0: DEF, amp: DEF > 0 ? DEF : autoDef(), t0: performance.now(), last: 0, busy: false, cycles: 0 };
  const P = PLAY, period = 2000, stepMs = 800;
  const frame = async now => {
    if (PLAY !== P) return; if (!RES) return playStop(); P.raf = requestAnimationFrame(frame);
    if (now - P.last < 50 || P.busy) return; P.last = now; const el = (now - P.t0) * P.speed;
    if (P.mode === 'def') { const c = Math.floor(el / period); if (c > P.cycles) { P.cycles = c; if (!P.loop) return playStop(); if (P.onCycle) P.onCycle(c); }
      DEF = P.amp * (0.5 - 0.5 * Math.cos(2 * Math.PI * (el % period) / period)); MESH.forEach(M => { M.gl = null; }); draw(); }
    else { const n = STG.list.length, k = Math.floor(el / stepMs); if (k >= n * (P.cycles + 1)) { P.cycles++; if (!P.loop) return playStop(); if (P.onCycle) P.onCycle(P.cycles); }
      const at = k % n; if (at !== STG.at) { P.busy = true; try { await loadStage(at, true); } finally { P.busy = false; } } }
  };
  P.raf = requestAnimationFrame(frame); const b = document.querySelector('#femwin-res [data-k=play]'); if (b) b.textContent = T('■ 멈춤', '■ Stop');
  tell(T(`재생: ${o.mode === 'def' ? '변형 (배율 ' + P.amp + ')' : '단계 ' + STG.list.length + '개'} · ×${o.speed}`, `Playing: ${o.mode === 'def' ? 'deform (×' + P.amp + ')' : STG.list.length + ' steps'} · ×${o.speed}`));
}
function playStop(quiet) {
  const P = PLAY; if (!P) return; PLAY = null; cancelAnimationFrame(P.raf);
  if (P.mode === 'def') { DEF = P.def0; MESH.forEach(M => { M.gl = null; }); draw(); }
  const b = document.querySelector('#femwin-res [data-k=play]'); if (b) b.textContent = T('▶ 재생', '▶ Play');
  if (P.done) P.done();
}
/* 영상 저장: 한 바퀴(변형 왕복 또는 모든 단계)를 3D 결과 화면 그대로 .webm 으로 */
/* 영상 저장(MP4 기본·GIF): 공용 SWVideo(ext/common/swvideo.js) 로 프레임마다 그려 묶는다(실시간 녹화 아님).
   o = { mode:'def'|'stg', format:'mp4'|'gif', fps, cycles, view: 저장한 시점 이름 또는 {t,yaw,pitch,dist,fov}, zoom, w }
   시점: 지금 3D 시점 그대로가 기본. view 를 주면 영상에만 그 시점을 씀(화면은 그대로) — 반복 해석마다 같은 시점으로 뽑기 */
let CAMO = null; const VKEY = 'swcad.fem.views';
const viewsAll = () => { try { return JSON.parse(localStorage.getItem(VKEY) || '{}'); } catch (e) { return {}; } };
function viewSave(name) { if (!ECAM) throw new Error(T('3D 시점을 아직 못 받았습니다', 'No 3D camera yet')); const v = viewsAll(); v[name || 'v1'] = { t: [...ECAM.t], yaw: ECAM.yaw, pitch: ECAM.pitch, dist: ECAM.dist, fov: ECAM.fov }; localStorage.setItem(VKEY, JSON.stringify(v)); return name || 'v1'; }
function viewGet(v) {
  if (!v) return null; if (typeof v === 'object') return v; const all = viewsAll(); if (all[v]) return all[v];
  if (!ECAM) return null; const D = { iso: [-Math.PI * 0.75, 0.6155], front: [-Math.PI / 2, 0], back: [Math.PI / 2, 0], right: [0, 0], left: [Math.PI, 0], top: [-Math.PI / 2, Math.PI / 2 - 1e-3], bottom: [-Math.PI / 2, -Math.PI / 2 + 1e-3] }[String(v).toLowerCase()];
  if (!D) throw new Error(T('시점 이름을 모릅니다: ', 'Unknown view: ') + v + ' (' + Object.keys(all).concat(['iso', 'front', 'top', '…']).join(', ') + ')');
  return { ...ECAM, t: [...ECAM.t], yaw: D[0], pitch: D[1] };
}
async function recVideo(o = {}) {
  if (!RES) return tell(T('결과가 없습니다', 'No results')); if (!window.SWVideo) return tell(T('영상 모듈(swvideo.js)이 없습니다', 'Video module missing'));
  if (!FEM_ON || !gl || !cv) return tell(T('FEM 화면이 꺼져 있습니다', 'FEM view is off'));
  playStop(true); const fmt = (o.format || 'mp4').toLowerCase(), fps = o.fps || 20, mode = o.mode === 'stg' && STG && STG.list.length > 1 ? 'stg' : 'def';
  if (mode === 'def' && ![...MESH.values()].some(M => M.du)) return tell(T('변위가 없는 결과라 변형 영상을 못 만듭니다', 'No displacement in this result'));
  let cam = null; try { cam = viewGet(o.view); } catch (e) { return tell(e.message); } if (o.zoom && (cam || ECAM)) { cam = { ...(cam || ECAM) }; cam.dist /= +o.zoom || 1; }
  const def0 = DEF, at0 = STG ? STG.at : 0, amp = DEF > 0 ? DEF : autoDef(), cyc = Math.max(1, o.cycles || 1);
  const n = mode === 'def' ? Math.round(fps * 2 / (o.speed || 1)) * cyc : STG.list.length * cyc;
  const d = Math.min(devicePixelRatio || 1, 2), W = o.w || Math.round(cv.clientWidth * d), H = Math.round(W * (cv.clientHeight / Math.max(1, cv.clientWidth)));
  const title = () => `${RES.name || ''}${STG && STG.list.length > 1 ? '  ·  ' + (STG.list[STG.at] && STG.list[STG.at].label || ('#' + (STG.at + 1))) : ''}`;
  busy(true, T('영상 만드는 중…', 'Making video…')); CAMO = cam;
  try {
    const r = await SWVideo.record({ format: fmt, fps, count: n, w: W, h: H, name: String(RES.name || 'result').split(/[\/]/).pop().replace(/\.frd.*$/i, '').trim() + (mode === 'stg' ? '_steps' : '_deform') + (o.view && typeof o.view === 'string' ? '_' + o.view : ''), tell,
      progress: (i, N) => { const b = $id('fembusy'); if (b) b.textContent = T('영상 ', 'Video ') + i + '/' + N; },
      frame: async (i, ctx, w, h) => {
        let sec;
        if (mode === 'def') { const k = Math.round(fps * 2 / (o.speed || 1)); DEF = amp * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i % k) / k)); MESH.forEach(M => { M.gl = null; }); }
        else { const k = i % STG.list.length; if (k !== STG.at) await loadStage(k, true); sec = 0.8 / (o.speed || 1); }
        drawNow(); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(cv, 0, 0, w, h);
        ctx.fillStyle = '#111'; ctx.font = '15px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(title(), 14, 24);
        ctx.font = '12px sans-serif'; ctx.fillStyle = '#555'; ctx.fillText((mode === 'def' ? T('변형 배율 ×', 'Deform ×') + amp + '  ' : '') + 'Star CAD Craft', 14, h - 12);
        SWVideo.legend(ctx, w, h, { color: rainbow, title: colName(RES.col), hi: f3(rHi()), lo: f3(rLo()) });
        return sec;
      } });
    tell(T('영상 저장: ', 'Video saved: ') + r.name + ` (${r.w}×${r.h}, ${r.frames} ${T('장', 'frames')}, ${(r.bytes.length / 1024).toFixed(0)} KB)`); return r;
  } catch (e) { tell(T('영상 실패: ', 'Video failed: ') + (e.message || e)); }
  finally { CAMO = null; DEF = def0; MESH.forEach(M => { M.gl = null; }); if (mode === 'stg' && STG && STG.at !== at0) await loadStage(at0, true); busy(false); draw(); }
}
/* VTU(VTK XML 비구조 격자, ASCII): 절점 = 해석 입력 *NODE, 요소 = *ELEMENT(2차 요소 그대로), 절점 값 = 지금 보는 결과 단계의 모든 열 + 변위 벡터 U */
const VTKT = { CPS3: 5, CPE3: 5, S3: 5, S3R: 5, M3D3: 5, CPS6: 22, CPE6: 22, S6: 22, M3D6: 22, CPS4: 9, CPS4R: 9, CPE4: 9, CPE4R: 9, S4: 9, S4R: 9, M3D4: 9, CPS8: 23, CPS8R: 23, CPE8: 23, CPE8R: 23, S8: 23, S8R: 23, C3D4: 10, C3D10: 24, C3D8: 12, C3D8R: 12, C3D8I: 12, C3D20: 25, C3D20R: 25, C3D6: 13, C3D15: 26 };
const VTKN = { 5: 3, 22: 6, 9: 4, 23: 8, 10: 4, 24: 10, 12: 8, 25: 20, 13: 6, 26: 15 };
function vtuText(inpText, R) {
  const L = inpText.split(/\r?\n/), ids = [], xyz = [], idx = new Map(), cells = [], types = []; let mode = null, ty = 0, acc = [];
  for (const raw of L) { const l = raw.trim(); if (!l || l.startsWith('**')) continue;
    if (l[0] === '*') { const k = l.slice(1).split(',')[0].trim().toUpperCase(); mode = k === 'NODE' ? 'n' : k === 'ELEMENT' ? 'e' : null; if (mode === 'e') { const m = /TYPE\s*=\s*([\w]+)/i.exec(l); ty = m ? VTKT[m[1].toUpperCase()] || 0 : 0; acc = []; } continue; }
    const f = l.split(',').map(x => x.trim()).filter(x => x !== '');
    if (mode === 'n' && f.length >= 3) { const id = +f[0]; if (!idx.has(id)) { idx.set(id, ids.length); ids.push(id); xyz.push(+f[1] || 0, +f[2] || 0, +(f[3] || 0)); } }
    else if (mode === 'e' && ty) { acc.push(...f.map(Number)); const nn = VTKN[ty]; if (acc.length >= nn + 1) { const c = acc.slice(1, nn + 1).map(n => idx.get(n)); if (c.every(x => x != null)) { cells.push(c); types.push(ty); } acc = []; } } }
  if (!cells.length) throw new Error(T('요소가 없습니다', 'no elements'));
  const byN = new Map(); R.rows.forEach(r => byN.set(r[0], r)); const cols = R.cols.filter(c => c !== 'node');
  const arr = (name, nc, f) => { const o = []; for (let i = 0; i < ids.length; i++) { const r = byN.get(ids[i]); for (let k = 0; k < nc; k++) { const v = r ? f(r, k) : 0; o.push(isFinite(v) ? +(+v).toPrecision(7) : 0); } } return `<DataArray type="Float32" Name="${name}" NumberOfComponents="${nc}" format="ascii">${o.join(' ')}</DataArray>`; };
  const ui = ['ux', 'uy', 'uz'].map(c => R.cols.indexOf(c));
  const pd = [ui.some(i => i >= 0) ? arr('U', 3, (r, k) => (ui[k] >= 0 ? r[ui[k]] : 0)) : '', ...cols.map(c => { const i = R.cols.indexOf(c); return arr(c, 1, r => r[i]); })].join('\n');
  let off = 0; const offs = cells.map(c => (off += c.length));
  return `<?xml version="1.0"?>\n<!-- Starworks Star CAD Craft FEM result: ${R.name || ''} -->\n<VTKFile type="UnstructuredGrid" version="0.1" byte_order="LittleEndian">\n<UnstructuredGrid><Piece NumberOfPoints="${ids.length}" NumberOfCells="${cells.length}">\n<PointData Vectors="U">\n${pd}\n<DataArray type="Int32" Name="node_id" format="ascii">${ids.join(' ')}</DataArray>\n</PointData>\n<Points><DataArray type="Float64" NumberOfComponents="3" format="ascii">${xyz.join(' ')}</DataArray></Points>\n<Cells><DataArray type="Int32" Name="connectivity" format="ascii">${cells.map(c => c.join(' ')).join(' ')}</DataArray>\n<DataArray type="Int32" Name="offsets" format="ascii">${offs.join(' ')}</DataArray>\n<DataArray type="UInt8" Name="types" format="ascii">${types.join(' ')}</DataArray></Cells>\n</Piece></UnstructuredGrid></VTKFile>\n`;
}
async function exportVtu() {
  if (!RES) return tell(T('결과가 없습니다', 'No results')); let inp; try { inp = solveInput(); } catch (e) { return tell(T('격자 정보를 못 만들었습니다: ', 'No mesh: ') + e.message); }
  let txt; try { txt = vtuText(inp.text, RES); } catch (e) { return tell(T('VTU 실패: ', 'VTU failed: ') + e.message); }
  const name = inp.name.replace(/\.inp$/i, '') + (STG && STG.list.length > 1 ? '_s' + (STG.at + 1) : '') + '.vtu'; await dl(name, txt);
  tell(T(`VTU 저장: ${name} — ParaView(무료)에서 열면 단면(Slice)·선 그래프(Plot Over Line)·변형(Warp By Vector U) 등을 볼 수 있습니다`, `VTU saved: ${name} — open in ParaView for Slice, Plot Over Line, Warp By Vector (U)`));
}
function fitImp() {
  const M = MESH.get(IKEY); if (!M) return; try { SW.send({ t: 'robot', op: 'camfit', lo: M.lo, hi: M.hi, top: Math.abs(M.hi[2] - M.lo[2]) < 1e-9 * Math.max(1, M.hi[0] - M.lo[0]) }); SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
}
function resKind(name, R) {
  const c = R.cols || []; if (c.includes('tip_x') && c.includes('da')) return 'grow'; if (c[0] === 'step' && c.includes('u_pilot')) return 'pv';
  if (c[0] === 'elem') return 'elem'; return 'node';
}
/* 노드 값 표(Map id → {열: 값})로 모음 */
function nodeTable(R, name) {
  const M = MESH.get(IKEY), out = new Map(), c = R.cols, put = (id, k, v) => { let o = out.get(id); if (!o) { o = {}; out.set(id, o); } o[k] = v; };
  const kind = resKind(name, R);
  if (kind === 'elem') {
    if (!IMP || !IMP.el) throw new Error(T('요소 값(field_*.csv)은 먼저 그 .inp 를 열어야 절점에 맞출 수 있습니다', 'open the .inp first to map element values'));
    const keys = c.filter(k => !['elem', 'xc', 'yc', 'zc'].includes(k)), sum = new Map();
    R.rows.forEach(r => { const en = IMP.el[r[0] - 1]; if (!en) return; en.forEach(n => { let a = sum.get(n); if (!a) { a = new Float64Array(keys.length + 1); sum.set(n, a); } keys.forEach((k, i) => { a[i] += r[c.indexOf(k)]; }); a[keys.length]++; }); });
    sum.forEach((a, n) => keys.forEach((k, i) => put(n, k, a[i] / a[keys.length])));
    return { out, keys };
  }
  // 절점 번호: x·y 열이 있으면 "입력 순서 번호"인지 확인 (SWX-FE 는 순서 번호로 씀)
  const ix = c.indexOf('x'), iy = c.indexOf('y'); let byOrder = false;
  if (M && IMP && IMP.order && ix > 0 && iy > 0) { let ok = 0, n = 0; for (let q = 0; q < R.rows.length && n < 50; q += Math.max(1, Math.floor(R.rows.length / 50))) { const r = R.rows[q], id = IMP.order[r[0] - 1], j = id == null ? null : M.idx.get(id); n++; if (j != null && Math.abs(M.nodes[j * 3] - r[ix]) + Math.abs(M.nodes[j * 3 + 1] - r[iy]) < 1e-5 * (1 + Math.abs(r[ix]) + Math.abs(r[iy]))) ok++; } byOrder = n > 0 && ok >= n * 0.9; }
  const keys = c.filter((k, i) => i > 0 && !['x', 'y', 'z'].includes(k));
  R.rows.forEach(r => { const id = byOrder ? IMP.order[r[0] - 1] : r[0]; if (id == null) return; keys.forEach(k => put(id, k, r[c.indexOf(k)])); });
  return { out, keys };
}
/* 2D 요소(사각형·삼각형) 가운데의 변형률 = 변위 미분 (작은 변형률, exy = 텐서 성분 γ/2) → 둘러싼 요소 평균으로 절점 값 */
function strainFromDisp(all) {
  const M = MESH.get(IKEY); if (!IMP || !IMP.el || !M || !/^C(PS|PE|AX)/.test(IMP.ty || '')) return 0; const sum = new Map(); let ne = 0;
  const P = id => { const j = M.idx.get(id); return j == null ? null : [M.nodes[j * 3], M.nodes[j * 3 + 1]]; };
  IMP.el.forEach(en => { const n = en.length; if (n !== 3 && n !== 4) return; const xy = en.map(P), u = en.map(id => all.get(id)); if (xy.some(v => !v) || u.some(o => !o || o.ux == null || o.uy == null)) return;
    const dx = n === 4 ? [-0.25, 0.25, 0.25, -0.25] : [-1, 1, 0], dy = n === 4 ? [-0.25, -0.25, 0.25, 0.25] : [-1, 0, 1];
    let j11 = 0, j12 = 0, j21 = 0, j22 = 0; for (let k = 0; k < n; k++) { j11 += dx[k] * xy[k][0]; j12 += dx[k] * xy[k][1]; j21 += dy[k] * xy[k][0]; j22 += dy[k] * xy[k][1]; }
    const det = j11 * j22 - j12 * j21; if (!det) return; let exx = 0, eyy = 0, g = 0;
    for (let k = 0; k < n; k++) { const nx = (j22 * dx[k] - j12 * dy[k]) / det, ny = (-j21 * dx[k] + j11 * dy[k]) / det; exx += nx * u[k].ux; eyy += ny * u[k].uy; g += ny * u[k].ux + nx * u[k].uy; }
    ne++; en.forEach(id => { let a = sum.get(id); if (!a) { a = [0, 0, 0, 0]; sum.set(id, a); } a[0] += exx; a[1] += eyy; a[2] += g / 2; a[3]++; }); });
  sum.forEach((a, id) => { const o = all.get(id); if (o) { o.exx = a[0] / a[3]; o.eyy = a[1] / a[3]; o.exy = a[2] / a[3]; } });
  return ne;
}
const CMDQ = () => !!(window.SWOut && SWOut.depth && SWOut.depth() > 0);   // 글 명령(SW.run) 실행 중
function loadResults(files, quiet) {
  const frd = files.filter(f => /\.frd$/i.test(f.name) || /^\s*1C/m.test(f.text.slice(0, 2000)));
  if (frd.length) { if (!MESH.size) return tell(T('격자를 먼저 만들거나 .inp 를 여십시오', 'Generate a mesh or open the .inp first')); const R = parseFrd(frd[0].text); RES = { name: frd[0].name, cols: R.cols, rows: R.rows, col: R.cols.includes('mises') ? 'mises' : R.cols[R.cols.length - 1] }; applyRes(); if (!quiet) resDlg(); return; }
  const node = [], names = [], metas = [];
  files.forEach(f => { const R = parseRes(f.text), k = resKind(f.name, R);
    if (k === 'grow' || k === 'pv') { GROW = GROW || {}; GROW[k] = { name: f.name, cols: R.cols, rows: R.rows }; if (k === 'grow') GROW.at = R.rows.length - 1; return; }
    node.push([f, R]); });
  if (node.length) {
    if (!MESH.size) return tell(T('결과를 놓을 격자가 없습니다 — 먼저 해석 입력(.inp)을 열거나 격자를 만드십시오', 'No mesh — open the solver input (.inp) or generate a mesh first'));
    const all = new Map(), cols = [];
    node.forEach(([f, R]) => { const { out, keys } = nodeTable(R, f.name); keys.forEach(k => { if (!cols.includes(k)) cols.push(k); }); out.forEach((o, id) => { all.set(id, Object.assign(all.get(id) || {}, o)); }); names.push(f.name); if (R.meta) metas.push(R.meta); });
    if (cols.includes('ux') && cols.includes('uy') && !cols.includes('exx')) { const n = strainFromDisp(all); if (n) ['exx', 'eyy', 'exy'].forEach(k => cols.push(k)); }
    const rows = [...all.entries()].map(([id, o]) => [id, ...cols.map(k => (o[k] == null ? NaN : o[k]))]);
    const pref = ['temp', 'seq', 'mises', 'eqp', 'syy'].find(k => cols.includes(k)) || cols[cols.length - 1];
    RES = enrich({ name: names.join(' + ') + (metas.length ? ' (' + metas[0] + ')' : ''), cols: ['node', ...cols], rows, col: pref });
    applyRes(); if (!quiet && !CMDQ()) resDlg();
  }
  if (GROW) redrawTree();
  if (quiet) return;
  if (GROW && GROW.grow) { draw(); growDlg(); } else if (GROW && GROW.pv && !node.length) growDlg();
}
/* 균열 진전 그래프 창 (SVG) — 진전 표를 단계별로 넘기며 3D 에 균열 끝 표시 */
function chartSVG(xs, ys, xl, yl, mark, col) {
  const W = 330, H = 170, L = 46, B = 26, ok = xs.map((x, i) => isFinite(x) && isFinite(ys[i])); const fx = xs.filter((_, i) => ok[i]), fy = ys.filter((_, i) => ok[i]); if (!fx.length) return '';
  const x0 = Math.min(...fx), x1 = Math.max(...fx) || 1, y0 = Math.min(0, ...fy), y1 = Math.max(...fy) || 1, X = x => L + (x - x0) / ((x1 - x0) || 1) * (W - L - 8), Y = y => H - B - (y - y0) / ((y1 - y0) || 1) * (H - B - 8);
  const pts = xs.map((x, i) => ok[i] ? X(x).toFixed(1) + ',' + Y(ys[i]).toFixed(1) : null).filter(Boolean).join(' ');
  const m = mark != null && ok[mark] ? `<circle cx="${X(xs[mark]).toFixed(1)}" cy="${Y(ys[mark]).toFixed(1)}" r="4" fill="#e8402a"/>` : '';
  return `<svg width="${W}" height="${H}" style="background:#fff;border:1px solid #ccd;display:block;margin:4px 0"><polyline fill="none" stroke="${col}" stroke-width="1.6" points="${pts}"/>${m}<line x1="${L}" y1="${H - B}" x2="${W - 8}" y2="${H - B}" stroke="#555"/><line x1="${L}" y1="8" x2="${L}" y2="${H - B}" stroke="#555"/><text x="${(L + W) / 2}" y="${H - 6}" font-size="11" text-anchor="middle">${esc(xl)} (${f3(x0)} ~ ${f3(x1)})</text><text x="4" y="14" font-size="11">${esc(yl)} ${f3(y1)}</text></svg>`;
}
function growDlg() {
  if (!GROW) return; const g = GROW.grow, p = GROW.pv; let html = '';
  if (g) { const c = k => g.rows.map(r => r[g.cols.indexOf(k)]), i = GROW.at, r = g.rows[i], v = k => r[g.cols.indexOf(k)];
    html += `<p class="nt">${esc(g.name)} · ${T('단계', 'row')} ${i + 1}/${g.rows.length} — P ${f3(v('p'))} N · vLL ${f3(v('vll'))} mm · Δa ${f3(v('da'))} mm · CTOA ${f3(v('ctoa_deg'))}° · J ${f3(v('j_dom3'))} N/mm</p>`
      + `<label>${T('단계 넘기기 ', 'Step ')}<input type="range" data-k="at" min="0" max="${g.rows.length - 1}" value="${i}" style="width:220px"></label><p class="nt" style="margin:0">${T('놓으면 가까운 결과 단계(Δa)로 3D 도 바뀝니다', 'release to switch the 3D result to the nearest step (Δa)')}</p>`
      + chartSVG(c('vll'), c('p'), T('하중선 변위 vLL mm', 'load-line disp vLL mm'), 'P N', i, '#1a6be0')
      + chartSVG(c('da'), c('ctoa_deg'), 'Δa mm', 'CTOA °', i, '#d2691e')
      + chartSVG(c('da'), c('j_dom3'), 'Δa mm', 'J N/mm', i, '#2a9d4b'); }
  else if (p) { const c = k => p.rows.map(r => r[p.cols.indexOf(k)]); html += `<p class="nt">${esc(p.name)}</p>` + chartSVG(c('u_pilot'), c('p'), 'U pilot mm', 'P N', null, '#1a6be0'); }
  const b = fwin('graph', T('그래프 — 균열 진전', 'Graph — crack growth'), html);
  const sl = b.querySelector('[data-k=at]'); if (!sl) return;
  sl.oninput = () => { GROW.at = +sl.value; draw(); redrawTree(); growDlg(); const n = $id('femwin-graph').querySelector('[data-k=at]'); if (n) n.focus(); };
  sl.onchange = async () => { // 그래프 → 결과 단계: Δa 가 같거나 바로 아래인 SWX 단계
    if (!STG || !g) return; const da = g.rows[GROW.at][g.cols.indexOf('da')], at = GROW.at; let best = -1, bd = -1;
    STG.list.forEach((st, k) => { if (st.kind !== 'swx') return; const d = /^t/i.test(st.tag) ? 0 : /^da/i.test(st.tag) ? +st.tag.slice(2) : NaN; if (d <= da + 1e-6 && d > bd) { bd = d; best = k; } });
    if (best >= 0 && best !== STG.at) { await goStage(best, $id('femwin-res') && $id('femwin-res').querySelector('[data-k=col]')); GROW.at = at; draw(); redrawTree(); growDlg(); } };
}
/* 3D 덧 선: 균열 끝(지금 단계)·처음 균열 끝·열린 균열면 */
function growLines(addL) {
  const g = GROW && GROW.grow, M = MESH.get(IKEY); if (!g || !M) return; const r = g.rows[GROW.at], tx = r[g.cols.indexOf('tip_x')], da = r[g.cols.indexOf('da')], h = Math.max(1, (M.hi[1] - M.lo[1]) * 0.08), z = M.hi[2];
  addL([tx, -h, z], [tx, h, z], [0.95, 0.15, 0.1]); addL([tx - h * 0.3, h * 0.7, z], [tx, h, z], [0.95, 0.15, 0.1]); addL([tx + h * 0.3, h * 0.7, z], [tx, h, z], [0.95, 0.15, 0.1]);
  if (da > 0) { addL([tx - da, -h * 0.5, z], [tx - da, h * 0.5, z], [0.2, 0.2, 0.2]); addL([tx - da, 0, z], [tx, 0, z], [0.95, 0.15, 0.1]); }
}

/* ───── 3D 겹 캔버스 ───── */
let view = null, cv = null, gl = null, PROG = null, LOC = {}, LINEP = null, labels = null;
function ensureView() {
  if (view) return; const host = $id('view') || document.body;
  view = document.createElement('div'); view.id = 'femview'; view.innerHTML = '<canvas id="femcan"></canvas><div id="femlab"></div><div id="fembusy" hidden></div>'; host.append(view);
  cv = $id('femcan'); labels = $id('femlab'); gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: true });
  if (!gl) { labels.innerHTML = `<div class="fl femwarn" style="left:50%;top:42%;transform:translateX(-50%)">${viewDiag()}</div>`; tell(viewDiag()); return; }
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); MESH.forEach(M => { M.gl = null; }); LINEP = null; tell(T('격자 그림 바탕(WebGL)이 끊겼습니다 — 다시 잇는 중', 'Mesh view (WebGL) context lost — restoring')); });
  cv.addEventListener('webglcontextrestored', () => { const v = view; view = null; v.remove(); ensureView(); view.hidden = !FEM_ON; draw(); });
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'aP'); gl.bindAttribLocation(p, 1, 'aC'); gl.linkProgram(p); return p; };
  PROG = prog(`#version 300 es
in vec3 aP; in vec3 aC; uniform mat4 uPV; uniform mat4 uV; out vec3 vC; out vec3 vE;
void main(){ gl_Position = uPV*vec4(aP,1.0); vC = aC; vE = (uV*vec4(aP,1.0)).xyz; }`, `#version 300 es
precision highp float; in vec3 vC; in vec3 vE; uniform float uLit; uniform float uA; out vec4 o;
void main(){ vec3 n = normalize(cross(dFdx(vE), dFdy(vE))); float d = abs(dot(n, normalize(-vE))); vec3 c = uLit > 0.5 ? vC*(0.35+0.65*d) : vC; o = vec4(c, uA); }`);
  LOC = { uPV: gl.getUniformLocation(PROG, 'uPV'), uV: gl.getUniformLocation(PROG, 'uV'), uLit: gl.getUniformLocation(PROG, 'uLit'), uA: gl.getUniformLocation(PROG, 'uA') };
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => draw()).observe(view);
}
const m4 = {
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  persp(f, asp, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o; },
  look(e, c, u) { const sb = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nr = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = nr(sb(e, c)), x = nr(cr(u, z)), y = cr(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, e), -dt(y, e), -dt(z, e), 1]); },
};
let MAT = null;
function sceneR() { let R = 1; MESH.forEach(M => { R = Math.max(R, Math.hypot(M.hi[0] - M.lo[0], M.hi[1] - M.lo[1], M.hi[2] - M.lo[2]) / 2); }); return R; }
function matrices() {
  if (!(CAMO || ECAM) || !cv) return null; const w = cv.clientWidth || 1, h = cv.clientHeight || 1;
  const { t, yaw, pitch, dist, fov } = CAMO || ECAM, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], up = [-sp * cy, -sp * sy, cp];
  const V = m4.look(eye, t, up), P = m4.persp(fov, w / h, Math.max(dist * 0.002, 1e-3), dist * 6 + sceneR() * 8 + 10);
  MAT = { V, P, PV: m4.mul(P, V), w, h, eye }; return MAT;
}
const rLo = () => (RES && RES.lo != null ? RES.lo : RES ? RES.min : 0), rHi = () => (RES && RES.hi != null ? RES.hi : RES ? RES.max : 1);
function rainbow(t) { t = Math.max(0, Math.min(1, t)); const h = (1 - t) * 0.6667 * 6; const k = n => Math.max(0, Math.min(1, Math.abs(((h + n) % 6) - 3) - 1)); return [k(0), k(4), k(2)]; }
function faceColors(comp) {   // 겉면 삼각형마다 색: 구속·하중·커플링·미리보기·고른 줄
  const M = MESH.get(comp), nb = M.btri.length / 3, C = new Array(nb).fill(null);
  const paint = (faces, col) => faces && faces.forEach(f => { C[f] = col; });
  MODEL.bcs.filter(b => b.comp === comp).forEach(b => paint(facesOf(b), BCT[b.type][2]));
  MODEL.cps.filter(c => c.comp === comp).forEach(c => paint(facesOf(c), C_CP));
  const hl = SEL && SEL.k === 'item' && allItems().find(x => x.id === SEL.id); if (hl && hl.comp === comp) paint(facesOf(hl), [1, 0.45, 0.05]);
  if (PREV && PREV.comp === comp) paint(PREV.faces, C_PRE);
  return C;
}
function buildGL(comp) {
  const M = MESH.get(comp); const B = M.btri, nb = B.length / 3, FC = faceColors(comp), R = M.res && RES;
  let N = M.nodes; if (DEF > 0 && M.du && RES) { N = Float64Array.from(M.nodes); for (let i = 0; i < N.length; i++) N[i] += DEF * M.du[i]; }
  const pos = new Float32Array(nb * 9), col = new Float32Array(nb * 9);
  for (let f = 0; f < nb; f++) for (let k = 0; k < 3; k++) { const v = B[f * 3 + k], o = f * 9 + k * 3; pos[o] = N[v * 3]; pos[o + 1] = N[v * 3 + 1]; pos[o + 2] = N[v * 3 + 2];
    let c = FC[f] || C_MESH; if (SHOW === 4 && M.qf) c = SWMeshQ.colorFlag(M.qf[v]); else if (R && !FC[f]) { const x = M.res[v]; c = isFinite(x) ? rainbow((x - rLo()) / ((rHi() - rLo()) || 1)) : [0.6, 0.62, 0.65]; } col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; }
  const es = new Set(), ln = [];
  const addE = (a, b) => { const key = a < b ? a * 4194304 + b : b * 4194304 + a; if (es.has(key)) return; es.add(key); ln.push(N[a * 3], N[a * 3 + 1], N[a * 3 + 2], N[b * 3], N[b * 3 + 1], N[b * 3 + 2]); };
  if (M.bedge && ELV) for (let i = 0; i < M.bedge.length; i += 2) addE(M.bedge[i], M.bedge[i + 1]);
  else for (let f = 0; f < nb; f++) for (let k = 0; k < 3; k++) { const a = B[f * 3 + k], b = B[f * 3 + (k + 1) % 3], key = a < b ? a * 4194304 + b : b * 4194304 + a; if (es.has(key)) continue; es.add(key); ln.push(N[a * 3], N[a * 3 + 1], N[a * 3 + 2], N[b * 3], N[b * 3 + 1], N[b * 3 + 2]); }
  const mk = (p, c) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b1 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, p, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (c) { const b2 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b2); gl.bufferData(gl.ARRAY_BUFFER, c, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); } else gl.disableVertexAttribArray(1);
    gl.bindVertexArray(null); return { vao, bufs: [b1] }; };
  if (M.gl) { gl.deleteVertexArray(M.gl.tri.vao); gl.deleteVertexArray(M.gl.lin.vao); }
  M.gl = { tri: mk(pos, col), n: nb * 3, lin: mk(new Float32Array(ln), null), nl: ln.length / 3, sig: glSig(comp) };
}
const glSig = comp => JSON.stringify([MODEL.bcs.filter(b => b.comp === comp).map(b => [b.id, b.type, b.seeds]), MODEL.cps.filter(c => c.comp === comp).map(c => [c.id, c.seeds]), SEL && SEL.id, DEF, SHOW === 4 && !!M_Q(comp), PREV && PREV.comp === comp ? PREV.faces.size + ':' + [...PREV.faces].slice(0, 3) : 0, RES && RES.col, ELV]);
const M_Q = comp => { const M = MESH.get(comp); return M && M.qf; };
let rafQ = false;
let CAMT = null; function camRetry() { if (CAMT) return; CAMT = setInterval(() => { if (!FEM_ON || ECAM) { clearInterval(CAMT); CAMT = null; if (FEM_ON) draw(); return; } try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } }, 1000); }
function viewDiag() { return !gl ? T('격자를 그릴 WebGL2 가 없습니다(브라우저 설정·그래픽 드라이버). 격자 자체는 만들어졌습니다', 'No WebGL2 to draw the mesh (the mesh itself exists)') : !ECAM ? T('3D 카메라를 아직 못 받았습니다 — 3D 를 한 번 돌려 주십시오', 'No 3D camera yet — rotate the view once') : ''; }
/* 12/25 165번: SWPost 겹쳐 그림 — {key, ver, mode:'tri'|'line', pos, col} 를 VAO 로 (key·ver 가 같으면 다시 안 만듦) */
const POSTGL = new Map();
function postDraw(items, lines) { const live = new Set();
  for (const it of items) { live.add(it.key); if ((it.mode === 'line') !== !!lines) continue; let g = POSTGL.get(it.key);
    if (!g || g.ver !== it.ver) { if (g) { gl.deleteVertexArray(g.vao); g.bufs.forEach(b => gl.deleteBuffer(b)); } const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b1 = gl.createBuffer(), b2 = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, it.pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b2); gl.bufferData(gl.ARRAY_BUFFER, it.col, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
      g = { vao, bufs: [b1, b2], ver: it.ver, n: it.pos.length / 3 }; POSTGL.set(it.key, g); }
    gl.bindVertexArray(g.vao); gl.uniform1f(LOC.uA, 1);
    if (it.mode === 'line') { gl.uniform1f(LOC.uLit, 0); gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.LINES, 0, g.n); gl.enable(gl.DEPTH_TEST); }
    else { gl.uniform1f(LOC.uLit, 1); gl.drawArrays(gl.TRIANGLES, 0, g.n); } }
  POSTGL.forEach((g, k) => { if (!live.has(k)) { gl.deleteVertexArray(g.vao); g.bufs.forEach(b => gl.deleteBuffer(b)); POSTGL.delete(k); } });
  gl.bindVertexArray(null); }
function draw() { if (rafQ) return; rafQ = true; requestAnimationFrame(() => { rafQ = false; drawNow(); }); }
function drawNow() {
  if (!FEM_ON || !gl || !view || view.hidden) { if (labels) labels.innerHTML = ''; return; }
  const d = Math.min(devicePixelRatio || 1, 2), W = Math.max(1, Math.round(cv.clientWidth * d)), H = Math.max(1, Math.round(cv.clientHeight * d)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const mt = matrices(); if (!mt) { camRetry(); labels.innerHTML = MESH.size ? `<div class="fl femwarn" style="left:50%;top:42%;transform:translateX(-50%)">${T('카메라를 기다리는 중 — 3D 를 한 번 돌려 주십시오', 'Waiting for the camera — rotate the 3D view once')}</div>` : ''; return; }
  gl.useProgram(PROG); gl.uniformMatrix4fv(LOC.uPV, false, mt.PV); gl.uniformMatrix4fv(LOC.uV, false, mt.V); gl.enable(gl.DEPTH_TEST);
  /* 12/25 165번 결과 보기: SWPost(ext/common/swpost.js) 가 펼친 사본(대칭·주기·축대칭)과 겹쳐 그림(thresh·iso·slice)을 줌 */
  const XF = (window.SWPost && SWPost.xforms && SWPost.xforms()) || [null], PG = window.SWPost && SWPost.drawList ? SWPost.drawList() : null, fade = !!(PG && PG.fade);
  const setX = T4 => { gl.uniformMatrix4fv(LOC.uPV, false, T4 ? m4.mul(mt.PV, T4) : mt.PV); gl.uniformMatrix4fv(LOC.uV, false, T4 ? m4.mul(mt.V, T4) : mt.V); };
  if (PG && PG.items.length) for (const T4 of XF) { setX(T4); postDraw(PG.items, false); }
  for (const T4 of XF) { setX(T4);
  MESH.forEach((M, comp) => {
    if (!M.gl || M.gl.sig !== glSig(comp)) buildGL(comp);
    if ((SHOW === 1 || SHOW === 3 || SHOW === 4) && !fade) { gl.uniform1f(LOC.uLit, 1); gl.uniform1f(LOC.uA, 1); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); gl.bindVertexArray(M.gl.tri.vao); gl.drawArrays(gl.TRIANGLES, 0, M.gl.n); gl.disable(gl.POLYGON_OFFSET_FILL); }
    if (fade && SHOW !== 0 && SHOW !== 5) { gl.uniform1f(LOC.uLit, 1); gl.uniform1f(LOC.uA, 0.12); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(M.gl.tri.vao); gl.drawArrays(gl.TRIANGLES, 0, M.gl.n); gl.depthMask(true); gl.disable(gl.BLEND); }
    if ((SHOW === 1 || SHOW === 2 || SHOW === 4) && !fade) { gl.uniform1f(LOC.uLit, 0); gl.uniform1f(LOC.uA, SHOW === 2 ? 1 : 0.85); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(M.gl.lin.vao); gl.vertexAttrib3f(1, 0.08, 0.2, 0.14); gl.drawArrays(gl.LINES, 0, M.gl.nl); gl.disable(gl.BLEND); }
  }); }
  /* 선(등치선·유선·입자·씨앗)은 격자 뒤에 깊이 무시로 — 먼저 그리면 깊이를 안 써서 격자에 덮임 */
  if (PG && PG.items.length) for (const T4 of XF) { setX(T4); postDraw(PG.items, true); }
  setX(null);
  gl.bindVertexArray(null);
  // 커플링 거미줄·치수선·국부 영역: 덧 선 (깊이 무시)
  const L = [], addL = (a, b, c) => L.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  MODEL.cps.forEach(c => { const M = MESH.get(c.comp); if (!M || !c.c) return; const ns = cpNodes(M, c), step = Math.max(1, Math.floor(ns.length / 48)); for (let i = 0; i < ns.length; i += step) addL(c.c, [M.nodes[ns[i] * 3], M.nodes[ns[i] * 3 + 1], M.nodes[ns[i] * 3 + 2]], C_CP); });
  MODEL.dims.forEach(dm => { if (dm.a && dm.b) addL(dm.a, dm.b, [0.98, 0.85, 0.1]); });
  impLines(addL); setMarks(addL); growLines(addL);
  if (DIMP && DIMP.a && !DIMP.b) addL(DIMP.a, DIMP.a, [0.98, 0.85, 0.1]);
  MODEL.locals.forEach(l => { const n = 36; for (const ax of [[0, 1], [1, 2], [0, 2]]) for (let i = 0; i < n; i++) { const p = (k) => { const a = k / n * Math.PI * 2, q = l.c.slice(); q[ax[0]] += l.r * Math.cos(a); q[ax[1]] += l.r * Math.sin(a); return q; }; addL(p(i), p(i + 1), [0.95, 0.3, 0.75]); } });
  if (L.length) { if (!LINEP) { LINEP = { vao: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(LINEP.vao); gl.bindBuffer(gl.ARRAY_BUFFER, LINEP.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.bindVertexArray(null); }
    gl.bindVertexArray(LINEP.vao); gl.bindBuffer(gl.ARRAY_BUFFER, LINEP.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.DYNAMIC_DRAW); gl.disable(gl.DEPTH_TEST); gl.uniform1f(LOC.uLit, 0); gl.uniform1f(LOC.uA, 1); gl.drawArrays(gl.LINES, 0, L.length / 6); gl.bindVertexArray(null); }
  placeLabels(mt);
  if (SHOW === 4 && window.SWMeshQ && labels) { const Q = qualList(); labels.insertAdjacentHTML('beforeend', SWMeshQ.legendHtml(Q.length === 1 ? Q[0] : null)); }
}
function proj(mt, p) { const M = mt.PV, x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; if (w <= 0) return null; return [(x / w * 0.5 + 0.5) * mt.w, (1 - (y / w * 0.5 + 0.5)) * mt.h]; }
/* 조건 기호 (대표님 12/16 "아이콘에 방향이나 표시가 화면에 나오게"): 힘 = 면으로 들어가는 큰 화살표, 압력·열유속 = 면에 수직 화살표 여러 개,
   고정 = 삼각형 받침, 변위 = 면에서 나가는 이중 화살표, 온도 고정·전위 = 동그라미 점. 값은 이름표에 (bcText) */
const GLYC = new WeakMap();
function bcGeom(b) { const M = MESH.get(b.comp); if (!M) return null; const key = JSON.stringify([b.seeds, b.mode, b.ids, M.nodes.length]); const c0 = GLYC.get(b); if (c0 && c0.key === key) return c0.g;
  const fs = facesOf(b); if (!fs || !fs.size) { GLYC.set(b, { key, g: null }); return null; } const N = M.nodes, B = M.btri, F = [...fs], cs = [], n = [0, 0, 0], c = [0, 0, 0];
  F.forEach(f => { const a = B[f * 3] * 3, p = B[f * 3 + 1] * 3, q = B[f * 3 + 2] * 3, u = [N[p] - N[a], N[p + 1] - N[a + 1], N[p + 2] - N[a + 2]], v = [N[q] - N[a], N[q + 1] - N[a + 1], N[q + 2] - N[a + 2]];
    n[0] += u[1] * v[2] - u[2] * v[1]; n[1] += u[2] * v[0] - u[0] * v[2]; n[2] += u[0] * v[1] - u[1] * v[0]; const m = [0, 1, 2].map(k => (N[a + k] + N[p + k] + N[q + k]) / 3); cs.push(m); for (let k = 0; k < 3; k++) c[k] += m[k] / F.length; });
  const L = Math.hypot(...n) || 1; n[0] /= L; n[1] /= L; n[2] /= L;
  const st = Math.max(1, Math.floor(cs.length / 6)), sm = cs.filter((_, i) => i % st === 0).slice(0, 7), sz = Math.hypot(M.hi[0] - M.lo[0], M.hi[1] - M.lo[1], M.hi[2] - M.lo[2]) * 0.09;
  const g = { c, n, sm, sz }; GLYC.set(b, { key, g }); return g; }
function bcGlyphs(mt) {
  if (!MODEL.bcs.length || SHOW === 5) return ''; const P = phys(), out = [], add = (a, k, v) => [a[0] + k * v[0], a[1] + k * v[1], a[2] + k * v[2]];
  const arrow = (p0, p1, col, w) => { const a = proj(mt, p0), b = proj(mt, p1); if (!a || !b) return; const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 4) return; const ux = dx / L, uy = dy / L, h = Math.min(10, L * 0.45);
    out.push(`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${(b[0] - ux * h * 0.8).toFixed(1)}" y2="${(b[1] - uy * h * 0.8).toFixed(1)}" stroke="${col}" stroke-width="${w || 2}"/><polygon points="${b[0].toFixed(1)},${b[1].toFixed(1)} ${(b[0] - ux * h - uy * h * 0.45).toFixed(1)},${(b[1] - uy * h + ux * h * 0.45).toFixed(1)} ${(b[0] - ux * h + uy * h * 0.45).toFixed(1)},${(b[1] - uy * h - ux * h * 0.45).toFixed(1)}" fill="${col}"/>`); };
  const tri = (p, n, sz, col) => { const a = proj(mt, p), b = proj(mt, add(p, sz * 0.35, n)); if (!a || !b) return; let dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 3) { dx = 0; dy = 9; L = 9; } const ux = dx / L, uy = dy / L, h = 9, w = 6, bx = a[0] + ux * h, by = a[1] + uy * h;
    out.push(`<polygon points="${a[0].toFixed(1)},${a[1].toFixed(1)} ${(bx - uy * w).toFixed(1)},${(by + ux * w).toFixed(1)} ${(bx + uy * w).toFixed(1)},${(by - ux * w).toFixed(1)}" fill="${col}" fill-opacity=".85" stroke="#fff" stroke-width=".8"/><line x1="${(bx - uy * w * 1.4 + ux * 3).toFixed(1)}" y1="${(by + ux * w * 1.4 + uy * 3).toFixed(1)}" x2="${(bx + uy * w * 1.4 + ux * 3).toFixed(1)}" y2="${(by - ux * w * 1.4 + uy * 3).toFixed(1)}" stroke="${col}" stroke-width="2"/>`); };
  const dot = (p, col, t) => { const a = proj(mt, p); if (a) out.push(`<circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="6" fill="${col}" stroke="#fff" stroke-width="1.2"/>${t ? `<text x="${a[0].toFixed(1)}" y="${(a[1] + 3.5).toFixed(1)}" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">${t}</text>` : ''}`); };
  MODEL.bcs.forEach(b => { const g = bcGeom(b); if (!g) return; const { c, n, sm, sz } = g, ty = b.type;
    if (P === 'em_static') { if (ty === 'fixed') sm.forEach(p => dot(p, '#7c3aed', 'V')); return; }
    if (P === 'thermal') { if (ty === 'fixed') sm.forEach(p => dot(p, '#dc2626', 'T')); else { const into = (ty === 'force' ? +b.q : +b.qf) >= 0; sm.forEach(p => into ? arrow(add(p, sz * 0.7, n), p, '#ea580c', 1.6) : arrow(p, add(p, sz * 0.7, n), '#0284c7', 1.6)); } return; }
    if (ty === 'fixed') sm.forEach(p => tri(p, n, sz, '#1d4ed8'));
    else if (ty === 'pressure') { const pin = (+b.p || 0) >= 0; sm.forEach(p => pin ? arrow(add(p, sz * 0.7, n), p, '#ea580c', 1.6) : arrow(p, add(p, sz * 0.7, n), '#ea580c', 1.6)); }
    else if (ty === 'force') { const f = [+b.fx || 0, +b.fy || 0, +b.fz || 0], L = Math.hypot(...f); if (L) { const d = f.map(v => v / L); arrow(add(c, -sz * 1.6, d), c, '#b91c1c', 3); } }
    else if (ty === 'disp') { const u = ['ux', 'uy', 'uz'].map(k => (b[k] === '' || b[k] == null ? 0 : +b[k])), L = Math.hypot(...u); if (L) { const d = u.map(v => v / L); arrow(c, add(c, sz * 1.4, d), '#0e7490', 2.4); arrow(add(c, sz * 0.25, d), add(c, sz * 1.0, d), '#0e7490', 2.4); } else sm.forEach(p => tri(p, n, sz, '#0e7490')); } });
  return out.length ? `<svg class="femglyph" style="position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none">${out.join('')}</svg>` : ''; }
function placeLabels(mt) {
  const H = []; const lab = (p, t, cls) => { const s = proj(mt, p); if (s) H.push(`<div class="fl ${cls || ''}" style="left:${s[0].toFixed(1)}px;top:${s[1].toFixed(1)}px">${t}</div>`); };
  MODEL.cps.forEach(c => { if (c.c && MESH.has(c.comp)) lab(c.c, `${esc(c.rp)} <small>Ø${f3(c.r * 2)}</small>`, 'rp'); });
  MODEL.dims.forEach(d => { if (d.a && d.b) lab([(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, (d.a[2] + d.b[2]) / 2], `${esc(d.name)} = ${f3(d.val)}`, 'dm'); });
  MODEL.locals.forEach(l => lab(l.c, `${esc(l.name)} h${l.h}`, 'lc'));
  if (typeof HARM !== 'undefined' && HARM && HARM.node != null && $id('femwin-harm')) { const q = harmNodeXYZ(HARM.node); if (q) lab(q, `● ${T('응답 절점', 'Response node')} ${HARM.node}`, 'dm'); }   /* 하모닉: 그래프를 보는 절점 표시 */
  MODEL.bcs.forEach(b => { const M = MESH.get(b.comp); if (!M || !b.seeds || !b.seeds[0]) return; lab(b.seeds[0].p, `${esc(bcName(b))} <small>${esc(bcText(b))}</small>`, 'bc ' + b.type); });
  const G = bcGlyphs(mt); if (G) H.unshift(G);
  if (RES) H.push(`<div class="fbar"><b>${esc(colName(RES.col))}</b><span>${RES.hi != null && RES.hi < RES.max ? '≥ ' : ''}${f3(rHi())}</span><i></i><span>${RES.lo != null && RES.lo > RES.min ? '≤ ' : ''}${f3(rLo())}</span></div>`);
  labels.innerHTML = H.join('');
}
/* 찍기: 광선 → 겉면 삼각형 (JS, 파트 상자로 먼저 거름) */
function rayAt(cx, cy) { const mt = MAT || matrices(); if (!mt) return null; const r = cv.getBoundingClientRect(), x = (cx - r.left) / r.width * 2 - 1, y = 1 - (cy - r.top) / r.height * 2;
  const inv = inv4(mt.PV); if (!inv) return null; const un = (z) => { const v = [x, y, z, 1], o = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) o[i] += inv[k * 4 + i] * v[k]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
  const a = un(-1), b = un(1), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); return { o: a, d: d.map(v => v / l) }; }
function inv4(m) { const a = Array.from(m), inv = new Array(16);
  inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10]; inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9]; inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10]; inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9]; inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6]; inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5]; inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6]; inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
  inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5]; inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
  const det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12]; if (!det) return null; return inv.map(v => v / det); }
function hit(ray) {
  let best = null; MESH.forEach((M, comp) => { const N = M.nodes, B = M.btri;
    for (let f = 0; f < B.length / 3; f++) { const a = B[f * 3] * 3, b = B[f * 3 + 1] * 3, c = B[f * 3 + 2] * 3;
      const e1 = [N[b] - N[a], N[b + 1] - N[a + 1], N[b + 2] - N[a + 2]], e2 = [N[c] - N[a], N[c + 1] - N[a + 1], N[c + 2] - N[a + 2]], d = ray.d;
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-14) continue;
      const iv = 1 / det, s = [ray.o[0] - N[a], ray.o[1] - N[a + 1], ray.o[2] - N[a + 2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * iv; if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * iv; if (v < 0 || u + v > 1) continue;
      const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * iv; if (t > 0 && (!best || t < best.t)) best = { t, comp, f, p: [ray.o[0] + d[0] * t, ray.o[1] + d[1] * t, ray.o[2] + d[2] * t] }; } });
  return best;
}
async function clickAt(cx, cy, shift, ctrl) {
  const r = rayAt(cx, cy); if (!r) return; const h = hit(r); if (!h) return tell(T('격자 면을 찍으십시오', 'Click on the mesh'));
  const M = MESH.get(h.comp);
  if (TOOL === 'fem_harm') return harmPick(h, M);
  if (TOOL === 'fem_nset' && NSEDIT) return nsPick(h, shift, ctrl);
  if (TOOL === 'fem_rp' && RPEDIT) { let p = h.p; const sn = document.querySelector('.femdlg [data-k=snap]'); if (!sn || sn.checked) { let bd = 1e300; for (let k = 0; k < 3; k++) { const v = M.btri[h.f * 3 + k], q = [M.nodes[v * 3], M.nodes[v * 3 + 1], M.nodes[v * 3 + 2]], d = Math.hypot(q[0] - h.p[0], q[1] - h.p[1], q[2] - h.p[2]); if (d < bd) { bd = d; p = q; } } }
    const b = document.querySelector('.femdlg'); if (b) ['x', 'y', 'z'].forEach((k, i) => { const e = b.querySelector(`[data-k=${k}]`); if (e) e.value = f3(p[i]); }); if (MODEL.rps.includes(RPEDIT)) RPEDIT.p = p.slice(); draw(); return; }
  if (TOOL === 'fem_local' && LOCEDIT) { LOCEDIT.c = h.p; LOCEDIT.comp = h.comp; const b = document.querySelector('.femdlg'); if (b) ['cx', 'cy', 'cz'].forEach((k, i) => { const e = b.querySelector(`[data-k=${k}]`); if (e) e.value = f3(h.p[i]); }); draw(); return; }
  if (TOOL === 'fem_dim' && DIMP) { if (!DIMP.a || DIMP.b) { DIMP.a = h.p; DIMP.b = null; } else { DIMP.b = h.p; DIMP.val = Math.hypot(DIMP.a[0] - DIMP.b[0], DIMP.a[1] - DIMP.b[1], DIMP.a[2] - DIMP.b[2]); const e = document.querySelector('.femdlg .cnt'); if (e) e.textContent = T('거리 ', 'Distance ') + f3(DIMP.val) + ' mm'; } draw(); return; }
  if (!EDIT) return;
  if (EDIT.mode === 'nset') return tell(T('절점 세트를 고른 상태입니다 — 면을 찍으려면 「고르기」를 면으로 바꾸십시오', 'A node set is selected — switch Pick to Face to click faces'));
  if (EDIT.comp != null && EDIT.comp !== h.comp && shift) return tell(T('한 줄은 한 파트의 면만 고릅니다', 'One item = faces of one part'));
  if (!shift || EDIT.comp !== h.comp) { EDIT.seeds = []; }
  if (M.shell && !EDIT.modeSet) { EDIT.mode = (TOOL === 'fem_pressure') ? 'flat' : 'edge'; const e = document.querySelector('.femdlg [data-k=pmode]'); if (e) e.value = EDIT.mode; }
  if (!M.bed && (EDIT.mode === 'edge' || EDIT.mode === 'eline')) EDIT.mode = TOOL === 'fem_coupling' ? 'smooth' : 'flat';
  EDIT.comp = h.comp; EDIT.seeds.push({ p: h.p }); PREV = { comp: h.comp, faces: facesOf(EDIT) };
  if (TOOL === 'fem_coupling' && M.shell) { const c = circleFit(M, nodesOf(EDIT)); if (c) Object.assign(EDIT, c); else tell(T('원으로 맞추지 못했습니다 — 구멍 테두리선을 찍으십시오', 'Could not fit a circle — click the hole edge')); }
  else if (TOOL === 'fem_coupling') { const c = await cylFit(M, PREV.faces); if (c && c.r > 0) Object.assign(EDIT, { c: c.c, ax: c.ax, r: c.r, rms: c.rms }); else tell(T('원통으로 맞추지 못했습니다 — 구멍 안쪽 면을 찍으십시오', 'Could not fit a cylinder — click inside a hole')); }
  cntText(); draw();
}
function setTool(t) { TOOL = t; if (!t) { NSEDIT = null; EDIT = null; LOCEDIT = null; DIMP = DIMP && DIMP.b ? null : DIMP; PREV = null; } markBars(); draw(); }
function bindInput() {
  if (bindInput.on) return; bindInput.on = true;
  const host = () => $id('view'); let dn = null;
  const ui = t => t && t.closest && t.closest('.dlg,#tree,.menu,#femlab .fbar');
  const want = e => FEM_ON && TOOL && e.button === 0 && host() && host().contains(e.target) && !ui(e.target);
  addEventListener('pointerdown', e => { if (!want(e)) return; dn = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.stopPropagation(); e.preventDefault(); }, true);
  // 상자 고르기: 끄는 동안 상자를 그림 (대표님 12/15 "박스가 안 그려짐")
  const rect = () => { let d = $id('femrect'); if (!d) { d = document.createElement('div'); d.id = 'femrect'; d.style.cssText = 'position:fixed;z-index:50;pointer-events:none;border:1.5px dashed #f97316;background:rgba(249,115,22,.12);display:none'; document.body.append(d); } return d; };
  addEventListener('pointermove', e => { if (!dn || e.pointerId !== dn.id || TOOL !== 'fem_nset' || !NSEDIT) return; const d = rect(), x0 = Math.min(dn.x, e.clientX), y0 = Math.min(dn.y, e.clientY); if (Math.hypot(e.clientX - dn.x, e.clientY - dn.y) < 7) { d.style.display = 'none'; return; } Object.assign(d.style, { display: 'block', left: x0 + 'px', top: y0 + 'px', width: Math.abs(e.clientX - dn.x) + 'px', height: Math.abs(e.clientY - dn.y) + 'px' }); e.stopPropagation(); }, true);
  addEventListener('pointerup', () => { const d = $id('femrect'); if (d) d.style.display = 'none'; }, true);
  addEventListener('pointerup', e => { if (!dn || e.pointerId !== dn.id) return; const d = dn; dn = null; e.stopPropagation(); e.preventDefault(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) clickAt(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey); else if (TOOL === 'fem_nset' && NSEDIT) nsBox(d.x, d.y, e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey); }, true);
  ['mousedown', 'mouseup', 'click'].forEach(k => addEventListener(k, e => { if (want(e)) { e.stopPropagation(); e.preventDefault(); } }, true));
  addEventListener('keydown', e => { if (!FEM_ON) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    if ((e.key === 'q' || e.key === 'Q' || e.key === 'ㅂ') && !e.ctrlKey && !e.metaKey && !e.altKey && MESH.size) { e.preventDefault(); e.stopPropagation(); elemView(); return; }
    if (e.key === 'Escape' && TOOL) { e.preventDefault(); e.stopPropagation(); document.querySelector('.dlg')?.remove(); setTool(null); return; }
    if (e.key === 'Delete' && SEL && SEL.k === 'item') { e.preventDefault(); e.stopPropagation(); delItem(SEL.id); }
    else if (e.key === 'Delete' && SEL && SEL.k === 'imp') { e.preventDefault(); e.stopPropagation(); delImp(SEL.i); }
    else if (e.key === 'Delete' && SEL && SEL.k === 'ns') { const u = (MX(), MODEL.nsets.find(x => x.name === SEL.name) || MODEL.rps.find(x => x.name === SEL.name)); if (u) { e.preventDefault(); e.stopPropagation(); delItem(u.id); } } }, true);
  // 카메라가 바뀔 때마다 다시 그림 (nativeCamFull 사슬이 끊겨도: 휠·끌기 뒤 카메라 요청)
  addEventListener('pointerup', () => { if (FEM_ON) setTimeout(() => { try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } }, 30); });
  addEventListener('wheel', () => { if (FEM_ON) setTimeout(() => { try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } }, 30); }, { passive: true });
}
function busy(on, t) { ensureView(); const b = $id('fembusy'); if (!b) return; b.hidden = !on; if (t) b.textContent = t; }

/* ───── 모양 ───── */
const css = document.createElement('style');
css.textContent = `
#femview{position:absolute;inset:0;z-index:4;pointer-events:none;overflow:hidden}
#femview>canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#femlab .femwarn{background:#7c2d12;color:#fff;padding:8px 12px;border-radius:6px;font-size:13px;white-space:normal;max-width:60%}
#tree .row.femstale .nm{color:#fca5a5}
#tb .ib[data-n=fem_def],.ib[data-n=fem_def]{position:relative}.ib[data-n=fem_def][data-badge]:not([data-badge=""])::after{content:attr(data-badge);position:absolute;left:50%;bottom:-2px;transform:translateX(-50%);font:700 9px/1.25 system-ui,sans-serif;color:#fff;background:#1e40af;border-radius:3px;padding:0 3px;white-space:nowrap;pointer-events:none}
#femlab .fl{position:absolute;transform:translate(-50%,-130%);font:600 11.5px/1.3 system-ui,sans-serif;color:#fff;background:rgba(15,23,42,.78);padding:1px 6px;border-radius:3px;white-space:nowrap}
#femlab .fl.rp{background:#6d28d9}#femlab .fl.dm{background:#a16207}#femlab .fl.lc{background:#be185d}#femlab .fl.bc.fixed{background:#1d4ed8}#femlab .fl.bc.disp{background:#0e7490}#femlab .fl.bc.force{background:#b91c1c}#femlab .fl.bc.pressure{background:#c2410c}
#femlab .fbar{position:absolute;right:14px;top:40px;display:flex;flex-direction:column;align-items:center;gap:2px;font:11px system-ui;color:#fff;text-shadow:0 1px 2px #000;pointer-events:none}
#femlab .fbar i{display:block;width:16px;height:180px;border:1px solid #fff;background:linear-gradient(#ff0000,#ffff00,#00ff00,#00ffff,#0000ff)}
#fembusy{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:#1e293b;color:#fff;padding:5px 12px;border-radius:4px;font:13px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.femdlg{padding:6px 10px;font-size:12.5px;max-width:460px}
.femwin{position:fixed;z-index:70;background:var(--chrome,#eef2f7);border:2px solid var(--navy,#1f3a68);box-shadow:4px 6px 18px rgba(15,23,42,.45);width:min(420px,calc(100vw - 16px));max-height:calc(100% - 24px);display:flex;flex-direction:column}
.femwin .femdlg{overflow:auto;max-width:none}.femdlg label{display:inline-block;margin:3px 10px 3px 0}.femdlg label.w{display:block}.femdlg textarea{display:block;width:420px;max-width:100%;font:12px system-ui}
.femdlg input,.femdlg select{font:inherit;margin-left:3px}.femdlg .nt{margin:3px 0;color:#475569;font-size:12px}.femdlg .cnt{margin:4px 0;font-weight:600;color:#b45309}.femdlg .u{color:#64748b}
.fembtn{display:flex;gap:6px;justify-content:flex-end;padding:6px 10px}.fembtn button{font:inherit;padding:2px 14px}
#tree .row.femrow.k-fem>.nm{font-weight:700}#tree .row.femrow.dropok{outline:2px dashed #facc15;outline-offset:-2px;background:rgba(250,204,21,.22)}
`;
document.head.append(css);

/* ───── 시작 ───── */
/* ───── 위 [FEM]·[트리 −/+] 단추, PC 솔버 고르기·풀기, 균열 진전 줄 (균열진전 기획 8-2, 대표 12/15) ─────
   - [FEM] = FEM.1 두 번 누르기와 같음(켜고 끄기). 트리의 FEM.1 은 켰을 때만 Product 맨 아래에 생김
   - [트리 −/+] = 화면에 보이는 +/− 단추를 깊이별로 모아 한 단계씩 접고 폄 (파트·조립·도면 트리 모두)
   - [솔버] = SWX-FE(자체 포트란) ↔ CalculiX(찾았을 때만), [풀기] = 쉘(fem.rs)이 그 솔버를 실행 → 문서\StarworksCAD\Analysis\
   - 명령줄 --fem=모델.inp 로 연 입력은 쉘 상태 pending 으로 받아 [.inp 가져와 보기]와 같게 엶 */
let SH = null, PEND = false, POLL = 0, RUNSIG = '';
function topBar() {
  const tb = $id('tabbar'); if (!tb || $id('femTop')) return;
  const box = document.createElement('div'); box.id = 'femTopBox'; box.style.cssText = 'display:flex;gap:4px;align-items:center;margin:0 10px;flex:none';
  if (!$id('femTopCss')) { const c = document.createElement('style'); c.id = 'femTopCss';
    /* 어셈블리·로봇·FEM 은 이 묶음에만 둔다 (위 작업대 아이콘 줄의 같은 두 개는 숨김) — 대표님 12/15 */
    c.textContent = '#wbs .ib[data-n="wb_robot"],#wbs .ib[data-n="wb_assembly"]{display:none}#flowTop{display:none}#femWbs{display:flex;gap:2px;padding:0 4px;border-left:1px solid #c5ccd8;border-right:1px solid #c5ccd8}.femwb{width:30px;height:30px;padding:2px;border:1px solid transparent;border-radius:4px;background:none;cursor:pointer;display:grid;place-items:center}.femwb img{width:24px;height:24px;pointer-events:none}.femwb:hover{background:#e7edf6;border-color:#b8c3d6}.femwb.on{background:#dbe7fb;border-color:#1a6be0;box-shadow:inset 0 0 0 1px #1a6be0}';
    document.head.append(c); }
  const mk = (id, txt, tt, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = txt; b.title = tt;
    b.style.cssText = 'height:26px;min-width:30px;padding:0 9px;border:1px solid #8a94a6;border-radius:3px;background:#f3f5f8;color:#1d2733;font:bold 12px sans-serif;cursor:pointer';
    b.onclick = e => { e.stopPropagation(); fn(); paintTop(); }; return b; };
  const ic = (id, icon, tt, fn) => { const b = document.createElement('button'); b.id = id; b.className = 'femwb'; b.title = tt; b.setAttribute('aria-label', tt);
    b.innerHTML = '<img src="icons/' + icon + '.svg" alt="">'; b.onclick = e => { e.stopPropagation(); fn(); setTimeout(paintTop, 0); setTimeout(paintTop, 400); }; return b; };
  const rb = () => window.SWRobotWB && SWRobotWB.show;
  const grp = document.createElement('div'); grp.id = 'femWbs';
  grp.append(
    ic('asmTop', 'wb_assembly', T('어셈블리 — 로봇·FEM 을 끄고 조립으로', 'Assembly — turn Robot and FEM off'), () => { if (FEM_ON) exitFem(); if (rb() && SWRobotWB.shown()) SWRobotWB.show(false); if (S.wb !== 'asm') setWB('asm'); }),
    ic('rbTop', 'wb_robot', T('로봇 켜기·끄기 — 켜면 트리에 RobotCell 이 생깁니다', 'Robot on/off — shows the RobotCell in the tree'), () => { if (!rb()) return tell(T('로봇 작업대를 읽지 못했습니다', 'Robot workbench not loaded'));
      if (SWRobotWB.shown()) SWRobotWB.show(false); else { if (FEM_ON) exitFem(true); SWRobotWB.show(true); } }),
    ic('femTop', 'wb_mesh', T('메쉬 (MESH 통합 제어) — 격자 짜기·도메인(세트·기준점) 정리만. 다시 누르면 어셈블리로', 'Mesh (MESH Integrated Control) — meshing and domains only. Press again for Assembly'), () => { if (FEM_ON && FEM_MODE === 'mesh') return exitFem(); femMode('mesh'); }),
    ic('anaTop', 'wb_analysis', T('해석 — 유형(구조·비선형·진동·열전달·유동·전자기장)·소재·조건·해석 옵션·솔버·풀기·결과. 다시 누르면 어셈블리로', 'Analysis — type (structural, nonlinear, modal, heat, flow, EM), material, conditions, options, solver, solve, results. Press again for Assembly'), () => {
      if (FEM_ON && FEM_MODE === 'ana') return exitFem();
      if (flowOn() && !FEM_ON) { flowOff(); femMode('ana', true); setTimeout(() => ACT.fem_def(), 250); return; }   // 유동 중에 누르면 해석 유형 창으로 (다른 유형 고르기)
      femMode('ana'); }));
  box.append(mk('treeLess', T('트리 −', 'Tree −'), T('트리 아래 단계를 한 단계 접기', 'Collapse the tree by one level'), () => treeLevel(-1)),
    mk('treeMore', T('트리 +', 'Tree +'), T('트리 아래 단계를 한 단계 펴기', 'Expand the tree by one level'), () => treeLevel(1)), grp);
  const wbs = $id('wbs'); if (wbs && wbs.parentElement === tb) tb.insertBefore(box, wbs); else tb.append(box);
  addEventListener('sw-rbon', () => setTimeout(paintTop, 0));
  paintTop();
}
function paintTop() { const rbOn = !!(window.SWRobotWB && SWRobotWB.shown && SWRobotWB.shown());
  const set = (id, on) => { const b = $id(id); if (b) b.classList.toggle('on', on); };
  const fo = flowOn(); set('femTop', FEM_ON && FEM_MODE === 'mesh'); set('anaTop', (FEM_ON && FEM_MODE === 'ana') || (fo && !FEM_ON)); set('rbTop', rbOn); set('asmTop', !FEM_ON && !fo && !rbOn && typeof S !== 'undefined' && S.wb === 'asm'); }
/* 위 단추 둘(메쉬·해석)로 들어가기 — 유형이 유동이면 유동 화면(flow.js)으로 넘김. 유동 스레드가 SWFlow.enter({shell:false}) 를 내면 막대는 이쪽 것을 그대로 씀 */
const flowOn = () => { try { return !!(window.SWFlow && SWFlow.state && SWFlow.state().on); } catch (e) { return false; } };
const flowHost = () => !!(window.SWFlow && SWFlow.hosted);   // 유동 스레드 새 판: 막대·위 단추는 이쪽 것 그대로, 유동 3D·트리만 켬
function flowOff() { if (!flowOn()) return; try { if (flowHost() && SWFlow.hosted()) return SWFlow.exit(); const b = $id('flowTop'); if (b) b.click(); else SWFlow.open('exit'); } catch (e) { } }
function flowGo() {
  if (flowHost()) { const m = FEM_MODE; if (!FEM_ON || !(flowOn() && SWFlow.hosted())) { femMode(m, true); setTimeout(() => { try { if (!(flowOn() && SWFlow.hosted())) SWFlow.enter({ shell: false }); } catch (e) { tell(String(e.message || e)); } setTimeout(paintTop, 0); }, 260); } else { swapBars(true); redrawTree(); setTimeout(paintTop, 0); } return m; }
  if (FEM_ON) exitFem(true); if (flowOn()) return; const b = $id('flowTop'); if (b) b.click(); else tell(T('유동 화면(flow.js)을 읽지 못했습니다', 'Flow screen (flow.js) not loaded')); setTimeout(paintTop, 400); }
function femMode(m, stay) { m = m === 'ana' ? 'ana' : 'mesh';
  if (phys() === 'flow' && flowHost() && !stay) { FEM_MODE = m; return flowGo(); }
  if (m === 'ana' && phys() === 'flow' && !stay) return flowGo();
  if (!(phys() === 'flow' && flowHost())) flowOff(); FEM_MODE = m;
  if (window.SWRobotWB && SWRobotWB.shown && SWRobotWB.shown()) SWRobotWB.show(false);
  if (!FEM_ON) { if (typeof S !== 'undefined' && S.wb !== 'asm') { setWB('asm'); setTimeout(enterFem, 120); } else enterFem(); }
  else { swapBars(true); redrawTree(); }
  setTimeout(paintTop, 0); return m; }
/* 해석 유형 바꾸기 (창·글 명령 공통) */
/* 해석 종류를 바꾼 뒤: 자동으로 육면체가 된 격자인데 새 종류의 솔버가 육면체를 못 풀면(비선형·열·전자기 — solidOf 가 tet) 사면체로 다시 짬.
   mesh elem hex 로 일부러 고른 파트는 그대로 둠. 돌려주는 글 = 한 일(없으면 빈 글) */
async function refitElems() { const L = MODEL.parts.filter(p => { const M = MESH.get(p.comp); return M && M.hex && !M.imported && solidOf(p) === 'tet'; }); if (!L.length) return '';
  const had = L.some(p => (MODEL.nsets || []).some(s => s.comp === p.comp)); await doMesh(L);
  return T(` — 이 해석 종류의 솔버는 육면체를 아직 못 풀어 ${L.map(p => p.name).join(', ')} 격자를 사면체로 다시 짰습니다${had ? ' (절점 세트는 다시 만드십시오)' : ''}. 육면체로 두려면 mesh elem hex`, ` — this solver has no hexahedra yet: ${L.map(p => p.name).join(', ')} remeshed with tetrahedra${had ? ' (redo node sets)' : ''}; keep hexahedra with mesh elem hex`); }
function setPhys(t) { const k = PHYSKEY[String(t || '').toLowerCase()] || PHYSKEY[t]; if (!k) throw new Error(T('해석 유형: ', 'analysis type: ') + PHYS().map(x => x[0]).join(' | '));
  MODEL.type = k; saveLS();
  if (typeof LABEL !== 'undefined') Object.keys(THERM_IC).forEach(n => { LABEL[n] = icName(n)[1]; });
  if (k === 'flow') { if (FEM_ON || flowOn() || FEM_MODE === 'ana') flowGo(); }
  else if (flowOn()) { flowOff(); femMode('ana', true); }
  else if (FEM_ON && FEM_MODE === 'ana') { swapBars(true); redrawTree(); }
  return k; }
function treeLevel(dir) {
  const box = $id('tree'); if (!box) return;
  const rows = [...box.querySelectorAll('.row')].map(r => { const tw = r.querySelector('.tw'); let d = 0, e = r; while (e && e !== box) { if (e.tagName === 'UL') d++; e = e.parentElement; } return { tw, d, s: tw ? tw.textContent.trim() : '' }; }).filter(x => x.tw && (x.s === '−' || x.s === '+'));
  const open = rows.filter(x => x.s === '−' && x.d > 1), shut = rows.filter(x => x.s === '+');
  let pk;
  if (dir < 0) { if (!open.length) return tell(T('더 접을 단계가 없습니다', 'Nothing more to collapse')); const d = Math.max(...open.map(x => x.d)); pk = open.filter(x => x.d === d); }
  else { if (!shut.length) return tell(T('모두 펼쳐져 있습니다', 'Fully expanded')); const d = Math.min(...shut.map(x => x.d)); pk = shut.filter(x => x.d === d); }
  pk.forEach(x => x.tw.click());
}
// **SW 줄 (스타웍스 전용 주석 줄 — CalculiX 는 주석으로 넘김): [이름, 'KEY=값, …']
function swLines(text) { const o = []; String(text).split(/\r?\n/).forEach(l => { const m = /^\*\*SW\s+([A-Za-z]+)\s*,?\s*(.*)$/.exec(l.trim()); if (m) o.push([m[1].toUpperCase(), m[2]]); }); return o; }
const swGet = (kw, key) => { const r = IMP && IMP.sw && IMP.sw.find(x => x[0] === kw); if (!r) return null; const m = new RegExp('(?:^|,)\\s*' + key + '\\s*=\\s*([^,]*)', 'i').exec(r[1]); return m ? m[1].trim() : null; };
const solverName = k => (k === 'ccx' ? 'CalculiX' : 'SWX-FE (' + T('포트란', 'Fortran') + ')');
function femExtraRows(ul) {
  { const s0 = st(), f0 = s0 && s0.ext && s0.ext.fem; if (f0) SH = f0.native === false ? null : f0; }   // 첫 상태가 hook 전에 왔어도 읽음
  if (swGet('CTOA', 'ANGLE') != null) { const [li, r] = rowEl('k-femi', 'Crack Growth.1', '↯', false, 'crack', `CTOA ${swGet('CTOA', 'ANGLE')}° · d ${swGet('CTOA', 'DIST') || '?'} mm · ${T('경로', 'path')} ${swGet('CTOA', 'NSET') || '?'} · ${T('절점 풀기', 'release')} ${swGet('CTOA', 'RELEASE') || 1}${T('단계', ' steps')}`);
    r.title = T('균열 끝 뒤 d 에서 잰 벌어짐 각이 한계각에 닿으면 경로의 다음 절점을 풂', 'Release the next path node when the opening angle at distance d reaches the limit'); ul.append(li); }
  if (GROW && (GROW.grow || GROW.pv)) { const g = GROW.grow, r = g && g.rows[GROW.at]; const [li, rr] = rowEl('k-femr', T('균열 진전 결과', 'Crack growth results'), '↯', false, 'growres', g ? `Δa ${f3(r[g.cols.indexOf('da')])} mm · P ${f3(r[g.cols.indexOf('p')])} N` : esc(GROW.pv.name));
    rr.title = T('두 번 누르면 그래프 창', 'Double-click for the charts'); rr.ondblclick = e => { e.stopPropagation(); growDlg(); }; ul.append(li); }
  const cur = (SH && SH.solver) || MODEL.solver || 'swx';
  { const [li, r] = rowEl('k-femi', 'Solver', '⚙', false, 'solver', SH ? solverName(cur) + (SH.solvers && !SH.solvers.ccx ? T(' · CalculiX 없음', ' · no CalculiX') : '') : phys() === 'thermal' ? T('swtherm (브라우저 Rust, 정상 열전달)', 'swtherm (browser Rust, steady heat)') : T('PC 설치판에서 풀기', 'solve in the PC app'));
    r.title = T('두 번 누르면 솔버 바꾸기', 'Double-click to switch solver'); r.ondblclick = e => { e.stopPropagation(); ACT.fem_solver(); }; ul.append(li); }
  const run = SH && SH.run; if (run) { const [li, r] = rowEl('k-femr', T('풀이: ', 'Run: ') + esc(run.status), '▶', false, 'run', esc(run.dir || ''));
    r.title = (run.log || []).join('\n'); r.ondblclick = e => { e.stopPropagation(); tell(T('결과 폴더: ', 'Result folder: ') + run.dir + T(' — [결과 불러오기]로 결과 파일을 여십시오', ' — open the result file with Load Results')); }; ul.append(li); }
}
function femShellState(s) {
  const f = s && s.ext && s.ext.fem; if (!f) return; SH = f.native === false ? null : f; paintTop();
  if (f.pending && !PEND && isProd()) { PEND = true;
    try { if (!FEM_ON) enterFem(); importInp(f.pending.name, f.pending.text); tell(T('해석 입력을 열었습니다: ', 'Opened solver input: ') + f.pending.name); } catch (e) { tell(T('.inp 를 읽지 못했습니다: ', 'Cannot read .inp: ') + e.message); }
    try { SW.send({ t: 'fem', op: 'taken' }); } catch (e) { } }
  const sig = f.run ? f.run.status + '|' + (f.run.log || []).join('|') : ''; if (sig !== RUNSIG) { RUNSIG = sig; if (FEM_ON && !treeBusy) redrawTree(); }
  const running = f.run && f.run.status === 'running';
  if (running && !POLL) POLL = setInterval(() => { try { SW.send({ t: 'fem', op: 'poll' }); } catch (e) { } }, 2000);
  if (!running && POLL) { clearInterval(POLL); POLL = 0; }
}
/* 웹(브라우저)판: 솔버 프로그램을 돌릴 수 없음 → 이유와 다음 할 일을 창으로, 입력 파일은 바로 내려받기 — 대표님 12/15 "솔빙이 안 됨" */
/* ───── 해석 실행 위치 (123번 기획서, 대표님 12/16 "무료 배포판 — 각자 자기 계정으로") ─────
   대표님 12/16 카드 「빼기」: 브라우저 안 Rust 솔버(femsolve)는 뺌 — 계산은 수식을 눈으로 관리하는 포트란으로만, 분산도 포트란. pc = 내 PC(VS Code·설치판), cloud = 내 클라우드(사용자가 올린 솔버 주소·키), ai = 내 AI 계정(준비 중).
   키·주소는 이 브라우저(localStorage)에만 두고 어디로도 보내지 않음. */
const RUNKEY = LSKEY + 'run', CLOUDKEY = LSKEY + 'cloud';
/* 휴대폰·태블릿(손가락 화면) = VS Code 없음 → 서버(내 클라우드)에서 풂 (대표님 12/16) */
const isMobile = () => { try { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch (e) { return false; } };
/* 솔버 = Rust femsolve 하나 (대표님 12/16 12:50 KST "Rust 로 가자 — 리눅스든 ARM 이든"): web = 브라우저 안 · pc = 같은 Rust 를 내 PC(VS Code) · cloud = 같은 Rust 를 서버.
   PC·노트북 기본 web, 휴대폰·태블릿 기본 cloud(대표님 12:20 "태블릿·휴대폰은 서버에서"), 휴대폰에서 pc 를 고르면 cloud */
const runWhere = () => { const v = localStorage.getItem(RUNKEY); const m = isMobile(); if (!v) return m ? 'cloud' : 'web'; return m && v === 'pc' ? 'cloud' : (RUNS[v] ? v : 'web'); };
const RUNS = { web: ['브라우저 안 (Rust)', 'In the browser (Rust)'], pc: ['내 PC (VS Code)', 'My PC (VS Code)'], cloud: ['내 클라우드', 'My cloud'], ai: ['내 AI 계정', 'My AI account'] };
const sayBox = (t, x) => (window.notice ? notice(t, x) : tell(String(x).replace(/\n+/g, ' ')));
async function solveWeb(run, opt) {
  run = run || runWhere(); let inp, why = ''; const modal = opt && opt.modal; if (!modal && (MODEL.type === 'modal' || MODEL.type === 'frf')) MODEL.type = 'static';
  const solid = MODEL.parts.some(p => MESH.has(p.comp));
  if (!solid && !IMP) why = T('풀 모델이 없습니다 — 파트를 넣어 [격자 생성]을 하거나 해석 입력(.inp) 폴더를 여십시오', 'Nothing to solve — mesh a part or open an .inp folder');
  else if (!modal && solid && !MODEL.bcs.length && !MODEL.cps.length && !(MX(), MODEL.nbcs.length)) why = T('구속·하중이 하나도 없습니다 — 고정·변위·힘을 먼저 넣으십시오', 'No restraints or loads yet');
  if (!why) { try { if (await checkStale()) return; inp = solveInput(); if (modal) inp = { name: inp.name.replace(/\.inp$/i, '') + '_modal.inp', text: toModalInp(inp.text, modal, opt.harm) }; } catch (e) { why = String(e.message || e); } }
  if (why) return sayBox(T('풀기', 'Solve'), why);
  const qw = qualWarn(); if (qw) tell('⚠ ' + qw);
  if (run === 'cloud' && !(() => { try { return JSON.parse(localStorage.getItem(CLOUDKEY) || '{}').url; } catch (e) { return ''; } })()) { runDlg(); return sayBox(T('풀기 — 내 클라우드', 'Solve — My cloud'), T('휴대폰·태블릿은 서버(내 클라우드)에서 풉니다. 열린 창에서 「내 클라우드」 주소와 키를 넣고 [풀기]를 다시 누르십시오. 키는 이 기기 브라우저에만 저장됩니다.', 'Phones and tablets solve on a server (My cloud). Enter the cloud address and key in the window, then press Solve again. The key stays in this browser.')); }
  const PC = run === 'pc' && window.SWCode && SWCode.canPc && SWCode.canPc();   // VS Code 확장 0.1.6+ 안: 같은 Rust 솔버(femsolve)를 내 PC 에서 (12/16 대표님 Rust 방침)
  if (PC) { const t0 = performance.now(); busy(true, T('내 PC Rust 솔버 …', 'PC Rust solver …'));
    let o; try { o = await SWCode.pcSolve(inp, t => tell(t)); } catch (e) { o = { err: String(e.message || e) }; } finally { busy(false); }
    if (o.err) { await dl(inp.name, inp.text); return sayBox(T('풀기 실패 — 내 PC', 'Solve failed — My PC'), o.err + T(`\n\n해석 입력을 내려받았습니다: ${inp.name}`, `\n\nThe input was downloaded: ${inp.name}`)); }
    let J = {}; try { J = JSON.parse(o.json || '{}'); } catch (e) { } LASTJ = J;
    const base = inp.name.replace(/\.inp$/i, ''); LASTFRD = o.frd; await loadFolder([{ name: base + '.frd', path: 'My_PC/' + base + '.frd', text: o.frd }], true);
    tell(T(`내 PC 에서 풀었습니다 — ${((performance.now() - t0) / 1000).toFixed(1)} 초`, `Solved on my PC in ${((performance.now() - t0) / 1000).toFixed(1)} s`) + (J.eq ? T(` · 자유도 ${fmtN(J.eq)}`, ` · ${fmtN(J.eq)} DOF`) : '') + (J.solver ? ' · ' + J.solver : '') + (qw ? ' · ⚠ ' + qw : ''));
    if (qw) J.meshWarn = qw; return J; }
  if (run === 'pc') { await dl(inp.name, inp.text); return sayBox(T('풀기 — 내 PC', 'Solve — My PC'), T(`해석 입력을 내려받았습니다: ${inp.name}\n· VS Code(스타캐드 크래프트 확장) 안에서 열면 같은 Rust 솔버가 내 PC 에서 바로 풉니다\n· 지금 여기서 풀려면 [해석 옵션·솔버 설정] → 「브라우저 안 (Rust)」`, `Downloaded the input: ${inp.name}\n· Inside VS Code (StarCAD Craft extension) the same Rust solver runs on your PC\n· To solve here: Options & Solver → In the browser (Rust)`)); }
  if (0) { return sayBox(T('풀기 — 포트란 솔버', 'Solve — Fortran solver'), T(`해석은 포트란 솔버로 풉니다. 해석 입력을 내려받았습니다: ${inp.name}\n· 내 PC: VS Code(스타캐드 크래프트 확장)에서 이 파일을 열고 [풀기] → 결과 폴더를 [결과 폴더 열기]\n· 휴대폰·태블릿: 서버(「내 클라우드」, 내 계정에 올린 포트란 솔버)에서 자동으로 풂\n· 솔버: ${SOLVERS[MODEL.solver || 'ccx'][0]}`, `Solved by the Fortran solver. Input downloaded: ${inp.name}. Run it in VS Code (extension) on your PC, or set My Cloud in Options & Solver.`)); }
  if (run === 'ai') return sayBox(T('풀기 — 내 AI 계정', 'Solve — My AI account'), T('AI 계정(Claude·GPT)으로 풀기는 아직 시험 중입니다. 지금은 「내 PC (VS Code)」나 「내 클라우드」를 쓰십시오.', 'Solving with an AI account is being tested. Use My PC (VS Code) or My cloud for now.'));
  const base = inp.name.replace(/\.inp$/i, ''); const t0 = performance.now();
  const tick = setInterval(() => busy(true, T(`${RUNS[run][0]}에서 푸는 중 … ${((performance.now() - t0) / 1000).toFixed(0)} 초`, `Solving ${RUNS[run][1].toLowerCase()} … ${((performance.now() - t0) / 1000).toFixed(0)} s`)), 500);
  // 12/27 186번: 해석 진행 창(기본 켜짐) — 조건·과정·AI 작업 기록. 비선형은 증분마다 3D 변형까지
  const PN = (PHYS().find(x => x[0] === phys()) || [])[1] || phys(), LJ = window.SWLive ? SWLive.femBegin({ title: (PROD || 'Product1').replace(/\.[^.]*$/, '') + ' · ' + PN, inp: inp.text, solver: run === 'cloud' ? T('내 클라우드', 'My cloud') : ({ nonlinear: 'swnl (Rust, MOD-013)', thermal: 'swtherm (Rust, MOD-011)' })[phys()] || 'femsolve (Rust)',
    xy: phys() === 'nonlinear' ? { title: ['내부 에너지 – 시간', 'Internal energy – time'], sub: ['증분이 수렴할 때마다', 'per converged increment'], x: ['시간', 'time'], y: ['N·mm', 'N·mm'] } : null }) : null; if (LJ) { LJ.phys = phys(); LJ.physName = PN; try { LJ.shot0 = snap(); } catch (e) { } LJ.log(inp.name); }
  let out; try { out = run === 'cloud' ? await solveCloud(inp) : (phys() === 'nonlinear' && window.SWFemNL) ? await SWFemNL.solve(inp, LJ) : phys() === 'thermal' ? await solveHeat(inp) : await solveBrowser(inp); } catch (e) { out = { err: String(e.message || e) }; } finally { clearInterval(tick); busy(false); }
  if (out.err) { if (LJ) LJ.fail(out.err); return sayBox(T('풀기 실패', 'Solve failed'), out.err); }
  let J = {}; try { J = JSON.parse(out.json || '{}'); } catch (e) { }
  if (LJ) LJ.json = J; if (phys() === 'nonlinear' && optGet().nlgeom && !DEF) DEF = 1;   // 큰 변형 결과는 실제 크기로 변형해 보임
  LASTJ = J;
  LASTFRD = out.frd; await loadFolder([{ name: base + '.frd', path: RUNS[run][1].replace(/\W+/g, '_') + '/' + base + '.frd', text: out.frd }], true);
  if (LJ) { const mx = k => { const i = RES ? RES.cols.indexOf(k) : -1; let b = -Infinity; if (i >= 0) RES.rows.forEach(r => { if (r[i] > b) b = r[i]; }); return isFinite(b) ? b : null; }, sm = mx('mises'), tm = mx('temp'); LJ.values = () => [[T('자유도', 'DOF'), J.eq ? fmtN(J.eq) : '–'], ...(sm != null ? [[T('최대 응력', 'Max stress'), f3(sm) + ' MPa']] : []), ...(tm != null ? [[T('최고 온도', 'Max temp.'), f3(tm) + ' °C']] : []), ...(J.iter ? [[T('반복', 'Iterations'), J.iter]] : []), ...((J.freq || []).slice(0, 3).map((q, i) => [`${i + 1}${T('차', '. mode')}`, (+q).toPrecision(5) + ' Hz']))]; (J.warn || []).forEach(w => LJ.log(T('주의: ', 'note: ') + w)); LJ.done(T('풀이 끝', 'solved')); }
  const rf = (J.rf || []).map(r => (r.node ? 'RP ' + r.node : r.set) + ' RF ' + r.rf.map(v => (+v).toFixed(1)).join(', ') + ' N').join(' · ');
  tell(T(`${RUNS[run][0]}에서 풀었습니다 — ${((performance.now() - t0) / 1000).toFixed(1)} 초`, `Solved ${RUNS[run][1].toLowerCase()} in ${((performance.now() - t0) / 1000).toFixed(1)} s`) + (J.eq ? T(` · 자유도 ${fmtN(J.eq)} · 반복 ${J.iter}회`, ` · ${fmtN(J.eq)} DOF · ${J.iter} iterations`) : '') + (out.mem ? ` · ${(out.mem / 1048576).toFixed(0)} MB` : '') + (qw ? ' · ⚠ ' + qw : '') + (rf ? ' · ' + rf : '') + (J.tmax != null ? T(` · 온도 ${f3(J.tmin)} ~ ${f3(J.tmax)} °C · 들어간 열 ${f3(J.qin_W)} W`, ` · temperature ${f3(J.tmin)} ~ ${f3(J.tmax)} °C · heat in ${f3(J.qin_W)} W`) : '') + ((J.warn || []).length ? ' · ' + T('주의: ', 'note: ') + J.warn.join(' / ') : '') + (J.freq ? ' · ' + T('고유 진동수 ', 'natural frequencies ') + J.freq.map(f => (+f).toPrecision(5)).join(', ') + ' Hz' + (J.sturm === 0 ? T(' (스텀 검사 불일치 — 모드 수를 늘리십시오)', ' (Sturm check mismatch — ask for more modes)') : '') : ''));
  if (qw) J.meshWarn = qw;
  return J;
}
/* 정상 열전달 = 브라우저 안 Rust 솔버 swtherm (MOD-011, therm 명령과 같은 wasm). femsolve 에는 열전달 요소(DC3D…)가 없음 — 12/27 */
function solveHeat(inp) {
  return new Promise(res => { let w; try { w = new Worker(new URL(BASE + 'femheat_worker.js' + VERQ, location.href).href); } catch (e) { return res({ err: T('이 브라우저는 일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message }); }
    w.onmessage = e => { w.terminate(); res(e.data); }; w.onerror = e => { w.terminate(); res({ err: T('브라우저 메모리가 모자라거나 일꾼이 멈췄습니다 — 격자를 줄이십시오', 'Browser ran out of memory or the worker stopped — use a coarser mesh') + (e.message ? ' (' + e.message + ')' : '') }); };
    w.postMessage({ wasm: new URL(BASE + 'swtherm.wasm' + VERQ, location.href).href, text: inp.text, ko: T(1, 0) === 1 }); });
}
/* 브라우저 안 Rust 솔버 (femsolve.wasm, Web Worker — 끝나면 닫음) */
function solveBrowser(inp) {
  return new Promise(res => { let w; try { w = new Worker(new URL(BASE + 'femsolve_worker.js' + VERQ, location.href).href); } catch (e) { return res({ err: T('이 브라우저는 일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message }); }
    w.onmessage = e => { w.terminate(); res(e.data); }; w.onerror = e => { w.terminate(); res({ err: T('브라우저 메모리가 모자라거나 일꾼이 멈췄습니다 — 격자를 줄이거나 VS Code·내 클라우드로 푸십시오', 'Browser ran out of memory or the worker stopped — use a coarser mesh, or solve on PC / your cloud') + (e.message ? ' (' + e.message + ')' : '') }); };
    w.postMessage({ wasm: new URL(BASE + 'femsolve.wasm' + VERQ, location.href).href, text: inp.text }); });
}
/* 내 클라우드: POST <주소>/solve, 본문 = .inp 글, 머리 Authorization: Bearer <키>, X-Solver: ccx|swx → 답 = .frd 글 (안내서 cad-shell/fem/cloud/README.md) */
async function solveCloud(inp) {
  let c = {}; try { c = JSON.parse(localStorage.getItem(CLOUDKEY) || '{}'); } catch (e) { }
  if (!c.url) return { err: T('내 클라우드 주소가 없습니다 — [솔버] 단추에서 주소와 키를 넣으십시오', 'No cloud address — set it with the Solver button') };
  const r = await fetch(c.url.replace(/\/+$/, '') + '/solve', { method: 'POST', headers: { 'Content-Type': 'text/plain', 'Authorization': 'Bearer ' + (c.key || ''), 'X-Solver': MODEL.solver || 'ccx' }, body: inp.text });
  const t = await r.text(); if (!r.ok) return { err: T('클라우드 답: ', 'Cloud answered: ') + r.status + ' ' + t.slice(0, 300) };
  return { frd: t, json: r.headers.get('X-Result-Json') || '{}' };
}
function runDlg() {
  let c = {}; try { c = JSON.parse(localStorage.getItem(CLOUDKEY) || '{}'); } catch (e) { }
  const cur = runWhere(), opt = k => `<label style="display:block;margin:3px 0"><input type=radio name=femrun value=${k}${k === cur ? ' checked' : ''}> ${T(...RUNS[k])}</label>`;
  const P = phys(), O = optGet(), ck = (k, l) => `<label><input type=checkbox data-k=${k}${O[k] ? ' checked' : ''}> ${l}</label> `;
  const top = `<p class=nt><b>${T('해석 옵션', 'Analysis options')}</b> — ${esc(physName(P))}</p>` + (P === 'nonlinear' ? ck('nlgeom', T('큰 변형 (NLGEOM)', 'Large deformation (NLGEOM)')) + ck('plastic', T('소성 (소재 σy 사용)', 'Plasticity (uses σy)')) + '<br>' + inp('hard', T('경화 기울기 H ', 'Hardening H '), O.hard, 'MPa', 60) + '<br>' + inp('inc', T('첫 증분 ', 'First increment '), O.inc, '', 55) + inp('incmin', T('최소 ', 'min '), O.incmin, '', 60) + inp('incmax', T('최대 ', 'max '), O.incmax, '', 55) + inp('nmax', T('증분 수 한도 ', 'Max increments '), O.nmax, '', 50)
    : P === 'modal' ? inp('modes', T('모드 수 ', 'Number of modes '), O.modes, '', 50) + `<p class=nt>${T('구속(지점)이 없어도 풉니다 — 강체 모드(0 Hz) 6개가 앞에 나옵니다', 'Solves without supports too — 6 rigid-body modes (0 Hz) come first')}</p>`
    : P === 'frf' ? inp('modes', T('모드 수 ', 'Number of modes '), O.modes, '', 50) + '<br>' + inp('fmin', T('주파수 최소 ', 'Frequency min '), O.fmin, 'Hz', 70) + inp('fmax', T('최대 ', 'max '), O.fmax, 'Hz', 70) + inp('points', T('점 수 ', 'Points '), O.points, '', 55) + '<br>' + inp('zeta', T('감쇠비 ζ ', 'Damping ratio ζ '), O.zeta, '', 60)
      + `<br><label>${T('바닥 가속(지지점 흔들기) ', 'Base acceleration ')}<select data-k=base>${[['', T('없음', 'none')], ['x', 'X'], ['y', 'Y'], ['z', 'Z']].map(([v, l]) => `<option value="${v || 'none'}"${(O.base || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label> ` + inp('acc', '', O.acc, 'mm/s²', 70)
      + `<p class=nt>${T('모드 중첩법 (ANSYS Harmonic Response 와 같은 방식). 최대 0 = 자동(가장 높은 모드의 80 %). 가진 = [힘]·[압력] 단추 또는 바닥 가속(9810 mm/s² = 1 G). 풀고 나면 절점을 찍어 응답 그래프를 봅니다', 'Mode superposition (as in ANSYS Harmonic Response). max 0 = auto (80 % of the highest mode). Excitation = Force / Pressure or base acceleration (9810 mm/s² = 1 G). After solving, pick a node to plot its response')}</p>`
    : P === 'thermal' ? `<p class=nt>${T('정상 상태 열전달 (온도 고정·열량·열유속). 소재에 열전도율 k(W/m·K) 필요. 과도(시간)·경화 발열·스프링인은 글 명령 therm (therm help)', 'Steady-state heat transfer. Materials need conductivity k (W/m·K). Transient, cure, spring-in: text command therm (therm help)')}</p>`
    : P === 'em_static' ? `<label>${T('전자기 종류 ', 'EM type ')}<select data-k=emtype>${Object.keys(EMTYPES).map(k => `<option value=${k}${O.emtype === k ? ' selected' : ''}>${T(...EMTYPES[k])}</option>`).join('')}</select></label><p class=nt>${T('브라우저 안 Rust 솔버 swem (라이브러리 MOD-007, 3D 사면체). 조건 = [전위 고정], 소재 = εr·σe·μr·Br. 자석은 공기 상자(부품 크기 ~10배)를 함께 격자로. 글 명령: em help', 'In-browser Rust solver swem (library MOD-007, 3D tetra). Condition = Fixed Potential; material = εr·σe·μr·Br. Magnets need an air box ~10x. Text: em help')}</p>`
    : `<p class=nt>${T('선형 정적 — 따로 고를 옵션 없음 (요소 차수는 [격자 크기])', 'Linear static — no options (element order: Mesh Size)')}</p>`);
  const b = dlg(T('해석 옵션·솔버 설정', 'Analysis Options & Solver'), top + `<hr><p class=nt><b>${T('실행 위치', 'Where to solve')}</b> — ${T('모두 같은 Rust 솔버', 'the same Rust solver everywhere')}</p>${opt('web')}<p class=nt>${T('설치 없음 · 선형 정적·진동·축대칭 · 큰 격자는 PC·서버', 'No install · linear static, modal, axisymmetric · big meshes: PC or server')}</p>${opt('pc')}<p class=nt>${T('VS Code(스타캐드 크래프트 확장) 안 — 브라우저 메모리 한계 없음', 'Inside VS Code (StarCAD Craft extension) — no browser memory limit')}</p>${opt('cloud')}<p class=nt>${T('내 클라우드 계정에 올린 솔버', 'Solver you deployed on your own cloud')}</p>
    <div class=row><span>${T('주소', 'URL')}</span><input data-k=url value="${(c.url || '').replace(/"/g, '&quot;')}" placeholder="https://…run.app" style="width:15em"></div><div class=row><span>${T('키', 'Key')}</span><input data-k=key type=password value="${(c.key || '').replace(/"/g, '&quot;')}" style="width:15em"></div>
    ${opt('ai')}<p class=nt>${T('Claude·GPT 키 (시험 중)', 'Claude/GPT key (testing)')}</p>
    <div class=row><span>${T('.inp 솔버', '.inp solver')}</span><select data-k=sv><option value=swx${MODEL.solver === 'swx' ? ' selected' : ''}>${T('SWX-FE 자체 포트란 (수식 관리 · 2D)', 'SWX-FE own Fortran (2D)')}</option><option value=ccx${(MODEL.solver || 'ccx') === 'ccx' ? ' selected' : ''}>${T('CalculiX (포트란·C 오픈 소스 · 3D·비선형·열)', 'CalculiX (Fortran/C open source · 3D, nonlinear, heat)')}</option></select></div>
    <p class=nt>${T('키·주소는 이 브라우저에만 저장됩니다.', 'Key and URL stay in this browser only.')}</p>`, b => {
    const o = {}; ['nlgeom', 'plastic'].forEach(k => { const e = b.querySelector('[data-k=' + k + ']'); if (e) o[k] = e.checked; }); ['hard', 'inc', 'incmin', 'incmax', 'nmax', 'modes', 'emtype', 'fmin', 'fmax', 'points', 'zeta', 'base', 'acc'].forEach(k => { const e = b.querySelector('[data-k=' + k + ']'); if (e && e.value !== '') o[k] = e.value; }); try { optSet(o); } catch (e) { tell(e.message); return false; }
    const v = (b.querySelector('input[name=femrun]:checked') || {}).value || 'pc'; localStorage.setItem(RUNKEY, v);
    localStorage.setItem(CLOUDKEY, JSON.stringify({ url: b.querySelector('[data-k=url]').value.trim(), key: b.querySelector('[data-k=key]').value.trim() }));
    const sv = b.querySelector('[data-k=sv]').value; if (sv !== MODEL.solver) { MODEL.solver = sv; saveLS(); if (SH) SW.send({ t: 'fem', op: 'solver', name: sv }); }
    redrawTree(); tell(T('해석 실행 위치: ', 'Solve on: ') + T(...RUNS[v]));
  });
  return b;
}
ACT.fem_solver = () => (phys() === 'flow' && window.SWFlow ? (() => { try { return SWFlow.open('option'); } catch (e) { return SWFlow.open('step'); } })() : runDlg());
/* 해석 옵션 (MODEL.opt) — 창·글 명령(analysis option …) 공통 */
const OPT0 = { nlgeom: true, plastic: true, hard: 0, inc: 0.1, incmin: 1e-5, incmax: 0.25, nmax: 100, modes: 10, emtype: 'electrostatic', conformal: 0, air: 0, airh: 0, fmin: 0, fmax: 0, points: 200, zeta: 0.02, base: '', acc: 9810 };
const EMTYPES = { electrostatic: ['정전기 (εr)', 'Electrostatic (εr)'], current: ['통전 — 직류 전류 (σe)', 'DC current (σe)'], magnetostatic: ['정자기 — 영구 자석 (μr, Br)', 'Magnetostatic (μr, Br)'] };
function optGet() { const o = Object.assign({}, OPT0, MODEL.opt || {}); if (MODEL.modal && +MODEL.modal.n) o.modes = +MODEL.modal.n; return o; }
function optSet(o) { const c = Object.assign({}, OPT0, MODEL.opt || {}), B = v => v === true || /^(1|on|yes|true|켬|예)$/i.test(String(v));
  Object.keys(o || {}).forEach(k0 => { const v = o[k0], k = k0 === 'inc0' || k0 === 'first' ? 'inc' : k0; if (k === 'nlgeom' || k === 'plastic') c[k] = B(v); else if (k === 'conformal' || k === '맞물림') c.conformal = B(v) ? 1 : 0;
    else if (k === 'emtype') { const e = String(v).toLowerCase(), m = { es: 'electrostatic', electro: 'electrostatic', '정전기': 'electrostatic', dc: 'current', '통전': 'current', mag: 'magnetostatic', magnet: 'magnetostatic', '정자기': 'magnetostatic' }[e] || e; if (!EMTYPES[m]) throw new Error('emtype = electrostatic | current | magnetostatic'); c.emtype = m; }
    else if (k === 'base') { const e = String(v).toLowerCase(); if (!/^(x|y|z|none|off|0|없음|)$/.test(e)) throw new Error('base = x | y | z | none'); c.base = /^[xyz]$/.test(e) ? e : ''; }
    else if (k === 'zeta') { let n = +v; if (!isFinite(n) || n < 0) throw new Error('zeta = ' + v); if (n >= 1) n /= 100; c.zeta = n; }
    else if (k in OPT0) { const n = +v; if (!isFinite(n) || n < 0) throw new Error(k + ' = ' + v); c[k] = k === 'nmax' || k === 'modes' ? Math.max(1, Math.round(n)) : k === 'points' ? Math.max(2, Math.min(5000, Math.round(n))) : n; }
    else throw new Error(T('모르는 옵션: ', 'unknown option: ') + k + ' (nlgeom plastic hard inc incmin incmax nmax modes emtype conformal air airh fmin fmax points zeta base acc)'); });
  if (!(c.inc > 0 && c.incmax > 0 && c.inc <= 1 && c.incmax <= 1)) throw new Error(T('증분은 0 보다 크고 1 이하', 'increments must be in (0, 1]'));
  MODEL.opt = c; MODEL.modal = Object.assign({}, MODEL.modal || {}, { n: c.modes }); saveLS(); redrawTree(); return c; }
const optText = () => { const o = optGet(), P = phys(); return P === 'nonlinear' ? `NLGEOM ${o.nlgeom ? 'on' : 'off'} · ${T('소성', 'plastic')} ${o.plastic ? 'on' : 'off'}${o.hard ? ' H ' + o.hard : ''} · inc ${o.inc}/${o.incmin}/${o.incmax} ×${o.nmax}` : P === 'modal' ? T('모드 ', 'modes ') + o.modes : P === 'frf' ? T('모드 ', 'modes ') + o.modes + ` · ${o.fmin || 0}~${o.fmax || T('자동', 'auto')} Hz · ζ ${o.zeta}${o.base ? ' · ' + T('바닥 가속 ', 'base ') + o.base.toUpperCase() : ''}` : P === 'em_static' ? T(...EMTYPES[o.emtype] || EMTYPES.electrostatic).replace(/ \(.*/, '') : ''; };   // 해석 실행 위치 창 (예전 솔버 바꾸기는 창 안 「.inp 솔버」로)
function solveInput() {   // 165번: 여러 스텝 계획(step 명령)이 있으면 정적·비선형 .inp 를 *STEP 여러 개로 펼침 (ext/fem/femstep.js)
  const r = solveInput0(), P = phys(); let t = r.text; if (window.SWFemStep && SWFemStep.active() && (P === 'static' || P === 'nonlinear')) t = SWFemStep.apply(t); if (P === 'nonlinear' && window.SWFemNL) t = SWFemNL.post(t); return t === r.text ? r : { ...r, name: r.name, text: t }; }   // 167번: 스텝 안 강체 움직임(**SW RIGID MOVE)
function solveInput0() {   // → {name, text} (읽은 .inp 그대로 또는 고친 것, 아니면 CAD 정의로 만든 것)
  if (IMP && IMP.fmt === 'k' && !MODEL.parts.some(p => MESH.has(p.comp))) throw new Error(T('LS-DYNA .k 는 이 화면의 솔버(정적·진동·열)로 풀지 않습니다 — 성형 솔버(LS-DYNA·swform)로 푸십시오 (154번)', 'LS-DYNA .k is not solved by this solver — use LS-DYNA or swform'));
  if (IMP && IMP.text && !MODEL.parts.some(p => MESH.has(p.comp))) return { name: IMP.name.split('/').pop(), text: impChanged() ? impExportText() : (IMP.lines ? IMP.lines.join('\n') : IMP.text) };
  return { name: (PROD || 'Product1').replace(/\.[^.]*$/, '') + '_' + MODEL.name.replace(/\W+/g, '') + '.inp', text: buildInp().text };
}
/* 전자기장 풀기: MOD-007 swx_em 입력을 내려받고 PC(VS Code)·AI 가 포트란으로 풂 (결과 result.vtk) */
/* 전자기장 = 브라우저 안 Rust 솔버 swem (cae-library MOD-007 swx_em 의 Rust 판 0.2.0, 포트란과 같은 값 — 대표님 12/25 "전자기장 해석도 가능해야"). 휴대폰·PC·VS Code 모두 같은 wasm */
let EMSUM = null, LASTEM = null;
function solveEmBrowser(text) {
  return new Promise(res => { let w; try { w = new Worker(new URL(BASE + 'emsolve_worker.js' + VERQ, location.href).href); } catch (e) { return res({ err: T('이 브라우저는 일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message }); }
    w.onmessage = e => { w.terminate(); res(e.data); }; w.onerror = e => { w.terminate(); res({ err: T('브라우저 메모리가 모자라거나 일꾼이 멈췄습니다 — 격자를 줄이십시오', 'Browser ran out of memory or the worker stopped — use a coarser mesh') + (e.message ? ' (' + e.message + ')' : '') }); };
    w.postMessage({ wasm: new URL(BASE + 'emsolve.wasm' + VERQ, location.href).href, text }); });
}
const EMU = { capacitance: ['정전 용량', 'capacitance'], energy: ['에너지', 'energy'], resistance: ['저항', 'resistance'], joule_power: ['줄열', 'Joule power'], max_E: ['최대 |E|', 'max |E|'], max_D: ['최대 |D|', 'max |D|'], max_J: ['최대 |J|', 'max |J|'], max_B: ['최대 |B|', 'max |B|'], max_H: ['최대 |H|', 'max |H|'] };
const EMALIAS = { max_E: 'emax', max_D: 'dmax', max_J: 'jmax', max_B: 'bmax', max_H: 'hmax' };   // get summary·get cap|res|energy|bmax (femcmd.js) — 값은 숫자(SI 단위: F·Ω·J·W·T·A/m·V/m·N)
function emSummary(J) { const o = {}; Object.entries((J && J.summary) || {}).forEach(([k, x]) => { if (k === 'nodes' || k === 'elements') return; o[k] = +x.v; if (EMALIAS[k]) o[EMALIAS[k]] = o[k]; }); return o; }
const g5 = v => (Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? (+v).toExponential(4) : String(+(+v).toPrecision(6)));
function emText(J, sec) { const S = (J && J.summary) || {}, L = [];
  Object.keys(EMU).forEach(k => { if (S[k]) L.push(T(EMU[k][0], EMU[k][1]) + ' ' + g5(S[k].v) + ' ' + S[k].u); });
  Object.keys(S).filter(k => /^force_/.test(k) && /_x$/.test(k)).forEach(k => { const b = k.slice(0, -2), nm = b.slice(6); L.push(T('흡착력 ', 'force ') + nm + ' [' + ['x', 'y', 'z'].map(a => g5((S[b + '_' + a] || {}).v || 0)).join(', ') + '] N'); });
  Object.keys(S).filter(k => /^mean_B_/.test(k)).forEach(k => L.push(T('평균 |B| ', 'mean |B| ') + k.slice(7) + ' ' + g5(S[k].v) + ' T'));
  return T(`전자기장 풀었습니다 (브라우저 Rust swem, ${J.type}) — ${sec != null ? sec.toFixed(1) + ' 초 · ' : ''}절점 ${fmtN(J.nodes)} · 요소 ${fmtN(J.elems)} · PCG ${J.pcg}회${J.picard > 1 ? ' · B-H 반복 ' + J.picard + '회' : ''}${J.neg ? ' · 뒤집힌 사면체 ' + J.neg + '개(값에는 영향 없음)' : ''}\n`, `EM solved (browser Rust swem, ${J.type}) — ${sec != null ? sec.toFixed(1) + ' s · ' : ''}${fmtN(J.nodes)} nodes · ${fmtN(J.elems)} elements · PCG ${J.pcg}${J.picard > 1 ? ' · B-H iterations ' + J.picard : ''}\n`) + L.join('\n'); }
async function emSolve() { let inp; try { if (await checkStale()) return; inp = solveInput(); } catch (e) { return sayBox(T('풀기 — 전자기장', 'Solve — EM'), String(e.message || e)); }
  const base = inp.name.replace(/\.inp$/i, '') + '_em', t0 = performance.now();
  const tick = setInterval(() => busy(true, T(`전자기장 푸는 중 (브라우저 Rust) … ${((performance.now() - t0) / 1000).toFixed(0)} 초`, `Solving EM (browser Rust) … ${((performance.now() - t0) / 1000).toFixed(0)} s`)), 500);
  let out; try { out = await solveEmBrowser(inp.text); } catch (e) { out = { err: String(e.message || e) }; } finally { clearInterval(tick); busy(false); }
  if (out.err) return sayBox(T('풀기 실패 — 전자기장', 'Solve failed — EM'), out.err);
  const F = out.files || {}; let J = {}; try { J = JSON.parse(F['result.json'] || '{}'); } catch (e) { }
  LASTEM = { base, files: F, inp: inp.text, log: out.log || '' }; EMSUM = emSummary(J);
  await loadFolder([{ name: base + '.frd', path: 'In_the_browser/' + base + '.frd', text: F['result.frd'] }], true);
  if (RES) RES.summary = EMSUM;
  const txt = emText(J, (performance.now() - t0) / 1000); tell(txt.replace(/\n/g, ' · ')); J.text = txt; return J; }
/* 결과 파일 내려받기: what = all | frd | vtk | csv | inp | log */
async function emSave(what) { if (!LASTEM) throw new Error(T('전자기장 결과가 없습니다 — 먼저 풀기', 'no EM result — solve first')); const w = String(what || 'all').toLowerCase(), F = LASTEM.files, out = [];
  const put = async (n, t) => { await dl(LASTEM.base + '_' + n, t); out.push(LASTEM.base + '_' + n); };
  if (w === 'all' || w === 'inp') await put('input.inp', LASTEM.inp);
  for (const n of ['summary.csv', 'result.frd', 'result.vtk', 'nodes.csv']) if (w === 'all' || n.endsWith('.' + w) || (w === 'csv' && /csv$/.test(n))) await put(n, F[n]);
  if (w === 'all' || w === 'log') await put('swem.log', LASTEM.log);
  return out; }
ACT.fem_solve = () => {
  const run = runWhere(), P = phys();
  if (P === 'thermal' && run !== 'cloud') return solveWeb('web');   // 열전달은 내 PC 솔버(femsolve)에 요소가 없어 브라우저 swtherm 으로
  if (P === 'modal') return modalRun(optGet().modes);
  if (P === 'frf') return harmRun();
  if (P === 'em_static') return emSolve();
  if (0) return sayBox(T('풀기 — 전자기장', 'Solve — EM'), T('전자기장(정전기·통전·정자기)은 AI 가 라이브러리 MOD-007 swx_em 으로 풉니다.\n왼쪽 글 명령 창에 「전자기장 해석 — 무엇을(코일·자석·전극), 재질, 전류·전압」을 적어 주십시오.', 'EM is solved by the AI with library MOD-007 swx_em. Describe the problem in the command window.'));
  if (P === 'flow' && window.SWFlow) return SWFlow.open('solve');
  if (!SH || run !== 'pc') return solveWeb(run);
  let r; try { r = solveInput(); } catch (e) { return tell(T('풀 입력이 없습니다: ', 'Nothing to solve: ') + e.message); }
  SW.send({ t: 'fem', op: 'solve', name: r.name, text: r.text });
};
/* ───── 절점 세트·기준점·세트 커플링·세트 구속/하중·시간 이력 — 대표님 12/15 "노드를 잡아 하중·변위를, 시간–하중/변위/속도 그래프로" (121번 기획서) ───── */
const MX = () => { ['nsets', 'rps', 'scps', 'nbcs', 'amps'].forEach(k => { if (!Array.isArray(MODEL[k])) MODEL[k] = []; }); return MODEL; };
// 세트 절점 = {comp, ids}: 읽은 .inp 격자(IKEY)면 .inp 절점 번호, CAD 격자면 격자 안 자리(0부터)
function setXYZ(comp, id) { const M = MESH.get(comp); if (!M) return null;
  if (comp === IKEY) { const j = M.idx.get(+id); if (j != null) return [M.nodes[j * 3], M.nodes[j * 3 + 1], M.nodes[j * 3 + 2]]; const p = IMP && IMP.all && IMP.all.get(+id); return p ? p.slice() : null; }
  return [M.nodes[id * 3], M.nodes[id * 3 + 1], M.nodes[id * 3 + 2]]; }
const lab2id = (comp, v) => (comp === IKEY ? MESH.get(IKEY).ids[v] : v);           // 겉면 자리 → 세트 번호
const allIds = comp => (comp === IKEY ? [...IMP.all.keys()] : [...Array(MESH.get(comp).nodes.length / 3).keys()]);
/* 번호 입력: "1-10, 25, 40-60:2" */
function parseIds(s) { const o = []; String(s || '').split(/[,\s]+/).forEach(t => { if (!t) return; const m = /^(-?\d+)(?:-(\d+)(?::(\d+))?)?$/.exec(t); if (!m) return; const a = +m[1], b = m[2] != null ? +m[2] : a, st = +(m[3] || 1) || 1; for (let i = a; i <= b; i += st) o.push(i); }); return o; }
function fmtIds(a) { a = [...new Set(a)].sort((x, y) => x - y); const o = []; for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; o.push(j > i + 1 ? `${a[i]}-${a[j]}` : j === i + 1 ? `${a[i]}, ${a[j]}` : `${a[i]}`); i = j + 1; } return o.join(', '); }
/* 좌표 조건: "y<0.01 and x>19", "19<=x<=33", "r>4" (r = 세트 가운데에서 거리 아님 — 원점 XY 거리) */
function condFn(s, tol) { const terms = String(s || '').split(/\s+and\s+|&&|;/i).map(t => t.trim()).filter(Boolean), fs = [];
  for (const t of terms) { let m = /^(-?[\d.e+-]+)\s*(<=|<)\s*([xyzr])\s*(<=|<)\s*(-?[\d.e+-]+)$/i.exec(t);
    if (m) { const lo = +m[1], hi = +m[5], k = m[3].toLowerCase(); fs.push(p => { const v = cv3(p, k); return (m[2] === '<' ? v > lo : v >= lo - tol) && (m[4] === '<' ? v < hi : v <= hi + tol); }); continue; }
    m = /^([xyzr])\s*(<=|>=|==|=|<|>)\s*(-?[\d.e+-]+)$/i.exec(t); if (!m) return null; const k = m[1].toLowerCase(), op = m[2], c = +m[3]; if (!isFinite(c)) return null;
    fs.push(p => { const v = cv3(p, k); return op === '<' ? v < c : op === '>' ? v > c : op === '<=' ? v <= c + tol : op === '>=' ? v >= c - tol : Math.abs(v - c) <= tol; }); }
  return fs.length ? p => fs.every(f => f(p)) : null; }
const cv3 = (p, k) => (k === 'x' ? p[0] : k === 'y' ? p[1] : k === 'z' ? p[2] : Math.hypot(p[0], p[1]));
/* 세트 찾기: 사용자 세트·기준점·읽은 .inp 세트 */
function setList() { MX(); const o = MODEL.nsets.map(s => ({ name: s.name, comp: s.comp, ids: s.ids, user: true })).concat(MODEL.rps.map(r => ({ name: r.name, rp: r, ids: [], user: true })));
  if (IMP && IMP.nsets) IMP.nsets.forEach((ids, nm) => { if (!o.some(x => x.name.toUpperCase() === nm)) o.push({ name: nm, comp: IKEY, ids, inp: true }); }); return o; }
function setLocal(it) { const st = findSet(it.set); if (!st || st.rp) return []; const M = MESH.get(st.comp); if (!M) return []; return st.comp === IKEY ? st.ids.map(id => M.idx.get(+id)).filter(j => j != null) : st.ids.filter(i => i >= 0 && i < M.nodes.length / 3); }
const findSet = nm => setList().find(s => s.name.toUpperCase() === String(nm || '').toUpperCase());
function setPts(s) { if (!s) return []; if (s.rp) return [s.rp.p]; return s.ids.map(id => setXYZ(s.comp, id)).filter(Boolean); }
const AXW = ['X', 'Y', 'Z', T('X축 회전', 'rot X'), T('Y축 회전', 'rot Y'), T('Z축 회전', 'rot Z')];

/* 절점 세트 창: 면·곡면·테두리선·절점 하나·블록 찍기 / 상자 / 번호 / 좌표 조건 */
let NSEDIT = null;
function nsetDlg(s, fresh) {
  MX(); NSEDIT = s; const nM = s.comp != null ? MESH.get(s.comp) : null;
  const modes = [['flat', T('면 (찍은 면과 각도 안)', 'Face (within angle)')], ['smooth', T('곡면 (이웃 꺾임 각도 안 — 원통·구멍 한 번에)', 'Smooth face (neighbour angle)')], ['edge', T('테두리선 (원·구멍 둘레 한 번에)', 'Boundary edge chain (whole circle)')], ['eline', T('테두리 직선 구간', 'Straight edge run')], ['node', T('절점 하나', 'Single node')], ['block', T('블록 (파트·격자 전체)', 'Block (whole part mesh)')], ['box', T('상자 (화면에서 끌기)', 'Box (drag on screen)')]];
  const b = dlg(T('절점 세트 — ', 'Node Set — ') + s.name, `<p class="nt">${T('3D 를 찍어 절점을 고릅니다. 찍기 = 새로, Shift+찍기 = 더하기, Ctrl+찍기 = 빼기. 상자는 끌어서 고릅니다', 'Click the 3D to pick nodes. Click = new, Shift = add, Ctrl = remove. Box: drag')}</p>`
    + inp('name', T('이름 ', 'Name '), s.name, '', 140)
    + `<label>${T('고르기 ', 'Pick ')}<select data-k="mode">${modes.map(([v, l]) => `<option value="${v}"${(s.mode || 'flat') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
    + ` <label>${T('각도 기준 ', 'Angle ')}<input data-k="ang" style="width:44px" value="${s.ang || ''}" placeholder="${ANG0[s.mode || 'flat'] || ''}">°</label>`
    + `<p style="margin:4px 0"><label><input type="checkbox" data-k="cont"${s.cont !== false ? ' checked' : ''}> ${T('연속 고르기 (찍을 때마다 더함, Ctrl = 빼기)', 'Continuous (each click adds, Ctrl removes)')}</label> <button data-b="clr">${T('비우기', 'Clear')}</button></p>`
    + `<p class="cnt"></p><label>${T('절점 번호 (예: 1-10, 25, 40-60:2)', 'Node numbers (e.g. 1-10, 25, 40-60:2)')}</label><textarea data-k="ids" rows="3" style="width:100%;font:11px monospace">${esc(fmtIds(s.ids))}</textarea>`
    + `<label>${T('좌표 조건 ', 'Coordinate filter ')}<input data-k="cond" placeholder="y<0.01 and x>19" style="width:150px"></label> <select data-k="cop"><option value="add">${T('더하기', 'add')}</option><option value="keep">${T('남기기', 'keep only')}</option><option value="del">${T('빼기', 'remove')}</option></select> <button data-b="cond">${T('적용', 'Apply')}</button>`
    + `<p class="nt" style="margin:4px 0">${T('원 맞춤: ', 'Circle fit: ')}<button data-b="half">${T('반쪽만 남기기', 'Keep half')}</button> <select data-k="half"><option>+y</option><option>-y</option><option>+x</option><option>-x</option><option>+z</option><option>-z</option></select> <button data-b="rp">${T('가운데에 기준점(RP) 만들기', 'Make RP at centre')}</button></p>`,
    bx => { s.name = val(bx, 'name') || s.name; s.ids = idsFromBox(bx); if (s.comp == null) s.comp = MESH.has(IKEY) ? IKEY : [...MESH.keys()][0]; if (!s.ids.length) { tell(T('절점을 고르지 않았습니다', 'No nodes picked')); return false; }
      if (fresh && !MODEL.nsets.includes(s)) MODEL.nsets.push(s); NSEDIT = null; saveLS(); redrawTree(); draw(); });
  if (!b) return; const ta = b.querySelector('[data-k=ids]');
  ta.onchange = () => { s.ids = idsFromBox(b); nsCount(); draw(); };
  const an = b.querySelector('[data-k=ang]');
  b.querySelector('[data-k=mode]').onchange = e => { s.mode = e.target.value; an.placeholder = ANG0[s.mode] || ''; };
  an.oninput = () => { const v = +an.value; s.ang = v > 0 && v < 180 ? v : null; };
  b.querySelector('[data-k=cont]').onchange = e => { s.cont = e.target.checked; };
  b.querySelector('[data-b=clr]').onclick = () => { s.ids = []; nsDone(); };
  b.querySelector('[data-b=cond]').onclick = () => { if (s.comp == null) s.comp = MESH.has(IKEY) ? IKEY : [...MESH.keys()][0]; const M = MESH.get(s.comp); if (!M) return; const sz = Math.hypot(M.hi[0] - M.lo[0], M.hi[1] - M.lo[1], M.hi[2] - M.lo[2]) || 1, f = condFn(val(b, 'cond'), sz * 1e-6 + 1e-9); if (!f) return tell(T('조건을 읽지 못했습니다 — 예: y<0.01 and x>19', 'Cannot read the filter — e.g. y<0.01 and x>19'));
    const op = val(b, 'cop'), hitIds = allIds(s.comp).filter(id => { const p = setXYZ(s.comp, id); return p && f(p); }), H = new Set(hitIds);
    s.ids = op === 'add' ? [...new Set([...s.ids, ...hitIds])] : op === 'keep' ? s.ids.filter(i => H.has(i)) : s.ids.filter(i => !H.has(i)); ta.value = fmtIds(s.ids); nsCount(); draw(); };
  b.querySelector('[data-b=half]').onclick = () => { const c = fitSetCircle(s); if (!c) return tell(T('원으로 맞추지 못했습니다 (절점 5개 이상 필요)', 'Circle fit failed (need 5+ nodes)')); const hv = val(b, 'half') || '+y', k = 'xyz'.indexOf(hv[1]), sg = hv[0] === '-' ? -1 : 1;
    s.ids = s.ids.filter(id => { const p = setXYZ(s.comp, id); return p && sg * (p[k] - c.c[k]) > -1e-9 * (1 + c.r); }); ta.value = fmtIds(s.ids); nsCount(); draw(); tell(T(`원 Ø${f3(c.r * 2)} 가운데 (${c.c.map(f3).join(', ')}) — ${hv} 쪽 절점 ${s.ids.length}개`, `Circle Ø${f3(c.r * 2)} — ${s.ids.length} nodes on ${hv}`)); };
  b.querySelector('[data-b=rp]').onclick = () => { const c = fitSetCircle(s); if (!c) return tell(T('원으로 맞추지 못했습니다', 'Circle fit failed')); const r = { id: nid(), name: nextNo(MODEL.rps, 'RP'), p: c.c, from: s.name, d: c.r * 2 }; MODEL.rps.push(r); saveLS(); redrawTree(); draw(); tell(T(`기준점 ${r.name} (${c.c.map(f3).join(', ')}) — 원 Ø${f3(c.r * 2)}. [세트 커플링]으로 묶으십시오`, `${r.name} at the circle centre`)); };
  setTool('fem_nset'); nsCount();
}
function idsFromBox(b) { const ta = b.querySelector('[data-k=ids]'); return ta ? parseIds(ta.value) : []; }
function nsCount() { const e = document.querySelector('.femdlg .cnt'); if (e && NSEDIT) e.textContent = T(`고른 절점 ${NSEDIT.ids.length}개`, `${NSEDIT.ids.length} nodes`) + (NSEDIT.comp === IKEY ? T(' (.inp 번호)', ' (.inp numbers)') : ''); }
function fitSetCircle(s) { const P = setPts(s); if (P.length < 5) return null; const M = { nodes: Float64Array.from(P.flat()) }; return circleFit(M, P.map((_, i) => i)); }
function nsPick(h, shift, ctrl) {
  const s = NSEDIT, M = MESH.get(h.comp); if (s.comp != null && s.comp !== h.comp && (shift || ctrl)) return tell(T('한 세트는 한 격자의 절점만', 'One set = one mesh'));
  const mode = s.mode || 'flat'; let loc = [];
  if (mode === 'node') { let best = -1, bd = 1e300; for (let k = 0; k < 3; k++) { const v = M.btri[h.f * 3 + k], d = Math.hypot(M.nodes[v * 3] - h.p[0], M.nodes[v * 3 + 1] - h.p[1], M.nodes[v * 3 + 2] - h.p[2]); if (d < bd) { bd = d; best = v; } } loc = [best]; }
  else if (mode === 'edge' || mode === 'eline') { if (!M.bed) return tell(T('이 격자는 테두리선이 없습니다 — 곡면 고르기를 쓰십시오', 'No boundary edges on this mesh — use Smooth face')); const s2 = new Set(); edgeChain(M, h.p, angOf(s, mode), mode === 'eline').forEach(i => { s2.add(M.bed[i * 3]); s2.add(M.bed[i * 3 + 1]); }); loc = [...s2]; }
  else if (mode === 'block') { if (s.cont !== false && !ctrl) shift = true; s.comp = h.comp; const ids = allIds(h.comp); s.ids = ctrl ? [] : shift ? [...new Set([...s.ids, ...ids])] : ids; return nsDone(); }
  else if (mode === 'box') return tell(T('상자: 화면에서 끌어 고르십시오', 'Box: drag on the screen'));
  else loc = faceNodes(M, grow(M, h.f, mode === 'smooth' ? 'smooth' : 'flat', angOf(s, mode === 'smooth' ? 'smooth' : 'flat')));
  if (s.cont !== false && !ctrl) shift = true;
  const ids = loc.map(v => lab2id(h.comp, v));
  if (s.comp !== h.comp) s.ids = []; s.comp = h.comp;
  if (ctrl) { const D = new Set(ids); s.ids = s.ids.filter(i => !D.has(i)); } else s.ids = shift ? [...new Set([...s.ids, ...ids])] : ids;
  nsDone();
}
function nsDone() { const ta = document.querySelector('.femdlg [data-k=ids]'); if (ta) ta.value = fmtIds(NSEDIT.ids); nsCount(); draw(); }
function nsBox(x0, y0, x1, y1, shift, ctrl) {
  if (NSEDIT && NSEDIT.cont !== false && !ctrl) shift = true;
  const s = NSEDIT, mt = MAT || matrices(); if (!s || !mt) return; const r = cv.getBoundingClientRect(), a = [Math.min(x0, x1) - r.left, Math.min(y0, y1) - r.top], c = [Math.max(x0, x1) - r.left, Math.max(y0, y1) - r.top];
  let comp = s.comp; if (comp == null) comp = MESH.has(IKEY) ? IKEY : [...MESH.keys()][0]; if (comp == null) return;
  const ids = allIds(comp).filter(id => { const p = setXYZ(comp, id), q = p && proj(mt, p); return q && q[0] >= a[0] && q[0] <= c[0] && q[1] >= a[1] && q[1] <= c[1]; });
  if (s.comp !== comp) s.ids = []; s.comp = comp;
  if (ctrl) { const D = new Set(ids); s.ids = s.ids.filter(i => !D.has(i)); } else s.ids = shift ? [...new Set([...s.ids, ...ids])] : ids; nsDone();
}
ACT.fem_nset = () => { if (!MESH.size) return tell(T('먼저 격자를 생성하거나 .inp 를 여십시오', 'Generate a mesh or open an .inp first')); MX(); nsetDlg({ id: nid(), name: nextNo(MODEL.nsets, 'NSET'), comp: null, ids: [], mode: 'flat' }, true); };

/* 기준점(RP): 좌표 또는 세트 원 맞춤 가운데 */
function rpDlg(r, fresh) { MX();
  const sets = setList().filter(s => !s.rp);
  const b = dlg(T('기준점 (RP) — ', 'Reference Point — ') + r.name, `<p class="nt">${T('새 절점 하나를 만듭니다. 구멍·원 둘레 세트를 고르면 원을 맞춰 가운데에 둡니다 (CAD 원·원통이면 그 가운데)', 'Creates one new node. Pick a hole/circle node set to place it at the fitted centre')}</p>`
    + inp('name', T('이름 ', 'Name '), r.name, '', 120) + inp('x', 'X ', f3(r.p[0]), 'mm') + inp('y', 'Y ', f3(r.p[1]), 'mm') + inp('z', 'Z ', f3(r.p[2]), 'mm')
    + `<p style="margin:4px 0"><button data-b="pick">${T('3D 를 찍어 위치 정하기', 'Click 3D to place')}</button> <label><input type="checkbox" data-k="snap" checked> ${T('가까운 절점에 붙이기', 'Snap to nearest node')}</label></p>`
    + `<label>${T('세트 가운데로 ', 'At centre of ')}<select data-k="from"><option value="">—</option>${sets.map(s => `<option>${esc(s.name)}</option>`).join('')}</select></label>`,
    bx => { const old = r.name; r.name = val(bx, 'name') || r.name; if (old !== r.name) renameRp(old, r.name); r.p = ['x', 'y', 'z'].map(k => num(val(bx, k), 0)); RPEDIT = null; if (TOOL === 'fem_rp') setTool(null); if (fresh && !MODEL.rps.includes(r)) MODEL.rps.push(r); saveLS(); redrawTree(); draw(); });
  if (b) { b.querySelector('[data-b=pick]').onclick = () => rpPick(r); ['x', 'y', 'z'].forEach(k => { b.querySelector(`[data-k=${k}]`).onchange = () => { if (MODEL.rps.includes(r)) { r.p = ['x', 'y', 'z'].map(q => num(val(b, q), 0)); draw(); } }; }); }
  if (!b) return; b.querySelector('[data-k=from]').onchange = e => { const s = findSet(e.target.value), c = s && fitSetCircle(s); if (!c) return tell(T('원으로 맞추지 못했습니다', 'Circle fit failed')); ['x', 'y', 'z'].forEach((k, i) => { b.querySelector(`[data-k=${k}]`).value = f3(c.c[i]); }); r.from = s.name; r.d = c.r * 2; tell(T(`원 Ø${f3(c.r * 2)} 가운데`, `circle Ø${f3(c.r * 2)} centre`)); };
}
let RPEDIT = null;
function rpPick(r) { RPEDIT = r; setTool('fem_rp'); tell(T('3D 격자를 찍으면 그 자리로 옮깁니다 (가까운 절점에 붙이기 켜면 절점 자리)', 'Click the mesh to move the RP there')); }
function rpUsers(r) { MX(); const n = MODEL.scps.filter(c => c.rp === r.name).length + MODEL.nbcs.filter(c => c.set === r.name).length; return n ? ' · ' + T(`쓰는 곳 ${n}`, `used by ${n}`) : ''; }
function renameRp(a, b) { MX(); MODEL.scps.forEach(c => { if (c.rp === a) c.rp = b; }); MODEL.nbcs.forEach(c => { if (c.set === a) c.set = b; }); }
ACT.fem_rp = () => { if (!MESH.size) return tell(T('먼저 격자를 생성하거나 .inp 를 여십시오', 'Generate a mesh or open an .inp first')); MX(); rpDlg({ id: nid(), name: nextNo(MODEL.rps, 'RP'), p: [0, 0, 0] }, true); };

/* 세트 커플링: 세트 절점을 기준점에 묶음 */
function scpDlg(c, fresh) { MX();
  const sets = setList(), opt = (cur, f) => sets.filter(f).map(s => `<option${s.name === cur ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  dlg(T('세트 커플링 — ', 'Set Coupling — ') + c.name, `<p class="nt">${T('고른 절점 세트를 기준점(RP) 하나에 묶습니다. RP 에 변위·힘을 걸면 세트가 같이 움직입니다 (C(T) 핀)', 'Ties the node set to one reference point; loads on the RP move the set (C(T) pin)')}</p>`
    + inp('name', T('이름 ', 'Name '), c.name, '', 120)
    + `<label>${T('묶을 세트 ', 'Set ')}<select data-k="set">${opt(c.set, s => !s.rp)}</select></label><label>${T('기준점 ', 'Reference ')}<select data-k="rp">${opt(c.rp, s => s.rp || (s.ids && s.ids.length === 1))}</select></label>`
    + `<label>${T('종류 ', 'Type ')}<select data-k="kind"><option value="kin"${c.kind !== 'dist' ? ' selected' : ''}>Kinematic (${T('강체', 'rigid')})</option><option value="dist"${c.kind === 'dist' ? ' selected' : ''}>Distributing</option></select></label>`
    + `<label>${T('묶을 자유도 ', 'DOFs ')}${[1, 2, 3].map(d => `<label style="display:inline"><input type="checkbox" data-d="${d}"${(c.dofs || [1, 2, 3]).includes(d) ? ' checked' : ''}> ${AXW[d - 1]}</label>`).join(' ')}</label>`
    + `<p class="nt">${T('2D 판은 X·Y 만, 핀이 당기는 방향만 묶으려면 그 축만 (C(T) 입력은 Y 만)', 'For 2D use X·Y; to tie only the pull direction pick that axis (C(T) uses Y)')}</p>`,
    b => { c.name = val(b, 'name') || c.name; c.set = val(b, 'set'); c.rp = val(b, 'rp'); c.kind = val(b, 'kind'); c.dofs = [...b.querySelectorAll('[data-d]')].filter(e => e.checked).map(e => +e.dataset.d);
      if (!c.set || !c.rp) { tell(T('세트와 기준점을 고르십시오', 'Pick a set and a reference')); return false; } if (fresh && !MODEL.scps.includes(c)) MODEL.scps.push(c); saveLS(); redrawTree(); draw(); });
}
ACT.fem_scp = () => { MX(); if (!setList().length) return tell(T('먼저 [절점 세트]와 [기준점]을 만드십시오', 'Make a node set and a reference point first')); scpDlg({ id: nid(), name: nextNo(MODEL.scps, 'SetCoupling'), set: '', rp: '', kind: 'kin', dofs: [1, 2] }, true); };

/* 세트에 구속·변위·속도·힘 (+ 시간 이력) */
const NBT = { fixed: [T('고정', 'Fixed'), 'mm'], disp: [T('변위', 'Displacement'), 'mm'], velo: [T('속도', 'Velocity'), 'mm/s'], force: [T('힘 (절점마다)', 'Force (per node)'), 'N'] };
function nbcDlg(c, fresh) { MX();
  const sets = setList(), amps = MODEL.amps;
  const b = dlg(T('세트 구속·하중 — ', 'Set Restraint / Load — ') + c.name, `<p class="nt">${T('절점 세트(또는 기준점)를 골라 방향마다 값을 넣습니다. 빈칸 = 자유. 시간 이력을 고르면 값 × 배율 곡선', 'Pick a node set (or RP) and enter a value per direction. Blank = free. With a time history: value × curve')}</p>`
    + inp('name', T('이름 ', 'Name '), c.name, '', 120)
    + `<label>${T('세트 ', 'Set ')}<select data-k="set">${sets.map(s => `<option${s.name === c.set ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`
    + `<label>${T('종류 ', 'Type ')}<select data-k="type">${Object.keys(NBT).map(k => `<option value="${k}"${c.type === k ? ' selected' : ''}>${NBT[k][0]}</option>`).join('')}</select></label>`
    + `<div data-k="dofs">${[1, 2, 3, 4, 5, 6].map(d => `<label style="display:inline-block;min-width:150px">${d} = ${AXW[d - 1]} <input data-d="${d}" value="${esc(c.v && c.v[d] != null ? c.v[d] : '')}" style="width:60px"></label>`).join('')}</div><p class="nt u"></p>`
    + `<label>${T('시간 이력 ', 'Time history ')}<select data-k="amp"><option value="">${T('없음 (끝 값까지 고르게)', 'none (ramp to final value)')}</option>${amps.map(a => `<option${a.name === c.amp ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>`
    + `<p class="nt">${T('자유도 번호: 1 = X 이동, 2 = Y 이동, 3 = Z 이동, 4·5·6 = X·Y·Z 축 회전. 고정은 칸에 0 (또는 아무 값) — 넣은 방향만 고정', 'DOF: 1 = X, 2 = Y, 3 = Z, 4·5·6 = rotations. Fixed: put 0 in the directions to fix')}</p>`,
    bx => { c.name = val(bx, 'name') || c.name; c.set = val(bx, 'set'); c.type = val(bx, 'type'); c.amp = val(bx, 'amp'); c.v = {}; bx.querySelectorAll('[data-d]').forEach(e => { const t = e.value.trim(); if (t !== '' && isFinite(+t)) c.v[+e.dataset.d] = c.type === 'fixed' ? 0 : +t; });
      if (!c.set || !Object.keys(c.v).length) { tell(T('세트와 값(한 방향 이상)을 넣으십시오', 'Pick a set and at least one value')); return false; } if (fresh && !MODEL.nbcs.includes(c)) MODEL.nbcs.push(c); saveLS(); redrawTree(); draw(); });
  if (!b) return; const ty = b.querySelector('[data-k=type]'), u = b.querySelector('.u'); const upd = () => { u.textContent = T('단위: ', 'Unit: ') + NBT[ty.value][1] + (ty.value === 'velo' ? T(' — CalculiX 정적 해석은 속도를 못 받아, 속도 곡선을 시간으로 적분한 변위 곡선으로 냅니다', ' — exported as the time-integrated displacement curve') : ''); }; ty.onchange = upd; upd();
}
ACT.fem_nbc = () => { MX(); if (!setList().length) return tell(T('먼저 [절점 세트]를 만드십시오 (.inp 를 열었으면 그 세트도 고를 수 있습니다)', 'Make a node set first')); nbcDlg({ id: nid(), name: nextNo(MODEL.nbcs, 'SetBC'), set: '', type: 'disp', v: {}, amp: '' }, true); };
function nbcWords(c) { if (c.type === 'volt') return `V = ${c.volt || 0} V`; const ks = Object.keys(c.v || {}).map(Number).sort(); const ax = ks.map(d => AXW[d - 1]).join('·'); if (c.type === 'fixed') return `${ax} ${T('고정', 'fixed')}`;
  const vs = [...new Set(ks.map(d => c.v[d]))]; return `${ax} ${NBT[c.type][0]} ${vs.length === 1 ? vs[0] : ks.map(d => c.v[d]).join('/')} ${NBT[c.type][1]}${c.amp ? ' × ' + c.amp : ''}`; }

/* 시간 이력 (진폭 곡선) — 시간, 배율 표 + 그래프 */
function ampSvg(pts) { if (!pts.length) return ''; const W = 300, H = 120, t0 = Math.min(...pts.map(p => p[0])), t1 = Math.max(...pts.map(p => p[0])) || 1, v0 = Math.min(0, ...pts.map(p => p[1])), v1 = Math.max(...pts.map(p => p[1]), v0 + 1e-9);
  const X = t => 30 + (t - t0) / ((t1 - t0) || 1) * (W - 40), Y = v => H - 18 - (v - v0) / ((v1 - v0) || 1) * (H - 30);
  return `<svg width="${W}" height="${H}" style="background:#fff;border:1px solid #ccd"><line x1="30" y1="${Y(0)}" x2="${W - 20}" y2="${Y(0)}" stroke="#999"/><line x1="30" y1="8" x2="30" y2="${H - 18}" stroke="#999"/><polyline fill="none" stroke="#1d4ed8" stroke-width="2" points="${pts.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ')}"/>${pts.length <= 60 ? pts.map(p => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="2.5" fill="#dc2626"/>`).join('') : ''}<text x="32" y="${H - 4}" font-size="10">t ${f3(t0)}</text><text x="${W - 10}" y="${H - 4}" font-size="10" text-anchor="end">${f3(t1)}</text><text x="2" y="12" font-size="10">${+v1.toPrecision(3)}</text></svg>`; }
const parsePts = s => String(s || '').split(/\r?\n|;/).map(l => l.trim().split(/[\s,\t]+/).map(Number)).filter(a => a.length >= 2 && isFinite(a[0]) && isFinite(a[1])).map(a => [a[0], a[1]]).sort((a, b) => a[0] - b[0]);
function ampDlg(a, fresh) { MX();
  const b = dlg(T('시간 이력 — ', 'Time History — ') + a.name, `<p class="nt">${T('한 줄에 "시간, 배율". 구속·하중 값 × 배율이 그 시간의 값입니다 (CalculiX *AMPLITUDE). 시간은 해석 단계 안의 시간 (C(T) 입력은 0 → 1)', 'One "time, factor" per line. Value × factor at that time (CalculiX *AMPLITUDE). Time is the step time')}</p>`
    + inp('name', T('이름 ', 'Name '), a.name, '', 120)
    + `<div style="display:flex;gap:8px"><textarea data-k="pts" rows="8" style="width:130px;font:11px monospace">${esc(a.pts.map(p => p.join(', ')).join('\n'))}</textarea><div data-k="svg">${ampSvg(a.pts)}</div></div>`
    + `<p class="nt" style="margin:4px 0">${T('빠른 채우기: ', 'Quick fill: ')}<button data-q="ramp">${T('고르게 올리기 0→1', 'Ramp 0→1')}</button> <button data-q="hold">${T('올렸다 유지', 'Ramp + hold')}</button> <button data-q="tri">${T('올렸다 내리기', 'Load–unload')}</button> <button data-q="sin">${T('반복 (사인)', 'Cyclic (sine)')}</button> ${inp('per', T('주기 ', 'period '), a.per || 0.25, '', 40)} ${inp('cyc', T('횟수 ', 'cycles '), a.cyc || 4, '', 36)}</p>`,
    bx => { a.name = val(bx, 'name') || a.name; a.pts = parsePts(val(bx, 'pts')); if (a.pts.length < 2) { tell(T('점이 2개 이상 있어야 합니다', 'Need 2+ points')); return false; } if (fresh && !MODEL.amps.includes(a)) MODEL.amps.push(a); saveLS(); redrawTree(); });
  if (!b) return; const ta = b.querySelector('[data-k=pts]'), sv = b.querySelector('[data-k=svg]'), upd = () => { sv.innerHTML = ampSvg(parsePts(ta.value)); }; ta.oninput = upd;
  b.querySelectorAll('[data-q]').forEach(q => q.onclick = () => { const per = num(val(b, 'per'), 0.25), cyc = Math.max(1, Math.round(num(val(b, 'cyc'), 4))); let P;
    if (q.dataset.q === 'ramp') P = [[0, 0], [1, 1]]; else if (q.dataset.q === 'hold') P = [[0, 0], [0.5, 1], [1, 1]]; else if (q.dataset.q === 'tri') P = [[0, 0], [0.5, 1], [1, 0]];
    else { P = []; const n = cyc * 16; for (let i = 0; i <= n; i++) { const t = i / 16 * per; P.push([+t.toPrecision(6), +Math.sin(2 * Math.PI * t / per).toPrecision(6)]); } }
    ta.value = P.map(p => p.join(', ')).join('\n'); upd(); });
}
ACT.fem_amp = () => { MX(); ampDlg({ id: nid(), name: nextNo(MODEL.amps, 'Amp'), pts: [[0, 0], [1, 1]] }, true); };

/* 내보낼 줄 만들기 (두 길 공용): idsOf(세트) → .inp 절점 번호, nextId = 새 절점 첫 번호 */
function setLinesOut(idsOf, nextId, sname) {
  MX(); const pre = [], stp = [], warn = []; const used = new Set(), wrap = a => { const o = []; for (let i = 0; i < a.length; i += 16) o.push(a.slice(i, i + 16).join(', ')); return o; };
  const rpNo = new Map(); MODEL.rps.forEach(r => { rpNo.set(r.name.toUpperCase(), nextId); pre.push(`** ${r.name}: ${T('기준점', 'reference point')}${r.from ? ' (' + r.from + ' ' + T('원 가운데', 'circle centre') + (r.d ? ' Ø' + f3(r.d) : '') + ')' : ''}`, `*NODE, NSET=${sname(r.name)}`, `${nextId}, ${r.p[0].toFixed(9)}, ${r.p[1].toFixed(9)}, ${r.p[2].toFixed(9)}`); nextId++; });
  MODEL.nsets.forEach(s => { const ids = idsOf(s); if (!ids.length) return; pre.push(`** ${s.name}: ${T('절점 세트', 'node set')} ${ids.length}`, `*NSET, NSET=${sname(s.name)}`, ...wrap(ids)); });
  const refSet = nm => { const s = findSet(nm); if (!s) return null; return s.rp ? sname(s.name) : s.inp ? s.name : sname(s.name); };
  MODEL.scps.forEach(c => { const s = findSet(c.set), r = findSet(c.rp); if (!s || !r) return warn.push(`** ${c.name}: ${T('세트·기준점 없음 — 건너뜀', 'missing set/RP — skipped')}`);
    const rid = r.rp ? rpNo.get(r.name.toUpperCase()) : (idsOf(r)[0]); const nm = sname(c.name), ds = (c.dofs && c.dofs.length ? c.dofs : [1, 2, 3]).sort();
    pre.push(`*SURFACE, NAME=S_${nm}, TYPE=NODE`, refSet(c.set), `*COUPLING, REF NODE=${rid}, SURFACE=S_${nm}, CONSTRAINT NAME=${nm}`, c.kind === 'dist' ? '*DISTRIBUTING' : '*KINEMATIC');
    // 이어진 자유도 묶음마다 한 줄
    for (let i = 0; i < ds.length;) { let j = i; while (j + 1 < ds.length && ds[j + 1] === ds[j] + 1) j++; pre.push(`${ds[i]}, ${ds[j]}`); i = j + 1; } });
  // 시간 이력: 속도는 적분해 변위 곡선으로
  const ampOut = new Map(); const ampLine = (name, P) => { pre.push(`*AMPLITUDE, NAME=${sname(name)}`); for (let i = 0; i < P.length; i += 4) pre.push(P.slice(i, i + 4).map(p => `${+p[0].toPrecision(10)}, ${+p[1].toPrecision(10)}`).join(', ')); };
  MODEL.amps.forEach(a => { if (MODEL.nbcs.some(c => c.amp === a.name && c.type !== 'velo')) { ampLine(a.name, a.pts); ampOut.set(a.name, sname(a.name)); } });
  const velo = new Map();   // 속도 곡선 → (적분 곡선 이름, 끝 적분값)
  MODEL.nbcs.filter(c => c.type === 'velo').forEach(c => { const key = c.amp || ''; if (velo.has(key)) return; const a = MODEL.amps.find(x => x.name === c.amp), P = a ? a.pts : [[0, 1], [1, 1]];
    const Q = [[P[0][0], 0]]; for (let i = 1; i < P.length; i++) Q.push([P[i][0], Q[i - 1][1] + (P[i][0] - P[i - 1][0]) * (P[i][1] + P[i - 1][1]) / 2]); const I = Q[Q.length - 1][1];
    const nm = (a ? a.name : 'VCONST') + '_U'; const G = Math.abs(I) > 1e-12 ? Q.map(q => [q[0], q[1] / I]) : Q; ampLine(nm, G); velo.set(key, { nm: sname(nm), I: Math.abs(I) > 1e-12 ? I : 1 });
    warn.push(`** ${T('속도', 'velocity')} ${a ? a.name : T('일정', 'constant')} → ${T('시간 적분 변위 곡선', 'time-integrated displacement curve')} ${nm} (∫ = ${+I.toPrecision(6)})`); });
  // 단계 안: 구속·변위(+속도) 는 *BOUNDARY, 힘은 *CLOAD — 시간 이력마다 묶음
  const groups = new Map(); const put = (kw, amp, line, note) => { const k = kw + '|' + (amp || ''); if (!groups.has(k)) groups.set(k, []); if (note) groups.get(k).push(note); groups.get(k).push(line); };
  MODEL.nbcs.forEach(c => { const tgt = findSet(c.set); if (!tgt) return warn.push(`** ${c.name}: ${T('세트 없음', 'no set')} ${c.set}`); const ref = tgt.rp ? rpNo.get(tgt.name.toUpperCase()) : refSet(c.set);
    const note = `** ${c.name}: ${c.set} · ${nbcWords(c)}`; let first = true;
    Object.keys(c.v).map(Number).sort().forEach(d => { const v = c.v[d], n1 = first ? note : null; first = false;
      if (c.type === 'force') put('*CLOAD', c.amp, `${ref}, ${d}, ${v}`, n1);
      else if (c.type === 'velo') { const g = velo.get(c.amp || ''); put('*BOUNDARY', g.nm, `${ref}, ${d}, ${d}, ${+(v * g.I).toPrecision(10)}`, n1); }
      else put('*BOUNDARY', c.type === 'fixed' ? '' : ampOut.get(c.amp) || '', `${ref}, ${d}, ${d}, ${c.type === 'fixed' ? 0 : v}`, n1); }); });
  groups.forEach((ls, k) => { const [kw, amp] = k.split('|'); stp.push(amp ? `${kw}, AMPLITUDE=${amp}` : kw, ...ls); });
  MODEL.rps.forEach(r => { if (MODEL.nbcs.some(c => c.set === r.name) || MODEL.scps.some(c => c.rp === r.name)) stp.push(`*NODE PRINT, NSET=${sname(r.name)}`, 'U, RF'); });
  return { pre: pre.concat(warn), stp, nextId };
}
/* 읽은 .inp 내보내기: 끈 줄은 주석, 새 세트·RP·커플링·시간 이력은 *STEP 앞, 새 구속·하중은 *END STEP 앞 */
function impExportText() {
  const L = IMP.lines.slice(), off = new Set();
  IMP.items.forEach(it => { if (!it.off || it.ln == null) return; off.add(it.ln); if (it.k === 'cp') { for (let j = it.ln + 1; j < L.length; j++) { const t = L[j].trim(); if (/^\*(KINEMATIC|DISTRIBUTING)/i.test(t) || (t && t[0] !== '*')) off.add(j); else if (t && t[0] === '*') break; } } });
  // 끈 *BOUNDARY 줄만 남은 머리줄은 그대로 둬도 CalculiX 가 읽음 (빈 *BOUNDARY 허용)
  off.forEach(j => { L[j] = '** off: ' + L[j]; });
  MX(); const sname = s => String(s).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'X';
  const maxId = Math.max(...IMP.all.keys()); const o = setLinesOut(s => (s.comp === IKEY ? [...s.ids].sort((a, b) => a - b) : []), maxId + 1, sname);
  if (o.pre.length || o.stp.length) { const iS = L.findIndex(l => /^\s*\*STEP\b/i.test(l)), iE = (() => { for (let j = L.length - 1; j >= 0; j--) if (/^\s*\*END STEP/i.test(L[j])) return j; return -1; })();
    if (iS < 0 || iE < 0) throw new Error(T('.inp 에 *STEP … *END STEP 이 없습니다', 'no *STEP … *END STEP'));
    L.splice(iE, 0, '** ---- CAD 에서 넣은 구속·하중 / added in CAD ----', ...o.stp); L.splice(iS, 0, '** ---- CAD 에서 넣은 절점 세트·기준점·커플링·시간 이력 / added in CAD ----', ...o.pre);
    if (MODEL.amps.length && (MODEL.solver || 'ccx') !== 'ccx') L.unshift('** 주의: SWX-FE 는 아직 *AMPLITUDE 를 읽지 않습니다 (끝 값을 고르게 올림) — CalculiX 로 푸십시오'); }
  return L.join('\n') + '\n';
}
const impChanged = () => IMP && (IMP.dirty || IMP.items.some(it => it.off) || (MX(), MODEL.nsets.length + MODEL.rps.length + MODEL.scps.length + MODEL.nbcs.length > 0));
/* 3D 표시: 세트 = 노란 점(고른 것만 크게), 기준점 = 보라 마름모, 세트 커플링 = 보라 거미줄, 세트 구속 = 파란 세모·힘 빨간 화살 */
function setMarks(addL) {
  MX(); const M0 = MESH.get(IKEY) || [...MESH.values()][0]; const h = (IMP ? IMP.h : M0 ? avgEdge(M0) : 1) * 0.6, Y = [1, 0.85, 0.1], selN = SEL && SEL.k === 'ns' ? SEL.name : null;
  const dot = (p, c, k) => { const s = h * (k || 0.35); addL([p[0] - s, p[1], p[2]], [p[0] + s, p[1], p[2]], c); addL([p[0], p[1] - s, p[2]], [p[0], p[1] + s, p[2]], c); };
  const show = s => { const P = setPts(s), st = Math.max(1, Math.floor(P.length / 1500)); for (let i = 0; i < P.length; i += st) dot(P[i], Y, s === NSEDIT ? 0.5 : 0.35); };
  if (NSEDIT && NSEDIT.ids && NSEDIT.comp != null) show(NSEDIT);
  if (selN) { const s = findSet(selN); if (s && !s.rp) show(s); }
  MODEL.rps.forEach(r => { const p = r.p, s = h * 0.9, c = [0.55, 0.25, 0.95]; addL([p[0] - s, p[1], p[2]], [p[0], p[1] + s, p[2]], c); addL([p[0], p[1] + s, p[2]], [p[0] + s, p[1], p[2]], c); addL([p[0] + s, p[1], p[2]], [p[0], p[1] - s, p[2]], c); addL([p[0], p[1] - s, p[2]], [p[0] - s, p[1], p[2]], c); });
  MODEL.scps.forEach(c => { const s = findSet(c.set), r = findSet(c.rp); if (!s || !r) return; const rp = setPts(r)[0]; if (!rp) return; const P = setPts(s), st = Math.max(1, Math.floor(P.length / 60)); for (let i = 0; i < P.length; i += st) addL(rp, P[i], C_CP); });
  MODEL.nbcs.forEach(c => { const s = findSet(c.set); if (!s) return; const P = setPts(s), st = Math.max(1, Math.floor(P.length / 300)), col = c.type === 'force' ? [0.93, 0.25, 0.22] : c.type === 'fixed' ? [0.18, 0.42, 0.95] : [0.05, 0.7, 0.85];
    for (let i = 0; i < P.length; i += st) { const p = P[i]; Object.keys(c.v).map(Number).filter(d => d <= 3).forEach(d => { const ax = d - 1, o = [0, 0, 0];
      if (c.type === 'fixed') { o[ax] = -h; const a = [p[0] + o[0], p[1] + o[1], p[2] + o[2]], w = (ax + 1) % 3, b1 = a.slice(), b2 = a.slice(); b1[w] += h * 0.6; b2[w] -= h * 0.6; addL(p, b1, col); addL(p, b2, col); addL(b1, b2, col); }
      else { o[ax] = Math.sign(c.v[d] || 1) * h * 2.2; addL(p, [p[0] + o[0], p[1] + o[1], p[2] + o[2]], col); } }); } });
}
/* 트리 줄 */
function setTreeRows(group) {
  MX(); const sets = setList().filter(x => !x.rp);
  group('rp', 'Reference Points', GL.grp, MODEL.rps, r => { const [li, w] = rowEl('k-femi' + (SEL && SEL.id === 'ns:' + r.name ? ' sel' : ''), esc(r.name), '◆', false, 'ns:' + r.name, `(${r.p.map(f3).join(', ')})${r.from ? ' · ' + T('원 가운데 ', 'centre of ') + esc(r.from) : ''}${rpUsers(r)}`);
    w.onclick = e => { e.stopPropagation(); SEL = { k: 'ns', id: 'ns:' + r.name, name: r.name }; redrawTree(); draw(); };
    w.ondblclick = e => { e.stopPropagation(); rpDlg(r); };
    w.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: T('위치 고치기...', 'Edit Position...'), fn: () => rpDlg(r) }, { label: T('3D 를 찍어 옮기기', 'Move by Clicking 3D'), fn: () => { rpDlg(r); rpPick(r); } }, { sep: true }, { label: T('지우기', 'Delete'), fn: () => delItem(r.id) }], e.clientX, e.clientY); };
    return li; });
  group('ns', 'Node Sets', GL.grp, sets, s => { const [li, r] = rowEl('k-femi', esc(s.name) + (s.inp ? ' <small style="opacity:.6">(' + (IMP && IMP.fmt === 'k' ? '.k' : '.inp') + ')</small>' : ''), s.rp ? '◆' : '•', false, 'ns:' + s.name, s.rp ? `${T('기준점', 'RP')} (${s.rp.p.map(f3).join(', ')})` : `${T('절점', 'nodes')} ${s.ids.length}`);
    r.onclick = e => { e.stopPropagation(); SEL = { k: 'ns', id: 'ns:' + s.name, name: s.name }; redrawTree(); draw(); };
    const ed = () => { if (s.rp) rpDlg(s.rp); else if (s.user) nsetDlg(MODEL.nsets.find(x => x.name === s.name)); else { const c = { id: nid(), name: s.name + '_copy', comp: IKEY, ids: s.ids.slice(), mode: 'flat' }; nsetDlg(c, true); } };
    r.ondblclick = e => { e.stopPropagation(); ed(); };
    r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: s.inp ? T('복사해서 고치기...', 'Copy and Edit...') : T('고치기...', 'Edit...'), fn: ed }, { label: T('이 세트에 구속·하중...', 'Restraint / Load on this set...'), fn: () => nbcDlg({ id: nid(), name: nextNo(MODEL.nbcs, 'SetBC'), set: s.name, type: 'disp', v: {}, amp: '' }, true) },
      ...(s.rp ? [] : [{ label: T('가운데에 기준점(RP)', 'RP at centre'), fn: () => { const c = fitSetCircle(s); if (!c) return tell(T('원으로 맞추지 못했습니다', 'Circle fit failed')); MODEL.rps.push({ id: nid(), name: nextNo(MODEL.rps, 'RP'), p: c.c, from: s.name, d: c.r * 2 }); saveLS(); redrawTree(); draw(); } }]),
      ...(s.user ? [{ sep: true }, { label: T('지우기', 'Delete'), fn: () => { MODEL.nsets = MODEL.nsets.filter(x => x.name !== s.name); MODEL.rps = MODEL.rps.filter(x => x.name !== s.name); saveLS(); redrawTree(); draw(); } }] : [])], e.clientX, e.clientY); };
    return li; });
  group('amp', 'Time Histories', GL.grp, MODEL.amps, a => item(a, '∿', `${a.pts.length}${T('점', ' pts')} · t ${f3(a.pts[0][0])}~${f3(a.pts[a.pts.length - 1][0])}`, () => ampDlg(a)));
}
const nbcRow = c => item(c, c.type === 'force' ? '↓' : '⊥', `${esc(c.set)} · ${esc(nbcWords(c))}`, () => nbcDlg(c));
const scpRow = c => item(c, GL.cp, `${esc(c.set)} → ${esc(c.rp)} · ${c.kind === 'dist' ? 'Distributing' : 'Kinematic'} · ${(c.dofs || []).map(d => AXW[d - 1]).join('·')}`, () => scpDlg(c));
function boot() { hook(); watchTree(); bindInput(); bindBack(); redrawTree(); topBar(); try { femShellState(st()); } catch (e) { } }
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
setTimeout(boot, 1500);
/* ───── 고유 진동(모드) — 129번 기획서, 저장소 모듈 MOD-006 swx_modal 의 브라우저 기본판 (femsolve *FREQUENCY) ─────
   정적 .inp 를 고유 진동 .inp 로: 재질마다 *DENSITY, *STEP 안은 *FREQUENCY n + 고정(*BOUNDARY 값 0)만. 하중·변위 값은 뺌 */
const RHO = [[/steel|강|sm45|s45c|ss400|scm/i, 7.85e-9], [/sus|stainless|스테인/i, 7.93e-9], [/alu|알루|al\b|a\d{4}|60\d\d|70\d\d/i, 2.7e-9], [/\bti\b|titan|티타늄/i, 4.43e-9], [/cfrp|탄소/i, 1.55e-9], [/gfrp|유리/i, 1.9e-9], [/abs/i, 1.04e-9], [/pla/i, 1.24e-9], [/pa\d|nylon|나일론/i, 1.14e-9], [/pp\b/i, 0.9e-9]];
function rhoOf(name, E) { const p = MODEL.parts.find(q => name && ('M_' + String(q.name).replace(/[^A-Za-z0-9_]+/g, '_')).toUpperCase() === name.toUpperCase()); if (p && +p.rho > 0) return +p.rho;
  const key = (p && p.mat) || name || ''; for (const [re, r] of RHO) if (re.test(key)) return r;
  return E > 150000 ? 7.85e-9 : E > 50000 ? 2.7e-9 : E > 0 && E < 10000 ? 1.1e-9 : 7.85e-9; }
function toModalInp(text, n, harm) {
  const L = text.split(/\r?\n/), o = []; let i = 0, mat = '', hasRho = /^\*DENSITY/im.test(text);
  const kw = l => /^\*[^*]/.test(l.trim()), dat = () => { const d = []; while (i < L.length && !kw(L[i])) d.push(L[i++]); return d; };
  o.push('** 고유 진동 해석 (CAD fem modal) — CalculiX *FREQUENCY. 같은 파일을 ccx 나 저장소 모듈 MOD-006 swx_modal 로도 풂');
  while (i < L.length) { const l = L[i], u = l.trim().toUpperCase();
    if (u.startsWith('*MATERIAL')) { mat = (/NAME\s*=\s*([^,\s]+)/i.exec(l) || [])[1] || ''; o.push(l); i++; continue; }
    if (u.startsWith('*ELASTIC')) { o.push(l); i++; const d = dat(); o.push(...d); if (!hasRho) { const E = parseFloat((d.find(x => x.trim() && !x.trim().startsWith('**')) || '').split(',')[0]); o.push('*DENSITY', String(rhoOf(mat, E))); } continue; }
    if (u === '*STEP' || u.startsWith('*STEP,')) { i++; const bl = [], cl = [], dl2 = []; let cur = '';
      while (i < L.length && !L[i].trim().toUpperCase().startsWith('*END STEP')) { const t = L[i].trim(), tu = t.toUpperCase(); i++;
        if (kw(t)) { cur = tu.split(',')[0]; continue; } if (!t || t.startsWith('**')) continue;
        if (cur === '*BOUNDARY') { const f = t.split(',').map(x => x.trim()); if (f.length < 4 || !(+f[3])) bl.push(f.slice(0, 3).join(', ')); }
        else if (harm && cur === '*CLOAD') cl.push(t); else if (harm && cur === '*DLOAD') dl2.push(t); }
      i++; o.push('*STEP', '*FREQUENCY, STORAGE=YES', String(n)); if (bl.length) o.push('*BOUNDARY', ...bl); o.push('*NODE FILE', 'U', '*END STEP');
      if (harm) { o.push('** 하모닉 응답 (모드 중첩) — 가진 하중', '*STEP', '*STEADY STATE DYNAMICS', `${harm.f1}, ${harm.f2}, ${harm.np}, 1.`, '*MODAL DAMPING', `1, ${n}, ${harm.zeta}`); if (cl.length) o.push('*CLOAD', ...cl); if (dl2.length) o.push('*DLOAD', ...dl2); o.push('*NODE FILE', 'U', '*END STEP'); harm.loads = cl.length + dl2.length; }
      continue; }
    o.push(l); i++; }
  return o.join('\n');
}
async function modalRun(n) { n = Math.max(1, Math.min(50, Math.round(+n || +(MODEL.modal && MODEL.modal.n) || 10))); MODEL.type = 'modal'; MODEL.modal = { ...(MODEL.modal || {}), n };  /* 135번: 해석 타입 = 파일 속성 */ return solveWeb(runWhere(), { modal: n }); }
/* 유동일 때 같은 단추가 유동 창을 엶 (유동 스레드 대응표 138번 v1: SWFlow.open 키) — 유동이 막대를 안 바꾸는 새 판(hosted)에서만 */
const FLOWR = { fem_add_part: ['parts'], fem_nset: ['dom'], fem_size: ['setup'], fem_mesh: ['mesh'], fem_fixed: ['bc', { keys: ['#', 'S'] }], fem_disp: ['bc', { keys: ['M'] }], fem_force: ['bc', { keys: ['I'] }], fem_pressure: ['bc', { keys: ['R', 'O', 'A'] }], fem_amp: ['step'], fem_result: ['result'], fem_export: ['export'] };
Object.keys(FLOWR).forEach(k => { const o = ACT[k]; if (!o || o.femFlowR) return; const h = (...a) => (phys() === 'flow' && flowHost() && flowOn() && SWFlow.hosted() ? SWFlow.open(...FLOWR[k]) : o(...a)); h.femFlowR = true; ACT[k] = h; });
/* 12/18 성형해석(154번): 중립면 — 두께 있는 판재 겉면 두 장에서 가운데 한 장을 뽑음 (Rust midsurf.wasm, 소스 /mnt/project-files/fem-wb/midsurf).
   한 장짜리 면(판재 한쪽 겉면 데이터)이면 그렇다고 알려 줌 → 그대로 쉘(두께 t)로 씀 */
let MSW = null;
async function midSurface(comp, t) {
  const c = compOf(comp); if (!c) throw new Error(T('조립에 없는 부품', 'component not in assembly'));
  const stl = await engineMesh(comp); if (!stl || stl.length < 134) throw new Error(T('형상이 없습니다: ', 'no geometry: ') + c.name);
  if (!MSW) { const r = await fetch(new URL(BASE + 'midsurf.wasm' + VERQ, location.href).href); MSW = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; }
  const E = MSW, cp = (a, Ty) => { const b = new Ty(a); const p = E.ms_alloc(b.byteLength); new Uint8Array(E.memory.buffer, p, b.byteLength).set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength)); return [p, b.byteLength]; };
  const [ps, ns] = cp(stl, Uint8Array), [pm, nm] = cp(Float64Array.from(c.m), Float64Array);
  const rc = E.ms_mid(ps, ns, pm, +t || 0, 1e-4); E.ms_free(ps, ns); E.ms_free(pm, nm);
  if (rc !== 0) { const m = new TextDecoder().decode(new Uint8Array(E.memory.buffer, E.ms_err_ptr(), E.ms_err_len())); return { oneSheet: /^ONE_SHEET/.test(m), msg: m.replace(/^ONE_SHEET\s*/, ''), name: c.name }; }
  const st = Array.from(new Float64Array(E.memory.buffer, E.ms_stats(), 8));
  return { name: c.name, stl: new Uint8Array(E.memory.buffer, E.ms_stl_ptr(), E.ms_stl_len()).slice(), t: { avg: st[0], min: st[1], max: st[2] }, skin: st[3], area: st[4], side: st[5], tris: st[6], miss: st[7] };
}

/* 12/18 성형해석(156번 1·2단계): LS-DYNA .k 읽기·점검 — 대표님 "우리 CAD 는 프리프로세서, .k 도 CAD 에서 관리·점검"
   Rust kdeck.wasm(소스 /mnt/project-files/fem-wb/kdeck, 읽기 코드는 swform 과 같은 deck.rs) → 파트=도메인, 접촉=상호작용, 운동·하중, 점검 줄.
   원본은 Analysis_SW(대표님 카드 12/18 17:26), 읽은 .k 는 보기·점검용(고치지 않음). */
let KDW = null, KLIST = null;
async function kdWasm() { if (!KDW) { const r = await fetch(new URL(BASE + 'kdeck.wasm' + VERQ, location.href).href); KDW = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; } return KDW; }
function kdParse(W, text, others) {
  const en = new TextEncoder(), a = en.encode(text), blob = en.encode((others || []).map(f => f.name + '\0' + f.text + '\0').join(''));
  const pa = W.kd_alloc(a.length), pb = W.kd_alloc(blob.length); new Uint8Array(W.memory.buffer, pa, a.length).set(a); new Uint8Array(W.memory.buffer, pb, blob.length).set(blob);
  const rc = W.kd_read(pa, a.length, pb, blob.length); W.kd_free(pa, a.length); W.kd_free(pb, blob.length);
  if (rc) throw new Error(new TextDecoder().decode(new Uint8Array(W.memory.buffer, W.kd_err_ptr(), W.kd_err_len())));
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(W.memory.buffer, W.kd_json_ptr(), W.kd_json_len())));
  const nn = W.kd_nn(), ne = W.kd_ne();
  return { J, xyz: new Float64Array(W.memory.buffer, W.kd_xyz(), nn * 3).slice(), ids: new Int32Array(W.memory.buffer, W.kd_ids(), nn).slice(), sh: new Uint32Array(W.memory.buffer, W.kd_sh(), ne * 5).slice(), eid: new Int32Array(W.memory.buffer, W.kd_eid(), ne).slice() };
}
const KCASE = /^\*CONTROL_TERMINATION/im;
async function openKList(list) {   // 폴더: 케이스 파일(*CONTROL_TERMINATION 있음) 중 이름순 첫째, 나머지는 *INCLUDE 용
  const ks = list.filter(f => /\.(k|key|dyn)$/i.test(f.name)); for (const f of ks) await readF(f);
  const cases = ks.filter(f => KCASE.test(f.text)).sort((x, y) => (x.depth || 0) - (y.depth || 0) || String(x.path || x.name).localeCompare(y.path || y.name));
  const main = cases[0] || ks[0]; KLIST = ks;
  await importK(main.path || main.name, main.text, ks.filter(f => f !== main).map(f => ({ name: f.name, text: f.text })));
  if (cases.length > 1) tell(T(`케이스 ${cases.length}개 중 ${main.name} 를 열었습니다 — 다른 케이스: analysis k open <이름>`, `Opened ${main.name} of ${cases.length} cases — another: analysis k open <name>`));
  return main.name;
}
async function importK(name, text, others) {
  const W = await kdWasm(), R = kdParse(W, text, others), J = R.J, nn = R.ids.length, ne = R.eid.length;
  if (!nn || !ne) throw new Error(T('절점·쉘 요소를 읽지 못했습니다', 'no nodes/shells'));
  const nodes = new Map(); for (let i = 0; i < nn; i++) nodes.set(R.ids[i], [R.xyz[i * 3], R.xyz[i * 3 + 1], R.xyz[i * 3 + 2]]);
  const ptitle = new Map(J.parts.map(p => [p.pid, p.title])), elset = new Map(), pnodes = new Map();
  const tris = [], pe = [], el = [], ek = [];
  for (let e = 0; e < ne; e++) { const o = e * 5, pid = R.sh[o], q = [R.sh[o + 1], R.sh[o + 2], R.sh[o + 3], R.sh[o + 4]], tri = q[2] === q[3], poly = tri ? q.slice(0, 3) : q;
    for (let i = 1; i + 1 < poly.length; i++) tris.push(poly[0], poly[i], poly[i + 1]); for (let i = 0; i < poly.length; i++) pe.push(poly[i], poly[(i + 1) % poly.length]);
    const nm = 'PART_' + pid; let a = elset.get(nm); if (!a) { a = []; elset.set(nm, a); } a.push(R.eid[e]);
    let s = pnodes.get(pid); if (!s) { s = new Set(); pnodes.set(pid, s); } poly.forEach(k => s.add(R.ids[k]));
    el.push(poly.map(k => R.ids[k])); ek.push(tri ? 'tri' : 'quad'); }
  const B = Uint32Array.from(tris), idx = new Map(); for (let i = 0; i < nn; i++) idx.set(R.ids[i], i);
  const M = { bedge: Uint32Array.from(pe), nodes: R.xyz, btri: B, tets: new Uint32Array(0), ids: R.ids, idx, st: [nn, ne, B.length / 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], imported: true, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  prepMesh(M);
  const nsets = new Map(); pnodes.forEach((s, pid) => nsets.set('PART_' + pid, [...s]));
  const pn = pid => [...(pnodes.get(pid) || [])], st = new Map((J.stat || []).map(x => [x.pid, x])), mat = mid => J.mats.find(m => m.mid === mid);
  const cv = id => J.curves.find(c => c.id === id), cvTxt = id => { const c = cv(id); if (!c) return T('곡선 ', 'curve ') + id + T(' 없음', ' missing'); const p = c.pts, L = p[p.length - 1] || [0, 0]; return `${T('곡선', 'curve')} ${id}${c.title ? ' ' + c.title : ''}: ${p.length}${T('점', ' pts')}, t 0~${f3(L[0] * c.sfa)} s, ${T('끝 값', 'end')} ${f3(L[1] * c.sfo)}`; };
  const DOFK = d => ({ 1: 'X', 2: 'Y', 3: 'Z', 4: 'RX', 5: 'RY', 6: 'RZ' }[Math.abs(d)] || d), VAD = v => ({ 0: T('속도', 'velocity'), 1: T('가속도', 'acceleration'), 2: T('변위', 'displacement') }[v] || v);
  const items = [];
  J.parts.forEach(p => { const m = mat(p.mid), s = st.get(p.pid) || {}, kind = m ? m.kind : T('소재 없음', 'no material');
    items.push({ k: 'kp', set: 'PART_' + p.pid, nodes: pn(p.pid), elems: elset.get('PART_' + p.pid) || [], label: `PART ${p.pid} ${p.title} · ${kind}${s.rigid ? '' : ' · t ' + f3(p.t)}`,
      info: [`${T('요소', 'Elements')} ${fmtN(s.ne || 0)} · ELFORM ${p.elform} · NIP ${p.nip} · ${T('두께', 'thick')} ${f3(p.t)} mm`, m ? `${m.kind} · E ${m.e} · ν ${m.pr} · ρ ${m.ro}${m.sigy ? ' · σy ' + m.sigy : ''}${m.lcss ? ' · ' + T('경화 곡선/표 ', 'hardening ') + m.lcss : ''}${m.vp ? ' · VP ' + m.vp : ''}` : T('소재 없음', 'no material'),
        `${T('변 길이', 'edge')} ${f3(s.lmin || 0)}~${f3(s.lmax || 0)} mm${s.dt ? ` · Δt ${(+s.dt).toExponential(3)} s · ${T('질량 배율', 'mass scaling')} +${(+s.madd_pct).toFixed(0)} %` : ''}`] }); });
  J.contacts.forEach(c => items.push({ k: 'kc', set: `${ptitle.get(c.ssid) || c.ssid} ↔ ${ptitle.get(c.msid) || c.msid}`, nodes: pn(c.ssid).concat(pn(c.msid)), label: `${ptitle.get(c.ssid) || 'PART ' + c.ssid} ↔ ${ptitle.get(c.msid) || 'PART ' + c.msid} · μ ${c.fs}`,
    info: [`*${c.kind}${c.title ? ' (' + c.title + ')' : ''}`, `${T('슬레이브', 'slave')} PART ${c.ssid} · ${T('마스터', 'master')} PART ${c.msid}`, `FS ${c.fs} · FD ${c.fd} · DC ${c.dc} · VDC ${c.vdc} % · SOFT ${c.soft} · SFS ${c.sfs} · SFM ${c.sfm}`, T('수식: 155번 B4 (벌점 접촉·쿨롱 마찰 μ = FD + (FS−FD)e^(−DC·v))', 'Formula: doc 155 B4 (penalty contact, Coulomb friction)')] }));
  J.motions.forEach(m => items.push({ k: 'km', set: 'PART_' + m.pid, nodes: pn(m.pid), label: `${ptitle.get(m.pid) || 'PART ' + m.pid} · ${DOFK(m.dof)} ${VAD(m.vad)} ${T('강제', 'prescribed')}${m.death < 1e19 ? ' ~' + f3(m.death) + ' s' : ''}`,
    info: [`*BOUNDARY_PRESCRIBED_MOTION_RIGID · DOF ${m.dof} · VAD ${m.vad} · SF ${m.sf} · BIRTH ${m.birth} · DEATH ${m.death < 1e19 ? m.death : '-'}`, cvTxt(m.lcid)] }));
  J.rloads.forEach(m => items.push({ k: 'km', set: 'PART_' + m.pid, nodes: pn(m.pid), label: `${ptitle.get(m.pid) || 'PART ' + m.pid} · ${DOFK(m.dof)} ${T('힘', 'force')} (${T('곡선', 'curve')} ${m.lcid} × ${m.sf})`,
    info: [`*LOAD_RIGID_BODY · DOF ${m.dof} · SF ${m.sf}`, cvTxt(m.lcid)] }));
  J.checks.forEach(c => { const ns = new Set(); (c.elems || []).forEach(e => { const o = e * 5; for (let q = 1; q < 5; q++) ns.add(R.ids[R.sh[o + q]]); }); if (!ns.size && c.pid && c.lvl !== 'ok') pn(c.pid).forEach(n => ns.add(n));
    items.push({ k: 'kx', lvl: c.lvl, set: c.pid ? 'PART_' + c.pid : '', nodes: [...ns], label: `${{ err: T('오류', 'Error'), warn: T('주의', 'Warning'), ok: T('확인', 'OK') }[c.lvl] || c.lvl} · ${c.msg}` }); });
  const C = J.ctrl;
  MESH.set(IKEY, M); IMP = { fmt: 'k', kj: J, all: nodes, nsets, elsets: elset, lines: null, name, items, ty: 'LS-DYNA · ' + J.parts.length + ' PART', nn, ne, h: avgEdge(M), text, sw: [], order: [...R.ids], el, ek,
    ctrl: `${T('끝', 'end')} ${C.endtim} s · TSSFAC ${C.tssfac} · DT2MS ${C.dt2ms} · SLSFAC ${C.slsfac} · IHQ ${C.ihq}${C.adaptive ? ' · ADAPTIVE' : ''}${C.springback ? ' · SPRINGBACK' : ''}` };
  RES = null; DEF = 0; GROW = null; try { qualMesh(M).then(() => { redrawTree(); draw(); }).catch(() => { }); } catch (e) { }
  if (!FEM_ON) enterFem(); redrawTree(); draw(); fitImp();
  const nE = J.checks.filter(c => c.lvl === 'err').length, nW = J.checks.filter(c => c.lvl === 'warn').length;
  tell(T(`읽음: ${name} — 절점 ${fmtN(nn)}, 쉘 ${fmtN(ne)}, 파트 ${J.parts.length}, 접촉 ${J.contacts.length}, 운동·하중 ${J.motions.length + J.rloads.length} · 점검 오류 ${nE} · 주의 ${nW}. 트리 줄을 누르면 그 도메인이 빛납니다`,
    `Read ${name}: ${fmtN(nn)} nodes, ${fmtN(ne)} shells, ${J.parts.length} parts, ${J.contacts.length} contacts · ${nE} errors · ${nW} warnings`));
  return { nn, ne, parts: J.parts.length, contacts: J.contacts.length, motions: J.motions.length + J.rloads.length, errors: nE, warnings: nW };
}
function kSummary() { if (!IMP || IMP.fmt !== 'k') return null; const J = IMP.kj; return { name: IMP.name, ctrl: IMP.ctrl, parts: J.parts, contacts: J.contacts, motions: J.motions, rloads: J.rloads, checks: J.checks, stat: J.stat }; }
ACT.fem_open_k = async () => { const L = await pickTexts('.k,.key,.dyn'); if (!L.length) return; const main = L.find(f => KCASE.test(f.text)) || L[0];
  try { await importK(main.name, main.text, L.filter(f => f !== main)); } catch (e) { tell(T('.k 를 읽지 못했습니다: ', 'Cannot read .k: ') + (e.message || e)); } };
/* ───── 하모닉 응답 (141번 기획서) — ANSYS Harmonic Response 의 모드 중첩법과 같은 방식 ─────
   [풀기] = 고유 진동을 한 번 풀고(모드 φ·진동수·모드 힘 P_k = φᵀF), 응답은 화면에서 계산(femharm.js SWHarm) → 절점·주파수 범위·감쇠를 바꿔도 다시 풀지 않음.
   가진 = [힘]·[압력] 또는 바닥 가속(해석 옵션). 구속 = [고정](없으면 자유 물체). 결과 = 절점을 찍어 진폭·위상–주파수 그래프 */
let LASTFRD = '', HARM = null, LASTJ = null;   // LASTJ = 마지막 풀이 json (165번 energy 명령: 스텝별 ie·we)
const harmOpt = () => { const o = optGet(); return { n: o.modes, f1: +o.fmin || 0, f2: +o.fmax || 0, np: o.points, zeta: +o.zeta || 0, base: o.base || '', acc: +o.acc || 0 }; };
async function harmRun(o) {
  if (!window.SWHarm) throw new Error(T('하모닉 계산 파일(femharm.js)이 없습니다', 'femharm.js is missing'));
  if (o && Object.keys(o).length) optSet(o);
  const h = harmOpt(), n = Math.max(1, Math.min(50, h.n)); if (runWhere() === 'cloud') return sayBox(T('풀기 — 하모닉 응답', 'Solve — harmonic'), T('하모닉 응답은 「브라우저 안」이나 「내 PC(VS Code)」의 Rust 솔버로 풉니다 — [해석 옵션·솔버 설정]에서 실행 위치를 바꾸십시오', 'Harmonic response runs on the Rust solver (In the browser or My PC) — change it in Options & Solver'));
  const hi = { f1: h.f1 || 1, f2: h.f2 || 10000, np: h.np, zeta: h.zeta };
  const J = await solveWeb(runWhere(), { modal: n, harm: hi }); MODEL.type = 'frf'; MODEL.modal = { ...(MODEL.modal || {}), n };
  if (!J || !J.freq) return J;
  if (!J.pmod) { sayBox(T('하모닉 응답', 'Harmonic response'), T('이 솔버는 모드 힘을 내지 않습니다 — 브라우저 안 솔버(최신 판)로 푸십시오', 'This solver did not return modal forces — use the in-browser solver')); return J; }
  const M = SWHarm.parseModes(LASTFRD), fmaxMode = Math.max(...J.freq);
  const f2 = h.f2 > 0 ? h.f2 : Math.max(1, +(fmaxMode * 0.8).toPrecision(3)), f1 = h.f1 > 0 && h.f1 < f2 ? h.f1 : +(f2 / 200).toPrecision(2);
  const b = h.base && h.acc ? ['x', 'y', 'z'].map(k => k === h.base ? h.acc : 0) : null;
  HARM = { M, freq: J.freq.map(Number), pmod: J.pmod.map(Number), gamma: J.gamma, zeta: h.zeta, base: b, baseDir: h.base, acc: h.acc, f1, f2, np: h.np, node: null, dir: 'mag', kind: 'u', log: true, loads: hi.loads || 0, warn: [] };
  if (!HARM.loads && !b) HARM.warn.push(T('가진이 없습니다 — [힘]·[압력]을 넣거나 해석 옵션에서 바닥 가속을 고르십시오', 'No excitation — add a Force / Pressure or pick a base acceleration in the options'));
  if (fmaxMode < 1.5 * f2) HARM.warn.push(T(`가장 높은 모드 ${fmaxMode.toPrecision(4)} Hz 가 범위 최대의 1.5배보다 낮습니다 — 모드 수를 늘리면 더 정확합니다`, `Highest mode ${fmaxMode.toPrecision(4)} Hz is below 1.5 × the range maximum — more modes give a better answer`));
  MODEL.frf = { f1, f2, np: h.np, damp: { zeta: h.zeta }, base: h.base ? { dir: h.base, acc: h.acc } : undefined, out: null }; saveLS();
  // 처음 보여 줄 절점 = 범위 안 첫 봉우리에서 가장 크게 움직이는 곳
  const fpk = HARM.freq.find(f => f > f1 && f < f2) || (f1 + f2) / 2; try { HARM.node = SWHarm.shape(HARM, M, fpk).node; } catch (e) { HARM.node = M.ids[0]; }
  harmDlg(); const R = harmCurve(), pk = R ? SWHarm.peaks(R.f, R.y).slice(0, 3) : [];
  J.harmonic = { node: HARM.node, range_Hz: [f1, f2], zeta: h.zeta, peaks: pk.map(p => ({ f_Hz: +p.f.toPrecision(6), amp: +p.amp.toPrecision(5) })), warn: HARM.warn };
  return J;
}
const HKIND = () => ({ u: [T('변위', 'Displacement'), 'mm'], v: [T('속도', 'Velocity'), 'mm/s'], a: [T('가속도', 'Acceleration'), 'mm/s²'] });
const harmHM = () => ({ freq: HARM.freq, pmod: HARM.pmod, gamma: HARM.gamma, zeta: HARM.zeta, base: HARM.base });
function harmCurve() { if (!HARM || HARM.node == null) return null; const fs = SWHarm.freqList(harmHM(), HARM.f1, HARM.f2, HARM.np), R = SWHarm.frf(harmHM(), HARM.M, HARM.node, fs, HARM.kind); if (!R) return null;
  const d = HARM.dir; R.y = d === 'x' ? R.x : d === 'y' ? R.y : d === 'z' ? R.z : R.mag; R.p = d === 'x' ? R.px : d === 'y' ? R.py : d === 'z' ? R.pz : null; return R; }
// 그래프 (진폭: 로그·선형, 위상) — 고유 진동수 자리에 점선
function harmChart(fs, ys, yl, log, marks, col, yfix) {
  const W = 400, H = 200, L = 52, B = 28, Tp = 22, ok = ys.map(v => isFinite(v) && (!log || v > 0)); const fy = ys.filter((_, i) => ok[i]); if (!fy.length) return '';
  const tr = v => log ? Math.log10(v) : v; let y0 = yfix ? yfix[0] : Math.min(...fy.map(tr)), y1 = yfix ? yfix[1] : Math.max(...fy.map(tr)); if (log) { y0 = Math.floor(y0); y1 = Math.ceil(y1 + 1e-9); if (y1 - y0 > 8) y0 = y1 - 8; } else if (!yfix) { y0 = Math.min(0, y0); } if (y1 <= y0) y1 = y0 + 1;
  const x0 = fs[0], x1 = fs[fs.length - 1], X = x => L + (x - x0) / ((x1 - x0) || 1) * (W - L - 20), Y = v => H - B - (Math.max(y0, Math.min(y1, tr(v))) - y0) / (y1 - y0) * (H - B - Tp);
  const pts = fs.map((f, i) => ok[i] ? X(f).toFixed(1) + ',' + Y(ys[i]).toFixed(1) : null).filter(Boolean).join(' ');
  let g = ''; const nt = log ? Math.min(8, y1 - y0) : 4; for (let k = 0; k <= nt; k++) { const v = y0 + (y1 - y0) * k / nt, yy = H - B - (v - y0) / (y1 - y0) * (H - B - Tp); g += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - 20}" y2="${yy.toFixed(1)}" stroke="#e3e6ee"/><text x="${L - 4}" y="${(yy + 3.5).toFixed(1)}" font-size="10" text-anchor="end" fill="#333">${log ? '1e' + Math.round(v) : (Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(1) : +v.toPrecision(3))}</text>`; }
  for (let k = 0; k <= 4; k++) { const f = x0 + (x1 - x0) * k / 4; g += `<text x="${X(f).toFixed(1)}" y="${H - B + 12}" font-size="10" text-anchor="middle" fill="#333">${+f.toPrecision(3)}</text>`; }
  const mk = (marks || []).filter(f => f > x0 && f < x1).map(f => `<line x1="${X(f).toFixed(1)}" y1="${Tp}" x2="${X(f).toFixed(1)}" y2="${H - B}" stroke="#e8402a" stroke-dasharray="3 3" opacity=".55"/>`).join('');
  return `<svg class="harmsvg" width="${W}" height="${H}" style="background:#fff;border:1px solid #ccd;display:block;margin:4px 0">${g}${mk}<polyline fill="none" stroke="${col}" stroke-width="1.6" points="${pts}"/><line x1="${L}" y1="${H - B}" x2="${W - 20}" y2="${H - B}" stroke="#555"/><line x1="${L}" y1="${Tp}" x2="${L}" y2="${H - B}" stroke="#555"/><text x="${(L + W) / 2}" y="${H - 2}" font-size="10.5" text-anchor="middle">${T('주파수 Hz', 'Frequency Hz')}</text><text x="4" y="11" font-size="10.5">${esc(yl)}</text></svg>`;
}
function harmNodeXYZ(id) { let off = 0, out = null; const IM = MESH.get(IKEY); if (IM && IM.ids) { const i = Array.prototype.indexOf.call(IM.ids, id); return i >= 0 ? [IM.nodes[i * 3], IM.nodes[i * 3 + 1], IM.nodes[i * 3 + 2]] : null; }
  const o2 = ORD2(); MODEL.parts.filter(p => MESH.has(p.comp)).forEach(p => { const M = MESH.get(p.comp), nn = M.nodes.length / 3, cnt = (o2 ? M.nodes2.length : M.nodes.length) / 3; const i = id - off - 1; if (!out && i >= 0 && i < nn) out = [M.nodes[i * 3], M.nodes[i * 3 + 1], M.nodes[i * 3 + 2]]; off += cnt; }); return out; }
function harmNodeNear(p) { let off = 0, best = null, bd = 1e300; const IM = MESH.get(IKEY), o2 = ORD2();
  const scan = (M, idOf) => { const nn = M.nodes.length / 3; for (let i = 0; i < nn; i++) { const d = (M.nodes[i * 3] - p[0]) ** 2 + (M.nodes[i * 3 + 1] - p[1]) ** 2 + (M.nodes[i * 3 + 2] - p[2]) ** 2; if (d < bd) { bd = d; best = idOf(i); } } };
  if (IM && IM.ids) scan(IM, i => IM.ids[i]); else MODEL.parts.filter(q => MESH.has(q.comp)).forEach(q => { const M = MESH.get(q.comp), o = off; scan(M, i => o + i + 1); off += (o2 ? M.nodes2.length : M.nodes.length) / 3; });
  return best; }
function harmPick(h, M) { if (!HARM) return; let id = null, bd = 1e300;
  if (M && M.btri && h.f != null) { let off = 0; const IM = MESH.get(IKEY), o2 = ORD2(); if (!(IM && IM.ids)) for (const q of MODEL.parts.filter(q => MESH.has(q.comp))) { if (q.comp === h.comp) break; const m = MESH.get(q.comp); off += (o2 ? m.nodes2.length : m.nodes.length) / 3; }
    for (let k = 0; k < 3; k++) { const v = M.btri[h.f * 3 + k], d = Math.hypot(M.nodes[v * 3] - h.p[0], M.nodes[v * 3 + 1] - h.p[1], M.nodes[v * 3 + 2] - h.p[2]); if (d < bd) { bd = d; id = M.ids ? M.ids[v] : off + v + 1; } } }
  if (id == null) id = harmNodeNear(h.p); if (id == null || !HARM.M.at.has(id)) return tell(T('이 자리의 절점은 결과에 없습니다', 'No result at this node'));
  HARM.node = id; if (MODEL.frf) MODEL.frf.out = id; harmDlg(); }
function harmDlg() {
  if (!HARM) return; const R0 = (() => { if (HARM.node == null) return null; const fs = SWHarm.freqList(harmHM(), HARM.f1, HARM.f2, HARM.np); return SWHarm.frf(harmHM(), HARM.M, HARM.node, fs, HARM.kind); })();
  const K = HKIND(), k = K[HARM.kind], d = HARM.dir, ys = R0 ? (d === 'x' ? R0.x : d === 'y' ? R0.y : d === 'z' ? R0.z : R0.mag) : [], ph = R0 && d !== 'mag' ? (d === 'x' ? R0.px : d === 'y' ? R0.py : R0.pz) : null;
  const pk = R0 ? SWHarm.peaks(R0.f, ys).slice(0, 4) : [], xyz = HARM.node != null ? harmNodeXYZ(HARM.node) : null, on = TOOL === 'fem_harm';
  const sel = (key, list, cur) => `<select data-k="${key}">${list.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  let html = (HARM.warn.length ? `<p class="nt" style="color:#b45309">⚠ ${HARM.warn.map(esc).join('<br>⚠ ')}</p>` : '')
    + `<p class="nt">${T('모드', 'Modes')} ${HARM.freq.length} (${HARM.freq.slice(0, 6).map(f => (+f).toPrecision(4)).join(', ')}${HARM.freq.length > 6 ? ' …' : ''} Hz) · ${T('가진', 'excitation')}: ${HARM.loads ? T('힘·압력', 'force / pressure') : ''}${HARM.loads && HARM.base ? ' + ' : ''}${HARM.base ? T('바닥 가속 ', 'base accel ') + HARM.baseDir.toUpperCase() + ' ' + HARM.acc + ' mm/s²' : ''}${!HARM.loads && !HARM.base ? T('없음', 'none') : ''}</p>`
    + `<label>${T('절점 ', 'Node ')}<input data-k="node" value="${HARM.node == null ? '' : HARM.node}" style="width:70px"></label> <button type="button" data-st="pick" class="${on ? 'on' : ''}" style="${on ? 'background:#f97316;color:#fff' : ''}">${on ? T('찍는 중 — 격자를 누르십시오 (Esc 끝)', 'Picking — click the mesh (Esc to stop)') : T('3D 에서 절점 찍기', 'Pick node in 3D')}</button>${xyz ? ` <small>(${xyz.map(f3).join(', ')})</small>` : ''}<br>`
    + `<label>${T('볼 값 ', 'Quantity ')}${sel('kind', Object.keys(K).map(q => [q, K[q][0] + ' ' + K[q][1]]), HARM.kind)}</label> <label>${T('방향 ', 'Direction ')}${sel('dir', [['mag', T('합 (크기)', 'Total')], ['x', 'X'], ['y', 'Y'], ['z', 'Z']], d)}</label> <label><input type="checkbox" data-k="log"${HARM.log ? ' checked' : ''}> ${T('로그 눈금', 'log scale')}</label><br>`
    + `<label>${T('주파수 ', 'Frequency ')}<input data-k="f1" value="${HARM.f1}" style="width:64px"> ~ <input data-k="f2" value="${HARM.f2}" style="width:64px"> Hz</label> <label>${T('점 수 ', 'points ')}<input data-k="np" value="${HARM.np}" style="width:50px"></label> <label>ζ <input data-k="zeta" value="${HARM.zeta}" style="width:54px"></label>`
    + (R0 ? harmChart(R0.f, ys, `${T('진폭', 'Amplitude')} ${k[0]} ${k[1]}`, HARM.log, HARM.freq, '#1a6be0') + (ph ? harmChart(R0.f, ph, T('위상 °', 'Phase °'), false, HARM.freq, '#d2691e', [-180, 180]) : `<p class="nt" style="margin:0">${T('위상은 방향 X·Y·Z 를 고르면 나옵니다', 'Pick direction X / Y / Z to see the phase')}</p>`) : `<p class="nt">${T('절점을 찍으십시오', 'Pick a node')}</p>`)
    + (pk.length ? `<p class="nt" style="margin:2px 0"><b>${T('봉우리(공진)', 'Peaks')}</b>: ${pk.map(p => `<a href="#" data-pf="${p.f}">${(+p.f).toPrecision(5)} Hz</a> → ${p.amp.toExponential(3)} ${k[1]}`).join(' · ')}</p>` : '')
    + `<p class="nt" style="margin:4px 0"><label>${T('변형 모양을 볼 주파수 ', 'Shape at ')}<input data-k="fs" value="${HARM.fs != null ? HARM.fs : (pk[0] ? +(+pk[0].f).toPrecision(6) : '')}" style="width:70px"> Hz</label> <button type="button" data-st="shape">${T('이 주파수의 변형 모양 보기', 'Show deformed shape')}</button> <button type="button" data-st="csv">${T('CSV 저장', 'Save CSV')}</button></p>`;
  if (!$id('femwin-harm')) { const rw = $id('femwin-res'); if (rw) rw.remove(); }   /* 처음 뜰 때 결과 창을 닫아 오른쪽 끝에 놓음 — 모델을 가리지 않게 */
  const b = fwin('harm', T('하모닉 응답 — 절점 응답 그래프', 'Harmonic response — node frequency response'), html); requestAnimationFrame(() => draw());
  const w = $id('femwin-harm'); if (w && !w.dataset.hk) { w.dataset.hk = 1; const stop = () => { if (TOOL === 'fem_harm') setTool(null); requestAnimationFrame(() => draw()); }; w.querySelector('.dt button').addEventListener('click', stop); w.querySelector('[data-a=close]').addEventListener('click', stop); }
  const g = q => b.querySelector(`[data-k=${q}]`);
  g('node').onchange = () => { const id = +g('node').value; if (!HARM.M.at.has(id)) { tell(T('그 번호의 절점이 결과에 없습니다', 'No such node in the result')); g('node').value = HARM.node; return; } HARM.node = id; if (MODEL.frf) MODEL.frf.out = id; harmDlg(); };
  g('kind').onchange = () => { HARM.kind = g('kind').value; harmDlg(); }; g('dir').onchange = () => { HARM.dir = g('dir').value; harmDlg(); }; g('log').onchange = () => { HARM.log = g('log').checked; harmDlg(); };
  ['f1', 'f2', 'np', 'zeta'].forEach(q => { g(q).onchange = () => { let f1 = +g('f1').value, f2 = +g('f2').value, np = Math.round(+g('np').value), z = +g('zeta').value; if (z >= 1) z /= 100;
    if (!(f2 > f1 && f1 >= 0 && np >= 2 && z >= 0)) { tell(T('주파수 범위·점 수·감쇠비를 확인하십시오', 'Check the range, points and damping')); return harmDlg(); } if (f1 <= 0) f1 = f2 / 1000;
    Object.assign(HARM, { f1, f2, np: Math.min(5000, np), zeta: z }); optSet({ fmin: f1, fmax: f2, points: HARM.np, zeta: z }); if (MODEL.frf) Object.assign(MODEL.frf, { f1, f2, np: HARM.np, damp: { zeta: z } }); harmDlg(); }; });
  g('fs').onchange = () => { HARM.fs = +g('fs').value || null; };
  b.querySelectorAll('[data-pf]').forEach(a => { a.onclick = e => { e.preventDefault(); HARM.fs = +(+a.dataset.pf).toPrecision(6); g('fs').value = HARM.fs; }; });
  b.querySelector('[data-st=pick]').onclick = () => { setTool(TOOL === 'fem_harm' ? null : 'fem_harm'); if (TOOL === 'fem_harm' && SHOW === 0) { SHOW = 3; } harmDlg(); };
  b.querySelector('[data-st=shape]').onclick = () => { try { harmShape(+g('fs').value); } catch (e) { tell(String(e.message || e)); } };
  b.querySelector('[data-st=csv]').onclick = () => dl(`harmonic_node${HARM.node}.csv`, harmCsvText());
}
function harmCsvText() { if (!HARM || HARM.node == null) return ''; const fs = SWHarm.freqList(harmHM(), HARM.f1, HARM.f2, HARM.np), R = SWHarm.frf(harmHM(), HARM.M, HARM.node, fs, HARM.kind), u = HKIND()[HARM.kind][1];
  const L = [`# harmonic response (mode superposition), node ${HARM.node}, unit ${u}, zeta ${HARM.zeta}, modes ${HARM.freq.length}`, 'freq_Hz,amp_x,amp_y,amp_z,amp_total,phase_x_deg,phase_y_deg,phase_z_deg'];
  R.f.forEach((f, i) => L.push([f.toPrecision(8), R.x[i].toExponential(6), R.y[i].toExponential(6), R.z[i].toExponential(6), R.mag[i].toExponential(6), R.px[i].toFixed(2), R.py[i].toFixed(2), R.pz[i].toFixed(2)].join(','))); return L.join('\n') + '\n'; }
// 한 주파수의 변형 모양을 결과 색·변형으로 (ANSYS 의 Total Deformation at frequency)
function harmShape(f) { if (!HARM) throw new Error(T('하모닉 결과가 없습니다 — 먼저 푸십시오', 'no harmonic result — solve first')); if (!(f > 0)) throw new Error(T('주파수(Hz)를 넣으십시오', 'give a frequency in Hz'));
  const S = SWHarm.shape(harmHM(), HARM.M, f), ids = HARM.M.ids, rows = ids.map((id, i) => [id, S.re[i * 3], S.re[i * 3 + 1], S.re[i * 3 + 2]]); HARM.fs = f;
  RES = { name: T(`하모닉 ${(+f).toPrecision(5)} Hz 변형 모양`, `harmonic shape at ${(+f).toPrecision(5)} Hz`), cols: ['node', 'ux', 'uy', 'uz'], rows, col: '|u|' }; applyRes();
  if (!(DEF > 0)) { let L = 0; MESH.forEach(M => { const lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; for (let i = 0; i < M.nodes.length; i += 3) for (let k = 0; k < 3; k++) { const v = M.nodes[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } if (hi[0] >= lo[0]) L = Math.max(L, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])); }); if (S.max > 0 && L > 0) { DEF = +(0.1 * L / S.max).toPrecision(2); MESH.forEach(M => { M.gl = null; }); draw(); } }
  resDlg(); tell(T(`${(+f).toPrecision(5)} Hz 변형 모양 — 최대 진폭 ${S.max.toExponential(3)} mm (절점 ${S.node})`, `Shape at ${(+f).toPrecision(5)} Hz — max amplitude ${S.max.toExponential(3)} mm (node ${S.node})`)); return { f_Hz: f, max: S.max, node: S.node }; }
// 글 명령용: 절점(번호 또는 좌표)·방향·종류를 정해 봉우리 표를 돌려줌
function harmResponse(o) { if (!HARM) throw new Error(T('하모닉 결과가 없습니다 — fem harmonic 먼저', 'no harmonic result — run fem harmonic first')); o = o || {};
  if (o.node != null && o.node !== '') { const id = +o.node; if (!HARM.M.at.has(id)) throw new Error(T('그 번호의 절점이 결과에 없습니다: ', 'no such node: ') + o.node); HARM.node = id; }
  else if (o.at) { const p = String(o.at).split(',').map(Number); if (p.length < 2 || p.some(x => !isFinite(x))) throw new Error('at=x,y,z'); while (p.length < 3) p.push(0); const id = harmNodeNear(p); if (id == null || !HARM.M.at.has(id)) throw new Error(T('가까운 절점을 찾지 못했습니다', 'no node near that point')); HARM.node = id; }
  if (o.dir) { const d = String(o.dir).toLowerCase(); if (!/^(x|y|z|mag|total)$/.test(d)) throw new Error('dir = x | y | z | mag'); HARM.dir = d === 'total' ? 'mag' : d; }
  if (o.kind) { const q = { u: 'u', disp: 'u', v: 'v', vel: 'v', a: 'a', acc: 'a' }[String(o.kind).toLowerCase()]; if (!q) throw new Error('kind = u | v | a'); HARM.kind = q; }
  if (MODEL.frf) MODEL.frf.out = HARM.node; harmDlg();
  const fs = SWHarm.freqList(harmHM(), HARM.f1, HARM.f2, HARM.np), R = SWHarm.frf(harmHM(), HARM.M, HARM.node, fs, HARM.kind), d = HARM.dir, ys = d === 'x' ? R.x : d === 'y' ? R.y : d === 'z' ? R.z : R.mag;
  return { node: HARM.node, xyz: harmNodeXYZ(HARM.node), dir: d, kind: HARM.kind, unit: HKIND()[HARM.kind][1], range_Hz: [HARM.f1, HARM.f2], zeta: HARM.zeta, points: fs.length,
    peaks: SWHarm.peaks(R.f, ys).slice(0, 5).map(p => ({ f_Hz: +p.f.toPrecision(6), amp: +p.amp.toPrecision(5) })), natural_Hz: HARM.freq.map(f => +f.toPrecision(6)), csv: o.csv ? harmCsvText() : undefined };
}

/* ───── 164번 APDL 식 글 명령 창구 (대표님 12/25 "화면을 보지 않고 커맨드로 — ANSYS APDL 처럼, 격자를 찍어 옮기는 것까지") ─────
   번호 = 풀이 .inp 번호(파트 순서대로 이어 붙임, 2차면 중간 절점 포함). 읽은 .inp 면 그 파일 번호. 좌표 = .inp 좌표(파트 좌표).
   ext/fem/femcmd.js 가 nsel·nlist·esel·elist·nmodif·cm·d·f·prnsol·get·path·post·cdwrite·cdread 로 씀. */
const APDL = (() => {
  let NS = null, ES = null, SIG = '';                       // 고른 절점·요소 번호 Set (null = 전부)
  const o2 = () => ORD2() && phys() !== 'em_static';
  function blocks() {
    if (MESH.has(IKEY) && IMP && IMP.all && !MODEL.parts.some(p => MESH.has(p.comp))) return [{ imp: true, comp: IKEY, name: (IMP.name || 'imported').split('/').pop(), M: MESH.get(IKEY) }];
    const L = []; let nb = 0, eb = 0;
    MODEL.parts.filter(p => MESH.has(p.comp)).forEach(p => { const M = MESH.get(p.comp), q = o2(), X = q && M.nodes2 ? M.nodes2 : M.nodes, per = q && M.E2 ? M.per2 : M.per1, E = q && M.E2 ? M.E2 : M.E1;
      const b = { comp: p.comp, name: p.name, p, M, X, nn: X.length / 3, nc: M.nodes.length / 3, nb, eb, E: E || new Uint32Array(0), per: per || 1, ty: (q && M.E2 ? M.ty2 : M.ty1) || (M.shell ? 'S3' : 'C3D4') };
      b.ne = b.E.length / b.per; nb += b.nn; eb += b.ne; L.push(b); });
    return L; }
  // 읽은 .inp 요소: 원문 *ELEMENT 에서 (한 번만)
  let IEL = null, IELT = null;
  function impElems() { if (IEL && IELT === IMP.text) return IEL; IEL = []; IELT = IMP.text; let ty = null, cont = null;
    for (const raw of String(IMP.text || '').split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('**')) continue;
      if (l[0] === '*') { const m = /^\*ELEMENT\b.*TYPE\s*=\s*([A-Z0-9]+)/i.exec(l); ty = m ? m[1].toUpperCase() : null; cont = null; continue; }
      if (!ty) continue; const f = l.split(',').map(x => x.trim()).filter(x => x !== '').map(Number);
      if (cont) { cont.n.push(...f); if (!raw.trim().endsWith(',')) cont = null; continue; }
      const e = { id: f[0], ty, n: f.slice(1) }; IEL.push(e); if (raw.trim().endsWith(',')) cont = e; }
    return IEL; }
  const sig = () => blocks().map(b => b.comp + ':' + (b.imp ? IMP.nn : b.nn)).join('|') + '#' + (MODEL.order || 1);
  const check = () => { const s = sig(); if (s !== SIG) { SIG = s; NS = null; ES = null; } };
  function eachNode(f) { for (const b of blocks()) { if (b.imp) { for (const [id, p] of IMP.all) f(id, p, b, null); continue; } for (let i = 0; i < b.nn; i++) f(b.nb + i + 1, [b.X[i * 3], b.X[i * 3 + 1], b.X[i * 3 + 2]], b, i); } }
  function eachElem(f) { for (const b of blocks()) { if (b.imp) { impElems().forEach(e => f(e.id, e.ty, e.n, b)); continue; } for (let e = 0; e < b.ne; e++) { const n = []; for (let k = 0; k < b.per; k++) n.push(b.nb + b.E[e * b.per + k] + 1); f(b.eb + e + 1, b.ty, n, b); } } }
  function nodeAt(id) { id = +id; for (const b of blocks()) { if (b.imp) { const p = IMP.all.get(id); if (p) return { id, p: p.slice(), b, i: null }; continue; } if (id > b.nb && id <= b.nb + b.nn) { const i = id - b.nb - 1; return { id, p: [b.X[i * 3], b.X[i * 3 + 1], b.X[i * 3 + 2]], b, i }; } } return null; }
  const nCount = () => { let n = 0; eachNode(() => n++); return n; };
  const nSel = () => { check(); if (NS) return NS; const s = new Set(); eachNode(id => s.add(id)); return s; };
  const eSel = () => { check(); if (ES) return ES; const s = new Set(); eachElem(id => s.add(id)); return s; };
  // mode: s 새로 · r 좁히기 · a 더하기 · u 빼기 · all · none.  hit(id, p, b) → 참이면 해당
  function nsel(mode, hit) { check(); if (!blocks().length) throw new Error(T('격자가 없습니다 — fem mesh(또는 cdread) 먼저', 'no mesh — fem mesh (or cdread) first'));
    if (mode === 'all') { NS = null; return nSel().size; } if (mode === 'none') { NS = new Set(); return 0; }
    const cur = nSel(), out = mode === 's' ? new Set() : new Set(cur);
    eachNode((id, p, b) => { const h = hit(id, p, b); if (!h) return; if (mode === 's') out.add(id); else if (mode === 'a') out.add(id); else if (mode === 'u') out.delete(id); });
    if (mode === 'r') { for (const id of [...out]) { const n = nodeAt(id); if (!n || !hit(id, n.p, n.b)) out.delete(id); } }
    NS = out; return out.size; }
  function esel(mode, hit) { check(); if (mode === 'all') { ES = null; return eSel().size; } if (mode === 'none') { ES = new Set(); return 0; }
    const cur = eSel(), out = mode === 's' ? new Set() : new Set(cur), N = nSel();
    eachElem((id, ty, n, b) => { const h = hit(id, ty, n, b, N); if (mode === 'r') { if (!h) out.delete(id); return; } if (!h) return; if (mode === 'u') out.delete(id); else out.add(id); });
    ES = out; return out.size; }
  // 가까운 절점 k 개
  function near(p, k) { const L = []; eachNode((id, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (L.length < k || d < L[L.length - 1].d) { L.push({ id, d }); L.sort((a, c) => a.d - c.d); if (L.length > k) L.pop(); } }); return L; }
  // 결과 행: 절점 번호 → {col: 값}
  let RB = null, RBR = null;
  function resRow(id) { if (!RES || !RES.rows) return null; if (RBR !== RES) { RB = new Map(); RES.rows.forEach(r => RB.set(r[0], r)); RBR = RES; } const r = RB.get(+id); if (!r) return null; const o = {}; RES.cols.forEach((c, i) => { if (c !== 'node') o[c] = r[i]; }); if (o.ux != null) o.usum = Math.hypot(o.ux || 0, o.uy || 0, o.uz || 0); return o; }
  // 절점 옮기기 (CAD 격자만). to = [x,y,z] 절대 또는 d = [dx,dy,dz]
  function nmodif(ids, to, d) { let n = 0; const touched = new Set();
    for (const id of ids) { const a = nodeAt(id); if (!a) continue; if (a.b.imp) throw new Error(T('읽은 .inp 격자는 파일을 고쳐 cdread 로 다시 읽으십시오', 'imported .inp mesh: edit the file and cdread it again'));
      const b = a.b, i = a.i, q = to ? to.slice() : [a.p[0] + d[0], a.p[1] + d[1], a.p[2] + d[2]];
      const put = A => { if (A && i * 3 + 2 < A.length) { A[i * 3] = q[0]; A[i * 3 + 1] = q[1]; A[i * 3 + 2] = q[2]; } };
      put(b.X); if (b.X !== b.M.nodes && i < b.nc) put(b.M.nodes); if (b.X === b.M.nodes && b.M.nodes2) put(b.M.nodes2);
      b.M.gl = null; b.M.edited = true; touched.add(b.name); n++; }
    if (n) { if (RES) { RES = null; MESH.forEach(M => { M.res = null; M.du = null; M.gl = null; }); markBars(); } redrawTree(); draw(); }
    return { n, parts: [...touched] }; }
  // 고른 절점 → 절점 세트 (파트마다 하나; 2차 중간 절점은 세트 기준이 꼭짓점이라 뺌)
  function cm(name) { MX(); const by = new Map(); let mid = 0;
    for (const id of nSel()) { const a = nodeAt(id); if (!a) continue; const key = a.b.comp; if (!by.has(key)) by.set(key, []); if (a.b.imp) by.get(key).push(id); else if (a.i < a.b.nc) by.get(key).push(a.i); else mid++; }
    if (!by.size) throw new Error(T('고른 절점이 없습니다 — nsel 먼저', 'no nodes selected — nsel first'));
    const made = []; let k = 0;
    by.forEach((ids, comp) => { const nm = k++ ? name + '_' + (k) : name; let s = MODEL.nsets.find(x => x.name.toUpperCase() === nm.toUpperCase()); if (!s) { s = { id: nid(), name: nm, comp, ids: [], mode: 'code' }; MODEL.nsets.push(s); } s.comp = comp; s.ids = ids; made.push({ name: nm, n: ids.length }); });
    saveLS(); redrawTree(); draw(); return { made, mid }; }
  // 세트 구속·하중 (nbcs). type fixed|disp|force, v = {1..6: 값}
  function setBc(set, type, v, nameIn, amp) { MX(); if (!findSet(set)) throw new Error(T('세트 없음: ', 'no set: ') + set + T(' — cm 으로 먼저 만드십시오', ' — make it with cm'));
    const pre = type === 'force' ? 'F' : type === 'fixed' ? 'D_fix' : 'D'; let c = nameIn && MODEL.nbcs.find(x => x.name === nameIn);
    if (!c) { c = { id: nid(), name: nameIn || nextNo(MODEL.nbcs, pre + '_' + set), set, type, v: {}, amp: '' }; MODEL.nbcs.push(c); }
    if (amp) { MX(); if (!MODEL.amps.some(a => a.name.toUpperCase() === String(amp).toUpperCase())) throw new Error(T('시간 함수 없음: ', 'no amplitude: ') + amp + T(' — amp 로 먼저', ' — define it with amp')); }
    c.set = set; c.type = type; c.v = v; c.amp = amp ? MODEL.amps.find(a => a.name.toUpperCase() === String(amp).toUpperCase()).name : ''; saveLS(); redrawTree(); draw(); return c; }
  // 164번 2차: 스텝(결과 증분·단계) — APDL SET
  const steps = () => (STG && STG.list.length ? STG.list.map((s, i) => ({ i: i + 1, label: stLabel(s), at: i === STG.at })) : RES ? [{ i: 1, label: RES.name || T('결과', 'result'), at: true }] : []);
  async function setStep(k) { if ((!STG || !STG.list.length) && RES && /^(first|last|1|next|prev)$/.test(String(k))) return { i: 1, n: 1, label: RES.name || '' }; if (!STG || !STG.list.length) throw new Error(T('스텝이 있는 결과가 없습니다 — analysis solve 또는 post file', 'no stepped result — solve or post file first')); const n = STG.list.length;
    const i = k === 'first' ? 0 : k === 'last' ? n - 1 : k === 'next' ? Math.min(n - 1, STG.at + 1) : k === 'prev' ? Math.max(0, STG.at - 1) : (+k - 1);
    if (!(i >= 0 && i < n)) throw new Error(T(`스텝 번호 1~${n}`, `step 1–${n}`)); await loadStage(i, true); return { i: i + 1, n, label: stLabel(STG.list[i]) }; }
  // 결과 파일 글(.frd·SWRES·csv) 읽기
  async function loadResText(name, text) { if (!MESH.size) throw new Error(T('격자가 없습니다 — fem mesh 또는 cdread 로 같은 격자를 먼저', 'no mesh — fem mesh or cdread the same model first')); await loadFolder([{ name, path: name, text }], true); return steps().length; }
  // 기준점(RP)·세트 커플링·시간 함수
  function rp(name, p, fromSet) { MX(); let c = null; if (fromSet) { const s = findSet(fromSet); if (!s) throw new Error(T('세트 없음: ', 'no set: ') + fromSet); c = fitSetCircle(s); if (c) p = c.c.slice(); else { const P = setPts(s); if (!P.length) throw new Error(T('세트가 비었습니다', 'empty set')); p = [0, 1, 2].map(k => P.reduce((a, q) => a + q[k], 0) / P.length); } }
    let r = MODEL.rps.find(x => x.name.toUpperCase() === name.toUpperCase()); if (!r) { r = { id: nid(), name, p }; MODEL.rps.push(r); } r.p = p; if (fromSet) { r.from = fromSet; if (c && c.r) r.d = 2 * c.r; } saveLS(); redrawTree(); draw(); return { name: r.name, p: r.p.slice(), d: r.d }; }
  function couple(name, set, rpName, kind, dofs) { MX(); if (typeof dofs === 'string') { const m = /^([1-6])(?:-([1-6]))?$/.exec(dofs); const a = +m[1], b = m[2] ? +m[2] : a; dofs = []; for (let k = a; k <= b; k++) dofs.push(k); } if (!findSet(set)) throw new Error(T('세트 없음: ', 'no set: ') + set); const r = findSet(rpName); if (!r) throw new Error(T('기준점 없음: ', 'no reference point: ') + rpName + T(' — rp 로 먼저', ' — make it with rp'));
    let c = MODEL.scps.find(x => x.name === name); if (!c) { c = { id: nid(), name, set, rp: r.name, kind, dofs }; MODEL.scps.push(c); } Object.assign(c, { set, rp: r.name, kind, dofs }); saveLS(); redrawTree(); draw(); return c; }
  function setVolt(set, volt) { const c = setBc(set, 'volt', {}); c.volt = +volt; saveLS(); return c; }
  function amp(name, pts) { MX(); let a = MODEL.amps.find(x => x.name.toUpperCase() === name.toUpperCase()); if (!a) { a = { id: nid(), name, pts }; MODEL.amps.push(a); } a.pts = pts; saveLS(); redrawTree(); return a; }
  const delBc = set => { MX(); const n0 = MODEL.nbcs.length; MODEL.nbcs = MODEL.nbcs.filter(c => c.set.toUpperCase() !== String(set).toUpperCase()); saveLS(); redrawTree(); draw(); return n0 - MODEL.nbcs.length; };
  const resWin = on => { if (on) { if (!RES) throw new Error(T('결과가 없습니다 — analysis solve 먼저', 'no result — analysis solve first')); resDlg(); } else { const w = $id('femwin-res'); if (w) w.remove(); } };
  return { lastFrd: () => LASTFRD, setVolt, steps, setStep, loadResText, rp, couple, amp, couplings: () => { MX(); return MODEL.scps.map(c => ({ name: c.name, set: c.set, rp: c.rp, kind: c.kind, dofs: c.dofs })); }, amps: () => { MX(); return MODEL.amps.map(a => ({ name: a.name, pts: a.pts })); }, rps: () => { MX(); return MODEL.rps.map(r => ({ name: r.name, p: r.p })); }, blocks, eachNode, eachElem, nodeAt, nSel, eSel, nsel, esel, near, resRow, nmodif, cm, setBc, delBc, resWin, nCount, sets: () => setList().map(s => ({ name: s.name, n: s.rp ? 1 : s.ids.length, rp: !!s.rp, inp: !!s.inp })), setN: n => { const s = findSet(n); if (!s) return 0; if (s.rp) return 1; if (s.comp === IKEY || !(MODEL.order === 2 && phys() !== 'em_static')) return s.ids.length; const M = MESH.get(s.comp); if (!M) return s.ids.length; const on = new Set(s.ids); let k = on.size; midMap(M).forEach((m, key) => { const a = Math.floor(key / 4194304), c = key % 4194304; if (on.has(a) && on.has(c)) k++; }); return k; },   /* .inp 에 나가는 세트 절점 수(2차면 양 끝이 든 중간 절점 포함) */ setRaw: n => { const s = findSet(n); return s && !s.rp ? { name: s.name, comp: s.comp, ids: s.ids } : null; }, bcs: () => { MX(); return MODEL.nbcs.map(c => ({ name: c.name, set: c.set, type: c.type, v: c.v, amp: c.amp || '' })); }, res: () => RES && { name: RES.name, cols: RES.cols.filter(c => c !== 'node'), summary: RES.summary || null }, phys: () => phys(), rainbow, range: () => [rLo(), rHi()], resCol: () => RES && RES.col, redraw: () => draw(), isSel: () => (check(), NS != null), isESel: () => (check(), ES != null) };
})();
/* 12/27 186번: 푸는 중 변위를 바로 3D 에(비선형 증분마다) · 보고서 그림 */
let LIVEU = null;
function liveU(ids, u, ndf) { const rows = new Array(ids.length); for (let i = 0; i < ids.length; i++) rows[i] = [ids[i], u[i * ndf], u[i * ndf + 1], ndf > 2 ? u[i * ndf + 2] : 0]; if (!LIVEU) { LIVEU = 1; DEF = DEF || 1; } RES = { name: T('푸는 중', 'solving'), cols: ['node', 'ux', 'uy', 'uz'], rows, col: '|u|' }; applyRes(); }
function snap(w) { if (!FEM_ON || !gl || !cv || !cv.clientWidth) return null; const c = document.createElement('canvas'), W = w || 1400, cam0 = CAMO; let lo = [1e300, 1e300, 1e300], hi = lo.map(v => -v);
  MESH.forEach(M => { const D = RES && DEF > 0 && M.du; for (let i = 0; i < M.nodes.length; i++) { const v = M.nodes[i] + (D ? DEF * D[i] : 0), a = i % 3; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; } }); if (ECAM && hi[0] >= lo[0]) { const R = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2; CAMO = { ...ECAM, t: lo.map((v, i) => (v + hi[i]) / 2), dist: Math.max(1e-3, R) / Math.tan((ECAM.fov || 0.6) / 2) * 1.12 }; }   // 보고서 그림은 모델이 가득 차게
  drawNow(); const k = W / cv.width; c.width = W; c.height = Math.round(cv.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0, c.width, c.height); CAMO = cam0; draw();
  if (RES) { const q = W / 1400; for (let i = 0; i < 100; i++) { g.fillStyle = `rgb(${rainbow(1 - i / 99).map(v => Math.round(v * 255)).join(',')})`; g.fillRect(40 * q, (90 + 3 * i) * q, 28 * q, 4 * q); } g.fillStyle = '#111'; g.font = `600 ${26 * q}px "Malgun Gothic","Noto Sans KR",sans-serif`; g.fillText(colName(RES.col), 40 * q, 62 * q); g.font = `${24 * q}px "Malgun Gothic","Noto Sans KR",sans-serif`; g.fillText(f3(rHi()), 78 * q, 106 * q); g.fillText(f3(rLo()), 78 * q, 390 * q); } return c; }
window.SWFem = { liveU, snap, bcName, refitElems, apdl: APDL, em: { solve: () => emSolve(), summary: () => EMSUM, last: () => LASTEM, save: w => emSave(w), text: () => (LASTEM ? emText(JSON.parse(LASTEM.files["result.json"] || "{}")) : "") }, harmonic: o => harmRun(o), response: o => harmResponse(o), harmShape: f => harmShape(f), harm: () => HARM, midSurface, importK, kSummary, openKFolder: async () => { const l = await pickFolder(); return l.length ? openKList(l) : null; }, openKCase: async n => { if (!KLIST) throw new Error(T('먼저 폴더를 여십시오', 'open a folder first')); const f = KLIST.find(x => x.name.toLowerCase() === String(n).toLowerCase() || x.name.toLowerCase() === String(n).toLowerCase() + '.k'); if (!f) throw new Error(T('케이스 없음: ', 'no case: ') + n); return importK(f.path || f.name, f.text, KLIST.filter(x => x !== f).map(x => ({ name: x.name, text: x.text }))); }, bench: m => (m == null ? (FEM_ON ? FEM_MODE : (flowOn() ? 'ana' : 'off')) : femMode(m)), phys: t => (t == null ? phys() : setPhys(t)), physList: () => PHYS().map(([k, l, w]) => ({ key: k, name: l, browser: !!w })), opt: o => (o == null ? optGet() : optSet(o)), optText, ideal: (k, t) => { if (k != null) { if (!IDEALS().some(x => x[0] === k)) throw new Error(T('해석 유형: ', 'idealization: ') + IDEALS().map(x => x[0]).join(' | ')); MODEL.ideal = k; if (t != null) MODEL.thick = +t || ''; if (k === 'shell' && +MODEL.thick > 0) MODEL.parts.forEach(p => { if (p.t !== +MODEL.thick) { p.t = +MODEL.thick; const M = MESH.get(p.comp); if (M) M.stale = true; } }); saveLS(); redrawTree(); }   /* 12/25 164번: 쉘 두께는 파트 p.t 로 (전에는 MODEL.thick 만 바뀌어 1 mm 로 풀림) */ return { ideal: MODEL.ideal || 'auto', name: idealName(MODEL.ideal), thick: MODEL.thick || '', warn: idealAdvice() }; }, mats: () => { matSync(); return MODEL.mats; }, matLib: MATLIB, matFind: matLibFind, matSearch, matCard, matInfo, matDefine: o => matDefine(o), matApply: (n, ps) => matApply(n, ps), matDelete: n => matDelete(n), view: m => showSet(m), elemView: v => elemView(v), elem: (k, nm) => elemSet(k, nm), quality: () => qualList(), importInp: (n, t) => importInp(n, t), modal: n => modalRun(n), toModalInp, play: o => playStart({ mode: 'def', speed: 1, loop: true, ...(o || {}) }), stop: () => playStop(), playing: () => !!PLAY, vtu: () => { if (!RES) throw new Error('no result'); return vtuText(solveInput().text, RES); }, input: () => solveInput(),   /* 12/25 결과 보관함(ext/common/swout.js)이 .inp 를 씀 */ exportVtu, recVideo, viewSave, views: viewsAll, reset: () => { playStop(true); if (FEM_ON) exitFem(true); try { if (PROD) localStorage.removeItem(LSKEY + PROD); } catch (e) { } MODEL = blank(); MESH.clear(); RES = null; IMP = null; GROW = null; redrawTree(); },   // .swcad 다시 실행 때 (ext/code/swcode.js)
  stages: () => STG && { at: STG.at, n: STG.list.length, labels: STG.list.map(stLabel) }, loadStage, enter: enterFem, exit: exitFem, on: () => FEM_ON, model: () => MODEL, mesh: c => MESH.get(c), meshAll: doMesh, addPart, buildInp, parseRes, applyRes: (name, text) => { const R = /\.frd$/i.test(name) ? parseFrd(text) : parseRes(text); RES = { name, cols: R.cols, rows: R.rows, col: R.cols.includes('mises') ? 'mises' : R.cols[R.cols.length - 1] }; applyRes(); },
  pickAt: (x, y, sh) => clickAt(x, y, sh), project: p => { const mt = MAT || matrices(); if (!mt) return null; const s = proj(mt, p), r = cv.getBoundingClientRect(); return s ? [s[0] + r.left, s[1] + r.top] : null; }, cam: () => ECAM, hitAt: (x, y) => { const r = rayAt(x, y); const h = r && hit(r); return h ? { comp: h.comp, p: h.p } : null; },
  state: () => ({ on: FEM_ON, tool: TOOL, parts: MODEL.parts.length, meshed: MESH.size, cam: !!ECAM, gl: !!gl, diag: viewDiag() }), tree: () => { redrawTree(); draw(); },
  parseIds, impExport: () => impExportText(), impMarks: () => { const a = []; impLines((p, q) => a.push(p.slice(), q.slice())); return a; }, importInp, loadResults, setDef: k => { DEF = k; MESH.forEach(M => { M.gl = null; }); draw(); }, grow: () => GROW, imp: () => IMP, res: () => RES, nodesOf, fitHole: it => { const M = MESH.get(it.comp); const c = M && (M.shell ? circleFit(M, nodesOf(it)) : null); if (c) Object.assign(it, c); return c; }, checkStale };
Object.assign(window.SWFem, { saveModel: () => saveLS(), lastSolve: () => LASTJ });   // 165번 step·energy 명령 (ext/fem/femstep.js)
/* 해석 저장 공통 약속(127번, ext/common/swanalysis.js): Product 저장 때 <Product>.<FEM 이름>.Analysis_SW 로 함께, 열 때 되살림.
   type = MODEL.type(기본 static, 진동 modal/frf), 복합재 = extra.composite(SWComp.state), 읽은 .inp 는 이름만, 결과는 폴더·이름만 */
function anaItems() {
  const has = MODEL.parts.length || MODEL.bcs.length || MODEL.nsets.length || MODEL.nbcs.length || IMP; if (!has) return [];
  let comp; try { comp = window.SWComp && SWComp.state ? SWComp.state() : undefined; } catch (e) { }
  return [{ name: MODEL.name || 'FEM.1', type: MODEL.type || 'static', model: MODEL, extra: { composite: comp || undefined, inp: IMP ? IMP.name : undefined },
    results: RES ? { name: RES.name, stages: STG ? STG.list.length : 1, cols: RES.cols } : undefined }];
}
function anaLoad(d) {
  try { MODEL = Object.assign(blank(), d.model || {}); MESH.clear(); RES = null; NID = 1 + Math.max(0, ...allItems().map(x => x.id || 0)); saveLS();
    const c = d.extra && d.extra.composite; if (c && window.SWComp && SWComp.load) { try { SWComp.load(c); } catch (e) { } }
    redrawTree(); draw(); tell(T('해석을 함께 열었습니다: ', 'Analysis restored: ') + (MODEL.name || 'FEM.1') + (d.extra && d.extra.inp ? T(' (읽은 .inp ', ' (imported .inp ') + d.extra.inp + T(' 는 폴더에서 다시 여십시오)', ' — reopen it from its folder)') : '')); return true; } catch (e) { return false; }
}
if (window.SWAnalysis) SWAnalysis.add({ id: 'fem', types: ['static', 'nonlinear', 'modal', 'frf', 'thermal', 'em_static'], items: () => anaItems(), load: d => anaLoad(d) });
/* ───── em 글 명령 (MOD-007 swem) — 대표님 12/25 "모든 것을 커맨드로, 결과는 파일로 뱉고 다시 읽어 확인". 조건·결과 표(d volt=, prnsol, get)는 femcmd.js(APDL) 몫 ───── */
if (window.SW && SW.defCommand) SW.defCommand('em', '전자기장', 'solve | summary | type electrostatic|current|magnetostatic | save [all|frd|vtk|csv|inp|log] | force <ELSET> | help',
  ['전자기장(정전기·통전·정자기)을 브라우저 안 Rust 솔버(MOD-007 swem)로: analysis type em → em type magnetostatic → d <세트> volt=0 → em solve → em summary · get bmax · prnsol b', 'EM (electrostatic / DC current / magnetostatic) with the in-browser Rust solver (MOD-007 swem)'], async o => {
    const k = String(o.pos[0] || 'summary').toLowerCase();
    if (k === 'help' || k === '도움') return { text: T('순서: analysis type em → em type electrostatic|current|magnetostatic → mesh make (공기 상자 포함) → 소재 epsr·econd(σ)·mur·br → d <세트> volt=V (전극·접지·먼 경계) → em solve → em summary · get cap|res|bmax · prnsol volt|e_em|b · path … → em save all (input.inp·result.frd·result.vtk·summary.csv)', 'Order: analysis type em → em type … → mesh → materials → d <set> volt=V → em solve → em summary / get / prnsol → em save all') };
    if (k === 'type' || k === '종류') { if (phys() !== 'em_static') { setPhys('em_static'); await refitElems(); } if (o.pos[1]) optSet({ emtype: o.pos[1] }); return { text: T('전자기 종류 = ', 'EM type = ') + optGet().emtype + ' (' + optText() + ')' }; }
    if (k === 'solve' || k === '풀기') { if (phys() !== 'em_static') { setPhys('em_static'); await refitElems(); } const J = await emSolve(); if (!J || !J.summary) throw new Error(T('풀지 못했습니다 — 격자·전위 고정(d <세트> volt=)·소재를 확인하십시오', 'not solved — check mesh, fixed potential (d <set> volt=) and materials')); return { text: J.text, summary: EMSUM }; }
    if (k === 'summary' || k === '요약' || k === 'result') { if (!LASTEM) throw new Error(T('결과가 없습니다 — em solve 먼저', 'no result — em solve first')); return { text: SWFem.em.text(), summary: EMSUM }; }
    if (k === 'save' || k === '저장') { const L = await emSave(o.pos[1]); return { text: T('내려받음: ', 'saved: ') + L.join(', '), files: L }; }
    if (k === 'force' || k === '흡착력') { if (!LASTEM) throw new Error(T('먼저 em solve — 흡착력은 *EM FORCE 를 넣고 다시 풂', 'em solve first')); const nm = String(o.pos[1] || '').toUpperCase(); const S = EMSUM || {}; const ks = Object.keys(S).filter(x => /^force_/.test(x) && (!nm || x.toUpperCase().startsWith('FORCE_' + nm + '_')));
      if (!ks.length) throw new Error(T('흡착력 값이 없습니다 — 파트가 둘 이상(자석·강·공기 등)이어야 파트마다 흡착력을 냅니다(통전 제외). 이름은 E_<파트>', 'no force values — needs two or more parts (not for DC current); names are E_<part>'));
      return { text: ks.map(x => x + ' = ' + g5(S[x]) + ' N').join('\n') }; }
    throw new Error('em solve | summary | type … | save … | force … | help');
  });
})();
