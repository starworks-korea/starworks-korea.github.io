/* 3D 측정 창 (3D 측정 스레드, 2026-12-05) — Measure Between · Measure Item · Measure Inertia(질량)
   계산은 엔진(src/measure.rs)이 한다: SW.send({t:'measure', op:'set', slot, pick, mode}) → 답은 N.ext.meas
   화면 글은 영어 원문으로 적는다(한국어 짝은 lang.js). 값에 붙는 짧은 말만 여기서 한영을 가른다.
   index.html 에서 robot.js 다음 줄에 읽는다 (nativeCamFull 을 이어 받아 3D 위에 치수선을 그린다). */
(() => {
  if (!window.SW || !SW.send || typeof win !== 'function') return;
  const en = () => !!(window.SWLang && SWLang.lang === 'en');
  const T = (e, k) => (en() ? e : k);
  const f3 = v => (+v).toFixed(3);
  const v3s = p => p ? `${f3(p[0])}, ${f3(p[1])}, ${f3(p[2])}` : '-';
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const status = s => { try { if (typeof say === 'function') say(s); } catch (e) {} };

  // ── 재질 밀도 (g/cm³). 값은 창에서 고칠 수 있고 이 브라우저에 기억한다
  const MATS = [
    { id: 'al', en: 'Aluminum', ko: '알루미늄', rho: 2.70 },
    { id: 'steel', en: 'Steel', ko: '스틸', rho: 7.85 },
    { id: 'abs', en: 'Plastic (ABS)', ko: '플라스틱 (ABS)', rho: 1.05 },
    { id: 'cfrp', en: 'CFRP', ko: 'CFRP (탄소섬유)', rho: 1.60 },
    { id: 'gfrp', en: 'GFRP', ko: 'GFRP (유리섬유)', rho: 1.90 },
    { id: 'sus', en: 'Stainless steel', ko: '스테인리스', rho: 7.93 },
    { id: 'ti', en: 'Titanium', ko: '티타늄', rho: 4.43 },
    { id: 'custom', en: 'Custom', ko: '직접 입력', rho: 1.00 },
  ];
  const KEY = 'swcad.measure.mat';
  const matLoad = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const matSave = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} };

  // ── 3D 위에 그리는 겹 캔버스 (치수선·값). 카메라는 엔진이 nativeCamFull 로 알려 준다
  let CAM = null, OV = null, MARK = null;   // MARK = {lines:[[p,q,color]], dots:[[p,color]], labels:[[p,text]]}
  const hookCam = () => {
    if (window.nativeCamFull && window.nativeCamFull.__meas) return;
    const prev = window.nativeCamFull;
    const fn = c => { if (c && isFinite(c.dist)) { CAM = c; drawOv(); } if (prev) try { prev(c); } catch (e) { console.warn(e); } };
    fn.__meas = true; window.nativeCamFull = fn;
  };
  const ovOn = () => {
    hookCam();
    if (!OV || !OV.isConnected) {
      OV = document.createElement('canvas'); OV.id = 'swmeas-ov';
      OV.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      const view = document.querySelector('#view'), tree = document.querySelector('#tree');
      if (!view) return; view.insertBefore(OV, tree && tree.parentElement === view ? tree : null);
    }
    SW.send({ t: 'robot', op: 'cam' });   // 지금 카메라를 한 번 다시 보내 달라
  };
  const ovOff = () => { MARK = null; if (OV) { OV.remove(); OV = null; } };
  const proj = p => {
    if (!CAM || !OV) return null;
    const { t, yaw, pitch, dist, fov } = CAM, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const eye = [t[0] + dist * cp * cy, t[1] + dist * cp * sy, t[2] + dist * sp], up = [-sp * cy, -sp * sy, cp];
    const f = [-cp * cy, -cp * sy, -sp];
    const s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]];
    const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (z <= 1e-6) return null;
    const r = OV.getBoundingClientRect(), th = Math.tan(fov / 2), asp = r.width / Math.max(1, r.height);
    const x = (d[0] * s[0] + d[1] * s[1] + d[2] * s[2]) / (z * th * asp), y = (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * th);
    return [(x * 0.5 + 0.5) * r.width, (0.5 - y * 0.5) * r.height];
  };
  function drawOv() {
    if (!OV || !OV.isConnected) return;
    const r = OV.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    if (OV.width !== Math.round(r.width * dpr) || OV.height !== Math.round(r.height * dpr)) { OV.width = Math.round(r.width * dpr); OV.height = Math.round(r.height * dpr); }
    const g = OV.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
    if (!MARK || !CAM) return;
    g.lineWidth = 2; g.font = '600 13px Ubuntu, "Malgun Gothic", sans-serif'; g.textBaseline = 'middle';
    (MARK.lines || []).forEach(([p, q, col, dash]) => { const a = proj(p), b = proj(q); if (!a || !b) return; g.strokeStyle = col; g.setLineDash(dash ? [6, 4] : []); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); });
    g.setLineDash([]);
    (MARK.dots || []).forEach(([p, col]) => { const a = proj(p); if (!a) return; g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(a[0], a[1], 4.5, 0, 6.2832); g.fill(); g.stroke(); });
    (MARK.labels || []).forEach(([p, text]) => { const a = proj(p); if (!a) return; const w = g.measureText(text).width + 12, x = Math.min(Math.max(4, a[0] + 10), r.width - w - 4), y = Math.min(Math.max(12, a[1] - 14), r.height - 12);
      g.fillStyle = 'rgba(255,255,255,.94)'; g.strokeStyle = '#0f766e'; g.lineWidth = 1; g.beginPath(); g.rect(x, y - 10, w, 20); g.fill(); g.stroke(); g.fillStyle = '#0f172a'; g.fillText(text, x + 6, y + 1); });
  }
  addEventListener('resize', () => drawOv());
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];

  // ── 요소 설명 한 줄
  const TYPE = { point: ['Point', '점'], line: ['Line', '직선'], circle: ['Circle', '원'], arc: ['Arc', '원호'], curve: ['Curve', '곡선'], plane: ['Plane', '평면'], cylinder: ['Cylinder', '원통면'], surface: ['Surface', '곡면'] };
  const tname = t => (TYPE[t] ? T(TYPE[t][0], TYPE[t][1]) : t);
  const brief = e => {
    if (!e) return '';
    const k = tname(e.type);
    switch (e.type) {
      case 'point': return `${k} (${v3s(e.p)})`;
      case 'line': return `${k} L ${f3(e.length)} mm`;
      case 'circle': return `${k} Ø${f3(e.diameter)} · R${f3(e.radius)}`;
      case 'arc': return `${k} R${f3(e.radius)} · ${f3(e.sweep)}° · L ${f3(e.length)} mm`;
      case 'curve': return `${k} L ${f3(e.length)} mm`;
      case 'plane': return e.area != null ? `${k} ${f3(e.area)} mm²` : k;
      case 'cylinder': return `${k} Ø${f3(e.diameter)} · R${f3(e.radius)}`;
      case 'surface': return `${k} ${f3(e.area)} mm²`;
    }
    return k;
  };
  const MODES = () => `<option value="any">Any geometry</option><option value="center">Center / axis (circle, arc, cylinder)</option><option value="point">Picking point</option>`;

  // ── 엔진 답 받기
  let onRes = null, lastSeq = -1;
  SW.onState(s => { const m = s && s.ext && s.ext.meas; if (m && m.seq !== lastSeq) { lastSeq = m.seq; if (onRes) onRes(m); } });

  // 창은 뷰의 오른쪽 위에 둔다 (형상을 가리지 않게). 끌어서 옮길 수 있다
  const place = d => requestAnimationFrame(() => requestAnimationFrame(() => { const v = document.querySelector('#view'); if (!v || !d.isConnected) return; const r = v.getBoundingClientRect();
    d.style.left = Math.max(8, r.right - d.offsetWidth - 8) + 'px'; d.style.top = Math.max(8, r.top + 8) + 'px'; }));
  let closeCur = null;
  const begin = d => {   // 창 공통: 닫힘 처리
    if (closeCur) closeCur();
    let unsub = null, done = false;
    const close = () => { if (done) return; done = true; if (unsub) unsub(); onRes = null; closeCur = null; SW.send({ t: 'measure', op: 'clear' }); ovOff(); if (d.isConnected) d.remove(); };
    closeCur = close;
    d.querySelector('.dt button').onclick = close;
    // 다른 창이 열려 이 창이 치워지면 뒷정리
    const mo = new MutationObserver(() => { if (!d.isConnected) { mo.disconnect(); close(); } });
    mo.observe(d.parentElement || document.body, { childList: true });
    return { close, sub: fn => { unsub = SW.onPick(pk => { if (!d.isConnected) return close(); if (pk && pk.kind) fn(pk); }); } };
  };
  const row = (id, label, bold) => `<div class="f"><label>${label}</label><input type="text" id="${id}" readonly${bold ? ' style="font-weight:700"' : ''}></div>`;
  const setv = (d, id, v) => { const i = d.querySelector('#' + id); if (i) { i.value = v == null ? '-' : v; const f = i.closest('.f'); if (f) f.style.display = v == null ? 'none' : ''; } };

  // ───────────── Measure Between ─────────────
  function openBetween() {
    const d = win('Measure Between'); if (!d) return; place(d);
    d.append(el('div', 'db',
      `<fieldset><legend>Selection</legend>
        <div class="f"><label>Selection 1 mode</label><select id="mb-m1">${MODES()}</select></div>
        <div class="f"><label>Selection 1</label><input type="text" class="selection" id="mb-s1" readonly></div>
        <div class="f"><label>Selection 2 mode</label><select id="mb-m2">${MODES()}</select></div>
        <div class="f"><label>Selection 2</label><input type="text" class="selection" id="mb-s2" readonly></div>
      </fieldset>
      <fieldset><legend>Results</legend>
        ${row('mb-min', 'Minimum distance', true)}
        ${row('mb-dxyz', 'Components (ΔX, ΔY, ΔZ)')}
        ${row('mb-ang', 'Angle', true)}
        ${row('mb-ext', 'Distance (extended)')}
        ${row('mb-ctr', 'Center / axis distance')}
        ${row('mb-p1', 'Point 1')}
        ${row('mb-p2', 'Point 2')}
      </fieldset>
      <small style="display:block;margin-top:4px;color:var(--ink-2)">Pick a point, edge or face in 3D, then a second one. A third pick starts a new measure. Click a selection box to pick only that one again.</small>`));
    const bt = el('div', 'bt'), bReset = el('button', '', 'Reset'), bClose = el('button', '', '<i style="background:var(--ok)"></i>Close');
    bt.append(bReset, bClose); d.append(bt);
    const W = begin(d);
    let slot = 0, lock = false, picks = [null, null];
    const boxes = [d.querySelector('#mb-s1'), d.querySelector('#mb-s2')], modes = [d.querySelector('#mb-m1'), d.querySelector('#mb-m2')];
    const mark = () => boxes.forEach((b, i) => { b.style.outline = i === slot ? '2px solid var(--navy)' : ''; });
    const send = i => SW.send({ t: 'measure', op: 'set', slot: i, pick: picks[i], mode: modes[i].value });
    boxes.forEach((b, i) => { b.onclick = () => { slot = i; lock = true; mark(); }; });
    modes.forEach((m, i) => { m.onchange = () => { if (picks[i]) send(i); }; });
    const reset = () => { picks = [null, null]; slot = 0; lock = false; SW.send({ t: 'measure', op: 'clear' }); mark(); };
    bReset.onclick = reset; bClose.onclick = W.close;
    W.sub(pk => {
      if (!lock && slot === 0 && picks[0] && picks[1]) { picks[1] = null; SW.send({ t: 'measure', op: 'set', slot: 1 }); }
      picks[slot] = pk; send(slot);
      if (lock) lock = false; else slot = slot === 0 ? 1 : 0;
      if (picks[0] && !picks[1]) slot = 1;
      mark();
    });
    onRes = m => {
      if (!d.isConnected) return;
      const hint = T('Pick in 3D', '3D 에서 고르세요');
      boxes[0].value = m.a ? `${brief(m.a)} — ${m.a.label}` : hint; boxes[0].title = boxes[0].value;
      boxes[1].value = m.b ? `${brief(m.b)} — ${m.b.label}` : hint; boxes[1].title = boxes[1].value;
      const r = m.between;
      setv(d, 'mb-min', r && r.min != null ? `${f3(r.min)} mm` : null);
      setv(d, 'mb-dxyz', r && r.delta ? `ΔX ${f3(r.delta[0])} · ΔY ${f3(r.delta[1])} · ΔZ ${f3(r.delta[2])} mm` : null);
      const ak = { 'line-line': T('between lines', '선–선'), 'plane-plane': T('between planes', '면–면'), 'line-plane': T('line to plane', '선–면') };
      setv(d, 'mb-ang', r && r.angle != null ? `${f3(r.angle)}°  (${ak[r.angleKind] || ''})` : null);
      setv(d, 'mb-ext', r && r.ext != null ? `${f3(r.ext)} mm${r.parallel ? T('  (parallel)', '  (나란함)') : ''}` : null);
      setv(d, 'mb-ctr', r && r.center != null ? `${f3(r.center)} mm` : null);
      setv(d, 'mb-p1', r && r.p1 ? v3s(r.p1) : null);
      setv(d, 'mb-p2', r && r.p2 ? v3s(r.p2) : null);
      MARK = { lines: [], dots: [], labels: [] };
      [m.a, m.b].forEach(e => { if (e && (e.type === 'circle' || e.type === 'arc' || e.type === 'cylinder')) MARK.dots.push([e.center, '#2563eb']); if (e && e.type === 'point') MARK.dots.push([e.p, '#0f766e']); });
      if (r && r.p1 && r.p2) {
        MARK.lines.push([r.p1, r.p2, '#0f766e']); MARK.dots.push([r.p1, '#0f766e'], [r.p2, '#0f766e']);
        let t = `${f3(r.min)} mm`; if (r.angle != null) t += `  ∠ ${f3(r.angle)}°`;
        MARK.labels.push([mid(r.p1, r.p2), t]);
      }
      if (r && r.c1 && r.c2 && r.center != null) { MARK.lines.push([r.c1, r.c2, '#2563eb', true]); MARK.labels.push([mid(r.c1, r.c2), `${T('C', '중심')} ${f3(r.center)} mm`]); }
      drawOv();
      if (m.err) status(T('Measure: this element cannot be measured', '측정: 이 요소는 잴 수 없습니다') + ` (${m.err})`);
      else if (r && r.min != null) status(T('Measure Between: ', '사이 측정: ') + `${f3(r.min)} mm` + (r.angle != null ? ` · ${f3(r.angle)}°` : '') + (r.ext != null ? ` · ${T('extended', '늘인 거리')} ${f3(r.ext)} mm` : '') + (r.center != null ? ` · ${T('center', '중심')} ${f3(r.center)} mm` : ''));
    };
    ovOn(); reset();
  }

  // ───────────── Measure Item ─────────────
  function openItem() {
    const d = win('Measure Item'); if (!d) return; place(d);
    d.append(el('div', 'db',
      `<fieldset><legend>Selection</legend>
        <div class="f"><label>Selection mode</label><select id="mi-m">${MODES()}</select></div>
        <div class="f"><label>Selection</label><input type="text" class="selection" id="mi-s" readonly></div>
      </fieldset>
      <fieldset><legend>Results</legend>
        ${row('mi-type', 'Type')}
        ${row('mi-len', 'Length', true)}
        ${row('mi-dia', 'Diameter', true)}
        ${row('mi-rad', 'Radius', true)}
        ${row('mi-swp', 'Arc angle')}
        ${row('mi-area', 'Area', true)}
        ${row('mi-ctr', 'Center')}
        ${row('mi-pt', 'Coordinates (X, Y, Z)')}
        ${row('mi-end', 'End point')}
        ${row('mi-dir', 'Direction')}
        ${row('mi-nrm', 'Normal vector')}
      </fieldset>
      <small style="display:block;margin-top:4px;color:var(--ink-2)">Pick a point, edge or face in 3D. An edge gives its length (a circle or arc also its diameter and radius), a face gives its area.</small>`));
    const bt = el('div', 'bt'), bClose = el('button', '', '<i style="background:var(--ok)"></i>Close'); bt.append(bClose); d.append(bt);
    const W = begin(d); bClose.onclick = W.close;
    let pick = null; const mode = d.querySelector('#mi-m');
    const send = () => SW.send({ t: 'measure', op: 'set', slot: 0, pick, mode: mode.value });
    mode.onchange = () => { if (pick) send(); };
    W.sub(pk => { pick = pk; send(); });
    onRes = m => {
      if (!d.isConnected) return;
      const e = m.a;
      d.querySelector('#mi-s').value = e ? e.label : T('Pick in 3D', '3D 에서 고르세요');
      setv(d, 'mi-type', e ? tname(e.type) : null);
      setv(d, 'mi-len', e && e.length != null ? `${f3(e.length)} mm` : null);
      setv(d, 'mi-dia', e && e.diameter != null ? `Ø ${f3(e.diameter)} mm` : null);
      setv(d, 'mi-rad', e && e.radius != null ? `R ${f3(e.radius)} mm` : null);
      setv(d, 'mi-swp', e && e.type === 'arc' ? `${f3(e.sweep)}°` : null);
      setv(d, 'mi-area', e && e.area != null ? `${f3(e.area)} mm²  (${(e.area / 100).toFixed(3)} cm²)` : null);
      setv(d, 'mi-ctr', e && e.center ? v3s(e.center) : null);
      setv(d, 'mi-pt', e && e.p ? v3s(e.p) : null);
      setv(d, 'mi-end', e && e.q ? v3s(e.q) : null);
      setv(d, 'mi-dir', e && (e.dir || e.axis) ? v3s(e.dir || e.axis) : null);
      setv(d, 'mi-nrm', e && e.normal ? v3s(e.normal) : null);
      MARK = { lines: [], dots: [], labels: [] };
      if (e) {
        const at = e.center || (e.p && e.q ? mid(e.p, e.q) : e.p);
        if (e.center) MARK.dots.push([e.center, '#2563eb']);
        if (e.type === 'point') MARK.dots.push([e.p, '#0f766e']);
        if (e.type === 'line') { MARK.lines.push([e.p, e.q, '#0f766e']); MARK.dots.push([e.p, '#0f766e'], [e.q, '#0f766e']); }
        const t = e.diameter != null ? `Ø${f3(e.diameter)}  R${f3(e.radius)}` : e.length != null ? `L ${f3(e.length)} mm` : e.area != null ? `${f3(e.area)} mm²` : '';
        if (at && t) MARK.labels.push([at, t]);
      }
      drawOv();
      if (m.err) status(T('Measure: this element cannot be measured', '측정: 이 요소는 잴 수 없습니다') + ` (${m.err})`);
      else if (e) status(T('Measure Item: ', '항목 측정: ') + `${e.label} — ${brief(e)}`);
    };
    ovOn(); SW.send({ t: 'measure', op: 'clear' });
  }

  // ───────────── Measure Inertia (부피·질량) ─────────────
  function openMass() {
    const st = () => { const s = SW.state(); return (s && s.ext && s.ext.measure) || null; };
    if (!st()) { if (window.notice) notice(T('Measure Inertia', '관성 측정'), T('Open a Part or Product document first.', '먼저 Part 또는 Product 문서를 여세요.')); return; }
    const d = win('Measure Inertia'); if (!d) return; place(d);
    const saved = matLoad();
    const rhoOf = id => (saved.rho && +saved.rho[id] > 0 ? +saved.rho[id] : MATS.find(m => m.id === id).rho);
    d.append(el('div', 'db',
      `<fieldset><legend>Selection</legend>
        <div class="f"><label>Target</label><select id="mm-tgt"></select></div>
        <div class="f"><label>Material</label><select id="mm-mat">${MATS.map(m => `<option value="${m.id}">${E(T(m.en, m.ko))}</option>`).join('')}</select></div>
        <div class="f"><label>Density</label><input type="number" id="mm-rho" min="0.001" step="0.01"><span class="u">g/cm³</span></div>
      </fieldset>
      <fieldset><legend>Results</legend>
        ${row('mm-vol', 'Volume')}
        ${row('mm-mass', 'Mass', true)}
        ${row('mm-area', 'Area')}
        ${row('mm-cog', 'Center of gravity')}
        ${row('mm-box', 'Bounding box')}
        ${row('mm-in', 'Inertia (Ixx, Iyy, Izz)')}
      </fieldset>
      <small style="display:block;margin-top:4px;color:var(--ink-2)">Click a body or a part in 3D to measure only that one. The density can be edited and is remembered for each material.</small>`));
    const bt = el('div', 'bt'), bClose = el('button', '', '<i style="background:var(--ok)"></i>Close'); bt.append(bClose); d.append(bt);
    const W = begin(d); bClose.onclick = W.close;
    const tgt = d.querySelector('#mm-tgt'), mat = d.querySelector('#mm-mat'), rho = d.querySelector('#mm-rho');
    let cur = 'all';
    const fill = () => {
      const M = st(); if (!M) return;
      const solids = (M.items || []).filter(it => +it.vol > 1e-9);
      tgt.innerHTML = `<option value="all">${E(T('Whole document', '문서 전체'))} (${E(M.doc)})</option>` + solids.map(it => `<option value="${it.id}">${E(it.name)}</option>`).join('');
      tgt.value = solids.some(it => String(it.id) === String(cur)) ? String(cur) : 'all'; cur = tgt.value;
    };
    const update = () => {
      const M = st(); if (!M || !d.isConnected) return;
      let src = cur === 'all' ? M : (M.items || []).find(it => String(it.id) === String(cur)) || M;
      // 조립 문서의 '문서 전체' = 부품들의 합 (부피·넓이 합, 무게중심은 부피로 가중, 관성은 평행축 정리)
      const A = SW.state().ext.asm, parts = (M.items || []).filter(it => +it.vol > 1e-9);
      if (src === M && A && A.kind === 'prod' && parts.length) {
        const V = parts.reduce((a, it) => a + it.vol, 0), cg = [0, 1, 2].map(k => parts.reduce((a, it) => a + it.vol * it.cog[k], 0) / V);
        const lo = [0, 1, 2].map(k => Math.min(...parts.map(it => it.min ? it.min[k] : Infinity))), hi = [0, 1, 2].map(k => Math.max(...parts.map(it => it.max ? it.max[k] : -Infinity)));
        const I = ['ixx', 'iyy', 'izz'].map((n, k) => parts.reduce((a, it) => { const dd = [0, 1, 2].filter(j => j !== k).reduce((q, j) => q + (it.cog[j] - cg[j]) ** 2, 0); return a + (+it[n] || 0) + it.vol * dd; }, 0));
        src = { name: M.doc, vol: V, area: parts.reduce((a, it) => a + (+it.area || 0), 0), cog: cg, size: [0, 1, 2].map(k => (isFinite(hi[k] - lo[k]) ? hi[k] - lo[k] : 0)), ixx: I[0], iyy: I[1], izz: I[2] };
      }
      const r = Math.max(1e-6, parseFloat(rho.value) || 1);          // g/cm³ = 1e-3 g/mm³
      const vol = +src.vol || 0, g = vol * r * 1e-3, sz = src.size || [0, 0, 0], k = r * 1e-6;   // kg/mm³
      setv(d, 'mm-vol', `${f3(vol)} mm³  (${(vol / 1000).toFixed(3)} cm³)`);
      setv(d, 'mm-mass', g >= 1000 ? `${(g / 1000).toFixed(3)} kg` : `${g.toFixed(2)} g  (${(g / 1000).toFixed(4)} kg)`);
      setv(d, 'mm-area', `${f3(+src.area || 0)} mm²  (${((+src.area || 0) / 100).toFixed(3)} cm²)`);
      setv(d, 'mm-cog', v3s(src.cog || [0, 0, 0]));
      setv(d, 'mm-box', `${f3(sz[0])} × ${f3(sz[1])} × ${f3(sz[2])} mm`);
      setv(d, 'mm-in', `${((+src.ixx || 0) * k).toFixed(3)}, ${((+src.iyy || 0) * k).toFixed(3)}, ${((+src.izz || 0) * k).toFixed(3)} kg·mm²`);
      MARK = { dots: vol > 0 ? [[src.cog, '#dc2626']] : [], labels: vol > 0 ? [[src.cog, g >= 1000 ? `${(g / 1000).toFixed(3)} kg` : `${g.toFixed(2)} g`]] : [], lines: [] };
      drawOv();
      const name = cur === 'all' ? M.doc : src.name, mn = MATS.find(m => m.id === mat.value);
      status(T('Mass: ', '질량: ') + `${name} · ${T(mn.en, mn.ko)} ${r} g/cm³ · ${(vol / 1000).toFixed(3)} cm³ · ${g >= 1000 ? (g / 1000).toFixed(3) + ' kg' : g.toFixed(2) + ' g'}`);
    };
    mat.value = MATS.some(m => m.id === saved.mat) ? saved.mat : 'al'; rho.value = rhoOf(mat.value);
    mat.onchange = () => { rho.value = rhoOf(mat.value); const s = matLoad(); s.mat = mat.value; matSave(s); update(); };
    rho.onchange = rho.oninput = () => { const v = parseFloat(rho.value); if (v > 0) { const s = matLoad(); s.rho = s.rho || {}; s.rho[mat.value] = v; s.mat = mat.value; matSave(s); } update(); };
    tgt.onchange = () => { cur = tgt.value; update(); };
    W.sub(pk => { if (pk.feature != null) { cur = String(pk.feature); fill(); update(); } });
    let sig = '';
    const iv = setInterval(() => { if (!d.isConnected) return clearInterval(iv); const M = st(); const s2 = M ? `${M.doc}|${M.vol}|${(M.items || []).length}` : ''; if (s2 !== sig) { sig = s2; fill(); update(); } }, 400);
    const M0 = st(); if (M0 && M0.sel != null && (M0.items || []).some(it => it.id === M0.sel && +it.vol > 1e-9)) cur = String(M0.sel);
    ovOn(); fill(); update();
  }

  // ── 메뉴·아이콘에 잇기 (bridge.js 의 옛 창을 덮어쓴다)
  SW.menus({ 'Measure Between...': openBetween, 'Measure Between': openBetween, 'Measure Item...': openItem, 'Measure Item': openItem, 'Measure Inertia...': openMass, 'Measure Inertia': openMass });
  SW.icons({
    view_measure: openBetween,
    analyze_measure: it => { const l = String((it && (it.en || it.label)) || ''); return /Inertia/i.test(l) ? openMass() : /Item/i.test(l) ? openItem() : openBetween(); },
  });
  window.SWMeasure = { between: openBetween, item: openItem, inertia: openMass, materials: MATS, project: p => proj(p), close: () => { if (closeCur) closeCur(); } };   // project: 3D 점 → 뷰 안 화면 자리(자동 시험용)
})();
