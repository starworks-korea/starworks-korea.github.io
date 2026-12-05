/* 브라우저판 엔진 켜기 (47번 기획서). 웹 페이지에서 Rust 엔진(WASM)을 이 기기 안에서 돌린다. 서버로 가는 것은 없다.
   PC 설치판(window.ipc 가 이미 있음)에서는 아무것도 하지 않는다. bridge.js 보다 먼저 읽혀야 한다. */
(function () {
  'use strict';
  if (window.ipc) return;
  let app = null, busy = false; const q = [];
  const gl = () => document.querySelector('#gl');
  // 엔진이 돌려준 "window.이름&&이름(값…)" 한 줄을 그 함수 호출로 바꾼다 (eval 을 쓰지 않는다)
  const run = line => { const m = /^window\.(\w+)&&\1\(([\s\S]*)\)$/.exec(line); if (!m) return; const f = window[m[1]]; if (typeof f !== 'function') return;
    let a; try { a = JSON.parse('[' + m[2] + ']'); } catch (e) { return console.error('엔진 글을 읽지 못함', line.slice(0, 120)); } f.apply(window, a); };
  const feed = s => {
    const o = JSON.parse(s);
    if (o.t === 'view') {                         // 브라우저에서는 #gl 캔버스가 곧 뷰. 크기는 여기서 맞춘다
      const d = Math.min(o.dpr || 1, 2), c = gl(), w = Math.max(2, Math.round(o.w * d)), h = Math.max(2, Math.round(o.h * d));
      if (c && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
      o.dpr = 1; o.x = 0; o.y = 0; o.w = w; o.h = h; s = JSON.stringify(o);
    }
    app.ipc(s);
  };
  const pump = () => { if (!app || busy) return; busy = true; try { while (q.length) feed(q.shift()); const out = app.frame(); if (out) out.split('\u0001').forEach(run); }
    catch (e) { console.error(e); fail(String(e && e.message || e)); } finally { busy = false; } };
  const loop = () => { pump(); requestAnimationFrame(loop); };
  // 엔진(Rust)이 멈추면 그 까닭(panicked at …)을 붙잡아 화면에 크게 알린다 — 조용히 먹통이 되지 않게
  let panicText = ''; const cerr = console.error; console.error = function () { try { const t = [].map.call(arguments, String).join(' '); if (/panicked at/.test(t)) panicText = t.split('\n').slice(0, 3).join(' ').slice(0, 300); } catch (e) {} return cerr.apply(console, arguments); };
  const GLKEY = 'swcad.glonly'; const glOnly = () => { try { return localStorage.getItem(GLKEY) === '1'; } catch (e) { return false; } };
  let retried = false;
  const fail = m => { const started = !!(window.SWWEB && window.SWWEB.ready); app = null; const why = (panicText || m || '').replace(/\/root\/\.cargo\/registry\/src\/[^/]+\//, '');
    const b = document.querySelector('#msg'); if (b) b.textContent = (started ? '엔진이 멈췄습니다: ' : '엔진을 켜지 못했습니다: ') + why; window.SWWEB_ERR = why;
    window.SWWEB.dead = true; try { if (typeof tree === 'function') tree(); } catch (e) {}
    // WebGPU 로 돌다가 멈췄으면: 이 기기는 다음부터 WebGL2 로 켜도록 적어 두고, 바로 WebGL2 로 다시 켠다(그리던 것은 사라진다)
    const wasGpu = /WebGpu/i.test(window.SWWEB.backend || '') || (!started && !glOnly());
    if (wasGpu && !glOnly() && !retried) { retried = true; try { localStorage.setItem(GLKEY, '1'); } catch (e) {}
      try { if (typeof notice === 'function') notice('그래픽 방식을 바꿔 다시 켭니다', 'WebGPU 에서 엔진이 멈춰 WebGL2 로 다시 시작합니다. 까닭: ' + why); } catch (e) {}
      setTimeout(() => { try { location.reload(); } catch (e) {} }, 1800); return; }
    try { if (typeof notice === 'function') notice(started ? '엔진이 멈췄습니다' : '엔진을 켜지 못했습니다', '페이지를 새로 고치면 다시 시작합니다. 까닭: ' + why); } catch (e) {} };
  window.SWWEB = { ready: false, backend: '' };
  window.ipc = { postMessage: s => { q.push(s); } };   // 엔진이 켜지기 전에 온 것은 모아 둔다
  window.startEngine = async () => {
    // 51번 1단계: WebGPU 가 있는 기기는 작은 WebGPU 전용 엔진(cadpro), 없거나 WebGL2 로 다시 켤 때는 WebGL 겸용 엔진(cadpro_gl) 한 벌만 읽는다
    // navigator.gpu 가 있어도 어댑터가 없는 기기(막힌 GPU·일부 리눅스·Firefox)가 있어, 어댑터를 먼저 물어보고 없으면 처음부터 WebGL 판을 읽는다(새로 고침 없이)
    let gpuOk = false; if (!glOnly() && navigator.gpu) { try { gpuOk = !!(await navigator.gpu.requestAdapter()); } catch (e) { gpuOk = false; } }
    const mod = gpuOk ? 'cadpro' : 'cadpro_gl', t0 = performance.now();
    window.SWWEB.mod = mod;
    try {
      // 아티팩트에서 이미 검증된 방식: script 로 읽고 전역 wasm_bindgen 을 쓴다
      await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = mod + '.js?v=175'; sc.onload = ok; sc.onerror = () => no(new Error('cadpro.js 를 불러오지 못했습니다')); document.head.append(sc); });
      const m = wasm_bindgen; await m({ module_or_path: mod + '_bg.wasm?v=175' });
      const old = gl(), c = document.createElement('canvas'); c.id = 'gl'; old.replaceWith(c);
      const r = document.querySelector('#view').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); c.width = Math.max(2, Math.round(r.width * d)); c.height = Math.max(2, Math.round(r.height * d));
      app = await m.App.create(c, glOnly());
      window.SWWEB.ready = true; window.SWWEB.backend = app.backend(); window.SWWEB.ms = performance.now() - t0;
      requestAnimationFrame(loop);
    } catch (e) { console.error(e); fail(String(e && e.message || e)); }
  };
})();
