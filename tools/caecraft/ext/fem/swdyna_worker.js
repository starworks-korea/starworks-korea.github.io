/* 블랭킹·드레이핑 양해법 솔버 일꾼 (swdyna.wasm, Rust — starworks-cae-library MOD-021). 화면이 멈추지 않게 따로 돌리고 끝나면 닫음.
   받기 {wasm, fn: 'sd_blank'|'sd_run'|'sd_drape', text} → 보내기 {out, ms} 또는 {err} */
onmessage = async e => {
  const { wasm, fn, text } = e.data;
  try {
    const r = await fetch(wasm); if (!r.ok) throw new Error('swdyna.wasm ' + r.status);
    const W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports;
    const b = new TextEncoder().encode(text), p = W.sd_alloc(b.length); new Uint8Array(W.memory.buffer, p, b.length).set(b);
    const t0 = Date.now(); W[fn](p, b.length); W.sd_free(p, b.length);
    postMessage({ out: new TextDecoder().decode(new Uint8Array(W.memory.buffer, W.sd_out_ptr(), W.sd_out_len()).slice()), ms: Date.now() - t0 });
  } catch (x) { postMessage({ err: String(x && x.message || x) }); }
};
