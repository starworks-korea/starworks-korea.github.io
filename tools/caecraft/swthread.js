/* 계산 스레드 하나 (여러 스레드판 cadpro_mt 전용, 12/06 "1+3"). 엔진 일꾼(swengine_worker.js)이 띄운다.
   같은 WASM 모듈·공유 메모리로 엔진을 한 벌 더 붙이고, rayon 일꾼으로 계속 돈다. 화면은 만지지 않는다 */
'use strict';
self.onmessage = e => {
  const d = e.data || {};
  if (d.t === 'init') {
    importScripts(d.js);
    wasm_bindgen.initSync({ module: d.module, memory: d.memory, thread_stack_size: 4 * 1024 * 1024 });
    postMessage('ready');
  } else if (d.t === 'run') {
    wasm_bindgen.mt_thread_run(d.ptr);   // 돌아오지 않음 (rayon 일꾼 고리)
  }
};
