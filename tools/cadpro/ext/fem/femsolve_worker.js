/* 브라우저 안 FEM 솔버 일꾼 (femsolve.wasm, Rust) — 123번 기획서. 화면이 멈추지 않게 따로 돌리고, 끝나면 일꾼째 닫아 메모리를 돌려줌
   op 없음 = 풀기(fs_solve) · op 'topo' = 위상 최적화 반복(fs_topo, 169번) · op 'cut' = 밀도로 잘라 새 .inp·STL(fs_cut) · op 'refine' = 하중 길만 쪼갠 .inp(fs_refine). op 있으면 text + '\0' + opt */
onmessage = async e => {
  const { wasm, text, op, opt } = e.data;
  try {
    const r = await fetch(wasm); const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {}); const W = instance.exports;
    const enc = new TextEncoder().encode(op ? text + '\0' + (opt || '') : text); const p = W.fs_alloc(enc.length); new Uint8Array(W.memory.buffer, p, enc.length).set(enc);
    const t0 = Date.now(); const st = op === 'topo' ? W.fs_topo(enc.length) : op === 'cut' ? W.fs_cut(enc.length) : op === 'refine' ? W.fs_refine(enc.length) : W.fs_solve(enc.length); const ms = Date.now() - t0;
    const dec = new TextDecoder(); const rd = (pp, l) => dec.decode(new Uint8Array(W.memory.buffer, pp, l));
    if (st) { postMessage({ err: rd(W.fs_err_ptr(), W.fs_err_len()) }); return; }
    const o = { frd: rd(W.fs_frd_ptr(), W.fs_frd_len()), json: rd(W.fs_json_ptr(), W.fs_json_len()), ms, mem: W.memory.buffer.byteLength };
    if (op === 'cut' && W.fs_stl_len) o.stl = rd(W.fs_stl_ptr(), W.fs_stl_len());
    postMessage(o);
  } catch (x) { postMessage({ err: String((x && x.message) || x) }); }
};
