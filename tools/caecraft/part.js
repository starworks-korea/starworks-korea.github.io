/* Part Design 창 ↔ Rust 엔진 (Part Design 스레드 담당. 짝: src/part.rs)
   46번 안내서의 창구(window.SW)를 쓴다: 명령은 SW.cmd(이름, 인자), 엔진 상태는 SW.onState 로 받은 것의 ext.part.
   SW 가 없는 옛 판에서는 window.ipc 로 바로 보내고 nativeState 의 part 칸을 받는다. 엔진이 없으면(화면 검토용) 아무것도 바꾸지 않는다.
   - 창 모양은 dialogs.json 그대로. 엔진이 받는 칸만 켜고, 엔진에 아직 없는 칸은 끈다(마우스를 올리면 까닭이 보임)
   - PC 프로그램 창에만 있던 칸(Wall Offset, 4코너 구멍, Shaft 치수 등)은 같은 모양의 줄로 더한다
   - 계산은 하지 않는다. 값만 모아 엔진 명령(UiAction 이름 그대로)으로 보낸다 */
(function () {
  'use strict';
  // 엔진으로 가는 길은 부를 때마다 찾는다 (WASM 엔진은 이 파일보다 늦게 준비될 수 있음)
  const raw = () => (typeof window.cadPost === 'function' ? window.cadPost : window.ipc ? o => window.ipc.postMessage(JSON.stringify(o)) : null);
  const link = () => (window.SW && window.SW.cmd) || raw();
  const cmd = (c, a) => { a = a === undefined ? null : a; if (window.SW && window.SW.cmd) return window.SW.cmd(c, a); const f = raw(); if (f) f({ t: 'cmd', c, a }); };
  const NO = '엔진에 아직 없는 항목입니다';
  let live = null;                               // 열린 창이 엔진 상태가 바뀔 때마다 부르는 함수
  let P = null;                                  // 엔진이 마지막으로 보낸 Part Design 상태 (part.rs state_json)

  // ───── 창 안의 칸 찾기·묶기 ─────
  // 화면 글자는 한글 모드에서 바뀐다. lang.js 가 남긴 영어 원문(data-en)을 먼저 읽는다
  const tx = e => (e ? e.dataset.en || e.textContent || '' : '').trim();
  const rowText = r => tx(r.classList.contains('ck') ? r : r.querySelector('label'));
  const row = (root, label) => [...root.querySelectorAll('.f, .ck')].find(r => rowText(r) === label) || null;
  const ctl = (root, label) => { const r = row(root, label); return r ? r.querySelector('input, select') : null; };
  const group = (d, legend) => [...d.querySelectorAll('.db fieldset')].find(f => tx(f.querySelector('legend')) === legend) || null;
  const on = c => { c.dataset.on = '1'; c.disabled = false; c.title = ''; return c; };
  const bindNum = (c, m, k, lo, hi, step, after) => {
    if (!c) return; on(c); c.readOnly = false; c.value = m[k]; c.min = lo; c.max = hi; c.step = step || 1;
    c.oninput = () => { m[k] = c.value === '' ? NaN : +c.value; if (after) after(); };
  };
  const bindCk = (c, m, k, after) => { if (!c) return; on(c); c.checked = !!m[k]; c.onchange = () => { m[k] = c.checked; if (after) after(); }; };
  const bindSel = (c, m, k, allow, after) => {
    if (!c) return; on(c); [...c.options].forEach(o => { o.value = tx(o); o.disabled = !allow(o.value); if (o.disabled) o.title = NO; });
    c.value = m[k]; c.onchange = () => { m[k] = c.value; if (after) after(); };
  };
  // 고르는 칸에 엔진이 실제로 쓰는 대상을 보여 준다 (지금은 찍어 고를 수 없어 읽기 전용)
  const info = (c, text, why) => { if (!c) return; on(c); c.value = text; c.readOnly = true; c.title = why || ''; c.onclick = () => say(why || text); };
  // 같은 모양의 줄 더하기 (dialogs.json 에 없고 PC 창에만 있는 칸)
  const addRow = (fs, key, node, after) => { let r = fs.querySelector(`[data-px="${key}"]`); if (r) return r; r = node; r.dataset.px = key; if (after) after.after(r); else fs.append(r); return r; };
  const addNum = (fs, key, label, unit, after) =>
    addRow(fs, key, el('div', 'f', `<label>${esc(label)}</label><input type="number" data-l="${esc(label)}">${unit ? `<span class="u">${esc(unit)}</span>` : ''}`), after).querySelector('input');
  const addCk = (fs, key, label, after) => addRow(fs, key, el('label', 'ck', `<input type="checkbox">${esc(label)}`), after).querySelector('input');
  const addText = (fs, key, label, after) => addRow(fs, key, el('div', 'f', `<label>${esc(label)}</label><input type="text" readonly>`), after).querySelector('input');
  // 고르는 칸 → 목록에서 고르기 (opts = [값, 보이는 글])
  const toSelect = (c, opts, val, change) => {
    const s = el('select'); s.innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    s.id = c.id; s.value = String(val); on(s); s.onchange = () => change(s.value); c.replaceWith(s); return s;
  };
  // 칸에서 오른쪽 버튼 → Create Point·Line·Plane… 을 이 창 위에 겹쳐 열고, 만든 것을 그 칸에 넣음 (GSD 의 SW.stackCreate)
  const STACK_LABEL = { point: 'Create Point', line: 'Create Line', axis: 'Create Axis', plane: 'Create Plane', spline: 'Create Spline', polyline: 'Create Polyline', circle: 'Create Circle', helix: 'Create Helix' };
  const stackMenu = (c, kinds, done) => {
    if (!c) return; c.dataset.stack = kinds.join(',');
    c.oncontextmenu = e => {
      e.preventDefault(); e.stopPropagation();
      document.querySelectorAll('.gctx').forEach(x => x.remove());
      if (!(window.SW && SW.stackCreate)) return say('지금 판에는 겹쳐 만들기(Create Point·Line…)가 없습니다');
      const hold = c.closest('.dlg'), mn = el('div', 'gctx');
      mn.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:9999;background:var(--panel,#fff);border:1px solid #8aa0c0;box-shadow:0 3px 10px rgba(0,0,0,.25);padding:3px 0;font-size:12px;min-width:160px`;
      kinds.forEach(k => {
        const b = el('div', 'gctx-i', esc(STACK_LABEL[k] || k)); b.dataset.en = STACK_LABEL[k] || k; b.style.cssText = 'padding:4px 14px;cursor:pointer;white-space:nowrap';
        b.onmouseenter = () => { b.style.background = 'rgba(80,130,220,.18)'; }; b.onmouseleave = () => { b.style.background = ''; };
        b.onclick = ev => { ev.stopPropagation(); mn.remove();
          const ok = SW.stackCreate(k, { hold, accept: () => true, done: it => { try { done(it); } finally { if (hold && hold.isConnected) setTimeout(() => hold.querySelector('.db') && hold.querySelector('.db').dispatchEvent(new Event('pd-repaint')), 0); } }, cancel: () => say('만들기를 취소했습니다') });
          if (!ok) say('이 판에서는 그 요소를 만들 수 없습니다'); };
        mn.append(b);
      });
      document.body.append(mn);
      const off = ev => { if (!mn.contains(ev.target)) { mn.remove(); document.removeEventListener('pointerdown', off, true); } };
      setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    };
    if (!/오른쪽 버튼/.test(c.title || '')) c.title = (c.title ? c.title + ' · ' : '') + '오른쪽 버튼: 새로 만들어 넣기';
  };
  const lockRest = d => d.querySelectorAll('.db input, .db select').forEach(c => { if (!c.dataset.on) { c.disabled = true; c.title = NO; } });
  const bad = (v, lo, hi) => !(Number.isFinite(v) && v >= lo && v <= hi);
  const solidName = () => (P && (P.solid || P.pad)) || 'PartBody';
  const faceOr = t => (P && P.selFaceName) || t;                   // 3D 에서 면을 찍어 두었으면 그 면 이름
  // ISO 미터 나사 (KS B 0201·0204): [호칭, 피치, 탭 드릴 지름, 보통(coarse)?]. 탭 드릴은 보통 D − P 를 반올림한 공구 지름
  const METRIC = [
    ['M2', 0.4, 1.6, 1], ['M2.5', 0.45, 2.05, 1], ['M3', 0.5, 2.5, 1], ['M4', 0.7, 3.3, 1], ['M5', 0.8, 4.2, 1], ['M6', 1.0, 5.0, 1], ['M6', 0.75, 5.2, 0],
    ['M8', 1.25, 6.8, 1], ['M8', 1.0, 7.0, 0], ['M10', 1.5, 8.5, 1], ['M10', 1.25, 8.8, 0], ['M10', 1.0, 9.0, 0],
    ['M12', 1.75, 10.2, 1], ['M12', 1.5, 10.5, 0], ['M12', 1.25, 10.8, 0], ['M14', 2.0, 12.0, 1], ['M14', 1.5, 12.5, 0],
    ['M16', 2.0, 14.0, 1], ['M16', 1.5, 14.5, 0], ['M18', 2.5, 15.5, 1], ['M18', 1.5, 16.5, 0], ['M20', 2.5, 17.5, 1], ['M20', 1.5, 18.5, 0],
    ['M22', 2.5, 19.5, 1], ['M22', 1.5, 20.5, 0], ['M24', 3.0, 21.0, 1], ['M24', 2.0, 22.0, 0], ['M27', 3.0, 24.0, 1], ['M30', 3.5, 26.5, 1], ['M30', 2.0, 28.0, 0],
  ].map(([n, p, drill, c]) => ({ desc: `${n}x${p}`, label: `${n}×${p}`, d: parseFloat(n.slice(1)), p, drill, coarse: !!c }));
  const metric = desc => METRIC.find(x => x.desc === String(desc || '').replace(/×/g, 'x').replace(/x(\d+)\.0$/, 'x$1')) || METRIC.find(x => x.desc === 'M10x1.5');
  // 나사를 켜면 구멍 지름 = 탭 드릴, 나사 깊이 = 1.5D(구멍 깊이 − 2P 보다 깊지 않게)
  const applyThread = m => { const s = metric(m.threadDesc); m.threadDesc = s.desc; m.diameter = s.drill; if (!(m.threadDepth > 0)) m.threadDepth = Math.max(s.p * 2, Math.min(Math.round(s.d * 1.5), m.depth - 2 * s.p)); m.threadDepth = Math.min(m.threadDepth, m.depth); };
  // 고른 면 개수 표시 (Shell·Remove Face). 접하는 면 함께면 엔진이 이어진 면을 더해서 처리함
  const faceCount = (none, prop) => { const n = (P && P.selFacesCount) || (P && P.selFace ? 1 : 0); if (!n) return none; return `${n > 1 ? `${P.selFaceName || '선택한 면'} 포함 ${n}개 면` : `${P.selFaceName || '선택한 면'} (1개 면)`}${prop ? ' + 접하는 면' : ''}`; };
  const noBody = () => P && !P.solid && !P.sketchPads && !P.meshSolids && !(P.features > 4);   // 깎을 솔리드가 아예 없음 (읽어 온 STL·STEP 도 솔리드 — 12/22)
  const needSolid = t => `${t} : 먼저 PartBody 에 Pad 나 Shaft 솔리드를 만들거나 닫힌 STL·STEP 을 여세요`;
  const surf = () => (P && P.wave ? '가장 최근 GSD Extrude 서피스' : '서피스 없음 → 기본 물결면');

  // ───── 창마다: init(처음 값, 수정 데이터) · dec(칸 묶기, 그릴 때마다) · ok(값 → [명령, 인자] 또는 오류 글) ─────
  //  solid: true = 지금 고른(또는 마지막) 솔리드에 적용하는 명령
  const OPS = ['Assemble', 'Add', 'Remove', 'Intersect'];
  const faces6 = L => (L || []).map(f => (Array.isArray(f) ? f : f.six ? f.six : { feature: f.feature, face: f.face }));   // six = 배경(다른 파트) 면: 지금 파트 좌표의 [점 3, 법선 3]   // Union Trim 의 면: 찍은 것은 {feature, face}, 저장된 것은 [점 3, 법선 3]
  const AXES = [['x', 'X Axis'], ['y', 'Y Axis'], ['z', 'Z Axis']];
  const holeAt = () => !!(P && P.holeAt && (P.holeBlock || !(P.solid && !P.sketchPads)));
  const skAll = () => ((P && P.sketches) || []);
  const skClosed = () => skAll().filter(x => x.closed !== false);
  const curvesAll = () => skAll().concat((P && P.curves) || []);
  const surfAll = () => ((P && P.surfaces) || []);
  // PowerCopy 용: 트리에서 숫자 id 가 있는 줄들 (스케치·기준 요소·바디 줄은 뺌)
  const treeRows = () => { const o = [], st = window.SW && SW.state && SW.state(); (function w(n) { if (!n) return; if (typeof n.id === 'number' && n.label) o.push({ id: n.id, label: n.label }); (n.c || []).forEach(w); })(st && st.tree); return o; };
  // Pattern 이 늘어놓을 수 있는 피처 줄만 (스케치·평면·바디·기하 세트 줄은 뺌)
  const patFeats = ids => (ids || []).map(id => treeRows().find(t => t.id === id)).filter(r => r && !/^(Sketch|PartBody|Body|Geometrical Set|Part\d|xy plane|yz plane|zx plane|Plane|Point|Line|Axis System)/i.test(r.label)).map(r => ({ id: r.id, name: r.label }));
  const pcList = () => treeRows().filter(r => /^PowerCopy\.\d+/.test(r.label));
  const pcCands = () => {
    const gsdNames = new Set([...surfAll(), ...((P && P.curves) || []), ...((P && P.points) || []), ...((P && P.axes) || [])].map(x => x && x.name));
    const seen = new Set();
    return treeRows().filter(r => !seen.has(r.id) && seen.add(r.id) && !gsdNames.has(r.label)
      && !/^(Sketch|Plane|Point|Line|Axis|Curve|Spline|Helix|PowerCopy|Pad|Multi-Pad|Mirror|RectPattern|CircPattern|UserPattern|Rectangular Pattern|Circular Pattern|User Pattern|연속선|Multi-sections Solid|Body|PartBody|Part\d|Product|Geometrical Set|xy plane|yz plane|zx plane)\b/i.test(r.label));
  };
  const sendPart = o => { if (window.SW && SW.send) SW.send(Object.assign({ t: 'part' }, o)); else { const f = raw(); if (f) f(Object.assign({ t: 'part' }, o)); } };
  function edgeOp(command, edgesCmd, label, key, spec, dflt, objLabel, does) {
    const xyz = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    const samePt = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-3;
    const sameSeg = (s, a, b) => (samePt(s.slice(0, 3), a) && samePt(s.slice(3, 6), b)) || (samePt(s.slice(0, 3), b) && samePt(s.slice(3, 6), a));
    const segLen = s => Math.hypot(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
    const syncEdges = m => sendPart({ op: 'edges', edges: m.edges.map(e => ({ feature: e.feature || 0, a: e.seg.slice(0, 3), b: e.seg.slice(3, 6) })) });
    return {
      solid: true,
      init: (sp, ed) => {
        const src = ed && ed.v ? (ed.v.edges || []) : ((P && P.selEdges) || []);
        const edges = src.filter(x => Array.isArray(x.seg) && x.seg.length === 6).map((x, i) => ({
          feature: x.feature || 0,
          name: x.name || `Edge.${i + 1}`,
          seg: x.seg.map(Number),
        }));
        return { [key]: (ed && ed.v && ed.v[key]) || sp[spec] || dflt, edges, cur: edges.length ? 0 : -1, hasFaces: !!(ed && ed.v && ed.v.hasFaces) };
      },
      dec(d, m) {
        bindNum(ctl(d, label), m, key, 0.5, 200, 0.5);
        const cnt = m.edges.length;
        const picked = cnt ? (cnt === 1 ? `${m.edges[0].name} (1개 선택됨)` : `${m.edges[0].name} 외 ${cnt - 1}개 (총 ${cnt}개 모서리)`) : '';
        const f = !picked && ((P && P.selFaceName) || (m.hasFaces ? '기존 선택한 면의 테두리' : '')), can = !!(P && (P.filletEdges || P.edgePick)), c = ctl(d, objLabel);
        info(c, picked || (f ? f : faceOr(solidName() + ' (전체 모서리)')),
          (can ? '3D 화면에서 모서리를 클릭하면 주황색으로 바뀌며 아래 선택 목록에 담깁니다(다시 클릭하면 해제). ' : '') +
          `면을 찍으면 그 면의 테두리 모서리, 안 찍으면 모든 모서리를 ${does}.`);
        if (c) c.onclick = () => { if (m.edges.length) { m.edges = []; m.cur = -1; syncEdges(m); say('고른 모서리 목록을 모두 비웠습니다'); this.dec(d, m); } };
        // 선택된 모서리가 한눈에 보이는 목록창(.lst) + 선택 제거·전체 해제 단추
        const fs = (c && c.closest('fieldset')) || d.querySelector('.db fieldset');
        if (fs) {
          let box = fs.querySelector('[data-px="edgelist"]');
          if (!box) {
            box = el('div', '', '<div class="f" style="margin-top:6px;margin-bottom:2px"><label data-px="ecnt" style="font-weight:600;width:auto"></label></div>' +
              '<div class="lst" style="max-height:110px;overflow:auto;margin-bottom:4px"></div>' +
              '<div class="f" style="justify-content:flex-end;gap:6px"><button type="button" data-b="rm">선택 제거</button><button type="button" data-b="clr">전체 해제</button></div>');
            box.dataset.px = 'edgelist';
            if (c && c.closest('.f')) c.closest('.f').after(box); else fs.append(box);
          }
          const lb = box.querySelector('[data-px="ecnt"]'), lst = box.querySelector('.lst');
          if (lb) lb.textContent = `선택된 모서리 목록 (${cnt}개)`;
          if (m.cur >= cnt) m.cur = cnt - 1;
          if (cnt > 0 && m.cur < 0) m.cur = 0;
          lst.innerHTML = cnt
            ? m.edges.map((e, i) => `<div class="${i === m.cur ? 'on' : ''}" data-i="${i}" style="display:flex;justify-content:space-between;gap:8px;cursor:pointer">` +
                `<span><b style="color:#d9480f">●</b> ${i + 1}. ${esc(e.name)}</span>` +
                `<span style="opacity:.75">${segLen(e.seg).toFixed(1)} mm</span></div>`).join('')
            : '<div style="opacity:.7;padding:4px 2px">선택된 모서리 없음 — 3D 화면에서 모서리를 클릭하세요</div>';
          lst.querySelectorAll('[data-i]').forEach(rowEl => {
            rowEl.onclick = () => { m.cur = +rowEl.dataset.i; this.dec(d, m); };
            rowEl.ondblclick = () => { const idx = +rowEl.dataset.i; m.edges.splice(idx, 1); m.cur = Math.min(m.cur, m.edges.length - 1); syncEdges(m); say('모서리 1개를 목록에서 뺐습니다'); this.dec(d, m); };
          });
          const rmBtn = box.querySelector('[data-b="rm"]'), clrBtn = box.querySelector('[data-b="clr"]');
          if (rmBtn) {
            rmBtn.disabled = !cnt;
            rmBtn.onclick = () => {
              if (!m.edges.length) return;
              const idx = m.cur >= 0 && m.cur < m.edges.length ? m.cur : m.edges.length - 1;
              const gone = m.edges.splice(idx, 1)[0];
              m.cur = Math.min(idx, m.edges.length - 1);
              syncEdges(m);
              say(`${gone ? gone.name : '모서리'} 선택 해제 (${m.edges.length}개 남음)`);
              this.dec(d, m);
            };
          }
          if (clrBtn) {
            clrBtn.disabled = !cnt;
            clrBtn.onclick = () => { m.edges = []; m.cur = -1; syncEdges(m); say('선택한 모서리를 모두 해제했습니다'); this.dec(d, m); };
          }
        }
      },
      pick(d, m, p) {
        if (p.kind === 'edge' && xyz(p.a) && xyz(p.b)) {
          const a = p.a.map(Number), b = p.b.map(Number), base = (p.name || 'Edge').split('\\')[0];
          const idx = m.edges.findIndex(x => sameSeg(x.seg, a, b));
          if (p.selected === false || idx >= 0) {
            if (idx >= 0) m.edges.splice(idx, 1);
            else if (P && Array.isArray(P.selEdges)) {
              m.edges = P.selEdges.map((x, i) => ({ feature: x.feature || 0, name: x.name || `${base}\\Edge.${i + 1}`, seg: x.seg.map(Number) }));
            }
            m.cur = Math.min(m.cur, m.edges.length - 1);
            syncEdges(m);
            return `모서리 선택 해제 (${m.edges.length}개 남음)`;
          }
          const name = `${base}\\Edge.${m.edges.length + 1}`;
          m.edges.push({ feature: p.feature || 0, name, seg: [...a, ...b] });
          m.cur = m.edges.length - 1;
          syncEdges(m);
          return `${name} 추가됨 (총 ${m.edges.length}개 모서리 선택)`;
        }
        if (p.kind === 'face') { m.edges = []; m.cur = -1; syncEdges(m); return `${objLabel} = ${p.name || '찍은 면'} 의 테두리`; }
      },
      ok: m => {
        if (bad(m[key], 0.5, 200)) return `${label} 은(는) 0.5 ~ 200 mm`;
        if (m.edges && m.edges.length && P && P.filletEdges) return [edgesCmd, { [key]: m[key], edges: m.edges.map(x => x.seg) }];
        return [command, { [key]: m[key] }];
      },
    };
  }
  function msolid(cut) {
    const name = cut ? 'Removed Multi-sections Solid' : 'Multi-sections Solid';
    const fmt = q => q ? `(${q.map(v => (+v).toFixed(1)).join(', ')})` : '(자동)';
    const near = (q, a) => q && a ? Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]) : Infinity;
    const xyz = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    // 깔끔한 목록(.lst) + 전체 폭 추가 드롭다운 줄 + 줄바꿈 깨짐 없는 단추 모음 줄
    const listPanel = (fs, key, rows, emptyText, cur, pick, addLabel, addOpts, btnsHtml) => {
      const lst = fs && fs.querySelector('.lst'); if (!lst) return null;
      lst.dataset.px = key; lst.tabIndex = 0;
      lst.style.maxHeight = '115px'; lst.style.overflow = 'auto';
      lst.innerHTML = rows.length
        ? rows.map((t, i) => `<div class="${i === cur ? 'on' : ''}" data-i="${i}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:3px 6px;cursor:pointer">${t}</div>`).join('')
        : `<div style="opacity:.7;padding:4px 6px">${esc(emptyText)}</div>`;
      lst.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => pick(+x.dataset.i); });
      let wrap = fs.querySelector(`[data-px="${key}wrap"]`);
      if (!wrap) { wrap = el('div', '', ''); wrap.dataset.px = key + 'wrap'; lst.after(wrap); }
      wrap.innerHTML =
        `<div class="f" style="margin-top:6px"><label style="width:auto;min-width:68px;flex:none">${esc(addLabel)}</label>` +
        `<select data-on="1" style="flex:1;min-width:0"><option value="0">선택해서 추가...</option>${addOpts.map(([id, lb]) => `<option value="${id}">${esc(lb)}</option>`).join('')}</select></div>` +
        `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:5px">${btnsHtml}</div>`;
      return wrap;
    };
    return {
      tabsOk: true,
      init: (_, ed) => {
        const allC = curvesAll(), c = skClosed().filter(x => x.free !== false);
        if (ed && ed.v && Array.isArray(ed.v.sections)) {
          return {
            sections: ed.v.sections.slice(),
            closing: (ed.v.closing || []).slice(),
            guides: (ed.v.guides || []).slice(),
            cur: ed.v.sections.length ? 0 : -1,
            gcur: (ed.v.guides && ed.v.guides.length) ? 0 : -1,
            ex: true,
            ratio: !!ed.v.ratio,
            smooth: ed.v.smooth !== undefined ? !!ed.v.smooth : ed.v.sections.length >= 3,
            autoSpine: true,
            spine: 0,
            relimStart: true,
            relimEnd: true,
          };
        }
        // Ctrl 다중 선택으로 미리 골라 둔 닫힌 스케치·가이드 곡선이 있으면 우선 반영
        const preIds = (P && Array.isArray(P.selIds) && P.selIds.length >= 2) ? P.selIds : [];
        const preSecs = preIds.filter(id => skClosed().some(s => s.id === id));
        const preGuides = preIds.filter(id => !preSecs.includes(id) && allC.some(cv => cv.id === id));
        const initSecs = preSecs.length >= 2 ? preSecs : (cut ? c.slice(-2).map(x => x.id) : c.map(x => x.id));
        return {
          sections: initSecs,
          closing: initSecs.map(() => null),
          guides: preGuides,
          cur: initSecs.length ? initSecs.length - 1 : -1,
          gcur: preGuides.length ? preGuides.length - 1 : -1,
          ex: true,
          ratio: false,
          smooth: initSecs.length >= 3,
          autoSpine: true,
          spine: 0,
          relimStart: true,
          relimEnd: true,
        };
      },
      dec(d, m) {
        const c = skClosed(), allC = curvesAll(), again = () => this.dec(d, m);
        const keep = m.sections.map((id, i) => [id, m.closing[i]]).filter(([id]) => c.some(x => x.id === id));
        m.sections = keep.map(k => k[0]); m.closing = keep.map(k => k[1] || null);
        m.guides = m.guides.filter(id => allC.some(x => x.id === id) && !m.sections.includes(id));
        if (m.spine && (!allC.some(x => x.id === m.spine) || m.sections.includes(m.spine))) { m.spine = 0; m.autoSpine = true; }
        const nm = id => esc((allC.find(x => x.id === id) || {}).name || `#${id}`);
        const fs = group(d, 'Sections');
        // 2번째 탭 (스파인 / 커플링) 활성화 시 전용 설정 UI 표시
        if (!fs) {
          const body = d.querySelector('.db'); if (!body) return;
          const spineOpts = allC.filter(x => !m.sections.includes(x.id));
          let spWrap = body.querySelector('[data-spine-wrap]');
          if (!spWrap) {
            body.innerHTML = '';
            spWrap = el('div', '');
            spWrap.dataset.spineWrap = '1';
            body.append(spWrap);
          }
          spWrap.innerHTML =
            `<fieldset data-px="spine"><legend>스파인 (Spine)</legend>` +
            `<label class="ck"><input type="checkbox" data-on="1" data-k="autoSpine" ${m.autoSpine ? 'checked' : ''}>계산된 스파인 사용 (단면 중심 자동 연결)</label>` +
            `<div class="f" style="margin-top:5px"><label>스파인 곡선</label>` +
            `<select data-on="1" data-k="spine" ${m.autoSpine ? 'disabled' : ''}><option value="0">${m.autoSpine ? '자동 계산됨' : '곡선 선택 (Sketch · Spline · Line)...'}</option>` +
            `${spineOpts.map(x => `<option value="${x.id}" ${x.id === m.spine ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>` +
            `</fieldset>` +
            `<fieldset><legend>커플링 및 보간 (Coupling & Smooth)</legend>` +
            `<div class="f"><label>커플링 방식</label><select data-on="1" data-k="coupling">` +
            `<option value="vertices" ${!m.ratio ? 'selected' : ''}>꼭짓점 / 접선 기준 (Vertices & Tangency)</option>` +
            `<option value="ratio" ${m.ratio ? 'selected' : ''}>둘레 비율 기준 (Ratio — 꼭짓점 수가 달라도 매끄럽게)</option></select></div>` +
            `<label class="ck"><input type="checkbox" data-on="1" data-k="smooth" ${m.smooth ? 'checked' : ''}>매끄러운 곡선 보간 (Smooth — 3개 이상 단면을 부드러운 곡면으로)</label>` +
            `<label class="ck"><input type="checkbox" data-on="1" data-k="relimStart" ${m.relimStart ? 'checked' : ''}>시작 단면에서 제한 (Relimited on start section)</label>` +
            `<label class="ck"><input type="checkbox" data-on="1" data-k="relimEnd" ${m.relimEnd ? 'checked' : ''}>끝 단면에서 제한 (Relimited on end section)</label>` +
            `</fieldset>`;
          const autoCk = spWrap.querySelector('[data-k="autoSpine"]'), spSel = spWrap.querySelector('[data-k="spine"]');
          if (autoCk) autoCk.onchange = () => { m.autoSpine = autoCk.checked; if (m.autoSpine) m.spine = 0; again(); };
          if (spSel) spSel.onchange = () => { m.spine = +spSel.value; if (m.spine) m.autoSpine = false; again(); };
          const cpSel = spWrap.querySelector('[data-k="coupling"]');
          if (cpSel) cpSel.onchange = () => { m.ratio = cpSel.value === 'ratio'; };
          ['smooth', 'relimStart', 'relimEnd'].forEach(k => {
            const elCk = spWrap.querySelector(`[data-k="${k}"]`);
            if (elCk) elCk.onchange = () => { m[k] = elCk.checked; };
          });
          return;
        }
        // 1번째 탭: 단면(Sections) + 다중 가이드(Guides)
        const has = m.cur >= 0 && m.cur < m.sections.length;
        const rest = c.filter(x => !m.sections.includes(x.id) && !m.guides.includes(x.id)).map(x => [x.id, x.name]);
        const rows = m.sections.map((id, i) => `<span><b>${i + 1}.</b> ${nm(id)}</span><span style="opacity:.82;font-size:11.5px">닫힘점: ${esc(fmt(m.closing[i]))}</span>`);
        const btnStyle = 'style="white-space:nowrap;padding:3px 9px;flex:none"';
        const secBtns = [
          ['Remove', '제거', has],
          ['Move Up', '위로 이동', has && m.cur > 0],
          ['Move Down', '아래로 이동', has && m.cur < m.sections.length - 1],
          ['Cycle Closing', '꼭짓점 순환', has],
          ['Auto Closing', '닫힘점 자동', has && !!m.closing[m.cur]],
        ].map(([k, lb, en]) => `<button type="button" data-b="${k}" ${btnStyle} ${en ? '' : 'disabled'}>${lb}</button>`).join('');
        const wrap = listPanel(fs, 'sections', rows, '닫힌 윤곽 스케치를 2개 이상 추가하세요 (3D 클릭 가능)', m.cur, i => { m.cur = i; again(); }, '단면 추가', rest, secBtns);
        if (wrap) {
          const lst = fs.querySelector('.lst');
          lst.title = '이을 순서대로 닫힌 스케치를 넣으세요. 단면 줄을 고른 뒤 3D 꼭짓점을 찍거나 [꼭짓점 순환]을 누르면 닫힘점(Closing Point)이 바뀝니다.';
          wrap.querySelector('select').onchange = e => {
            const v = +e.target.value;
            if (v) { m.sections.push(v); m.closing.push(null); m.cur = m.sections.length - 1; if (m.sections.length >= 3 && m.smooth === undefined) m.smooth = true; again(); }
          };
          const mv = k => { const i = m.cur, j = i + k; if (j < 0 || j >= m.sections.length) return; [m.sections[i], m.sections[j]] = [m.sections[j], m.sections[i]]; [m.closing[i], m.closing[j]] = [m.closing[j], m.closing[i]]; m.cur = j; again(); };
          wrap.querySelectorAll('button').forEach(b => {
            b.onclick = () => {
              const t = b.dataset.b;
              if (t === 'Remove') { m.sections.splice(m.cur, 1); m.closing.splice(m.cur, 1); m.cur = Math.min(m.cur, m.sections.length - 1); again(); }
              else if (t === 'Auto Closing') { m.closing[m.cur] = null; again(); }
              else if (t === 'Cycle Closing') {
                const skObj = skClosed().find(s => s.id === m.sections[m.cur]);
                const pts = (skObj && Array.isArray(skObj.corners)) ? skObj.corners : [];
                if (!pts.length) return say('이 단면에서 순환할 꼭짓점을 찾지 못했습니다');
                const curCp = m.closing[m.cur];
                let idx = curCp ? pts.findIndex(q => near(q, curCp) < 1e-2) : -1;
                idx = (idx + 1) % pts.length;
                m.closing[m.cur] = pts[idx].slice();
                say(`단면 ${m.cur + 1} 닫힘점 → 꼭짓점 #${idx + 1} ${fmt(m.closing[m.cur])}`);
                again();
              } else mv(t === 'Move Up' ? -1 : 1);
            };
          });
        }
        // Guides (다중 가이드 곡선: 열린 스케치 + GSD Spline · Line · Circle · Extract 모두 지원)
        const gs = group(d, 'Guides');
        if (!gs) return;
        const gh = m.gcur >= 0 && m.gcur < m.guides.length;
        const grest = allC.filter(x => !m.sections.includes(x.id) && !m.guides.includes(x.id) && x.id !== m.spine).map(x => [x.id, x.name]);
        const gBtns = [
          ['Remove', '제거', gh],
          ['Up', '위로 이동', gh && m.gcur > 0],
          ['Down', '아래로 이동', gh && m.gcur < m.guides.length - 1],
          ['Clear', '전체 해제', m.guides.length > 0],
        ].map(([k, lb, en]) => `<button type="button" data-b="${k}" ${btnStyle} ${en ? '' : 'disabled'}>${lb}</button>`).join('');
        const gwrap = listPanel(gs, 'guides', m.guides.map((id, i) => `<span><b>${i + 1}.</b> ${nm(id)}</span><span style="opacity:.7;font-size:11px">가이드 커브</span>`),
          '선택 없음 (Spline·Line·열린 스케치를 여러 개 추가 가능)', m.gcur, i => { m.gcur = i; again(); }, '가이드 추가', grest, gBtns);
        if (gwrap) {
          gs.querySelector('.lst').title = '3D 화면에서 Spline·Line·열린 스케치를 클릭(또는 Ctrl+클릭)하면 여러 개의 가이드 커브가 차례대로 추가됩니다.';
          gwrap.querySelector('select').onchange = e => { const v = +e.target.value; if (v) { m.guides.push(v); m.gcur = m.guides.length - 1; again(); } };
          gwrap.querySelectorAll('button').forEach(b => {
            b.onclick = () => {
              const t = b.dataset.b;
              if (t === 'Remove') { m.guides.splice(m.gcur, 1); m.gcur = Math.min(m.gcur, m.guides.length - 1); }
              else if (t === 'Clear') { m.guides = []; m.gcur = -1; }
              else { const j = m.gcur + (t === 'Up' ? -1 : 1); if (j >= 0 && j < m.guides.length) { [m.guides[m.gcur], m.guides[j]] = [m.guides[j], m.guides[m.gcur]]; m.gcur = j; } }
              again();
            };
          });
        }
      },
      // 3D 클릭 처리: GSD 곡선(Spline·Line) 또는 열린 스케치는 자동으로 다중 가이드(또는 스파인 탭이면 스파인)에 추가!
      pick(d, m, p, focus) {
        const onSpineTab = !group(d, 'Sections');
        if (p.kind === 'line' && p.feature) {
          const cv = curvesAll().find(x => x.id === p.feature) || { id: p.feature, name: p.name || `Curve.${p.feature}` };
          if (onSpineTab || focus === 'spine') {
            m.autoSpine = false; m.spine = cv.id;
            return `스파인 곡선 = ${cv.name}`;
          }
          const idx = m.guides.indexOf(cv.id);
          if (idx >= 0 && p.add) { m.guides.splice(idx, 1); m.gcur = Math.min(m.gcur, m.guides.length - 1); return `가이드 해제: ${cv.name} (${m.guides.length}개 남음)`; }
          if (idx < 0) m.guides.push(cv.id);
          m.gcur = m.guides.indexOf(cv.id);
          return `가이드 ${m.gcur + 1} 추가됨 = ${cv.name} (총 ${m.guides.length}개 가이드)`;
        }
        if (p.kind === 'sketch_line') {
          const s = skAll().find(x => x.id === p.sketch); if (!s) return;
          if (onSpineTab || focus === 'spine') {
            if (m.sections.includes(s.id)) return '단면으로 사용 중인 스케치는 스파인이 될 수 없습니다';
            m.autoSpine = false; m.spine = s.id; return `스파인 곡선 = ${s.name}`;
          }
          if (focus === 'guides' || s.closed === false) {
            if (m.sections.includes(s.id)) return '단면(Section)으로 쓴 스케치는 가이드가 될 수 없습니다';
            const idx = m.guides.indexOf(s.id);
            if (idx >= 0 && p.add) { m.guides.splice(idx, 1); m.gcur = Math.min(m.gcur, m.guides.length - 1); return `가이드 해제: ${s.name}`; }
            if (idx < 0) m.guides.push(s.id);
            m.gcur = m.guides.indexOf(s.id);
            return `가이드 ${m.gcur + 1} = ${s.name} (총 ${m.guides.length}개 가이드)`;
          }
          const at = m.sections.indexOf(s.id);
          if (at >= 0 && at === m.cur && xyz(p.a) && xyz(p.b)) {
            const q = xyz(p.p) && near(p.p, p.b) < near(p.p, p.a) ? p.b : p.a;
            m.closing[at] = q.map(Number);
            return `단면 ${at + 1} 닫힘점 = ${fmt(m.closing[at])}`;
          }
          if (at >= 0) { m.cur = at; return `${s.name} 단면 줄 선택됨 — 꼭짓점을 찍거나 [꼭짓점 순환]으로 닫힘점 변경 가능`; }
          m.sections.push(s.id); m.closing.push(null); m.cur = m.sections.length - 1;
          if (m.sections.length >= 3) m.smooth = true;
          return `단면 ${m.sections.length} 추가됨 = ${s.name}`;
        }
        const q = [p.a, p.p].find(xyz);
        if ((p.kind === 'point' || p.kind === 'vertex') && q && m.cur >= 0 && m.cur < m.sections.length) {
          // 찍은 꼭짓점이 특정 단면 소속이면 그 단면의 닫힘점으로, 아니면 현재 선택한 단면의 닫힘점으로 설정
          const ownerIdx = p.sketch ? m.sections.indexOf(p.sketch) : -1;
          const targetIdx = ownerIdx >= 0 ? ownerIdx : m.cur;
          m.cur = targetIdx;
          m.closing[targetIdx] = q.map(Number);
          return `단면 ${targetIdx + 1} 닫힘점 = ${fmt(m.closing[targetIdx])}`;
        }
      },
      ok: m => {
        if (m.sections.length < 2) return '닫힌 윤곽 스케치(단면)를 2개 이상 추가하세요';
        const guides = m.guides.slice();
        if (!m.autoSpine && m.spine && !guides.includes(m.spine)) guides.push(m.spine);
        return ['ApplyLoft', {
          sections: m.sections,
          closing_points: m.sections.map((_, i) => m.closing[i] || null),
          guides,
          cut,
          ratio: !!m.ratio,
          smooth: !!m.smooth,
        }];
      },
    };
  }
  function sweep(command) {
    const isSlot = command === 'ApplySlot';
    const closed = () => skAll().filter(x => x.closed !== false);
    return {
      solid: isSlot,
      init: (_, ed) => {
        // 고칠 때 엔진이 주는 pull_dir [x,y,z] → 'x'·'-z' 같은 창 값 (축에서 가장 큰 성분)
        const axKey = d => { if (!Array.isArray(d) || d.length !== 3) return null; const i = [0, 1, 2].reduce((b, k) => Math.abs(d[k]) > Math.abs(d[b]) ? k : b, 0); return (d[i] < 0 ? '-' : '') + 'xyz'[i]; };
        const keep = v => ({ ctrl: (v && v.ctrl) || 'keep_angle', pull: (v && (axKey(v.pull_dir) || (typeof v.pull === 'string' && v.pull))) || 'z', ref: (v && v.ref) || 0, merge: !!(v && v.merge) });
        if (ed && ed.v) return Object.assign({ profile: ed.v.profile || 0, center: ed.v.center || 0 }, keep(ed.v));
        const c = closed(), pf = P && P.profile, s = (pf && c.find(x => x.id === pf.id)) || c[c.length - 1], prof = s ? s.id : 0;
        const others = curvesAll().filter(x => x.id !== prof);
        return Object.assign({ profile: prof, center: others.length ? others[others.length - 1].id : 0 }, keep(null));
      },
      dec(d, m) {
        const fs = group(d, 'Definition'), mark = (label, key) => { const r = row(d, label) || (fs && fs.querySelector(`[data-px="${key}"]`)); if (r) r.dataset.px = key; return r && r.querySelector('input, select'); };
        const pc = mark('Profile', 'profile'), cc = mark('Center curve', 'center'), again = () => this.dec(d, m);
        const why = '닫힌 윤곽 스케치 1개와, 그것을 따라 밀 중심 곡선(스케치 또는 GSD Spline·Line) 1개가 필요합니다';
        if (closed().length && pc) toSelect(pc, closed().map(s => [s.id, s.name]), m.profile, v => { m.profile = +v; if (m.center === m.profile) m.center = 0; again(); }).title = '목록에서 고르거나, 이 칸을 누른 뒤 3D 에서 스케치 선을 찍으세요';
        else info(pc, 'No selection', why);
        const cs = curvesAll().filter(x => x.id !== m.profile);
        const setC = it => { m.center = it.id; again(); setTimeout(again, 400); };
        if (cs.length && cc) stackMenu(Object.assign(toSelect(cc, (m.center ? [] : [[0, 'No selection']]).concat(cs.map(s => [s.id, s.name])), m.center, v => { m.center = +v; again(); }), { title: '목록에서 고르거나 3D 에서 스케치 선 · GSD Spline · Line 을 찍으세요' }), ['spline', 'polyline', 'line', 'circle', 'helix'], setC);
        else { info(cc, 'No selection', why); stackMenu(cc, ['spline', 'polyline', 'line', 'circle', 'helix'], setC); }
        // Profile control (CATIA Rib·Slot): 윤곽이 중심 곡선을 따라갈 때 무엇과 이루는 각을 유지하나
        //   Keep angle = 곡선 접선과 / Pulling direction = 고른 방향과 / Reference surface = 고른 면의 법선과
        const pctrl = ctl(d, 'Profile control'), CTRL = [['keep_angle', 'Keep angle'], ['pulling_direction', 'Pulling direction'], ['reference_surface', 'Reference surface']];
        const ready = !!(P && P.sweepControl), soon = '엔진 준비 중 — 지금은 Keep angle(곡선 접선과 각 유지)로 만듭니다';
        if (pctrl) { const s = pctrl.tagName === 'SELECT' && pctrl.dataset.sw ? pctrl : toSelect(pctrl, CTRL, m.ctrl, v => { m.ctrl = v; again(); }); s.dataset.sw = '1'; s.value = m.ctrl; s.title = ready ? '윤곽이 중심 곡선을 따라갈 때 유지할 기준' : soon; }
        if (fs) {
          fs.querySelectorAll('[data-px="pull"],[data-px="ref"],[data-px="swnote"]').forEach(r => r.remove());
          const after = pctrl && (fs.querySelector('[data-sw]') || {}).closest ? fs.querySelector('[data-sw]').closest('.f') : null;
          if (m.ctrl === 'pulling_direction') {
            const c = addText(fs, 'pull', 'Selection (direction)', after);
            toSelect(c, AXES.map(([k, l]) => [k, l]).concat([['-x', '-X Axis'], ['-y', '-Y Axis'], ['-z', '-Z Axis']]), m.pull, v => { m.pull = v; again(); }).title = '윤곽이 이 방향과 이루는 각을 유지합니다 (예: Z = 위쪽을 늘 같은 방향으로)';
          } else if (m.ctrl === 'reference_surface') {
            const c = addText(fs, 'ref', 'Selection (surface)', after), list = surfAll();
            stackMenu(c, ['plane'], it => { m.ref = it.id; again(); setTimeout(again, 400); });
            if (list.length) stackMenu(toSelect(c, (m.ref ? [] : [[0, '기준 면 선택...']]).concat(list.map(s => [s.id, `${s.name} (${s.isPlane ? '평면' : '서피스'})`])), m.ref, v => { m.ref = +v; again(); }), ['plane'], it => { m.ref = it.id; again(); setTimeout(again, 400); });
            else info(c, '기준 면 없음', '먼저 기준 평면이나 GSD 서피스를 만드세요');
          }
          if (!ready && m.ctrl !== 'keep_angle') addRow(fs, 'swnote', el('div', 'f', `<label style="color:#b45309">${esc(soon)}</label>`));
          const mg = ctl(d, "Merge rib's ends") || ctl(d, "Merge slot's ends") || addCk(fs, 'merge', isSlot ? "Merge slot's ends" : "Merge rib's ends");
          bindCk(mg, m, 'merge'); mg.title = (isSlot ? '홈 끝을 바디 끝까지 늘려 뚫습니다' : '리브 끝을 맞닿는 바디 면까지 늘려 붙입니다') + (ready ? '' : ' (엔진 준비 중)');
        }
      },
      // Reference surface 일 때 트리에서 평면·서피스를 고르면 그것으로
      sel(m, was) { if (m.ctrl !== 'reference_surface' || !P || P.selId == null || P.selId === was.selId) return; const s = surfAll().find(x => x.id === P.selId); if (s && s.id !== m.ref) { m.ref = s.id; return `Reference surface = ${s.name}`; } },
      // Profile 칸을 눌러 둔 채 찍으면 윤곽, 그 밖에는 중심 곡선(스케치 또는 3D Spline·Line)
      pick(d, m, p, focus) {
        if (m.ctrl === 'reference_surface' && (p.kind === 'plane' || p.kind === 'face') && p.feature && surfAll().some(s => s.id === p.feature)) { m.ref = p.feature; return `Reference surface = ${p.name}`; }
        if (p.kind === 'line' && p.feature) {
          m.center = p.feature;
          return `Center curve = ${p.name || '선택한 곡선'}`;
        }
        if (p.kind !== 'sketch_line') return;
        const s = skAll().find(x => x.id === p.sketch); if (!s) return;
        if (focus === 'profile') { if (s.closed === false) return '닫힌 윤곽이 있는 스케치를 찍으세요'; m.profile = s.id; if (m.center === s.id) m.center = 0; return `Profile = ${s.name}`; }
        if (s.id === m.profile) return '중심 곡선은 윤곽과 다른 스케치나 곡선이어야 합니다';
        m.center = s.id; return `Center curve = ${s.name}`;
      },
      ok: m => {
        if (!m.profile) return '먼저 닫힌 윤곽(Profile)을 스케치로 그리세요';
        if (!m.center || m.center === m.profile) return '중심 곡선(Center curve)이 될 다른 스케치나 GSD Spline·Line 을 고르세요';
        if (m.ctrl === 'reference_surface' && !m.ref) return 'Reference surface 로 쓸 평면이나 서피스를 고르세요';
        const a = { profile: m.profile, center_curve: m.center, profile_control: m.ctrl, merge_ends: !!m.merge };
        if (m.ctrl === 'pulling_direction') { const s = m.pull[0] === '-' ? -1 : 1, k = m.pull.slice(-1); a.pull_dir = [k === 'x' ? s : 0, k === 'y' ? s : 0, k === 'z' ? s : 0]; }
        if (m.ctrl === 'reference_surface') a.ref_surface = m.ref;
        return [command, a];
      },
    };
  }
  function revolve(command, dims) {
    const all = () => ((P && P.sketches) || []), sk = () => all().filter(x => x.closed !== false);   // (옛 엔진 상태에는 closed 가 없고 닫힌 것만 옴)
    // 축 목록: 윤곽 스케치 안의 Axis·H·V·보통 선 → 다른 스케치의 Axis·보통 선 → 좌표축 → 고른 GSD Line. 값 = 's:<스케치>:<선 번호>'
    const axisOpts = m => {
      const o = [], put = (s, kinds) => kinds.forEach(k => s.lines.filter(l => l.kind === k).forEach(l => o.push([`s:${s.id}:${l.i}`, `${s.name}\\${l.label}` + (l.cross && s.id === m.sketch ? ' — 윤곽을 가로지름' : '')])));
      const own = all().find(x => x.id === m.sketch); if (own) put(own, ['axis', 'sys', 'line']);
      all().filter(x => x.id !== m.sketch).forEach(s => put(s, ['axis', 'line']));
      AXES.forEach(([k, t]) => o.push([k, t]));
      o.push(['picked', m.pickedName ? m.pickedName + ' (고른 GSD Line)' : '트리·3D 에서 고른 GSD Line']);
      return o;
    };
    // 그 축 값이 윤곽 스케치 안의 선이고 윤곽을 가로지르는가 / 처음 고를 축: 가로지르지 않는 첫 선 (Axis → H·V → 보통 선 → 좌표축)
    const crosses = m => { const k = /^s:(\d+):(\d+)$/.exec(m.axis), s = k && +k[1] === m.sketch && all().find(x => x.id === m.sketch), l = s && s.lines.find(l => l.i === +k[2]); return !!(l && l.cross); };
    const firstAxis = m => { const o = axisOpts(m).map(x => x[0]), ok = o.find(v => !crosses({ sketch: m.sketch, axis: v }) && /^s:/.test(v)); return ok || o[0]; };
    const near = (p, q) => p && q && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.05;
    return {
      init: (_, ed) => {
        if (ed && ed.v) {
          if (ed.v.dimsOnly) return { sketch: 0, axis: 'z', first: ed.v.first || 360, second: 0, reverse: false, outer: ed.v.outer || 28, inner: ed.v.inner || 0, height: ed.v.height || 45, xoff: ed.v.xoff || 0, pickedName: '', dimsOnly: true };
          return { sketch: ed.v.sketch || 0, axis: ed.v.axis || 'z', first: ed.v.first ?? 360, second: ed.v.second ?? 0, reverse: !!ed.v.reverse, outer: 28, inner: 14, height: 45, xoff: 0, pickedName: '' };
        }
        const list = sk(), pf = P && P.profile, s = (pf && list.find(x => x.id === pf.id)) || list[list.length - 1];
        const m = { sketch: s ? s.id : 0, axis: 'z', first: 360, second: 0, reverse: false, outer: 28, inner: 14, height: 45, xoff: 0, pickedName: '' };
        if (s) m.axis = firstAxis(m);              // 스케치에 Axis(보조선)가 있으면 그것, 없으면 H Direction
        return m;
      },
      dec(d, m) {
        const fs = group(d, 'Limits'), pa = group(d, 'Profile & Axis'), has = !m.dimsOnly && sk().length > 0, again = () => this.dec(d, m);
        bindNum(ctl(d, 'First angle'), m, 'first', dims && !has ? 15 : 0, 360, 1);
        const pr = row(d, 'Profile Selection') || (pa && pa.querySelector('[data-px="profile"]')), ar = row(d, 'Axis Selection') || (pa && pa.querySelector('[data-px="axis"]'));
        if (pr) pr.dataset.px = 'profile'; if (ar) ar.dataset.px = 'axis';
        const pc = pr && pr.querySelector('input, select'), ac = ar && ar.querySelector('input, select');
        [...d.querySelectorAll('[data-px^="dim"]')].forEach(r => { r.hidden = has; });
        if (has) {
          bindNum(ctl(d, 'Second angle'), m, 'second', 0, 360, 1);
          if (pc) toSelect(pc, sk().map(s => [s.id, s.name]), m.sketch, v => { m.sketch = +v; m.axis = firstAxis(m); again(); }).title = '목록에서 고르거나, 이 칸을 누른 뒤 3D 에서 스케치 선을 찍으세요';
          if (ac) stackMenu(toSelect(ac, axisOpts(m), m.axis, v => { m.axis = v; }), ['line', 'axis'], it => { m.axis = 'picked'; m.pickedName = it.name || ''; cmd('SelectFeature', it.id); again(); });
          const acx = ar && ar.querySelector('select'); if (acx) acx.title = '목록에서 고르거나 3D 에서 스케치 선·GSD 직선을 찍으세요 · 오른쪽 버튼: 새로 만들어 넣기';
          if (pa) bindCk(addCk(pa, 'rev', 'Reverse Direction'), m, 'reverse');
        } else if (dims) {
          if (fs) {
            bindNum(addNum(fs, 'dimo', 'Outer Radius', 'mm'), m, 'outer', 2, 1000, 1); bindNum(addNum(fs, 'dimi', 'Inner Radius', 'mm'), m, 'inner', 0, 990, 1);
            bindNum(addNum(fs, 'dimh', 'Height Z', 'mm'), m, 'height', 2, 2000, 1); bindNum(addNum(fs, 'dimx', 'Offset X', 'mm'), m, 'xoff', -1000, 1000, 1);
          }
          const why = '닫힌 스케치가 없어 치수(반지름·높이·각)로 만드는 회전체입니다. 스케치를 그리면 Profile + Axis 방식으로 열립니다';
          info(pc, '치수 입력 방식', why); info(ac, 'Z Axis', why);
        } else {
          const why = '먼저 깎을 단면을 닫힌 스케치로 그리세요';
          info(pc, 'No selection', why); info(ac, 'No selection', why);
        }
      },
      // 3D 에서 찍은 것 → 칸. Profile 칸을 눌러 둔 채 스케치 선을 찍으면 그 스케치가 윤곽, 그 밖에는 축
      pick(d, m, p, focus) {
        if (m.dimsOnly || !sk().length) return;
        if (p.kind === 'sketch_line') {
          const s = all().find(x => x.id === p.sketch);
          if (focus === 'profile') { if (s && s.closed !== false) { m.sketch = s.id; m.axis = firstAxis(m); return `Profile = ${s.name}`; } return '닫힌 윤곽이 있는 스케치를 찍으세요'; }
          const l = s && s.lines.find(l => (near(l.a, p.a) && near(l.b, p.b)) || (near(l.a, p.b) && near(l.b, p.a)));
          if (!l) return '찍은 것이 직선이 아니거나 스케치가 바뀌었습니다 — 목록에서 고르세요';
          m.axis = `s:${s.id}:${l.i}`; return `Axis = ${s.name}\\${l.label}`;
        }
        if (p.kind === 'line') { m.axis = 'picked'; m.pickedName = p.name || ''; return `Axis = ${p.name}`; }
        if (p.kind === 'edge') return '3D 모서리는 아직 축으로 쓸 수 없습니다 — 스케치 선이나 GSD 직선을 찍으세요';
      },
      ok: m => {
        if (m.dimsOnly || !sk().length) {
          if (!dims) return '먼저 깎을 단면을 닫힌 스케치로 그리세요';
          if (bad(m.first, 15, 360)) return 'First angle 은 15 ~ 360°';
          if (bad(m.outer, 2, 1000)) return 'Outer Radius 는 2 ~ 1000 mm';
          if (bad(m.inner, 0, 990) || m.inner >= m.outer) return 'Inner Radius 는 0 이상, Outer Radius 보다 작게';
          if (bad(m.height, 2, 2000)) return 'Height Z 는 2 ~ 2000 mm';
          if (bad(m.xoff, -1000, 1000)) return 'Offset X 는 -1000 ~ 1000 mm';
          return ['CommitShaft', { outer_r: m.outer, inner_r: m.inner, height: m.height, angle_deg: m.first, x_offset: m.xoff }];
        }
        if (bad(m.first, 0, 360) || bad(m.second, 0, 360) || m.first + m.second <= 0 || m.first + m.second > 360) return 'First angle + Second angle 은 0 보다 크고 360° 이하';
        if (!(P && P.revolve)) return '스케치 Profile 을 축으로 돌리는 계산이 엔진에 아직 없습니다 (엔진 작업 중)';
        if (crosses(m)) return '고른 축이 윤곽을 가로지릅니다. Axis Selection 에서 윤곽 밖(또는 윤곽 가장자리)의 선을 고르세요. 스케치에 축 선(Axis)을 하나 그려 두면 그 선이 기본 축이 됩니다';
        const line = /^s:(\d+):(\d+)$/.exec(m.axis);
        return [command, { sketch: m.sketch, axis: line ? 'sketch_line' : m.axis, axis_sketch: line ? +line[1] : null, axis_line: line ? +line[2] : null,
          first_angle: m.first, second_angle: m.second, reverse: m.reverse }];
      },
    };
  }
  const DEF = {
    pd_pocket: {
      solid: true,
      init: (sp, ed) => {
        if (ed && ed.v) {
          return {
            type: ed.v.type || 'Dimension',
            depth: ed.v.depth || 25,
            wall: ed.v.wall || 15,
            mirrored: !!ed.v.mirrored,
            reverse: !!ed.v.reverse,
            keep_inside: !!ed.v.keep_inside,
            editSketchId: ed.v.sketch || 0,
            editSketchName: ed.v.sketchName || '',
            editing: true,
          };
        }
        return { type: 'Dimension', depth: sp.pocket_depth || 25, wall: sp.pocket_wall || 15, mirrored: false, reverse: false, keep_inside: false, editSketchId: 0, editSketchName: '', editing: false };
      },
      dec(d, m) {
        const dep = ctl(d, 'Depth'), sync = () => { if (dep) dep.disabled = m.type !== 'Dimension'; };
        bindSel(ctl(d, 'Type'), m, 'type', t => /^(Dimension|Up to next|Up to last)$/.test(t), sync);
        bindNum(dep, m, 'depth', 0.1, 500, 1); if (dep) dep.min = 0; sync();
        // Profile: 수정 중이면 기존에 썼던 Sketch 를 유지하고(다른 닫힌 Sketch 로 바꿀 수도 있음), 새로 만들 때는 고른 Sketch 또는 최근 Sketch
        const sel = ctl(d, 'Selection'), pf = m.editing ? (m.editSketchId ? { id: m.editSketchId, name: m.editSketchName || `Sketch.${m.editSketchId}`, picked: true } : null) : (P && P.profile), fs = group(d, 'Profile');
        if (m.editing && m.editSketchId && skClosed().length > 1 && sel) {
          toSelect(sel, skClosed().map(s => [s.id, s.name]), m.editSketchId, v => {
            m.editSketchId = +v;
            const found = skClosed().find(s => s.id === m.editSketchId);
            m.editSketchName = found ? found.name : '';
          }).title = '이 Pocket 에 쓸 윤곽 Sketch 를 바꿀 수 있습니다';
        } else if (pf) {
          info(sel, pf.name, pf.picked ? '이 스케치를 윤곽(Profile)으로 깎습니다' : '아직 쓰지 않은 가장 최근 스케치를 윤곽(Profile)으로 깎습니다. 다른 스케치를 쓰려면 트리에서 고른 뒤 창을 다시 여세요');
        } else {
          info(sel, solidName() + ' 윗면', '스케치가 없어 솔리드 윗면에서 벽 두께(Wall Offset)를 남기고 안쪽을 파냅니다. 윤곽을 쓰려면 Sketch 를 그리고 트리에서 고른 뒤 Pocket 을 누르세요');
        }
        if (fs) { const w = addNum(fs, 'wall', 'Wall Offset', 'mm', sel && sel.closest('.f')); bindNum(w, m, 'wall', 2, 200, 0.5); w.closest('.f').hidden = !!pf; }
        if (pf) { bindCk(ctl(d, 'Mirrored extent'), m, 'mirrored'); bindCk(ctl(d, 'Reverse Direction'), m, 'reverse'); bindCk(ctl(d, 'Reverse Side (Keep inside)'), m, 'keep_inside'); }
      },
      ok: m => {
        const skId = m.editing ? m.editSketchId : (P && P.profile && P.profile.id);
        const next = m.type === 'Up to next' && !!(skId && P && P.pocketNext);
        const through = m.type !== 'Dimension' && !next, depth = next ? 0 : through ? 500 : m.depth;
        if (!next && bad(depth, 0.1, 500)) return 'Depth 는 0.1 ~ 500 mm';
        if (skId) return ['ApplyPocket', { sketch: skId, depth, reverse: m.reverse, mirrored: m.mirrored && !next, through, keep_inside: m.keep_inside }];
        if (bad(m.wall, 2, 200)) return 'Wall Offset 은 2 ~ 200 mm';
        return ['ApplyPocketToActive', { wall: m.wall, depth }];
      },
    },
    // Hole: 자리 = 면 가운데 · 3D 에서 찍은 자리 · Positioning Sketch(스케치의 점·원 가운데) · 가운데 기준 X·Y · 네 귀 + Type(Counterbored/Countersunk) · Thread 탭 지원
    pd_hole: {
      solid: true, tabsOk: true,
      init: (sp, ed) => {
        if (ed && ed.v) {
          return {
            diameter: ed.v.d || ed.v.diameter || 10,
            depth: ed.v.depth || 15,
            mode: 'center',
            at: null,
            sketch: 0,
            x: 0,
            y: 0,
            holeType: ed.v.holeType || 'Simple',
            headDiam: ed.v.headDiam || 18,
            headDepth: ed.v.headDepth || 5,
            headAngle: ed.v.headAngle || 90,
            threaded: !!ed.v.threaded,
            // 엔진(기획서 102)이 주는 thread {spec, major, pitch, minor, depth} 를 먼저 씀
            threadDesc: (ed.v.thread && ed.v.thread.spec) || ed.v.threadDesc || 'M10x1.5',
            threadDepth: (ed.v.thread && ed.v.thread.depth) || ed.v.threadDepth || 0,
            bottom: ed.v.bottom || 'v', pointAngle: ed.v.pointAngle || 118,
            editing: true,
          };
        }
        const at = holeAt(), ps = skAll().filter(s => s.pts > 0), pf = P && P.profile, sel = at && pf && pf.picked && ps.find(s => s.id === pf.id);
        return {
          diameter: sp.hole_diameter || 10,
          depth: sp.hole_depth || 15,
          mode: sel ? 'sketch' : 'center',
          at: null,
          sketch: sel ? sel.id : (ps.length ? ps[ps.length - 1].id : 0),
          x: 0,
          y: 0,
          holeType: 'Simple',
          headDiam: 18,
          headDepth: 5,
          headAngle: 90,
          threaded: false,
          threadDesc: 'M10x1.5',
          threadDepth: 0,
          bottom: 'v', pointAngle: 118,   // 드릴 끝: 일반 트위스트 드릴 118°
          editing: false,
        };
      },
      dec(d, m) {
        const fs = group(d, 'Limit');
        const again = () => this.dec(d, m);
        if (!fs) {
          const body = d.querySelector('.db'); if (!body) return;
          const isTypeTab = !!group(d, 'Hole Type') || !!body.querySelector('[data-hole-type]');
          if (isTypeTab || (!group(d, 'Thread') && !body.querySelector('[data-hole-thread]'))) {
            let wrap = body.querySelector('[data-hole-type]');
            if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.holeType = '1'; body.append(wrap); }
            wrap.innerHTML =
              `<fieldset><legend>구멍 형태 (Hole Type)</legend>` +
              `<div class="f"><label>형태 (Type)</label><select data-on="1" data-k="htype">` +
              `<option value="Simple" ${m.holeType === 'Simple' ? 'selected' : ''}>일반 구멍 (Simple)</option>` +
              `<option value="Counterbored" ${m.holeType === 'Counterbored' ? 'selected' : ''}>카운터보어 단차 구멍 (Counterbored)</option>` +
              `<option value="Countersunk" ${m.holeType === 'Countersunk' ? 'selected' : ''}>접시머리 원뿔 구멍 (Countersunk)</option></select></div>` +
              (m.holeType !== 'Simple'
                ? `<div class="f"><label>${m.holeType === 'Countersunk' ? '접시머리 지름' : '카운터보어 지름'}</label><input type="number" data-on="1" data-k="hdiam" min="1" max="300" step="0.5" value="${m.headDiam}"><span class="u">mm</span></div>` +
                  (m.holeType === 'Counterbored'
                    ? `<div class="f"><label>카운터보어 깊이</label><input type="number" data-on="1" data-k="hdepth" min="0.5" max="200" step="0.5" value="${m.headDepth}"><span class="u">mm</span></div>`
                    : `<div class="f"><label>접시머리 각도</label><input type="number" data-on="1" data-k="hangle" min="30" max="150" step="1" value="${m.headAngle}"><span class="u">°</span></div>`)
                : `<div style="font-size:11.5px;color:#475569;margin-top:4px">카운터보어나 접시머리를 고르면 머리 지름·깊이·각도를 지정할 수 있습니다.</div>`) +
              `</fieldset>`;
            const ht = wrap.querySelector('[data-k="htype"]');
            if (ht) ht.onchange = () => { m.holeType = ht.value; if (m.headDiam <= m.diameter) m.headDiam = +(m.diameter * 1.8).toFixed(1); again(); };
            const hd = wrap.querySelector('[data-k="hdiam"]'); if (hd) hd.oninput = () => { m.headDiam = +hd.value; };
            const hp = wrap.querySelector('[data-k="hdepth"]'); if (hp) hp.oninput = () => { m.headDepth = +hp.value; };
            const ha = wrap.querySelector('[data-k="hangle"]'); if (ha) ha.oninput = () => { m.headAngle = +ha.value; };
            return;
          }
          let twrap = body.querySelector('[data-hole-thread]');
          if (!twrap) { body.innerHTML = ''; twrap = el('div', ''); twrap.dataset.holeThread = '1'; body.append(twrap); }
          if (m.threaded) applyThread(m);
          const cur = metric(m.threadDesc), dis = m.threaded ? '' : 'disabled';
          const opt = c => METRIC.filter(x => x.coarse === c).map(x => `<option value="${x.desc}" ${cur.desc === x.desc ? 'selected' : ''}>${x.label}${c ? '' : ' (가는 나사)'} — 탭 드릴 Ø${x.drill}</option>`).join('');
          twrap.innerHTML =
            `<fieldset><legend>나사산 정의 (Thread Definition)</legend>` +
            `<label class="ck"><input type="checkbox" data-on="1" data-k="th_on" ${m.threaded ? 'checked' : ''}>나사산 내기 (Threaded) — 탭 구멍</label>` +
            `<div class="f" style="margin-top:6px"><label>호칭 규격 (Thread description)</label><select data-on="1" data-k="th_desc" ${dis}><optgroup label="보통 나사 (Coarse)">${opt(true)}</optgroup><optgroup label="가는 나사 (Fine)">${opt(false)}</optgroup></select></div>` +
            `<div class="f"><label>나사 지름 (Thread diameter)</label><input type="text" readonly value="${cur.d} mm" ${dis}></div>` +
            `<div class="f"><label>피치 (Pitch)</label><input type="text" readonly value="${cur.p} mm" ${dis}></div>` +
            `<div class="f"><label>탭 드릴 지름 (Hole diameter)</label><input type="text" readonly value="Ø${cur.drill} mm (자동)" ${dis}></div>` +
            `<div class="f"><label>나사 깊이 (Thread depth)</label><input type="number" data-on="1" data-k="th_depth" min="1" max="500" step="0.5" value="${m.threaded ? m.threadDepth : ''}" ${dis}><span class="u">mm</span></div>` +
            `<div style="font-size:11.5px;color:#475569;margin-top:4px">${m.threaded ? `구멍은 Ø${cur.drill} 로 뚫고, 나사 정보(${cur.label}, 깊이 ${m.threadDepth} mm)가 Hole 피처에 저장됩니다. 도면에서 ${cur.label} 로 표기됩니다.` : '켜면 규격에 맞춰 구멍 지름이 탭 드릴 지름으로 바뀝니다 (예: M12×1.75 → Ø10.2).'}</div></fieldset>`;
          const ton = twrap.querySelector('[data-k="th_on"]'), tds = twrap.querySelector('[data-k="th_desc"]'), tdp = twrap.querySelector('[data-k="th_depth"]');
          if (ton) ton.onchange = () => { m.threaded = ton.checked; if (m.threaded) { m.threadDepth = 0; applyThread(m); } again(); };
          if (tds) tds.onchange = () => { m.threadDesc = tds.value; m.threadDepth = 0; applyThread(m); again(); };
          if (tdp) tdp.onchange = () => { m.threadDepth = Math.max(1, Math.min(+tdp.value || 1, m.depth)); again(); };
          return;
        }
        if (m.threaded) applyThread(m);
        bindNum(ctl(fs, 'Diameter'), m, 'diameter', 1, 200, 0.5); bindNum(ctl(fs, 'Depth'), m, 'depth', 1, 500, 1, () => { if (m.threaded) m.threadDepth = Math.min(m.threadDepth, m.depth); });
        // 바닥 (Bottom): 막힌 구멍의 드릴 끝 원뿔. 얇은 벽이면 끝이 뚫고 나가는지 보이도록
        { const bg = group(d, 'Bottom & Direction') || fs, bc0 = ctl(bg, 'Bottom'), bc = bc0 || addText(bg, 'hbottom', 'Bottom'); const brow = bc.closest('.f'); if (brow) brow.dataset.px = 'hbottom';
          const bs = bc.dataset.hb ? bc : toSelect(bc, [['v', 'V-Bottom (드릴 끝 원뿔)'], ['flat', 'Flat (평평한 바닥)']], m.bottom, v => { m.bottom = v; again(); });
          bs.dataset.hb = '1'; bs.value = m.bottom; bs.title = '막힌 구멍의 바닥 모양. V-Bottom 은 드릴 끝 원뿔까지 만들어 얇은 벽을 뚫고 나가는지 볼 수 있습니다';
          const fs = bg, PRE = [90, 118, 120, 140], ac = addText(fs, 'hangle_pt', 'Angle (drill point)', fs.querySelector('[data-px="hbottom"]')) || fs.querySelector('[data-px="hangle_pt"] select');
          const as = ac.tagName === 'SELECT' ? ac : toSelect(ac, PRE.map(a => [String(a), `${a}°${a === 118 ? ' (일반 드릴)' : a === 90 ? ' (센터·접시)' : a === 140 ? ' (스텐·경질재)' : ''}`]).concat([['c', '직접 입력...']]), PRE.includes(m.pointAngle) ? String(m.pointAngle) : 'c', v => { if (v !== 'c') m.pointAngle = +v; else if (PRE.includes(m.pointAngle)) m.pointAngle = 100; again(); });
          as.value = PRE.includes(m.pointAngle) ? String(m.pointAngle) : 'c';
          const cn = addNum(fs, 'hangle_c', 'Angle (custom)', '°', fs.querySelector('[data-px="hangle_pt"]'));
          bindNum(cn, m, 'pointAngle', 30, 179, 1);
          fs.querySelector('[data-px="hangle_pt"]').hidden = m.bottom !== 'v'; cn.closest('.f').hidden = m.bottom !== 'v' || PRE.includes(m.pointAngle);
          const tip = m.bottom === 'v' && m.pointAngle > 0 ? (m.diameter / 2) / Math.tan(m.pointAngle * Math.PI / 360) : 0;
          as.title = `드릴 끝 원뿔 높이 ≈ ${tip.toFixed(2)} mm (Depth 아래로 더해짐)`;
          fs.querySelectorAll('[data-px="hbnote"]').forEach(r => r.remove());
          if (m.bottom === 'v' && !(P && P.holeBottom)) addRow(fs, 'hbnote', el('div', 'f', `<label style="color:#b45309">드릴 끝 원뿔은 엔진 준비 중 — 지금은 평평한 바닥으로 만듭니다 (원뿔 높이 ≈ ${tip.toFixed(1)} mm)</label>`), fs.querySelector('[data-px="hangle_c"]')); }
        { const dc = ctl(fs, 'Diameter'); if (dc && m.threaded) { dc.readOnly = true; dc.title = `${metric(m.threadDesc).label} 탭 드릴 지름 (Thread 탭에서 규격을 바꾸면 따라 바뀜)`; } }
        const cell = (key, label) => { addText(fs, key, label); const r = fs.querySelector(`[data-px="${key}"]`); return [r, r.querySelector('input, select')]; };
        const at = holeAt();
        const [, sup] = cell('support', 'Support face'); on(sup); sup.value = faceOr(m.editing && m.mode === 'center' ? '기존 구멍 자리 유지 (새 면을 찍으면 변경)' : m.mode === 'pick' ? '자리에서 가장 가까운 면' : m.mode === 'sketch' ? '점에서 가장 가까운 면 — 3D 에서 면을 찍으면 그 면' : solidName() + ' 윗면'); sup.title = '구멍을 낼 면: 3D 에서 평면 면을 찍으면 그 면. 안 찍으면 윗면(자리를 준 때는 자리에서 가장 가까운 면)';
        const modes = [[ 'center', m.editing ? '기존 구멍 자리 유지 / 면 가운데' : 'Face center (면 가운데)' ]].concat(at ? [['pick', 'Picked point (3D 에서 면을 찍은 자리)'], ['sketch', 'Positioning Sketch (스케치의 점·원 가운데)']] : [], [['xy', 'Face center + X·Y'], ['four', '4-Corner Mounting Pattern (네 귀 구멍 — 네모 면에서만)']]);
        const [, mc] = cell('mode', 'Positioning'); toSelect(mc, modes, m.mode, v => { m.mode = v; again(); }).title = '3D 에서 면을 찍으면 그 자리로 바뀝니다';
        const [pr, pc] = cell('at', 'Position'); pr.hidden = m.mode !== 'pick'; on(pc); pc.value = m.at ? m.at.map(v => (+v).toFixed(2)).join(', ') : '3D 에서 면을 찍으세요'; pc.title = '창을 연 채로 3D 에서 솔리드의 면을 찍으면 그 점이 구멍 자리가 됩니다';
        const setPt = it => { if (Array.isArray(it.p) && it.p.length === 3) { m.at = it.p.map(Number); m.mode = 'pick'; again(); } else say(`${it.name} 의 자리를 읽지 못했습니다 — 3D 에서 그 점을 찍으세요`); };
        stackMenu(pc, ['point'], setPt); stackMenu(mc.isConnected ? mc : fs.querySelector('[data-px="mode"] select'), ['point'], setPt);
        const [sr, sc] = cell('psk', 'Positioning Sketch'); sr.hidden = m.mode !== 'sketch'; const ps = skAll().filter(s => s.pts > 0);
        if (ps.length) toSelect(sc, ps.map(s => [s.id, `${s.name} (${s.pts})`]), m.sketch, v => { m.sketch = +v; }).title = '이 스케치의 점과 원의 가운데마다 구멍을 냅니다';
        else toSelect(sc, [[0, 'No selection']], 0, () => {}).title = '점(Point)이나 원을 그린 스케치가 없습니다. 스케치에서 구멍 자리에 점을 찍으세요';
        const x = addNum(fs, 'hx', 'Position X', 'mm'), y = addNum(fs, 'hy', 'Position Y', 'mm');
        x.closest('.f').hidden = y.closest('.f').hidden = m.mode !== 'xy';
        bindNum(x, m, 'x', -10000, 10000, 1); bindNum(y, m, 'y', -10000, 10000, 1);
      },
      // 창을 연 채 3D 에서 면(또는 점)을 찍으면 그 점이 자리, 점·원이 있는 스케치의 선을 찍으면 Positioning Sketch
      pick(d, m, p) {
        if (!holeAt()) return;
        const xyz = [p.a, p.p].find(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));
        if (p.kind === 'face' && m.mode === 'sketch') return `Support face = ${p.name || '찍은 면'} (스케치의 점을 이 면에 내려 구멍을 냅니다)`;   // Positioning Sketch 일 때 면을 찍으면 받침 면만 바뀜
        // 솔리드 꼭짓점, GSD 점, 스케치에서 찍은 점(sketch_point)도 자리. 스케치 점은 그 스케치 전체를 Positioning Sketch 로 쓸 수도 있다
        if (p.kind === 'sketch_point' && p.sketch && m.mode === 'sketch') { const s = skAll().find(x => x.id === p.sketch && x.pts > 0); if (s) { m.sketch = s.id; return `Positioning Sketch = ${s.name}`; } }
        if ((p.kind === 'face' || p.kind === 'point' || p.kind === 'vertex' || p.kind === 'sketch_point') && xyz) { m.at = xyz.map(Number); m.mode = 'pick'; return `자리 = ${m.at.map(v => v.toFixed(2)).join(', ')}${p.kind === 'face' ? '' : ` (${p.name || '점'})`}`; }
        if (p.kind === 'sketch_line') { const s = skAll().find(x => x.id === p.sketch && x.pts > 0); if (s) { m.sketch = s.id; m.mode = 'sketch'; return `Positioning Sketch = ${s.name}`; } }
      },
      ok: m => {
        if (bad(m.diameter, 1, 200)) return 'Diameter 는 1 ~ 200 mm';
        if (bad(m.depth, 1, 500)) return 'Depth 는 1 ~ 500 mm';
        const isCounter = m.holeType !== 'Simple' || m.threaded;
        if (m.holeType !== 'Simple' && !(m.headDiam > m.diameter)) return '카운터보어·접시머리 지름은 기본 구멍 지름보다 커야 합니다';
        if (m.bottom === 'v' && bad(m.pointAngle, 30, 179)) return '드릴 끝 각도는 30 ~ 179°';
        // bottom·point_angle: 드릴 끝 원뿔 (엔진이 받으면 모양에 반영, 지금 엔진은 평평한 바닥)
        const a = { diameter: m.diameter, depth: m.depth, bottom: m.bottom, point_angle: m.bottom === 'v' ? m.pointAngle : 0 }, at = holeAt();
        if (isCounter && at) {
          const ca = {
            ...a,
            at: m.mode === 'pick' ? m.at : undefined,
            sketch: m.mode === 'sketch' ? m.sketch : undefined,
            countersunk: m.holeType === 'Countersunk',
            head_diam: m.holeType === 'Simple' ? 0 : m.headDiam,
            head_depth: m.headDepth || 5,
            head_angle: m.headAngle || 90,
            threaded: !!m.threaded,
            thread_desc: m.threaded ? metric(m.threadDesc).desc : '',
          };
          // 나사 규격 칸 (엔진이 저장·3D 표시·도면 표기에 쓸 값. 지금 엔진은 thread_desc 만 저장)
          if (m.threaded) { const s = metric(m.threadDesc); Object.assign(ca, { thread_d: s.d, thread_pitch: s.p, thread_depth: Math.min(m.threadDepth || s.d * 1.5, m.depth) }); }
          if (m.mode === 'pick' && !m.at) return '3D 에서 구멍을 낼 자리(솔리드의 면)를 찍으세요';
          if (m.mode === 'sketch' && !m.sketch) return '점(Point)이나 원을 그린 스케치가 없습니다';
          return ['ApplyCounterHole', ca];
        }
        if (m.mode === 'pick') return m.at ? ['ApplyHole', { ...a, at: m.at }] : '3D 에서 구멍을 낼 자리(솔리드의 면)를 찍으세요. 또는 Positioning 을 바꾸세요';
        if (m.mode === 'sketch') return m.sketch ? ['ApplyHole', { ...a, sketch: m.sketch }] : '점(Point)이나 원을 그린 스케치가 없습니다';
        if (m.mode === 'center' && at) return ['ApplyHole', a];
        if (m.mode === 'xy' && (bad(m.x, -10000, 10000) || bad(m.y, -10000, 10000))) return 'Position X·Y 를 넣으세요';
        return ['ApplyHoleToActive', { ...a, four_corners: m.mode === 'four', x: m.mode === 'xy' ? m.x || 0 : 0, y: m.mode === 'xy' ? m.y || 0 : 0 }];
      },
    },
    pd_rib: sweep('ApplyRib'),
    pd_slot: sweep('ApplySlot'),
    pd_thickness: {
      solid: true,
      init: (_, ed) => ({ t: (ed && ed.v && ed.v.t) ?? 2, hasFaces: !!(ed && ed.v && ed.v.hasFaces) }),
      dec(d, m) {
        bindNum(ctl(d, 'Default thickness'), m, 't', -200, 200, 0.5);
        info(ctl(d, 'Default thickness faces'), faceOr(m.hasFaces ? '기존 선택한 면 (바꾸려면 3D 에서 새 면 클릭)' : 'No selection'), '창을 연 채로 3D 에서 솔리드의 평면 면을 찍으세요. 양수 = 바깥으로, 음수 = 안으로. 컵 바닥에 벽보다 큰 값을 주면 바닥 꼴 그대로 위로 돋습니다(양각)');
        info(ctl(d, 'Other thickness faces'), 'No selection', '면마다 다른 두께는 엔진에 아직 없습니다');
      },
      pick(d, m, p) { if (p.kind === 'face') return `Default thickness faces = ${p.name || '찍은 면'}`; },
      ok: m => {
        if (bad(m.t, -200, 200) || m.t === 0) return 'Default thickness 는 0 이 아닌 -200 ~ 200 mm';
        if (!(P && P.thickness)) return '엔진에 아직 없습니다 (새 엔진이 실리면 됩니다)';
        if (!P.selFace && !m.hasFaces) return '두께를 줄 면을 3D 에서 먼저 찍으세요';
        return ['ApplyThickness', { thickness: m.t }];
      },
    },
    pd_combine: {
      init: (_, ed) => {
        if (ed && ed.v) return { first: ed.v.first || 0, second: ed.v.second || 0 };
        const c = skClosed(), pf = P && P.profile, a = (pf && c.find(x => x.id === pf.id)) || c[c.length - 2] || c[0], b = c.filter(x => !a || x.id !== a.id).pop();
        return { first: a ? a.id : 0, second: b ? b.id : 0 };
      },
      dec(d, m) {
        const c = skClosed(), again = () => this.dec(d, m), why = '닫힌 윤곽 스케치가 서로 다른 평면에 둘 필요합니다';
        [['First component', 'first', 'second'], ['Second component', 'second', 'first']].forEach(([g, k, o]) => {
          const fs = group(d, g); if (!fs) return;
          const r = row(fs, 'Profile') || fs.querySelector(`[data-px="${k}"]`); if (r) r.dataset.px = k;
          const pc = r && r.querySelector('input, select'), l = c.filter(x => x.id !== m[o]);
          if (pc && l.length) toSelect(pc, (m[k] ? [] : [[0, 'No selection']]).concat(l.map(x => [x.id, x.name])), m[k], v => { m[k] = +v; again(); }).title = '목록에서 고르거나, 이 칸을 누른 뒤 3D 에서 스케치 선을 찍으세요';
          else info(pc, 'No selection', why);
          const n = ctl(fs, 'Normal to profile'); if (n) { on(n); n.checked = true; n.onclick = e => { e.preventDefault(); say('Combine : 지금 엔진은 윤곽 평면에 수직인 방향만 됩니다'); }; }
          info(ctl(fs, 'Direction'), 'Normal to profile', '지금 엔진은 윤곽 평면에 수직인 방향만 됩니다');
        });
      },
      // Second 칸을 눌러 둔 채 찍으면 둘째, 그 밖에는 첫째(첫째가 이미 그 스케치면 둘째)
      pick(d, m, p, focus) {
        if (p.kind !== 'sketch_line') return;
        const s = skClosed().find(x => x.id === p.sketch); if (!s) return '닫힌 윤곽이 있는 스케치를 찍으세요';
        const k = focus === 'second' || (focus !== 'first' && m.first && m.first !== s.id && !m.second) ? 'second' : 'first', o = k === 'first' ? 'second' : 'first';
        m[k] = s.id; if (m[o] === s.id) m[o] = 0; return `${k === 'first' ? 'First' : 'Second'} component Profile = ${s.name}`;
      },
      ok: m => {
        if (!m.first || !m.second || m.first === m.second) return '닫힌 윤곽 스케치를 서로 다른 것으로 둘 고르세요';
        if (!(P && P.combine)) return '엔진에 아직 없습니다 (새 엔진이 실리면 됩니다)';
        return ['ApplyCombine', { first: m.first, second: m.second }];
      },
    },
    // Multi-sections Solid · Removed Multi-sections Solid (36번 04 p.128): Section 목록(번호 · 윤곽 · Closing Point) + Guides 목록.
    // Closing Point = 고른 줄의 윤곽에서 3D 로 찍은 점(스케치 선의 가까운 끝, GSD 점). Spine·Coupling 은 엔진에 아직 없음
    pd_multi_sections_solid: msolid(false),
    pd_removed_multi_sections: msolid(true),
    pd_stiffener: {
      init: (_, ed) => {
        // mode: From side(스케치 평면 안에서 벽까지 채움) / From top(스케치 평면에서 수직으로 벽까지)
        // neutral: 두께를 스케치 선 양쪽 반씩(Neutral fiber). 끄면 Thickness1 한쪽(+ Thickness2 반대쪽), flip 은 두께 쪽 뒤집기
        const more = v => ({ mode: (v && v.mode) || 'side', neutral: v && 'neutral' in v ? !!v.neutral : true, t2: (v && v.t2) || 0, flip: !!(v && v.flip) });
        if (ed && ed.v) return Object.assign({ sketch: ed.v.sketch || 0, t: ed.v.t || 5, reverse: !!ed.v.reverse }, more(ed.v));
        const l = skAll(), o = l.filter(s => s.closed === false), u = o.length ? o : l;
        return Object.assign({ sketch: u.length ? u[u.length - 1].id : 0, t: 5, reverse: false }, more(null));
      },
      dec(d, m) {
        const fs = group(d, 'Definition'), l = skAll();
        const again = () => this.dec(d, m), ready = !!(P && P.stiffenerEx), soon = '엔진 준비 중 — 지금은 From side, 양쪽 반씩(Neutral fiber)으로 만듭니다';
        const mc = ctl(d, 'Mode');
        if (mc) { const s = mc.dataset.st ? mc : toSelect(mc, [['side', 'From side'], ['top', 'From top']], m.mode, v => { m.mode = v; again(); }); s.dataset.st = '1'; s.value = m.mode; s.title = 'From side = 스케치 평면 안에서 두께를 주고 바디 벽까지 채움 · From top = 스케치 평면에 수직으로 바디까지 내림' + (ready ? '' : ' (' + soon + ')'); }
        const th = ctl(d, 'Thickness'); bindNum(th, m, 't', 0.5, 200, 0.5);
        const nf = ctl(d, 'Neutral fiber'); if (nf) { bindCk(nf, m, 'neutral', again); nf.title = '켜면 스케치 선 양쪽으로 반씩, 끄면 한쪽(Thickness1)과 반대쪽(Thickness2)'; }
        if (fs) {
          fs.querySelectorAll('[data-px="t2"],[data-px="flip"],[data-px="stnote"]').forEach(x => x.remove());
          const nrow = nf && nf.closest('label, .f');
          if (!m.neutral) {
            const t2 = addNum(fs, 't2', 'Thickness2 (반대쪽)', 'mm', nrow); bindNum(t2, m, 't2', 0, 200, 0.5);
            bindCk(addCk(fs, 'flip', '두께 쪽 뒤집기 (Reverse thickness side)', fs.querySelector('[data-px="t2"]')), m, 'flip');
          }
          if (!ready && (m.mode !== 'side' || !m.neutral)) addRow(fs, 'stnote', el('div', 'f', `<label style="color:#b45309">${esc(soon)}</label>`));
        }
        const r = row(d, 'Profile') || (fs && fs.querySelector('[data-px="profile"]')); if (r) r.dataset.px = 'profile';
        const c = r && r.querySelector('input, select');
        if (c && l.length) toSelect(c, l.map(s => [s.id, s.name]), m.sketch, v => { m.sketch = +v; }).title = '목록에서 고르거나 3D 에서 스케치 선을 찍으세요';
        else info(c, 'No selection', '먼저 보강살의 윤곽 선을 스케치로 그리세요');
        if (fs) bindCk(addCk(fs, 'rev', '채우는 방향 뒤집기 (Reverse Direction)'), m, 'reverse');
      },
      pick(d, m, p) { if (p.kind === 'sketch_line' && skAll().some(s => s.id === p.sketch)) { m.sketch = p.sketch; return `Profile = ${(p.name || '').split('\\')[0]}`; } },
      ok: m => {
        if (!m.sketch) return '먼저 보강살의 윤곽 선을 스케치로 그리세요';
        if (bad(m.t, 0.5, 200)) return 'Thickness 는 0.5 ~ 200 mm';
        if (!(P && P.stiffener)) return '엔진에 아직 없습니다 (엔진 작업 중)';
        if (!m.neutral && bad(m.t2, 0, 200)) return 'Thickness2 는 0 ~ 200 mm';
        // mode·neutral·thickness2·flip_side: 엔진 08ea0de 가 받음 (기획서 103, state.stiffenerEx)
        return ['ApplyStiffener', { sketch: m.sketch, thickness: m.t, reverse: m.reverse, mode: m.mode, neutral: !!m.neutral, thickness2: m.neutral ? 0 : m.t2, flip_side: !m.neutral && !!m.flip }];
      },
    },
    pd_shaft: revolve('ApplyShaft', true),
    pd_groove: revolve('ApplyGroove', false),
    pd_edge_fillet: edgeOp('ApplyFilletToActive', 'ApplyFilletEdges', 'Radius', 'radius', 'fillet', 5, 'Object(s) to fillet', '둥글립니다'),
    pd_chamfer: edgeOp('ApplyChamferToActive', 'ApplyChamferEdges', 'Length 1', 'size', 'chamfer', 4, 'Object(s) to chamfer', '45° 로 깎습니다'),
    // Draft Angle (36번 04 p.154): 기울일 면(Ctrl 여러 개)·중립면·당기는 방향을 3D·트리에서 고름. 미리보기·방향 화살표(누르면 뒤집기)
    // 대표님 12/02 "드래프트 기능 구현 안되는데" → 엔진 명령(각도만)을 쓰지 않고 part.rs 가 엔진 형식 PartOp::Draft 를 직접 짜서 넣음 (state.draftEx)
    pd_draft: {
      solid: true,
      init: (sp, ed) => {
        const v = (ed && ed.v) || {};
        return {
          angle: v.angle || sp.draft || 5, editId: ed ? ed.id : 0, reverse: false, propagate: true, target: 'faces',
          faces: Array.isArray(v.faces) ? v.faces.map((r, i) => ({ ref: r, name: `기존 면 ${i + 1}` })) : [],
          neutral: Array.isArray(v.neutral) ? { ref: v.neutral, name: '기존 중립면' } : null,
          pull: Array.isArray(v.pull) ? { vec: v.pull, name: '기존 방향' } : null,
        };
      },
      dec(d, m) {
        const rep = () => this.dec(d, m);
        // Draft Type: Variable 을 고르면 Variable Angle Draft 창으로
        const tr = row(d, 'Draft Type');
        if (tr) tr.querySelectorAll('input[type=radio]').forEach(r => { on(r); const isVar = /Variable/.test(tx(r.parentElement) || r.value || ''); r.checked = !isVar; r.onchange = () => { if (isVar && r.checked) { const x = d.querySelector('.dt button'); if (x) x.click(); setTimeout(() => window.openDlg('pd_variable_angle_draft'), 0); } }; });
        bindNum(ctl(d, 'Angle'), m, 'angle', 0.1, 60, 0.5);
        const mark = (r, key) => { if (!r) return; r.dataset.px = key; r.style.outline = m.target === key ? '2px solid #ff6a00' : ''; r.style.borderRadius = '3px';
          r.onclick = r.onfocusin = () => { if (m.target !== key) { m.target = key; d.querySelectorAll('[data-px=faces],[data-px=neutral],[data-px=pull]').forEach(x => { x.style.outline = x.dataset.px === key ? '2px solid #ff6a00' : ''; }); say(`Draft : 이제 3D·트리에서 고르면 ${{ faces: 'Face(s) to draft', neutral: 'Neutral Element', pull: 'Pulling Direction' }[key]} 칸에 들어갑니다`); } }; };
        // 기울일 면
        const fc = ctl(d, 'Face(s) to draft'), fr = row(d, 'Face(s) to draft');
        const fn = m.faces.length ? `${m.faces.length}개 면: ${m.faces.slice(0, 3).map(f => f.name).join(', ')}${m.faces.length > 3 ? ' …' : ''}${m.propagate ? ' + 접하는 면' : ''}` : '자동: 당기는 방향에 나란한 옆면 전부';
        info(fc, fn, '이 칸을 누른 뒤 3D 에서 옆면을 찍으면 그 면만 기울입니다 (Ctrl+클릭으로 여러 면, 원통은 한 조각만 찍어도 접하는 면 함께). 안 찍으면 옆면 전부');
        mark(fr, 'faces');
        const fs = fr && fr.closest('fieldset');
        if (fs) {
          const ck = addCk(fs, 'dprop', '접하는 면 함께 (Tangent propagation)', fr); bindCk(ck, m, 'propagate', rep);
          const cr = addRow(fs, 'dclear', el('div', 'f', '<label></label><button type="button" style="padding:1px 8px">고른 면 비우기 (Clear)</button>'), ck.closest('[data-px]'));
          cr.querySelector('button').onclick = e => { e.preventDefault(); m.faces = []; rep(); say('Draft : 고른 면을 비웠습니다 — 옆면 전부에 적용합니다'); };
        }
        // 중립면
        const planes = surfAll().filter(x => x.isPlane);
        const nr = row(d, 'Neutral Element'), nc = ctl(d, 'Neutral Element');
        if (nc) {
          const cur = !m.neutral ? 'auto' : m.neutral.plane ? 'pl' + m.neutral.plane : 'picked';
          const opts = [['auto', '자동: 당기는 방향으로 가장 낮은 면']].concat(planes.map(p => ['pl' + p.id, p.name]), cur === 'picked' ? [['picked', m.neutral.name]] : []);
          const s = toSelect(nc, opts, cur, val => { if (val === 'auto') m.neutral = null; else if (val.startsWith('pl')) { const p = planes.find(x => 'pl' + x.id === val); m.neutral = { plane: p.id, name: p.name }; } rep(); });
          s.title = '이 칸을 누른 뒤 3D 에서 면이나 평면을 찍거나 트리에서 평면을 고르세요. 면은 그 자리에서 기울기가 시작됩니다 (두께가 안 변하는 선)';
          stackMenu(s, ['plane'], it => { m.neutral = { plane: it.id, name: it.name }; rep(); });
        }
        mark(nr, 'neutral');
        // 당기는 방향
        const pr = row(d, 'Pulling Direction'), pc = ctl(d, 'Pulling Direction');
        if (pc) {
          const ax = { '+X': [1, 0, 0], '+Y': [0, 1, 0], '+Z': [0, 0, 1] };
          const cur = !m.pull ? 'auto' : m.pull.plane ? 'pl' + m.pull.plane : m.pull.vec && ax[m.pull.name] ? m.pull.name : 'picked';
          const opts = [['auto', m.neutral ? '자동: 중립면에 수직' : '자동: 첫 Pad 방향']].concat(Object.keys(ax).map(k => [k, `${k} 축`]), planes.map(p => ['pl' + p.id, `${p.name} 법선`]), cur === 'picked' ? [['picked', m.pull.name]] : []);
          const s = toSelect(pc, opts, cur, val => { if (val === 'auto') m.pull = null; else if (ax[val]) m.pull = { vec: ax[val], name: val }; else if (val.startsWith('pl')) { const p = planes.find(x => 'pl' + x.id === val); m.pull = { plane: p.id, name: p.name }; } rep(); });
          s.title = '이 칸을 누른 뒤 3D 에서 면(법선)·모서리·평면을 찍거나 트리에서 평면·축을 고르세요. 3D 의 주황 화살표를 누르면 뒤집힙니다';
          stackMenu(s, ['line', 'plane'], it => { m.pull = it.t === 'plane' || /Plane/i.test(it.name || '') ? { plane: it.id, name: it.name } : { line: it.p && it.p.length === 2 ? it.p : null, lineId: it.id, name: it.name }; rep(); });
          if (pr && pr.closest('fieldset')) bindCk(addCk(pr.closest('fieldset'), 'drev', '방향 뒤집기 (Reverse Direction)', pr), m, 'reverse', rep);
        }
        mark(pr, 'pull');
        if (!(P && P.draftEx)) info(fc, solidName() + ' 옆면', '이 판의 엔진은 옆면 전체에 한 각도만 적용합니다');
      },
      pick(d, m, p) {
        if (!p) return;
        const ent = p.kind === 'face' && p.feature ? { feature: p.feature, face: p.face, name: p.name || `Face.${p.face}` } : null;
        const t = p.kind === 'plane' && m.target === 'faces' ? 'neutral' : m.target;   // 기울일 면 칸에서 평면을 찍으면 중립면으로
        if (t === 'faces' && ent) {
          let list = m.faces.filter(f => !f.ref);   // 고치는 중 "기존 면"은 새로 찍으면 바뀜
          const i = list.findIndex(f => f.feature === ent.feature && f.face === ent.face);
          if (p.add) { if (i >= 0) list.splice(i, 1); else list.push(ent); } else list = [ent];
          m.faces = list;
          return `Face(s) to draft = ${m.faces.length}개 면`;
        }
        if (t === 'neutral' && (ent || (p.kind === 'plane' && p.feature))) {
          m.neutral = ent || { plane: p.feature, name: p.name }; m.target = 'faces';
          return `Neutral Element = ${m.neutral.name} (다음 찍기는 Face(s) to draft)`;
        }
        if (t === 'pull') {
          if (ent) m.pull = ent;
          else if (p.kind === 'plane' && p.feature) m.pull = { plane: p.feature, name: p.name };
          else if (Array.isArray(p.a) && Array.isArray(p.b)) m.pull = { line: [p.a, p.b], name: p.name || '찍은 모서리' };
          else return;
          m.target = 'faces'; m.reverse = false;
          return `Pulling Direction = ${m.pull.name} (다음 찍기는 Face(s) to draft)`;
        }
      },
      sel(m, was) {
        if (!P || P.selId == null || P.selId === was.selId || m.target === 'faces') return;
        const s = surfAll().find(x => x.id === P.selId && x.isPlane); if (!s) return;
        if (m.target === 'neutral') m.neutral = { plane: s.id, name: s.name }; else m.pull = { plane: s.id, name: s.name };
        const k = m.target; m.target = 'faces';
        return `${k === 'neutral' ? 'Neutral Element' : 'Pulling Direction'} = ${s.name}`;
      },
      ok: m => {
        if (!(P && P.draftEx)) return bad(m.angle, 0.5, 30) ? 'Angle 은 0.5 ~ 30°' : ['ApplyDraftToActive', { angle_deg: m.angle }];
        if (bad(m.angle, 0.1, 60)) return 'Angle 은 0.1 ~ 60°';
        const one = x => (!x ? null : x.ref ? x.ref : x.plane ? { plane: x.plane } : x.vec ? x.vec : x.line ? { line: x.line } : x.feature ? { feature: x.feature, face: x.face } : null);
        if (m.pull && m.pull.lineId && !m.pull.line) return 'Pulling Direction: 만든 선의 끝점을 읽지 못했습니다 — 3D 에서 모서리를 찍으세요';
        return ['PartDraftEx', { edit: m.editId || 0, angle_deg: m.angle, faces: m.faces.map(one), neutral: one(m.neutral), pull: one(m.pull), reverse: !!m.reverse, propagate: !!m.propagate }];
      },
    },
    // Variable Angle Draft (36번 04 Part Design, 기획서 93): 찍은 평평한 옆면을, 바깥에서 볼 때 왼쪽 끝 → 오른쪽 끝으로 각이 변하게 기울임
    pd_variable_angle_draft: {
      solid: true,
      init: (_, ed) => ({ a0: (ed && ed.v && ed.v.angle_start) ?? 5, a1: (ed && ed.v && ed.v.angle_end) ?? 15, editing: !!ed }),
      dec(d, m) {
        bindNum(ctl(d, 'Angle'), m, 'a0', 0, 60, 0.5); bindNum(ctl(d, 'End angle'), m, 'a1', 0, 60, 0.5);
        info(ctl(d, 'Face(s) to draft'), faceOr(m.editing ? '기존 면 유지 (새 면을 찍으면 변경)' : '3D 에서 평평한 옆면을 찍으세요'), '기울일 평평한 옆면 하나를 3D 에서 찍습니다. 바깥에서 볼 때 왼쪽 끝이 Angle, 오른쪽 끝이 End angle 입니다');
        info(ctl(d, 'Neutral element'), '아랫면 (자동)', '중립면은 엔진이 기울일 면과 만나는 아랫면으로 잡습니다');
        info(ctl(d, 'Pulling direction'), '중립면에 수직 (자동)', '뽑는 방향은 중립면에 수직입니다');
      },
      pick(d, m, p) { if (p.kind === 'face') return `Face to draft = ${p.name || '찍은 면'}`; },
      ok: m => {
        if (bad(m.a0, 0, 60) || bad(m.a1, 0, 60)) return 'Angle 은 0 ~ 60°';
        if (!m.editing && !(P && P.selFace)) return '3D 에서 기울일 평평한 옆면을 먼저 찍으세요';
        return ['ApplyVariableDraft', { angle_start: m.a0, angle_end: m.a1 }];
      },
    },
    // PowerCopy (36번 04 Part Design, 기획서 94): 고른 피처들을 틀로 기억(형상은 안 바뀜) → 다른 면·자리에 다시 넣기
    pd_powercopy_create: {
      noPreview: true,
      init: () => {
        const sel = new Set([...((window.SW && SW.selection && SW.selection()) || []).map(s => s.id), ...((P && P.selIds) || []), ...(P && P.selId != null ? [P.selId] : [])].filter(x => typeof x === 'number'));
        return { pick: pcCands().filter(c => sel.has(c.id)).map(c => c.id) };
      },
      dec(d, m) {
        const body = d.querySelector('.db'); if (!body) return;
        let wrap = body.querySelector('[data-pc-wrap]');
        if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.pcWrap = '1'; body.append(wrap); }
        const cs = pcCands();
        wrap.innerHTML = `<fieldset><legend>파워카피에 담을 피처 (Components)</legend>` +
          (cs.length ? cs.map(c => `<label class="ck"><input type="checkbox" data-id="${c.id}" ${m.pick.includes(c.id) ? 'checked' : ''}>${esc(c.label)}</label>`).join('')
            : '<div class="f">담을 피처가 없습니다. Hole·Pocket·Fillet 등을 먼저 만드세요</div>') +
          `<div class="f" style="opacity:.75">트리에서 Ctrl 로 고르고 창을 열면 미리 체크됩니다. Hole·Pocket·Shaft/Groove·Rib/Slot·Stiffener·Fillet·Chamfer·Draft·Shell·Thickness·Remove Face·Thread 를 담을 수 있습니다 (Pad·Mirror·Pattern 은 안 됨). 형상은 바뀌지 않고 트리에 PowerCopy 가 생깁니다</div></fieldset>`;
        wrap.querySelectorAll('input[data-id]').forEach(i => { i.onchange = () => { const id = +i.dataset.id; m.pick = i.checked ? [...new Set([...m.pick, id])] : m.pick.filter(x => x !== id); }; });
      },
      ok: m => {
        if (!(P && P.powerCopy)) return '엔진에 아직 없습니다 (새 엔진이 실리면 됩니다)';
        if (!m.pick.length) return '담을 피처를 하나 이상 체크하세요';
        return ['CreatePowerCopy', { features: m.pick }];
      },
    },
    pd_powercopy_instantiate: {
      solid: true, noEdit: true,
      init: (_, ed) => {
        const list = pcList(), v = ed && ed.v;
        const sel = (P && P.selId != null && list.find(x => x.id === P.selId)) || null;
        return { pc: (v && v.powercopy) || (sel && sel.id) || (list.length ? list[list.length - 1].id : 0), names: (v && v.names) || null, at: null, atName: '', angle: 0 };
      },
      dec(d, m) {
        const body = d.querySelector('.db'); if (!body) return;
        let wrap = body.querySelector('[data-pci-wrap]');
        if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.pciWrap = '1'; body.append(wrap); }
        const list = pcList();
        wrap.innerHTML = `<fieldset><legend>파워카피 넣기 (Insert Object)</legend>` +
          `<div class="f"><label>Reference</label><select data-k="pc">` +
          (list.length ? list.map(x => `<option value="${x.id}" ${x.id === m.pc ? 'selected' : ''}>${esc(x.label)}</option>`).join('') : '<option value="0">PowerCopy 없음</option>') + `</select></div>` +
          (m.names && m.names.length ? `<div class="f" style="opacity:.75">담긴 피처: ${esc(m.names.join(', '))}</div>` : '') +
          `<div class="f"><label>Position</label><span data-k="at">${esc(m.at ? (m.atName || '찍은 자리') + ` (${m.at.map(n => (+n).toFixed(1)).join(', ')})` : '3D 에서 면이나 점을 찍으세요 (안 찍으면 고른 면 가운데)')}</span></div>` +
          `<div class="f"><label>Angle</label><input type="number" data-k="ang" min="-360" max="360" step="5" value="${m.angle}"><span class="u">deg</span></div>` +
          `<div class="f" style="opacity:.75">면 법선을 축으로 Angle 만큼 돌려 넣습니다. 스케치 점도 자리로 쓸 수 있습니다</div></fieldset>`;
        wrap.querySelector('[data-k="pc"]').onchange = e => { m.pc = +e.target.value; m.names = null; };
        wrap.querySelector('[data-k="ang"]').oninput = e => { m.angle = +e.target.value || 0; };
      },
      pick(d, m, p) {
        if (p && Array.isArray(p.a) && p.a.length === 3 && /^(face|point|vertex|sketch_point)$/.test(p.kind)) {
          m.at = p.a.map(Number); m.atName = p.name || p.kind; this.dec(d, m); return `Position = ${m.atName}`;
        }
      },
      ok: m => {
        if (!(P && P.powerCopy)) return '엔진에 아직 없습니다 (새 엔진이 실리면 됩니다)';
        if (!m.pc) return 'Reference 에서 넣을 PowerCopy 를 고르세요 (먼저 PowerCopy Creation)';
        if (bad(m.angle, -360, 360)) return 'Angle 은 -360 ~ 360°';
        if (!m.at && !(P && P.selFace)) return '3D 에서 넣을 면이나 점을 찍으세요';
        return ['InstantiatePowerCopy', { powercopy: m.pc, at: m.at, angle_deg: m.angle }];
      },
    },
    // Draft Reflect Line (36번 04, 기획서 93): 찍은 둥근 면(원통)의 반사선에서 Angle 로 접하는 평면을 분할면까지 내려 채움
    pd_draft_reflect_line: {
      solid: true,
      init: (_, ed) => ({ angle: (ed && ed.v && ed.v.angle) || 5, both: !!(ed && ed.v && ed.v.both_sides), parting: (ed && ed.v && ed.v.parting) || 0, usePart: !!(ed && ed.v && ed.v.parting), editing: !!ed }),
      dec(d, m) {
        bindNum(ctl(d, 'Angle'), m, 'angle', 0.5, 80, 0.5);
        info(ctl(d, 'Face(s) to draft'), faceOr(m.editing ? '기존 면 유지 (새 면을 찍으면 변경)' : '3D 에서 둥근 면(원통)을 찍으세요'), '반사선을 낼 둥근 면을 3D 에서 찍습니다');
        bindCk(ctl(d, 'Define parting element'), m, 'usePart');
        const pls = surfAll().filter(x => x.isPlane), pe = ctl(d, 'Parting element');
        if (pe) toSelect(pe, [['0', '축을 지나는 평면 (자동)'], ...pls.map(x => [String(x.id), x.name])], String(m.parting || 0), v => { m.parting = +v; m.usePart = m.parting > 0; this.dec(d, m); });
        bindCk(ctl(d, 'Both sides'), m, 'both');
      },
      pick(d, m, p) {
        if (p.kind === 'plane' && p.feature) { m.parting = p.feature; m.usePart = true; return `Parting element = ${p.name}`; }
        if (p.kind === 'face') return `Face to draft = ${p.name || '찍은 면'}`;
      },
      ok: m => {
        if (bad(m.angle, 0.01, 80)) return 'Angle 은 0.01 ~ 80°';
        if (!m.editing && !(P && P.selFace)) return '3D 에서 둥근 면(원통)을 먼저 찍으세요';
        return ['ApplyDraftReflectLine', { angle_deg: m.angle, both_sides: !!m.both, parting: (m.usePart && m.parting) || null }];
      },
    },
    pd_shell: {
      solid: true,
      init: (sp, ed) => ({ t: (ed && ed.v && ed.v.t) || sp.shell || 6, propagate: ed && ed.v && 'propagate' in ed.v ? !!ed.v.propagate : true }),
      dec(d, m) {
        bindNum(ctl(d, 'Default inside thickness'), m, 't', 1, 50, 0.5);
        info(ctl(d, 'Faces to remove'), faceCount(solidName() + ' 윗면 (수정 시 기존 열린 면 유지)', m.propagate), '3D 에서 면을 찍으면 그 면(Ctrl+클릭으로 여러 면), 안 찍으면 윗면(수정 시 기존 열린 면)을 열고 안쪽 두께만 남깁니다');
        const fs = d.querySelector('.db fieldset');
        if (fs) bindCk(addCk(fs, 'propagate', '접하는 면 함께 (Tangent propagation)'), m, 'propagate', () => this.dec(d, m));
      },
      // propagate (기획서 96): 고른 면에 매끈하게(접해) 이어진 면까지 함께 엶. 그렇게 비울 수 없으면 엔진이 고른 면만 엶
      ok: m => (bad(m.t, 1, 50) ? 'Default inside thickness 는 1 ~ 50 mm' : ['ApplyShellToActive', { thickness: m.t, propagate: !!m.propagate }]),
    },
    pd_split: {
      solid: true,
      init: (_, ed) => {
        const list = surfAll();
        if (ed && ed.v) return { cutter: ed.v.cutter || 0, keep_other: !!ed.v.keep_other };
        const selId = P && P.selId;
        const pre = list.find(s => s.id === selId) || list.filter(s => !s.isPlane).pop() || list.filter(s => s.isPlane && !/^(xy|yz|zx) plane$/i.test(s.name)).pop() || list[0];
        return { cutter: pre ? pre.id : 0, keep_other: false };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'), list = surfAll(), again = () => this.dec(d, m);
        const r = row(d, 'Splitting element') || (fs && fs.querySelector('[data-px="cutter"]'));
        if (r) r.dataset.px = 'cutter';
        const c = r && r.querySelector('input, select');
        if (c && list.length) {
          stackMenu(Object.assign(toSelect(c, (m.cutter ? [] : [[0, '분할할 평면 · 서피스 선택...']]).concat(list.map(s => [s.id, `${s.name} (${s.isPlane ? '평면' : '서피스'})`])), m.cutter, v => { m.cutter = +v; again(); }),
            { title: '솔리드를 자를 기준 평면(xy/yz/zx · Plane.N) 또는 GSD 서피스를 고르거나 3D 화면에서 클릭하세요' }), ['plane'], it => { m.cutter = it.id; again(); setTimeout(again, 400); });
        } else {
          info(c, '선택 가능한 평면·서피스 없음', '먼저 기준 평면이나 GSD 서피스를 만드세요');
        }
        if (fs) {
          const ko = addCk(fs, 'keep_other', '반대쪽 남기기 (Keep other side)');
          bindCk(ko, m, 'keep_other');
        }
        const h = ctl(d, 'Auto-hide splitting surface (No-Show)');
        if (h) { on(h); h.checked = false; }
      },
      pick(d, m, p) {
        if ((p.kind === 'plane' || p.kind === 'face') && p.feature && surfAll().some(s => s.id === p.feature)) {
          m.cutter = p.feature;
          const found = surfAll().find(s => s.id === p.feature);
          return `분할 기준 = ${found ? found.name : p.name}`;
        }
      },
      // 트리(또는 3D)에서 평면·서피스를 고르면 Splitting element 를 바꿈
      sel(m, was) {
        const list = surfAll();
        let s = P && P.selId != null && P.selId !== was.selId ? list.find(x => x.id === P.selId) : null;
        if (!s && P && P.selPlane && P.selPlane !== was.selPlane) s = list.find(x => x.name.toLowerCase() === `${String(P.selPlane).toLowerCase()} plane`);
        if (s && s.id !== m.cutter) { m.cutter = s.id; return `분할 기준 = ${s.name}`; }
      },
      ok: m => (!m.cutter ? '분할 기준이 될 평면이나 서피스를 선택하세요' : ['ApplyPartSplit', { cutter: m.cutter, keep_other: !!m.keep_other }]),
    },
    pd_thick_surface: {
      init: (_, ed) => {
        const onlySurf = surfAll().filter(s => !s.isPlane);
        if (ed && ed.v) {
          return {
            surface: ed.v.surface || 0,
            t1: ed.v.first_offset ?? ed.v.t ?? 5,
            t2: ed.v.second_offset ?? 0,
            reverse: !!ed.v.reverse,
          };
        }
        const selId = P && P.selId;
        const pre = onlySurf.find(s => s.id === selId) || onlySurf[onlySurf.length - 1];
        return { surface: pre ? pre.id : 0, t1: 5, t2: 0, reverse: false };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'), onlySurf = surfAll().filter(s => !s.isPlane), again = () => this.dec(d, m);
        bindNum(ctl(d, 'First Offset'), m, 't1', 0, 500, 0.5);
        const s2 = ctl(d, 'Second Offset') || (fs && addNum(fs, 't2', 'Second Offset', 'mm'));
        if (s2) bindNum(s2, m, 't2', 0, 500, 0.5);
        const r = row(d, 'Object to offset') || (fs && fs.querySelector('[data-px="surf"]'));
        if (r) r.dataset.px = 'surf';
        const c = r && r.querySelector('input, select');
        if (c && onlySurf.length) {
          toSelect(c, (m.surface ? [] : [[0, '두께를 줄 서피스 선택...']]).concat(onlySurf.map(s => [s.id, s.name])), m.surface, v => { m.surface = +v; again(); })
            .title = '두께를 부여할 GSD 서피스(Extrude · Sweep · Fill · Multi-sections Surface 등)를 고르거나 3D 에서 클릭하세요';
        } else {
          info(c, '만들어진 서피스가 없습니다', '먼저 GSD 작업대에서 Extrude · Sweep · Fill · Multi-sections Surface 등으로 서피스를 만든 뒤 실행하세요');
        }
        const rev = ctl(d, 'Reverse Direction') || (fs && addCk(fs, 'rev_ts', '방향 반전 (Reverse Direction)'));
        if (rev) bindCk(rev, m, 'reverse');
      },
      pick(d, m, p) {
        if (p.kind === 'face' && p.feature && surfAll().some(s => !s.isPlane && s.id === p.feature)) {
          m.surface = p.feature;
          const found = surfAll().find(s => s.id === p.feature);
          return `오프셋 대상 서피스 = ${found ? found.name : p.name}`;
        }
      },
      ok: m => {
        if (!m.surface) return '두께를 줄 서피스가 없습니다 — 먼저 GSD 서피스를 만들고 선택하세요';
        if (bad(m.t1, 0, 500) || bad(m.t2, 0, 500) || m.t1 + m.t2 <= 0) return 'First Offset + Second Offset 합계 두께는 0 보다 커야 합니다';
        return ['ApplyThickSurface', { surface: m.surface, first_offset: m.t1, second_offset: m.t2, reverse: !!m.reverse }];
      },
    },
    pd_remove_face: {
      solid: true,
      // 대표님 12/02: CATIA 처럼 고른 면만 지움(Ctrl+클릭으로 바닥·옆면 함께). 접하는 면 함께는 골라서 켬
      init: (_, ed) => ({ editing: !!(ed && ed.v), propagate: ed && ed.v && 'propagate' in ed.v ? !!ed.v.propagate : false }),
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'); if (!fs) return;
        const c = ctl(d, 'Faces to remove');
        info(c, faceCount('3D 화면에서 지울 구멍 벽·바닥·포켓·필렛 면을 클릭하세요', m.propagate), '구멍(Hole)의 원통 안쪽 벽이나 바닥 면을 클릭하고 확인을 누르면 구멍 전체가 깔끔하게 메워져 사라집니다 (Ctrl+클릭 다중 면 선택 가능)');
        bindCk(addCk(fs, 'propagate', '접하는 면 함께 (Tangent propagation)'), m, 'propagate', () => this.dec(d, m));
      },
      pick(d, m, p) {
        if (p.kind === 'face') return `제거할 면 선택됨 = ${p.name || '찍은 면'} (Ctrl+클릭으로 여러 면 추가 가능)`;
      },
      ok: m => {
        if (!(P && P.selFace)) return '먼저 3D 화면에서 제거할 구멍 안쪽 면·포켓·필렛·챔퍼 면을 클릭하세요';
        return ['RemoveFace', { propagate: !!m.propagate }];
      },
    },
    pd_mirror: {
      solid: true, quiet: true,
      init: (_, ed) => ({ plane: (ed && ed.v && ed.v.plane) || (P && P.selPlane) || 'YZ' }),
      dec(d, m) {
        const c = ctl(d, 'Mirroring element'); if (c) toSelect(c, [['YZ', 'yz plane'], ['ZX', 'zx plane'], ['XY', 'xy plane']], m.plane, v => { m.plane = v; });
        info(ctl(d, 'Object to mirror'), solidName(), '지금 엔진: 솔리드 전체를 기준 평면에 대칭 복사합니다');
      },
      sel(m, was) { if (P && P.selPlane && P.selPlane !== was.selPlane) { m.plane = P.selPlane; return `Mirroring element = ${P.selPlane.toLowerCase()} plane`; } },
      pick(d, m, p) { const k = p.kind === 'plane' && /^(xy|yz|zx)\b/i.exec(p.name || ''); if (k) { m.plane = k[1].toUpperCase(); return `Mirroring element = ${p.name}`; } },
      ok: m => ['ApplyMirror', { plane: m.plane }],
    },
    // Rectangular · Circular Pattern (기획서 105, 대표님 12/02 "축을 임의로 잡을 수가 없어 XY 로 돼 있다, 방향도 고를 수 있어야"):
    // 방향 1·2 / 기준 축 = X·Y·Z 축, 평면(법선), 트리의 선·평면, 3D 에서 찍은 모서리·면(원통면이면 그 축). 반대 방향 단추.
    // Object to Pattern = 트리에서 고른 피처들(Ctrl 로 여러 개). 비면 바로 앞 피처. 엔진이 옛 판이면(state.patternEx 없음) 예전처럼 솔리드 전체·고정 축
    pd_rect_pattern: patternDef(false),
    pd_circ_pattern: patternDef(true),
    // Boolean Operations (기획서 37·43): 첫 줄 = 더하거나 뺄 바디, 둘째 줄 = 대상 바디. PC 창과 같은 규칙
    pd_boolean: {
      init: (_, ed) => {
        const bodies = ((P && P.bodies) || []).filter(b => b.free), tools = bodies.filter(b => b.id !== 0);
        const has = id => tools.some(b => b.id === id);
        if (ed && ed.v) {
          preset = null;
          const ut = ed.v.op === 'UnionTrim';
          return { op: ut ? 'Union Trim' : ed.v.op || 'Add', tool: ed.v.tool || 0, target: ed.v.target || 0, bodies, tools, pair: true, exts: [], remove: ut ? ed.v.remove || [] : [], keep: ut ? ed.v.keep || [] : [] };
        }
        const pre = preset; preset = null;
        // 조립의 다른 파트 바디 (대표 12/03): 엔진이 준 목록(P.boolSources)을 Sub 목록에 함께 싣는다. 열쇠 = x:인스턴스:바디(all = 파트 전체)
        const xkey = e => `x:${e.instance}:${e.body == null ? 'all' : e.body}`, exts = [];
        ((P && P.boolSources) || []).forEach(s => {
          exts.push({ instance: s.instance, body: null, part: s.name, name: s.name + ' (파트 전체)' });
          (s.bodies || []).forEach(b => exts.push({ instance: s.instance, body: b.id, part: s.name, name: s.name + ' / ' + b.name }));
        });
        let ext = (pre && pre.ext) || null;
        if (ext) { const k = xkey(ext), e = exts.find(x => xkey(x) === k); if (e) ext = e; else exts.unshift(ext = Object.assign({}, ext, { name: (ext.name || 'Body') + ' (다른 파트)' })); }
        exts.forEach(e => { e.key = xkey(e); });
        const tool = ext ? ext.key : pre && has(pre.tool) ? pre.tool : P && has(P.selBody) ? P.selBody : P && has(P.inWorkBody) ? P.inWorkBody : tools.length ? tools[tools.length - 1].id : exts.length ? exts[0].key : 0;
        const pair = !!pre && (pre.target != null || !!ext) && pre.target !== tool && bodies.some(b => b.id === (pre.target == null ? (P && P.inWorkBody) || 0 : pre.target));
        const m = { op: (pre && pre.op) || (pre ? 'Add' : menuOp()), tool, target: pair ? (pre.target == null ? (P && P.inWorkBody) || 0 : pre.target) : (bodies.find(b => b.id !== tool) || { id: 0 }).id, bodies, tools, pair, exts };
        if (!tools.length && !exts.length) say('Boolean : 바디가 하나뿐입니다 — Insert > Body 로 바디를 더 만들고 그 안에 Pad 를 만드세요');
        return m;
      },
      dec(d, m) {
        const fs = group(d, 'Operation') || d.querySelector('.db fieldset'), again = () => DEF.pd_boolean.dec(d, m);   // 첫 번째에 legend 를 지우므로 두 번째부터는 fieldset 을 바로 찾는다
        const mark = (label, key, text) => { const r = (fs && fs.querySelector(`[data-px="${key}"]`)) || row(d, label); if (r) { const lb = r.querySelector('label'); r.dataset.px = key; if (tx(lb) !== text) { delete lb.dataset.en; lb.textContent = text; } } return r && r.querySelector('input, select'); };
        d.querySelector('.dt span').textContent = m.editTitle || (m.pair ? 'Boolean Operation' : m.op);
        const lg = fs && fs.querySelector('legend'); if (lg) lg.remove();
        const opRow = row(d, 'Operation Type'); if (opRow) opRow.remove();
        if (m.pair && fs) {
          const o = addRow(fs, 'op', el('div', 'f', '<label>Operation:</label><select>' + OPS.concat(['Union Trim']).map(k => `<option>${k}</option>`).join('') + '</select>'), null);
          if (o !== fs.firstElementChild) fs.prepend(o);
          const os = on(o.querySelector('select')); os.value = m.op; os.onchange = () => { m.op = os.value; again(); };
        }
        d.querySelectorAll('.bt button').forEach(b => { if (tx(b) === 'Preview') b.remove(); });
        const t = mark('Operand Body', 'tool', m.pair ? 'Sub (들어갈 바디):' : m.op + ':'), g = mark('To / After (Target)', 'target', m.pair ? 'Main (대상 바디):' : m.op === 'Remove' ? 'From:' : 'To:'), list = a => (a.length ? a.map(b => [b.id, b.name]) : [[0, 'No selection']]);
        const extOpt = m.exts.map(e => [e.key, e.name]);
        if (t) toSelect(t, m.tools.filter(b => b.id !== m.target).map(b => [b.id, b.name]).concat(extOpt).concat(extOpt.length || m.tools.length ? [] : [[0, 'No selection']]), m.tool, v => { m.tool = /^x:/.test(v) ? v : +v; again(); });
        if (t) t.title = m.exts.length ? '이 파트의 바디, 또는 조립의 다른 파트 바디(조립 위치 그대로 당겨 옵니다)' : '이 파트의 바디 (조립 안에서 편집 중이면 다른 파트의 바디도 나옵니다)';
        if (g) toSelect(g, list(m.bodies.filter(b => b.id !== m.tool)), m.target, v => { m.target = +v; again(); });
        // 활성 칸 (기획서 60 A1): 칸을 누르면 그 칸이 활성(주황 테두리). 트리·3D 에서 바디(또는 그 형상)를 누르면 활성 칸에 들어간다
        m.field = m.field || 'tool';
        [['tool', t], ['target', g]].forEach(([k, c]) => { const now = fs && fs.querySelector(`[data-px="${k}"] select`); const x = now || c; if (!x) return; x.style.outline = m.field === k ? '2px solid #f97316' : ''; x.onfocus = x.onmousedown = () => { if (m.field !== k) { m.field = k; [['tool'], ['target']].forEach(([j]) => { const y = fs.querySelector(`[data-px="${j}"] select`); if (y) y.style.outline = j === k ? '2px solid #f97316' : ''; }); } }; });
        if (fs) { const a = addText(fs, 'after', 'After:'); on(a); a.value = (m.bodies.find(b => b.id === m.target) || { after: '' }).after; a.title = '불리언 결과가 놓이는 자리 (대상 바디의 마지막 형상 다음)'; }
        // Union Trim (기획서 110): 지울 조각의 면 / 남길 조각의 면. 칸을 누른 뒤 3D 에서 면을 찍는다 (다시 찍으면 빠짐, 오른쪽 단추 = 비우기)
        if (fs) fs.querySelectorAll('[data-px^="ut_"]').forEach(r => { if (m.op !== 'Union Trim') r.remove(); });
        if (m.op === 'Union Trim' && fs) {
          m.remove = m.remove || []; m.keep = m.keep || []; m.act = m.act || 'remove';
          const nm = f => (Array.isArray(f) ? `면 (${f.slice(0, 3).map(v => Math.round(v * 10) / 10).join(', ')})` : f.name || `Face.${f.face}`);
          [['remove', 'Faces to remove:', '지울 조각의 면'], ['keep', 'Faces to keep:', '남길 조각의 면']].forEach(([k, label, tip]) => {
            const c = addText(fs, 'ut_' + k, label); on(c); c.readOnly = true;
            c.value = m[k].length ? m[k].map(nm).join(', ') : m.act === k ? '3D 에서 면을 찍으세요' : 'No selection';
            c.style.outline = m.act === k ? '2px solid #f97316' : '';
            c.title = tip + ' — 이 칸을 누른 뒤 3D 에서 면을 찍습니다. 같은 면을 다시 찍으면 빠지고, 오른쪽 단추는 비우기. 둘 다 비우면 Add 와 같습니다' + (typeof m.tool === 'string' ? '. 당겨 올 다른 파트의 면도 찍을 수 있습니다' : '');
            c.onclick = () => { m.act = k; again(); };
            c.oncontextmenu = e => { e.preventDefault(); m[k] = []; again(); };
          });
        }
        if (m.pair && fs) {
          const w = addRow(fs, 'swap', el('div', 'f', '<label></label><button type="button">⇄ Main ↔ Sub 바꾸기</button>'), fs.querySelector('[data-px="target"]')).querySelector('button');
          const can = typeof m.tool !== 'string' && m.tools.some(b => b.id === m.target);
          w.disabled = !can; w.title = can ? '메인(대상)과 서브(들어갈 바디)를 서로 바꿉니다' : typeof m.tool === 'string' ? '다른 파트의 바디는 서브(들어갈 바디)로만 씁니다' : 'PartBody 는 다른 바디에 들어갈 수 없습니다';
          w.onclick = () => { const x = m.tool; m.tool = m.target; m.target = x; again(); };
        }
      },
      sel(m, was) {
        if (!P || P.selId == null || P.selId === was.selId || P.selBody == null) return;
        if (m.op === 'Union Trim' && P.selFaceName !== was.selFace) return;          // Union Trim 의 면 찍기와 겹치지 않게
        const b = P.selBody, nm = id => (m.bodies.find(x => x.id === id) || { name: 'Body' }).name, isTool = m.tools.some(x => x.id === b);
        if (!m.bodies.some(x => x.id === b)) return `${nm(b)} 은(는) 이미 다른 불리언에 들어가 있습니다`;
        if (m.field === 'target' || !isTool) {
          if (b === m.target) return;
          if (b === m.tool) { const o = m.tools.find(x => x.id !== b && x.id !== m.target); if (!o && !isTool) return; if (isTool && m.tools.some(x => x.id === m.target)) m.tool = m.target; else if (o) m.tool = o.id; else return `${nm(b)} 은(는) 지금 들어갈 바디입니다 — 다른 바디를 고르세요`; }
          m.target = b; return `대상 바디 = ${nm(b)}` + (m.field !== 'target' ? ' (PartBody 는 대상으로만 씁니다)' : '');
        }
        if (b === m.tool) return;
        if (b === m.target) m.target = (m.bodies.find(x => x.id !== b) || { id: 0 }).id;
        m.tool = b; m.field = 'target'; return `들어갈 바디 = ${nm(b)} — 이제 대상 바디를 누르거나 OK`;
      },
      pick(d, m, p) {
        if (m.op !== 'Union Trim' || !p || p.kind !== 'face') return;
        const k = m.act || 'remove', L = (m[k] = m[k] || []);
        // 조립의 다른 파트(배경) 면: link.rs 가 context:true 와 지금 파트 좌표의 점·법선(pa·pn)을 준다 (feature 는 없음)
        const bg = p.context && Array.isArray(p.pa) && Array.isArray(p.pn) && p.pa.length === 3 && p.pn.length === 3;
        if (!bg && (p.feature == null || p.face == null)) return;
        const key = bg ? `c:${p.instance}:${p.face}` : `f:${p.feature}:${p.face}`, i = L.findIndex(f => !Array.isArray(f) && f.key === key);
        if (i >= 0) L.splice(i, 1); else L.push(bg ? { key, six: p.pa.concat(p.pn), name: p.name || '다른 파트의 면' } : { key, feature: p.feature, face: p.face, name: p.name });
        DEF.pd_boolean.dec(d, m);
        return `Union Trim : ${k === 'remove' ? '지울' : '남길'} 조각의 면 ${L.length}개`;
      },
      ok: m => {
        if (typeof m.tool === 'string') {
          const c = window.PartDesign.extCmd || 'ApplyBooleanFromPart', x = m.exts.find(e => e.key === m.tool);
          if (!x) return '당겨 올 다른 파트의 바디를 고르세요';
          // 다른 파트 바디의 Union Trim (엔진 e431772): 면은 지금 파트 화면에서 찍은 것 → part.rs 가 점·법선으로 바꿔 ApplyUnionTrimFromPart 로
          if (m.op === 'Union Trim') return ['PartUnionTrimFrom', { target: m.target, instance: x.instance, body: x.body, remove: faces6(m.remove), keep: faces6(m.keep), snap: null }];
          return [c, { op: m.op, target: m.target, part: x.part, instance: x.instance, body: x.body, snap: null }];
        }
        if (!m.tools.length) return '바디가 하나뿐입니다 — Insert > Body 로 바디를 더 만들고 그 안에 Pad 를 만드세요';
        if (!m.tool || m.tool === m.target) return '대상 바디와 다른 바디를 고르세요';
        if (m.op === 'Union Trim') return ['PartUnionTrim', { op: 'UnionTrim', target: m.target, tool: m.tool, remove: faces6(m.remove), keep: faces6(m.keep), snap: null }];
        return ['ApplyBoolean', { op: m.op, target: m.target, tool: m.tool, snap: null }];
      },
    },
    pd_close_surface: {
      init: (_, ed) => {
        const onlySurf = surfAll().filter(s => !s.isPlane);
        if (ed && ed.v) return { surface: ed.v.surface || 0 };
        const selId = P && P.selId;
        const pre = onlySurf.find(s => s.id === selId) || onlySurf[onlySurf.length - 1];
        return { surface: pre ? pre.id : 0 };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'), onlySurf = surfAll().filter(s => !s.isPlane), again = () => this.dec(d, m);
        const r = row(d, 'Object to close') || (fs && fs.querySelector('[data-px="surf"]'));
        if (r) r.dataset.px = 'surf';
        const c = r && r.querySelector('input, select');
        if (c && onlySurf.length) {
          toSelect(c, (m.surface ? [] : [[0, '닫을 서피스 선택...']]).concat(onlySurf.map(s => [s.id, s.name])), m.surface, v => { m.surface = +v; again(); })
            .title = '열린 경계를 뚜껑으로 닫아 속이 꽉 찬 솔리드로 만들 GSD 서피스(원통 · 회전 · 스윕 · 돌출 등)를 선택하세요';
        } else {
          info(c, '만들어진 서피스가 없습니다', '먼저 GSD 작업대에서 원통 · 회전 · 돌출 등 열린 부피 서피스를 만든 뒤 실행하세요');
        }
      },
      pick(d, m, p) {
        if (p.kind === 'face' && p.feature && surfAll().some(s => !s.isPlane && s.id === p.feature)) {
          m.surface = p.feature;
          const found = surfAll().find(s => s.id === p.feature);
          return `닫을 대상 서피스 = ${found ? found.name : p.name}`;
        }
      },
      ok: m => {
        if (!m.surface) return '닫을 서피스를 먼저 선택하세요';
        return ['ApplyCloseSurface', { surface: m.surface }];
      },
    },
    pd_sew_surface: {
      init: (_, ed) => {
        const onlySurf = surfAll().filter(s => !s.isPlane);
        if (ed && ed.v) return { surface: ed.v.surface || 0, reverse: !!ed.v.reverse };
        const selId = P && P.selId;
        const pre = onlySurf.find(s => s.id === selId) || onlySurf[onlySurf.length - 1];
        return { surface: pre ? pre.id : 0, reverse: false };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'), onlySurf = surfAll().filter(s => !s.isPlane), again = () => this.dec(d, m);
        const r = row(d, 'Object to sew') || (fs && fs.querySelector('[data-px="surf"]'));
        if (r) r.dataset.px = 'surf';
        const c = r && r.querySelector('input, select');
        if (c && onlySurf.length) {
          toSelect(c, (m.surface ? [] : [[0, '꿰맬 서피스 선택...']]).concat(onlySurf.map(s => [s.id, s.name])), m.surface, v => { m.surface = +v; again(); })
            .title = '솔리드와 꿰매어 합치거나 자를 서피스를 고르거나 3D 에서 클릭하세요';
        } else {
          info(c, '만들어진 서피스가 없습니다', '먼저 GSD 서피스를 만든 뒤 실행하세요');
        }
        const rev = ctl(d, 'Reverse Direction') || (fs && addCk(fs, 'sew_rev', '방향 반전 (Reverse Direction)'));
        if (rev) bindCk(rev, m, 'reverse');
      },
      pick(d, m, p) {
        if (p.kind === 'face' && p.feature && surfAll().some(s => !s.isPlane && s.id === p.feature)) {
          m.surface = p.feature;
          return `꿰맬 서피스 = ${p.name || '선택한 서피스'}`;
        }
      },
      ok: m => {
        if (!m.surface) return '꿰맬 서피스를 먼저 선택하세요';
        return ['ApplySewSurface', { surface: m.surface, reverse: !!m.reverse }];
      },
    },
    pd_multi_pad: multiExtrude(false),
    pd_multi_pocket: multiExtrude(true),
    pd_drafted_filleted_pad: draftedFilleted(false),
    pd_drafted_filleted_pocket: draftedFilleted(true),
    pd_thin_pad: thinExtrude(false),
    pd_thin_pocket: thinExtrude(true),
    pd_var_fillet: {
      solid: true,
      init: (_, ed) => {
        const src = ed && ed.v ? (ed.v.edges || []) : ((P && P.selEdges) || []);
        const edges = src.filter(x => (Array.isArray(x.seg) && x.seg.length === 6) || (Array.isArray(x) && x.length === 6)).map((x, i) => ({
          feature: x.feature || (ed && ed.v && ed.v.tip) || 0,
          name: x.name || `Edge.${i + 1}`,
          seg: (x.seg || x).map(Number),
        }));
        return {
          r_start: (ed && ed.v && ed.v.r_start) || 2,
          r_end: (ed && ed.v && ed.v.r_end) || 6,
          variation: ed && ed.v && ed.v.cubic === false ? 'Linear' : 'Cubic',
          edges,
          cur: edges.length ? 0 : -1,
        };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'); if (!fs) return;
        let wrap = fs.querySelector('[data-var-wrap]');
        if (!wrap) { fs.innerHTML = '<legend>가변 반지름 필렛 정의 (Variable Radius Fillet)</legend>'; wrap = el('div', ''); wrap.dataset.varWrap = '1'; fs.append(wrap); }
        const again = () => this.dec(d, m);
        const syncEdges = () => sendPart({ op: 'edges', edges: m.edges.map(e => ({ feature: e.feature || 0, a: e.seg.slice(0, 3), b: e.seg.slice(3, 6) })) });
        wrap.innerHTML =
          `<div class="f"><label>시작 반지름 (R1)</label><input type="number" data-on="1" data-k="r0" min="0.2" max="200" step="0.5" value="${m.r_start}"><span class="u">mm</span></div>` +
          `<div class="f"><label>끝 반지름 (R2)</label><input type="number" data-on="1" data-k="r1" min="0.2" max="200" step="0.5" value="${m.r_end}"><span class="u">mm</span></div>` +
          `<div class="f"><label>변화 방식</label><select data-on="1" data-k="var">` +
          `<option value="Cubic" ${m.variation === 'Cubic' ? 'selected' : ''}>부드러운 곡선 변화 (Cubic)</option>` +
          `<option value="Linear" ${m.variation === 'Linear' ? 'selected' : ''}>직선 비례 변화 (Linear)</option></select></div>` +
          `<div style="font-size:11.5px;margin:6px 0 3px;color:#334155">선택한 모서리 (${m.edges.length}개 — 3D 화면에서 모서리를 클릭·Ctrl+클릭):</div>` +
          `<div class="lst" style="max-height:90px;overflow:auto">` +
          (m.edges.length
            ? m.edges.map((e, i) => `<div class="${i === m.cur ? 'on' : ''}" data-i="${i}" style="padding:3px 6px;cursor:pointer">● ${i + 1}. ${esc(e.name)} (${m.r_start} → ${m.r_end} mm)</div>`).join('')
            : `<div style="opacity:.7;padding:4px 6px">3D 화면에서 가변 필렛을 넣을 솔리드 모서리를 클릭하세요</div>`) +
          `</div>` +
          `<div style="display:flex;gap:6px;margin-top:5px">` +
          `<button type="button" data-b="rm" ${m.edges.length ? '' : 'disabled'}>선택 제거</button>` +
          `<button type="button" data-b="clr" ${m.edges.length ? '' : 'disabled'}>전체 해제</button></div>`;
        wrap.querySelector('[data-k="r0"]').oninput = e => { m.r_start = +e.target.value; };
        wrap.querySelector('[data-k="r1"]').oninput = e => { m.r_end = +e.target.value; };
        wrap.querySelector('[data-k="var"]').onchange = e => { m.variation = e.target.value; };
        wrap.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { m.cur = +x.dataset.i; again(); }; });
        wrap.querySelector('[data-b="rm"]').onclick = () => { if (m.cur >= 0) { m.edges.splice(m.cur, 1); m.cur = Math.min(m.cur, m.edges.length - 1); syncEdges(); again(); } };
        wrap.querySelector('[data-b="clr"]').onclick = () => { m.edges = []; m.cur = -1; syncEdges(); again(); };
      },
      pick(d, m, p) {
        if (p.kind === 'edge' && Array.isArray(p.a) && Array.isArray(p.b)) {
          const seg = [...p.a.map(Number), ...p.b.map(Number)];
          m.edges.push({ feature: p.feature || 0, name: p.name || `Edge.${m.edges.length + 1}`, seg });
          m.cur = m.edges.length - 1;
          return `가변 필렛 모서리 추가됨 (${m.edges.length}개)`;
        }
      },
      ok: m => {
        if (bad(m.r_start, 0.1, 200) || bad(m.r_end, 0.1, 200)) return '시작·끝 반지름은 0.1 ~ 200 mm 사이여야 합니다';
        if (!m.edges.length) return '3D 화면에서 가변 필렛을 넣을 모서리를 먼저 클릭하세요';
        return ['ApplyVariableFillet', { r_start: m.r_start, r_end: m.r_end, cubic: m.variation === 'Cubic', edges: m.edges.map(e => e.seg) }];
      },
    },
    pd_chordal_fillet: {
      solid: true,
      init: (_, ed) => {
        const src = ed && ed.v ? (ed.v.edges || []) : ((P && P.selEdges) || []);
        const edges = src.filter(x => (Array.isArray(x.seg) && x.seg.length === 6) || (Array.isArray(x) && x.length === 6)).map((x, i) => ({
          feature: x.feature || 0,
          name: x.name || `Edge.${i + 1}`,
          seg: (x.seg || x).map(Number),
        }));
        return { chord_len: (ed && ed.v && ed.v.chord_len) || 5, edges };
      },
      dec(d, m) {
        bindNum(ctl(d, 'Chordal Length'), m, 'chord_len', 0.5, 200, 0.5);
        const txt = m.edges.length ? `${m.edges.length}개 모서리 선택됨` : faceOr('3D 화면에서 모서리나 면을 클릭하세요');
        info(ctl(d, 'Edges to fillet'), txt, '잘려 나갈 경사 현 폭(Chordal Length)이 일정하게 유지되도록 반지름을 자동 계산합니다');
      },
      pick(d, m, p) {
        if (p.kind === 'edge' && Array.isArray(p.a) && Array.isArray(p.b)) {
          m.edges.push({ feature: p.feature || 0, name: p.name || 'Edge', seg: [...p.a.map(Number), ...p.b.map(Number)] });
          return `현 길이 필렛 모서리 ${m.edges.length}개 선택됨`;
        }
      },
      ok: m => {
        if (bad(m.chord_len, 0.2, 200)) return '현 길이는 0.2 ~ 200 mm 사이여야 합니다';
        return ['ApplyChordalFillet', { chord_len: m.chord_len, edges: m.edges.map(e => e.seg) }];
      },
    },
    pd_face_fillet: {
      solid: true,
      init: (_, ed) => ({ radius: (ed && ed.v && ed.v.radius) || 4 }),
      dec(d, m) {
        bindNum(ctl(d, 'Radius'), m, 'radius', 0.2, 200, 0.5);
        const cnt = (P && P.selFacesCount) || (P && P.selFace ? 1 : 0);
        const txt = cnt >= 2 ? `${cnt}개 면 선택됨 (확인 클릭 가능)` : cnt === 1 ? `${P.selFaceName || '1개 면'} 선택됨 — Ctrl+클릭으로 이웃한 두 번째 면을 추가하세요` : '3D 화면에서 첫째 면 클릭 후 Ctrl+클릭으로 둘째 면을 고르세요';
        info(ctl(d, 'Faces to fillet'), txt, '이웃한 두 면을 Ctrl+클릭으로 선택하면 두 면 사이의 모서리에 필렛을 넣습니다');
      },
      pick(d, m, p) { if (p.kind === 'face') return '면 선택됨 — 두 면이 선택되면 확인을 누르세요'; },
      ok: m => {
        if (bad(m.radius, 0.2, 200)) return '반지름은 0.2 ~ 200 mm 사이여야 합니다';
        const cnt = (P && P.selFacesCount) || 0;
        if (cnt < 2) return '3D 화면에서 첫째 면을 클릭한 뒤 Ctrl 키를 누른 채 둘째 면을 클릭하세요';
        return ['ApplyFaceFillet', { radius: m.radius }];
      },
    },
    pd_tritangent_fillet: {
      solid: true,
      init: () => ({}),
      dec(d) {
        const cnt = (P && P.selFacesCount) || (P && P.selFace ? 1 : 0);
        const txt = cnt >= 1 ? `${P.selFaceName || '면'} (${cnt}개 선택됨 — 확인 클릭 가능)` : '3D 화면에서 둥글게 없앨 좁은 가운데 면(예: 리브·박판 끝면)을 클릭하세요';
        info(ctl(d, 'Face to remove'), txt, '제거할 좁은 면 1개만 찍어도 양쪽 지지면 사이의 폭에 꼭 맞는 반원 풀-라운드 필렛(R = 폭/2)을 자동으로 생성합니다');
      },
      pick(d, m, p) { if (p.kind === 'face') return `풀-라운드 대상 면 = ${p.name || '선택한 면'}`; },
      ok: () => {
        if (!(P && P.selFace)) return '3D 화면에서 제거하며 둥글릴 면(Face to remove)을 먼저 클릭하세요';
        return ['ApplyTritangentFillet', {}];
      },
    },
    pd_thread_tap: {
      solid: true,
      init: (_, ed) => {
        if (ed && ed.v) return { kind: ed.v.is_tap === false ? 'thread' : 'tap', desc: ed.v.desc || 'M10x1.5', nominal_d: ed.v.nominal_d || 10, pitch: ed.v.pitch || 1.5, depth: ed.v.depth || 15, left_hand: !!ed.v.left_hand, editing: true };
        // 수나사(Thread) = 원기둥 바깥면, 암나사(Tap) = 구멍 안벽 (CATIA Thread/Tap 창의 두 단추). 강의 S04 P2: 수나사가 Tap 으로만 나가던 것
        return { kind: 'thread', desc: 'M10x1.5', nominal_d: 10, pitch: 1.5, depth: 15, left_hand: false, editing: false };
      },
      dec(d, m) {
        const fs = group(d, 'Numerical Definition') || d.querySelector('.db fieldset');
        const again = () => this.dec(d, m);
        { const gs = group(d, 'Geometrical Selection'), lf = ctl(d, 'Lateral Face');
          const kc = gs && (gs.querySelector('[data-px="ttkind"] select') || addText(gs, 'ttkind', 'Thread / Tap', null));
          if (kc) { const row = kc.closest('.f'); if (row && lf && lf.closest('.f') && row.nextElementSibling !== lf.closest('.f')) lf.closest('.f').before(row);
            const s = kc.tagName === 'SELECT' ? kc : toSelect(kc, [['thread', 'Thread (수나사 — 원기둥 바깥면)'], ['tap', 'Tap (암나사 — 구멍 안벽)']], m.kind, v => { m.kind = v; });
            s.value = m.kind; s.title = '원기둥 바깥면에는 Thread, 구멍 안벽에는 Tap'; } }
        info(ctl(d, 'Lateral Face'), faceOr(m.editing ? '기존 나사산 면 유지' : '3D 에서 구멍 안벽이나 원기둥 옆면 클릭'), '구멍 안벽을 찍으면 암나사(Tap), 원기둥 바깥면을 찍으면 수나사(Thread)로 자동 인식합니다');
        info(ctl(d, 'Limit Face'), '선택한 원통의 시작 끝면 자동 인식', '원통 시작 끝단에서 지정한 나사 깊이만큼 나사산을 냅니다');
        const stds = [
          ['M3x0.5', 3, 0.5], ['M4x0.7', 4, 0.7], ['M5x0.8', 5, 0.8], ['M6x1.0', 6, 1.0],
          ['M8x1.25', 8, 1.25], ['M10x1.5', 10, 1.5], ['M12x1.75', 12, 1.75], ['M16x2.0', 16, 2.0],
          ['M20x2.5', 20, 2.5], ['M24x3.0', 24, 3.0],
        ];
        const td = ctl(d, 'Thread Description');
        if (td) toSelect(td, stds.map(([k]) => [k, `${k} (ISO 미터 표준)`]), m.desc, v => {
          m.desc = v;
          const hit = stds.find(x => x[0] === v);
          if (hit) { m.nominal_d = hit[1]; m.pitch = hit[2]; }
          again();
        });
        const ty = ctl(d, 'Type');
        if (ty) toSelect(ty, [['Metric Thick Pitch', '미터 보통 나사 (Metric Thick Pitch)'], ['Metric Thin Pitch', '미터 가는 나사 (Metric Thin Pitch)']], 'Metric Thick Pitch', () => {});
        bindNum(ctl(d, 'Thread Depth'), m, 'depth', 1, 500, 1);
        bindNum(ctl(d, 'Pitch'), m, 'pitch', 0.25, 10, 0.25);
        if (fs) bindCk(addCk(fs, 'lh', '왼나사 (Left-threaded)'), m, 'left_hand');
      },
      pick(d, m, p) { if (p.kind === 'face') return `나사산 원통 면 = ${p.name || '선택한 면'}`; },
      ok: m => {
        if (!(P && P.selFace) && !m.editing) return '3D 화면에서 나사산을 낼 구멍 안벽(Tap)이나 원기둥 옆면(Thread)을 클릭하세요';
        if (bad(m.depth, 1, 500)) return '나사 깊이는 1 ~ 500 mm 사이여야 합니다';
        return ['ApplyThreadTap', { is_tap: m.kind === 'tap', nominal_d: m.nominal_d, pitch: m.pitch, depth: m.depth, left_hand: !!m.left_hand, desc: m.desc }];
      },
    },
    pd_replace_face: {
      solid: true,
      init: (_, ed) => {
        const sfs = surfAll();
        if (ed && ed.v) return { surface: ed.v.surface || 0, reverse: !!ed.v.reverse, editing: true };
        const pre = sfs[sfs.length - 1];
        return { surface: pre ? pre.id : 0, reverse: false, editing: false };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'), sfs = surfAll(), again = () => this.dec(d, m);
        info(ctl(d, 'Target face'), faceOr(m.editing ? '기존 대상 면 유지' : '3D 화면에서 교체할 솔리드 면 클릭'), '길이를 늘리거나 잘라 새 평면·서피스에 맞출 솔리드의 면을 클릭하세요');
        const r = row(d, 'Replacing surface') || (fs && fs.querySelector('[data-px="rsurf"]'));
        if (r) r.dataset.px = 'rsurf';
        const c = r && r.querySelector('input, select');
        if (c && sfs.length) {
          toSelect(c, (m.surface ? [] : [[0, '목표 평면·서피스 선택...']]).concat(sfs.map(s => [s.id, `${s.name} (${s.isPlane ? '평면' : '서피스'})`])), m.surface, v => { m.surface = +v; again(); });
        } else {
          info(c, '평면·서피스가 없습니다', '목표 위치가 될 Plane.N 이나 GSD 서피스를 먼저 만드세요');
        }
        const rev = ctl(d, 'Reverse Direction') || (fs && addCk(fs, 'rf_rev', '방향 반전'));
        if (rev) bindCk(rev, m, 'reverse');
      },
      pick(d, m, p) {
        if ((p.kind === 'plane' || (p.kind === 'face' && surfAll().some(s => s.id === p.feature))) && p.feature) {
          m.surface = p.feature;
          return `교체 기준 평면·서피스 = ${p.name || '선택됨'}`;
        }
        if (p.kind === 'face') return `교체할 솔리드 면 = ${p.name || '선택한 면'}`;
      },
      ok: m => {
        if (!(P && P.selFace) && !m.editing) return '먼저 솔리드에서 바꿀 대상 면을 3D 클릭으로 고르세요';
        if (!m.surface) return '교체할 목표 평면이나 서피스를 선택하세요';
        return ['ApplyReplaceFace', { surface: m.surface, reverse: !!m.reverse }];
      },
    },
    pd_translate_rotate: {
      solid: true,
      init: (_, ed) => {
        if (ed && ed.v) {
          const v = ed.v.vec || [20, 0, 0], o = ed.v.origin || [0, 0, 0];
          return { kind: ed.v.kind || 'Translate', dx: v[0], dy: v[1], dz: v[2], ox: o[0], oy: o[1], oz: o[2], val: ed.v.angle_or_scale || 45, ref_id: 0, target_id: 0, ax: 'z' };
        }
        const k = presetTransform || menuTransformKind(); presetTransform = null;
        return {
          kind: k,
          dx: k === 'Affinity' ? 1.5 : 30,
          dy: k === 'Affinity' ? 1.0 : 0,
          dz: k === 'Affinity' ? 1.0 : 0,
          ox: 0, oy: 0, oz: 0,
          val: k === 'Scale' ? 1.5 : 45,
          ref_id: 0,
          target_id: 0,
          ax: k === 'Symmetry' ? 'yz' : 'z',
        };
      },
      dec(d, m) {
        const body = d.querySelector('.db'); if (!body) return;
        const titles = {
          Translate: '평행 이동 정의 (Translate)', Rotate: '회전 정의 (Rotate)', Symmetry: '대칭 이동 정의 (Symmetry)',
          Scale: '스케일링 정의 (Scaling)', Affinity: '어피니티 비균일 배율 정의 (Affinity)', AxisToAxis: '좌표계 간 변환 정의 (Axis To Axis)',
        };
        const hdr = d.querySelector('.dt span'); if (hdr && !hdr.textContent.includes('—')) hdr.textContent = titles[m.kind] || '변환 정의';
        let wrap = body.querySelector('[data-tr-wrap]');
        if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.trWrap = '1'; body.append(wrap); }
        const again = () => this.dec(d, m);
        const sfs = surfAll().filter(s => s.isPlane), lns = (P && P.curves) || [], pts = (P && P.points) || [], axs = (P && P.axes) || [];
        let inner = `<fieldset><legend>변환 종류 및 매개변수</legend>` +
          `<div class="f"><label>변환 종류</label><select data-on="1" data-k="kind">` +
          [['Translate', '평행 이동 (Translation)'], ['Rotate', '축 회전 (Rotation)'], ['Symmetry', '평면 대칭 이동 (Symmetry)'],
           ['Scale', '등방 스케일링 (Scaling)'], ['Affinity', '비균일 배율 (Affinity)'], ['AxisToAxis', '좌표계 → 좌표계 (Axis To Axis)']]
            .map(([v, t]) => `<option value="${v}" ${m.kind === v ? 'selected' : ''}>${t}</option>`).join('') +
          `</select></div>`;
        if (m.kind === 'Translate') {
          inner += `<div class="f"><label>이동 X (DX)</label><input type="number" data-on="1" data-k="dx" step="1" value="${m.dx}"><span class="u">mm</span></div>` +
            `<div class="f"><label>이동 Y (DY)</label><input type="number" data-on="1" data-k="dy" step="1" value="${m.dy}"><span class="u">mm</span></div>` +
            `<div class="f"><label>이동 Z (DZ)</label><input type="number" data-on="1" data-k="dz" step="1" value="${m.dz}"><span class="u">mm</span></div>`;
        } else if (m.kind === 'Rotate') {
          inner += `<div class="f"><label>회전축</label><select data-on="1" data-k="ax">` +
            [['x', 'X 축'], ['y', 'Y 축'], ['z', 'Z 축']].map(([v, t]) => `<option value="${v}" ${m.ax === v && !m.ref_id ? 'selected' : ''}>${t}</option>`).join('') +
            lns.map(l => `<option value="r:${l.id}" ${m.ref_id === l.id ? 'selected' : ''}>${esc(l.name)} (3D 직선)</option>`).join('') +
            `</select></div>` +
            `<div class="f"><label>회전 각도</label><input type="number" data-on="1" data-k="val" step="5" value="${m.val}"><span class="u">°</span></div>`;
        } else if (m.kind === 'Symmetry') {
          inner += `<div class="f"><label>대칭 기준 평면</label><select data-on="1" data-k="sym">` +
            sfs.map(p => `<option value="${p.id}" ${m.ref_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') +
            `</select></div><div style="font-size:11.5px;color:#475569;margin-top:4px">Mirror 와 달리 원본을 합치지 않고 대칭 위치로 통째로 반사 이동합니다.</div>`;
          if (!m.ref_id && sfs.length) m.ref_id = sfs[1] ? sfs[1].id : sfs[0].id;
        } else if (m.kind === 'Scale') {
          inner += `<div class="f"><label>기준점</label><select data-on="1" data-k="pt"><option value="0">원점 (0, 0, 0)</option>` +
            pts.map(p => `<option value="${p.id}" ${m.ref_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + `</select></div>` +
            `<div class="f"><label>배율 (Ratio)</label><input type="number" data-on="1" data-k="val" min="0.05" max="100" step="0.1" value="${m.val}"></div>`;
        } else if (m.kind === 'Affinity') {
          inner += `<div class="f"><label>기준점</label><select data-on="1" data-k="pt"><option value="0">원점 (0, 0, 0)</option>` +
            pts.map(p => `<option value="${p.id}" ${m.ref_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + `</select></div>` +
            `<div class="f"><label>X 비율</label><input type="number" data-on="1" data-k="dx" min="0.05" max="100" step="0.1" value="${m.dx}"></div>` +
            `<div class="f"><label>Y 비율</label><input type="number" data-on="1" data-k="dy" min="0.05" max="100" step="0.1" value="${m.dy}"></div>` +
            `<div class="f"><label>Z 비율</label><input type="number" data-on="1" data-k="dz" min="0.05" max="100" step="0.1" value="${m.dz}"></div>`;
        } else {
          inner += `<div class="f"><label>기준 좌표계</label><select data-on="1" data-k="ref_ax"><option value="0">절대 좌표계 (원점)</option>` +
            axs.map(a => `<option value="${a.id}" ${m.ref_id === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('') + `</select></div>` +
            `<div class="f"><label>목표 좌표계</label><select data-on="1" data-k="tgt_ax"><option value="0">아래 목표 원점으로 이동</option>` +
            axs.map(a => `<option value="${a.id}" ${m.target_id === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('') + `</select></div>` +
            (!m.target_id ? `<div class="f"><label>목표 원점 X·Y·Z</label><input type="number" data-on="1" data-k="dx" style="width:60px" value="${m.dx}"><input type="number" data-on="1" data-k="dy" style="width:60px" value="${m.dy}"><input type="number" data-on="1" data-k="dz" style="width:60px" value="${m.dz}"></div>` : '');
        }
        inner += `</fieldset>`;
        wrap.innerHTML = inner;
        wrap.querySelector('[data-k="kind"]').onchange = e => {
          m.kind = e.target.value; m.ref_id = 0;
          if (m.kind === 'Scale') m.val = 1.5;
          else if (m.kind === 'Rotate') m.val = 45;
          else if (m.kind === 'Affinity') { m.dx = 1.5; m.dy = 1.0; m.dz = 1.0; }
          else { m.dx = 30; m.dy = 0; m.dz = 0; }
          again();
        };
        ['dx', 'dy', 'dz', 'val'].forEach(k => { const elIn = wrap.querySelector(`[data-k="${k}"]`); if (elIn) elIn.oninput = () => { m[k] = +elIn.value; }; });
        const axSel = wrap.querySelector('[data-k="ax"]');
        if (axSel) axSel.onchange = () => { if (axSel.value.startsWith('r:')) m.ref_id = +axSel.value.slice(2); else { m.ref_id = 0; m.ax = axSel.value; } };
        const symSel = wrap.querySelector('[data-k="sym"]'); if (symSel) symSel.onchange = () => { m.ref_id = +symSel.value; };
        const ptSel = wrap.querySelector('[data-k="pt"]'); if (ptSel) ptSel.onchange = () => { m.ref_id = +ptSel.value; };
        const rax = wrap.querySelector('[data-k="ref_ax"]'); if (rax) rax.onchange = () => { m.ref_id = +rax.value; };
        const tax = wrap.querySelector('[data-k="tgt_ax"]'); if (tax) tax.onchange = () => { m.target_id = +tax.value; again(); };
      },
      pick(d, m, p) {
        if (m.kind === 'Symmetry' && p.kind === 'plane' && p.feature) { m.ref_id = p.feature; return `대칭 기준 평면 = ${p.name}`; }
        if (m.kind === 'Rotate' && p.kind === 'line' && p.feature) { m.ref_id = p.feature; return `회전축 = ${p.name}`; }
        if ((m.kind === 'Scale' || m.kind === 'Affinity') && p.kind === 'point' && p.feature) { m.ref_id = p.feature; return `기준점 = ${p.name}`; }
      },
      ok: m => {
        let vec = [m.dx || 0, m.dy || 0, m.dz || 0];
        if (m.kind === 'Rotate' && !m.ref_id) vec = m.ax === 'x' ? [1, 0, 0] : m.ax === 'y' ? [0, 1, 0] : [0, 0, 1];
        if (m.kind === 'Symmetry' && !m.ref_id) vec = [1, 0, 0];
        return ['ApplyPartTransform', {
          kind: m.kind,
          vec,
          origin: [m.ox || 0, m.oy || 0, m.oz || 0],
          angle_or_scale: m.val || 0,
          ref_id: m.ref_id || 0,
          target_id: m.target_id || 0,
        }];
      },
    },
    // User Pattern (기획서 106): 점 스케치의 점마다 고른 피처들을 복제. 기준점(anchor) = 고른 점에서 각 스케치 점으로 옮김.
    // 기준점을 비우면 엔진이 정함(Hole = 첫 구멍 자리, 그 밖 = 그 피처 덩어리 가운데). 기준점과 같은 자리의 스케치 점은 건너뜀
    pd_user_pattern: {
      solid: true,
      init: (_, ed) => {
        const sks = skAll(), v = (ed && ed.v) || {};
        const nameOf = id => { const r = treeRows().find(t => t.id === id); return r ? r.label : `#${id}`; };
        const objects = Array.isArray(v.objects) && v.objects.length ? v.objects.map(id => ({ id, name: nameOf(id) })) : !ed && P && Array.isArray(P.selIds) ? patFeats(P.selIds) : [];
        const anchor = Array.isArray(v.anchor) && v.anchor.length === 3 ? v.anchor.map(Number) : null;
        if (ed && ed.v) return { sketch: v.sketch || 0, objects, anchor, target: 'objects', editing: true };
        const ptsSk = sks.filter(s => s.pts > 0);
        const pre = ptsSk[ptsSk.length - 1] || sks[sks.length - 1];
        return { sketch: pre ? pre.id : 0, objects, anchor, target: 'objects' };
      },
      dec(d, m) {
        const fs = d.querySelector('.db fieldset'), sks = skAll(), again = () => this.dec(d, m), ex = !!(P && P.userPatternEx);
        const mark = (r, key) => { if (!r) return; r.dataset.pt = key; r.style.outline = m.target === key ? '2px solid #ff6a00' : ''; r.style.borderRadius = '3px';
          r.onclick = r.onfocusin = () => { if (m.target === key) return; m.target = key; d.querySelectorAll('[data-pt]').forEach(x => { x.style.outline = x.dataset.pt === key ? '2px solid #ff6a00' : ''; });
            say(key === 'objects' ? 'User Pattern : 이제 트리에서 고른 피처가 Object to Pattern 칸에 들어갑니다 (Ctrl 로 여러 개)' : 'User Pattern : 이제 3D 에서 찍은 꼭짓점·점이 기준점(Anchor)이 됩니다'); } };
        const c = ctl(d, 'Positions Sketch');
        if (c && sks.length) {
          toSelect(c, sks.map(s => [s.id, `${s.name} (${s.pts ? `점·원 ${s.pts}개` : '윤곽 중심 사용'})`]), m.sketch, v => { m.sketch = +v; again(); });
        } else {
          info(c, '스케치가 없습니다', '복제할 위치들에 점(Point)이나 원(Circle)을 찍은 Sketch 를 먼저 만드세요');
        }
        { const sk = sks.find(s => s.id === m.sketch); if (sk && sk.pts === 1) say('User Pattern : 이 스케치에는 점이 하나뿐입니다 — 복제할 위치마다 점(Point)을 더 찍으세요'); }
        const oc = ctl(d, 'Object to Pattern');
        if (oc) {
          info(oc, m.objects.length ? m.objects.map(o => o.name).join(', ') : '자동: 바로 앞 피처', ex ? '이 칸을 누른 뒤 트리에서 복제할 피처(Hole · Pocket · Pad …)를 고르세요. Ctrl+클릭으로 여러 개. 비우면 바로 앞 피처' : '이 판의 엔진은 바로 앞 피처만 복제합니다');
          const r = oc.closest('.f'); if (ex) mark(r, 'objects');
          if (fs && r && ex) {
            const ac = addText(fs, 'uanchor', 'Anchor (기준점)', r);
            info(ac, m.anchor ? m.anchor.map(v => +v.toFixed(3)).join(', ') : '자동 (Hole = 첫 구멍 자리, 그 밖 = 피처 가운데)', '이 칸을 누른 뒤 3D 에서 꼭짓점이나 점을 찍으면, 그 점이 각 스케치 점으로 옮겨지도록 복제합니다');
            mark(ac.closest('.f'), 'anchor');
            const cr = addRow(fs, 'uclear', el('div', 'f', '<label></label><span><button type="button" data-b="o" style="padding:1px 8px">대상 비우기</button> <button type="button" data-b="a" style="padding:1px 8px">기준점 자동</button></span>'), ac.closest('.f'));
            cr.querySelector('[data-b=o]').onclick = e => { e.preventDefault(); m.objects = []; again(); say('Object to Pattern : 비웠습니다 — 바로 앞 피처를 복제합니다'); };
            cr.querySelector('[data-b=a]').onclick = e => { e.preventDefault(); m.anchor = null; again(); say('Anchor : 자동으로 되돌렸습니다'); };
          }
        }
      },
      pick(d, m, p) {
        const q = [p.a, p.p].find(v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));
        if (m.target === 'anchor' && q && (p.kind === 'vertex' || p.kind === 'point' || p.kind === 'sketch_point')) { m.anchor = q.map(Number); m.target = 'objects'; return `Anchor = ${m.anchor.map(v => v.toFixed(2)).join(', ')} (${p.name || '점'})`; }
        if ((p.kind === 'sketch_line' || p.kind === 'sketch_point') && p.sketch) { m.sketch = p.sketch; return `패턴 위치 스케치 = ${(p.name || '').split('\\')[0]}`; }
      },
      sel(m, was) {
        if (!P || m.target !== 'objects' || !P.userPatternEx) return;
        const ids = Array.isArray(P.selIds) && P.selIds.length ? P.selIds : P.selId != null ? [P.selId] : [];
        const old = was && Array.isArray(was.selIds) && was.selIds.length ? was.selIds : was && was.selId != null ? [was.selId] : [];
        if (JSON.stringify(ids) === JSON.stringify(old)) return;
        const fs = patFeats(ids); if (!fs.length) return;
        m.objects = fs;
        return `Object to Pattern = ${fs.map(o => o.name).join(', ')}`;
      },
      ok: m => {
        if (!m.sketch) return '점(Point)들이 들어 있는 Sketch 를 먼저 만들고 선택하세요';
        const a = { sketch: m.sketch };
        if (P && P.userPatternEx) { if (m.objects.length) a.objects = m.objects.map(o => o.id); if (m.anchor) a.anchor = m.anchor; }
        return ['ApplyUserPattern', a];
      },
    },
    pd_remove_lump: {
      solid: true,
      init: (_, ed) => ({ keep_only: !!(ed && ed.v && ed.v.keep_only_selected) }),
      dec(d, m) {
        const fs = d.querySelector('.db fieldset');
        info(ctl(d, 'Lump face'), faceOr('3D 화면에서 제거할(또는 남길) 덩어리의 아무 면이나 클릭하세요'), '떨어진 두 개 이상의 덩어리 중 선택한 덩어리를 제거하거나 그 덩어리만 남깁니다');
        const ck = ctl(d, 'Keep only selected lump') || (fs && addCk(fs, 'klump', '선택한 덩어리만 남기고 나머지 제거'));
        if (ck) bindCk(ck, m, 'keep_only');
      },
      pick(d, m, p) { if (p.kind === 'face') return `대상 덩어리 면 = ${p.name || '선택한 면'}`; },
      ok: m => {
        if (!(P && P.selFace)) return '3D 화면에서 제거하거나 남길 덩어리의 면을 클릭하세요';
        return ['ApplyRemoveLump', { keep_only_selected: !!m.keep_only }];
      },
    },
    pd_positioned_sketch: {
      init: () => {
        const pls = surfAll().filter(s => s.isPlane);
        const selId = P && P.selId;
        const pre = pls.find(p => p.id === selId) || pls[0];
        return { support: pre ? pre.id : 0, origin_pt: 0, rev_h: false, rev_v: false, swap_hv: false };
      },
      dec(d, m) {
        const pls = surfAll().filter(s => s.isPlane), pts = (P && P.points) || [], again = () => this.dec(d, m);
        const ty = ctl(d, 'Type'); if (ty) toSelect(ty, [['Positioned', '위치 지정 (Positioned)'], ['Sliding', '슬라이딩 (Sliding)']], 'Positioned', () => {});
        const ref = ctl(d, 'Reference');
        if (ref && pls.length) toSelect(ref, pls.map(p => [p.id, p.name]), m.support, v => { m.support = +v; again(); });
        const oty = ctl(d, 'Origin Type');
        if (oty) toSelect(oty, [['0', '평면 원점 투영 (Part origin)'].concat ? [['0', '평면 기본 원점 (Part origin)'], ...pts.map(p => [String(p.id), `점 투영: ${p.name}`])] : []][0], String(m.origin_pt || 0), v => { m.origin_pt = +v; });
        const ort = ctl(d, 'Orientation Type');
        if (ort) toSelect(ort, [['Implicit', '기본 H/V 방향 (Implicit)']], 'Implicit', () => {});
        bindCk(ctl(d, 'Reverse H'), m, 'rev_h');
        bindCk(ctl(d, 'Reverse V'), m, 'rev_v');
        bindCk(ctl(d, 'Swap H/V'), m, 'swap_hv');
      },
      pick(d, m, p) {
        if (p.kind === 'plane' && p.feature) { m.support = p.feature; return `스케치 기준 평면 = ${p.name}`; }
        if (p.kind === 'point' && p.feature) { m.origin_pt = p.feature; return `투영 원점 = ${p.name}`; }
      },
      ok: m => ['EnterPositionedSketch', { support: m.support || null, origin_pt: m.origin_pt || null, rev_h: !!m.rev_h, rev_v: !!m.rev_v, swap_hv: !!m.swap_hv }],
    },
    pd_axis_system: {
      init: (_, ed) => {
        if (ed && ed.v) return Object.assign({ edit_id: 0, origin_id: 0, x_id: 0, y_id: 0, ox: 0, oy: 0, oz: 0, rev_x: false, rev_y: false, rev_z: false }, ed.v);
        return { edit_id: 0, origin_id: 0, x_id: 0, y_id: 0, ox: 0, oy: 0, oz: 0, rev_x: false, rev_y: false, rev_z: false };
      },
      dec(d, m) {
        const body = d.querySelector('.db'); if (!body) return;
        let wrap = body.querySelector('[data-ax-wrap]');
        if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.axWrap = '1'; body.append(wrap); }
        const pts = (P && P.points) || [], lns = (P && P.curves) || [], again = () => this.dec(d, m);
        wrap.innerHTML =
          `<fieldset><legend>좌표계 정의 (Axis System)</legend>` +
          `<div class="f"><label>원점 기준</label><select data-on="1" data-k="oid"><option value="0">좌표 직접 입력 (X, Y, Z)</option>` +
          pts.map(p => `<option value="${p.id}" ${m.origin_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + `</select></div>` +
          (!m.origin_id
            ? `<div class="f"><label>원점 X / Y / Z</label>` +
              `<input type="number" data-on="1" data-k="ox" style="width:62px" step="5" value="${m.ox}">` +
              `<input type="number" data-on="1" data-k="oy" style="width:62px" step="5" value="${m.oy}">` +
              `<input type="number" data-on="1" data-k="oz" style="width:62px" step="5" value="${m.oz}"><span class="u">mm</span></div>`
            : '') +
          `<div class="f"><label>X 축 방향</label><select data-on="1" data-k="xid"><option value="0">기본 +X 방향 (1, 0, 0)</option>` +
          lns.map(l => `<option value="${l.id}" ${m.x_id === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('') + `</select></div>` +
          `<div class="f"><label>Y 축 방향</label><select data-on="1" data-k="yid"><option value="0">기본 +Y 방향 (0, 1, 0)</option>` +
          lns.map(l => `<option value="${l.id}" ${m.y_id === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('') + `</select></div>` +
          `<div style="display:flex;gap:12px;margin-top:6px">` +
          `<label class="ck"><input type="checkbox" data-on="1" data-k="rx" ${m.rev_x ? 'checked' : ''}>X 반전</label>` +
          `<label class="ck"><input type="checkbox" data-on="1" data-k="ry" ${m.rev_y ? 'checked' : ''}>Y 반전</label>` +
          `<label class="ck"><input type="checkbox" data-on="1" data-k="rz" ${m.rev_z ? 'checked' : ''}>Z 반전</label></div></fieldset>`;
        wrap.querySelector('[data-k="oid"]').onchange = e => { m.origin_id = +e.target.value; again(); };
        ['ox', 'oy', 'oz'].forEach(k => { const elIn = wrap.querySelector(`[data-k="${k}"]`); if (elIn) elIn.oninput = () => { m[k] = +elIn.value; }; });
        wrap.querySelector('[data-k="xid"]').onchange = e => { m.x_id = +e.target.value; };
        wrap.querySelector('[data-k="yid"]').onchange = e => { m.y_id = +e.target.value; };
        wrap.querySelector('[data-k="rx"]').onchange = e => { m.rev_x = e.target.checked; };
        wrap.querySelector('[data-k="ry"]').onchange = e => { m.rev_y = e.target.checked; };
        wrap.querySelector('[data-k="rz"]').onchange = e => { m.rev_z = e.target.checked; };
      },
      pick(d, m, p) {
        if (p.kind === 'point' && p.feature) { m.origin_id = p.feature; return `좌표계 원점 = ${p.name}`; }
        if (p.kind === 'line' && p.feature) { m.x_id = p.feature; return `X 축 참조 직선 = ${p.name}`; }
      },
      ok: m => ['CommitAxisSystem', m],
    },
  };
  // Part Design 의 모든 대화상자가 엔진 연산과 연결 완료됨
  const TODO = [];

  // ---- Pattern 창 (사각·원형) — 위 pd_rect_pattern · pd_circ_pattern
  function patternDef(circ) {
    const AX = { x: 'X 축', y: 'Y 축', z: 'Z 축' };
    const nameOf = id => { const r = treeRows().find(t => t.id === id); return r ? r.label : `#${id}`; };
    // 늘어놓을 수 있는 피처: 스케치·평면·바디·기하 세트 줄은 뺀다
    const isFeat = r => r && !/^(Sketch|PartBody|Body|Geometrical Set|Part\d|xy plane|yz plane|zx plane|Plane|Point|Line|Axis System)/i.test(r.label);
    const featsOf = ids => (ids || []).map(id => treeRows().find(t => t.id === id)).filter(isFeat).map(r => ({ id: r.id, name: r.label }));
    // 고친 값(엔진이 풀어 둔 방향) → 다시 보낼 값
    const axisOf = v => { const k = ['x', 'y', 'z'].find((_, i) => Math.abs(Math.abs(v[i]) - 1) < 1e-6 && v.every((c, j) => j === i || Math.abs(c) < 1e-6)); return k && v['xyz'.indexOf(k)] > 0 ? k : null; };
    const fromEdit = v => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && axisOf(v) ? { ax: axisOf(v), name: AX[axisOf(v)] }
      : Array.isArray(v) && v.length === 2 && Array.isArray(v[0]) && v[1].every(Number.isFinite) && axisOf(v[1]) && v[0].every(c => Math.abs(c) < 1e-6) ? { ax: axisOf(v[1]), name: AX[axisOf(v[1])] }
      : Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? { ref: v, name: `기존 방향 (${v.map(c => +(+c).toFixed(3)).join(', ')})` }
      : Array.isArray(v) && v.length === 2 && Array.isArray(v[0]) ? { ref: { point: v[0], dir: v[1] }, name: '기존 축' } : null);
    const refOf = x => (!x ? null : x.ax ? x.ax : x.ref ? x.ref : x.edge ? { edge: x.edge } : x.face != null ? { feature: x.feature, face: x.face } : x.feat ? { feature: x.feat } : null);
    const keys = circ ? ['objects', 'axis'] : ['objects', 'dir1', 'dir2'];
    const LBL = { objects: 'Object to Pattern', axis: 'Reference element', dir1: 'Reference element (방향 1)', dir2: 'Reference element (방향 2)' };
    return {
      solid: true, quiet: true,
      init: (_, ed) => {
        const v = (ed && ed.v) || {};
        const pre = !ed && P && Array.isArray(P.selIds) ? featsOf(P.selIds) : [];
        const objects = Array.isArray(v.objects) && v.objects.length ? v.objects.map(id => ({ id, name: nameOf(id) })) : pre;
        if (circ) {
          const mode = v.angleStep ? 'step' : v.totalAngle ? 'total' : 'crown';
          return { count: v.count || 4, r: v.r ?? 0, mode, step: Math.abs(v.angleStep || v.step || 90), total: Math.abs(v.totalAngle || 180), rev: (v.angleStep || v.totalAngle || 0) < 0,
            objects, axis: fromEdit(v.axis) || { ax: 'z', name: AX.z }, target: 'objects', editing: !!ed };
        }
        return { nx: v.nx || 2, ny: v.ny || 1, sx: Math.abs(v.sx ?? 40), sy: Math.abs(v.sy ?? 40), mode1: 'is', mode2: 'is', len1: 80, len2: 80, rev1: (v.sx ?? 1) < 0, rev2: (v.sy ?? 1) < 0,
          objects, dir1: fromEdit(v.dir1) || { ax: 'x', name: AX.x }, dir2: fromEdit(v.dir2) || { ax: 'y', name: AX.y }, target: 'objects', editing: !!ed };
      },
      dec(d, m) {
        const rep = () => this.dec(d, m), ex = !!(P && P.patternEx);
        const planes = surfAll().filter(x => x.isPlane), lines = surfAll().filter(x => !x.isPlane && /^Line|Axis/i.test(x.name || ''));
        const mark = (r, key) => { if (!r) return; r.dataset.px = r.dataset.px || key; r.dataset.pt = key; r.style.outline = m.target === key ? '2px solid #ff6a00' : ''; r.style.borderRadius = '3px';
          r.onclick = r.onfocusin = () => { if (m.target === key) return; m.target = key; d.querySelectorAll('[data-pt]').forEach(x => { x.style.outline = x.dataset.pt === key ? '2px solid #ff6a00' : ''; });
            say(`${circ ? 'Circular' : 'Rectangular'} Pattern : 이제 ${key === 'objects' ? '트리에서 고른 피처가 Object to Pattern' : '3D 에서 찍은 모서리·면 또는 트리의 평면·선이 ' + LBL[key]} 칸에 들어갑니다`); } };
        // 기준 요소 칸: 목록(X·Y·Z·평면·선 + 찍은 것) — 오른쪽 버튼으로 Create Line·Plane
        const refRow = (c, key) => {
          if (!c) return;
          const x = m[key], cur = x && x.ax ? x.ax : x && x.feat ? 'f' + x.feat : 'picked';
          const opts = Object.keys(AX).map(k => [k, AX[k]]).concat(planes.map(p => ['f' + p.id, `${p.name} ${circ ? '법선 축' : '법선'}`]), lines.map(l => ['f' + l.id, l.name]), cur === 'picked' && x ? [['picked', x.name]] : []);
          const s = toSelect(c, opts, cur, val => { if (AX[val]) m[key] = { ax: val, name: AX[val] }; else if (val[0] === 'f') { const id = +val.slice(1), it = surfAll().find(t => t.id === id); m[key] = { feat: id, name: it ? it.name : `#${id}` }; } m.target = key; rep(); });
          s.title = (circ ? '돌릴 축: ' : '늘어놓을 방향: ') + '목록에서 고르거나, 이 칸을 누른 뒤 3D 에서 모서리·면(원통면은 그 축)을 찍거나 트리에서 평면·선을 고르세요. 오른쪽 버튼 = Create Line·Plane';
          if (!ex) { s.disabled = true; s.title = '이 판의 엔진은 고정 축만 씁니다 (새 엔진이 실리면 고를 수 있음)'; }
          stackMenu(s, ['line', 'plane'], it => { m[key] = it.p && it.p.length === 2 ? { edge: it.p, name: it.name } : { feat: it.id, name: it.name }; rep(); });
          mark(s.closest('.f'), key);
        };
        // 대상 피처 칸
        const objRow = (c, fs) => {
          if (!c) return;
          const t = m.objects.length ? m.objects.map(o => o.name).join(', ') : '자동: 바로 앞 피처';
          info(c, t, '이 칸을 누른 뒤 트리에서 늘어놓을 피처(Pocket·Hole·Pad …)를 고르세요. Ctrl+클릭으로 여러 개. 비우면 바로 앞 피처');
          const r = c.closest('.f'); mark(r, 'objects');
          if (fs && r) { const cr = addRow(fs, 'pclear', el('div', 'f', '<label></label><button type="button" style="padding:1px 8px">대상 비우기 (Clear)</button>'), r);
            cr.querySelector('button').onclick = e => { e.preventDefault(); m.objects = []; rep(); say('Object to Pattern : 비웠습니다 — 바로 앞 피처를 늘어놓습니다'); }; }
          if (!ex) info(c, solidName(), '이 판의 엔진은 솔리드 전체를 늘어놓습니다');
        };
        if (circ) {
          const fs = group(d, 'Parameters') || d.querySelector('.db fieldset');
          const pc = ctl(d, 'Parameters'), ang = ctl(d, 'Angular spacing');
          if (pc) { const s = toSelect(pc, [['crown', 'Complete crown (360°)'], ['step', 'Instance(s) & Angular spacing'], ['total', 'Instance(s) & Total angle']], m.mode, v => { m.mode = v; rep(); }); if (!ex) { s.value = 'crown'; s.disabled = true; } }
          bindNum(ctl(d, 'Instance(s)'), m, 'count', 2, 36, 1, () => { if (m.mode === 'crown' && ang) ang.value = +(360 / m.count).toFixed(3); });
          if (ang) {
            if (m.mode === 'crown') { on(ang); ang.readOnly = true; ang.value = Number.isFinite(m.count) && m.count > 0 ? +(360 / m.count).toFixed(3) : ''; ang.title = 'Complete crown: 360° ÷ Instance(s)'; }
            else bindNum(ang, m, 'step', 0.1, 360, 1);
            const ar = ang.closest('.f'); if (ar) ar.querySelector('label').textContent = m.mode === 'total' ? 'Angular spacing (자동)' : 'Angular spacing';
            if (m.mode === 'total') { on(ang); ang.readOnly = true; ang.value = Number.isFinite(m.total) && m.count > 1 ? +(m.total / (m.count - 1)).toFixed(3) : ''; }
          }
          if (fs) {
            fs.querySelectorAll('[data-px="ctotal"]').forEach(x => { if (m.mode !== 'total') x.remove(); });
            if (m.mode === 'total') bindNum(addNum(fs, 'ctotal', 'Total angle', 'deg', ang && ang.closest('.f')), m, 'total', 0.1, 360, 1);
            bindNum(addNum(fs, 'cr', 'Radial Offset', 'mm', fs.querySelector('[data-px="ctotal"]') || (ang && ang.closest('.f'))), m, 'r', 0, 1000, 1);
          }
          refRow(ctl(d, 'Reference element'), 'axis');
          const ar = row(d, 'Reference element');
          if (fs && ar) bindCk(addCk(fs, 'crev', '반대 방향 (Reverse)', ar), m, 'rev');
          objRow(ctl(d, 'Object to Pattern'), fs);
          return;
        }
        const g1 = group(d, 'Direction 1'), g2 = group(d, 'Direction 2');
        const dirGroup = (g, k) => {
          if (!g) return;
          const n = k === 1 ? 'nx' : 'ny', sp = k === 1 ? 'sx' : 'sy', md = 'mode' + k, ln = 'len' + k, rv = 'rev' + k;
          let pc = ctl(g, 'Parameters');
          if (!pc) { pc = addText(g, 'pmode' + k, 'Parameters', g.querySelector('.f')); const r = pc.closest('.f'); if (r && g.firstElementChild !== r) g.querySelector('legend') ? g.querySelector('legend').after(r) : g.prepend(r); }
          const s = toSelect(pc, [['is', 'Instance(s) & Spacing'], ['il', 'Instance(s) & Length'], ['sl', 'Spacing & Length']], m[md], v => { m[md] = v; rep(); });
          s.closest('.f').dataset.px = s.closest('.f').dataset.px || 'pmode' + k;
          const ic = ctl(g, 'Instance(s)'), sc = ctl(g, 'Spacing');
          g.querySelectorAll(`[data-px="plen${k}"]`).forEach(x => { if (m[md] === 'is') x.remove(); });
          const lc = m[md] !== 'is' ? addNum(g, 'plen' + k, 'Length', 'mm', sc && sc.closest('.f')) : null;
          if (m[md] === 'sl') { if (ic) { on(ic); ic.readOnly = true; ic.value = Number.isFinite(m[ln] / m[sp]) && m[sp] > 0 ? Math.floor(m[ln] / m[sp] + 1e-9) + 1 : ''; } }
          else bindNum(ic, m, n, 1, 20, 1, () => { if (m[md] === 'il' && sc) sc.value = m[n] > 1 ? +(m[ln] / (m[n] - 1)).toFixed(3) : 0; });
          if (m[md] === 'il') { if (sc) { on(sc); sc.readOnly = true; sc.value = m[n] > 1 ? +(m[ln] / (m[n] - 1)).toFixed(3) : 0; } }
          else bindNum(sc, m, sp, 0.001, 10000, 1);
          if (lc) bindNum(lc, m, ln, 0.001, 100000, 1, () => { if (m[md] === 'il' && sc) sc.value = m[n] > 1 ? +(m[ln] / (m[n] - 1)).toFixed(3) : 0; if (m[md] === 'sl' && ic) ic.value = m[sp] > 0 ? Math.floor(m[ln] / m[sp] + 1e-9) + 1 : ''; });
          if (!ex) { s.value = 'is'; s.disabled = true; }
          refRow(ctl(g, 'Reference element'), 'dir' + k);
          const rr = row(g, 'Reference element');
          if (rr) bindCk(addCk(g, 'prev' + k, '반대 방향 (Reverse)', rr), m, rv);
        };
        dirGroup(g1, 1); dirGroup(g2, 2);
        objRow(ctl(d, 'Object to Pattern'), g1);
      },
      pick(d, m, p) {
        if (!p || m.target === 'objects') return;
        const key = m.target;
        if (p.kind === 'edge' && Array.isArray(p.a) && Array.isArray(p.b)) m[key] = { edge: [p.a, p.b], name: p.name || '찍은 모서리' };
        else if ((p.kind === 'sketch_line' || p.kind === 'line') && Array.isArray(p.a) && Array.isArray(p.b)) m[key] = { edge: [p.a, p.b], name: p.name || '찍은 선' };
        else if (p.kind === 'face' && p.feature) m[key] = { feature: p.feature, face: p.face, name: p.name || `Face.${p.face}` };
        else if (p.kind === 'plane' && p.feature) m[key] = { feat: p.feature, name: p.name };
        else return;
        m.target = 'objects';
        return `${LBL[key]} = ${m[key].name} (다음 고르기는 Object to Pattern)`;
      },
      sel(m, was) {
        if (!P) return;
        if (m.target === 'objects') {
          const ids = Array.isArray(P.selIds) && P.selIds.length ? P.selIds : P.selId != null ? [P.selId] : [];
          const old = (was && Array.isArray(was.selIds) && was.selIds.length ? was.selIds : was && was.selId != null ? [was.selId] : []);
          if (JSON.stringify(ids) === JSON.stringify(old)) return;
          const fs = featsOf(ids); if (!fs.length) return;
          m.objects = fs;
          return `Object to Pattern = ${fs.map(o => o.name).join(', ')}`;
        }
        if (P.selId == null || P.selId === (was && was.selId)) return;
        const s = surfAll().find(x => x.id === P.selId); if (!s) return;
        const key = m.target; m[key] = { feat: s.id, name: s.name }; m.target = 'objects';
        return `${LBL[key]} = ${s.name}`;
      },
      ok: m => {
        const ex = !!(P && P.patternEx), objs = m.objects.map(o => o.id);
        if (circ) {
          if (bad(m.count, 2, ex ? 36 : 16)) return `Instance(s) 는 2 ~ ${ex ? 36 : 16}`;
          if (bad(m.r, 0, 1000)) return 'Radial Offset 은 0 ~ 1000 mm';
          if (!ex) return ['ApplyCircPattern', { count: Math.round(m.count), radius_offset: m.r }];
          const sg = m.rev ? -1 : 1;
          if (m.mode === 'step' && bad(m.step, 0.1, 360)) return 'Angular spacing 은 0.1 ~ 360°';
          if (m.mode === 'total' && bad(m.total, 0.1, 360)) return 'Total angle 은 0.1 ~ 360°';
          const a = { count: Math.round(m.count), radius_offset: m.r, objects: objs, axis: refOf(m.axis),
            angle_step: m.mode === 'step' ? sg * m.step : m.mode === 'crown' && m.rev ? -360 / Math.round(m.count) : 0, total_angle: m.mode === 'total' ? sg * m.total : 0 };
          return ['ApplyCircPattern', a];
        }
        const solve = k => { const md = m['mode' + k], n = m[k === 1 ? 'nx' : 'ny'], s = m[k === 1 ? 'sx' : 'sy'], L = m['len' + k];
          if (md === 'il') return [n, n > 1 ? L / (n - 1) : 0];
          if (md === 'sl') return [s > 0 ? Math.floor(L / s + 1e-9) + 1 : NaN, s];
          return [n, s]; };
        const [nx, sx] = solve(1), [ny, sy] = solve(2);
        if (bad(nx, 1, ex ? 20 : 8) || bad(ny, 1, ex ? 20 : 8)) return `Instance(s) 는 방향마다 1 ~ ${ex ? 20 : 8}`;
        if (!Number.isFinite(sx) || !Number.isFinite(sy) || sx > 10000 || sy > 10000) return 'Spacing·Length 를 넣으세요';
        const a = { nx: Math.round(nx), ny: Math.round(ny), sx: (m.rev1 ? -1 : 1) * sx, sy: (m.rev2 ? -1 : 1) * sy };
        if (!ex) return ['ApplyRectPattern', a];
        return ['ApplyRectPattern', Object.assign(a, { objects: objs, dir1: refOf(m.dir1), dir2: refOf(m.dir2) })];
      },
    };
  }

  function multiExtrude(cut) {
    return {
      solid: cut,
      init: (_, ed) => {
        const c = skClosed();
        if (ed && ed.v) {
          return { sketch: ed.v.sketch || 0, lengths: (ed.v.lengths || [20]).slice(), cur: 0, second_length: ed.v.second_length || 0, reverse: !!ed.v.reverse };
        }
        const pf = P && P.profile, s = (pf && c.find(x => x.id === pf.id)) || c[c.length - 1];
        const domCnt = Math.max(1, (s && s.domains) || 1);
        return { sketch: s ? s.id : 0, lengths: Array.from({ length: domCnt }, (_, i) => 20 + i * 15), cur: 0, second_length: 0, reverse: false };
      },
      dec(d, m) {
        const body = d.querySelector('.db'); if (!body) return;
        let wrap = body.querySelector('[data-mp-wrap]');
        if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.mpWrap = '1'; body.append(wrap); }
        const c = skClosed(), curSk = c.find(s => s.id === m.sketch), domCnt = Math.max(1, (curSk && curSk.domains) || m.lengths.length || 1);
        while (m.lengths.length < domCnt) m.lengths.push(20);
        if (m.lengths.length > domCnt) m.lengths.length = domCnt;
        if (m.cur >= domCnt) m.cur = domCnt - 1;
        const again = () => this.dec(d, m);
        wrap.innerHTML =
          `<fieldset><legend>${cut ? '멀티 포켓 도메인별 깊이' : '멀티 패드 도메인별 높이'}</legend>` +
          `<div class="f"><label>대상 스케치</label><select data-on="1" data-k="sk">` +
          (c.length ? c.map(s => `<option value="${s.id}" ${s.id === m.sketch ? 'selected' : ''}>${esc(s.name)} (도메인 ${s.domains || 1}개)</option>`).join('') : `<option value="0">닫힌 스케치 없음</option>`) +
          `</select></div>` +
          `<div class="lst" style="max-height:110px;overflow:auto;margin:6px 0">` +
          m.lengths.map((ln, i) => `<div class="${i === m.cur ? 'on' : ''}" data-i="${i}" style="display:flex;justify-content:space-between;padding:4px 8px;cursor:pointer"><span><b>도메인 ${i + 1}</b> (Extrusion Domain.${i + 1})</span><span><b>${ln}</b> mm</span></div>`).join('') +
          `</div>` +
          `<div class="f"><label>선택 도메인 ${cut ? '깊이' : '길이'}</label><input type="number" data-on="1" data-k="dlen" min="0" max="2000" step="1" value="${m.lengths[m.cur] ?? 20}"><span class="u">mm</span></div>` +
          `<div class="f"><label>둘째 한계 길이</label><input type="number" data-on="1" data-k="sec" min="0" max="2000" step="1" value="${m.second_length}"><span class="u">mm</span></div>` +
          `<label class="ck"><input type="checkbox" data-on="1" data-k="rev" ${m.reverse ? 'checked' : ''}>방향 반전 (Reverse Direction)</label></fieldset>`;
        const skSel = wrap.querySelector('[data-k="sk"]');
        if (skSel) skSel.onchange = () => { m.sketch = +skSel.value; m.cur = 0; again(); };
        wrap.querySelectorAll('[data-i]').forEach(r => { r.onclick = () => { m.cur = +r.dataset.i; again(); }; });
        const dl = wrap.querySelector('[data-k="dlen"]');
        if (dl) dl.oninput = () => {
          m.lengths[m.cur] = +dl.value || 0;
          const rowSpan = wrap.querySelector(`[data-i="${m.cur}"] span:last-child`);
          if (rowSpan) rowSpan.innerHTML = `<b>${m.lengths[m.cur]}</b> mm`;
        };
        const sc = wrap.querySelector('[data-k="sec"]'); if (sc) sc.oninput = () => { m.second_length = +sc.value || 0; };
        const rv = wrap.querySelector('[data-k="rev"]'); if (rv) rv.onchange = () => { m.reverse = rv.checked; };
      },
      pick(d, m, p) { if (p.kind === 'sketch_line' && p.sketch) { m.sketch = p.sketch; return `스케치 = ${p.name}`; } },
      ok: m => {
        if (!m.sketch) return '먼저 하나 이상의 닫힌 도형이 있는 Sketch 를 그리세요';
        if (!m.lengths.some(x => x > 0)) return '적어도 한 도메인의 길이는 0 보다 커야 합니다';
        return ['ApplyMultiExtrude', { sketch: m.sketch, lengths: m.lengths, second_length: m.second_length || 0, reverse: !!m.reverse, cut }];
      },
    };
  }

  function draftedFilleted(cut) {
    return {
      solid: cut,
      init: (_, ed) => {
        const c = skClosed();
        if (ed && ed.v) return Object.assign({ sketch: 0, length: 25, draft_deg: 5, lateral_r: 3, first_r: 2, second_r: 0, reverse: false }, ed.v);
        const pf = P && P.profile, s = (pf && c.find(x => x.id === pf.id)) || c[c.length - 1];
        return { sketch: s ? s.id : 0, length: 25, draft_deg: 5, lateral_r: 3, first_r: 2, second_r: 0, reverse: false };
      },
      dec(d, m) {
        const c = skClosed(), fs = group(d, 'First Limit & Profile') || d.querySelector('.db fieldset'), again = () => this.dec(d, m);
        bindNum(ctl(d, 'Length'), m, 'length', 1, 2000, 1);
        const pr = row(d, 'Profile') || (fs && fs.querySelector('[data-px="df_prof"]'));
        if (pr) pr.dataset.px = 'df_prof';
        const pc = pr && pr.querySelector('input, select');
        if (pc && c.length) toSelect(pc, c.map(s => [s.id, s.name]), m.sketch, v => { m.sketch = +v; again(); });
        else info(pc, '닫힌 스케치 없음', '먼저 닫힌 윤곽 Sketch 를 그리세요');
        info(ctl(d, 'Second Limit'), '스케치 기준 평면 (자동 중립면)', '스케치 평면을 시작 한계 및 구배 중립면으로 사용합니다');
        bindNum(ctl(d, 'Draft Angle'), m, 'draft_deg', -40, 40, 1);
        bindNum(ctl(d, 'Lateral radius'), m, 'lateral_r', 0, 200, 0.5);
        bindNum(ctl(d, 'First limit radius'), m, 'first_r', 0, 200, 0.5);
        bindNum(ctl(d, 'Second limit radius'), m, 'second_r', 0, 200, 0.5);
        if (fs) bindCk(addCk(fs, 'df_rev', '방향 반전 (Reverse Direction)'), m, 'reverse');
      },
      pick(d, m, p) { if (p.kind === 'sketch_line' && p.sketch) { m.sketch = p.sketch; return `윤곽 스케치 = ${p.name}`; } },
      ok: m => {
        if (!m.sketch) return '먼저 닫힌 윤곽 Sketch 를 그리세요';
        if (bad(m.length, 0.5, 2000)) return '길이는 0.5 ~ 2000 mm 사이여야 합니다';
        return ['ApplyDraftedFilletedExtrude', { sketch: m.sketch, length: m.length, draft_deg: m.draft_deg || 0, lateral_r: m.lateral_r || 0, first_r: m.first_r || 0, second_r: m.second_r || 0, reverse: !!m.reverse, cut }];
      },
    };
  }

  function thinExtrude(cut) {
    return {
      solid: cut,
      init: (_, ed) => {
        const sks = skAll();
        if (ed && ed.v) return Object.assign({ sketch: 0, length: 20, second_length: 0, t1: 2, t2: 0, neutral: false, reverse: false }, ed.v);
        const pf = P && P.profile, s = (pf && sks.find(x => x.id === pf.id)) || sks[sks.length - 1];
        return { sketch: s ? s.id : 0, length: 20, second_length: 0, t1: 2, t2: 0, neutral: false, reverse: false };
      },
      dec(d, m) {
        const body = d.querySelector('.db'); if (!body) return;
        let wrap = body.querySelector('[data-thin-wrap]');
        if (!wrap) { body.innerHTML = ''; wrap = el('div', ''); wrap.dataset.thinWrap = '1'; body.append(wrap); }
        const sks = skAll();
        wrap.innerHTML =
          `<fieldset><legend>${cut ? '박판 포켓 정의 (Thin Pocket)' : '박판 패드 정의 (Thin Pad)'}</legend>` +
          `<div class="f"><label>대상 스케치</label><select data-on="1" data-k="sk">` +
          (sks.length ? sks.map(s => `<option value="${s.id}" ${s.id === m.sketch ? 'selected' : ''}>${esc(s.name)}</option>`).join('') : `<option value="0">스케치 없음</option>`) +
          `</select></div>` +
          `<div class="f"><label>첫째 한계 길이</label><input type="number" data-on="1" data-k="l1" min="0" max="2000" step="1" value="${m.length}"><span class="u">mm</span></div>` +
          `<div class="f"><label>둘째 한계 길이</label><input type="number" data-on="1" data-k="l2" min="0" max="2000" step="1" value="${m.second_length}"><span class="u">mm</span></div>` +
          `<div class="f"><label title="닫힌 윤곽의 안쪽으로 두께">두께 1 안쪽 (Thickness1)</label><input type="number" data-on="1" data-k="t1" min="0" max="200" step="0.5" value="${m.t1}"><span class="u">mm</span></div>` +
          `<div class="f"><label title="닫힌 윤곽의 바깥쪽으로 두께">두께 2 바깥쪽 (Thickness2)</label><input type="number" data-on="1" data-k="t2" min="0" max="200" step="0.5" value="${m.t2}"><span class="u">mm</span></div>` +
          `<label class="ck"><input type="checkbox" data-on="1" data-k="neu" ${m.neutral ? 'checked' : ''}>중립 섬유 대칭 두께 (Neutral fiber)</label>` +
          `<label class="ck"><input type="checkbox" data-on="1" data-k="rev" ${m.reverse ? 'checked' : ''}>방향 반전 (Reverse Direction)</label></fieldset>`;
        wrap.querySelector('[data-k="sk"]').onchange = e => { m.sketch = +e.target.value; };
        wrap.querySelector('[data-k="l1"]').oninput = e => { m.length = +e.target.value || 0; };
        wrap.querySelector('[data-k="l2"]').oninput = e => { m.second_length = +e.target.value || 0; };
        wrap.querySelector('[data-k="t1"]').oninput = e => { m.t1 = +e.target.value || 0; };
        wrap.querySelector('[data-k="t2"]').oninput = e => { m.t2 = +e.target.value || 0; };
        wrap.querySelector('[data-k="neu"]').onchange = e => { m.neutral = e.target.checked; };
        wrap.querySelector('[data-k="rev"]').onchange = e => { m.reverse = e.target.checked; };
      },
      ok: m => {
        if (!m.sketch) return '박판 돌출할 Sketch 를 선택하세요';
        if (m.length + m.second_length <= 0) return '첫째·둘째 한계 길이 합계가 0 보다 커야 합니다';
        return ['ApplyThinExtrude', { sketch: m.sketch, length: m.length, second_length: m.second_length, t1: m.t1, t2: m.t2, neutral: !!m.neutral, reverse: !!m.reverse, cut }];
      },
    };
  }

  let lastMenu = ['', 0];
  let preset = null;
  let presetTransform = null;
  let pendingEdit = null, seenEditSeq = 0;
  const openBoolean = (op, tool, target) => {
    const ext = tool && typeof tool === 'object' ? tool : null;
    let t = ext ? NaN : Number(tool), g = target == null ? null : Number(target);
    if (g != null && t === 0) { t = g; g = 0; }
    preset = { op: OPS.includes(op) || op === 'Union Trim' ? op : null, tool: t, target: g, ext }; window.openDlg('pd_boolean');
  };
  document.addEventListener('click', e => { const r = e.target.closest && e.target.closest('.mi'); if (r) lastMenu = [(r.dataset.en || r.textContent).trim(), performance.now()]; }, true);
  const menuOp = () => { const k = performance.now() - lastMenu[1] < 1000 && /^(Assemble|Add|Remove|Intersect|Union Trim)(\.\.\.)?$/.exec(lastMenu[0]); return k ? k[1] : 'Add'; };
  const menuTransformKind = () => {
    const m = performance.now() - lastMenu[1] < 1200 ? lastMenu[0].replace(/\.\.\.$/, '').trim() : '';
    if (/^Rotation$/i.test(m)) return 'Rotate';
    if (/^Symmetry$/i.test(m)) return 'Symmetry';
    if (/^Scaling$/i.test(m)) return 'Scale';
    if (/^Affinity$/i.test(m)) return 'Affinity';
    if (/^Axis To Axis$/i.test(m)) return 'AxisToAxis';
    return 'Translate';
  };
  const menuNoOp = () => null;

  const mkSimpleDlg = (title, menuPath, groupLabel, fields) => ({
    title, menuPath, workbench: 'Part Design', status: 'done',
    tabs: [{ name: title.replace(/ Definition$/, ''), groups: [{ label: groupLabel, fields }] }],
    buttons: ['OK', 'Cancel', 'Preview'],   // 모든 피처 창에 미리보기 (대표님 12/02)
  });
  const COMBINE = { title: 'Combine Definition', menuPath: 'Insert > Sketch-Based Features > Solid Combine...', workbench: 'Part Design', status: 'done',
    tabs: [{ name: 'Combine', groups: ['First component', 'Second component'].map(label => ({ label, fields: [
      { type: 'selection', label: 'Profile', value: 'No selection' }, { type: 'check', label: 'Normal to profile', checked: true }, { type: 'selection', label: 'Direction', value: 'No selection' }] })) }],
    buttons: ['OK', 'Cancel', 'Preview'] };
  const REMOVE_FACE_DLG = mkSimpleDlg('Remove Face Definition', 'Insert > Dress-Up Features > Remove Face...', '제거할 면 / 구멍 (Faces to remove)', [
    { type: 'selection', label: 'Faces to remove', value: 'No selection' },
  ]);
  const SEW_SURFACE_DLG = mkSimpleDlg('Sew Surface Definition', 'Insert > Surface-Based Features > Sew Surface...', '서피스 꿰매기 (Sew Surface)', [
    { type: 'selection', label: 'Object to sew', value: 'No selection' },
    { type: 'check', label: 'Reverse Direction', checked: false },
  ]);
  const CHORDAL_FILLET_DLG = mkSimpleDlg('Chordal Fillet Definition', 'Insert > Dress-Up Features > Chordal Fillet...', '현 길이 필렛 (Chordal Fillet)', [
    { type: 'number', label: 'Chordal Length', value: 5, unit: 'mm' },
    { type: 'selection', label: 'Edges to fillet', value: 'No selection' },
  ]);
  const FACE_FILLET_DLG = mkSimpleDlg('Face-Face Fillet Definition', 'Insert > Dress-Up Features > Face-Face Fillet...', '면-면 필렛 (Face-Face Fillet)', [
    { type: 'number', label: 'Radius', value: 4, unit: 'mm' },
    { type: 'selection', label: 'Faces to fillet', value: 'No selection' },
  ]);
  const TRITANGENT_FILLET_DLG = mkSimpleDlg('Tritangent Fillet Definition', 'Insert > Dress-Up Features > Tritangent Fillet...', '삼접 풀-라운드 필렛 (Tritangent Fillet)', [
    { type: 'selection', label: 'Face to remove', value: 'No selection' },
  ]);
  const REPLACE_FACE_DLG = mkSimpleDlg('Replace Face Definition', 'Insert > Dress-Up Features > Replace Face...', '면 바꾸기 (Replace Face)', [
    { type: 'selection', label: 'Target face', value: 'No selection' },
    { type: 'selection', label: 'Replacing surface', value: 'No selection' },
    { type: 'check', label: 'Reverse Direction', checked: false },
  ]);
  const USER_PATTERN_DLG = mkSimpleDlg('User Pattern Definition', 'Insert > Transformation Features > User Pattern...', '사용자 패턴 (User Pattern)', [
    { type: 'selection', label: 'Positions Sketch', value: 'No selection' },
    { type: 'selection', label: 'Object to Pattern', value: 'PartBody' },
  ]);
  const REMOVE_LUMP_DLG = mkSimpleDlg('Remove Lump Definition', 'Insert > Boolean Operations > Remove Lump...', '덩어리 제거 (Remove Lump)', [
    { type: 'selection', label: 'Lump face', value: 'No selection' },
    { type: 'check', label: 'Keep only selected lump', checked: false },
  ]);
  const VAR_DRAFT_DLG = mkSimpleDlg('Variable Angle Draft Definition', 'Insert > Dress-Up Features > Variable Angle Draft...', 'Variable Angle Draft', [
    { type: 'number', label: 'Angle', value: 5, unit: 'deg' },
    { type: 'number', label: 'End angle', value: 15, unit: 'deg' },
    { type: 'selection', label: 'Face(s) to draft', value: 'No selection' },
    { type: 'selection', label: 'Neutral element', value: 'No selection' },
    { type: 'selection', label: 'Pulling direction', value: 'No selection' },
  ]);
  const REFLECT_DRAFT_DLG = mkSimpleDlg('Draft Reflect Line Definition', 'Insert > Dress-Up Features > Draft Reflect Line...', 'Draft Reflect Line', [
    { type: 'number', label: 'Angle', value: 5, unit: 'deg' },
    { type: 'selection', label: 'Face(s) to draft', value: 'No selection' },
    { type: 'check', label: 'Define parting element', checked: false },
    { type: 'select', label: 'Parting element', options: ['축을 지나는 평면 (자동)'] },
    { type: 'check', label: 'Both sides', checked: false },
  ]);
  const THIN_PAD_DLG = mkSimpleDlg('Thin Pad Definition', 'Insert > Sketch-Based Features > Pad (Thin)...', '박판 패드', []);
  const THIN_POCKET_DLG = mkSimpleDlg('Thin Pocket Definition', 'Insert > Sketch-Based Features > Pocket (Thin)...', '박판 포켓', []);
  const PC_CREATE_DLG = mkSimpleDlg('Powercopy Definition', 'Insert > Advanced Replication Tools > PowerCopy Creation...', '파워카피 작성', []);
  const PC_INST_DLG = mkSimpleDlg('Insert Object', 'Insert > Instantiate From Selection...', '파워카피 넣기', []);

  const ensureCustomDialogs = () => {
    if (!CAT || !CAT.dialogs) return;
    if (!CAT.dialogs.pd_combine) CAT.dialogs.pd_combine = COMBINE;
    if (!CAT.dialogs.pd_remove_face) CAT.dialogs.pd_remove_face = REMOVE_FACE_DLG;
    if (!CAT.dialogs.pd_sew_surface) CAT.dialogs.pd_sew_surface = SEW_SURFACE_DLG;
    if (!CAT.dialogs.pd_chordal_fillet) CAT.dialogs.pd_chordal_fillet = CHORDAL_FILLET_DLG;
    if (!CAT.dialogs.pd_face_fillet) CAT.dialogs.pd_face_fillet = FACE_FILLET_DLG;
    if (!CAT.dialogs.pd_tritangent_fillet) CAT.dialogs.pd_tritangent_fillet = TRITANGENT_FILLET_DLG;
    if (!CAT.dialogs.pd_replace_face) CAT.dialogs.pd_replace_face = REPLACE_FACE_DLG;
    if (!CAT.dialogs.pd_user_pattern) CAT.dialogs.pd_user_pattern = USER_PATTERN_DLG;
    if (!CAT.dialogs.pd_remove_lump) CAT.dialogs.pd_remove_lump = REMOVE_LUMP_DLG;
    if (!CAT.dialogs.pd_thin_pad) CAT.dialogs.pd_thin_pad = THIN_PAD_DLG;
    if (!CAT.dialogs.pd_variable_angle_draft) CAT.dialogs.pd_variable_angle_draft = VAR_DRAFT_DLG;
    // Draft: 면·중립면·당기는 방향 고르기가 들어감 (state.draftEx) → "일부 구현" 표시를 뗌
    if (CAT.dialogs.pd_draft && P && P.draftEx) CAT.dialogs.pd_draft.status = 'done';
    if (!CAT.dialogs.pd_draft_reflect_line) CAT.dialogs.pd_draft_reflect_line = REFLECT_DRAFT_DLG;
    if (!CAT.dialogs.pd_powercopy_create) CAT.dialogs.pd_powercopy_create = PC_CREATE_DLG;
    if (!CAT.dialogs.pd_powercopy_instantiate) CAT.dialogs.pd_powercopy_instantiate = PC_INST_DLG;
    { const cs = CAT.dialogs.pd_close_surface; if (cs && Array.isArray(cs.buttons) && !cs.buttons.includes('Preview')) cs.buttons = cs.buttons.concat('Preview'); }
    if (!CAT.dialogs.pd_thin_pocket) CAT.dialogs.pd_thin_pocket = THIN_POCKET_DLG;
    if (!CAT.dialogs.pd_multi_pocket && CAT.dialogs.pd_multi_pad) {
      CAT.dialogs.pd_multi_pocket = Object.assign(JSON.parse(JSON.stringify(CAT.dialogs.pd_multi_pad)), { title: 'Multi-Pocket Definition', menuPath: 'Insert > Sketch-Based Features > Multi-Pocket...', status: 'done' });
    }
    if (!CAT.dialogs.pd_drafted_filleted_pocket && CAT.dialogs.pd_drafted_filleted_pad) {
      CAT.dialogs.pd_drafted_filleted_pocket = Object.assign(JSON.parse(JSON.stringify(CAT.dialogs.pd_drafted_filleted_pad)), { title: 'Drafted Filleted Pocket Definition', menuPath: 'Insert > Sketch-Based Features > Drafted Filleted Pocket...', status: 'done' });
    }
    if (!CAT.dialogs.pd_removed_multi_sections && CAT.dialogs.pd_multi_sections_solid) {
      CAT.dialogs.pd_removed_multi_sections = Object.assign(JSON.parse(JSON.stringify(CAT.dialogs.pd_multi_sections_solid)), { title: 'Removed Multi-sections Solid Definition', menuPath: 'Insert > Sketch-Based Features > Removed Multi-sections Solid...', status: 'done' });
    }
  };

  // ───── 창 열기: 단추·메뉴·단축키·Power Input·트리 더블클릭 수정이 모두 openDlg 를 거친다 ─────
  const open0 = window.openDlg;
  const buttons = (d, fn) => d.querySelectorAll('.bt button').forEach(b => { if (!b.classList.contains('more')) b.onclick = () => fn(tx(b)); });
  // ───── 3D 방향·남는 쪽 화살표 (대표님 12/02: "패드를 눌렀을때 방향 나오게, 자를 때도 남는 방향") ─────
  // 창 값(def.ok 가 만드는 명령)으로 화살표 자리를 계산해 part.rs 의 op:'marker' 로 보낸다. 엔진이 미리보기 메쉬에 붙여 그린다.
  // 화살표를 3D 에서 누르면 Reverse(Split 은 남는 쪽)를 뒤집는다
  const MK = (() => {
    const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const len = a => Math.sqrt(dot(a, a)), unit = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : null; };
    const ok3 = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    // 스케치(또는 GSD 곡선)의 가운데·법선·크기·선들. 원·호만 있는 스케치는 lines 에 선이 없으므로 corners(윤곽 꼭짓점)도 씀
    const geo = id => {
      const s = curvesAll().find(x => x.id === id); if (!s) return null;
      const ls = (s.lines || []).filter(l => ok3(l.a) && ok3(l.b)), sys = ls.filter(l => l.kind === 'sys'), body = ls.filter(l => l.kind !== 'sys' && l.kind !== 'axis');
      const pts = body.flatMap(l => [l.a, l.b]).concat((s.corners || []).filter(ok3)); if (!pts.length) return null;
      const c = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length);
      const H = sys.find(l => /^H/.test(l.label || '')), Vd = sys.find(l => /^V/.test(l.label || ''));
      let n = H && Vd ? unit(cross(sub(H.b, H.a), sub(Vd.b, Vd.a))) : null;
      for (let i = 0; !n && i < body.length; i++) for (let j = i + 1; !n && j < body.length; j++) n = unit(cross(sub(body[i].b, body[i].a), sub(body[j].b, body[j].a)));
      for (let i = 1; !n && i + 1 < pts.length; i++) n = unit(cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0])));
      const size = Math.max(10, 2 * Math.max(...pts.map(p => len(sub(p, c)))));
      return { s, c, n, size, body, ls };
    };
    const line = (at, dir, l) => ({ kind: 'line', at, dir, len: l });
    // 더하기(Pad 류)는 돌출 끝에서 바깥으로, 깎기(Pocket 류)는 윤곽에서 파 들어가는 쪽으로
    const extrude = (g, sign, l, both, cut) => {
      if (!g || !g.n) return [];
      const a = clamp(g.size * 0.5, 8, 80), one = d => { const dir = mul(g.n, d); return cut ? line(g.c, dir, a) : line(add(g.c, mul(dir, l)), dir, a); };
      return [one(sign)].concat(both ? [one(-sign)] : []);
    };
    // 명령 → 화살표 목록
    const arrows = r => {
      if (!Array.isArray(r)) return [];
      const [c, a] = r; if (!a) return [];
      switch (c) {
        case 'ApplyPocket': { const g = geo(a.sketch); return extrude(g, a.reverse ? 1 : -1, 0, !!a.mirrored, true); }
        case 'ApplyMultiExtrude': case 'ApplyDraftedFilletedExtrude': case 'ApplyThinExtrude': {
          const g = geo(a.sketch), l = a.length || (Array.isArray(a.lengths) ? a.lengths[0] : 0) || 20;
          return extrude(g, (a.cut ? -1 : 1) * (a.reverse ? -1 : 1), l, (a.second_length || 0) > 0, !!a.cut);
        }
        case 'ApplyShaft': case 'ApplyGroove': {
          const g = geo(a.sketch); if (!g) return [];
          let p0 = [0, 0, 0], ax = null;
          if (a.axis === 'sketch_line') { const s = curvesAll().find(x => x.id === a.axis_sketch), l = s && (s.lines || []).find(l => l.i === a.axis_line); if (l) { p0 = l.a; ax = unit(sub(l.b, l.a)); } }
          else ax = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[a.axis] || null;
          if (!ax) return [];
          const center = add(p0, mul(ax, dot(sub(g.c, p0), ax)));
          const ang = Math.min(300, Math.max(20, +a.first_angle || 360)) * (a.reverse ? -1 : 1);
          return [{ kind: 'arc', center, axis: ax, from: g.c, angle: ang }, line(center, ax, clamp(g.size * 0.6, 10, 150))];
        }
        case 'ApplyRib': case 'ApplySlot': {
          const p = geo(a.center_curve), g = geo(a.profile); if (!p) return [];
          // 원호·스플라인처럼 선 목록이 비고 꼭짓점(corners)만 있는 곡선: 꼭짓점을 이어 꺾은선으로 봄
          if (!p.body.length) { const cs = (p.s.corners || []).filter(ok3); for (let i = 0; i + 1 < cs.length; i++) p.body.push({ a: cs[i], b: cs[i + 1] }); }
          if (!p.body.length) return [];
          const ref = g ? g.c : p.body[0].a, ends = [];
          p.body.forEach(l => { ends.push([l.a, sub(l.b, l.a)], [l.b, sub(l.a, l.b)]); });
          const deg = q => ends.filter(e => len(sub(e[0], q)) < 1e-3).length;
          const free = ends.filter(e => deg(e[0]) === 1), pick = (free.length ? free : ends).reduce((b, e) => len(sub(e[0], ref)) < len(sub(b[0], ref)) ? e : b);
          return [line(pick[0], pick[1], clamp(g ? g.size * 0.8 : 20, 8, 150))];
        }
        case 'ApplyLoft': case 'ApplyMultiSections': case 'ApplyMultiSectionsEx': {
          const gs = (a.sections || []).map(geo).filter(Boolean), out = [];
          for (let i = 0; i + 1 < gs.length; i++) { const d = sub(gs[i + 1].c, gs[i].c), l = len(d); if (l > 1e-3) out.push(line(gs[i].c, d, l * 0.9)); }
          return out;
        }
        case 'ApplyStiffener': {   // 두께 쪽: 양쪽 반씩이면 양쪽, 아니면 한쪽 (스케치 평면 법선 방향)
          const g = geo(a.sketch); if (!g || !g.n) return [];
          const L = clamp(g.size * 0.3, 6, 60), s = a.flip_side ? -1 : 1, out = [line(g.c, mul(g.n, s), L)];
          if (a.neutral !== false || (a.thickness2 || 0) > 0) out.push(line(g.c, mul(g.n, -s), a.neutral !== false ? L : L * 0.6));
          return out;
        }
        case 'PartDraftEx': return [Object.assign({}, a, { kind: 'draft' })];   // 중립면 네모 + 당기는 방향 (part.rs draft_arrows)
        case 'ApplyPartSplit': return a.cutter ? [{ kind: 'split', cutter: a.cutter, keep_other: !!a.keep_other }] : [];
        case 'ApplyFilletEdges': case 'ApplyChamferEdges': case 'ApplyVariableFillet': case 'ApplyChordalFillet':
          return (a.edges || []).filter(s => Array.isArray(s) && s.length === 6).slice(0, 24).map(s => {
            const A = s.slice(0, 3), B = s.slice(3), d = sub(B, A), l = len(d);
            return Object.assign(line(add(A, mul(d, 0.35)), d, clamp(l * 0.3, 3, 40)), { small: true });
          });
      }
      return [];
    };
    let cur = [], key = '', on = false;
    const send = (list, force) => {
      const k = JSON.stringify(list); if (!force && k === key) return; key = k; cur = list;
      if (window.SW && SW.send && P && P.markers) SW.send({ t: 'part', op: 'marker', arrows: list });
    };

    // ── 화면 위 겹친 그림 ──
    // 3D 메쉬로 그리면 솔리드에 묻히므로, 엔진이 준 화살표(markerArrows)를 카메라 행렬(markerVP, 화면비 1)로 화면에 비춰
    // 3D 화면 위 투명 캔버스에 그린다. 크기는 화면 픽셀 기준이라 확대·축소와 관계없이 늘 잘 보임.
    // 화살표를 누르면 그 클릭은 3D 선택으로 넘기지 않고(가로챔) 방향·남는 쪽만 뒤집는다.
    const COL = '#ff6a00', HALO = 'rgba(255,255,255,0.9)';
    let cv = null, segs = [], flipFn = null;
    const view = () => document.querySelector('#view') || (document.querySelector('#gl') || {}).parentElement;
    const canvas = () => {
      const v = view(); if (!v) return null;
      if (!cv || !cv.isConnected) {
        cv = document.createElement('canvas'); cv.id = 'pdmk';
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
        const t = v.querySelector('#tree'); t ? v.insertBefore(cv, t) : v.appendChild(cv);
      }
      return cv;
    };
    const proj = (vp, q, w, h) => {
      const cx = vp[0] * q[0] + vp[4] * q[1] + vp[8] * q[2] + vp[12], cy = vp[1] * q[0] + vp[5] * q[1] + vp[9] * q[2] + vp[13], cw = vp[3] * q[0] + vp[7] * q[1] + vp[11] * q[2] + vp[15];
      if (!(cw > 1e-6)) return null; return [(cx / cw / (w / h) + 1) * 0.5 * w, (1 - cy / cw) * 0.5 * h, cw];
    };
    const head = (g, tip, d, s) => {   // 화살촉: tip 에서 d(단위 2D) 반대쪽으로
      const nx = -d[1], ny = d[0], bx = tip[0] - d[0] * s, by = tip[1] - d[1] * s;
      g.beginPath(); g.moveTo(tip[0], tip[1]); g.lineTo(bx + nx * s * 0.45, by + ny * s * 0.45); g.lineTo(bx - nx * s * 0.45, by - ny * s * 0.45); g.closePath();
      g.lineWidth = 3; g.strokeStyle = HALO; g.stroke(); g.fillStyle = COL; g.fill();
    };
    const stroke = (g, pts, wd) => {
      if (pts.length < 2) return;
      g.lineCap = 'round'; g.lineJoin = 'round';
      [[wd + 4, HALO], [wd, COL]].forEach(([lw, c]) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); pts.slice(1).forEach(p => g.lineTo(p[0], p[1])); g.lineWidth = lw; g.strokeStyle = c; g.stroke(); });
      for (let i = 0; i + 1 < pts.length; i++) segs.push([pts[i], pts[i + 1]]);
    };
    let drawnKey = '';
    const draw = () => {
      const lst = P && Array.isArray(P.markerArrows) ? P.markerArrows : [], vp = P && Array.isArray(P.markerVP) && P.markerVP.length === 16 ? P.markerVP : null;
      const th = P && Array.isArray(P.threads) ? P.threads : [];   // 겉보기 나사 (Hole 나사 치수, 기획서 102)
      const v = view(); if (!v) return;
      const r = v.getBoundingClientRect(), w = r.width, h = r.height, dpr = Math.min(window.devicePixelRatio || 1, 2);
      const k = (lst.length || th.length) && vp ? JSON.stringify([lst, th, vp, w, h]) : '';
      if (k === drawnKey) return; drawnKey = k;
      const c = canvas(); if (!c) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      segs = []; if (!k) return;
      const P2 = q => proj(vp, q, w, h);
      // 겉보기 나사: 입구·나사 끝의 호칭 지름 원(가는 실선·점선)과 옆선 4개. 누를 수 없는 그림 (segs 에 안 넣음)
      th.forEach(t => {
        const n = unit(t.dir || [0, 0, -1]); if (!n || !ok3(t.at || [])) return;
        const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(n, a)), vv = cross(n, u), r = +t.r || 0, dp = +t.depth || 0; if (!(r > 0)) return;
        const ring = (base, dash) => { const pts = []; for (let i = 0; i <= 48; i++) { const q = i / 48 * Math.PI * 2, p = P2(add(base, add(mul(u, r * Math.cos(q)), mul(vv, r * Math.sin(q))))); if (!p) return; pts.push(p); }
          g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.setLineDash(dash); g.lineWidth = 1.2; g.strokeStyle = '#1f5fbf'; g.stroke(); g.setLineDash([]); };
        const end = add(t.at, mul(n, dp)); ring(t.at, []); if (dp > 0) { ring(end, [4, 3]);
          for (let i = 0; i < 4; i++) { const q = i * Math.PI / 2, o = add(mul(u, r * Math.cos(q)), mul(vv, r * Math.sin(q))), a0 = P2(add(t.at, o)), b0 = P2(add(end, o)); if (!a0 || !b0) continue;
            g.beginPath(); g.moveTo(a0[0], a0[1]); g.lineTo(b0[0], b0[1]); g.setLineDash([4, 3]); g.lineWidth = 1; g.strokeStyle = '#1f5fbf'; g.stroke(); g.setLineDash([]); } }
      });
      lst.forEach(m => {
        if (m.kind === 'side') {      // 자르는 면 자리의 네모 (반투명)
          const n = unit(m.dir || [0, 0, 1]); if (!n || !ok3(m.at || [])) return;
          const t = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(n, t)), vv = cross(n, u), s = (m.size || 50) / 2;
          const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => P2(add(m.at, add(mul(u, a * s), mul(vv, b * s))))); if (q.some(x => !x)) return;
          g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
          g.fillStyle = 'rgba(255,106,0,0.12)'; g.fill(); g.setLineDash([8, 5]); g.lineWidth = 2; g.strokeStyle = COL; g.stroke(); g.setLineDash([]);
          q.forEach((p, i) => segs.push([p, q[(i + 1) % 4]]));   // 네모 테두리를 눌러도 뒤집기
          return;
        }
        if (m.kind === 'arc') {
          const ax = unit(m.axis || [0, 0, 1]); if (!ax || !ok3(m.center || []) || !ok3(m.from || [])) return; const r0 = sub(m.from, m.center), pts = [];
          for (let i = 0; i <= 36; i++) { const t = (m.angle || 90) * Math.PI / 180 * i / 36, cs = Math.cos(t), sn = Math.sin(t); const p = P2(add(m.center, add(add(mul(r0, cs), mul(cross(ax, r0), sn)), mul(ax, dot(ax, r0) * (1 - cs))))); if (p) pts.push(p); }
          stroke(g, pts, 4); const a = pts[pts.length - 1], b = pts[Math.max(0, pts.length - 3)];
          if (a && b) { const d = [a[0] - b[0], a[1] - b[1]], l = Math.hypot(...d); if (l > 0.5) head(g, a, [d[0] / l, d[1] / l], 20); }
          return;
        }
        const d3 = unit(m.dir || [0, 0, 0]); if (!d3 || !ok3(m.at || [])) return;
        const p0 = P2(m.at), p1 = P2(add(m.at, mul(d3, m.len || 10))); if (!p0 || !p1) return;
        const dv = [p1[0] - p0[0], p1[1] - p0[1]], l = Math.hypot(...dv), small = !!m.small;
        if (l < 6) {   // 화면을 똑바로 향함: 점(앞으로) 또는 X(뒤로) 원
          const rr = small ? 8 : 12; g.beginPath(); g.arc(p0[0], p0[1], rr, 0, Math.PI * 2); g.lineWidth = 6; g.strokeStyle = HALO; g.stroke(); g.lineWidth = 3; g.strokeStyle = COL; g.stroke();
          if (p1[2] < p0[2]) { g.beginPath(); g.arc(p0[0], p0[1], 4, 0, Math.PI * 2); g.fillStyle = COL; g.fill(); }
          else { g.beginPath(); g.moveTo(p0[0] - 6, p0[1] - 6); g.lineTo(p0[0] + 6, p0[1] + 6); g.moveTo(p0[0] + 6, p0[1] - 6); g.lineTo(p0[0] - 6, p0[1] + 6); g.stroke(); }
          segs.push([[p0[0] - rr, p0[1]], [p0[0] + rr, p0[1]]], [[p0[0], p0[1] - rr], [p0[0], p0[1] + rr]]);
          return;
        }
        // 화면 길이: 모델 비율을 살리되 너무 작거나 크지 않게
        const L = small ? clamp(l, 28, 60) : clamp(l, 70, 160), u2 = [dv[0] / l, dv[1] / l], tip = [p0[0] + u2[0] * L, p0[1] + u2[1] * L];
        const hs = small ? 13 : 22;
        stroke(g, [p0, [tip[0] - u2[0] * hs * 0.8, tip[1] - u2[1] * hs * 0.8]], small ? 3 : 5); head(g, tip, u2, hs); segs.push([p0, tip]);
      });
    };
    (function loop() { try { draw(); } catch (_) { } requestAnimationFrame(loop); })();
    // 화살표 위 클릭 → 가로채서 뒤집기 (#cv 가 3D 클릭을 받으므로 window 캡처 단계에서 먼저 처리)
    const near = (x, y) => segs.some(([a, b]) => { const ab = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1], t = l2 > 0 ? clamp(((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / l2, 0, 1) : 0; return Math.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t) < 14; });
    let swallow = null;
    const onDown = e => {
      if (e.button !== 0 || !segs.length || !(flipFn || padDlg())) return;
      const v = view(); if (!v || !(e.target === v || (e.target.closest && e.target.closest('#view canvas')))) return;
      const r = v.getBoundingClientRect(); if (!near(e.clientX - r.left, e.clientY - r.top)) return;
      e.stopImmediatePropagation(); e.preventDefault(); swallow = e.pointerId ?? 'm';
      if (e.type === 'pointerdown') (flipFn || flipPad)();
    };
    const onUp = e => { if (swallow == null) return; e.stopImmediatePropagation(); e.preventDefault(); if (e.type === 'click') swallow = null; else if (e.type === 'pointerup') setTimeout(() => { swallow = null; }, 60); };
    window.addEventListener('pointerdown', onDown, true); window.addEventListener('mousedown', e => { if (swallow != null) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    ['pointerup', 'mouseup', 'click'].forEach(t => window.addEventListener(t, onUp, true));
    // 엔진 Pad 창(bridge.js 가 여는 Pad Definition): 화살표는 엔진이 미리보기 방향으로 줌, 누르면 Reverse Direction 체크
    const padBox = () => [...document.querySelectorAll('.dlg')].find(x => /^Pad Definition/.test((x.querySelector('.dt span') || {}).textContent || ''));
    const padDlg = () => { const st = window.SW && SW.state && SW.state(), q = st && st.dlg; return !!(q && (q.kind === 'Pad' || q.kind === 'PadEdit') && padBox()); };
    const flipPad = () => {
      const d = padBox(); if (!d) return; const ck = d.querySelectorAll('fieldset')[1]?.querySelectorAll('input[type=checkbox]') || [];
      if (ck[1]) { ck[1].checked = !ck[1].checked; ck[1].dispatchEvent(new Event('change')); say('Pad : 방향을 뒤집었습니다 (Reverse Direction)'); }
    };
    return {
      arrows,
      show: (r, force) => { on = true; send(arrows(r), force || !!(P && P.markers && !Array.isArray(P.markerArrows) && cur.length)); },
      again: () => { if (on) send(cur, true); },
      clear: () => { flipFn = null; if (!on) return; on = false; send([], true); cur = []; key = ''; },
      onFlip: fn => { flipFn = fn; },
      segs: () => segs,
    };
  })();
  // 화살표를 누르면 뒤집을 값: Reverse 가 있으면 그것, Split 은 남는 쪽
  const flipKey = m => ('reverse' in m ? 'reverse' : 'keep_other' in m ? 'keep_other' : null);

  window.openDlg = id => {
    if (id === 'pd_axis_system' && P && P.axisEx) { const ed = pendingEdit && pendingEdit.dlg === id ? pendingEdit : null; pendingEdit = null; return openAxis(ed ? axOf(ed.id) : null); }   // 좌표계는 새 창 (기획서 62B)
    ensureCustomDialogs();
    const def = DEF[id];
    let ed = pendingEdit && pendingEdit.dlg === id ? pendingEdit : null;
    pendingEdit = null;
    if (!ed && P && P.edit) cmd('ClearEditPart');
    if (!link() || (!def && !TODO.includes(id))) return open0(id);
    if (id === 'pd_boolean' && !ed) { const no = menuNoOp(); if (no) return say(`${no} : 준비 중입니다. 엔진에 아직 없는 연산입니다`); }
    open0(id);
    const d = document.querySelector('.dlg'), D = CAT.dialogs[id]; if (!d || !D) return;
    let title = D.title;
    if (!def) {
      say(`${title} : 창 모양만 있습니다. 엔진에 아직 없는 기능입니다`);
      return buttons(d, t => { if (t !== 'Cancel' && t !== 'Close') say(`${title} : 엔진에 아직 없는 기능이라 적용되지 않았습니다`); if (t !== 'Preview') d.remove(); });
    }
    const m = def.init((P && P.spec) || {}, ed), body = d.querySelector('.db');
    if (ed && def.noEdit) { cmd('ClearEditPart'); ed = null; }   // PowerCopy 틀을 두 번 누름 = 그 틀로 새로 넣기 (틀 자체를 고치는 것이 아님)
    if (id === 'pd_boolean') { title = m.op; if (ed) m.editTitle = `${m.op} — ${ed.name}`; }
    if (ed) {
      const hdr = d.querySelector('.dt span');
      if (hdr) hdr.textContent = `${title} — ${ed.name}`;
    }
    // Preview: 지금 값으로 실제로 한 번 적용해 보여 준다(새 피처면 만들고, 고치는 중이면 고친다). 다시 누르거나 OK 로 값이 바뀌면 Undo 뒤 다시, Cancel 이면 Undo
    // 고치는 중이면 처음 값 그대로의 명령을 기억해 두었다가 Cancel 때 다시 보낸다(Undo 를 쓰지 않으므로 미리보기가 실패해도 다른 것을 되돌리지 않음)
    let shown = null, before = 0;
    const orig = (() => { if (!ed) return null; try { const r = def.ok(JSON.parse(JSON.stringify(m))); return Array.isArray(r) ? r : null; } catch (_) { return null; } })();
    const send1 = r => {
      if (r[0] === 'PartDraftEx') return SW.send(Object.assign({ t: 'part', op: 'draft', mode: 'apply' }, r[1]));   // Draft: part.rs 가 직접 넣기·고치기 (edit = 고칠 피처)
      if (r[0] === 'PartUnionTrimFrom') return SW.send(Object.assign({ t: 'part', op: 'unionTrimFrom' }, r[1]));
      if (r[0] === 'PartUnionTrim' && !ed) return SW.send(Object.assign({ t: 'part' }, r[1], { op: 'unionTrim' }));   // Union Trim 넣기: 면을 함께 보내려고 part.rs 로 바로
      if (ed) {
        if (r[0] === 'ApplyBoolean' || r[0] === 'PartUnionTrim') cmd('UpdateBoolean', Object.assign({ id: ed.id }, r[1]));
        else if (r[0] === 'CommitAxisSystem' || r[0] === 'EnterPositionedSketch') cmd(r[0], r[1]);
        else cmd('UpdatePartOp', { id: ed.id, cmd: r[0], arg: r[1] });
      } else cmd(r[0], r[1]);
    };
    // 새 엔진(state.partPreview): PartPreview {cmd, args} 로 문서를 바꾸지 않고 형상만 보임. 그 엔진이 못 보이는 것(솔리드가 아직 없음·패턴 등)이면 예전처럼 실제로 넣어 보임
    let ppMode = false;
    const unshow = () => {
      if (!shown) return; shown = null;
      if (ppMode) { ppMode = false; cmd('PartPreviewClear'); return; }
      if (ed) { if (orig) send1(orig); else cmd('Undo'); return; }
      if (P && P.features > before) cmd('Undo');      // 미리보기로 피처가 실제로 생겼을 때만 되돌린다
    };
    const legacy = (r, k) => { before = (P && P.features) || 0; send1(r); shown = k; };
    const preview = () => {
      if (!ed && def.solid && noBody()) return say(needSolid(title));
      const r = def.ok(m); if (typeof r === 'string') return say(`${ed ? ed.name : title} : ${r}`);
      if (r[0] === 'EnterPositionedSketch' || r[0] === 'CommitAxisSystem') return say(`${title} : 이 방식은 미리보기 없이 OK 로 진행합니다`);
      const k = JSON.stringify(r); if (shown === k) return;
      unshow();
      if (r[0] === 'PartDraftEx') { ppMode = true; shown = k; SW.send(Object.assign({ t: 'part', op: 'draft', mode: 'preview' }, r[1])); }
      else if (P && P.partPreview && r[0] !== 'ApplyBoolean') {
        ppMode = true; shown = k; cmd('PartPreview', { cmd: r[0], args: r[1] });
        setTimeout(() => {
          if (shown !== k || !ppMode || !d.isConnected) return;
          const msg = String((window.SW && SW.state && SW.state() && SW.state().msg) || '');
          if (/^미리보기:|연결되지 않은 명령/.test(msg)) { ppMode = false; shown = null; cmd('PartPreviewClear'); legacy(r, k); }
        }, 250);
      } else legacy(r, k);
      MK.again(); setTimeout(() => MK.again(), 300);
      setTimeout(() => say(`${ed ? ed.name : title} : 미리보기 — OK 로 확정, Cancel 로 되돌림`), 400);
    };
    const closeDlg = () => {
      unshow(); MK.clear();
      if (ed) cmd('ClearEditPart');
      d.remove();
    };
    const xBtn = d.querySelector('.dt button');
    if (xBtn) xBtn.onclick = closeDlg;
    let painting = false, obs = null;
    const paint = () => {
      if (painting) return;
      painting = true;
      try {
        def.dec(d, m); lockRest(d);
        d.querySelectorAll('.tabs button').forEach((tb, i) => { if (i > 0 && !def.tabsOk) { tb.classList.add('dis'); tb.title = NO; } });
        const mb = d.querySelector('.bt .more'); if (mb) { mb.classList.add('dis'); mb.title = '추가 상세 옵션은 준비 중입니다'; }
        if (def.noPreview) d.querySelectorAll('.bt button').forEach(b => { if (tx(b) === 'Preview') b.remove(); });
        d.querySelectorAll('.bt button').forEach(b => { if (tx(b) === 'Preview') { b.classList.remove('dis'); b.title = '지금 값으로 형상을 미리 만들어 봅니다. Cancel 이면 되돌립니다'; } });
      } finally {
        if (obs) obs.takeRecords();
        painting = false;
      }
    };
    paint();
    // 화살표를 누르면 (MK 가 클릭을 가로채서) 방향·남는 쪽 뒤집기
    MK.onFlip(() => { if (!d.isConnected) return; const k = flipKey(m); if (!k) return; m[k] = !m[k]; paint(); say(`${ed ? ed.name : title} : ${k === 'reverse' ? '방향을 뒤집었습니다 (Reverse Direction)' : '남는 쪽을 바꿨습니다'}`); if (shown) preview(); });
    const mkT = setInterval(() => {
      if (!d.isConnected) { clearInterval(mkT); MK.clear(); return; }
      let r = null; try { r = def.ok(JSON.parse(JSON.stringify(m))); } catch (_) { r = null; }
      MK.show(Array.isArray(r) ? r : null);
    }, 300);
    obs = new MutationObserver(paint);
    obs.observe(body, { childList: true });
    if (window.SW && SW.onPick) {
      let focus = ''; d.addEventListener('focusin', e => { const r = e.target.closest && e.target.closest('[data-px]'); focus = r ? r.dataset.px : ''; });
      const off = SW.onPick(p => {
        if (!d.isConnected) { setTimeout(off, 0); return; }   // 지금 빼면 bridge 의 picks.forEach 가 다음 구독자(새로 연 창)를 건너뛴다
        const r = p && def.pick ? def.pick(d, m, p, focus) : null;
        if (r) { say(`${ed ? ed.name : title} : ${r}`); paint(); }
        setTimeout(() => { if (d.isConnected) paint(); }, 200);
      });
    }
    { const now = () => ({ selPlane: P && P.selPlane, selEdge: P && P.selEdge, selFace: P && P.selFaceName, selId: P && P.selId, selIds: P && P.selIds }); let was = now();
      live = () => { if (!d.isConnected) { live = null; return; } const r = def.sel ? def.sel(m, was) : null, n = now(), moved = JSON.stringify(n) !== JSON.stringify(was); was = n; if (r) say(`${ed ? ed.name : title} : ${r}`); if (r || moved) paint(); }; }
    if (!ed && def.solid && noBody()) say(needSolid(title));
    const ok = () => {
      if (!ed && def.solid && noBody()) return say(needSolid(title));
      const r = def.ok(m); if (typeof r === 'string') return say(`${ed ? ed.name : title} : ${r}`);
      if (ppMode) { ppMode = false; shown = null; cmd('PartPreviewClear'); send1(r); }
      else if (shown !== JSON.stringify(r)) { unshow(); send1(r); }
      shown = null;
      d.remove(); MK.clear();
      if (P && !P.solid) return;
      if (def.quiet) { const t = ed ? `${ed.name} 수정 적용됨` : `${title} : ${solidName()} 에 적용했습니다`; setTimeout(() => say(t), 300); }
    };
    buttons(d, t => {
      if (t === 'OK') return ok();
      if (t === 'Cancel' || t === 'Close') return closeDlg();
      if (t === 'Preview') return preview();
      say(`${title} : ${t} 은(는) 엔진에 아직 없습니다`);
    });
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } else if (e.key === 'Escape') closeDlg(); });
    const first = d.querySelector('.db input[type=number]:not(:disabled):not([readonly])'); if (first) { first.focus(); first.select(); }
  };

  // ───── 엔진이 묻는 창: 불리언에서 두 면이 조금 어긋났을 때 (37번: "정밀도를 조정할까요") ─────
  let ASK = null, shut = 0;
  const syncAsk = () => {
    const q = P && P.ask;
    if (ASK && !ASK.isConnected) { ASK = null; if (q) { shut = performance.now(); return cmd('PartCloseDialog'); } }
    if (!q) { if (ASK) { ASK.remove(); ASK = null; } return; }
    if (ASK || performance.now() - shut < 400) return;
    const name = id => ((P.bodies || []).find(b => b.id === id) || { name: 'Body' }).name;
    const d = win('Boolean — 면이 어긋나 있습니다', false); ASK = d;
    d.append(el('div', 'db', `<fieldset><legend>${esc(q.op)} : ${esc(name(q.tool))} → ${esc(name(q.target))}</legend>
      <div style="margin-top:5px">두 바디의 면이 ${q.count}곳에서 조금 어긋나 있어 경계선(단차)이 남습니다.</div>
      <div class="f"><label>어긋난 거리</label><input type="text" readonly value="${(+q.dist).toFixed(4)}"><span class="u">mm</span></div>
      <div class="f"><label>어긋난 각</label><input type="text" readonly value="${(+q.angle_deg).toFixed(4)}"><span class="u">°</span></div>
      <div style="margin-top:8px"><b>정밀도를 조정해 한 면으로 합칠까요?</b></div>
      <div style="margin-top:3px;font-size:12px">합치면 대상 바디의 치수는 그대로 두고, 더하거나 빼는 바디 쪽 면을 위 수치만큼 맞춥니다.</div></fieldset>`));
    const bt = el('div', 'bt'), close = () => { shut = performance.now(); ASK = null; d.remove(); };
    const go = snap => { cmd('ApplyBoolean', { op: q.op, target: q.target, tool: q.tool, snap }); close(); };
    [['합침', () => go(true), 'var(--ok)'], ['그대로 둠', () => go(false), ''], ['Cancel', () => { cmd('PartCloseDialog'); close(); }, 'var(--cancel)']]
      .forEach(([t, fn, c]) => { const b = el('button', '', (c ? `<i style="background:${c}"></i>` : '') + esc(t)); b.onclick = fn; bt.append(b); });
    d.append(bt);
    d.querySelector('.dt button').onclick = () => { cmd('PartCloseDialog'); close(); };
  };

  // ───── 트리에서 더블클릭·Definition... 으로 피처를 다시 열었을 때 ─────
  const syncEdit = () => {
    const ed = P && P.edit;
    if (!ed || !ed.seq || ed.seq === seenEditSeq) return;
    seenEditSeq = ed.seq;
    pendingEdit = ed;
    window.openDlg(ed.dlg);
  };

  // ───── Remove Face: 미리 면을 골랐으면 바로 지우고, 안 골랐으면 면·구멍 제거 대화상자를 열어 3D 클릭 후 지울 수 있게 함 ─────
  const openCustom = id => () => { ensureCustomDialogs(); window.openDlg(id); };
  const openTransform = kind => () => { ensureCustomDialogs(); presetTransform = kind; window.openDlg('pd_translate_rotate'); };
  const openRemoveFace = openCustom('pd_remove_face');
  const removeFace = () => {
    if (P && P.selFace) return cmd('RemoveFace', { propagate: false });
    openRemoveFace();
  };
  const openRemovedMs = openCustom('pd_removed_multi_sections');
  const openCombine = openCustom('pd_combine');
  const EXTRA_MENUS = {
    'Remove Face...': openRemoveFace,
    'Replace Face...': openCustom('pd_replace_face'),
    'Solid Combine...': openCombine,
    'Removed Multi-sections Solid...': openRemovedMs,
    'Multi-Pocket...': openCustom('pd_multi_pocket'),
    'Drafted Filleted Pocket...': openCustom('pd_drafted_filleted_pocket'),
    'Chordal Fillet...': openCustom('pd_chordal_fillet'),
    'Face-Face Fillet...': openCustom('pd_face_fillet'),
    'Tritangent Fillet...': openCustom('pd_tritangent_fillet'),
    'Draft Reflect Line...': openCustom('pd_draft_reflect_line'),
    'Variable Angle Draft...': openCustom('pd_variable_angle_draft'),
    'PowerCopy Creation...': openCustom('pd_powercopy_create'),
    'Instantiate From Selection...': openCustom('pd_powercopy_instantiate'),
    'Sew Surface...': openCustom('pd_sew_surface'),
    'Symmetry...': openTransform('Symmetry'),
    'Axis To Axis...': openTransform('AxisToAxis'),
    'Scaling...': openTransform('Scale'),
    'Affinity...': openTransform('Affinity'),
    'Translation...': openTransform('Translate'),
    'Rotation...': openTransform('Rotate'),
    'User Pattern...': openCustom('pd_user_pattern'),
    'Remove Lump...': openCustom('pd_remove_lump'),
    'Union Trim...': () => openBoolean('Union Trim'),
  };
  const EXTRA_ICONS = {
    'Remove Face': removeFace,
    pd_remove_face: openRemoveFace,
    'Replace Face': openCustom('pd_replace_face'),
    'Solid Combine': openCombine,
    'Removed Multi-sections Solid': openRemovedMs,
    'Multi-Pocket': openCustom('pd_multi_pocket'),
    'Drafted Filleted Pocket': openCustom('pd_drafted_filleted_pocket'),
    'Chordal Fillet': openCustom('pd_chordal_fillet'),
    'Face-Face Fillet': openCustom('pd_face_fillet'),
    'Tritangent Fillet': openCustom('pd_tritangent_fillet'),
    'Draft Reflect Line': openCustom('pd_draft_reflect_line'),
    'Variable Angle Draft': openCustom('pd_variable_angle_draft'),
    'PowerCopy Creation': openCustom('pd_powercopy_create'),
    'Instantiate From Selection': openCustom('pd_powercopy_instantiate'),
    'Sew Surface': openCustom('pd_sew_surface'),
    Symmetry: openTransform('Symmetry'),
    'Axis To Axis': openTransform('AxisToAxis'),
    Scaling: openTransform('Scale'),
    Affinity: openTransform('Affinity'),
    'User Pattern': openCustom('pd_user_pattern'),
    'Remove Lump': openCustom('pd_remove_lump'),
  };
  if (window.SW && SW.menus) SW.menus(EXTRA_MENUS);
  if (window.SW && SW.icons) SW.icons(EXTRA_ICONS);
  setTimeout(ensureCustomDialogs, 300);

  // ───── 엔진 → 화면: bridge.js 의 nativeState 뒤에 Part Design 상태를 받는다 ─────
  const take = p => { P = p || null; if (P && P.draftEx && typeof CAT !== 'undefined' && CAT && CAT.dialogs && CAT.dialogs.pd_draft && CAT.dialogs.pd_draft.status !== 'done') ensureCustomDialogs(); syncAsk(); syncEdit(); syncProps(); syncAxis(); hookAxis(); if (live) live(); };
  // ───── 트리 줄 두 번 누르기 → 그 피처의 Definition 창 (CATIA: 트리에서 피처를 두 번 누르면 고치는 창) ─────
  // gsd.js 는 PartBody 의 솔리드 피처(Hole·Multi-sections Solid 등)도 서피스 항목으로 받아 dblclick 을 막는다.
  // GSD 정의 창이 없는 줄이면 여기서(window 캡처, gsd.js 보다 먼저) 엔진의 EditFeature 로 보낸다
  // ───── 트리의 바디 줄 (기획서 60): 두 번 누르기 = Define In Work Object, ↑ ↓ = 순서 옮기기, Ctrl+C·Ctrl+V = 복사·붙이기 ─────
  // 줄에는 번호가 없으므로 이름으로 찾는다. 조립 트리에서는 지금 고치는 파트(.act) 아래의 줄만 내 파트의 바디, 그 밖은 다른 파트의 바디
  const rowName = r => { const n = r && r.querySelector('.nm'); if (!n) return ''; const c = n.cloneNode(true); c.querySelectorAll('small').forEach(x => x.remove()); return (n.dataset.en || c.textContent || '').trim(); };
  const bodyRow = row => {
    if (!row) return null;
    const st = window.SW && SW.state && SW.state(); if (!st || !P) return null;
    const ctx = !!document.querySelector('#tree .row.act');
    let mine = !ctx, inst = null;
    for (let li = row.closest('li'); li; li = li.parentElement && li.parentElement.closest('li')) {
      const r = li.querySelector(':scope > .row'); if (!r) continue;
      if (r.classList.contains('act')) mine = true;
      if (r !== row && inst == null && r.classList.contains('k-inst')) inst = rowName(r);
    }
    const name = rowName(row), isBody = row.classList.contains('k-body');
    if (mine && isBody) {
      let hit = null; (function w(n) { if (!n || hit) return; if (n.k === 'body' && n.label === name) hit = n; (n.c || []).forEach(w); })(st.tree);
      if (!hit) return null;
      return { mine: true, id: typeof hit.id === 'number' ? hit.id : 0, name, kids: (hit.c || []).filter(c => typeof c.id === 'number').map(c => c.id) };
    }
    if (mine || !ctx) return null;
    // 다른 파트: 인스턴스 줄(= 파트 전체) 또는 그 아래의 바디 줄. 엔진이 준 목록(P.boolSources)에서 이름으로 찾는다
    const srcs = P.boolSources || [], self = row.classList.contains('k-inst') || row.classList.contains('k-part');
    const iname = self && row.classList.contains('k-inst') ? name : inst; if (!iname) return null;
    const s = srcs.find(x => iname === x.name || iname.indexOf('(' + x.name + ')') >= 0 || iname.indexOf(x.name) >= 0); if (!s) return null;
    if (self) return { mine: false, instance: s.instance, body: null, name: s.name };
    if (!isBody) return null;
    const b = (s.bodies || []).find(x => x.name === name); if (!b) return null;
    return { mine: false, instance: s.instance, body: b.id, name: s.name + ' / ' + b.name };
  };
  let lastBody = null, clip = null;                 // 마지막으로 누른 트리 줄이 바디면 그것, 복사해 둔 바디
  // 두 번 누르기는 직접 잰다: 조립 트리는 첫 누름에 줄을 다시 그려, 브라우저의 dblclick 이 오지 않는 줄(PartBody)이 있다
  let downAt = 0, downName = '';
  window.addEventListener('pointerdown', e => {
    const row = e.target && e.target.closest && e.target.closest('#tree .row');
    lastBody = row && !e.target.closest('.tw') ? bodyRow(row) : null;
    const b = lastBody, now = Date.now(), twice = !!b && b.mine && e.button === 0 && !e.ctrlKey && !e.altKey && !e.metaKey && downName === b.name && now - downAt < 450;
    downAt = twice ? 0 : now; downName = b && b.mine ? b.name : '';
    if (twice) { cmd('DefineInWorkObject', b.id); if (b.id) cmd('SelectFeature', b.id); }
    // 조립 트리에서 지금 고치는 파트의 PartBody 줄·파트 줄: 번호 없는 줄이라 트리가 선택 색을 안 준다 → 여기서 줄과 3D 를 물들인다 (대표 12/03)
    const ctx = !!document.querySelector('#tree .row.act'), hold = e.target && e.target.closest && e.target.closest('.dlg, .tg, .menu, #layer, .pop');
    if (row && ctx && e.button === 0 && !e.ctrlKey && !e.altKey && !e.metaKey && !e.target.closest('.tw')) {
      const partRow = row.classList.contains('act') && (row.classList.contains('k-part') || row.classList.contains('k-inst'));
      const was = soft;
      soft = b && b.mine && b.id === 0 ? { cls: 'k-body', name: b.name } : partRow ? { cls: row.classList.contains('k-part') ? 'k-part' : 'k-inst', name: rowName(row) } : null;
      if (soft) { const st = SW.state(), ids = []; if (partRow) (function w(n) { if (!n) return; if (n.k === 'body') (n.c || []).forEach(c => { if (typeof c.id === 'number') ids.push(c.id); }); (n.c || []).forEach(w); })(st && st.tree); else ids.push(...b.kids); setTimeout(() => { cmd('SelectFeatures', { ids }); softMark(); }, 0); }
      else if (was) softMark();
    } else if (!hold && soft) { soft = null; softMark(); }
  }, true);
  let soft = null;
  const softMark = () => {
    const box = document.querySelector('#tree'); if (!box) return;
    box.querySelectorAll('.row.pd-soft').forEach(r => { r.classList.remove('pd-soft'); if (!soft) r.classList.remove('sel'); });
    if (!soft) return;
    const r = [...box.querySelectorAll('.row.' + soft.cls)].find(x => rowName(x) === soft.name && (x.classList.contains('act') || (bodyRow(x) || {}).mine));
    if (r) r.classList.add('sel', 'pd-soft');
  };
  { const box = document.querySelector('#tree'); if (box) new MutationObserver(() => { if (soft) softMark(); }).observe(box, { childList: true }); }
  window.addEventListener('dblclick', e => {
    const row = e.target && e.target.closest && e.target.closest('#tree .row');
    if (!row || e.target.closest('.tw') || !row.classList.contains('k-body')) return;
    const b = bodyRow(row); if (!b || !b.mine) return;
    e.stopPropagation(); e.preventDefault();          // 일은 위의 pointerdown 이 이미 했다 — 트리의 EditFeature 로 넘어가지 않게만
  }, true);
  const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable) || !!(e.target && e.target.closest && e.target.closest('#swcmdlog,.sw-selectable'));
  const dlgOpen = () => [...document.querySelectorAll('.dlg, .pop')].some(x => x.offsetParent);
  const copyBody = b => {
    b = b || lastBody;
    if (!b) { say('Copy : 트리에서 바디 줄을 먼저 누르세요 (다른 파트의 바디·파트 줄도 됩니다)'); return false; }
    clip = b; say(`Copy : ${b.name} — 붙일 파트를 활성화하고 Paste(Ctrl+V) 또는 Paste Special 을 하세요`); return true;
  };
  const pasteBody = () => {
    if (!clip) return say('Paste : 복사해 둔 바디가 없습니다 — 트리에서 바디 줄을 누르고 Copy(Ctrl+C)');
    if (!(P && P.bodyEx)) return say('Paste : 바디 붙이기는 엔진 준비 중입니다');
    pasteAs(P.linkEx ? 'link' : 'result');             // 그냥 붙이기 = 원본을 따라가는 사본 (대표 12/03). 다른 방식은 Paste Special
  };
  const pasteAs = mode => sendPart(Object.assign({ op: 'pasteBody', mode }, clip.mine ? { body: clip.id } : { instance: clip.instance, body: clip.body == null ? 0 : clip.body }));
  // Paste Special 창 (CATIA 와 같은 세 가지). 엔진이 링크를 받기 전(P.linkEx 없음)에는 As Result 만
  const pasteSpecial = () => {
    if (!clip) return say('Paste Special : 복사해 둔 바디가 없습니다 — 트리에서 바디 줄을 누르고 Copy(Ctrl+C)');
    if (typeof window.win !== 'function') return pasteBody();
    const d = window.win('Paste Special', false), link = !!(P && P.linkEx), body = el('div', 'db'), bt = el('div', 'bt');
    const soon = link ? '' : ' <small style="color:#b45309">(엔진 준비 중)</small>', off = link ? '' : 'disabled';
    const TIP = { spec: 'As Specified : 스케치·Pad 등 피처째 복사합니다. 붙인 뒤 따로 고칠 수 있습니다' + (clip.mine ? '' : ' (다른 파트 것은 그 파트의 좌표로 옵니다)'), link: 'As Result With Link : 결과 형상만 붙이고, 원본이 바뀌면 따라 바뀝니다 (원본 파트가 열려 있어야 함)', result: 'As Result : 결과 형상만 붙입니다. 원본이 바뀌어도 따라 바뀌지 않습니다' };
    body.innerHTML = `<fieldset><legend>${esc(clip.name)}</legend>
      <label class="ck"><input type="radio" name="ps" value="spec" ${off}> As Specified In Part Document${soon}</label>
      <label class="ck"><input type="radio" name="ps" value="link" ${off} ${link ? 'checked' : ''}> As Result With Link${soon}</label>
      <label class="ck"><input type="radio" name="ps" value="result" ${link ? '' : 'checked'}> As Result</label>
      <div class="f"><label></label><span data-k="tip" style="color:#64748b"></span></div></fieldset>`;
    bt.innerHTML = '<button class="ok">OK</button><button>Cancel</button>';
    d.append(body, bt);
    const tip = () => { body.querySelector('[data-k="tip"]').textContent = TIP[(body.querySelector('input:checked') || {}).value] || ''; };
    body.querySelectorAll('input').forEach(r => { r.onchange = tip; }); tip();
    const close = () => d.remove();
    bt.querySelectorAll('button').forEach(b => { const t = tx(b); b.onclick = () => { const v = (body.querySelector('input:checked') || {}).value || 'result'; close(); if (t === 'OK') pasteAs(v); }; });
    d.querySelector('.dt button').onclick = close;
    if (window.SWLang && SWLang.brand) try { SWLang.brand(d); } catch (_) {}
  };
  window.addEventListener('keydown', e => {
    if (typing(e) || dlgOpen()) return;
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    if ((k === 'ArrowUp' || k === 'ArrowDown') && !mod && !e.altKey && lastBody && lastBody.mine) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!(P && P.bodyEx)) return say('바디 순서 옮기기는 엔진 준비 중입니다');
      return sendPart({ op: 'moveBody', body: lastBody.id, dir: k === 'ArrowUp' ? -1 : 1, end: e.shiftKey });
    }
    if (!mod || e.altKey || e.shiftKey) return;
    if (k === 'c' || k === 'C') { if (lastBody) { e.preventDefault(); e.stopImmediatePropagation(); copyBody(lastBody); } else clip = null; }   // 다른 것을 복사하면 바디 복사는 잊는다
    else if ((k === 'v' || k === 'V') && clip && window.SW && SW.state && (SW.state() || {}).wb === 'pd') { e.preventDefault(); e.stopImmediatePropagation(); pasteBody(); }
  }, true);
  window.addEventListener('dblclick', e => {
    const row = e.target && e.target.closest && e.target.closest('#tree .row');
    if (!row || e.target.closest('.tw')) return;
    const nm = row.querySelector('.nm'), name = nm ? (nm.dataset.en || nm.textContent).trim() : '';
    const st = window.SW && SW.state && SW.state(); if (!name || !st) return;
    const g = st.ext && st.ext.gsd, it = g && (g.items || []).find(i => i.name === name);
    if (!it || it.def || it.t === 'sketch') return;                       // GSD 창이 있거나 GSD 항목이 아니면 원래대로
    const ids = []; (function w(n) { if (!n) return; if (n.label === name && typeof n.id === 'number') ids.push(n.id); (n.c || []).forEach(w); })(st.tree);
    const id = ids.includes(it.id) ? it.id : ids[0]; if (id == null) return;
    e.stopPropagation(); e.preventDefault();
    cmd('EditFeature', id);
  }, true);

  // 색·투명도 (대표 12/03, 기획서 61): 공용 화면이 부르는 창구. 엔진이 받기 전(P.graphicEx 없음)에는 안내만 한다
  //   PartDesign.properties(target)  — 트리·3D 오른쪽 단추 Properties (Graphic 탭)
  //   PartDesign.graphic({color:[r,g,b]|null, opacity:0..1|null, weight, type})  — 위쪽 Graphic Properties 막대가 고른 대상에 바로 적용
  //   PartDesign.graphicReset(target)  — Reset Properties
  const graphicWait = what => say(what + ' : 색·투명도는 엔진에 준비 중입니다');
  const graphicSend = (op, a) => (P && P.graphicEx ? sendPart(Object.assign({ op }, a || {})) : graphicWait(op === 'graphicReset' ? 'Reset Properties' : 'Graphic Properties'));
  const openProps = target => (P && P.graphicEx ? graphicSend('graphicOpen', { target: target == null ? null : target }) : graphicWait('Properties'));
  // Properties 창 (Graphic 탭). part.rs 가 상태의 graphic = {seq, target, name, kind, count, color, opacity, shownColor, shownOpacity, inherited} 로 대상의 지금 값을 알려 준다.
  // seq 가 바뀌면 새로 열고, 같으면 열린 창의 "지금 값" 줄만 고친다. 투명도 칸은 CATIA 처럼 0(불투명)~255(완전 투명) — 엔진에는 opacity = 1 − t/255
  let propsSeq = 0, propsDlg = null, propsFill = null;
  const hex = c => '#' + c.map(x => ('0' + Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16)).slice(-2)).join('');
  const KIND = { part: '파트', body: '바디', feature: '피처', face: '면' };
  const buildProps = g => {
    if (typeof window.win !== 'function') return;
    const d = window.win('Properties', false); propsDlg = d;
    const many = g.count > 1 ? ` 외 ${g.count - 1}개` : '';
    d.querySelector('.dt span').textContent = `Properties — ${g.name}${many}`;
    const tabs = el('div', 'tabs', '<button class="on">Graphic</button>'), body = el('div', 'db'), bt = el('div', 'bt');
    body.innerHTML = `<fieldset><legend>Fill (${KIND[g.kind] || '대상'} 색)</legend>
      <div class="f"><label>Color:</label><input type="color" data-k="color" style="width:56px;height:24px;padding:0"> <button type="button" data-k="auto" title="이 대상에 준 색을 지우고 위 단계 색을 따릅니다">Auto</button></div>
      <div class="f"><label>Transparency:</label><input type="range" data-k="tr" min="0" max="255" step="1" style="flex:1"><span data-k="trv" style="min-width:74px;text-align:right"></span></div>
      <div class="f"><label></label><span data-k="now" style="color:#64748b"></span></div></fieldset>
      <fieldset><legend>Edges · Lines</legend>
      <div class="f"><label>Linetype:</label><select data-k="lt"></select></div>
      <div class="f"><label>Thickness:</label><select data-k="lw"></select></div>
      <div class="f"><label></label><span data-k="lnow" style="color:#64748b"></span></div></fieldset>
      <fieldset><legend>Reset Properties</legend>
      <label class="ck"><input type="checkbox" data-k="kids" checked> Apply to children (아래 단계에 준 색도 지움)</label>
      <div class="f"><label></label><button type="button" data-k="reset">Reset Properties</button></div></fieldset>`;
    ['OK', 'Apply', 'Close'].forEach(b => bt.append(el('button', '', (b === 'OK' ? '<i style="background:var(--ok)"></i>' : b === 'Close' ? '<i style="background:var(--cancel)"></i>' : '') + b)));
    d.append(tabs, body, bt);
    const q = k => d.querySelector(`[data-k="${k}"]`), col = q('color'), tr = q('tr'), trv = q('trv');
    const m = { color: null, tr: null, lt: null, lw: null };           // null = 손대지 않음
    const lt = q('lt'), lw = q('lw'), face = g.kind === 'face', lineOk = !!(P && P.graphicLine) && !face;
    // 선 종류 이름은 영어가 원문(아래 공용 막대 gpMenu 와 같은 이름). 한국어는 lang.js 짝이 입힌다
    const LT_EN = ['Solid', 'Dotted', 'Dashed', 'Dot-Dashed', 'Phantom', 'Small Dotted', 'Long Dashed', 'Long Dot-Dashed'];
    lt.innerHTML = (g.types || ['Solid']).map((n, i) => `<option value="${i + 1}">${i + 1}: ${esc(LT_EN[i] || n)}</option>`).join('');
    lw.innerHTML = (g.weights || [0.13]).map((w, i) => `<option value="${i + 1}">${i + 1}: ${(+w).toFixed(2)} mm</option>`).join('');
    lt.disabled = lw.disabled = !lineOk;
    lt.onchange = () => { m.lt = +lt.value; }; lw.onchange = () => { m.lw = +lw.value; };
    const pct = () => { const t = +tr.value; trv.textContent = `${t} (${Math.round(t / 2.55)} %)`; };
    propsFill = x => {
      if (m.color == null) col.value = hex(x.color || x.shownColor || [0.62, 0.68, 0.76]);
      if (m.tr == null) { tr.value = Math.round((1 - (x.opacity != null ? x.opacity : x.shownOpacity != null ? x.shownOpacity : 1)) * 255); pct(); }
      if (m.lt == null) lt.value = String(x.type || x.shownType || 1);
      if (m.lw == null) lw.value = String(x.weight || x.shownWeight || 1);
      q('lnow').textContent = face ? '면에는 선 값을 줄 수 없습니다 (파트·바디·피처에 주세요)' : !lineOk ? '선 종류·굵기는 준비 중입니다' : (x.type || x.weight ? `지금: ${x.type ? '종류 ' + x.type : ''}${x.type && x.weight ? ', ' : ''}${x.weight ? '굵기 ' + x.weight : ''}` : '지금: 직접 준 값 없음');
      q('now').textContent = x.inherited ? '지금: 직접 준 값 없음 (위 단계를 따름)' : `지금: ${x.color ? '색 ' + hex(x.color) : '색은 위 단계'}${x.opacity != null ? ', 투명도 ' + Math.round((1 - x.opacity) * 255) : ''}`;
    };
    propsFill(g);
    col.oninput = () => { m.color = col.value; };
    tr.oninput = () => { m.tr = +tr.value; pct(); };
    const target = g.target;
    const apply = () => {
      const a = { target };
      if (m.color != null) a.color = [1, 3, 5].map(k => parseInt(m.color.slice(k, k + 2), 16) / 255);
      if (m.tr != null) a.opacity = 1 - m.tr / 255;
      if (m.lt != null) a.type = m.lt;
      if (m.lw != null) a.weight = m.lw;
      m.color = m.tr = m.lt = m.lw = null;
      if (a.color || a.opacity != null || a.type || a.weight) graphicSend('graphic', a);
    };
    const close = () => { d.remove(); propsDlg = propsFill = null; sendPart({ op: 'graphicClose' }); };
    q('auto').onclick = () => { m.color = null; graphicSend('graphic', { target, color: null }); };
    q('reset').onclick = () => { m.color = m.tr = m.lt = m.lw = null; graphicSend('graphicReset', { target, children: q('kids').checked }); };
    bt.querySelectorAll('button').forEach(b => { const t = tx(b); b.onclick = () => { if (t !== 'Close') apply(); if (t !== 'Apply') close(); }; });
    d.querySelector('.dt button').onclick = close;
    if (window.SWLang && SWLang.brand) try { SWLang.brand(d); } catch (_) {}
  };
  const syncProps = () => {
    const g = P && P.graphic; if (!g) return;
    if (g.seq !== propsSeq) { propsSeq = g.seq; buildProps(g); }
    else if (propsDlg && propsDlg.isConnected && propsFill) propsFill(g);
  };
  // ───── 좌표계 창 Axis System Definition (대표 12/05, 기획서 62B) ─────
  // 칸(Origin·X·Y·Z)을 누르면 활성 → 3D·트리에서 점·꼭짓점·모서리·면을 찍는다. 값이 바뀔 때마다 part.rs 가 미리보기를 그리고
  // 놓일 자리(P.axisDraft = {o,x,y,z})를 알려 준다. 원통(R·θ·Z)은 값 넣기·읽기의 표시 방식 — 피처에는 cyl 로 적힌다
  let axDlg = null, axM = null, axOff = null, axPaint = null, axPickAt = 0, axSelWas = null, axTimer = 0;
  const r3 = v => Math.round(v * 1000) / 1000, d2r = Math.PI / 180;
  const axSpec = m => ({ edit_id: m.edit_id || 0, cyl: m.type === 'cyl', origin: m.origin || { p: m.o }, x: m.x, y: m.y, z: m.z, rev_x: !!m.rev_x, rev_y: !!m.rev_y, rev_z: !!m.rev_z });
  const axSend = now => { clearTimeout(axTimer); const go = () => { if (axDlg && axDlg.isConnected && axM) sendPart(Object.assign({ op: 'axisPreview' }, axSpec(axM))); }; if (now) go(); else axTimer = setTimeout(go, 80); };
  const axClose = () => { clearTimeout(axTimer); if (axOff) { const off = axOff; axOff = null; setTimeout(off, 0); } if (axDlg) axDlg.remove(); const ed = axM && axM.edit_id; axDlg = axM = axPaint = null; sendPart({ op: 'axisClear' }); if (ed && P && P.edit) cmd('ClearEditPart'); };
  // 저장된 좌표계 → 창의 값. ui(창이 적어 둔 것)가 없으면 옛 방식(점·선 피처 번호와 값)에서 읽는다
  const axModel = ax => {
    const m = { edit_id: 0, type: 'cart', origin: null, o: [0, 0, 0], x: null, y: null, z: null, rev_x: false, rev_y: false, rev_z: false, field: 'origin', read: null };
    if (!ax) return m;
    m.edit_id = ax.id; m.name = ax.name; m.type = ax.cyl ? 'cyl' : 'cart'; m.field = 'x';
    const nm = (id, list) => ((list || []).find(i => i.id === id) || { name: '#' + id }).name, ui = ax.ui;
    if (ui && typeof ui === 'object') {
      if (ui.origin && Array.isArray(ui.origin.p) && !ui.origin.name) m.o = ui.origin.p.slice(0, 3); else if (ui.origin) m.origin = ui.origin;
      ['x', 'y', 'z'].forEach(k => { m[k] = ui[k] || null; m['rev_' + k] = !!ui['rev_' + k]; });
    } else {
      const r = ax.refs || [], n = ax.nums || [], rv = ax.rev || [];
      if (r[0]) m.origin = { id: r[0], name: nm(r[0], P && P.points) }; else m.o = [n[0] || 0, n[1] || 0, n[2] || 0];
      if (r[1]) m.x = { id: r[1], name: nm(r[1], P && P.curves) }; else if (n.length >= 6 && !(n[3] === 1 && !n[4] && !n[5])) m.x = { d: [n[3], n[4], n[5]], name: '방향 값' };
      if (r[2]) m.y = { id: r[2], name: nm(r[2], P && P.curves) }; else if (n.length >= 9 && !(!n[6] && n[7] === 1 && !n[8])) m.y = { d: [n[6], n[7], n[8]], name: '방향 값' };
      m.rev_x = !!rv[0]; m.rev_y = !!rv[1]; m.rev_z = !!rv[2];
    }
    if (m.origin && ax.o) m.o = ax.o.slice(0, 3);
    return m;
  };
  const axLocal = (p, fr) => { const v = [p[0] - fr.o[0], p[1] - fr.o[1], p[2] - fr.o[2]], dt = a => v[0] * a[0] + v[1] * a[1] + v[2] * a[2]; return [dt(fr.x), dt(fr.y), dt(fr.z)]; };
  const axText = (c, cyl) => (cyl ? `R ${r3(Math.hypot(c[0], c[1]))} · θ ${r3(Math.atan2(c[1], c[0]) / d2r)}° · Z ${r3(c[2])}` : `X ${r3(c[0])} · Y ${r3(c[1])} · Z ${r3(c[2])}`);
  const openAxis = ax => {
    if (!(P && P.axisEx)) return say('Axis System : 좌표계 창은 엔진 준비 중입니다');
    if (typeof window.win !== 'function') return;
    if (axDlg) axClose();
    const m = axM = axModel(ax || null), d = axDlg = window.win('Axis System Definition', false);
    if (m.edit_id) d.querySelector('.dt span').textContent = `Axis System Definition — ${m.name || ''}`;
    const body = el('div', 'db'), bt = el('div', 'bt');
    bt.innerHTML = '<button class="ok">OK</button><button>Cancel</button>';
    d.append(body, bt);
    const hot = 'outline:2px solid #f97316', pickBox = (k, v, ph) => `<input class="selection" readonly data-k="${k}" value="${esc(v || ph)}" style="flex:1;min-width:0;width:0;cursor:pointer;${m.field === k ? hot : ''}">`;
    const paint = axPaint = () => {
      const cyl = m.type === 'cyl', dr = P && P.axisDraft, fr = dr && dr.o ? dr : null;
      const o = m.origin && fr ? fr.o : m.o, oc = cyl ? [Math.hypot(o[0], o[1]), Math.atan2(o[1], o[0]) / d2r, o[2]] : o;
      const keep = document.activeElement && document.activeElement.dataset && d.contains(document.activeElement) ? document.activeElement.dataset.k : null;
      const num = (k, v, i) => `<input type="number" data-k="${k}" value="${r3(v)}" step="${cyl && i === 1 ? 15 : 5}" style="width:66px" ${m.origin ? 'disabled' : ''}>`;
      const axis = (k, label) => `<div class="f"><label>${label}:</label>${pickBox(k, m[k] && m[k].name, m.field === k ? '3D 에서 선·모서리·면·점을 찍으세요' : 'No selection')}<label class="ck" style="margin-left:6px;white-space:nowrap;flex:none"><input type="checkbox" data-k="rev_${k}" ${m['rev_' + k] ? 'checked' : ''}>Reverse</label></div>`;
      body.innerHTML = `<fieldset><legend>Axis System</legend>
        <div class="f"><label>Axis System Type:</label><select data-k="type"><option value="cart">Cartesian</option><option value="cyl">Cylindrical (R, θ, Z)</option></select></div>
        <div class="f"><label>Origin:</label>${pickBox('origin', m.origin && m.origin.name, m.field === 'origin' ? '3D 에서 점·꼭짓점·원 모서리를 찍으세요' : 'Coordinates')}</div>
        <div class="f"><label>${cyl ? 'R / θ / Z' : 'X / Y / Z'}:</label>${num('c0', oc[0], 0)}${num('c1', oc[1], 1)}${num('c2', oc[2], 2)}<span class="u">${cyl ? 'mm · ° · mm' : 'mm'}</span></div>
        ${axis('x', 'X Axis')}${axis('y', 'Y Axis')}${axis('z', 'Z Axis')}
        <div class="f"><label></label><span data-k="now" style="color:#64748b"></span></div></fieldset>
        <fieldset><legend>Point coordinates</legend>
        <div class="f"><label>Point:</label>${pickBox('read', m.read && m.read.name, m.field === 'read' ? '3D 에서 점·꼭짓점을 찍으세요' : 'No selection')}</div>
        <div class="f"><label></label><span data-k="rd" style="color:#64748b"></span></div></fieldset>`;
      const q = k => body.querySelector(`[data-k="${k}"]`);
      q('type').value = m.type; q('type').onchange = () => { m.type = q('type').value; paint(); axSend(); };
      ['origin', 'x', 'y', 'z', 'read'].forEach(k => {
        const c = q(k); c.title = '이 칸을 누른 뒤 3D 나 트리에서 고릅니다. 오른쪽 단추 = 비우기';
        c.onclick = () => { m.field = k; paint(); };
        c.oncontextmenu = e => { e.preventDefault(); if (k === 'origin') { if (m.origin && fr) m.o = fr.o.slice(0, 3); m.origin = null; } else m[k] = null; m.field = k; paint(); axSend(); };
      });
      ['c0', 'c1', 'c2'].forEach((k, i) => { const c = q(k); c.oninput = () => { const v = [0, 1, 2].map(j => +q('c' + j).value || 0); m.o = cyl ? [v[0] * Math.cos(v[1] * d2r), v[0] * Math.sin(v[1] * d2r), v[2]] : v; axSend(); }; });
      ['x', 'y', 'z'].forEach(k => { const c = q('rev_' + k); c.onchange = () => { m['rev_' + k] = c.checked; axSend(); }; });
      q('now').textContent = dr && dr.error ? dr.error : fr ? `원점 (${fr.o.map(r3).join(', ')}) · X (${fr.x.map(r3).join(', ')}) · Y (${fr.y.map(r3).join(', ')}) · Z (${fr.z.map(r3).join(', ')})` : '';
      q('now').style.color = dr && dr.error ? '#b45309' : '#64748b';
      q('rd').textContent = m.read && fr ? `이 좌표계에서 ${axText(axLocal(m.read.p, fr), cyl)}  (절대 ${m.read.p.map(r3).join(', ')})` : '점을 찍으면 이 좌표계 기준 좌표를 보여 줍니다';
      if (keep && q(keep) && !q(keep).disabled && q(keep).type === 'number') { const c = q(keep); c.focus(); }
      if (window.SWLang && SWLang.brand) try { SWLang.brand(d); } catch (_) {}
    };
    // 3D 에서 찍은 것 → 활성 칸
    const take1 = p => {
      const k = m.field, a = Array.isArray(p.a) && p.a.length === 3 ? p.a : null, b = Array.isArray(p.b) && p.b.length === 3 ? p.b : null, nmv = p.name || '';
      const isPt = p.kind === 'point' || p.kind === 'vertex' || p.kind === 'sketch_point';
      if (k === 'read') { if (!a) return null; m.read = { p: a, name: nmv || '찍은 점' }; return `좌표 읽기 = ${m.read.name}`; }
      if (k === 'origin') {
        if (p.kind === 'point' && p.feature && ((P && P.points) || []).some(x => x.id === p.feature)) m.origin = { id: p.feature, name: nmv };
        else if (isPt && a) m.origin = { p: a, name: nmv || '꼭짓점' };
        else if (p.kind === 'edge' && a && b) m.origin = { edge: { feature: p.feature, a, b }, name: (nmv || '모서리') + ' 의 중심' };
        else if (p.kind === 'face' && a) m.origin = { p: p.context && Array.isArray(p.pa) ? p.pa : a, name: (nmv || '면') + ' 위의 점' };
        else return null;
        m.field = 'x'; return `원점 = ${m.origin.name}`;
      }
      let v = null;
      const lineFeat = p.feature && ((P && P.curves) || []).some(x => x.id === p.feature) && !/^Sketch/i.test(nmv);
      if ((p.kind === 'line' || (p.kind === 'edge' && lineFeat)) && p.feature) v = { id: p.feature, name: nmv.split('\\')[0] };
      else if (p.kind === 'edge' && a && b) v = { d: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], name: nmv || '모서리' };
      else if (p.kind === 'plane' && p.feature) v = { id: p.feature, name: (nmv || '평면') + ' 의 법선' };
      else if (p.kind === 'face' && p.context && Array.isArray(p.pn)) v = { d: p.pn, name: (nmv || '면') + ' 의 법선' };
      else if (p.kind === 'face' && p.feature != null && p.face != null) v = { face: { feature: p.feature, face: p.face }, name: (nmv || '면') + ' 의 법선' };
      else if (isPt && a) v = { to: a, name: '원점 → ' + (nmv || '점') };
      if (!v) return null;
      m[k] = v; if (k === 'x') m.field = 'y';
      return `${k.toUpperCase()} 축 = ${v.name}`;
    };
    if (window.SW && SW.onPick) axOff = SW.onPick(p => { if (!d.isConnected || !p) return; const r = take1(p); if (r) { axPickAt = Date.now(); say('Axis System : ' + r); paint(); axSend(true); } });
    bt.querySelectorAll('button').forEach(b => { const t = tx(b); b.onclick = () => { const spec = axSpec(m), dr = P && P.axisDraft; if (t === 'OK' && dr && dr.error) return say('Axis System : ' + dr.error); axClose(); if (t === 'OK') sendPart(Object.assign({ op: 'axisCommit' }, spec)); }; });
    d.querySelector('.dt button').onclick = axClose;
    axSelWas = P && P.selId;
    paint(); axSend(true);
  };
  // 트리에서 고른 것(점·선·평면 피처)도 활성 칸에 — 3D 에서 방금 찍은 것은 위에서 이미 받았으므로 건너뜀
  const syncAxis = () => {
    if (!axDlg) return;
    if (!axDlg.isConnected) { axClose(); return; }
    const sel = P && P.selId, was = axSelWas; axSelWas = sel;
    if (sel != null && sel !== was && Date.now() - axPickAt > 400 && axM) {
      const m = axM, k = m.field, pt = ((P && P.points) || []).find(x => x.id === sel), ln = ((P && P.curves) || []).find(x => x.id === sel), pl = surfAll().find(x => x.id === sel && x.isPlane);
      let hit = '';
      if (k === 'origin' && pt) { m.origin = { id: pt.id, name: pt.name }; m.field = 'x'; hit = '원점 = ' + pt.name; }
      else if (k === 'read' && pt && pt.pos) { m.read = { p: pt.pos, name: pt.name }; hit = '좌표 읽기 = ' + pt.name; }
      else if ('xyz'.includes(k) && k.length === 1) {
        if (ln && !pl) m[k] = { id: ln.id, name: ln.name }; else if (pl) m[k] = { id: pl.id, name: pl.name + ' 의 법선' }; else if (pt && pt.pos) m[k] = { to: pt.pos, name: '원점 → ' + pt.name };
        if (ln || pl || pt) { hit = k.toUpperCase() + ' 축 = ' + m[k].name; if (k === 'x') m.field = 'y'; }
      }
      if (hit) { say('Axis System : ' + hit); axSend(true); }
    }
    if (axPaint) { const a = document.activeElement; if (!(a && a.type === 'number' && axDlg.contains(a))) axPaint(); else { const n = axDlg.querySelector('[data-k="now"]'), dr = P && P.axisDraft; if (n && dr && dr.o) n.textContent = `원점 (${dr.o.map(r3).join(', ')}) · X (${dr.x.map(r3).join(', ')}) · Y (${dr.y.map(r3).join(', ')}) · Z (${dr.z.map(r3).join(', ')})`; } }
  };
  const axOf = id => ((P && P.axes) || []).find(a => a.id === id) || null;
  const axAct = () => openAxis(null);
  const hookAxis = () => { try { if (typeof ACT !== 'undefined' && ACT && P && P.axisEx && ACT.gsd_axis_system !== axAct) ACT.gsd_axis_system = axAct; } catch (_) {} };
  // 트리의 좌표계 줄 두 번 누르기 → 이 창 (gsd.js 의 옛 창보다 먼저 받음). 조립 트리에서는 지금 고치는 파트의 줄만
  window.addEventListener('dblclick', e => {
    const row = e.target && e.target.closest && e.target.closest('#tree .row');
    if (!row || e.target.closest('.tw') || !(P && P.axisEx)) return;
    const ax = (P.axes || []).find(a => a.name === rowName(row)); if (!ax) return;
    if (document.querySelector('#tree .row.act')) { let mine = false; for (let li = row.closest('li'); li; li = li.parentElement && li.parentElement.closest('li')) { const r = li.querySelector(':scope > .row'); if (r && r.classList.contains('act')) mine = true; } if (!mine) return; }
    e.stopPropagation(); e.preventDefault();
    openAxis(ax);
  }, true);
  // 글 명령(ext/model/modelcmd.js)용 (12/16): 창을 열지 않고 창의 기본값에 준 값만 덮어 바로 넣는다. 돌려줌: 오류 글 또는 [엔진 명령, 값]
  const runHeadless = (id, vals) => {
    const def = DEF[id]; if (!def) return `${id}: 없는 창입니다`;
    if (def.solid && noBody()) return needSolid(id);
    const m = def.init((P && P.spec) || {}, null); Object.assign(m, vals || {});
    let r; try { r = def.ok(m); } catch (e) { return String((e && e.message) || e); }
    if (typeof r === 'string') return r; if (!Array.isArray(r)) return `${id}: 값을 만들지 못했습니다`;
    if (r[0] === 'PartDraftEx') SW.send(Object.assign({ t: 'part', op: 'draft', mode: 'apply' }, r[1]));
    else if (r[0] === 'PartUnionTrimFrom') SW.send(Object.assign({ t: 'part', op: 'unionTrimFrom' }, r[1]));
    else if (r[0] === 'PartUnionTrim') SW.send(Object.assign({ t: 'part' }, r[1], { op: 'unionTrim' }));
    else cmd(r[0], r[1]);
    return r;
  };
  const modelOf = id => { const def = DEF[id]; if (!def) return null; try { return def.init((P && P.spec) || {}, null); } catch (e) { return { error: String((e && e.message) || e) }; } };
  window.PartDesign = { axisSystem: id => openAxis(id == null ? null : axOf(id)), properties: openProps, graphic: a => graphicSend('graphic', a), graphicReset: target => graphicSend('graphicReset', { target: target == null ? null : target }), state: take, markSegs: MK.segs, markArrows: MK.arrows, dialogs: Object.keys(DEF), todo: TODO, boolean: openBoolean, removeFace, combine: openCombine, removedMultiSections: openRemovedMs, extCmd: null, run: runHeadless, model: modelOf,
    copy: () => copyBody(), paste: pasteBody, pasteSpecial, isolateLink: feature => sendPart(feature == null ? { op: 'isolateLink' } : { op: 'isolateLink', feature }), clip: () => clip, moveBody: (dir, end) => (lastBody && lastBody.mine ? sendPart({ op: 'moveBody', body: lastBody.id, dir, end: !!end }) : say('트리에서 바디 줄을 먼저 누르세요')) };
  const from = s => take(s && ((s.ext && s.ext.part) || s.part));
  if (window.SW && window.SW.onState) {
    window.SW.onState(from); if (window.SW.state) from(window.SW.state());
  } else {
    const ns0 = window.nativeState;
    window.nativeState = s => { if (ns0) ns0(s); from(s); };
    const f = raw(); if (f) f({ t: 'ready' });
  }
})();
