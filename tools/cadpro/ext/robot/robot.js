/* 스타 CAD 크래프트 — Robot 작업대 (기획서 108, 대표님 12/03 22:47 지시)
   Start > Robot 으로 들어온다. 화면 틀(메뉴·도구 막대·상태줄)은 CAD 것을 그대로 쓰고, 가운데 3D 는 이 파일이 three.js 로 그린다.
   로봇은 파라미터 파일(.Robot_SW = JSON, 기구학·한계·통신·링크 형상 포함)을 불러와 만든다. 기본 4종: models/ 폴더.
   기능 창(관절 조작·좌표 이동·설치와 TCP·간섭·작업 영역·티칭·실시간 연동·통신 프로그램·셀 구성·로봇 고르기)은 도구 아이콘으로 여닫고, 끌어서 옮기며, 여러 개를 함께 열어 둘 수 있다.
   규칙(46번): eval·동적 import 없음, 알림은 say, 글자 판별 없음. three.js 는 처음 들어올 때 cdnjs 에서 script 로 읽는다. */
(() => {
'use strict';
if (typeof WB === 'undefined' || typeof ACT === 'undefined') return;
const BASE = 'ext/robot/', D = Math.PI / 180, LSKEY = 'swcad.robot';
const ko = () => !(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (ko() ? k : e);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $id = id => document.getElementById(id);
const f1 = v => (+v).toFixed(1), f3 = v => (+v).toFixed(3);
const tell = t => { if (typeof say === 'function') say(t); };
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : (d || 0); };
let THREE = null;

/* ───── 작업대·아이콘 등록 ───── */
const ICONS = {
  rb_library: ['로봇·기계 추가 (라이브러리)', 'Add Robot or Machine'], rb_open: ['로봇 파일 열기 (.Robot_SW)', 'Open Robot File'], rb_save: ['로봇 파일 저장 (.Robot_SW)', 'Save Robot File'],
  rb_import_env: ['환경·치구 불러오기 (STP)', 'Import Cell / Fixture (STEP)'], rb_import_tool: ['툴 불러와 끝단에 장착 (STP)', 'Import Tool onto Flange (STEP)'], rb_from_cad: ['지금 CAD 모델 가져오기', 'Bring Current CAD Model'], rb_cell: ['셀 구성 (툴·치구 불러오기·목록)', 'Cell Objects (Tools and Fixtures)'],
  rb_joint: ['로봇 조작 (관절·좌표 이동)', 'Robot Jog (Joints and Pose)'], rb_goto: ['좌표로 이동', 'Move to Pose'], rb_mount: ['설치와 툴 (TCP)', 'Mount and Tool (TCP)'], rb_clear: ['간섭과 여유', 'Clearance'], rb_map: ['작업 영역 지도', 'Workspace Map'], rb_teach: ['티칭 포인트', 'Teaching Points'], rb_pattern: ['표면 패턴 (줄 깔기·윤곽)', 'Surface Pattern'], rb_cellprog: ['통합 제어 (여러 로봇 동시)', 'Cell Program'],
  rb_link: ['실제 로봇 연결 (연동·통신 프로그램)', 'Real Robot (Live Link and Program)'], rb_comm: ['통신 프로그램', 'Communication Program'],
};
WB.rb = { name: 'Robot', icon: 'wb_robot', ins: 'Robot', mode: 'robot', doc: 'RobotCell1.Robot_SW',
  tb: 'rb_library rb_cell | rb_joint rb_clear rb_teach rb_pattern rb_cellprog | rb_link' };   // 26차: 17개 → 8개 (열기·저장은 File 메뉴·Product 저장, 설치·TCP 는 트리 줄, 빈 작업 영역 지도 뺌)
if (typeof TBNAME !== 'undefined') TBNAME.rb = ['Robot', 'Operate', 'Real Robot'];
Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
const WIN_OF = { rb_library: 'lib', rb_cell: 'cell', rb_joint: 'joint', rb_goto: 'goto', rb_mount: 'mount', rb_clear: 'clear', rb_teach: 'teach', rb_pattern: 'pattern', rb_cellprog: 'cellprog', rb_link: 'link', rb_comm: 'comm' };
Object.keys(WIN_OF).forEach(k => { ACT[k] = () => toggleWin(WIN_OF[k]); });
ACT.rb_open = () => openRobotFile(); ACT.rb_save = () => saveRobotFile();
ACT.rb_import_env = () => importFile('world'); ACT.rb_import_tool = () => importFile('flange'); ACT.rb_from_cad = () => (OV ? syncCad(false) : fromCad());
['view_fit_all', 'view_iso', 'view_front', 'view_top', 'view_right'].forEach(k => { const o = ACT[k]; ACT[k] = () => (S.wb === 'rb' ? viewPreset(k) : o && o()); });
const startMenu0 = window.startMenu;
if (typeof startMenu0 === 'function') window.startMenu = () => { const m = startMenu0(), i = m.findIndex(x => x && x.sep); m.splice(i < 0 ? m.length : i, 0, { label: 'Robot', wb: 'rb', icon: 'wb_robot' }); return m; };
const bars0 = window.bars;
let inRb = false;
/* 로봇 켜기·끄기 (대표님 12/15: FEM 처럼 단추로 켜면 트리에 RobotCell 이 보이고, 끄면 숨김) */
let RBON = false; const ovWB = () => RBON && OV_WB.includes(S.wb);
function rbShow(on) { on = !!on; if (on) { RBON = true; try { if (window.SWFem && SWFem.on && SWFem.on()) SWFem.exit(true); } catch (e) { } if (S.wb !== 'rb') setWB('rb'); }
  else { RBON = false; if (S.wb === 'rb') setWB('asm'); else { showSync(); if (view && !(S.wb === 'rb')) view.hidden = true; } } dispatchEvent(new Event('sw-rbon')); }
function syncWB() { const on = S.wb === 'rb'; if (on && !RBON) { RBON = true; setTimeout(() => dispatchEvent(new Event('sw-rbon')), 0); } if (on && !inRb) { inRb = true; enter(); } else if (!on && inRb) { inRb = false; leave(); }
  if (OV && view && started) { showSync(); view.classList.toggle('idle', !on); } }
if (typeof bars0 === 'function') window.bars = () => { bars0(); syncWB(); if (S.wb === 'rb') markBars(); };
function markBars() {
  document.querySelectorAll('.ib').forEach(b => { const n = b.dataset.n; if (!ICONS[n]) return; const w = WIN_OF[n];
    b.classList.toggle('on', !!(w && WINS[w] && WINS[w].open)); b.setAttribute('aria-label', T(ICONS[n][0], ICONS[n][1]));
    b.onpointerenter = e => { if (e.pointerType !== 'mouse') return; const tp = document.querySelector('#tip'); if (!tp) return; const r = b.getBoundingClientRect(); tp.textContent = T(ICONS[n][0], ICONS[n][1]); tp.hidden = false;
      const w2 = tp.offsetWidth; tp.style.left = Math.max(4, Math.min(innerWidth - w2 - 4, r.left - w2 - 6)) + 'px'; tp.style.top = (r.top > innerHeight - 80 ? r.top - 26 : r.top + 6) + 'px'; }; });
  const wl = $id('wblabel'); if (wl) wl.textContent = '[ V5 Classic | Robot ]';
}
const setWB0 = window.setWB;
window.setWB = (k, m) => { setWB0(k, m); syncWB(); };

/* ───── 모양(CSS) ───── */
const css = document.createElement('style');
css.textContent = `
#rbview{position:absolute;inset:0;z-index:5;background:linear-gradient(var(--view-top),var(--view-bot));touch-action:none;overflow:hidden}
#view.rbmode:not(.rbov)>#tree{display:none!important}
#rbview.nocell #rbread,#rbview.nocell #rbpill{display:none}#rbsolo{position:absolute;top:6px;left:50%;transform:translateX(-50%);z-index:6;background:#fff;color:#0f172a;border:1px solid #94a3b8;border-radius:3px;padding:3px 10px;font-size:12.5px;cursor:pointer;white-space:nowrap}#rbsolo b{color:#c2410c;margin-left:8px}#rbview.ov{background:none;pointer-events:none;z-index:1}#rbview.ov canvas{pointer-events:none}#rbview.ov #rbhint{display:none}#rbview.idle #rbread,#rbview.idle #rbpill{display:none}
#tree #rbtree{position:static;max-height:none;overflow:visible;text-shadow:none;font-size:inherit}#tree #rbnode{list-style:none}#tree #rbtree .r.k2{color:inherit}#tree #rbtree .r i{opacity:.8}#tree #rbtree ul{padding-left:18px}#tree #rbtree>ul{padding-left:0}#tree #rbtree li{position:relative}#tree #rbtree li>.r::before{content:"";position:absolute;left:-11px;top:11px;width:9px;border-top:1px solid rgba(255,255,255,.6)}#tree #rbtree .r{cursor:pointer}
#rbview canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#rbtree{position:absolute;left:max(8px,env(safe-area-inset-left,0px));top:8px;color:var(--tree);font-size:13px;text-shadow:0 1px 2px rgba(15,23,42,.6);max-height:calc(100% - 16px);overflow:auto;z-index:2}
#rbtree ul{list-style:none;margin:0;padding:0 0 0 16px}#rbtree>ul{padding-left:2px}
#rbtree .r{display:flex;align-items:center;gap:5px;padding:2px 5px;border-radius:2px;cursor:pointer;white-space:nowrap;min-height:22px}
#rbtree .r:hover{background:rgba(255,255,255,.18)}#rbtree .r.sel{background:rgba(234,88,12,.85);color:#fff}#rbtree .r.hid .tx,#rbnode .r.hid .tx{opacity:.45;font-style:italic}#rbtree .r.k3{color:#fff}#rbtree .r.off{opacity:.8;font-weight:400}#rbtree .r.cut .tx{color:#fed7aa}#rbtree .r i{font-style:normal;opacity:.7;font-size:11.5px;margin-left:4px}#rbtree .tw{width:12px;flex:none;text-align:center;font-size:11px}#rbtree .r.k1{color:var(--tree-body);font-weight:500}#rbtree .r.k2{color:var(--tree-set)}
#rbread{position:absolute;left:8px;bottom:30px;z-index:2;background:rgba(15,23,42,.62);color:#fff;font:12px var(--mono);padding:6px 9px;border-radius:4px;white-space:pre;pointer-events:none;text-align:left}
#rbpill{position:absolute;right:8px;bottom:8px;z-index:2;font-size:12px;font-weight:700;padding:3px 11px;border-radius:11px;color:#fff;background:var(--ok)}
#rbpill.warn{background:var(--warn)}#rbpill.bad{background:var(--cancel)}
#rbhint{position:absolute;left:8px;bottom:8px;z-index:2;color:#fff;font-size:11.5px;opacity:.85;pointer-events:none;text-shadow:0 1px 2px rgba(15,23,42,.6)}
#rbload{position:absolute;inset:0;display:grid;place-items:center;color:#fff;font-size:14px;z-index:3;pointer-events:none}
.rbw{position:fixed;z-index:38;background:var(--chrome);border:2px solid var(--navy);box-shadow:4px 6px 18px rgba(15,23,42,.45);width:min(372px,calc(100vw - 16px));max-height:calc(100% - 70px);display:flex;flex-direction:column;font-size:13px}
.rbw.wide{width:min(520px,calc(100vw - 16px))}
.rbw .db{padding:8px}
.rbw .jr{display:grid;grid-template-columns:26px 1fr 74px;gap:6px;align-items:center;margin-top:4px}
.rbw .jr b{font:600 12px var(--mono)}.rbw .jr input[type=range]{width:100%;min-width:0;accent-color:var(--navy)}
.rbw .jr input[type=number],.rbw .g input,.rbw .g select,.rbw textarea,.rbw .one{border:1px solid var(--field-line);background:var(--field);color:var(--ink);padding:3px 5px;font:inherit;min-width:0;width:100%}
.rbw .lim{grid-column:2/4;font-size:11px;color:var(--ink-2);margin-top:-3px}
.rbw .g{display:grid;gap:5px 6px;margin-top:5px}.rbw .g3{grid-template-columns:repeat(3,1fr)}.rbw .g4{grid-template-columns:repeat(4,1fr)}.rbw .g6{grid-template-columns:repeat(6,1fr)}.rbw .g2{grid-template-columns:1fr 1fr}
.rbw .g label{display:block;font-size:11px;color:var(--ink-2)}
.rbw .bs{display:flex;flex-wrap:wrap;gap:5px;margin-top:8px}
.rbw .bs button,.rbw .mini{border:1px solid var(--field-line);background:#fff;padding:3px 10px;cursor:pointer;min-height:26px}
.rbw .bs button:hover,.rbw .mini:hover{background:var(--hover)}.rbw .bs button.pri{background:var(--navy);color:#fff;border-color:var(--navy)}
.rbw .bs button.stop{border-color:var(--cancel);color:var(--cancel);font-weight:700}
.rbw .note{font-size:11.5px;color:var(--ink-2);margin-top:6px;line-height:1.45}
.rbw .msg{font-size:12px;margin-top:6px;min-height:16px;color:var(--ok)}.rbw .msg.bad{color:var(--cancel)}
.rbw table{border-collapse:collapse;width:100%;font-size:12px;background:#fff;margin-top:4px}
.rbw th,.rbw td{border:1px solid var(--line);padding:3px 5px;text-align:left}.rbw th{background:var(--chrome-2);font-weight:500}
.rbw td.n{font-family:var(--mono);text-align:right;white-space:nowrap}
.rbw textarea{font:11.5px var(--mono);height:150px;resize:vertical;white-space:pre;margin-top:6px}
.rbw .log{font:11.5px var(--mono);background:#fff;border:1px solid var(--field-line);height:110px;overflow:auto;padding:4px 6px;margin-top:6px;white-space:pre-wrap;user-select:text}
.rbw .conf{border:1px solid var(--warn);background:#fffbe8;padding:7px 8px;margin-top:7px}
.rbw .lib{border:1px solid var(--field-line);background:#fff;margin-top:4px}
.rbw .lib div{padding:5px 8px;cursor:pointer;border-bottom:1px solid var(--chrome-2)}.rbw .lib div:last-child{border-bottom:0}
.rbw .lib div:hover{background:var(--hover)}.rbw .lib div.on{background:var(--sel-bg);font-weight:700;color:var(--navy)}
.rbw tr.pat td{background:#f5f8fc}.rbw tr.pat.cur td{background:#fde9d6}
.rbw .lib small{display:block;font-weight:400;color:var(--ink-2)}
.rbw .obj{border:1px solid var(--line);background:#fff;padding:6px;margin-top:6px}
.rbw .obj .hd{display:flex;gap:6px;align-items:center}.rbw .obj .hd b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rbw canvas.map{width:100%;height:auto;background:#fff;border:1px solid var(--field-line);margin-top:4px;display:block}
.rbw .lg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11.5px;margin-top:4px}.rbw .lg i{display:inline-block;width:9px;height:9px;margin-right:4px}`;
document.head.append(css);

/* ───── 상태 ───── */
let R = null;                                    // 지금 로봇 정의(.Robot_SW 내용)
const st = { q: [], tcp: [0, 0, 0, 0, 0, 0], mount: 'floor', yaw: 0, base: [0, 0, 0], hand: 1, nrm: null, quat: null, on: '', off: 0, showBase: true, showReach: true, showCaps: false, envCheck: true, stopOnHit: false, blocked: '' };
const ST0 = st;
const pts = [];                                  // 티칭 포인트 {type:'J'|'L', q:[...], v, g: 궤적 id}
const trajs = [];                                // 궤적 {id, name, kind:'manual'|'pattern', params}. pts 는 궤적 순서대로 이어져 있다
let trajSeq = 0, curTraj = 0;
function cellSnap() { if (typeof stash !== 'function' || !CUR) return null; stash(); return { empty: EMPTY, cur: ROBOTS.indexOf(CUR), robots: ROBOTS.filter(r => r.R).map(r => ({ id: r.R.id, name: r.name, st: r.st, pts: r.pts, trajs: r.trajs, trajSeq: r.trajSeq })), steps: PROG.steps.map(s => ({ sync: s.sync, items: ROBOTS.map(r => s.items[r.uid] || '') })) }; }
async function restoreCell() { const c = SAVED.cell; if (!c || !Array.isArray(c.robots) || !c.robots.length) return; const made = [];
  const fill = sv => { pts.length = 0; (sv.pts || []).forEach(p => { if (p && Array.isArray(p.q) && p.q.length === nJ()) pts.push(p); }); trajs.length = 0; (sv.trajs || []).forEach(t => { if (t && pts.some(p => p.g === t.id)) trajs.push(t); }); trajSeq = Math.max(sv.trajSeq || 0, 0, ...trajs.map(t => t.id)); curTraj = 0;
    if (sv.st) RKEYS.forEach(k => { if (sv.st[k] != null && (k !== 'q' || sv.st.q.length === nJ())) st[k] = cp1(sv.st[k]); }); if (sv.name) CUR.name = sv.name; apply(); stash(); };
  if (c.robots[0].id === R.id) fill(c.robots[0]); made[0] = CUR;
  for (let i = 1; i < c.robots.length; i++) { const sv = c.robots[i]; if (!knownId(sv.id)) continue; const r = await addRobot(sv.id, sv.st && sv.st.base); if (r) { fill(sv); made[i] = r; } }
  PROG.steps.length = 0; (c.steps || []).forEach(s => { const items = {}; (s.items || []).forEach((v, i) => { if (made[i]) items[made[i].uid] = v; }); PROG.steps.push({ sync: s.sync === 'end' ? 'end' : 'start', items }); });
  activate(made[c.cur] || ROBOTS[0], true); apply(); drawPath(); refreshTree(); rebuildWins(); if (c.empty) setEmpty(true); }
const trajOf = id => trajs.find(t => t.id === id);
function newTraj(kind, params) { const t = { id: ++trajSeq, name: (kind === 'pattern' ? 'Operation.' : 'Trajectory.') + (trajs.filter(x => x.kind === kind).length + 1), kind, params: params || null }; trajs.push(t); curTraj = t.id; return t; }
function curManual() { const t = trajs[trajs.length - 1]; return t && t.kind === 'manual' ? t : newTraj('manual'); }
function trajRange(id) { let a = -1, b = -1; pts.forEach((p, i) => { if (p.g === id) { if (a < 0) a = i; b = i; } }); return [a, b]; }
function pruneTrajs() { for (let k = trajs.length - 1; k >= 0; k--) if (!pts.some(p => p.g === trajs[k].id)) { if (curTraj === trajs[k].id) curTraj = 0; trajs.splice(k, 1); } }
function delTraj(id) { for (let i = pts.length - 1; i >= 0; i--) if (pts[i].g === id) pts.splice(i, 1); const k = trajs.findIndex(t => t.id === id); if (k >= 0) trajs.splice(k, 1); if (curTraj === id) curTraj = 0; }
const objs = [];                                 // 셀 물체 {id,name,attach:'world'|'flange',pose:[x,y,z,rx,ry,rz],group,tris}
let playing = false, stopFlag = false, objSeq = 0;
const isScara = () => R && R.kind === 'scara4';
/* 기계(Machine): 3축 조각기·MCT. 축 X·Y·Z(직선) + 스핀들 S. 자세 값은 스카라처럼 4개(X,Y,Z,U) */
const isMachine = () => R && R.kind === 'cnc3', is4 = () => isScara() || isMachine(), pExt = r => ((r || R) && (r || R).kind === 'cnc3' ? '.Machine_SW' : '.Robot_SW');
const nJ = () => (R ? R.joints.length : 0);
let DIRTY = false, carrT = 0;
const save = () => { DIRTY = true; clearTimeout(carrT); carrT = setTimeout(() => { try { carrSync(); } catch (e) { } }, 60); try { localStorage.setItem(LSKEY, JSON.stringify({ doc: typeof CELLDOC === 'string' ? CELLDOC : null, cell: cellSnap(), robot: R && R.id, pts, trajs, trajSeq, last: typeof LAST === 'undefined' ? null : LAST, opt: { envCheck: st.envCheck, stopOnHit: st.stopOnHit }, wins: Object.keys(WINS).filter(k => WINS[k].open), pos: WPOS })); } catch (e) { } };
let SAVED = {}; try { SAVED = JSON.parse(localStorage.getItem(LSKEY) || '{}') || {}; } catch (e) { }
if (SAVED.opt) { st.envCheck = SAVED.opt.envCheck !== false; st.stopOnHit = !!SAVED.opt.stopOnHit; }
const WPOS = SAVED.pos || {};
/* 지난번 구성: 저절로 되살리지 않는다(대표님 12/05). 파일로 불러오거나 '지난번 구성 되살리기'를 눌렀을 때만 */
const okCell = c => c && !c.empty && Array.isArray(c.robots) && c.robots.length; let LAST = okCell(SAVED.cell) ? SAVED.cell : okCell(SAVED.last) ? SAVED.last : null;

/* ───── 기구학 ───── */
const M4 = () => new THREE.Matrix4();
function om(o) { return M4().makeRotationFromEuler(new THREE.Euler(o[3] * D, o[4] * D, o[5] * D, 'ZYX')).setPosition(o[0], o[1], o[2]); }   // 원점 [x,y,z,roll,pitch,yaw], R = Rz(yaw)·Ry(pitch)·Rx(roll)
function jm(j, v) { if (j.type === 'P') { const a = j.axis || [0, 0, 1]; return M4().makeTranslation(a[0] * v, a[1] * v, a[2] * v); } return M4().makeRotationZ(v * D); }
function chain(q) { const out = []; let m = M4(); R.joints.forEach((j, i) => { m = m.clone().multiply(om(j.origin)).multiply(jm(j, q[i])); out.push(m); }); return out; }   // 베이스 기준 각 관절 좌표계
function rotZYZ(a, b, c) { return M4().makeRotationZ(a * D).multiply(M4().makeRotationY(b * D)).multiply(M4().makeRotationZ(c * D)); }
function zyzOf(m) { const e = m.elements, r13 = e[8], r23 = e[9], r33 = e[10], r31 = e[2], r32 = e[6], r11 = e[0], r21 = e[1]; const b = Math.acos(Math.max(-1, Math.min(1, r33)));
  if (Math.sin(b) < 1e-6) return [Math.atan2(r21, r11) / D * (r33 > 0 ? 1 : 1), b / D, 0]; return [Math.atan2(r23, r13) / D, b / D, Math.atan2(r32, -r31) / D]; }
function poseM(p) { return rotZYZ(p[3], p[4], p[5]).setPosition(p[0], p[1], p[2]); }      // 두산 posx: X,Y,Z + ZYZ A,B,C
function posxOf(m) { const e = m.elements, z = zyzOf(m); return [e[12], e[13], e[14], z[0], z[1], z[2]]; }
const tcpM = () => poseM(st.tcp);
function flangeM(q) { const c = chain(q); return c[c.length - 1].clone().multiply(om(R.flange || [0, 0, 0, 0, 0, 0])); }
function tcpPose(q) { return flangeM(q).multiply(tcpM()); }                                 // 베이스 기준 TCP
function faceM(n) { const z = new THREE.Vector3(n[0], n[1], n[2]).normalize(), x = new THREE.Vector3(1, 0, 0); if (Math.abs(z.x) > 0.9) x.set(0, 1, 0); x.sub(z.clone().multiplyScalar(x.dot(z))).normalize(); return M4().makeBasis(x, z.clone().cross(x), z); }
function mountM(s0) { const st = s0 || ST0; const y = M4().makeRotationZ(st.yaw * D); let m = st.mount === 'face' && (st.quat || st.nrm) ? (st.quat ? M4().makeRotationFromQuaternion(new THREE.Quaternion(st.quat[0], st.quat[1], st.quat[2], st.quat[3])) : faceM(st.nrm)).multiply(y) : st.mount === 'wall' ? M4().makeRotationX(-90 * D).multiply(y) : st.mount === 'ceiling' ? M4().makeRotationX(180 * D).multiply(y) : y; return m.setPosition(st.base[0], st.base[1], st.base[2]); }
const posOf = m => new THREE.Vector3().setFromMatrixPosition(m);
/** 화면·프로그램에 쓰는 자세 값. 6축 = posx 6개, 스카라 = X,Y,Z,U */
function poseOf(q) { const m = tcpPose(q); if (!is4()) return posxOf(m); const e = m.elements; return [e[12], e[13], e[14], Math.atan2(e[1], e[0]) / D]; }
// 역기구학 — 6축: 감쇠 최소제곱(수치 야코비안), 스카라: 해석해
function poseErr(q, tg, tq) { const m = tcpPose(q), e = m.elements, te = tg.elements; const qc = new THREE.Quaternion().setFromRotationMatrix(m); const qe = tq.clone().multiply(qc.invert()); if (qe.w < 0) { qe.x = -qe.x; qe.y = -qe.y; qe.z = -qe.z; qe.w = -qe.w; }
  const s = Math.hypot(qe.x, qe.y, qe.z), ang = 2 * Math.atan2(s, qe.w), k = s < 1e-12 ? 0 : ang / s * 100; return [te[12] - e[12], te[13] - e[13], te[14] - e[14], qe.x * k, qe.y * k, qe.z * k]; }
function solve6(A, g) { const n = g.length; for (let a = 0; a < n; a++) { let pv = a; for (let b = a + 1; b < n; b++) if (Math.abs(A[b][a]) > Math.abs(A[pv][a])) pv = b; if (Math.abs(A[pv][a]) < 1e-14) return null; [A[a], A[pv]] = [A[pv], A[a]]; [g[a], g[pv]] = [g[pv], g[a]];
    for (let b = a + 1; b < n; b++) { const f = A[b][a] / A[a][a]; for (let c = a; c < n; c++) A[b][c] -= f * A[a][c]; g[b] -= f * g[a]; } }
  const x = new Array(n); for (let a = n - 1; a >= 0; a--) { let s = g[a]; for (let c = a + 1; c < n; c++) s -= A[a][c] * x[c]; x[a] = s / A[a][a]; } return x; }
function ikNum(tg, seed) { const tq = new THREE.Quaternion().setFromRotationMatrix(tg); let q = seed.slice(), lam = 0.5; const n = q.length, cost = r => r.reduce((a, v) => a + v * v, 0);
  for (let it = 0; it < 80; it++) { const r0 = poseErr(q, tg, tq), c0 = cost(r0); if (Math.hypot(r0[0], r0[1], r0[2]) < 0.02 && Math.hypot(r0[3], r0[4], r0[5]) < 0.02) break;
    const J = []; for (let k = 0; k < n; k++) { const q2 = q.slice(); q2[k] += 0.01; const r1 = poseErr(q2, tg, tq); J.push(r1.map((v, i) => (r0[i] - v) / 0.01)); }
    const A = [], g = []; for (let a = 0; a < n; a++) { A.push([]); for (let b = 0; b < n; b++) A[a].push(J[a].reduce((s, v, i) => s + v * J[b][i], 0) + (a === b ? lam : 0)); g.push(J[a].reduce((s, v, i) => s + v * r0[i], 0)); }
    const dq = solve6(A, g); if (!dq) { lam *= 4; continue; } const mx = Math.max.apply(null, dq.map(Math.abs)), sc = mx > 25 ? 25 / mx : 1; const qn = q.map((v, i) => v + dq[i] * sc);
    if (cost(poseErr(qn, tg, tq)) < c0) { q = qn; lam = Math.max(1e-4, lam / 3); } else lam = Math.min(1e4, lam * 4); }
  const r = poseErr(q, tg, tq); if (Math.hypot(r[0], r[1], r[2]) > 0.05 || Math.hypot(r[3], r[4], r[5]) > 0.05) return null;
  q = q.map((v, i) => { const j = R.joints[i]; let x = v; while (x - seed[i] > 180) x -= 360; while (x - seed[i] < -180) x += 360; if (x > j.max) x -= 360; if (x < j.min) x += 360; return x; });
  return q.every((v, i) => v >= R.joints[i].min - 1e-6 && v <= R.joints[i].max + 1e-6) ? q : null; }
function ikScara(p, hand) { const L1 = R.joints[1].origin[0], L2 = R.joints[2].origin[0], tip0 = (R.flange || [0, 0, 0])[2] + R.joints[2].origin[2], u = p[3];
  const cu = Math.cos(u * D), su = Math.sin(u * D), wx = p[0] - (cu * st.tcp[0] - su * st.tcp[1]), wy = p[1] - (su * st.tcp[0] + cu * st.tcp[1]);
  const c2 = (wx * wx + wy * wy - L1 * L1 - L2 * L2) / (2 * L1 * L2); if (c2 > 1 + 1e-9 || c2 < -1 - 1e-9) return null; const j2 = hand * Math.acos(Math.max(-1, Math.min(1, c2)));
  const j1 = Math.atan2(wy, wx) - Math.atan2(L2 * Math.sin(j2), L1 + L2 * Math.cos(j2)); let q = [j1 / D, j2 / D, tip0 + st.tcp[2] - p[2], 0]; if (q[0] > 180) q[0] -= 360; if (q[0] < -180) q[0] += 360;
  q[3] = u - st.tcp[5] - q[0] - q[1]; while (q[3] > 360) q[3] -= 360; while (q[3] < -360) q[3] += 360; return q.every((v, i) => v >= R.joints[i].min - 1e-6 && v <= R.joints[i].max + 1e-6) ? q : null; }
/** 자세 값(poseOf 와 같은 꼴) → 관절값. 못 가면 null */
/** 기계: 직선 3축이라 1차식으로 바로 푼다 (축 방향·순서는 파일대로) */
function ikMachine(p) { const n = nJ(), z = R.joints.map(() => 0), e0 = tcpPose(z).elements, A = [], pi = []; R.joints.forEach((j, i) => { if (j.type === 'P' && pi.length < 3) { const q = z.slice(); q[i] = 1; const e = tcpPose(q).elements; A.push([e[12] - e0[12], e[13] - e0[13], e[14] - e0[14]]); pi.push(i); } }); if (pi.length < 3) return null;
  const b = [p[0] - e0[12], p[1] - e0[13], p[2] - e0[14]], det = (a, b2, c) => a[0] * (b2[1] * c[2] - b2[2] * c[1]) - a[1] * (b2[0] * c[2] - b2[2] * c[0]) + a[2] * (b2[0] * c[1] - b2[1] * c[0]), d = det(A[0], A[1], A[2]); if (Math.abs(d) < 1e-9) return null;
  const q = z.slice(); q[pi[0]] = det(b, A[1], A[2]) / d; q[pi[1]] = det(A[0], b, A[2]) / d; q[pi[2]] = det(A[0], A[1], b) / d; const ri = R.joints.findIndex(j => j.type !== 'P'); if (ri >= 0) q[ri] = (p[3] || 0) - Math.atan2(e0[1], e0[0]) / D;
  return q.every((v, i) => v >= R.joints[i].min - 1e-6 && v <= R.joints[i].max + 1e-6) ? q.map(v => +v.toFixed(6)) : null; }
function ik(p, seed) { if (isMachine()) return ikMachine(p); if (isScara()) return ikScara(p, st.hand) || ikScara(p, -st.hand);
  const tg = poseM(p); let s = ikNum(tg, seed || st.q); if (s) return s;
  for (const sd0 of [R.home, [0, 0, 90, 0, 90, 0], [0, -45, 90, 0, 45, 0], [90, -45, 90, 0, 45, 0], [-90, -45, 90, 0, 45, 0], [180, -45, 90, 0, 45, 0], [0, 45, -90, 0, -45, 0]]) { const sd = R.joints.map((jj, ii) => (sd0[ii] != null ? Math.max(jj.min, Math.min(jj.max, sd0[ii])) : 0)); s = ikNum(tg, sd); if (s) return s; } return null; }

/* ───── 검사 ───── */
function segDist(p1, q1, p2, q2) { const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r); let s, t;
  if (a <= 1e-9 && e <= 1e-9) return r.length(); if (a <= 1e-9) { s = 0; t = Math.max(0, Math.min(1, f / e)); } else { const c = d1.dot(r); if (e <= 1e-9) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
    else { const b = d1.dot(d2), den = a * e - b * b; s = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); } } }
  return p1.clone().add(d1.multiplyScalar(s)).distanceTo(p2.clone().add(d2.multiplyScalar(t))); }
function pointsOf(q) { const c = chain(q), P = [new THREE.Vector3()]; c.forEach(m => P.push(posOf(m))); P[P.length - 1] = posOf(flangeM(q)); P.push(posOf(tcpPose(q))); return P; }   // 0=베이스, i=관절 i, 끝에서 둘째=플랜지, 끝=TCP
function check(q) {
  const o = { lim: 1e9, limJ: '', safe: 1e9, safeJ: '', self: null, floor: 1e9, bad: false, warn: false };
  R.joints.forEach((j, i) => { const m = Math.min(q[i] - j.min, j.max - q[i]); if (m < o.lim) { o.lim = m; o.limJ = j.name; }
    const s0 = j.safeMin != null ? j.safeMin : j.min, s1 = j.safeMax != null ? j.safeMax : j.max, ms = Math.min(q[i] - s0, s1 - q[i]); if (ms < o.safe) { o.safe = ms; o.safeJ = j.name; } });
  const P = pointsOf(q), col = R.collision || {};
  if (col.capsules && col.capsules.length) { const seg = {}; col.capsules.forEach(c => { seg[c.name] = [P[Math.min(c.a, P.length - 1)], P[Math.min(c.b, P.length - 1)], c.r]; }); o.self = { d: 1e9, a: '', b: '' };
    (col.pairs || []).forEach(p => { const A = seg[p[0]], B = seg[p[1]]; if (!A || !B) return; const d = segDist(A[0], A[1], B[0], B[1]) - (A[2] + B[2] + (col.margin || 0)); if (d < o.self.d) o.self = { d, a: p[0], b: p[1] }; }); }
  const mm = mountM(); if (st.mount === 'floor' && !isMachine()) (isScara() ? P.slice(-2) : P.slice(2)).forEach(p => { const z = p.clone().applyMatrix4(mm).z; if (z < o.floor) o.floor = z; });
  o.env = st.envCheck && scene ? envCheck(P, q) : null; if (st.envCheck && scene) { const rr = robCheck(P, q); if (rr && (!o.env || rr.d < o.env.d)) o.env = rr; }
  o.bad = o.lim < 0 || (o.self && o.self.d < 0) || (st.mount === 'floor' && o.floor < 0) || !!(o.env && o.env.d < -ENV_TOL); o.warn = !o.bad && (o.safe < 0 || o.lim < 8); o.P = P; return o; }

/* ───── 로봇 여러 대와 통합 제어 (Cell Program) ───── */
const ROBOTS = []; let CUR = null, robSeq = 0, KUID = 0;
/* RobotCell 은 문서(Product)에 속한다. CELLDOC: undefined = 아직 안 묶임, null = 셀 없음, 글 = 그 문서 이름 */
let CELLDOC, lastDocs = [], npAsked = false;
function docKey() { const n = window.SW && SW.state && SW.state(); if (!n || !Array.isArray(n.docs) || !n.docs.length) return ''; const ctx = n.ext && n.ext.asm && n.ext.asm.ctx, own = n.docOwner || []; let i = ctx && n.docs.indexOf(ctx.product) >= 0 ? n.docs.indexOf(ctx.product) : (n.active || 0), g = 0; while (own[i] != null && g++ < 9) i = own[i]; return n.docs[i] || ''; }
const cellHere = () => !OV || (CELLDOC != null && CELLDOC === docKey());
/** 셀을 비운다 (문서를 닫았을 때). 로봇 한 대만 원점에 남기고 나머지·툴·환경·궤적·통합 제어를 지운다 */
function resetCell(keepEnv) { if (!R || !CUR) return; disarm(); if (Link.connected) { Link.stop(); Link.drop(''); }
  ROBOTS.slice().forEach(r => { if (r !== CUR) { if (r.robG) scene.remove(r.robG); ROBOTS.splice(ROBOTS.indexOf(r), 1); } });
  objs.slice().forEach(o => { if (keepEnv && o.attach === 'world') return; o.group.parent && o.group.parent.remove(o.group); objs.splice(objs.indexOf(o), 1); }); PROG.steps.length = 0; pts.length = 0; trajs.length = 0; trajSeq = 0; curTraj = 0; SEL = null;
  Object.assign(st, { base: [0, 0, 0], mount: (R.mount && R.mount.type) || 'floor', yaw: (R.mount && R.mount.yaw) || 0, nrm: null, quat: null, on: '', off: 0, q: R.home.slice(), blocked: '' }); CUR.name = 'Robot.1';
  apply(); drawPath(); stash(); refreshTree(); rebuildWins(); if (cellRedraw) cellRedraw(); }
function docWatch() { if (!started || !R || !rd || !window.SW || !SW.state) return; if (playing) { if (CELLDOC !== undefined && docKey() !== CELLDOC) stopFlag = true; setTimeout(docWatch, 400); return; }   // 12/16: 문서가 정말 바뀔 때만 움직임을 멈춤(로봇을 불러온 직후의 상태 갱신이 첫 이동을 74 % 에서 끊고도 OK 로 돌려주던 문제)
  const n = SW.state() || {}, docs = (n.docs || []).slice(), k = docKey(), was = CELLDOC;
  if (CELLDOC === undefined) CELLDOC = k;
  else if (CELLDOC === '' && k && S.wb === 'rb') CELLDOC = k;
  else if (CELLDOC && !docs.includes(CELLDOC)) { const i = lastDocs.indexOf(CELLDOC), ren = docs.length === lastDocs.length && i >= 0 && docs[i] && !lastDocs.includes(docs[i]) && docs.every((d, j) => j === i || d === lastDocs[j]);
    if (ren) CELLDOC = docs[i]; else { if (SOLO) solo(false); resetCell(); setEmpty(true); CELLDOC = null; if (S.wb === 'rb') setTimeout(() => { if (S.wb === 'rb') setWB('asm'); }, 0); tell(T('문서를 닫아 RobotCell 도 함께 닫았습니다', 'The document was closed, so its RobotCell was closed too')); } }
  if (k) npAsked = false; else if (S.wb === 'rb' && OV && CELLDOC === '' && !npAsked) { npAsked = true; try { SW.cmd('NewProduct'); } catch (e) { } }
  lastDocs = docs; if (was !== CELLDOC) save(); showSync(); }
function showSync() { if (S.wb !== 'rb' && !ovWB()) document.querySelectorAll('.rbw').forEach(d => { d.hidden = true; });
  if (!OV || !view || !started) return; const show = ovWB() && cellHere(); if (view.hidden === show) { view.hidden = !show; if (show) { resize(); camFromEngine(); cadSoon(300); } } mountTree(); const nd = $id('rbnode'); if (nd) nd.hidden = !show; }
if (window.SW && SW.onState) SW.onState(() => setTimeout(() => { docWatch(); try { manipWatch(); manipGizmo(); carrSync(); cadWatch(); } catch (e) { } }, 0));
/* 끌어 옮기기·명령이 끝난 바로 뒤에도 한 번 더 받는다 (엔진 파트의 앞뒤 가림을 맞추려고) */
addEventListener('pointerup', () => { try { if (S.wb !== 'rb') cadLive(180); } catch (e) { } }, true); addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === 'Delete' || e.key === ' ' || ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key))) try { if (S.wb !== 'rb') cadLive(300); } catch (x) { } }, true);
/* 본체(bridge.js)는 엔진 상태가 올 때마다 작업대를 엔진 것(asm 등)으로 되돌린다. Robot 은 화면에서만 도는 작업대라, 들어올 때의 엔진 작업대가 그대로인 동안은 Robot 에 머문다 */
let ENGWB = null, REALWB = null;
function hookState() { if (hookState.done || typeof window.nativeState !== 'function') return; hookState.done = true; const o = window.nativeState;
  window.nativeState = s => { if (s && s.wb && s.wb !== 'rb') { REALWB = s.wb; if (typeof S !== 'undefined' && S.wb === 'rb' && ENGWB && s.wb === ENGWB) s.wb = 'rb'; } return o(s); }; }
/* 로봇만 따로 보기 (트리 오른쪽 메뉴 Open in New Window) */
let SOLO = false, EMPTY = false;   // EMPTY: RobotCell 은 있으나 로봇을 아직 넣지 않음 (안쪽 로봇 한 대는 숨겨 둠)
function setEmpty(on) { EMPTY = !!on; if (view) view.classList.toggle('nocell', EMPTY); if (EMPTY) { SEL = null; Object.keys(WINS).forEach(k => { if (WINS[k].el && k !== 'lib') closeWin(k); }); } soloVis(); refreshTree(); if (WINS.lib.el) rebuildWins(); draw3(); }
/** 지우기 전에 저장할지 묻는 창 (조립 트리의 부품 지우기와 같은 방식, 대표님 12/05). 바로 지우지 않는다 */
function askDel(label, doDel) { const old = $id('rbdelask'); if (old) old.remove(); if (EMPTY && label !== 'RobotCell.1') return; const d = document.createElement('div'); d.id = 'rbdelask';
  d.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;font:13px var(--ui,sans-serif)';
  const has = !EMPTY && ROBOTS.some(r => r.R);
  d.innerHTML = '<div style="background:#f4f5f7;color:#222;border:1px solid #8a93a0;box-shadow:0 6px 24px rgba(0,0,0,.35);min-width:340px;max-width:460px"><div style="background:#2f4a6d;color:#fff;padding:5px 9px;font-weight:600">' + T('지우기 (Delete)', 'Delete') + '</div><div style="padding:10px 12px">' + (has ? '<div style="background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:6px 8px;margin-bottom:8px;border-radius:3px">⚠ ' + T('지우면 로봇 위치·자세와 프로그램(궤적·점)이 함께 사라집니다.', 'Deleting also removes the robot placement, pose and program (trajectories, points).') + '</div>' : '') + '<p style="margin:4px 2px">' + esc(label) + T(' 을(를) 지울까요?' + (has ? ' 저장한 뒤 지울 수 있습니다.' : ''), ': delete it?' + (has ? ' You can save first.' : '')) + '</p><div id="rbdelbs" style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;margin-top:10px"></div></div></div>';
  const close = () => { d.remove(); removeEventListener('keydown', key, true); }, key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, bs = d.querySelector('#rbdelbs'), b = (t, fn, pri) => { const x = document.createElement('button'); x.textContent = t; x.style.cssText = 'padding:4px 10px;font:13px var(--ui,sans-serif)' + (pri ? ';font-weight:600' : ''); x.onclick = fn; bs.append(x); return x; };
  if (has) { b(T('RobotCell 저장 후 지우기', 'Save RobotCell, then delete'), () => { saveCellFile(); close(); setTimeout(doDel, 150); }, true); b(T('하부 파일까지 저장 후 지우기', 'Save all files, then delete'), () => { saveCellFile(true); close(); setTimeout(doDel, 150); }); b(T('저장하지 않고 지우기', 'Delete without saving'), () => { close(); doDel(); }); }
  else b(T('지우기', 'Delete'), () => { close(); doDel(); }, true);
  b(T('취소', 'Cancel'), close); d.onmousedown = e => { if (e.target === d) close(); }; addEventListener('keydown', key, true); document.body.append(d); }
function deleteCell() { if (!R) return; if (SOLO) solo(false); if (!EMPTY) ROBOTS.forEach(r => carrDel(r.name)); resetCell(); setEmpty(true); CELLDOC = null; SEL = null; document.querySelectorAll('.rbw').forEach(d => { d.hidden = true; }); save(); DIRTY = false; showSync(); if (S.wb === 'rb') setWB('asm'); tell(T('RobotCell 을 지웠습니다', 'RobotCell deleted')); }
/* 파일 구성: RobotCell_SW(셀 구성·위치·통합 제어 + 하부 파일 이름) / Robot_SW(로봇 파라미터) / RobotProg_SW(로봇 프로그램: 궤적·점·속도). all = 하부 파일까지 따로따로 함께 저장 */
const fileSafe = t => String(t).replace(/[^\w.\-가-힣]+/g, '_');
const progOf = r => ({ type: 'RobotProg_SW', v: 1, robot: r.name, model: r.R.id, joints: r.R.joints.length, trajs: r === CUR ? trajs : r.trajs, pts: r === CUR ? pts : r.pts, trajSeq: r === CUR ? trajSeq : r.trajSeq });
function saveProgFile(r) { r = r || CUR; if (!r || !r.R || !window.SW) return; stash(); const n = fileSafe(r.name) + '.RobotProg_SW'; SW.download(n, 'application/json', new TextEncoder().encode(JSON.stringify(progOf(r)))); tell(T('로봇 프로그램 파일을 저장했습니다: ', 'Robot program file saved: ') + n); }
async function openProgFile(given) { if (!R || !window.SW) return; if (EMPTY) { if (given) tell(T('로봇 프로그램을 넣을 로봇이 없습니다 — 먼저 로봇을 넣거나 로봇 셀(Product)을 여세요: ', 'No robot to load this program into — add a robot or open its Product first: ') + given.name); return; } const f = given || await SW.pickFile('.RobotProg_SW,.robotprog_sw,.json'); if (!f) return;
  try { const d = JSON.parse(new TextDecoder().decode(f.u8)); if (!d || d.type !== 'RobotProg_SW' || !Array.isArray(d.pts) || !Array.isArray(d.trajs)) throw new Error('format'); if (d.pts.some(p => !p || !Array.isArray(p.q) || p.q.length !== nJ())) throw new Error('axes');
    pts.length = 0; pts.push(...d.pts); trajs.length = 0; d.trajs.forEach(t => { if (t && pts.some(p => p.g === t.id)) trajs.push(t); }); trajSeq = Math.max(d.trajSeq || 0, 0, ...trajs.map(t => t.id)); curTraj = 0; SEL = null; pts.forEach(p => { if (!trajOf(p.g)) p.g = curManual().id; }); afterEdit(); tell(T('로봇 프로그램을 불러왔습니다: 궤적 ', 'Robot program loaded: trajectories ') + trajs.length + T(' · 점 ', ' · points ') + pts.length); }
  catch (e) { tell(e.message === 'axes' ? T('이 로봇과 축 수가 다른 프로그램 파일입니다', 'This program file is for a robot with a different number of axes') : T('로봇 프로그램 파일(.RobotProg_SW)이 아니거나 내용이 맞지 않습니다', 'Not a robot program file (.RobotProg_SW) or its content is invalid')); } }
/** 셀 한 벌을 파일 내용(객체)으로. Product 저장(저장 관리·묶음 저장)에서 그대로 쓴다 */
function cellFiles() { const rs = ROBOTS.filter(r => r.R); return rs.map(r => ({ robot: r.name, model: r.R.id, param: fileSafe(r.name + '_' + r.R.id) + pExt(r.R), program: fileSafe(r.name) + '.RobotProg_SW' })); }
function cellObj() { return { type: 'RobotCell_SW', v: 2, product: typeof CELLDOC === 'string' ? CELLDOC : '', files: EMPTY ? [] : cellFiles(), cell: cellSnap() }; }
/** 나눠 저장: 셀 파일(구성·위치·통합 제어 + 하부 파일 상대 링크) + 로봇마다 파라미터 파일 + 프로그램 파일. 대표님 12/05 "로봇 셀은 별도의 파일로, 로봇 모델과 궤적도" */
const paramOf = r => { const s2 = r === CUR ? st : r.st; return Object.assign({}, r.R, { tcp: s2.tcp.slice(), mount: { type: s2.mount === 'face' ? 'floor' : s2.mount, yaw: s2.yaw } }); };
function cellSet(cellName) { if (CUR && typeof stash === 'function') stash(); const enc = t => new TextEncoder().encode(t), rs = EMPTY ? [] : ROBOTS.filter(r => r.R), links = EMPTY ? [] : cellFiles(), snap = cellSnap(), name = cellName || 'RobotCell.1.RobotCell_SW';
  const cell = { type: 'RobotCell_SW', v: 3, split: true, product: typeof CELLDOC === 'string' ? CELLDOC : '', files: links, cell: Object.assign({}, snap, { robots: (snap ? snap.robots : []).map((x, i) => ({ id: x.id, name: x.name, st: x.st, param: links[i] && links[i].param, program: links[i] && links[i].program })) }) };
  const mk = (n, o, extra) => { const text = JSON.stringify(o); return Object.assign({ name: n, text, bytes: enc(text) }, extra); };
  const files = []; rs.forEach((r, i) => { files.push(mk(links[i].param, paramOf(r), { kind: 'param', robot: r.name, model: r.R.id })); files.push(mk(links[i].program, progOf(r), { kind: 'program', robot: r.name, model: r.R.id, points: (r === CUR ? pts : r.pts).length })); });
  return { cell: mk(name, cell, { kind: 'cell' }), files }; }
/** 나눠 저장한 셀을 다시 연다. get(이름) → 글·바이트·객체(없으면 null), 비동기여도 됨. 못 찾은 파일 이름들을 missing 으로 돌려준다 */
async function loadCellSet(d, get, quiet) { const dec = x => typeof x === 'string' ? JSON.parse(x) : x instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(x)) : x; d = dec(d); const c = d && d.cell, missing = [];
  if (d && d.type === 'RobotCell_SW' && c && Array.isArray(c.robots)) for (const x of c.robots) { if (!x || x.pts || !x.program) continue; let p = null; try { p = get ? await get(x.program) : null; p = p == null ? null : dec(p); } catch (e) { p = null; }
    if (p && p.type === 'RobotProg_SW' && Array.isArray(p.pts) && Array.isArray(p.trajs)) { x.pts = p.pts; x.trajs = p.trajs; x.trajSeq = p.trajSeq || 0; } else missing.push(x.program); }
  const ok = await loadCellObj(d, true); if (missing.length) tell(T('RobotCell 은 열었지만 프로그램 파일을 찾지 못했습니다(궤적이 비어 있음): ', 'RobotCell opened, but program files were not found (empty paths): ') + missing.join(', ')); else if (!quiet) tell(T('RobotCell 을 불러왔습니다: 로봇 ', 'RobotCell loaded: robots ') + (EMPTY ? 0 : ROBOTS.length)); return { ok, missing }; }
async function loadCellObj(d, quiet) { await userReady; if (typeof d === 'string') d = JSON.parse(d); else if (d instanceof Uint8Array) d = JSON.parse(new TextDecoder().decode(d)); const c = d && d.cell; if (!d || d.type !== 'RobotCell_SW' || !c || !Array.isArray(c.robots) || !c.robots.length || !knownId(c.robots[0].id)) throw new Error('format');
  const cold = !started, wb0 = S.wb; if (!started) { setWB('rb'); for (let i = 0; i < 100 && !(R && scene); i++) await new Promise(r => setTimeout(r, 100)); if (!R) throw new Error('not ready'); }
  resetCell(true); await loadLibrary(c.robots[0].id); SAVED.cell = c; await restoreCell(); if (CELLDOC == null || CELLDOC === '') CELLDOC = docKey(); save(); DIRTY = false; if (cold) { try { run({ cmd: 'window.close', id: 'lib' }); } catch (e) { } } if (cold && wb0 && wb0 !== 'rb' && S.wb === 'rb') setWB(wb0); showSync(); refreshTree(); if (!quiet) tell(T('RobotCell 을 불러왔습니다: 로봇 ', 'RobotCell loaded: robots ') + (EMPTY ? 0 : ROBOTS.length)); return true; }
function saveCellFile(all) { if (!R || !window.SW) return; const rs = ROBOTS.filter(r => r.R), enc = o => new TextEncoder().encode(JSON.stringify(o)), files = cellFiles();
  if (all && !EMPTY) { const set = cellSet(); SW.download(set.cell.name, 'application/json', set.cell.bytes); set.files.forEach((f, i) => setTimeout(() => SW.download(f.name, 'application/json', f.bytes), 300 * (i + 1))); } else SW.download('RobotCell.1.RobotCell_SW', 'application/json', enc(cellObj())); DIRTY = false;
  if (all) { tell(T('RobotCell 과 하부 파일을 모두 저장했습니다: 셀 1 + 로봇 파라미터 ', 'RobotCell and its files saved: cell 1 + robot parameters ') + (EMPTY ? 0 : rs.length) + T(' + 로봇 프로그램 ', ' + robot programs ') + (EMPTY ? 0 : rs.length) + T(' (브라우저가 여러 파일 내려받기를 물으면 허용해 주십시오)', ' (allow multiple downloads if the browser asks)')); return; } tell(T('RobotCell 파일을 저장했습니다 (로봇·위치·궤적·통합 제어. 불러온 STP 툴·치구 형상은 들어가지 않습니다)', 'RobotCell file saved (robots, positions, trajectories, cell program; imported STEP shapes are not included)')); }
async function restoreLast() { const c = LAST; if (!R || !okCell(c) || !knownId(c.robots[0].id)) { tell(T('되살릴 지난번 구성이 없습니다', 'There is no previous cell to restore')); return false; }
  resetCell(true); await loadLibrary(c.robots[0].id); SAVED.cell = c; await restoreCell(); save(); tell(T('지난번 구성을 되살렸습니다: 로봇 ', 'Previous cell restored: robots ') + (EMPTY ? 0 : ROBOTS.length)); return true; }
async function openCellFile(given) { if (!R || !window.SW) return; const f = given || await SW.pickFile('.RobotCell_SW,.robotcell_sw,.json'); if (!f) return;
  try { const r = await loadCellSet(f.u8, null, false); if (r.missing.length) tell(T('RobotCell 을 열었습니다. 프로그램 파일이 따로 저장된 셀입니다 — 로봇 줄 오른쪽 단추 > 프로그램 불러오기로 넣어 주십시오: ', 'RobotCell opened. Its programs are separate files — load them from the robot row menu: ') + r.missing.join(', ')); }
  catch (e) { tell(T('RobotCell 파일(.RobotCell_SW)이 아니거나 내용이 맞지 않습니다', 'Not a RobotCell file (.RobotCell_SW) or its content is invalid')); } }
/** 가리기·보이기 (본체와 같은 규칙: Space = 고른 것 가리기/보이기, Shift+Space = 모두 보이기, 오른쪽 메뉴 Hide/Show). 가림 상태는 셀과 함께 저장 */
function hideRobot(r, on) { if (!r || EMPTY) return; const s2 = r === CUR ? st : r.st; s2.hid = on == null ? !s2.hid : !!on; if (r === CUR) stash(); soloVis(); refreshTree(); draw3(); save(); tell(r.name + (s2.hid ? T(' 을 가렸습니다 (Space 로 다시 보이기, Shift+Space 모두 보이기)', ' hidden (Space shows it again, Shift+Space shows all)') : T(' 을 보입니다', ' shown'))); }
function hideCell(on) { if (EMPTY) return; const rs = ROBOTS.filter(r => r.R), want = on == null ? !rs.every(r => (r === CUR ? st : r.st).hid) : !!on; rs.forEach(r => { (r === CUR ? st : r.st).hid = want; }); stash(); soloVis(); refreshTree(); draw3(); save(); tell(want ? T('RobotCell 의 로봇을 모두 가렸습니다', 'All robots in the RobotCell hidden') : T('RobotCell 의 로봇을 모두 보입니다', 'All robots in the RobotCell shown')); }
function soloVis() { ROBOTS.forEach(r => { const g = r === CUR ? robG : r.robG; if (g) g.visible = !EMPTY && (SOLO ? r === CUR : !(r === CUR ? st.hid : r.st.hid)); }); if (envG) envG.visible = !SOLO; }
function solo(on) { on = !!on; if (!rd || !R || SOLO === on) return; if (on && S.wb !== 'rb') setWB('rb'); SOLO = on; disarm(); let c = $id('rbsolo');
  if (on) { setOverlay(false); view.hidden = false; if (!c) { c = document.createElement('div'); c.id = 'rbsolo'; view.append(c); c.onclick = () => solo(false); } c.innerHTML = esc(CUR.name + ' · ' + R.title) + ' <b>× ' + T('Product 로 돌아가기', 'Back to the Product') + '</b>'; soloVis(); viewPreset('view_fit_all'); }
  else { if (c) c.remove(); soloVis(); if (ECAM) { setOverlay(true); try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { } } }
  refreshTree(); draw3(); tell(on ? T('로봇만 따로 봅니다: ', 'Showing the robot alone: ') + CUR.name : T('Product 화면으로 돌아왔습니다', 'Back in the Product view')); }
const PROG = { steps: [] };                       // [{sync:'start'|'end', items:{로봇 uid: ''(대기) | 'all' | 궤적 id}}]
const RKEYS = ['q', 'tcp', 'mount', 'yaw', 'base', 'hand', 'nrm', 'quat', 'on', 'off', 'wo', 'hid'], CELL_DT = 20;
const cp1 = v => (Array.isArray(v) ? v.slice() : v);
const robOf = uid => ROBOTS.find(r => r.uid === uid);
function newSlot() { let nn = 1; while (ROBOTS.some(x => x.name === 'Robot.' + nn)) nn++; const r = { uid: ++robSeq, name: 'Robot.' + nn, st: {}, pts: [], trajs: [], trajSeq: 0, curTraj: 0, caps: [] }; ROBOTS.push(r); return r; }
function stash() { if (!CUR || !R) return; CUR.R = R; RKEYS.forEach(k => { CUR.st[k] = cp1(st[k]); }); CUR.pts = pts.slice(); CUR.trajs = trajs.slice(); CUR.trajSeq = trajSeq; CUR.curTraj = curTraj; Object.assign(CUR, { robG, linkG, flG, tcpAx, reachG, capG }); }
/** 기구학 계산에 쓰는 것만 바꿈 (화면 창·궤적 목록은 그대로) */
function swapLight(r) { R = r.R; RKEYS.forEach(k => { st[k] = cp1(r.st[k]); }); robG = r.robG; linkG = r.linkG; flG = r.flG; tcpAx = r.tcpAx; reachG = r.reachG; capG = r.capG; KUID = r.uid; }
function activate(r, quiet) { if (!r || r === CUR || playing || !r.R) return false; stash(); if (Link.connected) { Link.stop(); Link.drop(''); } if (ghostG) { robG && robG.remove(ghostG); ghostG = null; ghostL = []; }
  CUR = r; swapLight(r); pts.length = 0; pts.push(...r.pts); trajs.length = 0; trajs.push(...r.trajs); trajSeq = r.trajSeq; curTraj = r.curTraj; SEL = null; st.blocked = '';
  apply(); drawPath(); refreshTree(); rebuildWins(); save(); if (!quiet) tell(T('활성 로봇: ', 'Active robot: ') + r.name + ' · ' + R.title); return true; }
async function addRobot(id, base) { if (playing || !CUR) return null; if (EMPTY) { await loadLibrary(id); if (EMPTY) return null; if (base) { st.base = base.slice(0, 3); apply(); stash(); refreshTree(); save(); } return CUR; } stash(); const prev = CUR, n = ROBOTS.length, r = newSlot(); CUR = r; KUID = r.uid; robG = null; flG = null; ghostG = null; ghostL = [];
  const b = base || [prev.st.base[0], prev.st.base[1] + 900, prev.st.base[2]]; st.base = b.slice(0, 3); st.nrm = null; st.quat = null; st.on = ''; st.off = 0; await loadLibrary(id);
  if (!r.R) { ROBOTS.splice(ROBOTS.indexOf(r), 1); robSeq--; CUR = null; activate(prev, true); return null; }
  st.base = b.slice(0, 3); apply(); stash(); refreshTree(); rebuildWins(); save(); tell(T('로봇을 추가했습니다: ', 'Robot added: ') + r.name + ' · ' + R.title + T(' (베이스 ', ' (base ') + b.map(f1).join(', ') + ')'); return r; }
function carrDel(name) { try { if (name && carrList() && window.SW && SW.send) SW.send({ t: 'asm', op: 'carrierDel', key: name }); delete CARR[name]; } catch (e) { } }
function removeRobot(r) { if (playing || !r) return false; if (EMPTY) return false; carrDel(r.name); if (ROBOTS.length < 2) { resetCell(true); setEmpty(true); save(); tell(T('로봇을 지웠습니다. RobotCell 은 비어 있습니다 (RobotCell 줄 오른쪽 단추 > 로봇 추가)', 'Robot removed. The RobotCell is empty (right-click RobotCell > Add robot)')); return true; }
  stash(); const was = r === CUR; if (was && Link.connected) { Link.stop(); Link.drop(''); } if (r.robG) scene.remove(r.robG);
  for (let i = objs.length - 1; i >= 0; i--) if (objs[i].attach === 'flange' && objs[i].rob === r.uid) objs.splice(i, 1);
  ROBOTS.splice(ROBOTS.indexOf(r), 1); PROG.steps.forEach(s => { delete s.items[r.uid]; }); if (was) { CUR = null; ghostG = null; activate(ROBOTS[0], true); } else { apply(); refreshTree(); rebuildWins(); save(); } return true; }
/** 다른 로봇과의 거리 (캡슐끼리). 닿으면 음수 */
function robCheck(P, q) { if (ROBOTS.length < 2) return null; const mine = movingCaps(P, q, true), res = { d: 1e9, a: '', b: '' };
  ROBOTS.forEach(r => { if (r.uid === KUID || !r.caps) return; r.caps.forEach(c2 => mine.forEach(c1 => { const d = segDist(c1[1], c1[2], c2[1], c2[2]) - c1[3] - c2[3]; if (d < res.d) { res.d = d; res.a = c1[0]; res.b = r.name + ' ' + c2[0]; } })); });
  return res.d < 1e8 ? res : null; }
/** 한 로봇의 점 목록을 20 ms 간격 관절값으로 (지금 문맥이 그 로봇이어야 함) */
function sampleMoves(q0, list) { const out = []; let q = q0.slice();
  for (const p of list) { if (p.type === 'C' && p.via) { const P = arcOf(q, p); if (P.error) return { Q: out, error: P.error }; const n = Math.max(2, Math.ceil(Math.max(150, P.len / Math.max(1, p.v || R.motion.lv) * 1000) / CELL_DT)); let prev = q;
      for (let i = 1; i <= n; i++) { const qq = i === n ? p.q : ik(P.f(i / n), prev); if (!qq) return { Q: out, error: T('원호 이동 중 갈 수 없는 자세', 'unreachable pose on an arc move') }; out.push(qq.slice()); prev = qq; } }
    else if (p.type === 'L') { const a = poseOf(q), b = poseOf(p.q), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.ceil(Math.max(150, len / Math.max(1, p.v || R.motion.lv) * 1000) / CELL_DT)); let prev = q;
      for (let i = 1; i <= n; i++) { const qq = i === n ? p.q : ik(lerpPose(a, b, i / n), prev); if (!qq) return { Q: out, error: T('직선 이동 중 갈 수 없는 자세', 'unreachable pose on a linear move') }; out.push(qq.slice()); prev = qq; } }
    else { const dq = Math.max.apply(null, p.q.map((v, i) => Math.abs(v - q[i]))), n = Math.max(2, Math.ceil(Math.max(150, dq / Math.max(1, p.v || R.motion.jv) * 1000) / CELL_DT)); for (let i = 1; i <= n; i++) { const s = i / n, e = s * s * (3 - 2 * s); out.push(q.map((v, k) => v + (p.q[k] - v) * e)); } }
    q = p.q.slice(); } return { Q: out }; }
function planCell() { stash(); const steps = PROG.steps.length ? PROG.steps : [{ sync: 'start', items: Object.fromEntries(ROBOTS.map(r => [r.uid, 'all'])) }], Q = {}, marks = []; let err = '';
  ROBOTS.forEach(r => { Q[r.uid] = [cp1(r.st.q)]; });
  steps.forEach((s, si) => { const part = {}; let len = 0;
    ROBOTS.forEach(r => { const it = s.items[r.uid], list = !it ? [] : it === 'all' ? r.pts : r.pts.filter(p => p.g === +it); if (!list.length) { part[r.uid] = []; return; } swapLight(r); const last = Q[r.uid][Q[r.uid].length - 1], m = sampleMoves(last, list); if (m.error && !err) err = r.name + ' · ' + T('단계 ', 'step ') + (si + 1) + ': ' + m.error; part[r.uid] = m.Q; len = Math.max(len, m.Q.length); });
    ROBOTS.forEach(r => { const a = part[r.uid], last = Q[r.uid][Q[r.uid].length - 1]; for (let i = 0; i < len; i++) Q[r.uid].push(!a.length ? last : s.sync === 'end' ? a[Math.min(a.length - 1, Math.round(i * (a.length - 1) / Math.max(1, len - 1)))] : a[Math.min(i, a.length - 1)]); });
    marks.push(Q[ROBOTS[0].uid].length); });
  swapLight(CUR); return { Q, n: Q[ROBOTS[0].uid].length, marks, error: err }; }
function poseRobot(r, q) { swapLight(r); st.q = q.slice(); r.st.q = q.slice(); robG.matrix.copy(mountM()); robG.matrixWorldNeedsUpdate = true; poseSet(linkG, q); flG.matrix.copy(flangeM(q)); flG.matrixWorldNeedsUpdate = true; r.caps = movingCaps(pointsOf(q), q, true); }
function frameCheck(plan, k) { ROBOTS.forEach(r => poseRobot(r, plan.Q[r.uid][k])); let worst = { d: 1e9, why: '' };
  ROBOTS.forEach(r => { swapLight(r); const c = check(r.st.q), cand = [[c.env ? c.env.d : 1e9, c.env ? r.name + ' ' + c.env.a + ' ↔ ' + c.env.b : ''], [c.self ? c.self.d : 1e9, r.name + T(' 자체 간섭', ' self collision')], [c.lim < 0 ? c.lim : 1e9, r.name + T(' 관절 한계 ', ' joint limit ') + c.limJ]]; cand.forEach(x => { if (x[0] < worst.d) worst = { d: x[0], why: x[1] }; }); });
  return worst; }
/** 재생 없이 전체를 훑어 가장 가까운 순간을 찾음 */
function checkCell() { if (playing || !CUR) return { ok: false, error: 'busy' }; const plan = planCell(); if (plan.error) { swapLight(CUR); return { ok: false, error: plan.error }; } const keep = ROBOTS.map(r => cp1(r.st.q)); let min = { d: 1e9, why: '', t: 0 };
  for (let k = 0; k < plan.n; k += 2) { const w = frameCheck(plan, k); if (w.d < min.d) min = { d: w.d, why: w.why, t: k * CELL_DT / 1000 }; }
  ROBOTS.forEach((r, i) => poseRobot(r, keep[i])); swapLight(CUR); apply(); return { ok: min.d >= 0, min: min.d, at: min.t, where: min.why, seconds: plan.n * CELL_DT / 1000 }; }
async function playCell() { if (playing || !CUR) return { ok: false, error: 'busy' }; const plan = planCell(); if (plan.error) { swapLight(CUR); return { ok: false, error: plan.error }; }
  playing = true; stopFlag = false; const t0 = performance.now(); let hit = null, k = 0;
  for (;;) { k = Math.min(plan.n - 1, Math.floor((performance.now() - t0) / CELL_DT)); const w = frameCheck(plan, k); swapLight(CUR); apply(); if (w.d < 0) { hit = hit || { why: w.why, t: k * CELL_DT / 1000 }; if (st.stopOnHit) break; } if (k >= plan.n - 1 || stopFlag) break; await sleepFrame(); }
  swapLight(CUR); st.blocked = hit && st.stopOnHit ? hit.why : ''; apply(); playing = false; save(); return { ok: !hit, hit, seconds: k * CELL_DT / 1000 }; }
function progItems(r) { const list = r === CUR ? trajs : r.trajs; return [['', T('대기', 'Wait')], ['all', T('전체 궤적', 'All trajectories')]].concat(list.map(t => [String(t.id), t.name])); }
/* ───── 환경·치구 충돌 (캡슐 ↔ 삼각형, 상자 나무) ───── */
function bvhOf(o) { if (o.bvh) return o.bvh; const tr = [];
  o.group.children.forEach(m => { const g = m.geometry; if (!g || !g.attributes.position) return; const p = g.attributes.position.array, ix = g.index ? g.index.array : null, n = ix ? ix.length : p.length / 3;
    for (let i = 0; i < n; i++) { const k = (ix ? ix[i] : i) * 3; tr.push(p[k], p[k + 1], p[k + 2]); } });
  const T9 = new Float32Array(tr), N = T9.length / 9, idx = new Uint32Array(N), cen = new Float32Array(N * 3); for (let i = 0; i < N; i++) { idx[i] = i; for (let k = 0; k < 3; k++) cen[i * 3 + k] = (T9[i * 9 + k] + T9[i * 9 + 3 + k] + T9[i * 9 + 6 + k]) / 3; }
  const mk = (s, e) => { const b = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = s; i < e; i++) { const t = idx[i] * 9; for (let v = 0; v < 9; v++) { const k = v % 3, x = T9[t + v]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; } }
    const nd = { b, s, e, l: null, r: null }; if (e - s <= 6) return nd; const ax = (b[3] - b[0] >= b[4] - b[1] && b[3] - b[0] >= b[5] - b[2]) ? 0 : (b[4] - b[1] >= b[5] - b[2] ? 1 : 2), mid = (b[ax] + b[ax + 3]) / 2; let i = s, j = e - 1;
    while (i <= j) { if (cen[idx[i] * 3 + ax] < mid) i++; else { const t = idx[i]; idx[i] = idx[j]; idx[j] = t; j--; } } if (i === s || i === e) i = (s + e) >> 1; nd.l = mk(s, i); nd.r = mk(i, e); return nd; };
  return (o.bvh = { T9, idx, root: N ? mk(0, N) : null, N }); }
function ptTri2(p, T9, t) { const ax = T9[t], ay = T9[t + 1], az = T9[t + 2], abx = T9[t + 3] - ax, aby = T9[t + 4] - ay, abz = T9[t + 5] - az, acx = T9[t + 6] - ax, acy = T9[t + 7] - ay, acz = T9[t + 8] - az, apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz; let u, v;
  if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; } else { const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; } else { const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; } else { const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
      if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; } else { const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); } else { const va = d3 * d6 - d5 * d4;
        if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 1 - w; v = w; } else { const dn = 1 / (va + vb + vc); u = vb * dn; v = vc * dn; } } } } } }
  const x = apx - abx * u - acx * v, y = apy - aby * u - acy * v, z = apz - abz * u - acz * v; return x * x + y * y + z * z; }
function segSeg2(p, q, T9, a, b) { const d1x = q[0] - p[0], d1y = q[1] - p[1], d1z = q[2] - p[2], d2x = T9[b] - T9[a], d2y = T9[b + 1] - T9[a + 1], d2z = T9[b + 2] - T9[a + 2], rx = p[0] - T9[a], ry = p[1] - T9[a + 1], rz = p[2] - T9[a + 2];
  const A = d1x * d1x + d1y * d1y + d1z * d1z, E = d2x * d2x + d2y * d2y + d2z * d2z, Fv = d2x * rx + d2y * ry + d2z * rz; let s, t;
  if (A <= 1e-12 && E <= 1e-12) { s = 0; t = 0; } else if (A <= 1e-12) { s = 0; t = Math.max(0, Math.min(1, Fv / E)); } else { const C = d1x * rx + d1y * ry + d1z * rz; if (E <= 1e-12) { t = 0; s = Math.max(0, Math.min(1, -C / A)); } else { const B = d1x * d2x + d1y * d2y + d1z * d2z, dn = A * E - B * B; s = dn > 1e-12 ? Math.max(0, Math.min(1, (B * Fv - C * E) / dn)) : 0; t = (B * s + Fv) / E; if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -C / A)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (B - C) / A)); } } }
  const x = rx + d1x * s - d2x * t, y = ry + d1y * s - d2y * t, z = rz + d1z * s - d2z * t; return x * x + y * y + z * z; }
function segHitsTri(p, q, T9, t) { const e1x = T9[t + 3] - T9[t], e1y = T9[t + 4] - T9[t + 1], e1z = T9[t + 5] - T9[t + 2], e2x = T9[t + 6] - T9[t], e2y = T9[t + 7] - T9[t + 1], e2z = T9[t + 8] - T9[t + 2], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, a = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(a) < 1e-12) return false; const f = 1 / a, sx = p[0] - T9[t], sy = p[1] - T9[t + 1], sz = p[2] - T9[t + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) return false; const w = f * (e2x * qx + e2y * qy + e2z * qz); return w >= 0 && w <= 1; }
function segTri2(p, q, T9, t) { if (segHitsTri(p, q, T9, t)) return 0; return Math.min(ptTri2(p, T9, t), ptTri2(q, T9, t), segSeg2(p, q, T9, t, t + 3), segSeg2(p, q, T9, t + 3, t + 6), segSeg2(p, q, T9, t + 6, t)); }
/** 선분 p-q (물체 자기 좌표) 에서 물체 삼각형까지 가장 가까운 거리. cap 보다 멀면 cap */
function bvhDist(bv, p, q, cap) { if (!bv.root) return cap; let best = cap * cap; const lo = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])], hi = [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])];
  const lb = b => { let s = 0; for (let k = 0; k < 3; k++) { const d = Math.max(b[k] - hi[k], lo[k] - b[k + 3], 0); s += d * d; } return s; };
  const go = nd => { if (lb(nd.b) >= best) return; if (!nd.l) { for (let i = nd.s; i < nd.e; i++) { const d = segTri2(p, q, bv.T9, bv.idx[i] * 9); if (d < best) best = d; } return; } const a = lb(nd.l.b), b = lb(nd.r.b); if (a < b) { go(nd.l); go(nd.r); } else { go(nd.r); go(nd.l); } };
  go(bv.root); return Math.sqrt(best); }
const objM = o => objPoseM(o).scale(new THREE.Vector3(o.scale || 1, o.scale || 1, o.scale || 1));
/** 로봇 캡슐(받침 기둥 빼고)과 끝단 툴 → 셀 좌표의 [이름, a, b, 반경] */
function movingCaps(P, q, all) { const out = [], mm = mountM(), W = v => v.clone().applyMatrix4(mm), caps = R.collision && R.collision.capsules;
  if (caps && caps.length) caps.forEach(c => { if (c.a === 0 && !all) return; let a = P[Math.min(c.a, P.length - 1)], b = P[Math.min(c.b, P.length - 1)];
    if (c.b >= P.length - 1) { const len = a.distanceTo(b); if (len < 1e-6) return; const dir = b.clone().sub(a).multiplyScalar(1 / len); b = b.clone().addScaledVector(dir, -Math.min(c.r, len)); if (len < c.r) a = b; }   // 끝이 TCP 인 캡슐은 끝 반구가 TCP 에 딱 닿게 줄인다 (공구 끝이 면에 닿는 것은 충돌이 아님)
    out.push([c.name, W(a), W(b), c.r]); });
  else for (let i = 2; i < P.length - 1; i++) out.push([T('링크 ', 'Link ') + (i - 1), W(P[i - 1]), W(P[i]), 45]);
  const fm = M4().copy(mm).multiply(flangeM(q)); objs.forEach(o => { if (o.attach !== 'flange' || o.nocol || o.rob !== KUID) return; const bv = bvhOf(o); if (!bv.root) return; const b = bv.root.b, sz = [b[3] - b[0], b[4] - b[1], b[5] - b[2]], ax = sz[0] >= sz[1] && sz[0] >= sz[2] ? 0 : sz[1] >= sz[2] ? 1 : 2, o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
    const r = Math.hypot(sz[o1], sz[o2]) / 2, half = Math.max(0, sz[ax] / 2 - r), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2], a0 = c.slice(), a1 = c.slice(); a0[ax] -= half; a1[ax] += half; const m = M4().copy(fm).multiply(objM(o));
    out.push([o.name, new THREE.Vector3(a0[0], a0[1], a0[2]).applyMatrix4(m), new THREE.Vector3(a1[0], a1[1], a1[2]).applyMatrix4(m), r * (o.scale || 1)]); }); return out; }
function envCheck(P, q) { const env = objs.filter(o => o.attach === 'world' && !o.nocol); if (!env.length) return null; const caps = movingCaps(P, q), res = { d: 1e9, a: '', b: '' }, CAP = 400;
  env.forEach(o => { const bv = bvhOf(o); if (!bv.root) return; const inv = objM(o).invert(), s = o.scale || 1;
    caps.forEach(c => { const a = c[1].clone().applyMatrix4(inv), b = c[2].clone().applyMatrix4(inv), lim = Math.min(CAP, Math.max(1, res.d + c[3])) / s, d = bvhDist(bv, [a.x, a.y, a.z], [b.x, b.y, b.z], lim) * s - c[3]; if (d < res.d) { res.d = d; res.a = c[0]; res.b = o.name; } }); });
  if (res.d > CAP - 1) res.far = true; return res; }
const ENV_TOL = 0.5;                               // 이만큼 파고든 것까지는 닿은 것으로 봄 (mm)
const hitDepth = k => Math.min(k.env ? k.env.d + ENV_TOL : 1e9, k.self ? k.self.d : 1e9, st.mount === 'floor' ? k.floor : 1e9);

/* ───── 3D 화면 ───── */
let rd, scene, cam, robG, linkG = [], flG, tcpAx, ghostG = null, ghostL = [], envG, reachG, capG, pathLine, view, cv3;
let az = -0.9, el = 0.42, dist = 3200; const tgt = { x: 0, y: 0, z: 400 };
function dec(b, Ty) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Ty(u.buffer); }
function geomOf(l, scale) { const q = dec(l.p, Int16Array), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = q[i] / scale; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(new THREE.BufferAttribute(l.i32 ? dec(l.i, Uint32Array) : dec(l.i, Uint16Array), 1)); if (l.flat) { const g2 = g.toNonIndexed(); g2.computeVertexNormals(); return g2; } g.computeVertexNormals(); return g; }
const mat = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
function buildRobot(material) { const g = new THREE.Group(), L = []; const zero = chain(R.joints.map(() => 0)), base0 = R.mesh.frame === 'base0';
  R.mesh.links.forEach((l, idx) => { const m = new THREE.Mesh(geomOf(l, R.mesh.scale || 20), material || (l.rgb != null ? mat(l.rgb) : null) || mat(isMachine() ? [0x8f9aa6, 0xd9dee4, 0x3f6fb5, 0xe9edf0, 0xb9c0c8][l.link] || 0xdfe4e8 : isScara() ? [0xe9edf0, 0xdfe4e8, 0xdfe4e8, 0, 0x9aa3ab][l.link] || 0xdfe4e8 : (idx % 2 ? 0xdfe5ec : 0xeef1f5)));
    m.matrixAutoUpdate = false; m.userData = { link: l.link, pre: l.link > 0 && base0 ? zero[l.link - 1].clone().invert() : M4() }; g.add(m); L.push(m); });
  return { g, L }; }
function poseSet(L, q) { const c = chain(q); L.forEach(m => { const k = m.userData.link; m.matrix.copy(k > 0 ? c[k - 1].clone().multiply(m.userData.pre) : M4()); m.matrixWorldNeedsUpdate = true; }); }
function triad(len) { const g = new THREE.Group(); [[1, 0, 0, 0xe2382d], [0, 1, 0, 0x2ea043], [0, 0, 1, 0x2f6fde]].forEach(a => { g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(a[0] * len, a[1] * len, a[2] * len)]), new THREE.LineBasicMaterial({ color: a[3] }))); }); return g; }
function circle(r, z, col) { const p = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2; p.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z)); } return new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: col })); }
function initScene() {
  view = document.createElement('div'); view.id = 'rbview';
  view.innerHTML = '<canvas></canvas><div id="rbtree"></div><div id="rbread"></div><div id="rbpill"></div><div id="rbhint"></div>';
  document.querySelector('#view').append(view); cv3 = view.querySelector('canvas'); treeEl = view.querySelector('#rbtree'); ['click', 'dblclick'].forEach(ev => treeEl.addEventListener(ev, e => { if (e.target.closest('.r')) e.stopPropagation(); }));   // 줄을 누른 것이 본체의 트리 조작(확대·이동) 켜기로 넘어가지 않게
  rd = new THREE.WebGLRenderer({ canvas: cv3, antialias: true, alpha: true, preserveDrawingBuffer: true }); rd.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); rd.setClearColor(0, 0);
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1, 10, 60000); cam.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556680, 0.9)); const dl = new THREE.DirectionalLight(0xffffff, 0.55); dl.position.set(-1500, -2500, 4000); scene.add(dl); const d2 = new THREE.DirectionalLight(0xffffff, 0.25); d2.position.set(2500, 2000, 1500); scene.add(d2);
  const grid = gridObj = new THREE.GridHelper(4000, 20, 0xffffff, 0xffffff); grid.rotation.x = Math.PI / 2; grid.material.transparent = true; grid.material.opacity = 0.28; scene.add(grid);
  scene.add(triadObj = triad(150)); envG = new THREE.Group(); scene.add(envG);
  pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xea580c })); scene.add(pathLine);
  pathL = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xea580c })); scene.add(pathL); pathJ = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x22d3ee })); scene.add(pathJ);
  let drag = null; const P = new Map();
  cv3.addEventListener('contextmenu', e => e.preventDefault());
  cv3.addEventListener('pointerdown', e => { cv3.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); const ms = e.pointerType === 'mouse'; drag = ms && e.button === 0 ? null : { x: e.clientX, y: e.clientY, pan: e.button === 1 || (ms && e.shiftKey), pd: 0 }; if (!drag) P.delete(e.pointerId); e.preventDefault(); });
  cv3.addEventListener('pointermove', e => { if (!drag || !P.has(e.pointerId)) return; const pr = P.get(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 2) { const a = [...P.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (drag.pd) dist = Math.max(300, Math.min(30000, dist * drag.pd / d)); drag.pd = d; camUpd(); return; }
    const dx = e.clientX - pr[0], dy = e.clientY - pr[1];
    if (drag.pan) { const k = dist / cv3.clientHeight * 0.6, ca = Math.cos(az), sa = Math.sin(az); tgt.x -= dx * k * ca; tgt.y -= dx * k * sa; tgt.z += dy * k; } else { az -= dx * 0.008; el = Math.max(-1.55, Math.min(1.55, el + dy * 0.008)); } camUpd(); });
  const end = e => { P.delete(e.pointerId); if (!P.size) drag = null; else if (drag) drag.pd = 0; }; cv3.addEventListener('pointerup', end); cv3.addEventListener('pointercancel', end);
  cv3.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(300, Math.min(30000, dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); camUpd(); }, { passive: false });
  new ResizeObserver(resize).observe(view);
}
/* ───── Product 안에 겹쳐 보이기 (엔진 카메라를 따라감) ───── */
let treeEl = null, OV = false, ECAM = null, gridObj = null, triadObj = null, cadTimer = 0, cadBusy = false, treeObs = null;
const OV_WB = ['rb', 'pd', 'asm', 'gsd'];
function camFromEngine() { if (!cam || !ECAM) return; const c = ECAM, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), t = c.t || [0, 0, 0], d = c.dist;
  cam.position.set(t[0] + d * cp * cy, t[1] + d * cp * sy, t[2] + d * sp); cam.up.set(-sp * cy, -sp * sy, cp); cam.lookAt(t[0], t[1], t[2]);
  if (CTXM) { cam.updateMatrix(); const m = CTXM.clone().multiply(cam.matrix), sc = new THREE.Vector3(); m.decompose(cam.position, cam.quaternion, sc); }
  cam.fov = (c.fov || 0.6283) / D; cam.near = Math.max(d * 0.002, 0.05); cam.far = Math.max(d * 50, 5000); if (typeof manipG !== 'undefined' && manipG && manipG.visible) { const k = Math.max(0.2, Math.min(12, d * 0.0009)); manipG.scale.set(k, k, k); manipG.updateMatrixWorld(true); }
  cam.updateProjectionMatrix(); draw3(); }
function setOverlay(on) { OV = on; if (!view) return; view.classList.toggle('ov', on); const vw = $id('view'); if (vw) vw.classList.toggle('rbov', on); if (gridObj) gridObj.visible = !on; if (triadObj) triadObj.visible = !on;
  if (on) { mountTree(); if (!treeObs && $id('tree')) { treeObs = new MutationObserver(ms => { mountTree(); const rn = $id('rbnode'); if (ms.some(m => !(rn && (m.target === rn || rn.contains(m.target))) && !(m.addedNodes.length + m.removedNodes.length === 1 && (m.addedNodes[0] || m.removedNodes[0]) === rn))) cadSoon(S.wb === 'rb' ? 2500 : 600); }); treeObs.observe($id('tree'), { childList: true, subtree: true }); } cadSoon(300); refreshTree(); }
  else { const t = treeEl; if (t && t.parentNode !== view) view.prepend(t); const n = $id('rbnode'); if (n) n.remove(); } syncWB(); }
/** Product 트리 맨 아래에 RobotCell 줄을 붙인다 (트리가 다시 그려질 때마다) */
function mountTree() { if (!OV || !started) return; const box = $id('tree'), t = treeEl; if (!box || !t) return;
  /* RobotCell 줄은 그 셀의 Product 트리에만 붙인다. 도면 등 다른 문서·작업대에서는 붙이지 않는다 (대표님 12/06: 도면 트리 아래에서 깜빡임) */
  if (!(ovWB() && cellHere())) { const n0 = $id('rbnode'); if (n0) { if (t.parentNode === n0 && view) view.prepend(t); n0.remove(); } return; } const host = box.querySelector(':scope>ul>li>ul') || box.querySelector(':scope>ul'); if (!host) return;
  let n = $id('rbnode'); if (n && n.parentNode === host && host.lastElementChild === n && t.parentNode === n) return; if (!n) { n = document.createElement('li'); n.id = 'rbnode'; } n.append(t); host.append(n); }
function cadSig(p) { let a = 0, b = 0; for (let i = 0; i < p.length; i++) { const v = p[i]; a += v * ((i % 7) + 1); b += v * ((i % 13) + 1); } return a.toFixed(2) + '/' + b.toFixed(2); }
/** 엔진 쪽 파트가 옮겨지거나 바뀌면 깊이(가림) 메쉬를 곧 다시 받는다. 몰아서 한 번씩만 */
let liveT = 0, liveSig = '', liveAgain = false, CTXM = null;
function cadLive(ms) { if (!OV || !R || SOLO) return; if (liveT) { liveAgain = true; return; } liveT = setTimeout(() => { liveT = 0; if (cadBusy) { cadLive(200); return; } syncCad(true); if (liveAgain) { liveAgain = false; cadLive(300); } }, ms || 220); }
function cadWatch() { if (!OV || !R || !window.SW || !SW.state) return; let g = ''; try { const x = SW.state() || {}, e = x.ext || {}; g = JSON.stringify([x.doc, x.wb, x.tree, e.asm && [e.asm.comps, e.asm.instances, e.asm.rows, e.asm.constraints, e.asm.hidden, e.asm.ctx, e.asm.scene], e.part && e.part.features, x.hidden, x.rev]); } catch (e) { } const t = $id('tree'); if (t) { const c = t.cloneNode(true), rn = c.querySelector('#rbnode'); if (rn) rn.remove(); g += '|' + c.textContent.length + ':' + c.querySelectorAll('.hid,.hidden,[data-hid]').length; } if (CTXM) { let c = null; try { const e = (SW.state() || {}).ext || {}; c = e.asm && e.asm.ctx; } catch (e) { } if (!c) { CTXM = null; camFromEngine(); } }
  if (g !== liveSig) { liveSig = g; cadLive(220); } }
function cadSoon(ms) { clearTimeout(cadTimer); cadTimer = setTimeout(() => syncCad(true), ms); }
/** Product 의 형상을 받아 환경(충돌·가림)으로 쓴다. 화면에는 엔진이 그리므로 여기서는 깊이만 쓴다 */
let meshOp = null, meshWait = 0, meshQuiet = true;      // null = 아직 모름, true = 엔진이 robot mesh 를 내줌, false = 없음(STL 저장 길로)
function useCad(u8, name, quiet) { const drop = () => { const o = objs.find(x => x.cad); if (o) { o.group.parent && o.group.parent.remove(o.group); objs.splice(objs.indexOf(o), 1); } };
  try { const pos = u8 && u8.length ? parseSTL(u8) : new Float32Array(0), sig = pos.length + ':' + cadSig(pos), cur = objs.find(x => x.cad);
    if (cur && cur.sig === sig) { if (!quiet) tell(T('Product 형상이 그대로입니다', 'The Product geometry is unchanged')); return; } drop(); if (!pos.length) { apply(); return; }
    const o = addObject(String(name || 'Product').replace(/\.[^.]+$/, ''), [{ pos }], 'world'); o.cad = true; o.sig = sig; { const ms = []; o.group.traverse(m => { if (m.material) { m.material.colorWrite = false; if (m.isMesh) { m.renderOrder = -10; ms.push(m); } } });      /* 깊이만 쓰는 제품 형상은 반드시 로봇·기계보다 먼저 그린다. 뒤에 그려지면 앞에 있는 제품이 기계 그림에 덮였다(보는 방향에 따라 보였다 안 보였다 한 원인) */
      /* 로봇·기계 뒤(속)에 가려진 제품 자리는 겹친 그림을 옅게 해 엔진의 제품이 비쳐 보이게 한다 (대표님 12/06 "제품이 자꾸 가려서 안 보인다") */
      const xm = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false, depthFunc: THREE.GreaterDepth, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor });
      ms.forEach(m => { const x = new THREE.Mesh(m.geometry, xm); x.userData.nopick = true; x.userData.xray = true; x.renderOrder = 8; m.add(x); }); } refreshTree(); if (cellRedraw) cellRedraw(); apply(); if (!quiet) tell(T('Product 형상을 환경으로 읽었습니다: ', 'Product geometry read as the environment: ') + o.tris.toLocaleString() + T(' 삼각형', ' triangles')); }
  catch (e) { if (!quiet) tell(T('Product 형상을 읽지 못했습니다', 'Could not read the Product geometry')); } }
const b64u8 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
/** 엔진이 내주는 조립 메쉬 (STL 바이트 base64). m = {name, b64} 또는 base64 글 */
window.nativeRobotMesh = m => { clearTimeout(meshWait); meshOp = true; cadBusy = false; if (!OV || !R || !cellHere()) return; if (m && m.err) { useCad(null, '', true); return; }      /* 형상이 없다는 답이면 옛 가림 형상을 지운다 (지운 파트가 회색으로 남아 보이던 것) */
  let b = typeof m === 'string' ? m : m && (m.b64 || m.stl);
  /* 조립 안에서 파트를 고치는 중(제자리 편집)에는 엔진이 파트 자기 좌표의 형상만 내준다. 조립 좌표라고 밝힌 것(frame 'asm')이 아니면 가림에 쓰지 않는다 — 엉뚱한 자리에 구멍이 뚫려 보이지 않게 */
  let ctx = null; try { const e = (SW.state() || {}).ext || {}; ctx = e.asm && e.asm.ctx; } catch (e) { } if (ctx && !(m && m.frame === 'asm')) b = null;
  { let M = null; const a = ctx && m && m.frame === 'asm' && m.inst; if (a && a.length === 16 && a.every(isFinite)) { M = new THREE.Matrix4().fromArray(a); const I = new THREE.Matrix4(); if (M.elements.every((v, i) => Math.abs(v - I.elements[i]) < 1e-6)) M = null; } const ch = !!M !== !!CTXM || (M && !M.equals(CTXM)); CTXM = M; if (ch) camFromEngine(); }
  useCad(b ? b64u8(b) : null, m && m.name, meshQuiet); };
function syncCadStl(quiet) { const old = window.nativeFile; let done = false; const back = () => { if (window.nativeFile === hook) window.nativeFile = old; cadBusy = false; };
  const hook = f => { if (done) return old && old(f); if (!/\.stl$/i.test((f && f.name) || '')) return old && old(f); done = true; back(); useCad(b64u8(f.b64), f.name, quiet); };
  window.nativeFile = hook; try { SW.send({ t: 'save', ext: 'stl', quiet: true }); } catch (e) { back(); return; } setTimeout(() => { if (!done) { done = true; back(); } }, 6000); }
/** Product 의 형상을 받아 환경(충돌·가림)으로 쓴다. 화면에는 엔진이 그리므로 여기서는 깊이만 쓴다 */
function syncCad(quiet) { if (!OV || !R || cadBusy || playing || !cellHere() || !window.SW || !SW.send) return; cadBusy = true; meshQuiet = quiet; if (meshOp === false) return syncCadStl(quiet);
  try { SW.send({ t: 'robot', op: 'mesh' }); } catch (e) { } clearTimeout(meshWait); meshWait = setTimeout(() => { if (meshOp === null) meshOp = false; if (meshOp === false) syncCadStl(quiet); else cadBusy = false; }, 900); }
window.nativeCamFull = c => { if (!c || !isFinite(c.dist)) return; ECAM = c; if (SOLO) return; if (!OV && view) setOverlay(true); else camFromEngine(); };
function resize() { if (!rd) return; const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; rd.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw3(); }
function camUpd() { if (OV) return camFromEngine(); const ce = Math.cos(el); cam.position.set(tgt.x + dist * ce * Math.sin(az), tgt.y - dist * ce * Math.cos(az), tgt.z + dist * Math.sin(el)); cam.up.set(0, 0, 1); if (Math.abs(el) > 1.5) cam.up.set(-Math.sin(az), Math.cos(az), 0); cam.lookAt(tgt.x, tgt.y, tgt.z); draw3(); }
function draw3() { if (rd && (S.wb === 'rb' || (OV && view && !view.hidden))) rd.render(scene, cam); }
function viewPreset(k) { if (!rd) return; if (k === 'view_fit_all') { const r = R ? R.reachMm : 900; tgt.x = st.base[0]; tgt.y = st.base[1]; tgt.z = st.base[2] + r * 0.45; dist = r * 3.6; } else { const v = { view_iso: [-0.9, 0.42], view_front: [0, 0], view_top: [0, 1.55], view_right: [Math.PI / 2, 0] }[k]; az = v[0]; el = v[1]; } camUpd(); tell(LABEL[k] || k); }
/** 로봇 베이스(원점)의 기준 평면과 좌표축. 이 평면을 Product 의 면에 붙여 위치를 정한다 */
function baseFrame() { const g = new THREE.Group(), s = 170; g.name = 'rbbase'; g.visible = st.showBase !== false; const c = [[-s, -s], [s, -s], [s, s], [-s, s]].map(p => new THREE.Vector3(p[0], p[1], 0));
  [[0, 0, 0], [0, Math.PI / 2, 0], [Math.PI / 2, 0, 0]].forEach((r, i) => { const k = i ? 0.62 : 1, p = new THREE.Group(); p.name = 'pl' + i; p.rotation.set(r[0], r[1], r[2]); if (i) p.position.set(i === 1 ? 0 : 0, 0, 0);
    p.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c.map(v => v.clone().multiplyScalar(k))), new THREE.LineBasicMaterial({ color: 0xfbbf24 })));
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(s * 2 * k, s * 2 * k), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: i ? 0.07 : 0.13, side: THREE.DoubleSide, depthWrite: false })); pl.userData.nopick = true; pl.userData.op = i ? 0.07 : 0.13; p.add(pl); g.add(p); });
  g.add(triad(s * 1.25)); return g; }
const PLN = ['xy plane', 'yz plane', 'zx plane'];
/** 로봇의 기준 평면 i(0 xy, 1 yz, 2 zx)를 찍은 면에 맞춘다. 가장 작게 돌려 평행하게 한 뒤 법선 방향으로만 옮기므로, 서로 직각인 면에 차례로 맞추면 앞의 맞춤이 유지된다 */
function alignPlane(i, a, n, name) { const M = mountM(), q = new THREE.Quaternion().setFromRotationMatrix(M), ax = new THREE.Vector3().setFromMatrixColumn(M, [2, 0, 1][i]).normalize(), nn = new THREE.Vector3(n[0], n[1], n[2]).normalize(), t = nn.clone(); if (i !== 0 && ax.dot(t) < 0) t.negate();
  q.premultiply(new THREE.Quaternion().setFromUnitVectors(ax, t)).normalize(); const b = new THREE.Vector3(st.base[0], st.base[1], st.base[2]), off = i === 0 ? (+st.off || 0) : 0, tg = new THREE.Vector3(a[0], a[1], a[2]).addScaledVector(nn, off); b.addScaledVector(t, tg.sub(b).dot(t));
  const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q); st.quat = [q.x, q.y, q.z, q.w].map(v => +v.toFixed(7)); st.yaw = 0; st.mount = 'face'; st.nrm = [z.x, z.y, z.z].map(v => +v.toFixed(6)); st.base = [b.x, b.y, b.z].map(v => +v.toFixed(3));
  const tag = PLN[i].slice(0, 2) + ' = ' + String(name || '').replace(/\\/g, ' > '); st.on = (String(st.on || '').split(' · ').filter(x => x && /^(xy|yz|zx) = /.test(x) && x.slice(0, 2) !== PLN[i].slice(0, 2)).concat(name ? [tag] : [])).join(' · ');
  apply(); drawPath(); stash(); refreshTree(); rebuildWins(); save(); tell((CUR ? CUR.name : 'Robot') + ' ' + PLN[i] + T(' 을 면에 맞췄습니다 · 베이스 ', ' aligned to the face · base ') + st.base.map(f1).join(', ')); return { ok: true, base: st.base.slice(), normal: st.nrm.slice() }; }
function showBaseUpd() { ROBOTS.forEach(r => { const g = r === CUR ? robG : r.robG, b = g && g.getObjectByName('rbbase'); if (b) b.visible = st.showBase !== false; }); draw3(); }
/** 찍은 점에서 가장 가까운 삼각형의 법선 (Product 형상·환경 물체에서) */
function faceNormal(a) { const p = new THREE.Vector3(a[0], a[1], a[2]), tri = new THREE.Triangle(), cp = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(); let best = 25, out = null;
  objs.forEach(o => { if (o.attach !== 'world') return; o.group.updateMatrixWorld(true); o.group.traverse(m => { if (!m.isMesh || m.userData.xray) return; const pos = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : pos.count, M = m.matrixWorld;
    for (let i = 0; i < n; i += 3) { A.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(M); B.fromBufferAttribute(pos, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(M); C.fromBufferAttribute(pos, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(M);
      tri.set(A, B, C); tri.closestPointToPoint(p, cp); const d = cp.distanceToSquared(p); if (d < best) { const nv = new THREE.Vector3(); tri.getNormal(nv); if (nv.lengthSq() > 0.5) { best = d; out = [nv.x, nv.y, nv.z]; } } } }); });
  return out; }
let pickOff = null;
function disarm() { if (pickOff) { pickOff(); pickOff = null; } }
/** 3D 에서 면(또는 점)을 찍어 활성 로봇의 베이스를 그 자리에 놓는다. mode 'face' = 베이스 평면을 면에 붙임, 'point' = 위치만 옮김 */
function armPick(mode, idx) { if (!OV || !window.SW || !SW.onPick) { tell(T('Product 와 함께 보이는 화면에서만 찍어 놓을 수 있습니다', 'Picking works only when the robot is shown inside the Product')); return false; } disarm();
  tell(mode === 'plane' ? PLN[idx] + T(' 을 맞출 면을 3D 에서 찍으십시오 (Esc 취소)', ': click the face to align it with (Esc cancels)') : mode === 'origin' ? T('작업 원점으로 삼을 점·모서리·면을 3D 에서 찍으십시오 (Esc 취소)', 'Click a point, edge or face in 3D to set the work origin (Esc cancels)') : mode === 'face' ? T('로봇을 놓을 면을 3D 에서 찍으십시오. 베이스 기준 평면이 그 면에 붙습니다 (Esc 취소)', 'Click a face in 3D. The robot base plane will sit on it (Esc cancels)') : T('로봇 베이스를 옮길 점·모서리·면을 3D 에서 찍으십시오 (Esc 취소)', 'Click a point, edge or face in 3D to move the robot base there (Esc cancels)'));
  pickOff = SW.onPick(p => { if (!p || !p.kind) return; const a = p.kind === 'edge' && Array.isArray(p.p) ? p.p : p.a; if (!Array.isArray(a) || a.length < 3) return; disarm(); placeAt(a, mode, p, idx); }); return true; }
/** 작업 원점(Work Origin): 기계·로봇 베이스 좌표로 둔다. 점을 찍거나, 지금 공구 끝을 원점으로 (조각기 DSP 의 XY→0·Z→0 과 같은 뜻) */
function setWO(v, why) { st.wo = v ? v.slice(0, 3).map(x => +(+x).toFixed(3)) : null; apply(); stash(); refreshTree(); rebuildWins(); save(); tell((CUR ? CUR.name : '') + (st.wo ? T(' 작업 원점: ', ' work origin: ') + st.wo.map(f1).join(', ') + (why ? ' · ' + why : '') : T(' 작업 원점을 지웠습니다', ' work origin cleared'))); return { ok: true, origin: st.wo }; }
function woFromWorld(a) { const v = new THREE.Vector3(a[0], a[1], a[2]).applyMatrix4(M4().copy(mountM()).invert()); return [v.x, v.y, v.z]; }
function woUpd() { ROBOTS.forEach(r => { const g = r === CUR ? robG : r.robG, w = r === CUR ? st.wo : r.st.wo; if (!g) return; let t = g.getObjectByName('rbwo'); if (!w) { if (t) g.remove(t); return; } if (!t) { t = triad(70); t.name = 'rbwo'; t.traverse(o => { o.userData.nopick = true; }); g.add(t); } t.position.set(w[0], w[1], w[2]); t.updateMatrix(); t.matrixWorldNeedsUpdate = true; }); }
function placeAt(a, mode, p, idx) { let n = null; p = p || {}; if (mode === 'origin') return setWO(woFromWorld(a), String(p.name || '').replace(/\\/g, ' > '));
  if (mode === 'face' || mode === 'plane') { n = Array.isArray(p.n) && p.n.length === 3 ? p.n.slice() : faceNormal(a); if (n && cam && OV) { const v = cam.position.clone().sub(new THREE.Vector3(a[0], a[1], a[2])); if (v.x * n[0] + v.y * n[1] + v.z * n[2] < 0) n = n.map(x => -x); }
    if (mode === 'plane') { if (!n) { tell(T('면의 방향을 알 수 없습니다. Product 형상을 받은 뒤 다시 찍어 주십시오', 'Face direction unknown. Try again after the Product geometry has loaded')); cadSoon(100); return { ok: false }; } return alignPlane(idx || 0, a, n, p.name); }
    if (n) { st.quat = null; st.nrm = n.map(x => +(+x).toFixed(6)); st.mount = 'face'; st.on = String(p.name || '').replace(/\\/g, ' > '); } }
  const o = n ? (+st.off || 0) : 0, k = n || [0, 0, 0]; st.base = [0, 1, 2].map(i => +(a[i] + k[i] * o).toFixed(3)); if (!n) st.off = 0;
  apply(); drawPath(); stash(); refreshTree(); rebuildWins(); save();
  tell((CUR ? CUR.name : 'Robot') + T(' 베이스를 옮겼습니다: ', ' base moved to ') + st.base.map(f1).join(', ') + (mode === 'face' ? (n ? T(' · 면 방향 ', ' · face normal ') + n.map(x => (+x).toFixed(2)).join(', ') + (st.on ? ' · ' + st.on : '') : T(' · 면 방향을 알 수 없어 위치만 옮겼습니다', ' · face direction unknown, moved the position only')) : '')); return { ok: true, base: st.base.slice(), normal: n }; }
function flipBase() { if (st.mount !== 'face' || !st.nrm) { tell(T('면을 찍어 놓은 로봇만 뒤집을 수 있습니다', 'Only a robot placed on a face can be flipped')); return; } const o = +st.off || 0; st.base = st.base.map((v, i) => +(v - 2 * o * st.nrm[i]).toFixed(3)); st.nrm = st.nrm.map(x => -x); if (st.quat) { const q = new THREE.Quaternion(st.quat[0], st.quat[1], st.quat[2], st.quat[3]).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)); st.quat = [q.x, q.y, q.z, q.w]; } apply(); drawPath(); stash(); refreshTree(); save(); }
function setOff(v) { v = +v || 0; const d = v - (+st.off || 0); st.off = v; if (st.mount === 'face' && st.nrm) st.base = st.base.map((b, i) => +(b + d * st.nrm[i]).toFixed(3)); apply(); drawPath(); }
addEventListener('keydown', e => { if (e.key === 'Escape' && pickOff) { disarm(); tell(T('찍기를 그만둡니다', 'Picking cancelled')); } });
/** 도면(Drafting)·엔진에 넘길 로봇 형상: 지금 자세 그대로, 조립 좌표(mm), 로봇마다 STL 한 벌.
 *  기준 평면·좌표축·도달 범위·충돌 캡슐·궤적 선은 빼고 링크와 플랜지에 붙인 툴만 담는다 */
function robotsSTL(only) { /* 도면(drw)에서는 활성 문서가 Drawing 이라 cellHere 가 거짓 → 셀이 문서에 묶여 있으면 내줌 */
  if (!scene || !R || EMPTY || (!cellHere() && !(typeof CELLDOC === 'string' && CELLDOC && S.wb === 'drw'))) return []; stash(); scene.updateMatrixWorld(true); const out = [], v = new THREE.Vector3();
  ROBOTS.filter(r => r.R && (!only || r.uid === only)).forEach(r => { const cur = r === CUR, g = cur ? robG : r.robG, skip = [cur ? reachG : r.reachG, cur ? capG : r.capG, cur ? tcpAx : r.tcpAx]; if (!g || (cur ? st.hid : r.st.hid)) return; const tri = [];
    g.traverse(m => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return; for (let o = m; o && o !== g; o = o.parent) if (o.name === 'rbbase' || skip.includes(o) || o.userData.nopick) return;
      const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count; for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); tri.push(v.x, v.y, v.z); } });
    const nt = Math.floor(tri.length / 9), u8 = new Uint8Array(84 + nt * 50), dv = new DataView(u8.buffer); dv.setUint32(80, nt, true);
    for (let i = 0; i < nt; i++) { const a = tri.slice(i * 9, i * 9 + 9), ux = a[3] - a[0], uy = a[4] - a[1], uz = a[5] - a[2], wx = a[6] - a[0], wy = a[7] - a[1], wz = a[8] - a[2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const b = 84 + i * 50; dv.setFloat32(b, nx, true); dv.setFloat32(b + 4, ny, true); dv.setFloat32(b + 8, nz, true); for (let k = 0; k < 9; k++) dv.setFloat32(b + 12 + k * 4, a[k], true); }
    out.push({ uid: r.uid, name: r.name, model: r.R.id, tris: nt, stl: u8 }); }); return out; }
const u8b64 = u => { let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(t); };
/** 엔진에 보냄: {t:'robot', op:'pose_mesh', doc, cell, items:[{name, model, tris, b64}]}. 엔진이 받으면 도면 투영·조립 메쉬에 넣는다 */
function sendPoseMesh() { const it = robotsSTL(); if (!window.SW || !SW.send || CELLDOC === undefined) return 0; SW.send({ t: 'robot', op: 'pose_mesh', doc: CELLDOC || null, cell: 'RobotCell.1', items: it.map(x => ({ name: x.name, model: x.model, tris: x.tris, b64: u8b64(x.stl) })) });
  /* 드래프팅 40판 창구: 도면 원본에 덧그릴 메쉬. 같은 이름은 바꿔 넣으므로 먼저 비우고 지금 있는 로봇만 보냄 */
  SW.send({ t: 'draft', c: 'extra_clear', doc: CELLDOC || undefined }); it.forEach(x => SW.send({ t: 'draft', c: 'extra_mesh', doc: CELLDOC || undefined, name: 'RobotCell.1/' + x.name, b64: u8b64(x.stl) })); return it.length; }
/** 3D 에서 왼쪽 클릭으로 로봇 고르기 (겹쳐 보일 때). 엔진의 선택은 그대로 둔다 */
function pickRobot(x, y) { if (!rd || !cam || !R || EMPTY) return null; const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam); scene.updateMatrixWorld(true); let best = null;
  ROBOTS.forEach(r => { const g = r === CUR ? robG : r.robG; if (!g || !g.visible) return; rc.intersectObject(g, true).forEach(h => { if (!h.object.isMesh || h.object.userData.nopick || !h.object.visible) return; let o = h.object, vis = true; while (o && o !== g) { if (!o.visible) vis = false; if (o.name === 'rbbase' || o === (r === CUR ? reachG : r.reachG) || o === (r === CUR ? capG : r.capG)) vis = false; o = o.parent; } if (vis && (!best || h.distance < best.d)) best = { r, d: h.distance }; }); });
  if (!best) return null; const cad = objs.find(o => o.cad); if (cad) { const h = rc.intersectObject(cad.group, true)[0]; if (h && h.distance < best.d) return null; } return best.r; }
/* Product·파트 줄을 두 번 누르면 Robot 작업대에서 나가 어셈블리(또는 그 파트 편집)로 간다. 어셈블리가 상위다 */
document.addEventListener('dblclick', e => { if (typeof S === 'undefined' || S.wb !== 'rb' || !OV) return; const r = e.target.closest && e.target.closest('#tree .row'); if (!r || r.closest('#rbtree')) return; ENGWB = null; setTimeout(() => { if (S.wb === 'rb') setWB(REALWB && REALWB !== 'rb' && WB[REALWB] ? REALWB : 'asm'); }, 120); }, true);
/** 어셈블리 Manipulation 창이 열려 있을 때 로봇을 파트처럼 끌어 옮기기·돌리기 (대표님 12/05).
 *  창의 방식(AlongX·Y·Z, PlaneXY·YZ·XZ, RotX·Y·Z)을 그대로 읽어 로봇 베이스에 적용한다. 축은 조립 좌표축 */
const manipDlg = () => { try { const n = window.SW && SW.state && SW.state(), d = n && n.ext && n.ext.asm && n.ext.asm.dlg; return d && d.kind === 'AsmManipulation' ? d : null; } catch (e) { return null; } };
/** 자리 파트(carrier): 어셈블리 구속을 로봇·기계에 쓰기 위한 다리 (대표님 12/05 "로봇의 xy·yz·zx plane 에 맞추어 구속").
 *  어셈블리(asm.rs)가 로봇마다 빈 부품 인스턴스(xy·yz·zx plane 만 있음)를 두고 그 자세를 상태로 내준다: ext.asm.carriers = [{key, comp, m:[16], planes?:[id,id,id]}].
 *  구속·Update 로 그 인스턴스가 움직이면 로봇이 따라가고, 로봇 쪽에서 옮기면(면에 놓기·조작 창·좌표 입력) 인스턴스 자세를 고쳐 보낸다.
 *  보냄: SW.send({t:'asm', op:'carrier', key, label, m}) 만들기 · {op:'carrierPose', key, m} 자세 · {op:'carrierDel', key} 지우기.  m = 열 우선 4×4, 조립 좌표 mm.
 *  상태에 carriers 가 없으면(옛 엔진) 아무 일도 하지 않는다 */
const CARR = {};
const carrList = () => { try { const a = SW.state().ext.asm; return a && Array.isArray(a.carriers) ? a.carriers : null; } catch (e) { return null; } };
const mNear = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 16 && b.length === 16 && a.every((v, i) => Math.abs(v - b[i]) < (i > 11 && i < 15 ? 5e-3 : 2e-4));
function poseFromM(r, m) { const M = M4().fromArray(m), q = new THREE.Quaternion().setFromRotationMatrix(M).normalize(), z = new THREE.Vector3(0, 0, 1).applyQuaternion(q), s2 = r === CUR ? st : r.st;
  s2.base = [m[12], m[13], m[14]].map(v => +(+v).toFixed(3)); s2.quat = [q.x, q.y, q.z, q.w].map(v => +v.toFixed(7)); s2.yaw = 0; s2.mount = 'face'; s2.nrm = [z.x, z.y, z.z].map(v => +v.toFixed(6));
  if (r === CUR) { apply(); drawPath(); stash(); } else { stash(); poseRobot(r, r.st.q); swapLight(CUR); draw3(); } }
function carrSync() { const L = carrList(); if (!L || !R || !OV || !window.THREE || playing || typeof CELLDOC !== 'string' || !CELLDOC || !cellHere()) return false; const rs = EMPTY ? [] : ROBOTS.filter(r => r.R), send = o => SW.send(Object.assign({ t: 'asm' }, o)); let moved = false;
  rs.forEach(r => { const mine = mountM(r === CUR ? st : r.st).elements.map(v => +v.toFixed(5)), c = L.find(x => x.key === r.name), label = r.name + ': ' + r.R.title;
    if (!c) { if (CARR[r.name] !== 'asked') { CARR[r.name] = 'asked'; send({ op: 'carrier', key: r.name, label, m: mine }); } return; }
    const last = CARR[r.name]; if (!Array.isArray(last)) { CARR[r.name] = mine; if (!mNear(c.m, mine)) send({ op: 'carrierPose', key: r.name, m: mine }); return; }
    if (!mNear(c.m, last)) { poseFromM(r, c.m); CARR[r.name] = c.m.slice(); moved = true; }           // 어셈블리가 옮김(구속·Update) → 로봇이 따라감
    else if (!mNear(mine, last)) { CARR[r.name] = mine; send({ op: 'carrierPose', key: r.name, m: mine }); } });   // 로봇 쪽에서 옮김 → 인스턴스 자세 고침
  if (moved) { cellHistFollow(L); refreshTree(); rebuildWins(); try { localStorage.setItem(LSKEY + '.t', String(Date.now())); } catch (e) { } manipGizmo(); } return true; }
const carrOf = r => { const L = carrList(); return (L && r && L.find(x => x.key === r.name)) || null; };
/** Manipulation 방향 표시 (파트와 같은 뜻·같은 색): 축 = 양쪽 화살표, 평면 = 반투명 판 + 두 축 화살표, 회전 = 축선 + 둥근 화살표. 활성 로봇·기계의 베이스 자리에 그림 */
let manipG = null, manipKey = '';
let MANIPR = false, manipSelSig = '';
/* RobotCell 통째로 옮기기 (대표님 12/06 11:46 "매니퓰레이션으로 로봇 셀 자체를 통으로 옮기려는데 안 옮겨진다"): RobotCell 줄을 고르고 조작 창을 쓰면
   셀 안 로봇·기계 모두와 환경·치구가 한 덩어리로 화살표·평면·회전을 따른다. 기준점 = 로봇·기계 베이스의 가운데.
   되돌리기는 조립의 Ctrl+Z 에 묶는다: 끌기 시작 때 {op:'carrierMark'} 로 조립에 되돌리기 자리를 하나 만들고, 되돌리면 자리 부품(carrier)이 돌아가 로봇이 따라온다.
   환경·치구는 자리 부품이 없으므로 CHIST 에 앞뒤 자세를 적어 두고, 자리 부품이 그 앞/뒤 자세로 돌아오면 함께 돌린다 */
let MANIPC = false; const CHIST = [];
const cellRobots = () => (EMPTY ? [] : ROBOTS.filter(r => r.R)), stOf = r => (r === CUR ? st : r.st);
const cellEnv = () => objs.filter(o => o.attach === 'world' && !o.cad);
function cellOn() { return !!(MANIPC && SEL && SEL.k === 'cell' && R && !EMPTY && OV && cellHere() && S.wb !== 'rb' && !SOLO && manipDlg()); }
function cellPivot() { const rs = cellRobots(); if (!rs.length) return null; const p = new THREE.Vector3(); rs.forEach(r => { const b = stOf(r).base; p.x += +b[0] || 0; p.y += +b[1] || 0; p.z += +b[2] || 0; }); return p.multiplyScalar(1 / rs.length); }
const gizmoAt = () => (cellOn() && cellPivot()) || new THREE.Vector3(st.base[0], st.base[1], st.base[2]);
/** 조작 한 걸음을 셀 전체의 강체 변환(조립 좌표)으로. 돌림이면 기준점 둘레 */
function cellStep(mode, r0, r1, dx) { const B = cellPivot(); if (!B) return null; const AX = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) };
  const onLine = (ray, A) => { const w = B.clone().sub(ray.origin), ad = A.dot(ray.direction), den = 1 - ad * ad; return den < 1e-4 ? null : (ad * ray.direction.dot(w) - A.dot(w)) / den; };
  const onPlane = (ray, N) => { const dn = ray.direction.dot(N); if (Math.abs(dn) < 0.05) return null; const t = B.clone().sub(ray.origin).dot(N) / dn; return t > 0 ? ray.origin.clone().addScaledVector(ray.direction, t) : null; };
  if (/^Along/.test(mode)) { const A = AX[mode.slice(5)], a = onLine(r0, A), b = onLine(r1, A); if (a == null || b == null) return null; const v = A.clone().multiplyScalar(b - a); return { m: M4().makeTranslation(v.x, v.y, v.z), kind: 'T' }; }
  if (/^Plane/.test(mode)) { const N = AX[{ XY: 'Z', YZ: 'X', XZ: 'Y' }[mode.slice(5)]], a = onPlane(r0, N), b = onPlane(r1, N); if (!a || !b) return null; const v = b.sub(a); return { m: M4().makeTranslation(v.x, v.y, v.z), kind: 'T' }; }
  if (/^Rot/.test(mode)) { const ax = mode.slice(3), A = AX[ax], a = onPlane(r0, A), b = onPlane(r1, A); let ang; if (a && b && a.distanceTo(B) > 1 && b.distanceTo(B) > 1) { const u = a.sub(B), v = b.sub(B); ang = Math.atan2(u.clone().cross(v).dot(A), u.dot(v)); } else ang = dx * 0.01;
    if (!ang) return null; const m = M4().makeTranslation(B.x, B.y, B.z).multiply(M4().makeRotationAxis(A, ang)).multiply(M4().makeTranslation(-B.x, -B.y, -B.z)); return { m, kind: ax, ang }; }
  return null; }
/** 셀 전체(로봇·기계 베이스 자세, 환경·치구)에 강체 변환을 얹는다. 툴·끝단 물체는 로봇을 따라가고, 티칭 점·작업 원점은 베이스 기준이라 함께 간다 */
function cellApply(step) { if (!step) return; const Dm = step.m, Rq = new THREE.Quaternion().setFromRotationMatrix(Dm); stash();
  cellRobots().forEach(r => { const s = stOf(r), b = new THREE.Vector3(+s.base[0] || 0, +s.base[1] || 0, +s.base[2] || 0).applyMatrix4(Dm);
    if (step.kind === 'T') { }
    else if (step.kind === 'Z' && s.mount !== 'face' && s.mount !== 'wall' && s.mount !== 'ceiling') s.yaw = +((((+s.yaw || 0) + step.ang / D) % 360 + 540) % 360 - 180).toFixed(3);
    else { const q = new THREE.Quaternion().setFromRotationMatrix(mountM(s)).premultiply(Rq).normalize(), z = new THREE.Vector3(0, 0, 1).applyQuaternion(q); s.quat = [q.x, q.y, q.z, q.w].map(v => +v.toFixed(7)); s.yaw = 0; s.mount = 'face'; s.nrm = [z.x, z.y, z.z].map(v => +v.toFixed(6)); s.on = ''; }
    s.base = [b.x, b.y, b.z].map(v => +v.toFixed(3));
    if (r !== CUR && r.robG) { r.robG.matrix.copy(mountM(r.st)); r.robG.matrixWorldNeedsUpdate = true; } });
  stash();
  cellEnv().forEach(o => { const M = Dm.clone().multiply(objPoseM(o)), p = new THREE.Vector3().setFromMatrixPosition(M), e = new THREE.Euler().setFromRotationMatrix(M, 'ZYX'); o.pose = [p.x, p.y, p.z].map(v => +v.toFixed(3)).concat([e.x, e.y, e.z].map(v => +(v / D).toFixed(4))); });
  apply(); }
const cellPoseSnap = () => { const c = {}; cellRobots().forEach(r => { c[r.name] = mountM(stOf(r)).elements.map(v => +v.toFixed(5)); }); return c; };
const envSnap = () => cellEnv().map(o => ({ id: o.id, pose: o.pose.slice() }));
/** 조립 되돌리기·다시 하기로 자리 부품이 셀 이동 앞/뒤 자세로 돌아오면 환경·치구도 맞춰 돌린다 */
function cellHistFollow(L) { if (!CHIST.length || !L) return false; const at = key => { const c = L.find(x => x.key === key); return c && c.m; };
  for (let i = CHIST.length - 1; i >= 0; i--) { const h = CHIST[i], names = Object.keys(h.before); if (!names.length) continue;
    const use = names.every(n => mNear(at(n), h.before[n])) ? h.envB : names.every(n => mNear(at(n), h.after[n])) ? h.envA : null; if (!use) continue;
    let ch = false; use.forEach(x => { const o = objs.find(y => y.id === x.id); if (o && o.pose.some((v, k) => Math.abs(v - x.pose[k]) > 1e-6)) { o.pose = x.pose.slice(); ch = true; } }); if (ch) apply(); return ch; }
  return false; }
/** 어셈블리에서 파트를 고르면 조작 대상은 파트 → 로봇 쪽 화살표는 끈다 */
/** 어셈블리가 지금 조작 대상으로 잡고 있는 부품이 있는가 (트리·3D 에서 고른 것) */
function asmTarget(a) { try { a = a || ((SW.state() || {}).ext || {}).asm || {}; return !!((a.sel && a.sel.id != null) || (a.selIds && a.selIds.length) || a.manip != null || (a.gizmo && a.gizmo.id != null)); } catch (e) { return false; } }
function manipWatch() { let g = ''; try { const a = ((SW.state() || {}).ext || {}).asm || {}; g = JSON.stringify([a.sel && a.sel.id, a.selIds, a.manip]); if (g !== manipSelSig) { manipSelSig = g; if (asmTarget(a)) { MANIPR = false; MANIPC = false; if (S.wb !== 'rb' && SEL && (SEL.k === 'robot' || SEL.k === 'cell')) { selectNode(null); refreshTree(); } } } } catch (e) { } if (!manipDlg()) MANIPR = false; }
/** 구속 도구가 대상을 기다리는 중이면 로봇을 대상으로 넘긴다 (Fix 등). 넘겼으면 true */
function seatPick(r, plane) { try { const S2 = window.swAsmSeat; if (!r || !S2 || !S2.active || !S2.active()) return false; if (S2.pick) S2.pick(r.name, plane); else if (window.SW && SW.select) SW.select('seat:' + r.name + (plane ? ':' + plane : '')); return true; } catch (e) { return false; } }
/** 3D 에서 구속 도구가 면을 기다릴 때 로봇 쪽 찍기 (대표님 12/15 "그래픽에서는 아예 안 잡힌다"):
 *  노란 기준 평면(xy·yz·zx)을 찍으면 그 평면, 로봇 몸체를 찍으면 설치면 xy plane. 앞에 파트가 있으면 파트(엔진)에 맡김. {r, plane} 또는 null */
function seatHit(x, y) { try { const S2 = window.swAsmSeat; if (!S2 || !S2.active || !S2.active() || !rd || !cam || !R || EMPTY || S.wb === 'rb') return null;
  const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam); scene.updateMatrixWorld(true); let best = null;
  ROBOTS.forEach(r => { const g = r === CUR ? robG : r.robG; if (!g || !g.visible) return; const bf = g.getObjectByName('rbbase'); if (!bf || !bf.visible) return;
    rc.intersectObject(bf, true).forEach(h => { if (!h.object.isMesh) return; let o = h.object, i = -1; while (o && o !== bf) { const m = /^pl(\d)$/.exec(o.name || ''); if (m) i = +m[1]; o = o.parent; } if (i >= 0 && (!best || h.distance < best.d)) best = { r, d: h.distance, plane: ['xy', 'yz', 'zx'][i] }; }); });
  const body = pickRobot(x, y); if (!best && !body) return null;
  if (!best) return { r: body, plane: 'xy', body: true };
  const cad = objs.find(o => o.cad); if (cad) { const h = rc.intersectObject(cad.group, true)[0]; if (h && h.distance < best.d - 1) return body ? { r: body, plane: 'xy', body: true } : null; }
  return best; } catch (e) { return null; } }
function manipGizmo() { if (!scene || !window.THREE) return; const dl = manipDlg(), on = !!(dl && ((MANIPR && !st.hid) || cellOn()) && R && !EMPTY && OV && cellHere() && S.wb !== 'rb' && !SOLO);
  if (!on) { if (manipG && manipG.visible) { manipG.visible = false; draw3(); } return; }
  const mode = dl.mode || 'AlongX', Lg = 100, key = mode + ':' + Lg;
  if (!manipG) { manipG = new THREE.Group(); manipG.renderOrder = 9; scene.add(manipG); }
  if (key !== manipKey) { manipKey = key; while (manipG.children.length) manipG.remove(manipG.children[0]);
    const COL = [0xe0362c, 0x1f9d3a, 0x2563d9], V = i => new THREE.Vector3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0), np = o => { o.userData.nopick = true; o.renderOrder = 9; return o; };
    const lm = c => new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true }), mm = (c, op) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: op == null ? 1 : op, side: THREE.DoubleSide });
    const cone = (pos, dir, c) => { const m = np(new THREE.Mesh(new THREE.ConeGeometry(Lg * 0.045, Lg * 0.16, 16), mm(c))); m.position.copy(pos); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()); return m; };
    const arrow2 = i => { const a = V(i); manipG.add(np(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a.clone().multiplyScalar(-Lg), a.clone().multiplyScalar(Lg)]), lm(COL[i])))); manipG.add(cone(a.clone().multiplyScalar(Lg), a, COL[i]), cone(a.clone().multiplyScalar(-Lg), a.clone().negate(), COL[i])); };
    if (/^Along/.test(mode)) arrow2('XYZ'.indexOf(mode.slice(5)));
    else if (/^Plane/.test(mode)) { const ij = { XY: [0, 1, 2], YZ: [1, 2, 0], XZ: [0, 2, 1] }[mode.slice(5)], pl = np(new THREE.Mesh(new THREE.PlaneGeometry(Lg * 1.5, Lg * 1.5), mm(COL[ij[2]], 0.16))); pl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), V(ij[2])); manipG.add(pl); arrow2(ij[0]); arrow2(ij[1]); }
    else { const i = 'XYZ'.indexOf(mode.slice(3)), a = V(i), u = V((i + 1) % 3), w = V((i + 2) % 3), r = Lg * 0.75, P = []; manipG.add(np(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a.clone().multiplyScalar(-Lg), a.clone().multiplyScalar(Lg)]), lm(COL[i]))));
      for (let k = 0; k <= 54; k++) { const t = k / 54 * Math.PI * 1.75; P.push(u.clone().multiplyScalar(r * Math.cos(t)).addScaledVector(w, r * Math.sin(t))); } manipG.add(np(new THREE.Line(new THREE.BufferGeometry().setFromPoints(P), lm(COL[i]))));
      const te = Math.PI * 1.75; manipG.add(cone(P[P.length - 1], u.clone().multiplyScalar(-Math.sin(te)).addScaledVector(w, Math.cos(te)), COL[i])); } }
  manipG.position.copy(gizmoAt()); { const k = Math.max(0.2, Math.min(12, ((ECAM && ECAM.dist) || 1500) * 0.0009)); manipG.scale.set(k, k, k); } manipG.updateMatrixWorld(true); if (!manipG.visible) manipG.visible = true; draw3(); }
function manipRay(e, vw) { const b = vw.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); return rc.ray; }
function manipStep(mode, r0, r1, dx) { const B = new THREE.Vector3(st.base[0], st.base[1], st.base[2]), AX = { X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) };
  const onLine = (ray, A) => { const w = B.clone().sub(ray.origin), ad = A.dot(ray.direction), den = 1 - ad * ad; return den < 1e-4 ? null : (ad * ray.direction.dot(w) - A.dot(w)) / den; };
  const onPlane = (ray, N) => { const dn = ray.direction.dot(N); if (Math.abs(dn) < 0.05) return null; const t = B.clone().sub(ray.origin).dot(N) / dn; return t > 0 ? ray.origin.clone().addScaledVector(ray.direction, t) : null; };
  if (/^Along/.test(mode)) { const A = AX[mode.slice(5)], a = onLine(r0, A), b = onLine(r1, A); if (a == null || b == null) return; B.addScaledVector(A, b - a); }
  else if (/^Plane/.test(mode)) { const N = AX[{ XY: 'Z', YZ: 'X', XZ: 'Y' }[mode.slice(5)]], a = onPlane(r0, N), b = onPlane(r1, N); if (!a || !b) return; B.add(b.sub(a)); }
  else if (/^Rot/.test(mode)) { const A = AX[mode.slice(3)], a = onPlane(r0, A), b = onPlane(r1, A); let ang; if (a && b && a.distanceTo(B) > 1 && b.distanceTo(B) > 1) { const u = a.sub(B), v = b.sub(B); ang = Math.atan2(u.clone().cross(v).dot(A), u.dot(v)); } else ang = dx * 0.01;
    if (mode === 'RotZ' && st.mount !== 'face' && st.mount !== 'wall' && st.mount !== 'ceiling') st.yaw = +(((st.yaw + ang / D) % 360 + 540) % 360 - 180).toFixed(3);
    else { const q = new THREE.Quaternion().setFromRotationMatrix(mountM()).premultiply(new THREE.Quaternion().setFromAxisAngle(A, ang)).normalize(), z = new THREE.Vector3(0, 0, 1).applyQuaternion(q); st.quat = [q.x, q.y, q.z, q.w].map(v => +v.toFixed(7)); st.yaw = 0; st.mount = 'face'; st.nrm = [z.x, z.y, z.z].map(v => +v.toFixed(6)); st.on = ''; } return; }
  st.base = [B.x, B.y, B.z].map(v => +v.toFixed(3)); }
function bindPick() { const vw = $id('view'); if (!vw || vw.rbPick) return; vw.rbPick = true; let dn = null, md = null;
  vw.addEventListener('pointerdown', e => { if (e.button !== 0 || e.shiftKey || !OV || !started || !R || EMPTY || playing || !cellHere() || !e.target || e.target.tagName !== 'CANVAS') return; const dl = manipDlg(); if (!dl) return; if (pickOff) disarm();      /* 찍기 대기가 남아 있으면 조작이 먹지 않던 것을 푼다 */
    const b = vw.getBoundingClientRect(), fx = (e.clientX - b.left) / b.width, fy = (e.clientY - b.top) / b.height;
    /* 누른 자리에 제품(파트)이 있으면 — 기계 뒤나 속에 있어도 — 파트를 잡은 것으로 본다. 로봇은 가로채지 않는다 (대표님 12/06: 파트를 잡았는데 로봇이 돎) */
    const gizHit = () => { if (!manipG || !manipG.visible) return false; const rc = new THREE.Raycaster(); rc.params.Line.threshold = 9 * manipG.scale.x; rc.setFromCamera(new THREE.Vector2(fx * 2 - 1, 1 - fy * 2), cam); manipG.updateMatrixWorld(true); return rc.intersectObject(manipG, true).length > 0; };
    /* RobotCell 줄을 고른 동안: 화살표·로봇·기계·치구 어디를 잡아도 셀 전체를 끈다. 화살표가 아닌 자리에 파트가 있으면 파트 (어셈블리 조작) */
    if (cellOn()) { let hit = gizHit(); if (!hit) { const cad = objs.find(o => o.cad); if (cad) { const rc0 = new THREE.Raycaster(); rc0.setFromCamera(new THREE.Vector2(fx * 2 - 1, 1 - fy * 2), cam); scene.updateMatrixWorld(true); if (rc0.intersectObject(cad.group, true).length) { MANIPC = false; manipGizmo(); return; } } }
      if (!hit) hit = !!pickRobot(fx, fy); if (!hit && envG) { const rc1 = new THREE.Raycaster(); rc1.setFromCamera(new THREE.Vector2(fx * 2 - 1, 1 - fy * 2), cam); scene.updateMatrixWorld(true); hit = cellEnv().some(o => o.group.visible && rc1.intersectObject(o.group, true).length); }
      if (!hit) return; e.stopPropagation(); e.preventDefault(); md = { ray: manipRay(e, vw), x: e.clientX, id: e.pointerId, moved: false, cell: true }; try { e.target.setPointerCapture(e.pointerId); } catch (x) { } return; }
    { const cad = objs.find(o => o.cad); if (cad) { const rc0 = new THREE.Raycaster(); rc0.setFromCamera(new THREE.Vector2(fx * 2 - 1, 1 - fy * 2), cam); scene.updateMatrixWorld(true); if (rc0.intersectObject(cad.group, true).length) { if (MANIPR) { MANIPR = false; manipGizmo(); } return; } } }
    if (!MANIPR && asmTarget()) return; MANIPC = false;      /* 어셈블리에서 부품을 골라 둔 동안에는 로봇 줄을 직접 고른 때에만 로봇을 끈다 (대표님 12/06 10:05) */
    let r = pickRobot(fx, fy);
    if (!r && manipG && manipG.visible && MANIPR) { const rc = new THREE.Raycaster(); rc.params.Line.threshold = 9 * manipG.scale.x; rc.setFromCamera(new THREE.Vector2(fx * 2 - 1, 1 - fy * 2), cam); manipG.updateMatrixWorld(true); if (rc.intersectObject(manipG, true).length) r = CUR; }      /* 화살표·평면·원호를 잡아도 옮긴다 */
    if (!r) return; e.stopPropagation(); e.preventDefault(); if (r !== CUR) activate(r, true); selectNode('robot', 0); MANIPR = true; MANIPC = false; manipGizmo();
    md = { ray: manipRay(e, vw), x: e.clientX, id: e.pointerId, moved: false }; try { e.target.setPointerCapture(e.pointerId); } catch (x) { } }, true);
  vw.addEventListener('pointermove', e => { if (!md || e.pointerId !== md.id) return; e.stopPropagation(); e.preventDefault(); const dl = manipDlg(); if (!dl) { md = null; return; } const ray = manipRay(e, vw); if (!md.moved) { md.before = cellPoseSnap(); md.envB = envSnap(); try { SW.send({ t: 'asm', op: 'carrierMark' }); } catch (x) { } }      /* 조립 Ctrl+Z 로 되돌릴 자리 */
    if (md.cell) cellApply(cellStep(dl.mode || 'AlongX', md.ray, ray, e.clientX - md.x)); else manipStep(dl.mode || 'AlongX', md.ray, ray, e.clientX - md.x); md.ray = ray; md.x = e.clientX; md.moved = true; apply(); }, true);
  const mdEnd = e => { if (!md || e.pointerId !== md.id) return; e.stopPropagation(); const mv = md.moved, m0 = md; md = null; dn = null; if (!mv) return; apply(); drawPath(); stash(); refreshTree(); rebuildWins(); save();
    if (m0.cell) { CHIST.push({ before: m0.before, after: cellPoseSnap(), envB: m0.envB, envA: envSnap() }); if (CHIST.length > 40) CHIST.shift(); const c = cellPivot(); tell(T('RobotCell 을 통째로 옮겼습니다 (로봇·기계 ', 'RobotCell moved as a whole (robots/machines ') + cellRobots().length + T('대, 치구 ', ', fixtures ') + cellEnv().length + T('개) · 가운데 ', ') · center ') + (c ? [c.x, c.y, c.z].map(f1).join(', ') : '') + T(' · 되돌리기 Ctrl+Z', ' · undo Ctrl+Z')); manipGizmo(); return; }
    tell((CUR ? CUR.name : 'Robot') + T(' 을 옮겼습니다 · 베이스 ', ' moved · base ') + st.base.map(f1).join(', ')); };
  vw.addEventListener('pointerup', mdEnd, true); vw.addEventListener('pointercancel', mdEnd, true);
  vw.addEventListener('dblclick', e => { if (!OV || !started || !R || playing || !cellHere() || !ovWB() || S.wb === 'rb' || !e.target || e.target.tagName !== 'CANVAS') return; const b = vw.getBoundingClientRect(), r = pickRobot((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); if (!r) return; e.stopPropagation(); e.preventDefault(); if (r !== CUR) activate(r, true); setWB('rb'); }, true);
  let seatDn = null;      /* 구속 도구가 면을 기다릴 때 로봇·노란 평면을 누르면 엔진(뒤의 파트)으로 안 보내고 로봇 평면으로 고름 */
  vw.addEventListener('pointerdown', e => { dn = e.button === 0 ? [e.clientX, e.clientY] : null; seatDn = null; if (e.button !== 0 || !OV || !started || !R || playing || pickOff || !cellHere() || !e.target || e.target.tagName !== 'CANVAS') return;
    const b = vw.getBoundingClientRect(), h = seatHit((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); if (!h) return; seatDn = { h, x: e.clientX, y: e.clientY }; e.stopPropagation(); e.preventDefault(); }, true);
  vw.addEventListener('pointerup', e => { const sd = seatDn; seatDn = null; if (!sd || e.button !== 0) return; e.stopPropagation(); e.preventDefault(); dn = null; if (Math.hypot(e.clientX - sd.x, e.clientY - sd.y) > 6) return;
    if (seatPick(sd.h.r, sd.h.plane)) tell(sd.h.r.name + ' / ' + sd.h.plane + ' plane' + (sd.h.body ? T(' (몸체를 찍으면 설치면 xy plane — 다른 평면은 노란 네모나 트리의 평면 줄을 찍으세요)', ' (clicking the body picks the mounting xy plane — click a yellow square or a plane row for the others)') : '')); }, true);
  vw.addEventListener('pointerup', e => { const d = dn; dn = null; if (!d || e.button !== 0 || !OV || !started || !R || playing || pickOff || !cellHere() || !ovWB() || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 4) return; const tg = e.target; if (!tg || tg.tagName !== 'CANVAS') return;
    const b = vw.getBoundingClientRect(), r = pickRobot((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); if (!r) { if (SEL && SEL.k === 'robot') { selectNode(null); refreshTree(); } return; }
    if (S.wb !== 'rb' && seatPick(r)) return;
    if (r !== CUR) activate(r, true); selectNode('robot', 0); tell(T('고름: ', 'Selected: ') + CUR.name + ' · ' + R.title + (S.wb === 'rb' ? '' : T(' (두 번 누르면 로봇 작업대)', ' (double-click to open the Robot workbench)'))); }, true); }
function rebuildRobot() {
  if (robG) scene.remove(robG); if (ghostG) { robG && robG.remove(ghostG); ghostG = null; ghostL = []; }
  robG = new THREE.Group(); robG.matrixAutoUpdate = false; scene.add(robG);
  const b = buildRobot(); linkG = b.L; robG.add(b.g);
  const old = flG ? flG.children.slice() : []; flG = new THREE.Group(); flG.matrixAutoUpdate = false; robG.add(flG); old.forEach(c => { if (c !== tcpAx) flG.add(c); });
  tcpAx = triad(90); tcpAx.matrixAutoUpdate = false; flG.add(tcpAx);
  reachG = new THREE.Group(); robG.add(reachG); capG = new THREE.Group(); robG.add(capG); buildReach(); robG.add(baseFrame());
}
function buildReach() { while (reachG.children.length) reachG.remove(reachG.children[0]); if (!st.showReach || !R.workspace) return; const w = R.workspace;
  if (isMachine()) { const bx = new THREE.Box3(), J = R.joints; for (let k = 0; k < 8; k++) { const q = J.map((j, i) => j.type === 'P' ? ((k >> Math.min(i, 2)) & 1 ? j.max : j.min) : 0); bx.expandByPoint(new THREE.Vector3().setFromMatrixPosition(tcpPose(q))); } const h = new THREE.Box3Helper(bx, 0x1f8a4c); h.userData.nopick = true; reachG.add(h); return; }
  if (isScara()) { reachG.add(circle(w.rmax, 2, 0x1f8a4c)); reachG.add(circle(w.rmin, 2, 0x1f8a4c)); if (w.swing) reachG.add(circle(w.swing, 2, 0xb26a00)); }
  else { reachG.add(circle(w.rmax, w.centerZ, 0x8ff0b0)); reachG.add(circle(w.rmin, w.centerZ, 0x8ff0b0)); } }
function ghostOn(on) { if (on && !ghostG) { const b = buildRobot(mat(0xf08a24, { transparent: true, opacity: 0.4, depthWrite: false })); ghostG = b.g; ghostL = b.L; robG.add(ghostG); } if (ghostG) ghostG.visible = on; draw3(); }
function ghostPose(q) { if (ghostG) { poseSet(ghostL, q); draw3(); } }

/* ───── 적용(자세가 바뀔 때마다) ───── */
const watchers = new Set();
function apply() { woUpd(); if (manipG && manipG.visible) manipG.position.copy(gizmoAt());
  if (!R || !rd) return; soloVis();
  robG.matrix.copy(mountM()); robG.matrixWorldNeedsUpdate = true; poseSet(linkG, st.q);
  flG.matrix.copy(flangeM(st.q)); flG.matrixWorldNeedsUpdate = true; tcpAx.matrix.copy(tcpM());
  objs.forEach(o => { o.group.matrix.copy(M4().makeRotationFromEuler(new THREE.Euler(o.pose[3] * D, o.pose[4] * D, o.pose[5] * D, 'ZYX')).scale(new THREE.Vector3(o.scale || 1, o.scale || 1, o.scale || 1)).setPosition(o.pose[0], o.pose[1], o.pose[2])); o.group.matrixWorldNeedsUpdate = true; });
  const k = check(st.q), p = poseOf(st.q); if (CUR && KUID === CUR.uid) CUR.caps = movingCaps(k.P, st.q, true);
  while (capG.children.length) capG.remove(capG.children[0]);
  if (st.showCaps && R.collision && R.collision.capsules) R.collision.capsules.forEach(c => { const a = k.P[Math.min(c.a, k.P.length - 1)], b = k.P[Math.min(c.b, k.P.length - 1)], len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, Math.max(1, len), 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xea580c, wireframe: true, transparent: true, opacity: 0.5 }));
    m.position.copy(a.clone().add(b).multiplyScalar(0.5)); if (len > 1e-3) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); capG.add(m); });
  const rd0 = $id('rbread'); if (rd0) rd0.textContent = (st.wo ? T('작업 좌표  X ', 'Work  X ') + f1(p[0] - st.wo[0]) + '  Y ' + f1(p[1] - st.wo[1]) + '  Z ' + f1(p[2] - st.wo[2]) + '\n' : '') + (is4() ? 'TCP  X ' + f1(p[0]) + '  Y ' + f1(p[1]) + '  Z ' + f1(p[2]) + '  U ' + f1(p[3]) : 'TCP  X ' + f1(p[0]) + '  Y ' + f1(p[1]) + '  Z ' + f1(p[2]) + '\nA ' + f1(p[3]) + '  B ' + f1(p[4]) + '  C ' + f1(p[5])) + '\nJ  ' + st.q.map(f1).join('  ');
  const pill = $id('rbpill'); if (pill) { pill.className = k.bad ? 'bad' : (k.warn || st.blocked) ? 'warn' : '';
    pill.textContent = st.blocked ? T('충돌로 멈춤', 'Stopped at contact') + ' · ' + st.blocked : k.env && k.env.d < -ENV_TOL ? T('환경 충돌', 'Collision') + ' · ' + k.env.a + ' ↔ ' + k.env.b : k.lim < 0 ? T('관절 한계 밖', 'Joint limit exceeded') + ' (' + k.limJ + ')' : k.self && k.self.d < 0 ? T('자체 간섭', 'Self collision') + ' · ' + k.self.a + ' ↔ ' + k.self.b : st.mount === 'floor' && k.floor < 0 ? T('바닥 아래', 'Below floor')
      : k.safe < 0 ? T('안전한계 밖', 'Outside safety limit') + ' (' + k.safeJ + ')' : k.warn ? T('한계 가까움', 'Near limit') + ' (' + k.limJ + ')' : T('이상 없음', 'OK') + (k.self ? ' · ' + T('자체 간섭 여유 ', 'self clearance ') + f1(k.self.d) + ' mm' : '') + (k.env && !k.env.far ? ' · ' + T('환경 여유 ', 'cell clearance ') + f1(k.env.d) + ' mm' : ''); }
  watchers.forEach(fn => { try { fn(k, p); } catch (e) { } }); draw3();
}
function setQ(q, quiet) { let nq = q.map((v, i) => Math.max(R.joints[i].min, Math.min(R.joints[i].max, +v || 0))), blocked = false;
  if (st.stopOnHit && st.q.length === nq.length) { const k1 = check(nq), d1 = hitDepth(k1); if (d1 < 0) { const from = st.q.slice(), d0 = hitDepth(check(from));
      if (!(d0 < 0 && d1 > d0)) { blocked = true; let lo = 0, hi = 1; if (d0 >= 0) for (let n = 0; n < 7; n++) { const m = (lo + hi) / 2; if (hitDepth(check(from.map((v, i) => v + (nq[i] - v) * m))) < 0) hi = m; else lo = m; }
        const why = k1.env && k1.env.d + ENV_TOL === d1 ? k1.env.a + ' ↔ ' + k1.env.b : k1.self && k1.self.d === d1 ? k1.self.a + ' ↔ ' + k1.self.b : T('바닥', 'floor'); nq = from.map((v, i) => v + (nq[i] - v) * lo); st.blocked = why; } } }
  if (!blocked) st.blocked = ''; st.q = nq; apply(); if (!quiet) Link.onSimJoints(); return !blocked; }

/* ───── 움직임 ───── */
const sleepFrame = () => new Promise(r => requestAnimationFrame(r));
async function moveJ(to, vel) { const from = st.q.slice(), dq = Math.max.apply(null, to.map((v, i) => Math.abs(v - from[i]))), dur = Math.max(150, dq / Math.max(1, vel || R.motion.jv) * 1000), t0 = performance.now(); let hit = false;
  for (;;) { const s = Math.min(1, (performance.now() - t0) / dur), e = s * s * (3 - 2 * s); if (setQ(from.map((v, i) => v + (to[i] - v) * e), true) === false) { hit = true; break; } if (check(st.q).bad) hit = true; if (s >= 1 || stopFlag) break; await sleepFrame(); } return !hit; }
function lerpPose(a, b, s) { if (is4()) return a.map((v, i) => v + (b[i] - v) * s); const qa = new THREE.Quaternion().setFromRotationMatrix(poseM(a)), qb = new THREE.Quaternion().setFromRotationMatrix(poseM(b)); qa.slerp(qb, s);
  const m = M4().makeRotationFromQuaternion(qa).setPosition(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s); return posxOf(m); }
async function moveL(toQ, vel) { const a = poseOf(st.q), b = poseOf(toQ), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), dur = Math.max(150, len / Math.max(1, vel || R.motion.lv) * 1000), t0 = performance.now(); let hit = false;
  for (;;) { const s = Math.min(1, (performance.now() - t0) / dur), q = s >= 1 ? toQ : ik(lerpPose(a, b, s), st.q); if (!q) { hit = true; break; } if (setQ(q, true) === false) { hit = true; break; } if (check(st.q).bad) hit = true; if (s >= 1 || stopFlag) break; await sleepFrame(); } return !hit; }
/* ───── 원호 MoveC (12/16 대표님 지침서 v3 9장): 앞 점 → 경유점 → 끝점. angle(도)을 주면 그만큼 돈다(360 = 한 바퀴, 두산 movec angle 과 같음) ───── */
const V3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], add: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k] };
/** a·b·c = 시작·경유·끝 자세(poseOf). → {f(s) 자세, len mm, sweep 도, center, r} 또는 {error}. 자세(방향)는 끝 자세로 보간, angle 을 주면 시작 방향 유지 */
function arcPath(a, b, c, ang) {
  const A = a.slice(0, 3), u = V3.sub(b, A), v = V3.sub(c, A), w = V3.cross(u, v), ww = V3.dot(w, w), uu = V3.dot(u, u), vv = V3.dot(v, v);
  if (!(ww > 1e-8 * Math.max(1, uu * vv))) return { error: T('시작·경유·끝 점이 한 줄 위에 있어 원을 정할 수 없습니다', 'Start, via and end are on one line; no circle') };
  const O = V3.add(A, V3.cross([uu * v[0] - vv * u[0], uu * v[1] - vv * u[1], uu * v[2] - vv * u[2]], w), 1 / (2 * ww)), n = w.map(x => x / Math.sqrt(ww)), r0 = V3.sub(A, O), t0 = V3.cross(n, r0), r = Math.sqrt(V3.dot(r0, r0));
  const rc = V3.sub(c.slice(0, 3), O); let nat = Math.atan2(V3.dot(t0, rc), V3.dot(r0, rc)); if (nat <= 1e-9) nat += 2 * Math.PI;
  const sw = ang ? +ang * D : nat, e = ang ? a : c;
  const f = s => { const t = sw * s, x = V3.add(V3.add(O, r0, Math.cos(t)), t0, Math.sin(t)), p = lerpPose(a, e, s); p[0] = x[0]; p[1] = x[1]; p[2] = x[2]; return p; };
  return { f, len: r * Math.abs(sw), sweep: sw / D, center: O, r }; }
const arcOf = (q0, p) => arcPath(poseOf(q0), poseOf(p.via), poseOf(p.def || p.q), p.ang);
/** 원호를 180° 미만 조각으로(엡손 Arc·덴소 Move C 는 경유점 하나로 반원까지만) → [{via:q, end:q}] 또는 null */
function arcSegs(q0, p) { const P = arcOf(q0, p); if (P.error) return null; const n = Math.max(1, Math.ceil(Math.abs(P.sweep) / 180 - 1e-6)), out = []; let seed = q0;
  for (let k = 1; k <= n; k++) { const qv = ik(P.f((k - 0.5) / n), seed), qe = k === n ? p.q : ik(P.f(k / n), qv || seed); if (!qv || !qe) return null; out.push({ via: qv, end: qe }); seed = qe; } return out; }
const mvName = p => p.type === 'L' ? 'MoveL' : p.type === 'C' ? 'MoveC' : 'MoveJ';
async function moveC(p, vel) { const P = arcOf(st.q, p); if (P.error) { tell(P.error); return false; }
  const dur = Math.max(150, P.len / Math.max(1, vel || R.motion.lv) * 1000), t0 = performance.now(); let hit = false;
  for (;;) { const s = Math.min(1, (performance.now() - t0) / dur), q = s >= 1 ? p.q : ik(P.f(s), st.q); if (!q) { hit = true; break; } if (setQ(q, true) === false) { hit = true; break; } if (check(st.q).bad) hit = true; if (s >= 1 || stopFlag) break; await sleepFrame(); } return !hit; }
function analyze() { const is = []; let prev = st.q.slice();
  pts.forEach((p, n) => { const name = 'P' + (n + 1), steps = 24;
    for (let i = 1; i <= steps; i++) { const s = i / steps; let q; if (p.type === 'C') { const P = p.via ? arcOf(prev, p) : { error: T('경유점 없음', 'no via point') }; q = P.error ? null : ik(P.f(s), prev); if (!q) { is.push(name + ': ' + (P.error || T('원호 경로 중간에 갈 수 없는 자세가 있습니다', 'unreachable pose on the arc'))); break; } } else if (p.type === 'L') { q = ik(lerpPose(poseOf(prev), poseOf(p.q), s), prev); if (!q) { is.push(name + ': ' + T('직선 경로 중간에 갈 수 없는 자세가 있습니다', 'unreachable pose on the straight path')); break; } } else q = prev.map((v, k) => v + (p.q[k] - v) * s);
      const c = check(q); if (c.bad) { is.push(name + ': ' + (c.lim < 0 ? T('관절 한계', 'joint limit') + ' ' + c.limJ : c.self && c.self.d < 0 ? T('자체 간섭', 'self collision') + ' ' + c.self.a + '↔' + c.self.b : c.env && c.env.d < -ENV_TOL ? T('환경 충돌', 'collision') + ' ' + c.env.a + '↔' + c.env.b : T('바닥 아래', 'below floor'))); break; } }
    prev = p.q.slice(); }); return is; }
/* ───── 표면 패턴 (평면 줄 깔기·윤곽) ───── */
const KINDS = { 'raster-zig': ['지그재그 줄 깔기', 'Raster zigzag'], 'raster-one': ['한 방향 줄 깔기', 'Raster one-way'], contour: ['윤곽 따라가기', 'Contour'], curve: ['선 따라가기', 'Follow curve'] };
const kindLabel = k => (KINDS[k] ? T(KINDS[k][0], KINDS[k][1]) : k);
const PAT0 = { ref: 0, origin: [400, -100, 200], rot: 0, L: 200, W: 100, pitch: 10, vel: 100, vin: 0, vout: 0, vrap: 0, leadin: 20, leadout: 20, lift: 50, kind: 'raster-zig' };
function objPoseM(o) { return M4().makeRotationFromEuler(new THREE.Euler(o.pose[3] * D, o.pose[4] * D, o.pose[5] * D, 'ZYX')).setPosition(o.pose[0], o.pose[1], o.pose[2]); }
/** 패턴 값 → 점 목록 {type,q,v,c(절삭 1)}. 못 가는 점이 있으면 {error} */
function genPattern(P) {
  const ref = P.ref ? objs.find(o => o.id === P.ref) : null; if (P.ref && !ref) return { error: T('기준 물체가 셀에 없습니다.', 'The reference object is not in the cell.') };
  const F = (ref ? objPoseM(ref) : M4()).multiply(M4().makeTranslation(P.origin[0], P.origin[1], P.origin[2])).multiply(M4().makeRotationZ(P.rot * D));
  const toBase = M4().copy(mountM()).invert().multiply(F), sc = is4(), flip = M4().makeRotationX(Math.PI);
  const L = Math.max(1, +P.L), W = Math.max(0, +P.W), pitch = Math.max(0.5, +P.pitch), li = Math.max(0, +P.leadin), lo = Math.max(0, +P.leadout), lift = Math.max(0, +P.lift), rapid = R.motion.lv;
  const raw = [];                                   // [x, y, z, 절삭?] 패턴 틀 좌표
  const pass = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n, s0 = [a[0] - ux * li, a[1] - uy * li], e0 = [b[0] + ux * lo, b[1] + uy * lo];
    if (lift > 0) raw.push([s0[0], s0[1], lift, 0]); raw.push([s0[0], s0[1], 0, lift > 0 ? 2 : 0]); if (li > 0) raw.push([a[0], a[1], 0, 2]); raw.push([b[0], b[1], 0, 1]); if (lo > 0) raw.push([e0[0], e0[1], 0, 3]); if (lift > 0) raw.push([e0[0], e0[1], lift, 0]); };
  if (P.kind === 'curve') { const c = (P.poly || []).filter(p => Array.isArray(p) && p.length >= 3); if (c.length < 2) return { error: T('선의 점이 없습니다. Part·GSD 에서 선을 고른 뒤 "고른 선을 궤적으로" 를 누르십시오.', 'No curve points. Select a line in Part or GSD, then use "Selected curve to trajectory".') }; if (c.length > 4000) return { error: T('점이 4000 개를 넘습니다.', 'More than 4000 points.') };
    const d3 = (a, b) => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(v[0], v[1], v[2]) || 1; return v.map(x => x / n); }, u0 = d3(c[0], c[1]), u1 = d3(c[c.length - 2], c[c.length - 1]), s0 = c[0].map((v, i) => v - u0[i] * li), e0 = c[c.length - 1].map((v, i) => v + u1[i] * lo);
    if (lift > 0) raw.push([s0[0], s0[1], s0[2] + lift, 0]); raw.push([s0[0], s0[1], s0[2], lift > 0 ? 2 : 0]); if (li > 0) raw.push([c[0][0], c[0][1], c[0][2], 2]); c.slice(1).forEach(p => raw.push([p[0], p[1], p[2], 1])); if (lo > 0) raw.push([e0[0], e0[1], e0[2], 3]); if (lift > 0) raw.push([e0[0], e0[1], e0[2] + lift, 0]); }
  else if (P.kind === 'contour') { const c = [[0, 0], [L, 0], [L, W], [0, W]], s0 = [-li, 0], e0 = [lo, 0];
    if (lift > 0) raw.push([s0[0], 0, lift, 0]); raw.push([s0[0], 0, 0, lift > 0 ? 2 : 0]); if (li > 0) raw.push([0, 0, 0, 2]); c.slice(1).forEach(p => raw.push([p[0], p[1], 0, 1])); raw.push([0, 0, 0, 1]); if (lo > 0) raw.push([e0[0], 0, 0, 3]); if (lift > 0) raw.push([e0[0], 0, lift, 0]); }
  else { const n = W > 0 ? Math.floor(W / pitch + 1e-6) + 1 : 1; if (n > 400) return { error: T('줄 수가 400 을 넘습니다. 줄 간격을 키우십시오.', 'More than 400 rows. Increase the pitch.') };
    for (let i = 0; i < n; i++) { const y = i * pitch, back = P.kind === 'raster-zig' && i % 2 === 1; pass(back ? [L, y] : [0, y], back ? [0, y] : [L, y]); } }
  const out = []; let seed = st.q.slice();
  for (let i = 0; i < raw.length; i++) { const r = raw[i], m = M4().copy(toBase).multiply(M4().makeTranslation(r[0], r[1], r[2]));
    let pose; if (sc) { const e = m.elements; if (e[10] < 0.999) return { error: T('스카라는 패턴 면이 수평이어야 합니다.', 'For a SCARA the pattern plane must be horizontal.') }; pose = [e[12], e[13], e[14], Math.atan2(e[1], e[0]) / D]; } else pose = posxOf(m.multiply(flip));
    const q = ik(pose, seed); if (!q) return { error: T('갈 수 없는 점이 있습니다 (', 'Unreachable point (') + (i + 1) + '/' + raw.length + T('번째, 틀 좌표 ', ', frame ') + r.slice(0, 3).map(f1).join(', ') + '). ' + T('원점·크기·TCP 를 확인하십시오.', 'Check the origin, size and TCP.') };
    seed = q; out.push({ type: i ? 'L' : 'J', q, v: i === 0 ? R.motion.jv : r[3] === 1 ? Math.max(1, +P.vel) : r[3] === 2 ? Math.max(1, +P.vin || +P.vel) : r[3] === 3 ? Math.max(1, +P.vout || +P.vel) : Math.max(1, +P.vrap || rapid), c: r[3] ? 1 : 0, s: r[3] }); }
  let cut = 0; for (let i = 1; i < raw.length; i++) if (raw[i][3]) cut += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]);
  return { pts: out, cut }; }
const patPrm = P => Object.assign({}, PAT0, P, { origin: (P.origin || PAT0.origin).slice(0, 3) });
function addPattern(P) { P = patPrm(P); const r = genPattern(P); if (r.error) return { ok: false, error: r.error };
  const t = { id: ++trajSeq, name: 'Operation.' + (trajs.filter(x => x.kind === 'pattern').length + 1), kind: 'pattern', prm: P }; trajs.push(t); curTraj = t.id; r.pts.forEach(p => pts.push(Object.assign({ g: t.id }, p)));
  drawPath(); refreshTree(); rebuildWins(); save(); return { ok: true, id: t.id, name: t.name, count: r.pts.length, cut: r.cut }; }
function updatePattern(id, P) { const t = trajOf(id); if (!t || t.kind !== 'pattern') return { ok: false, error: T('그 패턴이 없습니다.', 'No such pattern.') }; P = patPrm(Object.assign({}, t.prm, P || {})); const r = genPattern(P); if (r.error) return { ok: false, error: r.error };
  const [a, b] = trajRange(id); const np = r.pts.map(p => Object.assign({ g: id }, p)); if (a < 0) pts.push(...np); else pts.splice(a, b - a + 1, ...np); t.prm = P; curTraj = id;
  drawPath(); refreshTree(); rebuildWins(); save(); return { ok: true, id, count: np.length, cut: r.cut }; }
/** 선(셀·Product 좌표의 점열)을 궤적으로. c = {pts:[[x,y,z]…], name, closed} */
function addCurve(c, prm) { const poly = ((c && c.pts) || []).map(p => [+p[0], +p[1], +p[2]]).filter(p => p.every(isFinite)); if (c && c.closed && poly.length > 2) poly.push(poly[0].slice());
  const r = addPattern(Object.assign({}, WINS.pattern.prm || {}, { kind: 'curve', poly, ref: 0, origin: [0, 0, 0], rot: 0, src: (c && c.name) || '' }, prm || {})); if (r.ok) { const t = trajOf(r.id); t.name = 'Curve.' + trajs.filter(x => x.kind === 'pattern' && x.prm.kind === 'curve').length + (c && c.name ? ' ← ' + c.name : ''); r.name = t.name; refreshTree(); rebuildWins(); save(); } return r; }
let curveWait = 0;
function requestCurve() { if (!window.SW || !SW.send) return; clearTimeout(curveWait); curveWait = setTimeout(() => tell(T('이 판의 CAD 엔진은 아직 선을 내주지 않습니다. 선 점열 창구가 게시되면 됩니다.', 'This build of the CAD engine does not hand out curves yet.')), 2500); try { SW.send({ t: 'robot', op: 'curve' }); } catch (e) { } }
window.nativeRobotCurve = c => { clearTimeout(curveWait); if (!R) return; if (!c || !c.pts || c.pts.length < 2) return tell((c && c.error) || T('선을 먼저 고르십시오 (GSD Line·Polyline·Spline, 스케치 선).', 'Select a curve first (GSD line, polyline, spline or sketch line).')); const r = addCurve(c); tell(r.ok ? T('선을 궤적으로 넣었습니다: ', 'Curve added as a trajectory: ') + r.name + ' · ' + r.count + T('점', ' pts') : r.error); };
let pathL = null, pathJ = null;
function previewPattern(P) { const r = genPattern(patPrm(P)); if (pathL) { pathL.visible = false; pathJ.visible = false; } if (!pathLine) return r.error ? { ok: false, error: r.error } : { ok: true, count: r.pts.length, cut: r.cut }; pathLine.geometry.dispose();
  pathLine.geometry = r.error ? new THREE.BufferGeometry() : new THREE.BufferGeometry().setFromPoints(r.pts.map(p => posOf(mountM().multiply(tcpPose(p.q))))); draw3(); return r.error ? { ok: false, error: r.error } : { ok: true, count: r.pts.length, cut: r.cut }; }
/** 경로 그리기: 실제 움직임대로. MoveL = 직선(주황), MoveJ = 관절 보간이라 TCP 가 휘어 감(하늘색, 관절값을 잘게 나눠 정기구학으로 계산) */
function drawPath() { if (!pathLine) return; const M = mountM(), W = q => posOf(M.clone().multiply(tcpPose(q))), vl = [], vj = [];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1].q, p = pts[i];
    if (p.type === 'C' && p.via) { const P = arcOf(a, p); if (!P.error) { const n = Math.max(8, Math.min(120, Math.ceil(Math.abs(P.sweep) / 3))); let prev = W(a); for (let k = 1; k <= n; k++) { const x = P.f(k / n), cur = new THREE.Vector3(x[0], x[1], x[2]).applyMatrix4(M); vl.push(prev, cur); prev = cur; } continue; } }
    if (p.type === 'L' || p.type === 'C' || a.length !== p.q.length) { vl.push(W(a), W(p.q)); continue; }
    const dq = Math.max.apply(null, p.q.map((v, k) => Math.abs(v - a[k]))), n = Math.max(2, Math.min(48, Math.ceil(dq / 3))); let prev = W(a); for (let k = 1; k <= n; k++) { const s2 = k / n, cur = W(a.map((v, j) => v + (p.q[j] - v) * s2)); vj.push(prev, cur); prev = cur; } }
  pathLine.geometry.dispose(); pathLine.geometry = new THREE.BufferGeometry(); pathL.geometry.dispose(); pathL.geometry = new THREE.BufferGeometry().setFromPoints(vl); pathJ.geometry.dispose(); pathJ.geometry = new THREE.BufferGeometry().setFromPoints(vj); pathL.visible = pathJ.visible = true; if (selLine) hiliteSel(); else draw3(); }

/* ───── 프로그램 글 ───── */
function makeProgram() { if (!pts.length) return ''; const m = R.motion;
  if (R.post === 'denso-pac') { const rpy = q => { const t = tcpPose(q), e = new THREE.Euler().setFromRotationMatrix(t, 'ZYX'), x = t.elements; return [x[12], x[13], x[14], e.x / D, e.y / D, e.z / D]; };   // 덴소 RX·RY·RZ = 베이스 축 X→Y→Z 차례 회전
    const L = ["' " + R.title + T(' 티칭 프로그램 (시뮬레이터 출력). 처음에는 낮은 속도로 비상정지 옆에서 확인하십시오', ' teaching program (simulator output). Verify at low speed next to the E-stop'), "' J(J1..J6) = " + T('관절각(도). 직선 이동(Move L)도 관절각으로 주어 형태(Figure)가 시뮬레이터와 같게 함', 'joint angles (deg). Linear moves also use joint targets so the figure matches the simulator'), "' P = X, Y, Z (mm), RX, RY, RZ (" + T('도', 'deg') + ')', 'Sub Main', '  TakeArm Keep = 0', '  Motor On', '  ExtSpeed 20', '  Speed 30', '  Accel 30, 30'];
    if (pts.some(p => p.type === 'C')) L.splice(3, 0, "' Move C = " + T('원호(경유점, 끝점). 원호 문법·형태(Figure)는 PacScript 매뉴얼로 확인한 뒤 쓰십시오', 'arc (via, end). Check the arc syntax and figure in the PacScript manual before use'));
    pts.forEach((p, i) => { if (p.type === 'C') { const sg = i ? arcSegs(pts[i - 1].q, p) : null; if (!sg) return L.push("  ' P" + (i + 1) + ' ' + T('원호 계산 실패', 'arc failed')); sg.forEach((g, k) => L.push('  Move C, P(' + rpy(g.via).map(f3).join(', ') + '), P(' + rpy(g.end).map(f3).join(', ') + ")   ' P" + (i + 1) + ' ' + T('원호', 'arc') + ' ' + (k + 1) + '/' + sg.length)); return; }
      L.push('  Move ' + (p.type === 'L' ? 'L' : 'P') + ', J(' + p.q.map(f3).join(', ') + ")   ' P" + (i + 1) + ' P(' + rpy(p.q).map(f3).join(', ') + ')'); }); L.push('  GiveArm', 'End Sub'); return L.join('\n'); }
  if (R.post === 'epson-spel') { const L = ["' " + R.title + T(' 티칭 프로그램 (시뮬레이터 출력). 처음에는 Power Low 로 확인하십시오', ' teaching program (simulator output). Check with Power Low first'), 'Function main', '  Motor On', '  Power Low', '  Speed 30', '  Accel 30, 30', '  SpeedS 200', '  AccelS 500'];
    /* 12/20 실물 확인: 이 모델은 정면이 +X(J1 0°)이고 엡손 제어기는 정면이 +Y(J1 90°)다. 로봇 파일의 ctrlYaw(도)만큼 Z 로 돌려 제어기 좌표로 낸다 */
    const cyw = R.ctrlYaw || 0, cc = Math.cos(cyw * D), cs = Math.sin(cyw * D);
    const xy = q => { const fq = flangeM(q).elements, u0 = q[0] + q[1] + q[3] + cyw, u = u0 > 360 ? u0 - 360 : u0; return 'XY(' + f3(fq[12] * cc - fq[13] * cs) + ', ' + f3(fq[12] * cs + fq[13] * cc) + ', ' + f3(-q[2]) + ', ' + f3(u) + ') ' + (q[1] >= 0 ? '/R' : '/L'); };
    if (cyw) L.splice(1, 0, "' frame: controller (" + T('모델 +X = 로봇 정면 = 제어기 +Y, 돌린 각 ', 'model +X = robot front = controller +Y, yaw ') + cyw + ')');
    if (pts.some(p => p.type === 'C')) L.splice(1, 0, "' Arc = " + T('XY 평면 원호, Arc3 = 3차원 원호(경유점, 끝점). 한 바퀴는 반원 조각으로 나눠 CP 로 이음 — 매뉴얼 확인 뒤 Power Low 로 시험', 'XY-plane arc, Arc3 = 3D arc (via, end). Full circles are split into half arcs joined with CP — check the manual, test with Power Low'));
    pts.forEach((p, i) => { if (p.type === 'C') { const sg = i ? arcSegs(pts[i - 1].q, p) : null; if (!sg) return L.push("  ' P" + (i + 1) + ' ' + T('원호 계산 실패', 'arc failed')); const z0 = -pts[i - 1].q[2], flat = sg.every(g => Math.abs(-g.via[2] - z0) < 0.01 && Math.abs(-g.end[2] - z0) < 0.01);
        sg.forEach((g, k) => L.push('  ' + (flat ? 'Arc ' : 'Arc3 ') + xy(g.via) + ', ' + xy(g.end) + (k < sg.length - 1 ? ' CP' : '') + "   ' P" + (i + 1) + ' ' + T('원호', 'arc') + ' ' + (k + 1) + '/' + sg.length)); return; }
      L.push('  ' + (p.type === 'L' ? 'Move' : 'Go') + ' ' + xy(p.q) + "   ' P" + (i + 1)); }); L.push('Fend'); return L.join('\n'); }
  const L = ['# ' + R.title + T(' 티칭 프로그램 (시뮬레이터 출력). 실기 전에 저속으로 확인하고 비상정지 옆에서 실행할 것', ' teaching program (simulator output). Verify at low speed next to the E-stop'), '# posj = ' + T('관절각(도)', 'joint angles (deg)') + ', posx = X,Y,Z(mm) + ZYZ A,B,C', 'set_velj(' + m.jv + ')', 'set_accj(' + m.ja + ')', 'set_velx(' + m.lv + ', ' + m.lrv + ')', 'set_accx(' + m.la + ', ' + m.lra + ')'];
  if (R.comm && R.comm.tcpName) L.push('set_tcp("' + R.comm.tcpName + '")');
  pts.forEach((p, i) => { if (p.type === 'C') L.push('P' + (i + 1) + 'v = posx(' + poseOf(p.via).map(f3).join(', ') + ')', 'P' + (i + 1) + ' = posx(' + poseOf(p.def || p.q).map(f3).join(', ') + ')'); else L.push('P' + (i + 1) + ' = ' + (p.type === 'L' ? 'posx(' + poseOf(p.q).map(f3).join(', ') + ')' : 'posj(' + p.q.map(f3).join(', ') + ')')); });
  pts.forEach((p, i) => L.push(p.type === 'C' ? 'movec(P' + (i + 1) + 'v, P' + (i + 1) + ', vel=' + p.v + ', acc=' + m.la + ', ref=DR_BASE' + (p.ang ? ', angle=' + f3(p.ang) : '') + ')' : p.type === 'L' ? 'movel(P' + (i + 1) + ', vel=' + p.v + ', acc=' + m.la + ', ref=DR_BASE)' : 'movej(P' + (i + 1) + ', vel=' + p.v + ', acc=' + m.ja + ')')); return L.join('\n'); }
function makeTSV() { const H = ['노드타입', '이름', '주석', '좌표계', '위치기준', 'Pose1', 'Pose2', 'Pose3', 'Pose4', 'Pose5', 'Pose6', '속도(이동)', '가속도(이동)', '이동속도', '이동가속도', '회전속도', '회전가속도', '시간(sec)', '동작모드', '블렌딩반경', 'ID'], m = R.motion;
  return [H.join('\t')].concat(pts.map((p, i) => p.type === 'C' ? ['# MoveC', 'P' + (i + 1), T('원호는 표로 못 냅니다 — DRL 프로그램을 쓰십시오', 'Arcs are not in the table — use the DRL program')].join('\t') : (p.type === 'L' ? ['MoveLNode', 'P' + (i + 1), '', 'BASE', 'ABSOLUTE'].concat(poseOf(p.q).map(f3), ['', '', p.v, m.la, m.lrv, m.lra, '', 'SYNC', '', '']) : ['MoveJNode', 'P' + (i + 1), '', '', 'ABSOLUTE'].concat(p.q.map(f3), [p.v, m.ja, '', '', '', '', '', 'SYNC', '', ''])).join('\t'))).join('\n'); }

/* ───── 실시간 연동 (두산 DRL 줄 명령 v2: PING, GETJ, GETX, TCP, MJ, ML, STOP) ───── */
const HELPER = 'http://127.0.0.1:8770'; let logEl = null;
/* 엡손 Remote Ethernet: PC 도우미 epson_link helper 가 같은 주소에서 줄 명령(PING·STATUS·GETJ·GETX·MJ·LJ·RECOVER·MOTOR·STOP)을 받는다 (12/20) */
const isLive = c => !!c && (c.type === 'doosan-drl-line-v2' || c.type === 'epson-remote-eth-v1'), isEpson = c => !!c && c.type === 'epson-remote-eth-v1';
const log = t => { Link.lines.push(t); if (Link.lines.length > 200) Link.lines.shift(); if (logEl) { logEl.textContent = Link.lines.join('\n'); logEl.scrollTop = logEl.scrollHeight; } };
const Mock = { q: [], busy: false, stopFlag: false, tcpName: '',
  move(to, vel) { this.busy = true; this.stopFlag = false; const from = this.q.slice(), dq = Math.max.apply(null, to.map((v, i) => Math.abs(v - from[i]))), dur = Math.max(100, dq / Math.max(1, vel) * 1000), t0 = performance.now();
    return new Promise(res => { const f = now => { const s = Math.min(1, (now - t0) / dur); this.q = from.map((v, i) => v + (to[i] - v) * s); ghostPose(this.q); if (this.stopFlag) { this.busy = false; return res('OK STOP'); } if (s >= 1) { this.busy = false; return res('OK DONE'); } requestAnimationFrame(f); }; requestAnimationFrame(f); }); },
  async send(line) { const nf = s => s.replace(/,/g, ' ').trim().split(/\s+/).map(Number), c = R.comm || {};
    if (line === 'PING') return 'OK PONG'; if (line === 'STOP') { this.stopFlag = true; return 'OK STOP'; }
    if (line === 'GETJ') return 'J ' + this.q.map(f3).join(','); if (line === 'GETX') return 'X ' + posxOf(tcpPose(this.q)).map(f3).join(',');
    if (line.slice(0, 4) === 'TCP ') { const n = line.slice(4).trim(); if (!n) return 'ERR tcp'; this.tcpName = n; return 'OK TCP'; }
    if (line === 'STATUS') return 'OK ' + T('모의 로봇', 'mock robot'); if (line === 'RECOVER') return 'OK DONE'; if (line.slice(0, 5) === 'MOTOR') return 'OK MOTOR';
    if (nJ() !== 6 && (line.slice(0, 2) === 'MJ' || line.slice(0, 2) === 'LJ')) { const v = nf(line.slice(2)), n = nJ(); if (v.length < n || v.some(isNaN)) return 'ERR format'; return this.move(v.slice(0, n), Math.min(line[0] === 'M' && v[n] > 0 ? v[n] : 30, c.jVelMax || 60)); }
    if (line.slice(0, 2) === 'MJ' || line.slice(0, 2) === 'ML') { const v = nf(line.slice(2)); if (v.length < 6 || v.some(isNaN)) return 'ERR format';
      if (line[1] === 'J') return this.move(v.slice(0, 6), Math.min(v[6] > 0 ? v[6] : 30, c.jVelMax || 60));
      const s = ik(v.slice(0, 6), this.q); if (!s) return 'ERR move'; const len = posOf(tcpPose(this.q)).distanceTo(new THREE.Vector3(v[0], v[1], v[2])), vel = Math.min(v[6] > 0 ? v[6] : 100, c.lVelMax || 1000), dq = Math.max.apply(null, s.map((x, i) => Math.abs(x - this.q[i])));
      return this.move(s, Math.max(1, dq / Math.max(0.1, len / vel))); }
    return 'ERR unknown'; }, stop() { this.stopFlag = true; } };
const Helper = { async post(path, body) { const r = await fetch(HELPER + path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body || '' }); return (await r.text()).trim(); },
  open(ip, port) { return this.post('/robot/connect', ip + ' ' + port); }, send(line) { return this.post('/robot/send', line); }, stop() { this.post('/robot/stop', '').catch(() => { }); }, close() { this.post('/robot/close', '').catch(() => { }); } };
const Link = { connected: false, tr: null, queue: Promise.resolve(), jog: null, lastJog: 0, jogOn: false, runOn: false, lines: [], ui: null,
  send(line) { const run = async () => { if (!this.connected) return null; log('→ ' + line); let r; try { r = await this.tr.send(line); } catch (e) { log('✗ ' + T('통신 오류', 'link error') + ': ' + e.message); this.drop(T('통신 오류로 연결을 끊었습니다.', 'Disconnected after a link error.')); return null; } log('← ' + r); return r; }; const p = this.queue.then(run, run); this.queue = p; return p; },
  /* 12/20: 정지를 누르면 진행 중이던 이동의 답이 올 때까지, 그리고 그 뒤 0.6초 동안 새 이동을 보내지 않는다.
     전에는 stopFlag 가 0.3초 뒤 풀려서, 로봇의 정지 답이 늦으면 재생이 다음 점으로 다시 출발했다 (robot play·궤적 재생은 stopFlag 도 보지 않았다) */
  hold() { this.halt = true; clearTimeout(this.haltT); this.haltT = setTimeout(() => { this.halt = false; }, 600); },
  stop() { this.jog = null; if (!this.connected) return; this.halt = true; clearTimeout(this.haltT); const rel = () => this.hold(); this.queue.then(rel, rel); log('→ STOP'); this.tr.stop(); },
  drop(t) { this.connected = false; this.jogOn = false; this.runOn = false; ghostOn(false); if (this.ui) this.ui(t, true); },
  onSimJoints() { if (this.connected && this.jogOn && !playing) this.jog = st.q.slice(); },
  async connect(mode, ip, port) { if (!isLive(R.comm)) return T('이 로봇은 실시간 연동이 아직 없습니다.', 'Live link is not available for this robot yet.');
    this.tr = mode === 'mock' ? Mock : Helper;
    try { if (mode !== 'mock') { const r = await Helper.open(ip, port); log('← ' + r); if (r.slice(0, 2) !== 'OK') return T('PC 도우미가 로봇에 연결하지 못했습니다: ', 'The PC helper could not reach the robot: ') + r; } else Mock.q = st.q.slice(); }
    catch (e) { if (isEpson(R.comm)) return T('PC 도우미(127.0.0.1:8770)에 닿지 않습니다. PC 에서 epson_link.exe helper --live 가 켜져 있어야 합니다. 크롬이 로컬 네트워크 기기 허용을 물으면 허용하십시오. 모의 로봇으로는 바로 시험할 수 있습니다.', 'Cannot reach the PC helper (127.0.0.1:8770). Start "epson_link.exe helper --live" on the PC and allow the local network prompt in Chrome. The mock robot works right away.');
      return T('PC 도우미(127.0.0.1:8770)에 닿지 않습니다. sw_robot_link.exe 가 켜져 있어야 합니다. 게시 페이지에서는 보안 규칙으로 막힐 수 있으며, 모의 로봇으로는 바로 시험할 수 있습니다.', 'Cannot reach the PC helper (127.0.0.1:8770). Start sw_robot_link.exe. A published page may block this; the mock robot works right away.'); }
    this.connected = true; const r = await this.send('PING'); if (r !== 'OK PONG') { this.connected = false; if (isEpson(R.comm)) return T('제어기 응답 이상: ', 'Unexpected controller reply: ') + r; return T('서버 무응답: DRL 서버가 실행 중인지, IP·포트가 맞는지 확인하십시오.', 'No reply: check that the DRL server is running and the IP and port are right.'); }
    ghostOn(true); const j = await this.send('GETJ'); if (j && j[0] === 'J') { const v = j.slice(1).replace(/,/g, ' ').trim().split(/\s+/).map(Number); if (v.length === nJ()) { if (this.tr === Helper) Mock.q = v; ghostPose(v); } } return ''; } };
setInterval(() => { if (!Link.connected || !Link.jog || !Link.jogOn) return; const now = performance.now(); if (now - Link.lastJog < 150 || (Link.tr === Mock && Mock.busy)) return; const j = Link.jog, c = R.comm; Link.jog = null; Link.lastJog = now; Link.send('MJ ' + j.map(f3).join(',') + ',' + f1(c.jogVel || 30) + ',' + f1(c.jogAcc || 60)); }, 40);
async function goTo(q, type, v, pt) { if (playing) return false; if (Link.connected && Link.halt) return false; playing = true; stopFlag = false; let robot = null;
  if (type === 'C') { let ok = false; if (!pt || !pt.via) tell(T('원호 점에 경유점이 없습니다', 'The arc point has no via point')); else if (Link.connected && Link.runOn) tell(T('원호(MoveC)는 실시간 연동으로 보내지 않습니다 — DRL·SPEL+·PacScript 프로그램으로 쓰십시오', 'Arcs (MoveC) are not sent over the live link — use the DRL / SPEL+ / PacScript program')); else ok = await moveC(pt, v); playing = false; return ok; }
  if (Link.connected && Link.runOn) { const c = R.comm, m = R.motion; robot = Link.send(type === 'L' && isEpson(c) ? 'LJ ' + q.map(f3).join(',') + ',' + f1(Math.min(v || m.lv, c.lVelMax || 1000)) + ',' + f1(m.la) : type === 'L' ? 'ML ' + poseOf(q).map(f3).join(',') + ',' + f1(Math.min(v || m.lv, c.lVelMax || 1000)) + ',' + f1(m.la) : 'MJ ' + q.map(f3).join(',') + ',' + f1(Math.min(v || m.jv, c.jVelMax || 60)) + ',' + f1(m.ja)); }
  const ok = type === 'L' ? await moveL(q, v) : await moveJ(q, robot ? Math.min(v || R.motion.jv, (R.comm.jVelMax || 60)) : v); let done = ok; if (robot) { const rr = await robot; if (rr !== 'OK DONE') { done = false; Link.hold(); if (rr && rr !== 'OK STOP') tell(T('로봇이 이동을 마치지 못했습니다: ', 'The robot did not finish the move: ') + rr); } } playing = false; return done; }

/* ───── 창 ───── */
const WINS = {};
function defWin(id, title, build, wide) { WINS[id] = { id, title, build, wide, open: false, el: null }; }
function openWin(id) { if (EMPTY && id !== 'lib') { if (!arguments[1]) tell(T('먼저 로봇을 추가하십시오', 'Add a robot first')); if (arguments[1]) return; id = 'lib'; } const w = WINS[id]; if (!w || !R) return; if (OV && S.wb !== 'rb' && started && !arguments[1]) { setWB('rb'); } if (w.el) { w.el.style.zIndex = ++zTop; return; }
  const d = document.createElement('div'); d.className = 'rbw' + (w.wide ? ' wide' : ''); d.dataset.w = id; d.innerHTML = '<div class="dt"><span>' + esc(T(w.title[0], w.title[1])) + '</span><button aria-label="' + T('닫기', 'Close') + '">×</button></div><div class="db"></div>';
  (document.querySelector('#layer') || document.body).append(d); w.el = d; w.open = true; d.style.zIndex = ++zTop;
  d.querySelector('.dt button').onclick = () => closeWin(id); d.addEventListener('pointerdown', () => { d.style.zIndex = ++zTop; }, true);
  const t = d.querySelector('.dt'); let o = null;
  t.onpointerdown = e => { if (e.target.tagName === 'BUTTON') return; t.setPointerCapture(e.pointerId); const r = d.getBoundingClientRect(); o = [e.clientX - r.left, e.clientY - r.top]; };
  t.onpointermove = e => { if (!o) return; d.style.left = Math.max(-d.offsetWidth + 60, Math.min(innerWidth - 60, e.clientX - o[0])) + 'px'; d.style.top = Math.max(0, Math.min(innerHeight - 30, e.clientY - o[1])) + 'px'; };
  t.onpointerup = () => { if (o) { WPOS[id] = [parseInt(d.style.left, 10), parseInt(d.style.top, 10)]; save(); } o = null; };
  w.clean = w.build(d.querySelector('.db'), d) || null;
  const v = document.querySelector('#view').getBoundingClientRect(), n = Object.keys(WINS).filter(k => WINS[k].open).length - 1, p = WPOS[id];
  const x = p ? p[0] : v.right - d.offsetWidth - 14 - (n % 4) * 26, y = p ? p[1] : v.top + 46 + (n % 4) * 30;
  d.style.left = Math.max(4, Math.min(innerWidth - 80, x)) + 'px'; d.style.top = Math.max(4, Math.min(innerHeight - 60, y)) + 'px'; if (S.wb !== 'rb') d.hidden = true; markBars(); save(); }
function closeWin(id, keep) { const w = WINS[id]; if (!w || !w.el) return; if (w.clean) w.clean(); w.el.remove(); w.el = null; if (!keep) { w.open = false; save(); } markBars(); }
function toggleWin(id) { if (!R) return tell(T('로봇을 읽는 중입니다', 'Loading the robot')); const w = WINS[id]; if (w.el) closeWin(id); else openWin(id); }
function rebuildWins() { Object.keys(WINS).forEach(k => { if (WINS[k].open) { closeWin(k, true); WINS[k].el = null; openWin(k, true); } }); }
let zTop = 38;
const watch = fn => { watchers.add(fn); return () => watchers.delete(fn); };
const btn = (label, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.onclick = fn; return b; };
const row = (cls, html) => { const d = document.createElement('div'); d.className = cls; if (html != null) d.innerHTML = html; return d; };
const fields = (names, vals, cols, on) => { const g = row('g g' + cols), ins = []; names.forEach((n, i) => { const w = document.createElement('div'); w.innerHTML = '<label>' + esc(n) + '</label>'; const inp = document.createElement('input'); inp.type = 'number'; inp.step = 'any'; inp.value = vals[i]; inp.oninput = () => on && on(ins.map(x => num(x.value))); w.append(inp); g.append(w); ins.push(inp); }); g.ins = ins; return g; };
const msgEl = () => row('msg');
const setMsg = (m, t, bad) => { m.textContent = t || ''; m.classList.toggle('bad', !!bad); };

defWin('joint', ['관절 조작', 'Joint Jog'], body => {
  const ins = [];
  R.joints.forEach((j, i) => { const r = row('jr'), unit = j.type === 'P' ? 'mm' : '°'; r.innerHTML = '<b>' + j.name + '</b>'; const s = document.createElement('input'); s.type = 'range'; s.min = j.min; s.max = j.max; s.step = 0.1; const n = document.createElement('input'); n.type = 'number'; n.step = 'any';
    const on = v => { if (playing) return; const q = st.q.slice(); q[i] = num(v); setQ(q); }; s.oninput = () => on(s.value); n.onchange = () => on(n.value); r.append(s, n);
    const l = row('lim', j.min + ' ~ ' + j.max + unit + (j.safeMin != null ? ' · ' + T('안전한계 ', 'safety ') + j.safeMin + ' ~ ' + j.safeMax + '°' : '') + (j.vmax ? ' · ' + T('최고 ', 'max ') + j.vmax + (j.type === 'P' ? ' mm/s' : '°/s') : '')); r.append(l); body.append(r); ins.push([s, n]); });
  const bs = row('bs'); bs.append(btn(T('홈 자세', 'Home'), () => goTo(R.home.slice(), 'J')), btn(T('0도 자세', 'Zero'), () => goTo(R.joints.map(j => Math.max(j.min, Math.min(j.max, 0))), 'J')), btn(T('지금 자세를 홈으로', 'Set as home'), () => { R.home = st.q.slice(); tell(T('홈 자세를 바꿨습니다. 로봇 파일을 저장하면 남습니다', 'Home changed. Save the robot file to keep it')); })); body.append(bs);
  const sync = () => ins.forEach((p, i) => { if (document.activeElement !== p[1]) p[1].value = (+st.q[i]).toFixed(1); p[0].value = st.q[i]; }); sync(); return watch(sync);
});
defWin('goto', ['좌표로 이동 (역기구학)', 'Move to Pose (Inverse Kinematics)'], body => {
  const sc = is4(), names = sc ? ['X', 'Y', 'Z', 'U'] : ['X', 'Y', 'Z', 'A', 'B', 'C'], g = fields(names, poseOf(st.q).map(f1), sc ? 4 : 6); body.append(g); const m = msgEl();
  const go = async type => { const p = g.ins.map(x => num(x.value)), q = ik(p, st.q); if (!q) return setMsg(m, T('갈 수 없는 자세입니다(도달 범위 밖이거나 관절 한계).', 'Unreachable pose (out of reach or beyond a joint limit).'), true); const c = check(q); const ok = await goTo(q, type); setMsg(m, c.bad ? T('도착 자세에 간섭 또는 한계 문제가 있습니다.', 'The target pose has a collision or limit problem.') : ok ? T('이동했습니다.', 'Moved.') : T('이동 중 문제 구간이 있었습니다.', 'There was a problem on the way.'), c.bad || !ok); };
  const bs = row('bs'); bs.append(btn(T('관절 이동', 'Move J'), () => go('J'), 'pri'), btn(T('직선 이동', 'Move L'), () => go('L')), btn(T('지금 좌표 넣기', 'Use current'), () => poseOf(st.q).forEach((v, i) => { g.ins[i].value = f1(v); })));
  if (!sc) bs.append(btn(T('툴을 아래로 (B = 180)', 'Tool down (B = 180)'), () => { g.ins[3].value = 0; g.ins[4].value = 180; g.ins[5].value = 0; }));
  else { const s = document.createElement('select'); s.className = 'mini'; s.innerHTML = '<option value="1">' + T('오른팔 /R', 'Righty /R') + '</option><option value="-1">' + T('왼팔 /L', 'Lefty /L') + '</option>'; s.value = st.hand; s.onchange = () => { st.hand = +s.value; }; bs.append(s); }
  body.append(bs, m, row('note', sc ? T('좌표는 로봇 베이스 기준입니다. Z 는 설치면에서 잰 TCP 높이, U 는 툴 회전각입니다.', 'Coordinates are in the robot base frame. Z is the TCP height above the mounting face, U is the tool rotation.') : T('두산 posx: 베이스 기준 X·Y·Z(mm)와 ZYZ 회전 A·B·C(도)입니다.', 'Doosan posx: X, Y, Z (mm) in the base frame and ZYZ rotation A, B, C (deg).')));
});
defWin('mount', ['설치와 툴 (TCP)', 'Mount and Tool (TCP)'], body => {
  const g0 = row('g g2'); const w1 = document.createElement('div'); w1.innerHTML = '<label>' + T('설치 방향', 'Mounting') + '</label>'; const s = document.createElement('select'); s.innerHTML = [['floor', T('바닥', 'Floor')], ['wall', T('벽', 'Wall')], ['ceiling', T('천장', 'Ceiling')]].concat(st.nrm || st.quat ? [['face', T('찍은 면', 'Picked face')]] : []).map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join(''); s.value = st.mount; s.onchange = () => { st.mount = s.value; apply(); }; w1.append(s);
  const w2 = document.createElement('div'); w2.innerHTML = '<label>' + T('베이스 회전(°)', 'Base rotation (°)') + '</label>'; const y = document.createElement('input'); y.type = 'number'; y.value = st.yaw; y.oninput = () => { st.yaw = num(y.value); apply(); drawPath(); }; w2.append(y); g0.append(w1, w2); body.append(g0);
  body.append(row('note', T('베이스 위치 (Product 좌표, mm)', 'Base position (Product coordinates, mm)'))); body.append(fields(['X', 'Y', 'Z'], st.base, 3, v => { st.base = v; apply(); drawPath(); }));
  { const pb = row('bs'); pb.append(btn(T('면을 찍어 놓기', 'Place on a face'), () => armPick('face'), 'pri'), btn(T('점을 찍어 옮기기', 'Move to a point'), () => armPick('point')), btn(T('뒤집기', 'Flip'), flipBase));
    body.append(row('note', T('로봇 베이스에 기준 평면(노란 네모)과 좌표축이 있습니다. Product 의 면을 찍으면 이 평면이 그 면에 붙습니다.', 'The robot base carries a reference plane (yellow square) and axes. Click a face of the Product and this plane sits on it.') + (st.mount === 'face' && st.on ? '<br><b>' + T('놓인 곳: ', 'On: ') + esc(st.on) + '</b>' : '')), pb, (() => { const r2 = row('bs'); PLN.forEach((p, i) => r2.append(btn(p + T(' 맞춤', ' align'), () => armPick('plane', i)))); return r2; })(), fields([T('면에서 띄우기 (mm)', 'Offset from the face (mm)')], [st.off || 0], 2, v => setOff(v[0]))); }
  body.append(row('note', T('TCP (플랜지 기준 X·Y·Z, ZYZ A·B·C)', 'TCP (from the flange: X, Y, Z and ZYZ A, B, C)'))); body.append(fields(['X', 'Y', 'Z', 'A', 'B', 'C'], st.tcp, 6, v => { st.tcp = v; apply(); drawPath(); }));
  if (R.comm && R.comm.type === 'doosan-drl-line-v2') { const g = row('g'); g.innerHTML = '<div><label>' + T('TCP 이름 (DART 에 등록한 이름)', 'TCP name (as registered in DART)') + '</label></div>'; const n = document.createElement('input'); n.type = 'text'; n.value = R.comm.tcpName || ''; n.oninput = () => { R.comm.tcpName = n.value.trim(); }; g.firstChild.append(n); body.append(g); }
  const ck = (label, key, fn) => { const l = document.createElement('label'); l.className = 'ck'; const c = document.createElement('input'); c.type = 'checkbox'; c.checked = st[key]; c.onchange = () => { st[key] = c.checked; fn(); apply(); }; l.append(c, document.createTextNode(' ' + label)); body.append(l); };
  ck(T('베이스 기준 평면·좌표축 표시', 'Show base plane and axes'), 'showBase', showBaseUpd); ck(T('도달 범위 표시', 'Show reach'), 'showReach', buildReach); if (R.collision && R.collision.capsules && R.collision.capsules.length) ck(T('충돌 검사용 캡슐 표시', 'Show collision capsules'), 'showCaps', () => { });
  body.append(row('note', T('TCP 값은 컨트롤러에 등록한 툴 값과 같아야 직선 이동이 맞습니다.', 'The TCP must match the tool registered on the controller for linear moves to agree.')));
});
defWin('clear', ['간섭과 여유', 'Clearance'], body => {
  const t = document.createElement('table'); body.append(t); if (R.collision && R.collision.estimated) body.append(row('note', T('이 로봇의 충돌 캡슐 반경과 안전한계는 추정값입니다. 실제 값으로 고쳐 로봇 파일을 저장하십시오.', 'Capsule radii and safety limits for this robot are estimates. Correct them and save the robot file.')));
  const ckb = (label, key, tip) => { const l = document.createElement('label'); l.className = 'ck'; l.title = tip || ''; const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!st[key]; c.onchange = () => { st[key] = c.checked; st.blocked = ''; apply(); save(); }; l.append(c, document.createTextNode(' ' + label)); body.append(l); };
  ckb(T('환경·치구와의 충돌 검사', 'Check collision against cell objects'), 'envCheck'); ckb(T('충돌하면 멈춤 (닿는 자리에서 더 못 가게)', 'Stop at contact (do not move past a collision)'), 'stopOnHit', T('조작·이동·재생 중 닿으면 직전 자세에서 멈춥니다. 멈춘 자리를 티칭 포인트로 저장해 좌표 잡기에 쓸 수 있습니다.', 'Jog, moves and playback stop at the last free pose. Save that pose as a teaching point to pick up coordinates.'));
  body.append(row('note', T('로봇과 툴은 캡슐로 어림해 실제보다 조금 일찍 닿습니다(안전 쪽). 받침 기둥과 스카라 링크 반경(45 mm)은 어림값입니다. 물체별로 빼려면 트리의 속성에서 끕니다.', 'The robot and tool are approximated by capsules, so contact is reported slightly early (safe side). SCARA link radius (45 mm) is an estimate. Exclude an object in its tree properties.')));
  const col = v => 'style="color:var(--' + (v < 0 ? 'cancel' : v < 8 ? 'warn' : 'ok') + ')"';
  const up = k => { let h = '<tr><th>' + T('항목', 'Item') + '</th><th>' + T('여유', 'Margin') + '</th><th>' + T('기준', 'Reference') + '</th></tr><tr><td>' + T('관절 가동범위', 'Joint range') + '</td><td class="n" ' + col(k.lim) + '>' + f1(k.lim) + '</td><td>' + k.limJ + T(' 이 가장 가까움', ' is closest') + '</td></tr>';
    if (R.joints.some(j => j.safeMin != null)) h += '<tr><td>' + T('안전한계', 'Safety limit') + '</td><td class="n" ' + col(k.safe) + '>' + f1(k.safe) + '</td><td>' + k.safeJ + '</td></tr>';
    if (k.self) h += '<tr><td>' + T('자체 간섭(캡슐)', 'Self collision (capsules)') + '</td><td class="n" ' + col(k.self.d) + '>' + f1(k.self.d) + ' mm</td><td>' + k.self.a + ' ↔ ' + k.self.b + T(', 여유 ', ', margin ') + (R.collision.margin || 0) + T(' 포함', ' included') + '</td></tr>';
    if (k.env) h += '<tr><td>' + T('환경·치구', 'Cell objects') + '</td><td class="n" ' + col(k.env.far ? 99 : k.env.d) + '>' + (k.env.far ? '> 400' : f1(k.env.d)) + ' mm</td><td>' + (k.env.far ? '-' : esc(k.env.a) + ' ↔ ' + esc(k.env.b)) + '</td></tr>';
    if (st.mount === 'floor') h += '<tr><td>' + T('바닥', 'Floor') + '</td><td class="n" ' + col(k.floor) + '>' + f1(k.floor) + ' mm</td><td>' + T('관절 중심·TCP 가운데 가장 낮은 곳', 'lowest joint centre or TCP') + '</td></tr>'; t.innerHTML = h; };
  up(check(st.q)); return watch(up);
});
defWin('pattern', ['작업 (Operation)', 'Operation'], body => {
  const P = patPrm(WINS.pattern.prm || {}); WINS.pattern.prm = P; const ed = WINS.pattern.editId && trajOf(WINS.pattern.editId) ? WINS.pattern.editId : 0; WINS.pattern.editId = ed;
  const m = msgEl(), g0 = row('g g2'), w0 = document.createElement('div'), w1 = document.createElement('div');
  w0.innerHTML = '<label>' + T('작업 종류', 'Operation type') + '</label>'; const sk = document.createElement('select'); Object.keys(KINDS).filter(k => k !== 'curve' || (P.poly && P.poly.length > 1)).forEach(k => { const e = document.createElement('option'); e.value = k; e.textContent = kindLabel(k); sk.append(e); }); sk.value = P.kind; sk.onchange = () => { P.kind = sk.value; }; w0.append(sk);
  w1.innerHTML = '<label>' + T('기준 틀', 'Reference') + '</label>'; const sr = document.createElement('select');
  const fillRef = () => { sr.innerHTML = '<option value="0">' + T('셀 좌표', 'Cell coordinates') + '</option>' + objs.filter(o => o.attach === 'world').map(o => '<option value="' + o.id + '">' + esc(o.name) + T(' 기준', ' frame') + '</option>').join(''); sr.value = String(objs.some(o => o.id === P.ref && o.attach === 'world') ? P.ref : 0); P.ref = +sr.value; };
  fillRef(); sr.onfocus = fillRef; sr.onchange = () => { P.ref = +sr.value; }; w1.append(sr); g0.append(w0, w1); body.append(g0);
  if (ed) body.append(row('note', '▦ ' + trajOf(ed).name + T(' 을(를) 고치는 중입니다.', ' is being edited.')));
  body.append(row('note', T('원점 (기준 틀 안, mm) 과 Z 회전(°)', 'Origin (in the reference frame, mm) and Z rotation (°)')));
  const go = fields(['X', 'Y', 'Z', 'RZ'], [P.origin[0], P.origin[1], P.origin[2], P.rot], 4, v => { P.origin = v.slice(0, 3); P.rot = v[3]; }); body.append(go);
  body.append(fields([T('길이 X', 'Length X'), T('폭 Y', 'Width Y'), T('줄 간격', 'Pitch')], [P.L, P.W, P.pitch], 3, v => { P.L = Math.max(1, v[0]); P.W = Math.max(0, v[1]); P.pitch = Math.max(0.5, v[2]); }));
  body.append(row('note', T('진입·이탈·들어 올림 (mm). 선으로 그리지 않고 값으로 줍니다', 'Lead-in, lead-out and lift (mm): rules, not drawn lines'))); body.append(fields([T('진입 연장', 'Lead-in'), T('이탈 연장', 'Lead-out'), T('들어올림', 'Lift')], [P.leadin, P.leadout, P.lift], 3, v => { P.leadin = Math.max(0, v[0]); P.leadout = Math.max(0, v[1]); P.lift = Math.max(0, v[2]); }));
  body.append(row('note', T('속도 mm/s (구간 종류별. 0 이면 진입·이탈은 가공 속도, 이동은 로봇 기본 속도)', 'Feeds mm/s per move type (0 = lead moves use the cut feed, travel uses the robot default)'))); body.append(fields([T('가공', 'Cut'), T('진입', 'Lead-in'), T('이탈', 'Lead-out'), T('이동', 'Travel')], [P.vel, P.vin || 0, P.vout || 0, P.vrap || 0], 4, v => { P.vel = Math.max(1, v[0]); P.vin = Math.max(0, v[1]); P.vout = Math.max(0, v[2]); P.vrap = Math.max(0, v[3]); }));
  const bs = row('bs'), say1 = r => (r.ok ? setMsg(m, r.count + T('점 · 절삭 길이 약 ', ' points · cutting length about ') + f1(r.cut) + ' mm') : setMsg(m, r.error, true));
  bs.append(btn(T('미리보기', 'Preview'), () => say1(previewPattern(P))));
  if (ed) bs.append(btn(T('이 패턴 갱신', 'Update this pattern'), () => { const r = updatePattern(ed, P); if (!r.ok) setMsg(m, r.error, true); }, 'pri'));
  bs.append(btn(T(ed ? '새 패턴으로 넣기' : '티칭 포인트에 넣기', ed ? 'Add as a new pattern' : 'Add to teaching points'), () => { WINS.pattern.editId = 0; const r = addPattern(P); if (!r.ok) setMsg(m, r.error, true); }, ed ? '' : 'pri'),
    btn(T('지금 TCP 를 원점으로', 'Origin = current TCP'), () => { const ref = P.ref ? objs.find(o => o.id === P.ref) : null, t = posOf(mountM().multiply(tcpPose(st.q))); if (ref) t.applyMatrix4(objPoseM(ref).invert()); P.origin = [t.x, t.y, t.z].map(v => +v.toFixed(1)); go.ins.forEach((x, i) => { if (i < 3) x.value = P.origin[i]; }); }));
  body.append(bs, m, row('note', T('줄마다 진입 연장만큼 뒤에서 들어가고 이탈 연장만큼 더 지나간 뒤 들어올려 다음 줄로 갑니다. 공구 축(TCP Z)은 기준 틀의 -Z 를 향합니다. 먼저 설치와 툴(TCP) 창에서 TCP 를 맞추십시오.', 'Each row starts the lead-in distance early, runs the lead-out distance past the end, then lifts to the next row. The tool axis (TCP Z) points along -Z of the reference frame. Set the TCP first.')));
  return () => { WINS.pattern.prm = P; drawPath(); };
}, true);
defWin('teach', ['티칭 포인트', 'Teaching Points'], body => {
  const tb = document.createElement('table'), m = msgEl(), out = document.createElement('textarea'); out.readOnly = true; out.hidden = true;
  const draw = () => { const sc = is4(); let h = '<tr><th></th><th>' + T('타입', 'Type') + '</th><th>' + T('값', 'Values') + '</th><th>' + T('속도', 'Speed') + '</th><th></th></tr>';
    const rowOf = i => { const p = pts[i]; return '<tr><td>P' + (i + 1) + '</td><td>' + mvName(p) + '</td><td class="n" style="white-space:normal;text-align:left">' + (p.type !== 'J' ? poseOf(p.q) : p.q).map(f1).join(', ') + '</td><td><input class="one" type="number" data-v="' + i + '" value="' + p.v + '" style="width:62px"></td><td style="white-space:nowrap"><button class="mini" data-go="' + i + '">' + T('이동', 'Go') + '</button> <button class="mini" data-del="' + i + '">×</button></td></tr>'; };
    trajs.forEach(tr => { const [a, b] = trajRange(tr.id); if (a < 0) return;
      if (tr.kind === 'pattern') h += '<tr class="pat' + (tr.id === curTraj ? ' cur' : '') + '"><td>P' + (a + 1) + '–P' + (b + 1) + '</td><td colspan="2">▦ ' + esc(tr.name) + ' · ' + kindLabel(tr.prm.kind) + ' · ' + (b - a + 1) + T('점', ' pts') + '</td><td><input class="one" type="number" data-tv="' + tr.id + '" value="' + tr.prm.vel + '" style="width:62px" title="' + T('절삭 속도. 바꾸면 이 패턴의 절삭 점에 적용됩니다', 'Cutting speed. Applies to the cutting points of this pattern') + '"></td><td style="white-space:nowrap"><button class="mini" data-go="' + a + '">' + T('이동', 'Go') + '</button> <button class="mini" data-edit="' + tr.id + '">' + T('편집', 'Edit') + '</button> <button class="mini" data-delt="' + tr.id + '">×</button></td></tr>';
      else for (let i = a; i <= b; i++) h += rowOf(i); });
    tb.innerHTML = h || ''; if (!pts.length) tb.innerHTML = '<tr><td>' + T('저장한 포인트가 없습니다. 로봇을 원하는 자세로 옮긴 뒤 저장을 누르십시오.', 'No points yet. Move the robot to a pose and press a save button.') + '</td></tr>'; drawPath(); refreshTree(); };
  tb.onclick = async e => { const b = e.target; if (b.dataset.go != null) { const p = pts[+b.dataset.go]; await goTo(p.q.slice(), p.type, p.v, p); }
    else if (b.dataset.del != null) { pts.splice(+b.dataset.del, 1); pruneTrajs(); draw(); }
    else if (b.dataset.edit != null) { const tr = trajOf(+b.dataset.edit); if (!tr) return; curTraj = tr.id; WINS.pattern.prm = patPrm(tr.prm); WINS.pattern.editId = tr.id; if (WINS.pattern.el) closeWin('pattern', true); openWin('pattern'); draw(); }
    else if (b.dataset.delt != null) { delTraj(+b.dataset.delt); draw(); } };
  tb.oninput = e => { const t = e.target; if (t.dataset.v != null) pts[+t.dataset.v].v = num(t.value, 1); else if (t.dataset.tv != null) { const tr = trajOf(+t.dataset.tv); if (!tr) return; tr.prm.vel = Math.max(1, num(t.value, 1)); pts.forEach(p => { if (p.g === tr.id && (p.s != null ? p.s === 1 : p.c)) p.v = tr.prm.vel; }); } };
  const add = type => { pts.push({ g: curManual().id, type, q: st.q.slice(), v: type === 'L' ? R.motion.lv : R.motion.jv }); draw(); setMsg(m, 'P' + pts.length + ' (' + (type === 'L' ? 'MoveL' : 'MoveJ') + ') ' + T('저장했습니다.', 'saved.')); };
  const b1 = row('bs'); b1.append(btn(T('MoveJ 저장', 'Save MoveJ'), () => add('J'), 'pri'), btn(T('MoveL 저장', 'Save MoveL'), () => add('L'), 'pri'), btn(T('순서대로 재생', 'Play'), async () => { if (!pts.length || playing) return; let bad = false; for (const p of pts) { if (stopFlag) break; const ok = await goTo(p.q.slice(), p.type, p.v, p); if (!ok) bad = true; } stopFlag = false; setMsg(m, bad ? T('재생 중 문제 구간이 있었습니다. 경로 검사를 눌러 확인하십시오.', 'There was a problem while playing. Press Check path.') : T('재생을 마쳤습니다.', 'Finished.'), bad); }),
    btn(T('정지', 'Stop'), () => { stopFlag = true; Link.stop(); setTimeout(() => { stopFlag = false; }, 300); }, 'stop'), btn(T('경로 검사', 'Check path'), () => { const is = analyze(); setMsg(m, is.length ? is.join(' / ') : T('경로에 이상이 없습니다(지금 자세에서 출발).', 'The path is clear (starting from the current pose).'), is.length > 0); }), btn(T('모두 지움', 'Clear'), () => { pts.length = 0; draw(); }));
  const prog = R.post === 'epson-spel' ? 'SPEL+' : R.post === 'denso-pac' ? 'PacScript' : 'DRL'; const b2 = row('bs'); b2.append(btn(prog + T(' 프로그램 만들기', ' program'), () => { out.hidden = false; out.value = makeProgram() || T('포인트가 없습니다.', 'No points.'); }));
  if (R.post !== 'epson-spel' && R.post !== 'denso-pac') b2.append(btn(T('엑셀용 표 만들기', 'Table for Excel'), () => { out.hidden = false; out.value = makeTSV(); }));
  b2.append(btn(T('복사', 'Copy'), () => { out.hidden = false; out.select(); navigator.clipboard && navigator.clipboard.writeText(out.value).then(() => setMsg(m, T('복사했습니다.', 'Copied.')), () => setMsg(m, T('글을 고른 상태입니다. Ctrl+C 로 복사하십시오.', 'Text selected. Press Ctrl+C.'))); }),
    btn(T('파일로 저장', 'Download'), () => { const t = out.value || makeProgram(); if (t && window.SW) SW.download((R.model || 'robot') + (R.post === 'epson-spel' ? '_teach.prg' : R.post === 'denso-pac' ? '_teach.pcs' : '_teach.drl'), 'text/plain', new TextEncoder().encode(t)); }));
  body.append(b1, tb, m, b2, out); draw();
}, true);
defWin('link', ['실시간 연동 (실제 로봇)', 'Live Link (Real Robot)'], body => {
  const c = R.comm || {}; if (!isLive(c)) { body.append(row('note', esc(c.note || T('이 로봇은 실시간 연동이 아직 없습니다.', 'Live link is not available for this robot yet.')))); return; }
  const g = row('g g3'); g.innerHTML = '<div><label>' + T('연결 대상', 'Target') + '</label><select><option value="mock">' + T('모의 로봇 (이 화면 안)', 'Mock robot (in this page)') + '</option><option value="helper">' + T('실제 로봇 (PC 도우미)', 'Real robot (PC helper)') + '</option></select></div><div><label>' + T('로봇 IP', 'Robot IP') + '</label><input type="text"></div><div><label>' + T('포트', 'Port') + '</label><input type="number"></div>';
  const [mode, ip, port] = g.querySelectorAll('select,input'); ip.value = c.ip || ''; port.value = c.port || 20002; ip.oninput = () => { c.ip = ip.value.trim(); }; port.oninput = () => { c.port = num(port.value, 20002); };
  const m = msgEl(), conf = row('conf'); conf.hidden = true; const lg = row('log'); logEl = lg; lg.textContent = Link.lines.join('\n');
  const need = () => { if (!Link.connected) { setMsg(m, T('먼저 연결하십시오.', 'Connect first.'), true); return false; } return true; };
  const bcon = btn(Link.connected ? T('연결 끊기', 'Disconnect') : T('연결', 'Connect'), async () => { if (Link.connected) { Link.stop(); if (Link.tr === Helper) Helper.close(); Link.drop(T('연결을 끊었습니다.', 'Disconnected.')); return; } setMsg(m, T('연결 중…', 'Connecting…')); const err = await Link.connect(mode.value, ip.value.trim(), num(port.value, 20002)); if (err) return setMsg(m, err, true);
    bcon.textContent = T('연결 끊기', 'Disconnect'); setMsg(m, mode.value === 'mock' ? T('모의 로봇에 연결됨. 주황 반투명 로봇이 "실물" 위치입니다.', 'Connected to the mock robot. The translucent orange robot is the "real" one.') : T('연결됨. 비상정지 단추 옆에서 저속으로 시험하십시오.', 'Connected. Test at low speed next to the E-stop.')); }, 'pri');
  const ckj = document.createElement('input'), ckr = document.createElement('input'); ckj.type = ckr.type = 'checkbox'; ckj.checked = Link.jogOn; ckr.checked = Link.runOn;
  const ask = (box, key, text) => { if (!box.checked) { Link[key] = false; return; } box.checked = false; if (!need()) return; conf.hidden = false; conf.innerHTML = ''; conf.append(document.createTextNode(text)); const bs = row('bs'); bs.append(btn(T('예, 켭니다', 'Yes, turn on'), () => { box.checked = true; Link[key] = true; conf.hidden = true; }, 'pri'), btn(T('아니오', 'No'), () => { conf.hidden = true; })); conf.append(bs); };
  ckj.onchange = () => ask(ckj, 'jogOn', T('조그 실시간을 켜면 화면에서 관절을 움직일 때마다 로봇이 ' + (c.jogVel || 30) + '°/s 로 따라옵니다. 로봇 주변을 정리했고 비상정지 단추에 손이 닿습니까?', 'With live jog on, the robot follows every joint change at ' + (c.jogVel || 30) + '°/s. Is the area clear and the E-stop within reach?'));
  ckr.onchange = () => ask(ckr, 'runOn', T('재생·홈 이동·좌표 이동이 로봇에서 실제로 실행됩니다(관절 속도 상한 ' + (c.jVelMax || 60) + '°/s). 경로 검사를 먼저 했고 비상정지 단추에 손이 닿습니까?', 'Play, home and pose moves will run on the robot (joint speed capped at ' + (c.jVelMax || 60) + '°/s). Did you check the path, and is the E-stop within reach?'));
  const bs = row('bs'); bs.append(bcon, btn('PING', async () => { if (!need()) return; const r = await Link.send('PING'); setMsg(m, r === 'OK PONG' ? T('통신 정상 (OK PONG)', 'Link OK (OK PONG)') : T('응답 이상: ', 'Unexpected reply: ') + r, r !== 'OK PONG'); }),
    btn(T('로봇 자세 읽기', 'Read robot pose'), async () => { if (!need()) return; const r = await Link.send('GETJ'); if (r && r[0] === 'J') { const v = r.slice(1).replace(/,/g, ' ').trim().split(/\s+/).map(Number); if (v.length === nJ()) { setQ(v, true); ghostPose(v); Link.jog = null; setMsg(m, T('로봇 자세를 화면에 맞췄습니다.', 'Screen matched to the robot.')); } } }),
    btn(T('TCP 이름 보내기', 'Send TCP name'), async () => { if (!need()) return; if (!c.tcpName) return setMsg(m, T('설치와 툴 창에 DART 에 등록한 TCP 이름을 적으십시오.', 'Enter the TCP name registered in DART in the Mount and Tool window.'), true); const r = await Link.send('TCP ' + c.tcpName); setMsg(m, r === 'OK TCP' ? 'TCP "' + c.tcpName + '"' : T('TCP 설정 실패', 'TCP failed'), r !== 'OK TCP'); }),
    btn('■ ' + T('로봇 정지', 'Stop robot'), () => { stopFlag = true; Link.stop(); setTimeout(() => { stopFlag = false; }, 300); setMsg(m, T('정지를 보냈습니다. 소프트웨어 정지는 보조 수단이며, 즉시 정지는 로봇의 비상정지 단추입니다.', 'Stop sent. Software stop is a backup only; use the E-stop for an immediate stop.'), true); }, 'stop'));
  if (isEpson(c)) { const shown = r => setMsg(m, r || T('응답 없음', 'no reply'), !r || r.slice(0, 2) !== 'OK');
    const readJ = async () => { const j = await Link.send('GETJ'); if (j && j[0] === 'J') { const v = j.slice(1).replace(/,/g, ' ').trim().split(/\s+/).map(Number); if (v.length === nJ()) { setQ(v, true); ghostPose(v); Link.jog = null; } } };
    bs.append(btn(T('제어기 상태', 'Controller status'), async () => { if (!need()) return; shown(await Link.send('STATUS')); }),
      btn(T('범위 안으로 (포장 자세)', 'Into range (shipping pose)'), () => { if (!need()) return; conf.hidden = false; conf.innerHTML = ''; conf.append(document.createTextNode(T('상자에서 막 꺼낸 로봇은 팔이 동작 범위 밖에 있어 다른 이동이 거절됩니다. 범위 밖 관절을 범위 안으로 몇 도 옮깁니다(속도 1 %). 로봇 주변을 정리했고 비상정지 단추에 손이 닿습니까?', 'A robot fresh out of the box sits outside its motion range, so other moves are refused. This moves the out-of-range joints a few degrees into range (speed 1 %). Is the area clear and the E-stop within reach?')));
        const b2 = row('bs'); b2.append(btn(T('예, 옮깁니다', 'Yes, move'), async () => { conf.hidden = true; setMsg(m, T('옮기는 중… (오래 켜지 않은 로봇은 모터 충전에 약 2분)', 'Moving… (a robot left off for long charges for about 2 minutes first)')); const r = await Link.send('RECOVER'); await readJ(); shown(r); }, 'pri'), btn(T('아니오', 'No'), () => { conf.hidden = true; })); conf.append(b2); }),
      btn(T('모터 끄기', 'Motors off'), async () => { if (!need()) return; shown(await Link.send('MOTOR OFF')); })); }
  const l1 = document.createElement('label'); l1.className = 'ck'; l1.append(ckj, document.createTextNode(' ' + T('조그 실시간 (관절을 움직이면 로봇이 저속으로 따라옴)', 'Live jog (the robot follows joint changes at low speed)')));
  const l2 = document.createElement('label'); l2.className = 'ck'; l2.append(ckr, document.createTextNode(' ' + T('재생·이동 시 로봇 구동', 'Drive the robot on play and moves')));
  body.append(g, bs, l1, l2, conf, m, lg, row('note', T('실제 로봇은 양산 설비가 아닌 연습용 로봇에서만, 사람이 옆에서 확인하며 시험하십시오.', 'Test only on a practice robot, never on production equipment, with a person watching.')));
  Link.ui = (t, bad) => { bcon.textContent = T('연결', 'Connect'); ckj.checked = ckr.checked = false; setMsg(m, t, bad && !/끊었습니다\.$|Disconnected\.$/.test(t)); markBars(); };
  return () => { logEl = null; Link.ui = null; };
}, true);
defWin('comm', ['통신 프로그램', 'Communication Program'], body => {
  const c = R.comm || (R.comm = {}); const ta = document.createElement('textarea'); ta.readOnly = true; ta.style.height = '220px'; const nm = row('note');
  const show = () => { ta.value = c.program || T('(이 로봇 파일에는 통신 프로그램이 들어 있지 않습니다)', '(this robot file has no communication program)'); nm.innerHTML = '<b>' + T('방식', 'Type') + '</b> ' + esc(c.type || '-') + (c.programName ? ' · <b>' + T('파일', 'File') + '</b> ' + esc(c.programName) : '') + (c.port ? ' · <b>' + T('포트', 'Port') + '</b> ' + c.port : ''); };
  const bs = row('bs'); bs.append(btn(T('프로그램 파일 불러오기', 'Load program file'), async () => { if (!window.SW) return; const f = await SW.pickFile('.drl,.txt,.prg,.py,.gbt'); if (!f) return; c.program = new TextDecoder().decode(f.u8); c.programName = f.name; show(); tell(T('통신 프로그램을 바꿨습니다. 로봇 파일을 저장하면 함께 남습니다', 'Program replaced. Save the robot file to keep it')); }),
    btn(T('파일로 내려받기', 'Download'), () => { if (c.program && window.SW) SW.download(c.programName || 'robot_comm.txt', 'text/plain', new TextEncoder().encode(c.program)); }), btn(T('복사', 'Copy'), () => { ta.select(); navigator.clipboard && navigator.clipboard.writeText(ta.value).catch(() => { }); }));
  body.append(nm, bs, ta, row('note', esc(c.note || '')));
  if (isEpson(c)) body.append(row('note', T('엡손은 로봇에 넣을 통신 프로그램이 없습니다. 제어기의 Remote Ethernet(포트 5000)을 켜고 Control Device 를 Remote Ethernet 으로 한 뒤, PC 에서 epson_link.exe helper --live 를 켭니다. 주소 127.0.0.1:8770.', 'EPSON needs no program on the robot. Enable Remote Ethernet (port 5000) with Control Device = Remote Ethernet on the controller, then start "epson_link.exe helper --live" on the PC at 127.0.0.1:8770.')));
  if (c.type === 'doosan-drl-line-v2') body.append(row('note', T('PC 쪽은 sw_robot_link.exe(Rust)가 브라우저와 로봇 사이에서 줄 명령을 그대로 전달합니다. 주소 127.0.0.1:8770.', 'On the PC, sw_robot_link.exe (Rust) relays the line commands between the browser and the robot at 127.0.0.1:8770.'))); show();
}, true);
/* 26차(12/15 대표님 "중복되는 기능은 줄여서 간단히"): 창 두 개를 한 창으로 합친다.
   관절 조작 + 좌표로 이동 = 로봇 조작, 실시간 연동 + 통신 프로그램 = 실제 로봇 연결. 옛 창 이름(goto·comm)은 명령·트리용으로 남김 */
function mergeWin(id, sub, title, head) { const a = WINS[id].build, b = WINS[sub].build; WINS[id].title = title; WINS[id].wide = WINS[id].wide || WINS[sub].wide;
  WINS[id].build = (body, d) => { const c1 = a(body, d); const h = row('note', '<b>' + esc(T(head[0], head[1])) + '</b>'); h.style.cssText = 'margin-top:10px;padding-top:6px;border-top:1px solid var(--line,#ccd)'; body.append(h); const c2 = b(body, d); return () => { if (c1) c1(); if (c2) c2(); }; }; }
mergeWin('joint', 'goto', ['로봇 조작 (관절·좌표)', 'Robot Jog (Joints and Pose)'], ['좌표로 이동 (역기구학)', 'Move to Pose (Inverse Kinematics)']);
mergeWin('link', 'comm', ['실제 로봇 연결 (연동·통신 프로그램)', 'Real Robot (Live Link and Program)'], ['통신 프로그램 (로봇 쪽에 넣는 프로그램)', 'Communication Program (runs on the robot)']);
defWin('cell', ['셀 구성 (환경·치구·툴)', 'Cell Objects (Environment, Fixtures, Tool)'], body => {
  const list = row(''), m = msgEl();
  const draw = () => { list.innerHTML = ''; if (!objs.length) list.append(row('note', T('불러온 것이 없습니다. STP(조립체 포함)·STL 파일을 불러오거나 지금 CAD 모델을 가져오십시오.', 'Nothing imported yet. Import a STEP (assemblies too) or STL file, or bring the current CAD model.')));
    objs.filter(o => !o.cad).forEach(o => { const d = row('obj'), hd = row('hd'); const nm = document.createElement('b'); nm.textContent = o.name; nm.title = o.name; const s = document.createElement('select'); s.className = 'mini'; s.innerHTML = '<option value="world">' + T('셀에 고정', 'Fixed in cell') + '</option><option value="flange">' + T('로봇 끝단(플랜지)', 'Robot flange') + '</option>'; s.value = o.attach;
      s.onchange = () => { attach(o, s.value); apply(); refreshTree(); }; const vis = btn(o.group.visible ? T('숨김', 'Hide') : T('보임', 'Show'), () => { o.group.visible = !o.group.visible; vis.textContent = o.group.visible ? T('숨김', 'Hide') : T('보임', 'Show'); draw3(); }, 'mini'), del = btn('×', () => { o.group.parent && o.group.parent.remove(o.group); objs.splice(objs.indexOf(o), 1); draw(); refreshTree(); draw3(); }, 'mini');
      hd.append(nm, s, vis, del); d.append(hd, fields(['X', 'Y', 'Z', 'RX', 'RY', 'RZ'], o.pose, 6, v => { o.pose = v; apply(); })); const un = document.createElement('select'); [['1', 'mm'], ['10', 'cm'], ['25.4', 'inch'], ['1000', 'm']].forEach(u => { const op = document.createElement('option'); op.value = u[0]; op.textContent = T('파일 단위 ', 'File unit ') + u[1]; un.append(op); }); un.value = String(o.scale || 1); un.onchange = () => { o.scale = +un.value; apply(); cellRedraw && cellRedraw(); };
      const nt = row('note', T('크기 ', 'Size ') + o.size.map(v => (v * (o.scale || 1)).toFixed(0)).join(' × ') + ' mm · ' + o.tris.toLocaleString() + T(' 삼각형', ' triangles') + ' · ' + (o.attach === 'flange' ? T('위치는 플랜지 기준', 'pose is relative to the flange') : T('위치는 셀 좌표 기준', 'pose is in cell coordinates')) + ' '); nt.append(un); d.append(nt); list.append(d); }); };
  const bs = row('bs'); bs.append(btn(T('환경·치구 불러오기', 'Import cell / fixture'), () => importFile('world')), btn(T('툴 불러와 끝단에 장착', 'Import tool onto flange'), () => importFile('flange')), (OV ? row('note', T('Product 안 부품은 따로 가져오지 않아도 충돌 검사 대상입니다.', 'Parts in the Product are checked for collision automatically.')) : btn(T('지금 CAD 모델 가져오기', 'Bring current CAD model'), () => fromCad())));
  body.append(bs, list, m, row('note', T('툴을 끝단에 달면 로봇과 함께 움직입니다. 툴 끝점은 설치와 툴(TCP) 창에서 적습니다.', 'A tool on the flange moves with the robot. Enter the tool tip in the Mount and Tool (TCP) window.'))); draw(); cellRedraw = draw; return () => { cellRedraw = null; };
}, true);
let LIBSEL = '';
defWin('lib', ['로봇·기계 고르기', 'Robot and Machine Library'], body => {
  const lib = row('lib'), info = row('note'); if (!LIB.some(r => r.id === LIBSEL)) LIBSEL = R.id; const bAdd = btn('', () => addRobot(LIBSEL), 'pri'), bChg = btn('', () => { if (LIBSEL !== R.id) loadLibrary(LIBSEL); }); const upd = () => { const t = (LIB.find(r => r.id === LIBSEL) || {}).title || ''; bAdd.textContent = T('＋ 셀에 추가: ', '+ Add to the cell: ') + t; bChg.textContent = (CUR ? CUR.name : '') + T(' 을 이 모델로 바꾸기', ': change to this model'); bChg.disabled = EMPTY || LIBSEL === R.id; };
  LIB.forEach(r => { const d = document.createElement('div'); d.className = R && R.id === r.id ? 'on' : ''; d.innerHTML = esc(r.title) + '<small>' + esc(r.note) + '</small>'; d.onclick = () => { LIBSEL = r.id; [...lib.children].forEach(x => x.classList.toggle('on', x === d)); upd(); }; if (LIBSEL === r.id) { [...lib.children].forEach(x => x.classList.remove('on')); d.className = 'on'; } lib.append(d); });
  info.innerHTML = '<b>' + esc(R.title) + '</b> · ' + T('가반 ', 'payload ') + (R.payloadKg != null ? R.payloadKg + ' kg' : '-') + ' · ' + T('도달 ', 'reach ') + R.reachMm + ' mm<br>' + T('출처: ', 'Source: ') + esc(R.source || '-');
  const bs = row('bs'); const bu = row('bs'), bDel = btn(T('불러온 로봇 지우기', 'Remove imported robot'), () => { if (userDel(LIBSEL)) { LIBSEL = R.id; rebuildWins(); tell(T('라이브러리에서 뺐습니다', 'Removed from the library')); } }); bDel.disabled = !(LIB.find(l => l.id === LIBSEL) || {}).user;
  bu.append(btn(T('URDF 불러오기 (파일·zip)', 'Import URDF (files or zip)'), () => importURDFPick(false)), btn(T('URDF 폴더 불러오기 (ROS 패키지)', 'Import URDF folder (ROS package)'), () => importURDFPick(true)), btn(T('URDF 로 내보내기', 'Export URDF'), () => exportURDF('robot')), bDel); body.append(bu);
  bs.append(btn(T('로봇 파일 열기 (.Robot_SW)', 'Open robot file (.Robot_SW)'), openRobotFile), btn(T('로봇 파일 저장', 'Save robot file'), saveRobotFile));
  const bc = row('bs'), bl = btn(T('지난번 구성 되살리기', 'Restore previous cell'), restoreLast); bl.disabled = !LAST; bc.append(btn(T('RobotCell 파일 불러오기 (.RobotCell_SW)', 'Open RobotCell file (.RobotCell_SW)'), openCellFile), bl);
  const ar = row('bs'); ar.append(bAdd, bChg); upd();
  body.append(row('note', T('모델을 고른 뒤 아래 단추로 셀에 한 대 더 넣거나, 활성 로봇의 모델을 바꿉니다. 모델을 바꾸면 그 로봇의 궤적은 지워지고 위치는 그대로입니다.', 'Pick a model, then add one more robot to the cell or change the model of the active robot. Changing the model clears its trajectories and keeps its position.')), lib, ar, bs, info, row('note', T('로봇 파일 하나에 기구학, 관절 한계, 속도, 충돌 캡슐, 통신 방식과 통신 프로그램, 링크 형상이 함께 들어 있습니다.', 'One robot file holds the kinematics, joint limits, speeds, collision capsules, the communication type and program, and the link shapes.')));
});
let cellRedraw = null;

/* ───── URDF 읽기·내보내기 (12/16 대표님 "우리도 URDF 지원") ─────
   계산은 Rust(ext/robot/urdf/swurdf.wasm, 소스 robot-ext/urdf/swurdf): URDF·메쉬(STL·DAE·OBJ)·zip → .Robot_SW, 로봇·셀 → URDF 패키지 zip.
   불러온 로봇은 라이브러리(LIB)에 "URDF" 로 더해지고 이 브라우저(IndexedDB)에 남아 셀을 다시 열어도 찾음. */
const USERDEF = {};                                   // id → .Robot_SW 내용(불러온 URDF·직접 연 로봇 파일)
let urdfP = null;
function urdfWasm() { if (!urdfP) urdfP = fetch(BASE + 'urdf/swurdf.wasm').then(r => { if (!r.ok) throw new Error('swurdf.wasm ' + r.status); return r.arrayBuffer(); }).then(b => WebAssembly.instantiate(b, {})).then(r => r.instance.exports).catch(e => { urdfP = null; throw e; }); return urdfP; }
function swbPack(files) { const enc = new TextEncoder(), parts = files.map(f => [enc.encode(f.name), f.u8 instanceof Uint8Array ? f.u8 : enc.encode(typeof f.u8 === 'string' ? f.u8 : JSON.stringify(f.u8))]); let n = 8; parts.forEach(([a, b]) => { n += 8 + a.length + b.length; });
  const o = new Uint8Array(n), dv = new DataView(o.buffer); o.set([83, 87, 66, 49]); dv.setUint32(4, parts.length, true); let p = 8; parts.forEach(([a, b]) => { dv.setUint32(p, a.length, true); o.set(a, p + 4); p += 4 + a.length; dv.setUint32(p, b.length, true); o.set(b, p + 4); p += 4 + b.length; }); return o; }
function swbRead(u8) { const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), dec = new TextDecoder(), n = dv.getUint32(4, true), out = {}; let p = 8;
  for (let i = 0; i < n; i++) { const nl = dv.getUint32(p, true), name = dec.decode(u8.subarray(p + 4, p + 4 + nl)); p += 4 + nl; const dl = dv.getUint32(p, true); out[name] = u8.subarray(p + 4, p + 4 + dl); p += 4 + dl; } return out; }
async function urdfCall(fn, files) { const x = await urdfWasm(), inp = swbPack(files), ip = x.sw_alloc(inp.length); new Uint8Array(x.memory.buffer, ip, inp.length).set(inp);
  const op = x[fn](ip, inp.length); x.sw_free(ip, inp.length); const len = new DataView(x.memory.buffer).getUint32(op, true), out = new Uint8Array(x.memory.buffer, op + 4, len).slice(); x.sw_free(op, len + 4);
  const r = swbRead(out), res = JSON.parse(new TextDecoder().decode(r['result.json'] || new Uint8Array())); res.files = r; return res; }
/* 이 브라우저에 남기기(IndexedDB, 실패해도 이번 창에서는 씀) */
const UDB = { open() { return new Promise((res, rej) => { try { const q = indexedDB.open('swcad-robot-user', 1); q.onupgradeneeded = () => q.result.createObjectStore('defs'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); } catch (e) { rej(e); } }); },
  async put(id, def) { try { const d = await this.open(); await new Promise((res, rej) => { const t = d.transaction('defs', 'readwrite'); t.objectStore('defs').put(def, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); d.close(); } catch (e) { } },
  async del(id) { try { const d = await this.open(); await new Promise(res => { const t = d.transaction('defs', 'readwrite'); t.objectStore('defs').delete(id); t.oncomplete = res; t.onerror = res; }); d.close(); } catch (e) { } },
  async all() { try { const d = await this.open(); const r = await new Promise(res => { const t = d.transaction('defs', 'readonly'), q = t.objectStore('defs').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); d.close(); return r; } catch (e) { return []; } } };
const libNote = d => (d.maker === 'URDF' ? 'URDF · ' : T('내 로봇 파일 · ', 'My robot file · ')) + d.joints.length + T('축', ' axes') + (d.reachMm ? ' · ' + Math.round(d.reachMm) + ' mm' : '') + (d.weightKg ? ' · ' + d.weightKg + ' kg' : '');
function userAdd(def, keep) { if (!def || !def.id) return; USERDEF[def.id] = def; const e = { id: def.id, title: def.title || def.id, note: libNote(def), user: true, kind: def.kind }; const k = LIB.findIndex(l => l.id === def.id); if (k >= 0) { if (LIB[k].user) LIB[k] = e; } else LIB.push(e); if (keep !== false) UDB.put(def.id, def); }
function userDel(id) { if (!USERDEF[id]) return false; delete USERDEF[id]; const k = LIB.findIndex(l => l.id === id && l.user); if (k >= 0) LIB.splice(k, 1); UDB.del(id); return true; }
const userReady = UDB.all().then(a => { a.forEach(d => { try { if (validRobot(d) && !LIB.some(l => l.id === d.id && !l.user)) userAdd(d, false); } catch (e) { } }); }).catch(() => { });
const knownId = id => LIB.some(l => l.id === id) || !!USERDEF[id];
/** 파일 여러 개(URDF + 메쉬, zip, ROS 패키지 폴더) → 로봇. 셀이 비었으면 그 로봇으로, 로봇이 있으면 한 대 더 넣음(add:false 면 활성 로봇을 바꿈) */
async function importURDF(files, o) { o = o || {}; if (!files || !files.length) return { ok: false, error: T('파일이 없습니다', 'No files') };
  tell(T('URDF 읽는 중… (파일 ', 'Reading URDF… (files ') + files.length + ')');
  const opts = {}; ['urdf', 'tip', 'id', 'title', 'collision', 'maxTris'].forEach(k => { if (o[k] != null) opts[k] = o[k]; });
  let r; try { r = await urdfCall('swurdf_import', [{ name: '__opts.json', u8: JSON.stringify(opts) }].concat(files.map(f => ({ name: f.path || f.name, u8: f.u8 })))); } catch (e) { r = { ok: false, error: T('URDF 읽기 모듈을 불러오지 못했습니다: ', 'Could not load the URDF module: ') + e.message }; }
  if (!r.ok) { tell(T('URDF 를 읽지 못했습니다: ', 'Could not read the URDF: ') + r.error); if (window.notice && o.quiet !== true) notice(T('URDF 불러오기', 'Import URDF'), r.error); return { ok: false, error: r.error }; }
  const def = r.robot, rep = r.report; if (LIB.some(l => l.id === def.id && !l.user)) def.id += '_urdf'; userAdd(def);
  if (o.load !== false) { await userReady; if (!R) { rbShow(true); const t0 = Date.now(); while (!R && Date.now() - t0 < 15000) await new Promise(z => setTimeout(z, 200)); }
    if (!R || EMPTY || o.add === false) { if (S.wb !== 'rb') rbShow(true); await threeP; await loadLibrary(def.id); } else await addRobot(def.id); }
  const w = rep.warnings || [], msg = T('URDF 로봇을 넣었습니다: ', 'URDF robot added: ') + def.title + ' · ' + rep.axes + T('축 · 도달 ', ' axes · reach ') + rep.reachMm + ' mm · ' + T('삼각형 ', 'triangles ') + rep.triangles + (w.length ? T(' · 알림 ', ' · notes ') + w.length + T('건', '') : '');
  tell(msg); if (w.length && window.notice && o.quiet !== true) notice(T('URDF 불러오기 알림', 'URDF import notes'), msg + '\n\n' + w.slice(0, 12).join('\n') + (w.length > 12 ? '\n…' : ''));
  if (cellRedraw) cellRedraw(); rebuildWins(); refreshTree(); return { ok: true, id: def.id, title: def.title, report: rep }; }
/** 파일 고르기: multiple(URDF+메쉬 또는 zip) / folder(ROS 패키지 폴더) */
function pickURDF(folder) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (folder) { i.webkitdirectory = true; i.setAttribute('webkitdirectory', ''); } else i.accept = '.urdf,.zip,.stl,.dae,.obj,.xacro,.URDF,.ZIP,.STL,.DAE,.OBJ'; i.style.display = 'none'; document.body.append(i);
  let done = false; const fin = v => { if (done) return; done = true; i.remove(); res(v); };
  i.onchange = async () => { const fs = [...(i.files || [])].filter(f => /\.(urdf|zip|stl|dae|obj|xacro)$/i.test(f.name)); if (!fs.length) return fin(null); const out = []; for (const f of fs) out.push({ name: f.name, path: f.webkitRelativePath || f.name, u8: new Uint8Array(await f.arrayBuffer()) }); fin(out); };
  i.addEventListener('cancel', () => fin(null)); window.swPickInput = i; i.click(); }); }
async function importURDFPick(folder, o) { const fs = await pickURDF(folder); if (!fs) return { ok: false, error: T('취소', 'cancelled') }; return importURDF(fs, o); }
/** 내보내기: scope 'robot' = 활성 로봇 하나(베이스가 뿌리), 'cell' = 셀의 로봇 전부 + 치구·툴(world 가 뿌리, 로봇마다 이름 앞붙임) */
function urdfObjTris(o, rel) { const tri = [], v = new THREE.Vector3(); o.group.updateMatrixWorld(true); const M = rel.clone().multiply(o.group.matrixWorld);
  o.group.traverse(m => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return; const W = M4().copy(rel).multiply(m.matrixWorld), p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count; for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(W); tri.push(v.x, v.y, v.z); } });
  void M; return new Uint8Array(new Float32Array(tri).buffer); }
async function exportURDF(scope, o) { o = o || {}; if (!R || EMPTY) return { ok: false, error: T('내보낼 로봇이 없습니다', 'No robot to export') }; stash(); if (scene) scene.updateMatrixWorld(true);
  const cell = scope === 'cell', rs = cell ? ROBOTS.filter(r => r.R) : [CUR], extra = [], env = [];
  const envInv = envG ? M4().copy(envG.matrixWorld).invert() : M4();
  const robots = rs.map(r => { const s2 = r === CUR ? st : r.st, g = r === CUR ? robG : r.robG; const m = g ? M4().copy(envInv).multiply(g.matrixWorld) : mountM(s2); return { def: Object.assign({}, r.R, { tcp: s2.tcp.slice() }), prefix: fileSafe(r.name).replace(/[^A-Za-z0-9_-]/g, '_'), mount: Array.from(m.elements), tcp: s2.tcp.slice() }; });
  if (cell) objs.forEach((ob, k) => { let attach = 'world', rel = envInv; if (ob.attach === 'flange') { const r = ROBOTS.find(x => x.uid === ob.rob) || CUR, fg = r === CUR ? flG : r.flG; if (!fg) return; attach = fileSafe(r.name).replace(/[^A-Za-z0-9_-]/g, '_') + '_flange'; rel = M4().copy(fg.matrixWorld).invert(); }
    const f = 'env/' + k + '.bin'; extra.push({ name: f, u8: urdfObjTris(ob, rel) }); env.push({ name: ob.name, attach, file: f }); });
  const opts = { robots, env, world: cell, name: o.name || (cell ? (typeof CELLDOC === 'string' && CELLDOC ? CELLDOC.replace(/\.[^.]*$/, '') : 'robot_cell') : undefined) };
  let r; try { r = await urdfCall('swurdf_export', [{ name: '__opts.json', u8: JSON.stringify(opts) }].concat(extra)); } catch (e) { r = { ok: false, error: e.message }; }
  if (!r.ok) { tell(T('URDF 내보내기 실패: ', 'URDF export failed: ') + r.error); return { ok: false, error: r.error }; }
  const zname = Object.keys(r.files).find(n => /\.zip$/.test(n)), zip = r.files[zname];
  if (o.download !== false && window.SW && SW.download) SW.download(zname, 'application/zip', zip);
  const rep = r.report; tell(T('URDF 패키지를 내보냈습니다: ', 'URDF package exported: ') + zname + ' (' + rep.urdf + T(', 로봇 ', ', robots ') + rep.robots.length + T(', 물체 ', ', objects ') + rep.objects + ')' + (rep.estimated ? T(' — 질량·관성·effort 일부는 형상으로 추정한 값', ' — some mass, inertia and effort values are estimates') : ''));
  const out = { ok: true, name: zname, report: rep, bytes: zip.length }; if (o.b64) { let t = ''; for (let i = 0; i < zip.length; i += 0x8000) t += String.fromCharCode.apply(null, zip.subarray(i, i + 0x8000)); out.b64 = btoa(t); } return out; }

/* ───── 로봇 불러오기·저장 ───── */
let LIB = [{ id: 'doosan_a0509', title: 'Doosan A0509', note: '협동 로봇 6축 · 5 kg · 900 mm' }, { id: 'doosan_a0912', title: 'Doosan A0912', note: '협동 로봇 6축 · 9 kg · 1200 mm' }, { id: 'epson_t6b602s', title: 'EPSON T6-B602S', note: '스카라 4축 · 6 kg · 600 mm' }, { id: 'epson_ls6b602s', title: 'EPSON LS6-B602S', note: '스카라 4축 · 6 kg · 600 mm' }, { id: 'denso_vs060', title: 'DENSO VS060', note: '수직 다관절 6축 · 4 kg · 605 mm' },
  { id: 'router_mr_lm6090', title: '조각기 MR-LM6090', kind: 'cnc3', note: '3축 갠트리 조각기 · RichAuto DSP A11 · 590×890×95 mm' }, { id: 'mct_3axis', title: '3축 MCT (일반형)', kind: 'cnc3', note: 'CNC 3축 머시닝센터 · 500×400×300 mm (추정값, 파일을 고쳐 쓰기)' }];
function validRobot(r) { return r && (r.format === 'Starworks.Robot' || r.format === 'Starworks.Machine') && Array.isArray(r.joints) && r.joints.length >= 2 && r.mesh && Array.isArray(r.mesh.links) && Array.isArray(r.home) && r.home.length === r.joints.length; }
function setRobot(def) { EMPTY = false; if (view) view.classList.remove('nocell');
  if (Link.connected) { Link.stop(); Link.drop(''); }
  if (!CUR) { CUR = newSlot(); KUID = CUR.uid; }
  const keep = !!CUR.R; R = def; R.motion = R.motion || { jv: 60, ja: 300, lv: 300, la: 600, lrv: 90, lra: 180 }; st.q = R.home.slice(); st.tcp = (R.tcp || [0, 0, 0, 0, 0, 0]).slice(); if (!keep) { st.mount = (R.mount && R.mount.type) || 'floor'; st.yaw = (R.mount && R.mount.yaw) || 0; } st.hand = 1; pts.length = 0; trajs.length = 0; trajSeq = 0; curTraj = 0; SEL = null;
  WB.rb.doc = R.title + pExt(); if (!keep) st.wo = Array.isArray(R.workOrigin) ? R.workOrigin.slice(0, 3) : null; const dn = $id('docname'); if (dn && S.wb === 'rb' && !OV) dn.textContent = WB.rb.doc;
  rebuildRobot(); objs.forEach(o => { if (o.attach === 'flange' && o.rob === CUR.uid) flG.add(o.group); }); if (ROBOTS.length < 2) viewPreset('view_fit_all'); stash(); apply(); drawPath(); refreshTree(); rebuildWins(); save();
  tell(T('로봇: ', 'Robot: ') + R.title);
}
async function loadLibrary(id) { const ld = $id('rbload'); try { await userReady; if (USERDEF[id]) { const d = JSON.parse(JSON.stringify(USERDEF[id])); setRobot(d); return; } tell(T('로봇 파일을 읽는 중…', 'Reading the robot file…')); const r = await fetch(BASE + 'models/' + id + ((LIB.find(l => l.id === id) || {}).kind === 'cnc3' ? '.Machine_SW' : '.Robot_SW')); if (!r.ok) throw new Error(r.status); const def = await r.json(); if (!validRobot(def)) throw new Error('format'); setRobot(def); }
  catch (e) { tell(T('로봇 파일을 읽지 못했습니다: ', 'Could not read the robot file: ') + id + ' (' + e.message + ')'); } finally { if (ld) ld.remove(); } }
async function openRobotFile(given) { if (!window.SW) return; const f = given || await SW.pickFile('.Robot_SW,.Machine_SW,.robot_sw,.machine_sw,.json'); if (!f) return; try { const def = JSON.parse(new TextDecoder().decode(f.u8)); if (!validRobot(def)) throw new Error('format'); if (def.id && !LIB.some(l => l.id === def.id && !l.user)) userAdd(JSON.parse(JSON.stringify(def))); setRobot(def); } catch (e) { tell(T('로봇 파일(.Robot_SW)이 아니거나 내용이 맞지 않습니다', 'Not a robot file (.Robot_SW) or its content is invalid')); } }
function saveRobotFile() { if (!R || !window.SW) return; const o = Object.assign({}, R, { tcp: st.tcp.slice(), mount: { type: st.mount, yaw: st.yaw } }); if (st.wo) o.workOrigin = st.wo.slice(); SW.download((R.id || 'robot') + pExt(), 'application/json', new TextEncoder().encode(JSON.stringify(o))); tell((isMachine() ? T('기계 파일을 저장했습니다: ', 'Machine file saved: ') : T('로봇 파일을 저장했습니다: ', 'Robot file saved: ')) + (R.id || 'robot') + pExt()); }

/* ───── 환경·치구·툴 불러오기 (STP·STL, CAD 모델) ───── */
let occtP = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.crossOrigin = 'anonymous'; s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.append(s); }); }
function occt() { if (!occtP) occtP = loadScript(BASE + 'occt/occt-import-js.js').then(() => window.occtimportjs({ locateFile: n => BASE + 'occt/' + n })).catch(e => { occtP = null; throw e; }); return occtP; }
function parseSTL(u8) { const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = u8.length >= 84 ? dv.getUint32(80, true) : 0;
  if (u8.length >= 84 && 84 + n * 50 === u8.length) { const p = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) p[i * 9 + k] = dv.getFloat32(84 + i * 50 + 12 + k * 4, true); return p; }
  const t = new TextDecoder().decode(u8), re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g, a = []; let m; while ((m = re.exec(t))) a.push(+m[1], +m[2], +m[3]); return new Float32Array(a); }
function addObject(name, parts, where) { const g = new THREE.Group(); g.matrixAutoUpdate = false; let tris = 0; const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  parts.forEach(p => { for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; } });
  parts.forEach(p => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); if (p.idx) geo.setIndex(new THREE.BufferAttribute(p.idx, 1)); geo.computeVertexNormals(); tris += (p.idx ? p.idx.length : p.pos.length / 3) / 3;
    g.add(new THREE.Mesh(geo, mat(p.color ? new THREE.Color(p.color[0], p.color[1], p.color[2]) : where === 'flange' ? 0xf2a23a : 0xb9c4d2, { side: THREE.DoubleSide }))); });
  const o = { id: ++objSeq, name, attach: where, pose: [0, 0, 0, 0, 0, 0], scale: 1, size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], group: g, tris: Math.round(tris) }; objs.push(o); attach(o, where); apply(); refreshTree(); if (cellRedraw) cellRedraw(); return o; }
function attach(o, where) { o.attach = where; if (where === 'flange') o.rob = CUR ? CUR.uid : 0; (where === 'flange' ? flG : envG).add(o.group); }
async function importFile(where) { if (!window.SW || !R) return; const f = await SW.pickFile('.stp,.step,.STP,.STEP,.igs,.iges,.stl,.STL'); if (!f) return; tell(T('읽는 중: ', 'Reading: ') + f.name);
  try { let parts; if (/\.stl$/i.test(f.name)) parts = [{ pos: parseSTL(f.u8) }];
    else { const oc = await occt(), r = /\.ig(e)?s$/i.test(f.name) ? oc.ReadIgesFile(f.u8, null) : oc.ReadStepFile(f.u8, null); if (!r || !r.success || !r.meshes.length) throw new Error(T('형상을 찾지 못했습니다', 'no shape found')); parts = r.meshes.map(m => ({ pos: new Float32Array(m.attributes.position.array), idx: new Uint32Array(m.index.array), color: m.color || null })); }
    if (!parts[0].pos.length) throw new Error(T('형상을 찾지 못했습니다', 'no shape found')); const o = addObject(f.name.replace(/\.[^.]+$/, ''), parts, where); openWin('cell');
    tell((where === 'flange' ? T('툴을 로봇 끝단에 달았습니다: ', 'Tool mounted on the flange: ') : T('셀에 놓았습니다: ', 'Placed in the cell: ')) + o.name + ' (' + o.tris.toLocaleString() + T(' 삼각형)', ' triangles)')); }
  catch (e) { tell(T('파일을 읽지 못했습니다: ', 'Could not read the file: ') + (e && e.message || e)); } }
function fromCad() { if (!window.SW || !SW.send || !R) return tell(T('CAD 엔진이 준비되지 않았습니다', 'The CAD engine is not ready'));
  const old = window.nativeFile; let done = false; const back = () => { if (window.nativeFile === hook) window.nativeFile = old; };
  const hook = f => { back(); if (done) return old && old(f); done = true; if (!/\.stl$/i.test(f.name || '')) return old && old(f);
    try { const u8 = Uint8Array.from(atob(f.b64), c => c.charCodeAt(0)), pos = parseSTL(u8); if (!pos.length) throw new Error('empty'); const o = addObject(String(f.name).replace(/\.[^.]+$/, ''), [{ pos }], 'world'); openWin('cell'); tell(T('CAD 모델을 셀에 놓았습니다: ', 'CAD model placed in the cell: ') + o.name); }
    catch (e) { tell(T('CAD 모델을 가져오지 못했습니다. 먼저 Part 나 Assembly 에서 모델을 만들어 주십시오', 'Could not bring the CAD model. Create a model in Part or Assembly first')); } };
  window.nativeFile = hook; tell(T('지금 CAD 모델을 가져오는 중…', 'Bringing the current CAD model…')); SW.send({ t: 'save', ext: 'stl' });
  setTimeout(() => { if (!done) { done = true; back(); tell(T('CAD 모델을 가져오지 못했습니다. 먼저 Part 나 Assembly 에서 모델을 만들어 주십시오', 'Could not bring the CAD model. Create a model in Part or Assembly first')); } }, 6000);
  setTimeout(() => { if (!done) { done = true; back(); tell(T('가져올 CAD 모델이 없습니다. 먼저 Part 나 Assembly 에서 모델을 만들어 주십시오', 'No CAD model to bring. Create a model in Part or Assembly first')); } }, 6000); }

/* ───── 트리 ───── */
/* ───── 트리: 줄 하나가 물체 하나 (로봇·툴·환경·궤적·점) ───── */
let SEL = null;                                   // {k:'robot'|'joints'|'mount'|'comm'|'obj'|'traj'|'pt', id}
const FOLD = {};                                  // 접힌 줄 (키 → true). 패턴은 처음에 접어 둔다
const selIs = (k, id) => SEL && SEL.k === k && SEL.id === id;
const objOf = id => objs.find(o => o.id === id);
function selectNode(k, id, quiet) { SEL = k ? { k, id } : null; hiliteSel(); (treeEl ? treeEl.querySelectorAll('.r') : []).forEach(r => r.classList.toggle('sel', !!SEL && r.dataset.k === SEL.k && (r.dataset.id === '' ? 0 : +r.dataset.id) === SEL.id)); if (!quiet && WINS.props.el) { closeWin('props', true); openWin('props'); } }
function hiliteSel() { if (!scene) return; if (robG) [0, 1, 2].forEach(i => { const p = robG.getObjectByName('pl' + i); if (p) p.traverse(m => { if (m.isMesh) m.material.opacity = selIs('pl', i) ? 0.45 : m.userData.op; }); }); ROBOTS.forEach(r => { const L = r === CUR ? linkG : r.linkG, on = r === CUR && selIs('robot', 0); (L || []).forEach(m => { if (m.material && m.material.emissive) m.material.emissive.setHex(on ? 0x4a2600 : 0); }); }); objs.forEach(o => o.group.traverse(m => { if (m.material && m.material.emissive) m.material.emissive.setHex(selIs('obj', o.id) ? 0x8a3a00 : 0); }));
  if (!selLine) { selLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xfde047, depthTest: false })); selLine.renderOrder = 5; scene.add(selLine); selDot = new THREE.Mesh(new THREE.SphereGeometry(6, 14, 10), new THREE.MeshBasicMaterial({ color: 0xfde047, depthTest: false })); selDot.renderOrder = 6; scene.add(selDot); }
  const W = q => posOf(mountM().multiply(tcpPose(q))); let v = [];
  if (SEL && SEL.k === 'traj') v = pts.filter(p => p.g === SEL.id).map(p => W(p.q));
  selLine.geometry.dispose(); selLine.geometry = new THREE.BufferGeometry().setFromPoints(v); selLine.visible = v.length > 1;
  const sp = SEL && SEL.k === 'pt' ? pts[SEL.id] : null; selDot.visible = !!sp; if (sp) selDot.position.copy(W(sp.q)); draw3(); }
let selLine = null, selDot = null;
function removeObj(o) { o.group.parent && o.group.parent.remove(o.group); const k = objs.indexOf(o); if (k >= 0) objs.splice(k, 1); if (selIs('obj', o.id)) SEL = null; if (cellRedraw) cellRedraw(); refreshTree(); hiliteSel(); }
function toggleVis(o) { o.group.visible = !o.group.visible; if (cellRedraw) cellRedraw(); refreshTree(); draw3(); }
async function playTraj(id) { let ok = true; for (const p of pts.filter(x => x.g === id)) ok = (await goTo(p.q.slice(), p.type, p.v, p)) && ok; return ok; }
function reverseTraj(id) { const t = trajOf(id); if (!t || t.kind !== 'manual') return false; const [a, b] = trajRange(id); if (a < 0) return false; const seg = pts.slice(a, b + 1).reverse(); pts.splice(a, seg.length, ...seg); afterEdit(); return true; }
function afterEdit() { drawPath(); hiliteSel(); refreshTree(); rebuildWins(); save(); }
function deleteSel() { if (!SEL) return; const s = SEL; if (s.k === 'obj') { const o = objOf(s.id); if (o) removeObj(o); draw3(); }
  else if (s.k === 'traj') { delTraj(s.id); SEL = null; afterEdit(); } else if (s.k === 'pt') { pts.splice(s.id, 1); pruneTrajs(); SEL = null; afterEdit(); } }
function propsOf(k, id) { selectNode(k, id, true); const w = { robot: 'lib', joints: 'joint', mount: 'mount', comm: 'link' }[k]; if (w) return openWin(w);
  if (k === 'traj' && trajOf(id) && trajOf(id).kind === 'pattern') { const tr = trajOf(id); curTraj = id; WINS.pattern.prm = patPrm(tr.prm); WINS.pattern.editId = id; if (WINS.pattern.el) closeWin('pattern', true); return openWin('pattern'); }
  if (WINS.props.el) closeWin('props', true); openWin('props'); }
function renameRow(rowEl, get, set) { const inp = document.createElement('input'); inp.value = get(); inp.style.cssText = 'font:inherit;width:150px;height:20px;padding:0 4px;color:#0f172a'; rowEl.textContent = ''; rowEl.append(inp); inp.focus(); inp.select();
  let done = false; const fin = ok => { if (done) return; done = true; const v = inp.value.trim(); if (ok && v) set(v); afterEdit(); if (cellRedraw) cellRedraw(); };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); }; inp.onblur = () => fin(true); inp.onclick = e => e.stopPropagation(); inp.ondblclick = e => e.stopPropagation(); }
function nodeMenu(k, id, x, y, rowEl) { const it = [], add = (ko, en, fn, dis) => it.push({ label: T(ko, en), fn, dis: !!dis }), sep = () => it.push({ sep: true });
  add('속성', 'Properties', () => propsOf(k, id));
  if (k === 'obj') { const o = objOf(id); if (!o) return; add(o.group.visible ? '가리기' : '보이기', o.group.visible ? 'Hide' : 'Show', () => toggleVis(o)); add('이름 바꾸기', 'Rename', () => renameRow(rowEl, () => o.name, v => { o.name = v; }));
    add(o.attach === 'flange' ? '셀에 내려놓기' : '끝단(플랜지)에 달기', o.attach === 'flange' ? 'Detach to cell' : 'Attach to flange', () => { attach(o, o.attach === 'flange' ? 'world' : 'flange'); apply(); if (cellRedraw) cellRedraw(); refreshTree(); });
    if (o.attach === 'world') add('이 물체 위에 패턴 만들기', 'Pattern on this object', () => { WINS.pattern.prm = patPrm(Object.assign({}, WINS.pattern.prm || {}, { ref: o.id, origin: [0, 0, +(o.size[2] * (o.scale || 1)).toFixed(1)] })); WINS.pattern.editId = 0; if (WINS.pattern.el) closeWin('pattern', true); openWin('pattern'); });
    sep(); add('지우기', 'Delete', () => { removeObj(o); draw3(); }); }
  else if (k === 'traj') { const t = trajOf(id); if (!t) return; add('이 궤적만 재생', 'Play this trajectory', () => playTraj(id)); add('방향 뒤집기', 'Reverse', () => reverseTraj(id), t.kind !== 'manual');
    add('이름 바꾸기', 'Rename', () => renameRow(rowEl, () => t.name, v => { t.name = v; })); sep(); add('지우기', 'Delete', () => { delTraj(id); SEL = null; afterEdit(); }); }
  else if (k === 'pt') { const p = pts[id]; if (!p) return; add('여기로 이동', 'Go here', () => goTo(p.q.slice(), p.type, p.v, p)); add('지금 자세로 바꾸기', 'Replace with current pose', () => { p.q = st.q.slice(); afterEdit(); }, !!(trajOf(p.g) && trajOf(p.g).kind === 'pattern'));
    sep(); add('지우기', 'Delete', () => { pts.splice(id, 1); pruneTrajs(); SEL = null; afterEdit(); }); }
  else if (k === 'robot') { add(st.hid ? '보이기 (Hide/Show)' : '가리기 (Hide/Show)', 'Hide/Show', () => hideRobot(CUR)); sep(); add('작업 원점 찍기 (Work Origin)', 'Pick work origin', () => armPick('origin')); add('지금 공구 끝을 작업 원점으로', 'Set work origin at the tool tip', () => setWO(poseOf(st.q), T('공구 끝', 'tool tip'))); add('작업 원점 지우기', 'Clear work origin', () => setWO(null), !st.wo); sep(); add('면을 찍어 놓기', 'Place on a face', () => armPick('face')); add('점을 찍어 옮기기', 'Move to a picked point', () => armPick('point')); add('설치·위치 창', 'Mount and position window', () => openWin('mount')); if (ECAM) add(SOLO ? 'Product 로 돌아가기' : '새 창으로 열기 (로봇만 보기)', SOLO ? 'Back to the Product' : 'Open in New Window', () => solo(!SOLO)); sep(); LIB.forEach(l => { if (l.id !== R.id) add('모델 바꾸기: ' + l.title, 'Change model: ' + l.title, () => loadLibrary(l.id)); }); sep(); add(isMachine() ? '기계 파라미터 파일 저장 (.Machine_SW)' : '로봇 파라미터 파일 저장 (.Robot_SW)', isMachine() ? 'Save machine parameter file (.Machine_SW)' : 'Save robot parameter file (.Robot_SW)', () => saveRobotFile()); add('URDF 로 내보내기 (ROS·Gazebo·Isaac Sim)', 'Export URDF (ROS, Gazebo, Isaac Sim)', () => exportURDF('robot')); add('로봇 프로그램 파일 저장 (.RobotProg_SW)', 'Save robot program file (.RobotProg_SW)', () => saveProgFile()); add('로봇 프로그램 파일 불러오기', 'Open robot program file', () => openProgFile()); add('이름 바꾸기', 'Rename', () => renameRow(rowEl.querySelector('.tx') || rowEl, () => CUR.name, v => { CUR.name = v; })); sep(); add('이 로봇 지우기', 'Delete this robot', () => askDel(CUR.name, () => removeRobot(CUR))); }
  else if (k === 'pl') { it.length = 0; add(PLN[id] + ' 을 면에 맞추기 (3D 에서 면 찍기)', 'Align ' + PLN[id] + ' with a face (click it in 3D)', () => armPick('plane', id)); add('설치·위치 창', 'Mount and position window', () => openWin('mount')); }
  else if (k === 'rob') { it.length = 0; const r = robOf(id); add(r.st.hid ? '보이기 (Hide/Show)' : '가리기 (Hide/Show)', 'Hide/Show', () => hideRobot(r)); add('활성 로봇으로', 'Make active', () => activate(r)); add('모델 바꾸기…', 'Change model…', () => { activate(r); openWin('lib'); }); sep(); add('이 로봇 지우기', 'Remove this robot', () => askDel(r.name, () => removeRobot(r))); }
  else if (k === 'cell') { it.length = 0; add('가리기/보이기 (Hide/Show)', 'Hide/Show', () => hideCell(), EMPTY); add('모두 보이기', 'Show all', () => hideCell(false), EMPTY); sep(); LIB.forEach(l => add('로봇 추가: ' + l.title, 'Add robot: ' + l.title, () => addRobot(l.id))); sep(); add('로봇 고르기 창', 'Robot Library window', () => openWin('lib')); add('RobotCell 파일 불러오기', 'Open RobotCell file', () => openCellFile()); add('지난번 구성 되살리기', 'Restore previous cell', () => restoreLast(), !LAST); add('RobotCell 저장 (한 파일)', 'Save RobotCell (one file)', () => saveCellFile(), EMPTY); add('하부 파일까지 모두 저장 (파라미터·프로그램 따로)', 'Save all (parameters and programs as separate files)', () => saveCellFile(true), EMPTY); add('RobotCell 지우기', 'Delete RobotCell', () => askDel('RobotCell.1', deleteCell)); sep(); add('통합 제어 (Cell Program)', 'Cell Program', () => openWin('cellprog')); add('환경·치구 불러오기 (STP)', 'Import fixture (STEP)', () => importFile('world')); sep(); add('URDF 불러오기 (로봇 추가)', 'Import URDF (add robot)', () => importURDFPick(false)); add('URDF 폴더 불러오기 (ROS 패키지)', 'Import URDF folder (ROS package)', () => importURDFPick(true)); add('셀 전체 URDF 내보내기 (로봇·치구·툴)', 'Export the whole cell as URDF', () => exportURDF('cell'), EMPTY); }
  else if (k === 'prog') { it.length = 0; add('통합 제어 창', 'Cell Program window', () => openWin('cellprog')); add('동시 재생', 'Play all', () => playCell()); add('충돌 미리 검사', 'Check', () => { const r = checkCell(); tell(r.error || ((r.ok ? T('충돌 없음', 'No collision') : T('충돌 있음', 'Collision')) + ' · ' + f1(r.min) + ' mm ' + r.where)); }); }
  else if (k === 'trajs') { it.length = 0; add('티칭 포인트 창', 'Teaching Points window', () => openWin('teach')); add('고른 선을 궤적으로 (Part·GSD)', 'Selected curve to trajectory', () => requestCurve()); add('표면 패턴 만들기', 'New surface pattern', () => { WINS.pattern.editId = 0; openWin('pattern'); }); add('새 궤적 시작', 'Start a new trajectory', () => { newTraj('manual'); tell(T('다음에 저장하는 점부터 새 궤적에 들어갑니다', 'Points saved from now go into a new trajectory')); }); }
  else if (k === 'tools' || k === 'env') { it.length = 0; add(k === 'tools' ? '툴 불러오기 (STP)' : '환경·치구 불러오기 (STP)', k === 'tools' ? 'Import tool (STEP)' : 'Import fixture (STEP)', () => importFile(k === 'tools' ? 'flange' : 'world')); if (k === 'env') add('지금 CAD 모델 가져오기', 'Bring current CAD model', () => fromCad()); add('셀 구성 창', 'Cell Objects window', () => openWin('cell')); }
  if (typeof popMenu === 'function') popMenu(it, x, y); }
function refreshTree() { const t = treeEl; if (!t || !R) return;
  const li = (cls, text, k, id, kids, fold) => { const key = k + ':' + (id == null ? '' : id), has = !!kids, shut = has && (FOLD[key] != null ? FOLD[key] : !!fold);
    return '<li><div class="r ' + cls + (selIs(k, id == null ? 0 : id) ? ' sel' : '') + '" data-k="' + k + '" data-id="' + (id == null ? '' : id) + '"><span class="tw" data-f="' + key + '" data-d="' + (fold ? 1 : 0) + '">' + (has ? (shut ? '+' : '−') : '') + '</span><span class="tx">' + text + '</span></div>' + (has && !shut ? '<ul>' + kids + '</ul>' : '') + '</li>'; };
  const tools = objs.filter(o => o.attach === 'flange' && o.rob === (CUR && CUR.uid)), env = objs.filter(o => o.attach === 'world' && !o.cad);
  const oLi = o => li(o.group.visible ? '' : 'hid', esc(o.name), 'obj', o.id);
  const pLi = i => { const p = pts[i]; return li(p.c ? 'cut' : '', 'P' + (i + 1) + ' ' + mvName(p) + ' <i>' + f1(p.v) + (p.type === 'J' ? ' °/s' : ' mm/s') + '</i>', 'pt', i); };
  const tLi = tr => { const [a, b] = trajRange(tr.id); let kids = ''; if (a >= 0) for (let i = a; i <= b; i++) kids += pLi(i); const n = a < 0 ? 0 : b - a + 1;
    return li('k3', (tr.kind === 'pattern' ? '▦ ' : '') + esc(tr.name) + ' <i>' + (tr.kind === 'pattern' ? kindLabel(tr.prm.kind) + ' · ' : '') + n + T('점', ' pts') + '</i>', 'traj', tr.id, kids, tr.kind === 'pattern'); };
  const mountT = { floor: T('바닥', 'floor'), wall: T('벽', 'wall'), ceiling: T('천장', 'ceiling'), face: T('면 위', 'on a face') }[st.mount] || st.mount;
  const robLi = r => (r === CUR ? li('k1' + (st.hid ? ' hid' : ''), '● ' + esc(r.name) + ': ' + esc(R.title), 'robot', 0, PLN.map((p, i) => li('', '▱ ' + p, 'pl', i)).join('') + li('', T('관절 ', 'Joints ') + '(' + nJ() + ')', 'joints', 0) + li('', T('설치·TCP', 'Mount / TCP') + ' <i>' + mountT + ' · ' + st.base.map(v => (+v).toFixed(0)).join(', ') + '</i>', 'mount', 0) + li('', T('통신', 'Communication') + ' <i>' + esc((R.comm && R.comm.type) || '-') + '</i>', 'comm', 0)
      + li('k2', T('툴', 'Tools') + ' (' + tools.length + ')', 'tools', null, tools.map(oLi).join('')) + li('k2', 'Setup.1 <i>' + T('작업 ', 'operations ') + trajs.length + '</i>', 'trajs', null, trajs.map(tLi).join('')))
    : li('k1 off' + (r.st.hid ? ' hid' : ''), '○ ' + esc(r.name) + ': ' + esc(r.R.title) + ' <i>' + T('궤적 ', 'trajectories ') + r.trajs.length + ' · ' + T('점 ', 'points ') + r.pts.length + '</i>', 'rob', r.uid));
  t.innerHTML = '<ul>' + li('k1', OV ? 'RobotCell.1' : 'RobotCell1', 'cell', null, (EMPTY ? li('off', '<i>' + T('로봇 없음 · 오른쪽 단추 > 로봇 추가', 'no robot · right-click > Add robot') + '</i>', 'cell', null) : ROBOTS.filter(r => r.R).map(robLi).join(''))
    + li('k2', T('환경·치구', 'Environment') + ' (' + env.length + ')', 'env', null, env.map(oLi).join(''))
    + li('k2', T('통합 제어', 'Cell Program') + ' <i>' + (PROG.steps.length ? PROG.steps.length + T('단계', ' steps') : T('모두 동시에', 'all together')) + '</i>', 'prog', null)) + '</ul>';
  const info = e => { const r = e.target.closest('.r'); if (!r) return null; const k = r.dataset.k, id = r.dataset.id === '' ? 0 : +r.dataset.id; return { r, k, id }; };
  t.onclick = e => { const tw = e.target.closest('.tw'); if (tw && tw.textContent) { const key = tw.dataset.f, cur = FOLD[key] != null ? FOLD[key] : tw.dataset.d === '1'; FOLD[key] = !cur; return refreshTree(); }
    const n = info(e); if (!n) return; if (S.wb !== 'rb' && (n.k === 'rob' || n.k === 'robot' || n.k === 'cell') && seatPick(n.k === 'rob' ? robOf(n.id) : CUR)) return; if ((n.k === 'rob' || n.k === 'robot') && manipDlg()) { MANIPR = true; MANIPC = false; setTimeout(manipGizmo, 0); } if (n.k === 'cell' && S.wb !== 'rb') { MANIPC = true; MANIPR = false; setTimeout(manipGizmo, 0); }
    if (n.k === 'rob') return void activate(robOf(n.id)); if (n.k === 'cell') return void selectNode('cell', 0, true); if (['tools', 'env', 'trajs', 'prog'].includes(n.k)) return; selectNode(n.k, n.id);
    if (n.k === 'pl' && S.wb !== 'rb') { const c = carrOf(CUR); if (c && window.SW && SW.select) { try { SW.select(Array.isArray(c.planes) && c.planes[n.id] != null ? c.planes[n.id] : 'p' + c.comp + ':' + (n.id + 1)); } catch (e2) { } } } };
  t.ondblclick = e => { if (e.target.closest('.tw') || e.target.tagName === 'INPUT') return; const n = info(e); if (!n) return; if (n.k === 'pl') return void armPick('plane', n.id); if (OV && S.wb !== 'rb') { if (n.k === 'rob') activate(robOf(n.id), true); setWB('rb'); if (['cell', 'rob', 'robot'].includes(n.k)) return; }   // 어셈블리에서 로봇 줄을 두 번 누르면 로봇 작업대로 (파트 줄 → Part Design 과 같음)
    if (n.k === 'tools' || n.k === 'env') return openWin('cell'); if (n.k === 'trajs') return openWin('teach'); if (n.k === 'prog') return openWin('cellprog'); if (n.k === 'cell' || n.k === 'rob') return; propsOf(n.k, n.id); };
  t.oncontextmenu = e => { const n = info(e); if (!n) return; e.preventDefault(); e.stopPropagation(); if (n.k === 'cell') selectNode('cell', 0, true); else if (!['tools', 'env', 'trajs', 'prog', 'rob'].includes(n.k)) selectNode(n.k, n.id); const r2 = t.querySelector('.r.sel .tx') || n.r; nodeMenu(n.k, n.id, e.clientX, e.clientY, ['obj', 'traj'].includes(n.k) ? r2 : n.r); }; }
defWin('props', ['속성', 'Properties'], body => {
  const s = SEL, note = h => body.append(row('note', h)), kv = (rows) => { const t = document.createElement('table'); t.innerHTML = rows.map(r => '<tr><td>' + r[0] + '</td><td class="n" style="text-align:left;white-space:normal">' + r[1] + '</td></tr>').join(''); body.append(t); };
  const nameF = (get, set) => { const g = row('g g1'), w = document.createElement('div'); w.innerHTML = '<label>' + T('이름', 'Name') + '</label>'; const i = document.createElement('input'); i.type = 'text'; i.value = get(); i.onchange = () => { if (i.value.trim()) { set(i.value.trim()); refreshTree(); if (cellRedraw) cellRedraw(); save(); } }; w.append(i); g.append(w); body.append(g); };
  if (!s) return note(T('트리에서 줄을 고르십시오.', 'Select a row in the tree.'));
  if (s.k === 'obj') { const o = objOf(s.id); if (!o) return note('-'); nameF(() => o.name, v => { o.name = v; });
    body.append(row('note', o.attach === 'flange' ? T('위치 (플랜지 기준, mm · °)', 'Pose (relative to the flange, mm · °)') : T('위치 (셀 좌표, mm · °)', 'Pose (cell coordinates, mm · °)')), fields(['X', 'Y', 'Z', 'RX', 'RY', 'RZ'], o.pose, 6, v => { o.pose = v; apply(); if (cellRedraw) cellRedraw(); }));
    kv([[T('종류', 'Kind'), o.attach === 'flange' ? T('툴 (끝단에 달림)', 'Tool (on the flange)') : T('환경·치구', 'Environment / fixture')], [T('크기', 'Size'), o.size.map(v => (v * (o.scale || 1)).toFixed(1)).join(' × ') + ' mm'], [T('삼각형', 'Triangles'), o.tris.toLocaleString()], [T('파일 단위 배율', 'Unit scale'), String(o.scale || 1)]]);
    { const l = document.createElement('label'); l.className = 'ck'; const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !o.nocol; c.onchange = () => { o.nocol = !c.checked; apply(); }; l.append(c, document.createTextNode(' ' + T('충돌 검사에 넣기', 'Include in collision check'))); body.append(l); }
    const bs = row('bs'); bs.append(btn(o.group.visible ? T('가리기', 'Hide') : T('보이기', 'Show'), () => { toggleVis(o); closeWin('props', true); openWin('props'); }), btn(T('셀 구성 창', 'Cell Objects'), () => openWin('cell')), btn(T('지우기', 'Delete'), () => { removeObj(o); draw3(); closeWin('props', true); openWin('props'); })); body.append(bs); }
  else if (s.k === 'traj') { const tr = trajOf(s.id); if (!tr) return note('-'); const [a, b] = trajRange(tr.id), n = a < 0 ? 0 : b - a + 1; nameF(() => tr.name, v => { tr.name = v; });
    const rows = [[T('종류', 'Kind'), tr.kind === 'pattern' ? T('표면 패턴 · ', 'Surface pattern · ') + kindLabel(tr.prm.kind) : T('저장한 점 묶음', 'Saved points')], [T('점', 'Points'), n + (n ? ' (P' + (a + 1) + '–P' + (b + 1) + ')' : '')]];
    if (tr.kind === 'pattern') { const p = tr.prm, ro = p.ref && objOf(p.ref); rows.push([T('기준 틀', 'Reference'), ro ? esc(ro.name) : T('셀 좌표', 'Cell coordinates')], [T('원점 · Z 회전', 'Origin · RZ'), p.origin.map(f1).join(', ') + ' · ' + f1(p.rot) + '°'], [T('길이 × 폭 · 간격', 'Length × width · pitch'), f1(p.L) + ' × ' + f1(p.W) + ' · ' + f1(p.pitch) + ' mm'], [T('절삭 속도', 'Cut speed'), f1(p.vel) + ' mm/s'], [T('진입 · 이탈 · 들어올림', 'Lead-in · lead-out · lift'), f1(p.leadin) + ' · ' + f1(p.leadout) + ' · ' + f1(p.lift) + ' mm']); }
    kv(rows); const bs = row('bs'); if (tr.kind === 'pattern') bs.append(btn(T('패턴 값 고치기', 'Edit pattern'), () => propsOf('traj', tr.id), 'pri'), btn(T('기준 물체에 맞춰 갱신', 'Update to reference'), () => { const r = updatePattern(tr.id, {}); if (!r.ok) tell(r.error); }));
    bs.append(btn(T('재생', 'Play'), () => playTraj(tr.id)), btn(T('정지', 'Stop'), () => { stopFlag = true; })); if (tr.kind === 'manual') bs.append(btn(T('방향 뒤집기', 'Reverse'), () => reverseTraj(tr.id))); bs.append(btn(T('지우기', 'Delete'), () => { delTraj(tr.id); SEL = null; afterEdit(); })); body.append(bs); }
  else if (s.k === 'pt') { const p = pts[s.id]; if (!p) return note('-'); const tr = trajOf(p.g), locked = !!(tr && tr.kind === 'pattern');
    kv([[T('점', 'Point'), 'P' + (s.id + 1) + (tr ? ' · ' + esc(tr.name) : '')], [T('이동', 'Move'), p.type === 'L' ? 'MoveL' + (p.c ? T(' (절삭)', ' (cutting)') : '') : p.type === 'C' ? 'MoveC' + (p.ang ? ' ' + p.ang + '°' : '') : 'MoveJ'], [T('관절값', 'Joints'), p.q.map(f1).join(', ')], [T('TCP 좌표', 'TCP pose'), poseOf(p.q).map(f1).join(', ')]]);
    body.append(fields([T('속도', 'Speed') + (p.type === 'J' ? ' °/s' : ' mm/s')], [p.v], 1, v => { p.v = Math.max(1, v[0]); refreshTree(); save(); }));
    const bs = row('bs'); bs.append(btn(T('여기로 이동', 'Go here'), () => goTo(p.q.slice(), p.type, p.v, p), 'pri')); if (!locked) bs.append(btn(T('지금 자세로 바꾸기', 'Replace with current pose'), () => { p.q = st.q.slice(); afterEdit(); }), btn(p.type === 'L' ? T('MoveJ 로', 'To MoveJ') : T('MoveL 로', 'To MoveL'), () => { p.type = p.type === 'L' ? 'J' : 'L'; p.v = p.type === 'L' ? R.motion.lv : R.motion.jv; afterEdit(); }));
    bs.append(btn(T('지우기', 'Delete'), () => { pts.splice(s.id, 1); pruneTrajs(); SEL = null; afterEdit(); })); body.append(bs); if (locked) note(T('패턴에 든 점입니다. 위치는 패턴 값을 고쳐 바꾸십시오.', 'This point belongs to a pattern. Change its position through the pattern values.')); }
  else { kv([[T('로봇', 'Robot'), esc(R.title)], [T('종류', 'Kind'), isMachine() ? T('기계 · 직선 3축 ', 'Machine · 3 linear axes ') + ((R.machine || {}).controller || '') : isScara() ? T('스카라 4축', 'SCARA, 4 axes') : T('수직 다관절 ', 'Articulated, ') + nJ() + T('축', ' axes')], [T('설치', 'Mount'), st.mount + ' · ' + T('베이스 ', 'base ') + st.base.map(f1).join(', ')], ['TCP', st.tcp.map(f1).join(', ')], [T('통신', 'Communication'), esc((R.comm && R.comm.type) || '-')]]);
    const t = document.createElement('table'); t.innerHTML = '<tr><th>' + T('관절', 'Joint') + '</th><th>' + T('범위', 'Range') + '</th><th>' + T('속도', 'Speed') + '</th></tr>' + R.joints.map((j, i) => '<tr><td>J' + (i + 1) + '</td><td class="n">' + f1(j.min) + ' … ' + f1(j.max) + '</td><td class="n">' + (j.vmax != null ? f1(j.vmax) : '-') + '</td></tr>').join(''); body.append(t);
    const bs = row('bs'); bs.append(btn(T('관절 조작', 'Joint Jog'), () => openWin('joint')), btn(T('설치와 툴', 'Mount and Tool'), () => openWin('mount')), btn(T('로봇 바꾸기', 'Change robot'), () => openWin('lib'))); body.append(bs); }
});
document.addEventListener('pointerdown', e => { if (SEL && (SEL.k === 'robot' || SEL.k === 'cell') && e.target.closest && e.target.closest('#tree .row') && !e.target.closest('#rbtree')) { selectNode(null); refreshTree(); } }, true);
window.addEventListener('keydown', e => { if (typeof S === 'undefined' || !SEL) return; if (S.wb !== 'rb') { const tg = e.target; if (e.key === ' ' && (SEL.k === 'robot' || SEL.k === 'cell') && OV && cellHere() && ovWB() && !(tg && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(tg.tagName))) { e.preventDefault(); e.stopImmediatePropagation(); if (e.shiftKey) hideCell(false); else if (SEL.k === 'cell') hideCell(); else hideRobot(CUR); return; } if (e.key === 'Delete' && (SEL.k === 'robot' || SEL.k === 'cell') && OV && cellHere() && ovWB() && !(tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) { e.preventDefault(); e.stopImmediatePropagation(); if (!$id('rbdelask')) { if (SEL.k === 'cell') askDel('RobotCell.1', deleteCell); else askDel(CUR.name, () => removeRobot(CUR)); } } return; } const tg = e.target; if (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable)) return;
  if (e.key === 'Delete' && SEL.k === 'cell') { e.preventDefault(); e.stopImmediatePropagation(); if (!$id('rbdelask')) askDel('RobotCell.1', deleteCell); }
  else if (e.key === 'Delete' && SEL.k === 'robot') { e.preventDefault(); e.stopImmediatePropagation(); if (!$id('rbdelask')) askDel(CUR.name, () => removeRobot(CUR)); }
  else if (e.key === 'Delete' && ['obj', 'traj', 'pt'].includes(SEL.k)) { e.preventDefault(); e.stopImmediatePropagation(); deleteSel(); }
  else if (e.key === ' ' && !e.shiftKey && SEL.k === 'obj') { const o = objOf(SEL.id); if (o) { e.preventDefault(); e.stopImmediatePropagation(); toggleVis(o); } }
  else if (e.key === ' ' && !e.shiftKey && (SEL.k === 'robot' || SEL.k === 'cell')) { e.preventDefault(); e.stopImmediatePropagation(); if (SEL.k === 'cell') hideCell(); else hideRobot(CUR); }
  else if (e.key === ' ' && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); if (!EMPTY) hideCell(false); objs.forEach(o => { o.group.visible = true; }); if (cellRedraw) cellRedraw(); refreshTree(); draw3(); }
  else if (e.key === 'Enter' && e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); propsOf(SEL.k, SEL.id); }
  else if (e.key === 'F2' && ['obj', 'traj'].includes(SEL.k)) { const r = treeEl.querySelector('.r.sel .tx'); if (r) { e.preventDefault(); const s = SEL; if (s.k === 'obj') { const o = objOf(s.id); renameRow(r, () => o.name, v => { o.name = v; }); } else { const t = trajOf(s.id); renameRow(r, () => t.name, v => { t.name = v; }); } } } }, true);

defWin('cellprog', ['통합 제어 (Cell Program)', 'Cell Program'], body => {
  stash(); const m = msgEl(), tb = document.createElement('table');
  const draw = () => { let h = '<tr><th>' + T('단계', 'Step') + '</th>' + ROBOTS.map(r => '<th>' + esc(r.name) + '</th>').join('') + '<th>' + T('맞춤', 'Sync') + '</th><th></th></tr>';
    PROG.steps.forEach((s, i) => { h += '<tr><td>' + (i + 1) + '</td>' + ROBOTS.map(r => '<td><select data-s="' + i + '" data-r="' + r.uid + '">' + progItems(r).map(o => '<option value="' + o[0] + '"' + (String(s.items[r.uid] || '') === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></td>').join('')
      + '<td><select data-s="' + i + '" data-y="1"><option value="start"' + (s.sync !== 'end' ? ' selected' : '') + '>' + T('같이 시작', 'Start together') + '</option><option value="end"' + (s.sync === 'end' ? ' selected' : '') + '>' + T('같이 끝', 'End together') + '</option></select></td><td><button class="mini" data-x="' + i + '">×</button></td></tr>'; });
    tb.innerHTML = h + (PROG.steps.length ? '' : '<tr><td colspan="' + (ROBOTS.length + 3) + '">' + T('단계가 없으면 모든 로봇이 자기 전체 궤적을 동시에 시작합니다.', 'With no steps every robot starts its whole trajectory at the same time.') + '</td></tr>'); };
  tb.onchange = e => { const t = e.target, s = PROG.steps[+t.dataset.s]; if (!s) return; if (t.dataset.y) s.sync = t.value; else s.items[+t.dataset.r] = t.value; save(); };
  tb.onclick = e => { const x = e.target.dataset.x; if (x != null) { PROG.steps.splice(+x, 1); draw(); save(); refreshTree(); } };
  const bs = row('bs');
  bs.append(btn(T('단계 추가', 'Add step'), () => { PROG.steps.push({ sync: 'start', items: Object.fromEntries(ROBOTS.map(r => [r.uid, 'all'])) }); draw(); save(); refreshTree(); }),
    btn(T('동시 재생', 'Play all'), async () => { setMsg(m, T('재생 중…', 'Playing…')); const r = await playCell(); setMsg(m, r.error ? r.error : r.ok ? T('끝까지 갔습니다 · ', 'Finished · ') + f1(r.seconds) + ' s' : T('충돌: ', 'Collision: ') + r.hit.why + ' (' + f1(r.hit.t) + ' s)', !r.ok); }, 'pri'),
    btn(T('정지', 'Stop'), () => { stopFlag = true; }),
    btn(T('충돌 미리 검사', 'Check'), () => { const r = checkCell(); setMsg(m, r.error ? r.error : (r.ok ? T('충돌 없음', 'No collision') : T('충돌 있음', 'Collision')) + ' · ' + T('가장 가까운 순간 ', 'closest ') + f1(r.min) + ' mm (' + f1(r.at) + ' s) ' + r.where + ' · ' + T('전체 ', 'total ') + f1(r.seconds) + ' s', !r.ok); }));
  body.append(row('note', T('한 단계 안의 로봇들은 한 시계로 함께 움직입니다. 로봇끼리와 환경과의 거리를 같이 봅니다. 궤적은 각 로봇을 활성으로 두고 티칭 포인트·표면 패턴으로 만듭니다.', 'Robots in one step move on one clock. Distances between robots and to the environment are checked together. Make trajectories with each robot active.')), tb, bs, m,
    row('note', T('화면 시뮬레이션입니다. 실제 로봇 여러 대를 동시에 보내는 것은 아직 없습니다.', 'This is an on-screen simulation. Sending to several real robots at once is not available yet.')));
  draw();
}, true);
/* ───── 들어오기·나가기 ───── */
let started = false, threeP = null;
function enter() { hookState(); { const n = window.SW && SW.state && SW.state(); ENGWB = REALWB || (n && n.wb !== 'rb' && n.wb) || null; } try { if (window.SW && SW.send) SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
  document.querySelectorAll('.rbw').forEach(d => { d.hidden = false; }); if (view) view.hidden = false; const vw = $id('view'); if (vw) vw.classList.add('rbmode'); markBars();
  const dn = $id('docname'); if (dn && !OV) dn.textContent = WB.rb.doc;
  if (started && R && OV) { const k = docKey(); if (CELLDOC == null || CELLDOC === '') { CELLDOC = k; if (EMPTY) { setTimeout(() => openWin('lib'), 0); tell(T('RobotCell.1 을 만들었습니다. 로봇 고르기 창에서 로봇을 추가하십시오', 'RobotCell.1 created. Add a robot from the Robot Library window')); } if (!k && !npAsked) { npAsked = true; try { SW.cmd('NewProduct'); } catch (e) { } } save(); refreshTree(); } else if (CELLDOC !== k) { const d = CELLDOC; tell(T('RobotCell 은 지금 ', 'The RobotCell belongs to ') + d + T(' 문서에 있습니다. 그 문서에서 Start > Robot 을 여십시오 (RobotCell 은 한 번에 한 문서에만 둘 수 있습니다).', '. Open Start > Robot in that document (one RobotCell at a time).')); setTimeout(() => { if (S.wb === 'rb') setWB('asm'); }, 0); return; } showSync(); }
  if (started) { resize(); return; } started = true;
  const host = document.querySelector('#view'); const wait = document.createElement('div'); wait.id = 'rbview'; wait.innerHTML = '<div id="rbload">' + T('로봇 작업대를 준비하는 중…', 'Preparing the Robot workbench…') + '</div>'; host.append(wait);
  threeP = (window.THREE ? Promise.resolve() : loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')).then(() => { THREE = window.THREE; wait.remove(); initScene(); if (S.wb !== 'rb') view.hidden = true; if (ECAM) setOverlay(true);
    const hint = $id('rbhint'); if (hint) hint.textContent = T('왼쪽: 선택 · 오른쪽 끌기: 회전 · 휠 누르고 끌기: 이동 · 휠 돌리기: 확대', 'Left: select · right drag: rotate · wheel-button drag: pan · wheel: zoom'); view.insertAdjacentHTML('beforeend', '<div id="rbload">' + T('로봇을 읽는 중…', 'Loading the robot…') + '</div>');
    resize(); camUpd(); bindPick(); SAVED.cell = null; SAVED.pts = null; SAVED.trajs = null; const sv0 = SAVED.cell && SAVED.cell.robots && SAVED.cell.robots[0] && SAVED.cell.robots[0].id, first = LIB.some(r => r.id === sv0) ? sv0 : LIB.some(r => r.id === SAVED.robot) ? SAVED.robot : 'doosan_a0509';
    return loadLibrary(first).then(() => { if (!R) return; if (SAVED.robot === R.id && Array.isArray(SAVED.pts) && Array.isArray(SAVED.trajs)) { SAVED.pts.forEach(p => { if (p && Array.isArray(p.q) && p.q.length === nJ()) pts.push(p); }); SAVED.trajs.forEach(t => { if (t && pts.some(p => p.g === t.id)) trajs.push(t); }); trajSeq = Math.max(SAVED.trajSeq || 0, 0, ...trajs.map(t => t.id)); pts.forEach(p => { if (!trajOf(p.g)) p.g = curManual().id; }); apply(); drawPath(); refreshTree(); }
      return restoreCell().catch(() => { }).then(() => { if (!SAVED.cell || SAVED.cell.empty) { setEmpty(true); SAVED.wins = ['lib']; tell(T('RobotCell.1 을 만들었습니다. 로봇 고르기 창에서 로봇을 추가하십시오', 'RobotCell.1 created. Add a robot from the Robot Library window')); } (Array.isArray(SAVED.wins) && SAVED.wins.length ? SAVED.wins : ['joint']).forEach(k => { if (WINS[k]) openWin(k, true); }); docWatch(); if (S.wb !== 'rb') leave(); }); }); })
    .catch(e => { wait.innerHTML = '<div id="rbload">' + T('3D 라이브러리(three.js)를 읽지 못했습니다. 인터넷 연결을 확인해 주십시오.', 'Could not load the 3D library (three.js). Check the connection.') + '</div>'; started = false; setTimeout(() => wait.remove(), 4000); });
}
function leave() { if (SOLO) solo(false); ENGWB = null; const vw = $id('view'); if (vw) vw.classList.remove('rbmode'); if (view) view.hidden = !(OV && ovWB() && cellHere()); disarm(); document.querySelectorAll('.rbw').forEach(d => { d.hidden = true; }); stopFlag = true; setTimeout(() => { stopFlag = false; }, 200); }
addEventListener('sw-lang', () => { if (R && S.wb === 'rb') { rebuildWins(); refreshTree(); apply(); markBars(); } });

/* ───── AI·다른 모듈 창구 ───── */
async function run(c) { c = c || {}; if (!R && c.cmd !== 'robot.load' && c.cmd !== 'robot.list' && c.cmd !== '?' && c.cmd !== 'urdf.import' && c.cmd !== 'urdf.list' && c.cmd !== 'urdf.remove') return { ok: false, error: 'Robot 작업대에 먼저 들어가야 합니다 (SWRobotWB.enter())' };
  switch (c.cmd) {
    case 'robot.list': return { ok: true, robots: LIB };
    case 'robot.load': if (S.wb !== 'rb') setWB('rb'); await threeP; await loadLibrary(c.id); return { ok: !!R && R.id === c.id, robot: R && R.id };
    case 'robot.joints': if (Array.isArray(c.q) && c.q.length === nJ()) setQ(c.q); return { ok: true, q: st.q.slice(), pose: poseOf(st.q) };
    case 'move.goto': { const q = c.q || ik(c.pose, st.q); if (!q) return { ok: false, error: '갈 수 없는 자세' }; const ok = await goTo(q, c.type === 'L' ? 'L' : 'J', c.vel); return { ok, q: st.q.slice() }; }
    case 'point.add': { const ty = c.type == null ? 'J' : String(c.type).toUpperCase(); if (ty !== 'J' && ty !== 'L') return { ok: false, error: T('점 종류는 J·L 만 됩니다 (원호는 point.arc)', 'Point type must be J or L (arcs: point.arc)') }; c.type = ty; }
      pts.push({ g: curManual().id, type: c.type === 'L' ? 'L' : 'J', q: (c.q || st.q).slice(), v: c.vel || (c.type === 'L' ? R.motion.lv : R.motion.jv) }); drawPath(); refreshTree(); rebuildWins(); return { ok: true, count: pts.length };
    case 'point.list': return { ok: true, points: pts.map(p => Object.assign({ type: p.type, q: p.q, pose: poseOf(p.q), vel: p.v }, p.type === 'C' ? { via: poseOf(p.via), angle: p.ang || null, def: p.def ? poseOf(p.def) : undefined } : {})) };
    case 'point.arc': { if (!pts.length) return { ok: false, error: T('원호 앞에 시작 점(point J/L)이 있어야 합니다', 'An arc needs a start point (point J/L) before it') };
      const q0 = pts[pts.length - 1].q, c0 = poseOf(q0), fill = v => (v || []).length >= c0.length ? v.slice(0, c0.length) : (v || []).concat(c0.slice((v || []).length));
      const qv = c.viaQ || ik(fill(c.via), q0); if (!qv) return { ok: false, error: T('경유점에 갈 수 없습니다', 'Via point unreachable') };
      const qd = c.endQ || ik(fill(c.end), qv); if (!qd) return { ok: false, error: T('끝점에 갈 수 없습니다', 'End point unreachable') };
      const ang = c.angle ? +c.angle : 0, P = arcPath(c0, poseOf(qv), poseOf(qd), ang); if (P.error) return { ok: false, error: P.error };
      const qe = ang ? ik(P.f(1), qd) : qd; if (!qe) return { ok: false, error: T('원호 끝에 갈 수 없습니다', 'Arc end unreachable') };
      const p = { g: curManual().id, type: 'C', q: qe.slice(), via: qv.slice(), v: c.vel || R.motion.lv }; if (ang) { p.ang = ang; p.def = qd.slice(); }
      pts.push(p); afterEdit(); if (c.move !== false) await goTo(p.q.slice(), 'C', p.v, p);
      return { ok: true, count: pts.length, radius: +P.r.toFixed(3), sweep: +P.sweep.toFixed(2), center: P.center.map(x => +x.toFixed(3)), length: +P.len.toFixed(2) }; }
    case 'point.delete': { const i = (c.index | 0) - 1; if (!pts[i]) return { ok: false, error: T('그 번호의 점이 없습니다', 'No point with that number') }; pts.splice(i, 1); afterEdit(); return { ok: true, count: pts.length, warn: pts[i] && pts[i].type === 'C' ? T('다음 점이 원호라 시작점이 바뀌었습니다', 'The next point is an arc; its start changed') : undefined }; }
    case 'point.set': { const p = pts[(c.index | 0) - 1]; if (!p) return { ok: false, error: T('그 번호의 점이 없습니다', 'No point with that number') }; if (c.vel != null) p.v = Math.max(1, +c.vel);
      if (c.type) { const ty = String(c.type).toUpperCase(); if (ty !== 'J' && ty !== 'L') return { ok: false, error: T('종류는 J·L 로만 바꿉니다', 'Type can only change to J or L') }; p.type = ty; delete p.via; delete p.ang; delete p.def; }
      if (c.here) { p.q = st.q.slice(); if (p.type === 'C') { delete p.ang; delete p.def; } } afterEdit(); return { ok: true, point: { type: p.type, pose: poseOf(p.q), vel: p.v } }; }
    case 'prog.text': return { ok: true, lang: R.post === 'epson-spel' ? 'SPEL+' : R.post === 'denso-pac' ? 'PacScript' : 'DRL', robot: R.id, text: makeProgram() };
    case 'curve.add': return addCurve({ pts: c.pts, name: c.name, closed: c.closed }, c.params);
    case 'curve.request': requestCurve(); return { ok: true };
    case 'pattern.preview': return previewPattern(Object.assign(WINS.pattern.prm = patPrm(Object.assign({}, WINS.pattern.prm || {}, c.params || {}))));
    case 'pattern.add': return addPattern(Object.assign({}, WINS.pattern.prm || {}, c.params || {}));
    case 'pattern.update': return updatePattern(c.id, c.params);
    case 'pattern.list': return { ok: true, patterns: trajs.filter(t => t.kind === 'pattern').map(t => { const [a, b] = trajRange(t.id); return { id: t.id, name: t.name, params: t.prm, first: a + 1, last: b + 1 }; }) };
    case 'pattern.delete': delTraj(c.id); drawPath(); refreshTree(); rebuildWins(); save(); return { ok: true };
    case 'robot.add': { const r = await addRobot(c.id, c.base); return r ? { ok: true, uid: r.uid, name: r.name } : { ok: false }; }
    case 'robot.activate': { const r = robOf(c.uid); if (r && r === CUR) return { ok: true }; return { ok: !!r && activate(r) !== false && !!CUR && CUR.uid === c.uid, error: r ? undefined : 'no robot uid ' + c.uid }; }
    case 'robot.remove': return { ok: removeRobot(robOf(c.uid)) };
    case 'cellprog.set': PROG.steps.length = 0; (c.steps || []).forEach(s => PROG.steps.push({ sync: s.sync === 'end' ? 'end' : 'start', items: Object.assign({}, s.items) })); refreshTree(); rebuildWins(); save(); return { ok: true, steps: PROG.steps.length };
    case 'cellprog.check': return checkCell();
    case 'cellprog.play': return playCell();
    case 'tree.select': selectNode(c.kind, c.id || 0); return { ok: true };
    case 'tree.props': propsOf(c.kind, c.id || 0); return { ok: true };
    case 'traj.play': return { ok: await playTraj(c.id) };
    case 'traj.reverse': return { ok: reverseTraj(c.id) };
    case 'traj.delete': delTraj(c.id); afterEdit(); return { ok: true };
    case 'point.clear': pts.length = 0; trajs.length = 0; curTraj = 0; drawPath(); refreshTree(); rebuildWins(); return { ok: true };
    case 'check.pose': { const k = check(c.q || st.q); return { ok: !k.bad, limit: k.lim, limitJoint: k.limJ, safety: k.safe, self: k.self, floor: k.floor, env: k.env }; }
    case 'collide.set': if (c.check != null) st.envCheck = !!c.check; if (c.stop != null) st.stopOnHit = !!c.stop; st.blocked = ''; apply(); rebuildWins(); save(); return { ok: true, check: st.envCheck, stop: st.stopOnHit };
    case 'check.path': { const is = analyze(); return { ok: !is.length, issues: is }; }
    case 'sim.play': { let ok = true; for (const p of pts) ok = (await goTo(p.q.slice(), p.type, p.v, p)) && ok; return { ok }; }
    case 'export': return { ok: true, text: c.format === 'tsv' ? makeTSV() : makeProgram() };
    case 'tcp.set': st.tcp = c.tcp.slice(0, 6); apply(); return { ok: true };
    case 'mount.set': if (c.type) st.mount = c.type; if (c.yaw != null) st.yaw = +c.yaw; if (c.base) st.base = c.base.slice(0, 3); if (c.normal) { st.nrm = c.normal.slice(0, 3); st.mount = 'face'; } if (c.offset != null) setOff(c.offset); apply(); drawPath(); stash(); refreshTree(); save(); return { ok: true };
    case 'robot.place': return c.at ? placeAt(c.at, c.mode === 'point' ? 'point' : 'face', { n: c.normal, name: c.on }) : { ok: armPick(c.mode === 'point' ? 'point' : 'face') !== false, waiting: true };
    case 'robot.align': { const i = Math.max(0, ['xy', 'yz', 'zx'].indexOf(c.plane)); return c.at && c.normal ? alignPlane(i, c.at, c.normal, c.on) : { ok: armPick('plane', i) !== false, waiting: true }; }
    case 'robot.flip': flipBase(); return { ok: true, normal: st.nrm };
    case 'robot.model': { const r = c.uid ? robOf(c.uid) : CUR; if (!r) return { ok: false }; if (r !== CUR) activate(r, true); await loadLibrary(c.id); return { ok: R.id === c.id, robot: R.id }; }
    case 'robot.solo': solo(c.on !== false); return { ok: true, solo: SOLO };
    case 'cell.delete': deleteCell(); return { ok: true };
    case 'cell.save': saveCellFile(!!c.all); return { ok: true };
    case 'prog.save': saveProgFile(); return { ok: true };
    case 'mesh.export': { const it = robotsSTL(c.uid); if (c.download && window.SW && SW.download) it.forEach(x => SW.download(fileSafe(x.name) + '.stl', x.stl)); return { ok: it.length > 0, doc: CELLDOC || null, items: it.map(x => ({ uid: x.uid, name: x.name, model: x.model, tris: x.tris, b64: c.download || c.b64 === false ? undefined : u8b64(x.stl) })) }; }
    case 'mesh.send': return { ok: true, sent: sendPoseMesh() };
    case 'cell.restoreLast': return { ok: await restoreLast() };
    case 'origin.set': return c.clear ? setWO(null) : c.tcp ? setWO(poseOf(st.q), 'tcp') : Array.isArray(c.world) ? setWO(woFromWorld(c.world)) : Array.isArray(c.point) ? setWO(c.point) : { ok: false };
    case 'robot.hide': { const r = c.uid ? robOf(c.uid) : CUR; if (c.all) hideCell(c.on); else hideRobot(r, c.on); return { ok: true, hidden: ROBOTS.filter(x => x.R).map(x => !!(x === CUR ? st : x.st).hid) }; }
    case 'cell.snapshot': return { ok: true, cell: cellSnap() };
    case 'urdf.import': { const fs = (c.files || []).map(f => ({ name: f.name || f.path, path: f.path || f.name, u8: f.u8 instanceof Uint8Array ? f.u8 : f.text != null ? new TextEncoder().encode(f.text) : Uint8Array.from(atob(f.b64 || ''), ch => ch.charCodeAt(0)) })); if (!fs.length) return importURDFPick(!!c.folder, c); return importURDF(fs, c); }
    case 'urdf.export': return exportURDF(c.scope === 'cell' ? 'cell' : 'robot', c);
    case 'urdf.list': await userReady; return { ok: true, robots: LIB.filter(l => l.user).map(l => ({ id: l.id, title: l.title, note: l.note })) };
    case 'urdf.remove': return { ok: userDel(c.id), id: c.id };
    case 'robot.cell': return { ok: true, robots: ROBOTS.filter(r => r.R).map(r => ({ uid: r.uid, name: r.name, id: r.R.id, active: r === CUR, points: (r === CUR ? pts : r.pts || []).length })), objects: objs.map(o => ({ id: o.id, name: o.name, attach: o.attach })) };
    case 'cell.reset': resetCell(); save(); return { ok: true };
    case 'cell.list': return { ok: true, objects: objs.map(o => ({ id: o.id, name: o.name, attach: o.attach, pose: o.pose, scale: o.scale, size: o.size, triangles: o.tris })) };
    case 'cell.pose': { const o = objs.find(x => x.id === c.id); if (!o) return { ok: false }; if (c.pose) o.pose = c.pose.slice(0, 6); if (c.scale) o.scale = +c.scale; if (c.attach) attach(o, c.attach); apply(); if (cellRedraw) cellRedraw(); refreshTree(); return { ok: true }; }
    case 'window.open': openWin(c.id); return { ok: !!(WINS[c.id] && WINS[c.id].el) };
    case 'window.close': closeWin(c.id); return { ok: true };
    case 'link.send': return { ok: Link.connected, reply: await Link.send(c.line) };
    case 'link.stop': stopFlag = true; Link.stop(); setTimeout(() => { stopFlag = false; }, 300); return { ok: true };
    default: return { ok: false, error: '모르는 명령', commands: ['robot.list', 'robot.load', 'robot.cell', 'robot.joints', 'move.goto', 'point.add', 'point.arc', 'point.list', 'point.delete', 'point.set', 'point.clear', 'prog.text', 'pattern.preview', 'pattern.add', 'pattern.update', 'pattern.list', 'pattern.delete', 'curve.add', 'curve.request', 'robot.add', 'robot.activate', 'robot.remove', 'robot.model', 'robot.place', 'robot.align', 'robot.flip', 'cell.reset', 'cellprog.set', 'cellprog.check', 'cellprog.play', 'tree.select', 'tree.props', 'traj.play', 'traj.reverse', 'traj.delete', 'check.pose', 'collide.set', 'check.path', 'sim.play', 'export', 'tcp.set', 'mount.set', 'cell.list', 'cell.pose', 'window.open', 'window.close', 'link.send', 'link.stop', 'urdf.import', 'urdf.export', 'urdf.list', 'urdf.remove'] }; } }
/* Product 저장과 맞추는 창구 (어셈블리 저장 관리·묶음 저장용).
   cell.has() 셀에 로봇이 있고 지금 문서 것인지 · cell.info() {doc, file, robots, dirty} · cell.export() {name, text(JSON 글), bytes} → 내준 뒤 저장된 것으로 표시(markSaved 로 따로도 가능)
   cell.import(객체·글·바이트) 되살리기(로봇·위치·티칭 포인트·프로그램·통합 제어) · cell.clear() 비우기 */
const CELLAPI = { has: () => !!(R && !EMPTY && ROBOTS.some(r => r.R) && typeof CELLDOC === 'string' && CELLDOC), info: () => ({ doc: typeof CELLDOC === 'string' ? CELLDOC : null, file: 'RobotCell.1.RobotCell_SW', robots: EMPTY ? [] : ROBOTS.filter(r => r.R).map(r => ({ name: r.name, model: r.R.id, points: (r === CUR ? pts : r.pts).length })), dirty: DIRTY && !EMPTY }),
  export: keep => { const text = JSON.stringify(cellObj()); if (!keep) DIRTY = false; return { name: 'RobotCell.1.RobotCell_SW', text, bytes: new TextEncoder().encode(text) }; }, markSaved: () => { DIRTY = false; },
  exportSet: (keep, cellName) => { const set = cellSet(cellName); if (!keep) DIRTY = false; return set; }, importSet: async (d, get) => { try { return await loadCellSet(d, get, true); } catch (e) { tell(T('RobotCell 을 되살리지 못했습니다: ', 'Could not restore the RobotCell: ') + e.message); return { ok: false, missing: [] }; } },
  import: async d => { try { return await loadCellObj(d, true); } catch (e) { tell(T('RobotCell 을 되살리지 못했습니다: ', 'Could not restore the RobotCell: ') + e.message); return false; } }, clear: () => { if (R) { resetCell(); setEmpty(true); DIRTY = false; save(); DIRTY = false; } } };
/* 12/15 대표님 "그런 파일들을 열면 우리 캐드랑 자동으로 연동": 탐색기에서 더블 클릭(설치판 launchQueue)·끌어 놓기·File > Open 으로 로봇 파일 하나만 열 때.
   {name, u8} 를 받아 로봇 작업대를 켜고 종류대로 읽음. RobotCell_SW 는 짝 Product 를 못 찾았을 때만 여기로 옴(asm.js openMany) */
async function openGivenFile(f) { if (!f || !f.u8) return false; const n = String(f.name || '').toLowerCase();
  rbShow(true); const t0 = Date.now(); while (!R && Date.now() - t0 < 15000) await new Promise(z => setTimeout(z, 200));
  if (/\.robotcell_sw$/.test(n)) await openCellFile(f); else if (/\.robotprog_sw$/.test(n)) await openProgFile(f); else if (/\.(robot_sw|machine_sw)$/.test(n)) await openRobotFile(f); else if (/\.(urdf|zip)$/.test(n)) await importURDF([f]); else return false;
  return true; }
window.SWRobotWB = { openFile: openGivenFile, importURDF: (fs, o) => importURDF(fs, o), exportURDF: (scope, o) => exportURDF(scope, o), enter: () => setWB('rb'), shown: () => RBON, show: rbShow, run, cell: CELLAPI, carrierSync: () => carrSync(), carriers: () => Object.assign({}, CARR), meshes: uid => robotsSTL(uid), sendPoseMesh, pickAt: (x, y) => { const r = pickRobot(x, y); return r ? r.name : null; }, seatAt: (x, y) => { const h = seatHit(x, y); return h ? { name: h.r.name, plane: h.plane, body: !!h.body } : null; }, state: () => ({ robot: R && R.id, kind: R && R.kind, workOrigin: st.wo || null, pose: R ? poseOf(st.q) : null, q: st.q.slice(), tcp: st.tcp.slice(), mount: st.mount, base: st.base.slice(), normal: st.nrm, on: st.on, doc: CELLDOC, here: cellHere(), solo: SOLO, empty: EMPTY, robots: (EMPTY ? [] : ROBOTS).filter(r => r.R).map(r => ({ uid: r.uid, name: r.name, model: r.R.id, base: r === CUR ? st.base.slice() : r.st.base, active: r === CUR, points: r === CUR ? pts.length : r.pts.length })), steps: PROG.steps.length, overlay: OV, cad: (objs.find(o => o.cad) || {}).tris || 0, blocked: st.blocked, points: pts.length, trajectories: trajs.map(t => ({ id: t.id, name: t.name, kind: t.kind })), selection: SEL, objects: objs.length, windows: Object.keys(WINS).filter(k => WINS[k].el) }),
  windows: Object.keys(WINS), addObject: (name, parts, where) => addObject(name, parts, where || 'world'), ready: () => threeP, _t: { check, ik, poseOf, Link, Mock, flangeM, tcpPose, chain: q => chain(q), R: () => R, trajs, pts, genPattern } };
})();
