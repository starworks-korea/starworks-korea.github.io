/* SubD(서브디비전) 형상 다듬기 — 블렌더 방식 (기획서 65, 대표님 12/06 "완벽한 방식이 아니라 블렌더 하는 방식으로")
   계산(나누기·옮기기·밀어내기·고리 자르기·크리스·대칭)은 엔진(src/subd.rs)이 한다: SW.send({t:'subd', op, …}) → 상태 N.ext.subd
   이 파일은 틀(cage) 그리기·고르기·키 입력만 한다.
   키 (편집 중, 3D 뷰): Tab 편집 끝/시작 · 1 점 2 모서리 3 면 · G 옮기기 R 돌리기 S 크기 (X·Y·Z 축 고정, 숫자 입력, Enter/왼쪽 = 확정, Esc/오른쪽 = 취소)
     E 면 밀어내기 · Ctrl+R 고리 자르기 · Shift+E 날카롭게/부드럽게 · X·Delete 지우기 · F 면 메우기 · M 가운데로 합치기 · A 모두 고르기 · Alt+A 모두 풀기
     I 면 안쪽 넣기(한 번 더 I = 면마다) · Ctrl+B 모서리 깎기(휠 = 1·2 마디) · O 비례 편집(G·R·S 중 휠 = 반경)
     Alt+왼쪽 모서리 고리 고르기 · 왼쪽 끌기 상자 고르기 · Ctrl+0~4 나누기 단계
   index.html 에서 measure.js·material.js 다음 줄에 읽는다 (nativeCamFull 을 이어 받아 3D 위에 틀을 그린다). */
(() => {
  if (!window.SW || !SW.send || typeof WB === 'undefined') return;
  const en = () => !!(window.SWLang && SWLang.lang === 'en');
  const T = (k, e) => (en() ? e : k);
  const send = o => SW.send(Object.assign({ t: 'subd' }, o));
  const status = s => { try { if (typeof say === 'function') say(s); } catch (e) {} };
  const $q = s => document.querySelector(s);

  // ── 도구 막대 (Part Design 끝에 SubD 묶음)
  const ICONS = {
    sd_cube: ['SubD 상자', 'SubD Cube'], sd_cylinder: ['SubD 원통', 'SubD Cylinder'], sd_sphere: ['SubD 구', 'SubD Sphere'],
    sd_plane: ['SubD 판', 'SubD Plane'], sd_torus: ['SubD 고리', 'SubD Torus'], sd_edit: ['SubD 편집 (Tab)', 'SubD Edit Mode (Tab)'],
  };
  if (WB.pd && !/sd_cube/.test(WB.pd.tb)) WB.pd.tb += ' | sd_cube sd_cylinder sd_sphere sd_plane sd_torus sd_edit';
  if (typeof TBNAME !== 'undefined' && TBNAME.pd && !TBNAME.pd.includes('SubD')) TBNAME.pd.push('SubD');
  const relabel = () => { Object.keys(ICONS).forEach(k => { LABEL[k] = T(ICONS[k][0], ICONS[k][1]); }); };
  relabel(); addEventListener('sw-lang', () => { relabel(); if (typeof bars === 'function') bars(); });
  ['cube', 'cylinder', 'sphere', 'plane', 'torus'].forEach(p => { ACT['sd_' + p] = () => { send({ op: 'new', prim: p }); }; });
  ACT.sd_edit = () => toggleEdit();

  // ── 상태
  let ST = null, CAGE = null, EDGES = [], EADJ = new Map(), lastTick = null, sig = '';
  let mode = 'v';                                   // v 점 · e 모서리 · f 면
  const sel = { v: new Set(), e: new Set(), f: new Set() };
  const PROP = { on: false, r: 0 };                 // 비례 편집 (O), 반경은 휠
  let modal = null;                                 // G·R·S 진행 중
  let pend = null;                                  // E 를 누른 뒤 엔진 답(새 면)을 기다리는 동안 친 숫자·Enter 를 모아 둠
  let cutPick = false, hoverEdge = null, box = null, mouse = null;
  const ekey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  const editing = () => !!(ST && ST.active && WB[S.wb] && WB[S.wb].mode === '3d');

  SW.onState(s => {
    const x = s && s.ext && s.ext.subd; ST = x || null;
    const a = ST && ST.active;
    if (lastTick === null && ST) lastTick = ST.tick;
    if (a) {
      const g = a.id + ':' + a.v.length + ':' + a.f.length;
      CAGE = a;
      if (g !== sig) {             // 틀 구성이 바뀌면 모서리 표를 다시 만들고 범위를 벗어난 고르기를 지움
        sig = g; EDGES = []; EADJ = new Map();
        a.f.forEach((f, fi) => f.forEach((p, i) => { const q = f[(i + 1) % f.length], k = ekey(p, q); if (!EADJ.has(k)) { EADJ.set(k, []); EDGES.push([Math.min(p, q), Math.max(p, q)]); } EADJ.get(k).push(fi); }));
        [...sel.v].forEach(i => { if (i >= a.v.length) sel.v.delete(i); });
        [...sel.f].forEach(i => { if (i >= a.f.length) sel.f.delete(i); });
        [...sel.e].forEach(k => { if (!EADJ.has(k)) sel.e.delete(k); });
      }
      if (ST.tick !== lastTick) { lastTick = ST.tick; useHint(ST.hint); }
    } else { if (modal) modal = null; CAGE = null; sig = ''; cutPick = false; }
    if (ST) lastTick = ST.tick;
    panel(); draw();
  });

  // ── 카메라 (엔진이 nativeCamFull 로 알려 줌) — measure.js 와 같은 투영
  let CAM = null;
  const hookCam = () => {
    if (window.nativeCamFull && window.nativeCamFull.__subd) return;
    const prev = window.nativeCamFull;
    const fn = c => { if (c && isFinite(c.dist)) { CAM = c; draw(); } if (prev) try { prev(c); } catch (e) { console.warn(e); } };
    fn.__subd = true; window.nativeCamFull = fn;
  };
  hookCam();
  const basis = () => {
    const { t, yaw, pitch, dist, fov } = CAM, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], up = [-sp * cy, -sp * sy, cp], f = [-cp * cy, -cp * sy, -sp];
    const s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
    return { eye, f, s, u, fov };
  };
  const viewBox = () => ($q('#view') || document.body).getBoundingClientRect();
  const proj = p => {   // → [x, y, 깊이] (뷰 안 화면 자리)
    if (!CAM) return null;
    const { eye, f, s, u, fov } = basis(), r = viewBox();
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (z <= 1e-6) return null;
    const th = Math.tan(fov / 2), asp = r.width / Math.max(1, r.height);
    const x = (d[0] * s[0] + d[1] * s[1] + d[2] * s[2]) / (z * th * asp), y = (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * th);
    return [(x * 0.5 + 0.5) * r.width, (0.5 - y * 0.5) * r.height, z];
  };

  // ── 겹 캔버스
  let OV = null;
  const ovOn = () => {
    if (OV && OV.isConnected) return;
    OV = document.createElement('canvas'); OV.id = 'swsubd-ov';
    OV.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3';
    const view = $q('#view'), tree = $q('#tree'); if (!view) return;
    view.insertBefore(OV, tree && tree.parentElement === view ? tree : null);
    SW.send({ t: 'robot', op: 'cam' });   // 지금 카메라를 한 번 다시 보내 달라
  };
  const ovOff = () => { if (OV) { OV.remove(); OV = null; } };
  const P = () => (CAGE ? CAGE.v.map(p => proj(p)) : []);
  const front = (pp, fi) => {   // 화면에서 반시계 = 앞면
    const f = CAGE.f[fi]; let a = 0;
    for (let i = 0; i < f.length; i++) { const p = pp[f[i]], q = pp[f[(i + 1) % f.length]]; if (!p || !q) return false; a += (q[0] - p[0]) * (q[1] + p[1]); }
    return a > 0;
  };
  const ORG = '#ea580c', ORG2 = 'rgba(234,88,12,.28)', INK = '#0f172a';
  function draw() {
    if (!editing()) { ovOff(); return; }
    ovOn(); if (!OV) return;
    const r = OV.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    if (OV.width !== Math.round(r.width * dpr) || OV.height !== Math.round(r.height * dpr)) { OV.width = Math.round(r.width * dpr); OV.height = Math.round(r.height * dpr); }
    const g = OV.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
    if (!CAGE || !CAM) return;
    const pp = P(), fr = CAGE.f.map((_, i) => front(pp, i));
    // 고른 면
    g.fillStyle = ORG2;
    sel.f.forEach(fi => { const f = CAGE.f[fi]; if (!f || !f.every(i => pp[i])) return; g.beginPath(); f.forEach((i, k) => (k ? g.lineTo(pp[i][0], pp[i][1]) : g.moveTo(pp[i][0], pp[i][1]))); g.closePath(); g.fill(); });
    // 모서리: 뒤쪽은 흐리게, 크리스는 굵게, 고른 것은 주황
    const crease = new Map((CAGE.cr || []).map(c => [ekey(c[0], c[1]), c[2]]));
    const selV = vertsOfSel();
    EDGES.forEach(([a, b]) => {
      const p = pp[a], q = pp[b]; if (!p || !q) return;
      const k = ekey(a, b), vis = (EADJ.get(k) || []).some(fi => fr[fi]);
      const on = mode === 'e' ? sel.e.has(k) : mode === 'v' ? selV.has(a) && selV.has(b) : (EADJ.get(k) || []).some(fi => sel.f.has(fi));
      const cw = crease.get(k) || 0;
      g.strokeStyle = on ? ORG : cw > 0 ? '#be185d' : INK; g.globalAlpha = vis ? 0.95 : 0.25; g.lineWidth = (on ? 2 : 1.2) + (cw > 0 ? 1.6 * cw : 0);
      g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    });
    g.globalAlpha = 1;
    if (hoverEdge && (cutPick || mode === 'e')) { const p = pp[hoverEdge[0]], q = pp[hoverEdge[1]]; if (p && q) { g.strokeStyle = cutPick ? '#facc15' : '#fb923c'; g.lineWidth = 3; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); } }
    // 점
    if (mode === 'v') pp.forEach((p, i) => { if (!p) return; const on = sel.v.has(i), vis = vVisible(i, fr); g.globalAlpha = vis ? 1 : 0.3; g.fillStyle = on ? ORG : INK; g.fillRect(p[0] - (on ? 3.5 : 2.5), p[1] - (on ? 3.5 : 2.5), on ? 7 : 5, on ? 7 : 5); });
    if (mode === 'f') CAGE.f.forEach((f, fi) => { if (!fr[fi] && !sel.f.has(fi)) return; const c = center(pp, f); if (!c) return; g.fillStyle = sel.f.has(fi) ? ORG : INK; g.fillRect(c[0] - 2.5, c[1] - 2.5, 5, 5); });
    g.globalAlpha = 1;
    if (box) { g.strokeStyle = INK; g.setLineDash([5, 3]); g.lineWidth = 1; g.strokeRect(Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.abs(box[2] - box[0]), Math.abs(box[3] - box[1])); g.setLineDash([]); }
    if (modal) {   // 진행 중 안내
      const txt = modalText(); g.font = '600 13px Ubuntu, "Malgun Gothic", sans-serif'; const w = g.measureText(txt).width + 14;
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(8, r.height - 34, w, 24); g.strokeStyle = ORG; g.strokeRect(8, r.height - 34, w, 24); g.fillStyle = INK; g.textBaseline = 'middle'; g.fillText(txt, 15, r.height - 22);
      if (PROP.on && /[grs]/.test(modal.kind)) { const pv = proj(modal.pivot); if (pv) { const { s } = basis(), q = proj(modal.pivot.map((x, k) => x + s[k] * PROP.r)); if (q) { g.strokeStyle = '#64748b'; g.setLineDash([4, 4]); g.lineWidth = 1; g.beginPath(); g.arc(pv[0], pv[1], Math.hypot(q[0] - pv[0], q[1] - pv[1]), 0, 2 * Math.PI); g.stroke(); g.setLineDash([]); } } }
      if (modal.axis != null || modal.vec) { const pv = proj(modal.pivot); if (pv) { const a = modal.vec || [0, 0, 0].map((_, k) => (k === modal.axis ? 1 : 0)), L = sceneSize(); const p1 = proj(modal.pivot.map((x, k) => x - a[k] * L)), p2 = proj(modal.pivot.map((x, k) => x + a[k] * L)); if (p1 && p2) { g.strokeStyle = modal.vec ? ORG : ['#dc2626', '#16a34a', '#2563eb'][modal.axis]; g.lineWidth = 1.2; g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke(); } } }
    }
  }
  const center = (pp, f) => { let x = 0, y = 0; for (const i of f) { if (!pp[i]) return null; x += pp[i][0]; y += pp[i][1]; } return [x / f.length, y / f.length]; };
  const vVisible = (i, fr) => CAGE.f.some((f, fi) => fr[fi] && f.includes(i));
  const sceneSize = () => { if (!CAGE || !CAGE.v.length) return 50; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; CAGE.v.forEach(p => p.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); })); return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 50; };
  addEventListener('resize', () => draw());

  // ── 고르기
  function vertsOfSel() {
    const out = new Set();
    if (!CAGE) return out;
    if (mode === 'v') sel.v.forEach(i => out.add(i));
    else if (mode === 'e') sel.e.forEach(k => k.split('_').forEach(i => out.add(+i)));
    else sel.f.forEach(fi => (CAGE.f[fi] || []).forEach(i => out.add(i)));
    return out;
  }
  const edgesOfSel = () => {
    if (mode === 'e') return [...sel.e].map(k => k.split('_').map(Number));
    const vs = vertsOfSel(); return EDGES.filter(([a, b]) => vs.has(a) && vs.has(b));
  };
  const facesOfSel = () => {
    if (mode === 'f') return [...sel.f];
    const vs = vertsOfSel(); return CAGE.f.map((f, i) => (f.every(v => vs.has(v)) ? i : -1)).filter(i => i >= 0);
  };
  const local = e => { const r = viewBox(); return [e.clientX - r.left, e.clientY - r.top]; };
  const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1] + 1e-12) + a[0]) c = !c; } return c; };
  const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); return [Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy), t]; };
  function pickFace(pt, pp) {
    let best = -1, bz = Infinity;
    CAGE.f.forEach((f, fi) => { if (!f.every(i => pp[i])) return; if (!inPoly(pt, f.map(i => pp[i]))) return; const z = f.reduce((s, i) => s + pp[i][2], 0) / f.length; if (z < bz) { bz = z; best = fi; } });
    return [best, bz];
  }
  function pickVert(pt, pp) {
    const [, fz] = pickFace(pt, pp), tol = sceneSize() * 0.02;
    let best = -1, bd = 12;
    pp.forEach((p, i) => { if (!p) return; if (fz < Infinity && p[2] > fz + tol) return; const d = Math.hypot(p[0] - pt[0], p[1] - pt[1]); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function pickEdge(pt, pp) {
    const [, fz] = pickFace(pt, pp), tol = sceneSize() * 0.02;
    let best = null, bd = 10, bt = 0.5;
    EDGES.forEach(([a, b]) => { const p = pp[a], q = pp[b]; if (!p || !q) return; const [d, t] = segDist(pt, p, q); const z = p[2] + (q[2] - p[2]) * t; if (fz < Infinity && z > fz + tol) return; if (d < bd) { bd = d; best = [a, b]; bt = t; } });
    return best ? [best, bt] : null;
  }
  function edgeLoop(a, b) {   // 점의 이웃이 4 개인 곳을 지나 곧게 이어지는 모서리
    const out = [[a, b]], seen = new Set([ekey(a, b)]);
    const walk = (p, q) => {
      for (let n = 0; n < 500; n++) {
        const inc = EDGES.filter(e => e[0] === q || e[1] === q); if (inc.length !== 4) return;
        const fs = new Set(EADJ.get(ekey(p, q)) || []);
        const nx = inc.find(e => ekey(e[0], e[1]) !== ekey(p, q) && !(EADJ.get(ekey(e[0], e[1])) || []).some(fi => fs.has(fi)));
        if (!nx) return; const r2 = nx[0] === q ? nx[1] : nx[0], k = ekey(q, r2); if (seen.has(k)) return;
        seen.add(k); out.push([q, r2]); p = q; q = r2;
      }
    };
    walk(a, b); walk(b, a);
    return out;
  }
  function clickSelect(e) {
    const pt = local(e), pp = P(), add = e.shiftKey || e.ctrlKey;
    if (!add) { sel.v.clear(); sel.e.clear(); sel.f.clear(); }
    const tog = (set, k) => { if (add && set.has(k)) set.delete(k); else set.add(k); };
    if (mode === 'v') { const i = pickVert(pt, pp); if (i >= 0) tog(sel.v, i); }
    else if (mode === 'e') {
      const h = pickEdge(pt, pp);
      if (h) { if (e.altKey) edgeLoop(h[0][0], h[0][1]).forEach(([a, b]) => sel.e.add(ekey(a, b))); else tog(sel.e, ekey(h[0][0], h[0][1])); }
    } else { const [fi] = pickFace(pt, pp); if (fi >= 0) tog(sel.f, fi); }
    if (e.altKey && mode === 'v') { const h = pickEdge(pt, pp); if (h) edgeLoop(h[0][0], h[0][1]).forEach(([a, b]) => { sel.v.add(a); sel.v.add(b); }); }
    panel(); draw();
  }
  function boxSelect(b, add) {
    const pp = P(), fr = CAGE.f.map((_, i) => front(pp, i)), x0 = Math.min(b[0], b[2]), x1 = Math.max(b[0], b[2]), y0 = Math.min(b[1], b[3]), y1 = Math.max(b[1], b[3]);
    const inside = i => { const p = pp[i]; return p && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1 && vVisible(i, fr); };
    if (!add) { sel.v.clear(); sel.e.clear(); sel.f.clear(); }
    if (mode === 'v') pp.forEach((_, i) => { if (inside(i)) sel.v.add(i); });
    else if (mode === 'e') EDGES.forEach(([a, c]) => { if (inside(a) && inside(c)) sel.e.add(ekey(a, c)); });
    else CAGE.f.forEach((f, fi) => { if (fr[fi] && f.every(inside)) sel.f.add(fi); });
    panel(); draw();
  }
  function setMode(m) {   // 고른 것을 새 방식으로 옮겨 줌
    if (!CAGE || m === mode) { mode = m; panel(); draw(); return; }
    const vs = vertsOfSel(); mode = m; sel.v.clear(); sel.e.clear(); sel.f.clear();
    if (m === 'v') vs.forEach(i => sel.v.add(i));
    else if (m === 'e') EDGES.forEach(([a, b]) => { if (vs.has(a) && vs.has(b)) sel.e.add(ekey(a, b)); });
    else CAGE.f.forEach((f, fi) => { if (f.every(i => vs.has(i))) sel.f.add(fi); });
    panel(); draw();
  }
  function useHint(h) {
    if (!h || !CAGE) return;
    if (Array.isArray(h.faces) && h.faces.length) { mode = 'f'; sel.v.clear(); sel.e.clear(); sel.f = new Set(h.faces); }
    else if (Array.isArray(h.verts)) { sel.v = new Set(h.verts); sel.e.clear(); sel.f.clear(); if (h.verts.length) mode = 'v'; }
    if (h.then === 'g_normal' && Array.isArray(h.verts) && h.verts.length) {
      const pd = pend; pend = null;
      startModal('g', { vec: h.normal, verts: h.verts, merge: true });
      if (pd && modal) { modal.num = pd.num; if (pd.done === 'ok') endModal(true); else if (pd.done === 'cancel') endModal(false); else pushModal(); }
    }
  }

  // ── G·R·S (블렌더 모달)
  function startModal(kind, o) {
    if (!CAGE || !CAM) return;
    const verts = (o && o.verts) || [...vertsOfSel()];
    if (!verts.length) { status(T('먼저 점·모서리·면을 고르세요', 'Select vertices, edges or faces first')); return; }
    const pivot = [0, 1, 2].map(k => verts.reduce((s, i) => s + CAGE.v[i][k], 0) / verts.length);
    modal = { kind, verts, pivot, axis: null, vec: (o && o.vec) || null, num: '', start: mouse ? mouse.slice() : null, cur: mouse ? mouse.slice() : null, each: false, seg: 1 };
    if (kind === 'i') send({ op: 'xbegin', verts, mode: 'inset', faces: o.faces });
    else if (kind === 'b') send({ op: 'xbegin', verts, mode: 'bevel', edges: o.edges });
    else send(Object.assign({ op: 'xbegin', verts }, o && o.merge ? { mode: 'gm' } : {}));
    if (kind === 'i' || kind === 'b') pushModal();
    draw();
  }
  const axisVec = () => modal.vec || (modal.axis != null ? [0, 1, 2].map(k => (k === modal.axis ? 1 : 0)) : null);
  const pxWorld = pv => { const { fov } = basis(), r = viewBox(); return 2 * pv[2] * Math.tan(fov / 2) / Math.max(1, r.height); };
  function modalParams() {
    const p = modalParams0();
    if (PROP.on && (p.kind === 'g' || p.kind === 'r' || p.kind === 's')) p.prop = PROP.r;
    return p;
  }
  function modalParams0() {
    const m = modal, pv = proj(m.pivot), num = m.num !== '' && m.num !== '-' && isFinite(+m.num) ? +m.num : null, a = axisVec();
    if (m.kind === 'i' || m.kind === 'b') {   // 안쪽 넣기·모서리 깎기: 처음 자리에서 멀어진 만큼
      let d = num;
      if (d === null) { if (!m.start || !m.cur || !pv) d = 0; else { const d0 = Math.hypot(m.start[0] - pv[0], m.start[1] - pv[1]), d1 = Math.hypot(m.cur[0] - pv[0], m.cur[1] - pv[1]); d = Math.abs(d1 - d0) * pxWorld(pv); } }
      return m.kind === 'i' ? { th: Math.max(0, d), each: m.each } : { w: Math.max(0, d), seg: m.seg };
    }
    if (m.kind === 'g') {
      if (num !== null) { const v = a || [1, 0, 0]; return { kind: 'g', d: v.map(x => x * num) }; }
      if (!m.start || !m.cur || !pv) return { kind: 'g', d: [0, 0, 0] };
      const dx = m.cur[0] - m.start[0], dy = m.cur[1] - m.start[1];
      const { s, u, fov } = basis(), r = viewBox(), k = 2 * pv[2] * Math.tan(fov / 2) / Math.max(1, r.height);
      let d = [0, 1, 2].map(i => (s[i] * dx - u[i] * dy) * k);
      if (a) {   // 축 위로만: 그 축이 화면에 놓인 방향으로 마우스 움직임을 읽음
        const L = sceneSize() * 0.25, q = proj(m.pivot.map((x, i) => x + a[i] * L));
        if (q) { const sx = q[0] - pv[0], sy = q[1] - pv[1], ss = sx * sx + sy * sy; const t = ss > 1 ? (dx * sx + dy * sy) / ss * L : 0; d = a.map(x => x * t); }
      }
      return { kind: 'g', d };
    }
    if (m.kind === 'r') {
      const { f } = basis(); const ax = a || f.map(x => -x);
      let ang;
      if (num !== null) ang = num * Math.PI / 180;
      else { if (!m.start || !m.cur || !pv) return { kind: 'r', axis: ax, ang: 0 }; const a0 = Math.atan2(m.start[1] - pv[1], m.start[0] - pv[0]), a1 = Math.atan2(m.cur[1] - pv[1], m.cur[0] - pv[0]); ang = -(a1 - a0); const toward = -(ax[0] * f[0] + ax[1] * f[1] + ax[2] * f[2]); if (toward < 0) ang = -ang; }
      return { kind: 'r', axis: ax, ang };
    }
    let fac = num;
    if (fac === null) { if (!m.start || !m.cur || !pv) return { kind: 's', f: [1, 1, 1] }; const d0 = Math.hypot(m.start[0] - pv[0], m.start[1] - pv[1]), d1 = Math.hypot(m.cur[0] - pv[0], m.cur[1] - pv[1]); fac = d0 > 2 ? d1 / d0 : 1; }
    return { kind: 's', f: [0, 1, 2].map(k => (modal.axis == null || modal.axis === k ? fac : 1)) };
  }
  function modalText() {
    const m = modal, p = modalParams(), pr = PROP.on ? T('  · 비례 편집 반경 ', '  · Proportional r ') + PROP.r.toFixed(1) + T(' (휠)', ' (wheel)') : '';
    if (m.kind === 'i') return T('안쪽 넣기', 'Inset') + ': ' + p.th.toFixed(3) + ' mm' + (m.each ? T(' (면마다)', ' (individual)') : '') + (m.num ? '  ⌨ ' + m.num : '') + T('   I 면마다 · Enter 확정 · Esc 취소', '   I individual · Enter ok · Esc cancel');
    if (m.kind === 'b') return T('모서리 깎기', 'Bevel') + ': ' + p.w.toFixed(3) + ' mm, ' + p.seg + T(' 마디', ' seg') + (m.num ? '  ⌨ ' + m.num : '') + T('   휠 마디 수 · Enter 확정 · Esc 취소', '   wheel segments · Enter ok · Esc cancel');
    return modalText0(m, p) + pr;
  }
  function modalText0(m0, p0) {
    const m = m0, p = p0, ax = m.vec ? T(' (법선 방향)', ' (normal)') : m.axis != null ? ' [' + 'XYZ'[m.axis] + ']' : '';
    if (p.kind === 'g') return T('옮기기', 'Move') + ax + ': ' + p.d.map(x => x.toFixed(3)).join(', ') + ' mm' + (m.num ? '  ⌨ ' + m.num : '') + T('   Enter 확정 · Esc 취소 · X/Y/Z 축', '   Enter ok · Esc cancel · X/Y/Z axis');
    if (p.kind === 'r') return T('돌리기', 'Rotate') + ax + ': ' + (p.ang * 180 / Math.PI).toFixed(2) + '°' + (m.num ? '  ⌨ ' + m.num : '');
    return T('크기', 'Scale') + ax + ': ' + p.f.map(x => x.toFixed(3)).join(' × ') + (m.num ? '  ⌨ ' + m.num : '');
  }
  let raf = 0;
  const pushModal = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (modal) { send(Object.assign({ op: 'xform' }, modalParams())); draw(); } }); };
  function endModal(ok) {
    if (!modal) return;
    if (ok) { send(Object.assign({ op: 'xform' }, modalParams())); send({ op: 'xend' }); } else send({ op: 'xcancel' });
    if (ok && modal.kind === 'b') { sel.v.clear(); sel.e.clear(); sel.f.clear(); sig = ''; }
    modal = null; draw(); panel();
  }

  function wheelModal(s) {   // 깎기 = 마디 수 1↔2, G·R·S = 비례 편집 반경
    if (!modal) return;
    if (modal.kind === 'b') modal.seg = s < 0 ? 2 : 1;
    else if (PROP.on) PROP.r = Math.max(sceneSize() * 0.01, PROP.r * (s > 0 ? 1 / 1.15 : 1.15));
    else return;
    pushModal(); draw();
  }

  // ── 편집 시작·끝
  function toggleEdit() {
    if (ST && ST.active) { endModal(false); send({ op: 'exit' }); return; }
    const list = (ST && ST.list) || [];
    const id = list.some(x => x.id === (ST && ST.sel)) ? ST.sel : list.length === 1 ? list[0].id : null;
    if (id == null) { status(T('트리에서 SubD 형상을 고르고 Tab 을 누르세요 (새로 만들려면 SubD 상자 단추)', 'Pick a SubD body in the tree and press Tab (or add one with SubD Cube)')); return; }
    send({ op: 'edit', id });
  }

  // ── 마우스 (편집 중에만 가로챔. 오른쪽 끌기 회전·가운데 이동은 그대로)
  const cv = $q('#cv');
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (cv) {
    let down = null;
    cv.addEventListener('pointerdown', e => {
      if (!editing()) return;
      mouse = local(e);
      if (modal) { stop(e); endModal(e.button === 0); return; }
      if (e.button !== 0) return;
      stop(e); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      if (cutPick) {
        const h = pickEdge(mouse, P()); cutPick = false; hoverEdge = null;
        if (h) send({ op: 'loopcut', edge: h[0], at: Math.round(h[1] * 20) / 20 || 0.5 }); else status(T('고리 자르기 취소', 'Loop cut cancelled'));
        draw(); return;
      }
      down = { p: mouse.slice(), e };
    }, true);
    cv.addEventListener('pointermove', e => {
      if (!editing()) return;
      mouse = local(e);
      if (modal) { stop(e); modal.cur = mouse.slice(); if (!modal.start) modal.start = mouse.slice(); pushModal(); return; }
      if (down) { stop(e); if (Math.hypot(mouse[0] - down.p[0], mouse[1] - down.p[1]) > 5) { box = [down.p[0], down.p[1], mouse[0], mouse[1]]; draw(); } return; }
      if (cutPick || mode === 'e') { const h = pickEdge(mouse, P()), k = h ? ekey(h[0][0], h[0][1]) : ''; if (k !== (hoverEdge ? ekey(hoverEdge[0], hoverEdge[1]) : '')) { hoverEdge = h ? h[0] : null; draw(); } }
    }, true);
    cv.addEventListener('pointerup', e => {
      if (!editing()) return;
      if (e.button !== 0 && !down) return;
      stop(e);
      if (down) { if (box) boxSelect(box, e.shiftKey || e.ctrlKey); else clickSelect(down.e); }
      down = null; box = null; draw();
    }, true);
    cv.addEventListener('wheel', e => { if (!editing() || !modal) return; stop(e); wheelModal(e.deltaY > 0 ? 1 : -1); }, { capture: true, passive: false });
    cv.addEventListener('contextmenu', e => { if (editing() && modal) stop(e); }, true);
  }

  // ── 키 (window 잡기 단계: 다른 단축키보다 먼저)
  addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target && e.target.isContentEditable)) return;
    const k = e.key, K = k.length === 1 ? k.toLowerCase() : k;
    // 편집 밖: Tab 으로 고른 SubD 를 편집
    if (!editing()) {
      if (k === 'Tab' && !e.ctrlKey && !e.altKey && ST && (ST.list || []).some(x => x.id === ST.sel) && WB[S.wb] && WB[S.wb].mode === '3d') { stop(e); toggleEdit(); }
      return;
    }
    if (pend && !modal) {   // E 직후 엔진 답을 기다리는 동안
      stop(e);
      if (/^[0-9.]$/.test(k)) pend.num += k; else if (k === '-') pend.num = pend.num.startsWith('-') ? pend.num.slice(1) : '-' + pend.num;
      else if (k === 'Backspace') pend.num = pend.num.slice(0, -1); else if (k === 'Enter' || k === ' ') pend.done = 'ok'; else if (k === 'Escape') pend.done = 'cancel';
      return;
    }
    if (modal) {
      stop(e);
      if (k === 'Escape') return endModal(false);
      if (k === 'Enter' || k === ' ') return endModal(true);
      if (K === 'x' || K === 'y' || K === 'z') { const a = 'xyz'.indexOf(K); modal.vec = null; modal.axis = modal.axis === a ? null : a; pushModal(); return; }
      if (/^[0-9.]$/.test(k)) { modal.num += k; pushModal(); return; }
      if (k === '-') { modal.num = modal.num.startsWith('-') ? modal.num.slice(1) : '-' + modal.num; pushModal(); return; }
      if (k === 'Backspace') { modal.num = modal.num.slice(0, -1); pushModal(); return; }
      if (K === 'i' && modal.kind === 'i') { modal.each = !modal.each; pushModal(); return; }
      if ((k === 'PageUp' || k === 'PageDown') && modal.kind !== 'i') { wheelModal(k === 'PageUp' ? -1 : 1); return; }
      if (modal.kind === 'i' || modal.kind === 'b') return;
      if (K === 'g' || K === 'r' || K === 's') { const v = modal.verts; send({ op: 'xcancel' }); modal = null; startModal(K, { verts: v }); }
      return;
    }
    if (cutPick && k === 'Escape') { stop(e); cutPick = false; hoverEdge = null; draw(); return; }
    if (e.ctrlKey && /^[0-4]$/.test(k)) { stop(e); send({ op: 'level', n: +k }); return; }
    if (e.ctrlKey && K === 'b') { stop(e); const es = edgesOfSel(); if (!es.length) { status(T('깎을 모서리를 고르세요 (2 = 모서리)', 'Select edges to bevel (2 = edge mode)')); return; } startModal('b', { verts: [...new Set(es.flat())], edges: es }); return; }
    if (e.ctrlKey && K === 'r') { stop(e); cutPick = true; status(T('고리 자르기: 자를 모서리를 누르세요 (Esc 취소)', 'Loop cut: click an edge (Esc cancels)')); draw(); return; }
    if (e.ctrlKey || e.metaKey) return;   // Ctrl+Z 등은 그대로
    if (k === 'Tab') { stop(e); toggleEdit(); return; }
    if (k === '1' || k === '2' || k === '3') { stop(e); setMode('vef'[+k - 1]); return; }
    if (K === 'a' && e.altKey) { stop(e); sel.v.clear(); sel.e.clear(); sel.f.clear(); panel(); draw(); return; }
    if (K === 'a') { stop(e); const all = mode === 'v' ? sel.v.size === CAGE.v.length : mode === 'e' ? sel.e.size === EDGES.length : sel.f.size === CAGE.f.length; sel.v.clear(); sel.e.clear(); sel.f.clear(); if (!all) { if (mode === 'v') CAGE.v.forEach((_, i) => sel.v.add(i)); else if (mode === 'e') EDGES.forEach(([a, b]) => sel.e.add(ekey(a, b))); else CAGE.f.forEach((_, i) => sel.f.add(i)); } panel(); draw(); return; }
    if ((K === 'g' || K === 'r' || K === 's') && !e.altKey) { stop(e); startModal(K); return; }
    if (K === 'i' && !e.altKey) { stop(e); const fs = facesOfSel(); if (!fs.length) { status(T('안쪽 넣을 면을 고르세요 (3 = 면)', 'Select faces to inset (3 = face mode)')); return; } const vs = new Set(); fs.forEach(fi => CAGE.f[fi].forEach(i => vs.add(i))); startModal('i', { verts: [...vs], faces: fs }); return; }
    if (K === 'o' && !e.altKey) { stop(e); PROP.on = !PROP.on; if (!PROP.r) PROP.r = sceneSize() * 0.3; status(PROP.on ? T('비례 편집 켬 — G·R·S 중 휠로 반경', 'Proportional editing on — wheel changes radius during G/R/S') : T('비례 편집 끔', 'Proportional editing off')); panel(); draw(); return; }
    if (K === 'e' && e.shiftKey) { stop(e); const es = edgesOfSel(); send({ op: 'crease', edges: es }); return; }
    if (K === 'e') { stop(e); const fs = facesOfSel(); if (!fs.length) { status(T('밀어낼 면을 고르세요 (3 = 면)', 'Select faces to extrude (3 = face mode)')); return; } pend = { num: '', done: null, at: performance.now() }; setTimeout(() => { if (pend && performance.now() - pend.at > 2900) pend = null; }, 3000); send({ op: 'extrude', faces: fs }); return; }
    if (K === 'x' || k === 'Delete') {
      stop(e);
      const items = mode === 'v' ? [...sel.v] : mode === 'e' ? [...sel.e].map(s => s.split('_').map(Number)) : [...sel.f];
      if (!items.length) return;
      send({ op: 'delete', mode, items }); sel.v.clear(); sel.e.clear(); sel.f.clear(); return;
    }
    if (K === 'f') { stop(e); send({ op: 'fill', verts: [...vertsOfSel()] }); return; }
    if (K === 'm') { stop(e); send({ op: 'merge', verts: [...vertsOfSel()] }); sel.v.clear(); sel.e.clear(); sel.f.clear(); return; }
    if (k === 'Escape') { stop(e); sel.v.clear(); sel.e.clear(); sel.f.clear(); panel(); draw(); }
  }, true);

  // 트리에서 SubD 줄을 두 번 누르면 편집 (엔진의 EditFeature 창 대신). 첫 번째 누름에 트리가 다시 그려져 dblclick 대상이 바뀌므로 mousedown 의 횟수로 본다
  let treeHit = 0;
  const subdRow = e => { const row = e.target && e.target.closest && e.target.closest('#tree .row'); if (!row || !ST) return null; const nm = (row.querySelector('.nm') || row).textContent.trim(); return (ST.list || []).find(x => x.name === nm) || null; };
  document.addEventListener('mousedown', e => {
    if (e.detail !== 2 || e.button !== 0) return; const hit = subdRow(e); if (!hit) return;
    treeHit = performance.now(); stop(e); endModal(false); send({ op: 'edit', id: hit.id });
  }, true);
  document.addEventListener('dblclick', e => { if (performance.now() - treeHit < 800 || subdRow(e)) stop(e); }, true);

  // ── 편집 창 (뷰 위쪽 가운데의 작은 막대): 방식·단계·대칭·좌표 넣기
  let PN = null;
  function panel() {
    if (!editing()) { if (PN) { PN.remove(); PN = null; } return; }
    const view = $q('#view'); if (!view) return;
    if (!PN || !PN.isConnected) {
      PN = document.createElement('div'); PN.id = 'swsubd-panel';
      PN.style.cssText = 'position:absolute;top:6px;left:50%;transform:translateX(-50%);z-index:6;background:rgba(255,255,255,.96);color:#0f172a;border:1px solid #94a3b8;border-radius:3px;padding:3px 6px;font-size:12.5px;display:flex;gap:6px;align-items:center;white-space:nowrap';
      view.appendChild(PN);
      PN.addEventListener('pointerdown', e => e.stopPropagation());
    }
    const c = CAGE, vs = [...vertsOfSel()];
    const piv = vs.length ? [0, 1, 2].map(k => vs.reduce((s, i) => s + c.v[i][k], 0) / vs.length) : null;
    const b = (lab, on, fn, tip) => { const x = document.createElement('button'); x.textContent = lab; x.title = tip || ''; x.style.cssText = `border:1px solid #94a3b8;border-radius:3px;padding:1px 7px;cursor:pointer;background:${on ? '#fed7aa' : '#fff'};font:inherit`; x.onclick = fn; return x; };
    PN.textContent = '';
    const nm = document.createElement('b'); nm.textContent = c.name + T(' 편집', ' Edit'); PN.append(nm);
    PN.append(b(T('점', 'Vertex'), mode === 'v', () => setMode('v'), '1'), b(T('모서리', 'Edge'), mode === 'e', () => setMode('e'), '2'), b(T('면', 'Face'), mode === 'f', () => setMode('f'), '3'));
    const lv = document.createElement('span'); lv.textContent = T(' 단계 ', ' Level ') + c.level; PN.append(lv,
      b('−', false, () => send({ op: 'level', n: Math.max(0, c.level - 1) }), 'Ctrl+0~4'), b('+', false, () => send({ op: 'level', n: Math.min(4, c.level + 1) }), 'Ctrl+0~4'));
    const mt = document.createElement('span'); mt.textContent = T(' 대칭 ', ' Mirror '); PN.append(mt);
    ['X', 'Y', 'Z'].forEach((a, k) => PN.append(b(a, c.mirror[k], () => send({ op: 'mirror', axis: k, on: !c.mirror[k] }), T(a + ' = 0 평면 대칭 (반쪽만 고침)', 'Mirror about ' + a + ' = 0'))));
    if (piv) {   // 고른 것의 가운데를 숫자로 옮기기
      const sp = document.createElement('span'); sp.textContent = (vs.length === 1 ? T(' 점 ', ' Vertex ') + vs[0] : T(' 가운데', ' Median')) + ' '; PN.append(sp);
      const ins = piv.map((x, k) => { const i = document.createElement('input'); i.value = (+x.toFixed(3)).toString(); i.title = 'XYZ'[k]; i.style.cssText = 'width:62px;font:inherit;padding:0 3px;border:1px solid #94a3b8'; return i; });
      const go = () => { const t = ins.map(i => +i.value); if (t.some(x => !isFinite(x))) return; send({ op: 'xbegin', verts: vs }); send({ op: 'xform', kind: 'g', d: t.map((x, k) => x - piv[k]) }); send({ op: 'xend' }); };
      ins.forEach(i => { i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } e.stopPropagation(); }; PN.append(i); });
    }
    PN.append(b(T('비례', 'Prop'), PROP.on, () => { PROP.on = !PROP.on; if (!PROP.r) PROP.r = sceneSize() * 0.3; panel(); }, T('비례 편집 (O) — G·R·S 중 휠로 반경', 'Proportional editing (O), wheel = radius')));
    PN.append(b(T('끝 (Tab)', 'Done (Tab)'), false, () => toggleEdit()));
  }

  window.SWSubD = {
    state: () => ST, mode: () => mode, sel: () => ({ v: [...sel.v], e: [...sel.e], f: [...sel.f] }),
    setMode, select: (m, items) => { setMode(m); sel.v.clear(); sel.e.clear(); sel.f.clear(); (items || []).forEach(x => (m === 'v' ? sel.v : m === 'e' ? sel.e : sel.f).add(x)); panel(); draw(); },
    project: p => proj(p), modal: () => modal, toggleEdit, prop: () => Object.assign({}, PROP),
  };
})();
