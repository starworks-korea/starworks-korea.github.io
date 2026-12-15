/* 브라우저 안 FEM 솔버 일꾼 (femsolve.wasm, Rust) — 123번 기획서. 화면이 멈추지 않게 따로 돌리고, 끝나면 일꾼째 닫아 메모리를 돌려줌 */
onmessage = async e => {
  const { wasm, text } = e.data;
  try {
    const r = await fetch(wasm); const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {}); const W = instance.exports;
    const enc = new TextEncoder().encode(text); const p = W.fs_alloc(enc.length); new Uint8Array(W.memory.buffer, p, enc.length).set(enc);
    const t0 = Date.now(); const st = W.fs_solve(enc.length); const ms = Date.now() - t0;
    const dec = new TextDecoder(); const rd = (pp, l) => dec.decode(new Uint8Array(W.memory.buffer, pp, l));
    if (st) { postMessage({ err: rd(W.fs_err_ptr(), W.fs_err_len()) }); return; }
    postMessage({ frd: rd(W.fs_frd_ptr(), W.fs_frd_len()), json: rd(W.fs_json_ptr(), W.fs_json_len()), ms, mem: W.memory.buffer.byteLength });
  } catch (x) { postMessage({ err: String((x && x.message) || x) }); }
};
