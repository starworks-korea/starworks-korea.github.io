/* 정상 열전달 풀기 일꾼 (V233.153) — 해석 작업대가 만든 .inp(*HEAT TRANSFER, STEADY STATE, DC3D4·10·8·20)를
   검증된 열전달 솔버 swtherm.wasm(MOD-011, Rust)의 덱(.k)으로 바꿔 풀고 .frd(NDTEMP)로 돌려줌. 새 수식은 없음: 지배식·행렬·풀이는 모두 swtherm.
   단위: mm-t-s 그대로(k W/(m·K) = mW/(mm·K), 열량 mW, 열유속 mW/mm²). 2차 요소는 꼭짓점 절점으로 풀고 변 가운데 절점은 두 끝의 평균.
   열량(*CFLUX, 절점 세트): 세트가 덮는 겉면 넓이로 나눠 고른 열유속으로 겁니다(격자가 고르지 않아도 합계 W 가 맞음).
   모르는 카드는 조용히 넘기지 않고 멈춰 알립니다. */
'use strict';
const TY = { DC3D4: [4, 4], DC3D10: [4, 10], DC3D8: [8, 8], DC3D20: [8, 20] };
const FACE = { 4: [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]], 8: [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]] };   // CalculiX S1.. 순서
const MID = { 10: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]], 20: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]] };
const SKIP = new Set(['HEADING', 'NODE', 'ELEMENT', 'NSET', 'ELSET', 'MATERIAL', 'ELASTIC', 'DENSITY', 'EXPANSION', 'PLASTIC', 'SPECIFIC HEAT', 'CONDUCTIVITY', 'SOLID SECTION', 'STEP', 'HEAT TRANSFER', 'BOUNDARY', 'CFLUX', 'DFLUX', 'NODE FILE', 'EL FILE', 'NODE PRINT', 'EL PRINT', 'END STEP', 'INITIAL CONDITIONS']);

function parseInp(text, T) {
  const m = { nodes: new Map(), el: [], nset: new Map(), elset: new Map(), cond: new Map(), sect: [], bc: [], cf: [], df: [] };
  let card = '', kv = {}, mat = '', buf = [];
  const set = (M, n) => { let s = M.get(n); if (!s) M.set(n, s = []); return s; };
  const bad = (ko, en) => { throw new Error(T(ko, en)); };
  const ids = (M, tok) => (/^\d+$/.test(tok) ? [+tok] : M.get(tok.toUpperCase()) || bad(`세트 ${tok} 이(가) 없습니다`, `no set ${tok}`));
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.trim(); if (!s || s.startsWith('**')) continue;
    if (s[0] === '*') { const p = s.slice(1).split(',').map(x => x.trim()); card = p[0].toUpperCase(); kv = {}; p.slice(1).forEach(x => { const i = x.indexOf('='); if (i < 0) kv[x.toUpperCase()] = true; else kv[x.slice(0, i).trim().toUpperCase()] = x.slice(i + 1).trim().toUpperCase(); }); buf = [];
      if (!SKIP.has(card)) bad(`열전달(브라우저)에서 아직 못 푸는 카드: *${card}`, `heat transfer (browser): card not supported yet: *${card}`);
      if (card === 'HEAT TRANSFER' && !kv['STEADY STATE']) bad('이 길은 정상 상태만 풉니다 — 시간에 따른 온도는 therm 명령으로 푸십시오', 'steady state only here — use the therm commands for transient');
      if (card === 'ELEMENT' && !TY[kv.TYPE]) bad(`열전달(브라우저)은 고체 요소만 풉니다: ${kv.TYPE} — 두께가 있는 고체로 만들어 푸십시오`, `heat transfer (browser) needs solid elements: ${kv.TYPE}`);
      if (card === 'MATERIAL') mat = kv.NAME; if (card === 'SOLID SECTION') m.sect.push([kv.ELSET, kv.MATERIAL]); continue; }
    const f = s.split(',').map(x => x.trim()).filter(x => x !== '');
    if (card === 'NODE') m.nodes.set(+f[0], [+f[1], +f[2], +f[3] || 0]);
    else if (card === 'ELEMENT') { buf.push(...f.map(Number)); const [nc, nn] = TY[kv.TYPE]; if (buf.length >= nn + 1) { m.el.push({ id: buf[0], n: buf.slice(1, nc + 1), all: buf.slice(1, nn + 1), nn }); if (kv.ELSET) set(m.elset, kv.ELSET).push(buf[0]); buf = []; } }
    else if (card === 'NSET' || card === 'ELSET') { const M = card === 'NSET' ? m.nset : m.elset, o = set(M, kv[card]); if (kv.GENERATE) for (let i = +f[0]; i <= +f[1]; i += +f[2] || 1) o.push(i); else f.forEach(x => { for (const v of ids(M, x)) o.push(v); }); }
    else if (card === 'CONDUCTIVITY') { if (f.length > 2 || kv.TYPE && kv.TYPE !== 'ISO') bad('방향마다 다른 열전도율은 아직 못 풉니다', 'orthotropic conductivity not supported yet'); if (m.cond.has(mat)) bad('온도에 따라 바뀌는 열전도율은 아직 못 풉니다', 'temperature-dependent conductivity not supported yet'); m.cond.set(mat, +f[0]); }
    else if (card === 'BOUNDARY') { if (+f[1] === 11) m.bc.push([ids(m.nset, f[0]), +f[3] || 0]); }
    else if (card === 'CFLUX') m.cf.push([ids(m.nset, f[0]), +f[2], f[0]]);
    else if (card === 'DFLUX') { const k = /^S(\d)$/i.exec(f[1]); if (!k) bad(`아직 못 푸는 열유속: ${f[1]}`, `flux type not supported yet: ${f[1]}`); m.df.push([ids(m.elset, f[0]), +k[1] - 1, +f[2]]); }
  }
  return m;
}
const areaOf = P => { let a = 0; for (let i = 1; i + 1 < P.length; i++) { const u = [0, 1, 2].map(k => P[i][k] - P[0][k]), v = [0, 1, 2].map(k => P[i + 1][k] - P[0][k]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };

function toDeck(m, T) {
  const bad = (ko, en) => { throw new Error(T(ko, en)); };
  if (!m.el.length) bad('요소가 없습니다', 'no elements');
  if (!m.bc.length) bad('온도 고정이 없습니다 — 정상 상태는 온도를 고정한 면이 하나 이상 있어야 합니다', 'no fixed temperature — steady state needs at least one face with a temperature');
  const byId = new Map(m.el.map(e => [e.id, e])), mats = [], pid = new Map();
  m.sect.forEach(([es, mt], i) => { const k = m.cond.get(mt); if (!(k > 0)) bad(`열전도율 k 가 없습니다: ${mt}`, `no conductivity: ${mt}`); mats.push(k); (m.elset.get(es) || []).forEach(id => pid.set(id, i + 1)); });
  // 이어진 덩어리마다 온도 고정이 있는지 (없으면 답이 하나로 정해지지 않음)
  const up = new Map(), root = a => { while (up.get(a) !== a) { up.set(a, up.get(up.get(a))); a = up.get(a); } return a; };
  m.el.forEach(e => { if (!pid.has(e.id)) bad(`소재가 없는 요소: ${e.id}`, `element without material: ${e.id}`); e.n.forEach(n => { if (!up.has(n)) up.set(n, n); }); for (let i = 1; i < e.n.length; i++) { const a = root(e.n[0]), b = root(e.n[i]); if (a !== b) up.set(b, a); } });
  const fixed = new Set(); m.bc.forEach(([ns]) => ns.forEach(n => { if (up.has(n)) fixed.add(root(n)); }));
  for (const n of up.keys()) if (!fixed.has(root(n))) bad('온도 고정이 없는 덩어리가 있습니다 — 파트끼리 격자가 이어지지 않았으면 파트마다 온도를 고정하십시오', 'a body has no fixed temperature — parts are not connected by the mesh, fix a temperature on each');
  // 겉면 = 한 요소에만 있는 면
  const cnt = new Map(), key = q => q.slice().sort((a, b) => a - b).join(',');
  m.el.forEach(e => FACE[e.n.length].forEach(f => { const q = f.map(i => e.n[i]), k = key(q); cnt.set(k, cnt.has(k) ? null : q); }));
  const skin = [...cnt.values()].filter(Boolean), xyz = q => q.map(n => m.nodes.get(n));
  const L = ['*KEYWORD', '*TITLE', 'StarCAD Craft steady heat transfer (mm-t-s)', '*SW_UNITS', 'mm-t-s', '*NODE']; let qin = 0, sid = 0;
  for (const n of up.keys()) { const p = m.nodes.get(n); L.push(`${n},${p[0]},${p[1]},${p[2]}`); }
  L.push('*ELEMENT_SOLID'); m.el.forEach(e => L.push(`${e.id},${pid.get(e.id)},` + (e.n.length === 4 ? [...e.n, e.n[3], e.n[3], e.n[3], e.n[3]] : e.n).join(',')));
  mats.forEach((k, i) => L.push('*PART', 'part' + (i + 1), `${i + 1},0,0,0,0,0,0,${i + 1}`, '*MAT_THERMAL_ISOTROPIC', `${i + 1},1.0e-9`, `1.0e9,${k}`));   // 정상 상태라 ρ·c 는 답에 안 들어감
  m.bc.forEach(([ns, t]) => { const a = ns.filter(n => up.has(n)); if (!a.length) return; L.push('*SET_NODE_LIST', String(++sid)); for (let i = 0; i < a.length; i += 8) L.push(a.slice(i, i + 8).join(',')); L.push('*BOUNDARY_TEMPERATURE_SET', `${sid},0,${t}`); });
  const flux = (F, q) => { L.push('*SET_SEGMENT', String(++sid)); F.forEach(f => L.push((f.length === 3 ? [...f, f[2]] : f).join(','))); L.push('*BOUNDARY_FLUX_SET', String(sid), `0,${-q},${-q},${-q},${-q}`); };   // LS-DYNA 부호: 음수 = 들어감
  m.cf.forEach(([ns, v, nm]) => { const S = new Set(ns), F = skin.filter(q => q.every(n => S.has(n))), A = F.reduce((a, q) => a + areaOf(xyz(q)), 0), Q = v * ns.length; if (!(A > 0)) bad(`열량을 건 ${nm} 에 겉면이 없습니다 — 면을 고르십시오`, `heat on ${nm}: no surface faces — pick a face`); qin += Q; flux(F, Q / A); });
  const g = new Map(); m.df.forEach(([es, k, q]) => es.forEach(id => { const e = byId.get(id); if (!e) return; const f = FACE[e.n.length][k].map(i => e.n[i]); qin += q * areaOf(xyz(f)); if (!g.has(q)) g.set(q, []); g.get(q).push(f); })); g.forEach((F, q) => flux(F, q));
  L.push('*CONTROL_THERMAL_SOLVER', '0,0,0', '0,0,0.0,1e-12', '*END');
  return { deck: L.join('\n') + '\n', eq: up.size, qin };
}
function toFrd(m, field) {
  const L = field.split('\n').filter(Boolean), c = L[0].split(',').indexOf('T'), t = new Map(); L.slice(1).forEach(l => { const f = l.split(','); t.set(+f[0], +f[c]); });
  m.el.forEach(e => { const M = MID[e.nn]; if (M) M.forEach(([a, b], i) => t.set(e.all[e.n.length + i], (t.get(e.n[a]) + t.get(e.n[b])) / 2)); });
  const E = v => { let s = (+v).toExponential(5).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2'); return s.padStart(12); }, I = n => String(n).padStart(10);
  const N = [...t.keys()].sort((a, b) => a - b), o = ['    1C', '    1UPGM               swtherm', `    2C${String(N.length).padStart(30)}${'1'.padStart(38)}`]; let lo = Infinity, hi = -Infinity;
  N.forEach(n => { const p = m.nodes.get(n); o.push(' -1' + I(n) + p.map(E).join('')); });
  o.push(' -3', `  100CL  101${E(1)}${String(N.length).padStart(12)}${''.padStart(20)} 0${'1'.padStart(5)}${''.padStart(10)} 1`, ' -4  NDTEMP      1    1', ' -5  T           1    1    0    0');
  N.forEach(n => { const v = t.get(n); if (!isFinite(v)) throw new Error('T NaN @ ' + n); if (v < lo) lo = v; if (v > hi) hi = v; o.push(' -1' + I(n) + E(v)); }); o.push(' -3', ' 9999');
  return { frd: o.join('\n') + '\n', lo, hi };
}
onmessage = async e => {
  const { wasm, text, ko } = e.data, T = (a, b) => (ko ? a : b);
  try {
    const t0 = Date.now(), m = parseInp(text, T), D = toDeck(m, T);
    const r = await fetch(wasm); if (!r.ok) throw new Error(T('swtherm.wasm 을 받지 못했습니다', 'cannot fetch swtherm.wasm'));
    const X = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports, b = new TextEncoder().encode(D.deck), p = X.st_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.st_run(p, b.length); X.st_free(p, b.length);
    const rep = new TextDecoder().decode(new Uint8Array(X.memory.buffer, X.st_out_ptr(), X.st_out_len()).slice()), er = /^# error\s*(.*)$/m.exec(rep); if (er) throw new Error(er[1]);
    const i = rep.indexOf('[field]\n'); if (i < 0) throw new Error(T('swtherm 결과에 온도가 없습니다', 'no temperature field from swtherm'));
    const F = toFrd(m, rep.slice(i + 8)), it = /cg_max\s+(\d+)/.exec(rep), rs = /cg_res\s+(\S+)/.exec(rep);
    postMessage({ frd: F.frd, json: JSON.stringify({ solver: 'swtherm', eq: D.eq, iter: it ? +it[1] : 0, res: rs ? +rs[1] : null, tmin: F.lo, tmax: F.hi, qin_W: D.qin / 1000, warn: m.el.some(x => x.nn > 8) ? [T('2차 격자라 꼭짓점 절점(1차)으로 풂', '2nd-order mesh solved on corner nodes (1st order)')] : [] }), ms: Date.now() - t0, mem: X.memory.buffer.byteLength, deck: D.deck });
  } catch (x) { postMessage({ err: String((x && x.message) || x) }); }
};
