/* 52번 기획서: AI·사람 공통 글 명령 창 (스타웍스크래프트 CAD)
   - 상태줄 명령 칸(#power)에 "pad length=20" 처럼 쓰면 창 없이 실행하고 OK/ERR 글을 기록 칸에 돌려준다
   - window.SW.run(글) → Promise<{ok,msg,created,lines}>, SW.commands(), SW.tree(), SW.macro
   - 크롬 옆 AI(Claude in Chrome·Gemini)는 명령 칸에 글을 쳐 넣고 기록 칸(#swcmdlog)의 글을 읽는다
   - WebMCP(document.modelContext)가 있는 브라우저면 같은 명령을 도구로 등록한다(없으면 아무것도 안 함)
   규칙(46번): eval·동적 import 없음. 계산은 엔진(Rust) 명령 그대로, 여기서는 글 → 명령 번역과 결과 모으기만 */
(function () {
  'use strict';
  if (!window.SW || !SW.cmd) return;
  const $ = s => document.querySelector(s);
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);

  // ---------------------------------------------------------------- 엔진 상태 기다리기
  let nState = 0; const waiters = [];
  SW.onState(() => { nState++; waiters.slice().forEach(f => f()); });
  // 명령을 보낸 뒤: 상태가 한 번 이상 오고, 그 뒤 quiet ms 동안 조용하면 끝
  const settle = (quiet, max) => new Promise(ok => {
    const start = nState, t0 = performance.now(); let last = performance.now(), timer = null;
    const done = () => { const i = waiters.indexOf(on); if (i >= 0) waiters.splice(i, 1); clearInterval(timer); ok(); };
    const on = () => { last = performance.now(); };
    waiters.push(on);
    timer = setInterval(() => { const now = performance.now(); if ((nState > start && now - last >= quiet) || (nState === start && now - t0 > 500) || now - t0 > max) done(); }, 20);
  });
  const st = () => SW.state() || {};
  const msgNow = () => String(st().msg || ($('#msg') && $('#msg').textContent) || '');
  const flat = () => { const o = []; const k = n => { if (!n) return; o.push(n); (n.c || []).forEach(k); }; k(st().tree); return o; };
  const names = () => new Set(flat().map(n => n.label));
  const find = nm => { const s = String(nm).toLowerCase(); return flat().find(n => String(n.label).toLowerCase() === s) || null; };
  const BAD = /(없습니다|못|않|오류|실패|먼저|아직|아닙니다|안 됩니다|not |no |error|fail|cannot)/i;

  // ---------------------------------------------------------------- 글 해석
  // "pad Sketch.1 length=20 reverse" → {verb:'pad', pos:['Sketch.1'], kv:{length:'20', reverse:true}}
  const parse = line => {
    const toks = line.trim().match(/"[^"]*"|\S+/g) || [];
    const verb = (toks.shift() || '').toLowerCase(), pos = [], kv = {};
    toks.forEach(t => { t = t.replace(/^"|"$/g, ''); const m = /^([A-Za-z_가-힣]+)=(.*)$/.exec(t); if (m) kv[m[1].toLowerCase()] = m[2]; else pos.push(t); });
    return { verb, pos, kv };
  };
  const num = (v, what) => { const x = Number(String(v).replace(/mm$|°$|deg$/i, '')); if (!isFinite(x)) throw new Error(T(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`)); return x; };
  const pt = (v, what) => { const m = /^(-?[\d.]+),(-?[\d.]+)$/.exec(String(v || '')); if (!m) throw new Error(T(`${what}: 좌표는 x,y 꼴로 쓰세요 (예 0,0)`, `${what}: write a point as x,y (e.g. 0,0)`)); return [+m[1], +m[2]]; };
  const flag = (o, k) => o.kv[k] === undefined ? o.pos.some(p => p.toLowerCase() === k) : !/^(0|false|no|off)$/i.test(o.kv[k]);
  const firstNum = (o, keys, what) => { for (const k of keys) if (o.kv[k] !== undefined) return num(o.kv[k], what); const p = o.pos.find(p => /^-?[\d.]+(mm)?$/.test(p)); if (p !== undefined) return num(p, what); return null; };
  const need = (v, what) => { if (v === null || v === undefined) throw new Error(T(`${what} 값을 넣어 주세요`, `${what} is required`)); return v; };
  const featId = (nm, kinds) => { const n = find(nm); if (!n || typeof n.id !== 'number') throw new Error(T(`트리에 "${nm}" 이(가) 없습니다 — tree 로 이름을 확인하세요`, `"${nm}" is not in the tree — use "tree" to list names`)); if (kinds && !kinds.test(n.label)) throw new Error(T(`"${nm}" 은(는) 여기에 쓸 수 없습니다`, `"${nm}" cannot be used here`)); return n.id; };

  // 스케치 찍기: 이 명령 창으로 찍은 점은 기억해 두고, 같은 점이면 그 점에 붙인다(닫힌 윤곽). 새 점은 격자에 끌리지 않게(shift)
  let skPts = [];
  const sk = (op, o) => SW.send(Object.assign({ t: 'sk', op }, o || {}));
  const skClick = p => { const same = skPts.some(q => Math.abs(q[0] - p[0]) < 1e-6 && Math.abs(q[1] - p[1]) < 1e-6);
    if (!same) skPts.push(p); sk('click', { x: p[0], y: p[1], tol: 1e-3, ctrl: false, shift: !same }); };
  const inSketch = () => st().wb === 'sk';
  const needSketch = v => { if (!inSketch()) throw new Error(T(`${v}: 먼저 sketch xy (또는 yz·zx) 로 스케치에 들어가세요`, `${v}: enter a sketch first (sketch xy | yz | zx)`)); };
  const noDoc = () => !(st().docs && st().docs.length);

  // ---------------------------------------------------------------- 명령 표
  // run(o) 은 엔진에 보낼 일을 하고, 기다릴 시간(ms)을 돌려줄 수 있다. 글만 돌려주는 명령은 {text}
  const C = [];
  const def = (name, ko, args, desc, run, more) => C.push(Object.assign({ name, ko, args, desc, run }, more || {}));
  const VIEWS = { iso: 'Iso', front: 'Front', back: 'Back', top: 'Top', bottom: 'Bottom', left: 'Left', right: 'Right', 정면: 'Front', 윗면: 'Top', 등각: 'Iso' };

  def('help', '도움말', '[명령]', ['명령 목록·쓰는 법', 'List commands / usage'], o => ({ text: help(o.pos[0]) }), { read: true });
  def('tree', '트리', '', ['트리 이름 목록', 'List tree names'], () => ({ text: treeText() }), { read: true });
  def('sel', '선택', '', ['지금 고른 것', 'Current selection'], () => { const s = SW.selection(); const n = st().sel != null ? flat().find(x => x.id === st().sel) : null; return { text: s.length ? s.map(x => x.label).join(', ') : n ? n.label : T('(고른 것 없음)', '(nothing selected)') }; }, { read: true });
  def('measure', '측정', '', ['고른 바디의 체적·면적·무게중심', 'Volume/area/CoG of selection'], async () => { SW.cmd('MeasureSelected'); await settle(120, 1500); const m = (st().ext || {}).measure; const r3 = v => Array.isArray(v) ? v.map(x => +(+x).toFixed(3)) : v; return { text: m ? T(`체적 ${(+m.vol).toFixed(3)} mm³, 면적 ${(+m.area).toFixed(3)} mm², 무게중심 ${r3(m.cog)}, 크기 ${r3(m.size)}`, `volume ${(+m.vol).toFixed(3)} mm³, area ${(+m.area).toFixed(3)} mm², CoG ${r3(m.cog)}, size ${r3(m.size)}`) + (m.items ? ' [' + m.items.map(i => i.name).join(', ') + ']' : '') : T('측정값이 없습니다 — 먼저 select 로 바디를 고르세요', 'No measurement — select a body first') }; }, { read: true });
  def('state', '상태', '', ['작업대·문서·메시지(JSON)', 'Workbench/docs/message (JSON)'], () => { const s = st(); return { text: JSON.stringify({ wb: s.wb, docs: s.docs, active: s.active, sel: s.sel, msg: s.msg, dlg: s.dlg ? s.dlg.kind : null }) }; }, { read: true });

  def('new', '새', 'part | product', ['새 문서', 'New document'], o => { const k = (o.pos[0] || 'part').toLowerCase(); SW.cmd(/product|프로덕트|어셈블리/.test(k) ? 'NewProduct' : 'NewDocument'); });
  def('undo', '되돌리기', '', ['한 단계 되돌리기', 'Undo'], () => SW.cmd('Undo'));
  def('redo', '다시', '', ['다시 하기', 'Redo'], () => SW.cmd('Redo'));
  def('fit', '맞춤', '', ['모두 화면에 맞추기', 'Fit all'], () => SW.cmd('FitAll'));
  def('view', '보기', 'iso|front|back|top|bottom|left|right', ['보는 방향', 'View direction'], o => { const v = VIEWS[(o.pos[0] || 'iso').toLowerCase()]; if (!v) throw new Error(T('보기: iso·front·back·top·bottom·left·right 중 하나', 'view: iso|front|back|top|bottom|left|right')); SW.cmd('SetViewPreset', v); });
  def('shade', '음영', '', ['음영', 'Shading'], () => SW.cmd('SetDisplayMode', 'Shading'));
  def('edges', '모서리', '', ['음영+모서리', 'Shading with edges'], () => SW.cmd('SetDisplayMode', 'ShadingWithEdges'));
  def('wire', '선', '', ['와이어프레임', 'Wireframe'], () => SW.cmd('SetDisplayMode', 'Wireframe'));
  def('workbench', '작업대', 'part|gsd|assembly|drafting', ['작업대 바꾸기', 'Switch workbench'], o => { const k = (o.pos[0] || '').toLowerCase(); const m = { part: 'pd', partdesign: 'pd', gsd: 'gsd', assembly: 'asm', asm: 'asm', drafting: 'drw', drawing: 'drw' }[k]; if (!m) throw new Error('workbench: part | gsd | assembly | drafting'); window.setWB(m); });

  def('select', '고르기', '<이름>', ['트리에서 고르기', 'Select a tree item'], o => SW.cmd('SelectFeature', featId(need(o.pos[0], T('이름', 'name')))));
  def('hide', '숨기기', '<이름>', ['감추기/보이기 바꾸기', 'Toggle visibility'], o => SW.cmd('ToggleFeatureVisibility', featId(need(o.pos[0], T('이름', 'name')))));
  def('show', '보이기', 'all', ['모두 보이기', 'Show all'], () => SW.cmd('SetAllVisible'));
  def('delete', '지우기', '<이름>', ['트리 항목 지우기', 'Delete a feature'], o => SW.cmd('DeleteFeature', featId(need(o.pos[0], T('이름', 'name')))));
  def('edit', '수정', '<이름>', ['피처 수정 창 열기', 'Open the feature edit dialog'], o => SW.cmd('EditFeature', featId(need(o.pos[0], T('이름', 'name')))));

  def('sketch', '스케치', 'xy|yz|zx', ['기준 평면에 스케치 들어가기', 'Enter a sketch on a reference plane'], async o => {
    const p = (o.pos[0] || 'xy').toUpperCase(); const named = !/^(XY|YZ|ZX)$/.test(p) ? find(o.pos.join(' ')) : null;
    if (!/^(XY|YZ|ZX)$/.test(p) && !(named && typeof named.id === 'number')) throw new Error(T('sketch: xy·yz·zx 또는 트리의 평면 이름(Plane.1)', 'sketch: xy | yz | zx | a plane name in the tree (Plane.1)'));
    if (noDoc()) { SW.cmd('NewDocument'); await settle(120, 2000); }
    if (inSketch()) { SW.cmd('ExitSketcher'); await settle(120, 2000); }
    skPts = [];
    if (named) { SW.cmd('SelectFeature', named.id); await settle(120, 1500); SW.cmd('SketchCommand'); } else SW.cmd('EnterSketcher', p);
  });
  def('line', '선', 'x,y x,y [x,y …]', ['스케치 선(점을 이어 그림)', 'Sketch line(s) through points'], o => {
    needSketch('line'); const ps = o.pos.map((v, i) => pt(v, T(`${i + 1}번째 점`, `point ${i + 1}`))); if (ps.length < 2) throw new Error(T('line: 점이 두 개 이상 필요합니다', 'line: needs 2+ points'));
    for (let i = 0; i + 1 < ps.length; i++) { sk('tool', { name: 'Line', sticky: false }); skClick(ps[i]); skClick(ps[i + 1]); }
    sk('tool', { name: 'Select' });
  }, { done: o => T(`선 ${o.pos.length - 1}개`, `${o.pos.length - 1} line(s)`) });
  def('rect', '사각형', 'x,y x,y', ['스케치 사각형(대각 두 점)', 'Sketch rectangle (two corners)'], o => {
    needSketch('rect'); const a = pt(o.pos[0], T('첫 점', 'corner 1')), b = pt(o.pos[1], T('둘째 점', 'corner 2'));
    sk('tool', { name: 'Rectangle', sticky: false }); skClick(a); skClick(b); skPts.push([a[0], b[1]], [b[0], a[1]]); sk('tool', { name: 'Select' });
  }, { done: o => T(`사각형 ${o.pos[0]} ~ ${o.pos[1]}`, `rectangle ${o.pos[0]} - ${o.pos[1]}`) });
  def('circle', '원', 'x,y r=반지름', ['스케치 원', 'Sketch circle'], o => {
    needSketch('circle'); const c = pt(o.pos[0], T('중심', 'center')); const r = need(firstNum({ kv: o.kv, pos: o.pos.slice(1) }, ['r', 'radius', '반지름'], 'r'), 'r');
    if (o.kv.d !== undefined) throw new Error(T('circle: 지름 대신 r=반지름 으로 쓰세요', 'circle: use r=radius'));
    sk('tool', { name: 'Circle', sticky: false }); skClick(c); sk('click', { x: c[0] + r, y: c[1], tol: 1e-3, ctrl: false, shift: true }); sk('tool', { name: 'Select' });
  }, { done: o => T(`원 중심 ${o.pos[0]}`, `circle at ${o.pos[0]}`) });
  def('exit', '나가기', '', ['스케치에서 나가기', 'Exit sketch'], () => { if (!inSketch()) throw new Error(T('스케치 안이 아닙니다', 'Not in a sketch')); SW.cmd('ExitSketcher'); });

  def('pad', '패드', 'length=mm [reverse] [mirrored]', ['마지막 스케치를 돌출', 'Extrude the last sketch'], async o => {
    if (inSketch()) { SW.cmd('ExitSketcher'); await settle(120, 2000); }
    const L = need(firstNum(o, ['length', 'l', '길이'], 'length'), 'length'); if (!(L > 0)) throw new Error(T('pad: 길이는 0보다 커야 합니다', 'pad: length must be > 0'));
    SW.cmd('CommitPad', { length: L, mirrored: flag(o, 'mirrored'), reverse: flag(o, 'reverse') });
  });
  def('pocket', '포켓', '[Sketch.N] depth=mm [through] [reverse]', ['스케치로 파내기', 'Cut with a sketch'], async o => {
    if (inSketch()) { SW.cmd('ExitSketcher'); await settle(120, 2000); }
    const skn = o.pos.find(p => /^sketch/i.test(p)); const through = flag(o, 'through');
    const d = through ? 0 : need(firstNum(o, ['depth', 'd', '깊이'], 'depth'), 'depth');
    SW.cmd('ApplyPocket', { sketch: skn ? featId(skn, /^Sketch/i) : null, depth: d, reverse: flag(o, 'reverse'), mirrored: flag(o, 'mirrored'), through });
  });
  def('hole', '구멍', 'd=지름 depth=mm [x=..] [y=..] [four]', ['바디 윗면에 구멍', 'Hole on the active body'], o => {
    SW.cmd('ApplyHoleToActive', { diameter: need(firstNum(o, ['d', 'diameter', '지름'], 'd'), 'd'), depth: need(firstNum({ kv: o.kv, pos: [] }, ['depth', '깊이'], 'depth'), 'depth'), x: o.kv.x !== undefined ? num(o.kv.x, 'x') : 0, y: o.kv.y !== undefined ? num(o.kv.y, 'y') : 0, four_corners: flag(o, 'four') });
  });
  def('fillet', '필렛', 'r=mm', ['바디 모서리 둥글리기', 'Fillet the active body edges'], o => SW.cmd('ApplyFilletToActive', { radius: need(firstNum(o, ['r', 'radius', '반지름'], 'r'), 'r') }));
  def('chamfer', '챔퍼', 'size=mm', ['바디 모서리 모따기', 'Chamfer the active body edges'], o => SW.cmd('ApplyChamferToActive', { size: need(firstNum(o, ['size', 's', '크기'], 'size'), 'size') }));
  def('shell', '쉘', 't=mm', ['바디 속 비우기', 'Shell the active body'], o => SW.cmd('ApplyShellToActive', { thickness: need(firstNum(o, ['t', 'thickness', '두께'], 't'), 't') }));

  const gsd = (c, a) => { SW.send({ t: 'gsd', c, a }); SW.cmd(c, a); };
  const xyz = (v, what) => { const m = /^(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/.exec(String(v || '')); if (!m) throw new Error(T(`${what}: x,y,z 꼴로 쓰세요 (예 10,20,30)`, `${what}: write x,y,z (e.g. 10,20,30)`)); return [+m[1], +m[2], +m[3]]; };
  def('point', '점', 'x,y,z', ['3D 점(GSD)', '3D point (GSD)'], o => { const p = xyz(o.pos[0], 'point'); gsd('GsdPoint', { type: 0, x: p[0], y: p[1], z: p[2] }); });
  def('line3d', '선3d', 'Point.A Point.B', ['두 점을 잇는 3D 선(GSD)', '3D line through two points (GSD)'], o => gsd('GsdLine', { type: 0, i1: featId(need(o.pos[0], T('첫 점', 'point 1'))), i2: featId(need(o.pos[1], T('둘째 점', 'point 2'))), start: 0, end: 0 }));
  def('plane', '평면', 'xy|yz|zx|Plane.N offset=mm', ['띄운 평면(GSD)', 'Offset plane (GSD)'], o => { const r = need(o.pos[0], T('기준 평면', 'reference plane')); const off = need(firstNum({ kv: o.kv, pos: o.pos.slice(1) }, ['offset', '거리'], 'offset'), 'offset');
    gsd('GsdPlane', { type: 0, ref: /^(xy|yz|zx)$/i.test(r) ? r.toLowerCase() : featId(r), offset: Math.abs(off), reverse: off < 0 }); });

  // ---- 어셈블리 (53번, 12/11 대표님 "어셈블리에서도 글로"). Product 문서에서만. 면을 찍어야 하는 구속(Contact·Coincidence·Offset·Angle)은 아직 글로 못 함
  const asmOp = (op, o) => SW.send(Object.assign({ t: 'asm', op }, o || {}));
  const isProd = () => { const s = st(); const k = (s.docKinds || {})[s.active]; return k ? k === 'prod' : /^Product/.test(String((s.tree || {}).label || '')); };
  const needProd = v => { if (!isProd()) throw new Error(T(`${v}: Product(조립) 문서에서 쓰는 명령입니다 — back 으로 조립으로 돌아가거나 new product`, `${v}: works in a Product (assembly) — use back or new product`)); };
  const findComp = nm => { const s = String(nm).toLowerCase(); return find(nm) || flat().find(n => { const m = /^(.*?) \((.*)\)$/.exec(String(n.label)); return m && (m[1].toLowerCase() === s || m[2].toLowerCase() === s); }) || null; };
  const compId = nm => { const n = findComp(nm); if (!n) throw new Error(T(`트리에 "${nm}" 이(가) 없습니다 — tree 로 이름을 확인하세요`, `"${nm}" is not in the tree — use "tree"`)); const id = n.comp != null ? +n.comp : typeof n.id === 'number' ? n.id : +String(n.id).replace(/\D/g, ''); if (!isFinite(id)) throw new Error(T(`"${nm}" 은(는) 부품이 아닙니다`, `"${nm}" is not a component`)); return id; };
  const pickComp = nm => { const id = compId(nm); SW.cmd('SelectFeature', id); asmOp('pickInst', { inst: id }); return id; };
  const compArg = o => need(o.pos[0], T('부품 이름', 'component name'));
  def('newpart', '새부품', '[enter]', ['조립 안에 새 Part (enter = 바로 고치기)', 'New Part inside the Product (enter = edit it now)'], o => { needProd('newpart'); asmOp('newIn', { enter: flag(o, 'enter') || flag(o, '편집') }); });
  def('editpart', '부품편집', '<부품이름>', ['조립 안 부품을 제자리에서 고치기(Part Design)', 'Edit a component in place (Part Design)'], o => { needProd('editpart'); pickComp(compArg(o)); asmOp('enterPart', { wb: 'PartDesign' }); });
  def('back', '조립으로', '', ['부품 편집을 마치고 조립(Product)으로', 'Return from part editing to the Product'], () => SW.cmd('AsmBack'));
  def('fix', '고정', '<부품이름>', ['부품 고정(Fix)', 'Fix a component'], o => { needProd('fix'); pickComp(compArg(o)); SW.cmd('AsmStartCommand', 'Fix'); });
  def('fixtogether', '함께고정', '<부품> <부품> …', ['부품들을 지금 자리 그대로 묶기', 'Fix components together as they are'], o => { needProd('fixtogether'); if (o.pos.length < 2) throw new Error(T('부품을 둘 이상 쓰세요', 'name two or more components')); SW.cmd('AsmFixTogether', o.pos.map(compId)); });
  def('multi', '여러개', '<부품> count=N spacing=mm axis=x|y|z', ['부품을 같은 간격으로 여러 개(Multi Instantiation)', 'Copy a component N times at a spacing'], o => { needProd('multi'); pickComp(compArg(o));
    const count = Math.round(need(firstNum({ kv: o.kv, pos: [] }, ['count', '개수', 'n'], 'count'), 'count')), spacing = need(firstNum({ kv: o.kv, pos: [] }, ['spacing', '간격', 'gap'], 'spacing'), 'spacing');
    const axis = { x: 0, y: 1, z: 2 }[String(o.kv.axis || o.kv['방향'] || 'x').toLowerCase()]; if (axis === undefined) throw new Error('axis: x | y | z');
    SW.cmd('AsmMultiInstantiate', { count, spacing, axis }); });
  def('explode', '분해', '[coef=1.2] | off', ['분해 장면(자동) 켜기·끄기', 'Auto exploded view on/off'], o => { needProd('explode'); if (flag(o, 'off') || flag(o, '끄기')) asmOp('sceneOff'); else asmOp('sceneNew', { auto: true, coef: firstNum(o, ['coef', '배율'], 'coef') || 1.2 }); });
  def('subproduct', '하위조립', '', ['조립 안에 하위 Product', 'New sub-Product inside the Product'], () => { needProd('subproduct'); SW.cmd('NewProduct'); });
  // 12/11 V225 3D 스캔: 프로젝트 폴더 → 세션 최종본만 → 마커 정렬 → STL 하나 (파일 창은 사람 클릭 또는 대화 창 use_files 가 채움)
  def('scanproject', '스캔조립', '', ['3D 스캔 프로젝트 폴더 고르기 → 마커로 자동 조립 → STL 하나 저장', 'Pick a 3D scan project folder → auto-assemble by markers → save one STL'], () => { if (!window.SWScan || !SWScan.scanProject) throw new Error(T('3D 스캔 모듈이 없습니다', '3D Scan module missing')); SWScan.scanProject.folder(); return { text: T('폴더 고르기 창을 열었습니다 — 고르면 자동으로 정렬·저장합니다', 'Folder dialog opened — assembly runs after you pick') }; });
  def('scanstate', '스캔조립상태', '', ['스캔 조립 진행·결과(세션·맞춤 방법·오차)', 'Scan assembly progress/result'], () => { if (!window.SWScan || !SWScan.scanProject) return { text: '-' }; return { text: JSON.stringify(SWScan.scanProject.state()) }; }, { read: true });
  // 12/11 V226 한 바퀴 이음매 보정 · Claude 검토 묶음 (스캔 고치기 창이 열려 있어야 함)
  def('scanseam', '스캔이음매', '[axis=auto|x|y|z] [seam=각도] [dedup=on|off]', ['한 바퀴 스캔 이음매 단차 보정(고치기 창의 스캔)', 'Fix the loop seam step of the scan in the edit window'], async o => { if (!window.SWScan || !SWScan.seam) throw new Error(T('3D 스캔 모듈이 없습니다', '3D Scan module missing')); if (!SWScan.edit.state().on) throw new Error(T('먼저 스캔 고치기 창을 여십시오(sc_edit)', 'Open the scan edit window first (sc_edit)'));
    const ax = String(o.kv && o.kv.axis || 'auto').toLowerCase(), sm = o.kv && o.kv.seam, dd = String(o.kv && o.kv.dedup || 'on').toLowerCase();
    const r = await SWScan.seam.run({ axis: { x: 1, y: 2, z: 3 }[ax] || 0, seam: sm == null ? '' : String(sm), dedup: !/^(off|0|no|끄기)$/.test(dd) }); return { text: JSON.stringify(r && (r.err ? { error: r.err } : { open_overlap: r.open, overlap_deg: r.overlap, seam_deg: r.seam, radius: r.radius, step_before_rms: r.before[0], step_after_rms: r.after[0], loop_rot_deg: r.rot, loop_trans_mm: r.trans, level_rms: r.lv, removed: r.deleted })) }; });
  def('scanreview', '스캔검토', '[project]', ['검토 묶음 zip 저장(5천·2만·8만 면 + 네 방향 그림 + 수치)', 'Save review pack zip (5k/20k/80k faces + 4 views + numbers)'], async o => { if (!window.SWScan || !SWScan.review) throw new Error(T('3D 스캔 모듈이 없습니다', '3D Scan module missing')); const r = await (o.pos[0] === 'project' ? SWScan.review.project() : SWScan.review.edit()); return { text: r ? JSON.stringify({ file: r.file, bytes: r.bytes, files: r.files }) : '-' }; });
  // 12/11 V227 Creality to Claude: 구멍·형상 복원 + AI JSON 명령(지침서 ext/scan/ai_guide.md)
  const needEd = () => { if (!window.SWScan || !SWScan.holes) throw new Error(T('3D 스캔 모듈이 없습니다', '3D Scan module missing')); if (!SWScan.edit.state().on) throw new Error(T('먼저 스캔 고치기 창을 여십시오(sc_edit 또는 c2c)', 'Open the scan edit window first (sc_edit or c2c)')); };
  def('c2c', '크리얼리티', '', ['Creality to Claude 창 열기(폴더 고르기 → AI 수정)', 'Open Creality to Claude (pick folder → AI repair)'], () => { if (!window.SWScan || !SWScan.c2c) throw new Error(T('3D 스캔 모듈이 없습니다', '3D Scan module missing')); SWScan.c2c.open(); return { text: T('Creality to Claude 창을 열었습니다', 'Creality to Claude opened') }; });
  def('c2cfind', '스캔찾기', '<폴더이름>', ['기억한 스캔 뿌리 폴더에서 이름으로 찾아 넣기(예: CTT-02)', 'Find a scan project by name under the remembered root (e.g. CTT-02)'], async o => { if (!window.SWScan || !SWScan.c2c) throw new Error(T('3D 스캔 모듈이 없습니다', '3D Scan module missing')); const r = await SWScan.c2c.byName(o.pos.join(' ')); return { text: JSON.stringify(r) }; });
  def('scaninfo', '스캔요약', '', ['고치는 스캔 요약 JSON(크기·구멍 목록·조건)', 'Summary JSON of the scan being edited (size, holes, conditions)'], async () => { needEd(); return { text: JSON.stringify(await SWScan.ai.summary()) }; }, { read: true });
  def('scanholes', '스캔구멍', '', ['구멍 찾기(번호·크기·사각 W×H)', 'Find holes (id, size, rect W×H)'], async () => { needEd(); const L = await SWScan.holes.find(); return { text: JSON.stringify((L || []).filter(h => !h.border).map(h => ({ id: h.id, size: +h.diam.toFixed(2), rect: h.rect.map(v => +v.toFixed(2)), c: h.c.map(v => +v.toFixed(2)) }))) }; });
  def('scanfill', '스캔메움', '[id] [max=15] [mode=auto|flat|curved|smooth]', ['구멍 메우기(번호 없으면 max 이하 모두)', 'Fill holes (all ≤ max if no id)'], async o => { needEd(); const id = o.pos.find(p => /^\d+$/.test(p)); const r = await SWScan.holes.fill(id == null ? null : +id, o.kv.mode || 'auto', id == null ? +(o.kv.max || 15) : 0); return { text: JSON.stringify(r ? { filled: r.n, added: r.added, modes: r.modes } : null) }; });
  def('scanrect', '스캔사각', 'id=<번호> [w=] [h=] [depth=2]', ['구멍을 메운 뒤 정확한 사각 구멍으로 뚫기', 'Fill a hole, then cut an exact rectangle'], async o => { needEd(); const r = await SWScan.holes.rect({ id: o.kv.id != null ? +o.kv.id : null, w: +o.kv.w || 0, h: +o.kv.h || 0, depth: +o.kv.depth || 2 }); return { text: JSON.stringify(r && { w: r.w, h: r.h, removed: r.removed }) }; });
  def('scanflat', '스캔평면', '', ['고른 곳을 평면으로 펴기', 'Flatten the selection to a plane'], async () => { needEd(); return { text: JSON.stringify(await SWScan.holes.flat()) }; });
  def('scanedges', '스캔R', '', ['모서리마다 R 재기(solid 로 정한 모델, 원본 단면)', 'Measure edge radii (model from solid, scan sections)'], async () => { if (!window.SWScan) throw new Error('scan'); return { text: JSON.stringify(await SWScan.recon.edges({})) }; });
  def('scansnap', '스캔각도', '[apply] [nodraft]', ['각도 맞춤 표(수평·수직 ±3° → 30/45/60 ±2° → 1°, 벽 구배 0/1/2/3/5°). apply = 모델에 반영', 'Snap angles (H/V ±3° → 30/45/60 ±2° → 1°, draft 0/1/2/3/5°); apply = use them'], async o => { if (!window.SWScan) throw new Error('scan'); const f = w => o.pos.includes(w) || o.kv[w]; const r = await SWScan.recon.snap({ apply: !!f('apply'), nodraft: !!f('nodraft') }); return { text: r.report }; });
  def('scancrown', '스캔활구배', '[cell=10]', ['활 구배(면 솟음·처짐, 구역별 평균) + 반영 모델', 'Crown (bulge/sag per face, zone averages) + model'], async o => { if (!window.SWScan) throw new Error('scan'); const r = await SWScan.recon.crown({ cell: +(o.kv.cell || o.pos[0]) || 10 }); return { text: r.report }; });
  def('scanalign', '스캔정렬', '[save]', ['좌표 정렬: 밑면 Z=0, 긴 쪽 X, 원점 바닥 모서리 → _aligned 부품', 'Align: bottom Z=0, long side X → _aligned parts'], async o => { if (!window.SWScan) throw new Error('scan'); return { text: JSON.stringify(await SWScan.recon.align({ save: o.pos.includes('save') })) }; });
  def('scanpattern', '스캔배열', 'x,y x,y … [box=xmin,ymin,xmax,ymax]', ['반복 형상 분석(직선·원형 PCD·등비·불규칙, 빠진 자리·옮긴 구멍)', 'Pattern analysis (linear, circular PCD, geometric, irregular)'], async o => { if (!window.SWScan) throw new Error('scan'); const r = await SWScan.recon.pattern({ points: o.pos.join(';'), box: o.kv.box }); return { text: r.report }; });
  def('airules', 'AI지침', '', ['CAD 에 들어 있는 스타웍스 설계 지침 묶음 보기', 'Show the Starworks design rules built into the CAD'], async () => { if (!window.SWAIRules) throw new Error('rules'); return { text: await SWAIRules.text() }; });
  def('scandeform', '스캔변형', '[cell=10]', ['변형 보고 + 변형 반영 둘째 모델(부품)', 'Deformation report + deformed second model (component)'], async o => { if (!window.SWScan) throw new Error('scan'); const r = await SWScan.recon.deform({ cell: +(o.kv.cell || o.pos[0]) || 10 }); return { text: JSON.stringify(Object.assign({}, r, { report: undefined })) + '\n' + r.report }; });
  def('scanops', '스캔명령', '<JSON>', ['AI 답 JSON {"ops":[...]} 실행(지침서 형식)', 'Run an AI answer JSON {"ops":[...]} (guide format)'], async o => { needEd(); const r = await SWScan.ops(o.raw.replace(/^\S+\s*/, '')); return { text: JSON.stringify(r) }; }, { raw: true });

  def('cmd', '명령', '<엔진명령> [JSON]', ['엔진 명령 직접(고급)', 'Raw engine command (advanced)'], o => { const raw = o.raw.replace(/^\S+\s+\S+\s*/, ''); SW.cmd(need(o.pos[0], 'name'), raw ? JSON.parse(raw) : null); }, { raw: true });
  def('ipc', 'ipc', '<JSON>', ['매크로가 기록한 한 줄(고급)', 'One recorded macro line (advanced)'], o => { const v = JSON.parse(o.raw.replace(/^\S+\s*/, '')); SW.send(v); }, { raw: true });
  def('wait', '기다림', 'ms', ['잠시 기다리기', 'Wait'], o => new Promise(ok => setTimeout(ok, Math.min(10000, num(o.pos[0] || 300, 'ms')))));
  def('macro', '매크로', 'start|stop|save|open|play|show', ['명령 기록·저장·재실행', 'Record / save / replay commands'], o => macroCmd(o), { read: true });

  const byName = {}; C.forEach(c => { byName[c.name] = c; byName[c.ko] = c; });
  Object.assign(byName, { 패드: byName.pad, 포켓: byName.pocket, 사각: byName.rect, rectangle: byName.rect, ls: byName.tree, '?': byName.help, del: byName.delete, 지움: byName.delete });

  const help = w => {
    if (w && byName[w.toLowerCase()]) { const c = byName[w.toLowerCase()]; return `${c.name} (${c.ko}) ${c.args} — ${T(c.desc[0], c.desc[1])}`; }
    return T('명령 (한 줄에 ; 로 여러 개):', 'Commands (separate with ;):') + '\n' + C.map(c => `  ${c.name} ${c.args}  — ${T(c.desc[0], c.desc[1])}`).join('\n') +
      T('\n예) sketch xy; rect 0,0 100,50; pad length=20; fillet r=3', '\ne.g. sketch xy; rect 0,0 100,50; pad length=20; fillet r=3');
  };
  const treeText = () => { const o = []; const k = (n, d) => { if (!n || /^ch:/.test(String(n.id))) return; o.push('  '.repeat(d) + n.label + (n.hid ? T(' (숨김)', ' (hidden)') : '')); (n.c || []).forEach(c => k(c, d + 1)); }; k(st().tree, 0); return o.join('\n'); };

  // ---------------------------------------------------------------- 실행
  let busy = Promise.resolve();
  // 브라우저판: 엔진(WASM)이 다 켜지기 전에 온 명령은 기다렸다가 실행한다 (켜지기 전엔 상태가 없어 OK 만 뜨고 실제로는 안 되던 문제)
  const sleep = ms => new Promise(ok => setTimeout(ok, ms));
  const engineWait = async () => {
    if (!window.SWWEB) return null;                       // PC 설치판은 바로 실행
    const t0 = performance.now(), ko = !SWWEB.ready && !SWWEB.dead;
    if (ko) log({ line: T('(엔진 켜는 중)', '(engine starting)'), ok: true, msg: T('엔진이 켜질 때까지 기다렸다가 실행합니다', 'Waiting for the engine to start') });
    while (!SWWEB.ready && !SWWEB.dead && performance.now() - t0 < 90000) await sleep(200);
    if (SWWEB.dead) return T('엔진이 꺼졌습니다 — 페이지를 새로 고쳐 주세요', 'engine stopped — reload the page');
    if (!SWWEB.ready) return T('엔진이 아직 켜지는 중입니다 — 잠시 뒤 다시 입력하세요', 'engine is still starting — try again shortly');
    const t1 = performance.now(); while (nState === 0 && performance.now() - t1 < 5000) await sleep(100);   // 첫 상태(트리·작업대)가 올 때까지
    return null;
  };
  const runOne = async line => {
    const o = parse(line); o.raw = line.trim();
    if (!o.verb) return null;
    const c0 = byName[o.verb];
    if (!(c0 && c0.read) || o.verb === 'measure') { const w = await engineWait(); if (w) return { ok: false, msg: `${o.verb}: ${w}`, line }; }
    if (/^c:/.test(o.verb)) { SW.cmd('PowerCommand', line.trim()); await settle(150, 2000); return { ok: true, msg: msgNow(), line }; }   // 옛 c:pad 지름길 그대로
    const c = byName[o.verb];
    if (!c) return { ok: false, msg: T(`"${o.verb}" 은(는) 모르는 명령입니다 — help 로 목록을 보세요`, `Unknown command "${o.verb}" — type help`), line };
    const before = names(), m0 = msgNow(), n0 = nState;
    let r;
    try { r = await c.run(o); } catch (e) { const m = String(e.message || e); return { ok: false, msg: m.startsWith(o.verb + ':') ? m : `${o.verb}: ${m}`, line }; }
    if (r && r.text !== undefined) return { ok: true, msg: r.text, line, read: true };
    await settle(150, 3000);
    const created = [...names()].filter(n => !before.has(n) && !/^(연속선|Chain)/.test(n));
    const msg = msgNow(), changed = msg !== m0 || nState > n0;
    const ok = !(changed && BAD.test(msg) && !created.length);
    return { ok, msg: msg && msg !== m0 ? msg : (c.done ? c.done(o) : T('했습니다', 'done')), created, line };
  };
  // 여러 줄(; 또는 줄바꿈). ERR 가 나면 거기서 멈춘다
  const run = text => (busy = busy.then(async () => {
    // ; ·줄바꿈으로 나누되 JSON 괄호·따옴표 안은 나누지 않음(V227 scanops {JSON})
    const parts = []; { let cur = '', dep = 0, q = ''; for (const ch of String(text || '')) { if (q) { cur += ch; if (ch === q && cur[cur.length - 2] !== '\\') q = ''; continue; } if (ch === '"' && dep > 0) { q = ch; cur += ch; continue; } if (ch === '{' || ch === '[') dep++; else if ((ch === '}' || ch === ']') && dep > 0) dep--; if ((ch === ';' || ch === '\n') && dep === 0) { parts.push(cur); cur = ''; } else cur += ch; } parts.push(cur); }
    const lines = parts.map(s => s.trim()).filter(s => s && !/^#/.test(s));
    const out = []; let ok = true;
    for (const l of lines) { const r = await runOne(l); if (!r) continue; out.push(r); log(r); rec(l, r); if (!r.ok) { ok = false; break; } }
    const last = out[out.length - 1] || { msg: '' };
    return { ok, msg: last.msg, created: out.flatMap(r => r.created || []), lines: out };
  }).catch(e => ({ ok: false, msg: String(e && e.message || e), lines: [] })));

  // ---------------------------------------------------------------- 기록 칸 (상태줄 명령 칸 위로 펼침)
  const css = document.createElement('style');
  css.textContent = '#swcmdlog{position:fixed;right:16px;bottom:26px;width:min(560px,calc(100vw - 32px));max-height:40vh;overflow:auto;z-index:60;background:var(--field,#fff);color:var(--ink,#0f172a);' +
    'border:1px solid var(--line,#b9c4d6);box-shadow:0 4px 14px rgba(15,23,42,.18);font:12px/1.45 var(--mono,monospace);padding:4px 8px 6px;white-space:pre-wrap;user-select:text;-webkit-user-select:text}' +
    '#swcmdlog[hidden]{display:none}#swcmdlog .ok{color:var(--ok,#16a34a)}#swcmdlog .er{color:var(--cancel,#dc2626)}#swcmdlog .in{color:var(--ink-2,#475569)}' +
    '#swcmdlog .hd{display:flex;justify-content:space-between;font:11px var(--ui,sans-serif);color:var(--ink-2,#475569);border-bottom:1px solid var(--line,#b9c4d6);margin-bottom:3px;position:sticky;top:-4px;background:inherit}' +
    '#swcmdlog .hd button{border:0;background:none;cursor:pointer;padding:0 4px}';
  document.head.append(css);
  const box = document.createElement('div'); box.id = 'swcmdlog'; box.hidden = true; box.setAttribute('role', 'log'); box.setAttribute('aria-live', 'polite');
  box.setAttribute('aria-label', 'Command output'); document.body.append(box);
  const head = () => `<div class="hd"><span>${T('명령 결과 (help = 명령 목록)', 'Command output (help = list)')}</span><button title="${T('닫기', 'Close')}" data-x>×</button></div>`;
  box.innerHTML = head();
  box.addEventListener('click', e => { if (e.target.closest('[data-x]')) box.hidden = true; });
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const log = r => {
    box.hidden = false;
    const d = document.createElement('div');
    d.innerHTML = `<span class="in">&gt; ${esc(r.line)}</span>\n<span class="${r.ok ? 'ok' : 'er'}">${r.ok ? 'OK ' : 'ERR '}${esc(r.msg)}${r.created && r.created.length ? '  [+ ' + esc(r.created.join(', ')) + ']' : ''}</span>`;
    box.append(d); while (box.children.length > 41) box.children[1].remove();
    box.scrollTop = box.scrollHeight;
  };
  addEventListener('sw-lang', () => { const h = box.querySelector('.hd'); if (h) h.outerHTML = head(); });

  // ---------------------------------------------------------------- 명령 칸 연결 (옛 c: 지름길도 여기서 그대로 보냄)
  const inp = $('#power');
  const hist = []; let hi = 0;
  if (inp) {
    inp.placeholder = T('명령 (help)', 'command (help)');
    addEventListener('sw-lang', () => { inp.placeholder = T('명령 (help)', 'command (help)'); });
    inp.title = 'Starworks Craft CAD command line — e.g. sketch xy; rect 0,0 100,50; pad length=20';
    inp.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = inp.value.trim(); if (!v) return; e.preventDefault(); hist.push(v); hi = hist.length; inp.value = ''; runRec(v); }
      else if (e.key === 'ArrowUp') { if (hi > 0) inp.value = hist[--hi]; e.preventDefault(); }
      else if (e.key === 'ArrowDown') { inp.value = hi < hist.length - 1 ? hist[++hi] : (hi = hist.length, ''); e.preventDefault(); }
      else if (e.key === 'Escape') { box.hidden = true; inp.blur(); e.preventDefault(); }
    };
    inp.addEventListener('focus', () => { if (box.children.length > 1) box.hidden = false; });
  }

  // ---------------------------------------------------------------- 매크로: 명령 창 줄 + 화면에서 한 엔진 명령(ipc)을 기록
  const M = { on: false, lines: [] };
  const KEEP = /^(cmd|sk|part|gsd|asm|draft)$/;
  const ipc0 = window.ipc && window.ipc.postMessage;
  let fromRun = 0;
  if (ipc0) window.ipc.postMessage = s => { if (M.on && !fromRun) { try { const v = JSON.parse(s); if (KEEP.test(v.t) && !(v.t === 'cmd' && v.c === 'PowerCommand')) M.lines.push('ipc ' + s); } catch (e) {} } return ipc0.call(window.ipc, s); };
  const rec = (l, r) => { if (M.on && r.ok && !r.read && !/^macro\b/i.test(l)) M.lines.push(l); };
  // 명령 창으로 실행한 것은 글 줄로만 남기고, 그 사이 나간 ipc 는 겹쳐 적지 않는다
  const run0 = run;
  const runRec = text => { fromRun++; return run0(text).finally(() => { fromRun--; }); };
  async function macroCmd(o) {
    const k = (o.pos[0] || 'show').toLowerCase();
    if (k === 'start') { M.on = true; M.lines = []; return { text: T('매크로 기록 시작 — 명령 창과 화면 조작을 적습니다. macro stop 으로 끝', 'Recording — macro stop to end') }; }
    if (k === 'stop') { M.on = false; return { text: T(`기록 끝: ${M.lines.length} 줄 (macro save 로 저장)`, `Stopped: ${M.lines.length} lines (macro save)`) }; }
    if (k === 'show') return { text: M.lines.join('\n') || T('(기록 없음)', '(empty)') };
    if (k === 'save') { const body = '# Starworks Craft CAD macro\n' + M.lines.join('\n') + '\n'; SW.download((o.pos[1] || 'macro') + '.swm', 'text/plain', new TextEncoder().encode(body)); return { text: T('저장했습니다 (.swm)', 'Saved (.swm)') }; }
    if (k === 'open' || k === 'play') {
      let text = M.lines.join('\n');
      if (k === 'open') { const f = await SW.pickFile('.swm,.txt'); if (!f) return { text: T('취소했습니다', 'Cancelled') }; text = new TextDecoder().decode(f.u8); M.lines = text.split('\n').filter(l => l.trim() && !/^#/.test(l)); }
      const was = M.on; M.on = false;
      const lines = text.split('\n').map(s => s.trim()).filter(s => s && !/^#/.test(s));
      let i = 0; for (; i < lines.length; i++) { const r = await runOne(lines[i]); if (r && !r.ok) { M.on = was; return { text: T(`${i + 1}째 줄에서 멈춤: ${r.msg}`, `Stopped at line ${i + 1}: ${r.msg}`) }; } }
      M.on = was; return { text: T(`매크로 ${i} 줄 실행 끝`, `Macro done: ${i} lines`) };
    }
    throw new Error('macro: start | stop | show | save [이름] | open | play');
  }

  // ---------------------------------------------------------------- JS 창구 (홈페이지판·AI 확장용)
  const commands = () => C.map(c => ({ name: c.name, ko: c.ko, args: c.args, desc: T(c.desc[0], c.desc[1]), read: !!c.read }));
  Object.assign(window.SW, {
    run: runRec, commands,
    tree: () => flat().map(n => ({ id: n.id, name: n.label, kind: n.k, hidden: !!n.hid })),
    macro: { start: () => runRec('macro start'), stop: () => runRec('macro stop'), lines: () => M.lines.slice(), play: t => runRec(String(t || '')) },
  });

  // ---------------------------------------------------------------- WebMCP (크롬 새 표준 후보). 있을 때만 도구 하나를 등록
  try {
    const mc = document.modelContext || navigator.modelContext;
    if (mc && typeof mc.registerTool === 'function' && window.top === window) {
      mc.registerTool({
        name: 'starworks_cad_command',
        description: 'Run Starworks Craft CAD text commands (separate with ;). Use "help" first to list commands, "tree" to read the model tree. Example: sketch xy; rect 0,0 100,50; pad length=20; fillet r=3. 3D scan repair (Creality to Claude): c2c opens the window, scaninfo gives the summary JSON, scanops {"ops":[...]} runs repair ops (see the guide in #c2c-prompt); solid with rounds:"auto" draws measured edge R, scandeform builds the deformation model; scansnap (angle snap H/V ±3°, 30/45/60 ±2°, 1° steps), scancrown (face bulge/sag), scanpattern, scanalign (bottom Z=0). Read the Starworks design rules once with airules (or SWAIRules.text()) before modeling or drawing.',
        inputSchema: { type: 'object', properties: { commands: { type: 'string', description: 'One or more commands separated by ; or newlines' } }, required: ['commands'] },
        execute: async a => { const r = await runRec(a && a.commands); return { content: [{ type: 'text', text: r.lines.map(l => (l.ok ? 'OK ' : 'ERR ') + l.line + ' → ' + l.msg).join('\n') || r.msg }] }; },
      });
      SW.webmcp = true;
    }
  } catch (e) { console.warn('WebMCP 등록 안 됨', e); }
})();
