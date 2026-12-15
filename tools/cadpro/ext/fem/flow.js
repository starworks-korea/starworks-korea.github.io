/* 스타캐드 크래프트 — Flow(유동 해석) 작업대 화면 (126번 기획서, 대표님 12/16 02:44~02:55 KST)
   "CFX 정도의 느낌 … 대칭 벽면 유량 입구 유량 출구는 잘 표시 … 선으로 유량 … 시간에 따른 유량 변화 … 해석 단계 나누기",
   "우리는 CATIA 인터페이스", "인터페이스는 너무 많이 만들지 마 어렵다" → 단추 6개(설정·경계·단계·풀기·결과·나가기), 나머지는 기본값과 글 명령 flow …
   - 화면만 맡음. 격자·입력 파일(.flw)은 솔버 스레드의 coatflow.wasm(Rust), 계산은 swx_flow2d(포트란). 약속 = cad-shell/flow/125번.
   - Product 트리에 Flow.1 (FEM.1 과 나란히). 3D 는 #view 위 겹 2D 캔버스(카메라 = 엔진 nativeCamFull), 단면은 XY 평면(z=0, mm).
   - fem.js 는 고치지 않음. 영상은 공용 SWVideo(ext/common/swvideo.js).
   규칙(46번): eval·동적 import 없음, 알림은 say/notice. */
(() => {
'use strict';
if (typeof WB === 'undefined' || typeof ACT === 'undefined') return;
const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
const LSKEY = 'swcad.flow.', VKEY = 'swcad.fem.views';   // 시점은 구조 해석과 같이 씀 (fem view save)
const ko = () => !(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (ko() ? k : e);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $id = id => document.getElementById(id);
const tell = t => { if (typeof say === 'function') say(t); else { const m = $id('msg'); if (m) m.textContent = t; } };
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const fx = (v, n) => (isFinite(v) ? (+v).toFixed(n == null ? 2 : n).replace(/\.?0+$/, '') : '—');
const sig = v => { if (!isFinite(v)) return '—'; const a = Math.abs(v); return a === 0 ? '0' : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toPrecision(3); };

/* ───── 종류: 색·이름 (126번 3.3 표 — 주황·파랑은 고르기 색이라 쓰지 않음) ───── */
const KIND = {
  inlet: { c: '#16A34A', l: '#4ADE80', ko: '입구', en: 'Inlet', g: '▶' },
  outlet: { c: '#DC2626', l: '#F87171', ko: '출구', en: 'Outlet', g: '▶' },
  open: { c: '#0891B2', l: '#67E8F9', ko: '열림', en: 'Opening', g: '⇄' },
  wall: { c: '#475569', l: '#CBD5E1', ko: '벽', en: 'Wall', g: '▨' },
  moving: { c: '#7C3AED', l: '#D8B4FE', ko: '움직이는 벽', en: 'Moving Wall', g: '⇉' },
  sym: { c: '#CA8A04', l: '#FDE047', ko: '대칭', en: 'Symmetry', g: '┆' },
};
const KEYTYPE = { I: 'inlet', R: 'inlet', O: 'outlet', A: 'open', '#': 'wall', M: 'moving', S: 'sym' };
const ICONS = {
  flow_setup: ['설정 (단면 종류·치수·수지·격자)', 'Setup (section, dimensions, resin, mesh)'],
  flow_bc: ['경계 (입구·출구·열림·벽·움직이는 벽·대칭)', 'Boundary (inlet, outlet, opening, wall, moving wall, symmetry)'],
  flow_step: ['단계 (해석 단계 표: 시간·속도·유량·온도)', 'Steps (table: time, speed, flow rate, temperature)'],
  flow_solve: ['풀기 (입력 파일 .flw 만들기)', 'Solve (write the .flw input)'],
  flow_result: ['결과 (폴더 열기 → 색·유선·선 통과 유량·시간 재생)', 'Results (open folder → colour, streamlines, flux line, playback)'],
  flow_exit: ['Flow 나가기 (어셈블리로)', 'Exit Flow (back to Assembly)'],
};
const FLOW_TB = 'flow_setup flow_bc flow_step flow_solve flow_result flow_exit';
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
try { if (typeof GNAME !== 'undefined') GNAME.flow_setup = 'Flow'; } catch (e) { }

/* 단면 종류별 치수 칸 (coatflow 키, mm) */
const DIMS = {
  slot: [['G', '갭', 'Gap', 0.18], ['hs', '슬롯 폭', 'Slot width', 0.5], ['Ls', '슬롯 길이', 'Slot length', 3], ['Lup', '상류 립', 'Upstream lip', 1], ['Ldn', '하류 립', 'Downstream lip', 1], ['Aup', '상류 공기 길이', 'Upstream air', 2], ['Fdn', '하류 막 길이', 'Downstream film', 5], ['Hair', '공기 높이', 'Air height', 1.2]],
  knife: [['G', '갭', 'Gap', 0.2], ['Lk', '날 바닥 길이', 'Knife land', 1], ['Lpool', '고임 길이', 'Pool length', 2], ['Ldown', '하류 길이', 'Downstream', 5], ['Ytop', '영역 높이', 'Domain height', 1.2]],
};
const RESINS = [['vinylester', '비닐에스터 일반 (가정)', 'Vinyl ester (assumed)'], ['epoxy', '에폭시 일반 (가정)', 'Epoxy (assumed)'], ['kit_slurry', 'KIT 슬러리 (옛 작업)', 'KIT slurry']];

/* ───── 상태 ───── */
let ON = false, MODEL = blank(), DOM = null, BASEV = null, BND = [], SEL = null, TOOL = null, ECAM = null, PROD = '';
let RES = null;   // {frames:[{t, alpha, p, mu, ct, u, v}], nx, ny, xf, yf, hist:{cols, rows}, at, name}
let SHOW = { col: 'u', stream: true, nstream: 12, vector: false, chart: false, labels: true, mesh: false, bnd: true };
/* 아래 막대 [보기] 단추 하나로 돌려 가며 (대표님 12/16 "격자 보기·안 보기, 바운더리 보기·안 보기를 단추 하나로") */
const VIEWS = [[false, true, '경계', 'Boundaries'], [true, true, '격자+경계', 'Mesh + boundaries'], [true, false, '격자', 'Mesh'], [false, false, '결과만', 'Result only']];
const viewIdx = () => Math.max(0, VIEWS.findIndex(v => v[0] === !!SHOW.mesh && v[1] === (SHOW.bnd !== false)));
const viewName = () => { const v = VIEWS[viewIdx()]; return T(v[2], v[3]); };
function viewNext() { const v = VIEWS[(viewIdx() + 1) % VIEWS.length]; SHOW.mesh = v[0]; SHOW.bnd = v[1]; timeBar(!!RES); draw(); tell(T('보기: ', 'View: ') + viewName() + T(' — 다시 누르면 다음 보기', ' — press again for the next view')); return viewName(); }
let PLAY = null, LINEP = null;
function blank() {
  return { name: 'Flow.1', kind: 'slot', frame: '2d', dims: {}, resin: 'vinylester', T: 25, mesh: 0.7, outdt: 0, solver: 'swx_flow2d',
    bcs: [], steps: [{ id: 1, name: T('정상 운전', 'Run'), tend: 0.015 }], mons: [], nid: 10 };
}
const nid = () => (MODEL.nid = (MODEL.nid || 10) + 1);
const st = () => (window.SW && SW.state ? SW.state() : null);
const isProd = () => { const s = st(), a = s && s.ext && s.ext.asm; return !!(a && a.kind === 'prod'); };
const prodName = () => { const s = st(); return (s && s.ext && s.ext.scan && s.ext.scan.prod) || ''; };
const saveLS = () => { try { localStorage.setItem(LSKEY + (PROD || '_'), JSON.stringify(MODEL)); } catch (e) { } };
function loadLS() { try { const s = localStorage.getItem(LSKEY + (PROD || '_')); MODEL = s ? Object.assign(blank(), JSON.parse(s)) : blank(); } catch (e) { MODEL = blank(); } DOM = null; }
const bc = key => MODEL.bcs.find(b => b.key === key);
const bcType = b => (b ? KEYTYPE[b.key] : 'wall');
const dimv = k => { const d = (DIMS[MODEL.kind] || []).find(x => x[0] === k); const v = MODEL.dims[k]; return isFinite(v) ? +v : d ? d[3] : 0; };
const wallU = b => (b && b.mode === 'rot' ? Math.PI * (b.D || 0) / 1000 * (b.rpm || 0) : b ? +b.U || 0 : 0);   // m/min (회전 = π·D·n)

/* ───── coatflow.wasm (솔버 스레드, Rust) ───── */
let CF = null;
async function coat() {
  if (!CF) {
    CF = (async () => {
      let err;
      for (let k = 0; k < 2; k++) {
        const ac = typeof AbortController === 'function' ? new AbortController() : null, tm = setTimeout(() => ac && ac.abort(), 12000);
        try {
          const r = await fetch(BASE + 'coatflow.wasm' + (k ? '?r=' + Date.now() : ''), ac ? { signal: ac.signal } : undefined); if (!r.ok) throw new Error('coatflow.wasm ' + r.status);
          const X = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; DIAG.wasm = 'ok'; return X;
        } catch (e) { err = e && e.name === 'AbortError' ? new Error(T('계산 파일(coatflow.wasm)을 12초 안에 받지 못했습니다', 'coatflow.wasm did not arrive within 12 s')) : e; DIAG.wasm = 'fail: ' + (err && err.message); }
        finally { clearTimeout(tm); }
      }
      throw err;
    })();
    CF.catch(() => { CF = null; });   // 다음에 다시 받을 수 있게
  }
  return CF;
}
function cfRun(X, op, txt) { const b = new TextEncoder().encode(txt), p = X.cf_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); const o = X.cf_run(op, p, b.length); X.cf_free(p, b.length); const m = new Uint8Array(X.memory.buffer); let k = o; while (m[k]) k++; return new TextDecoder().decode(m.slice(o, k)); }
function cfgText() {
  const M = MODEL, L = ['kind ' + M.kind, 'title ' + (PROD || 'flow').replace(/\.[^.]*$/, '').replace(/\s+/g, '_') + '_' + M.kind, 'resin ' + M.resin, 'T ' + M.T, 'mesh ' + M.mesh];
  (DIMS[M.kind] || []).forEach(d => L.push(d[0] + ' ' + dimv(d[0])));
  const mw = bc('M'), U = mw ? wallU(mw) : 5; L.push('U_mpm ' + U); if (mw && mw.slip) L.push('slip_um ' + mw.slip);
  const w = bc('#'); if (w && isFinite(w.theta)) L.push('theta ' + w.theta);
  const I = bc('I'); if (I && isFinite(I.q) && U > 0) L.push('hwet_um ' + (I.q / (U * 1000 / 60) * 1000));
  const R = bc('R'); if (R && isFinite(R.H)) L.push('Hpool ' + R.H);
  const tend = M.steps.length ? M.steps[M.steps.length - 1].tend : 0.05; L.push('tend ' + tend, 'outdt ' + (M.outdt > 0 ? M.outdt : tend / 40));
  return L.join('\n');
}
const flwVal = (txt, k) => { const m = new RegExp('^' + k + '\\s+(\\S+)', 'm').exec(txt); return m ? +m[1] : NaN; };
async function rebuild() {
  trace('wasm'); const X = await coat(); trace('cf1'); const j = JSON.parse(cfRun(X, 1, cfgText())); if (j.error) { trace('done'); throw new Error(j.error); }
  trace('cf2'); const flw = cfRun(X, 2, cfgText());
  DOM = j; BASEV = { U: flwVal(flw, 'U'), qin: flwVal(flw, 'qin'), pres0: flwVal(flw, 'pres0'), TK: flwVal(flw, 'T'), rho: flwVal(flw, 'rho_l') };
  trace('edges'); edges(); trace('sync'); syncBcs(); saveLS(); trace('tree2'); redrawTree(); trace('done'); draw(); return j;
}
/* 칸 지도 → 경계 선분 (유체 칸의 네 이웃을 봄). 바닥(y=0) = 움직이는 벽 M */
function edges() {
  const D = DOM, nx = D.nx, ny = D.ny, at = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? null : D.map[j][i]), fl = c => c === '.' || c === 'L';
  const by = {}; const add = (key, a, b, n) => { (by[key] || (by[key] = [])).push([a[0], a[1], b[0], b[1], n[0], n[1]]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!fl(at(i, j))) continue; const x0 = D.xf[i], x1 = D.xf[i + 1], y0 = D.yf[j], y1 = D.yf[j + 1];
    const nb = [[at(i, j - 1), [x0, y0], [x1, y0], [0, -1], j === 0 ? 'M' : '#'], [at(i, j + 1), [x0, y1], [x1, y1], [0, 1], '#'], [at(i - 1, j), [x0, y0], [x0, y1], [-1, 0], '#'], [at(i + 1, j), [x1, y0], [x1, y1], [1, 0], '#']];
    nb.forEach(q => { const c = q[0]; if (fl(c)) return; add(c == null ? q[4] : KEYTYPE[c] ? c : '#', q[1], q[2], q[3]); }); }
  BND = Object.keys(by).map(key => { // 한 줄로 이어진 선분 합치기
    const S = by[key], H = S.filter(s => s[5] !== 0).sort((a, b) => a[5] - b[5] || a[1] - b[1] || a[0] - b[0]), V = S.filter(s => s[5] === 0).sort((a, b) => a[4] - b[4] || a[0] - b[0] || a[1] - b[1]), out = [];
    const merge = (A, hz) => A.forEach(s => { const l = out[out.length - 1]; if (l && l.hz === hz && l[4] === s[4] && l[5] === s[5] && Math.abs(l[2] - s[0]) < 1e-9 && Math.abs(l[3] - s[1]) < 1e-9) { l[2] = s[2]; l[3] = s[3]; } else { const c = s.slice(); c.hz = hz; out.push(c); } });
    merge(H, 1); merge(V, 0); return { key, type: KEYTYPE[key], segs: out }; });
}
function syncBcs() {
  const have = new Set(BND.map(b => b.key)); MODEL.bcs = MODEL.bcs.filter(b => have.has(b.key));
  const order = ['I', 'R', 'O', 'A', '#', 'M', 'S']; const nm = { I: 'Inlet', R: 'Inlet', O: 'Outlet', A: 'Opening', '#': 'Wall', M: 'Moving Wall', S: 'Symmetry' };
  order.forEach(key => { if (!have.has(key) || bc(key)) return; const b = { id: nid(), key, name: nm[key] + '.1' };
    if (key === 'M') Object.assign(b, { mode: 'lin', U: +(BASEV.U * 60).toFixed(4), D: 380, rpm: 0 });
    if (key === 'I') b.q = +(BASEV.qin * 1e6).toFixed(4);
    if (key === 'R') b.H = +(BASEV.pres0 / (BASEV.rho * 9.81) * 1000).toFixed(2);
    if (key === '#') b.theta = MODEL.kind === 'knife' ? 45 : 60;
    MODEL.bcs.push(b); });
  MODEL.bcs.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
function bcWords(b) {
  if (b.key === 'I') return T('유량 ', 'flow ') + sig(b.q) + ' mm²/s';
  if (b.key === 'R') return T('고임 높이 ', 'pool head ') + sig(b.H) + ' mm (' + sig(BASEV ? BASEV.rho * 9.81 * b.H / 1000 : NaN) + ' Pa)';
  if (b.key === 'O') return T('압력 0 Pa', 'p = 0 Pa'); if (b.key === 'A') return T('대기 0 Pa', 'atmosphere 0 Pa');
  if (b.key === '#') return T('미끄럼 없음, 접촉각 ', 'no slip, contact angle ') + sig(b.theta) + '°';
  if (b.key === 'M') return b.mode === 'rot' ? T(`회전 Ø${sig(b.D)} · ${sig(b.rpm)} rpm = ${sig(wallU(b))} m/min`, `rotating Ø${sig(b.D)} · ${sig(b.rpm)} rpm = ${sig(wallU(b))} m/min`) : 'U = ' + sig(b.U) + ' m/min';
  return T('잘린 면', 'cut plane');
}

/* ───── 단계 → 값 풀기, .flw 만들기 ───── */
function stepsResolved() {   // 빈 칸 = 앞 단계 값 그대로
  const mw = bc('M'), I = bc('I'), R = bc('R'); let U = mw ? wallU(mw) : 0, q = I ? I.q : 0, H = R ? R.H : 0, Tc = MODEL.T;
  return MODEL.steps.map((s, i) => { const set = {}; ['U', 'q', 'H', 'T'].forEach(k => { set[k] = s[k] != null && s[k] !== '' && isFinite(+s[k]); });
    const from = { U, q, H, T: Tc }; if (set.U) U = +s.U; if (set.q) q = +s.q; if (set.H) H = +s.H; if (set.T) Tc = +s.T;
    return { i, name: s.name || 'Step.' + (i + 1), tend: +s.tend, U, q, H, T: Tc, ramp: !!s.ramp, set, from }; });
}
async function buildFlw() {
  if (!DOM) await rebuild(); const X = await coat(); let flw = cfRun(X, 2, cfgText()); if (/^# error/m.test(flw)) throw new Error(flw.split('\n').find(l => /^# error/.test(l)));
  const rho = BASEV.rho || 1050, L = stepsResolved().map(s => `step ${String(s.name).replace(/\s+/g, '_')} ${s.tend} ${(s.U / 60).toPrecision(8)} ${(bc('I') ? s.q * 1e-6 : 0).toPrecision(8)} ${(s.T + 273.15).toFixed(2)} ${(bc('R') ? rho * 9.81 * s.H / 1000 : 0).toPrecision(6)} ${MODEL.outdt > 0 ? MODEL.outdt : 0} ${s.ramp ? 1 : 0}`);
  const lines = flw.split('\n').filter(l => !/^step\s/.test(l)); let e = lines.map(l => l.trim()).lastIndexOf('end'); if (e < 0) e = lines.length; lines.splice(e, 0, ...L);
  return { name: ((/^title\s+(\S+)/m.exec(flw) || [0, 'flow'])[1]) + '.flw', text: lines.join('\n') };
}

/* ───── 막대 바꾸기·들어가기·나가기 (FEM 과 같은 방식, fem.js 는 안 고침) ───── */
let ASM0 = null;
function swapBars(on) {
  if (on && !ASM0) { ASM0 = WB.asm; WB.asm = { name: 'Flow Analysis', icon: 'wb_assembly', ins: 'Flow', mode: '3d', doc: ASM0.doc, get tb() { return FLOW_TB; }, set tb(v) { } }; }
  else if (!on && ASM0) { WB.asm = ASM0; ASM0 = null; }
  if (on) try { if (typeof TB !== 'undefined') { let ch = false; Object.keys(TB).forEach(k => { if (/^asm:flow_/.test(k)) { delete TB[k]; ch = true; } }); if (ch && typeof tbSave === 'function') tbSave(); } } catch (e) { }
  if (typeof bars === 'function') try { bars(); } catch (e) { }
  markBars();
}
/* 단추 그림이 서버에서 안 오거나 늦으면(대표님 12/16 "아이콘이 하나도 없네") 이 파일 안의 그림으로 바꿈 */
const ICON_SVG = {"flow_setup":"<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"48\" height=\"48\"><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"10\" fill=\"#EEF2FF\" stroke=\"#C7D2FE\" stroke-width=\"1.4\"/><path d=\"M8 13h32v22H8z\" fill=\"#fff\" stroke=\"#8a94a6\" stroke-width=\"1.1\"/><path d=\"M8 20h14v8h18\" fill=\"none\" stroke=\"#223047\" stroke-width=\"1.6\" stroke-linejoin=\"round\"/><path d=\"M8 28h32v7H8z\" fill=\"#BAE6FD\" stroke=\"none\"/><path d=\"M8 35h32\" stroke=\"#223047\" stroke-width=\"1.6\"/><circle cx=\"33\" cy=\"17\" r=\"6.2\" fill=\"#F8FAFC\" stroke=\"#1E3A8A\" stroke-width=\"1.4\"/><path d=\"M33 13.4v7.2M29.4 17h7.2M30.5 14.5l5 5M35.5 14.5l-5 5\" stroke=\"#1E3A8A\" stroke-width=\"1.3\" stroke-linecap=\"round\"/><circle cx=\"33\" cy=\"17\" r=\"1.7\" fill=\"#F8FAFC\" stroke=\"#1E3A8A\" stroke-width=\"1.1\"/></svg>","flow_bc":"<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"48\" height=\"48\"><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"10\" fill=\"#EEF2FF\" stroke=\"#C7D2FE\" stroke-width=\"1.4\"/><rect x=\"15\" y=\"13\" width=\"18\" height=\"22\" fill=\"#F8FAFC\" stroke=\"none\"/><path d=\"M15 13h18\" stroke=\"#475569\" stroke-width=\"2.2\"/><path d=\"M17 13l-2-3M22 13l-2-3M27 13l-2-3M32 13l-2-3\" stroke=\"#475569\" stroke-width=\"1\"/><path d=\"M15 35h18\" stroke=\"#7C3AED\" stroke-width=\"2.4\"/><path d=\"M19 39h9m-3-2.4l3 2.4-3 2.4\" fill=\"none\" stroke=\"#7C3AED\" stroke-width=\"1.3\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M15 13v22\" stroke=\"#16A34A\" stroke-width=\"2.4\"/><path d=\"M6 19h7m-2.6-2.4L13 19l-2.6 2.4M6 29h7m-2.6-2.4L13 29l-2.6 2.4\" fill=\"none\" stroke=\"#16A34A\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M33 13v22\" stroke=\"#DC2626\" stroke-width=\"2.4\"/><path d=\"M35 19h7m-2.6-2.4L42 19l-2.6 2.4M35 29h7m-2.6-2.4L42 29l-2.6 2.4\" fill=\"none\" stroke=\"#DC2626\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>","flow_step":"<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"48\" height=\"48\"><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"10\" fill=\"#EEF2FF\" stroke=\"#C7D2FE\" stroke-width=\"1.4\"/><path d=\"M9 36h31M9 36V11\" fill=\"none\" stroke=\"#475569\" stroke-width=\"1.3\" stroke-linecap=\"round\"/><path d=\"M9 31h8l4-9h8v-7h10\" fill=\"none\" stroke=\"#1E3A8A\" stroke-width=\"2\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M19 13v23M29 13v23\" stroke=\"#EA580C\" stroke-width=\"1.1\" stroke-dasharray=\"2.4 2\"/><g font-family=\"Arial\" font-size=\"7\" font-weight=\"700\" fill=\"#EA580C\" text-anchor=\"middle\"><text x=\"14\" y=\"42\">1</text><text x=\"24\" y=\"42\">2</text><text x=\"34.5\" y=\"42\">3</text></g></svg>","flow_solve":"<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"48\" height=\"48\"><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"10\" fill=\"#EEF2FF\" stroke=\"#C7D2FE\" stroke-width=\"1.4\"/><path d=\"M8 14h20v20H8z\" fill=\"#fff\" stroke=\"#8a94a6\" stroke-width=\"1\"/><path d=\"M8 19c6-3 10 3 20 0M8 25c6-3 10 3 20 0M8 31c6-3 10 3 20 0\" fill=\"none\" stroke=\"#0891B2\" stroke-width=\"1.3\"/><path d=\"M27 12l14 12-14 12z\" fill=\"#00a06b\" stroke=\"#007a52\" stroke-width=\"1.4\" stroke-linejoin=\"round\"/></svg>","flow_result":"<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"48\" height=\"48\"><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"10\" fill=\"#EEF2FF\" stroke=\"#C7D2FE\" stroke-width=\"1.4\"/><defs><linearGradient id=\"g\" x1=\"0\" x2=\"1\"><stop offset=\"0\" stop-color=\"#2563EB\"/><stop offset=\".35\" stop-color=\"#22D3EE\"/><stop offset=\".6\" stop-color=\"#A3E635\"/><stop offset=\".8\" stop-color=\"#FACC15\"/><stop offset=\"1\" stop-color=\"#EF4444\"/></linearGradient></defs><rect x=\"8\" y=\"12\" width=\"32\" height=\"19\" fill=\"url(#g)\" stroke=\"#223047\" stroke-width=\"1.1\"/><path d=\"M8 17c8 0 10 4 16 4s9-5 16-5M8 22c8 0 10 3 16 3s9-4 16-4M8 27c8 0 11 1 16 1s10-2 16-2\" fill=\"none\" stroke=\"#fff\" stroke-width=\"1.2\" stroke-opacity=\".9\"/><path d=\"M9 40h4l4-3 5 2 5-5 5 1 6-4\" fill=\"none\" stroke=\"#1E3A8A\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></svg>","flow_exit":"<?xml version=\"1.0\" encoding=\"UTF-8\"?><svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 48 48\" width=\"48\" height=\"48\"><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"10\" fill=\"#EEF2FF\" stroke=\"#C7D2FE\" stroke-width=\"1.4\"/><path d=\"M22 11H11v26h11\" fill=\"none\" stroke=\"#223047\" stroke-width=\"1.8\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/><path d=\"M18 24h20m-6.5-6.5L38 24l-6.5 6.5\" fill=\"none\" stroke=\"#DC2626\" stroke-width=\"2.4\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/></svg>"};
const DIAG = { icons: 0, wasm: 'no', err: '', prev: '', safe: '' };
/* 발자국(대표님 12/16 "flow info 치면 화면이 멈춤"): 들어가는 단계마다 이름을 저장해 두고, 끝까지 못 가고 꺼졌으면 다음에는 그 단계를 건너뜀 */
const FV = '233.45', TKEY = 'swcad.flow.trace', SKEY = 'swcad.flow.safe';
const STAGE = { bars: ['도구 막대', 'toolbar'], view: ['3D 겹 화면', 'overlay'], tree: ['트리', 'tree'], wasm: ['계산 파일 받기', 'loading coatflow'], cf1: ['단면 계산', 'section build'], cf2: ['입력 글 만들기', 'input text'], edges: ['경계 찾기', 'boundary scan'], sync: ['경계 목록', 'boundary list'], tree2: ['트리 다시 그리기', 'tree redraw'], fit: ['화면 맞춤(카메라)', 'camera fit'], draw: ['단면 그리기', 'drawing'] };
const trace = s => { try { localStorage.setItem(TKEY, s + '|' + Date.now() + '|' + FV); } catch (e) { } };
const tick = () => new Promise(r => setTimeout(r, 0));
(() => { try { const t = (localStorage.getItem(TKEY) || '').split('|'); if (t[0] && t[0] !== 'done' && STAGE[t[0]]) { DIAG.prev = t[0]; localStorage.setItem(SKEY, t[0] + '|' + FV); } localStorage.removeItem(TKEY);
  const s = (localStorage.getItem(SKEY) || '').split('|'); if (s[0] && s[1] === FV) DIAG.safe = s[0]; else if (s[0]) localStorage.removeItem(SKEY); } catch (e) { } })();
const stageWord = s => (STAGE[s] ? T(STAGE[s][0], STAGE[s][1]) : s);
let DRAWN = 0;
function iconFix(i) { const m = /icons\/(flow_[a-z]+)\.svg/.exec((i && i.getAttribute && i.getAttribute('src')) || ''); if (!m || !ICON_SVG[m[1]]) return; i.dataset.flowic = m[1]; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ICON_SVG[m[1]]); DIAG.icons++; }
document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') iconFix(e.target); }, true);
function iconCheck() { document.querySelectorAll('.ib img').forEach(i => { if (!i.complete || !i.naturalWidth) iconFix(i); }); }
function markBars() { clearTimeout(markBars.t); markBars.t = setTimeout(iconCheck, 1200); document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return; b.classList.toggle('on', (n === 'flow_result' && !!RES) || (n === 'flow_bc' && TOOL === 'bc')); b.setAttribute('aria-label', T(ICONS[n][0], ICONS[n][1])); b.title = T(ICONS[n][0], ICONS[n][1]); }); paintTop(); }
async function enter() {
  if (!isProd()) return tell(T('Flow 는 Product(조립) 문서에서 씁니다', 'Flow works in a Product (assembly) document'));
  try { if (window.SWFem && SWFem.on()) SWFem.exit(true); if (window.SWRobotWB && SWRobotWB.shown && SWRobotWB.shown()) SWRobotWB.show(false); } catch (e) { }
  trace('bars'); hook(); ON = true; swapBars(true); trace('view'); ensureView(); view.hidden = false; trace('tree'); redrawTree();
  banner(null); DRAWN = 0; const safe = DIAG.safe; await tick();
  if (safe && /^(cf1|cf2|edges|sync|tree2)$/.test(safe)) { MODEL = blank(); DOM = null; saveLS(); }
  if (!DOM) { tell(T('Flow: 단면 만드는 중…', 'Flow: building the section…')); try { await rebuild(); } catch (e) { trace('done'); DIAG.err = String(e && e.message || e); banner(T('단면을 만들지 못했습니다: ', 'Cannot build the section: ') + DIAG.err); tell(T('단면을 만들지 못했습니다: ', 'Cannot build the section: ') + DIAG.err); return; } }
  if (!ON) { trace('done'); return; }
  await tick();
  if (safe !== 'fit') { trace('fit'); try { fit(); } catch (e) { DIAG.err = String(e && e.message || e); } await tick(); }
  if (safe !== 'draw') { trace('draw'); try { drawNow(); } catch (e) { DIAG.err = String(e && e.message || e); } }
  trace('done'); draw();
  if (safe) banner(T('지난번에 「' + stageWord(safe) + '」 단계에서 화면이 멈춘 기록이 있어 이번에는 그 단계를 건너뛰었습니다. 커맨드에 flow diag 를 쳐서 나오는 글을 알려 주시면 원인을 고치겠습니다.', 'Last time the page froze at "' + stageWord(safe) + '", so that step was skipped. Run: flow diag'), true);
  tell(T('Flow: [설정]에서 단면·수지 → [경계] 값 → [단계] → [풀기] → [결과]. 트리 줄을 두 번 누르면 고침', 'Flow: Setup → Boundary → Steps → Solve → Results. Double-click a tree row to edit'));
}
function exit(quiet) { if (!ON) return; playStop(); ON = false; TOOL = null; swapBars(false); if (view) view.hidden = true; timeBar(false); SEL = null; redrawTree(); if (!quiet) tell(T('어셈블리로 돌아왔습니다 (위 Flow 단추를 누르면 다시 유동 해석)', 'Back to Assembly')); }
function banner(msg, info) {   // 3D 가운데 알림(상태줄은 엔진 글이 덮어써서 안 보일 수 있음)
  let b = $id('flowwarn'); if (!msg) { if (b) b.remove(); return; } if (!view) return;
  if (!b) { b = document.createElement('div'); b.id = 'flowwarn'; b.style.cssText = 'position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);max-width:min(520px,86%);background:#fff;border:1px solid #1E3A8A;padding:12px 14px;font-size:13px;color:#0F172A;pointer-events:auto;text-align:center;z-index:2'; view.append(b); }
  b.innerHTML = '<div style="margin-bottom:8px"></div><button type="button" style="height:28px;padding:0 14px;border:1px solid #1E3A8A;background:#1E3A8A;color:#fff;font:inherit;cursor:pointer"></button>';
  b.firstChild.textContent = msg + T(' — 인터넷 연결을 확인하고 다시 눌러 주세요.', ' — check the connection and retry.'); b.lastChild.textContent = T('다시 시도', 'Retry'); b.lastChild.onclick = () => { banner(null); if (!info) enter(); }; if (info) { b.firstChild.textContent = msg; b.lastChild.textContent = T('닫기', 'Close'); }
}
function diagText() {
  const ic = [...document.querySelectorAll('.ib img')].filter(i => /flow_/.test(i.getAttribute('src') || '') || i.dataset.flowic).map(i => (i.dataset.flowic ? i.dataset.flowic + '(내장)' : (i.getAttribute('src') || '').replace(/.*\/|\.svg.*/g, '')) + ':' + (i.complete && i.naturalWidth ? 'ok' : 'X'));
  let sw = '?', coi = '?'; try { sw = navigator.serviceWorker && navigator.serviceWorker.controller ? 'on' : 'off'; coi = String(self.crossOriginIsolated); } catch (e) { }
  return ['flow diag', 'on=' + ON + ' cells=' + (DOM ? DOM.nx * DOM.ny : 0) + ' cam=' + !!ECAM + ' view=' + !!(view && !view.hidden), 'icons ' + (ic.join(' ') || '(없음)') + ' · 내장으로 바꾼 횟수 ' + DIAG.icons, 'coatflow.wasm ' + DIAG.wasm, 'sw=' + sw + ' isolated=' + coi + ' wb=' + (typeof S !== 'undefined' ? S.wb : '?'), 'err ' + (DIAG.err || '-'), 'trace prev=' + (DIAG.prev || '-') + ' safe=' + (DIAG.safe || '-') + ' v=' + FV + ' dpr=' + (self.devicePixelRatio || 1) + ' view=' + (cv ? cv.clientWidth + 'x' + cv.clientHeight : '-') + ' cam=' + (ECAM ? JSON.stringify({ t: ECAM.t, yaw: ECAM.yaw, pitch: ECAM.pitch, dist: ECAM.dist, fov: ECAM.fov }) : '-')].join('\n');
}
function fit() { if (!DOM) return; try { SW.send({ t: 'robot', op: 'camfit', lo: [DOM.xf[0], DOM.yf[0], 0], hi: [DOM.xf[DOM.nx], DOM.yf[DOM.ny], 0], top: true }); SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } }
function hook() {
  if (hook.done || !(window.SW && SW.onState)) return; hook.done = true;
  SW.onState(() => { const p = prodName(); if (p !== PROD) { PROD = p; if (!ON) loadLS(); } if (ON && !isProd()) { const s = st(); if (s && s.ext && s.ext.asm && s.ext.asm.kind && s.ext.asm.kind !== 'prod') exit(true); } });
  const prev = window.nativeCamFull; window.nativeCamFull = c => { if (c && isFinite(c.dist)) { ECAM = c; if (ON) draw(); } if (prev) try { prev(c); } catch (e) { } };
  try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
}
const setWB0 = window.setWB;
if (typeof setWB0 === 'function') window.setWB = (k, m) => { if (ON && k !== 'asm') exit(true); setWB0(k, m); setTimeout(paintTop, 0); };
/* 위 작업대 묶음(어셈블리·로봇·FEM 옆)에 Flow 단추 */
function topBar() {
  if ($id('flowTop')) return; const g = $id('femWbs'); if (!g) return void setTimeout(topBar, 600);
  const b = document.createElement('button'); b.id = 'flowTop'; b.className = 'femwb'; b.innerHTML = '<img src="icons/wb_flow.svg" alt="">';
  b.onclick = e => { e.stopPropagation(); if (ON) return exit(); if (typeof S !== 'undefined' && S.wb !== 'asm') { setWB('asm'); setTimeout(enter, 150); } else enter(); };
  g.append(b); paintTop();
  // Flow 중에 어셈블리·로봇·FEM 단추를 누르면 먼저 Flow 를 끔 (막대 원래대로 돌린 뒤 넘김)
  document.addEventListener('click', e => { if (ON && e.target.closest && e.target.closest('#asmTop,#rbTop,#femTop')) exit(true); }, true);
  const back = e => { if (!ON || !e.target.closest) return; if (e.target.closest('#tree .row.k-prod')) { e.stopImmediatePropagation(); e.preventDefault(); exit(); } };
  document.addEventListener('dblclick', back, true);
}
function paintTop() { const b = $id('flowTop'); if (!b) return; b.classList.toggle('on', ON); const t = T('유동 해석(Flow) 켜기·끄기 — 켜면 트리 맨 아래에 Flow.1 이 생깁니다', 'Flow analysis on/off — adds Flow.1 at the bottom of the tree'); b.title = t; b.setAttribute('aria-label', t); if (ON) ['asmTop', 'femTop', 'rbTop'].forEach(id => { const o = $id(id); if (o) o.classList.remove('on'); }); }

/* ───── 트리: Product 아래 Flow.1 → Domain · Boundaries · Steps · Results ───── */
const CLOSED = {}; let treeBusy = false;
function rowEl(cls, label, glyph, kids, id, extra, gcol) {
  const li = document.createElement('li'), r = document.createElement('div');
  r.className = 'row flowrow ' + cls + (SEL === id ? ' sel' : ''); r.dataset.flowid = id;
  r.innerHTML = `<span class="tw">${kids ? (CLOSED[id] ? '+' : '−') : ''}</span><span class="gl"${gcol ? ` style="color:${gcol}"` : ''}>${glyph}</span><span class="nm">${label}${extra ? ` <small style="opacity:.78;font-weight:normal">${extra}</small>` : ''}</span>`;
  li.append(r); r.querySelector('.tw').onclick = e => { e.stopPropagation(); CLOSED[id] = !CLOSED[id]; redrawTree(); };
  r.onclick = e => { e.stopPropagation(); SEL = id; redrawTree(); draw(); };
  return [li, r];
}
function buildTree() {
  const [root, rr] = rowEl('k-flow', esc(MODEL.name), '≋', ON, 'flow', ON ? T('작업 중', 'active') : '');
  if (!ON) { rr.title = T('두 번 누르면 유동 해석(Flow) 작업대', 'Double-click to open the Flow workbench'); rr.ondblclick = e => { e.stopPropagation(); enter(); }; return root; }
  rr.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); if (typeof closeMenus === 'function') closeMenus(); if (typeof popMenu === 'function') popMenu([
    { label: T('Flow 정의 저장 (.Flow_SW)', 'Save Flow Definition (.Flow_SW)'), fn: saveDef }, { label: T('Flow 정의 열기', 'Open Flow Definition'), fn: openDef },
    { label: T('해석 입력 내보내기 (.flw)', 'Export Solver Input (.flw)'), fn: () => ACT.flow_solve() }, { sep: true }, { label: T('화면에 맞추기', 'Fit to Section'), fn: fit }, { label: T('Flow 처음부터', 'Reset Flow'), fn: () => { MODEL = blank(); DOM = null; RES = null; rebuild().then(fit); } }], e.clientX, e.clientY); };
  if (CLOSED.flow) return root; const ul = document.createElement('ul'); root.append(ul);
  const kn = MODEL.kind === 'knife' ? T('나이프 코팅', 'knife coating') : T('슬롯 다이', 'slot die'), rs = (RESINS.find(r => r[0] === MODEL.resin) || RESINS[0]);
  { const [li, r] = rowEl('k-dom', 'Domain.1', '▦', false, 'dom', `· ${T('2D 평면', '2D planar')} · ${kn} · ${esc(T(rs[1], rs[2]).replace(/ \(.*/, ''))} ${MODEL.T} ℃${DOM ? ' · ' + (DOM.nx * DOM.ny).toLocaleString('en-US') + T(' 칸', ' cells') : ''}`); r.ondblclick = e => { e.stopPropagation(); ACT.flow_setup(); }; ul.append(li); }
  { const [li] = rowEl('k-grp', 'Boundaries', '▸', true, 'bcs', '· ' + MODEL.bcs.length); ul.append(li);
    if (!CLOSED.bcs) { const u2 = document.createElement('ul'); li.append(u2); MODEL.bcs.forEach(b => { const K = KIND[bcType(b)]; const [l2, r2] = rowEl('k-bc', esc(b.name), K.g, false, 'bc' + b.id, '· ' + esc(bcWords(b)), K.l); r2.ondblclick = e => { e.stopPropagation(); bcDlg(b); }; u2.append(l2); }); } }
  { const [li, r] = rowEl('k-grp', 'Steps', '▸', true, 'steps', '· ' + MODEL.steps.length); r.ondblclick = e => { e.stopPropagation(); ACT.flow_step(); }; ul.append(li);
    if (!CLOSED.steps) { const u2 = document.createElement('ul'); li.append(u2); let t0 = 0; MODEL.steps.forEach((s, i) => { const [l2, r2] = rowEl('k-step', 'Step.' + (i + 1) + ' ' + esc(s.name || ''), '◷', false, 'st' + s.id, `· ${sig(t0)} → ${sig(s.tend)} s`); t0 = s.tend; r2.ondblclick = e => { e.stopPropagation(); ACT.flow_step(); }; u2.append(l2); }); } }
  { const fr = RES ? RES.frames : null, has = fr && fr.length; const [li, r] = rowEl('k-res' + (has ? '' : ' dimrow'), 'Results', '▤', !!has, 'res', has ? `· ${fr.length}${T(' 장면', ' frames')} · ${sig(fr[0].t)} → ${sig(fr[fr.length - 1].t)} s` : T('· (아직 없음)', '· (none yet)'));
    r.ondblclick = e => { e.stopPropagation(); ACT.flow_result(); }; ul.append(li);
    if (has && !CLOSED.res) { const u2 = document.createElement('ul'); li.append(u2); MODEL.mons.forEach(m => { const q = fluxOf(m); const [l2, r2] = rowEl('k-mon', esc(m.name), '┃', false, 'mon' + m.id, q ? `· ${T('통과 유량', 'flux')} ${sig(q.q)} mm²/s` : ''); r2.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); if (typeof popMenu === 'function') popMenu([{ label: T('지우기', 'Delete'), fn: () => { MODEL.mons = MODEL.mons.filter(x => x !== m); saveLS(); redrawTree(); draw(); } }], e.clientX, e.clientY); }; u2.append(l2); }); } }
  return root;
}
function redrawTree() {
  const box = $id('tree'); if (!box) return; const old = box.querySelector('li.flowroot'); if (old) old.remove(); if (!isProd() || (!ON && !MODEL.bcs.length)) return;
  const rootRow = box.querySelector(':scope > ul > li > .row.k-prod'); if (!rootRow) return; const ul = rootRow.parentElement.querySelector(':scope > ul'); if (!ul) return;
  treeBusy = true; try { const li = buildTree(); li.classList.add('flowroot'); ul.append(li); } finally { treeBusy = false; }
}
function watchTree() { const box = $id('tree'); if (!box || watchTree.on) return; watchTree.on = true; new MutationObserver(() => { if (treeBusy || (!ON && !MODEL.bcs.length)) return; if (!box.querySelector('li.flowroot')) redrawTree(); }).observe(box, { childList: true }); }

/* ───── 창 ───── */
function css() { if ($id('flowCss')) return; const c = document.createElement('style'); c.id = 'flowCss'; c.textContent = `
#flowview{position:absolute;inset:0;pointer-events:none;z-index:3}#flowcan{position:absolute;inset:0;width:100%;height:100%}
.flwdlg{padding:8px;font-size:12.5px;max-height:72vh;overflow:auto}.flwdlg fieldset{background:#fff;border:1px solid #475569;margin:0 0 6px;padding:6px 8px;min-width:0}.flwdlg legend{color:#1E3A8A;font-weight:500;padding:0 4px}
.flwdlg .rw{display:flex;align-items:center;gap:6px;margin:3px 0}.flwdlg .rw>label{width:40%;flex:none}.flwdlg input[type=text],.flwdlg select{flex:1;min-width:0;height:24px;border:1px solid #475569;background:#fff;padding:1px 5px;font:inherit}
.flwdlg .u{color:#475569;font-size:12px;width:52px;flex:none}.flwdlg .kd{display:flex;align-items:center;gap:6px;padding:1px 4px;white-space:nowrap;border:1px solid transparent}.flwdlg .kd.on{background:#DBEAFE;border-color:#2563EB;font-weight:700;color:#1E3A8A}.flwdlg .kd.off{opacity:.45}
.flwdlg .kd small{margin-left:auto;color:#475569;font-weight:400;font-size:11.5px}.flwdlg table{border-collapse:collapse;width:100%;background:#fff}.flwdlg th,.flwdlg td{border:1px solid #B9C4D6;padding:2px 4px;text-align:center;font-size:12px}
.flwdlg th{background:#E4EAF4;font-weight:500;color:#1E3A8A}.flwdlg td.l{text-align:left;white-space:nowrap}.flwdlg td input[type=text]{width:100%;border:0;text-align:center;height:22px;background:transparent}.flwdlg td.m{background:#FFF1E6}.flwdlg td.m input{font-weight:700;color:#C2410C}
.flwdlg .note{color:#475569;font-size:11.5px;margin:2px 0}.flwbtn{display:flex;justify-content:flex-end;gap:6px;padding:0 8px 8px}.flwbtn button,.flwdlg button{min-width:64px;height:26px;background:#fff;border:1px solid #475569;border-radius:3px;font:inherit;cursor:pointer}.flwbtn button:hover,.flwdlg button:hover{background:#CFE0FB}
.flwwin{position:fixed;z-index:40;background:#F3F6FB;border:2px solid #1E3A8A;box-shadow:4px 6px 18px rgba(0,0,0,.45);min-width:300px;max-width:96vw}.flwwin .dt{background:#1E3A8A;color:#fff;font-weight:500;padding:4px 8px;display:flex;cursor:move;touch-action:none}.flwwin .dt button{margin-left:auto;background:none;border:0;color:#fff;font-size:15px;cursor:pointer}
#flowbar{position:absolute;left:0;right:0;bottom:0;background:#F3F6FB;border-top:1px solid #B9C4D6;padding:5px 10px 6px;z-index:7;font-size:12.5px;pointer-events:auto}#flowbar .r1{display:flex;align-items:center;gap:8px;flex-wrap:wrap}#flowbar button{min-width:30px;height:26px;border:1px solid #475569;border-radius:3px;background:#fff;cursor:pointer;font:inherit}#flowbar button.on{background:#DBEAFE;border-color:#2563EB}
#flowbar input[type=range]{width:100%;margin:4px 0 0}#flowbar .bands{display:flex;height:14px;margin-top:3px;font-size:10px;line-height:14px;text-align:center;overflow:hidden}#flowbar .bands div{border:1px solid #2563EB;background:#DBEAFE;white-space:nowrap;overflow:hidden}#flowbar .bands div.on{background:#FDBA74;border-color:#EA580C}
#tree .flowrow.dimrow{opacity:.6}`; document.head.append(c); }
function dlg(title, html, ok, wide) {
  const d = typeof win === 'function' ? win(title, wide) : null; if (!d) return null; css();
  const b = document.createElement('div'); b.className = 'flwdlg'; b.innerHTML = html; d.append(b);
  const bt = document.createElement('div'); bt.className = 'flwbtn'; bt.innerHTML = `<button data-a="ok">OK</button><button data-a="no">${T('취소', 'Cancel')}</button>`; d.append(bt);
  bt.querySelector('[data-a=ok]').onclick = async () => { try { if ((await ok(b)) !== false) { d.remove(); TOOL = null; markBars(); } } catch (e) { tell(e.message); } };
  bt.querySelector('[data-a=no]').onclick = () => { d.remove(); TOOL = null; markBars(); draw(); };
  requestAnimationFrame(() => requestAnimationFrame(() => { const v = $id('view'), rt = $id('rtb'); if (!v) return; const r = v.getBoundingClientRect(), w = d.offsetWidth, x0 = rt && rt.getBoundingClientRect().width ? rt.getBoundingClientRect().left : r.right; d.style.left = Math.max(8, x0 - w - 12) + 'px'; d.style.top = Math.max(8, r.bottom - d.offsetHeight - 12) + 'px'; }));
  return b;
}
function fwin(key, title, html, x, y) {
  css(); let d = $id('flowwin-' + key); const first = !d;
  if (first) { d = document.createElement('div'); d.id = 'flowwin-' + key; d.className = 'flwwin'; d.innerHTML = '<div class="dt"><span></span><button aria-label="close">×</button></div><div class="flwdlg"></div>'; document.body.append(d);
    d.querySelector('.dt button').onclick = () => { d.remove(); if (key === 'chart') { SHOW.chart = false; resPanel(true); } };
    const t = d.querySelector('.dt'); let o = null; t.onpointerdown = e => { if (e.target.tagName === 'BUTTON') return; t.setPointerCapture(e.pointerId); const r = d.getBoundingClientRect(); o = [e.clientX - r.left, e.clientY - r.top]; };
    t.onpointermove = e => { if (!o) return; d.style.left = Math.max(-d.offsetWidth + 60, Math.min(innerWidth - 60, e.clientX - o[0])) + 'px'; d.style.top = Math.max(0, Math.min(innerHeight - 30, e.clientY - o[1])) + 'px'; }; t.onpointerup = () => { o = null; };
    const v = $id('view'), r = v ? v.getBoundingClientRect() : { left: 0, top: 60, right: innerWidth, bottom: innerHeight }; d.style.left = Math.max(8, x < 0 ? r.right + x : r.left + x) + 'px'; d.style.top = Math.max(8, y < 0 ? r.bottom + y : r.top + y) + 'px'; }
  d.querySelector('.dt span').textContent = title; const b = d.querySelector('.flwdlg'); b.innerHTML = html; return b;
}
const val = (b, k) => { const e = b.querySelector(`[data-k="${k}"]`); return e ? (e.type === 'checkbox' ? e.checked : e.value.trim()) : ''; };
const row = (k, label, v, unit) => `<div class="rw"><label>${label}</label><input type="text" data-k="${k}" value="${esc(v == null ? '' : v)}"><span class="u">${unit || ''}</span></div>`;

/* 설정: 단면 종류·치수·수지·격자 */
ACT.flow_setup = () => {
  const dimRows = k => DIMS[k].map(d => row('d_' + d[0], T(d[1], d[2]), MODEL.kind === k && isFinite(MODEL.dims[d[0]]) ? MODEL.dims[d[0]] : d[3], 'mm')).join('');
  const b = dlg(T('설정 (Setup) — ', 'Setup — ') + MODEL.name, `
<fieldset><legend>${T('해석 틀', 'Analysis frame')}</legend>
<div class="rw"><label>${T('틀', 'Frame')}</label><select data-k="frame"><option value="2d">${T('2D 평면 (폭 방향 무한)', '2D planar')}</option></select><span class="u"></span></div>
<div class="rw"><label>${T('단면 종류', 'Section')}</label><select data-k="kind"><option value="slot">${T('슬롯 다이', 'Slot die')}</option><option value="knife">${T('나이프(칼) 코팅', 'Knife coating')}</option></select><span class="u"></span></div>
<div class="note">${T('축대칭·한 층 준2D·회전 영역은 솔버 다음 판에서 열립니다', 'Axisymmetric, one-layer quasi-2D and rotating zones arrive with the next solver version')}</div></fieldset>
<fieldset><legend>${T('단면 치수', 'Section dimensions')}</legend><div data-k="dims"></div></fieldset>
<fieldset><legend>${T('수지·격자', 'Resin and mesh')}</legend>
<div class="rw"><label>${T('수지', 'Resin')}</label><select data-k="resin">${RESINS.map(r => `<option value="${r[0]}">${esc(T(r[1], r[2]))}</option>`).join('')}</select><span class="u"></span></div>
${row('T', T('수지 온도', 'Resin temperature'), MODEL.T, '℃')}
<div class="rw"><label>${T('격자', 'Mesh')}</label><select data-k="mesh"><option value="0.7">${T('거침 L0', 'Coarse L0')}</option><option value="1">${T('보통 L1', 'Normal L1')}</option><option value="1.5">${T('촘촘 L2', 'Fine L2')}</option></select><span class="u"></span></div></fieldset>`, async bx => {
    const k = val(bx, 'kind'), ch = k !== MODEL.kind; MODEL.kind = k; MODEL.dims = {}; DIMS[k].forEach(d => { const v = num(val(bx, 'd_' + d[0]), d[3]); if (!(v > 0)) throw new Error(T(d[1], d[2]) + T(': 0보다 커야 합니다', ': must be > 0')); MODEL.dims[d[0]] = v; });
    MODEL.resin = val(bx, 'resin'); MODEL.T = num(val(bx, 'T'), 25); MODEL.mesh = num(val(bx, 'mesh'), 1); if (ch) { MODEL.bcs = []; MODEL.mons = []; RES = null; timeBar(false); }
    await rebuild(); if (ch) fit(); tell(DOM.stats + (DOM.note ? ' — ' + DOM.note.split('\n').pop() : '')); });
  if (!b) return; b.querySelector('[data-k=kind]').value = MODEL.kind; b.querySelector('[data-k=resin]').value = MODEL.resin; b.querySelector('[data-k=mesh]').value = String(MODEL.mesh);
  const dd = b.querySelector('[data-k=dims]'), fill = () => { dd.innerHTML = dimRows(b.querySelector('[data-k=kind]').value); }; fill(); b.querySelector('[data-k=kind]').onchange = fill;
};
/* 경계: 종류 6개(색·기호) + 값 한두 칸 */
const glyphSvg = t => { const c = KIND[t].c, a = (x, y, dx, dy, l) => { const x2 = x + dx * l, y2 = y + dy * l; return `<path d="M${x} ${y}L${x2} ${y2}M${x2 - dx * 5 - dy * 3.5} ${y2 - dy * 5 + dx * 3.5}L${x2} ${y2}L${x2 - dx * 5 + dy * 3.5} ${y2 - dy * 5 - dx * 3.5}" stroke="${c}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`; };
  const g = { inlet: `<path d="M8 4V28" stroke="${c}" stroke-width="5"/>` + a(12, 10, 1, 0, 16) + a(12, 22, 1, 0, 16), outlet: `<path d="M8 4V28" stroke="${c}" stroke-width="5"/>` + a(12, 10, 1, 0, 16) + a(12, 22, 1, 0, 16),
    open: `<path d="M8 4V28" stroke="${c}" stroke-width="4" stroke-dasharray="7 3"/>` + a(12, 10, 1, 0, 16) + a(30, 22, -1, 0, 16), wall: `<path d="M8 4V28" stroke="${c}" stroke-width="4"/><path d="M8 8l-6 5M8 15l-6 5M8 22l-6 5" stroke="${c}" stroke-width="1.3"/>`,
    moving: `<path d="M8 4V28" stroke="${c}" stroke-width="5"/>` + a(18, 28, 0, -1, 22) + `<path d="M26 22A8 8 0 1 1 34 14" fill="none" stroke="${c}" stroke-width="2"/><path d="M31 10l3 4 4-3" fill="none" stroke="${c}" stroke-width="2"/>`,
    sym: `<path d="M10 2V30" stroke="${c}" stroke-width="2.6" stroke-dasharray="9 3 2 3"/><path d="M5 6H15M5 9H15M5 23H15M5 26H15" stroke="${c}" stroke-width="1.5"/>` }[t];
  return `<svg width="34" height="25" viewBox="0 0 42 32">${g}</svg>`; };
function bcDlg(b0) {
  let b = b0 || MODEL.bcs.find(x => 'bc' + x.id === SEL) || MODEL.bcs[0]; if (!b) return tell(T('먼저 [설정]으로 단면을 만드십시오', 'Use Setup first'));
  SEL = 'bc' + b.id; TOOL = 'bc'; markBars(); redrawTree(); draw();
  const sub = { inlet: T('유량 · 압력', 'flow rate · pressure'), outlet: T('압력', 'pressure'), open: T('대기압 (드나듦)', 'atmosphere'), wall: T('미끄럼 없음 · 접촉각', 'no slip · contact angle'), moving: T('직선 · 회전(지름·rpm)', 'linear · rotating (Ø·rpm)'), sym: T('잘린 면 전체', 'cut plane') };
  const ty = bcType(b), kinds = Object.keys(KIND).map(t => `<div class="kd ${t === ty ? 'on' : 'off'}">${glyphSvg(t)}<span>${T(KIND[t].ko, KIND[t].en)}${ko() ? ' ' + KIND[t].en : ''}</span><small>${sub[t]}</small></div>`).join('');
  let vals = '';
  if (b.key === 'I') vals = row('q', T('유량 (단위 폭)', 'Flow rate (per width)'), b.q, 'mm²/s') + `<div class="note">${T('유량 ÷ 기재 속도 = 젖은 막 두께', 'flow rate ÷ web speed = wet thickness')} ≈ ${sig(b.q / (wallU(bc('M')) * 1000 / 60) * 1000)} μm</div>`;
  if (b.key === 'R') vals = row('H', T('수지 고임 높이', 'Pool head'), b.H, 'mm') + `<div class="note">${T('압력 = ρ·g·H', 'pressure = ρ·g·H')} ≈ ${sig(BASEV.rho * 9.81 * b.H / 1000)} Pa</div>`;
  if (b.key === 'O' || b.key === 'A') vals = `<div class="note">${T('압력 0 Pa (대기) — 바꿀 값 없음', 'p = 0 Pa (atmosphere) — nothing to set')}</div>`;
  if (b.key === '#') vals = row('theta', T('접촉각', 'Contact angle'), b.theta, '°');
  if (b.key === 'M') vals = `<div class="rw"><label>${T('움직임', 'Motion')}</label><span><label><input type="radio" name="flwmode" value="lin" ${b.mode !== 'rot' ? 'checked' : ''}> ${T('직선', 'Linear')}</label> &nbsp; <label><input type="radio" name="flwmode" value="rot" ${b.mode === 'rot' ? 'checked' : ''}> ${T('회전 (롤)', 'Rotating (roll)')}</label></span></div>
<div data-m="lin">${row('U', T('속도', 'Speed'), b.U, 'm/min')}</div><div data-m="rot">${row('D', T('롤 지름', 'Roll diameter'), b.D, 'mm')}${row('rpm', T('회전수', 'Rotation'), b.rpm, 'rpm')}<div class="note" data-k="rotu"></div></div>${row('slip', T('접촉선 미끄럼 길이', 'Slip length'), b.slip || 0, 'μm')}`;
  if (b.key === 'S') vals = `<div class="note">${T('법선 속도 0, 전단 0', 'zero normal velocity, zero shear')}</div>`;
  const bx = dlg(T('경계 (Boundary) — ', 'Boundary — ') + b.name, `
<div class="rw"><label>${T('경계', 'Boundary')}</label><select data-k="which">${MODEL.bcs.map(x => `<option value="${x.id}" ${x === b ? 'selected' : ''}>${esc(x.name)} · ${T(KIND[bcType(x)].ko, KIND[bcType(x)].en)}</option>`).join('')}</select></div>
<fieldset><legend>${T('종류 — 색과 기호가 3D 에 그대로 보입니다', 'Type — the same colour and symbol appear in 3D')}</legend>${kinds}
<div class="note">${T('이 단면은 자리마다 종류가 정해져 있습니다(단면 종류가 정함). 3D 에서 경계를 누르면 그 경계로 바뀝니다', 'In this section each boundary has a fixed type. Click a boundary in 3D to switch')}</div></fieldset>
<fieldset><legend>${T('값', 'Value')}</legend>${row('name', T('이름', 'Name'), b.name, '')}${vals}</fieldset>`, async x => {
    b.name = val(x, 'name') || b.name;
    if (b.key === 'I') { b.q = num(val(x, 'q'), b.q); if (!(b.q > 0)) throw new Error(T('유량은 0보다 커야 합니다', 'Flow rate must be > 0')); }
    if (b.key === 'R') b.H = num(val(x, 'H'), b.H); if (b.key === '#') b.theta = num(val(x, 'theta'), b.theta);
    if (b.key === 'M') { b.mode = (x.querySelector('[name=flwmode]:checked') || {}).value || 'lin'; b.U = num(val(x, 'U'), b.U); b.D = num(val(x, 'D'), b.D); b.rpm = num(val(x, 'rpm'), b.rpm); b.slip = num(val(x, 'slip'), 0); if (!(wallU(b) > 0)) throw new Error(T('속도는 0보다 커야 합니다 (회전이면 지름과 rpm)', 'Speed must be > 0')); }
    await rebuild(); });
  if (!bx) return; bx.querySelector('[data-k=which]').onchange = e => { const n = MODEL.bcs.find(x => String(x.id) === e.target.value); document.querySelector('.dlg')?.remove(); bcDlg(n); };
  const md = () => { const m = (bx.querySelector('[name=flwmode]:checked') || {}).value; bx.querySelectorAll('[data-m]').forEach(e => { e.hidden = e.dataset.m !== m; }); const r = bx.querySelector('[data-k=rotu]'); if (r) r.textContent = T('표면 속도 = π × 지름 × 회전수 = ', 'surface speed = π × Ø × rpm = ') + sig(Math.PI * num(val(bx, 'D'), 0) / 1000 * num(val(bx, 'rpm'), 0)) + ' m/min'; };
  bx.querySelectorAll('[name=flwmode],[data-k=D],[data-k=rpm]').forEach(e => { e.oninput = md; e.onchange = md; }); md();
}
ACT.flow_bc = () => bcDlg();
/* 단계: 표 한 장 (줄 = 값, 칸 = 단계) */
ACT.flow_step = () => {
  let S = MODEL.steps.map(s => Object.assign({}, s));
  const I = bc('I'), R = bc('R'), rowsDef = [['tend', T('끝 시각', 'End time'), 's'], ['U', T('기재 속도', 'Web speed'), 'm/min']].concat(I ? [['q', T('입구 유량', 'Inlet flow'), 'mm²/s']] : []).concat(R ? [['H', T('고임 높이', 'Pool head'), 'mm']] : []).concat([['T', T('수지 온도', 'Resin temp.'), '℃']]);
  const bx = dlg(T('단계 (Steps) — ', 'Steps — ') + MODEL.name, '<div data-k="body"></div>', () => {
    read(); let t = 0; S.forEach((s, i) => { if (!(+s.tend > t)) throw new Error(T(`Step.${i + 1}: 끝 시각이 앞 단계보다 커야 합니다`, `Step.${i + 1}: end time must increase`)); t = +s.tend; });
    MODEL.steps = S.map(s => { const o = { id: s.id, name: s.name, tend: +s.tend, ramp: !!s.ramp }; ['U', 'q', 'H', 'T'].forEach(k => { if (s[k] != null && s[k] !== '' && isFinite(+s[k])) o[k] = +s[k]; }); return o; }); saveLS(); redrawTree(); draw(); }, true);
  if (!bx) return; const body = bx.querySelector('[data-k=body]');
  const read = () => { body.querySelectorAll('input[data-i]').forEach(e => { const s = S[+e.dataset.i]; if (!s) return; if (e.type === 'checkbox') s.ramp = e.checked; else s[e.dataset.f] = e.value.trim(); }); };
  const paint = () => { const keep = MODEL.steps; MODEL.steps = S.map(s => Object.assign({}, s, { tend: num(s.tend, 0) })); const RS = stepsResolved(); MODEL.steps = keep;
    const cell = (s, i, f) => { const set = f === 'tend' || f === 'name' || (s[f] != null && s[f] !== ''), inh = RS[i] ? RS[i][f] : ''; return `<td class="${set && f !== 'name' ? 'm' : ''}"><input type="text" data-i="${i}" data-f="${f}" value="${esc(set ? s[f] : '')}" placeholder="${f === 'name' ? '' : esc(sig(inh))}"></td>`; };
    const tl = (() => { const W = 560, tE = Math.max(...RS.map(r => r.tend), 1e-9), xs = t => 4 + t / tE * (W - 8); let o = '', t0 = 0, pu = '', pq = '', uM = Math.max(...RS.map(r => Math.max(r.U, r.from.U)), 1e-9), qk = I ? 'q' : R ? 'H' : null, qM = qk ? Math.max(...RS.map(r => Math.max(r[qk], r.from[qk])), 1e-9) : 1;
      RS.forEach((r, i) => { o += `<rect x="${xs(t0)}" y="4" width="${Math.max(1, xs(r.tend) - xs(t0))}" height="16" fill="#DBEAFE" stroke="#2563EB"/><text x="${(xs(t0) + xs(r.tend)) / 2}" y="16" font-size="10.5" text-anchor="middle">${i + 1} ${esc(r.name)}</text>`;
        const yu = v => 62 - v / uM * 30, yq = v => 64 - v / qM * 26; pu += `${i ? 'L' : 'M'}${xs(t0)} ${yu(r.ramp ? r.from.U : r.U)}L${xs(r.tend)} ${yu(r.U)}`; if (qk) pq += `${i ? 'L' : 'M'}${xs(t0)} ${yq(r.ramp ? r.from[qk] : r[qk])}L${xs(r.tend)} ${yq(r[qk])}`; t0 = r.tend; });
      return `<svg width="100%" viewBox="0 0 ${W} 68" style="display:block">${o}<path d="${pu}" fill="none" stroke="#7C3AED" stroke-width="2"/>${qk ? `<path d="${pq}" fill="none" stroke="#16A34A" stroke-width="2" stroke-dasharray="5 3"/>` : ''}<text x="6" y="32" font-size="10" fill="#7C3AED">— ${T('기재 속도', 'web speed')}</text>${qk ? `<text x="90" y="32" font-size="10" fill="#16A34A">- - ${qk === 'q' ? T('입구 유량', 'inlet flow') : T('고임 높이', 'pool head')}</text>` : ''}</svg>`; })();
    body.innerHTML = `<fieldset><legend>${T('줄 = 값, 칸 = 단계 — 빈 칸(회색 글) = 앞 단계 그대로, 주황 = 이 단계에서 바꾼 값', 'Rows = values, columns = steps — empty (grey) = inherited, orange = changed in this step')}</legend>
<div style="overflow-x:auto"><table><tr><th style="width:150px">${T('항목', 'Item')}</th>${S.map((s, i) => `<th>Step.${i + 1}</th>`).join('')}</tr>
<tr><td class="l">${T('이름', 'Name')}</td>${S.map((s, i) => cell(s, i, 'name')).join('')}</tr>
${rowsDef.map(r => `<tr><td class="l">${r[1]} <small style="color:#475569">${r[2]}</small></td>${S.map((s, i) => cell(s, i, r[0])).join('')}</tr>`).join('')}
<tr><td class="l">${T('서서히 바꾸기 ↗', 'Ramp ↗')}</td>${S.map((s, i) => `<td><input type="checkbox" data-i="${i}" data-f="ramp" ${s.ramp ? 'checked' : ''}></td>`).join('')}</tr></table></div></fieldset>
<fieldset><legend>${T('시간 줄', 'Timeline')} (0 → ${sig(Math.max(...S.map(s => num(s.tend, 0))))} s)</legend>${tl}</fieldset>
<div class="rw"><button data-a="add">${T('단계 추가', 'Add Step')}</button><button data-a="del">${T('마지막 단계 지우기', 'Delete Last')}</button><span class="note" style="margin-left:8px">${T('결과 저장 간격은 자동(전체 시간 ÷ 40)', 'output interval: automatic (total ÷ 40)')}</span></div>`;
    body.querySelectorAll('input').forEach(e => { e.onchange = () => { read(); paint(); }; });
    body.querySelector('[data-a=add]').onclick = () => { read(); const l = S[S.length - 1], t = num(l.tend, 0.05); S.push({ id: nid(), name: 'Step' + (S.length + 1), tend: +(t + (t - (S.length > 1 ? num(S[S.length - 2].tend, 0) : 0))).toPrecision(6) }); paint(); };
    body.querySelector('[data-a=del]').onclick = () => { read(); if (S.length > 1) S.pop(); paint(); }; };
  paint();
};
/* 풀기: 지금은 입력 파일(.flw)을 만들어 내려받음. 계산은 PC 의 swx_flow2d */
/* ───── 풀기: 크롬 안 솔버(flowsolve.wasm, Worker) — 중간 결과를 장면마다 받아 바로 보임 ───── */
let RUN = null;   // { w, t0, tend, time, step, hist, n, flw }
function liveFrame(name, text) {
  if (!RES || !RES.live) { const keep = MODEL.mons.slice(); loadFiles([{ name, text }], T('풀이 ', 'run ') + (RUN ? RUN.flw.name.replace(/\.flw$/, '') : '')); RES.live = true; if (keep.length) MODEL.mons = keep; return; }
  const fr = parseVtk(text), R = RES; if (fr.nx !== R.nx || fr.ny !== R.ny) return; const follow = R.at >= R.frames.length - 1; R.frames.push(fr);
  for (let k = 0; k < fr.u.length; k++) { if (fr.ct && fr.ct[k] !== 0) continue; const s = Math.hypot(fr.u[k], fr.v[k]); if (s > R.rng.u[1]) R.rng.u[1] = s; if (fr.p) { if (fr.p[k] > R.rng.p[1]) R.rng.p[1] = fr.p[k]; if (fr.p[k] < R.rng.p[0]) R.rng.p[0] = fr.p[k]; } if (fr.mu && fr.alpha && fr.alpha[k] > 0.5) { if (fr.mu[k] > R.rng.mu[1]) R.rng.mu[1] = fr.mu[k]; if (!(R.rng.mu[0] > 0) || fr.mu[k] < R.rng.mu[0]) R.rng.mu[0] = fr.mu[k]; } }
  if (follow && !PLAY) { R.at = R.frames.length - 1; STREAM = null; } timeBar(true); draw(); if (R.frames.length % 5 === 0) redrawTree(); if (SHOW.chart && R.frames.length % 3 === 0) chart();
}
function solveBox() {
  if (!RUN) { const w = $id('flowwin-solve'); if (w) w.remove(); return; }
  const el = (performance.now() - RUN.t0) / 1000, fr = RUN.tend > 0 ? Math.min(1, RUN.time / RUN.tend) : 0, left = fr > 0.02 ? el * (1 - fr) / fr : NaN, st = RUN.status || {};
  const hq = isFinite(+st.h_q_um) ? ' · ' + T('막 두께(유량 환산) ', 'film (from flow) ') + sig(+st.h_q_um) + ' μm' : '';
  const html = `<div style="width:min(360px,86vw)"><div style="height:14px;background:#fff;border:1px solid #475569"><div style="height:100%;width:${(fr * 100).toFixed(1)}%;background:#1E3A8A"></div></div>
<div style="margin:6px 0 2px"><b>${(fr * 100).toFixed(0)} %</b> &nbsp; t = ${sig(RUN.time)} / ${sig(RUN.tend)} s &nbsp; ${esc(st.stage_name ? 'Step ' + st.stage_name : '')}</div>
<div class="note">${T('걸린 시간', 'elapsed')} ${el.toFixed(0)} s${isFinite(left) ? ' · ' + T('남은 시간 약 ', 'about ') + left.toFixed(0) + ' s' : ''} · ${T('장면', 'frames')} ${RUN.n}${hq}</div>
<div class="note">${T('이 크롬 안에서 풀고 있습니다. 푸는 동안에도 화면을 돌리고 확대하고 앞 장면을 볼 수 있습니다.', 'Solving inside this browser. You can turn, zoom and scrub while it runs.')}</div>
<div style="display:flex;gap:6px;margin-top:8px"><button data-a="stop" style="min-height:30px;flex:1">${T('멈춤', 'Stop')}</button><button data-a="flw" style="min-height:30px;flex:1">${T('입력 파일 받기 (.flw)', 'Download input (.flw)')}</button></div></div>`;
  const b = fwin('solve', T('풀기 — 크롬 안 솔버', 'Solve — in-browser solver'), html, -400, 300);
  b.querySelector('[data-a=stop]').onclick = () => solveStop(); b.querySelector('[data-a=flw]').onclick = () => dl(RUN.flw.name, RUN.flw.text);
  $id('flowwin-solve').querySelector('.dt button').onclick = () => { $id('flowwin-solve').remove(); };
}
function solveStop() { if (RUN && RUN.w) { try { RUN.w.postMessage({ op: 'stop' }); } catch (e) { } tell(T('멈추는 중…', 'Stopping…')); } }
function solveRun() {   // 크롬 안에서 풀기. 끝나면 요약을 돌려줌
  return new Promise(async (ok, no) => {
    if (RUN) return no(new Error(T('이미 풀고 있습니다 — flow solve stop 으로 멈춥니다', 'already solving — flow solve stop')));
    let f; try { if (!ON) await enter(); f = await buildFlw(); } catch (e) { return no(e); }
    let w; try { w = new Worker(BASE + 'flowsolve_worker.js'); } catch (e) { return no(new Error(T('크롬 안 솔버를 켜지 못했습니다: ', 'Cannot start the in-browser solver: ') + e.message)); }
    playStop(); RES = null; timeBar(false); STREAM = null; const tend = MODEL.steps.length ? +MODEL.steps[MODEL.steps.length - 1].tend : 0;
    RUN = { w, t0: performance.now(), tend, time: 0, n: 0, hist: '', flw: f, status: null }; let lastBox = 0; solveBox(); markBars(); draw(); tell(T('크롬 안에서 푸는 중…', 'Solving in the browser…'));
    const end = (err, d) => { const r = RUN; RUN = null; try { w.terminate(); } catch (e) { } solveBox(); markBars(); if (RES) { RES.live = false; redrawTree(); timeBar(true); if (SHOW.chart) chart(); draw(); }
      if (err) { tell(err.message); return no(err); }
      const el = ((performance.now() - r.t0) / 1000).toFixed(0);
      const msg = d.diverged ? T(`풀이가 발산해 멈췄습니다 (t = ${sig(r.time)} s, 장면 ${r.n}). 격자를 거칠게 하거나 속도·단계 시간을 줄여 보십시오`, `The solution diverged at t = ${sig(r.time)} s`)
        : d.stopped ? T(`멈췄습니다 — t = ${sig(r.time)} s 까지 장면 ${r.n} (${el} 초)`, `Stopped at t = ${sig(r.time)} s, ${r.n} frames`)
        : T(`풀었습니다 — 장면 ${r.n}, ${el} 초. 아래 막대로 재생하십시오`, `Solved — ${r.n} frames in ${el} s`);
      if (RES) RES.summary = d.summary || ''; tell(msg); ok({ text: msg, frames: r.n, seconds: +el, summary: d.summary || '', diverged: !!d.diverged, stopped: !!d.stopped }); };
    w.onerror = e => end(new Error(T('솔버 오류: ', 'Solver error: ') + (e.message || '')));
    w.onmessage = e => { const m = e.data || {}; if (!RUN) return;
      if (m.t === 'frame') { RUN.n++; try { liveFrame(m.name, m.text); } catch (x) { console.error(x); } }
      else if (m.t === 'hist') { RUN.hist += m.text; if (RES) { try { RES.hist = parseHist(RUN.hist); } catch (x) { } } }
      else if (m.t === 'prog') { RUN.time = +m.time || 0; if (+m.tend > 0) RUN.tend = +m.tend; RUN.step = m.step; RUN.status = m.status; const n = performance.now(); if (n - lastBox > 400 && $id('flowwin-solve')) { lastBox = n; solveBox(); } }
      else if (m.t === 'done') { if (m.history && RES) { try { RES.hist = parseHist(m.history); } catch (x) { } } end(null, m); }
      else if (m.t === 'err') end(new Error(T('솔버: ', 'solver: ') + m.msg)); };
    w.postMessage({ op: 'run', flw: f.text });
  });
}
ACT.flow_solve = async () => {
  if (RUN) { solveBox(); return; }
  if (RES && !(await new Promise(ok => { const b = fwin('re', T('풀기', 'Solve'), `<div style="width:min(320px,84vw)"><div class="note" style="margin-bottom:8px">${T('지금 보이는 결과를 지우고 다시 풉니다.', 'This replaces the current result.')}</div><div style="display:flex;gap:6px"><button data-a="y" style="flex:1;min-height:30px">${T('다시 풀기', 'Solve again')}</button><button data-a="n" style="flex:1;min-height:30px">${T('취소', 'Cancel')}</button></div></div>`, 60, 60), w = $id('flowwin-re'); b.querySelector('[data-a=y]').onclick = () => { w.remove(); ok(true); }; b.querySelector('[data-a=n]').onclick = () => { w.remove(); ok(false); }; w.querySelector('.dt button').onclick = () => { w.remove(); ok(false); }; }))) return;
  try { return await solveRun(); } catch (e) { tell(e.message); }
};
async function dl(name, text) { const u8 = typeof text === 'string' ? new TextEncoder().encode(text) : text; if (window.SW && SW.download) return SW.download(name, u8, 'text/plain'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8])); a.download = name; a.click(); }
function pickFiles(folder) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (folder) i.webkitdirectory = true; else i.accept = '.vtk,.csv,.txt,.Flow_SW,.json'; i.onchange = async () => { const o = []; for (const f of i.files) if (/\.(vtk|csv|txt|flow_sw|json)$/i.test(f.name)) o.push({ name: f.name, text: await f.text() }); res(o); }; i.oncancel = () => res([]); i.click(); }); }
const saveDef = () => dl((PROD || 'Product1').replace(/\.[^.]*$/, '') + '.Flow_SW', JSON.stringify(MODEL, null, 1));
async function openDef() { const fs = await pickFiles(false), f = fs.find(x => /\.(flow_sw|json)$/i.test(x.name)); if (!f) return; try { const o = JSON.parse(f.text); if (!o || !o.kind) throw new Error('형식'); MODEL = Object.assign(blank(), o); await rebuild(); fit(); } catch (e) { tell(T('Flow 정의를 읽지 못했습니다: ', 'Cannot read: ') + e.message); } }

/* ───── 결과: vtk(직교 격자) + history.csv ───── */
function parseVtk(text) {
  const tm = /t=\s*([-+0-9.eE]+)/.exec(text.slice(0, 300)), dm = /DIMENSIONS\s+(\d+)\s+(\d+)/.exec(text); if (!dm) throw new Error('vtk DIMENSIONS');
  const nxp = +dm[1], nyp = +dm[2], nx = nxp - 1, ny = nyp - 1, n = nx * ny;
  const sec = (kw, cnt, Ty) => { const i = text.indexOf(kw); if (i < 0) return null; let p = text.indexOf('\n', i) + 1; if (/^LOOKUP_TABLE/.test(text.slice(p, p + 12))) p = text.indexOf('\n', p) + 1; const a = new Ty(cnt); let k = 0; const re = /[-+0-9.eE]+/g; re.lastIndex = p; let m; while (k < cnt && (m = re.exec(text))) { let x = +m[0]; if (x !== x) { x = +m[0].replace(/(\d)([-+]\d{2,3})$/, '$1e$2'); if (x !== x) x = 0; } a[k++] = x; } return a; };
  const xf = sec('X_COORDINATES', nxp, Float64Array), yf = sec('Y_COORDINATES', nyp, Float64Array), U = sec('VECTORS U_m_s', n * 3, Float32Array), u = new Float32Array(n), v = new Float32Array(n);
  if (U) for (let i = 0; i < n; i++) { u[i] = U[i * 3] * 1000; v[i] = U[i * 3 + 1] * 1000; }   // mm/s
  return { t: tm ? +tm[1] : 0, nx, ny, xf, yf, alpha: sec('SCALARS alpha', n, Float32Array), p: sec('SCALARS p_Pa', n, Float32Array), mu: sec('SCALARS mu_Pas', n, Float32Array), ct: sec('SCALARS celltype', n, Int8Array), u, v };
}
function parseHist(text) { const L = text.split(/\r?\n/).filter(l => l.trim()), cols = L[0].split(',').map(s => s.trim()), rows = []; const stp = Math.max(1, Math.floor((L.length - 1) / 800)); for (let i = 1; i < L.length; i += stp) rows.push(L[i].split(',').map(Number)); if ((L.length - 2) % stp) rows.push(L[L.length - 1].split(',').map(Number)); return { cols, rows }; }
function loadFiles(files, name) {
  const vs = files.filter(f => /\.vtk$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })); if (!vs.length) throw new Error(T('flow_NNNN.vtk 파일이 없습니다', 'no flow_NNNN.vtk files'));
  const fr = vs.map(f => parseVtk(f.text)), h = files.find(f => /history\.csv$/i.test(f.name)); const f0 = fr[0];
  RES = { name: name || '', frames: fr, nx: f0.nx, ny: f0.ny, xf: f0.xf, yf: f0.yf, hist: h ? parseHist(h.text) : null, at: fr.length - 1 };
  RES.xc = Float64Array.from({ length: f0.nx }, (_, i) => (f0.xf[i] + f0.xf[i + 1]) / 2); RES.yc = Float64Array.from({ length: f0.ny }, (_, j) => (f0.yf[j] + f0.yf[j + 1]) / 2);
  let um = 0, pm = 1e-9, pn = 0, m0 = 1e300, m1 = 0; fr.forEach(f => { for (let i = 0; i < f.u.length; i++) { if (f.ct && f.ct[i] !== 0) continue; const s = Math.hypot(f.u[i], f.v[i]); if (s > um) um = s; if (f.p) { if (f.p[i] > pm) pm = f.p[i]; if (f.p[i] < pn) pn = f.p[i]; } if (f.mu && f.alpha && f.alpha[i] > 0.5) { if (f.mu[i] < m0) m0 = f.mu[i]; if (f.mu[i] > m1) m1 = f.mu[i]; } } });
  RES.rng = { u: [0, um || 1], alpha: [0, 1], p: [pn, pm], mu: [m0 < m1 ? m0 : 0, m1 || 1] };
  if (!MODEL.mons.length) { const xm = RES.xf[0] + (RES.xf[RES.nx] - RES.xf[0]) * 0.75; MODEL.mons.push({ id: nid(), name: 'Line.1', a: [xm, RES.yf[0]], b: [xm, RES.yf[RES.ny] * 0.6] }); }
  STREAM = null; redrawTree(); markBars(); timeBar(true); resPanel(); try { SW.send({ t: 'robot', op: 'camfit', lo: [RES.xf[0], RES.yf[0], 0], hi: [RES.xf[RES.nx], RES.yf[RES.ny], 0], top: true }); SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } draw(); return RES;
}
ACT.flow_result = async () => { if (RES) { resPanel(); timeBar(true); return; }
  const pick = await new Promise(ok => { const d = fwin('open', T('결과 (Results)', 'Results'), `<div style="width:min(330px,84vw)"><div class="note" style="margin-bottom:8px">${T('아직 결과가 없습니다. 무엇을 여시겠습니까?', 'No result yet. What would you like to open?')}</div><div style="display:flex;flex-direction:column;gap:6px"><button data-a="ex" style="min-height:34px">${T('나이프 코팅 예제 결과 보기 (미리 풀어 둔 것)', 'Knife-coating example (pre-solved)')}</button><button data-a="dir" style="min-height:34px">${T('내 결과 폴더 열기 (flow_NNNN.vtk)', 'Open my result folder (flow_NNNN.vtk)')}</button></div></div>`, 60, 60); const w = $id('flowwin-open'); w.querySelector('[data-a=ex]').onclick = () => { w.remove(); ok('ex'); }; w.querySelector('[data-a=dir]').onclick = () => { w.remove(); ok('dir'); }; w.querySelector('.dt button').onclick = () => { w.remove(); ok(''); }; void d; });
  if (!pick) return; if (pick === 'ex') { try { await example('knife'); } catch (e) { tell(e.message); } return; }
  const fs = await pickFiles(true); if (!fs.length) return; try { loadFiles(fs); tell(T(`결과 ${RES.frames.length} 장면 (${sig(RES.frames[0].t)} → ${sig(RES.frames[RES.frames.length - 1].t)} s) — 아래 막대로 재생, 재생 중에도 돌리기·확대 됩니다`, `${RES.frames.length} frames loaded — play with the bar below`)); } catch (e) { tell(T('결과를 읽지 못했습니다: ', 'Cannot read results: ') + e.message); } };
const COLS = { u: ['속도', 'Speed', 'mm/s'], alpha: ['수지/공기', 'Resin/Air', ''], p: ['압력', 'Pressure', 'Pa'], mu: ['점도', 'Viscosity', 'Pa·s'] };
const cellAt = (R, x, y) => { if (!(x >= R.xf[0] && x <= R.xf[R.nx] && y >= R.yf[0] && y <= R.yf[R.ny])) return -1; const bs = (a, n, v) => { let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; } return lo; }; return bs(R.yf, R.ny, y) * R.nx + bs(R.xf, R.nx, x); };
function velAt(R, F, x, y) {   // 칸 중심 값 겹선형 보간
  const bs = (a, n, v) => { let lo = 0, hi = n - 1; if (v <= a[0]) return 0; if (v >= a[n - 1]) return n - 2; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; } return lo; };
  const i = bs(R.xc, R.nx, x), j = bs(R.yc, R.ny, y), tx = Math.max(0, Math.min(1, (x - R.xc[i]) / (R.xc[i + 1] - R.xc[i]))), ty = Math.max(0, Math.min(1, (y - R.yc[j]) / (R.yc[j + 1] - R.yc[j])));
  const k = j * R.nx + i, w = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty], ks = [k, k + 1, k + R.nx, k + R.nx + 1]; let u = 0, v = 0, a = 0; for (let q = 0; q < 4; q++) { u += w[q] * F.u[ks[q]]; v += w[q] * F.v[ks[q]]; a += w[q] * (F.alpha ? F.alpha[ks[q]] : 1); } return [u, v, a];
}
let STREAM = null;
function streams() {
  if (!RES) return []; const F = RES.frames[RES.at], key = RES.at + ':' + SHOW.nstream; if (STREAM && STREAM.key === key) return STREAM.L;
  const R = RES, seeds = [], inl = BND.filter(b => b.type === 'inlet'), n = Math.max(1, SHOW.nstream | 0);
  if (inl.length && DOM && DOM.nx === R.nx) { const segs = inl.flatMap(b => b.segs), tot = segs.reduce((s, g) => s + Math.hypot(g[2] - g[0], g[3] - g[1]), 0); for (let k = 0; k < n; k++) { let d = (k + 0.5) / n * tot; for (const g of segs) { const l = Math.hypot(g[2] - g[0], g[3] - g[1]); if (d <= l) { const t = d / l, c = cellAt(R, g[0] + (g[2] - g[0]) * t - g[4] * 1e-6, g[1] + (g[3] - g[1]) * t - g[5] * 1e-6), i = c % R.nx, j = (c - i) / R.nx, h = 0.6 * (g[5] ? R.yf[j + 1] - R.yf[j] : R.xf[i + 1] - R.xf[i]); seeds.push([g[0] + (g[2] - g[0]) * t - g[4] * h, g[1] + (g[3] - g[1]) * t - g[5] * h]); break; } d -= l; } } }
  else for (let k = 0; k < n; k++) seeds.push([R.xc[1], R.yf[0] + (k + 0.5) / n * (R.yf[R.ny] - R.yf[0])]);
  const L = seeds.map(s => { const P = [s[0], s[1]]; let x = s[0], y = s[1]; for (let it = 0; it < 6000; it++) { const c = cellAt(R, x, y); if (c < 0 || (F.ct && F.ct[c] !== 0 && it > 2)) break; const i = c % R.nx, j = (c - i) / R.nx, h = 0.45 * Math.min(R.xf[i + 1] - R.xf[i], R.yf[j + 1] - R.yf[j]);
      const a = velAt(R, F, x, y), sa = Math.hypot(a[0], a[1]); if (sa < 1e-7) break; const mx = x + a[0] / sa * h * 0.5, my = y + a[1] / sa * h * 0.5, b = velAt(R, F, mx, my), sb = Math.hypot(b[0], b[1]); if (sb < 1e-7) break; x += b[0] / sb * h; y += b[1] / sb * h; P.push(x, y); } return P; }).filter(P => P.length > 6);
  STREAM = { key, L }; return L;
}
function fluxOf(m, Fi) {   // 선 a→b 를 지나는 수지 유량 (mm²/s, 단위 폭) = ∫ α u·n ds
  if (!RES || !m || !m.a) return null; const F = RES.frames[Fi == null ? RES.at : Fi], N = 240, dx = m.b[0] - m.a[0], dy = m.b[1] - m.a[1], L = Math.hypot(dx, dy); if (!(L > 0)) return null;
  let n = [dy / L, -dx / L], q = 0, qa = 0, wet = 0; const prof = [];
  for (let k = 0; k < N; k++) { const t = (k + 0.5) / N, x = m.a[0] + dx * t, y = m.a[1] + dy * t, c = cellAt(RES, x, y); if (c < 0 || (F.ct && F.ct[c] !== 0)) { prof.push(0); continue; } const v = velAt(RES, F, x, y), un = v[0] * n[0] + v[1] * n[1], ds = L / N; q += un * v[2] * ds; qa += un * ds; if (v[2] > 0.5) wet += ds; prof.push(un * (v[2] > 0.5 ? 1 : 0)); }
  if (q < 0) { q = -q; qa = -qa; n = [-n[0], -n[1]]; for (let k = 0; k < N; k++) prof[k] = -prof[k]; }
  return { q, qa, wet, mean: wet > 0 ? q / wet : 0, n, prof, L };
}

/* ───── 3D 겹 화면 (2D 캔버스 + 엔진 카메라) ───── */
let view = null, cv = null, MAT = null;
function ensureView() { if (view) return; css(); const host = $id('view') || document.body; view = document.createElement('div'); view.id = 'flowview'; view.innerHTML = '<canvas id="flowcan"></canvas>'; host.append(view); cv = $id('flowcan'); if (typeof ResizeObserver === 'function') new ResizeObserver(() => draw()).observe(view); }
const m4 = {
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  persp(f, asp, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o; },
  look(e, c, u) { const sb = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nr = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = nr(sb(e, c)), x = nr(cr(u, z)), y = cr(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, e), -dt(y, e), -dt(z, e), 1]); },
};
function matOf(cam, w, h) { if (!cam) return null; const { t, yaw, pitch, dist, fov } = cam, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], up = [-sp * cy, -sp * sy, cp], V = m4.look(eye, t, up), P = m4.persp(fov, w / h, Math.max(dist * 0.002, 1e-4), dist * 8 + 50);
  return { PV: m4.mul(P, V), w, h, eye }; }
const proj = (mt, x, y) => { const M = mt.PV, X = M[0] * x + M[4] * y + M[12], Y = M[1] * x + M[5] * y + M[13], W = M[3] * x + M[7] * y + M[15]; return W <= 0 ? null : [(X / W * 0.5 + 0.5) * mt.w, (1 - (Y / W * 0.5 + 0.5)) * mt.h]; };
function inv4(m) { const a = Array.from(m), n = 4, A = []; for (let i = 0; i < n; i++) { A.push([]); for (let j = 0; j < n; j++) A[i].push(a[j * 4 + i]); for (let j = 0; j < n; j++) A[i].push(i === j ? 1 : 0); }
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-30) return null; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; for (let j = 0; j < 8; j++) A[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 8; j++) A[r][j] -= f * A[c][j]; } }
  return A; }   // 행렬(행 우선) 로 돌려줌
function worldAt(cx, cy) {   // 화면 점 → z=0 평면의 (x, y)
  const mt = MAT; if (!mt || !cv) return null; const r = cv.getBoundingClientRect(), x = (cx - r.left) / r.width * 2 - 1, y = 1 - (cy - r.top) / r.height * 2, I = inv4(mt.PV); if (!I) return null;
  const un = z => { const v = [x, y, z, 1], o = [0, 0, 0, 0]; for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) o[i] += I[i][k] * v[k]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
  const a = un(-1), b = un(1), dz = b[2] - a[2]; if (Math.abs(dz) < 1e-12) return null; const t = -a[2] / dz; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function rainbow(t) { t = Math.max(0, Math.min(1, t)); const h = (1 - t) * 0.6667 * 6, k = n => Math.max(0, Math.min(1, Math.abs(((h + n) % 6) - 3) - 1)); return [k(0), k(4), k(2)]; }
const NB = 40, BINC = Array.from({ length: NB }, (_, i) => { const c = rainbow(i / (NB - 1)); return `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`; });
let HITS = [];   // 화면에서 누를 수 있는 것 [{x,y,w,h | seg, id}]
function render(ctx, W, H, mt, o) {
  o = o || {}; const res = RES && !o.setup, G = res ? RES : DOM; if (!G) return; const nx = G.nx, ny = G.ny, xf = G.xf, yf = G.yf;
  // 격자 점 화면 좌표
  const PX = new Float32Array((nx + 1) * (ny + 1)), PY = new Float32Array((nx + 1) * (ny + 1)); let okp = true;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const s = proj(mt, xf[i], yf[j]); if (!s) { okp = false; PX[j * (nx + 1) + i] = NaN; continue; } PX[j * (nx + 1) + i] = s[0]; PY[j * (nx + 1) + i] = s[1]; }
  const quad = (i, j) => { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, d = a + nx + 1; if (!okp && (PX[a] !== PX[a] || PX[b] !== PX[b] || PX[c] !== PX[c] || PX[d] !== PX[d])) return; ctx.moveTo(PX[a], PY[a]); ctx.lineTo(PX[b], PY[b]); ctx.lineTo(PX[c], PY[c]); ctx.lineTo(PX[d], PY[d]); ctx.closePath(); };
  const fillSet = (test, style, alpha) => { ctx.beginPath(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (test(i, j)) quad(i, j); ctx.globalAlpha = alpha; ctx.fillStyle = style; ctx.fill(); ctx.globalAlpha = 1; };
  if (!res) { const mp = DOM.map; fillSet((i, j) => mp[j][i] === '#', '#8FA3C4', 0.62); fillSet((i, j) => mp[j][i] === '.', '#E0F2FE', 0.16); fillSet((i, j) => mp[j][i] === 'L', '#FCD34D', 0.6); }
  else { const F = RES.frames[RES.at], col = SHOW.col, rg = RES.rng[col], A = col === 'u' ? null : F[col], bins = Array.from({ length: NB }, () => []);
    const wallc = []; for (let k = 0; k < nx * ny; k++) { if (F.ct && F.ct[k] === 1) { wallc.push(k); continue; } if (F.ct && F.ct[k] !== 0) continue; if (col === 'mu' && F.alpha && F.alpha[k] < 0.5) continue; const v = col === 'u' ? Math.hypot(F.u[k], F.v[k]) : A ? A[k] : 0; bins[Math.max(0, Math.min(NB - 1, Math.round((v - rg[0]) / ((rg[1] - rg[0]) || 1) * (NB - 1))))].push(k); }
    ctx.beginPath(); wallc.forEach(k => quad(k % nx, (k / nx) | 0)); ctx.globalAlpha = 0.62; ctx.fillStyle = '#8FA3C4'; ctx.fill(); ctx.globalAlpha = 1;
    ctx.lineWidth = 0.7; bins.forEach((b, bi) => { if (!b.length) return; ctx.beginPath(); b.forEach(k => quad(k % nx, (k / nx) | 0)); ctx.fillStyle = ctx.strokeStyle = BINC[bi]; ctx.fill(); ctx.stroke(); });
    if (F.alpha && col !== 'alpha') { // 수지/공기 경계선
      ctx.beginPath(); const liq = k => F.alpha[k] >= 0.5 && (!F.ct || F.ct[k] === 0), flu = k => !F.ct || F.ct[k] === 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!flu(k)) continue; if (i + 1 < nx && flu(k + 1) && liq(k) !== liq(k + 1)) { const a = j * (nx + 1) + i + 1, b = a + nx + 1; ctx.moveTo(PX[a], PY[a]); ctx.lineTo(PX[b], PY[b]); } if (j + 1 < ny && flu(k + nx) && liq(k) !== liq(k + nx)) { const a = (j + 1) * (nx + 1) + i; ctx.moveTo(PX[a], PY[a]); ctx.lineTo(PX[a + 1], PY[a + 1]); } }
      ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 1.6; ctx.stroke(); } }
  if (SHOW.mesh) { ctx.beginPath(); for (let j = 0; j <= ny; j++) { let pen = false; for (let i = 0; i <= nx; i++) { const a = j * (nx + 1) + i; if (PX[a] !== PX[a]) { pen = false; continue; } if (pen) ctx.lineTo(PX[a], PY[a]); else ctx.moveTo(PX[a], PY[a]); pen = true; } }
    for (let i = 0; i <= nx; i++) { let pen = false; for (let j = 0; j <= ny; j++) { const a = j * (nx + 1) + i; if (PX[a] !== PX[a]) { pen = false; continue; } if (pen) ctx.lineTo(PX[a], PY[a]); else ctx.moveTo(PX[a], PY[a]); pen = true; } } ctx.strokeStyle = 'rgba(15,23,42,.5)'; ctx.lineWidth = 0.6; ctx.stroke(); }
  // 경계: 색·기호
  const arrow = (x, y, dx, dy, len, col, w) => { const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const x2 = x + dx * len, y2 = y + dy * len, h = Math.min(7, len * 0.45); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.moveTo(x2 - dx * h - dy * h * 0.55, y2 - dy * h + dx * h * 0.55); ctx.lineTo(x2, y2); ctx.lineTo(x2 - dx * h + dy * h * 0.55, y2 - dy * h - dx * h * 0.55); ctx.strokeStyle = col; ctx.lineWidth = w || 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineCap = 'butt'; };
  const tags = []; if (!o.noHits) HITS = [];
  const dimB = res ? 0.8 : 1;
  if (DOM && (!res || DOM.nx === nx) && (!res || SHOW.bnd !== false)) BND.forEach(B => { const K = KIND[B.type], b = bc(B.key), sel = b && SEL === 'bc' + b.id, col = K.l; let best = null;
    ctx.globalAlpha = dimB;
    B.segs.forEach(g => { const a = proj(mt, g[0], g[1]), c = proj(mt, g[2], g[3]); if (!a || !c) return; const tx = c[0] - a[0], ty = c[1] - a[1], L = Math.hypot(tx, ty); if (!(L >= 0.5 && L < 2e4)) return; const ux = tx / L, uy = ty / L;
      const pn = proj(mt, (g[0] + g[2]) / 2 + g[4] * 1e-3, (g[1] + g[3]) / 2 + g[5] * 1e-3), pm = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]; let nxs = pn ? pn[0] - pm[0] : -uy, nys = pn ? pn[1] - pm[1] : ux; const nl = Math.hypot(nxs, nys) || 1; nxs /= nl; nys /= nl;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.strokeStyle = sel ? '#FF7A1A' : col; ctx.lineWidth = (B.type === 'wall' ? 2.5 : 4) + (sel ? 2 : 0); ctx.setLineDash(B.type === 'open' ? [9, 5] : B.type === 'sym' ? [12, 4, 3, 4] : []); ctx.stroke(); ctx.setLineDash([]);
      if (!o.noHits && b) HITS.push({ seg: [a[0], a[1], c[0], c[1]], id: 'bc' + b.id });
      const gap = B.type === 'wall' ? 9 : B.type === 'moving' ? 86 : 44, cnt = Math.min(400, L < 16 ? (B.type === 'wall' ? Math.floor(L / gap) : 0) : Math.max(1, Math.floor(L / gap)));
      for (let k = 0; k < cnt; k++) { const t = (k + 0.5) / cnt, x = a[0] + tx * t, y = a[1] + ty * t;
        if (B.type === 'inlet') arrow(x + nxs * 30, y + nys * 30, -nxs, -nys, 26, col, 2.5);
        else if (B.type === 'outlet') arrow(x + nxs * 4, y + nys * 4, nxs, nys, 26, col, 2.5);
        else if (B.type === 'open') { arrow(x - ux * 5 + nxs * 4, y - uy * 5 + nys * 4, nxs, nys, 19, col, 2); arrow(x + ux * 5 + nxs * 23, y + uy * 5 + nys * 23, -nxs, -nys, 19, col, 2); }
        else if (B.type === 'wall') { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (nxs - ux * 0.8) * 7, y + (nys - uy * 0.8) * 7); ctx.strokeStyle = col; ctx.lineWidth = 1.1; ctx.stroke(); }
        else if (B.type === 'moving') { const sx = proj(mt, g[0] + 1e-3, g[1]), dir = sx ? [sx[0] - a[0], sx[1] - a[1]] : [ux, uy]; arrow(x + nxs * 13 - ux * 18, y + nys * 13 - uy * 18, dir[0], dir[1], 36, col, 2.5); }
        else if (B.type === 'sym') { ctx.beginPath(); for (const q of [-3, 3]) { ctx.moveTo(x + ux * q - nxs * 6, y + uy * q - nys * 6); ctx.lineTo(x + ux * q + nxs * 6, y + uy * q + nys * 6); } ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); } }
      if (B.type === 'moving' && b && b.mode === 'rot' && L > 60) { const x = a[0] + tx * 0.08, y = a[1] + ty * 0.08 + nys * 30 + 4; ctx.beginPath(); ctx.arc(x, y, 9, Math.PI * 0.35, Math.PI * 1.95); ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke(); arrow(x + 9 * Math.cos(Math.PI * 1.95) - 3, y + 9 * Math.sin(Math.PI * 1.95) - 3, 0.6, 1, 5, col, 2.2); }
      if (!best || L > best.L) best = { L, x: pm[0], y: pm[1], nx: nxs, ny: nys }; });
    ctx.globalAlpha = 1;
    if (best && b && best.L > 24) tags.push({ x: best.x + best.nx * (B.type === 'wall' ? 26 : B.type === 'moving' ? 34 : 46), y: best.y + best.ny * (B.type === 'wall' ? 26 : B.type === 'moving' ? 34 : 46), ax: best.x, ay: best.y, text: b.name + ' · ' + bcWords(b), col: K.l, id: 'bc' + b.id, sel }); });
  // 결과 덧그림: 유선·화살표·선 통과 유량
  if (res) { const F = RES.frames[RES.at];
    if (SHOW.vector) { const tgt = 26; let last = -1e9; for (let i = 0; i < nx; i++) { const sx = proj(mt, RES.xc[i], RES.yc[0]); if (!sx || Math.abs(sx[0] - last) < tgt) continue; last = sx[0]; let ly = 1e9; for (let j = 0; j < ny; j++) { const k = j * nx + i; if (F.ct && F.ct[k] !== 0) continue; const s = proj(mt, RES.xc[i], RES.yc[j]); if (!s || Math.abs(s[1] - ly) < 9) continue; ly = s[1]; const sp = Math.hypot(F.u[k], F.v[k]); if (sp < RES.rng.u[1] * 0.004) continue; const e = proj(mt, RES.xc[i] + F.u[k] / sp * 1e-3, RES.yc[j] + F.v[k] / sp * 1e-3); if (!e) continue; arrow(s[0], s[1], e[0] - s[0], e[1] - s[1], 5 + 17 * sp / RES.rng.u[1], '#0F172A', 1.2); } } }
    if (SHOW.stream) { const ph = o.phase || 0; streams().forEach((P, si) => { ctx.beginPath(); let n = 0, acc = 0, lx = 0, ly = 0; const marks = []; for (let k = 0; k < P.length; k += 2) { const s = proj(mt, P[k], P[k + 1]); if (!s) continue; if (!n) ctx.moveTo(s[0], s[1]); else { ctx.lineTo(s[0], s[1]); acc += Math.hypot(s[0] - lx, s[1] - ly); if (acc > 90) { acc = 0; marks.push([s[0], s[1], s[0] - lx, s[1] - ly]); } } lx = s[0]; ly = s[1]; n++; }
        ctx.strokeStyle = 'rgba(15,23,42,.55)'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.3; ctx.stroke();
        marks.forEach(m => { const l = Math.hypot(m[2], m[3]) || 1, dx = m[2] / l, dy = m[3] / l; ctx.beginPath(); ctx.moveTo(m[0] - dx * 7 - dy * 4, m[1] - dy * 7 + dx * 4); ctx.lineTo(m[0], m[1]); ctx.lineTo(m[0] - dx * 7 + dy * 4, m[1] - dy * 7 - dx * 4); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke(); });
        if (o.dots) { const np = P.length / 2, k0 = Math.floor(((ph * 0.9 + si * 0.37) % 1) * np) * 2, s = proj(mt, P[k0], P[k0 + 1]); if (s) { ctx.beginPath(); ctx.arc(s[0], s[1], 3.2, 0, 7); ctx.fillStyle = '#FDE047'; ctx.fill(); ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 1; ctx.stroke(); } } }); }
    MODEL.mons.forEach(m => { const q = fluxOf(m), a = proj(mt, m.a[0], m.a[1]), b = proj(mt, m.b[0], m.b[1]); if (!q || !a || !b) return; const pn = proj(mt, m.a[0] + q.n[0] * 1e-3, m.a[1] + q.n[1] * 1e-3); let nxs = pn ? pn[0] - a[0] : 1, nys = pn ? pn[1] - a[1] : 0; const nl = Math.hypot(nxs, nys) || 1; nxs /= nl; nys /= nl;
      const pm = Math.max(...q.prof.map(Math.abs), 1e-12), sc = 52 / pm, N = q.prof.length; ctx.beginPath(); ctx.moveTo(a[0], a[1]); for (let k = 0; k < N; k++) { const t = (k + 0.5) / N; ctx.lineTo(a[0] + (b[0] - a[0]) * t + nxs * q.prof[k] * sc, a[1] + (b[1] - a[1]) * t + nys * q.prof[k] * sc); } ctx.lineTo(b[0], b[1]); ctx.closePath(); ctx.fillStyle = 'rgba(253,224,71,.28)'; ctx.fill(); ctx.strokeStyle = '#FDE047'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#FDE047'; ctx.lineWidth = 2; ctx.setLineDash([6, 3]); ctx.stroke(); ctx.setLineDash([]);
      if (!o.noHits) HITS.push({ seg: [a[0], a[1], b[0], b[1]], id: 'mon' + m.id });
      tags.push({ x: Math.min(a[0], b[0]) - 20, y: Math.min(a[1], b[1]) - 58, ax: a[1] < b[1] ? a[0] : b[0], ay: Math.min(a[1], b[1]), text: `${m.name} · ${T('통과 유량', 'flux')} ${sig(q.q)} mm²/s · ${T('평균', 'mean')} ${sig(q.mean)} mm/s · ${T('수지 두께', 'wet')} ${sig(q.wet * 1000)} μm`, col: '#FDE047', id: 'mon' + m.id, sel: SEL === 'mon' + m.id }); });
    if (LINEP && LINEP.a) { const a = proj(mt, LINEP.a[0], LINEP.a[1]); if (a) { ctx.beginPath(); ctx.arc(a[0], a[1], 5, 0, 7); ctx.fillStyle = '#FDE047'; ctx.fill(); ctx.strokeStyle = '#0F172A'; ctx.stroke(); } }
  }
  // 꼬리표
  if (SHOW.labels !== false || o.video) { ctx.font = '12px "Ubuntu","Noto Sans KR","Malgun Gothic",sans-serif'; ctx.textBaseline = 'middle';
    tags.forEach(t => { const w = ctx.measureText(t.text).width + 14, x = Math.max(4, Math.min(W - w - 4, t.x - w / 2)), y = Math.max(12, Math.min(H - 14, t.y)); ctx.beginPath(); ctx.moveTo(t.ax, t.ay); ctx.lineTo(x + w / 2, y); ctx.strokeStyle = t.col; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = t.sel ? 'rgba(234,88,12,.95)' : 'rgba(15,23,42,.8)'; ctx.fillRect(x, y - 10, w, 20); ctx.strokeStyle = t.col; ctx.lineWidth = 1.2; ctx.strokeRect(x, y - 10, w, 20); ctx.fillStyle = '#fff'; ctx.fillText(t.text, x + 7, y + 0.5); if (!o.noHits) HITS.push({ x, y: y - 10, w, h: 20, id: t.id }); }); }
  // 색 막대·시각
  if (res) { const rg = RES.rng[SHOW.col], C = COLS[SHOW.col], bx = W - 74, by = 34, bh = Math.min(190, H * 0.4); const gr = ctx.createLinearGradient(0, by + bh, 0, by); for (let i = 0; i <= 8; i++) { const c = rainbow(i / 8); gr.addColorStop(i / 8, `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`); }
    ctx.fillStyle = gr; ctx.fillRect(bx, by, 15, bh); ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.8; ctx.strokeRect(bx, by, 15, bh); ctx.font = '11.5px "Ubuntu","Noto Sans KR",sans-serif'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,30,.6)'; ctx.shadowBlur = 2;
    ctx.textAlign = 'right'; ctx.fillText(T(C[0], C[1]) + (C[2] ? ' ' + C[2] : ''), bx + 62, by - 14); ctx.textAlign = 'left'; for (let i = 0; i <= 4; i++) ctx.fillText(sig(rg[0] + (rg[1] - rg[0]) * (1 - i / 4)), bx + 20, by + bh * i / 4);
    if (o.video) { ctx.font = '13px "Ubuntu","Noto Sans KR",sans-serif'; ctx.fillText(`t = ${sig(RES.frames[RES.at].t)} s` + (stepAt(RES.frames[RES.at].t) ? '  ·  ' + stepAt(RES.frames[RES.at].t) : ''), 14, H - 18); } ctx.shadowBlur = 0; }
}
let rafQ = false;
function draw() { if (rafQ) return; rafQ = true; requestAnimationFrame(() => { rafQ = false; drawNow(); }); }
function drawNow() {
  if (!ON || !cv || !view || view.hidden || DIAG.safe === 'draw') return; const tr = DRAWN < 12; if (tr) { DRAWN++; trace('draw'); } const d = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth || 1, h = cv.clientHeight || 1, W = Math.round(w * d), H = Math.round(h * d); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h); MAT = matOf(ECAM, w, h); if (!MAT) { if (tr) trace('done'); try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } return; }
  ctx.textAlign = 'left'; try { render(ctx, w, h, MAT, { dots: !!PLAY, phase: PLAY ? (performance.now() / 2500) % 1 : 0 }); } finally { if (tr) trace('done'); }
}
function hitAt(cx, cy) { if (!cv) return null; const r = cv.getBoundingClientRect(), x = cx - r.left, y = cy - r.top; let best = null, bd = 7;
  for (const h of HITS) { if (h.seg) { const [x1, y1, x2, y2] = h.seg, dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))), dd = Math.hypot(x - x1 - dx * t, y - y1 - dy * t); if (dd < bd) { bd = dd; best = h.id; } } else if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.id; } return best; }
function bindInput() {
  if (bindInput.on) return; bindInput.on = true; const host = () => $id('view'); let dn = null;
  const ui = t => t && t.closest && t.closest('.dlg,#tree,.menu,.flwwin,#flowbar');
  const want = e => ON && e.button === 0 && host() && host().contains(e.target) && !ui(e.target) && (TOOL === 'line' || hitAt(e.clientX, e.clientY));
  addEventListener('pointerdown', e => { if (!want(e)) return; dn = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.stopPropagation(); e.preventDefault(); }, true);
  addEventListener('pointerup', e => { if (!dn || e.pointerId !== dn.id) return; const d = dn; dn = null; e.stopPropagation(); e.preventDefault(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) return;
    if (TOOL === 'line') { const p = worldAt(e.clientX, e.clientY); if (!p) return; if (!LINEP || !LINEP.a) { LINEP = { a: p }; tell(T('선의 둘째 점을 찍으십시오', 'Pick the second point')); } else { addLine(LINEP.a, p); LINEP = null; TOOL = null; resPanel(true); } draw(); return; }
    const id = hitAt(e.clientX, e.clientY); if (id) { SEL = id; redrawTree(); draw(); if (TOOL === 'bc' && /^bc/.test(id)) { document.querySelector('.dlg')?.remove(); bcDlg(MODEL.bcs.find(b => 'bc' + b.id === id)); } } }, true);
  ['mousedown', 'mouseup', 'click'].forEach(k => addEventListener(k, e => { if (want(e)) { e.stopPropagation(); e.preventDefault(); } }, true));
  addEventListener('dblclick', e => { if (!ON || !host() || !host().contains(e.target) || ui(e.target)) return; const id = hitAt(e.clientX, e.clientY); if (id && /^bc/.test(id)) { e.stopPropagation(); e.preventDefault(); bcDlg(MODEL.bcs.find(b => 'bc' + b.id === id)); } }, true);
  addEventListener('keydown', e => { if (!ON) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    if (e.key === ' ' && RES) { e.preventDefault(); e.stopPropagation(); PLAY ? playStop() : playStart(); }
    else if (e.key === 'Escape' && TOOL) { e.preventDefault(); e.stopPropagation(); TOOL = null; LINEP = null; markBars(); draw(); }
    else if (e.key === 'Delete' && SEL && /^mon/.test(SEL)) { e.preventDefault(); e.stopPropagation(); MODEL.mons = MODEL.mons.filter(m => 'mon' + m.id !== SEL); saveLS(); redrawTree(); draw(); } }, true);
  addEventListener('pointerup', () => { if (ON) setTimeout(() => { try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } }, 30); });
  addEventListener('wheel', () => { if (ON) setTimeout(() => { try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } }, 30); }, { passive: true });
}
function addLine(a, b) { let n = 1; while (MODEL.mons.some(m => m.name === 'Line.' + n)) n++; const m = { id: nid(), name: 'Line.' + n, a: [a[0], a[1]], b: [b[0], b[1]] }; MODEL.mons.push(m); saveLS(); redrawTree(); draw(); const q = fluxOf(m); if (q) tell(`${m.name}: ${T('통과 유량', 'flux')} ${sig(q.q)} mm²/s · ${T('평균 속도', 'mean speed')} ${sig(q.mean)} mm/s`); return m; }

/* ───── 결과 보기 창·시간 막대·그래프·재생·영상 ───── */
function stepAt(t) { const h = RES && RES.hist; if (!h) return ''; const ci = h.cols.indexOf('step'); if (ci < 0) return ''; let s = 1; for (const r of h.rows) { if (r[0] > t + 1e-12) break; s = r[ci]; } const m = MODEL.steps[s - 1]; return 'Step.' + s + (m && m.name ? ' ' + m.name : ''); }
function setFrame(i) { if (!RES) return; RES.at = Math.max(0, Math.min(RES.frames.length - 1, i | 0)); timeBar(true); if (SHOW.chart) chart(); redrawTree(); draw(); }
function resPanel(keep) {
  if (!RES) return; if (keep && !$id('flowwin-res')) return;
  const b = fwin('res', T('결과 보기 (Results)', 'Results'), `
<fieldset><legend>${T('보이기', 'Display')}</legend>
<div class="rw"><label>${T('색', 'Colour')}</label><select data-k="col">${Object.keys(COLS).map(k => `<option value="${k}" ${SHOW.col === k ? 'selected' : ''}>${T(COLS[k][0], COLS[k][1])}</option>`).join('')}</select></div>
<div class="rw"><label style="width:auto"><input type="checkbox" data-k="stream" ${SHOW.stream ? 'checked' : ''}> ${T('유선', 'Streamlines')}</label><input type="text" data-k="nstream" value="${SHOW.nstream}" style="flex:none;width:46px"><span class="u" style="width:auto">${T('줄', 'lines')}</span>
<label style="width:auto;margin-left:8px"><input type="checkbox" data-k="vector" ${SHOW.vector ? 'checked' : ''}> ${T('속도 화살표', 'Vectors')}</label></div>
<div class="rw"><label style="width:auto;flex:1">${T('선 통과 유량', 'Flux through a line')} · ${MODEL.mons.length}</label><button data-a="line" class="${TOOL === 'line' ? 'on' : ''}">${T('선 긋기', 'Draw Line')}</button></div>
<div class="rw"><label style="width:auto"><input type="checkbox" data-k="chart" ${SHOW.chart ? 'checked' : ''}> ${T('시간 그래프 (유량·두께)', 'Time chart (flow, thickness)')}</label></div></fieldset>
<fieldset><legend>${T('저장', 'Save')}</legend><div class="rw"><button data-a="mp4">MP4</button><button data-a="gif">GIF</button><button data-a="csv">CSV</button><button data-a="open">${T('다른 결과', 'Other…')}</button></div>
<div class="note">${T('영상은 지금 보는 방향·확대 그대로 찍힙니다. 재생 중에도 돌리기·확대 됩니다', 'Video uses the current view. You can orbit and zoom while playing')}</div></fieldset>`, -360, 8);
  b.querySelector('[data-k=col]').onchange = e => { SHOW.col = e.target.value; draw(); };
  b.querySelector('[data-k=stream]').onchange = e => { SHOW.stream = e.target.checked; draw(); }; b.querySelector('[data-k=vector]').onchange = e => { SHOW.vector = e.target.checked; draw(); };
  b.querySelector('[data-k=nstream]').onchange = e => { SHOW.nstream = Math.max(1, Math.min(60, num(e.target.value, 12) | 0)); STREAM = null; draw(); };
  b.querySelector('[data-k=chart]').onchange = e => { SHOW.chart = e.target.checked; if (SHOW.chart) chart(); else $id('flowwin-chart')?.remove(); };
  b.querySelector('[data-a=line]').onclick = () => { TOOL = 'line'; LINEP = null; tell(T('3D 에서 선의 두 점을 찍으십시오 (흐름을 가로지르게)', 'Pick two points in 3D (across the flow)')); resPanel(); };
  b.querySelector('[data-a=mp4]').onclick = () => recVideo({ format: 'mp4' }); b.querySelector('[data-a=gif]').onclick = () => recVideo({ format: 'gif' });
  b.querySelector('[data-a=csv]').onclick = () => dl('flow_lines.csv', histCsv()); b.querySelector('[data-a=open]').onclick = async () => { const fs = await pickFiles(true); if (fs.length) try { loadFiles(fs); } catch (e) { tell(e.message); } };
}
function histCsv() { const L = ['t_s,' + MODEL.mons.map(m => m.name + '_q_mm2s,' + m.name + '_mean_mms,' + m.name + '_wet_um').join(',')]; RES.frames.forEach((f, i) => L.push(f.t + ',' + MODEL.mons.map(m => { const q = fluxOf(m, i); return q ? [q.q, q.mean, q.wet * 1000].map(v => v.toPrecision(6)).join(',') : ',,'; }).join(','))); return L.join('\n'); }
function chart() {
  if (!RES) return; const W = 520, H = 150, x0 = 48, x1 = W - 10, fr = RES.frames, t0 = fr[0].t, t1 = fr[fr.length - 1].t || 1, xs = t => x0 + (t - t0) / ((t1 - t0) || 1) * (x1 - x0), h = RES.hist;
  const plot = (title, unit, series) => { let lo = 0, hi = 1e-12; series.forEach(s => s.pts.forEach(p => { if (isFinite(p[1])) { if (p[1] > hi) hi = p[1]; if (p[1] < lo) lo = p[1]; } })); hi *= 1.08; const ys = v => H - 22 - (v - lo) / ((hi - lo) || 1) * (H - 40); let o = '';
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; o += `<path d="M${x0} ${ys(v)}H${x1}" stroke="#E4EAF4"/><text x="${x0 - 5}" y="${ys(v) + 4}" font-size="10.5" text-anchor="end" fill="#475569">${sig(v)}</text>`; }
    for (let i = 0; i <= 4; i++) { const t = t0 + (t1 - t0) * i / 4; o += `<text x="${xs(t)}" y="${H - 7}" font-size="10.5" text-anchor="middle" fill="#475569">${sig(t)}</text>`; }
    if (h && h.cols.includes('step')) { const ci = h.cols.indexOf('step'); let ps = h.rows[0][ci], pt = t0; const mark = (ta, tb, s) => { o += `<text x="${(xs(ta) + xs(tb)) / 2}" y="13" font-size="10.5" text-anchor="middle" fill="#1E3A8A">Step.${s}</text>`; }; h.rows.forEach(r => { if (r[ci] !== ps) { o += `<path d="M${xs(r[0])} 18V${H - 22}" stroke="#1E3A8A" stroke-dasharray="4 3"/>`; mark(pt, r[0], ps); ps = r[ci]; pt = r[0]; } }); mark(pt, t1, ps); }
    series.forEach(s => { o += `<path d="${s.pts.filter(p => isFinite(p[1])).map((p, i) => (i ? 'L' : 'M') + xs(p[0]).toFixed(1) + ' ' + ys(p[1]).toFixed(1)).join('')}" fill="none" stroke="${s.c}" stroke-width="1.8" ${s.d ? 'stroke-dasharray="5 3"' : ''}/>`; });
    const tc = fr[RES.at].t; o += `<path d="M${xs(tc)} 18V${H - 22}" stroke="#DC2626" stroke-width="1.4"/>`;
    return `<div style="background:#fff;border:1px solid #475569;margin-bottom:4px"><svg width="100%" viewBox="0 0 ${W} ${H}" style="display:block">${o}<path d="M${x0} 18V${H - 22}H${x1}" fill="none" stroke="#475569"/><text x="${x0}" y="13" font-size="11" fill="#0F172A" font-weight="700">${title} ${unit}</text></svg></div><div class="note">${series.map(s => `<b style="color:${s.c}">${s.d ? '- -' : '—'} ${esc(s.n)}</b>`).join(' &nbsp; ')}</div>`; };
  const pal = ['#EA580C', '#7C3AED', '#0891B2', '#16A34A', '#DC2626'], qS = MODEL.mons.map((m, i) => ({ n: m.name + T(' (선 통과 유량)', ' (flux)'), c: pal[i % 5], pts: fr.map((f, k) => { const q = fluxOf(m, k); return [f.t, q ? q.q : NaN]; }) }));
  if (h && h.cols.includes('q_probe1_m2s')) { const ci = h.cols.indexOf('q_probe1_m2s'); qS.push({ n: T('솔버 측정점 유량', 'solver probe'), c: '#16A34A', d: 1, pts: h.rows.map(r => [r[0], r[ci] * 1e6]) }); }
  const hS = h ? h.cols.map((c, ci) => (/^h_at_/.test(c) ? { n: 'x = ' + c.replace(/^h_at_|mm_um$/g, '').replace(/^\./, '0.') + ' mm', c: pal[(ci + 2) % 5], pts: h.rows.map(r => [r[0], r[ci]]) } : null)).filter(Boolean) : [];
  fwin('chart', T('시간 그래프 — 유량·두께', 'Time Chart — flow rate, thickness'), `<div style="width:min(540px,90vw)">${plot(T('유량', 'Flow rate'), 'mm²/s', qS)}${hS.length ? plot(T('막 두께', 'Film thickness'), 'μm', hS) : ''}<div class="note">${T('빨간 선 = 지금 보는 시각', 'red line = current time')} · t = ${sig(fr[RES.at].t)} s</div></div>`, 320, -420);
}
function timeBar(on) {
  let b = $id('flowbar'); if (!on || !RES || !ON) { if (b) b.remove(); return; } css(); const fr = RES.frames, n = fr.length;
  if (!b) { b = document.createElement('div'); b.id = 'flowbar'; ($id('view') || document.body).append(b);
    b.innerHTML = `<div class="r1"><span><button data-a="first" aria-label="first">⏮</button><button data-a="prev" aria-label="previous">◀</button><button data-a="play" aria-label="play">▶</button><button data-a="next" aria-label="next">▶|</button><button data-a="last" aria-label="last">⏭</button></span><span data-k="info"></span>
<span>${T('속도', 'Speed')} <button data-a="spd" style="min-width:44px">×1</button></span><label><input type="checkbox" data-k="loop" checked> ${T('반복', 'Loop')}</label><button data-a="view" style="min-width:96px"></button><span style="margin-left:auto"><button data-a="mp4" style="min-width:52px">MP4</button> <button data-a="gif" style="min-width:52px">GIF</button></span></div><input type="range" min="0" max="${n - 1}" step="1" data-k="sl"><div class="bands" data-k="bands"></div>`;
    const A = k => b.querySelector(`[data-a=${k}]`); A('first').onclick = () => setFrame(0); A('last').onclick = () => setFrame(RES.frames.length - 1); A('prev').onclick = () => { playStop(); setFrame(RES.at - 1); }; A('next').onclick = () => { playStop(); setFrame(RES.at + 1); };
    A('play').onclick = () => (PLAY ? playStop() : playStart()); A('spd').onclick = e => { const s = [1, 2, 4, 0.5], i = s.indexOf(SPEED); SPEED = s[(i + 1) % s.length]; e.target.textContent = '×' + SPEED; if (PLAY) { playStop(); playStart(); } };
    A('view').onclick = () => viewNext(); A('mp4').onclick = () => recVideo({ format: 'mp4' }); A('gif').onclick = () => recVideo({ format: 'gif' }); b.querySelector('[data-k=sl]').oninput = e => { playStop(); setFrame(+e.target.value); }; }
  { const vb = b.querySelector('[data-a=view]'); if (vb) { vb.textContent = T('보기: ', 'View: ') + viewName(); vb.title = T('누를 때마다 경계 → 격자+경계 → 격자 → 결과만', 'Cycles: boundaries → mesh + boundaries → mesh → result only'); } }
  b.querySelector('[data-k=sl]').max = n - 1; b.querySelector('[data-k=sl]').value = RES.at; b.querySelector('[data-a=play]').textContent = PLAY ? '❚❚' : '▶'; b.querySelector('[data-a=play]').classList.toggle('on', !!PLAY);
  const t = fr[RES.at].t; b.querySelector('[data-k=info]').innerHTML = `${T('장면', 'Frame')} <b>${RES.at + 1}</b> / ${n} &nbsp; t = <b>${sig(t)} s</b> &nbsp; ${esc(stepAt(t))}`;
  const h = RES.hist, bands = b.querySelector('[data-k=bands]'); if (h && h.cols.includes('step')) { const ci = h.cols.indexOf('step'), t0 = fr[0].t, t1 = fr[n - 1].t || 1, seg = []; let ps = h.rows[0][ci], pt = t0; h.rows.forEach(r => { if (r[ci] !== ps) { seg.push([pt, r[0], ps]); ps = r[ci]; pt = r[0]; } }); seg.push([pt, t1, ps]);
    bands.innerHTML = seg.map(s => `<div class="${t >= s[0] - 1e-12 && t <= s[1] ? 'on' : ''}" style="width:${(s[1] - s[0]) / ((t1 - t0) || 1) * 100}%">Step.${s[2]} ${esc((MODEL.steps[s[2] - 1] || {}).name || '')}</div>`).join(''); } else bands.innerHTML = '';
}
let SPEED = 1;
function playStart(o) { if (!RES || PLAY) return; o = o || {}; if (o.speed) SPEED = o.speed; const fps = 10 * SPEED; if (RES.at >= RES.frames.length - 1) RES.at = 0;
  PLAY = { t: setInterval(() => { const lp = o.loop != null ? o.loop : ($id('flowbar')?.querySelector('[data-k=loop]')?.checked !== false); if (RES.at >= RES.frames.length - 1) { if (lp) setFrame(0); else playStop(); } else setFrame(RES.at + 1); }, 1000 / fps), a: setInterval(() => draw(), 60) }; timeBar(true); }
function playStop() { if (!PLAY) return; clearInterval(PLAY.t); clearInterval(PLAY.a); PLAY = null; timeBar(true); draw(); }
const viewsAll = () => { try { return JSON.parse(localStorage.getItem(VKEY) || '{}') || {}; } catch (e) { return {}; } };
function viewSave(name) { if (!ECAM) throw new Error(T('3D 시점을 아직 못 받았습니다', 'No 3D camera yet')); const v = viewsAll(); v[name || 'v1'] = { t: [...ECAM.t], yaw: ECAM.yaw, pitch: ECAM.pitch, dist: ECAM.dist, fov: ECAM.fov }; localStorage.setItem(VKEY, JSON.stringify(v)); return name || 'v1'; }
async function recVideo(o) {   // 공용 SWVideo (MP4·GIF). view= 저장한 시점, zoom= 확대 — 영상에만 쓰고 화면은 그대로
  o = o || {}; if (!RES) throw new Error(T('결과가 없습니다', 'no result')); if (!window.SWVideo) { tell(T('영상 저장 모듈(swvideo.js)을 읽지 못했습니다', 'swvideo.js not loaded')); return null; }
  playStop(); let cam = o.view ? viewsAll()[o.view] : ECAM; if (o.view && !cam) throw new Error(T('저장한 시점이 없습니다: ', 'no saved view: ') + o.view); if (!cam) throw new Error(T('3D 시점을 아직 못 받았습니다', 'No 3D camera yet')); cam = Object.assign({}, cam); if (o.zoom > 0) cam.dist /= o.zoom;
  const w0 = cv ? cv.clientWidth : 960, h0 = cv ? cv.clientHeight : 540, w = o.w || Math.min(1600, Math.max(640, w0)), h = Math.round(w * h0 / w0), n = RES.frames.length, at0 = RES.at, fps = o.fps || 10, sc = w / w0;
  tell(T(`영상 만드는 중 (${n} 장면)…`, `Recording ${n} frames…`));
  try { const r = await SWVideo.record({ format: o.format || 'mp4', name: (o.name || 'flow_' + (RES.name || 'result')).replace(/\s+/g, '_'), fps, count: n, w, h, save: o.save, tell,
      frame: async (i, ctx, W, H) => { RES.at = i; STREAM = null; const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3B5795'); g.addColorStop(1, '#93ADDB'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); const s = W / w0; ctx.save(); ctx.scale(s, s); ctx.textAlign = 'left'; render(ctx, w0, H / s, matOf(cam, w0, H / s), { video: true, noHits: true, dots: true, phase: i / n }); ctx.restore(); return 1 / fps; } });
    tell(r ? T('영상 저장: ', 'Video saved: ') + r.name : T('영상을 못 만들었습니다', 'Video failed')); return r;
  } finally { RES.at = at0; STREAM = null; void sc; timeBar(true); draw(); }
}

/* ───── 예제: 미리 풀어 둔 결과를 불러 설정→경계→단계→결과까지 한 번에 ───── */
const EXAMPLES = { knife: { file: 'examples/knife_steps.swz', kind: 'knife', H: 50, U: 1, T: 25, line: [[0.5, 0], [0.5, 1.2]],
  steps: [['기동', 'Start', 0.015, {}], ['가속', 'Speed-up', 0.03, { U: 5 }], ['가열', 'Heated', 0.045, { T: 65 }]] } };
async function example(name, o) {
  o = o || {}; const E = EXAMPLES[name || 'knife']; if (!E) throw new Error('flow example ' + Object.keys(EXAMPLES).join('|'));
  if (!ON) await enter(); if (!ON) throw new Error(T('Flow 는 Product(조립) 문서에서 씁니다', 'Flow needs a Product document'));
  playStop(); MODEL = blank(); MODEL.kind = E.kind; MODEL.mesh = 0.7; MODEL.T = E.T; RES = null; await rebuild();
  const r = bc('R'), m = bc('M'); if (r) r.H = E.H; if (m) { m.mode = 'lin'; m.U = E.U; }
  MODEL.steps = E.steps.map(s => Object.assign({ id: nid(), name: T(s[0], s[1]), tend: s[2] }, s[3])); await rebuild();
  tell(T('예제 결과를 받는 중…', 'Loading the example result…'));
  const rs = await fetch(BASE + E.file); if (!rs.ok) throw new Error(T('예제 결과 파일을 받지 못했습니다', 'Cannot fetch the example result'));
  let txt; if (typeof DecompressionStream === 'function') txt = await new Response(rs.body.pipeThrough(new DecompressionStream('gzip'))).text(); else throw new Error(T('이 브라우저는 압축 풀기를 못 합니다', 'This browser cannot decompress'));
  const J = JSON.parse(txt); MODEL.mons = []; loadFiles(J.files, T('예제 ', 'example ') + J.name); MODEL.mons = []; addLine(E.line[0], E.line[1]);
  SHOW.col = 'u'; SHOW.stream = true; SHOW.nstream = 14; SHOW.chart = false; { const cw = $id('flowwin-chart'); if (cw) cw.remove(); } STREAM = null; saveLS(); redrawTree(); resPanel(true); setFrame(0); if (!o.still) playStart({ speed: 1, loop: true });
  const msg = T(`나이프 코팅 예제 — 미리 풀어 둔 결과 ${RES.frames.length} 장면(0 → ${sig(RES.frames[RES.frames.length - 1].t)} s)을 재생합니다. 단계: 1 m/min → 5 m/min → 65 ℃. 값은 [경계]·[단계]에서 보고, 바꾼 뒤 [풀기]를 누르면 이 크롬 안에서 다시 풉니다`, `Knife-coating example — playing ${RES.frames.length} pre-solved frames. Change values and press Solve to re-solve in this browser`); tell(msg); return msg;
}

/* ───── 글 명령 flow … (AI·.swcad) — aicmd.js 가 SWFlow.cmd(o) 를 부름 ───── */
async function cmd(o) {
  const sub = String(o.pos[0] || '').toLowerCase(), kv = o.kv, n = k => (kv[k] != null ? num(kv[k], NaN) : NaN), need = async () => { if (!ON) await enter(); if (!ON) throw new Error(T('Flow 는 Product(조립) 문서에서 씁니다', 'Flow needs a Product document')); if (!DOM) await rebuild(); };
  const help = T('flow 다음: example knife (예제를 한 번에) · new slot|knife · set G= hs= … resin= T= mesh=L0|L1|L2 · inlet q=|H= · moving u=|rpm= d= · wall theta= · step add <이름> t= [u= q= h= temp= ramp] · step clear · export · result · show color=u|alpha|p|mu stream=N vector=on|off · line x1,y1 x2,y2 · time <초> · play [speed=] · stop · video mp4|gif [view= zoom= fps=] · view save <이름> · info · diag(단추·단면이 안 보일 때 진단) · exit',
    'flow: example knife · new slot|knife · set … · inlet q=|H= · moving u=|rpm= d= · wall theta= · step add <name> t= [u= q= h= temp= ramp] · step clear · export · result · show … · line x1,y1 x2,y2 · time s · play · stop · video mp4|gif [view= zoom= fps=] · view save <name> · info · diag · exit');
  if (!sub || sub === 'help') return { text: help };
  if (sub === 'diag' || sub === '진단') { if (/^(reset|초기화)$/i.test(o.pos[1] || '')) { try { localStorage.removeItem(SKEY); } catch (e) { } DIAG.safe = ''; return { text: T('안전 건너뛰기를 풀었습니다', 'safe-skip cleared') }; } return { text: diagText() }; }
  if (sub === 'exit' || sub === '나가기') { exit(); return { text: T('어셈블리로', 'back to Assembly') }; }
  if (sub === 'example' || sub === '예제') return { text: await example(String(o.pos[1] || 'knife').toLowerCase(), { still: o.pos.some(p => /^(still|멈춤)$/i.test(p)) }) };
  if (sub === 'new' || sub === '새') { const k = String(o.pos[1] || 'slot').toLowerCase(); if (!DIMS[k]) throw new Error('flow new slot|knife'); if (!ON) await enter(); MODEL = blank(); MODEL.kind = k; RES = null; timeBar(false); await rebuild(); fit(); return { text: T(`Flow.1 새로 (${k}) — `, `Flow.1 new (${k}) — `) + DOM.stats }; }
  await need();
  if (sub === 'set' || sub === '설정') { (DIMS[MODEL.kind] || []).forEach(d => { const v = kv[d[0].toLowerCase()]; if (v != null) MODEL.dims[d[0]] = num(v, d[3]); }); if (kv.resin) { if (!RESINS.some(r => r[0] === kv.resin)) throw new Error('resin=' + RESINS.map(r => r[0]).join('|')); MODEL.resin = kv.resin; } if (kv.t != null) MODEL.T = n('t'); if (kv.temp != null) MODEL.T = n('temp'); if (kv.mesh) MODEL.mesh = { l0: 0.7, l1: 1, l2: 1.5 }[String(kv.mesh).toLowerCase()] || num(kv.mesh, 1); await rebuild(); return { text: DOM.stats }; }
  if (sub === 'inlet' || sub === '입구') { const b = bc('I') || bc('R'); if (!b) throw new Error(T('입구가 없습니다', 'no inlet')); if (b.key === 'I') { if (!(n('q') > 0)) throw new Error('flow inlet q=<mm²/s>'); b.q = n('q'); } else { if (!(n('h') > 0)) throw new Error('flow inlet h=<mm>'); b.H = n('h'); } await rebuild(); return { text: b.name + ' · ' + bcWords(b) }; }
  if (sub === 'moving' || sub === '이동벽' || sub === 'rotate' || sub === '회전') { const b = bc('M'); if (kv.rpm != null) { b.mode = 'rot'; b.rpm = n('rpm'); if (kv.d != null) b.D = n('d'); } else { if (!(n('u') > 0)) throw new Error('flow moving u=<m/min> | rpm=<rpm> d=<mm>'); b.mode = 'lin'; b.U = n('u'); } if (kv.slip != null) b.slip = n('slip'); await rebuild(); return { text: b.name + ' · ' + bcWords(b) }; }
  if (sub === 'wall' || sub === '벽') { const b = bc('#'); if (kv.theta != null) b.theta = n('theta'); await rebuild(); return { text: b.name + ' · ' + bcWords(b) }; }
  if (sub === 'step' || sub === '단계') { const a = String(o.pos[1] || 'list').toLowerCase();
    if (a === 'clear') { MODEL.steps = [{ id: nid(), name: T('정상 운전', 'Run'), tend: 0.015 }]; }
    else if (a === 'add' || a === '추가') { if (!(n('t') > 0)) throw new Error('flow step add <name> t=<end time s> [u= q= h= temp= ramp]'); const s = { id: nid(), name: o.pos[2] || 'Step' + (MODEL.steps.length + 1), tend: n('t'), ramp: o.pos.some(p => /^ramp$/i.test(p)) || /^(1|on|true)$/i.test(kv.ramp || '') }; if (kv.u != null) s.U = n('u'); if (kv.q != null) s.q = n('q'); if (kv.h != null) s.H = n('h'); if (kv.temp != null) s.T = n('temp');
      if (o.pos.some(p => /^first$/i.test(p)) || (MODEL.steps.length === 1 && MODEL.steps[0].tend === 0.015 && !MODEL.steps[0].touched && s.tend <= 0.015)) MODEL.steps = [s]; else { const l = MODEL.steps[MODEL.steps.length - 1]; if (!(s.tend > l.tend)) throw new Error(T('끝 시각 t 는 앞 단계보다 커야 합니다', 't must be greater than the previous step')); MODEL.steps.push(s); } s.touched = 1; }
    saveLS(); redrawTree(); return { text: stepsResolved().map(s => `Step.${s.i + 1} ${s.name} → ${sig(s.tend)} s · U ${sig(s.U)} m/min${bc('I') ? ' · q ' + sig(s.q) : ''}${bc('R') ? ' · H ' + sig(s.H) : ''} · ${sig(s.T)} ℃${s.ramp ? ' ↗' : ''}`).join('\n') }; }
  if (sub === 'solve' || sub === '풀기') { const a = String(o.pos[1] || '').toLowerCase(); if (a === 'stop' || a === '멈춤') { solveStop(); return { text: T('멈춤을 보냈습니다', 'stop sent') }; } if (a === 'status' || a === '상태') return { text: RUN ? 't = ' + sig(RUN.time) + ' / ' + sig(RUN.tend) + ' s, ' + T('장면 ', 'frames ') + RUN.n : T('풀고 있지 않습니다', 'not solving') }; if (a === 'bg' || a === '뒤에서') { solveRun().catch(() => { }); return { text: T('크롬 안에서 풀기 시작 — flow solve status 로 진행을 봅니다', 'started — flow solve status') }; } const r = await solveRun(); return { text: r.text + (r.summary ? '\n' + r.summary.split('\n').filter(l => /h_at|t_end|steps/.test(l)).join(' | ') : '') }; }
  if (sub === 'export') { const f = await buildFlw(); if (!/^(text|글)$/.test(o.pos[1] || '')) await dl(f.name, f.text); return { text: T(`해석 입력 ${f.name} (${f.text.split('\n').length}줄) 저장 — PC 솔버 swx_flow2d 용입니다. 크롬 안에서 풀려면 flow solve`, `Saved ${f.name} for the PC solver swx_flow2d. To solve in the browser: flow solve`) }; }
  if (sub === 'info' || sub === '정보') return { text: DOM.stats + '\n' + MODEL.bcs.map(b => b.name + ' · ' + bcWords(b)).join('\n') + '\n' + (DOM.note || '') };
  if (sub === 'view' || sub === '시점') { const a = String(o.pos[1] || 'list').toLowerCase(); if (a === 'save' || a === '저장') return { text: T('시점 저장: ', 'view saved: ') + viewSave(o.pos[2] || kv.name) }; if (a === 'fit') { fit(); return { text: 'fit' }; } return { text: T('저장한 시점: ', 'saved views: ') + (Object.keys(viewsAll()).join(', ') || T('없음', 'none')) }; }
  if (!RES) throw new Error(T('결과가 없습니다 — [결과] 단추로 결과 폴더를 먼저 여십시오', 'no result — open a result folder with the Results button first'));
  if (sub === 'result' || sub === '결과') { const F = RES.frames, L = MODEL.mons.map(m => { const q = fluxOf(m); return q ? `${m.name}: ${sig(q.q)} mm²/s, ${T('평균', 'mean')} ${sig(q.mean)} mm/s, ${T('수지 두께', 'wet')} ${sig(q.wet * 1000)} μm` : m.name; }); return { text: T(`결과 ${F.length} 장면, t = ${sig(F[0].t)} → ${sig(F[F.length - 1].t)} s, 지금 ${sig(F[RES.at].t)} s (${stepAt(F[RES.at].t)}), 최대 속도 ${sig(RES.rng.u[1])} mm/s`, `${F.length} frames, t = ${sig(F[0].t)} → ${sig(F[F.length - 1].t)} s, now ${sig(F[RES.at].t)} s, max speed ${sig(RES.rng.u[1])} mm/s`) + '\n' + L.join('\n') }; }
  if (sub === 'show' || sub === '보기') { const c = kv.color || kv.col; if (c) { if (!COLS[c]) throw new Error('color=u|alpha|p|mu'); SHOW.col = c; } if (kv.stream != null) { if (/^(off|0|no)$/i.test(kv.stream)) SHOW.stream = false; else { SHOW.stream = true; if (isFinite(+kv.stream)) SHOW.nstream = Math.max(1, Math.min(60, +kv.stream | 0)); } STREAM = null; } if (kv.vector != null) SHOW.vector = !/^(off|0|no)$/i.test(kv.vector); if (kv.labels != null) SHOW.labels = !/^(off|0|no)$/i.test(kv.labels); if (kv.mesh != null) SHOW.mesh = !/^(off|0|no)$/i.test(kv.mesh); if (kv.bnd != null) SHOW.bnd = !/^(off|0|no)$/i.test(kv.bnd); if (o.pos.some(p => /^(next|다음)$/i.test(p))) viewNext(); resPanel(true); timeBar(!!RES); draw(); return { text: `color=${SHOW.col} stream=${SHOW.stream ? SHOW.nstream : 'off'} vector=${SHOW.vector ? 'on' : 'off'} mesh=${SHOW.mesh ? 'on' : 'off'} bnd=${SHOW.bnd !== false ? 'on' : 'off'}` }; }
  if (sub === 'line' || sub === '선') { const p = s => { const m = /^(-?[\d.eE+-]+),(-?[\d.eE+-]+)$/.exec(String(s || '')); if (!m) throw new Error('flow line x1,y1 x2,y2 (mm)'); return [+m[1], +m[2]]; }; const m = addLine(p(o.pos[1]), p(o.pos[2])), q = fluxOf(m); return { text: `${m.name}: ${T('통과 유량', 'flux')} ${sig(q.q)} mm²/s · ${T('평균 속도', 'mean')} ${sig(q.mean)} mm/s · ${T('수지 두께', 'wet')} ${sig(q.wet * 1000)} μm` }; }
  if (sub === 'chart' || sub === '그래프') { SHOW.chart = true; chart(); resPanel(true); return { text: T('시간 그래프를 열었습니다', 'chart opened') }; }
  if (sub === 'time' || sub === '시각') { const t = num(o.pos[1], NaN); if (!isFinite(t)) throw new Error('flow time <s>'); let bi = 0, bd = 1e300; RES.frames.forEach((f, i) => { const d = Math.abs(f.t - t); if (d < bd) { bd = d; bi = i; } }); setFrame(bi); return { text: `t = ${sig(RES.frames[bi].t)} s (${bi + 1}/${RES.frames.length})` }; }
  if (sub === 'play' || sub === '재생') { playStop(); playStart({ speed: n('speed') > 0 ? n('speed') : 1, loop: !o.pos.some(p => /^(once|한번)$/i.test(p)) }); return { text: T('재생 중 — 멈추려면 flow stop. 재생 중에도 보는 방향·확대를 바꿀 수 있습니다', 'playing — flow stop to stop') }; }
  if (sub === 'stop' || sub === '멈춤') { playStop(); return { text: T('재생 멈춤', 'stopped') }; }
  if (sub === 'video' || sub === '영상') { const ps = o.pos.slice(1).map(x => String(x).toLowerCase()), r = await recVideo({ format: ps.includes('gif') ? 'gif' : 'mp4', view: kv.view, zoom: n('zoom') > 0 ? n('zoom') : 0, fps: n('fps') > 0 ? n('fps') : 0, w: n('w') > 0 ? n('w') : 0 }); return { text: r ? T('영상 저장: ', 'video saved: ') + r.name : T('영상을 못 만들었습니다', 'video failed') }; }
  throw new Error(help);
}

window.SWFlow = { example, solve: solveRun, solveStop, solving: () => (RUN ? { time: RUN.time, tend: RUN.tend, frames: RUN.n } : null), enter, exit, on: () => ON, model: () => MODEL, domain: () => DOM, bnd: () => BND, rebuild, buildFlw, cfgText, stepsResolved, loadFiles, res: () => RES, setFrame, fluxOf, addLine, streams, show: () => SHOW, play: playStart, stop: playStop, playing: () => !!PLAY, recVideo, viewSave, views: viewsAll, cmd, cam: () => ECAM, fit,
  project: (x, y) => { if (!MAT || !cv) return null; const s = proj(MAT, x, y), r = cv.getBoundingClientRect(); return s ? [s[0] + r.left, s[1] + r.top] : null; }, hitAt, state: () => ({ on: ON, tool: TOOL, sel: SEL, cells: DOM ? DOM.nx * DOM.ny : 0, bcs: MODEL.bcs.length, steps: MODEL.steps.length, frames: RES ? RES.frames.length : 0, at: RES ? RES.at : -1, cam: !!ECAM }), tree: redrawTree, draw: drawNow,
  diag: diagText, viewNext, viewName,
  reset: () => { playStop(); if (RUN) { try { RUN.w.terminate(); } catch (e) { } RUN = null; solveBox(); } if (ON) exit(true); try { localStorage.removeItem(LSKEY + (PROD || '_')); } catch (e) { } MODEL = blank(); DOM = null; RES = null; } };
function boot() { css(); hook(); watchTree(); bindInput(); topBar(); PROD = prodName(); loadLS(); setTimeout(() => coat().catch(() => { }), 5000); }   // 계산 파일은 한가할 때 미리 받아 둠
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => setTimeout(boot, 0)); else setTimeout(boot, 0);
let bootN = 0; const bt = setInterval(() => { if (hook.done || ++bootN > 60) return clearInterval(bt); hook(); }, 500);
})();
