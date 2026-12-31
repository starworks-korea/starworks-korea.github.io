/* 52번 기획서: AI·사람 공통 글 명령 창 (스타 CAD 크래프트)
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
  // 상태가 조건에 맞을 때까지 (맞으면 true)
  const until = async (ok, max) => { const t0 = performance.now(); while (!ok()) { if (performance.now() - t0 > max) return false; await new Promise(r => setTimeout(r, 30)); } return true; };
  const st = () => SW.state() || {};
  const msgNow = () => String(st().msg || ($('#msg') && $('#msg').textContent) || '');
  const flat = () => { const o = []; const k = n => { if (!n) return; o.push(n); (n.c || []).forEach(k); }; k(st().tree); return o; };
  const names = () => new Set(flat().map(n => n.label));
  const find = nm => { const s = String(nm).toLowerCase(); return flat().find(n => String(n.label).toLowerCase() === s) || null; };
  const BAD = /(없습니다|못|않|오류|실패|먼저|아직|아닙니다|안 됩니다|not |no |error|fail|cannot)/i;

  // ---------------------------------------------------------------- 글 해석
  // "pad Sketch.1 length=20 reverse" → {verb:'pad', pos:['Sketch.1'], kv:{length:'20', reverse:true}}
  // key=value 와 key:value 둘 다 받음 (12/16: 크롬 Claude 확장이 = 가 많은 글을 [BLOCKED] 로 막아서 AI 안내는 : 로 씀)
  // 12/25: 값 이름에 숫자도(l1·a2·c1·t1·dir1·angle2) — 전에는 l1:1000 이 값으로 안 읽히고 조용히 버려져 기본값(20)으로 만들고 OK 라고 답함
  const parse = line => {
    const toks = line.trim().match(/"[^"]*"|\S+/g) || [];
    const verb = (toks.shift() || '').toLowerCase(), pos = [], kv = {};
    toks.forEach(t => { t = t.replace(/^"|"$/g, ''); const m = /^([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)(?:=|:(?![\\/]))(.*)$/.exec(t); if (m) kv[m[1].toLowerCase()] = m[2]; else pos.push(t); });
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

  /* 12/16 대표님 "3MF 파일 지원": 지금 문서를 파일로 — 3mf(3D 프린팅·슬라이서: 색·mm·조립 부품별 물체와 자리) | stl | stp | native(.Part_SW/.Product_SW).
     조립에서 부품 이름을 주면 그것만(하위 조립이면 그 안 모두), own 이면 고른 것 자리를 원점으로. 창 없이 바로 내려받음 */
  def('export', '내보내기', '3mf|stl|stp|stpz|native [부품 …] [own]', ['지금 문서를 3MF·STL·STEP·자체 파일로 저장(조립은 부품 이름으로 골라서)', 'Save the document as 3MF / STL / STEP / native (in a Product, name components to save only those)'], async o => {
    const f = String(o.pos[0] || '').toLowerCase().replace(/^\./, '').replace(/^step$/, 'stp');
    if (!/^(3mf|stl|stp|stpz|native)$/.test(f)) throw new Error(T('export 3mf|stl|stp|stpz|native — 예: export 3mf, (조립) export 3mf Part2.1 own', 'export 3mf|stl|stp|stpz|native — e.g. export 3mf, (Product) export 3mf Part2.1 own'));
    if (f === 'native') { if (window.SWProj && SWProj.saveNative) return SWProj.saveNative({ pack: true });   // 12/31: 조립에서 export native 가 저장 관리 창만 띄우고 답은 지난 글(파일 안 나옴) → 창 없이 한 파일(부품 포함)
      SW.saveNative(); } else if (isProd()) {
      const names = o.pos.slice(1).filter(p => !/^own$/i.test(p)); const ids = names.map(compId);
      SW.send(Object.assign({ t: 'asm', op: 'exportSel', ext: f }, ids.length ? { ids, own: flag(o, 'own') } : {}));
    } else SW.send({ t: 'save', ext: f });
    await settle(150, 4000); const m = String(st().msg || '');
    if (/실패|failed/i.test(m)) throw new Error(m);
    return { text: m || T('저장 요청을 보냈습니다 (내려받기 폴더 확인)', 'save requested (check the downloads folder)') };
  });
  def('new', '새', 'part | product', ['새 문서', 'New document'], o => { const k = (o.pos[0] || 'part').toLowerCase(); SW.cmd(/product|프로덕트|어셈블리/.test(k) ? 'NewProduct' : 'NewDocument'); });
  def('undo', '되돌리기', '', ['한 단계 되돌리기', 'Undo'], () => SW.cmd('Undo'));
  def('redo', '다시', '', ['다시 하기', 'Redo'], () => SW.cmd('Redo'));
  def('fit', '맞춤', '', ['모두 화면에 맞추기 (답에 카메라 값)', 'Fit all (replies with the camera values)'], () => window.SWView ? SWView.fit() : SW.cmd('FitAll'));
  def('view', '보기', '[iso|front|back|top|bottom|left|right] [yaw:도 pitch:도] [fit]', ['보는 방향(그냥 view = 지금 카메라 값 글로, yaw:·pitch: = 절대 각도). 확대·이동·회전은 zoom·pan·focus·orbit·cam, 그림 파일은 shot', 'View direction (plain view = current camera as text, yaw:/pitch: = absolute angles). Zoom/pan/turn: zoom, pan, focus, orbit, cam; image file: shot'], o => { if (window.SWView) return SWView.view(o); const v = VIEWS[(o.pos[0] || 'iso').toLowerCase()]; if (!v) throw new Error(T('보기: iso·front·back·top·bottom·left·right 중 하나', 'view: iso|front|back|top|bottom|left|right')); SW.cmd('SetViewPreset', v); });
  def('shade', '음영', '', ['음영', 'Shading'], () => SW.cmd('SetDisplayMode', 'Shading'));
  def('edges', '모서리', '', ['음영+모서리', 'Shading with edges'], () => SW.cmd('SetDisplayMode', 'ShadingWithEdges'));
  def('iconcols', '아이콘줄수', 'auto|1|2|3|4|next', ['도구 막대 아이콘 줄 수(자동·1·2·3·4, next = 다음 값)', 'Toolbar icon columns (auto/1/2/3/4, next = cycle)'], o => { const T2 = window.SWTbCols; if (!T2) throw new Error('SWTbCols'); const v = String(o.pos[0] || '').toLowerCase();
    if (!v) return { text: T(`아이콘 줄 수: ${T2.get() === 'auto' ? '자동' : T2.get()} (지금 ${T2.cols()}줄)`, `Icon columns: ${T2.get()} (now ${T2.cols()})`) };
    if (v === 'next' || v === '다음') T2.cycle(); else if (/^(auto|자동|[1234])$/.test(v)) T2.set(v === '자동' ? 'auto' : v); else throw new Error(T('아이콘줄수: auto·1·2·3·4·next 중 하나', 'iconcols: one of auto, 1, 2, 3, 4, next'));
    if (window.SWLang && SWLang.tbcPaint) SWLang.tbcPaint(); return { text: T(`아이콘 줄 수: ${T2.get() === 'auto' ? '자동' : T2.get()} (지금 ${T2.cols()}줄)`, `Icon columns: ${T2.get()} (now ${T2.cols()})`) }; });
  def('wire', '선', '', ['와이어프레임', 'Wireframe'], () => SW.cmd('SetDisplayMode', 'Wireframe'));
  def('workbench', '작업대', 'part|gsd|assembly|drafting', ['작업대 바꾸기', 'Switch workbench'], o => { const k = (o.pos[0] || '').toLowerCase(); const m = { part: 'pd', partdesign: 'pd', gsd: 'gsd', assembly: 'asm', asm: 'asm', drafting: 'drw', drawing: 'drw' }[k]; if (!m) throw new Error('workbench: part | gsd | assembly | drafting');
    { const N = SW.state() || {}, K = N.docKinds || [], pi = K.indexOf('prod'); if ((m === 'pd' || m === 'gsd') && K[N.active] === 'drw') { const D = (N.docs || []).filter((d, i) => K[i] !== 'drw'); throw new Error(T(`workbench: 도면(${N.docs[N.active]}) 문서에서는 Drafting 만 씁니다 — doc <이름> 으로 Part·Product 문서로 간 뒤 하세요${D.length ? ' (열린 문서: ' + D.join(', ') + ')' : ''}`, `workbench: a Drawing only uses Drafting — switch with doc <name> first`)); }
    if (m === 'asm' && pi >= 0 && K[N.active] !== 'prod' && !(N.ext && N.ext.asm && N.ext.asm.ctx)) { SW.cmd('ActivateDocument', pi); return { text: T(`문서: ${N.docs[pi]} (열려 있던 조립으로)`, `document: ${N.docs[pi]} (the open assembly)`), keep: true }; } }   // 12/31: 도면에서 workbench assembly 가 Product2 를 새로 만들던 것
    window.setWB(m); });

  def('select', '고르기', '<이름>', ['트리에서 고르기', 'Select a tree item'], o => SW.cmd('SelectFeature', featId(need(o.pos[0], T('이름', 'name')))));
  // 12/31: hide 는 감추기만, show <이름> 은 그것만 보이기(전: hide 두 번 = 다시 보임, show Pad.1 = 일부러 감춘 스케치까지 모두 보임)
  const hidOf = id => { let h = null; const w = n => { if (!n || h !== null) return; if (n.id === id) { h = !!n.hid; return; } (n.c || []).forEach(w); }; w((SW.state() || {}).tree); return h; };
  def('hide', '숨기기', '<이름>', ['감추기', 'Hide'], o => { const nm = need(o.pos[0], T('이름', 'name')), id = featId(nm); if (hidOf(id) === true) return { text: T(`${nm} 은(는) 이미 감춰져 있습니다`, `${nm} is already hidden`) }; SW.cmd('ToggleFeatureVisibility', id); });
  def('show', '보이기', '[이름|all]', ['이름을 주면 그것만, 없거나 all 이면 모두 보이기', 'Show one (by name) or all'], o => { const nm = o.pos[0]; if (!nm || /^(all|모두)$/i.test(nm)) return SW.cmd('SetAllVisible');
    const id = featId(nm); if (hidOf(id) === false) return { text: T(`${nm} 은(는) 이미 보입니다`, `${nm} is already shown`) }; SW.cmd('ToggleFeatureVisibility', id); });
  def('delete', '지우기', '<이름>', ['트리 항목 지우기', 'Delete a feature'], o => { const nm = need(o.pos[0], T('이름', 'name')); let id; try { id = featId(nm); } catch (e) { if (isProd() && /\.\d+$/.test(nm)) throw new Error(T(`트리에 "${nm}" 이(가) 없습니다 — 조립 부품은 asm delete ${nm}`, `"${nm}" not in the tree — for a component use asm delete ${nm}`)); throw e; } return SW.cmd('DeleteFeature', id); });   // 12/31: 조립 부품 안내
  def('edit', '수정', '<이름>', ['피처 수정 창 열기', 'Open the feature edit dialog'], o => SW.cmd('EditFeature', featId(need(o.pos[0], T('이름', 'name')))));

  def('sketch', '스케치', 'xy|yz|zx', ['기준 평면에 스케치 들어가기', 'Enter a sketch on a reference plane'], async o => {
    const p = (o.pos[0] || 'xy').toUpperCase(); const named = !/^(XY|YZ|ZX)$/.test(p) ? find(o.pos.join(' ')) : null;
    if (!/^(XY|YZ|ZX)$/.test(p) && !(named && typeof named.id === 'number')) throw new Error(T('sketch: xy·yz·zx 또는 트리의 평면 이름(Plane.1)', 'sketch: xy | yz | zx | a plane name in the tree (Plane.1)'));
    if (noDoc()) { SW.cmd('NewDocument'); await settle(120, 2000); }
    if (inSketch()) { SW.cmd('ExitSketcher'); await settle(120, 2000); }
    skPts = [];
    if (named) { SW.cmd('SelectFeature', named.id); await settle(120, 1500); SW.cmd('SketchCommand'); } else SW.cmd('EnterSketcher', p);
    // 느린 컴퓨터나 막 켠 화면에서는 엔진 답이 settle 의 0.5 초보다 늦다: 정말 들어갈 때까지 기다린다 (들어가기 전에 OK 하고 다음 명령이 ERR 나던 문제)
    if (!await until(inSketch, 20000)) throw new Error(T('sketch: 스케치에 들어가지 못했습니다 — state 로 확인하세요', 'sketch: could not enter the sketch - check with state'));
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
  def('exit', '나가기', '', ['스케치에서 나가기', 'Exit sketch'], async () => { if (!inSketch()) throw new Error(T('스케치 안이 아닙니다', 'Not in a sketch')); SW.cmd('ExitSketcher'); await until(() => !inSketch(), 20000); });

  def('pad', '패드', 'length=mm [reverse] [mirrored]', ['마지막 스케치를 돌출', 'Extrude the last sketch'], async o => {
    if (inSketch()) { SW.cmd('ExitSketcher'); await settle(120, 2000); }
    const L = need(firstNum(o, ['length', 'l', '길이'], 'length'), 'length'); if (!(L > 0)) throw new Error(T('pad: 길이는 0보다 커야 합니다', 'pad: length must be > 0'));
    SW.cmd('CommitPad', { length: L, mirrored: flag(o, 'mirrored'), reverse: flag(o, 'reverse') });
  });
  def('pocket', '포켓', '[Sketch.N] depth=mm(length=mm 도 됨) [through] [reverse]', ['스케치로 파내기', 'Cut with a sketch'], async o => {
    if (inSketch()) { SW.cmd('ExitSketcher'); await settle(120, 2000); }
    const skn = o.pos.find(p => /^sketch/i.test(p)); const through = flag(o, 'through');
    const d = through ? 0 : need(firstNum(o, ['depth', 'd', '깊이', 'length', 'l', '길이'], 'depth'), 'depth');
    SW.cmd('ApplyPocket', { sketch: skn ? featId(skn, /^Sketch/i) : null, depth: d, reverse: flag(o, 'reverse'), mirrored: flag(o, 'mirrored'), through });
  });
  def('hole', '구멍', 'd=지름 depth=mm [x,y | x,y,z] [x=..] [y=..] [four]', ['바디 윗면에 구멍 (x,y = 그 자리 위에서 내려다본 첫 면, x=/y= 는 윗면 가운데 기준)', 'Hole on the active body (x,y = the first face seen from above at that spot; x=/y= are offsets from the top-face center)'], o => {
    // 12/31: 「hole 20,25 d:8」 처럼 자리를 앞에 주면 그 자리를 버리고 늘 윗면 가운데에 뚫던 것(두 번째 구멍은 「살이 없습니다」)
    const at = o.pos.map(q => String(q).split(',').map(Number)).find(v => (v.length === 2 || v.length === 3) && v.every(Number.isFinite));
    if (at) return SW.cmd('ApplyHole', { diameter: need(firstNum({ kv: o.kv, pos: [] }, ['d', 'diameter', '지름'], 'd'), 'd'), depth: need(firstNum({ kv: o.kv, pos: [] }, ['depth', '깊이'], 'depth'), 'depth'), at: at.length === 3 ? at : [at[0], at[1], 1e4], sketch: null });
    SW.cmd('ApplyHoleToActive', { diameter: need(firstNum(o, ['d', 'diameter', '지름'], 'd'), 'd'), depth: need(firstNum({ kv: o.kv, pos: [] }, ['depth', '깊이'], 'depth'), 'depth'), x: o.kv.x !== undefined ? num(o.kv.x, 'x') : 0, y: o.kv.y !== undefined ? num(o.kv.y, 'y') : 0, four_corners: flag(o, 'four') });
  });
  def('fillet', '필렛', 'r=mm | (스케치 안) x,y x,y r:mm', ['바디 모서리 둥글리기, 스케치 안에서는 두 선 꼭짓점 Corner', 'Fillet the active body edges; inside a sketch, Corner of two lines'], o => inSketch() && window.SWModelCmd ? SWModelCmd.skCorner(o) : SW.cmd('ApplyFilletToActive', { radius: need(firstNum(o, ['r', 'radius', '반지름'], 'r'), 'r') }));
  def('chamfer', '챔퍼', 'size=mm | (스케치 안) x,y [x,y] size:mm', ['바디 모서리 모따기, 스케치 안에서는 꼭짓점(또는 두 선) 모따기', 'Chamfer the active body edges; inside a sketch, chamfer a vertex (or two lines)'], o => inSketch() && window.SWModelCmd ? SWModelCmd.skChamfer(o) : SW.cmd('ApplyChamferToActive', { size: need(firstNum(o, ['size', 's', 'd', 'length', 'l', '크기', '길이'], 'size'), 'size') }));
  def('shell', '쉘', 't=mm', ['바디 속 비우기', 'Shell the active body'], o => SW.cmd('ApplyShellToActive', { thickness: need(firstNum(o, ['t', 'thickness', '두께'], 't'), 't') }));

  const gsd = (c, a) => { SW.send({ t: 'gsd', c, a }); SW.cmd(c, a); };
  const xyz = (v, what) => { const m = /^(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/.exec(String(v || '')); if (!m) throw new Error(T(`${what}: x,y,z 꼴로 쓰세요 (예 10,20,30)`, `${what}: write x,y,z (e.g. 10,20,30)`)); return [+m[1], +m[2], +m[3]]; };
  def('point', '점', 'x,y,z | (스케치 안) x,y [fix]', ['3D 점(GSD), 스케치 안에서는 스케치 점', '3D point (GSD); inside a sketch, a sketch point'], o => { if (inSketch() && window.SWModelCmd && /^-?[\d.]+,-?[\d.]+$/.test(o.pos[0] || '')) return SWModelCmd.skPoint(pt(o.pos[0], 'point'), flag(o, 'fix')); const p = xyz(o.pos[0], 'point'); gsd('GsdPoint', { type: 0, x: p[0], y: p[1], z: p[2] }); });
  def('line3d', '선3d', 'Point.A Point.B', ['두 점을 잇는 3D 선(GSD)', '3D line through two points (GSD)'], o => gsd('GsdLine', { type: 0, i1: featId(need(o.pos[0], T('첫 점', 'point 1'))), i2: featId(need(o.pos[1], T('둘째 점', 'point 2'))), start: 0, end: 0 }));
  def('plane', '평면', 'xy|yz|zx|Plane.N offset=mm', ['띄운 평면(GSD)', 'Offset plane (GSD)'], o => { if (/^(offset|띄움|오프셋)$/i.test(o.pos[0] || '')) o.pos = o.pos.slice(1); /* 12/31: plane offset xy 20 */ const r = need(o.pos[0], T('기준 평면', 'reference plane')); const off = need(firstNum({ kv: o.kv, pos: o.pos.slice(1) }, ['offset', '거리'], 'offset'), 'offset');
    gsd('GsdPlane', { type: 0, ref: /^(xy|yz|zx)$/i.test(r) ? r.toLowerCase() : featId(r), offset: Math.abs(off), reverse: off < 0 }); });

  // ---- 어셈블리 (53번, 12/11 대표님 "어셈블리에서도 글로"). Product 문서에서만. 면을 찍어야 하는 구속(Contact·Coincidence·Offset·Angle)은 아직 글로 못 함
  const asmOp = (op, o) => SW.send(Object.assign({ t: 'asm', op }, o || {}));
  const isProd = () => { const s = st(); const k = (s.docKinds || {})[s.active]; return k ? k === 'prod' : /^Product/.test(String((s.tree || {}).label || '')); };
  const needProd = v => { if (!isProd()) throw new Error(T(`${v}: Product(조립) 문서에서 쓰는 명령입니다 — back(부품 편집 끝)·doc <Product 이름>(다른 문서에서) 또는 new product`, `${v}: works in a Product (assembly) — use back or new product`)); };
  const findComp = nm => { const s = String(nm).toLowerCase(); return find(nm) || flat().find(n => { const m = /^(.*?) \((.*)\)$/.exec(String(n.label)); return m && (m[1].toLowerCase() === s || m[2].toLowerCase() === s); }) || null; };
  const compId = nm => { const n = findComp(nm); if (!n) throw new Error(T(`트리에 "${nm}" 이(가) 없습니다 — tree 로 이름을 확인하세요`, `"${nm}" is not in the tree — use "tree"`)); const id = n.comp != null ? +n.comp : typeof n.id === 'number' ? n.id : +String(n.id).replace(/\D/g, ''); if (!isFinite(id)) throw new Error(T(`"${nm}" 은(는) 부품이 아닙니다`, `"${nm}" is not a component`)); return id; };
  const pickComp = nm => { const id = compId(nm); SW.cmd('SelectFeature', id); asmOp('pickInst', { inst: id }); return id; };
  const compArg = o => need(o.pos[0], T('부품 이름', 'component name'));
  def('newpart', '새부품', '[enter]', ['조립 안에 새 Part (enter = 바로 고치기)', 'New Part inside the Product (enter = edit it now)'], o => { needProd('newpart'); asmOp('newIn', { enter: flag(o, 'enter') || flag(o, '편집') }); });
  def('editpart', '부품편집', '<부품이름>', ['조립 안 부품을 제자리에서 고치기(Part Design)', 'Edit a component in place (Part Design)'], o => { needProd('editpart'); pickComp(compArg(o)); asmOp('enterPart', { wb: 'PartDesign' }); });
  def('back', '조립으로', '', ['부품 편집을 마치고 조립(Product)으로', 'Return from part editing to the Product'], () => { const N = SW.state() || {}, K = N.docKinds || [];
    if (N.ext && N.ext.asm && N.ext.asm.ctx) return SW.cmd('AsmBack');
    if (K[N.active] === 'prod') return { text: T('이미 조립(Product) 문서입니다', 'already in the Product') };
    const pi = K.indexOf('prod'); throw new Error(T(`back: 부품 편집 중이 아닙니다(따로 연 ${N.docs[N.active]} 문서) — ${pi >= 0 ? 'doc ' + N.docs[pi] + ' 로 조립 문서로 가세요' : 'new product'}`, `back: not editing a part in place — ${pi >= 0 ? 'use doc ' + N.docs[pi] : 'new product'}`)); });
  // 12/31 doc: 열린 문서(창 탭) 목록·바꾸기 — 글 명령만으로 Drawing·따로 연 Part 에서 조립으로 돌아갈 길이 없었음
  def('doc', '문서', '[이름|번호]', ['열린 문서 목록, 이름·번호로 그 문서로', 'List open documents, or switch by name/number'], async o => { const N = SW.state() || {}, D = N.docs || [], K = N.docKinds || [], a = o.pos.join(' ').trim();
    const ctx = N.ext && N.ext.asm && N.ext.asm.ctx;
    if (!a) return { text: D.map((d, i) => `${i + 1}. ${d} (${({ prod: 'Product', part: 'Part', drw: 'Drawing' })[K[i]] || K[i] || '?'})${i === N.active ? (ctx ? ' ← 지금(부품 편집 중)' : ' ← 지금') : ''}`).join('\n') || T('열린 문서 없음', 'no documents') };
    let i = /^\d+$/.test(a) ? +a - 1 : D.findIndex(d => d.toLowerCase() === a.toLowerCase()); if (i < 0) i = D.findIndex(d => d.toLowerCase().startsWith(a.toLowerCase()));
    if (i < 0 || i >= D.length) throw new Error(T(`doc: "${a}" 문서가 없습니다 — 있는 것: ${D.join(', ')}`, `doc: no document "${a}" — open: ${D.join(', ')}`));
    if (ctx) { SW.cmd('AsmBack'); await new Promise(ok => setTimeout(ok, 200)); }
    const M = SW.state() || {}; if (M.active !== i) SW.cmd('ActivateDocument', i);
    for (let t = 0; t < 40 && (SW.state() || {}).active !== i; t++) await new Promise(ok => setTimeout(ok, 50));
    return { text: T(`문서: ${D[i]}`, `document: ${D[i]}`), keep: true }; });
  def('fix', '고정', '<부품이름>', ['부품 고정(Fix)', 'Fix a component'], o => { needProd('fix'); pickComp(compArg(o)); SW.cmd('AsmStartCommand', 'Fix'); });
  def('fixtogether', '함께고정', '<부품> <부품> …', ['부품들을 지금 자리 그대로 묶기', 'Fix components together as they are'], o => { needProd('fixtogether'); if (o.pos.length < 2) throw new Error(T('부품을 둘 이상 쓰세요', 'name two or more components')); SW.cmd('AsmFixTogether', o.pos.map(compId)); });
  def('multi', '여러개', '<부품> count=N spacing=mm axis=x|y|z', ['부품을 같은 간격으로 여러 개(Multi Instantiation)', 'Copy a component N times at a spacing'], o => { needProd('multi'); pickComp(compArg(o));
    const count = Math.round(need(firstNum({ kv: o.kv, pos: [] }, ['count', '개수', 'n'], 'count'), 'count')), spacing = need(firstNum({ kv: o.kv, pos: [] }, ['spacing', '간격', 'gap'], 'spacing'), 'spacing');
    const axis = { x: 0, y: 1, z: 2 }[String(o.kv.axis || o.kv['방향'] || 'x').toLowerCase()]; if (axis === undefined) throw new Error('axis: x | y | z');
    SW.cmd('AsmMultiInstantiate', { count, spacing, axis }); });
  def('explode', '분해', '[coef=1.2] | off', ['분해 장면(자동) 켜기·끄기', 'Auto exploded view on/off'], o => { needProd('explode'); if (flag(o, 'off') || flag(o, '끄기')) asmOp('sceneOff'); else asmOp('sceneNew', { auto: true, coef: firstNum(o, ['coef', '배율'], 'coef') || 1.2 }); });
  def('subproduct', '하위조립', '', ['조립 안에 하위 Product', 'New sub-Product inside the Product'], () => { needProd('subproduct'); SW.cmd('NewProduct'); });
  def('airules', 'AI지침', '', ['CAD 에 들어 있는 스타웍스 설계 지침 묶음 보기', 'Show the Starworks design rules built into the CAD'], async () => { if (!window.SWAIRules) throw new Error('rules'); return { text: await SWAIRules.text() }; });

  // ---- 해석(FEM)·로봇을 글로 (12/16 대표님 "AI 가 코드를 쓰면 모델이 바뀌고 해석까지 이어지는 모습"). 계산은 포트란 솔버(내 PC=VS Code·내 클라우드) — 12/16 대표님 카드 「빼기」로 브라우저 안 Rust 솔버는 뺌
  const FE = () => { if (!window.SWFem) throw new Error(T('FEM 작업대가 아직 안 켜졌습니다 — 잠시 뒤 다시', 'FEM workbench is not loaded yet')); return SWFem; };
  const femComps = () => { const s = st(); return (s.ext && s.ext.scan && s.ext.scan.comps) || []; };
  const femOn = async () => { const F = FE(); if (!isProd()) { SW.cmd('AsmBack'); await settle(150, 2500); } if (!F.on()) F.enter(); await sleep(60); if (!F.on()) throw new Error(T('FEM 은 Product(조립) 문서에서 씁니다 — back 또는 new product', 'FEM works in a Product — use back or new product')); return F; };
  const femBox = M => { const N = M.nodes, lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; for (let i = 0; i < N.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], N[i + k]); hi[k] = Math.max(hi[k], N[i + k]); } return { lo, hi }; };
  // 면 고르기 글: xmin xmax ymin ymax zmin zmax (그 방향 맨 끝 평면) | at=x,y,z (그 점에서 가장 가까운 면)
  const femWhere = (F, w) => {
    const parts = F.model().parts.filter(p => F.mesh(p.comp)); if (!parts.length) throw new Error(T('먼저 fem mesh 로 격자를 만드세요', 'run fem mesh first'));
    const m = /^at=?(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/i.exec(String(w || ''));
    if (m) { const p = [+m[1], +m[2], +m[3]]; let best = null, bd = 1e300; parts.forEach(P => { const M = F.mesh(P.comp), N = M.nodes; for (let i = 0; i < N.length; i += 3) { const d = (N[i] - p[0]) ** 2 + (N[i + 1] - p[1]) ** 2 + (N[i + 2] - p[2]) ** 2; if (d < bd) { bd = d; best = P.comp; } } }); return { comp: best, p }; }
    const s = /^([xyz])(min|max)$/i.exec(String(w || '')); if (!s) throw new Error(T('면: xmin|xmax|ymin|ymax|zmin|zmax 또는 at=x,y,z', 'face: xmin|xmax|ymin|ymax|zmin|zmax or at=x,y,z'));
    const k = 'xyz'.indexOf(s[1].toLowerCase()), sg = s[2].toLowerCase() === 'min' ? -1 : 1;
    let ext = sg < 0 ? 1e300 : -1e300; parts.forEach(P => { const b = femBox(F.mesh(P.comp)); ext = sg < 0 ? Math.min(ext, b.lo[k]) : Math.max(ext, b.hi[k]); });
    for (const P of parts) { const M = F.mesh(P.comp), N = M.nodes, B = M.btri, b = femBox(M), tol = 1e-4 * Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) + 1e-6;
      for (let f = 0; f < B.length / 3; f++) { const v = [0, 1, 2].map(j => [N[B[f * 3 + j] * 3], N[B[f * 3 + j] * 3 + 1], N[B[f * 3 + j] * 3 + 2]]);
        if (!v.every(q => Math.abs(q[k] - ext) < tol)) continue;
        return { comp: P.comp, p: [0, 1, 2].map(i => (v[0][i] + v[1][i] + v[2][i]) / 3) }; } }
    // 면(쉘·2D) 파트: 그 끝의 테두리 직선 (평면 응력·변형·축대칭은 테두리에 구속·힘을 줌)
    for (const P of parts) { const M = F.mesh(P.comp), N = M.nodes, E = M.bed, b = femBox(M), tol = 1e-4 * Math.hypot(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) + 1e-6; if (!M.shell || !E) continue;
      // 그 끝에 있는 테두리 모서리 모두 (열린 파이프 끝 = 한 바퀴, 12/25 대표님 각파이프 쉘) → 곧은 선마다 씨앗 하나
      const P3 = v => [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], at = []; for (let i = 0; i < E.length / 3; i++) { const a = E[i * 3], c = E[i * 3 + 1]; if (Math.abs(N[a * 3 + k] - ext) < tol && Math.abs(N[c * 3 + k] - ext) < tol) at.push([P3(a), P3(c)]); }
      if (!at.length) continue;
      const seeds = [], done = new Array(at.length).fill(false), offLine = (q, a, d) => { const w = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], t = w[0] * d[0] + w[1] * d[1] + w[2] * d[2]; return Math.hypot(w[0] - t * d[0], w[1] - t * d[1], w[2] - t * d[2]); };
      at.forEach(([a, c], i) => { if (done[i]) return; const L = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) || 1, d = [(c[0] - a[0]) / L, (c[1] - a[1]) / L, (c[2] - a[2]) / L], lt = Math.max(tol, 1e-3 * L);
        at.forEach(([q, r], j) => { if (!done[j] && offLine(q, a, d) < lt && offLine(r, a, d) < lt) done[j] = true; }); seeds.push({ p: [0, 1, 2].map(j => (a[j] + c[j]) / 2) }); });
      return { comp: P.comp, p: seeds[0].p, seeds, edge: true }; }
    throw new Error(T(`${w} 에 평평한 면이 없습니다 — at=x,y,z 로 찍으세요`, `no flat face at ${w} — use at=x,y,z`));
  };
  const femBc = async (ty, o) => { const F = await femOn(), w = femWhere(F, o.pos[1] || (o.kv.at ? 'at=' + o.kv.at : '')), MD = F.model();
    const pre = { fixed: 'Fixed', disp: 'Displacement', force: 'Force', pressure: 'Pressure' }[ty]; let n = 1; while (MD.bcs.some(b => b.name === pre + '.' + n)) n++;
    const bn = x => (SWFem.bcName ? SWFem.bcName(x) : x.name);   // 화면과 같은 이름 (열전달 = 온도.1·열량.1)
    const b = { id: 800000 + Math.floor(Math.random() * 99999), name: pre + '.' + n, type: ty, comp: w.comp, seeds: w.seeds || [{ p: w.p }], mode: w.edge ? 'eline' : 'flat', code: true };
    const g = k => (o.kv[k] !== undefined ? num(o.kv[k], k) : 0), TH = window.SWFem && SWFem.phys && SWFem.phys() === 'thermal';
    if (window.SWFem && SWFem.phys && SWFem.phys() === 'em_static') { if (ty !== 'fixed') throw new Error(T('전자기장 조건은 전위 고정 하나입니다 — fix volt= (V)', 'EM has one condition: fix volt= (V)')); b.volt = o.kv.volt !== undefined ? num(o.kv.volt, 'volt') : 0; MD.bcs.push(b); F.tree(); return { text: `${b.name} ${T('넣음', 'added')} (${o.pos[1] || 'at=' + o.kv.at}) V = ${b.volt} V` }; }   // MOD-007 *POTENTIAL
    if (TH) { if (ty === 'disp') throw new Error(T('열전달에는 변위가 없습니다 — fix temp= · force q= · pressure qf=', 'heat transfer has no displacement — fix temp= · force q= · pressure qf='));   // 138번: 열전달 = 같은 단추를 열 조건으로
      if (ty === 'fixed') b.temp = o.kv.temp !== undefined ? num(o.kv.temp, 'temp') : 20; if (ty === 'force') { b.q = g('q'); if (!b.q) throw new Error(T('열량: q= (W)', 'heat: q= (W)')); } if (ty === 'pressure') { b.qf = g('qf'); if (!b.qf) throw new Error(T('열유속: qf= (W/m²)', 'heat flux: qf= (W/m²)')); }
      MD.bcs.push(b); F.tree(); return { text: `${bn(b)} ${T('넣음', 'added')} (${o.pos[1] || 'at=' + o.kv.at}) ${ty === 'fixed' ? b.temp + ' °C' : ty === 'force' ? b.q + ' W' : b.qf + ' W/m²'}` }; }
    if (ty === 'force') { b.fx = g('fx'); b.fy = g('fy'); b.fz = g('fz'); if (!b.fx && !b.fy && !b.fz) throw new Error(T('힘: fx= fy= fz= (N) 중 하나는 넣으세요', 'force: give fx= fy= or fz= (N)')); }
    if (ty === 'pressure') b.p = need(firstNum({ kv: o.kv, pos: [] }, ['p', 'mpa'], 'p'), 'p');
    if (ty === 'disp') ['ux', 'uy', 'uz'].forEach(k => { b[k] = o.kv[k] === undefined ? '' : num(o.kv[k], k); });
    MD.bcs.push(b); F.tree(); return { text: `${b.name} ${T('넣음', 'added')} (${o.pos[1] || 'at=' + o.kv.at})` }; };
  const femSum = () => { const F = FE(), R = F.res(); if (!R) return null; const c = k => R.cols.indexOf(k), ti = c('temp'), mi = c('mises'), u = ['ux', 'uy', 'uz'].map(c); let sm = 0, um = 0, nm = 0;
    R.rows.forEach(r => { if (mi >= 0 && isFinite(r[mi]) && r[mi] > sm) { sm = r[mi]; nm = r[0]; } const d = Math.hypot(...u.map(i => (i >= 0 && isFinite(r[i]) ? r[i] : 0))); if (d > um) um = d; });
    if (ti >= 0 && mi < 0 && u[0] < 0) { let lo = Infinity, hi = -Infinity, nh = 0; R.rows.forEach(r => { if (r[ti] > hi) { hi = r[ti]; nh = r[0]; } if (r[ti] < lo) lo = r[ti]; }); return { nodes: R.rows.length, tMin: +lo.toPrecision(6), tMax: +hi.toPrecision(6), tMaxNode: nh }; }   // 열전달
    return { nodes: R.rows.length, maxMises: +sm.toPrecision(5), maxMisesNode: nm, maxDisp: +um.toPrecision(5) }; };
  window.SWFemSummary = femSum;
  const MATS = { steel: [210000, 0.3, 'Steel'], al: [70000, 0.33, 'Aluminium'], aluminium: [70000, 0.33, 'Aluminium'], ss: [193000, 0.29, 'SUS304'], abs: [2200, 0.35, 'ABS'], pla: [3500, 0.36, 'PLA'], cfrp: [70000, 0.3, 'CFRP (quasi-iso)'] };
  def('fem', '해석', 'add|size|thick|material|mesh [quality]|fix|disp|force|pressure|solve|modal|harmonic|response|shape|result|play|stop|vtu|video|clear …', ['구조 해석(선형 정적)을 글로: fem add → fem mesh → fem fix xmin → fem force xmax fz=-1000 → fem solve', 'Structural FEA (linear static) by text: fem add → mesh → fix xmin → force xmax fz=-1000 → solve'], async o => {
    // 12/16 대표님: 코드·터미널로 하는 해석은 알림 창(풀었습니다 등)을 띄우지 않고 상태줄·결과 글에만(화면 단추로 하면 그대로 창)
    const nt0 = window.notice; let said = '';
    window.notice = (t, x) => { if (!t) return; said = String(x != null ? x : t).replace(/\s+/g, ' ').slice(0, 300); try { const m = document.getElementById('msg'); if (m) m.textContent = said; } catch (e) { } };
    try { return await (async () => {
    const sub = String(o.pos[0] || '').toLowerCase();
    // 고유 진동(모드) — 129번 기획서, 브라우저 femsolve *FREQUENCY (전문판·주파수 응답은 저장소 모듈 MOD-006 swx_modal)
    if (sub === 'modal' || sub === '모드' || sub === '진동') { const n = +(o.pos[1] || o.kv.n) || undefined; const J = await (await femOn()).modal(n);
      if (!J || !J.freq) throw new Error(said || T('고유 진동을 풀지 못했습니다 — fem mesh·fem material(밀도)·fem fix 를 확인하십시오', 'modal solve failed — check fem mesh, fem material and fem fix'));
      const fq = J.freq.map(f => (+f).toPrecision(5)), me = (J.meff || []).map(v => v.map(x => (+x).toFixed(3)));
      return { text: T(`고유 진동수 ${fq.join(', ')} Hz${J.sturm === 0 ? ' (스텀 검사 불일치 — 모드 수를 늘리십시오)' : ''} — fem play deform 으로 모드 흔들기, 결과 창에서 모드 고르기`, `natural frequencies ${fq.join(', ')} Hz${J.sturm === 0 ? ' (Sturm check mismatch — ask for more modes)' : ''} — fem play deform animates the mode; pick modes in the Results window`), modal: { freq_Hz: J.freq, meff_xyz: me, sturm: J.sturm, dof: J.eq } }; }
    // 하모닉 응답(141번): 가진(힘·압력·바닥 가속) + 구속 → 모드 중첩 → 절점 응답 그래프. 키에 숫자를 못 써서 fmin·fmax·points
    if (sub === 'harmonic' || sub === 'harm' || sub === '하모닉') { const kv = {}; ['fmin', 'fmax', 'points', 'zeta', 'modes', 'base', 'acc'].forEach(k => { if (o.kv[k] != null && o.kv[k] !== '') kv[k] = o.kv[k]; }); if (o.kv.n != null) kv.modes = o.kv.n;
      const J = await (await femOn()).harmonic(kv); if (!J || !J.freq) throw new Error(said || T('하모닉 응답을 풀지 못했습니다 — fem mesh·fem material·가진(fem force)을 확인하십시오', 'harmonic solve failed — check fem mesh, fem material and the excitation (fem force)'));
      const H = J.harmonic || {}, pk = (H.peaks || []).map(p => p.f_Hz + ' Hz → ' + p.amp + ' mm').join(', ');
      return { text: T(`하모닉 응답 ${(H.range_Hz || []).join('~')} Hz · ζ ${H.zeta} · 절점 ${H.node} 봉우리: ${pk || '없음'}${(H.warn || []).length ? ' · 주의: ' + H.warn.join(' / ') : ''} — 다른 절점은 fem response node=N 또는 at=x,y,z, 창에서 「3D 에서 절점 찍기」`, `harmonic response ${(H.range_Hz || []).join('~')} Hz · zeta ${H.zeta} · node ${H.node} peaks: ${pk || 'none'}${(H.warn || []).length ? ' · note: ' + H.warn.join(' / ') : ''} — other nodes: fem response node=N or at=x,y,z`), harmonic: { natural_Hz: J.freq, ...H, dof: J.eq } }; }
    if (sub === 'response' || sub === '응답') { const F2 = await femOn(), R = F2.response({ node: o.kv.node != null ? o.kv.node : (/^\d+$/.test(o.pos[1] || '') ? o.pos[1] : undefined), at: o.kv.at, dir: o.kv.dir, kind: o.kv.kind, csv: o.pos.includes('csv') || o.kv.csv });
      return { text: T(`절점 ${R.node}${R.xyz ? ' (' + R.xyz.map(v => (+v).toFixed(2)).join(', ') + ')' : ''} · 방향 ${R.dir} · ${R.unit} · 봉우리: ${R.peaks.map(p => p.f_Hz + ' Hz → ' + p.amp).join(', ')}`, `node ${R.node} · dir ${R.dir} · ${R.unit} · peaks: ${R.peaks.map(p => p.f_Hz + ' Hz → ' + p.amp).join(', ')}`), response: R }; }
    if (sub === 'shape' || sub === '모양') { const f = +(o.kv.f != null ? o.kv.f : o.pos[1]); const R = (await femOn()).harmShape(f); return { text: T(`${R.f_Hz} Hz 변형 모양 — 최대 진폭 ${R.max.toExponential(3)} mm (절점 ${R.node}), fem play deform 으로 흔들기`, `shape at ${R.f_Hz} Hz — max amplitude ${R.max.toExponential(3)} mm (node ${R.node}); fem play deform animates it`), shape: R }; }
    if (sub === 'result' || sub === '결과') { const s = femSum(); if (!s) throw new Error(T('결과가 없습니다 — fem solve 먼저', 'no result — run fem solve')); if (s.tMax != null) return { text: T(`온도 최소 ${s.tMin} °C · 최대 ${s.tMax} °C (절점 ${s.tMaxNode}) · 절점 ${s.nodes}`, `temperature min ${s.tMin} °C · max ${s.tMax} °C (node ${s.tMaxNode}) · ${s.nodes} nodes`) }; return { text: T(`최대 Mises ${s.maxMises} MPa (절점 ${s.maxMisesNode}) · 최대 변위 ${s.maxDisp} mm · 절점 ${s.nodes}`, `max Mises ${s.maxMises} MPa (node ${s.maxMisesNode}) · max displacement ${s.maxDisp} mm · ${s.nodes} nodes`) }; }
    const F = await femOn(), MD = F.model();
    if (sub === 'on' || sub === '') return { text: T('FEM 작업대', 'FEM workbench') };
    if (sub === 'off') { F.exit(); return { text: T('FEM 끝', 'FEM off') }; }
    if (sub === 'add' || sub === '추가') { const nm = o.pos[1]; const nmL = String(nm || '').toLowerCase(), hit = c => { const n = String(c.name).toLowerCase(); return n === nmL || n.split(' (')[0] === nmL || n.includes('(' + nmL + ')'); };   // 12/18: 'Part2' 처럼 짧은 이름·인스턴스 이름으로도
      const cs = femComps().filter(c => !MD.parts.some(p => p.comp === c.id) && (!nm || hit(c)));
      if (!cs.length) { if (MD.parts.length) return { text: T('이미 들어 있습니다: ', 'already in: ') + MD.parts.map(p => p.name).join(', ') }; throw new Error(T('넣을 부품이 없습니다 — 먼저 모델을 만드세요', 'no component to add — model something first')); }
      cs.forEach(c => F.addPart(c.id)); return { text: T('FEM 파트: ', 'FEM parts: ') + MD.parts.map(p => p.name).join(', ') }; }
    if (sub === 'clear' || sub === '지움') { MD.bcs.length = 0; F.tree(); return { text: T('구속·하중 지움', 'restraints and loads cleared') }; }
    if (sub === 'size' || sub === '크기') { const h = need(firstNum({ kv: o.kv, pos: o.pos.slice(1) }, ['h', 'size'], 'h'), 'h'); MD.parts.forEach(p => { p.h = h; p.hmin = +(h / 10).toPrecision(2); }); return { text: T(`격자 크기 ${h} mm`, `mesh size ${h} mm`) }; }
    // 12/18 성형해석: 쉘 두께 — 판재(두께 없는 면)를 한 장 쉘로 풀 때. fem thick 2 [부품], shell 을 붙이면 닫힌 형상도 겉면 쉘로
    if (sub === 'thick' || sub === 'thickness' || sub === '두께') { const t = need(firstNum({ kv: o.kv, pos: o.pos.slice(1) }, ['t', 'thick'], 't'), 't'); const nm = o.pos.slice(1).find(x => !/^[\d.]+$/.test(x) && !/^shell$/i.test(x)); const sh = o.pos.some(x => /^shell$/i.test(x));
      const L = MD.parts.filter(p => !nm || String(p.name).toLowerCase().split(' (')[0] === String(nm).toLowerCase() || String(p.name).toLowerCase() === String(nm).toLowerCase()); if (!L.length) throw new Error(T('두께를 줄 FEM 파트가 없습니다 — fem add 먼저', 'no FEM part — fem add first'));
      L.forEach(p => { p.t = t; if (sh) p.forceShell = true; const M = window.SWFem && SWFem.mesh && SWFem.mesh(p.comp); if (M) M.stale = true; }); F.tree(); return { text: T(`쉘 두께 ${t} mm`, `shell thickness ${t} mm`) + (sh ? T(' · 닫힌 형상도 겉면 쉘', ' · closed bodies as surface shell') : '') + ' → ' + L.map(p => p.name).join(', ') }; }
    if (sub === 'material' || sub === '재질') { const k = String(o.pos[1] || '').toLowerCase(), m = MATS[k]; const E = m ? m[0] : num(o.kv.e, 'E'), nu = m ? m[1] : num(o.kv.nu || 0.3, 'nu');
      MD.parts.forEach(p => { p.E = E; p.nu = nu; p.mat = m ? m[2] : 'E' + E; p.matRef = null; }); F.tree(); return { text: `E ${E} MPa, ν ${nu}` }; }
    // 12/16 대표님 "격자 크기·모양·품질(가로세로 비)이 깨지면 해석이 맞지 않는다" (136번): fem mesh quality = 품질 숫자, fem mesh 뒤에도 요약
    const femQ = () => { const L = (F.quality && F.quality()) || []; return { L, text: L.map(q => q.name + ': ' + SWMeshQ.text(q) + ' → ' + ({ ok: T('좋음', 'OK'), warn: T('주의', 'warn'), bad: T('나쁨 — 격자를 고치십시오', 'BAD — remesh'), inverted: T('뒤집힌 요소 — 격자를 고치십시오', 'INVERTED — remesh') })[q.verdict]).join('\n') }; };
    if ((sub === 'mesh' || sub === '격자') && /^(quality|품질|q)$/i.test(o.pos[1] || '')) { if (!F.state().meshed && !(F.quality && F.quality().length)) throw new Error(T('먼저 fem mesh 로 격자를 만드세요', 'run fem mesh first')); const Q = femQ(); return { text: Q.text || T('품질을 아직 계산하지 못했습니다', 'quality not computed yet'), data: Q.L }; }
    if (sub === 'mesh' || sub === '격자') { if (!MD.parts.length) femComps().forEach(c => F.addPart(c.id)); { const hz = firstNum({ kv: o.kv, pos: [] }, ['size', 'h', '크기']); if (hz != null) MD.parts.forEach(p => { p.h = hz; p.hmin = +(hz / 10).toPrecision(2); }); }   /* 12/31: fem mesh size:4 (전에는 「모르는 값 이름 size」) */ await F.meshAll(); const s = F.state(); if (!s.meshed) { const mm = (document.getElementById('msg') || {}).textContent || ''; throw new Error(/실패|fail/i.test(mm) ? mm : T('격자를 못 만들었습니다', 'meshing failed')); } const Q = femQ(); return { text: T(`격자 ${s.meshed}개 파트 완료`, `meshed ${s.meshed} part(s)`) + (Q.L.length ? '\n' + Q.text : ''), data: Q.L }; }
    if (sub === 'fix' || sub === '고정') return femBc('fixed', o);
    if (sub === 'disp' || sub === '변위') return femBc('disp', o);
    if (sub === 'force' || sub === '힘') return femBc('force', o);
    if (sub === 'pressure' || sub === '압력') return femBc('pressure', o);
    // 열전달 말로 거는 조건 (대표님 12/27): temp <면> 20 · heat <면> 50 · flux <면> 200
    { const tk = { temp: ['fixed', 'temp'], temperature: ['fixed', 'temp'], '온도': ['fixed', 'temp'], heat: ['force', 'q'], '열량': ['force', 'q'], flux: ['pressure', 'qf'], '열유속': ['pressure', 'qf'] }[sub];
      if (tk) { if (!SWFem.phys || SWFem.phys() !== 'thermal') throw new Error(T('열전달에서만 씁니다 — analysis type thermal 먼저', 'heat transfer only — analysis type thermal first'));
        const v = o.kv.at ? o.pos[1] : o.pos[2]; if (o.kv[tk[1]] === undefined) { if (v === undefined) throw new Error(T(`값이 없습니다 — 예: analysis ${sub} xmin 20`, `no value — e.g. analysis ${sub} xmin 20`)); o.kv[tk[1]] = v; if (o.kv.at) o.pos.length = 1; } return femBc(tk[0], o); } }
    if (sub === 'solve' || sub === '풀기') { if (!F.state().meshed) { if (!MD.parts.length) femComps().forEach(c => F.addPart(c.id)); await F.meshAll(); }
      if (/^(web|pc|cloud)$/.test(o.on || '')) try { localStorage.setItem('swcad.fem.run', o.on); } catch (e) { }   // fem solve on:web|pc|cloud — 모두 같은 Rust 솔버
      if (SWFem.phys && SWFem.phys() === 'em_static' && SWFem.em) { said = ''; const J = await SWFem.em.solve(); if (!J || !J.text) throw new Error(T('전자기장을 풀지 못했습니다 — 격자·전위 고정(d <세트> volt=)·소재를 확인하십시오', 'EM not solved — check mesh, fixed potential and materials') + (said ? ' · ' + said : '')); return { text: J.text, summary: SWFem.em.summary() }; }   // 12/25 전자기장 = 브라우저 Rust swem
      const r0 = F.res(); said = ''; const J = await ACT.fem_solve(), s = femSum(); if (!s || F.res() === r0) { if (/포트란|Fortran/.test(said)) return { text: said };   // 12/16 「빼기」: 브라우저 안 솔버 없음 → 입력을 내려받고 포트란(내 PC·내 클라우드)으로
        throw new Error((SWFem.phys && SWFem.phys() === 'thermal' ? T('풀지 못했습니다 — 온도(analysis temp)·열량(analysis heat)·열전도율을 확인하세요', 'not solved — check analysis temp / heat and conductivity') : T('풀지 못했습니다 — 구속(fem fix)·하중(fem force)을 확인하세요', 'not solved — check fem fix / fem force')) + (said ? ' · ' + said : '')); }
      const qb = femQ().L.filter(q => q.verdict === 'bad' || q.verdict === 'inverted'); return { text: (s.tMax != null ? T(`풀었습니다 — 온도 최소 ${s.tMin} °C · 최대 ${s.tMax} °C`, `solved — temperature min ${s.tMin} °C · max ${s.tMax} °C`) + (J && J.qin_W != null ? T(` · 들어간 열 ${+J.qin_W.toPrecision(5)} W · 솔버 ${J.solver}`, ` · heat in ${+J.qin_W.toPrecision(5)} W · solver ${J.solver}`) : '') + (J && (J.warn || []).length ? ' · ' + J.warn.join(' / ') : '') : T(`풀었습니다 — 최대 Mises ${s.maxMises} MPa · 최대 변위 ${s.maxDisp} mm`, `solved — max Mises ${s.maxMises} MPa · max displacement ${s.maxDisp} mm`)) + (said ? ' · ' + said : '') + (qb.length ? T(` · ⚠ 격자 품질 나쁨(${qb.map(q => q.name + ' ' + q.bad + '개').join(', ')}) — 답을 믿기 전에 fem mesh quality 로 보고 격자를 고치십시오`, ` · ⚠ poor mesh (${qb.map(q => q.name + ' ' + q.bad).join(', ')}) — check fem mesh quality and remesh before trusting the result`) : '') }; }
    // 12/16 대표님 "애니메이션으로, 플레이 기능", "결과 파일로 별도 프로그램에서 리뷰" (124번)
    if (sub === 'play' || sub === '재생') { if (!F.res()) throw new Error(T('결과가 없습니다 — fem solve 먼저', 'no result — run fem solve')); const m = String(o.pos[1] || 'deform').toLowerCase(); const mode = /^(step|steps|stg|단계)/.test(m) ? 'stg' : 'def'; const sp = +(o.kv.speed || o.kv.x || 1) || 1;
      F.play({ mode, speed: sp, loop: !/^(once|한번)$/.test(String(o.pos[2] || o.kv.loop || '')) }); return { text: T(`재생 중 (${mode === 'stg' ? '단계' : '변형'}, ×${sp}) — 멈추려면 fem stop`, `playing (${mode === 'stg' ? 'steps' : 'deform'}, ×${sp}) — fem stop to stop`) }; }
    if (sub === 'stop' || sub === '멈춤') { F.stop(); return { text: T('재생 멈춤', 'stopped') }; }
    if (sub === 'vtu' || (sub === 'export' && /vtu/i.test(o.pos[1] || ''))) { if (!F.res()) throw new Error(T('결과가 없습니다 — fem solve 먼저', 'no result — run fem solve')); await F.exportVtu(); return { text: T('VTU 저장 — ParaView 로 여십시오', 'VTU saved — open in ParaView') }; }
    if (sub === 'video' || sub === '영상') { if (!F.res()) throw new Error(T('결과가 없습니다 — fem solve 먼저', 'no result — run fem solve')); const ps = o.pos.slice(1).map(x => String(x).toLowerCase()); const fmt = ps.includes('gif') ? 'gif' : 'mp4';
      const r = await F.recVideo({ mode: ps.some(x => /^(step|steps|stg|단계)/.test(x)) ? 'stg' : 'def', format: fmt, speed: +(o.kv.speed || 1) || 1, fps: +(o.kv.fps || 0) || undefined, cycles: +(o.kv.cycles || 0) || undefined, view: o.kv.view, zoom: +(o.kv.zoom || 0) || undefined, w: +(o.kv.w || o.kv.width || 0) || undefined });
      return { text: r ? T('영상 저장: ', 'video saved: ') + r.name : T('영상을 못 만들었습니다', 'video failed') }; }
    if (sub === 'view' || sub === '시점') { const a = String(o.pos[1] || 'list').toLowerCase(); if (a === 'save' || a === '저장') { const nm = F.viewSave(o.pos[2] || o.kv.name); return { text: T('시점 저장: ', 'view saved: ') + nm + T(' — fem video view=', ' — fem video view=') + nm }; }
      return { text: T('저장한 시점: ', 'saved views: ') + (Object.keys(F.views()).join(', ') || T('없음', 'none')) + ' · iso|front|back|top|bottom|left|right' }; }
    if (/^(help|도움말|\?)$/.test(sub)) return { text: T('fem 다음: add | size h | thick t [shell] | material … | mesh [size:h] | fix <면> | force <면> fx= fy= fz= | pressure <면> p= | disp <면> ux= | solve | modal [모드 수] | harmonic … | result', 'fem: add | size h | thick t | material … | mesh [size:h] | fix | force | pressure | disp | solve | modal | harmonic … | result') };   // 12/31: fem help 가 ERR 로 나오던 것
    throw new Error(T('fem 다음: add | size h | thick t [shell] | material steel|al|ss|abs|pla|cfrp | mesh | fix <면> | force <면> fx= fy= fz= | pressure <면> p= | disp <면> ux= | solve | modal [모드 수] | harmonic [fmin= fmax= points= zeta= modes= base=x|y|z acc=] | response [node=N|at=x,y,z] [dir=x|y|z|mag] [kind=u|v|a] [csv] | shape f=<Hz> | result | play [deform|steps] speed= | stop | vtu | video [deform|steps] [mp4|gif] view= zoom= fps= | view save <이름> | view list | clear', 'fem: add | size h | material … | mesh | fix <face> | force <face> fx= fy= fz= | pressure <face> p= | disp <face> ux= | solve | modal [n] | result | clear'));
    })(); } finally { window.notice = nt0; }
  });
  const RB = async (c, why) => { if (!window.SWRobotWB) throw new Error(T('Robot 작업대가 아직 안 켜졌습니다', 'Robot workbench not loaded')); const r = await SWRobotWB.run(c); if (!r || r.ok === false) throw new Error((r && r.error) || why || T('로봇 명령 실패', 'robot command failed')); return r; };
  const nums = a => a.map(x => num(x, 'value'));
  // 12/16 대표님 137번: 「MESH 통합 제어」 = mesh …, 「해석 조건」 = analysis …  (옛 fem … 은 그대로 쓰임)
  const femRun = o => C.find(c => c.name === 'fem').run(o);
  def('mesh', 'MESH 통합 제어', 'add|size|make|quality|view|elem [quad|tri|hex|tet]|elemview [on|off]|mid — 스캔 메쉬: scan|check|holes|fill|clean|cut|cutball|keep|reduce|revert|apply|copy|export|planes|rebuild', ['격자·메쉬를 다루는 곳 하나(MESH 통합 제어): 해석 격자 mesh add → mesh size 4 → mesh make → mesh quality, 스캔 메쉬 고치기 mesh holes / mesh fill / mesh clean …', 'MESH Integrated Control: analysis mesh (mesh add, size, make, quality) and scan mesh repair (mesh holes, fill, clean …)'], async o => {
    const sub = String(o.pos[0] || '').toLowerCase();
    if (window.SWScan && SWScan.meshSubs && SWScan.meshSubs.includes(sub)) return SWScan.meshCmd(o);   // 스캔 메쉬 고치기 (스캔 글 명령 스레드)
    // 아래 막대 [보기] 와 같은 일 (대표님 12/16 "메쉬 보기 쉽게, 아래에"): mesh view [both|faces|quality|edges|hidden] — 빈칸이면 다음 보기
    if (sub === 'on' || sub === '켜기' || sub === 'bench') { if (!window.SWFem || !SWFem.bench) throw new Error('FEM'); SWFem.bench('mesh'); return { text: T('메쉬 작업대 (MESH 통합 제어 — 격자·도메인만)', 'Mesh workbench (meshing and domains only)') }; }   // 138번: 위 [메쉬] 단추와 같음
    // 12/18 성형해석(154번): mesh mid [부품] [t=2] — 두께 있는 판재에서 중립면 한 장을 뽑아 새 부품 <이름>_mid 로 넣음 (Rust midsurf)
    if (sub === 'mid' || sub === 'midsurface' || sub === '중립면') { if (!window.SWFem || !SWFem.midSurface) throw new Error('FEM');
      const nm = o.pos.slice(1).find(x => !/^[\d.]+$/.test(x)); const L = femComps().filter(c => !nm || String(c.name).toLowerCase() === String(nm).toLowerCase() || String(c.name).toLowerCase().split(' (')[0] === String(nm).toLowerCase());
      if (!L.length) throw new Error(T('부품이 없습니다 — asm list 로 이름 확인', 'no component — check asm list'));
      const tt = +(o.kv.t || o.pos.slice(1).find(x => /^[\d.]+$/.test(x)) || 0); const out = [];
      for (const c of L) { let R; try { R = await SWFem.midSurface(c.id, tt); } catch (e) { out.push(c.name + ': ' + (e.message || e)); continue; }
        if (!R.stl) { out.push(R.name + ': ' + R.msg); continue; }
        const base = String(R.name).split(' (')[0] + '_mid.stl'; let s = ''; for (let i = 0; i < R.stl.length; i += 0x8000) s += String.fromCharCode.apply(null, R.stl.subarray(i, i + 0x8000));
        SW.send({ t: 'file', op: 'component', name: base, b64: btoa(s) });
        out.push(T(`${R.name}: 중립면 → ${base} (삼각형 ${R.tris}, 넓이 ${R.area.toFixed(0)} mm², 잰 두께 평균 ${R.t.avg.toFixed(3)} · ${R.t.min.toFixed(3)}~${R.t.max.toFixed(3)} mm${R.miss ? ', 못 잰 점 ' + R.miss : ''})`, `${R.name}: mid-surface → ${base} (${R.tris} tris, ${R.area.toFixed(0)} mm², thickness avg ${R.t.avg.toFixed(3)}, ${R.t.min.toFixed(3)}–${R.t.max.toFixed(3)} mm)`)); }
      return { text: out.join('\n') }; }
    if (sub === 'view' || sub === '보기') { const m = o.pos[1], own = window.SWMeshBar && SWMeshBar.owner();
      if (own === 'flow' && window.SWFlow && SWFlow.view) return { text: T('보기: ', 'View: ') + SWFlow.view(m) };
      if (own === 'scan' && window.SWScan && SWScan.view) return { text: T('보기: ', 'View: ') + SWScan.view(m) };
      if (!window.SWFem || !SWFem.view) throw new Error(T('FEM 이 아직 준비되지 않았습니다', 'FEM not ready')); return { text: T('보기: ', 'View: ') + SWFem.view(m) }; }
    // 12/26 요소 모양: mesh elem [quad|tri] [파트|all] = 쉘을 사각형(S4·S8)·삼각형(S3·S6)으로 짬, mesh elem [hex|tet] = 밀어낸 고체를 육면체(C3D8·C3D20)·사면체로 짬(181번), mesh elemview [on|off] = 솔버 요소 그대로 ↔ 그림용 삼각형 분할 (아래 막대 단추·글쇠 Q)
    if (sub === 'elem' || sub === 'element' || sub === '요소') { if (!window.SWFem || !SWFem.elem) throw new Error('FEM'); return { text: SWFem.elem(o.pos[1], o.pos[2]) }; }
    if (sub === 'elemview' || sub === '요소보기') { if (!window.SWFem || !SWFem.elemView) throw new Error('FEM'); return { text: SWFem.elemView(o.pos[1]) }; }
    const MAP = { make: ['mesh'], generate: ['mesh'], '만들기': ['mesh'], '생성': ['mesh'], quality: ['mesh', 'quality'], q: ['mesh', 'quality'], '품질': ['mesh', 'quality'], add: ['add'], '넣기': ['add'], size: ['size'], '크기': ['size'] };
    const m = MAP[sub || 'quality']; if (!m) throw new Error(T('mesh 하위 명령: add · size · make · quality · view · elem · elemview (스캔 메쉬: ', 'mesh sub-commands: add · size · make · quality · view · elem · elemview (scan mesh: ') + ((window.SWScan && SWScan.meshSubs) || []).join(' · ') + ')');
    return femRun(Object.assign({}, o, { pos: m.concat(o.pos.slice(1)) }));
  });
  // 「소재」 묶음 (대표님 12/16 "소재 정의를 따로 — 강성·마찰·감쇠 → 파트·메쉬에 적용", 137번)
  def('material', '소재', 'list|categories|library [분류|글]|find <글…>|info <카드 id>|define <이름> [lib:Steel] E= nu= rho= sy= mu= alpha= beta= kind=fluid visc= sigma= theta=|apply <이름> [파트…|all]|delete <이름>', ['소재를 정의하고 파트(격자)에 적용: material define Al lib:Al6061 → material apply Al all, 목록 material list, 기본 소재 찾기 material find 판재 · material info STL-DC04', 'Define materials and apply them to parts: material define Al lib:Al6061, material apply Al all'], async o => {
    const F = FE(), sub = String(o.pos[0] || 'list').toLowerCase(), name = o.pos[1] != null ? String(o.pos[1]) : '';
    const em = m => (m.epsr != null ? ' εr ' + m.epsr : '') + (m.econd != null ? ' σe ' + m.econd + ' S/m' : '') + (m.mur != null ? ' μr ' + m.mur : '') + (m.br ? ' Br ' + m.br + ' T' : '');   // 12/25 전자기·자료 카드(EOS·섬유·성형)는 E 대신 제 값
    const show = m => m.name + ': ' + (m.kind === 'fluid' ? 'fluid ρ ' + m.rho + ' μ ' + m.visc + ' Pa·s' : m.data ? (m.model || '') + (m.rho ? ' ρ ' + m.rho : '') + T(' (자료 카드)', ' (data card)') : /^SW_03/.test(m.model || '') ? em(m).trim() : 'E ' + m.E + ' ν ' + m.nu + (m.rho ? ' ρ ' + m.rho : '') + (m.sy ? ' σy ' + m.sy : '') + (m.mu != null ? ' μ ' + m.mu : '') + (m.alpha || m.beta ? ' α ' + (m.alpha || 0) + ' β ' + (m.beta || 0) : ''));
    if (sub === 'list' || sub === '목록') { const L = SWFem.mats(), use = n => F.model().parts.filter(p => p.matRef === n).map(p => p.name); return { text: L.length ? L.map(m => show(m) + ' → ' + (use(m.name).join(', ') || '-')).join('\n') : T('소재 없음 — material define …', 'no materials — material define …'), mats: L }; }
    // 12/25 기본 소재 목록(라이브러리 카드 전부): library [분류|글] · find <글…> · info <카드 id> · categories
    const row = m => m.name + (m.title ? ' — ' + m.title : '') + ' [' + (m.status || '-') + ']' + '  ' + show(Object.assign({}, m, { name: '' })).slice(2);
    if (sub === 'categories' || sub === 'cat' || sub === '분류') { const C = {}; SWFem.matLib.forEach(m => { C[m.cat || '-'] = (C[m.cat || '-'] || 0) + 1; }); return { text: Object.entries(C).map(([k, n]) => k + ': ' + n).join('\n') + T('\n모두 ', '\ntotal ') + SWFem.matLib.length }; }
    if (sub === 'library' || sub === 'lib' || sub === '라이브러리' || sub === 'find' || sub === '찾기' || sub === 'search') { const q = o.pos.slice(1).join(' '), L = q ? SWFem.matSearch(q) : SWFem.matLib; if (!L.length) return { text: T('찾은 소재 없음: ', 'no material found: ') + q + T(' — material categories 로 분류를 보십시오', ' — see material categories') }; return { text: L.map(row).join('\n') + '\n(' + L.length + T('개 · 자세히: material info <이름>', ' · details: material info <name>') + ')', mats: L }; }
    if (sub === 'info' || sub === '정보' || sub === 'show' || sub === 'card') { if (!name) throw new Error('material info <카드 id | 별칭>'); return { text: SWFem.matInfo(name), card: SWFem.matCard(SWFem.matFind(name) ? SWFem.matFind(name).cardId || '' : name) }; }
    if (sub === 'define' || sub === '정의' || sub === 'new') { const kv = o.kv || {}, q = { name, lib: kv.lib, kind: kv.kind, vmodel: kv.vmodel, note: kv.note };
      ['E', 'nu', 'rho', 'sy', 'mu', 'alpha', 'beta', 'visc', 'k', 'n', 'sigma', 'theta', 'cond', 'epsr', 'econd', 'mur', 'br'].forEach(k => { const v = kv[k] != null ? kv[k] : kv[k.toLowerCase()]; if (v != null) q[k] = v; });
      if (!q.name && !q.lib) throw new Error(T('material define <이름> [lib:목록 이름] E= nu= …', 'material define <name> [lib:…] E= nu= …')); const m = SWFem.matDefine(q); return { text: T('소재 ', 'material ') + show(m) }; }
    if (sub === 'apply' || sub === '적용') { if (!name) throw new Error('material apply <이름> [파트…|all]'); const L = SWFem.matApply(name, o.pos.slice(2).map(String)); return { text: name + ' → ' + L.join(', ') }; }
    if (sub === 'delete' || sub === '지움' || sub === 'del') { SWFem.matDelete(name); return { text: T('지움 ', 'deleted ') + name }; }
    throw new Error(T('material 다음: list · categories · library · find · info · define · apply · delete', 'material: list · categories · library · find · info · define · apply · delete'));
  });
  def('analysis', '해석', 'status|on|progress [케이스] [dt:] [t0:] [t1:] [mode:]|project|project init|k open|k open <케이스>|k check|k parts|type static|nonlinear|modal|harmonic|thermal|flow|em|option nlgeom= plastic= hard= inc= incmin= incmax= nmax= modes= fmin= fmax= points= zeta= base= acc=|solver web|pc|cloud [inp=swx|ccx]|model 3d|plane_stress|plane_strain|axisym|shell|beam|material|fix|disp|force|pressure|solve|modal|result|play|stop|vtu|video', ['모든 해석에 같은 조건 명령: analysis fix xmin → analysis force xmax fz=-1000 → analysis solve, 지금 상태 analysis status (AI 가 읽음)', 'One set of condition commands for every analysis: analysis fix / force / solve, analysis status for the AI'], async o => {
    const sub = String(o.pos[0] || '').toLowerCase(), F = FE();
    // 12/18 성형해석(156번): analysis k open|folder|case <이름>|check|parts — LS-DYNA .k 읽기·점검 (Rust kdeck). 원본은 Analysis_SW, .k 는 보기·점검용
    // 12/18 기본 자료 구성: analysis project [init] — 해석마다 <Product>.<해석>.Analysis_SW 원본 + 같은 이름 폴더(solver·results·report)
    // 12/18 대표님 "중간에 결과 보여줘 하면 자동으로": analysis progress — swform 결과 폴더 → 부품별 색·응력 GIF (Rust swgif.wasm, ext/fem/swgif.js)
    if (/^(progress|중간결과|중간|진행|gif)$/.test(sub)) { if (!window.SWResultGif) throw new Error('SWResultGif');
      const tk = k => { const m = o.pos.map(x => /^t([01])[:=](.+)$/i.exec(x)).find(m => m && m[1] === k); return m ? m[2] : o.kv['t' + k]; };
      const q = { case: o.pos.slice(1).find(x => !/^(front|pick)$/i.test(x) && !/^t[01][:=]/i.test(x)), dt: o.kv.dt, t0: tk('0'), t1: tk('1'), mode: o.kv.mode, max: o.kv.max, smax: o.kv.smax, fps: o.kv.fps, w: o.kv.w, h: o.kv.h, front: flag(o, 'front'), pick: flag(o, 'pick') };
      const r = await SWResultGif.progress(q); return { text: r.text }; }
    if (sub === 'project' || sub === '프로젝트') { if (!window.SWAnalysis || !SWAnalysis.project) throw new Error('SWAnalysis');
      const prod = (window.swAsmFiles && swAsmFiles.product && swAsmFiles.product()) || 'Product1', init = /^(init|make|만들기)$/i.test(String(o.pos[1] || ''));
      const L = await SWAnalysis.project(prod, init); if (!L.length) return { text: T('해석이 없습니다 — analysis type … 로 먼저 만드십시오', 'no analysis yet') };
      return { text: (init ? T('만들었음 (저장 폴더 안):\n', 'created in the save folder:\n') : '') + L.map(x => `${x.name} (${x.type})\n  ${x.root}.Analysis_SW ← ${T('원본', 'master')}\n  ${x.solver}/  ${x.input}\n  ${x.results}/<${T('케이스', 'case')}>_<${T('솔버', 'solver')}>/  ${x.output}\n  ${x.report}/`).join('\n') }; }
    if (sub === 'k' || sub === 'lsdyna' || sub === 'dyna') { if (!window.SWFem || !SWFem.importK) throw new Error('FEM');
      const a = String(o.pos[1] || 'check').toLowerCase();
      if (a === 'open' && o.pos[2]) { const r = await SWFem.openKCase(o.pos[2]); return { text: T(`열었음: 파트 ${r.parts} · 접촉 ${r.contacts} · 운동·하중 ${r.motions} · 오류 ${r.errors} · 주의 ${r.warnings}`, `opened: ${r.parts} parts, ${r.contacts} contacts, ${r.errors} errors, ${r.warnings} warnings`) }; }
      if (a === 'open' || a === 'folder' || a === '열기') { const n = await SWFem.openKFolder(); return { text: n ? T('열었음: ', 'opened: ') + n : T('고른 폴더 없음', 'no folder') }; }
      const S = SWFem.kSummary(); if (!S) throw new Error(T('읽은 .k 가 없습니다 — analysis k open', 'no .k loaded — analysis k open'));
      if (a === 'parts' || a === '파트') return { text: S.parts.map(p => { const st = (S.stat || []).find(x => x.pid === p.pid) || {}; return `PART ${p.pid} ${p.title} · MID ${p.mid} · ELFORM ${p.elform} · t ${p.t} · ${T('요소', 'elem')} ${st.ne || 0}`; }).join('\n') + '\n' + S.contacts.map(c => `${c.kind} ${c.ssid}↔${c.msid} FS ${c.fs}`).join('\n') };
      if (a === 'check' || a === '점검') return { text: S.name + '\n' + S.ctrl + '\n' + S.checks.map(c => `[${c.lvl}] ${c.msg}`).join('\n') };
      throw new Error('analysis k open|open <케이스>|check|parts'); }
    if (!sub || sub === 'status' || sub === '상태') {
      const M = F.model(), Q = (F.quality && F.quality()) || [], R = F.res && F.res(), sm = femSum();
      const S = { type: M.type || 'static', physics: SWFem.phys ? SWFem.phys() : M.type, bench: SWFem.bench ? SWFem.bench() : '', options: SWFem.opt ? SWFem.opt() : {}, parts: M.parts.map(p => p.name + (p.matRef || p.mat ? ' [' + (p.matRef || p.mat) + ']' : '')), materials: (window.SWFem && SWFem.mats ? SWFem.mats() : []).map(m => m.name), meshed: F.state().meshed, quality: Q.map(q => ({ name: q.name, ne: q.ne, qmin: +q.qmin.toFixed(3), armax: +q.armax.toFixed(1), bad: q.bad, warn: q.warn, inverted: q.inv, verdict: q.verdict })),
        restraints: M.bcs.filter(b => b.type === 'fixed' || b.type === 'disp').length, loads: M.bcs.filter(b => b.type === 'force' || b.type === 'pressure').length, couplings: M.cps.length, sets: (M.nsets || []).length,
        result: R ? { name: R.name, cols: R.cols, ...(sm || {}) } : null, run: (() => { try { const v = localStorage.getItem('swcad.fem.run'); return v && v !== 'web' ? v : 'pc'; } catch (e) { return 'pc'; } })() };
      const bad = S.quality.filter(q => q.verdict === 'bad' || q.verdict === 'inverted');
      const next = !S.parts.length ? 'mesh add' : !S.meshed ? 'mesh make' : bad.length ? 'mesh size (smaller) / mesh local → mesh make' : !S.restraints ? (S.physics === 'thermal' ? 'analysis temp …' : 'analysis fix …') : !S.loads ? (S.physics === 'thermal' ? 'analysis heat … / flux …' : 'analysis force … / pressure …') : !R ? 'analysis solve' : 'analysis result / analysis video';
      return { text: T(`해석 ${S.type} · 파트 ${S.parts.length} · 소재 ${S.materials.join('/') || '없음'} · 격자 ${S.meshed ? '있음' : '없음'}${bad.length ? ' ⚠ 품질 나쁨' : ''}${S.physics === 'thermal' ? ` · 온도 조건 ${S.restraints} · 열 조건 ${S.loads}` : ` · 구속 ${S.restraints} · 하중 ${S.loads}`} · 결과 ${R ? '있음' : '없음'} → 다음: ${next}`, `analysis ${S.type} · parts ${S.parts.length} · materials ${S.materials.join('/') || 'none'} · mesh ${S.meshed ? 'yes' : 'no'}${bad.length ? ' ⚠ poor quality' : ''} · restraints ${S.restraints} · loads ${S.loads} · result ${R ? 'yes' : 'no'} → next: ${next}`), data: Object.assign(S, { next }) };
    }
    // 해석 유형(이상화) — 대표님 12/16 "평면 변형·평면 응력·1D 빔·2.5D 쉘 구분해야 정상 해석"
    if (sub === 'model' || sub === '유형' || sub === 'ideal') { const K = { auto: 'auto', '자동': 'auto', '3d': '3d', solid: '3d', '고체': '3d', plane_stress: 'plane_stress', pstress: 'plane_stress', '평면응력': 'plane_stress', plane_strain: 'plane_strain', pstrain: 'plane_strain', '평면변형': 'plane_strain', axisym: 'axisym', '축대칭': 'axisym', shell: 'shell', '쉘': 'shell', beam: 'beam', '빔': 'beam' };
      const k = o.pos[1] == null ? null : K[String(o.pos[1]).toLowerCase()]; if (o.pos[1] != null && !k) throw new Error('analysis model auto | 3d | plane_stress | plane_strain | axisym | shell | beam [t=두께]');
      const r = SWFem.ideal(k, o.kv && o.kv.t); return { text: T('해석 유형: ', 'idealization: ') + r.name + (r.thick ? ' · t ' + r.thick + ' mm' : '') + (r.ideal === 'beam' ? T(' — 빔은 AI 가 라이브러리 MOD-005 로 풉니다', ' — beam: AI with library MOD-005') : '') + ((r.warn || []).length ? '\n⚠ ' + r.warn.join('\n⚠ ') : '') }; }
    // 138번: 위 [해석] 단추 = 해석 작업대, 종류만 바뀜 (대표님 12/16 "유체·구조·전자기장·열전달·비선형, 해석 옵션·솔버 설정, 창은 모두 커맨드로")
    if (sub === 'on' || sub === 'bench' || sub === '켜기') { SWFem.bench('ana'); return { text: T('해석 작업대 — 종류 ', 'Analysis workbench — ') + SWFem.phys() }; }
    if (sub === 'type' || sub === '타입' || sub === '종류' || sub === 'physics') { if (o.pos[1] == null) return { text: SWFem.physList().map(p => (p.key === SWFem.phys() ? '● ' : '  ') + p.key + ' — ' + p.name + (p.browser ? '' : T(' (PC·AI 로 풂)', ' (PC / AI)'))).join('\n') };
      const k = SWFem.phys(String(o.pos[1])); const rf = SWFem.refitElems ? await SWFem.refitElems() : ''; return { text: T('해석 종류 = ', 'physics = ') + k + rf + (k === 'flow' ? T(' — 이어서 flow … 명령 (예: flow example knife)', ' — continue with flow … commands') : k === 'em_static' ? T(' — 전자기장: em type … → d <세트> volt= → analysis solve (브라우저 Rust, MOD-007 swem). em help', ' — EM: em type … → d <set> volt= → analysis solve (browser Rust, MOD-007 swem). em help') : k === 'thermal' ? T(' — 온도 analysis temp <면> 20 (°C) · 열량 analysis heat <면> 50 (W) · 열유속 analysis flux <면> 200 (W/m²), 소재 cond= · 과도·경화 발열·스프링인은 therm … (therm help)', ' — analysis temp <face> 20 (°C) · heat <face> 50 (W) · flux <face> 200 (W/m²), material cond= · transient / cure / spring-in: therm … (therm help)') : '') }; }
    if (sub === 'option' || sub === 'options' || sub === '옵션') { const kv = o.kv || {}; if (Object.keys(kv).length) SWFem.opt(kv); return { text: T('해석 옵션 (', 'options (') + SWFem.phys() + '): ' + (SWFem.optText() || JSON.stringify(SWFem.opt())), options: SWFem.opt() }; }
    if (sub === 'solver' || sub === '솔버' || sub === 'run') { const w = String(o.pos[1] || '').toLowerCase(), W = { web: 'web', browser: 'web', '브라우저': 'web', cloud: 'cloud', '클라우드': 'cloud', pc: 'pc', vscode: 'pc', ai: 'ai' };
      if (w && !W[w]) throw new Error(T('analysis solver web | pc | cloud [inp=swx|ccx] — 모두 같은 Rust 솔버', 'analysis solver web | pc | cloud [inp=swx|ccx] — same Rust solver')); if (W[w]) localStorage.setItem('swcad.fem.run', W[w]); if (o.kv && o.kv.inp) { const v = String(o.kv.inp).toLowerCase(); if (v !== 'ccx' && v !== 'swx') throw new Error('inp=ccx|swx'); F.model().solver = v; }
      return { text: T('실행 위치 ', 'solve on ') + (localStorage.getItem('swcad.fem.run') || 'web') + ' · .inp ' + (F.model().solver || 'ccx') }; }
    if (SWFem.phys && SWFem.phys() === 'flow' && window.SWFlow && SWFlow.cmd && !['fix', 'disp', 'force', 'pressure', 'material'].includes(sub)) return Object.values(o.kv), SWFlow.cmd(String(o.raw || o.pos.join(' ')).replace(/^analysis\s*/i, ''));   // 유동이면 유동 명령으로 넘김 (유동 스레드 창구)
    return femRun(o);
  });
  const rbLoad = async id => { if (!window.SWRobotWB) throw new Error(T('Robot 작업대가 아직 안 켜졌습니다', 'Robot workbench not loaded')); if (!SWRobotWB.shown()) SWRobotWB.enter(); for (let k = 0; k < 150 && !SWRobotWB.ready(); k++) await sleep(100); await SWRobotWB.ready(); return RB({ cmd: 'robot.load', id }); };
  // 12/16 대표님 지침서 v3 9장: 원호 점(arc), 모르는 점 종류는 ERR, 점 속도 vel=, 점 지우기·고치기, 점 목록·경로 검사·회사별 프로그램 글을 터미널로
  const RBUSE = 'robot: list | load <id> | joints … | goto x y z [rx ry rz] [L] [vel=] | point J|L [vel=] | arc vx vy vz ex ey ez [angle=] [vel=] | points | del N | set N [vel=] [type=J|L] [here] | play | clear | check | program | tcp x y z [rx ry rz] | origin here|clear|x y z … | mount floor|wall|ceiling | place x y z [nx ny nz] | add <id> [x y z] | use <uid> | remove <uid> | cell | import tool|env | collide on|off [stop] | save cell|all|program | export [tsv] | api | run {JSON}';
  def('flow', '유동', 'new|parts|add|plane|sides|side|quality|example knife|new slot|knife|set|inlet|moving|rotate|wall|step add|solve|export|result|show|line|chart|time|play|stop|video|view|info|exit …', ['유동 해석을 글로 — 범용: flow new → flow add <파트>(그 모양이 유체 영역, wall 을 붙이면 막는 벽) → flow sides → flow side 2 inlet · flow side 4 outlet → flow inlet q:20 → flow step add run t:0.004 → flow quality(격자 크기·가로세로 비·품질 색) → flow solve · 예제: flow example knife(바로 보여 줌) · 나이프: flow new knife → flow moving u:5 → flow step add 가속 t:0.004 u:10 ramp → flow solve(크롬 안에서 풀기) → flow show stream:12 → flow line 3,0 3,0.3 → flow video mp4', 'Flow analysis by text — general: flow new → flow add <part> (its shape = fluid region; add wall for an obstacle) → flow sides → flow side 2 inlet · flow side 4 outlet → flow inlet q:20 → flow step add run t:0.004 → flow quality (mesh size, aspect ratio, quality colours) → flow solve · demo: flow example knife · knife case: flow new knife → moving u:5 → step add … → solve (in the browser) → show stream:12 → line … → video mp4'], async o => { if (!window.SWFlow) throw new Error(T('유동 작업대(flow.js)를 읽지 못했습니다', 'flow.js not loaded')); if (!isProd()) { SW.cmd('AsmBack'); await settle(150, 2500); } return window.SWFlow.cmd(o); });   // 12/16 부품 편집 중이면 조립으로 돌아와 이어 감(FEM 과 같게)
  // 12/16 대표님: 스캔 정렬·편차·메쉬 고치기·재구성도 글로 (계산은 devcalc Rust, 단추·창 없음) — ext/scan/scan.js SWScan.cmd
  def('scan', '스캔', 'help|state|roles|ref|use|swap|insert|align|dev|probe|inspect|report|png|export|mesh …|planes|solid {JSON}', ['3D 스캔을 글로: scan align(자동 정렬) → scan dev(편차 색·수치) → scan inspect(합격 판정) · 메쉬: scan mesh fill|clean|box|reduce|new · 재구성: scan planes → scan solid', '3D scan by text: scan align (auto) → scan dev (colour map + numbers) → scan inspect (pass/fail) · mesh: scan mesh fill|clean|box|reduce|new · rebuild: scan planes → scan solid'], async o => { if (!window.SWScan || !SWScan.cmd) throw new Error(T('3D 스캔 모듈(scan.js)을 읽지 못했습니다', 'scan.js not loaded')); return SWScan.cmd(o); });
  def('robot', '로봇', 'list|load <id>|joints q1 q2 …|goto x y z [rx ry rz] [L]|point J|L [vel=]|arc vx vy vz ex ey ez [angle=]|points|del N|set N [vel=] [here]|play|clear|check|program|tcp|origin|mount|place|add|use|remove|cell|import tool|env|urdf import [folder]|urdf export [cell]|urdf list|urdf remove <id>|collide|save|export|api|run {JSON}', ['로봇 작업대를 글로 (자세·이동·점·원호·재생·프로그램·툴·원점·배치·여러 대·저장)', 'Robot workbench by text (pose, move, points, arcs, play, program, tool, origin, placement, multi-robot, save)'], async o => {
    const sub = String(o.pos[0] || '').toLowerCase(), vel = o.kv.vel !== undefined ? num(o.kv.vel, 'vel') : undefined;
    if (sub === 'help' || sub === '도움말' || sub === '?') { const c = C.find(x => x.name === 'robot'); return { text: 'robot ' + (c ? c.args : '') + (c ? ' — ' + T(c.desc[0], c.desc[1]) : '') }; }   // 12/31: robot help 가 ERR 이던 것
    if (sub === 'list') { const r = await SWRobotWB.run({ cmd: 'robot.list' }).catch(() => null); return { text: (r && r.robots || []).map(b => `${b.id} — ${b.title}`).join('\n') || 'robot load doosan_a0509' }; }
    if (sub === 'load' || sub === '불러오기') { const r = await rbLoad(need(o.pos[1], 'id')); return { text: T('로봇: ', 'robot: ') + r.robot }; }
    if (sub === 'api') { const r = await SWRobotWB.run({ cmd: '?' }).catch(() => ({})); return { text: T('robot run {"cmd":"…", …} 로 부를 수 있는 것:\n', 'Callable with robot run {"cmd":"…", …}:\n') + (r.commands || []).join(', ') + T('\n예) robot run {"cmd":"check.pose"}', '\ne.g. robot run {"cmd":"check.pose"}') }; }
    if (sub === 'run') { const raw = o.raw.replace(/^\S+\s+\S+\s*/, ''); const c = JSON.parse(raw || '{}'); if (!c.cmd) throw new Error(T('robot run 에는 {"cmd":"…"} 가 있어야 합니다 — 목록은 robot api', 'robot run needs {"cmd":"…"} — see robot api')); const r = await RB(c); return { text: JSON.stringify(r).slice(0, 1200) }; }
    if (sub === 'urdf') { const w = String(o.pos[1] || '').toLowerCase(), w2 = String(o.pos[2] || '').toLowerCase();   // 12/16 URDF 읽기·내보내기 (ext/robot/urdf/swurdf.wasm)
      if (w === 'import' || w === '불러오기') { const r = await RB({ cmd: 'urdf.import', folder: /^(folder|폴더)$/.test(w2), tip: o.kv.tip, collision: /^(1|yes|true)$/i.test(String(o.kv.collision || '')) || undefined, add: o.kv.add === undefined ? undefined : !/^(0|no|false)$/i.test(String(o.kv.add)) });
        const rp = r.report || {}; return { text: T(`URDF 로봇: ${r.title} [${r.id}] · ${rp.axes}축 · 도달 ${rp.reachMm} mm · 삼각형 ${rp.triangles}`, `URDF robot: ${r.title} [${r.id}] · ${rp.axes} axes · reach ${rp.reachMm} mm · triangles ${rp.triangles}`) + ((rp.warnings || []).length ? T('\n알림: ', '\nnotes: ') + rp.warnings.join(' | ') : '') }; }
      if (w === 'export' || w === '내보내기') { const r = await RB({ cmd: 'urdf.export', scope: /^(cell|셀)$/.test(w2) ? 'cell' : 'robot' }); const rp = r.report || {}; return { text: T(`URDF 패키지: ${r.name} (${(r.bytes / 1024).toFixed(0)} KB) · ${rp.urdf} · 로봇 ${(rp.robots || []).length} · 물체 ${rp.objects}`, `URDF package: ${r.name} (${(r.bytes / 1024).toFixed(0)} KB) · ${rp.urdf} · robots ${(rp.robots || []).length} · objects ${rp.objects}`) + (rp.estimated ? T(' — 질량·관성·effort 일부 추정값', ' — some mass/inertia/effort values estimated') : '') }; }
      if (w === 'list' || w === '목록') { const r = await RB({ cmd: 'urdf.list' }); return { text: r.robots.map(b => `${b.id} — ${b.title} (${b.note})`).join('\n') || T('불러온 URDF 로봇이 없습니다 — robot urdf import', 'No imported URDF robots — robot urdf import') }; }
      if (w === 'remove' || w === '빼기') { const id = need(o.pos[2], 'id'); const r = await SWRobotWB.run({ cmd: 'urdf.remove', id }); return { text: r && r.ok ? T('라이브러리에서 뺌: ', 'removed: ') + id : T('불러온 로봇이 아님: ', 'not an imported robot: ') + id }; }
      throw new Error(T('robot urdf import [folder] [tip:링크] [add:no] | export [cell] | list | remove <id> — URDF(+STL·DAE·OBJ 메쉬, zip, ROS 패키지 폴더)를 로봇으로, 로봇·셀을 URDF 패키지 zip 으로', 'robot urdf import [folder] [tip:link] [add:no] | export [cell] | list | remove <id> — URDF (+STL/DAE/OBJ meshes, zip, ROS package folder) to a robot; robot or cell to a URDF package zip')); }
    if (!(SWRobotWB.state() || {}).robot) await rbLoad('doosan_a0509');
    const cur = () => (SWRobotWB.state() || {}).pose || [0, 0, 0, 180, 0, 0];
    const fill = v => { const c = cur(); return v.length >= c.length ? v.slice(0, c.length) : v.concat(c.slice(v.length)); };
    if (sub === 'joints' || sub === '관절') { const r = await RB({ cmd: 'robot.joints', q: nums(o.pos.slice(1)) }); return { text: 'q = ' + r.q.map(v => (+v).toFixed(1)).join(', ') }; }
    if (sub === 'goto' || sub === '이동') { const L = o.pos.some(p => /^l$/i.test(p)), v = nums(o.pos.slice(1).filter(p => !/^[lj]$/i.test(p)));
      const r = await RB({ cmd: 'move.goto', pose: fill(v), type: L ? 'L' : 'J', vel }, T('갈 수 없는 자세', 'unreachable pose')); return { text: 'q = ' + (r.q || []).map(x => (+x).toFixed(1)).join(', ') }; }
    if (sub === 'point' || sub === '점') { const ty = o.pos[1] === undefined ? 'J' : String(o.pos[1]).toUpperCase();
      if (ty === 'C') throw new Error(T('원호는 robot arc 경유x y z 끝x y z [angle=도] 로 넣으십시오', 'Add arcs with robot arc vx vy vz ex ey ez [angle=deg]'));
      if (ty !== 'J' && ty !== 'L') throw new Error(T(`점 종류 "${o.pos[1]}" 는 없습니다 — J 또는 L`, `No point type "${o.pos[1]}" — use J or L`));
      const r = await RB({ cmd: 'point.add', type: ty, vel }); return { text: T(`점 ${r.count}개`, `${r.count} points`) }; }
    if (sub === 'arc' || sub === '원호') { const v = nums(o.pos.slice(1)); if (v.length !== 6) throw new Error(T('robot arc 경유x 경유y 경유z 끝x 끝y 끝z [angle=도] [vel=mm/s] — 숫자 6개', 'robot arc vx vy vz ex ey ez [angle=deg] [vel=mm/s] — 6 numbers'));
      const r = await RB({ cmd: 'point.arc', via: v.slice(0, 3), end: v.slice(3, 6), angle: o.kv.angle !== undefined ? num(o.kv.angle, 'angle') : undefined, vel });
      return { text: T(`원호 점 — 반지름 ${r.radius} mm, ${r.sweep}°, 길이 ${r.length} mm, 중심 ${r.center.join(', ')} · 점 ${r.count}개`, `arc point — R ${r.radius} mm, ${r.sweep}°, length ${r.length} mm, center ${r.center.join(', ')} · ${r.count} points`) }; }
    if (sub === 'points' || sub === '점목록') { const r = await RB({ cmd: 'point.list' }); const f = a => a.map(x => (+x).toFixed(1)).join(', ');
      return { text: r.points.map((p, i) => `P${i + 1} ${p.type === 'C' ? 'MoveC' : p.type === 'L' ? 'MoveL' : 'MoveJ'} (${f(p.pose)}) vel=${p.vel}` + (p.type === 'C' ? ` via=(${f(p.via)})` + (p.angle ? ` angle=${p.angle}` : '') : '')).join('\n') || T('점 없음', 'no points') }; }
    if (sub === 'del' || sub === 'delete' || sub === '지움') { const r = await RB({ cmd: 'point.delete', index: need(o.pos[1] && num(String(o.pos[1]).replace(/^P/i, ''), 'N'), 'N') }); return { text: T(`지움 · 점 ${r.count}개`, `deleted · ${r.count} points`) + (r.warn ? ' · ' + r.warn : '') }; }
    if (sub === 'set' || sub === '고침') { const r = await RB({ cmd: 'point.set', index: need(o.pos[1] && num(String(o.pos[1]).replace(/^P/i, ''), 'N'), 'N'), vel, type: o.kv.type, here: o.pos.some(p => /^(here|여기)$/i.test(p)) }); return { text: `P${o.pos[1]} ${r.point.type} (${r.point.pose.map(x => (+x).toFixed(1)).join(', ')}) vel=${r.point.vel}` }; }
    if (sub === 'play' || sub === '재생') { const r = await RB({ cmd: 'sim.play' }, T('재생 중 멈춤(충돌·한계·갈 수 없는 자세)', 'stopped during play (collision, limit or unreachable)')); return { text: T('재생 끝', 'played') }; }
    if (sub === 'clear') { await RB({ cmd: 'point.clear' }); return { text: T('점 지움', 'points cleared') }; }
    if (sub === 'check') { const a = await SWRobotWB.run({ cmd: 'check.path' }).catch(e => ({ ok: false, issues: [e.message] })); const b = await SWRobotWB.run({ cmd: 'check.pose' }).catch(() => ({}));
      return { text: (a.ok ? T('경로 문제 없음', 'path OK') : T('경로 문제:\n', 'path issues:\n') + (a.issues || []).join('\n')) + T(' · 지금 자세 ', ' · current pose ') + (b.ok ? 'OK' : JSON.stringify(b)) }; }
    if (sub === 'program' || sub === '프로그램') { const r = await RB({ cmd: 'prog.text' }); return { text: `# ${r.lang} (${r.robot})\n` + (r.text || T('점이 없습니다', 'no points')) }; }
    // 12/16 화면 단추로만 되던 셀 일도 글로: 툴 TCP·작업 원점·설치·배치·여러 대·STP 불러오기·충돌·저장
    const n6 = a => { const v = nums(a); while (v.length < 6) v.push(0); return v.slice(0, 6); };
    const f1 = a => a.map(x => (+x).toFixed(1)).join(', ');
    if (sub === 'tcp' || sub === '툴') { const v = nums(o.pos.slice(1)); if (v.length < 3) throw new Error(T('robot tcp x y z [rx ry rz] — 끝단(플랜지)에서 툴 끝까지 mm·°', 'robot tcp x y z [rx ry rz] — flange to tool tip, mm / deg')); await RB({ cmd: 'tcp.set', tcp: n6(v) }); return { text: 'TCP = (' + f1(n6(v)) + ')' }; }
    if (sub === 'origin' || sub === '원점') { const w = String(o.pos[1] || '').toLowerCase();
      if (w === 'clear' || w === '지움') { await RB({ cmd: 'origin.set', clear: true }); return { text: T('작업 원점 지움(로봇 베이스 기준)', 'work origin cleared (robot base)') }; }
      if (w === 'here' || w === '여기') { await RB({ cmd: 'origin.set', tcp: true }); return { text: T('작업 원점 = 지금 툴 끝 자세', 'work origin = current tool pose') }; }
      const v = nums(o.pos.slice(1)); if (v.length < 3) throw new Error(T('robot origin here | clear | x y z [rx ry rz] (월드 mm·°)', 'robot origin here | clear | x y z [rx ry rz] (world mm / deg)'));
      await RB({ cmd: 'origin.set', world: n6(v) }); return { text: T('작업 원점 = (', 'work origin = (') + f1(n6(v)) + ')' }; }
    if (sub === 'mount' || sub === '설치') { const ty = String(o.pos[1] || '').toLowerCase(); if (!/^(floor|wall|ceiling)$/.test(ty)) throw new Error(T('robot mount floor|wall|ceiling [yaw:도] [base:x,y,z]', 'robot mount floor|wall|ceiling [yaw:deg] [base:x,y,z]'));
      const base = o.kv.base ? String(o.kv.base).split(',').map(x => num(x, 'base')) : undefined; await RB({ cmd: 'mount.set', type: ty, yaw: o.kv.yaw !== undefined ? num(o.kv.yaw, 'yaw') : undefined, base }); return { text: T('설치: ', 'mount: ') + ty }; }
    if (sub === 'place' || sub === '배치') { const v = nums(o.pos.slice(1)); if (v.length < 3) throw new Error(T('robot place x y z [nx ny nz] — 로봇 베이스를 그 점(면 법선 방향)에', 'robot place x y z [nx ny nz] — put the robot base at that point (face normal)'));
      const r = await RB({ cmd: 'robot.place', at: v.slice(0, 3), normal: v.length >= 6 ? v.slice(3, 6) : [0, 0, 1], mode: 'face' }); return { text: T('배치: (', 'placed at (') + f1(v.slice(0, 3)) + ')' + (r && r.warn ? ' · ' + r.warn : '') }; }
    if (sub === 'add' || sub === '추가') { const v = nums(o.pos.slice(2)); const r = await RB({ cmd: 'robot.add', id: need(o.pos[1], 'id'), base: v.length >= 3 ? v.slice(0, 3) : undefined }); return { text: T(`셀에 로봇 추가: ${r.name} (uid ${r.uid}) — robot use ${r.uid} 로 바꿔 다룸`, `robot added: ${r.name} (uid ${r.uid}) — switch with robot use ${r.uid}`) }; }
    if (sub === 'use' || sub === '선택') { await RB({ cmd: 'robot.activate', uid: num(need(o.pos[1], 'uid'), 'uid') }); return { text: T('지금 다루는 로봇: ', 'active robot: ') + o.pos[1] }; }
    if (sub === 'remove' || sub === '빼기') { await RB({ cmd: 'robot.remove', uid: num(need(o.pos[1], 'uid'), 'uid') }); return { text: T('셀에서 뺌: ', 'removed: ') + o.pos[1] }; }
    if (sub === 'cell' || sub === '셀') { const r = await RB({ cmd: 'robot.cell' });
      return { text: T('로봇: ', 'robots: ') + (r.robots.map(x => `${x.active ? '*' : ''}${x.name} [${x.id}] uid ${x.uid} · ${T('점', 'points')} ${x.points}`).join(' | ') || '-') + T('\n물체: ', '\nobjects: ') + (r.objects.map(x => x.name + (x.attach === 'flange' ? T(' (툴)', ' (tool)') : '')).join(', ') || '-') }; }
    if (sub === 'import' || sub === '불러옴') { const w = String(o.pos[1] || '').toLowerCase(); if (!/^(tool|env)$/.test(w)) throw new Error(T('robot import tool|env — STP·IGS·STL 파일을 고르면 툴은 끝단에, env 는 셀에 놓음 (AI 는 먼저 CAD.useFiles 로 파일을 줌)', 'robot import tool|env — pick a STEP/IGES/STL; tool goes on the flange, env into the cell (an AI gives the file first with CAD.useFiles)'));
      await ACT[w === 'tool' ? 'rb_import_tool' : 'rb_import_env'](); return { text: T('불러오기 끝 — robot cell 로 확인', 'import done — check with robot cell') }; }
    if (sub === 'collide' || sub === '충돌') { const on = !/^(off|끔)$/i.test(o.pos[1] || 'on'); await RB({ cmd: 'collide.set', check: on, stop: o.pos.some(p => /^stop$/i.test(p)) || undefined }); return { text: T('충돌 검사 ', 'collision check ') + (on ? 'on' : 'off') }; }
    if (sub === 'save' || sub === '저장') { const w = String(o.pos[1] || 'cell').toLowerCase(); if (w === 'program' || w === 'prog') { await RB({ cmd: 'prog.save' }); return { text: T('로봇 프로그램 파일을 내려받았습니다', 'robot program file downloaded') }; }
      await RB({ cmd: 'cell.save', all: w === 'all' }); return { text: T('셀 파일(.RobotCell_SW) 저장', 'cell file (.RobotCell_SW) saved') + (w === 'all' ? T(' + 하부 파일', ' + sub files') : '') }; }
    if (sub === 'export' || sub === '내보내기') { const r = await RB({ cmd: 'export', format: /tsv/i.test(o.pos[1] || '') ? 'tsv' : 'program' }); return { text: r.text || '' }; }
    if (sub === 'link' || sub === 'connect' || sub === '연결') throw new Error(T('실제 로봇 연결·전송은 안전 때문에 글 명령으로 하지 않습니다 — 사용자가 비상정지 옆에서 Robot 작업대의 통신 창으로 직접 하십시오', 'Connecting to / sending to a real robot is not a text command for safety — the user does it from the Robot workbench link window, standing at the E-stop'));
    throw new Error(RBUSE);
  }, { raw: true });

  // 12/15 대표님 "어떤 AI 든 우리 환경을 한 번에 알게": AI 안내서 한 파일(ext/code/swcode.js 가 만듦) — 터미널 [AI 안내서 복사] 단추와 같은 글
  const aiGuide = () => (window.SWCode && typeof SWCode.guide === 'function') ? SWCode.guide() : help();
  def('draft', '도면', 'front|proj|std|iso|section|detail|scale|move|list|geom|dim|centerline|balloon|bom|text|gdt|datum|rough|weld|leader|assembly|exploded|scene|frame|sheet|update|undo|export …', ['도면(드래프팅)을 글로: draft front Part1 → draft proj top → draft proj right → draft centerline all → draft dim overall → draft dim dia all → draft frame A3 title:… → draft export dxf pdf (draft help = 전체)', 'Drawings (drafting) by text: draft front Part1 → proj top → proj right → centerline all → dim overall → dim dia all → frame A3 title:… → export dxf pdf (draft help = all)'], async o => { if (!window.SWDraft) throw new Error(T('도면 화면(draft.js)을 읽지 못했습니다', 'draft.js not loaded')); return window.SWDraft.cmd(o); });
  def('aiguide', 'AI안내서', '', ['AI 안내서 전체(명령·.swcad 문법·창구·규칙) — AI 가 처음 연결될 때 자동으로 받는 글', 'Full AI guide (commands, .swcad syntax, APIs, rules) — sent to an AI automatically on first contact'], () => ({ text: aiGuide() }), { read: true });
  def('cmd', '명령', '<엔진명령> [JSON]', ['엔진 명령 직접(고급)', 'Raw engine command (advanced)'], o => { const raw = o.raw.replace(/^\S+\s+\S+\s*/, ''); SW.cmd(need(o.pos[0], 'name'), raw ? JSON.parse(raw) : null); }, { raw: true });
  def('ipc', 'ipc', '<JSON>', ['매크로가 기록한 한 줄(고급)', 'One recorded macro line (advanced)'], o => { const v = JSON.parse(o.raw.replace(/^\S+\s*/, '')); SW.send(v); }, { raw: true });
  def('wait', '기다림', 'ms', ['잠시 기다리기', 'Wait'], o => new Promise(ok => setTimeout(ok, Math.min(10000, num(o.pos[0] || 300, 'ms')))));
  def('macro', '매크로', 'start|stop|save|open|play|show', ['명령 기록·저장·재실행', 'Record / save / replay commands'], o => macroCmd(o), { read: true });

  const byName = {}; C.forEach(c => { byName[c.name] = c; byName[c.ko] = c; });
  Object.assign(byName, { 패드: byName.pad, 포켓: byName.pocket, 사각: byName.rect, rectangle: byName.rect, ls: byName.tree, '?': byName.help, ai: byName.aiguide, guide: byName.aiguide, 안내서: byName.aiguide, del: byName.delete, 지움: byName.delete, drw: byName.draft, drawing: byName.draft });

  // 작업별 첫 명령 — help 맨 위. AI 도 사람도 여기서 시작 (대표님 12/16: 연결된 AI 는 마우스로 창을 채우지 말고 글 명령)
  const START = () => T('AI·처음 쓰는 분 — 작업별 첫 명령 (마우스로 창을 하나하나 채우지 말고 이 칸에 치세요):',
      'AI assistants / first use — first command per task (type these here instead of filling dialogs with the mouse):') + '\n' + [
    ['유동(코팅)', 'Flow (coating)', 'flow example knife'],
    ['구조 해석', 'Structural FEA', 'fem add; fem material al; fem mesh; fem fix xmin; fem force xmax fz:-500; fem solve'],
    ['진동', 'Vibration', 'fem add; fem material al; fem mesh; fem fix xmin; fem modal 6'],
    ['하모닉 응답', 'Harmonic response', 'fem add; fem material al; fem mesh; fem fix xmin; fem force xmax fz=-10; fem harmonic zeta=0.02; fem response dir=z'],
    ['로봇', 'Robot', 'robot list; robot load <id>'],
    ['모델링', 'Modeling', 'sketch xy; rect 0,0 100,50; exit; pad length:20; fillet r:3'],
    ['도면', 'Drawing', 'draft front; draft proj top; draft proj right; draft dim overall; draft export dxf'],
    ['3D 프린팅 파일', '3D print file', 'export 3mf'],
    ['조립', 'Assembly', 'asm list; asm fix Part1; asm move Part2 z:50; asm contact Part1:top Part2:bottom; asm cons'],
    ['화면 보기', 'View', 'view iso; zoom fit; zoom in 2; pan x:50; orbit yaw:30; shot 그림.png  (캡처 대신 답 글·shot 파일)'],
    ['더 보기', 'More', 'help <명령> · aiguide (AI 안내 전체)'],
  ].map(r => `  ${T(r[0], r[1]).padEnd(10)} ${r[2]}`).join('\n') + '\n' +
    T('  → 모델·격자·구속·하중을 명령으로 만들어 3D 에 보이게 한 뒤, 풀기(solve) 전에 "조건을 보고 풀까요, 바로 풀까요?" 물어보세요.\n', '  → Build model, mesh, fixes and loads so they show in 3D, then ask "check the conditions first, or solve now?" before solve.\n');
  const help = w => {
    if (w && byName[w.toLowerCase()] === byName.draft && window.SWDraft) return SWDraft.help();
    if (w && byName[w.toLowerCase()]) { const c = byName[w.toLowerCase()]; return `${c.name} (${c.ko}) ${c.args} — ${T(c.desc[0], c.desc[1])}`; }
    return START() + '\n' + T('커맨드 터미널 명령 (한 줄에 ; 로 여러 개, AI 에게 알려 줄 때는 aiguide):', 'Command Terminal commands (separate with ;  — for an AI, use aiguide):') + '\n' + C.map(c => `  ${c.name} ${c.args}  — ${T(c.desc[0], c.desc[1])}`).join('\n') +
      T('\n예) sketch xy; rect 0,0 100,50; pad length:20; fillet r:3  (length=20 처럼 = 도 됩니다)', '\ne.g. sketch xy; rect 0,0 100,50; pad length:20; fillet r:3  (length=20 also works)');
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
  // 자연어 지름길(12/18 대표님 "자연어 기반으로"): "중간 결과 보여줘", "C433 진행 상황 보여줘", "show intermediate results" → analysis progress
  const NL = line => { const s = String(line || '').trim(); if (/^[a-z]+\s/i.test(s) && !/^show\b/i.test(s)) return s;
    if (/(중간|진행|현재|지금).{0,8}(결과|상황|상태|그림|gif)|(결과|해석).{0,6}(중간|진행).{0,6}(보여|보기|확인|줘)|^show\s+(me\s+)?(the\s+)?(intermediate|interim|progress|current)\b/i.test(s)) {
      const c = (s.match(/\b([A-Z]{1,3}\d{2,4})\b/i) || [])[1]; const st = /응력|stress/i.test(s) ? ' mode:stress' : /두께|thin/i.test(s) ? ' mode:thin' : '';
      return 'analysis progress' + (c ? ' ' + c : '') + st; }
    return s; };
  const runOne = async line => {
    line = NL(line);
    const o = parse(line); o.raw = line.trim();
    // 12/25: 명령이 읽지 않은 값 이름은 조용히 넘기지 않고 ERR (오타·없는 값 이름 = 기본값으로 만들고 OK 라고 답하던 문제)
    const used = new Set(), kv0 = o.kv; o.kv = {};
    Object.keys(kv0).forEach(k => { let v = kv0[k]; Object.defineProperty(o.kv, k, { enumerable: true, configurable: true, get() { used.add(k); return v; }, set(x) { used.add(k); v = x; } }); });
    const unused = () => Object.keys(kv0).filter(k => !used.has(k));
    if (!o.verb) return null;
    const c0 = byName[o.verb];
    if (!(c0 && c0.read) || o.verb === 'measure') { const w = await engineWait(); if (w) return { ok: false, msg: `${o.verb}: ${w}`, line }; }
    if (/^c:/.test(o.verb)) { SW.cmd('PowerCommand', line.trim()); await settle(150, 2000); return { ok: true, msg: msgNow(), line }; }   // 옛 c:pad 지름길 그대로
    const c = byName[o.verb];
    if (!c) return { ok: false, msg: T(`"${o.verb}" 은(는) 모르는 명령입니다 — help 로 목록을 보세요`, `Unknown command "${o.verb}" — type help`), line };
    const before = names(), m0 = msgNow(), n0 = nState;
    let r;
    // 안전장치(12/16): 명령이 끝나지 않으면 기다림을 끊고 ERR 를 돌려준다(AI·사람이 멈춘 줄 알고 계속 기다리지 않게). 풀기·영상 등 긴 일은 15분
    const lim = /\b(solve|modal|harmonic|video|mesh|play|example|export|run|load|scan|converge|report)\b/i.test(line) ? 900000 : 60000;
    let tm; const to = new Promise((_, no) => { tm = setTimeout(() => no(new Error(T(`${lim / 1000}초 안에 끝나지 않아 기다림을 멈췄습니다 — 작업은 뒤에서 계속될 수 있습니다. state 로 확인하세요`, `did not finish within ${lim / 1000} s — stopped waiting (it may still be running); check with state`))), lim); });
    try { r = await Promise.race([c.run(o), to]); clearTimeout(tm); } catch (e) { clearTimeout(tm); const m = String(e.message || e); return { ok: false, msg: m.startsWith(o.verb + ':') ? m : `${o.verb}: ${m}`, line }; }
    const un = c.loose || c.name === 'cmd' || c.name === 'ipc' ? [] : unused();
    if (un.length) { await settle(150, 3000); const did = [...names()].filter(n => !before.has(n) && !/^(연속선|Chain)/.test(n));
      return { ok: false, msg: T(`${o.verb}: 모르는 값 이름 ${un.map(k => '"' + k + '"').join(', ')} — 쓰지 않았습니다${did.length ? ' (그 값 없이 ' + did.join(', ') + ' 을(를) 만들었으니 undo 후 고쳐서 다시)' : ''}. 값 이름은 help ${o.verb}`,
        `${o.verb}: unknown value name ${un.map(k => '"' + k + '"').join(', ')} — not used${did.length ? ' (' + did.join(', ') + ' was made without it: undo, fix and run again)' : ''}. See help ${o.verb}`), created: did, line }; }
    // 12/31: 엔진(일꾼)이 아직 계산 중이면(무거운 필렛·대칭·불리언) 끝날 때까지 기다린 뒤 답 — 전에는 0.5초 만에 「했습니다」 하고, 다음 명령이 앞 명령의 답을 받았음
    if (window.SWWEB && SWWEB.pending) { const tw = performance.now(); while (SWWEB.pending() > 0 && performance.now() - tw < lim) await sleep(40); }
    if (r && r.text !== undefined) return { ok: true, msg: r.text, line, read: !r.keep };   // keep: 글을 돌려주지만 모델을 바꾼 명령(asm move 등) → 매크로·.swcad 에 기록
    await settle(150, 3000);
    const created = [...names()].filter(n => !before.has(n) && !/^(연속선|Chain)/.test(n));
    const msg = msgNow(), changed = msg !== m0 || nState > n0;
    const ok = !(changed && BAD.test(msg) && !created.length);
    return { ok, msg: msg && msg !== m0 ? msg : (c.done ? c.done(o) : T('했습니다', 'done')), created, line };
  };
  // 여러 줄(; 또는 줄바꿈). ERR 가 나면 거기서 멈춘다
  const run = text => (busy = busy.then(async () => {
    // ; ·줄바꿈으로 나누되 JSON 괄호·따옴표 안은 나누지 않음(JSON 인자)
    const parts = []; { let cur = '', dep = 0, q = ''; for (const ch of String(text || '')) { if (q) { cur += ch; if (ch === q && cur[cur.length - 2] !== '\\') q = ''; continue; } if (ch === '"' && dep > 0) { q = ch; cur += ch; continue; } if (ch === '{' || ch === '[') dep++; else if ((ch === '}' || ch === ']') && dep > 0) dep--; if ((ch === ';' || ch === '\n') && dep === 0) { parts.push(cur); cur = ''; } else cur += ch; } parts.push(cur); }
    const lines = parts.map(s => s.trim()).filter(s => s && !/^#/.test(s));
    const out = []; let ok = true;
    for (const l of lines) { const r = await runOne(l); if (!r) continue; out.push(r); log(r); rec(l, r); if (!r.ok) { ok = false; break; } }
    const last = out[out.length - 1] || { msg: '' };
    return { ok, msg: last.msg, created: out.flatMap(r => r.created || []), lines: out };
  }).catch(e => ({ ok: false, msg: String(e && e.message || e), lines: [] })));

  // ---------------------------------------------------------------- 기록 칸 (상태줄 명령 칸 위로 펼침)
  const css = document.createElement('style');
  css.textContent = '#swcmdlog{position:fixed;right:16px;bottom:26px;width:min(900px,calc(100vw - 32px));max-height:40vh;overflow:auto;z-index:60;background:var(--field,#fff);color:var(--ink,#0f172a);' +
    'border:1px solid var(--line,#b9c4d6);box-shadow:0 4px 14px rgba(15,23,42,.18);font:12px/1.45 var(--mono,monospace);padding:4px 8px 6px;white-space:pre-wrap;user-select:text;-webkit-user-select:text}' +
    '#swcmdlog[hidden]{display:none}#swcmdlog .ok{color:var(--ok,#16a34a)}#swcmdlog .er{color:var(--cancel,#dc2626)}#swcmdlog .in{color:var(--ink-2,#475569)}' +
    '#swcmdlog .hd{display:flex;justify-content:space-between;font:11px var(--ui,sans-serif);color:var(--ink-2,#475569);border-bottom:1px solid var(--line,#b9c4d6);margin-bottom:3px;position:sticky;top:-4px;background:inherit}' +
    '#swcmdlog .hd button{border:0;background:none;cursor:pointer;padding:0 4px}' +
    // 12/25 대표님 "커맨드 창이 모델을 가린다 — 평소엔 한 줄로 쭉, 누르면 전체를 크게": 기본 = 한 줄(.mini), 누르면 펼침
    '#swcmdlog:not(.mini){max-height:60vh}' +
    '#swcmdlog.mini{max-height:none;overflow:hidden;white-space:nowrap;padding:2px 96px 2px 8px;background:rgba(255,255,255,.82);box-shadow:0 1px 4px rgba(15,23,42,.15);cursor:pointer;line-height:18px}' +
    '#swcmdlog.mini>div:not(.hd):not(:last-child){display:none}#swcmdlog.mini>div:not(.hd){overflow:hidden;text-overflow:ellipsis}' +
    '#swcmdlog.mini .in::after{content:"  →";color:var(--ink-2,#475569)}' +
    '#swcmdlog.mini .hd{position:absolute;right:2px;top:2px;border:0;margin:0;background:transparent}#swcmdlog.mini .hd>span:first-child,#swcmdlog.mini .hd [data-c],#swcmdlog.mini .hd [data-k]{display:none}' +
    '#swcmdlog.mini>.hd:last-child>span:first-child{display:inline;position:static}#swcmdlog .hd [data-e]{color:#0070C0;font-weight:600}';
  document.head.append(css);
  const box = document.createElement('div'); box.id = 'swcmdlog'; box.hidden = true; box.setAttribute('role', 'log'); box.setAttribute('aria-live', 'polite');
  box.setAttribute('aria-label', 'Command Terminal'); document.body.append(box);
  // 12/25 대표님 "커맨드 창이 너무 크다 — 한 줄을 기본으로": 켤 때마다 한 줄로 시작(펼침 상태를 기억하지 않음).
  //   크게 보기는 「▴ 전체」·줄을 누를 때만. help 가 잠깐 펼친 것은 다음 명령에서 저절로 한 줄로 돌아감.
  let mini = true, autoOpen = false; try { localStorage.removeItem('swcmd.mini'); } catch (e) {}
  const setMini = v => { mini = !!v; autoOpen = false; box.classList.toggle('mini', mini); const b = box.querySelector('[data-e]'); if (b) b.textContent = mini ? T('▴ 전체', '▴ Expand') : T('▾ 한 줄', '▾ One line'); box.scrollTop = box.scrollHeight; };
  const head = () => `<div class="hd"><span>${T('커맨드 터미널 · help = 명령 목록', 'Command Terminal · help = list')}</span><span><button title="${T('한 줄 ↔ 전체 보기', 'One line ↔ full view')}" data-e>${mini ? T('▴ 전체', '▴ Expand') : T('▾ 한 줄', '▾ One line')}</button><button title="${T('고른 글(없으면 전체)을 복사', 'Copy selection (or all)')}" data-c>${T('복사', 'Copy')}</button><button title="${T('비우기', 'Clear')}" data-k>${T('비우기', 'Clear')}</button><button title="${T('닫기', 'Close')}" data-x>×</button></span></div>`;
  box.innerHTML = head(); box.classList.toggle('mini', mini);
  // 12/16 대표님 "커맨드 글 복사가 안 된다": 3D 화면의 마우스·글쇠 처리에 먹히지 않게 막고, 복사 단추·Ctrl+C 를 직접 처리(VS Code 창 안에서도)
  box.tabIndex = 0;
  const copyText = async t => { let ok = false;
    try { if (window.parent !== window) window.parent.postMessage({ sw: 'swcad', op: 'copy', text: t }, '*'); } catch (e) {}   // VS Code 창: 확장이 클립보드에 씀
    try { await Promise.race([navigator.clipboard.writeText(t), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 1500))]); ok = true; } catch (e) {}
    if (!ok) { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.append(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); }
    return ok; };
  const selIn = () => { const s = getSelection(); return s && s.rangeCount && box.contains(s.anchorNode) ? String(s) : ''; };
  const bodyText = () => [...box.children].slice(1).map(d => d.innerText).join('\n');
  ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'wheel'].forEach(k => box.addEventListener(k, e => e.stopPropagation()));
  window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && /^[cC]$/.test(e.key) && !e.shiftKey && !e.altKey) { const t = selIn(); if (t) { e.preventDefault(); e.stopImmediatePropagation(); copyText(t); } } }, true);   // CAD 의 Ctrl+C(부품 복사)보다 먼저: 터미널 글을 고른 때만
  box.addEventListener('keydown', e => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && /^[cC]$/.test(e.key)) { const t = selIn(); if (t) { e.preventDefault(); copyText(t); } }
    else if ((e.ctrlKey || e.metaKey) && /^[aA]$/.test(e.key)) { e.preventDefault(); const r = document.createRange(); r.selectNodeContents(box); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } });
  box.addEventListener('click', async e => { if (e.target.closest('[data-x]')) box.hidden = true;
    else if (e.target.closest('[data-e]')) setMini(!mini);
    else if (mini) { if (!selIn()) setMini(false); }
    else if (e.target.closest('[data-k]')) { while (box.children.length > 1) box.lastChild.remove(); }
    else if (e.target.closest('[data-c]')) { const b = e.target.closest('[data-c]'), t = selIn() || bodyText(); const ok = await copyText(t); b.textContent = ok ? T('복사됨', 'Copied') : T('복사 실패', 'Failed'); setTimeout(() => { b.textContent = T('복사', 'Copy'); }, 1200); } });
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const log = r => {
    box.hidden = false;
    const d = document.createElement('div');
    d.innerHTML = `<span class="in">&gt; ${esc(r.line)}</span>\n<span class="${r.ok ? 'ok' : 'er'}">${r.ok ? 'OK ' : 'ERR '}${esc(r.msg)}${r.created && r.created.length ? '  [+ ' + esc(r.created.join(', ')) + ']' : ''}</span>`;
    box.append(d); while (box.children.length > 41) box.children[1].remove();
    // help(목록)은 맨 위(작업별 첫 명령)가 보이게 그 줄의 처음으로, 나머지는 맨 아래로
    if (/^\s*(help|도움말)\s*$/i.test(r.line || '')) { if (mini) { setMini(false); autoOpen = true; } box.scrollTop = d.offsetTop - 22; }
    else { if (autoOpen) setMini(true); box.scrollTop = box.scrollHeight; }
  };
  addEventListener('sw-lang', () => { const h = box.querySelector('.hd'); if (h) h.outerHTML = head(); });

  // ---------------------------------------------------------------- 명령 칸 연결 (옛 c: 지름길도 여기서 그대로 보냄)
  const inp = $('#power');
  const hist = []; let hi = 0;
  if (inp) {
    const ph = () => T('help · 커맨드 터미널 (AI: CAD.run)', 'help · Command Terminal (AI: CAD.run)');
    inp.placeholder = ph(); inp.setAttribute('aria-label', 'Command Terminal — AI assistants: do not type here through the screen; run the same commands with JavaScript window.CAD.run("commands") and read the returned text (no screenshots needed; view/zoom/pan/orbit/shot control the view); window.CAD.help() gives the start commands, CAD.help("commands",1) every command in pages; or type help here');
    // 늘 보이는 한 줄(12/16): 화면만 보는 AI(크롬 Claude 스크린샷)도 여기에 help 를 치면 된다는 것을 알게
    const hint = document.createElement('label'); hint.id = 'aihint'; hint.htmlFor = 'power';
    hint.style.cssText = 'font-size:11px;font-weight:600;color:#0070C0;padding:0 4px 0 6px;white-space:nowrap;cursor:text';
    const hintT = () => { hint.textContent = T('AI ▸ help 입력', 'AI ▸ type help'); hint.title = T('AI·처음 쓰는 분: 오른쪽 커맨드 터미널에 help 를 치면 작업별 첫 명령(유동·구조·진동·로봇·모델링)이 나옵니다. 마우스로 창을 채우지 말고 글 명령으로.', 'AI assistants / first use: type help in the Command Terminal on the right for the first command per task. Use text commands instead of filling dialogs.'); };
    // V233.156(대표님 12/27 상태줄 줄이기): 따로 쓰던 「AI ▸ help 입력」 글은 빼고, 같은 안내를 입력 칸 안 첫 글자(help ·)와 풍선말로
    hintT(); inp.title = hint.title;
    addEventListener('sw-lang', () => { inp.placeholder = ph(); hintT(); inp.title = hint.title + '\n' + tipEN; });
    const tipEN = 'Star CAD Craft Command Terminal — e.g. sketch xy; rect 0,0 100,50; pad length=20  (aiguide = guide for any AI · AI: use JavaScript CAD.run("…") instead of typing here)';
    inp.title = hint.title + '\n' + tipEN;
    inp.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = inp.value.trim(); if (!v) return; e.preventDefault(); hist.push(v); hi = hist.length; inp.value = ''; SW.run(v); }   /* 12/25 SW.run 으로: 결과 보관함(swout.js)이 감싼 길을 터미널도 지나게 */
      else if (e.key === 'ArrowUp') { if (hi > 0) inp.value = hist[--hi]; e.preventDefault(); }
      else if (e.key === 'ArrowDown') { inp.value = hi < hist.length - 1 ? hist[++hi] : (hi = hist.length, ''); e.preventDefault(); }
      else if (e.key === 'Escape') { box.hidden = true; inp.blur(); e.preventDefault(); }
    };
    inp.addEventListener('focus', () => { box.hidden = false; });
  }

  // ---------------------------------------------------------------- 매크로: 명령 창 줄 + 화면에서 한 엔진 명령(ipc)을 기록
  const M = { on: false, lines: [] };
  const KEEP = /^(cmd|sk|part|gsd|asm|draft)$/;
  const ipc0 = window.ipc && window.ipc.postMessage;
  let fromRun = 0;
  // 12/16 코드 ↔ 화면 양방향: 기록 듣는 곳(SW.onRecord) — 코드 모델링(swcode.js)이 화면 작업을 .swcad 에 붙일 때 씀
  const RL = new Set(); const emit = o => { RL.forEach(f => { try { f(o); } catch (e) {} }); };
  // 엔진(engine.js)이 일꾼(worker)을 켜면서 window.ipc.postMessage 를 새로 갈아 끼우므로, 갈아 끼워도 기록이 살도록 속성으로 감쌈
  let ipcIn = ipc0;
  const ipcWrap = s => { if (!fromRun) { try { const v = JSON.parse(s); const keep = KEEP.test(v.t) && !(v.t === 'cmd' && v.c === 'PowerCommand');
    if (M.on && keep) M.lines.push('ipc ' + s); if (RL.size) emit({ kind: 'ipc', t: v.t, keep, v, s }); } catch (e) {} } return ipcIn.call(window.ipc, s); };
  if (ipc0) { try { Object.defineProperty(window.ipc, 'postMessage', { configurable: true, enumerable: true, get: () => ipcWrap, set: f => { ipcIn = f; } }); } catch (e) { window.ipc.postMessage = ipcWrap; } }
  const rec = (l, r) => { if (r.ok && !r.read && !/^macro\b/i.test(l)) { if (M.on) M.lines.push(l); if (RL.size) emit({ kind: 'line', text: l }); } else if (!r.ok && RL.size) emit({ kind: 'error', text: l }); else if (r.ok && r.read && RL.size) emit({ kind: 'read', text: l }); };
  // 명령 창으로 실행한 것은 글 줄로만 남기고, 그 사이 나간 ipc 는 겹쳐 적지 않는다
  const run0 = run;
  const runRec = text => { fromRun++; return run0(text).finally(() => { fromRun--; }); };
  async function macroCmd(o) {
    const k = (o.pos[0] || 'show').toLowerCase();
    if (k === 'start') { M.on = true; M.lines = []; return { text: T('매크로 기록 시작 — 명령 창과 화면 조작을 적습니다. macro stop 으로 끝', 'Recording — macro stop to end') }; }
    if (k === 'stop') { M.on = false; return { text: T(`기록 끝: ${M.lines.length} 줄 (macro save 로 저장)`, `Stopped: ${M.lines.length} lines (macro save)`) }; }
    if (k === 'show') return { text: M.lines.join('\n') || T('(기록 없음)', '(empty)') };
    if (k === 'save') { const body = '# Star CAD Craft macro\n' + M.lines.join('\n') + '\n'; SW.download((o.pos[1] || 'macro') + '.swm', 'text/plain', new TextEncoder().encode(body)); return { text: T('저장했습니다 (.swm)', 'Saved (.swm)') }; }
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
    run: runRec, commands, cmdRun: n => { const c = byName[String(n || '').toLowerCase()]; return c ? c.run : null; }, defCommand: (...a) => { def(...a); const c = C.pop(); const i = C.findIndex(x => x.name === c.name); if (i >= 0) C[i] = c; else C.push(c); byName[c.name] = c; if (c.ko) byName[c.ko] = c; }, onRecord: f => { RL.add(f); return () => RL.delete(f); },
    tree: () => flat().map(n => ({ id: n.id, name: n.label, kind: n.k, hidden: !!n.hid })),
    macro: { start: () => runRec('macro start'), stop: () => runRec('macro stop'), lines: () => M.lines.slice(), play: t => runRec(String(t || '')) },
  });

  // ---------------------------------------------------------------- WebMCP (크롬 새 표준 후보). 있을 때만 도구 하나를 등록
  try {
    const mc = document.modelContext || navigator.modelContext;
    if (mc && typeof mc.registerTool === 'function' && window.top === window) {
      mc.registerTool({
        name: 'starworks_cad_command',
        description: 'Run Star CAD Craft (formerly Starworks Craft CAD) Command Terminal text commands (separate with ;). Always use this instead of clicking menus or filling dialogs; every workbench (Part, Sketch, Assembly, Drafting, Robot, FEM, Flow, Scan) has commands. The first call also returns the full AI guide. Use "help" first to list commands, "tree" to read the model tree. Example: sketch xy; rect 0,0 100,50; pad length=20; fillet r=3. 3D scan: scan align (auto align design vs scan), scan dev (deviation colour map + numbers), scan inspect (pass/fail), scan mesh fill|clean|box|reduce|new|apply (repair or make a new mesh from the scan), scan planes then scan solid {JSON} (rebuild a solid from scan planes); see scan help. Read the Starworks design rules once with airules (or SWAIRules.text()) before modeling or drawing.',
        inputSchema: { type: 'object', properties: { commands: { type: 'string', description: 'One or more commands separated by ; or newlines' } }, required: ['commands'] },
        execute: async a => { const r = await SW.run(a && a.commands, { via: 'ai' }); const out = r.lines.map(l => (l.ok ? 'OK ' : 'ERR ') + l.line + ' → ' + l.msg).join('\n') || r.msg;
          // 12/15 대표님 "처음 접속할 때 AI 가 스스로 알게": 첫 호출 답 앞에 AI 안내서 전체를 붙임
          const first = !SW._guideSent; SW._guideSent = true; return { content: [{ type: 'text', text: (first ? '=== STAR CAD CRAFT — AI GUIDE (sent once, on first contact) ===\n' + aiGuide() + '\n=== END OF GUIDE ===\n\n' : '') + out }] }; },
      });
      SW.webmcp = true;
    }
  } catch (e) { console.warn('WebMCP 등록 안 됨', e); }
})();
