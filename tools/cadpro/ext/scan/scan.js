/* 스타웍스크래프트 CAD — 3D Scan 작업대 (대표님 12/09: 기준 STL 과 스캔 STL 을 맞추고 레인보우로 편차 보기)
   Start > 3D Scan 으로 들어온다. 화면 틀(메뉴·도구 막대·상태줄)은 CAD 것을 쓰고, 가운데 3D 는 이 파일이 WebGL2 로 직접 그린다(엔진 셰이더와 따로).
   계산은 Rust(devcalc.wasm, scan_worker.js 가 Web Worker 로 돌림): STL 읽기·부호 거리·점 쌍 정렬·자동 대략 맞춤·Best-fit(ICP)·찍기.
   색은 셰이더가 편차 값으로 바로 칠한다 → 레인보우 막대의 최대·최소를 끌면 다시 계산 없이 바로 바뀐다.
   규칙(46번): eval·동적 import 없음, 알림은 say, 글자로 판별하지 않음. */
(() => {
'use strict';
if (typeof WB === 'undefined' || typeof ACT === 'undefined') return;
const BASE = 'ext/scan/', LSKEY = 'swcad.scan';
const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
const ko = () => !(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (ko() ? k : e);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $id = id => document.getElementById(id);
const tell = t => { if (typeof say === 'function') say(t); else { const m = $id('msg'); if (m) m.textContent = t; } };
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : (d || 0); };
const fx = (v, n) => (isFinite(v) ? (+v).toFixed(n == null ? 3 : n) : '—');
const sg = (v, n) => (isFinite(v) ? (v > 0 ? '+' : '') + (+v).toFixed(n == null ? 3 : n) : '—');

/* ───── 작업대·아이콘 등록 ───── */
const ICONS = {
  sc_open_ref: ['기준 모델 열기 (STL)', 'Open Reference Model (STL)'], sc_open_scan: ['스캔 모델 열기 (STL)', 'Open Scan Model (STL)'],
  sc_from_cad: ['지금 CAD 모델을 기준으로', 'Use Current CAD Model as Reference'], sc_swap: ['기준 ⇄ 스캔 바꾸기', 'Swap Reference and Scan'],
  sc_align: ['정렬 창 (점 쌍·자동·Best-fit)', 'Alignment (Point Pairs · Auto · Best-fit)'], sc_align_rough: ['자동 대략 맞춤', 'Auto Rough Alignment'],
  sc_align_best: ['Best-fit 정렬 (ICP)', 'Best-fit Alignment (ICP)'], sc_align_reset: ['정렬 한 단계 되돌리기', 'Undo Alignment Step'],
  sc_deviation: ['편차 계산 (레인보우 색 지도)', 'Compute Deviation (Rainbow Map)'], sc_probe: ['찍어서 편차 값 표시', 'Probe Deviation Value'],
  sc_show_ref: ['기준 모델 보기 (보임·반투명·숨김)', 'Reference Display (Shown · Transparent · Hidden)'],
  sc_report: ['보고서 저장 (CSV)', 'Save Report (CSV)'], sc_export: ['정렬된 스캔 저장 (STL)', 'Save Aligned Scan (STL)'],
};
WB.scan = { name: '3D Scan', icon: 'wb_scan', ins: '3D Scan', mode: 'scan', doc: 'ScanCompare1',
  tb: 'sc_open_ref sc_open_scan sc_from_cad sc_swap | sc_align sc_align_rough sc_align_best sc_align_reset | sc_deviation sc_probe sc_show_ref | sc_report sc_export' };
if (typeof TBNAME !== 'undefined') TBNAME.scan = ['Scan Files', 'Alignment', 'Deviation', 'Output'];
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
ACT.sc_open_ref = () => openStl(0); ACT.sc_open_scan = () => openStl(1); ACT.sc_from_cad = () => fromCad(); ACT.sc_swap = () => swap();
ACT.sc_align = () => toggleWin('align'); ACT.sc_align_rough = () => doRough(); ACT.sc_align_best = () => doBest(); ACT.sc_align_reset = () => undoX();
ACT.sc_deviation = () => { if (DEV && DEVX && DEVX.every((v, i) => v === X[i]) && M[1] && DEV.length === M[1].nv) { DEVVIS = 1; showBar(!BARVIS); draw(); return; } BARVIS = true; computeDev(true); }; ACT.sc_probe = () => setTool(TOOL === 'probe' ? null : 'probe'); ACT.sc_show_ref = () => cycleRef();
ACT.sc_report = () => saveReport(); ACT.sc_export = () => exportScan();
['view_fit_all', 'view_iso', 'view_front', 'view_top', 'view_right'].forEach(k => { const o = ACT[k]; ACT[k] = () => (S.wb === 'scan' ? viewPreset(k) : o && o()); });
const startMenu0 = window.startMenu;
if (typeof startMenu0 === 'function') window.startMenu = () => { const m = startMenu0(), i = m.findIndex(x => x && x.sep); m.splice(i < 0 ? m.length : i, 0, { label: '3D Scan', wb: 'scan', icon: 'wb_scan' }); return m; };
const bars0 = window.bars;
let inSc = false;
function syncWB() { const on = S.wb === 'scan'; if (on && !inSc) { inSc = true; enter(); } else if (!on && inSc) { inSc = false; leave(); } }
if (typeof bars0 === 'function') window.bars = () => { bars0(); syncWB(); if (S.wb === 'scan') markBars(); };
const setWB0 = window.setWB;
window.setWB = (k, m) => { setWB0(k, m); syncWB(); };
function markBars() {
  document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return;
    b.classList.toggle('on', (n === 'sc_align' && WINS.align.open) || (n === 'sc_probe' && TOOL === 'probe') || (n === 'sc_show_ref' && REFVIS !== 0) || (n === 'sc_deviation' && !!DEV && BARVIS));
    b.setAttribute('aria-label', T(ICONS[n][0], ICONS[n][1]));
    b.onpointerenter = e => { if (e.pointerType !== 'mouse') return; const tp = document.querySelector('#tip'); if (!tp) return; const r = b.getBoundingClientRect(); tp.textContent = T(ICONS[n][0], ICONS[n][1]); tp.hidden = false;
      const w2 = tp.offsetWidth; tp.style.left = Math.max(4, Math.min(innerWidth - w2 - 4, r.left - w2 - 6)) + 'px'; tp.style.top = (r.top > innerHeight - 80 ? r.top - 26 : r.top + 6) + 'px'; }; });
  const wl = $id('wblabel'); if (wl) wl.textContent = '[ V5 Classic | 3D Scan ]';
}
/* 엔진 상태가 오면 화면 작업대를 엔진 것으로 되돌리는데(bridge.js), 3D Scan 안에서는 그대로 둔다 */
function hookState() { if (hookState.done || typeof window.nativeState !== 'function') return; hookState.done = true; const o = window.nativeState;
  window.nativeState = s => { if (s && s.wb && typeof S !== 'undefined' && S.wb === 'scan') s.wb = 'scan'; return o(s); }; }

/* ───── 모양(CSS) ───── */
const css = document.createElement('style');
css.textContent = `
#scview{position:absolute;inset:0;z-index:5;background:linear-gradient(var(--view-top,#dfe8f5),var(--view-bot,#9fb3cc));touch-action:none;overflow:hidden;user-select:none}
#view.scmode>#tree{display:none!important}
#scview>canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#sctree{position:absolute;left:max(8px,env(safe-area-inset-left,0px));top:8px;color:var(--tree,#fff);font-size:13px;text-shadow:0 1px 2px rgba(15,23,42,.6);max-height:calc(100% - 40px);overflow:auto;z-index:2;user-select:none}
#sctree ul{list-style:none;margin:0;padding:0 0 0 18px}#sctree>ul{padding-left:2px}#sctree li{position:relative}
#sctree ul ul>li::before{content:"";position:absolute;left:-11px;top:0;bottom:0;border-left:1px solid rgba(255,255,255,.6)}
#sctree ul ul>li:last-child::before{bottom:auto;height:11px}
#sctree ul ul>li>.row::before{content:"";position:absolute;left:-11px;top:11px;width:9px;border-top:1px solid rgba(255,255,255,.6)}
#sctree .row{position:relative;display:flex;align-items:center;gap:5px;padding:2px 4px;border-radius:2px;cursor:default;white-space:nowrap;min-height:22px}
#sctree .row .gl{width:14px;height:14px;flex:none;display:grid;place-items:center;font-size:11px}
#sctree .row .sw{width:10px;height:10px;border-radius:2px;border:1px solid rgba(255,255,255,.8);flex:none}
#sctree .row .vl{opacity:.85;font-size:12px}
#sctree .row.k-ref{color:var(--tree-body,#ffe36e)}#sctree .row.k-dev{color:var(--tree-set,#8df0a8)}
#sctree .row.hid{opacity:.5}#sctree .row.sel{background:var(--orange,#f97316);color:#fff;text-shadow:none}
#sctree .row:hover:not(.sel){background:rgba(255,255,255,.14)}
.scmenu{position:fixed;z-index:60;background:#fff;border:1px solid #64748b;border-radius:3px;box-shadow:0 4px 14px rgba(15,23,42,.3);padding:3px 0;font-size:13px;color:#0f172a;min-width:190px}
.scmenu div{padding:4px 14px;cursor:pointer;white-space:nowrap}.scmenu div:hover{background:#dbeafe}.scmenu div.dis{opacity:.45;pointer-events:none}.scmenu hr{border:0;border-top:1px solid #cbd5e1;margin:3px 0}
#schint{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);font-size:12px;color:#1e293b;background:rgba(255,255,255,.65);padding:2px 10px;border-radius:3px;white-space:nowrap;pointer-events:none;z-index:2}
#sctask{position:absolute;left:50%;top:8px;transform:translateX(-50%);font-size:13px;color:#fff;background:#c2410c;padding:4px 12px;border-radius:3px;z-index:3;display:none;white-space:nowrap}
#scbusy{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(15,23,42,.82);color:#fff;padding:10px 18px;border-radius:5px;font-size:14px;z-index:9;display:none}
#scempty{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);text-align:center;color:#1e293b;font-size:14px;line-height:1.7;z-index:1;pointer-events:none}
#scempty b{font-size:17px}#scempty .dz{margin-top:10px;border:2px dashed #64748b;border-radius:8px;padding:14px 26px;color:#334155;background:rgba(255,255,255,.35)}
#scbar{position:absolute;right:10px;top:10px;z-index:3;background:rgba(255,255,255,.9);border:1px solid #94a3b8;border-radius:5px;padding:8px 8px 8px 8px;font-size:12px;color:#0f172a;display:none;width:236px;max-height:calc(100% - 20px);overflow:auto;box-sizing:border-box;box-shadow:0 2px 8px rgba(15,23,42,.18)}
#scbar h4{margin:0 0 6px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:6px}#scbar h4 #scbarx{border:1px solid #94a3b8;background:#fff;border-radius:3px;width:22px;height:22px;line-height:18px;font-size:16px;cursor:pointer;padding:0;color:#0f172a;flex:none}#scbar h4 #scbarx:hover{background:#fee2e2;border-color:#dc2626;color:#dc2626}#scbar h4 small{font-weight:400;color:#475569}
#scbar .lim{display:flex;align-items:center;gap:4px;margin:2px 0}#scbar .lim span{width:34px;color:#334155}#scbar input[type=number]{width:76px;font:inherit;padding:1px 3px;border:1px solid #94a3b8;border-radius:3px}
#scbar .gw{position:relative;height:var(--gh,300px);margin:4px 0}#scbar canvas{display:block;width:100%;height:100%;touch-action:none;cursor:ns-resize}
#scbar .opt{display:grid;grid-template-columns:auto 1fr;white-space:nowrap;gap:3px 6px;align-items:center;margin-top:6px}#scbar select{font:inherit;padding:0 2px}
#scbar .st{margin-top:6px;border-top:1px solid #cbd5e1;padding-top:5px;display:grid;grid-template-columns:auto 1fr;gap:1px 8px}#scbar .st b{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
#scbar .stale{color:#b45309;margin-top:4px;display:none}
.scw{position:absolute;z-index:4;background:#f8fafc;border:1px solid #64748b;border-radius:4px;box-shadow:0 4px 16px rgba(15,23,42,.25);font-size:12.5px;color:#0f172a;min-width:300px;max-width:min(560px,calc(100% - 20px))}
.scw .hd{background:#1e3a5f;color:#fff;padding:4px 8px;cursor:move;display:flex;justify-content:space-between;align-items:center;border-radius:3px 3px 0 0;touch-action:none}.scw .hd button{background:none;border:0;color:#fff;font-size:15px;cursor:pointer;padding:0 4px}
.scw .bd{padding:8px 10px;max-height:calc(100vh - 220px);overflow:auto}.scw fieldset{border:1px solid #cbd5e1;border-radius:4px;margin:0 0 8px;padding:5px 8px 7px}.scw legend{font-weight:600;padding:0 4px}
.scw button.b{font:inherit;padding:2px 9px;margin:2px 3px 2px 0;border:1px solid #64748b;border-radius:3px;background:#fff;cursor:pointer}.scw button.b.pri{background:#1d4ed8;color:#fff;border-color:#1d4ed8}.scw button.b:disabled{opacity:.45;cursor:default}
.scw table{border-collapse:collapse;width:100%;margin:4px 0;font-variant-numeric:tabular-nums}.scw td,.scw th{border:1px solid #cbd5e1;padding:1px 4px;text-align:right;font-size:11.5px}.scw th{background:#e2e8f0;text-align:center}
.scw .g{display:grid;grid-template-columns:auto 80px auto 80px;gap:3px 6px;align-items:center}.scw .g input{width:74px;font:inherit;padding:1px 3px}
.scw .res{background:#eef2ff;border:1px solid #c7d2fe;border-radius:3px;padding:4px 6px;margin-top:4px}.scw .res b{font-variant-numeric:tabular-nums}
.scw .mx td{font-family:ui-monospace,Consolas,monospace}
#sclabels{position:absolute;inset:0;pointer-events:none;z-index:2;overflow:hidden}
#sclabels .pl{position:absolute;transform:translate(-50%,-100%);pointer-events:auto;white-space:nowrap}
#sclabels .pl .bx{display:inline-block;padding:1px 5px;border-radius:3px;border:1px solid #0f172a;font:600 12px/16px system-ui,sans-serif;background:#fff;color:#0f172a;margin-bottom:9px}
#sclabels .pl.on .bx{background:#f97316;color:#fff}#sclabels .pl .bx u{text-decoration:none;cursor:pointer;margin-left:5px;color:#64748b}
#sclabels .pl::after{content:"";position:absolute;left:50%;bottom:0;width:7px;height:7px;margin-left:-4px;border-radius:50%;background:#0f172a;border:1.5px solid #fff}
#sclabels .pp{position:absolute;transform:translate(-50%,-50%);width:18px;height:18px;border-radius:50%;font:700 10.5px/18px system-ui,sans-serif;text-align:center;color:#fff;border:1.5px solid #fff;pointer-events:none}
#sclabels .pp.s{background:#ea580c}#sclabels .pp.r{background:#2563eb}
`;
document.head.append(css);

/* ───── 상태 ───── */
const M = [null, null];           // 0 기준, 1 스캔: {name, nt, nv, pos, nrm, idx, u8, lo, hi, gl:{...}}
let X = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];   // 스캔 → 기준 (행 우선 3×4)
const XH = [];                    // 되돌리기 쌓기
let XLAST = null;                 // 마지막 정렬 결과 {kind, rms, frac, it}
let DEV = null, DEVX = null, DEVST = null;   // 편차(스캔 꼭짓점마다), 계산 때 변환, 통계
const G = { min: -0.5, max: 0.5, steps: 0, out: 'end', sym: true, maxd: 0, glo: -1, ghi: 1 };   // 막대 설정(최소·최대·단계·범위 밖·대칭·짝 찾기 한계) + 게이지 눈금 범위
let REFVIS = 1, SCANVIS = 1, DEVVIS = 1;   // DEVVIS: 편차 색 보이기
let BARVIS = true;                // 편차 막대 창 보이기 (× 로 닫고, 편차 단추·트리 편차 줄로 다시 엶)
let SEL = null;                   // 트리·3D 에서 고른 것: 'doc' 'ref' 'scan' 'dev' 'align' 'pairs' 'pair:i' 'probes' 'probe:i'
const CLOSED = {};                // 트리 접힘      // 기준: 1 보임 2 반투명 0 숨김 / 스캔: 1 보임 0 숨김
let TOOL = null;                  // null | 'probe' | 'pairs'
const PROBES = [];                // {p:[x,y,z] 기준 좌표, pl 스캔 원래 좌표, d, tri}
const PAIRS = [];                 // {s:[원래 스캔 xyz], sw:[지금 기준 좌표], r:[xyz]}
let PAIRNEXT = 's';
let view = null, cv = null, gl = null, started = false, PROG = null;
const CAM = { tx: 0, ty: 0, tz: 0, dist: 300, yaw: -0.8, pitch: 0.55, fov: 30 * Math.PI / 180 };
try { const s = JSON.parse(localStorage.getItem(LSKEY) || '{}'); ['steps', 'out', 'sym', 'maxd'].forEach(k => { if (s[k] != null) G[k] = s[k]; }); } catch (e) { }
const saveLS = () => { try { localStorage.setItem(LSKEY, JSON.stringify({ steps: G.steps, out: G.out, sym: G.sym, maxd: G.maxd })); } catch (e) { } };

/* ───── 계산 일꾼 ───── */
let WK = null, WSEQ = 0, CALC = null; const WCB = new Map();
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('script ' + src)); document.head.append(s); }); }
function wasmUrl() { return new URL(BASE + 'devcalc.wasm' + VERQ, location.href).href; }
function fallback() {
  if (WK) { try { WK.terminate(); } catch (e) { } WK = null; }
  return (window.SWScanCalc ? Promise.resolve() : loadScript(BASE + 'scan_worker.js' + VERQ)).then(() => window.SWScanCalc.loadCalc(wasmUrl())).then(c => { CALC = c; });
}
function calcInit() {
  if (calcInit.p) return calcInit.p;
  calcInit.p = new Promise(res => {
    let done = false; const fin = ok => { if (done) return; done = true; if (ok) res(); else fallback().then(res, e => { calcInit.p = null; tell(T('계산 모듈을 읽지 못했습니다: ', 'Could not load the calculation module: ') + e.message); res(); }); };
    try {
      if (typeof Worker !== 'function' || localStorage.getItem('swcad.noworker') === '1') return fin(false);
      WK = new Worker(BASE + 'scan_worker.js' + VERQ);
      WK.onmessage = e => { const m = e.data || {}; const f = WCB.get(m.id); if (f) { WCB.delete(m.id); f(m); } };
      WK.onerror = () => fin(false);
      wcall('init', { url: wasmUrl() }).then(r => fin(r && r.ok));
      setTimeout(() => fin(false), 15000);
    } catch (e) { fin(false); }
  });
  return calcInit.p;
}
function wcall(op, a, tr) { return new Promise(res => { const id = ++WSEQ; WCB.set(id, res); WK.postMessage(Object.assign({ id, op }, a || {}), tr || []); }); }
async function call(op, a) {
  await calcInit();
  if (CALC) { try {
    switch (op) { case 'load': return CALC.load(a.slot, new Uint8Array(a.buf)); case 'clear': return CALC.clear(a.slot); case 'dev': return CALC.dev(a.maxd); case 'pairs': return CALC.pairs(a.list); case 'icp': return CALC.icp(a); case 'rough': return CALC.rough(); case 'setx': return CALC.setx(a.x); case 'getx': return CALC.getx(); case 'pick': return CALC.pick(a.slot, a.o, a.d); case 'pdev': return CALC.pdev(a.p); }
  } catch (e) { return { ok: false, error: e.message }; } }
  if (!WK) return { ok: false, error: 'no-calc' };
  return wcall(op, a, a && a.buf ? [a.buf] : []);
}
let busyN = 0;
function busy(on, msg) { const b = $id('scbusy'); busyN = Math.max(0, busyN + (on ? 1 : -1)); if (!b) return; if (on && msg) b.textContent = msg; b.style.display = busyN > 0 ? 'block' : 'none'; }
const tick = () => new Promise(r => setTimeout(r, 30));

/* ───── 들어오기·나가기 ───── */
function enter() {
  hookState(); markBars();
  const vw = $id('view'); if (vw) vw.classList.add('scmode');
  const dn = $id('docname'); if (dn) dn.textContent = WB.scan.doc;
  if (started) { if (view) view.hidden = false; document.querySelectorAll('.scw').forEach(d => { d.hidden = !WINS[d.dataset.w].open; }); resize(); draw(); return; }
  started = true;
  const host = $id('view') || document.body;
  view = document.createElement('div'); view.id = 'scview';
  view.innerHTML = '<canvas id="sccan"></canvas><div id="sclabels"></div><div id="sctree"></div><div id="sctask"></div><div id="scempty"></div>'
    + '<div id="scbar"></div><div id="schint"></div><div id="scbusy"></div>';
  host.append(view);
  cv = $id('sccan');
  initGL(); bindInput(); buildBar(); refreshUI(); resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (S.wb === 'scan') { resize(); draw(); } }).observe(view);
  calcInit();
}
function leave() { const vw = $id('view'); if (vw) vw.classList.remove('scmode'); if (view) view.hidden = true; document.querySelectorAll('.scw').forEach(d => { d.hidden = true; }); }
addEventListener('sw-lang', () => { if (started) { refreshUI(); buildBar(); Object.keys(WINS).forEach(k => { if (WINS[k].open) buildWin(k); }); if (S.wb === 'scan') markBars(); } });

/* ───── WebGL2 그리기 ───── */
const VS = `#version 300 es
in vec3 aP; in vec3 aN; in float aV;
uniform mat4 uPV; uniform mat4 uM; uniform mat4 uV;
out vec3 vN; out float vVal; out vec3 vE;
void main(){ vec4 w = uM*vec4(aP,1.0); gl_Position = uPV*w; vN = mat3(uV)*mat3(uM)*aN; vVal = aV; vE = (uV*w).xyz; }`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in float vVal; in vec3 vE;
uniform int uMode; uniform int uFlat; uniform vec3 uCol; uniform float uA; uniform float uMin; uniform float uMax; uniform int uSteps; uniform int uOut; uniform float uSel;
out vec4 o;
vec3 hue(float t){ float h = (1.0-clamp(t,0.0,1.0))*0.6666667; vec3 k = clamp(abs(mod(h*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0); return k; }
void main(){
  vec3 n = uFlat==1 ? normalize(cross(dFdx(vE), dFdy(vE))) : normalize(vN);
  if (uFlat==0 && !gl_FrontFacing) n = -n;
  vec3 L = normalize(-vE);
  float df = abs(dot(n, L));
  vec3 c = uCol;
  if (uMode==1){
    if (vVal > 1e29) c = vec3(0.62,0.64,0.67);
    else {
      float t = (vVal-uMin)/max(uMax-uMin,1e-12);
      if (t < 0.0 || t > 1.0) { c = uOut==1 ? vec3(0.62,0.64,0.67) : (t < 0.0 ? hue(0.0)*0.62 : hue(1.0)*0.62); }
      else { if (uSteps>1){ t = (floor(min(t,0.99999)*float(uSteps))+0.5)/float(uSteps); } c = hue(t); }
    }
  }
  float sp = pow(max(dot(reflect(-L,n), L),0.0), 28.0)*0.18;
  c = mix(c, vec3(0.98,0.45,0.09), uSel);
  vec3 col = c*(0.32+0.68*df) + vec3(sp);
  o = vec4(col, uA);
}`;
let LOC = {};
function initGL() {
  gl = cv.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, alpha: true });
  if (!gl) { const e = $id('scempty'); if (e) e.innerHTML = '<b>' + T('이 브라우저는 WebGL2 를 쓸 수 없어 3D Scan 화면을 그릴 수 없습니다.', 'This browser has no WebGL2, so the 3D Scan view cannot be drawn.') + '</b>'; return; }
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  PROG = gl.createProgram(); gl.attachShader(PROG, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(PROG, sh(gl.FRAGMENT_SHADER, FS)); gl.bindAttribLocation(PROG, 0, 'aP'); gl.bindAttribLocation(PROG, 1, 'aN'); gl.bindAttribLocation(PROG, 2, 'aV'); gl.linkProgram(PROG);
  if (!gl.getProgramParameter(PROG, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(PROG));
  ['uPV', 'uM', 'uV', 'uMode', 'uFlat', 'uCol', 'uA', 'uMin', 'uMax', 'uSteps', 'uOut', 'uSel'].forEach(k => { LOC[k] = gl.getUniformLocation(PROG, k); });
}
function upload(slot) {
  const m = M[slot]; if (!gl || !m) return;
  if (m.gl) { m.gl.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(m.gl.vao); }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const mk = (data, loc, n) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); return b; };
  const bp = mk(m.pos, 0, 3), bn = mk(m.nrm, 1, 3);
  const bv = mk(new Float32Array(m.nv), 2, 1);
  const bi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  m.gl = { vao, bufs: [bp, bn, bv, bi], bv };
}
function uploadDev() {
  const m = M[1]; if (!gl || !m || !m.gl) return;
  const v = new Float32Array(m.nv); if (DEV && DEV.length === m.nv) for (let i = 0; i < m.nv; i++) { const d = DEV[i]; v[i] = isFinite(d) ? d : 1e30; }
  gl.bindBuffer(gl.ARRAY_BUFFER, m.gl.bv); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
}
/* 4×4 (열 우선) */
const m4 = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  persp(f, asp, n, fa) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (fa + n) / (n - fa); o[11] = -1; o[14] = 2 * fa * n / (n - fa); return o; },
  look(e, c, u) { const z = nrm3(sub3(e, c)), x = nrm3(cross3(u, z)), y = cross3(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot3(x, e), -dot3(y, e), -dot3(z, e), 1]); },
  ofX(x) { return new Float32Array([x[0], x[4], x[8], 0, x[1], x[5], x[9], 0, x[2], x[6], x[10], 0, x[3], x[7], x[11], 1]); },
  I: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
};
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function mul3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function nrm3(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function xp(x, p) { return [x[0] * p[0] + x[1] * p[1] + x[2] * p[2] + x[3], x[4] * p[0] + x[5] * p[1] + x[6] * p[2] + x[7], x[8] * p[0] + x[9] * p[1] + x[10] * p[2] + x[11]]; }
function camEye() { const c = Math.cos(CAM.pitch); return [CAM.tx + CAM.dist * c * Math.cos(CAM.yaw), CAM.ty + CAM.dist * c * Math.sin(CAM.yaw), CAM.tz + CAM.dist * Math.sin(CAM.pitch)]; }
function camUp() { return Math.cos(CAM.pitch) >= 0 ? [0, 0, 1] : [0, 0, -1]; }
let MAT = null;
function matrices() {
  const w = cv.clientWidth || 1, h = cv.clientHeight || 1, R = sceneR();
  const V = m4.look(camEye(), [CAM.tx, CAM.ty, CAM.tz], camUp());
  const n = Math.max(CAM.dist - R * 3, CAM.dist * 0.002, 1e-3), f = CAM.dist + R * 3 + 1;
  const P = m4.persp(CAM.fov, w / h, n, f);
  MAT = { V, P, PV: m4.mul(P, V), w, h }; return MAT;
}
function resize() { if (!cv) return; const d = Math.min(devicePixelRatio || 1, 2); const w = Math.max(1, Math.round(cv.clientWidth * d)), h = Math.max(1, Math.round(cv.clientHeight * d)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } layoutBar(); }
let rafQ = false;
function draw() { if (rafQ) return; rafQ = true; requestAnimationFrame(() => { rafQ = false; drawNow(); }); }
function drawNow() {
  if (!gl || !view || view.hidden) return;
  resize(); const { V, PV } = matrices();
  gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.useProgram(PROG); gl.uniformMatrix4fv(LOC.uPV, false, PV); gl.uniformMatrix4fv(LOC.uV, false, V);
  gl.uniform1f(LOC.uMin, G.min); gl.uniform1f(LOC.uMax, G.max); gl.uniform1i(LOC.uSteps, G.steps | 0); gl.uniform1i(LOC.uOut, G.out === 'gray' ? 1 : 0);
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
  const one = (slot, alpha) => {
    const m = M[slot]; if (!m || !m.gl) return;
    gl.uniformMatrix4fv(LOC.uM, false, slot === 1 ? m4.ofX(X) : m4.I);
    const devOn = slot === 1 && DEVVIS && DEV && DEV.length === m.nv;
    gl.uniform1f(LOC.uSel, (slot === 0 && SEL === 'ref') || (slot === 1 && (SEL === 'scan' || (SEL === 'dev' && !devOn))) ? 0.32 : 0);
    gl.uniform1i(LOC.uMode, devOn ? 1 : 0); gl.uniform1i(LOC.uFlat, slot === 0 ? 1 : 0);
    gl.uniform3fv(LOC.uCol, slot === 0 ? [0.72, 0.76, 0.82] : [0.93, 0.78, 0.55]); gl.uniform1f(LOC.uA, alpha);
    gl.bindVertexArray(m.gl.vao); gl.drawElements(gl.TRIANGLES, m.idx.length, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  };
  // 반투명은 뒤에 (깊이 쓰기 끄고 섞기)
  const pairT = TOOL === 'pairs';
  const refA = REFVIS === 2 || (pairT && REFVIS) ? 0.38 : 1, scA = pairT && PAIRNEXT === 'r' ? 0.38 : 1;
  const list = [];
  if (REFVIS && M[0]) list.push([0, refA]);
  if (SCANVIS && M[1]) list.push([1, scA]);
  list.filter(x => x[1] >= 1).forEach(x => one(x[0], 1));
  const tr = list.filter(x => x[1] < 1);
  if (tr.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); tr.forEach(x => one(x[0], x[1])); gl.depthMask(true); gl.disable(gl.BLEND); }
  placeLabels();
}
function sceneBox() {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const add = (a, b, x) => { for (let i = 0; i < 8; i++) { let p = [(i & 1 ? b : a)[0], (i & 2 ? b : a)[1], (i & 4 ? b : a)[2]]; if (x) p = xp(x, p); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } } };
  if (M[0]) add(M[0].lo, M[0].hi); if (M[1]) add(M[1].lo, M[1].hi, X);
  if (!isFinite(lo[0])) return { lo: [-50, -50, -50], hi: [50, 50, 50] };
  return { lo, hi };
}
function sceneR() { const b = sceneBox(); return Math.max(1e-3, Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2); }
function fit() { const b = sceneBox(), R = sceneR(); CAM.tx = (b.lo[0] + b.hi[0]) / 2; CAM.ty = (b.lo[1] + b.hi[1]) / 2; CAM.tz = (b.lo[2] + b.hi[2]) / 2; CAM.dist = R / Math.sin(CAM.fov / 2) * 1.1; draw(); }
function viewPreset(k) {
  const P = { view_iso: [-0.8, 0.55], view_front: [-Math.PI / 2, 0], view_top: [-Math.PI / 2, Math.PI / 2 - 1e-4], view_right: [0, 0] }[k];
  if (P) { CAM.yaw = P[0]; CAM.pitch = P[1]; } fit();
}

/* ───── 마우스·손가락 ───── */
function rayAt(cx, cy) {
  const r = cv.getBoundingClientRect(); const x = (cx - r.left) / r.width * 2 - 1, y = 1 - (cy - r.top) / r.height * 2;
  const { V, P } = MAT || matrices();
  const inv = inv4(m4.mul(P, V)); if (!inv) return null;
  const un = (z) => { const v = [x, y, z, 1]; const o = [0, 0, 0, 0]; for (let rr = 0; rr < 4; rr++) for (let k = 0; k < 4; k++) o[rr] += inv[k * 4 + rr] * v[k]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
  const a = un(-1), b = un(1); return { o: a, d: nrm3(sub3(b, a)) };
}
function inv4(m) {
  const a = Array.from(m), o = new Array(16); const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!det) return null; det = 1 / det;
  o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return o;
}
function project(p) { const { PV, w, h } = MAT || matrices(); const v = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) v[r] = PV[r] * p[0] + PV[4 + r] * p[1] + PV[8 + r] * p[2] + PV[12 + r]; if (v[3] <= 0) return null; return [(v[0] / v[3] + 1) / 2 * w, (1 - v[1] / v[3]) / 2 * h]; }
function bindInput() {
  let drag = null; const pts = new Map();
  view.addEventListener('contextmenu', e => { if (e.target === cv) e.preventDefault(); });
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    drag = { b: e.button, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, touch: e.pointerType === 'touch', shift: e.shiftKey };
    if (pts.size === 2) { const a = [...pts.values()]; drag.pinch = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); drag.mid = [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2]; }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return; if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) drag.moved = true;
    if (pts.size >= 2 && drag.pinch) { const a = [...pts.values()]; const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); CAM.dist *= drag.pinch / Math.max(d, 1); drag.pinch = d; const mid = [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2]; pan(mid[0] - drag.mid[0], mid[1] - drag.mid[1]); drag.mid = mid; draw(); return; }
    const rot = drag.touch ? true : (drag.b === 2 && !e.shiftKey);
    const pn = !drag.touch && (drag.b === 1 || (drag.b === 2 && e.shiftKey));
    if (rot && drag.moved) { CAM.yaw -= dx * 0.008; CAM.pitch = Math.max(-1.55, Math.min(1.55, CAM.pitch + dy * 0.008)); draw(); }
    else if (pn && drag.moved) { pan(dx, dy); draw(); }
  });
  const up = e => { pts.delete(e.pointerId); if (!drag) return; const d = drag; if (pts.size === 0) drag = null; if (!d.moved && (d.b === 0 || d.touch) && !d.pinch) clickAt(e.clientX, e.clientY);
    else if (!d.moved && d.b === 2 && !d.touch) nodeMenu(SEL || 'doc', e.clientX, e.clientY); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { pts.delete(e.pointerId); drag = null; });
  cv.addEventListener('wheel', e => { e.preventDefault(); const f = Math.exp(e.deltaY * 0.0012); zoomAt(e.clientX, e.clientY, f); }, { passive: false });
  addEventListener('keydown', e => { if (S.wb !== 'scan' || !view || view.hidden) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    if (e.key === 'Escape' && TOOL) { e.preventDefault(); e.stopPropagation(); setTool(null); return; }
    if (e.key === 'Escape' && SEL) { e.preventDefault(); e.stopPropagation(); select(null); return; }
    if (e.key === ' ' && !e.ctrlKey && SEL) { if (e.shiftKey) { REFVIS = 1; SCANVIS = 1; DEVVIS = 1; refreshUI(); draw(); markBars(); } else toggleHide(SEL); e.preventDefault(); e.stopPropagation(); return; }
    if (e.key === ' ' && e.shiftKey) { REFVIS = 1; SCANVIS = 1; DEVVIS = 1; refreshUI(); draw(); markBars(); e.preventDefault(); e.stopPropagation(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && SEL && delNode(SEL)) { e.preventDefault(); e.stopPropagation(); } }, true);
  // 파일 끌어다 놓기: STL 하나면 빈 칸(기준 먼저)으로, 둘이면 첫째 기준·둘째 스캔
  addEventListener('dragover', e => { if (S.wb !== 'scan') return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('drop', e => { if (S.wb !== 'scan') return; const fs = [...(e.dataTransfer && e.dataTransfer.files || [])].filter(f => /\.stl$/i.test(f.name)); if (!fs.length) return; e.preventDefault(); e.stopImmediatePropagation();
    (async () => { if (fs.length >= 2) { await loadFile(0, fs[0]); await loadFile(1, fs[1]); } else await loadFile(M[0] ? 1 : 0, fs[0]); })(); }, true);
}
function pan(dx, dy) { const { V } = MAT || matrices(); const s = CAM.dist * Math.tan(CAM.fov / 2) * 2 / (cv.clientHeight || 1); const x = [V[0], V[4], V[8]], y = [V[1], V[5], V[9]]; const d = add3(mul3(x, -dx * s), mul3(y, dy * s)); CAM.tx += d[0]; CAM.ty += d[1]; CAM.tz += d[2]; }
function zoomAt(cx, cy, f) { const r = cv.getBoundingClientRect(); const ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2; pan(-ox, -oy); CAM.dist *= f; pan(ox, oy); draw(); }

/* ───── 찍기 ───── */
async function pickSlot(slot, cx, cy) { const r = rayAt(cx, cy); if (!r || !M[slot]) return null; const h = await call('pick', { slot, o: r.o, d: r.d }); return h && h.ok && h.hit ? h : null; }
async function clickAt(cx, cy) {
  if (TOOL === 'probe') {
    if (!M[1]) return tell(T('먼저 스캔 모델을 여십시오', 'Open a scan model first'));
    const h = await pickSlot(1, cx, cy); if (!h) return;
    let d = NaN;
    if (DEV && DEV.length === M[1].nv) { const t = h.tri * 3, I = M[1].idx, u = h.uv[0], v = h.uv[1]; const a = DEV[I[t]], b = DEV[I[t + 1]], c = DEV[I[t + 2]]; d = (1 - u - v) * a + u * b + v * c; }
    if (!isFinite(d) && M[0]) { const r = await call('pdev', { p: h.p }); d = r.d; }
    PROBES.push({ p: h.p, pl: h.pl, d, tri: h.tri }); SEL = 'probe:' + (PROBES.length - 1); refreshUI(); draw();
    tell(T('편차 ', 'Deviation ') + sg(d) + ' mm  (' + h.p.map(v => fx(v, 2)).join(', ') + ')');
    return;
  }
  if (TOOL === 'pairs') {
    const slot = PAIRNEXT === 's' ? 1 : 0; const h = await pickSlot(slot, cx, cy);
    if (!h) return tell(slot ? T('스캔 모델 위를 찍으십시오', 'Click on the scan model') : T('기준 모델 위를 찍으십시오', 'Click on the reference model'));
    if (slot === 1) { PAIRS.push({ s: h.pl, sw: h.p, r: null }); PAIRNEXT = 'r'; }
    else { const p = PAIRS[PAIRS.length - 1]; if (p && !p.r) p.r = h.p; else PAIRS.push({ s: null, sw: null, r: h.p }); PAIRNEXT = 's'; }
    pairTask(); buildWin('align'); draw(); return;
  }
  // 도구가 없으면 CAD 본체처럼 왼쪽 = 고르기 (앞에 있는 모델)
  const hs = [];
  for (const k of [0, 1]) { if (!M[k] || (k === 0 ? !REFVIS : !SCANVIS)) continue; const h = await pickSlot(k, cx, cy); if (h) hs.push([h.t, k]); }
  hs.sort((a, b) => a[0] - b[0]);
  select(hs.length ? (hs[0][1] ? (DEV && DEVVIS ? 'dev' : 'scan') : 'ref') : null);
}
function setTool(t) {
  TOOL = t; if (t === 'pairs') { PAIRNEXT = (PAIRS.length && !PAIRS[PAIRS.length - 1].r) ? 'r' : 's'; }
  pairTask(); if (S.wb === 'scan') markBars(); refreshUI(); draw();
}
function pairTask() {
  const tk = $id('sctask'); if (!tk) return;
  if (TOOL === 'pairs') { const n = PAIRS.filter(p => p.s && p.r).length + 1; tk.style.display = 'block'; tk.textContent = PAIRNEXT === 's' ? T(n + '번 점: 스캔(주황) 위를 찍으십시오 · Esc 끝', 'Pair ' + n + ': click on the SCAN (orange) · Esc to stop') : T(n + '번 점: 기준(회색) 위 같은 자리를 찍으십시오', 'Pair ' + n + ': click the same spot on the REFERENCE (gray)'); }
  else if (TOOL === 'probe') { tk.style.display = 'block'; tk.textContent = T('스캔 위를 찍으면 그 자리 편차가 나옵니다 · Esc 끝', 'Click on the scan to show the deviation there · Esc to stop'); }
  else tk.style.display = 'none';
}
function placeLabels() {
  const host = $id('sclabels'); if (!host) return; if (!MAT) return;
  let h = '';
  PROBES.forEach((q, i) => { const p = M[1] && q.pl ? xp(X, q.pl) : q.p; const s = project(p); if (!s) return; const c = devColor(q.d);
    h += '<div class="pl' + (SEL === 'probe:' + i ? ' on' : '') + '" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px"><span class="bx" style="border-color:' + c + ';box-shadow:inset 4px 0 0 ' + c + '">' + (i + 1) + ': ' + sg(q.d) + '<u data-del="' + i + '">×</u></span></div>'; });
  PAIRS.forEach((q, i) => { if (q.s && M[1]) { const s = project(xp(X, q.s)); if (s) h += '<div class="pp s" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px">' + (i + 1) + '</div>'; }
    if (q.r) { const s = project(q.r); if (s) h += '<div class="pp r" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px">' + (i + 1) + '</div>'; } });
  host.innerHTML = h;
  host.querySelectorAll('[data-del]').forEach(u => { u.onclick = e => { e.stopPropagation(); PROBES.splice(+u.dataset.del, 1); SEL = null; refreshUI(); draw(); }; });
}
function hueRGB(t) { const h = (1 - Math.max(0, Math.min(1, t))) * 0.6666667; const k = n => Math.max(0, Math.min(1, Math.abs(((h * 6 + n) % 6) - 3) - 1)); return [k(0), k(4), k(2)]; }
function devRGB(d) {
  if (!isFinite(d)) return [0.62, 0.64, 0.67];
  let t = (d - G.min) / Math.max(G.max - G.min, 1e-12);
  if (t < 0 || t > 1) { if (G.out === 'gray') return [0.62, 0.64, 0.67]; return hueRGB(t < 0 ? 0 : 1).map(v => v * 0.62); }
  if (G.steps > 1) t = (Math.floor(Math.min(t, 0.99999) * G.steps) + 0.5) / G.steps;
  return hueRGB(t);
}
function devColor(d) { const c = devRGB(d); return 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')'; }

/* ───── 파일 ───── */
async function openStl(slot) {
  let f = null;
  try { f = window.SW && SW.pickFile ? await SW.pickFile('.stl,.STL') : await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.stl'; i.onchange = () => { const x = i.files[0]; if (!x) return res(null); x.arrayBuffer().then(b => res({ name: x.name, u8: new Uint8Array(b) })); }; i.click(); }); } catch (e) { f = null; }
  if (!f) return;
  if (!/\.stl$/i.test(f.name)) tell(T('STL 파일이 아닌 것 같습니다. 읽어 봅니다: ', 'This may not be an STL file. Trying: ') + f.name);
  await loadBytes(slot, f.name, f.u8);
}
async function loadFile(slot, file) { const b = new Uint8Array(await file.arrayBuffer()); await loadBytes(slot, file.name, b); }
async function loadBytes(slot, name, u8) {
  if (S.wb !== 'scan') setWB('scan');
  busy(true, (slot ? T('스캔 모델', 'Scan model') : T('기준 모델', 'Reference model')) + T(' 읽는 중… ', ' loading… ') + name);
  await tick();
  try {
    const keep = u8.slice();
    const r = await call('load', { slot, buf: u8.slice().buffer });
    if (!r || !r.ok) { tell(T('STL 을 읽지 못했습니다: ', 'Could not read the STL: ') + name + (r && r.error ? ' (' + r.error + ')' : '')); return false; }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < r.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = r.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    if (M[slot] && M[slot].gl && gl) { M[slot].gl.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(M[slot].gl.vao); }
    M[slot] = { name, nt: r.nt, nv: r.nv, pos: r.pos, nrm: r.nrm, idx: r.idx, u8: keep, lo, hi };
    if (slot === 1) { X = r.x; XH.length = 0; XLAST = null; PAIRS.length = 0; }
    DEV = null; DEVST = null; PROBES.length = 0;
    upload(slot); if (slot === 1) uploadDev();
    WB.scan.doc = 'ScanCompare1' + (M[0] ? ' · ' + M[0].name : '');
    const dn = $id('docname'); if (dn && S.wb === 'scan') dn.textContent = WB.scan.doc;
    fit(); refreshUI();
    tell((slot ? T('스캔', 'Scan') : T('기준', 'Reference')) + ': ' + name + ' — ' + r.nt.toLocaleString() + T(' 삼각형', ' triangles'));
    if (M[0] && M[1]) suggestNext();
    return true;
  } finally { busy(false); }
}
function suggestNext() { tell(T('두 모델이 다 열렸습니다. 정렬(자동 대략 맞춤 → Best-fit) 뒤 편차 계산을 누르십시오', 'Both models are open. Align (Auto Rough → Best-fit), then Compute Deviation')); }
async function swap() {
  if (!M[0] && !M[1]) return;
  const a = M[0], b = M[1];
  busy(true, T('기준과 스캔을 바꾸는 중…', 'Swapping reference and scan…'));
  try {
    for (const k of [0, 1]) { if (M[k] && M[k].gl && gl) { M[k].gl.bufs.forEach(x => gl.deleteBuffer(x)); gl.deleteVertexArray(M[k].gl.vao); } M[k] = null; await call('clear', { slot: k }); }
    if (b) await loadBytes(0, b.name, b.u8); if (a) await loadBytes(1, a.name, a.u8);
  } finally { busy(false); }
}
/* 지금 CAD 문서의 형상을 기준으로 (엔진 robot op mesh 창구를 빌림 — STL b64) */
let cadWait = null;
function fromCad() {
  if (!(window.SW && SW.send)) return tell(T('CAD 엔진이 아직 준비되지 않았습니다', 'The CAD engine is not ready yet'));
  const o = window.nativeRobotMesh;
  if (!fromCad.hooked) { fromCad.hooked = true; window.nativeRobotMesh = m => { if (cadWait) { const w = cadWait; cadWait = null; clearTimeout(w.t); w.f(m); return; } return (o0 => o0 && o0(m))(fromCad.orig); }; fromCad.orig = o; }
  busy(true, T('CAD 모델을 가져오는 중…', 'Fetching the CAD model…'));
  cadWait = { f: m => { busy(false); const b = m && (typeof m === 'string' ? m : m.b64 || m.stl); if (!b || (m && m.err)) return tell(T('지금 CAD 문서에 가져올 형상이 없습니다', 'The current CAD document has no geometry to use'));
    const u8 = Uint8Array.from(atob(b), c => c.charCodeAt(0)); loadBytes(0, (m && m.name ? m.name.replace(/\.stl$/i, '') : 'CAD') + '.stl', u8); },
    t: setTimeout(() => { if (cadWait) { cadWait = null; busy(false); tell(T('CAD 엔진이 답하지 않았습니다', 'The CAD engine did not answer')); } }, 8000) };
  try { SW.send({ t: 'robot', op: 'mesh' }); } catch (e) { clearTimeout(cadWait.t); cadWait = null; busy(false); }
}

/* ───── 정렬 ───── */
function pushX() { XH.push(X.slice()); if (XH.length > 50) XH.shift(); }
async function afterX(r, kind) {
  if (r && r.x) X = r.x;
  XLAST = r ? { kind, rms: r.rms, frac: r.frac, it: r.it, res: r.res } : null;
  PAIRS.forEach(p => { if (p.s) p.sw = xp(X, p.s); });
  if (DEV) await computeDev(false); else { refreshUI(); draw(); }
  buildWin('align');
}
const need2 = () => { if (M[0] && M[1]) return true; tell(T('기준 모델과 스캔 모델을 둘 다 여십시오', 'Open both the reference and the scan model')); return false; };
async function doRough() { if (!need2()) return; pushX(); busy(true, T('자동 대략 맞춤 중…', 'Auto rough alignment…')); try { const r = await call('rough'); if (!r.ok) { XH.pop(); return tell(T('대략 맞춤 실패', 'Rough alignment failed')); } await afterX(r, 'rough'); tell(T('자동 대략 맞춤 RMS ', 'Auto rough alignment RMS ') + fx(r.rms, 4) + ' mm'); } finally { busy(false); } }
function icpOpt() { return { iters: num(G.icpIt, 50) | 0, nsamp: num(G.icpN, 30000) | 0, keep: Math.max(0.1, Math.min(1, num(G.icpKeep, 90) / 100)), maxd: Math.max(0, num(G.icpMax, 0)) }; }
async function doBest() { if (!need2()) return; pushX(); busy(true, T('Best-fit 정렬 중…', 'Best-fit alignment…')); try { const r = await call('icp', icpOpt()); if (!r.ok) { XH.pop(); return tell(T('Best-fit 실패 — 먼저 대략 맞춰 주십시오', 'Best-fit failed — rough-align first')); } await afterX(r, 'best'); tell('Best-fit RMS ' + fx(r.rms, 4) + ' mm · ' + T('쓴 점 ', 'used ') + Math.round(r.frac * 100) + '% · ' + r.it + T('회', ' iterations')); } finally { busy(false); } }
async function doPairs() {
  const ok = PAIRS.filter(p => p.s && p.r); if (!need2()) return; if (ok.length < 3) return tell(T('점 쌍이 3개 이상 있어야 합니다', 'At least 3 point pairs are needed'));
  pushX(); const r = await call('pairs', { list: ok.map(p => [...p.s, ...p.r]) }); if (!r.ok) { XH.pop(); return tell(T('점 쌍 맞춤 실패 (점이 한 줄에 있지 않은지 보십시오)', 'Point-pair alignment failed (are the points collinear?)')); }
  ok.forEach((p, i) => { p.e = r.res[i]; });
  await afterX(r, 'pairs'); tell(T('점 쌍 맞춤 RMS ', 'Point-pair alignment RMS ') + fx(r.rms, 4) + ' mm');
  if (G.pairBest) await doBest();
}
async function undoX() { if (!XH.length) return tell(T('되돌릴 정렬이 없습니다', 'No alignment to undo')); const x = XH.pop(); const r = await call('setx', { x }); await afterX({ x: r.x, rms: NaN }, 'undo'); XLAST = null; buildWin('align'); tell(T('정렬을 한 단계 되돌렸습니다', 'Alignment step undone')); }
async function resetX() { if (!M[1]) return; pushX(); const r = await call('setx', { x: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] }); await afterX({ x: r.x, rms: NaN }, 'reset'); XLAST = null; buildWin('align'); }
function eulerXYZ(x) { // R = Rz·Ry·Rx 로 보고 (rx, ry, rz) 도
  const r20 = x[8], ry = Math.asin(-Math.max(-1, Math.min(1, r20))); let rx, rz;
  if (Math.abs(r20) < 0.99999) { rx = Math.atan2(x[9], x[10]); rz = Math.atan2(x[4], x[0]); } else { rx = 0; rz = Math.atan2(-x[1], x[5]); }
  return [rx, ry, rz].map(v => v * 180 / Math.PI);
}

/* ───── 편차 ───── */
async function computeDev(user) {
  if (!need2()) return;
  busy(true, T('편차 계산 중… (스캔 점 ', 'Computing deviation… (scan points ') + M[1].nv.toLocaleString() + ')');
  await tick();
  try {
    const r = await call('dev', { maxd: G.maxd });
    if (!r || !r.ok) return tell(T('편차 계산 실패', 'Deviation failed'));
    DEV = r.dev; DEVX = X.slice(); stats();
    if (user || !G.init) { autoRange(); G.init = true; }
    if (user && REFVIS === 1) { REFVIS = 0; if (S.wb === 'scan') markBars(); }   // 기준이 스캔과 겹쳐 색을 가리므로(안쪽 −편차 자리) 편차를 보일 때는 기준을 숨김 — 기준 보기 단추로 다시 켬
    uploadDev(); buildBar(); refreshUI(); draw();
    if (user) tell(T('편차: 평균 ', 'Deviation: mean ') + sg(DEVST.mean) + ' · RMS ' + fx(DEVST.rms) + ' · ' + T('최대 ', 'max ') + sg(DEVST.max) + ' / ' + sg(DEVST.min) + ' mm');
  } finally { busy(false); }
}
function stats() {
  let n = 0, s = 0, s2 = 0, mn = Infinity, mx = -Infinity, nan = 0;
  for (let i = 0; i < DEV.length; i++) { const d = DEV[i]; if (!isFinite(d)) { nan++; continue; } n++; s += d; s2 += d * d; if (d < mn) mn = d; if (d > mx) mx = d; }
  const mean = n ? s / n : NaN; const sd = n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : NaN;
  const ab = []; const st = Math.max(1, Math.floor(n / 20000)); for (let i = 0; i < DEV.length; i += st) { const d = DEV[i]; if (isFinite(d)) ab.push(Math.abs(d)); } ab.sort((a, b) => a - b);
  const q = f => ab.length ? ab[Math.min(ab.length - 1, Math.floor(ab.length * f))] : NaN;
  DEVST = { n, nan, mean, sd, rms: n ? Math.sqrt(s2 / n) : NaN, min: mn, max: mx, p95: q(0.95), p99: q(0.99) };
}
function nice(v) { if (!(v > 0)) return 0.1; const e = Math.pow(10, Math.floor(Math.log10(v))); const f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; }
function autoRange() {
  if (!DEVST) return; const a = nice(DEVST.p99 || Math.max(Math.abs(DEVST.min), Math.abs(DEVST.max)));
  G.max = a; G.min = -a; G.sym = true; gaugeRange();
}
function gaugeRange() { // 막대 눈금 범위: 데이터 끝과 지금 최소·최대를 다 담는 대칭 범위
  const a = Math.max(Math.abs(G.min), Math.abs(G.max), DEVST ? Math.max(Math.abs(DEVST.min), Math.abs(DEVST.max)) : 0, 1e-3);
  const g = nice(a * 1.02); G.glo = -g; G.ghi = g;
}
function inRangePct() { if (!DEV || !DEVST || !DEVST.n) return NaN; let k = 0; for (let i = 0; i < DEV.length; i++) { const d = DEV[i]; if (d >= G.min && d <= G.max) k++; } return k / DEVST.n * 100; }

/* ───── 레인보우 막대(게이지) ───── */
function buildBar() {
  const b = $id('scbar'); if (!b) return;
  if (!DEV || !BARVIS) { b.style.display = 'none'; return; }
  b.style.display = 'block';
  b.querySelectorAll('input,select').forEach(i => { i.onchange = i.oninput = null; });   // 다시 그릴 때 사라지는 칸의 change 가 새 값을 덮지 않게
  const steps = [0, 4, 6, 8, 10, 12, 16, 20];
  b.innerHTML = '<h4><span>' + T('편차', 'Deviation') + ' <small>mm · ' + T('스캔 − 기준', 'scan − reference') + '</small></span><button id="scbarx" title="' + esc(T('닫기 (편차 단추나 트리의 편차 지도 줄로 다시 엶)', 'Close (reopen with the Deviation button or the Deviation Map row)')) + '">×</button></h4>'
    + '<div class="lim"><span>' + T('최대', 'Max') + '</span><input type="number" step="0.01" id="scmax" value="' + fx(G.max, 3) + '"></div>'
    + '<div class="gw"><canvas id="scgauge"></canvas></div>'
    + '<div class="lim"><span>' + T('최소', 'Min') + '</span><input type="number" step="0.01" id="scmin" value="' + fx(G.min, 3) + '"></div>'
    + '<div class="opt"><label><input type="checkbox" id="scsym"' + (G.sym ? ' checked' : '') + '> ' + T('대칭 (±)', 'Symmetric (±)') + '</label><button class="b" id="scauto" style="font:inherit;padding:0 6px">' + T('자동', 'Auto') + '</button>'
    + '<span>' + T('색 단계', 'Color steps') + '</span><select id="scsteps">' + steps.map(s => '<option value="' + s + '"' + (G.steps === s ? ' selected' : '') + '>' + (s ? s : T('연속', 'Continuous')) + '</option>').join('') + '</select>'
    + '<span>' + T('범위 밖', 'Out of range') + '</span><select id="scout"><option value="end"' + (G.out !== 'gray' ? ' selected' : '') + '>' + T('끝 색(어둡게)', 'End color (dark)') + '</option><option value="gray"' + (G.out === 'gray' ? ' selected' : '') + '>' + T('회색', 'Gray') + '</option></select>'
    + '<span title="' + esc(T('이보다 먼 스캔 점은 짝 없음(회색)으로 둡니다. 0 = 제한 없음', 'Scan points farther than this get no match (gray). 0 = no limit')) + '">' + T('최대 거리', 'Max distance') + '</span><input type="number" step="0.1" min="0" id="scmaxd" value="' + (G.maxd || 0) + '" style="width:70px"></div>'
    + '<div class="st" id="scstat"></div><div class="stale" id="scstale">' + T('정렬이 바뀌었습니다 — 편차를 다시 계산하는 중', 'Alignment changed — recomputing') + '</div>';
  $id('scbarx').onclick = () => showBar(false);
  const mx = $id('scmax'), mn = $id('scmin');
  const setv = (k, v, from) => { v = num(v, G[k]); if (G.sym) { const a = Math.max(Math.abs(v), 1e-6); G.max = a; G.min = -a; } else { G[k] = v; if (G.max <= G.min) { if (k === 'max') G.min = G.max - 1e-3; else G.max = G.min + 1e-3; } }
    if (from !== 'max') mx.value = fx(G.max, 3); if (from !== 'min') mn.value = fx(G.min, 3); if (G.max > G.ghi || G.min < G.glo) gaugeRange(); drawGauge(); stat(); draw(); };
  mx.oninput = () => setv('max', mx.value, 'max'); mn.oninput = () => setv('min', mn.value, 'min');
  mx.onchange = () => setv('max', mx.value); mn.onchange = () => setv('min', mn.value);
  $id('scsym').onchange = e => { G.sym = e.target.checked; if (G.sym) setv('max', Math.max(Math.abs(G.max), Math.abs(G.min))); };
  $id('scauto').onclick = () => { autoRange(); buildBar(); draw(); };
  $id('scsteps').onchange = e => { G.steps = +e.target.value; saveLS(); drawGauge(); draw(); refreshUI(); };
  $id('scout').onchange = e => { G.out = e.target.value; saveLS(); drawGauge(); draw(); refreshUI(); };
  $id('scmaxd').onchange = e => { G.maxd = Math.max(0, num(e.target.value, 0)); saveLS(); computeDev(false); };
  // 끌기: 위 손잡이 = 최대, 아래 = 최소 (가까운 쪽). 대칭이면 둘 다
  const gc = $id('scgauge'); let dragK = null;
  const valAt = y => { const r = gc.getBoundingClientRect(); const L = gaugeLay(r.height); const t = 1 - (y - r.top - L.top) / L.h; return G.glo + Math.max(0, Math.min(1, t)) * (G.ghi - G.glo); };
  const yOf = (v, H) => { const L = gaugeLay(H); return L.top + (1 - (v - G.glo) / (G.ghi - G.glo)) * L.h; };
  gc.onpointerdown = e => { gc.setPointerCapture(e.pointerId); const r = gc.getBoundingClientRect(); const y = e.clientY - r.top; dragK = Math.abs(y - yOf(G.max, r.height)) <= Math.abs(y - yOf(G.min, r.height)) ? 'max' : 'min'; snapSet(e); };
  const snapSet = e => { let v = valAt(e.clientY); const st = nice((G.ghi - G.glo) / 200) / 2; v = Math.round(v / st) * st; if (dragK === 'max' && !G.sym) v = Math.max(v, G.min + st); if (dragK === 'min' && !G.sym) v = Math.min(v, G.max - st); if (G.sym && Math.abs(v) < st) v = st; setv(dragK, G.sym ? Math.abs(v) : v); };
  gc.onpointermove = e => { if (dragK) snapSet(e); };
  gc.onpointerup = gc.onpointercancel = () => { dragK = null; };
  gc.onwheel = e => { e.preventDefault(); const f = Math.exp(e.deltaY * 0.0015); if (G.sym) setv('max', G.max * f); else { setv('max', G.max * f); setv('min', G.min * f); } };
  layoutBar(); stat();
}
function showBar(on) { BARVIS = on == null ? !BARVIS : !!on; buildBar(); drawTree(); if (S.wb === 'scan') markBars(); if (!BARVIS) tell(T('편차 막대를 닫았습니다. 편차 단추나 트리의 편차 지도 줄을 두 번 누르면 다시 열립니다', 'Deviation bar closed. Reopen it with the Deviation button or by double-clicking the Deviation Map row')); }
function gaugeLay(H) { return { top: 8, h: Math.max(20, H - 16) }; }
function layoutBar() { const b = $id('scbar'); if (!b || !view) return; const vh = view.clientHeight || 600; const gh = Math.max(120, Math.min(420, vh - 360)); b.style.setProperty('--gh', gh + 'px'); drawGauge(); }
function drawGauge() {
  const c = $id('scgauge'); if (!c || !DEV) return;
  const d = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth || 190, H = c.clientHeight || 300; c.width = W * d; c.height = H * d;
  const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H);
  const L = gaugeLay(H), bx = 70, bw = 26; const yOf = v => L.top + (1 - (v - G.glo) / (G.ghi - G.glo)) * L.h;
  // 막대: 한 줄씩 색
  for (let py = 0; py < L.h; py++) { const v = G.ghi - (py + 0.5) / L.h * (G.ghi - G.glo); x.fillStyle = devColor(v); x.fillRect(bx, L.top + py, bw, 1.2); }
  x.strokeStyle = '#334155'; x.lineWidth = 1; x.strokeRect(bx + 0.5, L.top + 0.5, bw - 1, L.h - 1);
  // 히스토그램(오른쪽)
  const nb = Math.max(20, Math.min(120, Math.floor(L.h / 3))); const hb = new Float64Array(nb); const span = G.ghi - G.glo;
  const st = Math.max(1, Math.floor(DEV.length / 200000));
  for (let i = 0; i < DEV.length; i += st) { const v = DEV[i]; if (!isFinite(v)) continue; let k = Math.floor((G.ghi - v) / span * nb); if (k < 0) k = 0; if (k >= nb) k = nb - 1; hb[k]++; }
  let hm = 0; for (const v of hb) hm = Math.max(hm, v); const hx = bx + bw + 4, hw = W - hx - 2;
  if (hm > 0) for (let k = 0; k < nb; k++) { if (!hb[k]) continue; const w = Math.max(1, Math.sqrt(hb[k] / hm) * hw); const y0 = L.top + k / nb * L.h; const v = G.ghi - (k + 0.5) / nb * span; x.fillStyle = devColor(v); x.globalAlpha = 0.85; x.fillRect(hx, y0 + 0.5, w, Math.max(1, L.h / nb - 1)); }
  x.globalAlpha = 1;
  // 눈금: 단계 경계(최대 21개) 또는 5등분
  x.font = '11px system-ui,sans-serif'; x.fillStyle = '#0f172a'; x.textAlign = 'right'; x.textBaseline = 'middle';
  const n = G.steps > 1 ? G.steps : 10; const ticks = []; for (let i = 0; i <= n; i++) ticks.push(G.min + (G.max - G.min) * i / n);
  let lastY = -99; const dig = Math.max(0, Math.min(4, 1 - Math.floor(Math.log10(Math.max(1e-6, (G.max - G.min) / n)))));
  ticks.forEach(v => { const y = yOf(v); if (y < L.top - 1 || y > L.top + L.h + 1) return; x.fillStyle = '#334155'; x.fillRect(bx - 3, Math.round(y), 3, 1); if (Math.abs(y - lastY) >= 12) { x.fillStyle = '#0f172a'; x.fillText(sg(v, dig), bx - 13, y); lastY = y; } });
  // 0 선
  if (G.glo < 0 && G.ghi > 0) { const y = Math.round(yOf(0)) + 0.5; x.strokeStyle = '#0f172a'; x.setLineDash([2, 2]); x.beginPath(); x.moveTo(bx - 2, y); x.lineTo(bx + bw + 2, y); x.stroke(); x.setLineDash([]); }
  // 손잡이 (최대 ▼ 위, 최소 ▲ 아래)
  const hnd = (v, up) => { const y = yOf(v); x.fillStyle = '#0f172a'; x.beginPath(); if (up) { x.moveTo(bx + bw + 1, y); x.lineTo(bx + bw + 11, y - 6); x.lineTo(bx + bw + 11, y + 6); } else { x.moveTo(bx - 1, y); x.lineTo(bx - 11, y - 6); x.lineTo(bx - 11, y + 6); } x.closePath(); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 1; x.stroke(); x.fillStyle = '#0f172a'; x.fillRect(bx - 2, Math.round(y) - 1, bw + 4, 2); };
  hnd(G.max, false); hnd(G.min, false);
}
function stat() {
  const el = $id('scstat'); if (!el || !DEVST) return; const s = DEVST; const pin = inRangePct();
  el.innerHTML = [[T('점 수', 'Points'), s.n.toLocaleString() + (s.nan ? ' (+' + s.nan.toLocaleString() + T(' 짝 없음', ' unmatched') + ')' : '')], [T('평균', 'Mean'), sg(s.mean)], [T('표준편차', 'Std. dev.'), fx(s.sd)], ['RMS', fx(s.rms)],
    [T('최대 +', 'Max +'), sg(s.max)], [T('최대 −', 'Max −'), sg(s.min)], [T('범위 안', 'In range'), fx(pin, 1) + ' %']].map(r => '<span>' + r[0] + '</span><b>' + r[1] + '</b>').join('');
  const stl = $id('scstale'); if (stl) stl.style.display = 'none';
}

/* ───── 트리·빈 화면 안내 ───── */
function refreshUI() {
  if (!view) return;
  drawTree();
  const em = $id('scempty');
  if (em) { em.style.display = M[0] && M[1] ? 'none' : 'block';
    em.innerHTML = '<b>' + T('3D 스캔 비교', '3D Scan Comparison') + '</b><br>' + T('① 기준 모델 STL 열기 (또는 지금 CAD 모델)', '① Open the reference STL (or use the current CAD model)') + (M[0] ? ' ✓' : '') + '<br>' + T('② 스캔 모델 STL 열기', '② Open the scan STL') + (M[1] ? ' ✓' : '') + '<br>' + T('③ 정렬 → ④ 편차 계산', '③ Align → ④ Compute Deviation')
      + '<div class="dz">' + T('STL 파일을 여기에 끌어다 놓아도 됩니다 (둘이면 첫째 = 기준, 둘째 = 스캔)', 'You can also drop STL files here (two files: first = reference, second = scan)') + '</div>'; }
  const hint = $id('schint'); if (hint) hint.textContent = T('왼쪽: 찍기 · 오른쪽 끌기: 회전 · 휠 누르고 끌기(Shift+오른쪽): 이동 · 휠: 확대', 'Left: pick · right drag: rotate · wheel-button drag (Shift+right): pan · wheel: zoom');
  stat();
}

/* ───── 트리 (CAD 본체 트리와 같은 모양·동작: 고르기, +/− 접기, 오른쪽 메뉴, Space 숨기기, Delete 지우기, 두 번 누르면 편집) ───── */
function nodes() {
  const al = XLAST && isFinite(XLAST.rms) ? ({ rough: T('자동 대략', 'Auto rough'), best: 'Best-fit', pairs: T('점 쌍', 'Point pairs') }[XLAST.kind] || '') + ' · RMS ' + fx(XLAST.rms, 4) : (XH.length ? T('바뀜', 'changed') : T('안 함', 'not aligned'));
  const kids = [];
  kids.push({ id: 'ref', k: 'ref', gl: '⬡', sw: '#b8c2d1', nm: T('기준 모델', 'Reference'), vl: M[0] ? M[0].name + ' (' + M[0].nt.toLocaleString() + ')' : T('— 열기', '— open'), hid: !REFVIS || !M[0] });
  const sc = { id: 'scan', k: 'scan', gl: '⬡', sw: '#edc78c', nm: T('스캔 모델', 'Scan'), vl: M[1] ? M[1].name + ' (' + M[1].nt.toLocaleString() + ')' : T('— 열기', '— open'), hid: !SCANVIS || !M[1], c: [] };
  if (DEV) sc.c.push({ id: 'dev', k: 'dev', gl: '▦', sw: 'linear-gradient(0deg,#2563eb,#22c55e,#ef4444)', nm: T('편차 지도', 'Deviation Map'), vl: 'RMS ' + fx(DEVST && DEVST.rms) + ' · ' + sg(DEVST && DEVST.max) + ' / ' + sg(DEVST && DEVST.min) + ' mm', hid: !DEVVIS });
  kids.push(sc);
  const alN = { id: 'align', k: 'align', gl: '⟲', nm: T('정렬', 'Alignment'), vl: al, c: [] };
  if (PAIRS.length) alN.c.push({ id: 'pairs', k: 'pairs', gl: '⚲', nm: T('점 쌍', 'Point Pairs'), vl: PAIRS.filter(p => p.s && p.r).length + '', c: PAIRS.map((p, i) => ({ id: 'pair:' + i, k: 'pair', gl: '•', nm: T('점 쌍.', 'Pair.') + (i + 1), vl: p.s && p.r ? (p.e != null ? T('잔차 ', 'error ') + fx(p.e, 3) : '') : T('찍는 중', 'picking') })) });
  kids.push(alN);
  if (PROBES.length) kids.push({ id: 'probes', k: 'probes', gl: '⌖', nm: T('찍은 점', 'Probes'), vl: PROBES.length + '', c: PROBES.map((q, i) => ({ id: 'probe:' + i, k: 'probe', gl: '•', sw: devColor(q.d), nm: T('점.', 'Point.') + (i + 1), vl: sg(q.d) + ' mm' })) });
  return { id: 'doc', k: 'doc', gl: '⬢', nm: WB.scan.doc.split(' · ')[0], c: kids };
}
function drawTree() {
  const box = $id('sctree'); if (!box) return;
  const walk = n => {
    const li = document.createElement('li'), kids = n.c || [], open = !CLOSED[n.id];
    const r = document.createElement('div'); r.className = 'row k-' + n.k + (SEL === n.id ? ' sel' : '') + (n.hid ? ' hid' : ''); r.dataset.id = n.id;
    r.innerHTML = '<span class="tw">' + (kids.length ? (open ? '−' : '+') : '') + '</span><span class="gl">' + n.gl + '</span>' + (n.sw ? '<span class="sw" style="background:' + n.sw + '"></span>' : '') + '<span class="nm">' + esc(n.nm) + '</span>' + (n.vl ? '<span class="vl">' + esc(n.vl) + '</span>' : '');
    r.querySelector('.tw').onclick = e => { e.stopPropagation(); CLOSED[n.id] = open; drawTree(); };
    r.onclick = () => select(n.id);
    r.ondblclick = () => editNode(n.id);
    r.oncontextmenu = e => { e.preventDefault(); select(n.id); nodeMenu(n.id, e.clientX, e.clientY); };
    li.append(r);
    if (kids.length && open) { const ul = document.createElement('ul'); kids.forEach(c => ul.append(walk(c))); li.append(ul); }
    return li;
  };
  const ul = document.createElement('ul'); ul.append(walk(nodes())); box.innerHTML = ''; box.append(ul);
}
function select(id) {
  SEL = id; drawTree(); draw();
  if (!id) return;
  const [k, i] = id.split(':');
  if (k === 'probe') { const q = PROBES[+i]; if (q) tell(T('점.', 'Point.') + (+i + 1) + ': ' + sg(q.d) + ' mm  (' + (q.pl ? xp(X, q.pl) : q.p).map(v => fx(v, 2)).join(', ') + ')'); }
  else if (k === 'ref' && M[0]) tell(T('기준 모델 선택됨: ', 'Reference selected: ') + M[0].name);
  else if ((k === 'scan' || k === 'dev') && M[1]) tell(T('스캔 모델 선택됨: ', 'Scan selected: ') + M[1].name);
}
function toggleHide(id) {
  const k = (id || '').split(':')[0];
  if (k === 'ref') REFVIS = REFVIS ? 0 : 1; else if (k === 'scan') SCANVIS = SCANVIS ? 0 : 1; else if (k === 'dev') DEVVIS = DEVVIS ? 0 : 1; else return false;
  refreshUI(); draw(); if (S.wb === 'scan') markBars(); return true;
}
function delNode(id) {
  const [k, i] = (id || '').split(':');
  if (k === 'probe') PROBES.splice(+i, 1); else if (k === 'probes') PROBES.length = 0;
  else if (k === 'pair') { PAIRS.splice(+i, 1); PAIRNEXT = PAIRS.length && !PAIRS[PAIRS.length - 1].r ? 'r' : 's'; pairTask(); buildWin('align'); }
  else if (k === 'pairs') { PAIRS.length = 0; PAIRNEXT = 's'; pairTask(); buildWin('align'); }
  else return false;
  SEL = null; refreshUI(); draw(); return true;
}
function centerOn(id) {
  const [k, i] = (id || '').split(':'); let p = null;
  if (k === 'probe' && PROBES[+i]) { const q = PROBES[+i]; p = q.pl ? xp(X, q.pl) : q.p; }
  if (k === 'pair' && PAIRS[+i]) p = PAIRS[+i].r || (PAIRS[+i].s && xp(X, PAIRS[+i].s));
  if (p) { CAM.tx = p[0]; CAM.ty = p[1]; CAM.tz = p[2]; CAM.dist = Math.min(CAM.dist, sceneR() * 1.2); draw(); return; }
  if (k === 'ref' && M[0]) { fitBox(M[0].lo, M[0].hi); return; }
  if ((k === 'scan' || k === 'dev') && M[1]) { fitBox(M[1].lo, M[1].hi, X); return; }
  fit();
}
function fitBox(a, b, x) { let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < 8; i++) { let p = [(i & 1 ? b : a)[0], (i & 2 ? b : a)[1], (i & 4 ? b : a)[2]]; if (x) p = xp(x, p); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
  CAM.tx = (lo[0] + hi[0]) / 2; CAM.ty = (lo[1] + hi[1]) / 2; CAM.tz = (lo[2] + hi[2]) / 2; CAM.dist = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 / Math.sin(CAM.fov / 2) * 1.1; draw(); }
function editNode(id) {
  const k = (id || '').split(':')[0];
  if (k === 'ref') return M[0] ? centerOn(id) : openStl(0);
  if (k === 'scan') return M[1] ? centerOn(id) : openStl(1);
  if (k === 'align' || k === 'pairs' || k === 'pair') return openWin('align');
  if (k === 'dev') { DEVVIS = 1; showBar(true); draw(); return; }
  if (k === 'probe') return centerOn(id);
}
function nodeMenu(id, x, y) {
  document.querySelectorAll('.scmenu').forEach(m => m.remove());
  const k = (id || '').split(':')[0], it = [];
  const add = (ko, en, f, dis) => it.push({ t: T(ko, en), f, dis }), sep = () => it.push(null);
  if (k === 'ref' || k === 'scan' || k === 'dev') { const hidden = k === 'ref' ? !REFVIS : k === 'scan' ? !SCANVIS : !DEVVIS; add(hidden ? '보이기 (Space)' : '숨기기 (Space)', hidden ? 'Show (Space)' : 'Hide (Space)', () => toggleHide(id), (k === 'ref' && !M[0]) || (k === 'scan' && !M[1])); }
  if (k === 'ref') { if (M[0]) add('반투명으로', 'Transparent', () => { REFVIS = 2; refreshUI(); draw(); markBars(); }); add(M[0] ? '다른 STL 로 바꾸기...' : 'STL 열기...', M[0] ? 'Replace with STL...' : 'Open STL...', () => openStl(0)); add('지금 CAD 모델로', 'Use Current CAD Model', () => fromCad()); }
  if (k === 'scan') add(M[1] ? '다른 STL 로 바꾸기...' : 'STL 열기...', M[1] ? 'Replace with STL...' : 'Open STL...', () => openStl(1));
  if (k === 'scan' || k === 'ref') { add('기준 ⇄ 스캔 바꾸기', 'Swap Reference and Scan', () => swap(), !M[0] && !M[1]); add('정렬된 스캔 저장 (STL)...', 'Save Aligned Scan (STL)...', () => exportScan(), !M[1]); }
  if (k === 'dev') { add(BARVIS ? '편차 막대 닫기' : '편차 막대 열기', BARVIS ? 'Close Deviation Bar' : 'Open Deviation Bar', () => showBar()); add('편차 다시 계산', 'Recompute Deviation', () => computeDev(true)); add('색 범위 자동', 'Auto Color Range', () => { autoRange(); buildBar(); draw(); }); add('보고서 저장 (CSV)...', 'Save Report (CSV)...', () => saveReport()); add('찍어서 값 보기', 'Probe Values', () => setTool('probe')); }
  if (k === 'align' || k === 'pairs') { add('정렬 창 열기', 'Open Alignment', () => openWin('align')); add('자동 대략 맞춤', 'Auto Rough Align', () => doRough()); add('Best-fit 정렬', 'Best-fit Align', () => doBest()); add('한 단계 되돌리기', 'Undo Step', () => undoX(), !XH.length); }
  if (k === 'probe' || k === 'pair') add('그 자리로 화면 옮기기', 'Center View Here', () => centerOn(id));
  if (k === 'ref' || k === 'scan' || k === 'dev') add('이 모델로 화면 맞춤', 'Fit View to This', () => centerOn(id));
  if (k === 'probe' || k === 'pair' || k === 'probes' || k === 'pairs') { sep(); add(k === 'probes' || k === 'pairs' ? '모두 지우기' : '지우기 (Delete)', k === 'probes' || k === 'pairs' ? 'Delete All' : 'Delete (Delete)', () => delNode(id)); }
  if (k === 'doc') { add('전체 보기', 'Fit All', () => fit()); add('기준 열기...', 'Open Reference...', () => openStl(0)); add('스캔 열기...', 'Open Scan...', () => openStl(1)); add('보고서 저장 (CSV)...', 'Save Report (CSV)...', () => saveReport(), !DEV); }
  if (!it.length) return;
  const m = document.createElement('div'); m.className = 'scmenu';
  it.forEach(o => { if (!o) { m.append(document.createElement('hr')); return; } const d = document.createElement('div'); d.textContent = o.t; if (o.dis) d.className = 'dis'; d.onclick = () => { m.remove(); o.f(); }; m.append(d); });
  document.body.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
  setTimeout(() => { const off = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); } }; addEventListener('pointerdown', off, true); }, 0);
}
function cycleRef() { REFVIS = REFVIS === 1 ? 2 : REFVIS === 2 ? 0 : 1; refreshUI(); draw(); if (S.wb === 'scan') markBars(); tell(T('기준 모델: ', 'Reference: ') + [T('숨김', 'hidden'), T('보임', 'shown'), T('반투명', 'transparent')][REFVIS]); }

/* ───── 창(정렬) ───── */
const WINS = { align: { open: false, el: null, x: 14, y: 150 } };
function toggleWin(k) { WINS[k].open ? closeWin(k) : openWin(k); }
function openWin(k) {
  if (S.wb !== 'scan') setWB('scan');
  const w = WINS[k]; w.open = true;
  if (!w.el) { w.el = document.createElement('div'); w.el.className = 'scw'; w.el.dataset.w = k; w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px'; (view || document.body).append(w.el); }
  w.el.hidden = false; buildWin(k); if (S.wb === 'scan') markBars();
}
function closeWin(k) { const w = WINS[k]; w.open = false; if (w.el) w.el.hidden = true; if (k === 'align' && TOOL === 'pairs') setTool(null); if (S.wb === 'scan') markBars(); }
function dragHead(w, hd) { hd.onpointerdown = e => { if (e.target.closest('button')) return; hd.setPointerCapture(e.pointerId); const r = w.el.getBoundingClientRect(), pr = w.el.offsetParent.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
  hd.onpointermove = ev => { w.x = Math.max(0, Math.min(pr.width - 60, ev.clientX - pr.left - ox)); w.y = Math.max(0, Math.min(pr.height - 30, ev.clientY - pr.top - oy)); w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px'; };
  hd.onpointerup = () => { hd.onpointermove = null; }; }; }
function buildWin(k) {
  const w = WINS[k]; if (!w || !w.el || !w.open) return;
  if (k !== 'align') return;
  G.icpIt = G.icpIt == null ? 50 : G.icpIt; G.icpN = G.icpN == null ? 30000 : G.icpN; G.icpKeep = G.icpKeep == null ? 90 : G.icpKeep; G.icpMax = G.icpMax == null ? 0 : G.icpMax;
  const full = PAIRS.filter(p => p.s && p.r).length;
  const rows = PAIRS.map((p, i) => '<tr><td style="text-align:center">' + (i + 1) + '</td><td>' + (p.s ? p.sw.map(v => fx(v, 2)).join(', ') : '…') + '</td><td>' + (p.r ? p.r.map(v => fx(v, 2)).join(', ') : '…') + '</td><td>' + (p.e != null && p.s && p.r ? fx(p.e, 3) : (p.s && p.r ? fx(Math.hypot(...sub3(xp(X, p.s), p.r)), 3) : '')) + '</td></tr>').join('');
  const mx = '<table class="mx">' + [0, 1, 2].map(r => '<tr>' + [0, 1, 2, 3].map(c => '<td>' + fx(X[r * 4 + c], c === 3 ? 4 : 6) + '</td>').join('') + '</tr>').join('') + '<tr><td>0</td><td>0</td><td>0</td><td>1</td></tr></table>';
  const eu = eulerXYZ(X);
  const kn = XLAST ? ({ rough: T('자동 대략 맞춤', 'Auto rough'), best: 'Best-fit (ICP)', pairs: T('점 쌍 맞춤', 'Point pairs') }[XLAST.kind] || '') : '';
  w.el.innerHTML = '<div class="hd"><span>' + T('정렬 — 스캔을 기준에 맞추기', 'Alignment — fit the scan to the reference') + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd">'
    + '<fieldset><legend>① ' + T('점 쌍 맞춤 (대략, 3쌍 이상)', 'Point-pair alignment (rough, 3+ pairs)') + '</legend>'
    + '<div>' + T('스캔(주황) 위 한 점 → 기준(회색) 위 같은 자리, 순서대로 찍습니다. 서로 멀리 떨어진 특징점(모서리·구멍 가장자리)이 좋습니다.', 'Click a point on the scan (orange), then the same spot on the reference (gray). Use distinct, well-spread features (corners, hole edges).') + '</div>'
    + (PAIRS.length ? '<table><tr><th>#</th><th>' + T('스캔', 'Scan') + '</th><th>' + T('기준', 'Reference') + '</th><th>' + T('잔차', 'Error') + '</th></tr>' + rows + '</table>' : '')
    + '<button class="b' + (TOOL === 'pairs' ? ' pri' : '') + '" data-a="pick">' + (TOOL === 'pairs' ? T('찍는 중… (끝내기)', 'Picking… (stop)') : T('점 찍기 시작', 'Start picking')) + '</button>'
    + '<button class="b" data-a="undoPt"' + (PAIRS.length ? '' : ' disabled') + '>' + T('마지막 점 지우기', 'Remove last') + '</button><button class="b" data-a="clrPt"' + (PAIRS.length ? '' : ' disabled') + '>' + T('모두 지우기', 'Clear') + '</button>'
    + '<br><button class="b pri" data-a="pairs"' + (full >= 3 ? '' : ' disabled') + '>' + T('점 쌍으로 맞추기', 'Align by pairs') + ' (' + full + ')</button>'
    + '<label><input type="checkbox" data-c="pairBest"' + (G.pairBest ? ' checked' : '') + '> ' + T('이어서 Best-fit', 'then Best-fit') + '</label></fieldset>'
    + '<fieldset><legend>② ' + T('자동 대략 맞춤', 'Auto rough alignment') + '</legend><div>' + T('넓이 무게중심과 주축을 맞추고 뒤집힌 경우 4가지를 짧게 맞춰 보아 가장 잘 맞는 것을 고릅니다. 대칭 모양은 점 쌍이 더 확실합니다.', 'Matches area centroids and principal axes, tries the 4 flip cases with a short fit and keeps the best. For symmetric parts, point pairs are more reliable.') + '</div>'
    + '<button class="b pri" data-a="rough">' + T('자동 대략 맞춤', 'Auto rough align') + '</button></fieldset>'
    + '<fieldset><legend>③ Best-fit (ICP, ' + T('점–면 최소 제곱', 'point-to-plane least squares') + ')</legend><div class="g">'
    + '<span>' + T('반복', 'Iterations') + '</span><input type="number" min="1" max="500" data-g="icpIt" value="' + G.icpIt + '">'
    + '<span>' + T('표본 점', 'Sample points') + '</span><input type="number" min="100" step="1000" data-g="icpN" value="' + G.icpN + '">'
    + '<span title="' + esc(T('짝 거리가 가까운 쪽부터 이 비율만 씁니다 (튀는 점·없는 자리 빼기)', 'Use only this share of the closest pairs (drops outliers and missing areas)')) + '">' + T('남길 비율 %', 'Keep %') + '</span><input type="number" min="10" max="100" data-g="icpKeep" value="' + G.icpKeep + '">'
    + '<span title="' + esc(T('0 = 제한 없음', '0 = no limit')) + '">' + T('최대 거리 mm', 'Max distance mm') + '</span><input type="number" min="0" step="0.1" data-g="icpMax" value="' + G.icpMax + '"></div>'
    + '<button class="b pri" data-a="best">' + T('Best-fit 정렬', 'Best-fit align') + '</button></fieldset>'
    + '<fieldset><legend>' + T('결과 (스캔 → 기준 변환)', 'Result (scan → reference transform)') + '</legend>'
    + (XLAST && isFinite(XLAST.rms) ? '<div class="res">' + kn + ': RMS <b>' + fx(XLAST.rms, 4) + ' mm</b>' + (XLAST.frac != null && isFinite(XLAST.frac) && XLAST.kind === 'best' ? ' · ' + T('쓴 점 ', 'used ') + Math.round(XLAST.frac * 100) + '% · ' + XLAST.it + T('회', ' it.') : '') + '</div>' : '')
    + mx + '<div>' + T('이동', 'Translation') + ' (mm): <b>' + [3, 7, 11].map(i => fx(X[i], 3)).join(', ') + '</b><br>' + T('회전', 'Rotation') + ' X·Y·Z (°): <b>' + eu.map(v => fx(v, 3)).join(', ') + '</b></div>'
    + '<button class="b" data-a="undo"' + (XH.length ? '' : ' disabled') + '>' + T('한 단계 되돌리기', 'Undo step') + '</button><button class="b" data-a="reset">' + T('처음 자리로', 'Reset') + '</button><button class="b" data-a="copy">' + T('행렬 복사', 'Copy matrix') + '</button></fieldset>'
    + '</div>';
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin(k);
  w.el.querySelectorAll('[data-g]').forEach(i => { i.onchange = () => { G[i.dataset.g] = num(i.value, G[i.dataset.g]); }; });
  w.el.querySelectorAll('[data-c]').forEach(i => { i.onchange = () => { G[i.dataset.c] = i.checked; }; });
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'pick') { if (!need2()) return; setTool(TOOL === 'pairs' ? null : 'pairs'); buildWin('align'); }
    else if (a === 'undoPt') { const p = PAIRS[PAIRS.length - 1]; if (p && p.r && p.s) { p.r = null; PAIRNEXT = 'r'; } else { PAIRS.pop(); PAIRNEXT = 's'; } pairTask(); buildWin('align'); draw(); }
    else if (a === 'clrPt') { PAIRS.length = 0; PAIRNEXT = 's'; pairTask(); buildWin('align'); draw(); }
    else if (a === 'pairs') { if (TOOL === 'pairs') setTool(null); doPairs(); }
    else if (a === 'rough') doRough(); else if (a === 'best') doBest(); else if (a === 'undo') undoX(); else if (a === 'reset') resetX();
    else if (a === 'copy') { const t = [0, 1, 2].map(r => [0, 1, 2, 3].map(c => X[r * 4 + c].toFixed(9)).join('\t')).join('\n') + '\n0\t0\t0\t1'; try { navigator.clipboard.writeText(t).then(() => tell(T('행렬을 복사했습니다', 'Matrix copied'))); } catch (e) { } }
  }; });
}

/* ───── 저장 ───── */
function dl(name, mime, u8) { if (window.SW && SW.download) return SW.download(name, mime, u8); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function exportScan() {
  const m = M[1]; if (!m) return tell(T('스캔 모델이 없습니다', 'No scan model'));
  const n = m.idx.length / 3, b = new ArrayBuffer(84 + 50 * n), dv = new DataView(b);
  const hd = 'Starworks Craft CAD aligned scan'; for (let i = 0; i < hd.length; i++) dv.setUint8(i, hd.charCodeAt(i)); dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) { const o = 84 + t * 50; const P = [0, 1, 2].map(k => { const i = m.idx[t * 3 + k] * 3; return xp(X, [m.pos[i], m.pos[i + 1], m.pos[i + 2]]); });
    const nn = nrm3(cross3(sub3(P[1], P[0]), sub3(P[2], P[0]))); [nn, ...P].forEach((v, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + j * 12 + k * 4, isFinite(v[k]) ? v[k] : 0, true); }); }
  dl(m.name.replace(/\.stl$/i, '') + '_aligned.stl', 'model/stl', new Uint8Array(b));
}
function saveReport() {
  if (!M[0] || !M[1]) return tell(T('두 모델을 먼저 여십시오', 'Open both models first'));
  const L = [], q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const now = new Date(); const pad = n => String(n).padStart(2, '0');
  L.push([T('Starworks Craft CAD 3D 스캔 편차 보고서', 'Starworks Craft CAD 3D scan deviation report')].map(q).join(','));
  L.push([T('날짜', 'Date'), now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes())].map(q).join(','));
  L.push([T('기준', 'Reference'), M[0].name, M[0].nt + T(' 삼각형', ' triangles')].map(q).join(','));
  L.push([T('스캔', 'Scan'), M[1].name, M[1].nt + T(' 삼각형', ' triangles')].map(q).join(','));
  L.push([T('정렬', 'Alignment'), XLAST ? XLAST.kind : '-', 'RMS', XLAST && isFinite(XLAST.rms) ? XLAST.rms.toFixed(5) : ''].map(q).join(','));
  L.push(q(T('변환 행렬 (스캔→기준)', 'Transform (scan→reference)'))); [0, 1, 2].forEach(r => L.push([0, 1, 2, 3].map(c => X[r * 4 + c].toFixed(9)).join(','))); L.push('0,0,0,1');
  if (DEVST) {
    L.push(''); L.push([T('편차 (mm, 스캔 − 기준, 바깥 +)', 'Deviation (mm, scan − reference, outside +)')].map(q).join(','));
    [[T('점 수', 'Points'), DEVST.n], [T('짝 없음', 'Unmatched'), DEVST.nan], [T('평균', 'Mean'), DEVST.mean], [T('표준편차', 'Std. dev.'), DEVST.sd], ['RMS', DEVST.rms], [T('최대 +', 'Max +'), DEVST.max], [T('최대 −', 'Max −'), DEVST.min], ['|d| 95%', DEVST.p95], ['|d| 99%', DEVST.p99],
      [T('색 범위 최소', 'Color range min'), G.min], [T('색 범위 최대', 'Color range max'), G.max], [T('범위 안 %', 'In range %'), inRangePct()]].forEach(r => L.push(q(r[0]) + ',' + (typeof r[1] === 'number' && !Number.isInteger(r[1]) ? r[1].toFixed(5) : r[1])));
    // 구간별 점 수 (색 단계 또는 10구간)
    const n = G.steps > 1 ? G.steps : 10, cnt = new Array(n + 2).fill(0);
    for (let i = 0; i < DEV.length; i++) { const d = DEV[i]; if (!isFinite(d)) continue; if (d < G.min) cnt[0]++; else if (d > G.max) cnt[n + 1]++; else cnt[1 + Math.min(n - 1, Math.floor((d - G.min) / (G.max - G.min) * n))]++; }
    L.push(''); L.push([T('구간 시작', 'From'), T('구간 끝', 'To'), T('점 수', 'Points'), '%'].map(q).join(','));
    for (let k = 0; k < n + 2; k++) { const a = k === 0 ? '-inf' : (G.min + (G.max - G.min) * (k - 1) / n).toFixed(4), b = k === n + 1 ? '+inf' : (G.min + (G.max - G.min) * k / n).toFixed(4); L.push([a, b, cnt[k], (cnt[k] / Math.max(1, DEVST.n) * 100).toFixed(2)].join(',')); }
  }
  if (PROBES.length) { L.push(''); L.push(['#', 'X', 'Y', 'Z', T('편차', 'Deviation')].map(q).join(',')); PROBES.forEach((p, i) => { const w = p.pl ? xp(X, p.pl) : p.p; L.push([i + 1, ...w.map(v => v.toFixed(4)), isFinite(p.d) ? p.d.toFixed(4) : ''].join(',')); }); }
  const txt = '﻿' + L.join('\r\n'); dl(M[1].name.replace(/\.stl$/i, '') + '_deviation.csv', 'text/csv', new TextEncoder().encode(txt));
}

/* ───── AI·다른 모듈 창구 ───── */
window.SWScan = {
  enter: () => setWB('scan'),
  load: (slot, name, u8) => loadBytes(slot ? 1 : 0, name, u8),
  rough: doRough, bestFit: o => { if (o) Object.assign(G, { icpIt: o.iters ?? G.icpIt, icpN: o.samples ?? G.icpN, icpKeep: o.keep ?? G.icpKeep, icpMax: o.maxd ?? G.icpMax }); return doBest(); },
  pairs: async list => { PAIRS.length = 0; (list || []).forEach(p => PAIRS.push({ s: p.scan, sw: xp(X, p.scan), r: p.ref })); return doPairs(); },
  deviation: () => computeDev(true),
  range: (min, max, o) => { if (o && o.steps != null) G.steps = o.steps | 0; if (o && o.out) G.out = o.out; G.sym = !!(o && o.sym); G.min = +min; G.max = +max; gaugeRange(); buildBar(); draw(); },
  probe: async (cx, cy) => { const t = TOOL; TOOL = 'probe'; await clickAt(cx, cy); TOOL = t; return PROBES[PROBES.length - 1]; },
  state: () => ({ ref: M[0] && { name: M[0].name, nt: M[0].nt, nv: M[0].nv }, scan: M[1] && { name: M[1].name, nt: M[1].nt, nv: M[1].nv }, x: X.slice(), last: XLAST, stats: DEVST, range: { min: G.min, max: G.max, steps: G.steps, out: G.out, glo: G.glo, ghi: G.ghi }, probes: PROBES.map(p => ({ p: p.pl ? xp(X, p.pl) : p.p, d: p.d })), pairs: PAIRS.length, tool: TOOL, bar: BARVIS && !!DEV, refVis: REFVIS, scanVis: SCANVIS, devVis: DEVVIS, sel: SEL, tree: (() => { const o = []; const w = (n, d) => { o.push('  '.repeat(d) + n.nm + (n.vl ? ' ' + n.vl : '')); (n.c || []).forEach(c => w(c, d + 1)); }; w(nodes(), 0); return o; })() }),
  select: id => select(id), menu: (id, x, y) => nodeMenu(id, x, y),
  view: k => viewPreset(k || 'view_iso'), redraw: () => drawNow(),
  project: p => { if (!cv) return null; matrices(); const s = project(p); if (!s) return null; const r = cv.getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; },
  xform: p => xp(X, p),
  openWin, closeWin,
};
})();
