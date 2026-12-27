/* 164번 APDL 식 글 명령 (대표님 12/25 "화면을 본다는 건 굉장히 비효율 — ANSYS APDL 같은 커맨드 시스템으로.
   모델링·격자·결과 분석·결과 보는 법이 다 커맨드로, 격자를 찍어서 옮기는 것도, 파일로 뱉고 다시 읽어 확인")
   - 번호 = 풀이 .inp 번호(파트 순서대로, 2차면 중간 절점 포함) · 좌표 = .inp 좌표.
   - 안쪽 자료는 fem.js 의 SWFem.apdl 창구로만 만짐. 화면 창은 열지 않음(결과 창은 post window 일 때만).
   - 이름은 APDL 과 같게: nsel nlist esel elist nmodif cm d f prnsol get path post cdwrite cdread (한글 이름도 됨)
   규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  if (!window.SW || !SW.defCommand) return;
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);
  const ERR = (ko, en) => new Error(T(ko, en));
  const A = () => { if (!window.SWFem || !SWFem.apdl) throw ERR('FEM 이 아직 준비되지 않았습니다 — 잠시 뒤 다시', 'FEM not ready yet'); return SWFem.apdl; };
  const num = (v, what) => { const x = Number(String(v).replace(/mm$/i, '')); if (!isFinite(x)) throw ERR(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`); return x; };
  const xyz = (v, what) => { const f = String(v || '').split(',').map(Number); if (f.length !== 3 || f.some(x => !isFinite(x))) throw ERR(`${what}: 좌표는 x,y,z 꼴 (예 0,0,1000)`, `${what}: write x,y,z (e.g. 0,0,1000)`); return f; };
  const g6 = v => (v == null || !isFinite(v) ? '-' : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? (+v).toExponential(4) : String(+(+v).toPrecision(6)));
  const f3 = v => (+v).toFixed(3);
  const ids = s => { const o = []; String(s || '').split(/[,\s]+/).forEach(t => { if (!t) return; const m = /^(\d+)(?:-(\d+)(?::(\d+))?)?$/.exec(t); if (!m) throw ERR(`번호: ${t} (예 1-10,25,40-60:2)`, `ids: ${t} (e.g. 1-10,25,40-60:2)`); const a = +m[1], b = m[2] != null ? +m[2] : a, st = +(m[3] || 1) || 1; if ((b - a) / st > 5e6) throw ERR('번호 범위가 너무 큽니다', 'range too large'); for (let i = a; i <= b; i += st) o.push(i); }); return o; };
  const fmtIds = a => { a = [...a].sort((x, y) => x - y); const o = []; for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; o.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j + 1; } return o.join(','); };
  const MODES = { s: 's', r: 'r', a: 'a', u: 'u', all: 'all', none: 'none', '새로': 's', '좁히기': 'r', '더하기': 'a', '빼기': 'u', '전부': 'all', '없음': 'none' };
  const bbox = (list, at) => { const lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; for (const id of list) { const n = at(id); if (!n) continue; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], n.p[k]); hi[k] = Math.max(hi[k], n.p[k]); } } return lo[0] > hi[0] ? '' : `[${lo.map(f3).join(', ')}] ~ [${hi.map(f3).join(', ')}]`; };
  // 좌표 조건 "x>990 y<1" / "990<=x<=1000"
  function cond(terms, tol) { const fs = [];
    for (const t of terms) { let m = /^(-?[\d.e+-]+)(<=|<)([xyzr])(<=|<)(-?[\d.e+-]+)$/i.exec(t);
      if (m) { const lo = +m[1], hi = +m[5], k = m[3].toLowerCase(); fs.push(p => { const v = cv(p, k); return (m[2] === '<' ? v > lo : v >= lo - tol) && (m[4] === '<' ? v < hi : v <= hi + tol); }); continue; }
      m = /^([xyzr])(<=|>=|==|=|<|>)(-?[\d.e+-]+)$/i.exec(t); if (!m) throw ERR(`조건: ${t} (예 x>990 y<=1 990<=x<=1000)`, `condition: ${t} (e.g. x>990 y<=1)`);
      const k = m[1].toLowerCase(), op = m[2], c = +m[3]; fs.push(p => { const v = cv(p, k); return op === '<' ? v < c : op === '>' ? v > c : op === '<=' ? v <= c + tol : op === '>=' ? v >= c - tol : Math.abs(v - c) <= tol; }); }
    return p => fs.every(f => f(p)); }
  const cv = (p, k) => (k === 'x' ? p[0] : k === 'y' ? p[1] : k === 'z' ? p[2] : Math.hypot(p[0], p[1]));
  const COLS = { u: ['ux', 'uy', 'uz', 'usum'], s: ['mises'], mises: ['mises'], ux: ['ux'], uy: ['uy'], uz: ['uz'], usum: ['usum'], rot: ['rx', 'ry', 'rz'], e: ['exx', 'eyy', 'ezz', 'exy', 'eyz', 'ezx'], epto: ['exx', 'eyy', 'ezz', 'exy', 'eyz', 'ezx'], strain: ['exx', 'eyy', 'ezz', 'exy', 'eyz', 'ezx'], epel: ['exx', 'eyy', 'ezz', 'exy', 'eyz', 'ezx'], peeq: ['peeq'], eppl: ['peeq'], sx: ['sxx'], sy: ['syy'], sz: ['szz'], comp: ['sxx', 'syy', 'szz', 'sxy', 'syz', 'szx'], temp: ['temp'],
    // 전자기(전자기장 스레드 열 이름과 맞춤): 전위·전기장·자기장·전속·전류·자속밀도
    volt: ['volt', 'phi'], phi: ['phi', 'volt'], e_em: ['ex', 'ey', 'ez', 'emag'], emag: ['emag'], h: ['hx', 'hy', 'hz', 'hmag'], hmag: ['hmag'], d_em: ['dx', 'dy', 'dz'], j: ['jx', 'jy', 'jz', 'jmag'], b: ['bx', 'by', 'bz', 'bmag'], bmag: ['bmag'] };
  const resCols = (want) => { const R = A().res(); if (!R) throw ERR('결과가 없습니다 — analysis solve 먼저', 'no result — analysis solve first'); const have = R.cols.concat(R.cols.includes('ux') ? ['usum'] : []);
    if (!want) return have.filter(c => ['ux', 'uy', 'uz', 'usum', 'mises'].includes(c)).concat(have.includes('mises') || have.includes('ux') ? [] : have.slice(0, 4));
    const k = String(want).toLowerCase(), L = COLS[k] || [k]; const ok = L.filter(c => have.includes(c)); if (!ok.length) throw ERR(`결과에 ${want} 이(가) 없습니다 — 있는 값: ${have.join(', ')}`, `no ${want} in the result — available: ${have.join(', ')}`); return ok; };
  const page = (rows, o, head) => { const sz = Math.max(1, Math.min(2000, +(o.kv.size || 50))), pg = Math.max(1, +(o.kv.page || 1)), n = Math.ceil(rows.length / sz) || 1;
    return head + '\n' + rows.slice((pg - 1) * sz, pg * sz).join('\n') + (n > 1 ? T(`\n— ${pg}/${n} 쪽 (page:${Math.min(n, pg + 1)} 로 다음, size:N)`, `\n— page ${pg}/${n} (page:${Math.min(n, pg + 1)} next, size:N)`) : ''); };
  const D = SW.defCommand;

  /* ── 전처리: 절점·요소 고르기 ── */
  D('nsel', '절점선택', 's|r|a|u|all|none  loc x|y|z min [max] | box x0,y0,z0 x1,y1,z1 | node 1-10,25 | near x,y,z [n:1] | part <이름> | set <이름> | where x>990 y<1  [tol:0.001]',
    ['절점 고르기(APDL NSEL): s 새로 · r 고른 것 안에서 좁히기 · a 더하기 · u 빼기. 예 nsel s loc x 1000 → cm TIP → f TIP fz=-1000 total', 'Select nodes (APDL NSEL): s new · r reselect · a also · u unselect. e.g. nsel s loc x 1000 → cm TIP → f TIP fz=-1000 total'], o => {
      const P = A(), m = MODES[String(o.pos[0] || 's').toLowerCase()]; if (!m) throw ERR('nsel s|r|a|u|all|none …', 'nsel s|r|a|u|all|none …');
      const tol = o.kv.tol != null ? num(o.kv.tol, 'tol') : 1e-3; let n, what = '';
      if (m === 'all' || m === 'none') n = P.nsel(m);
      else { const k = String(o.pos[1] || '').toLowerCase(), a = o.pos.slice(2); let hit;
        if (k === 'loc' || k === '좌표') { const ax = String(a[0] || '').toLowerCase(); if (!/^[xyzr]$/.test(ax)) throw ERR('nsel s loc x|y|z|r 최소 [최대]', 'nsel s loc x|y|z|r min [max]'); const lo = num(a[1], 'min'), hi = a[2] != null ? num(a[2], 'max') : lo; hit = (id, p) => { const v = cv(p, ax); return v >= Math.min(lo, hi) - tol && v <= Math.max(lo, hi) + tol; }; what = `${ax} ${lo}${hi !== lo ? '~' + hi : ''}`; }
        else if (k === 'box' || k === '상자') { const p0 = xyz(a[0], 'box'), p1 = xyz(a[1], 'box'); hit = (id, p) => [0, 1, 2].every(i => p[i] >= Math.min(p0[i], p1[i]) - tol && p[i] <= Math.max(p0[i], p1[i]) + tol); what = 'box'; }
        else if (k === 'node' || k === 'id' || k === '번호') { const S = new Set(ids(a.join(','))); hit = id => S.has(id); what = T('번호', 'ids'); }
        else if (k === 'near' || k === '가까운') { const c = xyz(a[0], 'near'), nn = Math.max(1, Math.min(10000, +(o.kv.n || a[1] || 1))); const L = P.near(c, nn), S = new Set(L.map(x => x.id)); hit = id => S.has(id); what = T(`가까운 ${nn}개 (거리 ${f3(L[0] ? L[0].d : 0)}~${f3(L.length ? L[L.length - 1].d : 0)} mm)`, `nearest ${nn} (dist ${f3(L[0] ? L[0].d : 0)}–${f3(L.length ? L[L.length - 1].d : 0)} mm)`); }
        else if (k === 'part' || k === '파트') { const nm = String(a[0] || '').toLowerCase(); hit = (id, p, b) => String(b.name).toLowerCase() === nm || String(b.name).toLowerCase().split(' (')[0] === nm; what = a[0]; }
        else if (k === 'set' || k === '세트') { const S0 = (SWFem.apdl.sets().find(s => s.name.toUpperCase() === String(a[0] || '').toUpperCase())); if (!S0) throw ERR(`세트 없음: ${a[0]} — 세트: ${SWFem.apdl.sets().map(s => s.name).join(', ') || '없음'}`, `no set: ${a[0]}`);
          const want = new Set(setNodes(S0.name)); hit = id => want.has(id); what = S0.name; }
        else if (k === 'where' || k === '조건') { const f = cond(a, tol); hit = (id, p) => f(p); what = a.join(' '); }
        else throw ERR('nsel s loc|box|node|near|part|set|where …', 'nsel s loc|box|node|near|part|set|where …');
        n = P.nsel(m, hit); }
      const S = P.nSel(); return { text: T(`절점 ${n}개 고름${what ? ' (' + what + ')' : ''} · 범위 ${bbox(S, P.nodeAt) || '-'} — nlist 로 목록, cm <이름> 으로 세트`, `${n} nodes selected${what ? ' (' + what + ')' : ''} · bounds ${bbox(S, P.nodeAt) || '-'} — nlist to list, cm <name> to make a set`), count: n };
    }, { read: true });
  // 세트 절점 → 풀이 번호 (fem.js 세트는 파트 안 자리 번호)
  function setNodes(name) { const P = A(), out = [], raw = P.setRaw(name); if (!raw) return out;
    const want = new Set(raw.ids.map(Number)); P.eachNode((id, p, b, i) => { if (b.comp === raw.comp && (b.imp ? want.has(id) : want.has(i))) out.push(id); }); return out; }

  D('nlist', '절점목록', '[page:1] [size:50]', ['고른 절점 번호·좌표(결과가 있으면 ux uy uz usum mises 도)', 'List selected nodes: id, x, y, z (+ results if solved)'], o => {
    const P = A(), S = [...P.nSel()].sort((a, b) => a - b), R = P.res(), cols = R ? resCols() : [];
    const rows = S.map(id => { const n = P.nodeAt(id); const r = R ? P.resRow(id) : null; return [id, ...n.p.map(f3), ...cols.map(c => g6(r ? r[c] : null))].join('\t'); });
    return { text: page(rows, o, `${T('절점', 'node')}\tx\ty\tz${cols.map(c => '\t' + c).join('')}   (${S.length})`), count: S.length };
  }, { read: true });

  D('esel', '요소선택', 's|r|a|u|all|none  elem 1-20 | part <이름> | nodes | type C3D10', ['요소 고르기(APDL ESEL). nodes = 고른 절점에 모든 절점이 걸린 요소', 'Select elements (APDL ESEL). nodes = elements whose nodes are all selected'], o => {
    const P = A(), m = MODES[String(o.pos[0] || 's').toLowerCase()]; if (!m) throw ERR('esel s|r|a|u|all|none …', 'esel s|r|a|u|all|none …'); let n;
    if (m === 'all' || m === 'none') n = P.esel(m);
    else { const k = String(o.pos[1] || '').toLowerCase(), a = o.pos.slice(2); let hit;
      if (k === 'elem' || k === 'id' || k === '번호') { const S = new Set(ids(a.join(','))); hit = id => S.has(id); }
      else if (k === 'part' || k === '파트') { const nm = String(a[0] || '').toLowerCase(); hit = (id, ty, ns, b) => String(b.name).toLowerCase().split(' (')[0] === nm || String(b.name).toLowerCase() === nm; }
      else if (k === 'nodes' || k === '절점') hit = (id, ty, ns, b, N) => ns.every(x => N.has(x));
      else if (k === 'type' || k === '종류') { const t = String(a[0] || '').toUpperCase(); hit = (id, ty) => String(ty).toUpperCase() === t; }
      else throw ERR('esel s elem|part|nodes|type …', 'esel s elem|part|nodes|type …');
      n = P.esel(m, hit); }
    return { text: T(`요소 ${n}개 고름 — elist 로 목록`, `${n} elements selected — elist to list`), count: n };
  }, { read: true });

  D('elist', '요소목록', '[page:1] [size:50]', ['고른 요소 번호·종류·절점 번호', 'List selected elements: id, type, nodes'], o => {
    const P = A(), S = P.eSel(), rows = []; P.eachElem((id, ty, ns) => { if (S.has(id)) rows.push(`${id}\t${ty}\t${ns.join(',')}`); });
    return { text: page(rows, o, `${T('요소', 'elem')}\t${T('종류', 'type')}\t${T('절점', 'nodes')}   (${rows.length})`), count: rows.length };
  }, { read: true });

  D('nmodif', '절점이동', '<번호|sel> x,y,z | <번호|sel> dx= dy= dz=', ['절점 옮기기(APDL NMODIF) — 절대 좌표 또는 dx·dy·dz 만큼. 결과는 지워지고, fem mesh 를 다시 하면 없어짐', 'Move nodes (APDL NMODIF) — to x,y,z or by dx/dy/dz. Clears results; remeshing discards it'], o => {
    const P = A(), w = String(o.pos[0] || '').toLowerCase(); if (!w) throw ERR('nmodif <번호|sel> x,y,z | dx= dy= dz=', 'nmodif <id|sel> x,y,z | dx= dy= dz=');
    const L = (w === 'sel' || w === 'all' || w === '고른것') ? [...P.nSel()] : ids(w);
    const dx = o.kv.dx, dy = o.kv.dy, dz = o.kv.dz; const rel = dx != null || dy != null || dz != null;
    const to = rel ? null : xyz(o.pos[1], T('새 좌표', 'new position')); if (to && L.length > 1) throw ERR('여러 절점은 dx= dy= dz= 로 옮기십시오(한 자리로 모으면 요소가 망가짐)', 'move several nodes with dx/dy/dz');
    const d = rel ? [dx, dy, dz].map((v, i) => (v == null ? 0 : num(v, ['dx', 'dy', 'dz'][i]))) : null;
    const before = L.length === 1 ? P.nodeAt(L[0]) : null; const r = P.nmodif(L, to, d); if (!r.n) throw ERR('옮긴 절점이 없습니다 — 번호를 확인(nlist)', 'no node moved — check ids (nlist)');
    const after = L.length === 1 ? P.nodeAt(L[0]) : null;
    return { text: T(`절점 ${r.n}개 옮김 (${r.parts.join(', ')})`, `${r.n} nodes moved (${r.parts.join(', ')})`) + (before && after ? ` · ${L[0]}: [${before.p.map(f3).join(', ')}] → [${after.p.map(f3).join(', ')}]` : '') + T(' · 결과 지움 — 다시 analysis solve. ⚠ fem mesh 를 다시 하면 옮긴 것이 없어집니다', ' · results cleared — solve again. ⚠ remeshing discards the move') };
  });

  D('cm', '세트', '<이름> [list|delete]', ['고른 절점을 절점 세트로(APDL CM) — d·f·analysis 구속에 씀. cm list = 세트 목록', 'Make a node set from the selection (APDL CM). cm list = list sets'], o => {
    const P = A(), nm = String(o.pos[0] || ''); if (!nm || /^(list|목록)$/i.test(nm)) { const L = P.sets(); return { text: L.length ? L.map(s => `${s.name}\t${s.n}${s.rp ? ' (RP)' : s.inp ? ' (.inp)' : ''}`).join('\n') : T('세트 없음 — nsel … → cm <이름>', 'no sets — nsel … → cm <name>') }; }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(nm)) throw ERR('세트 이름은 영문·숫자·_ (예 TIP, FIX_END)', 'set name: letters, digits, _ (e.g. TIP)');
    const r = P.cm(nm); return { text: T(`세트 ${r.made.map(m => m.name + ' ' + m.n + '개').join(', ')}`, `set ${r.made.map(m => m.name + ' ' + m.n).join(', ')}`) + (r.mid ? T(` (꼭짓점 기준 — 2차 중간 절점은 .inp 에서 자동으로 함께, 합계 ${r.made.map(m => P.setN(m.name)).join('/')}개)`, ` (corner nodes; mid-side nodes follow in the .inp, total ${r.made.map(m => P.setN(m.name)).join('/')})`) : '') + T(` — 이어서 d ${nm} all · f ${nm} fz=-1000 total`, ` — next: d ${nm} all · f ${nm} fz=-1000 total`) };
  });

  // 자유도 값 읽기: ux uy uz rotx roty rotz (APDL 이름) · all = 고정 1~3(쉘이면 1~6)
  const DOF = { ux: 1, uy: 2, uz: 3, rotx: 4, roty: 5, rotz: 6, rx: 4, ry: 5, rz: 6 };
  D('d', '구속', '<세트> all | ux=0 uy=0 uz=0 [rotx= roty= rotz=] [amp:이름] | volt=V | delete', ['세트에 구속·강제 변위(APDL D). all = 전부 고정(쉘이면 회전도)', 'Constrain / prescribe displacement on a set (APDL D). all = fix all (rotations too for shells)'], o => {
    const P = A(), set = String(o.pos[0] || ''); if (!set) throw ERR('d <세트> all | ux= uy= uz=', 'd <set> all | ux= uy= uz=');
    if (/^(delete|del|지움)$/i.test(o.pos[1] || '')) { const n = P.delBc(set); return { text: T(`${set} 구속·하중 ${n}개 지움`, `${n} conditions on ${set} deleted`) }; }
    if (o.kv.volt != null || o.kv.v != null) { const val = num(o.kv.volt != null ? o.kv.volt : o.kv.v, 'volt'); const c = P.setVolt(set, val); return { text: T(`${c.name}: ${set} 전위 ${val} V (전자기장 해석에서 씀 — analysis type em)`, `${c.name}: ${set} potential ${val} V (used by EM analysis)`) }; }
    const v = {}; let fixed = false; if (o.pos.slice(1).some(x => /^(all|전부)$/i.test(x))) { const sh = P.blocks().some(b => b.M && b.M.shell); [1, 2, 3].concat(sh ? [4, 5, 6] : []).forEach(k => { v[k] = 0; }); fixed = true; }
    Object.keys(DOF).forEach(k => { if (o.kv[k] != null) v[DOF[k]] = num(o.kv[k], k); });
    if (!Object.keys(v).length) throw ERR('d <세트> all 또는 ux= uy= uz= rotx= … 값', 'd <set> all or ux= uy= uz= rotx= …');
    if (!fixed && Object.values(v).every(x => x === 0)) fixed = true;
    const amp = o.kv.amp != null ? String(o.kv.amp) : ''; const c = P.setBc(set, fixed ? 'fixed' : 'disp', v, null, amp); return { text: (amp ? T(`[시간 함수 ${c.amp}] `, `[amplitude ${c.amp}] `) : '') + T(`${c.name}: ${set} ${fixed ? '고정' : '변위'} ${Object.entries(v).map(([k, x]) => ['', 'ux', 'uy', 'uz', 'rotx', 'roty', 'rotz'][k] + '=' + x).join(' ')}`, `${c.name}: ${set} ${fixed ? 'fixed' : 'displacement'} ${Object.entries(v).map(([k, x]) => ['', 'ux', 'uy', 'uz', 'rotx', 'roty', 'rotz'][k] + '=' + x).join(' ')}`) };
  });

  D('f', '절점힘', '<세트|RP> fx= fy= fz= [mx= my= mz=] [total] [amp:이름] | delete', ['세트 절점에 힘(APDL F) — 값은 절점마다, total 이면 합계를 절점 수로 나눔', 'Nodal force on a set (APDL F) — per node; total = divide the total by the node count'], o => {
    const P = A(), set = String(o.pos[0] || ''); if (!set) throw ERR('f <세트> fx= fy= fz= [total]', 'f <set> fx= fy= fz= [total]');
    if (/^(delete|del|지움)$/i.test(o.pos[1] || '')) { const n = P.delBc(set); return { text: T(`${set} 구속·하중 ${n}개 지움`, `${n} conditions on ${set} deleted`) }; }
    const isRp = P.rps().some(r => r.name.toUpperCase() === set.toUpperCase()); const st = isRp ? { name: set } : P.sets().find(s => s.name.toUpperCase() === set.toUpperCase()); if (!st) throw ERR(`세트 없음: ${set} — cm 또는 rp 로 먼저`, `no set: ${set} — cm or rp first`);
    const tot = o.pos.some(x => /^(total|합계)$/i.test(x)) || (o.kv.total != null && !/^(0|no|false)$/i.test(o.kv.total)); const n = isRp ? 1 : Math.max(1, P.setN(st.name)), v = {};   // 2차 격자면 중간 절점까지 (.inp 에 나가는 수)
    [['fx', 1], ['fy', 2], ['fz', 3], ['mx', 4], ['my', 5], ['mz', 6]].forEach(([k, d]) => { if (o.kv[k] != null) v[d] = num(o.kv[k], k) / (tot ? n : 1); });
    if (!Object.keys(v).length) throw ERR('f <세트> fx= fy= fz= (N) 중 하나', 'f <set> give fx= fy= or fz= (N)');
    const amp = o.kv.amp != null ? String(o.kv.amp) : ''; const c = P.setBc(set, 'force', v, null, amp); const w = Object.entries(v).map(([d, x]) => ['', 'fx', 'fy', 'fz', 'mx', 'my', 'mz'][d] + '=' + g6(x)).join(' ');
    return { text: (amp ? T(`[시간 함수 ${c.amp}] `, `[amplitude ${c.amp}] `) : '') + T(`${c.name}: ${set} 절점 ${n}개 × ${w} N${tot ? ' (합계를 나눔)' : ''} = 합계 ${Object.entries(v).map(([d, x]) => ['', 'Fx', 'Fy', 'Fz', 'Mx', 'My', 'Mz'][d] + ' ' + g6(x * n)).join(', ')}`, `${c.name}: ${set} ${n} nodes × ${w}${tot ? ' (total split)' : ''} = total ${Object.entries(v).map(([d, x]) => ['', 'Fx', 'Fy', 'Fz', 'Mx', 'My', 'Mz'][d] + ' ' + g6(x * n)).join(', ')}`) };
  });

  /* ── 후처리: 결과를 글로 ── */
  D('prnsol', '결과목록', '[u|s|mises|ux|uy|uz|usum] [sort] [top:20] [page:] [size:]', ['고른 절점의 결과 표(APDL PRNSOL). sort = 큰 값부터, top:N = 위 N개', 'Nodal results of the selected nodes (APDL PRNSOL). sort = largest first, top:N'], o => {
    const P = A(), want = o.pos.find(x => !/^(sort|정렬)$/i.test(x)), cols = resCols(want), S = [...P.nSel()];
    let L = S.map(id => ({ id, r: P.resRow(id) })).filter(x => x.r); const key = cols.includes('mises') ? 'mises' : cols.includes('usum') ? 'usum' : cols[0];
    const top = o.kv.top != null ? Math.max(1, +o.kv.top) : null; if (o.pos.some(x => /^(sort|정렬)$/i.test(x)) || top) L.sort((a, b) => Math.abs(b.r[key]) - Math.abs(a.r[key])); else L.sort((a, b) => a.id - b.id); if (top) L = L.slice(0, top);
    let mx = null; L.forEach(x => { if (mx == null || Math.abs(x.r[key]) > Math.abs(mx.r[key])) mx = x; });
    const rows = L.map(x => { const n = P.nodeAt(x.id); return [x.id, ...n.p.map(f3), ...cols.map(c => g6(x.r[c]))].join('\t'); });
    const R = P.res(); return { text: page(rows, o, `${R.name} · ${T('고른 절점', 'selected nodes')} ${S.length}${mx ? T(` · 최대 |${key}| ${g6(mx.r[key])} @ ${mx.id}`, ` · max |${key}| ${g6(mx.r[key])} @ ${mx.id}`) : ''}\n${T('절점', 'node')}\tx\ty\tz${cols.map(c => '\t' + c).join('')}`), count: L.length };
  }, { read: true });

  D('get', '값', 'max|min <값> [sel] | node <번호> [값] | summary', ['결과 한 값(APDL *GET): get max mises, get min uz sel, get node 125', 'One result value (APDL *GET): get max mises, get min uz sel, get node 125'], o => {
    const P = A(), k = String(o.pos[0] || 'max').toLowerCase();
    if (k === 'node' || k === '절점') { const id = +o.pos[1]; const n = P.nodeAt(id); if (!n) throw ERR(`절점 ${o.pos[1]} 없음`, `no node ${o.pos[1]}`); const r = P.res() ? P.resRow(id) : null; const cols = r ? resCols(o.pos[2]) : [];
      return { text: `${T('절점', 'node')} ${id} (${n.b.name}) [${n.p.map(f3).join(', ')}]` + (r ? ' · ' + cols.map(c => c + ' ' + g6(r[c])).join(' · ') : T(' · 결과 없음', ' · no result')), node: id, xyz: n.p, values: r }; }
    if (/^(summary|요약|cap|res|energy|bmax)$/.test(k)) { const R = P.res(); if (!R) throw ERR('결과가 없습니다', 'no result'); const S = R.summary; if (!S) throw ERR('이 결과에는 요약 값이 없습니다(전자기장 등 요약을 내는 해석만)', 'this result has no summary values');
      const keys = k === 'summary' || k === '요약' ? Object.keys(S) : Object.keys(S).filter(x => x.toLowerCase().startsWith(k)); if (!keys.length) throw ERR(`요약에 ${k} 가 없습니다 — 있는 값: ${Object.keys(S).join(', ')}`, `no ${k} in summary — available: ${Object.keys(S).join(', ')}`);
      return { text: keys.map(x => `${x} = ${typeof S[x] === 'number' ? g6(S[x]) : JSON.stringify(S[x])}`).join('\n'), summary: S }; }
    if (k !== 'max' && k !== 'min' && k !== '최대' && k !== '최소') throw ERR('get max|min <값> [sel] | get node <번호>', 'get max|min <value> [sel] | get node <id>');
    const c = resCols(o.pos[1] || 'mises')[0], sel = o.pos.some(x => /^(sel|고른것)$/i.test(x)), S = sel ? P.nSel() : null, big = k === 'max' || k === '최대';
    let best = null; P.eachNode(id => { if (S && !S.has(id)) return; const r = P.resRow(id); if (!r || !isFinite(r[c])) return; if (!best || (big ? r[c] > best.v : r[c] < best.v)) best = { id, v: r[c] }; });
    if (!best) throw ERR('값이 없습니다', 'no values'); const n = P.nodeAt(best.id);
    return { text: `${big ? 'max' : 'min'} ${c} = ${g6(best.v)} @ ${T('절점', 'node')} ${best.id} [${n.p.map(f3).join(', ')}]${sel ? T(' (고른 절점 안)', ' (in selection)') : ''}`, value: best.v, node: best.id, xyz: n.p };
  }, { read: true });

  D('path', '경로', 'x,y,z x,y,z [n:21] [값] [tol:mm]', ['두 점 사이 선 위의 결과(APDL PATH·PRPATH) — 점마다 가장 가까운 절점 값', 'Results along a line between two points (APDL PATH/PRPATH) — nearest node per point'], async o => {
    const P = A(), p0 = xyz(o.pos[0], T('시작점', 'start')), p1 = xyz(o.pos[1], T('끝점', 'end')), cols = resCols(o.pos[2]), n = Math.max(2, Math.min(1000, +(o.kv.n || 21)));
    const tol = o.kv.tol != null ? num(o.kv.tol, 'tol') : null, L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const rows = []; let far = 0;
    const Q = []; for (let i = 0; i < n; i++) { const t = i / (n - 1); Q.push([0, 1, 2].map(k => p0[k] + (p1[k] - p0[k]) * t)); }
    let SMP = null; if (window.SWPost && typeof SWPost.sample === 'function') { try { SMP = await SWPost.sample(Q, cols); } catch (e) { SMP = null; } }   // 결과 보기 스레드: 요소 형상함수 보간
    for (let i = 0; i < n; i++) { const t = i / (n - 1), q = Q[i]; const sp = SMP && SMP[i]; if (sp && sp.v) { rows.push(`${f3(t * L)}\t${q.map(f3).join('\t')}\te${sp.elem}\t${cols.map(c => g6(sp.v[c])).join('\t')}`); continue; } const nn = P.near(q, 1)[0]; if (!nn) break; far = Math.max(far, nn.d); if (tol != null && nn.d > tol) { rows.push(`${f3(t * L)}\t${q.map(f3).join('\t')}\t-\t(${T('절점 멂', 'no node')} ${f3(nn.d)})`); continue; } const r = P.resRow(nn.id); rows.push(`${f3(t * L)}\t${q.map(f3).join('\t')}\t${nn.id}${SMP ? T('(절점)', '(node)') : ''}\t${cols.map(c => g6(r ? r[c] : null)).join('\t')}`); }
    return { text: `${T('경로', 'path')} ${T('길이', 'length')} ${f3(L)} mm · ${n} ${T('점', 'pts')} · ${T('가장 먼 절점 거리', 'max node distance')} ${f3(far)} mm\ns\tx\ty\tz\t${T('절점', 'node')}\t${cols.join('\t')}\n` + rows.join('\n') };
  }, { read: true });

  D('post', '결과창', 'window|close|status|file <이름.frd>', ['결과 창 열기·닫기(글 명령으로 풀면 창을 자동으로 열지 않음) · status = 결과·세트·구속 한눈에', 'Open/close the Results window (not opened automatically by text commands) · status = overview · file = read a result file (.frd etc.)'], async o => {
    const P = A(), k = String(o.pos[0] || 'status').toLowerCase();
    if (k === 'window' || k === 'open' || k === '열기') { P.resWin(true); return { text: T('결과 창 열림', 'Results window opened') }; }
    if (k === 'close' || k === '닫기') { P.resWin(false); return { text: T('결과 창 닫힘', 'Results window closed') }; }
    if (k === 'file' || k === '파일') { const nm = String(o.pos[1] || ''); if (!nm) throw ERR('post file <이름.frd|SWRES|csv>', 'post file <name.frd|SWRES|csv>'); const r = await readAny(nm); const n = await P.loadResText(r.name, r.text); const S = P.steps();
      return { text: T(`결과 읽음: ${r.from} · ${n || 1}단계 — 지금: ${(S.find(s => s.at) || {}).label || ''}\nset list 로 단계 목록, set N 으로 고르기, prnsol·get 으로 값`, `result read: ${r.from} · ${n || 1} steps — now: ${(S.find(s => s.at) || {}).label || ''}\nset list for steps, set N to pick, prnsol/get for values`), steps: S.length }; }
    const R = P.res(), B = P.blocks(); return { text: [T('격자: ', 'mesh: ') + (B.map(b => `${b.name} ${b.imp ? '(.inp)' : (b.ty + ' ' + b.ne + T('요소', ' el'))}${b.M && b.M.shell ? ' t ' + ((b.p && b.p.t) || 1) + ' mm' : ''}${b.M && b.M.edited ? T(' (절점 옮김)', ' (nodes moved)') : ''}`).join(', ') || T('없음', 'none')),
      T('고른 절점 ', 'selected nodes ') + P.nSel().size + ' / ' + P.nCount() + T(' · 고른 요소 ', ' · selected elements ') + P.eSel().size,
      T('세트: ', 'sets: ') + (P.sets().map(s => s.name + '(' + s.n + ')').join(', ') || '-'), T('세트 구속·하중: ', 'set conditions: ') + (P.bcs().map(c => `${c.name} ${c.type} ${c.set}`).join(', ') || '-'),
      T('기준점: ', 'reference points: ') + (P.rps().map(r => r.name + '[' + r.p.map(f3).join(',') + ']').join(', ') || '-'), T('커플링: ', 'couplings: ') + (P.couplings().map(c => `${c.name} ${c.kind === 'dist' ? 'rbe3' : 'cerig'} ${c.rp}←${c.set}`).join(', ') || '-'),
      T('시간 함수: ', 'amplitudes: ') + (P.amps().map(a => a.name + '(' + a.pts.length + T('점', ' pts') + ')').join(', ') || '-'),
      T('결과: ', 'result: ') + (R ? R.name + ' [' + R.cols.join(', ') + ']' : T('없음', 'none')) + (P.steps().length > 1 ? T(` · 단계 ${P.steps().length}개 (set list)`, ` · ${P.steps().length} steps (set list)`) : '')].join('\n') };
  });

  // 작업 폴더 → <이름>_results/ → 결과 보관함 순서로 글 파일 읽기
  async function readAny(nm) { let text = null, from = '';
    if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) { text = r.text; from = r.path; } } catch (e) { } }
    if (text == null && window.SWOut) { const e = SWOut.find(nm); if (e) { text = SWOut.text(e.name); from = T('결과 보관함 ', 'result store ') + e.name; } }
    if (text == null) throw ERR(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir)를 연결했는지, result list 로 이름 확인`, `${nm} not found — connect a work folder (workdir) or check result list`);
    return { name: nm.split(/[\\/]/).pop(), text, from }; }

  /* ── 단계(스텝) 고르기 — APDL SET ── */
  D('set', '단계', 'list | first | next | prev | last | <번호>', ['결과 단계 고르기(APDL SET) — 증분·스텝·모드마다. 고른 뒤 prnsol·get·path 가 그 단계 값', 'Pick a result step (APDL SET) — per increment/step/mode; prnsol/get/path then use it'], async o => {
    const P = A(), k = String(o.pos[0] || 'list').toLowerCase();
    if (k === 'list' || k === '목록') { const S = P.steps(); if (!S.length) throw ERR('결과가 없습니다 — analysis solve 또는 post file', 'no result — solve or post file first'); return { text: page(S.map(s => `${s.at ? '*' : ' '}${s.i}\t${s.label}`), o, T(`단계 ${S.length}개 (* = 지금)`, `${S.length} steps (* = current)`)), steps: S.length }; }
    const r = await P.setStep(/^\d+$/.test(k) ? +k : k); return { text: T(`단계 ${r.i}/${r.n}: ${r.label}`, `step ${r.i}/${r.n}: ${r.label}`), step: r.i, of: r.n };
  });

  /* ── 기준점·커플링·시간 함수 ── */
  D('rp', '기준점', '<이름> x,y,z | <이름> center <세트>', ['기준점 만들기(APDL 의 pilot 절점) — center <세트> = 세트 원 중심(원이 아니면 평균)', 'Reference point (APDL pilot node) — center <set> = circle centre of the set (else centroid)'], o => {
    const P = A(), nm = String(o.pos[0] || ''); if (!nm) throw ERR('rp <이름> x,y,z | rp <이름> center <세트>', 'rp <name> x,y,z | rp <name> center <set>');
    const r = /^(center|중심)$/i.test(o.pos[1] || '') ? P.rp(nm, null, String(o.pos[2] || '')) : P.rp(nm, xyz(o.pos[1], T('좌표', 'xyz')));
    return { text: T(`기준점 ${r.name} [${r.p.map(f3).join(', ')}]${r.d ? ' · 원 지름 ' + f3(r.d) : ''} — cerig/rbe3 로 세트와 묶고 f·d 로 하중·구속`, `reference point ${r.name} [${r.p.map(f3).join(', ')}]${r.d ? ' · circle Ø ' + f3(r.d) : ''} — tie it with cerig/rbe3, load with f/d`), xyz: r.p };
  });
  const cpl = (kind) => o => { const P = A(), rp = String(o.pos[0] || ''), set = String(o.pos[1] || ''); if (!rp || !set) throw ERR(`${kind === 'kin' ? 'cerig' : 'rbe3'} <RP> <세트> [dof:1-6] [name:]`, `${kind === 'kin' ? 'cerig' : 'rbe3'} <RP> <set> [dof:1-6] [name:]`);
    const dofs = String(o.kv.dof || o.kv.dofs || (kind === 'kin' ? '1-6' : '1-3')); if (!/^[1-6](-[1-6])?$/.test(dofs)) throw ERR('dof: 1-3 또는 1-6 꼴', 'dof: like 1-3 or 1-6');
    const nm = String(o.kv.name || `CP_${rp}_${set}`); const c = P.couple(nm, set, rp, kind, dofs);
    return { text: T(`커플링 ${c.name}: ${c.rp} ← ${set} (${kind === 'kin' ? '강체 KINEMATIC' : '분포 DISTRIBUTING'}, 자유도 ${dofs})`, `coupling ${c.name}: ${c.rp} ← ${set} (${kind === 'kin' ? 'rigid KINEMATIC' : 'distributing'}, dof ${dofs})`) }; };
  D('cerig', '강체묶음', '<RP> <세트> [dof:1-6] [name:]', ['기준점과 세트를 강체로 묶기(APDL CERIG · CalculiX *KINEMATIC)', 'Tie a set rigidly to a reference point (APDL CERIG · *KINEMATIC)'], cpl('kin'));
  D('rbe3', '분포묶음', '<RP> <세트> [dof:1-3] [name:]', ['기준점 하중을 세트에 나눠 주기(APDL RBE3 · CalculiX *DISTRIBUTING) — 세트는 굳지 않음', 'Distribute a reference-point load over a set (APDL RBE3 · *DISTRIBUTING) — set stays flexible'], cpl('dist'));
  D('amp', '시간함수', '<이름> t,v t,v … | list', ['시간 함수(APDL 표 하중 · CalculiX *AMPLITUDE) — f·d 에 amp:이름 으로 걸면 하중이 시간에 따라 바뀜. 0 으로 내리면 하중 빼기', 'Time function (APDL table load · *AMPLITUDE) — attach with amp:name on f/d; ramp to 0 to remove a load'], o => {
    const P = A(), nm = String(o.pos[0] || 'list');
    if (/^(list|목록)$/i.test(nm)) return { text: P.amps().map(a => `${a.name}: ${a.pts.map(p => p.join(',')).join(' ')}`).join('\n') || T('시간 함수 없음', 'no amplitudes') };
    const pts = o.pos.slice(1).map(s => { const q = String(s).split(',').map(Number); if (q.length !== 2 || q.some(x => !isFinite(x))) throw ERR(`점은 t,v 꼴: ${s}`, `points as t,v: ${s}`); return q; });
    if (pts.length < 2) throw ERR('점이 둘 이상 필요: amp 이름 0,0 1,1', 'need at least two points: amp name 0,0 1,1'); for (let i = 1; i < pts.length; i++) if (!(pts[i][0] > pts[i - 1][0])) throw ERR('t 는 커져야 합니다', 't must increase');
    const a = P.amp(nm, pts); return { text: T(`시간 함수 ${a.name}: ${pts.length}점 (t ${pts[0][0]}~${pts[pts.length - 1][0]}) — f·d 에 amp:${a.name}`, `amplitude ${a.name}: ${pts.length} pts — use amp:${a.name} on f/d`) };
  });

  /* ── 파일로 뱉고 다시 읽기 ── */
  const enc = s => new TextEncoder().encode(s);
  D('cdwrite', '모델쓰기', '[이름]', ['지금 해석 모델을 파일로(APDL CDWRITE): <이름>.inp(CalculiX 문법, 격자·세트·구속·하중 전부) + _nodes.csv + _elems.csv → 결과 보관함·작업 폴더 <이름>_results/. 고쳐서 cdread 로 다시 읽음', 'Write the analysis model to files (APDL CDWRITE): <name>.inp + _nodes.csv + _elems.csv → result store / work folder. Edit and cdread back'], async o => {
    const P = A(); if (!P.blocks().length) throw ERR('격자가 없습니다 — fem mesh 먼저', 'no mesh — fem mesh first'); const inp = SWFem.input();
    const base = String(o.pos[0] || inp.name.replace(/\.inp$/i, '')).replace(/\.inp$/i, '').replace(/[\\/:*?"<>|\s]+/g, '_');
    const N = ['node,x,y,z,part']; P.eachNode((id, p, b) => N.push(`${id},${p[0]},${p[1]},${p[2]},${String(b.name).replace(/,/g, ' ')}`));
    const E = ['elem,type,nodes']; P.eachElem((id, ty, ns) => E.push(`${id},${ty},"${ns.join(' ')}"`));
    const out = []; if (!window.SWOut) throw ERR('결과 보관함이 없습니다', 'no result store');
    for (const [nm, tx] of [[base + '.inp', inp.text], [base + '_nodes.csv', N.join('\n')], [base + '_elems.csv', E.join('\n')]]) { const e = await SWOut.put(nm, tx, { kind: 'model', note: 'cdwrite' }); out.push(nm + (e.path ? ' → ' + e.path : '')); }
    return { text: T(`모델을 파일로 냄 (절점 ${N.length - 1}, 요소 ${E.length - 1}):\n`, `model written (${N.length - 1} nodes, ${E.length - 1} elements):\n`) + out.join('\n') + T(`\n— result read ${base}.inp 로 글 확인, 고친 뒤 cdread ${base}.inp`, `\n— result read ${base}.inp to read it; after editing: cdread ${base}.inp`) };
  });

  D('cdread', '모델읽기', '<이름.inp>', ['.inp 를 다시 읽어 해석 모델로(APDL CDREAD) — 작업 폴더·<이름>_results/·결과 보관함 순서로 찾음', 'Read an .inp back as the analysis model (APDL CDREAD) — looks in the work folder, <name>_results/, then the result store'], async o => {
    const nm = String(o.pos[0] || ''); if (!nm) throw ERR('cdread <이름.inp>', 'cdread <name.inp>'); const want = /\.inp$/i.test(nm) ? nm : nm + '.inp'; const { text, from } = await readAny(want);
    await SWFem.importInp(want, text); const P = A(); P.nsel('all'); P.esel('all');
    return { text: T(`읽었음: ${from} · 절점 ${P.nCount()} — post status 로 확인, analysis solve 로 풀기`, `read: ${from} · ${P.nCount()} nodes — post status to check, analysis solve to run`) };
  });
})();
