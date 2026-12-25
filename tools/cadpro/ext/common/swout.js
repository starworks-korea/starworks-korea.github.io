/* 스타 CAD 크래프트 — 결과 보관함 SWOut (12/25 대표님 "외부 AI 가 붙으면 커맨드로 작동하고, 결과값도 커맨드나 텍스트 파일로 확인하는 구조")
   외부 AI 통로(커맨드 터미널·.swcad(VS Code·폴더 연결)·크롬 Claude CAD.run·MCP cad_run·CAD 안 대화 창)는 모두 SW.run 한 곳으로 들어온다.
   → 결과도 한 곳(이 보관함)에 모으고, 같은 글 명령 `result …` 로 읽는다. 통로마다 다른 것은 "파일을 어디에 쓰는가" 하나뿐:
     · VS Code 확장 0.1.8+ : .swcad 옆 <이름>_results/ 폴더 (확장이 씀)
     · 홈페이지판 + 코드 폴더 연결 : 연결한 폴더 안 <이름>_results/
     · 그 밖(크롬 Claude·MCP·옛 확장) : 보관함 안에만 → result read 로 글을 읽음. 내려받기는 예전처럼 브라우저 내려받기
   보관함에 들어오는 것: 해석을 풀면 자동으로 요약(summary.json)·절점 표(nodes.csv)·해석 입력(.inp)·결과(.vtu), 그리고 명령 중에 SW.download 로 저장한 모든 파일(fem vtu·fem video·export …).
   규칙(46번): eval·동적 import 없음. */
(() => {
'use strict';
if (!window.SW || typeof SW.run !== 'function') return;
const ko = () => !(window.SWLang && SWLang.lang === 'en') && !(window.SWLang && SWLang.ko === false);
const T = (k, e) => (ko() ? k : e);
const LIMIT = 48e6;                       // 보관함 전체 크기 한도(바이트) — 넘으면 오래된 것부터 내용을 비움(이름·경로는 남김)
const OUT = [];                           // {name, kind, mime, size, at, text|bytes|make, path, note}
const isText = (name, mime) => /^text\/|json|xml|csv/.test(mime || '') || /\.(inp|vtu|csv|json|txt|md|k|frd|dat|swm|swcad|step|stp|dxf|svg|obj|urdf|prg|pcs|toml)$/i.test(name);
const sizeOf = e => e.text != null ? e.text.length : e.bytes ? e.bytes.length : 0;
let SINK = null;                          // (entry) => Promise<path|null> — swcode.js 가 VS Code·폴더 연결 때 넣음
let DEPTH = 0;                            // 명령 실행 중이면 > 0 (그때 내려받기는 보관함·결과 폴더로)
let LAST = null;                          // 마지막 해석 요약

function trim() { let tot = OUT.reduce((a, e) => a + sizeOf(e), 0);
  for (const e of OUT) { if (tot <= LIMIT) break; const s = sizeOf(e); if (!s) continue; tot -= s; e.text = null; e.bytes = null; e.dropped = true; } }
function body(e) { if (e.text == null && !e.bytes && e.make) { try { const v = e.make(); if (typeof v === 'string') e.text = v; else e.bytes = v; } catch (x) { e.err = String(x.message || x); } e.make = null; e.size = sizeOf(e); } return e; }
async function put(name, data, o) {
  o = o || {}; name = String(name).replace(/[\\/:*?"<>|]+/g, '_');
  const old = OUT.findIndex(x => x.name === name); if (old >= 0) OUT.splice(old, 1);
  const e = { name, kind: o.kind || 'file', mime: o.mime || (isText(name) ? 'text/plain' : 'application/octet-stream'), at: new Date().toISOString(), note: o.note || '' };
  if (typeof data === 'function') e.make = data; else if (typeof data === 'string') e.text = data;
  else if (data instanceof Uint8Array) { if (isText(name, e.mime) && data.length < 32e6) { try { e.text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch (x) { e.bytes = data; } } else e.bytes = data; }
  else if (data && ArrayBuffer.isView(data)) e.bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  else if (data instanceof ArrayBuffer) e.bytes = new Uint8Array(data);
  OUT.push(e); if (SINK && o.save !== false) { body(e); try { e.path = await SINK(e); } catch (x) { e.saveErr = String(x.message || x); } }
  e.size = sizeOf(e); trim(); return e;
}
const list = () => OUT.map(e => ({ name: e.name, kind: e.kind, size: e.size || sizeOf(e) || undefined, at: e.at, path: e.path || undefined, text: e.text != null || (!!e.make && isText(e.name, e.mime)), note: e.note || undefined, dropped: e.dropped || undefined, saveErr: e.saveErr || undefined }));
const find = n => { const s = String(n || '').toLowerCase(); return OUT.find(e => e.name.toLowerCase() === s) || OUT.find(e => e.name.toLowerCase().includes(s)); };
function read(n, page, size) {
  const e = find(n); if (!e) throw new Error(T(`보관함에 "${n}" 가 없습니다 — result list`, `"${n}" is not in the result store — see result list`));
  body(e); if (e.text == null) throw new Error(T(`${e.name} 은(는) 글 파일이 아닙니다 (${e.size} 바이트${e.path ? ', ' + e.path : ''})`, `${e.name} is not a text file (${e.size} bytes${e.path ? ', ' + e.path : ''})`));
  const sz = Math.max(200, Math.min(20000, +size || 3000)), pg = Math.max(1, +page || 1), n0 = Math.ceil(e.text.length / sz) || 1;
  return { name: e.name, page: pg, pages: n0, text: e.text.slice((pg - 1) * sz, pg * sz) };
}

/* ── 해석 결과 모으기: 요약(숫자) + 절점 표 + .inp + .vtu ── */
const r6 = v => +(+v).toPrecision(6);
function nodeXYZ(inpText) { const m = new Map(); let on = false;
  for (const raw of String(inpText || '').split(/\r?\n/)) { const l = raw.trim(); if (!l || l.startsWith('**')) continue;
    if (l[0] === '*') { on = /^\*NODE\b/i.test(l) && !/^\*NODE\s*(PRINT|FILE|OUTPUT)/i.test(l); continue; }
    if (on) { const f = l.split(','); if (f.length >= 3) m.set(+f[0], [+f[1] || 0, +f[2] || 0, +(f[3] || 0)]); } }
  return m; }
function femDetail() {
  const F = window.SWFem; const R = F && F.res && F.res(); if (!R || !R.rows || !R.rows.length) return null;
  let inp = null; try { inp = F.input ? F.input() : null; } catch (e) { }
  const XYZ = inp ? nodeXYZ(inp.text) : new Map(), c = k => R.cols.indexOf(k), mi = c('mises'), u = ['ux', 'uy', 'uz'].map(c);
  const ext = {}; const at = id => { const p = XYZ.get(id); return p ? p.map(r6) : undefined; };
  let sm = -Infinity, smN = 0, um = -1, umN = 0;
  for (const r of R.rows) {
    if (mi >= 0 && isFinite(r[mi]) && r[mi] > sm) { sm = r[mi]; smN = r[0]; }
    const d = Math.hypot(...u.map(i => (i >= 0 && isFinite(r[i]) ? r[i] : 0))); if (d > um) { um = d; umN = r[0]; }
    u.forEach((i, k) => { if (i < 0 || !isFinite(r[i])) return; const n = 'u' + 'xyz'[k]; const q = ext[n] || (ext[n] = { min: Infinity, minNode: 0, max: -Infinity, maxNode: 0 });
      if (r[i] < q.min) { q.min = r[i]; q.minNode = r[0]; } if (r[i] > q.max) { q.max = r[i]; q.maxNode = r[0]; } });
  }
  let elems = 0, etype = ''; if (inp) { let on = false; for (const raw of inp.text.split(/\r?\n/)) { const l = raw.trim(); if (l[0] === '*') { on = /^\*ELEMENT\b/i.test(l); if (on) { const m = /TYPE\s*=\s*(\w+)/i.exec(l); if (m && !etype.includes(m[1])) etype += (etype ? ',' : '') + m[1]; } continue; } if (on && l && !l.startsWith('**') && /^\d/.test(l)) elems++; } }
  const st = (F.state && F.state()) || {}, M = (F.model && F.model()) || {};
  const out = { units: 'mm, N, MPa', result: R.name || '', columns: R.cols, nodes: R.rows.length, elements: elems || undefined, elementTypes: etype || undefined,
    maxDisp: { value: r6(um), node: umN, at: at(umN) },
    maxMises: mi >= 0 && isFinite(sm) ? { value: r6(sm), node: smN, at: at(smN) } : undefined,
    disp: Object.fromEntries(Object.entries(ext).map(([k, q]) => [k, { min: r6(q.min), minNode: q.minNode, minAt: at(q.minNode), max: r6(q.max), maxNode: q.maxNode, maxAt: at(q.maxNode) }])),
    analysis: M.type || st.type || undefined, model: M.name || undefined, inp: inp ? inp.name : undefined };
  out._inp = inp; out._R = R; return out;
}
function nodesCsv(R, XYZ) { const cols = R.cols.filter(c => c !== 'node'); const L = ['node,x,y,z,' + cols.join(',')];
  for (const r of R.rows) { const p = XYZ.get(r[0]) || ['', '', '']; L.push([r[0], ...p.map(v => v === '' ? '' : r6(v)), ...cols.map(k => { const v = r[R.cols.indexOf(k)]; return isFinite(v) ? r6(v) : ''; })].join(',')); }
  return L.join('\n') + '\n'; }
async function collectFem(why) {
  const d = femDetail(); if (!d) return null;
  const inp = d._inp, R = d._R; delete d._inp; delete d._R;
  const base = (inp ? inp.name.replace(/\.inp$/i, '') : 'FEM') ;
  d.files = [base + '_summary.json', base + '_nodes.csv', inp ? inp.name : null, inp ? base + '.vtu' : null].filter(Boolean);
  d.at = new Date().toISOString(); d.by = why || 'fem solve';
  LAST = d;
  await put(base + '_summary.json', JSON.stringify(d, null, 2), { kind: 'fem-summary', mime: 'application/json' });
  const XYZ = inp ? nodeXYZ(inp.text) : new Map();
  await put(base + '_nodes.csv', () => nodesCsv(R, XYZ), { kind: 'fem-nodes', mime: 'text/csv', note: 'node,x,y,z + result columns' });
  if (inp) { await put(inp.name, inp.text, { kind: 'fem-input', note: 'CalculiX syntax' }); await put(base + '.vtu', () => window.SWFem.vtu(), { kind: 'fem-vtu', note: 'ParaView' }); }
  return d;
}

/* ── SW.run 감싸기: 명령 중 내려받기 → 보관함, 해석 명령 뒤 → 자동 모으기 ── */
const SOLVE = /^\s*(fem\s+(solve|modal|harmonic|response)|analysis\s+(solve|modal)|flow\s+solve)\b/i;
const run0 = SW.run.bind(SW);
SW.run = async (text, ...rest) => {
  DEPTH++; let r;
  try { r = await run0(text, ...rest); } finally { DEPTH--; }
  try { if (r && r.ok && String(text).split(/;|\n/).some(s => SOLVE.test(s))) { const d = await collectFem(String(text).trim().slice(0, 60)); if (d && r && typeof r === 'object') r.out = { fem: d.files }; } } catch (e) { console.warn('swout fem', e); }
  return r;
};
const dl0 = SW.download;
if (typeof dl0 === 'function') SW.download = async (name, mime, data) => {
  // 인자 순서 맞춤은 bridge.js 가 함. 여기서는 내용만 보관함에 넣고, 명령 중이고 결과 폴더가 있으면 거기에만 씀
  const isD = x => x instanceof Uint8Array || x instanceof ArrayBuffer || ArrayBuffer.isView(x) || (typeof Blob !== 'undefined' && x instanceof Blob);
  let m = mime, d = data; if (d === undefined && isD(m)) { d = m; m = null; } else if (isD(m) && typeof d === 'string' && /\//.test(d)) { const t = m; m = d; d = t; }
  if (typeof Blob !== 'undefined' && d instanceof Blob) d = new Uint8Array(await d.arrayBuffer());
  if (typeof d === 'string' && !/^[\w.+-]+\/[\w.+-]+$/.test(d)) { try { d = Uint8Array.from(atob(d), c => c.charCodeAt(0)); } catch (x) { } }
  const viaCmd = DEPTH > 0;
  let e = null; try { e = await put(name, d, { kind: 'download', mime: m || undefined, save: viaCmd }); } catch (x) { console.warn('swout put', x); }
  if (viaCmd && e && e.path) { if (typeof say === 'function') say(T('결과 파일: ', 'Result file: ') + e.path); return; }
  if (e && !e.path) e.path = (window.SWCode && SWCode.canSave && SWCode.canSave()) ? undefined : T('브라우저 내려받기 폴더(Downloads) / ', 'browser Downloads folder / ') + e.name;
  return dl0(name, m, d);
};

/* ── 글 명령 result ── */
const aiSafe = s => String(s).replace(/=/g, ':');
const summary = () => ({ fem: LAST || undefined, files: list(), where: SINK ? (window.SWCode && SWCode.outDir ? SWCode.outDir() : 'folder') : T('보관함(메모리) — result read <이름> 으로 읽기', 'in memory — read with result read <name>') });
if (SW.defCommand) SW.defCommand('result', '결과', '[fem] | list | read <이름> [page:N] [size:N] | save [이름|all] | clear', ['결과 보관함(외부 AI 공통): 해석 요약·파일 목록·글 파일 읽기 — 모든 통로(터미널·.swcad·CAD.run·MCP)가 같은 명령', 'Result store (same for every AI channel): analysis summary, file list, read text files'], async o => {
  const sub = String(o.pos[0] || '').toLowerCase();
  if (!sub || sub === 'fem' || sub === 'summary') { if (sub === 'fem' && !LAST) await collectFem('result fem'); return { text: aiSafe(JSON.stringify(sub === 'fem' ? (LAST || { fem: null, note: 'no analysis result yet — run fem solve' }) : summary(), null, 1)) }; }
  if (sub === 'list' || sub === 'files' || sub === '목록') { const l = list(); return { text: l.length ? l.map(e => `${e.name}  ${e.size || 0} B  ${e.kind}${e.path ? '  → ' + e.path : ''}${e.text ? '' : '  (binary)'}`).join('\n') : T('보관함이 비었습니다 (해석을 풀거나 저장하면 들어옵니다)', 'The result store is empty (solve or save something)') }; }
  if (sub === 'read' || sub === 'get' || sub === '읽기') { const r = read(o.pos[1], o.kv.page || o.pos[2], o.kv.size); return { text: `# ${r.name} — page ${r.page}/${r.pages}\n${r.text}` }; }
  if (sub === 'save' || sub === '저장') { const w = String(o.pos[1] || 'all').toLowerCase(); const es = w === 'all' ? OUT.slice() : [find(w)].filter(Boolean); if (!es.length) throw new Error(T('저장할 것이 없습니다', 'nothing to save'));
    const done = []; for (const e of es) { body(e); if (SINK) { try { e.path = await SINK(e); done.push(e.path || e.name); } catch (x) { done.push(e.name + ' ✗ ' + x.message); } } else { await dl0(e.name, e.mime, e.text != null ? new TextEncoder().encode(e.text) : e.bytes); done.push(T('내려받기 ', 'download ') + e.name); } }
    return { text: done.join('\n') }; }
  if (sub === 'clear' || sub === '비우기') { OUT.length = 0; LAST = null; return { text: T('보관함을 비웠습니다', 'Cleared') }; }
  throw new Error(T('result [fem] | list | read <이름> [page:N] | save [이름|all] | clear', 'result [fem] | list | read <name> [page:N] | save [name|all] | clear'));
}, { read: true });

window.SWOut = { text: n => { const e = find(n); if (!e) return null; body(e); return e.text; },   /* 164번 cdread: 글 전체 */ put, list, read, find, summary, collectFem, femDetail, last: () => LAST, setSink: f => { SINK = f || null; }, sink: () => !!SINK, depth: () => DEPTH, clear: () => { OUT.length = 0; LAST = null; } };
})();
