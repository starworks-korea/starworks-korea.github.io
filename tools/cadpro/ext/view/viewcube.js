/* 뷰 큐브 (V233.163, 대표님 12/27 16:38 KST "좌표계 잡아서 돌리면 돌아가게, 정확한 아이소 뷰는 테두리 모서리 누르면 되게 — 우리 2D CAD 처럼")
   3D 화면 오른쪽 위의 초록 원 나침반을 2D CAD(Open CAD Studio 바탕) 식 뷰 큐브로 바꾼다.
   - 큐브를 끌기            = 자유 회전 (오른쪽 끌기와 같은 방향: 물체가 마우스를 따라 돎)
   - 아래 고리(XY 평면)를 끌기 = 수평 회전만 (Z 축 둘레, 고리가 마우스를 따라 돎)
   - 면 누르기 = 정면·윗면 등 6방향, 모서리 띠 = 두 면 사이 45° (12방향), 꼭짓점 = 정확한 등각도(35.264°, 8방향)
   - 면 방향일 때 둘레 ▲ 네 개 = 옆 면으로 90°, 윗면·아랫면일 때 ↺ ↻ = 화면 안에서 90° 돌림
   - 집 단추 = 기본 등각(앞·오른쪽·위 꼭짓점)
   엔진(Rust)은 고치지 않는다: 회전은 {t:'drag',buttons:1} 로 보냄 (엔진: yaw += k·(−dx)·0.0075, pitch += dy·0.0075, k = cos(pitch)<0 ? −1 : 1).
   카메라 값은 엔진이 부르는 nativeCam(yaw, pitch) 를 엿들어 앎. 그림은 bridge.js draw3d 뒤에 덧그림(bridge 는 SWCube 가 있으면 옛 나침반을 안 그림).
   글 명령: viewcube [on|off|iso|front|…|corner +x-y+z|edge +x+z] — 시험·AI 용 창구 window.SWCube */
(function () {
  'use strict';
  const cvEl = document.getElementById('cv'); if (!cvEl) return;
  const ORBIT = 0.0075, D2R = Math.PI / 180, ISO_P = Math.atan(1 / Math.SQRT2);   // 등각: 고도각 35.264°
  const L2 = (ko, en) => (window.SWLang && !SWLang.ko ? en : ko);
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  const is3d = () => !!(window.swIs3d && swIs3d());
  const send = o => { if (window.SW && SW.send) SW.send(o); else if (window.ipc) ipc.postMessage(JSON.stringify(o)); };

  let CAM = [-Math.PI / 4, 0.58];        // 엔진 yaw·pitch (라디안)
  let ON = localStorage.getItem('sw.viewcube') !== '0';
  let HOV = null;                        // {kind:'dir',h:[..]} | {kind:'ring'} | {kind:'home'} | {kind:'arrow',i} | {kind:'roll',s}
  let DRAG = null, ANIM = null, LAST = null;   // LAST = 마지막 마우스 자리(돌린 뒤 비춤 다시 계산)
  const cs = getComputedStyle(document.documentElement);

  // ── 화면 자리
  const lvOff = () => { const lv = document.getElementById('swlive'); return lv && !lv.hidden && innerWidth > 820 ? lv.offsetWidth : 0; };   // AI 작업 창(swlive.js)이 열려 있으면 그 왼쪽에
  const geo = () => { const w = ((typeof W === 'number' && W) || cvEl.clientWidth) - lvOff(), h = (typeof H === 'number' && H) || cvEl.clientHeight;
    const q = window.SWQuad && SWQuad.on && is3d() && SWQuad.rect(SWQuad.active);   // V233.164 4화면: 고른 칸의 오른쪽 위에 (그 칸의 카메라를 돌림)
    if (q) { const qr = Math.min(q.x + q.w, w); return { cx: qr - 66, cy: q.y + 70, S: 21, R: 1.8, w: qr, h }; }
    return { cx: w - 80, cy: 82, S: 25, R: 1.8, w, h }; };
  const basis = (c = CAM) => { const [y, p] = c, cp = Math.cos(p), sp = Math.sin(p), cy = Math.cos(y), sy = Math.sin(y);
    return { r: [-sy, cy, 0], u: [-sp * cy, -sp * sy, cp], d: [cp * cy, cp * sy, sp] }; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const prj = (P, B, G) => [G.cx + dot(P, B.r) * G.S, G.cy - dot(P, B.u) * G.S];

  // ── 방향 → 카메라 (yaw, pitch). 위·아래(수평 성분 0)는 지금 yaw 를 가장 가까운 90° 로 맞춤
  const yawSnap = () => { const q = Math.round((CAM[0] + Math.PI / 2) / (Math.PI / 2) - 1e-3); return wrap(q * Math.PI / 2 - Math.PI / 2); };
  const camOf = h => { const n = Math.hypot(h[0], h[1], h[2]), x = h[0] / n, y = h[1] / n, z = h[2] / n, hz = Math.hypot(x, y);
    return hz < 1e-9 ? [yawSnap(), z > 0 ? Math.PI / 2 : -Math.PI / 2] : [Math.atan2(y, x), Math.atan2(z, hz)]; };
  const AX = ['X', 'Y', 'Z'];
  const FACE = { '0,0,1': ['윗면', 'TOP'], '0,0,-1': ['아랫면', 'BOTTOM'], '0,-1,0': ['정면', 'FRONT'], '0,1,0': ['뒷면', 'BACK'], '1,0,0': ['우측면', 'RIGHT'], '-1,0,0': ['좌측면', 'LEFT'] };
  const nameOf = h => { const k = h.join(','), nz = h.filter(v => v).length;
    if (nz === 1) return L2(FACE[k][0], FACE[k][1]);
    const t = h.map((v, i) => v ? (v > 0 ? '+' : '−') + AX[i] : '').join('');
    return nz === 3 ? L2('등각 ' + t, 'Isometric ' + t) : L2('모서리 ' + t + ' (45°)', 'Edge ' + t + ' (45°)'); };

  // ── 큐브 면 고르기: 보이는 면마다 P = n + a·t1 + b·t2 를 화면에서 풀어 (a,b) 를 구함
  const EDGE = 0.6;                      // |a|,|b| 가 이보다 크면 모서리·꼭짓점 띠
  const faces = B => { const out = [];
    for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const n = [0, 0, 0]; n[i] = s; const vis = s * B.d[i]; if (vis <= 0.015) continue;
      const j = (i + 1) % 3, k = (i + 2) % 3, t1 = [0, 0, 0], t2 = [0, 0, 0]; t1[j] = 1; t2[k] = 1; out.push({ i, s, j, k, n, t1, t2, vis }); }
    return out.sort((a, b) => a.vis - b.vis); };
  const ptOn = (f, a, b) => { const P = f.n.slice(); P[f.j] += a; P[f.k] += b; return P; };
  const hitCube = (x, y, B, G) => {
    let best = null;
    for (const f of faces(B)) {
      const A = [dot(f.t1, B.r) * G.S, -dot(f.t1, B.u) * G.S], C = [dot(f.t2, B.r) * G.S, -dot(f.t2, B.u) * G.S], O = prj(f.n, B, G);
      const det = A[0] * C[1] - A[1] * C[0]; if (Math.abs(det) < 1e-6) continue;
      const px = x - O[0], py = y - O[1], a = (px * C[1] - py * C[0]) / det, b = (A[0] * py - A[1] * px) / det;
      if (Math.abs(a) <= 1.0001 && Math.abs(b) <= 1.0001 && (!best || f.vis > best.vis)) {
        const h = [0, 0, 0]; h[f.i] = f.s; h[f.j] = a > EDGE ? 1 : a < -EDGE ? -1 : 0; h[f.k] = b > EDGE ? 1 : b < -EDGE ? -1 : 0;
        best = { vis: f.vis, h };
      }
    }
    return best && best.h;
  };
  const ringPts = (B, G) => { const p = []; for (let i = 0; i <= 72; i++) { const t = i / 72 * 2 * Math.PI; p.push(prj([G.R * Math.cos(t), G.R * Math.sin(t), -1], B, G)); } return p; };
  const segD = (x, y, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1; let t = ((x - a[0]) * vx + (y - a[1]) * vy) / L; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy); };
  const atFace = () => { const B = basis(); for (let i = 0; i < 3; i++) if (Math.abs(Math.abs(B.d[i]) - 1) < 2e-4) return i; return -1; };
  const near = v => { let m = 0; for (let i = 1; i < 3; i++) if (Math.abs(v[i]) > Math.abs(v[m])) m = i; const h = [0, 0, 0]; h[m] = Math.sign(v[m]) || 1; return h; };
  const arrows = (B, G) => {                      // 면 방향일 때 ▲ 네 개: 화면 위·아래·왼·오른쪽 옆 면으로
    if (atFace() < 0) return [];
    const L = G.S * 1.26;   // 고리(1.8)보다 안쪽 — X·Y 글자와 안 겹침
    return [[0, -1, B.u], [0, 1, B.u.map(v => -v)], [-1, 0, B.r.map(v => -v)], [1, 0, B.r]].map(([sx, sy, v]) => ({ x: G.cx + sx * L, y: G.cy + sy * L, sx, sy, h: near(v) }));
  };
  const rolls = G => atFace() === 2 ? [{ x: G.cx + G.S * 1.6, y: G.cy - G.S * 1.6, s: 1 }, { x: G.cx - G.S * 1.6, y: G.cy - G.S * 1.6, s: -1 }] : [];   // 윗면·아랫면일 때 ↻ ↺
  const home = G => ({ x: G.cx - 64, y: G.cy - 62 });
  const inWidget = (x, y, G) => Math.hypot(x - G.cx, y - G.cy) < G.S * G.R * 1.0 + 16 || Math.hypot(x - home(G).x, y - home(G).y) < 11;

  const hitTest = (x, y) => {
    const G = geo(), B = basis();
    const hm = home(G); if (Math.hypot(x - hm.x, y - hm.y) < 10) return { kind: 'home' };
    for (const [i, a] of arrows(B, G).entries()) if (Math.hypot(x - a.x, y - a.y) < 8) return { kind: 'arrow', i, h: a.h };
    for (const r of rolls(G)) if (Math.hypot(x - r.x, y - r.y) < 8) return { kind: 'roll', s: r.s };
    const h = hitCube(x, y, B, G); if (h) return { kind: 'dir', h };
    const rp = ringPts(B, G); for (let i = 0; i < rp.length - 1; i++) if (segD(x, y, rp[i], rp[i + 1]) < 7) return { kind: 'ring' };
    if (Math.hypot(x - G.cx, y - G.cy) < G.S * 1.25) return { kind: 'free' };   // 큐브 둘레 빈자리도 끌면 돌림
    return null;
  };
  const same = (a, b) => a && b && a.kind === b.kind && (a.kind !== 'dir' || a.h.join() === b.h.join()) && (a.kind !== 'arrow' || a.i === b.i) && (a.kind !== 'roll' || a.s === b.s);

  // ── 그리기
  const draw = () => {
    if (!ON || !is3d() || typeof g === 'undefined') return;
    const G = geo(), B = basis();
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    // 고리 (XY 평면, 큐브 아래 높이 −1): 뒤쪽 반은 큐브 뒤, 앞쪽 반은 앞에
    const rp = ringPts(B, G), hovR = HOV && HOV.kind === 'ring', dragR = DRAG && DRAG.kind === 'ring';
    const ringPass = front => {
      g.beginPath(); let pen = false;
      for (let i = 0; i < rp.length; i++) { const t = i / 72 * 2 * Math.PI, P = [Math.cos(t), Math.sin(t), 0], f = dot(P, B.d) >= -0.02;
        if (f === front) { pen ? g.lineTo(rp[i][0], rp[i][1]) : g.moveTo(rp[i][0], rp[i][1]); pen = true; } else pen = false; }
      const big = hovR || dragR; g.strokeStyle = 'rgba(20,36,62,0.45)'; g.lineWidth = big ? 9 : 7.5; g.stroke();   // 어두운 테 + 밝은 띠: 밝은·어두운 배경 모두 보이게
      g.strokeStyle = big ? 'rgba(120,230,170,0.98)' : 'rgba(226,236,250,0.85)'; g.lineWidth = big ? 6.5 : 5; g.stroke();
      // 고리 위 X·Y 글자 (+X 빨강, +Y 초록, 반대쪽은 흐리게)
      g.font = '700 10px Ubuntu, "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      [[1, 0, 'X', '#ff6b6b'], [0, 1, 'Y', '#5fe08a'], [-1, 0, '−X', 'rgba(255,140,140,0.7)'], [0, -1, '−Y', 'rgba(130,230,160,0.7)']].forEach(([a, b, t, c]) => {
        const P = [a * G.R, b * G.R, -1], f = dot([a, b, 0], B.d) >= -0.02; if (f !== front || Math.abs(B.d[2]) < 0.25) return; const q = prj(P, B, G);   // 옆에서 볼 때(고리가 납작)는 글자 뺌
        g.fillStyle = 'rgba(20,32,52,0.85)'; g.beginPath(); g.arc(q[0], q[1], 7, 0, 7); g.fill(); g.fillStyle = c; g.fillText(t, q[0], q[1] + 0.5); });
    };
    ringPass(false);
    // 큐브 면 (뒤에서 앞으로)
    const hv = HOV && (HOV.kind === 'dir' || HOV.kind === 'arrow') ? HOV.h : null;
    for (const f of faces(B)) {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => prj(ptOn(f, a, b), B, G));
      const shade = 0.55 + 0.45 * f.vis;
      g.fillStyle = `rgba(${Math.round(196 * shade + 40)},${Math.round(208 * shade + 38)},${Math.round(226 * shade + 26)},0.93)`;
      g.strokeStyle = 'rgba(40,62,96,0.9)'; g.lineWidth = 1.2;
      g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke();
      // 띠 경계 (옅게) — 모서리·꼭짓점 누를 자리가 보이게
      g.strokeStyle = 'rgba(70,96,135,0.28)'; g.lineWidth = 0.8; g.beginPath();
      for (const e of [-EDGE, EDGE]) { let p1 = prj(ptOn(f, e, -1), B, G), p2 = prj(ptOn(f, e, 1), B, G); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]);
        p1 = prj(ptOn(f, -1, e), B, G); p2 = prj(ptOn(f, 1, e), B, G); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); }
      g.stroke();
      // 비춘 자리 (면·모서리·꼭짓점이 걸친 모든 면에)
      if (hv && hv[f.i] === f.s) {
        const rg = v => v > 0 ? [EDGE, 1] : v < 0 ? [-1, -EDGE] : [-EDGE, EDGE], ra = rg(hv[f.j]), rb = rg(hv[f.k]);
        const hq = [[ra[0], rb[0]], [ra[1], rb[0]], [ra[1], rb[1]], [ra[0], rb[1]]].map(([a, b]) => prj(ptOn(f, a, b), B, G));
        g.fillStyle = 'rgba(255,150,40,0.85)'; g.beginPath(); hq.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
      }
      // 면 이름 (면 위에 눕혀 씀: 면의 두 방향으로 변환)
      if (f.vis > 0.3) {
        const lab = L2(FACE[f.n.join(',')][0], FACE[f.n.join(',')][1]), O = prj(f.n, B, G);
        // 글 방향: 면 위에서 화면 오른쪽에 가장 가까운 축을 가로로
        const ta = [dot(f.t1, B.r), -dot(f.t1, B.u)], tb = [dot(f.t2, B.r), -dot(f.t2, B.u)];
        let ex = Math.abs(ta[0]) >= Math.abs(tb[0]) ? ta : tb, ey = ex === ta ? tb : ta;
        if (ex[0] < 0) ex = ex.map(v => -v); if (ex[0] * ey[1] - ex[1] * ey[0] < 0) ey = ey.map(v => -v);   // 거울 글자 안 되게
        g.save(); g.translate(O[0], O[1]); g.transform(ex[0], ex[1], ey[0], ey[1], 0, 0);
        g.font = `700 ${lab.length > 4 ? 7.5 : 9.5}px Ubuntu, "Malgun Gothic", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(28,44,72,0.95)';
        g.fillText(lab, 0, 0.5); g.restore();
      }
    }
    ringPass(true);
    // 둘레 ▲ (면 방향일 때)
    for (const [i, a] of arrows(B, G).entries()) {
      const on = HOV && HOV.kind === 'arrow' && HOV.i === i; g.fillStyle = on ? '#ff9628' : 'rgba(225,235,250,0.92)'; g.strokeStyle = 'rgba(30,50,80,0.8)'; g.lineWidth = 1;
      g.beginPath(); const s = 6, px = -a.sy, py = a.sx; g.moveTo(a.x + a.sx * s, a.y + a.sy * s); g.lineTo(a.x - a.sx * s * 0.4 + px * s, a.y - a.sy * s * 0.4 + py * s); g.lineTo(a.x - a.sx * s * 0.4 - px * s, a.y - a.sy * s * 0.4 - py * s); g.closePath(); g.fill(); g.stroke();
    }
    for (const r of rolls(G)) {
      const on = HOV && HOV.kind === 'roll' && HOV.s === r.s; g.strokeStyle = on ? '#ff9628' : 'rgba(225,235,250,0.95)'; g.lineWidth = 2;
      g.beginPath(); g.arc(r.x, r.y, 5.5, r.s > 0 ? -2.6 : 0.5, r.s > 0 ? 1.2 : 4.3, false); g.stroke();
      const e = r.s > 0 ? 1.2 : 4.3, ex = r.x + 5.5 * Math.cos(e), ey = r.y + 5.5 * Math.sin(e); g.fillStyle = g.strokeStyle;
      g.beginPath(); g.moveTo(ex + 3.5 * Math.cos(e + 0.6), ey + 3.5 * Math.sin(e + 0.6)); g.lineTo(ex - 3.5 * Math.cos(e - 0.6) * 0.2 + 3 * Math.cos(e + 2.2), ey + 3 * Math.sin(e + 2.2)); g.lineTo(ex + 3.5 * Math.cos(e - 1.0), ey + 3.5 * Math.sin(e - 1.0)); g.fill();
    }
    // 집 단추
    const hm = home(G), hon = HOV && HOV.kind === 'home';
    g.fillStyle = hon ? 'rgba(255,150,40,0.9)' : 'rgba(20,32,52,0.55)'; g.beginPath(); g.arc(hm.x, hm.y, 9.5, 0, 7); g.fill();
    g.strokeStyle = '#eef4ff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(hm.x - 5, hm.y); g.lineTo(hm.x, hm.y - 5); g.lineTo(hm.x + 5, hm.y);
    g.moveTo(hm.x - 3.5, hm.y - 1); g.lineTo(hm.x - 3.5, hm.y + 4.5); g.lineTo(hm.x + 3.5, hm.y + 4.5); g.lineTo(hm.x + 3.5, hm.y - 1); g.stroke();
    // 비춘 것 이름표
    const tip = HOV ? (HOV.kind === 'dir' || HOV.kind === 'arrow' ? nameOf(HOV.h) : HOV.kind === 'ring' ? L2('끌기: 수평 회전 (Z 축)', 'Drag: turn about Z') : HOV.kind === 'home' ? L2('기본 등각 (+X −Y +Z)', 'Home isometric (+X −Y +Z)') : HOV.kind === 'roll' ? L2('화면 안에서 90° 돌림', 'Roll 90°') : L2('끌기: 자유 회전', 'Drag: free orbit')) : '';
    if (tip && !DRAG) { g.font = '600 11px "Malgun Gothic", Ubuntu, sans-serif'; const tw = g.measureText(tip).width + 12, bx = Math.min(G.cx - tw / 2, G.w - tw - 4), by = G.cy + G.S * G.R + 14;
      g.fillStyle = 'rgba(20,32,52,0.86)'; g.fillRect(bx, by, tw, 18); g.fillStyle = '#fff3c4'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(tip, bx + 6, by + 9.5); }
    g.restore();
  };

  // ── 카메라 옮기기: 지금 값과의 차를 회전 끌기로 (부드럽게 0.3초)
  const pushDelta = (P, dyaw, dp) => { if (Math.abs(dyaw) < 1e-9 && Math.abs(dp) < 1e-9) return P;
    const k = Math.cos(P[1]) < 0 ? -1 : 1; send({ t: 'drag', dx: -dyaw / (k * ORBIT), dy: dp / ORBIT, buttons: 1, shift: false, ts: performance.now() });
    return [wrap(P[0] + dyaw), wrap(P[1] + dp)]; };
  const goCam = (target, ms = 320) => {
    if (ANIM) cancelAnimationFrame(ANIM.raf);
    const s = CAM.slice(), dy = wrap(target[0] - s[0]), dp = wrap(target[1] - s[1]), t0 = performance.now();
    if (ms <= 0 || (Math.abs(dy) < 1e-6 && Math.abs(dp) < 1e-6)) { pushDelta(CAM, dy, dp); fix(target); return; }
    let P = s.slice();
    const step = () => { const u = Math.min(1, (performance.now() - t0) / ms), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const want = [s[0] + dy * e, s[1] + dp * e]; P = pushDelta(P, wrap(want[0] - P[0]), wrap(want[1] - P[1]));
      if (u < 1) ANIM.raf = requestAnimationFrame(step); else { ANIM = null; fix(target); } };
    ANIM = { raf: requestAnimationFrame(step), target };
  };
  // 끝나면 엔진이 알려 준 실제 값으로 작은 오차를 지움 (몇 번까지)
  const fix = (target, n = 0) => setTimeout(() => { if (!n && LAST) { const h = hitTest(LAST[0], LAST[1]); if (!same(h, HOV)) { HOV = h; redraw(); } }
    const ey = wrap(target[0] - CAM[0]), ep = wrap(target[1] - CAM[1]);
    if ((Math.abs(ey) > 2e-6 || Math.abs(ep) > 2e-6) && n < 4) { pushDelta(CAM, ey, ep); fix(target, n + 1); } }, 60);
  const goDir = h => goCam(camOf(h));

  // ── 마우스·손가락 (window 캡처: 다른 화면 가로채기보다 먼저, 큐브 위일 때만 먹음)
  const local = e => { const r = cvEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const mine = e => ON && is3d() && e.target === cvEl;
  const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const redraw = () => { if (typeof window.draw === 'function') try { window.draw(); } catch (er) {} else if (window.draw3d) draw3d(); };
  addEventListener('pointerdown', e => {
    if (!mine(e)) return; const [x, y] = local(e), h = hitTest(x, y); if (!h) return;
    eat(e); try { cvEl.setPointerCapture(e.pointerId); } catch (er) {}
    DRAG = { id: e.pointerId, kind: h.kind === 'ring' ? 'ring' : 'cube', hit: h, x0: x, y0: y, x, y, moved: 0, btn: e.button,
      ang: Math.atan2(y - geo().cy, x - geo().cx) };
    if (ANIM) { cancelAnimationFrame(ANIM.raf); ANIM = null; }
  }, true);
  addEventListener('pointermove', e => {
    if (DRAG && e.pointerId === DRAG.id) {
      eat(e); const [x, y] = local(e), dx = x - DRAG.x, dy = y - DRAG.y; DRAG.moved += Math.abs(dx) + Math.abs(dy);
      if (DRAG.moved < 4) return;
      const G = geo();
      if (DRAG.kind === 'ring') {                     // 고리: 마우스가 도는 각도만큼 Z 축 둘레로 (고리가 손을 따라 돎)
        const a = Math.atan2(y - G.cy, x - G.cx); let da = wrap(a - DRAG.ang); DRAG.ang = a;
        const sp = Math.sin(CAM[1]);
        let dyaw = Math.abs(sp) > 0.3 ? (sp > 0 ? -1 : 1) * -da : 0;      // 화면은 y 가 아래라 atan2 각이 시계 방향
        if (Math.abs(sp) <= 0.3) dyaw = -dx * ORBIT * 1.6 * (Math.cos(CAM[1]) < 0 ? -1 : 1);   // 고리가 납작할 때(옆에서 볼 때)는 좌우 끌기로
        if (dyaw) pushDelta(CAM, dyaw, 0);
      } else send({ t: 'drag', dx, dy, buttons: 1, shift: false, ts: performance.now() });   // 큐브: 오른쪽 끌기와 같은 자유 회전
      DRAG.x = x; DRAG.y = y; return;
    }
    if (!mine(e) || e.buttons) { if (HOV && !DRAG) { HOV = null; cvEl.style.cursor = ''; redraw(); } return; }
    const [x, y] = local(e), h = hitTest(x, y); LAST = h ? [x, y] : null;
    if (!same(h, HOV)) { HOV = h; cvEl.style.cursor = h ? (h.kind === 'ring' || h.kind === 'free' ? 'grab' : 'pointer') : ''; redraw(); }
    if (h) eat(e);                                     // 큐브 위에서는 엔진 형상 비추기를 하지 않음
  }, true);
  const up = e => {
    if (!DRAG || e.pointerId !== DRAG.id) return; eat(e); const d = DRAG; DRAG = null;
    try { cvEl.releasePointerCapture(e.pointerId); } catch (er) {}
    if (e.type === 'pointerup' && d.moved < 4 && d.btn === 0) {
      const h = d.hit;
      if (h.kind === 'dir' || h.kind === 'arrow') goDir(h.h);
      else if (h.kind === 'home') goCam([-Math.PI / 4, ISO_P]);
      else if (h.kind === 'roll') goCam([wrap(CAM[0] + h.s * Math.PI / 2), CAM[1]]);   // 윗면·아랫면에서 yaw 90° = 화면 안 90° 돌림
    }
    redraw();
  };
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  cvEl.addEventListener('contextmenu', e => { if (!ON || !is3d()) return; const [x, y] = local(e); if (hitTest(x, y)) eat(e); }, true);
  cvEl.addEventListener('pointerleave', () => { if (HOV && !DRAG) { HOV = null; cvEl.style.cursor = ''; redraw(); } });

  // ── bridge 에 끼우기: 카메라 값 엿듣기 + 그림 덧그리기
  const hookCam = () => { const nc = window.nativeCam; if (!nc || nc.__cube) return false;
    const f = (y, p) => { CAM = [y, p]; return nc(y, p); }; f.__cube = true; window.nativeCam = f; return true; };
  const hookDraw = () => { const d3 = window.draw3d; if (!d3 || d3.__cube) return false;
    const f = function () { const r = d3.apply(this, arguments); try { draw(); } catch (er) {} return r; }; f.__cube = true; window.draw3d = f; return true; };
  const tryHook = () => { const a = hookCam(), b = hookDraw(); return (window.nativeCam && window.nativeCam.__cube) && (window.draw3d && window.draw3d.__cube); };
  if (!tryHook()) { let n = 0; const t = setInterval(() => { if (tryHook() || ++n > 200) clearInterval(t); }, 100); }

  { let o = -1; setInterval(() => { const n = lvOff(); if (n !== o) { o = n; if (ON && is3d()) redraw(); } }, 400); }   // 창을 여닫으면 자리 다시
  // ── 창구 (시험·AI·글 명령)
  const PRE = { iso: [1, -1, 1], front: [0, -1, 0], back: [0, 1, 0], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 0, 1], bottom: [0, 0, -1] };
  const parseDir = s => { const m = String(s || '').toLowerCase().match(/([+-]?)([xyz])/g); if (!m) return null; const h = [0, 0, 0];
    m.forEach(t => { const sg = t[0] === '-' ? -1 : 1, ax = 'xyz'.indexOf(t[t.length - 1]); h[ax] = sg; }); return h.some(v => v) ? h : null; };
  window.SWCube = {
    get on() { return ON; }, cam: () => CAM.slice(), camOf, nameOf, hitTest, geo,
    set(on) { ON = !!on; localStorage.setItem('sw.viewcube', ON ? '1' : '0'); redraw(); return ON; },
    go(h, ms) { if (typeof h === 'string') h = PRE[h] || parseDir(h); if (!h) throw new Error('dir'); goCam(camOf(h), ms); return camOf(h); },
    home(ms) { goCam([-Math.PI / 4, ISO_P], ms); },
    draw,
  };
  if (window.SW && SW.defCommand) {
    SW.defCommand('viewcube', '뷰 큐브', '[on|off] | iso|front|back|top|bottom|left|right | +x-y+z (꼭짓점·모서리·면)',
      ['오른쪽 위 뷰 큐브: 끌면 회전, 고리 끌면 수평 회전, 면·모서리·꼭짓점을 누르면 그 방향(꼭짓점 = 정확한 등각 35.264°). 글로는 viewcube +x-y+z · viewcube top · viewcube off',
       'View cube (top right): drag to orbit, drag the ring to turn about Z, click a face/edge/corner for that view (corner = true isometric 35.264°). By text: viewcube +x-y+z · viewcube top · viewcube off'],
      async o => {
        const w = String((o.pos && o.pos[0]) || '').toLowerCase();
        if (!w) return { text: L2(`뷰 큐브 ${ON ? '켜짐' : '꺼짐'} · 지금 yaw ${(CAM[0] / D2R).toFixed(3)}° pitch ${(CAM[1] / D2R).toFixed(3)}°`, `view cube ${ON ? 'on' : 'off'} · yaw ${(CAM[0] / D2R).toFixed(3)}° pitch ${(CAM[1] / D2R).toFixed(3)}°`) };
        if (w === 'on' || w === 'off') return { text: L2(`뷰 큐브 ${SWCube.set(w === 'on') ? '켬' : '끔'}`, `view cube ${w}`) };
        const h = PRE[w] || parseDir(w); if (!h) throw new Error(L2('viewcube iso|front|…|+x-y+z|on|off', 'viewcube iso|front|…|+x-y+z|on|off'));
        const c = camOf(h); goCam(c, 0); await new Promise(r => setTimeout(r, 300));
        return { text: L2(`${nameOf(h)} → yaw ${(c[0] / D2R).toFixed(3)}° pitch ${(c[1] / D2R).toFixed(3)}°`, `${nameOf(h)} → yaw ${(c[0] / D2R).toFixed(3)}° pitch ${(c[1] / D2R).toFixed(3)}°`) };
      });
  }
})();
