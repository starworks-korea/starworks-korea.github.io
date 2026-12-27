/* 브라우저 안 비선형 솔버 일꾼 (swnl.wasm, Rust — starworks-cae-library MOD-013). 화면이 멈추지 않게 따로 돌리고 끝나면 닫음.
   받기 {wasm, text, state?, remesh?: {max, h}} → 보내기 {code, files: [[이름, 글]…], segs, log, ms}
   code: 0 끝 · 3 수렴 실패/증분 한도 · 4 재격자 필요(remesh 를 안 주었거나 횟수를 다 씀) · 2 입력 오류
   remesh 를 주면 재격자 고리(2D 사각형·3D 사면체, nl_remesh 가 요소로 고름)를 여기서 돎: nl_run → 4 → nl_remesh(restart.inp, state.swx, h) → nl_set_state → nl_run … (구간마다 파일 이름 앞에 seg<N>_) */
onmessage = async e => {
  const { wasm, text, state, remesh, ctl } = e.data, I = ctl ? new Int32Array(ctl) : null;   // ctl(공유 메모리): 1 = 증분 사이에서 멈춤 (186번)
  try {
    const r = await fetch(wasm); const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), { env: {
      sw_log: (p, n) => postMessage({ log1: new TextDecoder().decode(new Uint8Array(X.memory.buffer, p, n).slice()) }),
      sw_inc: (m, nm, u, nu, ndf) => { const U = new Float64Array(X.memory.buffer, u, nu).slice(); postMessage({ inc: Array.from(new Float64Array(X.memory.buffer, m, nm)), u: U, ndf }, [U.buffer]); if (I) while (Atomics.load(I, 0) === 1) Atomics.wait(I, 0, 1); } } }); const X = instance.exports, W = instance.exports;
    const enc = new TextEncoder(), dec = new TextDecoder();
    const put = s => { const b = enc.encode(s); const p = W.nl_alloc(b.length); new Uint8Array(W.memory.buffer, p, b.length).set(b); return [p, b.length]; };
    const rd = (p, l) => dec.decode(new Uint8Array(W.memory.buffer, p, l).slice());
    const files = () => { const o = []; const n = W.nl_nfiles(); for (let i = 0; i < n; i++) o.push([rd(W.nl_name_ptr(i), W.nl_name_len(i)), rd(W.nl_data_ptr(i), W.nl_data_len(i))]); return o; };
    const log = () => rd(W.nl_log_ptr(), W.nl_log_len());
    const t0 = Date.now(); let inp = text, st = state || null, code = 0, segs = 0, all = [], L = '';
    for (;;) {
      if (st) { const [p, n] = put(st); W.nl_set_state(p, n); W.nl_free(p, n); }
      const [p, n] = put(inp); code = W.nl_run(p, n); W.nl_free(p, n); segs++;
      const F = files(); L += (segs > 1 ? `\n==== 구간 ${segs} / segment ${segs} ====\n` : '') + log();
      if (code === 2) { postMessage({ err: log() || 'swnl: input error' }); return; }
      all.push(F);
      if (code !== 4 || !remesh || segs > (remesh.max || 0)) break;
      const g = k => (F.find(f => f[0] === k) || [])[1];
      const ri = g('restart.inp'), sv = g('state.swx'); if (!ri || !sv) break;
      { const [a, b] = put(sv); W.nl_set_state(a, b); W.nl_free(a, b); }
      const [q, m] = put(ri); const rc = W.nl_remesh(q, m, +remesh.h || 0); W.nl_free(q, m);
      if (rc !== 0) { L += '\n재격자 실패 / remesh failed: ' + log(); break; }
      const R = files(); L += '\n' + log(); inp = (R.find(f => f[0] === 'restart.inp') || [])[1]; st = (R.find(f => f[0] === 'state.swx') || [])[1] || null;
      all[all.length - 1].push(...R.map(([k, v]) => ['remesh_' + k, v]));
      if (!inp) break;
    }
    const out = []; all.forEach((F, i) => F.forEach(([k, v]) => out.push([all.length > 1 && i < all.length - 1 ? `seg${i + 1}_${k}` : k, v])));
    postMessage({ code, files: out, segs, log: L, ms: Date.now() - t0, mem: W.memory.buffer.byteLength });
  } catch (x) { postMessage({ err: String((x && x.message) || x) }); }
};
