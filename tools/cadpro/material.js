/* 소재 적용 · 색상 자동 배치 (3D 측정 스레드, 2026-12-05)
   소재는 문서에 적혀 .Part_SW / .Product_SW 에 함께 저장된다. 계산·저장은 엔진(src/material.rs):
     SW.send({t:'material', op:'set', target, name, rho}) · {op:'clear', target} · {op:'autocolor'}  → 상태 N.ext.mat
   쓰는 차례: Body 에 넣은 소재 → Part 의 소재 → Product 의 소재.
   화면 글은 영어 원문(한국어 짝은 lang.js). index.html 에서 measure.js 다음 줄에 읽는다. */
(() => {
  if (!window.SW || !SW.send || typeof win !== 'function') return;
  const en = () => !!(window.SWLang && SWLang.lang === 'en');
  const T = (e, k) => (en() ? e : k);
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const status = s => { try { if (typeof say === 'function') say(s); } catch (e) {} };
  const mat = () => { const s = SW.state(); return (s && s.ext && s.ext.mat) || null; };

  // ── 소재 목록: 기본 + 사용자가 더한 것(이 브라우저에 기억). 문서에는 이름과 밀도가 함께 적히므로 목록에 없어도 값은 남는다
  const BASE = [
    { name: 'Aluminum', ko: '알루미늄', rho: 2.70 }, { name: 'Steel', ko: '스틸', rho: 7.85 },
    { name: 'Plastic (ABS)', ko: '플라스틱 (ABS)', rho: 1.05 }, { name: 'CFRP', ko: 'CFRP (탄소섬유)', rho: 1.60 },
    { name: 'GFRP', ko: 'GFRP (유리섬유)', rho: 1.90 }, { name: 'Stainless steel', ko: '스테인리스', rho: 7.93 },
    { name: 'Titanium', ko: '티타늄', rho: 4.43 },
  ];
  const KEY = 'swcad.materials';
  const userLoad = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(m => m && m.name && +m.rho > 0) : []; } catch (e) { return []; } };
  const userSave = a => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };
  // 기본 소재의 밀도를 고쳐 쓰면 같은 이름의 사용자 값이 이긴다
  const list = () => { const u = userLoad(); return BASE.map(b => u.find(x => x.name === b.name) ? Object.assign({}, b, { rho: +u.find(x => x.name === b.name).rho }) : b).concat(u.filter(x => !BASE.some(b => b.name === x.name)).map(x => ({ name: x.name, rho: +x.rho, user: true }))); };
  const label = name => { const b = BASE.find(x => x.name === name); return b ? T(b.name, b.ko) : name; };
  const FROM = { body: ['Body', '바디'], part: ['Part', '파트'], product: ['Product', '프로덕트'] };
  const effText = e => e ? `${label(e.name)} · ${(+e.rho).toFixed(3)} g/cm³` : T('(none)', '(없음)');
  const massText = g => g == null ? '-' : g >= 1000 ? `${(g / 1000).toFixed(3)} kg` : `${g.toFixed(2)} g`;
  const rowName = r => r.kind === 'product' ? `Product — ${r.name}` : r.kind === 'part' ? `Part — ${r.name}` : `Body — ${r.name}`;
  const target = r => r.key === 'product' ? { t: 'product' } : r.key === 'doc' ? { t: 'doc' } : r.kind === 'body' ? { t: 'body', id: r.id } : { t: 'inst', id: r.id };

  // 지금 고른 것(3D·트리)에 맞는 줄
  const rowOfPick = (M, id) => { if (!M || id == null) return null; id = +id; return M.rows.find(r => r.kind !== 'product' && (r.ids || []).some(x => +x === id)) || null; };
  const rowOfSel = M => {
    const s = SW.state(), sel = s && s.ext && s.ext.measure ? s.ext.measure.sel : null;
    let r = rowOfPick(M, sel); if (r) return r;
    const t = (SW.selection ? SW.selection() : [])[0];
    if (t) { if (t.id === 'g:PartBody') return M.rows.find(x => x.key === 'body:0') || null; r = rowOfPick(M, t.id); if (r) return r; }
    return null;
  };

  function openApply(want) {
    const M0 = mat();
    if (!M0) { if (window.notice) notice(T('Apply Material', '소재 적용'), T('Open a Part or Product document first.', '먼저 Part 또는 Product 문서를 여세요.')); return; }
    const d = win('Apply Material'); if (!d) return;
    requestAnimationFrame(() => requestAnimationFrame(() => { const v = document.querySelector('#view'); if (!v || !d.isConnected) return; const r = v.getBoundingClientRect(); d.style.left = Math.max(8, r.right - d.offsetWidth - 8) + 'px'; d.style.top = Math.max(8, r.top + 8) + 'px'; }));
    d.append(el('div', 'db',
      `<fieldset><legend>Target</legend>
        <div class="f"><label>Apply to</label><select id="ma-tgt"></select></div>
        <div class="f"><label>Material now</label><input type="text" id="ma-now" readonly></div>
      </fieldset>
      <fieldset><legend>Material</legend>
        <div class="f"><label>Material</label><select id="ma-mat"></select></div>
        <div class="f" id="ma-nf" style="display:none"><label>Name</label><input type="text" id="ma-name" maxlength="40"></div>
        <div class="f"><label>Density</label><input type="number" id="ma-rho" min="0.001" step="0.01"><span class="u">g/cm³</span></div>
      </fieldset>
      <fieldset><legend>Materials in this document</legend>
        <div id="ma-list" style="max-height:150px;overflow:auto;font-size:12px;line-height:1.5"></div>
        ${'<div class="f"><label>Total mass</label><input type="text" id="ma-total" readonly style="font-weight:700"></div>'}
      </fieldset>
      <small style="display:block;margin-top:4px;color:var(--ink-2)">A body uses its own material first, then the material of its part, then the material of the product. Click a body or a part in 3D to choose the target. The material is saved in the file.</small>`));
    const bt = el('div', 'bt'), bApply = el('button', '', '<i style="background:var(--ok)"></i>Apply'), bRemove = el('button', '', 'Remove'), bClose = el('button', '', 'Close');
    bt.append(bApply, bRemove, bClose); d.append(bt);
    const tgt = d.querySelector('#ma-tgt'), now = d.querySelector('#ma-now'), ms = d.querySelector('#ma-mat'), nf = d.querySelector('#ma-nf'), nm = d.querySelector('#ma-name'), rho = d.querySelector('#ma-rho'), lst = d.querySelector('#ma-list'), tot = d.querySelector('#ma-total');
    let cur = null, unsub = null, done = false, sig = '';
    const close = () => { if (done) return; done = true; if (unsub) unsub(); clearInterval(iv); if (d.isConnected) d.remove(); };
    d.querySelector('.dt button').onclick = close; bClose.onclick = close;
    const fillMats = keep => {
      const L = list();
      ms.innerHTML = L.map(m => `<option value="${E(m.name)}">${E(label(m.name))}</option>`).join('') + `<option value="\u0001new">${E(T('New material...', '새 소재...'))}</option>`;
      if (keep && [...ms.options].some(o => o.value === keep)) ms.value = keep;
    };
    const pickMat = () => { const isNew = ms.value === '\u0001new'; nf.style.display = isNew ? '' : 'none'; if (isNew) { nm.value = ''; nm.focus(); } else { const m = list().find(x => x.name === ms.value); if (m) rho.value = m.rho; } };
    const fill = () => {
      const M = mat(); if (!M) return close();
      tgt.innerHTML = M.rows.map(r => `<option value="${E(r.key)}">${E(rowName(r))}</option>`).join('');
      if (!M.rows.some(r => r.key === cur)) cur = (M.rows.find(r => r.key === 'doc') || M.rows[0]).key;
      tgt.value = cur;
      const r = M.rows.find(x => x.key === cur);
      now.value = r && r.eff ? `${effText(r.eff)}${r.own ? '' : `  (${T('from ', '')}${T(FROM[r.eff.from][0], FROM[r.eff.from][1])}${T('', ' 에서 받음')})`}` : effText(null);
      bRemove.disabled = !(r && r.own);
      lst.innerHTML = M.rows.map(x => { const e = x.eff, inh = e && !x.own;
        return `<div data-k="${E(x.key)}" style="display:flex;gap:6px;cursor:pointer;padding:1px 4px;${x.key === cur ? 'background:var(--sel,#dbeafe);' : ''}"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:${x.kind === 'body' || (M.kind === 'prod' && x.kind === 'part') ? 12 : 0}px">${E(rowName(x))}</span><span style="${inh ? 'opacity:.6' : 'font-weight:600'}">${E(e ? label(e.name) : '—')}</span><span style="width:74px;text-align:right">${x.mass != null && x.vol > 1e-9 ? E(massText(x.mass)) : ''}</span></div>`; }).join('');
      lst.querySelectorAll('[data-k]').forEach(n => { n.onclick = () => { cur = n.dataset.k; sync(); }; });
      const t = M.total || {};
      tot.value = `${massText(t.mass || 0)}` + (t.missing ? `  (${T('no material: ', '소재 없음: ')}${t.missing})` : '');
    };
    const sync = () => { fill(); const M = mat(), r = M && M.rows.find(x => x.key === cur); if (r && r.own) { if (!list().some(m => m.name === r.own.name)) { const u = userLoad(); u.push({ name: r.own.name, rho: r.own.rho }); userSave(u); } fillMats(r.own.name); nf.style.display = 'none'; rho.value = r.own.rho; } };
    tgt.onchange = () => { cur = tgt.value; sync(); };
    ms.onchange = pickMat;
    bApply.onclick = () => {
      const M = mat(), r = M && M.rows.find(x => x.key === cur); if (!r) return;
      const isNew = ms.value === '\u0001new', name = (isNew ? nm.value : ms.value).trim(), v = parseFloat(rho.value);
      if (!name) { nm.focus(); return status(T('Apply Material: type a name for the new material', '소재 적용: 새 소재의 이름을 적으세요')); }
      if (!(v > 0)) { rho.focus(); return status(T('Apply Material: type a density above 0', '소재 적용: 밀도를 0 보다 크게 적으세요')); }
      // 새 소재, 또는 밀도를 고친 소재는 목록에 기억
      const L = list(), ex = L.find(m => m.name === name);
      if (!ex || Math.abs(ex.rho - v) > 1e-9) { const u = userLoad().filter(m => m.name !== name); u.push({ name, rho: v }); userSave(u); }
      fillMats(name); nf.style.display = 'none';
      SW.send({ t: 'material', op: 'set', target: target(r), name, rho: v });
    };
    bRemove.onclick = () => { const M = mat(), r = M && M.rows.find(x => x.key === cur); if (r) SW.send({ t: 'material', op: 'clear', target: target(r) }); };
    unsub = SW.onPick(pk => { if (!d.isConnected) return close(); const r = pk && rowOfPick(mat(), pk.instance != null && mat().kind === 'prod' ? pk.instance : pk.feature); if (r) { cur = r.key; sync(); } });
    const iv = setInterval(() => { if (!d.isConnected) return close(); const s2 = JSON.stringify(mat()); if (s2 !== sig) { sig = s2; fill(); } }, 300);
    fillMats(); 
    const r0 = (want && M0.rows.find(r => r.key === want)) || rowOfSel(M0);
    cur = r0 ? r0.key : null;
    const last = (() => { try { return localStorage.getItem(KEY + '.last'); } catch (e) { return null; } })();
    if (last && [...ms.options].some(o => o.value === last)) ms.value = last;
    pickMat(); sync(); sig = JSON.stringify(mat());
    ms.addEventListener('change', () => { try { if (ms.value !== '\u0001new') localStorage.setItem(KEY + '.last', ms.value); } catch (e) {} });
  }

  const autoColor = () => { if (!mat()) return status(T('Auto Colors: open a Part or Product document first', '색상 자동 배치: 먼저 Part 또는 Product 문서를 여세요')); SW.send({ t: 'material', op: 'autocolor' }); };

  SW.menus({ 'Apply Material...': () => openApply(), 'Apply Material': () => openApply(), 'Auto Colors': autoColor });
  SW.icons({ mat_apply: () => openApply(), mat_autocolor: autoColor, view_mass: () => window.SWMeasure && SWMeasure.inertia() });
  /* 다른 모듈용 창구
     SWMaterial.dialog(key?)  소재 적용 창 (key = 'product' | 'doc' | 'body:<번호>' | 'inst:<부품 번호>', 없으면 지금 고른 것)
     SWMaterial.state()       N.ext.mat — rows[].eff.name 이 그 줄에 쓰이는 소재(표제란·부품표용)
     SWMaterial.of(id)        피처·부품 번호 → {name, rho, from} 또는 null
     SWMaterial.label(name)   기본 소재 이름의 한국어 짝 */
  window.SWMaterial = { dialog: openApply, autoColor, state: mat, list, label, massText,
    row: id => rowOfPick(mat(), id), of: id => { const r = rowOfPick(mat(), id); return r ? r.eff : null; } };
})();
