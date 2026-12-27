/* newwin.js — 새 프로젝트를 새 창에서 열기 (V233.24, 대표님 12/15 "로봇·지그 궤적이 있는 상황에서 새 프로젝트는 새 창에")
 *
 * - Start 메뉴 맨 위 「새 창에서 새 프로젝트」, File 메뉴 New... 바로 아래 같은 항목: 누르면 곧바로 새 창(빈 Product1)을 엶.
 * - File > New... 와 표준 막대 New 아이콘: 문서가 열려 있으면 먼저 묻는 창
 *     [새 창에서 새 프로젝트] (기본, Enter) · [이 창 안에 만들기] (예전 동작: 하위 Product / 같은 Product 안 새 부품) · [취소]
 *   문서가 하나도 없으면 묻지 않고 예전처럼 이 창에 만듦.
 * - 새 창은 같은 주소(?source=newwin)를 새로 읽으므로 엔진·트리·로봇 상태가 지금 창과 완전히 따로임.
 * - 브라우저가 새 창을 막으면 안내와 함께 누를 수 있는 링크를 보여 줌.
 * index.html·bridge.js·asm.js 는 고치지 않고 전역 menuCmd·startMenu·menuItems 를 감쌈(lang.js 와 같은 방식). 맨 마지막에 읽을 것.
 */
(function () {
  'use strict';
  const LABEL = 'New Project in New Window';
  const ko = () => !(window.SWLang && window.SWLang.lang === 'en');
  const T = (k, e) => (ko() ? k : e);
  const sayIt = m => { try { if (typeof say === 'function') say(m); } catch (e) {} };

  function newUrl() {
    const u = new URL(location.href);
    u.hash = '';
    u.searchParams.delete('source');
    u.searchParams.set('source', 'newwin');
    return u.toString();
  }

  // 새 창 열기. 사용자가 누른 그 순간(같은 click 처리 안)에 불러야 팝업 차단에 안 걸림
  function openNew() {
    const url = newUrl();
    const W = Math.max(900, window.outerWidth || screen.availWidth || 1280), H = Math.max(640, window.outerHeight || screen.availHeight || 800);
    const L = Math.max(0, (window.screenX || 0) + 32), Tp = Math.max(0, (window.screenY || 0) + 32);
    let w = null;
    try { w = window.open(url, '_blank', `popup=yes,width=${W},height=${H},left=${L},top=${Tp}`); } catch (e) { w = null; }
    if (!w) { try { w = window.open(url, '_blank'); } catch (e) { w = null; } }
    if (w) {
      try { w.opener = null; } catch (e) {}
      sayIt(T('새 창에서 새 프로젝트를 열었습니다 (지금 창의 작업은 그대로)', 'Opened a new project in a new window (this window is unchanged)'));
      return true;
    }
    blocked(url);
    return false;
  }

  function blocked(url) {
    if (typeof window.notice !== 'function') return sayIt(T('브라우저가 새 창을 막았습니다', 'The browser blocked the new window'));
    window.notice(T('새 창에서 새 프로젝트', 'New Project in New Window'),
      T('브라우저가 새 창을 막았습니다. 주소창 오른쪽의 팝업 차단 표시에서 이 사이트를 "항상 허용"으로 바꾸거나, 아래 안내의 링크를 누르세요.',
        'The browser blocked the new window. Allow pop-ups for this site (icon at the right of the address bar), or use the link below.'));
    const n = document.getElementById('notice');
    if (n) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = T('새 창 열기', 'Open new window'); a.style.cssText = 'display:inline-block;margin-top:6px;font-weight:600'; n.append(a); }
  }

  const docsOpen = () => { try { return !!(window.SWDocs && window.SWDocs.dirty().length); } catch (e) { return true; } };

  // 묻는 창: here() 는 예전 동작
  function ask(here) {
    if (typeof window.win !== 'function' || typeof el !== 'function') return openNew();
    const d = window.win(T('새로 만들기', 'New'), false); d.id = 'dlg-newwin';
    const body = el('div', 'db',
      `<p style="margin:2px 0 8px">${T('새 프로젝트를 어디에 만들까요?', 'Where do you want to create it?')}</p>` +
      `<small style="color:var(--ink-2)">${T('새 창은 지금 창(로봇·지그·궤적 등)과 완전히 따로 움직입니다. 이 창 안에 만들면 지금 Product 안에 하위 Product·새 부품으로 들어갑니다.',
        'A new window is fully separate from this one (robots, jigs, paths…). Creating it here adds a sub-Product or new part inside the current Product.')}</small>`);
    const bt = el('div', 'bt'), mk = (t, c) => el('button', '', `<i style="background:var(--${c})"></i>${t}`);
    const a = mk(T('새 창에서 새 프로젝트', 'New window'), 'ok'), b = mk(T('이 창 안에 만들기', 'In this window'), 'cancel'), c = mk(T('취소', 'Cancel'), 'cancel');
    a.dataset.a = 'newwin'; b.dataset.a = 'here'; c.dataset.a = 'cancel';
    const keys = e => { if (!document.body.contains(d)) return removeEventListener('keydown', keys, true);
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); a.click(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); c.click(); } };
    const done = () => { d.remove(); removeEventListener('keydown', keys, true); };
    a.onclick = () => { done(); openNew(); };
    b.onclick = () => { done(); here(); };
    c.onclick = done;
    addEventListener('keydown', keys, true);
    bt.append(a, b, c); d.append(body, bt);
    setTimeout(() => { try { a.focus(); } catch (e) {} }, 0);
  }

  // File > New... (메뉴 글자는 menuCmd 로 감)
  const mc0 = window.menuCmd;
  if (typeof mc0 === 'function') {
    window.menuCmd = function (it) {
      const lbl = it && String(it.en || it.label || '').replace(/ ✓$/, '').trim();
      if (lbl === LABEL) { openNew(); return true; }
      if (lbl === 'New...' && docsOpen() && !window.__swNewHere) { const self = this, args = arguments; ask(() => { window.__swNewHere = true; try { mc0.apply(self, args); } finally { window.__swNewHere = false; } }); return true; }
      return mc0.apply(this, arguments);
    };
  }

  // 표준 막대 New 아이콘
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.ib[data-n="std_new"]');
    if (!b || window.__swNewHere || !docsOpen()) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    ask(() => { window.__swNewHere = true; try { b.click(); } finally { window.__swNewHere = false; } });
  }, true);

  // 메뉴에 항목 넣기
  const item = () => ({ label: LABEL, fn: openNew, icon: (typeof WB !== 'undefined' && WB.asm && WB.asm.icon) || undefined, info: T('지금 창은 그대로 두고 새 창에 빈 프로젝트(Product1)를 엽니다', 'Opens an empty project (Product1) in a new window; this window stays as it is') });
  const sm0 = window.startMenu;
  if (typeof sm0 === 'function') window.startMenu = function () { const r = sm0.apply(this, arguments) || []; return [item(), { sep: true }, ...r]; };
  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = function (n) {
    const r = mi0.apply(this, arguments);
    if (n !== 'File' || !Array.isArray(r) || r.some(x => x && x.label === LABEL)) return r;
    const i = r.findIndex(x => x && x.label === 'New...');
    const out = r.slice(); out.splice(i >= 0 ? i + 1 : 0, 0, item());
    return out;
  };

  window.SWNewWindow = { open: openNew, ask, url: newUrl };
})();
