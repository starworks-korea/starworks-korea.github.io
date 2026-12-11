/* 스타웍스크래프트 CAD — 3D Scan 작업대 계산 일꾼 (devcalc.wasm, Rust)
   Web Worker 로 돌면 onmessage 로 받고, 일꾼을 못 만드는 곳에서는 <script> 로 읽혀 window.SWScanCalc 를 내놓는다.
   규칙(46번): eval·동적 import 없음. */
(function (G) {
'use strict';
function makeCalc(inst) {
  const E = inst.exports;
  const mem = () => E.memory.buffer;
  const f64 = (p, n) => new Float64Array(mem(), p, n);
  const inp = (arr) => { const p = E.dc_inp(); const v = f64(p, 4096); v.fill(0); for (let i = 0; i < arr.length && i < 4096; i++) v[i] = arr[i]; };
  const out = n => Array.from(f64(E.dc_out(), n));
  const getx = () => { E.dc_get_x(); return out(12); };
  const meshOf = slot => {
    const nv = E.dc_nv(slot), nt = E.dc_nt(slot);
    return { nv, nt,
      pos: new Float32Array(mem(), E.dc_pos(slot), nv * 3).slice(),
      nrm: new Float32Array(mem(), E.dc_nrm(slot), nv * 3).slice(),
      idx: new Uint32Array(mem(), E.dc_idx(slot), nt * 3).slice() };
  };
  return {
    load(slot, u8) {
      const p = E.dc_alloc(u8.length); new Uint8Array(mem(), p, u8.length).set(u8);
      const nt = E.dc_load(slot, p, u8.length); E.dc_free(p, u8.length);
      if (nt < 0) return { ok: false, error: nt === -1 ? 'too-small' : nt === -4 ? 'obscan' : 'parse' };
      return Object.assign({ ok: true, x: getx() }, meshOf(slot));
    },
    clear(slot) { E.dc_clear(slot); return { ok: true, x: getx() }; },
    dev(maxd) { const n = E.dc_nv(1); const p = E.dc_deviation(+maxd || 0); if (!p) return { ok: false, error: 'need-both' }; return { ok: true, dev: new Float32Array(mem(), p, n).slice() }; },
    pairs(list) { const a = []; list.forEach(q => a.push(...q)); inp(a); const r = E.dc_align_pairs(list.length); const o = out(1 + list.length); return { ok: isFinite(r), rms: r, res: o.slice(1), x: getx() }; },
    icp(o) { const r = E.dc_icp(o.iters | 0 || 40, o.nsamp | 0 || 20000, +o.keep || 0.9, +o.maxd || 0); const q = out(3); return { ok: isFinite(r), rms: r, frac: q[1], it: q[2], x: getx() }; },
    rough() { const r = E.dc_auto_rough(); const q = out(2); return { ok: isFinite(r), rms: r, case: q[1], x: getx() }; },
    setx(x) { inp(x); E.dc_set_x(); return { ok: true, x: getx() }; },
    getx() { return { ok: true, x: getx() }; },
    pick(slot, o, d) { inp([o[0], o[1], o[2], d[0], d[1], d[2]]); const t = E.dc_pick(slot); if (t < 0) return { ok: true, hit: false }; const q = out(9); return { ok: true, hit: true, tri: t, t: q[0], p: q.slice(1, 4), uv: q.slice(4, 6), pl: q.slice(6, 9) }; },
    plane(slot, p, radius, ang) { inp(p); const n = E.dc_fit_plane(slot, +radius, +ang); if (!n) return { ok: false, error: 'no-plane' }; const q = out(10); return { ok: true, c: q.slice(0, 3), n: q.slice(3, 6), cnt: q[6], rms: q[7], mx: q[8], ext: q[9] }; },
    pdev(p) { inp(p); const d = E.dc_point_dev(); const q = out(4); return { ok: true, d, q: q.slice(1, 4) }; },
    // 마커(V225): 메쉬의 둥근 마커 구멍 찾기 · 마커로 정렬 · 지금 메쉬 받기
    markers(slot, rmin, rmax) { const n = E.dc_markers(slot, +rmin || 0, +rmax || 0); return { ok: true, n, list: new Float64Array(mem(), E.dc_mk_ptr(), n * 7).slice() }; },
    malign(tol) { const n = E.dc_marker_align(+tol || 0.5); const q = out(2); return { ok: n > 0, n, rms: q[0], x: getx() }; },
    mesh(slot) { return Object.assign({ ok: true }, meshOf(slot)); },
    // V226: 검토용 줄이기(원본 그대로) · 한 바퀴 이음매 보정(되돌리기 기록, 새 메쉬)
    dec(slot, target) { const nt = E.dc_decimate(slot | 0, target >>> 0); const nv = E.dc_dec_nv(); return { ok: nt > 0, nt, nv, cell: E.dc_dec_cell(), pos: new Float32Array(mem(), E.dc_dec_pos(), nv * 3).slice(), idx: new Uint32Array(mem(), E.dc_dec_idx(), nt * 3).slice() }; },
    loopclose(o) { const sl = o.slot | 0; const k = E.dc_loop_close(sl, o.axis | 0, o.seam == null || o.seam === '' ? NaN : +o.seam, o.dedup === false ? 0 : 1); if (k !== 0) return { ok: false, code: k }; const q = out(21);
      return Object.assign({ ok: true, open: !!q[0], radius: q[1], axis: [q[2], q[3], q[4]], center: [q[5], q[6], q[7]], seam: q[8], overlap: q[9], before: [q[10], q[11]], after: [q[12], q[13]], rot: q[14], trans: q[15], deleted: q[16], lv: [q[17], q[18], q[19]], pairs: q[20], undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    // 스캔 메쉬 고치기(V224): 고르기·지우기·되돌리기. 돌려줌 {n 고른 수, sel 그리기 목록, undo 되돌리기 수, (지우기·되돌리기 뒤) 새 메쉬}
    edit(a) {
      const sl = a.slot | 0, md = a.mode | 0; let r = { ok: true };
      switch (a.f) {
        case 'poly': { const p = a.poly || [], n = p.length / 2 | 0; inp([].concat(Array.from(a.m), [a.w, a.h], p)); r.n = E.dc_sel_poly(sl, n, md, a.front ? 1 : 0); break; }
        case 'sphere': inp([a.c[0], a.c[1], a.c[2], a.r, ...(a.vd || [0, 0, 0])]); r.n = E.dc_sel_sphere(sl, md); break;
        case 'conn': r.n = E.dc_sel_connected(sl, a.i >>> 0, md); break;
        case 'small': inp([+a.r || 0, +a.k || 0]); r.n = E.dc_sel_small(sl, +a.ratio || 0.05, md); { const q = out(2); r.pieces = q[0]; r.picked = q[1]; } break;
        case 'invert': r.n = E.dc_sel_invert(sl); break;
        case 'clear': E.dc_sel_clear(sl); r.n = 0; break;
        case 'del': { const k = E.dc_del_sel(sl); if (k < 0) return { ok: false, error: 'no-mesh' }; r.left = k; Object.assign(r, meshOf(sl)); r.n = 0; break; }
        case 'undo': { if (!E.dc_undo(sl)) return { ok: false, error: 'no-undo' }; Object.assign(r, meshOf(sl)); r.n = 0; break; }
        case 'reset': E.dc_edit_reset(sl); r.n = 0; break;
        default: return { ok: false, error: 'f?' };
      }
      r.undo = E.dc_undo_n(sl);
      if (a.f !== 'del' && a.f !== 'undo' && a.f !== 'reset') { const p = E.dc_sel_list(sl), n = E.dc_sel_len(); r.sel = new Uint32Array(mem(), p, n).slice(); }
      return r;
    },
  };
}
function loadCalc(url) {
  return fetch(url).then(r => { if (!r.ok) throw new Error('wasm ' + r.status); return r.arrayBuffer(); })
    .then(b => WebAssembly.instantiate(b, {})).then(r => makeCalc(r.instance));
}
const isWorker = typeof window === 'undefined' && typeof self !== 'undefined' && typeof importScripts === 'function';
if (isWorker) {
  let calcP = null;
  self.onmessage = ev => {
    const m = ev.data || {};
    if (m.op === 'init') { calcP = loadCalc(m.url); calcP.then(() => self.postMessage({ id: m.id, ok: true }), e => self.postMessage({ id: m.id, ok: false, error: String(e && e.message || e) })); return; }
    if (!calcP) { self.postMessage({ id: m.id, ok: false, error: 'not-init' }); return; }
    calcP.then(C => {
      let r;
      try {
        switch (m.op) {
          case 'load': r = C.load(m.slot, new Uint8Array(m.buf)); break;
          case 'clear': r = C.clear(m.slot); break;
          case 'dev': r = C.dev(m.maxd); break;
          case 'pairs': r = C.pairs(m.list); break;
          case 'icp': r = C.icp(m); break;
          case 'rough': r = C.rough(); break;
          case 'setx': r = C.setx(m.x); break;
          case 'getx': r = C.getx(); break;
          case 'pick': r = C.pick(m.slot, m.o, m.d); break;
          case 'pdev': r = C.pdev(m.p); break;
          case 'plane': r = C.plane(m.slot, m.p, m.radius, m.ang); break;
          case 'edit': r = C.edit(m); break;
          case 'markers': r = C.markers(m.slot, m.rmin, m.rmax); break;
          case 'malign': r = C.malign(m.tol); break;
          case 'mesh': r = C.mesh(m.slot); break;
          case 'dec': r = C.dec(m.slot, m.target); break;
          case 'loopclose': r = C.loopclose(m); break;
          default: r = { ok: false, error: 'op?' };
        }
      } catch (e) { r = { ok: false, error: String(e && e.message || e) }; }
      r.id = m.id;
      const tr = [];
      ['pos', 'nrm', 'idx', 'dev', 'sel', 'list'].forEach(k => { if (r[k] && r[k].buffer) tr.push(r[k].buffer); });
      self.postMessage(r, tr);
    }, e => self.postMessage({ id: m.id, ok: false, error: String(e && e.message || e) }));
  };
} else if (typeof window !== 'undefined') {
  window.SWScanCalc = { makeCalc, loadCalc };
}
})(this);
