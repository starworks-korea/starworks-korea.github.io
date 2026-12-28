/* 한 화면 보기 · 4화면 보기 (V233.164, 대표님 12/28 10:44 KST
   "등각뷰·정면도·측면도·상면도 4개가 한꺼번에 보이는 기능, 한 화면 보기 4화면 보기, 각 화면마다 돌릴 수 있도록 — 정면 방향이 다를 수 있으니까. 아이콘 2개, 아래 뷰어 방식으로")
   - 아래 표준 막대 view_single(한 화면)·view_quad(4화면) 단추, 글 명령 quad [on|off|1..4|tl|tr|bl|br].
   - 엔진(link.rs quad, wasm render)이 칸마다 카메라를 바꿔 그림. 칸 배치 = 3각법: 왼쪽 위 상면 · 오른쪽 위 등각 · 왼쪽 아래 정면 · 오른쪽 아래 우측면.
   - 칸을 누르면(왼쪽·오른쪽·휠 어느 것이든) 그 칸이 "고른 칸"(파란 테두리): 끌기 회전·찍기·뷰 큐브·보기 방향 단추가 그 칸에만 듦.
     돌림(방향)은 칸마다 따로, 확대·이동·전체 맞춤은 네 칸이 함께(같은 축척 — 도면처럼 줄이 맞음).
   - 이 파일이 하는 일: 칸 자리·이름·테두리 덧그림, 찍기 자리(pick)를 고른 칸 안 자리로 바꿈, 다른 칸 위 비추기는 버림, 모서리 덧그림 좌표를 고른 칸으로 옮김.
   규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const cvEl = document.getElementById('cv'); if (!cvEl || !window.ipc) return;
  const L2 = (ko, en) => (window.SWLang && !SWLang.ko ? en : ko);
  const is3d = () => !!(window.swIs3d && swIs3d());
  let Q = { on: false }, ACTIVE = 1;
  // 엔진 통로: engine.js 가 일꾼(Worker)을 켜면 postMessage 를 새로 넣으므로 속성으로 감싸 그 뒤에도 끼어 있게 함
  let inner = window.ipc.postMessage;
  const post = s => inner.call(window.ipc, s);
  const sendRaw = o => post(JSON.stringify(o));

  // ── 칸 자리 (CSS 픽셀). 엔진은 기기 픽셀로 보냄
  const sc = () => { const w = cvEl.clientWidth || 1; return Q.W ? w / Q.W : 1; };
  const rect = k => { const r = Q.rects && Q.rects[k]; if (!r) return null; const s = sc(); return { x: r[0] * s, y: r[1] * s, w: r[2] * s, h: r[3] * s }; };
  const cellAt = (x, y) => { if (!Q.on) return -1; for (let k = 0; k < 4; k++) { const r = rect(k); if (r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return k; } return -1; };
  const live = () => Q.on && is3d();

  // ── 칸 이름: 방향이 이름 있는 방향과 같으면 그 이름, 아니면 "자유 보기"
  const D = Math.PI / 180;
  const NAMED = [[-90, 87.95, '상면', 'Top'], [-90, -87.95, '하면', 'Bottom'], [-45, 33.23, '등각', 'Isometric'], [-45, 35.264, '등각', 'Isometric'], [-90, 0, '정면', 'Front'], [90, 0, '배면', 'Back'], [0, 0, '우측면', 'Right'], [180, 0, '좌측면', 'Left']];
  const near = (a, b) => { let d = (a - b) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return Math.abs(d) < 0.6; };
  const nameOf = c => { const y = c[0] / D, p = c[1] / D;
    for (const n of NAMED) if (near(p, n[1]) && (Math.abs(n[1]) > 85 || near(y, n[0]))) return L2(n[2], n[3]);
    return L2('자유 보기', 'Free view'); };

  // ── 덧그림 (bridge draw3d 뒤)
  const draw = () => {
    if (!live() || typeof g === 'undefined') return;
    g.save();
    const r0 = rect(0), r3 = rect(3); if (!r0 || !r3) { g.restore(); return; }
    g.fillStyle = '#8a9bb5';                                  // 칸 사이 틈
    g.fillRect(r0.x + r0.w, 0, r3.x - r0.x - r0.w, (typeof H === 'number' && H) || cvEl.clientHeight);
    g.fillRect(0, r0.y + r0.h, (typeof W === 'number' && W) || cvEl.clientWidth, r3.y - r0.y - r0.h);
    for (let k = 0; k < 4; k++) {
      const r = rect(k), on = k === ACTIVE, c = Q.cams && Q.cams[k]; if (!r) continue;
      if (on) { g.strokeStyle = '#2563eb'; g.lineWidth = 2; g.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); }
      const lab = (c ? nameOf(c) : '') + (on ? L2('  · 고른 칸', '  · active') : '');
      g.font = '600 12px "Malgun Gothic", Ubuntu, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
      const tw = g.measureText(lab).width + 14;
      const lx = r.x + Math.max(8, (r.w - tw) / 2);           // 칸 위 가운데 (왼쪽 위는 트리 자리)
      g.fillStyle = on ? 'rgba(37,99,235,0.92)' : 'rgba(20,32,52,0.62)'; g.fillRect(lx, r.y + 8, tw, 20);
      g.fillStyle = '#ffffff'; g.fillText(lab, lx + 7, r.y + 18.5);
    }
    g.restore();
  };

  // ── 칸 고르기
  const activate = k => { if (!Q.on || k < 0 || k > 3 || k === ACTIVE) return false; ACTIVE = k; sendRaw({ t: 'quad', active: k }); redraw(); return true; };
  const redraw = () => { if (window.draw3d) try { window.draw3d(); } catch (e) {} };
  const local = e => { const r = cvEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cvEl.addEventListener('pointerdown', e => { if (!live()) return; const [x, y] = local(e); activate(cellAt(x, y)); }, true);
  cvEl.addEventListener('wheel', e => { if (!live()) return; const [x, y] = local(e); activate(cellAt(x, y)); }, { capture: true, passive: true });

  // ── 화면 → 엔진 통로에 끼우기: 찍기 자리를 고른 칸 안 자리로
  const wrapped = s => {
    if (live() && typeof s === 'string' && s.indexOf('"t":"pick"') > 0) {
      try {
        const o = JSON.parse(s);
        if (o.t === 'pick') {
          const k = cellAt(o.x, o.y);
          if (k < 0) return;                                  // 칸 사이 틈
          if (k !== ACTIVE) { if (!o.click) return; activate(k); }
          const r = rect(k); o.x -= r.x; o.y -= r.y; o.w = r.w; o.h = r.h; s = JSON.stringify(o);
        }
      } catch (e) {}
    }
    return post(s);
  };
  try { Object.defineProperty(window.ipc, 'postMessage', { configurable: true, get: () => wrapped, set: f => { inner = f; } }); } catch (e) { window.ipc.postMessage = wrapped; }

  // ── 엔진 → 화면
  const mapEdges = e => {
    if (!e || !Q.on) return e;
    const r = Q.rects && Q.rects[ACTIVE]; if (!r || !Q.W || !Q.H) return e;
    const fx = v => (r[0] + v * r[2]) / Q.W, fy = v => (r[1] + v * r[3]) / Q.H;
    const seg = a => (a || []).map(s => [fx(s[0]), fy(s[1]), fx(s[2]), fy(s[3])]);
    return Object.assign({}, e, { sel: seg(e.sel), hov: seg(e.hov), selPts: (e.selPts || []).map(p => [fx(p[0]), fy(p[1])]), hovPt: e.hovPt ? [fx(e.hovPt[0]), fy(e.hovPt[1]), e.hovPt[2]] : e.hovPt });
  };
  window.nativeQuad = q => {
    const was = Q.on; Q = q || { on: false }; if (Q.on) ACTIVE = Q.active | 0;
    if (was !== Q.on && window.bars) try { bars(); } catch (e) {}
    redraw();
  };
  const hook = () => {
    const ne = window.nativeEdges, d3 = window.draw3d; let ok = true;
    if (ne && !ne.__quad) { const f = e => ne(live() ? mapEdges(e) : e); f.__quad = true; window.nativeEdges = f; } else if (!ne) ok = false;
    if (d3 && !d3.__quad) { const f = function () { const r = d3.apply(this, arguments); try { draw(); } catch (er) {} return r; }; f.__quad = true; for (const k in d3) f[k] = d3[k]; window.draw3d = f; } else if (!d3) ok = false;
    return ok;
  };
  if (!hook()) { let n = 0; const t = setInterval(() => { if (hook() || ++n > 200) clearInterval(t); }, 100); }

  // ── 창구 (단추·글 명령·뷰 큐브·시험)
  // PC 설치판(네이티브 wgpu 뷰, main.rs)은 4칸으로 그리지 않음 → 브라우저판(SWWEB)에서만 켬
  const set = on => { if (on && !window.SWWEB) { say(L2('4화면 보기는 브라우저판(홈페이지)에서 됩니다', 'Four views need the browser version')); return false; } sendRaw({ t: 'quad', on: !!on }); return !!on; };
  window.SWQuad = {
    get on() { return !!Q.on; }, get active() { return ACTIVE; }, state: () => JSON.parse(JSON.stringify(Q)),
    rect, cellAt, nameOf, set, activate,
  };
  if (typeof ACT === 'object') {
    ACT.view_single = () => { set(false); say(L2('한 화면 보기', 'Single View')); };
    ACT.view_quad = () => { if (!is3d()) return say(L2('4화면 보기는 3D 화면에서 씁니다', 'Four views work in 3D')); set(true); say(L2('4화면 보기 — 칸을 누르고 끌면 그 칸만 돕니다', 'Four Views — click a view, then drag to turn only that view')); };
  }
  if (window.SW && SW.defCommand) {
    const CELL = { tl: 0, tr: 1, bl: 2, br: 3, top: 0, iso: 1, front: 2, right: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
    SW.defCommand('quad', '4화면', '[on|off] | tl|tr|bl|br (1~4) 칸 고르기',
      ['4화면 보기(왼쪽 위 상면·오른쪽 위 등각·왼쪽 아래 정면·오른쪽 아래 우측면). 칸마다 따로 돌림, 확대·이동은 함께. quad on · quad off · quad bl(정면 칸 고르기) — 고른 칸에 view·orbit·viewcube 가 듦',
       'Four views (top-left Top, top-right Iso, bottom-left Front, bottom-right Right). Each view turns on its own; zoom/pan are shared. quad on · quad off · quad bl (pick the Front cell) — view/orbit/viewcube then act on the picked cell'],
      async o => {
        const w = String((o.pos && o.pos[0]) || '').toLowerCase();
        const wait = () => new Promise(r => setTimeout(r, 250));
        const txt = () => Q.on ? L2(`4화면 켜짐 · 고른 칸 ${ACTIVE + 1}(${['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래'][ACTIVE]}) · 칸: ` + (Q.cams || []).map((c, i) => `${i + 1}=${nameOf(c)}`).join(' '),
          `four views on · active cell ${ACTIVE + 1} · cells: ` + (Q.cams || []).map((c, i) => `${i + 1}=${nameOf(c)}`).join(' ')) : L2('한 화면 보기', 'single view');
        if (!w) return { text: txt() };
        if (w === 'on' || w === 'off') { set(w === 'on'); await wait(); return { text: txt() }; }
        if (w in CELL) { if (!Q.on) { set(true); await wait(); } activate(CELL[w]); await wait(); return { text: txt() }; }
        throw new Error('quad on|off|tl|tr|bl|br');
      });
  }
})();
