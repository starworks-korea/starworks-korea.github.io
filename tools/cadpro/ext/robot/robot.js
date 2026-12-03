/* 스타웍스크래프트 CAD — Robot 작업대 (기획서 108, 대표님 12/03 22:47 지시)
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
  rb_library: ['로봇 고르기 (기본 모델)', 'Robot Library'], rb_open: ['로봇 파일 열기 (.Robot_SW)', 'Open Robot File'], rb_save: ['로봇 파일 저장 (.Robot_SW)', 'Save Robot File'],
  rb_import_env: ['환경·치구 불러오기 (STP)', 'Import Cell / Fixture (STEP)'], rb_import_tool: ['툴 불러와 끝단에 장착 (STP)', 'Import Tool onto Flange (STEP)'], rb_from_cad: ['지금 CAD 모델 가져오기', 'Bring Current CAD Model'], rb_cell: ['셀 구성', 'Cell Objects'],
  rb_joint: ['관절 조작', 'Joint Jog'], rb_goto: ['좌표로 이동', 'Move to Pose'], rb_mount: ['설치와 툴 (TCP)', 'Mount and Tool (TCP)'], rb_clear: ['간섭과 여유', 'Clearance'], rb_map: ['작업 영역 지도', 'Workspace Map'], rb_teach: ['티칭 포인트', 'Teaching Points'],
  rb_link: ['실시간 연동', 'Live Link'], rb_comm: ['통신 프로그램', 'Communication Program'],
};
WB.rb = { name: 'Robot', icon: 'wb_robot', ins: 'Robot', mode: 'robot', doc: 'RobotCell1.Robot_SW',
  tb: 'rb_library rb_open rb_save | rb_import_env rb_import_tool rb_from_cad rb_cell | rb_joint rb_goto rb_mount rb_clear rb_map rb_teach | rb_link rb_comm' };
if (typeof TBNAME !== 'undefined') TBNAME.rb = ['Robot', 'Cell', 'Operate', 'Communication'];
Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
const WIN_OF = { rb_library: 'lib', rb_cell: 'cell', rb_joint: 'joint', rb_goto: 'goto', rb_mount: 'mount', rb_clear: 'clear', rb_map: 'map', rb_teach: 'teach', rb_link: 'link', rb_comm: 'comm' };
Object.keys(WIN_OF).forEach(k => { ACT[k] = () => toggleWin(WIN_OF[k]); });
ACT.rb_open = () => openRobotFile(); ACT.rb_save = () => saveRobotFile();
ACT.rb_import_env = () => importFile('world'); ACT.rb_import_tool = () => importFile('flange'); ACT.rb_from_cad = () => fromCad();
['view_fit_all', 'view_iso', 'view_front', 'view_top', 'view_right'].forEach(k => { const o = ACT[k]; ACT[k] = () => (S.wb === 'rb' ? viewPreset(k) : o && o()); });
const startMenu0 = window.startMenu;
if (typeof startMenu0 === 'function') window.startMenu = () => { const m = startMenu0(), i = m.findIndex(x => x && x.sep); m.splice(i < 0 ? m.length : i, 0, { label: 'Robot', wb: 'rb', icon: 'wb_robot' }); return m; };
const bars0 = window.bars;
let inRb = false;
function syncWB() { const on = S.wb === 'rb'; if (on && !inRb) { inRb = true; enter(); } else if (!on && inRb) { inRb = false; leave(); } }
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
#view.rbmode>#tree{display:none!important}
#rbview canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#rbtree{position:absolute;left:max(8px,env(safe-area-inset-left,0px));top:8px;color:var(--tree);font-size:13px;text-shadow:0 1px 2px rgba(15,23,42,.6);max-height:calc(100% - 16px);overflow:auto;z-index:2}
#rbtree ul{list-style:none;margin:0;padding:0 0 0 16px}#rbtree>ul{padding-left:2px}
#rbtree .r{display:flex;align-items:center;gap:5px;padding:2px 5px;border-radius:2px;cursor:pointer;white-space:nowrap;min-height:22px}
#rbtree .r:hover{background:rgba(255,255,255,.18)}#rbtree .r.k1{color:var(--tree-body);font-weight:500}#rbtree .r.k2{color:var(--tree-set)}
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
.rbw .lib small{display:block;font-weight:400;color:var(--ink-2)}
.rbw .obj{border:1px solid var(--line);background:#fff;padding:6px;margin-top:6px}
.rbw .obj .hd{display:flex;gap:6px;align-items:center}.rbw .obj .hd b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rbw canvas.map{width:100%;height:auto;background:#fff;border:1px solid var(--field-line);margin-top:4px;display:block}
.rbw .lg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11.5px;margin-top:4px}.rbw .lg i{display:inline-block;width:9px;height:9px;margin-right:4px}`;
document.head.append(css);

/* ───── 상태 ───── */
let R = null;                                    // 지금 로봇 정의(.Robot_SW 내용)
const st = { q: [], tcp: [0, 0, 0, 0, 0, 0], mount: 'floor', yaw: 0, base: [0, 0, 0], hand: 1, showReach: true, showCaps: false };
const pts = [];                                  // 티칭 포인트 {type:'J'|'L', q:[...], v}
const objs = [];                                 // 셀 물체 {id,name,attach:'world'|'flange',pose:[x,y,z,rx,ry,rz],group,tris}
let playing = false, stopFlag = false, objSeq = 0;
const isScara = () => R && R.kind === 'scara4';
const nJ = () => (R ? R.joints.length : 0);
const save = () => { try { localStorage.setItem(LSKEY, JSON.stringify({ robot: R && R.id, wins: Object.keys(WINS).filter(k => WINS[k].open), pos: WPOS })); } catch (e) { } };
let SAVED = {}; try { SAVED = JSON.parse(localStorage.getItem(LSKEY) || '{}') || {}; } catch (e) { }
const WPOS = SAVED.pos || {};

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
function mountM() { const y = M4().makeRotationZ(st.yaw * D); let m = st.mount === 'wall' ? M4().makeRotationX(-90 * D).multiply(y) : st.mount === 'ceiling' ? M4().makeRotationX(180 * D).multiply(y) : y; return m.setPosition(st.base[0], st.base[1], st.base[2]); }
const posOf = m => new THREE.Vector3().setFromMatrixPosition(m);
/** 화면·프로그램에 쓰는 자세 값. 6축 = posx 6개, 스카라 = X,Y,Z,U */
function poseOf(q) { const m = tcpPose(q); if (!isScara()) return posxOf(m); const e = m.elements; return [e[12], e[13], e[14], Math.atan2(e[1], e[0]) / D]; }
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
function ik(p, seed) { if (isScara()) return ikScara(p, st.hand) || ikScara(p, -st.hand);
  const tg = poseM(p); let s = ikNum(tg, seed || st.q); if (s) return s;
  for (const sd of [R.home, [0, 0, 90, 0, 90, 0], [0, -45, 90, 0, 45, 0], [90, -45, 90, 0, 45, 0], [-90, -45, 90, 0, 45, 0], [180, -45, 90, 0, 45, 0], [0, 45, -90, 0, -45, 0]]) { s = ikNum(tg, sd); if (s) return s; } return null; }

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
  const mm = mountM(); if (st.mount === 'floor') P.slice(2).forEach(p => { const z = p.clone().applyMatrix4(mm).z; if (z < o.floor) o.floor = z; });
  o.bad = o.lim < 0 || (o.self && o.self.d < 0) || (st.mount === 'floor' && o.floor < 0); o.warn = !o.bad && (o.safe < 0 || o.lim < 8); o.P = P; return o; }

/* ───── 3D 화면 ───── */
let rd, scene, cam, robG, linkG = [], flG, tcpAx, ghostG = null, ghostL = [], envG, reachG, capG, pathLine, view, cv3;
let az = -0.9, el = 0.42, dist = 3200; const tgt = { x: 0, y: 0, z: 400 };
function dec(b, Ty) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Ty(u.buffer); }
function geomOf(l, scale) { const q = dec(l.p, Int16Array), p = new Float32Array(q.length); for (let i = 0; i < q.length; i++) p[i] = q[i] / scale; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(new THREE.BufferAttribute(l.i32 ? dec(l.i, Uint32Array) : dec(l.i, Uint16Array), 1)); g.computeVertexNormals(); return g; }
const mat = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
function buildRobot(material) { const g = new THREE.Group(), L = []; const zero = chain(R.joints.map(() => 0)), base0 = R.mesh.frame === 'base0';
  R.mesh.links.forEach((l, idx) => { const m = new THREE.Mesh(geomOf(l, R.mesh.scale || 20), material || mat(isScara() ? [0xe9edf0, 0xdfe4e8, 0xdfe4e8, 0, 0x9aa3ab][l.link] || 0xdfe4e8 : (idx % 2 ? 0xdfe5ec : 0xeef1f5)));
    m.matrixAutoUpdate = false; m.userData = { link: l.link, pre: l.link > 0 && base0 ? zero[l.link - 1].clone().invert() : M4() }; g.add(m); L.push(m); });
  return { g, L }; }
function poseSet(L, q) { const c = chain(q); L.forEach(m => { const k = m.userData.link; m.matrix.copy(k > 0 ? c[k - 1].clone().multiply(m.userData.pre) : M4()); m.matrixWorldNeedsUpdate = true; }); }
function triad(len) { const g = new THREE.Group(); [[1, 0, 0, 0xe2382d], [0, 1, 0, 0x2ea043], [0, 0, 1, 0x2f6fde]].forEach(a => { g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(a[0] * len, a[1] * len, a[2] * len)]), new THREE.LineBasicMaterial({ color: a[3] }))); }); return g; }
function circle(r, z, col) { const p = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2; p.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z)); } return new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineBasicMaterial({ color: col })); }
function initScene() {
  view = document.createElement('div'); view.id = 'rbview';
  view.innerHTML = '<canvas></canvas><div id="rbtree"></div><div id="rbread"></div><div id="rbpill"></div><div id="rbhint"></div>';
  document.querySelector('#view').append(view); cv3 = view.querySelector('canvas');
  rd = new THREE.WebGLRenderer({ canvas: cv3, antialias: true, alpha: true, preserveDrawingBuffer: true }); rd.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); rd.setClearColor(0, 0);
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(32, 1, 10, 60000); cam.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556680, 0.9)); const dl = new THREE.DirectionalLight(0xffffff, 0.55); dl.position.set(-1500, -2500, 4000); scene.add(dl); const d2 = new THREE.DirectionalLight(0xffffff, 0.25); d2.position.set(2500, 2000, 1500); scene.add(d2);
  const grid = new THREE.GridHelper(4000, 20, 0xffffff, 0xffffff); grid.rotation.x = Math.PI / 2; grid.material.transparent = true; grid.material.opacity = 0.28; scene.add(grid);
  scene.add(triad(150)); envG = new THREE.Group(); scene.add(envG);
  pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xea580c })); scene.add(pathLine);
  let drag = null; const P = new Map();
  cv3.addEventListener('contextmenu', e => e.preventDefault());
  cv3.addEventListener('pointerdown', e => { cv3.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, pan: e.button === 1 || e.shiftKey || (e.pointerType === 'mouse' && e.button === 0 && e.altKey), pd: 0 }; e.preventDefault(); });
  cv3.addEventListener('pointermove', e => { if (!drag || !P.has(e.pointerId)) return; const pr = P.get(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 2) { const a = [...P.values()], d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (drag.pd) dist = Math.max(300, Math.min(30000, dist * drag.pd / d)); drag.pd = d; camUpd(); return; }
    const dx = e.clientX - pr[0], dy = e.clientY - pr[1];
    if (drag.pan) { const k = dist / cv3.clientHeight * 0.6, ca = Math.cos(az), sa = Math.sin(az); tgt.x -= dx * k * ca; tgt.y -= dx * k * sa; tgt.z += dy * k; } else { az -= dx * 0.008; el = Math.max(-1.55, Math.min(1.55, el + dy * 0.008)); } camUpd(); });
  const end = e => { P.delete(e.pointerId); if (!P.size) drag = null; else if (drag) drag.pd = 0; }; cv3.addEventListener('pointerup', end); cv3.addEventListener('pointercancel', end);
  cv3.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(300, Math.min(30000, dist * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); camUpd(); }, { passive: false });
  new ResizeObserver(resize).observe(view);
}
function resize() { if (!rd) return; const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; rd.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw3(); }
function camUpd() { const ce = Math.cos(el); cam.position.set(tgt.x + dist * ce * Math.sin(az), tgt.y - dist * ce * Math.cos(az), tgt.z + dist * Math.sin(el)); cam.up.set(0, 0, 1); if (Math.abs(el) > 1.5) cam.up.set(-Math.sin(az), Math.cos(az), 0); cam.lookAt(tgt.x, tgt.y, tgt.z); draw3(); }
function draw3() { if (rd && S.wb === 'rb') rd.render(scene, cam); }
function viewPreset(k) { if (!rd) return; if (k === 'view_fit_all') { const r = R ? R.reachMm : 900; tgt.x = st.base[0]; tgt.y = st.base[1]; tgt.z = st.base[2] + r * 0.45; dist = r * 3.6; } else { const v = { view_iso: [-0.9, 0.42], view_front: [0, 0], view_top: [0, 1.55], view_right: [Math.PI / 2, 0] }[k]; az = v[0]; el = v[1]; } camUpd(); tell(LABEL[k] || k); }
function rebuildRobot() {
  if (robG) scene.remove(robG); if (ghostG) { robG && robG.remove(ghostG); ghostG = null; ghostL = []; }
  robG = new THREE.Group(); robG.matrixAutoUpdate = false; scene.add(robG);
  const b = buildRobot(); linkG = b.L; robG.add(b.g);
  const old = flG ? flG.children.slice() : []; flG = new THREE.Group(); flG.matrixAutoUpdate = false; robG.add(flG); old.forEach(c => { if (c !== tcpAx) flG.add(c); });
  tcpAx = triad(90); tcpAx.matrixAutoUpdate = false; flG.add(tcpAx);
  reachG = new THREE.Group(); robG.add(reachG); capG = new THREE.Group(); robG.add(capG); buildReach();
}
function buildReach() { while (reachG.children.length) reachG.remove(reachG.children[0]); if (!st.showReach || !R.workspace) return; const w = R.workspace;
  if (isScara()) { reachG.add(circle(w.rmax, 2, 0x1f8a4c)); reachG.add(circle(w.rmin, 2, 0x1f8a4c)); if (w.swing) reachG.add(circle(w.swing, 2, 0xb26a00)); }
  else { reachG.add(circle(w.rmax, w.centerZ, 0x8ff0b0)); reachG.add(circle(w.rmin, w.centerZ, 0x8ff0b0)); } }
function ghostOn(on) { if (on && !ghostG) { const b = buildRobot(mat(0xf08a24, { transparent: true, opacity: 0.4, depthWrite: false })); ghostG = b.g; ghostL = b.L; robG.add(ghostG); } if (ghostG) ghostG.visible = on; draw3(); }
function ghostPose(q) { if (ghostG) { poseSet(ghostL, q); draw3(); } }

/* ───── 적용(자세가 바뀔 때마다) ───── */
const watchers = new Set();
function apply() {
  if (!R || !rd) return;
  robG.matrix.copy(mountM()); robG.matrixWorldNeedsUpdate = true; poseSet(linkG, st.q);
  flG.matrix.copy(flangeM(st.q)); flG.matrixWorldNeedsUpdate = true; tcpAx.matrix.copy(tcpM());
  objs.forEach(o => { o.group.matrix.copy(M4().makeRotationFromEuler(new THREE.Euler(o.pose[3] * D, o.pose[4] * D, o.pose[5] * D, 'ZYX')).scale(new THREE.Vector3(o.scale || 1, o.scale || 1, o.scale || 1)).setPosition(o.pose[0], o.pose[1], o.pose[2])); o.group.matrixWorldNeedsUpdate = true; });
  const k = check(st.q), p = poseOf(st.q);
  while (capG.children.length) capG.remove(capG.children[0]);
  if (st.showCaps && R.collision && R.collision.capsules) R.collision.capsules.forEach(c => { const a = k.P[Math.min(c.a, k.P.length - 1)], b = k.P[Math.min(c.b, k.P.length - 1)], len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, Math.max(1, len), 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xea580c, wireframe: true, transparent: true, opacity: 0.5 }));
    m.position.copy(a.clone().add(b).multiplyScalar(0.5)); if (len > 1e-3) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); capG.add(m); });
  const rd0 = $id('rbread'); if (rd0) rd0.textContent = (isScara() ? 'TCP  X ' + f1(p[0]) + '  Y ' + f1(p[1]) + '  Z ' + f1(p[2]) + '  U ' + f1(p[3]) : 'TCP  X ' + f1(p[0]) + '  Y ' + f1(p[1]) + '  Z ' + f1(p[2]) + '\nA ' + f1(p[3]) + '  B ' + f1(p[4]) + '  C ' + f1(p[5])) + '\nJ  ' + st.q.map(f1).join('  ');
  const pill = $id('rbpill'); if (pill) { pill.className = k.bad ? 'bad' : k.warn ? 'warn' : '';
    pill.textContent = k.lim < 0 ? T('관절 한계 밖', 'Joint limit exceeded') + ' (' + k.limJ + ')' : k.self && k.self.d < 0 ? T('자체 간섭', 'Self collision') + ' · ' + k.self.a + ' ↔ ' + k.self.b : st.mount === 'floor' && k.floor < 0 ? T('바닥 아래', 'Below floor')
      : k.safe < 0 ? T('안전한계 밖', 'Outside safety limit') + ' (' + k.safeJ + ')' : k.warn ? T('한계 가까움', 'Near limit') + ' (' + k.limJ + ')' : T('이상 없음', 'OK') + (k.self ? ' · ' + T('자체 간섭 여유 ', 'self clearance ') + f1(k.self.d) + ' mm' : ''); }
  watchers.forEach(fn => { try { fn(k, p); } catch (e) { } }); draw3();
}
function setQ(q, quiet) { st.q = q.map((v, i) => Math.max(R.joints[i].min, Math.min(R.joints[i].max, +v || 0))); apply(); if (!quiet) Link.onSimJoints(); }

/* ───── 움직임 ───── */
const sleepFrame = () => new Promise(r => requestAnimationFrame(r));
async function moveJ(to, vel) { const from = st.q.slice(), dq = Math.max.apply(null, to.map((v, i) => Math.abs(v - from[i]))), dur = Math.max(150, dq / Math.max(1, vel || R.motion.jv) * 1000), t0 = performance.now(); let hit = false;
  for (;;) { const s = Math.min(1, (performance.now() - t0) / dur), e = s * s * (3 - 2 * s); setQ(from.map((v, i) => v + (to[i] - v) * e), true); if (check(st.q).bad) hit = true; if (s >= 1 || stopFlag) break; await sleepFrame(); } return !hit; }
function lerpPose(a, b, s) { if (isScara()) return a.map((v, i) => v + (b[i] - v) * s); const qa = new THREE.Quaternion().setFromRotationMatrix(poseM(a)), qb = new THREE.Quaternion().setFromRotationMatrix(poseM(b)); qa.slerp(qb, s);
  const m = M4().makeRotationFromQuaternion(qa).setPosition(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s); return posxOf(m); }
async function moveL(toQ, vel) { const a = poseOf(st.q), b = poseOf(toQ), len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), dur = Math.max(150, len / Math.max(1, vel || R.motion.lv) * 1000), t0 = performance.now(); let hit = false;
  for (;;) { const s = Math.min(1, (performance.now() - t0) / dur), q = s >= 1 ? toQ : ik(lerpPose(a, b, s), st.q); if (!q) { hit = true; break; } setQ(q, true); if (check(st.q).bad) hit = true; if (s >= 1 || stopFlag) break; await sleepFrame(); } return !hit; }
function analyze() { const is = []; let prev = st.q.slice();
  pts.forEach((p, n) => { const name = 'P' + (n + 1), steps = 24;
    for (let i = 1; i <= steps; i++) { const s = i / steps; let q; if (p.type === 'L') { q = ik(lerpPose(poseOf(prev), poseOf(p.q), s), prev); if (!q) { is.push(name + ': ' + T('직선 경로 중간에 갈 수 없는 자세가 있습니다', 'unreachable pose on the straight path')); break; } } else q = prev.map((v, k) => v + (p.q[k] - v) * s);
      const c = check(q); if (c.bad) { is.push(name + ': ' + (c.lim < 0 ? T('관절 한계', 'joint limit') + ' ' + c.limJ : c.self && c.self.d < 0 ? T('자체 간섭', 'self collision') + ' ' + c.self.a + '↔' + c.self.b : T('바닥 아래', 'below floor'))); break; } }
    prev = p.q.slice(); }); return is; }
function drawPath() { if (!pathLine) return; const v = pts.map(p => posOf(mountM().multiply(tcpPose(p.q)))); pathLine.geometry.dispose(); pathLine.geometry = new THREE.BufferGeometry().setFromPoints(v); draw3(); }

/* ───── 프로그램 글 ───── */
function makeProgram() { if (!pts.length) return ''; const m = R.motion;
  if (R.post === 'epson-spel') { const L = ["' " + R.title + T(' 티칭 프로그램 (시뮬레이터 출력). 처음에는 Power Low 로 확인하십시오', ' teaching program (simulator output). Check with Power Low first'), 'Function main', '  Motor On', '  Power Low', '  Speed 30', '  Accel 30, 30', '  SpeedS 200', '  AccelS 500'];
    pts.forEach((p, i) => { const fq = flangeM(p.q).elements, u = p.q[0] + p.q[1] + p.q[3]; L.push('  ' + (p.type === 'L' ? 'Move' : 'Go') + ' XY(' + f3(fq[12]) + ', ' + f3(fq[13]) + ', ' + f3(-p.q[2]) + ', ' + f3(u) + ') ' + (p.q[1] >= 0 ? '/R' : '/L') + "   ' P" + (i + 1)); }); L.push('Fend'); return L.join('\n'); }
  const L = ['# ' + R.title + T(' 티칭 프로그램 (시뮬레이터 출력). 실기 전에 저속으로 확인하고 비상정지 옆에서 실행할 것', ' teaching program (simulator output). Verify at low speed next to the E-stop'), '# posj = ' + T('관절각(도)', 'joint angles (deg)') + ', posx = X,Y,Z(mm) + ZYZ A,B,C', 'set_velj(' + m.jv + ')', 'set_accj(' + m.ja + ')', 'set_velx(' + m.lv + ', ' + m.lrv + ')', 'set_accx(' + m.la + ', ' + m.lra + ')'];
  if (R.comm && R.comm.tcpName) L.push('set_tcp("' + R.comm.tcpName + '")');
  pts.forEach((p, i) => L.push('P' + (i + 1) + ' = ' + (p.type === 'L' ? 'posx(' + poseOf(p.q).map(f3).join(', ') + ')' : 'posj(' + p.q.map(f3).join(', ') + ')')));
  pts.forEach((p, i) => L.push(p.type === 'L' ? 'movel(P' + (i + 1) + ', vel=' + p.v + ', acc=' + m.la + ', ref=DR_BASE)' : 'movej(P' + (i + 1) + ', vel=' + p.v + ', acc=' + m.ja + ')')); return L.join('\n'); }
function makeTSV() { const H = ['노드타입', '이름', '주석', '좌표계', '위치기준', 'Pose1', 'Pose2', 'Pose3', 'Pose4', 'Pose5', 'Pose6', '속도(이동)', '가속도(이동)', '이동속도', '이동가속도', '회전속도', '회전가속도', '시간(sec)', '동작모드', '블렌딩반경', 'ID'], m = R.motion;
  return [H.join('\t')].concat(pts.map((p, i) => (p.type === 'L' ? ['MoveLNode', 'P' + (i + 1), '', 'BASE', 'ABSOLUTE'].concat(poseOf(p.q).map(f3), ['', '', p.v, m.la, m.lrv, m.lra, '', 'SYNC', '', '']) : ['MoveJNode', 'P' + (i + 1), '', '', 'ABSOLUTE'].concat(p.q.map(f3), [p.v, m.ja, '', '', '', '', '', 'SYNC', '', ''])).join('\t'))).join('\n'); }

/* ───── 실시간 연동 (두산 DRL 줄 명령 v2: PING, GETJ, GETX, TCP, MJ, ML, STOP) ───── */
const HELPER = 'http://127.0.0.1:8770'; let logEl = null;
const log = t => { Link.lines.push(t); if (Link.lines.length > 200) Link.lines.shift(); if (logEl) { logEl.textContent = Link.lines.join('\n'); logEl.scrollTop = logEl.scrollHeight; } };
const Mock = { q: [], busy: false, stopFlag: false, tcpName: '',
  move(to, vel) { this.busy = true; this.stopFlag = false; const from = this.q.slice(), dq = Math.max.apply(null, to.map((v, i) => Math.abs(v - from[i]))), dur = Math.max(100, dq / Math.max(1, vel) * 1000), t0 = performance.now();
    return new Promise(res => { const f = now => { const s = Math.min(1, (now - t0) / dur); this.q = from.map((v, i) => v + (to[i] - v) * s); ghostPose(this.q); if (this.stopFlag) { this.busy = false; return res('OK STOP'); } if (s >= 1) { this.busy = false; return res('OK DONE'); } requestAnimationFrame(f); }; requestAnimationFrame(f); }); },
  async send(line) { const nf = s => s.replace(/,/g, ' ').trim().split(/\s+/).map(Number), c = R.comm || {};
    if (line === 'PING') return 'OK PONG'; if (line === 'STOP') { this.stopFlag = true; return 'OK STOP'; }
    if (line === 'GETJ') return 'J ' + this.q.map(f3).join(','); if (line === 'GETX') return 'X ' + posxOf(tcpPose(this.q)).map(f3).join(',');
    if (line.slice(0, 4) === 'TCP ') { const n = line.slice(4).trim(); if (!n) return 'ERR tcp'; this.tcpName = n; return 'OK TCP'; }
    if (line.slice(0, 2) === 'MJ' || line.slice(0, 2) === 'ML') { const v = nf(line.slice(2)); if (v.length < 6 || v.some(isNaN)) return 'ERR format';
      if (line[1] === 'J') return this.move(v.slice(0, 6), Math.min(v[6] > 0 ? v[6] : 30, c.jVelMax || 60));
      const s = ik(v.slice(0, 6), this.q); if (!s) return 'ERR move'; const len = posOf(tcpPose(this.q)).distanceTo(new THREE.Vector3(v[0], v[1], v[2])), vel = Math.min(v[6] > 0 ? v[6] : 100, c.lVelMax || 1000), dq = Math.max.apply(null, s.map((x, i) => Math.abs(x - this.q[i])));
      return this.move(s, Math.max(1, dq / Math.max(0.1, len / vel))); }
    return 'ERR unknown'; }, stop() { this.stopFlag = true; } };
const Helper = { async post(path, body) { const r = await fetch(HELPER + path, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: body || '' }); return (await r.text()).trim(); },
  open(ip, port) { return this.post('/robot/connect', ip + ' ' + port); }, send(line) { return this.post('/robot/send', line); }, stop() { this.post('/robot/stop', '').catch(() => { }); }, close() { this.post('/robot/close', '').catch(() => { }); } };
const Link = { connected: false, tr: null, queue: Promise.resolve(), jog: null, lastJog: 0, jogOn: false, runOn: false, lines: [], ui: null,
  send(line) { const run = async () => { if (!this.connected) return null; log('→ ' + line); let r; try { r = await this.tr.send(line); } catch (e) { log('✗ ' + T('통신 오류', 'link error') + ': ' + e.message); this.drop(T('통신 오류로 연결을 끊었습니다.', 'Disconnected after a link error.')); return null; } log('← ' + r); return r; }; const p = this.queue.then(run, run); this.queue = p; return p; },
  stop() { this.jog = null; if (!this.connected) return; log('→ STOP'); this.tr.stop(); },
  drop(t) { this.connected = false; this.jogOn = false; this.runOn = false; ghostOn(false); if (this.ui) this.ui(t, true); },
  onSimJoints() { if (this.connected && this.jogOn && !playing) this.jog = st.q.slice(); },
  async connect(mode, ip, port) { if (!R.comm || R.comm.type !== 'doosan-drl-line-v2') return T('이 로봇은 실시간 연동이 아직 없습니다.', 'Live link is not available for this robot yet.');
    this.tr = mode === 'mock' ? Mock : Helper;
    try { if (mode !== 'mock') { const r = await Helper.open(ip, port); if (r.slice(0, 2) !== 'OK') return T('PC 도우미가 로봇에 연결하지 못했습니다: ', 'The PC helper could not reach the robot: ') + r; } else Mock.q = st.q.slice(); }
    catch (e) { return T('PC 도우미(127.0.0.1:8770)에 닿지 않습니다. sw_robot_link.exe 가 켜져 있어야 합니다. 게시 페이지에서는 보안 규칙으로 막힐 수 있으며, 모의 로봇으로는 바로 시험할 수 있습니다.', 'Cannot reach the PC helper (127.0.0.1:8770). Start sw_robot_link.exe. A published page may block this; the mock robot works right away.'); }
    this.connected = true; const r = await this.send('PING'); if (r !== 'OK PONG') { this.connected = false; return T('서버 무응답: DRL 서버가 실행 중인지, IP·포트가 맞는지 확인하십시오.', 'No reply: check that the DRL server is running and the IP and port are right.'); }
    ghostOn(true); const j = await this.send('GETJ'); if (j && j[0] === 'J') { const v = j.slice(1).replace(/,/g, ' ').trim().split(/\s+/).map(Number); if (v.length === nJ()) { if (this.tr === Helper) Mock.q = v; ghostPose(v); } } return ''; } };
setInterval(() => { if (!Link.connected || !Link.jog || !Link.jogOn) return; const now = performance.now(); if (now - Link.lastJog < 150 || (Link.tr === Mock && Mock.busy)) return; const j = Link.jog, c = R.comm; Link.jog = null; Link.lastJog = now; Link.send('MJ ' + j.map(f3).join(',') + ',' + f1(c.jogVel || 30) + ',' + f1(c.jogAcc || 60)); }, 40);
async function goTo(q, type, v) { if (playing) return false; playing = true; stopFlag = false; let robot = null;
  if (Link.connected && Link.runOn) { const c = R.comm, m = R.motion; robot = Link.send(type === 'L' ? 'ML ' + poseOf(q).map(f3).join(',') + ',' + f1(Math.min(v || m.lv, c.lVelMax || 1000)) + ',' + f1(m.la) : 'MJ ' + q.map(f3).join(',') + ',' + f1(Math.min(v || m.jv, c.jVelMax || 60)) + ',' + f1(m.ja)); }
  const ok = type === 'L' ? await moveL(q, v) : await moveJ(q, robot ? Math.min(v || R.motion.jv, (R.comm.jVelMax || 60)) : v); if (robot) await robot; playing = false; return ok; }

/* ───── 창 ───── */
const WINS = {};
function defWin(id, title, build, wide) { WINS[id] = { id, title, build, wide, open: false, el: null }; }
function openWin(id) { const w = WINS[id]; if (!w || !R) return; if (w.el) { w.el.style.zIndex = ++zTop; return; }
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
function rebuildWins() { Object.keys(WINS).forEach(k => { if (WINS[k].open) { closeWin(k, true); WINS[k].el = null; openWin(k); } }); }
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
  const sc = isScara(), names = sc ? ['X', 'Y', 'Z', 'U'] : ['X', 'Y', 'Z', 'A', 'B', 'C'], g = fields(names, poseOf(st.q).map(f1), sc ? 4 : 6); body.append(g); const m = msgEl();
  const go = async type => { const p = g.ins.map(x => num(x.value)), q = ik(p, st.q); if (!q) return setMsg(m, T('갈 수 없는 자세입니다(도달 범위 밖이거나 관절 한계).', 'Unreachable pose (out of reach or beyond a joint limit).'), true); const c = check(q); const ok = await goTo(q, type); setMsg(m, c.bad ? T('도착 자세에 간섭 또는 한계 문제가 있습니다.', 'The target pose has a collision or limit problem.') : ok ? T('이동했습니다.', 'Moved.') : T('이동 중 문제 구간이 있었습니다.', 'There was a problem on the way.'), c.bad || !ok); };
  const bs = row('bs'); bs.append(btn(T('관절 이동', 'Move J'), () => go('J'), 'pri'), btn(T('직선 이동', 'Move L'), () => go('L')), btn(T('지금 좌표 넣기', 'Use current'), () => poseOf(st.q).forEach((v, i) => { g.ins[i].value = f1(v); })));
  if (!sc) bs.append(btn(T('툴을 아래로 (B = 180)', 'Tool down (B = 180)'), () => { g.ins[3].value = 0; g.ins[4].value = 180; g.ins[5].value = 0; }));
  else { const s = document.createElement('select'); s.className = 'mini'; s.innerHTML = '<option value="1">' + T('오른팔 /R', 'Righty /R') + '</option><option value="-1">' + T('왼팔 /L', 'Lefty /L') + '</option>'; s.value = st.hand; s.onchange = () => { st.hand = +s.value; }; bs.append(s); }
  body.append(bs, m, row('note', sc ? T('좌표는 로봇 베이스 기준입니다. Z 는 설치면에서 잰 TCP 높이, U 는 툴 회전각입니다.', 'Coordinates are in the robot base frame. Z is the TCP height above the mounting face, U is the tool rotation.') : T('두산 posx: 베이스 기준 X·Y·Z(mm)와 ZYZ 회전 A·B·C(도)입니다.', 'Doosan posx: X, Y, Z (mm) in the base frame and ZYZ rotation A, B, C (deg).')));
});
defWin('mount', ['설치와 툴 (TCP)', 'Mount and Tool (TCP)'], body => {
  const g0 = row('g g2'); const w1 = document.createElement('div'); w1.innerHTML = '<label>' + T('설치 방향', 'Mounting') + '</label>'; const s = document.createElement('select'); s.innerHTML = [['floor', T('바닥', 'Floor')], ['wall', T('벽', 'Wall')], ['ceiling', T('천장', 'Ceiling')]].map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join(''); s.value = st.mount; s.onchange = () => { st.mount = s.value; apply(); }; w1.append(s);
  const w2 = document.createElement('div'); w2.innerHTML = '<label>' + T('베이스 회전(°)', 'Base rotation (°)') + '</label>'; const y = document.createElement('input'); y.type = 'number'; y.value = st.yaw; y.oninput = () => { st.yaw = num(y.value); apply(); drawPath(); }; w2.append(y); g0.append(w1, w2); body.append(g0);
  body.append(row('note', T('베이스 위치 (셀 좌표, mm)', 'Base position (cell coordinates, mm)'))); body.append(fields(['X', 'Y', 'Z'], st.base, 3, v => { st.base = v; apply(); drawPath(); }));
  body.append(row('note', T('TCP (플랜지 기준 X·Y·Z, ZYZ A·B·C)', 'TCP (from the flange: X, Y, Z and ZYZ A, B, C)'))); body.append(fields(['X', 'Y', 'Z', 'A', 'B', 'C'], st.tcp, 6, v => { st.tcp = v; apply(); drawPath(); }));
  if (R.comm && R.comm.type === 'doosan-drl-line-v2') { const g = row('g'); g.innerHTML = '<div><label>' + T('TCP 이름 (DART 에 등록한 이름)', 'TCP name (as registered in DART)') + '</label></div>'; const n = document.createElement('input'); n.type = 'text'; n.value = R.comm.tcpName || ''; n.oninput = () => { R.comm.tcpName = n.value.trim(); }; g.firstChild.append(n); body.append(g); }
  const ck = (label, key, fn) => { const l = document.createElement('label'); l.className = 'ck'; const c = document.createElement('input'); c.type = 'checkbox'; c.checked = st[key]; c.onchange = () => { st[key] = c.checked; fn(); apply(); }; l.append(c, document.createTextNode(' ' + label)); body.append(l); };
  ck(T('도달 범위 표시', 'Show reach'), 'showReach', buildReach); if (R.collision && R.collision.capsules && R.collision.capsules.length) ck(T('충돌 검사용 캡슐 표시', 'Show collision capsules'), 'showCaps', () => { });
  body.append(row('note', T('TCP 값은 컨트롤러에 등록한 툴 값과 같아야 직선 이동이 맞습니다.', 'The TCP must match the tool registered on the controller for linear moves to agree.')));
});
defWin('clear', ['간섭과 여유', 'Clearance'], body => {
  const t = document.createElement('table'); body.append(t); if (R.collision && R.collision.estimated) body.append(row('note', T('이 로봇의 충돌 캡슐 반경과 안전한계는 추정값입니다. 실제 값으로 고쳐 로봇 파일을 저장하십시오.', 'Capsule radii and safety limits for this robot are estimates. Correct them and save the robot file.')));
  body.append(row('note', T('불러온 환경·치구와의 간섭 검사는 아직 없습니다. 지금은 관절 한계, 로봇 자체 간섭, 바닥만 봅니다.', 'Collision against imported cell objects is not checked yet. Joint limits, self collision and the floor are checked.')));
  const col = v => 'style="color:var(--' + (v < 0 ? 'cancel' : v < 8 ? 'warn' : 'ok') + ')"';
  const up = k => { let h = '<tr><th>' + T('항목', 'Item') + '</th><th>' + T('여유', 'Margin') + '</th><th>' + T('기준', 'Reference') + '</th></tr><tr><td>' + T('관절 가동범위', 'Joint range') + '</td><td class="n" ' + col(k.lim) + '>' + f1(k.lim) + '</td><td>' + k.limJ + T(' 이 가장 가까움', ' is closest') + '</td></tr>';
    if (R.joints.some(j => j.safeMin != null)) h += '<tr><td>' + T('안전한계', 'Safety limit') + '</td><td class="n" ' + col(k.safe) + '>' + f1(k.safe) + '</td><td>' + k.safeJ + '</td></tr>';
    if (k.self) h += '<tr><td>' + T('자체 간섭(캡슐)', 'Self collision (capsules)') + '</td><td class="n" ' + col(k.self.d) + '>' + f1(k.self.d) + ' mm</td><td>' + k.self.a + ' ↔ ' + k.self.b + T(', 여유 ', ', margin ') + (R.collision.margin || 0) + T(' 포함', ' included') + '</td></tr>';
    if (st.mount === 'floor') h += '<tr><td>' + T('바닥', 'Floor') + '</td><td class="n" ' + col(k.floor) + '>' + f1(k.floor) + ' mm</td><td>' + T('관절 중심·TCP 가운데 가장 낮은 곳', 'lowest joint centre or TCP') + '</td></tr>'; t.innerHTML = h; };
  up(check(st.q)); return watch(up);
});
defWin('map', ['작업 영역 지도', 'Workspace Map'], body => {
  const c = document.createElement('canvas'); c.className = 'map'; c.width = 680; c.height = 500; body.append(c); const g = c.getContext('2d'), sc = isScara(), rm = R.workspace ? R.workspace.rmax : R.reachMm, k = 230 / rm, cx = 340, cy = sc ? 250 : 330; let img = null;
  const scan = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, 680, 500); const keep = st.q.slice(); let ok = 0, all = 0;
    if (sc) { const a = R.joints[0], b = R.joints[1]; for (let j1 = a.min; j1 <= a.max; j1 += 6) for (let j2 = b.min; j2 <= b.max; j2 += 6) { const q = [j1, j2, keep[2], 0], p = poseOf(q); all++; ok++; g.fillStyle = j2 >= 0 ? '#1f8a4c' : '#2f6fde'; g.fillRect(cx + p[0] * k - 1.5, cy - p[1] * k - 1.5, 3, 3); } }
    else { const b = R.joints[1], e = R.joints[2]; for (let j2 = Math.max(b.min, -180); j2 <= Math.min(b.max, 180); j2 += 4) for (let j3 = e.min; j3 <= e.max; j3 += 4) { const q = [0, j2, j3, 0, 0, 0], ch = check(q), w = ch.P[5]; all++; if (!ch.bad && ch.safe >= 0) ok++; g.fillStyle = ch.bad ? '#c62828' : ch.safe < 0 ? '#b26a00' : '#1f8a4c'; g.fillRect(cx + w.x * k - 1.5, cy - w.z * k - 1.5, 3, 3); } }
    g.strokeStyle = '#64748b'; g.setLineDash([5, 4]); g.beginPath(); g.arc(cx, sc ? cy : cy - (R.workspace ? R.workspace.centerZ : 0) * k, rm * k, 0, 7); g.stroke(); g.setLineDash([]);
    if (!sc) { g.strokeStyle = '#0f172a'; g.beginPath(); g.moveTo(20, cy); g.lineTo(660, cy); g.stroke(); }
    g.fillStyle = '#475569'; g.font = '12px sans-serif'; g.fillText('R' + rm, cx + rm * k * 0.72, (sc ? cy : cy - (R.workspace ? R.workspace.centerZ : 0) * k) - rm * k * 0.72); g.fillText(sc ? T('위에서 본 그림 (TCP)', 'Top view (TCP)') : T('옆에서 본 그림 (손목 중심, J1 = 0)', 'Side view (wrist centre, J1 = 0)'), 12, 18);
    img = g.getImageData(0, 0, 680, 500); note.textContent = sc ? T('초록 = 오른팔, 파랑 = 왼팔 자세로 닿는 곳입니다.', 'Green = righty, blue = lefty reach.') : T('J2·J3 를 4° 간격으로 훑은 ' + all + '곳 가운데 이상 없는 곳은 ' + Math.round(ok / all * 100) + '% 입니다.', ok + ' of ' + all + ' sampled poses (J2, J3 every 4°) are clear.'); };
  const lg = row('lg', sc ? '' : '<span><i style="background:#1f8a4c"></i>' + T('도달, 이상 없음', 'Reachable, clear') + '</span><span><i style="background:#b26a00"></i>' + T('안전한계 밖', 'Outside safety limit') + '</span><span><i style="background:#c62828"></i>' + T('자체 간섭 또는 바닥 아래', 'Self collision or below floor') + '</span>'); const note = row('note'); body.append(lg, note);
  const bs = row('bs'); bs.append(btn(T('다시 그리기', 'Redraw'), scan)); body.append(bs);
  const mark = (kk) => { if (!img) return; g.putImageData(img, 0, 0); const P = kk.P; g.strokeStyle = '#0b5cad'; g.lineWidth = 3; g.beginPath();
    if (sc) { [P[0], P[2], P[3]].forEach((p, i) => { const x = cx + p.x * k, y = cy - p.y * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }); } else { [P[0], P[2], P[3], P[5], P[P.length - 1]].forEach((p, i) => { const r = Math.hypot(p.x, p.y) * (Math.abs(Math.atan2(p.y, p.x) - st.q[0] * D) > 1.6 && Math.hypot(p.x, p.y) > 1 ? -1 : 1), x = cx + r * k, y = cy - p.z * k; i ? g.lineTo(x, y) : g.moveTo(x, y); }); }
    g.stroke(); g.lineWidth = 1; };
  scan(); mark(check(st.q)); return watch(mark);
});
defWin('teach', ['티칭 포인트', 'Teaching Points'], body => {
  const tb = document.createElement('table'), m = msgEl(), out = document.createElement('textarea'); out.readOnly = true; out.hidden = true;
  const draw = () => { const sc = isScara(); let h = '<tr><th></th><th>' + T('타입', 'Type') + '</th><th>' + T('값', 'Values') + '</th><th>' + T('속도', 'Speed') + '</th><th></th></tr>';
    pts.forEach((p, i) => { h += '<tr><td>P' + (i + 1) + '</td><td>' + (p.type === 'L' ? 'MoveL' : 'MoveJ') + '</td><td class="n" style="white-space:normal;text-align:left">' + (p.type === 'L' ? poseOf(p.q) : p.q).map(f1).join(', ') + '</td><td><input class="one" type="number" data-v="' + i + '" value="' + p.v + '" style="width:62px"></td><td style="white-space:nowrap"><button class="mini" data-go="' + i + '">' + T('이동', 'Go') + '</button> <button class="mini" data-del="' + i + '">×</button></td></tr>'; });
    tb.innerHTML = h || ''; if (!pts.length) tb.innerHTML = '<tr><td>' + T('저장한 포인트가 없습니다. 로봇을 원하는 자세로 옮긴 뒤 저장을 누르십시오.', 'No points yet. Move the robot to a pose and press a save button.') + '</td></tr>'; drawPath(); refreshTree(); };
  tb.onclick = async e => { const b = e.target; if (b.dataset.go != null) { const p = pts[+b.dataset.go]; await goTo(p.q.slice(), p.type, p.v); } else if (b.dataset.del != null) { pts.splice(+b.dataset.del, 1); draw(); } };
  tb.oninput = e => { const i = e.target.dataset.v; if (i != null) pts[+i].v = num(e.target.value, 1); };
  const add = type => { pts.push({ type, q: st.q.slice(), v: type === 'L' ? R.motion.lv : R.motion.jv }); draw(); setMsg(m, 'P' + pts.length + ' (' + (type === 'L' ? 'MoveL' : 'MoveJ') + ') ' + T('저장했습니다.', 'saved.')); };
  const b1 = row('bs'); b1.append(btn(T('MoveJ 저장', 'Save MoveJ'), () => add('J'), 'pri'), btn(T('MoveL 저장', 'Save MoveL'), () => add('L'), 'pri'), btn(T('순서대로 재생', 'Play'), async () => { if (!pts.length || playing) return; let bad = false; for (const p of pts) { if (stopFlag) break; const ok = await goTo(p.q.slice(), p.type, p.v); if (!ok) bad = true; } stopFlag = false; setMsg(m, bad ? T('재생 중 문제 구간이 있었습니다. 경로 검사를 눌러 확인하십시오.', 'There was a problem while playing. Press Check path.') : T('재생을 마쳤습니다.', 'Finished.'), bad); }),
    btn(T('정지', 'Stop'), () => { stopFlag = true; Link.stop(); setTimeout(() => { stopFlag = false; }, 300); }, 'stop'), btn(T('경로 검사', 'Check path'), () => { const is = analyze(); setMsg(m, is.length ? is.join(' / ') : T('경로에 이상이 없습니다(지금 자세에서 출발).', 'The path is clear (starting from the current pose).'), is.length > 0); }), btn(T('모두 지움', 'Clear'), () => { pts.length = 0; draw(); }));
  const prog = R.post === 'epson-spel' ? 'SPEL+' : 'DRL'; const b2 = row('bs'); b2.append(btn(prog + T(' 프로그램 만들기', ' program'), () => { out.hidden = false; out.value = makeProgram() || T('포인트가 없습니다.', 'No points.'); }));
  if (R.post !== 'epson-spel') b2.append(btn(T('엑셀용 표 만들기', 'Table for Excel'), () => { out.hidden = false; out.value = makeTSV(); }));
  b2.append(btn(T('복사', 'Copy'), () => { out.hidden = false; out.select(); navigator.clipboard && navigator.clipboard.writeText(out.value).then(() => setMsg(m, T('복사했습니다.', 'Copied.')), () => setMsg(m, T('글을 고른 상태입니다. Ctrl+C 로 복사하십시오.', 'Text selected. Press Ctrl+C.'))); }),
    btn(T('파일로 저장', 'Download'), () => { const t = out.value || makeProgram(); if (t && window.SW) SW.download((R.model || 'robot') + (R.post === 'epson-spel' ? '_teach.prg' : '_teach.drl'), 'text/plain', new TextEncoder().encode(t)); }));
  body.append(b1, tb, m, b2, out); draw();
}, true);
defWin('link', ['실시간 연동 (실제 로봇)', 'Live Link (Real Robot)'], body => {
  const c = R.comm || {}; if (c.type !== 'doosan-drl-line-v2') { body.append(row('note', esc(c.note || T('이 로봇은 실시간 연동이 아직 없습니다.', 'Live link is not available for this robot yet.')))); return; }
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
  if (c.type === 'doosan-drl-line-v2') body.append(row('note', T('PC 쪽은 sw_robot_link.exe(Rust)가 브라우저와 로봇 사이에서 줄 명령을 그대로 전달합니다. 주소 127.0.0.1:8770.', 'On the PC, sw_robot_link.exe (Rust) relays the line commands between the browser and the robot at 127.0.0.1:8770.'))); show();
}, true);
defWin('cell', ['셀 구성 (환경·치구·툴)', 'Cell Objects (Environment, Fixtures, Tool)'], body => {
  const list = row(''), m = msgEl();
  const draw = () => { list.innerHTML = ''; if (!objs.length) list.append(row('note', T('불러온 것이 없습니다. STP(조립체 포함)·STL 파일을 불러오거나 지금 CAD 모델을 가져오십시오.', 'Nothing imported yet. Import a STEP (assemblies too) or STL file, or bring the current CAD model.')));
    objs.forEach(o => { const d = row('obj'), hd = row('hd'); const nm = document.createElement('b'); nm.textContent = o.name; nm.title = o.name; const s = document.createElement('select'); s.className = 'mini'; s.innerHTML = '<option value="world">' + T('셀에 고정', 'Fixed in cell') + '</option><option value="flange">' + T('로봇 끝단(플랜지)', 'Robot flange') + '</option>'; s.value = o.attach;
      s.onchange = () => { attach(o, s.value); apply(); refreshTree(); }; const vis = btn(o.group.visible ? T('숨김', 'Hide') : T('보임', 'Show'), () => { o.group.visible = !o.group.visible; vis.textContent = o.group.visible ? T('숨김', 'Hide') : T('보임', 'Show'); draw3(); }, 'mini'), del = btn('×', () => { o.group.parent && o.group.parent.remove(o.group); objs.splice(objs.indexOf(o), 1); draw(); refreshTree(); draw3(); }, 'mini');
      hd.append(nm, s, vis, del); d.append(hd, fields(['X', 'Y', 'Z', 'RX', 'RY', 'RZ'], o.pose, 6, v => { o.pose = v; apply(); })); const un = document.createElement('select'); [['1', 'mm'], ['10', 'cm'], ['25.4', 'inch'], ['1000', 'm']].forEach(u => { const op = document.createElement('option'); op.value = u[0]; op.textContent = T('파일 단위 ', 'File unit ') + u[1]; un.append(op); }); un.value = String(o.scale || 1); un.onchange = () => { o.scale = +un.value; apply(); cellRedraw && cellRedraw(); };
      const nt = row('note', T('크기 ', 'Size ') + o.size.map(v => (v * (o.scale || 1)).toFixed(0)).join(' × ') + ' mm · ' + o.tris.toLocaleString() + T(' 삼각형', ' triangles') + ' · ' + (o.attach === 'flange' ? T('위치는 플랜지 기준', 'pose is relative to the flange') : T('위치는 셀 좌표 기준', 'pose is in cell coordinates')) + ' '); nt.append(un); d.append(nt); list.append(d); }); };
  const bs = row('bs'); bs.append(btn(T('환경·치구 불러오기', 'Import cell / fixture'), () => importFile('world')), btn(T('툴 불러와 끝단에 장착', 'Import tool onto flange'), () => importFile('flange')), btn(T('지금 CAD 모델 가져오기', 'Bring current CAD model'), () => fromCad()));
  body.append(bs, list, m, row('note', T('툴을 끝단에 달면 로봇과 함께 움직입니다. 툴 끝점은 설치와 툴(TCP) 창에서 적습니다.', 'A tool on the flange moves with the robot. Enter the tool tip in the Mount and Tool (TCP) window.'))); draw(); cellRedraw = draw; return () => { cellRedraw = null; };
}, true);
defWin('lib', ['로봇 고르기', 'Robot Library'], body => {
  const lib = row('lib'), info = row('note');
  LIB.forEach(r => { const d = document.createElement('div'); d.className = R && R.id === r.id ? 'on' : ''; d.innerHTML = esc(r.title) + '<small>' + esc(r.note) + '</small>'; d.onclick = () => loadLibrary(r.id); lib.append(d); });
  info.innerHTML = '<b>' + esc(R.title) + '</b> · ' + T('가반 ', 'payload ') + R.payloadKg + ' kg · ' + T('도달 ', 'reach ') + R.reachMm + ' mm<br>' + T('출처: ', 'Source: ') + esc(R.source || '-');
  const bs = row('bs'); bs.append(btn(T('로봇 파일 열기 (.Robot_SW)', 'Open robot file (.Robot_SW)'), openRobotFile), btn(T('로봇 파일 저장', 'Save robot file'), saveRobotFile));
  body.append(row('note', T('기본 모델', 'Built-in models')), lib, bs, info, row('note', T('로봇 파일 하나에 기구학, 관절 한계, 속도, 충돌 캡슐, 통신 방식과 통신 프로그램, 링크 형상이 함께 들어 있습니다.', 'One robot file holds the kinematics, joint limits, speeds, collision capsules, the communication type and program, and the link shapes.')));
});
let cellRedraw = null;

/* ───── 로봇 불러오기·저장 ───── */
let LIB = [{ id: 'doosan_a0509', title: 'Doosan A0509', note: '협동 로봇 6축 · 5 kg · 900 mm' }, { id: 'doosan_a0912', title: 'Doosan A0912', note: '협동 로봇 6축 · 9 kg · 1200 mm' }, { id: 'epson_t6b602s', title: 'EPSON T6-B602S', note: '스카라 4축 · 6 kg · 600 mm' }, { id: 'epson_ls6b602s', title: 'EPSON LS6-B602S', note: '스카라 4축 · 6 kg · 600 mm' }];
function validRobot(r) { return r && r.format === 'Starworks.Robot' && Array.isArray(r.joints) && r.joints.length >= 2 && r.mesh && Array.isArray(r.mesh.links) && Array.isArray(r.home) && r.home.length === r.joints.length; }
function setRobot(def) {
  if (Link.connected) { Link.stop(); Link.drop(''); }
  R = def; R.motion = R.motion || { jv: 60, ja: 300, lv: 300, la: 600, lrv: 90, lra: 180 }; st.q = R.home.slice(); st.tcp = (R.tcp || [0, 0, 0, 0, 0, 0]).slice(); st.mount = (R.mount && R.mount.type) || 'floor'; st.yaw = (R.mount && R.mount.yaw) || 0; st.hand = 1; pts.length = 0;
  WB.rb.doc = R.title + '.Robot_SW'; const dn = $id('docname'); if (dn && S.wb === 'rb') dn.textContent = WB.rb.doc;
  rebuildRobot(); objs.forEach(o => { if (o.attach === 'flange') flG.add(o.group); }); viewPreset('view_fit_all'); apply(); drawPath(); refreshTree(); rebuildWins(); save();
  tell(T('로봇: ', 'Robot: ') + R.title);
}
async function loadLibrary(id) { const ld = $id('rbload'); try { tell(T('로봇 파일을 읽는 중…', 'Reading the robot file…')); const r = await fetch(BASE + 'models/' + id + '.Robot_SW'); if (!r.ok) throw new Error(r.status); const def = await r.json(); if (!validRobot(def)) throw new Error('format'); setRobot(def); }
  catch (e) { tell(T('로봇 파일을 읽지 못했습니다: ', 'Could not read the robot file: ') + id + ' (' + e.message + ')'); } finally { if (ld) ld.remove(); } }
async function openRobotFile() { if (!window.SW) return; const f = await SW.pickFile('.Robot_SW,.robot_sw,.json'); if (!f) return; try { const def = JSON.parse(new TextDecoder().decode(f.u8)); if (!validRobot(def)) throw new Error('format'); setRobot(def); } catch (e) { tell(T('로봇 파일(.Robot_SW)이 아니거나 내용이 맞지 않습니다', 'Not a robot file (.Robot_SW) or its content is invalid')); } }
function saveRobotFile() { if (!R || !window.SW) return; const o = Object.assign({}, R, { tcp: st.tcp.slice(), mount: { type: st.mount, yaw: st.yaw } }); SW.download((R.id || 'robot') + '.Robot_SW', 'application/json', new TextEncoder().encode(JSON.stringify(o))); tell(T('로봇 파일을 저장했습니다: ', 'Robot file saved: ') + (R.id || 'robot') + '.Robot_SW'); }

/* ───── 환경·치구·툴 불러오기 (STP·STL, CAD 모델) ───── */
let occtP = null;
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.append(s); }); }
function occt() { if (!occtP) occtP = loadScript(BASE + 'occt/occt-import-js.js').then(() => window.occtimportjs({ locateFile: n => BASE + 'occt/' + n })).catch(e => { occtP = null; throw e; }); return occtP; }
function parseSTL(u8) { const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = u8.length >= 84 ? dv.getUint32(80, true) : 0;
  if (u8.length >= 84 && 84 + n * 50 === u8.length) { const p = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) p[i * 9 + k] = dv.getFloat32(84 + i * 50 + 12 + k * 4, true); return p; }
  const t = new TextDecoder().decode(u8), re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g, a = []; let m; while ((m = re.exec(t))) a.push(+m[1], +m[2], +m[3]); return new Float32Array(a); }
function addObject(name, parts, where) { const g = new THREE.Group(); g.matrixAutoUpdate = false; let tris = 0; const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  parts.forEach(p => { for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; } });
  parts.forEach(p => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); if (p.idx) geo.setIndex(new THREE.BufferAttribute(p.idx, 1)); geo.computeVertexNormals(); tris += (p.idx ? p.idx.length : p.pos.length / 3) / 3;
    g.add(new THREE.Mesh(geo, mat(p.color ? new THREE.Color(p.color[0], p.color[1], p.color[2]) : where === 'flange' ? 0xf2a23a : 0xb9c4d2, { side: THREE.DoubleSide }))); });
  const o = { id: ++objSeq, name, attach: where, pose: [0, 0, 0, 0, 0, 0], scale: 1, size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], group: g, tris: Math.round(tris) }; objs.push(o); attach(o, where); apply(); refreshTree(); if (cellRedraw) cellRedraw(); return o; }
function attach(o, where) { o.attach = where; (where === 'flange' ? flG : envG).add(o.group); }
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
function refreshTree() { const t = $id('rbtree'); if (!t || !R) return; const li = (cls, text, w, kids) => '<li><div class="r ' + cls + '" data-w="' + (w || '') + '">' + esc(text) + '</div>' + (kids ? '<ul>' + kids + '</ul>' : '') + '</li>';
  const tools = objs.filter(o => o.attach === 'flange'), env = objs.filter(o => o.attach === 'world');
  t.innerHTML = '<ul>' + li('k1', 'RobotCell1', '', li('k1', T('로봇: ', 'Robot: ') + R.title, 'lib', li('', T('관절 ', 'Joints ') + nJ() + T('축', ''), 'joint') + li('', T('설치·TCP', 'Mount / TCP'), 'mount') + li('', T('통신: ', 'Comm: ') + ((R.comm && R.comm.type) || '-'), 'comm'))
    + li('k2', T('툴', 'Tool') + ' (' + tools.length + ')', 'cell', tools.map(o => li('', o.name, 'cell')).join('')) + li('k2', T('환경·치구', 'Environment') + ' (' + env.length + ')', 'cell', env.map(o => li('', o.name, 'cell')).join(''))
    + li('k2', T('티칭 포인트', 'Teaching Points') + ' (' + pts.length + ')', 'teach', pts.map((p, i) => li('', 'P' + (i + 1) + ' ' + (p.type === 'L' ? 'MoveL' : 'MoveJ'), 'teach')).join(''))) + '</ul>';
  t.onclick = e => { const r = e.target.closest('.r'); if (r && r.dataset.w) openWin(r.dataset.w); }; }

/* ───── 들어오기·나가기 ───── */
let started = false, threeP = null;
function enter() {
  document.querySelectorAll('.rbw').forEach(d => { d.hidden = false; }); if (view) view.hidden = false; const vw = $id('view'); if (vw) vw.classList.add('rbmode'); markBars();
  const dn = $id('docname'); if (dn) dn.textContent = WB.rb.doc;
  if (started) { resize(); return; } started = true;
  const host = document.querySelector('#view'); const wait = document.createElement('div'); wait.id = 'rbview'; wait.innerHTML = '<div id="rbload">' + T('로봇 작업대를 준비하는 중…', 'Preparing the Robot workbench…') + '</div>'; host.append(wait);
  threeP = (window.THREE ? Promise.resolve() : loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')).then(() => { THREE = window.THREE; wait.remove(); initScene(); if (S.wb !== 'rb') view.hidden = true;
    const hint = $id('rbhint'); if (hint) hint.textContent = T('오른쪽 끌기: 회전 · 가운데 또는 Shift+끌기: 이동 · 휠: 확대', 'Right drag: rotate · middle or Shift+drag: pan · wheel: zoom'); view.insertAdjacentHTML('beforeend', '<div id="rbload">' + T('로봇을 읽는 중…', 'Loading the robot…') + '</div>');
    resize(); camUpd(); const first = LIB.some(r => r.id === SAVED.robot) ? SAVED.robot : 'doosan_a0509';
    return loadLibrary(first).then(() => { if (!R) return; (Array.isArray(SAVED.wins) && SAVED.wins.length ? SAVED.wins : ['joint']).forEach(k => { if (WINS[k]) openWin(k); }); if (S.wb !== 'rb') leave(); }); })
    .catch(e => { wait.innerHTML = '<div id="rbload">' + T('3D 라이브러리(three.js)를 읽지 못했습니다. 인터넷 연결을 확인해 주십시오.', 'Could not load the 3D library (three.js). Check the connection.') + '</div>'; started = false; setTimeout(() => wait.remove(), 4000); });
}
function leave() { const vw = $id('view'); if (vw) vw.classList.remove('rbmode'); if (view) view.hidden = true; document.querySelectorAll('.rbw').forEach(d => { d.hidden = true; }); stopFlag = true; setTimeout(() => { stopFlag = false; }, 200); }
addEventListener('sw-lang', () => { if (R && S.wb === 'rb') { rebuildWins(); refreshTree(); apply(); markBars(); } });

/* ───── AI·다른 모듈 창구 ───── */
async function run(c) { c = c || {}; if (!R && c.cmd !== 'robot.load') return { ok: false, error: 'Robot 작업대에 먼저 들어가야 합니다 (SWRobotWB.enter())' };
  switch (c.cmd) {
    case 'robot.list': return { ok: true, robots: LIB };
    case 'robot.load': if (S.wb !== 'rb') setWB('rb'); await threeP; await loadLibrary(c.id); return { ok: !!R && R.id === c.id, robot: R && R.id };
    case 'robot.joints': if (Array.isArray(c.q) && c.q.length === nJ()) setQ(c.q); return { ok: true, q: st.q.slice(), pose: poseOf(st.q) };
    case 'move.goto': { const q = c.q || ik(c.pose, st.q); if (!q) return { ok: false, error: '갈 수 없는 자세' }; const ok = await goTo(q, c.type === 'L' ? 'L' : 'J', c.vel); return { ok, q: st.q.slice() }; }
    case 'point.add': pts.push({ type: c.type === 'L' ? 'L' : 'J', q: (c.q || st.q).slice(), v: c.vel || (c.type === 'L' ? R.motion.lv : R.motion.jv) }); drawPath(); refreshTree(); rebuildWins(); return { ok: true, count: pts.length };
    case 'point.list': return { ok: true, points: pts.map(p => ({ type: p.type, q: p.q, pose: poseOf(p.q), vel: p.v })) };
    case 'point.clear': pts.length = 0; drawPath(); refreshTree(); rebuildWins(); return { ok: true };
    case 'check.pose': { const k = check(c.q || st.q); return { ok: !k.bad, limit: k.lim, limitJoint: k.limJ, safety: k.safe, self: k.self, floor: k.floor }; }
    case 'check.path': { const is = analyze(); return { ok: !is.length, issues: is }; }
    case 'sim.play': { let ok = true; for (const p of pts) ok = (await goTo(p.q.slice(), p.type, p.v)) && ok; return { ok }; }
    case 'export': return { ok: true, text: c.format === 'tsv' ? makeTSV() : makeProgram() };
    case 'tcp.set': st.tcp = c.tcp.slice(0, 6); apply(); return { ok: true };
    case 'mount.set': if (c.type) st.mount = c.type; if (c.yaw != null) st.yaw = +c.yaw; if (c.base) st.base = c.base.slice(0, 3); apply(); return { ok: true };
    case 'cell.list': return { ok: true, objects: objs.map(o => ({ id: o.id, name: o.name, attach: o.attach, pose: o.pose, scale: o.scale, size: o.size, triangles: o.tris })) };
    case 'cell.pose': { const o = objs.find(x => x.id === c.id); if (!o) return { ok: false }; if (c.pose) o.pose = c.pose.slice(0, 6); if (c.scale) o.scale = +c.scale; if (c.attach) attach(o, c.attach); apply(); if (cellRedraw) cellRedraw(); refreshTree(); return { ok: true }; }
    case 'window.open': openWin(c.id); return { ok: !!(WINS[c.id] && WINS[c.id].el) };
    case 'window.close': closeWin(c.id); return { ok: true };
    case 'link.send': return { ok: Link.connected, reply: await Link.send(c.line) };
    case 'link.stop': stopFlag = true; Link.stop(); setTimeout(() => { stopFlag = false; }, 300); return { ok: true };
    default: return { ok: false, error: '모르는 명령', commands: ['robot.list', 'robot.load', 'robot.joints', 'move.goto', 'point.add', 'point.list', 'point.clear', 'check.pose', 'check.path', 'sim.play', 'export', 'tcp.set', 'mount.set', 'cell.list', 'cell.pose', 'window.open', 'window.close', 'link.send', 'link.stop'] }; } }
window.SWRobotWB = { enter: () => setWB('rb'), run, state: () => ({ robot: R && R.id, q: st.q.slice(), tcp: st.tcp.slice(), mount: st.mount, base: st.base.slice(), points: pts.length, objects: objs.length, windows: Object.keys(WINS).filter(k => WINS[k].el) }),
  windows: Object.keys(WINS), addObject: (name, parts, where) => addObject(name, parts, where || 'world'), ready: () => threeP, _t: { check, ik, poseOf, Link, Mock, flangeM, tcpPose, chain: q => chain(q), R: () => R } };
})();
