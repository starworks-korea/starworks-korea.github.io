// flowsolve_worker.js — 브라우저 안 유동 솔버(flow2d = swx_flow2d v0.1.2 와 같은 알고리즘, Rust→wasm) 실행용 Worker.
// 화면 → Worker : {op:'run', flw:'<.flw 글>', wasm?:'<flowsolve.wasm 주소>'} , {op:'stop'}
//                 {op:'run', fdom:'<.fdom 범용 영역 글>'} → 먼저 격자를 만들고({t:'mesh', report, flw}) 이어서 푼다
//                 {op:'mesh', fdom} → 격자만 만들어 {t:'mesh', report, flw} 를 보내고 닫힘
// Worker → 화면 : {t:'frame', name:'flow_0007.vtk', time, text}   (outdt 마다)
//                 {t:'hist', text:'<history.csv 에 더해진 줄>'}
//                 {t:'prog', time, tend, step, dt, status:{…상태 JSON…}}
//                 {t:'done', summary, history, log, diverged}
//                 {t:'err', msg}
// 끝나거나 멈추면 Worker 는 스스로 닫힌다.
'use strict';
let ex = null, h = -1, stop = false;
const dec = new TextDecoder(), enc = new TextEncoder();
function txt(ptr) { const n = ex.fl_outlen(); return dec.decode(new Uint8Array(ex.memory.buffer, ptr, n)); }
async function load(url) {
  const r = await fetch(url || new URL('flowsolve.wasm', self.location.href));
  const b = await r.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(b, {});
  ex = instance.exports;
}
async function run(msg) {
  try {
    if (!ex) await load(msg.wasm);
    let flw = msg.flw || '';
    if (msg.fdom) {
      const fb = enc.encode(msg.fdom);
      const fp = ex.fl_alloc(fb.length);
      new Uint8Array(ex.memory.buffer, fp, fb.length).set(fb);
      const rc = ex.fl_mesh(fp, fb.length);
      ex.fl_free(fp, fb.length);
      const out = txt(ex.fl_outptr());
      if (rc !== 0) { postMessage({ t: 'err', msg: out }); return close(); }
      flw = out;
      postMessage({ t: 'mesh', report: txt(ex.fl_mesh_report()), flw });
      if (msg.op === 'mesh') return close();
    }
    const bytes = enc.encode(flw);
    const p = ex.fl_alloc(bytes.length);
    new Uint8Array(ex.memory.buffer, p, bytes.length).set(bytes);
    h = ex.fl_new(p, bytes.length);
    ex.fl_free(p, bytes.length);
    if (h < 0) { postMessage({ t: 'err', msg: txt(ex.fl_outptr()) || '.flw 를 읽지 못했습니다' }); return close(); }
    let sentFrames = 0, sentHist = 0, nstep = 50;
    for (;;) {
      const t0 = performance.now();
      const rc = ex.fl_run(h, nstep);
      const el = performance.now() - t0;
      nstep = Math.max(1, Math.min(5000, Math.round(nstep * 150 / Math.max(el, 1)))); // 한 번에 약 0.15 초
      const nf = ex.fl_frames(h);
      for (; sentFrames < nf; sentFrames++) {
        const text = txt(ex.fl_frame(h, sentFrames));
        const m = /t=([-+0-9.eE]+)/.exec(text);
        postMessage({ t: 'frame', name: 'flow_' + String(sentFrames).padStart(4, '0') + '.vtk', time: m ? +m[1] : null, text });
      }
      const hist = txt(ex.fl_text(h, 1));
      if (hist.length > sentHist) { postMessage({ t: 'hist', text: hist.slice(sentHist) }); sentHist = hist.length; }
      const st = JSON.parse(txt(ex.fl_text(h, 0)));
      postMessage({ t: 'prog', time: st.t, tend: st.tend, step: st.step, dt: st.dt, status: st });
      if (rc !== 0 || stop) {
        postMessage({ t: 'done', summary: txt(ex.fl_text(h, 3)), history: hist, log: txt(ex.fl_text(h, 2)),
                      diverged: rc === 2, stopped: stop && rc === 0 });
        ex.fl_drop(h); return close();
      }
      await new Promise(r => setTimeout(r, 0));   // 멈춤 메시지를 받을 틈
    }
  } catch (e) { postMessage({ t: 'err', msg: String(e && e.message || e) }); close(); }
}
onmessage = (e) => {
  const m = e.data || {};
  if (m.op === 'run' || m.op === 'mesh') run(m);
  else if (m.op === 'stop') stop = true;
};
