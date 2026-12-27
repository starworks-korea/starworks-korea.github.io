/* PC 설치판 다리(bridge): 웹 화면 ↔ Rust 엔진. 화면과 엔진 사이의 통로는 이 파일 하나다 (33번 원칙).
   브라우저에서 열면(window.ipc 없음) 아무것도 바꾸지 않는다. */
(function () {
  'use strict';
  if (!window.ipc) return;
  /* V233.81: 2D 파일(DXF·DWG·SVG·AI·PDF)은 어느 작업대·빈 화면에서 어떤 길로 열어도 도면(드래프팅) 새 탭으로.
     3D 열기 길({t:'file',op:'open'})로 들어와도 이름이나 파일 머리(AC10…·0 SECTION·%PDF·<svg)로 알아보고 도면 열기로 돌림 */
  const head2D = b64s => { try { const h = atob(String(b64s || '').slice(0, 4096)).replace(/^\uFEFF/, '');
      if (/^AC10\d\d/.test(h)) return '.dwg'; if (/^\s*0\s*\r?\n\s*SECTION\b/.test(h) || /^\s*999\s*\r?\n/.test(h)) return '.dxf';
      if (/^%PDF-/.test(h)) return '.pdf'; if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(h)) return '.svg'; } catch (e) {} return ''; };
  const as2D = o => { if (!o || o.t !== 'file' || o.op !== 'open' || !o.b64) return null;
    const nm = String(o.name || 'file'); if (/\.(dxf|dwg|svg|ai|pdf)$/i.test(nm)) return nm;
    if (/\.(drawing_sw|part_sw|product_sw|stp|step|stpz|igs|iges|stl|obj|ply|off|3mf|glb|catpart|catproduct|catdrawing|model|fcstd)$/i.test(nm)) return null;
    const x = head2D(o.b64); return x ? (nm.replace(/\.[A-Za-z0-9]{1,10}$/, '') || 'file') + x : null; };
  const send = o => { const n2 = as2D(o);
    if (n2) { if (/\.(ai|pdf)$/i.test(n2) && window.SW && window.SW.open2D) { const bin = atob(o.b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); window.SW.open2D(n2, u8); return; }
      o = { t: 'draft', c: 'open', name: n2, into: false, b64: o.b64 }; }
    window.ipc.postMessage(JSON.stringify(o)); };
  const cmd = (c, a) => send({ t: 'cmd', c, a: a === undefined ? null : a });
  let N = null;                               // 엔진이 마지막으로 보낸 상태
  const WB_OF = { pd: 'PartDesign', gsd: 'Gsd', asm: 'Assembly', drw: 'Drafting', bg: 'Drafting' };

  // 1) 뷰 영역을 투명하게 — 아래의 네이티브 3D 가 비쳐 보인다
  const st = document.createElement('style');
  const WEB = !!window.SWWEB;                 // 브라우저판: 엔진(WASM)이 #gl 캔버스에 그린다 (47번)
  st.textContent = (WEB ? '' : 'html,body{background:transparent!important}#view{background:transparent!important}#gl{display:none!important}') +
    '.doctab{cursor:pointer}.doctab.off{opacity:.55}.doctab .x{margin-left:8px;opacity:.6}.doctab .x:hover{opacity:1}';
  document.head.append(st);

  // 2) 브라우저용 wgpu 모듈은 받지 않는다. 3D 는 캔버스에 그리지 않는다
  window.startGpu = () => { GPU.on = false; GPU.why = WEB ? '브라우저판: Rust 엔진(WASM)이 직접 그립니다' : 'PC 설치판: 네이티브 wgpu 뷰가 그립니다'; envText();
    if (WEB) window.startEngine().then(() => { viewRect(); tell3d(); send({ t: 'ready' }); }); };
  // 로봇 작업대가 Product 화면에 겹쳐 보일 때(#view.rbov, ext/robot)는 3D 로 친다: 엔진 그림·회전·고르기가 그대로 돈다
  const rbOv = () => { const v = document.getElementById('view'); return !!(v && v.classList.contains('rbov')); };
  window.swIs3d = () => { const m = WB[S.wb] && WB[S.wb].mode; return m === '3d' || (m === 'robot' && rbOv()); };
  const is3d = () => window.swIs3d();
  // 나침반(오른쪽 위)과 XYZ 축(오른쪽 아래), 그리고 선택·사전 강조된 3D 모서리 덧그리기
  let CAM = [0.785, 0.615], EDGES = { sel: [], hov: [], selPts: [], hovPt: null };
  const axes = (cx, cy, len, ring) => {
    const [y, p] = CAM, cp = Math.cos(p), sp = Math.sin(p), cyw = Math.cos(y), syw = Math.sin(y);
    const r = [-syw, cyw, 0], u = [-sp * cyw, -sp * syw, cp], d = [cp * cyw, cp * syw, sp];
    if (ring) { g.strokeStyle = '#67e8a8'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, len + 6, 0, 7); g.stroke(); }
    [[[1, 0, 0], '#ff5a5a', 'x'], [[0, 1, 0], '#6dff8d', 'y'], [[0, 0, 1], '#7fb2ff', 'z']]
      .map(([v, c, n]) => [v[0] * r[0] + v[1] * r[1] + v[2] * r[2], v[0] * u[0] + v[1] * u[1] + v[2] * u[2], v[0] * d[0] + v[1] * d[1] + v[2] * d[2], c, n])
      .sort((a, b) => a[2] - b[2]).forEach(([x, yy, , c, n]) => {
        g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + x * len, cy - yy * len); g.stroke();
        g.font = '11px sans-serif'; g.fillText(n, cx + x * (len + 8) - 3, cy - yy * (len + 8) + 4);
      });
  };
  const strokeSegs = (segs, col, lw) => {
    if (!segs || !segs.length) return;
    g.save(); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i < segs.length; i++) { const s = segs[i]; g.moveTo(s[0] * W, s[1] * H); g.lineTo(s[2] * W, s[3] * H); }
    g.stroke(); g.restore();
  };
  const drawPts = (pts, hov) => {
    g.save();
    if (pts && pts.length) {
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] * W, py = pts[i][1] * H;
        g.fillStyle = 'rgba(255,140,36,0.38)'; g.beginPath(); g.arc(px, py, 9.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ff5500'; g.beginPath(); g.arc(px, py, 5.0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fffbe6'; g.beginPath(); g.arc(px, py, 1.9, 0, Math.PI * 2); g.fill();
      }
    }
    if (hov && hov.length >= 2) {
      const px = hov[0] * W, py = hov[1] * H, lbl = hov[2] || '';
      g.fillStyle = 'rgba(255,224,64,0.38)'; g.beginPath(); g.arc(px, py, 14, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffe047'; g.lineWidth = 2.2; g.beginPath(); g.arc(px, py, 8.2, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#fff59d'; g.lineWidth = 1.5; g.beginPath();
      g.moveTo(px - 12, py); g.lineTo(px - 5, py); g.moveTo(px + 5, py); g.lineTo(px + 12, py);
      g.moveTo(px, py - 12); g.lineTo(px, py - 5); g.moveTo(px, py + 5); g.lineTo(px, py + 12); g.stroke();
      g.fillStyle = '#ff8800'; g.beginPath(); g.arc(px, py, 4.4, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(px, py, 1.7, 0, Math.PI * 2); g.fill();
      if (lbl) {
        g.font = 'bold 11px "Malgun Gothic",sans-serif';
        const tw = g.measureText(lbl).width + 10, bx = Math.min(px + 13, W - tw - 6), by = Math.max(py - 22, 6);
        g.fillStyle = 'rgba(24,36,58,0.88)'; g.strokeStyle = '#ffe047'; g.lineWidth = 1;
        g.beginPath(); g.rect(bx, by, tw, 18); g.fill(); g.stroke();
        g.fillStyle = '#fff7c2'; g.fillText(lbl, bx + 5, by + 13);
      }
    }
    g.restore();
  };
  window.draw3d = () => {
    g.clearRect(0, 0, W, H);
    if (is3d()) {
      strokeSegs(EDGES.hov, 'rgba(255,214,48,0.92)', 2.6);
      strokeSegs(EDGES.sel, 'rgba(255,232,140,0.68)', 4.8);
      strokeSegs(EDGES.sel, '#ff5500', 3.0);
      drawPts(EDGES.selPts, EDGES.hovPt);
      if (!(window.SWCube && SWCube.on)) axes(W - 54, 54, 24, true);   // 뷰 큐브(ext/view/viewcube.js)를 켜면 옛 나침반 대신
      axes(W - 40, H - 40, 20, false);
    }
  };
  window.nativeCam = (y, p) => { CAM = [y, p]; draw(); };
  window.nativeEdges = e => { EDGES = e || { sel: [], hov: [], selPts: [], hovPt: null }; draw(); };
  const tell3d = () => send({ t: 'mode', is3d: is3d() });
  { const v = document.getElementById('view'); if (v && window.MutationObserver) { let was = rbOv(); new MutationObserver(() => { const now = rbOv(); if (now !== was) { was = now; tell3d(); draw(); } }).observe(v, { attributes: true, attributeFilter: ['class'] }); } }

  // 3) 뷰 자리와 크기 (CSS 픽셀 + 배율)
  const viewRect = () => { const r = $('#view').getBoundingClientRect(); send({ t: 'view', x: r.left, y: r.top, w: r.width, h: r.height, dpr: devicePixelRatio || 1 }); };
  new ResizeObserver(viewRect).observe($('#view'));
  addEventListener('resize', viewRect);

  // 4) 뷰 입력. 3D: 왼쪽 = 선·면·점 고르기 전용, 오른쪽 끌기 = 회전(안 움직이고 떼면 메뉴), 가운데(또는 Shift+오른쪽) = 이동, 휠 = 확대 (대표 결정 11/30 02:10). 손가락·펜은 끌기 = 회전
  //    스케치·도면은 원래 화면 동작 그대로
  const dn = cv.onpointerdown, mv = cv.onpointermove, up = cv.onpointerup, wh = cv.onwheel;
  let last = null, moved = 0, hov = 0;
  const at = (e, click) => { const r = cv.getBoundingClientRect(); send({ t: 'pick', x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, click, dlg: !!document.querySelector('.dlg'), add: !!(click && (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey)), alt: !!(click && e.altKey) }); };   // dlg: 창이 열린 동안 호버·클릭 모두 꼭짓점·모서리 우선, add: Ctrl·Shift 다중 선택
  cv.onpointerdown = e => { if (!is3d()) return dn(e); cv.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; moved = 0; };
  cv.onpointermove = e => {
    if (!is3d()) return mv(e);
    const touch = e.pointerType !== 'mouse';
    if (!last || !(e.buttons & (touch ? 7 : 6))) {            // 단추를 안 누른 채 움직임 = 마우스 아래 형상 비추기 (1초에 25번까지)
      const t = performance.now(); if (!e.buttons && t - hov > 40) { hov = t; at(e, false); }
      return;
    }
    const dx = e.clientX - last[0], dy = e.clientY - last[1]; last = [e.clientX, e.clientY]; moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 4) return;                      // 손 떨림은 끌기로 보지 않는다
    send({ t: 'drag', dx, dy, buttons: e.buttons & 4 ? 4 : 1, shift: e.shiftKey, ts: performance.now() });
  };
  cv.onpointerup = e => { if (!is3d()) return up(e); if (last && e.button === 0 && moved < 4) { if (e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) multiFrom3d(); else if (!document.querySelector('.dlg')) { MULTI.length = 0; ONE = null; } at(e, true); }
    if (last && e.button === 2 && moved < 4) cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));   // 오른쪽을 안 움직이고 뗌 = 메뉴
    last = null; };   // 끌지 않고 뗌 = 찍어 고르기
  cv.addEventListener('contextmenu', e => { if (is3d() && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // 브라우저의 오른쪽 메뉴 신호는 막고, 위에서 직접 띄운다(끌어 돌릴 때 메뉴가 뜨지 않게)
  cv.onpointercancel = e => { if (!is3d()) return up(e); last = null; };
  // 휠·트랙패드 (V233.117, 대표님 12/25 맥북 "키 누르고 돌리기로 줌·팬·회전"):
  //   마우스 휠 한 칸 = 예전대로 한 단계 확대·축소
  //   트랙패드 두 손가락 위아래 = 부드러운 확대·축소(작은 움직임을 모아 한 단계씩), 집기(핀치)·Ctrl+휠 = 확대·축소
  //   Shift + 두 손가락(또는 휠) = 이동, ⌥ Option(Alt) 또는 ⌘ Cmd + 두 손가락(또는 휠) = 회전
  //   (마우스 단추 규칙은 그대로: 왼쪽 = 고르기, 오른쪽 끌기 = 회전, 가운데·Shift+오른쪽 = 이동. 맥 Control+끌기 = 오른쪽 끌기 = 회전)
  const WZ = { acc: 0, t: 0, tip: 0 }, cl = (v, m) => Math.max(-m, Math.min(m, v));
  const wTip = (k) => { const n = performance.now(); if (n - WZ.tip < 4000) return; WZ.tip = n; const m = document.getElementById('msg'); if (m) m.textContent = k === 'pan' ? L2('이동: Shift + 두 손가락 · 회전: ⌥ Option + 두 손가락 · 확대: 두 손가락 위아래·집기', 'Pan: Shift + two fingers · Rotate: ⌥ Option + two fingers · Zoom: two-finger up/down or pinch') : L2('회전: ⌥ Option + 두 손가락 · 이동: Shift + 두 손가락 · 확대: 두 손가락 위아래·집기', 'Rotate: ⌥ Option + two fingers · Pan: Shift + two fingers · Zoom: two-finger up/down or pinch'); };
  window.SWWheel3D = e => {
    let dx = e.deltaX, dy = e.deltaY; if (e.deltaMode === 1) { dx *= 33; dy *= 33; } else if (e.deltaMode === 2) { dx *= 400; dy *= 400; }
    const notch = !e.ctrlKey && Math.abs(dy) >= 50 && !dx;   // 마우스 휠 한 칸(트랙패드는 한 번에 작게 여러 번 옴)
    const ts = performance.now();
    if (e.shiftKey && !e.ctrlKey) {                            // 이동 — 손가락을 따라가게(자연 스크롤), 엔진은 화면 픽셀×배율로 나눔
      const k = Math.max(1, devicePixelRatio || 1);
      send({ t: 'drag', dx: -cl(dx, 60) * k, dy: -cl(dy, 60) * k, buttons: 4, shift: true, ts }); wTip('pan'); return;   // 마우스 휠 한 칸(100)은 60px 로 줄임
    }
    if ((e.altKey || e.metaKey) && !e.ctrlKey) {               // 회전 — 1px = 0.0075 rad (오른쪽 끌기와 같음)
      send({ t: 'drag', dx: -cl(dx, 30), dy: -cl(dy, 30), buttons: 1, shift: false, ts }); wTip('rot'); return;   // 한 번에 30px(약 13°)까지 — 마우스 휠 한 칸이 너무 돌지 않게
    }
    if (notch) { WZ.acc = 0; send({ t: 'wheel', d: dy, ts }); return; }
    const step = e.ctrlKey ? 9.5 : 60;                         // 한 단계(10%)에 모을 양: 집기는 작게, 두 손가락 쓸기는 크게
    if (ts - WZ.t > 300) WZ.acc = 0; WZ.t = ts;
    WZ.acc += dy;
    while (WZ.acc >= step) { WZ.acc -= step; send({ t: 'wheel', d: 1, ts }); }
    while (WZ.acc <= -step) { WZ.acc += step; send({ t: 'wheel', d: -1, ts }); }
  };
  cv.onwheel = e => { if (!is3d()) return wh(e); e.preventDefault(); SWWheel3D(e); };

  // 5) 명령: 화면의 단추·메뉴 → 엔진 (이름은 Rust 의 UiAction 그대로)
  window.cam = (y, p, m) => cmd('SetViewPreset', (m || 'Iso').split(' ')[0]);
  window.fit = () => cmd('FitAll');
  window.style = s => cmd('SetDisplayMode', { shade: 'Shading', edges: 'ShadingWithEdges', wire: 'Wireframe' }[s] || s);
  Object.assign(ACT, {
    std_new: () => cmd('NewDocument'), std_open: () => openFile('open'), std_save: () => saveFile('native'),
    std_undo: () => cmd('Undo'), std_redo: () => cmd('Redo'),
    view_fit_all: () => cmd('FitAll'), view_measure: () => cmd('MeasureSelected'),
    view_mesh: () => send({ t: 'meshlines', on: !S.meshLines }),   // V233.92 메쉬 보기: 솔리드 화면 삼각형 선 켜고 끄기
    view_zebra: () => cmd('SetDisplayMode', 'ZebraStripes'), view_draft_analysis: () => cmd('SetDisplayMode', 'DraftAnalysis'),
    asm_component: () => cmd('AsmExistingComponent'),
    pd_pad: () => cmd('PadNew'),
  });
  // 메뉴 항목 → 엔진 (없으면 false 를 돌려 원래 동작)
  // 파일 창구(브라우저): 파일을 골라 바이트로 읽고, 엔진에 넘기거나 내려받게 한다. 파일은 이 기기 안에서만 다뤄진다
  const b64 = u8 => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); };
  /* V233 파일 다시 쓰기: Chrome·Edge(맨 위 창)에서는 연 파일·처음 저장한 파일의 핸들을 기억해 Save 가 같은 파일을 덮어쓴다. 핸들이 없을 때와 Save As 때만 자리를 묻는다.
     그 밖(아티팩트 틀 안, Firefox·Safari)은 예전처럼 내려받기 — 이때는 브라우저가 같은 이름에 (1) 을 붙인다 */
  const FS_OK = (() => { try { return typeof window.showSaveFilePicker === 'function' && window.self === window.top; } catch (e) { return false; } })();
  const HANDLES = new Map();   // 파일 이름(소문자) → FileSystemFileHandle
  let ASKNEXT = 0, saveQ = Promise.resolve();
  const L2 = (ko, en) => (window.SWLang && !SWLang.ko ? en : ko);
  /* V233.3 열기 창 형식 목록(대표님 12/13 "어셈블리 타입이 없다"): 크롬 showOpenFilePicker 는 밑줄 든 확장자(.Product_SW·.Part_SW)를 형식으로 받지 않아(TypeError)
     형식 없이 "모든 파일"만 보였음 → 보통 파일 고르기(<input accept>)로 바꿔 형식 목록(*.Part_SW;*.Product_SW;… + 모든 파일)이 보이게.
     휴대폰·패드는 accept 를 걸면 .bin 으로 받은 파일이 흐리게 막히므로 모든 파일을 고를 수 있게 accept 를 걸지 않음(파일 머리로 형식을 알아봄) */
  const MOBILE = (() => { try { return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); } catch (e) { return false; } })();
  const acceptFor = accept => (MOBILE ? '' : accept || '');
  const pickInput = accept => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; const ac = acceptFor(accept); if (ac) i.accept = ac; i.style.display = 'none'; document.body.append(i);
    let done = false; const fin = v => { if (done) return; done = true; i.remove(); res(v); };
    i.onchange = () => { const f = i.files[0]; if (!f) return fin(null); f.arrayBuffer().then(b => fin({ name: f.name, u8: new Uint8Array(b) }), () => fin(null)); };
    i.addEventListener('cancel', () => fin(null)); window.swPickInput = i; i.click(); });   // swPickInput: 시험에서 파일을 넣을 수 있게
  /* 12/25 대표님(맥) "여러 개 파일 한 번에 싹 땡겨 오고 싶어": Existing Component 열기 창에서 여러 파일 고르기(⌘A·Ctrl+A·Shift·⌘/Ctrl 클릭) */
  const pickInputMany = accept => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; const ac = acceptFor(accept); if (ac) i.accept = ac; i.style.display = 'none'; document.body.append(i);
    let done = false; const fin = v => { if (done) return; done = true; i.remove(); res(v); };
    i.onchange = async () => { const out = []; for (const f of [...i.files]) { try { out.push({ name: f.name, u8: new Uint8Array(await f.arrayBuffer()) }); } catch (e) {} } fin(out); };
    i.addEventListener('cancel', () => fin([])); window.swPickInput = i; i.click(); });
  const pickFile = async accept => pickInput(accept);   // V233.3: 연 파일 핸들은 없음 → 처음 Save 때 한 번 자리를 묻고 그 뒤로 같은 파일에 덮어씀
  const dlAnchor = (name, mime, u8) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime || 'application/octet-stream' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const writeTo = async (h, u8) => { if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('permission'); const w = await h.createWritable(); await w.write(u8); await w.close(); };
  // V233: 저장 창의 "파일 형식" 칸에 형식 이름이 나오게 (대표 12/05 "stp 로 저장하는데 속성에 아무것도 안 나온다").
  //   확장자에 밑줄이 있으면(.Part_SW) 브라우저가 types 를 거절(TypeError) → 설명만 넣어 보고, 그것도 안 되면 형식 없이 연다
  const FTYPES = { stp: ['STEP', 'model/step', ['.stp', '.step']], step: ['STEP', 'model/step', ['.stp', '.step']], stpz: ['STEP compressed', 'application/octet-stream', ['.stpZ']], igs: ['IGES', 'model/iges', ['.igs', '.iges']], iges: ['IGES', 'model/iges', ['.igs', '.iges']],
    stl: ['STL', 'model/stl', ['.stl']], '3mf': ['3MF (3D printing)', 'model/3mf', ['.3mf']], obj: ['Wavefront OBJ', 'model/obj', ['.obj']], dxf: ['AutoCAD DXF', 'image/vnd.dxf', ['.dxf']], dwg: ['AutoCAD DWG', 'image/vnd.dwg', ['.dwg']], svg: ['SVG', 'image/svg+xml', ['.svg']],
    pdf: ['PDF', 'application/pdf', ['.pdf']], png: ['PNG', 'image/png', ['.png']], json: ['JSON', 'application/json', ['.json']], csv: ['CSV', 'text/csv', ['.csv']], txt: ['Text', 'text/plain', ['.txt']],
    nc: ['NC program', 'text/plain', ['.nc']], catvbs: ['CATIA macro', 'text/plain', ['.catvbs']], fcstd: ['FreeCAD', 'application/octet-stream', ['.FCStd']],
    part_sw: ['Star CAD Craft Part', 'application/x-starworks-part', ['.Part_SW']], product_sw: ['Star CAD Craft Product', 'application/x-starworks-product', ['.Product_SW']],
    drawing_sw: ['Star CAD Craft Drawing', 'application/x-starworks-drawing', ['.Drawing_SW']], robotcell_sw: ['Star CAD Craft Robot Cell', 'application/x-starworks-robotcell', ['.RobotCell_SW']],
    machine_sw: ['Star CAD Craft Machine', 'application/x-starworks-machine', ['.Machine_SW']], robot_sw: ['Star CAD Craft Robot', 'application/x-starworks-robot', ['.Robot_SW']] };
  const fileTypes = name => { const m = /\.([A-Za-z0-9_]+)$/.exec(String(name || '')); if (!m) return null; const x = m[1], f = FTYPES[x.toLowerCase()];
    const d = f ? f[0] : x.toUpperCase(), mime = f ? f[1] : 'application/octet-stream', exts = f ? f[2] : ['.' + x];
    return { desc: d + ' (' + exts.map(e => '*' + e).join(', ') + ')', mime, exts, plain: exts.every(e => /^\.[A-Za-z0-9+.]+$/.test(e)) }; };
  const savePicker = async name => { const t = fileTypes(name), tries = [];
    if (t && t.plain) tries.push({ suggestedName: name, types: [{ description: t.desc, accept: { [t.mime]: t.exts } }] });
    else if (t) { tries.push({ suggestedName: name, types: [{ description: t.desc, accept: { [t.mime]: t.exts } }] }); tries.push({ suggestedName: name, types: [{ description: t.desc, accept: { [t.mime]: [] } }] }); }
    tries.push({ suggestedName: name });
    for (let i = 0; i < tries.length; i++) { try { return await window.showSaveFilePicker(tries[i]); } catch (e) { if (!(e instanceof TypeError) || i === tries.length - 1) throw e; } } };
  // 12/25: 부르는 쪽마다 인자 순서가 달라(fem.js·swvideo.js 는 (name, u8), flow.js 는 (name, u8, mime)) 내용이 "undefined" 9바이트로 저장되던 것 → 순서를 알아서 맞춤
  const dlArgs = (mime, data) => { const isData = x => x instanceof Uint8Array || x instanceof ArrayBuffer || ArrayBuffer.isView(x) || (typeof Blob !== 'undefined' && x instanceof Blob);
    if (data === undefined && isData(mime)) return [null, mime]; if (isData(mime) && typeof data === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(data)) return [data, mime]; return [mime, data]; };
  const toU8 = d => d instanceof Uint8Array ? d : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : d instanceof ArrayBuffer ? new Uint8Array(d) : d;
  const download = async (name, mime0, data0) => { let [mime, data] = dlArgs(mime0, data0); if (typeof Blob !== 'undefined' && data instanceof Blob) data = new Uint8Array(await data.arrayBuffer());
    if (data == null) throw new Error('download: ' + name + ' — 내용이 없습니다 (no data)');
    const u8 = typeof data === 'string' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : toU8(data); if (!FS_OK) return dlAnchor(name, mime, u8);
    const ask = Date.now() < ASKNEXT; ASKNEXT = 0;
    saveQ = saveQ.then(async () => { const key = String(name).toLowerCase(); let h = ask ? null : HANDLES.get(key);
      try { if (h) { await writeTo(h, u8); return say(L2('저장 (같은 파일에 덮어씀): ', 'Saved (overwritten): ') + h.name); }
        h = await savePicker(name); await writeTo(h, u8); HANDLES.set(key, h); HANDLES.set(String(h.name).toLowerCase(), h); say(L2('저장: ', 'Saved: ') + h.name); }
      catch (e) { if (e && e.name === 'AbortError') return say(L2('저장을 취소했습니다', 'Save cancelled')); dlAnchor(name, mime, u8); } });
    return saveQ; };
  const saveAsk = () => { ASKNEXT = Date.now() + 15000; };   // 다음 저장 한 번은 자리·이름을 다시 묻는다 (Save As)
  const CAD3D = '.Part_SW,.Product_SW,.Drawing_SW,.part_sw,.product_sw,.drawing_sw,.stp,.step,.stpz,.stpZ,.STPZ,.igs,.iges,.stl,.obj,.ply,.off,.3mf,.glb,.STP,.STEP,.Stp,.Step,.IGS,.IGES,.Igs,.Iges,.STL,.OBJ,.PLY,.OFF,.3MF,.GLB,.CATPart,.CATProduct,.CATDrawing,.catpart,.catproduct,.catdrawing,.CATPART,.CATPRODUCT,.CATDRAWING,.model';   // V233.3: 대소문자 변형(리눅스·맥 열기 창은 대소문자를 가림)
  // V233 대표님(12/10): 2D 파일(DXF·DWG·SVG·AI·PDF)은 어느 작업대에서 열든 자동으로 도면(드래프팅) 새 탭으로. AI·PDF 는 선만 꺼내 SVG 로 바꿔 엶
  const CAD2D = '.dxf,.dwg,.svg,.ai,.pdf,.DXF,.DWG,.SVG,.AI,.PDF';
  const is2D = n => /\.(dxf|dwg|svg|ai|pdf|drawing_sw)$/i.test(String(n || ''));
  // V233.3: 열기 창에 보일 형식(3D 스캔 비교·로봇 셀 같은 곁들이 파일도) — 어셈블리를 맨 앞에
  const XEXT = /\.(robotcell_sw|robot_sw|robotprog_sw|machine_sw)$/i;
  const OPENACC = [...new Set(('.Product_SW,.Part_SW,.Drawing_SW,.RobotCell_SW,.Analysis_SW,' + CAD3D + ',.robotcell_sw,.analysis_sw,' + CAD2D + ',.urdf,.URDF').split(','))].join(',');   // 12/16 URDF(로봇 설명) — 로봇 작업대가 읽음
  const KNOWN = new RegExp('\\.(' + (CAD3D + ',' + CAD2D).split(',').map(x => x.slice(1)).join('|') + '|robotcell_sw|robot_sw|robotprog_sw|machine_sw|urdf)$', 'i');
  const known = n => KNOWN.test(String(n || ''));
  /* V233.3 파일 머리로 형식 알아보기(대표님 12/13: 휴대폰 앱이 STEP 을 .bin 으로 받음). 확장자를 모르는 파일만 앞부분을 보고 알맞은 확장자를 붙임.
     STEP(ISO-10303-21;)·IGES(73번째 칸 S)·STL(글/이진 크기)·PLY·OFF·OBJ·GLB·3MF·Part_SW/Product_SW(zip 의 tree.json)·Drawing_SW(JSON)·DXF·DWG·SVG·PDF·CATIA */
  const zipHead = async u8 => {
    if (u8.length < 30 || u8[0] !== 0x50 || u8[1] !== 0x4b || u8[2] !== 3 || u8[3] !== 4) return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), meth = dv.getUint16(8, true), csz = dv.getUint32(18, true), nl = dv.getUint16(26, true), xl = dv.getUint16(28, true);
    const name = new TextDecoder().decode(u8.subarray(30, 30 + nl)), st = 30 + nl + xl, raw = u8.subarray(st, Math.min(u8.length, st + (csz || 262144)));
    let text = '';
    try { if (meth === 0) text = new TextDecoder().decode(raw.subarray(0, 8192));
      else if (meth === 8 && typeof DecompressionStream === 'function') { const rd = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); const dec = new TextDecoder();
        try { while (text.length < 8192) { const r = await rd.read(); if (r.done) break; text += dec.decode(r.value, { stream: true }); } } catch (e) {} try { rd.cancel(); } catch (e) {} } } catch (e) {}
    return { name, text };
  };
  /* V233.75 (대표님 12/18: 휴대폰에서 .bin 으로 받은 CATPart 가 도면(DXF)으로 열림) — CATIA 종류는 엔진(catia_peek)과 같은 표식으로 가림.
     예전에는 앞 1 MB 에 "CATDrawing"·"DrawingFeature" 글만 있어도 도면으로 봤는데, 도면 링크가 든 파트도 그 글을 품고 있어 잘못 갈렸음.
     V5: 첫 7바이트 V5_CFV2, 파일 안 컨테이너 이름 CATPrtCont=파트(도면 컨테이너 CATDrwCont 를 함께 품은 파트도 있음 → 파트 우선)·CATDrwCont 만=도면·ASMPRODUCT 만=조립.
     V4: 80번째 바이트 "CATIA   " → .model */
  const catiaExt = u8 => {
    if (u8.length < 16) return '';
    const h7 = String.fromCharCode.apply(null, u8.subarray(0, 7));
    if (h7 === 'V5_CFV2') { const all = new TextDecoder('latin1').decode(u8);
      return all.includes('CATPrtCont') ? '.CATPart' : all.includes('CATDrwCont') ? '.CATDrawing' : all.includes('ASMPRODUCT') ? '.CATProduct' : '.CATPart'; }
    if (u8.length > 4096 && String.fromCharCode.apply(null, u8.subarray(80, 88)) === 'CATIA   ' && !new TextDecoder('latin1').decode(u8.subarray(0, 4096)).includes('V5_CFV2')) return '.model';
    return '';
  };
  /* V233.75: 파트 안에 도면 컨테이너(CATDrwCont)가 같이 든 CATPart 는 엔진(link.rs)이 "도면"으로 보고 DXF 로 열어 버림.
     엔진을 다시 빌드하기 전까지, .CATPart·.CATProduct 로 여는 파일은 그 표식 글자만 가려(같은 길이) 3D 길로 가게 함. 형상 자료는 건드리지 않음 */
  const catiaFix = (name, u8) => {
    if (!/\.(catpart|catproduct)$/i.test(String(name || '')) || u8.length < 16 || String.fromCharCode.apply(null, u8.subarray(0, 7)) !== 'V5_CFV2') return u8;
    const pat = [67, 65, 84, 68, 114, 119, 67, 111, 110, 116]; let out = null;   // "CATDrwCont"
    for (let i = u8.indexOf(67); i >= 0 && i <= u8.length - 10; i = u8.indexOf(67, i + 1)) {
      let k = 1; while (k < 10 && u8[i + k] === pat[k]) k++;
      if (k === 10) { if (!out) out = u8.slice(); out[i + 3] = 120; }   // CATDrwCont → CATxrwCont
    }
    return out || u8; };
  const sniffExt = async u8 => {
    const head = new TextDecoder('latin1').decode(u8.subarray(0, 8192)), h = head.replace(/^\uFEFF/, '');
    if (/^\s*ISO-10303-21\s*;/.test(h)) return '.stp';
    if (u8[0] === 0x50 && u8[1] === 0x4b) { const z = await zipHead(u8);
      if (z && /tree\.json$/i.test(z.name)) { if (/Starworks\.Product_SW|"kind"\s*:\s*"Product"/.test(z.text)) return '.Product_SW'; if (/Starworks\.Part_SW|"kind"\s*:\s*"Part"/.test(z.text)) return '.Part_SW'; }
      const big = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 1 << 20)));
      if (/3D\/3dmodel\.model/i.test(big)) return '.3mf'; if (/tree\.json/.test(big)) return /Product/.test(z && z.text || '') ? '.Product_SW' : '.Part_SW'; return ''; }
    if (/^\s*\{/.test(h)) { if (/"app"\s*:\s*"Starworks[^"]*"\s*,\s*"drawing"/.test(h) || /"drawing"\s*:\s*\{/.test(h)) return '.Drawing_SW';
      if (/"kind"\s*:\s*"StarworksRobotCell"|"robotcell"/i.test(h)) return '.RobotCell_SW'; return ''; }
    if (h.startsWith('glTF')) return '.glb';
    if (/^ply\r?\n/.test(h)) return '.ply';
    if (/^\s*[CN]?OFF\b/.test(h)) return '.off';
    if (/^%PDF-/.test(h)) return '.pdf';
    if (/^AC10\d\d/.test(h)) return '.dwg';
    { const c = catiaExt(u8); if (c) return c; }
    if (u8.length >= 84) { const cnt = new DataView(u8.buffer, u8.byteOffset + 80, 4).getUint32(0, true); if (84 + cnt * 50 === u8.length) return '.stl'; }
    if (/^\s*solid\b/.test(h) && /facet\s+normal/.test(h)) return '.stl';
    const l0 = h.split(/\r?\n/)[0] || ''; if (l0.length >= 73 && l0.charAt(72) === 'S' && /^.{72}S\s*0*1\s*$/.test(l0.slice(0, 80))) return '.igs';
    if (/^\s*0\s*\r?\n\s*SECTION\b/.test(h) || /^\s*999\s*\r?\n/.test(h)) return '.dxf';
    if (/<robot[\s>]/.test(h) && /<(link|joint)[\s>]/.test(h)) return '.urdf';
    if (/<svg[\s>]/i.test(h)) return '.svg';
    if (/^\s*v\s+[-+\d.eE]+\s+[-+\d.eE]+\s+[-+\d.eE]+/m.test(h) && (/^\s*f\s+\d/m.test(head) || u8.length > 8192)) return '.obj';
    return '';
  };
  const sniff = async (name, u8) => { name = String(name || 'file');
    let x = '';
    if (known(name)) { let c = ''; try { c = catiaExt(u8); } catch (e) { c = ''; }   // V233.75: 확장자가 있어도 속이 CATIA 면 속을 따름(.CATDrawing 이라 붙었지만 파트인 것 등)
      if (!c || name.toLowerCase().endsWith(c.toLowerCase())) return name; x = c; }
    else { try { x = await sniffExt(u8); } catch (e) { x = ''; } if (!x) return name; }
    const stem = name.replace(/\.[A-Za-z0-9]{1,10}$/, '') || 'file', nm = stem + x;
    say(L2('파일 머리로 형식을 알아봤습니다: ', 'Detected the file type from its contents: ') + name + ' → ' + nm); return nm; };
  // V233.3: 열 파일 여러 개를 한 길로(끌어 놓기·File > Open·설치판 더블 클릭). Product·3D 스캔 비교 파일이 있으면 어셈블리 열기 길(asm.js openPicked)로
  const openList = async items => {
    if (items.some(f => /\.urdf$/i.test(f.name)) && window.SWRobotWB && SWRobotWB.importURDF) return SWRobotWB.importURDF(items.map(f => ({ name: f.name, u8: f.u8 })));   // 12/16 URDF(+메쉬) → 로봇 작업대
    const fs = items.filter(f => known(f.name)), bad = items.filter(f => !known(f.name));
    if (bad.length) { const m = L2('열 수 없는 파일입니다(형식을 알아보지 못함): ', 'Cannot open (unknown file type): ') + bad.map(f => f.name).join(', '); say(m); if (!fs.length && window.notice) notice(L2('파일 열기', 'Open'), m + L2('. 지원: Part_SW·Product_SW·Drawing_SW·STEP·IGES·STL·OBJ·PLY·OFF·3MF·GLB·CATIA·DXF·DWG·SVG·AI·PDF', '. Supported: Part_SW, Product_SW, Drawing_SW, STEP, IGES, STL, OBJ, PLY, OFF, 3MF, GLB, CATIA, DXF, DWG, SVG, AI, PDF')); }
    if (!fs.length) return;
    if ((fs.some(f => /\.product_sw$/i.test(f.name)) || fs.some(f => /\.(robotcell_sw|robot_sw|robotprog_sw|machine_sw)$/i.test(f.name))) && window.swAsmFiles && swAsmFiles.openPicked)   // 12/15: 로봇 파일만 열어도 어셈블리 길(짝 Product 찾기·로봇 작업대)
      return swAsmFiles.openPicked(fs.map(f => ({ name: f.name, path: f.name, file: new File([f.u8], f.name), handle: f.handle })));
    const prod = fs.find(f => /\.product_sw$/i.test(f.name));
    if (prod) { say('읽는 중: ' + prod.name); const files = []; for (const f of fs) if (/\.(part_sw|product_sw)$/i.test(f.name) || XEXT.test(f.name)) files.push({ name: f.name, path: f.name, b64: b64(f.u8) }); send({ t: 'asm', op: 'openSet', files }); }
    for (const f of fs) { if (prod && (/\.(part_sw|product_sw)$/i.test(f.name) || XEXT.test(f.name))) continue;
      if (XEXT.test(f.name)) { say(L2('곁들이 파일은 짝 Product 와 함께 엽니다: ', 'Open this with its Product: ') + f.name); continue; }
      say('읽는 중: ' + f.name);
      if (is2D(f.name) && !/\.drawing_sw$/i.test(f.name)) { await open2D(f.name, f.u8); await new Promise(z => setTimeout(z, 60)); continue; }
      send(/\.drawing_sw$/i.test(f.name) ? { t: 'draft', c: 'open', name: f.name, b64: b64(f.u8) } : { t: 'file', op: 'open', name: f.name, b64: b64(catiaFix(f.name, f.u8)) }); await new Promise(z => setTimeout(z, 60)); }
  };
  const open2D = async (name, u8) => {
    if (/\.(ai|pdf)$/i.test(name)) {
      try { const r = await window.SWPdf2Svg.convert(u8, name);
        say(L2('AI·PDF 선 ' + r.paths + '개를 도면으로 엽니다: ', 'Opening ' + r.paths + ' vector paths as a drawing: ') + name + (r.note ? ' (' + r.note + ')' : ''));
        send({ t: 'draft', c: 'open', name: r.name, into: false, b64: b64(new TextEncoder().encode(r.svg)) });
      } catch (e) { const m = L2('AI·PDF 를 열지 못했습니다: ', 'Could not open AI/PDF: ') + name + ' — ' + (e && e.message || e); say(m); if (window.notice) notice(L2('파일 열기', 'Open'), m + L2('. 일러스트레이터에서 DXF 또는 SVG 로 내보내 열어 주세요.', '. Export it as DXF or SVG from Illustrator and open that.')); }
      return;
    }
    send({ t: 'draft', c: 'open', name, into: false, b64: b64(u8) });
  };
  // V233: 파일을 화면에 끌어다 놓아 열기. Product 가 있으면 어셈블리 열기 길(asm openSet)로 넘겨 링크 부품·로봇 셀까지 되살림
  const openDropped = async list => {   // V233.3: 모르는 확장자는 파일 머리로 알아보고, Product·3D 스캔 비교는 어셈블리 길로
    const items = []; for (const f of list) { const u8 = new Uint8Array(await f.arrayBuffer()); items.push({ name: await sniff(f.name, u8), u8, handle: f.handle }); }
    return openList(items);
  };
  const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => { if (!hasFiles(e)) return; if (e.defaultPrevented) return; e.preventDefault(); openDropped([...e.dataTransfer.files]); });   // 도면 작업대는 draft.js 가 먼저 받음
  // Existing Component: 고른 파일을 차례로 Product 에 넣음(각자 파일에 든 좌표 그대로). 하나씩 보내 엔진이 앞 것을 다 넣은 뒤 다음 것을 받게 함
  const insertComponents = async list => { if (!list || !list.length) return; let k = 0;
    for (const f of list) { k++; f.name = await sniff(f.name, f.u8); say(list.length > 1 ? `부품 넣는 중 ${k}/${list.length}: ${f.name}` : '읽는 중: ' + f.name); send({ t: 'file', op: 'component', name: f.name, b64: b64(catiaFix(f.name, f.u8)) }); await new Promise(z => setTimeout(z, 30)); }
    if (list.length > 1) setTimeout(() => say(`부품 ${list.length}개를 넣었습니다 (각 파일 좌표 그대로)`), 60); };
  const openFile = op => (op === 'component') ? pickInputMany(CAD3D).then(insertComponents) : pickFile((op || 'open') === 'open' ? OPENACC : CAD3D).then(async f => { if (f) { f.name = await sniff(f.name, f.u8); if ((op || 'open') === 'open') return openList([f]); say('읽는 중: ' + f.name); if ((op || 'open') === 'open' && is2D(f.name) && !/\.drawing_sw$/i.test(f.name)) return open2D(f.name, f.u8); const drw = /\.drawing_sw$/i.test(f.name) && (op || 'open') === 'open'; setTimeout(() => send(drw ? { t: 'draft', c: 'open', name: f.name, b64: b64(f.u8) } : { t: 'file', op: op || 'open', name: f.name, b64: b64(catiaFix(f.name, f.u8)) }), 30); } });   // 도면(.Drawing_SW)은 드래프팅 엔진이 새 Drawing 탭으로 엶
  // File > Save: 엔진이 파일을 만들어 nativeFile 로 돌려주면 내려받는다. Save As 는 형식을 고른다
  let lastMsg = '';
  const saveFile = ext => { if (/^(stp|step|stpz|stl|3mf)$/i.test(ext || 'stp') && N && (N.docKinds || [])[N.active] === 'prod') { try { const AF = window.swAsmFiles; if (AF && AF.exportSel && AF.exportSel(ext || 'stp') === true) return; } catch (e) {} }   // V233: 조립에서 STEP·STL 은 어셈블리 길(고른 것만/보이는 부품만)
    say('저장하는 중…'); send({ t: 'save', ext: ext || 'stp' }); setTimeout(() => { if ($('#msg') && $('#msg').textContent === '저장하는 중…') say(lastMsg || '저장 끝'); }, 1500); };   // 엔진 안내가 지난번과 같아 다시 오지 않아도 멈춰 보이지 않게
  window.nativeFile = f => { download(f.name, 'application/octet-stream', f.b64); if (!FS_OK) say(/저장/.test(lastMsg) ? lastMsg : '저장: ' + f.name); };   // 두 번째 저장부터 엔진 안내가 같아도 '저장하는 중…'에 멈추지 않게
  // Product 를 한 파일로 저장할 때는 어셈블리의 저장 길로 넘긴다 — 분해 장면(scenes)이 같이 실리고, 장면을 켠 채여도 조립 자리로 저장된다
  const saveNative = () => { const ctx = N && N.ext && N.ext.asm && N.ext.asm.ctx, name = ctx ? null : (N && N.docs && N.docs[N.active]);
    if (N && S.wb === 'asm' && name && !(N.docOwner && N.docOwner[N.active] != null)) { const AF = window.swAsmFiles; if (AF && AF.save) { try { if (AF.save() !== false) return; } catch (e) {} }
      say('저장하는 중…'); return send({ t: 'asm', op: 'saveDocs', items: [{ name, file: name.replace(/\.Product_SW$/i, '') + '.Product_SW' }], pack: true, single: true }); }
    saveFile('native'); };
  // 방금 누른 메뉴 줄 바로 옆 (단축키로 불렀으면 File 메뉴 아래)
  const menuAt = () => { const a = window.SWMenuAt; if (a && Date.now() - a.t < 800) return [Math.max(4, Math.min(innerWidth - 330, a.x - 6)), Math.max(4, a.y)]; const f = document.querySelector('#menubar'); const r = f ? f.getBoundingClientRect() : { left: 20, bottom: 40 }; return [r.left + 40, r.bottom]; };
  const saveAs = () => window.popMenu ? popMenu([{ label: 'Star CAD Craft (.Part_SW / .Product_SW)', fn: () => { saveAsk(); saveNative(); } }, { label: 'STEP (.stp) — for CATIA and other CAD', fn: () => { saveAsk(); saveFile('stp'); } }, { label: 'STEP compressed (.stpZ) — smaller file', fn: () => { saveAsk(); saveFile('stpz'); } }, { label: 'STL (.stl)', fn: () => { saveAsk(); saveFile('stl'); } }, { label: '3MF (.3mf) — for 3D printing (colour, mm, parts)', fn: () => { saveAsk(); saveFile('3mf'); } }], ...menuAt()) : saveFile('native');
  const SK_ACT = { 'Constraint': 'sk_constraint', 'Constraints Defined in Dialog Box': 'sk_con_dialog', 'Contact Constraint': 'Contact Constraint', 'Fix Together': 'sk_fix_together',
    'Auto Constraint': 'sk_auto_con', 'Animate Constraint': 'sk_animate_con', 'Edit Multi-Constraint': 'sk_edit_multi_con',
    'Profile': 'sk_profile', 'Rectangle': 'sk_rectangle', 'Oriented Rectangle': 'Oriented Rectangle',
    'Parallelogram': 'Parallelogram', 'Elongated Hole': 'sk_slot', 'Cylindrical Elongated Hole': 'Cylindrical Elongated Hole', 'Keyhole Profile': 'Keyhole Profile', 'Hexagon': 'Hexagon', 'Centered Rectangle': 'sk_centered_rect', 'Centered Parallelogram': 'Centered Parallelogram',
    'Circle': 'sk_circle', 'Three Point Circle': 'Three Point Circle', 'Circle Using Coordinates': 'Circle Using Coordinates', 'Tri-Tangent Circle': 'Tri-Tangent Circle',
    'Three Point Arc': 'sk_arc3', 'Three Point Arc Starting With Limits': 'Three Point Arc Starting With Limits', 'Arc': 'Arc',
    'Spline': 'sk_spline', 'Connect': 'Connect',
    'Ellipse': 'sk_ellipse', 'Parabola by Focus': 'Parabola by Focus', 'Hyperbola by Focus': 'Hyperbola by Focus', 'Conic': 'sk_conic',
    'Line': 'sk_line', 'Infinite Line': 'Infinite Line', 'Bi-Tangent Line': 'Bi-Tangent Line', 'Bisecting Line': 'Bisecting Line', 'Line Normal To Curve': 'Line Normal To Curve', 'Axis': 'sk_axis',
    'Point by Clicking': 'sk_point', 'Point by Using Coordinates': 'sk_point_coords', 'Point Using Coordinates': 'sk_point_coords', 'Equidistant Points': 'sk_equidistant_pts', 'Intersection Point': 'Intersection Point', 'Projection Point': 'Projection Point',
    'Corner': 'sk_corner', 'Chamfer': 'sk_chamfer', 'Trim': 'Trim', 'Break': 'Break', 'Quick Trim': 'sk_quick_trim', 'Close': 'Close', 'Complement': 'Complement',
    'Mirror': 'Mirror', 'Symmetry': 'sk_symmetry', 'Translate': 'Translate', 'Rotate': 'Rotate', 'Scale': 'Scale', 'Offset': 'sk_offset',
    'Project 3D Elements': 'sk_project3d', 'Intersect 3D Elements': 'sk_intersect3d', 'Project 3D Silhouette Edges': 'sk_silhouette', 'Exit workbench': 'sk_exit' };
  const MENU = {
    'New...': () => cmd(S.wb === 'asm' ? 'NewProduct' : 'NewDocument'),
    'Close': () => { if (N && N.docs && N.docs.length) closeDocTab(N.active || 0); else say('닫을 문서가 없습니다'); },
    'Save All': () => saveAll(),
    'Body': 'InsertBody', 'Body in a Set...': 'InsertBody', 'Insert in new body': 'InsertBody', 'Ordered Geometrical Set...': 'InsertGeoSet',
    'Sketch': 'SketchCommand', 'Open...': () => openFile('open'), 'Save': () => saveFile('native'), 'Save As...': saveAs,
    'Specifications ✓': () => { S.treeOn = !S.treeOn; tree(); }, 'Specifications': () => { S.treeOn = !S.treeOn; tree(); },
    'Expand All': () => { S.closed = {}; tree(); },
    'Collapse All': () => { const w = n => { if (n && n.c && n.c.length && n.id !== 'doc') S.closed[n.id] = true; (n && n.c || []).forEach(w); }; w(window.treeData()); tree(); },
    'Helix...': () => (ACT.Helix ? ACT.Helix() : openDlg('gsd_helix')), 'Spiral...': () => (ACT.Spiral ? ACT.Spiral() : openDlg('gsd_spiral')),
  };
  const MDLG = {
    pd_geo_set: 'InsertGeoSet',
    pd_pad: 'PadNew',
    sk_auto_con: 'SketchApplyAutoConstraint',
    sk_con_dialog: () => ACT.sk_con_dialog && ACT.sk_con_dialog(),
    analyze_measure: it => {
      const l = String((it && (it.en || it.label)) || '');
      if (/Inertia/i.test(l)) return openMeasureInertia();
      if (/Item/i.test(l)) return cmd('MeasureSelected');
      return openMeasureBetween();
    },
    analyze_clash: () => openClashDlg(),
    tools_image_capture: () => captureScreenImage(),
  };
  const UNREADY_LABEL = new Set();
  const cleanLabel = l => String(l || '').replace(/ ✓$/, '').replace(/\.\.\.$/, '').trim();
  const isUnreadyLabel = l => {
    const c = cleanLabel(l);
    if (UNREADY_LABEL.has(c)) return true;
    if (window.SWWEB && c === 'Exit') return true;
    return false;
  };
  const hasMenuEntry = raw => {
    const base = String(raw || '').replace(/ ✓$/, '').trim(), clean = base.replace(/\.\.\.$/, '');
    if (MENU[raw] || MENU[base]) return true;
    if (S.wb === 'sk' && SK_ACT[clean] && typeof ACT[SK_ACT[clean]] === 'function') return true;
    return false;
  };
  window.swDialogReady = (dlgId, rawLabel) => {
    if (!dlgId || (rawLabel && isUnreadyLabel(rawLabel))) return false;
    if (MDLG[dlgId]) return true;
    if (window.PartDesign && Array.isArray(PartDesign.dialogs) && PartDesign.dialogs.includes(dlgId)) return true;
    if (window.GSD && GSD.spec && (GSD.spec[dlgId] || dlgId === 'gsd_split_trim')) return true;
    if (dlgId === 'file_new' || dlgId === 'file_open' || dlgId === 'file_save_as' || dlgId === 'help_about') return true;
    if ((S.wb === 'drw' || S.wb === 'bg') && (dlgId === 'drw_views' || dlgId === 'file_print')) return true;
    return false;
  };
  window.swDialogStatus = (dlgId, orig) => (window.swDialogReady(dlgId) ? (orig === 'todo' ? 'done' : (orig || 'done')) : 'todo');
  window.swLabelReady = rawLabel => !isUnreadyLabel(rawLabel) && (hasMenuEntry(rawLabel) || !!(window.SWKeys && SWKeys.hasHook && SWKeys.hasHook(rawLabel)));
  window.swIconReady = n => {
    if (!n) return false;
    if (ACT[n]) return !ACT[n]._unready;
    const d = (typeof DLG !== 'undefined' && DLG && DLG[n]) || n;
    if (window.PartDesign && Array.isArray(PartDesign.todo) && PartDesign.todo.includes(d)) return false;
    if (window.swDialogReady(d)) return true;
    if (!CAT || !CAT.dialogs || !Object.keys(CAT.dialogs).length) return true;
    return !!(CAT.dialogs[d] && window.swDialogReady(d));
  };
  window.swPrepMenu = items => (items || []).map(it => {
    if (!it || it.sep) return it;
    const raw = String(it.en || it.label || '');
    if (Array.isArray(it.children)) {
      const kids = window.swPrepMenu(it.children);
      const nonSep = kids.filter(c => c && !c.sep);
      const live = kids.filter(c => c && !c.sep && !c.gone);
      const allDis = !!it.dis || (nonSep.length > 0 && nonSep.every(c => c.dis || c.soonGrp));
      return Object.assign({}, it, { children: kids, soonGrp: allDis, gone: nonSep.length > 0 && live.length === 0 });
    }
    if (it.keepOn) return Object.assign({}, it, { dis: false });
    if (typeof it.fn === 'function') { const un = !!(it.fn._unready || isUnreadyLabel(raw)); return Object.assign({}, it, { dis: !!(it.dis || un), gone: un }); }
    if (it.wb) return Object.assign({}, it, { dis: !!it.dis });
    if (isUnreadyLabel(raw)) return Object.assign({}, it, { dis: true, gone: true });
    if (hasMenuEntry(raw) || (window.SWKeys && SWKeys.hasHook && SWKeys.hasHook(raw))) return Object.assign({}, it, { dis: false });
    if (it.dis) return it.keepDim ? it : Object.assign({}, it, { gone: true });   // 메뉴 자료(dialogs.json)에 dis 로 적힌 줄 = 기능 없음 → 뺌. 안내 글 줄은 keepDim
    if (it.cmd) return Object.assign({}, it, { dis: false });
    if (it.act && ACT[it.act] && !ACT[it.act]._unready) return Object.assign({}, it, { dis: false });
    if (it.dialog && window.swDialogReady(it.dialog, raw)) return Object.assign({}, it, { dis: false });
    return Object.assign({}, it, { dis: true, gone: true });
  });
  /* V233.106 대표님 12/25 "안 쓰는 흐린 기능은 이제 없애도 됨": 기능이 없어 늘 흐리던 줄(gone)은 메뉴에서 뺀다.
     고른 것이 없어 잠깐 흐린 줄(fn 이 있는 줄·keepDim)은 그대로 흐리게 둔다. 빠진 뒤 겹치거나 끝에 남은 구분선도 정리 */
  window.swTidyMenu = list => {
    const out = [];
    (list || []).forEach(it => {
      if (!it) return;
      if (it.sep) { if (out.length && !out[out.length - 1].sep) out.push(it); return; }
      if (it.gone) return;
      out.push(Array.isArray(it.children) ? Object.assign({}, it, { children: window.swTidyMenu(it.children) }) : it);
    });
    while (out.length && out[out.length - 1].sep) out.pop();
    return out;
  };
  // Edit 메뉴의 "○○ object": 메뉴 자료에는 'Pad.1 object' 로 고정되어 있어 고른 것의 이름과 명령으로 바꾼다 (12/02 코디네이터 요청)
  window.swObjectItem = it => {
    const id = N && N.sel, f = id != null && findNode(id);
    const name = f ? String(f.n.label || '') : '';
    if (id == null || !name) return Object.assign({}, it, { label: 'Selected object', children: null, dis: true, keepDim: true });
    const def = () => { const g = N.ext && N.ext.gsd && N.ext.gsd.items, gi = g && g.find(i => i.id === id && i.def && i.t !== 'sketch');
      if (gi && window.GSD && GSD.open) return GSD.open(gi.def.k, gi); cmd('EditFeature', id); };
    return { label: name + ' object', children: [{ label: 'Definition...', key: 'E', fn: def }] };
  };
  window.menuCmd = it => {
    const raw = String((it && (it.en || it.label)) || ''), base = raw.replace(/ ✓$/, ''), clean = base.replace(/\.\.\.$/, '');
    if (S.wb === 'sk' && SK_ACT[clean] && typeof ACT[SK_ACT[clean]] === 'function') { ACT[SK_ACT[clean]](); return true; }
    if (it.cmd && !MENU[raw] && !MENU[base]) { (window.SW && SW.cmd || cmd)(it.cmd, it.arg); return true; }
    const c = MENU[raw] || MENU[base] || (it.dialog && MDLG[it.dialog]); if (!c) return false; typeof c === 'function' ? c(it) : cmd(c); return true;
  };
  window.runMenuItem = it => { if (window.menuCmd(it)) return true; if (it.dialog) openDlg(it.dialog); else say(it.label.replace(/\.\.\.$/, '') + (it.info ? ' : ' + it.info : '')); return true; };   // keys.js(단축키)가 부른다. false 면 원래 동작
  // 작업대 모듈(asm.js·part.js·gsd.js·draft.js)이 쓰는 공통 창구 (46번 안내서)
  // 메뉴·아이콘의 Hide/Show: 트리에서 고른 줄(여러 개 포함)을 감추거나 보인다
  const hideSel = () => { const ids = MULTI.length ? MULTI.map(m => m.id) : ONE ? [ONE.id] : N && N.sel != null ? [N.sel] : []; send({ t: 'hide', ids }); };
  MENU['Hide/Show'] = hideSel;
  const subs = [], picks = [];
  window.nativePick = p => {
    if (p && p.kind && typeof p.feature === 'number' && toolOn(N)) { if (!trailOn) { TRAIL.length = 0; trailKeep = false; trailOn = true; } trailPush(p.feature); }   // V233.11 꼭짓점처럼 엔진 선택(sel)을 안 바꾸는 찍기도 트리에 불
    if (p && (p.kind === 'edge' || p.kind === 'face' || p.kind === 'vertex' || p.kind === 'sketch_point')) {
      // Ctrl+면 찍기: 그 면의 피처(바디)를 함께 고른 목록에 더한다 — Space·Hide/Show·Boolean 이 여러 개에 듣게 (스케치 검수 H-1, 12/02)
      if (p.kind === 'face' && add3d && p.add && typeof p.feature === 'number' && !MULTI.some(m => m.id === p.feature)) {
        const f = findNode(p.feature); MULTI.push(f ? { id: f.n.id, label: f.n.label, k: f.n.k } : { id: p.feature, label: '#' + p.feature, k: 'feat' });
        setTimeout(() => { tree(); multiSay(); syncSel(); }, 60);
      }
      add3d = false;
      if (p.kind === 'edge') MULTI.length = 0;
    } else if (p && Array.isArray(p.ids)) {
      add3d = false;
      MULTI.length = 0;
      if (p.ids.length > 1) {
        p.ids.forEach(id => {
          const f = findNode(id);
          MULTI.push(f ? { id: f.n.id, label: f.n.label, k: f.n.k } : { id, label: '#' + id, k: 'feat' });
        });
      }
      tree();
    }
    LASTPICK = p && p.kind ? p : null;
    picks.slice().forEach(fn => { try { fn(p); } catch (e) { console.warn(e); } });
  };   // 3D 에서 방금 찍은 것
  // 그래픽 속성(기획서 61번 4.3): 트리·3D 오른쪽 단추 Properties / Reset Properties, Alt+Enter, Graphic Properties 막대가 파트 웹 창구(PartDesign.properties·graphic·graphicReset)를 부른다
  let LASTPICK = null;
  const gpOk = () => !!(window.PartDesign && PartDesign.properties);
  const gpProps = t => { if (gpOk()) PartDesign.properties(t == null ? null : t); };
  // 지금 고른 것: 3D 에서 방금 찍은 면이면 {feature, face}, 아니면 트리에서 고른 줄 {id, k}(여럿이면 배열), 없으면 null
  const gpTarget = () => { if (LASTPICK && LASTPICK.kind === 'face' && LASTPICK.feature != null) return { feature: LASTPICK.feature, face: LASTPICK.face != null ? LASTPICK.face : LASTPICK.name };
    if (MULTI.length > 1) return MULTI.map(m => ({ id: m.id, k: m.k })); if (MULTI.length === 1) return { id: MULTI[0].id, k: MULTI[0].k }; if (ONE) return { id: ONE.id, k: ONE.k };
    const sid = N && N.sel; return sid != null ? { id: sid, k: 'feat' } : null; };
  const GPP = {};   // V233 작업대별 그래픽 속성 창구 (drw·sk 가 등록; 없으면 3D 파트 속성)
  window.swGraphic = { provide: (wb, p) => { GPP[wb] = p; if (typeof gpDim === 'function') gpDim(); }, provider: wb => GPP[wb] || null, ok: gpOk, target: gpTarget, props: () => gpProps(gpTarget()), reset: () => { if (window.PartDesign && PartDesign.graphicReset) PartDesign.graphicReset(gpTarget()); },
    apply: a => { if (window.PartDesign && PartDesign.graphic) PartDesign.graphic(Object.assign({ target: gpTarget() }, a)); } };
  document.addEventListener('keydown', e => { if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'Enter' && gpOk() && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) { e.preventDefault(); e.stopPropagation(); window.swGraphic.props(); } }, true);
  window.SW = {
    hideSelection: hideSel,
    onPick: fn => { picks.push(fn); return () => { const i = picks.indexOf(fn); if (i >= 0) picks.splice(i, 1); }; },   // 3D 클릭마다 {kind:'face'|'edge'|'line'|'sketch_line'|'point'|'plane', feature, name, face, sketch, a:[x,y,z], b:[x,y,z]}. 돌려주는 함수를 부르면 구독 해제
    native: true, send, cmd,
    state: () => N,                                  // 엔진이 마지막으로 보낸 상태 (N.ext.asm 처럼 모듈 상태 포함)
    onState: fn => subs.push(fn),                    // 상태가 올 때마다 불림
    rowHook: (r, n) => rowHook(r, n),
    trailHas: n => trailHas(n), trail: () => TRAIL.slice(),   // V233.11 두 개 고르는 동안 찍은 것(마지막 둘) — 다른 모듈 트리도 불 켤 때
    pickFile, pickInputMany, insertComponents, download, b64, openFile, CAD3D, CAD2D, open2D, OPENACC, sniff, catiaFix, known, openList, acceptFor, saveAsk, saveFile, saveNative, fileHandles: HANDLES, fsOk: FS_OK, savePicker, fileTypes,   // V233: download 는 기억한 파일이면 덮어씀, saveAsk() 뒤 한 번은 다시 물음
         // 파일 고르기 Promise<{name,u8}|null>, 내려받기(name,mime,u8|b64), 3D 파일 열기 openFile('open'|'component')
    select: (n, add) => { if (!add) MULTI.length = 0; if (n && !MULTI.some(m => m.id === n.id)) MULTI.push({ id: n.id, label: n.label, k: n.k }); },   // 선택 목록에 넣기(다른 모듈의 트리용)
    selection: () => MULTI.map(m => Object.assign({}, m)),   // 트리 다중 선택 목록 [{id,label,k}] (PartBody 의 id 는 'g:PartBody')
    clearSelection: () => { const had = MULTI.length > 1; MULTI.length = 0; tree(); if (had) syncSel(); },
    icons: map => Object.assign(ACT, map),           // 아이콘 이름 → 함수
    menus: map => Object.assign(MENU, map),          // 메뉴 글자 → 명령 이름 또는 함수
    dialogs: map => Object.assign(MDLG, map),        // 메뉴·아이콘의 대화상자 id → 명령 이름 또는 함수
  };
  const setWBOld = window.setWB;
  window.setWB = (k, m) => {
    // 문서가 하나도 없을 때 작업대를 누르면 그 작업대의 새 문서부터 만든다(Assembly = 빈 Product, Part·GSD·Sketch = 새 Part)
    if (N && !N.docs.length && k !== 'drw' && WB_OF[k] || (N && !N.docs.length && k === 'sk')) cmd(k === 'asm' ? 'NewProduct' : 'NewDocument');
    if (k === 'sk') { if (!(N && N.wb === 'sk')) cmd('SketchCommand'); return; }   // 스케치는 엔진이 들어간 뒤에 화면이 따라간다 (45번)
    if (N && N.wb === 'sk') cmd('ExitSketcher');
    if (WB_OF[k] && !(N && N.wb === k)) cmd('SetWorkbench', WB_OF[k]);
    setWBOld(k, m); tell3d();
  };
  $('#power').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { cmd('PowerCommand', e.target.value.trim()); e.target.value = ''; } };

  // 6) 트리: 엔진의 실제 문서로 그린다
  window.treeData = () => (window.SWWEB && SWWEB.dead ? { id: 'doc', label: '엔진이 꺼졌습니다 — 페이지를 새로 고쳐 주세요', k: 'part' } : (N && N.tree) || { id: 'doc', label: '(문서 없음)', k: 'part' });
  window.tree = () => {
    const box = $('#tree'); box.hidden = !S.treeOn; box.innerHTML = '';
    const walk = n => {
      const li = el('li'), kids = n.c || [], open = /^chs:/.test(String(n.id)) ? S.closed[n.id] === false : !S.closed[n.id], real = typeof n.id === 'number';
      const r = el('div', `row k-${n.k}${(ONE ? ONE.id === n.id : N && N.sel === n.id) ? ' sel' : ''}${n.hid ? ' hid' : ''}${(N && N.inwork === n.id) || n.inwork ? ' inwork' : ''}`,
        `<span class="tw">${kids.length ? (open ? '−' : '+') : ''}</span><span class="gl">${GLYPH[n.k] || ''}</span><span class="nm">${esc(n.label)}</span>`);
      r.querySelector('.tw').onclick = e => { e.stopPropagation(); S.closed[n.id] = open; tree(); };
      if (MULTI.some(m => m.id === n.id) || trailHas(n)) r.classList.add('sel');
      r.onclick = e => {
        // Alt 또는 Ctrl 을 누른 채 누르면 여러 개를 함께 고른다(모든 작업대 트리 공통)
        if (e.altKey || e.ctrlKey || e.metaKey) { e.preventDefault(); return multiToggle(n); }
        if (/^chs:/.test(String(n.id))) { S.closed[n.id] = open; tree(); return; }   // 연속선 묶음 줄: 누르면 접기·펼치기
        const chm = /^ch:(\d+):(\d+)$/.exec(String(n.id));
        if (chm) { e.preventDefault(); cmd('SelectEdgeChain', { f: +chm[1], i: +chm[2], add: !!(e.shiftKey) }); return; }   // 연속선 줄: 그 연속선 전체를 3D 에서 고름
        LASTPICK = null; MULTI.length = 0; ONE = real ? null : { id: n.id, label: n.label, k: n.k };
        if (real) cmd('SelectFeature', n.id); else { cmd('SelectFeatures', { ids: /^g:/.test(String(n.id)) ? (n.c || []).filter(c => typeof c.id === 'number').map(c => c.id) : [] }); say('선택됨: ' + n.label); tree(); }   // 묶음 줄: 안의 것을 모두 3D 에서 물들인다. 그 밖의 줄: 이전 강조를 푼다
      };
      r.ondblclick = () => { if (real) cmd('EditFeature', n.id); };
      r.oncontextmenu = e => {
        e.preventDefault(); closeMenus();
        if (bodies2() && (MULTI.some(m => m.id === n.id) || pickedBodies().some(b => b.id === n.id))) return multiMenu(e);
        const hideIt = () => { const many = MULTI.length > 1 && MULTI.some(m => m.id === n.id); if (!many && real && n.k !== 'body' && n.k !== 'gset') return cmd('ToggleFeatureVisibility', n.id); send({ t: 'hide', ids: many ? MULTI.map(m => m.id) : [n.id] }); };
        if (!real) return popMenu([{ label: 'Reframe On', key: 'R', fn: () => cmd('FitAll') }].concat(/^g:(PartBody|GeometricalSet)$/.test(n.id) ? [{ label: 'Hide/Show', key: 'H', fn: hideIt }] : []).concat(n.id === 'g:PartBody' ? [{ label: 'Define In Work Object', key: 'W', fn: () => cmd('DefineInWorkObject', 0) }] : []), e.clientX, e.clientY);
        if (!(MULTI.length > 1 && MULTI.some(m => m.id === n.id))) cmd('SelectFeature', n.id);
        popMenu([{ label: 'Center graph', fn: () => r.scrollIntoView({ block: 'center' }) },
          { label: 'Reframe On', key: 'R', fn: () => cmd('FitAll') },
          { label: 'Hide/Show', key: 'H', fn: hideIt },
          { label: 'Properties', shortcut: 'Alt+Enter', dis: !gpOk(), fn: () => gpProps({ id: n.id, k: n.k }) },
          { label: 'Define In Work Object', key: 'W', fn: () => cmd('DefineInWorkObject', n.id) },
          { sep: true },
          { label: 'Delete', key: 'D', shortcut: 'Del', fn: () => cmd('DeleteFeature', n.id) },
          ...(n.k === 'body' && window.PartDesign && PartDesign.moveBody ? [{ sep: true }, { label: 'Move Up in Tree', shortcut: '↑', fn: () => send({ t: 'part', op: 'moveBody', body: typeof n.id === 'number' ? n.id : 0, dir: -1, end: false }) }, { label: 'Move Down in Tree', shortcut: '↓', fn: () => send({ t: 'part', op: 'moveBody', body: typeof n.id === 'number' ? n.id : 0, dir: 1, end: false }) }] : []),
          ...(window.SWMaterial && SWMaterial.dialog ? [{ sep: true }, { label: 'Apply Material...', fn: () => SWMaterial.dialog(n.k === 'body' && typeof n.id === 'number' ? 'body:' + n.id : 'doc') }] : []),   // V233 소재 적용: 바디 줄이면 그 바디, 아니면 문서
          // 링크 달린 붙여넣기 사본(Solid.N, 기획서 111): 원본과의 링크를 끊는다
          ...((L => (L && window.PartDesign && PartDesign.isolateLink ? [{ sep: true }, { label: 'Isolate', fn: () => PartDesign.isolateLink(L.feature) }] : []))(((N && N.ext && N.ext.part && N.ext.part.bodyLinks) || []).find(l => l.feature === n.id || l.body === n.id))),
          { sep: true }, { label: n.label + ' object', children: [{ label: 'Definition...', key: 'E', fn: () => {
            const gItems = N && N.ext && N.ext.gsd && N.ext.gsd.items;
            const gIt = gItems && gItems.find(i => i.id === n.id && i.def && i.t !== 'sketch');
            if (gIt && window.GSD && GSD.open) return GSD.open(gIt.def.k, gIt);
            cmd('EditFeature', n.id);
          } }, { label: 'Reset Properties', dis: !gpOk(), fn: () => PartDesign.graphicReset({ id: n.id, k: n.k }) }]
            .concat(n.k === 'body' && !n.used ? [{ sep: true }].concat(['Assemble', 'Add', 'Remove', 'Intersect'].map(op => ({ label: op + '...', fn: () => (window.PartDesign && PartDesign.boolean ? PartDesign.boolean(op, n.id) : cmd('ApplyBoolean', { op, target: 0, tool: n.id, snap: null })) }))) : []) },], e.clientX, e.clientY);
      };
      li.append(r);
      if (kids.length && open) { const ul = el('ul'); kids.forEach(c => ul.append(walk(c))); li.append(ul); }
      return li;
    };
    const ul = el('ul'); ul.append(walk(treeData())); box.append(ul);
  };

  // 7) 문서 탭
  // 탭·칸의 × : Product 부품 Part 는 탭만 접고(부품은 그대로), 그 밖의 문서는 닫는다
  const closeDocTab = i => { if (!N || !N.docs || N.docs[i] == null) return; const name = N.docs[i], own = N.docOwner && N.docOwner[i] != null;
    delete TILE.snaps[name];
    if (own) { OPENED.delete(name); if (i === N.active && !(N.ext && N.ext.asm && N.ext.asm.ctx)) cmd('ActivateDocument', N.docOwner[i]); else { TILE.sig = ''; tabs(); } }
    else closeAsk(i); };
  // ── 닫을 때 저장 묻기 · Save All (대표 12/05: 바뀐 것이 있으면 그냥 닫지 말고 항상 묻기, Product 는 하부 파일까지 한꺼번에) ──
  const enS = () => !!(window.SWLang && !SWLang.ko);
  const groupOf = i => [i].concat((N.docs || []).map((_, j) => j).filter(j => (N.docOwner || [])[j] === i));   // Product 면 그 부품 문서들도
  const dirtyIn = i => { const g = groupOf(i).filter(j => N.docDirty && N.docDirty[j]), AF = window.swAsmFiles;   // 로봇 셀만 바뀐 Product 도 저장을 묻게 (swAsmFiles.extrasDirty)
    try { if ((N.docKinds || [])[i] === 'prod' && !g.includes(i) && AF && AF.extrasDirty && AF.extrasDirty()) g.push(i); } catch (e) {} return g; };
  const waitFor = (ok, ms) => new Promise(r => { const t0 = Date.now(); (function w() { if (ok()) return r(true); if (Date.now() - t0 > ms) return r(false); setTimeout(w, 120); })(); });
  // 문서 하나를 자체 포맷으로 저장 (Product 는 부품을 한 파일에 묶음). 그 문서로 가서 저장하고, 엔진이 "저장됨"으로 볼 때까지 기다림
  const saveOne = async name => { let i = N.docs.indexOf(name); if (i < 0) return false;
    if (i !== N.active || (N.ext && N.ext.asm && N.ext.asm.ctx)) { cmd('ActivateDocument', i); if (!await waitFor(() => N.docs[N.active] === name && !(N.ext && N.ext.asm && N.ext.asm.ctx), 4000)) return false; await new Promise(r => setTimeout(r, 250)); }
    i = N.docs.indexOf(name);
    const kd = (N.docKinds || [])[i], AF = window.swAsmFiles;
    if (kd === 'drw') send({ t: 'draft', c: 'export', fmt: 'swd' });
    else if (kd === 'prod') {   // 부품 파일을 따로 둔(링크) 조립은 바뀐 부품 파일 + Product 로, 아니면 한 파일에 묶어서 (어셈블리 창구)
      let linked = false; try { linked = !!(AF && AF.linked && AF.linked()); } catch (e) {}
      let done = false; if (AF && AF.saveQuiet) { try { done = !!(await AF.saveQuiet()); } catch (e) {} }   // V233: 닫기 전 저장은 창 없이 (바뀐 부품 + Product + 로봇 셀)
      if (!done && linked) { try { done = AF.saveAll() !== false; } catch (e) {} }
      if (!done && AF && AF.save) { try { done = AF.save() !== false; } catch (e) {} }   // V233: 어셈블리 저장 길(로봇 셀 extras 까지 같이)
      if (!done) send({ t: 'asm', op: 'saveDocs', items: [{ name, file: name.replace(/\.Product_SW$/i, '') + '.Product_SW' }], pack: true, single: true }); }
    else send({ t: 'save', ext: 'native' });
    return waitFor(() => { const k = N.docs.indexOf(name); return k >= 0 && !dirtyIn(k).length; }, 15000); };
  const saveAll = async () => { if (!N || !N.docs || !N.docs.length) return say(enS() ? 'Save All: no document' : 'Save All: 열린 문서가 없습니다');
    const home = N.docs[N.active], names = N.docs.filter((_, i) => (N.docOwner || [])[i] == null && dirtyIn(i).length);
    if (!names.length) return say(enS() ? 'Save All: nothing has changed since the last save' : 'Save All: 저장한 뒤 바뀐 문서가 없습니다');
    const bad = []; for (const n of names) { say((enS() ? 'Saving ' : '저장하는 중: ') + n); if (!await saveOne(n)) bad.push(n); }
    const hi = N.docs.indexOf(home); if (hi >= 0 && hi !== N.active) cmd('ActivateDocument', hi);
    setTimeout(() => say(bad.length ? (enS() ? 'Save All: could not save ' : 'Save All: 저장하지 못함 — ') + bad.join(', ') : (enS() ? 'Save All: saved ' : 'Save All: 저장함 — ') + names.join(', ')), 300); };
  const closeAsk = i => { const name = N.docs[i], ch = dirtyIn(i).map(j => N.docs[j]);
    if (!ch.length || typeof win !== 'function') return cmd('CloseDocument', i);
    const d = win(enS() ? 'Close' : '닫기 (Close)', false); d.id = 'dlg-closeask';
    const parts = ch.filter(n => n !== name);
    const body = el('div', 'db', `<p style="margin:2px 0 8px"><b>${esc(name)}</b> — ${enS() ? 'Save changes before closing?' : '변경 사항을 저장할까요?'}</p>` +
      (parts.length ? `<p style="margin:0 0 6px;color:var(--ink-2)">${enS() ? 'Changed parts under it (saved together in one file):' : '함께 바뀐 하부 부품 (한 파일에 같이 저장):'} ${parts.map(esc).join(', ')}</p>` : '') +
      `<small style="color:var(--ink-2)">${enS() ? 'The file is downloaded in the Starworks format.' : '자체 포맷 파일로 내려받습니다.'}</small>`);
    const bt = el('div', 'bt'), mk = (t, c) => el('button', '', `<i style="background:var(--${c})"></i>${t}`);
    const y = mk(enS() ? 'Save' : '저장', 'ok'), n = mk(enS() ? "Don't Save" : '저장 안 함', 'cancel'), c = mk(enS() ? 'Cancel' : '취소', 'cancel');
    y.dataset.a = 'save'; n.dataset.a = 'nosave'; c.dataset.a = 'cancel';
    const close = () => { const k = N.docs.indexOf(name); if (k >= 0) cmd('CloseDocument', k); };
    y.onclick = async () => { d.remove(); say((enS() ? 'Saving ' : '저장하는 중: ') + name); if (await saveOne(name)) close(); else say(enS() ? 'Could not save, so the document was not closed: ' + name : '저장하지 못해 닫지 않았습니다: ' + name); };
    n.onclick = () => { d.remove(); close(); }; c.onclick = () => d.remove();
    bt.append(y, n, c); d.append(body, bt); };
  window.SWDocs = { close: closeDocTab, saveAll, dirty: () => (N && N.docDirty || []).slice() };
  addEventListener('beforeunload', e => { if (N && N.docDirty && N.docDirty.some(Boolean) && !navigator.webdriver) { e.preventDefault(); e.returnValue = ''; } });
  const OPENED = new Set();   // 탭으로 올라와 있는 Product 부품 Part 이름
  const tabs = () => {
    const bar = $('#tabbar'); bar.querySelectorAll('.doctab.ntab').forEach(x => x.remove()); const o = $('#docname'); if (o) o.parentNode.style.display = 'none';
    const first = bar.firstChild, docs = N && N.docs.length ? N.docs : ['(문서 없음)'];
    docs.forEach((name, i) => {
      const on = !N || i === N.active, t = el('div', 'doctab ntab' + (on ? '' : ' off'),
        `<img alt="" src="icons/${WB[S.wb].icon}.svg"><span>${esc(name)}</span>` + (N && N.docs.length ? '<span class="x">×</span>' : ''));
      t.onclick = () => { if (N && !on) cmd('ActivateDocument', i); };
      const own = N && N.docOwner && N.docOwner[i] != null;
      // Product 의 부품인 Part: 한 번도 연 적이 없으면 탭을 내지 않는다(대표 12/05). 한 번 열거나 고친 것은 탭이 계속 남는다(대표 12/05 "지우지 말고 옆에 탭으로 계속") — × 는 탭만 접고 부품은 그대로
      if (own && i === N.active && !(N.ext && N.ext.asm && N.ext.asm.ctx)) OPENED.add(name);
      const x = t.querySelector('.x'); if (x) x.onclick = e => { e.stopPropagation(); closeDocTab(i); };
      if (own) t.classList.add(OPENED.has(name) ? 'kept' : 'owned');   // kept: 어셈블리 쪽이 줄 모양으로 감춰도 보이게
      bar.insertBefore(t, first);
    });
    tileRender();
  };

  // 7b) Window 메뉴: 여러 문서를 가로·세로로 나란히, 또는 겹쳐 보기 (대표 12/05). 엔진 화면은 하나라 지금 문서의 칸만 살아 있고, 나머지 칸은 마지막으로 본 그림이다. 칸을 누르면 그 문서로 간다
  const TILE = { mode: null, snaps: {}, hold: 0, sig: '', act: -1, next: 0 };
  const enT = () => !!(window.SWLang && SWLang.lang === 'en');
  { const c = document.createElement('style'); c.textContent = '.doctab.owned{display:none!important}.doctab.kept{display:flex!important}' +
    '#tilewrap{flex:1;min-width:0;min-height:0;position:relative;display:none;background:#56607a;overflow:hidden}#main.tiled{position:relative}#main.tiled #tilewrap{display:block}#main.tiled #view{position:absolute;flex:none}' +
    '.swtile{position:absolute;box-sizing:border-box;border:1px solid #2b3a67;background:#6f86b5;overflow:hidden;display:flex;flex-direction:column}' +
    '.swtile .th{height:22px;flex:none;display:flex;align-items:center;gap:6px;padding:0 8px;font-size:12px;background:#dfe5ef;color:#34405a;cursor:pointer;white-space:nowrap;overflow:hidden}.swtile.on .th{background:#1e3a8a;color:#fff;cursor:default}.swtile .th .x{margin-left:auto;padding:0 4px;cursor:pointer;font-size:14px;opacity:.75}.swtile .th .x:hover{opacity:1}' +
    '.swtile .tb{flex:1;min-height:0;position:relative;cursor:pointer}.swtile .tb img{width:100%;height:100%;object-fit:cover;display:block}.swtile .tb .ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;opacity:.9;text-align:center;line-height:1.6}';
    document.head.append(c); }
  const tileWrap = document.createElement('div'); tileWrap.id = 'tilewrap';
  const tileDocs = () => { if (!N || !N.docs) return []; const ctx = N.ext && N.ext.asm && N.ext.asm.ctx, own = N.docOwner || [];
    const act = ctx ? N.docs.indexOf(ctx.product) : N.active;
    // 나란히 보기의 칸 = 위 탭 줄에 보이는 문서만 (대표 12/05: 숨은 Product 부품을 칸으로 만들지 말 것)
    return N.docs.map((name, i) => ({ name, i, on: i === act, part: own[i] != null })).filter(d => d.on || own[d.i] == null || OPENED.has(d.name)); };
  const goDoc = i => { const ctx = N && N.ext && N.ext.asm && N.ext.asm.ctx;
    if (ctx && N && i === N.active) { const pi = N.docs.indexOf(ctx.product); if (pi >= 0) cmd('ActivateDocument', pi); return setTimeout(() => cmd('ActivateDocument', i), 120); }   // 제자리 편집 중인 파트를 따로 연다
    const tab = [...document.querySelectorAll('#tabbar .doctab.ntab:not(.asmfocus)')][i]; if (tab) tab.click(); else cmd('ActivateDocument', i); };
  // 나란히 보기를 켜면 아직 그림이 없는 문서를 한 번씩 돌아 그림을 받아 둔다 (끝나면 처음 문서로)
  const tilePrime = async () => { if (TILE.priming || !TILE.mode || !N) return; TILE.priming = true;
    try { const home = tileDocs().find(d => d.on), wait = ms => new Promise(r => setTimeout(r, ms));
      for (const d of tileDocs()) { if (!TILE.mode) break; if (TILE.snaps[d.name] || d.on) continue; goDoc(d.i);
        for (let k = 0; k < 14 && !TILE.snaps[d.name]; k++) await wait(150); }
      if (home && TILE.mode) { const cur = tileDocs().find(d => d.on); if (!cur || cur.i !== home.i) goDoc(home.i); }
    } finally { TILE.priming = false; } };
  const tileRender = () => {
    const main = $('#main'), view = $('#view'); if (!main || !view) return;
    const docs = TILE.mode ? tileDocs() : [];
    if (!TILE.mode || !docs.length) {
      if (main.classList.contains('tiled')) { main.classList.remove('tiled'); ['left', 'top', 'width', 'height', 'z-index'].forEach(k => view.style.removeProperty(k)); tileWrap.innerHTML = ''; TILE.sig = ''; dispatchEvent(new Event('resize')); }
      return; }
    if (!tileWrap.parentNode) { main.insertBefore(tileWrap, view); new ResizeObserver(() => { TILE.sig = ''; tileRender(); }).observe(tileWrap); }
    main.classList.add('tiled');
    if (N.active !== TILE.act) { TILE.act = N.active; TILE.hold = Date.now() + 350; }
    const R = tileWrap.getBoundingClientRect(), M = main.getBoundingClientRect(), n = docs.length, W = R.width, H = R.height;
    const sig = [TILE.mode, enT(), Math.round(W), Math.round(H), docs.map(d => d.name + (d.on ? '*' : '') + (TILE.snaps[d.name] ? TILE.snaps[d.name].length : 0)).join('|')].join('/');
    if (sig === TILE.sig || W < 60 || H < 60) return; TILE.sig = sig;
    const rect = new Map();
    if (TILE.mode === 'c') { const k = 26, w = Math.max(160, W - k * (n - 1)), h = Math.max(120, H - k * (n - 1)); docs.filter(d => !d.on).concat(docs.filter(d => d.on)).forEach((d, j) => rect.set(d.i, [j * k, j * k, w, h, j + 1])); }
    else if (n > 1 && N.docKinds && docs.filter(d => N.docKinds[d.i] === 'drw').length === 1) {   // 도면 하나 + 3D: 도면 칸은 넓게, 3D 칸은 옆(아래)에 나란히 (대표 12/05)
      const dr = docs.find(d => N.docKinds[d.i] === 'drw'), rest = docs.filter(d => d !== dr), m = rest.length, f = .64;
      if (TILE.mode === 'v') { rect.set(dr.i, [W * (1 - f), 0, W * f, H, 1]); rest.forEach((d, j) => rect.set(d.i, [0, j * H / m, W * (1 - f), H / m, 1])); }
      else { rect.set(dr.i, [0, 0, W, H * f, 1]); rest.forEach((d, j) => rect.set(d.i, [j * W / m, H * f, W / m, H * (1 - f), 1])); } }
    else { const a = n > 3 ? Math.ceil(Math.sqrt(n)) : n, b = n > 3 ? Math.ceil(n / a) : 1;
      docs.forEach((d, j) => { const u = j % a, v = Math.floor(j / a); rect.set(d.i, TILE.mode === 'h' ? [v * W / b, u * H / a, W / b, H / a, 1] : [u * W / a, v * H / b, W / a, H / b, 1]); }); }
    tileWrap.innerHTML = '';
    docs.forEach(d => { const [x, y, w, h, z] = rect.get(d.i);
      const t = el('div', 'swtile' + (d.on ? ' on' : ''), `<div class="th"><span>${esc(d.name)}</span><span class="x" title="${enT() ? 'Close this window' : '이 창 닫기'}">×</span></div><div class="tb"></div>`);
      t.querySelector('.th .x').onclick = e => { e.stopPropagation(); closeDocTab(d.i); };
      t.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z}`;
      if (d.on) { view.style.left = (R.left - M.left + x + 1) + 'px'; view.style.top = (R.top - M.top + y + 23) + 'px'; view.style.width = Math.max(40, w - 2) + 'px'; view.style.height = Math.max(40, h - 24) + 'px'; view.style.zIndex = n + 2; }
      else { const sn = TILE.snaps[d.name]; t.querySelector('.tb').innerHTML = sn ? `<img alt="" src="${sn}">` : `<div class="ph">${esc(d.name)}<br>${enT() ? 'Click to work in this document' : '누르면 이 문서로 갑니다'}</div>`;
        t.title = enT() ? 'Click to work in this document (the picture is the last view)' : '누르면 이 문서로 갑니다 (그림은 마지막으로 본 화면)'; t.onclick = () => goDoc(d.i); }
      tileWrap.append(t); });
    requestAnimationFrame(() => dispatchEvent(new Event('resize')));
  };
  // 지금 문서의 화면을 작게 찍어 둔다. 캔버스는 그린 그 프레임에만 읽히므로, 빈 그림이면 버리고 앞의 것을 둔다
  const snapCv = document.createElement('canvas'), snapG = snapCv.getContext('2d', { willReadFrequently: true });
  const hasInk = c => { try { snapG.clearRect(0, 0, snapCv.width, snapCv.height); snapG.drawImage(c, 0, 0, snapCv.width, snapCv.height); const d = snapG.getImageData(0, 0, snapCv.width, snapCv.height).data; for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] && d[i] + d[i + 1] + d[i + 2] > 24) return true; } catch (e) {} return false; };   // 투명하거나 온통 검은 그림은 빈 것으로 본다 (WebGPU 는 그린 프레임 밖에서 검게 읽힘)
  const tileSnap = () => {
    requestAnimationFrame(tileSnap);
    const now = Date.now(); if (!TILE.mode || !N || now < TILE.hold || now < TILE.next) return;
    const view = $('#view'), r = view.getBoundingClientRect(), d = tileDocs().find(d => d.on); if (!d || r.width < 40 || r.height < 40) return;
    const w = 480, h = Math.max(40, Math.round(w * r.height / r.width)); snapCv.width = w; snapCv.height = h;
    const gl = $('#gl'), cv = $('#cv'), two = WB[S.wb] && WB[S.wb].mode !== '3d';
    const kd = N.docKinds && N.docKinds[d.i]; if (kd && (kd === 'drw') !== !!two && S.wb !== 'rb') return;   // 문서와 화면이 아직 안 맞는 순간(3D 문서인데 도면 화면)은 찍지 않는다
    const a = !!(gl && gl.width && hasInk(gl)), b = !!(cv && cv.width && hasInk(cv));
    if (!(a || (two && b))) { if (!TILE.snaps[d.name] && now > (TILE.kick || 0)) { TILE.kick = now + 300; send({ t: 'drag', dx: 0, dy: 0, buttons: 1, ts: performance.now() }); } return; }   // 엔진은 바뀔 때만 그리므로, 그림이 아직 없으면 한 번 더 그리게 한다
    snapG.fillStyle = getComputedStyle(view).backgroundColor || '#6f86b5'; snapG.fillRect(0, 0, w, h); if (a) snapG.drawImage(gl, 0, 0, w, h); if (b) snapG.drawImage(cv, 0, 0, w, h);
    try { TILE.snaps[d.name] = snapCv.toDataURL('image/jpeg', .72); TILE.next = now + 700; } catch (e) {}
  };
  // 엔진의 그리기 고리보다 뒤에 돌아야 그 프레임의 그림을 읽는다: 엔진이 준비된 뒤에 고리를 건다
  { const go = () => (window.SWWEB && SWWEB.ready ? requestAnimationFrame(tileSnap) : setTimeout(go, 400)); go(); }
  window.SWTile = { set: m => { TILE.mode = m || null; TILE.sig = ''; tabs(); if (TILE.mode) setTimeout(tilePrime, 500); }, priming: () => !!TILE.priming, mode: () => TILE.mode, docs: tileDocs, snaps: () => Object.keys(TILE.snaps) };
  { const mi0 = window.menuItems;
    if (typeof mi0 === 'function') window.menuItems = n => { const items = mi0(n); if (n !== 'Window') return items;
      const docs = tileDocs(), set = m => () => SWTile.set(m);
      const newWin = () => { let k = null; const id = N && N.sel; (function w(x) { if (!x) return; if (x.id === id) k = x.k; (x.c || []).forEach(w); })(N && N.tree);
        if (id != null && k === 'inst') { if (N && (N.docKinds || [])[N.active] === 'prod') send({ t: 'asm', op: 'openNew', inst: +id }); else cmd('OpenInNewWindow', id); }
        else if (window.notice) notice(enT() ? 'Select a part in the assembly tree first: New Window opens that part alone. To see several documents at once, use Tile or Cascade.' : '조립 트리에서 부품을 먼저 고르세요: New Window 는 그 부품만 따로 엽니다. 여러 문서를 한꺼번에 보려면 Tile 이나 Cascade 를 쓰세요'); };
      return [{ label: 'New Window', fn: newWin }, { label: 'Tile Horizontally', fn: set('h') }, { label: 'Tile Vertically', fn: set('v') }, { label: 'Cascade', fn: set('c') }, { label: 'Tabs (Single Window)', dis: !TILE.mode, fn: set(null) },
        ...(docs.length ? [{ sep: true }] : []), ...docs.map((d, j) => ({ label: (d.on ? '✓ ' : '') + d.name, fn: () => goDoc(d.i) }))]; }; }

  // 8) 엔진 → 화면
  const lat = { n: 0, sum: 0, max: 0 };
  ACT.gsd_helix = () => ACT.Helix && ACT.Helix(); ACT.gsd_spiral = () => ACT.Spiral && ACT.Spiral();   // GSD 도구막대 단추 → gsd.js 의 동작
  let ONE = null;                                     // 그냥 눌러 고른 줄 가운데 엔진이 모르는 것(바디 줄 등)
  const MULTI = [];                                   // 트리에서 함께 고른 것들(Alt·Ctrl+누름)
  // V233.11 (대표 12/15 "두 개를 고를 때 첫째는 트리에 불이 들어오는데 둘째는 안 들어온다"): 창이 열려 있거나 조립 구속 명령 중에 찍은 것을
  // 마지막 둘까지 모아 트리에 함께 불을 켠다. 구속이 끝나면 다음 클릭까지 둘 다 켜 둔다. 선택 목록(MULTI)과는 따로라 Delete·Hide 에는 안 쓰임
  const TRAIL = []; let trailOn = false, trailKeep = false;
  const toolOn = s => !!document.querySelector('.dlg') || !!(s && s.ext && s.ext.asm && s.ext.asm.cmd);
  const trailHas = n => TRAIL.length > 1 && !!n && TRAIL.some(id => id === n.id || ((n.k === 'inst' || n.k === 'grp') && n.comp != null && id === n.comp));
  const trailPush = id => { if (id == null) return; const i = TRAIL.indexOf(id); if (i >= 0) TRAIL.splice(i, 1); TRAIL.push(id); while (TRAIL.length > 2) TRAIL.shift(); };
  const trailState = s => { const on = toolOn(s);
    if (on) { if (!trailOn) { TRAIL.length = 0; trailKeep = false; } trailPush(s.sel); }
    else if (trailOn && N0 && N0.ext && N0.ext.asm && N0.ext.asm.cmd && !(s.ext && s.ext.asm && s.ext.asm.cmd) && s.sel != null) { trailPush(s.sel); trailKeep = TRAIL.length > 1; if (!trailKeep) TRAIL.length = 0; }   // 구속이 방금 만들어짐: 두 부품 모두 켜 둠
    else if (!trailKeep) TRAIL.length = 0;
    trailOn = on; };
  const trailClear = () => { if (!TRAIL.length) return; TRAIL.length = 0; trailKeep = false; };
  let N0 = null;
  // 고른 것이 속한 바디: 바디 줄이면 그대로, Pad 같은 형상이면 트리에서 그것을 담은 바디
  const findNode = (id, n = window.treeData(), body = null) => { if (!n) return null; const b = n.k === 'body' ? n : body; if (n.id === id) return { n, body: b }; for (const c of n.c || []) { const r = findNode(id, c, b); if (r) return r; } return null; };
  const bodyOf = m => { const f = findNode(m.id); return f && f.body && (typeof f.body.id === 'number' || f.body.id === 'g:PartBody') ? { id: f.body.id, label: f.body.label, k: 'body' } : null; };
  const pickedBodies = () => { const out = []; MULTI.forEach(m => { const b = bodyOf(m); if (b && !out.some(o => o.id === b.id)) out.push(b); }); return out; };
  const bodies2 = () => pickedBodies().length === 2;
  const addSel = () => { if (ONE) { if (!MULTI.some(m => m.id === ONE.id)) MULTI.push(ONE); ONE = null; return; } if (N && N.sel != null && !MULTI.some(m => m.id === N.sel)) { const f = findNode(N.sel); MULTI.push(f ? { id: f.n.id, label: f.n.label, k: f.n.k } : { id: N.sel, label: '#' + N.sel, k: 'feat' }); } };   // 공용 트리에 없는 것(조립 트리의 부품 등)도 번호로 넣는다   // 먼저 그냥 눌러 고른 것도 목록에
  // 여러 개 고른 목록을 엔진에도 알려 3D 에서 모두 선택 색으로 (묶음 줄은 안의 피처로 풀어 보냄)
  const syncSel = () => { const ids = []; MULTI.forEach(m => { if (typeof m.id === 'number') ids.push(m.id); else { const f = findNode(m.id); (f && f.n.c || []).forEach(c => typeof c.id === 'number' && ids.push(c.id)); } }); if (ids.length > 1 || !MULTI.length) cmd('SelectFeatures', { ids }); };
  const multiSay = () => say(MULTI.length + '개 고름: ' + MULTI.map(m => m.label).join(', ') + (bodies2() ? ' — 오른쪽 단추로 Boolean' : ''));
  const multiToggle = n => { if (!MULTI.length) addSel(); const i = MULTI.findIndex(m => m.id === n.id); if (i >= 0) MULTI.splice(i, 1); else MULTI.push({ id: n.id, label: n.label, k: n.k }); window.tree(); multiSay(); syncSel(); };
  let add3d = false;
  const multiFrom3d = () => { if (!MULTI.length) addSel(); ONE = null; add3d = true; };   // 3D 에서 Ctrl·Alt+누름: 엔진이 찍은 것을 알려 주면 목록에 더한다
  const multiMenu = e => {
    const [A, B] = pickedBodies(), bid = m => (m.id === 'g:PartBody' ? 0 : m.id);
    const run = (op, main, sub) => { cmd('ApplyBoolean', { op, target: bid(main), tool: bid(sub), snap: null }); MULTI.length = 0; };
    const pair = op => [{ label: `메인: ${A.label}  ←  ${B.label}`, fn: () => run(op, A, B) }, { label: `메인: ${B.label}  ←  ${A.label}`, fn: () => run(op, B, A) }];
    const ops = ['Assemble', 'Add', 'Remove', 'Intersect'].map(op => ({ label: op, children: pair(op) }));
    closeMenus();
    const hs = MULTI.length > 1 ? [{ label: 'Hide/Show', key: 'H', fn: () => send({ t: 'hide', ids: MULTI.map(m => m.id) }) }, { sep: true }] : [];
    popMenu(hs.concat(window.PartDesign && PartDesign.boolean ? [{ label: 'Boolean Operations...', fn: () => PartDesign.boolean(null, bid(B), bid(A)) }, { sep: true }] : [{ label: 'Boolean Operations', dis: true, keepDim: true }, { sep: true }]).concat(ops), e.clientX, e.clientY);
  };
  // 다른 모듈이 그리는 트리(조립 트리 등)의 줄에도 같은 여러 개 고르기를 붙인다: 줄을 만든 뒤 SW.rowHook(r, n)
  const rowHook = (r, n) => {
    if (MULTI.some(m => m.id === n.id) || trailHas(n)) r.classList.add('sel');
    r.addEventListener('click', e => { if (e.altKey || e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); multiToggle(n); } else { MULTI.length = 0; ONE = null; } }, true);
    r.addEventListener('contextmenu', e => { if (bodies2() && (MULTI.some(m => m.id === n.id) || pickedBodies().some(b => b.id === n.id))) { e.preventDefault(); e.stopImmediatePropagation(); multiMenu(e); } }, true);
  };
  ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, e => { if (!trailKeep || toolOn(N)) return; if (t === 'keydown' ? e.key === 'Escape' : (e.target.closest && e.target.closest('#cv,#tree,#view'))) { trailClear(); if (t === 'keydown') tree(); } }, true));   // 구속 뒤 켜 둔 두 줄은 다음 클릭·Esc 에서 끔
  cv.addEventListener('contextmenu', e => { if (is3d() && bodies2()) { e.preventDefault(); e.stopImmediatePropagation(); multiMenu(e); } }, true);
  // 문서가 없을 때 작업대 도구를 누르면 그 작업대의 새 문서부터 만든다
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.ib'); const n = b && b.dataset.n || ''; if (N && !N.docs.length && /^(pd|gsd)_/.test(n)) cmd('NewDocument'); }, true);
  // 끌 때 브라우저가 아이콘·글자를 '선택'해 회색으로 칠하는 것을 막는다(입력 칸은 그대로)
  document.addEventListener('selectstart', e => { const t = e.target.nodeType === 1 ? e.target : e.target.parentElement; if (!(t && t.closest('input,textarea,select,[contenteditable],#swcmdlog,.sw-selectable'))) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });
  window.nativeState = s => {
    N0 = N; trailState(s); N = s;
    if (s.sel == null) LASTPICK = null;   // 3D 빈 곳을 눌러 선택이 풀리면 마지막에 찍은 면도 비운다 (swGraphic.target)
    const mock2d = S.wb === 'bg';          // 화면에서만 도는 작업대는 엔진 상태로 덮지 않음
    if (!mock2d && s.wb && s.wb !== S.wb) { S.wb = s.wb; S.sel = null; }
    S.style = s.style;
    S.meshLines = !!s.meshLines;
    bars(); tabs(); tree(); draw(); tell3d(); viewRect();
    if (add3d) { add3d = false; addSel(); tree(); setTimeout(multiSay, 60); syncSel(); }   // 엔진의 '선택됨' 글 다음에 몇 개 골랐는지 보인다
    syncDlg(s);
    if (!!s.pendsk !== !!S.pendsk) { S.pendsk = !!s.pendsk; s.pendsk ? notice('Sketch', '스케치할 평면이나 평평한 면을 찍으세요 (트리의 xy plane 도 됩니다)', () => send({ t: 'sketchcancel' })) : notice(); }
    subs.forEach(f => { try { f(s); } catch (e) { console.error(e); } });
    if (s.msg) { lastMsg = s.msg; say(s.msg); }
  };
  // 8) 대화상자: 엔진이 연 창을 웹 화면의 같은 창으로 보여 주고, 값은 엔진으로 돌려보낸다 (44번 기획서)
  let OPEN_DLG = null, shut = ['', 0];                // {key, el} / 방금 닫은 창(늦게 온 상태로 다시 열리지 않게)
  const padVals = (d, id) => { const n = d.querySelector('input[data-l="Length"]'), c = d.querySelectorAll('fieldset')[1]?.querySelectorAll('input[type=checkbox]') || [];
    return { id, length: +n.value, mirrored: !!c[0]?.checked, reverse: !!c[1]?.checked }; };
  const syncDlg = s => {
    const q = s.dlg, key = q ? q.kind + q.id : null;
    if (OPEN_DLG && (OPEN_DLG.key !== key || !OPEN_DLG.el.isConnected)) { if (OPEN_DLG.el.isConnected) OPEN_DLG.el.remove(); OPEN_DLG = null; }
    if (!q || OPEN_DLG || (shut[0] === key && performance.now() - shut[1] < 400)) return;
    if (q.kind === 'PadEdit' || q.kind === 'Pad') {
      openDlg('pd_pad'); const d = document.querySelector('.dlg'); if (!d) return; OPEN_DLG = { key, el: d };
      d.querySelector('.dt span').textContent = 'Pad Definition — ' + q.name;
      if (q.nosketch) say('Pad: 닫힌 윤곽이 있는 스케치가 없습니다 — 먼저 Sketch 를 그리세요');
      const n = d.querySelector('input[data-l="Length"]'); n.value = q.length; n.min = 0.001; n.step = 1;
      const fs = d.querySelectorAll('fieldset'), ck = fs[1].querySelectorAll('input[type=checkbox]'); ck[0].checked = q.mirrored; ck[1].checked = q.reverse;
      const sel = fs[1].querySelector('input.selection'); if (sel) sel.value = q.sketch || 'Sketch';
      d.querySelector('.tabs')?.remove();
      const ty = fs[0].querySelector('select'); if (ty) { ty.disabled = true; ty.title = '지금은 Dimension 만 됩니다'; }
      const pv = () => { const v = padVals(d, q.id); if (v.length > 0 && !ck[2]?.checked) cmd('PadPreview', v); };
      n.oninput = pv; ck[0].onchange = pv; ck[1].onchange = pv;
      // 둘째 한계(Second Limit) 및 박판 패드(Thick / Thin Pad) 확장 패널 지원
      const extBox = el('fieldset', '', `<legend>둘째 한계 및 박판 패드 (Second Limit & Thin Pad)</legend>` +
        `<div class="f"><label>둘째 한계 길이 (Length 2)</label><input type="number" data-k="l2" min="0" max="2000" step="1" value="0"><span class="u">mm</span></div>` +
        `<div data-thin-fields hidden>` +
        `<div class="f"><label>두께 1 (Thickness 1)</label><input type="number" data-k="t1" min="0" max="200" step="0.5" value="2"><span class="u">mm</span></div>` +
        `<div class="f"><label>두께 2 (Thickness 2)</label><input type="number" data-k="t2" min="0" max="200" step="0.5" value="0"><span class="u">mm</span></div>` +
        `<label class="ck"><input type="checkbox" data-k="neu">중립 섬유 대칭 두께 (Neutral fiber)</label></div>`);
      extBox.hidden = true;
      d.querySelector('.db')?.append(extBox);
      const syncThin = () => {
        const isThin = !!(ck[2] && ck[2].checked);
        if (isThin) extBox.hidden = false;
        const tf = extBox.querySelector('[data-thin-fields]');
        if (tf) tf.hidden = !isThin;
      };
      if (ck[2]) { ck[2].disabled = false; ck[2].onchange = syncThin; }
      const moreBtn = d.querySelector('.bt .more');
      if (moreBtn) {
        moreBtn.classList.remove('dis');
        moreBtn.onclick = () => { extBox.hidden = !extBox.hidden; };
      }
      const close = () => { shut = [key, performance.now()]; OPEN_DLG = null; d.remove(); };
      d.querySelector('.dt button').onclick = () => { cmd('CloseDialog'); close(); };
      d.querySelectorAll('.bt button:not(.more)').forEach(b => { const t = (b.dataset.en || b.textContent || '').trim();
        b.onclick = () => { const v = padVals(d, q.id);
          if (t === 'Cancel' || t === '취소') { cmd('CloseDialog'); return close(); }
          const l2 = +(extBox.querySelector('[data-k="l2"]')?.value || 0);
          const isThin = !!(ck[2] && ck[2].checked);
          if (!(v.length + l2 > 0)) return say('Length 합계는 0 보다 커야 합니다');
          if (t === 'Preview' || t === '미리보기') return cmd('PadPreview', v);
          if (q.kind === 'Pad' && (isThin || l2 > 0)) {
            const t1 = isThin ? +(extBox.querySelector('[data-k="t1"]')?.value || 2) : 0;
            const t2 = isThin ? +(extBox.querySelector('[data-k="t2"]')?.value || 0) : 0;
            const neutral = isThin && !!extBox.querySelector('[data-k="neu"]')?.checked;
            cmd('CloseDialog');
            if (window.SW && SW.cmd) SW.cmd('ApplyThinExtrude', { length: v.length, second_length: l2, t1, t2, neutral, reverse: v.reverse, cut: false });
            return close();
          }
          if (q.kind === 'Pad') cmd('CommitPad', v); else { cmd('UpdatePad', v); cmd('CloseDialog'); } close(); }; });
      n.focus(); n.select();
    }
  };

  window.nativeStatus = s => say(s);
  window.nativeAck = (ts, frameMs) => {
    const d = performance.now() - ts; lat.n++; lat.sum += d; lat.max = Math.max(lat.max, d);
    if (lat.n % 120 === 0) send({ t: 'lat', avg: lat.sum / lat.n, max: lat.max, n: lat.n });
  };

  function openMeasureBetween() {
    document.querySelector('.dlg')?.remove();
    const M = (N && N.ext && N.ext.measure) || { items: [] };
    const items = M.items || [];
    const d = win('두 요소 간 거리 측정 (Measure Between)', true);
    let slot = 0, pA = items[0] ? { name: items[0].name, pt: items[0].pt, min: items[0].min, max: items[0].max } : null;
    let pB = items[1] ? { name: items[1].name, pt: items[1].pt, min: items[1].min, max: items[1].max } : null;
    const opts = items.map((it, idx) => `<option value="${idx}">${esc(it.name)}</option>`).join('');
    d.append(el('div', 'db',
      `<fieldset><legend>측정 대상 선택 (3D 화면에서 점·꼭짓점·모서리·면을 직접 클릭 가능)</legend>
        <div class="f"><label>첫째 기준</label><select id="mb-s1"><option value="-1">-- 3D 클릭 선택 --</option>${opts}</select></div>
        <div class="f"><label>첫째 좌표</label><input type="text" id="mb-t1" readonly></div>
        <div class="f"><label>둘째 기준</label><select id="mb-s2"><option value="-1">-- 3D 클릭 선택 --</option>${opts}</select></div>
        <div class="f"><label>둘째 좌표</label><input type="text" id="mb-t2" readonly></div>
      </fieldset>
      <fieldset><legend>정밀 측정 결과</legend>
        <div class="f"><label>직선 거리 (L)</label><input type="text" id="mb-dist" readonly style="font-weight:700"></div>
        <div class="f"><label>성분 편차 (ΔX, ΔY, ΔZ)</label><input type="text" id="mb-dxyz" readonly></div>
        <div class="f"><label>최소 외곽 간극</label><input type="text" id="mb-clr" readonly></div>
      </fieldset>`));
    const bt = el('div', 'bt');
    const unsub = window.SW && SW.onPick ? SW.onPick(pk => {
      if (!d.isConnected || !pk) return;
      const pt = Array.isArray(pk.a) ? pk.a : (Array.isArray(pk.p) ? pk.p : null);
      if (!pt) return;
      const entry = { name: pk.name || ('#' + pk.feature), pt };
      if (slot === 0) { pA = entry; d.querySelector('#mb-s1').value = '-1'; slot = 1; }
      else { pB = entry; d.querySelector('#mb-s2').value = '-1'; slot = 0; }
      calc();
    }) : null;
    const closeIt = () => { if (unsub) unsub(); d.remove(); };
    const bClose = el('button', '', '<i style="background:var(--ok)"></i>닫기');
    bClose.onclick = closeIt;
    bt.append(bClose);
    d.append(bt);
    d.querySelector('.dt button').onclick = closeIt;
    if (items[0]) d.querySelector('#mb-s1').value = '0';
    if (items[1]) d.querySelector('#mb-s2').value = '1';
    const fmtP = o => o ? `${o.name} (${(+o.pt[0]).toFixed(2)}, ${(+o.pt[1]).toFixed(2)}, ${(+o.pt[2]).toFixed(2)})` : '3D 화면에서 요소를 클릭하세요';
    const calc = () => {
      d.querySelector('#mb-t1').value = fmtP(pA);
      d.querySelector('#mb-t2').value = fmtP(pB);
      if (!pA || !pB) {
        d.querySelector('#mb-dist').value = '-';
        d.querySelector('#mb-dxyz').value = '-';
        d.querySelector('#mb-clr').value = '-';
        return;
      }
      const dx = pB.pt[0] - pA.pt[0], dy = pB.pt[1] - pA.pt[1], dz = pB.pt[2] - pA.pt[2];
      const L = Math.hypot(dx, dy, dz);
      d.querySelector('#mb-dist').value = `${L.toFixed(3)} mm`;
      d.querySelector('#mb-dxyz').value = `ΔX ${dx.toFixed(3)} · ΔY ${dy.toFixed(3)} · ΔZ ${dz.toFixed(3)} mm`;
      if (pA.min && pB.min) {
        const gap = [0, 1, 2].map(k => Math.max(0, pA.min[k] - pB.max[k], pB.min[k] - pA.max[k]));
        const g = Math.hypot(gap[0], gap[1], gap[2]);
        d.querySelector('#mb-clr').value = g > 0 ? `${g.toFixed(3)} mm (이격)` : '0.000 mm (접촉 또는 경계 중첩)';
      } else {
        d.querySelector('#mb-clr').value = `${L.toFixed(3)} mm`;
      }
      say(`두 요소 간 거리: ${L.toFixed(3)} mm (ΔX ${dx.toFixed(2)}, ΔY ${dy.toFixed(2)}, ΔZ ${dz.toFixed(2)})`);
    };
    d.querySelector('#mb-s1').onchange = e => { const it = items[+e.target.value]; if (it) { pA = it; calc(); } };
    d.querySelector('#mb-s2').onchange = e => { const it = items[+e.target.value]; if (it) { pB = it; calc(); } };
    calc();
  }

  function openMeasureInertia() {
    document.querySelector('.dlg')?.remove();
    const M = (N && N.ext && N.ext.measure) || null;
    if (!M) return say('관성 측정(Measure Inertia): 먼저 3D Part 또는 Product 문서를 열어 주세요');
    const items = M.items || [];
    const d = win('관성 및 체적·질량 특성 측정 (Measure Inertia)', true);
    const selIdx = items.findIndex(x => x.id === M.sel);
    d.append(el('div', 'db',
      `<fieldset><legend>측정 대상 및 재질 밀도</legend>
        <div class="f"><label>측정 대상</label><select id="mi-tgt"><option value="-1">전체 표시 형상 (${esc(M.doc)})</option>${items.map((it, idx) => `<option value="${idx}" ${idx === selIdx ? 'selected' : ''}>${esc(it.name)}</option>`).join('')}</select></div>
        <div class="f"><label>표준 재질</label><select id="mi-mat">
          <option value="7850">탄소강 / 구조강 (7,850 kg/m³)</option>
          <option value="2700" selected>알루미늄 AL6061 (2,700 kg/m³)</option>
          <option value="4430">티타늄 Ti-6Al-4V (4,430 kg/m³)</option>
          <option value="1600">탄소섬유 복합재 CFRP (1,600 kg/m³)</option>
          <option value="1050">엔지니어링 플라스틱 ABS (1,050 kg/m³)</option>
        </select></div>
        <div class="f"><label>밀도 (Density)</label><input type="number" id="mi-rho" value="2700" min="1" step="10"><span class="u">kg/m³</span></div>
      </fieldset>
      <fieldset><legend>해석 결과</legend>
        <div class="f"><label>체적 (Volume)</label><input type="text" id="mi-vol" readonly></div>
        <div class="f"><label>표면적 (Area)</label><input type="text" id="mi-area" readonly></div>
        <div class="f"><label>질량 (Mass)</label><input type="text" id="mi-mass" readonly style="font-weight:700"></div>
        <div class="f"><label>무게중심 (CoG)</label><input type="text" id="mi-cog" readonly></div>
        <div class="f"><label>외곽 크기 (BBox)</label><input type="text" id="mi-sz" readonly></div>
        <div class="f"><label>관성 모멘트 (Ixx, Iyy, Izz)</label><input type="text" id="mi-iner" readonly></div>
      </fieldset>`));
    const bt = el('div', 'bt');
    const bClose = el('button', '', '<i style="background:var(--ok)"></i>닫기');
    bClose.onclick = () => d.remove();
    bt.append(bClose);
    d.append(bt);
    const update = () => {
      const idx = +d.querySelector('#mi-tgt').value;
      const src = idx >= 0 && items[idx] ? items[idx] : M;
      const rho = Math.max(1, parseFloat(d.querySelector('#mi-rho').value) || 2700); // kg/m^3 = 1e-9 kg/mm^3
      const vol = +(src.vol || 0), area = +(src.area || 0);
      const massKg = vol * rho * 1e-9;
      const cog = src.cog || [0, 0, 0], sz = src.size || [0, 0, 0];
      const kRho = rho * 1e-9;
      const ixx = (+(src.ixx || 0)) * kRho, iyy = (+(src.iyy || 0)) * kRho, izz = (+(src.izz || 0)) * kRho;
      d.querySelector('#mi-vol').value = `${vol.toFixed(2)} mm³  (${(vol / 1000).toFixed(3)} cm³)`;
      d.querySelector('#mi-area').value = `${area.toFixed(2)} mm²  (${(area / 100).toFixed(2)} cm²)`;
      d.querySelector('#mi-mass').value = massKg >= 1 ? `${massKg.toFixed(4)} kg` : `${(massKg * 1000).toFixed(2)} g  (${massKg.toFixed(5)} kg)`;
      d.querySelector('#mi-cog').value = `Gx ${(+cog[0]).toFixed(2)} · Gy ${(+cog[1]).toFixed(2)} · Gz ${(+cog[2]).toFixed(2)} mm`;
      d.querySelector('#mi-sz').value = `${(+sz[0]).toFixed(2)} × ${(+sz[1]).toFixed(2)} × ${(+sz[2]).toFixed(2)} mm`;
      d.querySelector('#mi-iner').value = `${ixx.toFixed(2)},  ${iyy.toFixed(2)},  ${izz.toFixed(2)} kg·mm²`;
      say(`관성 측정 완료: 체적 ${(vol / 1000).toFixed(2)} cm³ · 질량 ${(massKg * 1000).toFixed(1)} g`);
    };
    d.querySelector('#mi-mat').onchange = e => { d.querySelector('#mi-rho').value = e.target.value; update(); };
    d.querySelector('#mi-rho').onchange = update;
    d.querySelector('#mi-tgt').onchange = update;
    update();
  }

  function openClashDlg() {
    document.querySelector('.dlg')?.remove();
    const M = (N && N.ext && N.ext.measure) || null;
    const items = ((M && M.items) || []).filter(it => it.min && it.max && (it.size[0] + it.size[1] + it.size[2] > 0));
    const pairs = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const ov = [0, 1, 2].map(k => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]));
        if (ov[0] > 1e-3 && ov[1] > 1e-3 && ov[2] > 1e-3) {
          pairs.push([a.name, b.name, '간섭(Clash)', `침투 깊이 ${Math.min(ov[0], ov[1], ov[2]).toFixed(2)} mm`]);
        } else if (ov[0] >= -1e-3 && ov[1] >= -1e-3 && ov[2] >= -1e-3) {
          pairs.push([a.name, b.name, '접촉(Contact)', '0.00 mm']);
        } else {
          const gap = [0, 1, 2].map(k => Math.max(0, -ov[k]));
          pairs.push([a.name, b.name, '이격(Clearance)', `${Math.hypot(gap[0], gap[1], gap[2]).toFixed(2)} mm`]);
        }
      }
    }
    const d = win('간섭 및 접촉 검사 (Compute Clash)', true);
    const rows = pairs.length
      ? pairs.map(p => `<div class="f"><label>${esc(p[0])} ↔ ${esc(p[1])}</label><input type="text" readonly value="${esc(p[2])} · ${esc(p[3])}"></div>`).join('')
      : '<p style="margin:4px 0">비교할 독립 부품·바디 쌍이 2개 이상 없습니다.</p>';
    d.append(el('div', 'db', `<fieldset><legend>검사 결과 (${pairs.length}쌍)</legend>${rows}</fieldset>`));
    const bt = el('div', 'bt');
    const bClose = el('button', '', '<i style="background:var(--ok)"></i>닫기');
    bClose.onclick = () => d.remove();
    bt.append(bClose);
    d.append(bt);
  }

  function captureScreenImage() {
    try {
      const glCv = document.querySelector('#gl'), ovCv = document.querySelector('#cv');
      const w = (ovCv && ovCv.width) || (glCv && glCv.width) || 1280;
      const h = (ovCv && ovCv.height) || (glCv && glCv.height) || 720;
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#1e3a6e'; ctx.fillRect(0, 0, w, h);
      if (glCv) try { ctx.drawImage(glCv, 0, 0, w, h); } catch (_) {}
      if (ovCv) try { ctx.drawImage(ovCv, 0, 0, w, h); } catch (_) {}
      out.toBlob(blob => {
        if (!blob) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'starworks_capture.png';
        document.body.append(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        say('화면 캡처 이미지를 저장했습니다 (starworks_capture.png)');
      }, 'image/png');
    } catch (_) {
      say('화면 캡처 중 오류가 발생했습니다');
    }
  }

  ACT.view_measure = openMeasureBetween;
  Object.assign(MENU, {
    'Measure Between...': openMeasureBetween,
    'Measure Between': openMeasureBetween,
    'Measure Inertia...': openMeasureInertia,
    'Measure Inertia': openMeasureInertia,
    'Compute Clash...': openClashDlg,
    'Clash...': openClashDlg,
    'Capture': captureScreenImage,
  });

  viewRect(); tell3d(); send({ t: 'ready' });
  // 엔진의 첫 상태가 오기 전에 검토판 견본(Part1·Pad.1 블록)이 잠깐 보였다가 사라지던 것을 막는다(대표 지적 12/02): 처음부터 엔진 기준으로 비워 그린다
  try { tree(); draw(); if (!N) say('엔진을 켜는 중입니다…'); } catch (e) {}
})();

/* 정밀도 창 (기획서 96, 12/02): 시작할 때 한 번 묻고, Tools > Precision 에서 다시 고침.
   주 선택 = 허용 편차(mm). 배수는 '고급'에. 값은 이 브라우저에만 기억(localStorage). 기본 = 빠르게(끔) */
(() => {
  const KEY = 'swcad.precision';
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && +v.tol > 0 && +v.tol < 0.01) v.tol = 0.01; return v; } catch (e) { return null; } };
  const save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  const OPTS = [[0, '빠르게 (기본)', 'Fast (default)', '화면 확인·스케치 위주. 둥근 면은 조각으로 보입니다', 'For viewing and sketching. Round faces show facets'],
    [0.1, '3D 프린터 — 0.1 mm', '3D printing — 0.1 mm', 'FDM·SLA 출력용 STL', 'STL for FDM / SLA printing'],
    [0.01, '사출 금형 — 0.01 mm (메쉬 커널의 한계)', 'Injection mould — 0.01 mm (limit of the mesh kernel)', '금형·정밀 부품', 'Moulds and precise parts']];
  // V233 (대표 12/06): 메쉬 커널의 정밀도 한계는 1/100 mm. 1/1000 mm 정밀 가공은 B-rep 커널에서. 예전에 0.001 을 골라 둔 값은 0.01 로
  // 96번 기획서: 커널은 시작 때 고름(localStorage swcad.kernel = mesh|brep). engine.js 가 그 값으로 엔진 묶음을 고르므로 바꾸면 페이지를 다시 연다
  const KTXT = {
    mesh: ['메쉬 커널 (지금 쓰는 방식)', 'Mesh kernel (current)',
      '정밀도 한계 0.01 mm (1/100). 원·호·원통은 정확한 값으로 다루어 도면(DXF ARC·CIRCLE)과 가공에 그대로 씁니다. 자유곡면(필렛 귀퉁이·Sweep·Loft·GSD 곡면)은 3D 프린팅 수준의 메쉬 근사입니다.',
      'Precision limit 0.01 mm (1/100). Circles, arcs and cylinders are kept exact, so drawings (DXF ARC / CIRCLE) and machining use them as they are. Free-form surfaces (fillet corners, Sweep, Loft, GSD surfaces) are mesh approximations at 3D-printing level.'],
    brep: ['B-rep 정밀 커널 (시험판)', 'B-rep precision kernel (trial)',
      '상용 CAD 같은 정밀 형상으로 0.001 mm (1/1000) 정밀 가공용입니다. 다만 디자인 기능은 아직 부족합니다. 지금은 Pad·Pocket·Hole·불리언까지 정확하게 계산하고, 그 밖의 피처부터는 메쉬로 계산합니다. 처음 고르면 B-rep 엔진 묶음을 한 번 더 받습니다.',
      'Exact geometry like commercial CAD, for 0.001 mm (1/1000) precision machining. The design features are not complete yet: Pad, Pocket, Hole and Booleans are exact, later features fall back to the mesh kernel. Choosing it downloads the B-rep engine bundle once.']};
  const KKEY = 'swcad.kernel';
  const kernel = () => { try { return localStorage.getItem(KKEY) === 'brep' ? 'brep' : 'mesh'; } catch (e) { return 'mesh'; } };
  const en = () => !!(window.SWLang && SWLang.lang === 'en');
  const apply = v => { if (window.SW && SW.cmd) SW.cmd('SetPrecision', { tol: +v.tol || 0, mult: +v.mult || 1, heal: +v.tol || 0.1 }); };  // 억지 맞춤 한도(기획서 97 E) = 고른 허용 편차, 빠르게는 0.1 mm
  const dlg = startup => {
    if (typeof win !== 'function') return;
    const cur = load() || { tol: 0, mult: 1, ask: true };
    const d = win(en() ? 'Modeling Precision' : '모델링 정밀도 (Precision)', false);
    d.classList.add('swprec');
    const rows = OPTS.map(([t, k, e, h, he], i) => `<label style="display:flex;gap:8px;align-items:flex-start;margin:4px 0;cursor:pointer"><input type="radio" name="swprec" value="${t}" ${(+cur.tol || 0) === t ? 'checked' : ''}><span><b>${en() ? e : k}</b><br><small style="color:var(--ink-2)">${en() ? he : h}</small></span></label>`).join('');
    const kr = k => `<label style="display:flex;gap:8px;align-items:flex-start;margin:4px 0;cursor:pointer"><input type="radio" name="swkern" value="${k}" ${((window.SWWEB && SWWEB.kernel) || kernel()) === k ? 'checked' : ''}><span><b>${en() ? KTXT[k][1] : KTXT[k][0]}</b><br><small style="color:var(--ink-2)">${en() ? KTXT[k][3] : KTXT[k][2]}</small></span></label>`;
    const body = el('div', 'db', `<fieldset><legend>${en() ? 'Kernel' : '커널'}</legend>${kr('mesh')}${kr('brep')}<small style="display:block;margin-top:4px;color:var(--ink-2)">${en() ? 'Changing the kernel reopens the page. Save your work first.' : '커널을 바꾸면 페이지를 다시 엽니다. 하던 작업은 먼저 저장하세요.'}</small></fieldset>
      <fieldset><legend>${en() ? 'Allowed deviation from the true surface (mesh kernel)' : '참 곡면과의 허용 편차 (메쉬 커널)'}</legend>${rows}</fieldset>
      <details style="margin-top:6px"><summary>${en() ? 'Advanced: circle division multiplier' : '고급: 원 나누기 배수'}</summary>
      <div style="margin:6px 0"><input id="swprec-m" type="number" min="0.25" max="500" step="0.25" value="${+cur.mult || 1}" style="width:90px"> ×
      <small style="display:block;color:var(--ink-2);margin-top:4px">${en() ? "1 = fast. ×20 takes about 2.5 s to recompute, ×50 about 12 s, ×100 and above very long. Usually choose only the deviation above. GSD surfaces stop at 0.25° (1,440 per turn), so very large multipliers give GSD the same density as ×20." : "1 = 빠름. ×20 은 다시 계산에 약 2.5초, ×50 은 약 12초, ×100 이상은 매우 오래 걸립니다. 보통은 위의 허용 편차만 고르세요. GSD 곡면은 0.25°(한 바퀴 1,440 조각)가 한계라, 아주 큰 배수에서도 GSD 곡면 밀도는 ×20 과 같습니다."}</small></div></details>
      ${startup ? `<label style="display:flex;gap:6px;margin-top:8px"><input id="swprec-ask" type="checkbox" ${cur.ask === false ? 'checked' : ''}>${en() ? 'Do not ask at startup' : '다음부터 시작할 때 묻지 않기'}</label>` : ''}
      <small style="display:block;margin-top:6px;color:var(--ink-2)">${en() ? 'If a Boolean fails, faces that miss each other by up to this deviation (0.1 mm for Fast) are fitted and recomputed; the status bar says so.' : '불리언이 실패하면 이 편차(빠르게는 0.1 mm)까지 어긋난 면을 맞춰 다시 계산하고 상태줄에 알립니다.'}</small>
      <small style="display:block;margin-top:6px;color:var(--ink-2)">${en() ? 'Change later in Tools > Precision.' : '나중에 Tools > Precision (정밀도) 에서 바꿀 수 있습니다.'}</small>`);
    const bt = el('div', 'bt');
    const ok = el('button', '', '<i style="background:var(--ok)"></i>OK'), no = el('button', '', '<i style="background:var(--cancel)"></i>Cancel');
    ok.onclick = () => {
      const r = d.querySelector('input[name=swprec]:checked'), m = Math.min(500, Math.max(0.25, +d.querySelector('#swprec-m').value || 1));
      const a = d.querySelector('#swprec-ask');
      const v = { tol: r ? +r.value : 0, mult: m, ask: a ? !a.checked : cur.ask !== false };
      save(v); d.remove();
      const kc = d.querySelector('input[name=swkern]:checked'), k = kc ? kc.value : kernel();
      if (k !== ((window.SWWEB && SWWEB.kernel) || kernel())) {   // 커널을 바꿈(지금 켜진 커널과 비교: B-rep 을 못 켜 메쉬로 연 창에서 다시 고를 수 있게): 고른 값을 적고 다시 연다(시작 창은 한 번 건너뜀)
        try { localStorage.setItem(KKEY, k); sessionStorage.removeItem('swcad.brepfail'); sessionStorage.setItem('swcad.kswitch', '1'); } catch (e) {}
        if (typeof notice === 'function') notice(en() ? 'Switching kernel' : '커널을 바꿉니다', k === 'brep' ? (en() ? 'Reopening in B-rep precision mode…' : 'B-rep 정밀 모드로 다시 엽니다…') : (en() ? 'Reopening in mesh mode…' : '메쉬 모드로 다시 엽니다…'));
        setTimeout(() => { try { location.reload(); } catch (e) {} }, 900); return;
      }
      if (v.tol !== (+cur.tol || 0) || v.mult !== (+cur.mult || 1) || startup) apply(v);
    };
    no.onclick = () => d.remove();
    bt.append(ok, no); d.append(body, bt);
  };
  // About 창 (대표 12/09 "맞다"): 정밀도 창과 같은 커널·정밀도 안내를 About 에도. dialogs.json 의 옛 help_about(egui·옛 마우스) 대신 이 창을 띄움
  const about = () => {
    if (typeof win !== 'function') return;
    const E = en(), cur = (window.SWWEB && SWWEB.kernel) || kernel();
    const ver = (document.getElementById('ver') || {}).textContent || '';
    const gpu = window.SWWEB && SWWEB.backend ? ((E ? 'Now: ' : '지금: ') + (/WebGpu/i.test(SWWEB.backend) ? 'WebGPU' : 'WebGL')) : '';
    const kb = k => `<div style="margin:6px 0"><b>${KTXT[k][E ? 1 : 0]}</b>${k === cur ? ` <span style="color:var(--ok);font-weight:600">${E ? '(in use)' : '(지금 사용 중)'}</span>` : ''}<small style="display:block;color:var(--ink-2);margin-top:2px;white-space:normal">${KTXT[k][E ? 3 : 2]}</small></div>`;
    const AP = window.SW_APP || {}, APN = E ? (AP.en || 'Star CAD Craft') : (AP.ko || '스타 CAD 크래프트');   // 184번: CAD·CAE 두 프로그램 이름은 apps.json 한 곳
    const d = win(E ? 'About ' + APN : APN + ' 정보', false);
    d.classList.add('swabout');
    const body = el('div', 'db', `<div style="font-size:15px;font-weight:700">${esc(AP.en || 'Star CAD Craft')} <span style="font-weight:400;font-size:12px;opacity:.7">${esc(ver)}</span></div>
      <small style="display:block;color:var(--ink-2);margin:2px 0 6px">${E ? 'Web CAD: the Rust engine runs inside the browser (WebAssembly, WebGPU or WebGL). Nothing is computed on a server.' : '웹 CAD: Rust 엔진이 브라우저 안에서 돌아갑니다 (WebAssembly, WebGPU 또는 WebGL). 서버에서 계산하지 않습니다.'}${gpu ? ' · ' + esc(gpu) : ''}</small>
      <fieldset><legend>${E ? 'Kernel and precision' : '커널과 정밀도'}</legend>${kb('mesh')}${kb('brep')}<small style="display:block;margin-top:4px;color:var(--ink-2)">${E ? 'Change in Tools > Precision.' : 'Tools > Precision (정밀도) 에서 바꿀 수 있습니다.'}</small></fieldset>
      <fieldset><legend>${E ? 'Mouse (3D)' : '마우스 (3D)'}</legend><small style="display:block;white-space:normal">${E ? 'Left: select · Right drag: rotate · Right click: menu · Middle (or Shift): pan · Wheel: zoom' : '왼쪽: 고르기 · 오른쪽 끌기: 회전 · 오른쪽 클릭: 메뉴 · 가운데(또는 Shift): 이동 · 휠: 확대·축소'}</small></fieldset>`);
    const bt = el('div', 'bt');
    const pr = el('button', '', E ? 'Precision...' : '정밀도...'), ok = el('button', '', '<i style="background:var(--ok)"></i>Close');
    pr.onclick = () => { d.remove(); dlg(false); }; ok.onclick = () => d.remove();
    bt.append(pr, ok); d.append(body, bt);
  };
  const od0 = window.openDlg;
  if (typeof od0 === 'function') window.openDlg = (id, ...a) => id === 'help_about' ? about() : od0(id, ...a);
  // 12/25 대표님 "작업 폴더·모델링 기준도 그냥 커맨드로 다 돼야지": 글 명령 precision 이 쓰는 창구 — 창과 같은 값·같은 저장, 열린 정밀도 창은 닫음
  let cmdSet = false;
  const setV = o => {
    const cur = load() || { tol: 0, mult: 1, ask: true };
    const v = { tol: o.tol != null ? +o.tol : (+cur.tol || 0), mult: o.mult != null ? Math.min(500, Math.max(0.25, +o.mult || 1)) : (+cur.mult || 1), ask: o.ask != null ? !!o.ask : cur.ask !== false };
    if (![0, 0.1, 0.01].includes(v.tol)) throw new Error(en() ? 'precision: fast | 0.1 | 0.01 (mesh kernel limit 0.01 mm)' : 'precision: fast | 0.1 | 0.01 (메쉬 커널 한계 0.01 mm)');
    save(v); cmdSet = true; document.querySelectorAll('.dlg.swprec').forEach(x => x.remove());
    if (v.tol !== (+cur.tol || 0) || v.mult !== (+cur.mult || 1) || o.force) apply(v);
    let reload = false; const now = (window.SWWEB && SWWEB.kernel) || kernel();
    if (o.kernel && o.kernel !== now) { try { localStorage.setItem(KKEY, o.kernel); sessionStorage.removeItem('swcad.brepfail'); sessionStorage.setItem('swcad.kswitch', '1'); } catch (e) {} reload = true; setTimeout(() => { try { location.reload(); } catch (e) {} }, 900); }
    return { tol: v.tol, mult: v.mult, ask: v.ask, kernel: o.kernel || now, reload };
  };
  window.SWPrecision = { dialog: () => dlg(false), get: load, kernel, about, set: setV, setByCmd: () => cmdSet, open: () => !!document.querySelector('.dlg.swprec') };
  // Tools 메뉴에 'Precision (정밀도)...' 를 Options 바로 아래에
  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = n => {
    const items = mi0(n); if (n !== 'Tools' || !Array.isArray(items)) return items;
    const out = []; let put = false;
    items.forEach(it => { out.push(it); if (!put && it && /^Options/.test(String(it.en || it.label || ''))) { out.push({ label: en() ? 'Precision...' : '정밀도...', en: 'Precision...', fn: () => dlg(false) }); put = true; } });
    if (!put) out.push({ sep: true }, { label: en() ? 'Precision...' : '정밀도...', en: 'Precision...', fn: () => dlg(false) });
    return out;
  };
  // CATPart 에서 읽은 구멍·탭 목록 창 (101번 인계). 탭 여부는 파일에 적힌 규격과 드릴 지름이 맞는지로 미루어 본 것
  const holesDlg = () => {
    const H = window.SW && SW.state && SW.state().ext && SW.state().ext.catiaHoles;
    if (!H || !(H.holes || []).length) return window.notice ? notice(en() ? 'No holes were read. Open a CATPart first.' : '읽은 구멍이 없습니다. CATPart 를 먼저 여세요') : null;
    if (typeof win !== 'function') return;
    const d = win((en() ? 'CATIA Holes — ' : 'CATIA 구멍 — ') + H.file, true), f = v => (Math.round(v * 100) / 100).toString();
    const tr = H.holes.map((h, i) => `<tr><td>${i + 1}</td><td>${h.thread ? esc(h.thread) + '×' + h.pitch + (en() ? ' tap (est.)' : ' 탭(추정)') : (en() ? 'Hole' : '홀')}</td><td>Ø${f(h.d)}</td><td>${f(h.depth)}</td><td>${h.start.map(f).join(', ')}</td><td>${h.dir.map(f).join(', ')}</td></tr>`).join('');
    const body = el('div', 'db', `<div style="max-height:50vh;overflow:auto"><table style="border-collapse:collapse;width:100%;font-size:12px"><thead><tr style="text-align:left"><th>#</th><th>${en() ? 'Type' : '종류'}</th><th>${en() ? 'Drill dia.' : '구멍 지름'}</th><th>${en() ? 'Depth' : '깊이'}</th><th>${en() ? 'Start (mm)' : '시작점 (mm)'}</th><th>${en() ? 'Direction' : '방향'}</th></tr></thead><tbody>${tr}</tbody></table></div>
      <small style="display:block;margin-top:6px;color:var(--ink-2)">${en() ? 'Taps are estimated: a thread size written in the file whose drill diameter matches the hole. Depth is the length of the cylinder part.' : '탭은 추정입니다: 파일에 적힌 나사 규격의 드릴 지름과 구멍 지름이 같을 때 탭으로 봅니다. 깊이는 원통부 길이입니다.'}</small>`);
    const bt = el('div', 'bt'), ok = el('button', '', '<i style="background:var(--ok)"></i>Close'); ok.onclick = () => d.remove(); bt.append(ok); d.append(body, bt);
  };
  window.SWCatiaHoles = { dialog: holesDlg };
  const mi1 = window.menuItems;
  if (typeof mi1 === 'function') window.menuItems = n => {
    const items = mi1(n); if (n !== 'Tools' || !Array.isArray(items)) return items;
    return items.concat([{ label: 'CATIA Holes...', en: 'CATIA Holes...', fn: holesDlg }]);
  };
  // 시작: 엔진이 준비되면 기억한 값을 적용하고, '묻지 않기'가 아니면 창을 띄움 (자동 시험 브라우저에서는 띄우지 않음)
  const t0 = Date.now(), wait = () => {
    if (!(window.SWWEB && SWWEB.ready)) { if (Date.now() - t0 < 120000) setTimeout(wait, 300); return; }
    const v = load();
    if (v && ((+v.tol || 0) !== 0 || (+v.mult || 1) !== 1)) apply(v);
    let sw = false; try { sw = sessionStorage.getItem('swcad.kswitch') === '1'; sessionStorage.removeItem('swcad.kswitch'); } catch (e) {}
    // 12/25 대표님: 시작하면 작업 폴더부터 → 작업 폴더 창(ext/common/workdir.js)이 끝난 뒤에 정밀도 창
    const go = () => { if (!sw && !cmdSet && !navigator.webdriver && !(v && v.ask === false)) dlg(true); };   // 글 명령 precision 으로 이미 정했으면 창을 띄우지 않음
    if (window.SWWorkDir && SWWorkDir.gate) SWWorkDir.gate.then(go, go); else go();
  };
  setTimeout(wait, 300);
})();

// 로봇 확장 (기획서 108, 대표 12/03): Tools 메뉴에서 로봇 시뮬레이터를 CAD 위 꽉 찬 겹 창(iframe)으로 연다. 닫으면 CAD 로 돌아온다
(() => {
  const en = () => !!(window.SWLang && SWLang.lang === 'en');
  const BOTS = [
    { id: 'a0509', src: 'ext/robot/a0509.html', en: 'Robot: Doosan A0509 Simulator', ko: '로봇: 두산 A0509 시뮬레이터' },
    { id: 't6b602s', src: 'ext/robot/t6b602s.html', en: 'Robot: Epson T6-B602S Simulator', ko: '로봇: 엡손 T6-B602S 시뮬레이터' },
  ];
  const close = () => { const o = document.getElementById('swrobot'); if (o) o.remove(); };
  const open = id => {
    const b = BOTS.find(x => x.id === id); if (!b) return null;
    close();
    const o = document.createElement('div'); o.id = 'swrobot';
    o.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;background:#fff';
    const h = document.createElement('div');
    h.style.cssText = 'flex:none;display:flex;align-items:center;gap:10px;padding:5px 10px;background:#1E3252;color:#fff;font:600 13px Ubuntu,sans-serif';
    const t = document.createElement('span'); t.textContent = en() ? b.en : b.ko; t.dataset.en = b.en; t.style.flex = '1';
    const x = document.createElement('button'); x.textContent = en() ? 'Back to CAD' : 'CAD 로 돌아가기'; x.dataset.en = 'Back to CAD';
    x.style.cssText = 'font:600 12px Ubuntu,sans-serif;padding:4px 12px;border:1px solid #fff;border-radius:4px;background:transparent;color:#fff;cursor:pointer';
    x.onclick = close;
    const f = document.createElement('iframe'); f.id = 'swrobot-frame'; f.title = b.en; f.src = b.src + '?v=233';
    f.style.cssText = 'flex:1;border:0;width:100%;min-height:0';
    f.onerror = () => fetch(b.src).then(r => r.text()).then(s => { f.removeAttribute('src'); f.srcdoc = s; }).catch(() => {});
    h.append(t, x); o.append(h, f); document.body.append(o);
    return f;
  };
  // 창구: SWRobot.open('a0509'|'t6b602s'), SWRobot.close(), SWRobot.frame() = 떠 있는 iframe (두산 쪽은 frame().contentWindow.SIM.run({cmd}))
  window.SWRobot = { list: BOTS.map(b => b.id), open, close, frame: () => document.getElementById('swrobot-frame') };
  // Tools 메뉴의 로봇 두 줄은 뺐다 (대표 12/03: 로봇은 Start > Robot 작업대, ext/robot/robot.js). SWRobot 창구는 남김
})();

/* V233 AI·PDF 벡터 → SVG (도면으로 열기용). 일러스트레이터 .ai(9 이후는 PDF 호환, 그 전은 PostScript 글)와 벡터 PDF 의 선·곡선만 꺼냄.
 * 글자·그림(사진)은 빼고, 좌표는 pt → mm. 결과는 드래프팅 엔진의 SVG 읽기로 넘김. 외부 라이브러리 없음(DecompressionStream 사용) */
window.SWPdf2Svg = (function () {
  'use strict';
  const td = new TextDecoder('latin1');
  const WS = c => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
  const DL = c => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
  /* ---- PDF 객체 읽기 ---- */
  function Lexer(s, p) { this.s = s; this.p = p || 0; }
  Lexer.prototype.skip = function () { const s = this.s; for (;;) { while (this.p < s.length && WS(s.charCodeAt(this.p))) this.p++; if (s[this.p] === '%') { while (this.p < s.length && s[this.p] !== '\n' && s[this.p] !== '\r') this.p++; } else break; } };
  Lexer.prototype.tok = function () {
    this.skip(); const s = this.s; if (this.p >= s.length) return null; const c = s[this.p];
    if (c === '/') { let q = this.p + 1; while (q < s.length && !WS(s.charCodeAt(q)) && !DL(s.charCodeAt(q))) q++; const v = s.slice(this.p + 1, q); this.p = q; return { n: v.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) }; }
    if (c === '(') { let d = 1, q = this.p + 1; while (q < s.length && d) { const ch = s[q]; if (ch === '\\') q++; else if (ch === '(') d++; else if (ch === ')') d--; q++; } const v = s.slice(this.p + 1, q - 1); this.p = q; return { str: v }; }
    if (c === '<' && s[this.p + 1] === '<') { this.p += 2; return '<<'; }
    if (c === '>' && s[this.p + 1] === '>') { this.p += 2; return '>>'; }
    if (c === '<') { const q = s.indexOf('>', this.p); const v = s.slice(this.p + 1, q); this.p = q + 1; return { hex: v }; }
    if (c === '[' || c === ']' || c === '{' || c === '}') { this.p++; return c; }
    let q = this.p; while (q < s.length && !WS(s.charCodeAt(q)) && !DL(s.charCodeAt(q))) q++; if (q === this.p) q++;
    const w = s.slice(this.p, q); this.p = q; const num = +w; return w !== '' && !isNaN(num) && /^[-+.\d]/.test(w) ? num : { op: w };
  };
  // 값 하나 (참조 "n g R" 포함)
  function value(L, t) {
    if (t === undefined) t = L.tok();
    if (t === '<<') { const d = {}; for (;;) { const k = L.tok(); if (k === '>>' || k === null) return d; if (!k || k.n === undefined) continue; d[k.n] = value(L); } }
    if (t === '[') { const a = []; for (;;) { const v = L.tok(); if (v === ']' || v === null) return a; a.push(value(L, v)); } }
    if (typeof t === 'number') { const save = L.p; const t2 = L.tok(); if (typeof t2 === 'number') { const t3 = L.tok(); if (t3 && t3.op === 'R') return { ref: t }; } L.p = save; return t; }
    return t;
  }
  async function inflate(u8) {
    const ds = new DecompressionStream('deflate'); const w = ds.writable.getWriter(); w.write(u8).catch(() => {}); w.close().catch(() => {});
    const chunks = []; const r = ds.readable.getReader(); let n = 0;
    try { for (;;) { const { done, value } = await r.read(); if (done) break; chunks.push(value); n += value.length; } } catch (e) { if (!n) throw e; }   // 끝이 잘린 스트림도 읽은 만큼
    const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
  }
  async function decode(dict, raw) {
    let f = dict.Filter; if (!f) return raw; if (!Array.isArray(f)) f = [f];
    let u = raw; for (const x of f) { if (x.n === 'FlateDecode') u = await inflate(u); else throw new Error('filter ' + x.n); }
    const dp = Array.isArray(dict.DecodeParms) ? dict.DecodeParms[0] : dict.DecodeParms;
    if (dp && dp.Predictor >= 10) { const cols = dp.Columns || 1, row = cols + 1, out = new Uint8Array(Math.floor(u.length / row) * cols); let prev = new Uint8Array(cols);
      for (let r = 0; r * row < u.length - cols; r++) { const t = u[r * row], cur = u.subarray(r * row + 1, r * row + row);
        for (let i = 0; i < cols; i++) { const a = i ? out[r * cols + i - 1] : 0, b = prev[i]; out[r * cols + i] = (cur[i] + (t === 2 ? b : t === 1 ? a : t === 3 ? ((a + b) >> 1) : 0)) & 255; }
        prev = out.subarray(r * cols, r * cols + cols); } return out; }
    return u;
  }
  async function readPdf(u8) {
    const s = td.decode(u8), objs = {};
    const re = /(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(s))) {
      const L = new Lexer(s, re.lastIndex); let v; try { v = value(L); } catch (e) { continue; }
      const o = { v };
      if (v && typeof v === 'object' && !Array.isArray(v)) { L.skip(); if (s.startsWith('stream', L.p)) { let a = L.p + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++;
        let len = typeof v.Length === 'number' ? v.Length : -1; let e = len >= 0 ? a + len : -1;
        if (e < 0 || !/^\s*endstream/.test(s.slice(e, e + 20))) { e = s.indexOf('endstream', a); if (e > a && s[e - 1] === '\n') e--; if (e > a && s[e - 1] === '\r') e--; }
        o.raw = u8.subarray(a, e); re.lastIndex = e; } }
      objs[m[1]] = o;
    }
    // 객체 스트림(ObjStm) 안의 객체
    for (const k of Object.keys(objs)) { const o = objs[k]; if (!o.raw || !o.v || !o.v.Type || o.v.Type.n !== 'ObjStm') continue;
      try { const t = td.decode(await decode(o.v, o.raw)); const H = new Lexer(t, 0), n = o.v.N, first = o.v.First, idx = [];
        for (let i = 0; i < n; i++) idx.push([H.tok(), H.tok()]);
        for (const [num, off] of idx) if (!objs[num]) objs[num] = { v: value(new Lexer(t, first + off)) }; } catch (e) { /* 건너뜀 */ } }
    const get = x => { let g = 0; while (x && x.ref !== undefined && g++ < 20) { const o = objs[x.ref]; x = o ? o.v : null; } return x; };
    const stream = async x => { const o = x && x.ref !== undefined ? objs[x.ref] : null; return o && o.raw ? td.decode(await decode(o.v, o.raw)) : ''; };
    return { objs, get, stream, s };
  }
  /* ---- 그리기 명령 → 경로 ---- */
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  function Painter() { this.paths = []; this.cur = ''; this.ctm = [1, 0, 0, 1, 0, 0]; this.stack = []; this.cnt = 0; this.box = [1e18, 1e18, -1e18, -1e18]; }
  Painter.prototype.pt = function (x, y) { const m = this.ctm, X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; const b = this.box; if (X < b[0]) b[0] = X; if (Y < b[1]) b[1] = Y; if (X > b[2]) b[2] = X; if (Y > b[3]) b[3] = Y; return X.toFixed(3) + ' ' + Y.toFixed(3); };
  Painter.prototype.paint = function (stroke) { if (this.cur) { this.paths.push(this.cur); this.cnt++; } this.cur = ''; };
  async function run(P, src, res, R, depth) {
    const L = new Lexer(src, 0), st = []; let last = null;
    for (;;) {
      const t = L.tok(); if (t === null) break;
      if (typeof t === 'number' || t.n !== undefined || t.str !== undefined || t.hex !== undefined) { st.push(t); continue; }
      if (t === '[' || t === '<<') { st.push(value(L, t)); continue; }
      if (t === '{' || t === '}' || t === ']' || t === '>>') continue;
      const op = t.op, a = st.splice(0), N = i => +a[i] || 0;
      switch (op) {
        case 'q': P.stack.push(P.ctm.slice()); break;
        case 'Q': if (P.stack.length) P.ctm = P.stack.pop(); break;
        case 'cm': P.ctm = mul([N(0), N(1), N(2), N(3), N(4), N(5)], P.ctm); break;
        case 'm': P.cur += 'M' + P.pt(N(0), N(1)) + ' '; last = [N(0), N(1)]; break;
        case 'l': case 'L': P.cur += 'L' + P.pt(N(0), N(1)) + ' '; last = [N(0), N(1)]; break;
        case 'c': case 'C': P.cur += 'C' + P.pt(N(0), N(1)) + ' ' + P.pt(N(2), N(3)) + ' ' + P.pt(N(4), N(5)) + ' '; last = [N(4), N(5)]; break;
        case 'v': case 'V': if (last) P.cur += 'C' + P.pt(last[0], last[1]) + ' ' + P.pt(N(0), N(1)) + ' ' + P.pt(N(2), N(3)) + ' '; last = [N(2), N(3)]; break;
        case 'y': case 'Y': P.cur += 'C' + P.pt(N(0), N(1)) + ' ' + P.pt(N(2), N(3)) + ' ' + P.pt(N(2), N(3)) + ' '; last = [N(2), N(3)]; break;
        case 'h': case 'H': P.cur += 'Z '; break;
        case 're': { const x = N(0), y = N(1), w = N(2), h = N(3); P.cur += 'M' + P.pt(x, y) + ' L' + P.pt(x + w, y) + ' L' + P.pt(x + w, y + h) + ' L' + P.pt(x, y + h) + ' Z '; break; }
        case 'S': case 'F': case 'f': case 'f*': case 'B': case 'B*': P.paint(); break;
        case 's': case 'b': case 'b*': P.cur += 'Z '; P.paint(); break;
        case 'n': case 'N': P.cur = ''; break;                     // 자르기 경로(클립)는 그리지 않음
        case 'BI': { const e = src.indexOf('EI', L.p); L.p = e < 0 ? src.length : e + 2; break; }   // 안에 든 그림
        case 'BT': { const e = src.indexOf('ET', L.p); L.p = e < 0 ? src.length : e + 2; break; }   // 글자는 뺌
        case 'Do': if (R && res && depth < 8) { const xo = R.get(R.get(res).XObject || {}) || {}, name = a[0] && a[0].n, ref = name && xo[name], d = R.get(ref);
          if (d && d.Subtype && d.Subtype.n === 'Form') { const save = P.ctm.slice(); if (Array.isArray(d.Matrix)) P.ctm = mul(d.Matrix.map(Number), P.ctm);
            await run(P, await R.stream(ref), d.Resources || res, R, depth + 1); P.ctm = save; } } break;
        default: break;
      }
    }
  }
  /* ---- 바깥 창구: u8(AI·PDF) → { svg, paths, pages, note } ---- */
  async function convert(u8, name) {
    const head = td.decode(u8.subarray(0, 1024));
    const P = new Painter(); let pages = 1, note = '';
    if (head.indexOf('%PDF') >= 0) {
      const R = await readPdf(u8);
      let page = null; for (const k of Object.keys(R.objs)) { const v = R.objs[k].v; if (v && v.Type && v.Type.n === 'Page') { page = page || { k, v }; } }
      pages = Object.values(R.objs).filter(o => o.v && o.v.Type && o.v.Type.n === 'Page').length;
      if (!page) throw new Error('PDF 페이지를 찾지 못했습니다');
      // 페이지 상속(Resources·MediaBox)
      let node = page.v, res = node.Resources, box = node.MediaBox; for (let g = 0; g < 20 && (!res || !box) && node && node.Parent; g++) { node = R.get(node.Parent); if (!res) res = node && node.Resources; if (!box) box = node && node.MediaBox; }
      let cs = page.v.Contents; cs = Array.isArray(R.get(cs)) ? R.get(cs) : [cs]; let src = '';
      for (const c of cs) src += (await R.stream(c)) + '\n';
      await run(P, src, res, R, 0);
      if (Array.isArray(box)) P.page = box.map(Number);
      if (pages > 1) note = '여러 쪽 중 첫 쪽만 읽었습니다';
    } else if (/%!PS-Adobe|%%Creator: Adobe Illustrator/.test(head)) {
      const s = td.decode(u8); let a = s.indexOf('%%EndSetup'); if (a < 0) a = s.indexOf('%%EndProlog'); const e = s.indexOf('%%PageTrailer', a);
      await run(P, s.slice(a < 0 ? 0 : a, e < 0 ? s.length : e), null, null, 0);
      const bb = /%%BoundingBox:\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(head); if (bb) P.page = bb.slice(1).map(Number);
    } else throw new Error('AI(PDF 호환)·PDF 파일이 아닙니다');
    if (!P.cnt) throw new Error('선(벡터)을 찾지 못했습니다. 사진(그림)만 있거나 PDF 호환 저장을 끈 AI 일 수 있습니다');
    const k = 25.4 / 72, b = P.page || P.box, W = (b[2] - b[0]) * k, H = (b[3] - b[1]) * k;
    // pt → mm, 위아래 뒤집기 (SVG 는 y 가 아래로)
    const fx = d => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => ((+x - b[0]) * k).toFixed(3) + ' ' + ((b[3] - +y) * k).toFixed(3));   // pt → mm, 위아래 뒤집기(엔진 SVG 읽기가 transform 을 몰라도 되게 좌표에 바로)
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + W.toFixed(3) + 'mm" height="' + H.toFixed(3) + 'mm" viewBox="0 0 ' + W.toFixed(3) + ' ' + H.toFixed(3) + '">\n<g fill="none" stroke="#000" stroke-width="0.25">\n' +
      P.paths.map(d => '<path d="' + fx(d.trim()) + '"/>').join('\n') + '\n</g>\n</svg>\n';
    return { svg, paths: P.cnt, pages, note, name: String(name || 'drawing').replace(/\.(ai|pdf)$/i, '') + '.svg' };
  }
  return { convert };
})();
