/* 외부 AI 연결(MCP) — 스타 CAD 크래프트 (V233.67, 대표님 12/16 "외부 MCP 가 붙을 수 있는 통로")
   - 대표님 PC 의 starcad-mcp(Rust, 한 번 설치)가 MCP 서버. Claude Code·Claude 데스크톱·Gemini CLI·Codex·Cursor 가 그것을 켬(VS Code 는 확장 사용, MCP 불필요 — 대표님 12/16)
   - 이 파일은 CAD 페이지 쪽: ws://127.0.0.1:47820/cad 로 붙어 도구 요청을 받아 글 명령(SW.run)·window.CAD·SWClaude 화면 도구로 실행하고 답을 보냄
   - 켜는 법: 주소 ?mcp=1 (starcad-mcp 가 처음 열 때 붙임) 또는 도구 > 외부 AI 연결(MCP) 또는 글 명령 "mcp on". 켠 것은 이 브라우저에 기억
   - 한 번에 뺄 수 있게: 이 폴더(ext/mcp) + index.html 한 줄. 안내 조각은 window.SWGuideParts
   규칙(46번): eval·동적 import 없음, 받은 글은 textContent 로만 */
(function () {
  'use strict';
  if (!window.SW || !SW.run) return;
  const PORT = 47820, URL_WS = 'ws://127.0.0.1:' + PORT + '/cad';
  const DOWNLOAD = 'https://starworks-korea.github.io/tools/starcad-mcp/';
  const KO = () => !(window.SWLang && SWLang.ko === false);
  const T = (ko, en) => (KO() ? ko : en);
  const LS = { get: k => { try { return localStorage.getItem('swmcp.' + k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('swmcp.' + k) : localStorage.setItem('swmcp.' + k, v); } catch (e) {} } };
  const VER = ((document.getElementById('ver') || {}).textContent || '').trim();
  const say = m => { try { const e = document.getElementById('msg'); if (e) e.textContent = m; } catch (e) {} };

  // 주소에 ?mcp=1 이 있으면 켜서 기억(다음부터 자동). ?mcp=0 은 끔
  try { const q = new URLSearchParams(location.search).get('mcp'); if (q === '1') LS.set('on', '1'); else if (q === '0') LS.set('on', null); } catch (e) {}
  const isOn = () => LS.get('on') === '1';
  // claude.ai 아티팩트 안(다른 주소·iframe)에서는 PC 로 붙지 않음
  const ALLOWED = window.top === window && /^(https:\/\/starworks-korea\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(location.origin);

  // ------------------------------------------------------------------ 도구 실행
  const ex = (n, i) => (window.SWClaude && SWClaude.exec) ? SWClaude.exec(n, i || {}) : Promise.reject(new Error('screen tools are not loaded'));
  const asText = r => (r && typeof r === 'object') ? (r.text || '') : String(r == null ? '' : r);
  const state = async () => { try { return asText(await ex('cad_state')); } catch (e) { return ''; } };
  async function help(topic) {
    if (!window.CAD || !CAD.help) return 'help is not loaded yet';
    let out = '', k = 1;
    for (; k <= 40; k++) { const p = await CAD.help(topic || '', k); out += p.replace(/\n\[[^\]]*page \d+\/\d+[^\]]*\]$/, ''); if (!/page \d+\/\d+ — next/.test(p)) break; }
    if (!topic) out += '\n\n(MCP) More: cad_help topic commands | rules | fem | flow | robot | draft | asm | scan | mesh | modal | comp | code | all. Screen tools cad_look/cad_click only when no command exists.';
    return out;
  }
  async function run(cmds) {
    const text = String(cmds || '').trim();
    if (!text) throw new Error('commands is empty');
    const r = await SW.run(text, { via: 'mcp' });
    const lines = (r && r.lines) || [];
    const out = lines.map(l => (l.ok ? 'OK ' : 'ERR ') + l.line + ' -> ' + (l.msg || '') + (l.created && l.created.length ? ' [created: ' + l.created.join(', ') + ']' : ''));
    if (!out.length) out.push(((r && r.ok) ? 'OK ' : 'ERR ') + ((r && r.msg) || ''));
    try { const s = JSON.parse(await state()); out.push('workbench: ' + s.workbench + ' · tree (end): ' + JSON.stringify((s.tree || []).slice(-40))); } catch (e) {}
    return { ok: !lines.some(l => !l.ok) && !(r && r.ok === false), text: out.join('\n').slice(0, 60000) };
  }
  const MAP = { cad_look: 'look', cad_click: 'click', cad_drag: 'drag', cad_scroll: 'scroll', cad_type: 'type', cad_key: 'key', cad_menu: 'menu', cad_wait: 'wait', cad_files: 'files', cad_use_files: 'use_files' };
  async function call(tool, a) {
    a = a || {};
    if (tool === 'cad_help') return { text: await help(String(a.topic || '').trim()) };
    if (tool === 'cad_run') return run(a.commands);
    if (tool === 'cad_state') return { text: await state() };
    if (tool === 'cad_screenshot') {
      const r = await ex('look', { image: true });
      return { text: 'View screenshot attached.\nState: ' + await state(), image: r && r.image };
    }
    if (tool === 'cad_look') { const r = await ex('look', { image: a.image === true }); return { text: asText(r), image: r && r.image }; }
    if (MAP[tool]) { const r = await ex(MAP[tool], a); return { text: asText(r), image: r && r.image }; }
    throw new Error('unknown tool ' + tool);
  }

  // ------------------------------------------------------------------ 연결 (끊기면 조용히 다시)
  let ws = null, connected = false, busy = false, timer = 0, wait = 2000, calls = 0, firstMsg = true;
  const st = () => connected ? 'on' : (isOn() ? (busy ? 'busy' : 'wait') : 'off');
  function paint() {
    const e = document.getElementById('swmcp-chip'); if (!e) return;
    const s = st(); e.hidden = s === 'off';
    e.textContent = s === 'on' ? T('외부 AI 연결됨', 'External AI linked') : s === 'busy' ? T('외부 AI: 다른 탭', 'External AI: other tab') : T('외부 AI 대기', 'External AI waiting');
    e.style.background = s === 'on' ? '#16a34a' : '#94a3b8';
    e.title = s === 'on' ? T('starcad-mcp 와 연결됨 — AI 앱(Claude Code 등)이 이 CAD 를 글 명령으로 다룹니다. 누르면 설정', 'Linked to starcad-mcp. Click for settings')
      : T('starcad-mcp(내 PC)를 기다리는 중 — AI 앱이 켜지면 저절로 붙습니다. 누르면 설정', 'Waiting for starcad-mcp on this PC. Click for settings');
  }
  function schedule() { clearTimeout(timer); if (!isOn()) return; timer = setTimeout(connect, wait); wait = Math.min(wait * 1.5, busy ? 15000 : 10000); }
  // 엔진이 켜지고, 처음 방문 때 한 번 다시 읽는 일(web_homepage/swapp.js)이 끝난 뒤에 붙는다. 먼저 붙으면 AI 의 첫 명령이 새로 고침에 끊긴다
  let settled = false, settling = null;
  const settle = () => (settling = settling || (async () => {
    const until = async (ok, ms) => { for (const t = Date.now(); !ok() && Date.now() - t < ms;) await new Promise(r => setTimeout(r, 200)); };
    const sw = navigator.serviceWorker;
    if (window.SWApp && sw && !sw.controller && !window.crossOriginIsolated) {
      const reg = await Promise.race([SWApp.ready, new Promise(r => setTimeout(r, 12000))]);
      if (reg) await until(() => sw.controller, 10000);
      if (sw.controller) await new Promise(r => setTimeout(r, 1500));
    }
    await until(() => !window.SWWEB || SWWEB.ready || SWWEB.dead, 90000);
    settled = true; connect();
  })());
  function connect() {
    clearTimeout(timer);
    if (!isOn() || !ALLOWED || ws) return;
    if (!settled) { settle(); return; }
    let s; try { s = new WebSocket(URL_WS); } catch (e) { schedule(); return; }
    ws = s;
    s.onopen = () => { connected = true; busy = false; wait = 2000; s.send(JSON.stringify({ hello: 'starcad-page', ver: VER, url: location.href.split('?')[0], lang: KO() ? 'ko' : 'en' })); paint();
      if (firstMsg) { firstMsg = false; say(T('외부 AI(MCP) 연결됨 — AI 앱에서 하실 일을 말씀하세요', 'External AI (MCP) linked — tell your AI app what to do')); } };
    s.onmessage = async ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.busy) { busy = true; paint(); return; }
      if (m.id == null || !m.tool) return;
      calls++;
      let rep;
      try { const r = await call(m.tool, m.args); rep = Object.assign({ id: m.id, ok: r.ok !== false }, r); }
      catch (e) { rep = { id: m.id, ok: false, error: String((e && e.message) || e) }; }
      try { if (s.readyState === 1) s.send(JSON.stringify(rep)); } catch (e) {}
    };
    s.onclose = () => { if (ws === s) ws = null; connected = false; paint(); schedule(); };
    s.onerror = () => {};
  }
  function setOn(v) { LS.set('on', v ? '1' : null); if (v) { wait = 500; connect(); } else { clearTimeout(timer); if (ws) try { ws.close(); } catch (e) {} } paint(); }

  // 상태줄 작은 표시(켠 사람에게만 보임)
  try {
    const bar = document.getElementById('status'), ver = document.getElementById('ver');
    if (bar) { const c = document.createElement('button'); c.id = 'swmcp-chip'; c.type = 'button'; c.hidden = true;
      c.style.cssText = 'border:0;border-radius:9px;color:#fff;font:11px sans-serif;padding:1px 8px;margin:0 4px;cursor:pointer;white-space:nowrap';
      c.onclick = () => dialog(); ver && ver.parentNode === bar ? bar.insertBefore(c, ver) : bar.append(c); }
  } catch (e) {}

  // ------------------------------------------------------------------ 설정 창 (도구 > 외부 AI 연결)
  function dialog() {
    const old = document.getElementById('swmcp-dlg'); if (old) { old.remove(); return; }
    const d = document.createElement('div'); d.id = 'swmcp-dlg';
    d.style.cssText = 'position:fixed;z-index:9999;right:12px;bottom:40px;width:min(440px,94vw);background:#fff;border:1px solid #94a3b8;border-radius:8px;box-shadow:0 6px 24px #0003;padding:12px 14px;font:13px/1.5 sans-serif;color:#0f172a';
    const h = (tag, txt, css) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (css) e.style.cssText = css; d.append(e); return e; };
    h('b', T('외부 AI 연결 (MCP)', 'External AI connection (MCP)'), 'font-size:14px;display:block;margin-bottom:4px');
    h('div', T('크롬 밖 AI 앱(Claude Code·Claude 데스크톱·Gemini CLI·Codex·Cursor)이 이 크롬 CAD 를 글 명령으로 다루는 통로입니다. 크롬의 Claude 로 쓰실 때는 필요 없고, VS Code 는 star-cad-craft 확장을 쓰세요. 계산은 이 브라우저 안에서 합니다.',
      'A link for AI apps outside Chrome (Claude Code, Claude Desktop, Gemini CLI, Codex, Cursor). Not needed for Claude in Chrome; VS Code uses the star-cad-craft extension.'));
    const stl = h('div', '', 'margin:8px 0;padding:6px 8px;border-radius:6px;background:#f1f5f9');
    const upd = () => { const s = st(); stl.textContent = s === 'on' ? T('● 연결됨 — 요청 ' + calls + '건 처리', '● Linked — ' + calls + ' calls') : s === 'busy' ? T('● 다른 CAD 탭이 연결돼 있습니다(그 탭을 닫으면 이 탭이 이어받음)', '● Another CAD tab is linked') : s === 'wait' ? T('● 켜짐 — 내 PC 의 starcad-mcp 를 기다리는 중(AI 앱을 켜면 저절로 붙음)', '● On — waiting for starcad-mcp on this PC') : T('○ 꺼짐', '○ Off'); };
    upd();
    const row = h('div', null, 'display:flex;gap:8px;flex-wrap:wrap;margin:6px 0');
    const b1 = document.createElement('button'); b1.type = 'button'; b1.textContent = isOn() ? T('연결 끄기', 'Turn off') : T('연결 켜기', 'Turn on');
    b1.onclick = () => { setOn(!isOn()); b1.textContent = isOn() ? T('연결 끄기', 'Turn off') : T('연결 켜기', 'Turn on'); setTimeout(upd, 600); };
    const b2 = document.createElement('a'); b2.textContent = T('starcad-mcp 받기 (Windows)', 'Download starcad-mcp (Windows)'); b2.href = DOWNLOAD + 'starcad-mcp.exe'; b2.download = 'starcad-mcp.exe';
    const b3 = document.createElement('a'); b3.textContent = T('설치 안내', 'How to set up'); b3.href = DOWNLOAD; b3.target = '_blank'; b3.rel = 'noopener';
    [b1, b2, b3].forEach(x => { x.style.cssText = 'border:1px solid #94a3b8;border-radius:5px;padding:3px 10px;background:#fff;color:#0f172a;text-decoration:none;cursor:pointer;font:12px sans-serif'; row.append(x); });
    h('div', T('처음 한 번: ① starcad-mcp.exe 받기 → ② 두 번 눌러 실행(찾은 AI 앱에 자동 등록) → ③ AI 앱을 다시 켜고 할 일을 말씀 → ④ 크롬이 "이 기기의 앱·서비스 접근"을 물으면 [허용]. 다음부터는 AI 앱만 켜면 됩니다.',
      'Once: ① download starcad-mcp.exe → ② double-click it (registers with the AI apps it finds) → ③ restart your AI app and give it a task → ④ if Chrome asks to allow access to apps on this device, press Allow.'), 'font-size:12px;color:#334155');
    h('div', 'Claude Code: claude mcp add --scope user starcad -- "%LOCALAPPDATA%\\StarCAD\\bin\\starcad-mcp.exe"', 'font:11px monospace;background:#f8fafc;border:1px solid #e2e8f0;padding:4px 6px;margin-top:6px;user-select:all;word-break:break-all');
    if (!ALLOWED) h('div', T('이 주소(claude.ai 등)에서는 연결하지 않습니다. 홈페이지 CAD(starworks-korea.github.io)에서 켜 주세요.', 'Not available on this address; use the homepage CAD.'), 'color:#b91c1c;font-size:12px;margin-top:6px');
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.style.cssText = 'position:absolute;right:6px;top:4px;border:0;background:none;font-size:18px;cursor:pointer'; x.onclick = () => d.remove(); d.append(x);
    document.body.append(d);
    const iv = setInterval(() => { if (!d.isConnected) return clearInterval(iv); upd(); }, 1000);
  }

  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); return n === 'Tools' && Array.isArray(it) ? it.concat([{ sep: true }, { label: T('외부 AI 연결 (MCP)...', 'External AI connection (MCP)...'), en: 'External AI connection (MCP)...', fn: dialog }]) : it; };

  // 글 명령 mcp on|off|status
  if (SW.defCommand) SW.defCommand('mcp', '외부AI', 'on|off|status', ['외부 AI 앱(MCP, starcad-mcp) 연결 켜기·끄기·상태', 'External AI app link (MCP, starcad-mcp): on/off/status'], async o => {
    const k = String((o.pos && o.pos[0]) || 'status').toLowerCase();
    if (k === 'on' || k === 'off') { setOn(k === 'on'); return { text: k === 'on' ? T('외부 AI 연결을 켰습니다(내 PC 의 starcad-mcp 를 기다림)', 'External AI link on') : T('외부 AI 연결을 껐습니다', 'External AI link off') }; }
    return { text: 'mcp: ' + st() + (connected ? ' · calls ' + calls : '') };
  }, { read: true });

  // AI 안내 조각(이 폴더를 빼면 안내서에서도 빠짐)
  (window.SWGuideParts = window.SWGuideParts || []).push("### External AI link (MCP) — AI apps drive this CAD through starcad-mcp (module: mcp, owner: MCP thread)\nstarcad-mcp (Rust, on the user's PC) is an MCP server for AI apps outside the browser (Claude Code, Claude Desktop, Gemini CLI, Codex, Cursor; VS Code uses the star-cad-craft extension instead). It opens a loopback hub (127.0.0.1:47820); this CAD page joins it when the link is on. Tools: cad_help, cad_run (text commands), cad_state, cad_screenshot, cad_connection, and screen tools (cad_look, cad_click, cad_drag, cad_scroll, cad_type, cad_key, cad_menu, cad_wait, cad_files, cad_use_files). Rule 1 holds: cad_run first, screen tools only when no command exists.\nCommands: `mcp on` · `mcp off` · `mcp status`.\nVerify: after cad_run read cad_state and measurements and look at cad_screenshot; report only what you checked.\nSetup (user, once): download starcad-mcp.exe from the homepage (tools/starcad-mcp/), double-click it (registers itself), restart the AI app, allow Chrome's local-device prompt once.");

  if (isOn() && ALLOWED) setTimeout(connect, 800);
  paint();
  window.SWMcp = { on: () => setOn(true), off: () => setOn(false), status: st, dialog };
})();
