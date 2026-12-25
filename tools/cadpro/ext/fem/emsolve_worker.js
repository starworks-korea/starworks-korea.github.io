/* 브라우저 안 전자기장 솔버 일꾼 (emsolve.wasm = cae-library MOD-007 swx_em 의 Rust 판 swem). 화면이 멈추지 않게 따로 돌리고 끝나면 닫음.
   보냄 {wasm, text(.inp)} → 받음 {files: {summary.csv, result.frd, result.vtk, nodes.csv, result.json}, log, ms} 또는 {err} */
onmessage = async e => {
  const { wasm, text } = e.data;
  try {
    const r = await fetch(wasm); const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {}); const W = instance.exports;
    const enc = new TextEncoder().encode(text); const p = W.em_alloc(enc.length); new Uint8Array(W.memory.buffer, p, enc.length).set(enc);
    const t0 = Date.now(); const st = W.em_run(p, enc.length); const ms = Date.now() - t0;
    const dec = new TextDecoder(); const rd = (pp, l) => dec.decode(new Uint8Array(W.memory.buffer, pp, l));
    const log = rd(W.em_log_ptr(), W.em_log_len());
    if (st) { postMessage({ err: log || 'swem error ' + st }); return; }
    const files = {}; for (let i = 0; i < W.em_nfiles(); i++) files[rd(W.em_name_ptr(i), W.em_name_len(i))] = rd(W.em_data_ptr(i), W.em_data_len(i));
    postMessage({ files, log, ms, mem: W.memory.buffer.byteLength });
  } catch (x) { postMessage({ err: String((x && x.message) || x) }); }
};
