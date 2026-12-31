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
  const pump = () => { if (!app || app.worker || busy) return; busy = true; try { while (q.length) feed(q.shift()); const out = app.frame(); if (out) out.split('\u0001').forEach(run); }
    catch (e) { console.error(e); fail(String(e && e.message || e)); } finally { busy = false; } };
  const loop = () => { pump(); requestAnimationFrame(loop); };
  // 엔진(Rust)이 멈추면 그 까닭(panicked at …)을 붙잡아 화면에 크게 알린다 — 조용히 먹통이 되지 않게
  let panicText = ''; const cerr = console.error; console.error = function () { try { const t = [].map.call(arguments, String).join(' '); if (/panicked at/.test(t)) panicText = t.split('\n').slice(0, 3).join(' ').slice(0, 300); } catch (e) {} return cerr.apply(console, arguments); };
  const GLKEY = 'swcad.glonly'; const glOnly = () => { try { return localStorage.getItem(GLKEY) === '1'; } catch (e) { return false; } };
  let retried = false;
  // 96번 기획서: 시작 때 고른 커널 (localStorage swcad.kernel = mesh|brep). brep 이면 B-rep 묶음(cadpro_brep, WebGPU·WebGL 겸용)을 화면 스레드에서 켠다.
  // 그 묶음을 못 받거나 못 켜면 이번 창(sessionStorage)만 메쉬 모드로 다시 연다
  const KKEY = 'swcad.kernel'; const kernelMode = () => { try { return localStorage.getItem(KKEY) === 'brep' ? 'brep' : 'mesh'; } catch (e) { return 'mesh'; } };
  const brepFailed = () => { try { return sessionStorage.getItem('swcad.brepfail') === '1'; } catch (e) { return false; } };
  const brepFallback = why => { try { sessionStorage.setItem('swcad.brepfail', '1'); } catch (e) {}
    try { if (typeof notice === 'function') notice('B-rep 정밀 모드를 켜지 못했습니다', '메쉬(도메인) 모드로 다시 엽니다. 까닭: ' + why); } catch (e) {}
    setTimeout(() => { try { location.reload(); } catch (e) {} }, 1800); };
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
    const mod = gpuOk ? 'cadpro' : 'cadpro_gl';
    window.SWWEB.kernel = 'mesh';
    if (kernelMode() === 'brep' && !brepFailed()) return startMain('cadpro_brep', true);   // B-rep 은 아직 일꾼(Worker) 없이 화면 스레드에서
    // 12/06 "1+3": 엔진을 Web Worker 로 (화면이 멈추지 않게). 격리된 페이지(홈페이지판)면 여러 스레드판(cadpro_mt)
    if (workerOk()) { try { if (await startWorker(gpuOk)) return; } catch (e) { console.warn('엔진 일꾼을 켜지 못해 화면 스레드에서 켭니다', e); } }
    await startMain(mod);
  };
  const VER = '233.171';  // V233.171 화면이 컴파일한 wasm 을 일꾼에 넘김(두 번 받지 않음) · V233.168 일꾼 ack(엔진 계산 중 알기) · 앞: V233.164 V233.164 엔진 다시 빌드(4화면 보기 quad) · 앞: V233.130 엔진 다시 빌드(트리 이름 바꾸기 rename·맨 위 새 문서 + V233.122 사진 깔기 평면) — 옛 wasm 캐시를 쓰지 않게
  const noWorker = () => { try { return localStorage.getItem('swcad.noworker') === '1'; } catch (e) { return false; } };
  const workerOk = () => !noWorker() && typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && !!(window.HTMLCanvasElement && HTMLCanvasElement.prototype.transferControlToOffscreen);
  const isolated = () => self.crossOriginIsolated === true && typeof SharedArrayBuffer === 'function';
  window.SWWEB.cores = navigator.hardwareConcurrency || 1;
  // 엔진 일꾼 켜기. 켜지기 전에 실패하면 false (새 캔버스로 화면 스레드판을 켠다)
  let SENT = 0, ACK = 0;
  const startWorker = gpuOk => new Promise(done => {
    const mod = isolated() ? 'cadpro_mt' : (gpuOk ? 'cadpro' : 'cadpro_gl'), t0 = performance.now();
    window.SWWEB.mod = mod;
    const old = gl(), c = document.createElement('canvas'); c.id = 'gl'; old.replaceWith(c);
    const r = document.querySelector('#view').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); c.width = Math.max(2, Math.round(r.width * d)); c.height = Math.max(2, Math.round(r.height * d));
    let off, w, settled = false;
    const giveUp = why => { if (settled) return; settled = true; try { w && w.terminate(); } catch (e) {} console.warn('엔진 일꾼 실패:', why);
      const c2 = document.createElement('canvas'); c2.id = 'gl'; gl().replaceWith(c2); window.SWWEB.worker = false; done(false); };
    try { off = c.transferControlToOffscreen(); w = new Worker('swengine_worker.js?v=' + VER); } catch (e) { return giveUp(String(e && e.message || e)); }
    w.onerror = e => { if (!settled) giveUp(e.message || '일꾼 스크립트 오류'); };
    w.onmessage = e => {
      const m = e.data || {};
      if (m.t === 'out') { m.s.split('\u0001').forEach(run); return; }
      if (m.t === 'ack') { ACK += m.n; return; }
      if (m.t === 'ready') {
        settled = true; app = { worker: w };
        window.ipc.postMessage = s => { SENT++; w.postMessage({ t: 'ipc', s }); };
        while (q.length) { SENT++; w.postMessage({ t: 'ipc', s: q.shift() }); }
        window.SWWEB.pending = () => Math.max(0, SENT - ACK);   // 12/31: 일꾼이 아직 처리하지 않은 엔진 명령 수(0 = 한가함)
        Object.assign(window.SWWEB, { ready: true, backend: m.backend, ms: performance.now() - t0, worker: true, threads: m.threads || 1, mt: !!m.mt });
        done(true); return;
      }
      if (m.t === 'fail') { if (!m.started && !settled) return giveUp(m.m); panicText = m.m || panicText; fail(m.m); }
    };
    // 12/31: 화면이 미리 받아 둔(preload) wasm 을 여기서 컴파일해 일꾼에 넘김 — 전에는 일꾼이 같은 6.7 MB 를 한 번 더 받았음(서버 기록 2번, 「preload 를 안 씀」 경고)
    const pre = WebAssembly.compileStreaming(fetch(mod + '_bg.wasm?v=' + VER)).catch(() => null);
    pre.then(module => { if (settled) return; let sent = false; if (module) try { w.postMessage({ t: 'start', module, mod, v: VER, gl: glOnly() || !gpuOk, canvas: off, cores: window.SWWEB.cores, threads: (() => { try { return +localStorage.getItem('swcad.threads') || 0; } catch (e) { return 0; } })() }, [off]); sent = true; } catch (e) { sent = false; }
    if (!sent) w.postMessage({ t: 'start', mod, v: VER, gl: glOnly() || !gpuOk, canvas: off, cores: window.SWWEB.cores, threads: (() => { try { return +localStorage.getItem('swcad.threads') || 0; } catch (e) { return 0; } })() }, [off]); });
    setTimeout(() => { if (!settled) giveUp('90초 안에 켜지지 않음'); }, 90000);
  });
  // B-rep 묶음은 23.6 MB 라 게시판(아티팩트) 한 파일 한도를 넘음 → gzip 으로 묶은 _bg.z.wasm(게시판이 .gz 를 안 받아 .wasm 이름)으로 올리고 여기서 푼다. 서버가 이미 풀어 보냈으면(앞 2바이트가 1f 8b 아님) 그대로. .z.wasm 이 없으면 .wasm
  const brepBytes = async mod => {
    try { const r = await fetch(mod + '_bg.z.wasm?v=' + VER); if (r.ok) { const u = new Uint8Array(await r.arrayBuffer());
      if (u[0] === 0x1f && u[1] === 0x8b && typeof DecompressionStream === 'function') return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      if (u[0] === 0x00 && u[1] === 0x61) return u; } } catch (e) { console.warn('B-rep .z.wasm 을 읽지 못해 .wasm 으로', e); }
    return mod + '_bg.wasm?v=' + VER;
  };
  const startMain = async (mod, brep) => {
    const t0 = performance.now();
    window.SWWEB.mod = mod; window.SWWEB.worker = false; window.SWWEB.threads = 1;
    try {
      // 아티팩트에서 이미 검증된 방식: script 로 읽고 전역 wasm_bindgen 을 쓴다
      await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = mod + '.js?v=' + VER; sc.onload = ok; sc.onerror = () => no(new Error(mod + '.js 를 불러오지 못했습니다')); document.head.append(sc); });
      const m = wasm_bindgen; await m({ module_or_path: brep ? await brepBytes(mod) : mod + '_bg.wasm?v=' + VER });
      const old = gl(), c = document.createElement('canvas'); c.id = 'gl'; old.replaceWith(c);
      const r = document.querySelector('#view').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); c.width = Math.max(2, Math.round(r.width * d)); c.height = Math.max(2, Math.round(r.height * d));
      app = await m.App.create(c, glOnly());
      if (brep) { if (!(typeof app.set_brep === 'function' && app.set_brep(true))) throw new Error('이 묶음에는 B-rep 커널이 없습니다'); window.SWWEB.kernel = 'brep'; }
      window.SWWEB.ready = true; window.SWWEB.backend = app.backend(); window.SWWEB.ms = performance.now() - t0;
      requestAnimationFrame(loop);
    } catch (e) { console.error(e); if (brep && !window.SWWEB.ready) { app = null; return brepFallback(String(e && e.message || e)); } fail(String(e && e.message || e)); }
  };
  window.SWWEB.kernelMode = kernelMode;
  // 정확 계산 요약 (body 를 안 주면 작업 중 바디). B-rep 모드가 아니면 null
  window.SWWEB.brepInfo = body => { try { return app && typeof app.brep_info === 'function' ? JSON.parse(app.brep_info(body == null ? -1 : body)) : null; } catch (e) { return null; } };
})();
