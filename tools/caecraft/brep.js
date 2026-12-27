/* B-rep 정밀 모드 화면 (96번 기획서, 대표 12/06). engine.js 가 B-rep 묶음(cadpro_brep)으로 켰을 때만 보인다.
   - 상태줄 판 번호 옆 "B-rep" 표시. 누르면 정확 계산 요약 창(부피·면적 1/1000 mm, 메쉬로 넘긴 피처)
   - 트리: 정확 커널에 아직 없는 피처(여기부터 메쉬로 계산)에 "· 메쉬" 표시
   트리를 그리는 쪽(bridge.js·asm.js)은 건드리지 않고 그려진 줄에 덧붙인다(material.js 와 같은 방식). 메쉬 모드에서는 아무것도 하지 않는다 */
(() => {
  'use strict';
  const en = () => !!(window.SWLang && SWLang.lang === 'en');
  const T = (e, k) => (en() ? e : k);
  const on = () => !!(window.SWWEB && SWWEB.ready && SWWEB.kernel === 'brep');
  const info = () => (window.SWWEB && SWWEB.brepInfo ? SWWEB.brepInfo() : null);
  const f3 = v => (v == null ? '—' : (+v).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));

  // ── 정확 계산 요약 창
  const dialog = () => {
    if (typeof win !== 'function' || typeof el !== 'function') return;
    const old = document.querySelector('#swbrep-dlg'); if (old) old.remove();
    const i = info();
    const d = win(T('B-rep Precision — Exact Values', 'B-rep 정밀 — 정확 값'), false); d.id = 'swbrep-dlg';
    let h;
    if (!on()) h = `<p>${T('B-rep precision mode is off. Choose it in Tools > Precision.', 'B-rep 정밀 모드가 꺼져 있습니다. Tools > 정밀도 에서 고르세요.')}</p>`;
    else if (!i) h = `<p>${T('No solid in the body being edited.', '작업 중인 바디에 솔리드가 없습니다.')}</p>`;
    else {
      const full = i.handoff == null && i.volume != null;
      h = `<table style="border-collapse:collapse;font-variant-numeric:tabular-nums">
        <tr><td style="padding:2px 10px 2px 0">${T('Exact features', '정확 계산 피처')}</td><td><b>${i.exact} / ${i.solid}</b></td></tr>
        <tr><td style="padding:2px 10px 2px 0">${T('Volume', '부피')}</td><td><b>${full ? f3(i.volume) + ' mm³' : '—'}</b></td></tr>
        <tr><td style="padding:2px 10px 2px 0">${T('Surface area', '겉넓이')}</td><td><b>${full ? f3(i.area) + ' mm²' : '—'}</b></td></tr>
        <tr><td style="padding:2px 10px 2px 0">${T('Exact faces', '정확 면 수')}</td><td>${i.faces || '—'}</td></tr></table>
        ${i.handoff ? `<p style="margin-top:8px;color:var(--warn,#b45309)">${T('From here on computed by the mesh kernel: ', '여기부터 메쉬 커널로 계산: ')}${esc(i.handoff)}</p>
          <small style="color:var(--ink-2)">${T('Volume and area are exact only when every feature of the body is exact. Use Measure for mesh values.', '바디의 모든 피처가 정확할 때만 정확 부피·겉넓이를 냅니다. 메쉬 값은 측정 창에서 보세요.')}</small>` :
          `<small style="display:block;margin-top:8px;color:var(--ink-2)">${T('Computed on the exact B-rep (solidcore). Display triangles do not affect these values.', '정확 B-rep(solidcore)에서 계산한 값입니다. 화면용 삼각형과는 상관없습니다.')}</small>`}`;
    }
    const body = el('div', 'db', h + `<small style="display:block;margin-top:8px;color:var(--ink-2)">${T('B-rep mode: exact geometry like commercial CAD, but the design features are not complete yet.', 'B-rep 모드: 상용 CAD 같은 정밀 형상이지만 디자인 기능은 아직 부족합니다.')}</small>`);
    const bt = el('div', 'bt'); const ok = el('button', '', '<i style="background:var(--ok)"></i>OK'); ok.onclick = () => d.remove(); bt.append(ok); d.append(body, bt);
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ── 상태줄 표시
  const badge = () => {
    let b = document.querySelector('#swbrep');
    if (!on()) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button'); b.id = 'swbrep'; b.onclick = dialog;
      b.style.cssText = 'font-size:11px;font-weight:700;padding:0 6px;margin-right:4px;border:1px solid currentColor;border-radius:3px;background:transparent;color:#0b5cad;cursor:pointer';
      const v = document.querySelector('#ver'); if (v) v.after(b); else { const s = document.querySelector('#status'); if (s) s.append(b); }
    }
    b.textContent = 'B-rep';
    b.title = T('B-rep precision mode (1/1000 mm). Click for exact volume and area.', 'B-rep 정밀 모드 (1/1000 mm). 누르면 정확 부피·겉넓이');
  };

  // ── 트리: 메쉬로 넘긴 피처 표시
  let handoffName = '', q = 0;
  const rowLabel = r => { const n = r.querySelector('.nm'); if (!n) return ''; if (n.dataset.en) return n.dataset.en.trim(); let t = ''; n.childNodes.forEach(c => { if (c.nodeType === 3) t += c.nodeValue; }); return t.trim(); };
  const decorate = () => {
    const box = document.querySelector('#tree'); if (!box) return;
    box.querySelectorAll('.brepb').forEach(b => b.remove());
    if (!on() || !handoffName) return;
    const r = [...box.querySelectorAll('.row')].find(x => rowLabel(x) === handoffName); if (!r) return;
    const s = document.createElement('span'); s.className = 'brepb'; s.textContent = T('· mesh', '· 메쉬');
    s.title = T('Not in the exact kernel yet: computed by the mesh kernel from this feature on', '정확 커널에 아직 없는 피처라 여기부터 메쉬로 계산');
    s.style.cssText = 'margin-left:4px;font-size:11px;color:#b45309;pointer-events:none'; r.append(s);
  };
  const soon = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; decorate(); }); };
  const refresh = () => {
    badge();
    const i = on() ? info() : null, h = i && i.handoff ? String(i.handoff) : '';
    const name = h.includes(':') ? h.slice(0, h.indexOf(':')).trim() : '';
    if (name !== handoffName) { handoffName = name; soon(); }
  };

  const start = () => {
    const box = document.querySelector('#tree');
    if (box) new MutationObserver(ms => { const mine = n => n.nodeType === 1 && n.classList.contains('brepb'); if (ms.some(m => [...m.addedNodes, ...m.removedNodes].some(n => !mine(n)))) soon(); }).observe(box, { childList: true, subtree: true });
    // 상태가 올 때마다가 아니라 잠잠해진 뒤 한 번 (요약은 문서 지문을 계산하므로)
    let tm = 0; if (window.SW && SW.onState) SW.onState(() => { clearTimeout(tm); tm = setTimeout(refresh, 250); });
    addEventListener('sw-lang', () => { badge(); soon(); });
    refresh();
  };
  const t0 = Date.now(), wait = () => { if (!(window.SWWEB && SWWEB.ready)) { if (Date.now() - t0 < 120000 && !(window.SWWEB && SWWEB.dead)) setTimeout(wait, 300); return; } start(); };
  setTimeout(wait, 300);

  // Tools 메뉴: B-rep 모드일 때만 'Exact Values (B-rep)...'
  const mi0 = window.menuItems;
  if (typeof mi0 === 'function') window.menuItems = n => {
    const items = mi0(n); if (n !== 'Tools' || !Array.isArray(items) || !on()) return items;
    return items.concat([{ label: T('Exact Values (B-rep)...', '정확 값 (B-rep)...'), en: 'Exact Values (B-rep)...', fn: dialog }]);
  };
  window.SWBrep = { dialog, info, on, refresh };
})();
