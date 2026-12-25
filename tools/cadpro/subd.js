/* SubD(서브디비전) 형상 다듬기 — 블렌더 방식 (기획서 65, 대표님 12/06 "완벽한 방식이 아니라 블렌더 하는 방식으로")
   계산(나누기·옮기기·밀어내기·고리 자르기·크리스·대칭)은 엔진(src/subd.rs)이 한다: SW.send({t:'subd', op, …}) → 상태 N.ext.subd
   이 파일은 틀(cage) 그리기·고르기·키 입력만 한다.
   키 (편집 중, 3D 뷰): Tab 편집 끝/시작 · 1 점 2 모서리 3 면 · G 옮기기 R 돌리기 S 크기 (X·Y·Z 축 고정, 숫자 입력, Enter/왼쪽 = 확정, Esc/오른쪽 = 취소)
     E 면 밀어내기 · Ctrl+R 고리 자르기 · Shift+E 날카롭게/부드럽게 · X·Delete 지우기 · F 면 메우기 · M 가운데로 합치기 · A 모두 고르기 · Alt+A 모두 풀기
     I 면 안쪽 넣기(한 번 더 I = 면마다) · Ctrl+B 모서리 깎기(휠 = 1·2 마디) · O 비례 편집(G·R·S 중 휠 = 반경)
     Alt+왼쪽 모서리 고리 고르기 · 왼쪽 끌기 상자 고르기 · Ctrl+0~4 나누기 단계
   마우스로 (12/22 대표님 "손으로 당기고 줄이고, 블록을 쪼개기"): 점·모서리·면을 눌러 그대로 끌면 옮김. 고른 것 위의 손잡이 —
     화살표 = 그 축으로 옮기기 · 축 끝 네모 = 그 축으로 늘이기/줄이기 · 가운데 원 = 화면 따라 옮기기 · 바깥 원 = 전체 크기
   쪼개기: 고리 자르기(줄 수, 휠로 늘림) · 면 나누기(고른 면을 4개로) · 칼(K, 모서리·점을 차례로 찍어 면을 가름)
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
  // V233.86 대표님 12/25 공간 확보: SubD 기본 형상 5개는 상자 아이콘 ◢ 펼침 안으로, 막대에는 상자·편집 두 개만
  if (typeof FLY === 'object' && !FLY.sd_cube) FLY.sd_cube = ['sd_cube', 'sd_cylinder', 'sd_sphere', 'sd_plane', 'sd_torus'];
  if (WB.pd && !/sd_cube/.test(WB.pd.tb)) WB.pd.tb += ' | sd_cube sd_edit';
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
  let cutN = 1, cutT = 0.5;                         // 고리 자르기 줄 수·자리 (한 줄일 때)
  let knife = null;                                 // 칼: { pts:[{v}|{e,at}], hov }
  let gzHover = null;
  let actV = -1;                                    // 기준 점(마지막에 누른 점) — 정렬 X·Y·Z 의 기준
  let stN = 0;                                      // 상태를 받은 횟수 (글 명령이 엔진 답을 기다릴 때)
  let cmdExtrude = null;                            // 글 명령 subd extrude 거리 (마우스 모달 없이 바로)                               // 손잡이 위에 마우스가 있으면 그 손잡이
  const ekey = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
  const editing = () => !!(ST && ST.active && WB[S.wb] && WB[S.wb].mode === '3d');

  SW.onState(s => {
    stN++;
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
    } else { if (modal) modal = null; CAGE = null; sig = ''; cutPick = false; knife = null; gzHover = null; }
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
  const ovOff = () => { if (OV) { OV.remove(); OV = null; const c = $q('#cv'); if (c) c.style.cursor = ''; gzHover = null; } };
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
    if (cutPick && hoverEdge) drawRing(g, pp);
    if (knife) drawKnife(g, pp);
    // 점
    if (mode === 'v') pp.forEach((p, i) => { if (!p) return; const on = sel.v.has(i), vis = vVisible(i, fr); g.globalAlpha = vis ? 1 : 0.3; g.fillStyle = on ? ORG : INK; g.fillRect(p[0] - (on ? 3.5 : 2.5), p[1] - (on ? 3.5 : 2.5), on ? 7 : 5, on ? 7 : 5); });
    if (mode === 'f') CAGE.f.forEach((f, fi) => { if (!fr[fi] && !sel.f.has(fi)) return; const c = center(pp, f); if (!c) return; g.fillStyle = sel.f.has(fi) ? ORG : INK; g.fillRect(c[0] - 2.5, c[1] - 2.5, 5, 5); });
    g.globalAlpha = 1;
    if (actV >= 0 && actV < pp.length && pp[actV] && mode === 'v' && sel.v.has(actV)) { g.strokeStyle = '#7c3aed'; g.lineWidth = 2; g.beginPath(); g.arc(pp[actV][0], pp[actV][1], 7, 0, 2 * Math.PI); g.stroke(); }
    if (!modal && !cutPick && !knife) drawGizmo(g);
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

  // ── 손잡이(기즈모): 고른 것 가운데에 화살표·네모·원. 끌면 옮기기·크기
  const GZ_PX = 78, AXC = ['#dc2626', '#16a34a', '#2563eb'];
  function gizmo() {
    if (!CAGE || !CAM || !editing()) return null;
    const vs = [...vertsOfSel()]; if (!vs.length) return null;
    const pivot = [0, 1, 2].map(k => vs.reduce((s, i) => s + CAGE.v[i][k], 0) / vs.length);
    const pv = proj(pivot); if (!pv) return null;
    const L = GZ_PX * pxWorld(pv);
    const ax = [0, 1, 2].map(k => { const e = [0, 0, 0]; e[k] = 1; const q = proj(pivot.map((x, i) => x + e[i] * L)); return q; });
    return { pivot, pv, L, ax, ring: GZ_PX + 26 };
  }
  function gizmoHit(pt) {
    const z = gizmo(); if (!z) return null;
    const { pv, ax } = z;
    for (let k = 0; k < 3; k++) { const q = ax[k]; if (!q) continue; const sq = [pv[0] + (q[0] - pv[0]) * 0.62, pv[1] + (q[1] - pv[1]) * 0.62]; if (Math.hypot(pt[0] - sq[0], pt[1] - sq[1]) < 8) return { kind: 's', axis: k }; }
    for (let k = 0; k < 3; k++) { const q = ax[k]; if (!q) continue; if (Math.hypot(q[0] - pv[0], q[1] - pv[1]) < 6) continue; const [d, t] = segDist(pt, pv, q); if (d < 7 && t > 0.2) return { kind: 'g', axis: k }; }
    const r = Math.hypot(pt[0] - pv[0], pt[1] - pv[1]);
    if (r < 11) return { kind: 'g', axis: null };
    if (Math.abs(r - z.ring) < 6) return { kind: 's', axis: null };
    return null;
  }
  function drawGizmo(g) {
    const z = gizmo(); if (!z) return;
    const { pv, ax } = z, H = gzHover;
    const on = (kind, axis) => H && H.kind === kind && H.axis === axis;
    g.lineCap = 'round';
    // 바깥 원 = 전체 크기
    g.strokeStyle = on('s', null) ? '#f59e0b' : 'rgba(15,23,42,.45)'; g.lineWidth = on('s', null) ? 3 : 1.6;
    g.beginPath(); g.arc(pv[0], pv[1], z.ring, 0, 2 * Math.PI); g.stroke();
    for (let k = 0; k < 3; k++) {
      const q = ax[k]; if (!q) continue;
      const dx = q[0] - pv[0], dy = q[1] - pv[1], len = Math.hypot(dx, dy); if (len < 6) continue;
      const ux = dx / len, uy = dy / len, hot = on('g', k);
      g.strokeStyle = g.fillStyle = hot ? '#f59e0b' : AXC[k]; g.lineWidth = hot ? 4 : 2.6;
      g.beginPath(); g.moveTo(pv[0] + ux * 12, pv[1] + uy * 12); g.lineTo(q[0], q[1]); g.stroke();
      g.beginPath(); g.moveTo(q[0] + ux * 13, q[1] + uy * 13); g.lineTo(q[0] - uy * 6, q[1] + ux * 6); g.lineTo(q[0] + uy * 6, q[1] - ux * 6); g.closePath(); g.fill();
      const sq = [pv[0] + dx * 0.62, pv[1] + dy * 0.62], hs = on('s', k) ? 6.5 : 4.5;
      g.fillStyle = on('s', k) ? '#f59e0b' : AXC[k]; g.fillRect(sq[0] - hs, sq[1] - hs, hs * 2, hs * 2);
      g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(sq[0] - hs, sq[1] - hs, hs * 2, hs * 2);
      g.font = '700 11px Ubuntu, sans-serif'; g.fillStyle = AXC[k]; g.fillText('XYZ'[k], q[0] + ux * 16 - 4, q[1] + uy * 16 + 4);
    }
    g.fillStyle = on('g', null) ? 'rgba(245,158,11,.9)' : 'rgba(255,255,255,.85)'; g.strokeStyle = INK; g.lineWidth = 1.5;
    g.beginPath(); g.arc(pv[0], pv[1], 8, 0, 2 * Math.PI); g.fill(); g.stroke();
    g.lineCap = 'butt';
    if (H) {
      const txt = H.kind === 'g' ? (H.axis == null ? T('끌어서 옮기기 (화면 따라)', 'Drag to move (view plane)') : T('XYZ'[H.axis] + ' 방향으로 옮기기', 'Move along ' + 'XYZ'[H.axis]))
        : (H.axis == null ? T('끌어서 전체 크기 (밖 = 키우기, 안 = 줄이기)', 'Drag to scale all') : T('XYZ'[H.axis] + ' 방향으로 늘이기·줄이기', 'Scale along ' + 'XYZ'[H.axis]));
      g.font = '600 12px Ubuntu, "Malgun Gothic", sans-serif'; const w = g.measureText(txt).width + 10;
      g.fillStyle = 'rgba(15,23,42,.85)'; g.fillRect(pv[0] + 14, pv[1] + 14, w, 20); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(txt, pv[0] + 19, pv[1] + 24); g.textBaseline = 'alphabetic';
    }
  }

  // ── 고리 자르기 미리보기: 걸친 사각형 고리를 따라 노란 선
  function ringOf(a, b) {
    const out = [[a, b]], quads = new Set();
    for (let dir = 0; dir < 2; dir++) {
      let p = a, q = b, from = dir === 1 ? [...quads][0] : undefined;
      for (let n = 0; n < 1000; n++) {
        const fs = EADJ.get(ekey(p, q)) || [];
        const fi = fs.find(f => f !== from && !quads.has(f)); if (fi == null) break;
        const f = CAGE.f[fi]; if (f.length !== 4) break;
        const ip = f.indexOf(p), iq = f.indexOf(q);
        const [np, nq] = (ip + 1) % 4 === iq ? [f[(ip + 3) % 4], f[(iq + 1) % 4]] : [f[(ip + 1) % 4], f[(iq + 3) % 4]];
        quads.add(fi); if (ekey(np, nq) === ekey(a, b)) break;
        if (dir === 0) out.push([np, nq]); else out.unshift([np, nq]);
        from = fi; p = np; q = nq;
      }
      if (!quads.size) break;
    }
    return { edges: out, quads };
  }
  function drawRing(g, pp) {
    const [a, b] = hoverEdge, { edges, quads } = ringOf(a, b); if (!quads.size) return;
    const ts = cutN > 1 ? Array.from({ length: cutN }, (_, k) => (k + 1) / (cutN + 1)) : [cutT];
    const pos = edges.map(([p, q]) => ts.map(t => { const P3 = CAGE.v[p].map((x, k) => x + (CAGE.v[q][k] - x) * t); return proj(P3); }));
    // 이웃한 고리 모서리끼리 (같은 사각형을 지나는 것만) 잇기
    g.strokeStyle = '#facc15'; g.lineWidth = 2.2;
    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        const [p1, q1] = edges[i], [p2, q2] = edges[j];
        const share = [...quads].some(fi => { const f = CAGE.f[fi]; return f.includes(p1) && f.includes(q1) && f.includes(p2) && f.includes(q2); });
        if (!share) continue;
        ts.forEach((_, k) => { const A = pos[i][k], B = pos[j][k]; if (A && B) { g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); } });
      }
    }
    const txt = T('고리 자르기 ', 'Loop cut ') + cutN + T(' 줄 — 휠/+− 줄 수, 누르면 자름, Esc 취소', ' — wheel/+− count, click to cut, Esc cancels');
    g.font = '600 13px Ubuntu, "Malgun Gothic", sans-serif'; const w = g.measureText(txt).width + 14, r = OV.getBoundingClientRect();
    g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(8, r.height - 34, w, 24); g.strokeStyle = '#ca8a04'; g.strokeRect(8, r.height - 34, w, 24); g.fillStyle = INK; g.textBaseline = 'middle'; g.fillText(txt, 15, r.height - 22); g.textBaseline = 'alphabetic';
  }

  // ── 칼: 점(꼭짓점) 또는 모서리 위 자리를 차례로 찍음
  function knifeSnap(pt) {
    const pp = P(); const i = pickVert(pt, pp);
    if (i >= 0 && Math.hypot(pp[i][0] - pt[0], pp[i][1] - pt[1]) < 10) return { v: i, s: pp[i] };
    const h = pickEdge(pt, pp); if (!h) return null;
    const [[a, b], t] = h, A = CAGE.v[a], B = CAGE.v[b], P3 = A.map((x, k) => x + (B[k] - x) * t);
    return { e: [a, b], at: Math.round(t * 1000) / 1000, s: proj(P3) };
  }
  const kPos = (k, pp) => (k.v != null ? pp[k.v] : (() => { const [a, b] = k.e, A = CAGE.v[a], B = CAGE.v[b]; return proj(A.map((x, i) => x + (B[i] - x) * k.at)); })());
  function drawKnife(g, pp) {
    const pts = knife.pts.map(k => kPos(k, pp)).concat(knife.hov && knife.hov.s ? [knife.hov.s] : []);
    g.strokeStyle = '#facc15'; g.lineWidth = 2.2; g.setLineDash([6, 3]);
    g.beginPath(); pts.forEach((p, i) => { if (!p) return; i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke(); g.setLineDash([]);
    pts.forEach((p, i) => { if (!p) return; g.fillStyle = i < knife.pts.length ? '#ca8a04' : '#facc15'; g.beginPath(); g.arc(p[0], p[1], 4.5, 0, 2 * Math.PI); g.fill(); });
    const txt = T('칼: 모서리·점을 차례로 찍기 (' + knife.pts.length + '개) — Enter/오른쪽 = 자르기, Esc 취소', 'Knife: click edges/vertices in order (' + knife.pts.length + ') — Enter/right = cut, Esc cancels');
    g.font = '600 13px Ubuntu, "Malgun Gothic", sans-serif'; const w = g.measureText(txt).width + 14, r = OV.getBoundingClientRect();
    g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(8, r.height - 34, w, 24); g.strokeStyle = '#ca8a04'; g.strokeRect(8, r.height - 34, w, 24); g.fillStyle = INK; g.textBaseline = 'middle'; g.fillText(txt, 15, r.height - 22); g.textBaseline = 'alphabetic';
  }
  function knifeStart() { if (!editing()) return; endModal(false); cutPick = false; knife = { pts: [], hov: null }; status(T('칼: 자를 면의 모서리(또는 점)를 차례로 누르세요', 'Knife: click edges or vertices across the face')); panel(); draw(); }
  function knifeEnd(ok) {
    if (!knife) return; const pts = knife.pts.map(k => (k.v != null ? { v: k.v } : { e: k.e, at: k.at })); knife = null;
    if (ok && pts.length >= 2) send({ op: 'knife', pts }); else if (ok) status(T('칼: 점을 두 개 이상 찍어야 합니다', 'Knife: need at least two points'));
    panel(); draw();
  }
  function cutStart() { if (!editing()) return; endModal(false); knife = null; cutPick = true; status(T('고리 자르기: 자를 모서리 위에 마우스를 올리고 누르세요 (휠 = 줄 수)', 'Loop cut: hover an edge and click (wheel = count)')); panel(); draw(); }
  function subdivSel() { const fs = facesOfSel(); if (!fs.length) { status(T('나눌 면을 고르세요 (면 단추 또는 3)', 'Select faces to subdivide (Face / 3)')); return; } send({ op: 'subdiv', faces: fs }); }
  function hitElem(pt) {   // 누른 자리의 점·모서리·면 (지금 고르기 방식대로)
    const pp = P();
    if (mode === 'v') { const i = pickVert(pt, pp); return i >= 0 ? { set: 'v', k: i } : null; }
    if (mode === 'e') { const h = pickEdge(pt, pp); return h ? { set: 'e', k: ekey(h[0][0], h[0][1]) } : null; }
    const [fi] = pickFace(pt, pp); return fi >= 0 ? { set: 'f', k: fi } : null;
  }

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
    if (mode === 'v') { const i = pickVert(pt, pp); if (i >= 0) { tog(sel.v, i); if (sel.v.has(i)) actV = i; } }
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
    if (h.then === 'g_normal' && Array.isArray(h.verts) && h.verts.length && cmdExtrude != null) {   // 글 명령: 화면 모달 없이 법선 방향으로 바로
      const d = cmdExtrude; cmdExtrude = null; pend = null;
      send({ op: 'xbegin', verts: h.verts, mode: 'gm' }); send({ op: 'xform', kind: 'g', d: h.normal.map(x => x * d) }); send({ op: 'xend' });
      return;
    }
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
    modal = { kind, verts, pivot, axis: o && o.axis != null ? o.axis : null, vec: (o && o.vec) || null, num: '', start: o && o.start ? o.start.slice() : mouse ? mouse.slice() : null, cur: mouse ? mouse.slice() : null, each: false, seg: 1, drag: !!(o && o.drag) };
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
    if (cutPick) { cutN = Math.max(1, Math.min(32, cutN + (s < 0 ? 1 : -1))); panel(); draw(); return; }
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
      if (modal) { stop(e); if (!modal.drag) endModal(e.button === 0); return; }
      if (knife) {
        if (e.button === 2) { stop(e); knifeEnd(true); return; }
        if (e.button !== 0) return;
        stop(e); const k = knifeSnap(mouse); if (k) { const last = knife.pts[knife.pts.length - 1]; if (!(last && JSON.stringify(last.v != null ? last.v : last.e) === JSON.stringify(k.v != null ? k.v : k.e) && (k.v != null || Math.abs(last.at - k.at) < 1e-3))) knife.pts.push(k); }
        draw(); panel(); return;
      }
      if (e.button !== 0) return;
      stop(e); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      if (cutPick) {
        const h = pickEdge(mouse, P()); cutPick = false; hoverEdge = null;
        if (h) send(cutN > 1 ? { op: 'loopcut', edge: h[0], n: cutN } : { op: 'loopcut', edge: h[0], at: Math.round(h[1] * 20) / 20 || 0.5 }); else status(T('고리 자르기 취소', 'Loop cut cancelled'));
        panel(); draw(); return;
      }
      const gz = gizmoHit(mouse);
      if (gz) { gzHover = null; startModal(gz.kind, { axis: gz.axis, drag: true, start: mouse }); return; }
      down = { p: mouse.slice(), e, hit: hitElem(mouse) };
    }, true);
    cv.addEventListener('pointermove', e => {
      if (!editing()) return;
      mouse = local(e);
      if (modal) { stop(e); modal.cur = mouse.slice(); if (!modal.start) modal.start = mouse.slice(); pushModal(); return; }
      if (down) {
        stop(e);
        if (Math.hypot(mouse[0] - down.p[0], mouse[1] - down.p[1]) > 5) {
          if (down.hit) {   // 점·모서리·면을 누른 채 끌기 = 그것을 옮기기 (안 고른 것이면 그것만 고르고)
            const { set, k } = down.hit, S2 = sel[set];
            if (!S2.has(k)) { if (!(down.e.shiftKey || down.e.ctrlKey)) { sel.v.clear(); sel.e.clear(); sel.f.clear(); } S2.add(k); }
            if (set === 'v') actV = k;
            const st = down.p; down = null; box = null; panel(); startModal('g', { drag: true, start: st });
            if (modal) { modal.cur = mouse.slice(); pushModal(); }
            return;
          }
          box = [down.p[0], down.p[1], mouse[0], mouse[1]]; draw();
        }
        return;
      }
      if (knife) { knife.hov = knifeSnap(mouse); draw(); return; }
      if (!cutPick) { const h = gizmoHit(mouse), k = h ? h.kind + h.axis : ''; if (k !== (gzHover ? gzHover.kind + gzHover.axis : '')) { gzHover = h; cv.style.cursor = h ? 'grab' : ''; draw(); } }
      if (cutPick || mode === 'e') { const h = pickEdge(mouse, P()), k = h ? ekey(h[0][0], h[0][1]) : ''; if (k !== (hoverEdge ? ekey(hoverEdge[0], hoverEdge[1]) : '')) { hoverEdge = h ? h[0] : null; draw(); } }
    }, true);
    cv.addEventListener('pointerup', e => {
      if (!editing()) return;
      if (modal && modal.drag) { stop(e); endModal(true); return; }
      if (e.button !== 0 && !down) return;
      stop(e);
      if (down) { if (box) boxSelect(box, e.shiftKey || e.ctrlKey); else clickSelect(down.e); }
      down = null; box = null; draw();
    }, true);
    cv.addEventListener('wheel', e => { if (!editing() || !(modal || cutPick)) return; stop(e); wheelModal(e.deltaY > 0 ? 1 : -1); }, { capture: true, passive: false });
    cv.addEventListener('contextmenu', e => { if (editing() && (modal || knife)) stop(e); }, true);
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
    if (cutPick && k === 'Escape') { stop(e); cutPick = false; hoverEdge = null; panel(); draw(); return; }
    if (cutPick && (k === '+' || k === '=' || k === '-')) { stop(e); cutN = Math.max(1, Math.min(32, cutN + (k === '-' ? -1 : 1))); panel(); draw(); return; }
    if (knife) {
      if (k === 'Escape') { stop(e); knifeEnd(false); return; }
      if (k === 'Enter' || k === ' ') { stop(e); knifeEnd(true); return; }
      if (k === 'Backspace') { stop(e); knife.pts.pop(); draw(); panel(); return; }
      return;
    }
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
    if (K === 'k' && !e.altKey) { stop(e); knifeStart(); return; }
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
      PN.style.cssText = 'position:absolute;top:6px;left:50%;transform:translateX(-50%);z-index:6;background:rgba(255,255,255,.96);color:#0f172a;border:1px solid #94a3b8;border-radius:3px;padding:3px 6px;font-size:12.5px;display:flex;flex-direction:column;gap:3px;width:max-content;max-width:calc(100% - 12px)';
      view.appendChild(PN);
      PN.addEventListener('pointerdown', e => e.stopPropagation());
    }
    const c = CAGE, vs = [...vertsOfSel()];
    const piv = vs.length ? [0, 1, 2].map(k => vs.reduce((s, i) => s + c.v[i][k], 0) / vs.length) : null;
    const b = (lab, on, fn, tip) => { const x = document.createElement('button'); x.textContent = lab; x.title = tip || ''; x.style.cssText = `border:1px solid #94a3b8;border-radius:3px;padding:1px 7px;cursor:pointer;background:${on ? '#fed7aa' : '#fff'};font:inherit`; x.onclick = fn; return x; };
    PN.textContent = '';
    const row1 = document.createElement('div'), row2 = document.createElement('div');
    [row1, row2].forEach(r => { r.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap'; });
    PN.append(row1, row2);
    const PN0 = PN; PN = row1;
    const nm = document.createElement('b'); nm.textContent = c.name + T(' 편집', ' Edit'); PN.append(nm);
    PN.append(b(T('점', 'Vertex'), mode === 'v', () => setMode('v'), '1'), b(T('모서리', 'Edge'), mode === 'e', () => setMode('e'), '2'), b(T('면', 'Face'), mode === 'f', () => setMode('f'), '3'));
    const lv = document.createElement('span'); lv.textContent = T(' 단계 ', ' Level ') + c.level; PN.append(lv,
      b('−', false, () => send({ op: 'level', n: Math.max(0, c.level - 1) }), 'Ctrl+0~4'), b('+', false, () => send({ op: 'level', n: Math.min(4, c.level + 1) }), 'Ctrl+0~4'));
    const mt = document.createElement('span'); mt.textContent = T(' 대칭 ', ' Mirror '); PN.append(mt);
    ['X', 'Y', 'Z'].forEach((a, k) => PN.append(b(a, c.mirror[k], () => send({ op: 'mirror', axis: k, on: !c.mirror[k] }), c.mirror[k]
      ? T(a + ' 대칭 켜짐 — ' + a + '=0 평면을 거울로, + 쪽 반만 고치면 − 쪽이 똑같이 따라옵니다. 다시 누르면 끄고 양쪽을 실제 점으로 펼침', a + ' mirror ON — edit the + half, the − half follows. Click again to turn off and keep both halves')
      : T(a + ' 대칭 켜기 — ' + a + '=0 평면에서 잘라 + 쪽만 남기고, 고치는 대로 − 쪽에 거울처럼 비칩니다 (사람 얼굴·차체처럼 좌우가 같은 모양)', 'Mirror about ' + a + '=0 — keeps the + half and reflects edits to the − half'))));
    if (piv) {   // 고른 것의 가운데를 숫자로 옮기기
      const sp = document.createElement('span'); sp.textContent = (vs.length === 1 ? T(' 점 ', ' Vertex ') + (vs[0] + 1) : T(' 가운데', ' Median')) + ' '; PN.append(sp);
      const ins = piv.map((x, k) => { const i = document.createElement('input'); i.value = (+x.toFixed(3)).toString(); i.title = 'XYZ'[k]; i.style.cssText = 'width:62px;font:inherit;padding:0 3px;border:1px solid #94a3b8'; return i; });
      const go = () => { const t = ins.map(i => +i.value); if (t.some(x => !isFinite(x))) return; send({ op: 'xbegin', verts: vs }); send({ op: 'xform', kind: 'g', d: t.map((x, k) => x - piv[k]) }); send({ op: 'xend' }); };
      ins.forEach(i => { i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } e.stopPropagation(); }; PN.append(i); });
    }
    PN.append(b(T('비례', 'Prop'), PROP.on, () => { PROP.on = !PROP.on; if (!PROP.r) PROP.r = sceneSize() * 0.3; panel(); }, T('비례 편집 (O) — G·R·S 중 휠로 반경', 'Proportional editing (O), wheel = radius')));
    PN.append(b(T('끝 (Tab)', 'Done (Tab)'), false, () => toggleEdit()));
    // 둘째 줄: 마우스로 하는 고치기·쪼개기 (키보드 없이도)
    PN = row2;
    const sep = () => { const s = document.createElement('span'); s.textContent = '|'; s.style.opacity = '.35'; return s; };
    const has = vs.length > 0, need = fn => () => { if (!vertsOfSel().size) { status(T('먼저 점·모서리·면을 고르세요', 'Select something first')); return; } fn(); };
    const lab = t => { const s = document.createElement('span'); s.textContent = t; s.style.cssText = 'font-weight:600;color:#475569'; return s; };
    PN.append(lab(T('고치기', 'Edit')),
      b(T('옮기기', 'Move'), modal && modal.kind === 'g', need(() => startModal('g')), T('G — 또는 손잡이 화살표를 끌기', 'G — or drag the gizmo arrows')),
      b(T('돌리기', 'Rotate'), modal && modal.kind === 'r', need(() => startModal('r')), 'R'),
      b(T('크기', 'Scale'), modal && modal.kind === 's', need(() => startModal('s')), T('S — 또는 손잡이 네모·바깥 원을 끌기', 'S — or drag the gizmo squares / outer ring')),
      b(T('밀어내기', 'Extrude'), false, () => { const fs = facesOfSel(); if (!fs.length) { status(T('밀어낼 면을 고르세요', 'Select faces to extrude')); return; } pend = { num: '', done: null, at: performance.now() }; setTimeout(() => { if (pend && performance.now() - pend.at > 2900) pend = null; }, 3000); send({ op: 'extrude', faces: fs }); }, T('E — 고른 면을 밀어냄, 마우스로 거리', 'E — extrude selected faces')),
      b(T('안쪽 넣기', 'Inset'), false, () => { const fs = facesOfSel(); if (!fs.length) { status(T('안쪽 넣을 면을 고르세요', 'Select faces to inset')); return; } const s2 = new Set(); fs.forEach(fi => CAGE.f[fi].forEach(i => s2.add(i))); startModal('i', { verts: [...s2], faces: fs }); }, 'I'),
      b(T('모서리 깎기', 'Bevel'), false, () => { const es = edgesOfSel(); if (!es.length) { status(T('깎을 모서리를 고르세요', 'Select edges to bevel')); return; } startModal('b', { verts: [...new Set(es.flat())], edges: es }); }, 'Ctrl+B'),
      sep(), lab(T('쪼개기', 'Split')),
      b(T('고리 자르기', 'Loop Cut'), cutPick, () => (cutPick ? (cutPick = false, hoverEdge = null, panel(), draw()) : cutStart()), T('Ctrl+R — 모서리를 누르면 그 둘레를 한 바퀴 자름', 'Ctrl+R — click an edge to cut the ring around it')));
    const nIn = document.createElement('input'); nIn.type = 'number'; nIn.min = 1; nIn.max = 32; nIn.value = cutN; nIn.title = T('고리 자르기 줄 수 (휠로도)', 'Number of loop cuts (wheel too)');
    nIn.style.cssText = 'width:40px;font:inherit;padding:0 2px;border:1px solid #94a3b8';
    nIn.onchange = () => { cutN = Math.max(1, Math.min(32, Math.round(+nIn.value) || 1)); draw(); }; nIn.onkeydown = e => e.stopPropagation();
    PN.append(nIn, lab(T('줄', '×')),
      b(T('면 나누기', 'Subdivide'), false, subdivSel, T('고른 면을 4개로 (블렌더 Subdivide)', 'Split selected faces into 4')),
      b(T('칼', 'Knife'), !!knife, () => (knife ? knifeEnd(true) : knifeStart()), T('K — 모서리·점을 차례로 찍어 면을 가름, 다시 누르거나 Enter 로 자름', 'K — click edges/vertices to cut faces, Enter to apply')),
      sep(), lab(T('정렬', 'Align')),
      ...[0, 1, 2].map(k => b('XYZ'[k], false, need(() => alignSel(k)), T('고른 점들의 ' + 'XYZ'[k] + ' 를 기준 점(보라 원, 마지막에 누른 점)과 같게 — 기준 점이 없으면 가운데 값', 'Make the selected vertices share the ' + 'XYZ'[k] + ' of the reference vertex (purple ring, last clicked) — median if none'))),
      sep(),
      b(T('날카롭게', 'Crease'), false, need(() => send({ op: 'crease', edges: edgesOfSel() })), 'Shift+E'),
      b(T('지우기', 'Delete'), false, need(() => { const items = mode === 'v' ? [...sel.v] : mode === 'e' ? [...sel.e].map(s => s.split('_').map(Number)) : [...sel.f]; send({ op: 'delete', mode, items }); sel.v.clear(); sel.e.clear(); sel.f.clear(); }), 'X / Delete'));
    if (!has && !cutPick && !knife) { const h = document.createElement('span'); h.textContent = T('← 점·모서리·면을 눌러 고르면 손잡이가 나옵니다 (누른 채 끌면 바로 옮김)', '← pick vertices/edges/faces to get the gizmo (press-drag moves directly)'); h.style.cssText = 'color:#64748b;font-size:11.5px'; PN.append(h); }
    PN = PN0;
  }

  // 정렬: 고른 점들의 한 축 값을 기준 점(actV) 또는 주어진 값으로 (대표님 12/25 "기준점을 하나 잡고 Y축 정렬")
  function alignSel(k, value) {
    const vs = [...vertsOfSel()]; if (!vs.length || !CAGE) return null;
    let val = value;
    if (val == null) val = actV >= 0 && actV < CAGE.v.length && (mode !== 'v' || sel.v.has(actV)) ? CAGE.v[actV][k] : vs.reduce((s2, i) => s2 + CAGE.v[i][k], 0) / vs.length;
    send({ op: 'align', verts: vs, axis: k, value: val });
    return { n: vs.length, val };
  }

  window.SWSubD = {
    state: () => ST, mode: () => mode, sel: () => ({ v: [...sel.v], e: [...sel.e], f: [...sel.f] }),
    setMode, select: (m, items) => { setMode(m); sel.v.clear(); sel.e.clear(); sel.f.clear(); (items || []).forEach(x => (m === 'v' ? sel.v : m === 'e' ? sel.e : sel.f).add(x)); panel(); draw(); },
    project: p => proj(p), modal: () => modal, toggleEdit, prop: () => Object.assign({}, PROP),
    gizmo: () => { const z = gizmo(); return z && { pivot: z.pivot, pv: z.pv, ax: z.ax, ring: z.ring }; }, cutStart, knifeStart, knifeEnd, subdiv: subdivSel, setCuts: n => { cutN = n; }, align: alignSel, active: () => actV,
  };

  /* ── 글 명령 subd … (대표님 12/25 "이 기능도 커맨드로 다 제어 가능한 거야? 화면 안 보고 커맨드만으로 형상을 이해하면서 제어" — 164번 APDL 방식에 맞춤)
     번호는 1부터(점 1~N, 면 1~M), 모서리는 "점-점"(예 3-7). 고르기는 nsel 처럼 s 새로 · r 좁히기 · a 더하기 · u 빼기.
     모델을 바꾸는 명령은 끝난 뒤 바뀐 점 수·면 수·범위를 글로 돌려줌 → 화면을 보지 않고도 확인. subd write 로 OBJ 파일, subd read 로 다시 읽기. */
  if (SW.defCommand) {
    const ERR = (ko, e2) => new Error(T(ko, e2));
    const f3 = v => (+v).toFixed(3);
    const sleep = ms => new Promise(ok => setTimeout(ok, ms));
    const num = (v, what) => { const x = Number(String(v).replace(/mm$|°$|deg$/i, '')); if (!isFinite(x)) throw ERR(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`); return x; };
    const vec = (v, what) => { const f = String(v || '').split(',').map(Number); if (f.length === 1 && isFinite(f[0])) return [f[0], f[0], f[0]]; if (f.length !== 3 || f.some(x => !isFinite(x))) throw ERR(`${what}: x,y,z 꼴로 (예 0,0,10)`, `${what}: write x,y,z (e.g. 0,0,10)`); return f; };
    const ids1 = s => { const o = []; String(s || '').split(/[,\s]+/).forEach(t => { if (!t) return; const m = /^(\d+)(?:-(\d+))?$/.exec(t); if (!m) throw ERR(`번호: ${t} (예 1-4,7)`, `ids: ${t} (e.g. 1-4,7)`); for (let i = +m[1]; i <= (m[2] != null ? +m[2] : +m[1]); i++) o.push(i - 1); }); return o; };
    const edgeTok = t => { const m = /^(\d+)-(\d+)(?:@([\d.]+))?$/.exec(String(t)); if (!m) throw ERR(`모서리: ${t} (예 3-7 또는 3-7@0.25)`, `edge: ${t} (e.g. 3-7 or 3-7@0.25)`); return { a: +m[1] - 1, b: +m[2] - 1, at: m[3] != null ? +m[3] : null }; };
    const fmt1 = a => { a = [...a].sort((x, y) => x - y).map(i => i + 1); const o = []; for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; o.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j + 1; } return o.join(','); };
    const bb = pts => { if (!pts.length) return '-'; const lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; pts.forEach(p => p.forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); })); return `[${lo.map(f3).join(', ')}] ~ [${hi.map(f3).join(', ')}]`; };
    const fc = f => [0, 1, 2].map(k => f.reduce((s2, i) => s2 + CAGE.v[i][k], 0) / f.length);
    const fn = f => { let n = [0, 0, 0]; for (let i = 0; i < f.length; i++) { const a = CAGE.v[f[i]], b2 = CAGE.v[f[(i + 1) % f.length]]; n[0] += (a[1] - b2[1]) * (a[2] + b2[2]); n[1] += (a[2] - b2[2]) * (a[0] + b2[0]); n[2] += (a[0] - b2[0]) * (a[1] + b2[1]); } const L = Math.hypot(...n) || 1; return n.map(x => x / L); };
    const cv = (p, k) => (k === 'x' ? p[0] : k === 'y' ? p[1] : p[2]);
    const DIRS = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], back: [0, 1, 0], front: [0, -1, 0], top: [0, 0, 1], bottom: [0, 0, -1], 윗면: [0, 0, 1], 아랫면: [0, 0, -1], 오른쪽: [1, 0, 0], 왼쪽: [-1, 0, 0], 앞: [0, -1, 0], 뒤: [0, 1, 0] };
    const MODES = { s: 's', r: 'r', a: 'a', u: 'u', all: 'all', none: 'none', 새로: 's', 좁히기: 'r', 더하기: 'a', 빼기: 'u', 전부: 'all', 없음: 'none' };
    const KIND = { v: 'v', vert: 'v', point: 'v', 점: 'v', e: 'e', edge: 'e', 모서리: 'e', f: 'f', face: 'f', 면: 'f' };
    // 엔진 답 기다리기: 상태가 한 번 이상 더 오고 조용해질 때까지
    const settle = async (n0, ms = 4000) => { const t0 = performance.now(); while (stN <= n0 && performance.now() - t0 < ms) await sleep(30); let last = stN, q = performance.now(); while (performance.now() - q < 120 && performance.now() - t0 < ms) { await sleep(30); if (stN !== last) { last = stN; q = performance.now(); } } };
    const go = async (...msgs) => { const n0 = stN; msgs.forEach(m => send(m)); await settle(n0); };
    const act = () => { if (!ST || !ST.active || !CAGE) throw ERR('고치는 SubD 가 없습니다 — subd new cube 로 만들거나 subd edit <이름>', 'no SubD being edited — subd new cube, or subd edit <name>'); return CAGE; };
    const selV = () => [...vertsOfSel()];
    const needSel = () => { const v = selV(); if (!v.length) throw ERR('먼저 subd sel 로 점·모서리·면을 고르세요 (예 subd sel f s top)', 'select first with subd sel (e.g. subd sel f s top)'); return v; };
    const selText = () => { const vs = selV(); const nm = { v: T('점', 'vertices'), e: T('모서리', 'edges'), f: T('면', 'faces') }[mode]; const n = mode === 'v' ? sel.v.size : mode === 'e' ? sel.e.size : sel.f.size;
      const list = mode === 'v' ? fmt1(sel.v) : mode === 'f' ? fmt1(sel.f) : [...sel.e].slice(0, 40).map(k => k.split('_').map(x => +x + 1).join('-')).join(',') + (sel.e.size > 40 ? ' …' : '');
      return T(`고른 ${nm} ${n}개${n ? ' [' + list + ']' : ''} · 점 ${vs.length}개 범위 ${bb(vs.map(i => CAGE.v[i]))}`, `${n} ${nm} selected${n ? ' [' + list + ']' : ''} · ${vs.length} vertices, bounds ${bb(vs.map(i => CAGE.v[i]))}`); };
    const shape = () => { const c = CAGE; const op = EDGES.filter(([a, b2]) => (EADJ.get(ekey(a, b2)) || []).length < 2).length;
      return T(`${c.name}: 점 ${c.v.length} · 모서리 ${EDGES.length} · 면 ${c.f.length}${op ? ' · 열린 모서리 ' + op : ' · 닫힘'} · 범위 ${bb(c.v)} · 나누기 단계 ${c.level}${c.mirror.some(Boolean) ? ' · 대칭 ' + 'XYZ'.split('').filter((_, k) => c.mirror[k]).join('') + '(반쪽만 틀, 실제 형상은 양쪽)' : ''}`,
        `${c.name}: ${c.v.length} vertices · ${EDGES.length} edges · ${c.f.length} faces${op ? ' · ' + op + ' open edges' : ' · closed'} · bounds ${bb(c.v)} · level ${c.level}${c.mirror.some(Boolean) ? ' · mirror ' + 'XYZ'.split('').filter((_, k) => c.mirror[k]).join('') + ' (half cage, full shape)' : ''}`); };
    let m0 = '';
    const after = async (n0, what) => { await settle(n0); const m = msgOf(); const em = m && m !== m0 && !/마우스|mouse/i.test(m) ? m : ''; return { text: (what ? what + '\n' : '') + (em ? em + '\n' : '') + shape() + '\n' + selText(), keep: true }; };
    const msgOf = () => { try { return SW.state && SW.state().msg || ''; } catch (e) { return ''; } };
    // 고르기 조건
    function pickSet(kind, a, kv) {
      const c = CAGE, tol = kv.tol != null ? num(kv.tol, 'tol') : Math.max(1e-6, sceneSize() * 1e-4), k = String(a[0] || '').toLowerCase(), r = a.slice(1);
      const items = kind === 'v' ? c.v.map((p, i) => ({ key: i, p, vs: [i] })) : kind === 'f' ? c.f.map((f, i) => ({ key: i, p: fc(f), vs: f, f })) : EDGES.map(([p, q]) => ({ key: ekey(p, q), p: [0, 1, 2].map(j => (c.v[p][j] + c.v[q][j]) / 2), vs: [p, q] }));
      const inAll = (it, test) => (kind === 'v' || kind === 'f' && k !== 'where' && k !== 'loc' && k !== 'box' ? test(it.p) : it.vs.every(i => test(c.v[i])));
      if (k === 'id' || k === 'node' || k === '번호') { if (kind === 'e') { const S = new Set(r.join(',').split(',').filter(Boolean).map(t => { const e = edgeTok(t); return ekey(e.a, e.b); })); return items.filter(it => S.has(it.key)); } const S = new Set(ids1(r.join(','))); return items.filter(it => S.has(it.key)); }
      if (k === 'loc' || k === '좌표') { const ax = String(r[0] || '').toLowerCase(); if (!/^[xyz]$/.test(ax)) throw ERR('loc x|y|z 최소 [최대]', 'loc x|y|z min [max]'); const lo = num(r[1], 'min'), hi = r[2] != null ? num(r[2], 'max') : lo; return items.filter(it => (kind === 'f' ? it.vs : [it.key].length && kind === 'v' ? [it.key] : it.vs).every(i => { const v = cv(c.v[i], ax); return v >= Math.min(lo, hi) - tol && v <= Math.max(lo, hi) + tol; })); }
      if (k === 'box' || k === '상자') { const p0 = vec(r[0], 'box'), p1 = vec(r[1], 'box'); const t2 = p => [0, 1, 2].every(i => p[i] >= Math.min(p0[i], p1[i]) - tol && p[i] <= Math.max(p0[i], p1[i]) + tol); return items.filter(it => it.vs.every(i => t2(c.v[i]))); }
      if (k === 'where' || k === '조건') { ['x', 'y', 'z'].forEach(ax => { if (kv[ax] !== undefined) r.push(ax + '=' + String(kv[ax]).replace(/^=/, '')); }); const fs = r.map(t => { const m = /^([xyz])(<=|>=|==|=|<|>)(-?[\d.e+-]+)$/i.exec(t); if (!m) throw ERR(`조건: ${t} (예 z>20 x<=0)`, `condition: ${t} (e.g. z>20 x<=0)`); const ax = m[1].toLowerCase(), op = m[2], v0 = +m[3]; return p => { const v = cv(p, ax); return op === '<' ? v < v0 : op === '>' ? v > v0 : op === '<=' ? v <= v0 + tol : op === '>=' ? v >= v0 - tol : Math.abs(v - v0) <= tol; }; }); return items.filter(it => it.vs.every(i => fs.every(f => f(c.v[i])))); }
      if (k === 'near' || k === '가까운') { const q = vec(r[0], 'near'), n = Math.max(1, +(kv.n || r[1] || 1)); return items.map(it => ({ it, d: Math.hypot(...it.p.map((x, j) => x - q[j])) })).sort((x, y) => x.d - y.d).slice(0, n).map(x => x.it); }
      if (k === 'loop' || k === '고리') { if (kind !== 'e' && kind !== 'v') throw ERR('loop 은 모서리·점에서 (subd sel e s loop 3-7)', 'loop works for edges/vertices'); const e = edgeTok(r[0]); const L = edgeLoop(e.a, e.b); const S = new Set(L.map(([p, q]) => ekey(p, q))); if (kind === 'e') return items.filter(it => S.has(it.key)); const V = new Set(L.flat()); return items.filter(it => V.has(it.key)); }
      if (k === 'dir' || k === '방향' || DIRS[k]) { if (kind !== 'f') throw ERR('dir·top 등은 면에서 (subd sel f s top)', 'dir/top are for faces (subd sel f s top)'); const want = k === 'dir' || k === '방향' ? (DIRS[String(r[0] || '').toLowerCase()] || vec(r[0], 'dir')) : DIRS[k];
        const L0 = Math.hypot(...want) || 1, w = want.map(x => x / L0), cos = kv.cos != null ? num(kv.cos, 'cos') : 0.7;
        const fac = items.filter(it => fn(it.f).reduce((s2, x, j) => s2 + x * w[j], 0) >= cos);
        if (k === 'dir' || k === '방향' || !fac.length) return fac;
        const ext = Math.max(...fac.map(it => it.p.reduce((s2, x, j) => s2 + x * w[j], 0))), tol2 = Math.max(tol, sceneSize() * 0.01);
        return fac.filter(it => it.p.reduce((s2, x, j) => s2 + x * w[j], 0) >= ext - tol2); }
      throw ERR('고르기 조건: id 1-4 | loc x 25 [최대] | where z>20 | box x0,y0,z0 x1,y1,z1 | near x,y,z [n:1] | top|bottom|left|right|front|back | dir +z | loop 3-7', 'select by: id | loc | where | box | near | top… | dir +z | loop 3-7');
    }
    const D = SW.defCommand;
    D('subd', 'SubD', 'new|edit|done|info|sel|list|move|to|scale|rotate|align|extrude|inset|bevel|loopcut|subdiv|knife|crease|delete|fill|merge|mirror|level|write|read …',
      ['SubD(상자 당기기) 형상을 글로 — 만들기·고르기·목록·옮기기·정렬·쪼개기·대칭·파일 쓰기/읽기. 번호는 1부터, 모서리는 점-점. 예: subd new cube size:40; subd sel f s top; subd extrude 20; subd sel e s id 1-2; subd loopcut 1-2 n:3; subd info',
        'SubD box modeling by text — new · select · list · move · align · split · mirror · write/read. Numbers start at 1, edges are vertex-vertex. e.g. subd new cube size:40; subd sel f s top; subd extrude 20; subd loopcut 1-2 n:3; subd info'], async o => {
        const sub = String(o.pos[0] || 'info').toLowerCase(), a = o.pos.slice(1), kv = o.kv; m0 = msgOf();
        // ─ 만들기·들어가기·끝
        if (sub === 'new' || sub === '새로') { const prim = String(a[0] || 'cube').toLowerCase(); if (!['cube', 'cylinder', 'sphere', 'plane', 'torus'].includes(prim)) throw ERR('subd new cube|cylinder|sphere|plane|torus [size:50]', 'subd new cube|cylinder|sphere|plane|torus [size:50]');
          const n0 = stN; send({ op: 'new', prim, size: kv.size != null ? num(kv.size, 'size') : 50 }); await settle(n0); if (!ST || !ST.active) throw ERR(msgOf() || 'SubD 를 만들지 못했습니다 — Part 문서에서 (new part 먼저)', msgOf() || 'could not create — open a Part first (new part)');
          mode = 'v'; sel.v.clear(); sel.e.clear(); sel.f.clear(); actV = -1; return { text: shape() + T('\n— subd list v 로 점 좌표, subd sel f s top 처럼 고르기', '\n— subd list v for coordinates, select with e.g. subd sel f s top'), keep: true }; }
        if (sub === 'edit' || sub === '편집') { const list = (ST && ST.list) || []; const nm = a[0]; const hit = nm ? list.find(x => x.name.toLowerCase() === String(nm).toLowerCase()) : list.length === 1 ? list[0] : list.find(x => x.id === (ST && ST.sel));
          if (!hit) throw ERR(`SubD 를 못 찾음 — 있는 것: ${list.map(x => x.name).join(', ') || '없음'}`, `no such SubD — have: ${list.map(x => x.name).join(', ') || 'none'}`); await go({ op: 'edit', id: hit.id }); act(); return { text: shape(), keep: true }; }
        if (sub === 'done' || sub === 'exit' || sub === '끝') { if (ST && ST.active) { endModal(false); await go({ op: 'exit' }); } return { text: T('SubD 편집을 마쳤습니다', 'SubD edit finished'), keep: true }; }
        act();
        // ─ 읽기
        if (sub === 'info' || sub === '정보') return { text: shape() + '\n' + selText() + '\n' + (() => { const cnt = {}; Object.entries({ top: [0, 0, 1], bottom: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], back: [0, 1, 0], front: [0, -1, 0] }).forEach(([nm, w]) => { cnt[nm] = CAGE.f.filter(f => fn(f).reduce((s2, x, j) => s2 + x * w[j], 0) >= 0.7).length; }); return T('면 방향별 수: ', 'faces by direction: ') + Object.entries(cnt).map(([k2, v]) => k2 + ' ' + v).join(' · '); })() };
        if (sub === 'list' || sub === '목록') { const kind = KIND[String(a[0] || 'v').toLowerCase()]; if (!kind) throw ERR('subd list v|e|f [sel]', 'subd list v|e|f [sel]'); const only = a[1] === 'sel' || a[1] === '고른것';
          const vs = new Set(selV()); let rows;
          if (kind === 'v') rows = CAGE.v.map((p, i) => (!only || vs.has(i) ? `${i + 1}\t${p.map(f3).join('\t')}` : null)).filter(Boolean);
          else if (kind === 'f') rows = CAGE.f.map((f, i) => (!only || facesOfSel().includes(i) ? `${i + 1}\t[${f.map(x => x + 1).join(' ')}]\t${T('가운데', 'ctr')} ${fc(f).map(f3).join(',')}\t${T('법선', 'n')} ${fn(f).map(x => x.toFixed(2)).join(',')}` : null)).filter(Boolean);
          else { const es = only ? edgesOfSel() : EDGES; const cr = new Map((CAGE.cr || []).map(x => [ekey(x[0], x[1]), x[2]])); rows = es.map(([p, q]) => `${p + 1}-${q + 1}\t${T('길이', 'len')} ${f3(Math.hypot(...[0, 1, 2].map(j => CAGE.v[p][j] - CAGE.v[q][j])))}${cr.get(ekey(p, q)) ? '\t' + T('크리스 ', 'crease ') + cr.get(ekey(p, q)) : ''}${(EADJ.get(ekey(p, q)) || []).length < 2 ? T('\t열림', '\topen') : ''}`); }
          const sz = Math.max(1, Math.min(2000, +(kv.size || 200))), pg = Math.max(1, +(kv.page || 1)), np = Math.ceil(rows.length / sz) || 1;
          const head = kind === 'v' ? T('번호\tx\ty\tz', 'id\tx\ty\tz') : kind === 'f' ? T('번호\t점\t가운데\t법선', 'id\tverts\tcenter\tnormal') : T('모서리(점-점)\t길이', 'edge(v-v)\tlength');
          return { text: head + '\n' + rows.slice((pg - 1) * sz, pg * sz).join('\n') + (np > 1 ? T(`\n— ${pg}/${np} 쪽 (page:${pg + 1})`, `\n— page ${pg}/${np} (page:${pg + 1})`) : '') }; }
        // ─ 고르기
        if (sub === 'sel' || sub === '고르기') { const kind = KIND[String(a[0] || '').toLowerCase()]; const m = MODES[String(a[1] || 's').toLowerCase()];
          if (!kind || !m) throw ERR('subd sel v|e|f s|r|a|u|all|none <조건> — 예 subd sel f s top · subd sel v s where z>20 · subd sel e s id 1-2,3-4', 'subd sel v|e|f s|r|a|u|all|none <by> — e.g. subd sel f s top');
          if (kind !== mode) { const keep = m === 'r' || m === 'a' || m === 'u'; setMode(kind); if (!keep) { sel.v.clear(); sel.e.clear(); sel.f.clear(); } }
          const S = sel[kind];
          if (m === 'all') { S.clear(); (kind === 'v' ? CAGE.v.map((_, i) => i) : kind === 'f' ? CAGE.f.map((_, i) => i) : EDGES.map(([p, q]) => ekey(p, q))).forEach(x => S.add(x)); }
          else if (m === 'none') S.clear();
          else { const hit = pickSet(kind, a.slice(2), kv).map(it => it.key); if (m === 's') { S.clear(); hit.forEach(x => S.add(x)); } else if (m === 'a') hit.forEach(x => S.add(x)); else if (m === 'u') hit.forEach(x => S.delete(x)); else { const H = new Set(hit); [...S].forEach(x => { if (!H.has(x)) S.delete(x); }); } }
          if (kv.ref != null) actV = ids1(kv.ref)[0]; else if (kind === 'v' && S.size === 1) actV = [...S][0];
          panel(); draw(); return { text: selText() + (kind === 'v' && actV >= 0 ? T(` · 기준 점 ${actV + 1}`, ` · reference vertex ${actV + 1}`) : '') }; }
        // ─ 옮기기·크기·돌리기 (고른 것)
        const xf = async (params, what) => { const vs = needSel(); const n0 = stN; const pv = kv.about != null ? vec(kv.about, 'about') : null; const prop = kv.prop != null ? num(kv.prop, 'prop') : null;
          send({ op: 'xbegin', verts: vs }); send(Object.assign({ op: 'xform' }, params, pv ? { pv } : {}, prop ? { prop } : {})); send({ op: 'xend' }); return after(n0, what); };
        if (sub === 'move' || sub === '옮기기') { const d = vec(a[0], 'move dx,dy,dz'); if (String(a[0]).split(',').length !== 3) throw ERR('subd move dx,dy,dz (예 0,0,10)', 'subd move dx,dy,dz'); return xf({ kind: 'g', d }, T(`옮김 ${d.map(f3).join(', ')}`, `moved ${d.map(f3).join(', ')}`)); }
        if (sub === 'to' || sub === '자리') { const vs = needSel(); const t = vec(a[0], 'to x,y,z'); const c0 = [0, 1, 2].map(k => vs.reduce((s2, i) => s2 + CAGE.v[i][k], 0) / vs.length); const d = t.map((x, k) => x - c0[k]); return xf({ kind: 'g', d }, T(`가운데를 ${t.map(f3).join(', ')} 로`, `median to ${t.map(f3).join(', ')}`)); }
        if (sub === 'scale' || sub === '크기') { const f = vec(a[0], 'scale f | fx,fy,fz'); return xf({ kind: 's', f }, T(`크기 ×${f.map(x => +x.toFixed(4)).join(', ')}`, `scaled ×${f.map(x => +x.toFixed(4)).join(', ')}`)); }
        if (sub === 'rotate' || sub === '돌리기') { const axT = String(a[0] || '').toLowerCase(); const axis = DIRS['+' + axT] || (axT ? vec(axT, 'axis') : null); if (!axis || a[1] == null) throw ERR('subd rotate x|y|z|ax,ay,az 각도 [about:x,y,z]', 'subd rotate x|y|z|ax,ay,az deg [about:x,y,z]'); const deg = num(a[1], 'deg'); return xf({ kind: 'r', axis, ang: deg * Math.PI / 180 }, T(`돌림 ${deg}°`, `rotated ${deg}°`)); }
        if (sub === 'align' || sub === '정렬') { const k = 'xyz'.indexOf(String(a[0] || '').toLowerCase()); if (k < 0) throw ERR('subd align x|y|z [ref:<점번호>|min|max|mid|<값>]', 'subd align x|y|z [ref:<vertex>|min|max|mid|<value>]'); const vs = needSel(); const ref = kv.ref != null ? String(kv.ref) : a[1] != null ? String(a[1]) : null; let val;
          if (ref == null) val = actV >= 0 ? CAGE.v[actV][k] : vs.reduce((s2, i) => s2 + CAGE.v[i][k], 0) / vs.length;
          else if (/^(min|max|mid)$/i.test(ref)) { const L = vs.map(i => CAGE.v[i][k]); val = /min/i.test(ref) ? Math.min(...L) : /max/i.test(ref) ? Math.max(...L) : L.reduce((s2, x) => s2 + x, 0) / L.length; }
          else if (/^v?\d+$/i.test(ref) && kv.ref != null) { const i = +ref.replace(/^v/i, '') - 1; if (!CAGE.v[i]) throw ERR(`점 ${ref} 없음`, `no vertex ${ref}`); val = CAGE.v[i][k]; }
          else val = num(ref, 'ref');
          const n0 = stN; send({ op: 'align', verts: vs, axis: k, value: val }); return after(n0, T(`점 ${vs.length}개의 ${'XYZ'[k]} = ${f3(val)}`, `${vs.length} vertices ${'XYZ'[k]} = ${f3(val)}`)); }
        // ─ 면·모서리 고치기
        if (sub === 'extrude' || sub === '밀어내기') { const fs = facesOfSel(); if (!fs.length) throw ERR('밀어낼 면을 고르세요 (subd sel f s top)', 'select faces (subd sel f s top)'); const d = num(a[0] != null ? a[0] : 10, 'extrude'); cmdExtrude = d; const n0 = stN; send({ op: 'extrude', faces: fs }); await settle(n0); await settle(stN, 1500); cmdExtrude = null; return after(stN, T(`면 ${fs.length}개를 ${f3(d)} mm 밀어냄`, `extruded ${fs.length} faces by ${f3(d)} mm`)); }
        if (sub === 'inset' || sub === '안쪽') { const fs = facesOfSel(); if (!fs.length) throw ERR('안쪽 넣을 면을 고르세요', 'select faces'); const th = num(a[0] != null ? a[0] : 2, 'inset'); const s2 = new Set(); fs.forEach(fi => CAGE.f[fi].forEach(i => s2.add(i))); const n0 = stN; send({ op: 'xbegin', verts: [...s2], mode: 'inset', faces: fs }); send({ op: 'xform', th, each: a.includes('each') || a.includes('면마다') }); send({ op: 'xend' }); return after(n0, T(`안쪽 넣기 ${f3(th)} mm`, `inset ${f3(th)} mm`)); }
        if (sub === 'bevel' || sub === '깎기') { const es = edgesOfSel(); if (!es.length) throw ERR('깎을 모서리를 고르세요 (subd sel e s …)', 'select edges'); const w = num(a[0] != null ? a[0] : 2, 'bevel'); const seg = kv.seg != null ? Math.max(1, Math.min(2, +kv.seg)) : 1; const n0 = stN; send({ op: 'xbegin', verts: [...new Set(es.flat())], mode: 'bevel', edges: es }); send({ op: 'xform', w, seg }); send({ op: 'xend' }); sel.v.clear(); sel.e.clear(); sel.f.clear(); sig = ''; return after(n0, T(`모서리 ${es.length}개 깎기 ${f3(w)} mm, ${seg} 마디`, `beveled ${es.length} edges ${f3(w)} mm`)); }
        // ─ 쪼개기
        if (sub === 'loopcut' || sub === '고리자르기') { const e = edgeTok(a[0]); if (!EADJ.has(ekey(e.a, e.b))) throw ERR(`모서리 ${a[0]} 가 없습니다 — subd list e 로 확인`, `no edge ${a[0]} — see subd list e`); const n = kv.n != null ? Math.max(1, Math.min(32, +kv.n)) : 1; const at = kv.at != null ? num(kv.at, 'at') : e.at != null ? e.at : 0.5; const n0 = stN; send(n > 1 ? { op: 'loopcut', edge: [e.a, e.b], n } : { op: 'loopcut', edge: [e.a, e.b], at }); return after(n0, T(`고리 자르기 ${n}줄`, `loop cut ×${n}`)); }
        if (sub === 'subdiv' || sub === '면나누기') { const fs = facesOfSel(); if (!fs.length) throw ERR('나눌 면을 고르세요 (subd sel f s …)', 'select faces'); const times = Math.max(1, Math.min(3, +(kv.times || a[0] || 1))); const n0 = stN; send({ op: 'subdiv', faces: fs, times }); return after(n0, T(`면 ${fs.length}개 나눔`, `subdivided ${fs.length} faces`)); }
        if (sub === 'knife' || sub === '칼') { if (a.length < 2) throw ERR('subd knife <점|점-점@t> … (예 subd knife 1-2@0.5 3-4@0.5)', 'subd knife <v|v-v@t> …'); const pts = a.map(t => (/^\d+$/.test(t) ? { v: +t - 1 } : (() => { const e = edgeTok(t); return { e: [e.a, e.b], at: e.at != null ? e.at : 0.5 }; })())); const n0 = stN; send({ op: 'knife', pts }); return after(n0, ''); }
        // ─ 그 밖
        if (sub === 'crease' || sub === '날카롭게') { const es = edgesOfSel(); if (!es.length) throw ERR('모서리를 고르세요', 'select edges'); const n0 = stN; send(Object.assign({ op: 'crease', edges: es }, kv.w != null ? { w: num(kv.w, 'w') } : a[0] != null ? { w: num(a[0], 'w') } : {})); return after(n0, ''); }
        if (sub === 'delete' || sub === '지우기') { const items = mode === 'v' ? [...sel.v] : mode === 'e' ? [...sel.e].map(x => x.split('_').map(Number)) : [...sel.f]; if (!items.length) throw ERR('지울 것을 고르세요', 'select something'); const n0 = stN; send({ op: 'delete', mode, items }); sel.v.clear(); sel.e.clear(); sel.f.clear(); return after(n0, ''); }
        if (sub === 'fill' || sub === '메우기') { const n0 = stN; send({ op: 'fill', verts: needSel() }); return after(n0, ''); }
        if (sub === 'merge' || sub === '합치기') { const n0 = stN; send({ op: 'merge', verts: needSel() }); sel.v.clear(); sel.e.clear(); sel.f.clear(); return after(n0, ''); }
        if (sub === 'mirror' || sub === '대칭') { const k = 'xyz'.indexOf(String(a[0] || '').toLowerCase()); if (k < 0) throw ERR('subd mirror x|y|z on|off — 켜면 그 축=0 평면에서 잘라 + 쪽 반만 틀로 두고, 고치는 대로 − 쪽에 거울처럼 비침', 'subd mirror x|y|z on|off'); const on = !/^(off|끄기|0|false)$/i.test(String(a[1] || 'on')); const n0 = stN; send({ op: 'mirror', axis: k, on }); return after(n0, ''); }
        if (sub === 'level' || sub === '단계') { const n = Math.max(0, Math.min(4, +(a[0] || 2))); const n0 = stN; send({ op: 'level', n }); return after(n0, ''); }
        // ─ 파일 (164번 cdwrite/cdread 처럼): OBJ = 블렌더 등에서도 열림. 우리 값은 '# sd' 줄
        if (sub === 'write' || sub === '쓰기') { const c = CAGE, base = String(a[0] || c.name).replace(/\.obj$/i, '');
          const L = ['# Star CAD Craft SubD cage (subd write) — 점 번호 = v 줄 순서(1부터), 면 = f 줄. subd read ' + base + '.obj 로 다시 읽음', `# sd level ${c.level}`, `# sd mirror ${c.mirror.map(Number).join(' ')}`, `o ${c.name}`];
          c.v.forEach(p => L.push('v ' + p.map(x => +(+x).toFixed(6)).join(' '))); c.f.forEach(f => L.push('f ' + f.map(i => i + 1).join(' '))); (c.cr || []).forEach(x => L.push(`# sd crease ${x[0] + 1} ${x[1] + 1} ${x[2]}`));
          const name = base + '.obj'; let where = '';
          if (window.SWOut && SWOut.put) { const e = await SWOut.put(name, L.join('\n') + '\n', { kind: 'model', note: 'subd write' }); where = e && e.path ? ' → ' + e.path : T(' → 결과 보관함', ' → result store'); } else { SW.download && SW.download(name, L.join('\n') + '\n'); where = T(' → 내려받기', ' → download'); }
          return { text: T(`틀을 파일로 냄: ${name}${where} (점 ${c.v.length}, 면 ${c.f.length}) — result read ${name} 로 글 확인, 고친 뒤 subd read ${name}`, `cage written: ${name}${where} (${c.v.length} v, ${c.f.length} f) — result read ${name}; after editing: subd read ${name}`) }; }
        if (sub === 'read' || sub === '읽기') { const nm = String(a[0] || ''); if (!nm) throw ERR('subd read <이름.obj> [new]', 'subd read <name.obj> [new]'); const want = /\.obj$/i.test(nm) ? nm : nm + '.obj'; let text = null, from = '';
          if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(want); if (r) { text = r.text; from = r.path; } } catch (e) { } }
          if (text == null && window.SWOut && SWOut.find) { const e = SWOut.find(want); if (e) { text = SWOut.text(e.name); from = e.name; } }
          if (text == null) throw ERR(`${want} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 연결 또는 result list 로 이름 확인`, `${want} not found`);
          const v = [], f = [], cr = []; let level = 2, mirror = [false, false, false];
          String(text).split(/\r?\n/).forEach(l => { const t = l.trim().split(/\s+/); if (t[0] === 'v') v.push(t.slice(1, 4).map(Number)); else if (t[0] === 'f') f.push(t.slice(1).map(x => parseInt(x, 10) - 1)); else if (t[0] === '#' && t[1] === 'sd') { if (t[2] === 'level') level = +t[3]; else if (t[2] === 'mirror') mirror = t.slice(3, 6).map(x => x === '1'); else if (t[2] === 'crease') cr.push([+t[3] - 1, +t[4] - 1, +t[5]]); } });
          if (!v.length || !f.length || f.some(q => q.length < 3 || q.some(i => !(i >= 0 && i < v.length)))) throw ERR('OBJ 형식이 맞지 않습니다 (v 와 f 줄, 면 번호는 1부터 점 수 안)', 'bad OBJ (v and f lines, 1-based indices)');
          const cage = { v, f, cr, level, mirror }; const n0 = stN; send(a.includes('new') ? { op: 'new', cage } : { op: 'load', cage }); sel.v.clear(); sel.e.clear(); sel.f.clear(); return after(n0, T(`읽었음: ${from}`, `read: ${from}`)); }
        throw ERR(`subd ${sub}: 모르는 하위 명령 — help subd`, `subd ${sub}: unknown — help subd`);
      });
  }
})();
