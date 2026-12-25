/* 165번 해석 결과 보기 명령 (대표님 12/25 "값이 기준 이상인 곳만 보기, 선 따라 보기, 입자, 대칭·축대칭·패턴 펼치기 —
   뷰어 보는 방법도 명령으로". Fluent TUI·CFD-Post·APDL·ParaView 조사 → docs/plans/165)
   - 계산은 Rust swpost.wasm(ext/common/, 소스 wasm-tools/swpost): 요소 안 보간·문턱·등치면·부피 적분.
   - 자료는 SWFem.apdl(절점·요소·결과 행)에서 읽음 → 구조·진동·유동·전자기장 결과가 같은 그릇이면 모두 동작.
   - 명령: fields thresh iso slice vint sint expand seed stream ptrack postsave postread postout (APDL 명령 nsel·prnsol·get·path·post 와 겹치지 않음)
   - 창구: window.SWPost.sample(points, cols) → path 가 요소 안 보간으로 값을 얻음(약속: APDL 스레드 12/25)
           SWPost.xforms() · SWPost.drawList() → fem.js 가 펼친 사본·겹쳐 그림을 그림
   규칙(46번): eval·동적 import 없음. 화면 창은 열지 않음 — 값은 늘 글로. */
(function () {
  'use strict';
  if (!window.SW || !SW.defCommand) return;
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);
  const ERR = (ko, en) => new Error(T(ko, en));
  const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
  const g6 = v => (v == null || !isFinite(v) ? '-' : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? (+v).toExponential(4) : String(+(+v).toPrecision(6)));
  const f3 = v => (+v).toFixed(3);
  const num = (v, what) => { const x = Number(String(v).replace(/mm$|°$|deg$/i, '')); if (!isFinite(x)) throw ERR(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`); return x; };
  const xyz = (v, what) => { const f = String(v || '').split(',').map(Number); if (f.length !== 3 || f.some(x => !isFinite(x))) throw ERR(`${what}: x,y,z 꼴 (예 0,0,10)`, `${what}: write x,y,z (e.g. 0,0,10)`); return f; };
  const A = () => { if (!window.SWFem || !SWFem.apdl) throw ERR('해석(FEM)이 아직 준비되지 않았습니다', 'analysis (FEM) not ready yet'); return SWFem.apdl; };
  const NONE = 0xFFFFFFFF;

  /* ── Rust wasm ── */
  let W = null, WSIG = '';
  async function wasm() { if (W) return W; const r = await fetch(new URL('ext/common/swpost.wasm' + VERQ, location.href).href); if (!r.ok) throw ERR('swpost.wasm 을 못 읽었습니다', 'cannot load swpost.wasm'); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  const put = (arr) => { const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); const p = W.pp_alloc(b.byteLength); new Uint8Array(W.memory.buffer, p, b.byteLength).set(b); return [p, b.byteLength]; };
  const f64 = (p, n) => new Float64Array(W.memory.buffer, p, n).slice();
  const stats = () => f64(W.pp_stats(), 16);

  /* ── 격자를 단체로 (꼭짓점만, 1차 보간) ── */
  const HEX6 = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]], WEDGE3 = [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
  function split(ty) { const t = String(ty || '').toUpperCase();
    if (/^C3D(4|10)/.test(t)) return { s: [[0, 1, 2, 3]], k: 'solid' };
    if (/^C3D(8|20|27)/.test(t)) return { s: HEX6, k: 'solid' };
    if (/^C3D(6|15)/.test(t)) return { s: WEDGE3, k: 'solid' };
    const m = /^(S|M3D|STRI|CPS|CPE|CPEG|CAX|CGAX|DC2D|DCAX|DS)(\d+)/.exec(t); if (!m) return null; const n = +m[2], k = /^(CAX|CGAX|DCAX)/.test(m[1]) ? 'axi' : /^(CPS|CPE|CPEG|DC2D)/.test(m[1]) ? 'plane' : 'shell';
    if (n === 3 || n === 6) return { s: [[0, 1, 2]], k }; if (n === 4 || n === 8 || n === 9) return { s: [[0, 1, 2], [0, 2, 3]], k }; return null; }
  let PM = null;
  function msig() { const P = A(), B = P.blocks(); return B.map(b => `${b.comp}:${b.imp ? 'imp' : b.nn + '/' + b.ne}:${b.M && b.M.edited ? 'e' : ''}`).join('|') + '#' + P.nCount(); }
  async function mesh() { await wasm(); const P = A(), sg = msig(); if (!P.blocks().length) throw ERR('격자가 없습니다 — fem mesh 또는 cdread 먼저', 'no mesh — fem mesh or cdread first');
    if (PM && PM.sig === sg && WSIG === sg) return PM;
    const ids = [], X = [], idx = new Map(); P.eachNode((id, p) => { idx.set(id, ids.length); ids.push(id); X.push(p[0], p[1], p[2]); });
    const S = [], OW = [], WT = [], kinds = new Set(); let skip = 0;
    P.eachElem((id, ty, ns, b) => { const sp = split(ty); if (!sp) { skip++; return; } kinds.add(sp.k); const t = sp.k === 'shell' ? (+(b.p && b.p.t) || 1) : 1;
      for (const s of sp.s) { const q = s.map(k => idx.get(ns[k])); if (q.some(x => x == null)) continue; S.push(q[0], q[1], q[2], q.length > 3 ? q[3] : NONE); OW.push(id); WT.push(t); } });
    if (!OW.length) throw ERR('보기용으로 쓸 요소가 없습니다(보·스프링만?)', 'no solid/shell/2D elements to post-process');
    const [px, nx] = put(Float64Array.from(X)), [ps, nss] = put(Uint32Array.from(S)), [po, no] = put(Uint32Array.from(OW)), [pw, nw] = put(Float64Array.from(WT));
    W.pp_mesh(px, ids.length, ps, OW.length, po, pw); W.pp_free(px, nx); W.pp_free(ps, nss); W.pp_free(po, no); W.pp_free(pw, nw); WSIG = sg;
    const lo = [1e300, 1e300, 1e300], hi = [-1e300, -1e300, -1e300]; for (let i = 0; i < ids.length; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], X[i * 3 + k]); hi[k] = Math.max(hi[k], X[i * 3 + k]); }
    PM = { sig: sg, ids, idx, X: Float64Array.from(X), S: Uint32Array.from(S), ns: OW.length, kinds, skip, lo, hi, diag: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1 };
    return PM; }

  /* ── 결과 값 → 절점 배열 ── */
  const ALIAS = { s: 'mises', seqv: 'mises', s_eqv: 'mises', von: 'mises', u: 'usum', u_sum: 'usum', umag: 'usum', '|u|': 'usum' };
  function cols() { const R = A().res(); if (!R) return []; return R.cols.concat(R.cols.includes('ux') && !R.cols.includes('usum') ? ['usum'] : []); }
  function resolve(name, allowXYZ) { const k = String(name || '').toLowerCase(); if (allowXYZ && /^[xyzr]$/.test(k)) return k; const have = cols();
    if (!have.length && !(allowXYZ && /^[xyzr]$/.test(k))) throw ERR('결과가 없습니다 — analysis solve 먼저', 'no result — analysis solve first');
    const c = have.find(h => h.toLowerCase() === (ALIAS[k] || k)) || have.find(h => h.toLowerCase() === k);
    if (!c) throw ERR(`결과에 ${name} 이(가) 없습니다 — 있는 값: ${have.join(', ')} (fields 로 확인)`, `no ${name} in the result — available: ${have.join(', ')} (see fields)`); return c; }
  function field(c) { const M = PM, P = A(), v = new Float64Array(M.ids.length);
    if (/^[xyzr]$/.test(c)) { for (let i = 0; i < v.length; i++) v[i] = c === 'r' ? Math.hypot(M.X[i * 3], M.X[i * 3 + 1]) : M.X[i * 3 + 'xyz'.indexOf(c)]; return v; }
    for (let i = 0; i < v.length; i++) { const r = P.resRow(M.ids[i]); const x = r ? r[c] : null; v[i] = x == null || !isFinite(x) ? NaN : x; } return v; }
  const range = v => { let lo = Infinity, hi = -Infinity; for (const x of v) if (isFinite(x)) { if (x < lo) lo = x; if (x > hi) hi = x; } return [lo, hi]; };

  /* ── 만든 보기(이름으로 다시 부름) ── */
  const OBJ = new Map(); let VER = 0, LAST_T = null; const HIST = [];
  const nextName = p => { let i = 1; while (OBJ.has(p + i)) i++; return p + i; };
  const redraw = () => { VER++; try { A().redraw && A().redraw(); } catch (e) { } };
  const rb = (t) => { const a = A(); return a.rainbow ? a.rainbow(t) : [t, 0.4, 1 - t]; };
  function colorize(vals, lo, hi) { const c = new Float32Array(vals.length * 3); for (let i = 0; i < vals.length; i++) { const q = isFinite(vals[i]) ? rb((vals[i] - lo) / ((hi - lo) || 1)) : [0.6, 0.62, 0.65]; c[i * 3] = q[0]; c[i * 3 + 1] = q[1]; c[i * 3 + 2] = q[2]; } return c; }
  // 축대칭 축 번호(Rust): 1 = Y 축(r=|x|), 2 = X 축, 3 = Z 축
  const AXN = { y: 1, x: 2, z: 3 };

  /* ── 펼치기 (보기 전용) ── */
  let EXP = [];   // [{kind:'mirror', ax:'x'|'y'|'z' (법선), at} | {kind:'cyclic', ax, n, c} | {kind:'axis', ax, deg, n}]
  const I4 = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const mirM = (k, at) => { const m = I4(); m[k * 5] = -1; m[12 + k] = 2 * at; return m; };
  const rotM = (k, ang, c) => { const cs = Math.cos(ang), sn = Math.sin(ang), m = I4(), a = (k + 1) % 3, b = (k + 2) % 3; m[a * 4 + a] = cs; m[a * 4 + b] = sn; m[b * 4 + a] = -sn; m[b * 4 + b] = cs;
    c = c || [0, 0, 0]; const t = I4(), ti = I4(); for (let i = 0; i < 3; i++) { t[12 + i] = c[i]; ti[12 + i] = -c[i]; } return mul(t, mul(m, ti)); };
  function xforms() { if (!EXP.length) return null; let L = [I4()];
    for (const e of EXP) { if (e.kind === 'mirror') L = L.concat(L.map(m => mul(mirM(e.k, e.at), m)));
      else if (e.kind === 'cyclic') { const o = []; for (let i = 0; i < e.n; i++) L.forEach(m => o.push(mul(rotM(e.k, 2 * Math.PI * i / e.n, e.c), m))); L = o; }
      else if (e.kind === 'axis' && e.deg < 360 - 1e-9) L = L.concat(L.map(m => mul(rotM(e.k, e.deg * Math.PI / 180), m))); }
    return L; }
  const factor = () => EXP.reduce((f, e) => f * (e.kind === 'mirror' ? 2 : e.kind === 'cyclic' ? e.n : 1), 1);
  const axisExp = () => EXP.find(e => e.kind === 'axis');
  const expText = () => EXP.length ? EXP.map(e => e.kind === 'mirror' ? T(`대칭 ${'xyz'[e.k]}=${g6(e.at)} 면`, `mirror ${'xyz'[e.k]}=${g6(e.at)}`) : e.kind === 'cyclic' ? T(`주기 ${'xyz'[e.k]} 축 ${e.n}개`, `cyclic ${'xyz'[e.k]} ×${e.n}`) : T(`축대칭 ${'xyz'[e.k]} 축 ${g6(e.deg)}°`, `axisymmetric about ${'xyz'[e.k]} ${g6(e.deg)}°`)).join(' → ') : T('없음', 'none');
  // 축대칭: 2D 바깥 경계 선을 돌려 겉면 (ParaView RotationalExtrusion)
  function sweepGeo(e) { const M = PM; if (!M) return null; const cnt = new Map(), S = M.S;
    for (let i = 0; i < M.ns; i++) { if (S[i * 4 + 3] !== NONE) continue; for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = S[i * 4 + a], q = S[i * 4 + b], key = p < q ? p * 4194304 + q : q * 4194304 + p; cnt.set(key, (cnt.get(key) || 0) + 1); } }
    const edges = []; cnt.forEach((c, key) => { if (c === 1) edges.push([Math.floor(key / 4194304), key % 4194304]); }); if (!edges.length) return null;
    const R = A().res(), col = R ? (A().resCol ? A().resCol() : null) : null; let vals = null, lo = 0, hi = 1;
    if (col) { try { vals = field(resolve(col)); [lo, hi] = A().range ? A().range() : range(vals); } catch (er) { vals = null; } }
    const n = e.n, ang = e.deg * Math.PI / 180, k = e.k, pos = [], cl = [];
    const rot = (i, t) => { const p = [M.X[i * 3], M.X[i * 3 + 1], M.X[i * 3 + 2]], m = rotM(k, t); return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; };
    const cOf = i => vals && isFinite(vals[i]) ? rb((vals[i] - lo) / ((hi - lo) || 1)) : [0.62, 0.66, 0.72];
    for (const [a, b] of edges) for (let s = 0; s < n; s++) { const t0 = ang * s / n, t1 = ang * (s + 1) / n, A0 = rot(a, t0), B0 = rot(b, t0), A1 = rot(a, t1), B1 = rot(b, t1), ca = cOf(a), cb = cOf(b);
      pos.push(...A0, ...B0, ...B1, ...A0, ...B1, ...A1); cl.push(...ca, ...cb, ...cb, ...ca, ...cb, ...ca); }
    return { key: 'sweep', ver: VER, mode: 'tri', pos: new Float32Array(pos), col: new Float32Array(cl), edges: edges.length }; }
  let SWEEP = null;

  function drawList() { const items = [];
    OBJ.forEach(o => { if (o.hidden || !o.geo) return; items.push(o.geo); if (o.geo2) items.push(o.geo2); });
    if (SWEEP) items.push(SWEEP);
    return { fade: [...OBJ.values()].some(o => !o.hidden && (o.kind === 'thresh' || o.kind === 'stream' || o.kind === 'ptrack')), items, ver: VER }; }

  /* ── 공통: 명령 기록 (postsave) ── */
  const lineOf = (verb, o) => [verb, ...o.pos.map(x => /\s/.test(x) ? `"${x}"` : x), ...Object.entries(o.kv).map(([k, v]) => `${k}:${v}`)].join(' ');
  const rec = (verb, o) => { const l = lineOf(verb, o); const i = HIST.findIndex(h => h.split(' ')[0] === verb && h === l); if (i < 0) HIST.push(l); };
  const H = {};   // 자기 명령(postread 가 줄을 다시 돌릴 때 SW.run 을 거치지 않음 — 글 명령 안에서 SW.run 을 부르면 줄 서기로 멈춤)
  const D = (name, ko, usage, desc, fn) => { const run = async o => { const r = await fn(o); if (r && !r.norec) { if (r.name && o.kv.name == null) o.kv.name = r.name; rec(name, o); } return r; }; H[name] = run; SW.defCommand(name, ko, usage, desc, run, { read: true }); };
  // aicmd.js 의 글 해석과 같은 규칙 (key=value · key:value)
  const parseLine = line => { const toks = line.trim().match(/"[^"]*"|\S+/g) || [], verb = (toks.shift() || '').toLowerCase(), pos = [], kv = {};
    toks.forEach(t => { t = t.replace(/^"|"$/g, ''); const m = /^([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)(?:=|:(?![\\/]))(.*)$/.exec(t); if (m) kv[m[1].toLowerCase()] = m[2]; else pos.push(t); }); return { verb, pos, kv }; };

  /* ── fields ── */
  D('fields', '결과값', '', ['지금 결과에 있는 값 이름·범위와 보기용 격자(단체 수) — thresh·iso·vint 에 쓸 이름 확인', 'Result value names and ranges, and the post mesh (simplex count) — names for thresh/iso/vint'], async () => {
    const M = await mesh(), C = cols(), R = A().res();
    const rows = C.map(c => { const v = field(c), [lo, hi] = range(v); return `${c}\t${g6(lo)}\t${g6(hi)}`; });
    return { norec: true, text: `${T('결과', 'result')}: ${R ? R.name : T('없음', 'none')}\n${T('값', 'value')}\tmin\tmax\n${rows.join('\n') || T('(결과 없음 — 좌표 x y z r 은 늘 씀)', '(no result — x y z r always available)')}\n${T('보기 격자', 'post mesh')}: ${T('절점', 'nodes')} ${M.ids.length} · ${T('단체', 'simplices')} ${M.ns} (${[...M.kinds].join(', ')})${M.skip ? T(` · 빠진 요소 ${M.skip}(보·스프링)`, ` · skipped ${M.skip} (beams/springs)`) : ''} · ${T('펼침', 'expand')} ${expText()}` };
  });

  /* ── thresh: 값 범위 안만 (Fluent iso-clip, ParaView Threshold) ── */
  function parseRange(pos) { const s = pos.join(' ').replace(/\s+/g, ' ').trim(); let m;
    if ((m = /^([A-Za-z_|][\w|]*)\s*(>=|>|<=|<|=)\s*(-?[\d.eE+-]+)$/.exec(s))) { const v = +m[3]; return { f: m[1], lo: m[2][0] === '>' ? v : m[2] === '=' ? v : -Infinity, hi: m[2][0] === '<' ? v : m[2] === '=' ? v : Infinity, how: `${m[2]} ${g6(v)}` }; }
    if ((m = /^(-?[\d.eE+-]+)\s*(<=|<)\s*([A-Za-z_|][\w|]*)\s*(<=|<)\s*(-?[\d.eE+-]+)$/.exec(s))) return { f: m[3], lo: +m[1], hi: +m[5], how: `${g6(+m[1])}~${g6(+m[5])}` };
    if ((m = /^([A-Za-z_|][\w|]*)\s+(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)$/.exec(s))) return { f: m[1], lo: Math.min(+m[2], +m[3]), hi: Math.max(+m[2], +m[3]), how: `${g6(Math.min(+m[2], +m[3]))}~${g6(Math.max(+m[2], +m[3]))}` };
    return null; }
  const volUnit = () => (PM && [...PM.kinds].every(k => k === 'plane' || k === 'axi') ? 'mm²' : 'mm³');
  function vtext(st, fac, rho, c, axis) { const [vol, int, mn, mx, n, cx, cy, cz, ax, ay, az] = st; const V = vol * fac, avg = vol > 0 ? int / vol : NaN, u = axis ? 'mm³' : volUnit();
    return { V, avg, line: T(`부피 ${g6(V)} ${u}${fac !== 1 ? ` (×${fac} 펼침)` : ''}${axis ? ' (2πr)' : ''} · 부피 평균 ${g6(avg)} · 최소 ${g6(mn)} · 최대 ${g6(mx)} @ [${[ax, ay, az].map(f3).join(', ')}] · 무게중심 [${[cx, cy, cz].map(f3).join(', ')}]${rho ? ` · 질량 ${g6(V * rho)} (ρ ${g6(rho)})` : ''}`,
      `volume ${g6(V)} ${u}${fac !== 1 ? ` (×${fac} expanded)` : ''}${axis ? ' (2πr)' : ''} · volume avg ${g6(avg)} · min ${g6(mn)} · max ${g6(mx)} @ [${[ax, ay, az].map(f3).join(', ')}] · centroid [${[cx, cy, cz].map(f3).join(', ')}]${rho ? ` · mass ${g6(V * rho)} (rho ${g6(rho)})` : ''}`) }; }
  D('thresh', '문턱', '<값> >= v | <값> <= v | lo<=<값><=hi | <값> lo hi  [name:t1] [rho:] [full]  | off [이름] | list', ['값이 범위 안인 요소만 남겨 보기(Fluent iso-clip·ParaView Threshold) — 요소 수·부피·질량·최대 위치를 글로. 예 thresh VOF >= 0.5 rho:1e-6 · thresh mises > 235', 'Keep only elements whose value is in range (Fluent iso-clip / ParaView Threshold) — count, volume, mass, max location as text. e.g. thresh mises > 235'], async o => {
    const a0 = String(o.pos[0] || '').toLowerCase();
    if (a0 === 'list' || a0 === '목록') return { norec: true, text: [...OBJ.values()].map(x => `${x.name}\t${x.kind}\t${x.desc}${x.hidden ? T(' (숨김)', ' (hidden)') : ''}`).join('\n') || T('만든 보기 없음', 'no post objects') };
    if (a0 === 'off' || a0 === '끄기') { const nm = o.pos[1]; let n = 0; [...OBJ.values()].forEach(x => { if ((nm ? x.name.toLowerCase() === nm.toLowerCase() : x.kind === 'thresh')) { OBJ.delete(x.name); n++; } }); if (!nm || (LAST_T && !OBJ.has(LAST_T))) { LAST_T = null; if (W) W.pp_clear_keep(); } redraw(); return { norec: true, text: T(`보기 ${n}개 지움`, `${n} removed`) }; }
    const M = await mesh(), R = parseRange(o.pos.filter(x => !/^(full|전체)$/i.test(x))); if (!R) throw ERR('thresh <값> >= 0.5 | <값> lo hi (예 thresh VOF >= 0.5, thresh mises 200 400)', 'thresh <value> >= 0.5 | <value> lo hi');
    const full = o.kv.full != null || o.pos.some(x => /^(full|전체)$/i.test(x)), fac = full ? factor() : 1, rho = o.kv.rho != null ? num(o.kv.rho, 'rho') : null, ax = full && axisExp() ? AXN['xyz'[axisExp().k]] : 0;
    const c = resolve(R.f, true), v = field(c), [p, n] = put(v);
    const keep = W.pp_thresh(p, R.lo, R.hi, ax); W.pp_free(p, n); const st = stats(); const tri = new Uint32Array(W.memory.buffer, W.pp_outu_ptr(), W.pp_outu_len()).slice(); const ne = W.pp_keep_owners();
    const nm = o.kv.name || nextName('t'); const [lo, hi] = range(v); const pos = new Float32Array(tri.length * 3), cv = new Float64Array(tri.length);
    for (let i = 0; i < tri.length; i++) { const q = tri[i]; pos[i * 3] = M.X[q * 3]; pos[i * 3 + 1] = M.X[q * 3 + 1]; pos[i * 3 + 2] = M.X[q * 3 + 2]; cv[i] = v[q]; }
    const tot = (() => { const [pa, na] = put(v); const s = f64(W.pp_vint(pa, 0, ax), 16); W.pp_free(pa, na); return s[0]; })();
    const vt = vtext(st, fac, rho, c, ax);
    const RET_NAME = nm; OBJ.set(nm, { name: nm, kind: 'thresh', desc: `${c} ${R.how}`, field: c, lo: R.lo, hi: R.hi, geo: { key: nm, ver: ++VER, mode: 'tri', pos, col: colorize(cv, lo, hi) }, stats: st, elems: ne });
    LAST_T = nm; redraw();
    return { text: T(`${nm}: ${c} ${R.how} → 요소 ${ne}개 (단체 ${keep}/${M.ns}, 부피 ${g6(100 * st[0] / (tot || 1))} %) · `, `${nm}: ${c} ${R.how} → ${ne} elements (${keep}/${M.ns} simplices, ${g6(100 * st[0] / (tot || 1))} % of volume) · `) + vt.line + T(` — vint <값> in:${nm} 로 이 안의 다른 값, postout ${nm} 로 요소 목록`, ` — vint <value> in:${nm} for other values inside, postout ${nm} for the element list`), count: ne, volume: vt.V, name: RET_NAME };
  });

  /* ── vint: 부피 값 (Fluent volume-integrals) ── */
  D('vint', '부피값', '<값> [in:t1] [rho:] [full]', ['부피 적분·부피 평균·최소·최대·질량(Fluent volume-integrals). in:<thresh 이름> = 그 안만, full = 펼침 배수(대칭 ×2, 주기 ×n, 축대칭 2πr) 반영', 'Volume integral, volume average, min, max, mass (Fluent volume-integrals). in:<thresh> restricts, full applies the expand factor'], async o => {
    const M = await mesh(), c = resolve(o.pos[0] || (cols()[0] || 'x'), true), v = field(c); let use = 0;
    if (o.kv.in) { const t = OBJ.get(o.kv.in); if (!t || t.kind !== 'thresh') throw ERR(`thresh 이름이 아닙니다: ${o.kv.in} — thresh list`, `not a thresh object: ${o.kv.in}`);
      if (LAST_T !== t.name) { const [p, n] = put(field(t.field)); W.pp_thresh(p, t.lo, t.hi, 0); W.pp_free(p, n); LAST_T = t.name; } use = 1; }
    const full = o.kv.full != null || o.pos.some(x => /^(full|전체)$/i.test(x)), ae = axisExp(), ax = full && ae ? AXN['xyz'[ae.k]] : 0;
    const [p, n] = put(v), st = f64(W.pp_vint(p, use, ax), 16); W.pp_free(p, n); const rho = o.kv.rho != null ? num(o.kv.rho, 'rho') : null, vt = vtext(st, full ? factor() : 1, rho, c, ax);
    return { text: `${c}${use ? ' in ' + o.kv.in : ''}: ${vt.line} · ∫${c} dV ${g6(st[1] * (full ? factor() : 1))}`, value: vt.avg, volume: vt.V, integral: st[1] * (full ? factor() : 1) };
  });

  /* ── iso / slice: 면 만들기 (Fluent iso-surface·plane-surface) ── */
  async function surf(name, kind, defn, levelField, level, colorName) {
    const M = await mesh(); const cc = colorName ? resolve(colorName, true) : (kind === 'iso' ? defn.field : (cols().length ? resolve(A().resCol ? A().resCol() || cols()[0] : cols()[0]) : 'x'));
    const v = levelField, v2 = field(cc), [p1, n1] = put(v), [p2, n2] = put(v2); W.pp_iso(p1, level, p2, 0); W.pp_free(p1, n1); W.pp_free(p2, n2); const st = stats();
    const tri = f64(W.pp_outf_ptr(), W.pp_outf_len()), seg = f64(W.pp_outf2_ptr(), W.pp_outf2_len()); const [lo, hi] = range(v2);
    const mk = (src, per, mode) => { const nv = src.length / 4, pos = new Float32Array(nv * 3), q = new Float64Array(nv); for (let i = 0; i < nv; i++) { pos[i * 3] = src[i * 4]; pos[i * 3 + 1] = src[i * 4 + 1]; pos[i * 3 + 2] = src[i * 4 + 2]; q[i] = src[i * 4 + 3]; } return { key: name + mode, ver: ++VER, mode, pos, col: colorize(q, lo, hi) }; };
    const o = { name, kind, desc: defn.desc, ...defn, color: cc, geo: tri.length ? mk(tri, 12, 'tri') : null, geo2: seg.length ? mk(seg, 8, 'line') : null, stats: st, raw: { tri, seg } };
    OBJ.set(name, o); redraw(); return o; }
  const surfText = o => { const s = o.stats, fac = factor(); return s[0] > 0 ? T(`넓이 ${g6(s[0])} mm² · ${o.color} 넓이 평균 ${g6(s[1] / s[0])} · 최소 ${g6(s[2])} · 최대 ${g6(s[3])} · 삼각형 ${s[6]}${fac !== 1 ? ` (펼친 전체는 ×${fac})` : ''}`, `area ${g6(s[0])} mm² · ${o.color} area avg ${g6(s[1] / s[0])} · min ${g6(s[2])} · max ${g6(s[3])} · ${s[6]} triangles${fac !== 1 ? ` (×${fac} when expanded)` : ''}`)
    : s[4] > 0 ? T(`등치선 길이 ${g6(s[4])} mm · ${o.color} 길이 평균 ${g6(s[5] / s[4])} · 최소 ${g6(s[2])} · 최대 ${g6(s[3])} (쉘·2D)`, `line length ${g6(s[4])} mm · ${o.color} length avg ${g6(s[5] / s[4])} · min ${g6(s[2])} · max ${g6(s[3])} (shell/2D)`) : T('모델을 지나지 않습니다(값 범위·위치 확인 — fields)', 'does not cross the model (check value range / position — fields)'); };
  D('iso', '등치면', '<값> v1[,v2,…] [color:<값>] [name:i1]', ['등치면(Fluent iso-surface·ParaView Contour) — 쉘·2D 는 등치선. 넓이·평균을 글로. 예 iso VOF 0.5 · iso T 80,100,120', 'Iso-surface (Fluent iso-surface / ParaView Contour) — iso-lines on shells/2D. Area and averages as text. e.g. iso mises 100,200'], async o => {
    await mesh(); const c = resolve(o.pos[0], true), lv = String(o.pos[1] == null ? '' : o.pos[1]).split(',').filter(x => x !== '').map(x => num(x, T('값', 'level'))); if (!lv.length) throw ERR('iso <값> v1[,v2…] (예 iso mises 200)', 'iso <value> v1[,v2…]');
    const v = field(c), out = [], base = o.kv.name || nextName('i');
    for (let i = 0; i < lv.length; i++) { const nm = lv.length > 1 ? `${base}_${i + 1}` : base; const s = await surf(nm, 'iso', { field: c, level: lv[i], desc: `${c} = ${g6(lv[i])}` }, v, lv[i], o.kv.color); out.push(`${nm}: ${c} = ${g6(lv[i])} → ${surfText(s)}`); }
    return { text: out.join('\n') + T(' — sint <이름> <값> 으로 이 면 위 다른 값', ' — sint <name> <value> for other values on it'), name: base };
  });
  function planeOf(o) { const ax = ['x', 'y', 'z'].find(k => o.kv[k] != null); if (ax) { const n = [0, 0, 0]; n['xyz'.indexOf(ax)] = 1; const p = [0, 0, 0]; p['xyz'.indexOf(ax)] = num(o.kv[ax], ax); return { p, n, desc: `${ax}=${g6(p['xyz'.indexOf(ax)])}` }; }
    const ip = o.pos.findIndex(x => /^(p|점)$/i.test(x)), inn = o.pos.findIndex(x => /^(n|법선)$/i.test(x)); const pp = o.kv.p || (ip >= 0 ? o.pos[ip + 1] : null), nn = o.kv.n || (inn >= 0 ? o.pos[inn + 1] : null);
    if (!pp || !nn) throw ERR('slice x=10 | y= | z= | p x,y,z n nx,ny,nz', 'slice x=10 | y= | z= | p x,y,z n nx,ny,nz'); const p = xyz(pp, 'p'), n = xyz(nn, 'n'), L = Math.hypot(...n) || 1; return { p, n: n.map(x => x / L), desc: `p [${p.map(g6)}] n [${n.map(x => g6(x / L))}]` }; }
  D('slice', '단면', 'x=v | y=v | z=v | p x,y,z n nx,ny,nz  [color:<값>] [name:s1]', ['단면(Fluent plane-surface·ParaView Slice) — 넓이·평균·최소·최대, 속도(ux uy uz)가 있으면 통과 유량을 글로. 예 slice x=500 color:mises', 'Cut plane (Fluent plane-surface / ParaView Slice) — area, avg, min, max; flow rate through it when ux uy uz exist. e.g. slice x=500 color:mises'], async o => {
    const M = await mesh(), pl = planeOf(o), d = new Float64Array(M.ids.length); for (let i = 0; i < d.length; i++) d[i] = (M.X[i * 3] - pl.p[0]) * pl.n[0] + (M.X[i * 3 + 1] - pl.p[1]) * pl.n[1] + (M.X[i * 3 + 2] - pl.p[2]) * pl.n[2];
    const nm = o.kv.name || nextName('s'), s = await surf(nm, 'slice', { plane: pl, desc: pl.desc }, d, 0, o.kv.color); let flow = '';
    const C = cols(); if (['ux', 'uy', 'uz'].every(k => C.includes(k)) && s.stats[0] > 0) { const un = new Float64Array(M.ids.length), F = ['ux', 'uy', 'uz'].map(field); for (let i = 0; i < un.length; i++) un[i] = F[0][i] * pl.n[0] + F[1][i] * pl.n[1] + F[2][i] * pl.n[2];
      const [p1, n1] = put(d), [p2, n2] = put(un); W.pp_iso(p1, 0, p2, 0); W.pp_free(p1, n1); W.pp_free(p2, n2); const q = stats(); s.flux = q[1]; flow = T(` · 법선 성분 u·n 적분 ${g6(q[1])} (유동이면 체적 유량 mm³/s)`, ` · ∫u·n dA ${g6(q[1])} (volume flow for flow results)`); }
    return { text: `${nm}: ${pl.desc} → ${surfText(s)}${flow}`, name: nm };
  });
  D('sint', '면값', '<면 이름> [값]', ['만든 면(iso·slice) 위 값: 넓이·넓이 평균·최소·최대·적분(Fluent surface-integrals). 값을 주면 그 값으로 다시 색칠', 'Values on a surface made by iso/slice: area, area average, min, max, integral (Fluent surface-integrals)'], async o => {
    const s = OBJ.get(o.pos[0] || ''); if (!s || (s.kind !== 'iso' && s.kind !== 'slice')) throw ERR(`면 이름: ${[...OBJ.values()].filter(x => x.kind !== 'thresh').map(x => x.name).join(', ') || '없음 — iso·slice 먼저'}`, 'surface name (from iso/slice)');
    const M = await mesh(); let lvF, lvl; if (s.kind === 'iso') { lvF = field(s.field); lvl = s.level; } else { lvF = new Float64Array(M.ids.length); const pl = s.plane; for (let i = 0; i < lvF.length; i++) lvF[i] = (M.X[i * 3] - pl.p[0]) * pl.n[0] + (M.X[i * 3 + 1] - pl.p[1]) * pl.n[1] + (M.X[i * 3 + 2] - pl.p[2]) * pl.n[2]; lvl = 0; }
    const r = await surf(s.name, s.kind, { field: s.field, level: s.level, plane: s.plane, desc: s.desc }, lvF, lvl, o.pos[1] || s.color);
    return { text: `${r.name} (${r.desc}): ${surfText(r)} · ∫${r.color} dA ${g6(r.stats[1])}`, area: r.stats[0], avg: r.stats[0] ? r.stats[1] / r.stats[0] : null };
  });

  /* ── expand: 대칭·축대칭·주기 펼치기 (APDL /EXPAND, CFD-Post Instance Transform) ── */
  D('expand', '펼치기', 'mirror yz|zx|xy [at:0] | axis x|y|z [deg:360] [n:36] | cyclic x|y|z n:12 [c:x,y,z] | off | list', ['보기 전용 펼치기(값·격자는 그대로): mirror yz = x=0 면 대칭(두 번 쓰면 1/4→전체), axis y = 2D 축대칭을 Y 축 둘레로 돌림, cyclic z n:12 = 30° 구간 12개. vint·thresh 에 full 을 붙이면 전체 값', 'View-only expansion (values and mesh unchanged): mirror yz = about x=0, axis y = revolve a 2D axisymmetric model about Y, cyclic z n:12 = 12 sectors. Add full to vint/thresh for whole-model values'], async o => {
    const k = String(o.pos[0] || 'list').toLowerCase();
    if (k === 'off' || k === '끄기') { EXP = []; SWEEP = null; redraw(); return { text: T('펼침 끔', 'expansion off') }; }
    if (k === 'list' || k === '목록') return { norec: true, text: T(`펼침: ${expText()} · 사본 ${(xforms() || [1]).length}개 · full 배수 ×${factor()}`, `expand: ${expText()} · ${(xforms() || [1]).length} copies · full factor ×${factor()}`) };
    const pl = { yz: 0, x: 0, zx: 1, xz: 1, y: 1, xy: 2, yx: 2, z: 2 }, axk = { x: 0, y: 1, z: 2 };
    if (k === 'mirror' || k === 'symm' || k === '대칭') { const w = String(o.pos[1] || '').toLowerCase(); if (!(w in pl)) throw ERR('expand mirror yz|zx|xy [at:값] (yz = x 가 같은 면)', 'expand mirror yz|zx|xy [at:value]'); EXP.push({ kind: 'mirror', k: pl[w], at: o.kv.at != null ? num(o.kv.at, 'at') : 0 }); }
    else if (k === 'cyclic' || k === 'pattern' || k === '주기' || k === '패턴') { const w = String(o.pos[1] || 'z').toLowerCase(); if (!(w in axk)) throw ERR('expand cyclic x|y|z n:12', 'expand cyclic x|y|z n:12'); const n = Math.round(num(o.kv.n || o.pos[2] || 0, 'n')); if (!(n >= 2 && n <= 360)) throw ERR('n 은 2~360 (구간 수)', 'n: 2–360 sectors'); EXP.push({ kind: 'cyclic', k: axk[w], n, c: o.kv.c ? xyz(o.kv.c, 'c') : [0, 0, 0] }); }
    else if (k === 'axis' || k === 'axisym' || k === '축대칭') { const w = String(o.pos[1] || 'y').toLowerCase(); if (!(w in axk)) throw ERR('expand axis x|y|z [deg:360] [n:36]', 'expand axis x|y|z [deg:360] [n:36]'); await mesh(); if (![...PM.kinds].some(x => x !== 'solid')) throw ERR('축대칭 돌리기는 2D(평면·축대칭) 격자에만 — 3D 는 cyclic 을 쓰십시오', 'axis revolve needs a 2D (plane/axisymmetric) mesh — use cyclic for 3D');
      EXP = EXP.filter(e => e.kind !== 'axis'); const e = { kind: 'axis', k: axk[w], deg: Math.min(360, Math.max(1, num(o.kv.deg || 360, 'deg'))), n: Math.max(4, Math.min(360, Math.round(num(o.kv.n || 36, 'n')))) }; EXP.push(e); SWEEP = sweepGeo(e); }
    else throw ERR('expand mirror|axis|cyclic|off|list', 'expand mirror|axis|cyclic|off|list');
    redraw(); const L = xforms() || [1];
    return { text: T(`펼침: ${expText()} · 사본 ${L.length}개${SWEEP ? ` · 돌린 겉면 경계 선 ${SWEEP.edges}개` : ''} · vint·thresh … full = ×${factor()}${axisExp() ? ' + 2πr' : ''} — 보기 전용, 값·격자는 그대로. 성분 색(ux 등)은 반사 쪽에서 부호가 바뀌지 않음`, `expand: ${expText()} · ${L.length} copies${SWEEP ? ` · ${SWEEP.edges} boundary edges revolved` : ''} · full = ×${factor()}${axisExp() ? ' + 2πr' : ''} — view only. Component colours (ux…) are not sign-flipped on mirrored copies`) };
  });


  /* ── 2단계: 입자·유선 (ParaView StreamTracer·ParticleTracer, Fluent pathlines) ── */
  const SEEDS = new Map();
  const VECS = [['vx', 'vy', 'vz'], ['ux', 'uy', 'uz'], ['bx', 'by', 'bz'], ['ex', 'ey', 'ez'], ['hx', 'hy', 'hz'], ['jx', 'jy', 'jz']];
  function vecOf(o) { const C = cols().map(c => c.toLowerCase());
    if (o.kv.vec) { const v = String(o.kv.vec).toLowerCase().split(','); if (v.length === 1) { const b = v[0].replace(/_?(mag|sum)$/, ''); const c3 = ['x', 'y', 'z'].map(a => b + a); if (c3.every(c => C.includes(c))) return c3; if (b === 'u' || b === 'v') return [b + 'x', b + 'y', b + 'z'].filter(c => C.includes(c)).length === 3 ? [b + 'x', b + 'y', b + 'z'] : (() => { throw ERR(`${o.kv.vec}: 세 성분이 없습니다`, `${o.kv.vec}: no 3 components`); })(); }
      if (v.length !== 3) throw ERR('vec:ux,uy,uz 꼴(또는 vec:b)', 'vec:ux,uy,uz (or vec:b)'); return v.map(c => resolve(c)); }
    const f = VECS.find(t => t.every(c => C.includes(c))); if (!f) throw ERR(`벡터 값(vx vy vz·ux uy uz·bx by bz…)이 결과에 없습니다 — 있는 값: ${cols().join(', ')}`, `no vector field in the result — available: ${cols().join(', ')}`); return f.map(c => resolve(c)); }
  function vecField(names) { const M = PM, F = names.map(field), u = new Float64Array(M.ids.length * 3); for (let i = 0; i < M.ids.length; i++) for (let k = 0; k < 3; k++) { const x = F[k][i]; u[i * 3 + k] = isFinite(x) ? x : 0; } return u; }
  async function inside(pts) { if (!pts.length) return []; const [pp, np] = put(Float64Array.from(pts.flat())); const o = f64(W.pp_sample(pp, pts.length, 0), pts.length * 9); W.pp_free(pp, np); return pts.map((_, i) => o[i * 9] >= 0); }
  D('seed', '씨앗', 'line x,y,z x,y,z [n:10] | point x,y,z [x,y,z…] | plane x=v|y=v|z=v [n:6] | nsel | list | off [이름]  [name:k1]', ['입자·유선 시작점 만들기(ParaView seed·Fluent rake): 선 위 n개, 점, 평면 격자 n×n(격자 안만), nsel = 지금 고른 절점. stream·ptrack 이 이름으로 씀', 'Seed points for stream/ptrack (ParaView seeds, Fluent rake): n on a line, points, an n×n grid on a plane (inside only), nsel = selected nodes'], async o => {
    const k = String(o.pos[0] || 'list').toLowerCase();
    if (k === 'list' || k === '목록') return { norec: true, text: [...SEEDS.values()].map(x => `${x.name}\t${x.desc}\t${x.pts.length}`).join('\n') || T('씨앗 없음 — seed line … 먼저', 'no seeds') };
    if (k === 'off' || k === '끄기') { const nm = o.pos[1]; if (nm) SEEDS.delete(nm); else SEEDS.clear(); redraw(); return { norec: true, text: T('씨앗 지움', 'seeds removed') }; }
    const M = await mesh(); let pts = [], desc;
    if (k === 'line' || k === '선') { const a = xyz(o.pos[1], 'p1'), b = xyz(o.pos[2], 'p2'), n = Math.max(1, Math.min(10000, Math.round(num(o.kv.n || 10, 'n')))); for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); pts.push([0, 1, 2].map(j => a[j] + (b[j] - a[j]) * t)); } desc = `line [${a.map(g6)}]→[${b.map(g6)}] n:${n}`; }
    else if (k === 'point' || k === 'points' || k === '점') { pts = o.pos.slice(1).map(x => xyz(x, 'p')); if (!pts.length) throw ERR('seed point x,y,z [x,y,z…]', 'seed point x,y,z …'); desc = `point ×${pts.length}`; }
    else if (k === 'plane' || k === '평면') { const ax = ['x', 'y', 'z'].find(a => o.kv[a] != null); if (!ax) throw ERR('seed plane x=값 [n:6]', 'seed plane x=value [n:6]'); const ai = 'xyz'.indexOf(ax), v = num(o.kv[ax], ax), n = Math.max(1, Math.min(200, Math.round(num(o.kv.n || 6, 'n')))), b = [0, 1, 2].filter(j => j !== ai);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const p = [0, 0, 0]; p[ai] = v; p[b[0]] = M.lo[b[0]] + (M.hi[b[0]] - M.lo[b[0]]) * (i + 0.5) / n; p[b[1]] = M.lo[b[1]] + (M.hi[b[1]] - M.lo[b[1]]) * (j + 0.5) / n; pts.push(p); } desc = `plane ${ax}=${g6(v)} ${n}×${n}`; }
    else if (k === 'nsel' || k === '고른절점') { const P = A(); P.nSel().forEach(id => { const r = P.nodeAt(id); if (r) pts.push(r.p); }); if (pts.length > 20000) pts = pts.filter((_, i) => i % Math.ceil(pts.length / 20000) === 0); desc = `nsel ×${pts.length}`; }
    else throw ERR('seed line|point|plane|nsel|list|off', 'seed line|point|plane|nsel|list|off');
    const ins = await inside(pts), keep = pts.filter((_, i) => ins[i]); const out = pts.length - keep.length; if (!keep.length) throw ERR(`씨앗 ${pts.length}개가 모두 격자 밖입니다 — 범위 ${M.lo.map(f3)} ~ ${M.hi.map(f3)}`, `all ${pts.length} seeds are outside the mesh — bounds ${M.lo.map(f3)} ~ ${M.hi.map(f3)}`);
    const nm = o.kv.name || nextName('k');
    SEEDS.set(nm, { name: nm, desc, pts: keep }); OBJ.set(nm, { name: nm, kind: 'seed', desc, geo: crossGeo(nm, keep, (W.pp_hsize() || M.diag / 50) * 0.6), stats: [keep.length] }); redraw();
    return { text: T(`${nm}: 씨앗 ${keep.length}개${out ? ` (격자 밖 ${out}개 뺌)` : ''} · ${desc} — stream ${nm} 또는 ptrack ${nm}`, `${nm}: ${keep.length} seeds${out ? ` (${out} outside dropped)` : ''} · ${desc} — stream ${nm} or ptrack ${nm}`), name: nm, count: keep.length };
  });
  // 씨앗 = 작은 십자(선 3개) — 점 그리기 없이 선 그림으로
  function crossGeo(nm, pts, r) { const pos = new Float32Array(pts.length * 18); pts.forEach((p, i) => { for (let k = 0; k < 3; k++) { const a = p.slice(), b = p.slice(); a[k] -= r; b[k] += r; pos.set(a, i * 18 + k * 6); pos.set(b, i * 18 + k * 6 + 3); } }); const col = new Float32Array(pos.length); for (let i = 0; i < col.length; i += 3) { col[i] = 1; col[i + 1] = 0.85; col[i + 2] = 0.1; } return { key: nm, ver: ++VER, mode: 'line', pos, col }; }
  const WHY = r => [T('나감', 'exit'), T('정체', 'stall'), T('길이·시간 끝', 'limit'), T('걸음 끝', 'steps'), T('시작점 밖', 'start outside')][r] || '?';
  // 끝점이 상자 어느 면 가까이인지 (출구 나눔)
  function sideOf(p, tol) { const M = PM; let best = null, bd = tol; for (let k = 0; k < 3; k++) { const d0 = Math.abs(p[k] - M.lo[k]), d1 = Math.abs(p[k] - M.hi[k]); if (d0 <= bd) { bd = d0; best = `${'xyz'[k]}-min`; } if (d1 <= bd) { bd = d1; best = `${'xyz'[k]}-max`; } } return best || T('안쪽 경계(벽·구멍)', 'inner boundary (wall/hole)'); }
  function traces(n, kind) { const P = f64(W.pp_outf_ptr(), W.pp_outf_len()), S = f64(W.pp_outf2_ptr(), W.pp_outf2_len()), L = []; let off = 0;
    for (let i = 0; i < n; i++) { const b = i * 8, np = S[b]; L.push({ pts: P.subarray(off * 5, (off + np) * 5), reason: S[b + 1], length: S[b + 2], time: S[b + 3], end: [S[b + 4], S[b + 5], S[b + 6]], elem: S[b + 7], kind }); off += np; } return L; }
  function lineGeo(nm, L, colorBy) { const seg = [], val = []; let lo = Infinity, hi = -Infinity;
    for (const t of L) { const p = t.pts, n = p.length / 5; for (let j = 0; j + 1 < n; j++) { seg.push(p[j * 5], p[j * 5 + 1], p[j * 5 + 2], p[j * 5 + 5], p[j * 5 + 6], p[j * 5 + 7]); const a = colorBy === 'time' ? p[j * 5 + 4] : p[j * 5 + 3], c = colorBy === 'time' ? p[j * 5 + 9] : p[j * 5 + 8]; val.push(a, c); lo = Math.min(lo, a, c); hi = Math.max(hi, a, c); } }
    return { key: nm, ver: ++VER, mode: 'line', pos: new Float32Array(seg), col: colorize(Float64Array.from(val), lo, hi), lo, hi }; }
  function traceText(nm, L, what, max) { const M = PM, tol = Math.max(1e-6 * M.diag, (W.pp_hsize() || 1) * 0.05), cnt = {}, side = {}; let nx = 0;
    L.forEach(t => { cnt[t.reason] = (cnt[t.reason] || 0) + 1; if (t.reason === 0) { nx++; const s = sideOf(t.end, tol); side[s] = (side[s] || 0) + 1; } });
    const tot = L.length, pc = x => g6(100 * x / (tot || 1)) + ' %';
    const head = T(`${nm}: ${what} ${tot}개 — ` + Object.entries(cnt).map(([r, c]) => `${WHY(+r)} ${c} (${pc(c)})`).join(' · '), `${nm}: ${tot} ${what} — ` + Object.entries(cnt).map(([r, c]) => `${WHY(+r)} ${c} (${pc(c)})`).join(' · '));
    const ex = nx ? '\n' + T('나간 곳: ', 'exits: ') + Object.entries(side).sort((a, b) => b[1] - a[1]).map(([s, c]) => `${s} ${c} (${pc(c)})`).join(' · ') : '';
    const lens = L.map(t => t.length), tms = L.map(t => t.time), avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
    const st = '\n' + T(`길이 평균 ${g6(avg(lens))} · 최대 ${g6(Math.max(...lens))} mm · 걸린 시간 평균 ${g6(avg(tms))} · 최대 ${g6(Math.max(...tms))}`, `length avg ${g6(avg(lens))} · max ${g6(Math.max(...lens))} · time avg ${g6(avg(tms))} · max ${g6(Math.max(...tms))}`);
    const rows = L.slice(0, max).map((t, i) => `${i + 1}\t[${Array.from(t.pts.subarray(0, 3)).map(f3).join(', ')}]\t[${t.end.map(f3).join(', ')}]\t${WHY(t.reason)}\t${g6(t.length)}\t${g6(t.time)}\te${t.elem}`);
    return head + ex + st + '\n#\t' + T('시작\t끝\t이유\t길이\t시간\t끝 요소', 'start\tend\treason\tlength\ttime\tend elem') + '\n' + rows.join('\n') + (L.length > max ? T(`\n… ${L.length - max}개 더 (postout ${nm})`, `\n… ${L.length - max} more (postout ${nm})`) : ''); }
  const seedOf = (o) => { const s = SEEDS.get(o.pos[0] || ''); if (!s) throw ERR(`씨앗 이름: ${[...SEEDS.keys()].join(', ') || '없음 — seed line … 먼저'}`, 'seed name (seed line … first)'); return s; };
  D('stream', '유선', '<씨앗> [vec:ux,uy,uz|b] [dir:fwd|back|both] [h:걸음] [len:최대길이] [steps:] [color:speed|time] [list:20] [name:l1]', ['유선(ParaView StreamTracer, RK4) — 줄마다 시작·끝·멈춘 이유(나감·정체·한도)·길이·시간, 나간 면 비율을 글로. 벡터는 vx·ux·bx… 중 있는 것', 'Streamlines (ParaView StreamTracer, RK4) — start, end, stop reason, length, time per line and exit split as text'], async o => {
    const M = await mesh(), sd = seedOf(o), vn = vecOf(o), u = vecField(vn), hs = W.pp_hsize() || M.diag / 50, h = o.kv.h ? num(o.kv.h, 'h') : hs * 0.25, len = o.kv.len ? num(o.kv.len, 'len') : M.diag * 20, steps = Math.round(num(o.kv.steps || 20000, 'steps'));
    const dir = String(o.kv.dir || 'fwd').toLowerCase(), [pu, nu] = put(u), [ps, nps] = put(Float64Array.from(sd.pts.flat())); let vmax = 0; for (let i = 0; i < u.length; i += 3) vmax = Math.max(vmax, Math.hypot(u[i], u[i + 1], u[i + 2])); const vmin = vmax * 1e-9;
    const run = d => traces(W.pp_stream(pu, ps, sd.pts.length, h, len, steps, d, vmin), 'stream');
    let L; if (dir === 'back' || dir === '뒤') L = run(-1); else if (dir === 'both' || dir === '양쪽') { const B = run(-1), F = run(1); L = F.map((f, i) => { const b = B[i], n = b.pts.length / 5, r = new Float64Array(b.pts.length + f.pts.length - 5); for (let j = 0; j < n; j++) r.set(b.pts.subarray((n - 1 - j) * 5, (n - j) * 5), j * 5); r.set(f.pts.subarray(5), (n - 1) * 5); return { ...f, pts: r, length: f.length + b.length, time: f.time + b.time }; }); } else L = run(1);
    W.pp_free(pu, nu); W.pp_free(ps, nps);
    const nm = o.kv.name || nextName('l'), cb = String(o.kv.color || 'speed').toLowerCase(), geo = lineGeo(nm, L, cb);
    OBJ.set(nm, { name: nm, kind: 'stream', desc: `${sd.name} ${vn.join(',')} ${dir}`, geo, traces: L, stats: [L.length] }); redraw();
    return { text: traceText(nm, L, T('유선', 'lines'), Math.round(num(o.kv.list || 20, 'list'))) + '\n' + T(`벡터 ${vn.join(',')} · 걸음 ${g6(h)} mm · 색 ${cb === 'time' ? '시간' : '속력'} ${g6(geo.lo)}~${g6(geo.hi)}`, `vector ${vn.join(',')} · step ${g6(h)} · colour ${cb} ${g6(geo.lo)}~${g6(geo.hi)}`), name: nm, lines: L.map(t => ({ end: t.end, reason: WHY(t.reason), length: t.length, time: t.time })) };
  });
  D('ptrack', '입자', '<씨앗> [vec:] [dt:] [t:끝 시간] [tau:초 | d:지름mm rhop:kg/m3 mu:Pa·s] [g:0,0,-9810] [v0:fluid|0] [steps:] [list:20] [name:p1]', ['입자 궤적(Fluent pathlines·ParaView ParticleTracer, 정상 유동장) — 질량 없음(기본) 또는 Stokes 항력 τ = ρp d²/18μ + 중력. 입자마다 끝 위치·이유·시간, 나간 비율·남은(갇힌) 비율을 글로', 'Particle tracks in a steady field (Fluent pathlines, ParaView ParticleTracer) — massless by default, or Stokes drag τ = ρp d²/18μ plus gravity. End, reason, time per particle and escape split as text'], async o => {
    const M = await mesh(), sd = seedOf(o), vn = vecOf(o), u = vecField(vn); let vmax = 0; for (let i = 0; i < u.length; i += 3) vmax = Math.max(vmax, Math.hypot(u[i], u[i + 1], u[i + 2]));
    const hs = W.pp_hsize() || M.diag / 50, dt = o.kv.dt ? num(o.kv.dt, 'dt') : (vmax > 0 ? 0.25 * hs / vmax : 1), tmax = o.kv.t ? num(o.kv.t, 't') : dt * 20000, steps = Math.round(num(o.kv.steps || 20000, 'steps'));
    let tau = o.kv.tau ? num(o.kv.tau, 'tau') : 0; if (o.kv.d) { const d = num(o.kv.d, 'd') * 1e-3, rp = num(o.kv.rhop || 1000, 'rhop'), mu = num(o.kv.mu || 1e-3, 'mu'); tau = rp * d * d / (18 * mu); }
    const dtF = o.kv.dt ? dt : (tau > 0 ? Math.min(dt, tau / 4) : dt), stepsF = o.kv.steps ? steps : Math.min(200000, Math.max(steps, Math.ceil(tmax / dtF) + 1));
    const g = o.kv.g ? xyz(o.kv.g, 'g') : [0, 0, 0]; if (tau === 0 && o.kv.g) throw ERR('중력은 질량 있는 입자에만 — tau: 또는 d: rhop: mu: 를 주십시오', 'gravity needs a massive particle — give tau: or d: rhop: mu:');
    const v0z = String(o.kv.v0 || 'fluid') === '0'; const [pu, nu] = put(u), [ps, nps] = put(Float64Array.from(sd.pts.flat())); let pv = 0, nv = 0; if (v0z) [pv, nv] = put(new Float64Array(sd.pts.length * 3));
    const L = traces(W.pp_ptrack(pu, ps, sd.pts.length, pv, dtF, tmax, tau, g[0], g[1], g[2], stepsF, vmax * 1e-9), 'ptrack'); W.pp_free(pu, nu); W.pp_free(ps, nps); if (nv) W.pp_free(pv, nv);
    const nm = o.kv.name || nextName('p'), geo = lineGeo(nm, L, 'time');
    OBJ.set(nm, { name: nm, kind: 'ptrack', desc: `${sd.name} ${tau ? 'tau ' + g6(tau) : T('질량 없음', 'massless')}`, geo, traces: L, stats: [L.length] }); redraw();
    return { text: traceText(nm, L, T('입자', 'particles'), Math.round(num(o.kv.list || 20, 'list'))) + '\n' + T(`${tau ? `질량 있음 τ ${g6(tau)} s${o.kv.g ? ` · 중력 [${g.map(g6)}]` : ''}` : '질량 없음(유체와 같이)'} · dt ${g6(dtF)} · 끝 시간 ${g6(tmax)} · 색 = 시간 — 정상 유동장 기준(시간 따라 바뀌는 장은 아직)`, `${tau ? `massive τ ${g6(tau)} s` : 'massless'} · dt ${g6(dtF)} · t end ${g6(tmax)} · colour = time — steady field`), name: nm, particles: L.map(t => ({ end: t.end, reason: WHY(t.reason), time: t.time })) };
  });

  /* ── 저장·다시 읽기 ── */
  D('postsave', '보기저장', '[이름]', ['이번 결과 보기 명령(thresh·iso·slice·expand 등)을 글 파일 <이름>.swpost 로(Fluent 저널·CFD-Post 세션과 같은 생각) → 결과 보관함·작업 폴더', 'Save this session\'s post commands to <name>.swpost (like a Fluent journal / CFD-Post session)'], async o => {
    if (!window.SWOut) throw ERR('결과 보관함이 없습니다', 'no result store'); const nm = String(o.pos[0] || 'view').replace(/\.swpost$/i, '').replace(/[\\/:*?"<>|\s]+/g, '_') + '.swpost';
    const txt = ['# swpost — ' + new Date().toISOString(), ...HIST].join('\n') + '\n'; const e = await SWOut.put(nm, txt, { kind: 'post', note: 'postsave' });
    return { norec: true, text: T(`보기 명령 ${HIST.length}줄 저장: ${nm}${e && e.path ? ' → ' + e.path : ''} — 다른 결과에서 postread ${nm}`, `${HIST.length} post lines saved: ${nm}${e && e.path ? ' → ' + e.path : ''} — postread ${nm} on another result`) };
  });
  D('postread', '보기읽기', '<이름.swpost>', ['저장한 보기 명령을 지금 결과에 다시 걸기 — 케이스·스텝 비교', 'Replay saved post commands on the current result — compare cases/steps'], async o => {
    const nm = String(o.pos[0] || ''); if (!nm) throw ERR('postread <이름.swpost>', 'postread <name.swpost>'); const want = /\.swpost$/i.test(nm) ? nm : nm + '.swpost'; let text = null;
    if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(want); if (r) text = r.text; } catch (e) { } }
    if (text == null && window.SWOut) { const e = SWOut.find(want); if (e) text = SWOut.text(e.name); } if (text == null) throw ERR(`${want} 을(를) 못 찾았습니다 — result list`, `${want} not found — result list`);
    const out = []; let bad = 0; for (const l of text.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'))) { const o = parseLine(l), f = H[o.verb];
      if (!f) { out.push(`skip ${l} (${T('결과 보기 명령이 아님', 'not a post command')})`); continue; }
      try { const r = await f(o); out.push(`ok  ${l} → ${String(r && r.text || '').split('\n')[0].slice(0, 200)}`); } catch (e) { bad++; out.push(`ERR ${l} → ${e.message}`); } }
    if (bad) throw new Error(out.join('\n'));
    return { norec: true, text: out.join('\n') };
  });
  D('postout', '보기내보내기', '<이름> [csv]', ['만든 보기를 CSV 로 결과 보관함에: thresh = 요소 번호, iso·slice = 꼭짓점 x,y,z,값', 'Write a post object to CSV: thresh = element ids, iso/slice = vertices x,y,z,value'], async o => {
    const s = OBJ.get(o.pos[0] || ''); if (!s) throw ERR(`이름: ${[...OBJ.keys()].join(', ') || '없음'}`, 'post object name'); if (!window.SWOut) throw ERR('결과 보관함이 없습니다', 'no result store'); let txt;
    if (s.kind === 'thresh') { await mesh(); const [p, n] = put(field(s.field)); W.pp_thresh(p, s.lo, s.hi, 0); W.pp_free(p, n); LAST_T = s.name; const k = W.pp_keep_owners(); const ow = new Uint32Array(W.memory.buffer, W.pp_outu_ptr(), k); txt = 'elem\n' + Array.from(ow).join('\n'); }
    else if (s.traces) { const L = ['line,x,y,z,speed,time']; s.traces.forEach((t, i) => { for (let j = 0; j < t.pts.length; j += 5) L.push(`${i + 1},${t.pts[j]},${t.pts[j + 1]},${t.pts[j + 2]},${t.pts[j + 3]},${t.pts[j + 4]}`); }); txt = L.join('\n'); }
    else if (s.kind === 'seed') { txt = 'x,y,z\n' + SEEDS.get(s.name).pts.map(p => p.join(',')).join('\n'); }
    else { const L = ['x,y,z,' + s.color]; const t = s.raw.tri.length ? s.raw.tri : s.raw.seg; for (let i = 0; i < t.length; i += 4) L.push(`${t[i]},${t[i + 1]},${t[i + 2]},${t[i + 3]}`); txt = L.join('\n'); }
    const nm = s.name + '.csv', e = await SWOut.put(nm, txt, { kind: 'post', note: 'postout ' + s.kind }); return { norec: true, text: T(`${nm} (${txt.split('\n').length - 1}줄)${e && e.path ? ' → ' + e.path : ''} — result read ${nm}`, `${nm} (${txt.split('\n').length - 1} rows)${e && e.path ? ' → ' + e.path : ''} — result read ${nm}`) };
  });

  /* ── 창구 ── */
  async function sample(points, cs) { const M = await mesh(); const want = (cs || []).map(c => resolve(c, true)); const F = want.map(field);
    const [pp, np] = put(Float64Array.from(points.flat())); const ptr = W.pp_sample(pp, points.length, 0); const o = f64(ptr, points.length * 9); W.pp_free(pp, np);
    return points.map((_, i) => { const b = i * 9; if (o[b] < 0) return null; const v = {}; want.forEach((c, j) => { let s = 0; for (let k = 0; k < 4; k++) { const q = o[b + 1 + k]; if (q >= 0) s += o[b + 5 + k] * F[j][q]; } v[(cs || [])[j]] = s; v[c] = s; }); return { v, elem: o[b] }; }); }
  window.SWPost = { sample, xforms, drawList, factor, objects: () => [...OBJ.values()].map(o => ({ name: o.name, kind: o.kind, desc: o.desc, stats: Array.from(o.stats || []) })), expand: () => EXP.map(e => ({ ...e })), history: () => HIST.slice(), reset: () => { OBJ.clear(); SEEDS.clear(); EXP = []; SWEEP = null; HIST.length = 0; LAST_T = null; redraw(); } };
})();
