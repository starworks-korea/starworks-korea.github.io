/* femharm.js — 하모닉(주파수) 응답: 모드 중첩법  (스타 CAD 크래프트 진동 해석, 140번 기획서)
   고유 진동 결과(질량 정규화 모드 φ_k, 진동수 f_k)와 모드 힘 P_k = φ_kᵀF 만 있으면 어느 절점이든 바로 응답을 계산한다.
   u(x,Ω) = Σ_k φ_k(x) · P_k / (ω_k² − Ω² + i·2ζ_k ω_k Ω)          [Clough & Penzien 1993 식 12-17·3-20, Chopra 2012 식 12.9·3.2.3]
   바닥 가속 a(방향 r): P_k = −Γ_k·a, Γ_k = φ_kᵀ M r (상대 변위)        [Chopra 2012 식 13.1.5·13.2.3]
   ANSYS Mechanical 의 Harmonic Response(Mode Superposition)·Frequency Response 결과와 같은 방식. 화면·node 어디서나 쓰는 순수 함수. */
(function (G) {
  'use strict';
  // CalculiX 모양 .frd (모드마다 DISP 블록) → { ids:[절점 번호], at:Map(번호→자리), freq:[Hz], U:[Float64Array(n*3)] }
  function parseModes(frd) {
    const L = String(frd).split('\n'), ids = [], at = new Map(), freq = [], U = []; let cur = null, first = true, k = 0, f = 0;
    for (let i = 0; i < L.length; i++) { const s = L[i];
      if (s.startsWith('  100C')) { f = parseFloat(s.slice(12, 24)); continue; }
      if (s.startsWith(' -4  DISP')) { cur = []; k = 0; continue; }
      if (cur && s.startsWith(' -1')) { const id = +s.slice(3, 13), a = +s.slice(13, 25), b = +s.slice(25, 37), c = +s.slice(37, 49);
        if (first) { at.set(id, ids.length); ids.push(id); } cur.push(a, b, c); k++; continue; }
      if (cur && s.startsWith(' -3')) { freq.push(f); U.push(Float64Array.from(cur)); cur = null; first = false; } }
    return { ids, at, freq, U };
  }
  // 모드 힘: 힘 가진(pmod·scale) + 바닥 가속(−Γ·a)
  function modalForce(H) { const n = H.freq.length, P = new Float64Array(n), sc = H.scale == null ? 1 : +H.scale;
    for (let k = 0; k < n; k++) { let p = (H.pmod && H.pmod[k] || 0) * sc; if (H.base && H.gamma && H.gamma[k]) { const b = H.base; p -= (H.gamma[k][0] * (b[0] || 0) + H.gamma[k][1] * (b[1] || 0) + H.gamma[k][2] * (b[2] || 0)); } P[k] = p; }
    return P; }
  const zetaOf = (H, k) => Array.isArray(H.zeta) ? +(H.zeta[k] != null ? H.zeta[k] : H.zeta[H.zeta.length - 1]) || 0 : +H.zeta || 0;
  // 모드 좌표 q_k(Ω) (복소수) — re[], im[]
  function modalCoord(H, P, fHz, re, im) { const Om = 2 * Math.PI * fHz, O2 = Om * Om;
    for (let k = 0; k < H.freq.length; k++) { const w = 2 * Math.PI * Math.max(0, H.freq[k]), a = w * w - O2, b = 2 * zetaOf(H, k) * w * Om, d = a * a + b * b;
      if (d < 1e-300) { re[k] = 0; im[k] = 0; } else { re[k] = P[k] * a / d; im[k] = -P[k] * b / d; } } }
  // 주파수 목록: f1~f2 를 np 등분 + 범위 안 고유 진동수와 그 둘레(반치폭) 점을 끼워 봉우리를 놓치지 않게 (ANSYS "Cluster Results" 와 같은 뜻)
  function freqList(H, f1, f2, np, cluster) { np = Math.max(2, Math.min(5000, Math.round(np || 200))); const out = [];
    for (let i = 0; i < np; i++) out.push(f1 + (f2 - f1) * i / (np - 1));
    if (cluster !== false) H.freq.forEach((fn, k) => { if (!(fn > 0)) return; const z = Math.max(zetaOf(H, k), 1e-3); [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3].forEach(m => { const f = fn * (1 + m * z); if (f > f1 && f < f2) out.push(f); }); });
    return Array.from(new Set(out.filter(f => f > 0))).sort((a, b) => a - b); }
  // 절점 하나의 응답 곡선. kind = 'u' 변위 | 'v' 속도 | 'a' 가속도. 돌려줌: f[], amp{x,y,z,mag}[], ph{x,y,z}[](도)
  function frf(H, M, node, fs, kind) { const i = M.at.get(+node); if (i == null) return null; const n = H.freq.length, P = modalForce(H), re = new Float64Array(n), im = new Float64Array(n);
    const R = { f: fs, x: [], y: [], z: [], mag: [], px: [], py: [], pz: [] };
    for (const f of fs) { modalCoord(H, P, f, re, im); const Om = 2 * Math.PI * f, s = kind === 'v' ? Om : kind === 'a' ? Om * Om : 1; const c = [0, 0, 0], d = [0, 0, 0];
      for (let k = 0; k < n; k++) { const u = M.U[k]; for (let a = 0; a < 3; a++) { c[a] += u[i * 3 + a] * re[k]; d[a] += u[i * 3 + a] * im[k]; } }
      const A = [0, 1, 2].map(a => Math.hypot(c[a], d[a]) * s), ph = [0, 1, 2].map(a => { let p = Math.atan2(d[a], c[a]) * 180 / Math.PI + (kind === 'v' ? 90 : kind === 'a' ? 180 : 0); if (p > 180) p -= 360; return p; });
      R.x.push(A[0]); R.y.push(A[1]); R.z.push(A[2]); R.mag.push(Math.hypot(A[0], A[1], A[2])); R.px.push(ph[0]); R.py.push(ph[1]); R.pz.push(ph[2]); }
    return R; }
  // 한 주파수에서 모든 절점의 변형 모양(진폭이 가장 큰 순간의 실제 모양 = 위상을 돌린 실수부)과 진폭. 돌려줌 { re:Float64Array(n*3), amp:Float64Array(n*3) }
  function shape(H, M, f) { const n = H.freq.length, P = modalForce(H), re = new Float64Array(n), im = new Float64Array(n); modalCoord(H, P, f, re, im);
    const N = M.ids.length * 3, a = new Float64Array(N), b = new Float64Array(N); for (let k = 0; k < n; k++) { const u = M.U[k], r = re[k], m = im[k]; if (!r && !m) continue; for (let j = 0; j < N; j++) { a[j] += u[j] * r; b[j] += u[j] * m; } }
    let jm = 0, big = 0; const amp = new Float64Array(N); for (let j = 0; j < N; j++) { amp[j] = Math.hypot(a[j], b[j]); if (amp[j] > big) { big = amp[j]; jm = j; } }
    const th = Math.atan2(b[jm], a[jm]), ct = Math.cos(th), st = Math.sin(th), out = new Float64Array(N); for (let j = 0; j < N; j++) out[j] = a[j] * ct + b[j] * st;
    return { re: out, amp, max: big, node: M.ids[(jm / 3) | 0] }; }
  // 봉우리(공진) 찾기: 곡선의 극대점 [{f, amp}] 큰 순
  function peaks(f, y) { const o = []; for (let i = 1; i < y.length - 1; i++) if (y[i] > y[i - 1] && y[i] >= y[i + 1]) o.push({ f: f[i], amp: y[i] }); if (!o.length && y.length) { let m = 0; y.forEach((v, i) => { if (v > y[m]) m = i; }); o.push({ f: f[m], amp: y[m] }); } return o.sort((a, b) => b.amp - a.amp); }
  const api = { parseModes, modalForce, freqList, frf, shape, peaks };
  G.SWHarm = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
