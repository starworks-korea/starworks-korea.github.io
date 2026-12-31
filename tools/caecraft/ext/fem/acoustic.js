/* 소음(음향) 해석 글 명령 — acoustic …  (therm.js 를 틀로, 12/31)
   솔버 = starworks-cae-library MOD-010 swacoustic (Rust) 의 wasm(swacoustic.wasm: sa_alloc·sa_free·sa_run·sa_check·sa_demo·sa_out_ptr·sa_out_len). 크롬 안에서 바로 풂.
   모델 = LS-DYNA 꼴 .k 덱 글(*MAT_ACOUSTIC·*SW_MESH_BOX·*SW_ACOUSTIC_* …). 결과 = 보고 # 줄 + [modes] 표 + [frf] 표(응답 점별 |p|·위상·SPL) + [field].
   할 수 있는 것: 닫힌 공간 공명(고유 진동수), 주파수별 음압·소음(dB), 소음기 투과 손실(TL), 구조 진동 연성, 자유 음장 방사(BGT-1·PML).
   명령은 모델을 바꾸고 → write 로 파일, read 로 다시 읽기(대표님 12/25 "파일로 뱉고 다시 읽어 확인"). 화면 창 없음(글 전용). 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.acoustic';
  const EXAMPLES = ['box', 'tube-open', 'tube-piston', 'tube-anechoic', 'box-source', 'muffler', 'sphere', 'piston'];
  const HELP = T(
    'acoustic example box|tube-open|tube-piston|tube-anechoic|box-source|muffler|sphere|piston → acoustic check → acoustic solve\n' +
    '결과: acoustic modes (공명 주파수) · acoustic frf [점 번호] (주파수별 |p|·dB) · acoustic get f=<Hz> [point=<번호>] · acoustic peak · acoustic tl (소음기 투과 손실: 응답 점 1·2 = 들어가는 관 마이크 둘, 3 = 나가는 관)\n' +
    '그린 형상: fem mesh → nsel … → cm INLET → acoustic fem → acoustic face INLET velocity 1e-3 · acoustic face OUT open|absorb 0.3|rhoc · acoustic point x,y,z(mm) · acoustic source x,y,z Q\n' +
    '덱 바꾸기: acoustic set <키워드> <값 줄> (예: acoustic set SW_ACOUSTIC_FREQUENCY 50 1000 96 · acoustic set SW_ACOUSTIC_EIGEN 20 · acoustic set SW_ACOUSTIC_LOSS 0.02) · acoustic text · acoustic read <덱.k> · acoustic write [name=]',
    'acoustic example box|tube-open|tube-piston|tube-anechoic|box-source|muffler|sphere|piston → acoustic check → acoustic solve\n' +
    'results: acoustic modes (resonances) · acoustic frf [point] (|p|, dB per frequency) · acoustic get f=<Hz> [point=<n>] · acoustic peak · acoustic tl (muffler transmission loss: response points 1, 2 = inlet microphones, 3 = outlet)\n' +
    'drawn shape: fem mesh → nsel … → cm INLET → acoustic fem → acoustic face INLET velocity 1e-3 · acoustic face OUT open|absorb 0.3|rhoc · acoustic point x,y,z · acoustic source x,y,z Q\n' +
    'edit deck: acoustic set <keyword> <value line> (e.g. acoustic set SW_ACOUSTIC_FREQUENCY 50 1000 96 · acoustic set SW_ACOUSTIC_EIGEN 20 · acoustic set SW_ACOUSTIC_LOSS 0.02) · acoustic text · acoustic read <deck.k> · acoustic write [name=]');
  const LIMITS = T('한계: 선형 음향(작은 음압), 흐름 없음, 시간 영역 없음, 구조 연성은 MOD-006 결과(.frd)를 넣어야 함. 검증: 상자 공명 리처드슨 6e-5, 소음기 TL 정해 0.18 dB, 실제 측정 소음기 극소 주파수 3 % 안(Appl. Sci. 2021, 11, 9079), 맥동 구 0.5 %, PML 0.7 %.',
    'Limits: linear acoustics, no mean flow, no time domain, structure coupling needs MOD-006 results (.frd). Verified: box modes Richardson 6e-5, muffler TL 0.18 dB vs theory, measured muffler minima within 3 % (Appl. Sci. 2021, 11, 9079), pulsating sphere 0.5 %, PML 0.7 %.');
  let K = null, RES = null, VIB = null;
  const load = () => { if (K != null) return; try { const s = localStorage.getItem(LS); if (s) K = s; } catch (e) { } if (K == null) K = ''; };
  const save = () => { try { localStorage.setItem(LS, K); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swacoustic.wasm', location.href).href); if (!r.ok) throw new Error(T('swacoustic.wasm 을 받지 못했습니다', 'cannot fetch swacoustic.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function call(fn, text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.sa_alloc(Math.max(1, b.length)); new Uint8Array(X.memory.buffer, p, b.length).set(b); X[fn](p, b.length); X.sa_free(p, Math.max(1, b.length)); return new TextDecoder().decode(new Uint8Array(X.memory.buffer, X.sa_out_ptr(), X.sa_out_len()).slice()); }
  const err = rep => { if (/^ERROR/.test(rep)) throw new Error(rep.replace(/^ERROR\s*/, '').trim()); };
  // [이름] 절 글 (다음 줄머리 [..] 까지; 빈 절이면 '')
  const secOf = (rep, name) => { const tag = '[' + name + ']\n', i = rep.indexOf(tag); if (i < 0) return ''; const st = i + tag.length, m = /^\[(modes|frf|field)\]$/m.exec(rep.slice(st)); return rep.slice(st, m ? st + m.index : undefined); };
  // 보고 → { head:[# 줄], modes:[{n,f}], frf:{cols,rows}, field }
  function parse(rep) {
    const sec = name => secOf(rep, name);
    const top = rep.slice(0, Math.max(0, rep.indexOf('[modes]\n')) || undefined);
    const tab = s => { const L = s.split('\n').filter(x => x.trim()); if (!L.length) return null; return { cols: L[0].split(','), rows: L.slice(1).map(x => x.split(',').map(Number)) }; };
    const m = tab(sec('modes')), f0 = tab(sec('frf')), f = f0 && f0.rows.length ? f0 : null;
    return { head: top.split('\n').filter(x => x.startsWith('#') || /^mode\s/.test(x)), body: top, modes: m ? m.rows.map(r => ({ n: r[0], f: r[1] })) : [], frf: f, fieldText: sec('field') };
  }
  // 덱에서 응답 점 좌표·음속
  function deckInfo(k) {
    const L = k.split('\n'), pts = [], mats = []; let kw = '';
    for (const l of L) { const t = l.trim(); if (!t || t.startsWith('$')) continue; if (t.startsWith('*')) { kw = t.slice(1).toUpperCase(); continue; }
      const v = t.split(/[\s,]+/).map(Number);
      if (kw === 'SW_ACOUSTIC_RESPONSE' && v.length >= 3 && v.every(isFinite)) pts.push(v.slice(0, 3));
      if (kw === 'MAT_ACOUSTIC' && v.length >= 3) mats.push({ id: v[0], rho: v[1], c: v[2] }); }
    return { pts, c: mats.length ? mats[0].c : 343, rho: mats.length ? mats[0].rho : 1.204 };
  }
  // 덱 키워드 블록 바꾸기 (없으면 *END 앞에 더함)
  function setKw(k, kw, line) {
    const L = k.split('\n'), out = []; let skip = false, done = false; const KW = '*' + kw.toUpperCase().replace(/^\*/, '');
    for (const l of L) { const u = l.trim().toUpperCase();
      if (u.startsWith('*')) { if (skip) skip = false; if (u === KW && !done) { out.push(KW, line); skip = true; done = true; continue; } if (u === '*END' && !done) { out.push(KW, line); done = true; } }
      else if (skip) continue;
      out.push(l); }
    if (!done) out.push(KW, line);
    return out.join('\n');
  }
  const pcol = (frf, i, what) => frf.cols.findIndex((c, j) => j > 0 && c.startsWith(what + '_') && Math.floor((j - 1) / 3) === i);
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }

  // 12/31 그린 형상: 스타CAE FEM 격자(.inp, SWFem.input) → 공기 영역 덱. 2차 요소(C3D20·C3D10)는 꼭짓점만(swacoustic = hex8·tet4), mm → m.
  const CORN = { C3D8: 8, C3D8R: 8, C3D8I: 8, C3D20: 8, C3D20R: 8, C3D4: 4, C3D10: 4 };
  function femDeck(inp, o) {
    const sc = o.scale, nodes = new Map(), els = [], sets = [], used = new Set(); let mode = 0, etype = '', cur = null, gen = false, pend = [];
    for (const raw of inp.split('\n')) { const l = raw.trim(); if (!l || l.startsWith('**')) continue;
      if (l.startsWith('*')) { const u = l.toUpperCase(), kw = u.slice(1).split(',')[0].trim(), prm = n => { const m = new RegExp(',\\s*' + n + '\\s*=\\s*([^,]+)', 'i').exec(l); return m ? m[1].trim() : ''; };
        mode = 0; if (kw === 'NODE') mode = 1;
        else if (kw === 'ELEMENT') { etype = prm('TYPE').toUpperCase(); mode = CORN[etype] ? 2 : 9; pend = []; }
        else if (kw === 'NSET') { const nm = prm('NSET'); cur = { name: nm, ids: [] }; gen = /GENERATE/.test(u); if (nm && nm.toUpperCase() !== 'NALL') { sets.push(cur); mode = 3; } }
        continue; }
      const f = l.split(',').map(s => s.trim()).filter(Boolean);
      if (mode === 1 && f.length >= 4) nodes.set(+f[0], [+f[1] * sc, +f[2] * sc, +f[3] * sc]);
      else if (mode === 2) { pend.push(...f.map(Number)); const need = (parseInt(etype.slice(3)) || 0) + 1; if (pend.length >= need) { const c = pend.slice(1, 1 + CORN[etype]); c.forEach(n => used.add(n)); els.push([pend[0], c]); pend = []; } }
      else if (mode === 9) throw new Error(T(`요소 ${etype} 는 음향에 못 씀 — 고체(C3D4·C3D10·C3D8·C3D20)로 격자를 만드십시오 (fem elem …)`, `element ${etype} cannot be used — mesh as solids (C3D4, C3D10, C3D8, C3D20)`));
      else if (mode === 3) { if (gen && f.length >= 2) { for (let i = +f[0]; i <= +f[1]; i += (+f[2] || 1)) cur.ids.push(i); } else f.forEach(x => { if (/^\d+$/.test(x)) cur.ids.push(+x); else { const s = sets.find(y => y.name.toUpperCase() === x.toUpperCase()); if (s) cur.ids.push(...s.ids); } }); } }
    if (!els.length) throw new Error(T('격자에 고체 요소가 없습니다 — fem add → fem mesh 먼저', 'no solid elements — fem add → fem mesh first'));
    const L = ['*KEYWORD', '*TITLE', `${o.title} (FEM mesh → air, ${els.length} elements)`, '*MAT_ACOUSTIC', '$ MID RO C', `1 ${o.rho} ${o.c}`, '*PART', 'air', '1 1 1', '*NODE'];
    [...used].sort((a, b) => a - b).forEach(n => { const p = nodes.get(n); if (!p) throw new Error('node ' + n + ' missing'); L.push(`${n} ${p[0].toPrecision(10)} ${p[1].toPrecision(10)} ${p[2].toPrecision(10)}`); });
    L.push('*ELEMENT_SOLID'); els.forEach(([e, c]) => L.push(`${e} 1 ${c.join(' ')}`));
    const map = []; sets.forEach((s, i) => { const ids = [...new Set(s.ids)].filter(n => used.has(n)); if (!ids.length) return; const sid = 101 + i; map.push({ name: s.name, sid, n: ids.length }); L.push(`$ SET ${s.name} = ${sid}`, '*SET_NODE_LIST', String(sid)); for (let k = 0; k < ids.length; k += 8) L.push(ids.slice(k, k + 8).join(' ')); });
    L.push('*SW_ACOUSTIC_EIGEN', String(o.eigen), '*END');
    let lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; used.forEach(n => { const p = nodes.get(n); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } });
    return { k: L.join('\n'), map, ne: els.length, nn: used.size, lo, hi, etype };
  }
  const setMap = k => { const m = new Map(); (k || '').split('\n').forEach(l => { const r = /^\$ SET (\S+) = (\d+)/.exec(l.trim()); if (r) m.set(r[1].toUpperCase(), +r[2]); }); return m; };
  // 키워드 블록 끝에 한 줄 더하기 (없으면 *END 앞에 새 블록)
  function addKw(k, kw, line) { const L = k.split('\n'), KW = '*' + kw.toUpperCase(); let at = -1;
    for (let i = 0; i < L.length; i++) if (L[i].trim().toUpperCase() === KW) { let j = i + 1; while (j < L.length && !L[j].trim().startsWith('*')) j++; at = j; }
    if (at < 0) { let e = L.findIndex(l => l.trim().toUpperCase() === '*END'); if (e < 0) e = L.length; L.splice(e, 0, KW, line); } else L.splice(at, 0, line);
    return L.join('\n'); }
  const KSCALE = k => { const m = /^\$ SCALE ([\d.eE+-]+)/m.exec(k || ''); return m ? +m[1] : 1; };

  // 12/31 진동 면(판·피스톤·진동 결과 표)·방사: 라이브러리 키워드 그대로 — 면마다 작은 세트(꼭짓점 4·3개) + *SW_ACOUSTIC_VELOCITY 하나(면 가운데 값)
  function meshOf(k) { const N = new Map(), E = []; let kw = '';
    for (const l of k.split('\n')) { const t = l.trim(); if (!t || t.startsWith('$')) continue; if (t.startsWith('*')) { kw = t.slice(1).toUpperCase(); continue; }
      const v = t.split(/[\s,]+/).map(Number); if (kw === 'NODE') N.set(v[0], v.slice(1, 4)); else if (kw === 'ELEMENT_SOLID') E.push(v.slice(2)); }
    return { N, E }; }
  const HF = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], TF = [[0, 1, 2], [0, 1, 3], [1, 2, 3], [0, 2, 3]];
  function setFaces(k, sid) { const ids = []; let kw = '', cur = -1, first = false;
    for (const l of k.split('\n')) { const t = l.trim(); if (!t || t.startsWith('$')) continue; if (t.startsWith('*')) { kw = t.slice(1).toUpperCase(); first = kw === 'SET_NODE_LIST'; continue; }
      if (kw === 'SET_NODE_LIST') { const v = t.split(/[\s,]+/).map(Number); if (first) { cur = v[0]; first = false; } else if (cur === sid) ids.push(...v); } }
    const on = new Set(ids), { N, E } = meshOf(k), seen = new Map();
    E.forEach(c => { (c.length === 8 && new Set(c).size > 4 ? HF : TF).forEach(fi => { const f = fi.map(i => c[i]); if (!f.every(n => on.has(n))) return; const key = [...f].sort((a, b) => a - b).join(','); seen.set(key, seen.has(key) ? null : f); }); });
    const faces = [...seen.values()].filter(Boolean);   // 두 요소가 나누는 속 면은 뺌
    return faces.map(f => { const P = f.map(n => N.get(n)), cx = [0, 1, 2].map(i => P.reduce((s, p) => s + p[i], 0) / P.length); return { f, c: cx }; }); }
  function addVelFaces(k, faces, vfun) { let sid = Math.max(5000, ...[...k.matchAll(/^\*SET_NODE_LIST\s*\n\s*(\d+)/gm)].map(m => +m[1] + 1)); const blk = [], vel = []; let n = 0, mx = 0;
    faces.forEach(F => { const v = vfun(F.c); if (!v) return; blk.push('*SET_NODE_LIST', String(sid), F.f.join(' ')); vel.push(`${sid} ${v.toPrecision(8)}`); sid++; n++; mx = Math.max(mx, Math.abs(v)); });
    let L = k.split('\n'), e = L.findIndex(l => l.trim().toUpperCase() === '*END'); if (e < 0) e = L.length; L.splice(e, 0, ...blk, '*SW_ACOUSTIC_VELOCITY', ...vel); return { k: L.join('\n'), n, mx }; }
  const dropKw = (k, kw) => setKw(k, kw, '').split('\n').filter((l, i, A) => !(l.trim().toUpperCase() === '*' + kw && (A[i + 1] || '').trim() === '')).join('\n').replace(/\n\n/g, '\n');

  async function cmd(o) {
    load();
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase();
    const needK = () => { if (!K) throw new Error(T('먼저 acoustic example <이름> 또는 acoustic read <덱.k>', 'acoustic example <name> or acoustic read <deck.k> first')); };
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'box').toLowerCase(); const d = await call('sa_demo', w); if (!d) throw new Error('acoustic example ' + EXAMPLES.join('|')); K = d; RES = null; save();
      const title = (K.split('\n').find((l, i, L) => i > 0 && L[i - 1].trim().toUpperCase() === '*TITLE') || w).trim();
      return { text: T(`예제 덱 ${w}: ${title} (${K.split('\n').length}줄) — acoustic check 로 조건 보기 → acoustic solve`, `example deck ${w}: ${title} (${K.split('\n').length} lines) — acoustic check → acoustic solve`), example: w }; }
    if (sub === 'text' || sub === 'show' || sub === '글') { if (!K) return { text: T('(빈 덱 — acoustic example 또는 acoustic read)', '(empty — acoustic example or acoustic read)') }; const L = K.split('\n'), big = L.length > 80; return { text: big ? L.filter(l => !/^\s*\d/.test(l)).join('\n') + T(`\n(숫자 줄 ${L.filter(l => /^\s*\d/.test(l)).length}개 줄임 — acoustic write 로 전부)`, `\n(${L.filter(l => /^\s*\d/.test(l)).length} numeric lines hidden — acoustic write for all)`) : K }; }
    if (sub === 'read' || sub === '읽기') { if (!a[1]) throw new Error('acoustic read <deck.k>'); K = String(await readAny(a[1])); RES = null; save(); return { text: T(`${a[1]} 읽음 — ${K.split('\n').length}줄. acoustic check → acoustic solve`, `${a[1]} read — ${K.split('\n').length} lines. acoustic check → acoustic solve`) }; }
    if (sub === 'take' || sub === '진동받기') {   // 12/31 스타CAE 진동 결과(고유 진동 모드 또는 하모닉 응답) → 진동 표(절점 x,y,z,ux,uy,uz mm) + 주파수
      const F = window.SWFem; if (!F || !F.apdl) throw new Error(T('FEM 이 없습니다', 'no FEM module'));
      let f, src, phys = false;
      if (o.kv.f != null) { f = +o.kv.f; if (!(f > 0) || !F.harm || !F.harm()) throw new Error(T('하모닉 결과가 없습니다 — fem harmonic … 먼저 (또는 mode=<번호> 로 고유 진동)', 'no harmonic result — fem harmonic first (or mode=<n>)')); F.harmShape(f); src = T(`하모닉 응답 ${f} Hz (실제 크기, 위상은 가장 큰 점에 맞춘 실수 모양)`, `harmonic response ${f} Hz (physical size, real shape phased to the largest point)`); phys = true; }
      else { const k = +(o.kv.mode || a[1] || 1), S = F.stages && F.stages(); if (!S || !S.n) throw new Error(T('고유 진동 결과가 없습니다 — fem modal 먼저', 'no modal result — fem modal first')); if (!(k >= 1 && k <= S.n)) throw new Error(`mode 1..${S.n}`);
        await F.apdl.setStep(k); const m = /([\d.]+)\s*Hz\s*$/.exec(S.labels[k - 1] || ''); f = m ? +m[1] : NaN; if (!(f > 0)) throw new Error(T('모드 주파수를 못 읽었습니다', 'cannot read the mode frequency'));
        if (o.kv.amp == null && o.kv.v == null) throw new Error(T(`고유 진동 모양은 크기가 정해지지 않습니다 — 기준 진폭을 꼭 주십시오: acoustic take mode=${k} amp=<가장 큰 변위 mm> 또는 v=<가장 큰 속도 m/s>`, `a mode shape has no physical size — give a reference: acoustic take mode=${k} amp=<peak displacement mm> or v=<peak velocity m/s>`));
        src = T(`고유 진동 모드 ${k} · ${f} Hz`, `mode ${k} · ${f} Hz`); }
      const rows = []; let mx = 0; F.apdl.eachNode((id, p) => { const r = F.apdl.resRow(id); if (!r || r.ux == null) return; rows.push([p[0], p[1], p[2], r.ux, r.uy || 0, r.uz || 0]); mx = Math.max(mx, Math.hypot(r.ux, r.uy || 0, r.uz || 0)); });
      if (!rows.length || !(mx > 0)) throw new Error(T('변위가 있는 결과가 없습니다', 'no displacement result'));
      let sc = 1; if (o.kv.amp != null) sc = +o.kv.amp / mx; else if (o.kv.v != null) sc = +o.kv.v / (2 * Math.PI * f * mx * 0.001);
      rows.forEach(r => { r[3] *= sc; r[4] *= sc; r[5] *= sc; });
      const umax = mx * sc, vmax = 2 * Math.PI * f * umax * 0.001; VIB = { rows, f, src, ref: o.kv.amp != null ? `amp ${o.kv.amp} mm` : o.kv.v != null ? `v ${o.kv.v} m/s` : T('하모닉 결과 그대로', 'as solved') };
      try { localStorage.setItem(LS + '.vib', JSON.stringify(VIB)); } catch (e) { }
      const csv = [`# acoustic take: ${src} · ${VIB.ref} · f=${f}`, 'x,y,z,ux,uy,uz'].concat(rows.map(r => r.map(v => +v.toPrecision(9)).join(','))).join('\n'), nm = o.kv.name || 'acoustic_vib.csv';
      let saved = ''; if (window.SWOut) { try { const e = await SWOut.put(nm, csv, { kind: 'acoustic-vib', note: 'x,y,z mm, ux,uy,uz mm' }); saved = e.name; } catch (e) { } }
      return { text: T(`진동 표: ${src} · 절점 ${rows.length}개 · 기준 ${VIB.ref} → 가장 큰 변위 ${umax.toExponential(3)} mm · 가장 큰 속도 ${vmax.toExponential(3)} m/s${saved ? ` · 저장 ${saved}` : ''}\n이제 공기 격자: (공기 형상) fem mesh → cm <면> → acoustic fem → acoustic face <면> vib → acoustic solve (주파수 ${f} Hz 로 맞춤)`,
        `vibration table: ${src} · ${rows.length} nodes · reference ${VIB.ref} → peak displacement ${umax.toExponential(3)} mm · peak velocity ${vmax.toExponential(3)} m/s${saved ? ` · saved ${saved}` : ''}\nnext: air mesh → acoustic fem → acoustic face <set> vib → acoustic solve (at ${f} Hz)`), f, nodes: rows.length, umax_mm: umax, vmax: vmax, file: saved || null, csv: o.kv.csv ? csv : undefined }; }
    if (sub === 'fem' || sub === 'mesh' || sub === '격자') {
      if (!window.SWFem || !SWFem.input) throw new Error(T('FEM 이 없습니다 (스타CAE 크래프트)', 'no FEM module'));
      let inp; try { inp = SWFem.input(); } catch (e) { throw new Error(T('먼저 fem add → fem mesh (', 'fem add → fem mesh first (') + (e.message || e) + ')'); }
      inp = typeof inp === 'string' ? inp : inp && inp.text; if (!inp) throw new Error(T('먼저 fem add → fem mesh', 'fem add → fem mesh first'));
      const unit = /Units:\s*mm/i.test(inp) ? 0.001 : 1, scale = o.kv.scale != null ? +o.kv.scale : unit;
      const D = femDeck(inp, { scale, rho: o.kv.rho != null ? +o.kv.rho : 1.204, c: o.kv.c != null ? +o.kv.c : 343, eigen: o.kv.modes != null ? +o.kv.modes : 10, title: o.kv.title || 'drawn shape' });
      K = D.k.replace('*KEYWORD', `*KEYWORD\n$ SCALE ${scale}`); RES = null; save();
      const f = v => (v / scale).toFixed(1), sz = [0, 1, 2].map(i => ((D.hi[i] - D.lo[i]) / scale).toFixed(1)).join(' × ');
      return { text: T(`그린 형상 → 공기 영역: 요소 ${D.ne}개(${D.etype} → 꼭짓점만 ${CORN[D.etype] === 8 ? '육면체 8절점' : '사면체 4절점'}) · 절점 ${D.nn}개 · 크기 ${sz} mm · 공기 ρ ${o.kv.rho || 1.204} c ${o.kv.c || 343}\n면 세트: ${D.map.map(s => `${s.name}(${s.n})`).join(', ') || '없음 — nsel … → cm <이름> 으로 만든 뒤 acoustic fem 다시'}\n벽은 기본 강체. 조건: acoustic face <세트> velocity <m/s> | pressure <Pa> | open | absorb <α> | rhoc · acoustic point x,y,z(mm) · acoustic source x,y,z <Q m³/s> · acoustic set SW_ACOUSTIC_FREQUENCY fmin fmax n → acoustic check → acoustic solve`,
        `drawn shape → air domain: ${D.ne} elements (${D.etype} → corners only) · ${D.nn} nodes · size ${sz} mm · air ρ ${o.kv.rho || 1.204} c ${o.kv.c || 343}\nface sets: ${D.map.map(s => `${s.name}(${s.n})`).join(', ') || 'none — nsel … → cm <name>, then acoustic fem again'}\nwalls rigid by default. acoustic face <set> velocity <m/s> | pressure <Pa> | open | absorb <α> | rhoc · acoustic point x,y,z (mm) · acoustic source x,y,z <Q> · acoustic set SW_ACOUSTIC_FREQUENCY fmin fmax n → acoustic check → acoustic solve`),
        elements: D.ne, nodes: D.nn, sets: D.map.map(s => s.name), size_mm: [0, 1, 2].map(i => +((D.hi[i] - D.lo[i]) / scale).toFixed(3)) }; }
    if ((sub === 'face' || sub === '면') && ['plate', '판', 'wall', '벽', 'radiation', '방사', 'vib', '진동'].includes(String(a[2] || '').toLowerCase())) { needK();
      const nm = String(a[1]).toUpperCase(), kind = String(a[2]).toLowerCase(), M = setMap(K), sid = M.get(nm), s = KSCALE(K);
      if (sid == null) throw new Error(T(`세트 ${nm} 없음 — 있는 것: ${[...M.keys()].join(', ') || '없음'}`, `no set ${nm} — have: ${[...M.keys()].join(', ') || 'none'}`));
      if (kind === 'radiation' || kind === '방사') { const c = String(a[3] || '0,0,0').split(',').map(x => +x * s); K = addKw(dropKw(K, 'SW_ACOUSTIC_EIGEN'), 'SW_ACOUSTIC_RADIATION', `${sid} ${c.join(' ')}`); RES = null; save();
        return { text: T(`면 ${nm}: 바깥으로 빠져나가는 경계(BGT-1, 가운데 ${a[3] || '0,0,0'} mm) — 공 모양일수록 정확, 음원에서 반 파장 이상. 공명(EIGEN) 요청은 뺌`, `face ${nm}: radiation boundary (BGT-1 about ${a[3] || '0,0,0'} mm); EIGEN request removed`) }; }
      const F = setFaces(K, sid); if (!F.length) throw new Error(T(`세트 ${nm} 에 바깥 면이 없습니다`, `set ${nm} has no boundary face`));
      let vf, what;
      if (kind === 'plate' || kind === '판') {   // 단순 지지 판 모드 v·sin(mπ(u−u0)/a)·sin(nπ(w−w0)/b), 판 평면 = 세트가 납작한 축
        const lo = [0, 1, 2].map(i => Math.min(...F.map(x => x.c[i]))), hi = [0, 1, 2].map(i => Math.max(...F.map(x => x.c[i]))), ax = [0, 1, 2].sort((i, j) => (hi[i] - lo[i]) - (hi[j] - lo[j])), u = Math.min(ax[1], ax[2]), w = Math.max(ax[1], ax[2]);
        const kv = o.kv, mm = +(kv.m || 1), nn = +(kv.n || 1), v = +(kv.v || 1e-3), A = kv.a != null ? +kv.a * s : null, B = kv.b != null ? +kv.b * s : null;
        const c0 = String(kv.at || '').split(',').map(x => +x * s); const ctr = c0.length === 3 && c0.every(isFinite) ? c0 : null;
        const sz = [u, w].map((i, j) => (j ? B : A) != null ? (j ? B : A) : null), base = [u, w].map((i, j) => ctr ? ctr[i] - sz[j] / 2 : null);
        // 기본: 면 꼭짓점 범위 = 판 전체
        const Fn = F.flatMap(x => x.f), { N } = meshOf(K), nlo = [u, w].map(i => Math.min(...Fn.map(n => N.get(n)[i]))), nhi = [u, w].map(i => Math.max(...Fn.map(n => N.get(n)[i])));
        const len = [0, 1].map(j => sz[j] != null ? sz[j] : nhi[j] - nlo[j]), org = [0, 1].map(j => base[j] != null ? base[j] : nlo[j]);
        vf = c => { const x = (c[u] - org[0]) / len[0], y = (c[w] - org[1]) / len[1]; if (x < -1e-9 || x > 1 + 1e-9 || y < -1e-9 || y > 1 + 1e-9) return 0; return v * Math.sin(mm * Math.PI * x) * Math.sin(nn * Math.PI * y); };
        what = T(`단순 지지 판 모드 (${mm},${nn}) 최대 ${v} m/s, 판 ${(len[0] / s).toFixed(1)} × ${(len[1] / s).toFixed(1)} mm`, `simply supported plate mode (${mm},${nn}) peak ${v} m/s, ${(len[0] / s).toFixed(1)} × ${(len[1] / s).toFixed(1)} mm`); }
      else {   // 진동 결과 표 x,y,z,ux,uy,uz[,ux_im,uy_im,uz_im] (구조 해석 결과·측정): 면 가운데에 가장 가까운 점의 법선 성분
        const isVib = kind === 'vib' || kind === '진동'; if (isVib && !VIB) { try { VIB = JSON.parse(localStorage.getItem(LS + '.vib') || 'null'); } catch (e) { } } if (isVib && !VIB) throw new Error(T('진동 표가 없습니다 — 진동 해석 뒤 acoustic take mode=<n> amp=<mm> (또는 f=<Hz>)', 'no vibration table — acoustic take first'));
        if (isVib) { o.kv.kind = 'D'; o.kv.f = VIB.f; }
        const fn = isVib ? 'acoustic take' : a[3]; if (!fn) throw new Error('acoustic face <SET> wall <file.csv> [kind=D|V] [f=Hz] [lscale=0.001] [vscale=]');
        const rows = isVib ? VIB.rows : String(await readAny(fn)).split('\n').map(l => l.split(/[\s,;]+/).filter(Boolean).map(Number)).filter(r => r.length >= 6 && r.every(isFinite));
        if (!rows.length) throw new Error(T('표에 x,y,z,ux,uy,uz 줄이 없습니다', 'no x,y,z,ux,uy,uz rows'));
        const ls = o.kv.lscale != null ? +o.kv.lscale : s, disp = String(o.kv.kind || 'D').toUpperCase() !== 'V', f = +(o.kv.f || 0);
        if (disp && !(f > 0)) throw new Error(T('변위(D) 표는 f=<Hz> 가 필요합니다 (속도 = iω·변위)', 'displacement table needs f=<Hz>'));
        const vs = o.kv.vscale != null ? +o.kv.vscale : (disp ? ls : 1), om = 2 * Math.PI * f, P = rows.map(r => [r[0] * ls, r[1] * ls, r[2] * ls]);
        const { N, E } = meshOf(K), cen = [0, 1, 2].map(i => { let t = 0; N.forEach(p => t += p[i]); return t / N.size; });
        vf = c => { let bi = 0, bd = 1e300; P.forEach((p, i) => { const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; bi = i; } });
          const fc = F.find(x => x.c === c), q = fc.f.map(n => N.get(n)), e1 = [0, 1, 2].map(i => q[1][i] - q[0][i]), e2 = [0, 1, 2].map(i => q[2][i] - q[0][i]);
          let nv = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(...nv); nv = nv.map(x => x / nl);
          if (nv[0] * (cen[0] - c[0]) + nv[1] * (cen[1] - c[1]) + nv[2] * (cen[2] - c[2]) < 0) nv = nv.map(x => -x);   // 유체 쪽(안쪽)을 향하게
          const r = rows[bi], un = nv[0] * r[3] + nv[1] * r[4] + nv[2] * r[5]; return (disp ? om : 1) * vs * un; };   // 실수부만 (위상 같은 모드 모양)
        if (isVib && o.kv.keepf == null) K = setKw(K, 'SW_ACOUSTIC_FREQUENCY', `${VIB.f} ${VIB.f} 1`);
        what = isVib ? T(`스타CAE 진동 결과 (${VIB.src}, 기준 ${VIB.ref}; 주파수 ${VIB.f} Hz 로 맞춤)`, `Star CAE vibration result (${VIB.src}, reference ${VIB.ref}; frequency set to ${VIB.f} Hz)`) : T(`진동 결과 표 ${fn} (${rows.length}점, ${disp ? '변위 × ω' : '속도'})`, `vibration table ${fn} (${rows.length} points, ${disp ? 'displacement × ω' : 'velocity'})`); }
      const R = addVelFaces(K, F, vf); K = R.k; RES = null; save();
      return { text: T(`면 ${nm}: ${what} → 면 ${R.n}개에 법선 속도(면 가운데 값), 최대 ${R.mx.toExponential(3)} m/s`, `face ${nm}: ${what} → normal velocity on ${R.n} faces, max ${R.mx.toExponential(3)} m/s`), faces: R.n, vmax: R.mx }; }
    if (sub === 'piston' || sub === '피스톤') { needK(); const s = KSCALE(K), c = String(a[1] || '').split(',').map(Number), n = String(a[2] || '').split(',').map(Number), r = +a[3], v = +(a[4] || 1e-3);
      if (c.length !== 3 || n.length !== 3 || !(r > 0)) throw new Error('acoustic piston x,y,z nx,ny,nz <radius mm> [v m/s]  (rigid circular piston in a flat wall, normal into the air)');
      K = addKw(K, 'SW_ACOUSTIC_PISTON', `${c.map(x => +(x * s).toPrecision(10)).join(' ')} ${n.join(' ')} ${+(r * s).toPrecision(10)} ${v}`); RES = null; save(); return { text: T(`원판 피스톤 가운데 ${a[1]} mm · 반지름 ${r} mm · ${v} m/s`, `circular piston at ${a[1]} mm · radius ${r} mm · ${v} m/s`) }; }
    if (sub === 'pml' || sub === '흡수층') { needK(); const s = KSCALE(K), lo = String(a[1] || '').split(',').map(Number), hi = String(a[2] || '').split(',').map(Number);
      if (lo.length !== 3 || hi.length !== 3 || ![...lo, ...hi].every(isFinite)) throw new Error('acoustic pml xmin,ymin,zmin xmax,ymax,zmax  (mm: inner box; elements outside it become the absorbing layer; use −1e9/1e9 to keep a side rigid)');
      K = setKw(dropKw(K, 'SW_ACOUSTIC_EIGEN'), 'SW_ACOUSTIC_PML', [...lo, ...hi].map(x => Math.abs(x) >= 1e8 ? Math.sign(x) * 1e6 : +(x * s).toPrecision(10)).join(' ')); RES = null; save();
      return { text: T(`흡수층(PML): 안쪽 상자 ${a[1]} ~ ${a[2]} mm 밖의 요소가 소리를 반사 없이 흡수 (육면체만, 공명 요청은 뺌)`, `PML: elements outside ${a[1]} ~ ${a[2]} mm absorb (hex only; EIGEN removed)`) }; }
    if (sub === 'face' || sub === '면') { needK(); const nm = String(a[1] || '').toUpperCase(), kind = String(a[2] || '').toLowerCase(), v = a[3], M = setMap(K), sid = M.get(nm);
      if (!nm || !kind) throw new Error('acoustic face <SET> velocity <m/s> | pressure <Pa> | open | absorb <α> | rhoc | impedance <Z> [Zim]');
      if (sid == null) throw new Error(T(`세트 ${nm} 없음 — 있는 것: ${[...M.keys()].join(', ') || '없음'} (nsel → cm ${nm} → acoustic fem 다시)`, `no set ${nm} — have: ${[...M.keys()].join(', ') || 'none'}`));
      const KW = { velocity: ['SW_ACOUSTIC_VELOCITY', `${sid} ${+v || 0}`], 진동: ['SW_ACOUSTIC_VELOCITY', `${sid} ${+v || 0}`], pressure: ['SW_ACOUSTIC_PRESSURE', `${sid} ${+v || 0}`], open: ['SW_ACOUSTIC_PRESSURE', `${sid} 0`], 출구: ['SW_ACOUSTIC_PRESSURE', `${sid} 0`], absorb: ['SW_ACOUSTIC_ABSORB', `${sid} ${+v}`], 흡음: ['SW_ACOUSTIC_ABSORB', `${sid} ${+v}`], rhoc: ['SW_ACOUSTIC_IMPEDANCE', `${sid} RHOC`], anechoic: ['SW_ACOUSTIC_IMPEDANCE', `${sid} RHOC`], impedance: ['SW_ACOUSTIC_IMPEDANCE', `${sid} ${+v} ${+a[4] || 0}`] }[kind];
      if (!KW) throw new Error('kind: velocity | pressure | open | absorb | rhoc | impedance');
      if (kind === 'absorb' || kind === '흡음') { if (!(+v > 0 && +v <= 1)) throw new Error(T('흡음률 α 는 0 < α ≤ 1', 'absorption α must be in (0, 1]')); }
      K = addKw(K, KW[0], KW[1]); RES = null; save(); return { text: T(`면 ${nm} (세트 ${sid}): *${KW[0]} ${KW[1]}`, `face ${nm} (set ${sid}): *${KW[0]} ${KW[1]}`) }; }
    if (sub === 'point' || sub === '점' || sub === 'source' || sub === '음원') { needK(); const s = KSCALE(K), xyz = String(a[1] || '').split(',').map(Number); if (xyz.length !== 3 || !xyz.every(isFinite)) throw new Error(`acoustic ${sub} x,y,z${sub === 'source' || sub === '음원' ? ' <Q m³/s>' : ''}  (mm)`);
      const p = xyz.map(x => +(x * s).toPrecision(10)).join(' '), src = sub === 'source' || sub === '음원';
      K = addKw(K, src ? 'SW_ACOUSTIC_SOURCE' : 'SW_ACOUSTIC_RESPONSE', src ? `${p} ${+a[2] || 1e-4}` : p); RES = null; save(); return { text: (src ? T('음원 ', 'source ') : T('응답 점 ', 'response point ')) + `${xyz.join(', ')} → ${p} m` }; }
    if (sub === 'set' || sub === '바꾸기') { needK(); const kw = a[1]; if (!kw) throw new Error('acoustic set <KEYWORD> <values…>  (e.g. acoustic set SW_ACOUSTIC_FREQUENCY 50 1000 96)'); const vals = a.slice(2).concat(Object.keys(o.kv).map(x => `${x}=${o.kv[x]}`)).join(' ');
      K = setKw(K, kw, vals); RES = null; save(); return { text: T(`바꿈: *${kw.toUpperCase().replace(/^\*/, '')} ${vals} — acoustic check → acoustic solve`, `set: *${kw.toUpperCase().replace(/^\*/, '')} ${vals} — acoustic check → acoustic solve`) }; }
    if (sub === 'check' || sub === '확인') { needK(); const rep = await call('sa_check', K); err(rep); return { text: rep.trim() + T('\n보고 풀지 / 바로 풀지: acoustic solve', '\nlook first or solve: acoustic solve'), warnings: rep.split('\n').filter(l => /WARNING/.test(l)).length }; }
    if (sub === 'solve' || sub === '풀기') { needK();
      const t0 = performance.now(), rep = await call('sa_run', K); err(rep); const P = parse(rep); RES = { rep, P, ms: performance.now() - t0 };
      const warn = P.body.split('\n').filter(l => /WARNING/.test(l));
      const mtx = P.modes.length ? T('공명 주파수(Hz): ', 'resonances (Hz): ') + P.modes.slice(0, 12).map(m => m.f.toFixed(1)).join(', ') + (P.modes.length > 12 ? ' …' : '') : '';
      let pk = null; if (P.frf && P.frf.rows.length) { const c = pcol(P.frf, 0, 'spl_db'); if (c > 0) P.frf.rows.forEach(r => { if (!pk || r[c] > pk.db) pk = { f: r[0], db: r[c] }; }); }
      const ftx = P.frf && P.frf.rows.length ? T(`주파수 ${P.frf.rows.length}개 · 응답 점 ${Math.floor((P.frf.cols.length - 1) / 3)}개`, `${P.frf.rows.length} frequencies · ${Math.floor((P.frf.cols.length - 1) / 3)} response points`) + (pk ? T(` · 점 1 가장 큰 소리 ${pk.db.toFixed(1)} dB @ ${pk.f.toFixed(1)} Hz`, ` · point 1 loudest ${pk.db.toFixed(1)} dB @ ${pk.f.toFixed(1)} Hz`) : '') : '';
      return { text: [mtx, ftx].filter(Boolean).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + (warn.length ? '\n' + warn.join('\n') : '') + T('\n확인: acoustic modes · acoustic frf · acoustic get f= · acoustic peak · acoustic tl · acoustic write', '\ncheck: acoustic modes · acoustic frf · acoustic get f= · acoustic peak · acoustic tl · acoustic write'),
        modes: P.modes.map(m => +m.f.toFixed(4)), frequencies: P.frf ? P.frf.rows.length : 0, points: P.frf ? Math.floor((P.frf.cols.length - 1) / 3) : 0, peak_db: pk ? +pk.db.toFixed(2) : null, peak_hz: pk ? pk.f : null, warnings: warn.length }; }
    const need = () => { if (!RES) throw new Error(T('먼저 acoustic solve', 'acoustic solve first')); return RES.P; };
    if (sub === 'modes' || sub === '공명') { const P = need(); if (!P.modes.length) throw new Error(T('공명을 구하지 않았습니다 — acoustic set SW_ACOUSTIC_EIGEN 10 → acoustic solve', 'no modes — acoustic set SW_ACOUSTIC_EIGEN 10 → acoustic solve'));
      return { text: P.modes.map(m => `mode ${m.n}: ${m.f.toFixed(3)} Hz`).join('\n') + T('\n(닫힌 강체 공간의 0 Hz 는 정상 — 전체 압력이 함께 오르내리는 모드)', '\n(0 Hz in a closed rigid cavity is correct — uniform pressure mode)'), modes: P.modes.map(m => m.f) }; }
    if (sub === 'frf' || sub === '응답') { const P = need(); if (!P.frf) throw new Error(T('주파수 응답이 없습니다 — acoustic set SW_ACOUSTIC_FREQUENCY 50 1000 96 과 SW_ACOUSTIC_RESPONSE x y z', 'no frequency response — acoustic set SW_ACOUSTIC_FREQUENCY … and SW_ACOUSTIC_RESPONSE x y z'));
      const i = Math.max(0, (+(a[1] || o.kv.point || 1) | 0) - 1), ca = pcol(P.frf, i, 'p_abs'), cd = pcol(P.frf, i, 'spl_db'); if (ca < 0) throw new Error(T('그 응답 점이 없습니다', 'no such response point'));
      const n = Math.max(1, +(o.kv.n || 40) | 0), step = Math.max(1, Math.ceil(P.frf.rows.length / n));
      const rows = P.frf.rows.filter((r, j) => j % step === 0);
      return { text: T(`점 ${i + 1}: f(Hz)\t|p|(Pa)\tSPL(dB)\n`, `point ${i + 1}: f(Hz)\t|p|(Pa)\tSPL(dB)\n`) + rows.map(r => `${r[0]}\t${r[ca].toExponential(4)}\t${r[cd].toFixed(2)}`).join('\n') + (step > 1 ? T(`\n(${P.frf.rows.length}개 중 ${rows.length} — n= 으로 더, write 로 파일)`, `\n(${rows.length} of ${P.frf.rows.length} — n= for more, write for a file)`) : ''), rows: rows.length }; }
    if (sub === 'get' || sub === '값') { const P = need(); if (!P.frf) throw new Error(T('주파수 응답이 없습니다', 'no frequency response')); const f = +(o.kv.f || a[1]); if (!isFinite(f)) throw new Error('acoustic get f=<Hz> [point=<n>]');
      const i = Math.max(0, (+(o.kv.point || 1) | 0) - 1), ca = pcol(P.frf, i, 'p_abs'), cp = pcol(P.frf, i, 'p_phase_deg'), cd = pcol(P.frf, i, 'spl_db'); if (ca < 0) throw new Error(T('그 응답 점이 없습니다', 'no such response point'));
      const r = P.frf.rows.reduce((b, x) => (!b || Math.abs(x[0] - f) < Math.abs(b[0] - f) ? x : b), null);
      return { text: T(`점 ${i + 1} f ${r[0]} Hz: |p| ${r[ca].toExponential(4)} Pa · 위상 ${r[cp].toFixed(1)}° · ${r[cd].toFixed(2)} dB SPL`, `point ${i + 1} f ${r[0]} Hz: |p| ${r[ca].toExponential(4)} Pa · phase ${r[cp].toFixed(1)}° · ${r[cd].toFixed(2)} dB SPL`), f: r[0], p_abs: r[ca], phase_deg: r[cp], spl_db: r[cd] }; }
    if (sub === 'peak' || sub === '최대') { const P = need(); if (!P.frf) throw new Error(T('주파수 응답이 없습니다', 'no frequency response')); const np = Math.floor((P.frf.cols.length - 1) / 3), out = [];
      for (let i = 0; i < np; i++) { const c = pcol(P.frf, i, 'spl_db'); let b = null; P.frf.rows.forEach(r => { if (!b || r[c] > b[c]) b = r; }); out.push({ point: i + 1, f: b[0], db: b[c] }); }
      return { text: out.map(x => T(`점 ${x.point}: 가장 큰 소리 ${x.db.toFixed(2)} dB @ ${x.f} Hz`, `point ${x.point}: loudest ${x.db.toFixed(2)} dB @ ${x.f} Hz`)).join('\n'), peaks: out }; }
    if (sub === 'tl' || sub === '투과손실') { const P = need(); if (!P.frf) throw new Error(T('주파수 응답이 없습니다', 'no frequency response')); const D = deckInfo(K); if (D.pts.length < 3) throw new Error(T('응답 점이 3개 필요 (1·2 = 들어가는 관 마이크, 3 = 나가는 관) — acoustic example muffler 참고', 'needs 3 response points (1, 2 inlet microphones, 3 outlet) — see acoustic example muffler'));
      const ax = [0, 1, 2].reduce((b, q) => (Math.abs(D.pts[1][q] - D.pts[0][q]) > Math.abs(D.pts[1][b] - D.pts[0][b]) ? q : b), 0), x1 = D.pts[0][ax], x2 = D.pts[1][ax];
      const cpx = (i, r) => { const A = r[pcol(P.frf, i, 'p_abs')], ph = r[pcol(P.frf, i, 'p_phase_deg')] * Math.PI / 180; return [A * Math.cos(ph), A * Math.sin(ph)]; };
      const mul = (u, v) => [u[0] * v[0] - u[1] * v[1], u[0] * v[1] + u[1] * v[0]], e = t => [Math.cos(t), Math.sin(t)];
      const rows = P.frf.rows.map(r => { const k = 2 * Math.PI * r[0] / D.c, p1 = cpx(0, r), p2 = cpx(1, r), po = cpx(2, r);
        const nu = [mul(p1, e(k * x2))[0] - mul(p2, e(k * x1))[0], mul(p1, e(k * x2))[1] - mul(p2, e(k * x1))[1]], de = 2 * Math.sin(k * (x2 - x1));   // A = (p1 e^{ikx2} − p2 e^{ikx1}) / (2i sin k(x2−x1))
        const A = Math.hypot(nu[0], nu[1]) / Math.abs(de || 1e-30); return [r[0], 20 * Math.log10(A / Math.max(1e-30, Math.hypot(po[0], po[1])))]; });
      const n = Math.max(1, +(o.kv.n || 40) | 0), step = Math.max(1, Math.ceil(rows.length / n)); let mx = null; rows.forEach(r => { if (!mx || r[1] > mx[1]) mx = r; });
      return { text: T('투과 손실 TL (같은 넓이 들어가는/나가는 관, 나가는 끝 무반사 가정)\nf(Hz)\tTL(dB)\n', 'transmission loss TL (equal inlet/outlet areas, anechoic outlet assumed)\nf(Hz)\tTL(dB)\n') + rows.filter((r, j) => j % step === 0).map(r => `${r[0]}\t${r[1].toFixed(2)}`).join('\n') + T(`\n가장 큰 TL ${mx[1].toFixed(2)} dB @ ${mx[0]} Hz`, `\nmax TL ${mx[1].toFixed(2)} dB @ ${mx[0]} Hz`), tl: rows.map(r => ({ f: r[0], db: +r[1].toFixed(3) })), tl_max_db: +mx[1].toFixed(3), tl_max_hz: mx[0] }; }
    if (sub === 'info' || sub === '정보') { const P = need(); return { text: P.body.trim() }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(o.kv.name || 'acoustic').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, t, kind) => { const e = await SWOut.put(n2, t, { kind, note: 'acoustic write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      if (K) await put(nm + '.k', K, 'model');
      if (RES) { await put(nm + '_summary.txt', RES.P.body, 'result'); const s = n => secOf(RES.rep, n);
        if (s('modes').trim()) await put(nm + '_modes.csv', s('modes'), 'result'); if (s('frf').trim()) await put(nm + '_frf.csv', s('frf'), 'result'); if (s('field').trim()) await put(nm + '_field.csv', s('field'), 'result'); }
      return { text: T('썼습니다: ', 'written: ') + (out.join(', ') || T('(없음)', '(nothing)')) + T(' — acoustic read <이름>.k 로 다시 모델로', ' — reload with acoustic read <name>.k'), files: out.length }; }
    throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
  }
  window.SWAcoustic = { cmd, call, model: () => { load(); return K; }, result: () => RES };
  if (window.SW && SW.defCommand) SW.defCommand('acoustic', '소음', 'example box|tube-open|tube-piston|tube-anechoic|box-source|muffler|sphere|piston | read <k> | text | set <KEYWORD> <값> | check | solve | modes | frf [점] | get f= [point=] | peak | tl | info | write | help',
    ['소음(음향) 해석 — 닫힌 공간 공명, 주파수별 음압·소음(dB), 소음기 투과 손실, 바깥으로 퍼지는 소리(브라우저 Rust, MOD-010 swacoustic). 예: acoustic example box → acoustic solve → acoustic modes · acoustic example muffler → acoustic solve → acoustic tl',
      'Acoustics — cavity resonances, sound pressure / SPL per frequency, muffler transmission loss, radiation (browser Rust, MOD-010 swacoustic). e.g. acoustic example box → acoustic solve → acoustic modes · acoustic example muffler → acoustic solve → acoustic tl'], o => cmd(o));
})();
