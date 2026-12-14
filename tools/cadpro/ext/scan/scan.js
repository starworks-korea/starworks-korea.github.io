/* 스타웍스크래프트 CAD — 3D Scan 작업대 (대표님 12/09: 기준 STL 과 스캔 STL 을 맞추고 레인보우로 편차 보기)
   Assembly 작업대 안 스캔 도구(12/14 통합)로 쓴다. 화면 틀(메뉴·도구 막대·상태줄)은 CAD 것을 쓰고, 편차 색·데이텀은 3D 위 겹 WebGL2 캔버스로 그린다.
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
  sc_align: ['정렬 창 (점 쌍·자동·Best-fit)', 'Alignment (Point Pairs · Auto · Best-fit)'], sc_align_rough: ['자동 대략 맞춤 (평면 특징: 면 짝·뒤집힘 검사)', 'Auto Rough Alignment (plane features: face pairs, flip check)'],
  sc_align_best: ['Best-fit 정렬 (ICP)', 'Best-fit Alignment (ICP)'], sc_align_reset: ['정렬 한 단계 되돌리기', 'Undo Alignment Step'],
  sc_deviation: ['편차 계산 (레인보우 색 지도)', 'Compute Deviation (Rainbow Map)'], sc_probe: ['찍어서 편차 값 표시', 'Probe Deviation Value'],
  sc_show_ref: ['기준 모델 보기 (보임·반투명·숨김)', 'Reference Display (Shown · Transparent · Hidden)'],
  sc_datum: ['데이텀 A·B·C (면 맞춤 → 3-2-1 정렬)', 'Datums A·B·C (plane fit → 3-2-1 alignment)'], sc_move: ['스캔 옮기기 (Manipulation)', 'Move Scan (Manipulation)'],
  sc_inspect: ['검사 보고서 (편차 분포·합격 판정)', 'Inspection Report (distribution · pass/fail)'],
  sc_note: ['3D 스캔 노트 (안내·순서)', '3D Scan Note (guide)'], sc_insert: ['스캔·STL 넣기 (STL·PLY·OBJ, Product 안 부품으로)', 'Insert Scan/STL (STL·PLY·OBJ, as components)'], sc_pick_ref: ['기준(레퍼런스) 찍기', 'Pick Reference'],
  sc_edit: ['스캔 메쉬 고치기 (골라 지우기·되돌리기)', 'Edit Scan Mesh (select · delete · undo)'],
  sc_shape: ['형상 찍기 — 면을 찍어 평면·실린더·원·판재로 맞춤, 형상끼리 맞추기', 'Pick Shape — click a face, fit plane / cylinder / circle / plate, mate shapes'],
  sc_project: ['스캔 프로젝트 폴더 → 자동 조립 → STL 하나', 'Scan Project Folder → Auto Assembly → one STL'],
  sc_compare: ['설계 대비 스캔 비교 — 설계·스캔 고르기 → 맞춤 → 색 지도 → 구역·구멍·배열 판정', 'Design vs Scan Compare — pick design & scan → align → colour map → zone / hole / pattern verdicts'],
  sc_c2c: ['Creality to Claude — 스캔 폴더 → AI 가 빈 곳 메우고 형상 다듬기', 'Creality to Claude — scan folder → AI fills gaps and repairs shape'],
  sc_report: ['보고서 저장 (CSV)', 'Save Report (CSV)'], sc_export: ['정렬된 스캔 저장 (STL·점구름은 PLY)', 'Save Aligned Scan (STL, point cloud as PLY)'],
};
/* 대표님 12/10: 따로 화면을 띄우지 말고 어셈블리 창 안에서. Start > 3D Scan(=setWB('scan'))은 어셈블리 작업대로 가서 스캔 모드를 켠다.
   스캔 모드에서는 어셈블리 도구 막대 뒤에 스캔 묶음이 붙는다. 기준·스캔 STL 은 Product 안 부품(엔진 Component)이고, 3D 는 엔진이 그린다.
   이 파일은 3D 위 겹 캔버스에 편차 색·데이텀 면·찍은 점만 그린다(카메라는 엔진 nativeCamFull). 부품 자리는 cad-shell/src/scan.rs(N.ext.scan)로 읽고 고친다. */
/* 대표님 12/14: "3D 스캔을 어셈블리에 통합" — 따로 된 3D Scan 작업대(Start 메뉴·작업대 아이콘)와 처음 뜨던 "3D 스캔 노트"를 없앰.
   스캔 도구 묶음은 Assembly 작업대에 늘 붙어 있고(도구 막대 + Insert > 3D Scan 메뉴 + 트리 줄 메뉴 "스캔 기준/스캔으로"),
   스캔 겹 화면(편차 색·데이텀)은 스캔 명령을 처음 쓸 때 켜진다(SCAN_ON). 옛 setWB('scan')·SWScan.enter 는 어셈블리로 가는 별칭으로 남김. */
const SCAN_DOC = 'Product1.CATProduct';
const SCAN_TB = 'sc_compare sc_c2c sc_project sc_insert sc_pick_ref sc_edit sc_shape | sc_align sc_align_rough sc_align_best sc_datum sc_move sc_align_reset | sc_deviation sc_probe sc_show_ref | sc_inspect sc_report sc_export';
const SCAN_TBN = ['3D Scan', 'Scan Alignment', 'Deviation', 'Inspection'];
let SCAN_ON = false;
const inScan = () => SCAN_ON && typeof S !== 'undefined' && S.wb === 'asm';
function applyTb() {   // 12/14: 스캔 묶음은 Assembly 도구 막대에 늘 붙임
  const a = WB.asm; if (!a) return; const base = String(a.tb || '').split(' | ' + SCAN_TB)[0];
  a.tb = base + ' | ' + SCAN_TB;
  if (typeof TBNAME !== 'undefined' && TBNAME.asm) { const n0 = TBNAME.asm.filter(x => !SCAN_TBN.includes(x)); TBNAME.asm = n0.concat(SCAN_TBN); }
}
applyTb();
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
ACT.sc_open_ref = () => openStl(0); ACT.sc_open_scan = () => openStl(1); ACT.sc_from_cad = () => fromCad(); ACT.sc_swap = () => swapRoles();
ACT.sc_note = () => showNote(!NOTEVIS); ACT.sc_insert = () => insertStl(); ACT.sc_pick_ref = () => pickRole(PICKROLE === 'ref' ? null : 'ref');
ACT.sc_align = () => { toggleWin('align'); if (WINS.align.open && !(M[0] && M[1])) ensure2(); }; ACT.sc_align_rough = async () => { if (await ensure2()) doRough(); }; ACT.sc_align_best = async () => { if (!(await ensure2())) return; if (!aligned()) { await autoAlign(); return; } doBest(); }; ACT.sc_align_reset = () => undoX();
ACT.sc_deviation = async () => { if (DEV && DEVX && DEVX.every((v, i) => v === X[i]) && M[1] && DEV.length === M[1].nv) { DEVVIS = 1; showBar(!BARVIS); draw(); return; } await autoDev(); }; ACT.sc_probe = () => setTool(TOOL === 'probe' ? null : 'probe'); ACT.sc_show_ref = () => cycleRef();
ACT.sc_datum = () => { toggleWin('datum'); if (WINS.datum.open) ensure2(); }; ACT.sc_move = () => { toggleWin('move'); if (WINS.move.open) ensure2(); }; ACT.sc_inspect = async () => { toggleWin('inspect'); if (WINS.inspect.open && !DEV) { await autoDev(); buildWin('inspect'); } };
ACT.sc_shape = () => shToggle(); ACT.sc_report = () => saveReport(); ACT.sc_export = () => exportScan();
/* Insert 메뉴(Assembly)에 3D Scan 줄 묶음 — 도구 막대와 같은 명령 */
const MENU_SC = [['sc_insert', '스캔·STL 넣기...', 'Insert Scan/STL...'], ['sc_project', '스캔 프로젝트 폴더...', 'Scan Project Folder...'], ['sc_c2c', 'Creality to Claude...', 'Creality to Claude...'], ['sc_compare', '설계 대비 스캔 비교...', 'Design vs Scan Compare...'], ['sc_pick_ref', '기준(레퍼런스) 찍기', 'Pick Reference'], ['sc_edit', '스캔 메쉬 고치기...', 'Edit Scan Mesh...'], ['sc_shape', '형상 찍기 (평면·실린더·원)...', 'Pick Shape (Plane/Cylinder/Circle)...'], null,
  ['sc_align', '정렬...', 'Alignment...'], ['sc_align_rough', '자동 대략 맞춤', 'Auto Rough Alignment'], ['sc_align_best', 'Best-fit 정렬', 'Best-fit Alignment'], ['sc_datum', '데이텀 A·B·C...', 'Datums A·B·C...'], ['sc_move', '스캔 옮기기', 'Move Scan'], ['sc_align_reset', '정렬 되돌리기', 'Undo Alignment Step'], null,
  ['sc_deviation', '편차 계산 (색 지도)', 'Compute Deviation (Colour Map)'], ['sc_probe', '찍어서 편차 값', 'Probe Deviation'], ['sc_show_ref', '기준 모델 보기 바꾸기', 'Reference Display'], null,
  ['sc_inspect', '검사 보고서...', 'Inspection Report...'], ['sc_report', '보고서 저장 (CSV)', 'Save Report (CSV)'], ['sc_export', '정렬된 스캔 저장', 'Save Aligned Scan']];
const menuItems0 = window.menuItems;
if (typeof menuItems0 === 'function') window.menuItems = n => { const m = menuItems0(n); if (n !== 'Insert' || typeof S === 'undefined' || S.wb !== 'asm') return m;
  const kids = MENU_SC.map(x => x ? { label: T(x[1], x[2]), icon: x[0], fn: () => { const f = ACT[x[0]]; if (f) f(); } } : { sep: true });
  return (m || []).concat([{ sep: true }, { label: T('3D 스캔', '3D Scan'), children: kids }]); };
const bars0 = window.bars;
let inSc = false;
function syncWB() { const on = inScan(); if (on && !inSc) { inSc = true; enter(); } else if (!on && inSc) { inSc = false; leave(); } }
if (typeof bars0 === 'function') window.bars = () => { applyTb(); bars0(); syncWB(); if (typeof S !== 'undefined' && S.wb === 'asm') try { markBars(); } catch (e) { } };
const setWB0 = window.setWB;
window.setWB = (k, m) => { if (k === 'scan') { scanOn(); return; } setWB0(k, m); syncWB(); };   // 'scan' = 옛 이름 → Assembly
function scanOn() {
  const was = SCAN_ON;
  const st = window.SW && SW.state ? SW.state() : null, a = st && st.ext && st.ext.asm;
  SCAN_ON = true; applyTb();
  if (S.wb !== 'asm') setWB0('asm', T('3D 스캔: 어셈블리 창에서 작업합니다', '3D Scan: working in the Assembly window')); else if (typeof bars === 'function') bars();
  // Product 문서에서 한다: 조립 안 파트를 보고 있으면 그 Product 로 돌아가고, Product 가 하나도 없을 때만 새로 만듦
  if (a && a.kind !== 'prod' && window.SW && SW.cmd) { if (a.parent) SW.cmd('AsmBack'); else if (!a.anyProd) SW.cmd('NewProduct'); else tell(T('Product 창(탭)으로 가서 스캔 도구를 다시 누르십시오', 'Switch to a Product tab and press the scan tool again')); }
  syncWB(); hookEngine();
  if (!was) tell(T('3D 스캔: 기준·스캔 파일을 Product 안 부품으로 넣고, 트리·3D 에서 기준(레퍼런스)을 찍어 고르십시오', '3D Scan: insert the reference and scan files as components, then pick the reference in the tree or 3D'));
}
/* 스캔 겹 화면(편차 색·데이텀)만 끔 — 도구 막대는 Assembly 에 그대로 */
function scanOff(quiet) { if (!SCAN_ON) return; SCAN_ON = false; setTool(null); if (!quiet && typeof bars === 'function') bars(); syncWB(); if (!quiet) tell(T('스캔 편차 표시를 껐습니다 (스캔 도구를 누르면 다시 켜집니다)', 'Scan overlay off (press any scan tool to turn it on again)')); }
function markBars() {
  document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return;
    b.classList.toggle('on', (n === 'sc_align' && WINS.align.open) || (n === 'sc_probe' && TOOL === 'probe') || (n === 'sc_show_ref' && REFVIS !== 0) || (n === 'sc_deviation' && !!DEV && BARVIS) || (n === 'sc_datum' && WINS.datum.open) || (n === 'sc_move' && WINS.move.open) || (n === 'sc_inspect' && WINS.inspect.open) || (n === 'sc_note' && NOTEVIS) || (n === 'sc_pick_ref' && PICKROLE === 'ref') || (n === 'sc_edit' && WINS.edit && WINS.edit.open) || (n === 'sc_project' && WINS.proj && WINS.proj.open) || (n === 'sc_c2c' && WINS.c2c && WINS.c2c.open) || (n === 'sc_compare' && WINS.cmp && WINS.cmp.open) || (n === 'sc_shape' && TOOL === 'shape'));
    b.setAttribute('aria-label', T(ICONS[n][0], ICONS[n][1]));
    b.onpointerenter = e => { if (e.pointerType !== 'mouse') return; const tp = document.querySelector('#tip'); if (!tp) return; const r = b.getBoundingClientRect(); tp.textContent = T(ICONS[n][0], ICONS[n][1]); tp.hidden = false;
      const w2 = tp.offsetWidth; tp.style.left = Math.max(4, Math.min(innerWidth - w2 - 4, r.left - w2 - 6)) + 'px'; tp.style.top = (r.top > innerHeight - 80 ? r.top - 26 : r.top + 6) + 'px'; }; });
}
/* 엔진 상태가 오면 화면 작업대를 엔진 것으로 되돌리는데(bridge.js), 3D Scan 안에서는 그대로 둔다 */
function hookState() { }

/* ───── 모양(CSS) ───── */
const css = document.createElement('style');
css.textContent = `
#scview{position:absolute;inset:0;z-index:4;background:none;overflow:hidden;user-select:none;pointer-events:none}
#scview .scw,#scview #scbar,#scview #scnote{pointer-events:auto}
#scnote{position:absolute;left:12px;bottom:12px;z-index:3;width:340px;max-width:calc(100% - 24px);max-height:calc(100% - 24px);overflow:auto;background:#fffbe6;border:1px solid #d4a72c;border-radius:4px;box-shadow:0 3px 12px rgba(15,23,42,.28);font-size:12.5px;color:#0f172a;box-sizing:border-box}
#scnote .nh{display:flex;justify-content:space-between;align-items:center;background:#facc15;color:#422006;font-weight:700;padding:4px 8px;cursor:move;touch-action:none}#scnote .nh button{border:0;background:none;font-size:16px;cursor:pointer;color:#422006;padding:0 4px}
#scnote .nb{padding:6px 9px 8px}#scnote ol{margin:0;padding-left:18px}#scnote li{margin:3px 0 6px}#scnote li.ok>b::after{content:" ✓";color:#15803d}
#scnote button.b{font:inherit;padding:1px 7px;margin:2px 3px 1px 0;border:1px solid #64748b;border-radius:3px;background:#fff;cursor:pointer}#scnote button.b.pri{background:#1d4ed8;color:#fff;border-color:#1d4ed8}#scnote button.b.on{background:#f97316;color:#fff;border-color:#ea580c}
#scnote table{border-collapse:collapse;width:100%;margin:3px 0}#scnote td{border-top:1px solid #f1e4b3;padding:2px 3px;vertical-align:middle}#scnote td.r{white-space:nowrap;text-align:right}
#scnote .tag{display:inline-block;border-radius:3px;padding:0 5px;font-size:11px;font-weight:700;color:#fff}#scnote .tag.ref{background:#2563eb}#scnote .tag.scan{background:#ea580c}
#scnote .muted{color:#64748b}#scnote .pass{color:#15803d;font-weight:700}#scnote .fail{color:#b91c1c;font-weight:700}
#scview>canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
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
let XLAST = null;
let ECAM = null, MREF = null;       // 엔진 카메라(nativeCamFull), 기준 부품 자리(열 우선 4×4)                 // 마지막 정렬 결과 {kind, rms, frac, it}
let DEV = null, DEVX = null, DEVST = null;   // 편차(스캔 꼭짓점마다), 계산 때 변환, 통계
const G = { min: -0.5, max: 0.5, steps: 0, out: 'end', sym: true, maxd: 0, glo: -1, ghi: 1 };   // 막대 설정(최소·최대·단계·범위 밖·대칭·짝 찾기 한계) + 게이지 눈금 범위
let REFVIS = 1, SCANVIS = 1, DEVVIS = 1;   // DEVVIS: 편차 색 보이기
let BARVIS = true;                // 편차 막대 창 보이기 (× 로 닫고, 편차 단추·트리 편차 줄로 다시 엶)
const DATUM = { A: { s: null, r: null }, B: { s: null, r: null }, C: { s: null, r: null } };   // 평면 {c, n, cnt, rms, mx, ext} — 스캔 쪽은 스캔 원래 좌표
let DT = null;                    // 데이텀 찍기 대상 {k:'A', side:'s'|'r'}
let SEL = null;                   // 트리·3D 에서 고른 것: 'doc' 'ref' 'scan' 'dev' 'align' 'pairs' 'pair:i' 'probes' 'probe:i'
const CLOSED = {};                // 트리 접힘      // 기준: 1 보임 2 반투명 0 숨김 / 스캔: 1 보임 0 숨김
let TOOL = null;                  // null | 'probe' | 'pairs'
const PROBES = [];                // {p:[x,y,z] 기준 좌표, pl 스캔 원래 좌표, d, tri}
const PAIRS = [];                 // {s:[원래 스캔 xyz], sw:[지금 기준 좌표], r:[xyz]}
let PAIRNEXT = 's';
let view = null, cv = null, gl = null, started = false, PROG = null;
const CAM = { tx: 0, ty: 0, tz: 0, dist: 300, yaw: -0.8, pitch: 0.55, fov: 30 * Math.PI / 180 };
Object.assign(G, { tolMean: 3, tolBand: 3, insObj: '', insDev: '', insTemp: '', insWho: '', dRad: 0, dAng: 10, mvStep: 10, rotStep: 5 });
try { const s = JSON.parse(localStorage.getItem(LSKEY) || '{}'); ['steps', 'out', 'sym', 'maxd', 'tolMean', 'tolBand', 'insObj', 'insDev', 'insTemp', 'insWho', 'dAng', 'mvStep', 'rotStep'].forEach(k => { if (s[k] != null) G[k] = s[k]; }); } catch (e) { }
const saveLS = () => { try { const o = {}; ['steps', 'out', 'sym', 'maxd', 'tolMean', 'tolBand', 'insObj', 'insDev', 'insTemp', 'insWho', 'dAng', 'mvStep', 'rotStep'].forEach(k => { o[k] = G[k]; }); localStorage.setItem(LSKEY, JSON.stringify(o)); } catch (e) { } };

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
    switch (op) { case 'load': return CALC.load(a.slot, new Uint8Array(a.buf)); case 'clear': return CALC.clear(a.slot); case 'dev': return CALC.dev(a.maxd); case 'pairs': return CALC.pairs(a.list); case 'icp': return CALC.icp(a); case 'rough': return CALC.rough(); case 'fit': return CALC.fit(a); case 'setx': return CALC.setx(a.x); case 'getx': return CALC.getx(); case 'pick': return CALC.pick(a.slot, a.o, a.d); case 'pdev': return CALC.pdev(a.p); case 'plane': return CALC.plane(a.slot, a.p, a.radius, a.ang); case 'edit': return CALC.edit(a); case 'markers': return CALC.markers(a.slot, a.rmin, a.rmax); case 'malign': return CALC.malign(a.tol); case 'mesh': return CALC.mesh(a.slot); case 'dec': return CALC.dec(a.slot, a.target); case 'loopclose': return CALC.loopclose(a); case 'holes': return CALC.holes(a.slot); case 'selplane': return CALC.selplane(a.slot); case 'flatten': return CALC.flatten(a.slot); case 'fill': case 'rectcut': case 'obox': case 'planes': case 'cover': case 'fillplane': case 'probe': case 'walls': case 'solid': case 'solid2': case 'edges': case 'deform': case 'snap': case 'crown': case 'pattern': case 'align': case 'judge': return CALC[op](a); case 'cloudload': return CALC.cloudload(new Uint8Array(a.buf)); case 'cloudthin': return CALC.cloudthin(a.max); case 'cloudxf': return CALC.cloudxf(a); case 'cmp': return CALC.cmp(a); case 'feat': return CALC.feat(a); case 'fpick': return CALC.fpick(a); }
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
  if (started) { if (view) view.hidden = false; document.querySelectorAll('.scw').forEach(d => { d.hidden = !WINS[d.dataset.w].open; }); onEngineState(true); resize(); draw(); return; }
  started = true;
  const host = $id('view') || document.body;
  view = document.createElement('div'); view.id = 'scview';
  view.innerHTML = '<canvas id="sccan"></canvas><div id="sclabels"></div><div id="sctask"></div>'
    + '<div id="scbar"></div><div id="scnote"></div><div id="scbusy"></div>';
  host.append(view);
  cv = $id('sccan');
  initGL(); bindInput(); buildBar(); refreshUI(); resize(); hookEngine();
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (inScan()) { resize(); draw(); } }).observe(view);
  calcInit();
}
function leave() { const vw = $id('view'); if (vw) vw.classList.remove('scmode'); if (view) view.hidden = true; document.querySelectorAll('.scw').forEach(d => { d.hidden = true; }); }
addEventListener('sw-lang', () => { if (started) { refreshUI(); buildBar(); Object.keys(WINS).forEach(k => { if (WINS[k].open) buildWin(k); }); if (inScan()) markBars(); } });

/* ───── WebGL2 그리기 ───── */
const VS = `#version 300 es
in vec3 aP; in vec3 aN; in float aV;
uniform mat4 uPV; uniform mat4 uM; uniform mat4 uV;
out vec3 vN; out float vVal; out vec3 vE;
uniform float uPs;
void main(){ vec4 w = uM*vec4(aP,1.0); gl_Position = uPV*w; gl_PointSize = uPs; vN = mat3(uV)*mat3(uM)*aN; vVal = aV; vE = (uV*w).xyz; }`;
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
  ['uPs', 'uPV', 'uM', 'uV', 'uMode', 'uFlat', 'uCol', 'uA', 'uMin', 'uMax', 'uSteps', 'uOut', 'uSel'].forEach(k => { LOC[k] = gl.getUniformLocation(PROG, k); });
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
  if (ECAM) { // 엔진 보기 그대로 (조립 좌표) × 기준 부품 자리 → 이 파일의 '세계' = 기준 부품 좌표
    const { t, yaw, pitch, dist, fov } = ECAM, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], up = [-sp * cy, -sp * sy, cp];
    const V = m4.mul(m4.look(eye, t, up), MREF || m4.I);
    const P = m4.persp(fov, w / h, Math.max(dist * 0.002, 1e-3), dist * 6 + R * 8 + 10);
    MAT = { V, P, PV: m4.mul(P, V), w, h }; return MAT;
  }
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
    gl.uniform3fv(LOC.uCol, slot === 0 ? [0.72, 0.76, 0.82] : ED.on ? [0.8, 0.82, 0.84] : [0.93, 0.78, 0.55]); gl.uniform1f(LOC.uA, alpha);
    gl.bindVertexArray(m.gl.vao);
    // 점구름(PLY model.ply 등): 면이 없으면 점으로 (12/11)
    if (!m.nt) { gl.uniform1f(LOC.uPs, Math.max(2, Math.min(5, 2 * (devicePixelRatio || 1)))); gl.drawArrays(gl.POINTS, 0, m.nv); } else gl.drawElements(gl.TRIANGLES, m.idx.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  };
  // 반투명은 뒤에 (깊이 쓰기 끄고 섞기)
  const pairT = TOOL === 'pairs';
  const dT = TOOL === 'datum' && DT;
  const refA = REFVIS === 2 || (pairT && REFVIS) || (dT && DT.side === 's') ? 0.38 : 1, scA = (pairT && PAIRNEXT === 'r') || (dT && DT.side === 'r') ? 0.38 : 1;
  const refOn = REFVIS || (dT && DT.side === 'r');
  const list = [];
  // 기준·스캔 형상은 엔진(어셈블리)이 그린다. 여기서는 편차 색을 입힌 스캔만 덧그림
  void refOn; void refA; void scA;
  if ((SCANVIS && DEVVIS && M[1] && DEV && DEV.length === M[1].nv) || (ED.on && M[1])) list.push([1, 1]);
  list.filter(x => x[1] >= 1).forEach(x => one(x[0], 1));
  const tr = list.filter(x => x[1] < 1);
  if (tr.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); tr.forEach(x => one(x[0], x[1])); gl.depthMask(true); gl.disable(gl.BLEND); }
  edDrawSel();
  shDraw();
  drawDatums();
  placeLabels();
}

/* 데이텀 평면 그리기 (반투명 사각형: 스캔 쪽 주황, 기준 쪽 파랑) */
let QV = null;
function planeQuad(pl, x) {
  const c = x ? xp(x, pl.c) : pl.c, n = x ? nrm3(sub3(xp(x, add3(pl.c, pl.n)), xp(x, pl.c))) : pl.n;
  const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const u = nrm3(cross3(n, a)), v = cross3(n, u); const h = Math.max(pl.ext || 1, 1) * 1.05;
  return { c, n, u, v, h };
}
function drawDatums() {
  const qs = [];
  ['A', 'B', 'C'].forEach(k => { const d = DATUM[k]; if (d.r && REFVIS) qs.push([planeQuad(d.r), [0.15, 0.39, 0.92]]); if (d.s && SCANVIS && M[1]) qs.push([planeQuad(d.s, X), [0.98, 0.45, 0.09]]); });
  if (!qs.length) return;
  if (!QV) { QV = { vao: gl.createVertexArray(), bp: gl.createBuffer(), bn: gl.createBuffer(), bi: gl.createBuffer() }; gl.bindVertexArray(QV.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, QV.bp); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, QV.bn); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(2); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, QV.bi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW); gl.bindVertexArray(null); }
  gl.uniformMatrix4fv(LOC.uM, false, m4.I); gl.uniform1i(LOC.uMode, 0); gl.uniform1i(LOC.uFlat, 0); gl.uniform1f(LOC.uSel, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4);
  gl.bindVertexArray(QV.vao); gl.vertexAttrib1f(2, 0);
  qs.forEach(([q, col]) => { const P = [], N = []; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { const p = add3(q.c, add3(mul3(q.u, a * q.h), mul3(q.v, b * q.h))); P.push(...p); N.push(...q.n); });
    gl.bindBuffer(gl.ARRAY_BUFFER, QV.bp); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, QV.bn); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(N), gl.DYNAMIC_DRAW);
    gl.uniform3fv(LOC.uCol, col); gl.uniform1f(LOC.uA, 0.42); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0); });
  gl.bindVertexArray(null); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND);
}
function sceneBox() {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const add = (a, b, x) => { for (let i = 0; i < 8; i++) { let p = [(i & 1 ? b : a)[0], (i & 2 ? b : a)[1], (i & 4 ? b : a)[2]]; if (x) p = xp(x, p); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } } };
  if (M[0]) add(M[0].lo, M[0].hi); if (M[1]) add(M[1].lo, M[1].hi, X);
  if (!isFinite(lo[0])) return { lo: [-50, -50, -50], hi: [50, 50, 50] };
  return { lo, hi };
}
function sceneR() { const b = sceneBox(); return Math.max(1e-3, Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) / 2); }
function fit() { if (ECAM) { draw(); return; } const b = sceneBox(), R = sceneR(); CAM.tx = (b.lo[0] + b.hi[0]) / 2; CAM.ty = (b.lo[1] + b.hi[1]) / 2; CAM.tz = (b.lo[2] + b.hi[2]) / 2; CAM.dist = R / Math.sin(CAM.fov / 2) * 1.1; draw(); }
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
  // 엔진 3D 위에서: 도구(찍기·점 쌍·데이텀)가 켜져 있을 때만 왼쪽 클릭을 가로챈다. 회전·이동·확대·고르기는 엔진 그대로
  const host = $id('view'); let dn = null;
  const ui = t => t && t.closest && t.closest('.scw,#scbar,#scnote,#tree,.scmenu,#sctask');
  const want = e => inScan() && TOOL && TOOL !== 'edit' && e.button === 0 && host && host.contains(e.target) && !ui(e.target);
  addEventListener('pointerdown', e => { if (!want(e)) return; dn = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.stopPropagation(); e.preventDefault(); }, true);
  addEventListener('pointerup', e => { if (!dn || e.pointerId !== dn.id) return; const d = dn; dn = null; e.stopPropagation(); e.preventDefault(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) clickAt(e.clientX, e.clientY); }, true);
  ['mousedown', 'mouseup', 'click'].forEach(k => addEventListener(k, e => { if (want(e)) { e.stopPropagation(); e.preventDefault(); } }, true));
  addEventListener('keydown', e => { if (!inScan() || !view || view.hidden) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    if (e.key === 'Escape' && (TOOL || PICKROLE)) { e.preventDefault(); e.stopPropagation(); PICKROLE = null; setTool(null); shMenu(null); buildNote(true); return; } }, true);
  // STL 을 끌어다 놓으면 Product 안 부품으로 넣기
  addEventListener('dragover', e => { if (!inScan()) return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('drop', e => { if (!inScan()) return; const fs = [...(e.dataTransfer && e.dataTransfer.files || [])].filter(f => SCAN_RE.test(f.name) || RAW_RE.test(f.name)); if (!fs.length) return; e.preventDefault(); e.stopImmediatePropagation();
    (async () => { const L = []; for (const f of fs) L.push({ name: f.name, u8: new Uint8Array(await f.arrayBuffer()) }); insertFiles(L); })(); }, true);
}
function pan(dx, dy) { const { V } = MAT || matrices(); const s = CAM.dist * Math.tan(CAM.fov / 2) * 2 / (cv.clientHeight || 1); const x = [V[0], V[4], V[8]], y = [V[1], V[5], V[9]]; const d = add3(mul3(x, -dx * s), mul3(y, dy * s)); CAM.tx += d[0]; CAM.ty += d[1]; CAM.tz += d[2]; }
function zoomAt(cx, cy, f) { const r = cv.getBoundingClientRect(); const ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2; pan(-ox, -oy); CAM.dist *= f; pan(ox, oy); draw(); }

/* ───── 찍기 ───── */
async function pickSlot(slot, cx, cy) { const r = rayAt(cx, cy); if (!r || !M[slot]) return null; const h = await call('pick', { slot, o: r.o, d: r.d }); return h && h.ok && h.hit ? h : null; }
async function clickAt(cx, cy) {
  if (TOOL === 'shape') return shClick(cx, cy);
  if (TOOL === 'datum' && DT) {
    const slot = DT.side === 's' ? 1 : 0; if (!M[slot]) return tell(slot ? T('스캔 모델이 없습니다', 'No scan model') : T('기준 모델이 없습니다', 'No reference model'));
    const h = await pickSlot(slot, cx, cy); if (!h) return tell(slot ? T('스캔 위 면을 찍으십시오', 'Click a face on the scan') : T('기준 위 면을 찍으십시오', 'Click a face on the reference'));
    const m = M[slot], diag = Math.hypot(m.hi[0] - m.lo[0], m.hi[1] - m.lo[1], m.hi[2] - m.lo[2]);
    const rad = G.dRad > 0 ? G.dRad : Math.max(2, diag * 0.04);
    const r = await call('plane', { slot, p: slot ? h.pl : h.p, radius: rad, ang: G.dAng || 10 });
    if (!r || !r.ok) return tell(T('이 자리에서 평면을 맞추지 못했습니다. 평평한 곳을 찍거나 반지름을 키우십시오', 'Could not fit a plane here. Click a flat area or enlarge the radius'));
    const k = DT.k; DATUM[k][DT.side] = { c: r.c, n: r.n, cnt: r.cnt, rms: r.rms, mx: r.mx, ext: r.ext, rad };
    tell(T('데이텀 ', 'Datum ') + k + ' (' + (slot ? T('스캔', 'scan') : T('기준', 'reference')) + '): ' + r.cnt.toLocaleString() + T('점, 평면도 RMS ', ' points, flatness RMS ') + fx(r.rms, 3) + ' mm');
    // 다음 칸으로: 스캔 → 기준 → 다음 글자
    if (DT.side === 's' && !DATUM[k].r) DT = { k, side: 'r' }; else { const nx = ['A', 'B', 'C'].find(q => !DATUM[q].s || !DATUM[q].r); DT = nx ? { k: nx, side: DATUM[nx].s ? 'r' : 's' } : null; if (!DT) setTool(null); }
    SEL = 'datum:' + k; pairTask(); buildWin('datum'); refreshUI(); draw(); return;
  }
  if (TOOL === 'probe') {
    if (!M[1]) return tell(T('먼저 스캔 모델을 여십시오', 'Open a scan model first'));
    const h = await pickSlot(1, cx, cy); if (!h) return;
    let d = NaN;
    if (DEV && DEV.length === M[1].nv && !M[1].nt) d = DEV[h.tri];
    else if (DEV && DEV.length === M[1].nv) { const t = h.tri * 3, I = M[1].idx, u = h.uv[0], v = h.uv[1]; const a = DEV[I[t]], b = DEV[I[t + 1]], c = DEV[I[t + 2]]; d = (1 - u - v) * a + u * b + v * c; }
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
  TOOL = t; if (t !== 'datum') DT = null; if (t === 'pairs') { PAIRNEXT = (PAIRS.length && !PAIRS[PAIRS.length - 1].r) ? 'r' : 's'; }
  pairTask(); if (inScan()) markBars(); refreshUI(); draw();
  if (WINS.datum.open) buildWin('datum'); if (WINS.move.open) buildWin('move');
}
function pairTask() {
  const tk = $id('sctask'); if (!tk) return;
  if (TOOL === 'pairs') { const n = PAIRS.filter(p => p.s && p.r).length + 1; tk.style.display = 'block'; tk.textContent = PAIRNEXT === 's' ? T(n + '번 점: 스캔(주황) 위를 찍으십시오 · Esc 끝', 'Pair ' + n + ': click on the SCAN (orange) · Esc to stop') : T(n + '번 점: 기준(회색) 위 같은 자리를 찍으십시오', 'Pair ' + n + ': click the same spot on the REFERENCE (gray)'); }
  else if (TOOL === 'datum' && DT) { tk.style.display = 'block'; tk.textContent = T('데이텀 ' + DT.k + ': ' + (DT.side === 's' ? '스캔(주황)' : '기준(회색)') + ' 의 평평한 면을 찍으십시오 · Esc 끝', 'Datum ' + DT.k + ': click a flat face on the ' + (DT.side === 's' ? 'SCAN (orange)' : 'REFERENCE (gray)') + ' · Esc to stop'); }
  else if (TOOL === 'move') { tk.style.display = 'block'; tk.textContent = T('스캔 옮기기: 왼쪽 끌기 = 옮기기 · Ctrl+왼쪽 끌기 = 돌리기 · Esc 끝', 'Move scan: left drag = move · Ctrl+left drag = rotate · Esc to stop'); }
  else if (TOOL === 'probe') { tk.style.display = 'block'; tk.textContent = T('스캔 위를 찍으면 그 자리 편차가 나옵니다 · Esc 끝', 'Click on the scan to show the deviation there · Esc to stop'); }
  else if (TOOL === 'shape') { tk.style.display = 'block'; tk.textContent = T('형상 찍기: 스캔·설계 면을 찍고 평면·실린더·원·판재 중 고르십시오 · Esc 끝', 'Pick shape: click a scan or design face, then choose plane / cylinder / circle / plate · Esc to stop'); }
  else if (TOOL === 'edit') edTask();
  else tk.style.display = 'none';
}
function placeLabels() {
  const host = $id('sclabels'); if (!host) return; if (!MAT) return;
  let h = '';
  PROBES.forEach((q, i) => { const p = M[1] && q.pl ? xp(X, q.pl) : q.p; const s = project(p); if (!s) return; const c = devColor(q.d);
    h += '<div class="pl' + (SEL === 'probe:' + i ? ' on' : '') + '" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px"><span class="bx" style="border-color:' + c + ';box-shadow:inset 4px 0 0 ' + c + '">' + (i + 1) + ': ' + sg(q.d) + '<u data-del="' + i + '">×</u></span></div>'; });
  PAIRS.forEach((q, i) => { if (q.s && M[1]) { const s = project(xp(X, q.s)); if (s) h += '<div class="pp s" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px">' + (i + 1) + '</div>'; }
    if (q.r) { const s = project(q.r); if (s) h += '<div class="pp r" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px">' + (i + 1) + '</div>'; } });
  ['A', 'B', 'C'].forEach(k => { const d = DATUM[k]; [['r', d.r, null], ['s', d.s, X]].forEach(([sd, pl, x]) => { if (!pl || (sd === 'r' ? !REFVIS : !SCANVIS)) return; const q = planeQuad(pl, x); const s2 = project(add3(q.c, add3(mul3(q.u, q.h), mul3(q.v, q.h)))); if (s2) h += '<div class="pp ' + (sd === 's' ? 's' : 'r') + '" style="left:' + s2[0].toFixed(1) + 'px;top:' + s2[1].toFixed(1) + 'px;border-radius:3px;width:20px">' + k + '</div>'; }); });
  if (typeof hoLabels === 'function') h += hoLabels();
  if (typeof shLabels === 'function') h += shLabels();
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
  try { f = window.SW && SW.pickFile ? await SW.pickFile(SCAN_ACCEPT) : await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = SCAN_ACCEPT; i.onchange = () => { const x = i.files[0]; if (!x) return res(null); x.arrayBuffer().then(b => res({ name: x.name, u8: new Uint8Array(b) })); }; i.click(); }); } catch (e) { f = null; }
  if (!f) return;
  if (RAW_RE.test(f.name)) return tell(OBSCAN_MSG());
  if (!SCAN_RE.test(f.name)) tell(T('STL·PLY·OBJ 파일이 아닌 것 같습니다. 읽어 봅니다: ', 'This may not be an STL, PLY or OBJ file. Trying: ') + f.name);
  await loadBytes(slot, f.name, f.u8);
}
async function loadFile(slot, file) { const b = new Uint8Array(await file.arrayBuffer()); await loadBytes(slot, file.name, b); }
async function loadBytes(slot, name, u8) {
  if (!inScan()) scanOn();
  busy(true, (slot ? T('스캔 모델', 'Scan model') : T('기준 모델', 'Reference model')) + T(' 읽는 중… ', ' loading… ') + name);
  await tick();
  try {
    const keep = u8.slice();
    const r = await call('load', { slot, buf: u8.slice().buffer });
    if (!r || !r.ok) { tell(r && r.error === 'obscan' ? OBSCAN_MSG() : T('파일을 읽지 못했습니다: ', 'Could not read the file: ') + name + (r && r.error ? ' (' + r.error + ')' : '')); return false; }
    if (slot === 0 && !r.nt) { await call('clear', { slot: 0 }); tell(T('점구름은 기준이 될 수 없습니다(편차를 잴 면이 없음). 기준은 CAD 파트나 메쉬(STL·Fused.ply·Mesh.ply)로 고르고, 점구름은 스캔으로 쓰십시오: ', 'A point cloud cannot be the reference (no faces to measure against). Pick a CAD part or mesh as the reference and use the point cloud as the scan: ') + name); return false; }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < r.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = r.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    if (M[slot] && M[slot].gl && gl) { M[slot].gl.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(M[slot].gl.vao); }
    M[slot] = { name, nt: r.nt, nv: r.nv, pos: r.pos, nrm: r.nrm, idx: r.idx, u8: keep, lo, hi };
    if (slot === 1) { X = r.x; XH.length = 0; XLAST = null; PAIRS.length = 0; }
    DEV = null; DEVST = null; PROBES.length = 0; ['A', 'B', 'C'].forEach(q => { DATUM[q][slot ? 's' : 'r'] = null; });
    upload(slot); if (slot === 1) uploadDev();
    fit(); refreshUI();
    tell((slot ? T('스캔', 'Scan') : T('기준', 'Reference')) + ': ' + name + ' — ' + (r.nt ? r.nt.toLocaleString() + T(' 삼각형', ' triangles') : T('점구름 ', 'point cloud ') + r.nv.toLocaleString() + T(' 점', ' points')));
    syncX(true);
    if (M[0] && M[1]) suggestNext();
    return true;
  } finally { busy(false); }
}
function suggestNext() { tell(T('기준·스캔이 정해졌습니다. 데이텀(3-2-1)·자동 대략·Best-fit 이나 어셈블리 Manipulation 으로 맞춘 뒤 편차 계산을 누르십시오', 'Reference and scan are set. Align with datums (3-2-1), Auto Rough, Best-fit or assembly Manipulation, then Compute Deviation')); buildNote(true); }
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
    const u8 = Uint8Array.from(atob(b), c => c.charCodeAt(0)); loadBytes(0, (m && m.name ? m.name.replace(/\.(stl|ply|obj)$/i, '') : 'CAD') + '.stl', u8); },
    t: setTimeout(() => { if (cadWait) { cadWait = null; busy(false); tell(T('CAD 엔진이 답하지 않았습니다', 'The CAD engine did not answer')); } }, 8000) };
  try { SW.send({ t: 'robot', op: 'mesh' }); } catch (e) { clearTimeout(cadWait.t); cadWait = null; busy(false); }
}

/* ───── 어셈블리(Product) 연결: 부품 = 기준·스캔, 자리 = 엔진, 카메라 = 엔진 ───── */
let CMP = [], RC = null, SCC = null, PICKROLE = null, LASTSEL = null, NOTEVIS = false, MESHW = null, MSEQ = 0, LOADED = [null, null], DEVT = 0;
const CACHE = new Map();   // 넣은 STL 파일 이름 → 바이트 (엔진에서 다시 받지 않게)
const compOf = id => CMP.find(c => c.id === id) || null;
const baseName = s => String(s || '').split(/[\\/]/).pop();
const x34of = m => [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]];        // 열 우선 4×4 → 행 우선 3×4
const m16of = x => [x[0], x[4], x[8], 0, x[1], x[5], x[9], 0, x[2], x[6], x[10], 0, x[3], x[7], x[11], 1];
function x34mul(a, b) { const R = mm3(rOf(a), rOf(b)), t = add3(mv3(rOf(a), [b[3], b[7], b[11]]), [a[3], a[7], a[11]]); return xOf(R, t); }
function x34inv(a) { const R = rOf(a), Rt = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]; const t = mul3(mv3(Rt, [a[3], a[7], a[11]]), -1); return xOf(Rt, t); }
function hookEngine() {
  if (!hookEngine.cam && typeof window.nativeCamFull !== 'undefined' || !hookEngine.cam) {
    const prev = window.nativeCamFull; if (!(prev && prev.__scan)) { const fn = c => { if (c && isFinite(c.dist)) { ECAM = c; if (inScan()) draw(); } if (prev) try { prev(c); } catch (e) { console.warn(e); } }; fn.__scan = true; window.nativeCamFull = fn; hookEngine.cam = true; }
  }
  if (!hookEngine.st && window.SW && SW.onState) { hookEngine.st = true; SW.onState(() => onEngineState(false)); }
  try { window.SW && SW.send && SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
}
function engState() { const s = window.SW && SW.state ? SW.state() : null; return s && s.ext ? s.ext : null; }
let NSIG = '';
function onEngineState(force) {
  const ex = engState(); const sc = ex && ex.scan; if (!sc) return;
  CMP = sc.comps || [];
  if (sc.mesh && MESHW && sc.mesh.seq === MESHW.seq) { const w = MESHW; MESHW = null; try { SW.send({ t: 'scan', op: 'meshAck', seq: sc.mesh.seq }); } catch (e) { } w.f(sc.mesh); }
  // 기준·스캔 찍기: 어셈블리에서 부품을 고르면(3D·트리) 그 부품이 그 역할이 됨
  const a = ex.asm, sel = a && a.sel && !a.sel.group ? a.sel.id : null;
  if (PICKROLE && sel != null && sel !== LASTSEL && compOf(sel)) { const r = PICKROLE; PICKROLE = null; setRole(r, sel); }
  LASTSEL = sel;
  if (RC != null && !compOf(RC)) clearRole(0); if (SCC != null && !compOf(SCC)) clearRole(1);
  const rc = compOf(RC), scn = compOf(SCC);
  if (rc) { const v = rc.vis ? 1 : 0; if (v !== (REFVIS ? 1 : 0)) { REFVIS = v; if (inScan()) markBars(); } }
  if (scn) SCANVIS = scn.vis ? 1 : 0;
  syncX(force);
  const sig = JSON.stringify([CMP.map(c => [c.id, c.name, c.vis]), RC, SCC, PICKROLE, !!M[0], !!M[1], XLAST && XLAST.kind, DEVST && DEVST.rms, SCAN_ON]);
  if (sig !== NSIG || force) { NSIG = sig; buildNote(); }
}
/* 엔진 자리 → X (스캔 원래 좌표 → 기준 부품 좌표). 엔진은 f32 로 두므로 아주 작은 차이는 무시 */
function syncX(force) {
  const rc = compOf(RC), scn = compOf(SCC); if (!rc) { MREF = null; return; }
  MREF = new Float32Array(rc.m);
  if (!scn || !M[0] || !M[1]) { if (inScan()) draw(); return; }
  const xe = x34mul(x34inv(x34of(rc.m)), x34of(scn.m));
  const big = xe.some((v, i) => Math.abs(v - X[i]) > ((i % 4) === 3 ? 2e-3 * Math.max(1, Math.abs(v)) : 2e-6));
  if (!big && !force) { if (inScan()) draw(); return; }
  if (!big) return;
  X = xe; call('setx', { x: X });
  PAIRS.forEach(p => { if (p.s) p.sw = xp(X, p.s); });
  if (DEV) { markStale(); clearTimeout(DEVT); DEVT = setTimeout(() => { if (DEV) computeDev(false); }, 700); }
  XLAST = { kind: 'move', rms: NaN }; draw(); ['align', 'move', 'datum'].forEach(k => buildWin(k));
}
function pushEngine() { const rc = compOf(RC); if (!rc || SCC == null || !(window.SW && SW.send)) return; const m = x34mul(x34of(rc.m), X); try { SW.send({ t: 'scan', op: 'set', comp: SCC, m: m16of(m) }); } catch (e) { } const scn = compOf(SCC); if (scn) scn.m = m16of(m); }
function setVis(id, on) { if (id == null || !(window.SW && SW.send)) return; try { SW.send({ t: 'scan', op: 'vis', comp: id, on: !!on }); } catch (e) { } const c = compOf(id); if (c) c.vis = !!on; }
function manipulate() { if (SCC != null) try { SW.send({ t: 'asm', op: 'pickInst', inst: SCC }); } catch (e) { } const f = ACT.asm_manipulation; if (f) f(); else if (window.SW && SW.cmd) SW.cmd('AsmOpenManipulation'); tell(T('어셈블리 Manipulation: 스캔 부품을 끌어 옮기십시오. 옮기면 편차가 다시 계산됩니다', 'Assembly Manipulation: drag the scan component. Deviation is recomputed after the move')); }
function clearRole(slot) { if (slot) SCC = null; else RC = null; LOADED[slot] = null; if (M[slot]) { if (M[slot].gl && gl) { M[slot].gl.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(M[slot].gl.vao); } M[slot] = null; call('clear', { slot }); }
  DEV = null; DEVST = null; PROBES.length = 0; ['A', 'B', 'C'].forEach(q => { DATUM[q][slot ? 's' : 'r'] = null; }); buildBar(); refreshUI(); draw(); }
function pickRole(r) { PICKROLE = r; const ex = engState(); LASTSEL = ex && ex.asm && ex.asm.sel ? ex.asm.sel.id : null; if (r) { setTool(null); if (!inScan()) scanOn(); }
  tell(r ? (r === 'ref' ? T('기준(레퍼런스)이 될 부품을 3D 나 트리에서 찍으십시오 · Esc 취소', 'Click the REFERENCE component in 3D or the tree · Esc to cancel') : T('스캔 부품을 3D 나 트리에서 찍으십시오 · Esc 취소', 'Click the SCAN component in 3D or the tree · Esc to cancel')) : T('찍기를 그만두었습니다', 'Picking cancelled'));
  const tk = $id('sctask'); if (tk) { tk.style.display = r ? 'block' : 'none'; if (r) tk.textContent = r === 'ref' ? T('기준(레퍼런스) 부품을 찍으십시오 · Esc 취소', 'Click the REFERENCE component · Esc to cancel') : T('스캔 부품을 찍으십시오 · Esc 취소', 'Click the SCAN component · Esc to cancel'); }
  buildNote(true); markBars(); }
async function setRole(r, id) {
  const c = compOf(id); if (!c) return;
  if (r === 'ref') { if (id === SCC) SCC = RC; RC = id; } else { if (id === RC) RC = SCC; SCC = id; }
  // 기준을 고르면 남은 STL 부품이 하나뿐일 때 그것을 스캔으로
  if (r === 'ref' && SCC == null) { const o = CMP.filter(x => x.id !== RC && SCAN_RE.test(x.src || '')); if (o.length === 1) SCC = o[0].id; }
  if (r === 'scan' && RC == null) { const o = CMP.filter(x => x.id !== SCC); if (o.length === 1) RC = o[0].id; }
  const tk = $id('sctask'); if (tk && !TOOL) tk.style.display = 'none';
  tell((r === 'ref' ? T('기준: ', 'Reference: ') : T('스캔: ', 'Scan: ')) + c.name);
  await loadRoles();
}
async function swapRoles() { if (RC == null && SCC == null) return; const a = RC; RC = SCC; SCC = a; LOADED = [null, null]; await loadRoles(); }
function meshOf(id) {
  const c = compOf(id); if (!c) return Promise.resolve(null);
  const k = baseName(c.src); if (CACHE.has(k)) return Promise.resolve({ name: k, u8: CACHE.get(k) });
  return new Promise(res => { const seq = ++MSEQ; const t = setTimeout(() => { if (MESHW && MESHW.seq === seq) { MESHW = null; res(null); } }, 30000);
    MESHW = { seq, f: m => { clearTimeout(t); if (!m || m.err || !m.b64) return res(null); const bin = atob(m.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); res({ name: (m.name || 'part') + '.stl', u8 }); } };
    try { SW.send({ t: 'scan', op: 'mesh', comp: id, seq }); } catch (e) { clearTimeout(t); MESHW = null; res(null); } });
}
async function loadRoles() {
  for (const [slot, id] of [[0, RC], [1, SCC]]) {
    if (id == null) { if (M[slot]) clearRole(slot), slot ? (SCC = null) : (RC = null); continue; }
    if (LOADED[slot] === id && M[slot]) continue;
    busy(true, T('부품 형상을 받는 중…', 'Fetching the component mesh…'));
    try { const m = await meshOf(id); if (!m) { tell(T('부품 형상을 받지 못했습니다', 'Could not get the component mesh')); continue; }
      LOADED[slot] = id; await loadBytes(slot, compOf(id) ? compOf(id).name : m.name, m.u8); } finally { busy(false); }
  }
  onEngineState(true); buildNote(true);
}
/* ───── 12/14 대표님: 어셈블리에 이미 불러온 설계·스캔 두 부품으로 바로 정렬·편차 (기준·스캔 찍기 없이) ─────
   고른 부품이 둘이면 그 둘, 아니면 보이는 부품 중에서: 이름(스캔·scan·fused·정합 / 설계·design·기준)·파일(PLY·OBJ = 스캔, STEP·CAD 파트 = 설계)·삼각형 수(많은 쪽 = 스캔)로 판단.
   한쪽이 이미 정해져 있으면 그대로 두고 남은 쪽만. 틀리면 트리 메뉴 "기준 ⇄ 스캔 바꾸기" */
function scanScore(c) {
  const nm = (c.name || '') + ' ' + baseName(c.src);
  let s = 0;
  if (/스캔|scan|fused|정합|point|cloud|점구름|mesh\.ply|model\.ply/i.test(nm)) s += 4;
  if (/설계|design|cad|기준|레퍼런스|reference|\bref\b|원본|nominal/i.test(nm)) s -= 4;
  if (/\.(ply|obj)$/i.test(c.src || '')) s += 2;
  if (!SCAN_RE.test(c.src || '')) s -= 3;   // STEP·CAD 파트·Part_SW = 설계 쪽
  return s;
}
function selComps() {
  let L = [];
  try { if (window.swAsmManyIds) L = swAsmManyIds(); } catch (e) { }
  const ex = engState(), a = ex && ex.asm;
  if (a && a.selIds) a.selIds.forEach(i => { if (!L.includes(+i)) L.push(+i); });
  if (a && a.sel && !a.sel.group && a.sel.id != null && !L.includes(+a.sel.id)) L.push(+a.sel.id);
  return L.filter(id => compOf(id));
}
function guessRoles() {
  const ex = engState(); if (ex && ex.scan && ex.scan.comps) CMP = ex.scan.comps;
  const sel = selComps();
  const has = c => (c.nt || 0) > 0;   // 빈 Part1 같은 부품은 뺌
  let pool = sel.length >= 2 ? sel.map(compOf) : CMP.filter(c => c.vis !== false && has(c));
  if (pool.length < 2) pool = CMP.filter(has);
  if (pool.length < 2) return null;
  const rank = c => scanScore(c) * 1e9 + (c.nt || 0);   // 점수가 같으면 삼각형 많은 쪽이 스캔
  let rc = compOf(RC), sc = compOf(SCC);
  if (rc && !sc) sc = pool.filter(c => c.id !== rc.id).sort((a, b) => rank(b) - rank(a))[0] || null;
  else if (sc && !rc) rc = pool.filter(c => c.id !== sc.id).sort((a, b) => rank(a) - rank(b))[0] || null;
  else if (!rc && !sc) { const o = pool.slice().sort((a, b) => rank(b) - rank(a)); sc = o[0]; rc = o[o.length - 1]; }
  return rc && sc && rc.id !== sc.id ? { rc: rc.id, sc: sc.id } : null;
}
let AUTOROLE = false;
async function ensure2() {
  if (!inScan()) scanOn();
  onEngineState(false);
  if (RC != null && SCC != null && M[0] && M[1] && LOADED[0] === RC && LOADED[1] === SCC) return true;
  if (RC == null || SCC == null) {
    const g = guessRoles();
    if (!g) { tell(T('Product 안에 설계(기준)와 스캔 부품이 둘 다 있어야 합니다 — File > Open 이나 스캔 넣기로 불러오십시오', 'The Product needs both a design (reference) and a scan component — open them with File > Open or Insert Scan')); return false; }
    RC = g.rc; SCC = g.sc; AUTOROLE = true; PICKROLE = null;
    tell(T('기준: ', 'Reference: ') + compOf(RC).name + ' · ' + T('스캔: ', 'Scan: ') + compOf(SCC).name + T(' (자동 — 틀리면 트리 메뉴 "기준 ⇄ 스캔 바꾸기")', ' (auto — use "Swap Reference and Scan" in the tree menu if wrong)'));
  }
  await loadRoles();
  return !!(M[0] && M[1]) || need2();
}
const aligned = () => !!(XLAST && !['undo', 'reset'].includes(XLAST.kind));
/* 아직 맞추지 않았으면 맞춤: 평면 특징(윗면 고정 없이) → 안 되면 자동 대략 → Best-fit */
async function autoAlign() {
  if (aligned()) return true;
  let r = await doFeature(false);
  if (!r) { await doRough(); if (!aligned()) return false; }
  await doBest();
  return aligned();
}
async function autoDev() { if (!(await ensure2())) return; if (!(await autoAlign())) return; BARVIS = true; DEVVIS = 1; await computeDev(true); }
/* 스캔 파일 (12/11 대표님: Creality Scan 결과 Fused.ply·Mesh.ply·model.ply 를 바로) — 읽기는 Rust(devcalc·엔진 scanio.rs) */
const SCAN_ACCEPT = '.stl,.STL,.ply,.PLY,.obj,.OBJ';
const SCAN_RE = /\.(stl|ply|obj)$/i, RAW_RE = /\.(obscan|obmc|obproj|obp)$/i;
function OBSCAN_MSG() { return T('.obscan·.obmc 는 크리얼리티 스캔 앱의 원자료(촬영 데이터, 암호화된 SQLite)라 열 수 없습니다. 같은 스캔 폴더의 result\\Fused.ply(메쉬) 또는 model.ply(점구름)를 넣으십시오', '.obscan/.obmc are Creality Scan raw capture data (encrypted SQLite) and cannot be opened. Insert result\\Fused.ply (mesh) or model.ply (point cloud) from the same scan folder'); }
/* 엔진에 보낼 큰 점구름 PLY(바이너리, 면 없음)는 고르게 솎아 보냄(엔진 화면은 150만 점까지). 편차 계산은 원본 전부(CACHE). 머리말 글자만 읽고 줄 단위로 복사 */
const THIN_MAX = 1500000;
function thinPly(u8) {
  try {
    if (u8.length < 200 || u8[0] !== 0x70 || u8[1] !== 0x6c || u8[2] !== 0x79) return u8;
    const head = new TextDecoder().decode(u8.subarray(0, Math.min(u8.length, 8192))); const e = head.indexOf('end_header'); if (e < 0) return u8;
    let o = e + 10; if (head[o] === '\r') o++; if (head[o] === '\n') o++;
    const H = head.slice(0, e); if (!/format binary_/.test(H)) return u8;
    const SZ = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
    let n = 0, rec = 0, cur = null, other = false;
    for (const ln of H.split(/\r?\n/)) { const t = ln.trim().split(/\s+/);
      if (t[0] === 'element') { cur = t[1]; if (cur === 'vertex') n = +t[2]; else if (+t[2] > 0) other = true; }
      else if (t[0] === 'property' && cur === 'vertex') { if (t[1] === 'list' || !SZ[t[1]]) return u8; rec += SZ[t[1]]; } }
    if (other || !n || !rec || n <= THIN_MAX || o + n * rec > u8.length) return u8;
    const m = THIN_MAX, step = n / m; const nh = new TextEncoder().encode(H.replace(/element vertex\s+\d+/, 'element vertex ' + m) + 'end_header\n');
    const out = new Uint8Array(nh.length + m * rec); out.set(nh);
    for (let i = 0; i < m; i++) { const j = Math.min(n - 1, Math.floor((i + 0.5) * step)); out.set(u8.subarray(o + j * rec, o + (j + 1) * rec), nh.length + i * rec); }
    return out;
  } catch (e) { return u8; }
}
async function insertStl() {
  if (!inScan()) scanOn();
  const L = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = SCAN_ACCEPT; i.multiple = true;
    i.onchange = async () => { const o = []; for (const f of i.files) o.push({ name: f.name, u8: new Uint8Array(await f.arrayBuffer()) }); res(o); }; i.click(); });
  if (L && L.length) insertFiles(L);
}
function b64of(u8) { if (window.SW && SW.b64) return SW.b64(u8); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
async function insertFiles(L, o) {
  o = o || {};
  if (!inScan()) scanOn();
  if (L.some(f => RAW_RE.test(f.name))) { tell(OBSCAN_MSG()); L = L.filter(f => !RAW_RE.test(f.name)); if (!L.length) return; }
  if (!(window.SW && SW.send)) return tell(T('CAD 엔진이 아직 준비되지 않았습니다', 'The CAD engine is not ready yet'));
  const before = new Set(CMP.map(c => c.id));
  for (const f of L) { CACHE.set(baseName(f.name), f.u8); busy(true, T('부품으로 넣는 중… ', 'Inserting… ') + f.name); try { SW.send({ t: 'file', op: 'component', name: f.name, b64: b64of(thinPly(f.u8)) }); await new Promise(r => setTimeout(r, 120)); } finally { busy(false); } }
  // 새 부품이 상태에 보일 때까지 기다린 뒤, 기준이 없으면 기준 찍기를 켬 (넣을 때 엔진이 새 부품을 골라 두므로 그 뒤부터)
  for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 100)); onEngineState(false); if (CMP.filter(c => !before.has(c.id)).length >= L.length) break; }
  const added = CMP.filter(c => !before.has(c.id));
  tell(T('부품으로 넣었습니다: ', 'Inserted: ') + added.map(c => c.name).join(', ') + (RC == null ? T(' — 기준이 될 부품을 찍으십시오', ' — now click the reference component') : ''));
  if (o.noRole) { /* 조각 맞춤: 역할은 그대로 */ } else if (RC == null) pickRole('ref'); else if (SCC == null && added.length === 1) await setRole('scan', added[0].id);
  buildNote(true);
}
function showNote() { NOTEVIS = false; buildNote(true); }   // 12/14 대표님: 스캔 노트 없앰 (안내는 도구 풍선말·상태줄)
let NOTEPOS = null;
function buildNote() {
  const el = $id('scnote'); if (!el) return;
  el.style.display = 'none'; if (!NOTEVIS || !inScan()) return;
  el.style.display = 'block'; if (NOTEPOS) { el.style.left = NOTEPOS[0] + 'px'; el.style.top = NOTEPOS[1] + 'px'; el.style.bottom = 'auto'; }
  const rc = compOf(RC), scn = compOf(SCC), v = DEV && DEVST ? verdict() : null;
  const rows = CMP.map(c => '<tr><td>' + (c.id === RC ? '<span class="tag ref">' + T('기준', 'REF') + '</span> ' : c.id === SCC ? '<span class="tag scan">' + T('스캔', 'SCAN') + '</span> ' : '') + esc(c.name) + (c.vis ? '' : ' <span class="muted">(' + T('숨김', 'hidden') + ')</span>') + '</td><td class="r"><button class="b' + (c.id === RC ? ' on' : '') + '" data-r="ref:' + c.id + '">' + T('기준', 'Ref') + '</button><button class="b' + (c.id === SCC ? ' on' : '') + '" data-r="scan:' + c.id + '">' + T('스캔', 'Scan') + '</button></td></tr>').join('');
  const dk = ['A', 'B', 'C'].filter(k => DATUM[k].s && DATUM[k].r);
  el.innerHTML = '<div class="nh"><span>📝 ' + T('3D 스캔 노트', '3D Scan Note') + '</span><button data-x title="' + esc(T('닫기 (도구 막대의 노트 단추로 다시 엶)', 'Close (reopen with the Note button)')) + '">×</button></div><div class="nb"><ol>'
    + '<li class="' + (CMP.length >= 2 ? 'ok' : '') + '"><b>' + T('스캔·STL 넣기', 'Insert scan/STL') + '</b> — ' + T('기준(설계)·스캔 파일(STL·PLY·OBJ, 점구름 PLY 도)을 Product 안 부품으로 넣습니다. 크리얼리티 스캔은 result 폴더의 Fused.ply·model.ply. 3D 에 끌어다 놓아도 됩니다.', 'Insert the reference (design) and scan files (STL, PLY, OBJ, point-cloud PLY too) as components of the Product. For Creality Scan use Fused.ply or model.ply in the result folder. You can also drop them on the 3D view.') + '<br><button class="b pri" data-a="ins">' + T('파일 넣기...', 'Insert Files...') + '</button></li>'
    + '<li class="' + (rc && scn ? 'ok' : '') + '"><b>' + T('기준(레퍼런스) 찍기', 'Pick the reference') + '</b> — ' + T('기준이 될 부품을 3D 나 트리에서 찍습니다. 나머지 STL 이 스캔이 됩니다. CAD 파트도 기준이 될 수 있습니다.', 'Click the component that is the reference in 3D or the tree; the other STL becomes the scan. A CAD part can be the reference too.') + '<br>'
      + '<button class="b' + (PICKROLE === 'ref' ? ' on' : '') + '" data-a="pref">' + (PICKROLE === 'ref' ? T('찍는 중… (Esc)', 'Picking… (Esc)') : T('기준 찍기', 'Pick reference')) + '</button><button class="b' + (PICKROLE === 'scan' ? ' on' : '') + '" data-a="pscan">' + (PICKROLE === 'scan' ? T('찍는 중… (Esc)', 'Picking… (Esc)') : T('스캔 찍기', 'Pick scan')) + '</button>'
      + (CMP.length ? '<table>' + rows + '</table>' : '<div class="muted">' + T('아직 부품이 없습니다', 'No components yet') + '</div>') + '</li>'
    + '<li class="' + (XLAST && XLAST.kind !== 'undo' && XLAST.kind !== 'reset' ? 'ok' : '') + '"><b>' + T('정렬', 'Align') + '</b> — ' + T('데이텀 A·B·C(3-2-1)·자동 대략·Best-fit, 또는 어셈블리 Manipulation·구속으로 스캔 부품을 옮깁니다.', 'Datums A·B·C (3-2-1), Auto Rough, Best-fit — or move the scan component with assembly Manipulation / constraints.') + '<br>'
      + '<button class="b" data-a="datum">' + T('데이텀 A·B·C', 'Datums A·B·C') + '</button><button class="b" data-a="rough">' + T('자동 대략', 'Auto rough') + '</button><button class="b" data-a="best">Best-fit</button><button class="b" data-a="manip">Manipulation</button>'
      + '<div class="muted">' + T('지금: ', 'Now: ') + esc(alignText()) + (dk.length ? ' · ' + T('데이텀 ', 'datums ') + dk.join('·') : '') + '</div></li>'
    + '<li class="' + (DEV ? 'ok' : '') + '"><b>' + T('편차·검사', 'Deviation & inspection') + '</b> — ' + T('레인보우 편차 지도와 분포 그래프, |편차| 평균 기준 합격 판정.', 'Rainbow deviation map, distribution chart and pass/fail on the mean |deviation|.') + '<br>'
      + '<button class="b pri" data-a="dev">' + T('편차 계산', 'Compute deviation') + '</button><button class="b" data-a="insp">' + T('검사 보고서', 'Inspection report') + '</button>'
      + (v && !v.none ? '<div>' + T('|편차| 평균 ', '|dev.| mean ') + fx(v.absMean, 3) + ' mm · RMS ' + fx(v.rms, 3) + ' → <span class="' + (v.pass ? 'pass' : 'fail') + '">' + (v.pass ? T('합격', 'PASS') : T('불합격', 'FAIL')) + '</span> (≤ ' + fx(G.tolMean, 2) + ' mm)</div>' : '') + '</li>'
    + '</ol><button class="b" data-a="off" style="float:right">' + T('스캔 모드 끝내기', 'Exit scan mode') + '</button><div style="clear:both"></div></div>';
  const hd = el.querySelector('.nh');
  hd.onpointerdown = e => { if (e.target.closest('button')) return; hd.setPointerCapture(e.pointerId); const r = el.getBoundingClientRect(), pr = el.offsetParent.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    hd.onpointermove = ev => { NOTEPOS = [Math.max(0, Math.min(pr.width - 80, ev.clientX - pr.left - ox)), Math.max(0, Math.min(pr.height - 30, ev.clientY - pr.top - oy))]; el.style.left = NOTEPOS[0] + 'px'; el.style.top = NOTEPOS[1] + 'px'; el.style.bottom = 'auto'; };
    hd.onpointerup = () => { hd.onpointermove = null; }; };
  el.querySelector('[data-x]').onclick = () => showNote(false);
  el.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => { const [r, id] = b.dataset.r.split(':'); PICKROLE = null; setRole(r, +id); }; });
  el.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a;
    if (a === 'ins') insertStl(); else if (a === 'pref') pickRole(PICKROLE === 'ref' ? null : 'ref'); else if (a === 'pscan') pickRole(PICKROLE === 'scan' ? null : 'scan');
    else if (a === 'datum') openWin('datum'); else if (a === 'rough') doRough(); else if (a === 'best') doBest(); else if (a === 'manip') manipulate();
    else if (a === 'dev') { BARVIS = true; computeDev(true); } else if (a === 'insp') openWin('inspect'); else if (a === 'off') scanOff(); }; });
}

/* ───── 정렬 ───── */
function pushX() { XH.push(X.slice()); if (XH.length > 50) XH.shift(); }
async function afterX(r, kind) {
  if (r && r.x) X = r.x;
  pushEngine();
  XLAST = r ? { kind, rms: r.rms, frac: r.frac, it: r.it, res: r.res, used: r.used } : null;
  PAIRS.forEach(p => { if (p.s) p.sw = xp(X, p.s); });
  if (DEV) await computeDev(false); else { refreshUI(); draw(); }
  buildWin('align'); buildWin('datum'); buildWin('move'); buildWin('inspect');
}
const need2 = () => { if (M[0] && M[1]) return true; tell(T('기준 모델과 스캔 모델을 둘 다 여십시오', 'Open both the reference and the scan model')); return false; };
async function doRough() { if (!need2()) return; pushX(); busy(true, T('자동 대략 맞춤 중…', 'Auto rough alignment…')); try { const r = await call('rough'); if (!r.ok) { XH.pop(); return tell(T('대략 맞춤 실패', 'Rough alignment failed')); } await afterX(r, 'rough'); tell((r.case === 10 ? T('자동 대략 맞춤(평면 특징) ', 'Auto rough (plane features) ') : T('자동 대략 맞춤(주축) ', 'Auto rough (principal axes) ')) + T('3 mm 안 ', 'within 3 mm ') + (isFinite(r.f3) ? Math.round(r.f3 * 100) + '%' : '—') + ' · RMS ' + fx(r.rms, 4) + ' mm'); } finally { busy(false); } }
/* 평면 특징 맞춤(V230, 대표님 12/12 "대략 이동하면 엉뚱한 데 조립된다" · 현장 fitmodel): 스캔 큰 평면 두 개의 사이 각과 같은 기준 평면 짝으로 회전,
   셋째 평면으로 이동, 3 mm 안 점 비율로 가장 좋은 후보(뒤집힘·180도는 여기서 걸러짐) → 점-면 다듬기.
   lock: 가장 큰 맞은 면(윗면)을 기준 면에 딱 붙이고 벽은 고르게 가운데(최적 맞춤이 아니라 "윗면을 설계 면에, 길이·너비 가운데" 규칙) */
async function doFeature(lock) { if (!need2()) return null; pushX(); busy(true, T('평면 특징 맞춤 중…', 'Plane-feature alignment…')); try { const r = await call('fit', { slot: 1, lock: lock !== false });
  if (!r || !r.ok) { XH.pop(); tell(T('평면 특징 맞춤 실패 — 큰 평면이 둘 이상 보여야 합니다. 점 쌍이나 데이텀으로 맞추십시오', 'Plane-feature alignment failed — at least two large planes must be visible. Use point pairs or datums')); return null; }
  await afterX(Object.assign({}, r, { frac: r.f3 }), 'feature'); FEAT = r;
  tell(T('평면 특징 맞춤', 'Plane-feature alignment') + (r.lock >= 0 ? T(' (윗면 고정·벽 가운데)', ' (top locked, walls centred)') : '') + ': ' + T('1 mm 안 ', 'within 1 mm ') + Math.round(r.f1 * 100) + '% · 3 mm ' + Math.round(r.f3 * 100) + '% · 10 mm ' + Math.round(r.f10 * 100) + '% · RMS ' + fx(r.rms, 3) + ' mm' + (r.walls >= 3 ? T(' · 벽 공통 편차 ', ' · common wall offset ') + sg(r.wall, 2) + ' mm' : ''));
  return r; } finally { busy(false); } }
let FEAT = null;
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

/* ───── 스캔 옮기기 (어셈블리 Manipulation 처럼) ───── */
function rotAx(a, deg) { const n = nrm3(a), t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), C = 1 - c, [x, y, z] = n;
  return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C]; }
function mm3(a, b) { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; }
function mv3(R, p) { return [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]]; }
const rOf = x => [x[0], x[1], x[2], x[4], x[5], x[6], x[8], x[9], x[10]];
const xOf = (R, t) => [R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2]];
function scanMid() { const m = M[1]; return xp(X, [(m.lo[0] + m.hi[0]) / 2, (m.lo[1] + m.hi[1]) / 2, (m.lo[2] + m.hi[2]) / 2]); }
function applyD(Rd, d) { // 지금 X 앞에 (스캔 중심 기준 회전 Rd, 이동 d) 를 붙임
  const c = scanMid(), R = rOf(X), t = [X[3], X[7], X[11]];
  const R2 = mm3(Rd, R), t2 = add3(add3(mv3(Rd, sub3(t, c)), c), d); X = xOf(R2, t2);
}
function moveTr(dx, dy) { if (!M[1]) return; const { V } = MAT || matrices(); const s = CAM.dist * Math.tan(CAM.fov / 2) * 2 / (cv.clientHeight || 1);
  const ax = [V[0], V[4], V[8]], ay = [V[1], V[5], V[9]]; applyD([1, 0, 0, 0, 1, 0, 0, 0, 1], add3(mul3(ax, dx * s), mul3(ay, -dy * s))); markStale(); draw(); }
function moveRot(dx, dy) { if (!M[1]) return; const { V } = MAT || matrices(); const ax = [V[0], V[4], V[8]], ay = [V[1], V[5], V[9]];
  applyD(mm3(rotAx(ay, dx * 0.4), rotAx(ax, dy * 0.4)), [0, 0, 0]); markStale(); draw(); }
function markStale() { const s = $id('scstale'); if (s && DEV) s.style.display = 'block'; }
async function moveDone() { const r = await call('setx', { x: X }); await afterX({ x: r.x || X, rms: NaN }, 'move'); }
async function moveBy(t, rdeg) { // 월드 축 이동(mm)·회전(°, X→Y→Z 차례, 스캔 중심 기준)
  if (!M[1]) return tell(T('스캔 모델이 없습니다', 'No scan model')); pushX();
  let Rd = [1, 0, 0, 0, 1, 0, 0, 0, 1]; [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((a, i) => { if (rdeg[i]) Rd = mm3(rotAx(a, rdeg[i]), Rd); });
  applyD(Rd, t); await moveDone(); return X.slice();
}

/* ───── 데이텀 A·B·C (3-2-1) ───── */
let DRES = null;   // 마지막 데이텀 맞춤 잔차 [{k, ang, dist, used}]
function startDatum(k, side) { if (!need2()) return; if (!WINS.datum.open) openWin('datum'); DT = { k, side }; setTool('datum'); }
function datumNow(k) { const d = DATUM[k]; if (!d.s || !d.r) return null; const ns = nrm3(mv3(rOf(X), d.s.n)), c = xp(X, d.s.c);
  return { ang: Math.acos(Math.max(-1, Math.min(1, dot3(ns, nrm3(d.r.n))))) * 180 / Math.PI, dist: dot3(nrm3(d.r.n), sub3(c, d.r.c)) }; }
function solveN(A, b) { const n = b.length, M2 = A.map((r, i) => r.concat([b[i]])); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M2[r][c]) > Math.abs(M2[p][c])) p = r; [M2[c], M2[p]] = [M2[p], M2[c]]; const v = M2[c][c]; if (Math.abs(v) < 1e-12) return null; for (let r = 0; r < n; r++) if (r !== c) { const f = M2[r][c] / v; for (let k = c; k <= n; k++) M2[r][k] -= f * M2[c][k]; } } return M2.map((r, i) => r[n] / r[i]); }
async function datumAlign() {
  if (!need2()) return null;
  const ks = ['A', 'B', 'C'].filter(q => DATUM[q].s && DATUM[q].r);
  if (!ks.length) { tell(T('스캔·기준 양쪽을 다 찍은 데이텀이 하나 이상 있어야 합니다', 'At least one datum must be picked on both the scan and the reference')); return null; }
  const ns = ks.map(q => nrm3(DATUM[q].s.n)), nr = ks.map(q => nrm3(DATUM[q].r.n)), ps = ks.map(q => DATUM[q].s.c), qs = ks.map(q => DATUM[q].r.c);
  // 회전: A 법선은 그대로 맞추고(주), B 는 A 에 수직인 성분으로 돌림을 정함(2차). C 는 위치만(3차)
  let j = -1; for (let i = 1; i < ks.length; i++) if (Math.abs(dot3(ns[0], ns[i])) < 0.985 && Math.abs(dot3(nr[0], nr[i])) < 0.985) { j = i; break; }
  let R, warn = '';
  if (j > 0) {
    const fr = (a, b) => { const e2 = nrm3(sub3(b, mul3(a, dot3(a, b)))); return [a, e2, cross3(a, e2)]; };
    const Fs = fr(ns[0], ns[j]), Fr = fr(nr[0], nr[j]); R = new Array(9).fill(0);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) R[r * 3 + c] += Fr[k][r] * Fs[k][c];
    const da = Math.abs(Math.acos(Math.max(-1, Math.min(1, dot3(ns[0], ns[j])))) - Math.acos(Math.max(-1, Math.min(1, dot3(nr[0], nr[j]))))) * 180 / Math.PI;
    if (da > 5) warn = T(' · 주의: 스캔과 기준에서 ' + ks[0] + '–' + ks[j] + ' 사이 각이 ' + fx(da, 1) + '° 다릅니다 (짝이 맞는 면인지 보십시오)', ' · Warning: the ' + ks[0] + '–' + ks[j] + ' angle differs by ' + fx(da, 1) + '° between scan and reference (check the face pairing)');
  } else {
    const Rc = rOf(X), cur = nrm3(mv3(Rc, ns[0])), ax = cross3(cur, nr[0]), sn = Math.hypot(...ax), cs = dot3(cur, nr[0]);
    let Rm; if (sn < 1e-9) Rm = cs > 0 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : rotAx(Math.abs(cur[0]) < 0.9 ? cross3(cur, [1, 0, 0]) : cross3(cur, [0, 1, 0]), 180); else Rm = rotAx(ax, Math.atan2(sn, cs) * 180 / Math.PI);
    R = mm3(Rm, Rc);
  }
  // 이동: 스캔 중심은 지금 자리에 두고, 데이텀 면 방향으로만 옮겨 면이 겹치게 (최소 이동)
  const m = M[1], cl = [(m.lo[0] + m.hi[0]) / 2, (m.lo[1] + m.hi[1]) / 2, (m.lo[2] + m.hi[2]) / 2];
  const t0 = sub3(xp(X, cl), mv3(R, cl));
  const rows = [], bs = [], used = [];
  ks.forEach((q, i) => { // 앞 데이텀과 거의 나란하면 위치 조건이 겹치므로 뺌
    let r = nr[i]; rows.forEach(u => { r = sub3(r, mul3(u.o, dot3(r, u.o))); }); if (Math.hypot(...r) < 0.15) return;
    rows.push({ n: nr[i], o: nrm3(r) }); bs.push(dot3(nr[i], qs[i]) - dot3(nr[i], add3(mv3(R, ps[i]), t0))); used.push(q); });
  const Gm = rows.map(a => rows.map(b => dot3(a.n, b.n))); const lam = solveN(Gm, bs) || bs.map(() => 0);
  let t = t0.slice(); rows.forEach((a, i) => { t = add3(t, mul3(a.n, lam[i])); });
  const nx = xOf(R, t);
  pushX(); const r = await call('setx', { x: nx });
  DRES = ks.map((q, i) => { const n2 = nrm3(mv3(R, ns[i])); return { k: q, ang: Math.acos(Math.max(-1, Math.min(1, dot3(n2, nr[i])))) * 180 / Math.PI, dist: dot3(nr[i], sub3(add3(mv3(R, ps[i]), t), qs[i])), used: used.includes(q) }; });
  await afterX({ x: r.x || nx, rms: NaN, used: ks.join('·') }, 'datum');
  tell(T('데이텀 ', 'Datum ') + ks.join('·') + T(' 으로 맞췄습니다 (3-2-1)', ' alignment done (3-2-1)') + warn);
  return { x: X.slice(), res: DRES };
}

/* ───── 검사 판정 ───── */
let VC = null;
function verdict() {
  if (!DEV || !DEVST) return { pass: false, none: true };
  if (VC && VC.dev === DEV && VC.band === G.tolBand && VC.mean === G.tolMean) return VC.v;
  let k = 0; for (let i = 0; i < DEV.length; i++) { const d = DEV[i]; if (isFinite(d) && Math.abs(d) <= G.tolBand) k++; }
  const v = { pass: DEVST.absMean <= G.tolMean, absMean: DEVST.absMean, tolMean: G.tolMean, tolBand: G.tolBand, inBand: DEVST.n ? k / DEVST.n * 100 : NaN, mean: DEVST.mean, max: DEVST.max, min: DEVST.min, rms: DEVST.rms, sd: DEVST.sd, p95: DEVST.p95, p99: DEVST.p99, n: DEVST.n, nan: DEVST.nan };
  VC = { dev: DEV, band: G.tolBand, mean: G.tolMean, v }; return v;
}
function alignText() { if (!XLAST) return XH.length ? T('직접 바꿈', 'changed by hand') : T('정렬 안 함', 'not aligned');
  return ({ rough: T('자동 대략 맞춤', 'Auto rough'), feature: T('평면 특징 맞춤', 'Plane features'), best: T('Best-fit (점–면 ICP)', 'Best-fit (point-to-plane ICP)'), pairs: T('점 쌍 맞춤', 'Point pairs'), datum: T('데이텀 3-2-1 (', 'Datum 3-2-1 (') + XLAST.used + ')', move: T('직접 옮김', 'Moved by hand'), undo: T('되돌림', 'Undo'), reset: T('처음 자리', 'Reset') }[XLAST.kind] || XLAST.kind)
    + (isFinite(XLAST.rms) ? ' · RMS ' + fx(XLAST.rms, 4) + ' mm' : ''); }
/* 분포 그래프: 위 = 부호 있는 편차 히스토그램(색 = 편차 막대 색), 아래 = |편차| 누적 % */
function drawDist(x, X0, Y0, W, H) {
  x.save(); x.fillStyle = '#fff'; x.fillRect(X0, Y0, W, H);
  const v = verdict(); if (v.none) { x.restore(); return; }
  const B = nice(Math.max(v.p99 * 1.15, G.tolBand * 1.25, Math.abs(G.max), 1e-3)), nb = 60, hb = new Float64Array(nb);
  const st = Math.max(1, Math.floor(DEV.length / 400000)); let tot = 0;
  for (let i = 0; i < DEV.length; i += st) { const d = DEV[i]; if (!isFinite(d)) continue; let k = Math.floor((d + B) / (2 * B) * nb); k = Math.max(0, Math.min(nb - 1, k)); hb[k]++; tot++; }
  const pad = { l: 42, r: 10, t: 18, b: 30 }, h1 = Math.round(H * 0.58), h2 = H - h1;
  const pw = W - pad.l - pad.r, ph = h1 - pad.t - pad.b;
  let hm = 0; hb.forEach(c => { hm = Math.max(hm, c); }); const pm = tot ? hm / tot * 100 : 1; const top = nice(pm * 1.1);
  const xOfD = d => X0 + pad.l + (d + B) / (2 * B) * pw, yOfP = p => Y0 + pad.t + ph - p / top * ph;
  x.font = '11px system-ui,sans-serif'; x.fillStyle = '#0f172a'; x.textBaseline = 'middle';
  x.fillText(T('편차 분포 (스캔 점 %, 스캔 − 기준 mm)', 'Deviation distribution (% of scan points, scan − reference mm)'), X0 + pad.l, Y0 + 8);
  x.strokeStyle = '#e2e8f0'; x.lineWidth = 1; x.textAlign = 'right';
  for (let i = 0; i <= 4; i++) { const p = top * i / 4, y = Math.round(yOfP(p)) + 0.5; x.beginPath(); x.moveTo(X0 + pad.l, y); x.lineTo(X0 + pad.l + pw, y); x.stroke(); x.fillText(fx(p, p < 1 ? 2 : 1) + '%', X0 + pad.l - 4, y); }
  for (let k = 0; k < nb; k++) { if (!hb[k]) continue; const d0 = -B + k * 2 * B / nb, d1 = d0 + 2 * B / nb; x.fillStyle = devColor((d0 + d1) / 2); const y = yOfP(hb[k] / tot * 100); x.fillRect(xOfD(d0) + 0.5, y, Math.max(1, xOfD(d1) - xOfD(d0) - 1), Y0 + pad.t + ph - y); }
  x.textAlign = 'center'; x.fillStyle = '#0f172a';
  for (let i = -4; i <= 4; i++) { const d = B * i / 4, xx = xOfD(d); x.fillRect(xx, Y0 + pad.t + ph, 1, 4); x.fillText(sg(d, B >= 4 ? 1 : 2), xx, Y0 + pad.t + ph + 12); }
  const vl = (d, col, dash, lab) => { if (Math.abs(d) > B) return; const xx = Math.round(xOfD(d)) + 0.5; x.strokeStyle = col; x.setLineDash(dash); x.lineWidth = 1.5; x.beginPath(); x.moveTo(xx, Y0 + pad.t); x.lineTo(xx, Y0 + pad.t + ph); x.stroke(); x.setLineDash([]); if (lab) { x.fillStyle = col; x.fillText(lab, xx, Y0 + pad.t - 5); } };
  vl(-G.tolBand, '#dc2626', [4, 3], '−' + fx(G.tolBand, 1)); vl(G.tolBand, '#dc2626', [4, 3], '+' + fx(G.tolBand, 1)); vl(v.mean, '#0f172a', [], T('평균', 'mean'));
  // 아래: |d| 누적
  const Y1 = Y0 + h1, qh = h2 - 34, ab = []; for (let i = 0; i < DEV.length; i += st) { const d = DEV[i]; if (isFinite(d)) ab.push(Math.abs(d)); } ab.sort((a, b) => a - b);
  const xA = d => X0 + pad.l + d / B * pw, yA = p => Y1 + 14 + qh - p / 100 * qh;
  x.textAlign = 'left'; x.fillStyle = '#0f172a'; x.fillText(T('|편차| 누적 (이 값 안에 드는 점 %)', '|deviation| cumulative (% of points within)'), X0 + pad.l, Y1 + 4);
  x.strokeStyle = '#e2e8f0'; x.textAlign = 'right'; [0, 50, 100].forEach(p => { const y = Math.round(yA(p)) + 0.5; x.beginPath(); x.moveTo(X0 + pad.l, y); x.lineTo(X0 + pad.l + pw, y); x.stroke(); x.fillStyle = '#0f172a'; x.fillText(p + '%', X0 + pad.l - 4, y); });
  x.strokeStyle = '#1d4ed8'; x.lineWidth = 2; x.beginPath(); const n = ab.length;
  for (let i = 0; i <= 200; i++) { const d = B * i / 200; let lo = 0, hi = n; while (lo < hi) { const md = (lo + hi) >> 1; if (ab[md] <= d) lo = md + 1; else hi = md; } const p = n ? lo / n * 100 : 0; const xx = xA(d), yy = yA(p); if (i) x.lineTo(xx, yy); else x.moveTo(xx, yy); }
  x.stroke(); x.textAlign = 'center'; x.fillStyle = '#0f172a';
  for (let i = 0; i <= 4; i++) { const d = B * i / 4; x.fillText(fx(d, B >= 4 ? 1 : 2), xA(d), Y1 + 14 + qh + 11); }
  if (G.tolBand <= B) { const xx = Math.round(xA(G.tolBand)) + 0.5; x.strokeStyle = '#dc2626'; x.setLineDash([4, 3]); x.lineWidth = 1.5; x.beginPath(); x.moveTo(xx, Y1 + 14); x.lineTo(xx, Y1 + 14 + qh); x.stroke(); x.setLineDash([]); x.fillStyle = '#dc2626'; x.textAlign = 'left'; x.fillText('≤ ' + fx(G.tolBand, 1) + ' mm: ' + fx(v.inBand, 1) + '%', xx + 4, Y1 + 14 + qh * 0.35); }
  if (v.absMean <= B) { const xx = Math.round(xA(v.absMean)) + 0.5; x.strokeStyle = '#0f172a'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(xx, Y1 + 14); x.lineTo(xx, Y1 + 14 + qh); x.stroke(); x.fillStyle = '#0f172a'; x.textAlign = 'left'; x.fillText(T('|d| 평균 ', '|d| mean ') + fx(v.absMean, 3), xx + 4, Y1 + 14 + qh * 0.75); }
  x.restore();
}
function statRows(v) { return [[T('점 수', 'Points'), v.n.toLocaleString() + (v.nan ? ' (+' + v.nan.toLocaleString() + T(' 짝 없음', ' unmatched') + ')' : '')], [T('|편차| 평균', '|Dev.| mean'), fx(v.absMean, 3) + ' mm'], [T('평균 (부호)', 'Mean (signed)'), sg(v.mean, 3) + ' mm'], [T('표준편차', 'Std. dev.'), fx(v.sd, 3) + ' mm'], ['RMS', fx(v.rms, 3) + ' mm'],
  [T('최대 +', 'Max +'), sg(v.max, 3) + ' mm'], [T('최대 −', 'Max −'), sg(v.min, 3) + ' mm'], ['|d| 95%', fx(v.p95, 3) + ' mm'], ['|d| 99%', fx(v.p99, 3) + ' mm'], ['±' + fx(G.tolBand, 2) + T(' mm 안', ' mm within'), fx(v.inBand, 1) + ' %']]; }

/* ───── 창: 데이텀·옮기기·검사 ───── */
function winHead(w, k, title) { w.el.innerHTML = '<div class="hd"><span>' + title + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd"></div>'; dragHead(w, w.el.querySelector('.hd')); w.el.querySelector('[data-x]').onclick = () => closeWin(k); return w.el.querySelector('.bd'); }
function wireG(el, after) { el.querySelectorAll('[data-g]').forEach(i => { i.onchange = () => { G[i.dataset.g] = i.type === 'number' ? num(i.value, G[i.dataset.g]) : i.value; saveLS(); if (after) after(i.dataset.g); }; }); }
function buildDatumWin(w) {
  const bd = winHead(w, 'datum', T('데이텀 A·B·C — 면을 맞춰 3-2-1 정렬', 'Datums A·B·C — fit planes, 3-2-1 alignment'));
  const role = { A: T('1차 (기울기 2 + 높이 1)', 'Primary (2 tilts + 1 height)'), B: T('2차 (돌림 1 + 위치 1)', 'Secondary (1 rotation + 1 position)'), C: T('3차 (위치 1)', 'Tertiary (1 position)') };
  const cell = (k, sd) => { const d = DATUM[k][sd], on = TOOL === 'datum' && DT && DT.k === k && DT.side === sd;
    return '<td style="text-align:left">' + (d ? '✓ ' + d.cnt.toLocaleString() + T('점', ' pts') + ' · ' + T('평면도 ', 'flat. ') + fx(d.rms, 3) : '—') + ' <button class="b' + (on ? ' pri' : '') + '" data-p="' + k + ':' + sd + '">' + (on ? T('찍는 중', 'picking') : d ? T('다시', 'Re-pick') : T('찍기', 'Pick')) + '</button></td>'; };
  const rows = ['A', 'B', 'C'].map(k => { const n = datumNow(k); return '<tr><th title="' + esc(role[k]) + '">' + k + '</th>' + cell(k, 's') + cell(k, 'r') + '<td>' + (n ? fx(n.ang, 3) + '°<br>' + sg(n.dist, 3) : '') + '</td></tr>'; }).join('');
  const res = DRES && XLAST && XLAST.kind === 'datum' ? '<div class="res">' + T('맞춘 뒤 잔차 — ', 'Residuals after alignment — ') + DRES.map(r => r.k + ': ' + fx(r.ang, 3) + '° / ' + sg(r.dist, 3) + ' mm' + (r.used ? '' : T(' (위치 조건 겹쳐 뺌)', ' (position constraint redundant)'))).join(' · ') + '</div>' : '';
  bd.innerHTML = '<div>' + T('스캔(주황)과 기준(파랑)에서 서로 짝이 되는 <b>평평한 면</b>을 차례로 찍으면, 찍은 자리 둘레 점들로 평면을 맞춥니다. A·B·C 는 서로 거의 수직인 면이 좋습니다. 마커·스프레이로 고르게 잡힌 넓은 면을 고르십시오.', 'Click matching <b>flat faces</b> on the scan (orange) and the reference (blue); a plane is fitted to the points around each click. A, B and C should be roughly perpendicular. Pick wide faces that were scanned evenly (markers/spray).') + '</div>'
    + '<table><tr><th>' + T('데이텀', 'Datum') + '</th><th>' + T('스캔', 'Scan') + '</th><th>' + T('기준 (CAD)', 'Reference (CAD)') + '</th><th>' + T('지금 차이<br>각도 / 거리', 'Now<br>angle / dist') + '</th></tr>' + rows + '</table>'
    + '<div class="g"><span title="' + esc(T('찍은 자리에서 이 반지름 안 점으로 평면을 맞춥니다. 0 = 모델 크기의 4 %', 'Points within this radius of the click are fitted. 0 = 4 % of the model size')) + '">' + T('반지름 mm (0 자동)', 'Radius mm (0 auto)') + '</span><input type="number" min="0" step="1" data-g="dRad" value="' + G.dRad + '">'
    + '<span title="' + esc(T('찍은 면과 법선이 이 각 안인 점만 씁니다 (모서리 너머 면 빼기)', 'Only points whose normal is within this angle are used (excludes neighbouring faces)')) + '">' + T('법선 허용 °', 'Normal tol. °') + '</span><input type="number" min="1" max="45" data-g="dAng" value="' + G.dAng + '"></div>'
    + '<button class="b pri" data-a="align"' + (['A', 'B', 'C'].some(k => DATUM[k].s && DATUM[k].r) ? '' : ' disabled') + '>' + T('데이텀으로 맞추기 (3-2-1)', 'Align by datums (3-2-1)') + '</button>'
    + '<button class="b" data-a="seq">' + T('A부터 차례로 찍기', 'Pick A→C in order') + '</button><button class="b" data-a="clr">' + T('모두 지우기', 'Clear all') + '</button><button class="b" data-a="undo"' + (XH.length ? '' : ' disabled') + '>' + T('되돌리기', 'Undo') + '</button>'
    + res + '<div style="margin-top:4px;color:#475569">' + T('A 만 있으면 면 하나에 붙이기(기울기·높이), A·B 면 모서리에 붙이기, A·B·C 면 구석에 놓는 것과 같습니다 — 어셈블리의 면 맞춤 구속 3개와 같습니다.', 'A alone = seat on one face (tilt + height); A·B = against an edge; A·B·C = into a corner — the same as three face-contact constraints in an assembly.') + '</div>';
  wireG(bd);
  bd.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { const [k, sd] = b.dataset.p.split(':'); if (TOOL === 'datum' && DT && DT.k === k && DT.side === sd) { setTool(null); return; } startDatum(k, sd); }; });
  bd.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a;
    if (a === 'align') { if (TOOL === 'datum') setTool(null); datumAlign(); }
    else if (a === 'seq') { const nx = ['A', 'B', 'C'].find(q => !DATUM[q].s || !DATUM[q].r) || 'A'; startDatum(nx, DATUM[nx].s && !DATUM[nx].r ? 'r' : 's'); }
    else if (a === 'clr') { delNode('datums'); DRES = null; if (TOOL === 'datum') setTool(null); buildWin('datum'); }
    else if (a === 'undo') undoX(); }; });
}
function buildMoveWin(w) {
  const bd = winHead(w, 'move', T('스캔 옮기기 — Manipulation', 'Move Scan — Manipulation'));
  const eu = eulerXYZ(X), btn = (k, l) => '<button class="b" data-m="' + k + '" style="min-width:44px">' + l + '</button>';
  bd.innerHTML = '<div>' + T('스캔 부품은 Product 안 부품이라 어셈블리 <b>Manipulation</b>(끌어 옮기기·돌리기)·구속으로 옮길 수 있습니다. 아래 단추는 정해진 만큼 옮깁니다. 옮기면 편차가 다시 계산됩니다.', 'The scan is a component of the Product, so assembly <b>Manipulation</b> (drag move/rotate) and constraints move it. The buttons below move it by fixed steps. Deviation is recomputed after a move.') + '</div>'
    + '<button class="b pri" data-a="drag">' + T('어셈블리 Manipulation 으로 끌어 옮기기', 'Drag with assembly Manipulation') + '</button>'
    + '<fieldset><legend>' + T('정해진 만큼 (월드 축)', 'By steps (world axes)') + '</legend><div class="g"><span>' + T('이동 mm', 'Move mm') + '</span><input type="number" min="0" step="1" data-g="mvStep" value="' + G.mvStep + '"><span>' + T('회전 °', 'Rotate °') + '</span><input type="number" min="0" step="1" data-g="rotStep" value="' + G.rotStep + '"></div>'
    + '<table><tr><th></th><th>X</th><th>Y</th><th>Z</th></tr><tr><th>' + T('이동', 'Move') + '</th><td>' + btn('t0-', '−') + btn('t0+', '+') + '</td><td>' + btn('t1-', '−') + btn('t1+', '+') + '</td><td>' + btn('t2-', '−') + btn('t2+', '+') + '</td></tr>'
    + '<tr><th>' + T('회전', 'Rotate') + '</th><td>' + btn('r0-', '−') + btn('r0+', '+') + '</td><td>' + btn('r1-', '−') + btn('r1+', '+') + '</td><td>' + btn('r2-', '−') + btn('r2+', '+') + '</td></tr></table></fieldset>'
    + '<div>' + T('지금 이동', 'Translation') + ' (mm): <b>' + [3, 7, 11].map(i => fx(X[i], 3)).join(', ') + '</b><br>' + T('지금 회전', 'Rotation') + ' X·Y·Z (°): <b>' + eu.map(v => fx(v, 3)).join(', ') + '</b></div>'
    + '<button class="b" data-a="undo"' + (XH.length ? '' : ' disabled') + '>' + T('한 단계 되돌리기', 'Undo step') + '</button><button class="b" data-a="reset">' + T('처음 자리로', 'Reset') + '</button><button class="b" data-a="best">' + T('여기서 Best-fit', 'Best-fit from here') + '</button>';
  wireG(bd);
  bd.querySelectorAll('[data-m]').forEach(b => { b.onclick = () => { const k = b.dataset.m, i = +k[1], sg2 = k[2] === '+' ? 1 : -1, t = [0, 0, 0], r = [0, 0, 0]; if (k[0] === 't') t[i] = sg2 * G.mvStep; else r[i] = sg2 * G.rotStep; moveBy(t, r); }; });
  bd.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a;
    if (a === 'drag') { if (SCC == null) return tell(T('스캔 부품을 먼저 고르십시오', 'Pick the scan component first')); manipulate(); }
    else if (a === 'undo') undoX(); else if (a === 'reset') resetX(); else if (a === 'best') doBest(); }; });
}
function buildInspectWin(w) {
  const bd = winHead(w, 'inspect', T('검사 보고서 — 편차 분포·합격 판정', 'Inspection report — distribution · pass/fail'));
  const v = verdict();
  const info = [['insObj', T('대상 (품명·품번)', 'Part (name / no.)')], ['insDev', T('측정 장비', 'Instrument')], ['insTemp', T('측정 환경 (온도 등)', 'Environment (temp.)')], ['insWho', T('측정자', 'Inspector')]];
  bd.innerHTML = '<fieldset><legend>' + T('검사 정보', 'Inspection info') + '</legend><div class="g" style="grid-template-columns:auto 1fr">' + info.map(([k, l]) => '<span>' + l + '</span><input type="text" data-g="' + k + '" value="' + esc(G[k] || '') + '" style="width:100%">').join('') + '</div></fieldset>'
    + '<fieldset><legend>' + T('합격 기준', 'Acceptance') + '</legend><div class="g"><span title="' + esc(T('|실측 − 설계| 의 평균이 이 값 이내면 합격', 'Pass when the mean of |measured − design| is within this')) + '">' + T('|편차| 평균 ≤ mm', '|dev.| mean ≤ mm') + '</span><input type="number" min="0" step="0.1" data-g="tolMean" value="' + G.tolMean + '">'
    + '<span title="' + esc(T('분포 그래프에 빨간 선으로 그리고, 이 띠 안에 드는 점의 비율을 함께 적습니다', 'Drawn as red lines in the chart; the share of points inside is reported')) + '">' + T('분포 띠 ± mm', 'Band ± mm') + '</span><input type="number" min="0" step="0.1" data-g="tolBand" value="' + G.tolBand + '"></div></fieldset>'
    + (v.none ? '<div class="res">' + T('편차가 아직 없습니다. 정렬 뒤 편차를 계산하십시오.', 'No deviation yet. Align, then compute the deviation.') + ' <button class="b pri" data-a="dev">' + T('편차 계산', 'Compute deviation') + '</button></div>'
      : '<div class="res" style="font-size:14px;background:' + (v.pass ? '#dcfce7;border-color:#86efac' : '#fee2e2;border-color:#fca5a5') + '"><b style="font-size:16px;color:' + (v.pass ? '#15803d' : '#b91c1c') + '">' + (v.pass ? T('합격', 'PASS') : T('불합격', 'FAIL')) + '</b> — ' + T('|편차| 평균 ', '|dev.| mean ') + '<b>' + fx(v.absMean, 3) + ' mm</b> ' + (v.pass ? '≤' : '>') + ' ' + fx(G.tolMean, 2) + ' mm</div>'
        + '<canvas id="scdist" style="width:100%;height:300px;display:block;margin:6px 0;border:1px solid #cbd5e1;border-radius:3px"></canvas>'
        + '<table>' + statRows(v).map(r => '<tr><th style="text-align:left">' + r[0] + '</th><td>' + r[1] + '</td></tr>').join('') + '<tr><th style="text-align:left">' + T('정렬 방식', 'Alignment') + '</th><td>' + esc(alignText()) + '</td></tr></table>')
    + '<button class="b" data-a="dev">' + T('편차 다시 계산', 'Recompute') + '</button><button class="b pri" data-a="png"' + (v.none ? ' disabled' : '') + '>' + T('보고서 그림 (PNG)', 'Report image (PNG)') + '</button><button class="b" data-a="csv">' + T('보고서 표 (CSV)', 'Report table (CSV)') + '</button>';
  wireG(bd, k => { if (k === 'tolMean' || k === 'tolBand') { refreshUI(); buildWin('inspect'); } });
  bd.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a; if (a === 'dev') computeDev(true); else if (a === 'png') savePng(); else if (a === 'csv') saveReport(); }; });
  const c = $id('scdist'); if (c) { const d = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth || 420, H = c.clientHeight || 300; c.width = W * d; c.height = H * d; const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); drawDist(x, 0, 0, W, H); }
}
function reportCanvas() {
  const W = 1600, H = 1000, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); const v = verdict(), now = new Date(), pad = n => String(n).padStart(2, '0');
  x.fillStyle = '#1e3a5f'; x.fillRect(0, 0, W, 56); x.fillStyle = '#fff'; x.font = '600 24px system-ui,sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillText(T('3D 스캔 형상 검사 보고서', '3D scan shape inspection report'), 24, 28);
  x.font = '15px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText(now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + '  ·  Starworks Craft CAD', W - 24, 28);
  // 3D 그림 + 색 막대
  if (cv && gl) { drawNow(); const bw = 900, bh = 620, s = Math.min(bw / cv.width, bh / cv.height), dw = cv.width * s, dh = cv.height * s; x.drawImage(cv, 20 + (bw - dw) / 2, 120 + (bh - dh) / 2, dw, dh); x.strokeStyle = '#cbd5e1'; x.strokeRect(20.5, 120.5, bw, bh); }
  if (!v.none) { const bx = 940, by = 140, bh = 580; for (let i = 0; i < bh; i++) { const d = G.max - (i + 0.5) / bh * (G.max - G.min); x.fillStyle = devColor(d); x.fillRect(bx, by + i, 24, 1.2); } x.strokeStyle = '#334155'; x.strokeRect(bx + 0.5, by + 0.5, 23, bh - 1);
    x.fillStyle = '#0f172a'; x.font = '13px system-ui,sans-serif'; x.textAlign = 'left'; for (let i = 0; i <= 10; i++) { const d = G.max - i / 10 * (G.max - G.min); x.fillText(sg(d, 2), bx + 30, by + i / 10 * bh); } x.fillText('mm', bx, by - 12); }
  x.fillStyle = '#0f172a'; x.font = '15px system-ui,sans-serif'; x.textAlign = 'left';
  const L = [[T('대상', 'Part'), G.insObj || '—'], [T('측정 장비', 'Instrument'), G.insDev || '—'], [T('환경', 'Environment'), G.insTemp || '—'], [T('측정자', 'Inspector'), G.insWho || '—']];
  L.forEach((r, i) => { x.fillStyle = '#475569'; x.fillText(r[0], 24 + (i % 2) * 460, 76 + Math.floor(i / 2) * 22); x.fillStyle = '#0f172a'; x.fillText(String(r[1]).slice(0, 48), 124 + (i % 2) * 460, 76 + Math.floor(i / 2) * 22); });
  x.fillStyle = '#475569'; x.fillText(T('기준: ', 'Reference: ') + (M[0] ? M[0].name : '—') + '   ' + T('스캔: ', 'Scan: ') + (M[1] ? M[1].name + ' (' + M[1].nv.toLocaleString() + T('점', ' pts') + ')' : '—'), 24, 760);
  x.fillText(T('정렬: ', 'Alignment: ') + alignText(), 24, 784);
  const ds = ['A', 'B', 'C'].filter(k => DATUM[k].s && DATUM[k].r); if (ds.length) x.fillText(T('데이텀 평면도(스캔 RMS): ', 'Datum flatness (scan RMS): ') + ds.map(k => k + ' ' + fx(DATUM[k].s.rms, 3) + ' mm').join(' · ') + (DRES ? '   ' + T('맞춤 잔차: ', 'residuals: ') + DRES.map(r => r.k + ' ' + fx(r.ang, 2) + '°/' + sg(r.dist, 2)).join(' · ') : ''), 24, 808);
  // 오른쪽: 판정·통계·분포
  const RX = 1010;
  if (v.none) { x.fillStyle = '#0f172a'; x.font = '18px system-ui,sans-serif'; x.fillText(T('편차가 없습니다', 'No deviation'), RX, 140); return c; }
  x.fillStyle = v.pass ? '#dcfce7' : '#fee2e2'; x.fillRect(RX, 110, 570, 70); x.strokeStyle = v.pass ? '#16a34a' : '#dc2626'; x.lineWidth = 2; x.strokeRect(RX + 1, 111, 568, 68); x.lineWidth = 1;
  x.fillStyle = v.pass ? '#15803d' : '#b91c1c'; x.font = '700 30px system-ui,sans-serif'; x.fillText(v.pass ? T('합격', 'PASS') : T('불합격', 'FAIL'), RX + 18, 145);
  x.font = '17px system-ui,sans-serif'; x.fillStyle = '#0f172a'; x.fillText(T('|편차| 평균 ', '|dev.| mean ') + fx(v.absMean, 3) + ' mm ' + (v.pass ? '≤' : '>') + ' ' + fx(G.tolMean, 2) + ' mm', RX + 160, 145);
  x.font = '15px system-ui,sans-serif'; statRows(v).forEach((r, i) => { const cx = RX + (i % 2) * 290, cy = 205 + Math.floor(i / 2) * 24; x.fillStyle = '#475569'; x.fillText(r[0], cx, cy); x.fillStyle = '#0f172a'; x.textAlign = 'right'; x.fillText(r[1], cx + 270, cy); x.textAlign = 'left'; });
  drawDist(x, RX - 10, 330, 580, 520);
  x.fillStyle = '#64748b'; x.font = '13px system-ui,sans-serif'; x.fillText(T('편차 = 스캔 꼭짓점에서 기준 면까지 부호 거리(바깥 +). 색 범위 ', 'Deviation = signed distance from each scan vertex to the reference surface (outside +). Colour range ') + sg(G.min, 2) + ' ~ ' + sg(G.max, 2) + ' mm', 24, H - 24);
  return c;
}
function savePng() { if (!DEV) return tell(T('편차를 먼저 계산하십시오', 'Compute the deviation first')); const c = reportCanvas(); c.toBlob(b => { if (!b) return; b.arrayBuffer().then(a => dl((M[1] ? M[1].name.replace(/\.(stl|ply|obj)$/i, '') : 'scan') + '_inspection.png', 'image/png', new Uint8Array(a))); }, 'image/png'); }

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
    if (user && REFVIS) { setVis(RC, false); REFVIS = 0; if (inScan()) markBars(); }   // 기준이 스캔과 겹쳐 색을 가리므로(안쪽 −편차 자리) 편차를 보일 때는 기준을 숨김 — 기준 보기 단추로 다시 켬
    uploadDev(); buildBar(); refreshUI(); draw(); buildNote(true); if (WINS.inspect.open) buildWin('inspect');
    if (user) tell(T('편차: 평균 ', 'Deviation: mean ') + sg(DEVST.mean) + ' · RMS ' + fx(DEVST.rms) + ' · ' + T('최대 ', 'max ') + sg(DEVST.max) + ' / ' + sg(DEVST.min) + ' mm');
  } finally { busy(false); }
}
function stats() {
  let n = 0, s = 0, s2 = 0, sa = 0, mn = Infinity, mx = -Infinity, nan = 0;
  for (let i = 0; i < DEV.length; i++) { const d = DEV[i]; if (!isFinite(d)) { nan++; continue; } n++; s += d; s2 += d * d; sa += Math.abs(d); if (d < mn) mn = d; if (d > mx) mx = d; }
  const mean = n ? s / n : NaN; const sd = n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : NaN;
  const ab = []; const st = Math.max(1, Math.floor(n / 20000)); for (let i = 0; i < DEV.length; i += st) { const d = DEV[i]; if (isFinite(d)) ab.push(Math.abs(d)); } ab.sort((a, b) => a - b);
  const q = f => ab.length ? ab[Math.min(ab.length - 1, Math.floor(ab.length * f))] : NaN;
  DEVST = { n, nan, mean, absMean: n ? sa / n : NaN, sd, rms: n ? Math.sqrt(s2 / n) : NaN, min: mn, max: mx, p95: q(0.95), p99: q(0.99) };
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
function showBar(on) { BARVIS = on == null ? !BARVIS : !!on; buildBar(); drawTree(); if (inScan()) markBars(); if (!BARVIS) tell(T('편차 막대를 닫았습니다. 편차 단추나 트리의 편차 지도 줄을 두 번 누르면 다시 열립니다', 'Deviation bar closed. Reopen it with the Deviation button or by double-clicking the Deviation Map row')); }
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
  const al = XLAST && XLAST.kind === 'datum' ? T('데이텀 3-2-1', 'Datum 3-2-1') + ' (' + XLAST.used + ')' : XLAST && XLAST.kind === 'move' ? T('직접 옮김', 'Moved by hand') : XLAST && isFinite(XLAST.rms) ? ({ rough: T('자동 대략', 'Auto rough'), best: 'Best-fit', pairs: T('점 쌍', 'Point pairs') }[XLAST.kind] || '') + ' · RMS ' + fx(XLAST.rms, 4) : (XH.length ? T('바뀜', 'changed') : T('안 함', 'not aligned'));
  const kids = [];
  kids.push({ id: 'ref', k: 'ref', gl: '⬡', sw: '#b8c2d1', nm: T('기준 모델', 'Reference'), vl: M[0] ? M[0].name + ' (' + M[0].nt.toLocaleString() + ')' : T('— 열기', '— open'), hid: !REFVIS || !M[0] });
  const sc = { id: 'scan', k: 'scan', gl: '⬡', sw: '#edc78c', nm: T('스캔 모델', 'Scan'), vl: M[1] ? M[1].name + ' (' + M[1].nt.toLocaleString() + ')' : T('— 열기', '— open'), hid: !SCANVIS || !M[1], c: [] };
  if (DEV) sc.c.push({ id: 'dev', k: 'dev', gl: '▦', sw: 'linear-gradient(0deg,#2563eb,#22c55e,#ef4444)', nm: T('편차 지도', 'Deviation Map'), vl: 'RMS ' + fx(DEVST && DEVST.rms) + ' · ' + sg(DEVST && DEVST.max) + ' / ' + sg(DEVST && DEVST.min) + ' mm', hid: !DEVVIS });
  kids.push(sc);
  const alN = { id: 'align', k: 'align', gl: '⟲', nm: T('정렬', 'Alignment'), vl: al, c: [] };
  if (PAIRS.length) alN.c.push({ id: 'pairs', k: 'pairs', gl: '⚲', nm: T('점 쌍', 'Point Pairs'), vl: PAIRS.filter(p => p.s && p.r).length + '', c: PAIRS.map((p, i) => ({ id: 'pair:' + i, k: 'pair', gl: '•', nm: T('점 쌍.', 'Pair.') + (i + 1), vl: p.s && p.r ? (p.e != null ? T('잔차 ', 'error ') + fx(p.e, 3) : '') : T('찍는 중', 'picking') })) });
  const dks = ['A', 'B', 'C'].filter(q => DATUM[q].s || DATUM[q].r);
  if (dks.length) alN.c.unshift({ id: 'datums', k: 'datums', gl: '⚓', nm: T('데이텀', 'Datums'), vl: dks.join('·'), c: dks.map(q => { const d = DATUM[q]; return { id: 'datum:' + q, k: 'datum', gl: '▱', sw: '#f97316', nm: T('데이텀 ', 'Datum ') + q, vl: (d.s ? T('스캔 ✓', 'scan ✓') + ' ' + fx(d.s.rms, 3) : T('스캔 —', 'scan —')) + ' / ' + (d.r ? T('기준 ✓', 'ref ✓') : T('기준 —', 'ref —')) }; }) });
  kids.push(alN);
  if (DEV && DEVST) { const v = verdict(); kids.push({ id: 'inspect', k: 'inspect', gl: v.pass ? '✔' : '✖', sw: v.pass ? '#16a34a' : '#dc2626', nm: T('검사 판정', 'Inspection'), vl: (v.pass ? T('합격', 'PASS') : T('불합격', 'FAIL')) + ' · |d|' + T('평균 ', ' mean ') + fx(DEVST.absMean, 3) + ' ≤ ' + fx(G.tolMean, 2) + ' mm' }); }
  if (PROBES.length) kids.push({ id: 'probes', k: 'probes', gl: '⌖', nm: T('찍은 점', 'Probes'), vl: PROBES.length + '', c: PROBES.map((q, i) => ({ id: 'probe:' + i, k: 'probe', gl: '•', sw: devColor(q.d), nm: T('점.', 'Point.') + (i + 1), vl: sg(q.d) + ' mm' })) });
  return { id: 'doc', k: 'doc', gl: '⬢', nm: SCAN_DOC, c: kids };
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
  if (k === 'ref') { REFVIS = REFVIS ? 0 : 1; setVis(RC, !!REFVIS); } else if (k === 'scan') { SCANVIS = SCANVIS ? 0 : 1; setVis(SCC, !!SCANVIS); } else if (k === 'dev') DEVVIS = DEVVIS ? 0 : 1; else return false;
  refreshUI(); draw(); if (inScan()) markBars(); return true;
}
function delNode(id) {
  const [k, i] = (id || '').split(':');
  if (k === 'probe') PROBES.splice(+i, 1); else if (k === 'probes') PROBES.length = 0;
  else if (k === 'pair') { PAIRS.splice(+i, 1); PAIRNEXT = PAIRS.length && !PAIRS[PAIRS.length - 1].r ? 'r' : 's'; pairTask(); buildWin('align'); }
  else if (k === 'pairs') { PAIRS.length = 0; PAIRNEXT = 's'; pairTask(); buildWin('align'); }
  else if (k === 'datum' && DATUM[i]) { DATUM[i] = { s: null, r: null }; buildWin('datum'); }
  else if (k === 'datums') { ['A', 'B', 'C'].forEach(q => { DATUM[q] = { s: null, r: null }; }); buildWin('datum'); }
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
  if (k === 'datum' || k === 'datums') return openWin('datum');
  if (k === 'inspect') return openWin('inspect');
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
  if (k === 'align') { add('데이텀 A·B·C 창', 'Datums A·B·C', () => openWin('datum')); add('스캔 옮기기 (Manipulation)', 'Move Scan (Manipulation)', () => openWin('move'), !M[1]); }
  if (k === 'datum' || k === 'datums') { add('데이텀 창 열기', 'Open Datums', () => openWin('datum')); add('데이텀으로 맞추기 (3-2-1)', 'Align by Datums (3-2-1)', () => datumAlign()); }
  if (k === 'datum') { const q = id.split(':')[1]; add('스캔 쪽 다시 찍기', 'Re-pick on Scan', () => startDatum(q, 's')); add('기준 쪽 다시 찍기', 'Re-pick on Reference', () => startDatum(q, 'r')); }
  if (k === 'inspect' || k === 'dev') { add('검사 보고서 창', 'Inspection Report', () => openWin('inspect')); add('보고서 그림 저장 (PNG)...', 'Save Report Image (PNG)...', () => savePng()); }
  if (k === 'probe' || k === 'pair') add('그 자리로 화면 옮기기', 'Center View Here', () => centerOn(id));
  if (k === 'ref' || k === 'scan' || k === 'dev') add('이 모델로 화면 맞춤', 'Fit View to This', () => centerOn(id));
  if (k === 'probe' || k === 'pair' || k === 'probes' || k === 'pairs' || k === 'datum' || k === 'datums') { sep(); add(k === 'probes' || k === 'pairs' || k === 'datums' ? '모두 지우기' : '지우기 (Delete)', k === 'probes' || k === 'pairs' || k === 'datums' ? 'Delete All' : 'Delete (Delete)', () => delNode(id)); }
  if (k === 'doc') { add('전체 보기', 'Fit All', () => fit()); add('기준 열기...', 'Open Reference...', () => openStl(0)); add('스캔 열기...', 'Open Scan...', () => openStl(1)); add('보고서 저장 (CSV)...', 'Save Report (CSV)...', () => saveReport(), !DEV); }
  if (!it.length) return;
  const m = document.createElement('div'); m.className = 'scmenu';
  it.forEach(o => { if (!o) { m.append(document.createElement('hr')); return; } const d = document.createElement('div'); d.textContent = o.t; if (o.dis) d.className = 'dis'; d.onclick = () => { m.remove(); o.f(); }; m.append(d); });
  document.body.append(m); const r = m.getBoundingClientRect(); m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
  setTimeout(() => { const off = e => { if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off, true); } }; addEventListener('pointerdown', off, true); }, 0);
}
function cycleRef() { if (RC == null) return tell(T('기준 부품을 먼저 고르십시오', 'Pick the reference component first')); REFVIS = REFVIS ? 0 : 1; setVis(RC, !!REFVIS); refreshUI(); draw(); if (inScan()) markBars(); tell(T('기준 모델: ', 'Reference: ') + (REFVIS ? T('보임', 'shown') : T('숨김', 'hidden'))); }

/* ───── 창(정렬) ───── */
const WINS = { align: { open: false, el: null, x: 370, y: 10 }, datum: { open: false, el: null, x: 370, y: 10 }, move: { open: false, el: null, x: 370, y: 10 }, inspect: { open: false, el: null, x: 390, y: 24 } };
let WZ = 10;
function toggleWin(k) { WINS[k].open ? closeWin(k) : openWin(k); }
function openWin(k) {
  if (!inScan()) scanOn();
  const w = WINS[k]; w.open = true;
  if (!w.el) { w.el = document.createElement('div'); w.el.className = 'scw'; w.el.dataset.w = k; w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px'; (view || document.body).append(w.el); w.el.addEventListener('pointerdown', () => { w.el.style.zIndex = ++WZ; }, true); }
  w.el.style.zIndex = ++WZ;
  w.el.hidden = false;
  if (k === 'datum' && M[0] && M[1] && !DT) { const nx = ['A', 'B', 'C'].find(q => !DATUM[q].s || !DATUM[q].r); if (nx && !DATUM.A.s && !DATUM.A.r) { DT = { k: nx, side: DATUM[nx].s ? 'r' : 's' }; setTool('datum'); } }
  if (k === 'inspect' && !DEV && M[0] && M[1]) computeDev(true).then(() => buildWin('inspect'));
  buildWin(k); if (inScan()) markBars();
}
function closeWin(k) { const w = WINS[k]; w.open = false; if (w.el) w.el.hidden = true; if ((k === 'align' && TOOL === 'pairs') || (k === 'datum' && TOOL === 'datum') || (k === 'move' && TOOL === 'move')) setTool(null); if (k === 'datum') DT = null; if (k === 'edit') edEnd(); if (inScan()) markBars(); }
function dragHead(w, hd) { hd.onpointerdown = e => { if (e.target.closest('button')) return; hd.setPointerCapture(e.pointerId); const r = w.el.getBoundingClientRect(), pr = w.el.offsetParent.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
  hd.onpointermove = ev => { w.x = Math.max(0, Math.min(pr.width - 60, ev.clientX - pr.left - ox)); w.y = Math.max(0, Math.min(pr.height - 30, ev.clientY - pr.top - oy)); w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px'; };
  hd.onpointerup = () => { hd.onpointermove = null; }; }; }
function buildWin(k) {
  const w = WINS[k]; if (!w || !w.el || !w.open) return;
  if (k === 'datum') return buildDatumWin(w); if (k === 'move') return buildMoveWin(w); if (k === 'inspect') return buildInspectWin(w); if (k === 'edit') return buildEditWin(w); if (k === 'shape') return buildShapeWin(w); if (k === 'proj') return buildProjWin(w); if (k === 'c2c') return buildC2cWin(w); if (k === 'cmp') return buildCmpWin(w);
  if (k !== 'align') return;
  G.icpIt = G.icpIt == null ? 50 : G.icpIt; G.icpN = G.icpN == null ? 30000 : G.icpN; G.icpKeep = G.icpKeep == null ? 90 : G.icpKeep; G.icpMax = G.icpMax == null ? 0 : G.icpMax;
  const full = PAIRS.filter(p => p.s && p.r).length;
  const rows = PAIRS.map((p, i) => '<tr><td style="text-align:center">' + (i + 1) + '</td><td>' + (p.s ? p.sw.map(v => fx(v, 2)).join(', ') : '…') + '</td><td>' + (p.r ? p.r.map(v => fx(v, 2)).join(', ') : '…') + '</td><td>' + (p.e != null && p.s && p.r ? fx(p.e, 3) : (p.s && p.r ? fx(Math.hypot(...sub3(xp(X, p.s), p.r)), 3) : '')) + '</td></tr>').join('');
  const mx = '<table class="mx">' + [0, 1, 2].map(r => '<tr>' + [0, 1, 2, 3].map(c => '<td>' + fx(X[r * 4 + c], c === 3 ? 4 : 6) + '</td>').join('') + '</tr>').join('') + '<tr><td>0</td><td>0</td><td>0</td><td>1</td></tr></table>';
  const eu = eulerXYZ(X);
  const kn = XLAST ? ({ rough: T('자동 대략 맞춤', 'Auto rough'), best: 'Best-fit (ICP)', pairs: T('점 쌍 맞춤', 'Point pairs'), datum: T('데이텀 3-2-1', 'Datum 3-2-1'), move: T('직접 옮김', 'Moved by hand') }[XLAST.kind] || '') : '';
  w.el.innerHTML = '<div class="hd"><span>' + T('정렬 — 스캔을 기준에 맞추기', 'Alignment — fit the scan to the reference') + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd">'
    + '<fieldset><legend>① ' + T('점 쌍 맞춤 (대략, 3쌍 이상)', 'Point-pair alignment (rough, 3+ pairs)') + '</legend>'
    + '<div>' + T('스캔(주황) 위 한 점 → 기준(회색) 위 같은 자리, 순서대로 찍습니다. 서로 멀리 떨어진 특징점(모서리·구멍 가장자리)이 좋습니다.', 'Click a point on the scan (orange), then the same spot on the reference (gray). Use distinct, well-spread features (corners, hole edges).') + '</div>'
    + (PAIRS.length ? '<table><tr><th>#</th><th>' + T('스캔', 'Scan') + '</th><th>' + T('기준', 'Reference') + '</th><th>' + T('잔차', 'Error') + '</th></tr>' + rows + '</table>' : '')
    + '<button class="b' + (TOOL === 'pairs' ? ' pri' : '') + '" data-a="pick">' + (TOOL === 'pairs' ? T('찍는 중… (끝내기)', 'Picking… (stop)') : T('점 찍기 시작', 'Start picking')) + '</button>'
    + '<button class="b" data-a="undoPt"' + (PAIRS.length ? '' : ' disabled') + '>' + T('마지막 점 지우기', 'Remove last') + '</button><button class="b" data-a="clrPt"' + (PAIRS.length ? '' : ' disabled') + '>' + T('모두 지우기', 'Clear') + '</button>'
    + '<br><button class="b pri" data-a="pairs"' + (full >= 3 ? '' : ' disabled') + '>' + T('점 쌍으로 맞추기', 'Align by pairs') + ' (' + full + ')</button>'
    + '<label><input type="checkbox" data-c="pairBest"' + (G.pairBest ? ' checked' : '') + '> ' + T('이어서 Best-fit', 'then Best-fit') + '</label></fieldset>'
    + '<fieldset><legend>② ' + T('자동 맞춤 (평면 특징)', 'Auto alignment (plane features)') + '</legend><div>' + T('스캔의 큰 평면 두 개 사이 각과 같은 기준 평면 짝으로 돌리고 셋째 평면으로 옮긴 뒤, 3 mm 안 점이 가장 많은 경우를 고릅니다(뒤집힘·180° 돌림은 여기서 걸러짐). 평면이 적으면 주축 방법으로 넘어갑니다.', 'Rotates by matching the angle between two large scan planes to a reference plane pair, translates with a third plane, and keeps the case with the most points within 3 mm (flips and 180° turns are rejected here). Falls back to principal axes when there are few planes.') + '</div>'
    + '<button class="b pri" data-a="rough">' + T('자동 대략 맞춤', 'Auto rough align') + '</button><button class="b" data-a="feat" title="' + esc(T('가장 큰 맞은 면(윗면)을 기준 면에 딱 붙이고, 벽은 모두 같은 만큼 되게 가운데에 둡니다', 'Locks the largest matched face (top) onto the reference face and centres the walls evenly')) + '">' + T('특징 맞춤 (윗면 고정·가운데)', 'Feature fit (top locked, centred)') + '</button>'
    + (FEAT && FEAT.ok ? '<div class="res">' + T('1 / 3 / 10 mm 안 ', 'Within 1 / 3 / 10 mm ') + '<b>' + [FEAT.f1, FEAT.f3, FEAT.f10].map(v => Math.round(v * 100) + '%').join(' / ') + '</b>' + (FEAT.walls >= 3 ? ' · ' + T('벽 공통 편차 ', 'wall offset ') + '<b>' + sg(FEAT.wall, 2) + ' mm</b>' : '') + '</div>' : '') + '</fieldset>'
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
    else if (a === 'rough') doRough(); else if (a === 'feat') doFeature(true); else if (a === 'best') doBest(); else if (a === 'undo') undoX(); else if (a === 'reset') resetX();
    else if (a === 'copy') { const t = [0, 1, 2].map(r => [0, 1, 2, 3].map(c => X[r * 4 + c].toFixed(9)).join('\t')).join('\n') + '\n0\t0\t0\t1'; try { navigator.clipboard.writeText(t).then(() => tell(T('행렬을 복사했습니다', 'Matrix copied'))); } catch (e) { } }
  }; });
}

/* ───── 저장 ───── */
function dl(name, mime, u8) { if (window.SW && SW.download) return SW.download(name, mime, u8); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function exportScan() {
  const m = M[1]; if (!m) return tell(T('스캔 모델이 없습니다', 'No scan model'));
  if (!m.nt) { // 점구름은 정렬된 점구름 PLY(바이너리, x y z + 편차 있으면 색)로
    const nv = m.nv, col = DEV && DEV.length === nv; const h = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment Starworks Craft CAD aligned scan\nelement vertex ' + nv + '\nproperty float x\nproperty float y\nproperty float z\n' + (col ? 'property uchar red\nproperty uchar green\nproperty uchar blue\n' : '') + 'end_header\n');
    const rec = col ? 15 : 12, out = new Uint8Array(h.length + nv * rec), dv = new DataView(out.buffer); out.set(h);
    for (let i = 0; i < nv; i++) { const p = xp(X, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]), o = h.length + i * rec; for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, p[k], true); if (col) { const c = devRGB(DEV[i]); out[o + 12] = c[0] * 255; out[o + 13] = c[1] * 255; out[o + 14] = c[2] * 255; } }
    return dl(m.name.replace(/\.(stl|ply|obj)$/i, '') + '_aligned.ply', 'application/octet-stream', out);
  }
  const n = m.idx.length / 3, b = new ArrayBuffer(84 + 50 * n), dv = new DataView(b);
  const hd = 'Starworks Craft CAD aligned scan'; for (let i = 0; i < hd.length; i++) dv.setUint8(i, hd.charCodeAt(i)); dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) { const o = 84 + t * 50; const P = [0, 1, 2].map(k => { const i = m.idx[t * 3 + k] * 3; return xp(X, [m.pos[i], m.pos[i + 1], m.pos[i + 2]]); });
    const nn = nrm3(cross3(sub3(P[1], P[0]), sub3(P[2], P[0]))); [nn, ...P].forEach((v, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + j * 12 + k * 4, isFinite(v[k]) ? v[k] : 0, true); }); }
  dl(m.name.replace(/\.(stl|ply|obj)$/i, '') + '_aligned.stl', 'model/stl', new Uint8Array(b));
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
  const txt = '﻿' + L.join('\r\n'); dl(M[1].name.replace(/\.(stl|ply|obj)$/i, '') + '_deviation.csv', 'text/csv', new TextEncoder().encode(txt));
}

/* ───── 형상 찍기 (대표님 12/14 13:24 "자동 조립은 어렵고, 면을 찍어서 실린더냐 면이냐 원형이냐를 선택") ─────
   도구를 켜고 3D 에서 스캔(또는 설계) 면을 찍으면 작은 메뉴 [평면] [실린더] [원] → Rust(devcalc feat::pick)가 그 모형으로만 영역을 키워 맞춤.
   맞지 않으면 까닭을 알림(값을 지어내지 않음). 찍은 형상은 색으로 칠하고 값 라벨. 스캔 형상 하나 + 설계 형상 하나를 고르면 [맞추기]:
   평면 = 법선·면을 겹침, 실린더 = 축을 겹침(축 방향 이동은 자유), 원 = 중심·축을 겹침. 스캔 부품 자리를 옮김(되돌리기 = 정렬 되돌리기). */
WINS.shape = { open: false, el: null, x: -1, y: 60 };
const SH = { list: [], seq: 0, menu: null };
const SHCOL = { plane: [0.16, 0.45, 0.95], hole: [0.1, 0.7, 0.3], boss: [0.1, 0.7, 0.3], circle: [0.95, 0.45, 0.08], plate: [0.58, 0.2, 0.92] };
const shName = k => ({ plane: T('평면', 'Plane'), hole: T('실린더(구멍)', 'Cylinder (hole)'), boss: T('실린더(축)', 'Cylinder (boss)'), circle: T('원', 'Circle'), plate: T('판재', 'Plate') })[k] || k;
const shCls = k => (k === 'hole' || k === 'boss') ? 'cyl' : k === 'plate' ? 'plane' : k;   // 판재는 찍은 면을 평면으로 맞춤
const rotOf = (k, a) => { const [x, y, z] = k, c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
const unit3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function shWorld(f) { const x = f.slot ? X : null, c0 = f.r.ca || f.r.c; return { c: x ? xp(x, c0) : c0, n: unit3(x ? mv3(rOf(x), f.r.n) : f.r.n) }; }
function shVal(f) { const r = f.r;
  if (r.kind === 'plane') return T('넓이 ', 'area ') + Math.round(r.area).toLocaleString() + ' mm² · ' + fx(r.ext[0], 1) + '×' + fx(r.ext[1], 1) + ' · ' + T('평면도 ', 'flatness ') + fx(4 * r.rms, 3);
  if (r.kind === 'plate') return T('두께 ', 't ') + fx(r.t, 3) + ' (±' + fx(r.tsd, 3) + ') · ' + (r.std != null ? T('표준 ', 'std ') + fx(r.std, 1) : T('표준 판재 아님', 'not a std gauge')) + ' · ' + T('평행 ', 'parallel ') + fx(r.ang, 2) + '° · ' + fx(r.ext[0], 1) + '×' + fx(r.ext[1], 1);
  if (r.kind === 'circle') return 'Ø' + fx(r.dia, 3) + (r.from === 'edge' ? T(' (테두리)', ' (edge)') : T(' (원통 단면)', ' (cyl. section)'));
  return 'Ø' + fx(r.dia, 3) + ' · ' + T('길이 ', 'len ') + fx(r.len, 1) + ' · ' + T('호 ', 'arc ') + Math.round(r.arc) + '°'; }
async function shEnsure() {
  if (M[0] || M[1]) return true;
  if (guessRoles()) return ensure2();
  const ex = engState(); const L = (ex && ex.scan && ex.scan.comps || []).filter(c => (c.nt || 0) > 0);
  if (L.length === 1) { CMP = ex.scan.comps; await setRole('scan', L[0].id); return !!M[1]; }
  tell(T('Product 안에 STL·스캔 부품이 없습니다', 'No STL / scan component in the Product')); return false;
}
async function shToggle() { if (TOOL === 'shape') { setTool(null); shMenu(null); return; } if (!inScan()) scanOn(); if (!(await shEnsure())) return; setTool('shape'); openWin('shape'); }
async function shClick(cx, cy) {
  const hs = []; for (const k of [0, 1]) { if (!M[k] || !M[k].nt) continue; const h = await pickSlot(k, cx, cy); if (h) hs.push([h.t, k, h]); }
  hs.sort((a, b) => a[0] - b[0]); if (!hs.length) { shMenu(null); return tell(T('스캔이나 설계 면 위를 찍으십시오', 'Click on a scan or design face')); }
  const [, slot, h] = hs[0]; shMenu({ cx, cy, slot, tri: h.tri, p: slot ? h.pl : h.p });
}
function shMenu(o) {
  if (SH.menu) { SH.menu.remove(); SH.menu = null; } if (!o) return;
  const d = document.createElement('div'); d.className = 'scmenu'; SH.menu = d;
  d.style.cssText = 'position:fixed;z-index:60;left:' + (o.cx + 8) + 'px;top:' + (o.cy + 8) + 'px;background:#fff;border:1px solid #64748b;border-radius:4px;box-shadow:0 3px 10px rgba(15,23,42,.3);padding:4px;font-size:13px;display:flex;flex-direction:column;gap:2px;min-width:150px';
  d.innerHTML = '<div style="font-size:11px;color:#475569;padding:0 4px">' + (o.slot ? T('스캔', 'Scan') : T('설계(기준)', 'Design (ref)')) + T(' 면을 무엇으로?', ' face as…') + '</div>'
    + [['0', T('평면', 'Plane'), '#2563eb'], ['1', T('실린더 (구멍·축)', 'Cylinder (hole/boss)'), '#16a34a'], ['2', T('원 (구멍 테두리·단면)', 'Circle (hole edge/section)'), '#ea580c'], ['3', T('판재 (두께·표준 판재)', 'Plate (thickness · std gauge)'), '#9333ea']].map(([k, l, c]) => '<button class="b" data-k="' + k + '" style="text-align:left;border-left:4px solid ' + c + '">' + l + '</button>').join('')
    + '<button class="b" data-k="x" style="text-align:left">' + T('취소 (Esc)', 'Cancel (Esc)') + '</button>';
  document.body.append(d);
  d.querySelectorAll('[data-k]').forEach(b => { b.onclick = e => { e.stopPropagation(); const k = b.dataset.k; shMenu(null); if (k !== 'x') shFit(o.slot, o.tri, +k, o.p); }; });
}
async function shFit(slot, tri, kind, p) {
  busy(true, T('형상 맞추는 중…', 'Fitting shape…'));
  try { const r = await call('fpick', { slot, tri, kind, p });
    if (!r || !r.ok) { tell(T('맞지 않습니다: ', 'Does not fit: ') + ((r && r.why) || '')); return null; }
    if (r.kind === 'plate') { r.area = r.area_a; r.rms = r.flat_a / 4; }   // 판재: 찍은 면 넓이·RMS
    const f = { id: ++SH.seq, slot, r, tris: r.tris || null, on: false, ib: null, n: 0 };
    if (gl && f.tris && f.tris.length && M[slot] && M[slot].idx) { const I = M[slot].idx, a = new Uint32Array(f.tris.length * 3); for (let i = 0; i < f.tris.length; i++) { const t = f.tris[i] * 3; a[i * 3] = I[t]; a[i * 3 + 1] = I[t + 1]; a[i * 3 + 2] = I[t + 2]; }
      f.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); f.n = a.length; }
    delete r.tris; SH.list.push(f);
    // 고르기: 같은 쪽(스캔·설계)에서 마지막 것 하나만 켬
    SH.list.forEach(q => { if (q.slot === slot) q.on = q === f; });
    tell('F' + f.id + ' ' + (slot ? T('스캔 ', 'scan ') : T('설계 ', 'design ')) + shName(r.kind) + ': ' + shVal(f) + ' · RMS ' + fx(r.rms, 3) + ' mm');
    buildWin('shape'); draw(); return f;
  } finally { busy(false); }
}
function shPair() { const a = SH.list.find(q => q.on && q.slot === 1), b = SH.list.find(q => q.on && q.slot === 0); if (!a || !b) return null; const ka = shCls(a.r.kind), kb = shCls(b.r.kind);
  const ok = ka === kb || (ka === 'cyl' && kb === 'circle') || (ka === 'circle' && kb === 'cyl'); return ok ? [a, b] : null; }
async function shMate() {
  const pr = shPair(); if (!pr) return tell(T('스캔 형상 하나와 같은 종류의 설계 형상 하나를 고르십시오', 'Pick one scan shape and one design shape of the same kind'));
  const [a, b] = pr, A = shWorld(a), B = shWorld(b), ka = shCls(a.r.kind), kb = shCls(b.r.kind);
  let nb = B.n; if (dot3(A.n, nb) < 0) nb = mul3(nb, -1);
  const ax = cross3(A.n, nb), s = Math.hypot(ax[0], ax[1], ax[2]), ang = Math.atan2(s, dot3(A.n, nb));
  const R = s > 1e-12 ? rotOf(unit3(ax), ang) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const d = sub3(B.c, A.c); let t;
  if (ka === 'plane') t = mul3(nb, dot3(d, nb));
  else if (ka === 'circle' && kb === 'circle') t = d;
  else t = sub3(d, mul3(nb, dot3(d, nb)));   // 실린더: 축에 수직으로만 (축 방향은 자유)
  // p → R(p − A.c) + A.c + t
  const D = xOf(R, add3(sub3(A.c, mv3(R, A.c)), t));
  pushX(); X = x34mul(D, X); const r = await call('setx', { x: X }); await afterX({ x: r && r.x ? r.x : X, rms: NaN }, 'shape');
  tell(T('형상 맞추기: ', 'Shape mate: ') + 'F' + a.id + ' → F' + b.id + ' (' + shName(a.r.kind) + ') · ' + T('돌림 ', 'rot ') + fx(ang * 180 / Math.PI, 2) + '° · ' + T('이동 ', 'move ') + fx(Math.hypot(t[0], t[1], t[2]), 3) + ' mm');
  buildWin('shape'); draw();
}
function shDel(id) { const i = SH.list.findIndex(q => q.id === id); if (i < 0) return; const f = SH.list[i]; if (f.ib && gl) gl.deleteBuffer(f.ib); SH.list.splice(i, 1); buildWin('shape'); draw(); }
function shCsv() { const L = [['F', T('대상', 'side'), T('종류', 'kind'), 'dia', 'len', 'arc', 'area', 't', 'std_t', 'parallel_deg', 'cx', 'cy', 'cz', 'nx', 'ny', 'nz', 'rms'].join(',')];
  SH.list.forEach(f => { const w = shWorld(f), r = f.r; L.push(['F' + f.id, f.slot ? 'scan' : 'design', r.kind, r.dia ?? '', r.len ?? '', r.arc ?? '', r.area ?? '', r.t ?? '', r.std ?? '', r.ang ?? '', ...w.c.map(v => (+v).toFixed(4)), ...w.n.map(v => (+v).toFixed(5)), r.rms].join(',')); });
  return L.join('\n') + '\n'; }
function shDraw() {
  const vis = SH.list.filter(f => f.ib && f.n && M[f.slot] && M[f.slot].gl && M[f.slot].nt); if (!vis.length || !gl) return;
  gl.uniform1i(LOC.uMode, 0); gl.uniform1i(LOC.uFlat, 0); gl.uniform1f(LOC.uSel, 0); gl.uniform1f(LOC.uA, 1);
  // 엔진이 그린 형상의 깊이를 여기 캔버스에도 채운 뒤(색은 안 씀) 칠함 — 뒤에 가린 곳은 안 보이게
  gl.colorMask(false, false, false, false);
  [...new Set(vis.map(f => f.slot))].forEach(s => { const m = M[s]; gl.uniformMatrix4fv(LOC.uM, false, s ? m4.ofX(X) : m4.I); gl.bindVertexArray(m.gl.vao); gl.drawElements(gl.TRIANGLES, m.idx.length, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); });
  gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
  vis.forEach(f => { const m = M[f.slot], c = SHCOL[f.r.kind] || [0.9, 0.2, 0.2]; gl.uniformMatrix4fv(LOC.uM, false, f.slot ? m4.ofX(X) : m4.I); gl.uniform3fv(LOC.uCol, f.on ? c.map(v => Math.min(1, v * 1.25)) : c);
    gl.bindVertexArray(m.gl.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, f.ib); gl.drawElements(gl.TRIANGLES, f.n, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.gl.bufs[3]); gl.bindVertexArray(null); });
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LESS);
}
function shLabels() { let h = '';
  SH.list.forEach(f => { const w = shWorld(f), s = project(w.c); if (!s) return; const c = SHCOL[f.r.kind] || [1, 0, 0], col = 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')';
    h += '<div class="pl" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px"><span class="bx" style="border-color:' + col + ';box-shadow:inset 4px 0 0 ' + col + (f.on ? ';font-weight:700' : '') + '">F' + f.id + ' ' + shName(f.r.kind) + (f.r.dia ? ' Ø' + fx(f.r.dia, 2) : '') + (f.r.kind === 'plate' ? ' t' + fx(f.r.t, 2) + (f.r.std != null ? ' (' + fx(f.r.std, 1) + ')' : '') : '') + '</span></div>'; });
  return h; }
function buildShapeWin(w) {
  const pr = shPair();
  const rows = SH.list.map(f => '<tr><td><input type="checkbox" data-on="' + f.id + '"' + (f.on ? ' checked' : '') + '></td><td>F' + f.id + '</td><td>' + (f.slot ? T('스캔', 'Scan') : T('설계', 'Design')) + '</td><td>' + esc(shName(f.r.kind)) + '</td><td style="text-align:left">' + esc(shVal(f)) + '</td><td>' + fx(f.r.rms, 3) + '</td><td><button class="b" data-del="' + f.id + '" title="' + esc(T('지우기', 'Delete')) + '">×</button></td></tr>').join('');
  w.el.innerHTML = '<div class="hd"><span>' + T('형상 찍기 (평면·실린더·원·판재)', 'Pick Shapes (plane · cylinder · circle · plate)') + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd" style="max-width:520px">'
    + '<div class="muted" style="font-size:11px;margin-bottom:4px">' + T('찍기를 켜고 3D 에서 스캔이나 설계 면을 찍은 뒤 평면·실린더·원·판재 중 고르십시오. 판재는 반대쪽 평행 면을 찾아 두께와 표준 판재 두께를 알려 줍니다. 스캔 형상 하나와 설계 형상 하나에 ☑ 하면 그 형상끼리 맞춥니다.', 'Turn picking on, click a scan or design face in 3D, then choose plane, cylinder, circle or plate. Tick one scan shape and one design shape to mate them.') + '</div>'
    + '<button class="b' + (TOOL === 'shape' ? ' on' : '') + '" data-a="tool">' + (TOOL === 'shape' ? T('찍는 중… (Esc 끝)', 'Picking… (Esc to stop)') : T('찍기 켜기', 'Start picking')) + '</button>'
    + (SH.list.length ? '<table style="margin-top:6px"><tr><th>☑</th><th>#</th><th>' + T('대상', 'Side') + '</th><th>' + T('종류', 'Kind') + '</th><th>' + T('값 (mm)', 'Values (mm)') + '</th><th>RMS</th><th></th></tr>' + rows + '</table>' : '<div class="muted" style="margin-top:6px">' + T('아직 찍은 형상이 없습니다', 'No shapes picked yet') + '</div>')
    + '<div style="margin-top:6px"><button class="b pri" data-a="mate"' + (pr ? '' : ' disabled') + ' title="' + esc(T('평면: 면 겹침 · 실린더: 축 겹침(축 방향 자유) · 원: 중심 겹침', 'Plane: faces coincide · Cylinder: axes coincide (free along axis) · Circle: centres coincide')) + '">' + T('고른 형상 맞추기 (스캔 → 설계)', 'Mate picked shapes (scan → design)') + '</button>'
    + '<button class="b" data-a="undo">' + T('정렬 되돌리기', 'Undo alignment') + '</button>' + (SH.list.length ? '<button class="b" data-a="csv">' + T('목록 저장 (CSV)', 'Save list (CSV)') + '</button><button class="b" data-a="clear">' + T('모두 지우기', 'Clear all') + '</button>' : '') + '</div></div>';
  if (w.x < 0 && view) { w.x = Math.max(0, view.clientWidth - 560); w.el.style.left = w.x + 'px'; }
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin('shape');
  w.el.querySelectorAll('[data-on]').forEach(i => { i.onchange = () => { const f = SH.list.find(q => q.id === +i.dataset.on); if (!f) return; if (i.checked) SH.list.forEach(q => { if (q.slot === f.slot) q.on = false; }); f.on = i.checked; buildWin('shape'); draw(); }; });
  w.el.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => shDel(+b.dataset.del); });
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a;
    if (a === 'tool') shToggle(); else if (a === 'mate') shMate(); else if (a === 'undo') undoX();
    else if (a === 'csv') pjSave(((compOf(SCC) || compOf(RC) || {}).name || 'shapes').replace(/[\\/:*?"<>|\s()]+/g, '_') + '_형상.csv', 'text/csv', new TextEncoder().encode('\ufeff' + shCsv()));
    else if (a === 'clear') { SH.list.forEach(f => { if (f.ib && gl) gl.deleteBuffer(f.ib); }); SH.list.length = 0; buildWin('shape'); draw(); } }; });
}

/* ───── 스캔 메쉬 고치기 (12/11 대표님 V224: "스캔된 메시를 골라서 지울 수 있게, 내가 컨트롤") ─────
   고칠 대상 = 스캔 부품(SCC). 계산(고르기·지우기·되돌리기)은 devcalc(Rust). 고치는 동안은 이 겹 캔버스가 스캔을 그리고 엔진 부품은 잠시 숨김.
   도구: 상자 · 올가미 · 브러시(화면 원) · 이어진 조각(찍기) / 튄 조각 자동 · 반대로 · 풀기 / Delete 지우기 · Ctrl+Z 되돌리기
   Shift = 더하기, Ctrl = 빼기. "보이는 것만"이 켜져 있으면 앞에 보이는 면·점만 고름(Rust 소프트웨어 깊이 그림). 창을 닫거나 '부품에 반영'을 누르면 엔진 부품이 바뀜 */
WINS.edit = { open: false, el: null, x: -1, y: 10 };
const ED = { on: false, tool: 'box', front: true, brush: 28, ratio: 5, pr: 0, pk: 3, n: 0, undo: 0, sel: null, selBuf: null, dirty: false, hid: false, busy: false };
const edTotal = () => { const m = M[1]; return m ? (m.nt || m.nv) : 0; };
const edUnit = () => (M[1] && !M[1].nt ? T('점', 'points') : T('삼각형', 'triangles'));
async function edStart() {
  if (!inScan()) scanOn();
  if (SCC == null) {
    const ex = engState(), sid = ex && ex.asm && ex.asm.sel ? ex.asm.sel.id : null;
    const sc = CMP.filter(c => SCAN_RE.test(c.src || ''));
    const id = compOf(sid) && sid !== RC ? sid : (sc.filter(c => c.id !== RC).length === 1 ? sc.filter(c => c.id !== RC)[0].id : null);
    if (id == null) { closeWin('edit'); pickRole('scan'); tell(T('고칠 스캔 부품을 3D 나 트리에서 찍은 뒤 다시 [스캔 메쉬 고치기]를 누르십시오', 'Click the scan component to edit, then press [Edit Scan Mesh] again')); return false; }
    await setRole('scan', id);
  }
  if (!M[1]) { if (!busyN) loadRoles(); busy(true, T('스캔 형상을 받는 중…', 'Loading the scan mesh…')); try { for (let i = 0; i < 600 && !M[1]; i++) await new Promise(r => setTimeout(r, 100)); } finally { busy(false); } }
  if (!M[1]) { closeWin('edit'); tell(T('스캔 형상을 읽지 못했습니다', 'Could not load the scan mesh')); return false; }
  ED.on = true; ED.n = 0; ED.sel = null; ED.dirty = false;
  const r = await call('edit', { f: 'reset', slot: 1 }); ED.undo = r && r.undo || 0;
  if (SCC != null) { ED.hid = true; setVis(SCC, false); }
  try { SW.cmd('SelectFeatures', { ids: [] }); } catch (e) { }   // 어셈블리의 '고른 부품 Delete = 부품 지우기' 글쇠가 먼저 받지 않게
  if (TOOL !== 'edit') setTool('edit');
  edTask(); buildWin('edit'); draw(); edFocus();
  tell(T('스캔 고치기: 왼쪽 끌기로 고르고 Delete 로 지웁니다 · Shift 더하기 · Ctrl 빼기 · Ctrl+Z 되돌리기 · 회전은 오른쪽 끌기', 'Edit scan: left-drag to select, Delete to remove · Shift add · Ctrl subtract · Ctrl+Z undo · right-drag rotates'));
  return true;
}
function edEnd() {
  if (!ED.on) return; ED.on = false; if (EDK && document.activeElement === EDK) EDK.blur();
  if (ED.dirty) edApply(true);
  if (ED.hid && SCC != null) setVis(SCC, true); ED.hid = false;
  if (TOOL === 'edit') setTool(null);
  ED.sel = null; ED.n = 0; edBand(null); edTask(); draw();
}
function edTask() {
  const tk = $id('sctask'); if (!tk) return;
  if (!ED.on) { if (!TOOL) tk.style.display = 'none'; return; }
  tk.style.display = 'block';
  const tn = { box: T('상자', 'Box'), lasso: T('올가미', 'Lasso'), brush: T('브러시', 'Brush'), piece: T('이어진 조각', 'Connected piece') }[ED.tool];
  tk.textContent = T('스캔 고치기 [' + tn + ']: 왼쪽 ' + (ED.tool === 'piece' ? '찍기' : '끌기') + ' = 고르기 · Shift 더하기 · Ctrl 빼기 · Delete 지우기 · Ctrl+Z 되돌리기 · 고른 ' + ED.n.toLocaleString() + ' / ' + edTotal().toLocaleString(),
    'Edit scan [' + tn + ']: left ' + (ED.tool === 'piece' ? 'click' : 'drag') + ' = select · Shift add · Ctrl subtract · Delete remove · Ctrl+Z undo · selected ' + ED.n.toLocaleString() + ' / ' + edTotal().toLocaleString());
}
function edGot(r, what) {
  if (!r || !r.ok) { tell(T('고르기 실패', 'Selection failed') + (r && r.error ? ' (' + r.error + ')' : '')); return; }
  ED.n = r.n | 0; ED.undo = r.undo | 0; ED.sel = r.sel || null;
  if (gl && ED.sel) { if (!ED.selBuf) ED.selBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ED.selBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ED.sel, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); }
  if (what) tell(what + ' — ' + T('고른 ', 'selected ') + ED.n.toLocaleString() + ' / ' + edTotal().toLocaleString() + ' ' + edUnit());
  edTask(); buildWin('edit'); draw();
}
function edMat() { const { PV, w, h } = matrices(); return { m: Array.from(m4.mul(PV, m4.ofX(X))), w, h }; }
async function edPoly(poly, mode, what) {
  if (!M[1] || ED.busy) return; ED.busy = true;
  try { const { m, w, h } = edMat(); edGot(await call('edit', { f: 'poly', slot: 1, m, w, h, poly, mode, front: ED.front }), what); } finally { ED.busy = false; }
}
async function edPiece(cx, cy, mode) {
  const h = await pickSlot(1, cx, cy); if (!h) return tell(T('스캔 위를 찍으십시오', 'Click on the scan'));
  edGot(await call('edit', { f: 'conn', slot: 1, i: h.tri, mode }), T('이어진 조각', 'Connected piece'));
}
async function edSmall() {
  if (!M[1]) return; const m = M[1];
  const diag = Math.hypot(m.hi[0] - m.lo[0], m.hi[1] - m.lo[1], m.hi[2] - m.lo[2]);
  const r = ED.pr > 0 ? ED.pr : 3 * diag / Math.sqrt(Math.max(1, m.nv));
  busy(true, T('튄 조각 찾는 중…', 'Finding stray pieces…')); await tick();
  try { const q = await call('edit', { f: 'small', slot: 1, ratio: Math.max(0.0001, ED.ratio / 100), r, k: ED.pk, mode: 1 });
    edGot(q, m.nt ? T('튄 조각 ', 'Stray pieces ') + (q && q.picked | 0) + ' / ' + T('조각 ', 'pieces ') + (q && q.pieces | 0) : T('외톨이 점 (반지름 ', 'Isolated points (radius ') + fx(r, 2) + ' mm)'); } finally { busy(false); }
}
async function edSimple(f, what) { if (!M[1]) return; edGot(await call('edit', { f, slot: 1 }), what); }
function edMesh(r) {
  const m = M[1]; if (!m) return;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < r.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = r.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  Object.assign(m, { nt: r.nt, nv: r.nv, pos: r.pos, nrm: r.nrm, idx: r.idx, lo, hi });
  upload(1); DEV = null; DEVST = null; PROBES.length = 0; uploadDev();
  ED.sel = null; ED.n = 0; ED.undo = r.undo | 0; ED.dirty = true;
  edTask(); buildWin('edit'); refreshUI(); draw();
}
async function edDel() {
  if (!M[1]) return; if (!ED.n) return tell(T('먼저 지울 곳을 고르십시오', 'Select what to remove first'));
  const n0 = edTotal(), k = ED.n;
  busy(true, T('지우는 중…', 'Removing…')); await tick();
  try { const r = await call('edit', { f: 'del', slot: 1 }); if (!r || !r.ok) return tell(T('지우기 실패', 'Remove failed'));
    edMesh(r); tell(T('지움: ', 'Removed: ') + k.toLocaleString() + ' ' + edUnit() + ' (' + n0.toLocaleString() + ' → ' + edTotal().toLocaleString() + ')' + T(' · Ctrl+Z 되돌리기', ' · Ctrl+Z to undo')); } finally { busy(false); }
}
async function edUndo() {
  const r = await call('edit', { f: 'undo', slot: 1 });
  if (!r || !r.ok) return tell(T('되돌릴 것이 없습니다', 'Nothing to undo'));
  edMesh(r); tell(T('되돌렸습니다: ', 'Undone: ') + edTotal().toLocaleString() + ' ' + edUnit());
}
/* 지금 스캔을 PLY(바이너리, 원래 부품 좌표) 바이트로: 메쉬 = 점+면, 점구름 = 점+법선 */
function edPly() {
  const m = M[1], pts = !m.nt;
  const h = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment Starworks Craft CAD edited scan\nelement vertex ' + m.nv + '\nproperty float x\nproperty float y\nproperty float z\n' + (pts ? 'property float nx\nproperty float ny\nproperty float nz\n' : '') + (pts ? '' : 'element face ' + m.nt + '\nproperty list uchar int vertex_indices\n') + 'end_header\n');
  const vr = pts ? 24 : 12, out = new Uint8Array(h.length + m.nv * vr + (pts ? 0 : m.nt * 13)), dv = new DataView(out.buffer); out.set(h);
  let o = h.length;
  for (let i = 0; i < m.nv; i++) { for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, m.pos[i * 3 + k], true); if (pts) for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + k * 4, m.nrm[i * 3 + k], true); o += vr; }
  if (!pts) for (let t = 0; t < m.nt; t++) { out[o] = 3; for (let k = 0; k < 3; k++) dv.setInt32(o + 1 + k * 4, m.idx[t * 3 + k], true); o += 13; }
  return out;
}
function edStl() {
  const m = M[1], n = m.nt, b = new ArrayBuffer(84 + 50 * n), dv = new DataView(b);
  const hd = 'Starworks Craft CAD edited scan'; for (let i = 0; i < hd.length; i++) dv.setUint8(i, hd.charCodeAt(i)); dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) { const o = 84 + t * 50, P = [0, 1, 2].map(k => { const i = m.idx[t * 3 + k] * 3; return [m.pos[i], m.pos[i + 1], m.pos[i + 2]]; });
    const nn = nrm3(cross3(sub3(P[1], P[0]), sub3(P[2], P[0]))); [nn, ...P].forEach((v, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + j * 12 + k * 4, isFinite(v[k]) ? v[k] : 0, true); }); }
  return new Uint8Array(b);
}
function edApply(quiet) {
  const c = compOf(SCC); if (!M[1] || !c || !(window.SW && SW.send)) return;
  const u8 = edPly(), stem = baseName(c.src || c.name).replace(/\.(stl|ply|obj)$/i, '');
  CACHE.set(baseName(c.src), u8); M[1].u8 = u8;
  try { SW.send({ t: 'scan', op: 'replace', comp: SCC, name: stem + '.ply', b64: b64of(M[1].nt ? u8 : thinPly(u8)) }); } catch (e) { return tell(T('부품에 반영하지 못했습니다', 'Could not apply to the component')); }
  ED.dirty = false; buildWin('edit');
  tell(T('고친 스캔을 부품 ', 'Applied the edited scan to component ') + c.name + T('에 반영했습니다', '') + ' (' + edTotal().toLocaleString() + ' ' + edUnit() + ')' + (quiet ? '' : T(' · 저장(Save)하면 Product 에 같이 저장됩니다', ' · Save keeps it in the Product')));
  if (M[0] && DEVST == null && quiet) computeDev(false);
}
function edSave(kind) {
  if (!M[1]) return; const c = compOf(SCC), stem = baseName((c && c.src) || M[1].name).replace(/\.(stl|ply|obj)$/i, '') + '_edit';
  if (kind === 'stl' && M[1].nt) dl(stem + '.stl', 'model/stl', edStl()); else dl(stem + '.ply', 'application/octet-stream', edPly());
}
function buildEditWin(w) {
  const m = M[1], pts = m && !m.nt, tb = (k, ko, en) => '<button class="b' + (ED.tool === k ? ' pri' : '') + '" data-t="' + k + '">' + T(ko, en) + '</button>';
  w.el.innerHTML = '<div class="hd"><span>' + T('스캔 메쉬 고치기', 'Edit Scan Mesh') + '</span><button data-x title="' + esc(T('닫기 (고친 것은 부품에 반영)', 'Close (applies the edit to the component)')) + '">×</button></div><div class="bd">'
    + '<div>' + (m ? '<b>' + esc(compOf(SCC) ? compOf(SCC).name : m.name) + '</b> — ' + edTotal().toLocaleString() + ' ' + edUnit() : T('스캔이 없습니다', 'No scan')) + '</div>'
    + '<fieldset><legend>' + T('고르기 (왼쪽 끌기 · Shift 더하기 · Ctrl 빼기)', 'Select (left drag · Shift add · Ctrl subtract)') + '</legend>'
    + tb('box', '상자', 'Box') + tb('lasso', '올가미', 'Lasso') + tb('brush', '브러시', 'Brush') + tb('piece', '이어진 조각', 'Piece')
    + '<div class="g"><span>' + T('브러시 크기 px', 'Brush size px') + '</span><input type="number" min="4" max="300" data-e="brush" value="' + ED.brush + '"></div>'
    + '<label><input type="checkbox" data-c="front"' + (ED.front ? ' checked' : '') + '> ' + T('보이는 것만 (뒤쪽은 안 고름)', 'Visible only (skip hidden back side)') + '</label></fieldset>'
    + '<fieldset><legend>' + T('자동', 'Automatic') + '</legend>'
    + (pts ? '<div class="g"><span title="' + esc(T('0 = 점 간격으로 자동', '0 = auto from point spacing')) + '">' + T('이웃 반지름 mm', 'Neighbor radius mm') + '</span><input type="number" min="0" step="0.1" data-e="pr" value="' + ED.pr + '"><span>' + T('이웃 최소 수', 'Min neighbors') + '</span><input type="number" min="1" max="50" data-e="pk" value="' + ED.pk + '"></div>'
      + '<button class="b pri" data-a="small">' + T('외톨이 점 고르기', 'Select isolated points') + '</button>'
      : '<div class="g"><span title="' + esc(T('가장 큰 조각의 이 % 보다 작은 조각', 'Pieces smaller than this % of the largest piece')) + '">' + T('조각 크기 % 미만', 'Piece size below %') + '</span><input type="number" min="0.01" max="99" step="0.5" data-e="ratio" value="' + ED.ratio + '"></div>'
      + '<button class="b pri" data-a="small">' + T('튄 작은 조각 고르기', 'Select small stray pieces') + '</button>')
    + '<br><button class="b" data-a="invert">' + T('반대로', 'Invert') + '</button><button class="b" data-a="clear">' + T('고른 것 풀기', 'Clear selection') + '</button></fieldset>'
    + '<fieldset><legend>' + T('고친 것', 'Edit') + '</legend><div class="res">' + T('고른 ', 'Selected ') + '<b>' + ED.n.toLocaleString() + '</b> ' + edUnit() + '</div>'
    + '<button class="b pri" data-a="del"' + (ED.n ? '' : ' disabled') + '>' + T('지우기 (Delete)', 'Remove (Delete)') + '</button><button class="b" data-a="undo"' + (ED.undo ? '' : ' disabled') + '>' + T('되돌리기 (Ctrl+Z)', 'Undo (Ctrl+Z)') + ' ' + ED.undo + '</button>'
    + '<br><button class="b' + (ED.dirty ? ' pri' : '') + '" data-a="apply"' + (ED.dirty ? '' : ' disabled') + '>' + T('부품에 반영', 'Apply to component') + '</button>'
    + (pts ? '' : '<button class="b" data-a="stl">' + T('STL 저장', 'Save STL') + '</button>') + '<button class="b" data-a="ply">' + T('PLY 저장', 'Save PLY') + '</button>'
    + (pts ? '' : lcHtml())
    + (pts ? '' : hoHtml())
    + '<div style="opacity:.7;font-size:11px;margin-top:4px">' + T('저장 좌표는 스캔 파일 원래 좌표입니다(정렬된 자리는 [정렬된 스캔 저장]).', 'Saved in the scan file\'s own coordinates (use [Save Aligned Scan] for the aligned position).') + '</div></fieldset>'
    + '</div>';
  if (w.x < 0 && view) { w.x = Math.max(0, view.clientWidth - 300); w.el.style.left = w.x + 'px'; }
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin('edit');
  w.el.querySelectorAll('[data-t]').forEach(b => { b.onclick = e => { setTimeout(() => edFocus(e.pointerType), 0); ED.tool = b.dataset.t; if (TOOL !== 'edit') setTool('edit'); edTask(); buildWin('edit'); }; });
  w.el.querySelectorAll('[data-e]').forEach(i => { i.onchange = () => { ED[i.dataset.e] = num(i.value, ED[i.dataset.e]); }; });
  w.el.querySelectorAll('[data-c]').forEach(i => { i.onchange = () => { ED[i.dataset.c] = i.checked; }; });
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = e => { setTimeout(() => edFocus(e.pointerType), 0); return ({ small: edSmall, invert: () => edSimple('invert', T('반대로', 'Inverted')), clear: () => edSimple('clear', T('풀었습니다', 'Cleared')), del: edDel, undo: edUndo, apply: () => edApply(false), stl: () => edSave('stl'), ply: () => edSave('ply'), loop: lcRun, review: rvFromEdit, hfind: () => hoFind(), hfillall: () => hoFill(null, HO.mode, HO.maxd), hfillone: () => hoFill(HO.cur, HO.mode, 0), hrect: () => hoRect({ id: HO.cur, w: HO.w, h: HO.h }), hflat: hoFlat })[b.dataset.a](); }; });
  lcWire(w); hoWire(w);
}
/* 고른 것 그리기 (drawNow 끝에서) */
function edDrawSel() {
  const m = M[1]; if (!ED.on || !m || !m.gl || !ED.sel || !ED.sel.length || !ED.selBuf) return;
  gl.uniformMatrix4fv(LOC.uM, false, m4.ofX(X)); gl.uniform1i(LOC.uMode, 0); gl.uniform1i(LOC.uFlat, 0); gl.uniform1f(LOC.uSel, 0);
  gl.uniform3fv(LOC.uCol, [0.95, 0.12, 0.1]); gl.uniform1f(LOC.uA, 1);
  gl.bindVertexArray(m.gl.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ED.selBuf);
  gl.depthFunc(gl.LEQUAL); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
  if (!m.nt) { gl.uniform1f(LOC.uPs, Math.max(3, Math.min(7, 3 * (devicePixelRatio || 1)))); gl.drawElements(gl.POINTS, ED.sel.length, gl.UNSIGNED_INT, 0); }
  else gl.drawElements(gl.TRIANGLES, ED.sel.length, gl.UNSIGNED_INT, 0);
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LESS);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.gl.bufs[3]); gl.bindVertexArray(null);
}
/* 끌기 띠(상자·올가미·브러시 원) */
function edBand(d) {
  let s = $id('scband');
  if (!d) { if (s) s.style.display = 'none'; return; }
  if (!s) { s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'scband'; s.setAttribute('style', 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:6;overflow:visible'); view.append(s); }
  s.style.display = 'block';
  const st = 'fill="rgba(239,68,68,.10)" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="5 3"';
  if (d.k === 'box') s.innerHTML = '<rect x="' + Math.min(d.x0, d.x1) + '" y="' + Math.min(d.y0, d.y1) + '" width="' + Math.abs(d.x1 - d.x0) + '" height="' + Math.abs(d.y1 - d.y0) + '" ' + st + '/>';
  else if (d.k === 'lasso') s.innerHTML = '<polygon points="' + d.pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '" ' + st + '/>';
  else s.innerHTML = '<circle cx="' + d.x1 + '" cy="' + d.y1 + '" r="' + ED.brush + '" ' + st + '/>';
}
const edCircle = (x, y, r) => { const o = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; o.push(x + r * Math.cos(a), y + r * Math.sin(a)); } return o; };
let EDQ = null;   // 브러시: 처리 중 들어온 다음 원
async function edBrushAt(x, y, mode) { if (ED.busy) { EDQ = [x, y, mode]; return; } await edPoly(edCircle(x, y, ED.brush), mode); if (EDQ) { const q = EDQ; EDQ = null; edBrushAt(q[0], q[1], q[2]); } }
/* 글쇠 받는 자리: 어셈블리(asm.js)의 Ctrl+Z(조립 되돌리기)·Delete(부품 지우기)가 창 전체에서 먼저 받으므로,
   고치는 동안은 보이지 않는 글 칸(contenteditable)에 초점을 두어 그쪽 글쇠가 비켜 가게 한다(그 모듈들은 글 칸 안 글쇠를 건드리지 않음) */
let EDK = null;
function edFocus(pt) {
  if (!ED.on || pt === 'touch' || pt === 'pen') return;
  if (!EDK) { EDK = document.createElement('div'); EDK.id = 'scedkey'; EDK.contentEditable = 'true'; EDK.tabIndex = -1; EDK.setAttribute('aria-hidden', 'true');
    EDK.setAttribute('style', 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;overflow:hidden;outline:none;caret-color:transparent;z-index:-1');
    EDK.addEventListener('input', () => { EDK.textContent = ''; }); EDK.addEventListener('blur', () => { EDK.textContent = ''; }); document.body.append(EDK); }
  try { EDK.focus({ preventScroll: true }); } catch (e) { }
}
(function edInput() {
  let dg = null;
  const ui = t => t && t.closest && t.closest('.scw,#scbar,#scnote,#tree,.scmenu,#sctask');
  const want = e => ED.on && TOOL === 'edit' && inScan() && e.button === 0 && cv && $id('view') && $id('view').contains(e.target) && !ui(e.target);
  const loc = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  addEventListener('pointerdown', e => { if (ED.on && TOOL === 'edit' && cv && $id('view') && $id('view').contains(e.target) && !ui(e.target)) edFocus(e.pointerType);
    if (!want(e)) return; e.stopImmediatePropagation(); e.preventDefault();
    const [x, y] = loc(e), mode = e.shiftKey ? 1 : (e.ctrlKey || e.metaKey) ? 2 : 0;
    dg = { id: e.pointerId, k: ED.tool, x0: x, y0: y, x1: x, y1: y, pts: [[x, y]], mode, cx: e.clientX, cy: e.clientY };
    try { e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (er) { }
    if (dg.k === 'brush') { dg.mode = mode === 2 ? 2 : 1; if (mode === 0) edSimple('clear'); edBand(dg); edBrushAt(x, y, dg.mode); } }, true);
  addEventListener('pointermove', e => {
    if (ED.on && TOOL === 'edit' && ED.tool === 'brush' && !dg && cv && view && !view.hidden) { const [x, y] = loc(e); const r = cv.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && !ui(e.target)) edBand({ k: 'brush', x1: x, y1: y }); else edBand(null); }
    if (!dg || e.pointerId !== dg.id) return; e.stopImmediatePropagation(); e.preventDefault();
    const [x, y] = loc(e); dg.x1 = x; dg.y1 = y;
    if (dg.k === 'lasso') { const l = dg.pts[dg.pts.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 3) dg.pts.push([x, y]); }
    if (dg.k === 'brush') { const l = dg.pts[dg.pts.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > ED.brush * 0.4) { dg.pts.push([x, y]); edBrushAt(x, y, dg.mode); } }
    if (dg.k !== 'piece') edBand(dg); }, true);
  addEventListener('pointerup', async e => {
    if (!dg || e.pointerId !== dg.id) return; e.stopImmediatePropagation(); e.preventDefault();
    const d = dg; dg = null; if (d.k !== 'brush') edBand(null);
    const small = d.k === 'lasso' ? d.pts.length < 3 || Math.max(...d.pts.map(q => Math.hypot(q[0] - d.x0, q[1] - d.y0))) < 5 : Math.hypot(d.x1 - d.x0, d.y1 - d.y0) < 5;
    if (d.k === 'piece' || (small && d.k !== 'brush')) { if (d.k === 'piece' || d.mode) return edPiece(d.cx, d.cy, d.mode); return edSimple('clear', T('고른 것을 풀었습니다', 'Selection cleared')); }
    if (d.k === 'box') { const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1); return edPoly([x0, y0, x1, y0, x1, y1, x0, y1], d.mode, T('상자', 'Box')); }
    if (d.k === 'lasso') { let p = d.pts; if (p.length > 1000) { const s = p.length / 1000; p = Array.from({ length: 1000 }, (_, i) => p[Math.floor(i * s)]); } if (p.length < 3) return; return edPoly([].concat(...p), d.mode, T('올가미', 'Lasso')); }
    if (d.k === 'brush') tell(T('브러시', 'Brush') + ' — ' + T('고른 ', 'selected ') + ED.n.toLocaleString() + ' / ' + edTotal().toLocaleString() + ' ' + edUnit());
  }, true);
  ['mousedown', 'mouseup', 'click', 'dblclick'].forEach(k => addEventListener(k, e => { if (want(e)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true));
  addEventListener('keydown', e => {
    if (!ED.on || !inScan()) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    const k = e.key, c = e.ctrlKey || e.metaKey;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); edDel(); }
    else if (c && (k === 'z' || k === 'Z')) { e.preventDefault(); e.stopImmediatePropagation(); edUndo(); }
    else if (c && (k === 'i' || k === 'I')) { e.preventDefault(); e.stopImmediatePropagation(); edSimple('invert', T('반대로', 'Inverted')); }
    else if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (ED.n) edSimple('clear', T('고른 것을 풀었습니다', 'Selection cleared')); else closeWin('edit'); }
  }, true);
})();
ACT.sc_edit = () => { if (WINS.edit.open) closeWin('edit'); else { openWin('edit'); edStart(); } };

/* ───── 스캔 프로젝트 폴더 → 자동 조립 → STL 하나 (12/11 대표님 V225) ─────
   "프로젝트 폴더를 찍으면 자동 정렬, 정리된 마지막 파일만 가져오고(정리 전 파일·Claude 작업 파일 제외), STL 하나로 자동 저장"
   ① 고르기: 세션 폴더(…\result\)마다 최종본 하나 — Fused.ply > Mesh.ply > 그 밖 메쉬 > model.ply(점구름). '_' 로 시작하는 폴더(_작업결과·_도구), temp, Thumbnails, 원자료(.obscan·.obmc) 제외.
      스캔 세션이 있으면 앱이 합친 프로젝트 결과(resources.obproj 폴더의 Mesh.ply)는 중복이라 뺌.
   ② 세션마다 튄 작은 조각 지우기 → ③ 가장 큰 세션을 바탕으로 마커(둥근 마커 구멍) 짝짓기 정렬 + ICP 다듬기, 마커로 안 되면 형상 맞춤 → ④ 합쳐서 STL 하나 저장 + Product 에 넣기. 계산은 devcalc(Rust). */
WINS.proj = { open: false, el: null, x: -1, y: 10 };
const PJ = { name: '', pick: [], skip: [], rows: [], out: null, running: false, ratio: 5, tol: 0.5 };
const pjExt = p => (p.match(/\.([^.\\/]+)$/) || [, ''])[1].toLowerCase();
function pjSelect(list) {
  const norm = list.map(f => ({ f, p: String(f.path || f.webkitRelativePath || f.name).replace(/\\/g, '/') }));
  const segs = p => p.split('/').filter(Boolean);
  const dirOf = p => { const s = segs(p); const i = s.lastIndexOf('result'); return (i >= 0 ? s.slice(0, i) : s.slice(0, -1)).join('/'); };
  const projDirs = new Set(), scanDirs = new Set(), skip = [];
  norm.forEach(({ p }) => { const e = pjExt(p), d = segs(p).slice(0, -1).join('/'); if (e === 'obproj') projDirs.add(d); if (e === 'obscan') scanDirs.add(d); });
  const ses = new Map();
  for (const it of norm) {
    const { p } = it, e = pjExt(p), s = segs(p), nm = s[s.length - 1];
    if (!['ply', 'stl', 'obj'].includes(e)) { if (e === 'obscan' || e === 'obmc') skip.push({ p, why: T('원자료(촬영 데이터)', 'raw capture data') }); continue; }
    if (s.slice(0, -1).some(x => x.startsWith('_'))) { skip.push({ p, why: T('작업 폴더(_ 로 시작) — 이전 정리 파일', 'work folder (starts with _) — earlier processing') }); continue; }
    if (s.slice(0, -1).some(x => /^(temp|thumbnails)$/i.test(x))) { skip.push({ p, why: T('임시·미리보기 폴더', 'temp/preview folder') }); continue; }
    const d = dirOf(p), rank = /^fused\.ply$/i.test(nm) ? 4 : /^mesh\.ply$/i.test(nm) ? 3 : /^model\.ply$/i.test(nm) ? 1 : 2;
    if (!ses.has(d)) ses.set(d, []); ses.get(d).push(Object.assign(it, { rank, d, nm, proj: projDirs.has(d) }));
  }
  const anyScan = [...ses.keys()].some(d => !projDirs.has(d));
  const pick = [];
  for (const [d, L] of ses) {
    L.sort((a, b) => b.rank - a.rank || ((b.f.lastModified || 0) - (a.f.lastModified || 0)));
    if (projDirs.has(d) && anyScan) { L.forEach(x => skip.push({ p: x.p, why: T('스캔 앱이 합친 프로젝트 결과(세션과 중복)', 'project result merged by the scan app (duplicate of the sessions)') })); continue; }
    pick.push(L[0]); L.slice(1).forEach(x => skip.push({ p: x.p, why: x.rank === 1 ? T('같은 세션의 점구름(메쉬 최종본을 씀)', 'point cloud of the same session (using the final mesh)') : T('같은 세션의 다른 파일', 'other file of the same session') }));
  }
  return { pick, skip };
}
function pjPly(pos, idx, nv, nt) {
  const h = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment Starworks Craft CAD\nelement vertex ' + nv + '\nproperty float x\nproperty float y\nproperty float z\nelement face ' + nt + '\nproperty list uchar int vertex_indices\nend_header\n');
  const out = new Uint8Array(h.length + nv * 12 + nt * 13), dv = new DataView(out.buffer); out.set(h); let o = h.length;
  for (let i = 0; i < nv * 3; i++) { dv.setFloat32(o, pos[i], true); o += 4; }
  for (let t = 0; t < nt; t++) { out[o] = 3; dv.setInt32(o + 1, idx[t * 3], true); dv.setInt32(o + 5, idx[t * 3 + 1], true); dv.setInt32(o + 9, idx[t * 3 + 2], true); o += 13; }
  return out;
}
function pjStl(pos, idx, nt) {
  const b = new ArrayBuffer(84 + 50 * nt), dv = new DataView(b); const hd = 'Starworks Craft CAD scan assembly'; for (let i = 0; i < hd.length; i++) dv.setUint8(i, hd.charCodeAt(i)); dv.setUint32(80, nt, true);
  for (let t = 0; t < nt; t++) { const o = 84 + t * 50, a = idx[t * 3] * 3, c = idx[t * 3 + 1] * 3, e = idx[t * 3 + 2] * 3;
    const ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[e] - pos[a], vy = pos[e + 1] - pos[a + 1], vz = pos[e + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    for (let k = 0; k < 3; k++) { const q = idx[t * 3 + k] * 3; dv.setFloat32(o + 12 + k * 12, pos[q], true); dv.setFloat32(o + 16 + k * 12, pos[q + 1], true); dv.setFloat32(o + 20 + k * 12, pos[q + 2], true); } }
  return new Uint8Array(b);
}
function pjSave(name, mime, u8) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
async function pjFolder() {
  if (!inScan()) scanOn();
  const L = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true; i.setAttribute('webkitdirectory', ''); i.onchange = () => res([...i.files]); i.click(); });
  if (!L || !L.length) return;
  return pjRun(L.map(f => ({ path: f.webkitRelativePath || f.name, file: f, name: f.name, lastModified: f.lastModified })));
}
/* list: [{path, file(File) | u8, lastModified}] */
async function pjRun(list, o) {
  if (PJ.running) return tell(T('조립 중입니다', 'Assembly is running'));
  o = o || {}; if (o.ratio != null) PJ.ratio = +o.ratio; if (o.tol != null) PJ.tol = +o.tol;
  const sel = pjSelect(list.map(x => Object.assign({ path: x.path, name: x.name, lastModified: x.lastModified || (x.file && x.file.lastModified) || 0 }, { _src: x })));
  PJ.name = (String(list[0] && list[0].path || 'scan').replace(/\\/g, '/').split('/').filter(Boolean)[0] || 'scan').replace(/\.[^.]+$/, '');
  PJ.pick = sel.pick; PJ.skip = sel.skip; PJ.rows = []; PJ.out = null;
  if (!WINS.proj.open) openWin('proj'); buildWin('proj');
  if (!PJ.pick.length) { tell(T('고른 폴더에서 스캔 결과(result 폴더의 Fused.ply 등)를 찾지 못했습니다', 'No scan results (Fused.ply etc. in result folders) in this folder')); return null; }
  PJ.running = true; const t0 = Date.now();
  try {
    // ① 읽기·정리
    const S = [];
    for (const [i, it] of PJ.pick.entries()) {
      const src = it.f._src; busy(true, T('세션 ', 'Session ') + (i + 1) + '/' + PJ.pick.length + T(' 읽고 정리 중… ', ' reading & cleaning… ') + it.nm); await tick();
      const u8 = src.u8 || new Uint8Array(await src.file.arrayBuffer());
      const r = await call('load', { slot: 1, buf: u8.buffer.byteLength === u8.length ? u8.slice().buffer : u8.slice().buffer });
      const row = { dir: it.d.split('/').pop() || it.d, file: it.nm, path: it.p, bytes: u8.length, nt0: r && r.nt || 0, nv0: r && r.nv || 0 }; PJ.rows.push(row);
      if (!r || !r.ok) { row.err = T('읽기 실패', 'read failed'); buildWin('proj'); continue; }
      if (!r.nt) { row.err = T('점구름이라 조립에서 뺌(메쉬 Fused.ply 가 필요)', 'point cloud — skipped (needs the Fused.ply mesh)'); buildWin('proj'); continue; }
      const q = await call('edit', { f: 'small', slot: 1, ratio: Math.max(0.0001, PJ.ratio / 100), mode: 0 });
      if (q && q.n > 0 && q.n < r.nt * 0.5) await call('edit', { f: 'del', slot: 1 });
      const m = await call('mesh', { slot: 1 }); const mk = await call('markers', { slot: 1 });
      row.nt = m.nt; row.nv = m.nv; row.mk = mk.n;
      S.push({ row, pos: m.pos, idx: m.idx, nv: m.nv, nt: m.nt }); buildWin('proj');
    }
    if (!S.length) { tell(T('조립할 메쉬가 없습니다', 'No meshes to assemble')); return null; }
    // ② 바탕 = 가장 큰 세션
    S.sort((a, b) => b.nt - a.nt);
    let P = S[0].pos.slice(), I = S[0].idx.slice(), nv = S[0].nv, nt = S[0].nt; S[0].row.how = T('바탕', 'base'); S[0].row.order = 1;
    const loadBase = async () => { busy(true, T('합친 메쉬 준비 중…', 'Preparing merged mesh…')); await call('load', { slot: 0, buf: pjPly(P, I, nv, nt).buffer }); await call('markers', { slot: 0 }); };
    const add = (s, x) => { const nP = new Float32Array((nv + s.nv) * 3); nP.set(P); for (let i = 0; i < s.nv; i++) { const p = xp(x, [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]]); nP[(nv + i) * 3] = p[0]; nP[(nv + i) * 3 + 1] = p[1]; nP[(nv + i) * 3 + 2] = p[2]; }
      const nI = new Uint32Array((nt + s.nt) * 3); nI.set(I); for (let k = 0; k < s.nt * 3; k++) nI[nt * 3 + k] = s.idx[k] + nv; P = nP; I = nI; nv += s.nv; nt += s.nt; };
    await loadBase();
    let pend = S.slice(1), ord = 2, prog = true;
    while (pend.length && prog) {
      prog = false;
      for (const s of pend.slice()) {
        busy(true, T('마커로 맞추는 중… ', 'Matching markers… ') + s.row.dir); await tick();
        await call('load', { slot: 1, buf: pjPly(s.pos, s.idx, s.nv, s.nt).buffer }); await call('markers', { slot: 1 });
        const a = await call('malign', { tol: PJ.tol }); if (!a || !a.ok || a.n < 3) continue;
        const ic = await call('icp', { iters: 30, nsamp: 20000, keep: 0.6, maxd: Math.max(1, PJ.tol * 4) });
        const x = (ic && ic.ok && isFinite(ic.rms)) ? ic.x : a.x;
        Object.assign(s.row, { how: T('마커 ', 'markers ') + a.n + T('쌍', ' pairs'), mrms: a.rms, rms: ic && ic.rms, frac: ic && ic.frac, order: ord++ });
        add(s, x); pend = pend.filter(q => q !== s); prog = true; buildWin('proj'); await loadBase();
      }
    }
    for (const s of pend) { // 마커로 못 맞춘 것: 형상 맞춤(겹침이 적으면 틀릴 수 있음)
      busy(true, T('형상으로 맞추는 중… ', 'Shape fitting… ') + s.row.dir); await tick();
      await call('load', { slot: 1, buf: pjPly(s.pos, s.idx, s.nv, s.nt).buffer });
      await call('rough'); const ic = await call('icp', { iters: 60, nsamp: 30000, keep: 0.6, maxd: 0 });
      Object.assign(s.row, { how: T('형상 맞춤(마커 부족 — 확인 필요)', 'shape fit (not enough markers — check)'), rms: ic && ic.rms, frac: ic && ic.frac, order: ord++, warn: true });
      add(s, ic.x); buildWin('proj'); await loadBase();
    }
    // ③ STL 하나
    busy(true, T('STL 만드는 중…', 'Writing STL…')); await tick();
    const stl = pjStl(P, I, nt), fname = PJ.name + '_merged.stl';
    PJ.out = { name: fname, nt, nv, bytes: stl.length, stl, ply: null, sec: (Date.now() - t0) / 1000, P, I };
    if (o.save !== false) pjSave(fname, 'model/stl', stl);
    // ④ Product 에 넣기(엔진에는 크기가 작은 PLY 로)
    if (o.insert !== false && window.SW && SW.send) { const ply = pjPly(P, I, nv, nt); const pn = PJ.name + '_merged.ply'; CACHE.set(pn, ply); try { SW.send({ t: 'file', op: 'component', name: pn, b64: b64of(ply) }); } catch (e) { } }
    if (M[0]) clearRole(0); else call('clear', { slot: 0 }); if (M[1]) clearRole(1); else call('clear', { slot: 1 }); RC = null; SCC = null; LOADED = [null, null]; refreshUI(); draw();
    buildWin('proj');
    tell(T('조립 끝: 세션 ', 'Assembled: ') + S.length + T('개 → ', ' sessions → ') + fname + ' (' + nt.toLocaleString() + T(' 삼각형) 저장', ' triangles) saved'));
    return { file: fname, nt, sessions: PJ.rows.map(r => Object.assign({}, r)), skipped: PJ.skip.map(s => ({ path: s.p, why: s.why })) };
  } finally { PJ.running = false; busy(false); }
}
/* ───── V230 원본 우선 규칙(대표님 12/12, 현장 CTT-01 재검토): 형상·치수는 원본 점구름(result\\model.ply)으로.
   조각(세션)이 여럿이면 조각마다 원본을 기준(이상·설계) 모델에 평면 특징으로 맞춰 붙이고, 1·3·10 mm 안 비율로 조각마다 판정:
   3 mm 안 95% 이상 = 잘 맞음, 80% 이상 = 맞음(나머지는 받침·배경), 80% 미만 = 자리는 맞으나 조각이 비틀림(조각 안 누적 오차 → 가려서 표시).
   줄인 메쉬(Fused 등)는 원본이 없을 때만 쓰고 "원본 아님"으로 적음. 맞춘 조각은 Product 에 <세션>_원본맞춤.ply 부품으로(화면은 150만 점까지 솎음). */
const RF = { rows: [], report: '', running: false, name: '' };
function rfVerdict(f3) { return f3 >= 0.95 ? T('잘 맞음', 'good') : f3 >= 0.8 ? T('맞음(나머지는 받침·배경)', 'fits (rest is stand/background)') : T('자리는 맞으나 조각이 비틀림', 'placed, but the piece is twisted'); }
function rfSessions(list) {
  const segs = p => p.split('/').filter(Boolean);
  const ses = new Map();
  for (const it of list) { const p = String(it.path || it.name).replace(/\\/g, '/'), s = segs(p), nm = s[s.length - 1] || '';
    if (!/\.(ply|stl|obj)$/i.test(nm)) continue; if (s.slice(0, -1).some(x => x.startsWith('_') || /^(temp|thumbnails)$/i.test(x))) continue;
    const i = s.lastIndexOf('result'); const d = (i >= 0 ? s.slice(0, i) : s.slice(0, -1)).join('/');
    const rank = /^model\.ply$/i.test(nm) ? 4 : /^fused\.ply$/i.test(nm) ? 2 : /^mesh\.ply$/i.test(nm) ? 1 : 0;
    if (!ses.has(d)) ses.set(d, []); ses.get(d).push(Object.assign({}, it, { p, nm, rank, d })); }
  const L = [...ses.values()].map(L => L.sort((a, b) => b.rank - a.rank)[0]).filter(x => x.rank > 0);
  // 세션 원본이 있으면 스캔 앱이 합친 프로젝트 결과(Mesh.ply 만 있는 폴더)는 뺌
  return L.some(x => x.rank === 4) ? L.filter(x => x.rank !== 1) : L;
}
async function rawFit(list, o) {
  o = o || {};
  if (RF.running) { tell(T('조각 맞춤 중입니다', 'Piece fitting is running')); return null; }
  if (!M[0] || !M[0].nt) { tell(T('먼저 기준(이상·설계) 모델을 부품으로 넣고 "기준"으로 정하십시오. 조각마다 이 모델에 맞춥니다', 'First set the reference (ideal/design) model; each piece is fitted to it')); return null; }
  const pick = rfSessions(list); if (!pick.length) { tell(T('세션의 result\\model.ply(원본 점구름)를 찾지 못했습니다', 'No session result\\model.ply (raw cloud) found')); return null; }
  RF.running = true; RF.rows = []; RF.name = o.name || (String(pick[0].p).split('/')[0] || 'scan');
  const rc = compOf(RC);
  try {
    for (const it of pick) {
      const sess = it.d.split('/').pop() || it.nm, short = sess.slice(0, 4);
      busy(true, T('원본 맞춤: ', 'Raw fit: ') + sess + ' (' + it.nm + ')'); await tick();
      const u8 = it.u8 || new Uint8Array(await it.file.arrayBuffer());
      const ld = await call('cloudload', { buf: u8.slice().buffer }); busy(false);
      const row = { session: sess, file: it.nm, raw: it.rank === 4, points: ld && ld.n || 0 };
      if (!ld || !ld.ok) { row.verdict = T('읽지 못함', 'unreadable'); RF.rows.push(row); continue; }
      busy(true, T('평면 특징으로 맞추는 중… ', 'Fitting by plane features… ') + sess); await tick();
      const r = await call('fit', { slot: 2, lock: false }); busy(false);
      if (!r || !r.ok) { row.verdict = T('맞추지 못함(큰 평면 부족)', 'not fitted (too few planes)'); RF.rows.push(row); continue; }
      Object.assign(row, { coarse: r.coarse, f1: r.f1, f3: r.f3, f10: r.f10, rms: r.rms, x: r.x, verdict: rfVerdict(r.f3), twisted: r.f3 < 0.8 });
      RF.rows.push(row);
      // 화면용(40만 점) 사본만 만들어 두고, 부품 넣기는 모든 조각을 맞춘 뒤에(넣을 때 역할·계산이 함께 돌아 다음 조각 계산과 섞이지 않게)
      if (o.insert !== false) { const xf = await call('cloudxf', { x: r.x, max: 400000 }); if (xf && xf.ok) row._ply = { name: short + '_원본맞춤.ply', u8: xf.u8 }; }
    }
    for (const row of RF.rows) { if (!row._ply) continue; const nm = row._ply.name; busy(true, T('부품으로 넣는 중… ', 'Inserting… ') + nm);
      const keepS = SCC; await insertFiles([row._ply], { noRole: true }); if (SCC !== keepS) SCC = keepS; delete row._ply;
      let c = null; for (let k = 0; k < 50 && !c; k++) { onEngineState(false); c = CMP.find(q => q.src && baseName(q.src) === nm) || null; if (!c) await new Promise(res => setTimeout(res, 200)); }
      if (c && rc) { try { SW.send({ t: 'scan', op: 'set', comp: c.id, m: rc.m.slice() }); } catch (e) { } row.comp = c.name; } }
  } finally { RF.running = false; busy(false); }
  const pc = v => (isFinite(v) ? Math.round(v * 100) + '%' : '—');
  RF.report = '# 조각별 원본 점구름 맞춤 (원본 우선 규칙)\n\n'
    + '- 기준 모델: ' + (M[0] ? M[0].name : '') + '\n- 방법: 조각마다 원본 점구름에서 평면을 찾고, 사이 각이 같은 평면 짝으로 돌린 뒤 셋째 평면으로 옮기고(3 mm 안 점 비율로 가장 좋은 후보), 가까운 점만 써서 점-면 거리로 다듬음\n'
    + '- 판정: 3 mm 안 95% 이상 잘 맞음 · 80% 이상 맞음 · 80% 미만 = 조각이 비틀림(조각 안 누적 오차, 치수 판단에서 가림)\n\n'
    + '| 조각 | 파일 | 원본 | 점 수 | 1 mm 안 | 3 mm 안 | 10 mm 안 | RMS(3 mm 안) | 판정 |\n|---|---|---|---|---|---|---|---|---|\n'
    + RF.rows.map(q => '| ' + q.session + ' | ' + q.file + ' | ' + (q.raw ? '원본 점구름' : '줄인 메쉬(원본 없음)') + ' | ' + (q.points || 0).toLocaleString() + ' | ' + pc(q.f1) + ' | ' + pc(q.f3) + ' | ' + pc(q.f10) + ' | ' + (isFinite(q.rms) ? q.rms.toFixed(2) + ' mm' : '—') + ' | ' + q.verdict + ' |').join('\n') + '\n';
  const tw = RF.rows.filter(q => q.twisted).map(q => q.session.slice(0, 4));
  tell(T('조각 맞춤 ', 'Piece fit ') + RF.rows.length + T('개: ', ': ') + RF.rows.map(q => q.session.slice(0, 4) + ' ' + pc(q.f3)).join(' · ') + (tw.length ? T(' — 비틀린 조각: ', ' — twisted: ') + tw.join(', ') : ''));
  if (WINS.proj && WINS.proj.open) buildWin('proj');
  return { rows: RF.rows.map(q => Object.assign({}, q)), report: RF.report };
}
async function rawFitFolder() {
  if (!inScan()) scanOn();
  const L = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true; i.setAttribute('webkitdirectory', ''); i.onchange = () => res([...i.files]); i.click(); });
  if (!L || !L.length) return null;
  return rawFit(L.map(f => ({ path: f.webkitRelativePath || f.name, file: f, name: f.name })));
}

function buildProjWin(w) {
  const r = PJ.rows, f2 = v => (isFinite(v) ? (+v).toFixed(3) : '—');
  const rows = PJ.pick.map((it, i) => { const q = r[i] || {}; return '<tr><td>' + esc(q.dir || it.d.split('/').pop()) + '<br><small>' + esc(it.nm) + '</small></td><td style="text-align:right">' + (q.nt0 ? q.nt0.toLocaleString() + (q.nt != null && q.nt !== q.nt0 ? ' → ' + q.nt.toLocaleString() : '') : '…') + '</td><td style="text-align:center">' + (q.mk != null ? q.mk : '') + '</td><td' + (q.warn || q.err ? ' style="color:#b91c1c"' : '') + '>' + esc(q.err || q.how || '') + (q.rms != null && isFinite(q.rms) ? '<br>RMS ' + f2(q.rms) + ' mm' : '') + '</td></tr>'; }).join('');
  w.el.innerHTML = '<div class="hd"><span>' + T('스캔 프로젝트 자동 조립', 'Scan Project Auto Assembly') + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd">'
    + '<div>' + T('크리얼리티 스캔 프로젝트 폴더를 고르면 세션마다 <b>최종 결과</b>만 골라, 튄 조각을 지우고, <b>마커</b>로 맞춘 뒤(마커가 모자라면 형상으로) <b>STL 하나</b>로 저장합니다.', 'Pick a Creality Scan project folder: the <b>final result</b> of each session is taken, stray pieces removed, aligned by <b>markers</b> (shape fit if too few), and saved as <b>one STL</b>.') + '</div>'
    + '<button class="b pri" data-a="folder"' + (PJ.running ? ' disabled' : '') + '>' + T('프로젝트 폴더 고르기…', 'Choose project folder…') + '</button>'
    + '<div class="g"><span>' + T('튄 조각 % 미만 지움', 'Remove pieces below %') + '</span><input type="number" min="0" max="50" step="0.5" data-p="ratio" value="' + PJ.ratio + '"><span title="' + esc(T('마커 사이 거리 허용', 'marker distance tolerance')) + '">' + T('마커 허용 mm', 'Marker tol. mm') + '</span><input type="number" min="0.05" max="5" step="0.05" data-p="tol" value="' + PJ.tol + '"></div>'
    + (PJ.pick.length ? '<fieldset><legend>' + T('가져온 파일 (세션별 최종본)', 'Files used (final per session)') + ' ' + PJ.pick.length + '</legend><table><tr><th>' + T('세션', 'Session') + '</th><th>' + T('삼각형(정리 후)', 'Triangles (cleaned)') + '</th><th>' + T('마커', 'Markers') + '</th><th>' + T('맞춤', 'Alignment') + '</th></tr>' + rows + '</table></fieldset>' : '')
    + (PJ.skip.length ? '<details><summary>' + T('가져오지 않은 파일 ', 'Not used ') + PJ.skip.length + '</summary><div style="max-height:140px;overflow:auto;font-size:11px">' + PJ.skip.map(s => esc(s.p) + ' — ' + esc(s.why)).join('<br>') + '</div></details>' : '')
    + '<fieldset><legend>' + T('원본 우선: 조각별 원본 점구름을 기준 모델에 맞춤', 'Raw first: fit each raw cloud to the reference') + '</legend><div>' + T('세션마다 result\\model.ply(원본)를 기준(이상·설계) 모델에 평면 특징으로 맞추고 1·3·10 mm 안 비율로 판정합니다. 3 mm 안 80% 미만은 비틀린 조각. 융합 메쉬가 없는 세션(점구름만)도 씁니다.', 'Fits each session raw result\\model.ply to the reference model by plane features and reports the share within 1/3/10 mm. Below 80% within 3 mm = twisted piece. Sessions with only a point cloud are used too.') + '</div>'
      + '<button class="b pri" data-a="rawfit"' + (RF.running ? ' disabled' : '') + '>' + T('폴더 고르기 → 조각별 맞춤', 'Choose folder → fit pieces') + '</button>' + (RF.report ? '<button class="b" data-a="rawrep">' + T('보고 저장 (MD)', 'Save report (MD)') + '</button>' : '')
      + (RF.rows.length ? '<table><tr><th>' + T('조각', 'Piece') + '</th><th>1 mm</th><th>3 mm</th><th>10 mm</th><th>' + T('판정', 'Verdict') + '</th></tr>' + RF.rows.map(q => '<tr' + (q.twisted ? ' style="background:#fee2e2"' : '') + '><td style="text-align:left">' + esc(q.session.slice(0, 8)) + (q.raw ? '' : ' *') + '</td>' + [q.f1, q.f3, q.f10].map(v => '<td>' + (isFinite(v) ? Math.round(v * 100) + '%' : '—') + '</td>').join('') + '<td style="text-align:left">' + esc(q.verdict || '') + '</td></tr>').join('') + '</table>' : '') + '</fieldset>'
    + (PJ.out ? '<fieldset><legend>' + T('결과', 'Result') + '</legend><div class="res"><b>' + esc(PJ.out.name) + '</b> — ' + PJ.out.nt.toLocaleString() + T(' 삼각형, ', ' triangles, ') + (PJ.out.bytes / 1048576).toFixed(1) + ' MB, ' + PJ.out.sec.toFixed(1) + T('초', ' s') + '</div><button class="b pri" data-a="save">' + T('STL 다시 저장', 'Save STL again') + '</button><button class="b" data-a="review">' + T('검토 묶음 (zip)', 'Review pack (zip)') + '</button></fieldset>' : '')
    + '</div>';
  if (w.x < 0 && view) { w.x = Math.max(0, view.clientWidth - 470); w.el.style.left = w.x + 'px'; }
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin('proj');
  w.el.querySelectorAll('[data-p]').forEach(i => { i.onchange = () => { PJ[i.dataset.p] = num(i.value, PJ[i.dataset.p]); }; });
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { if (b.dataset.a === 'folder') pjFolder(); else if (b.dataset.a === 'save' && PJ.out) pjSave(PJ.out.name, 'model/stl', PJ.out.stl); else if (b.dataset.a === 'review') rvFromProject(); else if (b.dataset.a === 'rawfit') rawFitFolder(); else if (b.dataset.a === 'rawrep' && RF.report) pjSave(RF.name + '_조각맞춤_보고.md', 'text/markdown', new TextEncoder().encode(RF.report)); }; });
}
ACT.sc_c2c = () => { if (WINS.c2c.open) closeWin('c2c'); else openWin('c2c'); };
ACT.sc_project = () => { if (!WINS.proj.open) openWin('proj'); pjFolder(); };

/* ───── V226: 한 바퀴 이음매 보정 · Claude 검토 묶음(zip) ─────
   이음매 보정 = devcalc dc_loop_close (축·중심 → 각도 펼치기 → 끝 층을 처음 층에 3단계 ICP → 각도 비례 분산 → 겹친 중복 지움).
   검토 묶음 = 5천·2만·8만 면으로 줄인 PLY 셋 + 네 방향 그림 PNG + report.json 을 zip 하나로(수 MB, 대화에 올려 Claude 가 봄). */
const LC = { axis: 0, seam: '', dedup: true, last: null };
async function lcRun() {
  const m = M[1]; if (!m) return tell(T('고칠 스캔이 없습니다', 'No scan to fix'));
  if (!m.nt) return tell(T('점구름은 이음매 보정을 할 수 없습니다(메쉬 Fused.ply 를 쓰십시오)', 'Point clouds cannot be seam-fixed (use the Fused.ply mesh)'));
  busy(true, T('이음매 보정 중… (축 맞춤 → 펼치기 → 3단계 맞춤)', 'Fixing seam… (axis → unwrap → 3-level fit)')); await tick();
  try {
    const t0 = Date.now(); const r = await call('loopclose', { slot: 1, axis: LC.axis, seam: LC.seam, dedup: LC.dedup });
    if (!r || !r.ok) { const why = { '-1': T('면이 너무 적음', 'too few faces'), '-2': T('축·중심을 못 맞춤', 'axis/center fit failed'), '-3': T('이음매를 못 찾음 — 이음매 각도를 넣어 보십시오', 'seam not found — enter the seam angle'), '-4': T('이음매 양쪽 면이 모자람', 'not enough faces on both sides of the seam') }[String(r && r.code)] || T('실패', 'failed');
      LC.last = { err: why }; buildWin('edit'); return tell(T('이음매 보정 못 함: ', 'Seam fix failed: ') + why); }
    r.sec = (Date.now() - t0) / 1000; LC.last = r; edMesh(r);
    tell(T('이음매 보정: 단차 ', 'Seam fixed: step ') + r.before[0].toFixed(3) + ' → ' + r.after[0].toFixed(3) + T(' mm (RMS)', ' mm (RMS)') + T(' · Ctrl+Z 되돌리기', ' · Ctrl+Z to undo'));
  } finally { busy(false); }
}
function lcHtml() {
  const r = LC.last, f = (v, d) => isFinite(v) ? (+v).toFixed(d == null ? 3 : d) : '—';
  return '<fieldset><legend>' + T('한 바퀴 이음매 단차 보정', 'Loop seam (drift) fix') + '</legend>'
    + '<div class="g"><span title="' + esc(T('둥근 부재의 가운데 축. 자동이 틀리면 고르십시오', 'Axis of the round part; pick one if auto is wrong')) + '">' + T('축', 'Axis') + '</span><select data-l="axis">' + [T('자동', 'Auto'), 'X', 'Y', 'Z'].map((n, i) => '<option value="' + i + '"' + (LC.axis === i ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>'
    + '<span title="' + esc(T('비우면 자동. 각도 0 = 축과 가장 덜 나란한 X·Y·Z 쪽, 반시계', 'Blank = auto. 0° = the X/Y/Z direction least parallel to the axis, counter-clockwise')) + '">' + T('이음매 °', 'Seam °') + '</span><input type="text" data-l="seam" style="width:52px" placeholder="' + T('자동', 'auto') + '" value="' + esc(LC.seam) + '"></div>'
    + '<label><input type="checkbox" data-lc="dedup"' + (LC.dedup ? ' checked' : '') + '> ' + T('겹친 두 층 중 하나 지우기', 'Remove the duplicate overlapping layer') + '</label><br>'
    + '<button class="b pri" data-a="loop">' + T('이음매 보정', 'Fix seam') + '</button>'
    + (r ? (r.err ? '<div class="res" style="color:#b91c1c">' + esc(r.err) + '</div>'
      : '<div class="res">' + T('단차 RMS ', 'Step RMS ') + '<b>' + f(r.before[0]) + ' → ' + f(r.after[0]) + '</b> mm · 95% ' + f(r.before[1]) + ' → ' + f(r.after[1]) + ' mm<br>'
        + (r.open ? T('겹침 ', 'overlap ') + f(r.overlap, 1) + '°' : T('맞닿은 계단', 'abutting step')) + T(' · 이음매 ', ' · seam ') + f(r.seam, 1) + '° · R ' + f(r.radius, 1) + ' mm<br>'
        + T('루프 오차 ', 'Loop error ') + f(r.rot, 3) + '° / ' + f(r.trans, 3) + T(' mm → 둘레에 고르게 나눔', ' mm → spread around') + '<br>'
        + T('단계 RMS ', 'Level RMS ') + r.lv.map(v => f(v, 4)).join(' → ') + (r.deleted ? T(' · 중복 ', ' · duplicate ') + (+r.deleted).toLocaleString() + T(' 면 지움', ' faces removed') : '') + ' · ' + f(r.sec, 1) + T('초', ' s') + '</div>') : '')
    + '</fieldset>'
    + '<fieldset><legend>' + T('Claude 검토 묶음', 'Claude review pack') + '</legend><div style="font-size:11px;opacity:.8">' + T('5천·2만·8만 면으로 줄인 메쉬 + 네 방향 그림 + 수치를 zip 하나(수 MB)로 저장합니다. 대화에 올리면 Claude 가 보고 보고합니다.', 'Saves meshes reduced to 5k/20k/80k faces + a 4-view picture + numbers as one zip (a few MB). Upload it to the chat for Claude to review.') + '</div>'
    + '<button class="b" data-a="review">' + T('검토 묶음 저장 (zip)', 'Save review pack (zip)') + '</button></fieldset>';
}
function lcWire(w) {
  w.el.querySelectorAll('[data-l]').forEach(i => { i.onchange = () => { LC[i.dataset.l] = i.dataset.l === 'axis' ? +i.value : i.value.trim(); }; });
  w.el.querySelectorAll('[data-lc]').forEach(i => { i.onchange = () => { LC[i.dataset.lc] = i.checked; }; });
}
/* ── zip (저장만, 압축 없음) ── */
const CRCT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRCT[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files) { // files: [{name, data:Uint8Array}]
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) { const nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + f.data.length; }
  const csz = cen.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
  const all = [...parts, ...cen, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of all) { out.set(x, o); o += x.length; } return out;
}
/* ── 네 방향 그림(엔진과 무관한 소프트웨어 그림) ── */
function rvViews(pos, idx, nt, title, lines) {
  const W = 800, H = 600, cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2 + 70; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const c = [0, 1, 2].map(k => (lo[k] + hi[k]) / 2);
  const s2 = Math.SQRT1_2, s3 = 1 / Math.sqrt(3), s6 = 1 / Math.sqrt(6);
  const V = [ // [오른쪽, 위, 보는 쪽(앞이 +)]
    [T('정면 (−Y 에서)', 'Front (from −Y)'), [1, 0, 0], [0, 0, 1], [0, -1, 0]],
    [T('윗면 (+Z 에서)', 'Top (from +Z)'), [1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [T('오른쪽 (+X 에서)', 'Right (from +X)'), [0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [T('등각', 'Isometric'), [s2, -s2, 0], [-s6, -s6, 2 * s6], [s3, s3, s3]]];
  V.forEach(([nm, R, U, F], vi) => {
    const ox = (vi % 2) * W, oy = (vi >> 1) * H; g.save(); g.beginPath(); g.rect(ox, oy, W, H); g.clip();
    const pr = i => { const d = [pos[i * 3] - c[0], pos[i * 3 + 1] - c[1], pos[i * 3 + 2] - c[2]]; return [dot3(d, R), dot3(d, U), dot3(d, F)]; };
    const P = new Float32Array(pos.length); let ex = 1e-9, ey = 1e-9; for (let i = 0; i < pos.length / 3; i++) { const q = pr(i); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; ex = Math.max(ex, Math.abs(q[0])); ey = Math.max(ey, Math.abs(q[1])); }
    const sc = Math.min((W - 40) / (2 * ex), (H - 60) / (2 * ey)), cx = ox + W / 2, cy = oy + H / 2 + 10;
    const ord = new Uint32Array(nt).map((_, t) => t), dz = new Float32Array(nt);
    for (let t = 0; t < nt; t++) dz[t] = P[idx[t * 3] * 3 + 2] + P[idx[t * 3 + 1] * 3 + 2] + P[idx[t * 3 + 2] * 3 + 2];
    ord.sort((a, b) => dz[a] - dz[b]); // 먼 것부터(뒤 = 보는 쪽 반대)
    for (const t of ord) { const a = idx[t * 3], b = idx[t * 3 + 1], d = idx[t * 3 + 2];
      const A = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], B = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], D = [P[d * 3], P[d * 3 + 1], P[d * 3 + 2]];
      const n = nrm3(cross3(sub3(B, A), sub3(D, A))); const sh = 0.25 + 0.75 * Math.abs(n[2]) * 0.8 + 0.2 * Math.abs(n[1]);
      const k = Math.round(Math.min(1, sh) * 210 + 25); g.fillStyle = g.strokeStyle = 'rgb(' + k + ',' + k + ',' + Math.min(255, k + 12) + ')';
      g.beginPath(); g.moveTo(cx + A[0] * sc, cy - A[1] * sc); g.lineTo(cx + B[0] * sc, cy - B[1] * sc); g.lineTo(cx + D[0] * sc, cy - D[1] * sc); g.closePath(); g.fill(); g.lineWidth = 0.6; g.stroke(); }
    // 100 mm 자
    const bar = 100 * sc; g.fillStyle = '#111'; g.font = '14px sans-serif'; g.fillText(nm, ox + 10, oy + 20); g.fillRect(ox + 10, oy + H - 20, bar, 3); g.fillText('100 mm', ox + 14 + bar, oy + H - 14);
    g.restore(); g.strokeStyle = '#999'; g.lineWidth = 1; g.strokeRect(ox + 0.5, oy + 0.5, W - 1, H - 1);
  });
  g.fillStyle = '#111'; g.font = 'bold 16px sans-serif'; g.fillText(title, 10, H * 2 + 24); g.font = '13px sans-serif'; (lines || []).slice(0, 2).forEach((l, i) => g.fillText(l, 10, H * 2 + 44 + i * 18));
  const b64 = cv.toDataURL('image/png').split(',')[1], bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
/* 검토 묶음: src = {name, slot?(이미 올린 칸) | pos/idx/nv/nt(새로 올림), info} */
async function rvPack(src, o) {
  o = o || {};
  const temp = src.slot == null; if (temp && M[1]) return tell(T('고치기 창을 먼저 닫아 주십시오', 'Close the edit window first')), null;
  busy(true, T('검토 묶음 만드는 중…', 'Building review pack…')); await tick();
  try {
    const sl = temp ? 1 : src.slot; if (temp) await call('load', { slot: 1, buf: pjPly(src.pos, src.idx, src.nv, src.nt).buffer });
    const files = [], lv = [];
    for (const [k, tg] of [['L1', 5000], ['L2', 20000], ['L3', 80000]]) { const d = await call('dec', { slot: sl, target: tg }); if (!d || !d.ok) continue; lv.push({ level: k, faces: d.nt, verts: d.nv, cell_mm: +d.cell.toFixed(3), d });
      files.push({ name: k + '_' + d.nt + 'f.ply', data: pjPly(d.pos, d.idx, d.nv, d.nt) }); }
    if (temp) await call('clear', { slot: 1 });
    if (!lv.length) return tell(T('줄일 메쉬가 없습니다', 'No mesh to reduce')), null;
    const mid = (lv[1] || lv[0]).d, lc = LC.last && !LC.last.err ? LC.last : null;
    const L = [T('원본 ', 'Original ') + (+src.nt).toLocaleString() + T(' 면 · 검토 단계 ', ' faces · review levels ') + lv.map(x => x.faces.toLocaleString()).join(' / ') + T(' 면', ' faces')];
    if (lc) L.push(T('이음매 보정: 단차 RMS ', 'Seam fix: step RMS ') + lc.before[0].toFixed(3) + ' → ' + lc.after[0].toFixed(3) + ' mm, ' + T('루프 오차 ', 'loop error ') + lc.rot.toFixed(3) + '° / ' + lc.trans.toFixed(3) + ' mm');
    files.push({ name: 'views.png', data: rvViews(mid.pos, mid.idx, mid.nt, src.name, L) });
    const rep = { app: 'Starworks Craft CAD', ver: (document.querySelector('#ver') || {}).textContent || '', time: new Date().toISOString(), source: src.name, faces: src.nt, verts: src.nv, levels: lv.map(({ d, ...x }) => x), seam_fix: lc && { open_overlap: lc.open, overlap_deg: lc.overlap, seam_deg: lc.seam, radius_mm: lc.radius, axis: lc.axis, center: lc.center, step_before_mm: { rms: lc.before[0], p95: lc.before[1] }, step_after_mm: { rms: lc.after[0], p95: lc.after[1] }, loop_error: { rot_deg: lc.rot, trans_mm: lc.trans }, level_rms: lc.lv, removed_faces: lc.deleted }, info: src.info || null,
      note: 'L1 → L2 → L3: coarse to fine. Units mm. Coordinates as in the original scan file.' };
    files.push({ name: 'report.json', data: new TextEncoder().encode(JSON.stringify(rep, null, 1)) });
    const zip = zipStore(files), fname = String(src.name || 'scan').replace(/\.(stl|ply|obj)$/i, '').replace(/[^\w.-]+/g, '_') + '_review.zip';
    if (o.save !== false) pjSave(fname, 'application/zip', zip);
    tell(T('검토 묶음 저장: ', 'Review pack saved: ') + fname + ' (' + (zip.length / 1048576).toFixed(1) + ' MB) — ' + T('대화에 올려 주시면 Claude 가 봅니다', 'upload it to the chat for Claude'));
    return { file: fname, bytes: zip.length, files: files.map(f => ({ name: f.name, bytes: f.data.length })), report: rep, zip: o.keep ? zip : undefined };
  } finally { busy(false); }
}
function rvFromEdit() { const m = M[1]; if (!m) return tell(T('스캔이 없습니다', 'No scan')); const c = compOf(SCC); return rvPack({ name: (c && (c.src || c.name)) || m.name, slot: 1, nt: m.nt, nv: m.nv }); }
function rvFromProject() { if (!PJ.out) return tell(T('먼저 조립하십시오', 'Assemble first')); return rvPack({ name: PJ.out.name, pos: PJ.out.P, idx: PJ.out.I, nv: PJ.out.nv, nt: PJ.out.nt, info: { sessions: PJ.rows.map(r => ({ dir: r.dir, file: r.file, faces: r.nt, markers: r.mk, how: r.how, marker_rms: r.mrms, icp_rms: r.rms })) } }); }

/* ───── V227: 구멍·형상 복원 · AI 명령 묶음 · Creality to Claude ─────
   계산은 devcalc(Rust): dc_holes·dc_fill_holes·dc_rect_cut·dc_sel_plane·dc_sel_flatten·dc_sel_obox.
   AI(Claude·Gemini·GPT)는 지침서(ai_guide.md)+그림+요약을 보고 JSON 명령 목록으로 답 → scanOps 가 원본에 실행. */
const HO = { list: [], show: true, maxd: 15, mode: 0, cur: -1, w: '', h: '' };
const HMODE = ['auto', 'flat', 'curved', 'smooth'];
async function hoFind(quiet) {
  if (!M[1] || !M[1].nt) return null;
  const r = await call('holes', { slot: 1 }); if (!r || !r.ok) return null;
  HO.list = r.list; if (HO.cur >= HO.list.length) HO.cur = -1;
  if (!quiet) { const nb = HO.list.filter(h => !h.border); tell(T('구멍 ', 'Holes: ') + nb.length + T('개 (바깥 테두리 빼고)', ' (excluding the outer border)')); }
  buildWin('edit'); draw(); return HO.list;
}
const modeNo = m => typeof m === 'number' ? m : Math.max(0, HMODE.indexOf(String(m || 'auto')));
async function hoFill(which, mode, maxd) {
  if (!M[1]) return null; if (!HO.list.length) await hoFind(true);
  busy(true, T('구멍 메우는 중…', 'Filling holes…')); await tick();
  try { const r = await call('fill', { slot: 1, which: which == null ? -1 : which, mode: modeNo(mode), maxd: +maxd || 0 });
    if (!r || !r.ok) { tell(T('메울 구멍이 없습니다', 'No holes to fill')); return null; }
    edMesh(r); tell(T('구멍 ', 'Filled ') + r.n + T('개 메움 (+', ' holes (+') + (+r.added).toLocaleString() + T(' 면, 평면 ', ' faces, flat ') + r.modes.flat + T(' · 곡면 ', ' · curved ') + r.modes.curved + T(' · 매끈 ', ' · smooth ') + r.modes.smooth + ')' + T(' · Ctrl+Z 되돌리기', ' · Ctrl+Z to undo'));
    HO.cur = -1; await hoFind(true); return r; } finally { busy(false); }
}
async function hoRect(o) {
  if (!M[1]) return null; o = o || {}; let h = null;
  if (o.id != null) { if (!HO.list.length) await hoFind(true); h = HO.list[o.id]; }
  const c = o.c || (h && h.rc), n = o.n || (h && h.n), ax = o.ax || (h && h.rax), w = +o.w || (h && h.rect[0]), hh = +o.h || (h && h.rect[1]);
  if (!c || !n || !ax || !(w > 0) || !(hh > 0)) { tell(T('사각 구멍: 가운데·방향·크기가 필요합니다(구멍을 고르거나 값을 넣으십시오)', 'Rectangular hole: needs center, direction and size (pick a hole or enter values)')); return null; }
  // 메운 뒤 뚫기: 구멍 번호가 있으면 먼저 평면으로 메움
  if (h && o.fill !== false) { const f = await call('fill', { slot: 1, which: o.id, mode: 1, maxd: 0 }); if (f && f.ok) edMesh(f); }
  const r = await call('rectcut', { slot: 1, c, n, ax, w, h: hh, dep: +o.depth || 2 });
  if (!r || !r.ok) { tell(T('자를 면이 없습니다', 'Nothing to cut')); return null; }
  edMesh(r); tell(T('사각 구멍 ', 'Rectangular hole ') + (+w).toFixed(2) + ' × ' + (+hh).toFixed(2) + T(' mm 로 다듬음', ' mm cut') + T(' · Ctrl+Z 되돌리기', ' · Ctrl+Z to undo'));
  HO.cur = -1; await hoFind(true); return { w, h: hh, c, n, ax, removed: r.n };
}
async function hoFlat() {
  if (!M[1] || !ED.n) return tell(T('먼저 펼 곳을 고르십시오', 'Select the area to flatten first')), null;
  const p = await call('selplane', { slot: 1 }); const r = await call('flatten', { slot: 1 }); if (!r || !r.ok) return null;
  edMesh(r); tell(T('고른 곳을 평면으로 폄 (꼭짓점 ', 'Flattened selection (') + r.n.toLocaleString() + T('개, 원래 흩어짐 ', ' vertices, was RMS ') + (p && p.ok ? p.rms.toFixed(3) : '—') + ' mm)'); return { n: r.n, rms: p && p.rms };
}
async function hoBox(o) { if (!M[1]) return null; const r = await call('obox', { slot: 1, c: o.c, ax: o.ax || [1, 0, 0], ay: o.ay || [0, 1, 0], h: o.half || o.h, mode: ({ new: 0, add: 1, sub: 2 })[o.mode] || 0 }); edGot(r, T('상자로 고름', 'Box selected')); return r && r.n; }
function hoHtml() {
  const f = (v, d) => isFinite(v) ? (+v).toFixed(d == null ? 1 : d) : '—';
  const L = HO.list.map((h, i) => ({ h, i })).filter(x => !x.h.border);
  const rows = L.slice(0, 60).map(({ h, i }) => '<tr data-h="' + i + '" style="cursor:pointer' + (HO.cur === i ? ';background:#fde68a' : '') + '"><td>H' + i + '</td><td style="text-align:right">' + f(h.diam) + '</td><td style="text-align:right">' + f(h.rect[0]) + '×' + f(h.rect[1]) + '</td><td><button class="b" data-hf="' + i + '" style="padding:0 4px">' + T('메움', 'Fill') + '</button></td></tr>').join('');
  const cur = HO.list[HO.cur];
  return '<fieldset><legend>' + T('구멍·형상 복원', 'Holes & shape repair') + '</legend>'
    + '<button class="b" data-a="hfind">' + T('구멍 찾기', 'Find holes') + '</button>'
    + (HO.list.length ? ' <span style="font-size:11px">' + L.length + T('개', '') + '</span>' : '')
    + (L.length ? '<div style="max-height:150px;overflow:auto"><table style="width:100%;font-size:11px"><tr><th>#</th><th>' + T('크기', 'Size') + '</th><th>' + T('사각 W×H', 'Rect W×H') + '</th><th></th></tr>' + rows + '</table></div>' : '')
    + '<div class="g"><span>' + T('모양', 'Shape') + '</span><select data-ho="mode">' + [T('자동', 'Auto'), T('평면', 'Flat'), T('곡면', 'Curved'), T('매끈', 'Smooth')].map((n, i) => '<option value="' + i + '"' + (HO.mode === i ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>'
    + '<span>' + T('이하 mm', '≤ mm') + '</span><input type="number" min="0" step="1" data-ho="maxd" value="' + HO.maxd + '" style="width:52px"></div>'
    + '<button class="b pri" data-a="hfillall">' + T('작은 구멍 모두 메우기', 'Fill all small holes') + '</button>'
    + (cur ? '<div style="margin-top:4px;padding:4px;border:1px solid #fbbf24;border-radius:4px">H' + HO.cur + ': ' + T('크기 ', 'size ') + f(cur.diam) + ' mm<br>'
      + '<div class="g"><span>W</span><input type="number" step="0.1" data-ho="w" style="width:60px" value="' + (HO.w || f(cur.rect[0], 2)) + '"><span>H</span><input type="number" step="0.1" data-ho="h" style="width:60px" value="' + (HO.h || f(cur.rect[1], 2)) + '"></div>'
      + '<button class="b" data-a="hfillone">' + T('이 구멍 메우기', 'Fill this hole') + '</button><button class="b" data-a="hrect">' + T('사각 구멍으로 다듬기', 'Trim to rectangle') + '</button></div>' : '')
    + '<br><button class="b" data-a="hflat"' + (ED.n ? '' : ' disabled') + '>' + T('고른 곳 평면으로 펴기', 'Flatten selection') + '</button>'
    + '</fieldset>';
}
function hoWire(w) {
  w.el.querySelectorAll('[data-ho]').forEach(i => { i.onchange = () => { const k = i.dataset.ho; HO[k] = k === 'mode' ? +i.value : (k === 'w' || k === 'h') ? i.value : num(i.value, HO[k]); }; });
  w.el.querySelectorAll('tr[data-h]').forEach(r => { r.onclick = e => { if (e.target.dataset.hf != null) return; HO.cur = +r.dataset.h; HO.w = HO.h = ''; buildWin('edit'); draw(); }; });
  w.el.querySelectorAll('[data-hf]').forEach(b => { b.onclick = e => { e.stopPropagation(); hoFill(+b.dataset.hf, HO.mode, 0); }; });
}
/* 구멍 번호 꼬리표(3D 위) */
function hoLabels() {
  if (!ED.on || !HO.show || !M[1]) return '';
  let h = ''; HO.list.forEach((q, i) => { if (q.border) return; const s = project(xp(X, q.c)); if (!s) return; h += '<div class="pp ' + (HO.cur === i ? 'r' : 's') + '" style="left:' + s[0].toFixed(1) + 'px;top:' + s[1].toFixed(1) + 'px;width:auto;padding:0 3px;font-size:10px">H' + i + '</div>'; });
  return h;
}
/* ── AI 명령 실행기 (모든 AI 답이 같은 길) ── */
async function scanOps(spec) {
  let o = spec; if (typeof o === 'string') { const t = o.replace(/^[\s\S]*?```(?:json)?\s*/i, m => m).match(/\{[\s\S]*\}/); o = JSON.parse(t ? t[0] : o); }
  const ops = Array.isArray(o) ? o : (o.ops || []); if (!M[1] && ops.some(q => !/^(solid|note|deform|edges|cloud_planes)$/.test(String(q.op)) && !(q.op === 'planes' && q.source === 'cloud'))) throw new Error(T('스캔 고치기 창이 열려 있어야 합니다', 'The scan edit window must be open'));
  const base = !M[1] ? [] : HO.list.length ? HO.list.slice() : (await hoFind(true)) || [];
  const byOrig = id => { const h0 = base[id]; if (!h0) return null; let bi = -1, bd = 1e18; HO.list.forEach((h, i) => { const d = Math.hypot(h.c[0] - h0.c[0], h.c[1] - h0.c[1], h.c[2] - h0.c[2]); if (!h.border && d < bd) { bd = d; bi = i; } }); return bd <= Math.max(1, h0.diam * 0.25) ? bi : null; };
  const log = []; const n0 = M[1] ? edTotal() : 0;
  for (const [k, q] of ops.entries()) {
    try {
      let r = null; const op = String(q.op || '');
      if (op === 'remove_small') { ED.ratio = +q.ratio || 5; await edSmall(); r = ED.n ? (await edDel(), 'removed') : 'none'; }
      else if (op === 'fill_holes') r = await hoFill(null, q.mode, +q.max_diam || HO.maxd);
      else if (op === 'fill_hole') { const id = byOrig(+q.id); r = id == null ? 'hole not found' : await hoFill(id, q.mode, 0); }
      else if (op === 'rect_hole') { const id = q.id != null ? byOrig(+q.id) : null; r = await hoRect(Object.assign({}, q, { id })); }
      else if (op === 'select_box') r = await hoBox(q);
      else if (op === 'flatten_selection') r = await hoFlat();
      else if (op === 'delete_selection') r = ED.n ? (await edDel(), 'deleted') : 'nothing selected';
      else if (op === 'loop_close') { LC.axis = { x: 1, y: 2, z: 3 }[String(q.axis || '').toLowerCase()] || 0; LC.seam = q.seam == null ? '' : String(q.seam); r = (await lcRun(), LC.last); }
      else if (op === 'planes' && q.source === 'cloud' || op === 'cloud_planes') r = (await c2cAnalyze(), CLD.planes);
      else if (op === 'planes') r = await rcPlanes(q);
      else if (op === 'cover') r = await rcCover(q);
      else if (op === 'probe') r = await rcProbe(q);
      else if (op === 'walls') r = await rcWalls(q);
      else if (op === 'pview') r = await rcPview(q);
      else if (op === 'fill_plane' || op === 'fillplane') r = await rcFillPlane(q);
      else if (op === 'solid') r = await rcSolid(q);
      else if (op === 'edges') { AI.edges = { rules: q.rules || [], measured: q.measured || [] }; r = (q.planes || RCN.model) ? await rcEdges(q) : { recorded: (q.rules || []).length + (q.measured || []).length }; }
      else if (op === 'deform') r = await rcDeform(q);
      else if (op === 'snap') r = await rcSnap(q);
      else if (op === 'crown') r = await rcCrown(q);
      else if (op === 'pattern') r = await rcPattern(q);
      else if (op === 'align') r = await rcAlign(q);
      else if (op === 'judge') r = await rcJudge(q);
      else if (op === 'note') r = q.text || '';
      else r = 'unknown op';
      log.push({ i: k, op, ok: r != null && !/not found|unknown/.test(String(r)), r: Array.isArray(r) ? r.slice(0, 40) : typeof r === 'object' && r ? Object.fromEntries(Object.entries(r).filter(([kk]) => !/^(pos|idx|nrm|report)$/.test(kk)).slice(0, 12)) : r });
    } catch (e) { log.push({ i: k, op: q.op, ok: false, error: String(e && e.message || e) }); }
  }
  AI.lastLog = log; tell(T('AI 명령 ', 'AI ops ') + log.filter(x => x.ok).length + '/' + log.length + T(' 실행 · 면 ', ' done · faces ') + n0.toLocaleString() + ' → ' + (M[1] ? edTotal() : 0).toLocaleString());
  return { log, faces: [n0, M[1] ? edTotal() : 0] };
}
/* ── AI 에 줄 요약 ── */
async function aiSummary() {
  const m = M[1]; if (!m) return null; await hoFind(true);
  const c = compOf(SCC), r2 = v => Math.round(v * 100) / 100;
  return { file: (c && (c.src || c.name)) || m.name, faces: m.nt, verts: m.nv, bbox_mm: { min: m.lo.map(r2), max: m.hi.map(r2), size: m.hi.map((v, k) => r2(v - m.lo[k])) },
    holes: HO.list.map(h => ({ id: h.id, border: h.border, center: h.c.map(r2), normal: h.n.map(v => Math.round(v * 1000) / 1000), size_mm: r2(h.diam), rect_mm: h.rect.map(r2), rect_center: h.rc.map(r2), rect_axis: h.rax.map(v => Math.round(v * 1000) / 1000), area_mm2: r2(h.area), perimeter_mm: r2(h.perim), boundary_points: h.nv })).filter(h => h.border || h.size_mm >= 1).slice(0, 80),
    seam_fix: LC.last && !LC.last.err ? { before_rms: LC.last.before[0], after_rms: LC.last.after[0] } : null, conditions: aiConds(),
    original_cloud: CLD.n ? { file: CLD.name, points: CLD.n, note: 'model.ply = 융합 전 원본 점(층·겹 그대로). Fused 가 메우거나 뭉갠 곳은 이것으로 확인' } : null,
    mesh_planes: CLD.mplanes || null, cloud_planes: CLD.planes || null,
    model: RCN.model || null, snap: RCN.snap ? RCN.snap.rows : null, crown: RCN.crown ? RCN.crown.result : null, patterns: RCN.pattern ? RCN.pattern.map(p => ({ name: p.name, kind: p.kind })) : null, judge: RCN.judge || null, edges: RCN.edges ? RCN.edges.list.map(e => ({ i: e.i, edge: e.name, concave: e.concave, r: e.r, used: e.used + '/' + e.slices, verdict: e.verdict })) : null };
}
const AI = { keep: true, prim: true, round: 0.5, sym: true, auto: 15, text: '', lastLog: null, guide: null };
function aiConds() { return { edge_rules: '오목=R(안쪽 단 실측 R10), 상자 윗부분 볼록=작은 R(R5~6), 아래 판 쪽=날카롭게; R 은 단면에서 잼', keep_real_openings: AI.keep, prefer_primitives: AI.prim, round_mm: AI.round, use_symmetry: AI.sym, auto_fill_max_mm: AI.auto, free_text: AI.text }; }
async function aiGuide() { if (AI.guide) return AI.guide; let g = ''; try { const base = (document.currentScript && document.currentScript.src) || ''; g = await (await fetch(new URL('ext/scan/ai_guide.md', location.href))).text(); } catch (e) { } AI.guide = g || '(guide missing)'; return AI.guide; }
async function aiPrompt(withRules) {
  const s = await aiSummary(); const g = await aiGuide(); let rules = ''; try { rules = withRules && window.SWAIRules ? await SWAIRules.first('api') : ''; } catch (e) { }
  return (rules ? rules + '\n\n---\n\n' : '') + T('[Creality to Claude] 3D 스캔 메쉬를 지침서대로 판단해 고쳐 주세요.\n', '[Creality to Claude] Repair this 3D scan mesh following the guide.\n')
    + T('도구: 글 명령 `scaninfo`(요약 JSON), `look`(화면 그림, 필요하면 view iso/front/top 으로 돌려 보기), 그리고 판단이 서면 `scanops {JSON}` 로 명령 목록을 실행하세요. 실행 뒤 `scaninfo` 로 결과를 확인하고 한국어로 짧게 보고하세요.\n\n', 'Tools: text commands `scaninfo` (summary JSON), `look` (screen picture; rotate with view iso/front/top), then run your op list with `scanops {JSON}`. Check with `scaninfo` afterwards and report briefly.\n\n')
    + '## 지침서 / Guide\n' + g + '\n\n## summary.json\n```json\n' + JSON.stringify(s) + '\n```\n';
}
async function aiSendClaude() {
  if (!window.SWClaude) return tell(T('Claude 대화 창이 없습니다 — [다른 AI 용 묶음]을 저장해 올려 주십시오', 'Claude chat is not available — save the pack for another AI')), null;
  const p = await aiPrompt(true); SWClaude.open(); return SWClaude.send(p);
}
/* ── 재구성(현장 scanfix 이식, Rust recon.rs): 평면 찾기·덮임 그림·평면 메움·높이 분포·홈 벽·새 입체 ── */
const RCN = { planes: [], img: null, imgName: '' };
const pv = (x, n) => { if (x == null) return null; const a = Array.isArray(x) ? x.map(Number) : String(x).split(',').map(Number); return n && a.length < n ? null : a; };
const plv = q => pv(q.plane || q.pl, 4), hnt = q => pv(q.hint || q.u, 3) || (() => { const p = plv(q); return Math.abs(p[0]) < 0.7 ? [1, 0, 0] : [0, 1, 0]; })();
async function rcPlanes(o) { if (!M[1]) return null; o = o || {}; busy(true, T('평면 찾는 중…', 'Finding planes…')); await tick();
  try { const r = await call('planes', { slot: 1, frac: +o.frac || 0, want: +o.want || 600000 }); RCN.planes = (r && r.list) || [];
    tell(T('평면 ', 'Planes: ') + RCN.planes.length + T('개 찾음', ' found')); return RCN.planes.map(p => ({ id: p.id, plane: p.plane.map((v, k) => +v.toFixed(k < 3 ? 4 : 2)), share_pct: +(p.frac * 100).toFixed(1), rms_mm: +p.rms.toFixed(2), lo: p.lo.map(v => Math.round(v)), hi: p.hi.map(v => Math.round(v)) })); } finally { busy(false); } }
function rcShow(cv, name) { RCN.img = cv.toDataURL('image/png'); RCN.imgName = name; if (!WINS.c2c.open) openWin('c2c'); else buildWin('c2c'); }
async function rcCover(q) {
  const p = plv(q); if (!M[1] || !p) return null; const h = hnt(q);
  const r = await call('cover', { slot: 1, plane: p, hint: h, tol: +q.tol || 4, cell: +q.cell || 3, win: pv(q.window || q.win, 4) });
  if (!r || !r.ok) return { empty: 0, note: 'nothing on this plane' };
  const { nc, nr, i0, j0, cell, grid } = r, ppc = Math.max(1, Math.min(12, Math.floor(1400 / Math.max(nc, nr)))), mg = 50;
  const cv = document.createElement('canvas'); cv.width = nc * ppc + mg + 10; cv.height = nr * ppc + 40; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  const col = ['#ffffff', '#aaafb9', '#ffa032', '#6e96ff']; let cnt = [0, 0, 0, 0];
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc; i++) { const c = grid[j * nc + i]; cnt[c]++; if (!c) continue; g.fillStyle = col[c]; g.fillRect(mg + i * ppc, 5 + (nr - 1 - j) * ppc, ppc, ppc); }
  const step = nc * cell < 450 ? 20 : 100; g.strokeStyle = '#444'; g.fillStyle = '#000'; g.font = '12px sans-serif'; g.setLineDash([2, 2]);
  for (let u = Math.ceil(i0 * cell / step) * step; u <= (i0 + nc) * cell; u += step) { const x = mg + (u / cell - i0) * ppc; g.beginPath(); g.moveTo(x, 5); g.lineTo(x, 5 + nr * ppc); g.stroke(); g.fillText(String(u), x - 10, 20 + nr * ppc); }
  for (let v = Math.ceil(j0 * cell / step) * step; v <= (j0 + nr) * cell; v += step) { const y = 5 + (j0 + nr - v / cell) * ppc; g.beginPath(); g.moveTo(mg, y); g.lineTo(mg + nc * ppc, y); g.stroke(); g.fillText(String(v), 2, y + 4); }
  g.setLineDash([]); g.fillText(T('회색=면 · 흰=빈 곳 · 주황=아래 다른 면 · 파랑=위 다른 면 · 눈금 ', 'gray=surface · white=empty · orange=other surface below · blue=above · grid ') + step + ' mm', mg, cv.height - 6);
  rcShow(cv, 'cover.png'); return { u_range: [i0 * cell, (i0 + nc) * cell], v_range: [j0 * cell, (j0 + nr) * cell], cell, covered_cells: cnt[1], empty_cells: cnt[0], below: cnt[2], above: cnt[3] };
}
async function rcFillPlane(q) {
  const p = plv(q); if (!M[1] || !p) return null;
  const clips = (q.clips || []).map(c => pv(c, 5)).filter(Boolean), keeps = (q.keeps || q.keep || []).map(k => pv(k, 4)).filter(Boolean).map(k => [k[0], k[1], k[2], k[3], k[4] || 0]);
  busy(true, T('평면 메우는 중…', 'Filling plane…')); await tick();
  try { const r = await call('fillplane', { slot: 1, plane: p, hint: hnt(q), rect: pv(q.rect, 4), clips, keeps, tol: +q.tol || 4, cell: +q.cell || 3 });
    if (!r || !r.ok) return { added: 0 }; edMesh(r); tell(T('평면 메움 +', 'Plane filled +') + r.added.toLocaleString() + T(' 면', ' faces') + (r.pockets ? T(' · 사각 홈 ', ' · pockets ') + r.pockets : '') + T(' · Ctrl+Z 되돌리기', ' · Ctrl+Z to undo')); HO.list = []; return { added: r.added, pockets: r.pockets }; } finally { busy(false); } }
async function rcProbe(q) { const p = plv(q); if (!M[1] || !p) return null; const r = await call('probe', { slot: 1, plane: p, hint: hnt(q), rect: pv(q.rect, 4) }); return r && r.list; }
async function rcWalls(q) { const p = plv(q); if (!M[1] || !p) return null; const r = await call('walls', { slot: 1, plane: p, hint: hnt(q), rect: pv(q.rect || q.window, 4), h: pv(q.h || q.height, 2) || [-7, -2] }); return r && { u_peaks: r.u, v_peaks: r.v }; }
async function rcPview(q) { const p = plv(q); if (!M[1] || !p) return null; const h = hnt(q);
  const d = await call('dec', { slot: 1, target: 40000 }); if (!d || !d.ok) return null;
  const n = (() => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; })(); const hd = h[0] * n[0] + h[1] * n[1] + h[2] * n[2];
  let u = [h[0] - n[0] * hd, h[1] - n[1] * hd, h[2] - n[2] * hd]; const ul = Math.hypot(...u) || 1; u = u.map(x => x / ul); const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const P = new Float32Array(d.pos.length); for (let i = 0; i < P.length; i += 3) { const x = d.pos[i], y = d.pos[i + 1], z = d.pos[i + 2]; P[i] = x * u[0] + y * u[1] + z * u[2]; P[i + 1] = x * v[0] + y * v[1] + z * v[2]; P[i + 2] = x * n[0] + y * n[1] + z * n[2] - p[3]; }
  const png = rvViews(P, d.idx, d.nt, 'plane ' + p.join(','), ['u,v,h frame']); const cv = await new Promise(res => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); res(c); }; im.src = URL.createObjectURL(new Blob([png], { type: 'image/png' })); });
  rcShow(cv, 'pview.png'); return { shown: true };
}
function stlOf(pos, idx, nt) { const b = new ArrayBuffer(84 + nt * 50), dv = new DataView(b); dv.setUint32(80, nt, true);
  for (let t = 0; t < nt; t++) { const o = 84 + t * 50; const P = [0, 1, 2].map(k => [pos[idx[t * 3 + k] * 3], pos[idx[t * 3 + k] * 3 + 1], pos[idx[t * 3 + k] * 3 + 2]]); const a = P[1].map((v, k) => v - P[0][k]), c = P[2].map((v, k) => v - P[0][k]); const nn = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]; const l = Math.hypot(...nn) || 1;
    nn.forEach((v, k) => dv.setFloat32(o + k * 4, v / l, true)); P.forEach((p, i) => p.forEach((v, k) => dv.setFloat32(o + 12 + i * 12 + k * 4, v, true))); }
  return new Uint8Array(b); }
function objOf(pos, idx, nv, nt, title) { const L = ['# ' + title, '# mm, scan file coordinates']; for (let i = 0; i < nv; i++) L.push('v ' + pos[i * 3].toFixed(2) + ' ' + pos[i * 3 + 1].toFixed(2) + ' ' + pos[i * 3 + 2].toFixed(2)); for (let t = 0; t < nt; t++) L.push('f ' + (idx[t * 3] + 1) + ' ' + (idx[t * 3 + 1] + 1) + ' ' + (idx[t * 3 + 2] + 1)); return new TextEncoder().encode(L.join('\n') + '\n'); }

/* ── 첨부(실물 사진·기준 모델·도면): 대표님 12/11 "기준 모델이 있으면 사진을 같이" ── */
const ATT = [];
async function attAdd(files) {
  for (const f of files) { const nm = f.name, ext = (nm.split('.').pop() || '').toLowerCase();
    if (/^(jpe?g|png|webp|heic|bmp)$/.test(ext)) { // 사진은 긴 변 1600px JPEG 로 줄여 첨부 한도 안에
      const url = URL.createObjectURL(f); const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }).catch(() => null);
      if (!im) { tell(T('사진을 읽지 못했습니다: ', 'Could not read photo: ') + nm); continue; }
      const s = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const durl = c.toDataURL('image/jpeg', 0.85), bin = atob(durl.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      ATT.push({ kind: 'photo', name: 'photo_' + (ATT.filter(a => a.kind === 'photo').length + 1) + '.jpg', orig: nm, u8, url: durl });
    } else if (/^(stl|ply|obj|step|stp|igs|iges|part_sw|catpart)$/.test(ext)) {
      const u8 = new Uint8Array(await f.arrayBuffer()); ATT.push({ kind: 'ref', name: 'reference.' + ext, orig: nm, u8 });
      if (/^(stl|ply|obj)$/.test(ext)) { try { await insertFiles([{ name: nm, u8 }]); let comp = null; for (let i = 0; i < 80 && !comp; i++) { comp = CMP.find(c => (c.src || c.name) === nm); if (!comp) await new Promise(r => setTimeout(r, 250)); } if (comp) await setRole('ref', comp.id); } catch (e) { } }
      else if (window.SW && SW.send) { try { SW.send({ t: 'file', op: 'component', name: nm, b64: b64of(u8) }); } catch (e) { } }
    } else ATT.push({ kind: 'doc', name: 'drawing_' + nm.replace(/[^\w.-]+/g, '_'), orig: nm, u8: new Uint8Array(await f.arrayBuffer()) });
  }
  buildWin('c2c'); return ATT.map(a => ({ kind: a.kind, name: a.name, orig: a.orig, bytes: a.u8.length }));
}
function attPick() { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'image/*,.stl,.ply,.obj,.step,.stp,.igs,.iges,.Part_SW,.CATPart,.pdf,.dxf,.dwg'; i.onchange = () => attAdd([...i.files]); i.click(); }

/* ── AI 첨부 묶음: 크롬 Claude 의 [+] 로 바로 올릴 수 있게 (파일마다 10 MB 아래, 20개 아래, 글로 읽히는 OBJ) ── */
const AILIM = { file: 9.5 * 1048576, files: 20 };
async function aiFiles() {
  const m = M[1]; if (!m) return null; const s = await aiSummary(); const g = await aiGuide(); const files = [];
  const add = (n, d) => files.push({ name: n, data: typeof d === 'string' ? new TextEncoder().encode(d) : d });
  const task = T('# 할 일 (Creality to Claude)\n\n1. 이 폴더의 `design_rules.md`(스타웍스 설계 지침 묶음, CAD 내장)와 `ai_guide.md`(지침서)를 먼저 읽고 끝까지 지키십시오.\n2. 실물 사진 `photo_*.jpg` 를 먼저 보고 형상 기준으로 삼으십시오(`reference.*`·`drawing_*` 도 있으면 같이). 스캔은 빈 곳·겹이 있어 사진 없이 물체 범위를 정하지 않습니다.\n3. 세 자료를 비교하십시오: ① 사진(무엇이 있는지의 기준) ② `L1_*.obj`·`L2_*.obj`·`views.png` = 스캔 앱이 고친 Fused 메쉬(겉면은 깨끗하나 구멍·메운 곳이 있음) ③ `C1_cloud_*.obj` = 융합 전 원본 점구름(겹·층이 그대로라 메쉬가 메우거나 뭉갠 곳, 메쉬에 없는 옆면을 확인). `planes.json` 은 CAD 가 메쉬와 점구름에서 각각 찾은 평면(RMS 작은 쪽을 씀), `summary.json` 은 크기·구멍·조건.\n4. 답은 지침서의 JSON 명령 목록 하나 `{"ops":[...]}` 로 주십시오. 새 입체는 `solid`(planes·pockets·base, 둥글기는 `"rounds":"auto","fillet":"auto"` 이면 CAD 가 원본 단면에서 R 을 재서 대표님 규칙대로 넣음) 다음에 `deform`(변형 반영 둘째 모델)을 넣으십시오.\n   모서리 R 규칙: 오목 모서리(안쪽 단)는 R, 상자 윗부분 볼록 모서리는 작은 R, 아래 판 쪽 모서리는 날카롭게. R 을 직접 정하려면 `rounds:[[0,i,j,R]]`, `fillet:R`.\n   역설계 순서(대표님 12/12): 사진 → 큰 형상(`snap` 각도 맞춤: 수평·수직 ±3° → 30/45/60 ±2° → 1° 단위, 벽 구배 0/1/2/3/5°) → 작은 형상(반복은 `pattern` 으로 먼저 분석) → R·필렛·`crown`(활 구배) 마지막 → `deform` → `align`(밑면 Z=0) → 도면. 차이가 오차인지 의도인지는 `judge`(8가지 기준). 0.2 mm 아래는 잡음, 구역 평균으로 판정.\n5. 그 답을 CAD 의 Creality to Claude 창 [AI 답 적용] 칸에 붙여 넣으면 원본 스캔에 실행됩니다.\n\n', '# Task (Creality to Claude)\n\n1. Read `design_rules.md` (Starworks design rules built into the CAD) and `ai_guide.md` first, and follow them throughout.\n2. Look at the real photos `photo_*.jpg` first and treat them (plus `reference.*`/`drawing_*`) as the shape reference; the scan has gaps and layers.\n3. Compare three sources: (1) photos (what really exists), (2) `L1/L2_*.obj`, `views.png` = Fused mesh repaired by the scan app (clean but with holes and filled areas), (3) `C1_cloud_*.obj` = original point cloud before fusion (layers kept; shows what the mesh filled or smoothed and faces missing in the mesh). `planes.json` holds planes found in mesh and cloud.\n4. Answer with one JSON op list `{"ops":[...]}`. For a new body use `solid` (with `"rounds":"auto","fillet":"auto"` the CAD measures R in sections and applies the rules), then `deform` for the deformation model.\n   Edge R rules: concave edges get R, convex edges at the box top a small R, edges toward the base plate sharp. Or give `rounds:[[0,i,j,R]]`, `fillet:R` yourself.\n   Order: photos → big shape (`snap`: H/V ±3° → 30/45/60 ±2° → 1° steps, wall draft 0/1/2/3/5°) → small features (`pattern` first) → R/fillet/`crown` last → `deform` → `align` (bottom Z=0) → drawing. Use `judge` (8 criteria) for error vs intent. Below 0.2 mm is noise; judge by zone averages.\n5. Paste it into [Apply AI answer] in the CAD.\n\n')
    + '## ' + T('조건', 'Conditions') + '\n```json\n' + JSON.stringify(aiConds(), null, 1) + '\n```\n' + (ATT.length ? '\n## ' + T('첨부', 'Attachments') + '\n' + ATT.map(a => '- `' + a.name + '` (' + a.kind + ', ' + a.orig + ')').join('\n') + '\n' : '');
  add('00_README_AI.md', task); add('ai_guide.md', g); add('summary.json', JSON.stringify(s, null, 1));
  // V229: 스타웍스 설계 지침 묶음(CAD 내장 ext/ai/rules) — 다른 AI 에 넘기는 묶음마다 한 번
  if (window.SWAIRules) { try { const rt = await SWAIRules.text(); if (rt) add('design_rules.md', rt); } catch (e) { } }
  { const parts = []; if (RCN.snap) parts.push('# 각도 맞춤\n\n' + RCN.snap.report); if (RCN.crown) parts.push('# 활 구배\n\n' + RCN.crown.report); (RCN.pattern || []).forEach(p => parts.push('# 반복 형상 ' + p.name + '\n\n' + p.report)); if (RCN.judge) parts.push('# 오차/의도 판정\n\n' + JSON.stringify(RCN.judge, null, 1)); if (parts.length) add('rev_analysis.md', parts.join('\n\n')); }
  // V228: 원본 점구름(솎음, 점만 OBJ)·평면 표·R 표·단면 그림·변형 보고
  if (CLD.n) { const t = await call('cloudthin', { max: 120000 }); if (t && t.ok) { const L = ['# original point cloud (before fusion), thinned ' + t.n + ' of ' + CLD.n + ' points, mm']; for (let i = 0; i < t.n; i++) L.push('v ' + t.pos[i * 3].toFixed(1) + ' ' + t.pos[i * 3 + 1].toFixed(1) + ' ' + t.pos[i * 3 + 2].toFixed(1)); add('C1_cloud_' + t.n + 'pts.obj', L.join('\n') + '\n'); } }
  if (CLD.mplanes || CLD.planes) add('planes.json', JSON.stringify({ mesh_planes: CLD.mplanes || [], cloud_planes: CLD.planes || [], note: 'plane = [nx,ny,nz,d] 바깥 법선, n·p = d' }, null, 1));
  if (RCN.edges) { add('edges.json', JSON.stringify(RCN.edges.list.map(e => Object.assign({}, e, { sec: undefined })), null, 1)); add('edges_sections.png', dataU8(edgesPng(RCN.edges.list).toDataURL('image/png'))); }
  if (RCN.report) add('deform_report.txt', RCN.report);
  (RCN.deformPics || []).forEach(d => add(d.name, dataU8(d.url)));
  for (const [k, tg] of [['L1', 5000], ['L2', 20000]]) { const d = await call('dec', { slot: 1, target: tg }); if (d && d.ok) add(k + '_' + d.nt + 'f.obj', objOf(d.pos, d.idx, d.nv, d.nt, s.file + ' ' + k)); }
  const d2 = await call('dec', { slot: 1, target: 40000 }); if (d2 && d2.ok) add('views.png', rvViews(d2.pos, d2.idx, d2.nt, s.file, [T('구멍 ', 'holes ') + s.holes.filter(h => !h.border).length + ' · bbox ' + s.bbox_mm.size.join(' × ') + ' mm']));
  if (RCN.img) { const b = atob(RCN.img.split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); add(RCN.imgName || 'analysis.png', u); }
  const skipped = [];
  ATT.forEach(a => { if (a.u8.length > AILIM.file) skipped.push(a.orig); else add(a.name, a.u8); });
  while (files.length > AILIM.files) skipped.push(files.pop().name);
  return { files, summary: s, skipped };
}
async function aiPack(o) {
  o = o || {}; if (!o.noPhoto && !needPhoto()) return null; const r = await aiFiles(); if (!r) return null; const base = String(r.summary.file).replace(/\.(stl|ply|obj)$/i, '').replace(/[^\w.-]+/g, '_') + '_AI';
  // 홈페이지·설치판: 폴더째 쓰기(크롬 Claude [+] 로 파일을 한꺼번에 고르기 쉬움). 아티팩트 틀 안 등은 zip.
  let how = 'zip';
  if (!o.zip && window.showDirectoryPicker && window.top === window) {
    try { const root = await window.showDirectoryPicker({ id: 'swscan-ai', mode: 'readwrite' }); const dir = await root.getDirectoryHandle(base, { create: true });
      for (const f of r.files) { const fh = await dir.getFileHandle(f.name, { create: true }); const w = await fh.createWritable(); await w.write(f.data); await w.close(); }
      how = 'folder'; tell(T('AI 첨부 폴더: ', 'AI folder: ') + root.name + '/' + base + ' (' + r.files.length + T('개 파일', ' files') + ')'); } catch (e) { if (e && e.name === 'AbortError') return null; how = 'zip'; }
  }
  if (how === 'zip') { const zip = zipStore(r.files), fname = base + '.zip'; pjSave(fname, 'application/zip', zip); tell(T('AI 묶음 저장: ', 'AI pack saved: ') + fname + ' (' + (zip.length / 1048576).toFixed(1) + ' MB) — ' + T('풀어서 파일들을 크롬 Claude [+] 로 올리십시오', 'unzip and attach the files with [+] in Chrome Claude')); }
  if (r.skipped.length) tell(T('첨부 한도(10 MB·20개)로 뺀 것: ', 'Left out for upload limits: ') + r.skipped.join(', '));
  C2C.packed = { how, name: base, files: r.files.map(f => f.name) }; buildWin('c2c');
  return { how, folder: base, files: r.files.map(f => ({ name: f.name, bytes: f.data.length })), skipped: r.skipped };
}
/* 크롬 Claude 에게 줄 말(복사). 크롬 Claude 는 이 페이지를 보고 글 명령 칸(#power) 또는 window.SW.run(...) 으로 scaninfo·scanops 를 씀 */
/* 대표님 12/11 "사진을 꼭 첨부": AI 에 넘기기 전에 실물 사진 필수 */
function needPhoto() { if (ATT.some(a => a.kind === 'photo')) return true; tell(T('실물 사진을 먼저 넣어 주십시오 — 2~3장(위·옆·반대편). [+ 첨부…] 단추', 'Attach real photos first — 2–3 shots (top, side, opposite). Use [+ Attach…]')); C2C.needPhoto = true; buildWin('c2c'); return false; }
function c2cAsk() { return T('이 탭의 Starworks Craft CAD 에 3D 스캔이 열려 있습니다(Creality to Claude 창). 맨 처음 한 번 JavaScript `await SWAIRules.text()` 로 CAD 에 들어 있는 스타웍스 설계 지침 묶음을 읽고 이 대화 끝까지 지키세요(다시 보내지 않음). 지침서는 창의 "지침서·요약" 칸(#c2c-prompt)에 있습니다. 창의 실물 사진을 먼저 보고 형상 기준으로 삼으세요(사진이 없으면 사용자에게 2~3장을 먼저 달라고 하세요). 스캔은 세 가지를 비교하세요: 사진(무엇이 있는지), Fused 메쉬(앱이 고친 겉면, 구멍·메운 곳 있음), 원본 점구름 model.ply(융합 전, 겹·층 그대로; scaninfo 의 cloud_planes·original_cloud). 순서는 지침서대로 평면 → `snap`(각도 맞춤: 수평·수직 ±3° → 30/45/60 ±2° → 1° 단위) → 홈·벽(반복은 `pattern` 먼저) → `solid`(rounds:"auto", fillet:"auto" 면 CAD 가 단면에서 R 을 재서 대표님 규칙으로 넣음) → `crown`(활 구배) → `deform`(변형 반영 둘째 모델) → `align`(밑면 Z=0). 오차인지 의도인지는 `judge`. 상태줄 글 명령 칸이나 JavaScript `await SW.run("scaninfo")` 로 요약을 읽고, 화면을 돌려 보며(view iso/front/top) 판단한 뒤 `SW.run("scanops " + JSON.stringify({ops:[...]}))` 로 고치고, 새 입체는 solid 명령으로 만드세요. 끝나면 무엇을 했는지 한국어로 짧게 알려 주세요.', 'This tab has Starworks Craft CAD open with a 3D scan (Creality to Claude window). First, once, read the Starworks design rules built into the CAD with `await SWAIRules.text()` and follow them for the whole session. The guide is in the window\'s "guide & summary" box (#c2c-prompt). If photos are shown there, use them as the shape reference first. Compare photos, the Fused mesh (app-repaired, with holes) and the original pre-fusion cloud model.ply (cloud_planes in scaninfo); follow the guide: planes → snap → pockets/walls (pattern first) → solid (rounds:"auto", fillet:"auto" lets the CAD measure R) → crown → deform → align (bottom Z=0); judge for error vs intent. Read the summary with the status-bar command box or `await SW.run("scaninfo")`, look around (view iso/front/top), then repair with `SW.run("scanops " + JSON.stringify({ops:[...]}))`; build a clean body with the solid op. Report briefly when done.'); }
async function c2cCopy() { if (!needPhoto()) return null; const t = c2cAsk(); C2C.prompt = await aiPrompt().catch(() => ''); buildWin('c2c'); try { await navigator.clipboard.writeText(t); tell(T('크롬 Claude 에게 줄 말을 복사했습니다 — 크롬 오른쪽 Claude 창에 붙여 넣으십시오', 'Copied — paste it into Claude in Chrome')); } catch (e) { tell(T('복사가 막혔습니다 — 창 아래 글을 직접 복사하십시오', 'Clipboard blocked — copy the text in the window')); } return t; }
/* AI 답 적용: JSON 명령 또는 AI 가 준 STL·OBJ·PLY 파일(새 부품) */
async function c2cApplyFile() { const L = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.json,.txt,.stl,.ply,.obj'; i.onchange = () => res([...i.files]); i.click(); }); const out = [];
  for (const f of L || []) { if (/\.(json|txt)$/i.test(f.name)) { const t = await f.text(); C2C.answer = t; out.push(await scanOps(t)); } else { const u8 = new Uint8Array(await f.arrayBuffer()); await insertFiles([{ name: f.name, u8 }]); out.push({ inserted: f.name }); tell(T('AI 가 준 모델을 부품으로 넣었습니다: ', 'Inserted AI model: ') + f.name); } }
  buildWin('c2c'); return out; }

/* ── 폴더 기억(대표님 12/11 "폴더를 알려 주면 싹 스캔해서"): 뿌리 폴더를 한 번 고르면 IndexedDB 에 핸들 저장, 다음부터 이름(CTT-02)만으로 찾음 ── */
const idb = (mode, fn) => new Promise((res, rej) => { const q = indexedDB.open('swscan', 1); q.onupgradeneeded = () => q.result.createObjectStore('h'); q.onerror = () => rej(q.error); q.onsuccess = () => { const tx = q.result.transaction('h', mode); const r = fn(tx.objectStore('h')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); }; });
async function rootGet() { try { return await idb('readonly', s => s.get('root')); } catch (e) { return null; } }
async function rootPick() { if (!window.showDirectoryPicker || window.top !== window) { tell(T('이 화면(아티팩트 틀 안)에서는 폴더 기억이 안 됩니다 — 홈페이지·설치판에서 쓰십시오. 지금은 폴더를 바로 고르십시오.', 'Folder memory needs the homepage/installed app — pick the folder directly here.')); return null; }
  const h = await window.showDirectoryPicker({ id: 'swscan-root', mode: 'read' }).catch(() => null); if (!h) return null; await idb('readwrite', s => s.put(h, 'root')); C2C.root = h.name; buildWin('c2c'); tell(T('스캔 뿌리 폴더 기억: ', 'Scan root remembered: ') + h.name); return h.name; }
async function walk(dir, pre, out, depth) { for await (const [n, h] of dir.entries()) { if (h.kind === 'file') { if (/\.(ply|stl|obj|obscan|obmc|obproj)$/i.test(n)) out.push({ path: pre + n, h }); } else if (depth < 6 && !/^(thumbnails|temp)$/i.test(n)) await walk(h, pre + n + '/', out, depth + 1); } return out; }
async function c2cByName(name) {
  const root = await rootGet(); if (!root) { tell(T('먼저 [스캔 뿌리 폴더 기억]으로 폴더를 한 번 고르십시오', 'Remember a scan root folder first')); return null; }
  if ((await root.queryPermission({ mode: 'read' })) !== 'granted' && (await root.requestPermission({ mode: 'read' })) !== 'granted') return null;
  const want = String(name || '').trim().toLowerCase(); let hit = null;
  const find = async (d, depth) => { for await (const [n, h] of d.entries()) { if (h.kind !== 'directory') continue; if (n.toLowerCase() === want) return h; if (!hit && n.toLowerCase().includes(want)) hit = h; if (depth < 3) { const r = await find(h, depth + 1); if (r) return r; } } return null; };
  const dir = (await find(root, 0)) || hit; if (!dir) { tell(T('"', '"') + name + T('" 폴더를 찾지 못했습니다', '" not found')); return null; }
  const files = await walk(dir, dir.name + '/', [], 0); const list = [];
  for (const f of files) { const file = await f.h.getFile(); list.push({ path: f.path, file, name: file.name, lastModified: file.lastModified }); }
  tell(T('찾음: ', 'Found: ') + dir.name + ' (' + list.length + T('개 파일)', ' files)')); return c2cFolder(list);
}
/* ── Creality to Claude 창 ── */
WINS.c2c = { open: false, x: -1, y: 60, el: null };
const C2C = { stage: '', file: '', answer: '', prompt: '', root: '', packed: null };
rootGet().then(h => { if (h) C2C.root = h.name; }).catch(() => { });
async function c2cFolder(list) {
  if (!inScan()) scanOn();
  if (!list) { const L = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true; i.setAttribute('webkitdirectory', ''); i.onchange = () => res([...i.files]); i.click(); }); if (!L || !L.length) return null; list = L.map(f => ({ path: f.webkitRelativePath || f.name, file: f, name: f.name, lastModified: f.lastModified })); }
  if (!WINS.c2c.open) openWin('c2c');
  const sel = pjSelect(list.map(x => ({ path: x.path, name: x.name, lastModified: x.lastModified || (x.file && x.file.lastModified) || 0, _src: x })));
  const mesh = sel.pick.filter(x => /\.(ply|stl|obj)$/i.test(x.nm));
  if (!mesh.length) { tell(T('이 폴더에서 스캔 결과를 찾지 못했습니다', 'No scan result found in this folder')); return null; }
  C2C.stage = T('최종본 ', 'Final files ') + mesh.length + T('개 찾음', ' found') + ' — ' + mesh.map(x => x.p).join(', '); buildWin('c2c');
  let name, u8;
  if (mesh.length === 1) { const it = mesh[0]; name = (it.d.split('/').filter(Boolean).slice(-1)[0] || 'scan') + '_' + it.nm; const src = it.f._src; u8 = src.u8 || new Uint8Array(await src.file.arrayBuffer()); }
  else { const r = await pjRun(list, { save: false, insert: false }); if (!r || !PJ.out) return null; name = PJ.out.name.replace(/\.stl$/i, '.ply'); u8 = pjPly(PJ.out.P, PJ.out.I, PJ.out.nv, PJ.out.nt); }
  name = name.replace(/[^\w.-]+/g, '_');
  // V228: 같은 세션의 원본 점구름(model.ply, 융합 전)도 — 메쉬가 메운 곳·겹을 원본과 비교
  const cl = mesh.length === 1 && !/model\.ply$/i.test(mesh[0].nm) ? cloudOf(list, mesh[0].d) : null;
  if (cl) { try { const src = cl.file || cl; await cloudLoad(src.u8 || src, cl.name || 'model.ply'); } catch (e) { tell(T('원본 점구름을 읽지 못했습니다: ', 'Could not read the original cloud: ') + (e.message || e)); } }
  C2C.file = name; C2C.stage = T('부품으로 넣는 중…', 'Inserting…'); buildWin('c2c');
  await insertFiles([{ name, u8 }]);
  let comp = null; for (let i = 0; i < 160 && !comp; i++) { comp = CMP.find(c => (c.src || c.name) === name); if (!comp) await new Promise(r => setTimeout(r, 250)); }
  if (!comp) { tell(T('부품으로 넣지 못했습니다', 'Could not insert')); return null; }
  await setRole('scan', comp.id); openWin('edit'); await edStart(); if (!ED.on || !M[1]) return null;
  await hoFind(true); if (M[1].nt) await c2cAnalyze().catch(() => null);
  C2C.prompt = await aiPrompt().catch(() => ''); C2C.stage = T('준비됨 — 사진·조건을 넣고 AI 에 맡기십시오', 'Ready — add photos/conditions and hand to AI'); buildWin('c2c');
  return { file: name, faces: M[1].nt, points_only: !M[1].nt, holes: HO.list.filter(h => !h.border).length, cloud: CLD.n ? { file: CLD.name, points: CLD.n } : null, mesh_planes: (CLD.mplanes || []).length, cloud_planes: (CLD.planes || []).length };
}
function buildC2cWin(w) {
  const ch = (k, ko, en) => '<label><input type="checkbox" data-ai="' + k + '"' + (AI[k] ? ' checked' : '') + '> ' + T(ko, en) + '</label><br>';
  const on = !!M[1], dis = on ? '' : ' disabled';
  const photos = ATT.filter(a => a.kind === 'photo');
  w.el.innerHTML = '<div class="hd"><span>Creality to Claude</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd" style="max-width:340px;max-height:78vh;overflow:auto">'
    + '<div style="font-size:12px">' + T('스캔 폴더를 고르면 최종 파일을 찾아 넣고, AI(크롬 Claude 등)가 지침서대로 빈 곳을 메우거나 깨끗한 새 입체를 만듭니다.', 'Pick a scan folder: the final file is inserted, then an AI (e.g. Claude in Chrome) repairs it or rebuilds a clean solid following the guide.') + '</div>'
    + '<fieldset><legend>' + T('① 스캔 폴더', '① Scan folder') + '</legend>'
    + '<button class="b pri" data-a="folder">' + T('폴더 고르기…', 'Choose folder…') + '</button>'
    + '<button class="b" data-a="root" title="' + esc(T('Creality 결과가 모이는 위쪽 폴더(예: 바탕화면)를 한 번 고르면 다음부터 이름만으로 찾습니다', 'Pick the parent folder once; then find projects by name')) + '">' + T('뿌리 폴더 기억', 'Remember root') + '</button>'
    + '<div class="g"><span>' + T('이름으로', 'By name') + (C2C.root ? ' (' + esc(C2C.root) + ')' : '') + '</span><input data-c2="name" placeholder="CTT-02" style="width:90px"><button class="b" data-a="byname"' + (C2C.root ? '' : ' disabled') + '>' + T('찾기', 'Find') + '</button></div>'
    + (C2C.stage ? '<div class="res" style="font-size:11px">' + esc(C2C.stage) + (C2C.file ? '<br><b>' + esc(C2C.file) + '</b>' : '') + '</div>' : '')
    + '<div style="font-size:11px;margin-top:3px">' + T('원본 점구름(model.ply): ', 'Original cloud (model.ply): ') + (CLD.n ? '<b>' + esc(CLD.name) + '</b> ' + CLD.n.toLocaleString() + T(' 점', ' pts') : T('없음', 'none')) + ' <button class="b" data-a="cloud">' + T('넣기…', 'Load…') + '</button></div>' + '</fieldset>'
    + '<fieldset' + (!photos.length ? ' style="border-color:#f97316"' : '') + '><legend>' + T('② 실물 사진 (필수 2~3장: 위·옆·반대편) · 기준 모델·도면', '② Real photos (required, 2–3: top · side · opposite) · reference model · drawing') + '</legend>' + (!photos.length ? '<div style="font-size:11px;color:#c2410c">' + T('사진이 있어야 AI 가 바닥·아래 판·실제 구멍을 바르게 구별합니다.', 'Photos let the AI tell floor, base plate and real openings apart.') + '</div>' : '')
    + '<button class="b" data-a="att">' + T('+ 첨부…', '+ Attach…') + '</button>' + (ATT.length ? '<button class="b" data-a="attclr">' + T('첨부 비우기', 'Clear') + '</button>' : '')
    + (photos.length ? '<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:3px">' + photos.map(a => '<img src="' + a.url + '" title="' + esc(a.orig) + '" style="height:64px;border:1px solid #ccc">').join('') + '</div>' : '')
    + ATT.filter(a => a.kind !== 'photo').map(a => '<div style="font-size:11px">' + (a.kind === 'ref' ? T('기준 모델: ', 'Reference: ') : T('도면: ', 'Drawing: ')) + esc(a.orig) + '</div>').join('') + '</fieldset>'
    + '<fieldset><legend>' + T('③ 조건', '③ Conditions') + '</legend>' + ch('keep', '실제 구멍은 메우지 않음', 'Keep real openings') + ch('prim', '평면·사각·원통 기본형으로 다듬기', 'Prefer primitives (plane/rect/cylinder)') + ch('sym', '대칭·반복으로 빠진 형상 추정', 'Use symmetry/repetition')
    + '<div class="g"><span>' + T('치수 반올림 mm', 'Round dims mm') + '</span><input type="number" step="0.1" min="0" data-aiv="round" value="' + AI.round + '" style="width:52px"><span>' + T('자동 메움 ≤ mm', 'Auto fill ≤ mm') + '</span><input type="number" min="0" data-aiv="auto" value="' + AI.auto + '" style="width:52px"></div>'
    + '<textarea data-aiv="text" rows="2" style="width:100%" placeholder="' + esc(T('더 할 말 (예: 2단 형상, 사각 홈 셋은 49×49)', 'Extra notes (e.g. two-step body, three 49×49 pockets)')) + '">' + esc(AI.text) + '</textarea></fieldset>'
    + '<fieldset><legend>' + T('CAD 분석 (현장 방식: 메쉬·원본 점구름 비교)', 'CAD analysis (site method: mesh vs original cloud)') + '</legend>'
    + '<button class="b" data-a="analyze"' + (on || CLD.n ? '' : ' disabled') + '>' + T('평면 찾기(메쉬·점구름)', 'Find planes (mesh & cloud)') + '</button>'
    + '<button class="b" data-a="redges"' + (RCN.model ? '' : ' disabled') + ' title="' + esc(T('solid 로 모델을 정한 뒤', 'after solid')) + '">' + T('모서리 R 재기', 'Measure edge R') + '</button>'
    + '<button class="b" data-a="rdeform"' + (RCN.model ? '' : ' disabled') + '>' + T('변형 모델', 'Deformation model') + '</button>'
    + '<button class="b" data-a="rsnap"' + (RCN.model ? '' : ' disabled') + ' title="' + esc(T('수평·수직 ±3° → 30/45/60 ±2° → 1° 단위, 벽 구배 0/1/2/3/5°', 'H/V ±3° → 30/45/60 ±2° → 1° steps, wall draft 0/1/2/3/5°')) + '">' + T('각도 맞춤', 'Snap angles') + '</button>'
    + '<button class="b" data-a="rcrown"' + (RCN.model ? '' : ' disabled') + '>' + T('활 구배', 'Crown') + '</button>'
    + '<button class="b" data-a="ralign"' + (RCN.solid ? '' : ' disabled') + '>' + T('좌표 정렬(Z=0)', 'Align (Z=0)') + '</button>'
    + (RCN.snap ? '<details><summary style="font-size:11px">' + T('각도 맞춤 표', 'Angle snap table') + '</summary><pre style="white-space:pre-wrap;font-size:10px;max-height:180px;overflow:auto">' + esc(RCN.snap.report) + '</pre><button class="b" data-a="rsnapapply">' + T('맞춘 각도로 모델 다시 그리기', 'Rebuild model with snapped angles') + '</button></details>' : '')
    + (RCN.crown ? '<details><summary style="font-size:11px">' + T('활 구배 보고', 'Crown report') + '</summary><pre style="white-space:pre-wrap;font-size:10px;max-height:200px;overflow:auto">' + esc(RCN.crown.report) + '</pre></details>' : '')
    + (RCN.pattern ? '<details><summary style="font-size:11px">' + T('반복 형상 ', 'Patterns ') + RCN.pattern.length + '</summary><pre style="white-space:pre-wrap;font-size:10px;max-height:200px;overflow:auto">' + esc(RCN.pattern.map(p => '## ' + p.name + '\n' + p.report).join('\n')) + '</pre></details>' : '')
    + (RCN.judge ? '<details><summary style="font-size:11px">' + T('오차/의도 판정 ', 'Error/intent verdicts ') + RCN.judge.length + '</summary><div style="font-size:10px">' + RCN.judge.map(j => esc(j.item) + ': ' + esc(j.verdict) + ' (' + j.score + ', ' + esc(j.confidence) + ')').join('<br>') + '</div></details>' : '')
    + '<div style="font-size:11px">' + T('메쉬 평면 ', 'Mesh planes ') + (CLD.mplanes ? CLD.mplanes.length : '-') + T(' · 점구름 평면 ', ' · cloud planes ') + (CLD.planes ? CLD.planes.length : '-') + (RCN.model ? T(' · 모델: 평면 ', ' · model: planes ') + RCN.model.planes.length + (RCN.model.base && RCN.model.base.length ? T(' + 아래 판 ', ' + base ') + RCN.model.base.length : '') + T(' · R ', ' · R ') + ((RCN.model.rounds || []).length || 0) + T('곳', '') + (RCN.model.fillet ? T(' · 안쪽 단 R', ' · inner R') + RCN.model.fillet : '') : '') + '</div>'
    + (RCN.edges ? '<details><summary style="font-size:11px">' + T('모서리 R 표 ', 'Edge R table ') + RCN.edges.list.length + '</summary><div style="font-size:10px;max-height:140px;overflow:auto">' + RCN.edges.list.map(e => '#' + e.i + ' ' + esc(e.name) + ' — ' + (e.r != null ? 'R ' + e.r.toFixed(1) : '?') + ' (' + e.used + '/' + e.slices + ') ' + esc(e.verdict)).join('<br>') + '</div></details>' : '')
    + (RCN.deformPics ? '<div style="display:flex;gap:3px">' + RCN.deformPics.map(d => '<img src="' + d.url + '" title="' + esc(d.name) + '" style="width:49%;border:1px solid #ccc">').join('') + '</div>' : '')
    + (RCN.report ? '<details><summary style="font-size:11px">' + T('변형 보고', 'Deformation report') + '</summary><pre style="white-space:pre-wrap;font-size:10px;max-height:200px;overflow:auto">' + esc(RCN.report) + '</pre></details>' : '')
    + '</fieldset>'
    + '<fieldset><legend>' + T('④ AI 에 맡기기', '④ Hand to AI') + '</legend>'
    + '<button class="b pri" data-a="chrome"' + dis + '>' + T('크롬 Claude 로 (말 복사)', 'Claude in Chrome (copy ask)') + '</button>'
    + '<button class="b" data-a="pack"' + dis + '>' + T('첨부 묶음 만들기 (+ 로 올림)', 'Make attach pack (for +)') + '</button>'
    + (window.SWClaude ? '<button class="b" data-a="api"' + dis + ' title="' + esc(T('본인 API 키가 있을 때만', 'Only with your own API key')) + '">' + T('API 로 보내기(선택)', 'Send via API (optional)') + '</button>' : '')
    + '<div style="font-size:11px;opacity:.85;margin-top:3px">' + T('크롬 Claude: 오른쪽 Claude 창에 붙여 넣으면 이 화면을 직접 보고 고칩니다. Gemini·GPT·claude.ai: 묶음 폴더의 파일을 [+] 로 올리고 받은 JSON 을 아래에 붙여 넣으십시오(파일마다 10 MB·20개 아래로 만듦).', 'Claude in Chrome: paste the ask in its side panel — it works on this page directly. Gemini/GPT/claude.ai: attach the pack files with [+] and paste the JSON answer below (files kept under 10 MB, ≤20).') + '</div>'
    + (C2C.packed ? '<div class="res" style="font-size:11px">' + (C2C.packed.how === 'folder' ? T('폴더 ', 'Folder ') : 'zip ') + esc(C2C.packed.name) + ': ' + C2C.packed.files.map(esc).join(', ') + '</div>' : '')
    + '<textarea data-c2="answer" rows="3" style="width:100%;font-family:monospace;font-size:11px" placeholder=\'{"ops":[...]}\'>' + esc(C2C.answer) + '</textarea>'
    + '<button class="b" data-a="apply"' + dis + '>' + T('AI 답 적용', 'Apply AI answer') + '</button><button class="b" data-a="applyf"' + dis + '>' + T('답 파일(JSON·STL)…', 'Answer file (JSON/STL)…') + '</button>'
    + (AI.lastLog ? '<div class="res" style="font-size:11px">' + AI.lastLog.map(l => (l.ok ? '✓ ' : '✗ ') + esc(l.op)).join(' · ') + '</div>' : '') + '</fieldset>'
    + (RCN.img ? '<fieldset><legend>' + T('AI 분석 그림', 'AI analysis picture') + ' (' + esc(RCN.imgName) + ')</legend><img src="' + RCN.img + '" style="width:100%;border:1px solid #ccc"></fieldset>' : '')
    + '<fieldset><legend>' + T('⑤ 결과', '⑤ Result') + '</legend><button class="b" data-a="stl"' + dis + '>' + T('고친 스캔 STL 저장', 'Save repaired scan STL') + '</button><button class="b" data-a="applyc"' + dis + '>' + T('부품에 반영', 'Apply to component') + '</button>' + (RCN.solid ? '<button class="b pri" data-a="solidstl">' + T('새 입체 STL 저장', 'Save new solid STL') + '</button><div style="font-size:11px">' + esc(RCN.solid.name) + ' · ' + RCN.solid.nt + T(' 삼각형', ' triangles') + '</div>' : '') + (RCN.deform ? '<button class="b" data-a="deformstl">' + T('변형 모델 STL 저장', 'Save deformation STL') + '</button><div style="font-size:11px">' + esc(RCN.deform.name) + ' · ' + RCN.deform.nt.toLocaleString() + T(' 삼각형', ' triangles') + '</div>' : '') + '</fieldset>'
    + '<details><summary style="font-size:11px">' + T('지침서·요약 (AI 가 읽는 글)', 'Guide & summary (text for AI)') + '</summary><pre id="c2c-prompt" style="white-space:pre-wrap;font-size:10px;max-height:200px;overflow:auto">' + esc(C2C.prompt || '') + '</pre></details>'
    + '</div>';
  if (w.x < 0 && view) { w.x = Math.max(0, view.clientWidth - 660); w.el.style.left = w.x + 'px'; }
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin('c2c');
  w.el.querySelectorAll('[data-ai]').forEach(i => { i.onchange = () => { AI[i.dataset.ai] = i.checked; }; });
  w.el.querySelectorAll('[data-aiv]').forEach(i => { i.onchange = () => { const k = i.dataset.aiv; AI[k] = k === 'text' ? i.value : num(i.value, AI[k]); }; });
  const ta = w.el.querySelector('[data-c2="answer"]'); if (ta) ta.oninput = () => { C2C.answer = ta.value; };
  const nmI = w.el.querySelector('[data-c2="name"]');
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = async () => { const a = b.dataset.a;
    if (a === 'folder') c2cFolder(); else if (a === 'root') rootPick(); else if (a === 'byname') c2cByName(nmI && nmI.value);
    else if (a === 'att') attPick(); else if (a === 'attclr') { ATT.length = 0; buildWin('c2c'); }
    else if (a === 'chrome') c2cCopy(); else if (a === 'pack') aiPack(); else if (a === 'api') { if (needPhoto()) aiSendClaude(); }
    else if (a === 'apply') { try { await scanOps(C2C.answer); } catch (e) { tell(T('AI 답을 읽지 못했습니다: ', 'Could not read the AI answer: ') + (e.message || e)); } buildWin('c2c'); }
    else if (a === 'applyf') c2cApplyFile();
    else if (a === 'stl') edSave('stl'); else if (a === 'applyc') edApply(false);
    else if (a === 'cloud') cloudPick(); else if (a === 'analyze') c2cAnalyze();
    else if (a === 'redges') { try { await rcEdges({}); } catch (e) { tell(String(e.message || e)); } buildWin('c2c'); }
    else if (a === 'rdeform') { try { await rcDeform({}); } catch (e) { tell(String(e.message || e)); } }
    else if (a === 'rsnap') { try { await rcSnap({}); } catch (e) { tell(String(e.message || e)); } }
    else if (a === 'rsnapapply') { try { await rcSnap({ apply: true }); await rcSolid(Object.assign({}, RCN.model, { rounds: RCN.model.rounds || [], fillet: RCN.model.fillet || 0 })); } catch (e) { tell(String(e.message || e)); } }
    else if (a === 'rcrown') { try { await rcCrown({}); } catch (e) { tell(String(e.message || e)); } }
    else if (a === 'ralign') { try { await rcAlign({}); } catch (e) { tell(String(e.message || e)); } }
    else if (a === 'deformstl' && RCN.deform) pjSave(RCN.deform.name.replace(/\.ply$/, '.stl'), 'model/stl', stlOf(RCN.deform.pos, RCN.deform.idx, RCN.deform.nt));
    else if (a === 'solidstl' && RCN.solid) pjSave(RCN.solid.name.replace(/\.ply$/, '.stl'), 'model/stl', stlOf(RCN.solid.pos, RCN.solid.idx, RCN.solid.nt)); }; });
}

/* ───── V228 (12/11 대표님): 원본 점구름(model.ply)·사진·Fused 비교, 모서리 R 재기, R 면 입체, 변형 모델 — 현장 scanfix solid.rs·deform.rs 를 Rust(devcalc recon.rs·deform.rs)로 ───── */
const CLD = { name: '', n: 0, planes: null, mplanes: null, busy: false };
/* 원본 점구름 넣기: 융합 전 점(층·겹이 그대로 남은 자료). 메쉬 칸과 따로 Rust 에 둠(칸 2) */
async function cloudLoad(file, name) {
  const buf = file instanceof Uint8Array ? file.slice().buffer : await file.arrayBuffer();
  busy(true, T('원본 점구름 읽는 중…', 'Reading original point cloud…')); await tick();
  try { const r = await call('cloudload', { buf }); if (!r || !r.ok) { tell(T('점구름을 읽지 못했습니다', 'Could not read the point cloud')); return null; }
    CLD.name = name || (file && file.name) || 'model.ply'; CLD.n = r.n; CLD.planes = null;
    tell(T('원본 점구름 ', 'Original point cloud ') + CLD.name + ': ' + r.n.toLocaleString() + T(' 점', ' points')); if (WINS.c2c.open) buildWin('c2c'); return { name: CLD.name, points: r.n };
  } finally { busy(false); } }
function cloudPick() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.ply,.obj,.stl'; i.onchange = () => i.files[0] && cloudLoad(i.files[0], i.files[0].name); i.click(); }
/* 같은 세션 폴더의 model.ply 찾기 */
function cloudOf(list, d) {
  const n = x => String(x.path || x.name).replace(/\\/g, '/');
  const c = list.filter(x => /(^|\/)model\.ply$/i.test(n(x)) && !n(x).split('/').some(s => s.startsWith('_')));
  return c.find(x => d && n(x).startsWith(d + '/')) || c[0] || null;
}
/* 모델 정의 읽기: planes, pockets([면,hx,hy,hz,u0,v0,u1,v1,깊이,기울기,테두리R,바닥R,입구구석R,바닥구석R] 또는 {face,hint,rect,depth,taper}), base, rounds([묶음,i,j,R,조각] 또는 "0,0,2,6;…"), fillet */
function rcModel(q) {
  const planes = (q.planes || []).map(x => pv(x, 4)).filter(Boolean);
  const pockets = (q.pockets || []).map(k => Array.isArray(k) || typeof k === 'string' ? (a => a && ({ face: a[0], hint: a.slice(1, 4), rect: a.slice(4, 8), depth: a[8], taper: a[9] || 0, rim: a[10] || 0, floor: a[11] || 0, rc_top: a[12] || 0, rc_bot: a[13] || 0 }))(pv(k, 9)) : { face: +k.face, hint: pv(k.hint, 3), rect: pv(k.rect, 4), depth: +k.depth, taper: +k.taper || 0, rim: +k.rim || 0, floor: +k.floor || 0, rc_top: +k.rc_top || 0, rc_bot: +k.rc_bot || 0 }).filter(Boolean);
  const base = (q.base || []).map(x => pv(x, 4)).filter(Boolean);
  let rounds = q.rounds; if (typeof rounds === 'string' && rounds !== 'auto') rounds = rounds.split(';').filter(s => s.trim()).map(s => s.split(',').map(Number));
  rounds = Array.isArray(rounds) ? rounds.map(r => pv(r, 4)).filter(Boolean).map(r => [r[0], r[1], r[2], r[3], r[4] || 0]) : rounds;
  return { planes, pockets, base, rounds, fillet: q.fillet };
}
const rcSlot = q => (q && (q.source === 'cloud' || q.slot === 2)) || !M[1] ? 2 : 1;
/* 모서리 R 재기(현장 edges): 단면 그림 + 표 */
async function rcEdges(q) {
  const md = rcModel(q); if (md.planes.length < 4) md.planes = (RCN.model && RCN.model.planes) || md.planes;
  if (md.planes.length < 4) throw new Error('edges: planes ≥ 4');
  if (!q.pockets && RCN.model) md.pockets = RCN.model.pockets; if (!q.base && RCN.model) md.base = RCN.model.base;
  const slot = rcSlot(q); if (slot === 2 && !CLD.n) throw new Error(T('스캔 메쉬나 원본 점구름이 있어야 합니다', 'Need the scan mesh or the original cloud'));
  busy(true, T('모서리 R 재는 중…', 'Measuring edge radii…')); await tick();
  try { const r = await call('edges', { slot, planes: md.planes, pockets: md.pockets, base: md.base }); const L = (r && r.list) || [];
    RCN.edges = { list: L, src: slot === 2 ? CLD.name : (M[1] && M[1].name) }; if (L.length) rcShow(edgesPng(L), 'edges_sections.png');
    tell(T('모서리 ', 'Edges ') + L.length + T('개 R 잼', ' measured'));
    return L.map(e => ({ i: e.i, edge: e.name, kind: e.concave ? 'concave' : 'convex', len_mm: Math.round(e.len), angle_deg: Math.round(e.angle), used: e.used + '/' + e.slices, gap_mm: e.gap, r_mm: e.r == null ? null : +e.r.toFixed(1), r_spread: e.r_mad == null ? null : +e.r_mad.toFixed(1), verdict: e.verdict }));
  } finally { busy(false); } }
/* 단면 그림: 칸마다 점(검정), 두 면(회색), 맞춘 원호(빨강). 칸 왼쪽 위 = 번호, 옆 = R */
function edgesPng(L) { // 현장 render_sections 와 같은 그림: 칸 420px, 1 mm = 12px, 모서리 선 = 왼쪽 위에서 90px
  const tw = 420, sc = 12, org = 90, cols = 4, rows = Math.max(1, Math.ceil(L.length / cols)); const cv = document.createElement('canvas'); cv.width = tw * cols; cv.height = tw * rows; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  L.forEach((e, k) => { const ox = (k % cols) * tw, oy = Math.floor(k / cols) * tw, X = x => ox + org + x * sc, Y = y => oy + org - y * sc;
    g.save(); g.beginPath(); g.rect(ox + 1, oy + 1, tw - 2, tw - 2); g.clip();
    g.strokeStyle = '#e1e1e1'; for (let q = -5; q <= 25; q += 5) { g.beginPath(); g.moveTo(X(q), Y(7)); g.lineTo(X(q), Y(-27)); g.moveTo(X(-7), Y(-q)); g.lineTo(X(27), Y(-q)); g.stroke(); }
    g.strokeStyle = '#787878'; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(27), Y(0)); g.moveTo(X(0), Y(0)); g.lineTo(X(e.dj[0] * 27), Y(e.dj[1] * 27)); g.stroke();
    g.fillStyle = '#000'; (e.sec || []).forEach(p => g.fillRect(X(p[0]) - 1, Y(p[1]) - 1, 2, 2));
    if (e.r != null && e.r > 0.2 && e.cosn != null) { const c = e.cosn; let nj = [-e.dj[1], e.dj[0]]; if (Math.abs(nj[1] - c) > Math.abs(-nj[1] - c)) nj = [-nj[0], -nj[1]];
      const al = e.r / (1 + c), cen = [-al * nj[0], -al - al * nj[1]]; g.fillStyle = '#e61e1e';
      for (let s2 = 0; s2 < 2000; s2++) { const th = s2 * Math.PI * 2 / 2000, d = [Math.cos(th), Math.sin(th)]; if (d[1] >= c - 1e-6 && d[0] * nj[0] + d[1] * nj[1] >= c - 1e-6) g.fillRect(X(cen[0] + e.r * d[0]) - 1, Y(cen[1] + e.r * d[1]) - 1, 3, 3); } }
    g.restore(); g.strokeStyle = '#aaa'; g.strokeRect(ox + .5, oy + .5, tw - 1, tw - 1);
    g.font = 'bold 15px sans-serif'; g.fillStyle = '#000'; g.fillText('#' + e.i + (e.concave ? T(' 오목', ' concave') : T(' 볼록', ' convex')) + (e.r != null ? '  R ' + e.r.toFixed(1) : '  R ?') + '  (' + e.used + '/' + e.slices + ')', ox + 8, oy + tw - 34);
    g.font = '13px sans-serif'; g.fillStyle = '#444'; g.fillText(String(e.name).slice(0, 44), ox + 8, oy + tw - 14); });
  return cv;
}
/* 대표님 R 규칙으로 둥글기 고르기: 상자 볼록 모서리 = 잰 R(3 mm 미만·자료 부족이면 날카롭게), 아래 판 쪽 = 날카롭게, 안쪽 단(오목) = 잰 R 의 가운데 값 */
function autoRounds(L) {
  const rounds = [], inner = [];
  for (const e of L) { if (e.r == null || e.used < 3) continue;
    if (/안쪽 단/.test(e.name)) { inner.push(e.r); continue; }
    const m = String(e.name).match(/^상자 면 (\d+) x 상자 면 (\d+)$/); if (!m || e.r < 3) continue;
    rounds.push([0, +m[1], +m[2], Math.max(1, Math.round(e.r)), 3]); }
  inner.sort((a, b) => a - b); const fillet = inner.length ? Math.round(inner[inner.length >> 1]) : 0;
  return { rounds, fillet };
}
/* 새 입체(현장 solid): 둥글기 rounds·안쪽 단 fillet·홈 기울기 taper. rounds:"auto"·fillet:"auto" 면 먼저 모서리를 재서 대표님 R 규칙으로 고름 */
async function rcSolid(q) {
  const md = rcModel(q); if (md.planes.length < 4) throw new Error('solid: planes ≥ 4');
  let rounds = Array.isArray(md.rounds) ? md.rounds : [], fillet = +md.fillet || 0, auto = null;
  if (md.rounds === 'auto' || md.fillet === 'auto') {
    if (!M[1] && !CLD.n) throw new Error(T('R 자동은 스캔이 있어야 합니다', 'Auto R needs the scan'));
    RCN.model = { planes: md.planes, pockets: md.pockets, base: md.base }; await rcEdges({ source: q.r_source });
    auto = autoRounds(RCN.edges.list); if (md.rounds === 'auto') rounds = auto.rounds; if (md.fillet === 'auto') fillet = md.base.length ? auto.fillet : 0;
  }
  busy(true, T('새 입체 그리는 중…', 'Building solid…')); await tick();
  let r; try { r = await call('solid2', { planes: md.planes, pockets: md.pockets, base: md.base, rounds, fillet }); } finally { busy(false); }
  if (!r || !r.ok) throw new Error('solid failed');
  const c = compOf(SCC); const nm = String(q.name || ((c && (c.src || c.name)) || C2C.file || 'scan').replace(/\.(stl|ply|obj)$/i, '') + (rounds.length || fillet ? '_solid_R' : '_solid')).replace(/[^\w.-]+/g, '_') + '.ply';
  RCN.model = { planes: md.planes, pockets: md.pockets, base: md.base, rounds, fillet };
  RCN.solid = { name: nm, pos: r.pos, idx: r.idx, nv: r.nv, nt: r.nt };
  await insertFiles([{ name: nm, u8: pjPly(r.pos, r.idx, r.nv, r.nt) }]);
  if (q.save) pjSave(nm.replace(/\.ply$/, '.stl'), 'model/stl', stlOf(r.pos, r.idx, r.nt));
  const bad = r.multi + r.fold + r.cut;
  tell(T('새 입체 ', 'New solid ') + nm + ': ' + r.nt + T(' 삼각형 · ', ' triangles · ') + (r.open ? T('안 닫힘(열린 변 ', 'OPEN (') + r.open + ')' : T('닫힘', 'closed')) + ' · ' + r.liters.toFixed(1) + ' L' + (rounds.length ? ' · R ' + rounds.length + T('곳', ' edges') : '') + (fillet ? T(' · 안쪽 단 R', ' · inner R') + fillet : '') + (bad ? T(' · 검사 문제 ', ' · check issues ') + bad : T(' · 검사 이상 없음', ' · check OK')));
  if (WINS.c2c.open) buildWin('c2c');
  return { name: nm, triangles: r.nt, vertices: r.nv, open_edges: r.open, volume_L: +r.liters.toFixed(4), rounds, fillet, check: { multi_edges: r.multi, folded: r.fold, self_cut: r.cut, min_angle_deg: +r.minang.toFixed(2) }, auto_from_edges: auto ? true : undefined };
}
/* 변형(현장 deform): 스캔과 평면 모델 차이를 면마다 칸으로 재서 보고서 + 편차·판정 그림 + 변형을 따라가는 둘째 모델(부품) */
async function rcDeform(q) {
  q = q || {}; const md = q.planes ? rcModel(q) : RCN.model; if (!md || !md.planes || md.planes.length < 4) throw new Error(T('먼저 solid 로 모델을 정하십시오', 'Run solid first'));
  const rounds = Array.isArray(md.rounds) ? md.rounds : [], fillet = +md.fillet || 0;
  const slot = rcSlot(q), cslot = q.cloud === false || !CLD.n || slot === 2 ? -1 : 2;
  busy(true, T('변형 재는 중…', 'Measuring deformation…')); await tick();
  let r; try { r = await call('deform', { slot, cslot, planes: md.planes, pockets: md.pockets || [], base: md.base || [], rounds, fillet, cell: +q.cell || 10 }); } finally { busy(false); }
  if (!r || !r.ok) throw new Error('deform failed');
  RCN.report = r.report;
  const hint = (md.pockets && md.pockets[0] && md.pockets[0].hint) || null;
  const pics = [['deform_dev.png', r.dev, T('편차(파랑 = 오목, 빨강 = 볼록) ±', 'deviation (blue concave, red convex) ±') + r.scale + ' mm'], ['deform_class.png', r.cls, T('판정: 초록 정상·회색 자료 없음·보라 층 겹침·빨강 튐·주황 법선·하늘 모서리 띠', 'class: green ok · gray no data · purple layers · red spike · orange normal · sky edge band')]];
  RCN.deformPics = pics.map(([n, col, cap]) => ({ name: n, url: flatPng(r.flat, r.idx, r.nt, col, md.planes[0], hint, cap).toDataURL('image/png') }));
  RCN.img = RCN.deformPics[0].url; RCN.imgName = 'deform_dev.png';
  const c = compOf(SCC); const nm = String(q.name || ((c && (c.src || c.name)) || C2C.file || 'scan').replace(/\.(stl|ply|obj)$/i, '') + '_deform').replace(/[^\w.-]+/g, '_') + '.ply';
  RCN.deform = { name: nm, pos: r.pos, idx: r.idx, nv: r.nv, nt: r.nt };
  if (q.insert !== false) await insertFiles([{ name: nm, u8: pjPly(r.pos, r.idx, r.nv, r.nt) }]);
  if (q.save) pjSave(nm.replace(/\.ply$/, '.stl'), 'model/stl', stlOf(r.pos, r.idx, r.nt));
  tell(T('변형 모델 ', 'Deformation model ') + nm + ': ' + r.nt.toLocaleString() + T(' 삼각형 · 열린 변 ', ' triangles · open edges ') + r.open + ' · ' + r.liters.toFixed(1) + ' L (' + T('평면 모델 ', 'plane model ') + r.liters0.toFixed(1) + ' L) · ' + T('가장 많이 옮긴 점 ', 'max move ') + r.maxmove.toFixed(2) + ' mm');
  if (!WINS.c2c.open) openWin('c2c'); else buildWin('c2c');
  return { name: nm, triangles: r.nt, open_edges: r.open, volume_L: +r.liters.toFixed(2), plane_model_L: +r.liters0.toFixed(2), max_move_mm: +r.maxmove.toFixed(2), color_scale_mm: r.scale, cloud_used: cslot === 2, report: r.report };
}
/* ───── V229 역설계 기준(대표님 12/12): 각도 맞춤·활 구배·반복 형상·좌표 정렬·오차/의도 판정 (현장 scanfix snap·crown·pattern·align 이식) ───── */
const mdOf = q => { const md = q && q.planes ? rcModel(q) : RCN.model; if (!md || !md.planes || md.planes.length < 4) throw new Error(T('먼저 solid 로 모델을 정하십시오(planes ≥ 4)', 'Run solid first (planes ≥ 4)')); return md; };
/* 각도 맞춤: 수평·수직 ±3° → 30/45/60 ±2° → 1° 단위(5° 규칙 없음). 벽 구배 0/1/2/3/5°. apply 면 맞춘 평면으로 RCN.model 을 바꿈(그 뒤 solid 다시) */
async function rcSnap(q) {
  q = q || {}; const md = mdOf(q);
  busy(true, T('각도 맞추는 중…', 'Snapping angles…')); await tick();
  let r; try { r = await call('snap', { planes: md.planes, pockets: md.pockets || [], base: md.base || [], nodraft: !!q.nodraft }); } finally { busy(false); }
  if (!r || !r.ok) throw new Error('snap failed: ' + (r && r.error || ''));
  const pk = (r.pockets || []).map(a => ({ face: a[0], hint: a.slice(1, 4), rect: a.slice(4, 8), depth: a[8], taper: a[9], rim: a[10], floor: a[11], rc_top: a[12], rc_bot: a[13] }));
  RCN.snap = { rows: r.rows, report: r.report, planes: r.planes, base: r.base, pockets: pk, hint: r.hint };
  if (q.apply) RCN.model = Object.assign({}, md, { planes: r.planes, base: r.base, pockets: pk, snapped: true });
  tell(T('각도 맞춤: 면 ', 'Angle snap: ') + r.rows.length + (q.apply ? T(' · 모델에 반영(solid 다시 그리기)', ' · applied (rebuild solid)') : ''));
  if (WINS.c2c.open) buildWin('c2c');
  return { rows: r.rows, planes: r.planes, base: r.base, pockets: r.pockets, hint: r.hint, applied: !!q.apply, report: r.report };
}
/* 활 구배: 면마다 평면 → 활 1개 → 물결 2·3개 중 가장 단순한 것. 띠 평균 ≥ 0.2 mm 이고 흩어짐 2배 이상이면 있음. 구역 3곳(1 m 넘으면 5곳) */
async function rcCrown(q) {
  q = q || {}; const md = mdOf(q); const rounds = Array.isArray(md.rounds) ? md.rounds : [], fillet = +md.fillet || 0;
  const slot = rcSlot(q), cslot = q.cloud === false || !CLD.n || slot === 2 ? -1 : 2;
  if (slot === 2 && !CLD.n) throw new Error(T('스캔 메쉬나 원본 점구름이 있어야 합니다', 'Need the scan mesh or the original cloud'));
  busy(true, T('활 구배 재는 중…', 'Measuring crown…')); await tick();
  let r; try { r = await call('crown', { slot, cslot, planes: md.planes, pockets: md.pockets || [], base: md.base || [], rounds, fillet, cell: +q.cell || 10 }); } finally { busy(false); }
  if (!r || !r.ok) throw new Error('crown failed');
  RCN.crown = { report: r.report, result: r.result };
  const c = compOf(SCC); const nm = String(q.name || ((c && (c.src || c.name)) || C2C.file || 'scan').replace(/\.(stl|ply|obj)$/i, '') + '_crown').replace(/[^\w.-]+/g, '_') + '.ply';
  const any = (r.result.faces || []).some(f => (f.dirs || []).some(d => d.arcs > 0));
  if (any && q.insert !== false) { RCN.crownMesh = { name: nm, pos: r.pos, idx: r.idx, nv: r.nv, nt: r.nt }; await insertFiles([{ name: nm, u8: pjPly(r.pos, r.idx, r.nv, r.nt) }]); if (q.save) pjSave(nm.replace(/\.ply$/, '.stl'), 'model/stl', stlOf(r.pos, r.idx, r.nt)); }
  tell(T('활 구배: ', 'Crown: ') + (any ? T('있는 면이 있음 → ', 'found → ') + nm : T('모든 면 평면(0.2 mm 아래)', 'all faces flat (< 0.2 mm)')) + ' · ' + T('가장 많이 옮긴 점 ', 'max move ') + r.maxmove.toFixed(2) + ' mm');
  if (WINS.c2c.open) buildWin('c2c');
  return { faces: r.result.faces, model: any ? nm : null, open_edges: r.open, max_move_mm: +r.maxmove.toFixed(2), report: r.report };
}
/* 반복 형상: 점(구멍 중심 등, 면 위 2D 좌표 mm) → 직선/원형(PCD·N 등분·빠진 자리)/등비/불규칙, 옮긴 구멍·늘린 간격·기준점 */
async function rcPattern(q) {
  q = q || {}; let pts = q.points || q.pts; if (typeof pts === 'string') pts = pts.split(';').map(s => s.split(',').map(Number)).filter(a => a.length >= 2 && a.every(isFinite));
  if ((!pts || !pts.length) && q.holes) pts = HO.list.filter(h => !h.border && (q.holes === 'all' || q.holes.includes(h.id))).map(h => h.rc ? [h.rc[0], h.rc[1]] : [h.c[0], h.c[1]]);
  if (!pts || pts.length < 3) throw new Error(T('pattern: 점이 3개 이상 필요합니다(points:[[x,y],…])', 'pattern: need ≥ 3 points'));
  const box = q.box ? pv(q.box, 4) : null;
  const r = await call('pattern', { points: pts, box });
  RCN.pattern = (RCN.pattern || []).concat([{ name: q.name || ('pattern' + ((RCN.pattern || []).length + 1)), points: pts, kind: r.kind, report: r.report }]);
  tell(T('반복 형상: ', 'Pattern: ') + r.kind + ' · ' + T('자리 ', 'slots ') + r.slots + T(' · 빠짐 ', ' · missing ') + r.missing + T(' · 옮김 ', ' · shifted ') + r.shifted.length + T(' · 늘린 간격 ', ' · stretched ') + r.stretched);
  if (WINS.c2c.open) buildWin('c2c');
  return { kind: r.kind, slots: r.slots, missing: r.missing, shifted: r.shifted, stretched: r.stretched, pitch: r.pitch, report: r.report };
}
/* 좌표 정렬: 밑면 Z=0, 긴 쪽 X, 너비 Y, 원점 바닥 모서리. 방금 만든 모델들(solid·crown·deform)을 정렬해 _aligned 부품으로 */
async function rcAlign(q) {
  q = q || {}; const md = mdOf(q); const top = pv(q.top, 4) || md.planes[0]; const hint = pv(q.hint, 3) || (RCN.snap && RCN.snap.hint) || (md.pockets && md.pockets[0] && md.pockets[0].hint) || (Math.abs(top[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
  const list = [RCN.solid, RCN.crownMesh, RCN.deform].filter(Boolean); if (!list.length) throw new Error(T('먼저 solid 로 모델을 만드십시오', 'Build the solid first'));
  // 기준 모델(solid)의 점으로 밑을 0 에 맞춘 행렬을 받아 모두 같은 행렬로
  const base = list[0]; const lo = [1e18, 1e18, 1e18]; const l = Math.hypot(top[0], top[1], top[2]) || 1, n = top.slice(0, 3).map(v => v / l);
  const hd = hint[0] * n[0] + hint[1] * n[1] + hint[2] * n[2]; let u = [hint[0] - n[0] * hd, hint[1] - n[1] * hd, hint[2] - n[2] * hd]; const ul = Math.hypot(...u) || 1; u = u.map(v => v / ul);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const rows = [v, u.map(x => -x), n], off = [0, 0, -top[3] / l];
  const r = await call('align', { top: [n[0], n[1], n[2], top[3] / l], hint: u, slot: 99 });
  for (let i = 0; i < base.nv; i++) for (let k = 0; k < 3; k++) { const p = base.pos; lo[k] = Math.min(lo[k], rows[k][0] * p[i * 3] + rows[k][1] * p[i * 3 + 1] + rows[k][2] * p[i * 3 + 2] + off[k]); }
  const m = r && r.m && r.m.length === 12 ? r.m.slice() : null; const M3 = [0, 1, 2].map(k => [rows[k][0], rows[k][1], rows[k][2], off[k] - lo[k]]);
  const out = [];
  for (const g of list) { const P = new Float32Array(g.pos.length); for (let i = 0; i < g.nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = M3[k][0] * g.pos[i * 3] + M3[k][1] * g.pos[i * 3 + 1] + M3[k][2] * g.pos[i * 3 + 2] + M3[k][3];
    const nm = g.name.replace(/\.ply$/, '') + '_aligned.ply'; await insertFiles([{ name: nm, u8: pjPly(P, g.idx, g.nv, g.nt) }]); if (q.save) pjSave(nm.replace(/\.ply$/, '.stl'), 'model/stl', stlOf(P, g.idx, g.nt));
    let hi = [-1e18, -1e18, -1e18], lo2 = [1e18, 1e18, 1e18]; for (let i = 0; i < g.nv; i++) for (let k = 0; k < 3; k++) { hi[k] = Math.max(hi[k], P[i * 3 + k]); lo2[k] = Math.min(lo2[k], P[i * 3 + k]); }
    out.push({ name: nm, min: lo2.map(x => +x.toFixed(3)), max: hi.map(x => +x.toFixed(3)) }); }
  RCN.align = { matrix: M3, rust_check: m, parts: out };
  tell(T('좌표 정렬: 밑면 Z=0, 긴 쪽 X → ', 'Aligned: bottom Z=0, long side X → ') + out.map(o => o.name).join(', '));
  return { matrix: M3, parts: out };
}
/* 오차/의도 판정: 8 기준 점수(-1/0/+1) → 설계 의도/변형/판단 보류/측정 오차 + 확신도 */
const JUDGE_KEYS = ['repeat', 'size', 'regular', 'symmetry', 'neighbor', 'round', 'photo', 'process'];
async function rcJudge(q) {
  q = q || {}; const items = Array.isArray(q.items) ? q.items : [q]; const out = [];
  for (const it of items) { const sc = Array.isArray(it.scores) ? it.scores.map(Number) : JUDGE_KEYS.map(k => { const x = +it[k]; return isFinite(x) ? Math.max(-1, Math.min(1, Math.round(x))) : 0; });
    if (it.value_mm != null && Math.abs(+it.value_mm) < (it.gap ? 0.3 : 0.2) && it.size == null && !Array.isArray(it.scores)) sc[1] = -1;
    const deform = it.process === 'deform' || it.deform === true; if (it.process === 'deform') sc[7] = 0;
    const r = await call('judge', { scores: sc, deform });
    out.push({ item: it.item || it.name || '', value: it.value_mm, scores: Object.fromEntries(JUDGE_KEYS.map((k, i) => [k, sc[i]])), score: r.score, verdict: r.verdict, confidence: r.confidence, why: it.why || '' }); }
  RCN.judge = (RCN.judge || []).concat(out);
  tell(T('판정 ', 'Judged ') + out.length + ': ' + out.map(o => (o.item ? o.item + ' ' : '') + o.verdict).join(' · '));
  if (WINS.c2c.open) buildWin('c2c');
  return out;
}
/* 상자 윗면(평면 0) 기준으로 위에서 본 그림, 삼각형마다 색. 높은 것을 나중에 그림 */
function flatPng(P, I, nt, col, pl, hint, cap) {
  const l = Math.hypot(pl[0], pl[1], pl[2]) || 1, n = [pl[0] / l, pl[1] / l, pl[2] / l]; let h = hint || (Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]); const hd = h[0] * n[0] + h[1] * n[1] + h[2] * n[2];
  let u = [h[0] - n[0] * hd, h[1] - n[1] * hd, h[2] - n[2] * hd]; const ul = Math.hypot(...u) || 1; u = u.map(x => x / ul); const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const nv = P.length / 3, U = new Float32Array(nv), V = new Float32Array(nv), H = new Float32Array(nv); let u0 = 1e18, u1 = -1e18, v0 = 1e18, v1 = -1e18;
  for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; U[i] = x * u[0] + y * u[1] + z * u[2]; V[i] = x * v[0] + y * v[1] + z * v[2]; H[i] = x * n[0] + y * n[1] + z * n[2]; u0 = Math.min(u0, U[i]); u1 = Math.max(u1, U[i]); v0 = Math.min(v0, V[i]); v1 = Math.max(v1, V[i]); }
  const W = 1000, s = (W - 40) / Math.max(u1 - u0, v1 - v0, 1), cw = Math.ceil((u1 - u0) * s) + 40, ch = Math.ceil((v1 - v0) * s) + 70;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);
  const ord = new Uint32Array(nt); for (let t = 0; t < nt; t++) ord[t] = t; const th = new Float32Array(nt);
  for (let t = 0; t < nt; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2]; th[t] = H[a] + H[b] + H[c]; } ord.sort((a, b) => th[a] - th[b]);
  for (const t of ord) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2]; g.fillStyle = 'rgb(' + col[t * 3] + ',' + col[t * 3 + 1] + ',' + col[t * 3 + 2] + ')'; g.strokeStyle = g.fillStyle;
    g.beginPath(); g.moveTo(20 + (U[a] - u0) * s, 20 + (v1 - V[a]) * s); g.lineTo(20 + (U[b] - u0) * s, 20 + (v1 - V[b]) * s); g.lineTo(20 + (U[c] - u0) * s, 20 + (v1 - V[c]) * s); g.closePath(); g.fill(); g.stroke(); }
  g.fillStyle = '#000'; g.font = '14px sans-serif'; g.fillText(cap, 20, ch - 26);
  if (/±/.test(cap)) for (let x = 0; x < 300; x++) { const t = (x - 150) / 150; const cc = t < 0 ? [245 + 205 * t, 245 + 155 * t, 245 + 25 * t] : [245 - 25 * t, 245 - 195 * t, 245 - 205 * t]; g.fillStyle = 'rgb(' + cc.map(Math.round).join(',') + ')'; g.fillRect(20 + x, ch - 18, 1, 12); }
  return cv;
}
/* CAD 사전 분석(현장 방식 1단계): 메쉬 평면 + 원본 점구름 평면. AI 묶음·요약에 들어감 */
async function c2cAnalyze() {
  const out = {}; if (M[1]) { out.mesh_planes = await rcPlanes({}); CLD.mplanes = out.mesh_planes; }
  if (CLD.n) { busy(true, T('원본 점구름 평면 찾는 중…', 'Finding planes in the original cloud…')); await tick();
    try { const r = await call('planes', { slot: 2, frac: 0, want: 600000 }); CLD.planes = ((r && r.list) || []).map(p => ({ id: p.id, plane: p.plane.map((v, k) => +v.toFixed(k < 3 ? 4 : 2)), share_pct: +(p.frac * 100).toFixed(1), rms_mm: +p.rms.toFixed(2), lo: p.lo.map(v => Math.round(v)), hi: p.hi.map(v => Math.round(v)) })); out.cloud_planes = CLD.planes; } finally { busy(false); } }
  tell(T('사전 분석: 메쉬 평면 ', 'Pre-analysis: mesh planes ') + ((out.mesh_planes || []).length) + T(' · 점구름 평면 ', ' · cloud planes ') + ((out.cloud_planes || []).length));
  if (WINS.c2c.open) buildWin('c2c'); return out;
}
const dataU8 = url => { const b = atob(url.split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
/* ───── 3D 스캔 비교 파일 .ScanCmp_SW (V230, 대표님 12/12 "우리 CAD 파일로 만들어 한 번 열면 색으로 비교가 나오게") ─────
   Product 를 저장하면 곁에 "<Product 이름>.ScanCmp_SW"(폴더 연결 때) 또는 Product 묶음 안 extras/ 에 함께 담김(어셈블리 저장 관리 곁들이 파일).
   담는 것: 기준·스캔 부품 이름, 편차 막대 설정(범위·단계·짝 찾기 한계), 편차 켬, 기준 보임. 정렬은 스캔 부품 자리(Product)에 이미 있음.
   열 때: 부품이 엔진에 다 들어오면 3D 스캔 모드 → 기준·스캔 역할 → 편차 계산 → 색 지도와 막대를 바로 보임 */
const SCMP_EXT = '.ScanCmp_SW';
let SCMPSIG = '', SCMPNOTE = '';
function scmpData() {
  const rc = compOf(RC), sc = compOf(SCC); if (!rc || !sc) return null;
  return { kind: 'StarworksScanCompare', ver: 1, ref: { name: rc.name, src: baseName(rc.src) }, scan: { name: sc.name, src: baseName(sc.src) },
    g: { min: G.min, max: G.max, steps: G.steps, out: G.out, sym: G.sym, maxd: G.maxd, tolMean: G.tolMean, tolBand: G.tolBand },
    dev: !!DEV, refVis: REFVIS, align: XLAST ? { kind: XLAST.kind, rms: isFinite(XLAST.rms) ? XLAST.rms : null } : null,
    fit: FEAT && FEAT.ok ? { f1: FEAT.f1, f3: FEAT.f3, f10: FEAT.f10, rms: FEAT.rms, wall: FEAT.wall, locked: FEAT.lock >= 0 } : null, x: X.slice(), note: SCMPNOTE, cmp: CV.res ? { range: CV.range, maxd: CV.maxd, lock: CV.lock } : null };
}
const scmpSig = d => d ? JSON.stringify([d.ref, d.scan, d.g, d.dev, d.refVis, d.x.map(v => +v.toFixed(5)), d.note]) : '';
const findComp = q => q && (CMP.find(c => c.name === q.name) || CMP.find(c => q.src && baseName(c.src) === q.src) || CMP.find(c => q.src && c.name === String(q.src).replace(/\.[^.]+$/, '')));
async function openCmp(u8) {
  let d = null; try { d = JSON.parse(new TextDecoder().decode(u8)); } catch (e) { return false; }
  if (!d || d.kind !== 'StarworksScanCompare') return false;
  onEngineState(true);
  const rc = findComp(d.ref), sc = findComp(d.scan);
  if (!rc || !sc) return null;   // 부품이 아직 엔진에 안 들어옴 → 조금 뒤 다시
  if (!inScan()) scanOn();
  RC = rc.id; SCC = sc.id; LOADED = [null, null]; SCMPNOTE = d.note || '';
  await loadRoles();
  if (!M[0] || !M[1]) return false;
  if (d.g) { Object.assign(G, d.g); G.init = true; gaugeRange(); }
  if (d.fit) FEAT = Object.assign({ ok: true, lock: d.fit.locked ? 0 : -1, walls: d.fit.wall != null ? 3 : 0 }, d.fit);
  if (d.align) XLAST = { kind: d.align.kind, rms: d.align.rms == null ? NaN : d.align.rms };
  if (d.dev !== false) { BARVIS = true; DEVVIS = 1; await computeDev(false); if (d.refVis === 0 || d.refVis == null) { setVis(RC, false); REFVIS = 0; } buildBar(); }
  if (d.cmp) { Object.assign(CV, { range: d.cmp.range, maxd: d.cmp.maxd, lock: d.cmp.lock }); if (DEV) { await SWScan.range(-CV.range, CV.range, { sym: true }); await cvVerdict(); if (!WINS.cmp.open) openWin('cmp'); } }
  markBars(); buildNote(true); draw();
  SCMPSIG = scmpSig(scmpData());
  tell(T('3D 스캔 비교를 열었습니다: ', '3D scan comparison opened: ') + rc.name + ' ⇄ ' + sc.name + (DEVST ? T(' · 편차 평균 ', ' · mean deviation ') + sg(DEVST.mean, 2) + ' mm' : ''));
  return true;
}
function regCmp() {
  if (!(window.swAsmFiles && swAsmFiles.register)) return false;
  swAsmFiles.register({ id: 'scan',
    rows: () => { const d = scmpData(); if (!d) return []; return [{ key: 'scancmp', label: T('3D 스캔 비교 (기준·스캔·편차 색)', '3D Scan Compare (reference · scan · deviation)'), ext: SCMP_EXT, dirty: scmpSig(d) !== SCMPSIG, sub: [d.ref.name + ' ⇄ ' + d.scan.name] }]; },
    files: (prod, stem) => { const d = scmpData(); if (!d) return []; return [{ key: 'scancmp', ext: SCMP_EXT, file: stem ? stem + SCMP_EXT : undefined, u8: new TextEncoder().encode(JSON.stringify(d, null, 1)) }]; },
    saved: () => { SCMPSIG = scmpSig(scmpData()); },
    load: (file, u8) => openCmp(u8) });
  return true;
}
if (!regCmp()) { let n = 0; const t = setInterval(() => { if (regCmp() || ++n > 100) clearInterval(t); }, 200); }

/* ───── V230 설계 대비 스캔 비교 창(대표님 12/11 "비교하는 프로그램을 만들려던 것, 판정 기준도 넣어라") ─────
   ① 설계 파일(STEP·STL…) → 기준 ② 스캔(Fused.ply 등) → 스캔 ③ 평면 특징 맞춤(윗면 고정·벽 가운데) → 색 지도(±범위, 먼 곳 회색) → 판정(devcalc cmp.rs):
   면마다 긴 쪽 3구역(큰 면 5구역) 평균·흩어짐, 0.2 mm 아래 = 잡음, 점 모자람 = 회색(값을 지어내지 않음), 면 전체 한 방향 = 계통(의도·금형 차 의심),
   구멍 짝(자리·지름, 0.2 mm 잡음), 같은 면·같은 지름 구멍 3개 이상은 배열 판정(PCD 360°/N·빠진 자리, 직선 등피치·빠짐·늘림, 등비, 기준점)을 설계·스캔 나란히. */
WINS.cmp = { open: false, el: null, x: -1, y: 40 };
const CV = { lock: true, range: 2, maxd: 5, res: null, busy: false, sec: 0 };
const CV_DESIGN = '.stp,.step,.STP,.STEP,.stl,.STL,.ply,.PLY,.obj,.OBJ';
function cvPick(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { const f = i.files && i.files[0]; res(f ? { name: f.name, u8: new Uint8Array(await f.arrayBuffer()) } : null); }; i.click(); }); }
async function cvInsert(role, f) {
  if (!f) return null; if (!inScan()) scanOn();
  const before = new Set(CMP.map(c => c.id)); await insertFiles([f], { noRole: true });
  if (/\.(stp|step)$/i.test(f.name)) CACHE.delete(baseName(f.name));   // STEP 은 엔진이 읽은 형상(STL)으로 받음
  let c = null; for (let k = 0; k < 50 && !c; k++) { onEngineState(false); const add = CMP.filter(q => !before.has(q.id)); c = add.length ? add.reduce((m, q) => ((q.nt || 0) > (m.nt || 0) ? q : m), add[0]) : null; /* STEP 에 몸통이 여럿이면 가장 큰 것 */ if (!c) await new Promise(r => setTimeout(r, 200)); }
  if (!c) { tell(T('부품으로 넣지 못했습니다: ', 'Could not insert: ') + f.name); return null; }
  await setRole(role, c.id); CV.res = null; buildWin('cmp'); return c;
}
function cvFaceSum(res, fi) {
  const z = res.zones.filter(q => q.f === fi), ok = z.filter(q => q.n >= 30 && isFinite(q.mean));
  if (!ok.length) return { none: true, text: T('스캔에 없음(안쪽·가려진 면)', 'not in scan (inner / hidden face)') };
  const big = ok.filter(q => Math.abs(q.mean) > 0.2), pos = big.filter(q => q.mean > 0).length, neg = big.length - pos;
  const avg = ok.reduce((a, q) => a + q.mean * q.n, 0) / ok.reduce((a, q) => a + q.n, 0);
  let text;
  if (!big.length) text = T('설계와 같음(0.2 mm 아래)', 'same as design (< 0.2 mm)');
  else if (big.length === ok.length && (pos === 0 || neg === 0)) text = T('면 전체 한 방향 ', 'whole face one way ') + (pos ? '+' : '−') + T(' — 계통 차(설계 의도·금형·두께 차 의심, 사진·반복 확인)', ' — systematic (suspect intent / mould / thickness; check photos & repeats)');
  else if (pos && neg) text = T('구역마다 +·− 섞임 — 휨·비틀림 또는 찍힘 오차', 'mixed + / − by zone — warp / twist or scan error');
  else text = T('일부 구역만 ', 'only some zones ') + (pos ? T('볼록', 'convex') : T('오목', 'concave')) + T(' — 국부 변형', ' — local deformation');
  return { none: false, avg, text, zones: ok.length };
}
async function cvVerdict() {
  if (!need2()) return null;
  busy(true, T('구역·구멍·배열 판정 중…', 'Zone / hole / pattern verdicts…')); await tick();
  try { const t0 = Date.now(); const r = await call('cmp', { maxd: CV.maxd }); if (!r || !r.ok) { tell(T('판정 계산 실패', 'Verdict failed')); return null; } r.sec = (Date.now() - t0) / 1000; CV.res = r; buildWin('cmp'); return r; }
  finally { busy(false); }
}
async function cvRun() {
  if (CV.busy || !(await ensure2())) return null; CV.busy = true; buildWin('cmp'); const t0 = Date.now();
  try {
    const r = await doFeature(CV.lock); if (!r) return null;
    BARVIS = true; DEVVIS = 1; await computeDev(true);
    await SWScan.range(-CV.range, CV.range, { sym: true, maxd: CV.maxd });
    const v = await cvVerdict(); CV.sec = (Date.now() - t0) / 1000;
    if (v) tell(T('설계 대비 비교: 3 mm 안 ', 'Design vs scan: within 3 mm ') + Math.round(r.f3 * 100) + '% · ' + T('판정 구역 ', 'zones ') + v.zones.filter(q => q.n >= 30).length + ' · ' + T('구멍 ', 'holes ') + v.holes.length + ' · ' + T('배열 ', 'patterns ') + v.patterns.length);
    return v;
  } finally { CV.busy = false; buildWin('cmp'); }
}
function cvReport() {
  const r = CV.res; if (!r) return '';
  const f2 = (v, d) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + (+v).toFixed(d == null ? 2 : d));
  const ln = []; const rc = compOf(RC), sc = compOf(SCC);
  ln.push('# 설계 대비 스캔 비교 보고', '', '- 설계(기준): ' + (rc ? rc.name : '') + '\n- 스캔: ' + (sc ? sc.name : ''));
  if (FEAT && FEAT.ok) ln.push('- 맞춤: 평면 특징' + (FEAT.lock >= 0 ? '(윗면을 설계 면에 고정, 벽 가운데)' : '') + ' — 1 mm 안 ' + Math.round(FEAT.f1 * 100) + '% · 3 mm 안 ' + Math.round(FEAT.f3 * 100) + '% · 10 mm 안 ' + Math.round(FEAT.f10 * 100) + '% · RMS ' + (+FEAT.rms).toFixed(3) + ' mm');
  if (DEVST) ln.push('- 전체 편차(' + CV.maxd + ' mm 안): 평균 ' + f2(DEVST.mean, 3) + ' · RMS ' + (+DEVST.rms).toFixed(3) + ' · 최대 ' + f2(DEVST.max) + ' / ' + f2(DEVST.min) + ' mm');
  ln.push('- 판정 규칙: 면마다 긴 쪽으로 3구역(큰 면 5구역) 평균으로 판정, |평균| 0.2 mm 아래는 잡음(없음), 점 30개 미만 구역은 회색(값을 지어내지 않음), 흩어짐 1 mm 넘으면 찍힘·겹 확인. 면 전체가 한 방향이면 계통 차(설계 의도·금형·두께 의심), +·− 가 섞이면 휨·비틀림 또는 찍힘 오차.', '');
  ln.push('## 면·구역 판정', '', '| 면 | 넓이 mm² | 구역 | 점 수 | 평균 mm | 흩어짐 | 판정 |', '|---|---|---|---|---|---|---|');
  const none = [];
  r.faces.forEach(f => { const s = cvFaceSum(r, f.i); if (s.none) { none.push(f.name); return; }
    r.zones.filter(z => z.f === f.i).forEach(z => ln.push('| ' + (z.k === 0 ? f.i + 1 + '. ' + f.name : '') + ' | ' + (z.k === 0 ? Math.round(f.area).toLocaleString() : '') + ' | ' + (z.k + 1) + '/' + f.nz + ' | ' + z.n.toLocaleString() + ' | ' + f2(z.mean) + ' | ' + (z.sd == null ? '—' : (+z.sd).toFixed(2)) + ' | ' + z.v + ' |'));
    ln.push('| | | **면** | | **' + f2(s.avg) + '** | | **' + s.text + '** |'); });
  if (none.length) ln.push('', '- 스캔에 없는 면(안쪽·가려진 면, 판정 안 함): ' + none.join(', '));
  ln.push('', '## 구멍', '');
  if (!r.holes.length) ln.push('- 설계 평면에 원형 구멍이 없습니다(스캔 구멍 고리 ' + r.scan_holes + '개는 빈 곳으로 봄).');
  else { ln.push('| # | 면 | 설계 중심 | 설계 Ø | 스캔 Ø | 자리 차 mm | 지름 차 mm | 판정 |', '|---|---|---|---|---|---|---|---|');
    r.holes.forEach((h, i) => ln.push('| ' + (i + 1) + ' | ' + (r.faces[h.f] ? r.faces[h.f].name : '') + ' | ' + h.c.map(v => (+v).toFixed(2)).join(', ') + ' | ' + (+h.dia).toFixed(2) + ' | ' + (h.sdia == null ? '—' : (+h.sdia).toFixed(2)) + ' | ' + (h.off == null ? '—' : (+h.off).toFixed(2)) + ' | ' + f2(h.dd) + ' | ' + h.v + ' |')); }
  if (r.patterns.length) { ln.push('', '## 반복 형상(배열) — 설계·스캔 나란히', '');
    r.patterns.forEach(p => { ln.push('### ' + p.name, '', '- 설계: ' + p.design.kind + ' · 자리 ' + p.design.slots + ' · 빠진 자리 ' + p.design.missing + (p.design.pitch ? ' · 피치 ' + (+p.design.pitch).toFixed(3) : ''), '- 스캔: ' + (p.scan ? p.scan.kind + ' · 자리 ' + p.scan.slots + ' · 빠진 자리 ' + p.scan.missing + ' · 피치에서 벗어난 구멍 ' + p.scan.shifted.length : '구멍 3개 미만이 보여 판정 못 함'), '', '```', p.design.text.replace(/\r/g, ''), '```');
      if (p.scan) ln.push('```', p.scan.text.replace(/\r/g, ''), '```'); }); }
  ln.push('', '## 오차인가 의도인가(판단 기준)', '', '- 반복성(두 스캔·여러 조각에서 같은가) · 크기(0.2 mm 넘는가) · 계통성(한 방향인가) · 대칭·배열 규칙 · 옆 형상을 피한 이유 · 딱 떨어지는 값 · 사진 확인. 회색 구역은 값을 정하지 않습니다.');
  return ln.join('\n') + '\n';
}
function buildCmpWin(w) {
  const r = CV.res, rc = compOf(RC), sc = compOf(SCC), pc = v => (isFinite(v) ? Math.round(v * 100) + '%' : '—');
  const col = z => !(z.n >= 30) || !isFinite(z.mean) ? '#e5e7eb' : Math.abs(z.mean) <= 0.2 ? '#dcfce7' : z.mean > 0 ? (z.mean > 1 ? '#fca5a5' : '#fee2e2') : (z.mean < -1 ? '#93c5fd' : '#dbeafe');
  let faces = '', none = [];
  if (r) r.faces.forEach(f => { const s = cvFaceSum(r, f.i); if (s.none) { none.push(f.name); return; }
    faces += '<tr><td style="text-align:left">' + (f.i + 1) + '. ' + esc(f.name) + '</td><td>' + r.zones.filter(z => z.f === f.i).map(z => '<span title="' + esc(z.v + ' · ' + z.n + T(' 점', ' pts') + (z.sd != null ? ' · σ ' + (+z.sd).toFixed(2) : '')) + '" style="display:inline-block;min-width:34px;margin:0 1px;padding:0 2px;border-radius:3px;background:' + col(z) + '">' + (z.n >= 30 && isFinite(z.mean) ? sg(z.mean, 2) : '—') + '</span>').join('') + '</td><td style="text-align:left;font-size:10px">' + esc(s.text) + '</td></tr>'; });
  const holes = r && r.holes.length ? '<table><tr><th>#</th><th>' + T('설계 Ø', 'Design Ø') + '</th><th>' + T('스캔 Ø', 'Scan Ø') + '</th><th>' + T('자리 차', 'Offset') + '</th><th>' + T('판정', 'Verdict') + '</th></tr>' + r.holes.map((h, i) => '<tr' + (/어긋|다름|안 보임/.test(h.v) ? ' style="background:#fee2e2"' : '') + '><td>' + (i + 1) + '</td><td>' + (+h.dia).toFixed(2) + '</td><td>' + (h.sdia == null ? '—' : (+h.sdia).toFixed(2)) + '</td><td>' + (h.off == null ? '—' : (+h.off).toFixed(2)) + '</td><td style="text-align:left">' + esc(h.v) + '</td></tr>').join('') + '</table>' : '';
  const pats = r && r.patterns.length ? r.patterns.map(p => '<details><summary>' + esc(p.name) + ' — ' + T('설계 ', 'design ') + esc(p.design.kind) + ' (' + p.design.slots + T('자리, 빠짐 ', ' slots, missing ') + p.design.missing + ') · ' + T('스캔 ', 'scan ') + (p.scan ? esc(p.scan.kind) + ' (' + T('벗어남 ', 'off-pitch ') + p.scan.shifted.length + ')' : '—') + '</summary><pre style="white-space:pre-wrap;font-size:10px;max-height:180px;overflow:auto">' + esc(p.design.text + (p.scan ? '\n— ' + T('스캔', 'scan') + ' —\n' + p.scan.text : '')) + '</pre></details>').join('') : '';
  w.el.innerHTML = '<div class="hd"><span>' + T('설계 대비 스캔 비교', 'Design vs Scan Compare') + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd" style="max-height:72vh;overflow:auto">'
    + '<fieldset><legend>① ' + T('설계(기준)', 'Design (reference)') + '</legend>' + (rc ? '<b>' + esc(rc.name) + '</b> ' : '<span class="muted">' + T('없음', 'none') + '</span> ') + '<button class="b" data-a="design">' + T('설계 파일 고르기 (STEP·STL)…', 'Choose design (STEP/STL)…') + '</button></fieldset>'
    + '<fieldset><legend>② ' + T('스캔', 'Scan') + '</legend>' + (sc ? '<b>' + esc(sc.name) + '</b> ' : '<span class="muted">' + T('없음', 'none') + '</span> ') + '<button class="b" data-a="scan">' + T('스캔 파일 고르기 (Fused.ply·STL·OBJ)…', 'Choose scan (Fused.ply/STL/OBJ)…') + '</button></fieldset>'
    + '<fieldset><legend>③ ' + T('맞추고 비교', 'Align & compare') + '</legend>'
    + '<label><input type="checkbox" data-c="lock"' + (CV.lock ? ' checked' : '') + '> ' + T('윗면을 설계 면에 고정·벽 가운데', 'Lock top face to design, centre walls') + '</label>'
    + '<div class="g"><span>' + T('색 범위 ± mm', 'Colour range ± mm') + '</span><input type="number" min="0.1" max="20" step="0.1" data-n="range" value="' + CV.range + '"><span title="' + esc(T('이보다 먼 점은 회색(판정에서 뺌)', 'Points farther than this are grey (left out)')) + '">' + T('회색 넘는 거리 mm', 'Grey beyond mm') + '</span><input type="number" min="0.5" max="50" step="0.5" data-n="maxd" value="' + CV.maxd + '"></div>'
    + '<button class="b pri" data-a="run"' + (CV.busy || (!(rc && sc) && !guessRoles()) ? ' disabled' : '') + '>' + (CV.busy ? T('계산 중…', 'Working…') : T('맞추고 비교', 'Align & compare')) + '</button>'
    + (rc && sc && DEV ? '<button class="b" data-a="verdict">' + T('지금 자리로 판정만', 'Verdict at current position') + '</button>' : '')
    + (FEAT && FEAT.ok ? '<div class="res">' + T('맞춤: 1 mm ', 'Fit: 1 mm ') + pc(FEAT.f1) + ' · 3 mm ' + pc(FEAT.f3) + ' · 10 mm ' + pc(FEAT.f10) + ' · RMS ' + fx(FEAT.rms, 3) + ' mm' + (DEVST ? '<br>' + T('편차 평균 ', 'Mean ') + sg(DEVST.mean, 3) + ' · RMS ' + fx(DEVST.rms, 3) + ' mm' : '') + '</div>' : '') + '</fieldset>'
    + (r ? '<fieldset><legend>' + T('면·구역 판정 (0.2 mm 아래 = 잡음, 회색 = 자료 부족)', 'Face / zone verdicts (< 0.2 mm = noise, grey = no data)') + '</legend><table><tr><th>' + T('면', 'Face') + '</th><th>' + T('구역 평균 mm', 'Zone mean mm') + '</th><th>' + T('판정', 'Verdict') + '</th></tr>' + faces + '</table>'
        + (none.length ? '<div class="muted" style="font-size:10px">' + T('스캔에 없는 면(판정 안 함): ', 'Faces not in scan (not judged): ') + esc(none.join(', ')) + '</div>' : '') + '</fieldset>'
      + '<fieldset><legend>' + T('구멍·배열 (PCD·직선 피치)', 'Holes & patterns (PCD / linear pitch)') + '</legend>' + (r.holes.length ? holes : '<div class="muted">' + T('설계 평면에 원형 구멍이 없습니다', 'No round holes on the design faces') + '</div>') + pats + '</fieldset>'
      + '<button class="b" data-a="rep">' + T('보고 저장 (MD)', 'Save report (MD)') + '</button><button class="b" data-a="save">' + T('비교 파일 저장 (Product 와 함께)', 'Save comparison (with the Product)') + '</button>' : '')
    + '</div>';
  if (w.x < 0 && view) { w.x = Math.max(0, view.clientWidth - 520); w.el.style.left = w.x + 'px'; }
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin('cmp');
  w.el.querySelectorAll('[data-c]').forEach(i => { i.onchange = () => { CV[i.dataset.c] = i.checked; }; });
  w.el.querySelectorAll('[data-n]').forEach(i => { i.onchange = () => { CV[i.dataset.n] = num(i.value, CV[i.dataset.n]); }; });
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = async () => { const a = b.dataset.a;
    if (a === 'design') cvInsert('ref', await cvPick(CV_DESIGN)); else if (a === 'scan') cvInsert('scan', await cvPick(SCAN_ACCEPT));
    else if (a === 'run') cvRun(); else if (a === 'verdict') cvVerdict();
    else if (a === 'rep') pjSave(((compOf(SCC) || {}).name || 'scan').replace(/[\\/:*?"<>|\s()]+/g, '_') + '_설계대비_판정.md', 'text/markdown', new TextEncoder().encode(cvReport()));
    else if (a === 'save') { if (window.swAsmFiles && swAsmFiles.save) swAsmFiles.save(); else if (window.SWDocs && SWDocs.save) SWDocs.save(); } }; });
}
/* 12/14: 창을 열 때 Product 에 설계·스캔이 이미 있으면 바로 맞추고 비교 (예전 "처음 열 때 자동 정렬") */
ACT.sc_compare = async () => { if (WINS.cmp.open) { closeWin('cmp'); return; } openWin('cmp'); if (CV.res || CV.busy) return; if (!guessRoles() && !(RC != null && SCC != null)) return; if (await ensure2()) { buildWin('cmp'); await cvRun(); } };

/* ───── AI·다른 모듈 창구 ───── */
window.SWScan = {
  openCmpFile: u8 => openCmp(u8),   // V233.3: .ScanCmp_SW 만 열 때(asm.js openLoneCmp) — 부품이 없으면 null
  enter: () => scanOn(), off: () => scanOff(), insert: (name, u8) => insertFiles([{ name, u8 }]), role: (r, id) => setRole(r, id), roles: () => ({ ref: RC, scan: SCC }), pickRole: r => pickRole(r), comps: () => CMP.slice(), note: on => showNote(on),
  load: (slot, name, u8) => loadBytes(slot ? 1 : 0, name, u8),
  rough: doRough, feature: lock => doFeature(lock), rawFit: (list, o) => rawFit(list, o), rawFitState: () => ({ rows: RF.rows.map(q => Object.assign({}, q)), report: RF.report, running: RF.running }), compare: { data: () => scmpData(), open: u8 => openCmp(u8), note: t => { SCMPNOTE = String(t || ''); }, run: o => { if (o) Object.assign(CV, o); return cvRun(); }, verdict: () => cvVerdict(), result: () => CV.res, report: () => cvReport(), win: on => on === false ? closeWin('cmp') : openWin('cmp'), insert: (role, f) => cvInsert(role, f) }, bestFit: o => { if (o) Object.assign(G, { icpIt: o.iters ?? G.icpIt, icpN: o.samples ?? G.icpN, icpKeep: o.keep ?? G.icpKeep, icpMax: o.maxd ?? G.icpMax }); return doBest(); },
  pairs: async list => { PAIRS.length = 0; (list || []).forEach(p => PAIRS.push({ s: p.scan, sw: xp(X, p.scan), r: p.ref })); return doPairs(); },
  deviation: () => computeDev(true),
  range: async (min, max, o) => { if (o && o.steps != null) G.steps = o.steps | 0; if (o && o.out) G.out = o.out; G.sym = !!(o && o.sym); G.min = +min; G.max = +max; G.init = true; gaugeRange(); buildBar(); draw();
    if (o && o.maxd != null && +o.maxd !== G.maxd) { G.maxd = Math.max(0, +o.maxd); saveLS(); if (DEV) await computeDev(false); } },
  probe: async (cx, cy) => { const t = TOOL; TOOL = 'probe'; await clickAt(cx, cy); TOOL = t; return PROBES[PROBES.length - 1]; },
  state: () => ({ ref: M[0] && { name: M[0].name, nt: M[0].nt, nv: M[0].nv }, scan: M[1] && { name: M[1].name, nt: M[1].nt, nv: M[1].nv }, x: X.slice(), last: XLAST, stats: DEVST, range: { min: G.min, max: G.max, steps: G.steps, out: G.out, glo: G.glo, ghi: G.ghi }, probes: PROBES.map(p => ({ p: p.pl ? xp(X, p.pl) : p.p, d: p.d })), pairs: PAIRS.length, tool: TOOL, bar: BARVIS && !!DEV, refVis: REFVIS, scanVis: SCANVIS, devVis: DEVVIS, sel: SEL, tree: (() => { const o = []; const w = (n, d) => { o.push('  '.repeat(d) + n.nm + (n.vl ? ' ' + n.vl : '')); (n.c || []).forEach(c => w(c, d + 1)); }; w(nodes(), 0); return o; })() }),
  select: id => select(id), menu: (id, x, y) => nodeMenu(id, x, y),
  view: k => viewPreset(k || 'view_iso'), redraw: () => drawNow(),
  project: p => { if (!cv) return null; matrices(); const s = project(p); if (!s) return null; const r = cv.getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; },
  xform: p => xp(X, p),
  openWin, closeWin,
  datumPlane: async (k, side, p) => { const slot = side === 's' ? 1 : 0; const m = M[slot]; if (!m) return null; const diag = Math.hypot(m.hi[0] - m.lo[0], m.hi[1] - m.lo[1], m.hi[2] - m.lo[2]); const rad = G.dRad > 0 ? G.dRad : Math.max(2, diag * 0.04); const r = await call('plane', { slot, p, radius: rad, ang: G.dAng || 10 }); if (!r || !r.ok) return null; DATUM[k][side] = { c: r.c, n: r.n, cnt: r.cnt, rms: r.rms, mx: r.mx, ext: r.ext, rad }; refreshUI(); buildWin('datum'); draw(); return DATUM[k][side]; },
  datums: () => JSON.parse(JSON.stringify(DATUM)), datumAlign: () => datumAlign(), clearDatums: () => delNode('datums'),
  move: (t, r) => moveBy(t || [0, 0, 0], r || [0, 0, 0]),
  seam: { run: o => { Object.assign(LC, o || {}); return lcRun().then(() => LC.last); }, last: () => LC.last, opts: () => ({ axis: LC.axis, seam: LC.seam, dedup: LC.dedup }) },
  review: { edit: () => rvFromEdit(), project: () => rvFromProject(), pack: (src, o) => rvPack(src, o) },
  scanProject: { folder: () => pjFolder(), run: (list, o) => pjRun(list, o), select: list => { const s = pjSelect(list); return { pick: s.pick.map(x => x.p), skip: s.skip.map(x => ({ path: x.p, why: x.why })) }; }, state: () => ({ name: PJ.name, running: PJ.running, rows: PJ.rows.map(r => Object.assign({}, r)), out: PJ.out && { name: PJ.out.name, nt: PJ.out.nt, bytes: PJ.out.bytes, sec: PJ.out.sec } }) },
  edit: { start: () => edStart(), end: () => closeWin('edit'), open: () => { openWin('edit'); return edStart(); }, tool: k => { ED.tool = k; buildWin('edit'); edTask(); }, poly: (p, mode) => edPoly(p, mode | 0), piece: (cx, cy, mode) => edPiece(cx, cy, mode | 0), small: o => { if (o) Object.assign(ED, o); return edSmall(); }, invert: () => edSimple('invert'), clear: () => edSimple('clear'), del: () => edDel(), undo: () => edUndo(), apply: () => edApply(false), front: on => { ED.front = !!on; }, state: () => ({ on: ED.on, tool: ED.tool, n: ED.n, total: edTotal(), undo: ED.undo, dirty: ED.dirty, points: !!(M[1] && !M[1].nt) }), ply: () => edPly() },
  holes: { find: () => hoFind(true), fill: (which, mode, maxd) => hoFill(which, mode, maxd), rect: o => hoRect(o), flat: () => hoFlat(), box: o => hoBox(o), list: () => HO.list.slice() },
  ops: spec => scanOps(spec),
  ai: { summary: () => aiSummary(), prompt: () => aiPrompt(), send: () => aiSendClaude(), pack: o => aiPack(o), conds: o => { if (o) Object.assign(AI, o); return aiConds(); }, log: () => AI.lastLog },
  c2c: { open: () => openWin('c2c'), folder: list => c2cFolder(list), byName: n => c2cByName(n), rememberRoot: () => rootPick(), attach: files => attAdd(files), attachments: () => ATT.map(a => ({ kind: a.kind, name: a.name, orig: a.orig, bytes: a.u8.length })), ask: () => c2cAsk(), files: () => aiFiles(), state: () => ({ stage: C2C.stage, file: C2C.file, root: C2C.root, packed: C2C.packed, holes: HO.list.filter(h => !h.border).length, faces: M[1] && M[1].nt, solid: RCN.solid && { name: RCN.solid.name, nt: RCN.solid.nt }, deform: RCN.deform && { name: RCN.deform.name, nt: RCN.deform.nt }, cloud: CLD.n ? { file: CLD.name, points: CLD.n } : null }) },
  recon: { snap: q => rcSnap(q), crown: q => rcCrown(q), pattern: q => rcPattern(q), align: q => rcAlign(q), judge: q => rcJudge(q), edges: q => rcEdges(q || {}), deform: q => rcDeform(q), analyze: () => c2cAnalyze(), cloud: { load: (f, n) => cloudLoad(f, n), state: () => ({ name: CLD.name, points: CLD.n, planes: CLD.planes, mesh_planes: CLD.mplanes }) }, model: () => RCN.model, report: () => RCN.report, planes: o => rcPlanes(o), cover: q => rcCover(q), probe: q => rcProbe(q), walls: q => rcWalls(q), pview: q => rcPview(q), fillPlane: q => rcFillPlane(q), solid: q => rcSolid(q) },
  verdict: () => verdict(), tol: (mean, band) => { if (mean != null) G.tolMean = +mean; if (band != null) G.tolBand = +band; saveLS(); refreshUI(); buildWin('inspect'); },
  reportPng: () => reportCanvas().toDataURL('image/png'), savePng: () => savePng(), saveReport: () => saveReport(),
  rowItems: (id, n) => rowItems(id, n),
};
/* 12/14: 스캔 도구는 어디서 눌러도 먼저 Assembly·스캔 겹 화면을 켠다 (따로 된 3D Scan 작업대 없음) */
Object.keys(ICONS).forEach(k => { const f = ACT[k]; if (typeof f !== 'function' || f.scWrap) return; const g = (...a) => { if (!inScan()) scanOn(); return f(...a); }; g.scWrap = 1; ACT[k] = g; });
/* Assembly 트리 줄 메뉴(asm.js 가 부름): 이 부품을 스캔 기준/스캔으로 */
function rowItems(id, n) { if (id == null || !n || n.k !== 'inst') return [];
  const c = +id, on = r => async () => { if (!inScan()) scanOn(); if (!compOf(c)) await new Promise(r2 => setTimeout(r2, 400)); if (!compOf(c)) return tell(T('이 부품을 스캔 목록에서 찾지 못했습니다', 'This component is not in the scan list')); PICKROLE = null; setRole(r, c); };
  return [{ sep: true }, { label: T('3D 스캔', '3D Scan'), children: [{ label: (RC === c ? '✓ ' : '') + T('스캔 기준(레퍼런스)으로', 'Use as Scan Reference'), fn: on('ref') }, { label: (SCC === c ? '✓ ' : '') + T('스캔으로', 'Use as Scan'), fn: on('scan') }, { label: T('기준 ⇄ 스캔 바꾸기', 'Swap Reference and Scan'), dis: RC == null && SCC == null, fn: () => swapRoles() }] }]; }
/* 12/14: 어셈블리 부품으로 바로 비교 창구 (시험·AI) */
if (window.SWScan) Object.assign(SWScan, { guessRoles, ensure2, autoDev, autoAlign, shape: { toggle: shToggle, fit: (slot, tri, kind, p) => shFit(slot, tri, kind, p), click: (cx, cy) => shClick(cx, cy), list: () => SH.list.map(f => ({ id: f.id, slot: f.slot, on: f.on, n: f.n, r: f.r, w: shWorld(f) })), select: (id, on) => { const f = SH.list.find(q => q.id === id); if (f) { if (on) SH.list.forEach(q => { if (q.slot === f.slot) q.on = false; }); f.on = !!on; buildWin('shape'); draw(); } }, mate: () => shMate(), csv: () => shCsv(), menu: () => !!SH.menu } });
/* 시험용: 원래 좌표 q 가까운 삼각형(nz: 1 = 수평면, 0 = 옆면, -1 = 아무거나) */
if (window.SWScan) SWScan.__nearTri = (slot, q, nz) => { const m = M[slot]; if (!m || !m.nt) return null; const P = m.pos, I = m.idx; let best = [1e300, -1, null];
  for (let t = 0; t < m.nt; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3; const g = [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
    if (nz >= 0) { const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], n = cross3(u, v), l = Math.hypot(n[0], n[1], n[2]) || 1, z = Math.abs(n[2] / l); if (nz === 1 ? z < 0.8 : z > 0.2) continue; }
    const d = Math.hypot(g[0] - q[0], g[1] - q[1], g[2] - q[2]); if (d < best[0]) best = [d, t, g]; } return best[1] < 0 ? null : { tri: best[1], p: best[2] }; };
})();
