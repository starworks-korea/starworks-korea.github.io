/* 스타 CAD 크래프트 — 파일 저장·프로젝트·트리 구조를 글 명령으로 (12/25 대표님 "파일 저장하고 프로젝트 관리하고 트리 구조 관리하고
   이런 것들도 이 커맨드로 될 수 있게", "화면을 자꾸 보고 있다" → AI 가 화면을 보지 않고 글로 묻고 글로 답을 받게. 기획 docs/plans/171)
   · file  : 작업 폴더(workdir)에 바로 저장·열기·목록, 열린 문서 목록·바꾸기·닫기. 저장 창·열기 창을 띄우지 않음
   · proj  : 작업 폴더 안 프로젝트(하위 폴더 하나 = 프로젝트 하나, project.json) 만들기·열기·옮겨 다니기·모두 저장·현황
   · tree  : 트리 구조를 글로(들여쓰기·JSON·찾기·정보) + 이름 바꾸기·감추기/보이기·묶음 옮기기·순서·복사·묶음 만들기·지우기
   파일 쓰기는 작업 폴더가 연결됐을 때(홈페이지·설치판 크롬/엣지) 그 폴더에. VS Code 웹뷰는 결과 폴더(<이름>_results/, 확장이 씀)로.
   엔진은 그대로: 저장 = asm saveDocs·exportSel·save(이미 있던 길), 이름 바꾸기만 새 엔진 명령 {t:'rename', id, name}.
   규칙(46번): eval·동적 import 없음. */
(() => {
'use strict';
if (!window.SW || typeof SW.defCommand !== 'function') return;
const ko = () => !(window.SWLang && SWLang.lang === 'en') && !(window.SWLang && SWLang.ko === false);
const T = (k, e) => (ko() ? k : e);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const st = () => SW.state() || {};
const A = () => ((st().ext || {}).asm) || {};
// ext.asm.comps 는 [id, 이름, 부품 번호, 묶음?, 고정?] 줄 (옛 판은 객체)
const comps = () => (A().comps || []).map(c => Array.isArray(c) ? { id: c[0], name: c[1], part: c[2], group: !!c[3], fixed: !!c[4] } : c);
const msg = () => String(st().msg || '');
const aiSafe = s => String(s).replace(/=/g, ':');
const BAD = /(없습니다|못 |못했|않습니다|오류|실패|먼저|아직|아닙니다|안 됩니다|쓸 수 없|이미 있|not |error|fail|cannot)/i;
let nState = 0; SW.onState(() => { nState++; });
// 보낸 뒤 상태가 한 번 이상 오고 조용해질 때까지
const settle = async (max, quiet) => { const n0 = nState, t0 = performance.now(); let last = n0, lt = t0;
  for (;;) { await sleep(25); const now = performance.now(); if (nState !== last) { last = nState; lt = now; }
    if ((nState > n0 && now - lt > (quiet || 140)) || (nState === n0 && now - t0 > 700) || now - t0 > (max || 4000)) return; } };
const until = async (ok, max) => { const t0 = performance.now(); while (!ok()) { if (performance.now() - t0 > (max || 8000)) return false; await sleep(40); } return true; };

/* ───────── 문서 ───────── */
const docs = () => { const s = st(), K = s.docKinds || [], O = s.docOwner || [];
  return (s.docs || []).map((n, i) => ({ i, name: n, kind: K[i] || '', owner: O[i] != null ? O[i] : undefined, active: i === s.active })); };
const kindOf = d => /prod/.test(d.kind) ? 'Product' : /dr|draw/.test(d.kind) ? 'Drawing' : 'Part';
const activeDoc = () => docs().find(d => d.active) || null;
const isProd = () => { const d = activeDoc(); return d ? /prod/.test(d.kind) : /^Product/.test(String((st().tree || {}).label || '')); };
const findDoc = w => { const L = docs(); if (/^\d+$/.test(String(w))) return L[+w - 1] || null; const s = String(w || '').toLowerCase().replace(/\.(part|product|drawing)_sw$/i, '');
  return L.find(d => d.name.toLowerCase() === s) || L.find(d => d.name.toLowerCase().replace(/\.(part|product|drawing)_sw$/i, '') === s) || null; };
let seqA = Date.now() % 100000;
async function saveRows() { const s0 = (A().save || {}).seq; SW.send({ t: 'asm', op: 'saveInfo' });
  await until(() => A().save && A().save.seq !== s0, 3000); return ((A().save || {}).rows) || []; }

/* ───────── 작업 폴더 (workdir.js · swcode.js 가 연결한 폴더) + 지금 폴더(proj cd) ───────── */
const EMB = (() => { try { return window.parent !== window && /[?&]source=vscode\b/.test(location.search); } catch (e) { return false; } })();
const root = () => (window.SWCode && SWCode.dir ? SWCode.dir() : null);
let CWD = [];                                   // 작업 폴더 안 하위 경로 (proj cd·proj open)
const cwdText = () => (root() ? root().name : '?') + (CWD.length ? '/' + CWD.join('/') : '');
const needRoot = () => { if (root()) return root();
  throw new Error(EMB ? T('VS Code 안에서는 폴더 쓰기를 확장이 맡습니다 — file save 는 결과 폴더(<이름>_results/)로 저장합니다', 'Inside VS Code the extension writes files — file save goes to the results folder')
    : T('작업 폴더가 연결되지 않았습니다 — workdir 로 상태를 보고, 사람이 workdir pick(또는 Tools > 작업 폴더...)으로 정해 주세요', 'No work folder — check with workdir; a person picks one with workdir pick (or Tools > Work Folder...)')); };
const splitP = p => String(p || '').replace(/\\/g, '/').split('/').filter(x => x && x !== '.');
const resolve = p => { const parts = String(p || '').startsWith('/') ? [] : CWD.slice(); for (const x of splitP(p)) { if (x === '..') { if (!parts.length) throw new Error(T('작업 폴더 밖으로는 나갈 수 없습니다', 'cannot leave the work folder')); parts.pop(); } else parts.push(x); } return parts; };
const BADNAME = /[<>:"|?*\u0000-\u001f]/;
const okName = n => { if (!n || BADNAME.test(n) || /^\.+$/.test(n)) throw new Error(T(`이름 "${n}" 은(는) 파일 이름으로 쓸 수 없습니다`, `"${n}" cannot be a file name`)); return n; };
async function dirAt(parts, create) { let d = needRoot(); for (const p of parts) d = await d.getDirectoryHandle(okName(p), { create: !!create }); return d; }
async function writeAt(parts, data) { const d = await dirAt(parts.slice(0, -1), true); const h = await d.getFileHandle(okName(parts[parts.length - 1]), { create: true });
  const w = await h.createWritable(); await w.write(data); await w.close(); return h; }
async function readAt(parts) { const d = await dirAt(parts.slice(0, -1), false); const h = await d.getFileHandle(parts[parts.length - 1]); const f = await h.getFile(); return { name: f.name, u8: new Uint8Array(await f.arrayBuffer()), handle: h, size: f.size, t: f.lastModified }; }
async function entries(d) { const o = []; for await (const [n, h] of d.entries()) { if (h.kind === 'file') { let f = null; try { f = await h.getFile(); } catch (e) {} o.push({ name: n, kind: 'file', size: f ? f.size : 0, t: f ? f.lastModified : 0, h }); } else o.push({ name: n, kind: 'dir', h }); }
  return o.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1)); }
const pathText = parts => (root() ? root().name + '/' : '') + parts.join('/');
const kb = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const when = t => { if (!t) return ''; const d = new Date(t), p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const MODEL = /\.(part_sw|product_sw|drawing_sw|analysis_sw|robotcell_sw|robot_sw|machine_sw|stp|step|stpz|igs|iges|stl|obj|ply|3mf|glb|catpart|catproduct|catdrawing|dxf|dwg|svg|swcad)$/i;

/* ───────── 엔진이 내놓는 파일 받기 (저장 창 없이) ─────────
   Part 저장·STEP 등: 엔진 → window.nativeFile({name,b64}) / 조립 저장·조립 내보내기: 엔진 → ext.asm.files → asm.js(takeFiles) → swAsmFiles.grab */
const u8b64 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
async function capture(fire, max) {
  const got = []; const old = window.nativeFile, AF = window.swAsmFiles;
  const hook = f => { try { got.push({ name: f.name, u8: u8b64(f.b64) }); } catch (e) {} };
  window.nativeFile = hook; if (AF && AF.grab) AF.grab((name, u8) => got.push({ name, u8 }));
  try { fire(); const t0 = performance.now(); let n = -1, lt = t0;
    for (;;) { await sleep(40); const now = performance.now(); if (got.length !== n) { n = got.length; lt = now; }
      if ((got.length && now - lt > 400) || now - t0 > (max || 20000)) break; } }
  finally { if (window.nativeFile === hook) window.nativeFile = old; if (AF && AF.grab) AF.grab(null); }
  return got; }
async function putFiles(got, rename) {
  const out = [];
  for (const f of got) { const base = String(f.name).split('/').pop(); const nm = rename && got.length === 1 ? rename : f.name;
    if (root()) { const parts = resolve(nm); await writeAt(parts, f.u8); out.push({ path: pathText(parts), size: f.u8.length }); }
    else { await SW.download(rename && got.length === 1 ? rename : base, 'application/octet-stream', f.u8); const e = window.SWOut && SWOut.find(rename || base); out.push({ path: (e && e.path) || T('내려받기 ', 'download ') + (rename || base), size: f.u8.length }); } }
  return out; }
const SAVED = new Map();                         // 문서 이름 → 마지막으로 저장한 경로 (file save 가 같은 자리에 덮어쓰게)

/* 자체 파일 저장 (.Part_SW / .Product_SW). Product 는 부품 파일을 따로(링크) — pack 이면 한 파일 */
async function saveNative(o) {
  const d = activeDoc(); if (!d || !(st().docs || []).length) throw new Error(T('열린 문서가 없습니다 — new part 또는 file open', 'no open document — new part or file open'));
  if (/dr|draw/.test(d.kind)) {   // 12/31: 도면에서 file save 가 「draft export 로」 라며 멈췄음 → 자체 도면 파일(.Drawing_SW)로 저장
    if (!window.SWDraft || !SWDraft.cmd) throw new Error(T('도면은 draft save swd 로 저장하세요', 'save drawings with draft save swd'));
    return SWDraft.cmd({ pos: ['save', 'swd'], kv: {}, raw: 'draft save swd' }); }
  const rows = await saveRows(); if (!rows.length) throw new Error(T('저장할 문서를 찾지 못했습니다', 'nothing to save'));
  const prod = rows.find(r => r.kind === 'prod');
  const want = o.name ? String(o.name).replace(/\.(part|product)_sw$/i, '') : null;
  const main = prod || rows.find(r => r.name === d.name) || rows[0];
  const file = (want || (SAVED.get(main.name) || '').split('/').pop().replace(/\.(part|product)_sw$/i, '') || main.name) + (main.kind === 'prod' ? '.Product_SW' : '.Part_SW');
  let items;
  if (prod && !o.pack) items = rows.filter(r => r.kind === 'prod' || /^(new|modified|saved)$/.test(r.state)).map(r => r === main ? { name: r.name, file } : { name: r.name });
  else items = [{ name: main.name, file }];
  const skipped = rows.filter(r => !items.some(i => i.name === r.name) && !(o.pack && prod)).map(r => `${r.name} (${r.state})`);
  // 12/31: 해석 조건(.Analysis_SW)·로봇 셀 같은 곁들이 파일도 함께 — 전에는 file save·export native 가 Product·Part 만 써서 다시 열면 소재·구속·하중이 없었음(저장 관리 창 Ctrl+S 는 썼음)
  let extras = []; if (prod && window.swAsmFiles && swAsmFiles.extraFiles) { try { extras = await swAsmFiles.extraFiles(prod.name, file.replace(/\.Product_SW$/i, '')) || []; } catch (e) { extras = []; } }
  const got = await capture(() => SW.send(Object.assign({ t: 'asm', op: 'saveDocs', items }, o.pack ? { pack: true, single: true } : {}, o.pack && extras.length ? { extras } : {})), 30000);
  if (!got.length) throw new Error(msg() || T('엔진이 파일을 내놓지 않았습니다', 'the engine produced no file'));
  if (!o.pack) extras.forEach(x => { try { got.push({ name: x.file, u8: Uint8Array.from(atob(x.b64), c => c.charCodeAt(0)) }); } catch (e) {} });
  if (extras.length) try { swAsmFiles.markSaved && swAsmFiles.markSaved(prod.name); } catch (e) {}
  const out = await putFiles(got);
  out.forEach(p => { const nm = p.path.split('/').pop(); const r = rows.find(x => nm.replace(/\.(part|product)_sw$/i, '').toLowerCase() === String((items.find(i => i.name === x.name) || {}).file || x.file || x.name).replace(/\.(part|product)_sw$/i, '').toLowerCase()); if (r) SAVED.set(r.name, p.path); });
  return { text: T('저장했습니다:\n', 'Saved:\n') + out.map(p => `  ${p.path}  ${kb(p.size)}`).join('\n') + (skipped.length ? T('\n(저장 안 함: ', '\n(not saved: ') + skipped.join(', ') + ')' : '') + (root() ? '' : T('\n(작업 폴더 없음 → 결과 폴더·내려받기)', '\n(no work folder → results folder / downloads)')) };
}
/* 다른 형식(STEP·STL·3MF·stpZ) */
async function saveOther(name, ext) {
  const prod = isProd();
  const got = await capture(() => SW.send(prod ? { t: 'asm', op: 'exportSel', ext } : { t: 'save', ext }), 30000);
  if (!got.length) throw new Error(msg() || T('엔진이 파일을 내놓지 않았습니다', 'the engine produced no file'));
  const out = await putFiles(got, name);
  return { text: T('저장했습니다:\n', 'Saved:\n') + out.map(p => `  ${p.path}  ${kb(p.size)}`).join('\n') + (prod ? T('\n(조립은 보이는 부품만 — 감춘 것은 빠짐)', '\n(Product: visible components only)') : '') };
}
const EXTS = { part_sw: 'native', product_sw: 'native', stp: 'stp', step: 'stp', stpz: 'stpz', stl: 'stl', '3mf': '3mf' };

/* 열기: 작업 폴더(지금 폴더) 안 파일. Product 는 같은 폴더의 부품 파일(링크)도 함께 넘김 */
async function openFiles(names) {
  if (!names.length) throw new Error(T('file open <파일 이름> — file list 로 이름을 보세요', 'file open <file> — see file list'));
  const before = new Set(docs().map(d => d.name)); const items = [];
  for (const nm of names) { const parts = resolve(nm); let f;
    try { f = await readAt(parts); } catch (e) { // 확장자 없이 쓰면 찾아봄
      const d = await dirAt(parts.slice(0, -1)); const L = await entries(d); const s = parts[parts.length - 1].toLowerCase();
      const hit = L.find(x => x.kind === 'file' && x.name.toLowerCase().replace(/\.[^.]+$/, '') === s && MODEL.test(x.name));
      if (!hit) throw new Error(T(`"${nm}" 파일이 ${pathText(parts.slice(0, -1)) || '작업 폴더'} 에 없습니다 — file list`, `no "${nm}" in ${pathText(parts.slice(0, -1))} — file list`));
      f = await readAt(parts.slice(0, -1).concat(hit.name)); parts[parts.length - 1] = hit.name; }
    items.push(Object.assign(f, { path: parts.join('/') }));
    if (/\.product_sw$/i.test(f.name)) { const d = await dirAt(parts.slice(0, -1)); for (const x of await entries(d)) if (x.kind === 'file' && /\.(part_sw|robotcell_sw|robot_sw|robotprog_sw|machine_sw)$/i.test(x.name) && !items.some(i => i.name === x.name)) { const g = await readAt(parts.slice(0, -1).concat(x.name)); items.push(g); } } }
  if (!SW.openList) throw new Error('SW.openList');
  const AF = window.swAsmFiles; if (AF && AF.useDir && items.some(i => /\.product_sw$/i.test(i.name))) AF.useDir(await dirAt(resolve(names[0]).slice(0, -1)));
  await SW.openList(items.map(i => ({ name: i.name, u8: i.u8, handle: i.handle })));
  const stems = items.filter(i => /\.(part|product)_sw$/i.test(i.name) || !/_sw$/i.test(i.name)).map(i => i.name.replace(/\.[^.]+$/, '').toLowerCase());
  await until(() => docs().some(d => !before.has(d.name)) || /실패|못|fail/i.test(msg()), 20000); await settle(3000, 300);
  const nw = docs().filter(d => !before.has(d.name));
  if (!nw.length && !stems.some(s => docs().some(d => d.name.toLowerCase() === s))) throw new Error(msg() || T('열지 못했습니다', 'could not open'));
  items.forEach(i => { if (/\.(part|product)_sw$/i.test(i.name)) SAVED.set(i.name.replace(/\.[^.]+$/, ''), pathText(resolve(i.path || i.name))); });
  return { text: T('열었습니다: ', 'Opened: ') + items.map(i => i.name).join(', ') + '\n' + docsText() + (msg() ? '\n' + msg() : '') };
}
const docsText = () => { const L = docs(); if (!L.length) return T('(열린 문서 없음)', '(no open documents)');
  return L.map(d => `  ${d.i + 1}. ${d.name}  [${kindOf(d)}]${d.active ? T('  ← 지금', '  ← active') : ''}${d.owner != null ? T(`  (${(docs()[d.owner] || {}).name || ''} 안 부품)`, `  (part of ${(docs()[d.owner] || {}).name || ''})`) : ''}${SAVED.has(d.name) ? '  → ' + SAVED.get(d.name) : ''}`).join('\n'); };

async function closeDocs(w, force) {
  const L = docs(); if (!L.length) return { text: T('열린 문서가 없습니다', 'no open documents') };
  const rows = await saveRows(); const dirty = rows.filter(r => r.state === 'modified' || r.state === 'new');
  const all = /^(all|모두)$/i.test(String(w || ''));
  const d = all ? null : w ? findDoc(w) : activeDoc(); if (!all && !d) throw new Error(T(`문서 "${w}" 이(가) 없습니다 — file docs`, `no document "${w}" — file docs`));
  const touch = all ? dirty : dirty.filter(r => r.name === d.name || (/prod/.test(d.kind)));
  if (touch.length && !force) throw new Error(T(`저장 안 한 것이 있습니다: ${touch.map(r => r.name + ' (' + (r.state === 'new' ? '새 문서' : '고침') + ')').join(', ')} — file save 로 저장하거나, 버려도 되면 끝에 force`, `unsaved: ${touch.map(r => r.name).join(', ')} — file save first, or add force to discard`));
  if (all) SW.cmd('CloseAllDocuments'); else SW.cmd('CloseDocument', d.i);
  await settle(3000); return { text: (all ? T('모두 닫았습니다', 'Closed all') : T('닫았습니다: ', 'Closed: ') + d.name) + '\n' + docsText() };
}

/* ───────── file ───────── */
const FILE_USE = 'file [info] | list [폴더] [ext:stp] [all] | save [이름] [pack] | saveas <이름.Part_SW|.Product_SW|.stp|.stpz|.stl|.3mf> | open <파일…> | insert <파일…> | read <글파일> [page:N] | docs | switch <문서|번호> | close [문서|all] [force] | mkdir <폴더> | rename <옛 이름> <새 이름> | copy <파일> <새 이름>';
SW.defCommand('file', '파일', FILE_USE.replace(/^file /, ''), ['파일을 글로(저장 창·열기 창 없이 작업 폴더에): 저장·다른 형식 저장·열기·부품 넣기·목록·열린 문서 바꾸기·닫기. 예) file save; file saveas 브래킷.stp; file open 브래킷; file docs',
  'Files by text (no dialogs, in the work folder): save, save as, open, insert, list, switch / close documents. e.g. file save; file saveas bracket.stp; file open bracket; file docs'], async o => {
  const sub = String(o.pos[0] || 'info').toLowerCase(), P = o.pos.slice(1);
  if (sub === 'info' || sub === '정보' || sub === 'state') { const d = activeDoc(); let rows = []; try { rows = await saveRows(); } catch (e) {}
    return { text: aiSafe(JSON.stringify({ folder: root() ? root().name : null, cwd: root() ? cwdText() : null, mode: EMB ? 'vscode' : root() ? 'folder' : 'none', doc: d ? d.name : null, kind: d ? kindOf(d) : null,
      docs: docs().map(x => ({ n: x.i + 1, name: x.name, kind: kindOf(x), active: x.active || undefined, saved: SAVED.get(x.name) })),
      save: rows.map(r => ({ name: r.name, kind: r.kind, state: r.state, file: r.file })) }, null, 1)) }; }
  if (sub === 'list' || sub === 'ls' || sub === 'dir' || sub === '목록') { const parts = resolve(P.find(p => !/^all$/i.test(p)) || ''); const d = await dirAt(parts); const L = await entries(d);
    const ext = o.kv.ext ? new RegExp('\\.(' + String(o.kv.ext).replace(/^\./, '').split(',').join('|') + ')$', 'i') : null;
    const show = L.filter(x => x.kind === 'dir' || (ext ? ext.test(x.name) : (P.some(p => /^all$/i.test(p)) || MODEL.test(x.name) || /\.(json|md|csv|txt|inp|frd|vtu|png|pdf|nc)$/i.test(x.name))));
    return { text: `${pathText(parts) || root().name}/  (${L.filter(x => x.kind === 'dir').length}${T('폴더', ' folders')}, ${L.filter(x => x.kind === 'file').length}${T('파일', ' files')})\n` + (show.length ? show.map(x => x.kind === 'dir' ? `  [${x.name}]/` : `  ${x.name}  ${kb(x.size)}  ${when(x.t)}`).join('\n') : T('  (비어 있음)', '  (empty)')) + (L.length > show.length ? T(`\n  … 그 밖 ${L.length - show.length}개 (all 로 모두)`, `\n  … ${L.length - show.length} more (add all)`) : '') }; }
  if (sub === 'save' || sub === '저장') return saveNative({ name: P.find(p => !/^pack$/i.test(p)), pack: P.some(p => /^pack$/i.test(p)) || !!o.kv.pack });
  if (sub === 'saveas' || sub === 'save-as' || sub === '다른이름') { const nm = P[0]; if (!nm) throw new Error('file saveas <이름.Part_SW|.Product_SW|.stp|.stpz|.stl|.3mf>');
    const m = /\.([A-Za-z0-9_]+)$/.exec(nm), ext = m ? EXTS[m[1].toLowerCase()] : 'native';
    if (!ext) throw new Error(T(`${m[1]} 형식은 여기서 저장하지 않습니다 — Part_SW·Product_SW·stp·stpz·stl·3mf`, `${m[1]}: not supported here — Part_SW, Product_SW, stp, stpz, stl, 3mf`));
    if (ext === 'native') return saveNative({ name: nm, pack: P.some(p => /^pack$/i.test(p)) });
    return saveOther(nm, ext); }
  if (sub === 'open' || sub === '열기') return openFiles(P);
  if (sub === 'insert' || sub === 'add' || sub === '넣기') { if (!isProd()) throw new Error(T('부품 넣기는 Product(조립) 문서에서 — new product 또는 file switch', 'insert works in a Product'));
    if (!P.length) throw new Error('file insert <파일…>'); const list = []; for (const nm of P) { const f = await readAt(resolve(nm)); list.push({ name: f.name, u8: f.u8 }); }
    const n0 = comps().length; await SW.insertComponents(list); await until(() => comps().length >= n0 + list.length, 15000); await settle(3000);
    return { text: T(`부품 ${list.length}개를 넣었습니다: `, `Inserted ${list.length}: `) + list.map(f => f.name).join(', ') + '\n' + msg() }; }
  if (sub === 'read' || sub === 'cat' || sub === '읽기') { const parts = resolve(need(P[0], 'file read <글파일>')); const f = await readAt(parts); let txt;
    try { txt = new TextDecoder('utf-8', { fatal: true }).decode(f.u8); } catch (e) { throw new Error(T(`${f.name} 은(는) 글 파일이 아닙니다 (${kb(f.size)})`, `${f.name} is not a text file`)); }
    const sz = Math.max(200, Math.min(20000, +o.kv.size || 3000)), pg = Math.max(1, +o.kv.page || 1), n = Math.ceil(txt.length / sz) || 1;
    return { text: `# ${pathText(parts)} — page ${pg}/${n}\n` + txt.slice((pg - 1) * sz, pg * sz) }; }
  if (sub === 'docs' || sub === 'windows' || sub === '문서') return { text: docsText() };
  if (sub === 'switch' || sub === 'activate' || sub === '바꾸기') { const d = findDoc(need(P[0], 'file switch <문서|번호>')); if (!d) throw new Error(T(`문서 "${P[0]}" 이(가) 없습니다\n`, `no document "${P[0]}"\n`) + docsText());
    SW.cmd('ActivateDocument', d.i); await until(() => (activeDoc() || {}).name === d.name, 4000); await settle(2000); return { text: T('지금 문서: ', 'Active: ') + d.name + '\n' + docsText() }; }
  if (sub === 'close' || sub === '닫기') return closeDocs(P.find(p => !/^force$/i.test(p)), P.some(p => /^force$/i.test(p)) || !!o.kv.force);
  if (sub === 'mkdir' || sub === 'md' || sub === '폴더') { const parts = resolve(need(P[0], 'file mkdir <폴더>')); await dirAt(parts, true); return { text: T('폴더: ', 'Folder: ') + pathText(parts) + '/' }; }
  if (sub === 'copy' || sub === 'cp' || sub === '복사' || sub === 'rename' || sub === 'mv' || sub === '이름') {
    const a = resolve(need(P[0], `file ${sub} <파일> <새 이름>`)), b = resolve(need(P[1], `file ${sub} <파일> <새 이름>`));
    const f = await readAt(a); let exists = false; try { await readAt(b); exists = true; } catch (e) {}
    if (exists && !P.some(p => /^force$/i.test(p))) throw new Error(T(`${pathText(b)} 이(가) 이미 있습니다 — 덮어쓰려면 끝에 force`, `${pathText(b)} exists — add force to overwrite`));
    if (/^(rename|mv|이름)$/.test(sub) && f.handle.move && a.slice(0, -1).join('/') === b.slice(0, -1).join('/')) { await f.handle.move(b[b.length - 1]); return { text: `${pathText(a)} → ${pathText(b)}` }; }
    await writeAt(b, f.u8);
    if (/^(rename|mv|이름)$/.test(sub)) { try { await (await dirAt(a.slice(0, -1))).removeEntry(a[a.length - 1]); } catch (e) { return { text: T(`${pathText(b)} 로 복사했습니다 (옛 파일은 지우지 못해 그대로: ${e.message})`, `copied to ${pathText(b)} (could not remove the old file)`) }; } }
    return { text: `${pathText(a)} → ${pathText(b)}${/^(copy|cp|복사)$/.test(sub) ? T(' (복사)', ' (copy)') : ''}` }; }
  throw new Error(FILE_USE);
}, { read: true });
const need = (v, use) => { if (v == null || v === '') throw new Error(use); return v; };

/* ───────── proj (작업 폴더 안 하위 폴더 하나 = 프로젝트) ───────── */
const PJ = 'project.json';
const projPath = nm => /^\.|\//.test(String(nm)) ? resolve(nm) : resolve('/' + nm);   // 프로젝트 이름은 작업 폴더 바로 아래 (지금 폴더가 다른 프로젝트여도)
async function projMeta(parts) { try { const f = await readAt(parts.concat(PJ)); return JSON.parse(new TextDecoder().decode(f.u8)); } catch (e) { return null; } }
async function projSummary(parts) { const d = await dirAt(parts); const L = await entries(d), meta = await projMeta(parts);
  const by = re => L.filter(x => x.kind === 'file' && re.test(x.name)).map(x => x.name);
  return { name: parts.length ? parts[parts.length - 1] : (root() || {}).name, path: pathText(parts) + '/', main: (meta && meta.main) || by(/\.product_sw$/i)[0] || by(/\.part_sw$/i)[0] || null, meta,
    products: by(/\.product_sw$/i), parts: by(/\.part_sw$/i), drawings: by(/\.drawing_sw$/i), analyses: by(/\.analysis_sw$/i), exchange: by(/\.(stp|step|stpz|stl|3mf|igs|iges|obj|dxf|dwg)$/i), code: by(/\.swcad$/i),
    folders: L.filter(x => x.kind === 'dir').map(x => x.name) }; }
const PROJ_USE = 'proj [info] | list | new <이름> [part] | open <이름> | cd <폴더|..|/> | save [pack] | close [force] | files [깊이]';
SW.defCommand('proj', '프로젝트', PROJ_USE.replace(/^proj /, ''), ['프로젝트를 글로: 작업 폴더 안 하위 폴더 하나 = 프로젝트(project.json·조립·부품·도면·해석). 만들기·열기·옮겨 다니기·모두 저장·현황. 예) proj new 브래킷; proj save; proj info',
  'Projects by text: one sub-folder of the work folder = one project (project.json, Product, parts, drawings, analyses). e.g. proj new bracket; proj save; proj info'], async o => {
  const sub = String(o.pos[0] || 'info').toLowerCase(), P = o.pos.slice(1);
  if (sub === 'info' || sub === '정보' || sub === 'state') { needRoot(); const s = await projSummary(CWD); let rows = []; try { rows = await saveRows(); } catch (e) {}
    return { text: aiSafe(JSON.stringify(Object.assign({ workFolder: root().name, cwd: cwdText() + '/', isProject: !!s.meta }, s, { meta: undefined, created: s.meta && s.meta.created,
      open: docs().map(x => ({ name: x.name, kind: kindOf(x), active: x.active || undefined })), unsaved: rows.filter(r => r.state === 'modified' || r.state === 'new').map(r => r.name) }), null, 1)) }; }
  if (sub === 'list' || sub === 'ls' || sub === '목록') { const d = await dirAt([]); const L = (await entries(d)).filter(x => x.kind === 'dir' && !/_results$/.test(x.name) && !x.name.startsWith('.'));
    const rows = []; for (const x of L) { const s = await projSummary([x.name]); rows.push(`  ${s.meta ? '★' : ' '} ${x.name}/  ${s.main ? T('주 파일 ', 'main ') + s.main : T('(모델 파일 없음)', '(no model file)')}  ${T('조립', 'prod')} ${s.products.length}·${T('부품', 'parts')} ${s.parts.length}·${T('도면', 'drw')} ${s.drawings.length}·${T('해석', 'ana')} ${s.analyses.length}`); }
    return { text: `${root().name}/ — ${T('프로젝트(★ = project.json 있음)', 'projects (★ = has project.json)')}\n` + (rows.join('\n') || T('  (하위 폴더 없음 — proj new <이름>)', '  (none — proj new <name>)')) }; }
  if (sub === 'cd' || sub === '이동') { const parts = P[0] === '/' || P[0] === '~' ? [] : resolve(P[0] || '/'); await dirAt(parts); CWD = parts; return { text: T('지금 폴더: ', 'Now in: ') + cwdText() + '/' }; }
  if (sub === 'new' || sub === '새') { const nm = okName(need(P[0], 'proj new <이름> [part]')); needRoot(); const parts = projPath(nm);
    let exists = false; try { await (await dirAt(parts.slice(0, -1))).getDirectoryHandle(parts[parts.length - 1]); exists = true; } catch (e) {}
    if (exists && (await projMeta(parts))) throw new Error(T(`프로젝트 ${nm} 이(가) 이미 있습니다 — proj open ${nm}`, `project ${nm} exists — proj open ${nm}`));
    await dirAt(parts, true); CWD = parts; const part = P.some(p => /^part$/i.test(p));
    const n0 = docs().length; SW.cmd('NewDocumentOfKind', part ? 'Part' : 'Product'); await until(() => docs().length > n0 || (st().docs || []).length, 6000); await settle(3000);
    const main = nm + (part ? '.Part_SW' : '.Product_SW');
    await writeAt(parts.concat(PJ), JSON.stringify({ name: nm, main, created: new Date().toISOString(), by: 'Star CAD Craft proj new', note: 'one folder = one project (Product, parts, drawings, analyses)' }, null, 1));
    const r = await saveNative({ name: main });
    return { text: T(`프로젝트 ${nm} 을(를) 만들었습니다 (지금 폴더 ${cwdText()}/)\n`, `Created project ${nm} (now in ${cwdText()}/)\n`) + r.text }; }
  if (sub === 'open' || sub === '열기') { const nm = need(P[0], 'proj open <이름>'); const parts = projPath(nm); await dirAt(parts); const s = await projSummary(parts);
    if (!s.main) throw new Error(T(`${s.path} 에 Product_SW·Part_SW 파일이 없습니다`, `no Product_SW / Part_SW in ${s.path}`)); CWD = parts;
    const r = await openFiles([s.main]); return { text: T(`프로젝트 ${s.name} (지금 폴더 ${cwdText()}/)\n`, `Project ${s.name} (now in ${cwdText()}/)\n`) + r.text }; }
  if (sub === 'save' || sub === '저장') { const s = root() ? await projSummary(CWD) : null; const main = s && s.meta && s.meta.main && isProd() ? s.meta.main : undefined;
    return saveNative({ name: main, pack: P.some(p => /^pack$/i.test(p)) }); }
  if (sub === 'close' || sub === '닫기') { const r = await closeDocs('all', P.some(p => /^force$/i.test(p))); return r; }
  if (sub === 'files' || sub === 'tree' || sub === '파일') { const depth = Math.max(1, Math.min(5, +P[0] || 3)); const out = [];
    const walk = async (parts, lv) => { const L = await entries(await dirAt(parts)); for (const x of L) { if (x.kind === 'dir') { out.push('  '.repeat(lv) + `[${x.name}]/`); if (lv + 1 < depth) await walk(parts.concat(x.name), lv + 1); } else out.push('  '.repeat(lv) + `${x.name}  ${kb(x.size)}`); if (out.length > 400) return; } };
    await walk(CWD, 0); return { text: cwdText() + '/\n' + out.join('\n') + (out.length > 400 ? '\n…' : '') }; }
  throw new Error(PROJ_USE);
}, { read: true });

/* ───────── tree ───────── */
const treeRoot = () => { const a = A(); return isProd() && a.tree ? a.tree : st().tree; };
const flat = () => { const o = []; const k = (n, d, path) => { if (!n || /^ch:|^chs:/.test(String(n.id))) return; o.push({ n, d, path }); (n.c || []).forEach(c => k(c, d + 1, path.concat(n.label))); }; k(treeRoot(), 0, []); return o; };
const parentRow = r => { const L = flat(); const i = L.findIndex(x => x.n === r.n); for (let k = i - 1; k >= 0; k--) if (L[k].d === r.d - 1) return L[k].d > 0 ? L[k] : null; return null; };
const idOf = n => n.comp != null ? +n.comp : typeof n.id === 'number' ? n.id : /^c:(\d+)$/.test(String(n.id)) ? +String(n.id).slice(2) : n.id;
const findRow = nm => { const s = String(nm || '').toLowerCase().replace(/^"|"$/g, ''); const L = flat();
  const hit = L.find(r => String(r.n.label).toLowerCase() === s) || L.find(r => { const m = /^(.*?) \((.*)\)$/.exec(String(r.n.label)); return m && (m[1].toLowerCase() === s || m[2].toLowerCase() === s); })
    || (/^#?\d+$/.test(s) ? L.find(r => idOf(r.n) === +s.replace('#', '')) : null);
  if (!hit) throw new Error(T(`트리에 "${nm}" 이(가) 없습니다 — tree 로 이름을 보세요`, `"${nm}" is not in the tree — see tree`)); return hit; };
const KIND = { prod: 'Product', part: 'Part', inst: T('부품', 'component'), grp: T('묶음', 'group'), body: T('바디', 'body'), gset: T('세트', 'set'), sketch: T('스케치', 'sketch'), feat: T('피처', 'feature'), plane: T('평면', 'plane'), con: T('구속', 'constraint') };
const rowText = (r, ids) => '  '.repeat(r.d) + r.n.label + (ids && typeof idOf(r.n) === 'number' ? ` #${idOf(r.n)}` : '') + (r.n.k && KIND[r.n.k] && r.d ? `  <${KIND[r.n.k]}>` : '') + (r.n.hid ? T('  (숨김)', '  (hidden)') : '') + (r.n.inwork ? T('  (작업 중)', '  (in work)') : '') + (r.n.used ? T('  (불리언에 쓰임)', '  (used by boolean)') : '');
const jsonOf = n => n ? Object.assign({ name: n.label, id: typeof idOf(n) === 'number' ? idOf(n) : undefined, kind: n.k, hidden: n.hid || undefined, inwork: n.inwork || undefined }, n.c && n.c.length ? { c: n.c.filter(c => !/^ch/.test(String(c.id))).map(jsonOf) } : {}) : null;
const after = async (pre) => { await settle(3000); const m = msg(); if (m && BAD.test(m) && m !== pre) throw new Error(m); return m; };
const compRow = nm => { const r = findRow(nm); if (!isProd() || r.n.comp == null && !/^(inst|grp)$/.test(r.n.k)) throw new Error(T(`"${nm}" 은(는) 조립 부품이 아닙니다 (Product 에서 쓰는 명령)`, `"${nm}" is not an assembly component`)); return r; };
const TREE_USE = 'tree [list] [ids] [depth:N] | json | find <글> | info <이름> | rename <이름> <새 이름> | hide|show <이름…> | move <부품> into <묶음|Product> | up|down|top|bottom <이름> | copy <부품…> [into <묶음>] | group [이름] [product] [<부품…>] | delete <이름…>';
SW.defCommand('tree', '트리', TREE_USE.replace(/^tree /, ''), ['트리 구조를 글로: 보기(들여쓰기·JSON·찾기·정보)와 관리(이름 바꾸기·감추기/보이기·묶음으로 옮기기·순서·복사·묶음 만들기·지우기). 예) tree; tree rename Part2.1 브래킷; tree move 브래킷 into Component.1',
  'Tree by text: view (indented, JSON, find, info) and manage (rename, hide/show, move into a group, reorder, copy, new group, delete). e.g. tree; tree rename Part2.1 bracket; tree move bracket into Component.1'], async o => {
  const sub = String(o.pos[0] || 'list').toLowerCase(), P = o.pos.slice(1);
  if (sub === 'list' || sub === 'ls' || sub === 'ids' || sub === '목록') { const dm = o.kv.depth != null ? +o.kv.depth : 99; const ids = sub === 'ids' || P.some(p => /^ids$/i.test(p)) || flag(o, 'ids');
    const L = flat().filter(r => r.d <= dm); return { text: L.length ? L.map(r => rowText(r, ids)).join('\n') : T('(트리 없음)', '(no tree)') }; }
  if (sub === 'json') return { text: aiSafe(JSON.stringify(jsonOf(treeRoot()))) };
  if (sub === 'find' || sub === '찾기') { const q = String(need(P[0], 'tree find <글>')).toLowerCase(); const L = flat().filter(r => String(r.n.label).toLowerCase().includes(q));
    return { text: L.length ? L.map(r => `${r.path.concat(r.n.label).join(' > ')}${typeof idOf(r.n) === 'number' ? ' #' + idOf(r.n) : ''}${r.n.hid ? T(' (숨김)', ' (hidden)') : ''}`).join('\n') : T(`"${P[0]}" 이(가) 든 줄이 없습니다`, `no row contains "${P[0]}"`) }; }
  if (sub === 'info' || sub === '정보') { const r = findRow(need(P[0], 'tree info <이름>')); const id = idOf(r.n); const c = comps().find(x => x.id === id); const up = parentRow(r);
    return { text: aiSafe(JSON.stringify(Object.assign({ name: r.n.label, id: typeof id === 'number' ? id : undefined, kind: KIND[r.n.k] || r.n.k, path: r.path.join(' > '), hidden: !!r.n.hid, children: (r.n.c || []).length, childNames: (r.n.c || []).slice(0, 30).map(x => x.label) },
      c ? { part: c.part, group: c.group, fixed: c.fixed, parent: up ? up.n.label : (treeRoot() || {}).label } : {}), null, 1)) }; }
  if (sub === 'rename' || sub === 'ren' || sub === '이름') { const r = findRow(need(P[0], 'tree rename <이름> <새 이름>')); const nw = need(P.slice(1).join(' ').trim(), 'tree rename <이름> <새 이름>'); const id = idOf(r.n);
    if (typeof id !== 'number') throw new Error(T(`"${r.n.label}" 줄은 이름을 바꿀 수 없습니다 (PartBody·Geometrical Set.1·Constraints 같은 고정 줄)`, `"${r.n.label}" cannot be renamed`));
    const pre = msg(); SW.send({ t: 'rename', id, name: nw }); await settle(3000); const m = msg();
    if (m === pre || !/Rename/.test(m)) throw new Error(T('엔진이 이름 바꾸기를 모릅니다 (V233.130 이전 엔진 — 페이지를 새로 고치세요)', 'the engine does not know rename (reload the page)'));
    if (!/→/.test(m)) throw new Error(m); return { text: m }; }
  if (sub === 'hide' || sub === 'show' || sub === '숨기기' || sub === '보이기') { const show = /show|보이기/.test(sub);
    if (!P.length) throw new Error(`tree ${sub} <이름…>${show ? ' | tree show all' : ''}`);
    if (show && /^(all|모두)$/i.test(P[0])) { SW.cmd('SetAllVisible'); await settle(3000); return { text: T('모두 보이기', 'Show all') }; }
    const rows = P.map(findRow), ids = rows.filter(r => !!r.n.hid === show).map(r => r.n.id);
    if (ids.length) { SW.send({ t: 'hide', ids }); await settle(3000); }
    const now = P.map(findRow); return { text: now.map(r => `${r.n.label}: ${r.n.hid ? T('숨김', 'hidden') : T('보임', 'shown')}`).join('\n') }; }
  if (sub === 'move' || sub === 'mv' || sub === '옮기기') { const i = P.findIndex(p => /^(into|to|안으로|아래로)$/i.test(p));
    const who = i > 0 ? P.slice(0, i) : P.slice(0, 1), where = i > 0 ? P.slice(i + 1).join(' ') : P[1];
    if (!who.length || !where) throw new Error('tree move <부품…> into <묶음|Product>');
    const g = /^(root|product|top|맨위)$/i.test(where) || String(where).toLowerCase() === String((treeRoot() || {}).label || '').toLowerCase() ? 0 : idOf(compRow(where).n);
    const out = []; for (const w of who) { const r = compRow(w); const pre = msg(); SW.send({ t: 'asm', op: 'moveInto', comp: idOf(r.n), group: g }); out.push(await after(pre)); }
    return { text: out.join('\n') }; }
  if (/^(up|down|top|bottom|위로|아래로|맨위|맨아래)$/.test(sub)) { const r = findRow(need(P[0], `tree ${sub} <이름>`)); const dir = /up|top|위/.test(sub) ? -1 : 1, end = /top|bottom|맨/.test(sub); const id = idOf(r.n); const pre = msg();
    if (isProd()) SW.send({ t: 'asm', op: 'moveRow', inst: id, dir, end });
    else if (r.n.k === 'body' && typeof id === 'number') SW.send({ t: 'part', op: 'moveBody', body: id, dir, end });
    else throw new Error(T('순서 옮기기는 조립 부품과 파트의 바디 줄에서 됩니다 (피처 순서는 역사 순서라 그대로)', 'reorder works for components and bodies (feature order is history)'));
    await after(pre); const L = flat().filter(x => x.d === r.d && x.path.join('>') === r.path.join('>')); return { text: (msg() ? msg() + '\n' : '') + L.map(x => rowText(x)).join('\n') }; }
  if (sub === 'copy' || sub === 'cp' || sub === '복사') { const i = P.findIndex(p => /^(into|to|안으로)$/i.test(p)); const who = i >= 0 ? P.slice(0, i) : P; const where = i >= 0 ? P.slice(i + 1).join(' ') : null;
    if (!who.length) throw new Error('tree copy <부품…> [into <묶음>]'); const ids = who.map(w => idOf(compRow(w).n));
    const up = where == null ? parentRow(compRow(who[0])) : null;
    const into = where == null ? (up && up.n.comp != null ? +up.n.comp : 0) : /^(root|product|top)$/i.test(where) ? 0 : idOf(compRow(where).n);
    const n0 = comps().length, pre = msg(); SW.send({ t: 'asm', op: 'pasteComps', ids, into }); await after(pre); await until(() => comps().length > n0, 3000);
    return { text: (msg() || T('복사했습니다', 'Copied')) + '\n' + T('(같은 자리에 겹쳐 있음 — asm move 로 옮기세요)', '(placed on top of the original — move it with asm move)') }; }
  if (sub === 'group' || sub === 'newgroup' || sub === '묶음') { if (!isProd()) throw new Error(T('묶음은 Product 에서 만듭니다', 'groups are made in a Product'));
    const prodK = P.some(p => /^product$/i.test(p)); const rest = P.filter(p => !/^product$/i.test(p)); const L0 = flat().map(r => idOf(r.n));
    const nm = rest.length && !findOpt(rest[0]) ? rest.shift() : null; const members = rest.map(w => idOf(compRow(w).n));
    SW.cmd('SelectFeature', members.length ? members[0] : 0); const pre = msg(); SW.cmd('AsmNewGroup', prodK); await after(pre);
    const g = flat().find(r => !L0.includes(idOf(r.n)) && /^(grp)$/.test(r.n.k)) || flat().find(r => !L0.includes(idOf(r.n)));
    if (!g) throw new Error(msg() || T('묶음을 만들지 못했습니다', 'no group made'));
    for (const m of members.slice(1)) { SW.send({ t: 'asm', op: 'moveInto', comp: m, group: idOf(g.n) }); await settle(2000); }
    let out = msg(); if (nm) { SW.send({ t: 'rename', id: idOf(g.n), name: nm }); await settle(2000); out = msg(); }
    return { text: out + '\n' + flat().map(r => rowText(r)).join('\n') }; }
  if (sub === 'delete' || sub === 'del' || sub === 'rm' || sub === '지우기') { if (!P.length) throw new Error('tree delete <이름…>'); const out = [];
    for (const w of P) { const r = findRow(w); const id = idOf(r.n); if (typeof id !== 'number') throw new Error(T(`"${r.n.label}" 줄은 지울 수 없습니다`, `"${r.n.label}" cannot be deleted`)); const pre = msg(); SW.cmd('DeleteFeature', id); out.push(await after(pre) || T('지움: ', 'Deleted: ') + r.n.label); }
    return { text: out.join('\n') + T('\n(되돌리기: undo)', '\n(undo to restore)') }; }
  // 이름만 쓰면 그 줄 정보
  try { const r = findRow(o.pos.join(' ')); return { text: rowText(Object.assign({}, r, { d: 0 }), true) + (r.path.length ? '  ← ' + r.path.join(' > ') : '') }; } catch (e) {}
  throw new Error(TREE_USE);
}, { read: true });
const flag = (o, k) => o.kv[k] !== undefined && !/^(0|false|no|off)$/i.test(o.kv[k]);
const findOpt = w => { try { findRow(w); return true; } catch (e) { return false; } };

/* 184번: 다른 프로그램(스타캐드 크래프트 ↔ 스타CAE 크래프트)으로 지금 문서를 넘길 때 — 한 파일로 묶어 바이트만 돌려줌(저장 창·작업 폴더 안 씀) */
async function bundle() {
  const d = activeDoc(); if (!d || !(st().docs || []).length) throw new Error(T('열린 문서가 없습니다', 'no open document'));
  if (/dr|draw/.test(d.kind)) throw new Error(T('도면은 넘기지 않습니다 — 3D 문서를 여세요', 'drawings are not sent — open a 3D document'));
  const rows = await saveRows(); if (!rows.length) throw new Error(T('넘길 문서를 찾지 못했습니다', 'nothing to send'));
  const prod = rows.find(r => r.kind === 'prod'), main = prod || rows.find(r => r.name === d.name) || rows[0];
  const file = main.name + (main.kind === 'prod' ? '.Product_SW' : '.Part_SW');
  // 184번: 해석·로봇 셀 같은 곁들이 파일도 같은 묶음 안 extras/ 로 — CAE 에서 CAD 로 갔다 와도 해석 조건이 남게
  let extras = []; if (main.kind === 'prod' && window.swAsmFiles && swAsmFiles.extraFiles) { try { extras = await swAsmFiles.extraFiles(main.name, main.name); } catch (e) { extras = []; } }
  const got = await capture(() => SW.send({ t: 'asm', op: 'saveDocs', items: [{ name: main.name, file }], pack: true, single: true, extras: extras.length ? extras : undefined }), 30000);
  if (!got.length) throw new Error(msg() || T('엔진이 파일을 내놓지 않았습니다', 'the engine produced no file'));
  return got; }
window.SWProj = { bundle, stl: async () => { const prod = isProd(); const g = await capture(() => SW.send(prod ? { t: 'asm', op: 'exportSel', ext: 'stl' } : { t: 'save', ext: 'stl' }), 30000); return g.find(f => /\.stl$/i.test(f.name)) || g[0] || null; }, cwd: () => CWD.slice(), cd: p => { CWD = resolve(p); }, docs, saveNative, saveOther, openFiles, saved: () => Object.fromEntries(SAVED) };
})();
