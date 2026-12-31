/* 엔진 일꾼 (12/06 대표님 "1+3"). Rust 엔진(WASM)의 계산과 3D 그리기를 화면 스레드 밖(Web Worker)에서 돌린다.
   - 화면 캔버스(#gl)는 transferControlToOffscreen 으로 넘겨받아 여기서 그린다
   - 화면 → 일꾼: {t:'start', mod, v, gl, canvas, cores} 한 번, 그 뒤 {t:'ipc', s} (window.ipc.postMessage 의 글 그대로)
   - 일꾼 → 화면: {t:'ready', backend, ms, threads, mt}, {t:'out', s} (엔진이 돌려준 화면 함수 줄들), {t:'fail', m, started}
   - 격리된 페이지(crossOriginIsolated, 홈페이지판)에서 여러 스레드판(cadpro_mt)을 받으면 계산 스레드(swthread.js)를 띄워
     rayon 일꾼으로 쓴다(STEP 읽기·도면 투영·렌더 준비 등 rayon 을 쓰는 계산이 코어 수만큼 나뉨). 아니면 한 스레드.
   서버로 가는 것은 없다. eval·동적 import 를 쓰지 않는다 */
'use strict';
let app = null, oc = null, M = null, busy = false, started = false, panicText = '';
const q = [];
const cerr = console.error;
console.error = function () { try { const t = [].map.call(arguments, String).join(' '); if (/panicked at/.test(t)) panicText = t.split('\n').slice(0, 3).join(' ').slice(0, 300); } catch (e) {} return cerr.apply(console, arguments); };
const fail = m => { const s = started; app = null; postMessage({ t: 'fail', m: panicText || m || '', started: s }); };
const feed = s => {
  const o = JSON.parse(s);
  if (o.t === 'view') {                       // 캔버스가 곧 뷰: 크기는 여기서 맞춘다 (engine.js 화면 스레드 판과 같은 규칙)
    const d = Math.min(o.dpr || 1, 2), w = Math.max(2, Math.round(o.w * d)), h = Math.max(2, Math.round(o.h * d));
    if (oc.width !== w || oc.height !== h) { oc.width = w; oc.height = h; }
    o.dpr = 1; o.x = 0; o.y = 0; o.w = w; o.h = h; s = JSON.stringify(o);
  }
  app.ipc(s);
};
const pump = () => {
  if (!app || busy) return; busy = true;
  try { let n = 0; while (q.length) { n++; feed(q.shift()); } const out = app.frame(); if (out) postMessage({ t: 'out', s: out }); if (n) postMessage({ t: 'ack', n }); }   // 12/31 ack: 화면이 「엔진이 아직 계산 중」을 알게(글 명령이 무거운 필렛·대칭을 기다리지 않고 지난 답을 돌려주던 것)
  catch (e) { console.error(e); fail(String(e && e.message || e)); } finally { busy = false; }
};
const raf = typeof self.requestAnimationFrame === 'function' ? f => self.requestAnimationFrame(f) : f => setTimeout(f, 16);
const loop = () => { pump(); if (app) raf(loop); };

// 계산 스레드 n 개를 띄우고 모두 준비될 때까지 기다린 뒤 rayon 풀을 만든다(띄우는 동안 이 스레드가 멈추면 안 됨)
const startPool = async (js, module, memory, n) => {
  const ready = [];
  await Promise.all(Array.from({ length: n }, () => new Promise((ok, no) => {
    const w = new Worker('swthread.js?v=' + VER);
    w.onmessage = e => { if (e.data === 'ready') { ready.push(w); ok(); } };
    w.onerror = e => no(new Error('계산 스레드를 띄우지 못함: ' + (e.message || '')));
    w.postMessage({ t: 'init', js, module, memory });
  })));
  self.swSpawnThread = ptr => { const w = ready.shift(); if (w) w.postMessage({ t: 'run', ptr }); };
  return M.mt_build_pool(n);
};

let VER = '';
self.onmessage = async e => {
  const d = e.data || {};
  if (d.t === 'ipc') { q.push(d.s); return; }
  if (d.t !== 'start' || M) return;
  VER = d.v || '';
  const t0 = performance.now();
  try {
    const js = d.mod + '.js?v=' + VER;
    importScripts(js);
    M = wasm_bindgen;
    let mt = false, threads = 1;
    if (d.mod === 'cadpro_mt') {
      // 여러 스레드판: 모듈을 한 번 컴파일해 계산 스레드들과 같은 공유 메모리로 나눠 쓴다
      const module = d.module || await WebAssembly.compileStreaming(fetch(d.mod + '_bg.wasm?v=' + VER));
      const ex = await M({ module_or_path: module });
      const n = d.threads > 0 ? Math.min(32, d.threads) : Math.max(1, Math.min(16, (d.cores || 2) - 1));     // 화면 스레드 몫으로 하나 남김 (localStorage swcad.threads 로 바꿔 볼 수 있음)
      try { mt = !!(await startPool(js, module, ex.memory, n)); } catch (err) { console.error(err); mt = false; }
      threads = M.mt_threads();
    } else {
      await M({ module_or_path: d.module || (d.mod + '_bg.wasm?v=' + VER) });   // 12/31: 화면이 컴파일해 넘긴 모듈이 있으면 그것(다시 받지 않음)
    }
    oc = d.canvas;
    app = await M.App.create_offscreen(oc, !!d.gl);
    started = true;
    postMessage({ t: 'ready', backend: app.backend(), ms: performance.now() - t0, threads, mt });
    raf(loop);
  } catch (err) { console.error(err); fail(String(err && err.message || err)); }
};
