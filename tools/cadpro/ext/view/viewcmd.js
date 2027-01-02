/* 스타 CAD 크래프트 — 화면 보기(카메라)를 마우스 없이 글 명령으로 (V233.119, 12/25 대표님 "줌아웃 같은 기능까지 노 마우스로, 화면을 자꾸 보고 있다")
   명령: view(상태·방향·절대 각도) · zoom · pan · focus · orbit · cam(상태·저장·불러오기·값 지정) · shot(3D 화면 그림 파일)
   - 3D 는 엔진 카메라를 그대로 쓴다: 회전 = {t:'drag'}(1px = 0.0075 rad), 중심·거리 = {t:'robot',op:'camfit'}(상자에 맞춤 → 거리 정확히),
     상태 = 엔진이 보내는 nativeCamFull({t,yaw,pitch,dist,fov,w,h}) — {t:'robot',op:'cam'} 로 다시 받음. 엔진(Rust)은 고치지 않음.
   - 모든 명령은 카메라 상태를 글로 돌려준다 → AI 가 화면 캡처로 확인할 필요가 없음.
   - 스케치·도면(2D)은 화면 휠·가운데 끌기 신호를 만들어 확대·이동.
   규칙(46번): eval·동적 import 없음. */
(() => {
'use strict';
if (!window.SW || typeof SW.defCommand !== 'function') return;
const KO = () => !!(window.SWLang && SWLang.ko);
const T = (k, e) => (KO() ? k : e);
const D2R = Math.PI / 180, R2D = 180 / Math.PI, ORBIT = 0.0075;
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r1 = v => Math.round(v * 10) / 10, r3 = v => Math.round(v * 1000) / 1000;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
const is3d = () => !(window.swIs3d && !swIs3d());
const wb = () => ((SW.state && SW.state()) || {}).wb;

/* ── 카메라 상태 받기: nativeCamFull 사슬에 끼어듦(뒤에 읽힌 모듈이 사슬을 끊어도 명령 때마다 다시 낌) */
let CAM = null, camN = 0;
function hook() {
  const cur = window.nativeCamFull; if (cur && cur.__swview) return;
  const f = c => { if (c && isFinite(c.dist)) { CAM = c; camN++; } if (cur) try { cur(c); } catch (e) { } };
  f.__swview = 1; window.nativeCamFull = f;
}
hook();
async function fresh(max) {
  hook(); const n = camN; try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) { }
  const t0 = performance.now(); while (camN === n && performance.now() - t0 < (max || 1500)) await sleep(25);
  if (!CAM) throw new Error(T('카메라 값을 받지 못했습니다 — 엔진이 준비됐는지 state 로 확인하세요', 'No camera values from the engine — check with state'));
  return CAM;
}
const need3d = v => { if (!is3d()) throw new Error(T(`${v}: 3D 화면에서만 됩니다 (스케치·도면은 zoom in|out·pan x:·y:·zoom fit)`, `${v}: 3D view only (in sketch/drawing use zoom in|out, pan x: y:, zoom fit)`)); };

/* ── 카메라 셈 (cad-renderer OrbitCamera 와 같은 식) */
const dirOf = c => { const cp = Math.cos(c.pitch); return [cp * Math.cos(c.yaw), cp * Math.sin(c.yaw), Math.sin(c.pitch)]; };   // 중심 → 눈
const upOf = c => { const sp = Math.sin(c.pitch), cp = Math.cos(c.pitch); return [-sp * Math.cos(c.yaw), -sp * Math.sin(c.yaw), cp]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return a.map(x => x / l); };
const rightOf = c => norm(cross(dirOf(c).map(x => -x), upOf(c)));
const visH = c => 2 * c.dist * Math.tan(c.fov / 2);                 // 중심 깊이에서 보이는 높이(mm)
const aspect = c => (c.w > 0 && c.h > 0 ? c.w / c.h : 1.6);
const PRESET = { front: [-90, 0], back: [90, 0], right: [0, 0], left: [180, 0], top: [-90, 87.95], bottom: [-90, -87.95], iso: [-45, 33.23] };
const nearest = c => { const d = dirOf(c); let best = null, bd = 999;
  const ax = { front: [0, -1, 0], back: [0, 1, 0], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 0, 1], bottom: [0, 0, -1], iso: norm([1, -1, 1]) };
  for (const k in ax) { const a = ax[k], g = Math.acos(Math.max(-1, Math.min(1, d[0] * a[0] + d[1] * a[1] + d[2] * a[2]))) * R2D; if (g < bd) { bd = g; best = k; } }
  return bd < 3 ? best : `${best}+${Math.round(bd)}°`; };
const v3 = a => a.map(x => r3(x)).join(',');
function camText(c, head) {
  const h = visH(c), w = h * aspect(c), t = c.t || [0, 0, 0];
  return (head ? head + '\n' : '') + T(
    `카메라: 중심 ${v3(t)} mm · yaw ${r1(c.yaw * R2D)}° pitch ${r1(c.pitch * R2D)}° · 거리 ${r1(c.dist)} mm · 보이는 범위 ${r1(w)} × ${r1(h)} mm (중심 깊이) · 화면 ${Math.round(c.w)}×${Math.round(c.h)} px · 보는 방향 ${nearest(c)} (눈 쪽 ${v3(dirOf(c))}) · 화면 오른쪽 = ${v3(rightOf(c))}, 위 = ${v3(upOf(c))}`,
    `camera: centre ${v3(t)} mm · yaw ${r1(c.yaw * R2D)}° pitch ${r1(c.pitch * R2D)}° · distance ${r1(c.dist)} mm · visible ${r1(w)} × ${r1(h)} mm (at centre) · view ${Math.round(c.w)}×${Math.round(c.h)} px · looking from ${nearest(c)} (eye side ${v3(dirOf(c))}) · screen right = ${v3(rightOf(c))}, up = ${v3(upOf(c))}`);
}

/* ── 카메라 바꾸기 */
// 절대 각도: 지금 값과의 차를 회전 끌기 한 번으로 (엔진: yaw += k·(−dx)·0.0075, pitch += dy·0.0075, k = cos(pitch)<0 ? −1 : 1)
function turn(c, dyaw, dpitch) {
  if (!dyaw && !dpitch) return;
  const k = Math.cos(c.pitch) < 0 ? -1 : 1;
  SW.send({ t: 'drag', dx: -dyaw / (k * ORBIT), dy: dpitch / ORBIT, buttons: 1, shift: false, ts: performance.now() });
}
// 중심·거리: 엔진 camfit(상자 반지름 r → 거리 = r / sin(fov/2) × 1.08) 를 거꾸로 써서 정확히
function place(c, t, dist) {
  dist = Math.max(2, Math.min(190000, dist));
  const r = dist * Math.sin(c.fov / 2) / 1.08, e = r / Math.sqrt(3);
  SW.send({ t: 'robot', op: 'camfit', lo: [t[0] - e, t[1] - e, t[2] - e], hi: [t[0] + e, t[1] + e, t[2] + e] });
}
async function setCam(o) {
  let c = await fresh();
  if (o.yaw != null || o.pitch != null) { turn(c, wrap((o.yaw != null ? o.yaw : c.yaw) - c.yaw), wrap((o.pitch != null ? o.pitch : c.pitch) - c.pitch)); c = await fresh(); }
  if (o.t || o.dist != null) { place(c, o.t || c.t, o.dist != null ? o.dist : c.dist); c = await fresh(); }
  return c;
}

/* ── 2D(스케치·도면): 화면 신호 */
const cv2 = () => $('#cv');
function wheel2d(n, inward) {
  const cv = cv2(); if (!cv) throw new Error('canvas');
  const r = cv.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  for (let i = 0; i < n; i++) cv.dispatchEvent(new WheelEvent('wheel', { deltaY: inward ? -100 : 100, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
}
function fire(cv, type, x, y, button, buttons) {
  const own1 = Object.prototype.hasOwnProperty.call(cv, 'setPointerCapture'), own2 = Object.prototype.hasOwnProperty.call(cv, 'releasePointerCapture');
  const s1 = cv.setPointerCapture, s2 = cv.releasePointerCapture; cv.setPointerCapture = () => { }; cv.releasePointerCapture = () => { };
  try { cv.dispatchEvent(new PointerEvent(type, { pointerId: 77, pointerType: 'mouse', isPrimary: true, button, buttons, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true })); } catch (e) { }
  finally { if (own1) cv.setPointerCapture = s1; else delete cv.setPointerCapture; if (own2) cv.releasePointerCapture = s2; else delete cv.releasePointerCapture; }
}
function pan2d(px, py) {   // 내용이 화면에서 px·py 만큼 움직임(오른쪽·위 +)
  const cv = cv2(); if (!cv) throw new Error('canvas');
  const r = cv.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  fire(cv, 'pointerdown', x, y, 1, 4); fire(cv, 'pointermove', x + 4, y, -1, 4); fire(cv, 'pointermove', x, y, -1, 4);
  fire(cv, 'pointermove', x + px, y - py, -1, 4); fire(cv, 'pointerup', x + px, y - py, 1, 0);
}

/* ── 값 읽기 */
const num = (v, what) => { const x = Number(String(v).replace(/mm$|°$|deg$/i, '')); if (!isFinite(x)) throw new Error(T(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`)); return x; };
const xyz = (v, what) => { const p = String(v || '').split(',').map(Number); if (p.length < 2 || p.length > 3 || p.some(x => !isFinite(x))) throw new Error(T(`${what}: x,y,z 꼴로 쓰세요`, `${what}: write x,y,z`)); if (p.length === 2) p.push(0); return p; };
const kvn = (o, k, what) => (o.kv[k] !== undefined ? num(o.kv[k], what || k) : null);
const posNum = o => { const p = o.pos.find(s => /^[+-]?[\d.]+$/.test(s)); return p !== undefined ? Number(p) : null; };
// 트리 이름 → 상자 (엔진 측정 상태: 보이는 형상마다 min·max)
function itemBox(name) {
  const m = (((SW.state && SW.state()) || {}).ext || {}).measure, its = (m && m.items) || [];
  const s = String(name).toLowerCase(); const it = its.find(i => String(i.name).toLowerCase() === s) || its.find(i => String(i.name).toLowerCase().includes(s));
  if (!it) throw new Error(T(`"${name}" 형상을 못 찾았습니다 — 보이는 형상: ${its.map(i => i.name).slice(0, 30).join(', ') || '(없음)'}`, `No shape "${name}" — visible shapes: ${its.map(i => i.name).slice(0, 30).join(', ') || '(none)'}`));
  const lo = it.min || it.pt, hi = it.max || it.pt; return { name: it.name, lo, hi };
}
function boxCam(c, lo, hi, margin) {
  const ctr = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2), rad = Math.max(0.5, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2) * (margin || 1.1);
  const fh = c.fov / 2, fw = Math.atan(Math.tan(fh) * aspect(c));
  return { t: ctr, dist: rad / Math.sin(Math.min(fh, fw)) };
}

/* ── 명령 */
async function cmdView(o) {   // aicmd.js 의 view 가 넘겨줌
  const w = String(o.pos[0] || '').toLowerCase();
  const KOV = { 정면: 'front', 앞: 'front', 뒤: 'back', 배면: 'back', 윗면: 'top', 위: 'top', 평면: 'top', 아래: 'bottom', 아랫면: 'bottom', 저면: 'bottom', 오른쪽: 'right', 우측: 'right', 왼쪽: 'left', 좌측: 'left', 등각: 'iso', 등각도: 'iso',
    isometric: 'iso', isom: 'iso', axo: 'iso', '3d': 'iso', home: 'iso', default: 'iso', rear: 'back', behind: 'back', up: 'top', above: 'top', plan: 'top', down: 'bottom', below: 'bottom', under: 'bottom', side: 'right' };   // AI 가 자주 쓰는 다른 말(2027-01-02)
  if (/^(fit|맞춤|all)$/.test(w) && o.pos.length === 1) return cmdFit();   // view fit = zoom fit
  const yaw = kvn(o, 'yaw'), pitch = kvn(o, 'pitch');
  if (!w || w === 'state' || w === '상태') {
    if (yaw == null && pitch == null) { if (!is3d()) return { text: T(`2D 화면(${wb()}) — 확대·이동은 zoom in|out, pan x:·y:, zoom fit`, `2D view (${wb()}) — use zoom in|out, pan x: y:, zoom fit`) }; return { text: camText(await fresh()) }; }
    need3d('view'); return { text: camText(await setCam({ yaw: yaw != null ? yaw * D2R : null, pitch: pitch != null ? pitch * D2R : null })) };
  }
  const key = KOV[w] || w;
  if (!PRESET[key]) throw new Error(T(`view: "${o.pos[0]}" 는 모르는 방향입니다 — iso·front·back·top·bottom·left·right 중 하나, 또는 view yaw:<도> pitch:<도>, 그냥 view = 지금 카메라. 특정 형상을 보려면 zoom <트리 이름>`, `view: unknown direction "${o.pos[0]}" — use one of iso|front|back|top|bottom|left|right, or view yaw:<deg> pitch:<deg>; plain view = current camera. To look at one shape: zoom <tree name>`));
  SW.cmd('SetViewPreset', key[0].toUpperCase() + key.slice(1));
  if (!is3d()) return { text: T('2D 화면 — 카메라 값 없음', '2D view — no camera values') };
  await sleep(60); let c = await fresh();
  if (yaw != null || pitch != null) c = await setCam({ yaw: yaw != null ? yaw * D2R : null, pitch: pitch != null ? pitch * D2R : null });
  if (o.pos.some(s => /^fit$|^맞춤$/i.test(s))) { SW.cmd('FitAll'); await sleep(60); c = await fresh(); }
  return { text: camText(c) };
}
async function cmdFit() { SW.cmd('FitAll'); if (!is3d()) return { text: T('2D 화면 — 카메라 값 없음', '2D view — no camera values') }; await sleep(60); return { text: camText(await fresh()) }; }

SW.defCommand('zoom', '확대', 'in|out [N] | <배율> | fit | width:mm | height:mm | <트리 이름> | box:x1,y1,z1,x2,y2,z2', ['화면 확대·축소(마우스 휠 없이): zoom in · zoom out 3 · zoom 2(두 배 가까이) · zoom width:200(가로 200 mm 보이게) · zoom fit · zoom Pad.1(그 형상에 맞춤) — 답에 카메라 값', 'Zoom without the mouse: zoom in · zoom out 3 · zoom 2 (2× closer) · zoom width:200 (200 mm across) · zoom fit · zoom Pad.1 (fit that shape) — replies with the camera values'], async o => {
  const w = String(o.pos[0] || '').toLowerCase(), n = Math.max(1, Math.min(20, Math.round(Number(o.pos[1]) || 1)));
  const width = kvn(o, 'width', 'width'), height = kvn(o, 'height', 'height'), box = o.kv.box;
  if (!w && width == null && height == null && box === undefined) throw new Error(T('zoom in | out [N] | <배율> | fit | width:mm | height:mm | <트리 이름>', 'zoom in | out [N] | <factor> | fit | width:mm | height:mm | <tree name>'));
  if (/^(fit|all|맞춤|전체)$/.test(w)) return cmdFit();
  if (!is3d()) {
    if (w === 'in' || w === '확대') { wheel2d(n * 2, true); return { text: T(`2D 확대 ×${r1(Math.pow(1.15, n * 2))}`, `2D zoom in ×${r1(Math.pow(1.15, n * 2))}`) }; }
    if (w === 'out' || w === '축소') { wheel2d(n * 2, false); return { text: T(`2D 축소 ÷${r1(Math.pow(1.15, n * 2))}`, `2D zoom out ÷${r1(Math.pow(1.15, n * 2))}`) }; }
    const f = posNum(o); if (f && f > 0) { const k = Math.round(Math.log(f) / Math.log(1.15)); wheel2d(Math.abs(k), k > 0); return { text: `2D ×${r1(Math.pow(1.15, k))}` }; }
    throw new Error(T('2D 화면에서는 zoom in|out [N]·zoom <배율>·zoom fit', 'In 2D use zoom in|out [N], zoom <factor>, zoom fit'));
  }
  let c = await fresh(), t = c.t, dist = c.dist, head = '';
  if (w === 'in' || w === '확대') dist = c.dist / Math.pow(1.25, n);
  else if (w === 'out' || w === '축소') dist = c.dist * Math.pow(1.25, n);
  else if (width != null || height != null) { const hmm = height != null ? height : width / aspect(c); dist = hmm / (2 * Math.tan(c.fov / 2)); }
  else if (box !== undefined) { const p = String(box).split(',').map(Number); if (p.length !== 6 || p.some(x => !isFinite(x))) throw new Error(T('box:x1,y1,z1,x2,y2,z2', 'box:x1,y1,z1,x2,y2,z2'));
    const b = boxCam(c, [Math.min(p[0], p[3]), Math.min(p[1], p[4]), Math.min(p[2], p[5])], [Math.max(p[0], p[3]), Math.max(p[1], p[4]), Math.max(p[2], p[5])]); t = b.t; dist = b.dist; }
  else if (/^[+-]?[\d.]+$/.test(w)) { const f = Number(w); if (!(f > 0)) throw new Error(T('배율은 0 보다 커야 합니다', 'factor must be > 0')); dist = c.dist / f; }
  else { const b0 = itemBox(o.pos.join(' ')), b = boxCam(c, b0.lo, b0.hi); t = b.t; dist = b.dist; head = T(`${b0.name} 에 맞춤 (상자 ${v3(b0.lo)} ~ ${v3(b0.hi)})`, `fitted to ${b0.name} (box ${v3(b0.lo)} – ${v3(b0.hi)})`); }
  c = await setCam({ t, dist }); return { text: camText(c, head) };
}, { loose: false });

SW.defCommand('pan', '이동', 'x:mm y:mm | px:N py:N | to:x,y,z', ['화면 이동(가운데 끌기 없이): pan x:50(보는 중심을 화면 오른쪽으로 50 mm) · pan y:-20 · pan to:0,0,100 — 답에 카메라 값', 'Pan without the mouse: pan x:50 (move the view centre 50 mm to screen right) · pan y:-20 · pan to:0,0,100 — replies with the camera values'], async o => {
  const x = kvn(o, 'x'), y = kvn(o, 'y'), px = kvn(o, 'px'), py = kvn(o, 'py'), to = o.kv.to;
  if (x == null && y == null && px == null && py == null && to === undefined) throw new Error(T('pan x:mm y:mm | px:N py:N | to:x,y,z', 'pan x:mm y:mm | px:N py:N | to:x,y,z'));
  if (!is3d()) { pan2d(-(px || 0) - (x || 0) * 3, -(py || 0) - (y || 0) * 3); return { text: T('2D 화면 이동 (2D 는 x·y 를 화면 점 수로 어림)', '2D pan (x/y are approximate screen points in 2D)') }; }
  const c = await fresh();
  if (to !== undefined) return { text: camText(await setCam({ t: xyz(to, 'to') })) };
  const mmpx = visH(c) / Math.max(1, c.h), dx = (x || 0) + (px || 0) * mmpx, dy = (y || 0) + (py || 0) * mmpx;
  const R = rightOf(c), U = upOf(c), t = c.t.map((v, i) => v + R[i] * dx + U[i] * dy);
  return { text: camText(await setCam({ t })) };
});

SW.defCommand('focus', '중심', '<x,y,z> | <트리 이름> [fit]', ['그 점(또는 형상 가운데)을 화면 가운데로, 거리는 그대로(fit 을 붙이면 형상에 맞춤) — 답에 카메라 값', 'Centre the view on a point (or a shape centre) keeping the distance (add fit to fit the shape) — replies with the camera values'], async o => {
  need3d('focus'); const a = o.pos.filter(s => !/^fit$|^맞춤$/i.test(s)), fit = a.length !== o.pos.length;
  if (!a.length) throw new Error(T('focus x,y,z | <트리 이름> [fit]', 'focus x,y,z | <tree name> [fit]'));
  const c = await fresh();
  if (/^-?[\d.]+,-?[\d.]+(,-?[\d.]+)?$/.test(a[0])) return { text: camText(await setCam({ t: xyz(a[0], 'focus') })) };
  const b0 = itemBox(a.join(' ')), b = boxCam(c, b0.lo, b0.hi);
  return { text: camText(await setCam({ t: b.t, dist: fit ? b.dist : c.dist }), T(`${b0.name} 가운데 ${v3(b.t)}`, `centre of ${b0.name} ${v3(b.t)}`)) };
});

SW.defCommand('orbit', '돌려보기', 'yaw:<도> pitch:<도> | <도>', ['보는 각도를 지금에서 더 돌림(오른쪽 끌기 없이): orbit yaw:30 · orbit pitch:-15 · orbit 90(= yaw:90). 절대 각도는 view yaw: pitch: — 답에 카메라 값', 'Turn the view from where it is (no right-drag): orbit yaw:30 · orbit pitch:-15 · orbit 90 (= yaw:90). Absolute angles: view yaw: pitch: — replies with the camera values'], async o => {
  need3d('orbit'); let dy = kvn(o, 'yaw'), dp = kvn(o, 'pitch'); const p = posNum(o); if (dy == null && p != null) dy = p;
  if (dy == null && dp == null) throw new Error(T('orbit yaw:<도> pitch:<도>', 'orbit yaw:<deg> pitch:<deg>'));
  const c = await fresh(); turn(c, (dy || 0) * D2R, (dp || 0) * D2R); return { text: camText(await fresh()) };
});

const SAVED = new Map();
SW.defCommand('cam', '카메라', '[state] | set t:x,y,z yaw: pitch: dist: | width:mm | save <이름> | load <이름> | list', ['카메라 값 읽기·정확히 맞추기·이름으로 저장·불러오기(같은 그림을 다시 찍을 때): cam · cam set t:0,0,0 yaw:-45 pitch:30 dist:800 · cam save 보고1 · cam load 보고1', 'Read / set exactly / save and load named cameras (to retake the same picture): cam · cam set t:0,0,0 yaw:-45 pitch:30 dist:800 · cam save shot1 · cam load shot1'], async o => {
  const w = String(o.pos[0] || 'state').toLowerCase();
  if (w === 'state' || w === '상태') { need3d('cam'); return { text: camText(await fresh()) }; }
  if (w === 'list' || w === '목록') return { text: SAVED.size ? [...SAVED].map(([k, c]) => `${k}: t:${v3(c.t)} yaw:${r1(c.yaw * R2D)} pitch:${r1(c.pitch * R2D)} dist:${r1(c.dist)}`).join('\n') : T('(저장한 카메라 없음)', '(no saved cameras)') };
  need3d('cam');
  if (w === 'save' || w === '저장') { const nm = o.pos[1]; if (!nm) throw new Error(T('cam save <이름>', 'cam save <name>')); const c = await fresh(); SAVED.set(nm, { t: c.t.slice(), yaw: c.yaw, pitch: c.pitch, dist: c.dist }); return { text: camText(c, T(`카메라 "${nm}" 저장`, `saved camera "${nm}"`)) }; }
  if (w === 'load' || w === '불러오기') { const s = SAVED.get(o.pos[1]); if (!s) throw new Error(T(`저장한 카메라 "${o.pos[1]}" 가 없습니다 — cam list`, `No saved camera "${o.pos[1]}" — cam list`)); return { text: camText(await setCam(s)) }; }
  if (w === 'set' || w === '지정') {
    const yaw = kvn(o, 'yaw'), pitch = kvn(o, 'pitch'), dist = kvn(o, 'dist'), width = kvn(o, 'width'), t = o.kv.t !== undefined ? xyz(o.kv.t, 't') : null;
    if (yaw == null && pitch == null && dist == null && width == null && !t) throw new Error(T('cam set t:x,y,z yaw:<도> pitch:<도> dist:mm | width:mm', 'cam set t:x,y,z yaw:<deg> pitch:<deg> dist:mm | width:mm'));
    let c = await fresh(); const dd = dist != null ? dist : width != null ? (width / aspect(c)) / (2 * Math.tan(c.fov / 2)) : null;
    c = await setCam({ t, dist: dd, yaw: yaw != null ? yaw * D2R : null, pitch: pitch != null ? pitch * D2R : null });
    return { text: camText(c) };
  }
  throw new Error(T('cam [state] | set … | save <이름> | load <이름> | list', 'cam [state] | set … | save <name> | load <name> | list'));
}, { read: true });

/* ── shot: 3D(또는 2D) 화면 그림을 파일로 — 보고서 그림을 AI 가 화면 캡처로 찍지 않게. 결과 보관함·결과 폴더(또는 내려받기)로 감 */
const shotCv = document.createElement('canvas'), shotG = shotCv.getContext('2d', { willReadFrequently: true });
const frames = n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const inked = c => { try { shotCv.width = 64; shotCv.height = 40; shotG.drawImage(c, 0, 0, 64, 40); const d = shotG.getImageData(0, 0, 64, 40).data; for (let i = 0; i < d.length; i += 28) if (d[i + 3] && d[i] + d[i + 1] + d[i + 2] > 24) return true; } catch (e) { } return false; };
let shotN = 0;
SW.defCommand('shot', '화면저장', '[이름.png|.jpg] [w:픽셀] [fit]', ['지금 3D(또는 도면) 화면을 그림 파일로 저장(보고서 그림용, 화면 캡처 대신): shot 처짐_등각.png w:1600 — 결과 보관함·결과 폴더로, 답에 파일·카메라 값', 'Save the current 3D (or drawing) view as an image file (for reports, instead of a screenshot): shot deflection_iso.png w:1600 — goes to the result store / results folder; replies with file and camera values'], async o => {
  const v = $('#view'); if (!v) throw new Error('#view');
  if (o.pos.some(s => /^fit$|^맞춤$/i.test(s))) { SW.cmd('FitAll'); await sleep(80); }
  let name = o.pos.find(s => /\.(png|jpe?g)$/i.test(s)) || `view_${++shotN}.png`; const jpg = /\.jpe?g$/i.test(name);
  const r = v.getBoundingClientRect(), maxW = kvn(o, 'w', 'w') || Math.round(r.width * Math.min(2, devicePixelRatio || 1));
  const k = maxW / r.width, W = Math.round(r.width * k), H = Math.round(r.height * k);
  const cvs = [...v.querySelectorAll('canvas')].filter(c => c.width && c.height && c.getBoundingClientRect().width > 40 && getComputedStyle(c).display !== 'none' && getComputedStyle(c).visibility !== 'hidden');
  let url = null;
  for (let i = 0; i < 40 && !url; i++) {
    // 겹 캔버스(해석 결과·사진 등 WebGL)는 그린 그 프레임에만 읽힘 → 다음 프레임에 다시 그리게 걸어 두고, 같은 프레임 안에서 옮겨 그림
    for (const f of [() => SWFem.apdl.redraw(), () => SWPhoto.redraw(), () => SWFlow.redraw()]) { try { f(); } catch (e) { } }
    await frames(1);
    if (cvs.some(inked) || i === 39) {
      shotCv.width = W; shotCv.height = H; shotG.fillStyle = getComputedStyle(v).backgroundColor || '#6f86b5'; shotG.fillRect(0, 0, W, H);
      for (const c of cvs) { const cr = c.getBoundingClientRect(); try { shotG.drawImage(c, (cr.left - r.left) * k, (cr.top - r.top) * k, cr.width * k, cr.height * k); } catch (e) { } }
      // 3D 위에 글로 붙은 이름표(해석 구속·하중 .fl)·색 막대(.fbar)도 그림에 옮김 — 트리·창은 넣지 않음
      const X = er => (er.left - r.left) * k, Y = er => (er.top - r.top) * k;
      const inView = er => er.width > 1 && er.height > 1 && er.left >= r.left - 2 && er.right <= r.right + 2 && er.top >= r.top - 2 && er.bottom <= r.bottom + 2;
      const shown = el => { for (let a = el; a && a !== v; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0 || a.hidden) return false; } return true; };
      const marks = [...v.querySelectorAll('.fl, .fbar, .fbar *, [data-shot]')].filter(el => !el.closest('#tree,.dlg,.menu') && shown(el));
      for (const el of marks) {
        const er = el.getBoundingClientRect(); if (!inView(er)) continue; const cs = getComputedStyle(el);
        const gi = cs.backgroundImage || '';
        if (/gradient/.test(gi)) { const cols = gi.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/gi) || []; if (cols.length > 1) { const vert = !/to (right|left)|90deg|270deg/.test(gi), up = /to top|0deg/.test(gi);
          const g = vert ? shotG.createLinearGradient(0, Y(er) + (up ? er.height * k : 0), 0, Y(er) + (up ? 0 : er.height * k)) : shotG.createLinearGradient(X(er), 0, X(er) + er.width * k, 0);
          cols.forEach((c, n) => { try { g.addColorStop(n / (cols.length - 1), c); } catch (e) { } }); shotG.fillStyle = g; shotG.fillRect(X(er), Y(er), er.width * k, er.height * k); } }
        else if (cs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) { shotG.fillStyle = cs.backgroundColor; shotG.fillRect(X(er), Y(er), er.width * k, er.height * k); }
        const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(); if (!own) continue;
        shotG.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`; shotG.textBaseline = 'middle'; shotG.fillStyle = cs.color || '#fff';
        if (/fbar/.test(el.className) || el.closest('.fbar')) { shotG.textAlign = 'center'; shotG.fillText(own, X(er) + er.width * k / 2, Y(er) + er.height * k / 2); shotG.textAlign = 'left'; }
        else shotG.fillText(own, X(er) + parseFloat(cs.paddingLeft || 0) * k, Y(er) + er.height * k / 2);
        // 이름표 안 작은 글(span)도 이어서
        let xx = X(er) + parseFloat(cs.paddingLeft || 0) * k + shotG.measureText(own).width + 3 * k;
        for (const sp of el.children) { const t = sp.textContent.trim(); if (!t) continue; const sc = getComputedStyle(sp); shotG.font = `${sc.fontWeight} ${parseFloat(sc.fontSize) * k}px ${sc.fontFamily}`; shotG.fillStyle = sc.color || '#fff'; shotG.fillText(t, xx, Y(er) + er.height * k / 2); xx += shotG.measureText(t).width + 3 * k; }
      }
      url = shotCv.toDataURL(jpg ? 'image/jpeg' : 'image/png', 0.9);
    } else if (i === 6 || i === 20) try { SW.send({ t: 'drag', dx: 0, dy: 0, buttons: 1, ts: performance.now() }); } catch (e) { }   // 엔진은 바뀔 때만 그림 → 한 번 그리게
  }
  const bin = atob(url.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  await SW.download(name, jpg ? 'image/jpeg' : 'image/png', u8);
  let e = null; try { e = window.SWOut && SWOut.find(name); } catch (x) { }
  const where = e && e.path ? e.path : T('결과 보관함 + 브라우저 내려받기 폴더', 'result store + browser Downloads');
  const head = T(`그림 ${name} ${W}×${H} px, ${Math.round(u8.length / 1024)} KB → ${where}`, `image ${name} ${W}×${H} px, ${Math.round(u8.length / 1024)} KB → ${where}`);
  if (!is3d()) return { text: head };
  return { text: camText(await fresh(), head) };
});

window.SWView = { view: cmdView, fit: cmdFit, cam: () => fresh().then(c => Object.assign({}, c)), text: () => fresh().then(c => camText(c)), set: o => setCam(o) };
})();
