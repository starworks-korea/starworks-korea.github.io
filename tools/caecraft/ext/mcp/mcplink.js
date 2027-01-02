/* 외부 AI 연결(MCP) — 스타 CAD 크래프트 (V233.67, 대표님 12/16 "외부 MCP 가 붙을 수 있는 통로")
   - V233.154(대표님 12/27 "두 가지 다른 스레드가 올 때 헷갈리지 않고 구분"): 창마다 번호표(win)와 작업 이름(task). 탭 제목·상태줄에 작업 이름, 여러 창이 함께 붙음(starcad-mcp 0.4.0 부터, 옛 판이면 지금처럼 하나)
   - V233.151(대표님 12/27 "덮어서 설치해도 되나?"): 받기 창에 새 판으로 바꾸는 순서, 연결된 starcad-mcp 판(허브 hello.version)이 공개판(tools/starcad-mcp/version.txt)보다 옛 것이면 알림
   - V233.156(대표님 12/27 "이쪽 디자인 더 줄일 수 있겠다"): 상태줄 단추 하나(색 점 + MCP), 누르면 켜기·끄기·받기 창
   - V233.150(대표님 12/27 "아래쪽에 mcp on 버튼, mcp 다운받기"): 상태줄에 [MCP 켜기]·[MCP 받기] 늘 보임, 받기 창에 Claude 데스크톱·윈도우·맥 설치 순서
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
  // ---- 창 번호표: 새로 고쳐도 같은 창이면 같은 번호(sessionStorage). cad_window new 가 연 창은 주소에 win·task·own 이 있음
  const SS = { get: k => { try { return sessionStorage.getItem('swmcp.' + k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? sessionStorage.setItem('swmcp.' + k, v) : sessionStorage.removeItem('swmcp.' + k); } catch (e) {} } };
  const newWin = () => { const A = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(5)); return 'w-' + [...b].map(x => A[x % A.length]).join(''); };
  try { const q = new URLSearchParams(location.search), w = q.get('win'); if (w && /^[A-Za-z0-9-]{3,24}$/.test(w) && SS.get('win') !== w) { SS.set('win', w); SS.set('task', (q.get('task') || '').slice(0, 40)); SS.set('own', q.get('own') === '1' ? '1' : ''); } } catch (e) {}
  if (!SS.get('win')) SS.set('win', newWin());
  const title0 = document.title;
  function setTask(t) { SS.set('task', String(t || '').slice(0, 40)); mark(); }
  function mark() { const t = SS.get('task'); document.title = t ? '[' + t + '] ' + title0 : title0; paint(); }
  // claude.ai 아티팩트 안(다른 주소·iframe)에서는 PC 로 붙지 않음
  const ALLOWED = window.top === window && /^(https:\/\/starworks-korea\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(location.origin);

  // ------------------------------------------------------------------ 도구 실행
  const ex = (n, i) => (window.SWClaude && SWClaude.exec) ? SWClaude.exec(n, i || {}) : Promise.reject(new Error('screen tools are not loaded'));
  const asText = r => (r && typeof r === 'object') ? (r.text || '') : String(r == null ? '' : r);
  const state = async () => { try { return asText(await ex('cad_state')); } catch (e) { return ''; } };
  async function help(topic) {
    if (/^(limits?|browser)$/i.test(String(topic || ''))) return window.SWBrowserLimits || 'limits are not loaded yet';
    if (!window.CAD || !CAD.help) return 'help is not loaded yet';
    let out = '', k = 1;
    for (; k <= 40; k++) { const p = await CAD.help(topic || '', k); out += p.replace(/\n\[[^\]]*page \d+\/\d+[^\]]*\]$/, ''); if (!/page \d+\/\d+ — next/.test(p)) break; }
    if (!topic) out += '\n\n(MCP) More: cad_help topic commands | rules | fem | flow | robot | draft | asm | scan | mesh | modal | comp | code | limits | all. Screen tools cad_look/cad_click only when no command exists.\n\n' + (window.SWBrowserLimits || '');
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
    if (tool === 'cad_claim') { setTask(a.task); say(a.task ? T('이 창은 「' + a.task + '」 작업이 씁니다', 'This window is used for: ' + a.task) : T('이 창을 쓰던 작업이 창을 놓았습니다', 'This window is free now')); return { text: 'ok' }; }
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
  // 판 비교: 허브가 붙자마자 보내는 {hello:'starcad-mcp',version} 과 홈페이지 version.txt
  let mcpVer = '', latest = '', latestP = null, oldTold = false;
  const vnum = v => String(v || '').replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0);
  const older = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  const isOld = () => !!(mcpVer && latest && older(mcpVer, latest));
  const getLatest = () => (latestP = latestP || fetch(DOWNLOAD + 'version.txt', { cache: 'no-cache' }).then(r => r.ok ? r.text() : '').then(t => { t = String(t || '').trim(); if (/^\d+\.\d+\.\d+$/.test(t)) latest = t; return latest; }).catch(() => ''));
  function checkOld() { getLatest().then(() => { paint(); if (isOld() && !oldTold) { oldTold = true; say(T('연결된 starcad-mcp 는 ' + mcpVer + ', 새 판 ' + latest + ' 이 나왔습니다 — 상태줄 [MCP]를 눌러 바꾸는 순서를 보세요', 'starcad-mcp ' + mcpVer + ' is linked; ' + latest + ' is out — click [MCP] in the status bar')); } }); }
  let dups = 0, ws = null, connected = false, busy = false, timer = 0, wait = 2000, calls = 0, firstMsg = true;
  const st = () => connected ? 'on' : (isOn() ? (busy ? 'busy' : 'wait') : 'off');
  // 상태줄 단추 하나(V233.156, 대표님 12/27 "이쪽 디자인 더 줄일 수 있겠다"): 색 점 + MCP. 꺼짐 ○ 회색, 대기 ● 회색, 연결 ● 초록, 옛 판 ● 주황 + "새 판"
  function paint() {
    const e = document.getElementById('swmcp-chip'); if (!e) return;
    const s = st(), task = SS.get('task'), old = s === 'on' && isOld();
    const dot = s === 'off' ? '○' : '●', col = s === 'on' ? (old ? '#d97706' : '#16a34a') : '#94a3b8';
    e.textContent = '';
    const d = document.createElement('span'); d.textContent = dot; d.style.cssText = 'color:' + col + ';margin-right:3px';
    const t = document.createElement('span'); t.textContent = 'MCP' + (s === 'on' && task ? ' · ' + (task.length > 14 ? task.slice(0, 13) + '…' : task) : '') + (old ? T(' 새 판', ' update') : '');
    if (old) t.style.color = '#b45309';
    e.append(d, t);
    e.title = (task ? T('이 창을 쓰는 AI 작업: ' + task + ' (' + SS.get('win') + ')\n', 'AI task in this window: ' + task + ' (' + SS.get('win') + ')\n') : '')
      + (s === 'on' ? (old ? T('외부 AI 연결됨 — starcad-mcp ' + mcpVer + ', 새 판 ' + latest + ' 이 있습니다. 누르면 바꾸는 순서', 'External AI linked — starcad-mcp ' + mcpVer + ', ' + latest + ' is out. Click for steps') : T('외부 AI 연결됨 (starcad-mcp ' + (mcpVer || '') + ') — 누르면 설정', 'External AI linked — click for settings'))
      : s === 'busy' ? T('외부 AI: 다른 CAD 탭이 연결돼 있습니다. 누르면 설정', 'External AI: another tab is linked. Click for settings')
      : s === 'wait' ? T('외부 AI 연결 켜짐 — 내 PC 의 starcad-mcp 를 기다리는 중(AI 앱을 켜면 저절로 붙습니다). 누르면 설정', 'External AI link on — waiting for starcad-mcp. Click for settings')
      : T('외부 AI 연결(MCP) 꺼짐 — 누르면 켜기·받기·설치 순서', 'External AI link (MCP) off — click to turn on or download'));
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
    let s; try { s = new WebSocket(URL_WS + '?win=' + encodeURIComponent(SS.get('win')) + '&task=' + encodeURIComponent(SS.get('task'))); } catch (e) { schedule(); return; }
    ws = s;
    s.onopen = () => { connected = true; busy = false; wait = 2000; s.send(JSON.stringify({ hello: 'starcad-page', ver: VER, url: location.href.split('?')[0], lang: KO() ? 'ko' : 'en', ua: /Edg\//.test(navigator.userAgent) ? 'edge' : 'chrome' })); paint();
      if (firstMsg) { firstMsg = false; say(T('외부 AI(MCP) 연결됨 — AI 앱에서 하실 일을 말씀하세요', 'External AI (MCP) linked — tell your AI app what to do')); } };
    s.onmessage = async ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.busy) { busy = true; paint();
        // 탭 복제: 같은 번호가 이미 붙어 있음(새로 고침 직후에도 잠깐 그럴 수 있어 세 번 기다림) → 새 번호, 작업 이름은 원래 창 것
        if (m.dup && ++dups >= 3) { dups = 0; SS.set('win', newWin()); SS.set('own', ''); setTask(''); wait = 500; }
        return; }
      if (m.hello === 'starcad-mcp') { dups = 0; mcpVer = String(m.version || ''); checkOld(); return; }
      if (m.id == null || !m.tool) return;
      calls++;
      let rep;
      try { const r = await call(m.tool, m.args); rep = Object.assign({ id: m.id, ok: r.ok !== false }, r); }
      catch (e) { rep = { id: m.id, ok: false, error: String((e && e.message) || e) }; }
      try { if (s.readyState === 1) s.send(JSON.stringify(rep)); } catch (e) {}
    };
    s.onclose = () => { if (ws === s) ws = null; connected = false; mcpVer = ''; paint(); schedule(); };
    s.onerror = () => {};
  }
  function setOn(v) { LS.set('on', v ? '1' : null); if (v) { wait = 500; connect(); } else { clearTimeout(timer); if (ws) try { ws.close(); } catch (e) {} } paint(); }

  // 상태줄 단추 하나: 누르면 켜기·끄기·받기 창
  try {
    const bar = document.getElementById('status'), ver = document.getElementById('ver');
    if (bar) {
      const c = document.createElement('button'); c.id = 'swmcp-chip'; c.type = 'button';
      c.style.cssText = 'border:1px solid #cbd5e1;border-radius:9px;background:#fff;color:#334155;font:600 11px sans-serif;padding:0 7px;margin:0 2px;cursor:pointer;white-space:nowrap;line-height:16px';
      c.onclick = () => dialog();
      const at = ver && ver.parentNode === bar ? ver : null;
      at ? bar.insertBefore(c, at) : bar.append(c);
    }
  } catch (e) {}

  // ------------------------------------------------------------------ 설정·받기 창 (상태줄 단추, 도구 > 외부 AI 연결)
  const ONE_LINE = 'curl -fsSL ' + DOWNLOAD + 'install.sh | sh';
  function dialog(force) {
    const old = document.getElementById('swmcp-dlg'); if (old) { old.remove(); if (!force) return; }
    const d = document.createElement('div'); d.id = 'swmcp-dlg';
    d.style.cssText = 'position:fixed;z-index:9999;right:12px;bottom:40px;width:min(500px,94vw);max-height:calc(100vh - 60px);overflow:auto;background:#fff;border:1px solid #94a3b8;border-radius:8px;box-shadow:0 6px 24px #0003;padding:12px 14px;font:13px/1.5 sans-serif;color:#0f172a';
    const mk = (tag, txt, css, parent) => { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (css) e.style.cssText = css; (parent || d).append(e); return e; };
    const BTN = 'border:1px solid #94a3b8;border-radius:5px;padding:3px 10px;background:#fff;color:#0f172a;text-decoration:none;cursor:pointer;font:12px sans-serif;display:inline-block';
    const BTNP = 'border:1px solid #1E3A8A;border-radius:5px;padding:4px 12px;background:#1E3A8A;color:#fff;text-decoration:none;cursor:pointer;font:600 12px sans-serif;display:inline-block';
    mk('b', T('외부 AI 연결 (MCP)', 'External AI connection (MCP)'), 'font-size:14px;display:block;margin-bottom:2px');
    mk('div', T('Claude 데스크톱·Claude Code·Codex·Gemini CLI·Cursor 가 이 크롬 CAD 를 글 명령으로 다루게 하는 통로입니다. 내 PC 에 starcad-mcp 를 한 번 깔고, 여기서 연결을 켜면 됩니다.',
      'Lets Claude Desktop, Claude Code, Codex, Gemini CLI and Cursor drive this Chrome CAD. Install starcad-mcp on this PC once, then turn the link on here.'), 'font-size:12px;color:#334155');

    // ① 연결 상태 + 켜기
    const stl = mk('div', '', 'margin:8px 0 4px;padding:6px 8px;border-radius:6px;background:#f1f5f9');
    const upd = () => { const s = st(); stl.textContent = s === 'on' ? T('● 연결됨 — 요청 ' + calls + '건 처리', '● Linked — ' + calls + ' calls') : s === 'busy' ? T('● 다른 CAD 탭이 연결돼 있습니다(그 탭을 닫으면 이 탭이 이어받음)', '● Another CAD tab is linked') : s === 'wait' ? T('● 켜짐 — 내 PC 의 starcad-mcp 를 기다리는 중(AI 앱을 켜면 저절로 붙음)', '● On — waiting for starcad-mcp on this PC') : T('○ 꺼짐 — 아래 [연결 켜기] 또는 커맨드 mcp on', '○ Off — press [Turn on] or type mcp on'); stl.style.background = s === 'on' ? (isOld() ? '#fef3c7' : '#dcfce7') : '#f1f5f9';
      vl.textContent = (mcpVer ? T('연결된 starcad-mcp ' + mcpVer, 'Linked starcad-mcp ' + mcpVer) + ' · ' : '') + (latest ? T('공개판 ' + latest, 'Latest ' + latest) : '') + (isOld() ? T(' — 새 판으로 바꾸세요(아래 순서)', ' — please update (steps below)') : (mcpVer && latest ? T(' — 최신', ' — up to date') : ''));
      vl.style.color = isOld() ? '#b45309' : '#64748b'; };
    const vl = mk('div', '', 'font-size:11px;margin:-2px 0 4px');
    getLatest().then(() => upd());
    upd();
    const row = mk('div', null, 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0 10px');
    const b1 = mk('button', '', null, row); b1.type = 'button';
    const lab = () => { b1.textContent = isOn() ? T('연결 끄기', 'Turn off') : T('연결 켜기', 'Turn on'); b1.style.cssText = isOn() ? BTN : BTNP; };
    lab(); b1.onclick = () => { setOn(!isOn()); lab(); setTimeout(upd, 600); };
    mk('span', T('= 커맨드 mcp on / mcp off · 켠 것은 이 브라우저가 기억', '= command mcp on / mcp off · remembered by this browser'), 'font-size:11px;color:#64748b', row);

    // ② 받기·설치 (앱별 탭)
    mk('b', T('starcad-mcp 받기·설치 (처음 한 번)', 'Get starcad-mcp (once)'), 'display:block;margin-top:4px');
    const tabs = mk('div', null, 'display:flex;gap:4px;margin:6px 0 0;border-bottom:1px solid #cbd5e1');
    const body = mk('div', null, 'padding:8px 2px 2px');
    const TABS = [
      ['claude', T('Claude 데스크톱', 'Claude Desktop')],
      ['win', T('윈도우 (그 밖 AI 앱)', 'Windows (other AI apps)')],
      ['mac', T('맥·리눅스', 'Mac / Linux')],
    ];
    const dl = (txt, file) => { const a = document.createElement('a'); a.textContent = txt; a.href = DOWNLOAD + file; a.download = file; a.style.cssText = BTNP; a.onclick = () => { if (!isOn() && ALLOWED) { setOn(true); lab(); setTimeout(upd, 600); } }; return a; };
    const steps = (list) => { const ol = mk('ol', null, 'margin:6px 0 0;padding-left:20px;font-size:12px;color:#1e293b', body); list.forEach(t => { const li = mk('li', null, 'margin:3px 0', ol); if (typeof t === 'string') li.textContent = t; else li.append(...t); }); return ol; };
    const strong = t => { const b = document.createElement('b'); b.textContent = t; return b; };
    const txt = t => document.createTextNode(t);
    const copyBox = (line) => { const w = mk('div', null, 'display:flex;gap:6px;align-items:center;margin-top:6px', body);
      mk('code', line, 'flex:1;font:11px monospace;background:#f8fafc;border:1px solid #e2e8f0;padding:4px 6px;user-select:all;word-break:break-all', w);
      const cb = mk('button', T('복사', 'Copy'), BTN, w); cb.type = 'button';
      cb.onclick = () => { try { navigator.clipboard.writeText(line).then(() => { cb.textContent = T('복사됨', 'Copied'); }, () => {}); } catch (e) {} }; };
    function show(k) {
      [...tabs.children].forEach(b => { const on = b.dataset.k === k; b.style.cssText = 'border:1px solid ' + (on ? '#94a3b8' : 'transparent') + ';border-bottom:0;border-radius:5px 5px 0 0;padding:3px 10px;cursor:pointer;font:12px sans-serif;background:' + (on ? '#fff' : '#f1f5f9') + ';margin-bottom:-1px;color:#0f172a' + (on ? ';font-weight:600' : ''); });
      body.textContent = '';
      if (k === 'claude') {
        body.append(dl(T('starcad.mcpb 받기 (윈도우·맥 공용)', 'Download starcad.mcpb (Windows & Mac)'), 'starcad.mcpb'));
        steps([
          [txt(T('위 단추로 ', 'Download ')), strong('starcad.mcpb'), txt(T(' 를 받습니다(받으면 이 CAD 의 연결도 저절로 켜집니다).', ' with the button above (this also turns the CAD link on).'))],
          [txt(T('Claude 데스크톱에서 ', 'In Claude Desktop open ')), strong(T('설정 › 데스크톱 앱 › 확장 프로그램 › [관리]', 'Settings › Desktop app › Extensions › [Manage]')), txt(T(' 를 엽니다.', '.'))],
          [txt(T('받은 starcad.mcpb 를 그 창에 ', 'Drag the downloaded starcad.mcpb ')), strong(T('끌어다 놓고', 'into that window')), txt(T(' [설치] 를 누릅니다.', ' and press [Install].'))],
          T('Claude 데스크톱을 완전히 껐다 다시 켭니다(창 닫기가 아니라 트레이·메뉴에서 종료).', 'Quit Claude Desktop completely (tray/menu → Quit) and start it again.'),
          [txt(T('이 CAD 아래 단추가 ', 'Make sure the CAD status button shows ')), strong(T('「MCP 켜짐」', '"MCP on"')), txt(T(' 인지 보고(아니면 위 [연결 켜기]), Claude 에게 할 일을 말씀하세요.', ' (else press [Turn on] above), then tell Claude what to do.'))],
          T('크롬이 "이 기기의 다른 앱 및 서비스에 액세스" 를 물으면 [허용].', 'If Chrome asks to access apps and services on this device, press Allow.'),
        ]);
        const up = mk('div', null, 'margin-top:8px;padding:6px 8px;border:1px solid #fdba74;background:#fff7ed;border-radius:6px', body);
        mk('b', T('이미 설치하셨다면 — 새 판으로 바꾸는 순서', 'Already installed? Updating to a new version'), 'font-size:12px;display:block', up);
        const ol2 = mk('ol', null, 'margin:4px 0 0;padding-left:20px;font-size:12px;color:#1e293b', up);
        [
          T('Claude 데스크톱 설정 › 데스크톱 앱 › 확장 프로그램 › [관리] 에서 Star CAD Craft(starcad) 를 [제거] 합니다.', 'In Claude Desktop Settings › Desktop app › Extensions › [Manage], remove Star CAD Craft (starcad).'),
          T('Claude 데스크톱을 완전히 껐다 켭니다(트레이·메뉴에서 종료). 쓰던 프로그램이 남아 있으면 새 파일로 안 바뀔 수 있습니다.', 'Quit Claude Desktop completely and start it again, so the old program is not in use.'),
          T('새로 받은 starcad.mcpb 를 위 순서대로 끌어다 놓고 [설치] 합니다.', 'Drag the newly downloaded starcad.mcpb in and press [Install], as above.'),
          T('확장 프로그램 목록의 버전이 공개판' + (latest ? ' ' + latest : '') + ' 인지 봅니다. 연결되면 이 창 위에도 「연결된 starcad-mcp」 판이 나옵니다.', 'Check the version in the extension list matches the latest' + (latest ? ' ' + latest : '') + '; once linked, this window shows the linked version too.'),
        ].forEach(t => mk('li', t, 'margin:2px 0', ol2));
        mk('div', T('덮어 설치해도 대개 되지만, 위처럼 지우고 다시 넣는 쪽이 확실합니다.', 'Installing over it usually works, but removing first is the sure way.'), 'font-size:11px;color:#64748b;margin-top:3px', up);
      } else if (k === 'win') {
        body.append(dl(T('starcad-mcp.exe 받기 (윈도우)', 'Download starcad-mcp.exe (Windows)'), 'starcad-mcp.exe'));
        steps([
          T('받은 starcad-mcp.exe 를 두 번 눌러 실행합니다. 이 PC 에서 찾은 AI 앱(Claude 데스크톱·Claude Code·Codex·Gemini CLI·Cursor)마다 연결할지 묻습니다.', 'Double-click starcad-mcp.exe. It asks, per AI app found (Claude Desktop, Claude Code, Codex, Gemini CLI, Cursor), whether to link it.'),
          T('"Windows 의 PC 보호" 창이 뜨면 [추가 정보] → [실행] (서명 전 프로그램 안내).', 'If "Windows protected your PC" appears: [More info] → [Run anyway].'),
          T('AI 앱을 완전히 껐다 켜고, 이 CAD 의 연결이 켜져 있는지 본 뒤 할 일을 말씀하세요.', 'Restart the AI app, check the CAD link is on, then give it a task.'),
          T('크롬이 연결을 물으면 [허용].', 'If Chrome asks, press Allow.'),
        ]);
        mk('div', T('Claude Code 에 손으로 넣기:', 'Claude Code by hand:'), 'font-size:11px;color:#64748b;margin-top:6px', body);
        copyBox('claude mcp add --scope user starcad -- "%LOCALAPPDATA%\\StarCAD\\bin\\starcad-mcp.exe"');
      } else {
        mk('div', T('터미널(⌘+스페이스 → "터미널")에 아래 한 줄을 붙여 넣고 Enter:', 'Paste this line into Terminal and press Enter:'), 'font-size:12px', body);
        copyBox(ONE_LINE);
        steps([
          T('찾은 AI 앱마다 연결할지 묻습니다. 원래 설정은 사본을 남깁니다.', 'It asks per AI app found; original settings are backed up.'),
          T('AI 앱을 완전히 껐다(⌘+Q) 다시 켭니다.', 'Quit the AI app (⌘+Q) and start it again.'),
          T('이 CAD 의 연결이 켜져 있는지 보고(위 [연결 켜기]) 할 일을 말씀하세요. 크롬이 물으면 [허용].', 'Check the CAD link is on ([Turn on] above), then give a task. Allow Chrome\'s prompt.'),
        ]);
        mk('div', T('맥은 크롬이 있어야 합니다(사파리는 이 연결을 막습니다). Claude 데스크톱만 쓰시면 첫 탭의 .mcpb 가 더 쉽습니다.', 'Mac needs Chrome (Safari blocks this link). For Claude Desktop only, the .mcpb tab is easier.'), 'font-size:11px;color:#64748b;margin-top:6px', body);
      }
    }
    TABS.forEach(([k, label]) => { const b = mk('button', label, null, tabs); b.type = 'button'; b.dataset.k = k; b.onclick = () => show(k); });
    show('claude');
    const more = mk('div', null, 'margin-top:10px;font-size:11px;color:#64748b');
    const a3 = mk('a', T('자세한 설치 안내·되는 AI 앱 표 (홈페이지)', 'Full setup guide (homepage)'), 'color:#1E3A8A', more); a3.href = DOWNLOAD; a3.target = '_blank'; a3.rel = 'noopener';
    if (!ALLOWED) mk('div', T('이 주소(claude.ai 등)에서는 연결하지 않습니다. 홈페이지 CAD(starworks-korea.github.io)에서 켜 주세요.', 'Not available on this address; use the homepage CAD.'), 'color:#b91c1c;font-size:12px;margin-top:6px');
    const x = mk('button', '×', 'position:absolute;right:6px;top:4px;border:0;background:none;font-size:18px;cursor:pointer'); x.type = 'button'; x.onclick = () => d.remove();
    document.body.append(d);
    const iv = setInterval(() => { if (!d.isConnected) return clearInterval(iv); upd(); lab(); }, 1000);
  }

  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); return n === 'Tools' && Array.isArray(it) ? it.concat([{ sep: true }, { label: T('외부 AI 연결 (MCP)...', 'External AI connection (MCP)...'), en: 'External AI connection (MCP)...', fn: dialog }]) : it; };

  // 글 명령 mcp on|off|status
  if (SW.defCommand) SW.defCommand('mcp', '외부AI', 'on|off|status', ['외부 AI 앱(MCP, starcad-mcp) 연결 켜기·끄기·상태', 'External AI app link (MCP, starcad-mcp): on/off/status'], async o => {
    const k = String((o.pos && o.pos[0]) || 'status').toLowerCase();
    if (k === 'on' || k === 'off') { setOn(k === 'on'); return { text: k === 'on' ? T('외부 AI 연결을 켰습니다(내 PC 의 starcad-mcp 를 기다림)', 'External AI link on') : T('외부 AI 연결을 껐습니다', 'External AI link off') }; }
    await getLatest();
    return { text: 'mcp: ' + st() + (connected ? ' · calls ' + calls : '') + ' · window ' + SS.get('win') + (SS.get('task') ? ' (' + SS.get('task') + ')' : '') + (mcpVer ? ' · starcad-mcp ' + mcpVer : '') + (latest ? ' · latest ' + latest : '') + (isOld() ? T(' · 새 판으로 바꾸세요(상태줄 [MCP])', ' · update via the [MCP] status button') : '') };
  }, { read: true });

  // AI 안내 조각(이 폴더를 빼면 안내서에서도 빠짐)
  (window.SWGuideParts = window.SWGuideParts || []).push("### External AI link (MCP) — AI apps drive this CAD through starcad-mcp (module: mcp, owner: MCP thread)\nstarcad-mcp (Rust, on the user's PC) is an MCP server for AI apps outside the browser (Claude Code, Claude Desktop, Gemini CLI, Codex, Cursor; VS Code uses the star-cad-craft extension instead). It opens a loopback hub (127.0.0.1:47820); this CAD page joins it when the link is on. Tools: cad_help, cad_run (text commands), cad_state, cad_screenshot, cad_window, cad_connection, and screen tools (cad_look, cad_click, cad_drag, cad_scroll, cad_type, cad_key, cad_menu, cad_wait, cad_files, cad_use_files). Several chats may use the CAD at once (starcad-mcp 0.4.0+): call cad_window new with a task name first and pass the returned window id in every cad_* call; the window title shows the task. Rule 1 holds: cad_run first, screen tools only when no command exists.\nBrowser limits (cad_help topic limits): Chrome refuses the Downloads, Desktop, Documents and home folders themselves and drive roots (subfolders work; the CAD falls back to a read-only file list), absolute paths cannot be opened, saves go to the Downloads folder, a background tab is paused.\nCommands: `mcp on` · `mcp off` · `mcp status`.\nVerify: after cad_run read cad_state and measurements and look at cad_screenshot; report only what you checked.\nSetup (user, once): status bar [MCP] button (or homepage tools/starcad-mcp/). Claude Desktop: download starcad.mcpb, Settings > Desktop app > Extensions > [Manage], drag the file in, Install, restart. Other apps: starcad-mcp.exe (Windows, double-click) or the one-line install.sh (Mac/Linux). Then the CAD side needs the link on: status bar [MCP] > Turn on, or command `mcp on`. Allow Chrome's local-device prompt once.");

  if (isOn() && ALLOWED) setTimeout(connect, 800);
  mark();
  window.SWMcp = { win: () => SS.get('win'), task: () => SS.get('task'), on: () => setOn(true), off: () => setOn(false), status: st, dialog };
})();
