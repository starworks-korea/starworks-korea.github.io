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
const idb = (mode, fn) => new Promise((ok, no) => { const r = indexedDB.open('swcode', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onerror = () => no(r.error);
  r.onsuccess = () => { try { const tx = r.result.transaction('h', mode); const q = fn(tx.objectStore('h')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); } catch (e) { no(e); } }; });

const W = { mode: EMB ? 'vscode' : canFS ? 'none' : 'unsupported', name: '', remembered: '', at: '' };
let done; const gate = new Promise(r => { done = r; });
let finished = false; const finish = () => { if (!finished) { finished = true; done(W.mode); } };

const state = () => {
  const c = window.SWCode && SWCode.state ? SWCode.state() : {};
  if (!EMB && canFS) { W.name = c.folder || ''; if (W.name) W.mode = 'folder'; else if (W.mode === 'folder') W.mode = 'none'; }
  return { mode: W.mode, folder: W.mode === 'vscode' ? T('VS Code 에서 연 폴더', 'the folder opened in VS Code') : W.name || null, remembered: W.remembered || null,
    results: W.mode === 'vscode' || W.name ? (window.SWCode && SWCode.outDir ? SWCode.outDir() : 'model_results') + '/' : null,
    canPick: canFS && !EMB, note: W.mode === 'unsupported' ? T('이 브라우저는 폴더 연결을 지원하지 않습니다 — 크롬·엣지·설치판에서 여세요. 파일은 내려받기 폴더로 갑니다', 'This browser cannot connect a folder — use Chrome, Edge or the installed app. Files go to the Downloads folder') : undefined };
};
const tell = m => { if (typeof window.say === 'function') say(m); };

async function useHandle(h) {
  if (!h || !window.SWCode || !SWCode.connect) return false;
  const ok = await SWCode.connect(h, { noExample: true });
  if (ok) { W.mode = 'folder'; W.name = h.name; W.at = new Date().toISOString(); tell(T(`작업 폴더: ${h.name} — 저장·결과·AI 안내 파일이 이 폴더로 갑니다`, `Work folder: ${h.name} — saves, results and AI guide files go here`)); }
  return ok;
}
async function pick() {
  if (!canFS || EMB) return false;
  let h; try { h = await window.showDirectoryPicker({ id: 'swcode', mode: 'readwrite' }); } catch (e) { return false; }
  return useHandle(h);
}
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
  else if (cur.mode === 'folder') html += `<div style="margin:6px 0">${E ? 'Now:' : '지금:'} <b>${escH(cur.folder)}</b> <span style="color:var(--ok)">${E ? '(connected)' : '(연결됨)'}</span></div>`;
  else if (old) html += `<div style="margin:6px 0">${E ? 'Last time:' : '지난번 폴더:'} <b>${escH(old.name)}</b></div>`;
  html += `<small style="display:block;white-space:normal;color:var(--ink-2);margin-top:6px">${how}</small><small style="display:block;white-space:normal;color:var(--ink-2);margin-top:4px">${later}</small>
    <small class="wd-msg" style="display:block;white-space:normal;color:var(--cancel,#c33);margin-top:6px" hidden></small>`;
  const body = el('div', 'db', html), bt = el('div', 'bt');
  const msg = m => { const x = body.querySelector('.wd-msg'); x.textContent = m; x.hidden = !m; };
  const close = () => { d.remove(); finish(); };
  const b = (txt, color, fn) => { const k = el('button', '', `<i style="background:var(--${color})"></i>${txt}`); k.onclick = fn; bt.append(k); return k; };
  let first = null;
  if (cur.mode === 'unsupported') first = b(E ? 'Start without a folder' : '이대로 시작', 'ok', close);
  else {
    if (cur.mode === 'folder') first = b(E ? 'Continue with this folder' : '이 폴더로 계속', 'ok', close);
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
  if (old && canFS) { try { if (await old.queryPermission({ mode: 'readwrite' }) === 'granted') await useHandle(old); } catch (e) {} }
  if (sw && W.mode === 'folder') { finish(); return; }
  dialog(true);
})();

/* ── 메뉴: Tools 맨 위 ── */
const mi0 = window.menuItems;
if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); if (n !== 'Tools' || !Array.isArray(it)) return it;
  return [{ label: T('작업 폴더...', 'Work Folder...'), en: 'Work Folder...', fn: () => dialog(false) }, { sep: true }].concat(it); };

/* ── 글 명령 ── */
if (SW.defCommand) SW.defCommand('workdir', '작업폴더', '[pick | reconnect | off]', ['작업 폴더(시작할 때 맨 먼저 정함): 상태 JSON / pick = 폴더 고르기 / reconnect = 지난번 폴더 다시 잇기 / off = 끊기. pick·reconnect 는 사람이 누르거나 Enter 를 친 뒤에만 브라우저가 허락', 'Work folder (set first at startup): state JSON / pick / reconnect (last folder) / off. pick and reconnect need a user click or Enter (browser rule)'], async o => {
  const sub = String((o.pos && o.pos[0]) || '').toLowerCase();
  const js = () => ({ text: JSON.stringify(state(), null, 1).replace(/=/g, ':') });
  if (!sub || sub === 'state' || sub === '상태') return js();
  if (EMB) return { text: T('VS Code 확장 안에서는 VS Code 에서 연 폴더가 작업 폴더입니다', 'Inside the VS Code extension the folder opened in VS Code is the work folder') };
  if (!canFS) throw new Error(state().note);
  const needGesture = () => !(navigator.userActivation && navigator.userActivation.isActive);
  if (sub === 'pick' || sub === '고르기') { if (needGesture()) { dialog(false); return { text: T('작업 폴더 창을 띄웠습니다 — 사람이 눌러서 골라야 합니다(브라우저 규칙)', 'Opened the work folder window — a person must click to choose (browser rule)') }; }
    if (!(await pick())) throw new Error(T('폴더를 고르지 않았습니다', 'No folder chosen')); return js(); }
  if (sub === 'reconnect' || sub === '다시') { const h = await remembered(); if (!h) throw new Error(T('기억한 폴더가 없습니다 — workdir pick', 'No remembered folder — workdir pick'));
    let g = 'prompt'; try { g = await h.queryPermission({ mode: 'readwrite' }); } catch (e) {}
    if (g !== 'granted' && needGesture()) { dialog(false); return { text: T('작업 폴더 창을 띄웠습니다 — "지난번 폴더로 시작"을 눌러 주세요', 'Opened the work folder window — press "Start with" the last folder') }; }
    if (!(await useHandle(h))) throw new Error(T('브라우저가 폴더를 허락하지 않았습니다', 'The browser did not allow the folder')); return js(); }
  if (sub === 'off' || sub === '끊기') { if (window.SWCode && SWCode.stop) SWCode.stop(); W.mode = 'none'; W.name = ''; return js(); }
  throw new Error('workdir [pick | reconnect | off]');
}, { read: true });

window.SWWorkDir = { gate, state, dialog: () => dialog(false), pick, done: () => finished };
})();
