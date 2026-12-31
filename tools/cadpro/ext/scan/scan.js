/* 스타 CAD 크래프트 — 3D Scan 작업대 (대표님 12/09: 기준 STL 과 스캔 STL 을 맞추고 레인보우로 편차 보기)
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
  sc_moldscan: ['몰드 스캔 파일 — 목형 기준 정렬·정합 보정 → 5 mm 메쉬 → 스캔 영역만 잘라 STL', 'Mold Scan File — align & correct on the mold → 5 mm mesh → keep the scanned region as STL'],
  sc_compare: ['모델 비교 — 기준 찍기 → 비교 찍기 → 색 편차 (하위 조립 통째로도)', 'Compare Models — pick reference → pick compared → colour deviation (sub-assemblies too)'],
  sc_report: ['보고서 저장 (CSV)', 'Save Report (CSV)'], sc_export: ['정렬된 스캔 저장 (STL·점구름은 PLY)', 'Save Aligned Scan (STL, point cloud as PLY)'],
};
/* 대표님 12/10: 따로 화면을 띄우지 말고 어셈블리 창 안에서. Start > 3D Scan(=setWB('scan'))은 어셈블리 작업대로 가서 스캔 모드를 켠다.
   스캔 모드에서는 어셈블리 도구 막대 뒤에 스캔 묶음이 붙는다. 기준·스캔 STL 은 Product 안 부품(엔진 Component)이고, 3D 는 엔진이 그린다.
   이 파일은 3D 위 겹 캔버스에 편차 색·데이텀 면·찍은 점만 그린다(카메라는 엔진 nativeCamFull). 부품 자리는 cad-shell/src/scan.rs(N.ext.scan)로 읽고 고친다. */
/* 대표님 12/14: "3D 스캔을 어셈블리에 통합" — 따로 된 3D Scan 작업대(Start 메뉴·작업대 아이콘)와 처음 뜨던 "3D 스캔 노트"를 없앰.
   스캔 도구 묶음은 Assembly 작업대에 늘 붙어 있고(도구 막대 + Insert > 3D Scan 메뉴 + 트리 줄 메뉴 "스캔 기준/스캔으로"),
   스캔 겹 화면(편차 색·데이텀)은 스캔 명령을 처음 쓸 때 켜진다(SCAN_ON). 옛 setWB('scan')·SWScan.enter 는 어셈블리로 가는 별칭으로 남김. */
const SCAN_DOC = 'Product1.CATProduct';
/* 12/25 대표님 "간섭(편차) 비교·보고서 두 묶음을 하나로 줄이고, 기준 찍고 비교 찍으면 색이 나오게(어셈블리 하위 조립째로)":
   편차·검사 두 묶음 → 「편차 비교」 한 묶음(모델 비교 · 찍어서 편차 값 · 검사 보고서). 자동 비교(sc_deviation)는 모델 비교 ◢ 펼침 안,
   기준 보기(sc_show_ref)·CSV(sc_report)·정렬된 스캔 저장(sc_export)은 막대에서 빼고 비교 창·검사 창 단추와 메뉴로 */
const SCAN_TB = 'sc_align sc_align_rough sc_align_best sc_datum sc_move sc_align_reset | sc_compare sc_probe sc_inspect sc_moldscan';
const SCAN_TBN = ['Scan Alignment', 'Deviation Compare'];
if (typeof FLY !== 'undefined') FLY.sc_compare = ['sc_compare', 'sc_deviation'];
if (typeof GNAME !== 'undefined') GNAME.sc_compare = 'Deviation Compare';
let SCAN_ON = false;
const inScan = () => SCAN_ON && typeof S !== 'undefined' && S.wb === 'asm';
function applyTb() {   // 12/14: 스캔 묶음은 Assembly 도구 막대에 늘 붙임
  const a = WB.asm; if (!a) return; const base = String(a.tb || '').split(' | ' + SCAN_TB)[0];
  a.tb = base + ' | ' + SCAN_TB;
  if (typeof TBNAME !== 'undefined' && TBNAME.asm) { const n0 = TBNAME.asm.filter(x => !SCAN_TBN.includes(x) && x !== 'Deviation' && x !== 'Inspection'); TBNAME.asm = n0.concat(SCAN_TBN); }
}
applyTb();
if (typeof GNAME !== 'undefined' && !GNAME.sc_moldscan) GNAME.sc_moldscan = '3D Scan';
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
ACT.sc_open_ref = () => openStl(0); ACT.sc_open_scan = () => openStl(1); ACT.sc_from_cad = () => fromCad(); ACT.sc_swap = () => swapRoles();

ACT.sc_align = () => { toggleWin('align'); if (WINS.align.open && !(M[0] && M[1])) ensure2(); }; ACT.sc_align_rough = async () => { if (await ensure2()) doRough(); }; ACT.sc_align_best = async () => { if (!(await ensure2())) return; if (!aligned()) { await autoAlign(); return; } doBest(); }; ACT.sc_align_reset = () => undoX();
ACT.sc_deviation = async () => { if (DEV && DEVX && DEVX.every((v, i) => v === X[i]) && M[1] && DEV.length === M[1].nv) { DEVVIS = 1; showBar(!BARVIS); draw(); return; } await autoDev(); }; ACT.sc_probe = () => setTool(TOOL === 'probe' ? null : 'probe'); ACT.sc_show_ref = () => cycleRef();
ACT.sc_datum = () => { toggleWin('datum'); if (WINS.datum.open) ensure2(); }; ACT.sc_move = () => { toggleWin('move'); if (WINS.move.open) ensure2(); }; ACT.sc_inspect = async () => { toggleWin('inspect'); if (WINS.inspect.open && !DEV) { await autoDev(); buildWin('inspect'); } };
ACT.sc_report = () => saveReport(); ACT.sc_export = () => exportScan();
ACT.sc_compare = () => { if (WINS.compare.open && PICK) { closeWin('compare'); return; } openWin('compare'); startPick(RC != null && SCC == null ? 'scan' : 'ref'); };
/* Insert 메뉴(Assembly)에 3D Scan 줄 묶음 — 도구 막대와 같은 명령 */
const MENU_SC = [['sc_moldscan', '몰드 스캔 파일 (목형 기준)...', 'Mold Scan File (mold-based)...'], null,
  ['sc_align', '정렬...', 'Alignment...'], ['sc_align_rough', '자동 대략 맞춤', 'Auto Rough Alignment'], ['sc_align_best', 'Best-fit 정렬', 'Best-fit Alignment'], ['sc_datum', '데이텀 A·B·C...', 'Datums A·B·C...'], ['sc_move', '스캔 옮기기', 'Move Scan'], ['sc_align_reset', '정렬 되돌리기', 'Undo Alignment Step'], null,
  ['sc_compare', '모델 비교 (기준 찍기 → 비교 찍기)...', 'Compare Models (pick reference → compared)...'], ['sc_deviation', '자동 비교 (이름으로 기준·스캔 찾기)', 'Auto Compare (find reference and scan by name)'], ['sc_probe', '찍어서 편차 값', 'Probe Deviation'], ['sc_show_ref', '기준 모델 보기 바꾸기', 'Reference Display'], null,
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
  if (!was) tell(T('3D 스캔: 설계·스캔 두 부품이면 바로 정렬·편차를 씁니다. 역할은 트리 부품 오른쪽 메뉴 > 3D 스캔에서 바꿉니다', '3D Scan: with a design and a scan component, align and compute deviation directly; change roles from the tree row menu > 3D Scan'));
}
/* 스캔 겹 화면(편차 색·데이텀)만 끔 — 도구 막대는 Assembly 에 그대로 */
function scanOff(quiet) { if (!SCAN_ON) return; SCAN_ON = false; setTool(null); if (!quiet && typeof bars === 'function') bars(); syncWB(); if (!quiet) tell(T('스캔 편차 표시를 껐습니다 (스캔 도구를 누르면 다시 켜집니다)', 'Scan overlay off (press any scan tool to turn it on again)')); }
function markBars() {
  document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return;
    b.classList.toggle('on', (n === 'sc_align' && WINS.align.open) || (n === 'sc_moldscan' && WINS.msf && WINS.msf.open) || (n === 'sc_probe' && TOOL === 'probe') || (n === 'sc_show_ref' && REFVIS !== 0) || (n === 'sc_deviation' && !!DEV && BARVIS) || (n === 'sc_datum' && WINS.datum.open) || (n === 'sc_move' && WINS.move.open) || (n === 'sc_inspect' && WINS.inspect.open) || (n === 'sc_compare' && WINS.compare.open));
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
#scview .scw,#scview #scbar{pointer-events:auto}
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
#scview #sctask{pointer-events:auto}#sctask .tx{pointer-events:none}#sctask button{margin-left:10px;border:1px solid rgba(255,255,255,.7);background:none;color:#fff;border-radius:3px;width:22px;height:22px;line-height:18px;font-size:15px;padding:0;cursor:pointer}#sctask button:hover{background:#fff;color:#c2410c}
#sctask{position:absolute;left:50%;top:8px;transform:translateX(-50%);font-size:13px;color:#fff;background:#c2410c;padding:4px 12px;border-radius:3px;z-index:6;display:none;white-space:nowrap}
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
      WK.onerror = () => { if (done) calcDied(); else fin(false); };
      wcall('init', { url: wasmUrl() }).then(r => fin(r && r.ok));
      setTimeout(() => fin(false), 15000);
    } catch (e) { fin(false); }
  });
  return calcInit.p;
}
/* V233.92: 계산 일꾼이 도중에 죽으면(메모리 부족 등) 기다리던 요청을 모두 실패로 끝냄 — "계산 중…" 이 화면에 남지 않게. 다음 계산 때 일꾼과 형상을 새로 올림 */
function calcDied() {
  if (WK) { try { WK.terminate(); } catch (e) { } WK = null; }
  calcInit.p = null; LOADED = [null, null];
  const L = [...WCB.values()]; WCB.clear(); L.forEach(f => f({ ok: false, error: 'worker' }));
  tell(T('계산이 도중에 멈췄습니다(메모리 부족일 수 있음). 다시 눌러 주십시오', 'The calculation stopped (possibly out of memory). Please try again'));
}
function wcall(op, a, tr) { return new Promise(res => { const id = ++WSEQ; WCB.set(id, res); WK.postMessage(Object.assign({ id, op }, a || {}), tr || []); }); }
async function call(op, a) {
  await calcInit();
  if (CALC) { try {
    switch (op) { case 'ms': return CALC.ms(a); case 'load': return CALC.load(a.slot, new Uint8Array(a.buf)); case 'clear': return CALC.clear(a.slot); case 'dev': return CALC.dev(a.maxd); case 'pairs': return CALC.pairs(a.list); case 'icp': return CALC.icp(a); case 'rough': return CALC.rough(); case 'fit': return CALC.fit(a); case 'setx': return CALC.setx(a.x); case 'getx': return CALC.getx(); case 'pick': return CALC.pick(a.slot, a.o, a.d); case 'pdev': return CALC.pdev(a.p); case 'plane': return CALC.plane(a.slot, a.p, a.radius, a.ang); case 'edit': return CALC.edit(a); case 'markers': return CALC.markers(a.slot, a.rmin, a.rmax); case 'malign': return CALC.malign(a.tol); case 'mesh': return CALC.mesh(a.slot); case 'dec': return CALC.dec(a.slot, a.target); case 'loopclose': return CALC.loopclose(a); case 'holes': return CALC.holes(a.slot); case 'selplane': return CALC.selplane(a.slot); case 'flatten': return CALC.flatten(a.slot); case 'fill': case 'rectcut': case 'obox': case 'planes': case 'cover': case 'fillplane': case 'probe': case 'walls': case 'solid': case 'solid2': case 'edges': case 'deform': case 'snap': case 'crown': case 'pattern': case 'align': case 'judge': return CALC[op](a); case 'cloudload': return CALC.cloudload(new Uint8Array(a.buf)); case 'cloudthin': return CALC.cloudthin(a.max); case 'cloudxf': return CALC.cloudxf(a); case 'cmp': return CALC.cmp(a); case 'feat': return CALC.feat(a); case 'fpick': return CALC.fpick(a); case 'pfit': case 'flatp': case 'xfm': return CALC[op](a); }
  } catch (e) { return { ok: false, error: e.message }; } }
  if (!WK) return { ok: false, error: 'no-calc' };
  return wcall(op, a, a && a.buf ? [a.buf] : []);
}
let busyN = 0;
function busyMsg(msg) { const b = $id('scbusy'); if (b) b.textContent = msg; }   // 켜진 알림의 글만 바꿈(busy 는 켜고 끈 횟수를 셈)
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
  view.innerHTML = '<canvas id="sccan"></canvas><div id="sclabels"></div><div id="sctask"><span class="tx"></span><button type="button">×</button></div>'
    + '<div id="scbar"></div><div id="scbusy"></div>';
  host.append(view);
  $id('sctask').querySelector('button').onclick = () => { if (PICK) stopPick(true); setTool(null); };   // V233.92: Esc 말고 × 로도 안내를 끝냄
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
    gl.uniform3fv(LOC.uCol, slot === 0 ? [0.72, 0.76, 0.82] : [0.93, 0.78, 0.55]); gl.uniform1f(LOC.uA, alpha);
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
  if ((SCANVIS && DEVVIS && M[1] && DEV && DEV.length === M[1].nv)) list.push([1, 1]);
  list.filter(x => x[1] >= 1).forEach(x => one(x[0], 1));
  const tr = list.filter(x => x[1] < 1);
  if (tr.length) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); tr.forEach(x => one(x[0], x[1])); gl.depthMask(true); gl.disable(gl.BLEND); }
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
  const ui = t => t && t.closest && t.closest('.scw,#scbar,#tree,.scmenu,#sctask');
  const want = e => inScan() && TOOL && e.button === 0 && host && host.contains(e.target) && !ui(e.target);
  addEventListener('pointerdown', e => { if (!want(e)) return; dn = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.stopPropagation(); e.preventDefault(); }, true);
  addEventListener('pointerup', e => { if (!dn || e.pointerId !== dn.id) return; const d = dn; dn = null; e.stopPropagation(); e.preventDefault(); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) clickAt(e.clientX, e.clientY); }, true);
  ['mousedown', 'mouseup', 'click'].forEach(k => addEventListener(k, e => { if (want(e)) { e.stopPropagation(); e.preventDefault(); } }, true));
  addEventListener('keydown', e => { if (!inScan() || !view || view.hidden) return; const tg = e.target; if (tg && /INPUT|SELECT|TEXTAREA/.test(tg.tagName)) return;
    if (e.key === 'Escape' && PICK) { e.preventDefault(); e.stopPropagation(); stopPick(true); return; }
    if (e.key === 'Escape' && TOOL) { e.preventDefault(); e.stopPropagation(); setTool(null); return; } }, true);
}
function pan(dx, dy) { const { V } = MAT || matrices(); const s = CAM.dist * Math.tan(CAM.fov / 2) * 2 / (cv.clientHeight || 1); const x = [V[0], V[4], V[8]], y = [V[1], V[5], V[9]]; const d = add3(mul3(x, -dx * s), mul3(y, dy * s)); CAM.tx += d[0]; CAM.ty += d[1]; CAM.tz += d[2]; }
function zoomAt(cx, cy, f) { const r = cv.getBoundingClientRect(); const ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2; pan(-ox, -oy); CAM.dist *= f; pan(ox, oy); draw(); }

/* ───── 찍기 ───── */
async function pickSlot(slot, cx, cy) { const r = rayAt(cx, cy); if (!r || !M[slot]) return null; const h = await call('pick', { slot, o: r.o, d: r.d }); return h && h.ok && h.hit ? h : null; }
async function clickAt(cx, cy) {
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
  if (t && PICK) stopPick();
  TOOL = t; if (t !== 'datum') DT = null; if (t === 'pairs') { PAIRNEXT = (PAIRS.length && !PAIRS[PAIRS.length - 1].r) ? 'r' : 's'; }
  pairTask(); if (inScan()) markBars(); refreshUI(); draw();
  if (WINS.datum.open) buildWin('datum'); if (WINS.move.open) buildWin('move');
}
function taskText(tk) { tk.querySelector('button').title = T('안내 닫기 (Esc)', 'Close (Esc)'); return tk.querySelector('.tx'); }
function pairTask() {
  const tk = $id('sctask'); if (!tk) return;
  if (TOOL === 'pairs') { const n = PAIRS.filter(p => p.s && p.r).length + 1; tk.style.display = 'block'; taskText(tk).textContent = PAIRNEXT === 's' ? T(n + '번 점: 스캔(주황) 위를 찍으십시오 · Esc 끝', 'Pair ' + n + ': click on the SCAN (orange) · Esc to stop') : T(n + '번 점: 기준(회색) 위 같은 자리를 찍으십시오', 'Pair ' + n + ': click the same spot on the REFERENCE (gray)'); }
  else if (TOOL === 'datum' && DT) { tk.style.display = 'block'; taskText(tk).textContent = T('데이텀 ' + DT.k + ': ' + (DT.side === 's' ? '스캔(주황)' : '기준(회색)') + ' 의 평평한 면을 찍으십시오 · Esc 끝', 'Datum ' + DT.k + ': click a flat face on the ' + (DT.side === 's' ? 'SCAN (orange)' : 'REFERENCE (gray)') + ' · Esc to stop'); }
  else if (TOOL === 'move') { tk.style.display = 'block'; taskText(tk).textContent = T('스캔 옮기기: 왼쪽 끌기 = 옮기기 · Ctrl+왼쪽 끌기 = 돌리기 · Esc 끝', 'Move scan: left drag = move · Ctrl+left drag = rotate · Esc to stop'); }
  else if (TOOL === 'probe') { tk.style.display = 'block'; taskText(tk).textContent = T('스캔 위를 찍으면 그 자리 편차가 나옵니다 · Esc 끝', 'Click on the scan to show the deviation there · Esc to stop'); }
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
function suggestNext() { tell(T('기준·스캔이 정해졌습니다. 데이텀(3-2-1)·자동 대략·Best-fit 이나 어셈블리 Manipulation 으로 맞춘 뒤 편차 계산을 누르십시오', 'Reference and scan are set. Align with datums (3-2-1), Auto Rough, Best-fit or assembly Manipulation, then Compute Deviation')); }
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
  if (cadWait) return;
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
let CMP = [], RC = null, SCC = null, MESHW = null, MSEQ = 0, LOADED = [null, null], DEVT = 0;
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
function onEngineState(force) {
  const ex = engState(); const sc = ex && ex.scan; if (!sc) return;
  CMP = (sc.comps || []).slice(); addGroups();
  if (sc.mesh && MESHW && sc.mesh.seq === MESHW.seq) { const w = MESHW; MESHW = null; try { SW.send({ t: 'scan', op: 'meshAck', seq: sc.mesh.seq }); } catch (e) { } w.f(sc.mesh); }
  if (RC != null && !compOf(RC)) clearRole(0); if (SCC != null && !compOf(SCC)) clearRole(1);
  const rc = compOf(RC), scn = compOf(SCC);
  if (rc) { const v = rc.vis ? 1 : 0; if (v !== (REFVIS ? 1 : 0)) { REFVIS = v; if (inScan()) markBars(); } }
  if (scn) SCANVIS = scn.vis ? 1 : 0;
  syncX(force);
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
function pushEngine() { const rc = compOf(RC), scn = compOf(SCC); if (!rc || !scn || !(window.SW && SW.send)) return; const m = x34mul(x34of(rc.m), X);
  if (scn.grp) {   // 묶음: 안 부품 모두를 같은 만큼 (델타 = 새 틀 × 옛 틀⁻¹)
    const D = x34mul(m, x34inv(x34of(scn.m)));
    scn.leaves.forEach(id => { const c = compOf(id); if (!c) return; const nm = m16of(x34mul(D, x34of(c.m))); try { SW.send({ t: 'scan', op: 'set', comp: id, m: nm }); } catch (e) { } c.m = nm; });
    scn.m = m16of(m); return;
  }
  try { SW.send({ t: 'scan', op: 'set', comp: SCC, m: m16of(m) }); } catch (e) { } scn.m = m16of(m); }
function setVis(id, on) { if (id == null || !(window.SW && SW.send)) return; const c = compOf(id); if (c && c.grp) { c.leaves.forEach(l => setVis(l, on)); c.vis = !!on; return; } try { SW.send({ t: 'scan', op: 'vis', comp: id, on: !!on }); } catch (e) { } if (c) c.vis = !!on; }
/* ───── 12/25 대표님: 하위 조립(묶음)째로 기준·비교 — "조각난 것을 쭉 다 땡겨 와서 어셈블리 한 것"과 전체 모델을 비교 ─────
   엔진 scan 상태(comps)는 형상이 있는 부품만 주므로, 어셈블리 트리(ext.asm.tree)에서 묶음과 그 아래 부품을 읽어 묶음 하나를 부품처럼 CMP 에 더한다.
   묶음의 자리(m) = 안 첫 부품의 자리(부품 자리는 조립 좌표라 묶음을 옮기면 같이 움직임), 메쉬 = 안 부품들을 그 틀로 합친 STL, 보이기·옮기기는 안 부품 모두에. */
let GRPS = new Map(), LEAFG = new Map();
function readGroups() {
  GRPS = new Map(); LEAFG = new Map();
  const ex = engState(), t = ex && ex.asm && ex.asm.tree; if (!t) return;
  const walk = (n, pg) => {
    if (!n) return;
    if (n.k === 'grp' && n.comp != null) { const g = { id: +n.comp, name: String(n.label || ('Product ' + n.comp)), leaves: [], parent: pg }; GRPS.set(g.id, g); (n.c || []).forEach(q => walk(q, g.id)); return; }
    if (n.k === 'inst' && n.comp != null) { LEAFG.set(+n.comp, pg); for (let p = pg; p != null; p = GRPS.get(p) ? GRPS.get(p).parent : null) GRPS.get(p).leaves.push(+n.comp); return; }
    (n.c || []).forEach(q => walk(q, pg));
  };
  walk(t, null);
}
function addGroups() {
  readGroups();
  GRPS.forEach(g => {
    const L = g.leaves.map(id => CMP.find(c => c.id === id && !c.grp)).filter(c => c && (c.nt || 0) > 0); if (!L.length) return;
    CMP.push({ id: g.id, name: g.name, src: '', grp: true, leaves: L.map(c => c.id), m: L[0].m, vis: L.some(c => c.vis !== false), nt: L.reduce((a, c) => a + (c.nt || 0), 0), parent: g.parent });
  });
}
/* 3D 에서 조각 하나를 찍어도 그 조각이 든 맨 위 묶음(Product 바로 아래)을 고름. 그 묶음이 다른 쪽(이미 고른 것)을 품고 있으면 한 겹 아래 묶음 */
function promote(id, other) {
  if (!CMPOPT.grp) return id;
  let g = LEAFG.has(id) ? LEAFG.get(id) : (GRPS.has(id) ? id : null); if (g == null) return id;
  const chain = []; for (let p = g; p != null; p = GRPS.get(p) ? GRPS.get(p).parent : null) chain.push(p);   // 아래 → 위
  const holds = (gid, x) => { const G2 = GRPS.get(gid); if (!G2 || x == null) return false; if (x === gid) return true; const o = compOf(x); return o && o.grp ? o.leaves.some(l => G2.leaves.includes(l)) : G2.leaves.includes(x); };
  for (let i = chain.length - 1; i >= 0; i--) { if (!holds(chain[i], other) && compOf(chain[i])) return chain[i]; }
  return id;
}
/* 묶음 메쉬: 안 부품 STL(부품 자기 좌표)을 받아 틀(첫 부품 자리) 좌표로 옮겨 한 STL 로 */
async function groupMesh(c) {
  const F = x34inv(x34of(c.m)), parts = [];
  for (const id of c.leaves) { const lc = compOf(id); const m = await meshOf(id); if (!m || !lc) continue; parts.push({ u8: m.u8, x: x34mul(F, x34of(lc.m)) }); }
  if (!parts.length) return null;
  let nt = 0; parts.forEach(p => { const dv = new DataView(p.u8.buffer, p.u8.byteOffset, p.u8.byteLength); p.n = p.u8.byteLength >= 84 ? Math.min(dv.getUint32(80, true), Math.floor((p.u8.byteLength - 84) / 50)) : 0; nt += p.n; });
  const out = new Uint8Array(84 + nt * 50), ov = new DataView(out.buffer); out.set(new TextEncoder().encode('Starworks group mesh').slice(0, 80)); ov.setUint32(80, nt, true);
  let o = 84;
  for (const p of parts) { const dv = new DataView(p.u8.buffer, p.u8.byteOffset, p.u8.byteLength), R = rOf(p.x);
    for (let t = 0; t < p.n; t++) { const b = 84 + t * 50; const rd = k => [dv.getFloat32(b + k, true), dv.getFloat32(b + k + 4, true), dv.getFloat32(b + k + 8, true)];
      const w = (k, v) => { ov.setFloat32(o + k, v[0], true); ov.setFloat32(o + k + 4, v[1], true); ov.setFloat32(o + k + 8, v[2], true); };
      w(0, mv3(R, rd(0))); w(12, xp(p.x, rd(12))); w(24, xp(p.x, rd(24))); w(36, xp(p.x, rd(36))); o += 50; } }
  return { name: c.name + '.stl', u8: out };
}
function manipulate() { if (SCC != null) try { SW.send({ t: 'asm', op: 'pickInst', inst: SCC }); } catch (e) { } const f = ACT.asm_manipulation; if (f) f(); else if (window.SW && SW.cmd) SW.cmd('AsmOpenManipulation'); tell(T('어셈블리 Manipulation: 스캔 부품을 끌어 옮기십시오. 옮기면 편차가 다시 계산됩니다', 'Assembly Manipulation: drag the scan component. Deviation is recomputed after the move')); }
function clearRole(slot) { if (slot) SCC = null; else RC = null; LOADED[slot] = null; if (M[slot]) { if (M[slot].gl && gl) { M[slot].gl.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(M[slot].gl.vao); } M[slot] = null; call('clear', { slot }); }
  DEV = null; DEVST = null; PROBES.length = 0; ['A', 'B', 'C'].forEach(q => { DATUM[q][slot ? 's' : 'r'] = null; }); buildBar(); refreshUI(); draw(); }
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
  if (c.grp) return groupMesh(c);
  const p = MESHQ.then(() => meshOf1(id)); MESHQ = p.then(() => { }, () => { }); return p;
}
/* V233.92: 엔진 메쉬 요청은 한 번에 하나씩. 겹치면 앞 요청이 답을 영영 못 받아 "부품 형상을 받는 중·편차 계산 중…" 알림이 안 지워졌음 */
let MESHQ = Promise.resolve();
function meshOf1(id) {
  return new Promise(res => { const seq = ++MSEQ; const t = setTimeout(() => { if (MESHW && MESHW.seq === seq) { MESHW = null; res(null); } }, 30000);
    MESHW = { seq, f: m => { clearTimeout(t); if (!m || m.err || !m.b64) return res(null); const bin = atob(m.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); res({ name: (m.name || 'part') + '.stl', u8 }); } };
    try { SW.send({ t: 'scan', op: 'mesh', comp: id, seq }); } catch (e) { clearTimeout(t); MESHW = null; res(null); } });
}
let ROLEQ = Promise.resolve();
function loadRoles() { const p = ROLEQ.then(loadRoles1); ROLEQ = p.then(() => { }, () => { }); return p; }   // 단추를 이어 눌러도 차례로
async function loadRoles1() {
  for (const [slot, id] of [[0, RC], [1, SCC]]) {
    if (id == null) { if (M[slot]) clearRole(slot), slot ? (SCC = null) : (RC = null); continue; }
    if (LOADED[slot] === id && M[slot]) continue;
    busy(true, T('부품 형상을 받는 중…', 'Fetching the component mesh…'));
    try { const m = await meshOf(id); if (!m) { tell(T('부품 형상을 받지 못했습니다', 'Could not get the component mesh')); continue; }
      LOADED[slot] = id; await loadBytes(slot, compOf(id) ? compOf(id).name : m.name, m.u8); } finally { busy(false); }
  }
  onEngineState(true);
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
  const has = c => (c.nt || 0) > 0 && !c.grp;   // 빈 Part1 같은 부품·묶음(하위 조립)은 뺌 — 묶음은 모델 비교에서 찍어서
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
    RC = g.rc; SCC = g.sc; AUTOROLE = true;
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
  return ({ rough: T('자동 대략 맞춤', 'Auto rough'), feature: T('평면 특징 맞춤', 'Plane features'), best: T('Best-fit (점–면 ICP)', 'Best-fit (point-to-plane ICP)'), pairs: T('점 쌍 맞춤', 'Point pairs'), datum: T('데이텀 3-2-1 (', 'Datum 3-2-1 (') + XLAST.used + ')', move: T('직접 옮김', 'Moved by hand'), place: T('지금 자리 그대로 (어셈블리 배치)', 'As placed (assembly)'), msf: T('몰드 스캔 파일 (목형 좌표)', 'Mold scan file (mold coordinates)'), undo: T('되돌림', 'Undo'), reset: T('처음 자리', 'Reset') }[XLAST.kind] || XLAST.kind)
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
    + '<button class="b" data-a="dev">' + T('편차 다시 계산', 'Recompute') + '</button><button class="b pri" data-a="png"' + (v.none ? ' disabled' : '') + '>' + T('보고서 그림 (PNG)', 'Report image (PNG)') + '</button><button class="b" data-a="csv">' + T('보고서 표 (CSV)', 'Report table (CSV)') + '</button><button class="b" data-a="exp"' + (M[1] ? '' : ' disabled') + '>' + T('정렬된 비교 모델 저장', 'Save aligned model') + '</button>';
  wireG(bd, k => { if (k === 'tolMean' || k === 'tolBand') { refreshUI(); buildWin('inspect'); } });
  bd.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a; if (a === 'dev') computeDev(true); else if (a === 'png') savePng(); else if (a === 'csv') saveReport(); else if (a === 'exp') exportScan(); }; });
  const c = $id('scdist'); if (c) { const d = Math.min(devicePixelRatio || 1, 2), W = c.clientWidth || 420, H = c.clientHeight || 300; c.width = W * d; c.height = H * d; const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); drawDist(x, 0, 0, W, H); }
}
function reportCanvas() {
  const W = 1600, H = 1000, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); const v = verdict(), now = new Date(), pad = n => String(n).padStart(2, '0');
  x.fillStyle = '#1e3a5f'; x.fillRect(0, 0, W, 56); x.fillStyle = '#fff'; x.font = '600 24px system-ui,sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillText(T('3D 스캔 형상 검사 보고서', '3D scan shape inspection report'), 24, 28);
  x.font = '15px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText(now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + '  ·  Star CAD Craft', W - 24, 28);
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
    const m0 = M[0], m1 = M[1], r = await call('dev', { maxd: G.maxd });
    if (M[0] !== m0 || M[1] !== m1) return;   // 계산하는 동안 모델이 바뀜 — 바꾼 쪽이 다시 계산
    if (!r || !r.ok) return tell(T('편차 계산 실패', 'Deviation failed'));
    DEV = r.dev; DEVX = X.slice(); stats();
    if (user || !G.init) { autoRange(); G.init = true; }
    if (user && REFVIS) { setVis(RC, false); REFVIS = 0; if (inScan()) markBars(); }   // 기준이 스캔과 겹쳐 색을 가리므로(안쪽 −편차 자리) 편차를 보일 때는 기준을 숨김 — 기준 보기 단추로 다시 켬
    uploadDev(); buildBar(); refreshUI(); draw(); if (WINS.inspect.open) buildWin('inspect');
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
const WINS = { align: { open: false, el: null, x: 370, y: 46 }, datum: { open: false, el: null, x: 370, y: 46 }, move: { open: false, el: null, x: 370, y: 46 }, inspect: { open: false, el: null, x: 390, y: 60 }, compare: { open: false, el: null, x: 370, y: 46 } };   // V233.92: 위쪽 주황 안내(y 8~38)를 가리지 않는 자리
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
function closeWin(k) { const w = WINS[k]; w.open = false; if (w.el) w.el.hidden = true; if (k === 'compare') stopPick(); if ((k === 'align' && TOOL === 'pairs') || (k === 'datum' && TOOL === 'datum') || (k === 'move' && TOOL === 'move')) setTool(null); if (k === 'datum') DT = null; if (inScan()) markBars(); }
function dragHead(w, hd) { hd.onpointerdown = e => { if (e.target.closest('button')) return; hd.setPointerCapture(e.pointerId); const r = w.el.getBoundingClientRect(), pr = w.el.offsetParent.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
  hd.onpointermove = ev => { w.x = Math.max(0, Math.min(pr.width - 60, ev.clientX - pr.left - ox)); w.y = Math.max(0, Math.min(pr.height - 30, ev.clientY - pr.top - oy)); w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px'; };
  hd.onpointerup = () => { hd.onpointermove = null; }; }; }
function buildWin(k) {
  const w = WINS[k]; if (!w || !w.el || !w.open) return;
  if (k === 'datum') return buildDatumWin(w); if (k === 'move') return buildMoveWin(w); if (k === 'inspect') return buildInspectWin(w); if (k === 'compare') return buildCompareWin(w); if (k === 'msf') return buildMsfWin(w);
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

/* ───── 모델 비교 (12/25 대표님): ① 기준 모델 찍기 → ② 비교할 모델 찍기 → 비교 모델 위에 색 편차 ─────
   트리 줄이나 3D 에서 찍음(엔진이 고른 것을 상태로 읽음 — 어셈블리 고르기 그대로). 하위 조립(묶음)째로 고를 수 있음(3D 에서 조각 하나를 찍어도 그 묶음).
   정렬은 기본 "지금 자리 그대로"(어셈블리에 놓인 대로 비교 — 이미 맞춰 놓은 조각을 움직이지 않음). 자동 맞춤을 고르면 Best-fit 까지 하고 비교 모델을 옮김. */
const CMPOPT = { grp: true, align: 'place' };
try { const o = JSON.parse(localStorage.getItem(LSKEY + '.cmp') || 'null'); if (o) Object.assign(CMPOPT, o); } catch (e) { }
const saveCmp = () => { try { localStorage.setItem(LSKEY + '.cmp', JSON.stringify(CMPOPT)); } catch (e) { } };
let PICK = null, PICKT = null;
function curSel() { const ex = engState(), a = ex && ex.asm; return a && a.sel && a.sel.id != null ? +a.sel.id : null; }
function startPick(step) {
  if (!inScan()) scanOn(); if (TOOL) setTool(null);
  onEngineState(false);
  PICK = { step: step === 'scan' ? 'scan' : 'ref', base: curSel(), one: step === 'scan' };
  clearInterval(PICKT); PICKT = setInterval(pollPick, 150);
  pickTask(); buildWin('compare'); if (inScan()) markBars();
}
function stopPick(user) { if (!PICK) return; PICK = null; clearInterval(PICKT); PICKT = null; pickTask(); buildWin('compare'); if (user) tell(T('모델 찍기를 멈췄습니다', 'Model picking stopped')); }
function pickTask() {
  const tk = $id('sctask'); if (!tk) return;
  if (!PICK) { if (!TOOL) tk.style.display = 'none'; return; }
  tk.style.display = 'block';
  taskText(tk).textContent = PICK.step === 'ref' ? T('① 기준 모델을 트리나 3D 에서 찍으십시오 (예: 전체 모델) · Esc 끝', '① Pick the REFERENCE model in the tree or 3D (e.g. the full model) · Esc to stop')
    : T('② 비교할 모델을 찍으십시오 (예: 조각들을 모은 하위 조립) · Esc 끝', '② Pick the model to COMPARE (e.g. the sub-assembly of pieces) · Esc to stop');
}
const covers = (a, b) => { const A = compOf(a), B = compOf(b); if (!A || !B) return false; const la = A.grp ? A.leaves : [A.id], lb = B.grp ? B.leaves : [B.id]; return la.some(x => lb.includes(x)); };
function pollPick() {
  if (!PICK) return;
  if (!inScan() || !WINS.compare.open) { stopPick(); return; }
  const id = curSel(); if (id == null || id === PICK.base) return;
  PICK.base = id;
  if (!CMP.length || !compOf(id)) onEngineState(false);
  if (!compOf(id)) { tell(T('형상이 있는 부품이나 하위 조립(묶음)을 찍으십시오', 'Pick a component or sub-assembly that has geometry')); return; }
  const other = PICK.step === 'ref' ? SCC : RC;
  const c = promote(id, other);
  if (other != null && covers(c, other)) { tell(T('이미 고른 쪽과 겹치는 모델입니다 — 다른 모델을 찍으십시오 (묶음째 고르기를 끄면 부품 하나만 고릅니다)', 'This overlaps the model already picked — pick another one (turn off "whole sub-assembly" to pick one component)')); return; }
  const cc = compOf(c), what = cc.name + (cc.grp ? T(' (하위 조립, 부품 ' + cc.leaves.length + '개)', ' (sub-assembly, ' + cc.leaves.length + ' components)') : '');
  if (PICK.step === 'ref') {
    if (RC !== c) { RC = c; LOADED[0] = null; XH.length = 0; XLAST = null; DEV = null; }
    tell(T('기준: ', 'Reference: ') + what);
    if (SCC != null && !covers(RC, SCC) && PICK.one) { runCompare(); return; }
    PICK.step = 'scan'; pickTask(); buildWin('compare'); return;
  }
  if (SCC !== c) { SCC = c; LOADED[1] = null; XH.length = 0; XLAST = null; DEV = null; }
  tell(T('비교: ', 'Compared: ') + what);
  if (RC == null) { PICK.step = 'ref'; pickTask(); buildWin('compare'); return; }
  runCompare();
}
let RUNSEQ = 0;
async function runCompare() {
  const seq = ++RUNSEQ; stopPick(); if (!CMP.length) onEngineState(false);
  if (RC == null || SCC == null) { tell(T('기준 모델과 비교 모델을 찍으십시오', 'Pick the reference and the compared model')); startPick(RC == null ? 'ref' : 'scan'); return; }
  if (covers(RC, SCC)) return tell(T('기준과 비교 모델이 겹칩니다 — 다시 찍으십시오', 'The reference and compared models overlap — pick again'));
  await loadRoles(); if (seq !== RUNSEQ) return;   // 그새 다시 누름 — 마지막 것만
  if (!(M[0] && M[1])) { buildWin('compare'); return; }
  if (CMPOPT.align === 'fit') { if (!aligned()) await autoAlign(); }
  else { onEngineState(true); if (!XLAST) XLAST = { kind: 'place', rms: NaN }; await call('setx', { x: X }); }
  BARVIS = true; DEVVIS = 1; await computeDev(true);
  buildWin('compare');
}
function buildCompareWin(w) {
  const bd = winHead(w, 'compare', T('모델 비교 — 기준 대 비교 편차 (색)', 'Compare models — reference vs compared (colour)'));
  const row = (n, lab, id, step) => { const c = compOf(id), on = PICK && PICK.step === step;
    return '<div style="display:flex;align-items:center;gap:6px;margin:3px 0"><b style="width:18px">' + n + '</b><span style="width:64px">' + lab + '</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (c ? '' : 'color:#94a3b8') + '" title="' + esc(c ? c.name : '') + '">'
      + (c ? esc(c.name) + (c.grp ? ' <small style="color:#475569">(' + T('하위 조립 ', 'sub-assy ') + c.leaves.length + ')</small>' : '') : T('— 아직 안 고름', '— not picked')) + '</span><button class="b' + (on ? ' pri' : '') + '" data-a="pick-' + step + '">' + (on ? T('찍는 중…', 'Picking…') : T('찍기', 'Pick')) + '</button></div>'; };
  const v = verdict();
  bd.innerHTML = '<fieldset><legend>' + T('모델 고르기 (트리 줄이나 3D 를 찍음)', 'Pick models (tree row or 3D)') + '</legend>'
    + row('①', T('기준', 'Reference'), RC, 'ref') + row('②', T('비교', 'Compared'), SCC, 'scan')
    + '<label style="display:block;margin-top:4px"><input type="checkbox" data-o="grp"' + (CMPOPT.grp ? ' checked' : '') + '> ' + T('하위 조립(묶음)째로 고르기 — 3D 에서 조각 하나를 찍어도 그 묶음 전체', 'Whole sub-assembly — picking one piece in 3D takes its whole group') + '</label>'
    + '<button class="b" data-a="swap"' + (RC != null && SCC != null ? '' : ' disabled') + '>' + T('기준 ⇄ 비교 바꾸기', 'Swap') + '</button></fieldset>'
    + '<fieldset><legend>' + T('맞춤', 'Alignment') + '</legend>'
    + '<label style="display:block"><input type="radio" name="scal" data-al="place"' + (CMPOPT.align !== 'fit' ? ' checked' : '') + '> ' + T('지금 자리 그대로 (어셈블리에 놓인 대로)', 'As placed in the assembly') + '</label>'
    + '<label style="display:block"><input type="radio" name="scal" data-al="fit"' + (CMPOPT.align === 'fit' ? ' checked' : '') + '> ' + T('자동 맞춤 뒤 비교 (Best-fit, 비교 모델을 옮김)', 'Auto-align first (Best-fit, moves the compared model)') + '</label></fieldset>'
    + '<button class="b pri" data-a="run"' + (RC != null && SCC != null ? '' : ' disabled') + '>' + T('비교 (색 편차)', 'Compare (colour deviation)') + '</button>'
    + '<button class="b" data-a="ref"' + (RC != null ? '' : ' disabled') + '>' + (REFVIS ? T('기준 숨기기', 'Hide reference') : T('기준 보이기', 'Show reference')) + '</button>'
    + (v.none ? '' : '<div class="res" style="margin-top:6px"><table>' + statRows(v).map(r => '<tr><th style="text-align:left">' + r[0] + '</th><td>' + r[1] + '</td></tr>').join('') + '<tr><th style="text-align:left">' + T('맞춤', 'Alignment') + '</th><td>' + esc(alignText()) + '</td></tr></table>'
      + '<b style="color:' + (v.pass ? '#15803d' : '#b91c1c') + '">' + (v.pass ? T('합격', 'PASS') : T('불합격', 'FAIL')) + '</b> — ' + T('|편차| 평균 ', '|dev.| mean ') + fx(v.absMean, 3) + ' mm ' + (v.pass ? '≤' : '>') + ' ' + fx(G.tolMean, 2) + ' mm</div>'
      + '<button class="b" data-a="insp">' + T('검사 보고서...', 'Inspection report...') + '</button><button class="b" data-a="png">PNG</button><button class="b" data-a="csv">CSV</button><button class="b" data-a="exp">' + T('비교 모델 저장', 'Save compared') + '</button>');
  bd.querySelectorAll('[data-o]').forEach(i => { i.onchange = () => { CMPOPT[i.dataset.o] = i.checked; saveCmp(); }; });
  bd.querySelectorAll('[data-al]').forEach(i => { i.onchange = () => { if (i.checked) { CMPOPT.align = i.dataset.al; saveCmp(); } }; });
  bd.querySelectorAll('[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a;
    if (a === 'pick-ref') { PICK && PICK.step === 'ref' ? stopPick() : startPick('ref'); if (PICK) PICK.one = true; }
    else if (a === 'pick-scan') PICK && PICK.step === 'scan' ? stopPick() : startPick('scan');
    else if (a === 'swap') { const t = RC; RC = SCC; SCC = t; LOADED = [null, null]; XH.length = 0; XLAST = null; DEV = null; runCompare(); }
    else if (a === 'run') runCompare(); else if (a === 'ref') { cycleRef(); buildWin('compare'); }
    else if (a === 'insp') openWin('inspect'); else if (a === 'png') savePng(); else if (a === 'csv') saveReport(); else if (a === 'exp') exportScan(); }; });
}

/* ───── 저장 ───── */
function dl(name, mime, u8) { if (window.SW && SW.download) return SW.download(name, mime, u8); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function exportScan() {
  const m = M[1]; if (!m) return tell(T('스캔 모델이 없습니다', 'No scan model'));
  if (!m.nt) { // 점구름은 정렬된 점구름 PLY(바이너리, x y z + 편차 있으면 색)로
    const nv = m.nv, col = DEV && DEV.length === nv; const h = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment Star CAD Craft aligned scan\nelement vertex ' + nv + '\nproperty float x\nproperty float y\nproperty float z\n' + (col ? 'property uchar red\nproperty uchar green\nproperty uchar blue\n' : '') + 'end_header\n');
    const rec = col ? 15 : 12, out = new Uint8Array(h.length + nv * rec), dv = new DataView(out.buffer); out.set(h);
    for (let i = 0; i < nv; i++) { const p = xp(X, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]), o = h.length + i * rec; for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, p[k], true); if (col) { const c = devRGB(DEV[i]); out[o + 12] = c[0] * 255; out[o + 13] = c[1] * 255; out[o + 14] = c[2] * 255; } }
    return dl(m.name.replace(/\.(stl|ply|obj)$/i, '') + '_aligned.ply', 'application/octet-stream', out);
  }
  const n = m.idx.length / 3, b = new ArrayBuffer(84 + 50 * n), dv = new DataView(b);
  const hd = 'Star CAD Craft aligned scan'; for (let i = 0; i < hd.length; i++) dv.setUint8(i, hd.charCodeAt(i)); dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) { const o = 84 + t * 50; const P = [0, 1, 2].map(k => { const i = m.idx[t * 3 + k] * 3; return xp(X, [m.pos[i], m.pos[i + 1], m.pos[i + 2]]); });
    const nn = nrm3(cross3(sub3(P[1], P[0]), sub3(P[2], P[0]))); [nn, ...P].forEach((v, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + j * 12 + k * 4, isFinite(v[k]) ? v[k] : 0, true); }); }
  dl(m.name.replace(/\.(stl|ply|obj)$/i, '') + '_aligned.stl', 'model/stl', new Uint8Array(b));
}
function saveReport() {
  if (!M[0] || !M[1]) return tell(T('두 모델을 먼저 여십시오', 'Open both models first'));
  const L = [], q = v => '"' + String(v).replace(/"/g, '""') + '"';
  const now = new Date(); const pad = n => String(n).padStart(2, '0');
  L.push([T('Star CAD Craft 3D 스캔 편차 보고서', 'Star CAD Craft 3D scan deviation report')].map(q).join(','));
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

/* 12/15 대표님: 설계 대비 비교·Creality to Claude·스캔 프로젝트 폴더·스캔 넣기·기준 찍기·메쉬 고치기·형상 찍기 기능은 지움 (카드 "기능까지 모두 지우기") */
/* ───── V234 몰드 스캔 파일(12/14 대표님 이관: 파이썬 scan_region·dense_fit·align_mold·finalize_mold → Rust devcalc moldscan.rs) ─────
   ① 목형(금형 모델, STL·STEP) = 기준 ② 스캔 점구름(법선 있는 PLY, 여러 개) ③ 처음 자리(지금 정렬 X·자동 평면 특징·이미 목형 좌표) → 정렬(ICP) → 덩어리 정합 보정
   ④ 목형 위 h mm 메쉬 → 꼭짓점마다 스캔 거리(중앙값) → 스캔이 닿은 영역만 남기고 테두리는 스캔 점 경계에서 자름 → STL(스캔 역생성·모델 기준)·편차 PLY·덩어리 CSV·요약 JSON.
   결과 STL 은 Product 부품(스캔)으로 넣어 목형과 편차 색으로 바로 봄. 원본 파일은 고치지 않음. */
WINS.msf = { open: false, el: null, x: -1, y: 40 };
const MSF = { files: [], start: 'auto', align: true, correct: true, h: 5, mb: 0, rings: 2, island: 1, cut: 0.5, smooth: 0, busy: false, res: null, sec: 0, log: [] };
const MSF_ACCEPT = '.ply,.PLY';
const MSF_MOLD = '.stl,.STL,.stp,.step,.STP,.STEP';
function msfPick1(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { const f = i.files && i.files[0]; res(f ? { name: f.name, u8: new Uint8Array(await f.arrayBuffer()) } : null); }; i.click(); }); }
/* 파일을 Product 부품으로 넣고 새 부품(몸통이 여럿이면 가장 큰 것)을 돌려줌 */
async function msfComp(f) {
  if (!f || !(window.SW && SW.send && SW.b64)) return null; if (!inScan()) scanOn(); onEngineState(false);
  const before = new Set(CMP.map(c => c.id));
  busy(true, T('부품으로 넣는 중… ', 'Inserting… ') + f.name);
  try { SW.send({ t: 'file', op: 'component', name: f.name, b64: SW.b64(f.u8) });
    for (let k = 0; k < 100; k++) { await new Promise(r => setTimeout(r, 150)); onEngineState(false); const add = CMP.filter(q => !before.has(q.id)); if (add.length) { await new Promise(r => setTimeout(r, 300)); onEngineState(false); const a2 = CMP.filter(q => !before.has(q.id)); return a2.reduce((m, q) => ((q.nt || 0) > (m.nt || 0) ? q : m), a2[0]); } }
  } finally { busy(false); }
  tell(T('부품으로 넣지 못했습니다: ', 'Could not insert: ') + f.name); return null;
}

function msfName() { const rc = compOf(RC); return ((rc && rc.name) || 'mold').replace(/\s*\(.*\)\s*$/, '').replace(/\.[A-Za-z0-9]+$/, '').replace(/[_ ]?(목형|금형모델|mold)$/i, '').replace(/[\\/:*?"<>|\s()]+/g, '_'); }
async function msfPickFiles() { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = MSF_ACCEPT; i.multiple = true; i.onchange = async () => { const o = []; for (const f of i.files) o.push({ name: f.name, u8: new Uint8Array(await f.arrayBuffer()) }); res(o); }; i.click(); }); }
async function msfRef() {
  if (!inScan()) scanOn();
  onEngineState(false);
  if (RC == null) { const g = guessRoles(); if (g) RC = g.rc; }
  if (RC == null) { tell(T('목형(기준) 부품이 없습니다 — "목형 파일 고르기"로 넣거나 트리에서 고른 부품을 "스캔 기준으로" 정하십시오', 'No mold (reference) component — choose the mold file or set a component as the scan reference')); return false; }
  if (!(M[0] && LOADED[0] === RC)) await loadRoles();
  return !!M[0];
}
async function msfRun() {
  if (MSF.busy) return null;
  const list = MSF.files.slice();
  if (!list.length) { tell(T('스캔 점구름(법선 있는 PLY)을 고르십시오', 'Choose scan point clouds (PLY with normals)')); return null; }
  if (!(await msfRef())) return null;
  MSF.busy = true; MSF.res = null; MSF.log = []; buildWin('msf'); const t0 = Date.now();
  try {
    busy(true, T('목형 준비 중…', 'Preparing the mold…')); await tick();
    const r0 = await call('ms', { k: 'ref' }); if (!r0 || !r0.ok) { tell(T('목형을 준비하지 못했습니다', 'Could not prepare the mold')); return null; }
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      busyMsg( T('스캔 ', 'Scan ') + (i + 1) + '/' + list.length + T(' 맞추는 중… ', ' aligning… ') + f.name); await tick();
      let flags = (MSF.align ? 1 : 0) | (MSF.correct ? 2 : 0);
      if (f.x) flags |= 8; else if (MSF.start === 'auto') flags |= 4;
      const r = await call('ms', { k: 'add', buf: f.u8.slice().buffer, flags, x: f.x || [] });
      if (!r || !r.ok) { tell(T('스캔을 읽지 못했습니다: ', 'Could not read the scan: ') + f.name + (r && r.error === 'no-normals' ? T(' (법선이 없습니다 — model.ply 처럼 nx·ny·nz 가 든 점구름이 필요합니다)', ' (no normals — a point cloud with nx/ny/nz such as model.ply is needed)') : '')); return null; }
      MSF.log.push(Object.assign({ name: f.name }, r.info || {}));
      buildWin('msf');
    }
    busyMsg( T('메쉬 만들고 영역 자르는 중…', 'Building the mesh and trimming…')); await tick();
    const b = await call('ms', { k: 'build', h: MSF.h, mb: MSF.mb, rings: MSF.rings, island: MSF.island / 100, cut: MSF.cut, smooth: MSF.smooth });
    if (!b || !b.ok) { tell(T('스캔 파일을 만들지 못했습니다 (스캔이 목형에 닿지 않음?)', 'Could not build the scan file (scan not on the mold?)')); return null; }
    MSF.res = b; MSF.sec = (Date.now() - t0) / 1000;
    tell(T('몰드 스캔 파일: ', 'Mold scan file: ') + b.faces.toLocaleString() + T(' 삼각형 · ', ' triangles · ') + fx(b.mb, 1) + ' MB · ' + fx(b.area, 2) + ' m² · ' + fx(MSF.sec, 1) + T(' 초', ' s'));
    return b;
  } finally { MSF.busy = false; busy(false); buildWin('msf'); }
}
async function msfGet(what) { const r = await call('ms', { k: 'get', what }); return r && r.ok ? (r.text != null ? r.text : r.u8) : null; }
async function msfSave(what) {
  const nm = msfName(), h = MSF.res ? fx(MSF.res.h, 1).replace(/\.0$/, '') : '5';
  const map = { 0: [nm + '_스캔파일_스캔역생성_' + h + 'mm.stl', 'model/stl'], 1: [nm + '_스캔파일_모델기준_' + h + 'mm.stl', 'model/stl'], 2: [nm + '_스캔파일_편차_' + h + 'mm.ply', 'application/octet-stream'], 3: [nm + '_정합보정_덩어리표.csv', 'text/csv'], 4: [nm + '_스캔파일_' + h + 'mm_요약.json', 'application/json'] };
  const v = await msfGet(what); if (v == null) return tell(T('먼저 스캔 파일을 만드십시오', 'Build the scan file first'));
  const u8 = typeof v === 'string' ? new TextEncoder().encode(what === 3 ? '﻿' + v : v) : v;
  dl(map[what][0], map[what][1], u8); tell(T('저장: ', 'Saved: ') + map[what][0] + T(' (브라우저 내려받기 폴더)', ' (browser downloads folder)'));
}
/* 결과(스캔 역생성 STL)를 Product 부품으로 넣고 스캔으로 정함 — 결과는 이미 목형 좌표라 X = 단위 */
async function msfInsert() {
  const u8 = await msfGet(0); if (!u8) return tell(T('먼저 스캔 파일을 만드십시오', 'Build the scan file first'));
  const nm = msfName() + '_스캔파일_' + fx(MSF.res.h, 1).replace(/\.0$/, '') + 'mm.stl';
  const c = await msfComp({ name: nm, u8 }); if (!c) return;
  await setRole('scan', c.id);
  X = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; XH.length = 0; XLAST = { kind: 'msf', rms: NaN }; await call('setx', { x: X }); pushEngine();
  BARVIS = true; DEVVIS = 1; await computeDev(true); markBars(); draw();
  tell(T('스캔 파일을 부품으로 넣고 목형과 편차 색을 그렸습니다: ', 'Inserted the scan file and coloured the deviation against the mold: ') + nm + (DEVST ? ' · ' + T('평균 ', 'mean ') + sg(DEVST.mean, 2) + ' mm' : ''));
}
function buildMsfWin(w) {
  const rc = compOf(RC), r = MSF.res, B = r && r.report && r.report.build, pc = v => (isFinite(v) ? (v * 100).toFixed(1) + '%' : '—');
  const files = MSF.files.map((f, i) => '<tr><td style="text-align:left">' + esc(f.name) + '</td><td>' + (f.u8.length / 1e6).toFixed(1) + ' MB</td><td><button class="b" data-del="' + i + '">×</button></td></tr>').join('');
  const logs = MSF.log.map(q => { const a = q.align || {}, c = q.correct || {};
    return '<tr><td style="text-align:left">' + esc(q.name) + '</td><td>' + (q.points || 0).toLocaleString() + '</td><td>' + (a.rms != null ? fx(a.rms, 3) : '—') + '</td><td>' + (a.frac != null ? pc(a.frac) : '—') + '</td><td>' + (c.chunks != null ? c.accepted + '/' + c.chunks + (c.remain && c.remain.length ? T(' (남음 ', ' (left ') + c.remain.length + ')' : '') : '—') + '</td><td>' + (c.before ? fx(c.before.mabs, 3) + '→' + fx(c.after.mabs, 3) : '—') + '</td></tr>'; }).join('');
  w.el.innerHTML = '<div class="hd"><span>' + T('몰드 스캔 파일 (목형 기준)', 'Mold Scan File (mold-based)') + '</span><button data-x title="' + esc(T('닫기', 'Close')) + '">×</button></div><div class="bd" style="max-height:74vh;overflow:auto">'
    + '<fieldset><legend>① ' + T('목형(금형 모델)', 'Mold model') + '</legend>' + (rc ? '<b>' + esc(rc.name) + '</b> ' : '<span class="muted">' + T('없음', 'none') + '</span> ') + '<button class="b" data-a="ref">' + T('목형 파일 고르기 (STL·STEP)…', 'Choose mold (STL/STEP)…') + '</button></fieldset>'
    + '<fieldset><legend>② ' + T('스캔 점구름 (법선 있는 PLY, 여러 개)', 'Scan point clouds (PLY with normals, several)') + '</legend>'
    + (files ? '<table>' + files + '</table>' : '') + '<button class="b" data-a="add">' + T('점구름 더하기 (model.ply·정합보정 PLY)…', 'Add point clouds (model.ply / corrected PLY)…') + '</button>'
    + '<div class="g"><span>' + T('처음 자리', 'Start position') + '</span><select data-s="start"><option value="auto"' + (MSF.start === 'auto' ? ' selected' : '') + '>' + T('자동 (평면 특징)', 'Auto (plane features)') + '</option><option value="none"' + (MSF.start === 'none' ? ' selected' : '') + '>' + T('이미 목형 좌표', 'Already in mold coordinates') + '</option></select></div>'
    + '<label><input type="checkbox" data-c="align"' + (MSF.align ? ' checked' : '') + '> ' + T('목형에 맞추기 (Best-fit)', 'Fit to the mold (Best-fit)') + '</label><br>'
    + '<label title="' + esc(T('1 mm 넘게 떨어진 스캔 덩어리(이음매 단차·조각 어긋남)를 덩어리마다 다시 맞춤. 실제 형상 차이도 덩어리로 크면 맞춰질 수 있으니 결과 표를 확인하십시오', 'Re-fits scan chunks farther than 1 mm (seam steps, shifted pieces). A large real shape difference can also be fitted away — check the table')) + '"><input type="checkbox" data-c="correct"' + (MSF.correct ? ' checked' : '') + '> ' + T('덩어리 정합 보정', 'Chunk registration correction') + '</label></fieldset>'
    + '<fieldset><legend>③ ' + T('메쉬·영역', 'Mesh & region') + '</legend><div class="g">'
    + '<span>' + T('메쉬 간격 mm', 'Mesh spacing mm') + '</span><input type="number" min="2" max="20" step="0.5" data-n="h" value="' + MSF.h + '">'
    + '<span title="' + esc(T('0 = 간격 그대로. 값을 넣으면 이 크기에 맞게 간격을 고름', '0 = keep spacing. Otherwise the spacing is chosen to hit this size')) + '">' + T('목표 크기 MB (0 = 끔)', 'Target size MB (0 = off)') + '</span><input type="number" min="0" max="200" step="1" data-n="mb" value="' + MSF.mb + '">'
    + '<span title="' + esc(T('영역 닫기 고리 수 — 스캔 틈을 메우는 정도', 'Closing rings — how much scan gaps are bridged')) + '">' + T('영역 닫기 고리', 'Closing rings') + '</span><input type="number" min="0" max="6" step="1" data-n="rings" value="' + MSF.rings + '">'
    + '<span>' + T('섬 지우기 % (넓이)', 'Remove islands % (area)') + '</span><input type="number" min="0" max="20" step="0.5" data-n="island" value="' + MSF.island + '">'
    + '<span title="' + esc(T('테두리를 스캔 점 끝에서 이만큼 바깥에 자름', 'Cut the edge this far beyond the last scan point')) + '">' + T('테두리 여유 mm', 'Edge margin mm') + '</span><input type="number" min="0" max="5" step="0.1" data-n="cut" value="' + MSF.cut + '">'
    + '<span title="' + esc(T('테두리 점 고르기 횟수 (0 = 스캔 경계 그대로)', 'Edge smoothing passes (0 = follow the scan edge)')) + '">' + T('테두리 고르기', 'Edge smoothing') + '</span><input type="number" min="0" max="5" step="1" data-n="smooth" value="' + MSF.smooth + '">'
    + '</div><button class="b pri" data-a="run"' + (MSF.busy ? ' disabled' : '') + '>' + (MSF.busy ? T('계산 중…', 'Working…') : T('스캔 파일 만들기', 'Build scan file')) + '</button></fieldset>'
    + (logs ? '<fieldset><legend>' + T('정렬·정합 보정', 'Alignment & correction') + '</legend><table><tr><th>' + T('스캔', 'Scan') + '</th><th>' + T('점', 'Pts') + '</th><th>RMS</th><th>' + T('맞은 점', 'Inliers') + '</th><th>' + T('보정 덩어리', 'Chunks') + '</th><th>' + T('|편차| 평균 전→후', '|dev| before→after') + '</th></tr>' + logs + '</table></fieldset>' : '')
    + (r ? '<fieldset><legend>' + T('결과', 'Result') + '</legend><div class="res">' + T('간격 ', 'Spacing ') + fx(r.h, 2) + ' mm · ' + r.faces.toLocaleString() + T(' 삼각형 · ', ' triangles · ') + fx(r.mb, 1) + ' MB · ' + fx(r.area, 3) + ' m²'
        + (B && B.dev ? '<br>' + T('편차 평균 ', 'Mean ') + sg(B.dev.mean, 3) + ' · |' + T('편차', 'dev') + '| ' + fx(B.dev.mabs, 3) + ' · 95% ' + fx(B.dev.p95, 2) + ' mm · ±1 mm ' + pc(B.dev.in1) + ' · ±2 mm ' + pc(B.dev.in2)
          + '<br>' + T('목형 덮음 ', 'Mold coverage ') + pc(B.dense.cov) + ' · ' + T('메운 꼭짓점 ', 'Filled vertices ') + (B.filled_vertices || 0).toLocaleString() + ' · ' + T('지운 섬 ', 'islands removed ') + (B.islands_removed || 0) + ' · ' + T('테두리 ', 'edge ') + fx(B.boundary_mm / 1000, 2) + ' m (' + T('계단식이면 ', 'staircase ') + fx(B.boundary_step_mm / 1000, 2) + ' m)' : '')
        + '<br>' + fx(MSF.sec, 1) + T(' 초', ' s') + '</div>'
      + '<button class="b pri" data-a="ins">' + T('부품으로 넣고 편차 색', 'Insert & colour deviation') + '</button>'
      + '<button class="b" data-a="s0">' + T('STL 저장 (스캔 역생성)', 'Save STL (scan)') + '</button><button class="b" data-a="s1">' + T('STL 저장 (모델 기준)', 'Save STL (model)') + '</button>'
      + '<button class="b" data-a="s2">' + T('편차 PLY', 'Deviation PLY') + '</button>' + (MSF.correct ? '<button class="b" data-a="s3">' + T('덩어리 표 CSV', 'Chunks CSV') + '</button>' : '') + '<button class="b" data-a="s4">' + T('요약 JSON', 'Summary JSON') + '</button></fieldset>' : '')
    + '<div class="muted" style="font-size:10px">' + T('원본 파일은 고치지 않습니다. 고객 스캔 파일은 외부(GitHub·홈페이지)에 올리지 마십시오.', 'Source files are not modified. Do not upload customer scans anywhere public.') + '</div></div>';
  if (w.x < 0 && view) { w.x = Math.max(0, view.clientWidth - 540); w.el.style.left = w.x + 'px'; }
  dragHead(w, w.el.querySelector('.hd'));
  w.el.querySelector('[data-x]').onclick = () => closeWin('msf');
  w.el.querySelectorAll('[data-c]').forEach(i => { i.onchange = () => { MSF[i.dataset.c] = i.checked; }; });
  w.el.querySelectorAll('[data-s]').forEach(i => { i.onchange = () => { MSF[i.dataset.s] = i.value; }; });
  w.el.querySelectorAll('[data-n]').forEach(i => { i.onchange = () => { MSF[i.dataset.n] = num(i.value, MSF[i.dataset.n]); }; });
  w.el.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => { MSF.files.splice(+b.dataset.del, 1); buildWin('msf'); }; });
  w.el.querySelectorAll('[data-a]').forEach(b => { b.onclick = async () => { const a = b.dataset.a;
    if (a === 'ref') { const c = await msfComp(await msfPick1(MSF_MOLD)); if (c) { await setRole('ref', c.id); MSF.res = null; } buildWin('msf'); }
    else if (a === 'add') { const L = await msfPickFiles(); if (L && L.length) { MSF.files.push(...L); MSF.res = null; buildWin('msf'); } }
    else if (a === 'run') msfRun(); else if (a === 'ins') msfInsert(); else if (a[0] === 's') msfSave(+a.slice(1)); }; });
}
ACT.sc_moldscan = async () => { if (WINS.msf.open) { closeWin('msf'); return; } openWin('msf'); onEngineState(false); if (RC == null) { const g = guessRoles(); if (g) { RC = g.rc; SCC = g.sc; await loadRoles(); } } buildWin('msf'); };

/* ───── AI·다른 모듈 창구 ───── */
window.SWScan = {
  enter: () => scanOn(), off: () => scanOff(), role: (r, id) => setRole(r, id), roles: () => ({ ref: RC, scan: SCC }), comps: () => CMP.slice(),
  load: (slot, name, u8) => loadBytes(slot ? 1 : 0, name, u8),
  rough: doRough, feature: lock => doFeature(lock), bestFit: o => { if (o) Object.assign(G, { icpIt: o.iters ?? G.icpIt, icpN: o.samples ?? G.icpN, icpKeep: o.keep ?? G.icpKeep, icpMax: o.maxd ?? G.icpMax }); return doBest(); },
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
  verdict: () => verdict(), tol: (mean, band) => { if (mean != null) G.tolMean = +mean; if (band != null) G.tolBand = +band; saveLS(); refreshUI(); buildWin('inspect'); },
  reportPng: () => reportCanvas().toDataURL('image/png'), savePng: () => savePng(), saveReport: () => saveReport(),
  rowItems: (id, n) => rowItems(id, n),
  moldscan: { open: () => openWin('msf'), files: L => { if (L) { MSF.files = L.slice(); MSF.res = null; buildWin('msf'); } return MSF.files.map(f => f.name); }, opts: o => { if (o) Object.assign(MSF, o); buildWin('msf'); return { start: MSF.start, align: MSF.align, correct: MSF.correct, h: MSF.h, mb: MSF.mb, rings: MSF.rings, island: MSF.island, cut: MSF.cut, smooth: MSF.smooth }; }, run: () => msfRun(), result: () => MSF.res, log: () => MSF.log.slice(), insert: () => msfInsert(), get: what => msfGet(what), save: what => msfSave(what) },
  compare: { pick: step => { if (!WINS.compare.open) openWin('compare'); startPick(step); }, stop: () => stopPick(), run: () => runCompare(), set: (ref, scan) => { if (ref !== undefined) { RC = ref; LOADED[0] = null; } if (scan !== undefined) { SCC = scan; LOADED[1] = null; } XH.length = 0; XLAST = null; DEV = null; }, opt: o => Object.assign(CMPOPT, o || {}), picking: () => PICK && PICK.step, groups: () => [...GRPS.values()].map(g => Object.assign({}, g)), promote: (id, other) => promote(id, other) },
};
/* 12/14: 스캔 도구는 어디서 눌러도 먼저 Assembly·스캔 겹 화면을 켠다 (따로 된 3D Scan 작업대 없음) */
Object.keys(ICONS).forEach(k => { const f = ACT[k]; if (typeof f !== 'function' || f.scWrap) return; const g = (...a) => { if (!inScan()) scanOn(); return f(...a); }; g.scWrap = 1; ACT[k] = g; });
/* Assembly 트리 줄 메뉴(asm.js 가 부름): 이 부품을 스캔 기준/스캔으로 */
function rowItems(id, n) { if (id == null || !n || (n.k !== 'inst' && n.k !== 'grp')) return [];
  const c = n.comp != null ? +n.comp : +id, on = r => async () => { if (!inScan()) scanOn(); if (!compOf(c)) await new Promise(r2 => setTimeout(r2, 400)); if (!compOf(c)) return tell(T('이 부품을 스캔 목록에서 찾지 못했습니다', 'This component is not in the scan list')); setRole(r, c); };
  return [{ sep: true }, { label: T('3D 스캔', '3D Scan'), children: [{ label: (RC === c ? '✓ ' : '') + T('스캔 기준(레퍼런스)으로', 'Use as Scan Reference'), fn: on('ref') }, { label: (SCC === c ? '✓ ' : '') + T('스캔으로', 'Use as Scan'), fn: on('scan') }, { label: T('기준 ⇄ 스캔 바꾸기', 'Swap Reference and Scan'), dis: RC == null && SCC == null, fn: () => swapRoles() }, { sep: true }, { label: T('모델 비교 창...', 'Compare Models...'), fn: () => ACT.sc_compare() }] }]; }
/* 12/14: 어셈블리 부품으로 바로 비교 창구 (시험·AI) */
if (window.SWScan) Object.assign(SWScan, { guessRoles, ensure2, autoDev, autoAlign });
/* 시험용: 원래 좌표 q 가까운 삼각형(nz: 1 = 수평면, 0 = 옆면, -1 = 아무거나) */
if (window.SWScan) SWScan.__nearTri = (slot, q, nz) => { const m = M[slot]; if (!m || !m.nt) return null; const P = m.pos, I = m.idx; let best = [1e300, -1, null];
  for (let t = 0; t < m.nt; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3; const g = [(P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3];
    if (nz >= 0) { const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], n = cross3(u, v), l = Math.hypot(n[0], n[1], n[2]) || 1, z = Math.abs(n[2] / l); if (nz === 1 ? z < 0.8 : z > 0.2) continue; }
    const d = Math.hypot(g[0] - q[0], g[1] - q[1], g[2] - q[2]); if (d < best[0]) best = [d, t, g]; } return best[1] < 0 ? null : { tri: best[1], p: best[2] }; };

/* ───── 글 명령 scan … (12/16 대표님 "스캔 데이터로 메쉬 새로 만들기·얼라인·얼마나 틀렸는지 보기도 커맨드로") ─────
   aicmd.js 가 SWScan.cmd(o) 를 부름. o = {verb, pos, kv, raw}. 새 단추·창 없음(대표님 카드 "글 명령으로만 되살리기").
   계산은 모두 devcalc(Rust, Web Worker): 정렬(rough·fit·icp·pairs)·편차(dev·pdev)·메쉬 고치기(edit·holes·fill·dec)·재구성(planes·solid2).
   좌표: 정렬·편차·probe 는 기준 부품 좌표, 메쉬 고치기(box·sphere·rect)는 스캔 파일 원래 좌표. */
const CMDQ = { last: null };
const r3 = v => (isFinite(v) ? Math.round(v * 1000) / 1000 : null);
const r2 = v => (isFinite(v) ? Math.round(v * 100) / 100 : null);
const vec = (s, n, what) => { const a = String(s == null ? '' : s).split(',').map(Number); if (a.length < n || a.slice(0, n).some(v => !isFinite(v))) throw new Error(T(`${what}: 숫자 ${n}개를 x,y,z 꼴로 쓰십시오`, `${what}: write ${n} numbers like x,y,z`)); return a.slice(0, n); };
const kvn = (o, keys, d) => { for (const k of keys) if (o.kv[k] != null && o.kv[k] !== '') { const v = Number(String(o.kv[k]).replace(/mm$|%$|°$/i, '')); if (isFinite(v)) return v; } return d; };
const has = (o, w) => o.pos.some(p => String(p).toLowerCase() === w) || (o.kv[w] != null && !/^(0|false|no|off)$/i.test(o.kv[w]));
const cname = id => (compOf(id) ? compOf(id).name : null);
function compByName(nm) {
  onEngineState(false);
  const s = String(nm || '').toLowerCase(); if (!s) return null;
  return CMP.find(c => String(c.name).toLowerCase() === s) || CMP.find(c => baseName(c.src).toLowerCase() === s) || CMP.find(c => String(c.name).toLowerCase().startsWith(s)) || null;
}
/* 메쉬 명령은 스캔 하나만 있어도 됨: 스캔 역할이 없으면 이름 점수가 가장 스캔다운 부품 */
async function ensureScan(nm) {
  standaloneGuard();
  if (!inScan()) scanOn();
  onEngineState(false);
  if (nm) { const c = compByName(nm); if (!c) throw new Error(T(`"${nm}" 부품이 Product 에 없습니다 — scan roles 로 이름을 보십시오`, `No component "${nm}" — see scan roles`)); if (SCC !== c.id) await setRole('scan', c.id); }
  if (SCC == null) {
    const pool = CMP.filter(c => (c.nt || 0) > 0 && c.id !== RC);
    if (!pool.length) throw new Error(T('Product 안에 스캔 부품이 없습니다 — File > Open 이나 scan insert 로 스캔(STL·PLY·OBJ)을 넣으십시오', 'No scan component in the Product — insert a scan (STL/PLY/OBJ) with File > Open or scan insert'));
    const best = pool.slice().sort((a, b) => (scanScore(b) * 1e9 + (b.nt || 0)) - (scanScore(a) * 1e9 + (a.nt || 0)))[0];
    await setRole('scan', best.id);
  } else if (!M[1] || LOADED[1] !== SCC) await loadRoles();
  for (let i = 0; i < 300 && !M[1]; i++) await new Promise(r => setTimeout(r, 100));
  if (!M[1]) throw new Error(T('스캔 형상을 읽지 못했습니다', 'Could not load the scan mesh'));
  if (!ensureScan.reset || ensureScan.reset !== M[1]) { await call('edit', { f: 'reset', slot: 1 }); ensureScan.reset = M[1]; }
  return M[1];
}
async function ensureBoth() { if (!(await ensure2())) throw new Error(T('Product 안에 설계(기준)와 스캔 부품이 둘 다 있어야 합니다 — scan roles 로 확인', 'The Product needs both a design (reference) and a scan component — check with scan roles')); }
/* 고친 메쉬를 겹 화면·계산에 반영 (편차는 다시 재야 함) */
function meshNow(r) {
  const m = M[1]; if (!m || !r || !r.pos) return;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < r.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = r.pos[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  Object.assign(m, { nt: r.nt, nv: r.nv, pos: r.pos, nrm: r.nrm || m.nrm, idx: r.idx, lo, hi });
  upload(1); DEV = null; DEVST = null; PROBES.length = 0; uploadDev(); CMDQ.dirty = true; buildBar(); refreshUI(); draw();
}
function plyOf(m) {
  const pts = !m.nt;
  const h = new TextEncoder().encode('ply\nformat binary_little_endian 1.0\ncomment Star CAD Craft scan\nelement vertex ' + m.nv + '\nproperty float x\nproperty float y\nproperty float z\n' + (pts ? 'property float nx\nproperty float ny\nproperty float nz\n' : '') + (pts ? '' : 'element face ' + m.nt + '\nproperty list uchar int vertex_indices\n') + 'end_header\n');
  const vr = pts ? 24 : 12, out = new Uint8Array(h.length + m.nv * vr + (pts ? 0 : m.nt * 13)), dv = new DataView(out.buffer); out.set(h);
  let o = h.length;
  for (let i = 0; i < m.nv; i++) { for (let k = 0; k < 3; k++) dv.setFloat32(o + k * 4, m.pos[i * 3 + k], true); if (pts) for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + k * 4, m.nrm ? m.nrm[i * 3 + k] : 0, true); o += vr; }
  if (!pts) for (let t = 0; t < m.nt; t++) { out[o] = 3; for (let k = 0; k < 3; k++) dv.setInt32(o + 1 + k * 4, m.idx[t * 3 + k], true); o += 13; }
  return out;
}
function stlOf2(pos, idx, nt, x) {
  const b = new ArrayBuffer(84 + 50 * nt), dv = new DataView(b); const hd = 'Star CAD Craft scan'; for (let i = 0; i < hd.length; i++) dv.setUint8(i, hd.charCodeAt(i)); dv.setUint32(80, nt, true);
  for (let t = 0; t < nt; t++) { const o = 84 + t * 50; const P = [0, 1, 2].map(k => { const i = idx[t * 3 + k] * 3; const p = [pos[i], pos[i + 1], pos[i + 2]]; return x ? xp(x, p) : p; });
    const nn = nrm3(cross3(sub3(P[1], P[0]), sub3(P[2], P[0]))); [nn, ...P].forEach((v, j) => { for (let k = 0; k < 3; k++) dv.setFloat32(o + j * 12 + k * 4, isFinite(v[k]) ? v[k] : 0, true); }); }
  return new Uint8Array(b);
}
function b64u8(u8) { if (window.SW && SW.b64) return SW.b64(u8); let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
/* 새 부품으로 넣고 스캔 부품과 같은 자리에 둠 (스캔 원래 좌표로 만든 메쉬이므로) */
async function insertAsComp(name, u8) {
  if (!(window.SW && SW.send)) throw new Error('engine');
  onEngineState(false); const before = new Set(CMP.map(c => c.id)), sc = compOf(SCC);
  SW.send({ t: 'file', op: 'component', name, b64: b64u8(u8) });
  let nc = null; for (let i = 0; i < 100 && !nc; i++) { await new Promise(r => setTimeout(r, 100)); onEngineState(false); nc = CMP.find(c => !before.has(c.id)) || null; }
  if (nc && sc) { try { SW.send({ t: 'scan', op: 'set', comp: nc.id, m: sc.m.slice() }); } catch (e) { } }
  return nc ? nc.name : name;
}
const stemOf = () => { const c = compOf(SCC); return baseName((c && c.src) || (c && c.name) || (M[1] && M[1].name) || 'scan').replace(/\.(stl|ply|obj)$/i, '').replace(/[^\w.가-힣-]+/g, '_'); };
function alignJson() { return XLAST ? { kind: XLAST.kind, rms_mm: r3(XLAST.rms), used_pct: XLAST.frac != null ? Math.round(XLAST.frac * 100) : undefined } : null; }
function devText() { if (!DEVST) return null; return { mean: r3(DEVST.mean), abs_mean: r3(DEVST.absMean), rms: r3(DEVST.rms), sd: r3(DEVST.sd), max: r3(DEVST.max), min: r3(DEVST.min), p95_abs: r3(DEVST.p95), p99_abs: r3(DEVST.p99), points: DEVST.n, no_match: DEVST.nan }; }
function moveText() { const e = eulerXYZ(X); return { t_mm: [X[3], X[7], X[11]].map(r3), r_deg: e.map(r3) }; }
const HELP = () => T(
`scan 글 명령 (스캔 = Product 안 스캔 부품, 기준 = 설계 부품)
 보기: scan state | scan roles | scan ref <부품> | scan use <부품> | scan swap | scan insert
 정렬: scan align [auto] | rough | feature [lock] | best [iters:50 samples:30000 keep:90 maxd:0] | move dx,dy,dz [rx,ry,rz] | pairs sx,sy,sz>rx,ry,rz … (3쌍 이상) | undo | reset
 편차: scan dev [min:-0.5 max:0.5 steps:0 maxd:0] | scan probe x,y,z | scan inspect [mean:3 band:3] | scan report | scan png | scan export
 메쉬: scan mesh info | holes | fill [번호] [max:15] [mode:auto|flat|curved|smooth] | clean [ratio:5] | box x0,y0,z0 x1,y1,z1 | sphere x,y,z r:5 | keep | rect id:N [w: h: depth:2] | flat | undo | apply | new [이름] | reduce faces:200000 | save stl|ply
 평면: scan mesh plane P1 x,y,z x,y,z x,y,z | nodes:번호,… | box:… | block:B1 · block B1 x0,y0,z0 x1,y1,z1 · flatten P1 side:above|below|both band:2 [block:B1] · align P1 to:xy|P2 [offset:] · move dx,dy,dz [rx,ry,rz]
 재구성: scan planes [frac:0.01] | scan solid {"planes":[[nx,ny,nz,d],…],"pockets":[],"base":[],"rounds":[],"fillet":0}`,
`scan text commands (scan = scan component in the Product, reference = design component)
 view: scan state | scan roles | scan ref <comp> | scan use <comp> | scan swap | scan insert
 align: scan align [auto] | rough | feature [lock] | best [iters:50 samples:30000 keep:90 maxd:0] | move dx,dy,dz [rx,ry,rz] | pairs sx,sy,sz>rx,ry,rz … (≥3) | undo | reset
 deviation: scan dev [min:-0.5 max:0.5 steps:0 maxd:0] | scan probe x,y,z | scan inspect [mean:3 band:3] | scan report | scan png | scan export
 mesh: scan mesh info | holes | fill [id] [max:15] [mode:auto|flat|curved|smooth] | clean [ratio:5] | box x0,y0,z0 x1,y1,z1 | sphere x,y,z r:5 | keep | rect id:N [w: h: depth:2] | flat | undo | apply | new [name] | reduce faces:200000 | save stl|ply
 plane: scan mesh plane P1 x,y,z x,y,z x,y,z | nodes:… | box:… | block:B1 · block B1 x0,y0,z0 x1,y1,z1 · flatten P1 side:above|below|both band:2 [block:B1] · align P1 to:xy|P2 [offset:] · move dx,dy,dz [rx,ry,rz]
 rebuild: scan planes [frac:0.01] | scan solid {"planes":[[nx,ny,nz,d],…],"pockets":[],"base":[],"rounds":[],"fillet":0}`);
async function meshCmd(o) {
  const sub = String(o.pos[1] || 'info').toLowerCase();
  const m = await ensureScan(o.kv.scan);
  const unit = m.nt ? T('삼각형', 'triangles') : T('점', 'points');
  const cnt = () => (M[1].nt || M[1].nv);
  const sel = async (f, a, what) => { const r = await call('edit', Object.assign({ f, slot: 1 }, a || {})); if (!r || !r.ok) throw new Error(T('고르기 실패', 'selection failed') + (r && r.error ? ' (' + r.error + ')' : '')); return r; };
  const del = async () => { const n0 = cnt(); const r = await call('edit', { f: 'del', slot: 1 }); if (!r || !r.ok) throw new Error(T('지우기 실패', 'remove failed')); meshNow(r); return { before: n0, after: cnt(), removed: n0 - cnt(), undo: r.undo }; };
  if (['plane', 'block', 'flatten', 'align', 'move'].includes(sub)) return planeCmd(o, sub);
  if (sub === 'info') {
    const h = m.nt ? await call('holes', { slot: 1 }) : null; const L = h && h.ok ? h.list.filter(q => !q.border) : [];
    return { text: JSON.stringify({ scan: cname(SCC), triangles: m.nt, points: m.nv, size_mm: [0, 1, 2].map(k => r2(m.hi[k] - m.lo[k])), lo: m.lo.map(r2), hi: m.hi.map(r2), holes: L.length, outer_borders: h && h.ok ? h.list.length - L.length : null, edited: !!CMDQ.dirty }) };
  }
  if (sub === 'holes') { if (!m.nt) throw new Error(T('점구름에는 구멍이 없습니다', 'A point cloud has no holes'));
    const h = await call('holes', { slot: 1 }); const L = (h && h.list || []).filter(q => !q.border);
    return { text: JSON.stringify(L.slice(0, 80).map(q => ({ id: q.id, size: r2(q.diam), rect: q.rect.map(r2), c: q.c.map(r2), n: q.n.map(v => r3(v)), area: r2(q.area) }))) }; }
  if (sub === 'fill') { if (!m.nt) throw new Error(T('점구름은 메울 수 없습니다', 'Cannot fill a point cloud'));
    const id = o.pos.slice(2).find(p => /^\d+$/.test(p)); await call('holes', { slot: 1 });
    busy(true, T('구멍 메우는 중…', 'Filling holes…')); await tick();
    try { const mode = Math.max(0, ['auto', 'flat', 'curved', 'smooth'].indexOf(String(o.kv.mode || 'auto'))); const r = await call('fill', { slot: 1, which: id == null ? -1 : +id, mode, maxd: id == null ? kvn(o, ['max', 'maxd'], 15) : 0 });
      if (!r || !r.ok) return { text: T('메울 구멍이 없습니다', 'No holes to fill') }; meshNow(r);
      return { text: JSON.stringify({ filled: r.n, added_faces: r.added, modes: r.modes, triangles: M[1].nt, note: T('scan mesh apply 로 부품에 반영', 'scan mesh apply to update the component') }) }; } finally { busy(false); } }
  if (sub === 'clean') {
    const diag = Math.hypot(m.hi[0] - m.lo[0], m.hi[1] - m.lo[1], m.hi[2] - m.lo[2]);
    busy(true, T('튄 조각 찾는 중…', 'Finding stray pieces…')); await tick();
    try { const q = await sel('small', { ratio: Math.max(0.0001, kvn(o, ['ratio'], 5) / 100), r: kvn(o, ['r'], 3 * diag / Math.sqrt(Math.max(1, m.nv))), k: kvn(o, ['k'], 3), mode: 0 });
      if (!q.n) return { text: T('튄 조각이 없습니다', 'No stray pieces') }; const d = await del(); return { text: JSON.stringify(Object.assign({ pieces: q.pieces, picked_pieces: q.picked, unit }, d)) }; } finally { busy(false); } }
  if (sub === 'box' || sub === 'sphere' || sub === 'keep') {
    let q;
    if (sub === 'sphere') { const c = vec(o.pos[2], 3, 'center'); q = await sel('sphere', { c, r: kvn(o, ['r', 'radius'], 5), mode: 0 }); }
    else { const a = vec(o.pos[2] || o.kv.from, 3, 'from'), b = vec(o.pos[3] || o.kv.to, 3, 'to'); const c = [0, 1, 2].map(k => (a[k] + b[k]) / 2), hh = [0, 1, 2].map(k => Math.abs(b[k] - a[k]) / 2);
      q = await call('obox', { slot: 1, c, ax: [1, 0, 0], ay: [0, 1, 0], h: hh, mode: 0 }); if (!q || !q.ok) throw new Error(T('고르기 실패', 'selection failed'));
      if (sub === 'keep') q = await sel('invert'); }
    if (!q.n) return { text: T('그 안에 고른 것이 없습니다 (좌표는 스캔 파일 원래 좌표 — scan mesh info 의 lo·hi 참고)', 'Nothing inside (coordinates are the scan file’s own — see lo/hi in scan mesh info)') };
    if (has(o, 'select')) return { text: JSON.stringify({ selected: q.n, unit }) };
    return { text: JSON.stringify(Object.assign({ unit }, await del())) };
  }
  if (sub === 'rect') {
    const h = await call('holes', { slot: 1 }); const hl = h && h.list && h.list[kvn(o, ['id'], -1)]; if (!hl) throw new Error(T('id: 구멍 번호(scan mesh holes)를 쓰십시오', 'id: give a hole number (scan mesh holes)'));
    const w = kvn(o, ['w'], hl.rect[0]), hh = kvn(o, ['h'], hl.rect[1]);
    const f = await call('fill', { slot: 1, which: hl.id, mode: 1, maxd: 0 }); if (f && f.ok) meshNow(f);
    const r = await call('rectcut', { slot: 1, c: hl.rc, n: hl.n, ax: hl.rax, w, h: hh, dep: kvn(o, ['depth'], 2) }); if (!r || !r.ok) throw new Error(T('자를 면이 없습니다', 'Nothing to cut'));
    meshNow(r); return { text: JSON.stringify({ rect_mm: [r2(w), r2(hh)], removed: r.n }) };
  }
  if (sub === 'flat') { const p = await call('selplane', { slot: 1 }); const r = await call('flatten', { slot: 1 }); if (!r || !r.ok) throw new Error(T('먼저 scan mesh box … select 로 펼 곳을 고르십시오', 'Select the area first with scan mesh box … select'));
    meshNow(r); return { text: JSON.stringify({ flattened_vertices: r.n, rms_before: p && p.ok ? r3(p.rms) : null }) }; }
  if (sub === 'undo') { const r = await call('edit', { f: 'undo', slot: 1 }); if (!r || !r.ok) return { text: T('되돌릴 것이 없습니다', 'Nothing to undo') }; meshNow(r); while (PLNX.length && PLNX[PLNX.length - 1].undo > r.undo) movePlanes(x34inv(PLNX.pop().x)); return { text: JSON.stringify({ count: cnt(), unit, undo_left: r.undo }) }; }
  if (sub === 'apply') { const c = compOf(SCC); if (!c) throw new Error('scan');
    SW.send({ t: 'scan', op: 'replace', comp: SCC, name: stemOf() + '.ply', b64: b64u8(plyOf(M[1])) }); M[1].u8 = plyOf(M[1]); CMDQ.dirty = false;
    return { text: T(`부품 ${c.name} 에 반영 (${cnt().toLocaleString()} ${unit}) — 원본 파일은 그대로, Save 하면 Product 에 저장`, `Applied to ${c.name} (${cnt().toLocaleString()} ${unit}) — the original file is untouched; Save keeps it in the Product`) }; }
  if (sub === 'new') { const nm = String(o.pos[2] || o.kv.name || stemOf() + '_mesh').replace(/\.(stl|ply|obj)$/i, '') + '.ply';
    const got = await insertAsComp(nm, plyOf(M[1])); return { text: T(`새 부품 ${got} (${cnt().toLocaleString()} ${unit}, 스캔에서 만든 메쉬)`, `New component ${got} (${cnt().toLocaleString()} ${unit}, mesh made from the scan)`) }; }
  if (sub === 'reduce') { if (!m.nt) throw new Error(T('점구름은 줄일 수 없습니다 — 메쉬(STL·Fused.ply)를 쓰십시오', 'Cannot reduce a point cloud — use a mesh'));
    const target = Math.max(100, Math.round(kvn(o, ['faces', 'target', 'n'], 200000)));
    busy(true, T('메쉬 줄이는 중…', 'Reducing mesh…')); await tick();
    try { const r = await call('dec', { slot: 1, target }); if (!r || !r.ok) throw new Error(T('줄이기 실패', 'reduce failed'));
      const nm = String(o.kv.name || stemOf() + '_' + (target >= 1000 ? Math.round(target / 1000) + 'k' : target)) + '.ply';
      const got = await insertAsComp(nm, pjPly2(r.pos, r.idx, r.nv, r.nt));
      return { text: JSON.stringify({ new_component: got, triangles: r.nt, from: m.nt, cell_mm: r3(r.cell), note: T('스캔에서 만든 새 메쉬 (원본 부품은 그대로)', 'new mesh made from the scan (original kept)') }) }; } finally { busy(false); } }
  if (sub === 'save') { const k = String(o.pos[2] || 'stl').toLowerCase(); const nm = stemOf() + '_edit';
    if (k === 'ply' || !M[1].nt) { dl(nm + '.ply', 'application/octet-stream', plyOf(M[1])); return { text: T('내려받기: ', 'Download: ') + nm + '.ply' }; }
    dl(nm + '.stl', 'model/stl', stlOf2(M[1].pos, M[1].idx, M[1].nt)); return { text: T('내려받기: ', 'Download: ') + nm + '.stl' }; }
  throw new Error(T('scan mesh 다음에: info | holes | fill | clean | box | sphere | keep | rect | flat | plane | block | flatten | align | move | undo | apply | new | reduce | save', 'after scan mesh: info | holes | fill | clean | box | sphere | keep | rect | flat | undo | apply | new | reduce | save'));
}
function pjPly2(pos, idx, nv, nt) { return plyOf({ pos, idx, nv, nt }); }
function standaloneGuard() {
  // 12/31: 따로 연 STL(Part 문서)에서 scan·mesh 글 명령을 치면 빈 Product2 를 새로 만들고 「스캔 부품이 없습니다」 로 끝났음 → 무엇을 할지 먼저 알림
    const st0 = window.SW && SW.state ? SW.state() : null, a0 = st0 && st0.ext && st0.ext.asm;
    if (a0 && a0.kind !== 'prod' && !a0.parent) { const D0 = st0.docs || [], K0 = st0.docKinds || [], nm = (typeof st0.active === 'number' ? D0[st0.active] : st0.active) || 'Part'; const prods = D0.filter((d, i) => K0[i] === 'prod');
      throw new Error(prods.length ? T(`지금 문서 「${nm}」 는 따로 연 Part 입니다 — 스캔은 Product 안에서: doc ${prods[0]} → asm insert ${nm} → scan …`, `"${nm}" is a stand-alone Part — scans work inside a Product: doc ${prods[0]} → asm insert ${nm} → scan …`) : T(`지금 문서 「${nm}」 는 따로 연 Part 입니다 — new product → asm insert ${nm} → scan …`, `"${nm}" is a stand-alone Part — new product → asm insert ${nm} → scan …`)); }
}
async function cmd(o) {
  o = o || {}; o.pos = o.pos || []; o.kv = o.kv || {};
  const sub = String(o.pos[0] || 'help').toLowerCase();
  if (sub === 'help' || sub === '?') return { text: HELP() };
  if (sub !== 'state') standaloneGuard();
  if (sub === 'state') { onEngineState(false); const v = DEV ? verdict() : null;
    return { text: JSON.stringify({ reference: cname(RC), scan: cname(SCC), ref_mesh: M[0] && { triangles: M[0].nt }, scan_mesh: M[1] && { triangles: M[1].nt, points: M[1].nv, edited: !!CMDQ.dirty }, align: alignJson(), scan_move: M[1] ? moveText() : null, deviation_mm: devText(), verdict: v && !v.none ? { pass: v.pass, abs_mean: r3(v.absMean), tol_mean: v.tolMean, band: v.tolBand, in_band_pct: r2(v.inBand) } : null, range: { min: G.min, max: G.max, steps: G.steps } }) }; }
  if (sub === 'roles') { if (!inScan()) scanOn(); onEngineState(false);
    return { text: CMP.map(c => `${c.id === RC ? '[기준/ref] ' : c.id === SCC ? '[스캔/scan] ' : ''}${c.name} — ${baseName(c.src) || '-'} · ${(c.nt || 0).toLocaleString()} tri${c.vis === false ? ' · hidden' : ''}`).join('\n') || T('Product 안에 부품이 없습니다', 'No components in the Product') }; }
  if (sub === 'ref' || sub === 'use') { if (!inScan()) scanOn(); const c = compByName(o.pos.slice(1).join(' ')); if (!c) throw new Error(T('부품 이름을 쓰십시오 — scan roles', 'Give a component name — scan roles')); await setRole(sub === 'ref' ? 'ref' : 'scan', c.id); return { text: T('기준: ', 'reference: ') + (cname(RC) || '-') + ' · ' + T('스캔: ', 'scan: ') + (cname(SCC) || '-') }; }
  if (sub === 'swap') { await swapRoles(); return { text: T('기준: ', 'reference: ') + (cname(RC) || '-') + ' · ' + T('스캔: ', 'scan: ') + (cname(SCC) || '-') }; }
  if (sub === 'insert') { if (!inScan()) scanOn();
    const f = window.SW && SW.pickFile ? await SW.pickFile(SCAN_ACCEPT) : null; if (!f) return { text: T('파일을 고르지 않았습니다', 'No file picked') };
    const before = new Set(CMP.map(c => c.id)); SW.send({ t: 'file', op: 'component', name: f.name, b64: b64u8(f.u8) });
    for (let i = 0; i < 100; i++) { await new Promise(r => setTimeout(r, 100)); onEngineState(false); if (CMP.some(c => !before.has(c.id))) break; }
    return { text: T('부품 넣음: ', 'Inserted: ') + f.name }; }
  if (sub === 'align') {
    const how = String(o.pos[1] || 'auto').toLowerCase();
    if (how === 'undo') { await undoX(); return { text: JSON.stringify({ undone: true, move: moveText() }) }; }
    await ensureBoth();
    if (how === 'reset') { await resetX(); return { text: JSON.stringify({ reset: true }) }; }
    if (how === 'auto') { XLAST = null; const ok = await autoAlign(); if (!ok) throw new Error(T('자동 정렬 실패 — scan align pairs 로 점 쌍 3개 이상을 주십시오', 'Auto alignment failed — give 3+ point pairs with scan align pairs')); }
    else if (how === 'rough') { await doRough(); }
    else if (how === 'feature') { const r = await doFeature(has(o, 'lock')); if (!r) throw new Error(T('평면 특징 맞춤 실패 — 큰 평면이 둘 이상 보여야 합니다', 'Plane-feature alignment failed — needs two or more large planes')); }
    else if (how === 'best') { if (o.kv.iters != null) G.icpIt = kvn(o, ['iters'], 50); if (o.kv.samples != null) G.icpN = kvn(o, ['samples'], 30000); if (o.kv.keep != null) G.icpKeep = kvn(o, ['keep'], 90); if (o.kv.maxd != null) G.icpMax = kvn(o, ['maxd'], 0); await doBest(); }
    else if (how === 'move') { const t = vec(o.pos[2] || '0,0,0', 3, 'dx,dy,dz'), rr = o.pos[3] ? vec(o.pos[3], 3, 'rx,ry,rz') : [0, 0, 0]; await moveBy(t, rr); }
    else if (how === 'pairs') { const L = o.pos.slice(2).map(s => { const m2 = /^s?:?(-?[\d.]+,-?[\d.]+,-?[\d.]+)>r?:?(-?[\d.]+,-?[\d.]+,-?[\d.]+)$/i.exec(s); if (!m2) throw new Error(T('pairs: 스캔점>기준점 꼴로 (예 10,0,5>12,1,5)', 'pairs: scanpoint>refpoint (e.g. 10,0,5>12,1,5)')); return { scan: m2[1].split(',').map(Number), ref: m2[2].split(',').map(Number) }; });
      if (L.length < 3) throw new Error(T('점 쌍이 3개 이상 있어야 합니다', 'At least 3 point pairs are needed')); await window.SWScan.pairs(L); }
    else throw new Error(T('scan align 다음에: auto | rough | feature | best | move | pairs | undo | reset', 'after scan align: auto | rough | feature | best | move | pairs | undo | reset'));
    if (!aligned() && how !== 'move') throw new Error(String(($id('msg') || {}).textContent || T('정렬 실패', 'alignment failed')));
    return { text: JSON.stringify({ reference: cname(RC), scan: cname(SCC), align: alignJson(), scan_move: moveText(), note: DEV ? T('편차를 다시 쟀습니다', 'deviation recomputed') : T('다음: scan dev', 'next: scan dev') }) };
  }
  if (sub === 'dev' || sub === 'deviation') {
    await ensureBoth();
    if (!aligned()) await autoAlign();
    if (o.kv.maxd != null) { G.maxd = Math.max(0, kvn(o, ['maxd'], 0)); saveLS(); }
    BARVIS = true; DEVVIS = 1; await computeDev(true);
    if (!DEVST) throw new Error(T('편차 계산 실패', 'Deviation failed'));
    if (o.kv.min != null || o.kv.max != null || o.kv.steps != null) await window.SWScan.range(kvn(o, ['min'], G.min), kvn(o, ['max'], G.max), { steps: o.kv.steps != null ? kvn(o, ['steps'], 0) : undefined });
    return { text: JSON.stringify({ reference: cname(RC), scan: cname(SCC), align: alignJson(), deviation_mm: devText(), color_range: { min: G.min, max: G.max, steps: G.steps }, note: T('+ = 스캔이 설계보다 바깥(살 붙음), − = 안쪽(살 빠짐)', '+ = scan outside the design (extra material), − = inside (missing)') }) };
  }
  if (sub === 'probe') { await ensureBoth(); const p = vec(o.pos[1], 3, 'x,y,z'); const r = await call('pdev', { p }); return { text: JSON.stringify({ at: p, deviation_mm: r3(r.d), nearest_on_reference: (r.q || []).map(r3) }) }; }
  if (sub === 'inspect' || sub === 'verdict') { if (o.kv.mean != null || o.kv.band != null) window.SWScan.tol(o.kv.mean != null ? kvn(o, ['mean'], G.tolMean) : null, o.kv.band != null ? kvn(o, ['band'], G.tolBand) : null);
    if (!DEV) { await ensureBoth(); if (!aligned()) await autoAlign(); await computeDev(true); }
    const v = verdict(); if (v.none) throw new Error(T('편차가 없습니다 — scan dev', 'No deviation — scan dev'));
    return { text: JSON.stringify({ pass: v.pass, rule: T(`|편차| 평균 ≤ ${v.tolMean} mm`, `mean |dev| ≤ ${v.tolMean} mm`), abs_mean: r3(v.absMean), in_band_pct: r2(v.inBand), band_mm: v.tolBand, mean: r3(v.mean), rms: r3(v.rms), max: r3(v.max), min: r3(v.min), p95_abs: r3(v.p95), p99_abs: r3(v.p99), points: v.n }) }; }
  if (sub === 'report') { if (!DEV) throw new Error(T('먼저 scan dev', 'Run scan dev first')); saveReport(); return { text: T('보고서 CSV 내려받기', 'Report CSV downloaded') }; }
  if (sub === 'png') { if (!DEV) throw new Error(T('먼저 scan dev', 'Run scan dev first')); savePng(); return { text: T('검사 그림 PNG 내려받기', 'Inspection PNG downloaded') }; }
  if (sub === 'export') { if (!M[1]) throw new Error(T('스캔이 없습니다', 'No scan')); exportScan(); return { text: T('정렬된 스캔(기준 좌표) 내려받기', 'Aligned scan (reference coordinates) downloaded') }; }
  if (sub === 'mesh') return meshCmd(o);
  if (sub === 'planes') { await ensureScan(o.kv.scan); busy(true, T('평면 찾는 중…', 'Finding planes…')); await tick();
    try { const r = await call('planes', { slot: 1, frac: kvn(o, ['frac'], 0), want: kvn(o, ['want'], 600000) }); const L = (r && r.list) || []; CMDQ.planes = L;
      return { text: JSON.stringify(L.map(p => ({ id: p.id, plane: p.plane.map((v, k) => +v.toFixed(k < 3 ? 4 : 2)), share_pct: +(p.frac * 100).toFixed(1), rms_mm: r2(p.rms), lo: p.lo.map(Math.round), hi: p.hi.map(Math.round) }))) }; } finally { busy(false); } }
  if (sub === 'solid') { await ensureScan(o.kv.scan);
    const raw = String(o.raw || '').replace(/^\s*\S+\s+\S+\s*/, ''); let q; try { q = JSON.parse(raw || '{}'); } catch (e) { throw new Error(T('scan solid 뒤에 JSON {"planes":[…]} 을 쓰십시오', 'Write JSON {"planes":[…]} after scan solid')); }
    if (!q.planes && CMDQ.planes) q.planes = CMDQ.planes.map(p => p.plane);
    const pv = x => (Array.isArray(x) ? x.map(Number) : String(x).split(',').map(Number));
    const planes = (q.planes || []).map(pv).filter(a => a.length >= 4); if (planes.length < 4) throw new Error(T('평면이 4개 이상 있어야 합니다 (scan planes 로 찾기)', 'Needs 4+ planes (find them with scan planes)'));
    const pockets = (q.pockets || []).map(k => ({ face: +k.face, hint: pv(k.hint), rect: pv(k.rect), depth: +k.depth, taper: +k.taper || 0, rim: +k.rim || 0, floor: +k.floor || 0, rc_top: +k.rc_top || 0, rc_bot: +k.rc_bot || 0 }));
    const base = (q.base || []).map(pv), rounds = (Array.isArray(q.rounds) ? q.rounds : []).map(pv).map(r => [r[0], r[1], r[2], r[3], r[4] || 0]);
    busy(true, T('새 입체 그리는 중…', 'Building solid…')); await tick();
    let r; try { r = await call('solid2', { planes, pockets, base, rounds, fillet: +q.fillet || 0 }); } finally { busy(false); }
    if (!r || !r.ok) throw new Error(T('입체를 만들지 못했습니다 — 평면 목록을 확인하십시오', 'Could not build the solid — check the plane list'));
    const nm = String(q.name || stemOf() + '_solid').replace(/\.(stl|ply|obj)$/i, '') + '.ply';
    const got = await insertAsComp(nm, plyOf({ pos: r.pos, idx: r.idx, nv: r.nv, nt: r.nt }));
    return { text: JSON.stringify({ new_component: got, made_from: T('스캔 평면에서 만든 입체 (설계 파일 아님)', 'solid built from scan planes (not the design file)'), triangles: r.nt, closed: !r.open, open_edges: r.open, volume_L: r3(r.liters), check: { multi_edges: r.multi, folded: r.fold, self_cut: r.cut } }) }; }
  throw new Error(T('scan 다음에: help | state | roles | ref | use | swap | insert | align | dev | probe | inspect | report | png | export | mesh | planes | solid', 'after scan: help | state | roles | ref | use | swap | insert | align | dev | probe | inspect | report | png | export | mesh | planes | solid'));
}
if (window.SWScan) SWScan.cmd = cmd;
/* 12/16 대표님 "절점 몇 개 잡아 평면 → 그 평면 기준으로 메쉬 위/아래(또는 블록 안)를 맞춰라, 면 기준 이동·정렬도 메쉬 쪽에서, 모두 글 명령으로".
   평면·블록은 스캔 파일 원래 좌표(frame:ref 면 기준 부품 좌표로 받아 바꿈). 계산은 devcalc Rust(dc_plane_pts·dc_flat_to_plane·dc_xform_mesh). */
const PLN = {}, BLK = {}, PLNX = [];
const movePlanes = x => { for (const k of Object.keys(PLN)) { const p = PLN[k]; PLN[k] = Object.assign({}, p, { c: xp(x, p.c), n: nrm3(xr(x, p.n)) }); } };
const m33 = (a, b) => [0, 1, 2].map(i => [0, 1, 2].map(j => a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]));
const rotAA = (ax, th) => { const [x, y, z] = nrm3(ax), c = Math.cos(th), s = Math.sin(th), C = 1 - c; return [[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]; };
const rotEul = r => { const d = Math.PI / 180; return m33(rotAA([0, 0, 1], r[2] * d), m33(rotAA([0, 1, 0], r[1] * d), rotAA([1, 0, 0], r[0] * d))); };
const rotTo = (a, b) => { a = nrm3(a); b = nrm3(b); const c = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])); let ax = cross3(a, b);
  if (Math.hypot(...ax) < 1e-9) { if (c > 0) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; ax = Math.abs(a[0]) < 0.9 ? cross3(a, [1, 0, 0]) : cross3(a, [0, 1, 0]); } return rotAA(ax, Math.acos(c)); };
/* 점 p 둘레로 R 돌리고 t 옮기는 3×4 */
const xRT = (R, t, p) => { const q = p || [0, 0, 0]; const Rq = [0, 1, 2].map(i => R[i][0] * q[0] + R[i][1] * q[1] + R[i][2] * q[2]); return [R[0][0], R[0][1], R[0][2], q[0] - Rq[0] + t[0], R[1][0], R[1][1], R[1][2], q[1] - Rq[1] + t[1], R[2][0], R[2][1], R[2][2], q[2] - Rq[2] + t[2]]; };
const xr = (x, v) => [x[0] * v[0] + x[1] * v[1] + x[2] * v[2], x[4] * v[0] + x[5] * v[1] + x[6] * v[2], x[8] * v[0] + x[9] * v[1] + x[10] * v[2]];
/* 기준 부품 좌표 → 스캔 파일 좌표 (X 는 스캔→기준) */
const refToScan = p => { const d = [p[0] - X[3], p[1] - X[7], p[2] - X[11]]; return [X[0] * d[0] + X[4] * d[1] + X[8] * d[2], X[1] * d[0] + X[5] * d[1] + X[9] * d[2], X[2] * d[0] + X[6] * d[1] + X[10] * d[2]]; };
const isRef = o => /^ref/i.test(String(o.kv.frame || ''));
const P3 = (o, p) => (isRef(o) ? refToScan(p) : p);
const STD = { xy: [0, 0, 1], xz: [0, 1, 0], yz: [1, 0, 0] };
const planeJson = (k, p) => ({ plane: k, c: p.c.map(r3), n: p.n.map(v => r3(v)), from: p.from, rms_mm: p.rms != null ? r3(p.rms) : undefined, max_mm: p.max != null ? r3(p.max) : undefined, frame: 'scan', above: T('법선 n 쪽', 'the side n points to') });
/* 평면 이름 또는 xy·xz·yz(at: 값) */
function planeBy(o, nm, what) {
  const s = String(nm || '').trim(); if (!s) throw new Error(T(`${what}: 평면 이름(mesh plane 으로 만든 것) 또는 xy·xz·yz`, `${what}: a plane name (made with mesh plane) or xy/xz/yz`));
  const k = s.toLowerCase(); if (STD[k]) { const n = STD[k], a = kvn(o, ['at', 'offset'], 0); return { c: n.map(v => v * a), n: n.slice(), from: k }; }
  const p = PLN[s] || PLN[Object.keys(PLN).find(q => q.toLowerCase() === k)]; if (!p) throw new Error(T(`평면 "${s}" 이 없습니다 — mesh plane 으로 보십시오`, `No plane "${s}" — list with mesh plane`)); return p;
}
function blockBy(o) {
  if (o.kv.block) { const b = BLK[o.kv.block] || BLK[Object.keys(BLK).find(q => q.toLowerCase() === String(o.kv.block).toLowerCase())]; if (!b) throw new Error(T(`블록 "${o.kv.block}" 이 없습니다 — mesh block 으로 보십시오`, `No block "${o.kv.block}" — list with mesh block`)); return b; }
  if (o.kv.box) { const a = vec(o.kv.box, 6, 'box'); const p = P3(o, a.slice(0, 3)), q = P3(o, a.slice(3, 6)); return { lo: [0, 1, 2].map(k => Math.min(p[k], q[k])), hi: [0, 1, 2].map(k => Math.max(p[k], q[k])) }; }
  return null;
}
const inB = (b, p) => p[0] >= b.lo[0] && p[0] <= b.hi[0] && p[1] >= b.lo[1] && p[1] <= b.hi[1] && p[2] >= b.lo[2] && p[2] <= b.hi[2];
async function planeCmd(o, sub) {
  const m = M[1], args = o.pos.slice(2);
  if (sub === 'plane') {
    const nm = args[0]; if (!nm) return { text: JSON.stringify(Object.keys(PLN).length ? Object.keys(PLN).map(k => planeJson(k, PLN[k])) : T('평면 없음 — mesh plane P1 x,y,z x,y,z x,y,z | nodes:12,55,90 | box:x0,y0,z0,x1,y1,z1 | block:B1 | c:x,y,z n:nx,ny,nz | xy at:0', 'no planes — mesh plane P1 x,y,z x,y,z x,y,z | nodes:… | box:… | block:B1 | c:… n:… | xy at:0')) };
    if (/^(del|delete|remove)$/i.test(args[1] || '')) { delete PLN[nm]; return { text: T(`평면 ${nm} 지움`, `Plane ${nm} removed`) }; }
    let pts = [], from, p;
    const tri = args.slice(1).filter(a => /^-?[\d.]+(e-?\d+)?,-?[\d.]+(e-?\d+)?,-?[\d.]+(e-?\d+)?$/i.test(a)).map(a => P3(o, vec(a, 3, 'x,y,z')));
    if (o.kv.c && o.kv.n) { p = { c: P3(o, vec(o.kv.c, 3, 'c')), n: nrm3(isRef(o) ? (() => { const v = vec(o.kv.n, 3, 'n'); return [X[0] * v[0] + X[4] * v[1] + X[8] * v[2], X[1] * v[0] + X[5] * v[1] + X[9] * v[2], X[2] * v[0] + X[6] * v[1] + X[10] * v[2]]; })() : vec(o.kv.n, 3, 'n')), from: 'c,n' }; }
    else if (STD[String(args[1] || '').toLowerCase()]) { p = planeBy(o, args[1], 'plane'); }
    else {
      if (tri.length) { pts = tri; from = 'points'; }
      else if (o.kv.nodes || o.kv.node || o.kv.ids) { const ids = String(o.kv.nodes || o.kv.node || o.kv.ids).split(',').map(Number).filter(v => Number.isInteger(v));
        const bad = ids.filter(i => i < 0 || i >= m.nv); if (bad.length) throw new Error(T(`없는 절점 번호 ${bad.join(',')} (0~${m.nv - 1})`, `No node ${bad.join(',')} (0..${m.nv - 1})`));
        pts = ids.map(i => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]); from = 'nodes'; }
      else { const b = blockBy(o); if (!b) throw new Error(T('평면 만들 점: x,y,z 를 3개 이상, 또는 nodes:번호,… / box:x0,y0,z0,x1,y1,z1 / block:B1 / c:… n:… / xy at:0', 'plane points: ≥3 x,y,z, or nodes:… / box:… / block:B1 / c:… n:… / xy at:0'));
        const L = []; for (let i = 0; i < m.nv; i++) { const q = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]; if (inB(b, q)) L.push(q); }
        const st = Math.max(1, Math.ceil(L.length / 1200)); for (let i = 0; i < L.length; i += st) pts.push(L[i]); from = 'box'; if (o.kv.block) from = 'block ' + o.kv.block; }
      if (pts.length < 3) throw new Error(T(`점이 ${pts.length}개뿐입니다 — 3개 이상 필요`, `Only ${pts.length} points — need ≥3`));
      const r = await call('pfit', { pts }); if (!r || !r.ok) throw new Error(T('점들이 한 줄 위에 있어 평면을 정할 수 없습니다', 'The points are on one line — no plane'));
      p = { c: r.c, n: nrm3(r.n), rms: r.rms, max: r.max, from, npts: pts.length };
      /* 위쪽 방향: 점을 3개 이상 직접 주면 오른손(1→2→3), 아니면 가장 큰 성분이 + */
      let ref = null; if (from !== 'box' && !String(from).startsWith('block') && pts.length >= 3) ref = cross3(sub3(pts[1], pts[0]), sub3(pts[2], pts[0]));
      if (!ref || Math.hypot(...ref) < 1e-12) { const i = [0, 1, 2].sort((a, b) => Math.abs(p.n[b]) - Math.abs(p.n[a]))[0]; ref = [0, 0, 0]; ref[i] = 1; }
      if (p.n[0] * ref[0] + p.n[1] * ref[1] + p.n[2] * ref[2] < 0) p.n = p.n.map(v => -v);
    }
    if (has(o, 'flip')) p.n = p.n.map(v => -v);
    PLN[nm] = p; return { text: JSON.stringify(Object.assign(planeJson(nm, p), { points: p.npts })) };
  }
  if (sub === 'block') {
    const nm = args[0]; if (!nm) return { text: JSON.stringify(Object.keys(BLK).length ? Object.keys(BLK).map(k => ({ block: k, lo: BLK[k].lo.map(r3), hi: BLK[k].hi.map(r3) })) : T('블록 없음 — mesh block B1 x0,y0,z0 x1,y1,z1', 'no blocks — mesh block B1 x0,y0,z0 x1,y1,z1')) };
    if (/^(del|delete|remove)$/i.test(args[1] || '')) { delete BLK[nm]; return { text: T(`블록 ${nm} 지움`, `Block ${nm} removed`) }; }
    const a = P3(o, vec(args[1] || o.kv.from, 3, 'x0,y0,z0')), b = P3(o, vec(args[2] || o.kv.to, 3, 'x1,y1,z1'));
    const B = { lo: [0, 1, 2].map(k => Math.min(a[k], b[k])), hi: [0, 1, 2].map(k => Math.max(a[k], b[k])) }; BLK[nm] = B;
    let n = 0; for (let i = 0; i < m.nv; i++) if (inB(B, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]])) n++;
    return { text: JSON.stringify({ block: nm, lo: B.lo.map(r3), hi: B.hi.map(r3), nodes_inside: n, frame: 'scan' }) };
  }
  if (sub === 'flatten') {
    const p = planeBy(o, args[0], 'flatten'); const side = String(o.kv.side || args.find(a => /^(above|below|both|up|down)$/i.test(a)) || 'both').toLowerCase();
    const b = blockBy(o); let mode = side === 'above' || side === 'up' ? 1 : side === 'below' || side === 'down' ? 2 : 3; if (b) mode |= 4;
    const band = kvn(o, ['band', 'tol', 'within'], 0);
    if (!b && !band && !has(o, 'all')) throw new Error(T('맞출 범위를 정하십시오: band:2 (평면에서 2 mm 안) 또는 block:B1 / box:… — 메쉬 전체를 펴려면 all', 'Limit it: band:2 (within 2 mm of the plane) or block:B1 / box:… — use all to flatten the whole side'));
    busy(true, T('평면에 맞추는 중…', 'Fitting to plane…')); await tick();
    try { const r = await call('flatp', { slot: 1, c: p.c, n: p.n, lo: b ? b.lo : null, hi: b ? b.hi : null, mode, band });
      if (!r || !r.ok || !r.n) return { text: T('그 범위에 옮길 절점이 없습니다', 'No nodes in that range') };
      meshNow(r); return { text: JSON.stringify({ plane: args[0], side: (mode & 3) === 3 ? 'both' : mode & 1 ? 'above' : 'below', block: b ? { lo: b.lo.map(r3), hi: b.hi.map(r3) } : null, band_mm: band || null, moved_nodes: r.n, max_move_mm: r3(r.max), undo: r.undo, note: T('mesh revert 로 되돌림, mesh apply 로 부품에 반영', 'mesh revert to undo, mesh apply to update the component') }) }; } finally { busy(false); }
  }
  if (sub === 'align' || sub === 'move') {
    let x, info;
    if (sub === 'move') {
      const t = vec(args[0] || '0,0,0', 3, 'dx,dy,dz'), rr = args[1] ? vec(args[1], 3, 'rx,ry,rz') : [0, 0, 0];
      const ab = String(o.kv.about || '').toLowerCase(); const about = o.kv.about ? ((STD[ab] || ab === 'origin') ? [0, 0, 0] : PLN[o.kv.about] ? PLN[o.kv.about].c : P3(o, vec(o.kv.about, 3, 'about'))) : [0, 1, 2].map(k => (m.lo[k] + m.hi[k]) / 2);
      x = xRT(rotEul(rr), t, about); info = { moved_mm: t.map(r3), rotated_deg: rr.map(r3), about: about.map(r3) };
    } else {
      const src = planeBy(o, args[0] || o.kv.face || o.kv.plane, 'align'), tgtName = o.kv.to || args[1] || 'xy', tgt = planeBy(o, tgtName, 'to');
      let tn = tgt.n.slice(); if (has(o, 'flip')) tn = tn.map(v => -v);
      const R = rotTo(src.n, tn); const rc = [0, 1, 2].map(i => R[i][0] * src.c[0] + R[i][1] * src.c[1] + R[i][2] * src.c[2]);
      const off = kvn(o, ['offset', 'gap'], 0);
      /* 돌린 뒤 평면 중심을 목표 평면 위(+offset)로: center 면 목표 중심으로, 아니면 법선 방향으로만 */
      let t; if (has(o, 'center')) t = [0, 1, 2].map(k => tgt.c[k] + tn[k] * off - rc[k]);
      else { const d = (rc[0] - tgt.c[0]) * tn[0] + (rc[1] - tgt.c[1]) * tn[1] + (rc[2] - tgt.c[2]) * tn[2] - off; t = tn.map(v => -v * d); }
      x = xRT(R, t, null); info = { plane: args[0] || o.kv.face || o.kv.plane, to: tgtName, offset_mm: off || 0, rotated_deg: r3(Math.acos(Math.max(-1, Math.min(1, src.n[0] * tn[0] + src.n[1] * tn[1] + src.n[2] * tn[2]))) * 180 / Math.PI), moved_mm: t.map(r3) };
    }
    busy(true, T('메쉬 옮기는 중…', 'Moving mesh…')); await tick();
    try { const r = await call('xfm', { slot: 1, x }); if (!r || !r.ok) throw new Error(T('메쉬를 옮기지 못했습니다', 'Could not move the mesh'));
      movePlanes(x); PLNX.push({ undo: r.undo, x });
      meshNow(r); return { text: JSON.stringify(Object.assign(info, { nodes: r.nv, undo: r.undo, x: x.map(r3), note: T('평면도 같이 옮김(블록은 그대로) — mesh revert 로 되돌림, mesh apply 로 부품에 반영', 'planes moved too (blocks stay) — mesh revert to undo, mesh apply to update the component') })) }; } finally { busy(false); }
  }
}
/* 12/16 대표님 "스캔 수정은 MESH 통합 제어(격자 쪽)에서, 어셈블리는 메쉬 사이 이동·얼라인만" — 글 명령 입구 mesh … (aicmd.js def('mesh') 는 FEM 스레드 몫)가
   아래 이름이면 SWScan.meshCmd(o) 로 넘김. o.pos[0] = 하위 명령. scan mesh … 는 옛 이름(별칭)으로 그대로 둠. */
const MESH_SUBS = { scan: 'info', check: 'info', holes: 'holes', fill: 'fill', clean: 'clean', cut: 'box', cutball: 'sphere', keep: 'keep', rect: 'rect', flat: 'flat', revert: 'undo', apply: 'apply', copy: 'new', reduce: 'reduce', export: 'save', planes: 'planes', rebuild: 'solid', plane: 'plane', block: 'block', flatten: 'flatten', align: 'align', move: 'move' };
async function meshEntry(o) {
  o = o || {}; const pos = (o.pos || []).slice(), sub = String(pos[0] || 'scan').toLowerCase(), k = MESH_SUBS[sub];
  if (!k) throw new Error(T('mesh 스캔 수정: ', 'mesh scan repair: ') + Object.keys(MESH_SUBS).join(' | '));
  if (k === 'planes' || k === 'solid') return cmd({ pos: [k].concat(pos.slice(1)), kv: o.kv || {}, raw: o.raw });
  return meshCmd({ pos: ['mesh', k].concat(pos.slice(1)), kv: o.kv || {}, raw: o.raw });
}
if (window.SWScan) { SWScan.meshCmd = meshEntry; SWScan.meshSubs = Object.keys(MESH_SUBS); }
})();
