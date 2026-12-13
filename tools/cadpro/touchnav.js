/* 휴대폰·패드 터치 조작 (대표님 12/10)
   - 두 손가락: 벌리고 오므리기 = 확대·축소, 같이 끌기 = 이동, 비틀기 = 회전(3D)
   - 한 손가락: 지금 규칙 그대로 (3D 끌기 = 회전, 톡 = 고르기 / 스케치·도면 = 그리기·고르기)
   - 화면 아래 단추 세 개 [확대][회전][이동]
       · 단추를 누른 채 끌면 바로 그 동작 (확대는 위로 끌면 커짐)
       · 단추를 톡 누르면 그 방식이 켜져, 한 손가락 끌기가 그 동작이 됨 (회전 = 처음 상태)
   - 마우스·PC 동작은 건드리지 않음 (터치·펜만 가로챔)
   - 엔진·작업대 파일은 고치지 않고, 각 화면이 이미 받는 신호(가운데 단추 끌기 = 이동, 오른쪽 단추 끌기 = 회전, 휠 = 확대)를 만들어 그 캔버스에 넣는다
     → 3D(엔진·Worker 포함)·스케치·도면·3D Scan(어셈블리 안)·로봇 화면 모두 같은 길 */
(() => {
  'use strict';
  const view = document.getElementById('view'); if (!view) return;
  const L2 = (ko, en) => (window.SWLang && !SWLang.ko ? en : ko);
  const SYN = 77777;                                   // 만든 신호의 포인터 번호
  const isT = e => e.pointerType === 'touch' || e.pointerType === 'pen';
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  let self = false;                                    // 우리가 넣는 신호는 다시 가로채지 않음

  // ── 대상 캔버스: 손가락이 닿은 캔버스, 없으면 화면 가운데 맨 위 캔버스
  const canvasOf = t => { const c = t && t.closest && t.closest('canvas'); return c && view.contains(c) ? c : null; };
  const centerXY = () => { const r = view.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const topCanvas = () => { const [x, y] = centerXY(); for (const el of document.elementsFromPoint(x, y)) if (el.tagName === 'CANVAS' && view.contains(el)) return el; return document.getElementById('cv'); };
  const isMainCv = c => c && c.id === 'cv';
  const draftNative = c => { try { return isMainCv(c) && WB[S.wb] && WB[S.wb].mode === 'draft' && !(window.SWSketchHost && SWSketchHost.on && SWSketchHost.on()); } catch (e) { return false; } };
  const is3dCv = c => !isMainCv(c) || !!(window.swIs3d && swIs3d());   // 로봇 three 캔버스는 늘 3D
  const STEP = c => Math.log(is3dCv(c) ? 1.1 : 1.15); // 휠 한 칸의 배율 (엔진·로봇 1.1, 스케치·도면 1.15)

  // ── 신호 만들기 (화면들이 setPointerCapture 를 부르므로 그동안만 빈 함수로)
  const fire = (cv, type, x, y, button, buttons, id, ptype) => {
    const own1 = Object.prototype.hasOwnProperty.call(cv, 'setPointerCapture'), own2 = Object.prototype.hasOwnProperty.call(cv, 'releasePointerCapture');
    const s1 = cv.setPointerCapture, s2 = cv.releasePointerCapture;
    cv.setPointerCapture = () => {}; cv.releasePointerCapture = () => {}; self = true;
    try { cv.dispatchEvent(new PointerEvent(type, { pointerId: id || SYN, pointerType: ptype || 'mouse', isPrimary: true, button, buttons, clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true })); }
    catch (e) {}
    finally { self = false; if (own1) cv.setPointerCapture = s1; else delete cv.setPointerCapture; if (own2) cv.releasePointerCapture = s2; else delete cv.releasePointerCapture; }
  };
  const wheel = (cv, x, y, zoomIn) => { self = true; try { cv.dispatchEvent(new WheelEvent('wheel', { deltaY: zoomIn ? -100 : 100, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })); } finally { self = false; } };
  const cancelNative = (cv, id, x, y) => fire(cv, 'pointercancel', x, y, -1, 0, id, 'touch');   // 첫 손가락으로 시작한 끌기(회전·상자 고르기)를 멈춤

  // 끌기 한 묶음: kind = 'pan'(가운데 단추) | 'rot'(오른쪽 단추)
  // 엔진 3D 의 이동은 화면 픽셀(배율 곱한 값)로 나누므로, 손가락을 따라가게 배율을 곱해 넣는다 (휴대폰 배율 2~3)
  const panK = (cv, kind) => kind === 'pan' && isMainCv(cv) && window.swIs3d && swIs3d() ? Math.max(1, devicePixelRatio || 1) : 1;
  const drag = (cv, kind, x, y) => {
    const b = kind === 'pan' ? 1 : 2, bs = kind === 'pan' ? 4 : 2, k = panK(cv, kind); let px = x, py = y, total = 0;
    fire(cv, 'pointerdown', x, y, b, bs);
    return {
      by(dx, dy) { if (!dx && !dy) return;
        if (!total) { total = 1; fire(cv, 'pointermove', px + 4, py, -1, bs); }   // 손 떨림 문턱(4px)을 먼저 넘겨 둠 — 3D 는 이 4px 를 버리고, 2D·로봇은 다음 움직임에서 되돌아옴
        px += dx * k; py += dy * k; fire(cv, 'pointermove', px, py, -1, bs); },
      end() { fire(cv, 'pointerup', px, py, 1, 0); }   // 가운데 단추로 뗌 → 오른쪽 메뉴·고르기가 뜨지 않음
    };
  };
  // 확대 누적: 로그 배율이 한 칸을 넘을 때마다 휠 한 번
  const zoomer = (cv) => { let acc = 0; const st = STEP(cv); return (lnk, x, y) => { acc += lnk; while (acc > st) { acc -= st; wheel(cv, x, y, true); } while (acc < -st) { acc += st; wheel(cv, x, y, false); } }; };
  const ROT_PX = 1 / 0.0075;                           // 엔진 회전 1px = 0.0075 rad → 비틀기 각도를 같은 각도로

  // ── 단추 막대
  const css = document.createElement('style');
  css.textContent = `#tnav{position:absolute;left:50%;bottom:30px;transform:translateX(-50%);z-index:6;display:none;gap:8px;padding:5px;border-radius:12px;background:rgba(15,23,42,.62);touch-action:none;user-select:none;-webkit-user-select:none}
#tnav.on{display:flex}#tnav button{width:58px;height:50px;border:1px solid rgba(255,255,255,.35);border-radius:9px;background:rgba(30,41,59,.85);color:#f8fafc;font:600 11px/1.1 var(--ui,sans-serif);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:0;touch-action:none;cursor:pointer}
#tnav button svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#tnav button.sel{background:#f97316;border-color:#fdba74}#tnav button.act{background:#ea580c}#tnav button.dis{opacity:.35}
@media (max-width:420px){#tnav{bottom:26px;gap:6px}#tnav button{width:52px;height:46px}}`;
  document.head.append(css);

  // ── 작은 화면(휴대폰) 대화상자 (대표님 12/13): 세로로 긴 창(정밀도 등)은 맨 아래 OK·Cancel·Close 를 누르기 어려움
  //    → 폭 760px 이하이거나 높이 600px 이하면 모든 대화상자(.dlg)의 단추 줄(.bt)을 머리줄 바로 아래로 올리고, 내용만 넘겨 보게 한다.
  //    단추·× 는 손가락 크기로. PC 큰 화면은 그대로(아래 단추).
  const dcss = document.createElement('style');
  dcss.textContent = `@media (max-width:760px),(max-height:600px){
.dlg{max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px)}
.dlg>*{order:3}.dlg>.dt{order:0}.dlg>.tabs{order:2}
.dlg>.bt{order:1;border-top:0;border-bottom:2px solid var(--navy);background:var(--chrome-2,#eef2f7);padding:6px 8px;gap:6px}
.dlg>.bt button{min-height:38px;min-width:64px;padding:4px 12px;font-weight:600}
.dlg>.dt{padding:4px 4px 4px 10px}.dlg>.dt button{width:38px;height:32px;font-size:20px}
}`;
  document.head.append(dcss);
  // 휴대폰에서는 메뉴 줄이 화면보다 넓어 innerWidth·innerHeight 가 실제 보이는 크기보다 커짐(390×844 화면에서 433×938)
  // → win() 이 innerWidth·innerHeight 로 자리를 잡으면 창 오른쪽·아래가 화면 밖으로 나감. 보이는 크기(visualViewport)로 다시 맞춘다.
  const small = () => matchMedia('(max-width:760px),(max-height:600px)').matches;
  const fitDlg = d => {
    if (!d.isConnected || !small()) return;
    const vv = window.visualViewport, vw = vv ? vv.width : document.documentElement.clientWidth, vh = vv ? vv.height : innerHeight;
    const ox = vv ? vv.offsetLeft : 0, oy = vv ? vv.offsetTop : 0;
    d.style.maxWidth = Math.max(200, vw - 8) + 'px'; d.style.maxHeight = Math.max(160, vh - 12) + 'px';
    const r = d.getBoundingClientRect();
    if (r.right > ox + vw - 4 || r.left < ox) d.style.left = Math.max(ox + 4, ox + vw - r.width - 4) + 'px';
    if (r.bottom > oy + vh - 4 || r.top < oy) d.style.top = Math.max(oy + 6, oy + vh - r.height - 6) + 'px';
  };
  const layer = document.getElementById('layer');
  if (layer) new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('dlg')) { requestAnimationFrame(() => requestAnimationFrame(() => fitDlg(n))); setTimeout(() => fitDlg(n), 250); } }).observe(layer, { childList: true });
  if (window.visualViewport) visualViewport.addEventListener('resize', () => { const d = document.querySelector('.dlg'); if (d) fitDlg(d); });
  const IC = {
    zoom: '<svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6M7 10h6M10 7v6"/></svg>',
    rotate: '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>',
    pan: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg>'
  };
  const NAME = { zoom: ['확대', 'Zoom'], rotate: ['회전', 'Rotate'], pan: ['이동', 'Pan'] };
  const TIP = { zoom: ['누른 채 위로 끌면 확대, 아래로 끌면 축소 · 톡 누르면 한 손가락 끌기가 확대', 'Hold and drag up to zoom in, down to zoom out · Tap: one-finger drag zooms'],
    rotate: ['누른 채 끌면 회전 · 톡 누르면 한 손가락 끌기가 회전(처음 상태)', 'Hold and drag to rotate · Tap: one-finger drag rotates (default)'],
    pan: ['누른 채 끌면 이동 · 톡 누르면 한 손가락 끌기가 이동', 'Hold and drag to pan · Tap: one-finger drag pans'] };
  const bar = document.createElement('div'); bar.id = 'tnav';
  const B = {};
  ['zoom', 'rotate', 'pan'].forEach(m => { const b = document.createElement('button'); b.type = 'button'; b.dataset.m = m; b.dataset.en = NAME[m][1]; b.innerHTML = IC[m] + '<span></span>'; bar.append(b); B[m] = b; });
  view.append(bar);
  let MODE = 'rotate';                                 // 한 손가락 끌기의 뜻
  const label = () => { for (const m in B) { B[m].querySelector('span').textContent = L2(NAME[m][0], NAME[m][1]); B[m].title = L2(TIP[m][0], TIP[m][1]); } };
  const can3d = () => is3dCv(topCanvas());
  const paint = () => { const r = can3d(); for (const m in B) B[m].classList.toggle('sel', m === MODE && (m !== 'rotate' || r)); B.rotate.classList.toggle('dis', !r); };   // 2D 에서는 회전 단추를 흐리게(켜짐 표시 없음)
  const say = t => { try { const m = document.getElementById('msg'); if (m) m.textContent = t; } catch (e) {} };
  label(); paint();
  let shown = false;
  const show = on => { shown = on; bar.classList.toggle('on', on); if (on) { label(); paint(); } };
  const pref = () => { try { return localStorage.getItem('swcad.touchnav'); } catch (e) { return null; } };
  const coarse = () => { try { return matchMedia('(any-pointer: coarse)').matches; } catch (e) { return false; } };
  if (pref() === '1' || (pref() !== '0' && coarse())) show(true);
  setInterval(() => { if (shown) { label(); paint(); } }, 1500);   // 한영 전환·작업대 바뀜 따라가기

  // 단추: 누른 채 끌기 = 바로 동작, 톡 = 방식 바꾸기
  const barDown = e => {
    const b = e.target.closest('button'); stop(e); if (!b) return;
    const m = b.dataset.m, cv = topCanvas(); if (m === 'rotate' && !is3dCv(cv)) { say(L2('이 화면(2D)에서는 회전이 없습니다 — 확대·이동만', 'No rotation in this 2D view — zoom and pan only')); return; }
    try { b.setPointerCapture(e.pointerId); } catch (x) {}
    const [cx, cy] = centerXY(), H = { id: e.pointerId, m, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: 0, cv, d: null, z: zoomer(cv), cx, cy };
    b.classList.add('act'); bar._h = H;
  };
  const barMove = e => {
    const H = bar._h; if (!H || e.pointerId !== H.id) return false; stop(e);
    const dx = e.clientX - H.x, dy = e.clientY - H.y; H.x = e.clientX; H.y = e.clientY; H.moved = Math.max(H.moved, Math.hypot(e.clientX - H.sx, e.clientY - H.sy));
    if (H.moved < 6) return true;
    if (H.m === 'zoom') H.z(-dy * 0.01, H.cx, H.cy);
    else { if (!H.d) H.d = drag(H.cv, H.m === 'pan' ? 'pan' : 'rot', H.cx, H.cy); H.d.by(dx * 1.5, dy * 1.5); }
    return true;
  };
  const barUp = e => {
    const H = bar._h; if (!H || e.pointerId !== H.id) return false; stop(e); bar._h = null; B[H.m].classList.remove('act');
    if (H.d) H.d.end();
    if (H.moved < 6 && e.type === 'pointerup') { MODE = H.m; paint(); say(L2({ zoom: '한 손가락 끌기 = 확대(위로 끌면 커짐). 회전 단추를 누르면 처음대로', pan: '한 손가락 끌기 = 이동. 회전 단추를 누르면 처음대로', rotate: '한 손가락 끌기 = 회전, 톡 = 고르기 (처음 상태)' }[H.m],
      { zoom: 'One-finger drag = zoom (up = in). Tap Rotate to go back', pan: 'One-finger drag = pan. Tap Rotate to go back', rotate: 'One-finger drag = rotate, tap = select (default)' }[H.m])); }
    return true;
  };
  bar.addEventListener('contextmenu', e => e.preventDefault());

  // ── 뷰 위의 손가락 (window 캡처 단계 = 다른 화면들보다 먼저)
  const T = new Map();                                 // 닿아 있는 손가락
  let G = null;                                        // 두 손가락 몸짓
  let F = null;                                        // 한 손가락 (확대·이동 방식일 때 가로채기)
  const two = () => { const a = [...T.values()]; return { a, mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2, d: Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y), ang: Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x) }; };
  const endG = () => { if (G && G.pan) G.pan.end(); if (G && G.rot) G.rot.end(); };

  addEventListener('pointerdown', e => {
    if (self) return;
    if (e.target && e.target.closest && e.target.closest('#tnav')) return barDown(e);   // 단추 (마우스로도 됨) — 3D Scan 등 다른 가로채기보다 먼저
    if (!isT(e)) return;
    if (!shown && pref() !== '0') show(true);          // 손가락을 처음 쓰면 단추를 보여 줌
    const cv = canvasOf(e.target);
    if (!cv && !G) return;
    if (G) { stop(e); return; }                        // 세 번째 손가락은 무시
    T.set(e.pointerId, { x: e.clientX, y: e.clientY, cv });
    if (T.size === 1) {
      F = null;
      if (MODE !== 'rotate') F = { id: e.pointerId, cv, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, took: false, z: zoomer(cv), d: null };
      return;                                          // 톡(고르기)을 위해 누름은 그대로 넘김
    }
    if (T.size === 2) {
      const first = [...T.entries()][0], c0 = first[1].cv || cv;
      if (draftNative(c0)) { T.delete(e.pointerId); return; }   // 도면은 원래 두 손가락 확대가 부드럽게 됨 → 그대로
      stop(e);
      if (F && F.took) { if (F.d) F.d.end(); } else cancelNative(c0, first[0], first[1].x, first[1].y);
      F = null;
      const g = two(); G = { cv: c0, mode: '', d0: g.d, a0: g.ang, mx0: g.mx, my0: g.my, d: g.d, ang: g.ang, mx: g.mx, my: g.my, z: zoomer(c0), pan: null, rot: null, rest: false };
    }
  }, true);

  addEventListener('pointermove', e => {
    if (self || barMove(e)) return;
    if (!isT(e) || !T.has(e.pointerId)) return;
    const p = T.get(e.pointerId); p.x = e.clientX; p.y = e.clientY;
    if (G) {
      stop(e); if (G.rest || T.size < 2) return;
      const g = two();
      let da = g.ang - G.ang; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      const lnk = G.d > 0 && g.d > 0 ? Math.log(g.d / G.d) : 0, dmx = g.mx - G.mx, dmy = g.my - G.my;
      G.d = g.d; G.ang = g.ang; G.mx = g.mx; G.my = g.my;
      if (!G.mode) {                                   // 처음 움직임으로 뜻을 정함: 비틀기 = 회전, 아니면 확대+이동
        let ta = g.ang - G.a0; if (ta > Math.PI) ta -= 2 * Math.PI; if (ta < -Math.PI) ta += 2 * Math.PI;
        const ts = Math.abs(Math.log(g.d / (G.d0 || 1))), tm = Math.hypot(g.mx - G.mx0, g.my - G.my0);
        if (Math.abs(ta) > 0.2 && is3dCv(G.cv) && ts < 0.12) G.mode = 'twist';
        else if (ts > 0.06 || tm > 12) G.mode = 'zp';
        else return;
      }
      if (G.mode === 'twist') { if (!G.rot) G.rot = drag(G.cv, 'rot', G.mx0, G.my0); G.rot.by(da * ROT_PX, 0); }
      else { G.z(lnk, g.mx, g.my); if (dmx || dmy) { if (!G.pan) G.pan = drag(G.cv, 'pan', G.mx0, G.my0); G.pan.by(dmx, dmy); } }
      return;
    }
    if (F && F.id === e.pointerId) {
      stop(e);                                          // 확대·이동 방식: 원래 화면에는 움직임을 주지 않음
      const dx = e.clientX - F.x, dy = e.clientY - F.y; F.x = e.clientX; F.y = e.clientY;
      if (!F.took) { if (Math.hypot(e.clientX - F.sx, e.clientY - F.sy) < 7) return; F.took = true; cancelNative(F.cv, F.id, e.clientX, e.clientY); }
      if (MODE === 'zoom') { const [cx, cy] = centerXY(); F.z(-dy * 0.01, cx, cy); }
      else { if (!F.d) F.d = drag(F.cv, 'pan', F.sx, F.sy); F.d.by(dx, dy); }
    }
  }, true);

  const up = e => {
    if (self || barUp(e)) return;
    if (!isT(e) || !T.has(e.pointerId)) return;
    T.delete(e.pointerId);
    if (G) { stop(e); if (!G.rest) { endG(); G.rest = true; } if (!T.size) G = null; return; }   // 남은 손가락도 뗄 때까지 아무 동작 없음
    if (F && F.id === e.pointerId) { const f = F; F = null; if (f.took) { stop(e); if (f.d) f.d.end(); } }   // 안 끌었으면 톡 = 고르기로 넘김
  };
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);

  // 시험·다른 화면용 창구
  window.SWTouchNav = { show, mode: () => MODE, setMode: m => { if (B[m]) { MODE = m; paint(); } }, busy: () => !!(G || (F && F.took)) };
})();
