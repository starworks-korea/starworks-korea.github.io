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
  const isLine = i => i.t === 'line', isAxis = i => i.t === 'line' || (i.t === 'sketch' && !!i.ln1), hasCenter = i => !!i.c, isDir = i => i.t === 'line' || i.t === 'plane';
  const T = (...a) => ({ on: a });                // 이 유형(Plane type 등)일 때만 보이는 칸
  const isPoint = i => i.t === 'point', isSketch = i => i.t === 'sketch', isPlane = i => i.t === 'plane';
  const isBasePlane = i => i.t === 'plane' && !i.off && !i.tilt;
  const isPath = i => /^(Helix|Spline|Line|Polyline|Spiral|Connect|Corner|Spine|Parallel|Projection|Intersect)/.test(i.name || '');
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
      { t: 'pts', k: 'pts', on: [10] },
      sel('center', 'Center point', isPoint, { empty: 'Default (평면 위치 그대로)', nopre: true, on: [2, 3, 4, 5, 6, 7, 8, 9] })] }],
      // Offset from plane 에서 점을 찍으면: 그 점을 지나고 그 점이 가운데인 평행 평면(Parallel through point)으로 바꾼다
      autopv: true,
      wantsPoint: v => (v.type || 0) === 0,                 // Offset 에서도 3D 점 찍기를 받는다 (→ Parallel through point)
      pick: (it, v, c) => { if ((v.type || 0) !== 0 || !isPoint(it)) return false; c.setType(1); c.put('pt', it); c.autoPv(); say('Plane: ' + it.name + ' 을 지나는 평행 평면으로 바꿨습니다 (그 점이 평면 가운데)'); return true; },
      info: v => (v.type === 9 ? 'Ax + By + Cz = D' : v.type === 10 ? '점을 3개 이상 고르세요' : ''),
      note: '고른 점 · 선 · 곡선 · 서피스를 고치면 평면도 따라옵니다',
      check: v => (v.type === 10 && v.pts.length < 3 ? 'Plane: 점을 3개 이상 고르세요' : ''),
      send: v => [{ ref: planeArg(v.ref), offset: v.offset, reverse: v.reverse }, { ref: planeArg(v.ref), pt: v.pt && v.pt.id },
        { ref: planeArg(v.ref), axis: v.axis && v.axis.id, angle: v.angle }, { p1: v.a1 && v.a1.id, p2: v.a2 && v.a2.id, p3: v.a3 && v.a3.id },
        { l1: v.l1 && v.l1.id, l2: v.l2 && v.l2.id }, { pt: v.pt && v.pt.id, line: v.ln && v.ln.id }, { curve: v.pc && v.pc.id }, { curve: v.curve && v.curve.id, pt: v.cp ? v.cp.id : null }, { surf: v.ts && v.ts.id, pt: v.pt && v.pt.id },
        { A: v.A, B: v.B, C: v.C, D: v.D }, { points: v.pts.map(p => p.id) }].map((o, i) => Object.assign(o, { type: i }, [2, 3, 4, 5, 6, 7, 8, 9].includes(i) && v.center ? { center: v.center.id } : {}))[v.type] },

    // Spline: 점(Point.N 또는 3D 꼭짓점·스케치 모서리 끝점 클릭) + 닫기 + 지지면 투영(Geometry on support) + 점별 접선 방향·반전·장력(Tension) 모두 지원
    gsd_spline: { title: 'Spline Definition', cmd: 'GsdSpline', groups: [
      { label: 'Points', f: [
        { t: 'pts', k: 'pts', tan: true, nopre: true },
        chk('closed', 'Close Spline'),
        chk('onsupport', 'Geometry on support'),
        sel('support', 'Support', isSurf, { empty: '지지 평면 · 서피스 선택 (선택 시 투영)', nopre: true })
      ] }],
      note: '3D 화면에서 점(Point.N)이나 스케치·솔리드 꼭짓점 가까이에 마우스를 대면 조준점이 확대 점등되며 클릭 시 바로 추가됩니다. 목록의 점을 누르면 그 점의 접선 방향·장력(Tension)을 지정할 수 있습니다.',
      check: v => (v.pts.length < 2 ? 'Spline: 점을 2개 이상 고르세요' : v.onsupport && !v.support ? 'Spline: Geometry on support 를 켰으면 Support 평면이나 서피스를 고르세요' : ''),
      send: v => ({
        points: v.pts.map(p => p.id),
        closed: !!v.closed,
        onsupport: !!v.onsupport,
        support: v.support ? planeArg(v.support) : null,
        tans: v.pts.map(p => {
          const tn = (v._tans && v._tans[p.id]) || {};
          return {
            dir: tn.dir ? planeArg(tn.dir) : null,
            tension: Number.isFinite(+tn.tension) && +tn.tension > 0 ? +tn.tension : 1.0,
            dx: +tn.dx || 0,
            dy: +tn.dy || 0,
            dz: +tn.dz || 0,
            rev: !!tn.rev,
          };
        }),
      }) },

    // Helix: CATIA 대로 시작점 + 축. (지지면을 쓰는 것은 Spiral)
    gsd_helix: { title: 'Helix Curve Definition', cmd: 'GsdHelix', groups: [
      { f: [sel('pt', 'Starting Point', isPoint, { need: 'Starting Point 로 쓸 점을 트리나 화면에서 고르세요' }), sel('axis', 'Axis', isAxis, { empty: '아래 축 사용' }),
        opt('ax', 'Axis (when no line is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 })] },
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
        opt('ax', 'Direction (when no line or plane is selected)', ['Normal of profile plane', 'X Axis', 'Y Axis', 'Z Axis'], 4)] },
      { label: 'Extrusion Limits', f: [ro('Type', 'Dimension'), num('l1', 'Limit 1 Dimension', 20, { min: -100000, max: 100000 }), num('l2', 'Limit 2 Dimension', 0, { min: -100000, max: 100000 }),
        chk('mirrored', 'Mirrored Extent'), chk('reverse', 'Reverse Direction')] }],
      note: 'Direction 은 선(그 방향)이나 평면(그 법선)을 고르거나, 아래에서 X · Y · Z 축을 고릅니다. 열린 선 하나도 밀 수 있습니다',
      send: v => ({ profile: v.profile.id, dir: v.dir ? planeArg(v.dir) : null, ax: v.ax, l1: v.l1, l2: v.l2, mirrored: v.mirrored, reverse: v.reverse }) },

    gsd_sphere: { title: 'Sphere Surface Definition', cmd: 'GsdSphere', groups: [
      { f: [sel('center', 'Center', isPoint, { empty: '좌표 입력', fill: 'c', nopre: true }), xyz('c', [0, 0, 0]),
        sel('axis', 'Sphere axis', isDir, { empty: 'Default (Z Axis)', nopre: true }),
        num('radius', 'Sphere radius', 20, { min: 0.1, max: 100000 })] },
      { label: 'Sphere Limitations', f: [
        opt('type', 'Limitation', ['Whole Sphere', 'Angles'], 2, { ty: 1 }),
        num('p_min', 'Parallel Start Angle', -45, { min: -90, max: 89.9, u: 'deg', on: [1] }),
        num('p_max', 'Parallel End Angle', 45, { min: -89.9, max: 90, u: 'deg', on: [1] }),
        num('m_min', 'Meridian Start Angle', 0, { min: -360, max: 360, u: 'deg', on: [1] }),
        num('m_max', 'Meridian End Angle', 180, { min: -360, max: 360, u: 'deg', on: [1] })] }],
      send: v => ({ center: v.center ? v.center.id : null, axis: v.axis ? planeArg(v.axis) : null, c: v.c, radius: v.radius, whole: v.type === 0, p_min: v.p_min, p_max: v.p_max, m_min: v.m_min, m_max: v.m_max }),
      from: (r, n, o) => ({ center: r[0], axis: r[1], c: [n[0] || 0, n[1] || 0, n[2] || 0], radius: n[3] || 20, type: o.includes('whole') ? 0 : 1, p_min: n[4] ?? -45, p_max: n[5] ?? 45, m_min: n[6] ?? 0, m_max: n[7] ?? 180 }) },

    gsd_cylinder: { title: 'Cylinder Surface Definition', cmd: 'GsdCylinder', groups: [
      { f: [sel('point', 'Point', isPoint, { empty: '좌표 입력', fill: 'c', nopre: true }), xyz('c', [0, 0, 0]),
        sel('dir', 'Direction', isDir, { empty: '아래 축 사용', nopre: true }),
        opt('ax', 'Direction (when no line or plane is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 })] },
      { label: 'Parameters', f: [
        num('radius', 'Radius', 20, { min: 0.1, max: 100000 }),
        num('height', 'Length 1', 20, { min: 0, max: 100000 }),
        num('l2', 'Length 2', 0, { min: 0, max: 100000 }),
        chk('mirrored', 'Mirrored Extent'),
        chk('reverse', 'Reverse Direction')] }],
      check: v => (v.height + (v.mirrored ? v.height : v.l2) <= 0 ? 'Cylinder: Length 1 + Length 2 합계는 0 보다 커야 합니다' : ''),
      send: v => ({ point: v.point ? v.point.id : null, dir: v.dir ? planeArg(v.dir) : null, ax: v.ax, c: v.c, radius: v.radius, height: v.height, l2: v.l2, mirrored: !!v.mirrored, reverse: !!v.reverse }),
      from: (r, n, o) => ({ point: r[0], dir: r[1], c: [n[0] || 0, n[1] || 0, n[2] || 0], radius: n[3] || 20, height: n[4] ?? 20, l2: n[5] || 0, ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')), mirrored: o.includes('mirrored'), reverse: o.includes('reverse') }) },


    /* ───── 고른 형상으로 만드는 곡면 · 곡선 (엔진 연산 GsdOp, 67번 기획서 B장). 고른 것을 번호로 보내므로 원본을 고치면 따라온다 ───── */
    gsd_revolve: { title: 'Revolution Surface Definition', cmd: 'GsdOp', groups: [
      { f: [sel('profile', 'Profile', isCurve, { need: 'Profile 로 쓸 곡선(Sketch · Line · Spline 등)을 고르세요' }), sel('axis', 'Revolution axis', isAxis, { empty: '아래 축 사용' }),
        opt('ax', 'Axis (when no line is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 })] },
      { label: 'Angular Limits', f: [num('a1', 'Angle 1', 180, { min: 0, max: 360, u: 'deg' }), num('a2', 'Angle 2', 0, { min: 0, max: 360, u: 'deg' })] }],
      send: v => gop('Revolve', [v.profile, v.axis], [v.a1, v.a2], v.axis ? [] : ['axis=' + 'xyz'[v.ax]]),
      from: (r, n, o) => ({ profile: r[0], axis: r[1], a1: n[0], a2: n[1], ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')) }) },

    gsd_offset: { title: 'Offset Surface Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Surface', hasShape, { need: '띄울 Surface 를 고르세요' }), num('offset', 'Offset', 20, { min: -100000, max: 100000 }), chk('reverse', 'Reverse Direction'), chk('both', 'Both sides'),
      chk('', 'Repeat object after OK', { dis: true })] }],
      send: v => gop('Offset', [v.surf], [v.offset], flags(v, 'reverse', 'both')),
      from: (r, n, o) => ({ surf: r[0], offset: n[0], reverse: o.includes('reverse'), both: o.includes('both') }) },

    gsd_multi_sections: { title: 'Multi-Sections Surface Definition', cmd: 'GsdOp', groups: [
      { label: 'Sections', f: [{ t: 'pts', k: 'secs', accept: isCurve, what: '단면 곡선' }, chk('closed', 'Closing')] },
      { label: 'Guides', f: [{ t: 'pts', k: 'guides', accept: isCurve, what: 'Guide 곡선' }] }],
      note: '단면으로 쓸 곡선(Sketch · Spline · Circle 등)을 지나갈 차례대로 2개 이상 고르세요. Guide 는 Guides 목록을 누른 뒤 고릅니다(단면들을 가로지르는 곡선, 없어도 됨). Spine 은 ' + NA,
      check: v => (v.secs.length < 2 ? 'Multi-Sections: 단면을 2개 이상 고르세요' : v.closed && v.guides.length ? 'Multi-Sections: Closing 과 Guide 는 함께 쓸 수 없습니다' : ''),
      send: v => gop('Loft', v.secs.concat(v.guides), [], flags(v, 'closed').concat(v.guides.length ? ['guides=' + v.guides.length] : [])),
      from: (r, n, o) => { const g = Math.min(+optOf(o, 'guides') || 0, r.length); return { secs: r.slice(0, r.length - g), guides: r.slice(r.length - g), closed: o.includes('closed') }; } },

    gsd_join: { title: 'Join Definition', cmd: 'GsdOp', groups: [{ label: 'Elements To Join', f: [
      { t: 'pts', k: 'els', accept: i => i.m || isCurve(i), what: '합칠 형상' }, num('merge', 'Merging distance', 0.001, { min: 0, max: 10 }),
      chk('force', 'Force'), num('limit', 'Upper limit', 0.1, { min: 0, max: 10 }),
      chk('', 'Check tangency', { dis: true }), chk('', 'Check connexity', { dis: true }), chk('', 'Check manifold', { dis: true })] }],
      note: '합칠 서피스를 트리나 화면에서 2개 이상 고르세요 (Ctrl 로 함께 골라 둔 것은 창을 열 때 들어옵니다)',
      check: v => (v.els.length < 2 ? 'Join: 합칠 형상을 2개 이상 고르세요' : ''),
      send: v => gop('Join', v.els, [v.merge, v.limit], flags(v, 'force')),
      from: (r, n, o) => ({ els: r, merge: n[0] ?? 0.001, limit: n[1] ?? 0.1, force: (o || []).includes('force') }) },

    gsd_healing: { title: 'Healing Definition', cmd: 'GsdOp', groups: [{ label: 'Elements To Heal', f: [
      { t: 'pts', k: 'els', accept: i => i.m, what: '고칠 서피스' }, num('merge', 'Merging distance', 0.001, { min: 0, max: 10 }),
      chk('force', 'Force'), num('limit', 'Upper limit', 0.1, { min: 0, max: 10 })] }],
      check: v => (v.els.length < 1 ? 'Healing: 서피스를 고르세요' : ''),
      send: v => gop('Healing', v.els, [v.merge, v.limit], flags(v, 'force')),
      from: (r, n, o) => ({ els: r, merge: n[0] ?? 0.001, limit: n[1] ?? 0.1, force: (o || []).includes('force') }) },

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

    // Sweep Explicit 의 프로파일 따라가기(Profile control): 각도 유지(기본) · 당김 방향(Pulling direction) · 기준 서피스(Reference surface)
    // + Position profile(프로파일 옮기기: 원점 X·Y, 회전각). 엔진 opts: ctrl=pull|surface, position / nums: [Angle, Origin X, Origin Y]
    gsd_sweep: { title: 'Swept Surface Definition', cmd: 'GsdOp', autopv: true,
      // 길(Helix · Spline · Line …)이 Profile 칸에 들어가면 Guide curve 로 옮긴다. 방금 만든 Helix 가 골라진 채로 창을 열어도,
      // 가이드를 먼저 찍어도 원 · 스케치가 Profile 이 된다
      fix: (v, c) => {
        // 스프링(가이드가 Helix): Position profile 을 켜고, 당김 방향을 Helix 의 축으로 (한 번만, 사용자가 바꾼 뒤에는 건드리지 않음)
        if ((v.type || 0) === 0 && v.guide && /^Helix\./.test(v.guide.name) && c.spring !== v.guide.id) {
          c.spring = v.guide.id;
          const df = v.guide.def || {}, aid = (df.v && df.v.axis) || (df.raw && df.raw.refs && df.raw.refs[1]), ax = aid && G.items.find(i => i.id === aid && isDir(i));
          c.setv('position', true); c.setv('ctrl', 1); if (ax) c.put('pull', ax); else c.setv('pax', 2);
          say('Sweep: 스프링 — Position profile 을 켜고 당김 방향을 ' + (ax ? ax.name : 'Z 축') + ' 으로 두었습니다');
        }
        if ((v.type || 0) !== 0 || !v.profile || !isPath(v.profile) || (v.guide && isPath(v.guide))) return;
        const p = v.profile, g = v.guide; c.put('guide', p); if (g) c.put('profile', g); else { c.put('profile', null); c.focusSel('profile'); }
        say('Sweep: ' + p.name + ' 은(는) 길이라 Guide curve 로 넣었습니다' + (g ? ', ' + g.name + ' 은(는) Profile 로' : ' — Profile(원 · 스케치)을 고르세요'));
      },
      groups: [{ f: [
      opt('type', 'Profile type', ['Explicit', 'Line (With draft direction)', 'Circle (Center and radius)'], 3, { ty: 1 }),
      opt('ctrl', 'Profile control', ['Keep angle', 'Pulling direction', 'Reference surface'], 3, { ty: 1, on: [0] }),
      sel('profile', 'Profile', isCurve, { need: 'Profile 곡선을 고르세요', on: [0] }), sel('guide', 'Guide curve', isCurve, { need: 'Guide curve 를 고르세요', on: [0, 1] }),
      sel('pull', 'Pulling direction', isDir, { empty: '아래 축 사용', nopre: true, on: [0], when: v => v.ctrl === 1 }),
      opt('pax', 'Pulling direction (when no line or plane is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2, on: [0], when: v => v.ctrl === 1 }),
      sel('rsurf', 'Reference surface', hasShape, { need: 'Reference surface 를 고르세요', nopre: true, on: [0], when: v => v.ctrl === 2 }),
      num('sangle', 'Angle', 0, { min: -360, max: 360, u: 'deg', on: [0] }),
      sel('spine', 'Spine', isCurve, { empty: 'Default (Guide curve)', nopre: true, on: [0] }),
      sel('secpt', 'Section point', isPoint, { empty: 'Default (프로파일 가운데)', nopre: true, on: [0] }),
      chk('position', 'Position profile', T(0)),
      num('ox', 'Origin X', 0, { min: -100000, max: 100000, on: [0], when: v => v.position }), num('oy', 'Origin Y', 0, { min: -100000, max: 100000, on: [0], when: v => v.position }),
      sel('ddir', 'Draft direction', isDir, { empty: '아래 방향 사용', on: [1], nopre: true }), opt('ax', 'Draft direction (when no line or plane is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2, on: [1] }),
      num('angle', 'Angle', 0, { min: -89, max: 89, u: 'deg', on: [1] }), num('l1', 'Length 1', 20, { min: 0, max: 100000, on: [1] }), num('l2', 'Length 2', 0, { min: 0, max: 100000, on: [1] }),
      sel('center', 'Center curve', isCurve, { need: 'Center curve 를 고르세요', on: [2] }), num('radius', 'Radius', 10, { min: 0.001, max: 100000, on: [2] })] }],
      note: 'Profile control — 각도 유지: 가이드를 따라 프로파일이 처음 각도를 지킵니다. 당김 방향: 프로파일이 늘 그 방향을 기준으로 섭니다. 기준 서피스: 프로파일이 서피스 법선을 따라 돕니다. Angle 은 프로파일을 가이드 둘레로 돌리고, Position profile 은 프로파일을 가이드 시작점 기준으로 옮깁니다',
      send: v => (v.type === 2 ? gop('Sweep', [v.center], [v.radius], ['type=circle'])
        : v.type === 1 ? gop('Sweep', [v.guide, v.ddir], [v.angle, v.l1, v.l2], ['type=line'].concat(v.ddir ? [] : ['axis=' + 'xyz'[v.ax]]))
        : gop('Sweep', [v.profile, v.guide, v.ctrl === 1 ? v.pull : v.ctrl === 2 ? v.rsurf : null, v.spine, v.secpt], [v.sangle, v.position ? v.ox : 0, v.position ? v.oy : 0],
          ['type=explicit'].concat(v.ctrl === 1 ? ['ctrl=pull'].concat(v.pull ? [] : ['axis=' + 'xyz'[v.pax]]) : v.ctrl === 2 ? ['ctrl=surface'] : [], v.position ? ['position'] : []))),
      from: (r, n, o) => (optOf(o, 'type') === 'circle' ? { type: 2, center: r[0], radius: n[0] }
        : optOf(o, 'type') === 'line' ? { type: 1, guide: r[0], ddir: r[1], angle: n[0], l1: n[1], l2: n[2], ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')) }
        : { type: 0, profile: r[0], guide: r[1], ctrl: optOf(o, 'ctrl') === 'pull' ? 1 : optOf(o, 'ctrl') === 'surface' ? 2 : 0, pull: optOf(o, 'ctrl') === 'pull' ? r[2] : null,
          rsurf: optOf(o, 'ctrl') === 'surface' ? r[2] : null, spine: r[3] || null, secpt: r[4] || null, pax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')), sangle: n[0] || 0, ox: n[1] || 0, oy: n[2] || 0, position: (o || []).includes('position') }) },

    gsd_fill: { title: 'Fill Surface Definition', cmd: 'GsdOp', groups: [{ label: 'Boundary', f: [{ t: 'pts', k: 'curves', accept: isCurve, what: '둘레 곡선' },
      num('tol', 'Gap tolerance', 0.001, { min: 0, max: 10 }), chk('force', 'Force')] }],
      note: '닫힌 둘레를 이루는 곡선을 차례대로 고르세요 (닫힌 Sketch 하나도 됩니다). Support · Continuity 는 ' + NA,
      check: v => (v.curves.length < 1 ? 'Fill: 둘레 곡선을 고르세요' : ''),
      send: v => gop('Fill', v.curves, [v.tol], flags(v, 'force')),
      from: (r, n, o) => ({ curves: r, tol: n[0] ?? 0.001, force: (o || []).includes('force') }) },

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
      { label: 'Second Curve', f: [sel('c2', 'Curve', isCurve, { need: 'Second Curve 를 고르세요' }), ro('Continuity', 'Same as First Curve'), num('t2', 'Tension', 1, { u: '', min: 0, max: 100 })] },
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

    /* ───── V52 전면 확장: 와이어프레임 · 서피스 · 곡면 연산 · 형상 변환 32종 ───── */
    gsd_points_rep: { title: 'Points and Planes Repetition', cmd: 'GsdOp', groups: [{ f: [
      sel('curve', 'Curve', isCurve, { need: '점·평면을 반복 배치할 Curve 를 고르세요' }),
      num('count', 'Instance(s)', 5, { min: 1, max: 200, u: '' }),
      chk('endpoints', 'With end points'),
      chk('planes', 'Also create normal planes'),
      chk('individual', 'Create as separate Point / Plane features'),
      chk('reverse', 'Reverse Direction')] }],
      note: '곡선을 따라 등간격으로 점(및 수직 평면)을 만듭니다. 개별 피처 체크 시 트리에 Point.N · Plane.N 이 각각 추가됩니다.',
      send: v => gop('PointsRepetition', [v.curve], [Math.round(v.count)], flags(v, 'endpoints', 'planes', 'individual', 'reverse')),
      from: (r, n, o) => ({ curve: r[0], count: n[0] || 5, endpoints: o.includes('endpoints'), planes: o.includes('planes'), individual: o.includes('individual'), reverse: o.includes('reverse') }) },

    gsd_extremum: { title: 'Extremum Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => i.m || isCurve(i), { need: '극값 점을 찾을 곡선 · 서피스 · 솔리드를 고르세요' }),
      sel('dir', 'Direction', isDir, { empty: '아래 축 사용', nopre: true }),
      opt('ax', 'Direction (when no line or plane is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 }),
      opt('minmax', 'Mode', ['Max', 'Min'], 2)] }],
      send: v => gop('Extremum', [v.elem, v.dir], [], (v.dir ? [] : ['axis=' + 'xyz'[v.ax]]).concat(v.minmax === 1 ? ['min'] : [])),
      from: (r, n, o) => ({ elem: r[0], dir: r[1], ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')), minmax: o.includes('min') ? 1 : 0 }) },

    gsd_polar_extremum: { title: 'Polar Extremum Definition', cmd: 'GsdOp', groups: [{ f: [
      opt('mode', 'Extremum type', ['Min Radius', 'Max Radius', 'Min Angle', 'Max Angle'], 4, { v: 1 }),
      sel('elem', 'Contour', i => isCurve(i) || i.m, { need: '검사할 곡선이나 서피스를 고르세요' }),
      sel('support', 'Support', isPlane, { def: XY, nopre: true }),
      sel('origin', 'Origin', isPoint, { empty: 'Support 평면 원점', nopre: true }),
      sel('dir', 'Reference Direction', isDir, { empty: 'Support 의 가로 축', nopre: true })] }],
      send: v => gop('PolarExtremum', [v.elem, v.support, v.origin, v.dir], [], ['type=' + ['min_r', 'max_r', 'min_a', 'max_a'][v.mode || 0]]),
      from: (r, n, o) => ({ elem: r[0], support: r[1], origin: r[2], dir: r[3], mode: Math.max(0, ['min_r', 'max_r', 'min_a', 'max_a'].indexOf(optOf(o, 'type') || 'max_r')) }) },

    gsd_axis: { title: 'Axis Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => isCurve(i) || i.m, { need: '중심축을 뽑을 원 · 타원 · 장공 · 원통 서피스를 고르세요' }),
      sel('dir', 'Direction', isDir, { empty: '자동 추정 (아래 유형 적용)', nopre: true }),
      opt('mode', 'Axis type', ['Auto (circle / cylinder axis, slot major axis)', 'Major axis', 'Minor axis', 'Normal to circle / curve'], 4)] }],
      send: v => gop('Axis', [v.elem, v.dir], [], ['axis_mode=' + ['auto', 'major', 'minor', 'normal'][v.mode || 0]]),
      from: (r, n, o) => ({ elem: r[0], dir: r[1], mode: Math.max(0, ['auto', 'major', 'minor', 'normal'].indexOf(optOf(o, 'axis_mode') || 'auto')) }) },

    gsd_polyline: { title: 'Polyline Definition', cmd: 'GsdOp', groups: [{ label: 'Points', f: [
      { t: 'pts', k: 'pts', nopre: true },
      num('radius', 'Corner radius', 0, { min: 0, max: 100000 }),
      chk('closed', 'Close Polyline')] }],
      note: '지나갈 점(Point.N 또는 3D 꼭짓점 클릭)을 차례대로 2개 이상 고르세요. Corner radius 를 주면 꺾이는 모서리가 둥글어집니다.',
      check: v => (v.pts.length < 2 ? 'Polyline: 점을 2개 이상 고르세요' : ''),
      send: v => gop('Polyline', v.pts, [v.radius], flags(v, 'closed')),
      from: (r, n, o) => ({ pts: r, radius: n[0] || 0, closed: o.includes('closed') }) },

    gsd_planes_between: { title: 'Planes Between Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('p1', 'Plane 1', isPlane, { need: '첫째 기준 평면(Plane 1)을 고르세요' }),
      sel('p2', 'Plane 2', isPlane, { need: '둘째 기준 평면(Plane 2)을 고르세요', nopre: true }),
      num('count', 'Instances', 3, { min: 1, max: 100, u: '' })] }],
      note: '두 평면 사이에 등간격으로 평면들을 만듭니다. 만들어진 각 평면은 스케치 평면으로도 바로 쓸 수 있습니다.',
      send: v => gop('PlanesBetween', [v.p1, v.p2], [Math.round(v.count)], []),
      from: (r, n) => ({ p1: r[0], p2: r[1], count: n[0] || 3 }) },

    gsd_combine: { title: 'Combine Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('c1', 'Curve 1', isCurve, { need: 'Curve 1 을 고르세요' }),
      sel('c2', 'Curve 2', isCurve, { need: 'Curve 2 를 고르세요' }),
      sel('d1', 'Direction 1', isDir, { empty: 'Curve 1 평면의 법선 (Normal)', nopre: true }),
      sel('d2', 'Direction 2', isDir, { empty: 'Curve 2 평면의 법선 (Normal)', nopre: true }),
      chk('all', 'All solutions')] }],
      note: '두 평면 곡선을 각자의 법선(또는 지정 방향)으로 밀었을 때 만나는 3D 결합 곡선을 구합니다.',
      send: v => gop('Combine', [v.c1, v.c2, v.d1, v.d2], [], flags(v, 'all')),
      from: (r, n, o) => ({ c1: r[0], c2: r[1], d1: r[2], d2: r[3], all: o.includes('all') }) },

    gsd_reflect_line: { title: 'Reflect Line Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Support', hasShape, { need: '반사선을 뽑을 서피스를 고르세요' }),
      sel('dir', 'Direction', isDir, { empty: '아래 축 사용', nopre: true }),
      opt('ax', 'Direction (when no line or plane is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 }),
      num('angle', 'Angle', 90, { min: 0, max: 180, u: 'deg' })] }],
      note: '서피스 법선과 방향이 지정 각도(90° = 실루엣 파팅 라인)를 이루는 윤곽 곡선을 뽑습니다.',
      send: v => gop('ReflectLine', [v.surf, v.dir], [v.angle], v.dir ? [] : ['axis=' + 'xyz'[v.ax]]),
      from: (r, n, o) => ({ surf: r[0], dir: r[1], angle: n[0] ?? 90, ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')) }) },

    gsd_parallel_curve: { title: 'Parallel Curve Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('curve', 'Curve', isCurve, { need: '평행 오프셋할 Curve 를 고르세요' }),
      sel('support', 'Support', isSurf, { def: XY, nopre: true }),
      num('dist', 'Constant', 5, { min: -100000, max: 100000 }),
      chk('reverse', 'Reverse Direction'),
      chk('both', 'Both sides')] }],
      send: v => gop('ParallelCurve', [v.curve, v.support], [v.dist], flags(v, 'reverse', 'both')),
      from: (r, n, o) => ({ curve: r[0], support: r[1], dist: n[0] ?? 5, reverse: o.includes('reverse'), both: o.includes('both') }) },

    gsd_curve_offset_3d: { title: '3D Curve Offset Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('curve', 'Curve', isCurve, { need: '3D 오프셋할 Curve 를 고르세요' }),
      sel('dir', 'Pulling direction', isDir, { empty: '아래 방향 사용', nopre: true }),
      opt('ax', 'Pulling direction (when none selected)', ['자동 (곡선 주평면 법선)', 'X Axis', 'Y Axis', 'Z Axis'], 4),
      num('dist', 'Offset', 5, { min: -100000, max: 100000 }),
      num('corner', 'Corner radius', 1, { min: 0, max: 10000 }),
      chk('reverse', 'Reverse Direction')] }],
      send: v => gop('CurveOffset3D', [v.curve, v.dir], [v.dist, v.corner], flags(v, 'reverse').concat(!v.dir && v.ax > 0 ? ['axis=' + 'xyz'[v.ax - 1]] : [])),
      from: (r, n, o) => ({ curve: r[0], dir: r[1], dist: n[0] ?? 5, corner: n[1] || 0, ax: optOf(o, 'axis') ? 'xyz'.indexOf(optOf(o, 'axis')) + 1 : 0, reverse: o.includes('reverse') }) },

    gsd_conic: { title: 'Conic Definition', cmd: 'GsdOp', groups: [
      { label: 'Boundary & Tangents', f: [
        sel('p1', 'Start Point', isPoint, { need: 'Start Point 를 고르세요' }),
        sel('p2', 'End Point', isPoint, { need: 'End Point 를 고르세요' }),
        sel('ctrl', 'Passing / Tangent Intersection Point', isPoint, { empty: '양 끝 접선 교점 사용', nopre: true }),
        sel('t1', 'Start Tangent (line)', isDir, { empty: '미지정', nopre: true }),
        sel('t2', 'End Tangent (line)', isDir, { empty: '미지정', nopre: true })] },
      { label: 'Parameter', f: [
        num('rho', 'Parameter (0.5 parabola, <0.5 ellipse, >0.5 hyperbola)', 0.5, { min: 0.05, max: 0.95, u: '' }),
        chk('passing', 'Passing point')] }],
      check: v => (!v.ctrl && (!v.t1 || !v.t2) ? 'Conic: 기준 점(Passing Point)을 고르거나 시작·끝 접선 방향을 모두 고르세요' : ''),
      send: v => gop('Conic', [v.p1, v.p2, v.ctrl, v.t1, v.t2], [v.rho], flags(v, 'passing')),
      from: (r, n, o) => ({ p1: r[0], p2: r[1], ctrl: r[2], t1: r[3], t2: r[4], rho: n[0] ?? 0.5, passing: o.includes('passing') }) },

    gsd_spine: { title: 'Spine Curve Definition', cmd: 'GsdOp', groups: [{ label: 'Planes / Sections', f: [
      { t: 'pts', k: 'els', accept: i => isPlane(i) || isCurve(i), what: '평면 또는 단면 곡선' }] }],
      note: '차례대로 놓인 평면들이나 단면 곡선들을 2개 이상 고르면 그 중심을 부드럽게 꿰뚫는 스파인 곡선을 만듭니다.',
      check: v => (v.els.length < 2 ? 'Spine: 평면이나 단면 곡선을 2개 이상 고르세요' : ''),
      send: v => gop('Spine', v.els, [], []),
      from: r => ({ els: r }) },

    gsd_isoparam: { title: 'Isoparametric Curve Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Surface', hasShape, { need: '등매개변수 곡선을 뽑을 서피스를 고르세요' }),
      sel('pt', 'Point (passes through it if selected)', isPoint, { empty: '아래 비율(Parameter) 위치 사용', nopre: true }),
      num('ratio', 'Parameter (0 to 1)', 0.5, { min: 0.02, max: 0.98, u: '' }),
      chk('swap', 'Swap U / V Direction')] }],
      send: v => gop('IsoCurve', [v.surf, v.pt], [v.ratio], flags(v, 'swap')),
      from: (r, n, o) => ({ surf: r[0], pt: r[1], ratio: n[0] ?? 0.5, swap: o.includes('swap') }) },

    gsd_var_offset: { title: 'Variable Offset Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Base Surface', hasShape, { need: '가변 오프셋할 서피스를 고르세요' }),
      sel('dir', 'Variation Direction', isDir, { empty: '서피스 주축 자동', nopre: true }),
      num('d0', 'Start Offset', 3, { min: -10000, max: 10000 }),
      num('d1', 'End Offset', 12, { min: -10000, max: 10000 }),
      chk('reverse', 'Reverse Direction')] }],
      send: v => gop('VariableOffset', [v.surf, v.dir], [v.d0, v.d1], flags(v, 'reverse')),
      from: (r, n, o) => ({ surf: r[0], dir: r[1], d0: n[0] ?? 3, d1: n[1] ?? 12, reverse: o.includes('reverse') }) },

    gsd_rough_offset: { title: 'Rough Offset Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Surface', hasShape, { need: '러프 오프셋할 서피스를 고르세요' }),
      num('dist', 'Offset', 5, { min: -10000, max: 10000 }),
      num('dev', 'Deviation', 0.5, { min: 0.01, max: 1000 }),
      chk('reverse', 'Reverse Direction')] }],
      send: v => gop('RoughOffset', [v.surf], [v.dist, v.dev], flags(v, 'reverse')),
      from: (r, n, o) => ({ surf: r[0], dist: n[0] ?? 5, dev: n[1] ?? 0.5, reverse: o.includes('reverse') }) },

    gsd_adaptive_sweep: { title: 'Adaptive Sweep Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('profile', 'Profile', isCurve, { need: 'Profile 곡선을 고르세요' }),
      sel('guide', 'Guide curve', isCurve, { need: 'Guide curve 를 고르세요' }),
      num('s0', 'Start Scale', 1.0, { min: 0.01, max: 100, u: '배' }),
      num('s1', 'End Scale', 0.5, { min: 0.01, max: 100, u: '배' }),
      num('twist', 'Twist Angle', 0, { min: -1440, max: 1440, u: 'deg' })] }],
      send: v => gop('AdaptiveSweep', [v.profile, v.guide], [v.s0, v.s1, v.twist], []),
      from: (r, n) => ({ profile: r[0], guide: r[1], s0: n[0] ?? 1, s1: n[1] ?? 0.5, twist: n[2] || 0 }) },

    gsd_curve_smooth: { title: 'Curve Smooth Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('curve', 'Curve to smooth', isCurve, { need: '매끄럽게 다듬을 곡선을 고르세요' }),
      num('dev', 'Maximum deviation', 0.5, { min: 0.001, max: 1000 }),
      num('iters', 'Smoothing passes', 8, { min: 1, max: 40, u: '회' })] }],
      send: v => gop('CurveSmooth', [v.curve], [v.dev, Math.round(v.iters)], []),
      from: (r, n) => ({ curve: r[0], dev: n[0] ?? 0.5, iters: n[1] || 8 }) },

    gsd_untrim: { title: 'Untrim Surface Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('surf', 'Surface to untrim', hasShape, { need: '트림을 해제할 서피스를 고르세요' })] }],
      note: 'Split · Trim 으로 잘린 서피스면 원본 부모 서피스를 복원하고, 일반 곡면이면 온전한 사각 패치로 복원합니다.',
      send: v => gop('Untrim', [v.surf], [], []),
      from: r => ({ surf: r[0] }) },

    gsd_disassemble: { title: 'Disassemble Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => i.m || isCurve(i), { need: '분해할 결합 서피스나 복합 곡선을 고르세요' }),
      opt('mode', 'Disassemble mode', ['All cells', 'Domains only'], 2)] }],
      note: '합쳐진 서피스나 여러 가닥의 곡선을 연결된 조각마다 독립된 피처로 분해합니다.',
      send: v => gop('Disassemble', [v.elem], [], ['mode=' + (v.mode ? 'domains' : 'all')]),
      from: (r, n, o) => ({ elem: r[0], mode: optOf(o, 'mode') === 'domains' ? 1 : 0 }) },

    gsd_extract: { title: 'Extract Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element to extract', i => i.m || isCurve(i), { need: '추출할 서피스 면이나 곡선을 고르세요' }),
      opt('prop', 'Propagation type', ['No propagation', 'Tangent continuity', 'Point continuity'], 3, { v: 1 }),
      chk('complementary', 'Complementary mode')] }],
      send: v => gop('MultipleExtract', [v.elem], [], ['prop=' + ['none', 'tangent', 'point'][v.prop || 0]].concat(flags(v, 'complementary'))),
      from: (r, n, o) => ({ elem: r[0], prop: Math.max(0, ['none', 'tangent', 'point'].indexOf(optOf(o, 'prop') || 'tangent')), complementary: o.includes('complementary') }) },

    gsd_multi_extract: { title: 'Multiple Extract Definition', cmd: 'GsdOp', groups: [{ label: 'Elements to extract', f: [
      { t: 'pts', k: 'els', accept: i => i.m || isCurve(i), what: '추출할 서피스 · 곡선' },
      opt('prop', 'Propagation type', ['No propagation', 'Tangent continuity', 'Point continuity'], 3, { v: 1 }),
      chk('complementary', 'Complementary mode')] }],
      check: v => (v.els.length < 1 ? 'Multiple Extract: 추출할 형상을 1개 이상 고르세요' : ''),
      send: v => gop('MultipleExtract', v.els, [], ['prop=' + ['none', 'tangent', 'point'][v.prop || 0]].concat(flags(v, 'complementary'))),
      from: (r, n, o) => ({ els: r, prop: Math.max(0, ['none', 'tangent', 'point'].indexOf(optOf(o, 'prop') || 'tangent')), complementary: o.includes('complementary') }) },

    gsd_shape_fillet: { title: 'Shape Fillet Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Support 1', hasShape, { need: 'Support 1 서피스를 고르세요' }),
      sel('s2', 'Support 2', hasShape, { need: 'Support 2 서피스를 고르세요' }),
      num('r', 'Radius', 5, { min: 0.1, max: 10000 }),
      chk('flip1', 'Reverse Support 1 orientation'),
      chk('flip2', 'Reverse Support 2 orientation'),
      chk('notrim', '지지 서피스 트림 안 함 (필렛 리본만 생성)')] }],
      send: v => gop('ShapeFillet', [v.s1, v.s2], [v.r], ['mode=shape'].concat(flags(v, 'flip1', 'flip2', 'notrim'))),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], r: n[0] ?? 5, flip1: o.includes('flip1'), flip2: o.includes('flip2'), notrim: o.includes('notrim') }) },

    gsd_edge_fillet: { title: 'Edge Fillet Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Object to fillet', hasShape, { need: '필렛할 서피스를 고르세요' }),
      sel('s2', 'Second Support (between two surfaces)', hasShape, { empty: '단일 절곡 서피스 내부 모서리', nopre: true }),
      num('r', 'Radius', 5, { min: 0.1, max: 10000 }),
      chk('notrim', '원본 트림 안 함 (필렛 면만 생성)')] }],
      send: v => gop('ShapeFillet', [v.s1, v.s2], [v.r], ['mode=edge'].concat(flags(v, 'notrim'))),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], r: n[0] ?? 5, notrim: o.includes('notrim') }) },

    gsd_var_fillet: { title: 'Variable Radius Fillet Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Support 1 / Surface', hasShape, { need: '필렛할 서피스를 고르세요' }),
      sel('s2', 'Support 2 (optional)', hasShape, { empty: '단일 절곡 서피스 내부 모서리', nopre: true }),
      num('r0', 'Start Radius', 3, { min: 0.1, max: 10000 }),
      num('r1', 'End Radius', 8, { min: 0.1, max: 10000 }),
      chk('notrim', '원본 트림 안 함')] }],
      send: v => gop('ShapeFillet', [v.s1, v.s2], [v.r0, v.r1], ['mode=variable'].concat(flags(v, 'notrim'))),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], r0: n[0] ?? 3, r1: n[1] ?? 8, notrim: o.includes('notrim') }) },

    gsd_chordal_fillet: { title: 'Chordal Fillet Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Support 1 / Surface', hasShape, { need: '필렛할 서피스를 고르세요' }),
      sel('s2', 'Support 2 (optional)', hasShape, { empty: '단일 절곡 서피스 내부 모서리', nopre: true }),
      num('chord', 'Chordal Length', 6, { min: 0.1, max: 10000 }),
      chk('notrim', '원본 트림 안 함')] }],
      send: v => gop('ShapeFillet', [v.s1, v.s2], [v.chord], ['mode=chordal'].concat(flags(v, 'notrim'))),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], chord: n[0] ?? 6, notrim: o.includes('notrim') }) },

    gsd_face_fillet: { title: 'Face-Face Fillet Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Face / Surface 1', hasShape, { need: '첫째 서피스 면을 고르세요' }),
      sel('s2', 'Face / Surface 2', hasShape, { need: '둘째 서피스 면을 고르세요' }),
      num('r', 'Radius', 5, { min: 0.1, max: 10000 }),
      chk('flip1', 'Reverse Face 1 normal'),
      chk('flip2', 'Reverse Face 2 normal'),
      chk('notrim', '원본 트림 안 함')] }],
      send: v => gop('ShapeFillet', [v.s1, v.s2], [v.r], ['mode=faceface'].concat(flags(v, 'flip1', 'flip2', 'notrim'))),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], r: n[0] ?? 5, flip1: o.includes('flip1'), flip2: o.includes('flip2'), notrim: o.includes('notrim') }) },

    gsd_tritangent_fillet: { title: 'Tritangent Fillet Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('s1', 'Support 1', hasShape, { need: 'Support 1 서피스를 고르세요' }),
      sel('s2', 'Support 2', hasShape, { need: 'Support 2 서피스를 고르세요' }),
      sel('s3', 'Support to remove', hasShape, { need: '제거하며 접할 세 번째 서피스를 고르세요' }),
      chk('flip1', 'Reverse Support 1 normal'),
      chk('flip2', 'Reverse Support 2 normal'),
      chk('notrim', '원본 트림 안 함')] }],
      send: v => gop('ShapeFillet', [v.s1, v.s2, v.s3], [], ['mode=tritangent'].concat(flags(v, 'flip1', 'flip2', 'notrim'))),
      from: (r, n, o) => ({ s1: r[0], s2: r[1], s3: r[2], flip1: o.includes('flip1'), flip2: o.includes('flip2'), notrim: o.includes('notrim') }) },

    gsd_translate: { title: 'Translate Definition', cmd: 'GsdOp', groups: [{ f: [
      opt('type', 'Vector Definition', ['Direction, distance', 'Point to point', 'Coordinates'], 3, { ty: 1 }),
      sel('elem', 'Element', i => i.t !== 'set' && i.t !== 'other', { need: '이동할 형상을 고르세요' }),
      sel('dir', 'Direction', isDir, { empty: '아래 축 사용', nopre: true, on: [0] }),
      opt('ax', 'Direction (when none selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 0, on: [0] }),
      num('dist', 'Distance', 30, { min: -100000, max: 100000, on: [0] }),
      chk('reverse', 'Reverse Direction', T(0)),
      sel('p1', 'Start point', isPoint, { need: 'Start point 를 고르세요', nopre: true, on: [1] }),
      sel('p2', 'End point', isPoint, { need: 'End point 를 고르세요', nopre: true, on: [1] }),
      num('dx', 'Distance X', 20, T(2)), num('dy', 'Distance Y', 0, T(2)), num('dz', 'Distance Z', 0, T(2))] }],
      send: v => (v.type === 1 ? gop('TransformGsd', [v.elem, v.p1, v.p2], [], ['mode=translate', 'sub=ptpt'])
        : v.type === 2 ? gop('TransformGsd', [v.elem], [v.dx, v.dy, v.dz], ['mode=translate', 'sub=coords'])
        : gop('TransformGsd', [v.elem, v.dir], [v.dist], ['mode=translate', 'sub=dir'].concat(v.dir ? [] : ['axis=' + 'xyz'[v.ax]]).concat(flags(v, 'reverse')))),
      from: (r, n, o) => (optOf(o, 'sub') === 'ptpt' ? { type: 1, elem: r[0], p1: r[1], p2: r[2] }
        : optOf(o, 'sub') === 'coords' ? { type: 2, elem: r[0], dx: n[0] || 0, dy: n[1] || 0, dz: n[2] || 0 }
        : { type: 0, elem: r[0], dir: r[1], dist: n[0] ?? 30, ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'x')), reverse: o.includes('reverse') }) },

    gsd_rotate: { title: 'Rotate Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => i.t !== 'set' && i.t !== 'other', { need: '회전할 형상을 고르세요' }),
      sel('axis', 'Axis', isAxis, { empty: '아래 축 사용', nopre: true }),
      opt('ax', 'Axis (when no line is selected)', ['X Axis', 'Y Axis', 'Z Axis'], 3, { v: 2 }),
      num('angle', 'Angle', 45, { min: -3600, max: 3600, u: 'deg' }),
      chk('reverse', 'Reverse Direction')] }],
      send: v => gop('TransformGsd', [v.elem, v.axis], [v.angle], ['mode=rotate'].concat(v.axis ? [] : ['axis=' + 'xyz'[v.ax]]).concat(flags(v, 'reverse'))),
      from: (r, n, o) => ({ elem: r[0], axis: r[1], angle: n[0] ?? 45, ax: Math.max(0, 'xyz'.indexOf(optOf(o, 'axis') || 'z')), reverse: o.includes('reverse') }) },

    gsd_symmetry: { title: 'Symmetry Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => i.t !== 'set' && i.t !== 'other', { need: '대칭 변환할 형상을 고르세요' }),
      sel('ref', 'Reference', i => isPlane(i) || isLine(i) || isPoint(i), { def: XY, nopre: true })] }],
      note: '대칭 기준(Reference)으로 점(점대칭), 직선(선대칭), 평면(거울 면대칭)을 모두 고를 수 있습니다.',
      send: v => gop('TransformGsd', [v.elem, v.ref], [], ['mode=symmetry']),
      from: r => ({ elem: r[0], ref: r[1] }) },

    gsd_scaling: { title: 'Scaling Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => i.t !== 'set' && i.t !== 'other', { need: '스케일 변환할 형상을 고르세요' }),
      sel('ref', 'Reference', i => isPoint(i) || isPlane(i), { empty: '원점 (0, 0, 0)', nopre: true }),
      num('ratio', 'Ratio', 1.5, { min: -1000, max: 1000, u: '배' })] }],
      check: v => (Math.abs(v.ratio) < 1e-4 ? 'Scaling: Ratio 는 0 이 될 수 없습니다' : ''),
      send: v => gop('TransformGsd', [v.elem, v.ref], [v.ratio], ['mode=scale']),
      from: (r, n) => ({ elem: r[0], ref: r[1], ratio: n[0] ?? 1.5 }) },

    gsd_affinity: { title: 'Affinity Definition', cmd: 'GsdOp', groups: [
      { label: 'Element & Axis System', f: [
        sel('elem', 'Element', i => i.t !== 'set' && i.t !== 'other', { need: '어피니티 변환할 형상을 고르세요' }),
        sel('origin', 'Origin', isPoint, { empty: '원점 (0, 0, 0)', nopre: true }),
        sel('axsys', 'Axis System', i => i.t === 'axis', { empty: '기본 절대 좌표계 (XYZ)', nopre: true })] },
      { label: 'Ratios', f: [
        num('rx', 'X Ratio', 2.0, { min: -1000, max: 1000, u: '배' }),
        num('ry', 'Y Ratio', 1.0, { min: -1000, max: 1000, u: '배' }),
        num('rz', 'Z Ratio', 1.0, { min: -1000, max: 1000, u: '배' })] }],
      send: v => gop('TransformGsd', [v.elem, v.origin, v.axsys], [v.rx, v.ry, v.rz], ['mode=affinity']),
      from: (r, n) => ({ elem: r[0], origin: r[1], axsys: r[2], rx: n[0] ?? 2, ry: n[1] ?? 1, rz: n[2] ?? 1 }) },

    gsd_axis_to_axis: { title: 'Axis To Axis Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('elem', 'Element', i => i.t !== 'set' && i.t !== 'other', { need: '변환할 형상을 고르세요' }),
      sel('src', 'Reference Axis', i => i.t === 'axis', { empty: '기본 절대 좌표계 (XYZ)', nopre: true }),
      sel('dst', 'Target Axis', i => i.t === 'axis', { need: '목표 좌표계(Axis System.N)를 고르세요', nopre: true })] }],
      note: '기준 좌표계에서 목표 좌표계로 형상의 자리와 방향을 옮깁니다. Insert > Axis System 으로 좌표계를 먼저 만들 수 있습니다.',
      send: v => gop('TransformGsd', [v.elem, v.src, v.dst], [], ['mode=axistoaxis']),
      from: r => ({ elem: r[0], src: r[1], dst: r[2] }) },

    gsd_near: { title: 'Near / Far Definition', cmd: 'GsdOp', groups: [{ f: [
      opt('mode', 'Selection mode', ['Near', 'Far'], 2),
      sel('elem', 'Multiple element', i => i.m || isCurve(i), { need: '여러 조각을 가진 곡선 · 서피스를 고르세요' }),
      sel('ref', 'Reference element', i => i.t !== 'set' && i.t !== 'other', { need: '거리 기준이 될 점 · 곡선 · 서피스를 고르세요', nopre: true })] }],
      send: v => gop('Near', [v.elem, v.ref], [], v.mode === 1 ? ['far'] : []),
      from: (r, n, o) => ({ elem: r[0], ref: r[1], mode: o.includes('far') ? 1 : 0 }) },

    gsd_axis_system: { title: 'Axis System Definition', cmd: 'GsdOp', groups: [{ f: [
      sel('orig', 'Origin', isPoint, { empty: '좌표 직접 입력', fill: 'c', nopre: true }),
      xyz('c', [0, 0, 0]),
      sel('xdir', 'X Axis', isDir, { empty: '기본 X 축 (1, 0, 0)', nopre: true }),
      chk('rev_x', 'Reverse X'),
      sel('ydir', 'Y Axis', isDir, { empty: '기본 Y 축 (0, 1, 0)', nopre: true }),
      chk('rev_y', 'Reverse Y'),
      chk('rev_z', 'Reverse Z')] }],
      send: v => gop('AxisSystem', [v.orig, v.xdir, v.ydir], [v.c[0], v.c[1], v.c[2], 1, 0, 0, 0, 1, 0], flags(v, 'rev_x', 'rev_y', 'rev_z')),
      from: (r, n, o) => ({ orig: r[0], xdir: r[1], ydir: r[2], c: [n[0] || 0, n[1] || 0, n[2] || 0], rev_x: o.includes('rev_x'), rev_y: o.includes('rev_y'), rev_z: o.includes('rev_z') }) },
  };
  /* 대화상자 자료(dialogs.json)의 창 번호 → 위의 창 */
  const FROM_CAT = { gsd_point: 'gsd_point', gsd_line: 'gsd_line', gsd_plane: 'gsd_plane', gsd_extrude: 'gsd_extrude', gsd_revolve: 'gsd_revolve', gsd_offset: 'gsd_offset',
    gsd_multi_sections: 'gsd_multi_sections', gsd_join: 'gsd_join', gsd_split_trim: 'gsd_split', gsd_extrapolate: 'gsd_extrapolate', gsd_spline: 'gsd_spline',
    gsd_projection: 'gsd_projection', gsd_intersection: 'gsd_intersection', gsd_sweep: 'gsd_sweep', gsd_fill: 'gsd_fill', gsd_boundary: 'gsd_boundary' };
  /* 창 모양만 있고 엔진에 없는 것 */
  const TODO_DLG = [];
  const TODO_ICON = {};

  /* ───── 창 위에 창: 칸에서 오른쪽 버튼 → Create Point · Line · Plane … (CATIA 처럼 만들고 그 칸에 넣기) ─────
     SW.stackCreate(kind, { hold, accept, done, cancel }) — 다른 작업대 창도 쓸 수 있다
       kind  : 'point' | 'line' | 'plane' | 'spline' | 'polyline' | 'circle' | 'helix' (또는 gsd_… 창 이름)
       hold  : 잠시 숨길 부모 창(.dlg). 없으면 지금 열린 창
       accept: 새로 생긴 것 중 받을 종류 (item => bool). done(item) 으로 돌려준다. 취소·실패면 cancel()
     만드는 창 안에서도 또 오른쪽 버튼으로 겹쳐 만들 수 있다 (점 → 선 → 원래 창) */
  const NEST = [];
  const KIND_ID = { point: 'gsd_point', line: 'gsd_line', plane: 'gsd_plane', spline: 'gsd_spline', polyline: 'gsd_polyline', circle: 'gsd_circle_3d', helix: 'gsd_helix', axis: 'gsd_axis' };
  const unnest = (n, it) => {
    const k = NEST.indexOf(n); if (k < 0) return; NEST.splice(k, 1); clearTimeout(n.tm);
    if (n.hold.isConnected) { n.hold.classList.replace('dlg-held', 'dlg'); n.hold.style.display = ''; }
    if (n.c && n.hold.isConnected) { CUR = n.c; if (it) { CUR.last = it.id; CUR.seen.add(it.id); } }
    if (it) { if (n.done) n.done(it); say(it.name + ' 을(를) 만들어 칸에 넣었습니다'); } else if (n.cancel) n.cancel();
  };
  const stackCreate = (kind, o) => {
    o = o || {}; const id = KIND_ID[kind] || kind;
    if (!SPEC[id]) return false;
    if (!G) { say('GSD 명령은 Part 문서에서 씁니다'); return false; }
    const hold = o.hold || (CUR && CUR.el) || document.querySelector('.dlg');
    if (!hold) return false;
    const n = { hold, c: CUR && CUR.el === hold ? CUR : null, accept: o.accept, done: o.done, cancel: o.cancel, before: new Set(G.items.map(i => i.id)) };
    hold.classList.replace('dlg', 'dlg-held'); hold.style.display = 'none';
    NEST.push(n); CUR = null; pvOff(); open(id, null, n);
    return true;
  };
  if (SW && !SW.stackCreate) SW.stackCreate = stackCreate;
  window.gsdStackCreate = stackCreate;
  // 칸이 받는 종류에 맞춰 오른쪽 버튼 메뉴를 띄운다
  const ctxCreate = (e, accept, done) => {
    document.querySelectorAll('.gctx').forEach(m => m.remove());
    const can = t => { try { return !!accept({ t, m: t !== 'point' && t !== 'line' && t !== 'curve' }); } catch (_) { return false; } };
    const L = [];
    if (can('point')) L.push(['Create Point', 'point']);
    if (can('line')) L.push(['Create Line', 'line']);
    if (can('plane')) L.push(['Create Plane', 'plane']);
    if (can('curve')) L.push(['Create Spline', 'spline'], ['Create Polyline', 'polyline'], ['Create Circle', 'circle'], ['Create Helix', 'helix']);
    if (can('plane') && G) [['X Axis', 'yz'], ['Y Axis', 'zx'], ['Z Axis', 'xy']].forEach(([l, k]) => { const it = G.items.find(i => i.name === k + ' plane'); if (it) L.push([l + ' (' + k + ' plane 법선)', null, it]); });
    if (!L.length) return say('이 칸에 바로 만들어 넣을 수 있는 것이 없습니다. 트리나 화면에서 고르세요');
    const m = el('div', 'gctx'); m.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:9999;background:var(--panel,#fff);border:1px solid #8aa0c0;box-shadow:0 3px 10px rgba(0,0,0,.25);padding:3px 0;font-size:12px;min-width:170px`;
    L.forEach(([l, kind, it]) => {
      const b = el('div', 'gctx-i', esc(l)); b.dataset.en = l; b.style.cssText = 'padding:4px 14px;cursor:pointer;white-space:nowrap';
      b.onmouseenter = () => { b.style.background = 'rgba(80,130,220,.18)'; }; b.onmouseleave = () => { b.style.background = ''; };
      b.onclick = ev => { ev.stopPropagation(); m.remove(); if (it) done(it); else stackCreate(kind, { accept, done }); };
      m.append(b);
    });
    document.body.append(m);
    const off = ev => { if (!m.contains(ev.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  };

  /* ───── 창 그리기 ───── */
  const val = x => (typeof x === 'function' ? x() : x);
  function open(id, ed, nest) {                        // ed = 고칠 형상(트리에서 두 번 누름). 없으면 새로 만들기
    pvOff();
    const sp = SPEC[id], raw = ed && ed.def && ed.def.raw, D = (raw && sp.from ? sp.from(raw.refs, (raw.nums || []).map(x => typeof x === 'number' ? +x.toPrecision(7) : x), raw.opts) : ed && ed.def && ed.def.v) || {};
    const dv = f => (f.k in D ? D[f.k] : val(f.v));
    if (!G) return say('GSD 명령은 Part 문서에서 씁니다. File > New 로 Part 를 만들거나 Part 탭을 고르세요');
    const d = win(sp.title), body = el('div', 'db'), v = {}, sels = [], inp = {};
    // 창이 어떤 길로 닫히든(×, Esc, 다른 창이 열림) 미리보기 잔상을 지운다
    if (d.parentNode) { const mo = new MutationObserver(() => { if (!d.isConnected) { mo.disconnect(); if (!CUR || CUR.el === d) { pvOff(); if (CUR) CUR = null; } if (nest && !nest.waiting && NEST.includes(nest)) unnest(nest, null); } }); mo.observe(d.parentNode, { childList: true }); }
    const HAS_WHEN = sp.groups.some(g => g.f.some(f => f.when));
    const rows = [], shown = f => (!f.on || f.on.includes(v.type || 0)) && (!f.when || f.when(v));
    const c = { el: d, v, title: sp.title, last: ed ? ed.id : G.sel ? G.sel.id : null, act: null };
    let pre = ed || nest ? null : G.sel;                              // 창을 열기 전에 골라 둔 것 (맞는 첫 칸에 넣는다)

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
          inp[f.k].oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); setAct(f); ctxCreate(e, f.accept, it => { c.put(f.k, it); c.autoPv(); }); };
          let it = null;
          if (!shown(f)) it = f.def ? f.def() || null : null;
          else if (ed) it = typeof D[f.k] === 'string' ? { key: D[f.k], name: D[f.k] + ' plane' } : D[f.k] != null ? G.items.find(i => i.id === D[f.k]) || null : null;
          else if (pre && !f.nopre && f.accept(pre)) { it = pre; pre = null; } else if (f.def) it = f.def() || null;
          setSel(f, it);
        } else if (f.t === 'chk') {
          row = el('label', 'ck' + (f.dis ? ' dis' : ''), `<input type="checkbox" ${f.dis ? 'disabled title="' + NA + '"' : ''}>${esc(f.l)}`);
          if (!f.dis) { const n = row.querySelector('input'); inp[f.k] = n; v[f.k] = n.checked = !!D[f.k]; n.onchange = e => { v[f.k] = e.target.checked; if (HAS_WHEN) vis(); }; }
        } else if (f.t === 'opt') {
          row = el('div', 'f', `<label>${esc(f.l)}</label><select>${f.o.map((o, i) => `<option value="${i}" ${(Array.isArray(f.n) ? !f.n.includes(i) : i >= f.n) ? 'disabled' : ''}>${esc(o)}${(Array.isArray(f.n) ? !f.n.includes(i) : i >= f.n) ? ' — 준비 중' : ''}</option>`).join('')}</select>`);
          const n = row.querySelector('select'); inp[f.k] = n; v[f.k] = f.k in D ? +D[f.k] || 0 : f.v || 0; n.value = v[f.k]; n.onchange = e => { v[f.k] = +e.target.value; if (f.ty) vis(); };
        } else if (f.t === 'ro') {
          row = el('div', 'f', `<label>${esc(f.l)}</label><input type="text" readonly value="${esc(val(f.v))}">`);
        } else if (f.t === 'pts') {
          const box = el('div', 'glist'); v[f.k] = []; let cur = -1;
          if (f.tan && !v._tans) v._tans = {};
          const tanPanel = f.tan ? el('div', '', '') : null;
          const tanOf = id => {
            if (!v._tans[id]) v._tans[id] = { dir: null, tension: 1.0, dx: 0, dy: 0, dz: 0, rev: false };
            return v._tans[id];
          };
          const drawTan = () => {
            if (!tanPanel) return;
            tanPanel.innerHTML = '';
            if (cur < 0 || cur >= v[f.k].length) {
              tanPanel.innerHTML = '<div class="gnote" style="margin:4px 0 2px">점별 접선 설정: 위 목록에서 점을 누르면 그 점의 접선 방향·장력(Tension)을 조절합니다</div>';
              return;
            }
            const pt = v[f.k][cur], tn = tanOf(pt.id);
            const sub = el('fieldset', '', `<legend>점별 접선 설정 — ${esc(pt.name)}</legend>`);
            sub.style.marginTop = '6px';
            const dirs = [['', '자동 (부드럽게)'], ['xy', 'xy plane 법선 (Z)'], ['yz', 'yz plane 법선 (X)'], ['zx', 'zx plane 법선 (Y)']]
              .concat((G ? G.items.filter(isDir) : []).map(i => [String(i.id), `${i.name} (${i.t === 'line' ? '선 방향' : '평면 법선'})`]));
            const curVal = tn.dir ? (tn.dir.id != null ? String(tn.dir.id) : tn.dir.key || '') : ((tn.dx || tn.dy || tn.dz) ? '__vec__' : '');
            const rDir = el('div', 'f', `<label>접선 방향</label><select style="flex:1;min-width:0">${dirs.concat([['__vec__', '직접 벡터 입력 (X·Y·Z)']]).map(([valK, txt]) => `<option value="${esc(valK)}" ${valK === curVal ? 'selected' : ''}>${esc(txt)}</option>`).join('')}</select><button type="button" style="padding:2px 7px;flex:none">${tn.rev ? '반전됨 ⇄' : '방향 반전'}</button>`);
            const selEl = rDir.querySelector('select'), revBtn = rDir.querySelector('button');
            const rVec = el('div', 'f xyz', '<label>접선 벡터</label>' + ['dx', 'dy', 'dz'].map(( axisK, ai) => `<small>${'XYZ'[ai]}</small><input type="number" step="0.1" value="${tn[axisK] || 0}">`).join(''));
            rVec.style.display = curVal === '__vec__' ? '' : 'none';
            rVec.querySelectorAll('input').forEach((inpEl, ai) => {
              const kAxis = ['dx', 'dy', 'dz'][ai];
              inpEl.oninput = () => { tn[kAxis] = +inpEl.value || 0; tn.dir = null; autoPv(); };
            });
            selEl.onchange = () => {
              const sv = selEl.value;
              if (!sv) { tn.dir = null; tn.dx = tn.dy = tn.dz = 0; rVec.style.display = 'none'; }
              else if (sv === '__vec__') { tn.dir = null; if (!tn.dx && !tn.dy && !tn.dz) tn.dx = 1; rVec.style.display = ''; drawTan(); return; }
              else if (/^(xy|yz|zx)$/.test(sv)) { tn.dir = { key: sv, name: sv + ' plane' }; tn.dx = tn.dy = tn.dz = 0; rVec.style.display = 'none'; }
              else { tn.dir = (G && G.items.find(i => i.id === +sv)) || null; tn.dx = tn.dy = tn.dz = 0; rVec.style.display = 'none'; }
              draw(); autoPv();
            };
            revBtn.onclick = () => { tn.rev = !tn.rev; draw(); drawTan(); autoPv(); };
            const rTen = el('div', 'f', `<label>접선 장력 (Tension)</label><input type="number" step="0.1" min="0.1" max="10" value="${tn.tension ?? 1.0}"><span class="u">배</span>`);
            rTen.querySelector('input').oninput = e => { const tv = +e.target.value; if (tv > 0) { tn.tension = tv; autoPv(); } };
            sub.append(rDir, rVec, rTen);
            tanPanel.append(sub);
          };
          const autoPv = () => { if (id === 'gsd_spline' && v[f.k].length >= 2) setTimeout(() => { if (CUR === c && d.isConnected) ok(true); }, 10); };
          const draw = () => {
            box.innerHTML = v[f.k].length ? '' : `<div>(${esc(what)} — 트리나 3D 화면에서 고르세요)</div>`;
            v[f.k].forEach((p, i) => {
              const tn = f.tan && v._tans && v._tans[p.id];
              const tag = tn && (tn.dir || tn.dx || tn.dy || tn.dz || (tn.tension && tn.tension !== 1) || tn.rev)
                ? ` · 접선(${tn.dir ? tn.dir.name : (tn.dx || tn.dy || tn.dz) ? `${tn.dx},${tn.dy},${tn.dz}` : '자동'}${tn.rev ? ',반전' : ''}, T=${+(tn.tension || 1).toFixed(2)})`
                : '';
              const r = el('div', '', esc((p.p ? `${i + 1}. ${p.name} (${p.p.map(x => +(+x).toFixed(2)).join(', ')})` : `${i + 1}. ${p.name}`) + tag));
              if (i === cur) r.style.background = 'var(--sel, #dbeafe)';
              r.onclick = () => { cur = i; draw(); drawTan(); };
              box.append(r);
            });
          };
          // 고른 점이 들어갈 자리: 고른 줄의 뒤(기본) · 앞 · 그 줄을 바꿈. 고른 줄이 없으면 맨 끝
          let mode = 'after'; const L = v[f.k], bar = el('div', 'gpts'), B = {};
          const setMode = m => { mode = m; Object.entries(B).forEach(([k, b]) => { b.style.outline = k === m ? '2px solid var(--orange)' : ''; }); };
          const acc = f.accept || isPoint, what = f.what || '점';
          f.accept = acc;
          const add = it => {
            const at = L.findIndex(p => p.id === it.id);
            if (at >= 0 && !(mode === 'replace' && at === cur)) { cur = at; draw(); drawTan(); return say(`${sp.title} : ${it.name} 줄을 선택했습니다 (접선 설정 가능)`); }
            if (cur < 0 || mode === 'after' && cur === L.length - 1) { L.push(it); cur = L.length - 1; }
            else if (mode === 'replace') { L[cur] = it; setMode('after'); }
            else if (mode === 'before') { L.splice(cur, 0, it); }
            else { L.splice(cur + 1, 0, it); cur += 1; }
            draw(); drawTan(); autoPv();
            say(`${sp.title} : ${what} ${L.length}개 (${it.name} 추가됨) — 이어서 고르거나 OK`);
          };
          [['after', 'Add Point After'], ['before', 'Add Point Before'], ['replace', 'Replace Point']].forEach(([m, t]) => {
            const b = B[m] = el('button', '', esc(t)); b.type = 'button';
            b.onclick = () => { setMode(m); say(cur < 0 ? `${sp.title} : 목록에서 기준이 될 줄을 먼저 누르세요` : `${sp.title} : ${t} — 트리나 화면에서 점을 고르세요`); };
            bar.append(b);
          });
          const rm = el('button', '', 'Remove Point'); rm.type = 'button';
          rm.onclick = () => { if (!L.length) return say(`${sp.title} : 지울 점이 없습니다`); const i = cur < 0 ? L.length - 1 : cur, gone = L.splice(i, 1)[0]; cur = Math.min(cur, L.length - 1); draw(); drawTan(); autoPv(); say(`${sp.title} : ${gone.name} 을(를) 목록에서 뺐습니다 (점 ${L.length}개)`); };
          bar.append(rm);
          [['Move Up', -1], ['Move Down', 1]].forEach(([t, dlt]) => {
            const b = el('button', '', t); b.type = 'button';
            b.onclick = () => { const j = cur + dlt; if (cur < 0) return say(`${sp.title} : 옮길 줄을 목록에서 먼저 누르세요`); if (j < 0 || j >= L.length) return; [L[cur], L[j]] = [L[j], L[cur]]; cur = j; draw(); drawTan(); autoPv(); say(`${sp.title} : ${L[cur].name} → ${cur + 1}번째`); };
            bar.append(b);
          });
          setMode('after');
          if (ed && Array.isArray(D[f.k])) {
            D[f.k].forEach((pid, idx) => {
              const it = G.items.find(i => i.id === pid);
              if (it) {
                L.push(it);
                if (f.tan && Array.isArray(D.tans) && D.tans[idx]) {
                  const dt = D.tans[idx];
                  v._tans[pid] = {
                    dir: dt.dir != null ? (typeof dt.dir === 'string' ? { key: dt.dir, name: dt.dir + ' plane' } : G.items.find(i => i.id === dt.dir) || null) : null,
                    tension: dt.tension ?? 1.0,
                    dx: dt.dx || 0,
                    dy: dt.dy || 0,
                    dz: dt.dz || 0,
                    rev: !!dt.rev,
                  };
                }
              }
            });
            if (L.length) cur = L.length - 1;
          }
          // 창을 열기 전에 하나 골라 둔 것이 이 목록에 맞으면 첫 줄로 넣는다 (CATIA 의 선택 후 명령). 여럿을 함께 골라 둔 것은 아래에서 차례로 들어간다
          if (shown(f) && !ed && !f.nopre && pre && acc(pre) && !(c.lists && c.lists.length) && multi().length < 2) { L.push(pre); cur = 0; }
          if (shown(f)) pre = null;
          // 목록이 둘 이상인 창(Multi-Sections 의 Sections · Guides): 누른 목록이 고른 것을 받는다
          const use = () => { c.addPt = add; c.ptsF = f; if (c.lists.length > 1) c.lists.forEach(l => { l.box.style.outline = l.f === f ? '2px solid var(--orange)' : ''; }); };
          (c.lists = c.lists || []).push({ f, box });
          row = el('div'); row.append(box, bar);
          if (tanPanel) row.append(tanPanel);
          row.addEventListener('click', e => { if (tanPanel && tanPanel.contains(e.target)) return; if (c.ptsF !== f) { use(); say(`${sp.title} : ${what} — 트리나 화면에서 고르세요`); } }, true);
          if (c.lists.length === 1) use(); else c.lists[0].box.style.outline = '2px solid var(--orange)';
          draw(); drawTan();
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
    c.wantsPoint = () => {
      if (sp.wantsPoint && sp.wantsPoint(v)) return true;
      if (c.act && shown(c.act) && c.act.accept({ t: 'point' })) return true;
      if (c.addPt && shown(c.ptsF) && c.ptsF.accept({ t: 'point' })) return true;
      return sels.some(s => shown(s) && !v[s.k] && s.accept({ t: 'point' }));
    };
    // 평면 칸(서피스 칸이 아닌 것)이 기다리면 3D 의 평평한 면을 찍어 그 면에 평면을 만들어 넣는다
    c.wantsPlane = () => { const ok = s => shown(s) && s.accept({ t: 'plane' }) && !s.accept({ t: 'surf', m: true }); return (c.act && ok(c.act)) || sels.some(s => ok(s) && !v[s.k]); };
    c.wantsEdge = () => { const f = c.addPt && shown(c.ptsF) ? c.ptsF : c.act || sels.find(shown); return !!f && (f.accept({ t: 'curve' }) || f.accept({ t: 'line' })) && !f.accept({ t: 'surf', m: true }); };
    c.setType = t => { v.type = t; if (inp.type) inp.type.value = t; vis(); };
    c.setv = (k, x) => { v[k] = x; const n = inp[k]; if (n && n.type === 'checkbox') n.checked = !!x; else if (n && !Array.isArray(n)) n.value = x; vis(); };
    c.focusSel = k => { const f = sels.find(s => s.k === k); if (f) setAct(f); };
    c.put = (k, it) => { const f = sels.find(s => s.k === k); if (f) { setSel(f, it); setAct(sels.find(s => s !== f && shown(s) && !v[s.k]) || f); } };
    c.pick = it => {
      if (sp.pick && sp.pick(it, v, c)) return;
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
      if (sp.fix) sp.fix(v, c);
      c.autoPv();
    };
    // 미리보기 저절로(sp.autopv): 꼭 넣을 칸이 다 차면 고를 때마다 바로 보여 준다
    c.autoPv = () => { if (sp.autopv && !sels.some(s => shown(s) && s.need && !v[s.k])) setTimeout(() => { if (CUR === c && d.isConnected) ok(true); }, 10); };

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
      if (nest) { nest.waiting = true; nest.tm = setTimeout(() => { if (NEST.includes(nest)) { unnest(nest, null); say(sp.title + ' : 만들지 못해 원래 창으로 돌아왔습니다'); } }, 4000); }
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
    if (sp.fix && !ed) sp.fix(v, c);
    vis();
    const first = [...body.querySelectorAll('input[type=number]:not(:disabled)')].find(n => n.offsetParent); if (first) { first.focus(); first.select(); }
    say(ed ? `${ed.name} 고치기 : 값을 바꾸고 OK 를 누르세요` : sp.title + (sels.length ? ' : 파란 칸은 트리나 화면에서 골라 넣습니다' : ''));
  }

  /* ───── 엔진 → 화면 ───── */
  const state = (g, selId) => {
    got = true; G = g || null;
    const nt = NEST[NEST.length - 1];
    if (nt && nt.waiting && G) {
      const nu = G.items.filter(i => !nt.before.has(i.id)), it = nu.filter(i => !nt.accept || nt.accept(i)).pop();
      if (it) { unnest(nt, it); return; }
    }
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
    // 면에서 평면을 만드는 중: 찍힌 면의 형상 · 가운데 점은 칸에 넣지 않고, 새 평면이 오면 넣는다
    if (CUR.faceWait && Date.now() - CUR.faceWait.at < 5000 && it && it.id !== CUR.last) { if (it.t !== 'plane' || !CUR.faceWait.sent) { CUR.last = it.id; return; } CUR.faceWait = null; }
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
  if (HAS_ONPICK) SW.onPick(p => {
    if (!p || !CUR || !CUR.el.isConnected) return;
    if (p.kind === 'edge' && p.a && p.b && CUR.wantsEdge()) { extract(p.feature, p.a, p.b); return; }
    if (p.kind === 'face' && p.feature != null && p.face != null && CUR.wantsPlane && CUR.wantsPlane()) {
      const w = CUR.faceWait = { feature: p.feature, face: p.face, at: Date.now() }; CUR.last = null;
      say(CUR.title + ' : 찍은 면에 평면을 만들어 넣습니다');
      if (Array.isArray(p.a) && SW.cmd) SW.cmd('EnsurePointAt', { pos: p.a, support: p.feature });   // 찍은 자리를 평면 가운데로
      else { w.sent = true; cmd('GsdPlaneFace', { feature: w.feature, face: w.face }); }
      return;
    }
    if (p.kind === 'point' && CUR.faceWait && !CUR.faceWait.sent && Date.now() - CUR.faceWait.at < 4000) {
      const w = CUR.faceWait; w.sent = true; CUR.last = null; cmd('GsdPlaneFace', { feature: w.feature, face: w.face, center: p.feature }); return;
    }
    if ((p.kind === 'vertex' || p.kind === 'sketch_point') && Array.isArray(p.a) && CUR.wantsPoint && CUR.wantsPoint()) {
      CUR.last = null;
      if (SW.cmd) SW.cmd('EnsurePointAt', { pos: p.a, support: p.feature || 0 });
      return;
    }
    if (p.kind === 'point' && p.feature != null && CUR.wantsPoint && CUR.wantsPoint()) {
      let it = G && G.items && G.items.find(i => i.id === p.feature);
      if (!it) {
        it = { id: p.feature, name: p.name || `Point.${p.feature}`, t: 'point', p: Array.isArray(p.a) ? p.a : null };
        if (G && Array.isArray(G.items)) G.items.push(it);
      }
      CUR.last = it.id;
      if (CUR.seen) CUR.seen.add(it.id);
      CUR.pick(it);
    }
  });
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
    if (!it.def) { if (it.t === 'surf' && !it.pb) { e.stopPropagation(); setTimeout(() => say(`${it.name} : 이 종류(Join · Split 등)를 고치는 기능은 ${NA}`), 250); } return; }
    e.stopPropagation(); e.preventDefault();
    if (CUR && CUR.el.isConnected) CUR.el.remove();
    CUR = null; open(it.def.k, it);
  }, true);

  const onState = s => { if (!s) return; state((s.ext && s.ext.gsd) || s.gsd, s.sel); const k = KEEP; if (CUR && k && Date.now() - k.at < 1500) setTimeout(() => { if (CUR && KEEP === k) put(k.t); }, 0); };
  if (SW && SW.onState) SW.onState(onState);
  else { const ns = window.nativeState; window.nativeState = s => { if (ns) ns(s); onState(s); }; }

  /* ───── 화면의 아이콘 · 메뉴 · 창 번호를 위의 창으로 ───── */
  const notyet = l => { const f = () => say(l + ' : ' + NA); f._unready = true; return f; };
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

  // 단추 옆 작은 메뉴(플라이아웃)와 아이콘의 GSD 항목 전부 연결
  const FLY_HOOKS = {
    'Points and Planes Repetition': 'gsd_points_rep',
    'Extremum': 'gsd_extremum',
    'Polar Extremum': 'gsd_polar_extremum',
    'Axis': 'gsd_axis',
    'Polyline': 'gsd_polyline',
    'Planes Between': 'gsd_planes_between',
    'Combine': 'gsd_combine',
    'Reflect Line': 'gsd_reflect_line',
    'Parallel Curve': 'gsd_parallel_curve',
    '3D Curve Offset': 'gsd_curve_offset_3d',
    'Conic': 'gsd_conic',
    'Spine': 'gsd_spine',
    'Isoparametric Curve': 'gsd_isoparam',
    'Variable Offset': 'gsd_var_offset',
    'Rough Offset': 'gsd_rough_offset',
    'Adaptive Sweep': 'gsd_adaptive_sweep',
    'Curve Smooth': 'gsd_curve_smooth',
    'Untrim': 'gsd_untrim',
    'Disassemble': 'gsd_disassemble',
    'Extract': 'gsd_extract',
    'Multiple Extract': 'gsd_multi_extract',
    'Shape Fillet': 'gsd_shape_fillet',
    'Near': 'gsd_near',
  };
  Object.entries(FLY_HOOKS).forEach(([lbl, spId]) => {
    ACT[lbl] = ACT[spId] = hook(spId, () => say(lbl));
  });
  ['gsd_edge_fillet', 'gsd_var_fillet', 'gsd_chordal_fillet', 'gsd_face_fillet', 'gsd_tritangent_fillet',
   'gsd_translate', 'gsd_rotate', 'gsd_symmetry', 'gsd_scaling', 'gsd_affinity', 'gsd_axis_to_axis', 'gsd_axis_system'].forEach(spId => {
    ACT[spId] = hook(spId, () => say(spId));
  });
  // 작업대(Part Design vs GSD)에 따라 솔리드/곡면 변환·필렛 창을 자동 분기
  [['Translate', 'gsd_translate'], ['Rotate', 'gsd_rotate'], ['Symmetry', 'gsd_symmetry'],
   ['Scaling', 'gsd_scaling'], ['Affinity', 'gsd_affinity'], ['Axis To Axis', 'gsd_axis_to_axis'],
   ['Chordal Fillet', 'gsd_chordal_fillet'], ['Face-Face Fillet', 'gsd_face_fillet'], ['Tritangent Fillet', 'gsd_tritangent_fillet']].forEach(([lbl, spId]) => {
    const prev = ACT[lbl];
    ACT[lbl] = () => ((typeof S !== 'undefined' && S.wb === 'gsd') ? ACT[spId]() : prev ? prev() : ACT[spId]());
  });
  ACT.Conic = () => ((typeof S !== 'undefined' && S.wb === 'sk' && ACT.sk_conic) ? ACT.sk_conic() : ACT.gsd_conic());

  ACT['Invert Orientation'] = ACT.gsd_invert = hook('gsd_invert', () => say('Invert Orientation'));

  // 연결 검사(Connect Checker) 분석 창
  const openConnectChecker = () => {
    if (!G) return say('Connect Checker : Part 문서를 먼저 여세요');
    const surfs = G.items.filter(i => i.m && i.vis);
    const curves = G.items.filter(i => isCurve(i) && i.vis);
    const d = win('Connect Checker Analysis'), body = el('div', 'db');
    const fs = el('fieldset', '', '<legend>표시 중인 서피스 · 곡선 연결 진단</legend>');
    fs.append(el('div', 'f', `<label>활성 서피스 수</label><input type="text" readonly value="${surfs.length}개">`));
    fs.append(el('div', 'f', `<label>활성 곡선 · 스케치 수</label><input type="text" readonly value="${curves.length}개">`));
    fs.append(el('div', 'gnote', surfs.length >= 2
      ? `표시 중인 서피스(${surfs.map(s => s.name).slice(0, 6).join(', ')}) 사이의 연결 오차를 검사하려면 아래 [Join 미리보기로 틈 확인] 을 누르세요.`
      : surfs.length === 1 ? `${surfs[0].name} 단일 서피스 상태입니다. Boundary 명령으로 열린 둘레를 확인할 수 있습니다.`
      : '화면에 표시된 서피스가 없습니다. 먼저 Extrude · Sweep · Fill 등으로 서피스를 만드세요.'));
    body.append(fs);
    const bt = el('div', 'bt');
    if (surfs.length >= 2) {
      const bj = el('button', '', 'Join 미리보기로 틈 확인');
      bj.onclick = () => { d.remove(); open('gsd_join'); };
      bt.append(bj);
    }
    const bc = el('button', '', '<i style="background:var(--ok)"></i>닫기');
    bc.onclick = () => d.remove();
    bt.append(bc);
    d.append(body, bt);
  };

  const openDlg0 = window.openDlg;
  window.openDlg = id => {
    if (live() && FROM_CAT[id]) return open(FROM_CAT[id]);
    openDlg0(id);
    if (live() && TODO_DLG.includes(id)) say(CAT.dialogs[id].title + ' : ' + NA + ' 창 모양만 보입니다');
  };

  // Insert 메뉴(GSD): 와이어프레임 · 서피스 · 오퍼레이션 · 형상 변환 · 분석 항목 전면 활성화
  const menuItems0 = window.menuItems; let patched = false;
  // 아이콘은 자기 것이 있는 항목만 붙인다 (다른 명령의 아이콘을 빌려 쓰지 않음 — 42번 기준서·원래 디자인 유지)
  const ON = {
    'Sketch': ['Sketcher', () => post({ t: 'cmd', c: 'SketchCommand', a: null }), 'pd_sketch'],
    'Positioned Sketch': ['Sketcher', () => (window.openDlg ? window.openDlg('pd_positioned_sketch') : post({ t: 'cmd', c: 'SketchCommand', a: null })), 'pd_sketch'],
    // Wireframe
    'Points and Planes Repetition...': ['Wireframe', () => ACT['Points and Planes Repetition']()],
    'Extremum...': ['Wireframe', () => ACT.Extremum()],
    'Polar Extremum...': ['Wireframe', () => ACT['Polar Extremum']()],
    'Axis...': ['Wireframe', () => ACT.Axis()],
    'Polyline...': ['Wireframe', () => ACT.Polyline()],
    'Planes Between...': ['Wireframe', () => ACT['Planes Between']()],
    'Combine...': ['Wireframe', () => ACT.Combine()],
    'Reflect Line...': ['Wireframe', () => ACT['Reflect Line']()],
    'Parallel Curve...': ['Wireframe', () => ACT['Parallel Curve']()],
    '3D Curve Offset...': ['Wireframe', () => ACT['3D Curve Offset']()],
    'Circle...': ['Wireframe', () => ACT.gsd_circle_3d(), 'gsd_circle_3d'],
    'Corner...': ['Wireframe', () => ACT.gsd_corner(), 'gsd_corner'],
    'Connect Curve...': ['Wireframe', () => ACT.gsd_connect(), 'gsd_connect'],
    'Conic...': ['Wireframe', () => ACT.Conic()],
    'Helix...': ['Wireframe', () => ACT.Helix(), 'gsd_helix'],
    'Spiral...': ['Wireframe', () => ACT.Spiral(), 'gsd_spiral'],
    'Spine...': ['Wireframe', () => ACT.Spine()],
    'Isoparametric Curve...': ['Wireframe', () => ACT['Isoparametric Curve']()],
    // Surfaces
    'Sphere...': ['Surfaces', () => ACT.gsd_sphere(), 'gsd_sphere'],
    'Cylinder...': ['Surfaces', () => ACT.gsd_cylinder(), 'gsd_cylinder'],
    'Variable Offset...': ['Surfaces', () => ACT['Variable Offset']()],
    'Rough Offset...': ['Surfaces', () => ACT['Rough Offset']()],
    'Adaptive Sweep...': ['Surfaces', () => ACT['Adaptive Sweep']()],
    'Blend...': ['Surfaces', () => ACT.gsd_blend(), 'gsd_blend'],
    // Operations & Transformations
    'Healing...': ['Operations', () => ACT.gsd_healing(), 'gsd_healing'],
    'Curve Smooth...': ['Operations', () => ACT['Curve Smooth']()],
    'Untrim...': ['Operations', () => ACT.Untrim()],
    'Disassemble...': ['Operations', () => ACT.Disassemble()],
    'Extract...': ['Operations', () => ACT.Extract()],
    'Multiple Extract...': ['Operations', () => ACT['Multiple Extract']()],
    'Shape Fillet...': ['Operations', () => ACT['Shape Fillet']()],
    'Edge Fillet...': ['Operations', () => ACT.gsd_edge_fillet(), 'pd_edge_fillet'],
    'Variable Fillet...': ['Operations', () => ACT.gsd_var_fillet()],
    'Chordal Fillet...': ['Operations', () => ACT.gsd_chordal_fillet()],
    'Face-Face Fillet...': ['Operations', () => ACT.gsd_face_fillet()],
    'Tritangent Fillet...': ['Operations', () => ACT.gsd_tritangent_fillet()],
    'Translate...': ['Operations', () => ACT.gsd_translate()],
    'Rotate...': ['Operations', () => ACT.gsd_rotate()],
    'Symmetry...': ['Operations', () => ACT.gsd_symmetry()],
    'Scaling...': ['Operations', () => ACT.gsd_scaling()],
    'Affinity...': ['Operations', () => ACT.gsd_affinity()],
    'Axis To Axis...': ['Operations', () => ACT.gsd_axis_to_axis()],
    'Invert Orientation...': ['Operations', () => ACT.gsd_invert()],
    'Near...': ['Operations', () => ACT.Near()],
    // Analysis
    'Connect Checker...': ['Analysis', openConnectChecker],
    'Surfacic Curvature Analysis...': ['Analysis', () => { post({ t: 'cmd', c: 'SetDisplayMode', a: 'ZebraStripes' }); say('서피스 곡률/반사 줄무늬 분석 모드 켜짐 (기본 음영으로 돌아가려면 아래 Shading with Edges 아이콘을 누르세요)'); }],
  };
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
      const ogs = gsd.find(i => i.label === 'Ordered Geometrical Set...');
      if (ogs) { delete ogs.dis; ogs.fn = () => post({ t: 'cmd', c: 'InsertGeoSet', a: null }); }
      const asys = gsd.find(i => i.label === 'Axis System...');
      if (asys) { delete asys.dis; asys.fn = () => ACT.gsd_axis_system(); }
      const t = (kids('Operations') || []).find(x => x.label === 'Trim...'); if (t) t.fn = () => ACT.gsd_trim();
    }
    return menuItems0(n);                          // 한글 모드에서는 여기서 글자만 바뀐 사본이 나온다 (동작은 그대로 따라감)
  };

  window.GSD = { state, open, spec: SPEC };       // 다른 다리(WASM)가 상태를 직접 넘길 때: GSD.state(gsd 값, 선택 번호)
})();
