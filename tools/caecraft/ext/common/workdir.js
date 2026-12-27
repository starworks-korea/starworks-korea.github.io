/* 스타 CAD 크래프트 — 시작하면 작업 폴더부터 (12/25 대표님 "실행하면 우선 작업 폴더부터 설정하세요라는 메시지부터 띄우고 시작. 안 그러면 자동화하기가 어렵다. 프로그램의 기본값으로 항상")
   · 엔진이 준비되면 맨 먼저 "작업 폴더부터 정하세요" 창. 정밀도 창(bridge.js)은 이 창이 끝난 뒤(SWWorkDir.gate)에 뜬다.
   · 고른 폴더 = 코드 모델링 폴더(swcode.js connect). 그래서 .swcad 저장 → 바로 실행, 명령 결과 → <이름>_results/, AI 안내서(CLAUDE.md·AGENTS.md·GEMINI.md·SWCAD_GUIDE.md) → 그 폴더.
   · 지난번 폴더는 IndexedDB(swcode/dir)에 기억 → 다음에 켜면 "지난번 폴더로 시작" 한 번 누르면 됨(브라우저가 폴더 허락은 사용자가 한 번 눌러야 줌).
   · VS Code 확장 안: 열린 폴더가 작업 폴더라 창 없이 지나감. 폴더 연결이 안 되는 브라우저(사파리·파이어폭스·휴대폰·아티팩트 틀): 안내만 하고 내려받기 폴더로.
   · 글 명령 workdir(작업폴더): 상태 / pick / reconnect / off. Tools 맨 위 "작업 폴더...".
   규칙(46번): eval·동적 import 없음. 자동 시험 브라우저(navigator.webdriver)에서는 ?swtest=workdir 일 때만 창을 띄움. */
(() => {
'use strict';
if (!window.SW) return;
const en = () => !!(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (en() ? e : k);
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EMB = (() => { try { return window.parent !== window && /[?&]source=vscode\b/.test(location.search); } catch (e) { return false; } })();
const canFS = (() => { try { return typeof window.showDirectoryPicker === 'function' && window.self === window.top; } catch (e) { return false; } })();
const TEST = /[?&]swtest=workdir\b/.test(location.search);
const CANOPFS = !!(navigator.storage && typeof navigator.storage.getDirectory === 'function');
const QS = new URLSearchParams(location.search);   // 외부 AI 가 주소로 시작 설정: ?workdir=browser|last|none  &precision=fast|0.1|0.01  &kernel=mesh|brep
const idb = (mode, fn) => new Promise((ok, no) => { const r = indexedDB.open('swcode', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onerror = () => no(r.error);
  r.onsuccess = () => { try { const tx = r.result.transaction('h', mode); const q = fn(tx.objectStore('h')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); } catch (e) { no(e); } }; });

const W = { mode: EMB ? 'vscode' : canFS ? 'none' : 'unsupported', name: '', remembered: '', at: '' };
let done; const gate = new Promise(r => { done = r; });
let finished = false; const finish = () => { if (!finished) { finished = true; done(W.mode); } };

const state = () => {
  const c = window.SWCode && SWCode.state ? SWCode.state() : {};
  if (!EMB && (canFS || W.mode === 'browser')) { W.name = c.folder || ''; if (W.name) { if (W.mode !== 'browser') W.mode = 'folder'; } else if (W.mode === 'folder' || W.mode === 'browser') W.mode = canFS ? 'none' : 'unsupported'; }
  return { mode: W.mode, folder: W.mode === 'vscode' ? T('VS Code 에서 연 폴더', 'the folder opened in VS Code') : W.name || null, remembered: W.remembered || null,
    results: W.mode === 'vscode' || W.name ? (window.SWCode && SWCode.outDir ? SWCode.outDir() : 'model_results') + '/' : null,
    canPick: canFS && !EMB, canBrowser: CANOPFS && !EMB, startWindow: !!document.querySelector('.dlg.swworkdir'), precisionWindow: !!document.querySelector('.dlg.swprec'),
    disk: W.mode === 'browser' ? T('브라우저 안 저장 공간(파인더·탐색기에서는 안 보임) — workdir files·read·get 으로 읽고 내려받기', 'browser storage (not visible in Finder/Explorer) — use workdir files/read/get') : undefined, note: W.mode === 'unsupported' ? T('이 브라우저는 폴더 연결을 지원하지 않습니다 — 크롬·엣지·설치판에서 여세요. 파일은 내려받기 폴더로 갑니다', 'This browser cannot connect a folder — use Chrome, Edge or the installed app. Files go to the Downloads folder') : undefined };
};
const tell = m => { if (typeof window.say === 'function') say(m); };

async function useHandle(h, browser) {
  if (!h || !window.SWCode || !SWCode.connect) return false;
  const ok = await SWCode.connect(h, { noExample: true });
  if (ok) { W.mode = browser || h.__swOpfs ? 'browser' : 'folder'; W.name = h.name; W.at = new Date().toISOString(); tell(T(`작업 폴더: ${h.name} — 저장·결과·AI 안내 파일이 이 폴더로 갑니다`, `Work folder: ${h.name} — saves, results and AI guide files go here`)); }
  return ok;
}
async function pick() {
  if (!canFS || EMB) return false;
  let h; try { h = await window.showDirectoryPicker({ id: 'swcode', mode: 'readwrite' }); } catch (e) { return false; }
  return useHandle(h);
}
// 사람이 누르지 않아도 되는 폴더: 브라우저 안 저장 공간(OPFS) StarCAD — 외부 AI 자동화용. 파인더·탐색기에는 안 보이므로 workdir files·read·get 으로 꺼냄
async function opfsDir() { const r = await navigator.storage.getDirectory(); const h = await r.getDirectoryHandle('StarCAD', { create: true }); try { h.__swOpfs = true; } catch (e) {} return h; }
async function useBrowser() { if (!CANOPFS || EMB) return false; return useHandle(await opfsDir(), true); }
async function isOpfs(h) { try { const r = await navigator.storage.getDirectory(); const rel = await r.resolve(h); return Array.isArray(rel); } catch (e) { return false; } }
const closeStart = () => document.querySelectorAll('.dlg.swworkdir').forEach(x => x.remove());
async function remembered() { if (!canFS || EMB) return null; try { return (await idb('readonly', s => s.get('dir'))) || null; } catch (e) { return null; } }

/* ── 창 ── */
async function dialog(startup) {
  if (typeof win !== 'function' || typeof el !== 'function') { finish(); return; }
  const E = en(), old = await remembered(); W.remembered = old ? old.name : '';
  const cur = state();
  const d = win(E ? 'Set the work folder first' : '작업 폴더부터 정하세요', false);
  d.classList.add('swworkdir');
  const why = E ? 'Models, drawings, analysis results and the AI automation files are all saved in this folder. Choose the work folder first, then start.'
    : '모델·도면·해석 결과와 AI 자동화 파일이 모두 이 폴더에 저장됩니다. 먼저 작업 폴더를 정한 뒤 시작합니다.';
  const how = E ? 'In this folder: saving a <code>.swcad</code> runs it at once, command results go to <code>&lt;name&gt;_results/</code>, and AI tools (Claude Code, Codex, Gemini) read the guide in <code>CLAUDE.md</code> · <code>AGENTS.md</code> · <code>GEMINI.md</code>.'
    : '이 폴더에서: <code>.swcad</code> 를 저장하면 바로 실행되고, 명령 결과는 <code>&lt;이름&gt;_results/</code> 에, AI 도구(Claude Code·Codex·Gemini)는 <code>CLAUDE.md</code>·<code>AGENTS.md</code>·<code>GEMINI.md</code> 안내를 스스로 읽습니다.';
  const later = E ? 'Change later in Tools > Work Folder... or with the command <code>workdir pick</code>.' : '나중에 Tools > 작업 폴더... 또는 글 명령 <code>workdir pick</code> 으로 바꿀 수 있습니다.';
  let html = `<div style="font-size:14px;font-weight:700;margin-bottom:4px">📁 ${E ? 'Set the work folder first' : '작업 폴더부터 설정하세요'}</div>
    <small style="display:block;white-space:normal;margin-bottom:6px">${why}</small>`;
  if (cur.mode === 'unsupported') html += `<small style="display:block;white-space:normal;color:var(--cancel,#c33);margin:6px 0">${E ? 'This browser (Safari, Firefox, phones, the artifact frame) cannot connect a folder. Open the CAD in Chrome or Edge, or in the installed app, to use a work folder. For now files go to the browser Downloads folder.' : '이 브라우저(사파리·파이어폭스·휴대폰·아티팩트 틀)는 폴더 연결을 지원하지 않습니다. 작업 폴더를 쓰려면 크롬·엣지 또는 설치판에서 여세요. 지금은 파일이 브라우저 내려받기 폴더로 갑니다.'}</small>`;
  else if (cur.mode === 'browser') html += `<div style="margin:6px 0">${E ? 'Now:' : '지금:'} <b>${E ? 'browser storage' : '브라우저 안 저장 공간'} / ${escH(cur.folder || 'StarCAD')}</b> <span style="color:var(--ok)">${E ? '(connected)' : '(연결됨)'}</span></div>`;
  else if (cur.mode === 'folder') html += `<div style="margin:6px 0">${E ? 'Now:' : '지금:'} <b>${escH(cur.folder)}</b> <span style="color:var(--ok)">${E ? '(connected)' : '(연결됨)'}</span></div>`;
  else if (old) html += `<div style="margin:6px 0">${E ? 'Last time:' : '지난번 폴더:'} <b>${escH(old.name)}</b></div>`;
  html += `<small style="display:block;white-space:normal;color:var(--ink-2);margin-top:6px">${how}</small><small style="display:block;white-space:normal;color:var(--ink-2);margin-top:4px">${E ? 'External AI, no clicks: <code>workdir last</code> (last folder, if the browser still allows it) · <code>workdir browser</code> (browser storage) · <code>workdir none</code> · then <code>precision fast|0.1|0.01</code>.' : '외부 AI 는 누르지 않고 글 명령으로: <code>workdir last</code>(지난 폴더, 브라우저 허락이 살아 있을 때) · <code>workdir browser</code>(브라우저 안 저장 공간) · <code>workdir none</code> · 이어서 <code>precision fast|0.1|0.01</code>.'}</small><small style="display:block;white-space:normal;color:var(--ink-2);margin-top:4px">${later}</small>
    <small class="wd-msg" style="display:block;white-space:normal;color:var(--cancel,#c33);margin-top:6px" hidden></small>`;
  const body = el('div', 'db', html), bt = el('div', 'bt');
  const msg = m => { const x = body.querySelector('.wd-msg'); x.textContent = m; x.hidden = !m; };
  const close = () => { d.remove(); finish(); };
  const b = (txt, color, fn) => { const k = el('button', '', `<i style="background:var(--${color})"></i>${txt}`); k.onclick = fn; bt.append(k); return k; };
  let first = null;
  if (cur.mode === 'unsupported') first = b(E ? 'Start without a folder' : '이대로 시작', 'ok', close);
  else {
    if (cur.mode === 'folder' || cur.mode === 'browser') first = b(E ? 'Continue with this folder' : '이 폴더로 계속', 'ok', close);
    else if (old) first = b(E ? `Start with "${escH(old.name)}"` : `"${escH(old.name)}" 로 시작`, 'ok', async () => { msg(''); if (await useHandle(old)) close(); else msg(E ? 'The browser did not allow the folder. Press again and choose Allow, or pick another folder.' : '브라우저가 폴더를 허락하지 않았습니다. 다시 눌러 "허용"을 고르시거나 다른 폴더를 고르세요.'); });
    const p = b(cur.mode === 'folder' || old ? (E ? 'Choose another folder...' : '다른 폴더 고르기...') : (E ? 'Choose work folder...' : '작업 폴더 고르기...'), 'ok', async () => { msg(''); if (await pick()) close(); });
    if (!first) first = p;
    b(E ? 'Start without a folder' : '폴더 없이 시작', 'cancel', () => { if (W.mode !== 'folder') tell(T('작업 폴더 없이 시작 — 파일은 내려받기 폴더로 갑니다 (Tools > 작업 폴더... 에서 정할 수 있음)', 'Started without a work folder — files go to Downloads (set one in Tools > Work Folder...)')); close(); });
  }
  const x = d.querySelector('.dt button'); if (x) x.onclick = close;
  d.append(body, bt);
  d.addEventListener('keydown', e => { if (e.key === 'Enter' && first && e.target.tagName !== 'BUTTON') { e.preventDefault(); first.click(); } else if (e.key === 'Escape') { e.preventDefault(); close(); } });
  setTimeout(() => { try { first && first.focus(); } catch (e) {} }, 50);
  // 다른 창(win)이 이 창을 닫아 버리면 그때도 다음 순서로
  const mo = new MutationObserver(() => { if (!d.isConnected) { mo.disconnect(); finish(); } }); if (d.parentNode) mo.observe(d.parentNode, { childList: true });
}

/* ── 시작 ── */
(async () => {
  if (EMB) { finish(); return; }                                    // VS Code: 열린 폴더 = 작업 폴더
  if (navigator.webdriver && !TEST) { finish(); return; }           // 자동 시험 브라우저는 예전처럼
  for (let k = 0; k < 1200 && !(window.SWWEB ? SWWEB.ready : true); k++) await sleep(100);
  let sw = false; try { sw = sessionStorage.getItem('swcad.kswitch') === '1'; } catch (e) {}   // 커널 바꾸며 다시 연 창: 기억한 폴더 허락이 살아 있으면 조용히 잇고 끝
  const old = await remembered();
  const oldOpfs = old ? await isOpfs(old) : false;
  if (old && (canFS || oldOpfs)) { try { if (await old.queryPermission({ mode: 'readwrite' }) === 'granted') await useHandle(old, oldOpfs); } catch (e) {} }
  // 주소로 정한 시작 설정(외부 AI): 창 없이 끝냄
  const qp = (QS.get('precision') || '').toLowerCase(), qk = (QS.get('kernel') || '').toLowerCase();
  if (qp || qk) { try { setPrec({ tol: qp ? precTol(qp) : undefined, kernel: /^(mesh|brep)$/.test(qk) ? qk : undefined }); } catch (e) { console.warn('precision 주소값', e); } }
  const qw = (QS.get('workdir') || '').toLowerCase();
  if (qw === 'browser' || qw === 'opfs') { if (await useBrowser()) { finish(); return; } }
  else if (qw === 'none' || qw === 'skip') { finish(); return; }
  else if (qw === 'last' && W.mode !== 'none' && W.mode !== 'unsupported') { finish(); return; }
  if (sw && (W.mode === 'folder' || W.mode === 'browser')) { finish(); return; }
  dialog(true);
})();

/* ── 메뉴: Tools 맨 위 ── */
const mi0 = window.menuItems;
if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); if (n !== 'Tools' || !Array.isArray(it)) return it;
  return [{ label: T('작업 폴더...', 'Work Folder...'), en: 'Work Folder...', fn: () => dialog(false) }, { sep: true }].concat(it); };

/* ── 글 명령 ── (12/25 대표님 "작업 폴더·모델링 기준도 그냥 자동으로 커맨드로 다 돼야지") */
const precTol = v => { const x = String(v).toLowerCase(); if (/^(fast|빠르게|0|off)$/.test(x)) return 0; const n = parseFloat(x); if (n === 0.1 || n === 0.01) return n; if (/print|3d/.test(x)) return 0.1; if (/mold|mould|사출|금형/.test(x)) return 0.01; throw new Error(T('precision: fast | 0.1 | 0.01 (메쉬 커널 한계 0.01 mm)', 'precision: fast | 0.1 | 0.01 (mesh kernel limit 0.01 mm)')); };
function setPrec(o) { if (!window.SWPrecision || !SWPrecision.set) throw new Error('SWPrecision'); return SWPrecision.set(o); }
const precState = () => { const v = (window.SWPrecision && SWPrecision.get && SWPrecision.get()) || { tol: 0, mult: 1, ask: true }; return { tol: +v.tol || 0, label: ({ 0: 'fast', 0.1: '3D printing 0.1 mm', 0.01: 'injection mould 0.01 mm' })[+v.tol || 0], mult: +v.mult || 1, askAtStart: v.ask !== false, kernel: (window.SWWEB && SWWEB.kernel) || (window.SWPrecision && SWPrecision.kernel ? SWPrecision.kernel() : 'mesh'), window: !!document.querySelector('.dlg.swprec') }; };
const J = x => ({ text: JSON.stringify(x, null, 1).replace(/=/g, ':') });
async function dirOf(path) { const c = window.SWCode && SWCode.state ? SWCode.state() : {}; if (!c.folder) throw new Error(T('작업 폴더가 없습니다 — workdir browser 또는 workdir last', 'No work folder — workdir browser or workdir last'));
  const h = await remembered(); let d = h; const parts = String(path || '').split(/[\\/]+/).filter(Boolean); const name = parts.pop();
  for (const q of parts) d = await d.getDirectoryHandle(q); return { d, name }; }
if (SW.defCommand) SW.defCommand('workdir', '작업폴더', '[last | browser | pick | none | off | files [하위폴더] | read <경로> [page:N] | get <경로>]', ['작업 폴더(시작할 때 맨 먼저): 상태 JSON / last = 지난 폴더(브라우저 허락이 살아 있으면 누르지 않고) / browser = 브라우저 안 저장 공간(누르지 않고, 외부 AI 자동화용) / pick = 디스크 폴더 고르기(사람이 누름) / none = 폴더 없이 / files·read·get = 폴더 안 파일 보기·읽기·내려받기. 시작 창이 떠 있으면 닫음', 'Work folder (first at startup): state JSON / last (no click if the browser still allows it) / browser (browser storage, no click, for AI automation) / pick (a person clicks) / none / files·read·get. Closes the start window'], async o => {
  const sub = String((o.pos && o.pos[0]) || '').toLowerCase();
  const js = () => J(state());
  if (!sub || sub === 'state' || sub === '상태') return js();
  if (EMB) return { text: T('VS Code 확장 안에서는 VS Code 에서 연 폴더가 작업 폴더입니다', 'Inside the VS Code extension the folder opened in VS Code is the work folder') };
  if (sub === 'none' || sub === 'skip' || sub === '없이') { closeStart(); return js(); }
  if (sub === 'browser' || sub === 'opfs' || sub === '브라우저') { if (!(await useBrowser())) throw new Error(T('이 브라우저는 안 저장 공간을 쓸 수 없습니다', 'This browser has no storage folder')); closeStart(); return js(); }
  if (sub === 'files' || sub === 'ls' || sub === '목록') { const c = window.SWCode && SWCode.state ? SWCode.state() : {}; if (!c.folder) throw new Error(T('작업 폴더가 없습니다', 'No work folder'));
    let d = await remembered(); for (const q of String(o.pos[1] || '').split(/[\\/]+/).filter(Boolean)) d = await d.getDirectoryHandle(q);
    const out = []; for await (const [n, h] of d.entries()) { if (h.kind === 'file') { const f = await h.getFile(); out.push(`${n}  ${f.size} B  ${new Date(f.lastModified).toISOString()}`); } else out.push(n + '/'); }
    return { text: out.sort().join('\n') || T('(비었음)', '(empty)') }; }
  if (sub === 'read' || sub === '읽기') { const { d, name } = await dirOf(o.pos[1]); const t = await (await (await d.getFileHandle(name)).getFile()).text();
    const sz = Math.max(200, Math.min(20000, +o.kv.size || 3000)), pg = Math.max(1, +o.kv.page || +o.pos[2] || 1), n0 = Math.ceil(t.length / sz) || 1; return { text: `# ${o.pos[1]} — page ${pg}/${n0}\n` + t.slice((pg - 1) * sz, pg * sz) }; }
  if (sub === 'get' || sub === '받기') { const { d, name } = await dirOf(o.pos[1]); const f = await (await d.getFileHandle(name)).getFile(); await SW.download(name, f.type || 'application/octet-stream', new Uint8Array(await f.arrayBuffer())); return { text: T('내려받기: ', 'Downloaded: ') + name }; }
  if (sub === 'off' || sub === '끊기') { if (window.SWCode && SWCode.stop) SWCode.stop(); W.mode = canFS ? 'none' : 'unsupported'; W.name = ''; return js(); }
  if (!canFS && !CANOPFS) throw new Error(state().note);
  const needGesture = () => !(navigator.userActivation && navigator.userActivation.isActive);
  if (sub === 'pick' || sub === '고르기') { if (!canFS) throw new Error(state().note + T(' — workdir browser 는 됩니다', ' — workdir browser works'));
    if (needGesture()) { if (!document.querySelector('.dlg.swworkdir')) dialog(false); return J(Object.assign(state(), { needsClick: true, msg: T('디스크 폴더는 브라우저 규칙상 사람이 눌러야 고를 수 있습니다 — 작업 폴더 창을 띄웠습니다. 누르지 않고 하려면 workdir last(지난 폴더) 또는 workdir browser', 'A disk folder can only be chosen by a person (browser rule) — the work folder window is open. Without a click: workdir last or workdir browser') })); }
    if (!(await pick())) { if (!document.querySelector('.dlg.swworkdir')) dialog(false); return J(Object.assign(state(), { needsClick: true, msg: T('폴더를 고르지 못했습니다(브라우저가 사람의 클릭을 요구하거나 취소됨) — 작업 폴더 창에서 눌러 주세요. 누르지 않고 하려면 workdir last 또는 workdir browser', 'No folder chosen (the browser needs a person\'s click, or it was cancelled) — press the button in the work folder window. Without a click: workdir last or workdir browser') })); }
    closeStart(); return js(); }
  if (sub === 'last' || sub === 'reconnect' || sub === '지난' || sub === '다시') { const h = await remembered(); if (!h) throw new Error(T('기억한 폴더가 없습니다 — workdir browser 또는 workdir pick', 'No remembered folder — workdir browser or workdir pick'));
    const op = await isOpfs(h); let g = 'prompt'; try { g = await h.queryPermission({ mode: 'readwrite' }); } catch (e) {}
    if (g !== 'granted' && needGesture()) { if (!document.querySelector('.dlg.swworkdir')) dialog(false); return J(Object.assign(state(), { needsClick: true, msg: T(`브라우저가 "${h.name}" 폴더 허락을 다시 물어야 합니다 — 사람이 창에서 "${h.name} 로 시작"을 한 번 누르면 됩니다(크롬이 "방문할 때마다 허용"을 물으면 그것을 고르면 다음부터는 누르지 않아도 됨). 지금 누르지 않고 하려면 workdir browser`, `The browser must ask again for "${h.name}" — a person presses "Start with ${h.name}" once (choose "Allow on every visit" if Chrome offers it, then no click is needed next time). Without a click now: workdir browser`) })); }
    if (!(await useHandle(h, op))) throw new Error(T('브라우저가 폴더를 허락하지 않았습니다', 'The browser did not allow the folder')); closeStart(); return js(); }
  throw new Error('workdir [last | browser | pick | none | off | files | read | get]');
}, { read: true });

if (SW.defCommand) SW.defCommand('precision', '정밀도', '[fast | 0.1 | 0.01] [mult:N] [kernel:mesh|brep] [ask:on|off]', ['모델링 기준(시작 때 정밀도 창과 같음): 값 없이 = 상태 JSON / fast(빠르게) · 0.1(3D 프린터) · 0.01(사출 금형, 메쉬 한계) / mult = 원 나누기 배수 / kernel 을 바꾸면 페이지를 다시 엶 / ask:off = 시작 때 창 안 띄움. 열린 정밀도 창은 닫음', 'Modeling standard (same as the startup Precision window): no value = state JSON / fast · 0.1 (3D printing) · 0.01 (mould, mesh limit) / mult / kernel (reopens the page) / ask:off. Closes the Precision window'], o => {
  const a = String((o.pos && o.pos[0]) || '').toLowerCase(), kv = o.kv || {};
  if (!a && kv.tol == null && kv.mult == null && kv.kernel == null && kv.ask == null) { const st = precState(); if (st.window) setPrec({}); return J(Object.assign(precState(), st.window ? { closedWindow: true } : {})); }
  const k = kv.kernel != null ? String(kv.kernel).toLowerCase() : (/^(mesh|brep)$/.test(a) ? a : null);
  if (k && !/^(mesh|brep)$/.test(k)) throw new Error('kernel: mesh | brep');
  const tol = kv.tol != null ? precTol(kv.tol) : (a && !/^(mesh|brep)$/.test(a) ? precTol(a) : undefined);
  const ask = kv.ask == null ? undefined : !/^(off|no|false|0|끔)$/i.test(String(kv.ask));
  const r = setPrec({ tol, mult: kv.mult != null ? +kv.mult : undefined, kernel: k || undefined, ask, force: true });
  return J(Object.assign(precState(), r.reload ? { reload: true, msg: T('커널을 바꿔 페이지를 다시 엽니다 — 약 3초 뒤 다시 명령하세요', 'Kernel changed, the page reopens — send commands again in ~3 s') } : {}));
}, { read: true });

window.SWWorkDir = { gate, state, dialog: () => dialog(false), pick, browser: useBrowser, done: () => finished };
})();
