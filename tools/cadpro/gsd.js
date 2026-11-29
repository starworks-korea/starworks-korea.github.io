/* GSD(Generative Shape Design) 작업대: 웹 화면의 GSD 창 ↔ Rust 엔진 (47번 기획서).
   index.html 과 엔진 다리(bridge.js 또는 WASM 다리) 다음에 읽는다.

   엔진과 주고받는 길(46번 안내서 C장). 어느 엔진(브라우저 WASM · PC 설치판)인지는 가리지 않는다.
     화면 → 엔진 : SW.cmd(이름, 값) · SW.send({t:'gsd', c, a}).  SW 가 없으면 window.cadCmd, 그것도 없으면 window.ipc
     엔진 → 화면 : 상태의 ext.gsd 값 (SW.onState, 없으면 window.nativeState)
   엔진 상태를 한 번도 못 받았으면 아무것도 바꾸지 않는다 — 원래의 창 모양 보기 그대로.
   계산은 하지 않는다. 값 모으기 · 고른 것 넣기 · 범위 확인만 하고 엔진의 gsd.rs 로 보낸다. */
(function () {
  'use strict';
  const NA = '엔진에 아직 없는 기능입니다';
  let G = null;                                   // 엔진이 보낸 GSD 자료 (Part 문서가 아니면 null)
  let got = false;                                // 엔진 상태를 한 번이라도 받았는가
  let CUR = null;                                 // 열려 있는 GSD 창

  const SW = window.SW;
  // 창이 열려 있는 동안 창의 안내 글이 엔진 상태 글("선택: …")에 덮이지 않게, 방금 쓴 안내는 상태가 온 뒤 다시 적는다
  let KEEP = null;
  const put = t => { const m = document.querySelector('#msg'); if (m) m.textContent = t; };
  const say = t => { KEEP = { t, at: Date.now() }; put(t); };
  const post = o => {
    if (SW && SW.send) return SW.send(o);
    if (typeof window.cadCmd === 'function') return window.cadCmd(o.c, o.a, o.t);
    if (window.ipc) return window.ipc.postMessage(JSON.stringify(o));
  };
  // 먼저 gsd.rs 의 handle 로 보내 값이 틀렸으면 까닭을 상태줄에 받고, 이어서 명령을 보낸다
  const cmd = (c, a) => { post({ t: 'gsd', c, a }); if (SW && SW.cmd) return SW.cmd(c, a); post({ t: 'cmd', c, a }); };
  const live = () => got && (!!SW || typeof window.cadCmd === 'function' || !!window.ipc);

  const st = document.createElement('style');
  st.textContent = '.f input.selection.act{outline:2px solid var(--orange);outline-offset:-1px}' +
    '.f.dis,.ck.dis{opacity:.45}.f.dis *,.ck.dis *{cursor:not-allowed}.bt button:disabled{opacity:.45;cursor:not-allowed}' +
    '.f.xyz input{flex:1;min-width:0;width:0}.f.xyz small{flex:none;color:var(--ink-2)}.gnote{margin:6px 0 0;color:var(--ink-2);font-size:12px}' +
    '.gpts{display:flex;flex-wrap:wrap;gap:4px;margin:5px 0}.gpts button{padding:2px 8px}' +
    '.glist{border:1px solid var(--field-line);background:#fff;max-height:110px;overflow:auto;margin-top:5px;padding:2px 6px}';
  document.head.append(st);

  /* ───── 칸 정의 도우미 ───── */
  const num = (k, l, v, o) => Object.assign({ k, t: 'num', l, v, u: 'mm' }, o);
  const sel = (k, l, accept, o) => Object.assign({ k, t: 'sel', l, accept }, o);
  const xyz = (k, v, o) => Object.assign({ k, t: 'xyz', v }, o);
  const chk = (k, l, o) => Object.assign({ k, t: 'chk', l }, o);
  const opt = (k, l, o, n, x) => Object.assign({ k, t: 'opt', l, o, n: n || 1 }, x);      // n = 앞의 n 개만, 또는 고를 수 있는 번호 목록
  const ro = (l, v, o) => Object.assign({ t: 'ro', l, v }, o);
  const off = (l, v, u) => ({ t: 'num', l, v, u: u || 'mm', dis: true });
  const isLine = i => i.t === 'line', isAxis = i => i.t === 'line' || i.t === 'sketch', hasCenter = i => !!i.c, isDir = i => i.t === 'line' || i.t === 'plane';
  const T = (...a) => ({ on: a });                // 이 유형(Plane type 등)일 때만 보이는 칸
  const isPoint = i => i.t === 'point', isSketch = i => i.t === 'sketch', isPlane = i => i.t === 'plane';
  const isBasePlane = i => i.t === 'plane' && !i.off && !i.tilt;
  const isCurve = i => i.t === 'line' || i.t === 'curve' || i.t === 'sketch', isSurf = i => i.t === 'plane' || (i.m && i.t !== 'point' && i.t !== 'line' && i.t !== 'curve');
  const hasShape = i => i.m && i.t !== 'plane';
  const XY = () => ({ key: 'xy', name: 'xy plane' });
  const planeArg = p => (p.id != null ? p.id : p.key);
  // Point 창의 좌표 기본값: 처음은 0, 0, 0 — 이어서 만들 때는 가장 최근에 만든 점의 좌표
  const lastPt = () => { const a = G ? G.items.filter(i => i.t === 'point' && i.p) : []; return a.length ? a[a.length - 1].p.map(x => +(+x).toFixed(6)) : [0, 0, 0]; };
  // 트리에서 함께 고른 것들(공용 선택 목록) → GSD 항목
  const multi = () => ((SW && SW.selection && SW.selection()) || []).map(m => G.items.find(i => i.id === m.id) || G.items.find(i => i.name === m.label)).filter(Boolean);
  let EDGE_AT = 0, EDGE_DONE = '', EDGE_T = 0, CLICK_AT = 0;                // 모서리 찍기: 누른 때와 이미 뽑은 모서리
  let PV = false;                                 // 미리보기가 떠 있는가
  const pvOff = () => { if (PV) { PV = false; post({ t: 'gsd', c: 'GsdPreviewOff', a: {} }); } };
  // 엔진 연산 하나를 보낼 값: 고른 것은 번호(기준 평면은 'xy' 같은 이름)로, 안 고른 칸은 0
  const rid = x => (x == null ? 0 : x.id != null ? x.id : x.key || 0);
  const gop = (op, refs, nums, opts) => ({ op, refs: refs.map(rid), nums, opts });
  const flags = (v, ...k) => k.filter(x => v[x]);
  const optOf = (o, k) => { const m = o.find(x => x.startsWith(k + '=')); return m ? m.slice(k.length + 1) : null; };
  const waveName = () => (G && G.wave) || '기본 물결 서피스 (180 × 120 mm)';

  /* ───── 창 14종. 칸 이름·순서는 CATIA V5R19, 엔진에 없는 칸은 흐리게 ───── */
  const SPEC = {
    gsd_point: { title: 'Point Definition', cmd: 'GsdPoint', groups: [{ f: [
      opt('type', 'Point type', ['Coordinates', 'On curve', 'On plane', 'On surface', 'Circle / Sphere center', 'Tangent on curve', 'Between'], 7, { ty: 1 }),
      num('x', 'X =', () => lastPt()[0], T(0)), num('y', 'Y =', () => lastPt()[1], T(0)), num('z', 'Z =', () => lastPt()[2], T(0)),
      sel('surf', 'Surface', hasShape, { need: 'Surface 를 고르세요', on: [3] }),
      sel('ref', 'Reference Point', isPoint, { empty: 'Default (Origin)', nopre: true, on: [0, 3] }),
      num('dx', 'Direction X', 1, { u: '', on: [3] }), num('dy', 'Direction Y', 0, { u: '', on: [3] }), num('dz', 'Direction Z', 0, { u: '', on: [3] }), num('dist', 'Distance', 0, T(3)),
      sel('curve', 'Curve', isCurve, { need: 'Curve 를 고르세요', on: [1, 5] }), num('len', 'Length', 10, T(1)), chk('ratio', 'Ratio of curve length', T(1)),
      sel('tdir', 'Direction', isDir, { need: 'Direction 으로 쓸 Line 이나 평면을 고르세요', nopre: true, on: [5] }),
      sel('plane', 'Plane', isPlane, { def: XY, on: [2] }), num('h', 'H', 0, T(2)), num('v', 'V', 0, T(2)),
      sel('elem', 'Circle / Sphere', i => hasCenter(i) || i.t === 'curve' || i.t === 'sketch', { need: 'Circle · Sphere · Cylinder 를 고르세요', on: [4] }),
      sel('b1', 'Point 1', isPoint, { need: 'Point 1 을 고르세요', on: [6] }), sel('b2', 'Point 2', isPoint, { need: 'Point 2 를 고르세요', on: [6] }), num('r', 'Ratio', 0.5, { u: '', on: [6] })] }],
      info: v => (v.type === 1 ? (v.ratio ? 'Length 칸 = 비율 (0 = 시작, 1 = 끝)' : 'Length 칸 = 시작점에서 잰 거리') : ''),
      note: 'On surface: Reference Point(없으면 서피스 가운데)에서 Direction 쪽으로 Distance 만큼 간 자리를 서피스에 놓습니다',
      send: v => [{ x: v.x, y: v.y, z: v.z, ref: v.ref ? v.ref.id : null }, { curve: v.curve && v.curve.id, len: v.len, ratio: v.ratio },
        { plane: v.plane && planeArg(v.plane), h: v.h, v: v.v }, { surf: v.surf && v.surf.id, ref: v.ref ? v.ref.id : null, dx: v.dx, dy: v.dy, dz: v.dz, dist: v.dist },
        { elem: v.elem && v.elem.id }, { curve: v.curve && v.curve.id, dir: v.tdir && planeArg(v.tdir) }, { p1: v.b1 && v.b1.id, p2: v.b2 && v.b2.id, r: v.r }]
        .map((o, i) => Object.assign(o, { type: i }))[v.type] },

    gsd_line: { title: 'Line Definition', cmd: 'GsdLine', groups: [{ f: [
      opt('type', 'Line type', ['Point-Point', 'Point-Direction', 'Angle/Normal to curve', 'Tangent to curve', 'Normal to surface', 'Bisecting'], 6, { ty: 1 }),
      sel('curve', 'Curve', isCurve, { need: 'Curve 를 고르세요', on: [2, 3] }), sel('support', 'Support', isPlane, { def: XY, nopre: true, on: [2] }),
      sel('p1', 'Point 1', isPoint, { empty: '좌표 입력', fill: 'c1', on: [0] }), xyz('c1', [0, 0, 0], T(0)),
      sel('p2', 'Point 2', isPoint, { empty: '좌표 입력', fill: 'c2', on: [0] }), xyz('c2', [0, 0, 0], T(0)),
      sel('pt', 'Point', isPoint, { need: 'Point 를 고르세요', on: [1, 2, 3, 4] }), num('angle', 'Angle', 90, { u: 'deg', min: -360, max: 360, on: [2] }),
      sel('dir', 'Direction', isDir, { need: 'Direction 으로 쓸 Line 이나 평면을 고르세요', nopre: true, on: [1] }),
      sel('surf', 'Surface', isSurf, { need: 'Surface 를 고르세요', nopre: true, on: [4] }),
      sel('l1', 'Line 1', isLine, { need: 'Line 1 을 고르세요', on: [5] }), sel('l2', 'Line 2', isLine, { need: 'Line 2 를 고르세요', on: [5] }),
      ro('Support', 'Default (None)'), num('start', 'Start', 0, T(0)), num('end', 'End', 0, T(0)), num('s2', 'Start', 0, T(1, 2, 3, 4, 5)), num('e2', 'End', 20, T(1, 2, 3, 4, 5)),
      chk('mirrored', 'Mirrored extent'), chk('reverse', 'Reverse Direction', T(1, 2, 3, 4, 5))] }],
      note: 'Direction 은 Line(그 방향)이나 평면(그 법선)으로 고릅니다. Point-Point 는 두 점을 다 고르면 점을 따라오고, 좌표를 직접 넣으면 그 자리에 굳습니다',
      send: v => [{ p1: v.c1, p2: v.c2, i1: v.p1 ? v.p1.id : null, i2: v.p2 ? v.p2.id : null, start: v.start, end: v.end },
        { pt: v.pt && v.pt.id, dir: v.dir && planeArg(v.dir) }, { curve: v.curve && v.curve.id, support: v.support && planeArg(v.support), pt: v.pt && v.pt.id, angle: v.angle },
        { curve: v.curve && v.curve.id, pt: v.pt && v.pt.id }, { pt: v.pt && v.pt.id, dir: v.surf && planeArg(v.surf) }, { l1: v.l1 && v.l1.id, l2: v.l2 && v.l2.id }]
        .map((o, i) => Object.assign(o, { type: i, mirrored: v.mirrored }, i ? { start: v.s2, end: v.e2, reverse: v.reverse } : {}))[v.type] },

    gsd_plane: { title: 'Plane Definition', cmd: 'GsdPlane', groups: [{ f: [
      opt('type', 'Plane type', ['Offset from plane', 'Parallel through point', 'Angle/Normal to plane', 'Through three points', 'Through two lines', 'Through point and line',
        'Through planar curve', 'Normal to curve', 'Tangent to surface', 'Equation', 'Mean through points'], 11, { ty: 1 }),
      sel('ts', 'Surface', hasShape, { need: 'Surface 를 고르세요', on: [8] }),
      sel('axis', 'Rotation axis', isAxis, { need: 'Rotation axis 로 쓸 Line(또는 곧은 선 하나로 된 Sketch)을 고르세요', on: [2] }),
      sel('ref', 'Reference', isPlane, { def: XY, on: [0, 1, 2] }), num('offset', 'Offset', 20, { min: -100000, max: 100000, on: [0] }), chk('reverse', 'Reverse Direction', T(0)),
      num('angle', 'Angle', 90, { min: -360, max: 360, u: 'deg', on: [2] }),
      sel('a1', 'Point 1', isPoint, { need: 'Point 1 을 고르세요', on: [3] }), sel('a2', 'Point 2', isPoint, { need: 'Point 2 를 고르세요', on: [3] }), sel('a3', 'Point 3', isPoint, { need: 'Point 3 을 고르세요', on: [3] }),
      sel('l1', 'Line 1', isLine, { need: 'Line 1 을 고르세요', on: [4] }), sel('l2', 'Line 2', isLine, { need: 'Line 2 를 고르세요', on: [4] }),
      sel('pt', 'Point', isPoint, { need: 'Point 를 고르세요', on: [1, 5, 8] }), sel('ln', 'Line', isLine, { need: 'Line 을 고르세요', on: [5] }),
      sel('pc', 'Curve', i => i.t === 'sketch' || i.t === 'curve', { need: '평면 위에 있는 곡선을 고르세요', on: [6] }),
      sel('curve', 'Curve', isCurve, { need: 'Curve 를 고르세요', on: [7] }), sel('cp', 'Point', isPoint, { empty: 'Default (Middle)', nopre: true, on: [7] }),
      num('A', 'A', 0, { u: '', on: [9] }), num('B', 'B', 0, { u: '', on: [9] }), num('C', 'C', 1, { u: '', on: [9] }), num('D', 'D', 0, T(9)),
      { t: 'pts', k: 'pts', on: [10] }] }],
      info: v => (v.type === 9 ? 'Ax + By + Cz = D' : v.type === 10 ? '점을 3개 이상 고르세요' : ''),
      note: '고른 점 · 선 · 곡선 · 서피스를 고치면 평면도 따라옵니다',
      check: v => (v.type === 10 && v.pts.length < 3 ? 'Plane: 점을 3개 이상 고르세요' : ''),
      send: v => [{ ref: planeArg(v.ref), offset: v.offset, reverse: v.reverse }, { ref: planeArg(v.ref), pt: v.pt && v.pt.id },
        { ref: planeArg(v.ref), axis: v.axis && v.axis.id, angle: v.angle }, { p1: v.a1 && v.a1.id, p2: v.a2 && v.a2.id, p3: v.a3 && v.a3.id },
        { l1: v.l1 && v.l1.id, l2: v.l2 && v.l2.id }, { pt: v.pt && v.pt.id, line: v.ln && v.ln.id }, { curve: v.pc && v.pc.id }, { curve: v.curve && v.curve.id, pt: v.cp ? v.cp.id : null }, { surf: v.ts && v.ts.id, pt: v.pt && v.pt.id },
        { A: v.A, B: v.B, C: v.C, D: v.D }, { points: v.pts.map(p => p.id) }].map((o, i) => Object.assign(o, { type: i }))[v.type] },

    // Spline: 점을 차례로 골라 목록에 넣는다. 곡선 계산은 엔진 몫 — 엔진 명령(GsdSpline)이 생기면 그대로 이어진다
    gsd_spline: { title: 'Spline Definition', cmd: 'GsdSpline', groups: [{ label: 'Points', f: [
      { t: 'pts', k: 'pts' }, chk('closed', 'Close Spline'), chk('', 'Geometry on support', { dis: true })] }],
      note: '점(Point.N)을 트리나 화면에서 지나갈 차례대로 고르세요. 점을 고치면 곡선도 따라옵니다. 접선 방향 · Tension 지정은 ' + NA,
      check: v => (v.pts.length < 2 ? 'Spline: 점을 2개 이상 고르세요' : ''),
      send: v => ({ points: v.pts.map(p => p.id), closed: v.closed }) },

    // Helix: CATIA 대로 시작점 + 축. (지지면을 쓰는 것은 Spiral)
    gsd_helix: { title: 'Helix Curve Definition', cmd: 'GsdHelix', groups: [
      { f: [sel('pt', 'Starting Point', isPoint, { need: 'Starting Point 로 쓸 점을 트리나 화면에서 고르세요' }), sel('axis', 'Axis', isAxis, { empty: '아래 축 사용' }),
        opt('ax', 'Axis (선을 안 고를 때)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 })] },
      { label: 'Type', f: [num('pitch', 'Pitch', 1, { min: 0.01, max: 1000 }), num('height', 'Height', 20, { min: 0.1, max: 10000 }),
        opt('orient', 'Orientation', ['Counterclockwise', 'Clockwise'], 2), num('start', 'Starting Angle', 0, { min: -360, max: 360, u: 'deg' })] },
      { label: 'Radius variation', f: [num('taper', 'Taper Angle', 0, { min: 0, max: 60, u: 'deg' }), opt('way', 'Way', ['Inward', 'Outward'], 2)] }],
      info: v => 'Revolutions: ' + (v.height / Math.max(v.pitch, 0.01)).toFixed(2) + ' · 반지름 = Starting Point 와 Axis 사이 거리',
      send: v => ({ pt: v.pt.id, axis: v.axis ? v.axis.id : null, ax: v.ax, pitch: v.pitch, height: v.height, clockwise: v.orient === 1, start: v.start, taper: v.taper, outward: v.way === 1 }) },

    // Spiral: CATIA 대로 Support + Center point + Reference direction. Center point 를 비우면 좌표 원점(기준 평면에서만)
    gsd_spiral: { title: 'Spiral Curve Definition', cmd: 'GsdSpiral', groups: [{ f: [
      sel('plane', 'Support', isPlane, { def: XY, nopre: true }), sel('center', 'Center point', isPoint, { empty: '원점 (0, 0, 0)' }),
      sel('dir', 'Reference direction', isDir, { empty: 'Support 의 가로 축', nopre: true }),
      num('radius', 'Start radius', 0, { min: 0, max: 5000 }), opt('orient', 'Orientation', ['Counterclockwise', 'Clockwise'], 2)] },
      { label: 'Type', f: [ro('Type', 'Angle & Pitch'), num('turns', 'Revolutions', 5, { min: 0.1, max: 500, u: '' }), num('pitch', 'Pitch', 3, { min: 0.01, max: 1000 })] }],
      info: v => 'End radius: ' + (v.radius + v.pitch * v.turns).toFixed(2) + ' mm',
      check: v => (!v.center && v.dir ? 'Spiral: Reference direction 을 쓰려면 Center point 도 고르세요 (원점에서 시작하려면 원점에 Point 를 만들어 고릅니다)' : !v.center && v.plane && !isBasePlane(v.plane) && v.plane.id != null ? 'Spiral: 이 Support 에서는 Center point 를 고르세요 (원점 기준은 xy · yz · zx 평면만 됩니다)' : ''),
      send: v => ({ plane: planeArg(v.plane), center: v.center ? v.center.id : null, dir: v.dir ? planeArg(v.dir) : null, radius: v.radius, pitch: v.pitch, turns: v.turns, clockwise: v.orient === 1 }) },

    gsd_extrude: { title: 'Extruded Surface Definition', cmd: 'GsdExtrude', groups: [
      { f: [sel('profile', 'Profile', isCurve, { need: 'Profile 로 쓸 스케치 · 선 · 곡선을 트리나 화면에서 고르세요' }),
        sel('dir', 'Direction', isDir, { empty: '아래 방향 사용' }),
        opt('ax', 'Direction (선·평면을 안 고를 때)', ['Profile 평면의 법선', 'X Axis', 'Y Axis', 'Z Axis'], 4)] },
      { label: 'Extrusion Limits', f: [ro('Type', 'Dimension'), num('l1', 'Limit 1 Dimension', 20, { min: -100000, max: 100000 }), num('l2', 'Limit 2 Dimension', 0, { min: -100000, max: 100000 }),
        chk('mirrored', 'Mirrored Extent'), chk('reverse', 'Reverse Direction')] }],
      note: 'Direction 은 선(그 방향)이나 평면(그 법선)을 고르거나, 아래에서 X · Y · Z 축을 고릅니다. 열린 선 하나도 밀 수 있습니다',
      send: v => ({ profile: v.profile.id, dir: v.dir ? planeArg(v.dir) : null, ax: v.ax, l1: v.l1, l2: v.l2, mirrored: v.mirrored, reverse: v.reverse }) },

    gsd_sphere: { title: 'Sphere Surface Definition', cmd: 'GsdSphere', groups: [{ f: [
      sel('center', 'Center', isPoint, { empty: '좌표 입력', fill: 'c', nopre: true }), xyz('c', [0, 0, 0]), ro('Sphere axis', 'Default (xyz)'),
      num('radius', 'Sphere radius', 20, { min: 2, max: 1000 })] }],
      note: '구 전체를 만듭니다. 각도로 일부만 만드는 기능은 ' + NA,
      send: v => ({ c: v.c, radius: v.radius }) },

    gsd_cylinder: { title: 'Cylinder Surface Definition', cmd: 'GsdCylinder', groups: [
      { f: [sel('point', 'Point', isPoint, { empty: '좌표 입력', fill: 'c', nopre: true }), xyz('c', [0, 0, 0]), ro('Direction', 'Z Axis')] },
      { label: 'Parameters', f: [num('radius', 'Radius', 20, { min: 2, max: 1000 }), num('height', 'Length 1', 20, { min: 2, max: 1000 }), off('Length 2', 0)] }],
      send: v => ({ c: v.c, radius: v.radius, height: v.height }) },


    /* ───── 고른 형상으로 만드는 곡면 · 곡선 (엔진 연산 GsdOp, 67번 기획서 B장). 고른 것을 번호로 보내므로 원본을 고치면 따라온다 ───── */
    gsd_revolve: { title: 'Revolution Surface Definition', cmd: 'GsdOp', groups: [
      { f: [sel('profile', 'Profile', isCurve, { need: 'Profile 로 쓸 곡선(Sketch · Line · Spline 등)을 고르세요' }), sel('axis', 'Revolution axis', isAxis, { empty: '아래 축 사용' }),
        opt('ax', 'Axis (선을 안 고를 때)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 })] },
      { label: 'Angular Limits', f: [num('a1', 'Angle 1', 180, { min: 0, max: 360, u: 'deg' }), num('a2', 'Angle 2', 0, { min: 0, max: 360, u: 'deg' })] }],
      send: v => gop('Revolve', [v.profile, v.axis], [v.a1, v.a2], v.axis ? [] : ['axis=' + 'xyz'[v.ax]]),
      from: (r, n, o) => ({ profile: r[0], axis: r[1], a1: n[0], a2: n[1], ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')) }) },

    gsd_offset: { title: 'Offset Surface Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Surface', hasShape, { need: '띄울 Surface 를 고르세요' }), num('offset', 'Offset', 20, { min: -100000, max: 100000 }), chk('reverse', 'Reverse Direction'), chk('both', 'Both sides'),
      chk('', 'Repeat object after OK', { dis: true })] }],
      send: v => gop('Offset', [v.surf], [v.offset], flags(v, 'reverse', 'both')),
      from: (r, n, o) => ({ surf: r[0], offset: n[0], reverse: o.includes('reverse'), both: o.includes('both') }) },

    gsd_multi_sections: { title: 'Multi-Sections Surface Definition', cmd: 'GsdOp', groups: [
      { label: 'Sections', f: [{ t: 'pts', k: 'secs', accept: isCurve, what: '단면 곡선' }, chk('closed', 'Closing (처음과 끝 단면을 이음)')] },
      { label: 'Guides', f: [{ t: 'pts', k: 'guides', accept: isCurve, what: 'Guide 곡선' }] }],
      note: '단면으로 쓸 곡선(Sketch · Spline · Circle 등)을 지나갈 차례대로 2개 이상 고르세요. Guide 는 Guides 목록을 누른 뒤 고릅니다(단면들을 가로지르는 곡선, 없어도 됨). Spine 은 ' + NA,
      check: v => (v.secs.length < 2 ? 'Multi-Sections: 단면을 2개 이상 고르세요' : v.closed && v.guides.length ? 'Multi-Sections: Closing 과 Guide 는 함께 쓸 수 없습니다' : ''),
      send: v => gop('Loft', v.secs.concat(v.guides), [], flags(v, 'closed').concat(v.guides.length ? ['guides=' + v.guides.length] : [])),
      from: (r, n, o) => { const g = Math.min(+optOf(o, 'guides') || 0, r.length); return { secs: r.slice(0, r.length - g), guides: r.slice(r.length - g), closed: o.includes('closed') }; } },

    gsd_join: { title: 'Join Definition', cmd: 'GsdOp', groups: [{ label: 'Elements To Join', f: [
      { t: 'pts', k: 'els', accept: i => i.m || isCurve(i), what: '합칠 형상' }, num('merge', 'Merging distance', 0.001, { min: 0, max: 10 }),
      chk('', 'Check tangency', { dis: true }), chk('', 'Check connexity', { dis: true }), chk('', 'Check manifold', { dis: true })] }],
      note: '합칠 서피스를 트리나 화면에서 2개 이상 고르세요 (Ctrl 로 함께 골라 둔 것은 창을 열 때 들어옵니다)',
      check: v => (v.els.length < 2 ? 'Join: 합칠 형상을 2개 이상 고르세요' : ''),
      send: v => gop('Join', v.els, [v.merge], []),
      from: (r, n) => ({ els: r, merge: n[0] }) },

    gsd_healing: { title: 'Healing Definition', cmd: 'GsdOp', groups: [{ label: 'Elements To Heal', f: [
      { t: 'pts', k: 'els', accept: i => i.m, what: '고칠 서피스' }, num('merge', 'Merging distance', 0.001, { min: 0, max: 10 })] }],
      check: v => (v.els.length < 1 ? 'Healing: 서피스를 고르세요' : ''),
      send: v => gop('Healing', v.els, [v.merge], []),
      from: (r, n) => ({ els: r, merge: n[0] }) },

    gsd_split: { title: 'Split Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element to cut', hasShape, { need: '자를 서피스를 트리나 화면에서 고르세요' }), sel('cut', 'Cutting elements', isSurf, { need: '자르는 평면이나 서피스를 고르세요', nopre: true }),
      chk('both', 'Keep both sides'), chk('', 'Intersections computation', { dis: true })] }],
      extra: [['Other side', c => { c.v.other = !c.v.other; c.info(); }]], init: (v, ed, D) => { v.other = !!(D && D.other); },
      info: v => (v.both ? '양쪽 모두 남김 (Split 이 둘 생김)' : v.other ? '남기는 쪽: 반대쪽' : '남기는 쪽: 자르는 것의 법선 쪽'),
      send: v => gop('Split', [v.elem, v.cut], [], [v.other && 'other', v.both && 'both'].filter(Boolean)),
      from: (r, n, o) => ({ elem: r[0], cut: r[1], other: o.includes('other'), both: o.includes('both') }) },

    gsd_trim: { title: 'Trim Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Element 1', hasShape, { need: 'Element 1 로 쓸 서피스를 고르세요' }), sel('s2', 'Element 2', hasShape, { need: 'Element 2 로 쓸 서피스를 고르세요' }),
      chk('other1', 'Other side / next element'), chk('other2', 'Other side / previous element')] }],
      send: v => gop('Trim', [v.s1, v.s2], [], flags(v, 'other1', 'other2')),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], other1: o.includes('other1'), other2: o.includes('other2') }) },

    gsd_extrapolate: { title: 'Extrapolate Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('bound', 'Boundary', isCurve, { empty: '서피스 둘레 전체', nopre: true }), sel('surf', 'Extrapolated', hasShape, { need: '늘릴 Surface 를 고르세요' }),
      opt('type', 'Type', ['Length', 'Up to element']), num('length', 'Length', 20, { min: 0.001, max: 100000 }), opt('cont', 'Continuity', ['Tangent', 'Curvature']), chk('', 'Assemble result', { dis: true })] }],
      send: v => gop('Extrapolate', [v.surf, v.bound], [v.length], []),
      from: (r, n) => ({ surf: r[0], bound: r[1], length: n[0] }) },

    gsd_sweep: { title: 'Swept Surface Definition', cmd: 'GsdOp', groups: [{ f: [
      opt('type', 'Profile type', ['Explicit', 'Line (With draft direction)', 'Circle (Center and radius)'], 3, { ty: 1 }),
      sel('profile', 'Profile', isCurve, { need: 'Profile 곡선을 고르세요', on: [0] }), sel('guide', 'Guide curve', isCurve, { need: 'Guide curve 를 고르세요', on: [0, 1] }),
      sel('ddir', 'Draft direction', isDir, { empty: '아래 방향 사용', on: [1], nopre: true }), opt('ax', 'Draft direction (선·평면을 안 고를 때)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2, on: [1] }),
      num('angle', 'Angle', 0, { min: -89, max: 89, u: 'deg', on: [1] }), num('l1', 'Length 1', 20, { min: 0, max: 100000, on: [1] }), num('l2', 'Length 2', 0, { min: 0, max: 100000, on: [1] }),
      sel('center', 'Center curve', isCurve, { need: 'Center curve 를 고르세요', on: [2] }), num('radius', 'Radius', 10, { min: 0.001, max: 100000, on: [2] })] }],
      send: v => (v.type === 2 ? gop('Sweep', [v.center], [v.radius], ['type=circle'])
        : v.type === 1 ? gop('Sweep', [v.guide, v.ddir], [v.angle, v.l1, v.l2], ['type=line'].concat(v.ddir ? [] : ['axis=' + 'xyz'[v.ax]]))
        : gop('Sweep', [v.profile, v.guide], [], ['type=explicit'])),
      from: (r, n, o) => (optOf(o, 'type') === 'circle' ? { type: 2, center: r[0], radius: n[0] }
        : optOf(o, 'type') === 'line' ? { type: 1, guide: r[0], ddir: r[1], angle: n[0], l1: n[1], l2: n[2], ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')) }
        : { type: 0, profile: r[0], guide: r[1] }) },

    gsd_fill: { title: 'Fill Surface Definition', cmd: 'GsdOp', groups: [{ label: 'Boundary', f: [{ t: 'pts', k: 'curves', accept: isCurve, what: '둘레 곡선' }] }],
      note: '닫힌 둘레를 이루는 곡선을 차례대로 고르세요 (닫힌 Sketch 하나도 됩니다). Support · Continuity 는 ' + NA,
      check: v => (v.curves.length < 1 ? 'Fill: 둘레 곡선을 고르세요' : ''),
      send: v => gop('Fill', v.curves, [], []),
      from: r => ({ curves: r }) },

    gsd_blend: { title: 'Blend Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('c1', 'First curve', isCurve, { need: 'First curve 를 고르세요' }), sel('p1', 'First support', hasShape, { empty: 'No selection', nopre: true }),
      sel('c2', 'Second curve', isCurve, { need: 'Second curve 를 고르세요' }), sel('p2', 'Second support', hasShape, { empty: 'No selection', nopre: true }),
      num('t1', 'First tension', 1, { u: '', min: 0, max: 100 }), num('t2', 'Second tension', 1, { u: '', min: 0, max: 100 })] }],
      send: v => gop('Blend', [v.c1, v.c2, v.p1, v.p2], [v.t1, v.t2], []),
      from: (r, n) => ({ c1: r[0], c2: r[1], p1: r[2], p2: r[3], t1: n[0], t2: n[1] }) },

    gsd_circle_3d: { title: 'Circle Definition', cmd: 'GsdOp', groups: [{ f: [
      opt('type', 'Circle type', ['Center and radius', 'Center and point', 'Three points'], 3, { ty: 1 }),
      sel('center', 'Center', isPoint, { need: 'Center 로 쓸 Point 를 고르세요', on: [0, 1] }), sel('pt', 'Point', isPoint, { need: '원이 지나갈 Point 를 고르세요', on: [1] }),
      sel('a1', 'Point 1', isPoint, { need: 'Point 1 을 고르세요', on: [2] }), sel('a2', 'Point 2', isPoint, { need: 'Point 2 를 고르세요', on: [2] }), sel('a3', 'Point 3', isPoint, { need: 'Point 3 을 고르세요', on: [2] }),
      sel('support', 'Support', isPlane, { def: XY, nopre: true, on: [0, 1] }),
      num('radius', 'Radius', 20, { min: 0.001, max: 100000, on: [0] })] },
      { label: 'Circle Limitations', f: [num('start', 'Start', 0, { u: 'deg', min: -360, max: 360, on: [0, 1] }), num('end', 'End', 360, { u: 'deg', min: -360, max: 360, on: [0, 1] }),
        opt('lim', 'Limitation', ['Whole Circle', 'Part Arc (Point 1 → 2 → 3)'], 2, { on: [2] })] }],
      send: v => (v.type === 2 ? gop('Circle', [v.a1, v.a2, v.a3], [], ['type=threepoints'].concat(v.lim ? ['arc'] : []))
        : v.type === 1 ? gop('Circle', [v.center, v.pt, v.support], [0, v.start, v.end], ['type=centerpoint'])
        : gop('Circle', [v.center, v.support], [v.radius, v.start, v.end], [])),
      from: (r, n, o) => (optOf(o, 'type') === 'threepoints' ? { type: 2, a1: r[0], a2: r[1], a3: r[2], lim: o.includes('arc') ? 1 : 0 }
        : optOf(o, 'type') === 'centerpoint' ? { type: 1, center: r[0], pt: r[1], support: r[2], start: n[1], end: n[2] }
        : { type: 0, center: r[0], support: r[1], radius: n[0], start: n[1], end: n[2] }) },

    gsd_corner: { title: 'Corner Definition', cmd: 'GsdOp', groups: [{ f: [
      ro('Corner Type', 'Corner On Support'), sel('e1', 'Element 1', isLine, { need: 'Element 1 로 쓸 곧은 선을 고르세요' }), sel('e2', 'Element 2', isLine, { need: 'Element 2 로 쓸 곧은 선을 고르세요' }),
      num('radius', 'Radius', 1, { min: 0.001, max: 100000 }), chk('', 'Trim element 1', { dis: true }), chk('', 'Trim element 2', { dis: true })] }],
      note: '한 평면에 놓인 두 곧은 선 사이에 둥근 모서리(호)를 만듭니다. 원본 선을 고치면 따라옵니다',
      send: v => gop('Corner', [v.e1, v.e2], [v.radius], []),
      from: (r, n) => ({ e1: r[0], e2: r[1], radius: n[0] }) },

    gsd_connect: { title: 'Connect Curve Definition', cmd: 'GsdOp', groups: [
      { label: 'First Curve', f: [sel('c1', 'Curve', isCurve, { need: 'First Curve 를 고르세요' }), opt('k1', 'Continuity', ['Point', 'Tangency'], 2, { v: 1 }), num('t1', 'Tension', 1, { u: '', min: 0, max: 100 })] },
      { label: 'Second Curve', f: [sel('c2', 'Curve', isCurve, { need: 'Second Curve 를 고르세요' }), ro('Continuity', 'First Curve 와 같음'), num('t2', 'Tension', 1, { u: '', min: 0, max: 100 })] },
      { f: [chk('', 'Trim elements', { dis: true })] }],
      note: '두 곡선의 가까운 끝과 끝을 잇습니다. Tangency 는 양쪽 접선에 맞춰 부드럽게, Point 는 곧게 잇습니다',
      send: v => gop('Connect', [v.c1, v.c2], [v.t1, v.t2], v.k1 ? [] : ['point']),
      from: (r, n, o) => ({ c1: r[0], c2: r[1], t1: n[0], t2: n[1], k1: o.includes('point') ? 0 : 1 }) },

    gsd_boundary: { title: 'Boundary Definition', cmd: 'GsdOp', groups: [{ f: [
      ro('Propagation type', 'Complete boundary'), sel('surf', 'Surface edge', hasShape, { need: '둘레를 뽑을 Surface 를 고르세요' })] }],
      send: v => gop('Boundary', [v.surf], [], []),
      from: r => ({ surf: r[0] }) },

    gsd_projection: { title: 'Projection Definition', cmd: 'GsdOp', groups: [{ f: [
      opt('type', 'Projection type', ['Normal', 'Along a direction'], 2, { ty: 1 }),
      sel('what', 'Projected', i => isCurve(i) || isPoint(i), { need: '비출 곡선이나 점을 고르세요' }), sel('support', 'Support', isSurf, { need: 'Support 로 쓸 서피스를 고르세요', nopre: true }),
      num('dx', 'Direction X', 0, { u: '', on: [1] }), num('dy', 'Direction Y', 0, { u: '', on: [1] }), num('dz', 'Direction Z', -1, { u: '', on: [1] })] }],
      send: v => gop('Projection', [v.what, v.support], v.type ? [v.dx, v.dy, v.dz] : [], ['type=' + (v.type ? 'direction' : 'normal')]),
      from: (r, n, o) => ({ type: optOf(o, 'type') === 'direction' ? 1 : 0, what: r[0], support: r[1], dx: n[0] || 0, dy: n[1] || 0, dz: n.length ? n[2] : -1 }) },

    gsd_intersection: { title: 'Intersection Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('e1', 'First Element', i => i.m || isCurve(i) || isPlane(i), { need: 'First Element 를 고르세요' }), sel('e2', 'Second Element', i => i.m || isCurve(i) || isPlane(i), { need: 'Second Element 를 고르세요' })] }],
      send: v => gop('Intersection', [v.e1, v.e2], [], []),
      from: r => ({ e1: r[0], e2: r[1] }) },

    gsd_invert: { title: 'Invert Definition', cmd: 'GsdOp', groups: [{ f: [sel('surf', 'To Invert', hasShape, { need: '방향을 뒤집을 Surface 를 고르세요' })] }],
      send: v => gop('Invert', [v.surf], [], []),
      from: r => ({ surf: r[0] }) },
  };
  /* 대화상자 자료(dialogs.json)의 창 번호 → 위의 창 */
  const FROM_CAT = { gsd_point: 'gsd_point', gsd_line: 'gsd_line', gsd_plane: 'gsd_plane', gsd_extrude: 'gsd_extrude', gsd_revolve: 'gsd_revolve', gsd_offset: 'gsd_offset',
    gsd_multi_sections: 'gsd_multi_sections', gsd_join: 'gsd_join', gsd_split_trim: 'gsd_split', gsd_extrapolate: 'gsd_extrapolate', gsd_spline: 'gsd_spline',
    gsd_projection: 'gsd_projection', gsd_intersection: 'gsd_intersection', gsd_sweep: 'gsd_sweep', gsd_fill: 'gsd_fill', gsd_boundary: 'gsd_boundary' };
  /* 창 모양만 있고 엔진에 없는 것 */
  const TODO_DLG = [];
  const TODO_ICON = {};

  /* ───── 창 그리기 ───── */
  const val = x => (typeof x === 'function' ? x() : x);
  function open(id, ed) {                        // ed = 고칠 형상(트리에서 두 번 누름). 없으면 새로 만들기
    pvOff();
    const sp = SPEC[id], raw = ed && ed.def && ed.def.raw, D = (raw && sp.from ? sp.from(raw.refs, raw.nums, raw.opts) : ed && ed.def && ed.def.v) || {};
    const dv = f => (f.k in D ? D[f.k] : val(f.v));
    if (!G) return say('GSD 명령은 Part 문서에서 씁니다. File > New 로 Part 를 만들거나 Part 탭을 고르세요');
    const d = win(sp.title), body = el('div', 'db'), v = {}, sels = [], inp = {};
    // 창이 어떤 길로 닫히든(×, Esc, 다른 창이 열림) 미리보기 잔상을 지운다
    if (d.parentNode) { const mo = new MutationObserver(() => { if (!d.isConnected) { mo.disconnect(); if (!CUR || CUR.el === d) { pvOff(); if (CUR) CUR = null; } } }); mo.observe(d.parentNode, { childList: true }); }
    const rows = [], shown = f => !f.on || f.on.includes(v.type || 0);
    const c = { el: d, v, title: sp.title, last: ed ? ed.id : G.sel ? G.sel.id : null, act: null };
    let pre = ed ? null : G.sel;                              // 창을 열기 전에 골라 둔 것 (맞는 첫 칸에 넣는다)

    const setAct = f => { c.act = f; sels.forEach(s => inp[s.k].classList.toggle('act', s === f)); };
    const setSel = (f, it) => {
      v[f.k] = it || null; inp[f.k].value = it ? it.name : (f.empty || 'No selection');
      if (it && f.fill && it.p && inp[f.fill]) { v[f.fill] = it.p.slice(); inp[f.fill].forEach((n, i) => { n.value = it.p[i]; }); }
    };
    sp.groups.forEach(gr => {
      const fs = el('fieldset', '', gr.label ? `<legend>${esc(gr.label)}</legend>` : '');
      gr.f.forEach(f => {
        let row;
        if (f.t === 'num') {
          row = el('div', 'f' + (f.dis ? ' dis' : ''), `<label>${esc(f.l)}</label><input type="number" step="any" value="${f.dis ? f.v : dv(f)}" ${f.dis ? 'disabled title="' + NA + '"' : ''}>${f.u ? `<span class="u">${f.u}</span>` : ''}`);
          if (!f.dis) { const n = row.querySelector('input'); v[f.k] = dv(f); inp[f.k] = n; n.oninput = () => { v[f.k] = n.value === '' ? NaN : +n.value; c.info(); }; }
        } else if (f.t === 'xyz') {
          row = el('div', 'f xyz', '<label></label>' + ['X', 'Y', 'Z'].map((a, i) => `<small>${a}</small><input type="number" step="any" value="${dv(f)[i]}" aria-label="${a}">`).join(''));
          v[f.k] = dv(f).slice(); inp[f.k] = [...row.querySelectorAll('input')];
          inp[f.k].forEach((n, i) => { n.oninput = () => { v[f.k][i] = n.value === '' ? NaN : +n.value; const s = sels.find(s => s.fill === f.k); if (s) setSel(s, null); }; });
        } else if (f.t === 'sel') {
          row = el('div', 'f', `<label>${esc(f.l)}</label><input type="text" class="selection" readonly>`);
          inp[f.k] = row.querySelector('input'); sels.push(f);
          inp[f.k].onclick = () => { setAct(f); c.byHand = f; c.last = null; say(`${sp.title} : ${f.l} — 트리나 화면에서 고르세요`); };
          let it = null;
          if (!shown(f)) it = f.def ? f.def() || null : null;
          else if (ed) it = typeof D[f.k] === 'string' ? { key: D[f.k], name: D[f.k] + ' plane' } : D[f.k] != null ? G.items.find(i => i.id === D[f.k]) || null : null;
          else if (pre && !f.nopre && f.accept(pre)) { it = pre; pre = null; } else if (f.def) it = f.def() || null;
          setSel(f, it);
        } else if (f.t === 'chk') {
          row = el('label', 'ck' + (f.dis ? ' dis' : ''), `<input type="checkbox" ${f.dis ? 'disabled title="' + NA + '"' : ''}>${esc(f.l)}`);
          if (!f.dis) { const n = row.querySelector('input'); v[f.k] = n.checked = !!D[f.k]; n.onchange = e => { v[f.k] = e.target.checked; }; }
        } else if (f.t === 'opt') {
          row = el('div', 'f', `<label>${esc(f.l)}</label><select>${f.o.map((o, i) => `<option value="${i}" ${(Array.isArray(f.n) ? !f.n.includes(i) : i >= f.n) ? 'disabled' : ''}>${esc(o)}${(Array.isArray(f.n) ? !f.n.includes(i) : i >= f.n) ? ' — 준비 중' : ''}</option>`).join('')}</select>`);
          const n = row.querySelector('select'); v[f.k] = f.k in D ? +D[f.k] || 0 : f.v || 0; n.value = v[f.k]; n.onchange = e => { v[f.k] = +e.target.value; if (f.ty) vis(); };
        } else if (f.t === 'ro') {
          row = el('div', 'f', `<label>${esc(f.l)}</label><input type="text" readonly value="${esc(val(f.v))}">`);
        } else if (f.t === 'pts') {
          const box = el('div', 'glist'); v[f.k] = []; let cur = -1;
          const draw = () => {
            box.innerHTML = v[f.k].length ? '' : `<div>(${esc(what)} — 트리나 화면에서 고르세요)</div>`;
            v[f.k].forEach((p, i) => { const r = el('div', '', esc(p.p ? `${p.name} (${p.p.map(x => +(+x).toFixed(3)).join(', ')})` : p.name)); if (i === cur) r.style.background = 'var(--sel, #dbeafe)'; r.onclick = () => { cur = i; draw(); }; box.append(r); });
          };
          // 고른 점이 들어갈 자리: 고른 줄의 뒤(기본) · 앞 · 그 줄을 바꿈. 고른 줄이 없으면 맨 끝
          let mode = 'after'; const L = v[f.k], bar = el('div', 'gpts'), B = {};
          const setMode = m => { mode = m; Object.entries(B).forEach(([k, b]) => { b.style.outline = k === m ? '2px solid var(--orange)' : ''; }); };
          const acc = f.accept || isPoint, what = f.what || '점';
          f.accept = acc;
          const add = it => {
            const at = L.findIndex(p => p.id === it.id);
            if (at >= 0 && !(mode === 'replace' && at === cur)) return say(`${sp.title} : ${it.name} 은(는) 이미 목록에 있습니다`);
            if (cur < 0) L.push(it);
            else if (mode === 'replace') { L[cur] = it; setMode('after'); }
            else if (mode === 'before') { L.splice(cur, 0, it); cur += 1; }
            else { L.splice(cur + 1, 0, it); cur += 1; }
            draw(); say(`${sp.title} : ${what} ${L.length}개 — 이어서 고르거나 OK`);
          };
          [['after', 'Add Point After'], ['before', 'Add Point Before'], ['replace', 'Replace Point']].forEach(([m, t]) => {
            const b = B[m] = el('button', '', esc(t)); b.type = 'button';
            b.onclick = () => { setMode(m); say(cur < 0 ? `${sp.title} : 목록에서 기준이 될 줄을 먼저 누르세요` : `${sp.title} : ${t} — 트리나 화면에서 점을 고르세요`); };
            bar.append(b);
          });
          const rm = el('button', '', 'Remove Point'); rm.type = 'button';
          rm.onclick = () => { if (!L.length) return say(`${sp.title} : 지울 점이 없습니다`); const i = cur < 0 ? L.length - 1 : cur, gone = L.splice(i, 1)[0]; cur = -1; draw(); say(`${sp.title} : ${gone.name} 을(를) 목록에서 뺐습니다 (점 ${L.length}개)`); };
          bar.append(rm);
          [['Move Up', -1], ['Move Down', 1]].forEach(([t, d]) => {
            const b = el('button', '', t); b.type = 'button';
            b.onclick = () => { const j = cur + d; if (cur < 0) return say(`${sp.title} : 옮길 줄을 목록에서 먼저 누르세요`); if (j < 0 || j >= L.length) return; [L[cur], L[j]] = [L[j], L[cur]]; cur = j; draw(); say(`${sp.title} : ${L[cur].name} → ${cur + 1}번째`); };
            bar.append(b);
          });
          setMode('after');
          if (ed && Array.isArray(D[f.k])) D[f.k].forEach(id => { const it = G.items.find(i => i.id === id); if (it) L.push(it); });
          // 창을 열기 전에 하나 골라 둔 것이 이 목록에 맞으면 첫 줄로 넣는다 (CATIA 의 선택 후 명령). 여럿을 함께 골라 둔 것은 아래에서 차례로 들어간다
          if (shown(f) && !ed && pre && acc(pre) && !(c.lists && c.lists.length) && multi().length < 2) L.push(pre);
          if (shown(f)) pre = null;
          // 목록이 둘 이상인 창(Multi-Sections 의 Sections · Guides): 누른 목록이 고른 것을 받는다
          const use = () => { c.addPt = add; c.ptsF = f; if (c.lists.length > 1) c.lists.forEach(l => { l.box.style.outline = l.f === f ? '2px solid var(--orange)' : ''; }); };
          (c.lists = c.lists || []).push({ f, box });
          row = el('div'); row.append(box, bar); row.addEventListener('click', () => { if (c.ptsF !== f) { use(); say(`${sp.title} : ${what} — 트리나 화면에서 고르세요`); } }, true);
          if (c.lists.length === 1) use(); else c.lists[0].box.style.outline = '2px solid var(--orange)';
          draw();
        } else if (f.t === 'list') {
          const a = val(f.v); row = el('div', 'glist', a.length ? a.map(n => `<div>${esc(n)}</div>`).join('') : '<div>(없음)</div>');
        }
        row._f = f; rows.push(row); fs.append(row);
      });
      body.append(fs);
    });
    // 유형을 바꾸면 그 유형의 칸만 보인다
    const vis = () => { rows.forEach(r => { r.style.display = shown(r._f) ? '' : 'none'; }); if (c.info) c.info(); setAct(sels.find(s => shown(s) && !v[s.k]) || sels.find(shown) || null); };
    sels.forEach(f => { if (v[f.k] && f.fill) setSel(f, v[f.k]); });      // 미리 고른 점의 좌표를 좌표 칸에
    const info = el('p', 'gnote'); c.info = () => { info.textContent = sp.info ? sp.info(v) : ''; info.hidden = !sp.info; };
    body.append(info);
    if (sp.note) body.append(el('p', 'gnote', esc(sp.note)));
    if (sp.init) sp.init(v, ed, D);
    c.info();

    // 고른 것 넣기: 지금 칸이 받으면 거기, 아니면 받을 수 있는 다른 칸(빈 칸 먼저)
    // 곡선(선)만 받는 칸이 기다리는 중인가 — 그러면 3D 에서 서피스 · 솔리드의 모서리 한 변을 찍어 넣을 수 있다
    c.wantsEdge = () => { const f = c.addPt && shown(c.ptsF) ? c.ptsF : c.act || sels.find(shown); return !!f && (f.accept({ t: 'curve' }) || f.accept({ t: 'line' })) && !f.accept({ t: 'surf', m: true }); };
    c.pick = it => {
      if (c.addPt && shown(c.ptsF)) return c.ptsF.accept(it) ? c.addPt(it) : say(`${sp.title} : ${it.name} 은(는) 이 목록에 넣을 수 없는 종류입니다`);
      const order = [c.act, ...sels.filter(s => !v[s.k]), ...sels].filter(s => s && shown(s));
      const f = order.find(s => s.accept(it));
      // 곡선 칸이 기다리는 중에 3D 에서 서피스 · 솔리드를 찍은 것: 모서리를 뽑는 중이면 조용히, 아니면 모서리를 찍으라고 알린다
      if (!f && it.m && Date.now() - CLICK_AT < 1500 && c.wantsEdge()) return Date.now() - EDGE_T < 1500 ? undefined : say(`${sp.title} : 곡선을 넣는 칸입니다 — ${it.name} 의 모서리 선 가까이를 찍으세요`);
      if (!f) return say(`${sp.title} : ${it.name} 은(는) 이 창에서 고를 수 없는 종류입니다`);
      // 이미 다른 칸에 들어 있는 것을 다시 고르면 두 칸에 같은 것이 들어가 버린다 → 그대로 둔다. 칸을 직접 눌러 놓고 고른 때만 넣는다
      const dup = it.id != null && sels.find(s => s !== f && shown(s) && v[s.k] && v[s.k].id === it.id);
      if (dup && c.byHand !== f) return say(`${sp.title} : ${it.name} 은(는) 이미 ${dup.l} 칸에 있습니다. 다른 칸에도 넣으려면 그 칸을 먼저 누르세요`);
      c.byHand = null;
      setSel(f, it);
      const rest = sels.slice(sels.indexOf(f) + 1).concat(sels).find(s => s !== f && shown(s) && (!v[s.k] || v[s.k].id == null));
      setAct(rest || f);
    };

    const unpick = () => { if ((sels.length || c.addPt) && SW && SW.clearSelection && SW.selection().length) SW.clearSelection(); };   // 창에 쓴 함께 고르기 목록은 비운다
    const ok = pv => {
      for (const gr of sp.groups) for (const f of gr.f) {
        if (f.dis || !shown(f)) continue;
        if (f.t === 'num') {
          const x = v[f.k];
          if (!Number.isFinite(x)) { inp[f.k].focus(); return say(`${f.l} 에 숫자를 넣으세요`); }
          if ((f.min != null && x < f.min) || (f.max != null && x > f.max)) { inp[f.k].focus(); return say(`${f.l} 은(는) ${f.min} ~ ${f.max} 사이여야 합니다`); }
        }
        if (f.t === 'xyz' && !v[f.k].every(Number.isFinite)) { inp[f.k][0].focus(); return say('좌표 X · Y · Z 에 숫자를 넣으세요'); }
        if (f.t === 'sel' && f.need && !v[f.k]) { setAct(f); return say(`${sp.title} : ${f.need}`); }
      }
      const why = sp.check && sp.check(v); if (why) return say(why);
      if (pv === true) { PV = true; KEEP = null; return post({ t: 'gsd', c: sp.cmd, a: Object.assign(sp.send(v), { preview: true }, ed ? { edit: ed.id } : {}) }); }   // 미리보기: 만들지 않고 보이기만
      pvOff(); KEEP = null;
      if (ed) post({ t: 'gsd', c: sp.cmd, a: Object.assign(sp.send(v), { edit: ed.id }) });   // 고치기: gsd.rs 가 같은 형상을 새 값으로 다시 만든다
      else cmd(sp.cmd, sp.send(v));
      CUR = null; d.remove(); unpick();
    };
    const bt = el('div', 'bt');
    (sp.extra || []).forEach(([t, fn]) => { const b = el('button', '', esc(t)); b.onclick = () => fn(c); bt.append(b); });
    const bo = el('button', '', '<i style="background:var(--ok)"></i>OK'), bc = el('button', '', '<i style="background:var(--cancel)"></i>Cancel'), bp = el('button', '', 'Preview');
    bo.onclick = ok; bc.onclick = () => { pvOff(); CUR = null; d.remove(); unpick(); say(sp.title + ' : Cancel'); };
    bp.onclick = () => ok(true);
    bt.append(bo, bc, bp);
    d.append(body, bt);
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); ok(); } });
    CUR = c;
    // 창을 열기 전에 트리에서 여러 개를 함께 골라 두었으면(Ctrl·Alt+누름) 고른 차례대로 칸 · 목록에 넣는다
    const many = ed ? [] : multi(); c.seen = new Set(multi().map(i => i.id));
    if (many.length > 1 || (many.length && c.addPt && shown(c.ptsF))) many.forEach(it => { if (!(c.lists || []).some(l => v[l.f.k].some(x => x.id === it.id))) c.pick(it); });
    vis();
    const first = [...body.querySelectorAll('input[type=number]:not(:disabled)')].find(n => n.offsetParent); if (first) { first.focus(); first.select(); }
    say(ed ? `${ed.name} 고치기 : 값을 바꾸고 OK 를 누르세요` : sp.title + (sels.length ? ' : 파란 칸은 트리나 화면에서 골라 넣습니다' : ''));
  }

  /* ───── 엔진 → 화면 ───── */
  const state = (g, selId) => {
    got = true; G = g || null;
    if (!CUR) return;
    if (!CUR.el.isConnected) { CUR = null; return; }
    if (!G) { CUR.el.remove(); CUR = null; return; }
    // 3D 에서 찍은 서피스 · 솔리드의 모서리: 그 한 변을 곡선(Extract)으로 뽑는다. 만들어지면 선택돼 와서 아래에서 칸에 들어간다
    if (G.edge && Date.now() - EDGE_AT < 1500) {
      const e = G.edge, key = JSON.stringify([e.f, e.a, e.b]); EDGE_AT = 0;
      extract(e.f, e.a, e.b); return;
    }
    // 화면(3D)에서 Ctrl 로 함께 고른 것: 공용 선택 목록에 새로 들어온 것을 차례로 넣는다
    multi().forEach(m => { if (CUR && !CUR.seen.has(m.id)) { CUR.seen.add(m.id); if (m.id === CUR.last) return; CUR.last = m.id; CUR.pick(m); } });   // 방금 하나 고르기로 넣은 것이 함께 고르기 목록에도 실려 오면 두 번 넣지 않는다
    const it = G.sel;
    if (!it || it.id === CUR.last) { if (!it && selId == null) CUR.last = null; return; }
    CUR.last = it.id; CUR.seen.add(it.id); CUR.pick(it);
  };
  // 이미 선택돼 있는 것을 트리에서 다시 누르면 엔진 상태가 바뀌지 않아 소식이 오지 않는다 → 여기서 바로 넣는다
  document.addEventListener('click', e => {
    const nm = e.target.closest && e.target.closest('#tree .row') && e.target.closest('.row').querySelector('.nm');
    if (!nm || !CUR || !CUR.el.isConnected || !G) return;
    const name = nm.dataset.en || nm.textContent;                                  // 한글 모드: 영어 원문은 data-en 에 있다
    if (e.ctrlKey || e.altKey || e.metaKey) {                                        // 함께 고르기(Ctrl·Alt+누름)는 엔진 선택이 바뀌지 않는다 → 여기서 바로 넣는다
      const it = G.items.find(i => i.name === name); if (it) { CUR.seen.add(it.id); CUR.pick(it); } return;
    }
    if (!G.sel || G.sel.name !== name) return;
    CUR.last = G.sel.id; CUR.seen.add(G.sel.id); CUR.pick(G.sel);
  }, true);

  // 3D 화면에서 점 · 선 · 곡선 · 스케치 · 평면 테두리를 찍어 고르기: 면이 없는 형상은 공용 찍기에 안 잡히므로 gsd.rs(GsdPick)가 가까운 선을 찾아 선택한다.
  // 선택이 바뀌면 상태가 와서 열려 있는 창의 칸에 들어가고 트리에도 표시된다. 끌기(회전)는 건드리지 않는다
  // 공용 찍기 창구(SW.onPick)가 있으면 모서리는 그쪽에서 받는다: kind 'edge' 의 두 끝점으로 그 한 변을 곡선(Extract)으로 뽑는다
  const HAS_ONPICK = !!(SW && SW.onPick);
  const extract = (f, a, b) => { const key = JSON.stringify([f, a, b]); if ((key === EDGE_DONE && Date.now() - EDGE_T < 700) || !CUR) return; EDGE_DONE = key; EDGE_T = Date.now(); CUR.last = null; say(CUR.title + ' : 찍은 모서리를 곡선으로 뽑아 넣습니다'); cmd('GsdOp', { op: 'Extract', refs: [f], nums: [...a, ...b], opts: [] }); };
  if (HAS_ONPICK) SW.onPick(p => { if (p && p.kind === 'edge' && p.a && p.b && CUR && CUR.el.isConnected && CUR.wantsEdge()) extract(p.feature, p.a, p.b); });
  (() => {
    const cv = document.querySelector('#cv'); if (!cv) return;
    let d0 = null;
    cv.addEventListener('pointerdown', e => { d0 = e.button === 0 ? [e.clientX, e.clientY] : null; }, true);
    cv.addEventListener('pointerup', e => {
      const d = d0; d0 = null;
      if (!d || !G || !live() || Math.abs(e.clientX - d[0]) + Math.abs(e.clientY - d[1]) >= 4) return;
      // 다른 작업대의 창(Part 의 Fillet 등)이 열려 있으면 그 창의 찍기를 방해하지 않는다
      const open = CUR && CUR.el.isConnected; if (!open && document.querySelector('.dlg')) return;
      try { if (typeof WB !== 'undefined' && WB[S.wb] && WB[S.wb].mode !== '3d') return; } catch (_) { return; }
      const r = cv.getBoundingClientRect(), a = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, soft: !open, edge: !HAS_ONPICK && !!(open && CUR.wantsEdge()) };
      CLICK_AT = Date.now(); if (a.edge) EDGE_AT = Date.now();
      setTimeout(() => post({ t: 'gsd', c: 'GsdPick', a }), 0);                      // 공용 찍기(면) 다음에 보낸다 — 가까운 선이 있으면 그 선이 선택된다
    });
  })();

  // 만든 GSD 형상을 트리에서 두 번 누르면 그 값이 채워진 정의 창이 열린다
  document.addEventListener('dblclick', e => {
    const nm = e.target.closest && e.target.closest('#tree .row') && e.target.closest('.row').querySelector('.nm');
    if (!nm || !G || !live()) return;
    const name = nm.dataset.en || nm.textContent, it = (G.sel && G.sel.name === name ? G.sel : null) || G.items.find(i => i.name === name);
    if (!it || it.t === 'sketch') return;                                        // Sketch 는 원래 동작(스케치 고치기) 그대로
    if (!it.def) { if (it.t === 'surf') { e.stopPropagation(); setTimeout(() => say(`${it.name} : 이 종류(Join · Split 등)를 고치는 기능은 ${NA}`), 250); } return; }
    e.stopPropagation(); e.preventDefault();
    if (CUR && CUR.el.isConnected) CUR.el.remove();
    CUR = null; open(it.def.k, it);
  }, true);

  const onState = s => { if (!s) return; state((s.ext && s.ext.gsd) || s.gsd, s.sel); const k = KEEP; if (CUR && k && Date.now() - k.at < 1500) setTimeout(() => { if (CUR && KEEP === k) put(k.t); }, 0); };
  if (SW && SW.onState) SW.onState(onState);
  else { const ns = window.nativeState; window.nativeState = s => { if (ns) ns(s); onState(s); }; }

  /* ───── 화면의 아이콘 · 메뉴 · 창 번호를 위의 창으로 ───── */
  const notyet = l => () => say(l + ' : ' + NA);
  const hook = (id, fallback) => () => (live() ? open(id) : fallback());
  ['gsd_point', 'gsd_line', 'gsd_plane', 'gsd_extrude', 'gsd_revolve', 'gsd_offset', 'gsd_multi_sections', 'gsd_join', 'gsd_split', 'gsd_extrapolate', 'gsd_spline',
    'gsd_trim', 'gsd_sweep', 'gsd_fill', 'gsd_blend', 'gsd_circle_3d', 'gsd_boundary', 'gsd_projection', 'gsd_intersection', 'gsd_healing'].forEach(n => {
    const old = ACT[n]; ACT[n] = hook(n, () => { if (old) return old(); const dl = DLG[n] || n; return CAT.dialogs[dl] ? openDlg0(dl) : say(label(n)); });
  });
  ['gsd_sphere', 'gsd_cylinder'].forEach(n => { ACT[n] = hook(n, () => say(label(n) + ' 은 화면 배치만 확인하는 항목입니다. 실제 동작은 엔진이 연결되면 됩니다')); });
  ACT.Helix = hook('gsd_helix', () => say('Helix : 준비 중입니다'));
  ACT.Spiral = hook('gsd_spiral', () => say('Spiral : 준비 중입니다'));
  ACT.Corner = ACT.gsd_corner = hook('gsd_corner', () => say('Corner'));
  ACT['Connect Curve'] = ACT.gsd_connect = hook('gsd_connect', () => say('Connect Curve'));
  Object.entries(TODO_ICON).forEach(([n, l]) => { const old = ACT[n]; ACT[n] = () => (live() ? notyet(l)() : old ? old() : (DLG[n] && CAT.dialogs[DLG[n]] ? openDlg0(DLG[n]) : say(label(n)))); });

  // 단추 옆 작은 메뉴의 GSD 항목 가운데 아직 없는 것: 까닭을 바로 알린다
  ['Planes Between', 'Points and Planes Repetition', 'Extremum', 'Polar Extremum', 'Axis', 'Polyline', 'Combine', 'Reflect Line', 'Corner', 'Connect Curve', 'Conic', 'Spine',
    'Isoparametric Curve', 'Variable Offset', 'Rough Offset', 'Extract', 'Multiple Extract'].forEach(l => { if (!ACT[l]) ACT[l] = () => say(l + ' : ' + NA); });

  ACT['Invert Orientation'] = ACT.gsd_invert = hook('gsd_invert', () => say('Invert Orientation'));

  const openDlg0 = window.openDlg;
  window.openDlg = id => {
    if (live() && FROM_CAT[id]) return open(FROM_CAT[id]);
    openDlg0(id);
    if (live() && TODO_DLG.includes(id)) say(CAT.dialogs[id].title + ' : ' + NA + ' 창 모양만 보입니다');
  };

  // Insert 메뉴(GSD): 엔진에 있는 Helix · Spiral · Sphere · Cylinder 를 켜고(자료에 없으면 넣고), Trim 은 Split 창으로 가지 않게 한다.
  // 자료(dialogs.json 의 menus)는 고치지 않고, 읽어 온 목록에만 동작을 붙인다
  const menuItems0 = window.menuItems; let patched = false;
  const ON = { 'Helix...': ['Wireframe', () => ACT.Helix()], 'Spiral...': ['Wireframe', () => ACT.Spiral()],
    'Sphere...': ['Surfaces', () => ACT.gsd_sphere(), 'gsd_sphere'], 'Cylinder...': ['Surfaces', () => ACT.gsd_cylinder(), 'gsd_cylinder'] };
  window.menuItems = n => {
    const gsd = CAT.menus && CAT.menus.InsertByWb && CAT.menus.InsertByWb.GSD;
    if (!patched && gsd && live()) {
      patched = true;
      const kids = l => (gsd.find(i => i.label === l) || {}).children;
      Object.entries(ON).forEach(([l, [grp, fn, icon]]) => {
        const k = kids(grp); if (!k) return;
        let it = k.find(x => x.label === l); if (!it) { it = { label: l }; k.push(it); }
        delete it.dis; it.fn = fn; if (icon) it.icon = icon;
      });
      const t = (kids('Operations') || []).find(x => x.label === 'Trim...'); if (t) t.fn = () => ACT.gsd_trim();
    }
    return menuItems0(n);                          // 한글 모드에서는 여기서 글자만 바뀐 사본이 나온다 (동작은 그대로 따라감)
  };

  window.GSD = { state, open, spec: SPEC };       // 다른 다리(WASM)가 상태를 직접 넘길 때: GSD.state(gsd 값, 선택 번호)
})();
