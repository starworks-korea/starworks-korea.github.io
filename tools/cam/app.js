'use strict';
const $ = (id) => document.getElementById(id);
const el = (t, a = {}, ...c) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) { if (k.startsWith('on')) e[k] = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } e.append(...c.filter((x) => x != null)); return e; };
const fx = (v, n = 3) => (+v).toFixed(n).replace(/\.?0+$/, '') || '0';
const hms = (s) => { s = Math.round(s); const h = s / 3600 | 0, m = (s % 3600) / 60 | 0; return (h ? h + '시간 ' : '') + (h || m ? m + '분 ' : '') + s % 60 + '초'; };

// ───── 계산 일꾼 ─────
let wk, seq = 0, wait = new Map(), busyN = 0;
function boot() {
  wk = new Worker(window.CAM_WORKER());
  wk.onmessage = ({ data: d }) => { const p = wait.get(d.id); wait.delete(d.id); if (!p) return; if (d.dead) { reboot(); p[1](new Error('계산이 멈춰 다시 시작했습니다. 이 도면이나 값은 처리하지 못했습니다.')); } else d.e !== undefined ? p[1](new Error(d.e)) : p[0](d.r); };
}
async function reboot() { wk.terminate(); for (const p of wait.values()) p[1](new Error('계산을 다시 시작했습니다.')); wait.clear(); boot(); await restore(); }
const call = (fn, ...args) => new Promise((a, b) => { const id = ++seq; wait.set(id, [a, b]); wk.postMessage({ id, fn, args }); });
async function busy(t, f) { const b = $('busy'); busyN++; b.textContent = t; const h = setTimeout(() => { b.hidden = false; }, 250); try { return await f(); } finally { clearTimeout(h); if (!--busyN) b.hidden = true; } }
let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 7000); }
const guard = (f) => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message || String(e)); } };

// ───── 자료 ─────
const MATS = { al6061: '알루미늄 6061', s45c: 'S45C', ss400: 'SS400', sts304: '스테인리스 304', gfrp: 'GFRP', cfrp: 'CFRP', fr4: 'FR4', acryl: '아크릴', pc: 'PC·ABS', pp: 'PP·PE', mdf: 'MDF', wood: '합판·원목' };
const TK = { flat: '평 엔드밀', ball: '볼 엔드밀', bull: '코너R 엔드밀', face: '페이스밀', chamfer: '챔퍼밀', spot: '스팟드릴', drill: '드릴', tap: '탭' };
const T = (no, kind, d, z, fl, o = {}) => ({ no, name: '', kind, d, r: 0, angle: kind === 'drill' ? 118 : 90, z, fl, pitch: 1, ...o });
const MACH = {
  fanuc: { label: '머시닝센터 (FANUC)', m: { post: 'fanuc', name: 'MCT', rpm_max: 8000, travel: [1350, 670, 650], rapid: 24000, tool_change: 6 }, safe: 50, retract: 5, cool: true, mat: 'al6061',
    tools: () => [T(1, 'face', 80, 6, 10), T(2, 'flat', 8, 4, 25), T(3, 'flat', 8, 4, 25), T(4, 'flat', 20, 4, 60), T(5, 'flat', 6, 4, 25), T(6, 'spot', 10, 2, 20), T(7, 'drill', 9, 2, 90), T(8, 'drill', 3.3, 2, 40), T(9, 'tap', 4, 1, 20, { pitch: 0.7 }), T(10, 'ball', 8, 2, 25), T(11, 'ball', 8, 4, 25), T(12, 'ball', 4, 4, 15), T(13, 'drill', 5, 2, 60), T(14, 'tap', 6, 1, 25, { pitch: 1 }), T(15, 'drill', 6.8, 2, 70), T(16, 'tap', 8, 1, 30, { pitch: 1.25 }), T(17, 'drill', 8, 2, 80), T(18, 'chamfer', 10, 4, 5)] },
  richauto: { label: '조각기 (RichAuto A11)', m: { post: 'richauto', name: 'ROUTER', rpm_max: 18000, travel: [590, 890, 100], rapid: 6000, tool_change: 120 }, safe: 20, retract: 5, cool: false, mat: 'gfrp',
    tools: () => [T(1, 'flat', 3, 2, 12), T(2, 'flat', 2, 2, 8), T(3, 'flat', 4, 2, 15), T(4, 'flat', 6, 2, 22), T(5, 'ball', 3, 2, 12), T(6, 'ball', 6, 2, 22), T(7, 'drill', 3, 2, 20), T(8, 'chamfer', 6, 2, 3), T(9, 'flat', 1, 2, 4)] },
};
const KN = { contour: '윤곽', chamfer: '모따기', pocket: '포켓', taper: '구배 벽', drill: '드릴', face: '면삭', engrave: '선 위 가공', rough: '면 황삭', finish: '평행 정삭', waterline: '등고선 정삭' };
const SN = { loft: '이어 붙이기', revolve: '눕힌 회전', dome: '세운 회전', sweep: '따라가기' };
const fresh = () => ({ name: 'PART', prog: 1, material: 'al6061', stock: [0, 0, 100, 100], thick: 20, origin: [0, 0], org: 'draw', auto: true, machine: { ...MACH.fanuc.m }, tools: MACH.fanuc.tools(), ops: [], surfs: [] });
let P = fresh(), D = null, G = null, model = null, src = {}, res = {}, nc = null, ck = null, cur = null, tab = 'ops', sel = null, view, sim = null, undo = [], dirty = false, stale = {};
window.cam = { get P() { return P; }, get res() { return res; }, get nc() { return nc; }, get ck() { return ck; }, get D() { return D; }, call };
const pj = () => JSON.stringify(P);
const mk = () => MACH[P.machine.post];
const mark = () => { undo.push(pj()); if (undo.length > 60) undo.shift(); dirty = true; };
const opc = (id) => View.PAL[(id - 1) % 12];

// ───── 파일 ─────
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function openFile(name, bytes, keep) {
  const ext = name.split('.').pop().toLowerCase();
  if (ext === 'swcam') return openJob(JSON.parse(new TextDecoder().decode(bytes)));
  if (CAD && (ext === 'dxf' || ext === 'dwg')) { if (!keep) { stash(); P = fresh(); src = {}; undo = []; cur = null; } return cadLoad(name, bytes); }
  const r = await busy('파일을 읽고 있습니다', () => call('open', name, bytes));
  if (r.type === 'drawing') {
    if (!r.ents.length) throw new Error('도면에 읽을 수 있는 선이 없습니다.');
    const first = !D; D = r; src.d = { name, bytes }; G = await call('geometry'); stale = {}; D.byH = new Map(D.ents.map((e, i) => [e.h, i])); D.on = Object.fromEntries(D.layers.map((l) => [l[0], l[2]]));
    if (first && !P.ops.length) { P.name = name.replace(/\.[^.]+$/, ''); autoStock(); } else if (P.auto && !P.fitTo) autoStock();
    if (r.metre) toast('도면 단위가 m 로 저장되어 있어 숫자를 그대로 mm 로 읽었습니다. 소재 크기를 확인해 주십시오.');
    const sk = Object.entries(r.skipped).filter(([k]) => !/DIMENSION|HATCH|LEADER|SOLID|WIPEOUT/.test(k)); if (sk.length) toast('읽지 않은 것: ' + sk.map(([k, n]) => `${k} ${n}개`).join(', '));
  } else { model = r; src.m = { name, bytes, turn: [] }; if (!D && !P.ops.length) { P.name = name.replace(/\.[^.]+$/, ''); autoStock(); } if (P.surfs.length) await surfs(); }
  dirty = true; await showModel(); drawScene(); $('drop').hidden = true; setV(r.type === 'model' ? 'iso' : 'top'); await recalc(); ui();
}
async function openJob(j) {
  if (!j.project || j.app !== 'starcad-cam') throw new Error('CAM 작업 파일이 아닙니다.');
  if (CAD) {
    if (j.drawing) stash(); else mark();
    P = { ...fresh(), ...j.project }; cur = null; src.m = j.model ? { ...j.model, bytes: unb64(j.model.data), data: undefined } : undefined;
    if (j.drawing) await cadLoad(j.drawing.name, unb64(j.drawing.data)); else await restore();
    dirty = false; return ui();
  }
  P = { ...fresh(), ...j.project }; D = null; model = null; src = {}; res = {}; cur = null; undo = [];
  await call('clearModel');
  if (j.drawing) await loadD({ name: j.drawing.name, bytes: unb64(j.drawing.data) });
  if (j.model) src.m = { ...j.model, bytes: unb64(j.model.data), data: undefined };
  await restore(); $('drop').hidden = true; setV(P.surfs.length || model ? 'iso' : 'top'); dirty = false; ui();
}
async function loadD(d) { src.d = d; D = await call('open', d.name, d.bytes); G = await call('geometry'); D.byH = new Map(D.ents.map((e, i) => [e.h, i])); D.on = Object.fromEntries(D.layers.map((l) => [l[0], l[2]])); }
async function restore() {
  if (src.d) await loadD(src.d);
  if (src.m) { model = await call('open', src.m.name, src.m.bytes); for (const [x, y] of src.m.turn || []) model = await call('place', x, y); }
  if (P.surfs.length) await surfs();
  await showModel(); drawScene(); await recalc();
}
function save(name, data, type) { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function saveJob() {
  const j = { app: 'starcad-cam', v: 1, project: P };
  if (src.d) j.drawing = { name: src.d.name, data: b64(src.d.bytes) };
  if (src.m) j.model = { name: src.m.name, turn: src.m.turn, data: b64(src.m.bytes) };
  save(P.name + '.swcam', JSON.stringify(j), 'application/json'); dirty = false;
}
function autoStock(to) {
  let b = to || (D ? [...D.bbox] : null);
  if (model && !D) { const m = model.bbox; b = [m[0], m[1], m[3], m[4]]; P.thick = Math.max(1, Math.ceil(-m[2])); }
  if (!b) return; const g = P.machine.post === 'fanuc' ? 5 : 10;
  P.stock = [b[0] - g, b[1] - g, b[2] + g, b[3] + g].map((v) => Math.round(v * 1000) / 1000); setOrg(P.org === 'draw' ? '00' : P.org);
}
function setOrg(k) { P.org = k; const s = P.stock; P.origin = k === 'draw' ? [0, 0] : k === 'xy' ? P.origin : [s[0] + (s[2] - s[0]) * k[0] / 2, s[1] + (s[3] - s[1]) * k[1] / 2]; }

// ───── 계산 ─────
async function surfs() { try { model = await call('setSurfs', JSON.stringify(P.surfs)); if (!model.tris) model = null; surfErr = ''; } catch (e) { surfErr = e.message; toast(e.message); } }
let surfErr = '';
async function recalc(ids) {
  nc = ck = null; sim = null; $('play').hidden = true; view.drop('hm'); view.drop('tool');
  for (const o of P.ops) {
    if (ids && !ids.includes(o.id)) continue;
    try { const r = await busy(`작업 ${o.id} ${KN[o.kind]} 경로를 계산하고 있습니다`, () => call('compute', pj(), o.id)); stale[o.id] = !!(o.hash && o.hash !== r.hash); if (!o.hash || !stale[o.id]) o.hash = r.hash; res[o.id] = r; }
    catch (e) { res[o.id] = { err: e.message }; }
  }
  for (const k of Object.keys(res)) if (!P.ops.some((o) => o.id == k)) delete res[k];
  await makeNC();
}
async function makeNC() {
  nc = ck = null; view.drop('path');
  const ok = P.ops.filter((o) => o.on && res[o.id] && !res[o.id].err);
  if (ok.length) {
    try {
      const q = { ...P, ops: P.ops.map((o) => ({ ...o, on: ok.includes(o) })) };
      nc = await call('post', JSON.stringify(q)); nc.p = q; const g = await call('path'); nc.info = g.info; pathDraw(g);
    } catch (e) { toast(e.message); }
  }
  shown();
}
function pathDraw(g) {
  const n = g.info.length / 6, c = new Uint8Array(n * 4);
  const pos = g.lines;
  for (let i = 0; i < n; i++) { const r = g.info[i * 6], o = opc(g.info[i * 6 + 1] || 1), k = r ? [214, 190, 70, 90] : [...o.map((v) => v * 255), 255]; c.set(k, i * 4); for (const z of [2, 5]) if (pos[i * 6 + z] > 100) pos[i * 6 + z] = P.machine.post === 'fanuc' ? 50 : 20; }
  view.lines('path', pos, c, 1.3); nc.n = n;
}
let ct; function later(ids) { clearTimeout(ct); ct = setTimeout(guard(async () => { await recalc(ids); opsOnly(); }), 350); }
const opsOnly = () => { if (tab === 'par') msgs(); else ui(); status(); };
async function runCheck() {
  ck = await busy('NC 를 다시 읽어 깎아 보고 있습니다', () => call('check', JSON.stringify(nc.p)));
  ck.bad = P.ops.filter((o) => o.on && res[o.id]?.err).length; ui();
}

// ───── 그리기 ─────
const ACI = { 1: [255, 90, 80], 2: [240, 220, 90], 3: [110, 220, 120], 4: [100, 215, 225], 5: [120, 150, 255], 6: [230, 120, 220], 8: [140, 150, 158], 9: [190, 198, 204] };
function drawScene() {
  if (!D) { view.drop('dr'); return; }
  const n = G.lines.length / 4, pos = new Float32Array(n * 6), col = new Uint8Array(n * 4); let m = 0;
  D.ents.forEach((e, i) => { if (!D.on[e.l]) return; const lc = D.layers.find((l) => l[0] === e.l), c = ACI[e.c === 256 ? lc?.[1] : e.c] || [205, 213, 220];
    for (let k = G.index[i]; k < G.index[i + 1]; k++) { pos.set([G.lines[k * 4], G.lines[k * 4 + 1], 0, G.lines[k * 4 + 2], G.lines[k * 4 + 3], 0], m * 6); col.set([...c, 255], m * 4); m++; } });
  view.lines('dr', pos.subarray(0, m * 6), col.subarray(0, m * 4), 1.4);
  hilite();
}
function hilite() {
  const ids = new Set(), hov = hover;
  if (sel) { sel.chains.forEach((c) => c.ids.forEach((h) => ids.add(h)));  }
  else if (cadSel.length && D) cadIdx(cadSel).forEach((i) => ids.add(D.ents[i].h));
  else { const o = P.ops.find((x) => x.id === cur); if (o && tab === 'par') o.chains.forEach((c) => c.ids.forEach((h) => ids.add(h))); }
  const mk2 = (set, k, c) => { const p = []; if (D) for (const h of set) { const i = D.byH.get(h); if (i === undefined) continue; for (let q = G.index[i]; q < G.index[i + 1]; q++) p.push(G.lines[q * 4], G.lines[q * 4 + 1], 0, G.lines[q * 4 + 2], G.lines[q * 4 + 3], 0); } const co = new Uint8Array(p.length / 6 * 4); for (let i = 0; i < co.length; i += 4) co.set(c, i); view.lines(k, new Float32Array(p), co, k === 'hs' ? 3.4 : 5, { top: true }); };
  mk2(hov ? [hov] : [], 'hh', [255, 255, 255, 110]); mk2(ids, 'hs', [255, 150, 60, 255]);
}
async function showModel() { view.drop('md'); if (model) view.tris('md', await call('modelTris'), [.60, .68, .74, 1]); shown(); }
function shown() { const s = !!sim; view.show('md', !s); view.show('path', !s || sim.path); view.show('hm', s); view.show('tool', s); view.show('dr', !s || sim.path); }
function bbox() { const s = P.stock; let b = [s[0], s[1], -P.thick, s[2], s[3], 0]; if (D && !P.ops.length && !model) b = [D.bbox[0], D.bbox[1], 0, D.bbox[2], D.bbox[3], 0]; return b; }
function setV(k) {
  const v = { top: [0, 0], front: [0, Math.PI / 2], right: [Math.PI / 2, Math.PI / 2], left: [-Math.PI / 2, Math.PI / 2], back: [Math.PI, Math.PI / 2], iso: [-Math.PI / 5, Math.PI / 3.4] }[k];
  if (v) [view.yaw, view.pitch] = v; view.fit(bbox());
}
function overlay(g) {
  const s = P.stock, S = (p) => view.toScreen(p), ln = (a, b) => { const p = S(a), q = S(b); g.moveTo(...p); g.lineTo(...q); };
  if (D || model) {
    g.strokeStyle = '#8fa3b255'; g.setLineDash([6, 4]); g.beginPath();
    const c = (z) => [[s[0], s[1], z], [s[2], s[1], z], [s[2], s[3], z], [s[0], s[3], z]], t = c(0), u = c(-P.thick);
    for (let i = 0; i < 4; i++) { ln(t[i], t[(i + 1) % 4]); if (view.pitch > .05) { ln(u[i], u[(i + 1) % 4]); ln(t[i], u[i]); } } g.stroke(); g.setLineDash([]);
    const o = [...P.origin, 0], L = 46 / view.s; g.lineWidth = 2; g.font = '600 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    [['X', [L, 0, 0], '#ff7a6b'], ['Y', [0, L, 0], '#7fd98a'], ['Z', [0, 0, L], '#7fb0ff']].forEach(([n, d, c]) => { const a = S(o), e = o.map((v, i) => v + d[i]), b = S(e); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 5) return; g.strokeStyle = g.fillStyle = c; g.beginPath(); ln(o, e); g.stroke(); const q = S(o.map((v, i) => v + d[i] * 1.22)); g.fillText(n, ...q); }); g.lineWidth = 1;
  }
  if (D && (!sim || sim.path)) for (const e of D.ents) if (e.t && D.on[e.l] && view.pitch < 1.2) { const h = e.t[2] * view.s; if (h < 5 || h > 300) continue; const p = S([e.t[0], e.t[1], 0]); g.save(); g.translate(...p); g.rotate(-e.t[3] - 0); g.font = `${h * 1.2}px sans-serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#9fb0bcaa'; g.fillText(e.t[4], 0, 0); g.restore(); }
  const cs = sel ? sel.chains : [];
  g.fillStyle = '#ffb27a'; cs.forEach((c) => { const p = c.rev ? c.e : c.s, t = c.rev ? c.et.map((v) => -v) : c.st, a = S([...p, 0]), b = S([p[0] + t[0] / view.s, p[1] + t[1] / view.s, 0]), d = [b[0] - a[0], b[1] - a[1]]; g.beginPath(); g.moveTo(a[0] + d[0] * 24, a[1] + d[1] * 24); g.lineTo(a[0] + d[0] * 10 - d[1] * 6, a[1] + d[1] * 10 + d[0] * 6); g.lineTo(a[0] + d[0] * 10 + d[1] * 6, a[1] + d[1] * 10 - d[0] * 6); g.fill(); g.beginPath(); g.arc(...a, 4, 0, 7); g.fill(); });
  const ps = sel?.points || (tab === 'par' && P.ops.find((o) => o.id === cur)?.points) || []; g.strokeStyle = '#ff9a4d'; g.lineWidth = 2; ps.forEach((p) => { const a = S([...p, 0]); g.beginPath(); g.moveTo(a[0] - 7, a[1]); g.lineTo(a[0] + 7, a[1]); g.moveTo(a[0], a[1] - 7); g.lineTo(a[0], a[1] + 7); g.stroke(); });
  if (box) { const cr = box[2] < box[0]; g.strokeStyle = cr ? '#6fd08c' : '#6aa8ff'; g.fillStyle = cr ? '#6fd08c22' : '#6aa8ff22'; g.setLineDash(cr ? [6, 4] : []); const r = [box[0], box[1], box[2] - box[0], box[3] - box[1]]; g.fillRect(...r); g.strokeRect(...r); }
  if (ck && !ck.ok && ck.check.gouge > 0.03) { const p = S([...ck.check.gouge_at, 0]); g.strokeStyle = '#ff5a4d'; g.beginPath(); g.arc(...p, 14, 0, 7); g.stroke(); }
}

// ───── 마우스 ─────
let box = null, hover = null, hand = null; // hand: pan | orbit (왼쪽 끌기의 뜻을 잠시 바꾼다)
const orbit = (dx, dy) => { view.yaw -= dx * .008; view.pitch = Math.min(Math.PI / 2, Math.max(0, view.pitch - dy * .008)); view.need = true; };
function setHand(k) { hand = hand === k ? null : k; for (const b of document.querySelectorAll('#views [data-h]')) b.classList.toggle('on', b.dataset.h === hand); $('cv').style.cursor = hand ? 'grab' : ''; }
// 2D CAD 와 같은 조작: 왼쪽 고르기, 가운데 끌기 옮기기, Shift+가운데 끌기 돌리기, 가운데 두 번 화면 맞춤, 휠 확대
function mouse() {
  const cv = $('cv'); let d = null, hv = 0, mid = 0; const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pts = new Map(); let pinch = 0;
  cv.onmousedown = (e) => { if (e.button === 1) e.preventDefault(); };
  cv.onpointerdown = (e) => {
    document.activeElement?.blur(); cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); d = null; box = null; return; }
    if (e.button === 1) { if (performance.now() - mid < 350) setV('fit'); mid = performance.now(); }
    const p = at(e); d = { p, q: p, act: e.button === 1 ? (e.shiftKey ? 'orbit' : 'pan') : e.button === 2 ? 'pan' : hand || (sim ? 'orbit' : 'pick'), mv: false };
  };
  cv.onpointermove = (e) => {
    const p = at(e); if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
    if (pts.size === 2) { const [a, b] = [...pts.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); view.zoom((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, q / (pinch || q)); pinch = q; return; }
    const w = view.toPlane(...p); $('xy').textContent = `X ${(w[0] - P.origin[0]).toFixed(3)}  Y ${(w[1] - P.origin[1]).toFixed(3)}`;
    if (d) {
      const dx = p[0] - d.q[0], dy = p[1] - d.q[1]; if (!d.mv && Math.hypot(p[0] - d.p[0], p[1] - d.p[1]) < 5) return; d.mv = true; d.q = p;
      if (d.act === 'pan') view.pan(dx, dy); else if (d.act === 'orbit') orbit(dx, dy); else if (D) { box = [...d.p, ...p]; view.need = true; }
    } else if (D && !sim && !hand && performance.now() - hv > 40) { hv = performance.now(); call('pick', ...w, 9 / view.s).then((i) => { const h = i >= 0 ? D?.ents[i]?.h ?? null : null; if (hover !== h) { hover = h; hilite(); } cv.style.cursor = h ? 'pointer' : ''; if (h) $('info').textContent = `${D.ents[i].k} · 레이어 ${D.ents[i].l}` + (D.ents[i].d ? ` · Ø${fx(D.ents[i].d)}` : ''); }).catch(() => {}); }
  };
  cv.onpointerup = cv.onpointercancel = guard(async (e) => { pts.delete(e.pointerId); const o = d, b = box; d = null; box = null; view.need = true; if (!o || !D || o.act !== 'pick') return; if (!o.mv) await click(view.toPlane(...at(e))); else if (b) await windowSel(b); });
  cv.oncontextmenu = (e) => e.preventDefault();
  cv.addEventListener('wheel', (e) => { e.preventDefault(); view.zoom(...at(e), Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015))); }, { passive: false });
}

// ───── 선 고르기 ─────
// step: 고를 것 묶음. mode chain | point
function pick(o) {  return new Promise((done) => { sim = null; $('play').hidden = true; shown(); sel = { chains: [], points: [], one: false, ...o, done }; setV('top'); prompt(); }); }
function endPick(ok) { const s = sel; sel = null; $('prompt').hidden = true; hilite(); s.done(ok ? s : null); }
function prompt() {
  const b = $('prompt'), s = sel; b.hidden = false; const pt = s.mode === 'point', n = pt ? s.points.length : s.chains.length;
  b.replaceChildren(el('span', {}, s.text + (n ? `  (고른 것 ${n})` : '')),
    ...(pt ? [...new Map((D?.ents || []).filter((e) => e.d && D.on[e.l]).map((e) => [e.d.toFixed(3), e.d])).values()].sort((a, b) => a - b).slice(0, 8).map((d) => el('button', { onclick: () => { addPts(D.ents.filter((e) => e.d && D.on[e.l] && Math.abs(e.d - d) < 1e-3).map((e) => e.cx)); prompt(); } }, `Ø${fx(d)} 모두`)) : [
      el('button', { className: s.one ? 'on' : '', onclick: () => { s.one = !s.one; prompt(); }, title: '켜면 이어진 선을 따라가지 않고 누른 선만 고릅니다' }, '선 하나씩'),
      n ? el('button', { onclick: () => { const c = s.chains[n - 1]; c.rev = !c.rev; view.need = true; } }, '방향 바꾸기') : null].filter(Boolean)),
    n ? el('button', { onclick: () => { s.chains = []; s.points = []; hilite(); prompt(); } }, '모두 지우기') : '',
    el('button', { className: 'pri', disabled: n < (s.min ?? 1), onclick: () => endPick(true) }, '확인'), el('button', { onclick: () => endPick(false) }, '취소'));
  view.need = true;
}
const addPts = (v) => { for (const p of v) { const i = sel.points.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-4); if (i < 0) sel.points.push(p); } };
async function click(w) {
  const i = await call('pick', ...w, 9 / view.s); if (i < 0) return; const e = D.ents[i], s = sel;
  if (!s) { const h = base(e.h); return preSel(cadSel.includes(h) ? cadSel.filter((x) => x !== h) : [...cadSel, h]); }
  if (s.mode === 'point') { if (!e.cx) return toast('원이나 점을 눌러 주십시오.'); const k = s.points.findIndex((q) => Math.hypot(e.cx[0] - q[0], e.cx[1] - q[1]) < 1e-4); k >= 0 ? s.points.splice(k, 1) : s.points.push(e.cx); return prompt(); }
  const k = s.chains.findIndex((c) => c.ids.includes(e.h)); if (k >= 0) { s.chains.splice(k, 1); hilite(); return prompt(); }
  let c;
  if (s.one) { const ids = [...(s.part || []), e.h]; const g = await call('group', JSON.stringify(ids)); if (g.length === 1 && s.part) { s.chains.pop(); c = g[0]; s.part = ids; } else { c = (await call('group', JSON.stringify([e.h])))[0]; s.part = [e.h]; } }
  else { c = await call('chain', i); s.part = null; if (c.branch) toast('갈림길이 있어 덜 꺾이는 쪽으로 이었습니다. 다르면 「선 하나씩」으로 골라 주십시오.'); }
  if (e.k === '점' || !c) return; s.chains.push({ ...c, rev: false }); hilite();
  if (s.max && s.chains.length >= s.max && !s.one) return endPick(true); prompt();
}
async function windowSel(b) {
  const x = [Math.min(b[0], b[2]), Math.max(b[0], b[2])], y = [Math.min(b[1], b[3]), Math.max(b[1], b[3])], inn = (p) => { const q = view.toScreen([p[0], p[1], 0]); return q[0] >= x[0] && q[0] <= x[1] && q[1] >= y[0] && q[1] <= y[1]; };
  // 2D CAD 처럼 오른쪽으로 끌면 다 들어온 것만, 왼쪽으로 끌면 걸친 것까지
  const cross = b[2] < b[0], hit = (p, q) => { let [a, c] = [view.toScreen([p[0], p[1], 0]), view.toScreen([q[0], q[1], 0])], t0 = 0, t1 = 1; for (const [k, lo, hi] of [[0, ...x], [1, ...y]]) { const v = c[k] - a[k]; if (Math.abs(v) < 1e-9) { if (a[k] < lo || a[k] > hi) return false; continue; } const m = (lo - a[k]) / v, n = (hi - a[k]) / v; t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n)); } return t0 <= t1; };
  const v = D.ents.filter((e, i) => { if (!D.on[e.l]) return false; if (sel?.mode === 'point') return e.cx && inn(e.cx); if (cross) { for (let k = G.index[i]; k < G.index[i + 1]; k++) if (hit([G.lines[k * 4], G.lines[k * 4 + 1]], [G.lines[k * 4 + 2], G.lines[k * 4 + 3]])) return true; return false; } if (G.index[i] === G.index[i + 1]) return false; for (let k = G.index[i]; k < G.index[i + 1]; k++) if (!inn([G.lines[k * 4], G.lines[k * 4 + 1]]) || !inn([G.lines[k * 4 + 2], G.lines[k * 4 + 3]])) return false; return true; });
  if (!sel) return preSel([...new Set([...cadSel, ...v.map((e) => base(e.h))])]);
  if (sel.mode === 'point') addPts(v.map((e) => e.cx)); else { const have = new Set(sel.chains.flatMap((c) => c.ids)), ids = v.map((e) => e.h).filter((h) => !have.has(h)); if (ids.length) sel.chains.push(...(await call('group', JSON.stringify(ids))).map((c) => ({ ...c, rev: false }))); hilite(); }
  prompt();
}
const cref = (c, z = 0) => ({ ids: c.ids, rev: !!c.rev, z });

// ───── 작업 만들기 ─────
const lowest = () => -P.thick;
function toolFor(kind, s) {
  const f = (k) => P.tools.filter((t) => k.includes(t.kind)), big = (v, m) => v.filter((t) => t.d <= m).sort((a, b) => b.d - a.d)[0] || v.sort((a, b) => a.d - b.d)[0];
  const w = s?.chains?.length ? Math.min(...s.chains.map((c) => Math.min(c.bbox[2] - c.bbox[0], c.bbox[3] - c.bbox[1]))) : 1e9, cap = P.machine.post === 'fanuc' ? 8 : 3;
  if (kind === 'face') return big(f(['face']).length ? f(['face']) : f(['flat']), 1e9);
  if (kind === 'chamfer') return f(['chamfer'])[0];
  if (kind === 'drill') { const d = s?.dia; return f(['drill']).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d))[0]; }
  if (kind === 'pocket' || kind === 'taper') return big(f(['flat', 'bull']), Math.min(cap, w * .6));
  if (kind === 'finish' || kind === 'waterline') return big(f(['ball']), cap) || big(f(['flat']), cap);
  if (kind === 'engrave') return f(['flat', 'ball']).sort((a, b) => a.d - b.d)[0];
  return big(f(['flat']), cap);
}
async function advise(o, all = true) {
  const r = await call('suggest', pj(), JSON.stringify(o)); Object.assign(o, { s: r.s, f: r.f, fp: r.fp }); if (all) { if (r.step) o.step = r.step; if (r.over) o.over = r.over; if (r.peck && o.kind === 'drill') o.peck = r.peck; if (o.kind === 'waterline') o.step = Math.max(.1, r.over); } o.note = r.note; return o;
}
async function addOp(kind, s, over = {}) {
  const t = toolFor(kind, s); if (!t) throw new Error(`공구표에 ${KN[kind]}에 쓸 공구가 없습니다. 공구표에 먼저 넣어 주십시오.`);
  mark(); const M = mk(), router = P.machine.post === 'richauto', id = Math.max(0, ...P.ops.map((o) => o.id)) + 1, face = P.ops.filter((o) => o.kind === 'face').reduce((a, o) => Math.min(a, o.depth), 0);
  const o = { id, name: '', kind, on: true, tool: t.no, chains: (s?.chains || []).map((c) => cref(c)), points: s?.points || [], s: 1, f: 1, fp: 1, coolant: M.cool, safe: M.safe, retract: M.retract, top: kind === 'face' ? 0 : face, depth: router ? lowest() - .2 : lowest(), step: 1, side: 'out', climb: true, leave: 0, leave_z: 0, finish: 0, passes: 1, over: 1, entry: 'ramp', angle: 3, lead: Math.min(2, t.d / 2), tabs: 0, tab_w: 5, tab_h: 1, method: 'offset', width: .5, tip: .5, cycle: 'drill', peck: 1, through: false, dwell: 0, taper: 3, dir: 0, cross: false, convex: false, margin: 0, rest: 0, tol: .005, center: null };
  if (kind === 'contour') { const op = s.chains.some((c) => !c.closed); Object.assign(o, op ? { side: 'left', entry: 'plunge' } : { finish: router ? .2 : .2, tabs: router ? 4 : 0, tab_h: Math.min(1, P.thick / 3) }); if (!router) o.leave = 0; }
  if (kind === 'pocket') Object.assign(o, { side: 'in', depth: Math.max(lowest(), face - Math.min(5, P.thick / 2)), finish: .2 });
  if (kind === 'taper') Object.assign(o, { side: 'in', depth: Math.max(lowest(), face - Math.min(5, P.thick / 2)), leave: .2, peck: .3 });
  if (kind === 'chamfer') Object.assign(o, { depth: face - 1, entry: 'plunge' });
  if (kind === 'engrave') Object.assign(o, { depth: face - .3, side: 'on', entry: 'plunge' });
  if (kind === 'face') o.depth = -.5;
  if (kind === 'drill') Object.assign(o, { through: true, depth: lowest(), cycle: (o.top - o.depth) > 3 * t.d ? 'peck' : 'drill' });
  if (['rough', 'finish', 'waterline'].includes(kind)) Object.assign(o, { depth: Math.max(lowest(), model ? Math.floor(model.bbox[2] * 1000) / 1000 : lowest()), leave: kind === 'rough' ? .3 : 0 });
  // 도면틀까지 소재로 잡히지 않게, 첫 외곽 윤곽에 소재를 맞춘다
  if (kind === 'contour' && P.auto && !P.fitTo && s.chains.every((c) => c.closed)) { P.fitTo = true; autoStock(s.chains.reduce((a, { bbox: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [1e9, 1e9, -1e9, -1e9])); if (P.ops.length) await recalc(); }
  Object.assign(o, over); await advise(o); P.ops.push(o); if (kind === 'chamfer') o.depth = o.top - 1;
  bindPts(o); cur = id; tab = 'par'; await recalc([id]); ui(); return o;
}
const CH = { contour: '가공할 윤곽을 누르십시오. 이어진 선이 한꺼번에 골라집니다.', chamfer: '모따기할 모서리 선을 누르십시오.', pocket: '포켓 둘레를 누르십시오. 안에 남길 섬이 있으면 섬 둘레도 누르십시오.', taper: '구배 벽의 윗면 선을 누르십시오.', engrave: '공구 중심이 지나갈 선을 누르십시오.' };
async function newOp(kind) {
  if (['rough', 'finish', 'waterline', 'rest'].includes(kind)) {
    if (!model) throw new Error('입체가 없습니다. STEP·STL 을 열거나 「선으로 입체」에서 면을 먼저 만들어 주십시오.');
    if (kind === 'rest') { const big = P.ops.filter((o) => o.kind === 'finish').map((o) => P.tools.find((t) => t.no === o.tool)).filter((t) => t?.kind === 'ball').sort((a, b) => a.d - b.d)[0], t = big && P.tools.filter((t) => t.kind === 'ball' && t.d < big.d).sort((a, b) => b.d - a.d)[0]; if (!t) throw new Error('잔삭은 볼 엔드밀 평행 정삭이 먼저 있고, 그보다 작은 볼 엔드밀이 공구표에 있어야 합니다.'); return addOp('finish', null, { tool: t.no, rest: big.d, name: 'REST' }); }
    return addOp(kind);
  }
  if (kind === 'face') return addOp('face');
  if (!D) throw new Error('도면을 먼저 열어 주십시오.');
  const got = await cadPicked(kind === 'drill' ? 'point' : 'chain');
  if (kind === 'drill') { const s = got || await pick({ mode: 'point', text: '구멍이 될 원이나 점을 누르십시오. 끌어서 상자로 묶어도 됩니다.' }); if (!s) return; const e = D.ents.find((x) => x.d && s.points.includes(x.cx)); s.dia = e?.d || 5; s.chains = []; return addOp('drill', s); }
  const s = got || await pick({ mode: 'chain', text: CH[kind] }); if (s) return addOp(kind, s);
}
async function repick(o) {
  const dr = o.kind === 'drill', s = await pick(dr ? { mode: 'point', text: '구멍을 다시 고르십시오.', points: [...o.points] } : { mode: 'chain', text: CH[o.kind] || '가공 범위가 될 닫힌 선을 누르십시오. 고르지 않으면 입체 전체를 깎습니다.', min: CH[o.kind] ? 1 : 0 });
  if (!s) return ui(); mark(); if (dr) { o.points = s.points; bindPts(o); } else o.chains = s.chains.map((c) => cref(c)); delete o.hash; await recalc([o.id]); ui();
}
async function newSurf(kind) {
  if (!D) throw new Error('도면을 먼저 열어 주십시오.');
  const w = { kind, name: SN[kind] + ' ' + (P.surfs.length + 1), chains: [], z: 0, convex: false, center: [0, 0], cap: true, on: true };
  if (kind === 'loft') { const s = await pick({ mode: 'chain', min: 2, text: '이어 붙일 선을 위에서부터 차례로 누르십시오. 높이는 다음 화면에서 적습니다.' }); if (!s) return; w.chains = s.chains.map((c, i) => cref(c, i ? -5 * i : 0)); }
  else {
    const a = await pick({ mode: 'chain', max: 1, text: kind === 'sweep' ? '홈의 단면 선을 누르십시오. 단면 윗부분이 소재 윗면에 놓입니다.' : '돌릴 단면 선을 누르십시오.' }); if (!a) return;
    const b = await pick({ mode: 'chain', max: 1, one: false, text: kind === 'sweep' ? '단면이 따라갈 선을 누르십시오.' : '회전축이 될 직선을 누르십시오.' }); if (!b) return;
    w.chains = [cref(a.chains[0]), cref(b.chains[0])];
    if (kind === 'dome') { const c = await pick({ mode: 'point', min: 0, text: '접시·돔이 놓일 가운데(원이나 점)를 누르십시오. 고르지 않으면 원점에 놓습니다.' }); if (!c) return; w.center = c.points[0] || P.origin; }
  }
  mark(); P.surfs.push(w); await surfs(); await showModel(); await recalc(P.ops.filter((o) => ['rough', 'finish', 'waterline'].includes(o.kind)).map((o) => o.id)); cur = 's' + (P.surfs.length - 1); tab = 'par'; setV('iso'); ui();
}

// ───── 왼쪽 메뉴 ─────
const MENU = {
  '주 메뉴': [['파일', '도면·모델·작업 열기', '>파일'], ['소재·원점', '장비, 소재 크기, Z0', () => { tab = 'job'; ui(); }], ['가공', '윤곽 포켓 드릴 면삭', '>가공'], ['선으로 입체', '2D 선으로 면 만들기', '>선으로 입체'], ['면 가공', 'STEP·STL·만든 면', '>면 가공'], ['확인', '경로, 깎아 보기, 검사', '>확인'], ['NC 내기', '', () => { tab = 'nc'; ui(); }]],
  '파일': [['열기', 'DXF DWG STEP STL 작업', () => $('file').click()], ['작업 저장', '도면까지 한 파일로', () => saveJob()], ['새 작업', '', () => fresh2()], ['레이어', '', () => { tab = 'layer'; ui(); }], ['예제 판재', '', () => sample('plate')], ['예제 인장 시편', '조각기', () => sample('dogbone')], ['예제 입체 홈', '선으로 입체', () => sample('groove')]],
  '가공': [['윤곽', '바깥·안쪽 따라 깎기', () => newOp('contour')], ['포켓', '안쪽 비우기, 섬', () => newOp('pocket')], ['드릴', '구멍, 펙, 탭', () => newOp('drill')], ['면삭', '윗면 고르기', () => newOp('face')], ['모따기', '', () => newOp('chamfer')], ['구배 벽', '비스듬한 벽 포켓·보스', () => newOp('taper')], ['선 위 가공', '글자·홈 새기기', () => newOp('engrave')]],
  '선으로 입체': [['이어 붙이기', '높이가 다른 선 둘 이상', () => newSurf('loft')], ['눕힌 회전', '반원 홈, 축이 도면에 누움', () => newSurf('revolve')], ['세운 회전', '접시, 돔', () => newSurf('dome')], ['따라가기', '단면이 선을 따라감', () => newSurf('sweep')]],
  '면 가공': [['황삭', '층층이 비우기', () => newOp('rough')], ['평행 정삭', '', () => newOp('finish')], ['등고선 정삭', '가파른 벽', () => newOp('waterline')], ['잔삭', '작은 볼로 남은 곳만', () => newOp('rest')]],
  '확인': [['경로 보기', '', () => { sim = null; $('play').hidden = true; view.drop('tool'); shown(); }], ['깎아 보기', '소재가 깎이는 모습', () => startSim()], ['검사', '과삭·충돌', async () => { if (!nc) throw new Error('검사할 작업이 없습니다.'); tab = 'nc'; await runCheck(); }]],
};
const label = (n, key) => { const k = key || keyOf(n); return k ? [n + '(', el('u', {}, k), ')'] : [n]; };
function menu() {
  const top = MENU['주 메뉴'], pickM = (g, ...n) => MENU[g].filter((x) => n.includes(x[0]));
  const G4 = [['파일', pickM('파일', '새 작업', '레이어')], ['가공', MENU['가공']], ['면 가공', MENU['면 가공']], ['선으로 입체', MENU['선으로 입체']], ['확인', [top[1], ...MENU['확인'], top[6]]]];
  $('mn').replaceChildren(...G4.map(([t, v]) => el('div', { className: 'g' }, el('div', {}, ...v.map(([n, s, a]) => el('button', { title: s || n, onclick: guard(async () => { if (sel) endPick(false); await a(); }) }, ...label(n)))), el('b', {}, t))));
}
async function fresh2() { if (CAD) { mark(); const m = P.machine, t = P.tools; P = { ...fresh(), machine: m, tools: t, material: P.material }; if (D) autoStock(); cur = null; tab = 'ops'; await surfs(); await showModel(); await recalc(); return ui(); } if (dirty && !confirmOnce('fresh', '저장하지 않은 작업이 지워집니다. 한 번 더 누르면 새 작업을 시작합니다.')) return; P = fresh(); D = G = model = null; src = {}; res = {}; nc = ck = sim = cur = null; undo = []; cadSel = []; await call('clearModel'); for (const k of Object.keys(view.items)) view.drop(k); $('play').hidden = true; $('drop').hidden = false; tab = 'ops'; dirty = false; menu(); ui(); }
let co = {}; function confirmOnce(k, m) { if (co[k] > Date.now() - 6000) { co = {}; return true; } co = { [k]: Date.now() }; toast(m); return false; }
function status() { const t = P.tools.find((t) => t.no === P.ops.find((o) => o.id === cur)?.tool); $('st').textContent = [mk().label.split(' ')[0], MATS[P.material], `${fx(P.stock[2] - P.stock[0], 1)}×${fx(P.stock[3] - P.stock[1], 1)}×${fx(P.thick, 1)}`, t ? `T${t.no} Ø${fx(t.d)}` : '', nc ? '가공 ' + hms(nc.time) : ''].filter(Boolean).join(' · '); $('fn').textContent = [src.d?.name, src.m?.name].filter(Boolean).join(' + '); $('bundo').disabled = !undo.length; }

// ───── 오른쪽 ─────
function ui() {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.t === tab);
  const p = $('panel'), y = p.scrollTop, k = p.dataset.k; p.replaceChildren(...{ ops: pOps, par: pPar, tools: pTools, nc: pNC, job: pJob, layer: pLayer }[tab]()); p.dataset.k = tab + cur; if (k === p.dataset.k) p.scrollTop = y; hilite(); status(); view.need = true;
}
const num = (l, o, k, u, f, a = {}) => [el('label', {}, l + ' ', u ? el('small', {}, u) : null), el('input', { type: 'number', step: 'any', value: +(+o[k]).toFixed(4), 'aria-label': l, ...a, onchange: (e) => { const v = parseFloat(e.target.value); if (!Number.isFinite(v)) { e.target.value = o[k]; return; } mark(); o[k] = v; f(k); } })];
const pickS = (l, o, k, m, f) => [el('label', {}, l), el('select', { 'aria-label': l, onchange: (e) => { mark(); o[k] = typeof o[k] === 'number' ? +e.target.value : e.target.value; f(k); } }, ...Object.entries(m).map(([v, t]) => el('option', { value: v, selected: String(o[k]) === v }, t)))];
const chk = (l, o, k, f) => [el('label', {}, l), el('input', { type: 'checkbox', checked: !!o[k], 'aria-label': l, onchange: (e) => { mark(); o[k] = e.target.checked; f(k); } })];
const grp = (t, ...r) => [el('h3', {}, t), el('div', { className: 'f' }, ...r.flat().filter(Boolean))];
function opMsg(o) { const r = res[o.id]; if (!r) return []; return [r.err ? el('div', { className: 'msg bad' }, r.err) : null, stale[o.id] ? el('div', { className: 'msg' }, '도면 선이 바뀌어 새 선으로 다시 계산했습니다.') : null, ...(r.warn || []).map((w) => el('div', { className: 'msg' }, w))].filter(Boolean); }
function pOps() {
  const v = P.ops.map((o, i) => {
    const t = P.tools.find((t) => t.no === o.tool), tm = nc?.ops.find((x) => x[0] === o.id)?.[1], mv = (d) => guard(async () => { mark(); const a = P.ops; [a[i], a[i + d]] = [a[i + d], a[i]]; sim = null; $('play').hidden = true; await makeNC(); ui(); });
    return el('div', { className: 'op' + (cur === o.id ? ' cur' : '') }, el('input', { type: 'checkbox', checked: o.on, title: 'NC 에 넣기', 'aria-label': `작업 ${o.id} NC 에 넣기`, onchange: guard(async (e) => { mark(); o.on = e.target.checked; sim = null; $('play').hidden = true; await makeNC(); ui(); }) }), el('i', { style: `background:rgb(${opc(o.id).map((c) => c * 255)})` }),
      el('button', { className: 'nm', onclick: () => { cur = o.id; cadSel = []; tab = 'par'; ui(); } }, `${o.id}. ${KN[o.kind]}${o.rest ? ' (잔삭)' : ''}`),
      el('span', { className: 'bt' }, el('button', { title: '위로', disabled: !i, onclick: mv(-1) }, '▲'), el('button', { title: '아래로', disabled: i === P.ops.length - 1, onclick: mv(1) }, '▼'), el('button', { title: '지우기', onclick: guard(async () => { mark(); P.ops.splice(i, 1); if (cur === o.id) cur = null; await recalc([]); ui(); }) }, '✕')),
      el('div', { className: 'sub' }, `T${o.tool} ${t ? TK[t.kind] + ' Ø' + fx(t.d) : '(공구 없음)'} · Z${fx(o.kind === 'chamfer' ? res[o.id]?.low ?? o.depth : o.depth)}${tm ? ' · ' + hms(tm) : ''}`), ...opMsg(o));
  });
  const s = P.surfs.map((w, i) => el('div', { className: 'op' + (cur === 's' + i ? ' cur' : '') }, el('input', { type: 'checkbox', checked: w.on, 'aria-label': w.name + ' 쓰기', onchange: guard(async (e) => { mark(); w.on = e.target.checked; await surfs(); await showModel(); await recalc(); ui(); }) }), el('i', { style: 'background:#9aa8b3' }), el('button', { className: 'nm', onclick: () => { cur = 's' + i; tab = 'par'; ui(); } }, w.name), el('span', { className: 'bt' }, el('button', { title: '지우기', onclick: guard(async () => { mark(); P.surfs.splice(i, 1); cur = null; await surfs(); await showModel(); await recalc(); ui(); }) }, '✕'))));
  const m = model?.bbox, S = P.stock, out = m && (m[0] < S[0] - .01 || m[1] < S[1] - .01 || m[3] > S[2] + .01 || m[4] > S[3] + .01 || m[2] < -P.thick - .01);
  return [out ? el('div', { className: 'box warn' }, el('b', {}, '입체가 소재 밖으로 나갑니다'), '위쪽 「소재·원점」에서 소재 크기와 두께를 확인해 주십시오.') : null, ...(s.length ? [el('h3', {}, '선으로 만든 면'), ...s] : []), el('h3', {}, '가공 작업 (위에서부터 깎음)'), ...(v.length ? v : [el('p', { className: 'note' }, '아직 작업이 없습니다. 위쪽 「가공」에서 고르십시오.')]),
    v.length ? el('div', { className: 'row' }, el('button', { onclick: guard(startSim), disabled: !nc }, '깎아 보기'), el('button', { className: 'pri', disabled: !nc, onclick: guard(async () => { tab = 'nc'; await runCheck(); }) }, '검사하고 NC 내기')) : null].filter(Boolean);
}
function msgs() { const m = $('omsg'), o = P.ops.find((x) => x.id === cur); if (m && o) m.replaceChildren(...opMsg(o), nc?.ops.find((x) => x[0] === o.id) ? el('div', { className: 'note' }, '가공 시간 ' + hms(nc.ops.find((x) => x[0] === o.id)[1]) + (res[o.id]?.load == null ? '' : P.machine.post === 'richauto' ? ` · 공구 부하 약 ${(res[o.id].load * 100).toFixed(0)} %` : ` · 예상 동력 약 ${res[o.id].load.toFixed(2)} kW`)) : ''); }
function pPar() {
  if (typeof cur === 'string') return pSurf();
  const o = P.ops.find((x) => x.id === cur); if (!o) return [el('p', { className: 'note' }, '작업 목록에서 작업 이름을 누르면 설정값이 나옵니다.')];
  const ch = () => later([o.id]), re = () => { later([o.id]); ui(); }, k = o.kind, t = P.tools.find((x) => x.no === o.tool), is = (...a) => a.includes(k), surf = is('rough', 'finish', 'waterline');
  const tools = Object.fromEntries(P.tools.map((x) => [x.no, `T${x.no} ${TK[x.kind]} Ø${fx(x.d)}`]));
  const out = [el('h3', {}, `${o.id}. ${KN[k]}`), el('div', { id: 'omsg', className: 'op', style: 'display:block' }),
    el('div', { className: 'row' }, is('face') ? null : el('button', { onclick: guard(() => repick(o)) }, k === 'drill' ? `구멍 다시 고르기 (${o.points.length})` : surf ? (o.chains.length ? '가공 범위 다시 고르기' : '가공 범위 고르기') : `선 다시 고르기 (${o.chains.length})`), el('button', { onclick: guard(async () => { mark(); await advise(o); re(); }) }, '조건 다시 제안')),
    ...grp('공구와 조건', pickS('공구', o, 'tool', tools, guard(async () => { await advise(o); o.lead = Math.min(o.lead, P.tools.find((x) => x.no === o.tool).d / 2); re(); })), num('회전수', o, 's', 'rpm', ch), num('이송', o, 'f', 'mm/분', ch), k === 'drill' ? null : num('내려가는 이송', o, 'fp', 'mm/분', ch), P.machine.post === 'fanuc' ? chk('절삭유', o, 'coolant', ch) : null),
    el('p', { className: 'note' }, (o.note || '')),
    ...grp('높이 (소재 윗면이 Z0)', num('안전 높이', o, 'safe', 'Z', ch), num('후퇴 높이', o, 'retract', '윗면에서', ch), num('가공 윗면', o, 'top', 'Z', ch), k === 'chamfer' ? null : num(k === 'drill' ? '구멍 바닥' : '바닥', o, 'depth', 'Z', ch), is('drill', 'chamfer', 'finish') ? null : num(k === 'waterline' ? '층 간격' : '한 번에 깊이', o, 'step', 'mm', ch))];
  if (is('contour', 'chamfer')) out.push(...grp('옆', pickS('깎는 쪽', o, 'side', k === 'contour' ? { out: '바깥쪽', in: '안쪽', left: '진행 왼쪽', right: '진행 오른쪽', on: '선 위' } : { out: '바깥 모서리', in: '안쪽 모서리', left: '진행 왼쪽', right: '진행 오른쪽' }, ch), k === 'chamfer' ? [num('모따기 폭', o, 'width', 'mm', ch), num('날 끝 내림', o, 'tip', 'mm', ch)].flat() : [num('남길 살', o, 'leave', 'mm', ch), num('정삭 여유', o, 'finish', 'mm, 0=정삭 없음', ch), num('옆으로 횟수', o, 'passes', '번', ch), num('옆 간격', o, 'over', 'mm', ch)].flat(), chk('하향 절삭', o, 'climb', ch)));
  if (is('contour')) out.push(...grp('들어가기와 탭', pickS('내려가기', o, 'entry', { ramp: '비스듬히', plunge: '수직으로' }, ch), num('비스듬한 각', o, 'angle', '도', ch), num('원호로 붙는 반지름', o, 'lead', 'mm, 0=없음', ch), num('탭 개수', o, 'tabs', '떨어지지 않게', ch), num('탭 폭', o, 'tab_w', 'mm', ch), num('탭 높이', o, 'tab_h', 'mm', ch)));
  if (is('pocket')) out.push(...grp('비우는 방법', pickS('방법', o, 'method', { offset: '둘레 따라', zigzag: '왕복' }, ch), num('옆 간격', o, 'over', 'mm', ch), num('벽 정삭 여유', o, 'finish', 'mm', ch), num('벽에 남길 살', o, 'leave', 'mm', ch), num('바닥에 남길 살', o, 'leave_z', 'mm', ch), pickS('내려가기', o, 'entry', { ramp: '비스듬히', plunge: '수직으로' }, ch), num('비스듬한 각', o, 'angle', '도', ch), chk('하향 절삭', o, 'climb', ch)));
  if (is('taper')) out.push(...grp('구배', pickS('모양', o, 'side', { in: '포켓 (안쪽)', out: '보스 (바깥)' }, ch), num('구배 각', o, 'taper', '도', ch), num('황삭 옆 간격', o, 'over', 'mm', ch), num('황삭 때 남길 살', o, 'leave', 'mm', ch), num('벽 정삭 층 간격', o, 'peck', 'mm, 0=없음', ch)));
  if (is('face')) out.push(...grp('왕복', num('옆 간격', o, 'over', 'mm', ch), pickS('방향', o, 'dir', { 0: 'X 방향', 90: 'Y 방향' }, ch)));
  if (is('drill')) out.push(...grp('구멍', pickS('방법', o, 'cycle', { drill: '한 번에 (G81)', peck: '펙 (G83)', chip: '칩 끊기 (G73)', tap: '탭 (G84)' }, ch), num('펙 깊이', o, 'peck', 'mm', ch), chk('관통 (끝 각만큼 더)', o, 'through', ch), num('바닥에서 머묾', o, 'dwell', '초', ch)));
  if (surf) out.push(...grp('면', is('rough', 'finish') ? num('옆 간격', o, 'over', 'mm', ch) : null, num('남길 살', o, 'leave', 'mm', ch), k === 'finish' ? [num('방향', o, 'dir', '도', ch), chk('직각으로 한 번 더', o, 'cross', ch), num('앞 공구 볼 지름', o, 'rest', '잔삭용, 0=전체', ch)].flat() : null, num('범위 넓히기', o, 'margin', 'mm', ch), k === 'rough' ? num('비스듬한 각', o, 'angle', '도', ch) : null, k === 'finish' ? null : chk('하향 절삭', o, 'climb', ch), k === 'rough' ? null : num('허용 오차', o, 'tol', 'mm', ch)));
  queueMicrotask(msgs); return out;
}
function pSurf() {
  const i = +cur.slice(1), w = P.surfs[i]; if (!w) return []; const ch = guard(async () => { await surfs(); await showModel(); await recalc(P.ops.filter((o) => ['rough', 'finish', 'waterline'].includes(o.kind)).map((o) => o.id)); ui(); });
  return [el('h3', {}, w.name), surfErr ? el('div', { className: 'box bad' }, surfErr) : null, el('div', { className: 'f' }, ...(w.kind === 'loft' ? w.chains.flatMap((c, k) => num(`${k + 1}번째 선 높이`, c, 'z', 'Z', ch)) : num(w.kind === 'sweep' ? '단면 윗부분 높이' : w.kind === 'dome' ? '꼭대기 높이' : '회전축 높이', w, 'z', 'Z', ch)), ...(w.kind === 'revolve' || w.kind === 'loft' ? chk('볼록하게 (위로)', w, 'convex', ch) : []), ...chk('둘레 윗면은 깎지 않음', w, 'cap', ch), ...(w.kind === 'dome' ? [...num('가운데 X', w.center, 0, '도면', ch), ...num('가운데 Y', w.center, 1, '도면', ch)] : [])), el('p', { className: 'note' }, '면을 만든 뒤 위쪽 「면 가공」에서 황삭과 정삭을 넣습니다. 소재 윗면(Z0)보다 높아질 수 없습니다.')].filter(Boolean);
}
function pTools() {
  const c = (o, k, w) => el('td', {}, el('input', { type: 'number', step: 'any', value: o[k], 'aria-label': `T${o.no} ${k}`, onchange: (e) => { const v = +e.target.value; if (!(v >= 0)) return; mark(); const old = o[k]; if (k === 'no') { if (P.tools.some((t) => t !== o && t.no === v) || !(v >= 1) || v % 1) { toast('공구 번호가 겹치거나 맞지 않습니다.'); e.target.value = old; return; } P.ops.forEach((x) => { if (x.tool === old) x.tool = v; }); } o[k] = v; later(P.ops.filter((x) => x.tool === o.no).map((x) => x.id)); } }));
  return [el('h3', {}, '공구표'), el('div', { className: 'scroll' }, el('table', { className: 't' }, el('tr', {}, ...['T', '종류', '지름', '코너R', '끝각', '날수', '날길이', '피치', ''].map((h) => el('th', {}, h))), ...P.tools.map((t, i) => el('tr', {}, c(t, 'no'), el('td', {}, el('select', { 'aria-label': `T${t.no} 종류`, onchange: (e) => { mark(); t.kind = e.target.value; later(P.ops.filter((x) => x.tool === t.no).map((x) => x.id)); } }, ...Object.entries(TK).map(([k, n]) => el('option', { value: k, selected: k === t.kind }, n)))), c(t, 'd'), c(t, 'r'), c(t, 'angle'), c(t, 'z'), c(t, 'fl'), c(t, 'pitch'), el('td', {}, el('button', { title: '지우기', onclick: () => { if (P.ops.some((o) => o.tool === t.no)) return toast('작업에서 쓰고 있는 공구는 지울 수 없습니다.'); mark(); P.tools.splice(i, 1); ui(); } }, '✕')))))), el('div', { className: 'row' }, el('button', { onclick: () => { mark(); P.tools.push(T(Math.max(0, ...P.tools.map((t) => t.no)) + 1, 'flat', 10, 4, 30)); ui(); } }, '공구 더하기')), el('p', { className: 'note' }, '머시닝센터 공구표는 스타웍스 기본 번호입니다. 실제 매거진과 맞는지 확인해 주십시오.')];
}
function pJob() {
  const ch = (k) => { if (P.org !== 'xy') setOrg(P.org); ui(); later(); }, S = P.stock, w = { w: S[2] - S[0], h: S[3] - S[1] }, sz = (k) => { P.auto = false; S[k === 'w' ? 2 : 3] = S[k === 'w' ? 0 : 1] + w[k]; ch(); };
  const org = { on: (k) => el('button', { className: P.org === k ? 'on' : '', title: ['왼쪽', '가운데', '오른쪽'][k[0]] + ' ' + ['앞', '가운데', '뒤'][k[1]], 'aria-label': `원점 ${k}`, onclick: () => { mark(); setOrg(k); ch(); } }) };
  return [D?.metre ? el('div', { className: 'box warn' }, el('b', {}, '도면 단위가 m 로 저장되어 있습니다'), '숫자를 그대로 mm 로 읽었습니다. 아래 소재 크기가 실제와 맞는지 확인해 주십시오.') : '', ...grp('장비', [el('label', {}, '장비'), el('select', { 'aria-label': '장비', onchange: guard(async (e) => { mark(); const M = MACH[e.target.value]; if (P.ops.length) toast('장비를 바꿔 공구표와 높이를 새로 넣었습니다. 작업마다 공구를 확인해 주십시오.'); P.machine = { ...M.m }; const old = P.tools; P.tools = M.tools(); P.material = M.mat; for (const o of P.ops) { const t = old.find((t) => t.no === o.tool), n = P.tools.filter((x) => x.kind === t?.kind).sort((a, b) => Math.abs(a.d - t.d) - Math.abs(b.d - t.d))[0]; o.tool = n ? n.no : 0; o.safe = M.safe; o.retract = M.retract; o.coolant = M.cool; if (n) await advise(o); } ch(); }) }, ...Object.entries(MACH).map(([k, m]) => el('option', { value: k, selected: k === P.machine.post }, m.label)))], num('최고 회전수', P.machine, 'rpm_max', 'rpm', ch), num('급속', P.machine, 'rapid', 'mm/분', ch), P.machine.post === 'fanuc' ? num('프로그램 번호', P, 'prog', 'O', ch) : null, [el('label', {}, 'NC 이름 ', el('small', {}, '영문·숫자')), el('input', { value: P.name, 'aria-label': 'NC 이름', onchange: (e) => { mark(); P.name = e.target.value || 'PART'; ch(); } })]),
    ...grp('소재', pickS('재질', P, 'material', MATS, () => { ui(); toast('재질을 바꿨습니다. 이미 만든 작업은 설정값의 「조건 다시 제안」을 눌러야 조건이 바뀝니다.'); }), num('가로 X', w, 'w', 'mm', sz), num('세로 Y', w, 'h', 'mm', sz), num('두께', P, 'thick', 'mm', ch), num('왼쪽 끝 X', S, 0, '도면', () => { P.auto = false; S[2] = S[0] + w.w; ch(); }), num('앞쪽 끝 Y', S, 1, '도면', () => { P.auto = false; S[3] = S[1] + w.h; ch(); })), el('div', { className: 'row' }, el('button', { onclick: () => { mark(); P.auto = false; autoStock(); ch(); } }, '도면 전체에 맞추기'), D ? el('button', { onclick: guard(async () => { const s = await pick({ mode: 'chain', max: 1, text: '소재 크기의 기준이 될 외곽 선을 누르십시오.' }); if (!s) return ui(); mark(); P.auto = false; autoStock(s.chains[0].bbox); await recalc(); ui(); view.fit(bbox()); }) }, '외곽 선 골라 맞추기') : ''),
    el('h3', {}, '가공 원점 (Z0 은 소재 윗면)'), el('div', { className: 'f' }, el('label', {}, '소재에서 고르기'), el('div', { className: 'org' }, ...['02', '12', '22', '01', '11', '21', '00', '10', '20'].map(org.on)), el('label', {}, '도면 0,0 을 그대로'), el('button', { className: P.org === 'draw' ? 'pri' : '', onclick: () => { mark(); setOrg('draw'); ch(); } }, '도면 원점')),
    ...(src.m ? [el('h3', {}, '입체 방향'), el('div', { className: 'row' }, ...[['X 로 90° 돌리기', 1, 0], ['Y 로 90° 돌리기', 0, 1]].map(([n, x, y]) => el('button', { onclick: guard(async () => { model = await call('place', x, y); src.m.turn.push([x, y]); if (P.surfs.length) await surfs(); if (!D) autoStock(); await showModel(); await recalc(); ui(); }) }, n)))] : [])];
}
function pLayer() { return [el('h3', {}, '레이어'), D ? el('div', { className: 'f' }, ...D.layers.flatMap((l) => [el('label', {}, l[0]), el('input', { type: 'checkbox', checked: D.on[l[0]], 'aria-label': l[0], onchange: (e) => { D.on[l[0]] = e.target.checked; call('setLayer', l[0], e.target.checked); drawScene(); } })])) : el('p', { className: 'note' }, '도면을 먼저 열어 주십시오.')]; }
function pNC() {
  if (!nc) return [el('p', { className: 'note' }, '계산된 작업이 없습니다.')];
  const c = ck?.check, bad = P.ops.filter((o) => o.on && res[o.id]?.err).length;
  const box = !ck ? el('div', { className: 'box warn' }, el('b', {}, '아직 검사하지 않았습니다'), 'NC 를 저장하기 전에 다시 읽어 깎아 보고 도면과 비교합니다.') : el('div', { className: 'box ' + (ck.ok && !nc.warn.length ? 'ok' : 'bad') }, el('b', {}, ck.ok && !nc.warn.length ? '검사 통과' : '그대로 가공하면 안 됩니다'), `과삭 최대 ${c.gouge.toFixed(3)} mm (기준 0.03) `, el('br'), `소재 안 급속 이동 ${ck.crash_n}건`, el('br'), `검사 간격 ${c.cell.toFixed(2)} mm`, ...(c.left_area > 1 ? [el('br'), `바닥까지 못 깎은 넓이 ${c.left_area.toFixed(0)} mm² (공구가 못 들어간 모서리 포함)`] : []), ...(c.surf_area ? [el('br'), `면에 남은 살: 95 % 지점 ${c.surf_p95.toFixed(3)} mm, 0.1 mm 넘게 남은 넓이 ${c.surf_left.toFixed(0)} mm² (공구 R 보다 작은 모서리 포함)`] : []));
  return [el('h3', {}, 'NC 내기'), bad ? el('div', { className: 'box bad' }, el('b', {}, `계산되지 않은 작업 ${bad}개가 빠져 있습니다`), '작업 목록에서 빨간 글을 확인해 주십시오.') : null, box, ...[...nc.warn, ...(ck?.crash || [])].map((w) => el('div', { className: 'box bad' }, w)),
    el('p', { className: 'note' }, `가공 시간 약 ${hms(nc.time)} · 공구 ${nc.changes}번 · 깎는 길이 ${(nc.cut / 1000).toFixed(1)} m. 가감속은 넣지 않은 계산입니다.`), el('div', { className: 'row' }, el('button', { className: ck ? '' : 'pri', onclick: guard(runCheck) }, '검사하기'), el('button', { onclick: guard(startSim) }, '깎아 보기')),
    ...nc.files.flatMap((f) => [el('h3', {}, f.name), el('div', { className: 'row' }, el('button', { className: ck?.ok && !nc.warn.length && !bad ? 'pri' : '', disabled: !ck, title: ck ? '' : '먼저 검사하기를 누르십시오', onclick: () => { if ((!ck.ok || nc.warn.length || bad) && !confirmOnce('nc' + f.name, '문제가 있는 NC 입니다. 그래도 저장하려면 한 번 더 누르십시오.')) return; save(f.name, f.text.replace(/\n/g, '\r\n'), 'text/plain'); } }, '저장'), f.tool ? el('span', { className: 'note' }, `공구 T${f.tool} 을(를) 끼우고 실행`) : null), el('pre', { tabIndex: 0 }, f.text.length > 60000 ? f.text.slice(0, 60000) + '\n… 화면에는 앞부분만 보입니다' : f.text)]),
    el('p', { className: 'note' }, '실제 장비에서 아직 돌려 보지 않은 시험판입니다. 첫 가공은 소재 위 허공에서 싱글블록과 급속 25 % 로 확인해 주십시오. 바이스·홀더 충돌은 검사하지 않습니다.')].filter(Boolean);
}

// ───── 깎아 보기 ─────
async function startSim() {
  if (!nc) throw new Error('깎아 볼 작업이 없습니다.');
  await call('simReset'); sim = { t: 0, i: 0, play: true, sp: 20, path: false, tool: null, wait: false, last: performance.now() }; if (view.pitch < .1) setV('iso'); bar(); shown(); tick();
}
function bar() {
  const b = $('play'); b.hidden = false; const T0 = nc.time;
  b.replaceChildren(el('button', { id: 'pp', onclick: () => { if (sim.t >= T0) sim.t = 0; sim.play = !sim.play; sim.last = performance.now(); bar(); tick(); } }, sim.play ? '멈춤' : '재생'), el('input', { type: 'range', id: 'pr', min: 0, max: T0, step: 'any', value: sim.t, 'aria-label': '시각', oninput: (e) => { sim.t = +e.target.value; sim.play = false; $('pp').textContent = '재생'; tick(); } }), el('span', { id: 'pt' }), el('select', { 'aria-label': '빠르기', onchange: (e) => { sim.sp = +e.target.value; } }, ...[1, 5, 20, 100, 500].map((v) => el('option', { value: v, selected: v === sim.sp }, v + '배'))), el('button', { onclick: () => { sim.t = T0; sim.play = false; bar(); tick(); } }, '끝으로'), el('button', { onclick: () => { sim.path = !sim.path; shown(); } }, '경로 겹치기'), el('button', { onclick: () => { sim = null; b.hidden = true; shown(); ui(); } }, '닫기'));
}
async function tick() {
  const s = sim; if (!s || s.wait) return; const now = performance.now(); if (s.play) s.t = Math.min(nc.time, s.t + (now - s.last) / 1000 * s.sp); s.last = now; const at = s.t;
  const I = nc.info; let a = 0, b = nc.n; while (a < b) { const m = (a + b) >> 1; if (I[m * 6 + 4] <= at + 1e-6) a = m + 1; else b = m; } if (at >= nc.time) a = nc.n;
  s.wait = true;
  try {
    const r = await call('sim', JSON.stringify(nc.p), a); if (sim !== s) return;
    view.height('hm', r.m, r.h, r.who, P.thick); const k = Math.max(0, Math.min(nc.n - 1, a - 1)) * 6, tn = I[k + 2];
    if (s.tool !== tn) { s.tool = tn; view.tris('tool', await call('toolTris', pj(), tn), [.96, .80, .45, .55]); if (sim !== s) return; }
    const L = nc.pos ||= (await call('path')).lines; if (sim !== s) return; if (view.items.tool) view.items.tool.at = [L[k + 3], L[k + 4], L[k + 5]];
    shown(); if (s.t === at || s.play) $('pr').value = at; const o = P.ops.find((o) => o.id === I[k + 1]); $('pt').textContent = `${hms(at)} / ${hms(nc.time)} · ${o ? o.id + '. ' + KN[o.kind] : ''} · T${tn} · NC ${I[k + 3]}줄`;
  } catch (e) { toast(e.message); s.play = false; } finally { s.wait = false; }
  if (sim === s && s.play) { if (at >= nc.time) { s.play = false; $('pp').textContent = '재생'; } else requestAnimationFrame(tick); } else if (sim === s && s.t !== at) tick();
}

// ───── 예제 ─────
async function sample(k) {
  if (!CAD && dirty && P.ops.length && !confirmOnce('ex' + k, '지금 작업이 지워집니다. 한 번 더 누르면 예제를 엽니다.')) return;
  stash(); P = fresh(); if (!CAD) { D = G = model = null; res = {}; await call('clearModel'); } src = {}; cur = null; undo = [];
  if (k === 'dogbone') { const M = MACH.richauto; P.machine = { ...M.m }; P.tools = M.tools(); P.material = 'gfrp'; P.thick = 4; }
  await openFile(k + '.dxf', new TextEncoder().encode(window.CAM_SAMPLES[k]), true);
  const c = async (i) => ({ ...(await call('chain', i)), rev: false });
  P.auto = false;
  if (k === 'plate') { P.thick = 15; await addOp('face'); await addOp('pocket', { chains: [await c(1), await c(2)] }, { depth: -8 }); await addOp('pocket', { chains: [await c(3)] }, { depth: -10 }); await addOp('contour', { chains: [await c(0)] }, { depth: -12 }); await addOp('drill', { points: D.ents.filter((e) => e.d === 5).map((e) => e.cx), dia: 5 }); await addOp('chamfer', { chains: [await c(0)] }); }
  if (k === 'dogbone') await addOp('contour', { chains: [await c(0)] });
  if (k === 'groove') { P.thick = 20; P.stock = [0, 0, 80, 80]; P.auto = false; setOrg('00'); P.surfs.push({ kind: 'revolve', name: '눕힌 회전 1', chains: [cref(await c(1)), cref(await c(0))], z: 0, convex: false, center: [0, 0], cap: true, on: true }, { kind: 'sweep', name: '따라가기 2', chains: [cref(await c(2)), cref(await c(3))], z: 0, convex: false, center: [0, 0], cap: true, on: true }); await surfs(); await showModel(); await addOp('rough', null, { tool: 5 }); await addOp('finish', null, { tool: 12, over: .3 }); setV('iso'); }
  cur = null; tab = 'ops'; undo = []; dirty = false; ui();
}

// ───── 시작 ─────
function start() {
  try { view = new View($('cv'), $('ov')); } catch (e) { $('drop').replaceChildren(el('p', {}, e.message)); return; }
  view.overlay = overlay; boot(); mouse(); menu(); ui();
  $('file').onchange = guard(async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await openFile(f.name, new Uint8Array(await f.arrayBuffer())); });
  $('bopen').onclick = $('d1').onclick = () => $('file').click(); $('bsave').onclick = guard(async () => saveJob()); $('d2').onclick = guard(() => sample('plate')); $('d3').onclick = guard(() => sample('dogbone')); $('d4').onclick = guard(() => sample('groove'));
  document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => { tab = b.dataset.t; ui(); }; }); document.querySelectorAll('#views button').forEach((b) => { b.replaceChildren(...label(b.dataset.n)); b.onclick = guard(async () => { const h = HOT.find((x) => x[2] === b.dataset.n); await h[3](); }); });
  const back = guard(async () => { if (!undo.length) return; P = JSON.parse(undo.pop()); if (!P.ops.some((o) => o.id === cur)) cur = null; await surfs(); await showModel(); await recalc(); ui(); }); $('bundo').onclick = back;
  addEventListener('keydown', (e) => {
    if (e.isComposing || /TEXTAREA/.test(e.target.tagName) || (/INPUT|SELECT/.test(e.target.tagName) && !/checkbox|range/.test(e.target.type) && !e.altKey)) return;
    if (e.ctrlKey || e.metaKey) { const k = { KeyZ: back, KeyS: () => saveJob(), KeyO: () => $('file').click() }[e.code]; if (k && !e.shiftKey) { e.preventDefault(); k(); } return; }
    if (e.altKey && e.code === 'KeyQ' && CAD) { e.preventDefault(); return goMode('cad'); }
    if (e.shiftKey && !/Slash|Equal/.test(e.code) || (e.repeat && !/Arrow|Equal|Minus/.test(e.code))) return; const c = { NumpadEnter: 'Enter', Backspace: 'Delete', NumpadAdd: 'Equal', NumpadSubtract: 'Minus' }[e.code] || e.code;
    if (/^(Enter|Space)$/.test(c) && /BUTTON|INPUT/.test(e.target.tagName) && !(c === 'Enter' && sel)) return; // 단추를 누르는 키로 둔다
    if (HOT.some((h) => h[0] === c)) { e.preventDefault(); hotkey(c); }
  });
  addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', guard(async (e) => { e.preventDefault(); for (const f of e.dataTransfer.files) await openFile(f.name, new Uint8Array(await f.arrayBuffer())); }));
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  // 같은 주소의 2D CAD 가 보내는 도면: {type:'starcad-cam-open', name, bytes}
  addEventListener('message', guard(async (e) => { if (e.origin !== location.origin || e.data?.type !== 'starcad-cam-open') return; await openFile(String(e.data.name), new Uint8Array(e.data.bytes)); }));
  document.querySelectorAll('.tabs button, #bkeys, #mode button').forEach((b) => b.replaceChildren(...label(b.textContent, b.dataset.t === 'nc' && 'N'))); $('bkeys').onclick = keyHelp; cadStart();
  if (window.opener) try { window.opener.postMessage({ type: 'starcad-cam-ready' }, location.origin); } catch { /* 다른 주소에서 연 창 */ }
}
start();
