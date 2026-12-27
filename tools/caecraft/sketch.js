/* PC 설치판 스케치 화면 (45번 기획서). 계산(그리기·구속 풀이·고르기)은 Rust(cad-shell/src/sketch.rs), 여기는 그리기와 입력 전달만 한다.
   브라우저에서 열면(window.ipc 없음) 아무것도 바꾸지 않는다. */
(function () {
  'use strict';
  if (!window.ipc) return;
  const send = o => window.ipc.postMessage(JSON.stringify(o));
  // 호스트(드래프팅 등 다른 작업대가 스케치 화면을 빌려 쓸 때): window.SWSketchHost = { send(op객체), bg(ctx, 보기), onExit(), cmd(이름, 값)?, label?, no3d? }
  //   호스트가 있으면 스케치 명령은 호스트의 send 로 가고(엔진의 본래 스케치 세션은 건드리지 않음), 상태는 호스트가 window.nativeSketch(상태, true) 로 넣는다. 없으면 전과 같다
  const HOST = () => window.SWSketchHost || null;
  const sk = (op, o) => { const h = HOST(), m = Object.assign({ op }, o || {}); if (h) return h.send(m); send(Object.assign({ t: 'sk' }, m)); };
  const cmd = (c, a) => { const h = HOST();
    if (h) { if (c === 'ExitSketcher') return h.onExit && h.onExit(); if (h.cmd) return h.cmd(c, a === undefined ? null : a); return say(c + ': 여기서는 쓸 수 없는 명령입니다'); }
    send({ t: 'cmd', c, a: a === undefined ? null : a }); };
  const BGA = { usual: .38, low: .72, none: 1 };
  let SK = null;                                  // 엔진이 보낸 스케치
  const V = { s: 3, ox: 0, oy: 0, fit: false };   // 보기: 1 mm = s 픽셀, 원점 자리
  let projWait = null;                            // Project 3D Elements: 고른 선 가져오기 결과를 기다리는 중
  // 격자·스냅 간격: 화면 배율을 따라간다 (1·2·5 단위, 0.001 mm 까지)
  //  확대할수록 잘게 붙으므로 18.5 같은 값도 마우스로 찍힌다. Shift = 붙지 않음, 정확한 값은 치수로
  const STEPS = []; for (let e = -3; e <= 6; e++) for (const m of [1, 2, 5]) STEPS.push(+(m * Math.pow(10, e)).toPrecision(1));
  const gridStep = () => STEPS.find(st => st * V.s >= 10) || 5e6;      // 그리는 눈금
  const snapStep = () => STEPS.find(st => st * V.s >= 1) || 1000;     // 붙는 간격: 마우스 한 픽셀이 가릴 수 있는 가장 잘은 깔끔한 값 (보통 배율에서 0.5 mm)
  const fmtStep = st => String(+st.toPrecision(1));
  let sentStep = 0, sentAt = 0;
  const syncStep = () => { const st = snapStep(); if (SK && Math.abs((SK.step || 0) - st) > st * 1e-4 && (st !== sentStep || Date.now() - sentAt > 500)) { sentStep = st; sentAt = Date.now(); sk('gridstep', { v: st }); } };
  let cur = null;                                 // 마우스 자리(mm)
  let dimBox = [];                                // 화면에 그린 치수 글자 자리 [{ci,x,y,w,h}]
  let symBox = [];
  const on = () => (HOST() || S.wb === 'sk') && SK;
  const X_ = x => V.ox + x * V.s, Y = y => V.oy - y * V.s;
  const mm = (px, py) => [(px - V.ox) / V.s, -(py - V.oy) / V.s];
  const evmm = e => { const r = cv.getBoundingClientRect(); return mm(e.clientX - r.left, e.clientY - r.top); };
  const evpx = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const tol = () => 7 / V.s, ptol = () => 13 / V.s, CLICK = 9;   // 그릴 때 붙는 범위 7 px · 고를 때 잡는 범위 13 px · 이만큼(px)까지 움직여도 누름으로 본다
  const COL = { under: '#ffffff', iso: '#3dff7a', over: '#d8a3ff', bad: '#ff6b6b', sel: '#ff7a1a', dim: '#ffe14a', con: '#9fb4d8' };
  const TOOL_OF = { sk_select: 'Select', sk_profile: 'Profile', sk_rectangle: 'Rectangle', sk_centered_rect: 'CenteredRectangle', sk_circle: 'Circle',
    sk_arc3: 'Arc3', sk_line: 'Line', sk_point: 'Point', sk_corner: 'Corner', sk_quick_trim: 'Trim', sk_constraint: 'Constraint' };
  const ICON_OF_TOOL = Object.fromEntries(Object.entries(TOOL_OF).map(([k, v]) => [v, k]));
  const drawing = () => SK && !['Select', 'Constraint', 'Corner', 'Trim'].includes(SK.tool);

  // ---- 도구 단추: 한 번 = 한 번 쓰기, 두 번 = 계속 쓰기
  let lastTool = ['', 0];
  Object.keys(TOOL_OF).forEach(k => { ACT[k] = () => {
    if (!on()) return say('스케치 안에서 쓰는 도구입니다 — 먼저 Sketch 아이콘을 누르고 평면을 고르세요');
    const t = performance.now(), sticky = lastTool[0] === k && t - lastTool[1] < 450; lastTool = [k, t];
    if (X) setX(null);
    sk('tool', { name: TOOL_OF[k], sticky });
    if (k === 'sk_profile') sk('profmode', { m: 'Line' });
  }; });
  // ---- 화면 쪽에서 차례를 잡는 명령 (엔진의 도구 목록에 없는 것): Mirror·Symmetry·Chamfer·Axis
  //      X = 지금 기다리는 것. 다음에 누른 자리를 Rust 로 보내 계산한다
  let X = null;
  const XTIP = { mirror: 'Mirror: 대칭축이 될 선(또는 H·V 축)을 누르세요', symmetry: 'Symmetry: 대칭축이 될 선(또는 H·V 축)을 누르세요',
    project: 'Project 3D Elements: 뒤에 비친 제품 모서리를 누르세요 — 누를 때마다 스케치 선으로 가져옵니다 (Esc = 끝)',
    intersect: 'Intersect 3D Elements: 스케치 평면이 제품을 자른 선(분홍)을 누르세요 — 누를 때마다 스케치 선으로 가져옵니다 (Esc = 끝)',
    silhouette: 'Project 3D Silhouette Edges: 둥근 면의 끝 선이나 축 선(노란 일점쇄선)을 누르세요 (Esc = 끝)',
    chamfer: 'Chamfer: 두 선이 만나는 끝점, 또는 만나는 두 선을 차례로 누르세요',
    axis: 'Axis: 시작점과 끝점을 찍으세요 (보조선으로 그려집니다)',
    offset: 'Offset: 오프셋할 방향과 간격 자리를 클릭하세요 (선택한 도형이 없으면 전체 윤곽을 오프셋합니다)',
    close_arc: 'Close Arc: 온전한 원으로 닫을 호(Arc)를 누르세요',
    complement: 'Complement: 반대쪽 보각 호로 뒤집을 호(Arc)를 누르세요',
    spline: 'Spline: 스플라인이 지나갈 점들을 차례로 찍으세요 (더블클릭·Enter = 끝내기, 첫 점 클릭·우클릭 = 닫기/메뉴)' };
  const XICON = { project: 'sk_project3d', intersect: 'sk_intersect3d', silhouette: 'sk_silhouette', mirror: 'sk_symmetry', symmetry: 'sk_symmetry', chamfer: 'sk_chamfer', axis: 'sk_axis', offset: 'sk_offset', close_arc: 'sk_quick_trim', complement: 'sk_quick_trim', spline: 'sk_spline' };
  const inSk = name => { if (on()) { if (HOST() && HOST().no3d && /3D|Silhouette/.test(name) && !(name === 'Project 3D Elements' && SK && ((SK.bg || []).length || (SK.bgarc || []).length))) { say(name + ': 3D 형상이 필요한 명령이라 여기서는 쓸 수 없습니다'); return false; } return true; } say(name + ': 스케치 안에서 쓰는 명령입니다 — 먼저 Sketch 아이콘을 누르고 평면을 고르세요'); return false; };
  const anyGeoSel = () => SK.geos.some(o => o.sel);
  const setX = k => { X = k ? { k } : null; mark(); if (k) say(XTIP[k]); draw(); };
  const startX = (k, name) => {
    if (!inSk(name)) return;
    if ((k === 'mirror' || k === 'symmetry') && !anyGeoSel()) return say(name + ': 먼저 뒤집을 선·원을 고른 뒤(Ctrl = 여러 개, 끌어서 사각 고르기) 이 명령을 누르세요');
    if (SK.tool !== 'Select' || SK.cmd.length || SK.refs.length) sk('tool', { name: 'Select' });
    setX(k);
  };
  Object.assign(ACT, {
    Mirror: () => startX('mirror', 'Mirror'), sk_symmetry: () => startX('symmetry', 'Symmetry'), sk_chamfer: () => { if (SK && SK.geos.filter(q => q.sel && !q.sys).length === 2 && SK.geos.filter(q => q.sel && !q.sys && q.k === 'L').length === 2) return sk('chamfer', { sel: true, d: 5 }); startX('chamfer', 'Chamfer'); },
    sk_axis: () => { if (!inSk('Axis')) return; sk('tool', { name: 'Line', sticky: false }); setX('axis'); },
    // Tangent Arc: 선 끝점에서 이어 그리는 접선 호 (Profile 의 접선 호 방식)
    sk_tan_arc: () => { if (!inSk('Tangent Arc')) return; setX(null); sk('tool', { name: 'Profile', sticky: false }); sk('profmode', { m: 'TangentArc' });
      say('Tangent Arc: 이미 있는 선의 끝점을 누른 뒤 호의 끝점을 찍으세요 (선을 먼저 긋고 이어도 됩니다)'); },
    sk_con_dialog: () => conDialog(),
    // Project 3D Elements: 스케치 평면 위에 놓인 제품 모서리를 스케치 선으로 가져온다 (계산은 엔진)
    // 누르면 "하나씩 따오기"를 기다린다. 스케치 평면 위에 놓인 모서리 전부는 오른쪽 메뉴의 Project 3D Elements (All On Plane)
    sk_project3d: () => { if (!inSk('Project 3D Elements')) return;
      // 먼저 3D 에서 골라 둔 선(스케치에 들어오기 전에 고른 것 포함)을 가져온다 (엔진 SketchProjectSelected). 가져온 것이 없으면 하나씩 따오기로
      if (HOST()) return ACT.sk_project3d_pick();   // 호스트(도면): 넘겨받은 참고 도형(뷰의 선)에서 하나씩 따온다
      if (projWait) clearTimeout(projWait.t);
      projWait = { n: SK.geos.length, t: setTimeout(() => { projWait = null; if (SK) ACT.sk_project3d_pick(); }, 350) };
      cmd('SketchProjectSelected'); },
    sk_project3d_pick: () => { if (!inSk('Project 3D Elements')) return; if (!(SK.bg || []).length && !(SK.bgsil || []).length && !(SK.bgarc || []).length) return say('Project 3D Elements: 스케치 뒤에 비친 제품 모서리가 없습니다 (제품이 있는 상태에서 스케치에 들어가면 모서리가 옅게 비칩니다)');
      if (SK.tool !== 'Select' || SK.cmd.length || SK.refs.length) sk('tool', { name: 'Select' }); setX('project'); },
    sk_intersect3d: () => { if (!inSk('Intersect 3D Elements')) return; if (!(SK.bgint || []).length && !(SK.bgintarc || []).length && !(SK.bgintcur || []).length) return say('Intersect 3D Elements: 이 스케치 평면이 자르는 제품이 없습니다 (평면이 제품을 지나가야 교선이 생깁니다)');
      if (SK.tool !== 'Select' || SK.cmd.length || SK.refs.length) sk('tool', { name: 'Select' }); setX('intersect'); },
    sk_silhouette: () => { if (!inSk('Project 3D Silhouette Edges')) return; if (!(SK.bgsil || []).length && !(SK.bgax || []).length) return say('Project 3D Silhouette Edges: 옆에서 본 둥근 면(원통 등)이 없습니다');
      if (SK.tool !== 'Select' || SK.cmd.length || SK.refs.length) sk('tool', { name: 'Select' }); setX('silhouette'); },
    sk_project3d_all: () => { if (inSk('Project 3D Elements')) cmd('SketchProject3D'); },
    sk_spline: () => {
      if (!inSk('Spline')) return;
      if (SK.tool !== 'Select' || SK.cmd.length || SK.refs.length) sk('tool', { name: 'Select' });
      X = { k: 'spline', pts: [] }; mark(); say(XTIP.spline); draw();
    },
    sk_offset: () => startX('offset', 'Offset'),
    Close: () => startX('close_arc', 'Close Arc'),
    Complement: () => startX('complement', 'Complement'),
  });
  // ---- 점을 차례로 찍어 만드는 도형·변환 (플라이아웃): 찍은 점만 모아 Rust 로 보낸다. 도형 계산은 Rust(make_shape·transform)
  const PTS = { 'Hexagon': ['shape', 'hexagon', ['중심', '꼭짓점']], 'Parallelogram': ['shape', 'parallelogram', ['첫 꼭짓점', '둘째 꼭짓점', '셋째 꼭짓점']],
    'Centered Parallelogram': ['shape', 'cparallelogram', ['중심', '첫 변 방향 점', '꼭짓점']],
    'Oriented Rectangle': ['shape', 'orect', ['첫 꼭짓점', '한 변의 끝', '높이']], 'Elongated Hole': ['shape', 'slot', ['첫 중심', '둘째 중심', '반지름(폭)']],
    'Cylindrical Elongated Hole': ['shape', 'cslot', ['원호 중심', '시작 슬롯 중심', '끝 각도 방향 점', '슬롯 반지름(폭) 점']],
    'Keyhole Profile': ['shape', 'keyhole', ['큰 원 중심', '작은 원 중심', '작은 원 폭 점']],
    'Ellipse': ['shape', 'ellipse', ['중심', '장축 끝점', '단축 위 점']],
    'Parabola by Focus': ['shape', 'parabola', ['초점(Focus)', '꼭짓점(Apex)', '시작 범위 점', '끝 범위 점']],
    'Hyperbola by Focus': ['shape', 'hyperbola', ['초점(Focus)', '중심(Center)', '꼭짓점(Apex)', '범위 점']],
    'sk_conic': ['shape', 'conic2d', ['시작점', '끝점', '접선 교점(정점)', '통과점']],
    'Three Point Circle': ['shape', 'circle3', ['첫 점', '둘째 점', '셋째 점']],
    'Tri-Tangent Circle': ['edit', 'tritan_circle', ['첫 접선/원', '둘째 접선/원', '셋째 접선/원']],
    'Three Point Arc Starting With Limits': ['shape', 'arc3_limits', ['호 시작점', '호 끝점', '호 위의 점']],
    'Arc': ['shape', 'arc', ['중심', '시작점', '끝 방향']],
    'Connect': ['edit', 'connect_curve', ['첫 곡선 끝점 근처', '둘째 곡선 끝점 근처']],
    'Infinite Line': ['shape', 'inf_line', ['첫 통과점', '방향 점']],
    'Bi-Tangent Line': ['edit', 'bitan_line', ['첫 원/원호', '둘째 원/원호']],
    'Bisecting Line': ['edit', 'bisect_line', ['첫 직선', '둘째 직선']],
    'Line Normal To Curve': ['edit', 'normal_line', ['기준 선/원/호', '법선 끝점']],
    'Intersection Point': ['edit', 'inter_pt', ['첫 선/원/호', '둘째 선/원/호']],
    'Projection Point': ['edit', 'proj_pt', ['투영할 점', '투영 대상 선/원/호']],
    'Contact Constraint': ['edit', 'contact_con', ['첫 요소', '맞닿을 둘째 요소']],
    'Trim': ['edit', 'trim', ['첫 선(남길 쪽)', '둘째 선(남길 쪽)']], 'Break': ['edit', 'break', ['자를 선', '자를 자리']],
    'Translate': ['xform', 'translate', ['기준점', '옮길 자리']], 'Rotate': ['xform', 'rotate', ['회전 중심', '기준 방향', '돌릴 방향']], 'Scale': ['xform', 'scale', ['중심', '기준 점', '새 크기 점']] };
  const ptsTip = () => `${X.name}: ${X.steps[X.pts.length]}을(를) 찍으세요 (${X.pts.length + 1}/${X.steps.length}, Esc = 취소)`;
  Object.entries(PTS).forEach(([name, [op, kind, steps]]) => { ACT[name] = () => {
    if (!inSk(name === 'sk_conic' ? 'Conic' : name)) return;
    if (op === 'xform' && !anyGeoSel()) return say(name + ': 먼저 바꿀 선·원을 고른 뒤(Ctrl = 여러 개, 끌어서 사각 고르기) 이 명령을 누르세요');
    if (SK.tool !== 'Select' || SK.cmd.length || SK.refs.length) sk('tool', { name: 'Select' });
    X = { k: 'pts', name: name === 'sk_conic' ? 'Conic' : name, op, kind, steps, pts: [] }; mark(); say(ptsTip()); draw();
  }; });
  ACT.sk_ellipse = () => ACT.Ellipse();
  ACT.sk_slot = () => ACT['Elongated Hole']();
  ACT.sk_fix_together = () => { if (inSk('Fix Together')) sk('fix_together'); };
  ACT['Circle Using Coordinates'] = () => circleCoordsDlg();
  ACT.sk_point_coords = () => pointCoordsDlg();
  ACT['Point by Using Coordinates'] = () => pointCoordsDlg();
  ACT['Point Using Coordinates'] = () => pointCoordsDlg();
  ACT.sk_equidistant_pts = () => equidistPtsDlg();
  ACT['Equidistant Points'] = () => equidistPtsDlg();
  ACT.sk_animate_con = () => animateConDlg();
  ACT.sk_edit_multi_con = () => editMultiConDlg();
  ACT.sk_transform = it => {
    const lbl = String((it && (it.en || it.label)) || '');
    if (/Offset/i.test(lbl)) return ACT.sk_offset();
    const m = /Rotate/i.test(lbl) ? 'rotate' : /Scale/i.test(lbl) ? 'scale' : 'translate';
    skTransformDlg(m);
  };
  if (window.SW && SW.dialogs) SW.dialogs({
    sk_point_coords: () => pointCoordsDlg(),
    sk_equidistant_pts: () => equidistPtsDlg(),
    sk_animate_con: () => animateConDlg(),
    sk_edit_multi_con: () => editMultiConDlg(),
    sk_transform: it => ACT.sk_transform(it),
  });
  if (window.SWKeys) { SWKeys.on('Project 3D Elements', () => ACT.sk_project3d()); SWKeys.on('Intersect 3D Elements', () => ACT.sk_intersect3d()); SWKeys.on('Project 3D Silhouette Edges', () => ACT.sk_silhouette()); }
  Object.assign(ACT, {
    pd_sketch: () => cmd('SketchCommand'), sk_exit: () => cmd('ExitSketcher'),
    sk_auto_con: () => cmd('SketchApplyAutoConstraint'), sk_construction: () => sk('construction'), sk_grid_snap: () => sk('snap'),
  });

  // ---- 그리기
  const line = (a, b) => { g.beginPath(); g.moveTo(X_(a[0]), Y(a[1])); g.lineTo(X_(b[0]), Y(b[1])); g.stroke(); };
  const arrow = (tip, dir, c) => { const n = [-dir[1], dir[0]]; g.fillStyle = c; g.beginPath(); g.moveTo(tip[0], tip[1]);
    g.lineTo(tip[0] - dir[0] * 9 + n[0] * 3, tip[1] - dir[1] * 9 + n[1] * 3); g.lineTo(tip[0] - dir[0] * 9 - n[0] * 3, tip[1] - dir[1] * 9 - n[1] * 3); g.fill(); };
  const label = (c, text, col, ci) => {
    g.font = '13px Ubuntu, "Malgun Gothic", sans-serif'; const w = g.measureText(text).width + 10, h = 18, x = X_(c[0]) - w / 2, y = Y(c[1]) - h / 2;
    g.fillStyle = 'rgba(15,23,42,.82)'; g.fillRect(x, y, w, h); g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w - 1, h - 1);
    g.fillStyle = col; g.textBaseline = 'middle'; g.fillText(text, x + 5, y + h / 2 + 1); g.textBaseline = 'alphabetic';
    dimBox.push({ ci, x, y, w, h });
  };
  const conCol = c => c.sel ? COL.sel : c.st === 'over' ? COL.over : c.st === 'bad' ? COL.bad : COL.dim;
  function drawDim(c) {
    const col = conCol(c); g.strokeStyle = col; g.lineWidth = 1;
    if (c.a && c.b) {
      let d = [c.b[0] - c.a[0], c.b[1] - c.a[1]]; const l = Math.hypot(d[0], d[1]);
      if (l > 1e-9) {
        d = [d[0] / l, d[1] / l]; const n = [-d[1], d[0]], off = (c.pos[0] - c.a[0]) * n[0] + (c.pos[1] - c.a[1]) * n[1];
        const a2 = [c.a[0] + n[0] * off, c.a[1] + n[1] * off], b2 = [c.b[0] + n[0] * off, c.b[1] + n[1] * off];
        line(c.a, a2); line(c.b, b2); line(a2, b2);
        // 219판 (대표님 12/10): 글을 치수선 따라 밖으로 밀면 치수선이 글까지 늘어남 (AutoCAD 식)
        const t = (c.pos[0] - a2[0]) * d[0] + (c.pos[1] - a2[1]) * d[1];
        if (t < 0) line([a2[0] + d[0] * t, a2[1] + d[1] * t], a2); else if (t > l) line(b2, [a2[0] + d[0] * t, a2[1] + d[1] * t]);
        const sd = [d[0], -d[1]];                 // 화면에서는 y 가 뒤집힘
        arrow([X_(a2[0]), Y(a2[1])], [-sd[0], -sd[1]], col); arrow([X_(b2[0]), Y(b2[1])], sd, col);
      }
    } else if (c.c) {
      let d = [c.pos[0] - c.c[0], c.pos[1] - c.c[1]]; const l = Math.hypot(d[0], d[1]) || 1; d = [d[0] / l, d[1] / l];
      const edge = [c.c[0] + d[0] * c.r, c.c[1] + d[1] * c.r], from = c.dia ? [c.c[0] - d[0] * c.r, c.c[1] - d[1] * c.r] : c.c;
      line(from, c.pos); const out = l > c.r, sd = [d[0], -d[1]];
      arrow([X_(edge[0]), Y(edge[1])], out ? [-sd[0], -sd[1]] : sd, col);
      if (c.dia) arrow([X_(from[0]), Y(from[1])], [-sd[0], -sd[1]], col);
    } else if (c.x) { g.setLineDash([3, 3]); line(c.x, c.pos); g.setLineDash([]); }
    label(c.pos, c.text, col, c.i);
  }
  const SYM = { H: 'H', V: 'V', fix: '⚓', coi: '○', par: '∥', perp: '⊥', tan: '⌒', conc: '◎', mid: 'M', eq: '=', sym: '⇋' };
  function drawSym(c) {
    const x = X_(c.at[0]) + 10 + c.slot * 15, y = Y(c.at[1]) - 12, col = c.sel ? COL.sel : c.st === 'ok' ? '#8df0a8' : c.st === 'over' ? COL.over : COL.bad;
    g.font = '11px Ubuntu, sans-serif'; g.fillStyle = 'rgba(15,23,42,.7)'; g.fillRect(x - 7, y - 7, 14, 14); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(SYM[c.sym] || c.sym, x, y + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; symBox.push({ ci: c.i, x: x - 7, y: y - 7, w: 14, h: 14 });
  }
  function circle3(p0, p1, p2) {
    const ax = p0[0], ay = p0[1], bx = p1[0], by = p1[1], cx = p2[0], cy = p2[1];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-9) return null;
    const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    return [ux, uy, Math.hypot(ax - ux, ay - uy)];
  }
  function preview() {
    if (X && X.k === 'spline' && X.pts.length) {
      const ctrl = X.pts.concat(cur ? [cur] : []);
      g.strokeStyle = '#ffd08a'; g.lineWidth = 1.6; g.setLineDash([5, 4]); g.beginPath();
      if (ctrl.length === 2) {
        g.moveTo(X_(ctrl[0][0]), Y(ctrl[0][1])); g.lineTo(X_(ctrl[1][0]), Y(ctrl[1][1]));
      } else if (ctrl.length >= 3) {
        const m = ctrl.length;
        for (let i = 0; i < m - 1; i++) {
          const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(m - 1, i + 2)];
          for (let st = 0; st <= 10; st++) {
            const t = st / 10, t2 = t * t, t3 = t2 * t;
            const qx = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
            const qy = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
            if (i === 0 && st === 0) g.moveTo(X_(qx), Y(qy)); else g.lineTo(X_(qx), Y(qy));
          }
        }
      }
      g.stroke(); g.setLineDash([]);
      g.fillStyle = '#ff9838'; X.pts.forEach(q => g.fillRect(X_(q[0]) - 3.5, Y(q[1]) - 3.5, 7, 7));
      return;
    }
    if (X && X.k === 'pts' && X.pts.length) {      // 찍은 점들을 잇는 안내선 및 타원 미리보기
      g.strokeStyle = '#ffd08a'; g.lineWidth = 1.2; g.setLineDash([5, 4]);
      if (X.kind === 'ellipse' && X.pts.length === 2 && cur) {
        const c0 = X.pts[0], p1 = X.pts[1], dx = p1[0] - c0[0], dy = p1[1] - c0[1], rx = Math.hypot(dx, dy) || 1;
        const ux = dx / rx, uy = dy / rx, ry = Math.max(rx * 0.12, Math.abs((cur[0] - c0[0]) * (-uy) + (cur[1] - c0[1]) * ux));
        g.beginPath();
        for (let i = 0; i <= 48; i++) {
          const th = (i / 48) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
          const ex = c0[0] + ux * rx * cs - uy * ry * sn, ey = c0[1] + uy * rx * cs + ux * ry * sn;
          i ? g.lineTo(X_(ex), Y(ey)) : g.moveTo(X_(ex), Y(ey));
        }
        g.stroke();
      } else {
        g.beginPath();
        X.pts.concat(cur ? [cur] : []).forEach((q, i) => i ? g.lineTo(X_(q[0]), Y(q[1])) : g.moveTo(X_(q[0]), Y(q[1]))); g.stroke();
      }
      g.setLineDash([]);
      g.fillStyle = '#ffd08a'; X.pts.forEach(q => g.fillRect(X_(q[0]) - 3, Y(q[1]) - 3, 6, 6)); return; }
    const pts = drawPrev ? [drawPrev[0]] : SK.cmd;
    if (!cur || !pts.length || !drawing()) return;
    const a = pts[0], l = pts[pts.length - 1]; g.strokeStyle = '#ffd08a'; g.lineWidth = 1.2; g.setLineDash([5, 4]);
    const tan = SK.tool === 'Profile' && SK.chain && SK.chain.dir && (parc || SK.pmode === 'TangentArc');
    const arc3p = SK.tool === 'Profile' && SK.pmode === 'ThreePointArc' && SK.chain && SK.chain.mid;
    if (arc3p) {
      const mid = SK.chain.mid, c3 = circle3(l, mid, cur);
      if (!c3) { line(l, mid); line(mid, cur); }
      else {
        const ccw = (mid[0] - l[0]) * (cur[1] - mid[1]) - (mid[1] - l[1]) * (cur[0] - mid[0]) > 0;
        const a0 = Math.atan2(l[1] - c3[1], l[0] - c3[0]), a1 = Math.atan2(cur[1] - c3[1], cur[0] - c3[0]);
        g.beginPath(); g.arc(X_(c3[0]), Y(c3[1]), c3[2] * V.s, -a0, -a1, ccw); g.stroke();
      }
    }
    else if (tan) {                                    // 접선 호 미리보기 (그림만 — 실제 호는 Rust 가 만든다)
      const d = SK.chain.dir, n = [-d[1], d[0]], pq = [cur[0] - l[0], cur[1] - l[1]], den = 2 * (pq[0] * n[0] + pq[1] * n[1]);
      if (Math.abs(den) < 1e-9) line(l, cur);
      else { const r = (pq[0] * pq[0] + pq[1] * pq[1]) / den, c = [l[0] + n[0] * r, l[1] + n[1] * r], a0 = Math.atan2(l[1] - c[1], l[0] - c[0]), a1 = Math.atan2(cur[1] - c[1], cur[0] - c[0]);
        g.beginPath(); g.arc(X_(c[0]), Y(c[1]), Math.abs(r) * V.s, -a0, -a1, r > 0); g.stroke(); }
    }
    else if (SK.tool === 'Line' || SK.tool === 'Profile') line(l, cur);
    else if (SK.tool === 'Rectangle') g.strokeRect(X_(a[0]), Y(a[1]), (cur[0] - a[0]) * V.s, -(cur[1] - a[1]) * V.s);
    else if (SK.tool === 'CenteredRectangle') g.strokeRect(X_(2 * a[0] - cur[0]), Y(2 * a[1] - cur[1]), 2 * (cur[0] - a[0]) * V.s, -2 * (cur[1] - a[1]) * V.s);
    else if (SK.tool === 'Circle') { g.beginPath(); g.arc(X_(a[0]), Y(a[1]), Math.hypot(cur[0] - a[0], cur[1] - a[1]) * V.s, 0, 7); g.stroke(); }
    else if (SK.tool === 'Arc3') { g.beginPath(); g.moveTo(X_(a[0]), Y(a[1])); pts.slice(1).forEach(p => g.lineTo(X_(p[0]), Y(p[1]))); g.lineTo(X_(cur[0]), Y(cur[1])); g.stroke(); }
    g.setLineDash([]);
    const w = Math.abs(cur[0] - l[0]), h = Math.abs(cur[1] - l[1]), f = v => (+v.toFixed(2)) + '';
    const t = SK.tool === 'Circle' ? 'R ' + f(Math.hypot(w, h)) : SK.tool.includes('Rect') ? f(SK.tool[0] === 'C' ? 2 * w : w) + ' × ' + f(SK.tool[0] === 'C' ? 2 * h : h) : 'L ' + f(Math.hypot(w, h));
    g.font = '12px Ubuntu, sans-serif'; g.fillStyle = '#ffd08a'; g.fillText(t, X_(cur[0]) + 12, Y(cur[1]) - 10);
  }
  const DRAGDRAW = ['Rectangle', 'CenteredRectangle', 'Circle', 'Line'];
  let parc = false;                               // Profile: 끝점에서 끄는 중(접선 호)
  let drawPrev = null;                            // 끌어서 그리는 중 [첫 점, 지금]
  let boxSel = null;                              // 사각 고르기 [x0,y0,x1,y1] mm
  // 그래픽 속성: 굵기 번호 1~8 → 화면 픽셀, 선 종류 번호 1~8 → 점선 무늬 (공용 막대 gpMenu 의 차례와 같음)
  const GFX_W = [1, 1.6, 2.4, 3, 3.8, 4.8, 6, 7], GFX_D = [null, [2, 3], [8, 4], [10, 3, 2, 3], [12, 3, 2, 3, 2, 3], [1, 2], [16, 5], [18, 4, 2, 4]];
  // 공용 Graphic Properties 막대(window.swGraphic)를 스케치 안에서는 고른 스케치 요소로 돌린다. 스케치 밖에서는 본래대로
  function wrapGraphic() {
    const G = window.swGraphic; if (!G || G.skWrapped) return; G.skWrapped = true;
    const n = () => SK ? SK.geos.filter(q => q.sel && !q.sys).length + (SK.texts || []).filter(t => t.sel).length : 0;
    const apply = a => {
      if (a && a.opacity !== undefined && a.color === undefined && a.weight === undefined && a.type === undefined) return say('Graphic Properties: 스케치 선에는 투명도가 없습니다 — 색·굵기·선 종류를 쓰세요');
      const m = {}; if (a && 'color' in a) m.color = a.color; if (a && a.weight) m.weight = +a.weight; if (a && a.type) m.type = +a.type; if (a && a.reset) m.reset = true; sk('gfx', m); };
    // 공통 창구(V161~): 작업대마다 등록한 것을 공용 막대가 찾아 부른다
    if (typeof G.provide === 'function') {
      G.provide('sk', { ok: () => !!on(), count: n, caps: () => ({ color: 1, opacity: 0, weight: 1, type: 1, text: 0 }),
        types: ['Solid', 'Dotted', 'Dashed', 'Dot-Dashed', 'Phantom', 'Small Dotted', 'Long Dashed', 'Long Dot-Dashed'].map((t, i) => [i + 1, (i + 1) + ': ' + t]),
        weights: [.13, .35, .7, 1, 1.4, 2, 2.6, 3].map((w, i) => [i + 1, (i + 1) + ': ' + w.toFixed(2) + ' mm']),
        apply, reset: () => sk('gfx', { reset: true }) });
      return;
    }
    // 창구 등록이 없는 판: 공용 함수를 스케치 안에서만 스케치 쪽으로 돌린다. 스케치 밖에서는 본래대로
    const o = { ok: G.ok, target: G.target, apply: G.apply, reset: G.reset, props: G.props };
    G.ok = () => on() ? true : o.ok();
    G.target = () => on() ? (n() ? { sketch: true, n: n() } : null) : o.target();
    G.apply = a => on() ? apply(a) : o.apply(a);
    G.reset = () => on() ? sk('gfx', { reset: true }) : o.reset();
    G.props = () => on() ? say('Graphic Properties: 스케치 요소는 아래 막대의 색·굵기·선 종류 단추로 바꿉니다 (고른 뒤 누르세요)') : o.props();
  }
  const ZMIN = 1e-5, ZMAX = 2000;   // 보기 배율 한계 (픽셀/mm): 화면 1000 픽셀에 100 km ~ 0.5 mm
  // 스케치 도형 전체의 테두리 상자 [x0, y0, x1, y1] (축·원점 같은 바탕 요소는 뺌). 도형이 없으면 null
  const skBox = () => { if (!SK) return null; let b = [1e300, 1e300, -1e300, -1e300]; const add = (x, y) => { if (isFinite(x) && isFinite(y)) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; };
    (SK.geos || []).forEach(o => { if (o.sys) return; if (o.k === 'L') { add(o.a[0], o.a[1]); add(o.b[0], o.b[1]); } else if ((o.k === 'C' || o.k === 'A') && o.c) { add(o.c[0] - o.r, o.c[1] - o.r); add(o.c[0] + o.r, o.c[1] + o.r); } else { const q = o.a || o.p || o.c; if (q) add(q[0], q[1]); } });
    (SK.texts || []).forEach(t => t.loops.forEach(l => { for (let i = 0; i < l.length; i += 2) add(l[i], l[i + 1]); }));
    return b[0] <= b[2] ? b : null; };
  window.skDraw = () => { if (on()) window.draw2d(); };   // 호스트(도면 등)가 자기 그리기 함수 안에서 부르는 스케치 그리기
  const draw2dOld = window.draw2d;
  window.draw2d = () => {
    if (!on()) return draw2dOld();
    const host = HOST();
    if (!V.fit) { const hv = host && host.view;      // 호스트가 자기 보기를 주면 그대로 이어받는다 (화면이 튀지 않게)
      if (hv && hv.s > 0) { V.s = hv.s; V.ox = hv.ox; V.oy = hv.oy; } else { V.s = Math.min(W, H) / 260; V.ox = W / 2; V.oy = H / 2;
        // 도형이 있으면 도형 전체가 보이게 맞춘다 (큰 제품도 한눈에: 대표님 12/06). 작은 도형은 기본 보기보다 더 키우지 않음
        const b = skBox(); if (b) { const w = Math.max(b[2] - b[0], 1e-6), h = Math.max(b[3] - b[1], 1e-6), s = Math.min(W / w, H / h) * .8;
          if (s < V.s || b[0] < -W / 2 / V.s || b[2] > W / 2 / V.s || b[1] < -H / 2 / V.s || b[3] > H / 2 / V.s) { V.s = Math.max(ZMIN, Math.min(V.s, s)); V.ox = W / 2 - (b[0] + b[2]) / 2 * V.s; V.oy = H / 2 + (b[1] + b[3]) / 2 * V.s; } } } V.fit = true; }
    dimBox = []; symBox = [];
    // 스케치 뒤 3D 배경(공통 디자인, 기획서 50): 엔진에 지금 보기를 알리고, 3D 가 깔려 있으면 바탕을 비치게 칠한다
    //   Visu 3D: Usual = 비침(.38) · Low Light = 흐리게(.72) · No 3D Background = 가림
    if (host) { g.fillStyle = '#294682'; g.fillRect(0, 0, W, H); if (host.bg) { g.save(); try { host.bg(g, { s: V.s, ox: V.ox, oy: V.oy, w: W, h: H, X: X_, Y }); } catch (e) { console.error(e); } g.restore(); } }
    else if (window.SWWEB && window.ipc) { const k = [V.s, V.ox, V.oy, W, H].join(); if (k !== V.sent) { V.sent = k; window.ipc.postMessage(JSON.stringify({ t: 'skview', s: V.s, ox: V.ox, oy: V.oy, w: W, h: H })); } g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(41,70,130,' + BGA[V.bg || 'usual'] + ')'; g.fillRect(0, 0, W, H); }
    else { g.fillStyle = '#294682'; g.fillRect(0, 0, W, H); }
    if (!host && window.SWPhoto) { try { SWPhoto.drawSketch(g, { s: V.s, X: X_, Y, plane: SK.plane, tilt: SK.tilt }); } catch (e) { console.warn(e); } }   // 사진 깔기(ext/model/photo.js): 격자 아래 바탕
    syncStep();
    if (SK.grid) {
      let st = gridStep(); const big = st * (/^2/.test(String(+st.toPrecision(1))) ? 5 : /^5/.test(String(+st.toPrecision(1))) ? 2 : 10);
      g.lineWidth = 1;
      for (let x = Math.ceil(mm(0, 0)[0] / st) * st; X_(x) < W; x += st) { g.strokeStyle = Math.abs(x / big - Math.round(x / big)) < 1e-6 ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.16)'; g.beginPath(); g.moveTo(X_(x), 0); g.lineTo(X_(x), H); g.stroke(); }
      for (let y = Math.ceil(mm(0, H)[1] / st) * st; Y(y) > 0; y += st) { g.strokeStyle = Math.abs(y / big - Math.round(y / big)) < 1e-6 ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.16)'; g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); g.stroke(); }
    }
    // 3D 모서리(스케치 평면에 비친 것)
    g.strokeStyle = 'rgba(190,210,255,.45)'; g.lineWidth = 1; (SK.bg || []).forEach(e => line(e[0], e[1]));
    // 둥근 면의 옆모습 끝 선(조금 밝게)과 원통 축 선(일점쇄선) — Project 3D Elements 로 따올 수 있다
    g.strokeStyle = 'rgba(215,230,255,.8)'; g.lineWidth = 1.2; (SK.bgsil || []).forEach(e => line(e[0], e[1]));
    g.strokeStyle = 'rgba(255,225,74,.6)'; g.setLineDash([12, 4, 2, 4]); (SK.bgax || []).forEach(e => line(e[0], e[1])); g.setLineDash([]);
    // 스케치 평면이 제품을 자른 선(교선) — 분홍. Intersect 3D Elements 로 따올 수 있다
    g.strokeStyle = 'rgba(255,110,210,.95)'; g.lineWidth = 1.6; (SK.bgint || []).forEach(e => line(e[0], e[1]));
    (SK.bgintarc || []).forEach(a => { g.beginPath(); g.arc(X_(a[0]), Y(a[1]), a[2] * V.s, -a[3], -a[4], true); g.stroke(); });
    (SK.bgintcur || []).forEach(c => { g.beginPath(); c.forEach((q, i) => i ? g.lineTo(X_(q[0]), Y(q[1])) : g.moveTo(X_(q[0]), Y(q[1]))); g.stroke(); });
    // H·V 축
    const axOn = i => (SK.axsel || [])[i] || SK.refs.some(r => r[0] === 'G' && r[1] === i), axHov = i => hov && hov[0] === 'G' && hov[1] === i;
    [0, 1].forEach(i => { g.strokeStyle = axOn(i) ? COL.sel : axHov(i) ? '#fff3a8' : '#ffe14a'; g.lineWidth = axOn(i) ? 2.8 : axHov(i) ? 2.6 : 1.5; g.beginPath(); if (i) { g.moveTo(V.ox, 0); g.lineTo(V.ox, H); } else { g.moveTo(0, V.oy); g.lineTo(W, V.oy); } g.stroke(); });
    g.fillStyle = '#ffe14a'; g.font = '13px Ubuntu, sans-serif'; { // H·V 가 3D 의 어느 축인지 함께 적는다 (zx 평면은 H = Z, V = X — CATIA 와 같음. 기울어진 면은 축 이름 없음)
      const ax = SK.tilt ? null : ({ XY: ['X', 'Y'], YZ: ['Y', 'Z'], ZX: ['Z', 'X'] })[SK.plane];
      const hl = ax ? `H (${ax[0]})` : 'H', vl = ax ? `V (${ax[1]})` : 'V';
      g.fillText(hl, W - (ax ? 40 : 18), Math.min(H - 8, Math.max(14, V.oy - 6))); g.fillText(vl, Math.min(W - (ax ? 40 : 16), Math.max(4, V.ox + 8)), 16); }
    // 도형
    const picked = new Set(SK.refs.filter(r => r[0] === 'G').map(r => r[1]));
    // 곡선(스플라인·타원 등)은 토막 하나에 마우스를 올려도 곡선 전체가 굵어진다 (14차)
    const hc = hov && hov[0] === 'G' ? (SK.curves || []).find(c => c.g.includes(hov[1])) : null, hset = new Set(hc ? hc.g : hov && hov[0] === 'G' ? [hov[1]] : []);
    SK.geos.forEach(o => {
      // 그래픽 속성(Graphic Properties 막대): 색을 준 요소는 구속 상태 색 대신 그 색, 굵기·선 종류도 따로
      const gf = o.gfx || null, gc = gf && gf.c ? 'rgb(' + gf.c.map(x => Math.round(x * 255)).join(',') + ')' : null;
      const c = o.sel || picked.has(o.i) ? COL.sel : gc || (o.con ? COL.con : COL[o.st] || COL.under);
      const gw = gf && gf.w ? GFX_W[gf.w - 1] : 2, gd = gf && gf.t > 1 ? GFX_D[gf.t - 1] : null;
      g.strokeStyle = c; g.fillStyle = c; g.lineWidth = o.sel ? gw + .6 : hset.has(o.i) ? gw + 1.6 : gw; g.setLineDash(gd || (o.con ? [6, 4] : []));
      if (o.k === 'L') line(o.a, o.b);
      else if (o.k === 'C') { g.beginPath(); g.arc(X_(o.c[0]), Y(o.c[1]), o.r * V.s, 0, 7); g.stroke(); }
      else if (o.k === 'A') { g.beginPath(); g.arc(X_(o.c[0]), Y(o.c[1]), o.r * V.s, -o.a0, -o.a1, true); g.stroke(); }
      else if (o.k === 'P') { const x = X_(o.a[0]), y = Y(o.a[1]); g.setLineDash([]); g.beginPath();
        if (o.con) { g.lineWidth = 1.2; g.moveTo(x - 3.5, y - 3.5); g.lineTo(x + 3.5, y + 3.5); g.moveTo(x - 3.5, y + 3.5); g.lineTo(x + 3.5, y - 3.5); g.stroke(); g.beginPath(); g.arc(x, y, 5, 0, 7); }   // 참조점(보조점): 동그라미 안 ×, 3D 에 안 보임
        else { g.moveTo(x - 5, y); g.lineTo(x + 5, y); g.moveTo(x, y - 5); g.lineTo(x, y + 5); }   // 실선 점: +, 3D 에 노란 십자로 보임
        g.stroke(); }
      g.setLineDash([]);
    });
    // 고른 스플라인은 지나가는 점을 잇는 옅은 점선을 보여 준다 (끌어서 고칠 점)
    // 글자(Text): 윤곽선 + 옅은 속칠(속 구멍은 비움). 끌어 옮기는 중이면 그만큼 밀어서 보여 준다
    (SK.texts || []).forEach(t => {
      const gf = t.gfx || null, gc = gf && gf.c ? 'rgb(' + gf.c.map(x => Math.round(x * 255)).join(',') + ')' : null;
      const c = t.sel ? COL.sel : gc || (t.con ? COL.con : '#e8f0ff'), mvd = P && P.mode === 'text' && P.ti === t.i && P.dm ? P.dm : [0, 0];
      g.beginPath();
      t.loops.forEach(l => { for (let i = 0; i < l.length; i += 2) { const x = X_(l[i] + mvd[0]), y = Y(l[i + 1] + mvd[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); });
      g.globalAlpha = t.con ? .08 : .22; g.fillStyle = c; g.fill('evenodd'); g.globalAlpha = 1;
      if (t.stroke) {   // 한 줄 글씨: 굵기 테두리는 옅게만, 가운데 선을 선으로 그린다
        g.strokeStyle = c; g.globalAlpha = .45; g.lineWidth = .7; g.stroke(); g.globalAlpha = 1;
        g.beginPath(); (t.lines || []).forEach(l => { for (let i = 0; i < l.length; i += 2) { const x = X_(l[i] + mvd[0]), y = Y(l[i + 1] + mvd[1]); i ? g.lineTo(x, y) : g.moveTo(x, y); } });
      }
      g.strokeStyle = c; g.lineWidth = (gf && gf.w ? GFX_W[gf.w - 1] : 1.4) + (t.sel ? .6 : 0); g.setLineDash(gf && gf.t > 1 ? GFX_D[gf.t - 1] : t.con ? [6, 4] : []); g.stroke(); g.setLineDash([]);
      if (t.sel) { const x = X_(t.at[0] + mvd[0]), y = Y(t.at[1] + mvd[1]); g.fillStyle = COL.sel; g.fillRect(x - 3, y - 3, 6, 6); }   // 기준점
    });
    (SK.curves || []).forEach(c => { if (c.k !== 'spline' || c.cp.length < 2 || !SK.geos.some(o => o.sel && c.g.includes(o.i))) return;
      g.strokeStyle = 'rgba(255,208,138,.7)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); c.cp.forEach((q, i) => i ? g.lineTo(X_(q[0]), Y(q[1])) : g.moveTo(X_(q[0]), Y(q[1]))); if (c.closed) g.closePath(); g.stroke(); g.setLineDash([]); });
    const pp = new Set(SK.refs.filter(r => r[0] === 'P').map(r => r[1]));
    SK.pts.forEach(p => { const x = X_(p.p[0]), y = Y(p.p[1]); g.fillStyle = p.sel || pp.has(p.i) ? COL.sel : p.det ? COL.iso : '#ffffff'; g.fillRect(x - 2.5, y - 2.5, 5, 5); });
    SK.cons.forEach(c => c.t === 'dim' ? drawDim(c) : drawSym(c));
    preview();
    if (boxSel) {   // 219판 (대표님 12/10, AutoCAD 처럼): 왼쪽 → 오른쪽 = 실선 파랑(통째로 든 것만), 오른쪽 → 왼쪽 = 점선 초록(걸치기만 해도)
      const cr = boxSel[2] < boxSel[0], x0 = X_(Math.min(boxSel[0], boxSel[2])), y0 = Y(Math.max(boxSel[1], boxSel[3])), w = Math.abs(boxSel[2] - boxSel[0]) * V.s, h = Math.abs(boxSel[3] - boxSel[1]) * V.s;
      g.fillStyle = cr ? 'rgba(34,197,94,.12)' : 'rgba(59,130,246,.12)'; g.fillRect(x0, y0, w, h);
      g.strokeStyle = cr ? '#22c55e' : '#3b82f6'; g.setLineDash(cr ? [6, 4] : []); g.lineWidth = 1.2; g.strokeRect(x0, y0, w, h); g.setLineDash([]);
      g.font = '11px Ubuntu, "Malgun Gothic", sans-serif'; g.fillStyle = cr ? '#86efac' : '#93c5fd'; g.fillText(cr ? '걸치면 고름' : '통째로 든 것만', x0 + 4, y0 - 4);
    }
    if (SNP && on() && (drawing() || X)) {   // 219판: 찍힐 점(객체 스냅)과 그 도형
      const o = SK.geos.find(q => q.i === SNP.gi);
      if (o) { g.save(); g.strokeStyle = 'rgba(56,189,248,.95)'; g.lineWidth = 3; g.setLineDash([]);
        if (o.k === 'L') line(o.a, o.b); else if (o.k === 'C' || o.k === 'A') { g.beginPath(); o.k === 'C' ? g.arc(X_(o.c[0]), Y(o.c[1]), o.r * V.s, 0, 7) : g.arc(X_(o.c[0]), Y(o.c[1]), o.r * V.s, -o.a0, -o.a1, true); g.stroke(); }
        g.restore(); }
      if (window.SWSnap) SWSnap.mark(g, X_(SNP.p[0]), Y(SNP.p[1]), SNP.kind);
    }
    // 상태 표시
    const t = SK.empty ? '빈 스케치 — 오른쪽 도구로 그리세요' : SK.iso ? '● ISO-CONSTRAINED (완전 구속: 녹색)' : `○ 자유도 ${SK.dof} (흰색 = 덜 구속)`;
    g.font = '12px Ubuntu, "Malgun Gothic", sans-serif'; const w = g.measureText(t).width + 16;
    g.fillStyle = 'rgba(15,23,42,.75)'; g.fillRect(12, H - 34, w, 24); g.fillStyle = SK.iso ? COL.iso : '#ffffff'; g.fillText(t, 20, H - 17);
    const tl = `${host && host.label ? host.label : SK.tilt ? 'Face (기울어진 면)' : SK.plane + ' plane'} · ${SK.tool}${SK.sticky ? ' (계속)' : ''}${SK.snap ? ' · Snap ' + fmtStep(snapStep()) + ' mm' : ''}${SK.construction ? ' · Construction' : ''}`;
    const sb = window.SWSnap && SWSnap.bar && !SWSnap.bar.hidden ? SWSnap.bar.offsetHeight + 6 : 0;   // V233.87: 스냅 F3·직교 F8·격자 F9 막대가 보이면 그 위로 올려 겹치지 않게
    g.fillStyle = 'rgba(15,23,42,.75)'; const w2 = g.measureText(tl).width + 16; g.fillRect(W - w2 - 12, H - 34 - sb, w2, 24); g.fillStyle = '#cfe0fb'; g.fillText(tl, W - w2 - 4, H - 17 - sb);
  };

  // ---- 치수 고치기 (두 번 누르기) — 42번 D.4 모양의 작은 창
  let ed = null;
  const closeEd = () => { if (ed) { ed.remove(); ed = null; } };
  function editDim(c) {
    closeEd(); const r = cv.getBoundingClientRect(), b = dimBox.find(d => d.ci === c.i) || { x: X_(c.pos[0]), y: Y(c.pos[1]), h: 18 };
    ed = el('div', 'skdim', `<div class="t">Constraint Definition — ${c.label}</div><div class="r"><label>Value</label><input type="number" step="any"><span>${c.unit}</span></div><div class="b"><button class="ok">OK</button><button class="no">Cancel</button></div>`);
    ed.style.left = Math.max(4, Math.min(innerWidth - 230, r.left + b.x - 20)) + 'px'; ed.style.top = Math.min(innerHeight - 110, r.top + b.y + b.h + 6) + 'px';
    document.body.append(ed); const i = ed.querySelector('input'); i.value = +(+c.val).toFixed(3); i.focus(); i.select();
    const ok = () => { const v = parseFloat(i.value); if (!isFinite(v)) return say('숫자를 넣어 주세요'); sk('setdim', { ci: c.i, v }); closeEd(); };
    i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') ok(); else if (e.key === 'Escape') closeEd(); };
    ed.querySelector('.ok').onclick = ok; ed.querySelector('.no').onclick = closeEd; ed.onpointerdown = e => e.stopPropagation();
  }
  const st = document.createElement('style');
  st.textContent = '.skdim{position:fixed;z-index:60;width:220px;background:#f3f6fb;border:2px solid #1e3a8a;box-shadow:4px 6px 18px rgba(15,23,42,.45);font:13px Ubuntu,"Malgun Gothic",sans-serif;color:#0f172a}' +
    '.skdim .t{background:#1e3a8a;color:#fff;font-weight:500;padding:4px 8px}.skdim .r{display:flex;align-items:center;gap:6px;padding:8px}.skdim .r input{flex:1;min-width:0;border:1px solid #475569;padding:3px 5px;font:13px "Cascadia Mono",Consolas,monospace;background:#fff}' +
    '.skdim .r span{color:#475569;font-size:12px}.skdim .b{display:flex;justify-content:flex-end;gap:6px;padding:0 8px 8px}.skdim .b button{min-width:64px;background:#fff;border:1px solid #475569;border-radius:3px;padding:3px 8px;cursor:pointer;font:inherit}' +
    '.skdim .b button:hover{background:#cfe0fb}.skdim .ok::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#16a34a;margin-right:5px}.skdim .no::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#dc2626;margin-right:5px}';
  document.head.append(st);

  // ---- 입력
  const inBox = (list, p) => list.find(b => p[0] >= b.x - 2 && p[0] <= b.x + b.w + 2 && p[1] >= b.y - 2 && p[1] <= b.y + b.h + 2);
  /* ───── 219판 (대표님 12/10): 객체 스냅(F3)·직교(F8)·격자(F9) — 도면과 같은 window.SWSnap ───── */
  let SNP = null;   // 지금 잡힐 점 {p, kind, gi}
  const snapEnts = () => { const out = [{ k: 'P', p: [0, 0], gi: -1 }]; (SK.geos || []).forEach(o => { if (o.sys) return;
    if (o.k === 'L') out.push({ k: 'L', a: o.a, b: o.b, gi: o.i }); else if (o.k === 'C') out.push({ k: 'C', c: o.c, r: o.r, gi: o.i }); else if (o.k === 'A') out.push({ k: 'A', c: o.c, r: o.r, a0: o.a0, a1: o.a1, gi: o.i }); else if (o.k === 'P' && o.a) out.push({ k: 'P', p: o.a, gi: o.i }); }); return out; };
  function snapAt(m) {
    SNP = null; if (!SK || !window.SWSnap || !(drawing() || (X && (X.k === 'pts' || X.k === 'spline')))) return;
    const es = snapEnts(), h = SWSnap.find(es, m, tol() * 1.6); if (h) SNP = { p: h.p, kind: h.kind, gi: es[h.e] ? es[h.e].gi : -1 };
  }
  const lastPt = () => { const pts = drawPrev ? [drawPrev[0]] : SK && SK.cmd || []; return pts.length ? pts[pts.length - 1] : null; };
  function orthoCur() { const l = lastPt(); if (cur && l && drawing() && window.SWSnap && SWSnap.ortho) cur = SWSnap.orthoPt(l, cur); }
  function fixPt(m, from) {   // 누른 자리 → 찍힐 점(스냅) 또는 직교·격자 자리
    snapAt(m); if (SNP) return SNP.p.slice();
    const l = from || lastPt(); let q = cur ? cur.slice() : m.slice();
    if (from || !cur) { q = m.slice(); if (SK.snap) { const st = snapStep(); q = [Math.round(q[0] / st) * st, Math.round(q[1] / st) * st]; } }
    if (l && window.SWSnap && SWSnap.ortho) q = SWSnap.orthoPt(l, q);
    return q;
  }
  const drawTol = () => (window.SWSnap && !SWSnap.on ? 1e-6 : tol());   // 스냅을 끄면 가까운 점에 붙지 않음
  window.__skOn = () => !!on(); window.__skState = () => SK; window.__skSnp = () => SNP;   // 219판 시험용
  setTimeout(() => { if (window.SWSnap) { SWSnap.gridHook = v => { if (!on()) return false; if (!!SK.snap !== !!v) sk('snap'); return true; }; SWSnap.gridState = () => (on() ? !!SK.snap : null); } }, 0);   // draft.js 가 뒤에 읽힘
  const hitEl = p => {                            // 끌기를 시작할 때만 쓰는 어림 판정 (정확한 고르기는 Rust)
    const t = tol();
    if (SK.pts.some(q => q.i !== 0 && Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < t * 1.3)) return true;
    return SK.geos.some(o => {
      if (o.k === 'L') { const d = [o.b[0] - o.a[0], o.b[1] - o.a[1]], l2 = d[0] * d[0] + d[1] * d[1] || 1e-12, u = Math.max(0, Math.min(1, ((p[0] - o.a[0]) * d[0] + (p[1] - o.a[1]) * d[1]) / l2));
        return Math.hypot(p[0] - o.a[0] - d[0] * u, p[1] - o.a[1] - d[1] * u) < t; }
      if (o.k === 'C' || o.k === 'A') return Math.abs(Math.hypot(p[0] - o.c[0], p[1] - o.c[1]) - o.r) < t;
      return false;
    });
  };
  // 마우스를 올린 자리에서 잡힐 것(어림: 가장 가까운 선·원, 없으면 축) — 누르기 전에 굵게 보여 준다. 실제 고르기는 Rust
  let hov = null;
  const hovAt = p => {
    const t = ptol(); let best = null, bd = t;
    SK.geos.forEach(o => { let d = 1e9;
      if (o.k === 'L') { const v = [o.b[0] - o.a[0], o.b[1] - o.a[1]], l2 = v[0] * v[0] + v[1] * v[1] || 1e-12, u = Math.max(0, Math.min(1, ((p[0] - o.a[0]) * v[0] + (p[1] - o.a[1]) * v[1]) / l2)); d = Math.hypot(p[0] - o.a[0] - v[0] * u, p[1] - o.a[1] - v[1] * u); }
      else if (o.k === 'C' || o.k === 'A') d = Math.abs(Math.hypot(p[0] - o.c[0], p[1] - o.c[1]) - o.r);
      if (d < bd) { bd = d; best = ['G', o.i]; } });
    const dh = Math.abs(p[1]), dv = Math.abs(p[0]); return best || (dh < t || dv < t ? ['G', dv <= dh ? 1 : 0] : null);
  };
  /* ───── V233.87 (대표님 12/25, 맥북 트랙패드): 2D(도면·스케치) 화면 이동·확대 — 도면(draft.js)과 같이 씀 (window.SW2DIn) ─────
     두 손가락 위아래 쓸기 = 확대·축소(조금씩 부드럽게), 두 손가락 좌우 쓸기 = 좌우 이동, 집기(핀치) = 확대·축소,
     두 손가락으로 꾹 눌러(오른쪽 단추) 끌기 = 화면 이동, 안 움직이고 떼면 예전처럼 메뉴. 마우스 휠 한 칸은 예전과 같은 1.15배. */
  window.SW2DIn = window.SW2DIn || (() => {
    let mode = '', mt = 0, R = null, eat = 0;
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    return {
      wheel(e) {   // → { f: 확대 배율(1 = 그대로), px: 가로 이동 화면 픽셀 }
        const k = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, dx = (e.deltaX || 0) * k, dy = (e.deltaY || 0) * k, now = performance.now();
        if (e.ctrlKey && Math.abs(dy) < 50) { mode = 'z'; mt = now; return { f: cl(Math.exp(-dy * 0.01), 1 / 1.5, 1.5), px: 0 }; }   // 트랙패드 집기
        if (!mode || now - mt > 200) mode = Math.abs(dx) > Math.abs(dy) ? 'p' : 'z';   // 한 번 쓸기 동안은 처음 방향으로 고정 (비스듬히 쓸어도 흔들리지 않게)
        mt = now;
        if (mode === 'p') return { f: 1, px: -dx };
        return { f: cl(Math.pow(1.15, -dy / 100), 1 / 1.32, 1.32), px: 0 };
      },
      rdown(e, cv) { if (e.button !== 2) return false; R = { id: e.pointerId, x: e.clientX, y: e.clientY, mv: 0 }; eat = performance.now(); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 만든 신호 */ } return true; },
      rmove(e, pan) { if (!R || e.pointerId !== R.id) return false; const dx = e.clientX - R.x, dy = e.clientY - R.y; R.x = e.clientX; R.y = e.clientY; R.mv += Math.abs(dx) + Math.abs(dy); if (R.mv >= 4) pan(dx, dy); return true; },
      rup(e, cv) { if (!R || e.pointerId !== R.id) return false; const r = R; R = null; eat = performance.now();
        if (r.mv < 4 && e.type === 'pointerup') cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));   // 안 움직이고 뗌 = 메뉴
        return true; },
      eat(e) { if (!e.isTrusted) return false; if (R || performance.now() - eat < 700) { e.preventDefault(); return true; } return false; },   // 브라우저 메뉴 신호(맥은 누를 때, 윈도우는 뗄 때)는 막고 위에서 직접 띄움
      dragging: () => !!R,
    };
  })();
  const dn = cv.onpointerdown, mv = cv.onpointermove, up = cv.onpointerup, wh = cv.onwheel, cm = cv.oncontextmenu, cc = cv.onpointercancel;
  let P = null;                                   // 누르고 있는 동안의 상태
  // ---- 글자(Text) 도구: 자리를 찍고 → 창에서 글·높이·각도 → 윤곽선으로 들어감. 고르고 끌면 옮기고, 두 번 누르면 고친다
  let textPick = false;
  const textAt = p => { const ts = SK && SK.texts || []; for (let k = ts.length - 1; k >= 0; k--) { const t = ts[k];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; t.loops.forEach(l => { for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]); } });
    const m = tol() * .5; if (p[0] >= x0 - m && p[0] <= x1 + m && p[1] >= y0 - m && p[1] <= y1 + m) return t; } return null; };
  // 글꼴: 엔진에 한글 글꼴이 없으면(브라우저는 PC 글꼴을 못 읽음) 도면과 같이 쓰는 기억 자리(IndexedDB sw-draft/pdffont)에서 꺼내거나 파일을 받아 넘긴다
  const fontDb = (mode, fn) => new Promise((ok, no) => { try { const o = indexedDB.open('sw-draft', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error);
    o.onsuccess = () => { try { const tx = o.result.transaction('kv', mode), rq = fn(tx.objectStore('kv')); tx.oncomplete = () => { ok(rq && rq.result); o.result.close(); }; tx.onerror = () => no(tx.error); } catch (e) { no(e); } }; } catch (e) { no(e); } });
  let fontName = '';
  const fontSend = (name, data) => { fontName = name; send({ t: 'draft', c: 'font', name, quiet: true, b64: SW.b64(data) }); };
  const fontRemembered = () => fontDb('readonly', st => st.get('pdffont')).then(v => { if (v && v.data) { fontSend(v.name, v.data); return v.name; } return ''; }).catch(() => '');
  const fontPick = () => SW.pickFile('.ttf,.otf,.ttc').then(f => { if (!f) return ''; fontSend(f.name, f.u8); fontDb('readwrite', st => st.put({ name: f.name, data: f.u8 }, 'pdffont')).catch(() => { /* 이번에만 */ }); return f.name; });
  function textDlg(t, at) {
    if (!inSk('Text')) return;
    const v = t || { s: '', h: 10, ang: 0, at: at || [0, 0] };
    const row = (id, lab, val, unit) => `<div class="fr"><label>${lab}</label><input id="${id}" value="${val}" style="width:90px"><span style="margin-left:4px;color:#475569">${unit || ''}</span></div>`;
    const d = skModal(t ? '글자 고치기 (Text)' : '글자 넣기 (Text)',
      `<div class="fr"><label>글 (Text)</label></div><textarea id="tx-s" rows="2" style="width:100%;box-sizing:border-box;font:14px 'Malgun Gothic',sans-serif">${esc(v.s)}</textarea>` +
      row('tx-h', '글자 높이 (Height)', v.h, 'mm') + row('tx-a', '각도 (Angle)', v.ang, '°') + row('tx-x', '기준점 H', +(+v.at[0]).toFixed(4), 'mm') + row('tx-y', '기준점 V', +(+v.at[1]).toFixed(4), 'mm') +
      `<div class="fr" style="margin-top:6px"><label>글자 꼴 (Type)</label><select id="tx-k" style="flex:1"><option value="stroke">한 줄 글씨 (선 + 굵기)</option><option value="outline">글꼴 윤곽선 (글꼴 파일)</option></select></div>` +
      `<div id="tx-wr">` + row('tx-w', '선 굵기 (Width)', v.w || Math.round(v.h * 10) / 100, 'mm') + `</div>` +
      `<div class="fr" id="tx-fr" style="margin-top:6px"><label>글꼴 (Font)</label><span id="tx-f" style="flex:1;color:#334155"></span><button id="tx-fb" type="button">글꼴 파일 고르기...</button></div>` +
      `<div id="tx-n" style="margin-top:6px;color:#475569;font-size:12px"></div>`,
      [['OK', d => { const q = id => d.querySelector('#' + id).value, n = id => parseFloat(q(id));
        const o = { s: q('tx-s'), h: n('tx-h'), ang: n('tx-a') || 0, x: n('tx-x') || 0, y: n('tx-y') || 0, font: fontName || (t && t.font) || '' };
        if (!o.s.trim()) { say('Text: 글을 적어 주세요'); return false; }
        if (!(o.h >= 0.2)) { say('Text: 글자 높이를 적어 주세요 (0.2 mm 이상)'); return false; }
        o.kind = q('tx-k');
        if (o.kind === 'stroke') { o.w = n('tx-w'); if (!(o.w >= 0.02 && o.w <= o.h)) { say('Text: 선 굵기는 0.02 mm ~ 글자 높이 사이로 적어 주세요'); return false; } }
        else if (!hasFont) { say('Text: 먼저 글꼴 파일을 골라 주세요 (예: C:\\Windows\\Fonts\\malgun.ttf)'); return false; }
        if (t) o.edit = t.i; sk('text', o); }], ['Cancel']]);
    const kd = d.querySelector('#tx-k'); kd.value = t && !t.stroke ? 'outline' : 'stroke';
    const kshow = () => { const st = kd.value === 'stroke'; d.querySelector('#tx-wr').style.display = st ? '' : 'none'; d.querySelector('#tx-fr').style.display = st ? 'none' : '';
      d.querySelector('#tx-n').textContent = st ? '글자는 가운데 한 줄 선으로 들어갑니다. 나가서 Pad 는 선 굵기만큼 돋우고, Pocket 은 선 굵기만큼 새깁니다.' : '글자는 글꼴의 윤곽선으로 들어갑니다. 나가서 Pad = 양각, Pocket = 음각 글자.'; };
    kd.onchange = kshow; kshow();
    { const hI = d.querySelector('#tx-h'), wI = d.querySelector('#tx-w'); let wAuto = !t; wI.oninput = () => { wAuto = false; }; hI.addEventListener('input', () => { const h = parseFloat(hI.value); if (wAuto && h > 0) wI.value = Math.round(h * 10) / 100; }); }
    let hasFont = !!(SK && SK.font);
    const ft = d.querySelector('#tx-f'), show = () => { ft.textContent = hasFont ? (fontName || (t && t.font) || 'PC 한글 글꼴') : '없음 — 글꼴 파일을 한 번 골라 주세요'; ft.style.color = hasFont ? '#334155' : '#b91c1c'; };
    show(); if (!hasFont) fontRemembered().then(n => { if (n) { hasFont = true; show(); } });
    d.querySelector('#tx-fb').onclick = () => fontPick().then(n => { if (n) { hasFont = true; show(); } });
    requestAnimationFrame(() => { const x = d.querySelector('#tx-s'); if (x) { x.focus(); x.select(); } });
  }
  ACT.sk_text = () => { if (!inSk('Text')) return; if (SK.tool !== 'Select') sk('tool', { name: 'Select' }); if (X) setX(null); textPick = true; say('Text: 글자를 놓을 자리(첫 글자 왼쪽 아래)를 누르세요 (Esc = 취소)'); };
  if (window.SWKeys) SWKeys.on('Text', () => ACT.sk_text());
  window.skText = { open: () => ACT.sk_text(), dialog: (t, at) => textDlg(t, at) };   // 검수·다른 작업대용
  let lastUp = [0, 0, 0];
  cv.onpointerdown = e => {
    if (!on()) return dn(e);
    if (e.button === 2) { closeEd(); SW2DIn.rdown(e, cv); return; }   // V233.87: 오른쪽(두 손가락 꾹) 끌기 = 화면 이동
    closeEd(); cv.setPointerCapture(e.pointerId); const px = evpx(e);
    P = { b: e.button, px, last: [e.clientX, e.clientY], d0: [e.clientX, e.clientY], moved: 0, mode: e.button === 1 || e.pointerType === 'touch' && e.isPrimary === false ? 'pan' : '', m0: evmm(e) };
    if (e.button === 2) P.mode = 'ctx';
    if (drawing() && SNP) P.s0 = SNP.p.slice();   // 219판: 끌어 그리기의 첫 점도 찍힐 점에
  };
  cv.onpointermove = e => {
    if (!on()) return mv(e);
    if (SW2DIn.rmove(e, (dx, dy) => { V.ox += dx; V.oy += dy; draw(); })) return;
    cur = evmm(e);
    if (SK.snap && drawing() && !e.shiftKey) { const s = snapStep(); cur = [Math.round(cur[0] / s) * s, Math.round(cur[1] / s) * s]; }
    { const before = SNP; snapAt(evmm(e)); if (SNP) cur = SNP.p.slice(); else orthoCur(); if (String(before && before.p) !== String(SNP && SNP.p)) { if (!P) draw(); } }
    if (!P) { let re = (drawing() && SK.cmd.length) || (X && (X.k === 'pts' || X.k === 'spline'));
      const h = (SK.tool === 'Constraint' || SK.tool === 'Select') && !(X && (X.k === 'pts' || X.k === 'spline')) && !inBox(dimBox, evpx(e)) ? hovAt(evmm(e)) : null;
      if (String(h) !== String(hov)) { hov = h; re = true; }
      if (re) draw(); return; }
    const dx = e.clientX - P.last[0], dy = e.clientY - P.last[1]; P.last = [e.clientX, e.clientY]; P.moved = Math.max(P.moved, Math.hypot(e.clientX - P.d0[0], e.clientY - P.d0[1]));   // 누른 자리에서 가장 멀리 간 거리
    if (P.mode === 'pan' || P.b === 1) { V.ox += dx; V.oy += dy; return draw(); }
    if (P.b !== 0 || P.moved < CLICK) return;
    const m = evmm(e);
    if (!P.mode) {
      if (X && X.k !== 'axis') P.mode = 'none';
      else if (SK.tool === 'Profile' && SK.chain) { P.mode = SK.chain.dir ? 'parc' : 'none'; parc = P.mode === 'parc'; }
      else if (SK.tool !== 'Select') P.mode = DRAGDRAW.includes(SK.tool) && !SK.cmd.length ? 'draw' : 'none';
      else { const d = inBox(dimBox, P.px);
        if (d) P.mode = 'dim', P.ci = d.ci;
        else if (!hitEl(P.m0) && textAt(P.m0)) { P.mode = 'text'; P.ti = textAt(P.m0).i; P.at0 = textAt(P.m0).at.slice(); }
        else if (hitEl(P.m0)) { P.mode = 'el'; sk('dragstart', { x: P.m0[0], y: P.m0[1], tol: tol(), ctrl: e.ctrlKey }); }
        else P.mode = 'box'; }
    }
    if (P.mode === 'text') { let dm = [m[0] - P.m0[0], m[1] - P.m0[1]]; if (SK.snap && !e.shiftKey) { const st = snapStep(), r = v => Math.round(v / st) * st; dm = [r(P.at0[0] + dm[0]) - P.at0[0], r(P.at0[1] + dm[1]) - P.at0[1]]; } P.dm = dm; return draw(); }
    if (P.mode === 'dim') sk('dimpos', { ci: P.ci, x: m[0], y: m[1] });
    else if (P.mode === 'el') sk('drag', { x: m[0], y: m[1], tol: tol(), shift: e.shiftKey });
    else if (P.mode === 'box') { boxSel = [P.m0[0], P.m0[1], m[0], m[1]]; draw(); }
    else if (P.mode === 'draw') { boxSel = null; drawPrev = [P.m0, cur]; draw(); }
    else if (P.mode === 'parc') draw();
  };
  cv.onpointerup = e => {
    if (!on()) return up(e);
    if (SW2DIn.rup(e, cv)) return;
    const p = P; P = null; if (!p) return;
    const m = evmm(e), px = evpx(e);
    if (p.mode === 'text') { if (p.dm && (p.dm[0] || p.dm[1])) sk('textmove', { i: p.ti, x: p.at0[0] + p.dm[0], y: p.at0[1] + p.dm[1] }); return draw(); }
    if (p.mode === 'el') return sk('dragend');
    if (p.mode === 'dim') return sk('selcon', { ci: p.ci, set: true });   // 치수 글자를 끌어 옮겼어도 그 치수는 고른 채로 남는다
    if (p.mode === 'parc') { parc = false; return sk('click', { x: m[0], y: m[1], tol: tol(), ctrl: false, shift: e.shiftKey, arc: true }); }   // 끝점에서 끌었다 놓음 = 접선 호
    if (p.mode === 'draw') {                       // 끌어서 그리기: 누른 곳 = 첫 점, 놓은 곳 = 둘째 점
      drawPrev = null; const o = { tol: drawTol(), ctrl: false, shift: e.shiftKey };
      if (X && X.k === 'axis') o.axis = true;
      const q0 = p.s0 || p.m0, q1 = fixPt(m, q0);
      sk('click', Object.assign({ x: q0[0], y: q0[1] }, o)); return sk('click', Object.assign({ x: q1[0], y: q1[1] }, o)); }
    if (p.mode === 'box') { const b = boxSel; boxSel = null; if (b) sk('box', { x0: b[0], y0: b[1], x1: b[2], y1: b[3], ctrl: e.ctrlKey, cross: b[2] < b[0] }); return draw(); }
    if (p.mode === 'none') return say('누르는 동안 마우스가 많이 움직여 누름으로 보지 않았습니다 — 그 자리를 다시 눌러 주세요');
    if (p.b !== 0 || p.moved >= CLICK) return;
    // 두 번 누르기: 치수 = 값 고치기, 그 밖 = 그리던 것 끝
    const t = performance.now(), dbl = t - lastUp[0] < 380 && Math.hypot(px[0] - lastUp[1], px[1] - lastUp[2]) < 6; lastUp = [dbl ? 0 : t, px[0], px[1]];
    if (textPick) { textPick = false; return textDlg(null, cur && SK.snap && !e.shiftKey ? cur.slice() : m); }
    const d = inBox(dimBox, px), s = inBox(symBox, px);
    const dimOf = b => b && SK.cons.find(c => c.i === b.ci && c.t === 'dim');
    if (dbl) {
      const c = dimOf(d);
      if (c) { sk('cancel'); setX(null); return editDim(c); }
      if (!X && SK.tool === 'Select' && textAt(m)) return textDlg(textAt(m));
      if (X && X.k === 'spline') {
        const pts = X.pts.slice(); X = null; mark(); hint = '';
        if (pts.length >= 2) return sk('shape', { kind: 'spline', pts, tol: tol() });
        return draw();
      }
      if (X) return;
      return sk('end');
    }
    if (X && X.k === 'spline') {
      const pt = cur && !e.shiftKey ? cur.slice() : m;
      if (X.pts.length >= 3 && Math.hypot(pt[0] - X.pts[0][0], pt[1] - X.pts[0][1]) < tol() * 1.4) {
        const pts = X.pts.slice(); X = null; mark(); hint = '';
        return sk('shape', { kind: 'spline_closed', pts, tol: tol() });
      }
      X.pts.push(pt);
      say(`Spline: 점 ${X.pts.length}개 찍음 — 이어서 찍거나 더블클릭·Enter 로 완료 (우클릭 = 닫기/메뉴)`);
      return draw();
    }
    if (X && X.k === 'pts') {                      // 점을 모으다가 다 차면 Rust 로
      X.pts.push(cur && !e.shiftKey ? cur.slice() : m);
      if (X.pts.length < X.steps.length) { say(ptsTip()); return draw(); }
      const x = X; X = null; mark(); hint = ''; return sk(x.op, { kind: x.kind, pts: x.pts, tol: tol() });
    }
    if (X && X.k !== 'axis') {                     // Mirror·Symmetry·Chamfer·Offset·Close·Complement: 누른 자리를 Rust 로
      const o = { x: m[0], y: m[1], tol: ptol() };
      if (X.k === 'chamfer') return sk('chamfer', Object.assign(o, { d: 5 }));
      if (X.k === 'offset') { setX(null); return sk('offset', o); }
      if (X.k === 'close_arc' || X.k === 'complement') { const opk = X.k; setX(null); return sk(opk, o); }
      if (X.k === 'project' || X.k === 'intersect' || X.k === 'silhouette') { hint = ''; return sk('project', Object.assign(o, { kind: X.k })); }
      sk('mirror', Object.assign(o, { copy: X.k === 'mirror' })); return setXsoft();
    }   // 어느 도구를 쥐고 있든 치수 두 번 = 값 고치기
    if ((d || s) && SK.tool === 'Select') { const c = dimOf(d); if (c && c.sel && !e.ctrlKey) return editDim(c);   // 이미 고른 치수를 한 번 더 = 값 고치기
      return sk('selcon', { ci: (d || s).ci, ctrl: e.ctrlKey }); }
    if (d && SK.tool !== 'Select' && !SK.cmd.length && !(X && X.k !== 'axis')) {   // 그리기 도구를 쥔 채 치수 글자를 누르면 Select 로 바꾸고 그 치수를 고른다 (대표 11/30) — 한 번 더 누르거나 두 번 누르면 값 고치기
      sk('tool', { name: 'Select' }); if (X) setX(null); return sk('selcon', { ci: d.ci, ctrl: e.ctrlKey }); }
    const q = drawing() ? fixPt(m) : m;   // 219판: 그릴 때는 찍힐 점(스냅)·직교 자리로
    sk('click', { x: q[0], y: q[1], tol: SK.tool === 'Select' || SK.tool === 'Constraint' ? ptol() : drawTol(), ctrl: e.ctrlKey, shift: e.shiftKey, axis: !!(X && X.k === 'axis') });
  };
  cv.onpointercancel = e => { if (!on()) return cc && cc(e); if (P && P.mode === 'el') sk('dragend'); P = null; boxSel = null; parc = false; };
  cv.onwheel = e => {
    if (!on()) return wh(e);
    e.preventDefault(); const w = SW2DIn.wheel(e);
    if (w.px) { V.ox += w.px; return draw(); }   // V233.87: 두 손가락 좌우 쓸기 = 좌우 이동
    const px = evpx(e), m = mm(px[0], px[1]), k = w.f;
    V.s = Math.max(ZMIN, Math.min(ZMAX, V.s * k)); V.ox = px[0] - m[0] * V.s; V.oy = px[1] + m[1] * V.s; draw();
  };
  cv.oncontextmenu = e => {
    if (!on()) return cm(e);
    if (SW2DIn.eat(e)) return;
    e.preventDefault();
    // 1) 2D 스플라인 그리는 중 우클릭: 스플라인 닫기 · 끝내기 · 마지막 점 취소 메뉴
    if (X && X.k === 'spline') {
      const pts = X.pts;
      return popMenu([
        { label: '스플라인 완료 (열린 곡선)', dis: pts.length < 2, fn: () => { const p = pts.slice(); X = null; mark(); hint = ''; sk('shape', { kind: 'spline', pts: p, tol: tol() }); } },
        { label: '스플라인 닫기 (닫힌 곡선)', dis: pts.length < 3, fn: () => { const p = pts.slice(); X = null; mark(); hint = ''; sk('shape', { kind: 'spline_closed', pts: p, tol: tol() }); } },
        { sep: true },
        { label: '마지막 점 되돌리기', dis: !pts.length, fn: () => { pts.pop(); draw(); } },
        { label: '스플라인 취소', fn: () => { setX(null); say('스플라인 그리기를 취소했습니다'); } },
      ], e.clientX, e.clientY);
    }
    if (X) { const k = X.k; setX(null); sk(k === 'axis' ? 'escape' : 'cancel'); return say('명령을 끝냈습니다'); }
    // 2) CATIA V5 표준: Profile 로 이어 그리는 중 우클릭 → 직선 / 접선 호 / 3점 호 전환 및 닫기·끝내기 메뉴!
    if (SK.tool === 'Profile') {
      const pm = SK.pmode || 'Line', hasChain = !!SK.chain;
      return popMenu([
        { label: (pm === 'Line' ? '● ' : '   ') + '직선 그리기 (Line)', fn: () => { sk('profmode', { m: 'Line' }); draw(); } },
        { label: (pm === 'TangentArc' ? '● ' : '   ') + '접선 호 그리기 (Tangent Arc)', dis: !hasChain, fn: () => { sk('profmode', { m: 'TangentArc' }); draw(); } },
        { label: (pm === 'ThreePointArc' ? '● ' : '   ') + '3점 호 그리기 (Three-Point Arc)', dis: !hasChain, fn: () => { sk('profmode', { m: 'ThreePointArc' }); draw(); } },
        { sep: true },
        { label: '시작점으로 프로파일 닫기 (Close Profile)', dis: !hasChain, fn: () => sk('close_profile') },
        { label: '프로파일 그리기 완료 (Finish Profile)', dis: !hasChain, fn: () => sk('end') },
        { label: '프로파일 명령 종료 (Exit Profile)', fn: () => sk('escape') },
      ], e.clientX, e.clientY);
    }
    if (SK.cmd.length || SK.refs.length || SK.tool !== 'Select') return sk(SK.cmd.length || SK.refs.length ? 'end' : 'escape');
    const any = SK.geos.some(o => o.sel) || SK.cons.some(c => c.sel) || SK.pts.some(p => p.sel);
    popMenu([{ label: 'Fit All In', fn: () => { V.fit = false; draw(); } }, { label: 'Delete', key: 'D', dis: !any, fn: () => sk('delete') },
      { label: 'Copy', shortcut: 'Ctrl+C', dis: !SK.geos.some(o => o.sel), fn: () => skCopy() }, { label: 'Paste', shortcut: 'Ctrl+V', fn: () => skPaste() },
      { label: 'DXF·SVG 파일에서 붙여 넣기...', fn: () => skPasteFile() }, { label: 'Text...', fn: () => ACT.sk_text() }, { sep: true },
      { label: 'Construction/Standard Element', dis: !SK.geos.some(o => o.sel), fn: () => sk('construction') },
      { label: 'Constraints Defined in Dialog Box...', dis: !any, fn: () => conDialog() },
      { label: 'Project 3D Elements', fn: () => ACT.sk_project3d() },
      { label: 'Intersect 3D Elements', fn: () => ACT.sk_intersect3d() }, { label: 'Project 3D Silhouette Edges', fn: () => ACT.sk_silhouette() },
      { label: 'Project 3D Elements (All On Plane)', fn: () => ACT.sk_project3d_all() },
      ...['Translate', 'Rotate', 'Scale'].map(label => ({ label, dis: !SK.geos.some(o => o.sel), fn: () => ACT[label]() })),
      { label: 'Trim', fn: () => ACT.Trim() }, { label: 'Break', fn: () => ACT.Break() },
      { label: 'Mirror', dis: !SK.geos.some(o => o.sel), fn: () => ACT.Mirror() }, { label: 'Symmetry', dis: !SK.geos.some(o => o.sel), fn: () => ACT.sk_symmetry() }, { sep: true },
      { label: 'Auto Constraint', fn: () => cmd('SketchApplyAutoConstraint') }, { label: SK.grid ? 'Grid 끄기' : 'Grid 켜기', fn: () => sk('grid') },
      { label: SK.snap ? 'Snap to Point 끄기' : 'Snap to Point 켜기', fn: () => sk('snap') }, { sep: true },
      ...[['usual', 'Visu 3D: Usual'], ['low', 'Visu 3D: Low Light'], ['none', 'Visu 3D: No 3D Background']].map(([k, label]) => ({ label: ((V.bg || 'usual') === k ? '● ' : '') + label, fn: () => { V.bg = k; draw(); } })), { sep: true }, { label: 'Exit workbench', fn: () => cmd('ExitSketcher') }], e.clientX, e.clientY);
  };
  addEventListener('keydown', e => {
    if (!on() || e.target.matches('input,select,textarea')) return;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Escape' && window.SWPhoto && SWPhoto.mode()) { stop(); return SWPhoto.stopMode(); }   // 사진 깔기 마우스 모드(ext/model/photo.js)를 먼저 끝냄
    if (e.key === 'Enter' && X && X.k === 'spline' && X.pts.length >= 2) {
      stop(); const pts = X.pts.slice(); X = null; mark(); hint = ''; return sk('shape', { kind: 'spline', pts, tol: tol() });
    }
    if (e.key === 'Escape') { if (document.querySelector('.dlg,.menu')) return; stop(); if (textPick) { textPick = false; return say('Text: 취소했습니다'); } if (X) { const k = X.k; setX(null); return sk(k === 'axis' ? 'escape' : 'cancel'); } return sk('escape'); }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.code === 'KeyC' || e.code === 'KeyV')) { stop(); return e.code === 'KeyC' ? skCopy() : skPaste(); }
    if (e.defaultPrevented) return;                 // 단축키 표(keys.js)가 이미 처리했다 — 두 번 되돌리지 않게
    if (e.key === 'Delete' || e.key === 'Backspace') { stop(); return sk('delete'); }
    if (e.ctrlKey && !e.shiftKey && e.code === 'KeyZ') { stop(); return sk('undo'); }
    if (e.ctrlKey && (e.code === 'KeyY' || e.shiftKey && e.code === 'KeyZ')) { stop(); return sk('redo'); }
  }, true);
  // ---- 복사·붙여넣기 (14차): 스케치끼리, 드래프팅에서 복사한 선, DXF 글자, DXF·SVG 파일
  //  주고받는 꼴: {sw2d:1, ents:[{t:'L',a,b,con} | {t:'C',c,r,con} | {t:'A',c,r,a0,a1(라디안),con} | {t:'P',p,con}]}  (mm, 스케치 평면 2D)
  //  window.SWClip 에 두고, 되면 시스템 클립보드에도 글자로 넣는다
  // 붙일 자리: 스케치끼리와 DXF·SVG(글자·파일)는 원래 좌표 그대로 (원점 기준으로 그린 도면이 그 자리에 와야 함 — 강의 S02 P3). 붙인 뒤 화면을 전체 맞춤
  //  드래프팅에서 복사한 것만 시트 좌표라 묶음 가운데를 마우스 자리로(마우스가 밖이면 원점)
  let fitNext = false;
  const pasteAt = () => cur ? [cur[0], cur[1]] : [0, 0];
  const skCopy = () => {
    if (!SK) return;
    const ents = SK.geos.filter(o => o.sel).map(o => o.k === 'L' ? { t: 'L', a: o.a, b: o.b, con: o.con } : o.k === 'C' ? { t: 'C', c: o.c, r: o.r, con: o.con }
      : o.k === 'A' ? { t: 'A', c: o.c, r: o.r, a0: o.a0, a1: o.a1, con: o.con } : { t: 'P', p: o.a, con: o.con });
    if (!ents.length) return say2('복사: 먼저 요소를 고르세요');
    const txt = JSON.stringify({ sw2d: 1, from: 'sketch', ents });
    window.SWClip = { sw2d: 1, from: 'sketch', ents, txt };
    try { navigator.clipboard && navigator.clipboard.writeText(txt).catch(() => {}); } catch (_) {}
    say2(`복사했습니다: 요소 ${ents.length}개 — 다른 스케치에서 Ctrl+V`);
  };
  const say2 = m => { if (typeof say === 'function') say(m); };
  const pasteText = t => {
    if (!t) return false;
    const u = t.trim();
    if (u[0] === '{') { try { const o = JSON.parse(u); if (o && o.sw2d && Array.isArray(o.ents)) { sk('paste', Object.assign({ ents: o.ents }, o.from === 'sketch' ? {} : { at: pasteAt() })); return true; } } catch (_) {} return false; }
    if (/(^|\n)\s*0\s*\r?\n\s*SECTION/.test(u) || /ENTITIES/.test(u) && /\n\s*0\s*\r?\n/.test(u)) { fitNext = true; sk('paste', { dxf: u, name: 'clip.dxf' }); return true; }
    if (/^<(\?xml|svg)/i.test(u) && /<svg/i.test(u)) { fitNext = true; sk('paste', { dxf: u, name: 'clip.svg' }); return true; }
    return false;
  };
  const skPaste = () => {
    const C = window.SWClip;
    const fall = () => { if (C && C.ents && C.ents.length) sk('paste', Object.assign({ ents: C.ents }, C.from === 'sketch' ? {} : { at: pasteAt() })); else sk('paste', { ents: [] }); };
    let done = false;
    const t0 = setTimeout(() => { if (!done) { done = true; fall(); } }, 400);       // 클립보드 읽기 허락 창이 늦으면 안쪽 복사본으로
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) { clearTimeout(t0); done = true; return fall(); }
      navigator.clipboard.readText().then(t => {
        if (done) return; done = true; clearTimeout(t0);
        if (C && C.txt && t === C.txt) return fall();
        if (!pasteText(t)) fall();
      }, () => { if (!done) { done = true; clearTimeout(t0); fall(); } });
    } catch (_) { clearTimeout(t0); done = true; fall(); }
  };
  const skPasteFile = () => SW.pickFile('.dxf,.svg').then(f => { if (f) { fitNext = true; sk('paste', { b64: SW.b64(f.u8), name: f.name }); } });
  window.skCopy = skCopy; window.skPaste = skPaste; window.skPasteFile = skPasteFile;   // Edit 메뉴(공통)에서 부를 수 있게

  window.fitSketch = () => { V.fit = false; draw(); };
  window.skSetRefs = o => sk('bgset', { segs: o && o.segs || [], arcs: o && o.arcs || [] });   // 호스트가 참고 도형(뷰의 선·원)을 넘김: segs [[x1,y1,x2,y2]…], arcs [[cx,cy,r,a0,a1]…]
  { const f0 = ACT.view_fit_all; ACT.view_fit_all = () => { if (on() && !HOST()) { window.fitSketch(); say('Fit All In — 스케치 도형 전체'); } else if (f0) f0(); }; }   // 아래 막대 Fit All: 스케치 안에서는 스케치 도형 전체에 맞춤
  wrapGraphic(); addEventListener('load', wrapGraphic); setTimeout(wrapGraphic, 1500);   // bridge.js 가 뒤에 실려도 등록되게
  window.skView = () => ({ s: V.s, ox: V.ox, oy: V.oy, x: X ? X.k : '', dims: dimBox.map(b => ({ ci: b.ci, x: b.x + b.w / 2, y: b.y + b.h / 2 })) });   // 검수용: 보기 배율·원점 자리(읽기만)

  // ---- 엔진 → 화면
  let wasOn = false, hint = '';
  window.SWSketchNow = () => SK;                // 글 명령(ext/model/modelcmd.js)이 지금 스케치(선·점·구속)를 읽는 창구 (12/16)
  window.nativeSketch = (s, fromHost) => {
    if (HOST() && !fromHost) return;
    if (s) wrapGraphic();               // 호스트가 빌려 쓰는 동안 엔진의 본래 스케치 상태(대개 null)는 받지 않는다
    if (s) lastSk = s;
    SK = s;
    if (fitNext && s) { fitNext = false; V.fit = false; }
    if (projWait && s && s.geos.length > projWait.n) { clearTimeout(projWait.t); projWait = null; }   // 고른 선이 들어왔다 — 하나씩 따오기로 넘어가지 않음
    if (s && !wasOn) { V.fit = false; cur = null; }
    if (!s) closeEd();
    wasOn = !!s;
    if (!s) X = null;
    if (s) {
      if (X && X.k === 'axis' && s.tool !== 'Line') X = null;          // Axis 를 다 그렸다
      if (X && X.k !== 'axis' && s.tool !== 'Select') X = null;        // 다른 도구를 쥐었다
      if (X && X.soft && !s.hint.includes('누르세요')) X = null;         // Mirror·Symmetry 가 끝났다 (축을 못 맞혔으면 다시 기다림)
      else if (X) X.soft = false;
      mark();
      if (s.hint && s.hint !== hint) say(s.hint); hint = s.hint;
    }
    draw();
  };
  const setXsoft = () => { if (X) X.soft = true; };
  // 지금 쥔 도구(또는 기다리는 명령)의 아이콘을 눌린 모양으로
  function mark() {
    document.querySelectorAll('.ib.sktool').forEach(b => b.classList.remove('on', 'sktool'));
    if (!SK) return;
    const n = X ? XICON[X.k] : SK.tool === 'Profile' && SK.pmode === 'TangentArc' && document.querySelector('.ib[data-n="sk_tan_arc"]') ? 'sk_tan_arc' : ICON_OF_TOOL[SK.tool];
    const b = document.querySelector(`.ib[data-n="${n}"]`); if (b) b.classList.add('on', 'sktool');
    const cb = document.querySelector('.ib[data-n="sk_construction"]'); if (cb && SK.construction) cb.classList.add('on', 'sktool');   // 보조선 모드가 켜져 있으면 눌린 모양
  }

  // ---- Constraints Defined in Dialog Box: 고른 요소에 넣을 수 있는 구속만 켜고, OK 를 누르면 Rust 가 넣는다
  const CON_KEY = { 'Distance': 'distance', 'Length': 'length', 'Angle': 'angle', 'Radius / Diameter': 'radius', 'Fix': 'fix', 'Coincidence': 'coincidence', 'Concentricity': 'concentricity',
    'Tangency': 'tangency', 'Parallelism': 'parallelism', 'Perpendicularity': 'perpendicular', 'Horizontal': 'horizontal', 'Vertical': 'vertical', 'Symmetry': 'symmetry', 'Midpoint': 'midpoint', 'Equal': 'equal' };
  function conDialog() {
    if (!inSk('Constraints Defined in Dialog Box')) return;
    const [np, nl, nc] = SK.selc || [0, 0, 0], n = np + nl + nc;
    if (!n) return say('Constraints Defined in Dialog Box: 먼저 구속할 요소를 고르세요 (Ctrl = 여러 개). Symmetry 는 대칭시킬 두 요소 다음에 대칭축을 고릅니다');
    const ok = { distance: n === 2, length: nl >= 1, angle: nl === 2 && n === 2, radius: nc >= 1, fix: n >= 1,
      coincidence: (np === 2 && n === 2) || (np === 1 && nl + nc === 1 && n === 2), concentricity: nc === 2 && n === 2, tangency: (nc === 2 && n === 2) || (nl === 1 && nc === 1 && n === 2),
      parallelism: nl === 2 && n === 2, perpendicular: nl === 2 && n === 2, horizontal: nl >= 1, vertical: nl >= 1,
      symmetry: (np === 2 && nl === 1 && !nc) || (nl === 3 && !np && !nc) || (nc === 2 && nl === 1 && !np), midpoint: np === 1 && nl === 1 && n === 2, equal: (nl === 2 || nc === 2) && n === 2 };
    openDlg('sk_con_dialog'); const d = document.querySelector('.dlg'); if (!d) return;
    const fs = d.querySelector('fieldset');
    if (fs && ![...fs.querySelectorAll('label.ck')].some(l => l.textContent.trim() === 'Equal')) {       // 같은 길이·같은 반지름
      const l = el('label', 'ck', '<input type="checkbox">Equal'); fs.append(l); }
    const lg = fs && fs.querySelector('legend'); if (lg) lg.textContent = `고른 것: 점 ${np} · 선 ${nl} · 원/호 ${nc}`;
    const rows = [...d.querySelectorAll('label.ck')].map(l => ({ l, i: l.querySelector('input'), k: CON_KEY[l.textContent.trim()] }));
    rows.forEach(r => { r.i.checked = false; r.i.disabled = !ok[r.k]; r.l.style.opacity = ok[r.k] ? '' : '.45'; });
    d.querySelectorAll('.bt button').forEach(b => { const t = b.textContent.trim(); b.onclick = () => {
      if (t === 'OK') { const onv = {}; rows.forEach(r => { if (r.k && r.i.checked && !r.i.disabled) onv[r.k] = true; });
        if (!Object.keys(onv).length) return say('넣을 구속에 체크하세요 (흐린 항목은 지금 고른 요소에는 쓸 수 없습니다)');
        sk('condlg', { on: onv }); }
      d.remove(); }; });
  }

  function skModal(title, html, btns, wide) {
    document.querySelector('.dlg')?.remove();
    const d = win(title, !!wide), bt = el('div', 'bt');
    btns.forEach(([txt, fn, col]) => {
      const b = el('button', '', (col ? `<i style="background:var(--${col})"></i>` : '') + esc(txt));
      b.onclick = () => { if (fn && fn(d) === false) return; d.remove(); };
      bt.append(b);
    });
    d.append(el('div', 'db', html), bt);
    return d;
  }

  function pointCoordsDlg() {
    if (!inSk('좌표로 점 정의')) return;
    const d = skModal('좌표로 점 정의 (Point Definition)',
      `<fieldset><legend>좌표 방식</legend>
        <div class="f"><label>방식</label><select id="skp-m"><option value="cart">직교좌표 (H, V)</option><option value="pol">극좌표 (반지름, 각도)</option></select></div>
        <div class="f"><label id="skp-l1">H 좌표</label><input type="number" id="skp-v1" value="30" step="any"><span class="u" id="skp-u1">mm</span></div>
        <div class="f"><label id="skp-l2">V 좌표</label><input type="number" id="skp-v2" value="20" step="any"><span class="u" id="skp-u2">mm</span></div>
        <label class="ck"><input type="checkbox" id="skp-fix" checked>위치 고정 구속(Fix) 자동 추가</label>
      </fieldset>`,
      [['OK', d => {
        const pol = d.querySelector('#skp-m').value === 'pol';
        const v1 = parseFloat(d.querySelector('#skp-v1').value), v2 = parseFloat(d.querySelector('#skp-v2').value);
        if (!isFinite(v1) || !isFinite(v2)) { say('숫자를 정확히 입력해 주세요'); return false; }
        const x = pol ? v1 * Math.cos(v2 * Math.PI / 180) : v1;
        const y = pol ? v1 * Math.sin(v2 * Math.PI / 180) : v2;
        sk('pt_coords', { x, y, fix: d.querySelector('#skp-fix').checked });
      }, 'ok'], ['Cancel', null, 'cancel']]);
    const m = d.querySelector('#skp-m');
    m.onchange = () => {
      const pol = m.value === 'pol';
      d.querySelector('#skp-l1').textContent = pol ? '반지름 (Radius)' : 'H 좌표';
      d.querySelector('#skp-l2').textContent = pol ? '각도 (Angle)' : 'V 좌표';
      d.querySelector('#skp-u2').textContent = pol ? 'deg' : 'mm';
    };
  }

  function circleCoordsDlg() {
    if (!inSk('좌표로 원 정의')) return;
    const d = skModal('좌표로 원 정의 (Circle Using Coordinates)',
      `<fieldset><legend>원 중심 및 반지름</legend>
        <div class="f"><label>중심 방식</label><select id="skc-m"><option value="cart">직교좌표 (H, V)</option><option value="pol">극좌표 (반지름, 각도)</option></select></div>
        <div class="f"><label id="skc-l1">중심 H</label><input type="number" id="skc-v1" value="0" step="any"><span class="u">mm</span></div>
        <div class="f"><label id="skc-l2">중심 V</label><input type="number" id="skc-v2" value="0" step="any"><span class="u" id="skc-u2">mm</span></div>
        <div class="f"><label>반지름 (Radius)</label><input type="number" id="skc-r" value="25" min="0.1" step="any"><span class="u">mm</span></div>
        <label class="ck"><input type="checkbox" id="skc-fix" checked>중심 고정 및 치수 구속 자동 추가</label>
      </fieldset>`,
      [['OK', d => {
        const pol = d.querySelector('#skc-m').value === 'pol';
        const v1 = parseFloat(d.querySelector('#skc-v1').value), v2 = parseFloat(d.querySelector('#skc-v2').value), r = parseFloat(d.querySelector('#skc-r').value);
        if (!isFinite(v1) || !isFinite(v2) || !(r > 0)) { say('반지름은 0 보다 큰 숫자여야 합니다'); return false; }
        const x = pol ? v1 * Math.cos(v2 * Math.PI / 180) : v1;
        const y = pol ? v1 * Math.sin(v2 * Math.PI / 180) : v2;
        sk('circle_coords', { x, y, r, fix: d.querySelector('#skc-fix').checked });
      }, 'ok'], ['Cancel', null, 'cancel']]);
    const m = d.querySelector('#skc-m');
    m.onchange = () => {
      const pol = m.value === 'pol';
      d.querySelector('#skc-l1').textContent = pol ? '극 반지름' : '중심 H';
      d.querySelector('#skc-l2').textContent = pol ? '극 각도' : '중심 V';
      d.querySelector('#skc-u2').textContent = pol ? 'deg' : 'mm';
    };
  }

  function equidistPtsDlg() {
    if (!inSk('등간격 점 정의')) return;
    if (!SK.geos.length) return say('등간격 점: 먼저 기준이 될 선·원·원호를 그려 주세요');
    const selGeo = SK.geos.find(o => o.sel) || SK.geos[SK.geos.length - 1];
    skModal('등간격 점 정의 (Equidistant Points)',
      `<fieldset><legend>등간격 점 배치</legend>
        <div class="f"><label>기준 도형</label><input type="text" readonly value="${selGeo ? (selGeo.k === 'L' ? '직선 #' + selGeo.i : selGeo.k === 'C' ? '원 #' + selGeo.i : '원호 #' + selGeo.i) : '최근 도형'}"></div>
        <div class="f"><label>생성할 점 수</label><input type="number" id="ske-n" value="5" min="1" max="200" step="1"></div>
        <label class="ck"><input type="checkbox" id="ske-rev">배치 방향 반전</label>
      </fieldset>`,
      [['OK', d => {
        const n = Math.max(1, Math.min(200, Math.round(parseFloat(d.querySelector('#ske-n').value) || 5)));
        sk('equidist_pts', { n, rev: d.querySelector('#ske-rev').checked });
      }, 'ok'], ['Cancel', null, 'cancel']]);
  }

  function animateConDlg() {
    if (!inSk('구속 애니메이션')) return;
    const dims = (SK.cons || []).filter(c => c.t === 'dim');
    if (!dims.length) return say('구속 애니메이션: 먼저 스케치에 치수 구속(Constraint)을 하나 이상 넣어 주세요');
    const defIdx = Math.max(0, dims.findIndex(c => c.sel));
    let timer = null;
    const stopAnim = () => { if (timer) { clearInterval(timer); timer = null; } };
    const initVal = +dims[defIdx].val;
    const d = skModal('구속 애니메이션 (Animate Constraint)',
      `<fieldset><legend>애니메이션 설정</legend>
        <div class="f"><label>대상 치수</label><select id="ska-c">${dims.map((c, idx) => `<option value="${c.i}" data-v="${c.val}" ${idx === defIdx ? 'selected' : ''}>#${c.i} ${esc(c.label)} (${esc(c.text)})</option>`).join('')}</select></div>
        <div class="f"><label>시작값</label><input type="number" id="ska-v0" value="${+(initVal * 0.7).toFixed(2)}" step="any"><span class="u">${dims[defIdx].unit}</span></div>
        <div class="f"><label>끝값</label><input type="number" id="ska-v1" value="${+(initVal * 1.4).toFixed(2)}" step="any"><span class="u">${dims[defIdx].unit}</span></div>
        <div class="f"><label>단계 수</label><input type="number" id="ska-st" value="16" min="2" max="100" step="1"></div>
      </fieldset>`,
      [['▶ 재생', d => {
        stopAnim();
        const ci = +d.querySelector('#ska-c').value;
        const v0 = parseFloat(d.querySelector('#ska-v0').value), v1 = parseFloat(d.querySelector('#ska-v1').value);
        const steps = Math.max(2, Math.min(100, Math.round(parseFloat(d.querySelector('#ska-st').value) || 16)));
        if (!isFinite(v0) || !isFinite(v1)) { say('시작값과 끝값을 숫자로 입력해 주세요'); return false; }
        let k = 0, dir = 1;
        timer = setInterval(() => {
          if (!d.isConnected || !on()) return stopAnim();
          const v = v0 + (v1 - v0) * (k / steps);
          sk('setdim', { ci, v });
          k += dir;
          if (k > steps) { dir = -1; k = steps - 1; }
          else if (k < 0) { stopAnim(); }
        }, 70);
        return false;
      }, 'ok'],
      ['⏸ 일시정지', () => { stopAnim(); return false; }],
      ['초기값 복원', d => {
        stopAnim();
        const opt = d.querySelector('#ska-c').selectedOptions[0];
        if (opt) sk('setdim', { ci: +opt.value, v: +opt.dataset.v });
        return false;
      }],
      ['닫기', () => { stopAnim(); }, 'cancel']]);
    d.querySelector('.dt button').addEventListener('click', stopAnim);
    d.querySelector('#ska-c').onchange = e => {
      stopAnim();
      const v = +(e.target.selectedOptions[0]?.dataset.v || 20);
      d.querySelector('#ska-v0').value = +(v * 0.7).toFixed(2);
      d.querySelector('#ska-v1').value = +(v * 1.4).toFixed(2);
    };
  }

  function editMultiConDlg() {
    if (!inSk('다중 치수 편집')) return;
    const dims = (SK.cons || []).filter(c => c.t === 'dim');
    if (!dims.length) return say('다중 치수 편집: 먼저 스케치에 치수 구속(Constraint)을 하나 이상 넣어 주세요');
    const init = dims.map(c => [c.i, +c.val]);
    const rowsHtml = dims.map(c => `<div class="f"><label>#${c.i} ${esc(c.label)}</label><input type="number" data-ci="${c.i}" data-init="${+c.val}" value="${+(+c.val).toFixed(3)}" step="any"><span class="u">${esc(c.unit)}</span></div>`).join('');
    const collect = d => [...d.querySelectorAll('input[data-ci]')].map(i => [+i.dataset.ci, parseFloat(i.value)]).filter(p => isFinite(p[1]));
    skModal('다중 치수 일괄 편집 (Edit Multi-Constraint)',
      `<fieldset><legend>전체 치수 목록 (${dims.length}개)</legend>${rowsHtml}</fieldset>`,
      [['OK', d => { sk('multidim', { vals: collect(d), preview: false }); }, 'ok'],
       ['미리보기', d => { sk('multidim', { vals: collect(d), preview: true }); return false; }],
       ['초기값 복원', d => {
         d.querySelectorAll('input[data-ci]').forEach(i => { i.value = +(+i.dataset.init).toFixed(3); });
         sk('multidim', { vals: init, preview: true });
         return false;
       }],
       ['Cancel', () => { sk('multidim', { vals: init, preview: true }); }, 'cancel']], true);
  }

  function skTransformDlg(defMode) {
    if (!inSk('스케치 변환')) return;
    if (!anyGeoSel()) return say('스케치 변환: 먼저 복제·변환할 도형을 선택하세요 (Ctrl = 여러 개, 빈 곳 드래그 = 사각 선택)');
    const d = skModal('스케치 변환 / 복제 (Transformation)',
      `<fieldset><legend>변환 설정</legend>
        <div class="f"><label>변환 종류</label><select id="skx-m"><option value="translate">이동 (Translate)</option><option value="rotate">회전 (Rotate)</option><option value="scale">배율 (Scale)</option></select></div>
        <label class="ck"><input type="checkbox" id="skx-dup" checked>복제 모드 (원본 유지)</label>
        <div class="f"><label>복제 횟수</label><input type="number" id="skx-n" value="1" min="1" max="50" step="1"></div>
        <div class="f" data-only="translate"><label>이동 ΔH</label><input type="number" id="skx-dx" value="30" step="any"><span class="u">mm</span></div>
        <div class="f" data-only="translate"><label>이동 ΔV</label><input type="number" id="skx-dy" value="0" step="any"><span class="u">mm</span></div>
        <div class="f" data-only="rotate,scale"><label>기준 중심 H</label><input type="number" id="skx-cx" value="0" step="any"><span class="u">mm</span></div>
        <div class="f" data-only="rotate,scale"><label>기준 중심 V</label><input type="number" id="skx-cy" value="0" step="any"><span class="u">mm</span></div>
        <div class="f" data-only="rotate"><label>회전 각도</label><input type="number" id="skx-ang" value="45" step="any"><span class="u">deg</span></div>
        <div class="f" data-only="scale"><label>배율 (Scale)</label><input type="number" id="skx-sc" value="1.5" min="0.05" step="any"></div>
      </fieldset>`,
      [['OK', d => {
        const mode = d.querySelector('#skx-m').value;
        sk('dup_xform', {
          mode,
          dup: d.querySelector('#skx-dup').checked,
          inst: +(d.querySelector('#skx-n').value || 1),
          dx: +(d.querySelector('#skx-dx').value || 0),
          dy: +(d.querySelector('#skx-dy').value || 0),
          cx: +(d.querySelector('#skx-cx').value || 0),
          cy: +(d.querySelector('#skx-cy').value || 0),
          ang: +(d.querySelector('#skx-ang').value || 45),
          scale: +(d.querySelector('#skx-sc').value || 1.5),
        });
      }, 'ok'], ['Cancel', null, 'cancel']]);
    const selEl = d.querySelector('#skx-m');
    selEl.value = defMode || 'translate';
    const syncVis = () => {
      const m = selEl.value;
      d.querySelectorAll('[data-only]').forEach(el => { el.hidden = !el.dataset.only.split(',').includes(m); });
    };
    selEl.onchange = syncVis;
    syncVis();
  }

  // ---- 스케치에서 나갈 때 (대표 11/30): 어느 작업대에서 들어왔든 Pad 창·미리보기를 띄우지 않는다. 3D 에는 스케치 선만 남고,
  //      Pad 는 사용자가 Pad 아이콘을 눌렀을 때만 열린다. 엔진이 나갈 때 여는 Pad 창을 여기서 닫는다 (면 찍기 알림은 공통 화면의 notice 가 맡는다)
  let prevWb = '', fromWb = '', inSkWb = false, lastSk = null;
  if (window.SW && SW.onState) SW.onState(n => {
    if (!n) return;
    if (n.wb === 'sk') { if (!inSkWb) { fromWb = prevWb; document.querySelector('.dlg')?.remove(); } inSkWb = true; return; }
    if (inSkWb) { inSkWb = false;
      const d = n.dlg, pad = d && d.kind === 'Pad';
      if (pad) { cmd('CloseDialog'); setTimeout(() => say('스케치에서 나왔습니다 — 3D 에 스케치 선이 남습니다. 돌출하려면 스케치를 고른 채 Pad 아이콘을 누르세요'), 200); } }
    prevWb = n.wb;
  });
})();
