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
  const lockRest = d => d.querySelectorAll('.db input, .db select').forEach(c => { if (!c.dataset.on) { c.disabled = true; c.title = NO; } });
  const bad = (v, lo, hi) => !(Number.isFinite(v) && v >= lo && v <= hi);
  const solidName = () => (P && (P.solid || P.pad)) || 'Current Solid';
  const faceOr = t => (P && P.selFaceName) || t;                   // 3D 에서 면을 찍어 두었으면 그 면 이름
  const needSolid = t => `${t} : 먼저 PartBody 에 Pad 솔리드를 만드세요`;
  const noBody = () => P && !P.solid && !P.sketchPads;            // 깎을 솔리드가 아예 없음
  const surf = () => (P && P.wave ? '가장 최근 GSD Extrude 서피스' : '서피스 없음 → 기본 물결면');

  // ───── 창마다: init(처음 값) · dec(칸 묶기, 그릴 때마다) · ok(값 → [명령, 인자] 또는 오류 글) ─────
  //  solid: true = 지금 고른(또는 마지막) 솔리드에 적용하는 명령
  const OPS = ['Assemble', 'Add', 'Remove', 'Intersect'];
  const AXES = [['x', 'X Axis'], ['y', 'Y Axis'], ['z', 'Z Axis']];
  const holeAt = () => !!(P && P.holeAt && (P.holeBlock || !(P.solid && !P.sketchPads)));   // 자리를 주는 Hole 을 쓸 수 있나: 옛 엔진(holeBlock 없음)은 상자형 솔리드만 있는 문서에서 받지 않아 옛 방식
  const skAll = () => ((P && P.sketches) || []);
  const skClosed = () => skAll().filter(x => x.closed !== false);
  // Edge Fillet · Chamfer: 대상 = 3D 에서 찍은 모서리(이어진 모서리까지) → 찍은 면의 테두리 → 모든 모서리. 값 하나(key)만 보낸다
  // 모서리는 같은 클릭의 GsdPick(gsd.js 가 setTimeout 0 으로 보내고, gsd.rs 가 고른 모서리를 비움) 뒤에 도착해야 남는다 → 조금 늦게 보낸다
  const sendPart = o => { if (window.SW && SW.send) SW.send(Object.assign({ t: 'part' }, o)); };
  function edgeOp(command, label, key, spec, dflt, objLabel, does) {
    const xyz = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
    return {
      solid: true,
      init: sp => ({ [key]: sp[spec] || dflt }),
      dec(d, m) {
        bindNum(ctl(d, label), m, key, 0.5, 200, 0.5);
        const e = P && P.selEdge, f = P && P.selFaceName, can = !!(P && P.edgePick), c = ctl(d, objLabel);
        info(c, e ? (f ? `${e} + ${f}` : e) : faceOr(solidName()), (can ? '창을 연 채로 3D 에서 모서리를 찍으면 그 모서리(매끈하게 이어진 모서리까지)만, ' : '') + `면을 찍으면 그 면의 테두리 모서리, 안 찍으면 모든 모서리를 ${does}.` + (e ? ' 이 칸을 누르면 고른 모서리를 풉니다' : ''));
        if (c && e) c.onclick = () => { sendPart({ op: 'edge' }); say(`${tx(d.querySelector('.dt span')) || 'Edge'} : 고른 모서리를 풀었습니다`); setTimeout(() => { if (d.isConnected) this.dec(d, m); }, 200); };
      },
      pick(d, m, p) {
        if (p.kind === 'edge' && P && P.edgePick && xyz(p.a) && xyz(p.b)) { const e = { op: 'edge', feature: p.feature, a: p.a, b: p.b }; setTimeout(() => sendPart(e), 120); return `${objLabel} = ${p.name || '찍은 모서리'}`; }
        if (p.kind === 'face') return `${objLabel} = ${p.name || '찍은 면'} 의 테두리`;
      },
      ok: m => (bad(m[key], 0.5, 200) ? `${label} 은(는) 0.5 ~ 200 mm` : [command, { [key]: m[key] }]),
    };
  }
  function sweep(command) {
    const closed = () => skAll().filter(x => x.closed !== false);
    return {
      init: () => {
        const c = closed(), pf = P && P.profile, s = (pf && c.find(x => x.id === pf.id)) || c[c.length - 1], prof = s ? s.id : 0;
        const others = skAll().filter(x => x.id !== prof);
        return { profile: prof, center: others.length ? others[others.length - 1].id : 0 };
      },
      dec(d, m) {
        const fs = group(d, 'Definition'), mark = (label, key) => { const r = row(d, label) || (fs && fs.querySelector(`[data-px="${key}"]`)); if (r) r.dataset.px = key; return r && r.querySelector('input, select'); };
        const pc = mark('Profile', 'profile'), cc = mark('Center curve', 'center'), again = () => this.dec(d, m);
        const why = '닫힌 윤곽 스케치 하나와, 그것을 따라 밀 중심 곡선 스케치 하나가 필요합니다';
        if (closed().length && pc) toSelect(pc, closed().map(s => [s.id, s.name]), m.profile, v => { m.profile = +v; if (m.center === m.profile) m.center = 0; again(); }).title = '목록에서 고르거나, 이 칸을 누른 뒤 3D 에서 스케치 선을 찍으세요';
        else info(pc, 'No selection', why);
        const cs = skAll().filter(x => x.id !== m.profile);
        if (cs.length && cc) toSelect(cc, (m.center ? [] : [[0, 'No selection']]).concat(cs.map(s => [s.id, s.name])), m.center, v => { m.center = +v; again(); }).title = '목록에서 고르거나 3D 에서 스케치 선을 찍으세요';
        else info(cc, 'No selection', why);
      },
      // Profile 칸을 눌러 둔 채 찍으면 윤곽, 그 밖에는 중심 곡선
      pick(d, m, p, focus) {
        if (p.kind !== 'sketch_line') return;
        const s = skAll().find(x => x.id === p.sketch); if (!s) return;
        if (focus === 'profile') { if (s.closed === false) return '닫힌 윤곽이 있는 스케치를 찍으세요'; m.profile = s.id; if (m.center === s.id) m.center = 0; return `Profile = ${s.name}`; }
        if (s.id === m.profile) return '중심 곡선은 윤곽과 다른 스케치여야 합니다';
        m.center = s.id; return `Center curve = ${s.name}`;
      },
      ok: m => {
        if (!m.profile) return '먼저 닫힌 윤곽을 스케치로 그리세요';
        if (!m.center || m.center === m.profile) return '중심 곡선(Center curve)이 될 다른 스케치를 고르세요';
        if (!(P && P.sweep)) return '엔진에 아직 없습니다 (엔진 작업 중)';
        return [command, { profile: m.profile, center_curve: m.center }];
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
      init: () => {
        const list = sk(), pf = P && P.profile, s = (pf && list.find(x => x.id === pf.id)) || list[list.length - 1];
        const m = { sketch: s ? s.id : 0, axis: 'z', first: 360, second: 0, reverse: false, outer: 28, inner: 14, height: 45, xoff: 0, pickedName: '' };
        if (s) m.axis = firstAxis(m);              // 스케치에 Axis(보조선)가 있으면 그것, 없으면 H Direction
        return m;
      },
      dec(d, m) {
        const fs = group(d, 'Limits'), pa = group(d, 'Profile & Axis'), has = sk().length > 0, again = () => this.dec(d, m);
        bindNum(ctl(d, 'First angle'), m, 'first', dims && !has ? 15 : 0, 360, 1);
        const pr = row(d, 'Profile Selection') || (pa && pa.querySelector('[data-px="profile"]')), ar = row(d, 'Axis Selection') || (pa && pa.querySelector('[data-px="axis"]'));
        if (pr) pr.dataset.px = 'profile'; if (ar) ar.dataset.px = 'axis';
        const pc = pr && pr.querySelector('input, select'), ac = ar && ar.querySelector('input, select');
        [...d.querySelectorAll('[data-px^="dim"]')].forEach(r => { r.hidden = has; });
        if (has) {
          bindNum(ctl(d, 'Second angle'), m, 'second', 0, 360, 1);
          if (pc) toSelect(pc, sk().map(s => [s.id, s.name]), m.sketch, v => { m.sketch = +v; m.axis = firstAxis(m); again(); }).title = '목록에서 고르거나, 이 칸을 누른 뒤 3D 에서 스케치 선을 찍으세요';
          if (ac) toSelect(ac, axisOpts(m), m.axis, v => { m.axis = v; }).title = '목록에서 고르거나 3D 에서 스케치 선·GSD 직선을 찍으세요';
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
        if (!sk().length) return;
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
        if (!sk().length) {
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
      init: sp => ({ type: 'Dimension', depth: sp.pocket_depth || 25, wall: sp.pocket_wall || 15, mirrored: false, reverse: false, keep_inside: false }),
      dec(d, m) {
        const dep = ctl(d, 'Depth'), sync = () => { if (dep) dep.disabled = m.type !== 'Dimension'; };
        bindSel(ctl(d, 'Type'), m, 'type', t => /^(Dimension|Up to next|Up to last)$/.test(t), sync);
        bindNum(dep, m, 'depth', 1, 500, 1); sync();
        // Profile: 트리에서 고른 Sketch(없으면 아직 안 쓴 가장 최근 Sketch)를 윤곽으로 깎는다. 스케치가 없을 때만 윗면 + 벽 두께 방식
        const sel = ctl(d, 'Selection'), pf = P && P.profile, fs = group(d, 'Profile');
        if (pf) info(sel, pf.name, pf.picked ? '트리에서 고른 스케치를 윤곽(Profile)으로 깎습니다' : '아직 쓰지 않은 가장 최근 스케치를 윤곽(Profile)으로 깎습니다. 다른 스케치를 쓰려면 트리에서 고른 뒤 창을 다시 여세요');
        else info(sel, solidName() + ' 윗면', '스케치가 없어 솔리드 윗면에서 벽 두께(Wall Offset)를 남기고 안쪽을 파냅니다. 윤곽을 쓰려면 Sketch 를 그리고 트리에서 고른 뒤 Pocket 을 누르세요');
        if (fs) { const w = addNum(fs, 'wall', 'Wall Offset', 'mm', sel && sel.closest('.f')); bindNum(w, m, 'wall', 2, 200, 0.5); w.closest('.f').hidden = !!pf; }
        // 방향·대칭·안쪽 유지는 스케치 윤곽 Pocket(ApplyPocket)에서만 쓴다
        if (pf) { bindCk(ctl(d, 'Mirrored extent'), m, 'mirrored'); bindCk(ctl(d, 'Reverse Direction'), m, 'reverse'); bindCk(ctl(d, 'Reverse Side (Keep inside)'), m, 'keep_inside'); }
      },
      ok: m => {
        const next = m.type === 'Up to next' && !!(P && P.profile && P.pocketNext);    // Up to next = 처음 만나는 살까지 (엔진: through 아님 + 깊이 0). 옛 엔진·윗면 방식은 관통으로
        const through = m.type !== 'Dimension' && !next, depth = next ? 0 : through ? 500 : m.depth;
        if (!next && bad(depth, 1, 500)) return 'Depth 는 1 ~ 500 mm';
        if (P && P.profile) return ['ApplyPocket', { sketch: P.profile.id, depth, reverse: m.reverse, mirrored: m.mirrored && !next, through, keep_inside: m.keep_inside }];
        if (!(P && P.profile) && bad(m.wall, 2, 200)) return 'Wall Offset 은 2 ~ 200 mm';
        return ['ApplyPocketToActive', { wall: bad(m.wall, 2, 200) ? 15 : m.wall, depth }];
      },
    },
    // Hole: 자리 = 면 가운데 · 3D 에서 찍은 자리 · Positioning Sketch(스케치의 점·원 가운데) · 가운데 기준 X·Y · 네 귀 (36번 09 Hole Definition)
    pd_hole: {
      solid: true,
      init: sp => {
        const at = holeAt(), ps = skAll().filter(s => s.pts > 0), pf = P && P.profile, sel = at && pf && pf.picked && ps.find(s => s.id === pf.id);
        return { diameter: sp.hole_diameter || 10, depth: sp.hole_depth || 15, mode: sel ? 'sketch' : 'center', at: null, sketch: sel ? sel.id : (ps.length ? ps[ps.length - 1].id : 0), x: 0, y: 0 };
      },
      dec(d, m) {
        const fs = group(d, 'Limit'); if (!fs) return;               // Type · Thread Definition 탭은 엔진에 아직 없음
        bindNum(ctl(fs, 'Diameter'), m, 'diameter', 1, 200, 0.5); bindNum(ctl(fs, 'Depth'), m, 'depth', 1, 500, 1);
        const cell = (key, label) => { addText(fs, key, label); const r = fs.querySelector(`[data-px="${key}"]`); return [r, r.querySelector('input, select')]; };
        const at = holeAt(), again = () => this.dec(d, m);
        const [, sup] = cell('support', 'Support face'); on(sup); sup.value = faceOr(m.mode === 'pick' ? '자리에서 가장 가까운 면' : m.mode === 'sketch' ? '점에서 가장 가까운 면 — 3D 에서 면을 찍으면 그 면' : solidName() + ' 윗면'); sup.title = '구멍을 낼 면: 3D 에서 평면 면을 찍으면 그 면. 안 찍으면 윗면(자리를 준 때는 자리에서 가장 가까운 면)';
        const modes = [['center', 'Face center (면 가운데)']].concat(at ? [['pick', 'Picked point (3D 에서 면을 찍은 자리)'], ['sketch', 'Positioning Sketch (스케치의 점·원 가운데)']] : [], [['xy', 'Face center + X·Y'], ['four', '4-Corner Mounting Pattern (네 귀 구멍 — 네모 면에서만)']]);
        const [, mc] = cell('mode', 'Positioning'); toSelect(mc, modes, m.mode, v => { m.mode = v; again(); }).title = '3D 에서 면을 찍으면 그 자리로 바뀝니다';
        const [pr, pc] = cell('at', 'Position'); pr.hidden = m.mode !== 'pick'; on(pc); pc.value = m.at ? m.at.map(v => (+v).toFixed(2)).join(', ') : '3D 에서 면을 찍으세요'; pc.title = '창을 연 채로 3D 에서 솔리드의 면을 찍으면 그 점이 구멍 자리가 됩니다';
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
        if ((p.kind === 'face' || p.kind === 'point') && xyz) { m.at = xyz.map(Number); m.mode = 'pick'; return `자리 = ${m.at.map(v => v.toFixed(2)).join(', ')}`; }
        if (p.kind === 'sketch_line') { const s = skAll().find(x => x.id === p.sketch && x.pts > 0); if (s) { m.sketch = s.id; m.mode = 'sketch'; return `Positioning Sketch = ${s.name}`; } }
      },
      ok: m => {
        if (bad(m.diameter, 1, 200)) return 'Diameter 는 1 ~ 200 mm';
        if (bad(m.depth, 1, 500)) return 'Depth 는 1 ~ 500 mm';
        const a = { diameter: m.diameter, depth: m.depth }, at = holeAt();
        if (m.mode === 'pick') return m.at ? ['ApplyHole', { ...a, at: m.at }] : '3D 에서 구멍을 낼 자리(솔리드의 면)를 찍으세요. 또는 Positioning 을 바꾸세요';
        if (m.mode === 'sketch') return m.sketch ? ['ApplyHole', { ...a, sketch: m.sketch }] : '점(Point)이나 원을 그린 스케치가 없습니다';
        if (m.mode === 'center' && at) return ['ApplyHole', a];
        if (m.mode === 'xy' && (bad(m.x, -10000, 10000) || bad(m.y, -10000, 10000))) return 'Position X·Y 를 넣으세요';
        return ['ApplyHoleToActive', { ...a, four_corners: m.mode === 'four', x: m.mode === 'xy' ? m.x || 0 : 0, y: m.mode === 'xy' ? m.y || 0 : 0 }];
      },
    },
    // Shaft · Groove: Profile(닫힌 스케치) + Axis(스케치의 축·보조선·보통 선, 좌표축, 3D 에서 고른 직선) + 각도 (36번 09 p.96·99)
    // 닫힌 스케치가 없을 때의 Shaft 만 옛 치수 방식(CommitShaft)으로 만든다
    // Rib · Slot: 닫힌 윤곽 Sketch 를 중심 곡선 Sketch 를 따라 밀어 더함/깎음. Stiffener: 열린 윤곽에 두께를 주어 보강살
    pd_rib: sweep('ApplyRib'),
    pd_slot: sweep('ApplySlot'),
    // Thickness: 3D 에서 찍어 둔 면을 바깥으로(음수면 안으로) 옮긴다 (36번 04 p.162)
    pd_thickness: {
      solid: true,
      init: () => ({ t: 2 }),
      dec(d, m) {
        bindNum(ctl(d, 'Default thickness'), m, 't', -200, 200, 0.5);
        info(ctl(d, 'Default thickness faces'), faceOr('No selection'), '창을 연 채로 3D 에서 솔리드의 평면 면을 찍으세요. 양수 = 바깥으로, 음수 = 안으로');
        info(ctl(d, 'Other thickness faces'), 'No selection', '면마다 다른 두께는 엔진에 아직 없습니다');
      },
      pick(d, m, p) { if (p.kind === 'face') return `Default thickness faces = ${p.name || '찍은 면'}`; },
      ok: m => {
        if (bad(m.t, -200, 200) || m.t === 0) return 'Default thickness 는 0 이 아닌 -200 ~ 200 mm';
        if (!(P && P.thickness)) return '엔진에 아직 없습니다 (새 엔진이 실리면 됩니다)';
        if (!P.selFace) return '두께를 줄 면을 3D 에서 먼저 찍으세요';
        return ['ApplyThickness', { thickness: m.t }];
      },
    },
    // Solid Combine: 닫힌 윤곽 스케치 둘을 저마다 제 평면에 수직으로 민 기둥의 겹친 곳 (36번 04 Combine Definition)
    pd_combine: {
      init: () => { const c = skClosed(), pf = P && P.profile, a = (pf && c.find(x => x.id === pf.id)) || c[c.length - 2] || c[0], b = c.filter(x => !a || x.id !== a.id).pop(); return { first: a ? a.id : 0, second: b ? b.id : 0 }; },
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
    // Multi-sections Solid: 닫힌 윤곽 스케치 둘 이상을 목록 순서대로 이음. Guides·Spine·Coupling·Closing point 는 엔진에 아직 없음 (36번 04 p.128)
    pd_multi_sections_solid: {
      init: () => ({ sections: skClosed().filter(x => x.free !== false).map(x => x.id), cur: -1 }),
      dec(d, m) {
        const fs = group(d, 'Sections'), gs = group(d, 'Guides'), lst = fs && fs.querySelector('.lst'), again = () => this.dec(d, m), c = skClosed();
        const g = gs && gs.querySelector('.lst'); if (g) { g.innerHTML = '<div>No selection</div>'; g.title = 'Guides·Spine·Coupling 은 엔진에 아직 없습니다'; }
        if (!lst) return;
        m.sections = m.sections.filter(id => c.some(x => x.id === id));
        lst.dataset.px = 'sections'; lst.tabIndex = 0; lst.title = '닫힌 윤곽 스케치를 이을 순서대로. 3D 에서 스케치 선을 찍어도 더해집니다';
        lst.innerHTML = m.sections.length ? m.sections.map((id, i) => `<div class="${i === m.cur ? 'on' : ''}" data-i="${i}">${i + 1}&nbsp;&nbsp;${esc((c.find(x => x.id === id) || {}).name || '?')}</div>`).join('') : '<div>No selection</div>';
        lst.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { m.cur = +x.dataset.i; again(); }; });
        let bar = fs.querySelector('[data-px="secbar"]');
        if (!bar) { bar = el('div', 'f', ''); bar.dataset.px = 'secbar'; lst.after(bar); }
        const rest = c.filter(x => !m.sections.includes(x.id)), has = m.cur >= 0 && m.cur < m.sections.length;
        bar.innerHTML = `<select data-on="1" title="목록에 더할 스케치"><option value="0">Add...</option>${rest.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>` +
          ['Remove', 'Move Up', 'Move Down'].map(t => `<button type="button" data-b="${t}" ${has ? '' : 'disabled'}>${t}</button>`).join('');
        bar.querySelector('select').onchange = e => { const v = +e.target.value; if (v) { m.sections.push(v); m.cur = m.sections.length - 1; again(); } };
        const mv = k => { const i = m.cur, j = i + k; if (j < 0 || j >= m.sections.length) return; [m.sections[i], m.sections[j]] = [m.sections[j], m.sections[i]]; m.cur = j; again(); };
        bar.querySelectorAll('button').forEach(b => { b.onclick = () => { if (b.dataset.b === 'Remove') { m.sections.splice(m.cur, 1); m.cur = Math.min(m.cur, m.sections.length - 1); again(); } else mv(b.dataset.b === 'Move Up' ? -1 : 1); }; });
      },
      pick(d, m, p) {
        if (p.kind !== 'sketch_line') return;
        const s = skClosed().find(x => x.id === p.sketch); if (!s) return '닫힌 윤곽이 있는 스케치를 찍으세요';
        if (m.sections.includes(s.id)) return `${s.name} 은(는) 이미 목록에 있습니다`;
        m.sections.push(s.id); m.cur = m.sections.length - 1; return `Section ${m.sections.length} = ${s.name}`;
      },
      ok: m => {
        if (m.sections.length < 2) return '닫힌 윤곽 스케치(Section)를 둘 이상 넣으세요';
        if (!(P && P.multiSections)) return '엔진에 아직 없습니다 (새 엔진이 실리면 됩니다)';
        return ['ApplyMultiSections', { sections: m.sections }];
      },
    },
    pd_stiffener: {
      init: () => { const l = skAll(), o = l.filter(s => s.closed === false), u = o.length ? o : l; return { sketch: u.length ? u[u.length - 1].id : 0, t: 5, reverse: false }; },   // 윤곽은 열린 선
      dec(d, m) {
        const fs = group(d, 'Definition'), l = skAll();
        bindNum(ctl(d, 'Thickness'), m, 't', 0.5, 200, 0.5);
        const r = row(d, 'Profile') || (fs && fs.querySelector('[data-px="profile"]')); if (r) r.dataset.px = 'profile';
        const c = r && r.querySelector('input, select');
        if (c && l.length) toSelect(c, l.map(s => [s.id, s.name]), m.sketch, v => { m.sketch = +v; }).title = '목록에서 고르거나 3D 에서 스케치 선을 찍으세요';
        else info(c, 'No selection', '먼저 보강살의 윤곽 선을 스케치로 그리세요');
        if (fs) bindCk(addCk(fs, 'rev', 'Reverse Direction'), m, 'reverse');
      },
      pick(d, m, p) { if (p.kind === 'sketch_line' && skAll().some(s => s.id === p.sketch)) { m.sketch = p.sketch; return `Profile = ${(p.name || '').split('\\')[0]}`; } },
      ok: m => {
        if (!m.sketch) return '먼저 보강살의 윤곽 선을 스케치로 그리세요';
        if (bad(m.t, 0.5, 200)) return 'Thickness 는 0.5 ~ 200 mm';
        if (!(P && P.stiffener)) return '엔진에 아직 없습니다 (엔진 작업 중)';
        return ['ApplyStiffener', { sketch: m.sketch, thickness: m.t, reverse: m.reverse }];
      },
    },
    pd_shaft: revolve('ApplyShaft', true),
    pd_groove: revolve('ApplyGroove', false),
    pd_edge_fillet: edgeOp('ApplyFilletToActive', 'Radius', 'radius', 'fillet', 5, 'Object(s) to fillet', '둥글립니다'),
    pd_chamfer: edgeOp('ApplyChamferToActive', 'Length 1', 'size', 'chamfer', 4, 'Object(s) to chamfer', '45° 로 깎습니다'),
    pd_draft: {
      solid: true,
      init: sp => ({ angle: sp.draft || 5 }),
      dec(d, m) { bindNum(ctl(d, 'Angle'), m, 'angle', 0.5, 30, 0.5); info(ctl(d, 'Face(s) to draft'), solidName() + ' 옆면', '지금 엔진: 옆면 전체에 한 각도로 적용합니다. 면·중립면·뽑는 방향 고르기는 아직 없습니다'); },
      ok: m => (bad(m.angle, 0.5, 30) ? 'Angle 은 0.5 ~ 30°' : ['ApplyDraftToActive', { angle_deg: m.angle }]),
    },
    pd_shell: {
      solid: true,
      init: sp => ({ t: sp.shell || 6 }),
      dec(d, m) { bindNum(ctl(d, 'Default inside thickness'), m, 't', 1, 50, 0.5); info(ctl(d, 'Faces to remove'), faceOr(solidName() + ' 윗면'), '3D 에서 면을 찍으면 그 면, 안 찍으면 윗면을 열고 안쪽 두께만 남깁니다. 바깥 두께는 아직 없습니다'); },
      ok: m => (bad(m.t, 1, 50) ? 'Default inside thickness 는 1 ~ 50 mm' : ['ApplyShellToActive', { thickness: m.t }]),
    },
    pd_split: {
      solid: true,
      init: () => ({}),
      dec(d) {
        info(ctl(d, 'Splitting element'), surf(), '지금 엔진: 가장 최근에 만든 GSD Extrude 서피스로 솔리드 윗부분을 자릅니다. 자르는 서피스 고르기는 아직 없습니다');
        const h = ctl(d, 'Auto-hide splitting surface (No-Show)'); if (h) { h.checked = true; h.dataset.on = '1'; h.disabled = true; h.title = '엔진이 자른 서피스를 늘 숨깁니다'; }
      },
      ok: () => ['ApplyGsdSplitToActive', null],
    },
    pd_thick_surface: {
      init: () => ({ t: 5 }),
      dec(d, m) { bindNum(ctl(d, 'First Offset'), m, 't', 0.5, 100, 0.5); info(ctl(d, 'Object to offset'), surf(), '지금 엔진: 가장 최근에 만든 GSD Extrude 서피스에 두께를 줍니다. 서피스 고르기·둘째 두께는 아직 없습니다'); },
      ok: m => (bad(m.t, 0.5, 100) ? 'First Offset 은 0.5 ~ 100 mm' : ['CommitThickSurface', { thickness: m.t }]),
    },
    pd_mirror: {
      solid: true, quiet: true,
      init: () => ({ plane: (P && P.selPlane) || 'YZ' }),      // 트리에서 기준 평면을 골라 두었으면 그 평면
      dec(d, m) {
        const c = ctl(d, 'Mirroring element'); if (c) toSelect(c, [['YZ', 'yz plane'], ['ZX', 'zx plane'], ['XY', 'xy plane']], m.plane, v => { m.plane = v; });
        info(ctl(d, 'Object to mirror'), solidName(), '지금 엔진: 솔리드 전체를 기준 평면에 대칭 복사합니다');
      },
      sel(m, was) { if (P && P.selPlane && P.selPlane !== was.selPlane) { m.plane = P.selPlane; return `Mirroring element = ${P.selPlane.toLowerCase()} plane`; } },   // 창이 열린 채 트리에서 평면 줄을 누름
      pick(d, m, p) { const k = p.kind === 'plane' && /^(xy|yz|zx)\b/i.exec(p.name || ''); if (k) { m.plane = k[1].toUpperCase(); return `Mirroring element = ${p.name}`; } },
      ok: m => ['ApplyMirror', { plane: m.plane }],
    },
    pd_rect_pattern: {
      solid: true, quiet: true,
      init: () => ({ nx: 2, ny: 2, sx: 190, sy: 130 }),
      dec(d, m) {
        const a = group(d, 'Direction 1'), b = group(d, 'Direction 2'), why = '지금 엔진: 솔리드 전체를 X·Y 방향으로 늘어놓습니다. 방향·대상 고르기는 아직 없습니다';
        if (a) { bindNum(ctl(a, 'Instance(s)'), m, 'nx', 1, 8, 1); bindNum(ctl(a, 'Spacing'), m, 'sx', -10000, 10000, 1); info(ctl(a, 'Reference element'), 'X Axis', why); info(ctl(a, 'Object to Pattern'), solidName(), why); }
        if (b) { bindNum(ctl(b, 'Instance(s)'), m, 'ny', 1, 8, 1); bindNum(ctl(b, 'Spacing'), m, 'sy', -10000, 10000, 1); info(ctl(b, 'Reference element'), 'Y Axis', why); }
      },
      ok: m => {
        if (bad(m.nx, 1, 8) || bad(m.ny, 1, 8)) return 'Instance(s) 는 방향마다 1 ~ 8';
        if (bad(m.sx, -10000, 10000) || bad(m.sy, -10000, 10000)) return 'Spacing 을 넣으세요';
        return ['ApplyRectPattern', { nx: Math.round(m.nx), ny: Math.round(m.ny), sx: m.sx, sy: m.sy }];
      },
    },
    pd_circ_pattern: {
      solid: true, quiet: true,
      init: () => ({ count: 4, r: 120 }),
      dec(d, m) {
        const fs = group(d, 'Parameters'), ang = ctl(d, 'Angular spacing'), why = '지금 엔진: 솔리드 전체를 Z 축 둘레로 한 바퀴(360°) 고르게 늘어놓습니다. 축·대상 고르기는 아직 없습니다';
        const sync = () => { if (ang) ang.value = Number.isFinite(m.count) && m.count > 0 ? +(360 / m.count).toFixed(3) : ''; };
        if (ang) { on(ang); ang.readOnly = true; ang.title = 'Complete crown: 360° ÷ Instance(s)'; }
        bindNum(ctl(d, 'Instance(s)'), m, 'count', 2, 16, 1, sync); sync();
        if (fs) bindNum(addNum(fs, 'cr', 'Radial Offset', 'mm', ang && ang.closest('.f')), m, 'r', 0, 1000, 1);
        info(ctl(d, 'Reference element'), 'Z Axis', why); info(ctl(d, 'Object to Pattern'), solidName(), why);
      },
      ok: m => {
        if (bad(m.count, 2, 16)) return 'Instance(s) 는 2 ~ 16';
        if (bad(m.r, 0, 1000)) return 'Radial Offset 은 0 ~ 1000 mm';
        return ['ApplyCircPattern', { count: Math.round(m.count), radius_offset: m.r }];
      },
    },
    // Boolean Operations (기획서 37·43): 첫 줄 = 더하거나 뺄 바디, 둘째 줄 = 대상 바디. PC 창과 같은 규칙
    pd_boolean: {
      init: () => {
        const bodies = ((P && P.bodies) || []).filter(b => b.free), tools = bodies.filter(b => b.id !== 0);
        const has = id => tools.some(b => b.id === id);
        const pre = preset; preset = null;
        // ext = 다른 파트의 바디(어셈블리에서 당겨 옴): {part, instance, body, name}. 서브 칸에 'ext' 로 들어간다
        const ext = (pre && pre.ext) || null;
        const tool = ext ? 'ext' : pre && has(pre.tool) ? pre.tool : P && has(P.selBody) ? P.selBody : P && has(P.inWorkBody) ? P.inWorkBody : tools.length ? tools[tools.length - 1].id : 0;
        // pair = 트리에서 바디 둘을 함께 고르고 연 창: 연산 종류와 메인(대상)·서브(들어갈 바디)를 한 창에서 고르고 서로 바꿀 수 있다
        const pair = !!pre && (pre.target != null || !!ext) && pre.target !== tool && bodies.some(b => b.id === (pre.target == null ? (P && P.inWorkBody) || 0 : pre.target));
        const m = { op: (pre && pre.op) || (pre ? 'Add' : menuOp()), tool, target: pair ? (pre.target == null ? (P && P.inWorkBody) || 0 : pre.target) : (bodies.find(b => b.id !== tool) || { id: 0 }).id, bodies, tools, pair, ext };
        if (!tools.length && !ext) say('Boolean : 바디가 하나뿐입니다 — Insert > Body 로 바디를 더 만들고 그 안에 Pad 를 만드세요');
        return m;
      },
      dec(d, m) {
        // 43번 C.1: 명령마다 제 창 — 제목은 명령 이름만, 줄은 "Add:" 바디 / "To:"(Remove 는 "From:") 바디 / "After:", 단추는 OK · Cancel
        const fs = group(d, 'Operation'), again = () => DEF.pd_boolean.dec(d, m);
        const mark = (label, key, text) => { const r = (fs && fs.querySelector(`[data-px="${key}"]`)) || row(d, label); if (r) { const lb = r.querySelector('label'); r.dataset.px = key; if (tx(lb) !== text) { delete lb.dataset.en; lb.textContent = text; } } return r && r.querySelector('input, select'); };
        d.querySelector('.dt span').textContent = m.pair ? 'Boolean Operation' : m.op;
        const lg = fs && fs.querySelector('legend'); if (lg) lg.remove();
        const opRow = row(d, 'Operation Type'); if (opRow) opRow.remove();
        if (m.pair && fs) {
          const o = addRow(fs, 'op', el('div', 'f', '<label>Operation:</label><select>' + OPS.map(k => `<option>${k}</option>`).join('') + '</select>'), null);
          if (o !== fs.firstElementChild) fs.prepend(o);
          const os = on(o.querySelector('select')); os.value = m.op; os.onchange = () => { m.op = os.value; again(); };
        }
        d.querySelectorAll('.bt button').forEach(b => { if (tx(b) === 'Preview') b.remove(); });
        const t = mark('Operand Body', 'tool', m.pair ? 'Sub (들어갈 바디):' : m.op + ':'), g = mark('To / After (Target)', 'target', m.pair ? 'Main (대상 바디):' : m.op === 'Remove' ? 'From:' : 'To:'), list = a => (a.length ? a.map(b => [b.id, b.name]) : [[0, 'No selection']]);
        const extOpt = m.ext ? [['ext', (m.ext.name || 'Body') + ' (다른 파트)']] : [];
        if (t) toSelect(t, extOpt.concat(m.tools.filter(b => b.id !== m.target).map(b => [b.id, b.name])).concat(m.ext || m.tools.length ? [] : [[0, 'No selection']]), m.tool, v => { m.tool = v === 'ext' ? v : +v; again(); });
        if (g) toSelect(g, list(m.bodies.filter(b => b.id !== m.tool)), m.target, v => { m.target = +v; again(); });
        if (fs) { const a = addText(fs, 'after', 'After:'); on(a); a.value = (m.bodies.find(b => b.id === m.target) || { after: '' }).after; a.title = '불리언 결과가 놓이는 자리 (대상 바디의 마지막 형상 다음)'; }
        if (m.pair && fs) {
          const w = addRow(fs, 'swap', el('div', 'f', '<label></label><button type="button">⇄ Main ↔ Sub 바꾸기</button>'), fs.querySelector('[data-px="target"]')).querySelector('button');
          const can = m.tool !== 'ext' && m.tools.some(b => b.id === m.target);
          w.disabled = !can; w.title = can ? '메인(대상)과 서브(들어갈 바디)를 서로 바꿉니다' : m.tool === 'ext' ? '다른 파트의 바디는 서브(들어갈 바디)로만 씁니다' : 'PartBody 는 다른 바디에 들어갈 수 없습니다';
          w.onclick = () => { const x = m.tool; m.tool = m.target; m.target = x; again(); };
        }
      },
      ok: m => {
        if (m.tool === 'ext') {                                   // 다른 파트의 바디를 당겨 와 Boolean — 엔진 명령 이름이 정해지면 PartDesign.extCmd 에 넣는다
          const c = window.PartDesign.extCmd;
          if (!c) return '다른 파트의 바디를 당겨 오는 Boolean 은 엔진에 아직 없습니다';
          return [c, { op: m.op, target: m.target, part: m.ext.part, instance: m.ext.instance, body: m.ext.body, snap: null }];
        }
        if (!m.tools.length) return '바디가 하나뿐입니다 — Insert > Body 로 바디를 더 만들고 그 안에 Pad 를 만드세요';
        if (!m.tool || m.tool === m.target) return '대상 바디와 다른 바디를 고르세요';
        return ['ApplyBoolean', { op: m.op, target: m.target, tool: m.tool, snap: null }];
      },
    },
  };
  // 모양은 있지만 엔진에 명령이 없는 Part Design 창 — OK 를 눌러도 적용되지 않았음을 분명히 알린다
  const TODO = ['pd_drafted_filleted_pad', 'pd_multi_pad', 'pd_var_fillet', 'pd_thread_tap', 'pd_close_surface', 'pd_translate_rotate'];

  // Insert > Boolean Operations > Assemble·Add·Remove·Intersect 가 모두 같은 창을 열므로, 방금 누른 메뉴 글로 연산을 정한다
  // 한글 모드에서는 화면 글자가 바뀌므로 lang.js 가 줄에 넣어 둔 영어 원문(data-en)을 먼저 본다
  let lastMenu = ['', 0];
  // 트리 오른쪽 단추 메뉴 등 다른 곳에서 여는 창구: PartDesign.boolean('Remove', 바디 id) → 그 바디가 첫 칸에 든 채 창이 열림
  //   PartDesign.boolean(op 또는 null, 서브 id, 메인 id) → 바디 둘이 채워지고, 연산 종류와 메인·서브 바꾸기를 한 창에서 고름
  let preset = null;
  const openBoolean = (op, tool, target) => {
    //   서브가 다른 파트의 바디면 숫자 대신 {part, instance, body, name} 을 준다 (메인을 안 주면 In Work 바디)
    const ext = tool && typeof tool === 'object' ? tool : null;
    let t = ext ? NaN : Number(tool), g = target == null ? null : Number(target);
    if (g != null && t === 0) { t = g; g = 0; }                    // PartBody 는 늘 메인
    preset = { op: OPS.includes(op) ? op : null, tool: t, target: g, ext }; window.openDlg('pd_boolean');
  };
  document.addEventListener('click', e => { const r = e.target.closest && e.target.closest('.mi'); if (r) lastMenu = [(r.dataset.en || r.textContent).trim(), performance.now()]; }, true);
  const menuOp = () => { const k = performance.now() - lastMenu[1] < 1000 && /^(Assemble|Add|Remove|Intersect)(\.\.\.)?$/.exec(lastMenu[0]); return k ? k[1] : 'Add'; };
  // Union Trim · Remove Lump 는 엔진에 없다 — 다른 연산 창으로 열지 않고 알리기만 한다
  const menuNoOp = () => { const k = !preset && performance.now() - lastMenu[1] < 1000 && /^(Union Trim|Remove Lump)/.exec(lastMenu[0]); return k ? k[1] : null; };

  // ───── 창 열기: 단추·메뉴·단축키·Power Input 이 모두 openDlg 를 거친다 ─────
  const open0 = window.openDlg;
  const buttons = (d, fn) => d.querySelectorAll('.bt button').forEach(b => { if (!b.classList.contains('more')) b.onclick = () => fn(tx(b)); });
  window.openDlg = id => {
    const def = DEF[id];
    if (!link() || (!def && !TODO.includes(id))) return open0(id);
    if (id === 'pd_boolean') { const no = menuNoOp(); if (no) return say(`${no} : 준비 중입니다. 엔진에 아직 없는 연산입니다`); }
    open0(id);
    const d = document.querySelector('.dlg'), D = CAT.dialogs[id]; if (!d || !D) return;
    let title = D.title;
    if (!def) {
      say(`${title} : 창 모양만 있습니다. 엔진에 아직 없는 기능입니다`);
      return buttons(d, t => { if (t !== 'Cancel' && t !== 'Close') say(`${title} : 엔진에 아직 없는 기능이라 적용되지 않았습니다`); if (t !== 'Preview') d.remove(); });
    }
    const m = def.init((P && P.spec) || {}), body = d.querySelector('.db');
    if (id === 'pd_boolean') title = m.op;
    const paint = () => { def.dec(d, m); lockRest(d); };
    paint();
    new MutationObserver(paint).observe(body, { childList: true });      // 탭을 바꾸면 창 안을 다시 그리므로 그때마다 다시 묶는다
    // 창이 열린 동안 3D 에서 찍은 선·면·평면을 칸에 넣는다 (SW.onPick). 눌러 둔 칸(data-px)을 함께 넘긴다. 창이 닫히면 끊는다
    if (window.SW && SW.onPick) {
      let focus = ''; d.addEventListener('focusin', e => { const r = e.target.closest && e.target.closest('[data-px]'); focus = r ? r.dataset.px : ''; });
      const off = SW.onPick(p => {
        if (!d.isConnected) return off();
        const r = p && def.pick ? def.pick(d, m, p, focus) : null;
        if (r) say(`${title} : ${r}`);
        setTimeout(() => { if (d.isConnected) paint(); }, 200);          // 엔진 상태(고른 면 이름 등)가 온 뒤에 다시 그림
      });
    }
    // 창이 열린 동안 트리에서 고른 것이 바뀌면(엔진 상태) 칸에 넣는다
    { const now = () => ({ selPlane: P && P.selPlane, selEdge: P && P.selEdge, selFace: P && P.selFaceName }); let was = now();   // 고른 평면·모서리·면이 바뀌면 칸을 다시 그림
      live = () => { if (!d.isConnected) { live = null; return; } const r = def.sel ? def.sel(m, was) : null, n = now(), moved = JSON.stringify(n) !== JSON.stringify(was); was = n; if (r) say(`${title} : ${r}`); if (r || moved) paint(); }; }
    if (def.solid && noBody()) say(needSolid(title));
    const ok = () => {
      if (def.solid && noBody()) return say(needSolid(title));
      const r = def.ok(m); if (typeof r === 'string') return say(`${title} : ${r}`);
      cmd(r[0], r[1]); d.remove();
      if (P && !P.solid) return;                                   // 스케치 솔리드: 성공·실패를 엔진이 상태줄에 알린다
      if (def.quiet) { const t = `${title} : ${solidName()} 에 적용했습니다`; setTimeout(() => say(t), 300); }   // 엔진이 따로 알리지 않는 명령 (엔진 상태가 온 뒤에 적음)
    };
    buttons(d, t => {
      if (t === 'OK') return ok();
      if (t === 'Cancel' || t === 'Close') return d.remove();
      if (t === 'Preview') return say(`${title} : 미리보기는 엔진에 아직 없습니다. OK 로 적용한 뒤 Undo 로 되돌릴 수 있습니다`);
      say(`${title} : ${t} 은(는) 엔진에 아직 없습니다`);
    });
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); ok(); } else if (e.key === 'Escape') d.remove(); });
    const first = d.querySelector('.db input[type=number]:not(:disabled):not([readonly])'); if (first) { first.focus(); first.select(); }
  };

  // ───── 엔진이 묻는 창: 불리언에서 두 면이 조금 어긋났을 때 (37번: "정밀도를 조정할까요") ─────
  let ASK = null, shut = 0;
  const syncAsk = () => {
    const q = P && P.ask;
    if (ASK && !ASK.isConnected) { ASK = null; if (q) { shut = performance.now(); return cmd('PartCloseDialog'); } }   // 다른 창에 밀려 닫힘 → 엔진 쪽도 닫음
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

  // ───── Remove Face: 창 없이 3D 에서 찍은 면을 지운다 (Dress-Up 묶음의 하위 아이콘 · Insert 메뉴) ─────
  const removeFace = () => {
    if (P && !P.selFace) return say('Remove Face : 먼저 3D 에서 지울 면(홈·구멍·돌기의 면, 챔퍼·필렛 면)을 찍으세요');
    cmd('RemoveFace', {});
  };
  if (window.SW && SW.icons) SW.icons({ 'Remove Face': removeFace });
  // Solid Combine: 공용 dialogs.json 에 창이 없어 여기서 같은 꼴로 넣는다 (36번 04 Combine Definition)
  const COMBINE = { title: 'Combine Definition', menuPath: 'Insert > Sketch-Based Features > Solid Combine...', workbench: 'Part Design', status: 'done',
    tabs: [{ name: 'Combine', groups: ['First component', 'Second component'].map(label => ({ label, fields: [
      { type: 'selection', label: 'Profile', value: 'No selection' }, { type: 'check', label: 'Normal to profile', checked: true }, { type: 'selection', label: 'Direction', value: 'No selection' }] })) }],
    buttons: ['OK', 'Cancel', 'Preview'] };
  const openCombine = () => { if (!CAT.dialogs.pd_combine) CAT.dialogs.pd_combine = COMBINE; window.openDlg('pd_combine'); };
  if (window.SW && SW.menus) SW.menus({ 'Remove Face...': removeFace, 'Solid Combine...': openCombine });
  if (window.SW && SW.icons) SW.icons({ 'Solid Combine': openCombine });

  // ───── 엔진 → 화면: bridge.js 의 nativeState 뒤에 Part Design 상태를 받는다 ─────
  const take = p => { P = p || null; syncAsk(); if (live) live(); };
  window.PartDesign = { state: take, dialogs: Object.keys(DEF), todo: TODO, boolean: openBoolean, removeFace, combine: openCombine, extCmd: null };   // 엔진 연결 파일이 직접 불러도 된다
  const from = s => take(s && ((s.ext && s.ext.part) || s.part));
  if (window.SW && window.SW.onState) {
    window.SW.onState(from); if (window.SW.state) from(window.SW.state());
  } else {                                       // 옛 판: bridge.js 의 nativeState 뒤에 받는다
    const ns0 = window.nativeState;
    window.nativeState = s => { if (ns0) ns0(s); from(s); };
    const f = raw(); if (f) f({ t: 'ready' });   // 이 파일이 늦게 읽혀 첫 상태를 놓쳤을 수 있으니 한 번 더 받는다
  }
})();
