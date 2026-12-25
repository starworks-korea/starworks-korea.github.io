// 워드·엑셀·파워포인트 편집기를 내 PC 의 AI 앱(Claude 등)에 잇는다.
// 편집 엔진(ibisOffice)은 고치지 않는다. 엔진이 페이지에 열어 둔 공식 통로 host.aiStreamChat 으로 편집 도구를 부르고,
// 도구를 고르는 일은 엔진이 아니라 사용자의 AI 앱이 한다. 밖으로 보내는 것은 없다(받는 곳은 swlink.js 의 127.0.0.1 뿐).
// 켠 사람에게만 붙는다: 주소 ?mcp=1 (swlink.js 가 기억)
// 웹판에서는 기기의 파일을 엔진이 직접 읽지 못해 쓸 수 없는 도구. 열기·저장은 office_open, office_save 가 맡는다
const NOT_HERE = /^app_(open|add|save|close|export|list_folder|get_folder|get_pdf|list_pdf)|_insert_picture$|_replace_picture$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SPARKLE = {word: 156, excel: 124, ppt: 188}; // AI 판 단추: 오른쪽 끝에서의 거리 (0.8.13)

export const wanted = app => {
  const v = new URLSearchParams(location.search).get('mcp');
  if (v === '0') return false;
  try { return v === '1' || localStorage.getItem('swlink.' + app) === '1'; } catch { return v === '1'; }
};

export function createLink({app, frame, ext, blank, repaint}) {
  let office = null, dirty = false, saved = null, turn = null, waiting = null, n = 0, used = 0, tools = [];
  const host = {
    async aiGetStatus() { return {ok: true, enabled: true, label: 'Claude', destination: '127.0.0.1'}; },
    // 엔진이 "다음에 무엇을 할까" 를 물으면 다음 일이 올 때까지 답을 미룬다
    aiStreamChat(req, on, signal) {
      if (req.tools?.length) tools = req.tools.filter(t => !NOT_HERE.test(t.name));
      const last = req.messages.at(-1);
      return new Promise(done => {
        const mine = {on(events) { if (turn === mine) turn = null; for (const e of events) on(e); done(); }};
        signal?.addEventListener('abort', () => {
          if (turn === mine) turn = null;
          waiting?.fail(new Error('The user stopped the AI panel in the editor. Ask before continuing.')); waiting = null; done();
        });
        turn = mine;
        if (waiting && last?.role === 'tool') { const w = waiting; waiting = null; w.ok(last.text); }
      });
    },
  };

  // ── 엔진의 AI 판에 첫 글을 넣어 통로를 연다. 자리를 확인한 뒤에만 글을 넣는다(확인 없이 넣으면 문서에 들어간다) ──
  async function start() {
    const w = frame.contentWindow, d = w.document;
    if (document.hidden) throw new Error('The tab is in the background, so the editor is paused. Ask the user to bring this tab to the front.');
    const cv = d.querySelector('canvas');
    const ev = (t, x, y, b) => cv.dispatchEvent(new w.PointerEvent(t, {bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: t === 'pointermove' ? -1 : 0, buttons: b}));
// 느린 컴퓨터에서는 시간이 아니라 화면이 몇 번 그려졌는지로 기다린다
    const pause = async ms => { await sleep(ms); for (let i = 0; i < 3; i++) await Promise.race([new Promise(r => w.requestAnimationFrame(r)), sleep(3000)]); };
    const click = async (x, y) => { ev('pointermove', x - 2, y, 0); await pause(60); ev('pointermove', x, y, 0); await pause(80); ev('pointerdown', x, y, 1); await pause(80); ev('pointerup', x, y, 0); await pause(300); };
    const inPanel = () => { const r = d.querySelector('textarea')?.getBoundingClientRect(); return r && r.left > w.innerWidth - 300 && Math.abs(r.top - (w.innerHeight - 93)) < 14; };
    if (w.innerWidth < 900 || w.innerHeight < 420) throw new Error('The browser window is too small for the editor\'s AI panel. Ask the user to make it at least 900 px wide.');
    // 글 넣는 칸을 눌러 본다. 판이 천천히 열리는 중일 수 있어, 단추를 다시 눌러 닫아 버리기 전에 여러 번 확인한다
    const focus = async times => { for (let i = 0; i < times; i++) { await click(w.innerWidth - 160, w.innerHeight - 87); if (inPanel()) return true; } return false; };
    for (let k = 0, end = Date.now() + 45000; !turn && Date.now() < end; k++) {
      if (!await focus(k ? 5 : 1)) { await click(w.innerWidth - SPARKLE[app], 18); await pause(700); if (!await focus(5)) continue; }
      const box = d.querySelector('textarea');
      box.value = 'Claude'; box.dispatchEvent(new w.InputEvent('input', {bubbles: true, data: 'Claude', inputType: 'insertText'})); await pause(300);
      await click(w.innerWidth - 47, w.innerHeight - 52);
      for (let i = 0; i < 50 && !turn; i++) await sleep(100);
    }
    if (!turn) throw new Error('The editor\'s AI panel did not start. Ask the user to open the AI panel (sparkle button at the top right) once, then try again.');
  }
  async function tool(name, args) {
    if (!turn) await start();
    const id = 'sw' + ++n; used++;
    const answer = new Promise((ok, fail) => { waiting = {ok, fail}; });
    turn.on([{type: 'tool_call', index: 0, id, name, args: JSON.stringify(args || {})}, {type: 'done'}]);
    let t; const late = new Promise((_, no) => { t = setTimeout(() => { waiting = null; no(new Error(`${name}: no answer from the editor in 60 s. A dialog may be open in the editor, or the tab is not in front.`)); }, 60000); });
    try { return await Promise.race([answer, late]); } finally { clearTimeout(t); }
  }
  const failed = text => { try { const v = JSON.parse(text); return v && typeof v === 'object' && (v.error || v.ok === false) ? true : false; } catch { return /^(error|failed)\b/i.test(text); } };

  async function load(name, bytes) {
    turn = null; waiting = null; used = 0;
    await office.load({name, bytes, version: '1', bound: false}); repaint(); dirty = false; saved = null; await sleep(1200);
  }
  // 저장한 뒤 바뀐 것이 있는지는 엔진이 따로 알려 주지 않아, 저장한 내용과 지금 내용을 견준다
  const changed = async () => { if (!dirty) return false; if (!saved) return true; const now = new Uint8Array((await office.snapshot()).bytes); return now.length !== saved.length || now.some((v, i) => v !== saved[i]); };
  const guard = async discard => { if (discard !== true && await changed()) throw new Error('The open document has unsaved changes. Save it first (office_save), or ask the user and call again with discard:true.'); };
  const own = {
    async office_help({tools: want}) {
      if (!tools.length) await start();
      if (want?.length) {
        const v = tools.filter(t => want.includes(t.name)), no = want.filter(x => !v.some(t => t.name === x));
        return {text: v.map(t => JSON.stringify(t)).join('\n') + (no.length ? `\nNot found: ${no.join(', ')}` : '')};
      }
      return {text: `Tools of the ${app} editor (call office_help with tools:[names] for their arguments, run them with office_run). app_list_tool_categories and app_list_category_tools show more.\n` + tools.map(t => `${t.name}: ${t.description.split(/(?<=\.)\s/)[0].slice(0, 160)}`).join('\n')};
    },
    async office_run({calls, attachments}) {
      if (attachments?.length || calls?.some(c => /picture$/.test(c.tool) && NOT_HERE.test(c.tool))) throw new Error('Pictures cannot be put in by command in this editor. Ask the user to add them with its Insert menu (the Hangul editor, app hwp, can take pictures).');
      const no = calls?.find(c => NOT_HERE.test(c.tool)); if (no) throw new Error(`${no.tool} does not work in the browser. Use office_new, office_open or office_save.`);
      if (!Array.isArray(calls) || !calls.length) throw new Error('calls is empty');
      if (!tools.length) await start();
      const out = [];
      for (const [i, c] of calls.entries()) {
        const text = await tool(c.tool, c.args), bad = failed(text);
        out.push(`${bad ? 'ERR' : 'OK '} ${c.tool}: ${text}`);
        if (bad) { if (i + 1 < calls.length) out.push(`Stopped: ${calls.length - i - 1} call(s) not run.`); const t = out.join('\n'); return {ok: false, text: t, error: t}; }
      }
      return {text: out.join('\n')};
    },
    async office_screenshot() { return {image: await window.SWLink.grab(frame.contentWindow.document.querySelector('canvas')), text: ''}; },
    async office_new({discard}) { await guard(discard); await load(`${document.documentElement.lang === 'en' ? 'Untitled' : '새 문서'}.${ext}`, await blank()); return {text: `New .${ext} document.`}; },
    async office_open({name, data_base64, discard}) {
      if (!name.toLowerCase().endsWith('.' + ext)) throw new Error(`This editor opens .${ext} files.`);
      await guard(discard); await load(name, window.SWLink.bytes(data_base64).buffer); return {text: `Opened ${name}.`};
    },
    async office_save({name}) {
      if (!name.toLowerCase().endsWith('.' + ext)) throw new Error(`The file name must end in .${ext}.`);
      saved = new Uint8Array((await office.snapshot()).bytes); return {file: {data_base64: window.SWLink.b64(saved)}, text: ''};
    },
  };
  return {
    host,
    onEvent(ev) { if (ev.type === 'dirty') dirty = ev.dirty; if (ev.type === 'documentChanged' && ev.source !== 'host') { turn = null; } if (ev.type === 'openFailed') console.warn('open failed', ev); },
    async serve(handle) {
      office = handle;
      const s = document.createElement('script'); s.src = '/tools/starcad-mcp/swlink.js';
      await new Promise((ok, no) => { s.onload = ok; s.onerror = () => no(new Error('swlink.js')); document.head.append(s); });
      window.SWLink.serve(app, (t, a) => { if (!Object.hasOwn(own, t)) throw new Error('unknown tool ' + t); return own[t](a); });
    },
    debug: () => ({turn: !!turn, used, dirty, tools: tools.length}),
  };
}
