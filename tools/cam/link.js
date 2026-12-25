'use strict';
// 2D CAD 옆 창으로 열렸을 때(?cad=1) CAD 와 주고받는 일. 도면은 DXF 사본, 고른 선은 핸들로 받는다.
const CAD = new URLSearchParams(location.search).get('cad') === '1' && window.parent !== window;
const cadPost = (m, move = []) => { if (CAD) window.parent.postMessage(m, location.origin, move); };
let cadDoc = null, cadLast = null, cadSel = [], cadWant = null, cadQ = Promise.resolve();
const cadSynced = new Map(); let cadAsk = 0;
/** 2D CAD 의 지금 도면을 다 받을 때까지 기다린다 */
const cadSync = () => new Promise((ok, no) => { const id = ++cadAsk, t = setTimeout(() => { cadSynced.delete(id); no(new Error('2D CAD 가 도면을 보내지 않았습니다.')); }, 60000); cadSynced.set(id, (text) => { clearTimeout(t); ok(text); }); cadPost({ type: 'starcad-cam-sync', id }); });
const cadJobs = new Map(); // 도면 탭마다 따로 둔 작업

const base = (h) => h.split('~')[0];
/** CAD 핸들 → 읽은 도면의 선 번호들 (블록은 한 핸들에 여러 선) */
const cadIdx = (hs) => { const s = new Set(hs), v = []; D?.ents.forEach((e, i) => { if (s.has(base(e.h)) && D.on[e.l]) v.push(i); }); const at = new Map(hs.map((h, i) => [h, i])); return v.sort((a, b) => at.get(base(D.ents[a].h)) - at.get(base(D.ents[b].h)) || a - b); };
/** 고른 선을 줄로 묶는다. 한 가닥만 고르고 열려 있으면 이어진 선을 따라가 닫히는지 본다 */
async function cadChains(hs, one) {
  const ids = cadIdx(hs).filter((i) => G.index[i] !== G.index[i + 1]).map((i) => D.ents[i].h); if (!ids.length) return [];
  const v = (await call('group', JSON.stringify(ids))).map((c) => ({ ...c, rev: false, cad: true }));
  if (!one) for (let i = 0; i < v.length; i++) if (!v[i].closed && v[i].ids.length === 1) { const c = await call('chain', D.byH.get(v[i].ids[0])); if (c.closed) v[i] = { ...c, rev: false, cad: true }; }
  const seen = new Set(); return v.filter((c) => { const k = [...c.ids].sort().join(); return !seen.has(k) && seen.add(k); });
}
const cadPts = (hs) => cadIdx(hs).map((i) => D.ents[i].cx).filter(Boolean);
/** 가공 단추를 눌렀을 때 CAD 에서 이미 골라 둔 것 */
async function cadPicked(mode) {
  if (!D || !cadSel.length) return null;
  const s = { chains: [], points: [] };
  if (mode === 'point') s.points = cadPts(cadSel); else s.chains = await cadChains(cadSel);
  return s.points.length || s.chains.length ? s : null;
}

// 구멍은 좌표로 저장되므로, 원이 옮겨지면 따라가도록 핸들을 함께 둔다
const bindPts = (o) => { if (isHole(o.kind) && D) o.ph = o.points.map((p) => D.ents.find((e) => e.cx && Math.hypot(e.cx[0] - p[0], e.cx[1] - p[1]) < 1e-4)?.h || null); };
const needClosed = (o) => ['pocket', 'dyn', 'vcarve', 'taper'].includes(o.kind) || (o.kind === 'contour' && ['in', 'out'].includes(o.side));
/** 선 묶음의 지금 모양. 이 값이 그대로면 경로를 다시 계산하지 않는다 */
const shape = (cs) => JSON.stringify(cs.flatMap((c) => c.ids).map((h) => { const i = D?.byH.get(h); return i === undefined ? 0 : [...G.lines.slice(G.index[i] * 4, G.index[i + 1] * 4)]; }));
const opShape = (o) => shape(o.chains) + JSON.stringify([o.points, o.bore]);
/** 선이 지워지거나 잘려 바뀌었으면 남은 선에서 다시 이어 본다 */
async function relink(o) {
  if (o.ph) { const pts = [], ph = []; o.points.forEach((p, i) => { const h = o.ph[i]; if (!h) { pts.push(p); ph.push(h); return; } const e = D.ents[D.byH.get(h)]; if (e?.cx) { pts.push(e.cx); ph.push(h); } }); o.points = pts; o.ph = ph;
    // 도면에서 원 지름을 바꾸면 넓힐 지름도 따라간다. 손으로 고친 지름은 그대로 둔다
    const d = o.bd && ph.map((h) => h && D.ents[D.byH.get(h)]?.d).find(Boolean); if (d && Math.abs(d - o.bd) > 1e-6) { if (o.bore === o.bd) o.bore = d; o.bd = d; } }
  for (const c of o.chains) {
    const live = c.ids.filter((h) => D.byH.has(h)); if (!live.length) continue;
    const lost = live.length < c.ids.length;
    if (!lost && !(needClosed(o) && (await call('group', JSON.stringify(c.ids))).some((g) => !g.closed))) continue;
    const n = await call('chain', D.byH.get(live[0])); if (n.closed) c.ids = n.ids;
  }
}
/** 소재를 외곽에 맞춰 두었으면 외곽이 바뀔 때 소재도 따라간다 */
async function refit() {
  if (!P.auto) return; if (!P.fitTo) return autoStock();
  const o = P.ops.find((x) => x.kind === 'contour'); if (!o || !o.chains.every((c) => c.ids.every((h) => D.byH.has(h)))) return;
  const v = await call('group', JSON.stringify(o.chains.flatMap((c) => c.ids))); if (v.length) autoStock(v.reduce((a, { bbox: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [1e9, 1e9, -1e9, -1e9]));
}

function stash() { if (!CAD || !cadDoc) return; if (sel) endPick(false); cadJobs.set(cadDoc, { P, undo, cur, m: src.m }); cadLast = cadDoc; cadDoc = null; }
/** CAM 이 가진 도면을 CAD 의 새 탭으로 연다. 지금 P 가 그 도면의 작업이 된다 */
function cadLoad(name, bytes) {
  return new Promise((ok, no) => {
    const t = setTimeout(() => cadWant?.no(new Error('2D CAD 가 도면을 열지 못했습니다.')), 30000);
    const end = (f) => (x) => { clearTimeout(t); cadWant = null; f(x); };
    cadWant = { ok: end(ok), no: end(no) }; const b = bytes.slice(); cadPost({ type: 'starcad-cam-load', name, bytes: b.buffer }, [b.buffer]);
  });
}
async function cadDraw(m) {
  const other = m.doc !== cadDoc, want = cadWant;
  if (other && !want) { stash(); const j = cadJobs.get(m.doc); P = j?.P || fresh(); undo = j?.undo || []; cur = j?.cur ?? null; src = { m: j?.m }; }
  if (other) { D = G = model = null; res = {}; nc = ck = sim = null; cadSel = []; await call('clearModel'); for (const k of Object.keys(view.items)) view.drop(k); $('play').hidden = true; }
  const all = [...P.ops], was = D ? new Map(all.map((o) => [o.id, opShape(o)])) : null, sw = D && shape(P.surfs.flatMap((w) => w.chains)), st = JSON.stringify([P.stock, P.origin]), off = D ? D.layers.filter((l) => !D.on[l[0]] && l[2]).map((l) => l[0]) : [];
  cadDoc = m.doc; await loadD({ name: m.name, bytes: new Uint8Array(m.bytes) });
  for (const l of off) if (l in D.on) { D.on[l] = false; await call('setLayer', l, false); }
  if (other && D.metre && D.ents.length) toast('도면 단위가 m 로 되어 있어 숫자를 그대로 mm 로 읽었습니다. 소재 크기를 확인해 주십시오.');
  const none = !D.ents.length; $('drop').hidden = !none; if (none) cadMsg('도면이 비어 있습니다', '2D CAD 에 선을 그리면 여기에 바로 나타납니다.');
  if (!P.ops.length && P.name === 'PART') P.name = m.name.replace(/\.[^.]+$/, '');
  if (!none) await refit();
  for (const o of P.ops) await relink(o); for (const w of P.surfs) await relink({ kind: 'surf', chains: w.chains }); if (P.nest) await relink({ kind: 'surf', chains: P.nest.chains });
  if (other && src.m) { model = await call('open', src.m.name, src.m.bytes); for (const [x, y] of src.m.turn || []) model = await call('place', x, y); }
  const surf = P.surfs.length && (other || sw !== shape(P.surfs.flatMap((w) => w.chains))); if (surf) await surfs();
  if (other || surf) await showModel(); drawScene(); if (other) setV(P.surfs.length || model ? 'iso' : 'top');
  const full = other || st !== JSON.stringify([P.stock, P.origin]), ids = P.ops.filter((o) => full || was.get(o.id) !== opShape(o) || (surf && ['rough', 'finish', 'waterline'].includes(o.kind))).map((o) => o.id);
  if (ids.length || other) await recalc(ids);
  if (sel) { sel.chains = sel.chains.filter((c) => c.ids.every((h) => D.byH.has(h))); prompt(); }
  ui(); want?.ok();
}
const preSel = (hs) => { cadSel = hs; $('info').textContent = hs.length ? `고른 선 ${hs.length}개. 위쪽 가공 단추나 단축키를 누르십시오` : ''; hilite(); };
async function cadSelect(hs) {
  if (!D) return; preSel(hs); const s = sel; if (!s) return;
  if (s.mode === 'point') { s.points = s.points.filter((p) => !p.cad); addPts(cadPts(hs).map((p) => Object.assign([...p], { cad: true }))); }
  else { const v = await cadChains(hs, s.one); if (sel !== s) return; const have = s.chains.filter((c) => !c.cad), ids = new Set(have.flatMap((c) => c.ids)); s.chains = [...have, ...v.filter((c) => !c.ids.some((h) => ids.has(h)))]; hilite(); if (s.max && s.chains.length >= s.max && !s.one) return endPick(true); }
  prompt();
}
function cadMsg(h, p) { $('drop').hidden = false; $('drop').querySelector('h1').textContent = h; $('drop').querySelector('p').textContent = p; }
const cadBack = (text) => guard(async () => { // 새 도면을 열지 못했으면 보던 작업으로 돌아간다
  const j = cadJobs.get(cadLast); cadWant?.no(new Error(text)); if (!j) return; P = j.P; undo = j.undo; cur = j.cur; src.m = j.m; cadDoc = cadLast; await recalc(); ui();
})();
function cadStart() {
  if (!CAD) return;
  cadMsg('도면을 받고 있습니다', '2D CAD 에 열린 도면을 그대로 씁니다.');
  $('mode').hidden = false; for (const b of $('mode').children) b.onclick = () => goMode(b.dataset.m);
  addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== location.origin) return; const m = e.data; let f = null;
    if (m?.type === 'starcad-cam-draw') f = () => cadDraw(m);
    else if (m?.type === 'starcad-cam-select') f = () => cadSelect(m.handles);
    else if (m?.type === 'starcad-cam-none') f = async () => { stash(); D = G = null; P = fresh(); res = {}; nc = ck = sim = null; for (const k of Object.keys(view.items)) view.drop(k); cadMsg('열린 도면이 없습니다', '2D CAD 에서 도면을 열거나 새로 그리십시오.'); ui(); };
    else if (m?.type === 'starcad-cam-mode') { cadMode = m.mode; for (const b of $('mode').children) b.setAttribute('aria-pressed', b.dataset.m === m.mode); return; }
    else if (m?.type === 'starcad-cam-key') return void hotkey(m.code);
    else if (m?.type === 'starcad-cam-error') { if (m.load) return void cadBack('2D CAD 가 도면을 열지 못했습니다. ' + m.text); return toast('2D CAD 에서 도면을 받지 못했습니다. ' + m.text); }
    else if (m?.type === 'starcad-cam-synced') f = async () => { cadSynced.get(m.id)?.(m.text); cadSynced.delete(m.id); };
    if (f) cadQ = cadQ.then(guard(f)); // 받은 차례대로 하나씩
  });
  cadPost({ type: 'starcad-cam-ready' });
}

let cadMode = 'cam'; const goMode = (m) => cadPost({ type: 'starcad-cam-mode', mode: m });

// ───── 단축키 ─────
// [키, 글자, 이름, 하는 일]. CAD 창에서는 Alt 와 함께 누른다
const op = (k) => () => newOp(k);
const HOT = [
  ['KeyC', 'C', '윤곽', op('contour')], ['KeyP', 'P', '포켓', op('pocket')], ['KeyD', 'D', '드릴', op('drill')], ['Comma', ',', '동적 포켓', op('dyn')], ['Period', '.', '포켓 잔삭', op('prest')], ['Semicolon', ';', 'V카브', op('vcarve')], ['Digit7', '7', '구멍 넓히기', op('bore')], ['Digit0', '0', '나사 밀링', op('thread')], ['BracketLeft', '[', 'T홈·더브테일', op('slot')], ['KeyF', 'F', '면삭', op('face')], ['KeyM', 'M', '모따기', op('chamfer')], ['KeyT', 'T', '구배 벽', op('taper')], ['KeyE', 'E', '선 위 가공', op('engrave')],
  ['KeyR', 'R', '황삭', op('rough')], ['KeyS', 'S', '평행 정삭', op('finish')], ['KeyW', 'W', '등고선 정삭', op('waterline')], ['KeyG', 'G', '잔삭', op('rest')],
  ['KeyI', 'I', '이어 붙이기', () => newSurf('loft')], ['KeyY', 'Y', '눕힌 회전', () => newSurf('revolve')], ['KeyX', 'X', '세운 회전', () => newSurf('dome')], ['KeyO', 'O', '따라가기', () => newSurf('sweep')],
  ['KeyJ', 'J', '소재·원점', () => { tab = 'job'; ui(); }], ['BracketRight', ']', '고정구', () => { tab = 'fix'; ui(); }], ['Quote', "'", '판재 배치', () => { tab = 'nest'; ui(); }], ['KeyV', 'V', '깎아 보기', () => startSim()], ['Digit9', '9', '경로 보기', () => MENU['확인'][0][2]()], ['KeyK', 'K', '검사', () => MENU['확인'][2][2]()], ['KeyN', 'N', 'NC 내기', () => { tab = 'nc'; ui(); }],
  ['KeyL', 'L', '작업 목록', () => { tab = 'ops'; ui(); }], ['KeyA', 'A', '설정값', () => { tab = 'par'; ui(); }], ['KeyU', 'U', '공구표', () => { tab = 'tools'; ui(); }],
  ['KeyQ', 'Q', 'CAD', () => goMode('cad')], ['KeyB', 'B', '나란히', () => goMode(cadMode === 'split' ? 'cam' : 'split')], ['Slash', '?', '단축키', () => keyHelp()],
  ['KeyZ', 'Z', '화면 맞춤', () => setV('fit')], ['KeyH', 'H', '이동', () => setHand('pan')], ['Digit8', '8', '돌리기', () => setHand('orbit')], ['Equal', '+', '확대', () => zoomC(1.3)], ['Minus', '-', '축소', () => zoomC(1 / 1.3)],
  ['Digit1', '1', '위', () => setV('top')], ['Digit2', '2', '앞', () => setV('front')], ['Digit3', '3', '오른쪽', () => setV('right')], ['Digit4', '4', '왼쪽', () => setV('left')], ['Digit5', '5', '뒤', () => setV('back')], ['Digit6', '6', '입체', () => setV('iso')],
  ['ArrowLeft', '←', '왼쪽으로 옮기기', () => view.pan(60, 0)], ['ArrowRight', '→', '오른쪽으로 옮기기', () => view.pan(-60, 0)], ['ArrowUp', '↑', '위로 옮기기', () => view.pan(0, 60)], ['ArrowDown', '↓', '아래로 옮기기', () => view.pan(0, -60)],
  ['Space', '스페이스', '깎아 보기 재생·멈춤', () => { if (sim) $('pp').click(); }], ['Delete', 'Del', '고른 작업 지우기', () => delOp()], ['Enter', 'Enter', '고른 선 확인', () => { if (sel && !$('prompt').querySelector('.pri').disabled) endPick(true); }], ['Escape', 'Esc', '선 고르기 취소', () => { if (!$('keys').hidden) $('keys').hidden = true; else if (sel) endPick(false); else if (hand) setHand(hand); else preSel([]); }],
];
const zoomC = (k) => view.zoom($('cv').clientWidth / 2, $('cv').clientHeight / 2, k);
const keyOf = (n) => HOT.find((h) => h[2] === n)?.[1];
const hotkey = (code) => guard(async () => { const h = HOT.find((x) => x[0] === code); if (!h) return; if (sel && !/Enter|Escape|Digit|Slash|Arrow|Equal|Minus|KeyZ|KeyH|KeyQ|KeyB/.test(code)) endPick(false); await h[3](); })();
async function delOp() { const i = P.ops.findIndex((o) => o.id === cur); if (i < 0) return; mark(); P.ops.splice(i, 1); cur = null; if (tab === 'par') tab = 'ops'; await recalc([]); ui(); toast('작업을 지웠습니다. Ctrl+Z 로 되돌립니다.'); }
function keyHelp() {
  const k = $('keys'); if (!k.hidden) { k.hidden = true; return; }
  k.replaceChildren(el('h3', {}, '단축키'), CAD ? el('p', {}, 'CAM 에서는 글자만 누릅니다. 나란히 볼 때 도면 쪽에서는 Alt 와 함께 누릅니다. 예: 도면에서 선을 고르고 Alt+C. CAD 에서 CAM 으로 바꾸기는 Alt+Q, 나란히는 Alt+B.') : null, el('p', {}, '마우스는 2D CAD 와 같습니다. 왼쪽 누르기·끌기: 선 고르기, 가운데 끌기: 이동, Shift+가운데 끌기: 돌리기, 가운데 두 번: 화면 맞춤, 휠: 확대·축소.'), el('dl', {}, ...HOT.filter((h) => CAD || !/KeyQ|KeyB/.test(h[0])).concat([[0, 'Ctrl+Z', '되돌리기'], [0, 'Ctrl+S', '작업 저장']]).flatMap(([, c, n]) => [el('dt', {}, el('kbd', {}, c)), el('dd', {}, n)])), el('button', { className: 'pri', onclick: () => { k.hidden = true; } }, '닫기')); k.hidden = false;
}
