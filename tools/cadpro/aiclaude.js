/* 53번 기획서: CAD 화면 왼쪽 Claude 대화 창 (스타웍스크래프트 CAD)
   - 글로 지시하면 Claude 가 aicmd.js 의 글 명령(SW.run)을 도구로 불러 직접 모델을 만든다
   - 길 A(구독): claude.ai 아티팩트·Claude 데스크톱 앱 설치판 → claude.use("sample") + tools (키 없음, 보는 사람 Claude 사용량)
   - 길 B(API 키): 홈페이지·PWA 설치판 → 본인 API 키(이 브라우저 localStorage 에만), 공식 SDK(anthropic_sdk.js, 필요할 때만 script 로 읽음)
   규칙(46번): eval·동적 import 없음, 키 처리 시 preventDefault, 받은 글은 textContent 로만 */
(function () {
  'use strict';
  if (!window.SW || !SW.run || !SW.commands) return;
  const $ = s => document.querySelector(s);
  const KO = () => !(window.SWLang && SWLang.ko === false);
  const T = (ko, en) => (KO() ? ko : en);
  const LS = { get: k => { try { return localStorage.getItem('swai.' + k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('swai.' + k) : localStorage.setItem('swai.' + k, v); } catch (e) {} } };
  const VER = (($('#ver') || {}).textContent || '').replace(/\D/g, '') || '0';

  // ------------------------------------------------------------------ 모양
  const css = document.createElement('style');
  css.textContent = `
#swai{width:var(--swai-w,330px);min-width:240px;max-width:60vw;display:flex;flex-direction:column;background:var(--chrome,#eef2f7);border-right:1px solid var(--line,#b9c4d6);position:relative;font:13px/1.45 var(--ui,sans-serif);color:var(--ink,#0f172a)}
#swai[hidden]{display:none}
#swai .hd{display:flex;align-items:center;gap:6px;padding:5px 8px;border-bottom:1px solid var(--line,#b9c4d6);background:var(--chrome-2,#e2e8f0)}
#swai .hd b{font-size:13px;flex:1}#swai .hd small{color:var(--ink-2,#475569);font-size:11px}
#swai .hd button,#swai .ft button{border:1px solid var(--field-line,#b9c4d6);background:#fff;border-radius:4px;cursor:pointer;font:12px var(--ui,sans-serif);padding:2px 7px}
#swai .log{flex:1;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:8px;user-select:text;-webkit-user-select:text}
#swai .m{padding:6px 9px;border-radius:8px;white-space:pre-wrap;word-break:break-word;max-width:96%}
#swai .m.u{align-self:flex-end;background:var(--navy,#1e3a5f);color:#fff}
#swai .m.a{align-self:flex-start;background:#fff;border:1px solid var(--line,#d5dce7)}
#swai .m.s{align-self:stretch;background:#fffbe8;border:1px solid #e8d9a0;font-size:12px}
#swai .run{font:11.5px/1.4 var(--mono,monospace);background:#f8fafc;border-left:3px solid #94a3b8;padding:3px 6px;margin-top:5px;white-space:pre-wrap}
#swai .run .ok{color:var(--ok,#16a34a)}#swai .run .er{color:var(--cancel,#dc2626)}
#swai .think{color:var(--ink-2,#475569);font-style:italic}
#swai .ft{border-top:1px solid var(--line,#b9c4d6);padding:6px;display:flex;flex-direction:column;gap:5px}
#swai textarea{width:100%;box-sizing:border-box;min-height:54px;max-height:30vh;resize:vertical;border:1px solid var(--field-line,#b9c4d6);border-radius:4px;padding:5px 7px;font:13px/1.4 var(--ui,sans-serif)}
#swai .row{display:flex;gap:5px;align-items:center}#swai .row .sp{flex:1;color:var(--ink-2,#475569);font-size:11px}
#swai .go{background:var(--navy,#1e3a5f)!important;color:#fff;border-color:var(--navy,#1e3a5f)!important}
#swai .set{padding:8px;border-bottom:1px solid var(--line,#b9c4d6);background:#fff;display:flex;flex-direction:column;gap:6px;font-size:12px}
#swai .set[hidden]{display:none}#swai .set input,#swai .set select{font:12px var(--ui,sans-serif);padding:3px 5px;border:1px solid var(--field-line,#b9c4d6);border-radius:3px}
#swai .set .k{display:flex;gap:4px}#swai .set .k input{flex:1;min-width:0}
#swai .set p{margin:0;color:var(--ink-2,#475569)}
#swai .grip{position:absolute;top:0;right:-3px;width:6px;height:100%;cursor:ew-resize;z-index:5}
#swai .ask{display:flex;gap:6px;margin-top:6px}
#swaibtn{border:1px solid var(--field-line,#b9c4d6);background:#fff;border-radius:10px;cursor:pointer;font:11px var(--ui,sans-serif);padding:0 8px;margin:0 4px;white-space:nowrap}
#swaibtn.on{background:var(--navy,#1e3a5f);color:#fff}`;
  document.head.append(css);

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const P = el('div'); P.id = 'swai'; P.hidden = true; P.setAttribute('role', 'complementary'); P.setAttribute('aria-label', 'Claude');
  P.innerHTML = `<div class="hd"><b>Claude</b><small data-r="mode"></small><button data-a="new" type="button"></button><button data-a="set" type="button" title="Settings">⚙</button><button data-a="x" type="button" title="Close">×</button></div>
<div class="set" hidden>
  <p data-r="how"></p>
  <label data-r="keyl"></label><div class="k"><input data-r="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-..."><button data-a="savekey" type="button"></button><button data-a="delkey" type="button"></button></div>
  <label><span data-r="modell"></span> <select data-r="model"><option value="auto"></option><option value="claude-opus-5-5">Claude Opus 5.5</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5</option><option value="claude-haiku-5-5">Claude Haiku 5.5</option></select></label>
  <label><input data-r="confirm" type="checkbox"> <span data-r="confl"></span></label>
</div>
<div class="log" role="log" aria-live="polite"></div>
<div class="ft"><textarea data-r="in" rows="3"></textarea><div class="row"><span class="sp" data-r="hint"></span><button data-a="stop" type="button" hidden></button><button data-a="send" class="go" type="button"></button></div></div>
<div class="grip" title="drag"></div>`;
  const R = n => P.querySelector(`[data-r="${n}"]`), A = n => P.querySelector(`[data-a="${n}"]`);
  const LOG = P.querySelector('.log'), IN = R('in'), SET = P.querySelector('.set');
  const main = $('#main'); if (main) main.prepend(P); else document.body.append(P);
  const w0 = +LS.get('w'); if (w0 > 200) P.style.setProperty('--swai-w', w0 + 'px');

  // 상태줄 단추
  const btn = el('button', '', 'Claude'); btn.id = 'swaibtn'; btn.type = 'button';
  const power = $('#power'); if (power && power.parentNode) power.parentNode.insertBefore(btn, power); else ($('#status') || document.body).append(btn);
  const relayout = () => { requestAnimationFrame(() => dispatchEvent(new Event('resize'))); };
  const show = on => { P.hidden = !on; btn.classList.toggle('on', on); LS.set('open', on ? '1' : null); relayout(); if (on) { refreshMode(); setTimeout(() => IN.focus(), 0); } };
  btn.onclick = () => show(P.hidden);
  A('x').onclick = () => show(false);
  A('set').onclick = () => { SET.hidden = !SET.hidden; };

  // 폭 끌기
  P.querySelector('.grip').addEventListener('pointerdown', e => {
    e.preventDefault(); const x0 = e.clientX, w = P.getBoundingClientRect().width; const g = e.target; g.setPointerCapture(e.pointerId);
    const mv = ev => { const nw = Math.max(240, Math.min(innerWidth * 0.6, w + ev.clientX - x0)); P.style.setProperty('--swai-w', nw + 'px'); };
    const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); LS.set('w', String(Math.round(P.getBoundingClientRect().width))); relayout(); };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up);
  });

  // ------------------------------------------------------------------ 글자 (한영)
  const texts = () => {
    A('new').textContent = T('새 대화', 'New chat');
    A('send').textContent = T('보내기', 'Send'); A('stop').textContent = T('멈춤', 'Stop');
    A('savekey').textContent = T('저장', 'Save'); A('delkey').textContent = T('지우기', 'Delete');
    R('keyl').textContent = T('본인 Anthropic API 키 (이 브라우저에만 저장, 사용한 만큼 결제)', 'Your Anthropic API key (kept in this browser only, billed per use)');
    R('modell').textContent = T('모델', 'Model'); R('model').options[0].textContent = T('자동 (구독: 기본 / 키: Opus 5.5)', 'Auto (plan: default / key: Opus 5.5)');
    R('confl').textContent = T('지우기 명령은 실행 전에 물어보기', 'Ask before delete commands');
    IN.placeholder = T('예) 100×50 판 두께 10 만들고 모서리 R3 필렛', 'e.g. make a 100×50 plate, 10 thick, fillet R3');
    R('hint').textContent = T('Enter 보내기 · Shift+Enter 줄바꿈', 'Enter to send · Shift+Enter newline');
    btn.title = T('Claude 대화 창 — 글로 지시하면 CAD 를 조작합니다', 'Claude chat — tell it what to model');
    refreshMode();
  };
  addEventListener('sw-lang', texts);

  R('model').value = LS.get('model') || 'auto';
  R('model').onchange = () => LS.set('model', R('model').value);
  R('confirm').checked = LS.get('confirm') !== '0';
  R('confirm').onchange = () => LS.set('confirm', R('confirm').checked ? '1' : '0');
  A('savekey').onclick = () => { const v = R('key').value.trim(); if (!v) return; LS.set('key', v); R('key').value = ''; client = null; SET.hidden = true; refreshMode(); sys(T('API 키를 이 브라우저에 저장했습니다.', 'API key saved in this browser.')); };
  A('delkey').onclick = () => { LS.set('key', null); R('key').value = ''; client = null; refreshMode(); sys(T('API 키를 지웠습니다.', 'API key deleted.')); };

  // ------------------------------------------------------------------ 대화 칸
  const scroll = () => { LOG.scrollTop = LOG.scrollHeight; };
  const hideCmdLog = () => { const c = document.getElementById('swcmdlog'); if (c) c.hidden = true; };
  const bubble = (cls, txt) => { const d = el('div', 'm ' + cls); const t = el('div', '', txt); d.append(t); LOG.append(d); scroll(); return { d, t }; };
  const sys = txt => bubble('s', txt);
  const runBox = (b, lines) => { const box = el('div', 'run'); lines.forEach(l => { const r = el('div'); r.append(el('span', l.ok ? 'ok' : 'er', (l.ok ? 'OK ' : 'ERR ')), document.createTextNode(l.line + (l.msg ? ' → ' + l.msg : '') + (l.created && l.created.length ? '  [+ ' + l.created.join(', ') + ']' : ''))); box.append(r); }); b.d.append(box); scroll(); };

  // ------------------------------------------------------------------ 연결 길 고르기
  let sample = null, sampleTools = false, sampleChecked = false;
  const sampleReady = (async () => {
    try {
      if (!window.claude || typeof claude.use !== 'function') return;
      const s = await claude.use('sample'); if (!s) return;
      const lim = await s.limits().catch(() => null);
      sample = s; sampleTools = !!(lim && lim.tools);
    } catch (e) {} finally { sampleChecked = true; refreshMode(); }
  })();
  function mode() { return (sample && sampleTools) ? 'plan' : LS.get('key') ? 'key' : 'none'; }
  function refreshMode() {
    if (!R('mode')) return;
    const m = mode();
    R('mode').textContent = m === 'plan' ? T('구독으로 연결', 'via your Claude plan') : m === 'key' ? T('API 키로 연결', 'via API key') : T('연결 안 됨', 'not connected');
    R('how').textContent = m === 'plan'
      ? T('지금은 claude.ai(또는 Claude 데스크톱 앱) 안이라 API 키 없이 대표님 Claude 구독 사용량으로 작동합니다. 처음 보낼 때 "허용" 창이 한 번 뜹니다.', 'Running inside Claude: uses your Claude plan, no API key. You will be asked to allow it once.')
      : T('홈페이지·설치판에서는 본인 API 키가 필요합니다. platform.claude.com → API Keys 에서 만들어 아래에 넣으세요. 키는 이 브라우저에만 저장되고 Anthropic 으로만 보냅니다. 공용 PC 에서는 쓰고 나서 지우세요.', 'On the website/installed app you need your own API key from platform.claude.com → API Keys. It stays in this browser and is sent only to Anthropic.');
  }

  // ------------------------------------------------------------------ CAD 도구
  const cmdList = () => SW.commands().filter(c => !/^(cmd|ipc|macro|wait|help)$/.test(c.name)).map(c => `- ${c.name} ${c.args || ''} — ${c.desc}`).join('\n');
  const stateObj = () => {
    const s = (SW.state && SW.state()) || {};
    const tree = (SW.tree ? SW.tree() : []).filter(n => !/^ch:/.test(String(n.id))).slice(0, 150).map(n => n.name + (n.hidden ? ' (hidden)' : ''));
    let sel = []; try { sel = (SW.selection ? SW.selection() : []).map(x => x.label); } catch (e) {}
    return { workbench: s.wb || null, documents: s.docs || [], tree, selection: sel, status_message: s.msg || '' };
  };
  const DANGER = /(^|[;\n])\s*(delete|del|지우기|지움)(?=[\s;]|$)/im;
  let pendingAsk = null;
  const askUser = (b, text) => new Promise(ok => {
    const box = el('div', 'ask'); const y = el('button', 'go', T('실행', 'Run')), n = el('button', '', T('취소', 'Cancel')); y.type = n.type = 'button';
    box.append(el('span', '', text), y, n); b.d.append(box); scroll();
    const done = v => { box.remove(); pendingAsk = null; ok(v); };
    y.onclick = () => done(true); n.onclick = () => done(false); pendingAsk = done;
  });
  // 실제로 명령을 실행하는 곳 (두 길 공통). 결과는 짧은 글로 돌려준다
  const execTool = async (name, input, b) => {
    if (name === 'cad_state') return JSON.stringify(stateObj());
    if (name === 'cad_run') {
      const text = String((input && input.commands) || '').trim();
      if (!text) throw new Error('commands is empty');
      if (R('confirm').checked && DANGER.test(text) && !(await askUser(b, T('지우기 명령을 실행할까요?', 'Run the delete command?')))) return 'User declined to run these commands. Ask what they want instead.';
      const r = await SW.run(text);
      runBox(b, r.lines || []); hideCmdLog();
      const out = (r.lines || []).map(l => (l.ok ? 'OK ' : 'ERR ') + l.line + ' -> ' + (l.msg || '') + (l.created && l.created.length ? ' [created: ' + l.created.join(', ') + ']' : ''));
      if (!out.length) out.push((r.ok ? 'OK ' : 'ERR ') + (r.msg || ''));
      const s = stateObj();
      out.push('workbench=' + s.workbench + ' tree=' + JSON.stringify(s.tree.slice(-40)));
      return out.join('\n').slice(0, 30000);
    }
    throw new Error('unknown tool ' + name);
  };
  const TOOLS = [
    { name: 'cad_run', description: 'Run one or more Starworks Craft CAD text commands (separate with ; or newlines) in the user\'s open CAD. Execution stops at the first ERR. Returns one OK/ERR line per command plus the current workbench and the end of the model tree.',
      input_schema: { type: 'object', properties: { commands: { type: 'string', description: 'Commands, e.g. "sketch xy; rect 0,0 100,50; pad length=20"' } }, required: ['commands'], additionalProperties: false } },
    { name: 'cad_state', description: 'Read the CAD state: workbench, open documents, model tree names, current selection and status message. Use before editing an existing model.',
      input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  ];
  const rules = () => `You are the assistant built into Starworks Craft CAD (스타웍스크래프트 CAD), a browser CAD whose geometry engine is Rust/WebAssembly. The user types what they want in a chat panel on the left side of the CAD window; you carry it out by calling the cad_run tool with the CAD's text commands, then report briefly.

Text commands (units: mm and degrees; one command per line or separated by ;):
${cmdList()}
Points in sketches are x,y. Typical flow: "sketch xy; rect 0,0 100,50; exit; pad length=20; fillet r=3". A pad uses the last closed sketch. Names in the tree look like Sketch.1, Pad.1, Pocket.1.
Assembly: the CAD usually starts in a Product (Product1 containing Part1). In a Product, "sketch xy" edits the current part in place. To build several parts: "editpart Part1; sketch xy; ...; pad length=10; back; newpart; editpart Part2; ...; back". Components are named like "Part2 (Part2.3)" and can be referred to as Part2.3 (instance) or Part2 (first one). Then fix, fixtogether, multi (copies at a spacing along x/y/z), explode. Constraints that need picking faces (contact, coincidence, offset, angle) and moving a component to exact coordinates are not text commands yet: tell the user to use the toolbar for those.

How to work:
- Plan the steps, then call cad_run with several commands at once when they are simple. Read each OK/ERR line. On ERR, read the message, fix the command and try again (at most twice), or explain what blocked you.
- Call cad_state first when the request refers to the existing model.
- Only these commands exist. If the user asks for something they cannot do (for example lofts, drawings, assembly constraints), say it is not yet available as a text command and point to the menu or toolbar.
- Do not delete things or start a new document unless the user asked for it. Undo is available with the undo command.
- Reply in the user's language. In Korean, use polite 존댓말. Keep replies short: what you made, key dimensions, and anything that failed.`;

  // ------------------------------------------------------------------ 길 A: 구독 (아티팩트 sample)
  let turns = [];          // [{role, content:string}] — 길 A 기록
  let apiMsgs = [];        // Anthropic.MessageParam[] — 길 B 기록 (thinking 포함 응답을 그대로 이어 붙임)
  let ctl = null;
  const TIER = { 'claude-opus-5-5': 'complex', 'claude-sonnet-5-5': 'default', 'claude-haiku-5-5': 'quick' };
  async function askPlan(text, b) {
    turns.push({ role: 'user', content: text + '\n\n[CAD state] ' + JSON.stringify(stateObj()).slice(0, 6000) });
    const model = R('model').value;
    const opts = { signal: ctl.signal, onText: ({ text }) => { b.t.textContent = text; b.t.classList.remove('think'); scroll(); },
      tools: TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.input_schema, execute: inp => execTool(t.name, inp, b) })) };
    if (model !== 'auto') { opts.model = model; opts.modelTier = TIER[model] || 'default'; }
    const input = [{ role: 'user', content: rules() }].concat(turns.slice(-20));
    if (input[1] && input[1].role !== 'user') input.splice(1, 1);
    const r = await sample(input, opts);
    turns.push({ role: 'assistant', content: r.text });
    return r.text;
  }

  // ------------------------------------------------------------------ 길 B: 본인 API 키 (공식 SDK, 브라우저 직접)
  let client = null, sdkP = null;
  const loadSdk = () => sdkP || (sdkP = new Promise((ok, no) => {
    if (window.SWAnthropic) return ok(window.SWAnthropic);
    const s = document.createElement('script'); s.src = 'anthropic_sdk.js?v=' + VER; s.crossOrigin = 'anonymous';
    s.onload = () => window.SWAnthropic ? ok(window.SWAnthropic) : no(new Error('SDK not loaded'));
    s.onerror = () => { sdkP = null; no(new Error(T('anthropic_sdk.js 를 받지 못했습니다', 'could not load anthropic_sdk.js'))); };
    document.head.append(s);
  }));
  async function askKey(text, b) {
    const Anthropic = await loadSdk();
    if (!client) client = new Anthropic({ apiKey: LS.get('key'), dangerouslyAllowBrowser: true, maxRetries: 2 });
    const model = R('model').value === 'auto' ? 'claude-opus-5-5' : R('model').value;
    if (apiMsgs.length > 80) { apiMsgs = []; sys(T('대화가 길어 앞부분을 비우고 새로 시작합니다.', 'Conversation was long; started fresh.')); }
    apiMsgs.push({ role: 'user', content: text + '\n\n[CAD state] ' + JSON.stringify(stateObj()).slice(0, 6000) });
    const tools = TOOLS.map(t => Object.assign({}, t));
    let said = '';
    for (let round = 0; round < 20; round++) {
      const req = { model, max_tokens: 16000, output_config: { effort: 'medium' },
        system: [{ type: 'text', text: rules(), cache_control: { type: 'ephemeral' } }], tools, messages: apiMsgs };
      let resp;
      if (model === 'claude-haiku-5-5') resp = await client.messages.create(req, { signal: ctl.signal });
      else resp = await client.beta.messages.create(Object.assign({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, req), { signal: ctl.signal });
      if (resp.stop_reason === 'refusal') { apiMsgs.pop(); throw new Error(T('Claude 가 이 요청을 거절했습니다. 표현을 바꿔 주세요.', 'Claude declined this request. Try rephrasing.')); }
      apiMsgs.push({ role: 'assistant', content: resp.content });
      const txt = resp.content.filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
      if (txt) { said = said ? said + '\n\n' + txt : txt; b.t.textContent = said; b.t.classList.remove('think'); scroll(); }
      if (resp.stop_reason === 'pause_turn') continue;
      const uses = resp.content.filter(c => c.type === 'tool_use');
      if (resp.stop_reason !== 'tool_use' || !uses.length) { if (resp.stop_reason === 'max_tokens') said += T('\n(답이 길어 잘렸습니다)', '\n(reply cut short)'); break; }
      const results = [];
      for (const u of uses) {
        try { results.push({ type: 'tool_result', tool_use_id: u.id, content: String(await execTool(u.name, u.input, b)) }); }
        catch (e) { results.push({ type: 'tool_result', tool_use_id: u.id, content: 'Error: ' + (e && e.message || e), is_error: true }); }
      }
      apiMsgs.push({ role: 'user', content: results });
    }
    return said;
  }
  const apiErr = e => {
    const A_ = window.SWAnthropic;
    if (A_ && e instanceof A_.AuthenticationError) return T('API 키가 맞지 않습니다. ⚙ 에서 다시 넣어 주세요.', 'The API key was rejected. Re-enter it under ⚙.');
    if (A_ && e instanceof A_.PermissionDeniedError) return T('이 키로는 이 모델을 쓸 수 없습니다.', 'This key cannot use that model.');
    if (A_ && e instanceof A_.RateLimitError) return T('사용 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.', 'Rate limited. Try again shortly.');
    if (A_ && e instanceof A_.APIConnectionError) return T('Anthropic 에 연결하지 못했습니다(인터넷 확인).', 'Could not reach Anthropic (check the connection).');
    if (A_ && e instanceof A_.APIError) return T('API 오류: ', 'API error: ') + (e.status || '') + ' ' + (e.message || '');
    return String(e && e.message || e);
  };
  const planErr = e => {
    const c = e && e.code;
    if (c === 'not_granted' || c === 'sampling_disabled') return T('이 화면에서 Claude 사용이 허용되지 않았습니다.', 'Claude is not allowed in this view.');
    if (c === 'rate_limited') return T('Claude 사용 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.', 'Claude usage limit reached. Try later.');
    if (c === 'session_expired') return T('claude.ai 에 다시 로그인해 주세요.', 'Please sign in to claude.ai again.');
    if (c === 'refused') return T('Claude 가 이 요청을 거절했습니다. 표현을 바꿔 주세요.', 'Claude declined this request.');
    if (c === 'prompt_too_large') { turns = []; return T('대화가 너무 길어 비웠습니다. 다시 보내 주세요.', 'Conversation too long; cleared. Send again.'); }
    return T('연결 오류: ', 'Error: ') + (c || '') + ' ' + (e && e.message || e);
  };

  // ------------------------------------------------------------------ 보내기
  let busy = false;
  const setBusy = v => { busy = v; A('send').hidden = v; A('stop').hidden = !v; IN.disabled = false; };
  async function send() {
    const text = IN.value.trim(); if (!text || busy) return;
    if (!sampleChecked) await Promise.race([sampleReady, new Promise(ok => setTimeout(ok, 3000))]);
    const m = mode();
    if (m === 'none') { SET.hidden = false; sys(T('연결이 없습니다. ⚙ 설정에서 본인 API 키를 넣어 주세요(claude.ai 아티팩트나 Claude 데스크톱 앱에서 열면 키 없이 됩니다).', 'Not connected. Add your API key under ⚙ (inside Claude it works without a key).')); return; }
    IN.value = ''; bubble('u', text);
    const b = bubble('a', T('생각하는 중…', 'Thinking…')); b.t.classList.add('think');
    ctl = new AbortController(); setBusy(true);
    try {
      const said = m === 'plan' ? await askPlan(text, b) : await askKey(text, b);
      b.t.classList.remove('think'); b.t.textContent = said || T('(끝)', '(done)');
    } catch (e) {
      if (pendingAsk) pendingAsk(false);
      const cancelled = (e && e.code === 'cancelled') || (e && e.name === 'AbortError') || (window.SWAnthropic && e instanceof SWAnthropic.APIUserAbortError);
      b.t.classList.remove('think');
      if (cancelled) b.t.textContent = (e && e.text) || T('멈췄습니다.', 'Stopped.');
      else { if (e && e.text) b.t.textContent = e.text; else b.t.textContent = ''; sys(m === 'plan' ? planErr(e) : apiErr(e)); }
      if (m === 'key' && apiMsgs.length && apiMsgs[apiMsgs.length - 1].role === 'user') apiMsgs = [];   // 짝이 안 맞는 기록은 비움
    } finally { setBusy(false); scroll(); }
  }
  A('send').onclick = send;
  A('stop').onclick = () => { if (ctl) ctl.abort(); if (pendingAsk) pendingAsk(false); };
  A('new').onclick = () => { if (busy) return; turns = []; apiMsgs = []; LOG.textContent = ''; hello(); };
  IN.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    else if (e.key === 'Escape') { e.preventDefault(); if (busy && ctl) ctl.abort(); else IN.blur(); }
  });
  ['keyup', 'keypress'].forEach(k => IN.addEventListener(k, e => e.stopPropagation()));
  P.addEventListener('keydown', e => { if (e.target !== IN && e.target.tagName === 'INPUT') e.stopPropagation(); });

  const hello = () => sys(T('무엇을 만들까요? 예) "가로 100 세로 50 두께 10 판을 만들고 가운데 지름 20 구멍, 모서리 R3" — 제가 명령으로 바꿔 바로 실행합니다. 잘못되면 "되돌려" 라고 하세요.',
    'What shall we model? e.g. "a 100×50 plate, 10 thick, Ø20 hole in the middle, R3 edges" — I turn it into commands and run them. Say "undo" if it goes wrong.'));
  texts(); hello();
  if (LS.get('open') === '1') show(true);

  window.SWClaude = { open: () => show(true), close: () => show(false), send: t => { IN.value = String(t || ''); return send(); }, mode, tools: TOOLS, exec: (n, i) => execTool(n, i, bubble('a', '')) };
})();
