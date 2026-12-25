/* 1D 유동 글 명령 — flow pipe … (배관망) · flow gas … (관 속 압축성 기체)
   솔버 = starworks-cae-library MOD-014 swpipe (Rust) 의 wasm(swpipe.wasm, sp_alloc·sp_run·sp_out_ptr·sp_out_len·sp_free). 크롬 안에서 바로 풂.
   모델 = 솔버 입력 글 그 자체(.pipe / .gas 줄). 명령은 줄을 더하거나 바꿈 → write 로 파일, read 로 다시 읽기(대표님 12/25 "파일로 뱉고 다시 읽어 확인").
   flow.js 의 flow 명령이 pos[0] 이 pipe·gas 면 SWPipe.cmd(o) 로 넘김. 화면 창은 없음(글 전용). 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = { pipe: 'swcad.flow.pipe', gas: 'swcad.flow.gas' };
  const DEF = { pipe: ['fluid water'], gas: ['gas gamma=1.4', 'tube L=1 n=400', 'split x=0.5', 'state left rho=1 u=0 p=1', 'state right rho=0.125 u=0 p=0.1', 'bc left open right open', 'tend 0.2', 'out n=4'] };
  const M = { pipe: null, gas: null }, RES = { pipe: null, gas: null };
  const load = k => { if (M[k]) return M[k]; try { const s = localStorage.getItem(LS[k]); if (s) return (M[k] = JSON.parse(s)); } catch (e) { } return (M[k] = DEF[k].slice()); };
  const save = k => { try { localStorage.setItem(LS[k], JSON.stringify(M[k])); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swpipe.wasm', location.href).href); if (!r.ok) throw new Error(T('swpipe.wasm 을 받지 못했습니다', 'cannot fetch swpipe.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.sp_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.sp_run(p, b.length); X.sp_free(p, b.length); const o = new Uint8Array(X.memory.buffer, X.sp_out_ptr(), X.sp_out_len()); return new TextDecoder().decode(o.slice()); }
  // 보고서 → { head:[…], tables:{ nodes:{cols,rows}, links:…, gas:… } }
  function parse(rep) { const L = rep.split('\n'), head = [], tb = {}; let cur = null, name = 'gas';
    for (const l of L) { if (!l.trim()) continue; if (l.startsWith('#')) { head.push(l.slice(2)); continue; } const m = /^\[(\w+)\]$/.exec(l); if (m) { name = m[1]; cur = null; continue; }
      const c = l.split('\t'); if (!cur) { cur = tb[name] = { cols: c, rows: [] }; continue; } cur.rows.push(c); }
    return { head, tables: tb }; }
  const key = l => { const t = l.trim().split(/\s+/), w = (t[0] || '').toLowerCase(); if (['node', 'pipe', 'valve', 'pump'].includes(w)) return 'n:' + (t[1] || ''); if (w === 'state') return 'state:' + (t[1] || '').toLowerCase(); return w; };   // 같은 열쇠 줄은 바꿈
  const ITEM = { pipe: ['fluid', 'rho', 'mu', 'g', 'tol', 'node', 'pipe', 'valve', 'pump'], gas: ['gas', 'tube', 'split', 'state', 'bc', 'tend', 'cfl', 'out'] };
  const fmtTab = (t, rows) => t.cols.join('\t') + '\n' + rows.map(r => r.join('\t')).join('\n');
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }
  const HELP = {
    pipe: T('flow pipe: new · fluid water|air|oil | rho= mu= · node <이름> [z=m] [h=m | p=kPa] [q=L/s 나감] · pipe <이름> <시작> <끝> L=m D=mm [eps=mm] [K=] · valve <이름> <시작> <끝> D=mm K= · pump <이름> <흡입> <토출> h0=m qmax=L/s · remove <이름> · text · solve · get <절점|관 이름> · list [nodes|links] · write [name=] · read <파일>',
      'flow pipe: new · fluid water|air|oil | rho= mu= · node <name> [z=m] [h=m | p=kPa] [q=L/s out] · pipe <name> <from> <to> L=m D=mm [eps=mm] [K=] · valve <name> <from> <to> D=mm K= · pump <name> <in> <out> h0=m qmax=L/s · remove <name> · text · solve · get <node|link> · list [nodes|links] · write [name=] · read <file>'),
    gas: T('flow gas: new · gas gamma= · tube L=m n= · split x=m · state left|right rho= u= p=(Pa) · bc left open|wall right open|wall · tend <s> · cfl · text · solve · get x=<m> · path [n=21] · write [name=] · read <파일>',
      'flow gas: new · gas gamma= · tube L=m n= · split x=m · state left|right rho= u= p=(Pa) · bc left open|wall right open|wall · tend <s> · cfl · text · solve · get x=<m> · path [n=21] · write [name=] · read <file>') };

  async function cmd(o) {
    const k = String(o.pos[0]).toLowerCase() === 'gas' ? 'gas' : 'pipe', a = o.pos.slice(1), sub = String(a[0] || 'help').toLowerCase(), m = load(k);
    const raw = () => a.join(' ') + Object.keys(o.kv).map(x => ` ${x}=${o.kv[x]}`).join('');   // aicmd 가 kv 를 떼어 냄 → 다시 붙임
    if (sub === 'help') return { text: HELP[k] };
    if (sub === 'new' || sub === '새') { M[k] = /^(empty|빈)$/i.test(a[1] || '') ? [] : DEF[k].slice(); RES[k] = null; save(k); return { text: T(`새 ${k} 모델 — `, `new ${k} model — `) + M[k].join(' | ') + '\n' + HELP[k] }; }
    if (sub === 'text' || sub === 'show' || sub === '글') return { text: m.join('\n') || T('(빈 모델)', '(empty)'), lines: m.length };
    if (sub === 'remove' || sub === '빼기') { const nm = a[1]; const before = m.length; M[k] = m.filter(l => key(l) !== 'n:' + nm && key(l) !== nm); if (M[k].length === before) throw new Error(T('그 이름이 없습니다: ', 'no such item: ') + nm); RES[k] = null; save(k); return { text: T('뺐습니다. 남은 줄 ', 'removed. lines left ') + M[k].length }; }
    if (sub === 'write' || sub === '쓰기') { const nm = (o.kv.name || (k === 'pipe' ? 'network' : 'tube')).replace(/[^\w.-]+/g, '_'), out = []; if (!window.SWOut) throw new Error('SWOut');
      const e1 = await SWOut.put(nm + '.' + k, m.join('\n') + '\n', { kind: 'model', note: 'flow ' + k + ' write' }); out.push(e1.name + (e1.path ? ' → ' + e1.path : ''));
      if (RES[k]) { const e2 = await SWOut.put(nm + '_result.tsv', RES[k].rep, { kind: 'result', note: 'flow ' + k + ' write' }); out.push(e2.name + (e2.path ? ' → ' + e2.path : '')); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — result read <이름> 으로 확인, flow ' + k + ' read <이름> 으로 다시 모델로', ' — check with result read <name>; reload with flow ' + k + ' read <name>') }; }
    if (sub === 'read' || sub === '읽기') { const nm = a[1]; if (!nm) throw new Error('flow ' + k + ' read <file>'); const tx = await readAny(nm); M[k] = tx.split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim()); RES[k] = null; save(k); return { text: T(`${nm} 읽음 — ${M[k].length}줄. flow ${k} solve`, `${nm} read — ${M[k].length} lines. flow ${k} solve`) }; }
    if (sub === 'solve' || sub === '풀기') { const t0 = performance.now(), rep = await run(m.join('\n')); if (/^ERROR/.test(rep)) throw new Error(rep.replace(/^ERROR:\s*/, ''));
      const P = parse(rep); RES[k] = { rep, ...P, ms: performance.now() - t0 }; let extra = '';
      if (k === 'pipe') { const N = P.tables.nodes, Lk = P.tables.links; extra = '\n' + fmtTab(N, N.rows.slice(0, 30)) + '\n' + fmtTab(Lk, Lk.rows.slice(0, 30)) + (N.rows.length > 30 || Lk.rows.length > 30 ? T('\n… (flow pipe list 로 전부)', '\n… (flow pipe list for all)') : ''); }
      return { text: P.head.join('\n') + T(` · 크롬 안 ${Math.round(RES[k].ms)} ms`, ` · ${Math.round(RES[k].ms)} ms in the browser`) + extra + T('\n확인: flow ' + k + ' get … · write', '\ncheck: flow ' + k + ' get … · write') }; }
    if (sub === 'list' || sub === '목록') { const R = RES[k]; if (!R) throw new Error(T('먼저 flow ' + k + ' solve', 'flow ' + k + ' solve first')); if (k === 'gas') return { text: R.head.join('\n') + '\n' + fmtTab(R.tables.gas, R.tables.gas.rows) };
      const w = String(a[1] || '').toLowerCase(), s = []; if (w !== 'links') s.push('[nodes]\n' + fmtTab(R.tables.nodes, R.tables.nodes.rows)); if (w !== 'nodes') s.push('[links]\n' + fmtTab(R.tables.links, R.tables.links.rows)); return { text: s.join('\n') }; }
    if (sub === 'get' || sub === '값') { const R = RES[k]; if (!R) throw new Error(T('먼저 flow ' + k + ' solve', 'flow ' + k + ' solve first'));
      if (k === 'pipe') { const nm = a[1]; for (const tn of ['nodes', 'links']) { const t = R.tables[tn], r = t.rows.find(x => x[0] === nm); if (r) { const o2 = {}; t.cols.forEach((c, i) => { o2[c] = isFinite(+r[i]) && r[i] !== '' ? +r[i] : r[i]; }); return Object.assign({ text: t.cols.map((c, i) => c + '=' + r[i]).join(' · ') }, o2); } } throw new Error(T('그 이름이 없습니다: ', 'no such node/link: ') + nm); }
      const x = +(o.kv.x != null ? o.kv.x : a[1]); if (!isFinite(x)) throw new Error('flow gas get x=<m>'); const t = R.tables.gas, rows = t.rows.map(r => r.map(Number)); let i = rows.findIndex(r => r[0] >= x); if (i < 0) i = rows.length - 1; if (i === 0) i = 1; const r0 = rows[i - 1], r1 = rows[i], w = Math.max(0, Math.min(1, (x - r0[0]) / ((r1[0] - r0[0]) || 1)));
      const v = t.cols.map((c, j) => r0[j] + (r1[j] - r0[j]) * w), o2 = {}; t.cols.forEach((c, j) => { o2[c] = v[j]; }); return Object.assign({ text: `x=${x} m: ` + t.cols.slice(1).map((c, j) => c + '=' + (+v[j + 1].toPrecision(6))).join(' · ') }, o2); }
    if (sub === 'path' || sub === '경로') { const R = RES[k]; if (k !== 'gas') throw new Error('flow gas path'); if (!R) throw new Error('flow gas solve first'); const t = R.tables.gas, n = Math.max(2, Math.min(2000, +(o.kv.n || 21) | 0)), st = Math.max(1, Math.floor(t.rows.length / (n - 1))); const rows = t.rows.filter((r, i) => i % st === 0 || i === t.rows.length - 1); return { text: fmtTab(t, rows) }; }
    // 그 밖 = 모델 줄 (입력 글과 같은 낱말): 같은 열쇠 줄이 있으면 바꾸고 없으면 더함
    if (!ITEM[k].includes(sub)) throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP[k]);
    const line = raw(), kk = key(line), at = m.findIndex(l => key(l) === kk); if (at >= 0) m[at] = line; else m.push(line); RES[k] = null; save(k);
    return { text: (at >= 0 ? T('바꿈: ', 'changed: ') : T('더함: ', 'added: ')) + line + T(` (모두 ${m.length}줄)`, ` (${m.length} lines)`) };
  }
  window.SWPipe = { cmd, run, model: k => load(k || 'pipe'), result: k => RES[k || 'pipe'] };
})();
