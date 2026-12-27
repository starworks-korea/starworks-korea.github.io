/* 쉘(두께 가운데면) 사출 충전 글 명령 — flow shell …
   솔버 = starworks-cae-library MOD-016 swshell (Rust) 의 wasm(swshell.wasm, sh_alloc·sh_run·sh_out_ptr·sh_out_len·sh_free). 크롬 안에서 바로 풂.
   모델 = 솔버 입력 글 그 자체(.shell 줄). 명령은 줄을 더하거나 바꿈 → write 로 파일, read 로 다시 읽기(대표님 12/25 "파일로 뱉고 다시 읽어 확인").
   격자: mesh disk|rect|cyl (솔버가 만듦), node/tri 줄, 또는 from fem / from inp <파일> (FEM 쉘 격자 .inp 의 S3·S6·S4·S8 → 삼각형, *SHELL SECTION 두께).
   flow.js 의 flow 명령이 pos[0] 이 shell·사출 이면 SWShell.cmd(o) 로 넘김. 화면 창은 없음(글 전용). 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.flow.shell';
  const EX = {
    disk: ['shell disk_center_gate', 'mesh disk r=50 n=25', 'thick 2', 'visc newton eta=1000', 'gate x=0 y=0 q=10'],
    plate: ['shell plate_crosswlf', 'mesh rect l=100 w=20 nx=50 ny=4', 'thick 2', 'visc cross n=0.25 tau=3e4 d1=1e12 a1=27 a2=51.6 tstar=373.15', 'melt t=230', 'gate line x=0 q=10', 'probe x=50 y=10'],
  };
  let M = null, RES = null;
  const load = () => { if (M) return M; try { const s = localStorage.getItem(LS); if (s) return (M = JSON.parse(s)); } catch (e) { } return (M = EX.disk.slice()); };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(M)); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swshell.wasm', location.href).href); if (!r.ok) throw new Error(T('swshell.wasm 을 받지 못했습니다', 'cannot fetch swshell.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.sh_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.sh_run(p, b.length); X.sh_free(p, b.length); const o = new Uint8Array(X.memory.buffer, X.sh_out_ptr(), X.sh_out_len()); return new TextDecoder().decode(o.slice()); }
  // 보고서 → { head:{키:값}, headLines, nodes:{cols,rows}, hist:{cols,rows} }
  function parse(rep) { const head = {}, headLines = [], tb = {}; let cur = null, name = '';
    for (const l of rep.split('\n')) { if (!l.trim()) continue; if (l.startsWith('## ')) { name = l.slice(3).trim(); cur = null; continue; } if (l.startsWith('# ')) { headLines.push(l.slice(2)); l.slice(2).split(/\s+(?=\w+=)/).forEach(kv => { const i = kv.indexOf('='); if (i > 0) head[kv.slice(0, i)] = kv.slice(i + 1); }); continue; }
      const c = l.split('\t'); if (!cur) { cur = tb[name] = { cols: c, rows: [] }; continue; } cur.rows.push(c); }
    return { head, headLines, nodes: tb.nodes, hist: tb.hist }; }
  const key = l => { const t = l.trim().split(/\s+/), w = (t[0] || '').toLowerCase(); if (['node', 'tri', 'quad'].includes(w)) return w + ':' + (t[1] || ''); if (w === 'region' || w === 'gate' || w === 'probe') return w + ':' + t.slice(1).filter(x => !/^(q|h)=/i.test(x)).join(' ').toLowerCase(); if (w === 'title') return 'shell'; return w; };   // 같은 열쇠 줄은 바꿈 (gate·region·probe 는 자리가 같으면 바꿈, 다르면 더함)
  const ITEM = ['shell', 'title', 'mesh', 'node', 'tri', 'quad', 'thick', 'region', 'gate', 'visc', 'material', 'melt', 'pmax', 'probe', 'steps', 'ftol', 'tol'];
  const fmtTab = (t, rows) => t.cols.join('\t') + '\n' + rows.map(r => r.join('\t')).join('\n');
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }
  // CalculiX/Abaqus .inp 쉘 격자 → node/tri 줄 (S3·STRI3·M3D3·S6 = 꼭짓점 셋, S4·S4R·S8·S8R·M3D4 = 사각형 → 삼각형 둘), 두께는 *SHELL SECTION ELSET= 다음 줄 첫 값
  function inpToShell(tx) {
    const L = tx.split(/\r?\n/), nodes = [], els = [], elset = {}, thick = {}; let mode = '', ty = '', es = '', secSet = null;
    for (let i = 0; i < L.length; i++) { const l = L[i].trim(); if (!l || l.startsWith('**')) continue;
      if (l.startsWith('*')) { const u = l.toUpperCase(); secSet = null; mode = '';
        if (/^\*NODE\b/.test(u) && !/^\*NODE\s*(PRINT|FILE|OUTPUT)/.test(u)) mode = 'n';
        else if (/^\*ELEMENT\b/.test(u)) { ty = ((/TYPE\s*=\s*([\w]+)/.exec(u) || [])[1] || ''); es = ((/ELSET\s*=\s*([^,\s]+)/.exec(u) || [])[1] || ''); mode = /^(S3|S3R|STRI3|M3D3|S6|STRI65|M3D6|S4|S4R|S8|S8R|M3D4|M3D4R|M3D8)$/.test(ty) ? 'e' : 'skip'; }
        else if (/^\*SHELL\s*SECTION\b/.test(u)) { secSet = ((/ELSET\s*=\s*([^,\s]+)/.exec(u) || [])[1] || ''); mode = 'sec'; }
        continue; }
      const v = l.split(',').map(s => s.trim()).filter(s => s !== '');
      if (mode === 'n' && v.length >= 3) nodes.push([v[0], +v[1], +v[2], +(v[3] || 0)]);
      else if (mode === 'e') { const id = v[0], n = v.slice(1); const quad = /^(S4|S4R|S8|S8R|M3D4|M3D4R|M3D8)$/.test(ty); els.push({ id, n: quad ? n.slice(0, 4) : n.slice(0, 3), es }); }
      else if (mode === 'sec' && secSet != null) { if (isFinite(+v[0])) thick[secSet.toUpperCase()] = +v[0]; mode = ''; secSet = null; }
    }
    if (!nodes.length || !els.length) throw new Error(T('.inp 에 쉘 요소(S3·S6·S4·S8)와 절점이 없습니다 — FEM 을 쉘(analysis model shell)로 격자 만든 뒤 다시', 'no shell elements (S3/S6/S4/S8) or nodes in the .inp — mesh the FEM model as shell first'));
    const out = []; nodes.forEach(n => out.push(`node ${n[0]} ${n[1]} ${n[2]} ${n[3]}`));
    let k = 0; els.forEach(e => { const h = thick[(e.es || '').toUpperCase()]; const hs = isFinite(h) && h > 0 ? ' h=' + h : ''; if (e.n.length === 4) { out.push(`tri ${++k} ${e.n[0]} ${e.n[1]} ${e.n[2]}${hs}`); out.push(`tri ${++k} ${e.n[0]} ${e.n[2]} ${e.n[3]}${hs}`); } else out.push(`tri ${++k} ${e.n.join(' ')}${hs}`); });
    const anyT = Object.values(thick).find(v => v > 0);
    return { lines: out, nodes: nodes.length, tris: k, thick: anyT };
  }
  const HELP = T('flow shell (쉘 사출 충전, 크롬 안 Rust 솔버): example disk|plate · new [empty] · mesh disk r= n= | rect l= w= nx= ny= | cyl r= l= ang= nx= ny= · from fem | from inp <파일> · thick <mm> · region x|y|z <아래> <위> h= · gate x= y= z= q=<cm³/s> | gate node=<번호> q= | gate line x= q= · visc newton eta= | power m= n= | cross n= tau= d1= a1= a2= tstar=<K> · melt t=<℃> · pmax <MPa> · probe x= y= z= · steps <n> · remove <낱말…> · text · solve · get node=<번호> | at=x,y,z · list [n=] · hist [last=] · write [name=] · read <파일>',
    'flow shell (shell injection filling, in-browser Rust solver): example disk|plate · new [empty] · mesh disk r= n= | rect l= w= nx= ny= | cyl r= l= ang= nx= ny= · from fem | from inp <file> · thick <mm> · region x|y|z <lo> <hi> h= · gate x= y= z= q=<cm3/s> | gate node=<id> q= | gate line x= q= · visc newton eta= | power m= n= | cross n= tau= d1= a1= a2= tstar=<K> · melt t=<degC> · pmax <MPa> · probe x= y= z= · steps <n> · remove <words…> · text · solve · get node=<id> | at=x,y,z · list [n=] · hist [last=] · write [name=] · read <file>');
  const LIMITS = T('한계: 등온(녹은 수지 온도만, 냉각·굳은 층·보압 없음), 점도 압력 의존 없음, 유량 게이트만, 벤트·공기 갇힘 압력 없음, 섬유 방향·휨 없음', 'Limits: isothermal (melt temperature only; no cooling, frozen layer or packing), no pressure-dependent viscosity, flow-rate gates only, no vents/air-trap pressure, no fibre orientation or warpage');

  async function cmd(o) {
    const a = o.pos.slice(1), sub = String(a[0] || 'help').toLowerCase(), m = load();
    const raw = () => a.join(' ') + Object.keys(o.kv).map(x => ` ${x}=${o.kv[x]}`).join('');   // aicmd 가 kv 를 떼어 냄 → 다시 붙임
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'disk').toLowerCase(); if (!EX[w]) throw new Error('flow shell example disk|plate'); M = EX[w].slice(); RES = null; save(); return { text: T('예제 모델 — ', 'example model — ') + M.join(' | ') + T('\n다음: flow shell solve', '\nnext: flow shell solve') }; }
    if (sub === 'new' || sub === '새') { M = /^(empty|빈)$/i.test(a[1] || '') ? [] : ['shell part', 'thick 2', 'visc newton eta=1000']; RES = null; save(); return { text: T('새 쉘 사출 모델 — ', 'new shell model — ') + (M.join(' | ') || T('(빈)', '(empty)')) + '\n' + HELP }; }
    if (sub === 'text' || sub === 'show' || sub === '글') { const big = m.length > 60; return { text: (big ? m.filter(l => !/^(node|tri|quad)\s/.test(l)).join('\n') + T(`\n(격자 줄 ${m.filter(l => /^(node|tri|quad)\s/.test(l)).length}개 줄임 — flow shell write 로 전부)`, `\n(${m.filter(l => /^(node|tri|quad)\s/.test(l)).length} mesh lines hidden — flow shell write for all)`) : m.join('\n')) || T('(빈 모델)', '(empty)'), lines: m.length }; }
    if (sub === 'remove' || sub === '빼기') { const w = a.slice(1).join(' ').toLowerCase(); if (!w) throw new Error('flow shell remove <word…> (e.g. remove gate, remove mesh)'); const before = m.length; M = m.filter(l => !l.toLowerCase().startsWith(w)); if (M.length === before) throw new Error(T('그 줄이 없습니다: ', 'no such line: ') + w); RES = null; save(); return { text: T(`뺐습니다 ${before - M.length}줄. 남은 줄 `, `removed ${before - M.length}. lines left `) + M.length }; }
    if (sub === 'from' || sub === '가져오기') { const w = String(a[1] || '').toLowerCase(); let tx = '', src = '';
      if (w === 'fem') { if (!window.SWFem || !SWFem.input) throw new Error(T('FEM 작업대가 없습니다', 'FEM workbench not loaded')); const r = await SWFem.input(); tx = r && (r.text || r); src = 'FEM'; }
      else if (w === 'inp') { if (!a[2]) throw new Error('flow shell from inp <file.inp>'); tx = await readAny(a[2]); src = a[2]; }
      else throw new Error('flow shell from fem | from inp <file>');
      const r = inpToShell(String(tx || '')); M = m.filter(l => !/^(mesh|node|tri|quad)\s/.test(l)).concat(r.lines); if (r.thick && !M.some(l => /^thick\s/.test(l))) M.splice(1, 0, 'thick ' + r.thick); RES = null; save();
      return { text: T(`${src} 쉘 격자를 가져왔습니다: 절점 ${r.nodes} · 삼각형 ${r.tris}`, `shell mesh from ${src}: ${r.nodes} nodes · ${r.tris} triangles`) + (r.thick ? T(` · 두께 ${r.thick} mm`, ` · thickness ${r.thick} mm`) : '') + T('. 다음: gate … q= → flow shell solve', '. next: gate … q= → flow shell solve'), nodes: r.nodes, tris: r.tris }; }
    if (sub === 'write' || sub === '쓰기') { const nm = (o.kv.name || ((m.find(l => /^shell\s/.test(l)) || 'shell part').split(/\s+/)[1] || 'part')).replace(/[^\w.-]+/g, '_'), out = []; if (!window.SWOut) throw new Error('SWOut');
      const put = async (n2, tx, kind) => { const e = await SWOut.put(n2, tx, { kind, note: 'flow shell write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      await put(nm + '.shell', m.join('\n') + '\n', 'model');
      if (RES) { await put(nm + '_summary.txt', RES.P.headLines.join('\n') + '\n', 'result'); await put(nm + '_nodes.tsv', fmtTab(RES.P.nodes, RES.P.nodes.rows) + '\n', 'result'); await put(nm + '_hist.tsv', fmtTab(RES.P.hist, RES.P.hist.rows) + '\n', 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — result read <이름> 으로 확인, flow shell read <이름>.shell 로 다시 모델로', ' — check with result read <name>; reload with flow shell read <name>.shell'), files: out.length }; }
    if (sub === 'read' || sub === '읽기') { const nm = a[1]; if (!nm) throw new Error('flow shell read <file>'); const tx = await readAny(nm); if (/\.inp$/i.test(nm)) return cmd({ pos: ['shell', 'from', 'inp', nm], kv: {} }); M = tx.split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim()); RES = null; save(); return { text: T(`${nm} 읽음 — ${M.length}줄. flow shell solve`, `${nm} read — ${M.length} lines. flow shell solve`) }; }
    if (sub === 'solve' || sub === '풀기') { const t0 = performance.now(), rep = await run(m.join('\n')); if (/^ERROR/.test(rep)) throw new Error(rep.replace(/^ERROR:\s*/, ''));
      const P = parse(rep); RES = { rep, P, ms: performance.now() - t0 }; const H = P.head;
      const ok = H.status === 'filled', ve = Math.abs(+H.volume_error);
      const chk = [ok ? T('다 참', 'filled') : T('덜 참: ', 'not filled: ') + H.status, isFinite(ve) ? T('부피 보존 오차 ', 'volume error ') + (+H.volume_error).toExponential(2) + (ve < 0.01 ? ' (ok)' : T(' (크다 — steps 를 늘리십시오)', ' (large — raise steps)')) : ''].filter(Boolean).join(' · ');
      return { text: P.headLines.filter(l => !/^swshell/.test(l)).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + '\n' + T('판정: ', 'check: ') + chk + '\n' + LIMITS + T('\n확인: flow shell get node=… | at=x,y,z · hist · list · write', '\ncheck: flow shell get node=… | at=x,y,z · hist · list · write'),
        filled: ok, fill_time_s: +H.fill_time_s, p_gate_99pct_MPa: +H.p_gate_99pct_MPa, p_gate_max_MPa: +H.p_gate_max_MPa, volume_error: +H.volume_error, nodes: +H.nodes }; }
    const need = () => { if (!RES) throw new Error(T('먼저 flow shell solve', 'flow shell solve first')); return RES.P; };
    if (sub === 'list' || sub === '목록') { const P = need(), n = Math.max(1, Math.min(100000, +(o.kv.n || 50) | 0)); return { text: fmtTab(P.nodes, P.nodes.rows.slice(0, n)) + (P.nodes.rows.length > n ? T(`\n… ${P.nodes.rows.length}개 중 ${n} (n= 으로 더, write 로 파일)`, `\n… ${n} of ${P.nodes.rows.length} (n= for more, write for a file)`) : '') }; }
    if (sub === 'hist' || sub === '이력') { const P = need(), n = Math.max(1, +(o.kv.last || 10) | 0), r = P.hist.rows; return { text: T(`이력 ${r.length}줄 중 마지막 ${Math.min(n, r.length)}\n`, `last ${Math.min(n, r.length)} of ${r.length} rows\n`) + fmtTab(P.hist, r.slice(-n)) }; }
    if (sub === 'get' || sub === '값') { const P = need(), t = P.nodes; let row = null;
      const id = o.kv.node != null ? String(o.kv.node) : (/^\d+$/.test(a[1] || '') ? a[1] : null);
      if (id != null) row = t.rows.find(r => r[0] === id);
      else { const at = String(o.kv.at || a[1] || '').split(',').map(Number); if (at.length < 2 || at.some(v => !isFinite(v))) throw new Error('flow shell get node=<id> | at=x,y[,z]'); const z = at[2] || 0; let bd = Infinity; t.rows.forEach(r => { const d = (+r[1] - at[0]) ** 2 + (+r[2] - at[1]) ** 2 + (+r[3] - z) ** 2; if (d < bd) { bd = d; row = r; } }); }
      if (!row) throw new Error(T('그 절점이 없습니다', 'no such node')); const o2 = {}; t.cols.forEach((c, i) => { o2[c] = isFinite(+row[i]) ? +row[i] : row[i]; });
      return Object.assign({ text: t.cols.map((c, i) => c + '=' + row[i]).join(' · ') }, o2); }
    // 그 밖 = 모델 줄 (입력 글과 같은 낱말): 같은 열쇠 줄이 있으면 바꾸고 없으면 더함
    if (!ITEM.includes(sub)) throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
    const line = raw(), kk = key(line); if (sub === 'mesh') M = m.filter(l => !/^(node|tri|quad)\s/.test(l));
    const L2 = M, at = L2.findIndex(l => key(l) === kk); if (at >= 0) L2[at] = line; else L2.push(line); RES = null; save();
    return { text: (at >= 0 ? T('바꿈: ', 'changed: ') : T('더함: ', 'added: ')) + line + T(` (모두 ${L2.length}줄)`, ` (${L2.length} lines)`) };
  }
  window.SWShell = { cmd, run, model: () => load(), result: () => RES, inpToShell };
})();
