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
    asm_new_component: svg(pale(7, 10, 30) + star(37, 12)),
    asm_new_product: svg(pale(4, 16, 22) + steel(20, 20, 22) + star(37, 12)),
    asm_multi_inst: svg(steel(2, 22, 18) + steel(15, 15, 18) + steel(28, 8, 18)),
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
    asm_new_component: needProd('New Component', () => cmd('AsmNewGroup', false)),
    asm_new_product: needProd('New Product', () => cmd('AsmNewGroup', true)),
    asm_new_part: needProd('New Part', () => cmd('AsmNewPart')),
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
  };
  const TIPS = {
    asm_new_component: 'New Component (부품을 담는 묶음)', asm_new_product: 'New Product (하위 조립)', asm_new_part: 'New Part (새 부품을 만들어 Product 에 넣기)',
    asm_component: 'Existing Component (파일에서 부품 넣기)', asm_multi_inst: 'Define Multi Instantiation (고른 부품을 여러 개로)',
    asm_manipulation: 'Manipulation (부품을 끌어 옮기기·돌리기)', asm_coincidence: 'Coincidence Constraint (평면 면 2개를 같은 평면으로, 원통 면 2개는 축 맞춤)',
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
    const direct = { 'Coincidence...': RUN.asm_coincidence, 'Contact...': RUN.asm_contact, 'Offset...': RUN.asm_offset, 'Existing Component...': RUN.asm_component,
      'Define Multi-Instantiation...': RUN.asm_multi_inst, 'Fast Multi-Instantiation': RUN.asm_multi_inst, 'Manipulation...': RUN.asm_manipulation,
      'Angle...': RUN.asm_angle, 'Fix Together...': RUN.asm_fix_together, 'Quick Constraint': RUN.asm_quick, 'Snap': RUN.asm_snap };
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
  const moveMenu = id => [{ label: 'Product 바로 아래', fn: () => cmd('AsmMoveToGroup', { comp: id, group: 0 }) }, ...(A.groups || []).filter(g => g[0] !== id).map(g => ({ label: g[1], fn: () => cmd('AsmMoveToGroup', { comp: id, group: g[0] }) }))];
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
    if (!(P && typeof P.boolean === 'function')) return popMenu([{ label: 'Boolean Operations', dis: true }], x, y);
    if (mine(a) && mine(b)) {                       // 같은 부품의 바디 둘 — 공용 트리와 같은 메뉴
      const run = (op, main, sub) => { cmd('ApplyBoolean', { op, target: main.bid, tool: sub.bid, snap: null }); done(); };
      const pair = op => [{ label: `메인: ${a.label}  ←  ${b.label}`, fn: () => run(op, a, b) }, { label: `메인: ${b.label}  ←  ${a.label}`, fn: () => run(op, b, a) }];
      return popMenu([{ label: 'Boolean Operations...', fn: () => { P.boolean(null, b.bid, a.bid); done(); } }, { sep: true }].concat(BOOL.map(op => ({ label: op, children: pair(op) }))), x, y);
    }
    if (!mine(a) && !mine(b)) return popMenu([{ label: 'Boolean : 한쪽은 지금 고치는 부품의 바디여야 합니다', dis: true }], x, y);
    const main = mine(a) ? a : b, sub = mine(a) ? b : a;   // 메인 = 지금 고치는 부품의 바디, 서브 = 다른 부품에서 당겨 올 바디
    return popMenu([{ label: `Boolean Operations... (메인: ${main.label}  ←  ${sub.whole ? sub.label : (partOf(sub.inst) || '다른 부품') + ' / ' + sub.label})`, fn: () => { P.boolean(null, ext(sub), main.bid); done(); } }, { sep: true }]
      .concat(BOOL.map(op => ({ label: op, fn: () => { P.boolean(op, ext(sub), main.bid); done(); } }))), x, y);
  };
  // 오른쪽 단추 메뉴: CATIA V5 의 뼈대와 순서(36번 자료)를 따른다 (대표 11/30). 아직 없는 것은 회색으로 자리만 둔다
  //   Center graph · Reframe On · Hide/Show · Properties · Open Sub-Tree · Selection Sets… | Cut · Copy · Paste · Paste Special… · Delete | "X object ▸" · (종류별)
  const off = (label, shortcut) => ({ label, dis: true, shortcut });
  const skel = (n, e, o) => {                       // o = { hide: fn, del: fn, work: fn, object: [줄들], more: [줄들] }
    const row = e.currentTarget;
    return [{ label: 'Center graph', fn: () => row && row.scrollIntoView && row.scrollIntoView({ block: 'center' }) }, { label: 'Reframe On', key: 'R', fn: () => cmd('FitAll') },
      o.hide ? { label: 'Hide/Show', key: 'H', fn: o.hide } : off('Hide/Show'), off('Properties', 'Alt+Enter'), off('Open Sub-Tree'), off('Selection Sets...'),
      ...(o.work ? [{ label: 'Define In Work Object', key: 'W', fn: o.work }] : []), { sep: true },
      off('Cut', 'Ctrl+X'), off('Copy', 'Ctrl+C'), off('Paste', 'Ctrl+V'), off('Paste Special...'), o.del ? { label: 'Delete', key: 'D', shortcut: 'Del', fn: o.del } : off('Delete', 'Del'), { sep: true },
      { label: n.label + ' object', children: o.object && o.object.length ? o.object : [off('Definition...')] }, ...(o.more || [])];
  };
  const compMenu = () => ({ label: 'Components', children: [...newItems(), mi('Existing Component...', 'asm_component', RUN.asm_component), ...fromDocs(), off('Existing Component With Positioning...'), off('Replace Component...'),
    off('Graph Tree Reordering'), off('Generate Numbering'), off('Product Init'), off('Unload Components'), off('Load Components'), off('Manage Representations'),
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
  const rowMenu = (n, e) => {
    const x = e.clientX, y = e.clientY, show = o => popMenu(skel(n, e, o), x, y);
    // 조립(Product)에서 부품 둘을 고른 상태 → 부품끼리 Boolean (엔진: ApplyBoolean 의 target·tool 이 부품 번호)
    if (!inCtx() && isProd()) { const P2 = (SW.selection ? SW.selection() : []).map(m => nodeOf(m.id)).filter(q => q && q.k === 'inst');
      if (P2.length === 2 && (SW.selection() || []).length === 2 && P2.some(q => q.id === n.id)) { const [a, b] = P2, run = (op, main, sub) => boolAsk(op, main, sub);
        const pair = op => [{ label: `메인: ${a.label}  ←  ${b.label}`, fn: () => run(op, a, b) }, { label: `메인: ${b.label}  ←  ${a.label}`, fn: () => run(op, b, a) }];
        return popMenu([{ label: 'Boolean Operations', dis: true }, { sep: true }].concat(BOOL.map(op => ({ label: op, children: pair(op) })), [{ sep: true }, { label: 'Fix Together', fn: RUN.asm_fix_together }]), x, y); } }
    { const M = msel(); if (M.length === 2 && M.every(m => m.body) && M.some(m => m.id === n.id)) return pairMenu(x, y); }
    if (n.k === 'prod') return show(inCtx()
      ? { object: [{ label: 'Edit', key: 'E', fn: () => cmd('AsmBack') }, off('Open in New Window')], more: tailMenu() }
      : { object: [{ label: 'Edit', key: 'E', fn: () => cmd('SetWorkbench', 'Assembly') }, off('Open in New Window')],
          more: [compMenu(), ...tailMenu(), { sep: true }, { label: 'Update All', icon: 'asm_update', shortcut: 'Ctrl+U', fn: RUN.asm_update }, { label: 'Show All Components', fn: () => cmd('AsmSetAllVisible', true) }] });
    if (n.k === 'con') return show(inCtx() ? { object: [off('Definition...')] }
      : { del: () => cmd('AsmDeleteConstraint', n.con), object: [n.val != null ? { label: 'Definition...', key: 'E', fn: () => editCon(n) } : off('Definition...'), off('Deactivate'), { label: 'Update', shortcut: 'Ctrl+U', fn: RUN.asm_update }] });
    if (n.k === 'inst' || n.k === 'grp' || n.k === 'part') {
      const id = n.comp;
      if (inCtx()) {                               // 부품을 고치는 중: 다른 부품은 옮겨 가거나, 그 바디를 당겨 와 Boolean
        const part = n.k !== 'grp';
        return show({ hide: part && !n.act ? () => asm('hideComp', { inst: id }) : null, object: part ? [n.act ? off('Edit') : { label: 'Edit', key: 'E', fn: () => cmd('AsmActivate', id) }, { label: 'Open in New Window', key: 'N', fn: () => cmd('OpenInNewWindow', id) }] : [off('Edit')],
          more: part && !n.act ? [boolFrom(id, null, n.label), ...tailMenu()] : tailMenu() });
      }
      cmd('SelectFeature', id);
      const part = n.k !== 'grp';
      return show({ hide: () => cmd('ToggleFeatureVisibility', id), del: n.k === 'part' ? null : () => cmd('DeleteFeature', id),
        object: part ? [{ label: 'Edit', key: 'E', fn: () => cmd('AsmActivate', id) }, { label: 'Open in New Window', key: 'N', fn: () => cmd('OpenInNewWindow', id) }] : [off('Edit'), off('Open in New Window')],
        more: [compMenu(), ...tailMenu(), { sep: true },
          ...(n.k === 'inst' && !n.fixed ? [{ label: 'Fix', icon: 'asm_fix', key: 'F', fn: () => cmd('AsmStartCommand', 'Fix') }] : []),
          ...(n.k !== 'part' ? [{ label: '묶음으로 옮기기', children: moveMenu(id) }] : [])] });
    }
    if (typeof n.id === 'number') {                // 지금 고치는 부품의 피처 (공용 트리와 같은 뼈대)
      cmd('SelectFeature', n.id);
      return show({ hide: hideRow(n), work: () => cmd('DefineInWorkObject', n.id), del: () => cmd('DeleteFeature', n.id),
        object: [{ label: n.k === 'sketch' ? 'Edit' : 'Definition...', key: 'E', fn: () => cmd('EditFeature', n.id) }]
          .concat(n.k === 'body' && !n.used ? [{ sep: true }].concat(BOOL.map(op => ({ label: op + '...', fn: () => (window.PartDesign && PartDesign.boolean ? PartDesign.boolean(op, n.id) : cmd('ApplyBoolean', { op, target: 0, tool: n.id, snap: null })) }))) : []) });
    }
    const o = inCtx() && n.k === 'body' && pid(n.id);   // 다른 부품의 바디 줄
    if (o) return show({ hide: fid(n.id) ? hideRow(n) : null, object: [{ label: 'Edit', key: 'E', fn: () => cmd('AsmActivate', o[0]) }], more: [boolFrom(o[0], o[1], n.label)] });
    if (/^g:/.test(String(n.id))) return show({ hide: hideRow(n), work: n.id === 'g:PartBody' ? () => cmd('DefineInWorkObject', 0) : null, object: [off('Definition...')] });   // 지금 고치는 파트의 PartBody
    show({ hide: fid(n.id) ? hideRow(n) : null, object: [off('Definition...')] });   // 다른 부품의 기준 평면·피처 줄
  };
  const drawTree = () => {
    const boxEl = $('#tree'); boxEl.hidden = !S.treeOn; boxEl.innerHTML = '';
    const ctxMode = inCtx(), picked = SW.selection ? SW.selection() : [];
    // 지금 고치는 부품의 안쪽은 공용 트리의 자료(N.tree)를 그대로 그린다 — 불리언 아래의 바디, Boolean 메뉴, 여러 개 고르기가 단독 파트와 같아짐 (파트 검수 16판)
    const walk = (n, common) => {
      const graft = ctxMode && n.k === 'part' && n.act && N && N.tree && Array.isArray(N.tree.c), inner = common || graft;
      const li = el('li'), kids = (graft ? N.tree.c : n.c) || [], open = !S.closed[n.id], real = typeof n.id === 'number';
      // 고른 부품의 이름 줄을 선택 색으로 (3D 에서 찍어도, 트리에서 눌러도 같음 — 대표 11/30)
      const sel = (N && real && N.sel === n.id) || (!!A.sel && (n.k === 'inst' || n.k === 'grp') && (n.id === A.sel.id || n.comp === A.sel.id)), inwork = n.inwork || (ctxMode && real && N && N.inwork === n.id);
      const r = el('div', `row k-${n.k}${sel ? ' sel' : ''}${n.hid ? ' hid' : ''}${inwork ? ' inwork' : ''}${n.act ? ' act' : ''}${n.bad ? ' bad' : ''}`,
        `<span class="tw">${kids.length ? (open ? '−' : '+') : ''}</span><span class="gl">${G[n.k] || GLYPH[n.k] || ''}</span><span class="nm">${esc(n.label)}${n.fixed ? ' <small title="Fix">⚓</small>' : ''}</span>`);
      r.querySelector('.tw').onclick = e => { e.stopPropagation(); S.closed[n.id] = open; drawTree(); };
      if (picked.some(m => m.id === n.id)) r.classList.add('sel');
      r.onclick = e => { if (e.altKey || e.ctrlKey || e.metaKey) { e.preventDefault(); return toggleSel(n); } lastRow = n; lastAt = JSON.stringify(N && N.sel); if (picked.length) { setSel([]); if (!real) drawTree(); }
        if (real) cmd('SelectFeature', n.id); else say(n.label + (n.k === 'part' || (ctxMode && n.k === 'inst') ? (n.act ? ' : 지금 고치는 부품' : ' : 두 번 누르면 이 부품을 그 자리에서 활성화합니다') : '')); };
      r.ondblclick = () => {
        if (n.k === 'prod') return ctxMode ? cmd('AsmBack') : cmd('SetWorkbench', 'Assembly');
        if (n.k === 'inst' || n.k === 'part') return n.act ? say(n.label + ' : 지금 고치는 부품입니다') : cmd('AsmActivate', n.comp);
        if (n.k === 'grp') return say(n.label + ' (묶음) : 이 묶음을 고른 채 New Part·Existing Component 를 하면 안으로 들어갑니다');
        if (real) return cmd('EditFeature', n.id);
        if (n.k === 'con' && n.val != null && !ctxMode) return editCon(n);
        if (n.k === 'con') return say(n.label + (n.bad ? ' : 지금 자리에서 맞지 않는 구속입니다. Update All 을 눌러 보세요' : ''));
        const own = String(n.id).match(/^p(\d+):/); if (own) cmd('AsmActivate', +own[1]);   // 다른 부품의 피처 → 그 부품을 활성화
      };
      r.oncontextmenu = e => { e.preventDefault(); closeMenus(); rowMenu(n, e); fixIcons($('#layer')); };
      if (common && SW.rowHook) {                  // 공용 줄: 여러 개 고르기와 바디 둘 Boolean 메뉴는 공용 것을 그대로 붙임
        r.onclick = () => { lastRow = null; if (real) cmd('SelectFeature', n.id); else { say('선택됨: ' + n.label); drawTree(); } };
        // 다른 부품 줄을 먼저 그냥 누르고 이 줄을 Ctrl+누름 → 먼저 고른 줄부터 목록에 (공용 목록은 그 줄을 모름)
        r.addEventListener('click', e => { if ((e.altKey || e.ctrlKey || e.metaKey) && lastRow && SW.select && !SW.selection().length) SW.select({ id: lastRow.id, label: lastRow.label, k: lastRow.k }, true); }, true);
        SW.rowHook(r, n);
      }
      li.append(r);
      if (kids.length && open) { const ul = el('ul'); kids.forEach(c => ul.append(walk(c, inner))); li.append(ul); }
      return li;
    };
    const ul = el('ul'); ul.append(walk(A.tree)); boxEl.append(ul);
  };
  // 따로 연 부품(자기만 보임): 트리 맨 위에 그 Product 로 돌아가는 줄
  const parentRow = () => {
    if (hasTree() || A.kind !== 'part' || !A.parent) return;
    const boxEl = $('#tree'), r = el('div', 'row k-prod asmback', `<span class="tw"></span><span class="gl">${G.prod}</span><span class="nm">${esc(A.parent[1])}</span>`);
    r.title = '두 번 누르면 조립(Assembly Design)으로 돌아갑니다'; r.onclick = () => say(A.parent[1] + ' : 두 번 누르면 조립으로 돌아갑니다'); r.ondblclick = () => cmd('AsmBack');
    boxEl.prepend(r);
  };

  /* ───── 5) 창: 엔진이 연 창을 그대로 보여 주고 값은 엔진으로 돌려보낸다 ───── */
  let DLG = null, shut = ['', 0], manipAt = null;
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
        <label class="ck"><input type="checkbox" data-r>With respect to constraints</label></fieldset><p class="hint">부품을 왼쪽 단추로 끌어 옮깁니다. 고정(Fix)된 부품은 움직이지 않습니다. 빈 곳을 끌면 화면이 돕니다.</p>`,
        [['OK', () => { cmd('AsmDlgOk'); closeDlg(); }, 'ok'], cancel]);
      d.querySelectorAll('.seg button').forEach(b => b.onclick = () => asm('dlgSet', { mode: b.dataset.m }));
      // 끌 부품을 가리지 않게 뷰의 오른쪽 아래 구석에 띄운다 (검수 11판). 제목 줄을 끌어 옮긴 자리는 다음에 열 때도 그대로
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!d.isConnected) return; const v = $('#view').getBoundingClientRect();
        const at = manipAt || [v.right - d.offsetWidth - 12, v.bottom - d.offsetHeight - 12];
        d.style.left = Math.max(8, Math.min(innerWidth - d.offsetWidth - 8, at[0])) + 'px'; d.style.top = Math.max(8, Math.min(innerHeight - d.offsetHeight - 8, at[1])) + 'px'; }));
      d.querySelector('.dt').addEventListener('pointerup', () => { const r = d.getBoundingClientRect(); manipAt = [r.left, r.top]; });
      d.querySelector('[data-r]').onchange = e => asm('dlgSet', { respect: e.target.checked });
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

  /* ───── 6) 붙이기 ───── */
  const st = document.createElement('style');
  st.textContent = '.row.k-con{color:var(--tree-set)}.row.bad{color:#ff9d93}.row.act>.nm{font-weight:700;text-decoration:underline}.row .nm small{opacity:.85}' +
    '.row.asmback{opacity:.9;margin-bottom:2px}.seg{display:flex;flex-wrap:wrap;gap:4px;flex:1}.seg button{min-width:40px;min-height:30px;border:1px solid var(--field-line);background:#fff;cursor:pointer;border-radius:3px}' +
    '.seg button:hover{background:var(--hover)}.seg button.on{background:var(--sel-bg);border-color:var(--sel-line);color:var(--navy);font-weight:700}.seg .ck{margin:0 10px 0 0}.asmdlg .hint{margin:6px 0 0;color:var(--ink-2);font-size:12px}' +
    '.ib.asmon{background:var(--sel-bg);outline:1px solid var(--sel-line)}';
  document.head.append(st);

  // 도구막대: 하위 아이콘 묶음(세모)은 그대로 두고, New Part 와 Update All 을 바로 누를 수 있게 앞뒤에 더한다
  WB.asm.tb = 'asm_new_part asm_component | asm_manipulation | asm_coincidence asm_contact asm_offset asm_fix | asm_update';
  if (typeof TBNAME !== 'undefined' && TBNAME.asm && TBNAME.asm.length === 3) TBNAME.asm.push('Update');
  Object.assign(LABEL, TIPS);
  SW.icons(Object.assign({}, RUN, {                     // 아이콘 + 하위 묶음의 글자 항목
    'New Component': RUN.asm_new_component, 'New Product': RUN.asm_new_product, 'New Part': RUN.asm_new_part,
    'Define Multi-Instantiation': RUN.asm_multi_inst, 'Fix': RUN.asm_fix,
    'Angle Constraint': RUN.asm_angle, 'Fix Together': RUN.asm_fix_together, 'Quick Constraint': RUN.asm_quick, 'Snap': RUN.asm_snap,
  }));
  SW.menus({ 'Existing Component...': RUN.asm_component, 'Define Multi-Instantiation...': RUN.asm_multi_inst, 'Coincidence...': RUN.asm_coincidence, 'Contact...': RUN.asm_contact,
    'Offset...': RUN.asm_offset, 'Manipulation...': RUN.asm_manipulation });
  SW.dialogs({ asm_multi_inst: RUN.asm_multi_inst, asm_manipulation: RUN.asm_manipulation,
    asm_constraint: it => { if (it.label === 'Fix') return RUN.asm_fix(); if (/^Fix Together/.test(it.label || '')) return RUN.asm_fix_together(); const k = ['coincidence', 'contact', 'offset', 'angle'].find(x => (it.label || '').toLowerCase().startsWith(x)); k ? RUN['asm_' + k]() : say((it.label || '').replace(/\.\.\.$/, '') + ' : 준비 중입니다 (지금은 Coincidence·Contact·Offset·Angle·Fix·Fix Together)'); }, });

  const bars0 = window.bars;
  window.bars = () => {
    pull(); bars0(); fixIcons();
    const on = A.cmd ? 'asm_' + A.cmd.name.toLowerCase() : (A.dlg && A.dlg.kind === 'AsmManipulation' ? 'asm_manipulation' : null);
    if (on) document.querySelectorAll('.ib').forEach(b => b.classList.toggle('asmon', b.getAttribute('aria-label') === TIPS[on]));
  };
  const menu0 = window.menuItems;
  // Start > Part Design: Product 에서 처음 누르면 Product 안의 파트(제자리 활성화), 그 파트를 고치는 중에 한 번 더 누르면 Product 와 상관없는 새 파트(새 탭) — 대표 11/30
  const startPart = i => !i || i.sep ? i : i.wb === 'pd' ? Object.assign({}, i, { fn: () => { cmd('NewDocument'); say('Product 와 상관없는 새 Part 를 만들었습니다 (조립으로 돌아가려면 위의 Product 탭)'); } })
    : i.children ? Object.assign({}, i, { children: i.children.map(startPart) }) : i;
  window.menuItems = n => { pull(); const it = menu0(n); if (n === 'Start' && inCtx() && Array.isArray(it)) return it.map(startPart);
    return n === 'Insert' && S.wb === 'asm' && Array.isArray(it) ? asmInsert(it) : it; };
  const pop0 = window.popMenu;
  window.popMenu = function () { const r = pop0.apply(this, arguments); fixIcons($('#layer')); return r; };
  const tree0 = window.tree;
  window.tree = () => { pull(); if (hasTree()) return drawTree(); tree0(); parentRow(); };
  // Product 에서 Part Design·GSD·Sketcher 를 고르면 부품을 그 자리에서 활성화한다 (다른 부품과 트리가 그대로 보임)
  // 모두 보이기(Shift+Space 등): 엔진은 지금 문서만 살리므로, 조립이면 다른 부품 문서에서 감춘 것도 같이 살린다 (asm.rs showAll)
  const cmd0 = SW.cmd;
  SW.cmd = function (c, a) { const r = cmd0.apply(this, arguments); if ((c === 'SetAllVisible' || c === 'AsmSetAllVisible') && a === true && (inCtx() || isProd())) asm('showAll'); return r; };
  const setWB0 = window.setWB;
  window.setWB = (k, m) => { pull(); if (inCtx() && k === 'asm') return cmd('AsmBack');   // 제자리 편집 중 Assembly Design = 그 Product 로 돌아감(새 Product 를 만들지 않음)
    if (isProd() && (k === 'pd' || k === 'gsd' || k === 'sk')) return asm('enterPart', { wb: k === 'gsd' ? 'Gsd' : 'PartDesign' }); setWB0(k, m); };

  // 엔진 → 화면
  // 면을 찍는 명령의 안내는 공용 알림 창으로 (46번 추가 규칙)
  let noted = '';
  const syncNote = () => { const k = A.cmd ? A.cmd.name + '|' + A.cmd.step : ''; if (k === noted || typeof window.notice !== 'function') return; noted = k;
    k ? window.notice(A.cmd.name, (SW.state() || {}).msg || '평평한 면을 찍으세요', () => asm('cancel')) : window.notice(); };
  if (window.PartDesign && !PartDesign.extCmd) PartDesign.extCmd = 'ApplyBooleanFromPart';   // 다른 파트 바디 Boolean 의 엔진 명령 (asm.rs 가 받음)
  // Angle·Offset 구속은 만든 직후 값 창을 띄운다 (CATIA 처럼 만들 때 값을 물음)
  let seenCon = null, lastCmd = null;
  const newCon = () => { const g = A.tree && (A.tree.c || []).find(n => n.id === 'g:Constraints'), L = isProd() && !inCtx() && g ? g.c || [] : [], was = seenCon;
    seenCon = new Set(L.map(n => n.con)); const made = was && L.filter(n => !was.has(n.con));
    if (made && made.length === 1 && made[0].val != null && (lastCmd === 'Angle' || lastCmd === 'Offset')) editCon(made[0]);
    lastCmd = A.cmd ? A.cmd.name : null; };
  SW.onState(() => { pull(); syncDlg(); syncNote(); newCon(); if (afterProd && isProd()) { const [fn, t] = afterProd; afterProd = null; if (performance.now() - t < 3000) fn(); } });

  // Manipulation 창이 열려 있으면 왼쪽 끌기 = 부품 끌기 (가운데 단추·Shift·휠은 그대로 화면 이동·확대)
  const cvEl = $('#cv'), dn = cvEl.onpointerdown, mv = cvEl.onpointermove, up = cvEl.onpointerup, cc = cvEl.onpointercancel;
  const manipOn = () => isProd() && A.dlg && A.dlg.kind === 'AsmManipulation' && is3d();
  let drag = null;
  const geo = e => { const r = cvEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
  cvEl.onpointerdown = e => {
    if (!(manipOn() && e.button === 0 && !e.shiftKey)) return dn && dn(e);
    cvEl.setPointerCapture(e.pointerId); drag = [e.clientX, e.clientY]; asm('manip', Object.assign({ ph: 'down' }, geo(e)));
  };
  cvEl.onpointermove = e => {
    if (!drag) return mv && mv(e);
    const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; if (!dx && !dy) return; drag = [e.clientX, e.clientY];
    asm('manip', Object.assign({ ph: 'move', dx, dy }, geo(e)));
  };
  const end = (e, old) => { if (!drag) return old && old(e); drag = null; asm('manip', Object.assign({ ph: 'up' }, geo(e))); };
  cvEl.onpointerup = e => end(e, up); cvEl.onpointercancel = e => end(e, cc);

  // 글자판: Esc = 면 고르기 취소·창 닫기, Ctrl+U = Update All, Delete = 고른 부품 지우기
  addEventListener('keydown', e => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '');
    if (e.key === 'Escape') { if (A.cmd) { e.preventDefault(); return asm('cancel'); } if (DLG) { e.preventDefault(); if (!/^local:/.test(DLG.key)) cmd('AsmDlgCancel'); closeDlg(); } return; }
    if (typing || !isProd()) return;
    if (e.ctrlKey && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); cmd('AsmUpdate'); }
    else if (e.key === 'Delete' && A.sel) { e.preventDefault(); cmd('DeleteSelected'); }
  });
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
  pull(); window.bars();
})();
