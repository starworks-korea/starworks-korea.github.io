/* 스타 CAD 크래프트 — 3D Scan 작업대 계산 일꾼 (devcalc.wasm, Rust)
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
    rough() { const r = E.dc_auto_rough(); const q = out(5); return { ok: isFinite(r), rms: r, case: q[1], f3: q[2], f1: q[3], f10: q[4], x: getx() }; },
    // 평면 특징 맞춤(V230, 현장 fitmodel): slot 1 스캔(변환 바꿈)·2 원본 점구름(결과만), lock = 윗면 고정·벽 가운데
    fit(o) { const slot = (o && o.slot) | 0 || 1; const r = E.dc_fit_model(slot, o && o.lock ? 1 : 0); const q = out(25); return { ok: isFinite(r), x: slot === 2 ? Array.from(q.slice(0, 12)) : getx(), coarse: q[12], f1: q[13], f3: q[14], f10: q[15], rms: q[16], n: q[17], lock: q[18], shift: q[19], cands: q[20], ncp: q[21], nmp: q[22], wall: q[23], walls: q[24] }; },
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
    // V227: 구멍·형상 복원
    holes(slot) { const n = E.dc_holes(slot | 0); const q = new Float64Array(mem(), E.dc_holes_ptr(), n * 20).slice(); const np = E.dc_holes_npts(); const pts = new Float32Array(mem(), E.dc_holes_pts(), np * 3).slice();
      const list = []; for (let i = 0; i < n; i++) { const o = i * 20; list.push({ id: i, c: [q[o], q[o + 1], q[o + 2]], n: [q[o + 3], q[o + 4], q[o + 5]], perim: q[o + 6], diam: q[o + 7], area: q[o + 8], nv: q[o + 9], border: !!q[o + 10], ps: q[o + 11], rect: [q[o + 12], q[o + 13]], rc: [q[o + 14], q[o + 15], q[o + 16]], rax: [q[o + 17], q[o + 18], q[o + 19]] }); }
      return { ok: true, n, list, pts }; },
    fill(o) { const sl = o.slot | 0; const k = E.dc_fill_holes(sl, o.which == null || o.which < 0 ? 0xFFFFFFFF : o.which >>> 0, o.mode | 0, +o.maxd || 0); const q = out(5); if (!k) return { ok: false, n: 0 }; return Object.assign({ ok: true, n: q[0], added: q[1], modes: { flat: q[2], curved: q[3], smooth: q[4] }, undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    rectcut(o) { const sl = o.slot | 0; inp([...o.c, ...o.n, ...o.ax, +o.w, +o.h, +o.dep || 2]); const k = E.dc_rect_cut(sl); if (k <= 0) return { ok: false, n: k }; return Object.assign({ ok: true, n: k, undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    selplane(slot) { if (!E.dc_sel_plane(slot | 0)) return { ok: false }; const q = out(13); return { ok: true, c: q.slice(0, 3), n: q.slice(3, 6), ax: q.slice(6, 9), w: q[9], h: q[10], rms: q[11], nv: q[12] }; },
    flatten(slot) { const sl = slot | 0; const k = E.dc_sel_flatten(sl); if (!k) return { ok: false }; return Object.assign({ ok: true, n: k, undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    obox(o) { const sl = o.slot | 0; inp([...o.c, ...o.ax, ...o.ay, +o.h[0], +o.h[1], +o.h[2]]); const n = E.dc_sel_obox(sl, o.mode | 0); const p = E.dc_sel_list(sl), k = E.dc_sel_len(); return { ok: true, n, sel: new Uint32Array(mem(), p, k).slice() }; },
    // V227 재구성(현장 scanfix 이식): plane=[nx,ny,nz,d] hint=[ux,uy,uz] rect=[u0,v0,u1,v1]
    planes(o) { const n = E.dc_planes(o.slot | 0, +o.frac || 0, o.want >>> 0 || 600000); const q = new Float64Array(mem(), E.dc_rec_ptr(), n * 12).slice(); const L = []; for (let i = 0; i < n; i++) { const b = i * 12; L.push({ id: i, plane: [q[b], q[b + 1], q[b + 2], q[b + 3]], frac: q[b + 4], rms: q[b + 5], lo: [q[b + 6], q[b + 7], q[b + 8]], hi: [q[b + 9], q[b + 10], q[b + 11]] }); } return { ok: n > 0, list: L }; },
    cover(o) { inp([...o.plane, ...o.hint, ...(o.win || [0, 0, 0, 0])]); const n = E.dc_cover(o.slot | 0, +o.tol || 0, +o.cell || 0, o.win ? 1 : 0); const q = out(5); return { ok: n > 0, i0: q[0], j0: q[1], nc: q[2], nr: q[3], cell: q[4], grid: new Uint8Array(mem(), E.dc_rec_bytes(), n).slice() }; },
    fillplane(o) { const sl = o.slot | 0; const cl = o.clips || [], kp = o.keeps || []; inp([...o.plane, ...o.hint, ...(o.rect || [0, 0, 0, 0]), ...cl.flat(), ...kp.map(k => [k[0], k[1], k[2], k[3], k[4] || 0]).flat()]); const k = E.dc_fillplane(sl, o.rect ? 1 : 0, cl.length, kp.length, +o.tol || 0, +o.cell || 0); const q = out(2); if (k <= 0) return { ok: false, added: 0 }; return Object.assign({ ok: true, added: q[0], pockets: q[1], undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    probe(o) { inp([...o.plane, ...o.hint, ...o.rect]); const n = E.dc_probe(o.slot | 0); const q = new Float64Array(mem(), E.dc_rec_ptr(), n * 2).slice(); const L = []; for (let i = 0; i < n; i++) L.push({ h0: q[i * 2], h1: q[i * 2] + 2, n: q[i * 2 + 1] }); return { ok: true, list: L }; },
    walls(o) { inp([...o.plane, ...o.hint, ...o.rect, ...(o.h || [-7, -2])]); E.dc_walls(o.slot | 0); const len = E.dc_rec_len(); const q = new Float64Array(mem(), E.dc_rec_ptr(), len).slice(); let k = 0; const rd = () => { const n = q[k++]; const L = []; for (let i = 0; i < n; i++) { L.push([q[k], q[k + 1]]); k += 2; } return L; }; const u = rd(), v = rd(); return { ok: true, u, v }; },
    solid(o) { const P = o.planes || [], K = o.pockets || []; inp([...P.flat(), ...K.map(p => [p.face | 0, ...p.hint, ...p.rect, +p.depth]).flat()]); const nt = E.dc_solid(P.length, K.length); const q = out(4); const nv = q[1]; return { ok: nt > 0, nt, nv, open: q[2], liters: q[3], pos: new Float32Array(mem(), E.dc_rec_pos(), nv * 3).slice(), idx: new Uint32Array(mem(), E.dc_rec_idx(), nt * 3).slice() }; },
    /* V228: 원본 점구름·둥글기 입체·모서리 R·변형 (현장 scanfix solid.rs·deform.rs 이식) */
    cloudload(u8) { const p = E.dc_alloc(u8.length); new Uint8Array(mem(), p, u8.length).set(u8); const n = E.dc_cloud_load(p, u8.length); E.dc_free(p, u8.length); return { ok: n > 0, n }; },
    /* V234 형상 판별: 파일 바이트(부품 STL) → 평면·원통·구멍 테두리·판·배열 JSON + 삼각형별 형상 번호 + 쓴 메쉬 */
    fpick(o) { inp([o.p[0], o.p[1], o.p[2]]); const k = E.dc_feat_pick(o.slot, o.tri, o.kind, +o.tol || 0); let j = null; try { j = JSON.parse(this.txt()); } catch (e) { } if (!j) return { ok: false, why: 'fpick ' + k };
      if (j.ok && k > 0) j.tris = new Uint32Array(new Int32Array(mem(), E.dc_feat_lab(), E.dc_feat_len()).slice().buffer); return j; },
    feat(o) { const u8 = new Uint8Array(o.buf); const p = E.dc_alloc(u8.length); new Uint8Array(mem(), p, u8.length).set(u8); const k = E.dc_feat_bytes(p, u8.length, +o.tol || 0); E.dc_free(p, u8.length); let j = null; try { j = JSON.parse(this.txt()); } catch (e) { } if (k < 0 || !j) return { ok: false, error: 'feat ' + k };
      const nl = E.dc_feat_len(), nv = E.dc_feat_nv(); return Object.assign(j, { lab: new Int32Array(mem(), E.dc_feat_lab(), nl).slice(), pos: new Float32Array(mem(), E.dc_feat_pos(), nv * 3).slice(), idx: new Uint32Array(mem(), E.dc_feat_idx(), nl * 3).slice() }); },
    cmp(o) { const n = E.dc_cmp(+o.maxd || 5); let j = null; try { j = JSON.parse(this.txt()); } catch (e) { } return Object.assign({ nz: n }, j || { ok: false }); },
    cloudxf(o) { inp(o.x); const n = E.dc_cloud_xform_ply(o.max >>> 0); return { ok: n > 0, u8: new Uint8Array(mem(), E.dc_rec_bytes(), n).slice() }; },
    cloudthin(max) { const n = E.dc_cloud_thin(max >>> 0); return { ok: n > 0, n, pos: new Float32Array(mem(), E.dc_rec_pos(), n * 3).slice() }; },
    solid2(o) { const P = o.planes || [], K = o.pockets || [], B = o.base || [], R = o.rounds || [];
      inp([...P.flat(), ...K.map(p => [p.face | 0, ...p.hint, ...p.rect, +p.depth, +p.taper || 0, +p.rim || 0, +p.floor || 0, +p.rc_top || 0, +p.rc_bot || 0]).flat(), ...B.flat(), ...R.map(r => [r[0], r[1], r[2], r[3], r[4] || 0]).flat()]);
      const nt = E.dc_solid2(P.length, K.length, B.length, R.length, +o.fillet || 0); const q = out(8); const nv = q[1];
      return { ok: nt > 0, nt, nv, open: q[2], liters: q[3], multi: q[4], fold: q[5], cut: q[6], minang: q[7], pos: new Float32Array(mem(), E.dc_rec_pos(), nv * 3).slice(), idx: new Uint32Array(mem(), E.dc_rec_idx(), nt * 3).slice() }; },
    /* V234 몰드 스캔 파일(12/14 이관): 목형 기준 정렬·덩어리 정합 보정·h mm 메쉬·스캔 영역 자르기. k: ref·add·clear·build·get */
    ms(o) {
      switch (o.k) {
        case 'ref': { const n = E.dc_ms_ref(); return { ok: n > 0, faces: n }; }
        case 'clear': E.dc_ms_clear(); return { ok: true };
        case 'add': { const u8 = new Uint8Array(o.buf); inp(o.x || []); const p = E.dc_alloc(u8.length); new Uint8Array(mem(), p, u8.length).set(u8);
          const n = E.dc_ms_add(p, u8.length, o.flags >>> 0); E.dc_free(p, u8.length); if (n < 0) return { ok: false, code: n, error: n === -1 ? 'no-ref' : n === -3 ? 'no-normals' : 'read' };
          let info = null; try { info = JSON.parse(this.txt()); } catch (e) { } return { ok: true, total: n, info }; }
        case 'build': { const n = E.dc_ms_build(+o.h || 5, +o.mb || 0, o.rings == null ? 2 : o.rings >>> 0, o.island == null ? 0.01 : +o.island, o.cut == null ? 0.5 : +o.cut, o.smooth >>> 0); if (!n) return { ok: false, error: 'build' };
          const q = out(5); let report = null; try { report = JSON.parse(this.txt()); } catch (e) { } return { ok: true, h: q[0], faces: q[1], verts: q[2], mb: q[3], area: q[4], report }; }
        case 'get': { const n = E.dc_ms_get(o.what >>> 0); if (o.what === 3 || o.what === 4) return { ok: true, text: this.txt() }; if (!n) return { ok: false };
          return { ok: true, u8: new Uint8Array(mem(), E.dc_rec_bytes(), n).slice() }; }
      }
      return { ok: false, error: 'k?' };
    },
    txt() { const n = E.dc_txt_len(); return new TextDecoder().decode(new Uint8Array(mem(), E.dc_txt_ptr(), n)); },
    edges(o) { const P = o.planes || [], K = o.pockets || [], B = o.base || [];
      inp([...P.flat(), ...K.map(p => [p.face | 0, ...p.hint, ...p.rect, +p.depth, +p.taper || 0, +p.rim || 0, +p.floor || 0, +p.rc_top || 0, +p.rc_bot || 0]).flat(), ...B.flat()]);
      const n = E.dc_edges(o.slot >>> 0, P.length, K.length, B.length); let list = []; try { list = n ? JSON.parse(this.txt()) : []; } catch (e) { } return { ok: true, n, list }; },
    deform(o) { const P = o.planes || [], K = o.pockets || [], B = o.base || [], R = o.rounds || [];
      inp([...P.flat(), ...K.map(p => [p.face | 0, ...p.hint, ...p.rect, +p.depth, +p.taper || 0, +p.rim || 0, +p.floor || 0, +p.rc_top || 0, +p.rc_bot || 0]).flat(), ...B.flat(), ...R.map(r => [r[0], r[1], r[2], r[3], r[4] || 0]).flat()]);
      const nt = E.dc_deform(o.slot >>> 0, o.cslot == null ? -1 : o.cslot | 0, P.length, K.length, B.length, R.length, +o.fillet || 0, +o.cell || 10); if (!nt) return { ok: false };
      const q = out(7), nv = q[1];
      return { ok: true, nt, nv, open: q[2], liters: q[3], liters0: q[4], maxmove: q[5], scale: q[6], report: this.txt(),
        pos: new Float32Array(mem(), E.dc_rec_pos(), nv * 3).slice(), idx: new Uint32Array(mem(), E.dc_rec_idx(), nt * 3).slice(),
        flat: Float32Array.from(new Float64Array(mem(), E.dc_rec_ptr(), nv * 3)), dev: new Uint8Array(mem(), E.dc_rec_bytes(), nt * 3).slice(), cls: new Uint8Array(mem(), E.dc_rec_bytes() + nt * 3, nt * 3).slice() }; },
    /* V229: 역설계 기준(12/12) — 각도 맞춤·활 구배·반복 형상·좌표 정렬·판정 (현장 scanfix snap·crown·pattern·align 이식) */
    pk14(K) { return K.map(p => [p.face | 0, ...p.hint, ...p.rect, +p.depth, +p.taper || 0, +p.rim || 0, +p.floor || 0, +p.rc_top || 0, +p.rc_bot || 0]).flat(); },
    snap(o) { const P = o.planes || [], K = o.pockets || [], B = o.base || []; inp([...P.flat(), ...this.pk14(K), ...B.flat()]);
      const n = E.dc_snap(P.length, K.length, B.length, o.nodraft ? 1 : 0); if (!n) return { ok: false, error: 'planes ≥ 4' }; return Object.assign({ ok: true }, JSON.parse(this.txt())); },
    crown(o) { const P = o.planes || [], K = o.pockets || [], B = o.base || [], R = o.rounds || [];
      inp([...P.flat(), ...this.pk14(K), ...B.flat(), ...R.map(r => [r[0], r[1], r[2], r[3], r[4] || 0]).flat()]);
      const nt = E.dc_crown(o.slot >>> 0, o.cslot == null ? -1 : o.cslot | 0, P.length, K.length, B.length, R.length, +o.fillet || 0, +o.cell || 10); if (!nt) return { ok: false };
      const q = out(4), nv = q[1]; const j = JSON.parse(this.txt());
      return { ok: true, nt, nv, open: q[2], maxmove: q[3], result: j.result, report: j.report, pos: new Float32Array(mem(), E.dc_rec_pos(), nv * 3).slice(), idx: new Uint32Array(mem(), E.dc_rec_idx(), nt * 3).slice() }; },
    pattern(o) { const P = o.points || []; inp([...P.map(p => [+p[0], +p[1]]).flat(), ...(o.box ? o.box.map(Number) : [])]); const n = E.dc_pattern(P.length, o.box ? 1 : 0); return Object.assign({ ok: true, n }, JSON.parse(this.txt())); },
    align(o) { inp([...o.top, ...o.hint]); E.dc_align(o.slot == null ? 3 : o.slot >>> 0); return { ok: true, m: out(12) }; },
    judge(o) { inp([...o.scores.map(Number), o.deform ? 1 : 0]); E.dc_judge(); return Object.assign({ ok: true }, JSON.parse(this.txt())); },
    loopclose(o) { const sl = o.slot | 0; const k = E.dc_loop_close(sl, o.axis | 0, o.seam == null || o.seam === '' ? NaN : +o.seam, o.dedup === false ? 0 : 1); if (k !== 0) return { ok: false, code: k }; const q = out(21);
      return Object.assign({ ok: true, open: !!q[0], radius: q[1], axis: [q[2], q[3], q[4]], center: [q[5], q[6], q[7]], seam: q[8], overlap: q[9], before: [q[10], q[11]], after: [q[12], q[13]], rot: q[14], trans: q[15], deleted: q[16], lv: [q[17], q[18], q[19]], pairs: q[20], undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    // 12/16 MESH 통합 제어: 점으로 평면 · 평면에 맞추기(위/아래·블록) · 메쉬 강체 이동 (devcalc dc_plane_pts·dc_flat_to_plane·dc_xform_mesh)
    pfit(o) { const P = o.pts || []; inp(P.flat()); if (!E.dc_plane_pts(P.length)) return { ok: false }; const q = out(8); return { ok: true, c: q.slice(0, 3), n: q.slice(3, 6), rms: q[6], max: q[7] }; },
    flatp(o) { const sl = o.slot | 0; inp([...o.c, ...o.n, ...(o.lo || [0, 0, 0]), ...(o.hi || [0, 0, 0])]); const k = E.dc_flat_to_plane(sl, o.mode >>> 0, +o.band || 0); const q = out(2); if (!k) return { ok: false, n: 0 }; return Object.assign({ ok: true, n: q[0], max: q[1], undo: E.dc_undo_n(sl) }, meshOf(sl)); },
    xfm(o) { const sl = o.slot | 0; inp(o.x); if (!E.dc_xform_mesh(sl)) return { ok: false }; return Object.assign({ ok: true, undo: E.dc_undo_n(sl) }, meshOf(sl)); },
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
          case 'fit': r = C.fit(m); break;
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
          case 'holes': r = C.holes(m.slot); break;
          case 'fill': r = C.fill(m); break;
          case 'rectcut': r = C.rectcut(m); break;
          case 'selplane': r = C.selplane(m.slot); break;
          case 'flatten': r = C.flatten(m.slot); break;
          case 'obox': r = C.obox(m); break;
          case 'planes': r = C.planes(m); break;
          case 'cover': r = C.cover(m); break;
          case 'fillplane': r = C.fillplane(m); break;
          case 'probe': r = C.probe(m); break;
          case 'walls': r = C.walls(m); break;
          case 'solid': r = C.solid(m); break;
          case 'cloudload': r = C.cloudload(new Uint8Array(m.buf)); break;
          case 'cloudthin': r = C.cloudthin(m.max); break;
          case 'cloudxf': r = C.cloudxf(m); break;
          case 'cmp': r = C.cmp(m); break;
          case 'feat': r = C.feat(m); break; case 'fpick': r = C.fpick(m); break;
          case 'solid2': r = C.solid2(m); break;
          case 'edges': r = C.edges(m); break;
          case 'deform': r = C.deform(m); break;
          case 'snap': r = C.snap(m); break;
          case 'crown': r = C.crown(m); break;
          case 'pattern': r = C.pattern(m); break;
          case 'align': r = C.align(m); break;
          case 'judge': r = C.judge(m); break;
          case 'ms': r = C.ms(m); break;
          case 'pfit': r = C.pfit(m); break; case 'flatp': r = C.flatp(m); break; case 'xfm': r = C.xfm(m); break;
          default: r = { ok: false, error: 'op?' };
        }
      } catch (e) { r = { ok: false, error: String(e && e.message || e) }; }
      r.id = m.id;
      const tr = [];
      ['pos', 'nrm', 'idx', 'dev', 'sel', 'list', 'grid', 'cls', 'flat', 'u8'].forEach(k => { if (r[k] && r[k].buffer) tr.push(r[k].buffer); });
      self.postMessage(r, tr);
    }, e => self.postMessage({ id: m.id, ok: false, error: String(e && e.message || e) }));
  };
} else if (typeof window !== 'undefined') {
  window.SWScanCalc = { makeCalc, loadCalc };
}
})(this);
