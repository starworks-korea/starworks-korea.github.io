/* 스타캐드 크래프트 앱 연결 — 2D CAD·CAM·한글·워드·엑셀·파워포인트 페이지를 내 PC 의 starcad-mcp 에 잇는다 (MIT)
   - 페이지는 SWLink.serve(앱이름, 처리함수) 만 부른다. 처리함수(도구, 값) → {text, image, file, files}
   - 연결은 사용자가 켤 때만 연다: 주소 ?mcp=1(starcad-mcp 가 처음 열 때 붙임)로 켜고 ?mcp=0 으로 끈다. 켠 것은 이 브라우저에 기억
   - 받는 곳은 ws://127.0.0.1:47820 하나뿐이고 밖으로 보내는 것은 없다. 홈페이지·내 PC 주소가 아닌 곳에서는 열지 않는다
   - 크롬 안의 Claude(확장)는 창구 없이 SWLink.call(도구, 값) 을 바로 부른다 */
(() => {
  'use strict';
  if (window.SWLink) return;
  const PORT = 47820, HOME = /^(https:\/\/starworks-korea\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;
  const ko = () => !/^en\b/i.test(new URLSearchParams(location.search).get('lang') || document.documentElement.lang || navigator.language);
  const T = (k, e) => (ko() ? k : e);
  // 맨 위 창이거나 같은 홈페이지 안에 끼워진 창(2D CAD 옆 CAM)만
  const inside = () => { try { return window.top.location.origin === location.origin; } catch { return false; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let app = '', handler = null, ready = Promise.resolve(), ws = null, state = 'off', timer = 0, wait = 1000, chip = null, queue = Promise.resolve(), calls = 0, also = [];
  const key = () => 'swlink.' + app;
  const isOn = () => { try { return localStorage.getItem(key()) === '1'; } catch { return state !== 'off'; } };

  async function run(tool, args) {
    if (!handler) throw new Error('SWLink.serve has not been called yet');
    await ready;
    return handler(tool, args || {});
  }
  // 한 번에 하나씩, 받은 차례대로
  const call = (tool, args) => { const p = queue.then(() => run(tool, args)); queue = p.catch(() => {}); return p; };

  function paint() {
    if (!chip) {
      if (!document.body || window.top !== window) return;
      chip = document.createElement('button'); chip.type = 'button'; chip.id = 'swlink-chip';
      chip.style.cssText = 'position:fixed;left:50%;top:3px;transform:translateX(-50%);z-index:9000;border:0;border-radius:11px;color:#fff;font:600 12px/22px system-ui,sans-serif;height:22px;padding:0 10px;cursor:pointer;white-space:nowrap';
      chip.onclick = () => { if (confirmOff) { set(false); } else { confirmOff = true; paint(); setTimeout(() => { confirmOff = false; paint(); }, 4000); } };
      document.body.append(chip);
    }
    chip.hidden = state === 'off';
    chip.style.display = state === 'off' ? 'none' : '';
    chip.style.background = confirmOff ? '#b91c1c' : state === 'on' ? '#15803d' : '#64748b';
    chip.textContent = confirmOff ? T('한 번 더 누르면 연결을 끕니다', 'Press again to disconnect') : state === 'on' ? T('Claude 연결됨', 'Claude linked') : state === 'busy' ? T('다른 탭이 연결됨', 'Linked in another tab') : T('Claude 기다리는 중', 'Waiting for Claude');
  }
  let confirmOff = false;
  const to = (s) => { state = s; paint(); };
  function later() { clearTimeout(timer); if (!isOn()) return to('off'); timer = setTimeout(connect, wait); wait = Math.min(wait * 1.5, 10000); }
  function connect() {
    clearTimeout(timer);
    if (ws || !isOn() || !HOME.test(location.origin) || !inside()) return;
    // 끼워진 창(CAM)은 바깥 창이 이어진 탭에서만 잇는다. 탭이 둘일 때 서로 다른 탭에 붙지 않게 한다
    if (window.top !== window && window.top.SWLink && window.top.SWLink.status() !== 'on') { wait = 700; return later(); }
    let s; try { s = new WebSocket(`ws://127.0.0.1:${PORT}/app/${app}`); } catch { return later(); }
    ws = s; if (state !== 'busy') to('wait');
    let refused = false;
    s.onopen = () => { wait = 1000; s.send(JSON.stringify({ hello: 'starcad-app', app, url: location.origin + location.pathname, title: document.title })); };
    s.onmessage = async (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.busy) { refused = true; return to('busy'); }
      if (m.hello) return to('on');
      if (m.id == null || !m.tool) return;
      calls++;
      let r; try { r = { ok: true, ...(await call(m.tool, m.args)), id: m.id }; } catch (x) { r = { id: m.id, ok: false, error: String((x && x.message) || x) }; }
      if (s.readyState === 1) s.send(JSON.stringify(r));
    };
    s.onclose = () => { if (ws === s) ws = null; if (!refused) state = 'wait'; later(); };
    s.onerror = () => {};
  }
  function set(v) {
    for (const k of [app, ...also]) try { v ? localStorage.setItem('swlink.' + k, '1') : localStorage.removeItem('swlink.' + k); } catch {}
    apply(v);
  }
  function apply(v) {
    confirmOff = false; wait = 500;
    if (v) { to('wait'); connect(); } else { clearTimeout(timer); to('off'); if (ws) ws.close(); }
  }

  /** WebGL·WebGPU 화면은 그린 그 순간에만 읽을 수 있다. 다시 그리게 하고 같은 차례에 찍는다 */
  async function grab(canvas, max = 1400, poke) {
    const w = canvas.ownerDocument.defaultView, small = document.createElement('canvas'); small.width = small.height = 24;
    const sc = small.getContext('2d', { willReadFrequently: true });
    const nudge = poke || (() => { const r = canvas.getBoundingClientRect(); for (const d of [0, 1]) canvas.dispatchEvent(new w.PointerEvent('pointermove', { bubbles: true, clientX: r.left + r.width / 2 + d, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: -1 })); });
    if (document.hidden) throw new Error('The tab is in the background, so the screen is not being drawn. Ask the user to bring this tab to the front.');
    const shot = () => {
      sc.clearRect(0, 0, 24, 24); sc.drawImage(canvas, 0, 0, 24, 24);
      const d = sc.getImageData(0, 0, 24, 24).data; let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8 && d[i] + d[i + 1] + d[i + 2] > 0) lit++;
      if (lit < 24) return null;
      const k = Math.min(1, max / Math.max(canvas.width, canvas.height)), o = document.createElement('canvas'); o.width = Math.round(canvas.width * k); o.height = Math.round(canvas.height * k);
      const c = o.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(canvas, 0, 0, o.width, o.height); return o.toDataURL('image/png');
    };
    let last = null;
    for (let i = 0; i < 40; i++) {
      if (i % 4 === 0) nudge();
      // 앱이 이번 차례에 건 그리기 뒤에 오도록 두 번 건다
      const got = await new Promise((r) => w.requestAnimationFrame(() => { let v = null; try { v = shot(); } catch {} if (v) return r(v); const ch = new MessageChannel(); ch.port1.onmessage = () => { try { v = shot(); } catch {} r(v); }; ch.port2.postMessage(0); }));
      if (got) { if (last) return got; last = got; }
    }
    if (last) return last;
    throw new Error('Could not read the screen picture.');
  }
  const b64 = (u) => { u = u instanceof Uint8Array ? u : new Uint8Array(u); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  window.SWLink = {
    serve(name, fn, opt = {}) {
      app = name; handler = fn; also = opt.also || []; if (opt.ready) ready = Promise.resolve(opt.ready);
      const q = new URLSearchParams(location.search).get('mcp');
      if (q === '1') set(true); else if (q === '0') set(false); else if (isOn()) apply(true);
      // 다른 탭이나 바깥 창에서 켜고 끈 것을 따라간다
      addEventListener('storage', (e) => { if (e.key === key() && (e.newValue === '1') !== (state !== 'off')) apply(e.newValue === '1'); });
    },
    call, set, grab, b64, bytes, sleep, isOn: () => isOn(), status: () => state, get app() { return app; }, get calls() { return calls; },
  };
})();
