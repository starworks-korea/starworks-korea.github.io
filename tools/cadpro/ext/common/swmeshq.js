/* 격자 품질 공용 창구 window.SWMeshQ — 구조(FEM)·유동(Flow)·진동 등 모든 해석이 같이 씀 (기획 136번)
   계산은 Rust(ext/common/meshq.wasm, 소스 cad-shell/tools/meshq). 요소 종류: 3 삼각형, 4 사각형, 10 사면체, 6 쐐기, 8 육면체(꼭짓점만).
   SWMeshQ.compute(nodes Float64Array(nn*3), elems [[kind, i0, i1, ...], ...] 또는 {conn: Uint32Array(ne*8), kinds: Uint32Array(ne)})
     → Promise<{ q: Float32Array(요소), ar, flag(0 좋음·1 주의·2 나쁨), nq: Float32Array(절점: 둘레 요소 중 가장 나쁜 q), nf: Uint8Array(절점: 둘레 가장 나쁜 등급), s: 통계 }>
   색 세 가지는 유동 화면과 같음: 초록 #22C55E 좋음 · 노랑 #FACC15 주의 · 빨강 #EF4444 나쁨 (colorFlag, legendHtml)
   품질 q(0~1, 1 = 이상형): 삼각형·사면체 = 모양 계수(길쭉하면 작아짐), 사각형·육면체 = 꼭짓점 Jacobian 최솟값(찌그러짐; 길쭉함은 가로세로 비로 봄)
   통계 s: ne, hmin, havg, hmax(평균 변 길이 mm), qmin, qavg, armax, aravg, angmin, angmax, bad, warn, inv, worst(요소 순서)
   기준(LIMIT): 나쁨 = 가로세로 비 > 30 · q < 0.1 · 최소 각 < 5°(사면체 이면각)/10°(면 요소) · 뒤집힘, 주의 = 가로세로 비 > 10 · q < 0.3 */
(function () {
  'use strict';
  if (window.SWMeshQ) return;
  const BASE = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^/]*$/, '') : 'ext/common/';
  let WP = null;
  const wasm = () => WP || (WP = fetch(BASE + 'meshq.wasm').then(r => { if (!r.ok) throw new Error('meshq.wasm ' + r.status); return r.arrayBuffer(); }).then(b => WebAssembly.instantiate(b, {})).then(r => r.instance.exports));
  const KO = () => !(window.SW && SW.lang === 'en') && (document.documentElement.lang || 'ko') !== 'en';
  const T = (k, e) => KO() ? k : e;
  const LIMIT = { arBad: 30, arWarn: 10, qBad: 0.1, qWarn: 0.3, angTet: 5, angFace: 10 };
  async function compute(nodes, elems) {
    const X = await wasm();
    let conn, kinds;
    if (elems && elems.conn) { conn = elems.conn; kinds = elems.kinds; }
    else { const ne = elems.length; conn = new Uint32Array(ne * 8); kinds = new Uint32Array(ne); for (let e = 0; e < ne; e++) { const r = elems[e]; kinds[e] = r[0]; for (let i = 1; i < r.length && i <= 8; i++) conn[e * 8 + i - 1] = r[i]; } }
    const nn = nodes.length / 3, ne = kinds.length;
    const put = (a) => { const p = X.mq_alloc(a.byteLength); new Uint8Array(X.memory.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); return [p, a.byteLength]; };
    const N = nodes instanceof Float64Array ? nodes : Float64Array.from(nodes);
    const [pn, bn] = put(N), [pc, bc] = put(conn), [pk, bk] = put(kinds);
    X.mq_run(pn, nn, pc, pk, ne); X.mq_free(pn, bn); X.mq_free(pc, bc); X.mq_free(pk, bk);
    const buf = X.memory.buffer, cp = (p, n, Ty) => new Ty(buf, p, n).slice();
    const st = cp(X.mq_stats(), 16, Float64Array);
    const s = { ne: st[0], hmin: st[1], havg: st[2], hmax: st[3], qmin: st[4], qavg: st[5], armax: st[6], aravg: st[7], angmin: st[8], bad: st[9], warn: st[10], inv: st[11], worst: st[12], angmax: st[13] };
    return { q: cp(X.mq_q(), ne, Float32Array), ar: cp(X.mq_ar(), ne, Float32Array), flag: cp(X.mq_flag(), ne, Uint8Array), nq: cp(X.mq_nq(), nn, Float32Array), nf: cp(X.mq_nf(), nn, Uint8Array), s };
  }
  const FLAGC = [[0x22 / 255, 0xC5 / 255, 0x5E / 255], [0xFA / 255, 0xCC / 255, 0x15 / 255], [0xEF / 255, 0x44 / 255, 0x44 / 255]];
  const colorFlag = g => FLAGC[g > 2 ? 2 : g | 0];
  /* 색(연속): 빨강(q 0, 나쁨) → 노랑(q 0.3, 주의 끝) → 초록(q 0.6 이상) */
  function color(q) { if (!(q >= 0)) q = 0; if (q < 0.1) return [0.85, 0.1, 0.1]; if (q < 0.3) { const t = (q - 0.1) / 0.2; return [0.95, 0.35 + 0.5 * t, 0.1]; } const t = Math.min(1, (q - 0.3) / 0.3); return [0.95 - 0.75 * t, 0.85 - 0.15 * t, 0.15 + 0.1 * t]; }
  const f = (x, d) => (x == null || !isFinite(x)) ? '-' : (Math.abs(x) >= 1e6 ? x.toExponential(2) : (+x).toFixed(d));
  function verdict(s) { return s.inv ? 'inverted' : s.bad ? 'bad' : s.warn ? 'warn' : 'ok'; }
  function short(s) { return `q ${f(s.qmin, 2)} · AR ${f(s.armax, 1)}` + (s.inv ? T(` · ⚠ 뒤집힘 ${s.inv}`, ` · ⚠ inverted ${s.inv}`) : s.bad ? T(` · ⚠ 나쁨 ${s.bad}`, ` · ⚠ bad ${s.bad}`) : ''); }
  function text(s) {
    return T(`요소 ${s.ne} · 크기(평균 변) ${f(s.hmin, 3)}~${f(s.hmax, 3)} mm, 평균 ${f(s.havg, 3)} · 품질 q 최소 ${f(s.qmin, 3)} 평균 ${f(s.qavg, 3)} (1 = 정삼각형·정사면체·정사각형) · 가로세로 비 최대 ${f(s.armax, 1)} 평균 ${f(s.aravg, 2)} · 각 ${f(s.angmin, 1)}°~${f(s.angmax, 1)}° · 나쁨 ${s.bad} · 주의 ${s.warn}` + (s.inv ? ` · 뒤집힘 ${s.inv}` : ''),
      `${s.ne} elements · size (mean edge) ${f(s.hmin, 3)}~${f(s.hmax, 3)} mm, avg ${f(s.havg, 3)} · quality q min ${f(s.qmin, 3)} avg ${f(s.qavg, 3)} (1 = ideal) · aspect ratio max ${f(s.armax, 1)} avg ${f(s.aravg, 2)} · angle ${f(s.angmin, 1)}°~${f(s.angmax, 1)}° · bad ${s.bad} · warn ${s.warn}` + (s.inv ? ` · inverted ${s.inv}` : ''));
  }
  const legend = () => T('품질 색: 초록 좋음 · 노랑 주의(q<0.3 또는 가로세로 비>10) · 빨강 나쁨(q<0.1, 비>30, 납작·뒤집힘)', 'Quality colour: green good · yellow warn (q<0.3 or AR>10) · red bad (q<0.1, AR>30, sliver/inverted)');
  const legendHtml = (s) => { const sw = c => `<span style="display:inline-block;width:11px;height:11px;border-radius:2px;margin:0 4px -1px 8px;background:${c}"></span>`; return `<div class="swmq-legend" style="position:absolute;left:10px;bottom:10px;padding:4px 8px;background:rgba(255,255,255,.88);border:1px solid #9aa;border-radius:4px;font:12px sans-serif;color:#223;pointer-events:none">${T('격자 품질', 'Mesh quality')}${sw('#22C55E')}${T('좋음', 'good')}${sw('#FACC15')}${T('주의', 'warn')}${sw('#EF4444')}${T('나쁨', 'bad')}${s ? ' · ' + short(s) : ''}</div>`; };
  window.SWMeshQ = { compute, color, colorFlag, legendHtml, text, short, verdict, legend, LIMIT, ready: () => wasm().then(() => true) };
})();
/* 아래 막대 [보기] 공용 창구 window.SWMeshBar — 구조·유동·스캔 메쉬 모두 3D 아래 같은 자리 한 단추 (대표님 12/16 "메쉬 보기 쉽게, 아래에")
   SWMeshBar.set({ owner:'fem'|'flow'|'scan', label:'면+선', title, onNext, grade:'ok'|'warn'|'bad'|'inverted'|'', info, infoTitle })
   SWMeshBar.clear(owner) — 그 주인이 쓰고 있을 때만 지움
   set 에 cur:'both'|'faces'|'quality'|'edges'|'hidden' 와 onSet(key) 를 주면 「뷰 모드」 아이콘으로 바로 고름 (onSet 이 없으면 onNext 를 cur 가 맞을 때까지) */
(function () {
  'use strict';
  if (window.SWMeshBar) return;
  const GC = { ok: '#22C55E', warn: '#FACC15', bad: '#EF4444', inverted: '#EF4444' };
  const ko = () => document.documentElement.lang !== 'en';
  let OWNER = '', CUR = null;
  /* 아래 표준 막대 「뷰 모드」 묶음의 메쉬 보기 아이콘 5개(mesh_v_both·faces·quality·edges·hidden) — 메쉬 주인이 있을 때만 보이고 지금 보기가 켜짐 (대표님 12/16) */
  const KEYS = ['both', 'faces', 'quality', 'edges', 'hidden'];
  function paint() { watch(); document.body.classList.toggle('swmesh', !!OWNER);
    // V233.116: 메쉬 보기 5개는 펼침 단추 하나(대표 = 지금 보기). 보기가 바뀌면 막대를 다시 그려 대표 아이콘을 바꿈
    const fb = document.querySelector('.ib.hasfly[data-n^="mesh_v_"]');
    if (fb && CUR && CUR.cur && fb.dataset.n !== 'mesh_v_' + CUR.cur && typeof window.bars === 'function') { window.bars(); return; }
    document.querySelectorAll('.ib[data-n^="mesh_v_"]').forEach(b => b.classList.toggle('on', !!(CUR && CUR.cur && b.dataset.n === 'mesh_v_' + CUR.cur)));
    document.querySelectorAll('.ib[data-n="mesh_elemview"]').forEach(b => b.classList.toggle('on', !!(CUR && CUR.elem))); }   // 12/26 요소 모양 보기(솔버 요소 그대로)가 켜져 있음
  if (!document.getElementById('swmeshcss')) { const st = document.createElement('style'); st.id = 'swmeshcss'; st.textContent = 'body:not(.swmesh) .ib[data-n^="mesh_v_"],body:not(.swmesh) .ib[data-n="mesh_elemview"]{display:none!important}'; document.head.append(st); }
  let MO = null; const watch = () => { const t = document.getElementById('btb'); if (!t || MO) return; MO = new MutationObserver(() => { if (OWNER) requestAnimationFrame(paint); }); MO.observe(t, { childList: true, subtree: true }); };   // 막대를 다시 그려도 켜짐 유지
  function view(k) { if (!CUR || KEYS.indexOf(k) < 0) return false; if (CUR.onSet) { try { CUR.onSet(k); } catch (e) { } return true; }
    for (let i = 0; i < 6 && CUR && CUR.cur !== k && CUR.onNext; i++) { try { CUR.onNext(); } catch (e) { break; } } return true; }
  function set(o) {
    const host = document.getElementById('view'); if (!host) return;
    let b = document.getElementById('swmeshbar');
    if (!b) { b = document.createElement('div'); b.id = 'swmeshbar';
      b.style.cssText = 'position:absolute;left:0;right:0;bottom:0;background:#F3F6FB;border-top:1px solid #B9C4D6;padding:4px 10px;z-index:7;font-size:12.5px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;pointer-events:auto';
      b.innerHTML = '<button type="button" data-a="view" hidden style="display:none"></button><span data-k="q"></span>';
      host.append(b); }
    OWNER = o.owner || ''; CUR = o;
    const btn = b.querySelector('button'); btn.textContent = (ko() ? '보기: ' : 'View: ') + (o.label || ''); btn.title = o.title || ''; btn.onclick = () => { try { o.onNext && o.onNext(); } catch (e) { } };
    const q = b.querySelector('[data-k=q]'), c = GC[o.grade];
    q.innerHTML = (c ? `<span style="display:inline-block;width:10px;height:10px;background:${c};border:1px solid #475569;vertical-align:-1px"></span> ` : '') + String(o.info || '').replace(/[&<>]/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[s]));
    q.title = o.infoTitle || ''; paint();
  }
  function clear(owner) { if (owner && owner !== OWNER) return; const b = document.getElementById('swmeshbar'); if (b) b.remove(); OWNER = ''; CUR = null; paint(); }
  window.SWMeshBar = { set, clear, view, keys: KEYS, cur: () => (CUR && CUR.cur) || '', owner: () => OWNER };
})();
