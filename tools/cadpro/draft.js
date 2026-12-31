/* 드래프팅 작업대 연결 (46번 안내서, 기획서 75번). 이 파일과 src/draft.rs 만 고친다.
   2D 도면 보기·레이어·열기·저장(DXF·SVG·PDF)·시트 배경(틀·표제란)·뷰 만들기·치수·글자.
   화면 동작만 여기서 하고, 계산은 모두 Rust(`src/draft.rs`)가 한다.
   엔진과는 공통 창구 window.SW 로만 말한다 (브라우저의 WASM 엔진이든 PC 설치판이든 같음):
     보내기 SW.send({t:'draft', c:'명령', …})   받기 SW.onState → s.ext.draft = { seq, gseq, geo, re }
   파일은 브라우저 방식으로: 열기 = 파일 고르기(또는 끌어다 놓기) → 내용을 엔진에, 저장 = 엔진이 만든 내용을 내려받기.
   SW 가 없으면(엔진 없는 미리보기) 견본 도면으로 보기·레이어·확대만 된다. */
(function () {
  'use strict';
  const SWp = window.SW || null;
  const live = () => !!SWp;
  const isDraft = () => !!WB[S.wb] && WB[S.wb].mode === 'draft';
  let SKNEXT = null;   // 54판: 스케치가 열리면 바로 켤 스케치 도구
  let SKON = false;   // 51판: 도면 위에서 스케치 화면(sketch.js)이 캔버스를 쥐고 있는 동안 참
  const SAMPLE = /*SAMPLE*/{"srcs":[{"i":0,"name":"Textbook_Unit2_Housing","kind":"part","empty":false}],"last":0,"name":"Textbook_Unit2_Housing_Drawing","n":236,"rev":1,"k":1.5,"counts":[170,4,35,7,20,0],"bbox":[0,0,630,445.5],"sheet":{"paper":"A3","landscape":true,"third":true,"rect":[0,0,630,445.5],"has":true,"title":{"author":"","company":"STARWORKS","date":"","material":"AL6061","no":"","title":"Textbook_Unit2_Housing"}},"layers":[{"name":"FRAME","on":true,"n":37},{"name":"OUTLINE","on":true,"n":144},{"name":"HIDDEN","on":true,"n":26},{"name":"CENTER","on":true,"n":8},{"name":"DIM","on":true,"n":21}],"b":[{"l":0,"c":"#ffffff","L":[0,0,630,0,630,0,630,445.5,630,445.5,0,445.5,0,445.5,0,0,15,15,615,15,615,15,615,430.5,615,430.5,15,430.5,15,430.5,15,15,315,0,315,15,315,430.5,315,445.5,0,222.75,15,222.75,615,222.75,630,222.75,360,15,360,75,360,75,615,75,360,27,615,27,360,39,615,39,360,51,615,51,360,63,615,63,390,27,390,75,487.5,15,487.5,75,517.5,15,517.5,75],"C":[],"A":[],"P":[],"T":[[363,66.375,4.2,0,"도명"],[393,66.375,5.25,0,"Textbook_Unit2_Housing"],[490.5,66.375,4.2,0,"도번"],[363,54.375,4.2,0,"재질"],[393,54.375,5.25,0,"AL6061"],[490.5,54.375,4.2,0,"척도"],[520.5,54.375,5.25,0,"1:1.5"],[363,42.375,4.2,0,"작성"],[393,42.375,5.25,0,""],[490.5,42.375,4.2,0,"날짜"],[363,30.375,4.2,0,"투상"],[393,30.375,5.25,0,"제3각법"],[490.5,30.375,4.2,0,"용지"],[520.5,30.375,5.25,0,"A3"],[363,18.375,5.25,0,"STARWORKS"],[490.5,18.375,4.2,0,"치수스타일 SW-K1_5"]],"D":[]},{"l":1,"c":"#00ff00","L":[122.647,145.744,282.647,145.744,282.647,145.744,282.647,185.744,122.647,185.744,282.647,185.744,122.647,145.744,122.647,185.744,139.647,185.744,139.647,185.824,129.647,185.824,139.647,185.824,265.647,185.824,275.647,185.824,134.647,185.844,139.647,185.824,129.647,185.824,134.647,185.844,129.647,185.744,129.647,185.824,275.647,185.744,275.647,185.824,270.647,185.844,275.647,185.824,265.647,185.824,270.647,185.844,265.647,185.744,265.647,185.824,127.647,330.844,277.647,330.844,282.647,235.844,282.647,325.844,127.647,230.844,277.647,230.844,122.647,235.844,122.647,325.844,122.647,325.844,122.743,326.819,122.743,326.819,123.028,327.757,138.594,245.844,266.701,245.844,137.647,246.79,137.647,314.897,267.647,246.79,267.647,314.897,138.594,315.844,266.701,315.844,327.647,145.744,327.647,185.744,327.647,145.744,427.647,145.744,427.647,145.744,427.647,185.744,327.647,185.744,427.647,185.744,334.647,185.824,344.647,185.824,410.647,185.824,420.647,185.824,410.647,185.824,415.647,185.844,415.647,185.844,420.647,185.824,420.647,185.744,420.647,185.824,410.647,185.744,410.647,185.824,334.647,185.824,339.647,185.844,339.647,185.844,344.647,185.824,344.647,185.744,344.647,185.824,334.647,185.744,334.647,185.824,507.353,270.473,507.353,303.132,327.647,294.968,327.647,327.627,347.458,327.241,437.944,274.999,347.472,328.021,395.622,355.821,439.482,274.999,487.542,302.746,396.952,355.821,487.528,303.526,396.287,335.792,396.287,343.52,364.467,317.421,396.287,335.792,396.287,335.792,470.533,292.926,391.287,358.72,391.457,357.972,391.457,357.972,391.957,357.276,391.957,357.276,392.751,356.678,399.822,356.678,400.617,357.276,400.617,357.276,401.116,357.972,401.116,357.972,401.287,358.72,401.287,358.652,401.287,358.72,401.116,359.467,401.287,358.72,400.617,360.163,401.116,359.467,399.822,360.761,400.617,360.163,391.957,360.163,392.751,360.761,391.457,359.467,391.957,360.163,391.287,358.72,391.457,359.467,391.287,358.652,391.287,358.72,395.613,343.571,396.287,343.52,396.287,343.52,396.96,343.571,487.453,303.198,487.624,302.451,487.624,302.451,488.123,301.754,488.123,301.754,488.918,301.157,495.989,301.157,496.783,301.754,496.783,301.754,497.283,302.451,497.283,302.451,497.453,303.198,497.453,303.13,497.453,303.198,497.283,303.945,497.453,303.198,496.783,304.641,497.283,303.945,495.989,305.239,496.783,304.641,488.123,304.641,488.918,305.239,487.624,303.945,488.123,304.641,487.453,303.198,487.624,303.945,487.453,302.695,487.453,303.198,337.547,327.693,337.717,326.946,337.717,326.946,338.217,326.249,338.217,326.249,339.011,325.651,346.082,325.651,346.877,326.249,346.877,326.249,347.376,326.946,347.376,326.946,347.547,327.693,347.547,327.19,347.547,327.693,347.376,328.44,347.547,327.693,346.877,329.136,347.376,328.44,346.082,329.734,346.877,329.136,338.217,329.136,339.011,329.734,337.717,328.44,338.217,329.136,337.547,327.693,337.717,328.44,337.547,327.625,337.547,327.693,433.713,272.171,433.884,271.424,433.884,271.424,434.383,270.728,434.383,270.728,435.178,270.13,442.249,270.13,443.043,270.728,443.043,270.728,443.543,271.424,443.543,271.424,443.713,272.171,443.713,272.103,443.713,272.171,443.543,272.918,443.713,272.171,443.043,273.614,443.543,272.918,442.249,274.212,443.043,273.614,434.383,273.614,435.178,274.212,433.884,272.918,434.383,273.614,433.713,272.171,433.884,272.918,433.713,272.103,433.713,272.171],"C":[134.647,318.844,5,270.647,318.844,5,134.647,242.844,5,270.647,242.844,5],"A":[127.647,325.844,5,90,157.5,277.647,325.844,5,0,90,277.647,235.844,5,270,0,127.647,235.844,5,180,270,329.8,295.082,2.159,183.043,232.67,743.482,888.123,725.231,235.095,244.908,438.713,238.987,8.147,250.059,289.941,256.326,627.161,436.998,295.07,304.925,505.2,270.587,2.159,307.328,356.954,505.2,303.247,2.159,307.329,356.956,256.326,659.821,436.998,295.07,304.925,438.713,271.646,8.147,250.059,289.941,743.482,920.783,725.231,235.095,244.908,329.8,327.742,2.159,183.044,232.671,505.2,303.018,2.159,3.045,52.671,91.517,-290.023,725.231,55.095,64.908,396.287,359.113,8.147,70.059,109.941,578.673,-29.06,436.997,115.07,124.925,329.8,327.513,2.158,127.327,176.955,396.137,363.059,7.225,242.048,271.188,396.437,363.059,7.225,268.812,297.952,396.437,354.38,7.225,62.048,91.188,396.137,354.38,7.225,88.812,117.952,492.303,307.537,7.225,242.048,271.188,492.603,307.537,7.225,268.813,297.952,492.603,298.859,7.225,62.048,91.187,492.303,298.859,7.225,88.812,117.952,342.397,332.032,7.225,242.048,271.187,342.696,332.032,7.225,268.812,297.952,342.696,323.353,7.225,62.048,91.188,342.397,323.353,7.225,88.813,117.952,438.563,276.51,7.225,242.048,271.188,438.863,276.51,7.225,268.812,297.952,438.863,267.832,7.225,62.048,91.188,438.563,267.832,7.225,88.812,117.952],"P":[],"T":[],"D":[]},{"l":2,"c":"#ffff00","L":[137.647,160.744,137.647,185.744,267.647,160.744,267.647,185.744,137.647,160.744,267.647,160.744,139.647,170.744,139.647,185.744,129.647,170.744,139.647,170.744,265.647,170.744,275.647,170.744,129.647,170.744,129.647,185.744,275.647,170.744,275.647,185.744,265.647,170.744,265.647,185.744,137.647,245.844,138.594,245.844,266.701,245.844,267.647,245.844,137.647,245.844,137.647,246.79,137.647,314.897,137.647,315.844,267.647,245.844,267.647,246.79,267.647,314.897,267.647,315.844,137.647,315.844,138.594,315.844,266.701,315.844,267.647,315.844,342.647,160.744,342.647,185.744,412.647,160.744,412.647,185.744,342.647,160.744,412.647,160.744,334.647,170.744,344.647,170.744,410.647,170.744,420.647,170.744,420.647,170.744,420.647,185.744,410.647,170.744,410.647,185.744,344.647,170.744,344.647,185.744,334.647,170.744,334.647,185.744],"C":[],"A":[],"P":[],"T":[],"D":[]},{"l":3,"c":"#ff0000","L":[125.147,318.844,144.147,318.844,134.647,309.344,134.647,328.344,261.147,318.844,280.147,318.844,270.647,309.344,270.647,328.344,125.147,242.844,144.147,242.844,134.647,233.344,134.647,252.344,261.147,242.844,280.147,242.844,270.647,233.344,270.647,252.344],"C":[],"A":[],"P":[],"T":[],"D":[]},{"l":4,"c":"#00ffff","L":[138.183,322.379,161.448,345.645,122.647,144.544,122.647,125.494,282.647,144.544,282.647,125.494,122.647,127.744,282.647,127.744,121.447,145.744,102.397,145.744,121.447,185.844,102.397,185.844,104.647,145.744,104.647,185.844,121.447,230.844,102.397,230.844,121.447,330.844,102.397,330.844,104.647,230.844,104.647,330.844],"C":[],"A":[],"P":[[1,138.183,322.379,141.276,326.71,142.514,325.473],[1,122.647,127.744,127.897,128.619,127.897,126.869],[1,282.647,127.744,277.397,126.869,277.397,128.619],[1,104.647,145.744,103.772,150.994,105.522,150.994],[1,104.647,185.844,105.522,180.594,103.772,180.594],[1,104.647,230.844,103.772,236.094,105.522,236.094],[1,104.647,330.844,105.522,325.594,103.772,325.594]],"T":[[141.895,327.788,5.25,45,"4×Ø10"],[196.583,128.944,5.25,0,"160"],[103.447,157.709,5.25,90,"40.1"],[103.447,274.78,5.25,90,"100"]],"D":[]}]};
  const SEL = '#ff7a1a', UIFONT = '"Ubuntu","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';

  let D = null;                       // 엔진이 보낸 도면 (없으면 견본)
  let SRC = { srcs: [], last: null }; // 뷰를 만들 수 있는 3D 문서
  const V = { s: 1, tx: 0, ty: 0, fit: true };
  let sel = null, tool = null, cur = null, raf = 0, seq = 0, drag = null, box = null;
  const waiting = {};

  /* ───── 기억해 두는 설정 (이 기기에만) ───── */
  const PREF = { paper: 'A3', landscape: true, color: false, tiled: false, third: true, hidden: true, iso: true, dims: true, author: '', company: 'STARWORKS', fmt: 'dxf' };
  try { Object.assign(PREF, JSON.parse(localStorage.getItem('sw.draft.pref') || '{}')); } catch (_) { /* 저장소를 못 쓰면 기본값 */ }
  const keep = o => { Object.assign(PREF, o); try { localStorage.setItem('sw.draft.pref', JSON.stringify(PREF)); } catch (_) { /* 무시 */ } };


  /* ───── 219판 (대표님 12/10): 객체 스냅(OSNAP)·직교·격자 — 도면과 스케치가 같이 씀 (window.SWSnap) ─────
     F3 = 객체 스냅 켜기/끄기, F8 = 수평·수직만(직교), F9 = 격자 붙기. 화면 아래 오른쪽 단추로도 켜고 끔(스냅 단추 오른쪽 ▾ = 스냅 종류).
     찍힐 점 표시: 끝점 □ · 중간점 △ · 중심 ○ · 사분점 ◇ · 교차점 × · 점 ⊠ 와 이름, 잡힐 도형은 하늘색으로 */
  const SWSnap = window.SWSnap = (function () {
    const KINDS = [['end', '끝점 (Endpoint)', '□'], ['mid', '중간점 (Midpoint)', '△'], ['cen', '중심 (Center)', '○'], ['qua', '사분점 (Quadrant)', '◇'], ['int', '교차점 (Intersection)', '×'], ['nod', '점 (Node)', '⊠']];
    const NAME = Object.fromEntries(KINDS.map(k => [k[0], k[1].split(' (')[0]]));
    const S0 = { on: true, ortho: false, grid: false, kinds: { end: 1, mid: 1, cen: 1, qua: 1, int: 1, nod: 1 } };
    let st = S0; try { st = Object.assign({}, S0, JSON.parse(localStorage.getItem('swcad.osnap') || '{}')); st.kinds = Object.assign({}, S0.kinds, st.kinds || {}); } catch (_) { /* 기본값 */ }
    const save = () => { try { localStorage.setItem('swcad.osnap', JSON.stringify(st)); } catch (_) { /* 무시 */ } };
    const subs = [];
    const api = {
      get on() { return !!st.on; }, get ortho() { return !!st.ortho; }, get grid() { return !!st.grid; },
      kinds() { return Object.keys(st.kinds).filter(k => st.kinds[k]); },
      osParam() { return st.on ? api.kinds().join(',') : ''; },
      set(k, v) { if (k === 'grid' && api.gridHook && api.gridHook(v)) { /* 스케치는 자기 격자 붙기를 씀 */ } st[k] = v; save(); paint(); subs.forEach(f => f(k, v)); api.say(k, v); },
      toggle(k) { const g0 = k === 'grid' && api.gridState ? api.gridState() : null; api.set(k, !(g0 != null ? g0 : st[k])); },
      onChange(f) { subs.push(f); },
      say(k, v) { const t = { on: '객체 스냅 (F3)', ortho: '수평·수직만 — 직교 (F8)', grid: '격자 붙기 (F9)' }[k]; if (t && typeof say === 'function') say(t + ' : ' + (v ? '켬' : '끔')); },
      gridHook: null, gridState: null,
      NAME, KINDS,
      /* 2D 도형 목록에서 찍힐 점 찾기 (스케치가 씀). ents: [{k:'L',a,b}|{k:'C',c,r}|{k:'A',c,r,a0,a1 (라디안)}|{k:'P',p}], 돌려줌 {p, kind, e(도형 번호)} */
      find(ents, p, tol) {
        if (!st.on) return null;
        const K = st.kinds, cand = [], d2 = q => Math.hypot(q[0] - p[0], q[1] - p[1]);
        const add = (q, kind, e) => { if (K[kind] && q && d2(q) <= tol) cand.push({ p: q, kind, e, d: d2(q) }); };
        const onArc = (o, a) => { if (o.k !== 'A') return true; let s = o.a1 - o.a0; while (s < 0) s += 2 * Math.PI; let t = a - o.a0; while (t < 0) t += 2 * Math.PI; while (t > 2 * Math.PI) t -= 2 * Math.PI; return t <= s + 1e-9; };
        const near = [];
        ents.forEach((o, i) => {
          if (o.k === 'L') { add(o.a, 'end', i); add(o.b, 'end', i); add([(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2], 'mid', i); if (segD(p, o.a, o.b) <= tol * 3) near.push(o); }
          else if (o.k === 'C' || o.k === 'A') {
            add(o.c, 'cen', i);
            for (let j = 0; j < 4; j++) { const a = j * Math.PI / 2; if (onArc(o, a)) add([o.c[0] + o.r * Math.cos(a), o.c[1] + o.r * Math.sin(a)], 'qua', i); }
            if (o.k === 'A') { add([o.c[0] + o.r * Math.cos(o.a0), o.c[1] + o.r * Math.sin(o.a0)], 'end', i); add([o.c[0] + o.r * Math.cos(o.a1), o.c[1] + o.r * Math.sin(o.a1)], 'end', i); const am = o.a0 + ((o.a1 - o.a0 + 4 * Math.PI) % (2 * Math.PI)) / 2; add([o.c[0] + o.r * Math.cos(am), o.c[1] + o.r * Math.sin(am)], 'mid', i); }
            if (Math.abs(Math.hypot(p[0] - o.c[0], p[1] - o.c[1]) - o.r) <= tol * 3) near.push(o);
          } else if (o.k === 'P' && o.p) add(o.p, 'nod', i);
        });
        if (K.int) for (let i = 0; i < near.length && i < 30; i++) for (let j = i + 1; j < near.length && j < 30; j++) xs(near[i], near[j]).forEach(q => { if ((near[i].k !== 'A' || onArc(near[i], Math.atan2(q[1] - near[i].c[1], q[0] - near[i].c[0]))) && (near[j].k !== 'A' || onArc(near[j], Math.atan2(q[1] - near[j].c[1], q[0] - near[j].c[0])))) add(q, 'int', ents.indexOf(near[i])); });
        cand.sort((a, b) => a.d - b.d); return cand[0] || null;
      },
      /* 표시: g = 2D 캔버스, X·Y = 도면 좌표 → 화면 좌표 */
      mark(g, x, y, kind, label) {
        const r = 6; g.save(); g.setLineDash([]); g.lineWidth = 2; g.strokeStyle = '#22c55e'; g.fillStyle = 'rgba(34,197,94,.18)';
        g.beginPath();
        if (kind === 'end') g.rect(x - r, y - r, 2 * r, 2 * r);
        else if (kind === 'mid') { g.moveTo(x, y - r - 1); g.lineTo(x + r + 1, y + r); g.lineTo(x - r - 1, y + r); g.closePath(); }
        else if (kind === 'cen') g.arc(x, y, r, 0, 7);
        else if (kind === 'qua') { g.moveTo(x, y - r - 1); g.lineTo(x + r + 1, y); g.lineTo(x, y + r + 1); g.lineTo(x - r - 1, y); g.closePath(); }
        else if (kind === 'int') { g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); }
        else { g.rect(x - r, y - r, 2 * r, 2 * r); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); }
        if (kind !== 'int') g.fill(); g.stroke();
        const t = label || NAME[kind] || ''; if (t) { g.font = '12px ' + UIFONT; const w = g.measureText(t).width; g.fillStyle = 'rgba(15,23,42,.82)'; g.fillRect(x + 10, y + 8, w + 8, 17); g.fillStyle = '#bbf7d0'; g.fillText(t, x + 14, y + 21); }
        g.restore();
      },
      /* 직교: 앞 점 a 에서 수평·수직 중 가까운 쪽으로 */
      orthoPt(a, q) { return Math.abs(q[0] - a[0]) >= Math.abs(q[1] - a[1]) ? [q[0], a[1]] : [a[0], q[1]]; },
      bar: null,
    };
    function segD(p, a, b) { const v = [b[0] - a[0], b[1] - a[1]], l2 = v[0] * v[0] + v[1] * v[1] || 1e-12, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / l2)); return Math.hypot(p[0] - a[0] - v[0] * u, p[1] - a[1] - v[1] * u); }
    function xs(A, B) {   // 두 도형의 교점 (선분·원)
      if (A.k !== 'L' && B.k === 'L') return xs(B, A);
      if (A.k === 'L' && B.k === 'L') { const r = [A.b[0] - A.a[0], A.b[1] - A.a[1]], s = [B.b[0] - B.a[0], B.b[1] - B.a[1]], den = r[0] * s[1] - r[1] * s[0]; if (Math.abs(den) < 1e-12) return []; const qp = [B.a[0] - A.a[0], B.a[1] - A.a[1]], t = (qp[0] * s[1] - qp[1] * s[0]) / den, u = (qp[0] * r[1] - qp[1] * r[0]) / den; return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? [[A.a[0] + t * r[0], A.a[1] + t * r[1]]] : []; }
      if (A.k === 'L') { const d = [A.b[0] - A.a[0], A.b[1] - A.a[1]], f = [A.a[0] - B.c[0], A.a[1] - B.c[1]], a = d[0] * d[0] + d[1] * d[1], b = 2 * (f[0] * d[0] + f[1] * d[1]), c = f[0] * f[0] + f[1] * f[1] - B.r * B.r, D2 = b * b - 4 * a * c; if (D2 < 0 || a < 1e-18) return []; const sq = Math.sqrt(D2); return [(-b - sq) / (2 * a), (-b + sq) / (2 * a)].filter(t => t >= -1e-9 && t <= 1 + 1e-9).map(t => [A.a[0] + t * d[0], A.a[1] + t * d[1]]); }
      const dx = B.c[0] - A.c[0], dy = B.c[1] - A.c[1], d = Math.hypot(dx, dy); if (d < 1e-12 || d > A.r + B.r || d < Math.abs(A.r - B.r)) return [];
      const a = (A.r * A.r - B.r * B.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, A.r * A.r - a * a)), m = [A.c[0] + a * dx / d, A.c[1] + a * dy / d];
      return [[m[0] + h * dy / d, m[1] - h * dx / d], [m[0] - h * dy / d, m[1] + h * dx / d]];
    }
    /* 화면 아래 오른쪽 단추 줄 (AutoCAD 상태 막대처럼) */
    let barEl = null;
    function paint() {
      if (!barEl) return;
      barEl.querySelectorAll('[data-k]').forEach(b => { const k = b.dataset.k, g0 = k === 'grid' && api.gridState ? api.gridState() : null, v = g0 != null ? g0 : st[k]; b.classList.toggle('on', !!v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); });
    }
    function kindsMenu(x, y) {
      document.querySelectorAll('.swsnapm').forEach(m => m.remove());
      const m = document.createElement('div'); m.className = 'swsnapm';
      m.style.cssText = 'position:fixed;z-index:9999;background:#f8fafc;color:#0f172a;border:1px solid #94a3b8;border-radius:4px;box-shadow:0 4px 14px rgba(0,0,0,.3);padding:4px 0;font:12px ' + UIFONT;
      KINDS.forEach(([k, t, s]) => { const r = document.createElement('label'); r.style.cssText = 'display:flex;gap:6px;align-items:center;padding:3px 10px;cursor:pointer;white-space:nowrap';
        r.innerHTML = '<input type="checkbox"' + (st.kinds[k] ? ' checked' : '') + '><span style="width:14px;text-align:center;color:#16a34a">' + s + '</span>' + t;
        r.querySelector('input').onchange = ev => { st.kinds[k] = ev.target.checked ? 1 : 0; save(); }; m.append(r); });
      document.body.append(m); const R = m.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(x, innerWidth - R.width - 4)) + 'px'; m.style.top = Math.max(4, y - R.height - 4) + 'px';
      setTimeout(() => addEventListener('pointerdown', function off(ev) { if (!m.contains(ev.target)) { m.remove(); removeEventListener('pointerdown', off, true); } }, true), 0);
    }
    function mkBar() {
      const host = document.querySelector('#view'); if (!host || barEl) return;
      const css = document.createElement('style');
      css.textContent = '.swsnapbar{position:absolute;right:8px;bottom:8px;z-index:6;display:flex;gap:2px;font:11px ' + UIFONT + '}.swsnapbar button{border:1px solid #64748b;background:rgba(15,23,42,.62);color:#cbd5e1;padding:2px 7px;border-radius:3px;cursor:pointer;line-height:16px}.swsnapbar button.on{background:#0e7490;color:#fff;border-color:#22d3ee}.swsnapbar button.dd{padding:2px 4px}';
      document.head.append(css);
      barEl = document.createElement('div'); barEl.className = 'swsnapbar'; barEl.hidden = true;
      const B = (k, t, tip) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k; b.textContent = t; b.title = tip; b.onclick = () => api.toggle(k); return b; };
      barEl.append(B('on', '스냅 F3', '객체 스냅 (OSNAP): 끝점·중간점·중심·사분점·교차점에 붙음 — F3 / 오른쪽 ▾ = 종류'));
      const dd = document.createElement('button'); dd.type = 'button'; dd.className = 'dd'; dd.textContent = '▾'; dd.title = '스냅 종류 고르기'; dd.onclick = e => { const r = dd.getBoundingClientRect(); kindsMenu(r.left - 120, r.top); };
      barEl.append(dd, B('ortho', '직교 F8', '수평·수직만 (ORTHO) — F8, 누르는 동안은 Shift'), B('grid', '격자 F9', '격자 붙기 (GRID SNAP) — F9'));
      barEl.querySelector('[data-k="on"]').oncontextmenu = e => { e.preventDefault(); kindsMenu(e.clientX, e.clientY); };
      host.append(barEl); api.bar = barEl; paint();
    }
    api.show = v => { mkBar(); if (barEl && barEl.hidden === !!v) { barEl.hidden = !v; if (v) paint(); } };
    api.paint = paint;
    addEventListener('keydown', e => {
      if (!(e.key === 'F3' || e.key === 'F8' || e.key === 'F9') || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;   // Shift+F3 = 트리 조작 모드(공통)
      if (!barEl || barEl.hidden) return;
      e.preventDefault(); e.stopImmediatePropagation();
      api.toggle(e.key === 'F3' ? 'on' : e.key === 'F8' ? 'ortho' : 'grid');
    }, true);
    setInterval(() => { try { paint(); api.show((typeof isDraft === 'function' && isDraft() && !SKON) || !!(window.__skOn && window.__skOn())); } catch (_) { /* 화면이 아직 없음 */ } }, 400);
    return api;
  })();

  /* ───── 엔진과 주고받기 ───── */
  /* 화면 쪽 안내 글: 엔진이 같은 상태 글을 다시 보내도 덮이지 않게 잡아 둔다 (엔진 글이 바뀌면 놓음) */
  let hold = null, fresh = false, engMsg = '';
  const VIEWCMD = { views: 1, wizard: 1, view1: 1, views3d: 1, update: 1, section: 1, isosec: 1, aux: 1, explode: 1 };
  const CHANGES = { update: 1, sheet_del: 1, sheet_ren: 1, vprops: 1, dprops: 1, resize: 1, retext: 1, dim: 1, cline: 1, text: 1, del: 1, hid: 1, undo: 1, vmove: 1, vdel: 1, vfree: 1, frame: 1, views: 1, section: 1, geo: 1, lt: 1, xf: 1, note: 1, trim: 1, corner: 1, offset: 1, fill: 1, detail: 1, vscale: 1, aux: 1, breakout: 1, broken: 1, thread_dress: 1, bom: 1, gen_balloons: 1, gen_dims: 1, stitle: 1 };
  // 뷰 이름 한영 전환: 엔진이 붙인 한글 이름을 영어 화면에서는 CATIA 이름으로 보여 줌(도면 안의 글은 그대로)
  const VN_EN = [['보조 투상도', 'Auxiliary view'], ['우측면도', 'Right view'], ['좌측면도', 'Left view'], ['정면도', 'Front view'], ['배면도', 'Rear view'], ['평면도', 'Top view'], ['저면도', 'Bottom view'], ['등각도', 'Isometric view'], ['단면도', 'Section view'], ['상세도', 'Detail view'], ['부분도', 'Clipping view'], ['투영도', 'Projection view']];
  const vnm = n => { if (!n || !window.SWLang || SWLang.ko) return n; for (const [k, e] of VN_EN) if (n === k || n.startsWith(k + ' ')) return e + n.slice(k.length); return n; };
  const tell = t => { const h = hold = { t, eng: SWp && SWp.state() ? SWp.state().msg : null }; say(t); Promise.resolve().then(() => { if (hold === h) say(t); }); };
  function send(o) {
    if (!SWp) { tell('견본 도면입니다. 이 기능은 엔진이 연결되면 동작합니다'); return false; }
    // 로봇 작업대가 있으면 뷰를 만들거나 갱신하기 직전에 지금 자세의 로봇 형상을 엔진에 넘기게 함 (엔진 문서에 없는 형상)
    if (VIEWCMD[o.c] && window.SWRobotWB && typeof window.SWRobotWB.sendPoseMesh === 'function') { try { window.SWRobotWB.sendPoseMesh(); } catch (_) { /* 로봇 쪽 오류는 도면 작업을 막지 않음 */ } }
    if (CHANGES[o.c]) { hold = null; fresh = true; }   // 도면을 바꾸는 명령: 끝나면 엔진의 완료 글을 다시 보여 줌 (같은 글이어도)
    SWp.send(Object.assign({ t: 'draft' }, o)); return true;
  }
  let gotGeo = 0, gotRe = 0;
  if (SWp) SWp.onState(s => {
    if (hold) { const h = hold; if (s.msg === h.eng && isDraft()) Promise.resolve().then(() => { if (hold === h) say(h.t); }); else hold = null; }
    engMsg = s.msg;
    const m = s.ext && s.ext.draft; if (!m) return;
    if (m.geo && m.gseq > gotGeo) { gotGeo = m.gseq; onDrawing(JSON.parse(m.geo)); }
    (m.re || []).forEach(q => { if (q[0] > gotRe) { gotRe = q[0]; onReply(JSON.parse(q[1])); } });
    if (m.geo || (m.re && m.re.length)) SWp.send({ t: 'draft', c: 'ack', seq: m.seq });   // 받았음 → 엔진이 상태에서 뺌
  });
  const doc = () => D || (live() ? null : SAMPLE);
  /* 자동 갱신: 도면 탭으로 돌아오거나 시트를 바꿀 때 원본 3D 가 바뀌었는지 엔진에 물음 → 바뀌었으면 엔진이 뷰·치수를 다시 만듦. PREF.autoUpd 로 끔 */
  let chkT = 0;
  function chkSrc() { tplCheck(false); if (!SWp || PREF.autoUpd === false) return; clearTimeout(chkT); chkT = setTimeout(() => { if (isDraft() && D && !tool) { fresh = true; SWp.send({ t: 'draft', c: 'chk' }); } }, 60); }
  function updateNow() { if (!ready('Update :')) return; sel = null; send({ c: 'update' }); tplCheck(true); }
  window.drwUpdate = updateNow;

  let keepSel = false;   // 218판: 옮기기(gmove) 뒤 한 번은 고른 것 유지

  /* V233.81: DXF·DWG 글의 AutoCAD 제어 부호를 화면 글로 — %%c→Ø, %%d→°, %%p→±, %%%→%, %%u·%%o(밑줄·윗줄) 지움, %%nnn 문자 번호,
     MTEXT 서식(\A1; \H2.5; \W0.8; \f글꼴|…; \C1; \Q; \T; \p…; \L \O \K, { }), \S위^아래; 겹친 분수, \P 줄 나눔, \~ 빈칸, \U+XXXX 유니코드 */
  const TXC = new Map();
  function dxfTxt(s) {
    if (typeof s !== 'string' || (s.indexOf('%%') < 0 && s.indexOf('\\') < 0 && s.indexOf('{') < 0 && s.indexOf('}') < 0)) return s;
    const k = TXC.get(s); if (k !== undefined) return k;
    let o = s.replace(/\\\\/g, '\u0003').replace(/\\\{/g, '\u0001').replace(/\\\}/g, '\u0002').replace(/\\U\+([0-9A-Fa-f]{4,5})/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/\\M\+[0-9A-Fa-f]{5}/g, '')
      .replace(/\\S([^;]*?)[\^#\/]([^;]*?);/g, (m, a, b) => a + '/' + b)
      .replace(/\\[AaHhWwQqTtCcFfp][^;\\]*;/g, '')
      .replace(/\\[LlOoKk]/g, '')
      .replace(/\\P/g, ' ').replace(/\\~/g, ' ')
      .replace(/[{}]/g, '').replace(/\u0001/g, '{').replace(/\u0002/g, '}').replace(/\u0003/g, '\\')
      .replace(/%%(\d{3})/g, (m, n) => String.fromCharCode(+n))
      .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoOkK]/g, '').replace(/%%%/g, '%');
    if (TXC.size > 20000) TXC.clear(); TXC.set(s, o); return o;
  }
  function fixTexts(d) { (d.b || []).forEach(b => (b.T || []).forEach(t => { if (t && typeof t[4] === 'string') t[4] = dxfTxt(t[4]); })); }
  function onDrawing(d) {
    if (d && !d.none) fixTexts(d);
    SRC = { srcs: d.srcs || [], last: d.last };
    if (d.none) { D = null; sel = null; }
    else { const same = D && D.name === d.name, kn = keepSel && same && D.n === d.n; keepSel = false; build(d); D = d; if (!same) { V.fit = true; tool = null; if (isDraft()) chkSrc(); } sel = same && sel && sel.view != null && selViews().every(j => j < (d.views || []).length) ? sel : kn && sel && sel.i != null && (sel.gv || []).every(j => j < (d.views || []).length) ? sel : null; }   // 218판: 옮긴 뒤에는 고른 묶음 그대로   // 75판: 뷰를 옮긴 뒤에도 고른 뷰들은 그대로
    if (isDraft()) { tree(); need(); askSheets(); }
    if (fresh) { fresh = false; if (isDraft() && !hold && engMsg) say(engMsg); }
    if (!d.none && !d.font) restoreFont();
  }
  function onReply(r) {
    if (!r) return;
    if (r.re === 'pick' || r.re === 'box' || r.re === 'vaxes' || r.re === 'vprev' || r.re === 'bom' || r.re === 'tbprev' || r.re === 'tbparts') { const f = waiting[r.id]; delete waiting[r.id]; if (f) f(r); }
    else if (r.re === 'sheets') { GH = (r.list || []).map(s => { if (s.L) { const p = new Path2D(), L = s.L; for (let i = 0; i + 3 < L.length; i += 4) { p.moveTo(L[i], L[i + 1]); p.lineTo(L[i + 2], L[i + 3]); } s.p = p; } return s; }); if (GHfit) { GHfit = false; V.fit = true; } need(); }
    else if (r.re === 'sk') {   // 도면 위 스케치 세션의 지금 모습 (null = 끝남)
      const on = !!r.sk;
      if (on && !window.SWSketchHost) { send({ c: 'sk_end' }); return; }   // 화면이 다시 열렸는데 엔진에 세션이 남아 있음 → 도면에 넣고 끝
      if (on !== SKON) skBars(on);
      SKON = on;
      if (on) { if (typeof window.nativeSketch === 'function') window.nativeSketch(r.sk, true); if (SKNEXT) { const f = SKNEXT; SKNEXT = null; setTimeout(f, 0); } }
      else { delete window.SWSketchHost; if (typeof window.nativeSketch === 'function') window.nativeSketch(null); tool = null; sel = null; V.fit = false; tree(); }
      need();
    }
    else if (r.re === 'pdfinfo') { const n = document.querySelector('#dp-info'); if (n) n.textContent = pagesText(r); }
    else if (r.re === 'file') { download(r.name, r.mime, r.b64); if (r.msg) tell(r.msg); }
    else if (r.re === 'font') {
      const pf = pendingFont; pendingFont = null;
      if (r.ok && pf && pf.keep) idb('readwrite', st => st.put({ name: pf.name, data: pf.data }, 'pdffont')).catch(() => { /* 저장소를 못 쓰면 이번에만 씀 */ });
      if (r.ok && D) { D.font = true; D.fontname = r.name; }
      const n = document.querySelector('#dp-font'); if (n) n.textContent = fontText();
    }
    else if (r.re === 'err') tell(r.msg);
  }

  /* ───── 파일: 브라우저에서는 파일 고르기와 내려받기 ───── */
  /* 56판: 공용 저장 길(SW.download) — 연 파일·처음 저장한 파일이면 묻지 않고 덮어씀. 없으면 예전처럼 내려받기 */
  const askAgain = () => { try { if (window.SW && typeof window.SW.saveAsk === 'function') window.SW.saveAsk(); } catch (_) { /* 옛 판 */ } };
  function download(name, mime, data) {
    if (window.SW && typeof window.SW.download === 'function') { try { return window.SW.download(name, mime, data); } catch (_) { /* 아래 옛 길로 */ } }
    const bytes = typeof data === 'string' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : data;
    const url = URL.createObjectURL(new Blob([bytes], { type: mime })), a = el('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  async function openFile(f, into) {
    if (!f) return;
    if (/\.(ai|pdf)$/i.test(f.name) && window.SW && SW.open2D) return f.arrayBuffer().then(b => SW.open2D(f.name, new Uint8Array(b)));   // V218 AI·PDF 는 선만 꺼내 새 도면으로 (bridge.js)
    if (!/\.(dxf|dwg|svg|drawing_sw)$/i.test(f.name)) return tell(f.name + ' : Drawing_SW·DXF·DWG·SVG 파일을 엽니다');
    if (!live()) return tell('견본 도면입니다. 파일 열기는 엔진이 연결되면 동작합니다');
    tell(f.name + ' 읽는 중…');
    const u8 = new Uint8Array(await f.arrayBuffer());
    V.fit = true; send({ c: 'open', name: f.name, into: !!into, b64: b64(u8) });
  }
  function importFile(into) {
    if (!live()) return tell('견본 도면입니다. 파일 열기는 엔진이 연결되면 동작합니다');
    const i = el('input'); i.type = 'file'; i.accept = into ? '.dxf,.dwg,.svg' : DRW_OPEN; i.onchange = () => openFile(i.files[0], into); i.click();
  }
  const exportFile = o => { if (o.all) send({ c: 'sheets_sync' }); send(Object.assign({ c: 'export' }, o)); };
  /* 모든 시트 나란히 보기 (대표님 12/05): 지금 시트 옆에 나머지 시트를 옅게 그려 둠. 누르면 그 시트로, PageUp/PageDown 으로 앞뒤 시트 */
  let GH = null, GHfit = false;
  function askSheets() { const d = doc(); if (!PREF.allSheets || !live() || !d || (d.pages || []).length < 2) { if (GH) { GH = null; need(); } return; } send({ c: 'sheets_peek', id: ++seq }); }
  function allSheetsToggle(on) { keep({ allSheets: on == null ? !PREF.allSheets : !!on }); GHfit = true; GH = null; askSheets(); V.fit = true; need(); tell(PREF.allSheets ? '모든 시트를 나란히 봅니다. 옅은 시트를 누르면 그 시트로 갑니다 (PageUp/PageDown 으로도 이동)' : '지금 시트만 봅니다'); }
  function sheetStep(dn) { const d = doc(); if (!d || !live()) return; const n = (d.pages || []).length, i = (d.page || 0) + dn; if (n < 2 || i < 0 || i >= n) return tell(n < 2 ? '시트가 한 장입니다' : (dn < 0 ? '첫 시트입니다' : '마지막 시트입니다')); GHfit = !!PREF.allSheets; V.fit = true; send({ c: 'sheet_go', i }); chkSrc(); }
  const ghostAt = p => (GH || []).find(s => !s.cur && p[0] >= s.r[0] && p[0] <= s.r[2] && p[1] >= s.r[1] && p[1] <= s.r[3]);
  /* 자체 도면 파일 .Drawing_SW : 시트·뷰(원본 3D 연결)·치수(공차)·주석·표제란·도면틀을 모두 담아 다시 열면 그대로 고칠 수 있음. DXF·SVG·PDF 는 2D Save(내보내기) */
  function saveSW() {
    if (!live()) return tell('견본 도면입니다. 저장은 엔진이 연결되면 동작합니다');
    if (!D || D.none) return tell('저장할 도면이 없습니다 — Drawing 문서에서 저장하세요');
    tell('도면 저장 중 (.Drawing_SW)…'); exportFile({ fmt: 'swd' });
  }
  function saveSWAs() { askAgain(); saveSW(); }
  /* File > Open (드래프팅): 도면(.Drawing_SW)·2D(DXF·DWG·SVG)·3D 를 한 창에서 고름. 3D 는 공통 열기로 넘김 */
  const DRW_OPEN = '.Drawing_SW,.drawing_sw,.dxf,.dwg,.svg,.ai,.pdf';
  function openAny() {
    const S = window.SW || {}, cad3d = S.CAD3D || '';
    const i = el('input'); i.type = 'file'; { const ac = DRW_OPEN + (cad3d ? ',' + cad3d : ''), a2 = S.acceptFor ? S.acceptFor(ac) : ac; if (a2) i.accept = a2; }   // V233.75: 휴대폰은 형식 제한 없이(.bin 도 고를 수 있게)
    i.onchange = async () => {
      let f = i.files[0]; if (!f) return;
      if (S.sniff) { const u = new Uint8Array(await f.arrayBuffer()), nm = await S.sniff(f.name, u); if (nm !== f.name) f = new File([u], nm); }   // V233.75: 휴대폰 .bin·잘못 붙은 확장자는 파일 머리로
      if (/\.(dxf|dwg|svg|drawing_sw|ai|pdf)$/i.test(f.name)) return openFile(f, false);
      if (!S.send) return tell(f.name + ' : 3D 파일은 공통 열기로 엽니다');
      tell('읽는 중: ' + f.name);
      const u8 = new Uint8Array(await f.arrayBuffer());
      S.send({ t: 'file', op: 'open', name: f.name, b64: b64(S.catiaFix ? S.catiaFix(f.name, u8) : u8) });
    };
    i.click();
  }

  /* ───── PDF 한글 글꼴: 브라우저는 PC 글꼴 파일을 못 읽으므로 한 번 골라 주면 이 기기에 기억해 둔다 ───── */
  let pendingFont = null, fontTried = false;
  const idb = (mode, fn) => new Promise((ok, no) => {
    try {
      const o = indexedDB.open('sw-draft', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('kv');
      o.onerror = () => no(o.error);
      o.onsuccess = () => { try { const tx = o.result.transaction('kv', mode), rq = fn(tx.objectStore('kv')); tx.oncomplete = () => { ok(rq && rq.result); o.result.close(); }; tx.onerror = () => no(tx.error); } catch (e) { no(e); } };
    } catch (e) { no(e); }
  });
  /* ───── 표제란 양식: 사용자 DXF (오른쪽 아래 모서리 = 원점, 1:1 mm). 이 기기에 하나 기억해 두고, 모든 용지 크기에 같은 양식을 놓음 ─────
     글 자리: [title] [no] [material] [author] [date] [company] [scale] [paper] [proj] [style] (한글 [도명] [도번] [재질] [작성] [날짜] [회사] [척도] [용지] [투상]) */
  let TBL = [];   // 이 기기에 둔 양식들 [{ name, b64, mode: ''|'tb'|'full' }]
  const tblSave = () => idb('readwrite', st => st.put(TBL, 'tbtpls')).catch(() => { /* 이번에만 */ });
  idb('readonly', st => st.get('tbtpls')).then(v => { if (Array.isArray(v)) TBL = v.filter(x => x && x.b64); }).catch(() => { /* 저장소를 못 쓰면 없이 */ })
    .then(() => idb('readonly', st => st.get('tbtpl'))).then(v => { if (v && v.b64 && !TBL.some(x => x.name === v.name)) { TBL.push({ name: v.name, b64: v.b64, mode: '' }); tblSave(); } }).catch(() => { /* 옛 양식 없음 */ });
  /* ───── 표제란 양식 파일 연동: 도면은 양식 파일 이름과 내용 서명을 기억함(d.tplfile·d.tplsig). 이 기기 목록(TBL)에 같은 파일 이름의 양식이
     다른 내용으로 있으면 도면의 양식을 새 것으로 바꿈 (도면 탭으로 올 때·Update 때). 파일을 직접 다시 읽을 수 있는 브라우저(파일 핸들)에서는
     Update 때 양식 파일을 다시 읽어 목록도 고침. 양식 파일이 없으면 도면에 담아 둔 사본을 그대로 씀 ───── */
  const sigOf = b => { const s = atob(b); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return s.length + ':' + ('0000000' + (h >>> 0).toString(16)).slice(-8); };
  const tFile = t => t.file || t.name + '.dxf', tSig = t => t.sig || (t.sig = sigOf(t.b64));
  const tFind = f => TBL.find(t => tFile(t).toLowerCase() === String(f || '').toLowerCase());
  const tplBad = {};   // 못 읽은 양식(서명)은 다시 보내지 않음
  /* 양식 파일을 목록에 넣음: 같은 파일 이름이 있으면 그 양식의 내용을 새 것으로 바꿈 */
  function tplPut(fname, u8, handle) {
    const data = b64(u8); let t = tFind(fname), fresh = !t;
    if (t) { t.b64 = data; t.sig = sigOf(data); }
    else { let name = fname.replace(/\.dxf$/i, ''), k = 2; while (TBL.some(x => x.name === name)) name = fname.replace(/\.dxf$/i, '') + ' ' + k++; t = { name, b64: data, mode: '', file: fname, sig: sigOf(data) }; TBL.push(t); }
    tblSave();
    if (handle) idb('readwrite', st => st.put(handle, 'tplh:' + fname.toLowerCase())).catch(() => { /* 핸들을 못 두면 목록만 */ });
    return { t, fresh };
  }
  /* 양식 파일 고르기: 될 때는 파일 핸들까지 받아 둠(다음부터 Update 때 다시 읽음) */
  async function tplPick() {
    if (window.showOpenFilePicker) {
      try { const hs = await window.showOpenFilePicker({ types: [{ description: 'DXF', accept: { 'application/dxf': ['.dxf'] } }] }); const f = await hs[0].getFile(); return { name: f.name, u8: new Uint8Array(await f.arrayBuffer()), handle: hs[0] }; }
      catch (e) { if (e && e.name === 'AbortError') return null; /* 막혀 있으면 아래 방식으로 */ }
    }
    return new Promise(ok => { const i = el('input'); i.type = 'file'; i.accept = '.dxf'; i.onchange = async () => { const f = i.files[0]; ok(f ? { name: f.name, u8: new Uint8Array(await f.arrayBuffer()) } : null); }; i.click(); });
  }
  /* 양식 파일을 다시 읽음 (핸들이 있고 허락된 때만. ask = 사용자가 누른 때라 허락을 물어도 됨) */
  async function tplReread(fname, ask) {
    try {
      const h = await idb('readonly', st => st.get('tplh:' + String(fname).toLowerCase())); if (!h || !h.getFile) return;
      let pm = h.queryPermission ? await h.queryPermission({ mode: 'read' }) : 'granted';
      if (pm !== 'granted' && ask && h.requestPermission) pm = await h.requestPermission({ mode: 'read' });
      if (pm !== 'granted') return;
      const f = await h.getFile(); tplPut(fname, new Uint8Array(await f.arrayBuffer()));
    } catch (e) { /* 파일이 없어졌거나 못 읽으면 담아 둔 양식 그대로 */ }
  }
  let tplBusy = false;
  async function tplCheck(ask) {
    const d0 = doc(); if (tplBusy || !d0 || !d0.tplfile || !live() || !isDraft()) return;
    tplBusy = true;
    try {
      await tplReread(d0.tplfile, ask);
      const d1 = doc(), t = d1 && d1.tplfile ? tFind(d1.tplfile) : null;
      if (t && tSig(t) !== d1.tplsig && !tplBad[tSig(t)]) { tplBad[tSig(t)] = 1; SWp.send({ t: 'draft', c: 'tpl_sync', file: d1.tplfile, b64: t.b64 }); setTimeout(() => { const d2 = doc(); if (d2 && d2.tplsig === tSig(t)) delete tplBad[tSig(t)]; }, 1500); }
    } finally { tplBusy = false; }
  }
  /* 양식 다시 잇기: 파일을 골라 이 도면의 양식 파일로 삼음 (이름이 달라도 됨) */
  async function tplRelink() {
    const d0 = doc(); if (!d0) return tell('도면 문서가 없습니다'); if (!live()) return tell('엔진이 연결되면 동작합니다');
    const f = await tplPick(); if (!f) return;
    const r = tplPut(f.name, f.u8, f.handle);
    send({ c: 'tpl_sync', file: f.name, b64: r.t.b64, relink: true, mode: r.t.mode || '' });
  }
  const tplLinkText = () => { const d0 = doc(); if (!d0 || !d0.tplfile) return '연동된 양식 파일 없음 — 목록의 양식을 골라 OK 하면 그 양식 파일과 연동됩니다'; const t = tFind(d0.tplfile); return '연동: ' + d0.tplfile + (t ? (tSig(t) === d0.tplsig ? '  (같음)' : '  (양식 파일이 바뀜 — Update 때 새 것으로)') : '  (이 기기에 양식 파일 없음 — 도면에 담아 둔 양식을 씀)'); };
  const tplOptsHtml = () => { const d0 = doc(), cur = d0 && d0.tpl; let h = '<option value="off">기본 표제란 (내장 · A0~A5 용지 크기에 자동으로 맞춤)</option>'; if (cur) h += '<option value="keep" selected>' + esc('이 도면의 양식: ' + cur + (d0.tplfull ? '  [시트 전체]' : '')) + '</option>'; TBL.forEach((t, k) => { h += '<option value="' + k + '"' + (!cur && PREF.useTpl === t.name ? ' selected' : '') + '>' + esc(t.name + (t.mode === 'full' ? '  [시트 전체]' : '')) + '</option>'; }); return h; };
  const tplField = () => F.set('Title Block Template (표제란 양식)', `<div class="f"><label for="tb-tpl">양식</label><select id="tb-tpl">${tplOptsHtml()}</select></div>
    <div class="f"><label for="tb-name">이름</label><input id="tb-name" type="text" placeholder="양식 이름 (예: 기관 납품용)"></div>
    <div class="f"><label for="tb-mode">종류</label><select id="tb-mode"><option value="">자동 (크기로 판단)</option><option value="tb">표제란만 (오른쪽 아래 모서리 = 원점)</option><option value="full">시트 전체 (테두리·구역·수정 표 포함, 용지 왼쪽 아래 = 원점)</option></select></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px"><button id="tb-load"><b>표제란 파일(DXF) 고르기...</b></button><button id="tb-builtin">기본 양식 DXF 받기 (지금 용지 크기)</button><button id="tb-ren">이름·종류 저장</button><button id="tb-del">목록에서 지우기</button><button id="tb-export">지금 표제란을 양식 DXF 로 저장</button><button id="tb-props">Drawing Properties (도면 속성)...</button></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px"><span id="tb-link" style="color:var(--ink-2)">${esc(tplLinkText())}</span><button id="tb-relink">양식 다시 잇기...</button><button id="tb-unlink">연동 끊기</button></div>
    <p style="margin:4px 0 0;color:var(--ink-2)">양식은 이름을 붙여 여러 개 둘 수 있고, 쓴 양식은 도면 파일(.Drawing_SW)에 함께 저장됩니다. 도면은 양식 파일 이름도 기억합니다: 같은 이름의 양식 DXF 를 고쳐 다시 읽어 넣으면 그 양식을 쓰는 도면이 열 때·Update 때 따라 바뀝니다. 값 칸은 [title]·[no]·[designer]·[partno]·[sheet]/[sheets] 같은 자리 글로 적습니다. 모르는 자리 글은 빈칸이 됩니다.</p>`);
  function tplWire(d) {
    const sl = d.querySelector('#tb-tpl'); if (!sl) return;
    const ld = d.querySelector('#tb-load'), ex = d.querySelector('#tb-export'), nm = d.querySelector('#tb-name'), md = d.querySelector('#tb-mode'), rn = d.querySelector('#tb-ren'), dl = d.querySelector('#tb-del'), pr = d.querySelector('#tb-props');
    const curT = () => TBL[+sl.value], refill = v => { sl.innerHTML = tplOptsHtml(); if (v != null) sl.value = String(v); sync(); };
    const sync = () => { const t = curT(); nm.value = t ? t.name : ''; md.value = t ? t.mode || '' : ''; nm.disabled = md.disabled = rn.disabled = dl.disabled = !t; };
    sl.onchange = sync; sync();
    if (ld) ld.onclick = async e => { e.preventDefault(); const f = await tplPick(); if (!f) return; const r = tplPut(f.name, f.u8, f.handle); refill(TBL.indexOf(r.t)); tell(r.fresh ? '표제란 파일을 골랐습니다: ' + r.t.name + ' — OK 를 누르면 시트에 놓습니다 (시트 전체 양식이면 용지도 양식 크기에 맞춤)' : '같은 파일 이름의 양식 "' + r.t.name + '" 을 새 내용으로 바꿨습니다 — 이 양식 파일과 연동된 도면은 열 때·Update 때 따라 바뀝니다'); if (!r.fresh) tplCheck(false); };
    const bi = d.querySelector('#tb-builtin');
    if (bi) bi.onclick = e => { e.preventDefault(); if (!live()) return tell('엔진이 연결되면 동작합니다'); let o = {}; try { o = readSheet(d); } catch (_) { /* 용지 칸이 없는 창 */ } send({ c: 'tb_export', builtin: true, paper: o.paper || (doc() && doc().sheet && doc().sheet.paper) || PREF.paper || 'A3', landscape: o.landscape !== false }); };
    const lk = d.querySelector('#tb-link'), rl = d.querySelector('#tb-relink'), ul = d.querySelector('#tb-unlink');
    if (rl) rl.onclick = async e => { e.preventDefault(); await tplRelink(); setTimeout(() => { if (lk) lk.textContent = tplLinkText(); refill('keep'); }, 400); };
    if (ul) ul.onclick = e => { e.preventDefault(); if (!live()) return tell('엔진이 연결되면 동작합니다'); send({ c: 'tpl_unlink' }); setTimeout(() => { if (lk) lk.textContent = tplLinkText(); }, 400); };
    if (rn) rn.onclick = e => { e.preventDefault(); const t = curT(); if (!t) return; const v = nm.value.trim(); if (!v || TBL.some(x => x !== t && x.name === v)) return tell('양식 이름이 비었거나 같은 이름이 있습니다'); t.name = v; t.mode = md.value; tblSave(); refill(TBL.indexOf(t)); tell('양식 이름·종류를 저장했습니다: ' + v); };
    if (dl) dl.onclick = e => { e.preventDefault(); const t = curT(); if (!t) return; TBL.splice(TBL.indexOf(t), 1); tblSave(); refill(doc() && doc().tpl ? 'keep' : 'off'); tell('양식을 목록에서 지웠습니다: ' + t.name + ' (이미 그 양식을 쓴 도면은 그대로)'); };
    if (ex) ex.onclick = e => { e.preventDefault(); if (!live()) return tell('엔진이 연결되면 동작합니다'); send({ c: 'tb_export' }); };
    if (pr) pr.onclick = e => { e.preventDefault(); docPropsDlg(); };
  }
  const tplOpts = d => { const sl = d.querySelector('#tb-tpl'); if (!sl) return {}; if (sl.value === 'keep') return {}; const t = TBL[+sl.value]; keep({ useTpl: t ? t.name : '' }); const md = d.querySelector('#tb-mode'); return t ? { tpl_b64: t.b64, tpl_name: t.name, tpl_file: tFile(t), tpl_mode: (md && md.value) || t.mode || '' } : { tpl_off: true }; };
  /* 도면 속성: 표제란 양식의 자리 글에 모든 시트에서 같은 값. [scale] [sheet] [sheets] [paper] 는 시트마다 자동 */
  const DPROPS = [['agency', '기관 (Agency)'], ['approve_dept', '승인 부서'], ['partno', '부품 번호 (Part No.)'], ['designer', '설계'], ['check1', '검토 1'], ['check2', '검토 2'], ['check3', '검토 3'], ['approver', '승인'], ['alt_material', '대체 재질'], ['heat', '열처리'], ['coat', '표면처리'], ['post', '후처리'], ['qty', '수량'], ['maker', '제작업체'], ['tol_dec', '일반 공차 (소수)'], ['tol_ang', '일반 공차 (각도)'], ['tol_frac', '일반 공차 (분수)'], ['orig', '원도'], ['related', '관련도면'], ['usedon', '적용부품'], ['unit', '단위'], ['weight', '중량']];
  function docPropsDlg() {
    const d0 = doc(); if (!d0) return tell('도면 문서가 없습니다');
    if (!live()) return tell('견본 도면입니다. 도면 속성은 엔진이 연결되면 동작합니다');
    const cur = d0.dprops || {}, more = Object.keys(cur).filter(k => k !== 'history' && !DPROPS.some(p => p[0] === k));
    dlg('Drawing Properties', F.set('도면 속성 (모든 시트의 표제란 양식에 같은 값)', DPROPS.map(p => F.text('dq-' + p[0], p[1] + '  [' + p[0] + ']', cur[p[0]] || '')).join('') + more.map(k => F.text('dq-' + k, '[' + k + ']', cur[k])).join('') +
        '<div class="f" style="align-items:flex-start"><label for="dq-history">수정 이력 [history]<br><span style="color:var(--ink-2)">한 줄에 하나:<br>기호 | 날짜 | 내용 | 작성 | 승인</span></label><textarea id="dq-history" rows="4" style="flex:1;font:inherit" placeholder="A | 2026-12-05 | 최초 작성 | 홍길동 | 김승인">' + esc(cur.history || '') + '</textarea></div>' +
        '<div class="f"><label for="dq-newk">새 자리 글</label><input id="dq-newk" type="text" placeholder="이름 (영문 소문자·숫자·_)" style="width:40%"> <input id="dq-newv" type="text" placeholder="값" style="width:40%"></div>' +
        '<p style="margin:4px 0 0;color:var(--ink-2)">척도 [scale], 시트 번호 [sheet]/[sheets], 용지 [paper] 는 시트마다 자동으로 들어갑니다. 도명·도번·재질·작성·날짜·회사는 Frame and Title Block 창에서 시트별로 적습니다. 표제란은 KDF 양식입니다(후처리는 보호피막처리 칸, 수량은 부품 목록, 수정 이력은 용지 오른쪽 위 수정 내용 표).</p>'),
      [['OK', d => { const set = {}; DPROPS.map(p => p[0]).concat(more).forEach(k => { set[k] = d.val('dq-' + k); }); set.history = d.querySelector('#dq-history').value; const nk = String(d.val('dq-newk') || '').trim().toLowerCase(); if (nk) { if (!/^[a-z0-9_]+$/.test(nk)) { tell('자리 글 이름은 영문 소문자·숫자·_ 만 됩니다'); return false; } set[nk] = d.val('dq-newv'); } send({ c: 'docprops', set }); }], ['Cancel']], true);
  }

  /* ───── 글·치수 크기: 고른 것 또는 모두. 시트 기본으로 정하면 새로 넣는 치수·글도 그 크기 (화살표도 같은 비율). 글꼴은 하나로 통일 ───── */
  const TSIZES = ['2.5', '3.5', '5', '7', '10'];
  function sizeDlg() {
    if (!live()) return tell('견본 도면입니다. 엔진이 연결되면 동작합니다');
    const it = sel && sel.view == null && sel.i != null ? [sel].concat(sel.more || []) : [];
    const d0 = doc(), cur = (d0 && d0.tsize) || 3.5;
    const d = dlg('Text / Dimension Size (글·치수 크기)', F.set('Size (용지 위 크기, mm)', F.text('tz-h', '글 높이 (치수 글·화살표 함께)', cur, 'number') +
      `<div style="display:flex;gap:4px;margin:2px 0 6px">${TSIZES.map(x => `<button class="tzp" data-v="${x}">${x}</button>`).join('')}</div>` +
      F.radio('tz-scope', '바꿀 것', ['고른 글·치수 (' + it.length + '개)', '이 시트의 모든 글·치수'], it.length ? 0 : 1) +
      F.chk('tz-def', '시트 기본 크기로도 정함 (새로 넣는 치수·글)', true) +
      '<p style="margin:4px 0 0;color:var(--ink-2)">KS 권장 글 높이: 2.5 · 3.5 · 5 · 7 mm. DXF 로 저장하면 같은 크기가 치수 스타일(DIMTXT·DIMASZ)에도 들어갑니다.</p>'),
      [['OK', d => { const th = +d.val('tz-h'); if (!(th > 0.3 && th < 100)) { tell('글 높이를 다시 적어 주세요'); return false; }
        const all = d.pick('tz-scope') === 1, def = d.on('tz-def');
        send(Object.assign({ c: 'resize', th, def }, all ? { all: true } : { ids: it.map(x => x.i) })); sel = null; need(); }], ['Cancel']]);
    d.querySelectorAll('.tzp').forEach(b => { b.onclick = e => { e.preventDefault(); d.querySelector('#tz-h').value = b.dataset.v; }; });
  }
  const fontText = () => { const d = doc(); return d && d.font ? (d.fontname || 'PC 에 깔린 한글 글꼴') : '없음 (한글이 PDF 에서 빠집니다. 글꼴 파일을 골라 주세요)'; };
  function sendFont(name, data, keepIt, quiet) { pendingFont = { name, data, keep: keepIt }; send({ c: 'font', name, quiet: !!quiet, b64: b64(data) }); }
  function pickFont() {
    if (!live()) return tell('견본 도면입니다. 글꼴 고르기는 엔진이 연결되면 동작합니다');
    const i = el('input'); i.type = 'file'; i.accept = '.ttf,.otf,.ttc';
    i.onchange = async () => {
      const f = i.files[0]; if (!f) return;
      if (!/\.(ttf|otf|ttc)$/i.test(f.name)) return tell(f.name + ' : TTF·OTF·TTC 글꼴 파일을 골라 주세요');
      if (f.size > 40e6) return tell(f.name + ' : 글꼴 파일이 너무 큽니다 (40 MB 까지)');
      tell(f.name + ' 읽는 중…'); sendFont(f.name, new Uint8Array(await f.arrayBuffer()), true);
    };
    i.click();
  }
  function restoreFont() {
    if (fontTried || !live()) return; fontTried = true;
    idb('readonly', st => st.get('pdffont')).then(v => { if (v && v.data && !(D && D.font)) sendFont(v.name, v.data, false, true); }).catch(() => { /* 기억해 둔 글꼴 없음 */ });
  }

  /* ───── 그릴 길 만들기 (묶음마다 한 번) ───── */
  const RAD = Math.PI / 180;
  function build(d) {
    (d.b || []).forEach(b => {
      const p = new Path2D(), L = b.L, C = b.C, A = b.A;
      for (let i = 0; i + 3 < L.length; i += 4) { p.moveTo(L[i], L[i + 1]); p.lineTo(L[i + 2], L[i + 3]); }
      for (let i = 0; i + 2 < C.length; i += 3) { p.moveTo(C[i] + C[i + 2], C[i + 1]); p.arc(C[i], C[i + 1], C[i + 2], 0, 2 * Math.PI); }
      for (let i = 0; i + 4 < A.length; i += 5) {
        let a0 = A[i + 3], a1 = A[i + 4]; if (a1 <= a0) a1 += 360;
        p.moveTo(A[i] + A[i + 2] * Math.cos(a0 * RAD), A[i + 1] + A[i + 2] * Math.sin(a0 * RAD)); p.arc(A[i], A[i + 1], A[i + 2], a0 * RAD, a1 * RAD);
      }
      b.P.forEach(q => { for (let i = 1; i + 1 < q.length; i += 2) i === 1 ? p.moveTo(q[i], q[i + 1]) : p.lineTo(q[i], q[i + 1]); if (q[0]) p.closePath(); });
      b.p = p;
    });
  }
  if (SAMPLE) build(SAMPLE);

  /* ───── 보기 ───── */
  const sx = x => V.tx + x * V.s, sy = y => V.ty - y * V.s;
  const wx = x => (x - V.tx) / V.s, wy = y => (V.ty - y) / V.s;
  window.__drwPick = p => new Promise(res => pick(p, res));   // 시험용: 그 자리의 도형·치수 기록
  window.__drwTool = () => tool && { k: tool.k, cut: tool.cut || null, pv: tool.pv ? [tool.pv.w, tool.pv.h] : null };   // 시험용: 켜진 도구
  window.__drwDoc = () => D;   // 73판 시험용: 지금 도면 자료(시트·뷰·프레임)
  window.__drwSel = () => sel;   // 218판 시험용: 고른 것
  window.drwXY = p => [sx(p[0]), sy(p[1])];   // 도면 좌표 → 캔버스 화면 좌표 (시험·다른 창이 씀)
  function fitView() {
    const d = doc(); V.fit = false; if (!d || !W) return;
    let r = d.sheet && d.sheet.rect ? d.sheet.rect.slice() : d.bbox ? [d.bbox[0], d.bbox[1], d.bbox[2] - d.bbox[0], d.bbox[3] - d.bbox[1]] : [0, 0, 420, 297];
    if (d.sheet && !d.sheet.has && d.bbox) { const b = d.bbox, x0 = Math.min(r[0], b[0]), y0 = Math.min(r[1], b[1]), x1 = Math.max(r[0] + r[2], b[2]), y1 = Math.max(r[1] + r[3], b[3]); r = [x0, y0, x1 - x0, y1 - y0]; }   // 64판: 테두리 없는 빈 시트도 용지 자리를 기준으로
    if (PREF.allSheets && GH && GH.length > 1) { const x0 = Math.min(r[0], ...GH.map(s => s.r[0])), y0 = Math.min(r[1], ...GH.map(s => s.r[1])), x1 = Math.max(r[0] + r[2], ...GH.map(s => s.r[2])), y1 = Math.max(r[1] + r[3], ...GH.map(s => s.r[3])); r = [x0, y0, x1 - x0, y1 - y0]; }
    (d.frames || []).forEach(f => { const b = f.rec && f.rec._bb; if (!b) return; const x0 = Math.min(r[0], b[0]), y0 = Math.min(r[1], b[1]), x1 = Math.max(r[0] + r[2], b[2]), y1 = Math.max(r[1] + r[3], b[3]); r = [x0, y0, x1 - x0, y1 - y0]; });   // 57판: 놓은 프레임까지 보이게
    const w = Math.max(r[2], 1e-6), h = Math.max(r[3], 1e-6);
    V.s = Math.min((W - 40) / w, (H - 40) / h); V.tx = W / 2 - (r[0] + w / 2) * V.s; V.ty = H / 2 + (r[1] + h / 2) * V.s;
  }
  /* 46판: 켜져 있는 도구의 단추에 불 (스케치 작업대와 같은 모양 — .ib.on) */
  const TBTN = { trim: 'drw_trim', corner: 'drw_corner', chamfer: 'drw_chamfer', off: 'drw_offset', sym: 'drw_symmetry', xf: 'drw_translate', det: 'drw_detail_view', fill: 'drw_area_fill', cutl: 'drw_section_view', brk: 'drw_broken_view', aux: 'drw_auxiliary_view' };
  const GBTN = { point: 'drw_point', line: 'drw_line', profile: 'drw_profile', rect: 'drw_rectangle', circle: 'drw_circle', arc: 'drw_arc' };
  let LIT = '';
  function lit() {
    const n = !tool ? '' : tool.k === 'geo' ? (GBTN[tool.kind] || '') : (TBTN[tool.k] || '');
    if (n === LIT && (!n || document.querySelector('.ib.drwtool'))) return;
    document.querySelectorAll('.ib.drwtool').forEach(b => b.classList.remove('on', 'drwtool'));
    LIT = n; if (!n) return;
    const b = document.querySelector('.ib[data-n="' + n + '"]'); if (b) b.classList.add('on', 'drwtool');
  }
  const need = () => { if (typeof CCP !== 'undefined' && CCP && !(tool && tool.k === 'dim' && tool.step === 20)) ccClose(); if (!raf) raf = requestAnimationFrame(() => { raf = 0; lit(); draw(); }); };
  function tone(c) { const n = parseInt(c.slice(1), 16), l = .299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255); return l < 70 ? '#f1f5f9' : c; }
  const dash = (name, k) => { const u = name.toUpperCase(); return /HIDDEN|DASH/.test(u) ? [3 * k, 1.5 * k] : /CENTER|CHAIN/.test(u) ? [8 * k, 1.5 * k, 1.5 * k, 1.5 * k] : /PHANTOM/.test(u) ? [8 * k, 1.5 * k, 1.5 * k, 1.5 * k, 1.5 * k, 1.5 * k] : u === 'REF' ? [1 * k, 1.5 * k] : []; };
  const thick = name => { const u = name.toUpperCase(); return !/THIN/.test(u) && (u === 'OUTLINE' || /THICK|CUT/.test(u)); };   // 계산부 저장 규칙과 같게

  function drawDraft() {
    const bgm = S.wb === 'bg', d = doc();
    g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    g.fillStyle = bgm ? '#2b2b2b' : '#4a4a4a'; g.fillRect(0, 0, W, H);
    pos.hidden = false;
    /* 73판 (대표님 12/06 "시트가 있는데 빈 도면이라 뜨고 Front View 미리보기가 안 나옴"): 시트가 있거나 도구(미리보기)가 켜져 있으면 그대로 그림.
       안내 글은 시트도 도형도 없을 때만, 그때도 도구가 켜져 있으면 미리보기를 그 위에 그림 */
    const empty = !d || (!d.n && !d.sheet), busy = !!(d && tool);
    if (empty) {
      g.fillStyle = '#cbd5e1'; g.font = '14px ' + UIFONT; g.textAlign = 'center';
      if (!busy) {
        g.fillText(d ? '빈 도면입니다' : '도면 문서가 없습니다', W / 2, H / 2 - 12);
        g.font = '12px ' + UIFONT;
        g.fillText('Front View 단추로 3D 모델에서 뷰를 만들거나, 오른쪽 단추 메뉴에서 2D 파일(DXF·DWG·SVG)을 여세요', W / 2, H / 2 + 10);
      }
      g.textAlign = 'left';
      if (!busy) { g.restore(); return; }
    }
    if (!d.b) d.b = [];
    if (V.fit) fitView();
    const k = d.k || 1;
    // 선·원·호·폴리라인
    g.setTransform(DPR * V.s, 0, 0, -DPR * V.s, DPR * V.tx, DPR * V.ty);
    g.lineJoin = 'round';
    if (PREF.allSheets && GH) {   // 다른 시트: 옅게 (보기 전용)
      GH.forEach(s => { if (s.cur) return; g.fillStyle = 'rgba(255,255,255,0.04)'; g.fillRect(s.r[0], s.r[1], s.r[2] - s.r[0], s.r[3] - s.r[1]); g.lineWidth = 1 / V.s; g.strokeStyle = '#8a94a3'; if (s.p) g.stroke(s.p); g.strokeRect(s.r[0], s.r[1], s.r[2] - s.r[0], s.r[3] - s.r[1]); });
      g.save(); g.setTransform(DPR, 0, 0, DPR, 0, 0); g.fillStyle = '#cbd5e1'; g.font = '12px ' + UIFONT;
      GH.forEach(s => g.fillText(s.name + (s.cur ? '  (지금 시트)' : ''), sx(s.r[0]), sy(s.r[3]) - 6)); g.restore();
    }
    d.b.forEach(b => {
      const ly = d.layers[b.l]; if (ly && !ly.on) return;
      const fr = !!ly && ly.name === 'FRAME';
      g.globalAlpha = bgm && !fr ? .25 : 1;
      g.strokeStyle = bgm && fr ? '#ffe14a' : tone(b.c);
      g.lineWidth = (bgm && fr ? 2 : ly && thick(ly.name) ? 1.8 : 1) / V.s;
      g.setLineDash(dash(ly ? ly.name : '', k));
      g.stroke(b.p);
      if (b.D.length) { g.setLineDash([]); g.beginPath(); const r = 2 / V.s; for (let i = 0; i + 1 < b.D.length; i += 2) { g.moveTo(b.D[i] - r, b.D[i + 1]); g.lineTo(b.D[i] + r, b.D[i + 1]); g.moveTo(b.D[i], b.D[i + 1] - r); g.lineTo(b.D[i], b.D[i + 1] + r); } g.stroke(); }
    });
    g.setLineDash([]);
    // 글자 (화면 좌표로)
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    d.b.forEach(b => {
      const ly = d.layers[b.l]; if ((ly && !ly.on) || !b.T.length) return;
      const fr = !!ly && ly.name === 'FRAME';
      g.globalAlpha = bgm && !fr ? .25 : 1; g.fillStyle = bgm && fr ? '#ffe14a' : tone(b.c);
      b.T.forEach(t => {
        const px = t[2] * V.s / .72; if (px < 3) return;
        const x = sx(t[0]), y = sy(t[1]); if (x > W + 50 || y < -50 || y > H + px + 50) return;
        g.font = px + 'px ' + UIFONT;
        if (t[3]) { g.save(); g.translate(x, y); g.rotate(-t[3] * RAD); g.fillText(t[4], 0, 0); g.restore(); } else g.fillText(t[4], x, y);
      });
    });
    g.globalAlpha = 1;
    if (d.sheet && !d.sheet.has && d.sheet.rect) { const r = d.sheet.rect; g.save(); g.strokeStyle = 'rgba(203,213,225,.35)'; g.lineWidth = 1; g.setLineDash([2, 6]); g.strokeRect(sx(r[0]), sy(r[1] + r[3]), r[2] * V.s, r[3] * V.s); g.restore(); }   // 64판: 테두리 없는 시트는 용지 자리만 옅은 점선(화면 안내, 저장·인쇄 안 됨)
    overlay();
    g.restore();
  }
  function overlay() {
    snapOverlay();
    const line = (a, b) => { g.beginPath(); g.moveTo(sx(a[0]), sy(a[1])); g.lineTo(sx(b[0]), sy(b[1])); g.stroke(); };
    const dot = p => { g.fillStyle = SEL; g.fillRect(sx(p[0]) - 3, sy(p[1]) - 3, 6, 6); };
    g.strokeStyle = SEL; g.lineWidth = 2;
    (sel && sel.g ? [sel].concat(sel.more || []) : []).forEach(sel => {
      const q = sel.g;
      if (sel.fb) { const b = sel.fb, m = 2 * ((doc() || {}).k || 1); g.save(); g.setLineDash([8, 4]); g.lineWidth = 1.5; g.strokeRect(sx(b[0] - m), sy(b[3] + m), (b[2] - b[0] + 2 * m) * V.s, (b[3] - b[1] + 2 * m) * V.s); g.restore(); return; }   // 218판: 상자로 고른 프레임
      if (sel.kind === 'line') line(q.a, q.b);
      else if (sel.kind === 'circle') { g.beginPath(); g.arc(sx(q.c[0]), sy(q.c[1]), q.r * V.s, 0, 7); g.stroke(); }
      else if (sel.kind === 'arc') { let a1 = q.a1; if (a1 <= q.a0) a1 += 360; g.beginPath(); g.arc(sx(q.c[0]), sy(q.c[1]), q.r * V.s, -q.a0 * RAD, -a1 * RAD, true); g.stroke(); }
      else if (sel.kind === 'text') { const h = q.h * V.s; g.save(); g.font = h / .72 + 'px ' + UIFONT; const w = Math.max(8, g.measureText(q.text).width); g.translate(sx(q.pos[0]), sy(q.pos[1])); g.rotate(-(q.ang || 0) * RAD); g.strokeRect(-2, -h - 2, w + 4, h + 6); g.restore(); }   // 63판: 돌린 글은 네모도 돌림
      else if (sel.kind === 'point') dot(q.p);
      else if (sel.at) dot(sel.at);
    });
    if (sel && sel.gv && sel.gv.length) { const vs = (doc() && doc().views) || [], m = 4 * ((doc() || {}).k || 1); g.save(); g.setLineDash([6, 4]); g.lineWidth = 1.5; sel.gv.forEach(j => { const w = vs[j]; if (w && w.r) g.strokeRect(sx(w.r[0] - m), sy(w.r[3] + m), (w.r[2] - w.r[0] + 2 * m) * V.s, (w.r[3] - w.r[1] + 2 * m) * V.s); }); g.restore(); }   // 218판: 상자로 고른 뷰
    if (drag && drag.grp && cur) { ghost(drag.grp, [drag.dx, drag.dy]); mvLabel([drag.dx, drag.dy], cur, '', false); }
    if (drag && drag.gb) {   // 끌고 있는 치수: 놓을 자리를 점선 상자로
      const q = drag.gb, m = 1.5 * ((doc() || {}).k || 1); g.setLineDash([6, 4]); g.lineWidth = 1.5; g.strokeStyle = SEL;
      g.strokeRect(sx(q[0] - m + drag.dx), sy(q[3] + m + drag.dy), (q[2] - q[0] + 2 * m) * V.s, (q[3] - q[1] + 2 * m) * V.s); g.setLineDash([]); g.lineWidth = 2;
    }
    if (box) {   // 219판 (AutoCAD 처럼): 왼쪽 → 오른쪽 = 실선 파랑(통째로 든 것만), 오른쪽 → 왼쪽 = 점선 초록(걸치기만 해도)
      const cr = box.b[0] < box.a[0], x0 = sx(Math.min(box.a[0], box.b[0])), y0 = sy(Math.max(box.a[1], box.b[1])), w = Math.abs(box.b[0] - box.a[0]) * V.s, h = Math.abs(box.b[1] - box.a[1]) * V.s;
      g.save(); g.fillStyle = cr ? 'rgba(34,197,94,.12)' : 'rgba(59,130,246,.12)'; g.fillRect(x0, y0, w, h);
      g.strokeStyle = cr ? '#22c55e' : '#3b82f6'; g.lineWidth = 1.2; g.setLineDash(cr ? [6, 4] : []); g.strokeRect(x0, y0, w, h);
      g.font = '11px ' + UIFONT; g.fillStyle = cr ? '#86efac' : '#93c5fd'; g.fillText(cr ? '걸치면 고름' : '통째로 든 것만', x0 + 4, y0 - 4); g.restore(); g.lineWidth = 2; g.strokeStyle = SEL;
    }
    if (sel && sel.view != null) {
      const vs = doc() && doc().views || [], vw = vs[sel.view];
      if (vw) {
        const ox = drag ? drag.dx : 0, oy = drag ? drag.dy : 0, m = 4 * ((doc() || {}).k || 1), r = vw.r;
        g.setLineDash([6, 4]); g.lineWidth = 1.5;
        const box = q => g.strokeRect(sx(q[0] - m + ox), sy(q[3] + m + oy), (q[2] - q[0] + 2 * m) * V.s, (q[3] - q[1] + 2 * m) * V.s);
        box(r);
        (sel.views || []).forEach(j => { const w = vs[j]; if (w && w !== vw) { box(w.r); g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(vnm(w.name), sx(w.r[0] - m + ox), sy(w.r[3] + m + oy) - 5); } });   // 75판: Ctrl 로 더 고른 뷰들
        if (drag && (vw.kind === 0 || (sel.views || []).some(j => vs[j] && vs[j].kind === 0))) { g.lineWidth = 1; vs.forEach(w => { if (w !== vw && !w.free && (w.kind === 1 || w.kind === 2)) box(w.r); }); g.lineWidth = 1.5; }   // 정면도를 끌면 정렬된 뷰가 함께 감
        g.setLineDash([]); g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(vnm(vw.name), sx(r[0] - m + ox), sy(r[3] + m + oy) - 5);
        g.lineWidth = 2;
      }
    }
    if (tool && tool.k === 'fview' && cur && !tool.hold) tool.at = cur.slice();
    if (!tool || !(cur || ((tool.k === 'fview' || tool.hold) && tool.at))) return;
    if (tool.k === 'fview' || tool.k === 'pview') {   // 놓을 뷰의 미리보기 (점선 없이 옅은 선). Front View 는 마우스가 도면 밖이어도 마지막 자리에 보여 줌
      const pv = tool.k === 'fview' ? tool.pv : tool.cache[tool.side];
      const at = tool.k === 'fview' || tool.hold ? tool.at : cur;
      if (pv && pv.L && at) {
        let ox = at[0], oy = at[1];
        if (pv.fix) { if (pv.fix[0] === 0) ox = pv.fix[1]; else oy = pv.fix[1]; }
        g.save(); g.globalAlpha = 0.75; g.lineWidth = 1; g.strokeStyle = SEL; g.beginPath();
        const L = pv.L; for (let i = 0; i + 3 < L.length; i += 4) { g.moveTo(sx(ox + L[i]), sy(oy + L[i + 1])); g.lineTo(sx(ox + L[i + 2]), sy(oy + L[i + 3])); }
        g.stroke(); g.setLineDash([6, 4]); g.strokeRect(sx(ox - pv.w / 2), sy(oy + pv.h / 2), pv.w * V.s, pv.h * V.s); g.restore();
      }
      return;
    }
    if (tool.k === 'dim' && tool.mode === 'angle') {
      if (tool.l1) line(tool.l1.a, tool.l1.b);
      if (tool.l2) { line(tool.l2.a, tool.l2.b); dot(cur); }
      return;
    }
    g.lineWidth = 1; g.setLineDash([5, 4]);
    if (tool.k === 'poly') { g.setLineDash([5, 4]); g.lineWidth = 1; tool.pts.forEach((q, i) => { dot(q); line(q, tool.pts[i + 1] || cur); }); if (tool.pts.length > 1 && !tool.open) line(cur, tool.pts[0]); g.setLineDash([]); g.lineWidth = 2; return; }
    if (tool.k === 'brk') {   // 끊을 띠: 뷰를 가로지르는 두 줄 (가로로 벌리면 세로 띠, 세로로 벌리면 가로 띠)
      const vi = tool.v != null ? tool.v : viewAt(cur), w = vi >= 0 && doc().views[vi], r = w && w.r, m = 6;
      if (!r) return;
      g.lineWidth = 1; g.setLineDash([6, 3]);
      const V2 = c => line([c, r[1] - m], [c, r[3] + m]), H2 = c => line([r[0] - m, c], [r[2] + m, c]);
      if (!tool.p1) { V2(cur[0]); H2(cur[1]); }
      else { const vert = Math.abs(cur[0] - tool.p1[0]) >= Math.abs(cur[1] - tool.p1[1]); if (vert) { V2(tool.p1[0]); V2(cur[0]); } else { H2(tool.p1[1]); H2(cur[1]); } dot(tool.p1); }
      g.setLineDash([]); g.lineWidth = 2; return;
    }
    if (tool.k === 'cutl') {   // 단면 절단선: 수평·수직으로 맞춰 뷰를 가로지름
      g.lineWidth = 1;
      if (tool.prof) {   // 65판: 꺾인 절단선
        const P = tool.prof; g.setLineDash([10, 3, 2, 3]);
        for (let i = 0; i + 1 < P.length; i++) line(P[i], P[i + 1]);
        if (P.length && !tool.pdone && cur) line(P[P.length - 1], secSnap(tool, cur));
        g.setLineDash([]); P.forEach(dot);
        if (tool.pdone && cur) { g.setLineDash([5, 4]); line(P[0], cur); g.setLineDash([]); }
      } else if (tool.line) {
        const a = tool.line[0], b = tool.line[1], md = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ll = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const o = [-(b[1] - a[1]) / ll, (b[0] - a[0]) / ll], dd = (cur[0] - md[0]) * o[0] + (cur[1] - md[1]) * o[1], sgn = dd >= 0 ? 1 : -1, L = 12 / V.s;
        g.setLineDash([10, 3, 2, 3]); line(a, b); g.setLineDash([]);
        [a, b].forEach(e => { line([e[0] + o[0] * sgn * L, e[1] + o[1] * sgn * L], e); dot(e); });   // 보는 방향: 둔 쪽에서 절단선 쪽을 봄
        g.setLineDash([5, 4]); line(md, [md[0] + o[0] * dd, md[1] + o[1] * dd]); g.setLineDash([]);
      } else {
        const vi = tool.p1 ? tool.v : viewAt(cur), w = vi >= 0 && doc().views[vi], r = w && w.r, m = 8;
        if (r) {
          g.setLineDash([10, 3, 2, 3]);
          if (!tool.p1) { line([r[0] - m, cur[1]], [r[2] + m, cur[1]]); line([cur[0], r[1] - m], [cur[0], r[3] + m]); }
          else { const c = cutLine(tool, cur, tool.free); line(c.line[0], c.line[1]); dot(tool.p1); g.setLineDash([]); g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(fmt(c.ang) + '°', sx(cur[0]) + 12, sy(cur[1]) - 8); }
          g.setLineDash([]);
        }
      }
      g.lineWidth = 2; return;
    }
    if (tool.k === 'aux') {
      if (tool.mid) {   // 기준선(길게) + 그 선에 수직인 안내선 + 놓일 자리
        const G = auxGuide(tool, cur), L = Math.max(60, tool.len);
        g.lineWidth = 1; g.setLineDash([10, 3, 2, 3]);
        line([G.m[0] - G.e[0] * L, G.m[1] - G.e[1] * L], [G.m[0] + G.e[0] * L, G.m[1] + G.e[1] * L]);
        g.setLineDash([5, 4]); line(G.m, G.foot);
        if (!tool.snap) line(G.foot, cur);
        g.setLineDash([]); dot(G.m); dot(tool.snap ? G.foot : cur);
        const q = 6 / V.s, o = G.o, e = G.e;   // 직각 표시
        line([G.m[0] + e[0] * q, G.m[1] + e[1] * q], [G.m[0] + e[0] * q + o[0] * q, G.m[1] + e[1] * q + o[1] * q]); line([G.m[0] + o[0] * q, G.m[1] + o[1] * q], [G.m[0] + e[0] * q + o[0] * q, G.m[1] + e[1] * q + o[1] * q]);
        g.lineWidth = 2;
      }
      return;
    }
    if (tool.k === 'mdim') {
      g.setLineDash([]); tool.pts.forEach(dot);
      const P = tool.step === 2 ? tool.pts.concat([cur]) : tool.pts;
      if (tool.step >= 1 && P.length >= 2) {
        const a = P[0], b = P[P.length - 1], o = tool.step === 2 ? { vertical: tool.vertical, at: tool.at } : dimSide(a, b, cur), on = q => (o.vertical ? [o.at, q[1]] : [q[0], o.at]), ax = o.vertical ? 1 : 0;
        g.setLineDash([5, 4]); g.lineWidth = 1; P.forEach(q => line(q, on(q))); g.setLineDash([]);
        const srt = P.slice().sort((u, w) => u[ax] - w[ax]); line(on(srt[0]), on(srt[srt.length - 1]));
        g.fillStyle = SEL; g.font = '12px ' + UIFONT;
        const lab = (u, w) => { const m = on([(u[0] + w[0]) / 2, (u[1] + w[1]) / 2]); g.fillText(fmt(Math.abs(w[ax] - u[ax])), sx(m[0]) + 4, sy(m[1]) - 5); };
        if (tool.kind === 'chained') for (let q = 0; q + 1 < srt.length; q++) lab(srt[q], srt[q + 1]); else for (let q = 1; q < P.length; q++) lab(P[0], P[q]);
        g.lineWidth = 2;
      }
      return;
    }
    if (tool.k === 'dim' && tool.step === 20) {
      const t = tool, q = ccPts(t, cur); g.setLineDash([]);
      [t.A, t.B].forEach(c => { if (c && c.r > 0) { g.beginPath(); g.arc(sx(c.c[0]), sy(c.c[1]), c.r * V.s, 0, 7); g.stroke(); } });
      if (t.L) line(t.L.a, t.L.b);
      let a, b;
      if (q.kind === 'aligned') { const o = alignedOff(q.p1, q.p2, cur); a = [q.p1[0] + o.n[0] * o.off, q.p1[1] + o.n[1] * o.off]; b = [q.p2[0] + o.n[0] * o.off, q.p2[1] + o.n[1] * o.off]; }
      else { a = q.vertical ? [q.at, q.p1[1]] : [q.p1[0], q.at]; b = q.vertical ? [q.at, q.p2[1]] : [q.p2[0], q.at]; }
      dot(q.p1); dot(q.p2); g.setLineDash([5, 4]); g.lineWidth = 1; line(q.p1, a); line(q.p2, b); g.setLineDash([]); g.lineWidth = 2; line(a, b);
      g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(fmt(Math.hypot(b[0] - a[0], b[1] - a[1])) + '  (' + CCN[t.cm] + ')', (sx(a[0]) + sx(b[0])) / 2 + 6, (sy(a[1]) + sy(b[1])) / 2 - 6);
      return;
    }
    if (tool.k === 'det') {
      g.setLineDash([5, 4]); g.lineWidth = 1;
      const ring = (c, r) => { g.beginPath(); g.arc(sx(c[0]), sy(c[1]), r * V.s, 0, 7); g.stroke(); };
      if (tool.step === 1) { dot(tool.cen); ring(tool.cen, Math.hypot(cur[0] - tool.cen[0], cur[1] - tool.cen[1])); }
      if (tool.step === 2) { ring(tool.cen, tool.r); ring(cur, tool.r * tool.scale); }
      g.setLineDash([]); g.lineWidth = 2; return;
    }
    if (tool.k === 'trim') {   // 46판: 마우스 밑의 잘려 나갈 토막을 빨갛게 (누르기 전에 잘릴지 보임)
      const now = Date.now();
      if (cur && live() && !tool.busy && (!tool.asked || Math.hypot(cur[0] - tool.asked[0], cur[1] - tool.asked[1]) * V.s > 1.5) && now - (tool.t0 || 0) > 40) {
        const t = tool, id = ++seq; t.busy = true; t.t0 = now; t.asked = cur.slice();
        waiting[id] = r => { t.busy = false; if (tool !== t) return; t.cut = r.ent && /^(line|circle|arc)$/.test(r.ent.kind) ? (r.cut || []) : null; t.whole = !!(t.cut && r.cut && r.cut.length === 1 && r.cut[0].kind === r.ent.kind && JSON.stringify(r.cut[0].a || r.cut[0].r) === JSON.stringify(r.ent.g.a || r.ent.g.r) && (r.ent.kind !== 'line' || JSON.stringify(r.cut[0].b) === JSON.stringify(r.ent.g.b))); need(); };
        send({ c: 'pick', p: cur, tol: 8 / V.s, id, trim: true });
      }
      else if (cur && live() && tool.asked && Math.hypot(cur[0] - tool.asked[0], cur[1] - tool.asked[1]) * V.s > 1.5 && !tool.again) { const t = tool; t.again = setTimeout(() => { t.again = 0; if (tool === t) need(); }, 50); }
      if (tool.cut) {
        g.save(); g.setLineDash([]); g.strokeStyle = '#ff3b30'; g.lineWidth = 4; g.shadowColor = '#ff3b30'; g.shadowBlur = 8;
        tool.cut.forEach(q => {
          if (q.kind === 'line') line(q.a, q.b);
          else if (q.kind === 'circle') { g.beginPath(); g.arc(sx(q.c[0]), sy(q.c[1]), q.r * V.s, 0, 7); g.stroke(); }
          else if (q.kind === 'arc') { let a1 = q.a1; if (a1 <= q.a0) a1 += 360; g.beginPath(); g.arc(sx(q.c[0]), sy(q.c[1]), q.r * V.s, -q.a0 * RAD, -a1 * RAD, true); g.stroke(); }
        });
        g.restore();
      }
      return;
    }
    if (tool.k === 'corner' || tool.k === 'chamfer' || tool.k === 'off' || tool.k === 'sym' || tool.k === 'fill') { if (tool.at) dot(tool.at); return; }
    if (tool.k === 'geo') {
      const q = tool.pts, c = snapCur();
      g.setLineDash(LT === 'solid' || LT === 'thin' ? [] : LT === 'center' ? [10, 3, 2, 3] : LT === 'phantom' ? [10, 3, 2, 3, 2, 3] : LT === 'ref' ? [2, 4] : [6, 4]); g.lineWidth = LT === 'solid' ? 2 : 1;
      q.forEach(dot);
      if (q.length) {
        const a = q[0];
        if (tool.kind === 'line' || tool.kind === 'profile') line(a, c);
        else if (tool.kind === 'rect') g.strokeRect(sx(Math.min(a[0], c[0])), sy(Math.max(a[1], c[1])), Math.abs(c[0] - a[0]) * V.s, Math.abs(c[1] - a[1]) * V.s);
        else if (tool.kind === 'circle') { g.beginPath(); g.arc(sx(a[0]), sy(a[1]), Math.hypot(c[0] - a[0], c[1] - a[1]) * V.s, 0, 7); g.stroke(); }
        else if (tool.kind === 'arc') {
          if (q.length === 1) line(a, c);
          else { const r = Math.hypot(q[1][0] - a[0], q[1][1] - a[1]), a0 = Math.atan2(q[1][1] - a[1], q[1][0] - a[0]), a1 = Math.atan2(c[1] - a[1], c[0] - a[0]); g.beginPath(); g.arc(sx(a[0]), sy(a[1]), r * V.s, -a0, -a1, true); g.stroke(); }
        }
        g.setLineDash([]); g.fillStyle = SEL; g.font = '12px ' + UIFONT;
        const txt = tool.kind === 'rect' ? fmt(Math.abs(c[0] - a[0])) + ' × ' + fmt(Math.abs(c[1] - a[1])) : tool.kind === 'circle' ? 'Ø' + fmt(2 * Math.hypot(c[0] - a[0], c[1] - a[1])) : tool.kind === 'arc' ? 'R' + fmt(Math.hypot((q[1] || c)[0] - a[0], (q[1] || c)[1] - a[1])) : fmt(Math.hypot(c[0] - a[0], c[1] - a[1]));
        g.fillText(txt, sx(c[0]) + 10, sy(c[1]) - 8);
      }
      g.setLineDash([]); g.lineWidth = 2; return;
    }
    if (tool.k === 'note') {
      const k = (doc() || {}).k || 1, c = cur; g.setLineDash([]);
      if (tool.a) { dot(tool.a); line(tool.a, c); }
      if (tool.kind === 'balloon' && tool.a) { g.beginPath(); g.arc(sx(c[0]), sy(c[1]), 3.85 * k * V.s, 0, 7); g.stroke(); }
      else if (tool.kind === 'datum' && tool.a) g.strokeRect(sx(c[0] - 3.5 * k), sy(c[1] + 3.5 * k), 7 * k * V.s, 7 * k * V.s);
      else if (tool.kind === 'table') g.strokeRect(sx(c[0]), sy(c[1]), tool.o.cw * tool.o.cols * k * V.s, tool.o.rh * tool.o.rows * k * V.s);
      else if (!tool.a) { g.beginPath(); g.moveTo(sx(c[0]) - 8, sy(c[1])); g.lineTo(sx(c[0]) + 8, sy(c[1])); g.moveTo(sx(c[0]), sy(c[1]) - 8); g.lineTo(sx(c[0]), sy(c[1]) + 8); g.stroke(); }
      return;
    }
    if (tool.k === 'tbp') {
      const P = tool.prev; if (P && cur) { const q = tbSnap(cur); g.setLineDash([]); g.strokeStyle = SEL; g.lineWidth = 1; g.beginPath(); for (let i = 0; i + 3 < P.L.length; i += 4) { g.moveTo(sx(q[0] + P.L[i]), sy(q[1] + P.L[i + 1])); g.lineTo(sx(q[0] + P.L[i + 2]), sy(q[1] + P.L[i + 3])); } g.stroke();
        dot(q); const xy = tbXY(q); g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText('X ' + fmt(xy[0]) + '  Y ' + fmt(xy[1]) + ' mm', sx(q[0]) + 10, sy(q[1]) + 16); tbShow(xy); }
      return;
    }
    if (tool.k === 'xf') {   // 218판: 기준 점 → 마우스를 따라 고른 묶음이 미리 움직이고 ΔX·ΔY·거리·각도가 보임 (AutoCAD MOVE 처럼)
      if (tool.p1 && cur) {
        const c2 = xfLock(tool, cur), o = [c2[0] - tool.p1[0], c2[1] - tool.p1[1]];
        if (tool.gm) ghost(tool.gm, o);
        g.setLineDash([]); g.strokeStyle = SEL; g.lineWidth = 1; dot(tool.p1); line(tool.p1, c2);
        mvLabel(o, c2, tool.typed, SWSnap.ortho || tool.ortho);
      } else if (cur) { g.setLineDash([]); g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(tool.typed ? '이동량 X,Y: ' + tool.typed + '▏' : '기준 점', sx(cur[0]) + 12, sy(cur[1]) + 18); }
      g.setLineDash([]); return;
    }
    if (tool.k === 'sec') { g.setLineDash([]); g.beginPath(); g.moveTo(sx(cur[0]) - 10, sy(cur[1])); g.lineTo(sx(cur[0]) + 10, sy(cur[1])); g.moveTo(sx(cur[0]), sy(cur[1]) - 10); g.lineTo(sx(cur[0]), sy(cur[1]) + 10); g.stroke(); return; }
    if (tool.k === 'cl') { if (tool.p1) { dot(tool.p1); line(tool.p1, cur); } g.setLineDash([]); return; }
    if (tool.k === 'dim' && tool.mode === 'aligned' && tool.step === 2) {
      dot(tool.p1); dot(tool.p2); const o = alignedOff(tool.p1, tool.p2, cur), a = [tool.p1[0] + o.n[0] * o.off, tool.p1[1] + o.n[1] * o.off], b = [tool.p2[0] + o.n[0] * o.off, tool.p2[1] + o.n[1] * o.off];
      line(tool.p1, a); line(tool.p2, b); g.setLineDash([]); line(a, b);
      g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(fmt(o.len), (sx(a[0]) + sx(b[0])) / 2 + 6, (sy(a[1]) + sy(b[1])) / 2 - 6);
      return;
    }
    if (tool.k === 'dim') {
      if (tool.p1) dot(tool.p1);
      if (tool.step === 1) line(tool.p1, cur);
      if (tool.step === 2) {
        dot(tool.p2); const o = dimSide(tool.p1, tool.p2, cur);
        const a = o.vertical ? [o.at, tool.p1[1]] : [tool.p1[0], o.at], b = o.vertical ? [o.at, tool.p2[1]] : [tool.p2[0], o.at];
        line(tool.p1, a); line(tool.p2, b); g.setLineDash([]); line(a, b);
        g.fillStyle = SEL; g.font = '12px ' + UIFONT; g.fillText(fmt(o.vertical ? Math.abs(tool.p2[1] - tool.p1[1]) : Math.abs(tool.p2[0] - tool.p1[0])), (sx(a[0]) + sx(b[0])) / 2 + 6, (sy(a[1]) + sy(b[1])) / 2 - 6);
      }
      if (tool.step === 9) { g.setLineDash([]); line(tool.c, cur); }
    }
    if (tool.k === 'text') { const h = tool.h * V.s / .72; g.fillStyle = SEL; g.font = Math.max(8, h) + 'px ' + UIFONT; g.fillText(tool.s, sx(cur[0]), sy(cur[1])); }
    g.setLineDash([]);
  }
  window.drawDraft = () => (SKON && window.SWSketchHost && typeof window.draw2d === 'function' ? window.draw2d() : drawDraft());
  const fmt = v => String(Math.round(v * 10) / 10);

  /* ───── 마우스·손가락 ─────
     왼쪽 단추 = 고르기·그리기, 가운데 단추(또는 Shift+왼쪽)·한 손가락 끌기 = 이동, 휠·두 손가락 = 확대, 오른쪽 단추 = 메뉴 */
  const pos = el('div'); pos.hidden = true;
  pos.style.cssText = 'position:absolute;left:8px;bottom:8px;font:11px var(--mono);color:#e2e8f0;background:rgba(15,23,42,.6);padding:2px 7px;pointer-events:none;border-radius:2px';
  $('#view').append(pos);
  const old = { dn: cv.onpointerdown, mv: cv.onpointermove, up: cv.onpointerup, wh: cv.onwheel, cm: cv.oncontextmenu, dc: cv.ondblclick };
  const pts = new Map(); let pinch = 0, moved = 0, pan = false;
  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const zoomAt = (m, f) => { const x = wx(m[0]), y = wy(m[1]); V.s = Math.max(1e-6, Math.min(1e6, V.s * f)); V.tx = m[0] - x * V.s; V.ty = m[1] + y * V.s; };
  cv.onpointerdown = e => {
    if (!isDraft() || SKON) return old.dn && old.dn(e);
    if (!tool && PREF.allSheets && GH && e.button === 0 && !e.shiftKey) { const m0 = at(e), s0 = ghostAt([wx(m0[0]), wy(m0[1])]); if (s0) { GHfit = true; V.fit = true; send({ c: 'sheet_go', i: s0.i }); chkSrc(); return; } }
    if (e.button === 1) e.preventDefault();
    if (e.button === 2) { SW2DIn.rdown(e, cv); return; }   // V233.87: 오른쪽(맥북 두 손가락 꾹) 끌기 = 화면 이동, 안 움직이고 떼면 메뉴
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0;
    if (selLayer >= 0 && e.button === 0) { selLayer = -1; tree(); }
    pan = e.pointerType !== 'mouse' || e.button === 1 || e.shiftKey;
    drag = null;
    if (!tool && e.button === 0 && !e.shiftKey && !(e.ctrlKey || e.metaKey) && pts.size === 1 && D && live()) {   // 218판: 고른 묶음(상자로 고른 도형·뷰·프레임) 안을 잡고 끌면 통째로 옮김 (파워포인트처럼)
      const gm = grpOf();
      if (gm && gm.items.length && !(gm.items.length === 1 && !gm.vs.length && !gm.items[0].fb && (gm.items[0].layer === 'DIM' || gm.items[0].kind === 'text' || gm.items[0].rec))) {
        const m = at(e), p = [wx(m[0]), wy(m[1])], bb = grpBB(gm), pad = 6 / V.s;
        if (bb && p[0] >= bb[0] - pad && p[0] <= bb[2] + pad && p[1] >= bb[1] - pad && p[1] <= bb[3] + pad) { drag = { grp: gm, x: p[0], y: p[1], dx: 0, dy: 0 }; pan = false; }
      }
    }
    if (!drag && !tool && e.button === 0 && !e.shiftKey && pts.size === 1 && D) {   // 고른 뷰 안, 또는 아무 뷰의 테두리·이름을 잡고 끌면 그 뷰를 옮김 (CATIA 처럼)
      const m = at(e), p = [wx(m[0]), wy(m[1])];
      const ctl = e.ctrlKey || e.metaKey, va = viewAt(p), ve = viewEdgeAt(p);
      const v = va >= 0 && selViews().includes(va) ? va : ve >= 0 ? ve : (ctl && selViews().length && va >= 0 ? va : -1);   // 75판: Ctrl 이면 뷰 안 아무 곳이나 눌러 더함
      if (v >= 0) {
        const vw = doc().views[v], had0 = selViews().includes(v);
        let added = false;
        if (ctl && sel && sel.view != null) { if (!had0) { selView(v, true); added = true; } }
        else if (!had0) selView(v);
        const many = selViews().length > 1;
        drag = { v, x: p[0], y: p[1], dx: 0, dy: 0, al: many ? 0 : vw.al && !ctl ? vw.al : (vw.free ? 0 : vw.kind), free: !many && ctl, ctl, added, many0: had0 && selViews().length > 1 }; pan = false;
      }
    }
    box = null;
    if (!tool && !drag && !pan && e.button === 0 && pts.size === 1 && live() && D && S.wb !== 'bg') {
      const m = at(e), p = [wx(m[0]), wy(m[1])], pid = e.pointerId; box = { a: p, b: p, add: e.ctrlKey || e.metaKey };   // 빈 곳에서 끌면 상자로 여러 개 고름
      // 치수·주석(DIM 레이어) 위에서 누르면 끌어서 옮김: 치수는 치수선 자리만 바뀌고 값·보조선은 그대로 따라옴
      if (!(e.ctrlKey || e.metaKey)) pick(p, r => {
        // 47판: 뷰 이름표·척도 글 같은 글(TEXT 레이어)도 끌어서 옮김
        if (!pts.has(pid) || drag || !r.ent || !(r.ent.layer === 'DIM' || (r.ent.layer === 'TEXT' && r.ent.kind === 'text')) || !r.gbox) return;
        box = null; drag = { dim: r.ent.i, x: p[0], y: p[1], dx: cur ? cur[0] - p[0] : 0, dy: cur ? cur[1] - p[1] : 0, gb: r.gbox, rec: !!r.rec }; need();
      });
    }   // 빈 곳에서 끌면 상자로 여러 개 고름
    if (pts.size === 2) { box = null; const a = [...pts.values()]; pinch = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); }
  };
  cv.onpointermove = e => {
    if (!isDraft() || SKON) return old.mv && old.mv(e);
    if (SW2DIn.rmove(e, (dx, dy) => { V.tx += dx; V.ty += dy; need(); })) return;
    const m = at(e); cur = [wx(m[0]), wy(m[1])]; if (tool && tool.k === 'cutl') tool.free = !!e.ctrlKey; tbFree = !!e.ctrlKey; if (tool && tool.k === 'xf') tool.ortho = !!e.shiftKey;
    pos.textContent = 'X ' + cur[0].toFixed(2) + '  Y ' + cur[1].toFixed(2) + ' mm';
    const p = pts.get(e.pointerId);
    if (p) {
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const a = [...pts.values()], dd = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (pinch) zoomAt(m, dd / pinch); pinch = dd; need(); }
      else if (box) { box.b = cur; need(); }
      else if (drag && drag.grp) { drag.dx = cur[0] - drag.x; drag.dy = cur[1] - drag.y; if (e.shiftKey) { if (Math.abs(drag.dx) >= Math.abs(drag.dy)) drag.dy = 0; else drag.dx = 0; } need(); }
      else if (drag) { drag.dx = drag.al === 1 ? 0 : cur[0] - drag.x; drag.dy = drag.al === 2 ? 0 : cur[1] - drag.y; need(); }   // 정렬된 투영 뷰: 평면도는 세로로만, 측면도는 가로로만
      else if (pan) { V.tx += dx; V.ty += dy; need(); }
    }
    if (tool && tool.k === 'pview') pviewMove();
    if (tool && !p) hoverAt(cur);
    if (tool) need();
  };
  cv.onpointerup = cv.onpointercancel = e => {
    if (!isDraft() || SKON) return old.up && old.up(e);
    if (SW2DIn.rup(e, cv)) return;
    const had = pts.delete(e.pointerId); pinch = 0;
    const dg = drag; drag = null;
    const bx = box; box = null;
    if (bx && had && moved >= 5 && e.type === 'pointerup') { boxSelect(bx); return need(); }
    if (bx) need();
    if (dg && dg.grp) {   // 218판: 고른 묶음 끌어 옮기기
      if (had && moved >= 5 && e.type === 'pointerup' && D) moveGo({ gm: dg.grp, n: D.n }, [dg.dx, dg.dy]);
      else if (had && moved < 5 && e.button === 0 && e.type === 'pointerup') { const m = at(e); click([wx(m[0]), wy(m[1])], e.ctrlKey || e.metaKey); }
      return need();
    }
    if (dg && dg.dim != null && had && moved >= 5 && e.type === 'pointerup' && D) { sel = null; send({ c: 'redim', i: dg.dim, d: [dg.dx, dg.dy], p: cur }); return need(); }
    if (dg && dg.dim != null) { need(); if (had && moved < 5 && e.button === 0 && e.type === 'pointerup') { const m = at(e); click([wx(m[0]), wy(m[1])], e.ctrlKey || e.metaKey); } return; }
    if (dg && had && moved >= 5 && e.type === 'pointerup' && D) { const vl = selViews(); send(Object.assign({ c: 'vmove', v: dg.v, d: [dg.dx, dg.dy], n: D.n, free: !!dg.free }, vl.length > 1 ? { vs: vl } : {})); return need(); }
    if (dg && dg.v != null && had && moved < 5 && e.button === 0 && e.type === 'pointerup') {   // 75판: 뷰를 그냥 누름 — Ctrl 이면 더하기·빼기, 아니면 그 뷰 하나만
      if (dg.ctl) { if (!dg.added) selView(dg.v, true); } else if (dg.many0) selView(dg.v);
      return need();
    }
    if (dg) need();
    if (had && moved < 5 && e.button === 0 && e.type === 'pointerup') { const m = at(e); click([wx(m[0]), wy(m[1])], e.ctrlKey || e.metaKey); }
  };
  cv.onwheel = e => { if (!isDraft() || SKON) return old.wh && old.wh(e); e.preventDefault(); const w = SW2DIn.wheel(e);   // V233.87: 위아래 = 확대·축소(트랙패드는 부드럽게), 좌우 쓸기 = 좌우 이동, 집기 = 확대·축소
    if (w.px) V.tx += w.px; else zoomAt(at(e), w.f); need(); };
  cv.ondblclick = e => {
    if (!isDraft() || SKON) return old.dc && old.dc(e);
    const m = at(e), p = [wx(m[0]), wy(m[1])];
    if (S.wb === 'bg') return titleCell(p);
    if (tool || !live()) return;
    pick(p, r => {   // 두 번 누른 것: 치수 → 치수 속성, 글자 → 글 고치기, 표제란 → 그 칸 고치기
      if (r.ent && r.rec) return recEdit(r.ent.i, r.rec);
      if (r.ent && r.ent.kind === 'text' && r.ent.layer !== 'FRAME') return retextDlg(r.ent);
      if (r.ent && r.ent.layer === 'DIM') return tell('이 치수는 뷰를 만들 때 자동으로 넣은 것이라 속성 창이 없습니다. 끌어서 옮길 수는 있습니다 (값을 바꾸려면 지우고 Dimensions 로 다시 넣기)');
      if (tbCellAt(p)) titleCell(p);
    });
  };
  cv.oncontextmenu = e => {
    if (!isDraft() || SKON) return old.cm && old.cm(e);
    if (SW2DIn.eat(e)) return;
    e.preventDefault(); closeMenus();
    if (tool && tool.k === 'mdim' && tool.step === 0 && tool.pts.length >= 2) return mdimNext();
    if (tool && tool.k === 'poly' && tool.pts.length >= (tool.min || 3)) return polyDone();
    if (tool && tool.k === 'xf') return moveDlg();   // 218판: 옮기기 중 오른쪽 단추 = 값 입력 창
    if (tool) { tool = null; need(); return tell('명령을 끝냈습니다'); }
    const d = doc(), bgm = S.wb === 'bg';
    if (live() && D) {   // 뷰 위에서 오른쪽 단추: 그 뷰를 고르고 뷰 메뉴 (CATIA 처럼 정렬 풀기·속성·척도)
      const m = at(e), p = [wx(m[0]), wy(m[1])], ve = viewEdgeAt(p), vi = viewAt(p);
      if (ve >= 0 || (sel && sel.view != null && vi === sel.view) || (!sel && vi >= 0)) { const v = ve >= 0 ? ve : vi; if (!sel || sel.view !== v) selView(v); return viewMenu(v, e.clientX, e.clientY); }
    }
    popMenu(ctxItems(d), e.clientX, e.clientY);
  };
  /* 54판: 오른쪽 메뉴는 고른 것에 맞는 것만. 아무것도 안 골랐을 때만 도면 전체 메뉴(자주 쓰는 것 위주) */
  /* 58판: 맞춤 (파워포인트의 개체 맞춤처럼) — 여러 개를 고른 뒤 왼쪽·가운데·오른쪽·위·중간·아래, 가로·세로 간격 동일하게 */
  const ALIGNS = [['l', 'Align Left (왼쪽 맞춤)'], ['c', 'Align Center (가운데 맞춤 — 좌우)'], ['r', 'Align Right (오른쪽 맞춤)'], ['t', 'Align Top (위쪽 맞춤)'], ['m', 'Align Middle (중간 맞춤 — 위아래)'], ['b', 'Align Bottom (아래쪽 맞춤)'], ['dh', 'Distribute Horizontally (가로 간격 동일하게)'], ['dv', 'Distribute Vertically (세로 간격 동일하게)']];
  function alignSel(how) {
    if (!live()) return tell('견본 도면입니다. 맞춤은 엔진이 연결되면 동작합니다');
    const it = selItem(); if (!it || !(it.more && it.more.length)) return tell('맞춤 : 글·주기·표·풍선 등을 여러 개 고른 뒤 누르세요 (Ctrl + 찍기 또는 빈 곳에서 끌어 고르기)');
    send({ c: 'align', how, ids: [it.i].concat(it.more.map(e => e.i)) }); sel = null; need();
  }
  const alignMenu = () => ALIGNS.map((a, q) => (q === 6 ? [{ sep: true }] : []).concat([{ label: a[1], icon: 'drw_align_' + a[0], fn: () => alignSel(a[0]) }])).flat();
  ALIGNS.forEach(a => { ACT['drw_align_' + a[0]] = () => alignSel(a[0]); });
  window.drwAlign = alignSel;
  const paraMenu = (i, r) => ({ label: 'Paragraph (문단 맞춤·줄 간격)', children: [['', '앞 맞춤 (왼쪽)'], ['c', '가운데 맞춤'], ['r', '뒤 맞춤 (오른쪽)']].map(t => ({ label: ((r.al || '') === t[0] ? '✓ ' : '') + t[1], fn: () => { sel = null; send({ c: 'redim', i, set: { al: t[0] } }); need(); } }))
    .concat([{ sep: true }], [[1.3, '줄 간격 좁게 (1.3)'], [1.7, '줄 간격 보통 (1.7)'], [2.2, '줄 간격 넓게 (2.2)'], [3, '줄 간격 아주 넓게 (3.0)']].map(t => ({ label: ((r.lsp || 1.7) === t[0] ? '✓ ' : '') + t[1], fn: () => { sel = null; send({ c: 'redim', i, set: { lsp: t[0] } }); need(); } }))) });
  function ctxItems(d) {
    const del = { label: 'Delete (지우기)', key: 'Del', fn: delSel };
    const xfm = () => ({ label: 'Move / Copy (옮기기·돌리기·대칭·배열)', children: [{ label: 'Translate — 기준 점 찍고 끌기', key: 'M', fn: moveTool }, { label: 'Translate (값 입력·복사)...', fn: moveDlg }, { label: 'Explode (분해 · 묶음 풀기)', icon: 'drw_explode', fn: explodeSel }, { label: 'Rotate (돌리기·복사)...', fn: rotDlg }, { label: 'Scale (크기 조절)...', fn: scaleDlg }, { label: 'Symmetry (대칭 이동·복사)', fn: symTool }, { label: 'Pattern (사각·원형 배열)...', fn: patternDlg }] });
    const look = () => [{ label: 'Line Type (선 종류)', children: ltMenu() }, { label: 'Line Thickness (선 굵기)', children: widthMenu() }, { label: 'Color (색)...', fn: colorDlg }];
    if (sel && sel.view != null) return alignItem(sel.view).concat([{ label: 'Scale (뷰 축척)...', fn: viewScaleDlg }, { label: 'Copy (뷰의 선 복사 → 스케치)', key: 'Ctrl+C', fn: copySel }, { label: 'Delete View (뷰 지우기)', key: 'D', fn: delSel }]);
    if (sel && sel.i != null) {
      const r = sel.rec, many = sel.more && sel.more.length, isDim = (r && r.c === 'dim') || sel.layer === 'DIM', isText = sel.kind === 'text';
      if (many) return [{ label: 'Align (맞춤·간격)', children: alignMenu() }, { sep: true }].concat(isDim ? [{ label: 'Properties (치수 속성)...', fn: selDimProps }] : [], [{ label: 'Text Height (글 높이)...', fn: sizeDlg }, { label: 'Color (색)...', fn: colorDlg }, xfm(), { label: 'Copy (복사)', key: 'Ctrl+C', fn: copySel }, { sep: true }, del]);
      const ung = { label: 'Ungroup (묶음 풀기)', fn: () => { const it = selItem(); if (it) { sel = null; send({ c: 'ungroup', i: it.i }); need(); } } };
      if (isDim) return [{ label: 'Properties (치수 속성: 값·공차·글·화살·보조선)...', fn: selDimProps }].concat(many ? [] : dimQuick(), [{ sep: true }, { label: 'Text Height (글 높이)...', fn: sizeDlg }, { label: 'Color (색)...', fn: colorDlg }, { sep: true }, del]);
      if (r && r.c === 'sketch') return [{ label: 'Edit in Sketch (스케치로 고치기 — 구속·치수)', fn: () => ACT.drw_sketch() }, { sep: true }].concat(look(), [xfm(), ung, { label: 'Copy (복사)', key: 'Ctrl+C', fn: copySel }, { sep: true }, del]);
      if (r) return [{ label: r.c === 'tbplace' ? (r.paper ? 'Properties (프레임: 표제란 내용·용지)...' : 'Properties (자리·크기·글 높이)...') : 'Properties (값 고치기)...', fn: selDimProps }].concat(r.c === 'note' && r.kind === 'notes' ? [paraMenu(sel.i, r)] : [], many ? [] : dimQuick(), [{ sep: true }, { label: 'Color (색)...', fn: colorDlg }, xfm(), ung, { sep: true }, del]);
      if (isText) return [{ label: 'Edit Text (글 고치기)...', fn: () => retextDlg(sel) }, { label: 'Text Height (글 높이)...', fn: sizeDlg }, { label: 'Color (색)...', fn: colorDlg }, xfm(), { sep: true }, del];
      // 선·원·호·점
      return look().concat([{ label: 'Hidden / Visible (숨은선 ↔ 보이는 선)', key: 'H', fn: hidSel }, { sep: true },
        { label: 'Edit in Sketch (스케치로 고치기 — 구속·치수)', fn: () => ACT.drw_sketch() }, { label: 'Trim (이 선 잘라 내기)', fn: trimTool }, xfm(),
        { label: 'Copy (복사 → 스케치에 붙여넣기)', key: 'Ctrl+C', fn: copySel }, { sep: true }, del]);
    }
    return [
      { label: 'Fit All In (전체 맞춤)', key: 'F', fn: () => { V.fit = true; need(); } },
      { label: 'Update (원본 3D 에 맞춰 갱신)', key: 'Ctrl+U', icon: 'drw_update', fn: updateNow },
      { sep: true },
      { label: 'Views (뷰)', icon: 'drw_front_view', children: [{ label: 'Front View (3D 면을 골라 정면도)', fn: frontView }, { label: 'Projection View (정렬된 이웃 뷰)', fn: projView }, { label: 'View Creation Wizard (정면·평면·측면·등각 한 번에)...', fn: viewsDlg }, { sep: true },
        { label: 'Section View (단면도: 절단선 긋기)', fn: sectionTool }, { label: 'Isometric Section View (등각 단면도)', fn: () => isoSection() }, { label: 'Detail View (상세도)', fn: detailDlg }, { label: 'Breakout View (부분 단면)...', fn: breakoutDlg }, { label: 'Auxiliary View (보조 투상도)', fn: auxTool }, { label: 'Broken View (파단도)', fn: brokenTool }, { label: 'Exploded View (분해도)...', fn: explodeDlg }] },
      { label: 'Dimensions (치수)', icon: 'drw_dimension', children: dimMenu() },
      { label: 'Sketch (그리기 — 스케치 도구)', fn: () => sketchOn({ all: true }) },
      { label: 'Annotations (글·풍선·데이텀·표)', children: noteMenu() },
      { label: 'Area Fill (영역 빗금)...', fn: fillDlg },
      { sep: true },
      { label: 'Title Block (표제란 놓기)', fn: tbTool },
      { label: 'Frame and Title Block (용지·틀·표제란 칸)...', fn: frameDlg },
      { label: 'New Sheet (새 시트)...', fn: () => newSheetDlg() },
      { label: 'Layers (레이어)', children: d && d.layers.length ? [{ label: '모두 보이기', fn: () => allLayers(true) }, { sep: true }].concat(d.layers.map((l, i) => (l.n ? { label: (l.on ? '✓ ' : '　 ') + l.name + '  (' + l.n + ')', fn: () => toggleLayer(i) } : null)).filter(Boolean)) : [{ label: '레이어 없음', dis: true, keepDim: true }] },
      { label: 'File / Options (파일·설정)', children: [{ label: 'Open drawing (Drawing_SW·DXF·DWG·SVG)...', fn: () => importFile(false) }, { label: 'Import into this drawing...', fn: () => importFile(true) }, { label: '2D Save (DXF·SVG·PDF)...', fn: saveAs }, { label: 'Print (PDF)...', fn: printDlg }, { sep: true },
        { label: (PREF.autoUpd === false ? '　 ' : '✓ ') + 'Automatic Update (자동 갱신)', fn: () => { keep({ autoUpd: PREF.autoUpd === false }); tell('자동 갱신 ' + (PREF.autoUpd === false ? '끔 — Update 를 눌러야 갱신' : '켬')); } },
        { label: (PREF.allSheets ? '✓ ' : '') + 'All Sheets Side by Side (시트 나란히 보기)', fn: () => allSheetsToggle() }, { label: 'Text / Dimension Size (글·치수 크기)...', fn: sizeDlg }] },
    ];
  }
  $('#view').addEventListener('dragover', e => { if (isDraft()) e.preventDefault(); });
  $('#view').addEventListener('drop', e => { if (!isDraft()) return; e.preventDefault(); openFile(e.dataTransfer.files[0], !!(D && D.n)); });

  /* ───── 복사 (Ctrl+C): 고른 선을 스케치로 붙일 수 있게 window.SWClip = {sw2d:1, from:'draft', ents:[L·C·A·P]} (mm, 각도는 라디안) ───── */
  function clipOf(list) {
    const ents = [], R = Math.PI / 180;
    for (const e of list) {
      const q = e.g || {};
      if (e.kind === 'line') ents.push({ t: 'L', a: q.a, b: q.b });
      else if (e.kind === 'circle') ents.push({ t: 'C', c: q.c, r: q.r });
      else if (e.kind === 'arc') { let a0 = q.a0 * R, a1 = q.a1 * R; if (a1 <= a0) a1 += 2 * Math.PI; ents.push({ t: 'A', c: q.c, r: q.r, a0, a1 }); }
      else if (e.kind === 'point') ents.push({ t: 'P', p: q.p });
      else if (e.kind === 'polyline' && q.pts) { const p = q.pts; for (let i = 0; i + 1 < p.length; i++) ents.push({ t: 'L', a: p[i], b: p[i + 1] }); if (q.closed && p.length > 2) ents.push({ t: 'L', a: p[p.length - 1], b: p[0] }); }
    }
    return ents;
  }
  function putClip(list, what) {
    const ents = clipOf(list);
    if (!ents.length) return tell('복사: 선·원·호·점이 없습니다 (글자는 스케치로 옮기지 않음)');
    const txt = JSON.stringify({ sw2d: 1, from: 'draft', ents });
    window.SWClip = { sw2d: 1, from: 'draft', ents, txt };
    try { navigator.clipboard && navigator.clipboard.writeText(txt).catch(() => {}); } catch (_) { /* 시스템 클립보드는 안 돼도 안쪽 복사본으로 붙음 */ }
    tell('복사했습니다: ' + what + ' → 요소 ' + ents.length + '개 (스케치에서 Ctrl+V)');
  }
  function copySel() {
    if (sel && sel.rec && sel.rec.c === 'note' && (sel.rec.kind === 'notes' || sel.rec.kind === 'table')) return noteCopy(sel.rec);
    if (!sel || !live()) return tell('복사: 먼저 선이나 뷰를 고르세요');
    if (sel.view != null) {   // 뷰를 골랐으면 뷰 안의 선을 모두
      const vw = (doc().views || [])[sel.view]; if (!vw) return;
      const id = ++seq; waiting[id] = r => putClip((r.ents || []).filter(e => !/^(DIM|TEXT|FRAME)/.test(e.layer || '')), vnm(vw.name));   // 치수·글자·틀은 빼고 형상 선만
      return send({ c: 'box', lo: [vw.r[0] - 2, vw.r[1] - 2], hi: [vw.r[2] + 2, vw.r[3] + 2], id });
    }
    putClip([sel].concat(sel.more || []), '도형 ' + count() + '개');
  }
  window.drwCopy = copySel;

  /* ───── 찍기: 고르기와 도구 ───── */
  function pick(p, f, hover) {   // 219판: 켠 스냅 종류만(os), 스냅이 없으면 격자(F9), 도구 중에 찍은 도형은 색을 바꿔 남김(PK)
    if (!live()) { f({ p, ent: null, snap: null }); return; }
    const id = ++seq;
    waiting[id] = r => {
      if (r && !r.snap && SWSnap.grid && tool) { const st = gridStep(); r.snap = [Math.round(p[0] / st) * st, Math.round(p[1] / st) * st]; r.sk = 'grid'; }
      if (!hover && tool && r && r.ent) { PK.push(r.ent); if (PK.length > 8) PK.shift(); }
      f(r);
    };
    send({ c: 'pick', p, tol: 8 / V.s, id, os: SWSnap.osParam() });
  }
  const gridStep = () => [0.1, 0.5, 1, 5, 10, 50, 100].find(st => st * V.s >= 8) || 100;
  /* 219판: 도구를 쥐고 마우스를 움직이면 찍힐 점·도형을 미리 보여 줌 (한 번에 하나만 물음) */
  let HOV = null, hovBusy = false, hovNext = null, PK = [];
  const NOHOV = { tbp: 1, fview: 1, pview: 1, sec: 1 };
  window.__drwHov = () => HOV; window.__drwPick = q => new Promise(ok => pick(q, ok, true));   // 219판 시험용
  /* 219판 (대표님 12/10): 아래 '글 높이' 단추 안에 고른 글·치수의 글 높이(mm)를 보임 */
  function thBadge() {
    const it = isDraft() && !SKON ? selItem() : null, k = (doc() || {}).k || 1;
    const h = it ? (it.th || (it.kind === 'text' && it.g && it.g.h) || 0) : 0;
    const txt = h > 0 ? fmt(Math.round(h / k * 10) / 10) : '';
    document.querySelectorAll('.ib[data-n="gp_text"]').forEach(b => {
      let s = b.querySelector('.thv');
      if (!txt) { if (s) { s.remove(); b.title = (b.title || '').replace(/ — 고른 것 .*$/, ''); } b.removeAttribute('data-th'); return; }
      if (!s) { if (getComputedStyle(b).position === 'static') b.style.position = 'relative'; s = document.createElement('span'); s.className = 'thv'; s.style.cssText = 'position:absolute;right:1px;bottom:0;font:700 10px/12px Ubuntu,sans-serif;color:#0f172a;background:#fde68a;border-radius:3px;padding:0 2px;pointer-events:none;z-index:2'; b.append(s); }
      if (s.textContent !== txt) s.textContent = txt;
      b.dataset.th = txt; b.title = (b.title || '').replace(/ — 고른 것 .*$/, '') + ' — 고른 것 ' + txt + ' mm';
    });
  }
  setInterval(() => { try { thBadge(); } catch (_) { /* 화면이 아직 없음 */ } }, 300);
  function hoverAt(p) {
    if (!tool || NOHOV[tool.k] || !live() || !D) { if (HOV) { HOV = null; need(); } return; }
    if (hovBusy) { hovNext = p; return; }
    hovBusy = true;
    pick(p, r => { hovBusy = false; HOV = r && (r.ent || r.snap) ? r : null; need(); if (hovNext) { const q = hovNext; hovNext = null; hoverAt(q); } }, true);
  }
  function entPath(e) {   // 고른·잡힐 도형을 굵게 다시 그림
    const q = e.g || {};
    g.beginPath();
    if (e.kind === 'line') { g.moveTo(sx(q.a[0]), sy(q.a[1])); g.lineTo(sx(q.b[0]), sy(q.b[1])); }
    else if (e.kind === 'circle') g.arc(sx(q.c[0]), sy(q.c[1]), q.r * V.s, 0, 7);
    else if (e.kind === 'arc') { let a1 = q.a1; if (a1 <= q.a0) a1 += 360; g.arc(sx(q.c[0]), sy(q.c[1]), q.r * V.s, -q.a0 * RAD, -a1 * RAD, true); }
    else if (e.kind === 'polyline') { (q.pts || []).forEach((p, j) => j ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1]))); if (q.closed && q.pts && q.pts.length) g.closePath(); }
    else if (e.kind === 'text') { const h = q.h * V.s; g.save(); g.translate(sx(q.pos[0]), sy(q.pos[1])); g.rotate(-(q.ang || 0) * RAD); g.rect(-2, -h - 2, Math.max(8, String(q.text).length * h * .8) + 4, h + 6); g.restore(); }
    g.stroke();
  }
  function snapOverlay() {
    if (!tool) { PK = []; HOV = null; return; }
    g.save(); g.setLineDash([]); g.lineCap = 'round';
    g.strokeStyle = 'rgba(232,121,249,.9)'; g.lineWidth = 3; PK.forEach(entPath);   // 이미 찍은 도형 = 분홍
    if (HOV && HOV.ent) { g.strokeStyle = 'rgba(56,189,248,.95)'; g.lineWidth = 3; entPath(HOV.ent); }   // 잡힐 도형 = 하늘색
    if (HOV && HOV.snap) SWSnap.mark(g, sx(HOV.snap[0]), sy(HOV.snap[1]), HOV.sk === 'grid' ? 'nod' : HOV.sk || 'end', HOV.sk === 'grid' ? '격자' : '');
    g.restore();
  }
  const KIND = { line: '선', circle: '원', arc: '호', polyline: '폴리라인', text: '글자', point: '점' };
  function describe(e) {
    const q = e.g || {}, k = KIND[e.kind] || e.kind;
    const more = e.kind === 'line' ? '길이 ' + fmt(q.len) + ' mm' : e.kind === 'circle' ? 'Ø' + fmt(2 * q.r) : e.kind === 'arc' ? 'R' + fmt(q.r) : e.kind === 'text' ? '"' + q.text + '"' : e.kind === 'polyline' ? '점 ' + q.n + '개' : '';
    return k + ' · 레이어 ' + e.layer + (more ? ' · ' + more : '');
  }
  const SELHINT = '  (끌기 또는 M = 옮기기, Delete = 지우기, 오른쪽 단추 = 선 종류·색·돌리기·크기)';
  const count = () => 1 + (sel.more || []).length;
  function boxSelect(bx) {   // 218판: 상자 안에 통째로 든 뷰는 뷰째로, 프레임(테두리+표제란)은 프레임째로
    const id = ++seq; waiting[id] = r => {
      let list = (r.ents || []).concat((r.frames || []).map(f => Object.assign({}, f.ent, { fb: f.bb, fname: f.name })));
      let vv = (r.views || []).slice();
      const hadView = sel && sel.view != null;
      if (bx.add && sel && sel.i != null) { const have = [sel].concat(sel.more || []); list = have.concat(list.filter(e => !have.some(h => h.i === e.i))); const hv = sel.gv || []; vv = hv.concat(vv.filter(j => !hv.includes(j))); }
      else if (bx.add && hadView) { const hv = selViews(); vv = hv.concat(vv.filter(j => !hv.includes(j))); }
      if (!list.length && vv.length) { sel = { view: vv[0], views: vv }; tool = null; tree(); need(); return tell('뷰 ' + vv.length + '개를 골랐습니다 (끌면 함께 옮김 · M = 기준 점 찍고 옮기기)'); }
      sel = list.length ? Object.assign({ at: null, grp: 0 }, list[0], { more: list.slice(1), gv: vv }) : null;
      if (hadView || vv.length) tree();
      need(); tell(sel ? grpSay() + SELHINT : bx.b[0] < bx.a[0] ? '상자에 걸친 것이 없습니다' : '상자 안에 통째로 든 것이 없습니다 (왼쪽→오른쪽 상자는 통째로 든 것만, 오른쪽→왼쪽은 걸치기만 해도 고름)');
    };
    send({ c: 'box', lo: bx.a, hi: bx.b, id, cross: bx.b[0] < bx.a[0] });
  }
  function grpSay() {
    const it = [sel].concat(sel.more || []), fr = it.filter(e => e.fb).length, nv = (sel.gv || []).length, ne = it.length - fr;
    return [ne ? '도형 ' + ne + '개' : '', nv ? '뷰 ' + nv + '개' : '', fr ? '프레임 ' + fr + '개' : ''].filter(Boolean).join(' · ') + '를 골랐습니다';
  }
  function click(p, add) {
    selSheet = -1;
    if (!tool && add && sel && sel.view != null) { const vi = viewAt(p); if (vi >= 0) return selView(vi, true); }   // 75판: 뷰 여러 개
    if (!tool && add && sel && sel.i != null) return pick(p, r => {   // Ctrl + 찍기: 더하거나 뺌
      if (!r.ent || !sel || sel.i == null) return;
      const more = sel.more || [], j = more.findIndex(e => e.i === r.ent.i);
      if (r.ent.i === sel.i) { if (!more.length) sel = null; else sel = Object.assign({ at: null, grp: 0 }, more[0], { more: more.slice(1) }); }
      else if (j >= 0) more.splice(j, 1);
      else { more.push(r.ent); sel.more = more; }
      need(); tell(sel ? '도형 ' + count() + '개를 골랐습니다' + SELHINT : '고른 것 없음');
    });
    if (!tool) return pick(p, r => {
      const hadView = sel && sel.view != null;
      if (sel && sel.rec && sel.rec.c === 'dim' && r.ent && r.ent.kind === 'polyline' && r.rec && JSON.stringify(r.rec._bb) === JSON.stringify(sel.rec._bb)) return dimFlip(r.ent.i, r.rec);   // 고른 치수의 화살을 한 번 더 찍으면 뒤집음
      sel = r.ent ? Object.assign({ at: r.snap || r.p, grp: r.grp || 0, rec: r.rec || null, th: r.th || null }, r.ent) : null;
      if (hadView) tree();
      if (!sel && live()) { const vi = viewAt(p); if (vi >= 0) return selView(vi); }
      need(); tell(sel ? describe(sel) + (sel.grp > 1 ? ' · 묶음 ' + sel.grp + '개 (함께 옮기고 지움)' : '') + '  (H = 숨은선 ↔ 보이는 선, M = 옮기기, Delete = 지우기, Ctrl + 찍기·끌기 = 여러 개 고르기, 오른쪽 단추 = 선 종류·돌리기·크기)' : live() ? '고른 것 없음' : '견본 도면입니다. 고르기는 엔진이 연결되면 동작합니다');
    });
    if (tool.k === 'trim') return pick(p, r => {
      if (!tool || tool.k !== 'trim') return;
      if (!r.ent || !/^(line|circle|arc)$/.test(r.ent.kind)) return tell('Trim : 잘라 낼 선·원·호의 토막을 찍으세요');
      tool.cut = null; tool.asked = null; send({ c: 'trim', i: r.ent.i, n: r.n, p: r.p || p }); need();
    });
    if (tool.k === 'fill') return pick(p, r => {
      if (!tool || tool.k !== 'fill') return;
      const o = { c: 'fill', p: r.p || p, n: r.n, ang: tool.ang, gap: tool.gap }; if (r.ent) o.i = r.ent.i;
      send(o); need();
    });
    if (tool.k === 'chamfer') return pick(p, r => {
      const t = tool; if (!t || t.k !== 'chamfer') return;
      if (!r.ent || r.ent.kind !== 'line') return tell('Chamfer : 곧은 선을 찍으세요');
      if (t.i1 == null) { t.i1 = r.ent.i; t.p1 = r.p || p; t.at = t.p1; tell('Chamfer : 둘째 선을 남길 쪽에서 찍으세요'); return need(); }
      if (r.ent.i === t.i1) return tell('Chamfer : 다른 선을 찍으세요');
      send({ c: 'chamfer', i1: t.i1, i2: r.ent.i, n: r.n, d1: t.d1, d2: t.d2, p1: t.p1, p2: r.p || p }); t.i1 = null; t.at = null; need();
    });
    if (tool.k === 'corner') return pick(p, r => {
      const t = tool; if (!t || t.k !== 'corner') return;
      if (!r.ent || r.ent.kind !== 'line') return tell('Corner : 곧은 선을 찍으세요');
      if (t.i1 == null) { t.i1 = r.ent.i; t.p1 = r.p || p; t.at = t.p1; tell('Corner : 둘째 선을 남길 쪽에서 찍으세요'); return need(); }
      if (r.ent.i === t.i1) return tell('Corner : 다른 선을 찍으세요');
      send({ c: 'corner', i1: t.i1, i2: r.ent.i, n: r.n, r: t.r, p1: t.p1, p2: r.p || p }); t.i1 = null; t.at = null; need();
    });
    if (tool.k === 'off') {
      const t = tool;
      if (t.i != null) { send({ c: 'offset', i: t.i, n: t.n, d: t.d, side: p }); t.i = null; t.at = null; return need(); }
      return pick(p, r => {
        if (tool !== t) return;
        if (!r.ent || !/^(line|circle|arc)$/.test(r.ent.kind)) return tell('Offset : 띄울 선·원·호를 찍으세요');
        t.i = r.ent.i; t.n = r.n; t.at = r.p || p; tell('Offset : 띄울 쪽을 찍으세요'); need();
      });
    }
    if (tool.k === 'sym') return pick(p, r => {
      const t = tool; if (!t || t.k !== 'sym') return;
      if (!r.ent || r.ent.kind !== 'line') return tell('Symmetry : 대칭 축이 될 곧은 선을 찍으세요');
      tool = null; symAsk(t, r.ent.g.a, r.ent.g.b); need();
    });
    if (tool.k === 'atp') return pick(p, r => {
      const t = tool; if (!t || t.k !== 'atp') return;
      tool = null; send(Object.assign({}, t.msg, { at: r.snap || p }, t.ids)); sel = null; need();
    });
    if (tool.k === 'poly') { tool.pts.push(p); tell((tool.label || 'Breakout View') + ' : 점 ' + tool.pts.length + '개' + (tool.pts.length >= (tool.min || 3) ? ' (Enter 나 오른쪽 단추 = 점 찍기 끝)' : '. 다음 점을 찍으세요')); return need(); }
    if (tool.k === 'brk') {
      const t = tool;
      if (!t.p1) {
        if (t.v == null) { t.v = viewAt(p); if (t.v < 0) { t.v = null; return tell('Broken View : 끊을 뷰 안을 찍으세요'); } }
        t.p1 = p; tell('Broken View : 잘라 낼 띠의 반대쪽 끝을 찍으세요 (가로로 벌리면 세로 띠, 세로로 벌리면 가로 띠)'); return need();
      }
      const vert = Math.abs(p[0] - t.p1[0]) >= Math.abs(p[1] - t.p1[1]);
      tool = null; send({ c: 'broken', v: t.v, vertical: vert, from: vert ? t.p1[0] : t.p1[1], to: vert ? p[0] : p[1], n: D.n }); return need();
    }
    if (tool.k === 'cutl') {
      const t = tool;
      if (t.prof) {
        if (t.pdone) { tool = null; closeFV(); tell('단면도를 만드는 중…'); send({ c: 'section', prof: t.prof, p, hatch: t.hatch !== false }); return need(); }
        if (!t.prof.length) { if (viewAt(p) < 0) return tell('Section View : 자를 뷰 안이나 바로 옆을 찍으세요 (절단선의 첫 점)'); t.prof.push(p); return need(); }
        const q = secSnap(t, p), a = t.prof[t.prof.length - 1];
        if (Math.hypot(q[0] - a[0], q[1] - a[1]) * V.s < 6) return secProfEnd();
        t.prof.push(q); tell('Section View : 점 ' + t.prof.length + '개. 계속 찍거나, 같은 점을 다시 찍기·Enter 로 끝냅니다'); return need();
      }
      if (t.line) { tool = null; closeFV(); tell('단면도를 만드는 중…'); send({ c: 'section', line: t.line, p, hatch: t.hatch !== false }); return need(); }
      if (!t.p1) { const vi = viewAt(p); if (vi < 0) return tell('Section View : 자를 뷰 안을 찍으세요 (절단선이 지날 자리)'); t.v = vi; t.p1 = p; tell('Section View : 절단선의 방향을 찍으세요 (수평·수직·45° 로 맞춰짐, Ctrl = 자유 각도, 창에 각도를 적어도 됨)'); return need(); }
      t.line = cutLine(t, p, t.free).line;
      tell('Section View : 단면도를 둘 자리를 찍으세요. 둔 쪽에서 본 단면이 되고, 절단선에 수직인 방향으로 맞춰집니다'); return need();
    }
    if (tool.k === 'aux') {
      const t = tool;
      if (t.i != null) { const G = auxGuide(t, p); tool = null; closeFV(); tell('보조 투상도를 만드는 중…'); send({ c: 'aux', i: t.i, n: t.n, p: t.snap ? G.foot : p, ang: t.ang, snap: t.snap }); return need(); }
      return pick(p, r => {
        if (tool !== t) return;
        if (!r.ent || r.ent.kind !== 'line') return tell('Auxiliary View : 뷰 안의 곧은 선(기울어진 모서리)을 찍으세요');
        const A = r.ent.g.a, B = r.ent.g.b;
        t.i = r.ent.i; t.n = r.n; t.at = r.p || p; t.mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; t.len = Math.hypot(B[0] - A[0], B[1] - A[1]); t.snap = true;
        let a0 = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI; a0 = ((a0 % 180) + 180) % 180; t.ang = Math.round(a0 * 1000) / 1000;
        auxPane(t); tell('Auxiliary View : 안내선(기준선에 수직)을 따라 보조 투상도를 둘 자리를 찍으세요. 각도는 창에서 고칠 수 있습니다'); need();
      });
    }
    if (tool.k === 'det') {
      const t = tool;
      if (t.step === 0) { t.cen = p; t.step = 1; tell('Detail View : 범위(원)의 가장자리를 찍으세요. 원 크기가 상세도 크기입니다'); return need(); }
      if (t.step === 1) { const r = Math.hypot(p[0] - t.cen[0], p[1] - t.cen[1]); if (r < 1e-6) return tell('Detail View : 중심과 다른 자리를 찍으세요'); t.r = r; t.step = 2; tell('Detail View : 상세도를 둘 자리를 찍으세요 (배율은 창에서 고칠 수 있습니다)'); return need(); }
      tool = null; closeFV(); send({ c: 'detail', cen: t.cen, r: t.r, scale: t.real, p, n: D.n }); return need();
    }
    if (tool.k === 'mdim') {
      const t = tool;
      // 54판: 두 점 → 치수선 자리 → 그 뒤로는 점을 찍는 대로 같은 줄에 이어짐 (Esc·오른쪽 단추 = 끝)
      if (t.step === 1) { const a = t.pts[0], b = t.pts[t.pts.length - 1], o = dimSide(a, b, p); t.vertical = o.vertical; t.at = o.at; t.step = 2; send({ c: 'dim', kind: t.kind, pts: t.pts, vertical: o.vertical, at: o.at }); tell(MDIM[t.kind] + ' : 넣었습니다. 다음 점을 찍으면 같은 줄에 이어집니다 (Esc 나 오른쪽 단추 = 끝)'); return need(); }
      return pick(p, r => {
        if (tool !== t) return;
        if (!r.snap) return tell(MDIM[t.kind] + ' : 끝점·중점·중심 가까이를 찍으세요');
        if (t.pts.some(q => Math.hypot(q[0] - r.snap[0], q[1] - r.snap[1]) < 1e-9)) return tell(MDIM[t.kind] + ' : 이미 찍은 점입니다');
        t.pts.push(r.snap);
        if (t.step === 2) { send({ c: 'dim', kind: t.kind, pts: t.pts, vertical: t.vertical, at: t.at, ext: true }); tell(MDIM[t.kind] + ' : 점 ' + t.pts.length + '개. 계속 찍으면 이어집니다 (Esc 나 오른쪽 단추 = 끝)'); return need(); }
        if (t.pts.length >= 2) { t.step = 1; tell(MDIM[t.kind] + ' : 치수선을 둘 자리를 찍으세요 (옆이면 세로 치수, 위아래면 가로 치수). 그 뒤 점을 더 찍으면 이어집니다'); }
        else tell(MDIM[t.kind] + ' : 둘째 점을 찍으세요');
        need();
      });
    }
    if (tool.k === 'geo') return pick(p, r => {
      if (!tool || tool.k !== 'geo') return;
      const q = r.snap || p, t = tool, need2 = t.kind === 'arc' ? 3 : t.kind === 'point' ? 1 : 2;
      if (t.pts.length && Math.hypot(q[0] - t.pts[t.pts.length - 1][0], q[1] - t.pts[t.pts.length - 1][1]) < 1e-9) return tell('앞 점과 다른 자리를 찍으세요');
      if (t.kind === 'rect' && t.pts.length && (Math.abs(q[0] - t.pts[0][0]) < 1e-9 || Math.abs(q[1] - t.pts[0][1]) < 1e-9)) return tell('Rectangle : 맞은편 귀는 가로·세로가 모두 달라야 합니다');
      t.pts.push(q);
      if (t.pts.length < need2) { tell(GEO[t.kind][2][t.pts.length]); return need(); }
      send({ c: 'geo', kind: t.kind === 'profile' ? 'line' : t.kind, pts: t.pts, lt: LT, join: t.kind === 'profile' && t.seg > 0 }); t.seg = (t.seg || 0) + 1;
      t.pts = t.kind === 'profile' ? [q] : [];   // 같은 도구로 이어서 그림 (Esc 나 오른쪽 단추로 끝)
      need();
    });
    if (tool.k === 'fview') { if (!tool.pv) return tell('Front View : 미리보기를 만드는 중입니다'); tool.at = p.slice(); tool.hold = true; need(); return tell('Front View : 자리를 잡았습니다. 방향(▲▼◀▶·⟳⟲)을 맞춘 뒤 OK 를 누르세요 (다시 누르면 자리 옮김, Esc = 그만)'); }
    if (tool.k === 'pview') { const t = tool; t.hold = false; pviewMove(); if (!t.side) return; t.at = p.slice(); t.hold = true; pvPane(); need(); return tell('Projection View : 자리를 잡았습니다. OK 를 누르면 만듭니다 (다른 쪽을 누르면 다시 고름, Esc = 그만)'); }
    if (tool.k === 'note') {
      const t = tool;
      if (t.kind === 'table' || t.kind === 'notes') { tool = null; send(Object.assign({ c: 'note', kind: t.kind, p }, t.o)); return need(); }
      if (t.kind === 'rough') return pick(p, r => { if (tool !== t) return; tool = null; send(Object.assign({ c: 'note', kind: 'rough', p: r.snap || p, s: t.s }, t.o || {})); need(); });
      if (!t.a) return pick(p, r => { if (tool !== t) return; t.a = r.snap || p; tell(NOTE[t.kind][1]); need(); });
      if (Math.hypot(p[0] - t.a[0], p[1] - t.a[1]) < 1e-9) return tell('다른 자리를 찍으세요');
      tool = null; send(Object.assign({ c: 'note', kind: t.kind, a: t.a, p, s: t.s }, t.o || {}));
      if (t.kind === 'balloon') { const n = parseInt(t.s, 10); if (isFinite(n)) AUTO.balloon = n + 1; }
      if (t.kind === 'datum' && /^[A-Z]$/.test(t.s)) AUTO.datum = String.fromCharCode(Math.min(90, t.s.charCodeAt(0) + 1));
      return need();
    }
    if (tool.k === 'xf') return pick(p, r => {
      const t = tool; if (!t || t.k !== 'xf') return;
      let q = r.snap || p;
      if (!t.p1) { t.p1 = q; t.typed = ''; tell('Translate : 옮겨 갈 점을 찍으세요' + (t.lock === 'h' ? ' (수평으로만 움직임)' : t.lock === 'v' ? ' (수직으로만 움직임)' : ' (끝점·중심에 맞춤 · 숫자 + Enter = 마우스 방향으로 그 거리 · "x,y" Enter · Shift 누르고/F8 = 수평·수직만)')); return need(); }
      q = xfLock(t, q);
      if (Math.hypot(q[0] - t.p1[0], q[1] - t.p1[1]) < 1e-9) return tell('Translate : 다른 자리를 찍으세요');
      moveGo(t, [q[0] - t.p1[0], q[1] - t.p1[1]]);
    });
    if (tool.k === 'tbp') { if (!tool.prev) return tell('Title Block : 미리보기를 기다리는 중입니다'); return tbPut(tbSnap(p)); }
    if (tool.k === 'text') { const t = tool; tool = null; send({ c: 'text', p, s: t.s, h: t.h, ang: t.ang }); return need(); }
    if (tool.k === 'sec') { const t = tool; tool = null; tell('단면도를 만드는 중…'); send(Object.assign({ c: 'section', p }, t.o)); return need(); }
    if (tool.k === 'cl') return pick(p, r => {
      if (!tool) return;
      const e = r.round ? { kind: r.round.kind, g: r.round } : r.ent;
      if (tool.step === 0 && e && (e.kind === 'circle' || e.kind === 'arc')) { tool = null; send({ c: 'cline', cen: e.g.c, r: e.g.r }); }
      else if (!r.snap) tell('중심선: 원·호를 찍거나, 끝점·중점 가까이를 찍으세요');
      else if (tool.step === 0) { tool.p1 = r.snap; tool.step = 1; tell('중심선: 둘째 점을 찍으세요'); }
      else { const t = tool; tool = null; send({ c: 'cline', p1: t.p1, p2: r.snap }); }
      need();
    });
    if (tool.k === 'thread_dress') return pick(p, r => {
      if (!tool || tool.k !== 'thread_dress') return;
      const e = r.round ? { kind: r.round.kind, g: r.round } : r.ent;
      if (!e || (e.kind !== 'circle' && e.kind !== 'arc')) return tell('나사산 표시(Thread): 나사산을 표시할 원이나 구멍을 찍으세요');
      const internal = tool.internal; tool = null;
      send({ c: 'thread_dress', cen: e.g.c, r: e.g.r, internal }); need();
    });
    if (tool.k === 'chamfer_dim') return pick(p, r => {
      if (!tool || tool.k !== 'chamfer_dim') return;
      if (!r.ent || r.ent.kind !== 'line') return tell('모따기 치수: 경사진 모따기 직선을 찍으세요');
      const a = r.ent.g.a, b = r.ent.g.b, dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
      const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
      const k = (doc() || {}).k || 1;
      const cval = Math.abs(dx - dy) < Math.max(dx, dy) * 0.15 ? 'C' + fmt((dx + dy) * 0.5) : `${fmt(dx)}×${fmt(dy)}`;
      tool = { k: 'note', kind: 'leader', a: mid, s: cval };
      const _ = k;
      tell(`모따기 치수(${cval}): 글자를 놓을 자리를 찍으세요`); need();
    });
    if (tool.k === 'thread_dim') return pick(p, r => {
      if (!tool || tool.k !== 'thread_dim') return;
      const e = r.round ? { kind: r.round.kind, g: r.round } : r.ent;
      if (!e || (e.kind !== 'circle' && e.kind !== 'arc')) return tell('나사 치수: 나사 원이나 호를 찍으세요');
      const mDia = Math.max(1, Math.round(e.g.r * 2));
      const edgePt = [e.g.c[0] + e.g.r * 0.707, e.g.c[1] + e.g.r * 0.707];
      tool = { k: 'note', kind: 'leader', a: edgePt, s: 'M' + mDia };
      tell(`나사 치수(M${mDia}): 글자를 놓을 자리를 찍으세요`); need();
    });
    if (tool.k === 'coord_dim') return pick(p, r => {
      if (!tool || tool.k !== 'coord_dim') return;
      const q = r.snap || p;
      const vs = (doc() && doc().views) || [];
      const vi = viewAt(q);
      const ox = vi >= 0 ? vs[vi].r[0] : 0, oy = vi >= 0 ? vs[vi].r[1] : 0;
      const lbl = `X=${fmt(q[0] - ox)}, Y=${fmt(q[1] - oy)}`;
      tool = { k: 'note', kind: 'leader', a: q, s: lbl };
      tell(`좌표 치수(${lbl}): 글자를 놓을 자리를 찍으세요`); need();
    });
    if (tool.k === 'stamp2d') {
      const k = (doc() || {}).k || 1, r = (tool.r || 6) * k;
      tool = null;
      send({ c: 'geo', kind: 'circle', pts: [p, [p[0] + r, p[1]]], lt: 'solid' });
      send({ c: 'cline', cen: p, r });
      return need();
    }
    if (tool.k !== 'dim') return;
    // 219판: Ctrl+선 = 두 선 사이 각도 (첫 선을 Ctrl 로 찍거나, 선 길이 치수 자리를 고르는 중에 Ctrl+다른 선)
    if (add && tool.mode !== 'angle' && (tool.step === 0 || (tool.step === 2 && tool.li != null))) {
      const t0 = tool;
      return pick(p, r => {
        if (tool !== t0) return;
        const e = r.ent;
        if (!e || e.kind !== 'line' || /^(DIM|CENTER|FRAME|TITLE|TEXT)$/.test(e.layer || '')) return tell('각도 치수(Ctrl): 곧은 선을 찍으세요');
        if (t0.step === 0) { Object.assign(t0, { mode: 'angle', l1: e.g, i1: e.i, step: 1 }); PK = [e]; tell('각도 치수: Ctrl 을 누른 채 둘째 선을 찍으세요'); return need(); }
        if (e.i === t0.li) return tell('각도 치수: 다른 선을 찍으세요');
        Object.assign(t0, { mode: 'angle', l1: { a: t0.p1, b: t0.p2 }, i1: t0.li, l2: e.g, step: 2 });
        tell('각도 치수: 치수 호를 둘 자리를 찍으세요 (찍은 쪽의 각도를 잽니다)'); need();
      });
    }
    if (tool.mode === 'angle') {
      if (tool.step === 2) { const t = tool; tool = dimNext(t); send({ c: 'dim', kind: 'angle', a1: t.l1.a, b1: t.l1.b, a2: t.l2.a, b2: t.l2.b, p }); return need(); }
      return pick(p, r => {
        if (!tool) return;
        if (!r.ent || r.ent.kind !== 'line') tell('각도 치수: 곧은 선을 찍으세요');
        else if (tool.step === 0) { tool.l1 = r.ent.g; tool.i1 = r.ent.i; tool.step = 1; tell('각도 치수: 둘째 선을 찍으세요'); }
        else if (r.ent.i === tool.i1) tell('각도 치수: 다른 선을 찍으세요');
        else { tool.l2 = r.ent.g; tool.step = 2; tell('각도 치수: 치수 호를 둘 자리를 찍으세요 (찍은 쪽의 각도를 잽니다)'); }
        need();
      });
    }
    // 69판: 거의 수평·수직(0.3° 안)인 두 점은 기울어진 치수로 두지 않고 똑바른 가로·세로 치수로
    if (tool.mode === 'aligned' && tool.step === 2 && nearHV(tool.p1, tool.p2)) { const t = tool, vertical = Math.abs(t.p2[0] - t.p1[0]) < Math.abs(t.p2[1] - t.p1[1]); tool = dimNext(t); send({ c: 'dim', kind: 'lin', p1: t.p1, p2: t.p2, vertical, at: vertical ? p[0] : p[1] }); return need(); }
    if (tool.mode === 'aligned' && tool.step === 2) { const o = alignedOff(tool.p1, tool.p2, p), t = tool; tool = dimNext(t); send({ c: 'dim', kind: 'aligned', p1: t.p1, p2: t.p2, off: o.off }); return need(); }
    if (tool.step === 2) { const o = dimSide(tool.p1, tool.p2, p), t = tool; tool = dimNext(t); send({ c: 'dim', kind: 'lin', p1: t.p1, p2: t.p2, vertical: o.vertical, at: o.at }); return need(); }
    if (tool.step === 20) { const t = tool, q = ccPts(t, p); tool = dimNext(t); ccClose(); send(q.kind === 'aligned' ? { c: 'dim', kind: 'aligned', p1: q.p1, p2: q.p2, off: alignedOff(q.p1, q.p2, p).off } : { c: 'dim', kind: 'lin', p1: q.p1, p2: q.p2, vertical: q.vertical, at: q.at }); return need(); }
    if (tool.step === 9) {
      const t = tool, put = () => { tool = dimNext(t); send({ c: 'dim', kind: t.kind, cen: t.c, r: t.r, ang: Math.atan2(p[1] - t.c[1], p[0] - t.c[0]) / RAD }); need(); };
      if (t.mode !== 'auto') return put();
      // 54판: 원을 찍은 뒤 다른 원·호·곧은 선을 찍으면 그 사이 거리 치수 (중심 / 접선 가까운 쪽 / 접선 먼 쪽)
      return pick(p, r => {
        if (tool !== t) return;
        const e = r.round ? { kind: r.round.kind, g: r.round } : r.ent;
        if (e && (e.kind === 'circle' || e.kind === 'arc') && (Math.hypot(e.g.c[0] - t.c[0], e.g.c[1] - t.c[1]) > 1e-6)) return ccStart(t, { c: t.c, r: t.r }, { c: e.g.c, r: e.g.r }, null);
        if (e && e.kind === 'line' && e.layer !== 'DIM' && e.layer !== 'CENTER') return ccStart(t, { c: t.c, r: t.r }, null, e.g);
        put();
      });
    }
    pick(p, r => {
      if (!tool) return;
      const e = r.round ? { kind: r.round.kind, g: r.round } : r.ent;
      if (tool.step === 1 && tool.mode === 'auto' && e && (e.kind === 'circle' || e.kind === 'arc') && !(r.snap && Math.hypot(r.snap[0] - e.g.c[0], r.snap[1] - e.g.c[1]) < 1e-6)) return ccStart(tool, { c: e.g.c, r: e.g.r }, { c: tool.p1, r: 0 }, null);
      if (tool.step === 0 && tool.mode !== 'aligned' && e && (e.kind === 'circle' || e.kind === 'arc')) {
        const forcedKind = tool.mode === 'rad' ? 'rad' : tool.mode === 'dia' ? 'dia' : (e.kind === 'circle' ? 'dia' : 'rad');
        Object.assign(tool, { step: 9, kind: forcedKind, c: e.g.c, r: e.g.r });
        tell((forcedKind === 'dia' ? '지름' : '반지름') + ' 치수: 치수 글자를 둘 방향을 찍으세요' + (tool.mode === 'auto' ? ' — 다른 원·호·선을 찍으면 그 사이 거리 치수(중심·접선)' : ''));
      } else if (tool.mode === 'rad' || tool.mode === 'dia') {
        tell((tool.mode === 'dia' ? '지름' : '반지름') + ' 치수: 원이나 원호 위를 찍으세요');
      } else if (tool.step === 0 && (tool.mode === 'auto' || tool.mode === 'aligned') && e && e.kind === 'line' && e.g && e.g.a && e.g.b && !/^(DIM|CENTER|FRAME|TITLE|TEXT)$/.test(e.layer || '') && Math.hypot(e.g.b[0] - e.g.a[0], e.g.b[1] - e.g.a[1]) > 1e-9 && !(r.snap && Math.hypot(r.snap[0] - p[0], r.snap[1] - p[1]) < 6 / V.s)) {
        // 69판 (대표님 12/06): 곧은 선 위(끝점·중점에서 떨어진 곳)를 찍으면 그 선의 길이 치수 — 바로 자리 찍기. 기울어진 선은 선을 따라, 수평·수직 선은 똑바로
        tool.p1 = e.g.a; tool.p2 = e.g.b; tool.step = 2; tool.li = e.i;
        if (!nearHV(e.g.a, e.g.b)) tool.mode = 'aligned';
        tell('치수 (선 길이 ' + fmt(Math.hypot(e.g.b[0] - e.g.a[0], e.g.b[1] - e.g.a[1])) + '): 치수선을 둘 자리를 찍으세요');
      } else if (!r.snap) tell('치수: 선 위나 끝점·중점·중심 가까이를 찍으세요 (원·호를 찍으면 지름·반지름)');
      else if (tool.step === 0) { tool.p1 = r.snap; tool.step = 1; tell('치수: 둘째 점을 찍으세요'); }
      else if (Math.hypot(r.snap[0] - tool.p1[0], r.snap[1] - tool.p1[1]) < 1e-9) tell('치수: 첫 점과 다른 점을 찍으세요');
      else { tool.p2 = r.snap; tool.step = 2; tell(tool.mode === 'aligned' ? '기울어진 치수: 치수선을 둘 자리를 찍으세요' : '치수: 치수선을 둘 자리를 찍으세요 (옆이면 세로 치수, 위아래면 가로 치수)'); }
      need();
    });
  }
  /* 54판: 원–원 · 원–선 · 원–점 사이 거리 치수. cm = center(중심) | min(접선 가까운 쪽) | max(접선 먼 쪽), al = 중심을 잇는 방향으로 기울여 재기 */
  const CCN = { center: '중심', min: '접선 가까운 쪽', max: '접선 먼 쪽' };
  var CCP = null;
  function ccClose() { if (CCP) { CCP.remove(); CCP = null; } }
  function ccPts(t, cur) {
    const A = t.A, m = t.cm, sh = (c, u, d) => [c[0] + u[0] * d, c[1] + u[1] * d];
    if (t.L) {
      const a = t.L.a, b = t.L.b, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = (A.c[0] - a[0]) * d[0] + (A.c[1] - a[1]) * d[1], F = [a[0] + d[0] * k, a[1] + d[1] * k];
      let u = [F[0] - A.c[0], F[1] - A.c[1]]; const ul = Math.hypot(u[0], u[1]); u = ul > 1e-9 ? [u[0] / ul, u[1] / ul] : [-d[1], d[0]];
      const p1 = sh(A.c, u, m === 'min' ? A.r : m === 'max' ? -A.r : 0);
      if (Math.abs(u[0]) < 1e-9 || Math.abs(u[1]) < 1e-9) { const vertical = Math.abs(u[0]) < 1e-9; return { kind: 'lin', p1, p2: F, vertical, at: vertical ? cur[0] : cur[1] }; }
      return { kind: 'aligned', p1, p2: F };
    }
    const B = t.B;
    if (t.al) { const L = Math.hypot(B.c[0] - A.c[0], B.c[1] - A.c[1]) || 1, u = [(B.c[0] - A.c[0]) / L, (B.c[1] - A.c[1]) / L]; return { kind: 'aligned', p1: sh(A.c, u, m === 'min' ? A.r : m === 'max' ? -A.r : 0), p2: sh(B.c, u, m === 'min' ? -B.r : m === 'max' ? B.r : 0) }; }
    const o = dimSide(A.c, B.c, cur), ax = o.vertical ? 1 : 0, sg = B.c[ax] >= A.c[ax] ? 1 : -1, u = ax ? [0, sg] : [sg, 0];
    return { kind: 'lin', p1: sh(A.c, u, m === 'min' ? A.r : m === 'max' ? -A.r : 0), p2: sh(B.c, u, m === 'min' ? -B.r : m === 'max' ? B.r : 0), vertical: o.vertical, at: o.at };
  }
  function ccStart(t, A, B, L) {
    Object.assign(t, { step: 20, A, B, L, cm: PREF.ccMode && CCN[PREF.ccMode] ? PREF.ccMode : 'center', al: false });
    ccClose();
    const rd = k => '<label class="ck" style="display:block;margin:3px 0"><input type="radio" name="cc-m" value="' + k + '"' + (t.cm === k ? ' checked' : '') + '> ' + CCN[k] + (k === 'center' ? ' 사이' : k === 'min' ? ' (가장 짧은 거리)' : ' (가장 긴 거리)') + '</label>';
    CCP = fvPane('<b>' + (L ? '원 – 선 거리 치수' : B.r > 0 && A.r > 0 ? '원 – 원 거리 치수' : '원 – 점 거리 치수') + '</b>' + rd('center') + rd('min') + rd('max') +
      (L ? '' : '<label class="ck" style="display:block;margin:6px 0 3px"><input type="checkbox" id="cc-al"> 중심을 잇는 방향으로 (기울어진 치수)</label>') +
      '<p style="margin:4px 0 0;color:var(--ink-2)">기준을 고르면 미리보기가 바뀝니다 (Tab = 다음 기준). 치수선을 둘 자리를 찍으세요' + (L ? '' : ' — 옆이면 세로, 위아래면 가로') + '. Esc = 그만</p>');
    CCP.querySelectorAll('input[name=cc-m]').forEach(i => { i.onchange = () => { if (tool === t) { t.cm = i.value; keep({ ccMode: t.cm }); need(); } }; });
    const al = CCP.querySelector('#cc-al'); if (al) al.onchange = () => { if (tool === t) { t.al = al.checked; need(); } };
    tell('거리 치수: 기준(' + CCN[t.cm] + ')을 창에서 고르고 치수선을 둘 자리를 찍으세요 (Tab = 기준 바꾸기)'); need();
  }
  function ccNext() { const t = tool; if (!t || t.k !== 'dim' || t.step !== 20) return; const ks = Object.keys(CCN); t.cm = ks[(ks.indexOf(t.cm) + 1) % ks.length]; keep({ ccMode: t.cm }); if (CCP) CCP.querySelectorAll('input[name=cc-m]').forEach(i => { i.checked = i.value === t.cm; }); tell('거리 치수 기준: ' + CCN[t.cm]); need(); }
  window.__drwCC = () => (tool && tool.step === 20 ? { cm: tool.cm, al: tool.al, line: !!tool.L } : null);
  /* 치수선 자리로 가로·세로를 정함 */
  const nearHV = (a, b) => { const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]); return Math.min(dx, dy) <= Math.hypot(dx, dy) * 0.005; };
  function dimSide(a, b, c) {
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    const inX = c[0] >= Math.min(a[0], b[0]) && c[0] <= Math.max(a[0], b[0]), inY = c[1] >= Math.min(a[1], b[1]) && c[1] <= Math.max(a[1], b[1]);
    const tol = Math.hypot(dx, dy) * 0.005;   // 69판: 거의 수직·수평인 두 점은 그 방향 치수로 고정
    let vertical = dx <= tol ? true : dy <= tol ? false : inX && !inY ? false : inY && !inX ? true
      : Math.abs(c[0] - (a[0] + b[0]) / 2) / (dx || 1) > Math.abs(c[1] - (a[1] + b[1]) / 2) / (dy || 1);
    return { vertical, at: vertical ? c[0] : c[1] };
  }
  /* 기울어진 치수: 치수선이 놓일 쪽과 거리 (두 점을 잇는 선의 왼쪽이 +) */
  function alignedOff(a, b, c) { const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]; return { n, len, off: (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] }; }
  const DIMHINT = {
    auto: '치수: 곧은 선을 찍으면 그 선의 길이, 점(끝점·중점·중심) 둘을 찍으면 그 사이 거리. 원·호를 찍으면 지름·반지름 치수, 이어서 다른 원·선을 찍으면 그 사이 거리 치수. 두 선 사이 각도 = Ctrl 을 누르고 두 선. 놓은 뒤 이어서 다음 치수 (Esc = 끝)',
    aligned: '기울어진 치수: 첫 점(끝점·중점·중심)을 찍으세요 (Esc = 끝)',
    angle: '각도 치수: 첫 선을 찍으세요 (Esc = 끝)',
    rad: '반지름 치수(Radius): 원 또는 원호 위를 찍으세요 (Esc = 끝)',
    dia: '지름 치수(Diameter): 원 또는 원호 위를 찍으세요 (Esc = 끝)',
  };
  function dimTool(mode) { mode = DIMHINT[mode] ? mode : 'auto'; if (!live()) return tell('견본 도면입니다. 치수는 엔진이 연결되면 동작합니다'); if (S.wb === 'bg') setWB('drw'); sel = null; tool = { k: 'dim', mode, base: mode, step: 0 }; tell(DIMHINT[mode]); need(); }
  /* 219판 (대표님 12/10): 치수 도구는 연속 — 하나 놓으면 같은 도구로 다음 치수 (Esc = 끝). 두 선 사이 각도는 Ctrl+선 두 개 */
  function dimNext(t) { const m = t.base || t.mode; PK = []; setTimeout(() => { if (tool && tool.k === 'dim' && tool.step === 0) tell('치수 놓음 — 이어서 다음 선·점을 찍으세요 (두 선 사이 각도 = Ctrl 을 누르고 두 선, Esc = 끝)'); }, 0); return { k: 'dim', mode: m, base: m, step: 0 }; }
  function chamferDimTool() { if (!ready('모따기 치수 :')) return; sel = null; tool = { k: 'chamfer_dim' }; tell('모따기 치수(Chamfer Dimension): 경사진 모따기 직선을 찍으세요 (Esc = 끝)'); need(); }
  function threadDimTool() { if (!ready('나사 치수 :')) return; sel = null; tool = { k: 'thread_dim' }; tell('나사 치수(Thread Dimension): 나사 원이나 구멍을 찍으세요 (Esc = 끝)'); need(); }
  function coordDimTool() { if (!ready('좌표 치수 :')) return; sel = null; tool = { k: 'coord_dim' }; tell('좌표 치수(Coordinate Dimension): 좌표를 읽을 점이나 모서리를 찍으세요 (Esc = 끝)'); need(); }
  const dimMenu = () => [{ label: 'Length / Diameter / Radius (길이·지름·반지름)', icon: 'drw_dimension', fn: () => dimTool() },
    { label: 'Radius Dimensions (반지름 치수)', fn: () => dimTool('rad') },
    { label: 'Diameter Dimensions (지름 치수)', fn: () => dimTool('dia') },
    { label: 'Aligned Dimension (기울어진 치수)', fn: () => dimTool('aligned') },
    { label: 'Angle Dimension (각도 치수)', fn: () => dimTool('angle') },
    { label: 'Chamfer Dimensions (모따기 치수)', fn: chamferDimTool },
    { label: 'Thread Dimensions (나사 치수)', fn: threadDimTool },
    { label: 'Coordinate Dimensions (좌표 치수)', fn: coordDimTool },
    { sep: true }, { label: MDIM.chained, fn: () => mdimTool('chained') }, { label: MDIM.stacked, fn: () => mdimTool('stacked') }, { label: MDIM.cumulated, fn: () => mdimTool('cumulated') }];
  function clTool() { if (!live()) return tell('견본 도면입니다. 중심선은 엔진이 연결되면 동작합니다'); if (S.wb === 'bg') setWB('drw'); sel = null; tool = { k: 'cl', step: 0 }; tell('중심선: 원·호를 찍으면 십자 중심선, 두 점을 찍으면 그 사이의 중심선 (Esc = 끝)'); need(); }
  /* ───── 2D 그리기 (Geometry Creation): 찍은 점은 끝점·중점·중심에 붙음. 선 종류는 지금 고른 것(LT) ───── */
  const GEO = {
    point: ['Point', '점', ['Point : 점을 둘 자리를 찍으세요 (Esc = 끝)']],
    line: ['Line', '선', ['Line : 첫 점을 찍으세요 (Esc = 끝)', 'Line : 끝 점을 찍으세요']],
    profile: ['Profile', '이어 그리기', ['Profile : 첫 점을 찍으세요. 찍는 대로 선이 이어집니다 (Esc 나 오른쪽 단추 = 끝)', 'Profile : 다음 점을 찍으세요 (Esc 나 오른쪽 단추 = 끝)']],
    rect: ['Rectangle', '사각형', ['Rectangle : 첫 귀를 찍으세요 (Esc = 끝)', 'Rectangle : 맞은편 귀를 찍으세요']],
    circle: ['Circle', '원', ['Circle : 중심을 찍으세요 (Esc = 끝)', 'Circle : 원이 지날 점을 찍으세요']],
    arc: ['Arc', '호', ['Arc : 중심을 찍으세요 (Esc = 끝)', 'Arc : 시작 점을 찍으세요', 'Arc : 끝 점을 찍으세요 (시계 반대 방향으로 그림)']],
  };
  const LTS = [['solid', 'Solid (굵은 실선)'], ['thin', 'Thin (가는 실선)'], ['hidden', 'Dashed (점선·숨은선)'], ['center', 'Chain (일점쇄선·중심선)'], ['phantom', 'Phantom (이점쇄선)'], ['ref', 'Reference (참조선: 화면에만, 저장·인쇄에서 빠짐)']];
  let LT = 'solid';
  const AUTO = { balloon: 1, datum: 'A' };
  const ltName = lt => (LTS.find(x => x[0] === lt) || LTS[0])[1];
  const ready = what => { if (!live()) { tell('견본 도면입니다. ' + what + ' 엔진이 연결되면 동작합니다'); return false; } if (!D) { tell(what + ' 먼저 도면을 만들어 주세요 (File > New > Drawing 또는 Front View 단추)'); return false; } if (S.wb === 'bg') setWB('drw'); return true; };
  const snapCur = () => cur;
  function geoTool(kind) { if (!ready(GEO[kind][0] + ' :')) return; sel = null; tool = { k: 'geo', kind, pts: [], seg: 0 }; tell(GEO[kind][2][0] + ' · 선 종류 ' + ltName(LT)); need(); }
  const geoMenu = () => Object.keys(GEO).map(k => ({ label: GEO[k][0] + ' (' + GEO[k][1] + ')', fn: () => geoTool(k) }));
  /* 선 종류: 고른 선이 있으면 그 선을 바꾸고, 없으면 지금부터 그릴 선의 종류를 정함 */
  const idsOf = it => (it && it.more && it.more.length ? { ids: [it.i].concat(it.more.map(e => e.i)) } : {});
  const selItem = () => (sel && D && sel.view == null && sel.i != null ? sel : null);
  function setLT(lt) {
    const it = selItem();
    if (it && live()) { send(Object.assign({ c: 'lt', i: it.i, n: D.n, lt }, idsOf(it))); sel = null; return need(); }
    LT = lt; tell('지금부터 그리는 선: ' + ltName(lt) + (tool && tool.k === 'geo' ? '' : '  (선을 고른 뒤 누르면 그 선의 종류를 바꿉니다)')); need();
  }
  const ltMenu = () => LTS.map(x => ({ label: (!selItem() && LT === x[0] ? '✓ ' : '　 ') + x[1], fn: () => setLT(x[0]) }));
  function colorDlg() {
    const it = selItem(); if (!it || !live()) return tell('Line Color : 먼저 색을 바꿀 선을 고르세요');
    const i = it.i, n = D.n, ids = idsOf(it);
    dlg('Line Color', F.set('Color', '<div class="f"><label for="dq-col">Color (색)</label><input type="color" id="dq-col" value="#ff0000"></div><p style="margin:0;color:var(--ink-2)">묶음(치수·풍선·표)은 통째로 바뀝니다.</p>'),
      [['OK', d => { const v = parseInt(d.val('dq-col').slice(1), 16); send(Object.assign({ c: 'lt', i, n, color: [v >> 16, v >> 8 & 255, v & 255] }, ids)); sel = null; need(); }], ['Cancel']]);
  }
  function setWidth(w) { const it = selItem(); if (!it || !live()) return tell('Line Thickness : 먼저 굵기를 바꿀 선을 고르세요'); send(Object.assign({ c: 'lt', i: it.i, n: D.n, w }, idsOf(it))); sel = null; need(); }
  const widthMenu = () => [{ label: 'Thick (굵게)', fn: () => setWidth('thick') }, { label: 'Thin (가늘게)', fn: () => setWidth('thin') }];
  function widthDlg() {
    const it = selItem(); if (!it || !live()) return tell('Line Thickness : 먼저 굵기를 바꿀 선을 고르세요');
    const i = it.i, n = D.n, ids = idsOf(it);
    dlg('Line Thickness', F.set('Thickness', F.radio('dw-w', 'Thickness (굵기)', ['Thick (굵게)', 'Thin (가늘게)'], 0) + '<p style="margin:0;color:var(--ink-2)">선 종류(실선·점선·쇄선)는 그대로 두고 굵기만 바꿉니다.</p>'),
      [['OK', d => { send(Object.assign({ c: 'lt', i, n, w: d.pick('dw-w') ? 'thin' : 'thick' }, ids)); sel = null; need(); }], ['Cancel']]);
  }
  /* 옮기기·돌리기·크기 조절 (Geometry Modification): 묶음은 통째로 */
  const needSel = name => { if (!live()) { tell('견본 도면입니다. 엔진이 연결되면 동작합니다'); return null; } if (sel && sel.view != null) { tell(name + ' : 뷰는 끌어서 옮깁니다. 선·글·기호를 골라 주세요'); return null; } const it = selItem(); if (!it) tell(name + ' : 먼저 옮길 선·글·기호를 고르세요'); return it; };
  /* 218판 (대표님 12/10): 옮기기를 AutoCAD MOVE 처럼 — 고른 것(상자로 고른 도형·뷰·프레임 묶음)에서 기준 점 → 마우스를 따라 미리 보기(ΔX·ΔY·거리·각도),
     둘째 점을 찍거나, 숫자를 치고 Enter = 마우스 방향으로 그 거리, "x,y" Enter = 그만큼, Shift 누르고 있기·F8 = 수평/수직만, 오른쪽 단추 = 값 입력 창.
     뷰는 뷰 자리째(gmove) 옮겨서 Update 때 다시 만들어도 옮긴 자리 그대로 */
  function grpOf() {
    if (!live() || !D || !sel) return null;
    if (sel.view != null) return { ids: [], vs: selViews().slice(), items: [] };
    const it = selItem(); if (!it) return null;
    const items = [it].concat(it.more || []);
    return { ids: items.map(e => e.i), vs: (sel.gv || []).slice(), items };
  }
  function entBB(e) {
    if (e.fb) return e.fb;
    const q = e.g || {}, P = [];
    if (e.kind === 'line') P.push(q.a, q.b);
    else if (e.kind === 'circle' || e.kind === 'arc') P.push([q.c[0] - q.r, q.c[1] - q.r], [q.c[0] + q.r, q.c[1] + q.r]);
    else if (e.kind === 'polyline') (q.pts || []).forEach(p => P.push(p));
    else if (e.kind === 'text') P.push(q.pos, [q.pos[0] + String(q.text || '').length * q.h * .9, q.pos[1] + q.h]);
    else if (e.kind === 'point') P.push(q.p);
    else if (e.at) P.push(e.at);
    if (!P.length) return null;
    return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
  }
  function grpBB(gm) {
    const vs = (doc() && doc().views) || [];
    const bs = gm.items.map(entBB).concat(gm.vs.map(j => vs[j] && vs[j].r)).filter(Boolean);
    if (!bs.length) return null;
    return [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
  }
  function ghost(gm, o) {   // 옮겨 갈 자리를 점선으로 미리 보임
    const vs = (doc() && doc().views) || [], X = p => sx(p[0] + o[0]), Y = p => sy(p[1] + o[1]);
    const rect = b => g.strokeRect(sx(b[0] + o[0]), sy(b[3] + o[1]), (b[2] - b[0]) * V.s, (b[3] - b[1]) * V.s);
    g.save(); g.strokeStyle = SEL; g.lineWidth = 1; g.setLineDash([5, 4]); g.globalAlpha = .9;
    const many = gm.items.length > 400;
    gm.items.forEach(e => {
      const q = e.g || {};
      if (e.fb || many) { const b = entBB(e); if (b) rect(b); return; }
      g.beginPath();
      if (e.kind === 'line') { g.moveTo(X(q.a), Y(q.a)); g.lineTo(X(q.b), Y(q.b)); }
      else if (e.kind === 'circle') g.arc(X(q.c), Y(q.c), q.r * V.s, 0, 7);
      else if (e.kind === 'arc') { let a1 = q.a1; if (a1 <= q.a0) a1 += 360; g.arc(X(q.c), Y(q.c), q.r * V.s, -q.a0 * RAD, -a1 * RAD, true); }
      else if (e.kind === 'polyline') { (q.pts || []).forEach((p, j) => j ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p))); if (q.closed && q.pts && q.pts.length) g.lineTo(X(q.pts[0]), Y(q.pts[0])); }
      else { const b = entBB(e); if (b) rect(b); }
      g.stroke();
    });
    gm.vs.forEach(j => { const w = vs[j]; if (w && w.r) rect(w.r); });
    const bb = grpBB(gm); if (bb) { g.setLineDash([2, 3]); g.globalAlpha = .6; rect(bb); }
    g.restore();
  }
  function mvLabel(o, at, typed, orth) {
    const L = Math.hypot(o[0], o[1]), a = Math.atan2(o[1], o[0]) / RAD;
    const s = 'ΔX ' + fmt(o[0]) + '  ΔY ' + fmt(o[1]) + '  거리 ' + fmt(L) + '  ∠' + fmt(a) + '°' + (orth ? '  [수평/수직]' : '') + (typed ? '   입력: ' + typed + '▏' : '');
    g.save(); g.setLineDash([]); g.font = '12px ' + UIFONT; const w = g.measureText(s).width;
    const x = sx(at[0]) + 14, y = sy(at[1]) + 22; g.fillStyle = 'rgba(15,23,42,.78)'; g.fillRect(x - 4, y - 13, w + 8, 18); g.fillStyle = '#fde68a'; g.fillText(s, x, y); g.restore();
  }
  function shiftSel(o) {   // 옮긴 뒤에도 같은 것을 고른 채로 둠 (도형 번호는 그대로, 그림 자리만 따라감)
    if (!sel || sel.i == null) return;
    [sel].concat(sel.more || []).forEach(e => {
      const q = e.g || {};
      ['a', 'b', 'c', 'pos', 'p'].forEach(k => { if (Array.isArray(q[k])) q[k] = [q[k][0] + o[0], q[k][1] + o[1]]; });
      if (Array.isArray(q.pts)) q.pts = q.pts.map(p => [p[0] + o[0], p[1] + o[1]]);
      if (e.at) e.at = [e.at[0] + o[0], e.at[1] + o[1]];
      if (e.fb) e.fb = [e.fb[0] + o[0], e.fb[1] + o[1], e.fb[2] + o[0], e.fb[3] + o[1]];
    });
  }
  function moveGo(t, dd) {
    tool = null;
    if (!(Math.hypot(dd[0], dd[1]) > 1e-9)) { need(); return tell('Translate : 옮길 거리가 0 입니다'); }
    const gm = t.gm;
    if (t.copy) {
      const ids = gm.ids; if (!ids.length) { need(); return tell('Translate : 뷰는 복사되지 않습니다 (도형·글·기호만 복사)'); }
      if (gm.vs.length) tell('뷰는 복사되지 않아 도형만 복사합니다');
      send(Object.assign({ c: 'xf', kind: 'move', i: ids[0], n: t.n, d: dd, copy: true, count: t.count || 1 }, ids.length > 1 ? { ids } : {})); sel = null; return need();
    }
    keepSel = true; send({ c: 'gmove', n: t.n, ids: gm.ids, vs: gm.vs, d: dd }); shiftSel(dd); need();
  }
  function startMove(o) {
    if (!live()) return tell('견본 도면입니다. 엔진이 연결되면 동작합니다');
    const gm = grpOf(); if (!gm) return tell('Translate : 먼저 옮길 것을 고르세요 (빈 곳에서 끌어 상자로 고르기 · Ctrl + 찍기 · 뷰는 테두리 찍기)');
    tool = Object.assign({ k: 'xf', n: D.n, gm, typed: '' }, o || {});
    tell('Translate : 기준 점을 찍으세요 (끝점·중심 가까이 찍으면 맞춤 · "x,y" Enter = 그만큼 바로 · 오른쪽 단추 = 값 입력 창 · Esc = 그만)'); need();
  }
  function moveTool() { startMove(); }
  /* 50판: 옮기기·돌리기·대칭에 "원본 남기기(복사)", 정확한 거리, 수평·수직만, 점 → 점 맞춤, 중심 점 찍기, 배열(Pattern) */
  const xfLock = (t, q) => { if (!t.p1) return q; const lk = t.lock || ((t.ortho || SWSnap.ortho) ? (Math.abs(q[0] - t.p1[0]) >= Math.abs(q[1] - t.p1[1]) ? 'h' : 'v') : ''); return lk === 'h' ? [q[0], t.p1[1]] : lk === 'v' ? [t.p1[0], q[1]] : q; };
  function mvTyped(t) {   // 숫자 입력 Enter: "x,y" = 그만큼, 숫자 하나 = 마우스 방향으로 그 거리 (기준 점을 찍은 뒤)
    const s = (t.typed || '').trim(); t.typed = '';
    const xy = s.split(/[,\s]+/).filter(Boolean).map(Number);
    if (xy.length === 2 && xy.every(isFinite)) return moveGo(t, xy);
    if (xy.length === 1 && isFinite(xy[0]) && xy[0] !== 0) {
      if (!t.p1 || !cur) { need(); return tell('Translate : 거리만 적으려면 먼저 기준 점을 찍고 마우스로 방향을 잡으세요 ("x,y" 는 바로 됨)'); }
      const c2 = xfLock(t, cur), dx = c2[0] - t.p1[0], dy = c2[1] - t.p1[1], L = Math.hypot(dx, dy);
      if (L < 1e-9) { need(); return tell('Translate : 마우스를 옮길 방향으로 움직인 뒤 Enter'); }
      return moveGo(t, [dx / L * xy[0], dy / L * xy[0]]);
    }
    need(); tell('Translate : 숫자 하나(거리) 또는 "x,y" 를 적고 Enter');
  }
  const MOVES = ['두 점 찍기 (끝점·중심에 맞춤)', '두 점 찍기 — 수평으로만', '두 점 찍기 — 수직으로만', '거리 값 (X · Y mm)'];
  const CENS = ['점 찍기 (끝점·중심에 맞춤)', '고른 것의 가운데'];
  const cntOf = (d, id) => Math.max(1, Math.min(200, Math.round(+d.val(id)) || 1));
  const COPYROW = (id, on) => F.chk(id + '-copy', '원본 남기기 (복사)', on) + F.text(id + '-n', '복사 개수', 1, 'number');
  function moveDlg() {   // 218판: 값 입력 창 — 고른 묶음(도형·뷰·프레임)을 X·Y 만큼, 또는 두 점 찍기로
    if (!live()) return tell('견본 도면입니다. 엔진이 연결되면 동작합니다');
    const t0 = tool && tool.k === 'xf' ? tool : null, gm = t0 ? t0.gm : grpOf(); if (!gm) return startMove();
    const m0 = PREF.mvDlg == null ? 3 : PREF.mvDlg;
    const d = dlg('Translate', F.set('Translate (옮기기)', F.sel('dm-mode', 'Mode (방식)', MOVES, MOVES[m0]) + F.text('dm-x', 'X 거리 (mm, 오른쪽 +)', PREF.mvX == null ? 10 : PREF.mvX, 'number') + F.text('dm-y', 'Y 거리 (mm, 위 +)', PREF.mvY == null ? 0 : PREF.mvY, 'number') + COPYROW('dm', !!PREF.mvCopy)
      + '<p style="margin:0;color:var(--ink-2)">거리 값: X·Y 를 적은 만큼 바로 옮깁니다. 두 점 찍기: OK 뒤 기준 점을 찍고 마우스로 끌어 보며 둘째 점을 찍습니다(숫자 + Enter = 그 거리). 뷰를 옮기면 Update 뒤에도 그 자리에 남습니다.</p>'),
      [['OK', d => {
        const m = Math.max(0, MOVES.indexOf(d.val('dm-mode'))), copy = d.querySelector('#dm-copy').checked, count = copy ? cntOf(d, 'dm-n') : 1;
        if (m === 3) { const x = +d.val('dm-x') || 0, y = +d.val('dm-y') || 0; if (!x && !y) { tell('옮길 거리를 적어 주세요'); return false; } keep({ mvDlg: m, mvX: x, mvY: y, mvCopy: copy }); return moveGo({ gm, n: D.n, copy, count }, [x, y]); }
        keep({ mvDlg: m, mvCopy: copy }); startMove({ lock: ['', 'h', 'v'][m], copy, count });
      }], ['Cancel']]);
    const sync = () => { const dist = d.val('dm-mode') === MOVES[3]; ['dm-x', 'dm-y'].forEach(id => { const f = d.querySelector('#' + id); const row = f && (f.closest('.f') || f.parentElement); if (row) row.style.display = dist ? '' : 'none'; }); };
    const ms = d.querySelector('#dm-mode'); if (ms) { ms.addEventListener('change', sync); sync(); }
    requestAnimationFrame(() => { const x = d.querySelector(m0 === 3 ? '#dm-x' : '#dm-mode'); if (x) { x.focus(); if (x.select) x.select(); } });
  }
  function symAsk(t, a, b) {
    const go = copy => { send(Object.assign({ c: 'xf', kind: 'mirror', i: t.i, n: t.n, a, b, copy }, t.ids)); if (copy) sel = null; need(); };
    dlg('Symmetry', F.set('Symmetry (대칭)', '<p style="margin:0">원본을 남길까요?</p><p style="margin:0;color:var(--ink-2)">남기면 대칭 복사, 지우면 대칭 이동입니다.</p>'), [['원본 남기기 (복사)', () => go(true)], ['원본 지우기 (옮기기)', () => go(false)], ['Cancel']]);
  }
  function patternDlg() {
    const it = needSel('Pattern'); if (!it) return; const i = it.i, n = D.n, ids = idsOf(it);
    const KINDS = ['Rectangular (직선·사각 배열)', 'Circular (원형 배열)'];
    const d = dlg('Pattern', F.sel('dn-kind', 'Type (종류)', KINDS, KINDS[PREF.ptKind || 0])
      + F.set('Rectangular (직선·사각)', F.text('dn-n1', 'X 방향 개수 (원본 포함)', 3, 'number') + F.text('dn-dx', 'X 간격 (mm)', 20, 'number') + F.text('dn-n2', 'Y 방향 개수 (원본 포함)', 1, 'number') + F.text('dn-dy', 'Y 간격 (mm)', 20, 'number'))
      + F.set('Circular (원형)', F.text('dn-cn', '개수 (원본 포함)', 6, 'number') + F.text('dn-ca', '전체 각도 (deg, 360 = 한 바퀴 고르게)', 360, 'number') + F.sel('dn-cc', 'Center (중심)', CENS, CENS[0])),
      [['OK', d => {
        const k = Math.max(0, KINDS.indexOf(d.val('dn-kind'))); keep({ ptKind: k });
        if (k === 0) {
          const n1 = cntOf(d, 'dn-n1'), n2 = cntOf(d, 'dn-n2'), dx = +d.val('dn-dx') || 0, dy = +d.val('dn-dy') || 0;
          if (n1 * n2 < 2 || (n1 > 1 && !dx) || (n2 > 1 && !dy)) { tell('Pattern : 개수와 간격을 적어 주세요'); return false; }
          send(Object.assign({ c: 'xf', kind: 'pattern', i, n, n1, n2, d: [dx, 0], d2: [0, dy] }, ids)); sel = null; return need();
        }
        const cn = cntOf(d, 'dn-cn'), tot = +d.val('dn-ca') || 0; if (cn < 2 || !tot) { tell('Pattern : 개수(2 이상)와 각도를 적어 주세요'); return false; }
        const ang = Math.abs(Math.abs(tot) - 360) < 1e-9 ? tot / cn : tot / (cn - 1), msg = { c: 'xf', kind: 'cpattern', i, n, n1: cn, ang };
        if (d.val('dn-cc') === CENS[1]) { send(Object.assign(msg, ids)); sel = null; return need(); }
        tool = { k: 'atp', ids, msg }; tell('Pattern : 배열 중심이 될 점을 찍으세요 (끝점·중심 가까이 찍으면 맞춤, Esc = 그만)'); need();
      }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dn-kind'); if (x) x.focus(); });
  }
  function rotDlg() {
    const it = needSel('Rotate'); if (!it) return; const i = it.i, n = D.n, ids = idsOf(it);
    const d = dlg('Rotate', F.set('Rotate (돌리기)', F.text('dr-a', 'Angle (deg, 시계 반대 방향 +)', 90, 'number') + F.sel('dr-c', 'Center (중심)', CENS, CENS[PREF.rtCen || 0]) + COPYROW('dr', false) + '<p style="margin:0;color:var(--ink-2)">점 찍기: OK 뒤에 중심이 될 점을 찍습니다. 끝점·원 중심 가까이 찍으면 거기에 맞습니다.</p>'),
      [['OK', d => { const a = +d.val('dr-a'); if (!isFinite(a) || !a) { tell('각도를 적어 주세요'); return false; }
        const copy = d.querySelector('#dr-copy').checked, count = copy ? cntOf(d, 'dr-n') : 1, cen = Math.max(0, CENS.indexOf(d.val('dr-c'))), msg = { c: 'xf', kind: 'rot', i, n, ang: a, copy, count }; keep({ rtCen: cen });
        if (cen === 0) { tool = { k: 'atp', ids, msg }; tell('Rotate : 중심이 될 점을 찍으세요 (끝점·중심 가까이 찍으면 맞춤, Esc = 그만)'); return need(); }
        send(Object.assign(msg, ids)); sel = null; need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dr-a'); if (x) x.select(); });
  }
  function scaleDlg() {
    const it = needSel('Scale'); if (!it) return; const i = it.i, n = D.n, ids = idsOf(it);
    const d = dlg('Scale', F.set('Scale', F.text('dr-f', 'Factor (배율)', 2, 'number') + '<p style="margin:0;color:var(--ink-2)">고른 것의 가운데를 중심으로 키우거나 줄입니다. 0.5 = 절반.</p>'),
      [['OK', d => { const f = +d.val('dr-f'); if (!isFinite(f) || f <= 0 || f === 1) { tell('1 이 아닌 0 보다 큰 배율을 적어 주세요'); return false; } send(Object.assign({ c: 'xf', kind: 'scale', i, n, f }, ids)); sel = null; need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dr-f'); if (x) x.select(); });
  }
  /* 주석 (Annotations): 지시선 글·풍선·데이텀·표면 거칠기·화살표·표. 한 묶음으로 들어가 함께 옮기고 지움 */
  const NOTE = {
    leader: ['Text with Leader : 가리킬 곳을 찍으세요 (Esc = 그만)', 'Text with Leader : 글을 둘 자리를 찍으세요'],
    balloon: ['Balloon : 가리킬 부품 위를 찍으세요 (Esc = 그만)', 'Balloon : 풍선을 둘 자리를 찍으세요'],
    datum: ['Datum Feature : 기준이 되는 면(선) 위를 찍으세요 (Esc = 그만)', 'Datum Feature : 글 상자를 둘 자리를 찍으세요'],
    arrow: ['Arrow : 시작 점을 찍으세요 (Esc = 그만)', 'Arrow : 화살촉이 놓일 점을 찍으세요'],
    gdt: ['Geometrical Tolerance : 공차를 줄 면(선) 위를 찍으세요 (Esc = 그만)', 'Geometrical Tolerance : 공차 틀을 둘 자리를 찍으세요'],
    rough: ['Roughness Symbol : 기호의 뾰족한 끝이 닿을 면(선) 위를 찍으세요 (Esc = 그만)'],
    weld: ['Welding Symbol : 용접할 이음선 위를 찍으세요 (Esc = 그만)', 'Welding Symbol : 용접 기호 기준선을 둘 자리를 찍으세요'],
  };
  function noteTool(kind, s, extra) { sel = null; tool = { k: 'note', kind, s: s || '', o: extra || null }; tell(NOTE[kind][0]); need(); }
  function askNote(kind, title, label, def) {
    if (!ready(title + ' :')) return;
    const d = dlg(title, F.set(title, F.text('dn-s', label, def)), [['OK', d => { const s = d.val('dn-s').trim(); if (!s) { tell('글을 적어 주세요'); return false; } noteTool(kind, s); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dn-s'); if (x) { x.focus(); x.select(); } });
  }
  const leaderDlg = () => askNote('leader', 'Text with Leader', 'Text (글)', '');
  const balloonDlg = () => askNote('balloon', 'Balloon', 'Number (번호)', AUTO.balloon);
  const datumDlg = () => askNote('datum', 'Datum Feature', 'Letter (기준 문자)', AUTO.datum);
  const RTYP = [['req', '제거 가공 필요 (막대 있음)'], ['any', '제거 가공 상관없음 (기본 기호)'], ['no', '제거 가공 금지 (원)']];
  // 표면 거칠기: 놓기 전에 값을 적는 창. ed = 이미 놓은 기호 고치기 {i, rec}
  function roughDlg(ed) {
    ed = ed && ed.rec ? ed : null;   // 메뉴·단추가 넘기는 값은 무시
    if (!ed && !ready('Roughness Symbol :')) return;
    const o0 = (ed && ed.rec) || PREF.rough || {}, tv = RTYP.find(t => t[0] === (o0.typ || 'req')) || RTYP[0];
    const d = dlg(ed ? 'Roughness Symbol 고치기' : 'Roughness Symbol (표면 거칠기)',
      F.set('Symbol (기호)', F.sel('dr-typ', '가공', RTYP.map(t => t[1]), tv[1])) +
      F.set('Values (값)', F.text('dr-s', '거칠기 값 (위, 예: Ra 3.2 · Rz 6.3 · Ra 1.6)', o0.s != null ? o0.s : 'Ra 3.2') + F.text('dr-s2', '가공 방법·기타 (아래, 예: 연삭 · 줄무늬 =)', o0.s2 || '')),
      [['OK', d => {
        const o = { typ: (RTYP.find(t => t[1] === d.val('dr-typ')) || RTYP[0])[0], s: d.val('dr-s').trim(), s2: d.val('dr-s2').trim() };
        keep({ rough: o });
        if (ed) { sel = null; return void send({ c: 'redim', i: ed.i, set: o }); }
        noteTool('rough', o.s, { typ: o.typ, s2: o.s2 });
      }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dr-s'); if (x) { x.focus(); x.select(); } });
  }
  // 놓은 주석 고치기 (두 번 누름): 종류마다 그 창을 값이 찬 채로 엶
  function noteEdit(i, rec) {
    if (rec.kind === 'rough') return roughDlg({ i, rec });
    if (rec.kind === 'table') return tableDlg({ i, rec });
    if (rec.kind === 'notes') return notesDlg({ i, rec });
    if (rec.kind === 'gdt') return gdtDlg({ i, rec });
    const T = { leader: ['Text with Leader', 'Text (글)'], balloon: ['Balloon', 'Number (번호)'], datum: ['Datum Feature', 'Letter (기준 문자)'] }[rec.kind];
    if (!T) return tell('이 주석은 고치는 창이 아직 없습니다 (지우고 다시 넣어 주세요)');
    const d = dlg(T[0] + ' 고치기', F.set(T[0], F.text('ne-s', T[1], rec.s || '')), [['OK', d => { const s2 = d.val('ne-s').trim(); if (!s2) { tell('글을 적어 주세요'); return false; } sel = null; send({ c: 'redim', i, set: { s: s2 } }); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#ne-s'); if (x) { x.focus(); x.select(); } });
  }
  /* 51판: 스케치 기능 공유 — 스케치 엔진(sketch.rs)과 스케치 화면(sketch.js)을 도면 위에서 그대로 씀.
     o = {i: 다시 고칠 스케치 묶음의 도형} · {i, ids: 가져올 그린 선} · 없음(새로 그림). 끝내면 도면 선 + 스케치 기록 */
  // 스케치 중에는 도면 작업대의 도구 막대를 스케치 것으로 바꿔 보임 (끝나면 되돌림). 3D 가 필요한 단추는 뺌
  let skTb0 = null;
  function skBars(on) {
    try {
      const w = WB[S.wb]; if (!w || w.mode !== 'draft' || !WB.sk || typeof window.bars !== 'function') return;
      if (on && skTb0 == null) { skTb0 = w.tb; w.tb = String(WB.sk.tb || '').replace(/\s+/g, ' ').trim(); window.bars(); }   // 72판: sk_project3d 다시 넣음 (뷰 도형을 스케치로 가져오기)
      else if (!on && skTb0 != null) { w.tb = skTb0; skTb0 = null; window.bars(); }
    } catch (_) { /* 도구 막대를 못 바꿔도 스케치는 됨 */ }
  }
  function sketchOn(o) {
    if (!live()) return tell('Sketch : 엔진이 있어야 합니다');
    if (typeof window.nativeSketch !== 'function' || typeof window.draw2d !== 'function') return tell('Sketch : 이 판의 스케치 화면에는 도면 연결이 아직 없습니다 (연결 판이 올라오면 쓸 수 있습니다)');
    tool = null; sel = null; closeMenus();
    window.SWSketchHost = {
      label: 'Drawing', from: 'draft', no3d: true, view: { s: V.s, ox: V.tx, oy: V.ty },
      send: (a, b) => { const m = typeof a === 'string' ? Object.assign({ op: a }, b || {}) : Object.assign({}, a); delete m.t; send({ c: 'sk', op: m }); },
      bg: (ctx, v) => { if (v && v.s > 0) { V.s = v.s; V.tx = v.ox; V.ty = v.oy; } V.fit = false; drawDraft(); },   // 스케치 뒤에 도면을 깔고, 보기는 스케치 것을 따라감
      onExit: cancel => send({ c: 'sk_end', cancel: !!cancel }),
    };
    send(Object.assign({ c: 'sk_begin' }, o || {}));
  }
  window.drwSketch = sketchOn;
  /* 54판: 도면의 그리기·편집 단추 = 스케치 도구. 스케치가 안 열려 있으면 시트의 스케치를 열고(있던 스케치는 구속 그대로, 낱개 선도 같이) 그 도구를 켬 */
  function skGo(k, f) {
    const run = f || (() => { if (typeof ACT[k] === 'function') ACT[k](); });
    if (SKON) return run();
    if (!live()) return tell('견본 도면입니다. 그리기는 엔진이 연결되면 동작합니다');
    if (typeof window.nativeSketch !== 'function' || typeof window.draw2d !== 'function') return null;
    SKNEXT = run; sketchOn({ all: true }); return true;
  }
  window.__drwSkon = () => SKON;
  const recEdit = (i, rec) => rec.c === 'tbplace' ? tbEdit(i, rec) : rec.c === 'sketch' ? sketchOn({ i }) : rec.c === 'note' ? noteEdit(i, rec) : rec.c === 'bom' ? bomDlg({ i, rec }) : rec.c === 'stitle' ? sheetTitleDlg() : dimPropsDlg(i, rec);
  function weldDlg() {
    if (!ready('용접 기호 :')) return;
    const d = dlg('용접 기호 정의 (Welding Symbol)',
      F.set('Welding Symbol', F.sel('dw-sym', '용접 형상 기호', ['필렛 용접 (⊿)', 'V형 맞대기 용접 (∨)'], '필렛 용접 (⊿)') + F.text('dw-s', '각장 · 용접 치수', 'a4 L50')),
      [['OK', d => {
        const s = d.val('dw-s').trim() || 'a4';
        const wsym = d.val('dw-sym').includes('V형') ? 'v' : 'fillet';
        noteTool('weld', s, { wsym });
      }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dw-s'); if (x) x.select(); });
  }
  function threadDressDlg() {
    if (!ready('나사산 표시 :')) return;
    dlg('나사산 드레스업 (Thread Dress-up)',
      F.set('Thread', F.radio('dt-in', '나사 종류', ['암나사 / 탭 구멍 (바깥 3/4 가는 원호)', '수나사 / 축 (안쪽 3/4 가는 원호)'], 0) + '<p style="margin:0;color:var(--ink-2)">확인 후 도면의 원이나 구멍을 찍으면 KS/ISO 나사산 기호를 그립니다.</p>'),
      [['OK', d => { sel = null; tool = { k: 'thread_dress', internal: d.pick('dt-in') === 0 }; tell('나사산 표시: 원이나 구멍을 찍으세요 (Esc = 끝)'); need(); }], ['Cancel']]);
  }
  /* New Sheet = 지금 도면에 Sheet.2, Sheet.3 … 더함 (CATIA 와 같음). New Drawing = 새 도면 문서 */
  function newDrawingDlg() { newSheetDlg(true); }
  /* 48판: 시트 지우기 — 트리에서 시트 줄을 누른 뒤 Delete 키, 또는 오른쪽 메뉴. 늘 한 번 묻고, 뷰·치수가 있으면 개수를 알려 줌 */
  let selSheet = -1;
  const pagesOf = d0 => (d0 && d0.pages) || ['Sheet.1'];
  function sheetDelAsk(j) {
    const d0 = doc(), pages = (d0 && d0.pages) || ['Sheet.1'], nm = pages[j] || 'Sheet.' + (j + 1);
    if (!live() || !d0) return;
    const one = pages.length < 2;   // 60판: 하나뿐인 시트도 지움(내용을 비움)
    const cur = (d0.page || 0) === j, nv = cur ? (d0.views || []).length : 0, ni = (d0.layers || []).filter(l => l.name !== 'FRAME').reduce((a, l) => a + (l.n || 0), 0);
    dlg('Delete Sheet', `<p style="margin:0">${esc(nm)} 시트를 지웁니다.${one ? ' 시트가 한 장뿐이라 뷰·치수·틀을 모두 지우고 빈 시트로 남깁니다.' : ''}${cur ? (nv || ni > 0 ? ` 이 시트에는 뷰 ${nv}개, 도형·치수 ${ni}개가 있습니다.` : ' 틀만 있는 빈 시트입니다.') : ' 그 안의 뷰·치수도 같이 지워집니다.'}<br>되돌릴 수 없습니다. 지울까요?</p>`,
      [['OK', () => { V.fit = true; selSheet = -1; send({ c: 'sheet_del', i: j }); }], ['Cancel']]);
  }
  /* 트리의 시트 줄 오른쪽 단추 (CATIA: 시트 탭의 메뉴) */
  function sheetMenu(j, pages, x, y) {
    selSheet = j;
    const nm = pages[j] || 'Sheet.' + (j + 1), d0 = doc(), cur = (d0 && d0.page || 0) === j;
    popMenu([{ label: 'Update (원본 3D 에 맞춰 도면 갱신)', key: 'Ctrl+U', fn: updateNow }, { label: 'New Sheet (새 시트 추가)...', fn: () => newSheetDlg() },
      { label: 'Activate Sheet (이 시트 열기)', dis: cur, fn: () => { V.fit = true; GHfit = !!PREF.allSheets; send({ c: 'sheet_go', i: j }); } },
      { label: (PREF.allSheets ? '✓ ' : '') + 'All Sheets Side by Side (모든 시트 나란히 보기)', fn: () => allSheetsToggle() },
      { sep: true },
      { label: 'Sheet Setup (용지·방향·글 크기 배율)...', dis: !cur, fn: frameDlg },
      { label: 'Rename Sheet (시트 이름)...', fn: () => { const d = dlg('Rename Sheet', F.set('Sheet', F.text('sr-n', 'Name (이름)', nm)), [['OK', d => { const v = d.val('sr-n').trim(); if (!v) return false; send({ c: 'sheet_ren', i: j, name: v }); }], ['Cancel']]); requestAnimationFrame(() => { const i = d.querySelector('#sr-n'); if (i) { i.focus(); i.select(); } }); } },
      { label: 'Delete Sheet (시트 지우기)', key: 'Delete', fn: () => sheetDelAsk(j) }], x, y);
  }
  /* 74판 (대표님 12/06 "새 시트에는 척도만"): 용지·방향·투상법·표제란 칸·표제란 양식은 테두리·표제란(Frame) 쪽에서 정함.
     시트 창에는 척도(1:1)와 글·화살 크기 배율만. 용지·방향·투상법은 지금 시트(없으면 마지막에 쓴 값)를 그대로 이어받음 */
  function newSheetDlg(newDoc) {
    if (!live()) return tell('견본 도면입니다. 새 시트 만들기는 엔진이 연결되면 동작합니다');
    const cur = doc(), addSheet = newDoc !== true && cur && !cur.none, sh0 = (cur && cur.sheet) || {};
    dlg(addSheet ? '새 시트 (New Sheet) — ' + cur.name : '새 도면 (New Drawing)',
      F.set('Sheet', kField('1:1') + '<p style="margin:4px 0 0;color:var(--ink-2)">용지 크기·방향·투상법·표제란은 테두리·표제란 단추로 놓을 때 정합니다.</p>'),
      [['OK', d => {
        const o = { paper: sh0.paper || PREF.paper || 'A3', landscape: sh0.landscape != null ? sh0.landscape : PREF.landscape !== false, third: sh0.third != null ? sh0.third : PREF.third !== false }, k = (SCALES.find(s => s[0] === d.val('dv-scale')) || [])[1]; if (k) o.k = k;
        const t = (sh0.title && Object.assign({}, sh0.title)) || { title: 'Drawing', no: '', material: '', author: PREF.author, date: today(), company: PREF.company };
        V.fit = true;
        if (addSheet) return send(Object.assign(o, { c: 'sheet_add', title: t }));
        send({ c: 'new' });
        send(Object.assign(o, { c: 'frame', title: t }));
      }], ['Cancel']], true);
  }
  function stamp2dDlg() {
    if (!ready('2D 컴포넌트 배치 :')) return;
    numDlg('2D 컴포넌트 인스턴스 배치 (Instantiate 2D Component)', '표준 심볼 반지름 (mm)', 6, '도면 위 원하는 위치를 찍으면 중심선 포함 표준 원형 심볼 컴포넌트를 배치합니다.', 1, r => {
      tool = { k: 'stamp2d', r };
      tell('2D 컴포넌트: 배치할 자리를 찍으세요 (Esc = 끝)');
    });
  }
  const genDimsRun = () => { if (ready('자동 치수 생성 :')) send({ c: 'gen_dims' }); };
  /* 풍선 자동: 고른 뷰(없으면 첫 뷰)의 부품마다 풍선. 번호는 부품표와 같은 번호이고 원본이 바뀌면 Update 로 따라감 */
  const genBalloonsRun = () => { if (!ready('풍선 자동 생성 :')) return; const o = { c: 'gen_balloons' }; if (sel && sel.view != null && sel.name) o.view = sel.name; send(o); };
  const bomPeek = (o, f) => { const id = ++seq; waiting[id] = f; send(Object.assign({ c: 'bom_peek', id }, o || {})); };
  const BCOLS = [['no', '번호'], ['name', '품명'], ['qty', '수량'], ['mat', '재질'], ['rem', '비고'], ['size', '외곽 규격']];
  /* 부품표: 번호·품명·수량은 원본에서 자동, 재질·비고는 여기서 적음. 이미 놓인 표는 그 자리에서 다시 만듦 */
  function bomDlg(ed) {
    ed = ed && ed.rec ? ed : null;
    if (!ready('부품표(BOM) :')) return;
    bomPeek(null, r => {
      const cols0 = (r.cols && r.cols.length ? r.cols : ['no', 'name', 'qty', 'mat', 'rem']);
      let per = r.per, rows = r.rows || [];
      const tbl = () => '<table style="border-collapse:collapse;width:100%;font-size:12px"><tr>' + ['번호', '품명', '수량', '재질', '비고'].map(h => '<th style="border:1px solid var(--line,#999);padding:2px 4px;text-align:left">' + h + '</th>').join('') + '</tr>' +
        rows.map((x, k) => '<tr><td style="border:1px solid var(--line,#999);padding:2px 4px">' + esc(x.no) + '</td><td style="border:1px solid var(--line,#999);padding:2px 4px">' + esc(x.name) + '</td><td style="border:1px solid var(--line,#999);padding:2px 4px">' + x.qty + '</td>' +
          '<td style="border:1px solid var(--line,#999);padding:0"><input class="bm-mat" data-k="' + k + '" type="text" value="' + esc(x.mat || '') + '" style="width:100%;box-sizing:border-box;border:0"></td>' +
          '<td style="border:1px solid var(--line,#999);padding:0"><input class="bm-rem" data-k="' + k + '" type="text" value="' + esc(x.rem || '') + '" style="width:100%;box-sizing:border-box;border:0"></td></tr>').join('') + '</table>';
      const d = dlg(r.has ? 'Bill of Material 고치기' : 'Bill of Material (부품표)',
        F.set('Items (품목 — 번호·품명·수량은 원본 3D 에서 자동)', '<div id="bm-tbl" style="max-height:240px;overflow:auto">' + tbl() + '</div>' +
          (r.product ? '' : '<p style="margin:4px 0 0;color:var(--ink-2)">원본이 파트 하나라 한 줄입니다. 조립(Product)을 원본으로 한 도면에서는 부품마다 줄이 생깁니다.</p>')) +
        F.set('Numbering (번호 매기기)', F.radio('bm-per', '번호', ['품목마다 번호 (같은 부품은 한 번호, 수량으로 셈)', '놓인 부품마다 번호 (같은 부품은 "2~3" 처럼 묶어 한 줄)'], per === 'inst' ? 1 : 0)) +
        F.set('Table (표)', '<div class="f"><label>Columns (칸)</label><div>' + BCOLS.map(c => F.chk('bm-c-' + c[0], c[1], cols0.includes(c[0]))).join(' ') + '</div></div>' +
          F.chk('bm-up', '아래에서 위로 쌓기 (제목 줄이 맨 아래, 표제란 위에 놓는 표)', !!r.up) +
          (r.has ? '' : F.chk('bm-bal', '풍선도 같이 넣기 (부품표와 같은 번호)', !!r.product) + (r.views && r.views.length ? F.sel('bm-view', '풍선을 달 뷰', r.views, (sel && sel.view != null && r.views.includes(sel.name)) ? sel.name : r.views[0]) : ''))) +
        '<p style="margin:4px 0 0;color:var(--ink-2)">표는 표제란 위에 놓이고 끌어서 옮길 수 있습니다. 원본에 부품이 늘거나 줄면 Update(Ctrl+U) 때 표와 풍선 번호가 같이 바뀝니다.</p>',
        [['OK', d => {
          const mats = {}, rems = {};
          d.querySelectorAll('.bm-mat').forEach(x => { const row = rows[+x.dataset.k]; if (row && x.value.trim()) mats[row.name] = x.value.trim(); });
          d.querySelectorAll('.bm-rem').forEach(x => { const row = rows[+x.dataset.k]; if (row && x.value.trim()) rems[row.name] = x.value.trim(); });
          const cols = BCOLS.map(c => c[0]).filter(c => d.on('bm-c-' + c)); if (!cols.length) { tell('칸을 하나 이상 고르세요'); return false; }
          sel = null;
          send({ c: 'bom', per: d.pick('bm-per') === 1 ? 'inst' : 'part', cols, up: d.on('bm-up'), mats, rems });
          const bal = d.querySelector('#bm-bal'); if (bal && bal.checked) { const o = { c: 'gen_balloons', per: d.pick('bm-per') === 1 ? 'inst' : 'part' }, vw = d.querySelector('#bm-view'); if (vw) o.view = vw.value; send(o); }
        }], ['Cancel']], true);
      // 번호 매기기를 바꾸면 번호 칸을 다시 받아 보여 줌 (적어 둔 재질·비고는 지킴)
      d.querySelectorAll('input[name="bm-per"]').forEach(x => x.onchange = () => {
        const keepM = {}, keepR = {};
        d.querySelectorAll('.bm-mat').forEach(q => { const row = rows[+q.dataset.k]; if (row) keepM[row.name] = q.value; });
        d.querySelectorAll('.bm-rem').forEach(q => { const row = rows[+q.dataset.k]; if (row) keepR[row.name] = q.value; });
        bomPeek({ per: d.pick('bm-per') === 1 ? 'inst' : 'part' }, r2 => { rows = (r2.rows || []).map(x => Object.assign(x, { mat: keepM[x.name] != null ? keepM[x.name] : x.mat, rem: keepR[x.name] != null ? keepR[x.name] : x.rem })); const t = d.querySelector('#bm-tbl'); if (t) t.innerHTML = tbl(); });
      });
    });
  }
  const bomRun = () => bomDlg();
  /* 시트 제목: 시트 왼쪽 위의 "(풍선 번호) 부품 이름". 번호는 부품표의 그 부품 번호를 따라감 */
  function sheetTitleDlg() {
    if (!ready('시트 제목 :')) return;
    bomPeek(null, r => {
      const st = r.stitle || {}, rows = r.rows || [];
      const d = dlg(r.stitle ? 'Sheet Title 고치기' : 'Sheet Title (시트 제목: 풍선 번호 + 부품 이름)',
        F.set('Sheet Title', '<div class="f"><label for="st-name">Part (부품 이름)</label><input id="st-name" type="text" list="st-list" value="' + esc(st.name || r.tname || '') + '" placeholder="비우면 이 도면이 그리는 부품"><datalist id="st-list">' + rows.map(x => '<option value="' + esc(x.name) + '">' + esc(x.no) + '</option>').join('') + '</datalist></div>' +
          F.chk('st-auto', '번호는 부품표의 번호를 따라감 (자동)', st.auto_no !== false) + F.text('st-no', 'Number (번호, 자동을 끄면 이 값)', st.no || '') + F.text('st-h', 'Height (글 높이, 용지 mm)', st.h || 5, 'number') +
          '<p style="margin:4px 0 0;color:var(--ink-2)">시트 왼쪽 위에 놓이고 끌어서 옮길 수 있습니다. 조립의 부품을 범위로 정해 그린 시트는 그 부품 이름과 번호가 자동으로 들어갑니다.</p>'),
        [['OK', d => { const auto = d.on('st-auto'), h = +d.val('st-h'); const o = { c: 'stitle', name: d.val('st-name').trim(), auto_no: auto, no: auto ? '' : d.val('st-no').trim() }; if (h > 0.5 && h < 100) o.h = h; sel = null; send(o); }], ['Cancel']]);
      requestAnimationFrame(() => { const x = d.querySelector('#st-name'); if (x) x.focus(); });
    });
  }
  /* 기하 공차: 기호 · 공차 값 · 데이텀(최대 3개). 틀과 기호는 계산부(Rust)가 선으로 그림 */
  const GDT = [['Position (위치도)', 'position'], ['Flatness (평면도)', 'flatness'], ['Straightness (진직도)', 'straightness'], ['Circularity (진원도)', 'circularity'], ['Cylindricity (원통도)', 'cylindricity'],
    ['Parallelism (평행도)', 'parallelism'], ['Perpendicularity (직각도)', 'perpendicularity'], ['Angularity (경사도)', 'angularity'], ['Concentricity (동심도)', 'concentricity'], ['Symmetry (대칭도)', 'symmetry'],
    ['Profile of a line (선의 윤곽도)', 'line_profile'], ['Profile of a surface (면의 윤곽도)', 'surface_profile'], ['Circular run-out (원주 흔들림)', 'circular_runout'], ['Total run-out (온 흔들림)', 'total_runout']];
  /* 기하 공차: 여러 줄(복합 공차)을 아래로 쌓음. 줄마다 기호 · 공차 값 · Ø · 데이텀(최대 3개: A · A-B · A B C) */
  let gdtLast = { rows: [{ sym: 0, tol: '0.05', pre: '', refs: '' }], lead: '' };
  /* 49판: 기호 그림 (엔진이 도면에 그리는 모양과 같게, 글꼴에 기대지 않음) · 값 앞 기호 · 지시선 꼴 */
  const GL = (a, b, c, d) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`, GC = r => `<circle cx="0" cy="0" r="${r}"/>`;
  const GSVG = {
    position: GC(6) + GL(-11, 0, 11, 0) + GL(0, -11, 0, 11), flatness: '<polygon points="-10,6 5,6 10,-6 -5,-6"/>', straightness: GL(-10, 0, 10, 0), circularity: GC(8.5),
    cylindricity: GC(5.5) + GL(-11, 9, -3.5, -9) + GL(3.5, 9, 11, -9), parallelism: GL(-9, 9, -1, -9) + GL(1, 9, 9, -9), perpendicularity: GL(-10, 8, 10, 8) + GL(0, 8, 0, -9),
    angularity: GL(10, 7, -10, 7) + GL(-10, 7, 7, -8), concentricity: GC(9) + GC(4.5), symmetry: GL(-10, 0, 10, 0) + GL(-6, -5.5, 6, -5.5) + GL(-6, 5.5, 6, 5.5),
    line_profile: '<path d="M -9.5 4.5 A 9.5 9.5 0 0 1 9.5 4.5"/>', surface_profile: '<path d="M -9.5 4.5 A 9.5 9.5 0 0 1 9.5 4.5 Z"/>',
    circular_runout: GL(-8, 8, 7, -7) + '<polygon points="9,-9 3,-7 7,-3" fill="currentColor"/>',
    total_runout: GL(-10, 8, -1, 8) + GL(-10, 8, 0, -7) + GL(-1, 8, 9, -7) + '<polygon points="1,-9 -3,-4 1,-4" fill="currentColor"/><polygon points="10,-9 6,-4 10,-4" fill="currentColor"/>' };
  const gsvg = key => `<svg width="20" height="20" viewBox="-12 -12 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" style="vertical-align:middle;flex:none">${GSVG[key] || ''}</svg>`;
  const symBtn = i => gsvg(GDT[i][1]) + '<span style="margin-left:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(GDT[i][0]) + '</span><span style="margin-left:auto">▾</span>';
  const GPRE = [['', '없음'], ['Ø', 'Ø'], ['R', 'R'], ['SØ', 'SØ'], ['SR', 'SR']];
  const LEADS = [['', '직선'], ['h', '수평 꺾임 (옆으로 들어감)'], ['v', '수직 꺾임 (위·아래로 들어감)']];
  function symWire(row) {
    const b = row.querySelector('.g-symb'), inp = row.querySelector('.g-sym'); if (!b || b.dataset.w) return; b.dataset.w = '1';
    b.onclick = e => {
      e.preventDefault(); document.querySelectorAll('.g-pop').forEach(x => x.remove());
      const pop = el('div'); pop.className = 'g-pop';
      const r = b.getBoundingClientRect();
      pop.style.cssText = 'position:fixed;z-index:9999;left:' + r.left + 'px;top:' + Math.min(r.bottom, innerHeight - 330) + 'px;background:var(--chrome-2,#eef2f7);color:var(--ink,#0f172a);border:1px solid var(--line,#94a3b8);border-radius:4px;box-shadow:0 4px 14px rgba(0,0,0,.3);padding:3px;display:grid;grid-template-columns:1fr 1fr;gap:1px;max-height:320px;overflow:auto;font:12px ' + UIFONT;
      GDT.forEach((gd, i) => { const it = el('button'); it.type = 'button'; it.style.cssText = 'display:flex;align-items:center;gap:6px;padding:3px 8px;border:0;background:' + (i === +inp.value ? 'var(--sel-bg,#cfe3ff)' : 'transparent') + ';text-align:left;cursor:pointer;color:inherit;white-space:nowrap'; it.innerHTML = gsvg(gd[1]) + esc(gd[0]);
        it.onclick = ev => { ev.preventDefault(); inp.value = i; b.innerHTML = symBtn(i); pop.remove(); }; pop.append(it); });
      document.body.append(pop);
      setTimeout(() => { const off = ev => { if (!pop.contains(ev.target)) { pop.remove(); removeEventListener('pointerdown', off, true); } }; addEventListener('pointerdown', off, true); }, 0);
    };
  }
  const gdtRowHtml = r => `<div class="gdr" style="display:grid;grid-template-columns:minmax(150px,1fr) 58px 70px 90px auto;gap:4px;align-items:center;margin:3px 0">
    <span><button type="button" class="g-symb" title="기하 공차 종류 (기호 그림에서 고르기)" style="display:flex;align-items:center;width:100%;padding:2px 6px">${symBtn(r.sym)}</button><input type="hidden" class="g-sym" value="${r.sym}"></span>
    <select class="g-pre" title="값 앞 기호 (Ø = 원통 공차역, R, 없음)">${GPRE.map(t => `<option value="${t[0]}" ${t[0] === (r.pre || '') ? 'selected' : ''}>${t[1]}</option>`).join('')}</select>
    <input class="g-tol" value="${esc(r.tol)}" title="공차 값">
    <input class="g-ref" value="${esc(r.refs)}" placeholder="A B C" title="데이텀 (최대 3개)">
    <button class="g-del" title="이 줄 지우기">✕</button></div>`;
  function gdtDlg(ed) {
    if (!ed || !ed.rec) ed = null;
    if (!ed && !ready('Geometrical Tolerance :')) return;
    const fromRec = rec => (rec.rows && rec.rows.length ? rec.rows : [{ sym: rec.sym, s: rec.s, refs: rec.refs }]).map(r => { const s0 = String(r.s || ''); const m = /^(SØ|SR|Ø|R)/.exec(s0); return { sym: Math.max(0, GDT.findIndex(g => g[1] === r.sym)), tol: m ? s0.slice(m[1].length) : s0, pre: m ? m[1] : '', refs: r.refs || '' }; });
    const rows0 = ed ? fromRec(ed.rec) : gdtLast.rows;
    const d = dlg(ed ? 'Geometrical Tolerance 고치기' : 'Geometrical Tolerance', F.set('Geometrical Tolerance (기하 공차 · 줄마다 기호 | 앞 기호 | 공차 | 데이텀)', `<div id="dg-rows">${rows0.map(gdtRowHtml).join('')}</div>
      <button id="dg-add" style="margin-top:4px">+ 줄 추가 (Add row)</button>
      <div class="f" style="margin-top:6px"><label for="dg-lead">지시선 꼴</label><select id="dg-lead">${LEADS.map(t => `<option value="${t[0]}" ${t[0] === ((ed ? ed.rec.lead : gdtLast.lead) || '') ? 'selected' : ''}>${t[1]}</option>`).join('')}</select></div>
      <p style="margin:4px 0 0;color:var(--ink-2)">줄은 아래로 쌓입니다(복합 공차). 데이텀 예: A · A-B · A B C. 공차를 줄 곳과 틀을 둘 자리를 차례로 찍습니다.</p>`),
      [['OK', d => {
        const rows = [...d.querySelectorAll('.gdr')].map(r => ({ sym: +r.querySelector('.g-sym').value || 0, tol: r.querySelector('.g-tol').value.trim(), pre: r.querySelector('.g-pre').value, refs: r.querySelector('.g-ref').value.trim().toUpperCase() })).filter(r => r.tol);
        if (!rows.length) { tell('공차 값을 적어 주세요'); return false; }
        const lead = d.querySelector('#dg-lead').value;
        gdtLast = { rows, lead };
        const out = rows.map(r => ({ sym: GDT[r.sym][1], s: (r.pre || '') + r.tol, refs: r.refs }));
        if (ed) { sel = null; send({ c: 'redim', i: ed.i, set: { rows: out, s: out[0].s, sym: out[0].sym, refs: out[0].refs, lead } }); return; }
        sel = null; tool = { k: 'note', kind: 'gdt', s: out[0].s, o: { sym: out[0].sym, refs: out[0].refs, rows: out, lead } }; tell(NOTE.gdt[0]); need();
      }], ['Cancel']], true);
    const box = d.querySelector('#dg-rows');
    const wireDel = () => box.querySelectorAll('.g-del').forEach(b => { b.onclick = e => { e.preventDefault(); if (box.children.length > 1) b.closest('.gdr').remove(); }; });
    d.querySelector('#dg-add').onclick = e => { e.preventDefault(); if (box.children.length >= 6) return tell('기하 공차는 6줄까지 쌓을 수 있습니다'); box.insertAdjacentHTML('beforeend', gdtRowHtml({ sym: 0, tol: '', pre: '', refs: '' })); wireDel(); symWire(box.lastElementChild); const t = box.lastElementChild.querySelector('.g-tol'); if (t) t.focus(); };
    wireDel(); box.querySelectorAll('.gdr').forEach(symWire);
    requestAnimationFrame(() => { const x = d.querySelector('.g-tol'); if (x) x.select(); });
  }
  function chamferDlg() {
    if (!ready('Chamfer :')) return;
    const d = dlg('Chamfer', F.set('Chamfer', F.text('dh-1', 'Length 1 (길이 1, mm)', 2, 'number') + F.text('dh-2', 'Length 2 (길이 2, 비우면 같게)', '', 'number') + '<p style="margin:0;color:var(--ink-2)">두 선을 남길 쪽에서 차례로 찍습니다. 길이 1 은 첫 선, 길이 2 는 둘째 선에서 깎는 길이입니다.</p>'),
      [['OK', d => { const d1 = +d.val('dh-1'), raw = d.val('dh-2').trim(), d2 = raw === '' ? d1 : +raw; if (!(d1 > 0) || !(d2 > 0)) { tell('값을 다시 적어 주세요'); return false; }
        sel = null; tool = { k: 'chamfer', d1, d2, i1: null }; tell('Chamfer : 첫 선을 남길 쪽에서 찍으세요 (Esc = 끝)'); need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dh-1'); if (x) x.select(); });
  }
  const arrowTool = () => { if (ready('Arrow :')) noteTool('arrow'); };
  /* ───── 주기 블록 (대표님 12/05): 제목 + 번호 항목 + "- " 딸린 줄. 한 덩어리로 옮기고 두 번 눌러 고침.
     자주 쓰는 문구 모음(이 기기에 저장, 파일로 내보내기·가져오기), 시트·도면 사이 Ctrl+C / Ctrl+V, 바깥에서 복사한 글 붙여넣기 ───── */
  let NLIB = [];   // [{ name, title, text }]
  idb('readonly', st => st.get('notelib')).then(v => { if (Array.isArray(v)) NLIB = v.filter(x => x && x.name); }).catch(() => { /* 저장소를 못 쓰면 없이 */ });
  const nlibSave = () => idb('readwrite', st => st.put(NLIB, 'notelib')).catch(() => { /* 이번에만 */ });
  function notesDlg(ed) {
    const pre = ed && ed.text != null ? ed : null; ed = ed && ed.rec ? ed : null;
    if (!ed && !ready('Notes :')) return;
    const o0 = (ed && ed.rec) || {};
    const libOpts = () => '<option value="">(문구 모음에서 고르기)</option>' + NLIB.map((x, k) => '<option value="' + k + '">' + esc(x.name) + '</option>').join('');
    const d = dlg(ed ? 'Notes 고치기' : 'Notes (주기)', F.set('Notes (주기 블록)', F.text('nb-title', 'Title (제목)', o0.title != null ? o0.title : (pre && pre.title) || '주기') +
        '<p style="margin:0 0 4px;color:var(--ink-2)">한 줄이 한 항목입니다. 번호는 자동으로 붙습니다. "- " 로 시작하면 번호 없이 들여 쓴 딸린 줄입니다. 빈 줄은 간격입니다.</p>' +
        '<textarea id="nb-t" rows="8" style="width:100%;box-sizing:border-box;font:12px var(--mono)" placeholder="도시되지 않은 모서리는 C0.5 로 모따기할 것.&#10;- 날카로운 모서리 제거&#10;일반 공차는 KS B ISO 2768-m 을 따른다."></textarea>' +
        F.chk('nb-num', 'Numbering (번호 자동: 1. 2. 3.)', o0.num !== false) + F.text('nb-wrap', 'Width (줄 바꿈 너비, 용지 mm · 비우면 줄 바꿈 없음)', o0.wrap || '', 'number')) +
      F.set('Phrase Library (자주 쓰는 문구 모음)', '<div class="f"><label for="nb-lib">모음</label><select id="nb-lib">' + libOpts() + '</select></div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px"><button id="nb-add">고른 문구를 아래에 넣기</button><button id="nb-rep">고른 문구로 바꾸기</button><button id="nb-del">모음에서 지우기</button></div>' +
        '<div class="f" style="margin-top:6px"><label for="nb-name">이름</label><input id="nb-name" type="text" placeholder="모음에 저장할 이름 (예: 가공품 기본 주기)"></div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px"><button id="nb-save">지금 글을 모음에 저장</button><button id="nb-exp">모음 내보내기 (파일)</button><button id="nb-imp">모음 가져오기 (파일)...</button></div>'),
      [['OK', d => {
        const lines = d.val('nb-t').replace(/\r/g, '').split('\n'); while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
        const title = d.val('nb-title').trim(); if (!lines.some(l => l.trim()) && !title) { tell('주기 글을 적어 주세요'); return false; }
        const w = +d.val('nb-wrap'), o = { title, lines, num: d.on('nb-num'), wrap: w > 0 ? w : null };
        if (ed) { sel = null; return void send({ c: 'redim', i: ed.i, set: o }); }
        sel = null; tool = { k: 'note', kind: 'notes', o };
        tell('Notes : 주기 블록의 왼쪽 위 귀를 둘 자리를 찍으세요 (Esc = 그만)');
      }], ['Cancel']], true);
    const ta = d.querySelector('#nb-t'), lib = d.querySelector('#nb-lib'), ti = d.querySelector('#nb-title'), nm = d.querySelector('#nb-name');
    ta.value = o0.lines ? o0.lines.join('\n') : (pre ? pre.text : '');
    const pickL = () => NLIB[+lib.value], relib = () => { lib.innerHTML = libOpts(); };
    const B = (id, f) => { const b = d.querySelector(id); if (b) b.onclick = e => { e.preventDefault(); f(); }; };
    B('#nb-add', () => { const x = lib.value !== '' && pickL(); if (!x) return tell('모음에서 문구를 고르세요'); ta.value = (ta.value.trim() ? ta.value.replace(/\s+$/, '') + '\n' : '') + x.text; });
    B('#nb-rep', () => { const x = lib.value !== '' && pickL(); if (!x) return tell('모음에서 문구를 고르세요'); ta.value = x.text; if (x.title != null) ti.value = x.title; });
    B('#nb-del', () => { const x = lib.value !== '' && pickL(); if (!x) return tell('모음에서 문구를 고르세요'); NLIB.splice(NLIB.indexOf(x), 1); nlibSave(); relib(); tell('모음에서 지웠습니다: ' + x.name); });
    B('#nb-save', () => { const n = nm.value.trim() || ti.value.trim(); if (!n || !ta.value.trim()) return tell('이름과 글을 적어 주세요'); const k = NLIB.findIndex(x => x.name === n), it = { name: n, title: ti.value.trim(), text: ta.value.replace(/\s+$/, '') }; if (k >= 0) NLIB[k] = it; else NLIB.push(it); nlibSave(); relib(); lib.value = String(k >= 0 ? k : NLIB.length - 1); tell('문구 모음에 저장했습니다: ' + n); });
    B('#nb-exp', () => { if (!NLIB.length) return tell('모음이 비어 있습니다'); download('notes_library.json', 'application/json', new TextEncoder().encode(JSON.stringify({ sw_notes: 1, list: NLIB }, null, 1))); });
    B('#nb-imp', () => { const i = el('input'); i.type = 'file'; i.accept = '.json,.txt'; i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const t = await f.text(); let add = []; try { const o = JSON.parse(t); add = (o.list || o || []).filter(x => x && x.name && x.text != null); } catch (_) { add = [{ name: f.name.replace(/\.[^.]+$/, ''), title: '주기', text: t.trim() }]; } add.forEach(x => { const k = NLIB.findIndex(y => y.name === x.name); if (k >= 0) NLIB[k] = x; else NLIB.push(x); }); nlibSave(); relib(); tell('문구 ' + add.length + '개를 모음에 가져왔습니다'); } catch (e2) { tell('파일을 읽지 못했습니다'); } }; i.click(); });
    requestAnimationFrame(() => { ta.focus(); });
  }
  /* 주기·표 복사·붙여넣기: 기록(다시 만들 명령)을 통째로. 다른 시트·다른 도면에서도 붙음 (이 기기 안) */
  let NCLIP = null;
  function noteCopy(rec) {
    const o = Object.assign({}, rec); ['c', 't', 'p', 'a', '_bb', 'id', 'k'].forEach(x => delete o[x]);
    NCLIP = o; try { localStorage.setItem('sw_noteclip', JSON.stringify(o)); } catch (_) { /* 이 창에서만 */ }
    const plain = o.kind === 'notes' ? [o.title].concat(o.lines || []).filter(x => x != null).join('\n') : (o.cells || []).map(r => r.join('\t')).join('\n');
    try { navigator.clipboard && navigator.clipboard.writeText(plain).catch(() => {}); } catch (_) { /* 안쪽 복사본으로 붙음 */ }
    NCLIP.plain = plain;
    tell((o.kind === 'notes' ? '주기 블록' : '표') + '을 복사했습니다 — 다른 시트나 도면에서 Ctrl+V 로 붙입니다');
  }
  function notePaste() {
    let o = NCLIP; if (!o) { try { o = JSON.parse(localStorage.getItem('sw_noteclip') || 'null'); } catch (_) { o = null; } }
    if (!o || !ready('Paste :')) return false;
    const o2 = Object.assign({}, o); delete o2.plain; const kind = o2.kind; delete o2.kind;
    sel = null; tool = { k: 'note', kind, o: o2 }; need();
    tell((kind === 'notes' ? '주기 블록' : '표') + ' 붙여넣기 : 왼쪽 위 귀를 둘 자리를 찍으세요 (Esc = 그만)'); return true;
  }
  /* 바깥에서 복사한 글(Ctrl+V): 주기 창을 그 글로 채워 엶. 안에서 복사한 주기·표면 그대로 붙임 */
  function pasteText(t) {
    t = String(t || '').replace(/\r/g, '');
    if (!t.trim() || /^\s*\{\s*"sw2d"/.test(t)) return notePaste();
    if (NCLIP && NCLIP.plain === t) return notePaste();
    if (!ready('Paste :')) return false;
    notesDlg({ text: t.trim(), title: '주기' }); return true;
  }
  window.drwPasteText = pasteText;
  addEventListener('paste', e => { if (!isDraft() || (e.target && e.target.matches && e.target.matches('input,select,textarea'))) return; const t = e.clipboardData && e.clipboardData.getData('text'); if (pasteText(t)) e.preventDefault(); });
  function tableDlg(ed) {
    ed = ed && ed.rec ? ed : null;
    if (!ed && !ready('Table :')) return;
    const o0 = (ed && ed.rec) || {};
    const d = dlg(ed ? 'Table 고치기' : 'Table', F.set('Size', F.text('db-r', 'Rows (행)', o0.rows || 3, 'number') + F.text('db-c', 'Columns (열)', o0.cols || 3, 'number') + F.text('db-w', 'Column width (칸 너비, mm)', o0.cw || 25, 'number') + F.text('db-h', 'Row height (줄 높이, mm)', o0.rh || 8, 'number')) +
      F.set('Contents', '<p style="margin:0 0 4px;color:var(--ink-2)">한 줄이 한 행입니다. 칸은 쉼표(,)나 탭으로 나눕니다. 비워 두어도 됩니다.</p><textarea id="db-t" rows="5" style="width:100%;box-sizing:border-box;font:12px var(--mono)" placeholder="번호,품명,수량&#10;1,BASE,1"></textarea>'),
      [['OK', d => {
        const cells = d.val('db-t').split('\n').filter(l => l.trim()).map(l => l.split(/[,\t]/).map(x => x.trim()));
        const rows = Math.max(1, Math.min(60, Math.round(+d.val('db-r')) || 1, 60), cells.length), cols = Math.max(1, Math.min(30, Math.round(+d.val('db-c')) || 1), cells.reduce((m, r) => Math.max(m, r.length), 0));
        const o = { rows: Math.min(60, rows), cols: Math.min(30, cols), cw: Math.max(1, +d.val('db-w') || 25), rh: Math.max(1, +d.val('db-h') || 8), cells };
        if (ed) { sel = null; return void send({ c: 'redim', i: ed.i, set: o }); }
        sel = null; tool = { k: 'note', kind: 'table', o };
        tell('Table : 표의 왼쪽 위 귀를 둘 자리를 찍으세요 (Esc = 그만)');
      }], ['Cancel']]);
    requestAnimationFrame(() => { const t = d.querySelector('#db-t'); if (t && o0.cells) t.value = o0.cells.map(r => r.join(', ')).join('\n'); const x = d.querySelector(ed ? '#db-t' : '#db-r'); if (x) { x.focus(); if (x.select) x.select(); } });
  }
  const noteMenu = () => [{ label: 'Notes (주기 블록: 번호 항목·문구 모음)...', fn: () => notesDlg() }, { label: 'Paste Notes / Table (복사한 주기·표 붙여넣기)', key: 'Ctrl+V', fn: () => { if (!notePaste()) tell('복사해 둔 주기·표가 없습니다'); } }, { label: 'Text (글)...', fn: textDlg }, { label: 'Text with Leader (지시선 글)...', fn: leaderDlg }, { label: 'Balloon (풍선)...', fn: balloonDlg }, { label: 'Bill of Material (부품표: 재질·번호 묶음)...', fn: () => bomDlg() }, { label: 'Generate Balloons (풍선 자동: 부품표 번호)', fn: () => genBalloonsRun() }, { label: 'Sheet Title (시트 제목: 풍선 번호 + 부품 이름)...', fn: () => sheetTitleDlg() },
    { label: 'Datum Feature (데이텀)...', fn: datumDlg }, { label: 'Geometrical Tolerance (기하 공차)...', fn: gdtDlg }, { label: 'Roughness Symbol (표면 거칠기)...', fn: roughDlg }, { label: 'Table (표)...', fn: tableDlg },
    { sep: true }, { label: 'Center Line (중심선)', fn: clTool }, { label: 'Arrow (화살표)', fn: arrowTool }];
  /* ───── 계산부 고치기 도구: Trim · Corner · Offset · Symmetry · Area Fill · Detail View · 연속 치수 ───── */
  const MDIM = { chained: 'Chained Dimensions (연속 치수)', stacked: 'Stacked Dimensions (병렬 치수)', cumulated: 'Cumulated Dimensions (누진 치수)' };
  function mdimTool(kind) { if (!ready(MDIM[kind] + ' :')) return; sel = null; tool = { k: 'mdim', kind, pts: [], step: 0 }; tell(MDIM[kind] + ' : 첫 점(기준)을 찍으세요 — 둘째 점, 치수선 자리 차례이고 그 뒤로는 찍는 대로 이어집니다 (Esc = 끝)'); need(); }
  function mdimNext() { tool.step = 1; tell(MDIM[tool.kind] + ' : 치수선을 둘 자리를 찍으세요 (옆이면 세로 치수, 위아래면 가로 치수)'); need(); }
  function trimTool() { if (!ready('Trim :')) return; sel = null; tool = { k: 'trim' }; tell('Trim 켜짐 : 선 위에 마우스를 올리면 잘려 나갈 토막이 빨갛게 보입니다. 누르면 그 토막을 지웁니다 (Esc = 끝)'); need(); }
  function numDlg(title, label, def, hint, min, go) {
    if (!ready(title + ' :')) return;
    const d = dlg(title, F.set(title, F.text('dm-v', label, def, 'number') + (hint ? '<p style="margin:0;color:var(--ink-2)">' + esc(hint) + '</p>' : '')),
      [['OK', d => { const x = +d.val('dm-v'); if (!isFinite(x) || x < min) { tell('값을 다시 적어 주세요'); return false; } sel = null; go(x); need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dm-v'); if (x) x.select(); });
  }
  const cornerDlg = () => numDlg('Corner', 'Radius (반지름, mm)', 5, '0 이면 뾰족한 모서리로 잇습니다. 두 선을 남길 쪽에서 찍습니다.', 0, r => { tool = { k: 'corner', r, i1: null }; tell('Corner : 첫 선을 남길 쪽에서 찍으세요 (Esc = 끝)'); });
  const offsetDlg = () => numDlg('Offset', 'Distance (거리, mm)', 10, '선·원·호를 찍고, 띄울 쪽을 찍습니다.', 1e-6, d => { tool = { k: 'off', d, i: null }; tell('Offset : 띄울 선·원·호를 찍으세요 (Esc = 끝)'); });
  /* 45판: 상세도 = 옛 Clipping View 처럼 범위를 그려서 정하고, 배율만 창에서 고름 (Clipping View 는 없앰 — "원래 크기"가 그 역할) */
  let DETSC = 2;
  const scaleOf = t => { t = String(t).trim(); const m = /^([\d.]+)\s*[:\/]\s*([\d.]+)$/.exec(t); const x = m ? +m[1] / +m[2] : +t; return isFinite(x) && x >= 1e-3 ? x : null; };
  function detailDlg() {
    if (!ready('Detail View :')) return;
    closeFV(); sel = null;
    const k = (doc() || {}).k || 1, same = Math.round(1e6 / k) / 1e6;
    const t = tool = { k: 'det', step: 0, real: DETSC, scale: DETSC * k };
    const pane = fvPane('<b>Detail View (상세도)</b><div style="margin:4px 0 6px">도면에서 중심을 찍고, 범위(원)의 가장자리를 찍고, 둘 자리를 찍습니다.</div>' +
      '<div>배율 <input id="dt-sc" type="text" style="width:70px" value="' + DETSC + '"> <span style="color:var(--ink-2)">2 = 2:1, 0.5 또는 1:2</span></div>' +
      '<div style="margin-top:4px"><button data-s="' + same + '">원래 크기</button> <button data-s="2">2:1</button> <button data-s="4">4:1</button> <button data-s="5">5:1</button> <button data-s="10">10:1</button></div>' +
      '<div style="margin-top:8px;display:flex;gap:6px;justify-content:flex-end"><button id="dt-x">Cancel</button></div>');
    const inp = pane.querySelector('#dt-sc');
    const set = x => { if (x == null) return; DETSC = x; t.real = x; t.scale = x * k; need(); };
    inp.oninput = () => set(scaleOf(inp.value));
    inp.onkeydown = e => e.stopPropagation();
    pane.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { inp.value = b.dataset.s; set(+b.dataset.s); });
    pane.querySelector('#dt-x').onclick = () => { tool = null; closeFV(); need(); tell('Detail View 를 그만두었습니다'); };
    FV = { pane, unsub: null, det: true };
    tell('Detail View : 크게 볼 곳의 중심을 찍으세요 (Esc = 그만)'); need();
  }
  const clipTool = detailDlg;
  /* 절단선 방향 맞춤: 창에 각도를 적었으면 그 각도, 아니면 마우스 방향을 수평·수직·45° 가운데 가까운 쪽으로 (Ctrl = 자유 각도). 뷰를 가로지르는 두 끝점을 돌려줌 */
  function cutLine(t, q, free) {
    let a = t.ang;
    if (a == null) { a = Math.atan2(q[1] - t.p1[1], q[0] - t.p1[0]) * 180 / Math.PI; if (!free) a = Math.round(a / 45) * 45; }
    a = ((a % 180) + 180) % 180; const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
    const e = [Math.abs(c) < 1e-9 ? 0 : c, Math.abs(s) < 1e-9 ? 0 : s], r = doc().views[t.v].r, m = 8, ts = [];
    if (e[0]) ts.push((r[0] - m - t.p1[0]) / e[0], (r[2] + m - t.p1[0]) / e[0]);
    if (e[1]) ts.push((r[1] - m - t.p1[1]) / e[1], (r[3] + m - t.p1[1]) / e[1]);
    const neg = ts.filter(x => x < 0), pos = ts.filter(x => x > 0), t0 = neg.length ? Math.max(...neg) : -20, t1 = pos.length ? Math.min(...pos) : 20;
    return { ang: a, line: [[t.p1[0] + e[0] * t0, t.p1[1] + e[1] * t0], [t.p1[0] + e[0] * t1, t.p1[1] + e[1] * t1]] };
  }
  function brokenTool() {
    if (!ready('Broken View :')) return;
    closeFV(); tool = { k: 'brk', v: sel && sel.view != null ? sel.view : null }; sel = sel && sel.view != null ? sel : null;
    tell('Broken View : 끊을 뷰 위에서 잘라 낼 띠의 한쪽 끝을 찍으세요 (가로로 벌려 찍으면 세로 띠, 세로로 벌리면 가로 띠 · Esc = 그만)'); need();
  }
  /* Section View (대표님 12/05): 창 없이 뷰 위에 절단선을 바로 긋는다 — 한 점, 방향(수평·수직 맞춤), 둘 자리 */
  // 65판: 꺾인 절단선 — 다음 점을 앞 점에서 수평·수직으로 맞춤 (Ctrl = 그대로)
  const secSnap = (t, q) => { const a = t.prof[t.prof.length - 1]; if (!a || t.free) return q; return Math.abs(q[0] - a[0]) >= Math.abs(q[1] - a[1]) ? [q[0], a[1]] : [a[0], q[1]]; };
  function secProfEnd() { const t = tool; if (!t || t.k !== 'cutl' || !t.prof) return; if (t.prof.length < 2) return tell('Section View : 절단선의 점을 두 개 이상 찍어 주세요'); t.pdone = true; tell('Section View : 단면도를 둘 자리를 찍으세요. 둔 쪽에서 본 단면이 되고, 절단선을 그은 뷰와 자리가 맞춰집니다'); need(); }
  window.__drwSecEnd = secProfEnd;
  function sectionTool() {
    if (!ready('Section View :')) return;
    closeFV(); sel = null; tool = { k: 'cutl', hatch: true };
    const t = tool, pane = fvPane('<b>Section View</b><div style="margin:4px 0 6px">① 자를 뷰 위에서 절단선이 지날 자리를 찍고 ② 방향(수평·수직)을 찍은 뒤 ③ 단면도를 둘 자리를 찍으세요.</div>' +
      '<div>절단선 각도 <input id="sc-a" type="number" step="any" style="width:70px" placeholder="마우스"> ° <button data-a="0">0</button> <button data-a="45">45</button> <button data-a="90">90</button> <button data-a="135">135</button> <button data-a="">마우스</button></div>' +
      '<label style="display:block;margin-top:4px"><input id="sc-h" type="checkbox" checked> Hatching (빗금)</label>' +
      '<label style="display:block;margin-top:4px"><input id="sc-p" type="checkbox"> 꺾인 절단선 (프로파일처럼 여러 점 찍기, 수평·수직)</label><div id="sc-pe" style="display:none;margin-top:4px"><button id="sc-e">절단선 끝 → 둘 자리 찍기</button> <span style="color:var(--ink-2)">(Enter·같은 점 다시 찍기도 됨)</span></div>' +
      '<div style="margin-top:8px;display:flex;gap:6px;justify-content:flex-end"><button id="sc-d">값으로 넣기...</button><button id="sc-x">Cancel</button></div>');
    pane.querySelector('#sc-h').onchange = e => { t.hatch = e.target.checked; };
    pane.querySelector('#sc-p').onchange = e => { t.prof = e.target.checked ? [] : null; t.p1 = null; t.line = null; t.pdone = false; pane.querySelector('#sc-pe').style.display = e.target.checked ? 'block' : 'none'; tell(e.target.checked ? 'Section View : 꺾인 절단선의 첫 점을 뷰 위에 찍으세요. 찍는 대로 수평·수직으로 이어지고, 같은 점을 다시 찍거나 Enter 로 끝냅니다' : 'Section View : 자를 뷰 위에서 절단선이 지날 자리를 찍으세요'); need(); };
    pane.querySelector('#sc-e').onclick = () => secProfEnd();
    const ai = pane.querySelector('#sc-a'), setA = () => { const x = parseFloat(ai.value); t.ang = isFinite(x) ? x : null; if (t.line && t.p1) t.line = cutLine(t, cur || t.p1, false).line; need(); };
    ai.oninput = setA; ai.onkeydown = e => e.stopPropagation();
    pane.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { ai.value = b.dataset.a; setA(); });
    pane.querySelector('#sc-d').onclick = () => { tool = null; closeFV(); need(); sectionDlg(); };
    pane.querySelector('#sc-x').onclick = () => { tool = null; closeFV(); need(); tell('Section View 를 그만두었습니다'); };
    FV = { pane, unsub: null, sec: true };
    tell('Section View : 자를 뷰 위에서 절단선이 지날 자리를 찍으세요 (Esc = 그만)'); need();
  }
  /* 보조 투상도 안내: e = 기준선 방향, o = 수직 방향, foot = 마우스를 수직 안내선 위로 내린 자리 */
  function auxGuide(t, p) {
    const a = t.ang * Math.PI / 180, e = [Math.cos(a), Math.sin(a)], o = [-e[1], e[0]], m = t.mid;
    const d = p ? (p[0] - m[0]) * o[0] + (p[1] - m[1]) * o[1] : 0;
    return { e, o, m, foot: [m[0] + o[0] * d, m[1] + o[1] * d] };
  }
  function auxPane(t) {
    closeFV();
    const pane = fvPane('<b>Auxiliary View</b><div style="margin:4px 0 6px">찍은 선이 기준선입니다. 점선(기준선에 수직)을 따라 놓을 자리를 도면에서 누르세요.</div>' +
      '<div>기준선 각도 <input id="ax-ang" type="number" step="any" style="width:80px" value="' + t.ang + '"> °</div>' +
      '<div style="margin-top:4px">빠른 각도: <button data-a="0">0</button> <button data-a="30">30</button> <button data-a="45">45</button> <button data-a="60">60</button> <button data-a="90">90</button> <button data-a="line">찍은 선</button></div>' +
      '<label style="display:block;margin-top:6px"><input id="ax-snap" type="checkbox" checked> 수직 방향으로 맞춰 놓기 (투영 정렬)</label>' +
      '<div style="margin-top:8px;display:flex;gap:6px;justify-content:flex-end"><button id="ax-x">Cancel</button></div>');
    const line0 = t.ang, inp = pane.querySelector('#ax-ang');
    const set = v => { if (!isFinite(v)) return; t.ang = v; need(); };
    inp.oninput = () => set(parseFloat(inp.value));
    inp.onkeydown = e => e.stopPropagation();
    pane.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const v = b.dataset.a === 'line' ? line0 : +b.dataset.a; inp.value = v; set(v); });
    pane.querySelector('#ax-snap').onchange = e => { t.snap = e.target.checked; need(); };
    pane.querySelector('#ax-x').onclick = () => { tool = null; closeFV(); need(); tell('Auxiliary View 를 그만두었습니다'); };
    FV = { pane, unsub: null, aux: true };
  }
  function auxTool() { if (!ready('Auxiliary View :')) return; sel = null; tool = { k: 'aux', i: null }; tell('Auxiliary View : 뷰 안의 곧은 선(기울어진 모서리)을 찍으세요 (Esc = 그만)'); need(); }
  const breakoutDlg = () => numDlg('Breakout View', 'Cut depth (자르는 깊이, %)', 50, '0 = 보는 사람 쪽 끝, 100 = 먼 쪽 끝. 뷰 위에 닫힌 테두리의 점들을 찍고 Enter 로 닫습니다.', 0, t => { tool = { k: 'poly', pts: [], depth: Math.min(100, t) / 100 }; tell('Breakout View : 정면도·평면도·측면도 위에 속을 볼 테두리의 점들을 찍으세요 (Esc = 그만)'); });
  function polyDone() { const t = tool; if (t.done) return t.done(t.pts); tool = null; tell('부분 단면을 만드는 중…'); send({ c: 'breakout', pts: t.pts, depth: t.depth, n: D.n }); need(); }
  function viewScaleDlg() {
    if (!ready('Scale :')) return;
    if (!sel || sel.view == null) return tell('Scale : 먼저 축척을 바꿀 뷰를 고르세요 (뷰의 빈 곳이나 트리의 뷰 이름을 누름)');
    const vi = sel.view;
    const d = dlg('View Scale', F.set('View Scale', F.text('dm-v', 'Factor (배율, 2 = 두 배)', 2, 'number') + '<p style="margin:0;color:var(--ink-2)">고른 뷰만 키우거나 줄입니다. 치수 값은 실제 치수 그대로입니다. 도면 전체 축척은 Frame and Title Block 창에서 바꿉니다.</p>'),
      [['OK', d => { const f = +d.val('dm-v'); if (!isFinite(f) || f <= 0 || f === 1) { tell('1 이 아닌 0 보다 큰 배율을 적어 주세요'); return false; } send({ c: 'vscale', v: vi, f, n: D.n }); sel = null; need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#dm-v'); if (x) x.select(); });
  }
  function symTool() { const it = needSel('Symmetry'); if (!it) return; tool = { k: 'sym', i: it.i, n: D.n, ids: idsOf(it) }; tell('Symmetry : 대칭 축이 될 곧은 선을 찍으세요 (Esc = 그만)'); need(); }
  function fillDlg() {
    if (!ready('Area Fill :')) return;
    const d = dlg('Area Fill', F.set('Hatching', F.text('df-a', 'Angle (각도, deg)', 45, 'number') + F.text('df-g', 'Pitch (간격, mm)', 3, 'number') + '<p style="margin:0;color:var(--ink-2)">선으로 둘러싸인 곳의 안쪽을 찍습니다. 안에 든 구멍은 비웁니다.</p>'),
      [['OK', d => { const a = +d.val('df-a'), gp = +d.val('df-g'); if (!isFinite(a) || !isFinite(gp) || gp < .05) { tell('값을 다시 적어 주세요'); return false; } sel = null; tool = { k: 'fill', ang: a, gap: gp }; tell('Area Fill : 빗금을 넣을 닫힌 영역의 안쪽을 찍으세요 (Esc = 끝)'); need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#df-a'); if (x) x.select(); });
  }
  const modMenu = () => [{ label: 'Trim (잘라 내기)', fn: trimTool }, { label: 'Corner (모서리 둥글게)...', fn: cornerDlg }, { label: 'Chamfer (모따기)...', fn: chamferDlg }, { label: 'Offset (띄운 선)...', fn: offsetDlg }, { label: 'Area Fill (영역 빗금)...', fn: fillDlg },
    { sep: true }, { label: 'Translate (옮기기·복사)...', fn: moveDlg }, { label: 'Rotate (돌리기·복사)...', fn: rotDlg }, { label: 'Scale (크기 조절)...', fn: scaleDlg }, { label: 'Symmetry (대칭 이동·복사)', fn: symTool }, { label: 'Pattern (사각·원형 배열)...', fn: patternDlg }];
  const later = (name, why) => () => tell(name + ' : ' + (why || '계산부가 준비되면 연결됩니다'));
  /* 뷰: 빈 곳을 찍으면 그 뷰를 고름. 고른 뷰는 끌어 옮기고 Delete 로 지움 */
  function viewAt(p) { const d = doc(), vs = d && d.views || [], m = 4 * ((d || {}).k || 1); for (let i = 0; i < vs.length; i++) { const r = vs[i].r; if (p[0] >= r[0] - m && p[0] <= r[2] + m && p[1] >= r[1] - m && p[1] <= r[3] + m) return i; } return -1; }
  /* 뷰 테두리(점선 틀) 둘레나 아래 이름 자리를 눌렀는가 → 그 뷰 번호 */
  function viewEdgeAt(p) {
    const d = doc(), vs = d && d.views || [], k = (d || {}).k || 1, m = 4 * k, t = Math.max(2.5 * k, 6 / V.s);
    for (let i = 0; i < vs.length; i++) {
      const r = vs[i].r, x0 = r[0] - m, y0 = r[1] - m, x1 = r[2] + m, y1 = r[3] + m;
      const inX = p[0] >= x0 - t && p[0] <= x1 + t, inY = p[1] >= y0 - t && p[1] <= y1 + t;
      const nearEdge = inX && inY && (Math.abs(p[0] - x0) < t || Math.abs(p[0] - x1) < t || Math.abs(p[1] - y0) < t || Math.abs(p[1] - y1) < t);
      if (nearEdge) return i;   // 이름 글은 글로 고름 (두 번 누르면 고치기, Delete 로 지우기) — CATIA 처럼
    }
    return -1;
  }
  function alignItem(i) { const vw = (doc() && doc().views || [])[i]; if (!vw || (vw.kind !== 1 && vw.kind !== 2)) return []; return [vw.free ? { label: 'Align with Reference View (정면도에 다시 정렬)', fn: () => { send({ c: 'vfree', v: i, free: false }); } } : { label: 'Position Independently (정렬 풀기: 기준 뷰와 따로 놓기)', fn: () => { send({ c: 'vfree', v: i, free: true }); } }]; }
  function selViews() { return sel && sel.view != null ? (sel.views && sel.views.length ? sel.views : [sel.view]) : []; }
  function selView(i, add) {
    const vw = (doc() && doc().views || [])[i]; if (!vw) return;
    if (add && sel && sel.view != null) {   // 75판 (대표님 12/06): Ctrl + 누르기 = 뷰 더하기·빼기 (트리·화면), 끌면 한꺼번에 옮김
      const l = selViews().slice(), j = l.indexOf(i);
      if (j >= 0) l.splice(j, 1); else l.push(i);
      sel = l.length ? { view: j >= 0 ? l[0] : i, views: l } : null; tool = null; tree(); need();
      return tell(l.length ? '뷰 ' + l.length + '개를 골랐습니다 (끌면 한꺼번에 옮김, Ctrl + 누르기 = 더하기·빼기)' : '고른 것 없음');
    }
    sel = { view: i }; tool = null; tree(); need(); tell(vnm(vw.name) + ' 뷰를 골랐습니다 (끌면 옮기기' + (vw.free || vw.kind === 0 || vw.kind === 3 ? '' : vw.kind === 1 ? ' · 정면도에 정렬되어 세로로만' : ' · 정면도에 정렬되어 가로로만') + ', Delete = 뷰 지우기)'); }
  function hidSel() { if (!live()) return tell('견본 도면입니다. 엔진이 연결되면 동작합니다'); if (!sel || !D || sel.view != null) return tell('Hidden / Visible Line : 먼저 제품 선을 고르세요'); send({ c: 'hid', i: sel.i, n: D.n }); sel = null; need(); }
  function delSel() { if (!sel || !D) return; if (sel.gv && sel.gv.length) tell('상자로 고른 뷰는 지우지 않았습니다 — 뷰는 뷰를 골라 Delete'); send(sel.view != null ? { c: 'vdel', v: sel.view, n: D.n } : Object.assign({ c: 'del', i: sel.i, n: D.n }, idsOf(sel))); sel = null; need(); }
  let selLayer = -1;
  const closeMenus = () => document.querySelectorAll('.menu').forEach(m => m.remove());
  function layerMenu(i, x, y) {
    const l = doc() && doc().layers[i]; if (!l) return;
    popMenu([{ label: l.on ? 'Hide (숨기기)' : 'Show (보이기)', key: 'H · Space', fn: () => toggleLayer(i) }, { label: 'Show All (모두 보이기)', key: 'Shift+Space', fn: () => allLayers(true) }, { sep: true }, { label: 'Properties (속성)...', fn: () => layerProps(i) }], x, y);
  }
  function layerProps(i) {
    const d = doc(), l = d && d.layers[i]; if (!l) return;
    const LTN = { OUTLINE: '굵은 실선 (외형선)', THIN: '가는 실선', HIDDEN: '점선 (숨은선)', CENTER: '1점 쇄선 (중심선)', PHANTOM: '2점 쇄선 (가상선)', DIM: '가는 실선 (치수·주석)', TEXT: '글', FRAME: '틀·표제란', REF: '참조선 (저장 안 함)' };
    const kind = Object.keys(LTN).find(k => l.name === k || l.name.startsWith(k + '_')) || '';
    dlg('Properties', F.set('Layer (레이어)', `<div class="f"><label>Name</label><span>${esc(l.name)}</span></div><div class="f"><label>Elements</label><span>${l.n} 개</span></div>` +
      `<div class="f"><label>Line type</label><span>${esc(LTN[kind] || '실선')}${/_THICK$/.test(l.name) ? ' · 굵게' : ''}</span></div>` + F.chk('lp-on', 'Visible (보이기)', l.on) +
      '<p style="margin:4px 0 0;color:var(--ink-2)">선 하나의 종류·굵기·색은 그 선을 고르고 오른쪽 단추로 바꿉니다. 숨긴 레이어는 2D 저장·PDF 에서 빠집니다.</p>'),
      [['OK', dd => { const on = dd.querySelector('#lp-on').checked; if (on !== l.on) toggleLayer(i); }], ['Cancel']]);
  }
  /* 뷰 숨기기·보이기 (트리에서 뷰를 고르고 Space, 또는 오른쪽 단추). 숨긴 뷰는 저장·출력에서도 빠짐 */
  function toggleView(i) { const d = doc(), vw = d && (d.views || [])[i]; if (!vw) return; send({ c: 'vhide', name: vw.name }); }
  /* 등각 단면도: 고른 단면도(없으면 마지막 단면도)와 같은 자리에서 잘라 등각으로 봄. 원본이 바뀌면 같이 갱신 */
  function isoSection(name) {
    const vw = sel && sel.view != null ? (doc().views || [])[sel.view] : null;
    send({ c: 'isosec', view: name || (vw && /^단면도/.test(vw.name || '') ? vw.name : '') });
  }
  /* ───── 분해도: 어셈블리의 분해 장면(Scene) 배치로 등각도 + 안내선(CENTER) + 풍선 + 부품표를 한 번에. 뷰마다 배치(조립 상태 / 장면)를 바꿀 수도 있음 ───── */
  const scenesPeek = f => { const id = ++seq; waiting[id] = f; send({ c: 'scenes_peek', id }); };
  function explodeDlg() {
    if (!ready('분해도 만들기 :')) return;
    scenesPeek(r => {
      if (!r.product) return tell('분해도 만들기 : 원본이 조립(Product) 문서여야 합니다 — Product 를 열고 그 문서로 도면을 만들어 주세요');
      if (!r.scenes || !r.scenes.length) return tell('분해도 만들기 : ' + r.product + ' 에 분해 장면이 없습니다 — 어셈블리에서 분해 장면(Scene)을 먼저 만들어 주세요');
      dlg('Exploded View (분해도 만들기)', F.set('Scene (분해 장면)', F.sel('ex-scene', '장면 (' + r.product + ')', r.scenes, r.active && r.scenes.includes(r.active) ? r.active : r.scenes[0]) +
        F.chk('ex-trail', '안내선 넣기 (중심선 레이어, 장면에서 꺾은 대로)', true) + F.chk('ex-bal', '풍선 넣기 (부품표와 같은 번호)', true) + (r.has_bom ? '' : F.chk('ex-bom', '부품표 넣기 (표제란 위)', true)) +
        '<p style="margin:4px 0 0;color:var(--ink-2)">등각 분해도를 시트에 놓습니다. 놓은 뒤 끌어 옮길 수 있고, 어셈블리에서 장면을 고친 뒤에는 Update 를 누르면 따라 바뀝니다.</p>'),
        [['OK', d => { const q = id => { const e = d.querySelector('#' + id); return e ? e.checked : false; }; V.fit = true; send({ c: 'explode', scene: d.val('ex-scene'), trails: q('ex-trail'), balloons: q('ex-bal'), bom: q('ex-bom') }); }], ['Cancel']], true);
    });
  }
  function viewSceneDlg(i) {
    const vw = (doc().views || [])[i]; if (!vw || !live()) return;
    scenesPeek(r => {
      if (!r.product || !r.scenes || !r.scenes.length) return tell('뷰 배치 : 원본 조립(Product)에 분해 장면이 없습니다 — 어셈블리에서 분해 장면(Scene)을 먼저 만들어 주세요');
      const AS = '조립 상태', cur = vw.mk && vw.mk.kind === 'scene' && r.scenes.includes(vw.mk.scene) ? vw.mk.scene : AS;
      dlg('View Placement (뷰 배치)', F.set(vnm(vw.name), F.sel('vs-scene', '배치', [AS].concat(r.scenes), cur) + F.chk('vs-trail', '안내선 넣기 (중심선 레이어)', !(vw.mk && vw.mk.trails === false))),
        [['OK', d => { const v = d.val('vs-scene'); send({ c: 'vscene', view: vw.name, scene: v === AS ? '' : v, trails: d.querySelector('#vs-trail').checked }); }], ['Cancel']], true);
    });
  }
  function viewMenu(i, x, y) {
    const vw = (doc().views || [])[i] || {};
    // 68판 (대표님 12/06): 숨기기·보이기·속성·복사·붙여넣기·지우기만. 정렬·배치(장면)·척도·등각 단면은 속성 창에
    const paste = () => { const go = t => { if (!pasteText(t || '')) tell('붙여넣을 것이 없습니다 (먼저 Ctrl+C 로 복사)'); }; try { navigator.clipboard.readText().then(go, () => go('')); } catch (_) { go(''); } };
    popMenu([{ label: vw.hid ? 'Show (보이기)' : 'Hide (숨기기)', key: 'Space', fn: () => toggleView(i) }, { label: 'Show All Views (뷰 모두 보이기)', key: 'Shift+Space', fn: () => send({ c: 'vhide', name: '' }) }, { sep: true }, { label: 'Properties (속성)...', fn: () => viewProps(i) }, { sep: true }, { label: 'Copy (복사)', key: 'Ctrl+C', fn: copySel }, { label: 'Paste (붙여넣기)', key: 'Ctrl+V', fn: paste }, { sep: true }, { label: 'Delete (지우기)', key: 'D', fn: delSel }], x, y);
  }
  /* View Properties (CATIA: Scale and Orientation · View Name · Visualization). 바꾼 것만 vprops 로 보냄 */
  const VSCALES = ['1:1', '1:1.5', '1:2', '1:2.5', '1:5', '1:10', '1:20', '1.5:1', '2:1', '2.5:1', '5:1', '10:1'];
  const ratioOf = r => r >= 1 - 1e-9 ? fmt(Math.round(r * 1000) / 1000) + ':1' : '1:' + fmt(Math.round(1000 / r) / 1000);
  const ratioRead = t => { const m = /^\s*(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)\s*$/.exec(t || ''); return m && +m[1] > 0 && +m[2] > 0 ? +m[1] / +m[2] : null; };
  function viewProps(i) {
    const vw = (doc() && doc().views || [])[i]; if (!vw) return;
    const KIND = ['정면도 (기준 뷰)', '투영 뷰 (위·아래, 정면도와 세로 정렬)', '투영 뷰 (좌·우, 정면도와 가로 정렬)', '등각도·보조 뷰 (자유)'];
    const r = vw.r, f = v => (Math.round(v * 10) / 10).toFixed(1), cur = ratioOf(vw.real || 1), fl = vw.fl || 0;
    const opts = VSCALES.includes(cur) ? VSCALES : [cur].concat(VSCALES);
    const d = dlg('Properties (뷰 속성) — ' + vnm(vw.name),
      // 68판 (대표님 12/06): 간략하게 — 이름·척도·정렬만 (각도·자리 설명 줄 뺌)
      F.set('View (뷰)', F.text('vp-name', 'Name (이름)', vw.name) + F.sel('vp-sc', 'Scale (척도)', opts.concat(['사용자 (직접 적기)']), cur) +
        `<div class="f" id="vp-cu" style="display:none"><label for="vp-sct">Scale (예: 3:1, 1:4)</label><input id="vp-sct" value="${esc(cur)}"></div>` +
        F.chk('vp-sn', '이름 보이기', !(fl & 1)) + F.chk('vp-ss', '척도 보이기 (1:1 이 아닐 때)', !(fl & 2)) +
        ((vw.kind === 1 || vw.kind === 2) ? F.chk('vp-al', '정면도에 정렬', !vw.free) : '')),
      [['OK', d => {
        const o = { c: 'vprops', v: i }, nm = d.val('vp-name').trim();
        if (nm && nm !== vw.name) o.name = nm;
        if (d.on('vp-sn') !== !(fl & 1)) o.show_name = d.on('vp-sn');
        if (d.on('vp-ss') !== !(fl & 2)) o.show_scale = d.on('vp-ss');
        const sv = d.val('vp-sc'), real = ratioRead(/^사용자/.test(sv) ? d.val('vp-sct') : sv);
        if (real == null) { tell('척도를 3:1 처럼 적어 주세요'); return false; }
        if (Math.abs(real - (vw.real || 1)) > 1e-6) o.real = real;
        const c = d.querySelector('#vp-al'); if (c && c.checked === !!vw.free) o.free = !c.checked;
        if (Object.keys(o).length === 2) return;
        sel = null; send(o); need();
      }], ['배치 (조립 / 분해)...', () => { setTimeout(() => viewSceneDlg(i), 0); }]].concat(/^단면도/.test(vw.name || '') ? [['등각 단면도', () => { setTimeout(() => isoSection(vw.name), 0); }]] : []).concat([['Cancel']]), true);
    const sc = d.querySelector('#vp-sc'); sc.addEventListener('change', () => { d.querySelector('#vp-cu').style.display = /^사용자/.test(sc.value) ? '' : 'none'; });
    return d;
  }
  function toggleLayer(i) { const d = doc(), l = d && d.layers[i]; if (!l) return; l.on = !l.on; if (live()) send({ c: 'layer', name: l.name, on: l.on }); tree(); need(); tell('레이어 ' + l.name + (l.on ? ' 보임' : ' 숨김')); }
  function allLayers(on) { const d = doc(); if (!d) return; d.layers.forEach(l => l.on = on); if (live()) send({ c: 'layer', all: true, on }); tree(); need(); }

  /* ───── 창 (모양은 42번 기준서: 기존 .dlg 부품 그대로) ───── */
  const PAPERS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'B0', 'B1', 'B2', 'B3', 'B4', 'B5', 'Letter', 'Custom (사용자 크기)'];
  /* 용지 고르기 칸: 표준 크기 + 사용자 크기(가로 × 세로 mm). 사용자 크기는 "500x300" 으로 보냄 */
  const paperField = (id, paper) => {
    const cm = /^(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/.exec(String(paper || '')), std = PAPERS.slice(0, -1).includes(paper);
    return F.sel(id, 'Format (용지)', PAPERS, std ? paper : cm ? PAPERS[PAPERS.length - 1] : 'A3') +
      `<div class="f" id="${id}-cu"${cm ? '' : ' style="display:none"'}><label>Custom (mm)</label><span><input id="${id}-w" type="number" min="20" max="5000" style="width:70px" value="${cm ? cm[1] : 500}"> × <input id="${id}-h" type="number" min="20" max="5000" style="width:70px" value="${cm ? cm[2] : 350}"></span></div>`;
  };
  const paperWire = (d, id) => { const s = d.querySelector('#' + id); if (!s) return; const f = () => { d.querySelector('#' + id + '-cu').style.display = s.selectedIndex === PAPERS.length - 1 ? '' : 'none'; }; s.addEventListener('change', f); f(); };
  const paperRead = (d, id) => { const s = d.querySelector('#' + id); if (s.selectedIndex !== PAPERS.length - 1) return s.value; const w = +d.val(id + '-w'), h = +d.val(id + '-h'); return (w >= 20 && h >= 20 ? w + 'x' + h : 'A3'); };
  const SCALES = [['Automatic', null], ['1:1', 1], ['1:2', 2], ['1:2.5', 2.5], ['1:5', 5], ['1:10', 10], ['1:20', 20], ['2:1', .5], ['5:1', .2]];
  const F = {
    sel: (id, label, opts, v) => `<div class="f"><label for="${id}">${esc(label)}</label><select id="${id}">${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`,
    radio: (id, label, opts, v) => `<div class="f" style="align-items:flex-start"><label>${esc(label)}</label><div>${opts.map((o, i) => `<label class="ck"><input type="radio" name="${id}" value="${i}" ${i === v ? 'checked' : ''}>${esc(o)}</label>`).join('')}</div></div>`,
    chk: (id, label, v) => `<label class="ck"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}>${esc(label)}</label>`,
    text: (id, label, v, type) => `<div class="f"><label for="${id}">${esc(label)}</label><input type="${type || 'text'}" id="${id}" value="${esc(v == null ? '' : v)}"></div>`,
    set: (legend, html) => `<fieldset><legend>${esc(legend)}</legend>${html}</fieldset>`,
  };
  function dlg(title, html, buttons, wide) {
    const d = win(title, !!wide), bt = el('div', 'bt');
    buttons.forEach(([name, fn]) => {
      const b = el('button', '', (name === 'OK' ? '<i style="background:var(--ok)"></i>' : name === 'Cancel' ? '<i style="background:var(--cancel)"></i>' : '') + esc(name));
      b.onclick = () => { if (fn && fn(d) === false) return; d.remove(); }; bt.append(b);
    });
    const body = el('div', 'db', html); body.style.maxHeight = 'calc(100vh - 150px)'; body.style.overflowY = 'auto';   // 긴 창도 OK·Cancel 이 화면 안에 남게
    d.append(body, bt);
    paperWire(d, 'dv-paper'); paperWire(d, 'dp-paper'); paperWire(d, 'ds-paper'); tplWire(d);
    d.val = id => d.querySelector('#' + id).value;
    d.on = id => d.querySelector('#' + id).checked;
    d.pick = name => +(d.querySelector(`input[name="${name}"]:checked`) || { value: 0 }).value;
    return d;
  }
  const pagesText = r => r.pages + '쪽' + (r.pages > 1 ? ' (가로 ' + r.nx + '장 × 세로 ' + r.ny + '장)' : '') + (r.scale && r.pages === 1 ? ' · 축척 ' + (r.scale >= 1 ? fmt(r.scale) + ' 배' : '1/' + fmt(1 / r.scale)) : ' · 실제 크기');

  /* File > Print... : PDF 저장 (32번 B장) */
  function printDlg() {
    const d0 = doc(); if (!d0 || !d0.n) return tell('찍을 도면이 없습니다');
    const read = d => ({ paper: paperRead(d, 'dp-paper'), landscape: d.pick('dp-or') === 0, color: d.pick('dp-col') === 1, tiled: d.pick('dp-sc') === 1 });
    const d = dlg('Print', F.set('Layout',
      paperField('dp-paper', PREF.paper) + F.radio('dp-or', 'Orientation', ['Landscape (가로)', 'Portrait (세로)'], PREF.landscape ? 0 : 1) +
      F.radio('dp-col', 'Color', ['Monochrome (흑백)', 'Color (컬러)'], PREF.color ? 1 : 0) +
      F.radio('dp-sc', 'Scale', ['Fit in page (용지에 맞춤)', '1:1 실제 크기 (크면 여러 장으로 나눔)'], PREF.tiled ? 1 : 0)) +
      F.set('Result', `<div class="f"><label>Pages</label><span id="dp-info">${live() ? '계산 중…' : '엔진이 연결되면 쪽 수를 보여 줍니다'}</span></div><div class="f"><label>File</label><span>PDF${d0.layers.some(l => !l.on) ? ' · 꺼 둔 레이어는 빠집니다' : ''}</span></div>` +
        `<div class="f" style="align-items:flex-start"><label>Korean font (한글 글꼴)</label><div><span id="dp-font">${esc(fontText())}</span><br><button type="button" id="dp-fontbtn" style="margin-top:4px">Font file (글꼴 파일 고르기)...</button></div></div>`),
      [['OK', d => { const o = read(d); keep(o); askAgain(); exportFile(Object.assign({ fmt: 'pdf' }, o)); }], ['Cancel']]);
    const info = () => { if (live()) send(Object.assign({ c: 'pdfinfo' }, read(d))); };
    d.querySelectorAll('select,input').forEach(x => x.onchange = info); info();
    const fb = d.querySelector('#dp-fontbtn'); if (fb) fb.onclick = pickFont;
  }
  /* 2D Save (2D 저장): 형식(DXF·SVG·DWG), DXF 판(R12 ~ AutoCAD 2018), 글을 문자로 / 선으로, 선 정리. File > 2D Save. (File > Save·Save As 는 자체 도면 파일 .Drawing_SW) */
  const DXFVER = [['R12', 'R12 (가장 오래된 판, 거의 모든 CAD)'], ['2000', 'AutoCAD 2000'], ['2004', 'AutoCAD 2004'], ['2007', 'AutoCAD 2007'], ['2010', 'AutoCAD 2010'], ['2013', 'AutoCAD 2013'], ['2018', 'AutoCAD 2018']];
  function saveAs() {
    const d0 = doc(); if (!d0 || !d0.n) return tell('저장할 도면이 없습니다');
    if (!live()) return tell('견본 도면입니다. 저장은 엔진이 연결되면 동작합니다');
    const FM = ['dxf', 'svg', 'pdf', 'dwg'], fi = Math.max(0, FM.indexOf(PREF.fmt));
    const verLabel = (DXFVER.find(v => v[0] === (PREF.dxfver || '2018')) || DXFVER[6])[1];
    const d = dlg('2D Save', F.set('2D 저장 (2D Save)', F.text('ds-name', 'File name', d0.name.replace(/\.(dxf|svg|dwg)$/i, '')) +
        F.radio('ds-fmt', 'Save as type', ['DXF (*.dxf)', 'SVG (*.svg)', 'PDF (*.pdf)', 'DWG (*.dwg) — 준비 중'], fi) +
        F.sel('ds-ver', 'DXF version (판)', DXFVER.map(v => v[1]), verLabel)) +
      `<div id="ds-pdf">` + F.set('PDF (용지)', paperField('ds-paper', PREF.paper) + F.radio('ds-or', 'Orientation', ['Landscape (가로)', 'Portrait (세로)'], PREF.landscape ? 0 : 1) +
        F.radio('ds-col', 'Color', ['Monochrome (흑백)', 'Color (컬러)'], PREF.color ? 1 : 0) + F.radio('ds-sc', 'Scale', ['Fit in page (용지에 맞춤)', '1:1 실제 크기 (크면 여러 장으로 나눔)'], PREF.tiled ? 1 : 0)) + `</div>` +
      F.set('Text (글자)', F.radio('ds-text', 'Save text as', ['문자로 (Text: 다른 CAD 에서 글을 고칠 수 있음)', '그래픽으로 (Curves: 글꼴이 없어도 모양 그대로)'], PREF.textCurve ? 1 : 0) +
        `<div class="f" id="ds-fontrow" style="align-items:flex-start"><label>Korean font (한글 글꼴)</label><div><span id="dp-font">${esc(fontText())}</span><br><button type="button" id="ds-fontbtn" style="margin-top:4px">Font file (글꼴 파일 고르기)...</button></div></div>`) +
      ((d0.pages || []).length > 1 ? F.set('Sheets (시트)', F.chk('ds-all', '모든 시트를 한 파일에 나란히 (DXF·SVG). 끄면 지금 시트만', PREF.saveAll !== false)) : '') +
      F.set('Lines (선)', F.chk('ds-clean', '선 정리: 0.1 mm 이하 틈 잇기 · 겹친 선 지우기', PREF.clean !== false)) +
      '<p id="ds-note" style="margin:4px 0 0;color:var(--ink-2)"></p>' +
      (d0.layers.some(l => !l.on) ? '<p style="margin:0;color:var(--ink-2)">꺼 둔 레이어는 저장에서 빠집니다.</p>' : ''),
      [['OK', d => {
        const f = FM[d.pick('ds-fmt')];
        if (f === 'pdf') { const o = { paper: paperRead(d, 'ds-paper'), landscape: d.pick('ds-or') === 0, color: d.pick('ds-col') === 1, tiled: d.pick('ds-sc') === 1 }; keep(Object.assign({ fmt: f }, o)); askAgain(); exportFile(Object.assign({ fmt: 'pdf' }, o)); return; }
        if (f === 'dwg') { d.querySelector('#ds-note').textContent = 'DWG 로 바로 쓰는 기능은 아직 없습니다. DXF(AutoCAD 2018 판)로 저장하시면 AutoCAD 에서 그대로 열리고, 거기서 DWG 로 다시 저장하실 수 있습니다.'; return false; }
        const ver = DXFVER[d.querySelector('#ds-ver').selectedIndex][0], curve = d.pick('ds-text') === 1, clean = d.querySelector('#ds-clean').checked;
        const allC = d.querySelector('#ds-all'), all = !!(allC && allC.checked);
        keep(Object.assign({ fmt: f, dxfver: ver, textCurve: curve, clean }, allC ? { saveAll: all } : {}));
        askAgain(); exportFile({ fmt: f, ver, text: curve ? 'curve' : 'text', clean, all });
      }], ['Cancel']]);
    const n = d.querySelector('#ds-name'); if (n) n.readOnly = true;
    const sync = () => {
      const f = d.pick('ds-fmt'), curve = d.pick('ds-text') === 1;
      d.querySelector('#ds-ver').disabled = f !== 0;
      d.querySelector('#ds-pdf').style.display = f === 2 ? '' : 'none';
      d.querySelectorAll('input[name="ds-text"],#ds-clean').forEach(x => x.disabled = f === 2);
      d.querySelector('#ds-fontrow').style.display = curve || f === 2 ? '' : 'none';
      d.querySelector('#ds-note').textContent = f === 3 ? 'DWG 는 아직 바로 쓰지 못합니다. DXF 를 고르시면 AutoCAD 에서 열어 DWG 로 저장하실 수 있습니다.'
        : f === 0 && d.querySelector('#ds-ver').selectedIndex === 0 ? 'R12 는 한글을 CP949 로, 2007 이상은 UTF-8 로 씁니다. 원호는 ARC·CIRCLE 그대로입니다.' : '';
    };
    d.querySelectorAll('input,select').forEach(x => x.addEventListener('change', sync)); sync();
    const fb = d.querySelector('#ds-fontbtn'); if (fb) fb.onclick = pickFont;
  }
  const titleFields = t => F.text('dt-title', '도명 (Title)', t.title) + F.text('dt-no', '도번 (Drawing No.)', t.no) + F.text('dt-mat', '재질 (Material)', t.material) +
    F.text('dt-author', '작성 (Author)', t.author) + F.text('dt-date', '날짜 (Date)', t.date) + F.text('dt-co', '회사 (Company)', t.company);
  /* 53판: "도면 틀과 표제란" 창에 표제란 칸을 모두 — 여러 줄(줄 바꿈), 칸마다 글 높이(정수 mm), 전체 글 높이 */
  const TBF = [['title', '도명 (Title)', 'dt-title'], ['no', '도번 (Drawing No.)', 'dt-no'], ['material', '재질 (Material)', 'dt-mat'], ['coat', '표면처리'], ['post', '후처리'], ['qty', '수량'], ['maker', '제작업체'],
    ['author', '작성 (Author)', 'dt-author'], ['date', '날짜 (Date)', 'dt-date'], ['check1', '검토'], ['approver', '승인'], ['company', '회사 (Company)', 'dt-co']];
  const titleFieldsAll = (t, dp) => tbLangSel('tf-tblang', dp.tblang || '') + '<div class="f"><label for="tf-tbh">글 높이 — 전체 (mm 정수, 비우면 용지 기본. 표제란 크기도 같은 비율로)</label><input type="number" id="tf-tbh" min="1" max="30" step="1" value="' + esc(dp.tbh || '') + '" style="width:70px"></div>' +
    TBF.map(f => { const id = f[2] || 'tf-' + f[0], v = f[2] ? t[f[0]] : dp[f[0]];
      return '<div class="f" style="align-items:flex-start"><label for="' + id + '">' + esc(f[1]) + '</label><textarea id="' + id + '" rows="' + Math.max(1, String(v || '').split('\n').length) + '" style="flex:1;font:inherit;resize:vertical;min-height:22px">' + esc(v == null ? '' : v) + '</textarea>' +
        '<input type="number" id="tfh-' + f[0] + '" min="1" max="30" step="1" title="이 칸의 글 높이 (mm 정수, 비우면 전체 값)" placeholder="높이" value="' + esc(dp['h_' + f[0]] || '') + '" style="width:54px;margin-left:4px"></div>'; }).join('') +
    '<div class="f" style="align-items:flex-start"><label for="tf-history">수정 이력<br><span style="color:var(--ink-2)">한 줄에 하나:<br>기호 | 날짜 | 내용 | 작성 | 승인</span></label><textarea id="tf-history" rows="3" style="flex:1;font:inherit">' + esc(dp.history || '') + '</textarea></div>' +
    '<p style="margin:2px 0 0;color:var(--ink-2)">칸 안에서 Enter 로 줄을 바꾸면 표제란에도 줄이 나뉩니다(그 줄의 칸이 위로 커짐). 오른쪽 작은 칸은 그 칸만의 글 높이입니다. 척도·투상법·용지는 위 Sheet 묶음에서 정합니다.</p>';
  const readProps = d => { const o = { tbh: d.val('tf-tbh') ? String(Math.max(1, Math.round(+d.val('tf-tbh')))) : '', history: d.val('tf-history'), tblang: d.val('tf-tblang') || '' };
    TBF.forEach(f => { if (!f[2]) o[f[0]] = d.val('tf-' + f[0]); const h = d.val('tfh-' + f[0]); o['h_' + f[0]] = h && +h >= 1 ? String(Math.round(+h)) : ''; }); return o; };
  const readTitle = d => ({ title: d.val('dt-title'), no: d.val('dt-no'), material: d.val('dt-mat'), author: d.val('dt-author'), date: d.val('dt-date'), company: d.val('dt-co') });
  const today = () => { const n = new Date(), z = v => String(v).padStart(2, '0'); return n.getFullYear() + '-' + z(n.getMonth() + 1) + '-' + z(n.getDate()); };
  /* 71판 (대표님 12/06 "시트는 늘 1:1"): 시트 척도는 1:1 로 적고, 글·화살 크기 배율은 척도 꼴(1:2)이 아니라 ×2 로 따로 보임. 옛 용지 기준 방식(scl = paper)일 때만 척도 꼴 */
  const kField = k => { const dp = (doc() && doc().dprops) || {}; if (dp.scl === 'paper') return F.sel('dv-scale', 'Scale (척도)', SCALES.map(s => s[0]), k);
    return '<div class="f"><label>Scale (척도)</label><span>1:1 (그린 그대로)</span></div><div class="f"><label for="dv-scale">글·화살 크기 배율</label><select id="dv-scale">' + SCALES.map(s => '<option value="' + esc(s[0]) + '"' + (s[0] === k ? ' selected' : '') + '>' + (s[1] ? '×' + (Math.round(s[1] * 100) / 100) : '자동 (제품 크기에 맞춤)') + '</option>').join('') + '</select></div>'; };
  const sheetFields = (sh, k) => paperField('dv-paper', sh.paper) + F.radio('dv-or', 'Orientation', ['Landscape (가로)', 'Portrait (세로)'], sh.landscape ? 0 : 1) +
    kField(k) + F.radio('dv-proj', 'Projection', ['Third angle (제3각법)', 'First angle (제1각법)'], sh.third ? 0 : 1);
  const readSheet = d => { const o = { paper: paperRead(d, 'dv-paper'), landscape: d.pick('dv-or') === 0, third: d.pick('dv-proj') === 0 }, k = (SCALES.find(s => s[0] === d.val('dv-scale')) || [])[1]; if (k) o.k = k; return o; };

  /* Insert > Front View : 3D 문서에서 정면·평면·측면·등각 도면 한 장 */
  /* 마법사 뷰 배치: 가운데 = 정면(늘 있음), 둘레 = 위·아래·왼쪽·오른쪽·뒤·등각. 간격은 용지 mm (비우면 자동) */
  const WIZ_POS = ['top', 'bottom', 'left', 'right', 'rear', 'iso'];
  const WIZ_FRONT = [['Front (앞)', 'front'], ['Back (뒤)', 'back'], ['Left (왼쪽)', 'left'], ['Right (오른쪽)', 'right'], ['Top (위)', 'top'], ['Bottom (아래)', 'bottom']];
  function wizLayoutHtml() {
    const on = p => (PREF.wizLayout || ['top', PREF.third === false ? 'left' : 'right'].concat(PREF.iso === false ? [] : ['iso'])).includes(p);
    const cb = (p, t) => `<label class="ck" style="justify-content:center;border:1px solid var(--line,#94a3b8);border-radius:3px;padding:4px 2px;margin:0"><input type="checkbox" id="dw-${p}" ${on(p) ? 'checked' : ''}>${t}</label>`;
    const fr = '<div style="text-align:center;border:2px solid var(--ok,#16a34a);border-radius:3px;padding:4px 2px;font-weight:bold">Front<br>정면</div>';
    const grid = '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;max-width:340px;margin:2px 0 6px">' +
      '<span></span>' + cb('top', 'Top<br>위') + cb('iso', 'Iso<br>등각') + '<span></span>' +
      cb('left', 'Left<br>왼쪽') + fr + cb('right', 'Right<br>오른쪽') + cb('rear', 'Rear<br>뒤') +
      '<span></span>' + cb('bottom', 'Bottom<br>아래') + '<span></span><span></span></div>';
    const pre = '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px">' + [['Front only', ''], ['Front·Top·Right', 'top,right'], ['Front·Top·Left', 'top,left'], ['3 views + Iso', 'top,right,iso'], ['All (6+Iso)', 'top,bottom,left,right,rear,iso']].map(([t, v]) => `<button type="button" class="wzp" data-v="${v}">${t}</button>`).join('') + '</div>';
    return pre + grid + F.sel('dw-front', 'Front view direction (정면으로 볼 쪽)', WIZ_FRONT.map(x => x[0]), (WIZ_FRONT.find(x => x[1] === PREF.wizFront) || WIZ_FRONT[0])[0]) +
      F.text('dw-gap', 'Spacing between views (뷰 사이 간격, 용지 mm · 비우면 자동)', PREF.wizGap || '') +
      '<p style="margin:2px 0 0;color:var(--ink-2)">투영 뷰는 정면도와 줄이 맞게 놓입니다. 제1각법이면 위·아래, 왼쪽·오른쪽에 들어가는 모양이 서로 바뀝니다.</p>';
  }
  /* 로봇 등 바깥 메쉬: 창을 열 때 지금 자세를 먼저 보내 두고, 조금 뒤 그 문서에 바깥 메쉬가 생겼으면 범위를 "전체"로 (손대지 않았을 때만) */
  function poseFirst() { if (window.SWRobotWB && typeof window.SWRobotWB.sendPoseMesh === 'function') { try { window.SWRobotWB.sendPoseMesh(); } catch (_) { /* 로봇 쪽 오류는 무시 */ } } }
  function scopeAll(sc, srcI) { if (!sc) return; let touched = false; sc.addEventListener('change', () => { touched = true; }); setTimeout(() => { const sv = SRC.srcs.find(s => s.i === srcI()); if (!touched && sc.isConnected && sv && sv.extra && sc.selectedIndex !== 0) { sc.selectedIndex = 0; sc.dispatchEvent(new Event('change')); tell('이 문서에는 로봇 등 바깥 형상이 있어 범위를 "전체"로 맞췄습니다 (바디 하나만 고르면 로봇이 빠집니다)'); } }, 350); }
  function viewsDlg() {
    if (!live()) return tell('견본 도면입니다. 뷰 만들기는 엔진이 연결되면 동작합니다');
    poseFirst();
    if (S.wb === 'bg') setWB('drw');
    const srcs = SRC.srcs.filter(s => !s.empty);
    if (!srcs.length) return tell('뷰를 만들 3D 문서가 없습니다. 먼저 Part 나 Product 를 열어 주세요');
    const names = srcs.map(s => s.name + (s.kind === 'prod' ? '  (Product)' : '  (Part)')), cur0 = Math.max(0, srcs.findIndex(s => s.i === SRC.last));
    const base = srcs[cur0].name.replace(/\.[^.]+$/, ''), empty = !D || !D.n;
    const scopeOpts = sv => ['전체 (문서 전체)'].concat((sv.parts || []).map(p => (sv.kind === 'prod' ? '부품: ' : '바디: ') + p[1]));
    const scopeDef = sv => { const j = (sv.parts || []).findIndex(p => p[0] === sv.psel); return scopeOpts(sv)[j >= 0 ? j + 1 : 0]; };
    dlg('View Creation Wizard', F.set('Reference', F.sel('dv-src', '3D document', names, names[cur0]) +
      F.sel('dv-scope', '도면화 범위 (3D 에서 고른 부품·바디만 그리려면)', scopeOpts(srcs[cur0]), scopeDef(srcs[cur0])) + F.radio('dv-into', 'Target', ['New drawing (새 도면)', 'This drawing (지금 도면을 바꿈)'], D && empty ? 1 : 0)) +
      F.set('Sheet', sheetFields({ paper: PREF.paper, landscape: PREF.landscape, third: PREF.third }, 'Automatic')) +
      F.set('Views (뷰 배치)', wizLayoutHtml()) +
      F.set('Options', F.chk('dv-hid', 'Hidden lines', PREF.hidden) + F.chk('dv-dim', 'Dimensions and center lines', PREF.dims)) +
      F.set('Title Block', titleFields({ title: base, no: '', material: '', author: PREF.author, date: today(), company: PREF.company })),
      [['OK', d => {
        const o = readSheet(d), t = readTitle(d), i = Math.max(0, names.indexOf(d.val('dv-src')));
        const sv = srcs[i], si = scopeOpts(sv).indexOf(d.val('dv-scope'));
        const lay = WIZ_POS.filter(p => d.on('dw-' + p)), front = WIZ_FRONT[d.querySelector('#dw-front').selectedIndex][1], gapS = String(d.val('dw-gap')).trim();
        const std = front === 'front' && !gapS && lay.every(p => p === 'top' || p === 'iso' || p === (o.third ? 'right' : 'left')) && lay.includes('top') && lay.includes(o.third ? 'right' : 'left');
        Object.assign(o, { c: std ? 'views' : 'wizard', src: sv.i, into: d.pick('dv-into') === 1, iso: lay.includes('iso'), layout: lay, front, hidden: d.on('dv-hid'), dims: d.on('dv-dim'), title: t });
        if (gapS) { const g = +gapS; if (!isFinite(g) || g < 0) { tell('간격은 0 이상의 수(mm)로 적어 주세요'); return false; } o.gap = g; }
        PREF.wizLayout = lay; PREF.wizFront = front; PREF.wizGap = gapS;
        if (si > 0 && sv.parts[si - 1]) o.scope = sv.parts[si - 1][0];
        keep({ paper: o.paper, landscape: o.landscape, third: o.third, iso: o.iso, hidden: o.hidden, dims: o.dims, author: t.author, company: t.company });
        tell('뷰를 만드는 중…'); V.fit = true; send(o);
      }], ['Cancel']], true);
    document.querySelectorAll('.wzp').forEach(b => b.onclick = () => { const v = b.dataset.v.split(',').filter(Boolean); WIZ_POS.forEach(p => { const c = document.querySelector('#dw-' + p); if (c) c.checked = v.includes(p); }); });
    const src = document.querySelector('#dv-src'), tt = document.querySelector('#dt-title');
    const scp = document.querySelector('#dv-scope');
    scopeAll(scp, () => srcs[Math.max(0, names.indexOf(src.value))].i);
    const fillScope = sv => { if (!scp) return; scp.innerHTML = ''; scopeOpts(sv).forEach(t => { const op = document.createElement('option'); op.textContent = t; scp.append(op); }); scp.value = scopeDef(sv); };
    const scopeTitle = () => { const sv = srcs[Math.max(0, names.indexOf(src.value))], si = scp ? scopeOpts(sv).indexOf(scp.value) : 0; tt.value = sv.name.replace(/\.[^.]+$/, '') + (si > 0 ? '_' + sv.parts[si - 1][1] : ''); };
    if (src && tt) src.onchange = () => { fillScope(srcs[Math.max(0, names.indexOf(src.value))]); scopeTitle(); };
    if (scp && tt) { scp.onchange = scopeTitle; scopeTitle(); }
  }
  /* Insert > Section View : 3D 문서를 한 방향에서 보고 평면 하나로 잘라 단면도를 넣음 */
  const SECDIR = [['Front (정면)', 'front'], ['Top (평면)', 'top'], ['Right (우측면)', 'right'], ['Left (좌측면)', 'left'], ['Bottom (저면)', 'bottom'], ['Back (배면)', 'back']];
  function sectionDlg() {
    if (!live()) return tell('견본 도면입니다. 단면도는 엔진이 연결되면 동작합니다');
    if (!D) return tell('Section View : 먼저 도면을 만들어 주세요 (Front View 단추)');
    if (S.wb === 'bg') setWB('drw');
    const srcs = SRC.srcs.filter(s => !s.empty);
    if (!srcs.length) return tell('단면도를 만들 3D 문서가 없습니다. 먼저 Part 나 Product 를 열어 주세요');
    const names = srcs.map(s => s.name + (s.kind === 'prod' ? '  (Product)' : '  (Part)')), cur0 = Math.max(0, srcs.findIndex(s => s.i === SRC.last));
    dlg('Section View', F.set('Reference', F.sel('dc-src', '3D document', names, names[cur0])) +
      F.set('Section', F.sel('dc-dir', 'View direction', SECDIR.map(x => x[0]), SECDIR[0][0]) + F.text('dc-depth', 'Cut depth (%)', 50, 'number') +
        '<p style="margin:0 0 2px;color:var(--ink-2)">0 = 보는 사람 쪽 끝, 50 = 가운데, 100 = 먼 쪽 끝. 보는 방향에 수직인 평면 하나로 자릅니다.</p>' + F.chk('dc-hatch', 'Hatching (빗금)', true) + F.chk('dc-off', 'Offset section (계단 단면: 부모 뷰 위에 절단선이 지날 점들을 찍음)', false)),
      [['OK', d => {
        const i = Math.max(0, names.indexOf(d.val('dc-src'))), dir = (SECDIR.find(x => x[0] === d.val('dc-dir')) || SECDIR[0])[1];
        const depth = Math.max(0, Math.min(100, +d.val('dc-depth'))) / 100;
        const o = { src: srcs[i].i, dir, depth: isFinite(depth) ? depth : .5, hatch: d.on('dc-hatch') };
        sel = null;
        if (d.on('dc-off')) {   // 계단 단면: 절단면이 선으로 보이는 뷰 위에 구간마다 한 점씩 (그 점의 깊이에서 자르고, 다음 점 자리에서 꺾임)
          tool = { k: 'poly', pts: [], min: 2, open: true, label: 'Offset Section', done: pts => { tool = { k: 'sec', o: Object.assign({ pts }, o) }; tell('계단 단면도를 둘 자리를 찍으세요 (Esc = 그만)'); need(); } };
          return void tell('Offset Section : 절단면이 선으로 보이는 뷰 위에, 구간마다 절단선이 지날 점을 하나씩 찍으세요 (Enter = 끝)');
        }
        tool = { k: 'sec', o };
        tell('단면도를 둘 자리를 찍으세요 (Esc = 그만)');
      }], ['Cancel']]);
  }
  /* 52판: 표제란을 찍어서 놓기 — 미리보기가 마우스를 따라다니고, 찍은 자리에 한 묶음으로 놓임. 같은 양식·크기로 계속 놓음(Esc = 끝).
     자리 = 표제란 오른쪽 아래 구석, 용지 왼쪽 아래 원점 기준 X·Y (용지 mm). 틀 안쪽 구석·변 가까이는 거기에 맞춤(Ctrl = 맞춤 끔) */
  const TBFORMS = [['kdf', 'KDF 한글 (기본)'], ['kdf_en', 'KDF 영문']];   // 75판 (대표님 12/06): 기본 8줄(SW) 양식 없앰 — KDF 만   // 73판: KDF 기본, 한글·영문 나눔
  let TBP = null, tbFree = false;
  const tbO = () => { const d = doc(), sh = d && d.sheet, r = sh && sh.rect ? sh.rect : null; return { o: r ? [r[0], r[1]] : [0, 0], k: (d && d.k) || 1, r }; };
  const tbXY = q => { const c = tbO(); return [(q[0] - c.o[0]) / c.k, (q[1] - c.o[1]) / c.k]; };
  const tbP = xy => { const c = tbO(); return [c.o[0] + xy[0] * c.k, c.o[1] + xy[1] * c.k]; };
  function tbSnap(p) {
    const c = tbO(), q = [p[0], p[1]]; if (tbFree || !c.r) return q;
    if (tool && tool.prev && tool.prev.frame) {   // 프레임: 아래 변을 시트·다른 프레임과 같은 높이에, 왼쪽 변을 그 오른쪽 옆(붙여서 / 20 mm 띄워)에
      const t = 12 / V.s, R = [[c.r[0], c.r[1], c.r[2], c.r[3]]].concat(((doc() && doc().frames) || []).map(f => { const b = f.rec && f.rec._bb; return b ? [b[0], b[1], b[2] - b[0], b[3] - b[1]] : null; }).filter(Boolean));
      let bx = t, by = t;
      R.forEach(r => { [r[0] + r[2], r[0] + r[2] + 20 * c.k, r[0], r[0] - tool.prev.w, r[0] - tool.prev.w - 20 * c.k].forEach(x => { if (Math.abs(p[0] - x) < bx) { bx = Math.abs(p[0] - x); q[0] = x; } }); [r[1], r[1] + r[3], r[1] + r[3] + 20 * c.k, r[1] - tool.prev.h, r[1] - tool.prev.h - 20 * c.k].forEach(y => { if (Math.abs(p[1] - y) < by) { by = Math.abs(p[1] - y); q[1] = y; } }); });
      return q;
    }
    const m = 10 * c.k, t = 10 / V.s, xs = [c.r[0] + c.r[2] - m, c.r[0] + m + ((tool && tool.prev && tool.prev.w) || 0)], ys = [c.r[1] + m];
    xs.forEach(x => { if (Math.abs(q[0] - x) < t) q[0] = x; }); ys.forEach(y => { if (Math.abs(q[1] - y) < t) q[1] = y; });
    return q;
  }
  function tbShow(xy) { if (!TBP) return; const a = TBP.querySelector('#tp-x'), b = TBP.querySelector('#tp-y'); if (a && document.activeElement !== a) a.value = fmt(xy[0]); if (b && document.activeElement !== b) b.value = fmt(xy[1]); }
  function tbClose() { if (TBP) { TBP.remove(); TBP = null; } if (tool && tool.k === 'tbp') { tool = null; need(); } }
  const TBTH = { A0: 7, A1: 5, A2: 4, A3: 3, A4: 3, A5: 2 };
  function tbArgs() { const v = id => TBP.querySelector(id).value, o = { form: v('#tp-form'), th: Math.round(+v('#tp-th')) >= 1 ? Math.round(+v('#tp-th')) : undefined, f: +v('#tp-f') > 0 ? +v('#tp-f') : 1 };
    if (v('#tp-kind') === 'frame') { o.paper = v('#tp-paper'); o.land = v('#tp-land') === '1'; if (!o.th) o.th = TBTH[o.paper] || 3; } return o; }
  function tbAsk() { if (!TBP || !tool || tool.k !== 'tbp') return; const id = ++seq, a = tbArgs(); waiting[id] = r => { if (tool && tool.k === 'tbp') { tool.prev = r; const t = TBP && TBP.querySelector('#tp-th'); if (t && !t.value) t.value = r.th; const z = TBP && TBP.querySelector('#tp-size'); if (z) { const c = tbO(); z.textContent = fmt(r.w / c.k) + ' × ' + fmt(r.h / c.k) + ' mm'; } need(); } }; send(Object.assign({ c: 'tbprev', id }, a)); }
  function tbPut(q) {
    const a = tbArgs(), hide = TBP.querySelector('#tp-hide').checked, d0 = doc();
    if (a.paper) { send(Object.assign({ c: 'tbplace', p: q }, a)); keep({ tbForm: a.form, tbKind: 'frame', tbPaper: a.paper, tbLand: a.land }); return need(); }
    if (hide && !(d0 && d0.dprops && d0.dprops.notb)) send({ c: 'docprops', set: { notb: '1' } });
    send(Object.assign({ c: 'tbplace', p: q }, a)); keep({ tbForm: a.form, tbF: a.f, tbKind: 'tb' }); need();
  }
  function tbTool() {
    if (!live()) return tell('견본 도면입니다. 표제란 놓기는 엔진이 연결되면 동작합니다');
    if (!D) return tell('도면 문서가 없습니다');
    closeFV(); tbClose(); sel = null; closeMenus();
    const opt = TBFORMS.map(f => '<option value="' + f[0] + '"' + (PREF.tbForm === f[0] ? ' selected' : '') + '>' + esc(f[1]) + '</option>').join('');
    const row = (label, inner) => '<div style="display:flex;align-items:center;gap:6px;margin:3px 0"><span style="flex:0 0 96px">' + label + '</span>' + inner + '</div>';
    const sp = (D && doc() && doc().sheet && doc().sheet.paper) || PREF.paper || 'A3', FP = PAPERS.slice(0, 6), pp = FP.includes(PREF.tbPaper) ? PREF.tbPaper : FP.includes(sp) ? sp : 'A3';
    TBP = fvPane('<b>Frame (프레임 = 테두리 + 표제란)</b>' +
      row('놓는 것', '<select id="tp-kind" style="flex:1"><option value="frame"' + (PREF.tbKind === 'tb' ? '' : ' selected') + '>프레임 (테두리 + 표제란 한 세트)</option><option value="tb"' + (PREF.tbKind === 'tb' ? ' selected' : '') + '>표제란만</option></select>') +
      row('용지', '<select id="tp-paper" style="width:70px">' + FP.map(x => '<option' + (x === pp ? ' selected' : '') + '>' + x + '</option>').join('') + '</select><select id="tp-land" style="flex:1"><option value="1"' + (PREF.tbLand === false ? '' : ' selected') + '>가로</option><option value="0"' + (PREF.tbLand === false ? ' selected' : '') + '>세로</option></select>') +
      row('양식', '<select id="tp-form" style="flex:1">' + opt + '</select>') +
      row('글 높이 (mm 정수)', '<input id="tp-th" type="number" min="1" max="30" step="1" style="width:64px">') +
      row('크기 배율', '<input id="tp-f" type="number" min="0.2" max="10" step="0.1" value="' + (PREF.tbF || 1) + '" style="width:64px"><span id="tp-size" style="color:var(--ink-2)"></span>') +
      row('X (원점 기준 mm)', '<input id="tp-x" type="number" step="1" style="width:84px">') +
      row('Y (원점 기준 mm)', '<input id="tp-y" type="number" step="1" style="width:84px">') +
      '<label class="ck" style="display:block;margin:4px 0"><input type="checkbox" id="tp-hide" checked> 틀 구석의 기본 표제란은 숨기기</label>' +
      '<p style="margin:4px 0;color:var(--ink-2)">미리보기를 옮겨 놓을 자리를 찍습니다. 프레임은 왼쪽 아래 구석이 자리이고(시트 옆·먼저 놓은 프레임 옆에 맞춰짐), 표제란만 놓을 때는 오른쪽 아래 구석입니다. 원점은 시트 용지 왼쪽 아래입니다(Ctrl = 맞춤 끔). 계속 놓을 수 있고 Esc 로 끝냅니다. 놓은 프레임은 테두리를 끌면 안의 내용도 같이 옮겨지고, 두 번 누르면 표제란 내용을 고칩니다.</p>' +
      '<div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap"><button id="tp-put">이 X·Y 에 놓기</button><button id="tp-frame">용지·틀...</button><button id="tp-x0">닫기</button></div>');
    tool = { k: 'tbp', prev: null };
    const kindSync = () => { const fr = TBP.querySelector('#tp-kind').value === 'frame'; TBP.querySelector('#tp-paper').disabled = TBP.querySelector('#tp-land').disabled = !fr; TBP.querySelector('#tp-hide').parentNode.style.display = fr ? 'none' : 'block'; TBP.querySelector('#tp-th').value = ''; }; kindSync();
    ['#tp-kind', '#tp-paper', '#tp-land'].forEach(q => { TBP.querySelector(q).onchange = () => { kindSync(); tbAsk(); }; });
    ['#tp-form', '#tp-th', '#tp-f'].forEach(q => { TBP.querySelector(q).onchange = tbAsk; TBP.querySelector(q).oninput = tbAsk; });
    TBP.querySelector('#tp-put').onclick = () => { const x = +TBP.querySelector('#tp-x').value, y = +TBP.querySelector('#tp-y').value; if (!isFinite(x) || !isFinite(y)) return tell('X·Y 값을 적어 주세요'); tbPut(tbP([x, y])); };
    TBP.querySelector('#tp-frame').onclick = () => { tbClose(); frameDlg(); };
    TBP.querySelector('#tp-x0').onclick = () => { tbClose(); tell('명령을 끝냈습니다'); };
    tbAsk(); tell('Title Block : 표제란을 놓을 자리를 찍으세요 (오른쪽 아래 구석 기준, Esc = 끝)'); need();
  }
  /* 놓은 표제란 고치기: 자리(X·Y)·양식·글 높이·크기, 묶음 풀기 */
  /* 57판: 프레임(테두리 + 표제란) 고치기 — 이 프레임만의 표제란 내용(전 칸), 용지·방향, 자리, 글 높이 */
  const tbLangSel = (id, L) => '<div class="f"><label for="' + id + '">항목 이름 말 (Language)</label><select id="' + id + '" style="flex:1">' + '<option value=""' + (L ? '' : ' selected') + '>양식대로 (KDF 한글·SW = 한글, KDF 영문 = 영어)</option><option value="ko"' + (L === 'ko' ? ' selected' : '') + '>한글</option><option value="en"' + (L === 'en' ? ' selected' : '') + '>English</option>' + '</select></div>';   // 62판
  const TBK = [['contract', 'CONTRACT NO (계약 번호)'], ['cage', 'CAGE (업체 코드, NCAGE)', '국방 납품 업체 식별 코드 5자리'], ['rev', 'REV (개정 기호)', 'A, B, C …'], ['weight', 'WEIGHT (무게)', '예: 1.25 kg'], ['sheet', 'SHEET (페이지)', '비우면 자동 — 예: 2 OF 5']];
  const FMORE = DPROPS.filter(p => !TBF.some(f => f[0] === p[0]) && !TBK.some(f => f[0] === p[0]));
  /* 73판 (대표님 12/06): Frame 창 = KDF 칸 순서대로 + KDF 에 없는 우리 항목(위 별도 표) + 수정 내용(오른쪽 위 표) */
  const FKDF = [['title', '도명 (Title)'], ['no', '도번 (Drawing No.) — 한 번 적으면 왼쪽 위 칸에도'], ['rev', '개정 (REV) — 왼쪽 위 칸', 'A, B, C …'], ['agency', '기관 (Agency)'], ['approve_dept', '승인부서'], ['company', '작성부서 (Company)'],
    ['designer', '설계'], ['author', '제도 (Drawn)'], ['check1', '검도 1'], ['check2', '검도 2'], ['check3', '검도 3'], ['approver', '승인'],
    ['material', '재질 (Material)'], ['alt_material', '대체가능재질'], ['heat', '열처리'], ['coat', '보호피막처리 (표면처리)'],
    ['tol_dec', '공통공차 — 소수', '예: ±0.1'], ['tol_ang', '공통공차 — 각도', '예: ±0.5°'], ['tol_frac', '공통공차 — 분수'],
    ['partno', '부품번호 (Part No.)'], ['orig', '원도'], ['related', '관련도면 (줄마다 하나)'], ['usedon', '적용부품 (줄마다 하나)'],
    ['unit', '단위', 'mm'], ['weight', '중량', '예: 1.25 (kg 붙음)'], ['sheet', '쪽 (장)', '비우면 자동 — 예: 4 장중 1 번째']];
  /* 75판 (대표님 12/06): 별도 표 없앰 — 우리 항목은 KDF 칸 안에 묻음. 수량은 부품 목록으로 */
  const FEXTRA = [['date', '날짜 → 관련도면 칸 첫 줄 (그 아래 투상법)'], ['contract', '계약번호 → 관련도면 칸'], ['cage', '업체코드 (CAGE) → 작성부서 옆', '5자리'], ['maker', '제작업체 → 작성부서가 비었을 때'], ['post', '후처리 → 보호피막처리 아래 줄']];
  function frameEdit(i, rec) {
    const xy = tbXY(rec.p || [0, 0]), d0 = doc() || {}, t0 = (d0.sheet && d0.sheet.title) || {}, dp = d0.dprops || {}, fv = rec.vals || {}, FP = PAPERS.slice(0, 6);
    const cur = k => (fv[k] != null ? fv[k] : (t0[k] != null ? t0[k] : dp[k] || ''));
    const ta = (k, label, ph) => { const v = k === 'sheet' ? (fv.sheet || '') : cur(k); return '<div class="f" style="align-items:flex-start"><label for="fv-' + k + '">' + esc(label) + '</label><textarea id="fv-' + k + '" rows="' + Math.max(1, String(v).split('\n').length) + '" placeholder="' + esc(ph || '') + '" style="flex:1;font:inherit;resize:vertical;min-height:22px">' + esc(v) + '</textarea></div>'; };
    const d = dlg(rec.name || 'Frame', F.set((rec.name || 'Frame') + ' — KDF 표제란 칸 (이 프레임만, 칸 구성은 표준 그대로)',
        FKDF.map(f => ta(f[0], f[1], f[2])).join('') +
        '<p style="margin:2px 0 0;color:var(--ink-2)">프레임마다 값이 따로입니다. Enter 로 줄을 바꿀 수 있습니다(관련도면·적용부품은 세 줄까지). 도번은 왼쪽 위 칸에도 같이 나옵니다. SW 양식에서는 그 양식에 자리가 있는 칸만 나옵니다.</p>') +
      F.set('부품 목록 (표제란 부품 목록 머리 줄 바로 위로 1번부터 쌓임)',
        '<div class="f" style="align-items:flex-start"><label for="fv-parts">한 줄에 한 품목:<br><span style="color:var(--ink-2)">품번 | 품명 | 수량 | 부품번호 | 도면번호</span></label><textarea id="fv-parts" rows="' + Math.max(2, String(fv.parts || '').split('\n').length) + '" style="flex:1;font:inherit" placeholder="비우면 원본 Product 의 부품표에서 자동 (품번·품명·수량) — 줄을 없애려면 -">' + esc(fv.parts || '') + '</textarea></div>' +
        '<div class="f"><span style="flex:1"></span><button type="button" id="fv-bom">부품표에서 채우기</button></div>') +
      F.set('KDF 칸 안에 같이 적는 우리 항목 (별도 표 없음)',
        FEXTRA.map(f => ta(f[0], f[1], f[2])).join('')) +
      F.set('수정 내용 (용지 오른쪽 위 표)',
        '<div class="f" style="align-items:flex-start"><label for="fv-history">한 줄에 하나:<br><span style="color:var(--ink-2)">부호 | 일자 | 내용 | 수령자 | 승인자 | 위치</span></label><textarea id="fv-history" rows="3" style="flex:1;font:inherit" placeholder="A | 2026-12-06 | 최초 작성 | 홍길동 | 김승인 | B3">' + esc(cur('history')) + '</textarea></div>') +
      F.set('Frame (용지·자리)',
        '<div class="f"><label for="fe-paper">Format (용지)</label><select id="fe-paper">' + FP.map(x => '<option' + (x === rec.paper ? ' selected' : '') + '>' + x + '</option>').join('') + '</select></div>' +
        '<div class="f"><label for="fe-land">Orientation</label><select id="fe-land"><option value="1"' + (rec.land === false ? '' : ' selected') + '>Landscape (가로)</option><option value="0"' + (rec.land === false ? ' selected' : '') + '>Portrait (세로)</option></select></div>' +
        '<div class="f"><label for="fe-form">Form (표제란 양식)</label><select id="fe-form">' + TBFORMS.map(f => '<option value="' + f[0] + '"' + (rec.form === f[0] ? ' selected' : '') + '>' + esc(f[1]) + '</option>').join('') + '</select></div>' +
        tbLangSel('fv-tblang', fv.tblang != null ? fv.tblang : (dp.tblang || '')) +
        '<div class="f"><label for="fv-proj">투상법 (Projection)</label><select id="fv-proj" style="flex:1">' + [['', '시트 따름 (기본 제3각법)'], ['제3각법', 'Third angle (제3각법)'], ['제1각법', 'First angle (제1각법)']].map(o => '<option value="' + o[0] + '"' + ((fv.proj || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>' +
        F.text('fe-x', 'X (왼쪽 아래 구석, 원점 기준 mm)', fmt(xy[0]), 'number') + F.text('fe-y', 'Y (mm)', fmt(xy[1]), 'number') + F.text('fe-th', 'Text height (글 높이, mm 정수)', rec.th || 3, 'number')),
      [['OK', d => { const x = +d.val('fe-x'), y = +d.val('fe-y'), th = Math.round(+d.val('fe-th')); if (!isFinite(x) || !isFinite(y) || !(th >= 1)) { tell('값을 다시 적어 주세요'); return false; }
          const vals = {}; FKDF.concat(FEXTRA).forEach(f => { vals[f[0]] = d.val('fv-' + f[0]); }); vals.history = d.querySelector('#fv-history').value; vals.parts = d.querySelector('#fv-parts').value; vals.tblang = d.val('fv-tblang'); if (!vals.sheet) delete vals.sheet; if (d.val('fv-proj')) vals.proj = d.val('fv-proj');   // 74판: 투상법은 프레임 값
          const paper = d.val('fe-paper'), set = { p: tbP([x, y]), form: d.val('fe-form'), th: paper !== rec.paper && th === (rec.th || 3) ? (TBTH[paper] || th) : th, paper, land: d.val('fe-land') === '1', vals };
          sel = null; send({ c: 'redim', i, set }); need(); }],
       ['묶음 풀기', () => { sel = null; send({ c: 'ungroup', i }); need(); }], ['Cancel']]);
    const bb = d.querySelector('#fv-bom');   // 75판: 부품표 줄을 글로 받아 고칠 수 있게
    if (bb) bb.onclick = () => { const id = ++seq; waiting[id] = r => { const t = r && r.parts; if (!t) { tell('원본이 Product 가 아니어서 부품표가 없습니다'); return; } d.querySelector('#fv-parts').value = t; }; send({ c: 'tbparts', id }); };
    requestAnimationFrame(() => { const x = d.querySelector('#fv-title'); if (x) x.select(); });
  }
  /* 68판 (대표님 12/06): 도면 속성은 시트가 아니라 프레임(테두리+표제란)의 값 — 프레임이 있으면 그 값 창, 구석 고정 틀만 있으면 옛 창, 둘 다 없으면 안내 */
  function docPropsGo() {
    const d0 = doc(); if (!d0) return tell('도면 문서가 없습니다');
    const fr = (d0.frames || []).filter(f => f && f.rec);
    const pick = fr.find(f => sel && sel.i != null && f.i === sel.i) || fr[0];
    if (pick) return frameEdit(pick.i, pick.rec);
    if ((d0.layers || []).some(l => l.name === 'FRAME' && l.n > 0)) return docPropsDlg();
    tell('도면 속성(설계·검토·승인·수정 이력 등)은 Frame 세트의 값입니다 — Frame 단추로 테두리·표제란을 먼저 놓아 주세요');
  }
  window.__drwDocProps = docPropsGo;
  window.__drwViewMenu = (i, x, y) => viewMenu(i, x, y); window.__drwViewProps = i => viewProps(i);   // 시험용
  window.__drwFrameEdit = frameEdit;
  window.__drwNewSheet = () => newSheetDlg();   // 시험용
  function tbEdit(i, rec) {
    if (rec.paper) return frameEdit(i, rec);
    const xy = tbXY(rec.p || [0, 0]);
    const d = dlg('Title Block', F.set('Title Block (놓은 표제란)',
      '<div class="f"><label for="te-form">Form (양식)</label><select id="te-form">' + TBFORMS.map(f => '<option value="' + f[0] + '"' + (rec.form === f[0] ? ' selected' : '') + '>' + esc(f[1]) + '</option>').join('') + '</select></div>' +
      F.text('te-x', 'X (오른쪽 아래 구석, 용지 왼쪽 아래 기준 mm)', fmt(xy[0]), 'number') + F.text('te-y', 'Y (mm)', fmt(xy[1]), 'number') +
      F.text('te-th', 'Text height (글 높이, mm 정수)', rec.th || 3, 'number') + F.text('te-f', 'Size factor (크기 배율, 1 = 기본)', rec.f || 1, 'number') +
      '<p style="margin:0;color:var(--ink-2)">표제란은 한 묶음입니다. 끌어서 옮기고, 여기서 자리·크기·글 높이를 고칩니다. 안의 선·글을 따로 고치려면 "묶음 풀기"를 누르세요(풀면 도면 속성이 바뀌어도 자동으로 안 따라감).</p>'),
      [['OK', d => { const x = +d.val('te-x'), y = +d.val('te-y'), th = Math.round(+d.val('te-th')), f = +d.val('te-f'); if (!isFinite(x) || !isFinite(y) || !(th >= 1) || !(f > 0)) { tell('값을 다시 적어 주세요'); return false; } sel = null; send({ c: 'redim', i, set: { p: tbP([x, y]), form: d.val('te-form'), th, f } }); need(); }],
       ['묶음 풀기', () => { sel = null; send({ c: 'ungroup', i }); need(); }], ['Cancel']]);
    requestAnimationFrame(() => { const x = d.querySelector('#te-x'); if (x) x.select(); });
  }
  /* Frame and Title Block : 용지·틀과 구석 표제란 */
  function frameDlg() {
    const d0 = doc(); if (!d0) return tell('도면 문서가 없습니다');
    if (!live()) return tell('견본 도면입니다. 틀·표제란 고치기는 엔진이 연결되면 동작합니다');
    const sh = d0.sheet || { paper: PREF.paper, landscape: PREF.landscape, third: PREF.third, title: { title: d0.name.replace(/\.[^.]+$/, ''), no: '', material: '', author: PREF.author, date: today(), company: PREF.company } };
    let kName = 'Automatic', extra = null;
    if (d0.sheet) { const f = SCALES.find(s => s[1] && Math.abs(s[1] - d0.k) < 1e-9); kName = f ? f[0] : (d0.k >= 1 ? '1:' + fmt(d0.k) : fmt(1 / d0.k) + ':1'); if (!f) extra = [kName, d0.k]; }
    if (extra) SCALES.splice(1, 0, extra);
    const hasF0 = (d0.layers || []).some(l => l.name === 'FRAME' && l.n > 0);
    const fields = hasF0 ? sheetFields(sh, kName) : kField(kName) + '<input type="hidden" id="dv-keep" value="1">', back = () => { if (extra) SCALES.splice(SCALES.indexOf(extra), 1); };
    const hasF = (d0.layers || []).some(l => l.name === 'FRAME' && l.n > 0);   // 64판: 구석 고정 틀·표제란은 원할 때만
    dlg(hasF ? 'Frame and Title Block' : 'Sheet Setup (시트 설정)', F.set('Sheet', fields + '<div class="f"><label><input type="checkbox" id="fd-draw"' + (hasF ? ' checked' : '') + '> 이 시트에 고정 테두리·표제란 그리기 (끄면 Frame 단추로 따로 놓는 방식만)</label></div><div class="f"><label><input type="checkbox" id="fd-scl"' + ((d0.dprops || {}).scl === 'paper' ? ' checked' : '') + '> 척도를 용지 기준으로 적기 (끄면 늘 1:1. 켜면 글 크기 배율이 5 일 때 "척도 1:5")</label></div>') + (hasF ? F.set('Title Block (표제란 칸 전부)', titleFieldsAll(sh.title, d0.dprops || {})) + tplField() : '<p style="margin:4px 0 0;color:var(--ink-2)">표제란·테두리 값(도명·설계·검토·승인·수정 이력 등)은 시트가 아니라 Frame 세트에 적습니다 — Frame 단추로 놓고, 놓은 프레임을 두 번 누르면 값 창이 열립니다.</p>'),
      [['OK', d => { const kv = d.val('dv-scale'), o = hasF0 ? readSheet(d) : Object.assign({ paper: sh.paper || PREF.paper || 'A3', landscape: sh.landscape !== false, third: sh.third !== false }, (() => { const k = (SCALES.find(s => s[0] === kv) || [])[1]; return k ? { k } : {}; })()), t = hasF ? readTitle(d) : null, dp = hasF ? readProps(d) : {}; if (extra && kv === extra[0]) o.k = extra[1]; keep(Object.assign({ paper: o.paper, landscape: o.landscape, third: o.third }, t ? { author: t.author, company: t.company } : {})); V.fit = true; const dr = !!(d.querySelector('#fd-draw') || {}).checked; dp.scl = (d.querySelector('#fd-scl') || {}).checked ? 'paper' : ''; send(Object.assign(o, hasF ? tplOpts(d) : {}, t ? { title: t } : {}, { c: 'frame', draw: dr })); if (hasF || dp.scl !== ((d0.dprops || {}).scl || '')) send({ c: 'docprops', set: dp }); }]].concat(hasF ? [['Drawing Properties (그 밖의 속성)...', () => { setTimeout(docPropsDlg, 0); }]] : []).concat([['Cancel']]).concat(hasF ? [['Delete', () => { send({ c: 'frame', del: true }); }]] : []), true);
    back();
  }
  /* ───── Front View (CATIA 식): 3D 창에서 면·기준 평면을 고름 → 도면으로 돌아와 미리보기를 돌려 보며 자리를 찍음 ─────
     View Creation Wizard(정면·평면·측면·등각을 한 번에)와 따로. 이웃 뷰는 Projection View 로 */
  let FV = null;
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const neg3 = a => [-a[0], -a[1], -a[2]];
  function closeFV() { if (!FV) return; if (FV.unsub) FV.unsub(); FV.pane.remove(); FV = null; if (tool && tool.k === 'fview') { tool = null; need(); } }
  function fvPane(html) {
    const pane = el('div'); pane.className = 'fvpane';
    pane.style.cssText = 'position:fixed;right:64px;top:120px;z-index:50;background:var(--chrome-2,#eef2f7);color:var(--ink,#0f172a);border:1px solid var(--line,#94a3b8);border-radius:4px;padding:8px 10px;font:12px ' + UIFONT + ';box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:300px';
    pane.innerHTML = html; document.body.append(pane); return pane;
  }
  function frontView(mode) {
    mode = mode === 'iso' || mode === '3d' ? mode : 'front';
    const TT = mode === 'iso' ? 'Isometric View' : mode === '3d' ? 'View From 3D' : 'Front View';
    if (!live()) return tell('견본 도면입니다. 뷰 만들기는 엔진이 연결되면 동작합니다');
    if (!D) return tell('도면 문서가 없습니다');
    if (S.wb === 'bg') setWB('drw');
    const srcs = SRC.srcs.filter(s => !s.empty);
    if (!srcs.length) return tell('뷰를 만들 3D 문서가 없습니다. 먼저 Part 나 Product 를 열어 주세요');
    closeFV(); tool = null;
    const st = SWp.state() || {}, drw = st.active;
    let cur0 = Math.max(0, srcs.findIndex(s => s.i === SRC.last));
    const scopeOpts = sv => ['전체 (문서 전체)'].concat((sv.parts || []).map(p => (sv.kind === 'prod' ? '부품: ' : '바디: ') + p[1]));
    const opt = a => a.map(t => '<option>' + t.replace(/</g, '&lt;') + '</option>').join('');
    const pane = fvPane('<b>' + TT + '</b><div style="margin:4px 0 6px">' + (mode === 'iso' ? '3D 문서와 범위를 고르고 <b>등각도 만들기</b>를 누르세요. 다음 화면에서 보는 쪽을 돌릴 수 있습니다.' : mode === '3d' ? '3D 창에서 정면으로 삼을 <b>기준 면</b>(평평한 면·기준 평면)을 누르세요. 다음 화면에서 둘레에 놓을 뷰(위·아래·왼쪽·오른쪽·배면·등각)와 간격을 고릅니다.' : '3D 창에서 <b>평평한 면</b>이나 <b>기준 평면</b>을 누르세요. 그 면을 정면으로 본 뷰가 도면에 나옵니다.') + '</div>' +
      '<div>3D 문서 <select id="fv-src" style="max-width:180px">' + opt(srcs.map(s => s.name)) + '</select></div>' +
      '<div style="margin-top:4px">범위 <select id="fv-scope" style="max-width:200px"></select></div>' +
      (mode === 'iso' ? '' : '<div style="margin-top:6px">기준 평면 바로 고르기: <button data-pl="xy" title="xy 평면 (위에서 봄)">xy</button> <button data-pl="yz" title="yz 평면 (오른쪽에서 봄)">yz</button> <button data-pl="zx" title="zx 평면 (앞에서 봄)">zx</button></div>') +
      '<div style="margin-top:8px;display:flex;gap:6px">' + (mode === 'iso' ? '<button id="fv-iso">등각도 만들기</button>' : '<button id="fv-go">3D 창으로</button>') + '<button id="fv-x">Cancel</button></div>');
    const q = sel2 => pane.querySelector(sel2);
    const fill = () => { const sv = srcs[cur0], sc = q('#fv-scope'); sc.innerHTML = opt(scopeOpts(sv)); const j = (sv.parts || []).findIndex(p => p[0] === sv.psel); sc.selectedIndex = j >= 0 ? j + 1 : 0; };
    q('#fv-src').selectedIndex = cur0; fill();
    q('#fv-src').onchange = () => { cur0 = q('#fv-src').selectedIndex; fill(); SWp.cmd('ActivateDocument', srcs[cur0].i); };
    q('#fv-x').onclick = () => { closeFV(); tell(TT + ' 를 그만두었습니다'); };
    if (q('#fv-go')) q('#fv-go').onclick = () => SWp.cmd('ActivateDocument', srcs[cur0].i);
    poseFirst(); scopeAll(q('#fv-scope'), () => srcs[cur0].i);
    const scopeId = () => { const sv = srcs[cur0], j = q('#fv-scope').selectedIndex; return j > 0 && sv.parts[j - 1] ? sv.parts[j - 1][0] : null; };
    const got = (r, u, raw) => {
      const again = !q('#fv-scope');   // 73판: 미리보기 창에서 기준을 다시 고를 때는 처음 창의 칸이 없음 → 고른 문서·범위 그대로
      const src = again && FV.src != null ? FV.src : srcs[cur0].i, scope = again ? FV.scope : scopeId();
      if (drw != null && (SWp.state() || {}).active !== drw) SWp.cmd('ActivateDocument', drw);
      FV.src = src; FV.scope = scope; FV.r = r; FV.u = u; FV.raw = !!raw; FV.mode = mode; FV.tt = TT;
      FV.pane.innerHTML = '<b>' + TT + '</b><div style="margin:4px 0 6px">도면을 누르면 그 자리에 놓습니다. ' + (mode === 'iso' ? '◀ ▶ 는 보는 모서리를 옆으로 돌리고, ▲ ▼ 는 위에서·아래에서 보기입니다.' : '방향을 돌리려면 화살표(키보드 ← → ↑ ↓ 도 됨).') + '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(3,34px);gap:3px;justify-content:center"><span></span><button data-rt="up" title="위쪽 면을 봄">▲</button><span></span>' +
        '<button data-rt="left" title="왼쪽 면을 봄">◀</button><button data-rt="cw" title="시계 방향으로 90°">⟳</button><button data-rt="right" title="오른쪽 면을 봄">▶</button>' +
        '<button data-rt="ccw" title="반시계 방향으로 90°">⟲</button><button data-rt="down" title="아래쪽 면을 봄">▼</button><span></span></div>' +
        (mode === '3d' ? v3dHtml() : '') +
        (mode === 'iso' ? '' : '<div style="margin-top:8px;border-top:1px solid var(--line,#94a3b8);padding-top:6px">기준 다시 고르기: <button data-pl="xy" title="xy 평면을 정면으로">xy</button> <button data-pl="yz" title="yz 평면을 정면으로">yz</button> <button data-pl="zx" title="zx 평면을 정면으로">zx</button> <button id="fv-re" title="3D 창으로 가서 면·기준 평면을 다시 누름">3D 면…</button></div>') +
        '<div style="margin-top:8px;display:flex;gap:6px;justify-content:flex-end"><button id="fv-ok"><i style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;background:var(--ok,#16a34a)"></i>OK</button><button id="fv-x2"><i style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;background:var(--cancel,#dc2626)"></i>Cancel</button></div>';
      FV.pane.querySelector('#fv-ok').onclick = fvPlace;
      FV.pane.querySelectorAll('[data-v3]').forEach(b => b.onclick = () => { const v = b.dataset.v3.split(',').filter(Boolean); V3D_POS.forEach(s => { const c = FV.pane.querySelector('#v3-' + s); if (c) c.checked = v.includes(s); }); });
      const gi = FV.pane.querySelector('#v3-gap'); if (gi) gi.onkeydown = e => e.stopPropagation();
      FV.pane.querySelectorAll('[data-rt]').forEach(b => b.onclick = () => fvTurn(b.dataset.rt));
      FV.pane.querySelector('#fv-x2').onclick = () => { closeFV(); tell(TT + ' 를 그만두었습니다'); };
      FV.pane.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => ask({ plane: b.dataset.pl }));   // 73판: 미리보기 중에도 xy·yz·zx 로 바꿈
      const re = FV.pane.querySelector('#fv-re'); if (re) re.onclick = () => { FV.r = null; if (tool && tool.k === 'fview') tool = null; need(); SWp.cmd('ActivateDocument', src); tell(TT + ' : 3D 창에서 평평한 면이나 기준 평면(xy·yz·zx)을 다시 누르세요'); };
      fvPreview();
    };
    const ask = o => { const id = ++seq; waiting[id] = r => { if (!FV) return; if (r.ok) got(r.r, r.u, r.raw); else tell(TT + ' : 그 면의 방향을 알 수 없습니다 — 평평한 면이나 xy·yz·zx 평면을 골라 주세요'); }; send(Object.assign({ c: 'vaxes', src: srcs[cur0].i, id, raw: mode === '3d' }, o)); };
    if (mode === 'iso') {
      FV = { pane, drw, unsub: null };
      q('#fv-iso').onclick = () => { const a = isoAxes(1, -1, 1); got(a[0], a[1], true); };
      if (srcs.length === 1 && !(srcs[0].parts || []).length) q('#fv-iso').onclick();
      else tell('Isometric View : 3D 문서와 범위를 고르고 "등각도 만들기"를 누르세요');
      return;
    }
    pane.querySelectorAll('[data-pl]').forEach(b => b.onclick = () => ask({ plane: b.dataset.pl }));
    FV = { pane, drw, unsub: SWp.onPick ? SWp.onPick(pk => {
      if (!FV || FV.r || !pk) return;
      const pm = /\b(xy|yz|zx)\b/i.exec(String(pk.name || '').replace(/[_\\/.]/g, ' '));   // 73판: 'Part1\\xy plane'·'XY Plane' 처럼 앞뒤가 붙은 이름도
      if (pk.kind === 'face' && Array.isArray(pk.n) && pk.n.length === 3 && (pk.instance != null || pk.context)) ask({ n: pk.n });   // 조립 안 다른 부품의 면: 조립 좌표 법선
      else if (pk.kind === 'face' && typeof pk.feature === 'number' && pk.face != null) ask({ feature: pk.feature, face: pk.face });
      else if (pk.kind === 'plane' && pm) ask({ plane: pm[1].toLowerCase() });
      else if (pk.kind === 'plane') ask({ plane: String(pk.name || '').toLowerCase() });
      else tell(TT + ' : 면이나 기준 평면을 눌러 주세요 (선·점은 안 됨)');
    }) : null };
    if (srcs.length && SWp.cmd) SWp.cmd('ActivateDocument', srcs[cur0].i);
    tell(TT + ' : 3D 창에서 ' + (mode === '3d' ? '기준 면' : '평평한 면') + '이나 기준 평면(xy·yz·zx)을 누르세요');
  }
  /* Front View 미리보기의 처음 자리: 시트 왼쪽 위 (3각법 정면도 자리), 이미 뷰가 있으면 그 오른쪽 빈 곳 */
  function fvSpot() {
    const d0 = doc(), sh = d0 && d0.sheet;
    const r = sh && sh.rect ? sh.rect : d0 && d0.bbox ? d0.bbox : [0, 0, 420, 297];
    const vs = (d0 && d0.views) || [];
    if (!vs.length) return [r[0] + (r[2] - r[0]) * 0.32, r[1] + (r[3] - r[1]) * 0.6];
    const x1 = Math.max(...vs.map(w => w.r ? w.r[2] : r[0]));
    return [Math.min(r[2] - (r[2] - r[0]) * 0.15, x1 + (r[2] - r[0]) * 0.18), r[1] + (r[3] - r[1]) * 0.6];
  }
  /* 등각으로 보는 축: (a,b,c) 쪽 모서리에서 봄 (기본 = 오른쪽 앞 위 = 1,-1,1). Z 가 화면 위 */
  function isoAxes(a, b, c) {
    const s = 1 / Math.sqrt(3), n = [a * s, b * s, c * s], d = n[2];
    let u = [-d * n[0], -d * n[1], 1 - d * n[2]]; const l = Math.hypot(u[0], u[1], u[2]); u = u.map(x => x / l);
    return [cross3(u, n), u];
  }
  /* View From 3D (대표님 12/05): 기준 면의 정면도 둘레에 놓을 뷰와 간격을 고름. 가운데 = 정면(늘 있음) */
  const V3D_POS = ['top', 'bottom', 'left', 'right', 'rear', 'iso'];
  function v3dHtml() {
    const on = p => (PREF.v3dLayout || ['top', 'right']).includes(p);
    const cb = (p, t) => '<label style="display:flex;flex-direction:column;align-items:center;border:1px solid var(--line,#94a3b8);border-radius:3px;padding:2px 0;font-size:11px"><input type="checkbox" id="v3-' + p + '"' + (on(p) ? ' checked' : '') + '>' + t + '</label>';
    return '<div style="margin-top:8px"><b>함께 놓을 뷰</b> (화면에서 놓이는 자리)</div>' +
      '<div style="display:grid;grid-template-columns:repeat(4,56px);gap:3px;margin-top:4px">' +
      '<span></span>' + cb('top', '위') + cb('iso', '등각') + '<span></span>' +
      cb('left', '왼쪽') + '<label style="display:flex;align-items:center;justify-content:center;border:1px solid var(--line,#94a3b8);border-radius:3px;font-size:11px;background:var(--chrome-3,#dbe3ee)">정면</label>' + cb('right', '오른쪽') + cb('rear', '배면') +
      '<span></span>' + cb('bottom', '아래') + '<span></span><span></span></div>' +
      '<div style="margin-top:4px">빠른 고르기: <button data-v3="">정면만</button> <button data-v3="top,right">3면</button> <button data-v3="top,right,iso">3면+등각</button> <button data-v3="top,bottom,left,right,rear,iso">모두</button></div>' +
      '<div style="margin-top:6px">뷰 사이 간격 <input id="v3-gap" type="number" min="0" step="any" style="width:64px" value="' + (PREF.v3dGap != null ? PREF.v3dGap : 30) + '"> mm (용지 기준)</div>';
  }
  function v3dRead() {
    const p = FV && FV.pane; if (!p || !p.querySelector('#v3-gap')) return null;
    const sides = V3D_POS.filter(s => { const c = p.querySelector('#v3-' + s); return c && c.checked; }), g = parseFloat(p.querySelector('#v3-gap').value);
    return { sides, gap: isFinite(g) && g >= 0 ? g : 30 };
  }
  function fvPlace() {
    const t = tool; if (!t || t.k !== 'fview') return;
    if (!t.pv) return tell((t.tt || 'Front View') + ' : 미리보기를 만드는 중입니다');
    const o = { c: 'view1', src: t.src, scope: t.scope, r: t.r, u: t.u, at: t.at, hidden: t.mode === 'iso' ? false : PREF.hidden !== false, title: t.tt || 'Front View' };
    if (t.raw) o.raw = true; if (t.mode === 'iso') o.nm = '등각도';
    const m3 = t.mode === '3d' ? v3dRead() : null;
    if (m3) { o.c = 'views3d'; o.sides = m3.sides.filter(s => s !== 'iso'); o.iso = m3.sides.includes('iso'); o.gap = m3.gap; PREF.v3dLayout = m3.sides; PREF.v3dGap = m3.gap; V.fit = true; }
    tool = null; closeFV(); send(o); need();
  }
  function fvTurn(k) {
    if (!FV || !FV.r) return;
    const r = FV.r, u = FV.u, n = cross3(r, u);
    if (FV.mode === 'iso') {   // 등각도: ◀▶ = 세로축 둘레로 90°, ▲▼ = 위·아래에서 보기, ⟳⟲ = 종이 위에서 90°
      const sg = x => (x < 0 ? -1 : 1); let a = sg(n[0]), b = sg(n[1]), c = sg(n[2]);
      if (k === 'left' || k === 'right') { const t = k === 'right' ? [-b, a] : [b, -a]; a = t[0]; b = t[1]; }
      else if (k === 'up' || k === 'down') c = k === 'up' ? 1 : -1;
      if (k === 'cw' || k === 'ccw') { const T2 = k === 'cw' ? [u, neg3(r)] : [neg3(u), r]; FV.r = T2[0]; FV.u = T2[1]; }
      else { const ax = isoAxes(a, b, c); FV.r = ax[0]; FV.u = ax[1]; }
      return fvPreview();
    }
    const T = { right: [neg3(n), u], left: [n, u], up: [r, neg3(n)], down: [r, n], cw: [u, neg3(r)], ccw: [neg3(u), r] }[k];
    if (!T) return; FV.r = T[0]; FV.u = T[1]; fvPreview();
  }
  function fvPreview() {
    const id = ++seq;
    waiting[id] = r => {
      if (!FV) return;
      const put = () => {
        if (!FV) return; if (!isDraft()) return setTimeout(put, 60);
        const at = (tool && tool.k === 'fview' && tool.at) || fvSpot();
        const hold = !!(tool && tool.k === 'fview' && tool.hold);
        tool = { k: 'fview', src: FV.src, scope: FV.scope, r: FV.r, u: FV.u, raw: FV.raw, mode: FV.mode, tt: FV.tt, pv: r, at, hold }; need();
        tell((FV.tt || 'Front View') + ' : 미리보기 자리를 확인하고 OK 를 누르거나, 도면을 눌러 그 자리에 놓으세요 (화살표로 방향 돌리기, Esc = 그만)');
      };
      put();
    };
    send({ c: 'vprev', src: FV.src, scope: FV.scope, r: FV.r, u: FV.u, raw: !!FV.raw, id });
  }
  /* Projection View: 고른 뷰(없으면 정면도) 둘레로 마우스를 옮기면 위·아래·왼쪽·오른쪽 투영 뷰가 정렬된 채로 따라옴 */
  function projView() {
    if (!live()) return tell('견본 도면입니다. 뷰 만들기는 엔진이 연결되면 동작합니다');
    const vs = (doc() && doc().views) || [];
    let v = sel && sel.view != null && vs[sel.view] && vs[sel.view].ax ? sel.view : vs.findIndex(w => w.ax && w.kind === 0);
    if (v < 0) v = vs.findIndex(w => w.ax);
    if (v < 0) return tell('Projection View : 3D 에서 만든 뷰가 없습니다. 먼저 Front View 로 정면도를 넣으세요');
    if (S.wb === 'bg') setWB('drw');
    closeFV(); sel = null;
    tool = { k: 'pview', v, cache: {}, side: null, asked: {} };
    tell('Projection View : ' + vnm(vs[v].name) + ' 의 위·아래·왼쪽·오른쪽으로 마우스를 옮겨 자리를 찍으세요 (Esc = 그만)'); need();
  }
  function pvPane() {
    closeFV();
    const pane = fvPane('<b>Projection View</b><div style="margin:4px 0 6px">미리보기 자리를 확인하고 OK 를 누르세요. 도면의 다른 쪽을 누르면 그쪽으로 다시 고릅니다.</div><div style="display:flex;gap:6px;justify-content:flex-end"><button id="pv-ok">OK</button><button id="pv-x">Cancel</button></div>');
    FV = { pane, unsub: null, pv: true };
    pane.querySelector('#pv-ok').onclick = pvPlace;
    pane.querySelector('#pv-x').onclick = () => { tool = null; closeFV(); need(); tell('Projection View 를 그만두었습니다'); };
  }
  function pvPlace() {
    const t = tool; if (!t || t.k !== 'pview' || !t.side || !t.at) return;
    tool = null; closeFV(); send({ c: 'view1', parent: t.v, side: t.side, at: t.at, hidden: PREF.hidden !== false }); need();
  }
  function pviewMove() {
    const t = tool; if (!t || t.k !== 'pview' || !cur || t.hold) return;
    const w = (doc().views || [])[t.v]; if (!w) return;
    const cx = (w.r[0] + w.r[2]) / 2, cy = (w.r[1] + w.r[3]) / 2, dx = cur[0] - cx, dy = cur[1] - cy;
    t.side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'top' : 'bottom');
    if (!t.cache[t.side] && !t.asked[t.side]) {
      const side = t.side, id = ++seq; t.asked[side] = 1;
      waiting[id] = r => { if (tool === t) { t.cache[side] = r; need(); } };
      send({ c: 'vprev', parent: t.v, side, id });
    }
  }

  /* ───── 표제란 칸 바로 고치기: 배경에서(또는 표제란을) 두 번 누르면 그 칸만 고치는 창 ───── */
  function tbCellAt(p) {
    const d0 = doc(), sh = d0 && d0.sheet; if (!sh || !sh.rect || !sh.has) return null;
    const k = d0.k || 1, r = sh.rect, pw = (r[2] - r[0]) / k, ph = (r[3] - r[1]) / k;
    const tbw = Math.min(170, (pw - 20) * 0.62), tbh = 8 * (ph >= 290 ? 7 : ph >= 200 ? 5.6 : 4.6), f = tbw / 170;   // 48판: 8줄 표제란
    const x0 = r[2] - 10 * k - tbw * k, y0 = r[1] + 10 * k, x1 = r[2] - 10 * k, y1 = y0 + tbh * k;
    if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) return null;
    const row = Math.min(7, Math.floor((y1 - p[1]) / (tbh * k / 8))), cx = (p[0] - x0) / (f * k), col = cx < 20 ? 0 : cx < 85 ? 1 : cx < 105 ? 2 : 3;
    const F2 = [[['title', '도명 (Title)'], ['no', '도번 (Drawing No.)']], [['material', '재질 (Material)'], null], [['dp:coat', '표면처리'], ['dp:post', '후처리']], [['dp:qty', '수량'], ['dp:maker', '제작업체']],
      [['author', '작성 (Author)'], ['date', '날짜 (Date)']], [['dp:check1', '검토'], ['dp:approver', '승인']], [null, null], [['company', '회사 (Company)'], null]];
    return { row, col, f: F2[row][col < 2 ? 0 : 1] };
  }
  function titleCell(p) {
    const c = tbCellAt(p), d0 = doc();
    if (!c || !c.f || !live()) return frameDlg();   // 척도·투상·용지 칸이나 표제란 밖 → 전체 창
    const [key, label] = c.f, t = (d0.sheet && d0.sheet.title) || {};
    if (key.startsWith('dp:')) {   // 도면 속성 칸 (모든 시트 같은 값)
      const dk = key.slice(3), dd = dlg('표제란 고치기 — ' + label, F.set('Title Block', F.text('tc-v', label + ' (도면 속성, 모든 시트)', (d0.dprops || {})[dk] || '')),
        [['OK', d => { const set = {}; set[dk] = d.val('tc-v'); send({ c: 'docprops', set }); }], ['도면 속성...', () => { setTimeout(docPropsDlg, 0); }], ['Cancel']], true);
      requestAnimationFrame(() => { const i = dd.querySelector('#tc-v'); if (i) { i.focus(); i.select(); } });
      return;
    }
    const d = dlg('표제란 고치기 — ' + label, F.set('Title Block', F.text('tc-v', label, t[key] || '')),
      [['OK', d => { const o = {}; o[key] = d.val('tc-v'); if (key === 'author' || key === 'company') { const kp = {}; kp[key] = o[key]; keep(kp); } send({ c: 'frame', keep_k: true, title: o }); }],
       ['전체 창...', () => { setTimeout(frameDlg, 0); }], ['Cancel']], true);
    requestAnimationFrame(() => { const i = d.querySelector('#tc-v'); if (i) { i.focus(); i.select(); } });
  }
  /* 글자 고치기 (두 번 누름) */
  function retextDlg(ent) {
    const q = ent.g || {};
    const d = dlg('Text 고치기', F.set('Text', F.text('rt-s', 'Text', q.text || '') + F.text('rt-h', 'Height (mm)', fmt(q.h || 3.5), 'number')),
      [['OK', d => { const s2 = d.val('rt-s'); if (!s2.trim()) { tell('글자를 적어 주세요 (지우려면 Delete)'); return false; } sel = null; send({ c: 'retext', i: ent.i, s: s2, h: Math.max(.1, +d.val('rt-h') || q.h || 3.5) }); }], ['Cancel']], true);
    requestAnimationFrame(() => { const i = d.querySelector('#rt-s'); if (i) { i.focus(); i.select(); } });
  }
  /* ───── 치수 속성 (CATIA: 치수 > Properties) ───── */
  const TOLS = [['none', '없음 (None)'], ['sym', '± 대칭 공차 (±0.05)'], ['dev', '위·아래 공차 (+0.1 / −0.05)'], ['lim', '한계 치수 (최대 / 최소)']];
  const PRECS = [['-1', 'Auto (소수 1자리까지)'], ['0', '0 (정수)'], ['1', '0.0'], ['2', '0.00'], ['3', '0.000']];
  /* CATIA Drafting > Properties 의 탭을 따름: Value · Tolerance · Font · Dimension Line · Extension Line · Dimension Texts.
     여러 치수를 고르면 바꾼 칸만 모두에 적용 (CATIA 와 같음). 글꼴은 하나로 통일, 치수선 굵기는 KS 대로 가는 실선 고정 */
  const ARROWS = [['closed', '닫힌 세모 (Filled/Closed, 기계 도면 기본)'], ['open', '열린 화살 (Open)'], ['dot', '점 (Dot)'], ['slash', '빗금 (Slash, 건축)'], ['none', '없음 (None)']];
  const ASIDE = [['', '자동 (좁으면 밖)'], ['in', '안쪽 (Inside)'], ['out', '바깥쪽 (Outside: 보조선 밖에서 안으로)']];
  const SYMBS = [['', '치수 종류대로 (자동)'], ['none', '없음'], ['Ø', 'Ø (지름)'], ['R', 'R (반지름)'], ['SØ', 'SØ (구 지름)'], ['SR', 'SR (구 반지름)'], ['□', '□ (정사각형)'], ['M', 'M (미터 나사)']];
  const TOLPOS = [['', '가운데 (기본)'], ['sup', '위첨자 (위로 올림)'], ['sub', '아래첨자 (아래로 내림)']];
  const BENDS = [['', '직선 (글이 선을 따라감)'], ['r', '꺾은 선 — 오른쪽으로 수평'], ['l', '꺾은 선 — 왼쪽으로 수평']];
  const FRAMES = [['', '없음'], ['box', '상자 (이론적으로 정확한 치수 □)'], ['under', '밑줄 (비례가 아닌 치수)'], ['paren', '괄호 (참고 치수)']];
  const hex = c => '#' + (c || [0, 255, 255]).map(x => ('0' + (+x).toString(16)).slice(-2)).join('');
  const unhex = h => [1, 3, 5].map(j => parseInt(h.slice(j, j + 2), 16));
  function dimPropsDlg(i, rec, ids) {
    const pr = (rec && rec.props) || {}, kind = (rec && rec.kind) || 'lin', many = ids && ids.length > 1, norec = !rec;
    const tv = TOLS.find(t => t[0] === (pr.tol || 'none')) || TOLS[0], pv = PRECS.find(t => +t[0] === (pr.prec == null ? -1 : pr.prec)) || PRECS[0];
    const KN = { dia: '지름', rad: '반지름', angle: '각도', aligned: '기울어진', chained: '연속(직렬)', stacked: '병렬', cumulated: '누진' };
    const pick = (L, v) => (L.find(t => t[0] === (v || '')) || L[0])[1];
    const round1 = !many && !norec && (kind === 'dia' || kind === 'rad');
    const TABS = [['v', 'Value (값)'], ['t', 'Tolerance (공차)'], ['f', 'Font (글)'], ['l', 'Dimension Line (치수선·화살)'], ['e', 'Extension Line (보조선)'], ['x', 'Dimension Texts (글 위치·틀)']];
    const pane = (k, html) => `<div class="dp-pane" data-p="${k}" style="${k === 'v' ? '' : 'display:none'}">${html}</div>`;
    const head = (many ? `<p style="margin:0 0 6px;color:var(--ink-2)">치수 ${ids.length}개를 골랐습니다. 바꾼 칸만 모두에 적용합니다.</p>` : '') +
      (norec ? '<p style="margin:0 0 6px;color:var(--ink-2)">뷰를 만들 때 자동으로 넣은 치수는 색만 바뀝니다. 모양까지 바꾸려면 지우고 Dimensions 로 다시 넣어 주세요.</p>' : '') +
      `<div class="dp-tabs" style="display:flex;flex-wrap:wrap;gap:2px;margin:0 0 6px;border-bottom:1px solid var(--line,#888)">${TABS.map((t, j) => `<button type="button" data-t="${t[0]}" style="padding:3px 8px;${j ? 'opacity:.6' : 'font-weight:600'}">${esc(t[1])}</button>`).join('')}</div>`;
    const html = head +
      pane('v', F.set('Value (값)', F.sel('dp-prec', '자릿수 (Precision)', PRECS.map(t => t[1]), pv[1]) +
        F.sel('dp-symb', '앞 기호 (Ø · R · 없음)', SYMBS.map(t => t[1]), pick(SYMBS, pr.symb)) +
        F.text('dp-txt', '가짜 치수 (Fake dimension: 값 대신 쓸 글, 비우면 실제 값)', pr.txt || '') +
        F.text('dp-pre', '앞 글 (Prefix, 예: 2×)', pr.prefix || '') + F.text('dp-suf', '뒤 글 (Suffix, 예: (참고), TYP)', pr.suffix || ''))) +
      pane('t', F.set('Tolerance (공차)', F.sel('dp-tol', '공차 종류', TOLS.map(t => t[1]), tv[1]) + F.text('dp-up', '위 공차 (+, 대칭 공차는 이 값)', pr.up != null ? pr.up : 0.1, 'number') + F.text('dp-lo', '아래 공차 (−0.05 처럼 부호까지)', pr.lo != null ? pr.lo : -0.1, 'number') +
        F.text('dp-tolh', '공차 글 크기 (본 치수의 배, 0.3 ~ 1.0)', pr.tolh || 0.6, 'number') + F.sel('dp-tolpos', '공차 글 자리', TOLPOS.map(t => t[1]), pick(TOLPOS, pr.tolpos)))) +
      pane('f', F.set('Font (글)', `<div class="f"><label>글꼴</label><span>${esc(fontText())} (도면 전체 하나)</span></div>` + F.text('dp-h', '글 높이 (mm, 0 = 시트 기본)', pr.h || 0, 'number') +
        `<div class="f"><label for="dp-tcol">글 색 (Color)</label><input type="color" id="dp-tcol" value="${hex(pr.tcol)}"></div>`)) +
      pane('l', F.set('Dimension Line (치수선·화살)', `<div class="f"><label for="dp-lcol">선·화살 색 (Color)</label><input type="color" id="dp-lcol" value="${hex(pr.lcol)}"></div>` +
        `<div class="f"><label>굵기 (Thickness)</label><span>가는 실선 (KS: 치수선·보조선은 가는 실선)</span></div>` +
        F.sel('dp-arrow', '화살 모양 (Symbol shape)', ARROWS.map(t => t[1]), pick(ARROWS, pr.arrow)) + F.text('dp-alen', '화살 길이 (mm, 0 = 기본 3.5)', pr.alen || 0, 'number') +
        F.sel('dp-aside', '화살 자리 (Inside / Outside)', ASIDE.map(t => t[1]), pick(ASIDE, pr.aside)) +
        (round1 ? F.sel('dp-kind', '치수 종류 (지름 ↔ 반지름)', ['지름 (Ø)', '반지름 (R)'], kind === 'rad' ? '반지름 (R)' : '지름 (Ø)') + F.sel('dp-bend', '지시선 꼴', BENDS.map(t => t[1]), pick(BENDS, rec.bend)) + F.chk('dp-flip', '화살 뒤집기 (안쪽 ↔ 바깥쪽)', !!rec.aflip) : ''))) +
      pane('e', F.set('Extension Line (보조선)', F.chk('dp-ext1', '보조선 1 보이기', pr.ext1 !== false) + F.chk('dp-ext2', '보조선 2 보이기', pr.ext2 !== false) +
        F.text('dp-ovr', '넘김 (Overrun, 치수선 밖으로 mm)', pr.ovr != null ? pr.ovr : 1.5, 'number') + F.text('dp-gap', '띄움 (Blanking, 형상에서 mm)', pr.gap != null ? pr.gap : 0.8, 'number'))) +
      pane('x', F.set('Dimension Texts (글 위치·틀)', F.text('dp-toff', '글을 치수선 따라 옮김 (mm, + = 오른쪽/위)', pr.toff || 0, 'number') +
        F.sel('dp-frame', '틀 (Framing)', FRAMES.map(t => t[1]), pick(FRAMES, pr.frame)) +
        '<p style="margin:4px 0 0;color:var(--ink-2)">치수 전체를 끌면 치수선 자리가 바뀝니다. 앞 글·뒤 글은 Value 탭에 있습니다.</p>'));
    const KEYS = { 'dp-prec': ['prec'], 'dp-txt': ['txt'], 'dp-pre': ['prefix'], 'dp-suf': ['suffix'], 'dp-tol': ['tol', 'up', 'lo'], 'dp-up': ['tol', 'up', 'lo'], 'dp-lo': ['tol', 'up', 'lo'], 'dp-h': ['h'],
      'dp-tcol': ['tcol'], 'dp-lcol': ['lcol'], 'dp-arrow': ['arrow'], 'dp-alen': ['alen'], 'dp-aside': ['aside'], 'dp-ext1': ['ext1'], 'dp-ext2': ['ext2'], 'dp-ovr': ['ovr'], 'dp-gap': ['gap'], 'dp-toff': ['toff'], 'dp-frame': ['frame'], 'dp-symb': ['symb'], 'dp-tolh': ['tolh'], 'dp-tolpos': ['tolpos'] };
    const dirty = new Set(Object.keys(pr).filter(k => !many));
    const d = dlg('Dimension Properties (치수 속성) — ' + (many ? '치수 ' + ids.length + '개' : (KN[kind] || (rec && rec.vertical ? '세로' : '가로')) + ' 치수'), html,
      [['OK', d => {
        const all = { prefix: d.val('dp-pre'), txt: d.val('dp-txt'), suffix: d.val('dp-suf'), prec: +(PRECS.find(t => t[1] === d.val('dp-prec')) || PRECS[0])[0],
          tol: (TOLS.find(t => t[1] === d.val('dp-tol')) || TOLS[0])[0], up: +d.val('dp-up') || 0, lo: +d.val('dp-lo') || 0, h: Math.max(0, +d.val('dp-h') || 0),
          tcol: unhex(d.val('dp-tcol')), lcol: unhex(d.val('dp-lcol')), arrow: (ARROWS.find(t => t[1] === d.val('dp-arrow')) || ARROWS[0])[0], alen: Math.max(0, +d.val('dp-alen') || 0),
          aside: (ASIDE.find(t => t[1] === d.val('dp-aside')) || ASIDE[0])[0], ext1: d.on('dp-ext1'), ext2: d.on('dp-ext2'), ovr: Math.max(0, +d.val('dp-ovr')), gap: Math.max(0, +d.val('dp-gap')),
          toff: +d.val('dp-toff') || 0, frame: (FRAMES.find(t => t[1] === d.val('dp-frame')) || FRAMES[0])[0],
          symb: (SYMBS.find(t => t[1] === d.val('dp-symb')) || SYMBS[0])[0], tolh: Math.min(1, Math.max(0.3, +d.val('dp-tolh') || 0.6)), tolpos: (TOLPOS.find(t => t[1] === d.val('dp-tolpos')) || TOLPOS[0])[0] };
        const props = {};
        if (many || norec) { dirty.forEach(k => { if (k in all) props[k] = all[k]; }); if (!Object.keys(props).length) { tell('바꾼 칸이 없습니다'); return false; } }
        else { ['prefix', 'txt', 'suffix', 'prec', 'tol', 'up', 'lo', 'h'].forEach(k => props[k] = all[k]); dirty.forEach(k => { if (k in all) props[k] = all[k]; }); }
        sel = null;
        if (many || norec) send({ c: 'dprops', ids, props });
        else if (round1) send({ c: 'redim', i, props, set: { kind: d.val('dp-kind').startsWith('반지름') ? 'rad' : 'dia', bend: (BENDS.find(t => t[1] === d.val('dp-bend')) || BENDS[0])[0], aflip: d.on('dp-flip') } });
        else send({ c: 'redim', i, props });
      }], ['Cancel']], true);
    d.querySelectorAll('.dp-tabs button').forEach(b => b.onclick = e => { e.preventDefault();
      d.querySelectorAll('.dp-tabs button').forEach(x => { x.style.opacity = x === b ? '1' : '.6'; x.style.fontWeight = x === b ? '600' : ''; });
      d.querySelectorAll('.dp-pane').forEach(p => p.style.display = p.dataset.p === b.dataset.t ? '' : 'none'); });
    Object.keys(KEYS).forEach(id => { const x = d.querySelector('#' + id); if (x) { const f = () => KEYS[id].forEach(k => dirty.add(k)); x.addEventListener('input', f); x.addEventListener('change', f); } });
    return d;
  }
  /* 47판: 치수 바로 바꾸기 — Ø ↔ R, 화살 뒤집기, 지시선 꺾기 (오른쪽 메뉴, 고른 치수의 화살을 한 번 더 찍기) */
  const isRound = rec => rec && rec.c === 'dim' && (rec.kind === 'dia' || rec.kind === 'rad');
  function dimSet(i, rec, set, say) { sel = null; send({ c: 'redim', i, props: rec.props || {}, set }); need(); if (say) tell(say); }
  function dimFlip(i, rec) {
    if (isRound(rec)) return dimSet(i, rec, { aflip: !rec.aflip });
    const pr = Object.assign({}, rec.props || {}); pr.aside = pr.aside === 'out' ? 'in' : 'out';
    sel = null; send({ c: 'redim', i, props: pr }); need();
  }
  const dimQuick = () => {
    const r = sel && sel.rec;
    if (r && r.c === 'note' && (r.kind === 'gdt' || r.kind === 'datum')) { const i = sel.i; return [{ sep: true }].concat(LEADS.map(t => ({ label: (((r.lead || '') === t[0]) ? '✓ ' : '') + '지시선: ' + t[1], fn: () => { sel = null; send({ c: 'redim', i, set: { lead: t[0] } }); need(); } }))); }
    if (!r || r.c !== 'dim') return [];
    const i = sel.i, L = [{ sep: true }, { label: '화살 뒤집기 (안쪽 ↔ 바깥쪽)', fn: () => dimFlip(i, r) }];
    if (isRound(r)) L.push({ label: r.kind === 'dia' ? '반지름(R) 치수로 바꾸기' : '지름(Ø) 치수로 바꾸기', fn: () => dimSet(i, r, { kind: r.kind === 'dia' ? 'rad' : 'dia' }) },
      { label: '지시선: 직선', fn: () => dimSet(i, r, { bend: '' }) }, { label: '지시선: 꺾어서 오른쪽', fn: () => dimSet(i, r, { bend: 'r' }) }, { label: '지시선: 꺾어서 왼쪽', fn: () => dimSet(i, r, { bend: 'l' }) });
    return L;
  };
  function selDimProps() {
    if (!sel || sel.i == null || sel.view != null) return tell('치수 속성: 치수를 먼저 고르세요 (Ctrl 로 여러 개)');
    const list = [sel].concat(sel.more || []).filter(x => x.rec || x.layer === 'DIM'), ids = list.map(x => x.i);
    if (!list.length) return tell('치수 속성: 고른 것 가운데 치수가 없습니다');
    const withRec = list.find(x => x.rec && x.rec.c !== 'note');
    if (list.length === 1 && list[0].rec) return recEdit(list[0].i, list[0].rec);
    dimPropsDlg(list[0].i, withRec ? withRec.rec : null, ids);
  }
  window.drwDimProps = selDimProps;

  /* Insert > Text */
  function textDlg() {
    const d0 = doc(); if (!d0) return tell('도면 문서가 없습니다');
    if (!live()) return tell('견본 도면입니다. 글자 넣기는 엔진이 연결되면 동작합니다');
    if (S.wb === 'bg') setWB('drw');
    const d = dlg('Text', F.set('Text', F.text('dx-s', 'Text', '') + F.text('dx-h', 'Height (mm)', fmt(3.5 * (d0.k || 1) * 10) / 10, 'number') + F.text('dx-a', 'Angle (deg)', 0, 'number')),
      [['OK', d => { const s = d.val('dx-s').trim(); if (!s) { tell('글자를 적어 주세요'); return false; } sel = null; tool = { k: 'text', s, h: Math.max(.1, +d.val('dx-h') || 3.5), ang: +d.val('dx-a') || 0 }; tell('글자를 둘 자리를 찍으세요 (Esc = 그만)'); }], ['Cancel']]);
    requestAnimationFrame(() => { const i = d.querySelector('#dx-s'); if (i) i.focus(); });
  }

  /* ───── 트리: Drawing > Sheet.1 > 레이어 ───── */
  const tree0 = window.tree;
  window.tree = () => {
    if (!isDraft()) return tree0();
    const box = $('#tree'), d = doc(); box.hidden = !S.treeOn; box.innerHTML = '';
    const row = (cls, glyph, text, kids, open) => { const li = el('li'), r = el('div', 'row ' + cls, `<span class="tw">${kids ? (open ? '−' : '+') : ''}</span><span class="gl">${glyph}</span><span class="nm">${esc(text)}</span>`); li.append(r); li.r = r; return li; };
    const ul = el('ul');
    if (!d) { ul.append(row('k-part', GLYPH.part, '(도면 없음)')); box.append(ul); return; }
    const openS = !S.closed['drw:sheet'], root = row('k-part', GLYPH.part, d.name, true, true), u1 = el('ul');
    const sheetName = 'Sheet.1' + (d.sheet ? '  (' + d.sheet.paper + (d.sheet.landscape ? (vnm('정면도') === '정면도' ? ' 가로' : ' landscape') : (vnm('정면도') === '정면도' ? ' 세로' : ' portrait')) + ((d.dprops || {}).scl === 'paper' ? ' · ' + (d.k >= 1 ? '1:' + fmt(d.k) : fmt(1 / d.k) + ':1') : '') + ')' : '');
    const views = d.views || [];
    const sh = row('k-body' + (S.wb === 'bg' ? ' inwork' : ''), GLYPH.body, sheetName, d.layers.length + views.length > 0, openS);
    sh.r.querySelector('.tw').onclick = e => { e.stopPropagation(); S.closed['drw:sheet'] = openS; tree(); };
    sh.r.onclick = () => tell(sheetName + ' — 도형 ' + d.n + '개');
    sh.r.ondblclick = frameDlg;
    sh.r.addEventListener('click', () => { selSheet = d.page || 0; sel = null; selLayer = -1; need(); tell((pagesOf(d)[selSheet] || 'Sheet.1') + ' 시트를 골랐습니다 (Delete = 시트 지우기, 오른쪽 단추 = 메뉴)'); });
    if (openS && d.layers.length + views.length + (d.frames || []).length) { const u2 = el('ul');
      views.forEach((vw, i) => { const li = row('k-sketch' + (vw.hid ? ' hid' : '') + (selViews().includes(i) ? ' sel' : ''), GLYPH.plane || GLYPH.feat, vnm(vw.name) + (vw.hid ? '  · 숨김' : '')); li.r.title = '누르면 뷰를 고름 (Space = 숨기기/보이기, 끌어 옮기기, 오른쪽 단추 = 메뉴, Delete = 지우기)'; li.r.title = '누르면 뷰를 고름 (끌어 옮기기, 오른쪽 단추 = 메뉴, Delete = 지우기)'; li.r.onclick = e => { selLayer = -1; selView(i, e.ctrlKey || e.metaKey); }; li.r.oncontextmenu = e => { e.preventDefault(); selLayer = -1; selView(i); viewMenu(i, e.clientX, e.clientY); }; li.r.ondblclick = () => viewProps(i); u2.append(li); });
      (d.frames || []).forEach(f => { const li = row('k-sketch', GLYPH.feat, (f.name || 'Frame') + '  (' + ((f.rec && f.rec.paper) || '') + ')'); li.r.title = '누르면 이 프레임의 표제란 내용·용지를 고칩니다 (도면에서는 테두리를 끌어 옮김)'; li.r.onclick = () => frameEdit(f.i, f.rec || {}); u2.append(li); });
      d.layers.forEach((l, i) => { if (!l.n) return; const li = row('k-feat' + (l.on ? '' : ' hid') + (selLayer === i ? ' sel' : ''), GLYPH.feat, l.name + '  (' + l.n + ')' + (l.on ? '' : '  · 숨김')); li.r.title = '누르면 고름, 오른쪽 단추 = 보이기·숨기기·속성, Space = 숨기기/보이기'; li.r.onclick = () => { selLayer = i; sel = null; tree(); need(); tell('레이어 ' + l.name + ' 고름 · 도형 ' + l.n + '개 (오른쪽 단추 = 속성, Space = ' + (l.on ? '숨기기' : '보이기') + ')'); }; li.r.ondblclick = () => layerProps(i); li.r.oncontextmenu = e => { e.preventDefault(); selLayer = i; sel = null; tree(); layerMenu(i, e.clientX, e.clientY); }; u2.append(li); }); sh.append(u2); }
    const pages = d.pages || ['Sheet.1'], pg = d.page || 0;
    sh.r.querySelector('.nm').textContent = sheetName.replace(/^Sheet\.1/, pages[pg] || 'Sheet.1');
    sh.r.oncontextmenu = e => { e.preventDefault(); sheetMenu(pg, pages, e.clientX, e.clientY); };
    root.r.oncontextmenu = e => { e.preventDefault(); sheetMenu(pg, pages, e.clientX, e.clientY); };
    pages.forEach((nm, j) => {
      if (j === pg) { if (!(pages.length === 1 && !d.sheet && !d.n && !views.length)) u1.append(sh); return; }   // 71판 (대표님 12/06): 아무것도 없는 새 도면은 시트 줄 없이 시작 — 새 시트·뷰·프레임을 넣으면 생김
      const li = row('k-body', GLYPH.body, nm); li.r.title = '누르면 이 시트로 바꿈 (오른쪽 단추 = 새 시트·이름·지우기)';
      li.r.onclick = () => { V.fit = true; selSheet = j; sel = null; send({ c: 'sheet_go', i: j }); chkSrc(); };
      li.r.oncontextmenu = e => { e.preventDefault(); sheetMenu(j, pages, e.clientX, e.clientY); };
      u1.append(li);
    });
    if (false) { const add = row('k-body', '＋', 'New Sheet (새 시트 추가)...'); add.r.title = '지금 도면에 Sheet.' + (pages.length + 1) + ' 을 더합니다 (용지 크기·표제란 양식 고르기)'; add.r.style.opacity = '.75'; add.r.onclick = () => newSheetDlg(); u1.append(add); }
    root.append(u1); ul.append(root); box.append(ul);
  };

  /* ───── 단추·메뉴·단축키 잇기 ───── */
  const act0 = Object.assign({}, ACT);
  const inDraft = (name, fn) => { ACT[name] = () => (isDraft() ? fn() : act0[name] ? act0[name]() : undefined); };
  ACT.drw_front_view = frontView; ACT.drw_projection_view = projView; ACT.drw_view_wizard = viewsDlg; ACT.drw_dimension = () => dimTool();
  ACT.drw_hidden_toggle = hidSel; ACT.drw_update = updateNow;
  ACT.drw_dim_aligned = () => dimTool('aligned'); ACT.drw_dim_angle = () => dimTool('angle'); ACT.drw_pdf_font = pickFont; ACT.drw_center_line = clTool;
  ACT.drw_exploded_view = explodeDlg; ACT.drw_tpl_relink = tplRelink; ACT.drw_section_view = sectionTool; ACT.drw_iso_section = () => isoSection();
  ACT.drw_detail_view = detailDlg;
  ACT.drw_clipping_view = clipTool; ACT.drw_broken_view = brokenTool; ACT.drw_breakout_view = breakoutDlg; ACT.drw_auxiliary_view = auxTool;
  ACT.drw_view_scale = viewScaleDlg;
  const SKMAP = { drw_point: ['sk_point', () => geoTool('point')], drw_line: ['sk_line', () => geoTool('line')], drw_profile: ['sk_profile', () => geoTool('profile')], drw_rectangle: ['sk_rectangle', () => geoTool('rect')], drw_circle: ['sk_circle', () => geoTool('circle')], drw_arc: ['sk_arc3', () => geoTool('arc')] };
  Object.keys(SKMAP).forEach(k => { ACT[k] = () => { if (skGo(SKMAP[k][0]) === null) SKMAP[k][1](); }; });
  // 스케치 단추(sk_*)가 도면 작업대에 놓여도 그대로 듣게: 도면에서 스케치가 안 열려 있으면 열고 나서 그 도구
  Object.keys(ACT).filter(k => /^sk_/.test(k) && k !== 'sk_exit').forEach(k => { const f = ACT[k]; if (typeof f !== 'function' || f.__drw) return; const w = function () { if (isDraft() && !SKON && live() && D && (k === 'sk_corner' || k === 'sk_chamfer')) { const two = twoSel(); if (two) return (k === 'sk_corner' ? cornerSel : chamferSel)(two); } if (isDraft() && !SKON && live() && D) return skGo(k, () => f.apply(this, arguments)); return f.apply(this, arguments); }; w.__drw = true; ACT[k] = w; });
  ACT.drw_sketch = () => { const it = selItem && selItem(); return sketchOn(it ? Object.assign({ i: it.i }, idsOf(it)) : null); }; ACT.drw_translate = () => (tool && tool.k === 'xf' ? moveDlg() : startMove()); ACT.drw_explode = explodeSel;
  /* 218판 (대표님 12/10): Explode (분해) — AutoCAD 의 EXPLODE 처럼 묶음(표·주기·치수 묶음·프레임)을 낱개로. 글자는 깨지 않고 글자 그대로.
     고른 것이 없으면 도면 배경(FRAME 레이어 틀·테두리·표제란)을 모두 보통 선으로 풀어 고르고 옮길 수 있게 */
  function explodeSel() {
    if (!live() || !D) return tell('견본 도면입니다. 엔진이 연결되면 동작합니다');
    const gm = grpOf();
    if (gm && gm.ids.length) { if (gm.vs.length) tell('뷰는 3D 원본과 이어져 있어 풀지 않습니다 (도형·표·프레임만 풂)'); send({ c: 'explode2d', n: D.n, ids: gm.ids }); sel = null; return need(); }
    if (gm && gm.vs.length) return tell('분해 : 뷰는 3D 원본과 이어져 있어 풀지 않습니다 — 표·주기·프레임·DXF 틀을 고르세요');
    dlg('Explode (분해 · 묶음 풀기)', F.set('분해 (묶음 풀기)', '<p style="margin:0">고른 것이 없습니다. 이 도면의 배경(테두리·표제란 틀)과 프레임 묶음을 모두 풀어 보통 선으로 만들까요?</p><p style="margin:0;color:var(--ink-2)">글자는 그대로 글자로 남습니다. 푼 뒤에는 상자로 골라 옮길 수 있습니다. Undo(Ctrl+Z) 로 되돌립니다.</p>'),
      [['모두 풀기', () => { send({ c: 'explode2d', n: D.n }); sel = null; need(); }], ['Cancel']]);
  } ACT.drw_pattern = patternDlg; ACT.drw_rotate = rotDlg; ACT.drw_scale = scaleDlg;
  ACT.drw_symmetry = symTool; ACT.drw_trim_view = trimTool; ACT.drw_corner_view = cornerDlg; ACT.drw_chamfer_view = chamferDlg; ACT.drw_offset_view = offsetDlg;
  /* 70판 (대표님 12/06): 선 둘을 먼저 고르고 Corner·Chamfer 를 누르면 값만 묻고 바로 그 두 선에 적용 (뷰의 선에도 됨). 고른 것이 없으면 스케치 도구로 */
  const twoSel = () => (!SKON && sel && sel.view == null && sel.i != null && sel.more && sel.more.length === 1 && D ? [sel.i, sel.more[0].i] : null);
  const cornerSel = two => numDlg('Corner', 'Radius (반지름, mm)', 5, '고른 두 선의 모서리를 둥글립니다. 0 이면 뾰족하게 잇습니다.', 0, r => { send({ c: 'corner', i1: two[0], i2: two[1], n: D.n, r }); sel = null; need(); });
  const chamferSel = two => { const d = dlg('Chamfer', F.set('Chamfer (고른 두 선)', F.text('dh-1', 'Length 1 (길이 1, mm)', 2, 'number') + F.text('dh-2', 'Length 2 (길이 2, 비우면 같게)', '', 'number')),
    [['OK', d => { const d1 = +d.val('dh-1'), raw = d.val('dh-2').trim(), d2 = raw === '' ? d1 : +raw; if (!(d1 > 0) || !(d2 > 0)) { tell('값을 다시 적어 주세요'); return false; } send({ c: 'chamfer', i1: two[0], i2: two[1], n: D.n, d1, d2 }); sel = null; need(); }], ['Cancel']]); requestAnimationFrame(() => { const x = d.querySelector('#dh-1'); if (x) x.select(); }); };
  [['drw_trim', 'sk_quick_trim', trimTool], ['drw_corner', 'sk_corner', cornerDlg, cornerSel], ['drw_chamfer', 'sk_chamfer', chamferDlg, chamferSel], ['drw_offset', 'sk_offset', offsetDlg]].forEach(m => { ACT[m[0]] = () => { const two = m[3] && twoSel(); if (two) return m[3](two); if (skGo(m[1]) === null) m[2](); }; });
  ACT.drw_dim_chained = () => mdimTool('chained'); ACT.drw_dim_stacked = () => mdimTool('stacked'); ACT.drw_dim_cumulated = () => mdimTool('cumulated'); ACT.drw_gdt = gdtDlg; ACT.drw_datum_feature = datumDlg;
  ACT.drw_text = textDlg; ACT.drw_text_leader = leaderDlg; ACT.drw_balloon = balloonDlg; ACT.drw_roughness = roughDlg; ACT.drw_table = tableDlg;
  ACT.drw_arrow = arrowTool; ACT.drw_area_fill = fillDlg;
  LTS.forEach(x => { ACT['drw_lt_' + x[0]] = () => setLT(x[0]); });
  ACT.drw_line_color = colorDlg;
  ACT.drw_line_width = widthDlg;
  try { delete WB.bg; if (typeof LABEL === 'object' && LABEL) LABEL.drw_sheet_background = 'Frame'; if (typeof LABEL === 'object' && LABEL) LABEL.drw_explode = 'Explode (분해 · 묶음 풀기)'; if (WB.drw && typeof WB.drw.tb === 'string' && !/\bdrw_explode\b/.test(WB.drw.tb)) WB.drw.tb = WB.drw.tb.replace('drw_translate ', 'drw_translate drw_explode '); } catch (_) { /* 공용 표가 없으면 그대로 */ }   // 52판: 시트 배경 작업대는 없앰
  /* 53판: 아래 공용 Graphic Properties 막대(색·굵기·선 종류·글 높이)를 도면에서도 — 고른 것(끌어 고른 여러 개 포함) 전부에 한 번에 */
  if (window.swGraphic && swGraphic.provide) {
    const gsel = () => { const it = selItem(); return it ? { it, n: 1 + (it.more || []).length } : null; };
    swGraphic.provide('drw', {
      ok: () => isDraft() && live() && !!D && !SKON,
      count: () => { const s = gsel(); return s ? s.n : 0; },
      caps: () => ({ color: 1, opacity: 0, weight: 1, type: 1, text: 1 }),
      types: [['solid', 'Solid (Thick)'], ['thin', 'Thin'], ['hidden', 'Hidden'], ['center', 'Center'], ['phantom', 'Phantom'], ['ref', 'Reference']],
      weights: [['thick', 'Thick'], ['thin', 'Thin']],
      texts: [2, 3, 4, 5, 7, 10],
      apply(a) {
        a = a || {}; const s = gsel();
        if (a.type) return setLT(a.type);
        if (!s) return tell('먼저 바꿀 선·글·치수를 고르세요 (끌어서 상자로 여러 개를 한 번에 고를 수 있습니다)');
        const ids = idsOf(s.it), i = s.it.i, n = D.n;
        if (a.color) { const c = a.color.map(x => Math.max(0, Math.min(255, Math.round((x <= 1 ? x * 255 : x))))); send(Object.assign({ c: 'lt', i, n, color: [c[0], c[1], c[2]] }, ids)); }
        else if (a.weight) send(Object.assign({ c: 'lt', i, n, w: a.weight === 'thin' ? 'thin' : 'thick' }, ids));
        else if (a.textHeight) { const th = Math.max(1, Math.round(+a.textHeight)); send({ c: 'resize', th, def: false, ids: [i].concat((s.it.more || []).map(e => e.i)) }); }
        else return;
        sel = null; need();
      },
      textDlg: () => sizeDlg(),
    });
  }
  ACT.drw_title_block = tbTool;
  ACT.drw_sheet_background = tbTool;   // 배경 편집 방식은 없앰(대표님 12/05): 단추를 누르면 표제란 창 — 표제란 파일(DXF)을 골라 씀
  ACT['Auxiliary View'] = auxTool;
  ACT['Offset Section Cut'] = sectionDlg;
  ACT['Aligned Section View'] = sectionDlg;
  ACT['Aligned Section Cut'] = sectionDlg;
  ACT['Unfolded View'] = viewsDlg;
  const view3d = () => frontView('3d'), isoView = () => frontView('iso');
  ACT.drw_notes = () => notesDlg(); ACT.drw_bom = () => bomDlg(); ACT.drw_gen_balloons = () => genBalloonsRun(); ACT.drw_sheet_title = () => sheetTitleDlg(); ACT.drw_doc_props = docPropsGo; ACT.drw_frame = frameDlg; ACT.drw_all_sheets = () => allSheetsToggle();
  ACT.drw_view_from_3d = view3d; ACT.drw_isometric_view = isoView;   // 아이콘 단추 이름 (공통 화면이 아이콘을 넣으면 이 이름으로 부름)
  ACT['View From 3D'] = view3d;
  ACT['View from 3D'] = view3d;
  ACT['Isometric View'] = () => (isDraft() ? isoView() : act0['Isometric View'] && act0['Isometric View']());
  ACT['Advanced Front View'] = viewsDlg;
  ACT['Detail View Profile'] = detailDlg;
  ACT['Quick Detail View'] = detailDlg;
  ACT['Quick Detail View Profile'] = detailDlg;
  ACT['Clipping View Profile'] = clipTool;
  if (SWp && SWp.menus) SWp.menus({
    'Frame and Title Block...': frameDlg,
    'Drawing Properties...': docPropsGo,
    'New Sheet': newSheetDlg,
    'New Detail Sheet': newSheetDlg,
    'New View': viewsDlg,
    'Instantiate 2D Component': stamp2dDlg,
  });
  if (SWp && SWp.dialogs) SWp.dialogs({ drw_new_sheet: newSheetDlg, drw_update: updateNow });
  inDraft('view_fit_all', () => { V.fit = true; need(); tell('Fit All In'); });
  inDraft('std_undo', () => { send({ c: 'undo' }); });
  inDraft('std_save', saveSW);
  inDraft('std_open', openAny);
  /* Ctrl+S · File > Save · Save As : 드래프팅에서는 자체 도면 파일(.Drawing_SW). DXF·SVG·PDF 는 File > 2D Save. 다른 작업대에서는 공통 그대로 */
  /* Insert > Dimensioning > Dimensions (Alt+Shift+D) : 메뉴 줄에 act 가 없어 여기서 받음. 드래프팅이 아니면 공통 동작 그대로 */
  if (window.SWKeys && SWKeys.on && SWKeys.run) { const dimHook = it => { if (isDraft()) return ACT.drw_dimension(); SWKeys.on('Dimensions', null); try { return SWKeys.run(it); } finally { SWKeys.on('Dimensions', dimHook); } }; SWKeys.on('Dimensions', dimHook); }
  if (window.SWKeys && SWKeys.on && SWKeys.run) { const saveHook = it => { if (isDraft()) return saveSW(); SWKeys.on('Save', null); try { return SWKeys.run(it); } finally { SWKeys.on('Save', saveHook); } }; SWKeys.on('Save', saveHook);
    ['Save As', 'Save As...'].forEach(nm => { const h = it => { if (isDraft()) return saveSWAs(); SWKeys.on(nm, null); try { return SWKeys.run(it); } finally { SWKeys.on(nm, h); } }; try { SWKeys.on(nm, h); } catch (_) { /* 이름 없음 */ } }); }
  if (window.SWKeys && SWKeys.on && SWKeys.run) { const openHook = it => { if (isDraft()) return openAny(); SWKeys.on('Open...', null); try { return SWKeys.run(it); } finally { SWKeys.on('Open...', openHook); } }; SWKeys.on('Open...', openHook); }
  const fit0 = window.fit; window.fit = () => (isDraft() ? (V.fit = true, need()) : fit0 && fit0());
  const open0 = window.openDlg;
  window.openDlg = id => {
    if (isDraft()) { if (id === 'file_print') return printDlg(); if (id === 'file_save_as') return saveSW(); if (id === 'drw_views') return viewsDlg(); if (id === 'drw_new_sheet') return newSheetDlg(); }
    return open0(id);
  };
  const DRW_DIRECT = {
    'New Sheet': newSheetDlg,
    'New Detail Sheet': newSheetDlg,
    'New View': viewsDlg,
    'Instantiate 2D Component': stamp2dDlg,
    'Frame and Title Block...': frameDlg,
    'Front View': () => frontView(),
    'Unfolded View': viewsDlg,
    'View from 3D': view3d,
    'View From 3D': view3d,
    'Projection View': projView,
    'Auxiliary View': auxTool,
    'Isometric View': isoView,
    'Advanced Front View': frontView,
    'Offset Section View': sectionTool,
    'Section View': sectionTool,
    'Offset Section Cut': sectionDlg,
    'Aligned Section View': sectionDlg,
    'Aligned Section Cut': sectionDlg,
    'Detail View': detailDlg,
    'Detail View Profile': detailDlg,
    'Quick Detail View': detailDlg,
    'Quick Detail View Profile': detailDlg,
    'Clipping View': clipTool,
    'Clipping View Profile': clipTool,
    'Broken View': brokenTool,
    'Breakout View': breakoutDlg,
    'View Creation Wizard...': viewsDlg,
    'Front, Top and Left...': viewsDlg,
    'Dimensions': () => dimTool(),
    'Chained Dimensions': () => mdimTool('chained'),
    'Cumulated Dimensions': () => mdimTool('cumulated'),
    'Stacked Dimensions': () => mdimTool('stacked'),
    'Length/Distance Dimensions': () => dimTool(),
    'Angle Dimensions': () => dimTool('angle'),
    'Radius Dimensions': () => dimTool('rad'),
    'Diameter Dimensions': () => dimTool('dia'),
    'Chamfer Dimensions': chamferDimTool,
    'Thread Dimensions': threadDimTool,
    'Coordinate Dimensions': coordDimTool,
    'Generate Dimensions': genDimsRun,
    'Generate Dimensions Step by Step...': genDimsRun,
    'Generate Balloons': genBalloonsRun,
    'Bill of Material': bomRun,
    'Text': textDlg,
    'Balloon': balloonDlg,
    'Geometrical Tolerance': gdtDlg,
    'Roughness Symbol': roughDlg,
    'Welding Symbol': weldDlg,
    'Table': tableDlg,
    'Center Line': clTool,
    'Thread': threadDressDlg,
    'Axis Line': clTool,
    'Area Fill': fillDlg,
    'Arrow': arrowTool,
  };
  const patchDrwMenu = list => (list || []).map(it => {
    if (!it || it.sep) return it;
    const raw = String(it.en || it.label || '');
    if (raw === 'Geometry Creation') return Object.assign({}, it, { dis: false, children: geoMenu() });
    if (raw === 'Geometry Modification') return Object.assign({}, it, { dis: false, children: modMenu() });
    if (DRW_DIRECT[raw]) return Object.assign({}, it, { dis: false, fn: DRW_DIRECT[raw] });
    if (Array.isArray(it.children)) return Object.assign({}, it, { dis: false, children: patchDrwMenu(it.children) });
    return it;
  });
  const menu0 = window.menuItems;
  window.menuItems = n => {
    const items = menu0(n);
    if (n === 'File' && isDraft()) {
      const out = []; let put = false;
      (items || []).forEach(it => { out.push(it); if (!put && it && /^Save As/.test(String(it.en || it.label || ''))) { out.push({ label: '2D Save (2D 저장: DXF·SVG·PDF)...', icon: 'std_save', fn: saveAs }); put = true; } });
      out.splice(Math.min(1, out.length), 0, { label: 'New Drawing (새 도면 문서)...', fn: newDrawingDlg }, { label: 'New Sheet (지금 도면에 시트 추가: A0~A5·B0~B5·Letter·사용자 크기)...', fn: newSheetDlg });
      if (!put) out.unshift({ label: '2D Save (2D 저장)...', icon: 'std_save', fn: saveAs });
      return out;
    }
    if (n !== 'Insert' || !isDraft()) return items;
    return [{ label: 'Update (원본 3D 에 맞춰 도면 갱신)', key: 'Ctrl+U', fn: updateNow }, { label: 'New Sheet (새 시트 추가)...', fn: () => newSheetDlg() }, { sep: true }].concat(patchDrwMenu(items)).concat([{ sep: true }, { label: 'Open drawing (Drawing_SW·DXF·DWG·SVG)...', fn: () => importFile(false) }, { label: 'Import into this drawing...', fn: () => importFile(true) }]);
  };
  const wb0 = window.setWB;
  window.setWB = (k, m) => { const was = isDraft(); wb0(k, m); tool = null; pos.hidden = !isDraft(); if (isDraft()) { if (!was) { V.fit = true; chkSrc(); } need(); } };
  addEventListener('keydown', e => {
    if (!isDraft() || SKON || e.target.matches('input,select,textarea')) return;
    const mine = () => { e.preventDefault(); e.stopImmediatePropagation(); };   // 이 키는 드래프팅이 처리함 (46번: 자기 키는 preventDefault)
    if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U')) { mine(); updateNow(); }
    else if (e.key === 'Enter' && tool && tool.k === 'mdim' && tool.step === 0 && tool.pts.length >= 2) { mine(); mdimNext(); }
    else if (e.key === 'Enter' && tool && tool.k === 'cutl' && tool.prof && !tool.pdone) { mine(); secProfEnd(); }
    else if (e.key === 'Enter' && tool && tool.k === 'poly' && tool.pts.length >= (tool.min || 3)) { mine(); polyDone(); }
    else if ((e.key === 'PageDown' || e.key === 'PageUp') && !e.ctrlKey && !e.altKey) { mine(); sheetStep(e.key === 'PageDown' ? 1 : -1); }
    else if (e.key === 'Tab' && tool && tool.k === 'dim' && tool.step === 20) { mine(); ccNext(); }
    else if (tool && tool.k === 'xf' && !e.ctrlKey && !e.altKey && !e.metaKey && (/^[0-9.,\-]$/.test(e.key) || e.key === 'Backspace' || (e.key === 'Enter' && tool.typed))) {   // 218판: 옮기기 중 숫자 입력·F8 수평/수직
      mine(); const t = tool;
      if (e.key === 'Backspace') t.typed = (t.typed || '').slice(0, -1);
      else if (e.key === 'Enter') mvTyped(t);
      else t.typed = (t.typed || '') + e.key;
      need();
    }
    else if (e.key === 'Escape' && (tool || FV)) { tool = null; closeFV(); tbClose(); need(); tell('명령을 끝냈습니다'); }
    else if (tool && tool.k === 'fview' && e.key === 'Enter') { mine(); fvPlace(); }
    else if (tool && tool.k === 'pview' && tool.hold && e.key === 'Enter') { mine(); pvPlace(); }
    else if (tool && tool.k === 'fview' && /^Arrow/.test(e.key)) { mine(); fvTurn({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key]); }
    else if (e.code === 'Space' && !e.shiftKey && sel && typeof sel.view === 'number' && !tool && !e.ctrlKey && !e.altKey) { mine(); closeMenus(); toggleView(sel.view); }
    else if (e.code === 'Space' && selLayer >= 0 && !tool && !e.ctrlKey && !e.altKey) { mine(); closeMenus(); if (e.shiftKey) allLayers(true); else toggleLayer(selLayer); }
    else if (e.code === 'Space' && e.shiftKey && !tool && !e.ctrlKey && !e.altKey) { mine(); allLayers(true); send({ c: 'vhide', name: '' }); }
    else if ((e.key === 'h' || e.key === 'H') && selLayer >= 0 && !sel && !e.ctrlKey && !e.altKey && !e.metaKey) { mine(); closeMenus(); toggleLayer(selLayer); }
    else if (e.key === 'Delete' && sel) { mine(); delSel(); }
    else if (e.key === 'Delete' && !sel && !tool && selSheet >= 0) { mine(); sheetDelAsk(selSheet); }
    else if ((e.key === 'h' || e.key === 'H') && sel && !e.ctrlKey && !e.altKey && !e.metaKey) { mine(); hidSel(); }
    else if ((e.key === 'm' || e.key === 'M') && (selItem() || (sel && sel.view != null)) && !tool && !e.ctrlKey && !e.altKey && !e.metaKey) { mine(); moveTool(); }
    else if (e.ctrlKey && !e.shiftKey && e.code === 'KeyZ') { mine(); send({ c: 'undo' }); }
    else if (e.ctrlKey && e.code === 'KeyP') { mine(); printDlg(); }
    else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === 'KeyC' && sel && !tool) { mine(); copySel(); }
    }, true);   // 잡는 단계에서 먼저 듣는다 (index.html·keys.js 보다 앞)
  new ResizeObserver(() => { if (isDraft()) need(); }).observe($('#view'));

  /* ───── 커맨드 터미널 도면 명령 (12/16, 대표님 "도면화 작업에는 터미널이 안된다. 추가해") ─────
     aicmd.js 의 `draft …` 가 window.SWDraft.cmd(o) 를 부름. 단추와 같은 엔진 명령({t:'draft', c:…})을 보내고, 끝날 때까지 기다려 글로 답함.
     좌표 약속: 뷰 좌표 = 그 뷰 테두리 상자의 왼쪽 아래가 0,0 인 실제 mm (뷰 척도를 뺀 값). 간격(gap·off)은 용지 mm(글 크기 배율 K 를 곱해 시트에 놓음).
     창·단추는 만들지 않음. 화면 도구(tool)가 켜져 있으면 끄고 함 */
  (function () {
    if (!SWp) return;
    const KO = () => !window.SWLang || SWLang.ko;
    const T = (k, e) => (KO() ? k : e);
    const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
    const f2 = x => String(Math.round(x * 100) / 100);
    const fail = m => { throw new Error(m); };
    const sleep = ms => new Promise(ok => setTimeout(ok, ms));
    const BAD = /(없습니다|못|않|오류|실패|먼저|아닙니다|안 됩니다|주세요|골라|not |no |error|fail|cannot)/i;
    let nst = 0; SWp.onState(() => { nst++; });
    /* 보내고 기다림: 상태가 한 번 이상 오고 0.2초 조용하면 끝. 도면이 바뀌었는지(rev·n)와 엔진 글을 돌려줌 */
    const go = (o, ms) => new Promise(ok => {
      const n0 = nst, t0 = performance.now(), rev0 = D ? D.rev + ':' + D.n : '', m0 = engMsg; let lastN = nst, lastT = t0;
      tool = null; closeFV(); send(o);
      const tm = setInterval(() => {
        const now = performance.now(); if (nst !== lastN) { lastN = nst; lastT = now; }
        if ((nst > n0 && now - lastT > 200) || now - t0 > (ms || 30000)) { clearInterval(tm); need(); ok({ msg: String(engMsg || ''), changed: !!D && D.rev + ':' + D.n !== rev0, newMsg: engMsg !== m0 }); }
      }, 30);
    });
    /* 답을 받는 엔진 명령(vaxes 등) */
    const ask = o => new Promise((ok, no) => { const id = ++seq; const t = setTimeout(() => { delete waiting[id]; no(new Error(T('엔진 답이 없습니다', 'no reply from the engine'))); }, 15000); waiting[id] = r => { clearTimeout(t); ok(r); }; send(Object.assign({ id }, o)); });
    /* 도면 문서 준비: 드래프팅이 아니면 작업대를 바꾸고(도면이 없으면 엔진이 새 Drawing 을 만듦) 도면이 올 때까지 기다림 */
    async function ensure() {
      if (!isDraft()) { window.setWB('drw'); await sleep(300); }
      for (let i = 0; i < 100 && !D; i++) await sleep(50);
      if (!D) fail(T('도면 문서를 열지 못했습니다 — workbench drafting 으로 먼저 여세요', 'could not open a drawing — run "workbench drafting" first'));
    }
    const engOk = (r, what) => { if (!r.changed && BAD.test(r.msg)) fail(r.msg || what); return r.msg; };
    const flag = (o, k) => o.kv[k] !== undefined ? !/^(0|false|no|off)$/i.test(o.kv[k]) : o.pos.some(p => p.toLowerCase() === k);
    const take = (o, re) => { const j = o.pos.findIndex(p => re.test(p)); if (j < 0) return null; return o.pos.splice(j, 1)[0]; };
    const numv = (v, what) => { const x = Number(String(v).replace(/mm$|°$/i, '')); if (!isFinite(x)) fail(`${what}: ${T('숫자가 아닙니다', 'not a number')} (${v})`); return x; };
    const ptv = (v, what) => { const m = /^(-?[\d.]+),(-?[\d.]+)$/.exec(String(v || '')); if (!m) fail(`${what}: ${T('x,y 꼴로 쓰세요 (예 10,20)', 'write x,y (e.g. 10,20)')}`); return [+m[1], +m[2]]; };
    const K = () => (D && D.k) || 1;

    /* ── 뷰 찾기: 이름(정면도·Front view), 번호 V1, 영어 front·top·right… ── */
    const views = () => (D && D.views) || [];
    const EN = { front: '정면도', top: '평면도', right: '우측면도', left: '좌측면도', bottom: '저면도', rear: '배면도', back: '배면도', iso: '등각도', isometric: '등각도', section: '단면도', detail: '상세도', projection: '투영도', aux: '보조 투상도' };
    function findView(s) {
      s = String(s || '').trim(); if (!s) return -1; const vs = views(), low = s.toLowerCase();
      const m = /^v(\d+)$/i.exec(s); if (m) return +m[1] >= 1 && +m[1] <= vs.length ? +m[1] - 1 : -1;
      let i = vs.findIndex(w => w.name === s || w.name.toLowerCase() === low || String(vnm(w.name)).toLowerCase() === low); if (i >= 0) return i;
      const mm = /^([a-z]+)(\d*)$/.exec(low), ko = mm && EN[mm[1]];
      if (ko) { const nm = mm[2] && mm[2] !== '1' ? ko + ' ' + mm[2] : ko; i = vs.findIndex(w => w.name === nm); }
      if (i < 0) { const pre = vs.map((w, j) => (w.name.startsWith((ko || s) + ' ') ? j : -1)).filter(j => j >= 0); if (pre.length === 1) return pre[0]; }   // '단면도' → '단면도 A-A' (하나뿐일 때)
      if (i < 0) { const sd = SIDEKO[s] || (ko && mm && !mm[2] ? mm[1] : null); if (sd) i = vs.findIndex(w => SIDES[D.name + '|' + w.name] === sd); }
      return i;
    }
    let lastV = null;
    const SIDES = {}, SIDEKO = { 우측면도: 'right', 좌측면도: 'left', 평면도: 'top', 저면도: 'bottom' };   // Projection View 로 만든 뷰는 엔진 이름이 '투영도' 일 수 있어 어느 쪽인지 기억
    const looksView = p => /도(\s*\d+)?$/.test(p) || /^v\d+$/i.test(p) || /^(front|top|right|left|bottom|rear|back|iso|isometric|section|detail|projection|aux)\d*$/i.test(p);
    function takeView(o, must) {
      let i = -1;
      if (o.kv.view != null) { i = findView(o.kv.view); if (i < 0) fail(T(`뷰 "${o.kv.view}" 가 없습니다 — draft list 로 이름을 보세요`, `no view "${o.kv.view}" — see draft list`)); }
      else { const j = o.pos.findIndex(p => findView(p) >= 0); if (j >= 0) i = findView(o.pos.splice(j, 1)[0]); else { const b = o.pos.find(looksView); if (b) fail(T(`뷰 "${b}" 가 없습니다 — 있는 뷰: ${views().map((w, k) => 'V' + (k + 1) + ' ' + w.name).join(', ') || '없음'}`, `no view "${b}" — views: ${views().map((w, k) => 'V' + (k + 1) + ' ' + w.name).join(', ') || 'none'}`)); } }
      if (i < 0 && lastV != null && lastV < views().length) i = lastV;
      if (i < 0 && views().length) i = 0;
      if (i < 0 && must !== false) fail(T('뷰가 없습니다 — 먼저 draft front 로 정면도를 넣으세요', 'no views — place one first: draft front'));
      if (i >= 0) lastV = i;
      return i;
    }
    const vlabel = i => 'V' + (i + 1) + ' ' + views()[i].name;

    /* ── 뷰 안의 선·원(뷰 좌표): L = 직선, C = 원, A = 호. hid = 숨은선 ── */
    function geom(vi) {
      const w = views()[vi], r = w.r, sc = w.real || 1, e = 0.05;
      const inb = (x, y) => x >= r[0] - e && x <= r[2] + e && y >= r[1] - e && y <= r[3] + e;
      const L = [], C = [], A = [];
      (D.b || []).forEach(b => {
        const ln = ((D.layers || [])[b.l] || {}).name || ''; if (!/^(OUTLINE|HIDDEN)/.test(ln)) return; const hid = /^HIDDEN/.test(ln);
        const seg = (x1, y1, x2, y2) => { if (Math.hypot(x2 - x1, y2 - y1) > 0.01 && inb(x1, y1) && inb(x2, y2)) L.push({ a: [x1, y1], b: [x2, y2], hid }); };
        for (let i = 0; i + 3 < b.L.length; i += 4) seg(b.L[i], b.L[i + 1], b.L[i + 2], b.L[i + 3]);
        (b.P || []).forEach(q => { for (let i = 1; i + 3 < q.length; i += 2) seg(q[i], q[i + 1], q[i + 2], q[i + 3]); if (q[0] && q.length > 4) seg(q[q.length - 2], q[q.length - 1], q[1], q[2]); });
        for (let i = 0; i + 2 < b.C.length; i += 3) if (inb(b.C[i], b.C[i + 1])) C.push({ c: [b.C[i], b.C[i + 1]], r: b.C[i + 2], hid });
        for (let i = 0; i + 4 < b.A.length; i += 5) if (inb(b.A[i], b.A[i + 1])) A.push({ c: [b.A[i], b.A[i + 1]], r: b.A[i + 2], a0: b.A[i + 3], a1: b.A[i + 4], hid });
      });
      // 같은 선 위에서 이어지는 조각은 하나로 (숨은선 처리로 잘린 조각)
      const out = [];
      L.forEach(s => { const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], l = Math.hypot(d[0], d[1]), u = [d[0] / l, d[1] / l];
        const hit = out.find(t => t.hid === s.hid && Math.abs(t.u[0] * u[1] - t.u[1] * u[0]) < 1e-6 && Math.abs((s.a[0] - t.a[0]) * t.u[1] - (s.a[1] - t.a[1]) * t.u[0]) < 1e-3 && (() => { const p = q => (q[0] - t.a[0]) * t.u[0] + (q[1] - t.a[1]) * t.u[1], s0 = Math.min(p(s.a), p(s.b)), s1 = Math.max(p(s.a), p(s.b)); return s0 <= t.t1 + 1e-3 && s1 >= t.t0 - 1e-3; })());
        if (hit) { const p = q => (q[0] - hit.a[0]) * hit.u[0] + (q[1] - hit.a[1]) * hit.u[1]; hit.t0 = Math.min(hit.t0, p(s.a), p(s.b)); hit.t1 = Math.max(hit.t1, p(s.a), p(s.b)); }
        else { const s0 = Math.min(0, (s.b[0] - s.a[0]) * u[0] + (s.b[1] - s.a[1]) * u[1]), s1 = Math.max(0, (s.b[0] - s.a[0]) * u[0] + (s.b[1] - s.a[1]) * u[1]); out.push({ a: s.a, u, t0: s0, t1: s1, hid: s.hid }); } });
      const lines = out.map(t => { let a = [t.a[0] + t.u[0] * t.t0, t.a[1] + t.u[1] * t.t0], b = [t.a[0] + t.u[0] * t.t1, t.a[1] + t.u[1] * t.t1]; if (a[0] > b[0] + 1e-6 || (Math.abs(a[0] - b[0]) < 1e-6 && a[1] > b[1])) [a, b] = [b, a];
        const ori = Math.abs(a[1] - b[1]) < 1e-6 ? 'h' : Math.abs(a[0] - b[0]) < 1e-6 ? 'v' : 's'; return { a, b, hid: t.hid, ori, len: Math.hypot(b[0] - a[0], b[1] - a[1]) / sc }; });
      lines.sort((p, q) => (p.hid - q.hid) || ('hvs'.indexOf(p.ori) - 'hvs'.indexOf(q.ori)) || (p.ori === 'v' ? p.a[0] - q.a[0] || p.a[1] - q.a[1] : p.a[1] - q.a[1] || p.a[0] - q.a[0]));
      const uniq = (arr, same) => arr.filter((x, i) => arr.findIndex(y => same(x, y)) === i);
      const cir = uniq(C, (x, y) => Math.hypot(x.c[0] - y.c[0], x.c[1] - y.c[1]) < 1e-3 && Math.abs(x.r - y.r) < 1e-3).sort((p, q) => p.hid - q.hid || p.c[0] - q.c[0] || p.c[1] - q.c[1]);
      const arc = uniq(A, (x, y) => Math.hypot(x.c[0] - y.c[0], x.c[1] - y.c[1]) < 1e-3 && Math.abs(x.r - y.r) < 1e-3 && Math.abs(x.a0 - y.a0) < 1e-3);
      return { w, vi, sc, lo: [r[0], r[1]], hi: [r[2], r[3]], L: lines, C: cir, A: arc };
    }
    const loc = (g, p) => [(p[0] - g.lo[0]) / g.sc, (p[1] - g.lo[1]) / g.sc];   // 시트 → 뷰 좌표
    const shp = (g, q) => [g.lo[0] + q[0] * g.sc, g.lo[1] + q[1] * g.sc];        // 뷰 좌표 → 시트
    const lp = (g, p) => { const q = loc(g, p); return f2(q[0]) + ',' + f2(q[1]); };
    /* 참조: L3 (선) · L3.a / L3.b / L3.m (끝·가운데) · C2 / A1 (중심) · x,y (뷰 좌표) */
    function ref(g, s) {
      const m = /^([lca])(\d+)(?:\.(a|b|m|c))?$/i.exec(String(s || ''));
      if (m) {
        const k = m[1].toUpperCase(), n = +m[2], arr = k === 'L' ? g.L : k === 'C' ? g.C : g.A, e = arr[n - 1];
        if (!e) fail(T(`${s}: ${g.w.name} 에 그런 ${k === 'L' ? '선' : k === 'C' ? '원' : '호'}이 없습니다 — draft geom ${g.w.name} 로 번호를 보세요`, `${s}: no such item in ${g.w.name} — see draft geom`));
        if (k === 'L') { const p = m[3] === 'b' ? e.b : m[3] === 'm' ? [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2] : e.a; return { k, e, p }; }
        return { k, e, p: e.c };
      }
      return { k: 'P', p: shp(g, ptv(s, T('점', 'point'))) };
    }
    /* 치수선 자리: 뷰 상자 밖으로 off(용지 mm, 기본 10) — 같은 쪽에 여러 개면 한 칸씩 더 밖으로 */
    const STACK = {};
    function lane(g, side, o, peek) {   // peek = 몇 칸 더 바깥을 미리 봄(쌓기 수는 안 바꿈)
      const key = D.name + '|' + g.w.name + '|' + side + '|' + g.hi.concat(g.lo).map(f2).join(',');
      const nth = (STACK[key] || 0) + 1 + (peek || 0), k = K(); if (peek == null) STACK[key] = nth;
      const off = o.kv.off != null ? numv(o.kv.off, 'off') * k : (10 + (nth - 1) * 8) * k;
      return side === 'top' ? g.hi[1] + off : side === 'bottom' ? g.lo[1] - off : side === 'right' ? g.hi[0] + off : g.lo[0] - off;
    }
    const OPP = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
    async function dimLinear(g, p1, p2, vertical, o, text) {
      let side = o.kv.side || o.pref || (vertical ? ((p1[0] + p2[0]) / 2 >= (g.lo[0] + g.hi[0]) / 2 ? 'right' : 'left') : ((p1[1] + p2[1]) / 2 >= (g.lo[1] + g.hi[1]) / 2 ? 'top' : 'bottom'));
      const k = K(), band = (a, q1 = p1, q2 = p2) => vertical ? [a - 3.5 * k, Math.min(q1[1], q2[1]), a + 3.5 * k, Math.max(q1[1], q2[1])] : [Math.min(q1[0], q2[0]), a - 3.5 * k, Math.max(q1[0], q2[0]), a + 3.5 * k];
      let at;
      if (o.kv.at != null) at = numv(o.kv.at, 'at');
      else {   // 치수 줄이 다른 뷰·뷰 이름·앞서 놓은 기호와 겹치면 더 바깥 칸 → 반대쪽 (side: 를 주면 그 쪽만)
        const obs = obstacles(g); let pick = null;
        const cands = o.kv.side || o.kv.off != null ? [[side, p1, p2]] : [[side, p1, p2], o.alt || [OPP[side], p1, p2]];   // alt = 반대쪽에서 잴 점(전체 치수는 반대 모서리)
        for (const [sd, q1, q2] of cands) { for (let t = 0; t < 3 && !pick; t++) { const a = lane(g, sd, o, t); if (!obs.some(x => over(band(a, q1, q2), x))) pick = { sd, t, q1, q2 }; } if (pick) break; }
        if (pick) { side = pick.sd; p1 = pick.q1; p2 = pick.q2; for (let t = 0; t <= pick.t; t++) at = lane(g, side, o); } else at = lane(g, side, o);
      }
      const q = { c: 'dim', p1, p2, vertical: !!vertical, at }; if (text) q.text = text;
      const m = engOk(await go(q), 'dim'); (PLACED[D.name] = PLACED[D.name] || []).push(band(at)); return m;
    }
    async function dimAligned(g, p1, p2, o) {
      const k = K(), off = (o.kv.off != null ? numv(o.kv.off, 'off') : 10) * k;
      // 뷰 가운데에서 먼 쪽으로 띄움
      const m = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], c = [(g.lo[0] + g.hi[0]) / 2, (g.lo[1] + g.hi[1]) / 2], d = [p2[0] - p1[0], p2[1] - p1[1]], n = [-d[1], d[0]];
      const sg = (m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] >= 0 ? 1 : -1;
      return engOk(await go({ c: 'dim', kind: 'aligned', p1, p2, off: sg * off }), 'dim');
    }
    async function dimRound(g, e, dia, o) {
      const sc = g.sc;
      if (flag(o, 'horiz') || flag(o, 'h') || flag(o, 'vert') || flag(o, 'v')) {   // 수평(수직) 지름 치수: 원을 가로질러 잰 선형 치수 + Ø 글
        const v = flag(o, 'vert') || flag(o, 'v'), p1 = v ? [e.c[0], e.c[1] - e.r] : [e.c[0] - e.r, e.c[1]], p2 = v ? [e.c[0], e.c[1] + e.r] : [e.c[0] + e.r, e.c[1]];
        const tx = (dia ? 'Ø' : 'R') + f1((dia ? 2 : 1) * e.r / sc); return (await dimLinear(g, p1, p2, v, o, tx)) + ' (' + tx + ')';
      }
      const q = { c: 'dim', kind: dia ? 'dia' : 'rad', cen: e.c, r: e.r, ang: o.kv.ang != null ? numv(o.kv.ang, 'ang') : 45 };
      if (o.kv.auto != null) q.auto = flag(o, 'auto');
      return engOk(await go(q), 'dim');
    }
    async function dim(o) {
      const sub = (o.pos[0] || '').toLowerCase();
      if (sub === 'auto' || sub === '자동') { o.pos.shift(); const r = await go({ c: 'gen_dims' }); return engOk(r, 'gen_dims'); }
      const explicitV = o.kv.view != null || o.pos.some(q => findView(q) >= 0);
      let vi = takeView(o), g = geom(vi); const out = [];
      const kind = (o.pos[0] || '').toLowerCase();
      if (/^(overall|전체|size)$/.test(kind)) {
        o.pos.shift(); const both = !flag(o, 'width') && !flag(o, 'height');
        if (both || flag(o, 'width')) out.push(await dimLinear(g, [g.lo[0], g.hi[1]], [g.hi[0], g.hi[1]], false, Object.assign({}, o, { pref: 'top', alt: ['bottom', [g.lo[0], g.lo[1]], [g.hi[0], g.lo[1]]] })));
        if (both || flag(o, 'height')) out.push(await dimLinear(g, [g.hi[0], g.lo[1]], [g.hi[0], g.hi[1]], true, Object.assign({}, o, { pref: 'right', alt: ['left', [g.lo[0], g.lo[1]], [g.lo[0], g.hi[1]]] })));
        return out.join(' · ');
      }
      if (/^(dia|rad|지름|반지름)$/.test(kind)) {
        o.pos.shift(); const dia = /^(dia|지름)$/.test(kind);
        const what = (o.pos[0] || (dia ? 'all' : '')).toLowerCase();
        if (what === 'all' || what === '모두') {   // 지름이 다른 원마다 하나 (같은 지름은 엔진이 N×Ø 로 셈)
          let list = (dia ? g.C : g.A).filter(c => !c.hid); const seen = [];
          if (!list.length && !explicitV) { for (let j = 0; j < views().length; j++) { if (j === vi || views()[j].name === '등각도') continue; const gj = geom(j), lj = (dia ? gj.C : gj.A).filter(c => !c.hid); if (lj.length) { vi = j; g = gj; list = lj; lastV = j; break; } } }   // 12/31: 뷰를 안 주면 원이 보이는 뷰에(정면도엔 구멍이 안 보여 「원이 없습니다」)
          list.forEach(c => { if (!seen.some(s => Math.abs(s.r - c.r) < 1e-3)) seen.push(c); });
          if (!seen.length) fail(T(`${g.w.name} 에 ${dia ? '원' : '호'}이 없습니다`, `no ${dia ? 'circles' : 'arcs'} in ${g.w.name}`));
          for (const c of seen) out.push(await dimRound(geom(vi), c, dia, o));
          return out.join(' · ');
        }
        const rr = ref(g, need1(o.pos[0], T('원 (C1 등)', 'circle (C1 …)'))); if (rr.k !== 'C' && rr.k !== 'A') fail(T('지름·반지름은 원(C#)이나 호(A#)에', 'dia/rad needs a circle C# or arc A#'));
        return dimRound(g, rr.e, dia, o);
      }
      if (/^(angle|각도)$/.test(kind)) {
        o.pos.shift(); const a = ref(g, o.pos[0]), b = ref(g, o.pos[1]); if (a.k !== 'L' || b.k !== 'L') fail(T('각도는 선 둘 (예 draft dim angle L1 L5)', 'angle needs two lines (L1 L5)'));
        const m = [(a.e.a[0] + a.e.b[0] + b.e.a[0] + b.e.b[0]) / 4, (a.e.a[1] + a.e.b[1] + b.e.a[1] + b.e.b[1]) / 4];
        const p = o.kv.at ? shp(g, ptv(o.kv.at, 'at')) : m;
        return engOk(await go({ c: 'dim', kind: 'angle', a1: a.e.a, b1: a.e.b, a2: b.e.a, b2: b.e.b, p }), 'dim');
      }
      let mode = null; if (/^(h|v|horiz|vert|aligned|가로|세로|평행)$/.test(kind)) { mode = kind[0] === 'a' || kind === '평행' ? 'a' : kind === 'v' || kind === 'vert' || kind === '세로' ? 'v' : 'h'; o.pos.shift(); }
      if (o.pos.length === 1) {   // 선 하나의 길이
        const a = ref(g, o.pos[0]); if (a.k !== 'L') fail(T('선 하나를 쓰거나 두 점을 쓰세요 (예 draft dim L1 · draft dim h L1.a L3.b)', 'give one line or two points'));
        const e = a.e, m2 = mode || (e.ori === 'h' ? 'h' : e.ori === 'v' ? 'v' : 'a');
        return m2 === 'a' ? dimAligned(g, e.a, e.b, o) : dimLinear(g, e.a, e.b, m2 === 'v', o);
      }
      if (o.pos.length >= 2) {
        const a = ref(g, o.pos[0]).p, b = ref(g, o.pos[1]).p;
        const m2 = mode || (Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 'h' : 'v');
        return m2 === 'a' ? dimAligned(g, a, b, o) : dimLinear(g, a, b, m2 === 'v', o);
      }
      fail(T('draft dim: auto · overall · dia C1 · rad A1 · L3 · h|v|aligned <점> <점> · angle L1 L2', 'draft dim: auto | overall | dia C1 | rad A1 | L3 | h|v|aligned p p | angle L1 L2'));
    }
    const need1 = (v, what) => { if (v == null || v === '') fail(T(`${what} 을(를) 쓰세요`, `${what} is required`)); return v; };

    /* ── 중심선: 원은 십자, 숨은선 두 줄(옆에서 본 구멍)은 그 가운데 줄 ── */
    async function centerline(o) {
      const all = flag(o, 'all') || flag(o, '모두'); if (all) o.pos = o.pos.filter(p => !/^(all|모두)$/i.test(p));
      const vis = all && o.kv.view == null && !o.pos.some(p => findView(p) >= 0) ? views().map((w, i) => (w.kind === 3 || w.free || w.hid ? -1 : i)).filter(i => i >= 0) : [takeView(o)];
      let n = 0; const msgs = [];
      for (const vi of vis) {
        const g = geom(vi);
        if (o.pos.length >= 2 && !all) {   // 선 두 개 사이 가운데 줄
          const a = ref(g, o.pos[0]), b = ref(g, o.pos[1]); if (a.k !== 'L' || b.k !== 'L') fail(T('가운데 줄은 선 둘 (예 draft centerline L4 L6)', 'midline needs two lines'));
          const sw = Math.hypot(a.e.a[0] - b.e.a[0], a.e.a[1] - b.e.a[1]) > Math.hypot(a.e.a[0] - b.e.b[0], a.e.a[1] - b.e.b[1]), b0 = sw ? b.e.b : b.e.a, b1 = sw ? b.e.a : b.e.b;
          msgs.push(engOk(await go({ c: 'cline', p1: [(a.e.a[0] + b0[0]) / 2, (a.e.a[1] + b0[1]) / 2], p2: [(a.e.b[0] + b1[0]) / 2, (a.e.b[1] + b1[1]) / 2] }), 'cline')); n++; continue;
        }
        if (o.pos.length === 1 && !all) { const a = ref(g, o.pos[0]); if (a.k === 'L') fail(T('선 하나로는 가운데 줄을 못 정합니다 — 선 둘 또는 원(C#)', 'give two lines or a circle')); msgs.push(engOk(await go({ c: 'cline', cen: a.e.c, r: a.e.r }), 'cline')); n++; continue; }
        // 모두: 원(같은 중심은 하나) + 숨은선 쌍
        const cs = []; g.C.forEach(c => { const j = cs.findIndex(x => Math.hypot(x.c[0] - c.c[0], x.c[1] - c.c[1]) < 1e-3); if (j < 0) cs.push(c); else if (c.r > cs[j].r) cs[j] = c; });
        for (const c of cs) { await go({ c: 'cline', cen: c.c, r: c.r }); n++; }
        const H = g.L.filter(l => l.hid && l.ori !== 's'), used = new Set();
        for (let i = 0; i < H.length; i++) { if (used.has(i)) continue; const a = H[i];
          let best = -1, bd = Infinity;
          H.forEach((b, j) => { if (j === i || used.has(j) || b.ori !== a.ori) return; const same = a.ori === 'h' ? Math.abs(a.a[0] - b.a[0]) < 1e-3 && Math.abs(a.b[0] - b.b[0]) < 1e-3 : Math.abs(a.a[1] - b.a[1]) < 1e-3 && Math.abs(a.b[1] - b.b[1]) < 1e-3; const d = a.ori === 'h' ? Math.abs(a.a[1] - b.a[1]) : Math.abs(a.a[0] - b.a[0]); if (same && d > 1e-3 && d < bd) { bd = d; best = j; } });
          if (best < 0) continue; used.add(i); used.add(best); const b = H[best];
          await go({ c: 'cline', p1: [(a.a[0] + b.a[0]) / 2, (a.a[1] + b.a[1]) / 2], p2: [(a.b[0] + b.b[0]) / 2, (a.b[1] + b.b[1]) / 2] }); n++; }
      }
      if (!n) fail(T('중심선을 넣을 원·구멍이 없습니다', 'no circles or holes for centre lines'));
      return msgs.length && n === msgs.length ? msgs.join(' · ') : T(`중심선 ${n}곳 넣음`, `${n} centre line(s) added`);
    }

    /* ── 뷰 만들기 ── */
    const DIRN = { front: [0, -1, 0], back: [0, 1, 0], rear: [0, 1, 0], top: [0, 0, 1], bottom: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], 정면: [0, -1, 0], 평면: [0, 0, 1], 우측면: [1, 0, 0], 좌측면: [-1, 0, 0], 배면: [0, 1, 0], 저면: [0, 0, -1] };
    function pickSrc(o) {
      const srcs = SRC.srcs.filter(s => !s.empty); if (!srcs.length) fail(T('뷰를 만들 3D 문서가 없습니다 — 먼저 Part·Product 를 만드세요', 'no 3D document to draw — make a Part or Product first'));
      const low = x => String(x).toLowerCase(); let s = null;
      const nm = o.kv.doc || o.kv.src; if (nm) { s = srcs.find(x => low(x.name) === low(nm)); if (!s) fail(T(`3D 문서 "${nm}" 가 없습니다 — draft sources 로 보세요`, `no 3D document "${nm}" — see draft sources`)); }
      else { const j = o.pos.findIndex(p => srcs.some(x => low(x.name) === low(p))); if (j >= 0) { const p = o.pos.splice(j, 1)[0]; s = srcs.find(x => low(x.name) === low(p)); } }
      s = s || srcs.find(x => x.i === SRC.last) || srcs[srcs.length - 1];
      // 12/31: draft front Part2 처럼 조립 안 부품 이름만 쓰면(그 부품이 따로 열린 문서가 아니면) 조립 전체를 그리던 것 → 그 부품만(scope)
      if (!o.kv.scope && !o.kv.doc && !o.kv.src) { const j = o.pos.findIndex(p => (s.parts || []).some(q => low(q[1]) === low(p) || low(String(q[1]).replace(/\.\d+$/, '')) === low(p))); if (j >= 0) o.kv.scope = (s.parts.find(q => low(q[1]) === low(o.pos[j])) || s.parts.find(q => low(String(q[1]).replace(/\.\d+$/, '')) === low(o.pos[j])))[1], o.pos.splice(j, 1); }
      let scope = null; if (o.kv.scope) { const p = (s.parts || []).find(q => low(q[1]) === low(o.kv.scope)); if (!p) fail(T(`범위 "${o.kv.scope}" 가 ${s.name} 에 없습니다 (있는 것: ${(s.parts || []).map(q => q[1]).join(', ') || '없음'})`, `scope "${o.kv.scope}" not in ${s.name}`)); scope = p[0]; }
      return { s, scope };
    }
    async function axesOf(o, s) {
      const plane = o.kv.plane || take(o, /^(xy|yz|zx)$/i), dir = (o.kv.dir || take(o, /^(front|back|rear|top|bottom|right|left|iso|정면|평면|우측면|좌측면|배면|저면|등각)$/i) || '').toLowerCase();
      if (dir === 'iso' || dir === '등각') { const a = isoAxes(1, -1, 1); return { r: a[0], u: a[1], raw: true, iso: true }; }
      const q = plane ? { c: 'vaxes', src: s.i, plane: String(plane).toLowerCase() } : { c: 'vaxes', src: s.i, n: DIRN[dir || 'front'] };
      const r = await ask(q); if (!r.ok) fail(T('그 방향을 정하지 못했습니다', 'could not set the view direction'));
      return { r: r.r, u: r.u, raw: !!r.raw };
    }
    async function front(o) {
      await ensure();
      const { s, scope } = pickSrc(o), ax = await axesOf(o, s);
      const n0 = views().length, at = o.kv.at ? ptv(o.kv.at, 'at') : fvSpot(), box0 = vbox();
      const q = { c: 'view1', src: s.i, scope, r: ax.r, u: ax.u, at, hidden: ax.iso ? false : !(o.kv.hidden != null && !flag(o, 'hidden')), title: ax.iso ? 'Isometric View' : 'Front View' };
      if (ax.raw) q.raw = true; if (ax.iso) q.nm = '등각도';
      const r = await go(q); if (views().length === n0) fail(r.msg || T('뷰를 넣지 못했습니다', 'view not placed'));
      lastV = views().length - 1; V.fit = true;
      if (!o.kv.at && box0) { const w = views()[lastV].r, d = [box0[2] + 20 * K() - w[0], box0[3] - w[3]]; await go({ c: 'vmove', v: lastV, d, n: D.n }); }   // 놓인 뷰들 오른쪽, 위 끝 맞춤
      let msg = r.msg; if (o.kv.scale) msg += ' · ' + (await scaleView(lastV, o.kv.scale));
      const out = msg + ' → ' + vinfo(lastV);
      if (ax.iso) { const fi = views().findIndex(w => w.ax && w.kind === 0 && w.name !== '등각도'); if (fi >= 0 && fi !== lastV) lastV = fi; }   // 12/31: 등각도를 넣은 뒤 뷰를 안 준 draft dim·centerline 이 등각도에 붙던 것 → 정면도로
      return out;
    }
    async function proj(o) {
      await ensure();
      const side = (take(o, /^(top|bottom|left|right|위|아래|왼쪽|오른쪽)$/i) || '').toLowerCase();
      const sd = { 위: 'top', 아래: 'bottom', 왼쪽: 'left', 오른쪽: 'right' }[side] || side;
      if (!sd) fail(T('draft proj top|bottom|left|right [of:정면도] [gap:20]', 'draft proj top|bottom|left|right [of:Front view] [gap:20]'));
      if (o.kv.of != null) o.kv.view = o.kv.of;
      let vi = takeView(o); if (!views()[vi].ax) { vi = views().findIndex(w => w.ax && w.kind === 0); if (vi < 0) fail(T('3D 에서 만든 뷰가 없습니다', 'no view made from 3D')); }
      { const pn = views()[vi].name, dup = views().findIndex(w => SIDES[D.name + '|' + w.name] === sd && SIDES[D.name + '|' + w.name + '|of'] === pn);   // 12/31: 같은 부모·같은 쪽 투영도를 또 넣으면 같은 자리에 겹쳤음(DXF 선 겹침)
        if (dup >= 0 && !flag(o, 'force')) fail(T(`${pn} 의 ${({ top: '평면도', bottom: '저면도', left: '좌측면도', right: '우측면도' })[sd] || sd} 는 이미 있습니다 — ${vlabel(dup)} (또 넣으려면 force)`, `${pn} already has a ${sd} projection — ${vlabel(dup)} (add force to place another)`)); }
      const n0 = views().length, r = await go({ c: 'view1', parent: vi, side: sd, gap: (o.kv.gap != null ? numv(o.kv.gap, 'gap') : 20) * K(), hidden: !(o.kv.hidden != null && !flag(o, 'hidden')) });
      if (views().length === n0) fail(r.msg || T('뷰를 넣지 못했습니다', 'view not placed'));
      lastV = views().length - 1; SIDES[D.name + '|' + views()[lastV].name] = sd; SIDES[D.name + '|' + views()[lastV].name + '|of'] = views()[vi].name; V.fit = true; return r.msg + ' → ' + vinfo(lastV);
    }
    async function std(o) {   // 정면도 + 둘레 뷰 한 번에 (View From 3D)
      await ensure();
      const wIso = flag(o, 'iso'); o.pos = o.pos.filter(p => !/^iso$/i.test(p)); delete o.kv.iso;   // 여기서 iso 는 '등각도도 같이' (정면 방향이 아님)
      const { s, scope } = pickSrc(o), ax = await axesOf(o, s);
      const sides = String(o.kv.sides || 'top,right').split(',').map(x => x.trim().toLowerCase()).filter(x => ['top', 'bottom', 'left', 'right', 'rear'].includes(x));
      const n0 = views().length;
      const r = await go({ c: 'views3d', src: s.i, scope, r: ax.r, u: ax.u, raw: false, at: o.kv.at ? ptv(o.kv.at, 'at') : fvSpot(), sides, iso: wIso, gap: o.kv.gap != null ? numv(o.kv.gap, 'gap') : 30, hidden: !(o.kv.hidden != null && !flag(o, 'hidden')) });
      if (views().length === n0) fail(r.msg || T('뷰를 넣지 못했습니다', 'views not placed'));
      lastV = n0; V.fit = true; return r.msg + ' → ' + views().slice(n0).map((_, j) => vlabel(n0 + j)).join(', ');
    }
    const vbox = () => { const vs = views().filter(w => !w.hid); return vs.length ? [Math.min(...vs.map(w => w.r[0])), Math.min(...vs.map(w => w.r[1])), Math.max(...vs.map(w => w.r[2])), Math.max(...vs.map(w => w.r[3]))] : null; };
    async function scaleView(vi, sv) {
      const m = /^([\d.]+)(?::([\d.]+))?$/.exec(String(sv)); if (!m) fail(T('척도는 2:1 · 1:2 · 0.5 꼴', 'scale like 2:1, 1:2, 0.5'));
      const r = await go({ c: 'vscale', view: views()[vi].name, scale: m[2] ? +m[1] / +m[2] : +m[1] }); return engOk(r, 'vscale');
    }
    function vinfo(i) {
      const w = views()[i], sc = w.real || 1, r = w.r;
      return `${vlabel(i)} ${T('크기', 'size')} ${f1((r[2] - r[0]) / sc)}×${f1((r[3] - r[1]) / sc)} mm${Math.abs(sc - 1) > 1e-9 ? ' ' + T('척도', 'scale') + ' ' + (sc >= 1 ? f2(sc) + ':1' : '1:' + f2(1 / sc)) : ''}${w.hid ? ' (' + T('숨김', 'hidden') + ')' : ''} ${T('상자', 'box')} ${r.map(f2).join(',')}`;
    }
    async function section(o) {
      await ensure(); const vi = takeView(o), g = geom(vi), k = K();
      // 12/31: 「draft section V2 y:30」 은 「모르는 값 y」 라면서 가운데에 단면을 넣어 버렸음 → y: = 가로 절단(그 높이), x: = 세로 절단
      const yk = o.kv.y, xk = o.kv.x; if (o.kv.at == null && (yk != null || xk != null)) o.kv.at = yk != null ? yk : xk;
      const ori = (take(o, /^(h|v|horiz|vert|가로|세로)$/i) || (yk != null ? 'h' : 'v')).toLowerCase()[0];
      const horiz = ori === 'h' || ori === '가';
      const c = o.kv.at != null ? numv(o.kv.at, 'at') : (horiz ? (g.hi[1] - g.lo[1]) / 2 / g.sc : (g.hi[0] - g.lo[0]) / 2 / g.sc);
      const ext = 3 * k, gap = (o.kv.gap != null ? numv(o.kv.gap, 'gap') : 30) * k, w = g.hi[0] - g.lo[0], h = g.hi[1] - g.lo[1];
      let a, b; if (horiz) { const y = shp(g, [0, c])[1]; a = [g.lo[0] - ext, y]; b = [g.hi[0] + ext, y]; } else { const x = shp(g, [c, 0])[0]; a = [x, g.lo[1] - ext]; b = [x, g.hi[1] + ext]; }
      const side = (o.kv.side || (horiz ? 'bottom' : 'right')).toLowerCase();
      const cx = (g.lo[0] + g.hi[0]) / 2, cy = (g.lo[1] + g.hi[1]) / 2;
      const p = side === 'top' ? [cx, g.hi[1] + gap + h / 2] : side === 'bottom' ? [cx, g.lo[1] - gap - h / 2] : side === 'left' ? [g.lo[0] - gap - w / 2, cy] : [g.hi[0] + gap + w / 2, cy];
      const n0 = views().length, r = await go({ c: 'section', line: [a, b], p, hatch: !(o.kv.hatch != null && !flag(o, 'hatch')) }, 60000);
      if (views().length === n0) fail(r.msg || T('단면도를 넣지 못했습니다', 'section not placed'));
      lastV = views().length - 1;
      { const nb = views()[lastV].r, others = views().slice(0, lastV).filter(w => !w.hid), hit = others.some(w => w.r[0] < nb[2] && w.r[2] > nb[0] && w.r[1] < nb[3] && w.r[3] > nb[1]);
        if (hit) { const b = [Math.min(...others.map(w => w.r[0])), Math.min(...others.map(w => w.r[1])), Math.max(...others.map(w => w.r[2])), Math.max(...others.map(w => w.r[3]))];
          const d = side === 'top' ? [0, b[3] + gap - nb[1]] : side === 'bottom' ? [0, b[1] - gap - nb[3]] : side === 'left' ? [b[0] - gap - nb[2], 0] : [b[2] + gap - nb[0], 0];
          await go({ c: 'vmove', v: lastV, d, n: D.n }); } }   // 다른 뷰와 겹치면 절단선 쪽 방향으로 모든 뷰 밖까지 밀어냄 (정렬 축은 그대로)
      V.fit = true; return r.msg + ' → ' + vinfo(lastV);
    }
    async function detail(o) {
      await ensure(); const vi = takeView(o), g = geom(vi), k = K();
      const cen = o.kv.at ? ref(g, o.kv.at).p : fail(T('상세도 중심 at:x,y (뷰 좌표) 또는 at:C1', 'detail centre at:x,y or at:C1'));
      const rr = numv(need1(o.kv.r, 'r'), 'r') * g.sc, sc = o.kv.scale ? (() => { const m = /^([\d.]+)(?::([\d.]+))?$/.exec(o.kv.scale); return m ? (m[2] ? +m[1] / +m[2] : +m[1]) : 2; })() : 2;
      const xr = Math.max(...views().map(w => w.r[2])), p = o.kv.place ? ptv(o.kv.place, 'place') : [xr + 30 * k + rr * sc / g.sc, (g.lo[1] + g.hi[1]) / 2];
      const n0 = views().length, r = await go({ c: 'detail', cen, r: rr, scale: sc, p, n: D.n });
      if (views().length === n0) fail(r.msg || T('상세도를 넣지 못했습니다', 'detail not placed'));
      lastV = views().length - 1; V.fit = true; return r.msg + ' → ' + vinfo(lastV);
    }

    /* ── 표제란·틀 (Frame 세트) ── */
    const PAPER = { A0: [1189, 841], A1: [841, 594], A2: [594, 420], A3: [420, 297], A4: [297, 210], A5: [210, 148] };
    const TBK = ['title', 'no', 'material', 'author', 'designer', 'company', 'date', 'approver', 'check1', 'partno', 'weight', 'unit', 'rev', 'proj', 'contract', 'related', 'coat', 'heat', 'tol_dec', 'tol_ang', 'agency', 'orig', 'usedon', 'sheet', 'parts', 'history'];
    async function frame(o) {
      await ensure();
      const port = flag(o, 'port') || flag(o, 'portrait') || flag(o, '세로');
      let paper = (take(o, /^a[0-5]$/i) || o.kv.paper || '').toUpperCase();
      if (!paper) {   // 용지를 안 쓰면 뷰가 다 들어가는 가장 작은 용지 (A4~A0, 표제란 높이만큼 여유)
        const vb = vbox(), kk = K(); paper = 'A0';
        if (vb) for (const pz of ['A4', 'A3', 'A2', 'A1', 'A0']) { const W = (port ? PAPER[pz][1] : PAPER[pz][0]) * kk, Hh = (port ? PAPER[pz][0] : PAPER[pz][1]) * kk; if (vb[2] - vb[0] <= W - 40 * kk && vb[3] - vb[1] <= Hh - 110 * kk) { paper = pz; break; } } else paper = 'A3';
      }
      if (!PAPER[paper]) fail('paper A0~A5');
      const form = flag(o, 'en') || flag(o, 'kdf_en') || flag(o, '영문') ? 'kdf_en' : 'kdf';
      const k = K(), pw = (port ? PAPER[paper][1] : PAPER[paper][0]) * k, ph = (port ? PAPER[paper][0] : PAPER[paper][1]) * k;
      const vals = {}; TBK.forEach(x => { if (o.kv[x] != null) vals[x] = String(o.kv[x]).replace(/_/g, ' '); });
      // 자리: 뷰들을 가운데에 품도록 (at:x,y 를 주면 그 자리가 틀의 왼쪽 아래)
      let p;
      if (o.kv.at) p = ptv(o.kv.at, 'at');
      else { const vs = views().filter(w => !w.hid); if (vs.length) { const x0 = Math.min(...vs.map(w => w.r[0])), x1 = Math.max(...vs.map(w => w.r[2])), y0 = Math.min(...vs.map(w => w.r[1])), y1 = Math.max(...vs.map(w => w.r[3])); p = [(x0 + x1) / 2 - pw / 2, (y0 + y1) / 2 - (ph + 64 * k) / 2]; } else p = [0, 0]; }   // 표제란(아래 약 64 mm) 위 빈 곳 가운데
      const nF = (D.frames || []).length, r = await go({ c: 'tbplace', p, paper, land: !port, form, th: TBTH[paper] || 3, f: 1, vals });
      if ((D.frames || []).length === nF) fail(r.msg || T('틀을 놓지 못했습니다', 'frame not placed'));
      V.fit = true; const f = D.frames[D.frames.length - 1], bb = f && f.rec && f.rec._bb;
      const vb = vbox(), out = bb && vb && (vb[0] < bb[0] || vb[1] < bb[1] || vb[2] > bb[2] || vb[3] > bb[3]);
      return r.msg + (out ? T(' ⚠ 뷰가 틀 밖으로 나갑니다 — draft move 로 옮기거나 더 큰 용지(A2 등)로 다시 놓으세요 (draft undo)', ' ⚠ views stick out of the frame — move them (draft move) or use a larger paper (draft undo, then A2)') : '') + (bb ? ` → ${T('틀', 'frame')} ${paper}${port ? ' ' + T('세로', 'portrait') : ''} ${T('상자', 'box')} ${bb.map(f2).join(',')}` : '');
    }

    /* ── 목록 ── */
    function list() {
      if (!D) return T('도면 문서가 없습니다 — draft front 로 시작', 'no drawing — start with draft front');
      const vs = views(), pg = D.pages || [];
      const head = `${D.name} · ${T('시트', 'sheet')} ${pg[D.page || 0] || 'Sheet.1'} (${(D.page || 0) + 1}/${pg.length || 1}) · K ${f2(K())} · ${T('틀', 'frames')} ${(D.frames || []).length}`;
      return [head].concat(vs.length ? vs.map((_, i) => vinfo(i)) : [T('뷰 없음 — draft front', 'no views — draft front')]).join('\n');
    }
    function geomText(o) {
      const vi = takeView(o), g = geom(vi), from = Math.max(0, +(o.kv.from || 0) | 0), lim = 60, rows = [];
      g.C.forEach((c, i) => rows.push(`C${i + 1} Ø${f1(2 * c.r / g.sc)} @${lp(g, c.c)}${c.hid ? ' hid' : ''}`));
      g.A.forEach((c, i) => rows.push(`A${i + 1} R${f1(c.r / g.sc)} @${lp(g, c.c)} ${f2(c.a0)}°→${f2(c.a1)}°${c.hid ? ' hid' : ''}`));
      g.L.forEach((l, i) => rows.push(`L${i + 1} ${l.ori} ${lp(g, l.a)}→${lp(g, l.b)} ${f1(l.len)}${l.hid ? ' hid' : ''}`));
      const page = rows.slice(from, from + lim);
      return `${vinfo(vi)}\n${T('뷰 좌표 = 상자 왼쪽 아래 0,0 (실제 mm). h 가로 · v 세로 · s 기울어짐 · hid 숨은선', 'view coords: box lower-left = 0,0 (real mm). h horizontal · v vertical · s slanted · hid hidden')}\n` + page.join('\n') + (rows.length > from + lim ? `\n… ${T('다음', 'more')}: draft geom ${g.w.name} from:${from + lim}` : '');
    }
    function sources() {
      const s = SRC.srcs.filter(x => !x.empty); if (!s.length) return T('뷰를 만들 3D 문서 없음', 'no 3D documents');
      return s.map(x => `${x.name} (${x.kind === 'prod' ? 'Product' : 'Part'})${x.i === SRC.last ? ' *' : ''}${(x.parts || []).length ? ' scope: ' + x.parts.map(p => p[1]).join(', ') : ''}`).join('\n');
    }

    /* ── 기하공차·거칠기·용접·데이텀·지시선 글 (12/16 대표님 "이런 것도 명령어로") ──
       대상 = L3 (선 가운데, L3.a·L3.b 끝) · C1 (원 둘레 45°) · x,y (뷰 좌표). 기호 자리는 뷰 가운데에서 대상 쪽 바깥으로 자동(at:x,y 로 뷰 좌표 지정) */
    const GSYM = { position: 'position', 위치도: 'position', flatness: 'flatness', 평면도: 'flatness', straightness: 'straightness', 진직도: 'straightness', circularity: 'circularity', roundness: 'circularity', 진원도: 'circularity',
      cylindricity: 'cylindricity', 원통도: 'cylindricity', parallelism: 'parallelism', parallel: 'parallelism', 평행도: 'parallelism', perpendicularity: 'perpendicularity', perp: 'perpendicularity', 직각도: 'perpendicularity',
      angularity: 'angularity', 경사도: 'angularity', concentricity: 'concentricity', coaxiality: 'concentricity', 동심도: 'concentricity', symmetry: 'symmetry', 대칭도: 'symmetry',
      line_profile: 'line_profile', 선의윤곽도: 'line_profile', surface_profile: 'surface_profile', profile: 'surface_profile', 면의윤곽도: 'surface_profile',
      runout: 'circular_runout', circular_runout: 'circular_runout', 원주흔들림: 'circular_runout', total_runout: 'total_runout', 온흔들림: 'total_runout' };
    const PLACED = {};   // 도면 이름 → 글 명령으로 놓은 기호 상자(시트 좌표) — 다음 기호가 피해 감
    const wid = (t, h) => [...String(t || '')].reduce((s, c) => s + (c.charCodeAt(0) < 128 ? 0.8 : 1.1), 0) * h;
    // 대상 후보: 맨 L# 은 선 위 여러 자리(가운데 먼저, 뷰 이름 등을 피해 옆으로), 원·호는 45°·135°·-45°·-135°, 나머지는 그 점 하나
    function targets(g, s) {
      const r = ref(g, need1(s, T('대상 (L3 · C1 · x,y)', 'target (L3 · C1 · x,y)')));
      if (r.k === 'L') { // 선의 바깥쪽 법선(뷰 가운데에서 먼 쪽)으로 나감
        const u = [r.e.b[0] - r.e.a[0], r.e.b[1] - r.e.a[1]], l = Math.hypot(u[0], u[1]) || 1, c = [(g.lo[0] + g.hi[0]) / 2, (g.lo[1] + g.hi[1]) / 2];
        let n = [-u[1] / l, u[0] / l]; const m = [(r.e.a[0] + r.e.b[0]) / 2, (r.e.a[1] + r.e.b[1]) / 2]; if ((m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
        const ts = /\.(a|b|m)$/i.test(s) ? [] : [0.5, 0.3, 0.7, 0.15, 0.85]; const ps = ts.length ? ts.map(t => [r.e.a[0] + u[0] * t, r.e.a[1] + u[1] * t]) : [r.p]; ps.forEach(p => p.n = n); return ps;
      }
      if (r.k === 'C' || r.k === 'A') return [45, 135, -45, -135].map(d => d * Math.PI / 180).map(t => [r.e.c[0] + r.e.r * Math.cos(t), r.e.c[1] + r.e.r * Math.sin(t)]);
      return [r.p];
    }
    function obstacles(g) {   // 다른 뷰 상자 · 모든 뷰 이름 칸(뷰 아래 가운데) · 앞서 놓은 기호
      const k = K(), out = [];
      views().forEach(w => { if (w.hid) return; if (w !== g.w) out.push([w.r[0] - 2 * k, w.r[1] - 2 * k, w.r[2] + 2 * k, w.r[3] + 2 * k]); const cx = (w.r[0] + w.r[2]) / 2; out.push([cx - 13 * k, w.r[1] - 10 * k, cx + 13 * k, w.r[1] - 0.5 * k]); });
      return out.concat(PLACED[D.name] || []);
    }
    const over = (r, b) => r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1];
    // 대상(a 후보)에서 뷰 바깥쪽으로 dist(용지 mm) 나가 놓되, 기호 상자(box(p,a,q) → {p,r,...})가 다른 것과 겹치면 선 위 다른 자리 → 옆 방향 → 반대쪽 → 더 멀리
    function placeOut(g, as, o, dist, box) {
      const k = K(), c = [(g.lo[0] + g.hi[0]) / 2, (g.lo[1] + g.hi[1]) / 2], obs = obstacles(g);
      if (o.kv.at) { const p = shp(g, ptv(o.kv.at, 'at')), a = as[0]; return box(p, a, [Math.sign(p[0] - a[0]), Math.sign(p[1] - a[1])]); }
      const own = [g.lo[0], g.lo[1], g.hi[0], g.hi[1]];
      const dirs = a => { let d = a.n || [a[0] - c[0], a[1] - c[1]]; const l = Math.hypot(d[0], d[1]); d = l < 1e-9 ? [0.7071, 0.7071] : [d[0] / l, d[1] / l];
        const ax = Math.abs(d[0]) >= Math.abs(d[1]) ? [Math.sign(d[0]) || 1, 0] : [0, Math.sign(d[1]) || 1]; return [d, ax, [ax[1], ax[0]], [-ax[1], -ax[0]], [-d[0], -d[1]]]; };
      const put = (a, q, ex) => {
        const tx = q[0] > 1e-9 ? (g.hi[0] - a[0]) / q[0] : q[0] < -1e-9 ? (g.lo[0] - a[0]) / q[0] : Infinity, ty = q[1] > 1e-9 ? (g.hi[1] - a[1]) / q[1] : q[1] < -1e-9 ? (g.lo[1] - a[1]) / q[1] : Infinity;
        const t = Math.max(0, Math.min(tx, ty)) + (dist + ex) * k; return box([a[0] + q[0] * t, a[1] + q[1] * t], a, q);
      };
      let first = null;
      for (let i = 0; i < 5; i++) for (const ex of [0, 7, 14]) for (const a of as) {
        const b = put(a, dirs(a)[i], ex); first = first || b;
        if (!over(b.r, own) && !obs.some(x => over(b.r, x))) return b;
      }
      return first;
    }
    async function noteGo(q, what, rect) {
      const n0 = D.n, r = await go(Object.assign({ c: 'note' }, q)); if (D.n === n0 && !r.changed) fail(r.msg || what);
      if (rect) (PLACED[D.name] = PLACED[D.name] || []).push(rect); return r.msg;
    }
    async function gdt(o) {
      o.pos = o.pos.filter(t => { const m = /^(row[23])[:=](.+)$/i.exec(t); if (m) o.kv[m[1].toLowerCase()] = m[2]; return !m; });   // 글 명령 해석기는 숫자 든 키(row2)를 위치 인자로 둠
      const vi = takeView(o), g = geom(vi), tg = o.pos.shift();
      const sk = String(o.pos.shift() || '').toLowerCase(), sym = GSYM[sk] || GSYM[sk.replace(/\s/g, '')];
      if (!sym) fail(T(`기하공차 종류: ${Object.keys(GSYM).filter(x => /^[a-z_]+$/.test(x)).join(' · ')}`, `GD&T kind: ${Object.keys(GSYM).filter(x => /^[a-z_]+$/.test(x)).join(' · ')}`));
      const tol = String(need1(o.pos.shift() || o.kv.tol, T('공차 값 (예 0.05)', 'tolerance (e.g. 0.05)'))), pre = flag(o, 'dia') || flag(o, 'ø') ? 'Ø' : '';
      const refs = String(o.kv.datum || o.kv.ref || '').replace(/[,_]/g, ' ').trim().toUpperCase();
      const rows = [{ sym, s: pre + tol.replace(/^ø/i, 'Ø'), refs }];
      for (const key of ['row2', 'row3']) if (o.kv[key]) { const p = String(o.kv[key]).split('/'), s2 = GSYM[(p[0] || '').toLowerCase()]; if (!s2 || !p[1]) fail(T(`${key}: 종류/공차/데이텀 (예 row2:parallelism/0.02/A)`, `${key}: kind/tol/datum`)); rows.push({ sym: s2, s: p[1].replace(/^ø/i, 'Ø'), refs: (p[2] || '').replace(/[,_]/g, ' ').toUpperCase() }); }
      // 틀 크기(엔진과 같은 셈): 글 높이 h, 줄 높이 2h, 기호 칸 2.6h, 공차 칸 = 가장 긴 공차 + 1.2h, 데이텀 칸마다 max(글+1.2h, 2h)
      const h = 3.5 * K(), ch = 2 * h, tw = Math.max(...rows.map(r => wid(r.s, h) + 1.2 * h));
      const W = Math.max(...rows.map(r => 1.3 * ch + tw + r.refs.split(' ').filter(Boolean).reduce((s, x) => s + Math.max(wid(x, h) + 1.2 * h, ch), 0)));
      const ul = o.kv.lead === 'h' || o.kv.lead === 'v' ? o.kv.lead : '';
      const b = placeOut(g, targets(g, tg), o, 10, (p, a, q) => {
        let x = p[0], lead = ul;
        if (Math.abs(q[1]) > Math.abs(q[0])) { x = a[0] - W / 2; lead = lead || 'v'; } else if (q[0] < 0) x = p[0] - W;
        const y = q[1] < -0.5 ? p[1] - (rows.length - 1) * ch : p[1];
        return { p: [x, y], a, lead, r: [x, y - ch / 2 - (rows.length - 1) * ch, x + W, y + ch / 2] };
      });
      return noteGo({ kind: 'gdt', a: b.a, p: b.p, s: rows[0].s, sym: rows[0].sym, refs: rows[0].refs, rows, lead: b.lead }, 'gdt', b.r);
    }
    async function rough(o) {
      const vi = takeView(o), g = geom(vi), tg = o.pos.shift(), k = K(), h = 3.5 * k;
      let s = o.kv.s || o.pos.find(x => /^(ra|rz|rmax)?[\d.]+$/i.test(x)) || 'Ra 3.2'; s = String(s).replace(/^(ra|rz|rmax)\s*([\d.]+)$/i, (m, a, b) => a[0].toUpperCase() + a.slice(1).toLowerCase() + ' ' + b).replace(/^([\d.]+)$/, 'Ra $1');
      const typ = /^(req|any|no)$/.test(o.kv.typ || '') ? o.kv.typ : flag(o, 'any') ? 'any' : flag(o, 'no') ? 'no' : 'req';
      const s2 = String(o.kv.s2 || o.kv.method || '').replace(/_/g, ' ');
      // 기호는 대상 점(p)에 꼭짓점을 대고 위로 그려짐 — 선 위 여러 자리 중 뷰 이름·다른 기호와 안 겹치는 곳
      const rect = p => [p[0] - 0.7 * h, p[1] + 0.05 * k, p[0] + 1.4 * h + Math.max(wid(s, h), wid(s2, h)) + 3 * k, p[1] + 2.43 * h + 1.3 * h];
      const obs = obstacles(g), as = o.kv.at ? [shp(g, ptv(o.kv.at, 'at'))] : targets(g, tg), p = as.find(p => !obs.some(x => over(rect(p), x))) || as[0];
      return noteGo({ kind: 'rough', p, s, typ, s2 }, 'rough', rect(p));
    }
    async function weld(o) {
      const vi = takeView(o), g = geom(vi), tg = o.pos.shift(), k = K(), h = 3.5 * k;
      const wsym = flag(o, 'v') || /^v/i.test(o.kv.type || '') ? 'v' : 'fillet';
      const s = String(o.kv.s || o.pos.filter(x => !/^(v|fillet)$/i.test(x)).join(' ') || 'a4').replace(/_/g, ' ');
      const L = Math.max(wid(s, h) + 10 * k, 18 * k);
      const b = placeOut(g, targets(g, tg), o, 10, (p, a, q) => { if (Math.abs(q[1]) > Math.abs(q[0])) p = [p[0] + 4 * k, p[1]]; const sd = p[0] >= a[0] ? 1 : -1, x2 = p[0] + sd * L; return { p, a, r: [Math.min(p[0], x2), p[1] - 1 * k, Math.max(p[0], x2), p[1] + 5 * k] }; });
      return noteGo({ kind: 'weld', a: b.a, p: b.p, s, wsym }, 'weld', b.r);
    }
    async function datum(o) {
      const vi = takeView(o), g = geom(vi), tg = o.pos.shift(), s = String(o.pos.shift() || o.kv.s || 'A').toUpperCase(), h = 3.5 * K();
      const b = placeOut(g, targets(g, tg), o, 7, (p, a) => ({ p, a, r: [p[0] - h, p[1] - h, p[0] + h, p[1] + h] }));
      return noteGo({ kind: 'datum', a: b.a, p: b.p, s }, 'datum', b.r);
    }
    async function leader(o) {
      const vi = takeView(o), g = geom(vi), tg = o.pos.shift(), qm = /"([^"]*)"/.exec(o.raw || ''), s = need1(qm ? qm[1] : o.pos.join(' '), T('글', 'text')), k = K(), h = 3.5 * k;
      const W = 4 * k + wid(s, h);
      const b = placeOut(g, targets(g, tg), o, 10, (p, a, q) => { if (Math.abs(q[1]) > Math.abs(q[0])) p = [p[0] + 4 * k, p[1]]; const sd = p[0] >= a[0] ? 1 : -1; return { p, a, r: sd > 0 ? [p[0], p[1] - 0.8 * h, p[0] + W, p[1] + 0.8 * h] : [p[0] - W, p[1] - 0.8 * h, p[0], p[1] + 0.8 * h] }; });
      return noteGo({ kind: 'leader', a: b.a, p: b.p, s }, 'leader', b.r);
    }

    /* ── 조립도·분해도: Product 원본. 분해 장면은 어셈블리의 장면(asm explode 로 만듦, 이름 분해.1…)을 그대로 씀 ── */
    const offf = (o, k) => flag(o, 'no' + k) || (o.kv[k] !== undefined && !flag(o, k));
    function prodSrc(o) {
      const ps = SRC.srcs.filter(s => s.kind === 'prod' && !s.empty), low = x => String(x).toLowerCase();
      if (!ps.length) fail(T('조립(Product) 문서가 없습니다 — 조립도·분해도는 Product 를 열고 부품을 넣은 뒤 만듭니다', 'no Product document — assembly / exploded views need a Product with parts'));
      const nm = o.kv.doc || o.kv.src; let s = null;
      if (nm) { s = ps.find(x => low(x.name) === low(nm)); if (!s) fail(T(`조립 문서 "${nm}" 가 없습니다 (있는 것: ${ps.map(x => x.name).join(', ')})`, `no Product "${nm}" (have: ${ps.map(x => x.name).join(', ')})`)); }
      else { const j = o.pos.findIndex(p => ps.some(x => low(x.name) === low(p))); if (j >= 0) { const p = o.pos.splice(j, 1)[0]; s = ps.find(x => low(x.name) === low(p)); } }
      return s || ps.find(x => x.i === SRC.last) || ps[0];
    }
    async function assembly(o) {   // 조립도 = 정면도 + 둘레 뷰 + 등각도 → 풍선 → 부품표
      await ensure();
      const s = prodSrc(o); o.kv.doc = s.name;
      const nb = offf(o, 'balloons'), nbom = offf(o, 'bom'), niso = offf(o, 'iso');
      o.pos = o.pos.filter(p => !/^no(balloons|bom|iso)$/i.test(p)); ['balloons', 'bom', 'iso'].forEach(k => delete o.kv[k]); if (!niso) o.pos.push('iso');
      const n0 = views().length, out = [await std(o)];
      const nv = views().slice(n0), bi = nv.findIndex(w => w.kind === 3), bv = (bi >= 0 ? nv[bi] : nv[0]).name;
      if (!nb) out.push(engOk(await go({ c: 'gen_balloons', view: bv, per: o.kv.per === 'inst' ? 'inst' : '' }), 'balloon'));
      if (!nbom) out.push(engOk(await go({ c: 'bom', per: o.kv.per === 'inst' ? 'inst' : 'part', cols: ['no', 'name', 'qty', 'mat', 'rem'], up: false, mats: {}, rems: {} }), 'bom'));
      return out.join('\n');
    }
    async function exploded(o) {   // 분해도 = 분해 장면 배치의 등각도 + 안내선 + 풍선 + 부품표
      await ensure();
      const s = prodSrc(o), r = await ask({ c: 'scenes_peek', src: s.i }), scs = r.scenes || [];
      if (!scs.length) fail(T(`${s.name} 에 분해 장면이 없습니다 — 먼저 조립 창(${s.name} 탭)에서 asm explode 로 자동 분해 장면(분해.1)을 만든 뒤 다시 draft exploded 를 실행하세요`, `${s.name} has no exploded scene — run asm explode in the ${s.name} tab first, then draft exploded`));
      const want = o.kv.scene || o.pos.find(p => scs.includes(p));
      if (o.kv.scene && !scs.includes(want)) fail(T(`장면 "${want}" 가 없습니다 (있는 것: ${scs.join(', ')})`, `no scene "${want}" (have: ${scs.join(', ')})`));
      const n0 = views().length, q = { c: 'explode', src: s.i, scene: want || r.active || scs[0], trails: !offf(o, 'trails'), balloons: !offf(o, 'balloons'), bom: !offf(o, 'bom') };
      if (o.kv.per) q.per = o.kv.per === 'inst' ? 'inst' : 'part'; if (o.kv.at) q.p = ptv(o.kv.at, 'at');
      const rr = await go(q); if (views().length === n0) fail(rr.msg || T('분해도를 넣지 못했습니다', 'exploded view not placed'));
      lastV = n0; V.fit = true;
      if (o.kv.scale) await scaleView(n0, o.kv.scale);
      return rr.msg + ' → ' + vlabel(n0) + (scs.length > 1 ? T(` (장면: ${scs.join(', ')})`, ` (scenes: ${scs.join(', ')})`) : '');
    }
    async function sceneView(o) {   // 있는 뷰를 분해 장면 배치로(또는 조립 상태로) 바꿈
      await ensure();
      const vi = takeView(o), w = views()[vi], r = await ask({ c: 'scenes_peek' }), scs = r.scenes || [];
      let sc = String(o.kv.scene || o.pos.shift() || '');
      if (/^(assembled|조립|조립상태|none|off)$/i.test(sc)) sc = '';
      else if (!scs.includes(sc)) fail(T(`장면을 적어 주세요 — ${scs.length ? '있는 것: ' + scs.join(', ') : '분해 장면이 없습니다 (조립 창에서 asm explode)'} · 조립 상태로 되돌리려면 assembled`, `give a scene — ${scs.length ? 'have: ' + scs.join(', ') : 'no scenes (asm explode in the Product tab)'} · or assembled`));
      return engOk(await go({ c: 'vscene', view: w.name, scene: sc, trails: !offf(o, 'trails') }), 'vscene');
    }

    const HELP = () => T(
      'draft — 도면을 글로. 순서 예: draft front Part2 → draft proj top → draft proj right → draft centerline all → draft dim overall → draft dim dia all → draft frame A3 title:하우징 → draft export dxf pdf\n' +
      '보기: list · sources · geom <뷰>(선 L#·원 C#·호 A# 번호와 뷰 좌표)\n' +
      '뷰: front [문서] [plane:xy|yz|zx | dir:front|top|right|left|back|bottom|iso] [scope:부품] [at:x,y] [scale:2:1] · iso · std [sides:top,right] [iso] [gap:30] · proj top|bottom|left|right [of:뷰] [gap:20] · section <뷰> h|v [at:뷰좌표] [side:] · detail <뷰> at:x,y|C1 r:5 [scale:2] · scale <뷰> 2:1 · move <뷰> dx,dy · delete <뷰> · hide <뷰>\n' +
      '치수: dim auto · dim <뷰> overall · dim <뷰> dia C1|all [horiz|vert] [ang:45] · dim <뷰> rad A1 · dim <뷰> L3 · dim <뷰> h|v|aligned <점> <점> (점 = L3.a L3.b L3.m C1 x,y) · dim <뷰> angle L1 L2 · [off:용지mm] [side:top|bottom|left|right] [at:시트좌표]\n' +
      '기호: centerline all|<뷰> [C1 | L4 L6] · balloon auto [<뷰>] · bom · text "글" at:x,y [h:3.5]\n' +
      '조립도·분해도 (원본 Product): assembly [Product1] [sides:top,right] [noiso] [noballoons] [nobom] · exploded [scene:분해.1] [notrails] [noballoons] [nobom] [at:x,y] [scale:1:2] — 분해 장면은 조립 창에서 asm explode 로 먼저 · scene <뷰> 분해.1|assembled\n' +
      '공차·기호 (대상 = L3·L3.a·C1·x,y): gdt <뷰> <대상> <종류> <공차> [dia] [datum:A,B] [row2:parallelism/0.02/A] · datum <뷰> <대상> A · rough <뷰> <대상> [Ra3.2] [any|no] [s2:연삭] · weld <뷰> <대상> [v] [s:a4_L50] · leader <뷰> <대상> "글" · [at:뷰좌표]\n' +
      '틀·시트·출력: frame A3 [en] [port] [title:… no:… material:… author:…] · sheet | sheet add [이름] | sheet go N · update · undo · export dxf|pdf|svg|swd … [name:] [paper:A3] [color]',
      'draft — drawings by text. Example: draft front Part2 → draft proj top → draft proj right → draft centerline all → draft dim overall → draft dim dia all → draft frame A3 title:Housing → draft export dxf pdf\n' +
      'Read: list · sources · geom <view> (L# lines, C# circles, A# arcs in view coords)\n' +
      'Views: front [doc] [plane:xy|yz|zx | dir:front|top|right|left|back|bottom|iso] [scope:part] [at:x,y] [scale:2:1] · iso · std [sides:top,right] [iso] [gap:30] · proj top|bottom|left|right [of:view] [gap:20] · section <view> h|v [at:] [side:] · detail <view> at:x,y|C1 r:5 [scale:2] · scale <view> 2:1 · move <view> dx,dy · delete <view> · hide <view>\n' +
      'Dims: dim auto · dim <view> overall · dim <view> dia C1|all [horiz|vert] [ang:45] · dim <view> rad A1 · dim <view> L3 · dim <view> h|v|aligned <pt> <pt> (pt = L3.a L3.b L3.m C1 x,y) · dim <view> angle L1 L2 · [off:paper-mm] [side:] [at:sheet]\n' +
      'Symbols: centerline all|<view> [C1 | L4 L6] · balloon auto [<view>] · bom · text "…" at:x,y [h:3.5]\n' +
      'Assembly / exploded (Product source): assembly [Product1] [sides:top,right] [noiso] [noballoons] [nobom] · exploded [scene:분해.1] [notrails] [noballoons] [nobom] [at:x,y] [scale:1:2] — make the scene first with asm explode in the Product tab · scene <view> 분해.1|assembled\n' +
      'GD&T etc. (target = L3, L3.a, C1, x,y): gdt <view> <target> <kind> <tol> [dia] [datum:A,B] [row2:parallelism/0.02/A] · datum <view> <target> A · rough <view> <target> [Ra3.2] [any|no] [s2:grind] · weld <view> <target> [v] [s:a4_L50] · leader <view> <target> "text" · [at:view xy]\n' +
      'Frame/sheet/output: frame A3 [en] [port] [title:… no:… material:… author:…] · sheet | sheet add [name] | sheet go N · update · undo · export dxf|pdf|svg|swd … [name:] [paper:A3] [color]');

    async function cmd(o) {
      const sub = String(o.pos.shift() || 'help').toLowerCase();
      switch (sub) {
        case 'help': case '도움말': return { text: HELP() };
        case 'new': case '새': await ensure(); return { text: list() };
        case 'list': case 'views': case '목록': await ensure(); return { text: list() };
        case 'sources': case '원본': await ensure(); return { text: sources() };
        case 'geom': case '형상': await ensure(); return { text: geomText(o) };
        case 'front': case '정면': return { text: await front(o) };
        case 'iso': case '등각': o.kv.dir = 'iso'; return { text: await front(o) };
        case 'std': case '3면': case 'standard': return { text: await std(o) };
        case 'assembly': case 'asm': case '조립도': return { text: await assembly(o) };
        case 'exploded': case 'explode': case '분해도': return { text: await exploded(o) };
        case 'scene': case '장면': return { text: await sceneView(o) };
        case 'proj': case 'projection': case '투영': return { text: await proj(o) };
        case 'top': case 'bottom': case 'left': case 'right': case '평면': case '윗면': case '우측': case '좌측': { await ensure(); if (o.kv.of == null && o.kv.view == null && !o.pos.some(q => findView(q) >= 0)) { const fi = views().findIndex(w => w.ax && w.kind === 0); if (fi >= 0) o.kv.view = 'V' + (fi + 1); } }   // 부모를 안 주면 정면도에서(마지막 뷰가 아니라)
          o.pos.unshift({ 평면: 'top', 윗면: 'top', 우측: 'right', 좌측: 'left' }[sub] || sub); return { text: await proj(o) };   // 12/31: draft front 처럼 draft top·right 로도 투영도(전에는 「모르는 하위 명령」)
        case 'section': case '단면': return { text: await section(o) };
        case 'detail': case '상세': return { text: await detail(o) };
        case 'scale': case '척도': { await ensure(); const vi = takeView(o); return { text: (await scaleView(vi, need1(o.kv.scale || o.pos[0], T('척도 (예 2:1)', 'scale (e.g. 2:1)')))) + ' → ' + vinfo(vi) }; }
        case 'move': case '옮기기': { await ensure(); const vi = takeView(o), w = views()[vi];
          const d = o.kv.to ? (() => { const t = ptv(o.kv.to, 'to'); return [t[0] - (w.r[0] + w.r[2]) / 2, t[1] - (w.r[1] + w.r[3]) / 2]; })() : ptv(need1(o.pos[0], 'dx,dy'), 'dx,dy');
          const q = { c: 'vmove', v: vi, d, n: D.n }; if (flag(o, 'free')) q.free = true; const r = await go(q); if (!r.changed) fail(r.msg || T('옮기지 못했습니다', 'not moved')); return { text: r.msg + ' → ' + vinfo(vi) }; }
        case 'delete': case 'del': case '지우기': { await ensure(); const vi = takeView(o), nm = views()[vi].name; engOk(await go({ c: 'vdel', v: vi, n: D.n }), 'vdel'); lastV = null; return { text: T(`${nm} 지움`, `${nm} deleted`) }; }
        case 'hide': case 'show': case '숨기기': { await ensure(); const vi = takeView(o); const r = await go({ c: 'vhide', name: views()[vi].name }); return { text: engOk(r, 'vhide') + ' → ' + vinfo(vi) }; }
        case 'dim': case '치수': await ensure(); return { text: await dim(o) };
        case 'centerline': case 'cline': case '중심선': await ensure(); return { text: await centerline(o) };
        case 'balloon': case '풍선': { await ensure(); const q = { c: 'gen_balloons' }; take(o, /^(auto|자동)$/i); const vi = takeView(o, false); if (vi >= 0) q.view = views()[vi].name; if (o.kv.per) q.per = o.kv.per; return { text: engOk(await go(q), 'balloon') }; }
        case 'bom': case '부품표': await ensure(); return { text: engOk(await go({ c: 'bom', per: o.kv.per === 'inst' ? 'inst' : 'part', cols: ['no', 'name', 'qty', 'mat', 'rem'], up: flag(o, 'up'), mats: {}, rems: {} }), 'bom') };
        case 'gdt': case 'tol': case '기하공차': await ensure(); return { text: await gdt(o) };
        case 'rough': case 'roughness': case '거칠기': await ensure(); return { text: await rough(o) };
        case 'weld': case '용접': await ensure(); return { text: await weld(o) };
        case 'datum': case '데이텀': await ensure(); return { text: await datum(o) };
        case 'leader': case '지시선': await ensure(); return { text: await leader(o) };
        case 'text': case '글': { await ensure(); const qm = /"([^"]*)"/.exec(o.raw || '');
          // 12/31: 「draft text 50,10 "글"」 처럼 자리를 앞에 주면 at: 이 없다고 멈추던 것 → 따옴표 밖 x,y 를 자리로
          if (qm) (qm[1].match(/[^\s:=]+(?=[:=])/g) || []).forEach(k => void o.kv[k.toLowerCase()]);   // 따옴표 안 「주의:」 는 값 이름이 아님
          const posAt = ((o.raw || '').replace(/"[^"]*"/g, ' ').match(/(?:^|\s)(-?[\d.]+,-?[\d.]+)(?=\s|$)/) || [])[1];
          const s = need1(qm ? qm[1] : (o.pos.filter(q => q !== posAt).join(' ') || o.kv.s), T('글', 'text')); return { text: engOk(await go({ c: 'text', p: ptv(need1(o.kv.at || posAt, 'at:x,y'), 'at'), s, h: o.kv.h != null ? numv(o.kv.h, 'h') * K() : undefined }), 'text') }; }
        case 'frame': case '틀': case '표제란': return { text: await frame(o) };
        case 'sheet': case '시트': { await ensure(); const a = (o.pos.shift() || '').toLowerCase();
          if (a === 'add' || a === '추가' || a === 'new' || a === '새') { const sh = D.sheet || {}; const r = await go({ c: 'sheet_add', paper: sh.paper || PREF.paper || 'A3', landscape: sh.landscape !== false, third: sh.third !== false, title: { title: o.pos.join(' ') || 'Drawing' } }); engOk(r, 'sheet_add'); if (o.pos.length) await go({ c: 'sheet_ren', i: D.page || 0, name: o.pos.join(' ') }); return { text: list() }; }
          if (a === 'go' || a === '열기') { const i = (+o.pos[0] || 1) - 1; await go({ c: 'sheet_go', i }); lastV = null; return { text: list() }; }
          if (a && a !== 'list' && a !== '목록') fail(T(`draft sheet ${a}: 모르는 말 — draft sheet add [이름] | go <번호> | list`, `draft sheet ${a}: unknown — draft sheet add [name] | go <n> | list`));
          return { text: list() }; }
        case 'update': case '갱신': await ensure(); return { text: engOk(await go({ c: 'update' }, 60000), 'update') };
        case 'undo': case '되돌리기': await ensure(); return { text: engOk(await go({ c: 'undo' }), 'undo') };
        case 'export': case 'save': case '저장': { await ensure(); const fm = o.pos.map(x => x.toLowerCase()).filter(x => /^(dxf|pdf|svg|swd|drawing_sw)$/.test(x)); if (!fm.length) fm.push('dxf'); const out = [];
          for (const f of fm) { const q = f === 'pdf' ? { fmt: 'pdf', paper: (o.kv.paper || (D.sheet && D.sheet.paper) || PREF.paper || 'A3').toUpperCase(), landscape: !flag(o, 'port'), color: flag(o, 'color'), tiled: false } : f === 'svg' ? { fmt: 'svg' } : f === 'dxf' ? { fmt: 'dxf', ver: o.kv.ver || '2018', text: 'text', clean: true } : { fmt: 'swd' };
            if (o.kv.name) q.name = o.kv.name; const r = await go(Object.assign({ c: 'export' }, q), 60000); out.push(r.msg); }
          return { text: out.join(' · ') + T(' (브라우저 내려받기 폴더에 저장)', ' (saved to the browser download folder)') }; }
        default: fail(T(`draft ${sub}: 모르는 하위 명령 — draft help`, `draft ${sub}: unknown — draft help`));
      }
    }
    window.SWDraft = { cmd, help: HELP, geom: i => geom(i), views };
  })();

  if (SWp) send({ c: 'hello' });
  addEventListener('sw-lang', () => { if (isDraft()) tree(); });
  if (isDraft()) { tree(); need(); }
})();
