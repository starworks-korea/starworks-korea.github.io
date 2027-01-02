/* 53번 기획서: CAD 화면 왼쪽 Claude 대화 창 (스타 CAD 크래프트)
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
  // 키는 localStorage 와 IndexedDB 두 곳에 둔다(같은 주소의 홈페이지·설치판이 같이 씀, 판이 바뀌어도 이름 'swai.key' 그대로). 한쪽이 비면 다른 쪽에서 되살림
  const KV = (op, key, val) => new Promise(ok => { try { const rq = indexedDB.open('swai', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('h'); rq.onerror = () => ok(null);
    rq.onsuccess = () => { try { const tx = rq.result.transaction('h', op === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('h'); const r = op === 'get' ? st.get(key) : op === 'put' ? st.put(val, key) : st.delete(key); r.onsuccess = () => ok(op === 'get' ? (r.result == null ? null : r.result) : true); r.onerror = () => ok(null); } catch (e) { ok(null); } }; } catch (e) { ok(null); } });
  const KEEP = { key: 'apikey', keyfile: 'keyfilename' };
  const LS = { get: k => { try { return localStorage.getItem('swai.' + k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem('swai.' + k) : localStorage.setItem('swai.' + k, v); } catch (e) {} if (KEEP[k]) KV(v == null ? 'del' : 'put', KEEP[k], v); } };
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
#swai .m code{font:11.5px var(--mono,monospace);background:#eef2f7;padding:0 3px;border-radius:3px}#swai .run.ui{border-left-color:#ea580c;color:#475569}
#swai .m.cc{background:#fff7ed;border-color:#fdba74}#swai .m.cc.flash{animation:swaifl .9s 2}@keyframes swaifl{50%{background:#fed7aa}}
#swai-pop{position:fixed;left:8px;bottom:36px;z-index:9000;width:min(380px,calc(100vw - 16px));background:#fff;border:1px solid #fdba74;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.25);padding:10px 12px;font:13px/1.5 var(--ui,sans-serif);color:#0f172a}
#swai-pop .pr{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 6px}#swai-pop button{border:1px solid #cbd5e1;background:#fff;border-radius:5px;padding:4px 10px;cursor:pointer;font:13px var(--ui,sans-serif)}#swai-pop button.go{background:#ea580c;border-color:#c2410c;color:#fff;font-weight:600}
#swai-pop .adv{font-size:11px;color:#64748b}
#swai-toast{position:fixed;left:8px;bottom:36px;z-index:9001;max-width:min(420px,calc(100vw - 16px));background:#0f172a;color:#fff;border-radius:8px;padding:9px 12px;font:13px/1.5 var(--ui,sans-serif);box-shadow:0 6px 24px rgba(0,0,0,.3)}
#swai-float{position:fixed;left:8px;bottom:36px;z-index:9001;max-width:min(440px,calc(100vw - 16px));background:#fff7ed;border:2px solid #ea580c;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.3);padding:8px 10px;font:13px/1.5 var(--ui,sans-serif)}
#swai-float .ask{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:4px}#swai-float button{border:1px solid #cbd5e1;background:#fff;border-radius:5px;padding:4px 10px;cursor:pointer}#swai-float button.go{background:#ea580c;color:#fff;border-color:#c2410c;font-weight:600}
#swai .run{font:11.5px/1.4 var(--mono,monospace);background:#f8fafc;border-left:3px solid #94a3b8;padding:3px 6px;margin-top:5px;white-space:pre-wrap}
#swai .run .ok{color:var(--ok,#16a34a)}#swai .run .er{color:var(--cancel,#dc2626)}
#swai .think{color:var(--ink-2,#475569);font-style:italic}
#swai .ft{border-top:1px solid var(--line,#b9c4d6);padding:6px;display:flex;flex-direction:column;gap:5px}
#swai textarea{width:100%;box-sizing:border-box;min-height:54px;max-height:30vh;resize:vertical;border:1px solid var(--field-line,#b9c4d6);border-radius:4px;padding:5px 7px;font:13px/1.4 var(--ui,sans-serif)}
#swai .row{display:flex;gap:5px;align-items:center}#swai .row .sp{flex:1;color:var(--ink-2,#475569);font-size:11px}
#swai .go{background:var(--navy,#1e3a5f)!important;color:#fff;border-color:var(--navy,#1e3a5f)!important}
#swai .set{padding:8px;border-bottom:1px solid var(--line,#b9c4d6);background:#fff;display:flex;flex-direction:column;gap:6px;font-size:12px}
#swai .set[hidden]{display:none}#swai .set input,#swai .set select{font:12px var(--ui,sans-serif);padding:3px 5px;border:1px solid var(--field-line,#b9c4d6);border-radius:3px}
#swai .set .k{display:flex;gap:4px;margin-top:3px}#swai .set .k [data-a=filekey]{flex:1}#swai .set .kf{font-size:11px;opacity:.7;margin-top:2px}#swai .set .k input{flex:1;min-width:0}
#swai .set p{margin:0;color:var(--ink-2,#475569)}
#swai .grip{position:absolute;top:0;right:-3px;width:6px;height:100%;cursor:ew-resize;z-index:5}
#swai .ask{display:flex;gap:6px;margin-top:6px}
#swaibtn{display:inline-flex;align-items:center;gap:6px;height:26px;border:1px solid #c2410c;background:#ea580c;color:#fff;border-radius:6px;cursor:pointer;font:600 13px var(--ui,sans-serif);padding:0 12px 0 9px;margin:0 6px;white-space:nowrap;box-shadow:0 1px 2px rgba(0,0,0,.25);flex:none}
#swaibtn:hover{background:#c2410c}#swaibtn svg{width:16px;height:16px;flex:none}
#swaibtn.on{background:var(--navy,#1e3a5f);border-color:var(--navy,#1e3a5f)}
#swai .hd button{min-width:28px;min-height:24px;font-size:13px}`;
  document.head.append(css);

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const P = el('div'); P.id = 'swai'; P.hidden = true; P.setAttribute('role', 'complementary'); P.setAttribute('aria-label', 'Claude');
  P.innerHTML = `<div class="hd"><b>Claude</b><small data-r="mode"></small><button data-a="new" type="button"></button><button data-a="set" type="button" title="Settings">⚙</button><button data-a="x" type="button" title="Close">×</button></div>
<div class="set" hidden>
  <p data-r="how"></p>
  <label data-r="keyl"></label><div class="k"><input data-r="key" type="password" autocomplete="off" spellcheck="false" placeholder="sk-ant-..."><button data-a="savekey" type="button"></button><button data-a="delkey" type="button"></button></div><div class="k"><button data-a="filekey" type="button"></button><input data-r="keyfile" type="file" accept=".txt,text/plain" hidden></div><div class="kf" data-r="kfinfo"></div><button type="button" data-a="kfre" hidden></button>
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
  const btn = el('button'); btn.id = 'swaibtn'; btn.type = 'button';
  { const ns = 'http://www.w3.org/2000/svg', sv = document.createElementNS(ns, 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('aria-hidden', 'true');
    const pa = document.createElementNS(ns, 'path'); pa.setAttribute('d', 'M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'); pa.setAttribute('fill', 'none'); pa.setAttribute('stroke', 'currentColor'); pa.setAttribute('stroke-width', '2'); pa.setAttribute('stroke-linejoin', 'round');
    const dt = document.createElementNS(ns, 'path'); dt.setAttribute('d', 'M8 10.5h.01M12 10.5h.01M16 10.5h.01'); dt.setAttribute('stroke', 'currentColor'); dt.setAttribute('stroke-width', '3'); dt.setAttribute('stroke-linecap', 'round');
    sv.append(pa, dt); btn.append(sv, el('span', 'bl', 'Claude')); }
  // V230 대표님 12/11 "Claude 로 작업은 위에": 위쪽 문서 탭 줄 오른쪽(작업대 아이콘 앞). 없으면 예전처럼 상태줄
  const placeBtn = () => { const wb = $('#wbs'), tb = $('#tabbar'); if (tb && wb && wb.parentNode === tb) { if (btn.nextSibling !== wb) tb.insertBefore(btn, wb); return; } const power = $('#power'); if (power && power.parentNode) power.parentNode.insertBefore(btn, power); else ($('#status') || document.body).append(btn); };
  // V232 대표님 12/11 17:20 "Claude 로 작업 단추 없애라": 단추는 화면에 넣지 않음(크롬 오른쪽 위 Claude 아이콘으로 씀). 고급 API 옆 창은 SWClaude.open() 으로만
  if (LS.get('btn') === '1') { placeBtn(); const tb = $('#tabbar'); if (tb) new MutationObserver(() => { if (!btn.isConnected) placeBtn(); }).observe(tb, { childList: true }); }
  const relayout = () => { requestAnimationFrame(() => dispatchEvent(new Event('resize'))); };
  const show = on => { P.hidden = !on; btn.classList.toggle('on', on); LS.set('open', on ? '1' : null); relayout(); if (on) { refreshMode(); setTimeout(() => { IN.focus(); if (mode() === 'none' && sampleChecked) chromeCard(); }, 0); } };
  // V230 대표님 12/11 "크롬처럼 옆에 창이 열리게": 단추 = 옆 Claude 창 열기·닫기 (안내 작은 창 아님)
  // V231 대표님 12/11 17:00 "API 대화 창 말고, 로그인해서 쓰는 Claude 창이 오른쪽에 뜨게": 
  //  - claude.ai 안(아티팩트)이면 구독 Claude 가 이 창에서 바로 → 옆 창
  //  - 그 밖(홈페이지·설치판)은 로그인한 claude.ai 를 화면 오른쪽에 붙인 작은 창으로 엶. API 키 창은 Shift+클릭(고급)으로만
  btn.onclick = e => {
    if (!P.hidden) { LS.set('panel', null); return show(false); }
    if ((e && e.shiftKey) || (sample && sampleTools)) { LS.set('panel', '1'); return show(true); }
    openClaudeSide();
  };   // V226.2 대표님: 옆 API 대화 창이 아니라 크롬의 Claude 가 기본 → 단추는 시작 안내 작은 창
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
    A('kfre').textContent = T('키 파일 다시 읽기 (한 번 허용)', 'Re-read key file (allow once)'); A('filekey').textContent = T('파일에서 키 불러오기 (.txt)', 'Load key from file (.txt)'); A('filekey').title = T('키를 적어 둔 txt 파일을 한 번 고르면 이 브라우저에 저장합니다. 키 글은 화면·기록에 나오지 않습니다.', 'Pick the txt file holding your key once; it is stored in this browser and never shown or logged.'); kfInfo();
    R('keyl').textContent = T('본인 Anthropic API 키 (이 브라우저에만 저장, 사용한 만큼 결제)', 'Your Anthropic API key (kept in this browser only, billed per use)');
    R('modell').textContent = T('모델', 'Model'); R('model').options[0].textContent = T('자동 (구독: 기본 / 키: Opus 5.5)', 'Auto (plan: default / key: Opus 5.5)');
    R('confl').textContent = T('지우기 명령은 실행 전에 물어보기', 'Ask before delete commands');
    IN.placeholder = T('예) 100×50 판 두께 10 만들고 모서리 R3 필렛', 'e.g. make a 100×50 plate, 10 thick, fillet R3');
    R('hint').textContent = T('Enter 보내기 · Shift+Enter 줄바꿈', 'Enter to send · Shift+Enter newline');
    btn.querySelector('.bl').textContent = T('Claude 로 작업', 'Work with Claude'); btn.title = T('옆에 Claude 창 열기·닫기', 'Open or close the Claude side panel');
    refreshMode();
  };
  addEventListener('sw-lang', texts);

  R('model').value = LS.get('model') || 'auto';
  R('model').onchange = () => LS.set('model', R('model').value);
  R('confirm').checked = LS.get('confirm') !== '0';
  R('confirm').onchange = () => LS.set('confirm', R('confirm').checked ? '1' : '0');
  A('savekey').onclick = () => { const raw = R('key').value; const v = keyFromText(raw.replace(/^\uFEFF/, '').replace(/^\s*(ANTHROPIC_API_KEY\s*[=:]\s*)?/i, '').replace(/["'`]/g, '')); if (!v) { if (raw.trim()) sys(T('붙여 넣은 글에서 API 키(sk-ant-…)를 찾지 못했습니다. 키 전체를 복사했는지 확인해 주세요.', 'No API key (sk-ant-…) found in what you pasted.')); return; } LS.set('key', v); LS.set('keyfile', null); kfHandle = null; idb('del'); kfInfo(); R('key').value = ''; client = null; SET.hidden = true; refreshMode(); sys(T('API 키를 이 브라우저에 저장했습니다.', 'API key saved in this browser.')); };
  A('delkey').onclick = () => { LS.set('key', null); LS.set('keyfile', null); kfHandle = null; idb('del'); kfInfo(); R('key').value = ''; client = null; refreshMode(); sys(T('API 키를 지웠습니다.', 'API key deleted.')); };
  // ── 키 파일(txt) 불러오기: 키 글은 화면·기록·외부 어디에도 내보내지 않음 ──
  function keyFromText(t) {
    const m = String(t || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').match(/sk-ant-[A-Za-z0-9_\-]{6,}/);
    if (m) return m[0];
    const line = String(t || '').split(/\r?\n/).map(x => x.trim()).find(x => x && !x.startsWith('#'));
    return line && line.length >= 8 && line.length <= 400 && !/\s/.test(line) ? line : '';
  }
  function idb(op, val) {   // 파일 핸들(내용 아님)을 기억해 키가 바뀌면 다시 읽음
    return new Promise(ok => {
      try {
        const rq = indexedDB.open('swai', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('h');
        rq.onerror = () => ok(null);
        rq.onsuccess = () => {
          try {
            const tx = rq.result.transaction('h', op === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('h');
            const r = op === 'get' ? st.get('keyfile') : op === 'put' ? st.put(val, 'keyfile') : st.delete('keyfile');
            r.onsuccess = () => ok(op === 'get' ? r.result || null : true); r.onerror = () => ok(null);
          } catch (e) { ok(null); }
        };
      } catch (e) { ok(null); }
    });
  }
  let kfHandle = null;
  function kfInfo() { const n = LS.get('keyfile'), k = LS.get('key'); R('kfinfo').textContent = (k ? T('저장된 키: 끝 ', 'Saved key: ends ') + k.slice(-4) + T(' (이 컴퓨터에 계속 보관, 새 판이 나와도 유지)', ' (kept on this computer across updates)') : T('저장된 키 없음', 'No key saved')) + (n ? T(' · 키 파일: ', ' · key file: ') + n : ''); }
  function takeKey(text, name, quiet) {
    const k = keyFromText(text);
    if (!k) { if (!quiet) sys(T('파일에서 API 키(sk-ant-…)를 찾지 못했습니다.', 'No API key (sk-ant-…) found in that file.')); return false; }
    const changed = k !== LS.get('key');
    LS.set('key', k); LS.set('keyfile', name || 'key.txt'); if (changed) client = null;
    kfInfo(); refreshMode();
    if (!quiet) { SET.hidden = true; sys(T('키 파일 "' + name + '" 에서 API 키를 불러와 이 브라우저에 저장했습니다.', 'API key loaded from "' + name + '" and saved in this browser.')); }
    else if (changed) sys(T('키 파일이 바뀌어 새 키로 바꿨습니다.', 'Key file changed; using the new key.'));
    return true;
  }
  A('filekey').onclick = async () => {
    if (typeof window.showOpenFilePicker === 'function') {
      try {
        const [h] = await window.showOpenFilePicker({ multiple: false });
        const file = await h.getFile();
        if (file.size > 4096) { sys(T('파일이 너무 큽니다(키 파일은 한 줄 txt).', 'File too large (expected a one-line txt).')); return; }
        if (takeKey(await file.text(), file.name)) { kfHandle = h; idb('put', h); }
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; }   // 틀 안 등에서 막히면 아래 옛 방식
    }
    R('keyfile').value = ''; R('keyfile').click();
  };
  R('keyfile').onchange = async () => {
    const file = R('keyfile').files && R('keyfile').files[0]; if (!file) return;
    if (file.size > 4096) { sys(T('파일이 너무 큽니다(키 파일은 한 줄 txt).', 'File too large (expected a one-line txt).')); return; }
    takeKey(await file.text(), file.name); R('keyfile').value = ''; kfHandle = null; idb('del');
  };
  async function refreshKeyFile() {   // 보낼 때마다: 허락이 살아 있으면 파일을 다시 읽어 키가 바뀌었는지 봄(묻는 창은 띄우지 않음)
    if (!LS.get('keyfile')) return;
    const h = kfHandle || await idb('get'); if (!h || !h.queryPermission) return;
    try { if (await h.queryPermission({ mode: 'read' }) !== 'granted') return; const f = await h.getFile(); if (f.size <= 4096) takeKey(await f.text(), f.name, true); } catch (e) {}
  }  // 시작할 때: 저장소를 지워지지 않게 부탁하고, 비어 있으면 IndexedDB 에서 키를 되살리고, 키 파일은 허락이 살아 있으면 다시 읽는다
  const keyBoot = (async () => {
    try { if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch (e) {}
    for (const k of Object.keys(KEEP)) { const a = LS.get(k), b = await KV('get', KEEP[k]); if (!a && b) { try { localStorage.setItem('swai.' + k, b); } catch (e) {} } else if (a && a !== b) KV('put', KEEP[k], a); }
    const h = await idb('get'); if (h) { kfHandle = h; let st = 'denied'; try { st = await h.queryPermission({ mode: 'read' }); } catch (e) {}
      if (st === 'granted') await refreshKeyFile(); else if (st === 'prompt' && !LS.get('key')) R('kfre').hidden = false; }
    kfInfo(); refreshMode();
  })();
  A('kfre').onclick = async () => { const h = kfHandle || await idb('get'); if (!h) return; try { if ((await h.requestPermission({ mode: 'read' })) === 'granted') { const f = await h.getFile(); takeKey(await f.text(), f.name); R('kfre').hidden = true; } } catch (e) { sys(T('키 파일을 다시 읽지 못했습니다. "파일에서 키 불러오기"로 다시 골라 주세요.', 'Could not re-read the key file; pick it again.')); } };


  // ------------------------------------------------------------------ 대화 칸
  const scroll = () => { LOG.scrollTop = LOG.scrollHeight; };
  const hideCmdLog = () => { const c = document.getElementById('swcmdlog'); if (c) c.hidden = true; };
  const bubble = (cls, txt) => { const d = el('div', 'm ' + cls); const t = el('div', '', txt); d.append(t); LOG.append(d); scroll(); return { d, t }; };
  const sys = txt => bubble('s', txt);
  // 답 글의 **굵게**·`코드`·목록·제목을 보기 좋게 (글은 textContent 로만 넣음)
  const md = (t, text) => { t.textContent = ''; String(text || '').split('\n').forEach(line => { const d = el('div', 'ln'); let L = line;
      const h = /^\s{0,3}#{1,4}\s+/.exec(L); if (h) { L = L.slice(h[0].length); d.style.fontWeight = '700'; }
      if (!L.trim()) { d.style.height = '6px'; t.append(d); return; }
      const li = /^(\s*)([-*•]|\d+[.)])\s+/.exec(L); if (li) { d.style.paddingLeft = (li[1].length * 6 + 14) + 'px'; d.style.textIndent = '-10px'; L = (/\d/.test(li[2]) ? li[2] + ' ' : '• ') + L.slice(li[0].length); }
      L.split(/(\*\*[^*]+\*\*|`[^`]+`)/).forEach(p => { if (!p) return; if (/^\*\*[^*]+\*\*$/.test(p)) d.append(el('b', '', p.slice(2, -2))); else if (/^`[^`]+`$/.test(p)) d.append(el('code', '', p.slice(1, -1))); else d.append(document.createTextNode(p)); });
      t.append(d); }); };
  const uiLog = (b, name, i, r) => { let box = b.d.lastElementChild; if (!box || !box.classList.contains('ui')) { box = el('div', 'run ui'); b.d.append(box); }
    const d = i || {}; const t = name === 'click' ? 'click ' + (d.ref != null ? '[' + d.ref + ']' : d.x + ',' + d.y) + (d.button && d.button !== 'left' ? ' ' + d.button : '') : name === 'drag' ? 'drag ' + d.x1 + ',' + d.y1 + ' → ' + d.x2 + ',' + d.y2 : name === 'menu' ? 'menu ' + (d.path || []).join(' > ') : name === 'type' ? 'type [' + d.ref + '] ' + String(d.text).slice(0, 30) : name === 'key' ? 'key ' + d.key : name === 'use_files' ? 'files ' + (d.paths || []).join(', ').slice(0, 80) : name;
    box.append(el('div', '', '• ' + t)); while (box.children.length > 12) box.firstChild.remove(); scroll(); };
  const runBox = (b, lines) => { const box = el('div', 'run'); lines.forEach(l => { const r = el('div'); r.append(el('span', l.ok ? 'ok' : 'er', (l.ok ? 'OK ' : 'ERR ')), document.createTextNode(l.line + (l.msg ? ' → ' + l.msg : '') + (l.created && l.created.length ? '  [+ ' + l.created.join(', ') + ']' : ''))); box.append(r); }); b.d.append(box); scroll(); };

  // ------------------------------------------------------------------ 연결 길 고르기
  let sample = null, sampleTools = false, sampleImages = false, sampleChecked = false;
  const sampleReady = (async () => {
    try {
      if (!window.claude || typeof claude.use !== 'function') return;
      const s = await claude.use('sample'); if (!s) return;
      const lim = await s.limits().catch(() => null);
      sample = s; sampleTools = !!(lim && lim.tools); sampleImages = !!(lim && lim.images);
    } catch (e) {} finally { sampleChecked = true; refreshMode(); }
  })();
  function mode() { return (sample && sampleTools) ? 'plan' : LS.get('key') ? 'key' : 'none'; }
  function refreshMode() {
    if (!R('mode')) return;
    const m = mode();
    if (m === 'none' && sampleChecked && !P.hidden) setTimeout(() => chromeCard(), 0);
    R('mode').textContent = m === 'plan' ? T('구독으로 연결', 'via your Claude plan') : m === 'key' ? T('API 키로 연결', 'via API key') : T('크롬 Claude 로 쓰기', 'use Claude in Chrome');
    R('how').textContent = m === 'plan'
      ? T('지금은 claude.ai(또는 Claude 데스크톱 앱) 안이라 API 키 없이 대표님 Claude 구독 사용량으로 작동합니다. 처음 보낼 때 "허용" 창이 한 번 뜹니다.', 'Running inside Claude: uses your Claude plan, no API key. You will be asked to allow it once.')
      : m === 'none' ? T('기본은 크롬의 Claude(Claude in Chrome 확장)로 씁니다. 구독으로 작동하고 키가 필요 없습니다. API 키는 이 대화 창을 따로 쓰고 싶을 때만 넣으세요(사용한 만큼 결제).', 'Recommended: use Claude in Chrome (your plan, no key). An API key is only for this panel (billed per use).')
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
      const r = await SW.run(text, { via: 'ai' });
      runBox(b, r.lines || []); hideCmdLog();
      const out = (r.lines || []).map(l => (l.ok ? 'OK ' : 'ERR ') + l.line + ' -> ' + (l.msg || '') + (l.created && l.created.length ? ' [created: ' + l.created.join(', ') + ']' : ''));
      if (!out.length) out.push((r.ok ? 'OK ' : 'ERR ') + (r.msg || ''));
      const s = stateObj();
      out.push('workbench=' + s.workbench + ' tree=' + JSON.stringify(s.tree.slice(-40)));
      return out.join('\n').slice(0, 30000);
    }
    if (UI_TOOLS.some(t => t.name === name)) { const r = await uiExec(name, input, b); uiLog(b, name, input, r); return r; }
    throw new Error('unknown tool ' + name);
  };
  // ------------------------------------------------------------------ 화면 도구 (V223): Claude in Chrome 처럼 화면을 보고, 누르고, 끌고, 글을 넣는다
  //   사람이 화면으로 하는 일은 모두 대화 창 Claude 도 할 수 있게. 실제 사람 입력처럼 신호를 만들어 원래 화면 코드가 그대로 받는다
  const sleep = ms => new Promise(z => setTimeout(z, ms));
  const frames = n => new Promise(z => { const f = () => (--n <= 0 ? z() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  let REFS = new Map();   // ref 번호 → 요소 (마지막 look 기준)
  const VIEW = () => $('#view');
  const vis = e => { const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return null;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < .05) return null;
    const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)), top = document.elementFromPoint(cx, cy);
    if (!top || !(top === e || e.contains(top) || top.contains(e))) return null; return r; };
  const isAct = e => { const t = e.tagName; if (/^(BUTTON|INPUT|SELECT|TEXTAREA|A|SUMMARY)$/.test(t)) return true;
    const ro = e.getAttribute('role'); if (ro && /^(button|menuitem|menuitemcheckbox|tab|option|checkbox|radio|treeitem|link|switch)$/.test(ro)) return true;
    if (e.onclick || e.onpointerdown || e.onmousedown || e.hasAttribute('tabindex') || e.dataset.n || e.dataset.a || e.dataset.m) return true;
    return getComputedStyle(e).cursor === 'pointer'; };
  const labelOf = e => {
    let s = e.getAttribute('aria-label') || e.dataset.en || '';
    const own = (e.innerText || '').trim().replace(/\s+/g, ' ');
    if (own && own !== s) s = s ? s + ' | ' + own : own;
    if (!s) s = e.title || e.getAttribute('placeholder') || (e.dataset.n ? 'icon:' + e.dataset.n : '') || (e.querySelector('img') ? 'icon:' + (e.querySelector('img').getAttribute('src') || '').replace(/^.*\/|\.svg.*$/g, '') : '');
    if (e.title && s.indexOf(e.title) < 0) s += ' (tip: ' + e.title.slice(0, 60) + ')';
    return s.slice(0, 90); };
  const areaOf = e => { const d = e.closest('.dlg,[role=dialog]'); if (d) { const h = d.querySelector('.hd,.title,h1,h2,h3'); return 'dialog' + (h ? ' "' + (h.innerText || '').trim().slice(0, 40) + '"' : ''); }
    if (e.closest('.menu')) return 'menu'; if (e.closest('#menubar')) return 'menubar'; if (e.closest('#tree')) return 'tree'; if (e.closest('#status')) return 'statusbar';
    const p = e.closest('[id]'); return p && p !== document.body ? '#' + p.id : ''; };
  const outline = () => {
    REFS = new Map(); const lines = [], seen = new Set(); let n = 0;
    for (const e of document.body.querySelectorAll('*')) {
      if (n >= 400) { lines.push('… (more elements not listed)'); break; }
      if (P.contains(e) || e === btn || btn.contains(e)) continue;
      if (/^(CANVAS|SCRIPT|STYLE|svg|path|OPTION)$/i.test(e.tagName)) continue;
      if (!isAct(e)) continue;
      const anc = e.parentElement && e.parentElement.closest('*'); let inside = false; for (let a = e.parentElement; a; a = a.parentElement) if (seen.has(a)) { inside = !/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName); break; }
      if (inside) continue;
      const r = vis(e); if (!r) continue;
      seen.add(e); n++; REFS.set(n, e);
      let d = `[${n}] ${e.tagName.toLowerCase()}${e.type && e.tagName === 'INPUT' ? ':' + e.type : ''} "${labelOf(e)}"`;
      if (/^(INPUT|TEXTAREA)$/.test(e.tagName) && e.type !== 'password' && e.type !== 'file') d += e.type === 'checkbox' || e.type === 'radio' ? (e.checked ? ' [checked]' : ' [unchecked]') : ` value="${String(e.value).slice(0, 60)}"`;
      if (e.tagName === 'SELECT') d += ` value="${e.value}" options=[${[...e.options].slice(0, 15).map(o => o.textContent.trim()).join(' / ')}]`;
      if (e.disabled || e.classList.contains('dis') || e.getAttribute('aria-disabled') === 'true') d += ' (disabled)';
      if (e.classList.contains('on') || e.getAttribute('aria-pressed') === 'true') d += ' (active)';
      d += ` @${Math.round(r.left + r.width / 2)},${Math.round(r.top + r.height / 2)} ${areaOf(e)}`;
      lines.push(d);
    }
    return lines; };
  // 3D 화면 그림: 엔진은 바뀔 때만 그리고, 캔버스는 그린 그 프레임에만 읽힌다 → 몇 프레임 동안 잉크가 있는 그림을 기다린다
  const shotCv = document.createElement('canvas'), shotG = shotCv.getContext('2d', { willReadFrequently: true });
  const inked = c => { try { const w = 64, h = 40; shotCv.width = w; shotCv.height = h; shotG.drawImage(c, 0, 0, w, h); const d = shotG.getImageData(0, 0, w, h).data; for (let i = 0; i < d.length; i += 4 * 7) if (d[i + 3] && d[i] + d[i + 1] + d[i + 2] > 24) return true; } catch (e) {} return false; };
  const viewShot = async (maxW) => {
    const v = VIEW(); if (!v) return null; const r = v.getBoundingClientRect(); if (r.width < 40) return null;
    const k = Math.min(1, (maxW || 1100) / r.width), w = Math.round(r.width * k), h = Math.round(r.height * k);
    const cvs = [...v.querySelectorAll('canvas')].filter(c => c.width && vis(c) !== null || c.width && c.getBoundingClientRect().width > 40);
    for (let i = 0; i < 40; i++) {
      await frames(1);
      const ink = cvs.filter(inked);
      if (ink.length || i === 39) {
        shotCv.width = w; shotCv.height = h; shotG.fillStyle = getComputedStyle(v).backgroundColor || '#6f86b5'; shotG.fillRect(0, 0, w, h);
        for (const c of cvs) { const cr = c.getBoundingClientRect(); try { shotG.drawImage(c, (cr.left - r.left) * k, (cr.top - r.top) * k, cr.width * k, cr.height * k); } catch (e) {} }
        return { url: shotCv.toDataURL('image/jpeg', .75), k, w, h, vw: Math.round(r.width), vh: Math.round(r.height) };
      }
      if (i === 6 || i === 20) try { SW.send({ t: 'drag', dx: 0, dy: 0, buttons: 1, ts: performance.now() }); } catch (e) {}   // 그림이 없으면 한 번 더 그리게
    }
    return null; };
  const brief = () => { const s = stateObj(); const dl = [...document.querySelectorAll('.dlg,[role=dialog]')].filter(d => vis(d)).map(d => ((d.querySelector('.hd,.title,h1,h2,h3') || d).innerText || '').trim().split('\n')[0].slice(0, 50));
    const mn = [...document.querySelectorAll('.menu')].filter(m => vis(m)).length;
    return `workbench=${s.workbench} status="${s.status_message}" selection=${JSON.stringify(s.selection.slice(0, 12))}` + (dl.length ? ` open_dialogs=${JSON.stringify(dl)}` : '') + (mn ? ` open_menus=${mn}` : '') + ` tree_count=${s.tree.length}`; };
  const look = async (inp) => {
    const v = VIEW(), vr = v && v.getBoundingClientRect();
    const out = ['# Screen ' + innerWidth + 'x' + innerHeight + ' CSS px. ' + brief()];
    if (vr) out.push(`3D/2D view area: left=${Math.round(vr.left)} top=${Math.round(vr.top)} width=${Math.round(vr.width)} height=${Math.round(vr.height)}. view_click/view_drag x,y are measured inside this area (0,0 = its top-left), the same pixels as the screenshot.`);
    out.push('Model tree: ' + JSON.stringify(stateObj().tree));
    out.push('# Clickable elements (use ref with click/type):', ...outline());
    const res = { text: out.join('\n').slice(0, 24000) };
    if (!(inp && inp.image === false)) { const s = await viewShot(1100); if (s) { res.image = s.url; res.text += `\n# Screenshot of the view area attached (${s.w}x${s.h} image; image px × ${(1 / s.k).toFixed(3)} = view px).`; } }
    return res; };
  // 신호 만들기: setPointerCapture 는 진짜 포인터가 아니면 오류 → 그동안만 빈 함수로
  const withCap = fn => { const P1 = Element.prototype.setPointerCapture, P2 = Element.prototype.releasePointerCapture; Element.prototype.setPointerCapture = function () {}; Element.prototype.releasePointerCapture = function () {}; try { return fn(); } finally { Element.prototype.setPointerCapture = P1; Element.prototype.releasePointerCapture = P2; } };
  const BTN = { left: [0, 1], middle: [1, 4], right: [2, 2] };
  const ptr = (t, type, x, y, b, bs, m) => withCap(() => { try { t.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: b, buttons: bs, clientX: x, clientY: y, screenX: x, screenY: y, bubbles: true, cancelable: true, composed: true, view: window, ctrlKey: !!m.ctrl, shiftKey: !!m.shift, altKey: !!m.alt, metaKey: !!m.meta })); } catch (e) {} });
  const mouse = (t, type, x, y, b, bs, m, detail) => t.dispatchEvent(new MouseEvent(type, { button: b, buttons: bs, clientX: x, clientY: y, screenX: x, screenY: y, bubbles: true, cancelable: true, composed: true, view: window, detail: detail || 1, ctrlKey: !!m.ctrl, shiftKey: !!m.shift, altKey: !!m.alt, metaKey: !!m.meta }));
  const clickAt = async (x, y, how, m, target) => {
    const [b, bs] = BTN[how || 'left'] || BTN.left; const t = target || document.elementFromPoint(x, y); if (!t) throw new Error('nothing at ' + x + ',' + y);
    ptr(t, 'pointerover', x, y, -1, 0, m); ptr(t, 'pointermove', x, y, -1, 0, m); mouse(t, 'mousemove', x, y, 0, 0, m);
    ptr(t, 'pointerdown', x, y, b, bs, m); mouse(t, 'mousedown', x, y, b, bs, m);
    if (t.focus && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName)) t.focus();
    await frames(1);
    ptr(t, 'pointerup', x, y, b, 0, m); mouse(t, 'mouseup', x, y, b, 0, m);
    if (b === 0) mouse(t, 'click', x, y, 0, 0, m); else if (b === 2) { const t2 = document.elementFromPoint(x, y) || t; if (!(t2.closest && t2.closest('#view'))) mouse(t2, 'contextmenu', x, y, 2, 0, m); }
    else mouse(t, 'auxclick', x, y, 1, 0, m);
    return t; };
  const dragAt = async (x1, y1, x2, y2, how, m) => {
    const [b, bs] = BTN[how || 'left'] || BTN.left; const t = document.elementFromPoint(x1, y1); if (!t) throw new Error('nothing at start point');
    ptr(t, 'pointermove', x1, y1, -1, 0, m); ptr(t, 'pointerdown', x1, y1, b, bs, m); mouse(t, 'mousedown', x1, y1, b, bs, m);
    const N = Math.max(6, Math.min(30, Math.round(Math.hypot(x2 - x1, y2 - y1) / 12)));
    for (let i = 1; i <= N; i++) { const x = x1 + (x2 - x1) * i / N, y = y1 + (y2 - y1) * i / N; ptr(t, 'pointermove', x, y, -1, bs, m); const o = document.elementFromPoint(x, y) || t; mouse(o, 'mousemove', x, y, b, bs, m); await frames(1); }
    ptr(t, 'pointerup', x2, y2, b, 0, m); mouse(document.elementFromPoint(x2, y2) || t, 'mouseup', x2, y2, b, 0, m); };
  const refEl = ref => { const e = REFS.get(+ref); if (!e || !e.isConnected) throw new Error('ref ' + ref + ' is gone; call look again'); return e; };
  const center = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const toPage = (x, y) => { const r = VIEW().getBoundingClientRect(); return [r.left + (+x || 0), r.top + (+y || 0)]; };
  const setVal = (e, v) => { const pr = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; const d = Object.getOwnPropertyDescriptor(pr, 'value'); d.set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
  const keyEv = (t, type, k, m) => t.dispatchEvent(new KeyboardEvent(type, { key: k, code: k.length === 1 ? (/[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : /\d/.test(k) ? 'Digit' + k : '') : k, bubbles: true, cancelable: true, composed: true, ctrlKey: !!m.ctrl, shiftKey: !!m.shift, altKey: !!m.alt, metaKey: !!m.meta }));
  const pressKey = (k, m) => { const t = (document.activeElement && document.activeElement !== document.body && !P.contains(document.activeElement)) ? document.activeElement : document.body; keyEv(t, 'keydown', k, m); keyEv(t, 'keyup', k, m); };
  const after = async (ms) => { await sleep(ms || 350); await frames(2); return brief(); };
  const menuPath = async path => {
    if (!Array.isArray(path) || !path.length) throw new Error('path must be a list like ["File","Open..."]');
    const norm = s => String(s || '').replace(/\s+/g, ' ').replace(/[.…]+$/, '').trim().toLowerCase();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await frames(1);
    const top = [...document.querySelectorAll('#menubar .mbtn')].find(b => norm(b.dataset.m) === norm(path[0]) || norm(b.innerText) === norm(path[0]) || norm(b.innerText).startsWith(norm(path[0])));
    if (!top) throw new Error('menu "' + path[0] + '" not found. Menus: ' + [...document.querySelectorAll('#menubar .mbtn')].map(b => b.dataset.m || b.innerText).join(', '));
    await clickAt(...center(top), 'left', {}, top); await frames(2);
    for (let i = 1; i < path.length; i++) {
      const menus = [...document.querySelectorAll('.menu')].filter(m => vis(m)); const m = menus[menus.length - 1];
      if (!m) throw new Error('menu did not open at "' + path[i - 1] + '"');
      const items = [...m.children].filter(x => !x.classList.contains('msep'));
      const txt = x => [x.dataset.en, x.getAttribute('aria-label'), (x.innerText || '').split('\n')[0]].filter(Boolean).map(norm);
      const it = items.find(x => txt(x).some(t => t === norm(path[i]))) || items.find(x => txt(x).some(t => t.startsWith(norm(path[i]))));
      if (!it) throw new Error('item "' + path[i] + '" not found. Items here: ' + items.map(x => (x.dataset.en || (x.innerText || '').split('\n')[0]).trim()).filter(Boolean).join(' / '));
      if (i < path.length - 1) { it.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); it.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true })); it.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })); await frames(2);
        if ([...document.querySelectorAll('.menu')].filter(x => vis(x)).length <= menus.length) { await clickAt(...center(it), 'left', {}, it); await frames(2); } }
      else await clickAt(...center(it), 'left', {}, it);
    }
  };

  // ---- 파일·폴더: 처음 한 번은 대표님이 [폴더 고르기] 를 눌러야 함(브라우저 보안). 그 뒤 Claude 가 폴더 안 파일을 골라 화면의 파일 창에 넣는다
  let QUEUE = null;
  // 화면의 파일 창(숨은 input 또는 showOpenFilePicker)을 가로채, 줄 세운 파일을 넣는다
  const fileInputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file' && QUEUE && QUEUE.items.length && Date.now() < QUEUE.until) {
      const take = this.multiple ? QUEUE.items.splice(0) : QUEUE.items.splice(0, 1); const dt = new DataTransfer(); take.forEach(x => dt.items.add(x.file)); this.files = dt.files;
      QUEUE.used = (QUEUE.used || 0) + take.length; setTimeout(() => { this.dispatchEvent(new Event('input', { bubbles: true })); this.dispatchEvent(new Event('change', { bubbles: true })); }, 0); return;
    }
    return fileInputClick.call(this); };
  HTMLInputElement.prototype.click.__orig = fileInputClick;
  if (typeof window.showOpenFilePicker === 'function') { const sofp = window.showOpenFilePicker; window.showOpenFilePicker = function (o) {
    if (QUEUE && QUEUE.items.length && Date.now() < QUEUE.until) { const multi = o && o.multiple; const take = multi ? QUEUE.items.splice(0) : QUEUE.items.splice(0, 1); QUEUE.used = (QUEUE.used || 0) + take.length;
      if (take.every(x => x.handle)) return Promise.resolve(take.map(x => x.handle));
      QUEUE.items.unshift(...take); QUEUE.used -= take.length; return Promise.reject(new TypeError('use file input'));   // 핸들이 없으면 숨은 input 길로 (bridge 가 그쪽으로 다시 감)
    } return sofp.apply(this, arguments); }; }
  // 여러 폴더를 기억한다(대표님 12/11: "한 폴더에 묶이면 안 된다, 모르는 폴더면 창을 띄워 골라 달라고 해야지").
  //   ROOTS = 대표님이 한 번이라도 고른 폴더들(핸들은 IndexedDB 'folders'), CUR = 마지막으로 쓴 폴더(뿌리 + 하위 경로)
  let ROOTS = null, CUR = null;
  const FSOK = (() => { try { return typeof window.showDirectoryPicker === 'function' && window.self === window.top; } catch (e) { return false; } })();
  const idbK = (op, key, val) => new Promise(ok => { try { const rq = indexedDB.open('swai', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('h'); rq.onerror = () => ok(null);
    rq.onsuccess = () => { try { const tx = rq.result.transaction('h', op === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('h'); const r = op === 'get' ? st.get(key) : op === 'put' ? st.put(val, key) : st.delete(key); r.onsuccess = () => ok(op === 'get' ? r.result || null : true); r.onerror = () => ok(null); } catch (e) { ok(null); } }; } catch (e) { ok(null); } });
  const askClick = (b, text, label) => new Promise(ok => {
    const box = el('div', 'ask'); const y = el('button', 'go', label), n = el('button', '', T('취소', 'Cancel')); y.type = n.type = 'button';
    box.append(el('span', '', text), y, n);
    if (P.hidden) { const fl = el('div'); fl.id = 'swai-float'; fl.append(el('b', '', T('Claude 가 부탁합니다', 'Claude asks'))); fl.append(box); document.body.append(fl); y.focus(); }   // 대화 창을 안 쓰면(크롬 Claude) 화면 아래에 떠서 보임
    else { b.d.append(box); scroll(); }
    const done = v => { const fl = box.closest('#swai-float'); box.remove(); if (fl) fl.remove(); pendingAsk = null; ok(v); }; pendingAsk = done;
    y.onclick = () => done(true); n.onclick = () => done(false);
  });
  const loadRoots = async () => { if (ROOTS) return ROOTS; ROOTS = [];
    let hs = await idbK('get', 'folders'); if (!Array.isArray(hs)) { const one = await idbK('get', 'folder'); hs = one ? [one] : []; }
    for (const h of hs) if (h && h.kind === 'directory') ROOTS.push({ name: h.name, h }); return ROOTS; };
  const saveRoots = () => idbK('put', 'folders', ROOTS.filter(r => r.h).map(r => r.h).slice(-12));
  const perm = async r => { if (r.files) return 'granted'; try { return await r.h.queryPermission({ mode: 'read' }); } catch (e) { return 'denied'; } };
  const regrant = async (b, r) => { if ((await perm(r)) === 'granted') return true;
    if (!(await askClick(b, T('기억해 둔 폴더 "' + r.name + '" 를 다시 읽도록 허용해 주세요.', 'Allow reading the remembered folder "' + r.name + '" again.'), T('"' + r.name + '" 열기', 'Open "' + r.name + '"')))) return false;
    try { return (await r.h.requestPermission({ mode: 'read' })) === 'granted'; } catch (e) { return false; } };
  // 크롬이 showDirectoryPicker 로는 못 여는 폴더(대표님 2027-01-02: "다운로드 폴더를 고르라는데 안 된다 — 안 되는 명령은 프로그램이 알고 있어야").
  //   크롬 원본(chrome_file_system_access_permission_context.cc)의 막는 목록: 홈·바탕 화면·문서·다운로드 폴더 "자체"와 드라이브 맨 위(그 안 하위 폴더는 됨),
  //   Windows·Program Files·AppData 는 하위까지. 이름으로만 알 수 있으므로 흔한 이름만 미리 가려내고, 나머지는 실패한 뒤에 같은 길로 돌린다.
  const BLOCKED_RE = /^(downloads?|다운로드|desktop|바탕 ?화면|documents?|my documents|문서|내 ?문서|home|홈|users?|사용자|[a-z]:|windows|program files( \(x86\))?|appdata)$/i;
  const blockedName = n => BLOCKED_RE.test(String(n || '').replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop().trim());
  const LIMITS = 'BROWSER LIMITS (this CAD is a web page; these are refused by Chrome, not by the CAD — do not retry them, use the listed way instead):\n' +
    '1. Folders: Chrome refuses to connect the Downloads, Desktop, Documents and home folders themselves and a drive root (C:\\), and anything under Windows, Program Files or AppData. Any subfolder of Downloads/Desktop/Documents works. When the user names one of the refused folders, files still works: the CAD reads it as a one-time read-only file list (Chrome words its prompt as "upload"; nothing leaves the PC), up to 1500 files, not remembered after a reload. For repeated work suggest a subfolder (e.g. Downloads/cad).\n' +
    '2. Every new folder needs one click by the user on the button the CAD shows; wait for it, do not ask twice. After a browser restart a remembered folder needs one click again.\n' +
    '3. The page cannot open a file by an absolute path (C:\\...): use files with the folder NAME the user says, then use_files. The user can also drag files onto the CAD window.\n' +
    '4. Saving and exporting from CAD commands open Chrome\'s Save dialog: the USER picks the folder and file name there (one click), you cannot set the path. Saving the same name again in this session overwrites that file without asking. Where the Save dialog is not available the file goes to the Downloads folder. So: say which file name you are saving, wait for the user, and report the name — do not claim a full path you did not get back.\n' +
    '5. A CAD tab in the background or a minimised window is paused by Chrome: if a call times out, ask the user to bring the tab to the front instead of repeating the call.\n' +
    '6. Through starcad-mcp only: draft_/cam_/office_ open and save tools and cae_solver run on the PC itself and DO take full paths; the limits above are for cad_* tools.';
  window.SWBrowserLimits = LIMITS;
  const pickByList = () => new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.webkitdirectory = true; i.multiple = true; i.style.display = 'none'; document.body.append(i);
    i.onchange = () => { const fs = [...i.files]; i.remove(); if (!fs.length) return ok(null); const r = { name: (fs[0].webkitRelativePath || '').split('/')[0] || 'folder', files: fs }; ROOTS.push(r); ok(r); };
    i.oncancel = () => { i.remove(); ok(null); }; fileInputClick.call(i); });
  let LASTPICK = '';   // 마지막 폴더 고르기가 어떻게 끝났는지(도구 답에 붙임): '' | 'list' | 'cancel'
  // 새 폴더 고르기: 대화 창에 단추를 띄움(브라우저 보안상 사람이 한 번 눌러야 함). hint = 찾는 폴더 이름
  const addRoot = async (b, hint) => {
    await loadRoots(); LASTPICK = '';
    if (hint && blockedName(hint)) {   // 크롬이 막는 폴더: 「폴더 연결」을 시도하지 않고 바로 파일 목록 읽기로
      const m = T('크롬은 "' + hint + '" 폴더 자체는 연결해 주지 않습니다(그 안의 하위 폴더는 됩니다). 대신 읽기 전용으로 엽니다 — 아래 단추를 누르고 "' + hint + '" 폴더를 고르면 크롬이 "업로드"라고 묻는데, 파일은 이 PC 밖으로 나가지 않습니다.',
        'Chrome will not connect the "' + hint + '" folder itself (its subfolders are fine). It will be opened read-only instead — press the button and choose "' + hint + '"; Chrome words its prompt as "upload", but nothing leaves this PC.');
      if (!(await askClick(b, m, T('"' + hint + '" 읽기 전용으로 열기', 'Open "' + hint + '" read-only')))) { LASTPICK = 'cancel'; return null; }
      const r = await pickByList(); LASTPICK = r ? 'list' : 'cancel'; return r;
    }
    const msg = hint ? T('"' + hint + '" 폴더가 기억한 폴더에 없습니다. 여기서 "' + hint + '" 폴더(또는 그 폴더가 들어 있는 상위 폴더)를 골라 주세요.', 'Folder "' + hint + '" is not among the remembered folders. Please choose it (or a folder that contains it) here.') : T('읽을 폴더를 골라 주세요.', 'Choose the folder to read files from.');
    if (!(await askClick(b, msg, hint ? T('"' + hint + '" 폴더 고르기', 'Choose "' + hint + '"') : T('폴더 고르기', 'Choose folder')))) return null;
    if (FSOK) {
      try { const o = { id: 'swai', mode: 'read' }; const last = ROOTS.filter(r => r.h).slice(-1)[0]; if (last) o.startIn = last.h;
        const h = await window.showDirectoryPicker(o); let same = null; for (const r of ROOTS) if (r.h && typeof r.h.isSameEntry === 'function' && await r.h.isSameEntry(h).catch(() => false)) same = r;
        if (same) return same; const r = { name: h.name, h }; ROOTS.push(r); saveRoots(); return r;
      } catch (e) {
        if (e && e.name === 'AbortError') {   // 취소했거나, 크롬이 "이 폴더를 열 수 없음"으로 막았거나(둘을 구분해 주지 않음) → 한 번만 다른 길을 권함
          const m = T('폴더가 열리지 않았습니다. 크롬이 "이 폴더를 열 수 없음"이라고 했다면(다운로드·바탕 화면·문서 폴더 자체, 드라이브 맨 위) 읽기 전용으로는 열 수 있습니다. 크롬이 "업로드"라고 묻지만 파일은 이 PC 밖으로 나가지 않습니다.',
            'The folder was not opened. If Chrome said it cannot open this folder (Downloads, Desktop, Documents themselves, or a drive root), it can still be opened read-only. Chrome words its prompt as "upload", but nothing leaves this PC.');
          if (!(await askClick(b, m, T('읽기 전용으로 열기', 'Open read-only')))) { LASTPICK = 'cancel'; return null; }
          const r = await pickByList(); LASTPICK = r ? 'list' : 'cancel'; return r;
        }
      }
    }
    const r = await pickByList(); LASTPICK = r ? 'list' : 'cancel'; return r;
  };
  const extRe = filter => filter ? new RegExp('\\.(' + String(filter).replace(/[^a-z0-9_,|]/gi, '').split(/[,|]/).filter(Boolean).join('|') + ')$', 'i') : null;
  // 한 뿌리 아래 파일 목록. path 는 뿌리 기준 상대 경로, 파일에는 webkitRelativePath = 뿌리이름/경로 를 붙임
  const walkRoot = async (r, filter, depth, under) => {
    const out = [], re = extRe(filter), base = String(under || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''), max = depth || 5;
    if (r.files) { for (const f of r.files) { const p = f.webkitRelativePath.split('/').slice(1).join('/') || f.name; if (base && !p.toLowerCase().startsWith(base.toLowerCase() + '/')) continue; if (!re || re.test(p)) out.push({ root: r, path: p, size: f.size, file: f }); if (out.length >= 1500) break; } return out; }
    let h = r.h; if (base) for (const seg of base.split('/')) { let nx = null; for await (const [nm, e] of h.entries()) if (e.kind === 'directory' && nm.toLowerCase() === seg.toLowerCase()) { nx = e; break; } if (!nx) return out; h = nx; }
    const walk = async (dh, pre, d) => { for await (const [nm, e] of dh.entries()) { if (out.length >= 1500) return;
      if (e.kind === 'directory') { if (d < max && !/^(\.|node_modules$|\$RECYCLE)/i.test(nm)) await walk(e, pre + nm + '/', d + 1); }
      else if (!re || re.test(nm)) { const f = await e.getFile(); try { if (!f.webkitRelativePath) Object.defineProperty(f, 'webkitRelativePath', { value: r.name + '/' + pre + nm }); } catch (x) {} out.push({ root: r, path: pre + nm, size: f.size, handle: e, file: f }); } } };
    await walk(h, base ? base + '/' : '', 1); return out; };
  // 폴더 이름(또는 경로)으로 찾기: 기억한 뿌리 자신, 그 안 하위 폴더(깊이 4)까지
  const findFolder = async (b, name, ask) => {
    const want = String(name || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''); const last = want.split('/').pop().toLowerCase();
    await loadRoots();
    const search = async r => { if (r.name.toLowerCase() === last || r.name.toLowerCase() === want.toLowerCase()) return { root: r, under: '' };
      if (r.files) { for (const f of r.files) { const segs = f.webkitRelativePath.split('/').slice(1, -1); const k = segs.findIndex(s => s.toLowerCase() === last); if (k >= 0) return { root: r, under: segs.slice(0, k + 1).join('/') }; } return null; }
      const bfs = [[r.h, '']]; let n = 0;
      while (bfs.length && n < 3000) { const [dh, pre] = bfs.shift(); for await (const [nm, e] of dh.entries()) { if (e.kind !== 'directory' || /^(\.|node_modules$|\$RECYCLE)/i.test(nm)) continue; n++; const p = pre ? pre + '/' + nm : nm;
        if (nm.toLowerCase() === last && (!want.includes('/') || p.toLowerCase().endsWith(want.toLowerCase()))) return { root: r, under: p }; if (p.split('/').length < 4) bfs.push([e, p]); } }
      return null; };
    for (const r of ROOTS.slice().reverse()) if ((await perm(r)) === 'granted') { const f = await search(r); if (f) return f; }
    for (const r of ROOTS.slice().reverse()) if ((await perm(r)) === 'prompt' && (r.name.toLowerCase() === last) && await regrant(b, r)) return { root: r, under: '' };
    if (!ask) return null;
    const nr = await addRoot(b, name); if (!nr) return null;
    return (await search(nr)) || { root: nr, under: '' };
  };
  const curOrPick = async (b) => { if (CUR && (await perm(CUR.root)) === 'granted') return CUR; await loadRoots();
    const r = ROOTS.slice(-1)[0]; if (r && await regrant(b, r)) return (CUR = { root: r, under: '' });
    const nr = await addRoot(b); return nr ? (CUR = { root: nr, under: '' }) : null; };
  const findFiles = async (b, names) => { const got = [];
    for (const n of names) { const k = String(n).replace(/\\/g, '/').replace(/^\/+/, ''); let f = null;
      const tryIn = async loc => { const all = await walkRoot(loc.root, null, 6, ''); const kl = k.toLowerCase(), rn = loc.root.name.toLowerCase();
        return all.find(x => x.path.toLowerCase() === kl) || all.find(x => (rn + '/' + x.path).toLowerCase() === kl) || all.find(x => (loc.under && x.path.toLowerCase() === (loc.under + '/' + k).toLowerCase())) || all.find(x => x.path.toLowerCase().endsWith('/' + kl)) || all.find(x => x.path.split('/').pop().toLowerCase() === kl.split('/').pop()); };
      if (CUR) f = await tryIn(CUR);
      if (!f) { await loadRoots(); for (const r of ROOTS.slice().reverse()) if (!f && (await perm(r)) === 'granted') f = await tryIn({ root: r, under: '' }); }
      if (!f && k.includes('/')) { const loc = await findFolder(b, k.split('/').slice(0, -1).join('/'), true); if (loc) { CUR = loc; f = await tryIn(loc); } }
      if (!f) throw new Error('file not found in the remembered folders: ' + n + '. Call files with folder:"<folder name>" to have the user choose the right folder.'); got.push(f); }
    return got; };
  const dropFiles = files => { const dt = new DataTransfer(); files.forEach(x => dt.items.add(x.file)); const t = VIEW() || document.body; const r = t.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    t.dispatchEvent(new DragEvent('dragenter', o)); t.dispatchEvent(new DragEvent('dragover', o)); t.dispatchEvent(new DragEvent('drop', o)); };

  const uiExec = async (name, i, b) => {
    i = i || {}; const m = { ctrl: i.ctrl, shift: i.shift, alt: i.alt };
    if (name === 'look') return look(i);
    if (name === 'click') {
      let x, y, t = null;
      if (i.ref != null) { t = refEl(i.ref); t.scrollIntoView && t.scrollIntoView({ block: 'nearest' }); [x, y] = center(t); }
      else if (i.x != null && i.y != null) [x, y] = toPage(i.x, i.y); else throw new Error('give ref, or x,y inside the view');
      await clickAt(x, y, i.button, m, t);
      if (i.double) { await frames(1); await clickAt(x, y, i.button, m, t); (t || document.elementFromPoint(x, y)).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 2 })); }
      return 'clicked. ' + await after(i.wait);
    }
    if (name === 'drag') { const [x1, y1] = toPage(i.x1, i.y1), [x2, y2] = toPage(i.x2, i.y2); await dragAt(x1, y1, x2, y2, i.button, m); return 'dragged. ' + await after(i.wait); }
    if (name === 'scroll') { const [x, y] = toPage(i.x, i.y); const t = document.elementFromPoint(x, y) || VIEW(); for (let k = 0; k < Math.max(1, Math.min(20, Math.abs(i.clicks || 1))); k++) { t.dispatchEvent(new WheelEvent('wheel', { deltaY: (i.clicks || 1) < 0 ? -100 : 100, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true, ctrlKey: !!i.ctrl })); await frames(1); } return 'scrolled. ' + await after(); }
    if (name === 'type') {
      let e = i.ref != null ? refEl(i.ref) : document.activeElement;
      if (!e || !/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || P.contains(e)) throw new Error('give the ref of an input box (from look)');
      e.focus(); if (e.tagName === 'SELECT') { const o = [...e.options].find(o => o.value === i.text || o.textContent.trim() === i.text); if (!o) throw new Error('option not found'); setVal(e, o.value); }
      else if (e.type === 'checkbox' || e.type === 'radio') { const want = /^(1|true|on|yes|check)/i.test(String(i.text)); if (e.checked !== want) e.click(); }
      else setVal(e, String(i.text));
      if (i.enter) { keyEv(e, 'keydown', 'Enter', {}); keyEv(e, 'keyup', 'Enter', {}); }
      return 'typed. ' + await after(i.wait);
    }
    if (name === 'key') { const parts = String(i.key || '').split('+'); const k = parts.pop(); const mm = { ctrl: parts.some(p => /ctrl|control/i.test(p)), shift: parts.some(p => /shift/i.test(p)), alt: parts.some(p => /alt/i.test(p)) }; pressKey(k === 'Space' ? ' ' : k, mm); return 'pressed ' + i.key + '. ' + await after(i.wait); }
    if (name === 'menu') { await menuPath(i.path); return 'menu chosen: ' + i.path.join(' > ') + '. ' + await after(i.wait || 500); }
    if (name === 'wait') { await sleep(Math.min(15000, +i.ms || 1000)); return await after(1); }
    if (name === 'files') {
      const act = i.action || 'list';
      if (act === 'folders') { await loadRoots(); const rows = []; for (const r of ROOTS) rows.push(r.name + ' (' + (await perm(r)) + ')'); return 'Remembered folders: ' + (rows.join(', ') || 'none') + (CUR ? '\nCurrent: ' + CUR.root.name + (CUR.under ? '/' + CUR.under : '') : ''); }
      let loc;
      if (act === 'choose_folder') { const nr = await addRoot(b, i.folder || ''); if (!nr) return 'The user did not choose a folder.' + ' Do not ask for the same folder again. Chrome cannot connect Downloads, Desktop, Documents, the home folder or a drive root with the folder button (subfolders are fine); for those the CAD offers a read-only open instead. Other ways: ask the user for a subfolder name, or have them drag the files onto the CAD window.'; loc = (i.folder && await findFolder(b, i.folder, false)) || { root: nr, under: '' }; }
      else if (i.folder) { loc = await findFolder(b, i.folder, true); if (!loc) return 'The user did not choose the folder "' + i.folder + '".' + ' Do not ask for the same folder again. Chrome cannot connect Downloads, Desktop, Documents, the home folder or a drive root with the folder button (subfolders are fine); for those the CAD offers a read-only open instead. Other ways: ask the user for a subfolder name, or have them drag the files onto the CAD window.'; }
      else { loc = await curOrPick(b); if (!loc) return 'The user did not choose a folder.'; }
      CUR = loc;
      const list = await walkRoot(loc.root, i.filter, i.depth, loc.under);
      const label = loc.root.name + (loc.under ? '/' + loc.under : '');
      const how = loc.root.files ? ' [read-only file list: Chrome does not connect this folder itself; it is not remembered after a reload and new files need the user to open it again]' : '';
      return 'Folder "' + label + '"' + how + ': ' + list.length + ' files' + (list.length >= 1500 ? ' (first 1500)' : '') + '. Paths below are relative to the root folder "' + loc.root.name + '"; pass them to use_files as shown.\n' + list.map(x => x.path + '  (' + (x.size / 1024).toFixed(0) + ' KB)').join('\n').slice(0, 20000);
    }
    if (name === 'use_files') {
      let got;
      if (i.folder != null) {
        let loc = i.folder === '' ? await curOrPick(b) : (CUR && await walkRoot(CUR.root, null, 1, i.folder).then(x => x.length ? { root: CUR.root, under: i.folder } : null).catch(() => null)) || await findFolder(b, i.folder, true);
        if (!loc) return 'The user did not choose the folder "' + i.folder + '".';
        if (i.folder !== '' && loc.under === '' && CUR && loc.root === CUR.root && i.folder.toLowerCase() !== loc.root.name.toLowerCase()) loc = { root: loc.root, under: i.folder };
        got = await walkRoot(loc.root, i.filter || 'ply,stl,obj', 8, loc.under); if (!got.length) throw new Error('no matching files under folder ' + (i.folder || loc.root.name));
        got.forEach(x => { x.handle = null; });   // 폴더째 넘길 때는 숨은 input(webkitdirectory) 길로 — 상대 경로로 세션을 나눔
      } else { if (!CUR && !(await curOrPick(b))) return 'The user did not choose a folder.'; got = await findFiles(b, i.paths || []); }
      if ((i.mode || 'next_dialog') === 'open') { dropFiles(got); return 'opened by drop: ' + got.map(x => x.path).join(', ') + '. ' + await after(1500); }
      QUEUE = { items: got, until: Date.now() + 120000 };
      return 'Queued ' + got.length + ' file(s). The next file dialog the CAD opens (File > Open, Insert > Existing Component, scan import, …) will receive them instead of asking the user. Now click the menu or button that opens that dialog.';
    }
    throw new Error('unknown tool ' + name);
  };
  const UI_TOOLS = [
    { name: 'look', description: 'See the screen: returns the status, model tree, a numbered list of every visible clickable element (menus, toolbar buttons, dialog fields, tree rows) with its ref and page position, and a screenshot of the 3D/2D view area. Call it before clicking and again after anything that opens a dialog or changes the view.',
      input_schema: { type: 'object', properties: { image: { type: 'boolean', description: 'false = skip the screenshot' } }, additionalProperties: false } },
    { name: 'click', description: 'Click like a mouse. Either ref (an element from look) or x,y inside the view area (to pick a face, edge, point or mesh triangle in 3D, or a point in a sketch/drawing). button left (default, selects in 3D), right (context menu), middle. ctrl/shift add to the selection. double for double-click (e.g. edit a tree feature).',
      input_schema: { type: 'object', properties: { ref: { type: 'integer' }, x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, double: { type: 'boolean' }, ctrl: { type: 'boolean' }, shift: { type: 'boolean' }, alt: { type: 'boolean' }, wait: { type: 'integer', description: 'ms to wait after, default 350' } }, additionalProperties: false } },
    { name: 'drag', description: 'Drag inside the view area from x1,y1 to x2,y2. In 3D: left drag = box selection (e.g. select scan mesh triangles), right drag = rotate, middle drag = pan. In sketches/drawings left drag draws or moves.',
      input_schema: { type: 'object', properties: { x1: { type: 'number' }, y1: { type: 'number' }, x2: { type: 'number' }, y2: { type: 'number' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, ctrl: { type: 'boolean' }, shift: { type: 'boolean' }, alt: { type: 'boolean' } }, required: ['x1', 'y1', 'x2', 'y2'], additionalProperties: false } },
    { name: 'scroll', description: 'Mouse wheel at x,y inside the view area: clicks < 0 zooms in, > 0 zooms out (3D view), or scrolls a list.',
      input_schema: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' }, clicks: { type: 'integer' }, ctrl: { type: 'boolean' } }, required: ['x', 'y', 'clicks'], additionalProperties: false } },
    { name: 'type', description: 'Put text into an input box, number field, text area or select (ref from look). For a checkbox give "true"/"false". enter=true presses Enter after.',
      input_schema: { type: 'object', properties: { ref: { type: 'integer' }, text: { type: 'string' }, enter: { type: 'boolean' } }, required: ['text'], additionalProperties: false } },
    { name: 'key', description: 'Press a key or shortcut on the CAD, e.g. "Escape", "Delete", "Enter", "Ctrl+Z", "Space" (hide), "Shift+Space".',
      input_schema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'], additionalProperties: false } },
    { name: 'menu', description: 'Choose a menu command by its path in the top menu bar, e.g. ["File","Open..."], ["Insert","Existing Component..."], ["Insert","Constraints","Contact Constraint"]. English menu names work in either language.',
      input_schema: { type: 'object', properties: { path: { type: 'array', items: { type: 'string' } } }, required: ['path'], additionalProperties: false } },
    { name: 'wait', description: 'Wait for something to finish (ms, max 15000), then report status.', input_schema: { type: 'object', properties: { ms: { type: 'integer' } }, additionalProperties: false } },
    { name: 'files', description: 'List files in folders on the user\'s computer. Several folders are remembered. Give folder = a folder name or path the user mentions (e.g. "Sample-01", "스캔/Sample-01"): it is searched in all remembered folders and their subfolders; if not found, the user is shown a button in the chat to choose that folder, and the listing continues after they pick it. Never tell the user you cannot reach a folder — call this with folder set instead. Chrome refuses to connect Downloads, Desktop, Documents, the home folder and drive roots themselves: for those the CAD opens a one-time read-only file list (the user presses one button; do not ask them to pick the folder by hand or to retry), and subfolders of them connect normally. Absolute paths (C:\\...) cannot be opened: give the folder name. action folders = list remembered folders; choose_folder = always ask for a new folder. filter = extensions like "stl,ply,stp".',
      input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'choose_folder', 'folders'] }, folder: { type: 'string' }, filter: { type: 'string' }, depth: { type: 'integer' } }, additionalProperties: false } },
    { name: 'use_files', description: 'Use files from the chosen folder. Give paths (files), or folder (a subfolder path, "" = the whole chosen folder; filter default "ply,stl,obj") to hand over a whole folder. mode next_dialog (default): queue them so the next file dialog the CAD opens receives them (then click the menu/button that opens the dialog, e.g. Insert > Existing Component to add STL scans to the current Product). mode open: open them directly as if dropped on the window.',
      input_schema: { type: 'object', properties: { paths: { type: 'array', items: { type: 'string' } }, folder: { type: 'string' }, filter: { type: 'string' }, mode: { type: 'string', enum: ['next_dialog', 'open'] } }, additionalProperties: false } },
  ];
  const TOOLS = [
    { name: 'cad_run', description: 'Run one or more Star CAD Craft text commands (separate with ; or newlines) in the user\'s open CAD. Execution stops at the first ERR. Returns one OK/ERR line per command plus the current workbench and the end of the model tree.',
      input_schema: { type: 'object', properties: { commands: { type: 'string', description: 'Commands, e.g. "sketch xy; rect 0,0 100,50; pad length=20"' } }, required: ['commands'], additionalProperties: false } },
    { name: 'cad_state', description: 'Read the CAD state: workbench, open documents, model tree names, current selection and status message. Use before editing an existing model.',
      input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  ].concat(UI_TOOLS);
  const AIR = () => window.SWAIRules || null;
  const rulesPack = () => { const r = AIR(); let t = ''; try { t = r && typeof r.textSync === 'function' ? (r.textSync() || '') : ''; } catch (e) {} return t ? '\n\n=== STARWORKS DESIGN RULES (built into this CAD; follow them for the whole session) ===\n' + t : ''; };
  const rulesReady = async () => { const r = AIR(); if (r && r.ready) { try { await Promise.race([r.ready, new Promise(ok => setTimeout(ok, 4000))]); } catch (e) {} } };
  const rules = () => rulesBase() + rulesPack();
  const rulesBase = () => `You are the assistant built into Star CAD Craft (스타 CAD 크래프트), an AI-connected CAE system in the browser (physics analysis of robots and products, robot control from the results, checking deformation and motion; geometry engine Rust/WebAssembly). Rule 1: always drive the CAD with text commands (cad_run) first — every workbench (Part, Sketch, Assembly, Drafting, Robot, FEM, Flow, Scan) has them; use look/click only when the user asks or no command exists, and then say which command is missing. The user types what they want in a chat panel on the left side of the CAD window. You can do everything a person can do on this screen: you see it with look, and you operate it with click, drag, scroll, type, key and menu, exactly like a mouse and keyboard. For quick modeling you also have text commands (cad_run). You can read files in a folder the user chooses (files, use_files).

Text commands for cad_run (units: mm and degrees; separate with ; or newlines):
${cmdList()}
Points in sketches are x,y. Typical flow: "sketch xy; rect 0,0 100,50; exit; pad length=20; fillet r=3". A pad uses the last closed sketch. Tree names look like Sketch.1, Pad.1, Pocket.1.
Assembly: the CAD usually starts in a Product (Product1 containing Part1). In a Product, "sketch xy" edits the current part in place. Several parts: "editpart Part1; sketch xy; ...; pad length=10; back; newpart; editpart Part2; ...; back". Components are named like "Part2 (Part2.3)" (instance Part2.3). Text commands also cover fix, fixtogether, multi, explode.

Everything else (and anything the text commands cannot do) you do through the screen, like Claude in Chrome:
- look first. It lists each clickable element with a ref number, its page position and area (menubar, menu, dialog, tree, toolbar ids), plus the tree, status message, selection, and (when available) a screenshot of the 3D/2D view.
- Prefer menu with an English path for menu commands, click with ref for toolbar buttons and dialog buttons, type with ref for dialog fields, then click the dialog's OK.
- In the 3D view (CATIA-like mouse): left click selects a face/edge/point/mesh (ctrl adds), left drag = box selection, right drag = rotate, middle drag = pan, wheel = zoom, right click without moving = context menu. Coordinates for click/drag/scroll are pixels inside the view area, the same as the screenshot (scale given by look).
- Assembly constraints (Contact, Coincidence, Offset, Angle, Fix): start the constraint command from the Constraints toolbar or Insert menu, then click the two faces in the view one after the other; check the status message and the tree's Constraints after each click. To move a component, use the Manipulation / Snap tools or drag with the compass as a person would, or enter values in the dialog the tool opens.
- Scan meshes (STL/PLY): load them with use_files + the matching menu (e.g. Insert > Existing Component in a Product, or the scan tools), then use the scan workbench/tools on screen for alignment (reference picks, best-fit) and for selecting and deleting mesh areas (box-select with drag, then the delete button or Delete key).
- Files: several folders on the user's PC are remembered. When the user names a folder (e.g. "Sample-01에서 가져와"), call files with folder set to that name: it is searched in every remembered folder and subfolder, and if it is not found the user gets a button in this chat to choose it, then you continue. Never answer that you cannot reach a folder or ask the user to press some other button; just call files with the folder name. For a file dialog, call use_files with mode next_dialog, then click the menu/button that opens the dialog; the queued files are delivered without asking the user.
- After each action read the returned status. look again after opening dialogs, menus or changing the view. If something does not respond, look, then try the next most likely control. Do not guess blindly more than twice; tell the user what you saw.
- Do not delete things, close documents or start a new document unless the user asked. Ctrl+Z undoes.

Reply in the user's language. In Korean, use polite 존댓말. Keep replies short: what you did, key values, and anything that failed or needs the user.`;

  // ------------------------------------------------------------------ 길 A: 구독 (아티팩트 sample)
  let turns = [];          // [{role, content:string}] — 길 A 기록
  let apiMsgs = [];        // Anthropic.MessageParam[] — 길 B 기록 (thinking 포함 응답을 그대로 이어 붙임)
  let ctl = null;
  const TIER = { 'claude-opus-5-5': 'complex', 'claude-sonnet-5-5': 'default', 'claude-haiku-5-5': 'quick' };
  async function askPlan(text, b) {
    turns.push({ role: 'user', content: text + '\n\n[CAD state] ' + JSON.stringify(stateObj()).slice(0, 6000) });
    const model = R('model').value;
    const opts = { signal: ctl.signal, onText: ({ text }) => { md(b.t, text); b.t.classList.remove('think'); scroll(); },
      tools: TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.input_schema, execute: async inp => { const r = await execTool(t.name, inp, b); return r && typeof r === 'object' ? r.text + (r.image ? '\n(Screenshot cannot be shown on this connection; rely on the element list, positions and selection results.)' : '') : r; } })) };
    if (sampleImages) { const sh = await viewShot(1000).catch(() => null); if (sh) { opts.images = [await (await fetch(sh.url)).blob()]; } }
    if (model !== 'auto') { opts.model = model; opts.modelTier = TIER[model] || 'default'; }
    await rulesReady(); try { AIR() && AIR().mark && AIR().mark('sample'); } catch (e) {}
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
    await refreshKeyFile();
    const Anthropic = await loadSdk();
    if (!client) client = new Anthropic({ apiKey: LS.get('key'), dangerouslyAllowBrowser: true, maxRetries: 2 });
    const model = R('model').value === 'auto' ? 'claude-opus-5-5' : R('model').value;
    if (apiMsgs.length > 80) { apiMsgs = []; sys(T('대화가 길어 앞부분을 비우고 새로 시작합니다.', 'Conversation was long; started fresh.')); }
    apiMsgs.push({ role: 'user', content: text + '\n\n[CAD state] ' + JSON.stringify(stateObj()).slice(0, 6000) });
    const tools = TOOLS.map(t => Object.assign({}, t));
    await rulesReady(); try { AIR() && AIR().mark && AIR().mark('api'); } catch (e) {}
    let said = '';
    for (let round = 0; round < 60; round++) {
      const req = { model, max_tokens: 16000, output_config: { effort: 'medium' },
        system: [{ type: 'text', text: rules(), cache_control: { type: 'ephemeral' } }], tools, messages: apiMsgs };
      let resp;
      if (model === 'claude-haiku-5-5') resp = await client.messages.create(req, { signal: ctl.signal });
      else resp = await client.beta.messages.create(Object.assign({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, req), { signal: ctl.signal });
      if (resp.stop_reason === 'refusal') { apiMsgs.pop(); throw new Error(T('Claude 가 이 요청을 거절했습니다. 표현을 바꿔 주세요.', 'Claude declined this request. Try rephrasing.')); }
      apiMsgs.push({ role: 'assistant', content: resp.content });
      const txt = resp.content.filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
      if (txt) { said = said ? said + '\n\n' + txt : txt; md(b.t, said); b.t.classList.remove('think'); scroll(); }
      if (resp.stop_reason === 'pause_turn') continue;
      const uses = resp.content.filter(c => c.type === 'tool_use');
      if (resp.stop_reason !== 'tool_use' || !uses.length) { if (resp.stop_reason === 'max_tokens') said += T('\n(답이 길어 잘렸습니다)', '\n(reply cut short)'); break; }
      const results = [];
      for (const u of uses) {
        try { const r = await execTool(u.name, u.input, b);
          results.push({ type: 'tool_result', tool_use_id: u.id, content: r && typeof r === 'object' ? [{ type: 'text', text: r.text }].concat(r.image ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.image.split(',')[1] } }] : []) : String(r) }); }
        catch (e) { results.push({ type: 'tool_result', tool_use_id: u.id, content: 'Error: ' + (e && e.message || e), is_error: true }); }
      }
      apiMsgs.push({ role: 'user', content: results });
    }
    return said;
  }
  const apiErr = e => {
    const A_ = window.SWAnthropic;
    const em = String((e && e.error && e.error.error && e.error.error.message) || (e && e.message) || '');
    if (/credit balance/i.test(em)) return T('API 키는 맞지만 API 계정에 크레딧이 없습니다. console.anthropic.com 의 Plans & Billing(결제)에서 충전한 뒤 다시 해 주세요. (Claude 구독과 API 크레딧은 따로입니다)', 'Your key works, but the API account has no credit. Add credit at console.anthropic.com > Plans & Billing.');
    if (A_ && e instanceof A_.AuthenticationError) return T('API 키가 맞지 않습니다. ⚙ 에서 다시 넣거나 "파일에서 키 불러오기"를 써 주세요(키는 sk-ant- 로 시작).', 'The API key was rejected. Re-enter it under ⚙.');
    if (A_ && e instanceof A_.PermissionDeniedError) return T('이 키로는 이 모델을 쓸 수 없습니다.', 'This key cannot use that model.');
    if (A_ && e instanceof A_.RateLimitError) return T('사용 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.', 'Rate limited. Try again shortly.');
    if (A_ && e instanceof A_.APIConnectionError) return T('Anthropic 에 연결하지 못했습니다(인터넷 확인).', 'Could not reach Anthropic (check the connection).');
    if (A_ && e instanceof A_.APIError) return T('API 오류: ', 'API error: ') + (e.status || '') + ' ' + em.replace(/^\d{3}\s+/, '').replace(/\s*\(request_id[\s\S]*$/, '').slice(0, 300);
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
    if (m === 'none') { chromeCard(true); return; }
    IN.value = ''; bubble('u', text);
    const b = bubble('a', T('생각하는 중…', 'Thinking…')); b.t.classList.add('think');
    ctl = new AbortController(); setBusy(true);
    try {
      const said = m === 'plan' ? await askPlan(text, b) : await askKey(text, b);
      b.t.classList.remove('think'); md(b.t, said || T('(끝)', '(done)'));
    } catch (e) {
      if (pendingAsk) pendingAsk(false);
      const cancelled = (e && e.code === 'cancelled') || (e && e.name === 'AbortError') || (window.SWAnthropic && e instanceof SWAnthropic.APIUserAbortError);
      b.t.classList.remove('think');
      if (cancelled) b.t.textContent = (e && e.text) || T('멈췄습니다.', 'Stopped.');
      else { if (e && e.text) b.t.textContent = e.text; else b.d.remove(); sys(m === 'plan' ? planErr(e) : apiErr(e)); }
      if (m === 'key' && apiMsgs.length && apiMsgs[apiMsgs.length - 1].role === 'user') apiMsgs = [];   // 짝이 안 맞는 기록은 비움
    } finally { setBusy(false); scroll(); }
  }
  A('send').onclick = send;
  A('stop').onclick = () => { if (ctl) ctl.abort(); if (pendingAsk) pendingAsk(false); };
  A('new').onclick = () => { if (busy) return; turns = []; apiMsgs = []; try { const r = AIR(); if (r && r.reset) { r.reset('api'); r.reset('sample'); } } catch (e) {} LOG.textContent = ''; hello(); };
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
  if (LS.get('open') === '1' && LS.get('panel') === '1') show(true);   // 대화 창은 고급 선택으로 켠 사람만 다시 열림

  // ------------------------------------------------------------------ 크롬의 Claude(Claude in Chrome 확장)가 이 CAD 를 다루는 길 (V225.3, 대표님 12/11: API 대신 크롬 Claude 를 기본으로)
  //   확장은 화면을 직접 찍고 누를 수 있고, 페이지 JS 를 실행할 수 있다. 그래서 window.CAD 에 같은 도구를 열어 두고, 페이지 글로 사용법을 알린다
  let extB = null, extT = 0;
  const extBubble = () => { if (!extB || !extB.d.isConnected || Date.now() - extT > 60000) { extB = bubble('a', T('크롬 Claude 작업', 'Claude in Chrome')); extB.t.classList.add('ext'); } extT = Date.now(); return extB; };
  const cadCall = (name, input) => execTool(name, input || {}, extBubble()).then(r => r && typeof r === 'object' ? r.text : r).then(v => typeof v === 'string' ? aiSafe(v) : v);
  // 크롬 Claude 확장이 "name=value" 가 많은 결과를 쿠키·주소 글로 보고 [BLOCKED] 하므로(12/16 재현) AI 에게 주는 글은 = 대신 : (명령도 둘 다 받음)
  const aiSafe = t => String(t).replace(/([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)=(?!=)/g, '$1:').replace(/&(?=[A-Za-z_]+[:=])/g, ' ');
  // CAD.help() 첫 화면: 짧게. 규칙·작업별 첫 명령·더 읽는 길
  const QUICK = () => [
    'Star CAD Craft AI guide (page 1). RULE 1: use text commands, not mouse/dialogs.',
    'RULE 2: do NOT take screenshots to check work. Every command answers in text: read it. Check with tree, state, view (camera), analysis status, result fem, get … For a report picture save a file: shot name.png (then result list) instead of a screenshot.',
    'Run with JavaScript: await CAD.run("…") — that IS the Command Terminal and returns its text. Do not click/type into the on-screen terminal box and read it from the screen (only if JS is blocked).',
    'View without the mouse: view iso|front|top… · view yaw:30 pitch:20 · orbit yaw:15 · zoom in|out|2|width:200|fit|<shape> · pan x:50 y:-20 · focus <shape> · cam save/load <name> · shot <file>.png — each reply gives the camera (centre, angles, visible mm).',
    'Start per task:',
    ' flow: flow example knife',
    ' FEA: fem add; fem material al; fem mesh; fem fix xmin; fem force xmax fz:-500 → ask → fem solve',
    ' vibration: … fem fix xmin; fem modal 6',
    ' robot: robot list; robot load <id>',
    ' model: sketch xy; rect 0,0 100,50; exit; pad length:20; fillet r:3',
    ' drawing: draft front; draft proj top',
    'Analysis: set model, mesh, fixes, loads by commands so they SHOW in 3D, then STOP and ask: "조건을 3D 창에서 보시고 풀까요, 바로 풀까요?" Solve only after the answer (unless told to solve automatically). No plan documents first.',
    'Not in the commands (new algorithm, mesh refinement mid-run)? You build it with starworks-cae-library procedures.',
    'Options key:value. Output is cut near 1000 chars, so read more in pages:',
    ' CAD.help("rules",1) design rules (read once) · CAD.help("commands",1) · CAD.help("fem"|"flow"|"robot"|"draft"|"modal"|"comp"|"code",1)',
    'Reply in Korean 존댓말 if the user writes Korean.',
  ].join('\n');
  const CHROME_HELP = () => [
    'Star CAD Craft — guide for AI assistants (Claude in Chrome etc.).',
    'IMPORTANT: drive this CAD with text commands, not with the mouse. Every workbench (Part, Sketch, Assembly, Drafting, Robot, FEM, Flow, Scan …) has Command Terminal commands that do in one line what its dialogs do field by field — exact, fast and recorded. Do NOT open workbench dialogs and fill or click them one field at a time. Use clicks (CAD.click / screenshots) only when the user asks for it or no command exists — then say which command is missing. All calls return Promises:',
    '  await CAD.run("sketch xy; rect 0,0 100,50; exit; pad length=20")  // text commands, one OK/ERR line each',
    '  await CAD.state()   // workbench, documents, model tree, selection, status',
    '  await CAD.look()    // numbered list of visible clickable elements (ref, position, area), model tree, status',
    '  await CAD.click({ref: 12}) or CAD.click({x, y})  // x,y inside the 3D/2D view area; button:"right"|"middle", ctrl, shift, double',
    '  await CAD.drag({x1,y1,x2,y2, button})   // view area; left = box select, right = rotate, middle = pan',
    '  await CAD.type({ref, text, enter}) ; await CAD.key("Escape") ; await CAD.menu(["Insert","Existing Component..."])',
    '  await CAD.files({folder:"Sample-01", filter:"stl,ply"})  // find a folder by name among the remembered folders on the user\'s PC; if unknown, the left panel shows a [Choose "Sample-01"] button for the user',
    '  await CAD.useFiles({paths:["scan1.ply"]}) or CAD.useFiles({folder:""})  // the next file dialog the CAD opens receives these files; then click the menu/button that opens it',
    'Text commands:',
    cmdList(),
    'View commands (no mouse, replies with camera values): view [preset] [yaw: pitch:] · orbit yaw: pitch: · zoom in|out [N]|<factor>|width:mm|fit|<shape> · pan x:mm y:mm|to:x,y,z · focus <shape>|x,y,z · cam [set|save|load|list] · shot <file>.png. Do not screenshot to check — read the text replies; use shot for report images.',
    'Mouse in the 3D view (only when the user asks): left click selects, right drag rotates, middle drag pans, wheel zooms, right click without moving = context menu.',
    'Reply to the user in Korean (polite 존댓말) when they write Korean.',
  ].join('\n');
  // 키가 없을 때 대화 창 맨 위에 띄우는 안내: 크롬 Claude 로 쓰는 법 (대표님 12/11 "API 방식 말고 크롬 Claude 로")
  const ARTIFACT_URL = 'https://claude.ai/artifact/UFm5Soyff4QfgTNZWxJbGS';  // claude.ai 안 CAD(구독 Claude 가 직접 다룸)
  const STANDALONE = (() => { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches; } catch (e) { return false; } })();
  const STARTER = () => T('이 탭은 스타 CAD 크래프트 입니다. 먼저 이 페이지에서 자바스크립트로 CAD.help() 를 실행해 사용법을 읽고, 그 방법(CAD.run·CAD.look·CAD.click 등)과 화면 조작으로 작업해 주세요. 할 일: ', 'This tab is Star CAD Craft. First run CAD.help() in this page with JavaScript, then work with CAD.run / CAD.look / CAD.click and the screen. Task: ');
  // V228 대표님 12/11 "기본이 크롬 탭으로, 불편한 단계 없이": 설치판 창에서 단추 = 바로 크롬 탭으로 열기.
  // 크롬 탭에서는 첫 말 복사가 필요 없음 — 크롬의 Claude 가 이 페이지의 #ai-guide 글과 window.CAD 를 스스로 읽음.
  function tabUrl() {
    // 설치판 범위(/tools/cadpro/) 밖 페이지를 거쳐 열어야 앱 창이 아니라 크롬 탭으로 뜸
    try { const u = new URL(location.href); if (/\/tools\/cadpro\//.test(u.pathname)) return new URL('../cadpro_tab.html', u).href; } catch (e) {}
    return location.href;
  }
  function openTab() { let w = null; try { w = window.open(tabUrl(), '_blank'); } catch (e) {} return !!w; }
  // 로그인한 claude.ai 를 화면 오른쪽에 붙인 작은 창으로 (같은 이름 창이면 다시 씀)
  let sideWin = null;
  function openClaudeSide() {
    const sc = window.screen || {}, aw = sc.availWidth || 1600, ah = sc.availHeight || 900, al = sc.availLeft || 0, at = sc.availTop || 0;
    const w = Math.max(420, Math.min(560, Math.round(aw * 0.3)));
    const feat = 'popup=yes,width=' + w + ',height=' + ah + ',left=' + (al + aw - w) + ',top=' + at;
    try { if (sideWin && !sideWin.closed) { sideWin.focus(); } else sideWin = window.open('https://claude.ai/new', 'swclaude', feat); } catch (x) { sideWin = null; }
    const d = toast(sideWin ? T('오른쪽에 **Claude 창**(로그인한 구독)을 열었습니다. CAD 를 Claude 가 직접 움직이게 하려면 크롬 오른쪽 위 **Claude 아이콘**(또는 단축키 Alt+C)으로 여는 옆 창을 쓰세요.', 'Opened a **Claude window** (your signed-in plan) on the right. For Claude to drive the CAD itself, use the Chrome **Claude icon** side panel (or Alt+C).')
      : T('Claude 창을 열지 못했습니다(팝업 차단). 주소창 오른쪽에서 팝업을 허용해 주세요.', 'Could not open the Claude window (popup blocked). Allow popups for this site.'), 12000);
    return !!sideWin;
  }
  function toast(msg, ms) {
    const o = document.getElementById('swai-toast'); if (o) o.remove();
    const d = el('div'); d.id = 'swai-toast'; md(d, msg); document.body.append(d);
    setTimeout(() => d.remove(), ms || 6000); return d;
  }
  let cardEl = null;
  function chromeCard(force) {
    if (cardEl && cardEl.isConnected) { if (force) { cardEl.classList.remove('flash'); void cardEl.offsetWidth; cardEl.classList.add('flash'); scroll(); } return; }
    const b = bubble('s', ''); cardEl = b.d; b.d.classList.add('cc');
    md(b.t, sample ? T('**이 창에서 바로 대화합니다 (구독, 키 필요 없음)**', '**Chat right here (your plan, no key)**') : STANDALONE ? T('**크롬의 Claude 로 쓰기 (키 필요 없음)**\n아래 [크롬 탭으로 열기] → 크롬 오른쪽 위 **Claude** 를 열고 할 일만 말씀하세요.', '**Use Claude in Chrome (no key)**\nPress [Open in a Chrome tab], open **Claude** in Chrome and just say the task.')
      : T('**크롬의 Claude 옆 창으로 쓰기 (키 필요 없음)**\n크롬의 Claude 옆 창은 크롬 보안 규칙 때문에 웹 페이지가 직접 열 수 없습니다. 가장 빠른 길:\n1. 크롬 오른쪽 위 **Claude 아이콘** 한 번 클릭 → 오른쪽에 옆 창이 열립니다. 할 일만 말씀하세요.\n2. 한 번만: 주소창에 **chrome://extensions/shortcuts** → Claude 의 "확장 프로그램 활성화" 에 **Alt+C** 를 지정하면, 다음부터는 Alt+C 로 옆 창이 열립니다.\n이 왼쪽 창에서 바로 대화하려면 아래 [API 키로 쓰기] 를 쓰세요(사용한 만큼 결제).', '**Use the Claude in Chrome side panel (no key)**\nChrome does not let a web page open an extension side panel. Fastest way:\n1. Click the **Claude icon** at the top right of Chrome; the side panel opens. Just say the task.\n2. Once: open **chrome://extensions/shortcuts** and set **Alt+C** for Claude "Activate the extension"; then Alt+C opens it.\nTo chat in this left panel, use [Use an API key] below (billed per use).'));
    const row = el('div', 'ask');
    if (sample) { b.d.append(row); LOG.prepend(b.d); return; }
    if (STANDALONE) { const op = el('button', 'go', T('크롬 탭으로 열기', 'Open in a Chrome tab')); op.type = 'button'; op.onclick = () => openTab(); row.append(op); }
    else { const sc = el('button', 'go', T('단축키 설정 주소 복사', 'Copy shortcut-settings address')); sc.type = 'button'; sc.onclick = async () => { let okc = false; try { await navigator.clipboard.writeText('chrome://extensions/shortcuts'); okc = true; } catch (e) {} sc.textContent = okc ? T('복사됨 ✓ 새 탭 주소창에 붙여 넣으세요', 'Copied ✓ paste into a new tab') : 'chrome://extensions/shortcuts'; }; row.append(sc); }
    const ks = el('button', '', T('API 키로 쓰기(선택)', 'Use an API key (optional)')); ks.type = 'button'; ks.onclick = () => { SET.hidden = false; }; row.append(ks);
    b.d.append(row);
    // V233.4 대표님 12/14 "크롬-클로드가 활성화 안 되는 환경": 확장이 없거나 못 켜는 PC 용 길 두 개
    //  1) claude.ai 안의 CAD(아티팩트) = 로그인한 구독 Claude 가 왼쪽 창에서 CAD 를 직접 다룸(확장·키 불필요)
    //  2) 이 창에서 API 키 대화(사용한 만큼 결제)
    if (!STANDALONE) {
      const nx = el('div'); nx.style.cssText = 'margin-top:8px;padding-top:6px;border-top:1px dashed #fdba74';
      md(nx, T('**크롬 Claude 확장이 없거나 켜지지 않는 PC**\n· [claude.ai 에서 열기]: 로그인한 Claude 구독으로, 같은 CAD 를 claude.ai 안에서 엽니다. 메뉴 **도구(Tools) > Claude 대화 창** 을 누르면 왼쪽 창의 Claude 가 화면을 직접 다룹니다(확장·키 필요 없음).\n· [API 키로 쓰기]: 이 창에서 바로, 본인 API 키로(사용한 만큼 결제).',
        '**PC without the Claude in Chrome extension (or it cannot be turned on)**\n· [Open on claude.ai]: opens the same CAD inside claude.ai with your signed-in plan. Choose **Tools > Claude Chat** there; the Claude in the left panel drives the screen (no extension, no key).\n· [Use an API key]: right here, with your own API key (billed per use).'));
      const r2 = el('div', 'ask'); r2.style.flexWrap = 'wrap';
      const ca = el('button', 'go', T('claude.ai 에서 열기 (구독)', 'Open on claude.ai (your plan)')); ca.type = 'button';
      ca.onclick = () => { try { window.open(ARTIFACT_URL, '_blank', 'noopener'); } catch (e) {} };
      const k2 = el('button', '', T('API 키로 쓰기', 'Use an API key')); k2.type = 'button'; k2.onclick = () => { SET.hidden = false; };
      r2.append(ca, k2); nx.append(r2); b.d.append(nx);
    }
    LOG.prepend(b.d); LOG.scrollTop = 0;
  }
  // 상태줄 단추: 설치판 창 = 바로 크롬 탭, 크롬 탭 = 한 줄 안내(단계 없음). API 대화 창은 안내 줄의 작은 "고급" 글로만
  let POP = null;
  function closePop() { if (POP) { POP.remove(); POP = null; } btn.classList.remove('on'); }
  function togglePop() {
    if (POP && POP.isConnected) return closePop();
    if (STANDALONE) {
      const ok = openTab();
      toast(ok ? T('크롬 탭에서 열었습니다. 크롬 오른쪽 위 **Claude** 를 열고 할 일만 말씀하세요.', 'Opened in a Chrome tab. Open **Claude** there and just say the task.')
        : T('크롬 탭을 열지 못했습니다(팝업 차단). 주소창 오른쪽의 팝업 허용을 눌러 주세요.', 'Could not open a Chrome tab (popup blocked). Allow popups for this site.'), 7000);
      return;
    }
    POP = el('div'); POP.id = 'swai-pop'; btn.classList.add('on');
    const t = el('div', 'pt'); POP.append(t);
    md(t, T('크롬 오른쪽 위 **Claude** 를 열고 **할 일만** 말씀하세요.\n예) "바탕화면 Sample-01 폴더 스캔 파일들을 조립해 줘"\n폴더가 필요하면 화면 아래에 [폴더 고르기] 가 한 번 뜹니다.',
      'Open **Claude** in Chrome (top right) and **just say the task**.\nIf a folder is needed, a [Choose folder] button appears once at the bottom.'));
    const row = el('div', 'pr');
    if (sample && sampleTools) { const here = el('button', '', T('여기서 대화(구독)', 'Chat here (your plan)')); here.type = 'button'; here.onclick = () => { LS.set('panel', '1'); closePop(); show(true); }; row.append(here); }
    if (row.childNodes.length) POP.append(row);
    const adv = el('a', 'adv', T('고급: API 키로 쓰는 옆 대화 창 (선택, 사용한 만큼 결제)', 'Advanced: side chat with your own API key (optional, billed per use)')); adv.href = '#';
    adv.onclick = e => { e.preventDefault(); LS.set('panel', '1'); closePop(); show(true); }; POP.append(adv);
    document.body.append(POP);
    const close = e => { if (POP && !POP.contains(e.target) && !btn.contains(e.target)) { closePop(); document.removeEventListener('pointerdown', close, true); } };
    setTimeout(() => document.addEventListener('pointerdown', close, true), 0);
  }
  // 설치판을 바탕화면 아이콘으로 켜면(start_url ?source=app) 한 번 바로 크롬 탭을 엶. 파일을 더블 클릭해 켠 경우(?source=file)는 그대로 앱 창
  if (STANDALONE && /[?&]source=app\b/.test(location.search) && LS.get('autotab') !== '0') {
    setTimeout(() => {
      // V231 대표님 12/11 "아이콘 더블 클릭하면 창이 두 개 뜬다, 딱 하나만": 크롬 탭이 열리면 이 설치판 창은 스스로 닫음(기록 1개인 창이라 window.close 가 됨)
      if (openTab()) { toast(T('크롬 탭으로 옮겨 엽니다…', 'Moving to a Chrome tab…'), 3000); window.__swaiClosing = true; setTimeout(() => { try { window.close(); } catch (e) {} }, 1200); }
      else toast(T('아래 **크롬 탭에서 Claude** 단추를 누르면 크롬 탭으로 열립니다.', 'Press **Claude in Chrome tab** below to open it in a Chrome tab.'), 7000);
    }, 300);
  }
  // 설치판 창: 단추 이름도 "크롬 탭에서 Claude" 로
  window.CAD = Object.freeze({
    // CAD.help(): 짧은 시작 안내(4 KB 안). 크롬 Claude 확장은 긴 글을 자르고 key=value 가 많은 글을 [BLOCKED] 로 막으므로(12/16 확인)
    //   = 를 : 로 바꾸고, 나머지는 CAD.help('commands'|'code'|'fem'|'flow'|'robot'|… 또는 'all', 쪽번호) 로 나눠 준다
    help: async (topic, page) => {
      const r = AIR(); const code = window.SWCode && SWCode.guide ? SWCode.guide('browser') : '';
      const tp = String(topic || '').toLowerCase().trim(); let out;
      if (!tp) return aiSafe(QUICK());
      if (tp === 'commands' || tp === 'cmd') out = CHROME_HELP();
      else if (tp === 'rules') { out = ''; try { out = r ? ((await r.text()) || '') : ''; } catch (e) {} if (!out) out = '(no design rules loaded)'; }
      else if (tp === 'all') out = CHROME_HELP() + '\n\n' + code;
      else if (tp === 'code') out = code.split(/\n(?=## Analysis)/)[0];
      else { const secs = code.split(/\n(?=#{2,3} )/).filter(z => z.split('\n')[0].toLowerCase().includes(tp)); out = secs.length ? secs.join('\n') : `No section "${tp}". Try CAD.help("commands",1), CAD.help("fem",1), CAD.help("all",1).`; }
      out = aiSafe(out); const PG = 850, n = Math.max(1, Math.ceil(out.length / PG)), k = Math.min(Math.max(1, Math.floor(+page) || 1), n);
      return out.slice((k - 1) * PG, k * PG) + (n > 1 ? `\n[${tp} page ${k}/${n}` + (k < n ? ` — next: await CAD.help("${tp}",${k + 1})]` : ' — end]') : '');
    },
    rules: async () => { const r = AIR(); if (!r) return ''; try { return aiSafe((await r.text()) || ''); } catch (e) { return ''; } },
    run: c => cadCall('cad_run', { commands: String(c || '') }),
    state: () => cadCall('cad_state', {}),
    look: (o) => cadCall('look', Object.assign({ image: false }, o || {})),
    click: o => cadCall('click', o), drag: o => cadCall('drag', o), scroll: o => cadCall('scroll', o),
    type: o => cadCall('type', o), key: k => cadCall('key', typeof k === 'string' ? { key: k } : k),
    menu: p => cadCall('menu', { path: Array.isArray(p) ? p : String(p).split('>').map(x => x.trim()) }),
    wait: ms => cadCall('wait', { ms }), files: o => cadCall('files', o || {}), useFiles: o => cadCall('use_files', o),
  });
  // 페이지 글로 안내(확장은 페이지 글을 읽는다). 눈에는 안 보이고 읽기 도구·화면 낭독기에는 보임
  { const h = document.createElement('section'); h.id = 'ai-guide'; h.setAttribute('aria-label', 'AI assistant guide');
    h.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:pre-wrap';
    const fill = () => { try { h.textContent = 'FOR AI ASSISTANTS (Claude in Chrome etc.) — READ FIRST: do not operate this CAD by clicking menus and filling dialogs. Use text commands. Run JavaScript on this page: await window.CAD.help() (short page 1: start command for each task), then await window.CAD.run("…"). Examples: CAD.run("flow example knife") (coating-flow demo), CAD.run("fem add; fem material al; fem mesh; fem fix xmin; fem force xmax fz:-500; fem solve"), CAD.run("robot list"). Tool results are cut near 1000 characters, so read longer guides in pages: CAD.help("rules",1) (Starworks design rules, follow them all session), CAD.help("commands",1), CAD.help("fem",1). Write options as key:value (length:20). Do not take screenshots to check results: every command replies in text (camera: view; model: tree; analysis: analysis status, result fem). Zoom/pan/rotate by command: zoom in|out|fit, pan x:50, orbit yaw:30, view front. Report pictures: shot name.png saves a file. Only if you cannot run JavaScript, click the Command Terminal box at the bottom right (label "AI ▸ help"), type help and press Enter: the start commands appear on screen.'; } catch (e) {} };
    fill(); document.body.prepend(h); }
  // WebMCP(브라우저가 지원할 때만): 화면 도구도 등록
  try { const mc = document.modelContext || navigator.modelContext;
    if (mc && typeof mc.registerTool === 'function' && window.top === window) for (const t of UI_TOOLS) mc.registerTool({ name: 'starworks_' + t.name, description: t.description, inputSchema: t.input_schema,
      execute: async a => ({ content: [{ type: 'text', text: String(await cadCall(t.name, t.name === 'look' ? Object.assign({ image: false }, a || {}) : a)) }] }) }); } catch (e) {}
  // V233.4 대표님 12/14: 크롬 Claude 확장을 못 쓰는 PC 에서도 Claude 를 부를 길 — 화면 단추는 넣지 않고(V232 결정) Tools 메뉴 한 줄만
  const openPanel = () => { LS.set('panel', '1'); show(true); };
  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = n => {
    const items = mi0(n); if (n !== 'Tools' || !Array.isArray(items)) return items;
    return items.concat([{ sep: true }, { label: 'Claude Chat (without Chrome extension)...', en: 'Claude Chat (without Chrome extension)...', fn: openPanel }]);
  };
  window.SWClaude = { open: openPanel, close: () => show(false), send: t => { IN.value = String(t || ''); return send(); }, mode, tools: TOOLS, exec: (n, i) => execTool(n, i, bubble('a', '')) };
})();
