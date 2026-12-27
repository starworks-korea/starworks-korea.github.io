/* 판재 성형 양해법 솔버 일꾼 (swform.wasm, Rust — starworks-cae-library tools/forming/swform). 화면이 멈추지 않게 따로 돌고, 시점마다 형상·값을 보냄.
   받기 {wasm, deck, wall, thfail, frames, ctl?: SharedArrayBuffer} → 보내기 {log} · {start} · {frame} · {end, err?, ms}
   ctl(공유 메모리): Int32 [0] 상태(0 풀기 · 1 멈춤 · 2 그만), Float64 1~5 = 홀더 힘 배율 · 마찰 · 펀치 속도 배율 · 펀치 깊이 mm · 찢어짐 기준(비율), NaN = 덱 그대로 */
onmessage = async e => {
  const o = e.data; let W; const dec = new TextDecoder(), S = (p, n) => dec.decode(new Uint8Array(W.memory.buffer, p, n).slice()), F = (p, n) => new Float32Array(W.memory.buffer, p, n).slice();
  const I = o.ctl ? new Int32Array(o.ctl, 0, 2) : null, D = o.ctl ? new Float64Array(o.ctl, 8, 5) : null;
  const env = { sw_now: () => performance.now(), sw_log: (p, n) => postMessage({ log: S(p, n) }),
    sw_start: (p, n, x, nx, q, nq, g, ng) => { const X = F(x, nx), Q = new Uint32Array(W.memory.buffer, q, nq).slice(), G = F(g, ng); postMessage({ start: { head: S(p, n), x: X, quads: Q, tri: G } }, [X.buffer, Q.buffer, G.buffer]); },
    sw_frame: (m, nm, x, nx, v, nv) => { const X = F(x, nx), V = F(v, nv); postMessage({ frame: { m: Array.from(new Float64Array(W.memory.buffer, m, nm)), x: X, ev: V } }, [X.buffer, V.buffer]); },
    sw_poll: c => { if (!I) return 1; while (Atomics.load(I, 0) === 1) Atomics.wait(I, 0, 1); if (Atomics.load(I, 0) === 2) return 0; const C = new Float64Array(W.memory.buffer, c, 5); for (let k = 0; k < 5; k++) if (D[k] === D[k]) C[k] = D[k]; return 1; } };
  try { const r = await fetch(o.wasm); if (!r.ok) throw new Error('swform.wasm ' + r.status); W = (await WebAssembly.instantiate(await r.arrayBuffer(), { env })).instance.exports;
    const b = new TextEncoder().encode(o.deck), p = W.sf_alloc(b.length); new Uint8Array(W.memory.buffer, p, b.length).set(b); const t0 = performance.now(), rc = W.sf_run(p, b.length, o.wall ? 1 : 0, o.thfail || 0, o.frames || 240);
    postMessage({ end: true, err: rc ? S(W.sf_out_ptr(), W.sf_out_len()) : null, ms: performance.now() - t0 }); } catch (x) { postMessage({ end: true, err: String((x && x.message) || x), ms: 0 }); }
};
