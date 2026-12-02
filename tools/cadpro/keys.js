/* keys.js — 메뉴에 적힌 단축키를 누르면 그 메뉴 항목이 실행된다 (Starworks Craft CAD 웹 화면)
   · 단축키 표는 따로 없다. dialogs.json 의 menus 에 적힌 shortcut 이 곧 단축키라 메뉴와 어긋나지 않는다.
   · 아이콘 단축키(index.html 의 SHORT)는 index.html 이 이미 처리하므로 여기서는 건드리지 않는다.
   · exe 전용 통로를 쓰지 않는다. 브라우저에서 그대로 돈다.
   붙이는 법: lang.js 다음 줄에 keys.js 를 같은 방식으로 불러온다.
   엔진 연결: window.runMenuItem(item) 이 있으면 그것을 부른다(없으면 아래 기본 동작).
              또는 SWKeys.on('Save', item => …) 으로 명령마다 이어 붙인다.
   브라우저가 막는 키: Ctrl+N, Ctrl+W, Ctrl+F4, Ctrl+Tab 은 페이지가 받을 수 없다(브라우저 탭 동작). 웹에서는 메뉴·단추로 쓴다. */
(function () {
  'use strict';
  const HOOK = {};
  // 메뉴 이름 → 이미 있는 아이콘 동작 (브라우저·설치판 모두 runIcon 이 알아서 처리)
  const ICON = { 'New...': 'std_new', 'Open...': 'std_open', 'Save': 'std_save', 'Undo': 'std_undo', 'Redo': 'std_redo', 'Fit All In': 'view_fit_all' };
  // index.html 의 전역 상수(const·let 은 window 에 붙지 않는다)는 이름으로 바로 읽는다.
  const G = {
    CAT: () => (typeof CAT !== 'undefined' ? CAT : undefined), S: () => (typeof S !== 'undefined' ? S : undefined),
    WB: () => (typeof WB !== 'undefined' ? WB : undefined), KEYS: () => (typeof KEYS !== 'undefined' ? KEYS : undefined),
    say: () => (typeof say === 'function' ? say : undefined),
  };
  const g = n => { try { return G[n](); } catch (e) { return undefined; } };

  function combo(e) {
    let k = e.code || '';
    if (/^Key[A-Z]$/.test(k)) k = k.slice(3); else if (/^Digit\d$/.test(k)) k = k.slice(5);
    else if (k === 'Delete') k = 'Del'; else if (k === 'NumpadEnter') k = 'Enter';
    else if (/^(Control|Shift|Alt|Meta)/.test(k) || !k) return '';
    return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k;
  }
  function find(c) {
    const cat = g('CAT'), st = g('S'), wbs = g('WB'); if (!cat || !cat.menus) return null;
    const m = cat.menus, ins = (m.InsertByWb || {})[wbs && st && wbs[st.wb] ? wbs[st.wb].ins : ''] || [];
    const lists = [m.File, m.Edit, m.View, ins, m.Tools, st && st.wb === 'asm' ? m.Analyze : null, m.Window, m.Help];
    let hit = null;
    const walk = a => (a || []).some(it => !it.sep && ((!it.children && it.shortcut && String(it.shortcut).split(' / ').includes(c) && (hit = it)) || walk(it.children)));
    lists.some(walk);
    return hit;
  }
  // Space: 고른 것을 가린다 (트리에서 하나 또는 여러 개, 3D 에서 찍어 고른 것 포함). 이미 가려진 것만 골랐으면 다시 보인다.
  // 엔진에 붙어 있을 때(window.SW)만 쓴다. 묶음 줄(PartBody·Geometrical Set.1)은 그 안의 것을 모두 가린다.
  function hideSelected(msg) {
    const SWx = window.SW, N = SWx.state && SWx.state(); if (!N || !N.tree) return msg('열린 문서가 없습니다');
    const picked = (SWx.selection ? SWx.selection() : []).map(m => m.id); if (!picked.length && N.sel != null) picked.push(N.sel);
    if (!picked.length) return msg('가릴 것을 먼저 고르세요 (트리나 화면에서 고른 뒤 Space)');
    const byId = new Map(); (function walk(n) { byId.set(n.id, n); (n.c || []).forEach(walk); })(N.tree);
    const leaves = n => (typeof n.id === 'number' ? [n] : (n.c || []).flatMap(leaves));        // 묶음 줄은 안의 실제 항목으로 푼다
    const seen = new Set(), nodes = picked.flatMap(id => (byId.has(id) ? leaves(byId.get(id)) : typeof id === 'number' ? [{ id, label: '#' + id }] : []))
      .filter(n => !seen.has(n.id) && seen.add(n.id));
    if (!nodes.length) return msg('고른 것은 가릴 수 없는 줄입니다');
    const vis = nodes.filter(n => !n.hid), todo = vis.length ? vis : nodes;                      // 보이는 것이 있으면 그것만 가린다
    todo.forEach(n => SWx.cmd('ToggleFeatureVisibility', n.id));
    if (SWx.clearSelection && SWx.selection && SWx.selection().length) SWx.clearSelection();
    setTimeout(() => msg((vis.length ? '가림: ' : '다시 보임: ') + todo.slice(0, 4).map(n => n.label).join(', ') + (todo.length > 4 ? ' 외 ' + (todo.length - 4) + '개' : '') + (vis.length ? '  —  Shift+Space 로 모두 다시 보입니다' : '')), 200);   // 엔진이 보낸 글 다음에 보이게
  }
  // Shift+Space: 모두 다시 보인다. 엔진의 SetAllVisible 이 못 살린 줄(예: 기준 평면)은 트리를 보고 하나씩 다시 켠다.
  function showAll(msg) {
    const SWx = window.SW; SWx.cmd('SetAllVisible', true);
    setTimeout(() => { const N = SWx.state && SWx.state(); if (!N || !N.tree) return; const left = [];
      (function walk(n) { if (n.hid && typeof n.id === 'number') left.push(n); (n.c || []).forEach(walk); })(N.tree);
      left.forEach(n => SWx.cmd('ToggleFeatureVisibility', n.id));
      if (left.length) setTimeout(() => msg('모두 다시 보입니다 (' + left.length + '개 더 켬)'), 200); }, 120);
  }
  function run(it) {
    const base = it.label.replace(/ ✓$/, ''), msg = g('say') || (() => {}), t = window.SWLang ? window.SWLang.t(it.label) : it.label;
    const hk = HOOK[base] || HOOK[base.replace(/\.\.\.$/, '')]; if (hk) return hk(it);
    const chk = window.swPrepMenu ? window.swPrepMenu([it])[0] : it;
    if (chk && chk.dis) return msg(t.replace(/\.\.\.$/, '').replace(/ ✓$/, '') + ' : 아직 준비 중인 기능입니다');
    if (base === 'Hide/Show' && window.SW && window.SW.cmd) return hideSelected(msg);
    if (base === 'All Elements...' && window.SW && window.SW.cmd) return showAll(msg);
    if (typeof window.runMenuItem === 'function') return window.runMenuItem(it);
    if (ICON[base] && typeof window.runIcon === 'function') return window.runIcon(ICON[base]);
    const st = g('S');
    if (base === 'Specifications' && st && typeof window.tree === 'function') { st.treeOn = !st.treeOn; return window.tree(); }
    if (base === 'Hide/Show' && st) { if (!st.sel) return msg('감출 것을 먼저 고르세요'); st.hidden[st.sel] = !st.hidden[st.sel]; window.refresh && window.refresh(); return msg(st.sel + (st.hidden[st.sel] ? ' 숨김' : ' 보임')); }
    if (base === 'All Elements...' && st) { st.hidden = {}; window.refresh && window.refresh(); return msg('감춘 것을 모두 다시 보입니다'); }
    if (it.dialog && typeof window.openDlg === 'function') return window.openDlg(it.dialog);
    msg(t.replace(/\.\.\.$/, '') + (it.info ? ' : ' + it.info : ''));
  }

  // 메뉴 접근 글자: Alt+글자 = 메뉴 줄 열기 (Alt+F = 파일(F)), 메뉴가 열린 동안 글자 = 그 줄 고르기 (lang.js 가 붙인 data-key).
  // 오른쪽 단추 메뉴도 같아서, 트리에서 오른쪽 단추 → H 가 Hide/Show 이다. 트리 글쇠(index.html)보다 먼저 받도록 capture 차례에서 듣는다.
  function openMenus() { return [...document.querySelectorAll('.menu')].filter(m => m.isConnected); }
  function deepest() { const ms = openMenus(); return ms.filter(m => !m.querySelector(':scope>.mi.open>.menu')).pop() || null; }
  addEventListener('keydown', e => {
    if (e.isComposing || e.ctrlKey || e.metaKey) return;
    if (e.target && e.target.matches && e.target.matches('input,select,textarea,[contenteditable]')) return;
    const m = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(e.code || ''); if (!m) return;
    const k = m[1] || m[2];
    if (e.altKey && !e.shiftKey) {
      const ik = g('KEYS'); if (ik && ik['alt+' + k.toLowerCase()]) return;          // 아이콘 단축키가 먼저
      const b = [...document.querySelectorAll('#menubar .mbtn[data-m]')].find(x => x.dataset.key === k);
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (typeof window.closeMenus === 'function') window.closeMenus();
      b.click(); return;
    }
    if (e.altKey || e.shiftKey) return;
    const menu = deepest(); if (!menu) return;
    e.preventDefault(); e.stopPropagation();                                          // 메뉴가 열려 있으면 글자는 메뉴 몫 (트리 H·E 로 새지 않게)
    const row = [...menu.querySelectorAll(':scope>.mi')].find(r => r.dataset.key === k);
    if (row) row.click();
  }, true);

  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing) return;
    if (e.target && e.target.matches && e.target.matches('input,select,textarea,[contenteditable]')) return;
    const c = combo(e); if (!c || c === 'F3' || c === 'Escape') return;
    if (/Space$/.test(c) && e.target && e.target.closest && e.target.closest('.dlg, .menu, .skdim')) return;   // 창·메뉴 안의 Space 는 그 단추 누르기
    const ik = g('KEYS'); if (ik && ik[c.toLowerCase()]) return;                   // 아이콘 단축키는 index.html 몫
    const st0 = g('S'), one = c === 'D' && st0 && (st0.wb === 'sk' || st0.wb === 'drw');   // D = 치수(스케치 Constraint, 드래프팅 Dimensions). Ctrl+Shift+C 는 Chrome·Edge 개발자 도구가 먼저 가져가서 대신 쓴다
    if (!one && !/^(Ctrl\+|Alt\+|Shift\+|F\d|Del$|Space$)/.test(c)) return;                     // 그 밖의 글자 하나짜리 키는 트리 글쇠(H·E·P·W·R)에 양보
    const st = g('S');                                                                  // 스케치 중의 되돌리기·다시 하기·지우기는 sketch.js 몫
    if (st && st.wb === 'sk' && /^(Ctrl\+Z|Ctrl\+Y|Ctrl\+Shift\+Z|Del|Space)$/.test(c)) return;   // 스케치 안에서는 Space 로 가리지 않는다
    const it = find(c); if (!it) return;
    if (/^(Ctrl\+[CXVFA])$/.test(c) && window.swPrepMenu) { const chk = window.swPrepMenu([it])[0]; if (chk && chk.dis) return; }   // 아직 준비 중인 복사·붙여넣기·찾기는 브라우저 기본 동작(글자 복사 등)을 막지 않는다
    if (/Space$/.test(c) && e.target && e.target.tagName === 'BUTTON') e.target.blur();      // 방금 누른 아이콘이 Space 로 다시 눌리지 않게
    e.preventDefault(); e.stopPropagation();                                            // 브라우저의 저장·인쇄·찾기 창이 뜨지 않게
    run(it);
  });   // 맨 나중(버블) 차례에 듣는다. 작업대 모듈이 먼저 처리한 키(defaultPrevented)는 위에서 넘긴다

  // 메뉴를 눌렀을 때도 SWKeys.on 으로 이어 붙인 함수가 먼저 받는다 (index.html 의 메뉴는 menuCmd 를 먼저 묻는다)
  const menuCmd0 = window.menuCmd;
  window.menuCmd = function (it) {
    const base = it && typeof it.label === 'string' ? it.label.replace(/ ✓$/, '') : '', fn = HOOK[base] || HOOK[base.replace(/\.\.\.$/, '')];
    if (fn && !it.fn) { fn(it); return true; }
    if (it && it.act && !it.fn && typeof window.runIcon === 'function') { window.runIcon(it.act); return true; }   // 메뉴 자료의 act = 아이콘 이름 (그 아이콘과 같은 동작)
    return typeof menuCmd0 === 'function' ? menuCmd0.apply(this, arguments) : false;
  };
  window.SWKeys = { on(label, fn) { HOOK[label] = fn; }, hasHook(label) { const b = String(label || '').replace(/ ✓$/, ''); return !!(HOOK[b] || HOOK[b.replace(/\.\.\.$/, '')]); }, find, run, combo,
    /** 브라우저가 가져가 페이지가 받을 수 없는 키 */
    reserved: ['Ctrl+N', 'Ctrl+W', 'Ctrl+F4', 'Ctrl+Tab', 'Ctrl+T', 'Alt+F4'] };
})();
