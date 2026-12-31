/* 어셈블리 작업대 연결 (46번 안내서, 기획서 70번). 이 파일과 src/asm.rs 만 고친다.
   도구막대·메뉴·트리·창을 엔진의 어셈블리 명령에 잇는다. 계산은 모두 Rust(src/asm.rs + 엔진), 여기는 화면만 그린다.
   엔진이 없는 곳(window.SW 없음)에서는 아무것도 하지 않는다. PC 설치판과 브라우저(WASM)판이 같은 파일을 쓴다. */
(function () {
  'use strict';
  if (!window.SW) return;
  const cmd = (c, a) => SW.cmd(c, a), asm = (op, o) => SW.send(Object.assign({ t: 'asm', op }, o || {}));
  let N = null, A = { kind: 'none' };            // 엔진의 마지막 상태 / 그 가운데 어셈블리 칸(ext.asm)
  const pull = () => { N = SW.state(); A = (N && N.ext && N.ext.asm) || { kind: 'none' }; };
  const isProd = () => A.kind === 'prod', inCtx = () => !!A.ctx, hasTree = () => !!A.tree;
  const is3d = () => WB[S.wb].mode === '3d';

  /* ───── 1) 아이콘: 아직 파일이 없는 것은 여기 그림을 쓴다 (모양은 42번: 강철빛 파랑 = 몸체, 주황 = 새로·움직임, 초록 = 결과) ───── */
  const box = (x, y, s, t, l, r) => `<path d="M${x} ${y + s * .25}l${s * .5} ${-s * .25} ${s * .5} ${s * .25} ${-s * .5} ${s * .25}z" fill="${t}"/><path d="M${x} ${y + s * .25}l${s * .5} ${s * .25}v${s * .55}l${-s * .5} ${-s * .25}z" fill="${l}"/><path d="M${x + s} ${y + s * .25}l${-s * .5} ${s * .25}v${s * .55}l${s * .5} ${-s * .25}z" fill="${r}"/><path d="M${x} ${y + s * .25}l${s * .5} ${-s * .25} ${s * .5} ${s * .25}v${s * .55}l${-s * .5} ${s * .25} ${-s * .5} ${-s * .25}z M${x} ${y + s * .25}l${s * .5} ${s * .25} ${s * .5} ${-s * .25} M${x + s * .5} ${y + s * .5}v${s * .55}" fill="none" stroke="#1E3A8A" stroke-width="1.4" stroke-linejoin="round"/>`;
  const steel = (x, y, s) => box(x, y, s, '#DCE9FD', '#8DB4F0', '#4A76C4');
  const pale = (x, y, s) => box(x, y, s, '#F8FAFC', '#E2E8F0', '#CBD5E1');
  const star = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="#EA580C" stroke="#fff" stroke-width="1.4"/><path d="M${x - 4.5} ${y}h9M${x} ${y - 4.5}v9" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`;
  const svg = b => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">${b}</svg>`);
  const ICONS = {
    asm_new_part: svg(steel(7, 10, 30) + star(37, 12)),
    // New Component = 형상 없는 빈 묶음: 점선 테두리 상자 + 트리 가지 (New Part 의 꽉 찬 상자와 모양으로 구별, 검수 12차)
    asm_new_component: svg(`<path d="M7 17.5l15-7.5 15 7.5-15 7.5zM7 17.5v16.5l15 7.5 15-7.5V17.5M22 25v16.5" fill="#F8FAFC" stroke="#4A76C4" stroke-width="1.8" stroke-dasharray="3 2" stroke-linejoin="round"/>` +
      `<path d="M14 26v9h6M14 30h6" fill="none" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/><rect x="19" y="28" width="4" height="4" fill="#8DB4F0"/><rect x="19" y="33" width="4" height="4" fill="#8DB4F0"/>` + star(37, 12)),
    asm_new_product: svg(pale(4, 16, 22) + steel(20, 20, 22) + star(37, 12)),
    asm_multi_inst: svg(steel(2, 22, 18) + steel(15, 15, 18) + steel(28, 8, 18)),
    asm_explode: svg(steel(4, 24, 17) + steel(27, 7, 17) + `<path d="M18 27l10-10M23 17h5v5" fill="none" stroke="#EA580C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`),
    asm_update: svg(`<path d="M24 8a16 16 0 0 1 15.2 11" fill="none" stroke="#16A34A" stroke-width="4" stroke-linecap="round"/><path d="M41.5 9.5l-1.2 11-10-4.2z" fill="#16A34A"/><path d="M24 40a16 16 0 0 1-15.2-11" fill="none" stroke="#16A34A" stroke-width="4" stroke-linecap="round"/><path d="M6.5 38.5l1.2-11 10 4.2z" fill="#16A34A"/>` + steel(15, 15, 18)),
  };
  const fixIcons = root => (root || document).querySelectorAll('img').forEach(i => { const m = /icons\/(asm_[a-z_]+)\.svg$/.exec(i.getAttribute('src') || ''); if (m && ICONS[m[1]]) i.src = ICONS[m[1]]; });

  /* ───── 2) 명령 ───── */
  // 문서가 하나도 없으면(다 지운 뒤) 새 Product 부터 만들고 그 위에서 명령을 이어 한다 — 어셈블리는 Product 에서 시작 (대표 11/30)
  let afterProd = null;
  const needProd = (name, fn) => () => {
    if (A.kind === 'none') { afterProd = [fn, performance.now()]; cmd('NewProduct'); return; }
    if (!isProd()) return say(name + ' : Product(조립) 문서에서 쓰는 명령입니다. 트리 맨 위 Product 를 두 번 누르면 조립으로 돌아갑니다'); fn(); };
  const RUN = {
    // 제자리 편집 중에도 됨: asm.rs 가 먼저 그 Product 로 돌아간 뒤 넣는다 (대표 12/03)
    asm_new_component: () => inCtx() ? cmd('AsmNewGroup', false) : needProd('New Component', () => cmd('AsmNewGroup', false))(),
    asm_new_product: () => inCtx() ? cmd('AsmNewGroup', true) : needProd('New Product', () => cmd('AsmNewGroup', true))(),
    asm_new_part: () => inCtx() ? asm('newIn', { enter: false }) : needProd('New Part', () => cmd('AsmNewPart'))(),
    // 브라우저판: 파일을 바이트로 읽어 넣는 길(공용 File > Open 창구 + 엔진의 바이트 읽기)이 생길 때까지 안내만 한다. PC 설치판은 파일 창이 뜬다
    asm_component: needProd('Existing Component', () => window.SWWEB ? (typeof SW.openFile === 'function') ? SW.openFile('component') : say('Existing Component : 브라우저에서 파일을 읽어 넣는 기능은 준비 중입니다. 지금은 New Part 로 만들거나, 열려 있는 Part 를 Insert > 열린 Part 문서에서 넣기로 넣을 수 있습니다') : cmd('AsmExistingComponent')),
    asm_multi_inst: needProd('Define Multi Instantiation', () => { if (!(A.sel && !A.sel.group)) return say('Define Multi Instantiation : 먼저 여러 개로 만들 부품을 트리나 화면에서 고르세요'); cmd('AsmOpenMultiInst'); }),
    asm_manipulation: needProd('Manipulation', () => cmd('AsmOpenManipulation')),
    asm_coincidence: needProd('Coincidence Constraint', () => cmd('AsmStartCommand', 'Coincidence')),
    asm_contact: needProd('Contact Constraint', () => cmd('AsmStartCommand', 'Contact')),
    asm_offset: needProd('Offset Constraint', () => cmd('AsmStartCommand', 'Offset')),
    asm_fix: needProd('Fix Component', () => cmd('AsmStartCommand', 'Fix')),
    asm_angle: needProd('Angle Constraint', () => cmd('AsmStartCommand', 'Angle')),
    asm_quick: needProd('Quick Constraint', () => cmd('AsmStartCommand', 'Quick')),
    asm_snap: needProd('Snap', () => cmd('AsmStartCommand', 'Snap')),
    // Fix Together: 트리에서 Ctrl 로 고른 부품들을 지금 서로 자리 그대로 묶는다
    asm_fix_together: needProd('Fix Together', () => { const ids = [...new Set((SW.selection ? SW.selection() : []).map(m => nodeOf(m.id)).filter(n => n && n.k === 'inst').map(n => n.comp))];
      if (ids.length < 2) return say('Fix Together : 먼저 트리에서 묶을 부품을 둘 이상 고르세요 (하나를 누르고 나머지는 Ctrl 을 누른 채 누름)'); cmd('AsmFixTogether', ids); }),
    asm_update: needProd('Update All', () => cmd('AsmUpdate')),
    asm_explode: needProd('Explode', () => openExplodeDlg()),
    asm_pos_comp: needProd('Existing Component With Positioning', () => openPosCompDlg()),
    asm_replace: needProd('Replace Component', () => openReplaceDlg()),
    asm_reorder: needProd('Graph Tree Reordering', () => openReorderDlg()),
    asm_reuse_pat: needProd('Reuse Pattern', () => openReusePatDlg()),
    asm_smart_move: needProd('Smart Move', () => openSmartMoveDlg()),
    asm_symmetry: needProd('Assembly Symmetry', () => openAsmSymmetryDlg()),
    asm_feat_add: needProd('Assembly Add', () => openAsmBoolDlg('Add')),
    asm_feat_remove: needProd('Assembly Remove', () => openAsmBoolDlg('Remove')),
    asm_feat_split: needProd('Assembly Split', () => runAsmPartFeat('pd_split')),
    asm_feat_hole: needProd('Assembly Hole', () => runAsmPartFeat('pd_hole')),
    asm_feat_pocket: needProd('Assembly Pocket', () => runAsmPartFeat('pd_pocket')),
    asm_object: () => {
      if (A.sel && !A.sel.group) return actPart(A.sel.id);
      if (N && N.sel) return cmd('EditFeature', N.sel);
      say('먼저 트리나 3D 화면에서 편집할 부품이나 구속을 선택하세요');
    },
  };
  const TIPS = {
    asm_new_component: 'New Component (부품을 담는 묶음)', asm_new_product: 'New Product (하위 조립)', asm_new_part: 'New Part (새 부품을 만들어 Product 에 넣기)',
    asm_component: 'Existing Component (파일에서 부품 넣기)', asm_multi_inst: 'Define Multi Instantiation (고른 부품을 여러 개로)',
    asm_manipulation: 'Manipulation (부품을 끌어 옮기기·돌리기)', asm_explode: 'Explode (어셈블리 분해도 생성·미리보기)',
    asm_coincidence: 'Coincidence Constraint (평면 면 2개를 같은 평면으로, 원통 면 2개는 축 맞춤)',
    asm_contact: 'Contact Constraint (평면 면 2개를 맞닿게)', asm_offset: 'Offset Constraint (평면 면 2개 사이 거리)', asm_fix: 'Fix Component (부품 고정)', asm_angle: 'Angle Constraint (평면 면 2개 사이 각도)', asm_quick: 'Quick Constraint (면 2개를 찍으면 알맞은 구속)', asm_snap: 'Snap (면 2개를 찍어 맞닿게 옮기기만)', asm_fix_together: 'Fix Together (고른 부품을 한 덩어리로)', asm_update: 'Update All (구속 다시 풀기)',
  };
  const BOOL = ['Assemble', 'Add', 'Remove', 'Intersect'];

  /* ───── 3) 메뉴: 있는 항목은 글자·대화상자 id 로 잇고(SW.menus·SW.dialogs), Insert 에 없는 것(New Component·New Product·New Part·Fix·Update)은 끼워 넣는다 ───── */
  const mi = (label, icon, fn) => ({ label, icon, fn });
  const newItems = () => [mi('New Component', 'asm_new_component', RUN.asm_new_component), mi('New Product', 'asm_new_product', RUN.asm_new_product), mi('New Part', 'asm_new_part', RUN.asm_new_part)];
  const fromDocs = () => (A.partDocs && A.partDocs.length ? [{ label: '열린 Part 문서에서 넣기', children: A.partDocs.map(([i, n]) => ({ label: n, fn: () => cmd('AsmInsertFromDoc', i) })) }] : []);
  const asmInsert = items => {
    // 목록(dialogs.json)에 이미 있는 줄은 그 자리에서 우리 명령으로 바꾸고(준비 중 표시를 뗌), 없는 줄만 끼워 넣는다
    const own = { 'New Component': ['asm_new_component', RUN.asm_new_component], 'New Product': ['asm_new_product', RUN.asm_new_product], 'New Part': ['asm_new_part', RUN.asm_new_part], 'Fix': ['asm_fix', RUN.asm_fix] };
    // 그 밖의 우리 줄에는 할 일(fn)을 직접 단다 — 한글 모드에서 글자가 바뀌어도 글자로 판별하지 않게 (영어 원문은 여기서만 읽음)
    const direct = {
      'Object': RUN.asm_object,
      'Coincidence...': RUN.asm_coincidence, 'Contact...': RUN.asm_contact, 'Offset...': RUN.asm_offset, 'Existing Component...': RUN.asm_component,
      'Existing Component With Positioning...': RUN.asm_pos_comp, 'Replace Component...': RUN.asm_replace, 'Graph tree reordering...': RUN.asm_reorder,
      'Reuse Pattern...': RUN.asm_reuse_pat,
      'Define Multi-Instantiation...': RUN.asm_multi_inst, 'Fast Multi-Instantiation': RUN.asm_multi_inst, 'Manipulation...': RUN.asm_manipulation,
      'Smart Move...': RUN.asm_smart_move, 'Explode...': RUN.asm_explode,
      'Angle...': RUN.asm_angle, 'Fix Together...': RUN.asm_fix_together, 'Quick Constraint': RUN.asm_quick, 'Snap': RUN.asm_snap,
      'Split...': RUN.asm_feat_split, 'Hole...': RUN.asm_feat_hole, 'Pocket...': RUN.asm_feat_pocket,
      'Add...': RUN.asm_feat_add, 'Remove...': RUN.asm_feat_remove, 'Symmetry...': RUN.asm_symmetry,
    };
    const tie = i => !i || i.sep ? i : own[i.label] ? mi(i.label, own[i.label][0], own[i.label][1]) : direct[i.label] ? Object.assign({}, i, { fn: direct[i.label], dis: false })
      : i.children ? Object.assign({}, i, { children: i.children.map(tie) }) : i;
    items = items.map(tie);
    const has = l => items.some(i => i && i.label && i.label.replace(/\.\.\.$/, '') === l), out = items.slice();
    const at = out.findIndex(i => i && /^Existing Component/.test(i.label || ''));
    out.splice(at < 0 ? 0 : at + 1, 0, ...fromDocs());
    out.unshift(...newItems().filter(i => !has(i.label)));
    if (!has('Fix')) { const k = out.findIndex(i => i && /^(Angle|Offset)/.test(i.label || '')), j = out.findIndex((i, n) => n > k && i && i.sep); out.splice(k < 0 ? out.length : (j < 0 ? out.length : j), 0, mi('Fix', 'asm_fix', RUN.asm_fix)); }
    if (!has('Update All')) out.push({ sep: true }, mi('Update All', 'asm_update', RUN.asm_update), { label: 'Show All Components', fn: () => cmd('AsmSetAllVisible', true) });
    return out;
  };
  const openBool = op => { if (A.kind !== 'part') return say(op + ' : Part 문서에서 쓰는 명령입니다. 부품을 두 번 눌러 활성화한 뒤 쓰세요'); cmd('OpenBoolean', op); };

  /* ───── 4) 트리: Product 를 보고 있을 때와, 조립 안에서 부품을 고칠 때(트리 전체가 그대로 보임) ───── */
  const G = { grp: '▣', con: '⚓', inst: '⬡', part: '⬡', prod: '⬢' };
  const moveMenu = id => [{ label: 'Product 바로 아래', fn: () => asm('moveInto', { comp: id, group: 0 }) }, ...(A.groups || []).filter(g => g[0] !== id).map(g => ({ label: g[1], fn: () => asm('moveInto', { comp: id, group: g[0] }) }))];
  // 제자리 편집 중 다른 부품의 바디를 지금 고치는 부품에 더하거나 뺌 (대표 11/30). 엔진 명령이 정해질 때까지는 asm.rs 가 안내만 한다
  const pid = id => { const m = /^p(\d+):(.+)$/.exec(String(id)); return m ? [+m[1], /^\d+$/.test(m[2]) ? +m[2] : 0] : null; };
  const partOf = inst => { let r = ''; const w = n => { if (n.comp === inst && n.k === 'part') r = n.label; (n.c || []).forEach(w); }; if (A.tree) w(A.tree); return r; };
  const openBoolFrom = (op, inst, body, name) => { const P = window.PartDesign; if (P && typeof P.boolean === 'function') { P.extCmd = P.extCmd || 'ApplyBooleanFromPart'; return P.boolean(op, { part: partOf(inst) || name, instance: inst, body, name }); } asm('boolPart', { bop: op || 'Boolean', inst, body, name }); };   // body: null = 파트 전체, 0 = PartBody, 번호 = Body.N
  const boolFrom = (inst, body, name) => ({ label: 'Boolean (' + ((A.ctx && A.ctx.part) || '활성 부품') + ' 에)', children: [{ label: 'Boolean...', fn: () => openBoolFrom(null, inst, body, name) }, ...BOOL.map(op => ({ label: op, fn: () => openBoolFrom(op, inst, body, name) }))] });
  // 여러 개 고르기: 공용 트리(bridge.js)와 같은 조작(Alt·Ctrl+누름). 조립 트리는 이 파일이 그리므로 목록도 여기서 들고, SW.selection()/clearSelection() 에 이어 준다
  // 목록은 공용 것(SW.select / SW.selection / SW.clearSelection) 하나만 쓴다 — 3D 에서 Ctrl 로 고른 것, Space 로 가리기와 같은 목록 (검수 4차)
  const nodeOf = id => { let r = null; const w = n => { if (r) return; if (n.id === id) r = n; else (n.c || []).forEach(w); }; if (A.tree) w(A.tree); if (!r && N && N.tree) w(N.tree); return r; };
  const msel = () => (SW.selection ? SW.selection() : []).map(m => Object.assign({}, m, selInfo(nodeOf(m.id) || m)));
  const setSel = list => { if (!SW.select) return; SW.select(null, false); list.forEach(m => SW.select({ id: m.id, label: m.label, k: m.k }, true)); };
  const selInfo = n => {                            // 줄 → { 바디인가, 어느 부품(instance), 바디 id(0 = PartBody) }
    if (n.k === 'body') { const o = pid(n.id); return o ? { body: true, inst: o[0], bid: o[1] } : { body: true, inst: A.ctx ? A.ctx.instance : 0, bid: +n.id || 0 }; }
    if (n.k === 'inst' || n.k === 'part') return { body: !n.act, inst: n.comp, bid: 0, whole: true };   // 다른 부품 줄 = 그 부품의 PartBody
    return { body: false };
  };
  let lastRow = null, lastAt = '';                              // 방금 그냥 눌러 고른 줄 — Ctrl·Alt+누름 때 이것부터 목록에 넣는다(하나 누르고, 둘째를 Ctrl+누름)
  const toggleSel = n => { const cur = SW.selection ? SW.selection() : [], first = lastRow || (A.sel && nodeOf(A.sel.id));
    if (!cur.length && first && first.id !== n.id) cur.push({ id: first.id, label: first.label, k: first.k });
    const i = cur.findIndex(m => m.id === n.id); if (i >= 0) cur.splice(i, 1); else cur.push({ id: n.id, label: n.label, k: n.k });
    setSel(cur); const M = msel(), two = M.length === 2 && M.every(m => m.body); drawTree(); say(M.length + '개 고름: ' + M.map(m => m.label).join(', ') + (two ? ' — 오른쪽 단추로 Boolean' : '')); };
  const pairMenu = (x, y) => {                      // 바디 둘을 고른 상태의 오른쪽 메뉴
    const mine = m => !A.ctx || m.inst === A.ctx.instance, P = window.PartDesign, ext = m => ({ part: partOf(m.inst) || m.label, instance: m.inst, body: m.whole ? null : m.bid, name: m.label });
    const [a, b] = msel(), done = () => { setSel([]); drawTree(); };
    if (!(P && typeof P.boolean === 'function')) return popMenu([{ label: 'Boolean Operations', dis: true, keepDim: true }], x, y);
    if (mine(a) && mine(b)) {                       // 같은 부품의 바디 둘 — 공용 트리와 같은 메뉴
      const run = (op, main, sub) => { cmd('ApplyBoolean', { op, target: main.bid, tool: sub.bid, snap: null }); done(); };
      const pair = op => [{ label: `메인: ${a.label}  ←  ${b.label}`, fn: () => run(op, a, b) }, { label: `메인: ${b.label}  ←  ${a.label}`, fn: () => run(op, b, a) }];
      return popMenu([{ label: 'Boolean Operations...', fn: () => { P.boolean(null, b.bid, a.bid); done(); } }, { sep: true }].concat(BOOL.map(op => ({ label: op, children: pair(op) }))), x, y);
    }
    if (!mine(a) && !mine(b)) return popMenu([{ label: 'Boolean : 한쪽은 지금 고치는 부품의 바디여야 합니다', dis: true, keepDim: true }], x, y);
    const main = mine(a) ? a : b, sub = mine(a) ? b : a;   // 메인 = 지금 고치는 부품의 바디, 서브 = 다른 부품에서 당겨 올 바디
    return popMenu([{ label: `Boolean Operations... (메인: ${main.label}  ←  ${sub.whole ? sub.label : (partOf(sub.inst) || '다른 부품') + ' / ' + sub.label})`, fn: () => { P.boolean(null, ext(sub), main.bid); done(); } }, { sep: true }]
      .concat(BOOL.map(op => ({ label: op, fn: () => { P.boolean(op, ext(sub), main.bid); done(); } }))), x, y);
  };
  // 오른쪽 단추 메뉴: CATIA V5 의 뼈대와 순서(36번 자료)를 따른다 (대표 11/30). 아직 없는 것은 회색으로 자리만 둔다
  //   Center graph · Reframe On · Hide/Show · Properties · Open Sub-Tree · Selection Sets… | Cut · Copy · Paste · Paste Special… · Delete | "X object ▸" · (종류별)
  /* V233.106 대표님 12/25: 기능이 아예 없는 줄(NONE)은 흐리게 두지 않고 메뉴에서 뺌(gone). 지금 상태에서만 안 되는 줄은 흐리게 둠 */
  const NONE = new Set(['Open Sub-Tree', 'Selection Sets...', 'Cut', 'Paste Special...', 'Generate Numbering', 'Product Init', 'Unload Components', 'Load Components', 'Manage Representations', 'Manage Representations...', 'Activate Node', 'Deactivate Node', 'Selective Load...', 'Product Data Filtering...', 'Deactivate']);
  const off = (label, shortcut) => ({ label, dis: true, shortcut, gone: NONE.has(label), keepDim: !NONE.has(label) });
  // 그래픽 속성(Properties·Reset Properties): 조립 트리의 줄 id 를 그대로 파트 웹 창구에 넘김 (part.rs 가 c:N·pN:part·pN:PartBody·pN:번호 꼴을 받음)
  let dragComp = null;
  { const st = document.createElement('style'); st.textContent = '#tree .row.dropok{outline:2px dashed #facc15;outline-offset:-2px;background:rgba(250,204,21,.22)}'; document.head.append(st); }
  // Constraints 줄 옆의 현황: 구속 수, 안 맞는 수 (없으면 안내)
  const conNote = n => { const L = n.c || [], bad = L.filter(x => x.bad).length;
    return ` <small style="opacity:.75;font-weight:normal">${L.length ? `${L.length}개${bad ? ` · <span style="color:#fca5a5">안 맞음 ${bad} — Update(Ctrl+U)로 맞추기</span>` : ' · 모두 맞음'}` : '없음'}</small>`; };
  // 구속 줄 앞 "업데이트 필요" 표시 (대표 12/06 "위치가 바뀌었다는 표시를 아이콘 앞에"): 지금 자리에서 안 맞는 구속, 묶음 줄은 하나라도 있으면
  const isConG = n => /^g:Constraints/.test(String(n && n.id));   // 단계마다 Constraints 줄 (맨 위 g:Constraints, 묶음 안 g:Constraints:<묶음>)
  const conUpd = n => (n.k === 'con' && n.bad) || (isConG(n) && (n.c || []).some(x => x.bad));
  // 트리에서 고른 구속 줄 (대표 12/06 "찍었을 때 색깔로, Delete 로 지우기") — 관련 부품은 3D 에서 선택 색
  let conSel = null;
  { const st = document.createElement('style'); st.textContent = '#tree .row .updm{color:#ff4d4d;font-weight:700;margin-right:2px}'; document.head.append(st); }
  const gOk = n => !!(window.PartDesign && PartDesign.properties) && n && n.k !== 'con' && n.id !== 'more' && !isConG(n);
  // Product 줄 = 그 아래 부품 전부 (묶음 줄은 빼고 부품 인스턴스만)
  const gOne = n => { if (n.k !== 'prod') return [{ id: n.id, k: n.k }]; const out = []; const w = q => { if (q.k === 'inst') out.push({ id: q.id, k: q.k }); else (q.c || []).forEach(w); }; if (A.tree) w(A.tree); return out; };
  const gArr = a => (a.length > 1 ? a : a.length === 1 ? a[0] : null);
  const gT = n => { const M = SW.selection ? SW.selection() : []; return gArr(M.length > 1 && M.some(m => m.id === n.id) ? M.map(m => ({ id: m.id, k: m.k })) : gOne(n)); };
  const skel = (n, e, o) => {                       // o = { hide: fn, del: fn, work: fn, object: [줄들], more: [줄들] }
    const row = e.currentTarget;
    return [{ label: 'Center graph', fn: () => row && row.scrollIntoView && row.scrollIntoView({ block: 'center' }) }, { label: 'Reframe On', key: 'R', fn: () => cmd('FitAll') },
      o.hide ? { label: 'Hide/Show', key: 'H', fn: o.hide } : off('Hide/Show'), gOk(n) ? { label: 'Properties', shortcut: 'Alt+Enter', fn: () => PartDesign.properties(gT(n)) } : off('Properties', 'Alt+Enter'), ...(gOk(n) && PartDesign.graphicReset ? [{ label: 'Reset Properties', fn: () => PartDesign.graphicReset(gT(n)) }] : []), off('Open Sub-Tree'), off('Selection Sets...'),
      ...(o.work ? [{ label: 'Define In Work Object', key: 'W', fn: o.work }] : []), { sep: true },
      off('Cut', 'Ctrl+X'), o.copy ? { label: 'Copy', shortcut: 'Ctrl+C', fn: o.copy } : off('Copy', 'Ctrl+C'), o.paste ? { label: 'Paste', shortcut: 'Ctrl+V', fn: o.paste } : off('Paste', 'Ctrl+V'), off('Paste Special...'), o.del ? { label: 'Delete', key: 'D', shortcut: 'Del', fn: o.del } : off('Delete', 'Del'), { sep: true },
      { label: n.label + ' object', children: o.object && o.object.length ? o.object : [off('Definition...')] }, ...(o.more || [])];
  };
  const compMenu = () => ({ label: 'Components', children: [...newItems(), mi('Existing Component...', 'asm_component', RUN.asm_component), ...fromDocs(),
    { label: 'Existing Component With Positioning...', fn: RUN.asm_pos_comp },
    { label: 'Replace Component...', fn: RUN.asm_replace },
    { label: 'Graph Tree Reordering', fn: RUN.asm_reorder },
    off('Generate Numbering'), off('Product Init'), off('Unload Components'), off('Load Components'), off('Manage Representations'),
    { label: 'Reuse Pattern...', fn: RUN.asm_reuse_pat },
    { label: 'Define Multi Instantiation...', icon: 'asm_multi_inst', fn: RUN.asm_multi_inst }, { label: 'Fast Multi Instantiation', icon: 'asm_multi_inst', fn: RUN.asm_multi_inst }] });
  const tailMenu = () => [{ label: 'Representations', children: [off('Manage Representations...'), off('Activate Node'), off('Deactivate Node')] }, off('Selective Load...'), off('Product Data Filtering...')];
  // Hide/Show: 지금 고치는 부품의 줄은 공용 창구(여러 개·PartBody 포함)와 같은 길, 다른 부품의 줄은 그 Part 문서의 표시를 바꾼다(asm.rs hideIn)
  const mine = id => typeof id === 'number' || /^g:/.test(String(id)), fid = id => { const m = /^p(\d+):(\d+|PartBody|GeoSet)$/.exec(String(id)); return m ? (/^\d+$/.test(m[2]) ? { inst: +m[1], id: +m[2] } : { inst: +m[1], box: m[2] }) : null; };
  const hideRow = n => () => {
    const M = SW.selection ? SW.selection() : [], many = M.length > 1 && M.some(m => m.id === n.id), ids = many ? M.map(m => m.id) : [n.id];
    const own = ids.filter(mine), far = ids.map(fid).filter(Boolean);
    if (own.length === 1 && !many && typeof n.id === 'number' && n.k !== 'body' && n.k !== 'gset') cmd('ToggleFeatureVisibility', n.id); else if (own.length) SW.send({ t: 'hide', ids: own });
    far.forEach(f => asm('hideIn', f));
  };
  // 링크 달린 바디 사본(Paste Special > As Result With Link): 줄 번호가 링크의 피처나 바디와 같으면 그 링크 (part.rs bodyLinks)
  const linkOf = id => ((N && N.ext && N.ext.part && N.ext.part.bodyLinks) || []).find(l => l.feature === id || l.body === id) || null;
  // 소재 넣기(3D 측정 스레드의 SWMaterial 창구, 있으면 줄을 보임): 부품 줄 = 'inst:번호', Product 줄 = 'product'
  const matItem = key => (window.SWMaterial && SWMaterial.dialog) ? [{ label: 'Apply Material...', fn: () => SWMaterial.dialog(key) }] : [];
  const rowMenu = (n, e) => {
    const x = e.clientX, y = e.clientY, show = o => popMenu(skel(n, e, o), x, y);
    // 조립(Product)에서 부품 둘을 고른 상태 → 부품끼리 Boolean (엔진: ApplyBoolean 의 target·tool 이 부품 번호)
    if (!inCtx() && isProd()) { const P2 = (SW.selection ? SW.selection() : []).map(m => nodeOf(m.id)).filter(q => q && q.k === 'inst');
      if (P2.length === 2 && (SW.selection() || []).length === 2 && P2.some(q => q.id === n.id)) { const [a, b] = P2, run = (op, main, sub) => boolAsk(op, main, sub);
        const pair = op => [{ label: `메인: ${a.label}  ←  ${b.label}`, fn: () => run(op, a, b) }, { label: `메인: ${b.label}  ←  ${a.label}`, fn: () => run(op, b, a) }];
        return popMenu([{ label: 'Boolean Operations', dis: true, keepDim: true }, { sep: true }].concat(BOOL.map(op => ({ label: op, children: pair(op) })), [{ sep: true }, { label: 'Fix Together', fn: RUN.asm_fix_together }]), x, y); } }
    { const M = msel(); if (M.length === 2 && M.every(m => m.body) && M.some(m => m.id === n.id)) return pairMenu(x, y); }
    if (n.k === 'prod') return show(inCtx()
      ? { object: [{ label: 'Edit', key: 'E', fn: () => cmd('AsmBack') }, off('Open in New Window')], more: tailMenu() }
      : { paste: clipOk() ? () => pasteTo(0) : null, object: [{ label: 'Edit', key: 'E', fn: () => cmd('SetWorkbench', 'Assembly') }, off('Open in New Window')],
          more: [compMenu(), ...tailMenu(), ...matItem('product'), { sep: true }, { label: 'Update All', icon: 'asm_update', shortcut: 'Ctrl+U', fn: RUN.asm_update }, { label: 'Show All Components', fn: () => cmd('AsmSetAllVisible', true) }] });
    if (n.k === 'con') return show(inCtx() ? { object: [off('Definition...')] }
      : { del: () => cmd('AsmDeleteConstraint', n.con), object: [n.val != null ? { label: 'Definition...', key: 'E', fn: () => editCon(n) } : off('Definition...'), off('Deactivate'), { label: 'Update', shortcut: 'Ctrl+U', fn: RUN.asm_update }] });
    if (n.k === 'inst' || n.k === 'grp' || n.k === 'part') {
      const id = n.comp;
      const mv = id != null ? [{ sep: true }, { label: 'Move Up in Tree', shortcut: '↑', fn: () => asm('moveRow', { inst: id, dir: -1 }) }, { label: 'Move Down in Tree', shortcut: '↓', fn: () => asm('moveRow', { inst: id, dir: 1 }) }] : [];   // 대표 12/03
      if (inCtx()) {                               // 부품을 고치는 중: 다른 부품은 옮겨 가거나, 그 바디를 당겨 와 Boolean
        const part = n.k !== 'grp';
        return show({ hide: part && !n.act ? () => asm('hideComp', { inst: id }) : null, object: part ? [n.act ? off('Edit') : { label: 'Edit', key: 'E', fn: () => actPart(id) }, { label: 'Open in New Window', key: 'N', fn: () => asm('openNew', { inst: +id }) }] : [off('Edit')],
          more: (part && !n.act ? [boolFrom(id, null, n.label), ...tailMenu()] : tailMenu()).concat(mv) });
      }
      cmd('SelectFeature', id);
      const part = n.k !== 'grp';
      return show({ hide: () => cmd('ToggleFeatureVisibility', id), del: n.k === 'part' ? null : () => askDelete(id),
        copy: n.k === 'part' ? null : () => copyComps(id), paste: clipOk() ? () => pasteTo(id) : null,
        object: part ? [{ label: 'Edit', key: 'E', fn: () => actPart(id) }, { label: 'Open in New Window', key: 'N', fn: () => asm('openNew', { inst: +id }) }]
          : [off('Edit'), { label: 'Open in New Window', key: 'N', fn: () => asm('focusGroup', { inst: id }) }],   // 하위 Product·Component: 자기 하위 트리만 (대표 12-02)
        more: [compMenu(), ...tailMenu(), ...(part ? matItem('inst:' + id) : []), ...(window.SWScan && SWScan.rowItems ? SWScan.rowItems(id, n) : []), { sep: true },
          ...(n.k === 'inst' && !n.fixed ? [{ label: 'Fix', icon: 'asm_fix', key: 'F', fn: () => cmd('AsmStartCommand', 'Fix') }] : []),
          ...(n.k !== 'part' ? [{ label: '묶음으로 옮기기', children: moveMenu(id) }] : []),
          ...(n.k !== 'part' ? [{ label: '이것만 따로 저장', children: [['STEP (.stp)', 'stp'], ['STEP (.stpZ)', 'stpz'], ['STL (.stl)', 'stl'], ['3MF (.3mf)', '3mf']].map(([l, e]) => ({ label: l, fn: () => exportSel(e, [id]) })) }] : []), ...(n.broken ? [{ sep: true }, { label: 'Relink File...', fn: () => relinkOne(n.src) }, { label: 'Desk...', fn: () => openDesk() }] : []), ...mv] });
    }
    if (typeof n.id === 'number') {                // 지금 고치는 부품의 피처 (공용 트리와 같은 뼈대)
      cmd('SelectFeature', n.id);
      return show({ hide: hideRow(n), work: () => cmd('DefineInWorkObject', n.id), del: () => cmd('DeleteFeature', n.id),
        object: [{ label: n.k === 'sketch' ? 'Edit' : 'Definition...', key: 'E', fn: () => cmd('EditFeature', n.id) }]
          .concat(n.k === 'body' && !n.used ? [{ sep: true }].concat(BOOL.map(op => ({ label: op + '...', fn: () => (window.PartDesign && PartDesign.boolean ? PartDesign.boolean(op, n.id) : cmd('ApplyBoolean', { op, target: 0, tool: n.id, snap: null })) }))) : []),
        // 바디 순서 옮기기(공용 트리의 같은 줄, part.js moveBody 와 같은 명령). PartDesign.moveBody 는 "마지막에 누른 바디 줄"을 쓰는데
        // 메뉴 줄을 누르는 순간 그것이 비워지므로, 이 줄의 바디 번호를 직접 실어 보낸다
        more: (n.k === 'body' && window.PartDesign && PartDesign.moveBody ? [{ sep: true }, { label: 'Move Up in Tree', shortcut: '↑', fn: () => SW.send({ t: 'part', op: 'moveBody', body: n.id, dir: -1, end: false }) }, { label: 'Move Down in Tree', shortcut: '↓', fn: () => SW.send({ t: 'part', op: 'moveBody', body: n.id, dir: 1, end: false }) }] : []).concat(linkOf(n.id) && window.PartDesign && PartDesign.isolateLink ? [{ sep: true }, { label: 'Isolate', fn: () => PartDesign.isolateLink(linkOf(n.id).feature) }] : []) });   // Isolate: 링크 달린 붙이기(Solid.N)의 링크를 끊음 (공용 트리와 같은 줄, V144)
    }
    const o = inCtx() && n.k === 'body' && pid(n.id);   // 다른 부품의 바디 줄
    if (o) return show({ hide: fid(n.id) ? hideRow(n) : null, object: [{ label: 'Edit', key: 'E', fn: () => actPart(o[0]) }], more: [boolFrom(o[0], o[1], n.label)] });
    if (/^g:/.test(String(n.id))) return show({ hide: hideRow(n), work: n.id === 'g:PartBody' ? () => cmd('DefineInWorkObject', 0) : null, object: [off('Definition...')] });   // 지금 고치는 파트의 PartBody
    show({ hide: fid(n.id) ? hideRow(n) : null, object: [off('Definition...')] });   // 다른 부품의 기준 평면·피처 줄
  };
  // 처음 보는 조립(파일에서 연 것 등, 부품이 여럿)은 트리를 닫힌 채로 (대표 12/06 00:13 "모든 파일을 다 열어서 하지 말고 아래 트리가 닫힌 상태로")
  // 부품을 고르면 그 부품이 든 줄들을 펼치고 붉은 글씨로, 고른 줄이 보이게 굴림 (같은 말씀 "어느 트리에 있는지")
  const seenProd = new Set(); let pathKey = '', pathIds = new Set(), pathScroll = false;
  let foldMsg = '';
  // 12/31: Multi Instantiation·여러 부품 넣기처럼 한 번에 부품이 2개 넘게 새로 생기면 새 부품 줄은 닫힌 채로(147부품이 부품 속 평면·피처까지 다 펼쳐져 1,000줄 넘던 것)
  const seenInst = new Map();
  const foldNewInst = (t, nm) => { const known = seenInst.get(nm), now = new Set(), fresh = [];
    const walk = n => (n.c || []).forEach(k => { if (k.k === 'inst' || k.k === 'grp') { now.add(k.id); if (known && !known.has(k.id) && (k.c || []).length) fresh.push(k.id); } walk(k); }); walk(t);
    seenInst.set(nm, now); if (fresh.length > 1) fresh.forEach(id => { S.closed[id] = true; }); };
  const treeFold = () => { const t = A.tree; if (!t || t.k !== 'prod' || inCtx()) return; const nm = (N && N.docs && N.docs[N.active]) || t.label, m = (N && N.msg) || '';
    foldNewInst(t, nm);
    // 파일에서 막 연 조립(열기 알림이 새로 뜸)이거나, 처음 보는 조립에 부품이 여럿이면
    const justOpened = /^(열기|읽|불러|Open)/.test(m) && m + '|' + nm !== foldMsg, fresh = !seenProd.has(nm) && (A.comps || []).length > 1;
    seenProd.add(nm); if (!justOpened && !fresh) return; foldMsg = m + '|' + nm;
    const fold = n => (n.c || []).forEach(k => { if ((k.c || []).length) S.closed[k.id] = true; fold(k); }); fold(t); };
  const treePath = () => { const t = A.tree, sid = A.sel && A.sel.id; const k = sid == null ? '' : String(sid); if (k === pathKey) return; pathKey = k; pathIds = new Set(); if (!t || sid == null) return;
    const find = (n, up) => { if ((n.k === 'inst' || n.k === 'grp') && +n.comp === +sid) return up; for (const c of n.c || []) { const r = find(c, up.concat([n])); if (r) return r; } return null; };
    const up = find(t, []); if (!up) return; up.forEach(n => { pathIds.add(n.id); delete S.closed[n.id]; }); pathScroll = true; };
  { const st = document.createElement('style'); st.textContent = '#tree .row.onpath>.nm{color:#ff4d4d!important;font-weight:600}' +
      // 활성 위치 (대표 12/28 "어느 구조에 들어와 있는지 굵은 글씨·밑줄로 분명히"): 고른 색(주황)과 다른 하늘색 띠 + 굵은 밑줄 + 「활성」 꼬리표, 트리 맨 위 경로 줄
      '#tree .row.actv{box-shadow:inset 4px 0 0 #38bdf8;background:rgba(8,24,64,.62)}#tree .row.actv.sel{background:var(--orange)}' +
      '#tree .row.actv>.nm{font-weight:800;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;color:#fff!important}' +
      '#tree .actbadge{display:inline-block;margin-left:6px;padding:0 6px;border-radius:8px;background:#38bdf8;color:#0f172a;font-size:10px;font-weight:700;line-height:15px;text-decoration:none;vertical-align:1px}' +
      '#tree .actbar{display:flex;align-items:center;gap:6px;margin:0 0 4px;padding:3px 8px;border-radius:4px;background:rgba(15,23,42,.78);border-left:4px solid #38bdf8;color:#fff;font-size:12px;cursor:pointer;max-width:520px;overflow:hidden;text-overflow:ellipsis}' +
      '#tree .actbar b{color:#7dd3fc;font-weight:700}#tree .actbar .sep{opacity:.6}#tree .actbar .cur{font-weight:800;text-decoration:underline;text-underline-offset:3px}';
    document.head.append(st); }
  // 활성 묶음(하위 Product·Component): 두 번 누르면 그 묶음이 활성 — 새 부품·Existing Component 가 그 안으로 들어감. 맨 위 Product 를 두 번 누르면 전체로
  let actGrp = null, actDoc = '', clickT = 0;
  const prodKey = () => (A.ctx && A.ctx.product) || (N && N.docs && N.docs[N.active]) || '';
  const findGrp = (n, id, up) => { if (!n) return null; if (n.k === 'grp' && +n.comp === id) return up.concat([n]); for (const c of n.c || []) { const r = findGrp(c, id, up.concat([n])); if (r) return r; } return null; };
  const findAct = (n, up) => { if (!n) return null; if (n.act) return up.concat([n]); for (const c of n.c || []) { const r = findAct(c, up.concat([n])); if (r) return r; } return null; };
  // 지금 활성 위치: 맨 위부터 활성 줄까지의 줄 목록 (제자리 편집 중이면 고치는 부품, 아니면 활성 묶음, 없으면 맨 위 Product)
  const actPath = () => { const t = A.tree; if (!t) return [];
    if (inCtx()) return findAct(t, []) || [t];
    if (actGrp != null && (actDoc !== prodKey() || !findGrp(t, actGrp, []))) actGrp = null;
    return actGrp != null ? findGrp(t, actGrp, []) : [t]; };
  const activateGrp = n => { actGrp = n ? +n.comp : null; actDoc = prodKey(); drawTree();
    const root = A.tree ? A.tree.label : 'Product';
    say(n ? n.label + ' 활성 — 이제 New Part·Existing Component 는 이 안으로 들어갑니다 (전체로 돌아가려면 맨 위 ' + root + ' 를 두 번 누르세요)' : root + ' 활성 — 전체 조립'); };
  window.SWAsmActive = { path: () => { pull(); return actPath().map(n => n.label); }, grp: () => actGrp, set: id => { pull(); const p = id == null ? null : findGrp(A.tree, +id, []); activateGrp(p ? p[p.length - 1] : null); return !!p || id == null; } };
  const drawTree = () => {
    const boxEl = $('#tree'); boxEl.hidden = !S.treeOn; boxEl.innerHTML = ''; treeFold(); treePath();
    const AP = actPath(), actId = AP.length ? AP[AP.length - 1].id : null;
    const ctxMode = inCtx(), picked = SW.selection ? SW.selection() : [];
    // 지금 고치는 부품의 안쪽은 공용 트리의 자료(N.tree)를 그대로 그린다 — 불리언 아래의 바디, Boolean 메뉴, 여러 개 고르기가 단독 파트와 같아짐 (파트 검수 16판)
    const walk = (n, common) => {
      const graft = ctxMode && n.k === 'part' && n.act && N && N.tree && Array.isArray(N.tree.c), inner = common || graft;
      const li = el('li'), kids = (graft ? N.tree.c : n.c) || [], open = !S.closed[n.id], real = typeof n.id === 'number';
      // 고른 부품의 이름 줄을 선택 색으로 (3D 에서 찍어도, 트리에서 눌러도 같음 — 대표 11/30)
      const sel = n.k === 'con' ? conSel === n.con : conSel == null && ((N && real && N.sel === n.id) || (!!A.sel && (n.k === 'inst' || n.k === 'grp') && (n.id === A.sel.id || n.comp === A.sel.id)) || inSelSet(n) || (SW.trailHas && SW.trailHas(n)) || (prodPick && (n.k === 'prod' || n.k === 'inst' || n.k === 'grp')) || (ctxPick != null && ctxPick === n.id)), inwork = n.inwork || (ctxMode && real && N && N.inwork === n.id);
      const r = el('div', `row k-${n.k}${sel ? ' sel' : ''}${n.hid ? ' hid' : ''}${inwork ? ' inwork' : ''}${n.act ? ' act' : ''}${n.bad ? ' bad' : ''}`,
        `<span class="tw">${kids.length ? (open ? '−' : '+') : ''}</span>${conUpd(n) ? '<span class="updm" title="위치가 바뀌어 구속이 맞지 않습니다 — Update(Ctrl+U)를 누르면 구속 자리로 돌아갑니다">⟳</span>' : ''}<span class="gl">${G[n.k] || GLYPH[n.k] || ''}</span><span class="nm">${esc(n.label)}${isConG(n) ? conNote(n) : ''}${n.fixed ? ' <small title="Fix">⚓</small>' : ''}${n.broken ? ' <small class="lnkbad" title="부품 파일을 찾지 못했습니다 — 오른쪽 단추 > Relink File... 또는 File > Desk...">⚠ 링크 끊김</small>' : ''}</span>`);
      r.querySelector('.tw').onclick = e => { e.stopPropagation(); S.closed[n.id] = open; drawTree(); };
      // 끌어서 구조 바꾸기 (대표 12/06 00:01 "드래그로 Part1 을 Component1 으로"): 부품·묶음 줄을 묶음 줄이나 Product 줄에 놓으면 그 아래로 옮김. 자리·구속은 그대로, Undo 됨
      if (!ctxMode && (n.k === 'inst' || n.k === 'grp') && n.comp != null) { r.draggable = true;
        r.ondragstart = e => { dragComp = { id: +n.comp, label: n.label }; try { e.dataTransfer.setData('text/plain', String(n.comp)); e.dataTransfer.effectAllowed = 'move'; } catch (x) {} };
        r.ondragend = () => { dragComp = null; document.querySelectorAll('#tree .row.dropok').forEach(x => x.classList.remove('dropok')); }; }
      if (!ctxMode && (n.k === 'grp' || n.k === 'prod')) { const gid = n.k === 'prod' ? 0 : +n.comp;
        r.ondragover = e => { if (!dragComp || dragComp.id === gid) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'move'; } catch (x) {} r.classList.add('dropok'); };
        r.ondragleave = () => r.classList.remove('dropok');
        r.ondrop = e => { if (!dragComp || dragComp.id === gid) return; e.preventDefault(); r.classList.remove('dropok'); const d = dragComp; dragComp = null; asm('moveInto', { comp: d.id, group: gid }); }; }
      if (picked.some(m => m.id === n.id)) r.classList.add('sel');
      if (pathIds.has(n.id) && n.k !== 'prod') r.classList.add('onpath');
      if (n.id === actId && !common) { r.classList.add('actv'); r.title = '지금 활성 위치'; const nm = r.querySelector('.nm'); if (nm) nm.insertAdjacentHTML('beforeend', '<span class="actbadge">' + (ctxMode ? '고치는 중' : '활성') + '</span>'); }
      r.onclick = e => { if (n.k === 'con' && !ctxMode) { gRow = null; lastRow = null; conSel = n.con; localSel = null; if (picked.length) setSel([]);
          cmd('SelectFeatures', { ids: (n.comps || []).map(Number) }); drawTree();
          return say(n.label + (n.bad ? ' — 지금 자리에서 맞지 않습니다. Update(Ctrl+U)를 누르면 구속 자리로 돌아갑니다' : '') + ' · Delete 키로 지웁니다'); }
        if (conSel != null) { conSel = null; }
        if (e.altKey || e.ctrlKey || e.metaKey) { e.preventDefault(); return toggleSel(n); } gRow = n; const wasProd = prodPick; prodPick = false; const wasInst = ctxPick; ctxPick = null; lastRow = n; lastAt = JSON.stringify(N && N.sel); if (picked.length) { setSel([]); if (!real) drawTree(); }
        // Product·묶음 줄은 한 번 누름을 잠깐 미룸: 두 번 누르면(활성화) 아래 부품 전체가 선택 색으로 물들지 않게 (대표 12/28)
        if (!ctxMode && (n.k === 'prod' || n.k === 'grp')) { clearTimeout(clickT); if (e.detail > 1) return; clickT = setTimeout(() => pickProd(n), 280); return; }
        if (ctxMode && n.k === 'prod') { prodPick = true; asm('pickProduct'); drawTree(); return say(n.label + ' 선택 — 조립 전체 (두 번 누르면 조립으로 돌아갑니다)'); }   // 부품을 제자리에서 고치는 중에도 Product 줄이 선택 색으로 (대표 12/02)
        if (wasProd) { cmd('ContextTintAll', { on: false }); drawTree(); }
        if (ctxMode && n.k === 'inst' && !n.act && n.comp != null) { ctxPick = n.id; asm('pickInst', { inst: +n.comp }); drawTree(); return say(n.label + ' 선택 — 두 번 누르면 이 부품을 그 자리에서 활성화합니다'); }   // 제자리 편집 중 다른 부품 줄: 트리·3D 강조 (검수 AF 12-02)
        if (wasInst != null) { asm('pickInst', { inst: 0 }); drawTree(); }
        localSel = null;
        if (real) cmd('SelectFeature', n.id); else say(n.label + (n.k === 'part' || (ctxMode && n.k === 'inst') ? (n.act ? ' : 지금 고치는 부품' : ' : 두 번 누르면 이 부품을 그 자리에서 활성화합니다') : '')); };
      r.ondblclick = () => { clearTimeout(clickT);
        if (n.k === 'prod') { if (ctxMode) return cmd('AsmBack'); activateGrp(null); return cmd('SetWorkbench', 'Assembly'); }
        if (n.k === 'inst' || n.k === 'part') return n.act ? say(n.label + ' : 지금 고치는 부품입니다') : actPart(n.comp);
        if (n.k === 'grp') { if (ctxMode) return say(n.label + ' (묶음) : 맨 위 Product 를 두 번 눌러 조립으로 돌아간 뒤 이 묶음을 두 번 누르면 활성이 됩니다'); if (picked.length) setSel([]); cmd('SelectFeatures', { ids: [] }); return activateGrp(actGrp === +n.comp ? null : n); }
        if (real) return cmd('EditFeature', n.id);
        if (n.k === 'con' && n.val != null && !ctxMode) return editCon(n);
        if (n.k === 'con') return say(n.label + (n.bad ? ' : 지금 자리에서 맞지 않는 구속입니다. Update All 을 눌러 보세요' : ''));
        const own = String(n.id).match(/^p(\d+):/); if (own) actPart(+own[1]);   // 다른 부품의 피처 → 그 부품을 활성화
      };
      r.oncontextmenu = e => { e.preventDefault(); closeMenus(); rowMenu(n, e); fixIcons($('#layer')); };
      // 구속 도구가 면을 기다리는 동안 부품의 xy·yz·zx plane 줄 = 그 부품의 기준 평면을 구속 면으로 (대표님 12/15 "축과 축처럼 평면과 평면도"). asm.rs op refPick
      r.addEventListener('click', e => { if (!A.cmd || n.k !== 'plane' || n.ref == null || e.ctrlKey || e.metaKey) return; const m = pid(n.id); if (!m || !m[0]) return;
        e.stopImmediatePropagation(); e.preventDefault(); asm('refPick', { inst: m[0], ref: n.ref }); }, true);
      if (common && SW.rowHook) {                  // 공용 줄: 여러 개 고르기와 바디 둘 Boolean 메뉴는 공용 것을 그대로 붙임
        r.onclick = () => { gRow = n; lastRow = null; if (ctxPick != null) { ctxPick = null; asm('pickInst', { inst: 0 }); } if (real) cmd('SelectFeature', n.id); else { say('선택됨: ' + n.label); drawTree(); } };
        // 다른 부품 줄을 먼저 그냥 누르고 이 줄을 Ctrl+누름 → 먼저 고른 줄부터 목록에 (공용 목록은 그 줄을 모름)
        r.addEventListener('click', e => { if ((e.altKey || e.ctrlKey || e.metaKey) && lastRow && SW.select && !SW.selection().length) SW.select({ id: lastRow.id, label: lastRow.label, k: lastRow.k }, true); }, true);
        SW.rowHook(r, n);
      }
      li.append(r);
      if (kids.length && open) { const ul = el('ul'); kids.forEach(c => ul.append(walk(c, inner))); li.append(ul); }
      return li;
    };
    const ul = el('ul'); ul.append(walk(A.tree));
    // 트리 맨 위 경로 줄: 지금 들어와 있는 곳 (누르면 그 줄로 굴림)
    if (AP.length) { const bar = el('div', 'actbar', '<b>' + (ctxMode ? '고치는 중' : '활성') + '</b> ' + AP.map((n, i) => i === AP.length - 1 ? '<span class="cur">' + esc(n.label) + '</span>' : esc(n.label)).join(' <span class="sep">›</span> '));
      bar.title = '지금 활성 위치 — 누르면 트리에서 그 줄로'; bar.onclick = e => { e.stopPropagation(); const r = boxEl.querySelector('.row.actv'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); };
      boxEl.append(bar); }
    boxEl.append(ul);
    if (pathScroll) { pathScroll = false; const r = boxEl.querySelector('.row.sel'); if (r && r.scrollIntoView) r.scrollIntoView({ block: 'nearest' }); }
  };
  // 따로 연 부품(자기만 보임): 트리 맨 위에 그 Product 로 돌아가는 줄
  const parentRow = () => {
    if (hasTree() || A.kind !== 'part' || !A.parent) return;
    const boxEl = $('#tree'), r = el('div', 'row k-prod asmback', `<span class="tw"></span><span class="gl">${G.prod}</span><span class="nm">${esc(A.parent[1])}</span>`);
    r.title = '두 번 누르면 조립(Assembly Design)으로 돌아갑니다'; r.onclick = () => say(A.parent[1] + ' : 두 번 누르면 조립으로 돌아갑니다'); r.ondblclick = () => cmd('AsmBack');
    boxEl.prepend(r);
  };

  /* ───── 5) 창: 엔진이 연 창을 그대로 보여 주고 값은 엔진으로 돌려보낸다 ───── */
  let DLG = null, shut = ['', 0], manipAt = null, manipOne = false;   // manipOne: Manipulation 창의 '부품 하나만 옮기기' (화면이 기억, 집을 때 엔진에 보냄)
  const closeDlg = () => { if (DLG) { shut = [DLG.key, performance.now()]; if (DLG.el.isConnected) DLG.el.remove(); DLG = null; } };
  const frame = (title, key, body, buttons) => {
    const d = win(title); d.classList.add('asmdlg'); d.append(el('div', 'db', body));
    const bt = el('div', 'bt');
    buttons.forEach(([t, fn, color]) => { const b = el('button', '', (color ? `<i style="background:var(--${color})"></i>` : '') + esc(t)); b.dataset.b = t; b.onclick = fn; bt.append(b); });
    d.append(bt); d.querySelector('.dt button').onclick = () => { cmd('AsmDlgCancel'); closeDlg(); };
    DLG = { key, el: d }; return d;
  };
  const cancel = ['Cancel', () => { cmd('AsmDlgCancel'); closeDlg(); }, 'cancel'];
  // 구속 값 고치는 창 (CATIA Constraint Definition 구성: Name · Type · Supporting Elements · Status · Value). 엔진 창이 아니라 화면이 띄우고 OK 에서 AsmEditConstraint 를 보냄
  // 부품끼리 Boolean: 바로 적용하지 않고 메인·서브를 보여 주는 확인 창 (CATIA 의 Assemble/Add/Remove/Intersect 창)
  const boolAsk = (op, main, sub) => {
    closeDlg();
    const d = frame(op, 'local:bool', `<fieldset><div class="f"><label>${op === 'Remove' ? 'Remove' : op === 'Intersect' ? 'Intersect' : op}</label><input type="text" class="selection" readonly value="${esc(sub.label || '')}"></div>
      <div class="f"><label>${op === 'Remove' ? 'From' : 'To'}</label><input type="text" class="selection" readonly value="${esc(main.label || '')}"></div></fieldset>`, []);
    const bt = d.querySelector('.bt');
    const ok = () => { closeDlg(); cmd('ApplyBoolean', { op, target: main.comp, tool: sub.comp, snap: null }); setSel([]); drawTree(); };
    [['OK', ok, 'ok'], ['Cancel', closeDlg, 'cancel']].forEach(([t, fn, c]) => { const x = el('button', '', `<i style="background:var(--${c})"></i>` + t); x.dataset.b = t; x.onclick = fn; bt.append(x); });
    d.querySelector('.dt button').onclick = closeDlg;
    d.tabIndex = -1; d.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } };
    setTimeout(() => d.focus(), 0);
  };
  const editCon = n => {
    if (n.val == null) return say(n.label + ' : 이 구속에는 고칠 값이 없습니다 (Offset·Angle 만)');
    closeDlg(); const ang = n.unit === 'deg';
    const d = frame('Constraint Definition', 'local:con', `<fieldset><div class="f"><label>Name</label><input type="text" readonly value="${esc(n.name || '')}"></div>
      <div class="f"><label>Type</label><input type="text" readonly value="${esc(n.ctype || '')}"></div>
      <div class="f"><label>Supporting Elements</label><input type="text" class="selection" readonly value="${esc(n.who || '')}"></div>
      <div class="f"><label>Status</label><input type="text" readonly value="${n.bad ? 'Not verified' : 'Verified'}"></div>
      <div class="f"><label>${ang ? 'Angle' : 'Offset'}</label><input type="number" data-v step="${ang ? 5 : 0.5}"><span class="u">${ang ? 'deg' : 'mm'}</span></div></fieldset>`, []);
    const i = d.querySelector('[data-v]'), bt = d.querySelector('.bt');
    const ok = () => { const v = +i.value; if (i.value === '' || !isFinite(v)) return say((ang ? 'Angle' : 'Offset') + ' 값을 숫자로 넣으세요'); cmd('AsmEditConstraint', { id: n.con, value: v }); closeDlg(); };
    [['OK', ok, 'ok'], ['Cancel', closeDlg, 'cancel']].forEach(([t, fn, c]) => { const b = el('button', '', `<i style="background:var(--${c})"></i>` + t); b.dataset.b = t; b.onclick = fn; bt.append(b); });
    d.querySelector('.dt button').onclick = closeDlg;
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); ok(); } };
    i.value = n.val; setTimeout(() => { i.focus(); i.select(); }, 0);
  };
  const setVal = (i, v) => { if (i && document.activeElement !== i && String(i.value) !== String(v)) i.value = v; };
  const BUILD = {
    AsmManipulation(q) {
      const rows = [['Drag along axis', [['AlongX', 'X'], ['AlongY', 'Y'], ['AlongZ', 'Z']]], ['Drag along plane', [['PlaneXY', 'XY'], ['PlaneYZ', 'YZ'], ['PlaneXZ', 'XZ']]], ['Drag around axis', [['RotX', 'X'], ['RotY', 'Y'], ['RotZ', 'Z']]]];
      const d = frame('Manipulation Parameters', 'AsmManipulation', `<fieldset>${rows.map(([l, b]) => `<div class="f"><label>${l}</label><div class="seg">${b.map(([m, t]) => `<button data-m="${m}">${t}</button>`).join('')}</div></div>`).join('')}
        <label class="ck"><input type="checkbox" data-r>With respect to constraints</label>
        <label class="ck" title="끄면 하위 조립에 든 부품을 집을 때 그 하위 조립이 통째로 움직입니다 (트리에서 고른 하위 조립 안을 집으면 그 하위 조립째)"><input type="checkbox" data-one>부품 하나만 옮기기 (하위 조립을 풀지 않고)</label></fieldset><p class="hint">부품을 왼쪽 단추로 끌어 옮깁니다. 하위 조립에 든 부품을 집으면 하위 조립이 통째로 움직입니다. 고정(Fix)된 부품은 움직이지 않습니다. 빈 곳을 끌면 화면이 돕니다.</p>`,
        [['OK', () => { cmd('AsmDlgOk'); closeDlg(); }, 'ok'], cancel]);
      d.querySelectorAll('.seg button').forEach(b => b.onclick = () => asm('dlgSet', { mode: b.dataset.m }));
      // 끌 부품을 가리지 않게 뷰의 오른쪽 아래 구석에 띄운다 (검수 11판). 제목 줄을 끌어 옮긴 자리는 다음에 열 때도 그대로
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!d.isConnected) return; const v = $('#view').getBoundingClientRect();
        const at = manipAt || [v.right - d.offsetWidth - 12, v.bottom - d.offsetHeight - 12];
        d.style.left = Math.max(8, Math.min(innerWidth - d.offsetWidth - 8, at[0])) + 'px'; d.style.top = Math.max(8, Math.min(innerHeight - d.offsetHeight - 8, at[1])) + 'px'; }));
      d.querySelector('.dt').addEventListener('pointerup', () => { const r = d.getBoundingClientRect(); manipAt = [r.left, r.top]; });
      d.querySelector('[data-r]').onchange = e => asm('dlgSet', { respect: e.target.checked });
      const one = d.querySelector('[data-one]'); one.checked = manipOne; one.onchange = e => { manipOne = e.target.checked; };
    },
    AsmMultiInst(q) {
      const vals = d => ({ count: Math.max(1, Math.round(+d.querySelector('[data-c]').value || 1)), spacing: +d.querySelector('[data-s]').value || 0, axis: +(d.querySelector('input[name=asmax]:checked') || { value: 0 }).value });
      const d = frame('Multi Instantiation', 'AsmMultiInst', `<fieldset><div class="f"><label>Component to Instantiate</label><input type="text" class="selection" readonly data-comp></div>
        <div class="f"><label>Parameters</label><select disabled><option>Instance(s) &amp; Spacing</option></select></div>
        <div class="f"><label>New instance(s)</label><input type="number" data-c min="1" max="500" step="1"></div>
        <div class="f"><label>Spacing</label><input type="number" data-s step="1"><span class="u">mm</span></div></fieldset>
        <fieldset><legend>Reference Direction</legend><div class="f"><label>Axis</label><div class="seg">${['x', 'y', 'z'].map((t, i) => `<label class="ck"><input type="radio" name="asmax" value="${i}">${t}</label>`).join('')}</div></div></fieldset>`,
        [['OK', () => { if (!(A.dlg && A.dlg.comp)) return say('Multi Instantiation : 먼저 여러 개로 만들 부품을 고르세요'); cmd('AsmDlgOk', vals(d)); closeDlg(); }, 'ok'], cancel]);
      d.querySelectorAll('input[type=number],input[type=radio]').forEach(i => i.onchange = () => { DLG.touch = performance.now(); asm('dlgSet', vals(d)); });
    },
    AsmOffset(q) {
      const d = frame('Constraint Properties', 'AsmOffset', `<fieldset><div class="f"><label>Type</label><input type="text" readonly value="Offset"></div>
        <div class="f"><label>Component 1</label><input type="text" class="selection" readonly data-a></div><div class="f"><label>Component 2</label><input type="text" class="selection" readonly data-b></div>
        <div class="f"><label>Orientation</label><input type="text" readonly value="Undefined"></div>
        <div class="f"><label>Offset</label><input type="number" data-v step="0.5"><span class="u">mm</span></div></fieldset>`,
        [['OK', () => { const v = +d.querySelector('[data-v]').value; if (!isFinite(v)) return say('Offset 값을 숫자로 넣으세요'); cmd('AsmAddOffset', { value: v }); closeDlg(); }, 'ok'], cancel]);
      const n = d.querySelector('[data-v]'); n.value = q.value; setTimeout(() => { n.focus(); n.select(); }, 0);
    },
    Boolean(q) {
      const d = frame(q.op, 'Boolean' + q.op, `<fieldset><div class="f"><label>${q.op}</label><select data-tool></select></div>
        <div class="f"><label>${q.op === 'Remove' ? 'From' : 'To'}</label><select data-target></select></div>
        <div class="f"><label>After</label><input type="text" readonly data-after></div></fieldset><p class="hint" data-none hidden>바디가 하나뿐입니다. Insert &gt; Body 로 바디를 더 만들고 그 안에 Pad 를 만드세요.</p>`,
        [['OK', () => { if (!(A.dlg && A.dlg.tool)) return say(q.op + ' : 더하거나 뺄 바디가 없습니다'); cmd('AsmDlgOk'); }, 'ok'], cancel]);
      d.querySelector('[data-tool]').onchange = e => asm('dlgSet', { tool: +e.target.value });
      d.querySelector('[data-target]').onchange = e => asm('dlgSet', { target: +e.target.value });
    },
    BooleanAsk(q) {
      frame('Boolean : 면이 어긋나 있습니다', 'BooleanAsk' + q.op, `<p style="margin:0 0 6px">두 바디의 면이 ${q.count}곳에서 조금 어긋나 있어 경계선(단차)이 남습니다.</p>
        <fieldset><div class="f"><label>어긋난 거리</label><input type="text" readonly value="${(+q.dist).toFixed(4)} mm"></div><div class="f"><label>어긋난 각</label><input type="text" readonly value="${(+q.angle).toFixed(4)}°"></div></fieldset>
        <p style="margin:0;font-weight:700">정밀도를 조정해 한 면으로 합칠까요?</p><p class="hint">합치면 대상 바디의 치수는 그대로 두고, 더하거나 빼는 바디 쪽 면을 위 수치만큼 맞춥니다.</p>`,
        [['합침', () => cmd('AsmDlgOk', { snap: true }), 'ok'], ['그대로 둠', () => cmd('AsmDlgOk', { snap: false })], cancel]);
    },
  };
  const FILL = {
    AsmManipulation(d, q) { d.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', b.dataset.m === q.mode)); d.querySelector('[data-r]').checked = !!q.respect; },
    AsmMultiInst(d, q) {
      d.querySelector('[data-comp]').value = q.comp || 'No selection'; setVal(d.querySelector('[data-c]'), q.count); setVal(d.querySelector('[data-s]'), q.spacing);
      d.querySelectorAll('input[name=asmax]').forEach(r => r.checked = +r.value === q.axis);
    },
    AsmOffset(d, q) { d.querySelector('[data-a]').value = q.a; d.querySelector('[data-b]').value = q.b; },
    Boolean(d, q) {
      const opt = (sel, list, cur) => { sel.innerHTML = list.length ? list.map(([id, n]) => `<option value="${id}"${id === cur ? ' selected' : ''}>${esc(n)}</option>`).join('') : '<option value="0">No selection</option>'; };
      opt(d.querySelector('[data-tool]'), q.bodies.filter(b => b[0] !== 0 && b[0] !== q.target), q.tool);
      opt(d.querySelector('[data-target]'), q.bodies.filter(b => b[0] !== q.tool), q.target);
      d.querySelector('[data-after]').value = q.after; d.querySelector('[data-none]').hidden = q.bodies.length > 1;
    },
    BooleanAsk() {},
  };
  const syncDlg = () => {
    const q = A.dlg, key = q ? q.kind + (q.op || '') : null;
    if (DLG && /^local:/.test(DLG.key) && DLG.el.isConnected) return;   // 화면이 띄운 창(구속 값 고치기)은 엔진 상태와 상관없이 둔다
    if (DLG && (DLG.key !== key || !DLG.el.isConnected)) { if (DLG.el.isConnected) DLG.el.remove(); DLG = null; }
    if (!q || !BUILD[q.kind] || /^Boolean/.test(q.kind)) return;   // Boolean 창은 part.js(pd_boolean)가 그린다
    if (!DLG) { if (shut[0] === key && performance.now() - shut[1] < 400) return; BUILD[q.kind](q); }
    if (performance.now() - (DLG.touch || 0) > 500) FILL[q.kind](DLG.el, q);   // 방금 고친 값은 늦게 온 옛 상태로 되돌리지 않음
  };

  function openExplodeOld() {
    closeDlg();
    const comps = (A.comps || []).filter(c => !c[3]);
    if (comps.length < 2) return say('어셈블리 분해(Explode): 분해하려면 보이는 부품이 2개 이상 있어야 합니다 (New Part 나 Multi Instantiation 으로 부품을 추가하세요)');
    const sendEx = (d, commit, restore) => {
      if (restore) return asm('explode', { restore: true });
      asm('explode', {
        mode: d.querySelector('#ax-mode').value,
        dist: Math.max(0, parseFloat(d.querySelector('#ax-dist').value) || 60),
        keep_fixed: d.querySelector('#ax-fix').checked,
        commit: !!commit,
      });
    };
    const d = frame('어셈블리 분해 (Explode)', 'local:explode',
      `<fieldset><legend>분해 설정 (${comps.length}개 부품)</legend>
        <div class="f"><label>분해 방식</label><select id="ax-mode">
          <option value="radial3d">3D 방사형 분해 (3D Radial)</option>
          <option value="plane2d">2D 평면 분해 (XY Plane)</option>
          <option value="axial_x">X 축 순차 분해</option>
          <option value="axial_y">Y 축 순차 분해</option>
          <option value="axial_z">Z 축 순차 분해</option>
        </select></div>
        <div class="f"><label>분해 거리</label><input type="number" id="ax-dist" value="60" min="0" max="5000" step="5"><span class="u">mm</span></div>
        <div class="f"><label>거리 슬라이더</label><input type="range" id="ax-rng" min="0" max="240" step="5" value="60" style="flex:1"></div>
        <label class="ck"><input type="checkbox" id="ax-fix" checked>고정(Fix)된 기준 부품은 제자리 유지</label>
      </fieldset>
      <p class="hint">슬라이더를 움직이거나 [미리보기]를 누르면 실시간으로 분해도가 펼쳐지며, [원위치]나 [Cancel]을 누르면 원래 조립 상태로 돌아갑니다.</p>`,
      [['OK', () => { sendEx(d, true, false); closeDlg(); }, 'ok'],
       ['미리보기', () => sendEx(d, false, false)],
       ['원위치', () => { d.querySelector('#ax-dist').value = 0; d.querySelector('#ax-rng').value = 0; sendEx(d, false, true); }],
       ['Cancel', () => { sendEx(d, false, true); closeDlg(); }, 'cancel']]);
    d.querySelector('.dt button').onclick = () => { sendEx(d, false, true); closeDlg(); };
    const numEl = d.querySelector('#ax-dist'), rngEl = d.querySelector('#ax-rng'), modeEl = d.querySelector('#ax-mode');
    rngEl.oninput = () => { numEl.value = rngEl.value; sendEx(d, false, false); };
    numEl.onchange = () => { rngEl.value = Math.min(240, Math.max(0, +numEl.value || 0)); sendEx(d, false, false); };
    modeEl.onchange = () => sendEx(d, false, false);
    sendEx(d, false, false);
  }

  function openPosCompDlg() {
    closeDlg();
    const docs = A.partDocs || [];
    if (!docs.length) {
      if (window.SWWEB && typeof SW.openFile === 'function') {
        SW.openFile('component');
        setTimeout(() => cmd('AsmOpenManipulation'), 350);
        return;
      }
      return say('배치와 함께 부품 삽입: 먼저 다른 탭에서 Part 문서를 만들거나 Existing Component 로 파일을 열어 주세요');
    }
    const d = frame('배치와 함께 부품 삽입 (Existing Component With Positioning)', 'local:poscomp',
      `<fieldset><legend>삽입할 부품 및 초기 위치</legend>
        <div class="f"><label>열린 Part 문서</label><select id="apc-doc">${docs.map(([i, n]) => `<option value="${i}">${esc(n)}</option>`).join('')}</select></div>
        <div class="f"><label>초기 X 위치</label><input type="number" id="apc-x" value="60" step="5"><span class="u">mm</span></div>
        <div class="f"><label>초기 Y 위치</label><input type="number" id="apc-y" value="0" step="5"><span class="u">mm</span></div>
        <div class="f"><label>초기 Z 위치</label><input type="number" id="apc-z" value="0" step="5"><span class="u">mm</span></div>
        <div class="f"><label>Z축 회전각</label><input type="number" id="apc-rz" value="0" step="15"><span class="u">deg</span></div>
        <label class="ck"><input type="checkbox" id="apc-m" checked>삽입 직후 Manipulation(끌어 옮기기) 창 바로 열기</label>
      </fieldset>`,
      [['OK', () => {
        asm('posInsert', {
          doc: +d.querySelector('#apc-doc').value,
          tx: +d.querySelector('#apc-x').value || 0,
          ty: +d.querySelector('#apc-y').value || 0,
          tz: +d.querySelector('#apc-z').value || 0,
          rz: +d.querySelector('#apc-rz').value || 0,
          manip: d.querySelector('#apc-m').checked,
        });
        closeDlg();
      }, 'ok'], ['Cancel', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
  }

  function openReplaceDlg() {
    closeDlg();
    const comps = (A.comps || []).filter(c => !c[3]);
    if (!comps.length) return say('부품 교체(Replace Component): 먼저 Product 안에 부품이 있어야 합니다');
    const docs = A.partDocs || [];   // 열린 Part 문서가 없으면 파일에서 고름 (CATIA Replace Component 와 같은 길)
    const sid = A.sel && !A.sel.group ? Number(A.sel.id) : NaN, selId = comps.some(c => +c[0] === sid) ? sid : +comps[0][0];
    const d = frame('부품 교체 (Replace Component)', 'local:replace',
      `<fieldset><legend>교체 대상 및 새 파트</legend>
        <div class="f"><label>교체할 부품</label><select id="arp-c">${comps.map(c => `<option value="${c[0]}" ${+c[0] === selId ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}</select></div>
        <div class="f"><label>새 부품</label><select id="arp-d">${docs.map(([i, n]) => `<option value="${i}">${esc(n)}</option>`).join('')}<option value="-1">파일에서 고르기... (STEP·IGES·STL 등)</option></select></div>
        <label class="ck"><input type="checkbox" id="arp-all" checked>같은 원본 파트를 쓰는 모든 인스턴스 함께 교체</label>
      </fieldset>
      <p class="hint">기존 조립 위치(Transform)와 구속 관계는 그대로 유지한 채 부품 형상만 교체합니다.</p>`,
      [['OK', () => {
        const comp = +d.querySelector('#arp-c').value, doc = +d.querySelector('#arp-d').value, all = d.querySelector('#arp-all').checked;
        closeDlg();
        if (doc >= 0) return asm('replaceComp', { comp, doc, all });
        if (typeof SW.pickFile !== 'function') return say('부품 교체: 이 화면에서는 파일을 고를 수 없습니다');
        SW.pickFile(SW.CAD3D).then(f => { if (!f) return; say('읽는 중: ' + f.name); setTimeout(() => asm('replaceFile', { comp, all, name: f.name, b64: SW.b64(f.u8) }), 30); });
      }, 'ok'], ['Cancel', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
  }

  function openReorderDlg() {
    closeDlg();
    const list = (A.comps || []).map(c => ({ id: c[0], name: c[1], grp: c[3] }));
    if (list.length < 2) return say('트리 순서 변경: 순서를 바꿀 부품이나 하위 조립이 2개 이상 있어야 합니다');
    let selIdx = Math.max(0, list.findIndex(x => A.sel && x.id === A.sel.id));
    const d = frame('어셈블리 트리 순서 변경 (Graph Tree Reordering)', 'local:reorder',
      `<fieldset><legend>부품 순서 목록</legend>
        <select id="aro-list" size="${Math.min(8, Math.max(4, list.length))}" style="width:100%;font:13px var(--ui);padding:4px"></select>
        <div class="seg" style="margin-top:6px">
          <button type="button" id="aro-top">⇈ 맨 위로</button>
          <button type="button" id="aro-up">▲ 위로</button>
          <button type="button" id="aro-dn">▼ 아래로</button>
          <button type="button" id="aro-bot">⇊ 맨 아래로</button>
        </div>
      </fieldset>`,
      [['OK', () => { asm('reorder', { ids: list.map(x => x.id) }); closeDlg(); }, 'ok'], ['Cancel', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
    const selBox = d.querySelector('#aro-list');
    const render = () => {
      selBox.innerHTML = list.map((x, i) => `<option value="${i}" ${i === selIdx ? 'selected' : ''}>${i + 1}. ${esc(x.name)}</option>`).join('');
    };
    selBox.onchange = () => { selIdx = +selBox.value || 0; };
    const move = to => {
      if (to < 0 || to >= list.length || to === selIdx) return;
      const [item] = list.splice(selIdx, 1);
      list.splice(to, 0, item);
      selIdx = to;
      render();
    };
    d.querySelector('#aro-top').onclick = () => move(0);
    d.querySelector('#aro-up').onclick = () => move(selIdx - 1);
    d.querySelector('#aro-dn').onclick = () => move(selIdx + 1);
    d.querySelector('#aro-bot').onclick = () => move(list.length - 1);
    render();
  }

  function openReusePatDlg() {
    closeDlg();
    const comps = (A.comps || []).filter(c => !c[3]);
    if (!comps.length) return say('패턴 재사용(Reuse Pattern): 먼저 배열로 복제할 부품을 하나 이상 넣어 주세요');
    const pats = A.patterns || [];
    const selId = (A.sel && !A.sel.group && A.sel.id) || comps[comps.length - 1][0];
    const defP = pats[0] || { kind: 'rect', n1: 3, s1: 40, n2: 1, s2: 40 };
    const d = frame('패턴 재사용 (Reuse Pattern)', 'local:reusepat',
      `<fieldset><legend>복제할 부품 및 참조 패턴</legend>
        <div class="f"><label>대상 부품</label><select id="arp-comp">${comps.map(c => `<option value="${c[0]}" ${+c[0] === selId ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}</select></div>
        ${pats.length ? `<div class="f"><label>감지된 파트 패턴</label><select id="arp-src">${pats.map((p, idx) => `<option value="${idx}">${esc(p.part)} / ${esc(p.name)} (${p.kind === 'circ' ? p.n1 + '개 원형' : p.n1 + '×' + p.n2})</option>`).join('')}</select></div>` : ''}
        <div class="f"><label>패턴 종류</label><select id="arp-k"><option value="rect" ${defP.kind === 'rect' ? 'selected' : ''}>직사각형 격자 배열 (Rectangular)</option><option value="circ" ${defP.kind === 'circ' ? 'selected' : ''}>원형 회전 배열 (Circular)</option></select></div>
        <div class="f"><label id="arp-l1">1방향 개수</label><input type="number" id="arp-n1" value="${defP.n1}" min="1" max="100" step="1"></div>
        <div class="f" id="arp-r-s1"><label>1방향 간격</label><input type="number" id="arp-s1" value="${defP.s1 || 40}" step="5"><span class="u">mm</span></div>
        <div class="f" id="arp-r-n2"><label>2방향 개수</label><input type="number" id="arp-n2" value="${defP.n2 || 1}" min="1" max="100" step="1"></div>
        <div class="f"><label id="arp-l2">2방향 간격</label><input type="number" id="arp-s2" value="${defP.s2 || 40}" step="5"><span class="u" id="arp-u2">mm</span></div>
        <div class="f"><label>기준 평면/축</label><select id="arp-ax"><option value="0">XY 평면 / X축</option><option value="1">YZ 평면 / Y축</option><option value="2" selected>ZX 평면 / Z축</option></select></div>
      </fieldset>`,
      [['OK', () => {
        asm('reusePattern', {
          comp: +d.querySelector('#arp-comp').value,
          kind: d.querySelector('#arp-k').value,
          n1: +d.querySelector('#arp-n1').value || 2,
          s1: +d.querySelector('#arp-s1').value || 40,
          n2: +d.querySelector('#arp-n2').value || 1,
          s2: +d.querySelector('#arp-s2').value || 360,
          axis: +d.querySelector('#arp-ax').value || 0,
        });
        closeDlg();
      }, 'ok'], ['Cancel', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
    const kEl = d.querySelector('#arp-k');
    const syncK = () => {
      const circ = kEl.value === 'circ';
      d.querySelector('#arp-l1').textContent = circ ? '총 인스턴스 수' : '1방향 개수';
      d.querySelector('#arp-r-s1').hidden = circ;
      d.querySelector('#arp-r-n2').hidden = circ;
      d.querySelector('#arp-l2').textContent = circ ? '전체 회전 각도' : '2방향 간격';
      d.querySelector('#arp-u2').textContent = circ ? 'deg' : 'mm';
      if (circ && +d.querySelector('#arp-s2').value < 90) d.querySelector('#arp-s2').value = 360;
    };
    kEl.onchange = syncK;
    const srcEl = d.querySelector('#arp-src');
    if (srcEl) srcEl.onchange = () => {
      const p = pats[+srcEl.value];
      if (!p) return;
      kEl.value = p.kind;
      d.querySelector('#arp-n1').value = p.n1;
      d.querySelector('#arp-s1').value = p.s1 || 40;
      d.querySelector('#arp-n2').value = p.n2 || 1;
      d.querySelector('#arp-s2').value = p.s2 || (p.kind === 'circ' ? 360 : 40);
      syncK();
    };
    syncK();
  }

  function openSmartMoveDlg() {
    closeDlg();
    const d = frame('스마트 무브 (Smart Move)', 'local:smartmove',
      `<fieldset><legend>빠른 이동 및 자동 구속</legend>
        <p style="margin:0 0 8px">부품을 자유롭게 끌어 옮기거나 두 면을 찍어 맞닿게 정렬하고 구속까지 한 번에 생성합니다.</p>
        <div class="seg" style="flex-direction:column;align-items:stretch">
          <button type="button" id="asm-sm-drag">1. 구속 유지 자유 끌기 (Manipulation + 구속 존중)</button>
          <button type="button" id="asm-sm-snap">2. 두 면 찍어 즉시 밀착 이동 (Snap)</button>
          <button type="button" id="asm-sm-quick">3. 두 면 찍어 자동 구속 생성 (Quick Constraint)</button>
        </div>
      </fieldset>`,
      [['닫기', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
    d.querySelector('#asm-sm-drag').onclick = () => { closeDlg(); cmd('AsmOpenManipulation'); setTimeout(() => asm('dlgSet', { mode: 'PlaneXY', respect: true }), 50); };
    d.querySelector('#asm-sm-snap').onclick = () => { closeDlg(); cmd('AsmStartCommand', 'Snap'); };
    d.querySelector('#asm-sm-quick').onclick = () => { closeDlg(); cmd('AsmStartCommand', 'Quick'); };
  }

  function openAsmSymmetryDlg() {
    closeDlg();
    const comps = (A.comps || []).filter(c => !c[3]);
    if (!comps.length) return say('어셈블리 대칭(Symmetry): 먼저 대칭할 부품을 넣어 주세요');
    const selId = (A.sel && !A.sel.group && A.sel.id) || comps[0][0];
    const d = frame('어셈블리 대칭 (Assembly Symmetry)', 'local:asmsym',
      `<fieldset><legend>대칭 기준 및 방식</legend>
        <div class="f"><label>대상 부품</label><select id="asy-c">${comps.map(c => `<option value="${c[0]}" ${+c[0] === selId ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}</select></div>
        <div class="f"><label>대칭 평면</label><select id="asy-p"><option value="YZ" selected>YZ 평면 (좌우 대칭)</option><option value="ZX">ZX 평면 (전후 대칭)</option><option value="XY">XY 평면 (상하 대칭)</option></select></div>
        <label class="ck"><input type="checkbox" id="asy-copy" checked>원본 부품을 유지하고 대칭 새 부품 생성</label>
      </fieldset>`,
      [['OK', () => {
        asm('asmSymmetry', {
          comp: +d.querySelector('#asy-c').value,
          plane: d.querySelector('#asy-p').value,
          copy: d.querySelector('#asy-copy').checked,
        });
        closeDlg();
      }, 'ok'], ['Cancel', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
  }

  function openAsmBoolDlg(op) {
    closeDlg();
    const comps = (A.comps || []).filter(c => !c[3]);
    if (comps.length < 2) return say(`어셈블리 ${op}: 연산할 부품이 2개 이상 필요합니다`);
    // 기본값: 고른 부품(목록에 있을 때만)이 대상, 도구는 그와 다른 첫 부품 (검수 12차: 두 칸이 같은 부품으로 잡힘)
    const selId = A.sel && !A.sel.group ? Number(A.sel.id) : NaN;
    const defMain = comps.some(c => +c[0] === selId) ? selId : +comps[0][0];
    // 도구는 대상과 원본 파트가 다른 것을 먼저 (같은 원본의 인스턴스끼리는 불리언이 안 됨, 검수 13차)
    const srcOf = id => (comps.find(c => +c[0] === id) || [])[2];
    const defTool = +(comps.find(c => +c[0] !== defMain && c[2] !== srcOf(defMain)) || comps.find(c => +c[0] !== defMain) || comps[0])[0];
    const d = frame(`어셈블리 ${op} (Assembly ${op})`, 'local:asmbool',
      `<fieldset><legend>부품 간 불리언 (${op})</legend>
        <div class="f"><label>${op === 'Remove' ? '깎아낼 도구 부품' : '합칠 부품'}</label><select id="ab-tool">${comps.map(c => `<option value="${c[0]}" ${+c[0] === defTool ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}</select></div>
        <div class="f"><label>대상 기준 부품</label><select id="ab-main">${comps.map(c => `<option value="${c[0]}" ${+c[0] === defMain ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}</select></div>
      </fieldset>`,
      [['OK', () => {
        const t = +d.querySelector('#ab-tool').value, m = +d.querySelector('#ab-main').value;
        if (t === m) return say('도구와 대상이 같습니다 — 서로 다른 두 부품을 골라 주세요');
        if (srcOf(t) === srcOf(m)) return say(`도구와 대상이 같은 부품(${srcOf(t)})입니다 — 같은 원본의 인스턴스끼리는 더하거나 뺄 수 없습니다. 원본이 다른 부품을 고르세요`);
        closeDlg();
        asm('asmBool', { bop: op, target: m, tool: t });
      }, 'ok'], ['Cancel', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
  }

  function runAsmPartFeat(dlgId) {
    const comps = (A.comps || []).filter(c => !c[3]);
    if (!comps.length) return say('조립 피처: 먼저 Product 안에 부품을 추가해 주세요');
    asm('enterPart', { wb: 'PartDesign' });
    setTimeout(() => { if (window.openDlg) window.openDlg(dlgId); }, 120);
  }

  /* ───── 6) 붙이기 ───── */
  const st = document.createElement('style');
  st.textContent = '.row.k-con{color:var(--tree-set)}.row.bad{color:#ff9d93}.row.act>.nm{font-weight:700;text-decoration:underline}.row .nm small{opacity:.85}' +
    '.row.asmback{opacity:.9;margin-bottom:2px}.seg{display:flex;flex-wrap:wrap;gap:4px;flex:1}.seg button{min-width:40px;min-height:30px;border:1px solid var(--field-line);background:#fff;cursor:pointer;border-radius:3px}' +
    '.seg button:hover{background:var(--hover)}.seg button.on{background:var(--sel-bg);border-color:var(--sel-line);color:var(--navy);font-weight:700}.seg .ck{margin:0 10px 0 0}.asmdlg .hint{margin:6px 0 0;color:var(--ink-2);font-size:12px}' +
    '.ib.asmon{background:var(--sel-bg);outline:1px solid var(--sel-line)}';
  document.head.append(st);

  // 도구막대: 하위 아이콘 묶음(세모)은 그대로 두고, New Part 와 Update All 을 바로 누를 수 있게 앞뒤에 더한다
  // 12/15 대표님: Manipulation 은 구속(축·오프셋 맞춤) 묶음 안으로, Update 는 아래 View 묶음 옆(index.html GDEF)
  WB.asm.tb = 'asm_new_part asm_new_product asm_new_component asm_component | asm_coincidence asm_contact asm_offset asm_fix asm_manipulation | asm_update';
  if (typeof TBNAME !== 'undefined' && TBNAME.asm && TBNAME.asm.length === 3) TBNAME.asm.push('Update');
  Object.assign(LABEL, TIPS);
  const prevFixTogether = ACT['Fix Together'];
  SW.icons(Object.assign({}, RUN, {                     // 아이콘 + 하위 묶음의 글자 항목
    // 표준 막대 New: Product 를 보거나 그 안의 부품을 고치는 중이면 따로 떨어진 문서가 아니라 그 Product 안에 새 부품 (대표 12/03)
    std_new: () => (inCtx() || isProd()) ? asm('newIn', { enter: true }) : cmd('NewDocument'),
    'New Component': RUN.asm_new_component, 'New Product': RUN.asm_new_product, 'New Part': RUN.asm_new_part,
    'Existing Component With Positioning': RUN.asm_pos_comp, 'Replace Component': RUN.asm_replace,
    'Graph Tree Reordering': RUN.asm_reorder, 'Reuse Pattern': RUN.asm_reuse_pat, 'Smart Move': RUN.asm_smart_move, 'Explode': RUN.asm_explode,
    'Define Multi-Instantiation': RUN.asm_multi_inst, 'Fast Multi-Instantiation': RUN.asm_multi_inst, 'Fix': RUN.asm_fix,
    'Angle Constraint': RUN.asm_angle,
    'Fix Together': () => ((typeof S !== 'undefined' && S.wb === 'sk' && ACT.sk_fix_together) ? ACT.sk_fix_together() : prevFixTogether && S.wb !== 'asm' ? prevFixTogether() : RUN.asm_fix_together()),
    'Quick Constraint': RUN.asm_quick, 'Snap': RUN.asm_snap,
  }));
  SW.menus({ 'New...': () => isProd() ? cmd('NewProduct') : inCtx() ? asm('newIn', { enter: true }) : cmd(S.wb === 'asm' ? 'NewProduct' : 'NewDocument'),   // File > New: Product 에서는 하위 Product, 부품을 고치는 중이면 같은 Product 안 새 부품
    'Existing Component...': RUN.asm_component, 'Existing Component With Positioning...': RUN.asm_pos_comp,
    'Replace Component...': RUN.asm_replace, 'Graph tree reordering...': RUN.asm_reorder, 'Reuse Pattern...': RUN.asm_reuse_pat,
    'Smart Move...': RUN.asm_smart_move, 'Explode...': RUN.asm_explode,
    'Define Multi-Instantiation...': RUN.asm_multi_inst, 'Coincidence...': RUN.asm_coincidence, 'Contact...': RUN.asm_contact,
    'Offset...': RUN.asm_offset, 'Manipulation...': RUN.asm_manipulation });
  SW.dialogs({ asm_multi_inst: RUN.asm_multi_inst, asm_manipulation: RUN.asm_manipulation, asm_explode: RUN.asm_explode,
    asm_constraint: it => { if (it.label === 'Fix') return RUN.asm_fix(); if (/^Fix Together/.test(it.label || '')) return RUN.asm_fix_together(); const k = ['coincidence', 'contact', 'offset', 'angle'].find(x => (it.label || '').toLowerCase().startsWith(x)); k ? RUN['asm_' + k]() : say((it.label || '').replace(/\.\.\.$/, '') + ' : 준비 중입니다 (지금은 Coincidence·Contact·Offset·Angle·Fix·Fix Together)'); }, });

  const bars0 = window.bars;
  window.bars = () => {
    pull(); bars0(); fixIcons();
    const on = A.cmd ? 'asm_' + A.cmd.name.toLowerCase() : (A.dlg && A.dlg.kind === 'AsmManipulation' ? 'asm_manipulation' : null);
    if (on) document.querySelectorAll('.ib').forEach(b => b.classList.toggle('asmon', b.getAttribute('aria-label') === TIPS[on]));
  };
  const menu0 = window.menuItems;
  // Start > Part Design: Product 에서 누르면 Product 안의 파트(고른 부품, 없으면 새 부품), 그 파트를 고치는 중에 한 번 더 누르면 같은 Product 안에 새 파트를 만들어 그 파트를 고침
  // (12/03 부터 처음 화면이 제자리 편집이라 따로 떨어진 문서를 만들면 조립으로 못 돌아왔음 — asm.rs newIn 이 Product 안 새 부품으로 만듦)
  const startPart = i => !i || i.sep ? i : i.wb === 'pd' ? Object.assign({}, i, { fn: () => asm('newIn', { enter: true }) })
    : i.children ? Object.assign({}, i, { children: i.children.map(startPart) }) : i;
  window.menuItems = n => { pull(); const it = menu0(n); if (n === 'Start' && inCtx() && Array.isArray(it)) return it.map(startPart);
    if (n === 'Insert' && S.wb !== 'asm' && inCtx() && Array.isArray(it)) { const has = l => it.some(i => i && i.label === l); return [...newItems().filter(i => !has(i.label)), { sep: true }, ...it]; }   // 제자리 편집 중에도 새 부품·하위 조립을 넣을 수 있게 (대표 12/03)
    return n === 'Insert' && S.wb === 'asm' && Array.isArray(it) ? asmInsert(it) : it; };
  const pop0 = window.popMenu;
  window.popMenu = function () { const r = pop0.apply(this, arguments); fixIcons($('#layer')); return r; };
  const tree0 = window.tree;
  // 문서 탭: 열린 Product 가 쓰는 Part 는 탭을 감추고, 제자리 편집 중에는 Product 탭이 켜진 것으로 보임 (대표 12-02: 조립 안 부품은 Product 창 안에서 고침)
  // Open in New Window 로 따로 연 Part(제자리 편집이 아닌 활성 Part)만 탭이 보임
  // Product(맨 위)·하위 Product·Component 를 누르면 그 아래 부품을 모두 골라 3D·트리에서 선택 색으로 (대표 12-02)
  // 엔진 SelectFeatures: 목록 전부가 3D 에서 물들고, 마지막 것이 명령 대상 → 묶음은 맨 끝에 둠
  let localSel = null;
  const compIds = () => (A.comps || []).map(c => +c[0]);
  const under = g => { const out = [], t = A.tree; const walk = (n, inside) => { const me = inside || n.comp === g; if (me && n.comp != null && (n.k === 'inst' || n.k === 'grp') && n.comp !== g) out.push(n.comp); (n.c || []).forEach(c => walk(c, me)); };
    if (t) walk(t, false); return out; };
  function pickProd(n) {
    const ids = n.k === 'prod' ? compIds() : [...under(n.comp), n.comp];
    if (!ids.length) return say(n.label + ' : 아직 부품이 없습니다');
    localSel = { ids, root: n.k === 'prod' }; cmd('SelectFeatures', { ids });
    say(n.label + ' 선택 — 부품 ' + ids.filter(i => !(A.comps || []).some(c => +c[0] === i && c[3])).length + '개');
  }
  let prodPick = false, ctxPick = null;
  let gRow = null;                                   // 조립 트리에서 마지막에 누른 줄 (Properties 대상). 3D 에서 무엇을 찍으면 비움
  if (SW.onPick) SW.onPick(() => { gRow = null; if (localSel && localSel.root) localSel = null; if (conSel != null) { conSel = null; drawTree(); } });
  const inSelSet = n => { const ids = A.selIds || (localSel && localSel.ids) || []; if (ids.length < 2 && !(n.k === 'prod' && localSel && localSel.root && ids.length)) return false;
    if (n.k === 'prod') return compIds().length > 0 && compIds().every(i => ids.includes(i));
    return (n.k === 'inst' || n.k === 'grp') && ids.includes(n.comp); };
  let lastInProd = [];
  const fixTabs = () => { try {
    const st = SW.state(), names = (st && st.docs) || [], ctx = A.ctx;
    if (!A.inProd && A.kind === 'prod') lastInProd = (A.comps || []).filter(c => !c[3]).map(c => c[2]);   // 엔진 판이 옛것이면 마지막으로 본 Product 의 부품
    const inProd = A.inProd || lastInProd.concat(ctx ? [ctx.part] : []);
    document.querySelectorAll('#tabbar .asmfocus').forEach(x => x.remove());
    document.querySelectorAll('#tabbar .doctab.ntab:not(.asmfocus)').forEach((t, i) => { const nm = names[i]; if (nm == null) return;
      const solo = i === st.active && !ctx;
      t.style.display = inProd.includes(nm) && !solo ? 'none' : '';
      if (ctx && nm === ctx.product) { t.classList.remove('off'); t.onclick = () => cmd('AsmBack'); t.title = '두 번 누르지 않아도 조립으로 돌아갑니다'; }
      // 하위 묶음을 따로 연 동안: 그 Product 탭은 꺼진 것으로, 옆에 묶음 탭(×로 닫음). Product 탭을 누르면 전체 조립으로
      if (A.focus && nm === A.focus.product) { const fl = A.focus.label || 'Component';
        if (i === st.active && !ctx) { t.classList.add('off'); const ft = el('div', 'doctab ntab asmfocus', `<img alt="" src="icons/wb_assembly.svg"><span>${esc(fl)}</span><span class="x">×</span>`);
          ft.onclick = () => {}; ft.querySelector('.x').onclick = e => { e.stopPropagation(); asm('unfocus'); }; t.after(ft); }
        t.onclick = () => { asm('unfocus'); if (i !== st.active) cmd('ActivateDocument', i); }; } });
  } catch (e) {} };
  // Open in New Window 로 따로 연 Part 는 그 Part 만 보임 — 위 Product 줄(parentRow)을 붙이지 않음 (대표 12-02). 조립으로는 Product 탭으로 돌아감
  window.tree = () => { pull(); fixTabs(); if (hasTree()) return drawTree(); tree0(); };
  // 부품을 두 번 누름·Edit: 그 Part 문서가 닫혀 있으면 먼저 다시 만들고 제자리 편집
  function actPart(id) { asm('revive', { inst: +id }); cmd('AsmActivate', +id); }
  // Product 에서 Part Design·GSD·Sketcher 를 고르면 부품을 그 자리에서 활성화한다 (다른 부품과 트리가 그대로 보임)
  // 모두 보이기(Shift+Space 등): 엔진은 지금 문서만 살리므로, 조립이면 다른 부품 문서에서 감춘 것도 같이 살린다 (asm.rs showAll)
  const cmd0 = SW.cmd;
  // 활성 묶음이 있으면 새 부품·묶음·Existing Component 를 넣기 직전에 그 묶음을 골라 둠 → 엔진 current_group 이 그 안으로 넣음 (대표 12/28)
  const toAct = () => { if (actGrp == null || inCtx() || !isProd()) return; pull(); if (actDoc !== prodKey() || !findGrp(A.tree, actGrp, [])) { actGrp = null; return; } cmd0.call(SW, 'SelectFeature', actGrp); };
  { const of0 = SW.openFile; if (typeof of0 === 'function') SW.openFile = function (op) { if (op === 'component') toAct(); return of0.apply(this, arguments); };
    const ic0 = SW.insertComponents; if (typeof ic0 === 'function') SW.insertComponents = function () { toAct(); return ic0.apply(this, arguments); }; }
  { const send0 = SW.send; SW.send = function (m) { if (m && ((m.t === 'asm' && m.op === 'newIn') || (m.t === 'file' && m.op === 'component'))) toAct(); return send0.apply(this, arguments); }; }
  SW.cmd = function (c, a) { if (c === 'AsmNewPart' || c === 'AsmNewGroup') toAct(); const r = cmd0.apply(this, arguments); if ((c === 'SetAllVisible' || c === 'AsmSetAllVisible') && a === true && (inCtx() || isProd())) asm('showAll'); return r; };
  const setWB0 = window.setWB;
  window.setWB = (k, m) => { pull(); if (inCtx() && k === 'asm') return cmd('AsmBack');   // 제자리 편집 중 Assembly Design = 그 Product 로 돌아감(새 Product 를 만들지 않음)
    if (isProd() && (k === 'pd' || k === 'gsd' || k === 'sk')) return asm('enterPart', { wb: k === 'gsd' ? 'Gsd' : 'PartDesign', new: k === 'pd' && (!(A.sel && !A.sel.group) || !!(gRow && gRow.k === 'prod')) });   // Part Design: 고른 부품이 있으면 그 부품, 없으면 새 부품 (대표 11/30·12/03)
    // 조립(Product) 창이 하나도 없으면 Part Design 을 누를 때마다 단품 Part 창을 새로 (대표 12/06 "어셈블리 창이 없을 때 파트를 계속 누르면 파트 창이 여러 개")
    if (k === 'pd' && !inCtx() && N && (N.docs || []).length && !A.anyProd) { cmd('NewDocument'); if (N.wb !== 'pd') return setWB0(k, m); return say('새 단품 파트를 만들었습니다 (조립 창이 없을 때는 누를 때마다 새 Part 창)'); }
    setWB0(k, m); };

  // 엔진 → 화면
  // 면을 찍는 명령의 안내는 공용 알림 창으로 (46번 추가 규칙)
  let noted = '';
  const syncNote = () => { const k = A.cmd ? A.cmd.name + '|' + A.cmd.step : ''; if (k === noted || typeof window.notice !== 'function') return; noted = k;
    k ? window.notice(A.cmd.name, (SW.state() || {}).msg || '평평한 면을 찍으세요', () => asm('cancel')) : window.notice(); };
  if (window.PartDesign && !PartDesign.extCmd) PartDesign.extCmd = 'ApplyBooleanFromPart';   // 다른 파트 바디 Boolean 의 엔진 명령 (asm.rs 가 받음)
  // Angle·Offset 구속은 만든 직후 값 창을 띄운다 (CATIA 처럼 만들 때 값을 물음)
  let seenCon = null, lastCmd = null;
  const newCon = () => { const L = [], w = n => (n.c || []).forEach(k => { if (k.k === 'con') L.push(k); else w(k); }); if (isProd() && !inCtx() && A.tree) w(A.tree); const was = seenCon;
    seenCon = new Set(L.map(n => n.con)); const made = was && L.filter(n => !was.has(n.con));
    if (made && made.length === 1 && made[0].val != null && (lastCmd === 'Angle' || lastCmd === 'Offset')) editCon(made[0]);
    lastCmd = A.cmd ? A.cmd.name : null; };
  SW.onState(() => { pull(); syncDlg(); syncNote(); newCon(); if (afterProd && isProd()) { const [fn, t] = afterProd; afterProd = null; if (performance.now() - t < 3000) fn(); } });

  // Manipulation 창이 열려 있으면 왼쪽 끌기 = 부품 끌기 (가운데 단추·Shift·휠은 그대로 화면 이동·확대)
  const cvEl = $('#cv'), dn = cvEl.onpointerdown, mv = cvEl.onpointermove, up = cvEl.onpointerup, cc = cvEl.onpointercancel;
  const manipOn = () => isProd() && A.dlg && A.dlg.kind === 'AsmManipulation' && is3d();
  let drag = null;
  const geo = e => { const r = cvEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
  // 방향 화살표(gizmo)를 눌렀는지: 화살표 선·판·고리 가까이(화면 픽셀)면 그 대상 번호
  const gizmoHit = g => { const z = A.gizmo; if (!z || !Array.isArray(z.vp) || z.vp.length !== 16 || z.id == null) return null;
    const vp = z.vp, P = q => { const cx = vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12], cy = vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13], cw = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15]; return cw > 1e-6 ? [(cx / cw / (g.w / g.h) + 1) * 0.5 * g.w, (1 - cy / cw) * 0.5 * g.h] : null; };
    const c = z.at, p0 = P(c); if (!p0) return null; const R = Math.max(z.r || 20, 1), L = 120, dseg = (a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((g.x - a[0]) * vx + (g.y - a[1]) * vy) / l2)); return Math.hypot(g.x - a[0] - vx * t, g.y - a[1] - vy * t); };
    const axs = z.kind === 'along' ? [z.axis] : z.kind === 'plane' ? [0, 1, 2].filter(j => !z.axis[j]).map(j => [0, 1, 2].map(k => +(k === j))) : [];
    for (const a of axs) { const p1 = P([c[0] + a[0] * R, c[1] + a[1] * R, c[2] + a[2] * R]); if (!p1) continue; const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy); if (l < 8) { if (Math.hypot(g.x - p0[0], g.y - p0[1]) < 18) return z.id; continue; }
      const u = [dx / l, dy / l]; if (dseg([p0[0] - u[0] * L, p0[1] - u[1] * L], [p0[0] + u[0] * L, p0[1] + u[1] * L]) < 16) return z.id; }
    if ((z.kind === 'rot' || z.kind === 'plane') && Math.hypot(g.x - p0[0], g.y - p0[1]) < 40) return z.id;
    return null; };
  cvEl.onpointerdown = e => {
    if (!(manipOn() && e.button === 0 && !e.shiftKey)) return dn && dn(e);
    cvEl.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY]; const g = geo(e), on = gizmoHit(g); asm('manip', Object.assign({ ph: 'down', one: manipOne, ids: manyIds() }, on != null ? { on } : {}, g));
  };
  cvEl.onpointermove = e => {
    if (!drag) return mv && mv(e);
    const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; if (!dx && !dy) return; drag = [e.clientX, e.clientY];
    asm('manip', Object.assign({ ph: 'move', dx, dy }, geo(e)));
  };
  // 트리에서 Ctrl 로 여러 개 고른 부품·묶음 (3D Ctrl+클릭으로 고른 것은 엔진이 알고 있음) — 하나를 끌면 모두 함께 (대표 12/06)
  function manyIds() { const L = (SW.selection ? SW.selection() : []).map(m => nodeOf(m.id)).filter(n => n && (n.k === 'inst' || n.k === 'grp') && n.comp != null).map(n => +n.comp);
    if (conSel == null && !(localSel && localSel.root)) (A.selIds || []).forEach(i => { if (!L.includes(+i)) L.push(+i); }); return L; }
  // 3D 에서 Ctrl(·Shift)+클릭으로 부품 여러 개 고르기 (대표 12/06): 엔진 찍기는 하나만 골라 두므로 여기서 모아 SelectFeatures 로 다시 보냄 → 3D·트리 모두 선택 색
  let pick3 = [];
  if (SW.onPick) SW.onPick(pk => { if (!pk || !isProd() || inCtx()) return; const id = +pk.feature, isComp = (A.comps || []).some(c => +c[0] === id);
    if (!pk.add) { pick3 = isComp ? [id] : []; return; }
    if (!isComp) return; if (!pick3.length && A.sel && A.sel.id != null && +A.sel.id !== id) pick3 = [+A.sel.id];
    const i = pick3.indexOf(id); if (i >= 0) pick3.splice(i, 1); else pick3.push(id);
    conSel = null; localSel = null; cmd('SelectFeatures', { ids: pick3.slice() }); say(pick3.length + '개 고름 — Manipulation 으로 하나를 끌면 함께 움직입니다'); });
  window.swAsmManyIds = manyIds;   // 시험·다른 모듈용
  const end = (e, old) => { if (!drag) return old && old(e); drag = null; asm('manip', Object.assign({ ph: 'up' }, geo(e))); };
  cvEl.onpointerup = e => end(e, up); cvEl.onpointercancel = e => end(e, cc);

  // 글자판: Esc = 면 고르기 취소·창 닫기, Ctrl+U = Update All, Delete = 고른 부품 지우기
  addEventListener('keydown', e => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '');
    if (e.key === 'Escape') { if (A.cmd) { e.preventDefault(); return asm('cancel'); } if (DLG) { e.preventDefault(); if (!/^local:/.test(DLG.key)) cmd('AsmDlgCancel'); closeDlg(); } return; }
    if (typing || !isProd()) return;
    if (e.ctrlKey && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); cmd('AsmUpdate'); }
    else if (e.key === 'Delete' && A.sel && inCtx()) { e.preventDefault(); cmd('DeleteSelected'); }
  });
  // 조립에서 고른 부품 줄의 Delete: 다른 글쇠 처리(바로 지움)보다 먼저 받아, 저장할지 묻는 창을 띄움 (대표 12/05)
  addEventListener('keydown', e => {
    if (e.key !== 'Delete' || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
    if (!isProd() || inCtx()) return;
    if (conSel != null) { e.preventDefault(); e.stopImmediatePropagation(); const id = conSel; conSel = null; cmd('SelectFeatures', { ids: [] }); cmd('AsmDeleteConstraint', id); return; }   // 고른 구속 줄 지우기 (Ctrl+Z 로 되돌림)
    if (!A.sel) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (!(DLG && DLG.key === 'local:delask')) askDelete(A.sel.id);
  }, true);
  // 트리에서 부품·묶음 줄을 누른 뒤 ↑ ↓ = 트리 안 순서를 한 칸 옮김, Home·End 가 아니라 Shift+↑ ↓ = 맨 위·맨 아래 (대표 12/03)
  // 마지막에 누른 것이 트리의 부품 줄일 때만(gRow — 3D 에서 무엇을 찍으면 비워짐). 창이 떠 있거나 글자를 치는 중이면 하지 않음
  addEventListener('keydown', e => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.ctrlKey || e.altKey || e.metaKey || !hasTree() || DLG || A.cmd) return;
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
    if (document.querySelector('.dlg, .menu.open, .pop')) { const v = [...document.querySelectorAll('.dlg, .pop')].some(x => x.offsetParent); if (v) return; }
    const n = treeLast ? gRow : null; if (!n || !(n.k === 'inst' || n.k === 'grp' || n.k === 'part') || n.comp == null) return;
    e.preventDefault(); e.stopImmediatePropagation();
    asm('moveRow', { inst: n.comp, dir: e.key === 'ArrowUp' ? -1 : 1, end: e.shiftKey });
  }, true);
  let treeLast = false;                              // 마지막으로 누른 곳이 트리인가 (3D·도구막대를 누른 뒤에는 화살표로 순서를 바꾸지 않음)
  addEventListener('pointerdown', e => { treeLast = !!(e.target && e.target.closest && e.target.closest('#tree')); }, true);
  // Space(가리기): 제자리 편집 중 다른 부품 줄·다른 부품 안의 줄을 고른 상태면 오른쪽 메뉴 Hide/Show 와 같은 길로 보낸다
  // (공용 Space 는 지금 문서의 피처만 알아서, 고른 것이 아니라 활성 파트의 선택 피처가 가려졌음)
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !inCtx() || !hasTree()) return;
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
    let M = (SW.selection ? SW.selection() : []).map(m => nodeOf(m.id)).filter(Boolean);
    if (!M.length && lastRow && lastAt === JSON.stringify(N && N.sel)) M = [nodeOf(lastRow.id)].filter(Boolean);   // 그냥 한 번 눌러 고른 다른 부품 줄(그 뒤 3D 에서 다른 것을 고르지 않았을 때만)
    if (!M.length) return;
    const comp = M.filter(n => (n.k === 'inst' || n.k === 'part') && n.comp != null), far = M.filter(n => !comp.includes(n) && fid(n.id));
    if (!comp.length && !far.length) return;                       // 지금 고치는 부품의 줄뿐이면 공용 Space 에 맡김
    e.preventDefault(); e.stopImmediatePropagation();
    const own = M.filter(n => !comp.includes(n) && !far.includes(n) && mine(n.id)).map(n => n.id);
    [...new Set(comp.filter(n => !n.act).map(n => n.comp))].forEach(inst => asm('hideComp', { inst }));
    if (comp.some(n => n.act) && comp.every(n => n.act)) say('Hide/Show : 지금 고치는 부품은 감출 수 없습니다 (조립으로 돌아가서 감추세요)');
    far.forEach(n => asm('hideIn', fid(n.id)));
    if (own.length) SW.send({ t: 'hide', ids: own });
    if (SW.clearSelection && SW.selection().length) SW.clearSelection();
  }, true);

  // ── Manipulation 방향 표시 (대표 12-03): 축 = 양쪽 화살표, 평면 = 반투명 판 + 두 축 화살표, 회전 = 축선 + 둥근 화살표 ──
  // 엔진(asm.rs gizmo)이 준 자리·축·크기를 카메라 행렬(vp, 화면비 1)로 화면에 비춰 3D 위 투명 캔버스에 그림. 클릭은 가로채지 않음
  (() => {
    const AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], COLS = ['#e0362c', '#1f9d3a', '#2563d9'], HALO = 'rgba(255,255,255,0.92)';
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const ai = a => a[0] ? 0 : a[1] ? 1 : 2;
    let cv = null, key = '';
    const view = () => document.querySelector('#view') || (document.querySelector('#gl') || {}).parentElement;
    const canvas = v => {
      if (!cv || !cv.isConnected) { cv = document.createElement('canvas'); cv.id = 'asmgz'; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2'; const t = v.querySelector('#tree'); t ? v.insertBefore(cv, t) : v.appendChild(cv); }
      return cv;
    };
    const proj = (vp, q, w, h) => {
      const cx = vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12], cy = vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13], cw = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15];
      return cw > 1e-6 ? [(cx / cw / (w / h) + 1) * 0.5 * w, (1 - cy / cw) * 0.5 * h] : null;
    };
    const line = (g, pts, col, wd, dash) => { if (pts.length < 2) return; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash || []);
      [[wd + 4, HALO], [wd, col]].forEach(([lw, c]) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.lineWidth = lw; g.strokeStyle = c; g.stroke(); }); g.setLineDash([]); };
    const head = (g, tip, d, s, col) => { const nx = -d[1], ny = d[0], bx = tip[0] - d[0] * s, by = tip[1] - d[1] * s;
      g.beginPath(); g.moveTo(tip[0], tip[1]); g.lineTo(bx + nx * s * 0.45, by + ny * s * 0.45); g.lineTo(bx - nx * s * 0.45, by - ny * s * 0.45); g.closePath(); g.lineWidth = 3; g.strokeStyle = HALO; g.stroke(); g.fillStyle = col; g.fill(); };
    // 가운데 c 에서 축 a 쪽으로 화면 길이 L 의 화살표 (화면을 똑바로 향하면 동그라미)
    const arrow = (g, P, c, a, col, L) => {
      const p0 = P(c), p1 = P(add(c, a)); if (!p0 || !p1) return;
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy);
      const u = [dx / l, dy / l], tip = [p0[0] + u[0] * L, p0[1] + u[1] * L];
      if (l < 8) { g.beginPath(); g.arc(p0[0], p0[1], 10, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = HALO; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = col; g.stroke(); return; }
      line(g, [p0, [tip[0] - u[0] * 14, tip[1] - u[1] * 14]], col, 4); head(g, tip, u, 20, col);
    };
    const draw = () => {
      const st = window.SW && SW.state && SW.state(), z = st && st.ext && st.ext.asm && st.ext.asm.gizmo, v = view(); if (!v) return;
      const r = v.getBoundingClientRect(), w = r.width, h = r.height, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const ok = z && Array.isArray(z.vp) && z.vp.length === 16 && Array.isArray(z.at);
      const sc = st && st.ext && st.ext.asm && st.ext.asm.scene, okS = !!(sc && sc.active && Array.isArray(sc.vp) && sc.vp.length === 16);
      const k = (ok || okS) ? JSON.stringify([ok ? z : 0, okS ? sc : 0, w, h]) : ''; if (k === key) return; key = k;
      if (!ok && !okS && !cv) return;
      const c = canvas(v); if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 분해 장면의 안내선: 부품 축 중심에서 원래 자리까지 일점쇄선(옆으로 뺀 부품은 옮긴 차례대로 꺾임)
      if (okS) { const cur = (sc.list || []).find(x => x.name === sc.active);
        if (cur && cur.trails) (cur.items || []).forEach(it => { const pts = (it.trail || []).map(q => proj(sc.vp, q, w, h)); if (pts.length > 1 && pts.every(Boolean)) { line(g, pts, '#0f172a', 1.4, [14, 4, 2, 4]); g.beginPath(); g.arc(pts[0][0], pts[0][1], 2.6, 0, Math.PI * 2); g.fillStyle = '#0f172a'; g.fill(); } }); }
      if (!ok) return;
      const P = q => proj(z.vp, q, w, h), C = z.at, i = ai(z.axis), R = z.r || 20, L = z.drag ? 120 : 100;
      // 화살표 길이는 화면 픽셀(확대·축소와 관계없이). 방향은 부품 크기만큼 비춰서 얻고, 화면을 똑바로 향하면 동그라미
      const dir = j => mul(AX[j], Math.max(R, 1));
      if (z.kind === 'along') { arrow(g, P, C, dir(i), COLS[i], L); arrow(g, P, C, mul(dir(i), -1), COLS[i], L); }
      else if (z.kind === 'plane') {
        const [a, b] = [0, 1, 2].filter(j => j !== i), s = Math.max(R * 0.9, 10);
        const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => P(add(C, add(mul(AX[a], x * s), mul(AX[b], y * s)))));
        if (q.every(Boolean)) { g.beginPath(); q.forEach((p, n) => n ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = 'rgba(70,150,255,0.18)'; g.fill(); g.setLineDash([8, 5]); g.lineWidth = 2; g.strokeStyle = 'rgba(37,99,217,0.85)'; g.stroke(); g.setLineDash([]); }
        [a, b].forEach(j => { arrow(g, P, C, dir(j), COLS[j], L * 0.8); arrow(g, P, C, mul(dir(j), -1), COLS[j], L * 0.8); });
      } else if (z.kind === 'rot') {
        const ax = AX[i], ref = AX[(i + 1) % 3], u = ref, vv = cross(ax, u), rr = R * 0.75;
        const a0 = P(add(C, mul(ax, -R * 1.1))), a1 = P(add(C, mul(ax, R * 1.1))); if (a0 && a1) line(g, [a0, a1], COLS[i], 2, [10, 6]);
        const pts = []; for (let n = 0; n <= 60; n++) { const t = (20 + n / 60 * 280) * Math.PI / 180, p = P(add(C, add(mul(u, rr * Math.cos(t)), mul(vv, rr * Math.sin(t))))); if (p) pts.push(p); }
        line(g, pts, COLS[i], 4);
        const tipA = pts[pts.length - 1], bA = pts[pts.length - 4], tipB = pts[0], bB = pts[3];
        [[tipA, bA], [tipB, bB]].forEach(([t, b]) => { if (!t || !b) return; const d = [t[0] - b[0], t[1] - b[1]], l = Math.hypot(...d); if (l > 0.5) head(g, t, [d[0] / l, d[1] / l], 18, COLS[i]); });
      }
    };
    (function loop() { try { draw(); } catch (_) { } requestAnimationFrame(loop); })();
  })();
  // 공용 swGraphic(Alt+Enter·Graphic Properties 막대)도 조립 트리에서 고른 줄을 대상으로 (3D 에서 면을 찍은 것이 있으면 그것이 먼저)
  (() => {
    const G = window.swGraphic; if (!G || G.asmWrapped) return; const t0 = G.target;
    const target = () => { const t = t0();
      if (t && !Array.isArray(t) && t.feature != null) return t;
      if (!hasTree()) return t;
      const M = (SW.selection ? SW.selection() : []).map(m => nodeOf(m.id) || m).filter(m => gOk(m));
      if (M.length > 1) return M.map(m => ({ id: m.id, k: m.k }));
      if (M.length === 1) return { id: M[0].id, k: M[0].k };
      if (gRow && gOk(gRow)) { const r = nodeOf(gRow.id) || gRow; return gArr(gOne(r)); }
      if (ctxPick != null) { const c = nodeOf(ctxPick); if (c && gOk(c)) return { id: c.id, k: c.k }; }
      // 엔진의 "전체 고름" 번호(u64 최대값)는 JS 숫자로 깨지므로 대상으로 쓰지 않음
      return t && !Array.isArray(t) && typeof t.id === 'number' && !Number.isSafeInteger(t.id) ? null : t; };
    G.target = target; G.asmWrapped = true;
    G.props = () => { if (G.ok()) PartDesign.properties(target()); };
    G.reset = () => { if (window.PartDesign && PartDesign.graphicReset) PartDesign.graphicReset(target()); };
    G.apply = a => { if (window.PartDesign && PartDesign.graphic) PartDesign.graphic(Object.assign({ target: target() }, a)); };
  })();
  pull(); window.bars();

  /* ───── 7) 조립 파일 관리 (대표 12/05): 부품 파일 따로 저장 · 저장 관리 창 · 끊긴 링크 다시 잇기(Desk) ─────
     계산은 asm.rs (saveInfo · saveDocs · openSet · relink). 여기서는 파일을 고르고 쓰는 일과 창만 맡는다.
     브라우저는 폴더 주소(절대 경로)를 알 수 없다. 그래서 링크는 "Product 파일 자리에서 본 상대 경로"로만 적고,
     - 폴더를 연결할 수 있는 브라우저(Chrome·Edge, 맨 위 창)에서는 고른 폴더 안에 바로 쓰고 읽으며
     - 그 밖에서는 파일마다 내려받고, 열 때는 Product 파일과 부품 파일을 함께 고르거나 폴더를 통째로 골라 찾는다. */
  let DIR = null, dirName = '';                       // 연결한 저장 폴더 (showDirectoryPicker)
  const canDir = () => typeof window.showDirectoryPicker === 'function';
  const u8of = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
  const b64of = u8 => (SW.b64 ? SW.b64(u8) : (() => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t); })());
  const DIRTIP = '작업용 하위 폴더를 새로 만들어 고르세요 (예: D:\\CAD작업\\프로젝트1). 드라이브 맨 위나 문서·다운로드·바탕화면 폴더 자체는 브라우저가 "시스템 파일이 포함되어 있다"며 막습니다.';
  let dirFail = false;
  // 연결한 저장 폴더를 브라우저 안(IndexedDB)에 기억 → 다음에 Product 를 열 때 그 폴더에서 부품을 찾음 (대표 12/06 "연결돼 있는데 끊김이 뜬다")
  let SAVEDDIR = null;
  const idb = (mode, fn) => new Promise(res => { try { const r = indexedDB.open('swasm', 1); r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => { try { const tx = r.result.transaction('h', mode), q = fn(tx.objectStore('h')); tx.oncomplete = () => res(q && q.result); tx.onerror = tx.onabort = () => res(null); } catch (e) { res(null); } }; r.onerror = () => res(null); } catch (e) { res(null); } });
  idb('readonly', st => st.get('dir')).then(h => { if (h && !DIR && typeof h.getFileHandle === 'function') SAVEDDIR = h; });
  const rememberDir = () => { if (DIR) { SAVEDDIR = DIR; idb('readwrite', st => st.put(DIR, 'dir')); } };
  const pickDir = async () => {
    if (!canDir()) { say('이 브라우저(또는 이 화면)는 폴더에 바로 쓰지 못합니다 — 파일마다 내려받습니다'); return null; }
    say(DIRTIP);
    try { DIR = await window.showDirectoryPicker({ mode: 'readwrite' }); dirName = DIR.name; dirFail = false; rememberDir(); say('저장 폴더: ' + dirName + ' — 이제 이 폴더 안에 바로 저장합니다'); return DIR; }
    catch (e) { dirFail = true;   // 브라우저가 막았거나(시스템 파일이 든 폴더) 고르지 않고 닫음 — 어느 쪽인지 브라우저가 알려 주지 않아 같은 안내를 다시 보임
      if (window.notice) window.notice('폴더를 연결하지 못했습니다', DIRTIP); say('폴더를 연결하지 못했습니다 — ' + DIRTIP); return null; }
  };
  const writeToDir = async (path, u8) => {
    const segs = path.split('/').filter(Boolean); let d = DIR;
    for (const sg of segs.slice(0, -1)) { if (sg === '..') throw new Error('폴더 밖'); d = await d.getDirectoryHandle(sg, { create: true }); }
    const fh = await d.getFileHandle(segs[segs.length - 1], { create: true }), w = await fh.createWritable(); await w.write(u8); await w.close();
  };
  // 엔진이 내놓은 파일들(N.ext.asm.files)을 폴더에 쓰거나 내려받음. 받은 뒤 filesAck 로 비우게 함
  // 파일 이름(소문자, 폴더 뺀 이름) → 고르거나 연 파일의 핸들. 공용 창구(SW.fileHandles, bridge.js V164)가 있으면 그것을 같이 씀 → 공용 저장과 묻는 창이 겹치지 않음
  const handLocal = new Map(), handMap = () => (SW.fileHandles instanceof Map ? SW.fileHandles : handLocal), hk = n => String(n).split('/').pop().toLowerCase();
  const HAND = { get: n => handMap().get(hk(n)), set: (n, h) => handMap().set(hk(n), h), del: n => handMap().delete(hk(n)) };
  const canFile = () => typeof window.showSaveFilePicker === 'function';
  const writeHandle = async (h, u8) => { const w = await h.createWritable(); await w.write(u8); await w.close(); };
  let filesSeq = 0, filesBusy = false; let GRAB = null;
  const takeFiles = async () => {
    const F = A.files; if (!F || F.seq === filesSeq || filesBusy) return; filesBusy = true; filesSeq = F.seq;
    const list = F.list || []; let toDir = 0, down = 0;
    if (GRAB) { const g = GRAB; for (const f of list) { try { g(f.name, u8of(f.b64)); } catch (e) {} } asm('filesAck', { seq: F.seq }); filesBusy = false; return; }   // 12/25 글 명령 file save·proj save(projcmd.js)가 받아 작업 폴더에 씀
    let toFile = 0, stop = 0;
    for (const f of list) {
      const u8 = u8of(f.b64), base = f.name.split('/').pop(), key = f.name.toLowerCase();
      if (DIR) { try { await writeToDir(f.name, u8); toDir++; continue; } catch (e) { /* 폴더에 못 쓰면 내려받기로 */ } }
      // 폴더 연결 없이: 처음 한 번 저장 위치를 고르면 그 파일을 기억해 두고, 다음 저장부터는 같은 파일에 덮어씀 (내려받기는 브라우저가 "이름 (1)"을 붙임 — 대표 12/05)
      if (HAND.get(key)) { try { await writeHandle(HAND.get(key), u8); toFile++; continue; } catch (e) { HAND.del(key); } }
      if (canFile() && !toFile && !down) {
        try { const ext = (base.match(/\.[^.]+$/) || ['.Product_SW'])[0];
          const h = await (window.SW && SW.savePicker ? SW.savePicker(base) : window.showSaveFilePicker({ suggestedName: base }));
          await writeHandle(h, u8); HAND.set(key, h); toFile++; continue; }
        catch (e) { if (e && e.name === 'AbortError') { stop++; continue; } /* 이 화면에서 못 쓰면 내려받기로 */ } }
      { const r = SW.download(base, 'application/octet-stream', u8); if (r && typeof r.then === 'function') { try { await r; } catch (e) {} } else if (list.length > 1) await new Promise(z => setTimeout(z, 350)); } down++;   // 여러 파일을 잇달아 내려받을 때 브라우저가 막지 않게
    }
    asm('filesAck', { seq: F.seq }); filesBusy = false;
    if (toDir || down || toFile || stop) say((N && N.msg ? N.msg + ' — ' : '') + [toDir ? `폴더 ${dirName} 에 ${toDir}개` : '', toFile ? `파일에 덮어씀 ${toFile}개` : '', down ? `내려받기 ${down}개` : '', stop ? `저장 위치를 고르지 않아 ${stop}개는 저장하지 않음` : ''].filter(Boolean).join(', '));
  };
  // 파일 여러 개 고르기 / 폴더 통째로 고르기(읽기 전용, 모든 브라우저)
  // Chrome·Edge: 파일 고르기 창에서 핸들을 받아 두면 그 파일에 바로 덮어쓸 수 있음. 안 되면 보통 파일 고르기로
  /* V233.3(대표님 12/13 "어셈블리 타입이 없다"): 크롬 showOpenFilePicker 는 밑줄 든 확장자(.Product_SW)를 형식으로 받지 못해 "모든 파일"만 보였음
     → 보통 파일 고르기(<input accept>)로 형식 목록(*.Product_SW;*.Part_SW;… + 모든 파일)이 보이게. 휴대폰은 모든 파일(SW.acceptFor) */
  const pickMany = async (accept, folder) => pickInput(accept, folder);
  const pickInput = (accept, folder) => new Promise(res => {
    const ac = SW.acceptFor ? SW.acceptFor(accept) : accept;
    const i = document.createElement('input'); i.type = 'file'; i.multiple = true; if (folder) i.webkitdirectory = true; else if (ac) i.accept = ac; i.style.display = 'none'; document.body.append(i);
    let done = false; const fin = v => { if (done) return; done = true; i.remove(); res(v); };
    i.onchange = async () => { const out = []; for (const f of [...i.files]) { if (folder && !/\.(part_sw|product_sw|robotcell_sw|robot_sw|robotprog_sw|machine_sw|analysis_sw)$/i.test(f.name)) continue; out.push({ name: f.name, path: (f.webkitRelativePath || f.name), file: f }); } fin(out); };
    i.addEventListener('cancel', () => fin([])); window.swAsmPick = i;   // 시험에서 파일을 넣을 수 있게 이름을 남김
    i.click();
  });
  const readAll = async list => { const out = []; for (const f of list) out.push({ name: f.name, path: f.path, b64: b64of(new Uint8Array(await f.file.arrayBuffer())) }); return out; };
  // File > Open: 파일을 여러 개 고를 수 있음. Product 파일이 있으면 함께 고른 부품 파일(또는 연결한 폴더)에서 링크를 찾아 한 번에 엶
  let DIRSKIP = false;
  const openMany = async pre => {
    const picked = Array.isArray(pre) ? pre.slice() : await pickMany(SW.OPENACC || ((SW.CAD3D || '.Part_SW,.Product_SW') + (SW.CAD2D ? ',' + SW.CAD2D : ''))); if (!picked.length) return;   // V218: 2D(DXF·DWG·SVG·AI·PDF)도 골라 도면 새 탭으로
    /* 12/16 해석 파일(.Analysis_SW, 127번): Product 와 함께 고르면 Product 를 연 뒤, 혼자면 바로 그 해석만 되살림 (ext/common/swanalysis.js) */
    { const ana = picked.filter(f => /\.analysis_sw$/i.test(f.name)); if (ana.length && !window.SWAnalysis) { const u = window.SWAppLink ? SWAppLink.urlOf('cae') : '../caecraft/index.html'; const kept = []; for (const f of ana) { try { kept.push({ file: f.name, u8: new Uint8Array(await f.file.arrayBuffer()) }); } catch (e) { } } if (window.SWCadGate && SWCadGate.keep) SWCadGate.keep(kept); if (window.notice) notice('해석 파일', ana.map(f => f.name).join(', ') + ' 은(는) 해석 파일입니다. CAD 에서는 고치지 않고 그대로 보관했다가 저장·넘기기 때 함께 싣습니다. 해석은 스타CAE 크래프트에서: ' + u); picked.splice(0, picked.length, ...picked.filter(f => !/\.analysis_sw$/i.test(f.name))); if (!picked.length) return; }   /* 184번: CAD 판에는 해석 파일 없음 */
      if (ana.length && window.SWAnalysis) { const withP = picked.some(f => /\.product_sw$/i.test(f.name));
      for (const f of ana) { const u8 = new Uint8Array(await f.file.arrayBuffer()); setTimeout(() => SWAnalysis.open(f.name, u8).then(r => { if (!r) say('해석 파일을 되살리지 못했습니다: ' + f.name); }), withP ? 2500 : 0); }
      picked.splice(0, picked.length, ...picked.filter(f => !/\.analysis_sw$/i.test(f.name))); if (!picked.length) return; } }
    if (SW.sniff && SW.known) for (const f of picked) if (!SW.known(f.name)) { const u8 = new Uint8Array(await f.file.arrayBuffer()), nm = await SW.sniff(f.name, u8); if (nm !== f.name) { f.name = nm; f.path = nm; f.file = new File([u8], nm); } }   // V233.3: .bin 등은 파일 머리로
    const prod = picked.find(f => /\.product_sw$/i.test(f.name));
    /* 12/15 대표님 "그런 파일들을 열면 우리 캐드랑 자동으로 연동": 로봇 셀 파일만 열면 → 기억한 저장 폴더에서 짝 Product("<이름>.Product_SW")를 찾아 함께 엶(로봇·부품까지 다 되살림).
       못 찾으면 지금 Product 에 로봇 셀만 넣음. 로봇 모델·프로그램·기계 파일은 로봇 작업대로 바로 */
    if (!prod) { const cell = picked.find(f => /\.robotcell_sw$/i.test(f.name));
      if (cell && !DIRSKIP) { const want = cell.name.replace(/\.robotcell_sw$/i, '.Product_SW');
        try { if (!DIR) await useSaved(false); if (DIR) { const u8 = await readDir(want); say('짝 Product 를 저장 폴더에서 찾아 함께 엽니다: ' + want); return openMany(picked.concat([{ name: want, path: want, file: new File([u8], want) }])); } } catch (e) {}
        // 기억한 저장 폴더가 있는데 이번에 아직 허락을 안 받았으면(앱을 막 켠 때) 단추 한 번으로 허락받고 짝 Product 와 함께 엶
        if (!DIR && SAVEDDIR && SAVEDDIR.requestPermission && window.notice && !(pre && pre.__asked)) { const rest = picked.slice();
          window.notice('로봇 셀 파일', `${cell.name} 의 짝 Product(${want})를 저장 폴더 '${SAVEDDIR.name}' 에서 찾아 함께 열려면 폴더 사용을 허락해 주세요.`, () => {});
          const nb = document.querySelector('#notice .nb');
          if (nb) { const b = document.createElement('button'); b.type = 'button'; b.textContent = `'${SAVEDDIR.name}' 폴더 허락하고 열기`; b.style.fontWeight = '700';
            b.onclick = async () => { window.notice(); await useSaved(true); const again = rest.slice(); again.__asked = true; openMany(again); };
            const c = document.createElement('button'); c.type = 'button'; c.textContent = '로봇 셀만 열기'; c.onclick = () => { window.notice(); const again = rest.slice(); again.__asked = true; DIRSKIP = true; openMany(again).finally(() => { DIRSKIP = false; }); };
            const cx = nb.querySelector('button'); nb.insertBefore(b, cx); nb.insertBefore(c, cx); return; } } }
      for (const f of picked.filter(f => XEXT.test(f.name))) { const ok = window.SWRobotWB && SWRobotWB.openFile ? await SWRobotWB.openFile({ name: f.name, u8: new Uint8Array(await f.file.arrayBuffer()) }) : false;
        if (!ok) say('곁들이 파일은 짝 Product 와 함께 고르세요: ' + f.name); }
      picked.splice(0, picked.length, ...picked.filter(f => !XEXT.test(f.name))); }
    if (!prod) { for (const f of picked) { if (XEXT.test(f.name)) { say('곁들이 파일은 짝 Product 와 함께 고르세요: ' + f.name); continue; } const u8 = new Uint8Array(await f.file.arrayBuffer()); say('읽는 중: ' + f.name); if (SW.open2D && /\.(dxf|dwg|svg|ai|pdf)$/i.test(f.name)) { await SW.open2D(f.name, u8); await new Promise(r => setTimeout(r, 60)); continue; } SW.send(/\.drawing_sw$/i.test(f.name) ? { t: 'draft', c: 'open', name: f.name, b64: b64of(u8) } : { t: 'file', op: 'open', name: f.name, b64: b64of(SW.catiaFix ? SW.catiaFix(f.name, u8) : u8) }); await new Promise(r => setTimeout(r, 60)); } return; }
    say('읽는 중: ' + prod.name);
    const files = await readAll(picked.filter(f => /\.(part_sw|product_sw)$/i.test(f.name) || XEXT.test(f.name)));
    deskAfterOpen = performance.now();
    const cf = picked.find(f => /\.robotcell_sw$/i.test(f.name)); cellPicked = cf ? { name: cf.name, u8: new Uint8Array(await cf.file.arrayBuffer()), t: performance.now(), all: files.filter(f => XEXT.test(f.name)).map(f => ({ file: f.name, u8: u8of(f.b64) })) } : null;
    asm('openSet', { files }); if (cellPicked) [900, 2000, 4000].forEach(t => setTimeout(takeExtras, t));
    for (const f of picked.filter(f => !/\.(part_sw|product_sw)$/i.test(f.name) && !XEXT.test(f.name))) { const u8 = new Uint8Array(await f.file.arrayBuffer()); if (SW.open2D && /\.(dxf|dwg|svg|ai|pdf)$/i.test(f.name)) await SW.open2D(f.name, u8); else SW.send(/\.drawing_sw$/i.test(f.name) ? { t: 'draft', c: 'open', name: f.name, b64: b64of(u8) } : { t: 'file', op: 'open', name: f.name, b64: b64of(SW.catiaFix ? SW.catiaFix(f.name, u8) : u8) }); }
  };
  let deskAfterOpen = 0;
  const relinkOne = async source => {
    if (!source) return say('다시 연결: 끊긴 링크가 없습니다');
    const picked = await pickMany('.Part_SW,.part_sw'); if (!picked.length) return;
    const f = (await readAll(picked.slice(0, 1)))[0]; asm('relink', { source, name: f.name, path: f.path, b64: f.b64 });
  };
  // 고른 파일들(여러 개 또는 폴더 통째)에서 끊긴 링크를 찾아 한꺼번에 이음: 상대 경로 끝이 같은 것 → 파일 이름이 같은 것
  const relinkFrom = async folder => {
    const broken = (A.links && A.links.rows || []).filter(r => !r.ok); if (!broken.length) return say('다시 연결: 끊긴 링크가 없습니다');
    const picked = await pickMany('.Part_SW,.part_sw', folder); if (!picked.length) return;
    const norm = p => String(p).replace(/\\/g, '/').split('/').filter(x => x && x !== '.' && x !== '..').join('/').toLowerCase(); let n = 0; const miss = [];
    for (const r of broken) {
      const want = norm(r.file), base = want.split('/').pop();
      const hit = picked.find(f => norm(f.path).endsWith('/' + want) || norm(f.path) === want) || picked.find(f => f.name.toLowerCase() === base) || picked.find(f => f.name.toLowerCase() === (r.source + '.part_sw').toLowerCase());
      if (!hit) { miss.push(r.source); continue; }
      const f = (await readAll([hit]))[0]; asm('relink', { source: r.source, name: f.name, path: f.path, b64: f.b64 }); n++; await new Promise(z => setTimeout(z, 120));
    }
    setTimeout(() => say(`다시 연결: ${n}개 이음` + (miss.length ? ` — 못 찾음: ${miss.join(', ')}` : '')), 400);
  };
  // 끊긴 링크를 저장 폴더에서 바로 찾아 이음 (Product 는 폴더 맨 위에 있다고 보고 상대 경로 → 파일 이름 순)
  const relinkDir = async () => { const broken = (A.links && A.links.rows || []).filter(r => !r.ok); let n = 0; const miss = [];
    for (const r of broken) { const rel = String(r.file || '').replace(/\\/g, '/'); let u8 = null;
      try { u8 = await readDir(rel); } catch (e) { try { u8 = await readDir(rel.split('/').pop()); } catch (e2) {} }
      if (!u8) { miss.push(r.source); continue; } asm('relink', { source: r.source, name: rel.split('/').pop(), path: rel, b64: b64of(u8) }); n++; await new Promise(z => setTimeout(z, 150)); }
    return { n, miss }; };
  const useSaved = async ask => { if (DIR || !SAVEDDIR) return !!DIR; try { const o = { mode: 'readwrite' }; let st = await SAVEDDIR.queryPermission(o); if (st !== 'granted' && ask) st = await SAVEDDIR.requestPermission(o);
      if (st === 'granted') { DIR = SAVEDDIR; dirName = DIR.name; return true; } } catch (e) {} return false; };
  const NOREAD = names => `부품 파일을 아직 읽지 못했습니다: ${names.join(', ')}. 파일이 없어진 것이 아니라, 브라우저는 고른 파일만 읽을 수 있어서 Product 파일 하나만 고르면 옆의 부품 파일을 못 읽습니다.`
    + (SAVEDDIR && !DIR ? ` 아래 "'${SAVEDDIR.name}' 폴더에서 자동으로 잇기"를 한 번 누르면 바로 이어집니다.` : ' 아래 "폴더에서 모두 찾기"로 Product 가 있는 폴더를 고르면 한 번에 이어집니다.');
  const autoLink = async names => {
    await useSaved(false);
    if (DIR) { const r = await relinkDir(); if (!r.miss.length) return void setTimeout(() => say(`저장 폴더 '${dirName}' 에서 부품 ${r.n}개를 찾아 이었습니다`), 600); names = r.miss; }
    say('부품 파일을 아직 읽지 못했습니다: ' + names.join(', ')); openDesk(NOREAD(names)); };
  const ST = { new: ['새 문서', '#b45309'], modified: ['수정됨', '#b45309'], saved: ['저장됨', '#15803d'], broken: ['링크 끊김', '#b91c1c'], embedded: ['Product 안에 담김', '#64748b'], missing: ['파일 없음', '#b91c1c'] };
  // Desk: 조립이 가리키는 파일들을 트리로 보이고 끊긴 것을 다시 이음 (CATIA File > Desk)
  function openDesk(warn) {
    closeDlg(); pull();
    const L = A.links; if (!L) return say('Desk : Product(조립) 문서에서 쓰는 창입니다');
    const draw = () => { const L = A.links || { rows: [] };
      return (typeof warn === 'string' && (L.rows || []).some(r => !r.ok) ? `<div style="font:13px var(--ui);background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:6px 8px;margin-bottom:6px;border-radius:3px">⚠ ${esc(warn)}</div>` : '') + `<fieldset><legend>문서 링크 (Product 파일 자리에서 본 상대 경로)</legend><div class="dsk" style="font:13px var(--ui);max-height:300px;overflow:auto">
        <div style="padding:3px 0"><b>⬢ ${esc(L.product || '')}</b> <small style="color:#64748b">${esc(L.file || '')}</small></div>
        ${(L.rows || []).map((r, i) => `<div data-i="${i}" style="display:flex;gap:8px;align-items:center;padding:3px 0 3px 18px;border-left:1px solid #cbd5e1;margin-left:6px">
          <span style="color:${r.ok ? '#15803d' : '#b91c1c'};min-width:70px">${r.ok ? '✓ 연결됨' : '⚠ 못 읽음'}</span><span style="min-width:90px">⬡ ${esc(r.source)}${r.n > 1 ? ' ×' + r.n : ''}</span>
          <small style="flex:1;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.file)}">${esc(r.file)}</small>
          <button type="button" data-rl="${esc(r.source)}">${r.ok ? '바꾸기...' : '찾기...'}</button></div>`).join('') || '<div style="padding:6px 18px;color:#64748b">따로 저장된 부품 파일이 없습니다</div>'}
      </div></fieldset>
      ${(L.rows || []).some(r => !r.ok) && (SAVEDDIR || DIR) ? `<div style="margin-top:6px"><button type="button" id="dsk-auto" style="font-weight:700">'${esc((DIR || SAVEDDIR).name)}' 폴더에서 자동으로 잇기</button></div>` : ''}
      <div class="seg" style="margin-top:6px"><button type="button" id="dsk-files">파일 여러 개 고르기...</button><button type="button" id="dsk-folder">폴더에서 모두 찾기...</button></div>
      <p style="font:12px var(--ui);color:#64748b;margin:6px 2px 0">끊긴 부품은 담아 둔 겉모양만 보이고 고칠 수 없습니다. 폴더를 통째로 옮겼으면 "폴더에서 모두 찾기"로 그 폴더를 고르세요.</p>`; };
    const d = frame('데스크 — 파일 연결 (Desk)', 'local:desk', draw(), [['Close', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg;
    const wire = () => { d.querySelectorAll('[data-rl]').forEach(b => b.onclick = () => relinkOne(b.dataset.rl)); const a = d.querySelector('#dsk-files'), f = d.querySelector('#dsk-folder'); if (a) a.onclick = () => relinkFrom(false); if (f) f.onclick = () => relinkFrom(true);
      const au = d.querySelector('#dsk-auto'); if (au) au.onclick = async () => { if (!(await useSaved(true))) return say('폴더 권한을 받지 못했습니다 — "폴더에서 모두 찾기"로 폴더를 골라 주세요'); const r = await relinkDir(); say(`'${dirName}' 폴더에서 ${r.n}개를 이었습니다` + (r.miss.length ? ` — 못 찾음: ${r.miss.join(', ')}` : '')); }; };
    wire(); DLG.redraw = () => { d.querySelector('.db').innerHTML = draw(); wire(); };
  }
  /* 곁들이 파일 (대표 12/05 "저장될 때 로봇이 저장 안 된다"): 로봇 셀처럼 다른 모듈이 가진 것을 Product 와 함께 저장하고 함께 엶.
     폴더를 연결했으면 Product 옆에 "<Product 파일 이름>.RobotCell_SW", 아니면 Product 파일 묶음 안 extras/ 에 담김 (asm.rs saveDocs extras · openSet → ext.asm.extrasIn)
     모듈 쪽 약속: { id, rows(product) → [{key?, label, ext, file?, dirty, sub[], indent?}], files(product) → [{key?, ext, file?, u8}], saved(product),
       load(file, u8, product) → true·false·null(아직 준비 안 됨)  또는  loadAll([{file, u8}], product) (파일이 여럿이면 한 번에) }
     file 을 주면 그 이름으로(예: Robot.1.Robot_SW), 없으면 "<Product 파일 이름>" + ext. 줄마다 체크 상자로 저장·다른 이름·복사본 */
  let EXTRA = [];
  const robotCell = () => { const c = window.SWRobotWB && window.SWRobotWB.cell; return c && typeof c.has === 'function' ? c : null; };
  const cellOf = prod => { const c = robotCell(); if (!c) return null; try { if (!c.has()) return null; const i = c.info() || {}; const other = i.doc && prod && i.doc !== prod && ((SW.state() || {}).docs || []).includes(i.doc);   // 열려 있는 다른 문서의 셀이면 건너뜀. 이름을 막 바꾼 직후(옛 이름)는 통과
      return other ? null : [c, i]; } catch (e) { return null; } };
  // robot.js 17차부터: 셀 파일(링크만) + 로봇마다 모델(.Robot_SW·.Machine_SW)·프로그램(.RobotProg_SW) 파일로 나눔 (대표 12/05 23:57 "로봇 셀은 별도의 파일로, 로봇 모델과 궤적도")
  const cellSet = (x, keep, stem) => { try { return x[0].exportSet ? x[0].exportSet(keep, stem ? stem + '.RobotCell_SW' : undefined) : null; } catch (e) { return null; } };
  const u8t = f => f.bytes || new TextEncoder().encode(f.text || '');
  EXTRA.push({ id: 'robot',
    rows: prod => { const x = cellOf(prod); if (!x) return []; const d = !!x[1].dirty, set = cellSet(x, true);
      const top = { key: 'cell', label: 'RobotCell', ext: '.RobotCell_SW', dirty: d, sub: set ? [] : (x[1].robots || []).map(r => `${r.name} · ${r.model} · 티칭 ${r.points}점`) };
      return [top].concat(set ? (set.files || []).map(f => ({ key: f.name, label: `${f.robot || ''} ${f.kind === 'program' ? '프로그램' + (f.points != null ? ` (${f.points}점)` : '') : '모델' + (f.model ? ` (${f.model})` : '')}`.trim(), ext: (f.name.match(/\.[^.]+$/) || [''])[0], file: f.name, dirty: d, indent: 1 })) : []); },
    files: (prod, stem) => { const x = cellOf(prod); if (!x) return []; const set = cellSet(x, true, stem);
      if (set && set.cell) return [{ key: 'cell', ext: '.RobotCell_SW', file: stem ? set.cell.name : undefined, u8: u8t(set.cell) }].concat((set.files || []).map(f => ({ key: f.name, ext: (f.name.match(/\.[^.]+$/) || [''])[0], file: f.name, u8: u8t(f) })));
      const e = x[0].export(true); return [{ key: 'cell', ext: '.RobotCell_SW', u8: u8t(e) }]; },
    saved: () => { const c = robotCell(); if (c && c.markSaved) c.markSaved(); },
    loadAll: async L => { const c = robotCell(); if (!c || !c.import) return null; const cell = L.find(f => /\.robotcell_sw$/i.test(f.file)); if (!cell) return false;
      if (!c.importSet) return !!(await c.import(cell.u8));
      const bn = n => String(n).replace(/\\/g, '/').split('/').pop().toLowerCase();
      const r = await c.importSet(cell.u8, async name => { const f = L.find(q => bn(q.file) === bn(name)); return f ? f.u8 : null; });
      if (r && r.missing && r.missing.length) say('로봇 파일을 찾지 못했습니다: ' + r.missing.join(', ') + ' — 로봇과 위치만 열렸습니다');
      return !!(r && (r.ok || r === true)); } });
  const extraRows = prod => { const out = []; for (const p of EXTRA) { try { (p.rows(prod) || []).forEach(r => out.push(Object.assign({ id: p.id }, r))); } catch (e) {} } return out; };
  const XEXT = /\.(robotcell_sw|robot_sw|robotprog_sw|machine_sw)$/i;   // Product 와 함께 고르면 곁들이 파일로 넘기는 확장자
  let exSeq = 0, exBusy = false, exT0 = 0, cellPicked = null;
  const readDir = async path => { const segs = path.split('/').filter(Boolean); let d = DIR; for (const sg of segs.slice(0, -1)) d = await d.getDirectoryHandle(sg); return new Uint8Array(await (await (await d.getFileHandle(segs[segs.length - 1])).getFile()).arrayBuffer()); };
  /* Product 를 열 때 옆의 로봇 셀 파일 자동으로 읽기 (대표 12/06 12:24 "로봇 파일이 같이 있었는데 제대로 열리지 않았다"):
     브라우저는 고른 파일만 읽을 수 있으므로, 기억해 둔 저장 폴더(SAVEDDIR, IndexedDB swasm/h 'dir')에서 찾는다. Product 파일이 그 폴더 안 어디에 있는지(resolve)도 본다.
     권한이 아직 없으면 "폴더 허락" 단추 한 번으로 끝. 기억한 폴더가 없거나 거기 없으면 "폴더 고르기". Product 와 여러 파일을 함께 고르라는 안내는 마지막 수단 */
  const readExtraFiles = async (miss, prodFile) => { const got = [], lost = []; if (!DIR) return { got, lost: miss.slice() };
    let sub = null; try { const h = HAND.get(prodFile); if (h && DIR.resolve) { const r = await DIR.resolve(h); if (r && r.length > 1) sub = r.slice(0, -1).join('/') + '/'; } } catch (e) {}
    const base = String(prodFile || '').replace(/\\/g, '/').replace(/[^\/]*$/, '');
    for (const m of miss) { let u8 = null; const nm = String(m.file).replace(/\\/g, '/');
      for (const path of [sub && sub + nm.split('/').pop(), sub && sub + nm, base + nm, nm, nm.split('/').pop()].filter(Boolean)) { try { u8 = await readDir(path); break; } catch (e) {} }
      if (u8) got.push({ id: m.id, file: m.file, u8 }); else lost.push(m); }
    return { got, lost }; };
  const xLabel = () => '로봇 셀 파일';   // V230
  const loadExtras = async (X, list, lost, t0) => {
    let ok = 0, bad = [], wait = false; t0 = t0 || performance.now();
    const ids = [...new Set(list.map(f => f.id))];
    for (const id of ids) { const p = EXTRA.find(x => x.id === id), mine = list.filter(f => f.id === id);
      if (p && p.loadAll) { let r = null; try { r = await p.loadAll(mine.map(f => ({ file: f.file, u8: f.u8 })), X.product); } catch (e) { r = false; }
        if (r === null && performance.now() - t0 < 8000) { wait = true; break; } if (r) ok += mine.length; else bad.push(...mine.map(f => f.file)); continue; }
      for (const f of mine) { let r = null; try { r = p ? await p.load(f.file, f.u8, X.product) : null; } catch (e) { r = false; }
        if (r === null && performance.now() - t0 < 8000) { wait = true; break; } if (r) ok++; else bad.push(f.file); }
      if (wait) break; }
    if (wait) return void setTimeout(() => loadExtras(X, list, lost, t0), 500);   // 그 모듈이 아직 안 떴으면 조금 뒤 다시
    asm('extrasAck', { seq: X.seq });   // 다 읽은 뒤에 비움 (비우기 전에는 엔진이 로봇 자리 부품을 지우지 않음)
    const ln = lost.map(m => m.file || m);
    const onlyScan = ids.length && ids.every(i => i === 'scan');   // V230: 3D 스캔 비교 파일만이면 그쪽이 알림을 냄
    const msg = [ok && !onlyScan ? (ids.includes('robot') ? `로봇 셀을 함께 열었습니다 (${ok}개: 로봇·위치·티칭 포인트·프로그램)` : `곁들이 파일을 함께 열었습니다 (${ok}개)`) : '', bad.length && !(ln.length && !ok) ? `되살리지 못함: ${bad.join(', ')}` : '', ln.length ? `파일을 찾지 못함: ${ln.join(', ')} — Product 가 있는 폴더를 연결하거나(저장 관리 창의 폴더 줄), File > Open 에서 Product 와 함께 고르세요` : ''].filter(Boolean).join(' · ');
    if (msg) say(msg); if ((bad.length || ln.length) && window.notice) window.notice(xLabel(list.map(f => f.file).concat(ln)), msg); else if (window.notice && document.querySelector('#notice[data-ex]')) window.notice();
  };
  // 폴더 권한이 없어 못 읽은 것: 단추 한 번(폴더 허락 또는 폴더 고르기)으로 마저 읽고 연다. Cancel 이면 있는 것만
  const askExtraFolder = (X, list, lost) => {
    const names = lost.map(m => m.file), saved = SAVEDDIR && !DIR ? SAVEDDIR.name : '';
    if (!window.notice) return void loadExtras(X, list, lost);
    window.notice(xLabel(names), `Product 옆의 ${xLabel(names)}(${names.join(', ')})을 읽으려면 ` + (saved ? `저장 폴더 '${saved}' 를 이번에도 쓰도록 허락해 주세요 (한 번만 누르면 됩니다).` : 'Product 가 있는 폴더를 한 번 골라 주세요.'), () => loadExtras(X, list, lost));
    const n = document.getElementById('notice'); if (!n) return; n.dataset.ex = '1'; const nb = n.querySelector('.nb'), cancel = nb && nb.querySelector('button');
    const go = async usePick => { let okd = false; if (!usePick && saved) okd = await useSaved(true); if (!okd) okd = !!(await pickDir()); if (!okd) return;
      window.notice(); const r = await readExtraFiles(lost, A.links && A.links.file);
      if ((A.links && A.links.rows || []).some(x => !x.ok)) { try { await relinkDir(); } catch (e) {} }   // 부품도 같은 폴더에서 함께 잇기
      loadExtras(X, list.concat(r.got), r.lost); };
    const mk = (t, fn, main) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; if (main) b.style.fontWeight = '700'; b.onclick = fn; b.dataset.exb = '1'; return b; };
    const bs = []; if (saved) bs.push(mk(`'${saved}' 폴더 허락하고 열기`, () => go(false), true)); bs.push(mk(saved ? '다른 폴더 고르기' : '폴더 고르기', () => go(true), !saved));
    bs.forEach(b => (cancel ? nb.insertBefore(b, cancel) : nb.append(b)));
  };
  const takeExtras = async () => {
    const X = A.extrasIn;
    if (!X || X.seq === exSeq) { // 곁들이 목록이 없는 옛 Product 를 RobotCell 파일과 함께 고른 경우: 그 파일로 되살림
      if (cellPicked && !exBusy && isProd() && performance.now() - cellPicked.t > 700) { const cp = cellPicked; if (performance.now() - cp.t > 9000) { cellPicked = null; return; }
        const p = EXTRA.find(x => x.id === 'robot'); exBusy = true; let r = null; try { r = p.loadAll ? await p.loadAll(cp.all, '') : await p.load(cp.name, cp.u8, ''); } catch (e) { r = false; } exBusy = false;
        if (r !== null) { cellPicked = null; say(r ? `로봇 셀을 함께 열었습니다: ${cp.name}` : `로봇 셀 파일을 읽지 못했습니다: ${cp.name}`); } }
      return; }
    if (exBusy || !isProd()) return; exBusy = true; exSeq = X.seq; cellPicked = null;
    const list = (X.list || []).map(f => ({ id: f.id, file: f.file, u8: u8of(f.b64) }));
    let lost = (X.missing || []).slice();
    if (lost.length) { await useSaved(false); const r = await readExtraFiles(lost, A.links && A.links.file); list.push(...r.got); lost = r.lost; }
    exBusy = false;
    if (lost.length && !DIR && ((SAVEDDIR && SAVEDDIR.requestPermission) || canDir())) return askExtraFolder(X, list, lost);
    loadExtras(X, list, lost);
  };
  // 저장 관리: 조립과 그 부품 문서를 줄마다 보이고, 고른 줄을 저장 / 다른 이름으로 저장 / 복사본으로 저장 (CATIA File > Save Management)
  let saveWait = null;
  const askSaveInfo = fn => { saveWait = [fn, (A.save && A.save.seq) || 0, performance.now()]; asm('saveInfo'); };
  // 대표 12/06: 저장(Ctrl+S)은 늘 이 창을 거침, 저장 폴더를 반드시 골라야 저장됨(폴더 줄은 맨 위), 창 폭·길이는 오른쪽 아래 모서리를 끌어 조절
  let SVMSZ = null;   // 끌어 바꾼 창 크기 [폭, 높이] — 다음에 열 때도 그대로
  async function openSaveDlg(rows, warn, opt = {}) {
    closeDlg();
    // 폴더를 연결했으면 '저장됨'인데 폴더에 파일이 없는 문서(지웠거나 새 폴더)를 '파일 없음'으로 보이고 저장할 일로 정함
    if (DIR) { rows = rows.map(r => Object.assign({}, r)); for (const r of rows) if ((r.kind === 'part' || r.kind === 'prod') && r.state === 'saved' && r.file && !(await inDir(r.file))) r.state = 'missing'; }
    const R = rows.map(r => Object.assign({}, r, { act: (r.state === 'new' || r.state === 'modified' || r.state === 'missing' || (opt.pre || []).some(it => it.name === r.name)) ? 'save' : '', to: r.file, on: false }));
    if (opt.fromSave) { const pr = R.find(r => r.kind === 'prod'); if (pr && !pr.act) pr.act = 'save'; }
    const actName = { '': '—', save: '저장', saveas: '다른 이름으로 저장', copy: '복사본으로 저장' };
    const PR = R.find(r => r.kind === 'prod'), pstem = () => (PR && (PR.to || PR.file) || 'Product').split('/').pop().replace(/\.[^.]+$/, '');
    // 로봇 셀 같은 곁들이 줄도 골라서 저장·다른 이름·복사본 (대표 12/05 23:56 "로봇 저장이 되게 선택이 안 된다"). '저장' = Product 와 함께, 다른 이름·복사본 = 따로 파일
    const xfile = x => x.file || pstem() + x.ext;
    const XR = (PR ? extraRows(PR.name) : []).map(x => Object.assign(x, { on: false, act: x.dirty ? 'save' : '', to: '' }));
    if (PR && XR.some(x => x.act === 'save') && !PR.act) PR.act = 'save';   // 로봇만 바뀌었어도 Product 저장으로 함께 나가게
    const folderTop = () => `<div class="f" style="margin:0 0 6px;flex:none"><label style="font-weight:700">저장 폴더</label><input type="text" readonly style="${DIR ? '' : 'border-color:#ef4444;color:#991b1b'}" value="${esc(DIR ? dirName : (canDir() ? '(아직 고르지 않음 — 저장하려면 폴더를 골라야 합니다)' : '(이 화면은 폴더 연결을 지원하지 않음 — Product 파일 하나로 내려받음)'))}"><button type="button" id="svm-dir" ${canDir() ? '' : 'disabled'} style="${DIR ? '' : 'font-weight:700'}">${DIR ? '폴더 바꾸기...' : '폴더 연결...'}</button></div>
      ${canDir() && !DIR ? `<div style="flex:none;font:12px var(--ui);margin:0 2px 6px;padding:5px 7px;border-radius:3px;${dirFail ? 'background:#fee2e2;border:1px solid #ef4444;color:#991b1b' : 'background:#eff6ff;border:1px solid #93c5fd;color:#1e3a8a'}">${dirFail ? '⚠ 폴더를 연결하지 못했습니다. ' : 'ⓘ '}${esc(DIRTIP)}</div>` : ''}`;
    const body = () => folderTop() + (typeof warn === 'string' ? `<div style="flex:none;font:13px var(--ui);background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:6px 8px;margin-bottom:6px;border-radius:3px">⚠ ${esc(warn)}</div>` : '') + `<fieldset style="flex:1 1 auto;min-height:0;display:flex;flex-direction:column"><legend>문서 (${R.length + XR.length})</legend><div class="svm-list" style="flex:1 1 auto;min-height:60px;overflow:auto"><table class="svm" style="width:100%;border-collapse:collapse;font:13px var(--ui)">
      <tr style="text-align:left;color:#64748b"><th style="width:22px"><input type="checkbox" id="svm-all" title="모두 고르기 / 모두 풀기" ${allOn() ? 'checked' : ''}></th><th>상태</th><th>이름</th><th>파일 (저장 폴더 기준)</th><th>할 일</th></tr>
      ${R.map((r, i) => { const st = ST[r.state] || [r.state, '#64748b'], fix = r.state === 'broken' || r.state === 'embedded';
        return `<tr data-i="${i}" style="border-top:1px solid #e2e8f0;${r.on ? 'background:var(--sel-bg)' : ''}"><td><input type="checkbox" data-ck="${i}" ${r.on ? 'checked' : ''} ${fix ? 'disabled' : ''}></td>
          <td style="color:${st[1]};white-space:nowrap">${st[0]}</td><td style="white-space:nowrap">${r.kind === 'prod' ? '⬢' : '⬡'} ${esc(r.name)}</td>
          <td>${(r.act === 'saveas' || r.act === 'copy') ? `<input type="text" data-to="${i}" value="${esc(r.to)}" style="width:100%">` : `<small style="color:#64748b">${esc(r.to || '')}</small>`}</td>
          <td style="white-space:nowrap">${fix ? '<small style="color:#64748b">—</small>' : actName[r.act]}</td></tr>`; }).join('')}
      ${XR.map((x, k) => { const st = ST[x.dirty ? 'modified' : 'saved'] || ['', '#64748b'], own = x.act === 'saveas' || x.act === 'copy';
        return `<tr data-x="${k}" style="border-top:1px solid #e2e8f0;${x.on ? 'background:var(--sel-bg)' : ''}"><td><input type="checkbox" data-xk="${k}" ${x.on ? 'checked' : ''}></td><td style="color:${st[1]};white-space:nowrap">${st[0]}</td><td style="white-space:nowrap;padding-left:${(x.indent || 0) * 16}px">${x.indent ? '└ ' : '🤖 '}${esc(x.label)}${(x.sub || []).map(t => `<br><small style="color:#64748b;padding-left:18px">└ ${esc(t)}</small>`).join('')}</td>
          <td>${own ? `<input type="text" data-xto="${k}" value="${esc(x.to)}" style="width:100%">` : `<small style="color:#64748b">${esc(xfile(x))}${DIR ? '' : ' <i>(Product 파일 안에 담김)</i>'}</small>`}</td>
          <td style="white-space:nowrap">${own ? actName[x.act] : (x.act === 'save' || (PR && PR.act) ? `<span title="Product 를 저장할 때 함께 저장됩니다">저장</span>` : '<small style="color:#64748b">—</small>')}</td></tr>`; }).join('')}
      </table></div></fieldset>
      <div class="seg" style="margin-top:6px;flex:none"><button type="button" data-a="save">저장</button><button type="button" data-a="saveas">다른 이름으로 저장...</button><button type="button" data-a="copy">복사본으로 저장...</button><button type="button" data-a="">저장 안 함</button><button type="button" data-a="all">모두 고르기</button></div>
      <p style="flex:none;font:12px var(--ui);color:#64748b;margin:6px 2px 0">줄을 고르고 위 단추로 할 일을 정한 뒤 OK 를 누르세요. ${DIR ? 'Product·부품·로봇 셀 파일이 이 폴더에 각각 저장되고, Product 파일은 부품 파일을 폴더 기준 상대 경로로 기억합니다 — 폴더를 통째로 옮겨도 다시 찾습니다. 폴더에 없는 파일은 "파일 없음"으로 보이고 함께 저장됩니다.' : canDir() ? '저장 폴더를 고르지 않으면 저장하지 않습니다. OK 를 누르면 폴더를 고르는 창이 먼저 뜹니다.' : '이 화면은 폴더에 바로 쓰지 못해 Product 파일 하나에 모든 부품을 담아 저장합니다.'} 창 크기는 오른쪽 아래 모서리를 끌어 바꿉니다.</p>`;
    const pickable = () => R.filter(r => r.state !== 'broken' && r.state !== 'embedded').concat(XR), allOn = () => { const L = pickable(); return L.length > 0 && L.every(q => q.on); };
    const keep = () => { d.querySelectorAll('[data-to]').forEach(i => { R[+i.dataset.to].to = i.value.trim(); }); d.querySelectorAll('[data-xto]').forEach(i => { XR[+i.dataset.xto].to = i.value.trim(); }); };
    const run = async () => { keep();
      if (!DIR && canDir()) { await pickDir(); if (!DIR) { redraw(); return say('저장 폴더를 고르지 않아 저장하지 않았습니다 — 저장 관리 창 맨 위 "폴더 연결..."로 작업 폴더를 고르세요'); }
        for (const r of R) if (r.state === 'saved' && (r.kind === 'part' || r.kind === 'prod') && !r.act) r.act = 'save'; }   // 새 폴더에는 아직 아무 파일도 없으므로 모두 저장
      const items = R.filter(r => r.act).map(r => ({ name: r.name, file: r.act === 'save' ? null : r.to, copy: r.act === 'copy' }));
      const own = XR.filter(x => x.act === 'saveas' || x.act === 'copy');
      if (!items.length && !own.length) return say('저장 관리: 할 일이 정해진 줄이 없습니다 (줄을 고르고 "저장"을 누르세요)');
      closeDlg();
      // 로봇 셀을 따로 파일로: 폴더를 연결했으면 그 폴더에, 아니면 저장 위치를 묻거나 내려받음
      const wrote = [];
      for (const x of own) { const p = EXTRA.find(e => e.id === x.id); let fs = []; try { fs = (await p.files(PR.name)) || []; } catch (e) {}
        const f = fs.find(q => (q.key || q.ext) === (x.key || x.ext)); if (!f) continue; let to = x.to || xfile(x); if (!lc(to).endsWith(lc(x.ext))) to += x.ext; const base = to.split('/').pop();
        try { if (DIR) await writeToDir(to, f.u8);
          else if (canFile()) { let h = null; try { h = await (window.SW && SW.savePicker ? SW.savePicker(base) : window.showSaveFilePicker({ suggestedName: base })); } catch (e) { if (e && e.name === 'AbortError') continue; } if (h) await writeHandle(h, f.u8); else await SW.download(base, 'application/octet-stream', f.u8); }
          else await SW.download(base, 'application/octet-stream', f.u8);
          wrote.push(base); if (x.act === 'saveas' && !items.length) { try { p.saved(PR.name); } catch (e) {} } } catch (e) { say('로봇 셀 파일을 쓰지 못했습니다: ' + base); } }
      if (wrote.length) say('로봇 셀 저장: ' + wrote.join(', '));
      if (items.length) saveChecked(items, null, opt.after, opt.fail); else if (opt.after) opt.after(); };
    const d = frame('저장 관리 (Save Management)', 'local:savemgmt', body(), [['OK', run, 'ok'], ['Cancel', () => { closeDlg(); if (opt.fail) opt.fail(); }, 'cancel']]);
    d.querySelector('.dt button').onclick = () => { closeDlg(); if (opt.fail) opt.fail(); };
    // 끌어서 크기 조절: 창 = 세로 띠(제목·내용·단추), 내용 가운데 문서 목록만 늘고 줆
    Object.assign(d.style, { resize: 'both', overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: '420px', minHeight: '320px', maxWidth: '96vw', maxHeight: '94vh',
      width: (SVMSZ ? SVMSZ[0] : Math.min(760, innerWidth - 24)) + 'px', height: (SVMSZ ? SVMSZ[1] : Math.min(560, innerHeight - 120)) + 'px' });
    { const db = d.querySelector('.db'); Object.assign(db.style, { flex: '1 1 auto', minHeight: '0', display: 'flex', flexDirection: 'column', overflow: 'auto' }); const bt = d.querySelector('.bt'); if (bt) bt.style.flex = 'none'; }
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (!d.isConnected) return ro.disconnect(); SVMSZ = [d.offsetWidth, d.offsetHeight]; }); ro.observe(d); }
    const redraw = () => { keep(); d.querySelector('.db').innerHTML = body(); wire(); };
    const wire = () => {
      d.querySelectorAll('[data-ck]').forEach(c => c.onchange = () => { R[+c.dataset.ck].on = c.checked; redraw(); });
      d.querySelectorAll('tr[data-i]').forEach(tr => tr.onclick = e => { if (/^(INPUT|BUTTON)$/.test(e.target.tagName)) return; const r = R[+tr.dataset.i]; if (r.state === 'broken' || r.state === 'embedded') return; if (!e.ctrlKey && !e.metaKey) { R.forEach(x => { x.on = false; }); XR.forEach(x => { x.on = false; }); } r.on = !r.on || !(e.ctrlKey || e.metaKey); redraw(); });
      { const ca = d.querySelector('#svm-all'); if (ca) ca.onchange = () => { pickable().forEach(q => { q.on = ca.checked; }); redraw(); }; }
      d.querySelectorAll('[data-xk]').forEach(c => c.onchange = () => { XR[+c.dataset.xk].on = c.checked; redraw(); });
      d.querySelectorAll('tr[data-x]').forEach(tr => tr.onclick = e => { if (/^(INPUT|BUTTON)$/.test(e.target.tagName)) return; const x = XR[+tr.dataset.x]; if (!e.ctrlKey && !e.metaKey) { R.forEach(q => { q.on = false; }); XR.forEach(q => { if (q !== x) q.on = false; }); } x.on = !x.on || !(e.ctrlKey || e.metaKey); redraw(); });
      d.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const a = b.dataset.a; if (a === 'all') { R.forEach(r => { if (r.state !== 'broken' && r.state !== 'embedded') r.on = true; }); XR.forEach(x => { x.on = true; }); return redraw(); }
        const X2 = XR.filter(x => x.on);
        X2.forEach(x => { x.act = a; if (a === 'save' && PR && !PR.act) PR.act = 'save';   // 로봇 셀 "저장" = Product 파일과 함께 → Product 도 저장으로
          if (a === 'saveas') x.to = x.to || xfile(x); if (a === 'copy') x.to = xfile(x).replace(/(\.[^.\/]+)$/, '_copy$1'); if (a === 'save' || a === '') x.to = ''; });
        const S2 = R.filter(r => r.on); if (!S2.length && X2.length) return redraw(); if (!S2.length) return say('저장 관리: 먼저 줄을 고르세요');
        S2.forEach(r => { r.act = a; if (a === 'copy' && r.to === r.file) r.to = r.file.replace(/(\.[^.\/]+)$/, '_copy$1'); if (a === 'save' || a === '') r.to = r.file; }); redraw(); });
      const bd = d.querySelector('#svm-dir'); if (bd) bd.onclick = async () => { await pickDir(); redraw(); };
    };
    wire();
  }
  // File > Save (조립): Product 를 저장하되, 저장 안 된 부품이 있으면 알리고 저장 관리 창을 엶. 부품을 고치는 중이면 그 부품 파일만 저장
  const saveAsm = () => {
    pull();
    // 대표 12/06: 저장은 늘 저장 관리 창으로 (폴더를 비우고 저장했더니 Product 만 나간 일이 있었음). 고치는 부품이 있으면 그것도 저장할 일로
    const pre = inCtx() ? [{ name: A.ctx.part }] : [];
    askSaveInfo(rows => {
      const need = rows.filter(r => r.kind === 'part' && (r.state === 'new' || r.state === 'modified'));
      openSaveDlg(rows, need.length ? `저장 안 된 부품이 있습니다: ${need.map(r => r.name).join(', ')}` : null, { fromSave: true, pre });
    });
  };
  // 창 없이 한꺼번에: 바뀐 부품 파일 + Product 를 저장 관리 방식(부품 따로·상대 경로 링크)으로 냄. 닫기·Save All 에서 부름
  const saveAllLinked = () => { pull(); if (!(isProd() || inCtx())) return false;
    askSaveInfo(rows => { const items = rows.filter(r => r.kind === 'prod' || r.state === 'new' || r.state === 'modified').map(r => ({ name: r.name })); saveChecked(items, rows); }); return true; };
  const saveMgmt = () => { pull(); if (!(isProd() || inCtx())) return say('Save Management : Product(조립) 문서에서 쓰는 창입니다'); askSaveInfo(r => openSaveDlg(r)); };
  SW.onState(() => {
    takeFiles(); takeExtras();
    if (saveWait && A.save && A.save.seq !== saveWait[1]) { const [fn, , t] = saveWait; saveWait = null; if (performance.now() - t < 5000) fn(A.save.rows || []); }
    if (DLG && DLG.key === 'local:desk' && DLG.redraw) { const k = JSON.stringify(A.links); if (DLG.last !== k) { DLG.last = k; DLG.redraw(); } }
    if (deskAfterOpen && performance.now() - deskAfterOpen < 8000 && A.links && (A.links.rows || []).some(r => !r.ok)) { deskAfterOpen = 0; const m = (A.links.rows || []).filter(r => !r.ok).map(r => r.source);
      autoLink(m); }
  });
  const stdSave0 = ACT.std_save, stdOpen0 = ACT.std_open;
  SW.icons({ std_save: () => (isProd() || inCtx()) ? saveAsm() : stdSave0 && stdSave0(), std_open: () => openMany() });
  SW.menus({ 'Save': () => (isProd() || inCtx()) ? saveAsm() : stdSave0 && stdSave0(), 'Open...': () => openMany(), 'Save Management...': saveMgmt, 'Desk...': () => openDesk() });
  window.swAsmFiles = { saveMgmt, desk: openDesk, save: saveAsm, saveAll: saveAllLinked, linked: () => !!(A.links && A.links.linked), open: openMany, openPicked: list => openMany(list || []), pickDir, relinkFrom, relinkOne,
    dir: () => !!DIR, product: () => (A.links && A.links.product) || '',
    /* 연결한 저장 폴더 안 상대 경로에 쓰기 (해석 프로젝트 폴더 · 12/18). 연결 전이면 폴더를 먼저 고르게 함 */
    writePath: async (path, u8) => { if (!DIR && !(await pickDir())) throw new Error('저장 폴더를 연결하지 않았습니다'); await writeToDir(path, u8); },
    /* 연결한 저장 폴더 안 파일 목록(내용은 읽지 않음, 해석 결과 GIF 용 · 12/18). [{path,name,size,mtime,get()→File}] */
    files: async (depth) => { if (!DIR) return []; const out = []; const walk = async (d, pre, lv) => { for await (const [n, h] of d.entries()) { const p = pre ? pre + '/' + n : n;
      if (h.kind === 'directory') { if (lv < (depth || 6) && !/^(\.|node_modules$)/.test(n)) await walk(h, p, lv + 1); } else out.push({ path: p, name: n, get: () => h.getFile() }); } }; await walk(DIR, '', 1); return out; },
    _savedDir: h => { SAVEDDIR = h; DIR = null; },
    grab: fn => { GRAB = typeof fn === 'function' ? fn : null; },   /* 12/25 글 명령(projcmd.js): 엔진이 내놓는 저장 파일을 저장 창 없이 받기 */
    useDir: h => { if (h && typeof h.getFileHandle === 'function') { DIR = h; dirName = h.name; rememberDir(); } },   /* 12/25: 작업 폴더를 조립 저장 폴더로(링크 부품 찾기) */   /* 시험용: 기억해 둔 저장 폴더를 바꿔 끼움 */
    register: p => { if (p && p.id) { EXTRA = EXTRA.filter(x => x.id !== p.id); EXTRA.push(p); } },
    /* 184번: 곁들이 파일(해석·로봇 셀 등)을 저장 묶음 extras 꼴로 — CAD↔CAE 넘기기(projcmd bundle)가 Product 와 함께 싣는다 */
    extraFiles: async (prod, stem) => { const out = []; for (const p of EXTRA) { let fs = []; try { fs = (await p.files(prod, stem)) || []; } catch (e) { fs = []; } fs.forEach(f => out.push({ id: p.id, file: f.file || stem + f.ext, b64: b64of(f.u8) })); } return out; }, extrasDirty: () => extraRows((A.links && A.links.product) || '').some(x => x.dirty) };

  /* ───── 8) 분해 장면 (대표 12/05): 조립 상태와 따로 저장하는 이름 붙은 배치 · 자동 분해 · 안내선 ─────
     계산은 asm.rs (sceneNew · sceneOn · sceneOff · sceneAuto · sceneSet · sceneMove · sceneReset · sceneDelete · sceneRename), 상태는 ext.asm.scene */
  const WHY = { axis: '축 구속', plane: '면 구속', fit: '끼워진 원통 축', radial: '중심에서 바깥', manual: '손으로' };
  function openExplodeDlg() {
    closeDlg(); pull();
    let selScene = (A.scene && (A.scene.active || ((A.scene.list || [])[0] || {}).name)) || '', selItem = null;
    const cur = () => ((A.scene && A.scene.list) || []).find(x => x.name === selScene);
    const body = () => { const S2 = A.scene || { list: [] }, c = cur(), on = S2.active;
      return `<fieldset><legend>장면 (${(S2.list || []).length}) — 조립 상태와 따로 저장됩니다</legend>
        <div style="max-height:96px;overflow:auto;border:1px solid #cbd5e1;background:#fff;font:13px var(--ui)">
          <div data-sc="" style="padding:3px 6px;cursor:pointer;${!on ? 'font-weight:600' : ''}">${!on ? '●' : '○'} 조립 상태 (원래 배치)</div>
          ${(S2.list || []).map(x => `<div data-sc="${esc(x.name)}" style="padding:3px 6px;cursor:pointer;${x.name === selScene ? 'background:var(--sel-bg);' : ''}${x.name === on ? 'font-weight:600' : ''}">${x.name === on ? '●' : '○'} ${esc(x.name)} <small style="color:#64748b">부품 ${x.items.length}개 · 계수 ${(+x.coef).toFixed(1)}</small></div>`).join('')}
        </div>
        <div class="seg" style="margin-top:6px"><button type="button" id="sc-new">새 장면 (자동 분해)</button><button type="button" id="sc-empty">빈 장면</button><button type="button" id="sc-ren" ${c ? '' : 'disabled'}>이름 바꾸기...</button><button type="button" id="sc-del" ${c ? '' : 'disabled'}>지우기</button></div>
      </fieldset>
      ${c ? `<fieldset><legend>${esc(c.name)}</legend>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px;font:13px var(--ui)"><span>분해 거리 계수</span><input type="range" id="sc-rng" min="0" max="4" step="0.1" value="${c.coef}" style="flex:1;min-width:120px"><input type="number" id="sc-coef" min="0" max="20" step="0.1" value="${(+c.coef).toFixed(1)}" style="width:64px;flex:none"><span style="white-space:nowrap">× 부품 크기</span></div>
        <label class="ck"><input type="checkbox" id="sc-tr" ${c.trails ? 'checked' : ''}>안내선 보이기 (일점쇄선 · 옆으로 뺀 부품은 꺾인 선)</label>
        <div style="max-height:130px;overflow:auto;margin-top:4px"><table style="width:100%;border-collapse:collapse;font:13px var(--ui)">
          <tr style="text-align:left;color:#64748b"><th>부품</th><th>빠지는 방향</th><th>근거</th><th>거리</th><th>꺾임</th></tr>
          ${c.items.map(it => `<tr data-it="${it.id}" style="border-top:1px solid #e2e8f0;cursor:pointer;${selItem === it.id ? 'background:var(--sel-bg)' : ''}"><td>⬡ ${esc(it.inst)}</td><td>${it.dir.map(v => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2)).join(', ')}</td><td>${WHY[it.why] || it.why}</td><td>${Math.hypot(...it.off).toFixed(1)}</td><td>${it.manual ? it.manual : '—'}</td></tr>`).join('') || '<tr><td colspan="5" style="color:#64748b;padding:6px">옮긴 부품이 없습니다</td></tr>'}
        </table></div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px;font:13px var(--ui)"><span>고른 부품 옮기기</span><select id="sc-ax" style="width:96px;flex:none"><option value="along">빠지는 축</option><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select><input type="number" id="sc-d" value="20" step="5" style="width:72px;flex:none"><span>mm</span><button type="button" id="sc-mv" style="white-space:nowrap">옮기기</button><button type="button" id="sc-rs" style="white-space:nowrap">손으로 옮긴 것 지우기</button></div>
        <div class="seg" style="margin-top:6px"><button type="button" id="sc-auto">자동 분해 다시</button><button type="button" id="sc-manip">끌어서 옮기기 (Manipulation)...</button></div>
      </fieldset>` : ''}
      <p style="font:12px var(--ui);color:#64748b;margin:6px 2px 0">장면을 켜도 조립 배치와 구속은 바뀌지 않습니다. 장면을 켠 채 Manipulation 으로 부품을 끌면 옮긴 차례(먼저 축 방향, 다음 옆 방향)가 장면에 적히고 안내선이 그대로 꺾입니다. 장면은 Product 파일에 함께 저장됩니다.</p>`; };
    const d = frame('분해 장면 (Explode Scenes)', 'local:scenes', body(), [['조립 상태로', () => asm('sceneOff'), 'cancel'], ['Close', closeDlg, 'ok']]);
    d.querySelector('.dt button').onclick = closeDlg;
    const q = i => d.querySelector(i);
    const wire = () => {
      d.querySelectorAll('[data-sc]').forEach(r => r.onclick = () => { const n = r.dataset.sc; if (!n) return asm('sceneOff'); selScene = n; selItem = null; asm('sceneOn', { name: n }); });
      d.querySelectorAll('[data-it]').forEach(r => r.onclick = () => { selItem = +r.dataset.it; redraw(); });
      q('#sc-new').onclick = () => { selScene = '__new'; asm('sceneNew', { auto: true, coef: 1.2 }); };
      q('#sc-empty').onclick = () => { selScene = '__new'; asm('sceneNew', { auto: false }); };
      q('#sc-ren').onclick = () => { const c = cur(); if (!c) return; const row = d.querySelector(`[data-sc="${CSS.escape(c.name)}"]`); if (!row) return;
        row.innerHTML = `<input type="text" value="${esc(c.name)}" style="width:70%">`; const i = row.querySelector('input'); row.onclick = null; i.focus(); i.select();
        const done = ok => { const to = i.value.trim(); if (ok && to && to !== c.name) { asm('sceneRename', { name: c.name, to }); selScene = to; } else redraw(); };
        i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } }; i.onblur = () => done(true); };
      q('#sc-del').onclick = () => { const c = cur(); if (c) { asm('sceneDelete', { name: c.name }); selScene = ''; } };
      const c = cur(); if (!c) return;
      const setCoef = v => asm('sceneSet', { name: c.name, coef: Math.max(0, parseFloat(v) || 0), on: true });
      q('#sc-rng').oninput = e => { q('#sc-coef').value = (+e.target.value).toFixed(1); holdDraw = performance.now(); setCoef(e.target.value); };
      q('#sc-coef').onchange = e => setCoef(e.target.value);
      q('#sc-tr').onchange = e => asm('sceneSet', { name: c.name, trails: e.target.checked });
      q('#sc-auto').onclick = () => asm('sceneAuto', { name: c.name, on: true });
      q('#sc-manip').onclick = () => { if ((A.scene || {}).active !== c.name) asm('sceneOn', { name: c.name }); closeDlg(); RUN.asm_manipulation(); };
      const need = () => { if (selItem == null) { const s0 = (SW.selection ? SW.selection() : []).map(m => nodeOf(m.id) || m).find(m => m && m.k === 'inst'); if (s0) selItem = s0.comp != null ? s0.comp : s0.id; } if (selItem == null) say('분해 장면: 표에서 부품 줄을 먼저 고르세요'); return selItem != null; };
      q('#sc-mv').onclick = () => { if (!need()) return; const ax = q('#sc-ax').value, v = parseFloat(q('#sc-d').value) || 0; if (!v) return;
        asm('sceneMove', Object.assign({ name: c.name, id: selItem }, ax === 'along' ? { along: v } : { d: [ax === 'x' ? v : 0, ax === 'y' ? v : 0, ax === 'z' ? v : 0] })); };
      q('#sc-rs').onclick = () => { if (need()) asm('sceneReset', { name: c.name, id: selItem }); };
    };
    let holdDraw = 0;
    const redraw = () => { const ax = q('#sc-ax') && q('#sc-ax').value, dv = q('#sc-d') && q('#sc-d').value; d.querySelector('.db').innerHTML = body(); if (ax && q('#sc-ax')) { q('#sc-ax').value = ax; q('#sc-d').value = dv; } wire(); };
    wire();
    DLG.redraw = () => { if (selScene === '__new' || !cur()) selScene = (A.scene && (A.scene.active || ((A.scene.list || [])[0] || {}).name)) || ''; if (performance.now() - holdDraw < 400) return; redraw(); };
  }
  // 고정(Fix)된 부품을 끌려 하면 상태줄만으로는 놓치기 쉬워 알림 창으로도 알림 (대표 12/06 "파트를 찍고 끌었는데 로봇이 움직인다" — Part1 에 Fix 가 걸려 있었음)
  let fixMsg = '';
  SW.onState(() => { const m = String((N && N.msg) || ''); if (m === fixMsg) return; fixMsg = m;
    if (/고정\(Fix\)된 부품/.test(m) && window.notice) window.notice('고정된 부품', m + ' — 옮기려면 트리 Constraints 의 Fix 를 지우거나 다른 부품을 고르세요'); });
  // 되돌리기(Ctrl+Z·Undo): 조립에서 되돌리면 트리에서 부품이 빠질 때는 먼저 묻는다 (대표 12/06 "부품이 없어질 때는 지울까 물어보고"). 판단은 asm.rs undoAsk
  let undoSeq = 0;
  const undoAsm = () => { pull(); if (isProd() && !inCtx()) { asm('undoAsk'); return true; } return false; };
  const stdUndo0 = ACT.std_undo;
  SW.icons({ std_undo: () => undoAsm() || (stdUndo0 ? stdUndo0() : cmd('Undo')) });
  SW.menus({ 'Undo': () => undoAsm() || cmd('Undo') });
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || String(e.key).toLowerCase() !== 'z') return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable)) return;
    pull(); if (!isProd() || inCtx() || (DLG && DLG.key === 'local:undoask')) return;
    e.preventDefault(); e.stopImmediatePropagation(); undoAsm();
  }, true);
  SW.onState(() => { const U = A.undoAsk; if (!U || U.seq === undoSeq) return; undoSeq = U.seq;
    closeDlg(); const no = () => { closeDlg(); asm('undoNo'); say('되돌리지 않았습니다'); };
    const d = frame('되돌리기 확인', 'local:undoask', `<div style="font:13px var(--ui);background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:8px 10px;border-radius:3px;max-width:420px">⚠ 되돌리면 다음 부품이 트리에서 빠집니다.<br><b>${(U.gone || []).map(esc).join(', ')}</b><br>되돌릴까요?</div>`,
      [['되돌리기', () => { closeDlg(); asm('undoGo'); }, 'ok'], ['취소', no, 'cancel']]);
    d.querySelector('.dt button').onclick = no; });
  SW.onState(() => { if (DLG && DLG.key === 'local:scenes' && DLG.redraw) { const k = JSON.stringify(A.scene ? [A.scene.active, A.scene.list] : 0); if (DLG.lastS !== k) { DLG.lastS = k; DLG.redraw(); } } });

  /* ───── 9) 부품 줄 지우기 전에 묻기 (대표 12/05): Delete 키·오른쪽 메뉴 Delete 가 바로 지우지 않고, 저장 안 된 부품이면 저장할지 먼저 물음 ───── */
  function askDelete(id, opt) {
    pull(); opt = opt || {};
    const find = () => { let r = null; const w = n => { if (r) return; if ((n.k === 'inst' || n.k === 'grp') && (n.comp === id || n.id === id)) r = n; else (n.c || []).forEach(w); }; if (A.tree) w(A.tree); return r; };
    const n = find(), label = opt.label || (n && n.label) || '고른 부품';
    const doDel = () => { closeDlg(); if (opt.onDelete) opt.onDelete(); else cmd('DeleteFeature', id); };
    const srcs = []; if (n) { const w = m => { if (m.k === 'inst' && m.src && !srcs.includes(m.src)) srcs.push(m.src); (m.c || []).forEach(w); }; w(n); }
    askSaveInfo(rows => {
      // 지우면 작업을 잃는 부품: 저장 안 됐거나 고친 뒤 저장 안 한 것. 같은 부품을 다른 줄이 아직 쓰면 잃지 않음
      const inside = src => { let k = 0; const w = m => { if (m.k === 'inst' && m.src === src) k++; (m.c || []).forEach(w); }; if (n) w(n); return k; };
      const lose = rows.filter(r => r.kind === 'part' && srcs.includes(r.name) && (r.state === 'new' || r.state === 'modified') && r.n <= inside(r.name));
      closeDlg();
      const one = lose.length === 1 ? lose[0] : null;
      const body = lose.length
        ? `<div style="font:13px var(--ui);background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:6px 8px;margin-bottom:6px;border-radius:3px">⚠ 저장 안 된 부품이 있습니다: ${lose.map(r => esc(r.name) + ' (' + (ST[r.state] || [r.state])[0] + ')').join(', ')}</div>
           <p style="font:13px var(--ui);margin:4px 2px">${esc(label)} 을(를) 지우면 이 부품의 작업도 함께 사라집니다. 저장한 뒤 지울까요?</p>
           ${one ? `<div style="display:flex;gap:6px;align-items:center;font:13px var(--ui);margin-top:6px"><span style="white-space:nowrap">다른 이름</span><input type="text" id="dl-to" value="${esc(one.file.replace(/(\.[^.\/]+)$/, '_2$1'))}" style="flex:1"></div>` : ''}`
        : `<p style="font:13px var(--ui);margin:4px 2px">${esc(label)} 을(를) 조립에서 지울까요?${srcs.length ? ' (부품은 저장되어 있거나 다른 줄에서 쓰고 있어 잃는 작업은 없습니다)' : ''}</p>`;
      const save = as => { const items = lose.map(r => (as && one) ? { name: r.name, file: (d.querySelector('#dl-to').value.trim() || r.file) } : { name: r.name }); saveChecked(items, rows, () => setTimeout(doDel, 150)); };
      const btns = lose.length
        ? [...(one ? [['다른 이름으로 저장 후 지우기', () => save(true)]] : []), ['지금 이름으로 저장 후 지우기', () => save(false), 'ok'], ['저장하지 않고 지우기', doDel], ['취소', closeDlg, 'cancel']]
        : [['지우기', doDel, 'ok'], ['취소', closeDlg, 'cancel']];
      const d = frame('지우기 (Delete)', 'local:delask', body, btns);
      d.querySelector('.dt button').onclick = closeDlg;
    });
  }
  window.swAsmFiles.askDelete = askDelete;

  /* ───── 10) 저장 전에 같은 이름 파일 확인 (대표 12/05 22:45): 같은 이름이 있으면 추천 이름 · 직접 입력 · 덮어쓰기를 묻고 저장 ─────
     확인할 수 있는 곳: 연결한 저장 폴더 안의 파일, 이번에 다른 문서가 이미 쓴 파일 이름, 한 번에 저장하는 문서끼리.
     (폴더를 연결하지 않으면 브라우저가 내려받기 폴더를 보여 주지 않아 거기 있는 파일은 알 수 없다)
     이미 저장한 문서를 자기 파일에 다시 저장하는 것은 보통의 저장이므로 묻지 않는다 */
  const lc = p => String(p || '').replace(/\\/g, '/').toLowerCase();
  const inDir = async path => { if (!DIR) return false; try { const segs = path.split('/').filter(Boolean); let d = DIR; for (const sg of segs.slice(0, -1)) d = await d.getDirectoryHandle(sg); await d.getFileHandle(segs[segs.length - 1]); return true; } catch (e) { return false; } };
  async function saveChecked(items, rows, after, fail) {
    if (!rows) return askSaveInfo(r => saveChecked(items, r, after, fail));
    // 폴더를 고르지 않았으면 저장하지 않고 저장 관리 창으로 (대표 12/06 "반드시 폴더를 지정하고 저장")
    if (!DIR && canDir()) { say('저장 폴더를 먼저 고르세요 — 저장 관리 창 맨 위 "폴더 연결..."'); return openSaveDlg(rows, '저장 폴더를 고른 뒤 OK 를 누르세요', { pre: items, after, fail }); }
    // Product 를 저장할 때 폴더에 없는 부품 파일(지웠거나 새 폴더)은 함께 저장
    if (DIR && items.some(it => (rows.find(x => x.name === it.name) || {}).kind === 'prod')) { items = items.slice();
      for (const r of rows) if (r.kind === 'part' && r.file && r.state !== 'broken' && r.state !== 'embedded' && !items.some(it => it.name === r.name) && !(await inDir(r.file))) items.push({ name: r.name }); }
    // 폴더를 연결하지 않은 내려받기 방식: 브라우저가 여러 파일 내려받기를 막아 부품이 빠지므로 파일 하나만 나가게 함 (Product 가 있으면 부품을 그 안에 담음)
    const single = !DIR, prodIn = items.some(it => (rows.find(x => x.name === it.name) || {}).kind === 'prod');
    if (single && prodIn) items = items.filter(it => it.file || it.copy || (rows.find(x => x.name === it.name) || {}).kind !== 'part');
    const known = (A.save && A.save.known) || [], ext = k => k === 'prod' ? '.Product_SW' : '.Part_SW';
    const plan = items.map(it => { const r = rows.find(x => x.name === it.name) || { name: it.name, file: it.name + '.Part_SW', kind: 'part', state: 'new' };
      let to = (it.file || r.file || '').trim() || r.file; if (!lc(to).endsWith(lc(ext(r.kind)))) to += ext(r.kind);
      return { it, r, to, own: !it.copy && r.state !== 'new' && lc(to) === lc(r.file) }; });
    const taken = async (to, self, upto) => (known.some(k => k.name !== self.r.name && lc(k.file) === lc(to)) && '다른 문서(' + known.find(k => k.name !== self.r.name && lc(k.file) === lc(to)).name + ')의 파일')
      || (plan.slice(0, upto).some(q => q !== self && lc(q.to) === lc(to)) && '함께 저장하는 다른 문서와 같은 이름')
      || (!self.own && await inDir(to) && '저장 폴더에 이미 있는 파일') || '';
    const clash = []; for (let i = 0; i < plan.length; i++) { const q = plan[i]; q.why = q.own ? '' : await taken(q.to, q, plan.length); if (q.why) clash.push(q); }
    const go = async () => {
      // 폴더 연결 없이 파일 하나로 나갈 때: 처음이면 저장 위치를 먼저 고르게 함(고르지 않으면 저장 자체를 그만둠). 고른 파일은 기억해 다음부터 덮어씀
      if (single && canFile()) { const one = prodIn ? plan.find(q => q.r.kind === 'prod') : (plan.length === 1 ? plan[0] : null);
        if (one && !HAND.get(one.to)) { const base = one.to.split('/').pop(), ex = (base.match(/\.[^.]+$/) || ['.Product_SW'])[0];
          try { HAND.set(one.to, await (window.SW && SW.savePicker ? SW.savePicker(base) : window.showSaveFilePicker({ suggestedName: base }))); }
          catch (e) { if (e && e.name === 'AbortError') { if (fail) fail(); return say('저장을 취소했습니다 (저장 위치를 고르지 않음)'); } } } }
      // 곁들이 파일(로봇 셀 등): Product 가 저장될 때 함께
      const extras = [], gave = []; const pq = plan.find(q => q.r.kind === 'prod');
      if (pq) { const stem = pq.to.split('/').pop().replace(/\.[^.]+$/, '');
        for (const p of EXTRA) { let fs = []; try { fs = (await p.files(pq.r.name, stem)) || []; } catch (e) { fs = []; } fs.forEach(f => extras.push({ id: p.id, file: f.file || stem + f.ext, b64: b64of(f.u8) })); if (fs.length) gave.push(p); } }
      setTimeout(() => gave.forEach(p => { try { p.saved(pq.r.name); } catch (e) {} }), 0);
      say('저장하는 중…'); asm('saveDocs', { single, pack: (single && prodIn) || undefined, extras: extras.length ? extras : undefined, items: plan.map(q => Object.assign({}, q.it, (q.it.file || lc(q.to) !== lc(q.r.file)) ? { file: q.to } : {})) }); if (after) after(); };
    if (!clash.length) return go();
    for (const q of clash) { const m = q.to.match(/^(.*?)(?:_(\d+))?(\.[^.\/]+)$/) || [0, q.to, '', '']; let k = +(m[2] || 1) + 1, c;
      for (; k < 500; k++) { c = `${m[1]}_${k}${m[3]}`; if (!clash.some(x => x !== q && lc(x.sug) === lc(c)) && !(await taken(c, { r: q.r, own: false }, plan.length))) break; }
      q.sug = c; q.pick = 'sug'; q.man = c; }
    closeDlg();
    const body = () => `<div style="font:13px var(--ui);background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:6px 8px;margin-bottom:6px;border-radius:3px">⚠ 같은 이름의 파일이 있습니다. 문서마다 어떻게 할지 고르세요.</div>
      ${clash.map((q, i) => `<fieldset data-c="${i}"><legend>${q.r.kind === 'prod' ? '⬢' : '⬡'} ${esc(q.r.name)} → ${esc(q.to)} <small style="color:#b45309">(${q.why})</small></legend>
        <label class="ck"><input type="radio" name="cl${i}" value="sug" ${q.pick === 'sug' ? 'checked' : ''}>추천 이름으로 저장: <b>${esc(q.sug)}</b></label>
        <label class="ck" style="display:flex;gap:6px;align-items:center"><input type="radio" name="cl${i}" value="man" ${q.pick === 'man' ? 'checked' : ''}><span style="white-space:nowrap">직접 입력</span><input type="text" data-man="${i}" value="${esc(q.man)}" style="flex:1"></label>
        <label class="ck"><input type="radio" name="cl${i}" value="over" ${q.pick === 'over' ? 'checked' : ''}>덮어쓰기 (있던 파일의 내용은 사라집니다)</label>
        <div data-err="${i}" style="font:12px var(--ui);color:#b91c1c"></div></fieldset>`).join('')}
      ${DIR ? '' : '<p style="font:12px var(--ui);color:#64748b;margin:6px 2px 0">저장 폴더를 연결하지 않아 내려받기 폴더에 있는 파일은 확인하지 못합니다. 거기에 같은 이름이 있으면 브라우저가 "이름 (1)"로 바꿔 받으니, 폴더를 연결해 두시는 편이 안전합니다.</p>'}`;
    const ok = async () => { let bad = false;
      for (let i = 0; i < clash.length; i++) { const q = clash[i], f = d.querySelector(`fieldset[data-c="${i}"]`), err = f.querySelector('[data-err]'); err.textContent = '';
        q.pick = (f.querySelector('input[type=radio]:checked') || {}).value || 'sug'; q.man = f.querySelector('[data-man]').value.trim();
        if (q.pick === 'over') { q.fin = q.to; continue; }
        let to = q.pick === 'man' ? q.man.replace(/\\/g, '/') : q.sug; if (!to) { err.textContent = '이름을 넣어 주세요'; bad = true; continue; }
        if (!lc(to).endsWith(lc(ext(q.r.kind)))) to += ext(q.r.kind);
        const w = lc(to) === lc(q.to) ? q.why : (clash.some((x, j) => j < i && lc(x.fin) === lc(to)) && '위 문서와 같은 이름') || await taken(to, { r: q.r, own: false }, plan.length);
        if (w) { err.textContent = `${to} 도 이미 있습니다 (${w}) — 다른 이름을 넣거나 덮어쓰기를 고르세요`; bad = true; continue; }
        q.fin = to; }
      if (bad) return; clash.forEach(q => { q.to = q.fin; }); closeDlg(); go(); };
    const d = frame('같은 이름의 파일 (Save)', 'local:clash', body(), [['저장', ok, 'ok'], ['취소', () => { closeDlg(); if (fail) fail(); say('저장을 취소했습니다'); }, 'cancel']]);
    d.querySelector('.dt button').onclick = () => { closeDlg(); if (fail) fail(); };
    d.querySelectorAll('[data-man]').forEach(i => { i.onfocus = () => { d.querySelector(`input[name="cl${i.dataset.man}"][value="man"]`).checked = true; }; i.onkeydown = e => e.stopPropagation(); });
  }
  window.swAsmFiles.saveChecked = saveChecked;
  /* 고른 것만(없으면 보이는 것만) STEP·STL 등으로 저장 (대표 12/06 00:17 "트리에서 고르고 저장하면 그 부품만", 00:19 "다른 파트를 가리고 저장하면 보이는 것만").
     자체 포맷(.Product_SW)은 전체 그대로. 공용 Save As 가 Product 에서 STEP·STL 을 고르면 swAsmFiles.exportSel(ext) 를 먼저 부름 → true 면 여기서 처리함 */
  // 트리 복사·붙여넣기 (대표 12/06): 부품·묶음 줄 Ctrl+C → Component·Product 줄 Ctrl+V = 같은 원본의 새 인스턴스를 그 아래에
  let CLIP = [], CLIPDOC = '';
  const docKey = () => String((A.tree && (A.tree.label || A.tree.id)) || '');
  const clipOk = () => CLIP.length > 0 && CLIPDOC === docKey();
  function copyComps(id) { pull(); const s = selComps(); CLIP = (id != null && !s.some(x => +x === +id)) ? [+id] : s.map(Number); CLIPDOC = docKey();
    if (CLIP.length) say(`복사: ${CLIP.length}개 — 넣을 Component(또는 Product) 줄을 고르고 Ctrl+V`); return CLIP.length > 0; }
  function pasteTo(into) { if (!clipOk()) return false; asm('pasteComps', { ids: CLIP, into: +into || 0 }); return true; }
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return; const k = String(e.key).toLowerCase(); if (k !== 'c' && k !== 'v') return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable) || (e.target && e.target.closest && e.target.closest('#swcmdlog,.sw-selectable'))) return;   // 커맨드 터미널 글 복사는 aicmd 가
    pull(); if (!isProd() || inCtx() || DLG || A.cmd) return;
    if (k === 'c') { if (!selComps().length) return; e.preventDefault(); e.stopImmediatePropagation(); copyComps(); }
    else { if (!clipOk()) return; e.preventDefault(); e.stopImmediatePropagation(); pasteTo(A.sel ? A.sel.id : 0); }
  }, true);
  const selComps = () => { pull(); const ok = i => (A.comps || []).some(c => +c[0] === +i);
    const ids = (A.selIds || []).filter(ok); if (ids.length) return ids; return A.sel && ok(A.sel.id) ? [A.sel.id] : []; };
  function exportSel(ext, ids) {
    pull(); if (!isProd() || inCtx()) return false; ext = String(ext || 'stp').replace(/^\./, '').toLowerCase(); if (!/^(stp|step|stpz|stl|3mf)$/.test(ext)) return false;
    ids = ids || selComps(); const label = id => { const c = (A.comps || []).find(c => +c[0] === +id); return c ? c[1] : String(id); };
    if (!ids.length) { asm('exportSel', { ext }); return true; }
    closeDlg();
    const d = frame('고른 것만 저장', 'local:exportsel', `<div style="font:13px var(--ui);margin-bottom:6px">${esc(ids.map(label).join(', '))} 만 ${ext.toUpperCase()} 로 저장합니다 (하위 조립이면 그 안의 부품 모두).</div>
      <fieldset><legend>위치</legend><label class="ck"><input type="radio" name="xsown" value="0" checked>조립 좌표 그대로</label><label class="ck"><input type="radio" name="xsown" value="1">자기 좌표 (고른 것의 자리를 원점으로)</label></fieldset>
      <p style="font:12px var(--ui);color:#64748b;margin:6px 2px 0">아무것도 고르지 않고 저장하면 지금 보이는 부품만 저장됩니다. 자체 파일(.Product_SW)은 늘 전체를 저장합니다.</p>`,
      [['저장', () => { const own = (d.querySelector('input[name=xsown]:checked') || {}).value === '1'; closeDlg(); asm('exportSel', { ext, ids, own }); }, 'ok'], ['취소', closeDlg, 'cancel']]);
    d.querySelector('.dt button').onclick = closeDlg; return true;
  }
  window.swAsmFiles.exportSel = exportSel;
  // 창 없이 한 번에: 바뀐 부품 + Product(+ 로봇 셀)를 저장하고, 파일이 다 나간 뒤 true (취소·실패면 false). 닫기 전 저장에서 공용 화면이 부름
  window.swAsmFiles.saveQuiet = () => new Promise(res => { pull(); if (!(isProd() || inCtx())) return res(false);
    let done = false; const fin = v => { if (!done) { done = true; res(v); } }; setTimeout(() => fin(false), 120000);
    askSaveInfo(rows => { const items = rows.filter(r => r.kind === 'prod' || r.state === 'new' || r.state === 'modified').map(r => ({ name: r.name }));
      saveChecked(items, rows, () => { const t0 = performance.now(); const w = () => { if (performance.now() - t0 > 400 && !filesBusy && (!A.files || A.files.seq === filesSeq)) return fin(true); if (performance.now() - t0 > 60000) return fin(false); setTimeout(w, 100); }; w(); }, () => fin(false)); }); });

  /* ───── 11) 로봇·기계에 어셈블리 구속 (대표 12/05 23:32 "로봇이랑 어셈블리 구속이 하나도 안 들어간다 — xy·yz·zx plane 에 맞추어") ─────
     로봇은 robot.js 가 겹쳐 그리는 것이라 엔진에 형상이 없음 → 로봇마다 감춘 "자리" 부품(평면 3장)을 Product 에 두고 구속은 그 평면에 건다 (asm.rs carrier*·seat*).
     자리 만들기·자세 맞추기는 robot.js 가 함(op carrier·carrierPose·carrierDel, 상태 ext.asm.carriers). 여기서는 평면 고르기만:
     robot.js 가 로봇의 평면 줄을 누르면 SW.select('seat:<로봇>:<xy|yz|zx>') 를 부름 → 구속 도구의 면 고르기로 넘김. 창구 swAsmSeat */
  const seatPick = (name, plane) => { pull(); if (!isProd()) return false;
    // 로봇 몸체·로봇 줄처럼 평면 없이 고른 것: 고정(Fix)은 그대로 받고, 그 밖의 구속은 어느 평면인지 골라야 함
    if (!plane && A.cmd && A.cmd.name !== 'Fix') { say(`${A.cmd.name}: ${name} 의 xy plane · yz plane · zx plane 가운데 맞출 평면 줄을 고르세요`); return false; }
    asm('seatPick', { name, plane: plane || 'xy' }); return true; };
  { const sel0 = SW.select; SW.select = function (n, add) { const m = typeof n === 'string' && n.match(/^seat:(.+?)(?::(xy|yz|zx))?$/); if (m) return seatPick(m[1], m[2]); return sel0 ? sel0.apply(this, arguments) : undefined; }; }
  let pendT = 0; SW.onState(() => { if (A.cmd && A.cmd.go && performance.now() - pendT > 250) { pendT = performance.now(); asm('seatPendGo'); } });   // 로봇 평면을 먼저 고른 경우: 상대 면이 골라지면 로봇 평면을 두 번째로 넘김
  window.swAsmSeat = { active: () => { pull(); return !!(A.cmd && isProd()); }, pick: seatPick, list: () => { pull(); return (A.carriers || []).map(x => Object.assign({}, x)); }, rename: (from, to) => asm('seatRename', { from, to }) };
  window.swAsmScenes = { open: () => openExplodeDlg(), old: () => openExplodeOld() };
})();
