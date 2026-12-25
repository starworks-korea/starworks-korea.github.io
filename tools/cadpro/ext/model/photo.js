/* 스타 CAD 크래프트 — 사진 깔고 따라 그리기 (Image Underlay, 12/25 대표님 "평면 놓고 사진 깔아 놓고 그림 그릴 수 있는 기능")
   · 기준 평면(XY·YZ·ZX)이나 그 평면에서 떨어진 자리(off)에 사진을 깔고, 옮기기·돌리기·크기·투명도·좌우 뒤집기.
   · 기준 맞추기: 사진 위 두 점 → 맞출 두 점(평면에 그려 둔 선 끝) = 옮기기·돌리기·크기를 한 번에. 길이 맞추기: 사진 위 두 점 + 실제 길이.
   · 3D 화면: 평면 위에 원근 그대로 그림(겹 캔버스, 모델 위에 비침). 스케치: 같은 평면 스케치의 바탕(격자 아래)에 깔려 그대로 따라 그림.
   · 좌표 = 그 평면 스케치의 H·V (XY: H=X V=Y · YZ: H=Y V=Z · ZX: H=Z V=X, CATIA 와 같음), off = 법선 방향(XY→Z, YZ→X, ZX→Y).
   · 사진은 서버로 보내지 않음: 이 컴퓨터의 브라우저 저장소(IndexedDB swphoto)에만, 내보내기는 .Photo_SW 파일(작업 폴더·내려받기).
   · 글 명령 photo(사진) — 화면을 보지 않고 다 됨. 메뉴 Tools > 사진 깔기...
   규칙(46번): eval·동적 import 없음. */
(() => {
'use strict';
if (!window.SW) return;
const en = () => !!(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (en() ? e : k);
const tell = m => { if (typeof window.say === 'function') say(m); };
const $q = s => document.querySelector(s);
const r3 = v => Math.round(v * 1000) / 1000;
const BASIS = { XY: { h: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] }, YZ: { h: [0, 1, 0], v: [0, 0, 1], n: [1, 0, 0] }, ZX: { h: [0, 0, 1], v: [1, 0, 0], n: [0, 1, 0] } };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const baseFrame = k => ({ o: [0, 0, 0], u: BASIS[k].h, v: BASIS[k].v, n: BASIS[k].n });
/* 만든 평면(Plane.1·Offset·GSD Plane): 엔진이 {t:'planes'} 에 nativePlanes([{id,name,o,n,u}]) 로 알려 줌 (V233.109). v = n × u (link.rs 평면 고르기와 같음) */
let PLANES = [], planesWait = [];
const mkFrame = q => { const n = unit(q.n), u = unit(q.u); return { o: q.o, n, u, v: cross(n, u) }; };
const isOrigin = nm => /^(xy|yz|zx) ?plane$/i.test(String(nm || ''));
window.nativePlanes = list => { PLANES = (Array.isArray(list) ? list : []).filter(q => q && q.o && q.n && q.u);
  let ch = false; P.forEach(p => { if (BASIS[p.plane]) return; const q = PLANES.find(x => x.id === p.pid) || PLANES.find(x => x.name === p.plane); if (q) { const f = mkFrame(q); if (JSON.stringify(f) !== JSON.stringify(p.fr) || p.plane !== q.name) { p.fr = f; p.plane = q.name; p.pid = q.id; ch = true; } } });
  const w = planesWait; planesWait = []; w.forEach(f => f()); if (ch) changed(); else if (PAN) panel(); };
const askPlanes = () => new Promise(ok => { planesWait.push(ok); try { SW.send({ t: 'planes' }); } catch (e) { } setTimeout(ok, 1500); });
const frameOf = p => BASIS[p.plane] ? baseFrame(p.plane) : (p.fr || null);
/* 지금 스케치의 자리: frame(열 우선 4×4, 스케치 → 문서)이 있으면 그것, 없으면 기준 평면 + z */
const skFrame = () => { const s = window.SWSketchNow && SWSketchNow(); if (!s) return null; const M = s.frame;
  if (Array.isArray(M) && M.length === 16) { const u = unit([M[0], M[1], M[2]]), v = unit([M[4], M[5], M[6]]); return { o: [M[12], M[13], M[14]], u, v, n: unit(cross(u, v)) }; }
  const B = BASIS[s.plane] || BASIS.XY, z = +s.z || 0; return { o: B.n.map(x => x * z), u: B.h, v: B.v, n: B.n }; };
/* 평면 이름 → {plane, pid, fr} (XY·YZ·ZX 는 기준, 그 밖은 엔진이 알려 준 평면 이름) */
const resolvePlane = nm => { const b = normPlane(nm); if (b && /^[xyz]{2}$/i.test(String(nm).replace(/[^a-z]/gi, ''))) return { plane: b };
  const q = PLANES.find(x => x.name.toLowerCase() === String(nm).toLowerCase()); if (q && !isOrigin(q.name)) return { plane: q.name, pid: q.id, fr: mkFrame(q) }; return null; };
/* 지금 스케치가 놓인 평면: 기준 평면이면 그 이름, 만든 평면이면 엔진 목록에서 같은 자리를 찾음, 못 찾으면 그 자리 그대로(Custom) */
const skPlane = () => { const s = inSk() && SWSketchNow(); if (!s) return { plane: 'XY' }; const sf = skFrame();
  if (!Array.isArray(s.frame) && !(+s.z)) return { plane: BASIS[s.plane] ? s.plane : 'XY' };
  const q = PLANES.find(x => !isOrigin(x.name) && Math.abs(dot(unit(x.n), sf.n)) > 0.9999 && Math.abs(dot(sub(x.o, sf.o), sf.n)) < 1e-3);
  if (q) { const f = mkFrame(q); return { plane: q.name, pid: q.id, fr: f }; }
  return { plane: 'Custom', fr: sf }; };
const planeNames = () => ['XY', 'YZ', 'ZX'].concat(PLANES.filter(q => !isOrigin(q.name)).map(q => q.name));
const normPlane = s => { const p = String(s || 'XY').toUpperCase().replace(/[^XYZ]/g, ''); return p === 'YX' ? 'XY' : p === 'ZY' ? 'YZ' : p === 'XZ' ? 'ZX' : BASIS[p] ? p : null; };

/* ── 사진 목록 ── {id,name,plane,off,cx,cy,w,rot,op,flip,show,iw,ih,url} (w = 가로 mm, 세로 = w·ih/iw) */
const P = []; let CUR = null; const IMG = new Map();
const cur = () => P.find(p => p.id === CUR) || P[P.length - 1] || null;
const hmm = p => p.w * p.ih / p.iw;
const pub = p => ({ id: p.id, name: p.name, plane: p.plane, frame: BASIS[p.plane] || !p.fr ? undefined : { o: p.fr.o.map(r3), n: p.fr.n.map(r3), u: p.fr.u.map(r3) }, off: r3(p.off), cx: r3(p.cx), cy: r3(p.cy), w: r3(p.w), h: r3(hmm(p)), rot: r3(p.rot), op: p.op, flip: !!p.flip, show: !!p.show, px: [p.iw, p.ih], current: p.id === (cur() || {}).id });
const imgOf = p => { let i = IMG.get(p.id); if (!i) { i = new Image(); i.onload = () => redraw(); i.src = p.url; IMG.set(p.id, i); } return i.complete && i.naturalWidth ? i : null; };

/* ── 저장: 이 컴퓨터 브라우저 안(IndexedDB) ── */
const idb = (mode, fn) => new Promise((ok, no) => { let r; try { r = indexedDB.open('swphoto', 1); } catch (e) { return no(e); } r.onupgradeneeded = () => r.result.createObjectStore('p');
  r.onerror = () => no(r.error); r.onsuccess = () => { try { const tx = r.result.transaction('p', mode); const q = fn(tx.objectStore('p')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); } catch (e) { no(e); } }; });
let saveT = 0;
const persist = () => { clearTimeout(saveT); saveT = setTimeout(() => { idb('readwrite', s => s.put({ list: P.map(p => Object.assign({}, p)), cur: CUR }, 'all')).catch(e => console.warn('swphoto', e)); }, 250); };
const loaded = idb('readonly', s => s.get('all')).then(v => { if (v && Array.isArray(v.list)) { v.list.forEach(p => { if (p && p.url) P.push(p); }); CUR = v.cur || null; redraw(); panel(); } }).catch(() => {});

const changed = () => { persist(); redraw(); panel(); };
let NID = 1; const newId = () => { let id; do id = 'Photo.' + NID++; while (P.some(p => p.id === id)); return id; };

/* 그림 파일 → dataURL·크기 */
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' };
const toUrl = (name, u8) => new Promise((ok, no) => { const ext = String(name).split('.').pop().toLowerCase(); const m = MIME[ext]; if (!m) return no(new Error(T('그림 파일이 아닙니다 (png·jpg·webp·gif·bmp·svg)', 'not an image (png, jpg, webp, gif, bmp, svg)')));
  const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => no(fr.error); fr.readAsDataURL(new Blob([u8], { type: m })); });
const sizeOf = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok([i.naturalWidth || 1, i.naturalHeight || 1, i]); i.onerror = () => no(new Error(T('그림을 읽지 못했습니다', 'could not decode the image'))); i.src = url; });
async function add(name, u8, o) {
  o = o || {}; const url = await toUrl(name, u8); const [iw, ih, im] = await sizeOf(url);
  const pl = o.pl || resolvePlane(o.plane || 'XY') || { plane: 'XY' }, plane = pl.plane, w = o.w > 0 ? +o.w : o.h > 0 ? o.h * iw / ih : 200;
  const p = { id: newId(), name: String(name).split(/[\\/]/).pop(), plane, pid: pl.pid, fr: pl.fr, off: +o.off || 0, cx: +o.cx || 0, cy: +o.cy || 0, w, rot: +o.rot || 0, op: o.op != null ? Math.max(0.05, Math.min(1, +o.op)) : 0.6, flip: !!o.flip, show: true, iw, ih, url };
  IMG.set(p.id, im); P.push(p); CUR = p.id; changed(); return p;
}
async function addFromFolder(file, o) {
  if (!window.SWCode || !SWCode.readBytes) throw new Error(T('작업 폴더가 연결되어 있지 않습니다 (workdir pick)', 'no work folder connected (workdir pick)'));
  const r = await SWCode.readBytes(file); if (!r) throw new Error(T('작업 폴더에 없습니다: ', 'not in the work folder: ') + file);
  return add(file, r.bytes, o);
}

/* ── 평면 좌표 ↔ 사진 픽셀 ── */
const toPlane = (p, u, v) => { const k = p.w / p.iw, a = p.rot * Math.PI / 180, x = (u - p.iw / 2) * k * (p.flip ? -1 : 1), y = -(v - p.ih / 2) * k;
  return [p.cx + x * Math.cos(a) - y * Math.sin(a), p.cy + x * Math.sin(a) + y * Math.cos(a)]; };
const inside = (p, q) => { const a = -p.rot * Math.PI / 180, dx = q[0] - p.cx, dy = q[1] - p.cy, x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a); return Math.abs(x) <= p.w / 2 && Math.abs(y) <= hmm(p) / 2; };
const world = (p, h, v) => { const F = frameOf(p); if (!F) return null; return [0, 1, 2].map(i => F.o[i] + F.n[i] * p.off + F.u[i] * h + F.v[i] * v); };
/* 사진 평면 H,V ↔ 지금 스케치 x,y (두 평면이 나란할 때) */
const toSk = (p, q, sf) => { const w = world(p, q[0], q[1]); if (!w || !sf) return null; const d = sub(w, sf.o); return [dot(d, sf.u), dot(d, sf.v)]; };
const fromSk = (p, q, sf) => { const F = frameOf(p); if (!F || !sf) return null; const w = [0, 1, 2].map(i => sf.o[i] + sf.u[i] * q[0] + sf.v[i] * q[1]), d = sub(w, F.o); return [dot(d, F.u), dot(d, F.v)]; };
const parallel = (p, sf) => { const F = frameOf(p); return !!(F && sf && Math.abs(dot(F.n, sf.n)) > 0.9999); };

/* 두 점 → 두 점 (닮음 변환: 옮기기·돌리기·크기) — 사진의 a,b 가 a2,b2 로 */
function match(p, a, b, a2, b2) {
  const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [b2[0] - a2[0], b2[1] - a2[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
  if (l1 < 1e-9 || l2 < 1e-9) throw new Error(T('두 점이 너무 가깝습니다', 'the two points are too close'));
  const k = l2 / l1, th = Math.atan2(d2[1], d2[0]) - Math.atan2(d1[1], d1[0]), c = Math.cos(th), s = Math.sin(th);
  const m = q => { const x = (q[0] - a[0]) * k, y = (q[1] - a[1]) * k; return [a2[0] + x * c - y * s, a2[1] + x * s + y * c]; };
  const nc = m([p.cx, p.cy]); p.cx = nc[0]; p.cy = nc[1]; p.w *= k; p.rot = ((p.rot + th * 180 / Math.PI) % 360 + 540) % 360 - 180; return { k, rot: th * 180 / Math.PI };
}
/* 길이 맞추기: 사진 위 a,b 사이가 len 이 되게 a 를 중심으로 키움 */
function calib(p, a, b, len) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-9) throw new Error(T('두 점이 너무 가깝습니다', 'the two points are too close'));
  if (!(len > 0)) throw new Error(T('실제 길이(mm)를 주세요: len:100', 'give the real length: len:100'));
  const k = len / l; p.cx = a[0] + (p.cx - a[0]) * k; p.cy = a[1] + (p.cy - a[1]) * k; p.w *= k; return k;
}
const scaleAt = (p, q, k) => { p.cx = q[0] + (p.cx - q[0]) * k; p.cy = q[1] + (p.cy - q[1]) * k; p.w *= k; };
const rotAt = (p, q, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = p.cx - q[0], y = p.cy - q[1]; p.cx = q[0] + x * c - y * s; p.cy = q[1] + x * s + y * c; p.rot += deg; };

/* ── 그리기: 스케치 (sketch.js draw2d 가 바탕을 칠한 뒤 부름) ── */
const inSk = () => !!(window.SWSketchNow && SWSketchNow() && SW.state && (SW.state() || {}).wb === 'sk' && !window.SWSketchHost);
function drawSketch(g, v) {
  const sf = skFrame(); if (!v || !sf) return;
  const S = q => q && [v.X(q[0]), v.Y(q[1])];
  P.forEach(p => { if (!p.show || !parallel(p, sf)) return; const im = imgOf(p); if (!im) return;
    const c0 = S(toSk(p, toPlane(p, 0, 0), sf)), c1 = S(toSk(p, toPlane(p, p.iw, 0), sf)), c3 = S(toSk(p, toPlane(p, 0, p.ih), sf)); if (!c0 || !c1 || !c3) return;
    g.save(); g.globalAlpha = p.op; g.transform((c1[0] - c0[0]) / p.iw, (c1[1] - c0[1]) / p.iw, (c3[0] - c0[0]) / p.ih, (c3[1] - c0[1]) / p.ih, c0[0], c0[1]); g.drawImage(im, 0, 0); g.restore();
    if (p.id === (cur() || {}).id && MODE) { g.save(); g.strokeStyle = '#ff9838'; g.setLineDash([6, 4]); g.lineWidth = 1.2; const c = [[0, 0], [p.iw, 0], [p.iw, p.ih], [0, p.ih]].map(q => S(toSk(p, toPlane(p, q[0], q[1]), sf))); g.beginPath(); c.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.stroke(); g.restore(); }
  });
  const pk = PICK && P.find(x => x.id === PICK.id); if (pk && parallel(pk, sf)) drawMarks(g, q => S(toSk(pk, q, sf)));
}
function drawMarks(g, scr) {
  if (!PICK || !PICK.pts.length) return;
  g.save(); PICK.pts.forEach((q, i) => { const s = scr(q); if (!s) return; g.fillStyle = i < 2 ? '#ff9838' : '#3dff7a'; g.fillRect(s[0] - 4, s[1] - 4, 8, 8); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(['A', 'B', "A'", "B'"][i], s[0] + 6, s[1] - 6); });
  if (PICK.pts.length >= 2) { const a = scr(PICK.pts[0]), b = scr(PICK.pts[1]); if (a && b) { g.strokeStyle = '#ff9838'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } }
  g.restore();
}

/* ── 그리기: 3D (엔진이 nativeCamFull 로 카메라를 알려 줌, measure.js·subd.js 와 같은 투영) ── */
let CAM = null;
(() => { const prev = window.nativeCamFull; const fn = c => { if (c && isFinite(c.dist)) { CAM = c; draw3d(); } if (prev) try { prev(c); } catch (e) { console.warn(e); } }; window.nativeCamFull = fn; })();
const basis = () => { const { t, yaw, pitch, dist, fov } = CAM, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], u0 = [-sp * cy, -sp * sy, cp], f = [-cp * cy, -cp * sy, -sp];
  const s = [f[1] * u0[2] - f[2] * u0[1], f[2] * u0[0] - f[0] * u0[2], f[0] * u0[1] - f[1] * u0[0]], u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
  return { eye, f, s, u, fov }; };
const viewBox = () => ($q('#view') || document.body).getBoundingClientRect();
const proj = q => { if (!CAM) return null; const { eye, f, s, u, fov } = basis(), r = viewBox(); const d = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]];
  const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (z <= 1e-6) return null; const th = Math.tan(fov / 2), asp = r.width / Math.max(1, r.height);
  const x = (d[0] * s[0] + d[1] * s[1] + d[2] * s[2]) / (z * th * asp), y = (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * th); return [(x * 0.5 + 0.5) * r.width, (0.5 - y * 0.5) * r.height]; };
/* 화면 자리 → 그 사진 평면 위 H·V (마우스로 옮기기·찍기) */
const rayPlane = (p, sx, sy) => { if (!CAM) return null; const { eye, f, s, u, fov } = basis(), r = viewBox(), th = Math.tan(fov / 2), asp = r.width / Math.max(1, r.height);
  const nx = (sx / r.width) * 2 - 1, ny = 1 - (sy / r.height) * 2, d = [0, 1, 2].map(i => f[i] + s[i] * nx * th * asp + u[i] * ny * th), F = frameOf(p); if (!F) return null;
  const o = F.o.map((x, i) => x + F.n[i] * p.off), dn = dot(d, F.n); if (Math.abs(dn) < 1e-9) return null; const tt = dot(sub(o, eye), F.n) / dn; if (tt <= 0) return null;
  const w = [0, 1, 2].map(i => eye[i] + d[i] * tt), q = sub(w, F.o); return [dot(q, F.u), dot(q, F.v)]; };
let OV = null;
const ovOn = () => { if (OV && OV.isConnected) return; const view = $q('#view'); if (!view) return; OV = document.createElement('canvas'); OV.id = 'swphoto-ov';
  OV.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2'; const tree = $q('#tree'); view.insertBefore(OV, tree && tree.parentElement === view ? tree : null);
  try { SW.send({ t: 'robot', op: 'cam' }); } catch (e) {} };
const ovOff = () => { if (OV) { OV.remove(); OV = null; } };
/* 한 삼각형: 그림 좌표 t0..t2 → 화면 s0..s2 (어파인), 원근은 칸을 잘게 나눠 맞춤 */
function tri(g, im, s0, s1, s2, t0, t1, t2) {
  const den = (t1[0] - t0[0]) * (t2[1] - t0[1]) - (t2[0] - t0[0]) * (t1[1] - t0[1]); if (Math.abs(den) < 1e-12) return;
  const cx = (s0[0] + s1[0] + s2[0]) / 3, cy = (s0[1] + s1[1] + s2[1]) / 3, grow = q => { const dx = q[0] - cx, dy = q[1] - cy, l = Math.hypot(dx, dy) || 1; return [q[0] + dx / l * 1.6, q[1] + dy / l * 1.6]; };   // 칸 사이 틈 메움
  const a = grow(s0), b = grow(s1), c = grow(s2);
  const m11 = ((s1[0] - s0[0]) * (t2[1] - t0[1]) - (s2[0] - s0[0]) * (t1[1] - t0[1])) / den, m12 = ((s2[0] - s0[0]) * (t1[0] - t0[0]) - (s1[0] - s0[0]) * (t2[0] - t0[0])) / den;
  const m21 = ((s1[1] - s0[1]) * (t2[1] - t0[1]) - (s2[1] - s0[1]) * (t1[1] - t0[1])) / den, m22 = ((s2[1] - s0[1]) * (t1[0] - t0[0]) - (s1[1] - s0[1]) * (t2[0] - t0[0])) / den;
  g.save(); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.clip();
  g.transform(m11, m21, m12, m22, s0[0] - m11 * t0[0] - m12 * t0[1], s0[1] - m21 * t0[0] - m22 * t0[1]); g.drawImage(im, 0, 0); g.restore();
}
const NCELL = 10; let LAY = null;
function draw3d() {
  const vis = P.filter(p => p.show);
  if (inSk() || !vis.length || !CAM) { ovOff(); return; }
  ovOn(); if (!OV) return; const dpr = devicePixelRatio || 1, r = OV.getBoundingClientRect();
  if (OV.width !== Math.round(r.width * dpr) || OV.height !== Math.round(r.height * dpr)) { OV.width = Math.round(r.width * dpr); OV.height = Math.round(r.height * dpr); }
  const g = OV.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
  vis.forEach(p => { const im = imgOf(p); if (!im) return;
    // 칸을 비치게 바로 그리면 겹친 가장자리가 두 번 칠해져 격자무늬가 생김 → 따로 불투명하게 그린 뒤 한 번에 비치게 얹음
    if (!LAY) LAY = document.createElement('canvas'); if (LAY.width !== OV.width || LAY.height !== OV.height) { LAY.width = OV.width; LAY.height = OV.height; }
    const lg = LAY.getContext('2d'); lg.setTransform(dpr, 0, 0, dpr, 0, 0); lg.clearRect(0, 0, r.width, r.height);
    const G = []; for (let j = 0; j <= NCELL; j++) { G.push([]); for (let i = 0; i <= NCELL; i++) { const u = p.iw * i / NCELL, v = p.ih * j / NCELL, q = toPlane(p, u, v), w = world(p, q[0], q[1]); G[j].push({ t: [u, v], s: w && proj(w) }); } }
    for (let j = 0; j < NCELL; j++) for (let i = 0; i < NCELL; i++) { const A = G[j][i], B = G[j][i + 1], C = G[j + 1][i + 1], D = G[j + 1][i]; if (!A.s || !B.s || !C.s || !D.s) continue;
      tri(lg, im, A.s, B.s, C.s, A.t, B.t, C.t); tri(lg, im, A.s, C.s, D.s, A.t, C.t, D.t); }
    lg.setTransform(1, 0, 0, 1, 0, 0); lg.drawImage(LAY, 0, 0);   // 조각 꼭짓점에 남는 옅은 점을 메움
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = p.op; g.drawImage(LAY, 0, 0); g.restore();
    if (p.id === (cur() || {}).id && MODE) { const c = [[0, 0], [p.iw, 0], [p.iw, p.ih], [0, p.ih]].map(q => { const h = toPlane(p, q[0], q[1]), w = world(p, h[0], h[1]); return w && proj(w); });
      if (c.every(Boolean)) { g.strokeStyle = '#ff9838'; g.setLineDash([6, 4]); g.beginPath(); c.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.stroke(); g.setLineDash([]); } }
  });
  const p = PICK && P.find(x => x.id === PICK.id); if (p) drawMarks(g, q => { const w = world(p, q[0], q[1]); return w && proj(w); });
}
function redraw() { if (inSk()) { if (typeof window.draw2d === 'function') window.draw2d(); } draw3d(); }
if (SW.onState) SW.onState(() => draw3d());
// 만든 평면을 고치면 자리가 바뀌므로, 그런 평면에 깔린 사진이 있으면 상태가 바뀐 뒤 0.4초에 한 번 평면 자리를 다시 물음(마지막 바뀜도 놓치지 않게)
let planesT = 0;
if (SW.onState) SW.onState(() => { if (planesT || !P.some(p => p.show && !BASIS[p.plane] && p.pid != null)) return; planesT = setTimeout(() => { planesT = 0; try { SW.send({ t: 'planes' }); } catch (e) { } }, 400); });

/* ── 마우스: 옮기기(edit) · 두 점 찍기(pick) ── */
let MODE = null;          // 'edit' | 'pick'
let PICK = null;          // {id, kind:'match'|'calib', len, pts:[]}
const cvEl = () => $q('#cv');
const evPlane = (p, e, snap) => { const c = cvEl(); if (!c) return null; const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (inSk()) { const v = window.skView && skView(), sf = skFrame(); if (!v || !v.s || !parallel(p, sf)) return null; let q = [(x - v.ox) / v.s, -(y - v.oy) / v.s]; if (snap) q = snapSk(q); return fromSk(p, q, sf); }
  const rv = viewBox(); return rayPlane(p, e.clientX - rv.left, e.clientY - rv.top); };
const snapSk = q => { const s = window.SWSketchNow && SWSketchNow(), v = window.skView && skView(); if (!inSk() || !s || !v) return q; let best = null, bd = 13 / v.s;
  (s.pts || []).forEach(pt => { const d = Math.hypot(pt.p[0] - q[0], pt.p[1] - q[1]); if (d < bd) { bd = d; best = [pt.p[0], pt.p[1]]; } }); return best || q; };
let drag = null;
const own = e => e.target === cvEl() && MODE && e.button === 0 && !e.ctrlKey && !e.metaKey;
addEventListener('pointerdown', e => {
  if (!own(e)) return; const p = MODE === 'pick' ? P.find(x => x.id === PICK.id) : cur(); if (!p) return; const q = evPlane(p, e, MODE === 'pick' && PICK.pts.length >= 2); if (!q) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (MODE === 'pick') { PICK.pts.push(q); const need = PICK.kind === 'match' ? 4 : 2;
    if (PICK.pts.length < need) { tell(pickTip()); redraw(); return; }
    try { if (PICK.kind === 'match') { const r = match(p, ...PICK.pts); tell(T(`기준 맞춤: 배율 ×${r.k.toFixed(4)}, 회전 ${r.rot.toFixed(2)}°`, `Matched: scale ×${r.k.toFixed(4)}, rotate ${r.rot.toFixed(2)}°`)); }
      else { const k = calib(p, PICK.pts[0], PICK.pts[1], PICK.len); tell(T(`길이 맞춤: 배율 ×${k.toFixed(4)} — 사진 가로 ${r3(p.w)} mm`, `Length set: scale ×${k.toFixed(4)} — photo width ${r3(p.w)} mm`)); } }
    catch (x) { tell(x.message); }
    PICK = null; MODE = null; changed(); return; }
  // 옮기기: 끌기 = 이동, Shift+끌기 = 가운데 중심 회전
  CUR = p.id; drag = { p, q, rot: e.shiftKey, a0: Math.atan2(q[1] - p.cy, q[0] - p.cx) }; try { cvEl().setPointerCapture(e.pointerId); } catch (x) {}
}, true);
addEventListener('pointermove', e => { if (!drag || e.target !== cvEl()) return; e.stopImmediatePropagation(); const p = drag.p, q = evPlane(p, e); if (!q) return;
  if (drag.rot) { const a = Math.atan2(q[1] - p.cy, q[0] - p.cx); p.rot += (a - drag.a0) * 180 / Math.PI; drag.a0 = a; } else { p.cx += q[0] - drag.q[0]; p.cy += q[1] - drag.q[1]; drag.q = q; }
  redraw(); panel(); }, true);
addEventListener('pointerup', e => { if (!drag) return; e.stopImmediatePropagation(); drag = null; changed(); }, true);
addEventListener('pointercancel', () => { if (drag) { drag = null; changed(); } }, true);
addEventListener('wheel', e => { if (MODE !== 'edit' || e.target !== cvEl() || !e.altKey) return; const p = cur(); if (!p) return; const q = evPlane(p, e); if (!q) return;   // Alt+휠 = 마우스 자리 중심 크기
  e.stopImmediatePropagation(); e.preventDefault(); scaleAt(p, q, e.deltaY < 0 ? 1.02 : 1 / 1.02); changed(); }, { capture: true, passive: false });
const stopMode = () => { MODE = null; PICK = null; drag = null; tell(T('사진: 마우스 모드 끝', 'Photo: mouse mode off')); redraw(); panel(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && MODE) stopMode(); }, true);   // 스케치 안에서는 sketch.js 의 Esc 처리가 먼저 SWPhoto.stopMode 를 부름
const pickTip = () => { const n = PICK.pts.length; if (PICK.kind === 'calib') return T(n ? '사진 위 둘째 점(B)을 찍으세요' : `길이 맞추기: 사진 위 길이를 아는 두 점 중 첫 점(A)을 찍으세요 — 실제 길이 ${PICK.len} mm`, n ? 'Click the second point B on the photo' : `Set length: click point A on the photo (real length ${PICK.len} mm)`);
  return T(['기준 맞추기: 사진 위 첫 점(A)을 찍으세요', '사진 위 둘째 점(B)을 찍으세요', "맞출 자리 A' 를 찍으세요 (스케치 점에 붙음)", "맞출 자리 B' 를 찍으세요"][n], ['Match: click photo point A', 'Click photo point B', "Click target A' (snaps to sketch points)", "Click target B'"][n]); };
const startPick = (kind, len) => { const p = cur(); if (!p) throw new Error(T('깔린 사진이 없습니다 — photo add', 'no photo — photo add')); MODE = 'pick'; PICK = { id: p.id, kind, len: +len || 0, pts: [] }; tell(pickTip()); redraw(); panel(); };

/* ── 창 (Tools > 사진 깔기...) ── */
let PAN = null;
function panel(force) {
  if (!PAN && !force) return;
  if (!PAN) { PAN = document.createElement('div'); PAN.id = 'swphoto-pan';
    PAN.style.cssText = 'position:fixed;right:150px;top:90px;z-index:60;background:#f4f6fa;color:#111;border:1px solid #8a97ad;border-radius:6px;box-shadow:0 4px 18px rgba(0,0,0,.3);font:12px sans-serif;width:290px;padding:8px';
    document.body.append(PAN); }
  const p = cur(), F = (k, lab, v, st) => `<label style="display:flex;align-items:center;gap:4px;margin:2px 0"><span style="width:92px">${lab}</span><input data-k="${k}" type="number" step="${st || 'any'}" value="${v}" style="width:120px"></label>`;
  const list = P.map(x => `<option value="${x.id}"${p && x.id === p.id ? ' selected' : ''}>${x.id} — ${String(x.name).replace(/[<&"]/g, '')}</option>`).join('');
  PAN.innerHTML = `<div style="display:flex;justify-content:space-between;font-weight:bold;margin-bottom:4px"><span>${T('사진 깔기 (Image Underlay)', 'Image Underlay')}</span><button data-a="close">×</button></div>
    <div style="display:flex;gap:4px;margin-bottom:4px"><button data-a="add">${T('사진 넣기...', 'Add photo...')}</button>${p ? `<button data-a="del">${T('지우기', 'Delete')}</button>` : ''}</div>
    ${P.length ? `<select data-a="cur" style="width:100%;margin-bottom:4px">${list}</select>` : `<div style="color:#555">${T('아직 깔린 사진이 없습니다', 'No photo yet')}</div>`}
    ${p ? `<label style="display:flex;gap:4px;margin:2px 0"><span style="width:92px">${T('평면', 'Plane')}</span><select data-k="plane">${planeNames().concat(planeNames().includes(p.plane) ? [] : [p.plane]).map(n => `<option${n === p.plane ? ' selected' : ''}>${String(n).replace(/[<&]/g, '')}</option>`).join('')}</select></label>
      ${F('off', T('평면 거리 mm', 'Offset mm'), r3(p.off))}${F('cx', T('가운데 H mm', 'Center H mm'), r3(p.cx))}${F('cy', T('가운데 V mm', 'Center V mm'), r3(p.cy))}
      ${F('w', T('가로 mm', 'Width mm'), r3(p.w))}${F('h', T('세로 mm', 'Height mm'), r3(hmm(p)))}${F('rot', T('회전 °', 'Rotate °'), r3(p.rot))}${F('op', T('투명도 0~1', 'Opacity 0-1'), p.op, 0.05)}
      <label style="display:flex;gap:8px;margin:2px 0"><span><input type="checkbox" data-k="show"${p.show ? ' checked' : ''}> ${T('보이기', 'Show')}</span><span><input type="checkbox" data-k="flip"${p.flip ? ' checked' : ''}> ${T('좌우 뒤집기', 'Mirror')}</span></label>
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px"><button data-a="edit"${MODE === 'edit' ? ' style="background:#ffd08a"' : ''}>${T('마우스로 옮기기', 'Move with mouse')}</button><button data-a="match">${T('두 점 기준 맞추기', 'Match 2 points')}</button></div>
      <div style="display:flex;gap:4px;margin-top:4px;align-items:center"><button data-a="calib">${T('길이 맞추기', 'Set length')}</button><input data-a="len" type="number" value="${PAN.dataset.len || 100}" style="width:70px"> mm</div>
      <div style="color:#555;margin-top:4px;line-height:1.35">${T('옮기기: 끌기 = 이동, Shift+끌기 = 회전, Alt+휠 = 크기, Esc = 끝. 맞추기: 사진 위 A·B → 맞출 자리 A\'·B\'(스케치 점에 붙음). 같은 평면 스케치에 바탕으로 깔림', "Move: drag = move, Shift+drag = rotate, Alt+wheel = scale, Esc = done. Match: photo A, B → targets A', B' (snap to sketch points). Shows under sketches on the same plane")}</div>` : ''}`;
  PAN.querySelectorAll('input[data-k],select[data-k]').forEach(i => i.onchange = () => { const q = cur(); if (!q) return; const k = i.dataset.k;
    if (k === 'show' || k === 'flip') q[k] = i.checked; else if (k === 'plane') { const pl = resolvePlane(i.value); if (pl) { q.plane = pl.plane; q.pid = pl.pid; q.fr = pl.fr; } } else { const v = +i.value; if (!isFinite(v)) return; if (k === 'h') { if (v > 0) q.w = v * q.iw / q.ih; } else if (k === 'w') { if (v > 0) q.w = v; } else if (k === 'op') q.op = Math.max(0.05, Math.min(1, v)); else q[k] = v; }
    changed(); });
  PAN.querySelectorAll('[data-a]').forEach(b => { const a = b.dataset.a;
    if (a === 'cur') b.onchange = () => { CUR = b.value; changed(); };
    else if (a === 'len') b.onchange = () => { PAN.dataset.len = b.value; };
    else b.onclick = async () => { try {
      if (a === 'close') { PAN.remove(); PAN = null; if (MODE) { MODE = null; PICK = null; redraw(); } return; }
      if (a === 'add') { const f = await SW.pickFile('.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg'); if (f) { await askPlanes(); const q = await add(f.name, f.u8, { pl: skPlane() }); tell(T(`사진 깔기: ${q.id} (${q.plane}, 가로 ${r3(q.w)} mm)`, `Photo: ${q.id} (${q.plane}, width ${r3(q.w)} mm)`)); } return; }
      if (a === 'del') { const q = cur(); if (q) { P.splice(P.indexOf(q), 1); IMG.delete(q.id); CUR = null; changed(); } return; }
      if (a === 'edit') { MODE = MODE === 'edit' ? null : 'edit'; PICK = null; tell(MODE ? T('사진 옮기기: 끌기 = 이동, Shift+끌기 = 회전, Alt+휠 = 크기, Esc = 끝', 'Move photo: drag, Shift+drag rotate, Alt+wheel scale, Esc done') : T('사진 옮기기 끝', 'Move off')); redraw(); panel(); return; }
      if (a === 'match') return startPick('match');
      if (a === 'calib') return startPick('calib', +PAN.querySelector('[data-a="len"]').value);
    } catch (x) { tell(x.message); } }; });
}
const mi0 = window.menuItems;
if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); if (n !== 'Tools' || !Array.isArray(it)) return it;
  const i = it.findIndex(x => x && x.sep); const row = { label: T('사진 깔기...', 'Image Underlay...'), en: 'Image Underlay...', fn: () => panel(true) };
  return i >= 0 ? it.slice(0, i + 1).concat([row], it.slice(i + 1)) : it.concat([row]); };

/* ── 글 명령 photo ── */
const pt = s => { const m = String(s || '').split(/[,;]/).map(Number); if (m.length !== 2 || !m.every(isFinite)) throw new Error(T('점은 h,v 로 적습니다 (예 10,20): ', 'points are h,v (e.g. 10,20): ') + s); return m; };
const pickP = o => { const id = o.kv.id || o.kv.photo; if (id) { const p = P.find(x => x.id.toLowerCase() === String(id).toLowerCase() || x.id.toLowerCase() === 'photo.' + String(id).toLowerCase() || x.name === id); if (!p) throw new Error(T('그런 사진이 없습니다: ', 'no such photo: ') + id); CUR = p.id; return p; }
  const p = cur(); if (!p) throw new Error(T('깔린 사진이 없습니다 — photo add', 'no photo — photo add')); return p; };
const SETK = ['plane', 'off', 'cx', 'cy', 'w', 'h', 'rot', 'op', 'flip', 'show', 'dx', 'dy', 'drot', 'k', 'name'];
function applySet(p, kv) {
  const bad = Object.keys(kv).filter(k => !SETK.includes(k) && k !== 'id' && k !== 'photo'); if (bad.length) throw new Error(T('모르는 값 이름: ', 'unknown key: ') + bad.join(', ') + ' (' + SETK.join(' ') + ')');
  const n = k => { const v = +kv[k]; if (!isFinite(v)) throw new Error(k + T(': 숫자가 아닙니다', ': not a number')); return v; };
  if (kv.plane != null) { const pl = resolvePlane(kv.plane); if (!pl) throw new Error(T('그런 평면이 없습니다: ', 'no such plane: ') + kv.plane + ' (' + planeNames().join(' | ') + ')'); p.plane = pl.plane; p.pid = pl.pid; p.fr = pl.fr; }
  ['off', 'cx', 'cy', 'rot'].forEach(k => { if (kv[k] != null) p[k] = n(k); });
  if (kv.w != null) { if (!(n('w') > 0)) throw new Error('w > 0'); p.w = n('w'); } if (kv.h != null) { if (!(n('h') > 0)) throw new Error('h > 0'); p.w = n('h') * p.iw / p.ih; }
  if (kv.op != null) p.op = Math.max(0.05, Math.min(1, n('op')));
  ['flip', 'show'].forEach(k => { if (kv[k] != null) p[k] = !/^(0|false|no|off)$/i.test(kv[k]); });
  if (kv.dx != null) p.cx += n('dx'); if (kv.dy != null) p.cy += n('dy');
  if (kv.drot != null) rotAt(p, [p.cx, p.cy], n('drot')); if (kv.k != null) { if (!(n('k') > 0)) throw new Error('k > 0'); scaleAt(p, [p.cx, p.cy], n('k')); }
  if (kv.name != null) p.name = String(kv.name);
}
const js = v => ({ text: JSON.stringify(v, null, 1).replace(/=/g, ':') });
if (SW.defCommand) SW.defCommand('photo', '사진', 'list | add [file:<작업폴더 그림>] [plane:XY|YZ|ZX] [w:] [h:] [off:] [cx: cy:] [rot:] [op:] | set [id:] <값…> | match ax,ay bx,by tx1,ty1 tx2,ty2 | calib ax,ay bx,by len:<mm> | pick match|calib [len:] | edit | show|hide|del [id:] | save [이름] | load',
  ['평면에 사진 깔고 따라 그리기: 기준 평면(XY·YZ·ZX)·떨어진 자리(off)에 사진을 깔고 옮기기·돌리기·크기·투명도, 두 점 기준 맞추기(사진 A,B → 그려 둔 선 끝 A\',B\')·길이 맞추기. 좌표는 그 평면 스케치의 H,V mm. 사진은 이 컴퓨터 안에만',
    "Image underlay for tracing: put a photo on XY/YZ/ZX (or offset), move/rotate/scale/opacity, match two photo points to two target points, or set a known length. Coordinates are that plane's sketch H,V in mm. Photos stay on this computer"], async o => {
  await loaded;
  const sub = String(o.pos[0] || 'list').toLowerCase(), rest = o.pos.slice(1);
  if (sub === 'list' || sub === '목록') return js({ photos: P.map(pub), mode: MODE });
  if (sub === 'planes' || sub === '평면') { await askPlanes(); return js({ planes: planeNames(), frames: PLANES.filter(q => !isOrigin(q.name)).map(q => ({ name: q.name, o: q.o.map(r3), n: q.n.map(r3), u: q.u.map(r3) })) }); }
  if (sub === 'add' || sub === '넣기') {
    await askPlanes(); const pl = o.kv.plane != null ? resolvePlane(o.kv.plane) : skPlane();
    if (!pl) throw new Error(T('그런 평면이 없습니다: ', 'no such plane: ') + o.kv.plane + ' (' + planeNames().join(' | ') + ')');
    const opt = { pl, w: +o.kv.w || 0, h: +o.kv.h || 0, off: o.kv.off, cx: o.kv.cx, cy: o.kv.cy, rot: o.kv.rot, op: o.kv.op, flip: o.kv.flip && !/^(0|false|no|off)$/i.test(o.kv.flip) };
    const file = o.kv.file || rest[0]; let p;
    if (file) p = await addFromFolder(file, opt);
    else { const f = await SW.pickFile('.png,.jpg,.jpeg,.webp,.gif,.bmp,.svg'); if (!f) throw new Error(T('파일을 고르지 않았습니다', 'no file chosen')); p = await add(f.name, f.u8, opt); }
    return js(pub(p));
  }
  if (sub === 'set' || sub === '값') { const p = pickP(o); if (o.kv.plane != null) await askPlanes(); applySet(p, o.kv); changed(); return js(pub(p)); }
  if (sub === 'match' || sub === '맞추기') { const p = pickP(o); const q = (o.kv.to ? rest.concat(String(o.kv.to).split(/\s+/)) : rest).filter(Boolean); if (q.length !== 4) throw new Error('photo match ax,ay bx,by tx1,ty1 tx2,ty2');
    const r = match(p, ...q.map(pt)); changed(); return js(Object.assign(pub(p), { scale: r3(r.k), turned: r3(r.rot) })); }
  if (sub === 'calib' || sub === '길이') { const p = pickP(o); if (rest.length !== 2) throw new Error('photo calib ax,ay bx,by len:<mm>'); const k = calib(p, pt(rest[0]), pt(rest[1]), +o.kv.len); changed(); return js(Object.assign(pub(p), { scale: r3(k) })); }
  if (sub === 'pick' || sub === '찍기') { pickP(o); const k = String(rest[0] || 'match').toLowerCase(); startPick(k === 'calib' || k === 'len' ? 'calib' : 'match', o.kv.len); if (PICK.kind === 'calib' && !(PICK.len > 0)) { MODE = null; PICK = null; throw new Error('photo pick calib len:<mm>'); } return { text: pickTip() }; }
  if (sub === 'edit' || sub === '옮기기') { pickP(o); MODE = MODE === 'edit' ? null : 'edit'; PICK = null; redraw(); panel(); return { text: MODE ? T('사진 마우스 옮기기 켬 (끌기·Shift+끌기·Alt+휠, Esc)', 'mouse move on (drag, Shift+drag, Alt+wheel, Esc)') : T('끔', 'off') }; }
  if (sub === 'show' || sub === 'hide') { const p = pickP(o); p.show = sub === 'show'; changed(); return js(pub(p)); }
  if (sub === 'del' || sub === 'delete' || sub === '지우기') { const p = pickP(o); P.splice(P.indexOf(p), 1); IMG.delete(p.id); CUR = null; changed(); return { text: T('지움: ', 'deleted: ') + p.id }; }
  if (sub === 'panel' || sub === '창') { panel(true); return { text: 'ok' }; }
  if (sub === 'save' || sub === '저장') { const name = (rest[0] || 'photos').replace(/\.Photo_SW$/i, '') + '.Photo_SW'; const body = new TextEncoder().encode(JSON.stringify({ kind: 'Photo_SW', v: 1, photos: P }));
    await SW.download(name, 'application/json', body); return { text: T('저장으로 보냄(취소하면 저장되지 않음): ', 'sent to save (not saved if you cancel): ') + name + ` (${P.length})` }; }
  if (sub === 'load' || sub === '열기') { const file = o.kv.file || rest[0]; let txt;
    if (file) { const r = window.SWCode && SWCode.readFile ? await SWCode.readFile(file) : null; if (!r) throw new Error(T('작업 폴더에 없습니다: ', 'not in the work folder: ') + file); txt = r.text; }
    else { const f = await SW.pickFile('.Photo_SW,.json'); if (!f) throw new Error(T('파일을 고르지 않았습니다', 'no file chosen')); txt = new TextDecoder().decode(f.u8); }
    const d = JSON.parse(txt); if (!d || !Array.isArray(d.photos)) throw new Error('not a .Photo_SW');
    d.photos.forEach(q => { if (!q || !q.url) return; const c = Object.assign({}, q); if (P.some(x => x.id === c.id)) c.id = newId(); P.push(c); CUR = c.id; }); changed(); return js({ photos: P.map(pub) }); }
  throw new Error('photo list | add | set | match | calib | pick | edit | show | hide | del | save | load | panel');
});

window.SWPhoto = { drawSketch, list: () => P.map(pub), get: id => P.find(p => p.id === id), add, match, calib, redraw, panel: () => panel(true), mode: () => MODE, stopMode, ready: () => loaded };
})();
