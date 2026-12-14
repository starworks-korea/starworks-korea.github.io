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
const tell = t => { if (typeof say === 'function') say(t); else { const m = $id('msg'); if (m) m.textContent = t; } };
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const f3 = v => (isFinite(v) ? (+v).toFixed(3) : '—');
const fmtN = n => Number(n).toLocaleString('en-US');

/* ───── 도구·아이콘 ───── */
const ICONS = {
  fem_add_part: ['파트 가져오기 (조립 트리에서 고른 부품 → FEM)', 'Add Part to FEM (selected component)'],
  fem_size: ['격자 크기 (파트별 h·최소·성장비, 재질)', 'Mesh Size (per part h · min · growth, material)'],
  fem_local: ['국부 격자 영역 (3D 에서 점 찍고 반지름·크기)', 'Local Mesh Size (pick a point, radius, size)'],
  fem_mesh: ['격자 생성 (Rust)', 'Generate Mesh (Rust)'],
  fem_show: ['격자 보기 (요소선·면 / 숨김)', 'Mesh Display (edges / hidden)'],
  fem_fixed: ['고정 (면 찍기)', 'Fixed (pick faces)'],
  fem_disp: ['변위 지정 (면 찍기)', 'Prescribed Displacement (pick faces)'],
  fem_force: ['힘 (면 찍기, 합력)', 'Force (pick faces, total)'],
  fem_pressure: ['압력 (면 찍기)', 'Pressure (pick faces)'],
  fem_coupling: ['구멍 커플링 → 파일럿 노드 (구멍 면 찍기)', 'Hole Coupling → Pilot Node (pick hole face)'],
  fem_dim: ['치수 표기 (두 점 거리)', 'Dimension (distance between two points)'],
  fem_def: ['해석 정의 8항목', 'Analysis Definition (8 items)'],
  fem_export: ['해석 입력 내보내기 (.inp 글자 파일)', 'Export Solver Input (.inp text)'],
  fem_result: ['해석 결과 불러오기 (SWRES·CSV → 색)', 'Load Results (SWRES/CSV → colour)'],
  fem_save: ['FEM 정의 저장 (.Fem_SW)', 'Save FEM Definition (.Fem_SW)'],
  fem_open: ['FEM 정의 열기 (.Fem_SW)', 'Open FEM Definition (.Fem_SW)'],
  fem_exit: ['FEM 나가기 (어셈블리로)', 'Exit FEM (back to Assembly)'],
};
const FEM_TB = 'fem_add_part fem_size fem_local fem_mesh fem_show | fem_fixed fem_disp fem_force fem_pressure | fem_coupling fem_dim | fem_def fem_export fem_result | fem_save fem_open fem_exit';
const FEM_TBN = ['FEM Mesh', 'Restraints & Loads', 'Couplings & Dimensions', 'Solver', 'FEM File'];
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
const BCT = { fixed: ['고정', 'Fixed', [0.18, 0.42, 0.95]], disp: ['변위', 'Displacement', [0.05, 0.7, 0.85]], force: ['힘', 'Force', [0.93, 0.25, 0.22]], pressure: ['압력', 'Pressure', [0.95, 0.58, 0.08]] };
const C_MESH = [0.56, 0.8, 0.64], C_CP = [0.62, 0.32, 0.9], C_PRE = [1, 0.75, 0.1];

/* ───── 상태 ───── */
let FEM_ON = false, SHOW = 1;     // SHOW: 1 면+선, 2 선만, 0 숨김
let MODEL = blank();              // FEM 정의 (저장 대상)
const MESH = new Map();           // comp → {nodes F64, tets U32, btri U32, nodes2, tets10, st, adj, bn, gl}
let SEL = null;                   // 트리에서 고른 줄 {k, id}
let TOOL = null, PREV = null;     // 찍기 도구, 미리보기 {comp, faces:Set}
let RES = null;                   // 결과 {name, cols, data: Map comp → Float32Array per node, col}
let ECAM = null, PROD = '';
function blank() {
  return { v: 1, name: 'FEM.1', parts: [], locals: [], bcs: [], cps: [], dims: [], order: 2, maxel: 1500000,
    def: { target: '', solver: '자체 포트란 솔버 (swx_fem.f90, gfortran -O3)', eq: '선형 탄성 ∇·σ + f = 0, σ = D:ε (소변형)', bc: '', geom: '', mesh: '', size: '', conv: '' } };
}
let NID = 1; const nid = () => NID++;
const nm = (k, n) => k + '.' + n;
const nextNo = (arr, pre) => { let n = 1; while (arr.some(x => x.name === pre + '.' + n)) n++; return pre + '.' + n; };

/* ───── 엔진 ───── */
const st = () => (window.SW && SW.state ? SW.state() : null);
const comps = () => { const s = st(); return (s && s.ext && s.ext.scan && s.ext.scan.comps) || []; };
const compOf = id => comps().find(c => c.id === id) || null;
const isProd = () => { const s = st(), a = s && s.ext && s.ext.asm; return !!(a && a.kind === 'prod'); };
const prodName = () => { const s = st(); return (s && s.ext && s.ext.scan && s.ext.scan.prod) || ''; };
let MSEQ = 700000, MW = null;
function engineMesh(comp) {
  return new Promise(res => { const seq = ++MSEQ; const t = setTimeout(() => { if (MW && MW.seq === seq) { MW = null; res(null); } }, 30000);
    MW = { seq, f: m => { clearTimeout(t); if (!m || m.err || !m.b64) return res(null); const b = atob(m.b64), u8 = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i); res(u8); } };
    try { SW.send({ t: 'scan', op: 'mesh', comp, seq }); } catch (e) { clearTimeout(t); MW = null; res(null); } });
}
function onState() {
  const s = st(), sc = s && s.ext && s.ext.scan;
  if (sc && sc.mesh && MW && sc.mesh.seq === MW.seq) { const w = MW; MW = null; try { SW.send({ t: 'scan', op: 'meshAck', seq: sc.mesh.seq }); } catch (e) { } w.f(sc.mesh); }
  const p = prodName(); if (p && p !== PROD) { PROD = p; loadLS(); }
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
const saveLS = () => { try { if (PROD) localStorage.setItem(LSKEY + PROD, JSON.stringify(MODEL)); } catch (e) { } };
function loadLS() { try { const s = localStorage.getItem(LSKEY + PROD); MODEL = s ? Object.assign(blank(), JSON.parse(s)) : blank(); } catch (e) { MODEL = blank(); } MESH.clear(); RES = null; NID = 1 + Math.max(0, ...allItems().map(x => x.id || 0)); redrawTree(); draw(); }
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
  const prm = [P.h, P.hmin, P.grow, MODEL.maxel, loc.length]; loc.forEach(l => prm.push(l.c[0], l.c[1], l.c[2], l.r, l.h));
  const [ps, ns] = put(E, stl, Uint8Array), [pm] = put(E, c.m, Float64Array), [pp, np] = put(E, prm, Float64Array);
  const t0 = performance.now(); const rc = E.fm_mesh(ps, ns, pm, pp, prm.length); const ms = performance.now() - t0;
  E.fm_free(ps, ns); E.fm_free(pm, 128); E.fm_free(pp, np);
  if (rc !== 0) { const m = new TextDecoder().decode(new Uint8Array(E.memory.buffer, E.fm_err_ptr(), E.fm_err_len())); throw new Error(P.name + ': ' + m); }
  const nn = E.fm_nn(), ne = E.fm_ne(), nb = E.fm_nb(), nn2 = E.fm_nn2();
  const cp = (ptr, n, Ty) => new Ty(E.memory.buffer, ptr, n).slice();
  const M = { nodes: cp(E.fm_nodes(), nn * 3, Float64Array), tets: cp(E.fm_tets(), ne * 4, Uint32Array), btri: cp(E.fm_btri(), nb * 3, Uint32Array),
    nodes2: cp(E.fm_nodes2(), nn2 * 3, Float64Array), tets10: cp(E.fm_tets10(), ne * 10, Uint32Array), st: Array.from(cp(E.fm_stats(), 16, Float64Array)), ms, m: c.m.slice() };
  prepMesh(M); MESH.set(P.comp, M); return M;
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
}
/* 면 고르기: 찍은 삼각형에서 키움. flat = 같은 평면(법선 4°), smooth = 매끈하게 이어진 곳(이웃 각 25° 아래, 구멍 면) */
function grow(M, seed, mode) {
  const fn = M.fn, out = new Set([seed]), st = [seed], c0 = Math.cos(4 * Math.PI / 180), c1 = Math.cos(25 * Math.PI / 180);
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
  (item.seeds || []).forEach(sd => { const f = nearestFace(M, sd.p); if (f >= 0) grow(M, f, item.mode || 'flat').forEach(x => s.add(x)); });
  return s;
}
function faceNodes(M, faces) { const s = new Set(); faces.forEach(f => { for (let k = 0; k < 3; k++) s.add(M.btri[f * 3 + k]); }); return [...s]; }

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
let ASM0 = null, TBN0 = null;
function swapBars(on) {
  if (on && !ASM0) {
    ASM0 = WB.asm;   // 스캔 등 다른 확장이 FEM 동안 tb 를 써 넣어도 원래 Assembly 막대는 건드리지 않음
    WB.asm = { name: 'FEM Analysis', icon: 'wb_assembly', ins: 'FEM', mode: '3d', doc: ASM0.doc, get tb() { return FEM_TB; }, set tb(v) { } };
    if (typeof TBNAME !== 'undefined') { TBN0 = TBNAME.asm; Object.defineProperty(TBNAME, 'asm', { configurable: true, get: () => FEM_TBN, set: v => { TBN0 = v; } }); }
  } else if (!on && ASM0) {
    WB.asm = ASM0; ASM0 = null;
    if (typeof TBNAME !== 'undefined') { delete TBNAME.asm; TBNAME.asm = TBN0; }
  }
  if (typeof bars === 'function') try { bars(); } catch (e) { }
  markBars();
}
function markBars() {
  document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return;
    b.classList.toggle('on', (n === 'fem_show' && SHOW > 0) || TOOL === n || (n === 'fem_result' && !!RES));
    b.setAttribute('aria-label', T(ICONS[n][0], ICONS[n][1])); });
}
function enterFem() {
  if (!isProd()) return tell(T('FEM 은 Product(조립) 문서에서 씁니다', 'FEM works in a Product (assembly) document'));
  hook(); FEM_ON = true; swapBars(true); ensureView(); view.hidden = false; redrawTree(); draw();
  try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
  tell(T('FEM: 조립 트리의 부품을 FEM.1 로 끌어 놓거나, 부품을 고르고 [파트 가져오기] → [격자 생성]', 'FEM: drag components onto FEM.1 (or select and Add Part) → Generate Mesh'));
}
function exitFem(quiet) { if (!FEM_ON) return; FEM_ON = false; setTool(null); swapBars(false); if (view) view.hidden = true; redrawTree(); if (!quiet) tell(T('어셈블리로 돌아왔습니다 (FEM.1 을 두 번 누르면 다시 FEM)', 'Back to Assembly (double-click FEM.1 to return)')); }
const setWB0 = window.setWB;
if (typeof setWB0 === 'function') window.setWB = (k, m) => { if (FEM_ON && k !== 'asm') exitFem(true); setWB0(k, m); };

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
  group('parts', 'Parts', GL.grp, P, p => { const [li, r] = rowEl('k-femp', esc(p.name), GL.part, false, 'p:' + p.comp, `h ${p.h} / min ${p.hmin} / ${T('성장', 'growth')} ${p.grow} · E ${p.E} · ν ${p.nu}`);
    r.onclick = e => { e.stopPropagation(); pick({ k: 'part', id: 'p:' + p.comp, comp: p.comp }); }; r.ondblclick = e => { e.stopPropagation(); sizeDlg(p); };
    r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); menu([{ label: T('격자 크기...', 'Mesh Size...'), fn: () => sizeDlg(p) }, { label: T('이 파트만 격자 생성', 'Mesh This Part'), fn: () => doMesh([p]) }, { sep: true }, { label: T('FEM 에서 빼기', 'Remove from FEM'), fn: () => delPart(p) }], e.clientX, e.clientY); };
    return li; });
  group('mesh', 'Mesh', GL.grp, P.filter(p => MESH.has(p.comp)), p => { const M = MESH.get(p.comp), s = M.st;
    const [li, r] = rowEl('k-femm', esc(p.name) + ' Tetra Mesh', GL.mesh, false, 'm:' + p.comp, `${T('절점', 'nodes')} ${fmtN(MODEL.order === 2 ? M.nodes2.length / 3 : s[0])} · ${T('요소', 'elem')} ${fmtN(s[1])} · ${MODEL.order === 2 ? 'C3D10' : 'C3D4'} · ${T('최저 품질', 'min q')} ${s[3].toFixed(2)}`);
    r.onclick = e => { e.stopPropagation(); pick({ k: 'mesh', id: 'm:' + p.comp, comp: p.comp }); }; return li; }, MS.length ? null : T('격자 생성 전', 'not meshed'));
  group('loc', 'Local Sizes', GL.grp, MODEL.locals, l => item(l, GL.loc, `r ${l.r} · h ${l.h}`, () => localDlg(l)));
  group('bc', 'Restraints', GL.grp, MODEL.bcs.filter(b => b.type === 'fixed' || b.type === 'disp'), b => item(b, GL.bc, bcText(b), () => bcDlg(b)));
  group('ld', 'Loads', GL.grp, MODEL.bcs.filter(b => b.type === 'force' || b.type === 'pressure'), b => item(b, GL.bc, bcText(b), () => bcDlg(b)));
  group('cp', 'Couplings', GL.grp, MODEL.cps, c => item(c, GL.cp, `Ø${f3(c.r * 2)} → ${c.rp} · ${c.kind === 'dist' ? 'Distributing' : 'Kinematic'}${cpLoadText(c)}`, () => cpDlg(c)));
  const autoDims = P.map(p => { const M = MESH.get(p.comp); return M ? { id: 'ad:' + p.comp, name: p.name, auto: true, txt: `${f3(M.hi[0] - M.lo[0])} × ${f3(M.hi[1] - M.lo[1])} × ${f3(M.hi[2] - M.lo[2])} mm` } : null; }).filter(Boolean);
  group('dim', 'Dimensions', GL.grp, [...autoDims, ...MODEL.dims, ...MODEL.cps.map(c => ({ id: 'cd:' + c.id, name: c.name, auto: true, txt: `Ø ${f3(c.r * 2)} mm (rms ${f3(c.rms)})` }))], d => d.auto
    ? rowEl('k-femd', esc(d.name), GL.dim, false, d.id, d.txt)[0] : item(d, GL.dim, `${f3(d.val)} mm`, () => dimDlg(d)));
  if (RES) { const [li, r] = rowEl('k-femr', T('결과: ', 'Result: ') + esc(RES.name), '▤', false, 'res', `${RES.col} · ${f3(RES.min)} ~ ${f3(RES.max)}`); r.onclick = e => { e.stopPropagation(); resDlg(); }; ul.append(li); }
  return root;
}
function item(o, glyph, extra, edit) {
  const [li, r] = rowEl('k-femi', esc(o.name), glyph, false, o.id, extra);
  r.onclick = e => { e.stopPropagation(); pick({ k: 'item', id: o.id }); };
  r.ondblclick = e => { e.stopPropagation(); edit(); };
  r.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); pick({ k: 'item', id: o.id }); menu([{ label: T('정의...', 'Definition...'), fn: edit }, { label: T('지우기', 'Delete'), shortcut: 'Del', fn: () => delItem(o.id) }], e.clientX, e.clientY); };
  return li;
}
const bcText = b => b.type === 'fixed' ? T('면 고정', 'faces fixed') : b.type === 'disp' ? `u = (${['ux', 'uy', 'uz'].map(k => b[k] === '' || b[k] == null ? '–' : b[k]).join(', ')})`
  : b.type === 'force' ? `F = (${b.fx || 0}, ${b.fy || 0}, ${b.fz || 0}) N` : `p = ${b.p || 0} MPa`;
const cpLoadText = c => { const u = ['ux', 'uy', 'uz'].filter(k => c[k] !== '' && c[k] != null), f = ['fx', 'fy', 'fz'].filter(k => +c[k]); return (u.length ? ` · u(${u.map(k => k + '=' + c[k]).join(',')})` : '') + (f.length ? ` · F(${f.map(k => k + '=' + c[k]).join(',')})` : ''); };
const defMissing = () => ['target', 'solver', 'eq', 'bc', 'geom', 'mesh', 'size', 'conv'].filter(k => !String(MODEL.def[k] || '').trim() && !autoDef(k)).length;
function autoDef(k) {   // 트리에서 자동으로 채울 수 있는 칸
  if (k === 'bc') return MODEL.bcs.length || MODEL.cps.length ? MODEL.bcs.map(b => b.name + ' ' + bcText(b)).concat(MODEL.cps.map(c => c.name + ' Ø' + f3(c.r * 2) + ' → ' + c.rp + cpLoadText(c))).join('; ') : '';
  if (k === 'mesh') { const L = MODEL.parts.filter(p => MESH.has(p.comp)).map(p => { const s = MESH.get(p.comp).st; return `${p.name}: ${MODEL.order === 2 ? 'C3D10' : 'C3D4'} ${fmtN(s[1])}, q_min ${s[3].toFixed(3)}, q_avg ${s[4].toFixed(3)}, 음수 부피 ${s[6]}`; }); return L.join('; '); }
  if (k === 'geom') { const L = MODEL.parts.filter(p => MESH.has(p.comp)).map(p => { const M = MESH.get(p.comp); return `${p.name}: ${f3(M.hi[0] - M.lo[0])}×${f3(M.hi[1] - M.lo[1])}×${f3(M.hi[2] - M.lo[2])} mm, V ${f3(M.st[11])} mm³`; }).concat(MODEL.dims.map(d => `${d.name} ${f3(d.val)}`)); return L.join('; '); }
  if (k === 'size') return MODEL.parts.map(p => `${p.name} h ${p.h}`).concat(MODEL.locals.map(l => `${l.name} h ${l.h} (r ${l.r})`)).join('; ');
  return '';
}
function redrawTree() {
  const box = $id('tree'); if (!box) return;
  const old = box.querySelector('li.femroot'); if (old) old.remove();
  const rootRow = box.querySelector(':scope > ul > li > .row.k-prod'); if (!rootRow) return;
  if (!isProd()) return;
  const li0 = rootRow.parentElement; let ul = li0.querySelector(':scope > ul'); if (!ul) return;   // Product 줄이 접혀 있으면 붙이지 않음
  treeBusy = true; try { const li = buildFemTree(); li.classList.add('femroot'); ul.append(li); } finally { treeBusy = false; }
  // FEM 모드에서 Product 줄 두 번 = 어셈블리로
  if (!rootRow.__fem) { rootRow.__fem = true; rootRow.addEventListener('dblclick', e => { if (FEM_ON) { e.stopImmediatePropagation(); e.preventDefault(); exitFem(); } }, true); }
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
  MODEL.parts.push({ comp: id, name: c.name, h: 0, hmin: 0, grow: 1.3, E: 210000, nu: 0.3, mat: 'Steel' });
  const p = MODEL.parts[MODEL.parts.length - 1];
  // 기본 h: 외곽 대각선/20 (메쉬를 받아 상자를 알기 전에는 엔진 삼각형 수로 어림 못 하므로 첫 격자 때 정함)
  saveLS(); redrawTree(); tell(c.name + T(' → FEM 파트. 크기를 정하지 않으면 외곽 대각선/20 으로 짭니다', ' → FEM part. Default size = bounding diagonal / 20'));
  return p;
}
function delPart(p) { MODEL.parts = MODEL.parts.filter(x => x !== p); MESH.delete(p.comp); ['locals', 'bcs', 'cps'].forEach(k => { MODEL[k] = MODEL[k].filter(x => x.comp !== p.comp); }); saveLS(); redrawTree(); draw(); }
function delItem(id) { ['locals', 'bcs', 'cps', 'dims'].forEach(k => { MODEL[k] = MODEL[k].filter(x => x.id !== id); }); if (SEL && SEL.id === id) SEL = null; saveLS(); redrawTree(); draw(); }
ACT.fem_add_part = () => { const id = selComp(); if (id == null) return tell(T('조립 트리나 3D 에서 부품을 먼저 고르십시오 (또는 부품 줄을 FEM.1 로 끌어 놓기)', 'Select a component first (or drag its row onto FEM.1)')); addPart(id); };

/* ───── 창 ───── */
function dlg(title, html, ok) {
  const d = typeof win === 'function' ? win(title) : null; if (!d) return null;
  const b = document.createElement('div'); b.className = 'femdlg'; b.innerHTML = html; d.append(b);
  const bt = document.createElement('div'); bt.className = 'fembtn'; bt.innerHTML = `<button data-a="ok">OK</button><button data-a="no">${T('취소', 'Cancel')}</button>`; d.append(bt);
  bt.querySelector('[data-a=ok]').onclick = () => { if (ok(b) !== false) { d.remove(); setTool(null); } };
  bt.querySelector('[data-a=no]').onclick = () => { d.remove(); setTool(null); PREV = null; draw(); };
  // 찍는 동안 형상을 가리지 않게 3D 오른쪽 위(도구 막대 옆)로
  requestAnimationFrame(() => requestAnimationFrame(() => { const v = $id('view'), rt = $id('rtb'); if (!v) return; const r = v.getBoundingClientRect(), w = d.offsetWidth, x0 = rt && rt.getBoundingClientRect().width ? rt.getBoundingClientRect().left : r.right;
    d.style.left = Math.max(8, x0 - w - 12) + 'px'; d.style.top = Math.max(8, r.top + 8) + 'px'; }));
  return b;
}
const inp = (k, label, v, unit, w) => `<label>${label}<input data-k="${k}" value="${esc(v == null ? '' : v)}" style="width:${w || 80}px">${unit ? ' <span class="u">' + unit + '</span>' : ''}</label>`;
const val = (b, k) => { const e = b.querySelector(`[data-k="${k}"]`); return e ? e.value.trim() : ''; };
function sizeDlg(p) {
  if (!p) { const id = selComp(); p = MODEL.parts.find(x => x.comp === id) || MODEL.parts[0]; }
  if (!p) return tell(T('FEM 파트가 없습니다 — 먼저 파트를 가져오십시오', 'No FEM part — add a part first'));
  dlg(T('격자 크기 — ', 'Mesh Size — ') + p.name, `<p class="nt">${T('영역별 격자: 파트 전체 크기 h, 국부 영역(Local Sizes)은 그 안에서 작게. 성장비 = 국부 영역에서 멀어질 때 크기가 늘어나는 비율', 'Per-part size h; Local Sizes refine inside; growth = size increase rate away from local regions')}</p>`
    + inp('h', T('요소 크기 h ', 'Element size h '), p.h || '', 'mm') + inp('hmin', T('최소 크기 ', 'Min size '), p.hmin || '', 'mm') + inp('grow', T('성장비 ', 'Growth '), p.grow, '')
    + `<hr>` + inp('mat', T('재질 ', 'Material '), p.mat, '', 110) + inp('E', 'E ', p.E, 'MPa') + inp('nu', 'ν ', p.nu, '')
    + `<hr><label>${T('요소 차수 ', 'Order ')}<select data-k="order"><option value="2"${MODEL.order === 2 ? ' selected' : ''}>C3D10 (2${T('차', 'nd')})</option><option value="1"${MODEL.order === 1 ? ' selected' : ''}>C3D4 (1${T('차', 'st')})</option></select></label>`
    + inp('maxel', T('요소 수 상한 ', 'Max elements '), MODEL.maxel, ''),
    b => { p.h = num(val(b, 'h'), 0); p.hmin = num(val(b, 'hmin'), 0); p.grow = Math.max(1.01, num(val(b, 'grow'), 1.3)); p.mat = val(b, 'mat') || p.mat; p.E = num(val(b, 'E'), p.E); p.nu = num(val(b, 'nu'), p.nu);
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
  const ty = b.type, f = ty === 'fixed' ? `<p class="nt">${T('고른 면의 모든 절점 변위 0 (ux=uy=uz=0)', 'All nodes on the faces: ux=uy=uz=0')}</p>`
    : ty === 'disp' ? `<p class="nt">${T('빈칸 = 자유. 값은 mm', 'Blank = free. mm')}</p>` + inp('ux', 'ux ', b.ux, '') + inp('uy', 'uy ', b.uy, '') + inp('uz', 'uz ', b.uz, '')
    : ty === 'force' ? `<p class="nt">${T('합력(N): 고른 면 절점에 나눠 걸림', 'Total force (N) split over the face nodes')}</p>` + inp('fx', 'Fx ', b.fx || 0, 'N') + inp('fy', 'Fy ', b.fy || 0, 'N') + inp('fz', 'Fz ', b.fz || 0, 'N')
    : inp('p', T('압력 ', 'Pressure '), b.p || 0, T('MPa (면을 누르는 쪽 +)', 'MPa (+ = into the face)'));
  dlg(T(BCT[ty][0], BCT[ty][1]) + ' — ' + b.name, `<p class="nt">${T('3D 에서 격자 면을 찍으십시오 (같은 평면까지 자동으로 넓힘, Shift+찍기 = 더하기)', 'Click mesh faces (grows to the flat face; Shift+click adds)')}</p><p class="cnt"></p>` + f, bx => {
    if (!b.seeds || !b.seeds.length) { tell(T('면을 찍지 않았습니다', 'No face picked')); return false; }
    ['ux', 'uy', 'uz'].forEach(k => { if (ty === 'disp') b[k] = val(bx, k) === '' ? '' : num(val(bx, k), 0); });
    ['fx', 'fy', 'fz'].forEach(k => { if (ty === 'force') b[k] = num(val(bx, k), 0); }); if (ty === 'pressure') b.p = num(val(bx, 'p'), 0);
    if (fresh && !MODEL.bcs.includes(b)) MODEL.bcs.push(b); PREV = null; saveLS(); redrawTree(); draw(); });
  setTool('fem_' + ty); cntText();
}
function newBc(ty) { if (!MESH.size) return tell(T('먼저 격자를 생성하십시오', 'Generate a mesh first')); bcDlg({ id: nid(), name: nextNo(MODEL.bcs, T(BCT[ty][1], BCT[ty][1])), type: ty, comp: null, seeds: [], mode: 'flat' }, true); }
ACT.fem_fixed = () => newBc('fixed'); ACT.fem_disp = () => newBc('disp'); ACT.fem_force = () => newBc('force'); ACT.fem_pressure = () => newBc('pressure');
function cpDlg(c, fresh) {
  EDIT = c; PREV = { comp: c.comp, faces: facesOf(c) || new Set() };
  dlg(T('구멍 커플링 — ', 'Hole Coupling — ') + c.name, `<p class="nt">${T('구멍 안쪽 면을 찍으면 매끈하게 이어진 원통 면을 골라 원통을 맞추고, 축 가운데에 파일럿 노드(RP)를 둡니다. RP 에 변위·힘을 겁니다 (C(T) 핀 하중)', 'Click the inside of a hole: the cylinder is fitted and a pilot node (RP) is placed on the axis centre. Apply displacement/force to the RP (e.g. C(T) pin load)')}</p><p class="cnt"></p>`
    + `<label>${T('종류 ', 'Type ')}<select data-k="kind"><option value="kin"${c.kind !== 'dist' ? ' selected' : ''}>Kinematic (${T('강체 핀', 'rigid pin')})</option><option value="dist"${c.kind === 'dist' ? ' selected' : ''}>Distributing</option></select></label><hr>`
    + `<p class="nt">${T('파일럿 노드 변위 (빈칸 = 자유, mm)', 'Pilot displacement (blank = free, mm)')}</p>` + inp('ux', 'ux ', c.ux, '') + inp('uy', 'uy ', c.uy, '') + inp('uz', 'uz ', c.uz, '')
    + `<p class="nt">${T('파일럿 노드 힘 (N)', 'Pilot force (N)')}</p>` + inp('fx', 'Fx ', c.fx || 0, '') + inp('fy', 'Fy ', c.fy || 0, '') + inp('fz', 'Fz ', c.fz || 0, ''),
    b => { if (!c.seeds || !c.seeds.length || !c.r) { tell(T('구멍 면을 찍지 않았습니다', 'No hole face picked')); return false; }
      c.kind = val(b, 'kind') === 'dist' ? 'dist' : 'kin'; ['ux', 'uy', 'uz'].forEach(k => { c[k] = val(b, k) === '' ? '' : num(val(b, k), 0); }); ['fx', 'fy', 'fz'].forEach(k => { c[k] = num(val(b, k), 0); });
      if (fresh && !MODEL.cps.includes(c)) MODEL.cps.push(c); PREV = null; saveLS(); redrawTree(); draw(); });
  setTool('fem_coupling'); cntText();
}
ACT.fem_coupling = () => { if (!MESH.size) return tell(T('먼저 격자를 생성하십시오', 'Generate a mesh first')); const n = nextNo(MODEL.cps, 'Coupling'); cpDlg({ id: nid(), name: n, rp: 'RP.' + n.split('.')[1], comp: null, seeds: [], mode: 'smooth', kind: 'kin', ux: '', uy: '', uz: '', fx: 0, fy: 0, fz: 0 }, true); };
let DIMP = null;
function dimDlg(d, fresh) {
  dlg(T('치수 — ', 'Dimension — ') + d.name, `<p class="nt">${T('3D 에서 점 두 개를 찍으십시오 (격자 면 위)', 'Click two points on the mesh')}</p><p class="cnt">${d.a && d.b ? T('거리 ', 'Distance ') + f3(d.val) + ' mm' : ''}</p>` + inp('label', T('이름(예: W, a, B) ', 'Label (e.g. W, a, B) '), d.label || '', ''),
    b => { if (!(d.a && d.b)) { tell(T('점 두 개를 찍지 않았습니다', 'Pick two points')); return false; } d.label = val(b, 'label'); if (d.label) d.name = d.label; if (fresh && !MODEL.dims.includes(d)) MODEL.dims.push(d); DIMP = null; saveLS(); redrawTree(); draw(); });
  DIMP = d; setTool('fem_dim');
}
ACT.fem_dim = () => { if (!MESH.size) return tell(T('먼저 격자를 생성하십시오', 'Generate a mesh first')); dimDlg({ id: nid(), name: nextNo(MODEL.dims, 'Dim'), a: null, b: null, val: 0 }, true); };
function cntText() { const e = document.querySelector('.femdlg .cnt'); if (!e) return; if (EDIT && PREV && PREV.faces) { const M = MESH.get(PREV.comp); e.textContent = PREV.faces.size ? T(`고른 면 삼각형 ${PREV.faces.size}개 · 절점 ${M ? faceNodes(M, PREV.faces).length : 0}개`, `${PREV.faces.size} faces · ${M ? faceNodes(M, PREV.faces).length : 0} nodes`) + (EDIT.r ? ` · Ø${f3(EDIT.r * 2)} mm (rms ${f3(EDIT.rms)})` : '') : T('아직 고른 면 없음', 'nothing picked'); } }
ACT.fem_def = () => {
  const D = MODEL.def, L = [['target', T('1. 목표 해 (판정 기준 숫자)', '1. Target solution'), 'C(T) K_I, 하중선 변위–하중 곡선, 최대 응력'], ['solver', T('2. 해석 소프트웨어', '2. Solver'), ''], ['eq', T('3. 지배방정식', '3. Governing equations'), ''],
    ['bc', T('4. 구속조건 (비우면 트리에서 자동)', '4. Boundary conditions (auto)'), autoDef('bc')], ['geom', T('5. 형상 검증 (비우면 자동)', '5. Geometry check (auto)'), autoDef('geom')], ['mesh', T('6. 격자 검증 (비우면 자동)', '6. Mesh check (auto)'), autoDef('mesh')],
    ['size', T('7. 격자 크기 검증 (2~3단계)', '7. Mesh size study'), autoDef('size')], ['conv', T('8. 해석 수렴 방법', '8. Convergence'), 'PCG 잔차 1e-8, 최대 반복 5000']];
  dlg(T('해석 정의 8항목', 'Analysis Definition (8 items)'), L.map(([k, l, ph]) => `<label class="w">${l}<textarea data-k="${k}" rows="2" placeholder="${esc(ph)}">${esc(D[k] || '')}</textarea></label>`).join(''),
    b => { L.forEach(([k]) => { D[k] = val(b, k); }); saveLS(); redrawTree(); });
};

/* ───── 격자 생성 ───── */
let MESHING = false;
async function doMesh(list) {
  if (MESHING) return; list = list || MODEL.parts; if (!list.length) return tell(T('FEM 파트가 없습니다 — 부품 줄을 FEM.1 로 끌어 놓으십시오', 'No FEM parts — drag a component onto FEM.1'));
  MESHING = true; busy(true, T('격자 생성 중 (Rust)…', 'Meshing (Rust)…'));
  const log = [];
  try {
    for (const p of list) {
      if (!(p.h > 0)) { // 기본 크기: 엔진 메쉬 상자 대각선/20 — 거친 격자로 상자를 먼저 앎
        const stl = await engineMesh(p.comp); const bb = stlBox(stl, (compOf(p.comp) || {}).m); if (bb) { p.h = +(Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]) / 20).toPrecision(2); p.hmin = +(p.h / 10).toPrecision(2); }
      }
      if (!(p.hmin > 0)) p.hmin = +(p.h / 10).toPrecision(2);
      busy(true, T('격자 생성 중: ', 'Meshing: ') + p.name);
      await new Promise(r => setTimeout(r, 30));
      const M = await meshPart(p), s = M.st;
      log.push(`${p.name}: ${T('절점', 'nodes')} ${fmtN(MODEL.order === 2 ? M.nodes2.length / 3 : s[0])}, ${T('요소', 'elements')} ${fmtN(s[1])}, q_min ${s[3].toFixed(3)} q_avg ${s[4].toFixed(3)}, ${T('세분', 'refine')} ${s[8]}${T('회', 'x')}, ${(M.ms / 1000).toFixed(1)} s${s[9] ? T(' (요소 수 한도로 h 키움 → ', ' (h enlarged to ') + s[7].toPrecision(3) + ')' : ''}${s[10] ? T(' · 요소 수 상한 도달', ' · element cap reached') : ''}`);
    }
    saveLS(); tell(T('격자 생성 끝 — ', 'Mesh done — ') + log.join(' | '));
  } catch (e) { tell(T('격자 생성 실패: ', 'Meshing failed: ') + (e && e.message || e)); if (window.notice) notice(T('격자 생성', 'Mesh'), String(e && e.message || e)); }
  MESHING = false; busy(false); redrawTree(); draw();
}
function stlBox(u8, m) { if (!u8 || u8.length < 84) return null; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = dv.getUint32(80, true); if (84 + n * 50 !== u8.length) return null;
  const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) { const o = 84 + i * 50 + 12 + v * 12, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
    const p = m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
  return [...lo, ...hi]; }
ACT.fem_mesh = () => doMesh();
ACT.fem_show = () => { SHOW = (SHOW + 2) % 3; markBars(); draw(); tell([T('격자 숨김', 'Mesh hidden'), T('격자 면+요소선', 'Mesh faces + edges'), T('요소선만', 'Edges only')][SHOW]); };
ACT.fem_exit = () => exitFem();

/* ───── 내보내기: 해석 입력 (.inp, 사람이 읽는 글자) ───── */
function buildInp() {
  const L = [], o2 = MODEL.order === 2, D = MODEL.def;
  const P = MODEL.parts.filter(p => MESH.has(p.comp));
  if (!P.length) throw new Error(T('격자가 없습니다', 'No mesh'));
  const sname = s => String(s).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'X';
  L.push('*HEADING', `Starworks StarCAD Craft FEM export  ${new Date().toISOString()}  model ${MODEL.name}  product ${PROD}`);
  L.push('** 단위 / Units: mm, N, MPa, t (tonne)', '** 이 파일은 사람이 읽는 글자 해석 입력입니다. 같은 파일을 Claude(클라우드)·Windows·Linux 어디서 돌려도 결과가 같아야 합니다.');
  L.push('** ---- 해석 8항목 / 8 analysis items ----');
  [['target', '1 목표 해'], ['solver', '2 해석 소프트웨어'], ['eq', '3 지배방정식'], ['bc', '4 구속조건'], ['geom', '5 형상 검증'], ['mesh', '6 격자 검증'], ['size', '7 격자 크기 검증'], ['conv', '8 수렴 방법']]
    .forEach(([k, l]) => L.push(`** ${l}: ${String(D[k] || autoDef(k) || '(비어 있음)').replace(/\n/g, ' / ')}`));
  // 절점: 파트마다 번호 띠 (파트 i → i*10,000,000 + 1 …) 대신 이어 붙임, 파트별 시작 번호 기록
  let nOff = 0, eOff = 0; const base = new Map();
  P.forEach(p => { const M = MESH.get(p.comp), nn = (o2 ? M.nodes2 : M.nodes).length / 3, ne = M.tets.length / 4; base.set(p.comp, { n: nOff, e: eOff }); nOff += nn; eOff += ne; });
  L.push('*NODE, NSET=ALLNODES');
  P.forEach(p => { const M = MESH.get(p.comp), X = o2 ? M.nodes2 : M.nodes, b = base.get(p.comp).n; L.push(`** part ${p.name}: nodes ${b + 1} ~ ${b + X.length / 3}`);
    for (let i = 0; i < X.length / 3; i++) L.push(`${b + i + 1}, ${X[i * 3].toFixed(6)}, ${X[i * 3 + 1].toFixed(6)}, ${X[i * 3 + 2].toFixed(6)}`); });
  P.forEach(p => { const M = MESH.get(p.comp), bb = base.get(p.comp), es = 'E_' + sname(p.name);
    L.push(`*ELEMENT, TYPE=${o2 ? 'C3D10' : 'C3D4'}, ELSET=${es}`);
    const per = o2 ? 10 : 4, A = o2 ? M.tets10 : M.tets;
    for (let e = 0; e < A.length / per; e++) { const r = [bb.e + e + 1]; for (let k = 0; k < per; k++) r.push(bb.n + A[e * per + k] + 1); L.push(r.join(', ')); } });
  P.forEach(p => { const es = 'E_' + sname(p.name), mt = 'M_' + sname(p.name);
    L.push(`*SOLID SECTION, ELSET=${es}, MATERIAL=${mt}`, ',', `*MATERIAL, NAME=${mt}`, `** ${p.mat || ''}`, '*ELASTIC', `${p.E}, ${p.nu}`); });
  if (P.length > 1) L.push('** 주의: 파트 사이 묶음(Tie)·접촉은 아직 없음 — 파트마다 따로 구속해야 합니다');
  // 면 절점 집합 (2차면 면 모서리 중간 절점 포함)
  const nsetOf = (it) => { const M = MESH.get(it.comp), faces = facesOf(it); if (!M || !faces || !faces.size) return []; const b = base.get(it.comp).n, s = new Set(faceNodes(M, faces));
    if (o2) { const mid = midMap(M); faces.forEach(f => { for (let k = 0; k < 3; k++) { const a = M.btri[f * 3 + k], c = M.btri[f * 3 + (k + 1) % 3], m = mid.get(a < c ? a * 4194304 + c : c * 4194304 + a); if (m != null) s.add(m); } }); }
    return [...s].sort((x, y) => x - y).map(v => v + b + 1); };
  const wrap = a => { const o = []; for (let i = 0; i < a.length; i += 16) o.push(a.slice(i, i + 16).join(', ')); return o; };
  const sets = new Map();
  [...MODEL.bcs, ...MODEL.cps].forEach(it => { if (!base.has(it.comp)) return; const ns = nsetOf(it); sets.set(it.id, ns); L.push(`*NSET, NSET=N_${sname(it.name)}`, ...wrap(ns)); });
  // 커플링: 파일럿 노드
  let rp = nOff; const rpId = new Map();
  MODEL.cps.forEach(c => { if (!sets.has(c.id)) return; rp++; rpId.set(c.id, rp); L.push(`** ${c.name}: Ø${f3(c.r * 2)} mm, axis (${c.ax.map(f3).join(', ')}), fit rms ${f3(c.rms)}`, '*NODE', `${rp}, ${c.c[0].toFixed(6)}, ${c.c[1].toFixed(6)}, ${c.c[2].toFixed(6)}`, `*NSET, NSET=${sname(c.rp)}`, String(rp),
    `*SURFACE, TYPE=NODE, NAME=S_${sname(c.name)}`, `N_${sname(c.name)}, 1.0`, `*COUPLING, CONSTRAINT NAME=${sname(c.name)}, REF NODE=${sname(c.rp)}, SURFACE=S_${sname(c.name)}`, c.kind === 'dist' ? '*DISTRIBUTING' : '*KINEMATIC'); });
  // 압력: 요소 면
  const presLines = [];
  MODEL.bcs.filter(b => b.type === 'pressure' && base.has(b.comp)).forEach(b => { const M = MESH.get(b.comp), faces = facesOf(b), eb = base.get(b.comp).e; if (!faces) return; const fe = faceElems(M);
    faces.forEach(f => { const r = fe(f); if (r) presLines.push(`${eb + r[0] + 1}, P${r[1]}, ${b.p}`); }); });
  L.push('*STEP, NAME=Step-1', '*STATIC', '1.0, 1.0');
  L.push('*BOUNDARY');
  MODEL.bcs.forEach(b => { if (!sets.has(b.id)) return; const n = `N_${sname(b.name)}`;
    if (b.type === 'fixed') L.push(`${n}, 1, 3, 0.0`);
    if (b.type === 'disp') ['ux', 'uy', 'uz'].forEach((k, i) => { if (b[k] !== '' && b[k] != null) L.push(`${n}, ${i + 1}, ${i + 1}, ${b[k]}`); }); });
  MODEL.cps.forEach(c => { if (!rpId.has(c.id)) return; ['ux', 'uy', 'uz'].forEach((k, i) => { if (c[k] !== '' && c[k] != null) L.push(`${sname(c.rp)}, ${i + 1}, ${i + 1}, ${c[k]}`); }); });
  const cl = [];
  MODEL.bcs.forEach(b => { if (b.type !== 'force' || !sets.has(b.id)) return; const ns = sets.get(b.id); if (!ns.length) return; cl.push(`** ${b.name}: ${T('합력을 절점', 'total over')} ${ns.length}${T('개에 고르게', ' nodes')}`);
    ['fx', 'fy', 'fz'].forEach((k, i) => { if (+b[k]) cl.push(`N_${sname(b.name)}, ${i + 1}, ${(+b[k] / ns.length).toExponential(6)}`); }); });
  MODEL.cps.forEach(c => { if (!rpId.has(c.id)) return; ['fx', 'fy', 'fz'].forEach((k, i) => { if (+c[k]) cl.push(`${sname(c.rp)}, ${i + 1}, ${+c[k]}`); }); });
  if (cl.length) L.push('*CLOAD', ...cl);
  if (presLines.length) L.push('*DLOAD', ...presLines);
  L.push('*NODE PRINT', 'U', '*EL PRINT', 'S, MISES', '*END STEP');
  const miss = defMissing();
  return { text: L.join('\n') + '\n', miss, nodes: nOff + rpId.size, elems: eOff };
}
function midMap(M) { if (M._mid) return M._mid; const m = new Map(), A = M.tets10, pr = [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]];
  for (let e = 0; e < A.length / 10; e++) pr.forEach(([a, b], i) => { const p = A[e * 10 + a], q = A[e * 10 + b]; m.set(p < q ? p * 4194304 + q : q * 4194304 + p, A[e * 10 + 4 + i]); }); M._mid = m; return m; }
function faceElems(M) {   // 겉면 삼각형 → (요소, Abaqus 면 번호 S1~S4)
  if (!M._fe) { const T4 = M.tets, map = new Map(), fl = [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];
    const onB = new Uint8Array(M.nodes.length / 3); for (const v of M.btri) onB[v] = 1;
    for (let e = 0; e < T4.length / 4; e++) { let c = 0; for (let k = 0; k < 4; k++) c += onB[T4[e * 4 + k]]; if (c < 3) continue;
      fl.forEach((f, i) => { const a = [T4[e * 4 + f[0]], T4[e * 4 + f[1]], T4[e * 4 + f[2]]].sort((x, y) => x - y); map.set(a.join(','), [e, i + 1]); }); }
    M._fe = map; }
  return f => M._fe.get([M.btri[f * 3], M.btri[f * 3 + 1], M.btri[f * 3 + 2]].sort((x, y) => x - y).join(',')) || null;
}
ACT.fem_export = async () => {
  let r; try { r = buildInp(); } catch (e) { return tell(T('내보내기 실패: ', 'Export failed: ') + e.message); }
  const name = (PROD || 'Product1').replace(/\.[^.]*$/, '') + '_' + MODEL.name.replace(/\W+/g, '') + '.inp';
  await dl(name, r.text);
  tell(T(`해석 입력 저장: ${name} (절점 ${fmtN(r.nodes)}, 요소 ${fmtN(r.elems)})`, `Solver input saved: ${name} (${fmtN(r.nodes)} nodes, ${fmtN(r.elems)} elements)`) + (r.miss ? T(` — 8항목 중 ${r.miss}칸 비어 있음`, ` — ${r.miss} of 8 items empty`) : ''));
};
async function dl(name, text) {
  const blob = new Blob([text], { type: 'text/plain' });
  if (window.SW && SW.download) { try { await SW.download(name, new Uint8Array(await blob.arrayBuffer())); return; } catch (e) { } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function pickText(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { const f = i.files && i.files[0]; res(f ? { name: f.name, text: await f.text() } : null); }; i.click(); }); }
ACT.fem_save = async () => { const name = (PROD || 'Product1').replace(/\.[^.]*$/, '') + '.Fem_SW'; await dl(name, JSON.stringify(MODEL, null, 1)); tell(T('FEM 정의 저장: ', 'FEM definition saved: ') + name + T(' (격자는 [격자 생성]으로 다시 만듭니다)', ' (meshes are regenerated)')); };
ACT.fem_open = async () => { const f = await pickText('.Fem_SW,.json'); if (!f) return; try { const o = JSON.parse(f.text); if (!o || !Array.isArray(o.parts)) throw new Error('형식'); MODEL = Object.assign(blank(), o); MESH.clear(); RES = null; NID = 1 + Math.max(0, ...allItems().map(x => x.id || 0));
  const lost = MODEL.parts.filter(p => !compOf(p.comp)); saveLS(); redrawTree(); draw(); tell(T('FEM 정의를 열었습니다 — [격자 생성]을 누르십시오', 'FEM definition opened — press Generate Mesh') + (lost.length ? T(` (조립에 없는 부품 ${lost.length}개)`, ` (${lost.length} missing components)`) : '')); } catch (e) { tell(T('FEM 정의를 읽지 못했습니다: ', 'Cannot read FEM definition: ') + e.message); } };

/* ───── 결과 불러오기: SWRES (글자) 또는 CSV — 절점 번호(내보낸 .inp 번호) + 값 열 ─────
   SWRES 1
   COLUMNS node ux uy uz mises
   1 0.0 0.0 -1.2e-3 12.5
   … (공백·쉼표 모두 됨, ** 로 시작하면 주석) */
function parseRes(text) {
  const lines = text.split(/\r?\n/); let cols = null; const rows = [];
  for (const ln of lines) { const s = ln.trim(); if (!s || s.startsWith('**') || /^SWRES/i.test(s)) continue;
    if (/^COLUMNS\b/i.test(s)) { cols = s.split(/[\s,]+/).slice(1).map(x => x.toLowerCase()); continue; }
    const p = s.split(/[\s,;]+/); if (!cols && isNaN(+p[0])) { cols = p.map(x => x.toLowerCase()); continue; }
    const v = p.map(Number); if (v.every(isFinite)) rows.push(v); }
  if (!rows.length) throw new Error(T('숫자 줄이 없습니다', 'no numeric rows'));
  cols = cols || ['node', ...rows[0].slice(1).map((_, i) => 'v' + (i + 1))];
  return { cols, rows };
}
ACT.fem_result = async () => {
  if (RES) { resDlg(); return; }
  if (!MESH.size) return tell(T('격자를 먼저 만드십시오 (결과는 내보낸 .inp 의 절점 번호로 맞춥니다)', 'Generate the mesh first (results map by exported node numbers)'));
  const f = await pickText('.swres,.txt,.csv,.dat'); if (!f) return;
  try { const R = parseRes(f.text); RES = { name: f.name, cols: R.cols, rows: R.rows, col: R.cols.includes('mises') ? 'mises' : R.cols[R.cols.length - 1] }; applyRes(); resDlg(); } catch (e) { tell(T('결과를 읽지 못했습니다: ', 'Cannot read results: ') + e.message); }
};
function applyRes() {
  if (!RES) return; const o2 = MODEL.order === 2, ci = RES.cols.indexOf(RES.col), ui = ['ux', 'uy', 'uz'].map(k => RES.cols.indexOf(k));
  const mag = RES.col === '|u|' || RES.col === 'umag'; let mn = 1e300, mx = -1e300, off = 0; const byN = new Map(); RES.rows.forEach(r => byN.set(r[0], r));
  MODEL.parts.filter(p => MESH.has(p.comp)).forEach(p => { const M = MESH.get(p.comp), nn = M.nodes.length / 3, cnt = (o2 ? M.nodes2.length : M.nodes.length) / 3, v = new Float32Array(nn).fill(NaN);
    for (let i = 0; i < nn; i++) { const r = byN.get(off + i + 1); if (!r) continue; const x = mag ? Math.hypot(...ui.map(k => (k >= 0 ? r[k] : 0))) : r[ci]; v[i] = x; if (isFinite(x)) { mn = Math.min(mn, x); mx = Math.max(mx, x); } }
    M.res = v; M.gl = null; off += cnt; });
  RES.min = mn; RES.max = mx; markBars(); redrawTree(); draw();
}
function resDlg() {
  if (!RES) return; const opts = [...RES.cols.filter(c => c !== 'node'), ...(RES.cols.includes('ux') ? ['|u|'] : [])];
  dlg(T('해석 결과 — ', 'Results — ') + RES.name, `<label>${T('색으로 볼 값 ', 'Value ')}<select data-k="col">${opts.map(c => `<option${c === RES.col ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label><p class="nt">${T('범위', 'Range')} ${f3(RES.min)} ~ ${f3(RES.max)} · ${T('레인보우(파랑→빨강)', 'rainbow (blue→red)')}</p><label><input type="checkbox" data-k="off"> ${T('결과 색 끄기', 'Turn off result colours')}</label>`,
    b => { if (b.querySelector('[data-k=off]').checked) { RES = null; MESH.forEach(M => { M.res = null; M.gl = null; }); markBars(); redrawTree(); draw(); return; } RES.col = val(b, 'col'); applyRes(); });
}

/* ───── 3D 겹 캔버스 ───── */
let view = null, cv = null, gl = null, PROG = null, LOC = {}, LINEP = null, labels = null;
function ensureView() {
  if (view) return; const host = $id('view') || document.body;
  view = document.createElement('div'); view.id = 'femview'; view.innerHTML = '<canvas id="femcan"></canvas><div id="femlab"></div><div id="fembusy" hidden></div>'; host.append(view);
  cv = $id('femcan'); labels = $id('femlab'); gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: true });
  if (!gl) { tell(T('WebGL2 가 없어 격자를 그릴 수 없습니다', 'WebGL2 unavailable: cannot draw the mesh')); return; }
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
  if (!ECAM || !cv) return null; const w = cv.clientWidth || 1, h = cv.clientHeight || 1;
  const { t, yaw, pitch, dist, fov } = ECAM, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], up = [-sp * cy, -sp * sy, cp];
  const V = m4.look(eye, t, up), P = m4.persp(fov, w / h, Math.max(dist * 0.002, 1e-3), dist * 6 + sceneR() * 8 + 10);
  MAT = { V, P, PV: m4.mul(P, V), w, h, eye }; return MAT;
}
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
  const M = MESH.get(comp); const N = M.nodes, B = M.btri, nb = B.length / 3, FC = faceColors(comp), R = M.res && RES;
  const pos = new Float32Array(nb * 9), col = new Float32Array(nb * 9);
  for (let f = 0; f < nb; f++) for (let k = 0; k < 3; k++) { const v = B[f * 3 + k], o = f * 9 + k * 3; pos[o] = N[v * 3]; pos[o + 1] = N[v * 3 + 1]; pos[o + 2] = N[v * 3 + 2];
    let c = FC[f] || C_MESH; if (R && !FC[f]) { const x = M.res[v]; c = isFinite(x) ? rainbow((x - RES.min) / ((RES.max - RES.min) || 1)) : [0.6, 0.62, 0.65]; } col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; }
  const es = new Set(), ln = [];
  for (let f = 0; f < nb; f++) for (let k = 0; k < 3; k++) { const a = B[f * 3 + k], b = B[f * 3 + (k + 1) % 3], key = a < b ? a * 4194304 + b : b * 4194304 + a; if (es.has(key)) continue; es.add(key); ln.push(N[a * 3], N[a * 3 + 1], N[a * 3 + 2], N[b * 3], N[b * 3 + 1], N[b * 3 + 2]); }
  const mk = (p, c) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b1 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, p, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (c) { const b2 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b2); gl.bufferData(gl.ARRAY_BUFFER, c, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); } else gl.disableVertexAttribArray(1);
    gl.bindVertexArray(null); return { vao, bufs: [b1] }; };
  if (M.gl) { gl.deleteVertexArray(M.gl.tri.vao); gl.deleteVertexArray(M.gl.lin.vao); }
  M.gl = { tri: mk(pos, col), n: nb * 3, lin: mk(new Float32Array(ln), null), nl: ln.length / 3, sig: glSig(comp) };
}
const glSig = comp => JSON.stringify([MODEL.bcs.filter(b => b.comp === comp).map(b => [b.id, b.type, b.seeds]), MODEL.cps.filter(c => c.comp === comp).map(c => [c.id, c.seeds]), SEL && SEL.id, PREV && PREV.comp === comp ? PREV.faces.size + ':' + [...PREV.faces].slice(0, 3) : 0, RES && RES.col]);
let rafQ = false;
function draw() { if (rafQ) return; rafQ = true; requestAnimationFrame(() => { rafQ = false; drawNow(); }); }
function drawNow() {
  if (!FEM_ON || !gl || !view || view.hidden) { if (labels) labels.innerHTML = ''; return; }
  const d = Math.min(devicePixelRatio || 1, 2), W = Math.max(1, Math.round(cv.clientWidth * d)), H = Math.max(1, Math.round(cv.clientHeight * d)); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const mt = matrices(); if (!mt) { labels.innerHTML = MESH.size ? `<div class="fl" style="left:12px;top:40px">${T('카메라를 기다리는 중 — 3D 를 한 번 돌려 주십시오', 'Waiting for the camera — rotate the 3D view once')}</div>` : ''; return; }
  gl.useProgram(PROG); gl.uniformMatrix4fv(LOC.uPV, false, mt.PV); gl.uniformMatrix4fv(LOC.uV, false, mt.V); gl.enable(gl.DEPTH_TEST);
  MESH.forEach((M, comp) => {
    if (!M.gl || M.gl.sig !== glSig(comp)) buildGL(comp);
    if (SHOW === 1) { gl.uniform1f(LOC.uLit, 1); gl.uniform1f(LOC.uA, 1); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); gl.bindVertexArray(M.gl.tri.vao); gl.drawArrays(gl.TRIANGLES, 0, M.gl.n); gl.disable(gl.POLYGON_OFFSET_FILL); }
    if (SHOW >= 1) { gl.uniform1f(LOC.uLit, 0); gl.uniform1f(LOC.uA, SHOW === 1 ? 0.85 : 1); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(M.gl.lin.vao); gl.vertexAttrib3f(1, 0.08, 0.2, 0.14); gl.drawArrays(gl.LINES, 0, M.gl.nl); gl.disable(gl.BLEND); }
  });
  gl.bindVertexArray(null);
  // 커플링 거미줄·치수선·국부 영역: 덧 선 (깊이 무시)
  const L = [], addL = (a, b, c) => L.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  MODEL.cps.forEach(c => { const M = MESH.get(c.comp); if (!M || !c.c) return; const fs = facesOf(c); if (!fs) return; const ns = faceNodes(M, fs), step = Math.max(1, Math.floor(ns.length / 48)); for (let i = 0; i < ns.length; i += step) addL(c.c, [M.nodes[ns[i] * 3], M.nodes[ns[i] * 3 + 1], M.nodes[ns[i] * 3 + 2]], C_CP); });
  MODEL.dims.forEach(dm => { if (dm.a && dm.b) addL(dm.a, dm.b, [0.98, 0.85, 0.1]); });
  if (DIMP && DIMP.a && !DIMP.b) addL(DIMP.a, DIMP.a, [0.98, 0.85, 0.1]);
  MODEL.locals.forEach(l => { const n = 36; for (const ax of [[0, 1], [1, 2], [0, 2]]) for (let i = 0; i < n; i++) { const p = (k) => { const a = k / n * Math.PI * 2, q = l.c.slice(); q[ax[0]] += l.r * Math.cos(a); q[ax[1]] += l.r * Math.sin(a); return q; }; addL(p(i), p(i + 1), [0.95, 0.3, 0.75]); } });
  if (L.length) { if (!LINEP) { LINEP = { vao: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(LINEP.vao); gl.bindBuffer(gl.ARRAY_BUFFER, LINEP.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.bindVertexArray(null); }
    gl.bindVertexArray(LINEP.vao); gl.bindBuffer(gl.ARRAY_BUFFER, LINEP.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.DYNAMIC_DRAW); gl.disable(gl.DEPTH_TEST); gl.uniform1f(LOC.uLit, 0); gl.uniform1f(LOC.uA, 1); gl.drawArrays(gl.LINES, 0, L.length / 6); gl.bindVertexArray(null); }
  placeLabels(mt);
}
function proj(mt, p) { const M = mt.PV, x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15]; if (w <= 0) return null; return [(x / w * 0.5 + 0.5) * mt.w, (1 - (y / w * 0.5 + 0.5)) * mt.h]; }
function placeLabels(mt) {
  const H = []; const lab = (p, t, cls) => { const s = proj(mt, p); if (s) H.push(`<div class="fl ${cls || ''}" style="left:${s[0].toFixed(1)}px;top:${s[1].toFixed(1)}px">${t}</div>`); };
  MODEL.cps.forEach(c => { if (c.c && MESH.has(c.comp)) lab(c.c, `${esc(c.rp)} <small>Ø${f3(c.r * 2)}</small>`, 'rp'); });
  MODEL.dims.forEach(d => { if (d.a && d.b) lab([(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, (d.a[2] + d.b[2]) / 2], `${esc(d.name)} = ${f3(d.val)}`, 'dm'); });
  MODEL.locals.forEach(l => lab(l.c, `${esc(l.name)} h${l.h}`, 'lc'));
  MODEL.bcs.forEach(b => { const M = MESH.get(b.comp); if (!M || !b.seeds || !b.seeds[0]) return; lab(b.seeds[0].p, `${esc(b.name)}`, 'bc ' + b.type); });
  if (RES) H.push(`<div class="fbar"><b>${esc(RES.col)}</b><span>${f3(RES.max)}</span><i></i><span>${f3(RES.min)}</span></div>`);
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
async function clickAt(cx, cy, shift) {
  const r = rayAt(cx, cy); if (!r) return; const h = hit(r); if (!h) return tell(T('격자 면을 찍으십시오', 'Click on the mesh'));
  const M = MESH.get(h.comp);
  if (TOOL === 'fem_local' && LOCEDIT) { LOCEDIT.c = h.p; LOCEDIT.comp = h.comp; const b = document.querySelector('.femdlg'); if (b) ['cx', 'cy', 'cz'].forEach((k, i) => { const e = b.querySelector(`[data-k=${k}]`); if (e) e.value = f3(h.p[i]); }); draw(); return; }
  if (TOOL === 'fem_dim' && DIMP) { if (!DIMP.a || DIMP.b) { DIMP.a = h.p; DIMP.b = null; } else { DIMP.b = h.p; DIMP.val = Math.hypot(DIMP.a[0] - DIMP.b[0], DIMP.a[1] - DIMP.b[1], DIMP.a[2] - DIMP.b[2]); const e = document.querySelector('.femdlg .cnt'); if (e) e.textContent = T('거리 ', 'Distance ') + f3(DIMP.val) + ' mm'; } draw(); return; }
  if (!EDIT) return;
  if (EDIT.comp != null && EDIT.comp !== h.comp && shift) return tell(T('한 줄은 한 파트의 면만 고릅니다', 'One item = faces of one part'));
  if (!shift || EDIT.comp !== h.comp) { EDIT.seeds = []; }
  EDIT.comp = h.comp; EDIT.seeds.push({ p: h.p }); PREV = { comp: h.comp, faces: facesOf(EDIT) };
  if (TOOL === 'fem_coupling') { const c = await cylFit(M, PREV.faces); if (c && c.r > 0) Object.assign(EDIT, { c: c.c, ax: c.ax, r: c.r, rms: c.rms }); else tell(T('원통으로 맞추지 못했습니다 — 구멍 안쪽 면을 찍으십시오', 'Could not fit a cylinder — click inside a hole')); }
  cntText(); draw();
}
function setTool(t) { TOOL = t; if (!t) { EDIT = null; LOCEDIT = null; DIMP = DIMP && DIMP.b ? null : DIMP; PREV = null; } markBars(); draw(); }
function bindInput() {
  if (bindInput.on) return; bindInput.on = true;
  const host = () => $id('view'); let dn = null;
  const ui = t => t && t.closest && t.closest('.dlg,#tree,.menu,#femlab .fbar');
  const want = e => FEM_ON && TOOL && e.button === 0 && host() && host().contains(e.target) && !ui(e.target);
  addEventListener('pointerdown', e => { if (!want(e)) return; dn = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.stopPropagation(); e.preventDefault(); }, true);
  addEventListener('pointerup', e => { if (!dn || e.pointerId !== dn.id) return; const d = dn; dn = null; e.stopPropagation(); e.preventDefault(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) clickAt(e.clientX, e.clientY, e.shiftKey); }, true);
  ['mousedown', 'mouseup', 'click'].forEach(k => addEventListener(k, e => { if (want(e)) { e.stopPropagation(); e.preventDefault(); } }, true));
  addEventListener('keydown', e => { if (!FEM_ON) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    if (e.key === 'Escape' && TOOL) { e.preventDefault(); e.stopPropagation(); document.querySelector('.dlg')?.remove(); setTool(null); return; }
    if (e.key === 'Delete' && SEL && SEL.k === 'item') { e.preventDefault(); e.stopPropagation(); delItem(SEL.id); } }, true);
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
#femlab .fl{position:absolute;transform:translate(-50%,-130%);font:600 11.5px/1.3 system-ui,sans-serif;color:#fff;background:rgba(15,23,42,.78);padding:1px 6px;border-radius:3px;white-space:nowrap}
#femlab .fl.rp{background:#6d28d9}#femlab .fl.dm{background:#a16207}#femlab .fl.lc{background:#be185d}#femlab .fl.bc.fixed{background:#1d4ed8}#femlab .fl.bc.disp{background:#0e7490}#femlab .fl.bc.force{background:#b91c1c}#femlab .fl.bc.pressure{background:#c2410c}
#femlab .fbar{position:absolute;right:14px;top:40px;display:flex;flex-direction:column;align-items:center;gap:2px;font:11px system-ui;color:#fff;text-shadow:0 1px 2px #000;pointer-events:none}
#femlab .fbar i{display:block;width:16px;height:180px;border:1px solid #fff;background:linear-gradient(#ff0000,#ffff00,#00ff00,#00ffff,#0000ff)}
#fembusy{position:absolute;left:50%;top:12px;transform:translateX(-50%);background:#1e293b;color:#fff;padding:5px 12px;border-radius:4px;font:13px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.femdlg{padding:6px 10px;font-size:12.5px;max-width:460px}.femdlg label{display:inline-block;margin:3px 10px 3px 0}.femdlg label.w{display:block}.femdlg textarea{display:block;width:420px;max-width:100%;font:12px system-ui}
.femdlg input,.femdlg select{font:inherit;margin-left:3px}.femdlg .nt{margin:3px 0;color:#475569;font-size:12px}.femdlg .cnt{margin:4px 0;font-weight:600;color:#b45309}.femdlg .u{color:#64748b}
.fembtn{display:flex;gap:6px;justify-content:flex-end;padding:6px 10px}.fembtn button{font:inherit;padding:2px 14px}
#tree .row.femrow.k-fem>.nm{font-weight:700}#tree .row.femrow.dropok{outline:2px dashed #facc15;outline-offset:-2px;background:rgba(250,204,21,.22)}
`;
document.head.append(css);

/* ───── 시작 ───── */
function boot() { hook(); watchTree(); bindInput(); redrawTree(); }
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
setTimeout(boot, 1500);
window.SWFem = { enter: enterFem, exit: exitFem, model: () => MODEL, mesh: c => MESH.get(c), meshAll: doMesh, addPart, buildInp, parseRes, applyRes: (name, text) => { const R = parseRes(text); RES = { name, cols: R.cols, rows: R.rows, col: R.cols.includes('mises') ? 'mises' : R.cols[R.cols.length - 1] }; applyRes(); },
  pickAt: (x, y, sh) => clickAt(x, y, sh), project: p => { const mt = MAT || matrices(); if (!mt) return null; const s = proj(mt, p), r = cv.getBoundingClientRect(); return s ? [s[0] + r.left, s[1] + r.top] : null; }, cam: () => ECAM, hitAt: (x, y) => { const r = rayAt(x, y); const h = r && hit(r); return h ? { comp: h.comp, p: h.p } : null; },
  state: () => ({ on: FEM_ON, tool: TOOL, parts: MODEL.parts.length, meshed: MESH.size, cam: !!ECAM }), tree: redrawTree };
})();
