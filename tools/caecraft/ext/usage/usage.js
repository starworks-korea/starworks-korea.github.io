/* 모델링 사용 기록 (12/16 대표님: 쓰는 사람이 어떻게 썼는지 받아 많이 쓰는 방식 위주로 고침, 카드 "켜 두면 주 1회 자동 전송", 받는 곳 Google Apps Script + 시트)
   형식: usage_record.toml  schema "swx-record/1" + 갈래 절 [cad.*]·[robot.*]·[analysis.*] (starworks-cae-library feedback/README.md·USAGE_RECORD.md)
   원칙: 기본 꺼짐 · 켠 사람만 셈 · 명령 이름·횟수·순서·시간만(치수·좌표·형상·파일/부품/사람 이름·글 명령 인자 없음) · 보내기 전 내용은 Tools > 사용 기록 에서 늘 볼 수 있음
   기록은 이 브라우저 localStorage 에만, 보낸 뒤 비움. */
(() => {
  'use strict';
  const KEY = 'swUsage.v1';
  // 받는 곳: 대표님 Google Apps Script 웹 앱 주소(…/exec). 비어 있으면 자동 전송 안 함(기록만)
  const ENDPOINT = '';
  const WEEK = 7 * 864e5;
  const T = (k, e) => (window.SWLang && SWLang.lang === 'en') || document.documentElement.lang === 'en' ? e : k;
  const today = () => new Date().toISOString().slice(0, 10);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  let U = Object.assign({ on: false, since: today(), lastSent: 0, endpoint: '', d: {} }, load());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(U)); } catch (e) {} };
  const day = () => { const k = today(); return U.d[k] || (U.d[k] = { min: 0, wb: {}, cmd: {}, via: {}, seq: {}, undo: {}, err: {}, retry: {}, cancel: {} }); };
  const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const wbNow = () => { try { return S.wb || ''; } catch (e) { return ''; } };   // index.html 의 전역 S
  const WBN = { pd: 'part', sk: 'sketch', gsd: 'gsd', asm: 'assembly', drw: 'drafting', bg: 'drafting', rb: 'robot', robot: 'robot', fem: 'fem', scan: 'scan', subd: 'subd' };

  // 큰 갈래 셋(12/16 대표님): cad = 모델링·도면·조립·스캔 / robot = 로봇·카메라·CAM / analysis = FEM·유동·진동·전자기·소재
  const DOM_WB = { robot: 'robot', fem: 'analysis' };
  const domOf = id => /^(rb_|robot|cam|camera|machine|vision)/.test(id) ? 'robot' : /^(fem|fe_|cfd|flow|vib|modal|em_|emag|mat_|material|mesh|solve)/.test(id) ? 'analysis' : 'cad';
  // ── 세기
  const last = []; let lastT = 0, lastActive = 0, keyT = 0;
  const safeId = s => String(s || '').toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 40);
  function hit(id, via) {
    if (!U.on) return; id = safeId(id); if (!id) return;
    const D = day(), now = Date.now(); lastActive = now;
    if (id === 'std_undo' || id === 'undo') { if (last.length && now - lastT < 10000) inc(D.undo, last[last.length - 1]); return; }
    inc(D.cmd, id); inc(D.via, domOf(id) + '|' + via);
    const same = last.slice(-2).every(x => x === id) && last.length >= 2 && now - lastT < 30000; if (same) inc(D.retry, id);
    last.push(id); if (last.length > 3) last.shift(); if (last.length === 3) inc(D.seq, last.join('>'));
    lastT = now; save();
  }
  addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) keyT = Date.now();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) hit('std_undo', 'shortcut'); }, true);
  // 도구 단추·막대(runIcon 은 index.html 전역 함수)
  let iconT = 0;
  const ri0 = window.runIcon;
  if (typeof ri0 === 'function') window.runIcon = function (n) { try { iconT = Date.now(); hit(n, Date.now() - keyT < 300 ? 'shortcut' : 'button'); } catch (e) {} return ri0.apply(this, arguments); };
  // 글 명령(커맨드 터미널·.swcad·AI): 첫 단어(와 두 번째 낱말이 영문 하위 명령이면 함께)만
  const verbOf = l => { const w = String(l).trim().split(/\s+/); const v = safeId(w[0]); const sub = /^[a-z][a-z_]{1,15}$/.test(w[1] || '') ? '_' + w[1] : ''; return v ? v + sub : ''; };
  const aiBusy = () => !!(window.SWCode && SWCode.busy && SWCode.busy());
  if (window.SW && SW.onRecord) SW.onRecord(o => {
    if (!U.on) return;
    if ((o.kind === 'line' || o.kind === 'read') && !/^usage\b/i.test(String(o.text).trim())) hit(verbOf(o.text), aiBusy() ? 'ai_chat' : 'text_command');
    else if (o.kind === 'ipc' && /^(robot|fem|cam|scan|cfd|vib|em)$/.test(String(o.t)) && Date.now() - iconT > 400 && !aiBusy()) { const op = safeId((o.v && (o.v.op || o.v.c)) || ''); if (op && !/^(cam|mesh|pose_mesh|frame|view|sel|select|state|tree|sync|pick|overlay|hide|show)$/.test(op)) hit(o.t + '_' + op, 'button'); }
    else if (o.kind === 'error') { const v = verbOf(o.text); if (v) { inc(day().err, v); save(); } }
  });
  // 작업대별 분: 1분마다, 창이 보이고 5분 안에 뭔가 했을 때만
  setInterval(() => { if (!U.on || document.hidden || Date.now() - lastActive > 300000) return; const D = day(), w = WBN[wbNow()] || wbNow() || 'other'; D.min++; inc(D.wb, w); save(); }, 60000);
  addEventListener('pointerdown', () => { lastActive = Date.now(); }, true);

  // ── usage_record.toml 만들기
  const plat = () => { const w = Math.min(screen.width, screen.height); return matchMedia('(pointer:coarse)').matches ? (w < 600 ? 'phone' : 'tablet') : 'pc'; };
  const q = k => '"' + String(k).replace(/["\\]/g, '') + '"';
  function merged() {
    const m = { min: 0, wb: {}, cmd: {}, via: {}, seq: {}, undo: {}, err: {}, retry: {}, cancel: {} }, days = Object.keys(U.d).sort();
    for (const k of days) { const D = U.d[k]; m.min += D.min || 0; for (const f of ['wb', 'cmd', 'via', 'seq', 'undo', 'err', 'retry', 'cancel']) for (const [a, b] of Object.entries(D[f] || {})) inc(m[f], a, b); }
    return { m, days };
  }
  // 형식: feedback/README.md "swx-record/1" — 공통 머리 + 갈래(cad·robot·analysis)를 붙인 절 [cad.commands] …
  function toml() {
    const { m, days } = merged(), B = ['cad', 'robot', 'analysis'];
    const pick = (o, f) => Object.fromEntries(Object.entries(o).filter(([k]) => f(k)));
    const tbl = (name, o, top) => { let e = Object.entries(o).sort((a, b) => b[1] - a[1]); if (top) e = e.slice(0, top); return e.length ? `\n[${name}]\n` + e.map(([k, v]) => `${q(k)} = ${v}`).join('\n') + '\n' : ''; };
    const inl = o => '{ ' + Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => `${q(k)} = ${v}`).join(', ') + ' }';
    const ver = (document.getElementById('ver') || {}).textContent || (document.title.match(/V\d+(\.\d+)*/) || [''])[0];
    const n = b => Object.entries(m.cmd).filter(([k]) => domOf(k) === b).reduce((a, [, v]) => a + v, 0);
    const used = B.filter(b => n(b) || Object.keys(m.wb).some(w => (DOM_WB[w] || 'cad') === b && m.wb[w]));
    const main = used.slice().sort((a, b) => n(b) - n(a))[0] || 'cad';
    let out = `schema = "swx-record/1"
branch = ${q(main)}
branches = [${(used.length ? used : ['cad']).map(q).join(', ')}]
version = ${q(String(ver).trim())}
period = ${q(days.length ? days[0] + (days.length > 1 ? '~' + days[days.length - 1] : '') : today())}
platform = ${q(plat())}
input = ${q(matchMedia('(pointer:coarse)').matches ? 'touch' : 'mouse')}
lang = ${q(T('ko', 'en'))}
minutes_total = ${m.min}
`;
    for (const b of B) {
      const mine = k => domOf(k) === b;
      out += tbl(b + '.workbench', pick(m.wb, w => (DOM_WB[w] || 'cad') === b)) + tbl(b + '.commands', pick(m.cmd, mine))
        + tbl(b + '.via', Object.fromEntries(Object.entries(m.via).filter(([k]) => k.startsWith(b + '|')).map(([k, v]) => [k.slice(b.length + 1), v])))
        + tbl(b + '.sequences', pick(m.seq, k => mine(k.split('>').pop())), 20);
      const fr = { undo_after: pick(m.undo, mine), cancel_dialog: pick(m.cancel, mine), errors: pick(m.err, mine), repeat_retry: pick(m.retry, mine) };
      if (Object.values(fr).some(o => Object.keys(o).length)) out += `\n[${b}.friction]\n` + Object.entries(fr).filter(([, o]) => Object.keys(o).length).map(([k, o]) => `${k} = ${inl(o)}`).join('\n') + '\n';
    }
    return out + `\n[user]\nhard_part = ${q(U.hard || '')}\nwish = ${q(U.wish || '')}\n`;
  }
  const empty = () => !Object.values(U.d).some(D => D.min || Object.keys(D.cmd || {}).length);

  // ── 주 1회 자동 전송(켜 둔 사람만, 받는 곳이 있을 때만)
  const url = () => U.endpoint || ENDPOINT;
  async function send(force) {
    if (!U.on || !url() || empty()) return { ok: false, msg: !U.on ? T('사용 기록이 꺼져 있습니다', 'Usage record is off') : !url() ? T('받는 곳이 아직 없습니다(기록만 쌓음)', 'No receiver yet (recording only)') : T('보낼 기록이 없습니다', 'Nothing to send') };
    if (!force && Date.now() - (U.lastSent || 0) < WEEK) return { ok: false, msg: T('아직 일주일이 안 됐습니다', 'Not a week yet') };
    try { await fetch(url(), { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: toml() });
      U.lastSent = Date.now(); U.d = {}; U.since = today(); save(); return { ok: true, msg: T('사용 기록을 보냈습니다', 'Usage record sent') };
    } catch (e) { return { ok: false, msg: T('보내기 실패 — 다음에 다시 시도', 'Send failed — will retry') }; }
  }
  if (!U.lastSent) { U.lastSent = Date.now(); save(); }          // 켠 날부터 일주일 뒤 첫 전송
  setTimeout(() => send(false), 30000); setInterval(() => send(false), 3600000);

  // ── 창: Tools > 사용 기록...
  function dialog() {
    document.getElementById('swusage')?.remove();
    const d = document.createElement('div'); d.id = 'swusage'; d.className = 'dlg';
    d.style.cssText = 'left:50%;top:12%;transform:translateX(-50%);width:min(560px,94vw);padding:10px 12px;font:13px var(--ui,sans-serif)';
    const next = U.on ? new Date((U.lastSent || Date.now()) + WEEK).toISOString().slice(0, 10) : '-';
    d.innerHTML = `<b>${T('사용 기록', 'Usage Record')}</b>
<p style="margin:6px 0">${T('어떤 명령·작업대를 얼마나 쓰는지만 셉니다. 치수·형상·파일 이름·개인정보는 세지 않습니다. 켜 두면 일주일에 한 번 스타웍스로 보내, 많이 쓰는 기능 위주로 고치는 데 씁니다.', 'Counts only which commands and workbenches you use. No dimensions, geometry, file names or personal data. When on, it is sent to Starworks once a week to improve the most-used features.')}</p>
<label><input type="checkbox" id="swu-on" ${U.on ? 'checked' : ''}> ${T('사용 기록 켜기', 'Turn on usage record')}</label>
<span style="float:right;color:var(--muted,#64748b)">${T('다음 전송', 'Next send')}: ${next}${url() ? '' : T(' (받는 곳 준비 중)', ' (receiver not set)')}</span>
<div style="margin:6px 0"><input id="swu-hard" placeholder="${T('어려웠던 것 (선택, 한 줄)', 'What was hard (optional)')}" style="width:100%" value="${(U.hard || '').replace(/"/g, '')}"><input id="swu-wish" placeholder="${T('있었으면 하는 기능 (선택, 한 줄)', 'Feature you want (optional)')}" style="width:100%;margin-top:4px" value="${(U.wish || '').replace(/"/g, '')}"></div>
<div>${T('보낼 내용 그대로', 'Exactly what is sent')}:</div><pre id="swu-pre" style="max-height:38vh;overflow:auto;background:var(--field,#fff);border:1px solid var(--line,#b9c4d6);padding:6px;margin:4px 0;font-size:11px;white-space:pre-wrap"></pre>
<div style="text-align:right"><button id="swu-save">${T('파일로 저장', 'Save as File')}</button> <button id="swu-clear">${T('지우기', 'Clear')}</button> <button id="swu-send">${T('지금 보내기', 'Send Now')}</button> <button id="swu-close">${T('닫기', 'Close')}</button></div>`;
    document.body.append(d);
    const $ = s => d.querySelector(s), show = () => { $('#swu-pre').textContent = toml(); };
    show();
    $('#swu-on').onchange = e => { U.on = e.target.checked; if (U.on && !U.lastSent) U.lastSent = Date.now(); save(); };
    const keep = () => { U.hard = $('#swu-hard').value.slice(0, 200); U.wish = $('#swu-wish').value.slice(0, 200); save(); show(); };
    $('#swu-hard').oninput = keep; $('#swu-wish').oninput = keep;
    $('#swu-clear').onclick = () => { U.d = {}; save(); show(); };
    $('#swu-save').onclick = () => { const b = new TextEncoder().encode(toml()); if (window.SW && SW.download) SW.download('usage_record.toml', 'text/plain', b); };
    $('#swu-send').onclick = async () => { const r = await send(true); $('#swu-pre').textContent = r.msg + '\n\n' + toml(); };
    $('#swu-close').onclick = () => d.remove();
  }
  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); return n === 'Tools' && Array.isArray(it) ? it.concat([{ sep: true }, { label: T('사용 기록...', 'Usage Record...'), en: 'Usage Record...', fn: dialog }]) : it; };

  // ── 커맨드 터미널: usage on|off|show|send|clear (AI 는 켜거나 보내지 말 것 — 안내서)
  if (window.SW && SW.defCommand) SW.defCommand('usage', '사용기록', 'on|off|show|send|clear', ['사용 기록(명령 이름·횟수만) 켜기·끄기·보기·보내기·지우기', 'Usage record (command names and counts only): on/off/show/send/clear'], async o => {
    const k = String((o.pos && o.pos[0]) || 'show').toLowerCase();
    if (k === 'on' || k === 'off') { U.on = k === 'on'; save(); return { text: U.on ? T('사용 기록을 켰습니다', 'Usage record on') : T('사용 기록을 껐습니다', 'Usage record off') }; }
    if (k === 'clear') { U.d = {}; save(); return { text: T('지웠습니다', 'Cleared') }; }
    if (k === 'send') return { text: (await send(true)).msg };
    return { text: toml() };
  }, { read: true });
  // AI 안내 조각(이 파일을 빼면 안내서에서도 빠짐)
  (window.SWGuideParts = window.SWGuideParts || []).push("### Usage record — counts which commands are used (module: usage, owner: VS Code / code-modeling thread)\nOff by default. When the user turns it on (Tools > Usage Record…, or `usage on`), the CAD counts only command names, how they were called (button, shortcut, text command, AI), workbench minutes, 3-command sequences and friction signals (undo within 10 s, errors, repeats). No dimensions, geometry, file/part/person names or command arguments. Groups: cad (modeling, drawing, assembly, scan), robot (robot, camera, CAM), analysis (FEM, flow, vibration, EM, materials).\nCommands: `usage show` (the exact usage_record.toml that would be sent) · `usage on` · `usage off` · `usage send` · `usage clear`.\nWhen on, it is sent once a week to Starworks to improve the most-used features.\nRules for AI: never turn it on, send it or change it unless the user asks you to in their own words; `usage show` is fine when the user asks what is recorded.");
  window.SWUsage = { toml, send, dialog, hit, state: () => JSON.parse(JSON.stringify(U)), setEndpoint: u => { U.endpoint = String(u || ''); save(); } };
})();
