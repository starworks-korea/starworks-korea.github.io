/* PC 설치판 다리(bridge): 웹 화면 ↔ Rust 엔진. 화면과 엔진 사이의 통로는 이 파일 하나다 (33번 원칙).
   브라우저에서 열면(window.ipc 없음) 아무것도 바꾸지 않는다. */
(function () {
  'use strict';
  if (!window.ipc) return;
  const send = o => window.ipc.postMessage(JSON.stringify(o));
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
  const is3d = () => WB[S.wb].mode === '3d';
  // 나침반(오른쪽 위)과 XYZ 축(오른쪽 아래) — 3D 는 네이티브가 그리고, 이 둘은 웹 화면이 엔진 카메라 방향으로 그린다 (41번 A6)
  let CAM = [0.785, 0.615];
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
  window.draw3d = () => { g.clearRect(0, 0, W, H); if (is3d()) { axes(W - 54, 54, 24, true); axes(W - 40, H - 40, 20, false); } };
  window.nativeCam = (y, p) => { CAM = [y, p]; draw(); };
  const tell3d = () => send({ t: 'mode', is3d: is3d() });

  // 3) 뷰 자리와 크기 (CSS 픽셀 + 배율)
  const viewRect = () => { const r = $('#view').getBoundingClientRect(); send({ t: 'view', x: r.left, y: r.top, w: r.width, h: r.height, dpr: devicePixelRatio || 1 }); };
  new ResizeObserver(viewRect).observe($('#view'));
  addEventListener('resize', viewRect);

  // 4) 뷰 입력. 3D: 왼쪽 = 선·면·점 고르기 전용, 오른쪽 끌기 = 회전(안 움직이고 떼면 메뉴), 가운데(또는 Shift+오른쪽) = 이동, 휠 = 확대 (대표 결정 11/30 02:10). 손가락·펜은 끌기 = 회전
  //    스케치·도면은 원래 화면 동작 그대로
  const dn = cv.onpointerdown, mv = cv.onpointermove, up = cv.onpointerup, wh = cv.onwheel;
  let last = null, moved = 0, hov = 0;
  const at = (e, click) => { const r = cv.getBoundingClientRect(); send({ t: 'pick', x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, click, dlg: !!(click && document.querySelector('.dlg')) }); };   // dlg: 창이 열린 동안의 클릭 (모서리가 면보다 우선)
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
  cv.onpointerup = e => { if (!is3d()) return up(e); if (last && e.button === 0 && moved < 4) { if (e.ctrlKey || e.altKey || e.metaKey) multiFrom3d(); else { MULTI.length = 0; ONE = null; } at(e, true); }
    if (last && e.button === 2 && moved < 4) cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));   // 오른쪽을 안 움직이고 뗌 = 메뉴
    last = null; };   // 끌지 않고 뗌 = 찍어 고르기
  cv.addEventListener('contextmenu', e => { if (is3d() && e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);   // 브라우저의 오른쪽 메뉴 신호는 막고, 위에서 직접 띄운다(끌어 돌릴 때 메뉴가 뜨지 않게)
  cv.onpointercancel = e => { if (!is3d()) return up(e); last = null; };
  cv.onwheel = e => { if (!is3d()) return wh(e); e.preventDefault(); send({ t: 'wheel', d: e.deltaY, ts: performance.now() }); };

  // 5) 명령: 화면의 단추·메뉴 → 엔진 (이름은 Rust 의 UiAction 그대로)
  window.cam = (y, p, m) => cmd('SetViewPreset', (m || 'Iso').split(' ')[0]);
  window.fit = () => cmd('FitAll');
  window.style = s => cmd('SetDisplayMode', { shade: 'Shading', edges: 'ShadingWithEdges', wire: 'Wireframe' }[s] || s);
  Object.assign(ACT, {
    std_new: () => cmd('NewDocument'), std_open: () => openFile('open'), std_save: () => saveFile('stp'),
    std_undo: () => cmd('Undo'), std_redo: () => cmd('Redo'),
    view_fit_all: () => cmd('FitAll'),
    view_zebra: () => cmd('SetDisplayMode', 'ZebraStripes'), view_draft_analysis: () => cmd('SetDisplayMode', 'DraftAnalysis'),
    asm_component: () => cmd('AsmExistingComponent'),
    pd_pad: () => cmd('PadNew'),
  });
  // 메뉴 항목 → 엔진 (없으면 false 를 돌려 원래 동작)
  // 파일 창구(브라우저): 파일을 골라 바이트로 읽고, 엔진에 넘기거나 내려받게 한다. 파일은 이 기기 안에서만 다뤄진다
  const b64 = u8 => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); };
  const pickFile = accept => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.style.display = 'none'; document.body.append(i);
    i.onchange = () => { const f = i.files[0]; i.remove(); if (!f) return res(null); f.arrayBuffer().then(b => res({ name: f.name, u8: new Uint8Array(b) })); }; i.click(); });
  const download = (name, mime, data) => { const u8 = typeof data === 'string' ? Uint8Array.from(atob(data), c => c.charCodeAt(0)) : data; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: mime || 'application/octet-stream' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const CAD3D = '.stp,.step,.igs,.iges,.stl,.obj,.ply,.off,.3mf,.glb';
  const openFile = op => pickFile(CAD3D).then(f => { if (f) { say('읽는 중: ' + f.name); setTimeout(() => send({ t: 'file', op: op || 'open', name: f.name, b64: b64(f.u8) }), 30); } });
  // File > Save: 엔진이 파일을 만들어 nativeFile 로 돌려주면 내려받는다. Save As 는 형식을 고른다
  const saveFile = ext => { say('저장하는 중…'); send({ t: 'save', ext: ext || 'stp' }); };
  window.nativeFile = f => download(f.name, 'application/octet-stream', f.b64);
  const saveAs = () => window.popMenu ? popMenu([{ label: 'STEP (.stp)', fn: () => saveFile('stp') }, { label: 'STL (.stl)', fn: () => saveFile('stl') }], innerWidth / 2 - 80, 120) : saveFile('stp');
  const MENU = { 'Body': 'InsertBody', 'Sketch': 'SketchCommand', 'Open...': () => openFile('open'), 'Save': () => saveFile('stp'), 'Save As...': saveAs }, MDLG = { pd_geo_set: 'InsertGeoSet', pd_pad: 'PadNew' };
  window.menuCmd = it => { if (it.cmd && !MENU[it.label]) { (window.SW && SW.cmd || cmd)(it.cmd, it.arg); return true; }
    const c = (it.dialog && MDLG[it.dialog]) || MENU[it.label]; if (!c) return false; typeof c === 'function' ? c(it) : cmd(c); return true; };
  window.runMenuItem = it => { if (window.menuCmd(it)) return true; if (it.dialog) openDlg(it.dialog); else say(it.label.replace(/\.\.\.$/, '') + (it.info ? ' : ' + it.info : '')); return true; };   // keys.js(단축키)가 부른다. false 면 원래 동작
  // 작업대 모듈(asm.js·part.js·gsd.js·draft.js)이 쓰는 공통 창구 (46번 안내서)
  // 메뉴·아이콘의 Hide/Show: 트리에서 고른 줄(여러 개 포함)을 감추거나 보인다
  const hideSel = () => { const ids = MULTI.length ? MULTI.map(m => m.id) : ONE ? [ONE.id] : N && N.sel != null ? [N.sel] : []; send({ t: 'hide', ids }); };
  MENU['Hide/Show'] = hideSel;
  const subs = [], picks = [];
  window.nativePick = p => picks.forEach(fn => { try { fn(p); } catch (e) { console.warn(e); } });   // 3D 에서 방금 찍은 것
  window.SW = {
    hideSelection: hideSel,
    onPick: fn => { picks.push(fn); return () => { const i = picks.indexOf(fn); if (i >= 0) picks.splice(i, 1); }; },   // 3D 클릭마다 {kind:'face'|'edge'|'line'|'sketch_line'|'point'|'plane', feature, name, face, sketch, a:[x,y,z], b:[x,y,z]}. 돌려주는 함수를 부르면 구독 해제
    native: true, send, cmd,
    state: () => N,                                  // 엔진이 마지막으로 보낸 상태 (N.ext.asm 처럼 모듈 상태 포함)
    onState: fn => subs.push(fn),                    // 상태가 올 때마다 불림
    rowHook: (r, n) => rowHook(r, n),
    pickFile, download, b64, openFile, CAD3D,      // 파일 고르기 Promise<{name,u8}|null>, 내려받기(name,mime,u8|b64), 3D 파일 열기 openFile('open'|'component')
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
      const li = el('li'), kids = n.c || [], open = !S.closed[n.id], real = typeof n.id === 'number';
      const r = el('div', `row k-${n.k}${(ONE ? ONE.id === n.id : N && N.sel === n.id) ? ' sel' : ''}${n.hid ? ' hid' : ''}${(N && N.inwork === n.id) || n.inwork ? ' inwork' : ''}`,
        `<span class="tw">${kids.length ? (open ? '−' : '+') : ''}</span><span class="gl">${GLYPH[n.k] || ''}</span><span class="nm">${esc(n.label)}</span>`);
      r.querySelector('.tw').onclick = e => { e.stopPropagation(); S.closed[n.id] = open; tree(); };
      if (MULTI.some(m => m.id === n.id)) r.classList.add('sel');
      r.onclick = e => {
        // Alt 또는 Ctrl 을 누른 채 누르면 여러 개를 함께 고른다(모든 작업대 트리 공통)
        if (e.altKey || e.ctrlKey || e.metaKey) { e.preventDefault(); return multiToggle(n); }
        MULTI.length = 0; ONE = real ? null : { id: n.id, label: n.label, k: n.k };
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
          { label: 'Properties', shortcut: 'Alt+Enter', dis: true }, { label: 'Open Sub-Tree', dis: true }, { label: 'Selection Sets...', dis: true },
          { label: 'Define In Work Object', key: 'W', fn: () => cmd('DefineInWorkObject', n.id) },
          { sep: true }, { label: 'Cut', shortcut: 'Ctrl+X', dis: true }, { label: 'Copy', shortcut: 'Ctrl+C', dis: true }, { label: 'Paste', shortcut: 'Ctrl+V', dis: true }, { label: 'Paste Special...', dis: true },
          { label: 'Delete', key: 'D', shortcut: 'Del', fn: () => cmd('DeleteFeature', n.id) },
          { sep: true }, { label: n.label + ' object', children: [{ label: 'Definition...', key: 'E', fn: () => cmd('EditFeature', n.id) }]
            .concat(n.k === 'body' && !n.used ? [{ sep: true }].concat(['Assemble', 'Add', 'Remove', 'Intersect'].map(op => ({ label: op + '...', fn: () => (window.PartDesign && PartDesign.boolean ? PartDesign.boolean(op, n.id) : cmd('ApplyBoolean', { op, target: 0, tool: n.id, snap: null })) }))) : []) },], e.clientX, e.clientY);
      };
      li.append(r);
      if (kids.length && open) { const ul = el('ul'); kids.forEach(c => ul.append(walk(c))); li.append(ul); }
      return li;
    };
    const ul = el('ul'); ul.append(walk(treeData())); box.append(ul);
  };

  // 7) 문서 탭
  const tabs = () => {
    const bar = $('#tabbar'); bar.querySelectorAll('.doctab.ntab').forEach(x => x.remove()); const o = $('#docname'); if (o) o.parentNode.style.display = 'none';
    const first = bar.firstChild, docs = N && N.docs.length ? N.docs : ['(문서 없음)'];
    docs.forEach((name, i) => {
      const on = !N || i === N.active, t = el('div', 'doctab ntab' + (on ? '' : ' off'),
        `<img alt="" src="icons/${WB[S.wb].icon}.svg"><span>${esc(name)}</span>` + (N && N.docs.length ? '<span class="x">×</span>' : ''));
      t.onclick = () => { if (N && !on) cmd('ActivateDocument', i); };
      const x = t.querySelector('.x'); if (x) x.onclick = e => { e.stopPropagation(); cmd('CloseDocument', i); };
      bar.insertBefore(t, first);
    });
  };

  // 8) 엔진 → 화면
  const lat = { n: 0, sum: 0, max: 0 };
  ACT.gsd_helix = () => ACT.Helix && ACT.Helix(); ACT.gsd_spiral = () => ACT.Spiral && ACT.Spiral();   // GSD 도구막대 단추 → gsd.js 의 동작
  let ONE = null;                                     // 그냥 눌러 고른 줄 가운데 엔진이 모르는 것(바디 줄 등)
  const MULTI = [];                                   // 트리에서 함께 고른 것들(Alt·Ctrl+누름)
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
    popMenu(hs.concat(window.PartDesign && PartDesign.boolean ? [{ label: 'Boolean Operations...', fn: () => PartDesign.boolean(null, bid(B), bid(A)) }, { sep: true }] : [{ label: 'Boolean Operations', dis: true }, { sep: true }]).concat(ops), e.clientX, e.clientY);
  };
  // 다른 모듈이 그리는 트리(조립 트리 등)의 줄에도 같은 여러 개 고르기를 붙인다: 줄을 만든 뒤 SW.rowHook(r, n)
  const rowHook = (r, n) => {
    if (MULTI.some(m => m.id === n.id)) r.classList.add('sel');
    r.addEventListener('click', e => { if (e.altKey || e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); multiToggle(n); } else { MULTI.length = 0; ONE = null; } }, true);
    r.addEventListener('contextmenu', e => { if (bodies2() && (MULTI.some(m => m.id === n.id) || pickedBodies().some(b => b.id === n.id))) { e.preventDefault(); e.stopImmediatePropagation(); multiMenu(e); } }, true);
  };
  cv.addEventListener('contextmenu', e => { if (is3d() && bodies2()) { e.preventDefault(); e.stopImmediatePropagation(); multiMenu(e); } }, true);
  // 문서가 없을 때 작업대 도구를 누르면 그 작업대의 새 문서부터 만든다
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.ib'); const n = b && b.dataset.n || ''; if (N && !N.docs.length && /^(pd|gsd)_/.test(n)) cmd('NewDocument'); }, true);
  // 끌 때 브라우저가 아이콘·글자를 '선택'해 회색으로 칠하는 것을 막는다(입력 칸은 그대로)
  document.addEventListener('selectstart', e => { const t = e.target.nodeType === 1 ? e.target : e.target.parentElement; if (!(t && t.closest('input,textarea,select,[contenteditable]'))) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });
  window.nativeState = s => {
    N = s;
    const mock2d = S.wb === 'bg';          // 화면에서만 도는 작업대는 엔진 상태로 덮지 않음
    if (!mock2d && s.wb && s.wb !== S.wb) { S.wb = s.wb; S.sel = null; }
    S.style = s.style;
    bars(); tabs(); tree(); draw(); tell3d(); viewRect();
    if (add3d) { add3d = false; addSel(); tree(); setTimeout(multiSay, 60); syncSel(); }   // 엔진의 '선택됨' 글 다음에 몇 개 골랐는지 보인다
    syncDlg(s);
    if (!!s.pendsk !== !!S.pendsk) { S.pendsk = !!s.pendsk; s.pendsk ? notice('Sketch', '스케치할 평면이나 평평한 면을 찍으세요 (트리의 xy plane 도 됩니다)', () => send({ t: 'sketchcancel' })) : notice(); }
    subs.forEach(f => { try { f(s); } catch (e) { console.error(e); } });
    if (s.msg) say(s.msg);
  };
  // 8) 대화상자: 엔진이 연 창을 웹 화면의 같은 창으로 보여 주고, 값은 엔진으로 돌려보낸다 (44번 기획서)
  let DLG = null, shut = ['', 0];                // {key, el} / 방금 닫은 창(늦게 온 상태로 다시 열리지 않게)
  const padVals = (d, id) => { const n = d.querySelector('input[data-l="Length"]'), c = d.querySelectorAll('fieldset')[1]?.querySelectorAll('input[type=checkbox]') || [];
    return { id, length: +n.value, mirrored: !!c[0]?.checked, reverse: !!c[1]?.checked }; };
  const syncDlg = s => {
    const q = s.dlg, key = q ? q.kind + q.id : null;
    if (DLG && (DLG.key !== key || !DLG.el.isConnected)) { if (DLG.el.isConnected) DLG.el.remove(); DLG = null; }
    if (!q || DLG || (shut[0] === key && performance.now() - shut[1] < 400)) return;
    if (q.kind === 'PadEdit' || q.kind === 'Pad') {
      openDlg('pd_pad'); const d = document.querySelector('.dlg'); if (!d) return; DLG = { key, el: d };
      d.querySelector('.dt span').textContent = 'Pad Definition — ' + q.name;
      if (q.nosketch) say('Pad: 닫힌 윤곽이 있는 스케치가 없습니다 — 먼저 Sketch 를 그리세요');
      const n = d.querySelector('input[data-l="Length"]'); n.value = q.length; n.min = 0.001; n.step = 1;
      const fs = d.querySelectorAll('fieldset'), ck = fs[1].querySelectorAll('input[type=checkbox]'); ck[0].checked = q.mirrored; ck[1].checked = q.reverse;
      const sel = fs[1].querySelector('input.selection'); if (sel) sel.value = q.sketch || 'Sketch';
      d.querySelector('.tabs')?.remove();        // 둘째 탭(Second Limit·Thin Pad)은 엔진에 아직 없어 감춘다
      const ty = fs[0].querySelector('select'); if (ty) { ty.disabled = true; ty.title = '지금은 Dimension 만 됩니다'; }
      const pv = () => { const v = padVals(d, q.id); if (v.length > 0) cmd('PadPreview', v); };
      n.oninput = pv; ck[0].onchange = pv; ck[1].onchange = pv;
      const close = () => { shut = [key, performance.now()]; DLG = null; d.remove(); };
      d.querySelector('.dt button').onclick = () => { cmd('CloseDialog'); close(); };
      d.querySelector('.bt .more')?.remove();     // 둘째 열(Second Limit·Thin Pad)도 엔진에 아직 없다
      d.querySelectorAll('.bt button').forEach(b => { const t = b.textContent.trim();
        b.onclick = () => { const v = padVals(d, q.id);
          if (t === 'Cancel') { cmd('CloseDialog'); return close(); }
          if (!(v.length > 0)) return say('Length 는 0 보다 커야 합니다');
          if (t === 'Preview') return cmd('PadPreview', v);
          if (q.kind === 'Pad') cmd('CommitPad', v); else { cmd('UpdatePad', v); cmd('CloseDialog'); } close(); }; });
      n.focus(); n.select();
    }
  };

  window.nativeStatus = s => say(s);
  window.nativeAck = (ts, frameMs) => {
    const d = performance.now() - ts; lat.n++; lat.sum += d; lat.max = Math.max(lat.max, d);
    if (lat.n % 120 === 0) send({ t: 'lat', avg: lat.sum / lat.n, max: lat.max, n: lat.n });
  };

  viewRect(); tell3d(); send({ t: 'ready' });
})();
