/* 스케치·파트 디자인·GSD 글 명령 (12/16 대표님 "명령어로 스케치·지오메트리 디자인도 다 되게")
   - 커맨드 터미널(aicmd.js)에 SW.defCommand 로 명령을 더한다. 화면 창은 열지 않는다.
   - 스케치: 화면이 엔진(sketch.rs)에 보내는 것과 같은 {t:'sk', op} 글을 좌표로 보낸다 (선·원은 "그 위의 한 점" x,y 로 가리킴)
   - 파트: part.js 의 창 정의(DEF)를 PartDesign.run(창, 값) 으로 그대로 씀 → 창의 기본값 + 준 값
   - GSD: gsd.js 의 창 정의(GSD.spec)를 그대로 써서 값만 채워 보냄 (고를 것은 트리 이름)
   규칙(46번): eval·동적 import 없음. 계산은 엔진(Rust) 그대로, 여기서는 글 → 창 값 번역만 */
(function () {
  'use strict';
  if (!window.SW || !SW.defCommand) return;
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  const st = () => (SW.state && SW.state()) || {};
  const ERR = (ko, en) => new Error(T(ko, en));

  // ---------------------------------------------------------------- 글 해석 도움
  const num = (v, what) => { const x = Number(String(v).replace(/mm$|°$|deg$/i, '')); if (!isFinite(x)) throw ERR(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`); return x; };
  const isPt = v => /^-?[\d.]+,-?[\d.]+$/.test(String(v || ''));
  const pt = (v, what) => { const m = /^(-?[\d.]+),(-?[\d.]+)$/.exec(String(v || '')); if (!m) throw ERR(`${what}: 좌표는 x,y 꼴로 쓰세요 (예 10,0)`, `${what}: write a point as x,y (e.g. 10,0)`); return [+m[1], +m[2]]; };
  const pts = (o, what) => o.pos.filter(isPt).map((v, i) => pt(v, `${what} ${i + 1}`));
  const kvPts = (o, k) => (o.kv[k] || '').split(/;|\|/).filter(Boolean).map(v => pt(v, k));
  const flag = (o, k) => o.kv[k] === undefined ? o.pos.some(p => p.toLowerCase() === k) : !/^(0|false|no|off)$/i.test(o.kv[k]);
  const kn = (o, keys) => { for (const k of keys) if (o.kv[k] !== undefined) return num(o.kv[k], k); return null; };
  const need = (v, what) => { if (v === null || v === undefined) throw ERR(`${what} 값을 넣어 주세요`, `${what} is required`); return v; };
  const flat = () => { const o = []; const k = n => { if (!n) return; o.push(n); (n.c || []).forEach(k); }; k(st().tree); return o; };
  const find = nm => { const s = String(nm).toLowerCase(); return flat().find(n => String(n.label).toLowerCase() === s) || null; };
  const featId = nm => { const n = find(nm); if (!n || typeof n.id !== 'number') throw ERR(`트리에 "${nm}" 이(가) 없습니다 — tree 로 이름을 확인하세요`, `"${nm}" is not in the tree — use "tree" to list names`); return n.id; };
  const lastOf = re => { const l = flat().filter(n => re.test(String(n.label)) && typeof n.id === 'number'); return l.length ? l[l.length - 1].id : null; };

  // ---------------------------------------------------------------- 스케치
  const SKN = () => (window.SWSketchNow ? SWSketchNow() : null);
  const inSketch = () => st().wb === 'sk' && !!SKN();
  const needSk = v => { if (!inSketch()) throw ERR(`${v}: 스케치 안에서 쓰는 명령입니다 — 먼저 sketch xy (또는 yz·zx·Plane.1)`, `${v}: works inside a sketch — enter one first (sketch xy | yz | zx | Plane.1)`); };
  const sk = (op, o) => SW.send(Object.assign({ t: 'sk', op }, o || {}));
  // 엔진이 새 스케치 상태를 보낼 때까지 (보낸 글이 처리될 때까지) 기다림
  const skWait = async (ms) => { const s0 = SKN(); const t0 = performance.now(); while (performance.now() - t0 < (ms || 1200)) { await sleep(25); if (SKN() !== s0) break; } await sleep(30); };
  const TOL = 1e-3, PICK = () => 0.6;      // 그릴 때 붙는 범위(정확한 숫자) · 고를 때 잡는 범위(mm)
  const skTool = name => sk('tool', { name, sticky: false });
  const click = (p, o) => sk('click', Object.assign({ x: p[0], y: p[1], tol: TOL, ctrl: false, shift: true }, o || {}));
  // 좌표로 선·원·점 고르기: 첫 점은 새로 고르기, 다음부터 Ctrl(더하기)
  const skSelect = async ps => {
    skTool('Select');
    ps.forEach((p, i) => sk('click', { x: p[0], y: p[1], tol: PICK(), ctrl: i > 0, shift: false }));
    await skWait();
    const s = SKN(); const n = (s.geos || []).filter(g => g.sel).length + (s.pts || []).filter(q => q.sel).length;
    if (!n) throw ERR(`고를 요소를 못 찾았습니다 — 선·원 위의 점을 x,y 로 주세요 (skinfo 로 좌표 확인)`, `nothing found at those points — give a point on the line/circle (see skinfo)`);
    return n;
  };
  const hint = () => String((SKN() || {}).hint || '');
  const BAD = /(못|없습니다|먼저|누르세요|찍으세요|고르세요|아닙니다|만들 수 없|풀 수 없)/;
  // 결과 판정: 요소·구속 수가 바뀌었으면 됨. 아니면 엔진 안내 글이 새로 "…하세요" 꼴이면 안 된 것 (예전 안내가 남아 있는 것은 따지지 않음)
  const snap = () => { const s = SKN() || {}; return { h: String(s.hint || ''), n: (s.geos || []).filter(g => !g.sys).length + '/' + (s.cons || []).length + '/' + (s.geos || []).filter(g => g.con).length + '/' + JSON.stringify((s.geos || []).filter(g => !g.sys).map(g => g.a || g.c)).length }; };
  let S0 = null; const mark = () => { S0 = snap(); };
  const hintOk = async v => { await skWait(); const s1 = snap(), h = s1.h, s0 = S0 || { h: '', n: '' }; S0 = null;
    if (s1.n === s0.n && h !== s0.h && BAD.test(h) && !/만들었습니다|넣었습니다|바꿨습니다|복사|옮겼|가져왔습니다/.test(h)) throw new Error(`${v}: ${h}`);
    if (s1.n === s0.n && h === s0.h) throw ERR(`${v}: 바뀐 것이 없습니다 — 좌표가 선·원 위인지 skinfo 로 확인하세요`, `${v}: nothing changed — check the points with skinfo`);
    return { text: h && h !== s0.h ? h : 'OK' }; };
  const shape = async (v, kind, ps) => { mark(); sk('shape', { kind, pts: ps, tol: TOL }); return hintOk(v); };

  const skInfo = () => {
    const s = SKN(); if (!s) return T('스케치 안이 아닙니다', 'Not in a sketch');
    const f = q => q.map(x => +(+x).toFixed(3)).join(',');
    const inCurve = new Set((s.curves || []).flatMap(c => c.g || []));
    const cv = (s.curves || []).map((c, i) => `K${i} ${c.k}${c.closed ? ' closed' : ''} through ${(c.cp || []).map(f).join(' ')}`);
    const g = (s.geos || []).filter(x => !x.sys && !inCurve.has(x.i)).map(x => x.k === 'L' ? `G${x.i} line ${f(x.a)} → ${f(x.b)}${x.con ? ' (construction)' : ''}`
      : x.k === 'C' ? `G${x.i} circle c ${f(x.c)} r ${+(+x.r).toFixed(3)}${x.con ? ' (construction)' : ''}`
      : x.k === 'A' ? `G${x.i} arc c ${f(x.c || [0, 0])} r ${+(+(x.r || 0)).toFixed(3)}${x.a && x.b ? ' from ' + f(x.a) + ' to ' + f(x.b) : ''}` : x.k === 'P' ? `G${x.i} point ${f(x.p || x.a || [0, 0])}` : `G${x.i} ${x.k}`);
    const c = (s.cons || []).map(x => x.t === 'dim' ? `D${x.i} ${x.text}` : `C${x.i} ${x.label || x.sym}`);
    return [`plane ${s.plane} · dof ${s.dof}${s.iso ? ' (fully constrained)' : ''} · tool ${s.tool}`, ...g, ...cv, ...c].join('\n');
  };

  // 치수: 고른 요소로 Constraint 도구 → 새 치수가 생기면 값 넣기
  const dimNow = async (o, v) => {
    const ps = pts(o, T('요소 위의 점', 'point on element'));
    if (!ps.length || ps.length > 2) throw ERR(`${v}: 요소 위의 점을 1~2개 주세요 (예 dim 20,0 value:40)`, `${v}: give 1–2 points on elements (e.g. dim 20,0 value:40)`);
    const before = new Set((SKN().cons || []).filter(c => c.t === 'dim').map(c => c.i));
    // 12/31: 이미 길이 치수가 있는 선에 dim x,y value: 를 주면 새 치수를 겹쳐 넣어 과구속(빨강)·모양이 일그러졌음 → 그 치수 값을 고침
    const v0 = kn(o, ['value', 'v', 'd', '값']);
    if (ps.length === 1 && v0 !== null) { const q = ps[0], tol = Math.max(PICK(), 1e-6), segD = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)); return Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1]); };
      const ex = (SKN().cons || []).find(c => c.t === 'dim' && c.label === 'Length' && c.a && c.b && segD(c.a, c.b) <= tol);
      if (ex) { sk('setdim', { ci: ex.i, v: v0 }); await skWait(); skTool('Select'); await skWait(); const d = (SKN().cons || []).find(c => c.i === ex.i);
        if ((SKN().cons || []).some(c => c.st === 'bad') || /풀 수 없|cannot be solved/i.test(hint())) { sk('undo'); await skWait(); throw ERR(`${v}: D${ex.i} 을(를) ${v0} 으로 하면 풀 수 없어 되돌렸습니다`, `${v}: D${ex.i} = ${v0} cannot be solved — reverted`); }
        return { text: T(`D${ex.i} ${d ? d.text : v0} — 이 선에 있던 치수 값을 고쳤습니다(새 치수를 겹쳐 넣지 않음)`, `D${ex.i} ${d ? d.text : v0} — changed the existing dimension on this line`) }; } }
    await skSelect(ps); sk('tool', { name: 'Constraint', sticky: false }); await skWait();
    const nu = (SKN().cons || []).filter(c => c.t === 'dim' && !before.has(c.i));
    if (!nu.length) { skTool('Select'); throw new Error(`${v}: ${hint() || T('치수를 만들 수 없습니다', 'cannot make a dimension here')}`); }
    const val = kn(o, ['value', 'v', 'd', '값']);
    if (val !== null) { sk('setdim', { ci: nu[nu.length - 1].i, v: val }); await skWait(); }
    skTool('Select'); await skWait();
    const d = (SKN().cons || []).find(c => c.i === nu[nu.length - 1].i);
    const hh = hint(); if ((SKN().cons || []).some(c => c.st === 'bad') || /풀 수 없|cannot be solved/i.test(hh)) { const ni = nu[nu.length - 1].i;   // 풀 수 없는 치수는 되돌려 스케치를 그 전 모양으로(전: 빨강 치수가 남고 모양이 일그러짐)
      for (let k = 0; k < 4 && (SKN().cons || []).some(c => c.t === 'dim' && c.i === ni); k++) { sk('undo'); await skWait(); }
      throw ERR(`${v}: ${val !== null ? val + ' (으)로 ' : ''}치수를 넣으면 풀 수 없어(과구속) 넣지 않고 되돌렸습니다 — 있는 치수는 dim D번호 value:… 로 고치세요 (skinfo)`, `${v}: that dimension over-constrains the sketch — not added (change an existing one: dim D<n> value:…)`); }
    return { text: `D${d ? d.i : '?'} ${d ? d.text : ''} — ${hh}` };
  };
  const CONK = { fix: 'fix', h: 'horizontal', horizontal: 'horizontal', v: 'vertical', vertical: 'vertical', coincidence: 'coincidence', coincident: 'coincidence', on: 'coincidence',
    distance: 'distance', length: 'length', radius: 'radius', diameter: 'radius', angle: 'angle', midpoint: 'midpoint', mid: 'midpoint', parallel: 'parallelism', parallelism: 'parallelism',
    perpendicular: 'perpendicular', perp: 'perpendicular', tangent: 'tangency', tangency: 'tangency', concentric: 'concentricity', concentricity: 'concentricity', equal: 'equal', symmetry: 'symmetry', symmetric: 'symmetry' };

  // 이름을 defCommand('…' 꼴로 적어 둠 → _tools/check_ai_guides.mjs 가 명령 이름을 찾는다
  const defCommand = (name, ko, args, desc, run, more) => SW.defCommand(name, ko, args, desc, o => { if (inSketch()) mark(); return run(o); }, more);

  // ---- 스케치 도형
  defCommand('arc', '호', 'cx,cy sx,sy ex,ey', ['스케치 호(중심·시작점·끝 방향, 반시계)', 'Sketch arc (center, start, end direction, CCW)'], o => { needSk('arc'); const p = pts(o, 'arc'); if (p.length !== 3) throw ERR('arc: 점 3개 (중심 시작 끝)', 'arc: 3 points (center start end)'); return shape('arc', 'arc', p); });
  defCommand('arc3', '세점호', 'sx,sy ex,ey mx,my', ['스케치 3점 호(시작·끝·지나는 점)', 'Sketch 3-point arc (start, end, through)'], o => { needSk('arc3'); const p = pts(o, 'arc3'); if (p.length !== 3) throw ERR('arc3: 점 3개 (시작 끝 지나는점)', 'arc3: 3 points (start end through)'); return shape('arc3', 'arc3_limits', p); });
  defCommand('circle3', '세점원', 'x,y x,y x,y', ['세 점을 지나는 스케치 원', 'Sketch circle through 3 points'], o => { needSk('circle3'); const p = pts(o, 'circle3'); if (p.length !== 3) throw ERR('circle3: 점 3개', 'circle3: 3 points'); return shape('circle3', 'circle3', p); });
  defCommand('ellipse', '타원', 'cx,cy ax,ay bx,by', ['스케치 타원(중심·장축 끝·단축 위 점)', 'Sketch ellipse (center, major-axis end, point on minor axis)'], o => { needSk('ellipse'); const p = pts(o, 'ellipse'); if (p.length !== 3) throw ERR('ellipse: 점 3개', 'ellipse: 3 points'); return shape('ellipse', 'ellipse', p); });
  defCommand('hexagon', '육각형', 'cx,cy vx,vy', ['스케치 육각형(중심·꼭짓점)', 'Sketch hexagon (center, vertex)'], o => { needSk('hexagon'); const p = pts(o, 'hexagon'); if (p.length !== 2) throw ERR('hexagon: 점 2개', 'hexagon: 2 points'); return shape('hexagon', 'hexagon', p); });
  defCommand('crect', '중심사각형', 'cx,cy corner_x,corner_y', ['중심과 꼭짓점으로 스케치 사각형', 'Sketch centered rectangle (center, corner)'], async o => {
    needSk('crect'); const p = pts(o, 'crect'); if (p.length !== 2) throw ERR('crect: 점 2개', 'crect: 2 points'); sk('tool', { name: 'CenteredRectangle', sticky: false }); click(p[0]); click(p[1]); skTool('Select'); return hintOk('crect'); });
  defCommand('spline', '스플라인', 'x,y x,y x,y … [closed]', ['점을 지나는 스케치 스플라인', 'Sketch spline through points'], o => { needSk('spline'); const p = pts(o, 'spline'); if (p.length < 2) throw ERR('spline: 점 2개 이상', 'spline: 2+ points'); return shape('spline', flag(o, 'closed') ? 'spline_closed' : 'spline', p); });
  defCommand('profile', '프로파일', 'x,y x,y x,y … [close]', ['이어진 선(연속선) — close 면 첫 점으로 닫음', 'Connected polyline profile — close = back to the first point'], async o => {
    needSk('profile'); const p = pts(o, 'profile'); if (p.length < 2) throw ERR('profile: 점 2개 이상', 'profile: 2+ points');
    sk('tool', { name: 'Profile', sticky: false }); sk('profmode', { m: 'Line' }); p.forEach(q => click(q));
    if (flag(o, 'close')) sk('close_profile'); else sk('end');
    skTool('Select'); await skWait(); return { text: T(`연속선 ${p.length - (flag(o, 'close') ? 0 : 1)}개 선`, `profile with ${p.length - (flag(o, 'close') ? 0 : 1)} segment(s)`) };
  });
  defCommand('slot', '슬롯', 'x,y x,y r:반지름  | (스케치 밖) slot [profile:Sketch.1] center:Sketch.2', ['스케치 안: 긴 구멍(두 중심·반지름). 밖: Part Slot(윤곽을 중심 곡선 따라 파냄)', 'In a sketch: elongated hole (2 centers, radius). Outside: Part Slot (cut a profile along a center curve)'], async o => {
    if (!inSketch()) return pdRun('slot', 'pd_slot', o, SWEEP_KEYS);
    const p = pts(o, 'slot'); const r = need(kn(o, ['r', 'radius', '반지름']), 'r'); if (p.length !== 2) throw ERR('slot: 중심 2개', 'slot: 2 centers');
    const d = [p[1][0] - p[0][0], p[1][1] - p[0][1]], L = Math.hypot(d[0], d[1]) || 1; return shape('slot', 'slot', [p[0], p[1], [p[1][0] - d[1] / L * r, p[1][1] + d[0] / L * r]]);
  });
  defCommand('axis', '축', 'x,y x,y', ['스케치 축 선(Shaft·Groove 회전축)', 'Sketch axis line (for Shaft/Groove)'], async o => {
    needSk('axis'); const p = pts(o, 'axis'); if (p.length !== 2) throw ERR('axis: 점 2개', 'axis: 2 points'); skTool('Line'); click(p[0], { axis: true }); click(p[1], { axis: true }); skTool('Select'); const r = await hintOk('axis'); if (/다음 점|next point/i.test(r.text || '')) r.text = T(`축 선 ${p[0].join(',')} → ${p[1].join(',')}`, `axis line ${p[0].join(',')} → ${p[1].join(',')}`); return r; });   // 12/31: 선 도구가 남긴 「다음 점을 찍으세요」를 답으로 돌려주던 것

  // ---- 구속·치수
  defCommand('dim', '치수', 'x,y [x,y] [value:mm]  | dim D3 value:mm', ['스케치 치수(선 길이·두 요소 거리·원 지름) 넣고 값 바꾸기, D번호 로 있는 치수 값 고치기', 'Sketch dimension (line length, distance, circle) and set its value; or change dimension D<n>'], async o => {
    needSk('dim'); const di = o.pos.find(p => /^D\d+$/i.test(p));
    if (di) { const ci = +di.slice(1), val = need(kn(o, ['value', 'v', '값']) ?? (o.pos.find(p => /^-?[\d.]+$/.test(p)) !== undefined ? num(o.pos.find(p => /^-?[\d.]+$/.test(p)), 'value') : null), 'value'); sk('setdim', { ci, v: val }); await skWait();
      if ((SKN().cons || []).some(c => c.st === 'bad') || /풀 수 없|cannot be solved/i.test(hint())) { sk('undo'); await skWait(); throw ERR(`dim: D${ci} 을(를) ${val} 으로 하면 풀 수 없어(모양이 깨짐) 되돌렸습니다`, `dim: D${ci} = ${val} cannot be solved — reverted`); }   // 12/31: 전에는 「OK」 하고 윤곽이 끊긴 채 남았음
      const dd = (SKN().cons || []).find(c => c.i === ci); return { text: `D${ci} ${dd ? dd.text : val}` + (hint() ? ' — ' + hint() : '') }; }
    return dimNow(o, 'dim');
  });
  defCommand('con', '구속', 'fix|h|v|coincidence|distance|length|radius|angle|midpoint|parallel|perpendicular|tangent|concentric|equal|symmetry x,y [x,y …]', ['고른 요소(그 위의 점 x,y)에 스케치 구속 넣기 (symmetry: 두 요소 + 마지막에 축)', 'Add a sketch constraint to the elements at x,y (symmetry: two elements, then the axis last)'], async o => {
    needSk('con'); const k = CONK[String(o.pos[0] || '').toLowerCase()]; if (!k) throw ERR('con: 종류 — fix h v coincidence distance length radius angle midpoint parallel perpendicular tangent concentric equal symmetry', 'con: kind — fix h v coincidence distance length radius angle midpoint parallel perpendicular tangent concentric equal symmetry');
    const cp = pts(o, 'con'); await skSelect(cp); sk('condlg', { on: { [k]: true } });
    let r; try { r = await hintOk('con'); } catch (e) {
      // 12/31: 엔진 답은 어떤 구속이든 「Symmetry 는 …」 안내를 붙여 헷갈렸음 → 고른 것과 그 구속에 맞는 고르기를 알려 줌
      if (k === 'symmetry' || !/넣을 수 있는 구속이 없|no constraint can be applied/i.test(e.message)) throw e;
      const s0 = SKN() || {}, got = [...(s0.geos || []).filter(g => g.sel).map(g => g.k === 'L' ? T('선', 'line') : g.k === 'C' ? T('원', 'circle') : g.k === 'A' ? T('호', 'arc') : g.k === 'P' ? T('점', 'point') : g.k), ...(s0.pts || []).filter(q => q.sel).map(() => T('점', 'point'))];
      const need = { coincidence: T('점 + 점, 또는 점 + 선·원', 'point + point, or point + curve'), tangent: T('선·원 + 원·호', 'line/circle + circle/arc'), concentric: T('원·호 2개', '2 circles/arcs'), parallel: T('선 2개', '2 lines'), perpendicular: T('선 2개', '2 lines'), midpoint: T('점 + 선', 'point + line'), equal: T('같은 종류 2개', '2 of the same kind'), radius: T('원·호', 'circle/arc'), length: T('선', 'line'), angle: T('선 2개', '2 lines'), horizontal: T('선 또는 점 2개', 'line or 2 points'), vertical: T('선 또는 점 2개', 'line or 2 points') }[k];
      skTool('Select');
      throw ERR(`con: ${o.pos[0]} 를 넣을 수 없는 선택입니다 — 고른 것: ${got.join(', ') || '없음'}${got.length < cp.length ? ` (좌표 ${cp.length}개 중 ${got.length}개만 잡힘)` : ''}${need ? ' · 필요한 것: ' + need : ''} (끝점은 skinfo 좌표 그대로)`, `con: ${o.pos[0]} can't be applied — picked: ${got.join(', ') || 'none'}${need ? ' · needs: ' + need : ''} (use exact end points from skinfo)`);
    }
    skTool('Select'); return r;
  });
  defCommand('autocon', '자동구속', '', ['스케치 자동 구속(Auto Constraint)', 'Sketch Auto Constraint'], async () => { needSk('autocon'); SW.cmd('SketchApplyAutoConstraint'); return hintOk('autocon'); });
  defCommand('construction', '보조선', 'x,y [x,y …]', ['요소를 보조선 ↔ 보통 선으로 바꾸기', 'Toggle elements construction/standard'], async o => { needSk('construction'); await skSelect(pts(o, 'construction')); sk('construction'); return hintOk('construction'); });
  defCommand('skinfo', '스케치정보', '', ['지금 스케치의 선·원(G번호, 좌표)과 구속·치수(D번호) 목록', 'List the open sketch: elements (G#, coordinates), constraints, dimensions (D#)'], () => ({ text: skInfo() }), { read: true });

  // ---- 고치기 (스케치 안) — 밖에서 같은 이름은 3D/GSD 명령
  defCommand('trim', '자르기', 'x,y x,y (스케치: 두 선, 누른 쪽이 남음) | quick x,y | (GSD) s1:Surface.1 s2:Surface.2', ['스케치 Trim(두 선)·Quick Trim(한 조각 지움), 스케치 밖은 GSD Trim', 'Sketch Trim (two lines) / quick trim (remove one piece); outside a sketch: GSD Trim'], async o => {
    if (!inSketch()) return gsdRun('trim', 'gsd_trim', o);
    const p = pts(o, 'trim');
    if (flag(o, 'quick') || p.length === 1) { sk('tool', { name: 'Trim', sticky: false }); p.forEach(q => sk('click', { x: q[0], y: q[1], tol: PICK(), ctrl: false, shift: false })); skTool('Select'); return hintOk('trim'); }
    if (p.length !== 2) throw ERR('trim: 점 2개(두 선 위, 남길 쪽) 또는 quick x,y', 'trim: 2 points (on the two lines, side to keep) or quick x,y');
    sk('edit', { kind: 'trim', pts: p, tol: PICK() }); return hintOk('trim');
  });
  defCommand('break', '나누기', 'x,y(선) x,y(나눌 자리)', ['스케치 선을 한 자리에서 둘로 나누기', 'Break a sketch line at a point'], async o => { needSk('break'); const p = pts(o, 'break'); if (p.length !== 2) throw ERR('break: 점 2개', 'break: 2 points'); sk('edit', { kind: 'break', pts: p, tol: PICK() }); return hintOk('break'); });
  const corner = async o => {
    const p = pts(o, 'corner'); const r = kn(o, ['r', 'radius', '반지름']);
    if (p.length !== 2) throw ERR('corner: 만나는 두 선 위의 점 2개 r:반지름', 'corner: 2 points on the two meeting lines, r:radius');
    const before = new Set((SKN().cons || []).filter(c => c.t === 'dim').map(c => c.i));
    await skSelect(p); sk('tool', { name: 'Corner', sticky: false }); await skWait();
    const nu = (SKN().cons || []).filter(c => c.t === 'dim' && !before.has(c.i)); const h = hint();
    if (!nu.length) { skTool('Select'); throw new Error('corner: ' + h); }
    if (r !== null) { sk('setdim', { ci: nu[nu.length - 1].i, v: r }); await skWait(); }
    skTool('Select'); await skWait(); return { text: `Corner R${r !== null ? r : 5} — ${hint()}` };
  };
  defCommand('corner', '코너', 'x,y x,y r:mm', ['스케치 두 선 꼭짓점을 둥글게(Corner)', 'Sketch Corner (round two meeting lines)'], async o => { needSk('corner'); return corner(o); });
  defCommand('mirror', '대칭', '(스케치) x,y … axis:x,y [move]  | (파트) plane:yz|zx|xy', ['스케치: 고른 요소를 축 선(그 위 점)에 대칭 복사(move = 옮김). 파트: 솔리드 대칭', 'Sketch: mirror elements about the axis line (move = Symmetry). Part: mirror the solid'], async o => {
    if (!inSketch()) { const pl = String(o.kv.plane || o.pos.find(q => /^(xy|yz|zx)$/i.test(q)) || o.pos[0] || 'yz').toUpperCase(); /* 12/31: mirror Pad.1 yz 처럼 이름이 앞에 와도 */ if (!/^(XY|YZ|ZX)$/.test(pl)) throw ERR('mirror: plane:yz|zx|xy', 'mirror: plane:yz|zx|xy'); return pdRun('mirror', 'pd_mirror', { kv: {}, pos: [] }, {}, { plane: pl }); }
    const ax = need(o.kv.axis, 'axis'); const a = pt(ax, 'axis'); await skSelect(pts(o, 'mirror'));
    sk('mirror', { x: a[0], y: a[1], tol: PICK(), copy: !flag(o, 'move') }); return hintOk('mirror');
  });
  defCommand('offset', '오프셋', '(스케치) x,y(방향 쪽 점) dist:mm [sel:x,y;x,y]  | (GSD) surf:Surface.1 offset:mm', ['스케치: 선·원(sel, 없으면 전체 윤곽)을 dist 만큼 띄워 복사. 밖: GSD Offset 곡면', 'Sketch: offset elements (sel, or the whole profile) by dist toward x,y. Outside: GSD offset surface'], async o => {
    if (!inSketch()) { if (o.kv.offset == null) for (const k of ['d', 'dist', 'distance']) if (o.kv[k] != null) { o.kv.offset = o.kv[k]; delete o.kv[k]; break; } if (o.kv.surf == null) { const sn = o.pos.find(q => /^[A-Za-z가-힣][\w가-힣]*\.\d+$/.test(q)); if (sn) { o.kv.surf = sn; o.pos = o.pos.filter(q => q !== sn); } } return gsdRun('offset', 'gsd_offset', o); }   // 12/31: offset Extrude.1 d:2 도
    const p = pts(o, 'offset'); if (p.length !== 1) throw ERR('offset: 방향 쪽 점 하나 x,y', 'offset: one point x,y on the side to offset toward');
    const sel = kvPts(o, 'sel'); if (sel.length) await skSelect(sel); else { skTool('Select'); sk('click', { x: 1e6, y: 1e6, tol: PICK(), ctrl: false, shift: false }); }
    sk('offset', { x: p[0][0], y: p[0][1], tol: PICK(), dist: kn(o, ['dist', 'd', '거리']) || 0 }); return hintOk('offset');
  });
  const xform = async (o, v, kind, n) => { const p = pts(o, v); if (p.length !== n) throw ERR(`${v}: 점 ${n}개`, `${v}: ${n} points`); const sel = kvPts(o, 'sel'); if (!sel.length) throw ERR(`${v}: 옮길 요소 sel:x,y;x,y`, `${v}: sel:x,y;x,y elements to change`); await skSelect(sel); sk('xform', { kind, pts: p, tol: TOL }); return hintOk(v); };
  defCommand('move', '옮기기', 'from_x,from_y to_x,to_y sel:x,y;x,y', ['스케치 요소 옮기기(Translate)', 'Translate sketch elements'], o => { needSk('move'); return xform(o, 'move', 'translate', 2); });
  defCommand('rotate', '돌리기', 'cx,cy ref_x,ref_y to_x,to_y sel:x,y;…', ['스케치 요소 돌리기(중심·기준 방향·돌릴 방향)', 'Rotate sketch elements (center, reference direction, target direction)'], o => { needSk('rotate'); return xform(o, 'rotate', 'rotate', 3); });
  defCommand('scale', '배율', 'cx,cy ref_x,ref_y new_x,new_y sel:x,y;…', ['스케치 요소 크기 바꾸기(중심·기준점·새 크기 점)', 'Scale sketch elements (center, reference point, new-size point)'], o => { needSk('scale'); return xform(o, 'scale', 'scale', 3); });
  defCommand('project', '투영', 'x,y | all | intersect x,y | silhouette x,y', ['3D 모서리를 스케치 선으로 가져오기(all = 평면 위 전부)', 'Project 3D edges into the sketch (all = every edge on the plane)'], async o => {
    needSk('project'); const m = String(o.pos[0] || '').toLowerCase();
    if (m === 'all') { SW.cmd('SketchProject3D'); return hintOk('project'); }
    const kind = m === 'intersect' || m === 'silhouette' ? m : 'project'; const p = pts(o, 'project'); if (!p.length) throw ERR('project: x,y 또는 all', 'project: x,y or all');
    skTool('Select'); p.forEach(q => sk('project', { kind, x: q[0], y: q[1], tol: PICK() * 2 })); return hintOk('project');
  });

  // ---------------------------------------------------------------- 파트 디자인 (part.js 창 정의를 그대로)
  const part = () => (st().ext || {}).part || null;
  const needPart = v => { if (!part()) throw ERR(`${v}: Part 문서(또는 조립 안 Part 편집)에서 쓰는 명령입니다 — editpart Part1 또는 sketch xy 로 시작`, `${v}: needs a Part (or a Part edited in the Product) — start with editpart Part1 or sketch xy`); };
  const leaveSketch = async () => { if (st().wb === 'sk') { SW.cmd('ExitSketcher'); await sleep(400); } };
  // 창 값 이름 바꾸기: 글 명령 이름 → 창(DEF) 값 이름. 값이 트리 이름이면 번호로
  const asVal = (cur, s) => {
    if (typeof cur === 'number') { if (/^-?[\d.]+(mm|°|deg)?$/i.test(s) || !find(s)) return num(s, 'value'); return featId(s); }
    if (typeof cur === 'boolean') return !/^(0|false|no|off)$/i.test(s);
    if (Array.isArray(cur)) return s.split(',').filter(Boolean).map(x => /^-?[\d.]+$/.test(x) ? +x : { id: featId(x), name: x });
    return s;
  };
  const pdModel = id => { const m = window.PartDesign && PartDesign.model && PartDesign.model(id); if (!m) throw ERR(`${id}: 없는 창입니다 — pd list`, `${id}: unknown dialog — pd list`); return m; };
  const pdRun = async (v, id, o, keys, fixed) => {
    needPart(v); await leaveSketch(); const m = pdModel(id), vals = Object.assign({}, fixed || {});
    keys = keys || {};
    for (const [k, s] of Object.entries(o.kv || {})) { const fn = typeof keys[k] === 'function', mk = typeof keys[k] === 'string' ? keys[k] : k; if (!(mk in m)) throw ERR(`${v}: 모르는 값 "${k}" — pd fields ${id.replace(/^pd_/, '')}`, `${v}: unknown value "${k}" — pd fields ${id.replace(/^pd_/, '')}`); vals[mk] = fn ? keys[k](s) : asVal(m[mk], s); }
    const r = PartDesign.run(id, vals);
    if (typeof r === 'string') throw new Error(`${v}: ${r}`);
    return null;   // 기다림·결과 글은 aicmd 가 (새로 생긴 트리 이름)
  };
  const posSketch = (o, k) => { const s = o.pos.find(p => /^sketch/i.test(p)); if (s) o.kv[k] = s; return o; };
  const REV_KEYS = { angle: 'first', angle1: 'first', angle2: 'second', axis: 'axis' };
  const axisVal = s => { const t = String(s).toLowerCase(); if (/^[xyz]$/.test(t)) return t; if (/^(h|v)$/.test(t)) return t; const m = /^(sketch\.\d+)[\/\\:](\d+)$/i.exec(s); if (m) return `s:${featId(m[1])}:${m[2]}`; return 'picked'; };
  const revolve = (v, id) => async o => { posSketch(o, 'sketch'); if (o.kv.axis !== undefined) { const ax = axisVal(o.kv.axis); delete o.kv.axis; return pdRun(v, id, o, REV_KEYS, ax === 'h' || ax === 'v' ? {} : { axis: ax }); } return pdRun(v, id, o, REV_KEYS); };
  defCommand('shaft', '샤프트', '[Sketch.N] [angle:360] [angle2:0] [axis:x|y|z|Sketch.N/line번호] [reverse]', ['스케치를 축으로 돌려 솔리드(Shaft). 축 = 스케치 안 axis 선이 기본', 'Revolve a sketch into a solid (Shaft). Axis = the sketch axis line by default'], revolve('shaft', 'pd_shaft'));
  defCommand('groove', '그루브', '[Sketch.N] [angle:360] [axis:…]', ['스케치를 축으로 돌려 파내기(Groove)', 'Revolve-cut a sketch (Groove)'], revolve('groove', 'pd_groove'));
  const SWEEP_KEYS = { profile: 'profile', center: 'center', ctrl: 'ctrl', pull: 'pull', merge: 'merge' };
  defCommand('rib', '리브', '[profile:Sketch.1] center:Sketch.2 [ctrl:keep_angle|pulling_direction] [pull:z]', ['닫힌 윤곽을 중심 곡선 따라 솔리드로(Rib)', 'Sweep a closed profile along a center curve (Rib)'], o => pdRun('rib', 'pd_rib', o, SWEEP_KEYS));
  defCommand('pattern', '패턴', 'rect nx:3 sx:20 [ny:2 sy:20] [dir1:x] [dir2:y] [objects:Pocket.1,Hole.1] | circ count:6 [axis:z] [step:60|total:180] [objects:…]', ['사각·원형 패턴(objects 없으면 솔리드 전체)', 'Rectangular / circular pattern (no objects = whole solid)'], o => {
    const k = String(o.pos[0] || '').toLowerCase(); const circ = /^(circ|circular|원형)$/.test(k); if (!circ && !/^(rect|rectangular|사각)$/.test(k)) throw ERR('pattern rect … | pattern circ …', 'pattern rect … | pattern circ …');
    const dir = s => ({ ax: String(s).toLowerCase().replace(/[^xyz]/g, '') || 'x', name: String(s).toUpperCase() + ' 축' });
    const kv = Object.assign({}, o.kv), keys = { dir1: dir, dir2: dir, axis: dir, objects: s => s.split(',').filter(Boolean).map(x => ({ id: featId(x), name: x })) };
    // 12/31: pattern rect Hole.1 dx:20 처럼 — 피처 이름을 앞에 주면 objects, 흔한 다른 이름(n·dx·dy·count) 받기
    const posObj = o.pos.slice(1).filter(q => /\.\d+$/.test(q)); if (posObj.length && kv.objects === undefined) kv.objects = posObj.join(',');
    if (!circ) Object.assign(keys, { n: 'nx', n1: 'nx', n2: 'ny', count: 'nx', dx: 'sx', dy: 'sy', spacing: 'sx', step: 'sx' });
    if (circ && (kv.step !== undefined || kv.total !== undefined)) kv.mode = kv.step !== undefined ? 'step' : 'total';
    return pdRun('pattern', circ ? 'pd_circ_pattern' : 'pd_rect_pattern', { kv, pos: [] }, keys);
  });
  defCommand('stiffener', '보강대', '[Sketch.N] t:mm [reverse]', ['열린 스케치 선으로 보강살(Stiffener)', 'Stiffener rib from an open sketch line'], o => { posSketch(o, 'sketch'); return pdRun('stiffener', 'pd_stiffener', o, { thickness: 't' }); });
  defCommand('bool', '불리언', 'add|remove|intersect|assemble tool:Body.2 [target:PartBody]', ['바디끼리 불리언(같은 Part 안 바디)', 'Boolean between bodies in the Part'], o => {
    const op = { add: 'Add', remove: 'Remove', intersect: 'Intersect', assemble: 'Assemble' }[String(o.pos[0] || '').toLowerCase()]; if (!op) throw ERR('bool add|remove|intersect|assemble tool:바디', 'bool add|remove|intersect|assemble tool:<body>');
    return pdRun('bool', 'pd_boolean', { kv: o.kv, pos: [] }, { tool: s => bodyId(s), target: s => bodyId(s) }, { op });
  });
  const bodyId = s => { const b = ((part() || {}).bodies || []).find(b => String(b.name).toLowerCase() === String(s).toLowerCase()); if (b) return b.id; return featId(s); };
  defCommand('split', '분할', '(파트) cutter:Plane.1 [other]  | (GSD) elem:Surface.1 cut:Plane.1 [both]', ['파트: 평면·서피스로 솔리드 자르기. GSD 작업대: 서피스 자르기', 'Part: split the solid with a plane/surface. In GSD: split a surface'], o => {
    if (st().wb === 'gsd' || o.kv.elem !== undefined) { const ns = o.pos.filter(x => /\.\d+$/.test(x)); if (o.kv.elem == null && ns[0]) o.kv.elem = ns[0]; if (o.kv.cut == null && ns[1]) o.kv.cut = ns[1]; o.pos = o.pos.filter(x => !ns.slice(0, 2).includes(x)); return gsdRun('split', 'gsd_split', o); }   // 12/31: split Extrude.1 Plane.1
    const c = o.kv.cutter || o.pos[0]; const cut = /^(xy|yz|zx)$/i.test(c || '') ? featId(c.toLowerCase() + ' plane') : featId(need(c, 'cutter'));
    return pdRun('split', 'pd_split', { kv: {}, pos: [] }, {}, { cutter: cut, keep_other: flag(o, 'other') });
  });
  defCommand('pd', '파트창', 'list | fields <창> | <창> 값:… ', ['파트 디자인 창을 이름으로 바로 넣기(고급) — 예 pd thin_pad length:20 t1:2', 'Run any Part Design dialog by name (advanced) — e.g. pd thin_pad length:20 t1:2'], async o => {
    const a = String(o.pos[0] || 'list').toLowerCase(), ids = (window.PartDesign && PartDesign.dialogs) || [];
    if (a === 'list') return { text: ids.map(x => x.replace(/^pd_/, '')).join(' ') };
    if (a === 'fields') { const id = 'pd_' + String(o.pos[1] || '').replace(/^pd_/, ''); return { text: id + ' ' + JSON.stringify(pdModel(id)).replace(/"/g, '').replace(/,/g, ', ').replace(/:/g, ': ') }; }
    const id = 'pd_' + a.replace(/^pd_/, ''); if (!ids.includes(id)) throw ERR(`pd: "${a}" 창이 없습니다 — pd list`, `pd: no dialog "${a}" — pd list`);
    posSketch(o, 'sketch'); return pdRun('pd ' + a, id, o, {});
  });

  // ---------------------------------------------------------------- GSD (gsd.js 창 정의를 그대로)
  const gsdG = () => (st().ext || {}).gsd || null;
  const item = s => { const G = gsdG(); const t = String(s).toLowerCase(); if (/^(xy|yz|zx)$/.test(t)) return G.items.find(i => i.name === t + ' plane') || { key: t, name: t + ' plane' };
    const it = G.items.find(i => String(i.name).toLowerCase() === t); if (!it) throw ERR(`"${s}" 이(가) 없습니다 — tree 로 이름을 확인하세요`, `"${s}" not found — use tree`); return it; };
  const gsdRun = async (v, id, o, alias) => {
    const spec = window.GSD && GSD.spec && GSD.spec[id]; if (!spec) throw ERR(`${v}: GSD 창 ${id} 이(가) 없습니다`, `${v}: no GSD dialog ${id}`);
    if (!gsdG()) throw ERR(`${v}: GSD 는 Part 문서에서 씁니다 — editpart Part1`, `${v}: GSD needs a Part — editpart Part1`);
    await leaveSketch();
    const F = spec.groups.flatMap(g => g.f).filter(f => f.k && !f.dis), v0 = { type: 0 };
    const val = x => (typeof x === 'function' ? x() : x);
    F.forEach(f => { v0[f.k] = f.t === 'num' ? val(f.v) : f.t === 'xyz' ? val(f.v).slice() : f.t === 'chk' ? false : f.t === 'opt' ? (f.v || 0) : f.t === 'pts' ? [] : (f.def ? f.def() || null : null); });
    v0._tans = {};
    const set = (k, s) => {
      const f = F.find(x => x.k === k); if (!f) throw ERR(`${v}: 모르는 값 "${k}" — gsd fields ${id.replace(/^gsd_/, '')}`, `${v}: unknown value "${k}" — gsd fields ${id.replace(/^gsd_/, '')}`);
      if (f.t === 'num') v0[k] = num(s, k);
      else if (f.t === 'xyz') { const m = String(s).split(',').map(Number); if (m.length !== 3 || !m.every(isFinite)) throw ERR(`${k}: x,y,z`, `${k}: x,y,z`); v0[k] = m; }
      else if (f.t === 'chk') v0[k] = !/^(0|false|no|off)$/i.test(s);
      else if (f.t === 'opt') { const n = /^\d+$/.test(s) ? +s : f.o.findIndex(x => x.toLowerCase().startsWith(String(s).toLowerCase())); if (n < 0) throw ERR(`${k}: ${f.o.join(' | ')}`, `${k}: ${f.o.join(' | ')}`); v0[k] = n; }
      else if (f.t === 'pts') v0[k] = String(s).split(',').filter(Boolean).map(item);
      else if (f.t === 'sel') { const it = item(s); if (f.accept && it.id != null && !f.accept(it)) throw ERR(`${k}: ${s} 은(는) 이 칸에 맞지 않습니다`, `${k}: ${s} does not fit here`); v0[k] = it; }
    };
    const kv = Object.assign({}, o.kv); if (kv.type !== undefined) { set('type', kv.type); delete kv.type; }
    for (const [k, s] of Object.entries(kv)) if (k !== 'other') set((alias && alias[k]) || k, s);
    if (spec.init) try { spec.init(v0, null, {}); } catch (e) { /* 창 전용 */ }
    // 12/18 성형해석: 글 명령 끝의 낱말 플래그(예: split … other / both)를 창의 켜기·끄기 값으로 — 'other' 처럼 창 칸이 아닌 단추 값도
    o.pos.forEach(t => { const k = String(t).toLowerCase(); if (k === 'other') v0.other = true; else { const f = F.find(x => x.k === k && x.t === 'chk'); if (f) v0[k] = true; } });
    if (o.kv.other !== undefined) { v0.other = !/^(0|false|no|off)$/i.test(o.kv.other); }
    // 창이 고를 때마다 하던 손질(예: Sweep 가이드가 Helix 면 Position profile 켜고 당김 방향 = 축)도 그대로
    if (spec.fix) try { spec.fix(v0, { spring: o.kv.position !== undefined || o.kv.ctrl !== undefined ? (v0.guide || {}).id : null, setv: (k, x) => { v0[k] = x; }, put: (k, it) => { v0[k] = it; }, focusSel: () => {} }); } catch (e) { /* 창 전용 */ }
    const shown = f => (!f.on || f.on.includes(v0.type || 0)) && (!f.when || f.when(v0));
    for (const f of F) {
      if (!shown(f)) continue;
      if (f.t === 'num' && ((f.min != null && v0[f.k] < f.min) || (f.max != null && v0[f.k] > f.max))) throw ERR(`${v}: ${f.k} 은(는) ${f.min} ~ ${f.max}`, `${v}: ${f.k} must be ${f.min} … ${f.max}`);
      if (f.t === 'sel' && f.need && !v0[f.k]) throw new Error(`${v}: ${f.k} — ${f.need}`);
    }
    const why = spec.check && spec.check(v0); if (why) throw new Error(`${v}: ${why}`);
    const a = spec.send(v0); SW.send({ t: 'gsd', c: spec.cmd, a }); SW.cmd(spec.cmd, a);
    return null;
  };
  const gsdFields = id => { const sp = GSD.spec[id]; if (!sp) throw ERR(`gsd: ${id} 없음 — gsd list`, `gsd: no ${id} — gsd list`);
    return sp.title + '\n' + sp.groups.flatMap(g => g.f).filter(f => f.k && !f.dis).map(f => `  ${f.k}: ${f.t === 'num' ? 'number' : f.t === 'sel' ? 'tree name' : f.t === 'pts' ? 'names a,b,…' : f.t === 'opt' ? f.o.slice(0, typeof f.n === 'number' ? f.n : f.o.length).map((x, i) => i + '=' + x).join(' | ') : f.t === 'xyz' ? 'x,y,z' : 'on/off'}  (${f.l || ''}${f.on ? ', type ' + f.on.join('/') : ''})`).join('\n'); };
  defCommand('gsd', 'GSD창', 'list | fields <창> | <창> 값:…', ['GSD 창을 이름으로 바로 넣기 — 예 gsd extrude profile:Sketch.1 l1:20, gsd fields sweep', 'Run any GSD dialog by name — e.g. gsd extrude profile:Sketch.1 l1:20, gsd fields sweep'], async o => {
    const a = String(o.pos[0] || 'list').toLowerCase(), ids = Object.keys((window.GSD && GSD.spec) || {});
    if (a === 'list') return { text: ids.map(x => x.replace(/^gsd_/, '')).join(' ') };
    if (a === 'fields') return { text: gsdFields('gsd_' + String(o.pos[1] || '').replace(/^gsd_/, '')) };
    return gsdRun('gsd ' + a, 'gsd_' + a.replace(/^gsd_/, ''), o);
  });
  // 많이 쓰는 GSD 는 이름만으로 (값 이름은 gsd fields <이름>)
  const G1 = (name, id, alias, pre) => o => { if (pre) pre(o); return gsdRun(name, id, o, alias); };
  const prof0 = k => o => { if (o.pos[0] && !o.kv[k]) o.kv[k] = o.pos[0]; };
  const profN = k => o => { if (o.kv[k]) return; const ns = o.pos.filter(q => /^[A-Za-z가-힣][\w가-힣]*\.\d+$/.test(q)); if (ns.length) { o.kv[k] = ns.join(','); o.pos = o.pos.filter(q => !ns.includes(q)); } };   // 12/31: join Extrude.1 Offset.1 처럼 이름을 여러 개 늘어놓아도(전: 첫 이름만 받아 「2개 이상」)
  defCommand('extrude', '돌출곡면', 'profile:Sketch.1 [l1:20] [l2:0] [ax:x|y|z] [dir:Line.1] [mirrored]', ['곡선·스케치를 밀어 곡면(Extrude)', 'Extruded surface from a curve/sketch'], G1('extrude', 'gsd_extrude', { length: 'l1', ax: 'ax' }, o => { prof0('profile')(o); if (o.kv.ax && /^[xyz]$/i.test(o.kv.ax)) o.kv.ax = String(' xyz'.indexOf(o.kv.ax.toLowerCase())); if (o.kv.mirrored === undefined && o.pos.includes('mirrored')) o.kv.mirrored = '1'; }));
  defCommand('revolve', '회전곡면', 'profile:Sketch.1 [a1:360] [a2:0] [ax:x|y|z] [axis:Line.1]', ['곡선을 축으로 돌려 곡면(Revolve)', 'Revolution surface'], G1('revolve', 'gsd_revolve', { angle: 'a1' }, o => { prof0('profile')(o); if (o.kv.axis && /^[xyz]$/i.test(o.kv.axis)) { o.kv.ax = o.kv.axis; delete o.kv.axis; }   /* 12/31: axis:z = ax:z */ if (o.kv.ax && /^[xyz]$/i.test(o.kv.ax)) o.kv.ax = String('xyz'.indexOf(o.kv.ax.toLowerCase())); }));
  defCommand('sweep', '스윕', 'profile:Sketch.1 guide:Helix.1 [ctrl:keep|pull] [position]  | type:circle center:Spline.1 radius:5', ['프로파일을 가이드 곡선 따라 곡면(Sweep, 스프링 = 원 + Helix)', 'Swept surface (spring = circle + Helix)'], G1('sweep', 'gsd_sweep', {}, o => { if (o.kv.ctrl) o.kv.ctrl = /^p/i.test(o.kv.ctrl) ? '1' : /^r|^s/i.test(o.kv.ctrl) ? '2' : '0'; if (o.pos.includes('position')) o.kv.position = '1'; }));
  defCommand('fill', '채우기', 'curves:Sketch.1[,Line.2…]', ['닫힌 둘레를 곡면으로 채우기(Fill)', 'Fill surface inside a closed boundary'], G1('fill', 'gsd_fill', {}, profN('curves')));
  defCommand('loft', '멀티섹션', 'secs:Sketch.1,Sketch.2[,…] [guides:…] [closed]', ['여러 단면을 잇는 곡면(Multi-Sections)', 'Multi-sections surface through sections'], G1('loft', 'gsd_multi_sections', { sections: 'secs' }, o => { if (o.pos.includes('closed')) o.kv.closed = '1'; profN('secs')(o); }));
  defCommand('join', '합치기', 'els:Extrude.1,Extrude.2[,…] [merge:0.001]', ['곡면·곡선 합치기(Join)', 'Join surfaces/curves'], G1('join', 'gsd_join', { elements: 'els' }, profN('els')));
  defCommand('helix', '나선', 'pt:Point.1 [axis:Line.1|ax:x|y|z] pitch:5 height:30 [orient:clockwise] [taper:0]', ['나선(Helix): 시작점 + 축, 반지름 = 점과 축 거리', 'Helix: start point + axis; radius = distance from the axis'], G1('helix', 'gsd_helix', { point: 'pt' }, o => { /* 12/31: helix Point.1 … · axis:z */ if (o.kv.pt == null && o.kv.point == null) { const q = o.pos.find(x => /^Point\.\d+$/i.test(x)); if (q) { o.kv.pt = q; o.pos = o.pos.filter(x => x !== q); } } if (o.kv.axis && /^[xyz]$/i.test(o.kv.axis)) { o.kv.ax = o.kv.axis; delete o.kv.axis; } if (o.kv.ax && /^[xyz]$/i.test(o.kv.ax)) o.kv.ax = String('xyz'.indexOf(o.kv.ax.toLowerCase())); }));
  defCommand('spline3d', '3D스플라인', 'pts:Point.1,Point.2,Point.3 [closed]', ['3D 점을 지나는 Spline(GSD)', '3D spline through points (GSD)'], G1('spline3d', 'gsd_spline', { points: 'pts' }, o => { if (o.pos.includes('closed')) o.kv.closed = '1'; const ps = o.pos.filter(q => /^Point\.\d+$/i.test(q)); if (o.kv.pts == null && o.kv.points == null && ps.length) { o.kv.pts = ps.join(','); o.pos = o.pos.filter(q => !ps.includes(q)); } })   /* 12/31: line3d 처럼 spline3d Point.1 Point.2 Point.3 도 */);
  defCommand('circle3d', '3D원', 'center:Point.1 radius:20 [support:xy] | type:2 a1:Point.1 a2:Point.2 a3:Point.3', ['3D 원(GSD)', '3D circle (GSD)'], G1('circle3d', 'gsd_circle_3d', { r: 'radius' }));
  defCommand('sphere', '구', '[c:0,0,0] radius:20', ['구 곡면', 'Sphere surface'], G1('sphere', 'gsd_sphere', { r: 'radius', center: 'center' }));
  defCommand('cylinder', '원통', '[c:0,0,0] radius:10 height:30 [ax:x|y|z]', ['원통 곡면', 'Cylinder surface'], G1('cylinder', 'gsd_cylinder', { r: 'radius', length: 'height', h: 'height' }, o => { if (o.kv.ax && /^[xyz]$/i.test(o.kv.ax)) o.kv.ax = String('xyz'.indexOf(o.kv.ax.toLowerCase())); }));
  defCommand('projection', '투영곡선', 'what:Sketch.1 support:Extrude.1 [type:1 dx:0 dy:0 dz:-1]', ['곡선·점을 곡면에 투영', 'Project a curve/point onto a surface'], G1('projection', 'gsd_projection', {}));
  defCommand('intersection', '교선', 'a:Extrude.1 b:Plane.1', ['두 형상의 교선', 'Intersection of two elements'], G1('intersection', 'gsd_intersection', {}));
  defCommand('boundary', '경계', 'surf:Extrude.1', ['곡면 둘레 곡선', 'Boundary curve of a surface'], G1('boundary', 'gsd_boundary', {}, prof0('surf')));
  defCommand('extrapolate', '연장', 'surf:Extrude.1 length:10 [bound:…]', ['곡면 늘리기', 'Extrapolate a surface'], G1('extrapolate', 'gsd_extrapolate', {}));
  defCommand('blend', '블렌드', 'c1:Line.1 c2:Line.2 [t1:1 t2:1]', ['두 곡선 사이 곡면(Blend)', 'Blend surface between two curves'], G1('blend', 'gsd_blend', {}));
  defCommand('spiral', '나선평면', '[center:Point.1] radius:5 pitch:3 turns:5', ['평면 위 나선(Spiral)', 'Planar spiral'], G1('spiral', 'gsd_spiral', {}));
  defCommand('connect', '곡선잇기', 'c1:Spline.1 c2:Spline.2', ['두 곡선 끝을 이음', 'Connect curve between two curve ends'], G1('connect', 'gsd_connect', {}));

  window.SWModelCmd = { skInfo, inSketch, skPoint: async (p, fix) => { sk('pt_coords', { x: p[0], y: p[1], fix: !!fix }); return hintOk('point'); },
    skChamfer: async (o) => { const p = pts(o, 'chamfer'); const d = kn(o, ['size', 's', 'd', '크기']) || 5;
      if (p.length === 2) { await skSelect(p); sk('chamfer', { sel: true, d }); } else if (p.length === 1) sk('chamfer', { x: p[0][0], y: p[0][1], tol: PICK(), d }); else throw ERR('chamfer(스케치): 꼭짓점 x,y 또는 두 선 위 점 2개 size:mm', 'chamfer (sketch): vertex x,y or 2 points on the lines, size:mm');
      return hintOk('chamfer'); },
    skCorner: o => corner(o) };
})();
