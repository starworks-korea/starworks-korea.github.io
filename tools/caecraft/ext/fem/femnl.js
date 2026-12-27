/* 167번 비선형·접촉 글 명령과 브라우저 비선형 풀기 (대표님 12/25 "컨텍 처리 부분이랑 커플링 처리해서 하중 주는 부분은 중간에 하중을 뺄 때도 있고,
   노드를 이로딩해서 지운 다음에 할 때도 있고, 메쉬를 또 재생성하는 거나 이런 과정들도 있어야", "비선형 해석하게 되면 에너지도 봐야 되고 …
   각자 노드를 보고서 변위도 확인해야 되고 … 각 스텝마다 확인")
   - 솔버 = swnl.wasm (Rust, starworks-cae-library MOD-013 swnl 0.4). 해석 유형이 「구조 — 비선형」이고 풀기 자리가 브라우저면 이 일꾼으로 풂.
   - 정의(MODEL.nl, .Fem_SW 에 함께 저장) → .inp 줄(CalculiX 문법 + **SW 줄):
       nl rigid plane|cyl  → **SW RIGID PLANE|CYLINDER (강체 금형, ccx 는 ** 줄을 주석으로 넘김)
       nl tie              → *SURFACE ×2 + *TIE
       nl contact          → *SURFACE ×2 + *SURFACE INTERACTION + *SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR + *FRICTION + *CONTACT PAIR, TYPE=NODE TO SURFACE
       nl erosion          → **SW EROSION (넘은 요소를 풀이 중에 지움)
       nl controls         → **SW CONTROLS · **SW SOLVER
       nl remesh           → **SW REMESH (2D·3D, 격자 찌그러지면 멈춤 → 일꾼이 재격자 뒤 이어 풂)
       nl move             → 스텝 N 안에 **SW RIGID MOVE (스텝 계획은 femstep.js 의 step 명령)
   - 결과 글: nl status · nl hist · nl node · nl contact · nl quality · nl removed · nl files. 파일은 결과 보관함(SWOut)에 모두 둠.
   규칙(46번): eval·동적 import 없음. 화면 창 열지 않음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);
  const ERR = (ko, en) => new Error(T(ko, en));
  const BASE = 'ext/fem/';
  const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
  const F = () => { if (!window.SWFem || !SWFem.model) throw ERR('FEM 이 아직 준비되지 않았습니다', 'FEM not ready yet'); return SWFem; };
  const key = s => String(s).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase() || 'X';
  const g6 = v => (v == null || !isFinite(v) ? '-' : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? (+v).toExponential(4) : String(+(+v).toPrecision(6)));
  const num = (v, what) => { const x = Number(v); if (v == null || v === '' || !isFinite(x)) throw ERR(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`); return x; };
  const vec = (v, what, d) => { if (v == null || v === '') { if (d) return d; throw ERR(`${what}: x,y,z 를 넣으십시오`, `${what}: give x,y,z`); } const f = String(v).split(',').map(Number); if (f.length !== 3 || f.some(x => !isFinite(x))) throw ERR(`${what}: x,y,z 꼴 (예 0,0,1)`, `${what}: write x,y,z (e.g. 0,0,1)`); return f; };
  const fx = v => String(+(+v).toPrecision(10));

  /* ── 정의 ── */
  const D0 = () => ({ rigid: [], tie: [], contact: [], moves: [], ero: null, ctl: {}, remesh: null });
  const S = () => { const M = F().model(); if (!M.nl || typeof M.nl !== 'object') M.nl = D0(); const d = M.nl; ['rigid', 'tie', 'contact', 'moves'].forEach(k => { if (!Array.isArray(d[k])) d[k] = []; }); if (!d.ctl) d.ctl = {}; return d; };
  const save = () => { try { F().saveModel && F().saveModel(); } catch (e) { } };
  const names = () => { const d = S(); return [...d.rigid, ...d.tie, ...d.contact].map(x => x.name.toUpperCase()); };
  const newName = (nm, pre) => { const have = new Set(names()); if (nm) { nm = key(nm); if (have.has(nm)) throw ERR(`이름이 이미 있습니다: ${nm} (nl delete ${nm})`, `name exists: ${nm}`); return nm; } let i = 1; while (have.has(pre + i)) i++; return pre + i; };
  const fric = s => { s = String(s == null ? '' : s).toLowerCase(); if (!s || s === 'none' || s === '0') return 'NONE'; if (s === 'stick' || s === 'rough') return 'STICK'; if (/^m[\d.]+$/.test(s)) return s.toUpperCase(); num(s, 'fric'); return s; };

  /* ── .inp 줄 (fem.js buildInp 가 첫 *STEP 바로 앞에서 부름) ── ctx = { surf(nm)→{faces,nodes}, nodes(nm)→[번호], sname, is2, wrap } */
  function inpLines(ctx) {
    const d = S(), L = [], made = new Set(), W = ctx.wrap;
    if (!d.rigid.length && !d.tie.length && !d.contact.length && !d.ero && !Object.keys(d.ctl).length && !d.remesh) return L;
    L.push('** ---- 비선형·접촉 / nonlinear & contact (femnl.js 167번, 솔버 swnl = cae-library MOD-013) ----');
    const surf = nm => { const s = 'NLS_' + key(nm); if (made.has(s)) return s; const r = ctx.surf(nm); if (!r.faces.length) throw ERR(`${nm}: 겉면이 없습니다`, `${nm}: no outer faces`); L.push(`*SURFACE, TYPE=ELEMENT, NAME=${s}`, ...r.faces); made.add(s); return s; };
    d.rigid.forEach(r => { const ns = 'NLN_' + key(r.name), ids = ctx.nodes(r.slave); if (!ids.length) throw ERR(`${r.name}: 상대 절점이 없습니다 (${r.slave})`, `${r.name}: no slave nodes (${r.slave})`);
      L.push(`** ${r.name}: ${T('강체', 'rigid')} ${r.type} ↔ ${r.slave} (${ids.length} ${T('절점', 'nodes')}) — CalculiX ${T('는 이 줄을 주석으로 읽음 (강체 면 없음)', 'reads this as a comment (no rigid die)')}`, `*NSET, NSET=${ns}`, ...W(ids));
      const tail = `, NAME=${key(r.name)}, SLAVE=${ns}` + (r.fric && r.fric !== 'NONE' ? `, FRICTION=${r.fric}` : '') + (r.kp ? `, PENALTY=${r.kp}` : '');
      if (r.type === 'plane') L.push('**SW RIGID PLANE' + tail, [...r.p, ...r.n, ...r.d].map(fx).join(', '));
      else L.push('**SW RIGID CYLINDER' + tail, [...r.p, ...r.a, r.r, r.side, ...r.d].map(fx).join(', ')); });
    d.tie.forEach(t => { const a = surf(t.slave), b = surf(t.master); L.push(`*TIE, NAME=${key(t.name)}${t.tol ? ', POSITION TOLERANCE=' + t.tol : ''}`, `${a}, ${b}`); });
    d.contact.forEach(c => { const a = surf(c.slave), b = surf(c.master), it = 'NLI_' + key(c.name);
      L.push(`*SURFACE INTERACTION, NAME=${it}`, '*SURFACE BEHAVIOR, PRESSURE-OVERCLOSURE=LINEAR', `${c.kn || ctx.kauto || 1e5}, 0., 0.`);
      if (c.stick) L.push('*FRICTION, ROUGH'); else if (c.mu > 0) L.push('*FRICTION', `${c.mu}, ${c.kt || +((c.kn || ctx.kauto || 1e5) / 10).toPrecision(3)}`);
      L.push(`*CONTACT PAIR, INTERACTION=${it}, TYPE=NODE TO SURFACE${c.adjust ? ', ADJUST=' + c.adjust : ''}`, `${a}, ${b}`); });
    if (d.ero) L.push(`**SW EROSION${d.ero.peeq ? ', PEEQ=' + d.ero.peeq : ''}${d.ero.mises ? ', MISES=' + d.ero.mises : ''}`);
    if (d.ctl.maxit || d.ctl.rtol) L.push(`**SW CONTROLS${d.ctl.maxit ? ', MAXIT=' + d.ctl.maxit : ''}${d.ctl.rtol ? ', RTOL=' + d.ctl.rtol : ''}`);
    if (d.ctl.solver) L.push(`**SW SOLVER, TYPE=${d.ctl.solver.toUpperCase()}`);
    if (d.ctl.fbar) L.push(`**SW FBAR${d.ctl.fbar === 'off' ? ', OFF' : ''}`);
    if (d.remesh) { if (!ctx.is2 && (d.tie.length || d.contact.length)) L.push('** 재격자 / remesh: 3D 는 한 덩어리 + 강체 금형만 — 파트끼리 Tie·접촉이 있어 뺐습니다 (기획 167번 §5)'); else L.push(`**SW REMESH${d.remesh.minj ? ', MINJ=' + d.remesh.minj : ''}${d.remesh.maxang ? ', MAXANG=' + d.remesh.maxang : ''}${d.remesh.at ? ', AT=' + d.remesh.at : ''}${d.remesh.h ? ', H=' + d.remesh.h : ''}`); }
    return L;
  }
  /* 풀기 직전 .inp 고치기: 스텝 N 안에 **SW RIGID MOVE 넣기 (스텝은 fem.js solveInput·femstep.js 가 펼친 뒤) */
  function post(text) {
    const d = S(); if (!d.moves.length) return text;
    const L = text.split('\n'), out = []; let k = 0;
    for (const l of L) { if (/^\s*\*END STEP/i.test(l)) { d.moves.filter(m => m.step === k).forEach(m => out.push(`**SW RIGID MOVE, NAME=${key(m.rigid)}, D=${m.d.map(fx).join(' ')}`)); }
      if (/^\s*\*STEP\b/i.test(l)) k++; out.push(l); }
    return out.join('\n');
  }

  /* ── 풀기 (fem.js solveWeb 이 부름) → { frd, json } ── */
  let LAST = null;   // { code, files: Map, segs, log, ms, at }
  function solve(inp, LJ) {
    if (/^\s*\*SHELL SECTION/im.test(inp.text)) return Promise.resolve({ err: T('비선형 솔버(swnl)는 쉘을 아직 못 풉니다 — 고체(3D)·2D 격자로, 또는 「내 PC」 CalculiX 로', 'nonlinear solver (swnl) has no shells yet — use a solid / 2D mesh, or CalculiX on My PC') });
    const d = S(), rem = d.remesh && /^\s*\*\*SW REMESH/im.test(inp.text) ? { max: d.remesh.max || 5, h: d.remesh.h || 0 } : null;
    return new Promise(res => { let w; try { w = new Worker(new URL(BASE + 'swnl_worker.js' + VERQ, location.href).href); } catch (e) { return res({ err: T('이 브라우저는 일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message }); }
      const sab = LJ && typeof SharedArrayBuffer === 'function' && self.crossOriginIsolated ? new SharedArrayBuffer(8) : null, I = sab && new Int32Array(sab); let ids = null;
      if (LJ) { LJ.act.stop = () => { w.terminate(); res({ err: T('사용자가 멈췄습니다', 'stopped by user') }); }; if (I) { LJ.act.pause = () => Atomics.store(I, 0, 1); LJ.act.resume = () => { Atomics.store(I, 0, 0); Atomics.notify(I, 0); }; } LJ.stage = T('뉴턴 반복', 'Newton iterations');
        ids = []; let on = false; for (const l of inp.text.split('\n')) { if (l[0] === '*') { if (l[1] !== '*') on = /^\*NODE\s*(,|$)/i.test(l) && !/^\*NODE\s*(PRINT|FILE|OUTPUT)/i.test(l); } else if (on && l.trim()) ids.push(parseInt(l, 10)); }
        LJ.values = () => { const p = LJ.pts[LJ.pts.length - 1]; return p ? [[T('스텝·증분', 'Step · inc'), `${p.step} · ${p.inc}`], [T('시간', 'Time'), SWLive.num(p.x) + ' / ' + SWLive.num(p.tt)], [T('뉴턴 반복', 'Newton'), String(p.it)], [T('다음 증분', 'Next Δt'), SWLive.num(p.dt)], [T('내부 에너지', 'Internal E'), SWLive.num(p.ie)], [T('최대 변위', 'Max disp.'), SWLive.num(p.um) + ' mm']] : []; }; }
      w.onmessage = async e => { if (e.data.log1) { if (LJ) LJ.log(e.data.log1); return; }
        if (e.data.inc) { if (!LJ) return; const m = e.data.inc, u = e.data.u, n = e.data.ndf; let um = 0; for (let i = 0; i < u.length; i += n) um = Math.max(um, Math.hypot(u[i], u[i + 1] || 0, n > 2 ? u[i + 2] : 0)); LJ.pct = m[2] ? m[1] / m[2] : 0; LJ.point({ inc: m[0], x: m[1], tt: m[2], dt: m[3], it: m[4], ie: m[5], we: m[6], step: m[7], y: m[5], um }); try { if (ids && u.length === ids.length * n) SWFem.liveU(ids, u, n); } catch (x) { } return; }
        w.terminate(); const r = e.data; if (r.err) return res({ err: 'swnl: ' + r.err + (/(CP[SE]8|CAX8|S[48]R?)\b/.test(r.err) ? ' — 비선형 솔버는 1차 사각형(CPS4·CPE4·CAX4)까지 풉니다: 요소 차수를 1차로 하거나 mesh elem tri 뒤 격자를 다시 만드십시오 / use 1st-order quads or mesh elem tri' : '') });
        const files = new Map(r.files); LAST = { code: r.code, files, segs: r.segs, log: r.log, ms: r.ms, at: new Date().toISOString(), name: inp.name };
        files.set('swnl_log.txt', r.log);
        if (window.SWOut && SWOut.put) { for (const [k, v] of files) { try { await SWOut.put('nl_' + k, v, { kind: 'result', note: T('비선형 swnl', 'nonlinear swnl') }); } catch (x) { } } }
        const frd = files.get('result.frd'); if (!frd) return res({ err: T('swnl 결과 .frd 가 없습니다 — ', 'swnl wrote no .frd — ') + String(r.log).slice(-400) });
        res({ frd, json: JSON.stringify(json()), mem: r.mem }); };
      w.onerror = e => { w.terminate(); res({ err: T('브라우저 메모리가 모자라거나 일꾼이 멈췄습니다 — 격자를 줄이거나 내 PC 로', 'browser ran out of memory or the worker stopped') + (e.message ? ' (' + e.message + ')' : '') }); };
      w.postMessage({ wasm: new URL(BASE + 'swnl.wasm' + VERQ, location.href).href, text: inp.text, remesh: rem, ctl: sab }); });
  }
  const csv = t => { const L = String(t || '').trim().split('\n').filter(l => l && l[0] !== '#'); if (!L.length) return { h: [], rows: [] }; const h = L[0].split(',').map(s => s.trim()); return { h, rows: L.slice(1).map(l => { const v = l.split(','), o = {}; h.forEach((k, i) => { o[k] = +v[i]; }); return o; }) }; };
  const stat = () => { try { return JSON.parse((LAST && LAST.files.get('status.json')) || '{}'); } catch (e) { return {}; } };
  function json() {   // fem.js LASTJ 꼴 (femstep.js energy 가 읽음): ie·we·steps[{step,time,ie,we,umax,elems,removed}]·eq·iter — we = 바깥 일 전부(하중·받침 wl + 금형·접촉 wc)
    const H = csv(LAST.files.get('hist.csv')).rows, st = stat(), sm = String(LAST.files.get('summary.txt') || ''), m = /eq (\d+)/.exec(sm), it = /newton (\d+)/.exec(sm);
    const last = new Map(); H.forEach(r => last.set(r.step, r)); const ne = +st.elements || 0;
    const steps = [...last.values()].map(r => ({ step: r.step, time: r.time, ie: r.ie, we: r.we + r.wc, wl: r.we, wc: r.wc, bal: r.bal, umax: r.umax, mises: r.mises_max, peeq: r.peeq_max, minJ: r.minJ, ncont: r.ncont, elems: ne - r.nkilled, removed: r.nkilled }));
    const z = H[H.length - 1] || {};
    return { solver: 'swnl', state: st.state, reason: st.reason, ie: z.ie, we: (z.we || 0) + (z.wc || 0), wl: z.we, wc: z.wc, steps, eq: m ? +m[1] : undefined, iter: it ? +it[1] : undefined, segs: LAST.segs };
  }
  const need = () => { if (!LAST) throw ERR('비선형 풀이 결과가 없습니다 — analysis type nonlinear → analysis solve 먼저 (브라우저)', 'no nonlinear result — analysis type nonlinear, then analysis solve (browser)'); return LAST; };
  const table = (h, rows) => [h.join('\t'), ...rows.map(r => r.map(v => (typeof v === 'number' ? g6(v) : v)).join('\t'))].join('\n');
  /* .frd 를 증분마다 나눠 절점 값 꺼내기 (DISP 3 · STRESS 6 → Mises · PE 1) */
  function frdNode(frd, id) {
    const out = []; let cur = null, blk = '', row = 0; const want = +id;
    for (const l of frd.split('\n')) {
      if (/^\s*100CL/.test(l)) { const t = l.trim().split(/\s+/); cur = { time: +t[2], u: null, s: null, pe: null }; out.push(cur); blk = ''; continue; }
      const m = /^\s*-4\s+(\S+)/.exec(l); if (m) { blk = m[1].toUpperCase(); continue; }
      if (/^\s*-3/.test(l)) { blk = ''; continue; }
      if (!cur || !blk || !/^ -1/.test(l)) continue;
      const n = +l.slice(3, 13); if (n !== want) continue; const v = []; for (let k = 13; k + 12 <= l.length; k += 12) v.push(+l.slice(k, k + 12));
      if (blk === 'DISP') cur.u = v; else if (blk === 'STRESS') cur.s = v; else if (blk === 'PE') cur.pe = v[0]; row++; }
    return out.filter(o => o.u || o.s);
  }
  const mises = s => (s ? Math.sqrt(0.5 * ((s[0] - s[1]) ** 2 + (s[1] - s[2]) ** 2 + (s[2] - s[0]) ** 2) + 3 * (s[3] ** 2 + s[4] ** 2 + s[5] ** 2)) : NaN);

  window.SWFemNL = { inpLines, post, solve, def: () => S(), last: () => LAST, json: () => (LAST ? json() : null), frdNode };

  if (!window.SW || !SW.defCommand) return;
  const show = () => { const d = S(), o = [];
    d.rigid.forEach(r => o.push(`${r.name}\t${T('강체', 'rigid')} ${r.type}\t${r.slave}\t` + (r.type === 'plane' ? `p ${r.p} n ${r.n}` : `p ${r.p} a ${r.a} r ${r.r} side ${r.side}`) + ` d ${r.d}${r.fric !== 'NONE' ? ' fric ' + r.fric : ''}`));
    d.moves.forEach(m => o.push(`  ${T('스텝', 'step')} ${m.step}: ${m.rigid} d ${m.d}`));
    d.tie.forEach(t => o.push(`${t.name}\tTie\t${t.slave} → ${t.master}${t.tol ? ' tol ' + t.tol : ''}`));
    d.contact.forEach(c => o.push(`${c.name}\t${T('접촉', 'contact')}\t${c.slave} → ${c.master}\tkn ${c.kn || T('자동', 'auto')}${c.stick ? ' stick' : c.mu ? ' μ ' + c.mu : ''}`));
    if (d.ero) o.push(`erosion\t${d.ero.peeq ? 'PEEQ ≥ ' + d.ero.peeq : ''} ${d.ero.mises ? 'Mises ≥ ' + d.ero.mises : ''}`);
    if (Object.keys(d.ctl).length) o.push(`controls\t${JSON.stringify(d.ctl)}`);
    if (d.remesh) o.push(`remesh\t${JSON.stringify(d.remesh)}`);
    return o.length ? o.join('\n') : T('비선형 정의가 없습니다 — nl rigid · nl tie · nl contact · nl erosion', 'no nonlinear definitions — nl rigid · nl tie · nl contact · nl erosion'); };

  SW.defCommand('nl', '비선형', 'list | rigid plane|cyl [이름] slave:<파트|세트> p: n:|a: r: d: [fric:μ|stick|m0.3] | move <강체> step:N d: | tie [이름] slave: master: [tol:] | contact [이름] slave: master: [mu:] [kn:] [stick] | erosion peeq: mises:|off | controls maxit: rtol: solver: fbar: | remesh [h:] [minj:] [maxang:] [max:]|off | delete <이름> | status | hist [열…] | node <번호> | contact | quality | removed | files | log',
    ['비선형·접촉 정의와 결과 글(브라우저 Rust swnl): 강체 금형·Tie·면 접촉(마찰)·침식·풀이 설정·2D 재격자, 결과는 스텝·증분별 표(hist)·절점 이력(node)·접촉 수·격자 품질·지운 요소. 스텝 계획(하중 빼기·요소 지우기)은 step 명령, 에너지는 energy',
      'Nonlinear & contact definitions and text results (browser Rust swnl): rigid dies, tie, surface contact (friction), erosion, controls, 2D/3D remesh; results per step/increment (hist), node history (node), contact count, mesh quality, removed elements. Step plans: step command; energy: energy'], async o => {
      const P = o.pos, kv = o.kv, sub = String(P[0] || 'list').toLowerCase(), d = S();
      const touched = () => { save(); return null; };
      if (sub === 'list' || sub === '목록') return { text: show() };
      if (sub === 'rigid' || sub === '강체') {
        const ty = String(P[1] || '').toLowerCase(), cyl = /^cyl/.test(ty); if (!cyl && ty !== 'plane') throw ERR('nl rigid plane|cyl …', 'nl rigid plane|cyl …');
        if (!kv.slave) throw ERR('slave:<파트 이름|세트 이름> 이 필요합니다 (금형에 닿는 쪽)', 'slave:<part|set> is required (the body touching the die)');
        const r = { name: newName(P[2], 'DIE'), type: cyl ? 'cyl' : 'plane', slave: String(kv.slave), p: vec(kv.p, 'p'), d: vec(kv.d, 'd', [0, 0, 0]), fric: fric(kv.fric), kp: kv.penalty != null ? num(kv.penalty, 'penalty') : 0 };
        if (cyl) { r.a = vec(kv.a, 'a', [0, 0, 1]); r.r = num(kv.r, 'r'); r.side = kv.side != null ? (num(kv.side, 'side') < 0 ? -1 : 1) : 1; } else r.n = vec(kv.n, 'n');
        d.rigid.push(r); touched();
        return { text: T(`강체 ${r.type} ${r.name}: ${r.slave} 와 접촉, 스텝 1 동안 ${r.d} 만큼 움직임${r.fric !== 'NONE' ? ' · 마찰 ' + r.fric : ''} — 다음 스텝 움직임은 nl move ${r.name} step:2 d:…`, `rigid ${r.type} ${r.name}: contacts ${r.slave}, moves ${r.d} during step 1 — later steps: nl move ${r.name} step:2 d:…`) };
      }
      if (sub === 'move' || sub === '움직임') { const nm = key(P[1] || ''); if (!d.rigid.some(r => key(r.name) === nm)) throw ERR(`강체 없음: ${P[1]} — nl list`, `no rigid ${P[1]}`);
        const st = Math.round(num(kv.step, 'step')); if (st < 1) throw ERR('step:2 이상 (스텝 1 은 nl rigid 의 d:)', 'step:2 or more'); const dd = vec(kv.d, 'd');
        if (st === 1) { d.rigid.find(r => key(r.name) === nm).d = dd; } else { d.moves = d.moves.filter(m => !(key(m.rigid) === nm && m.step === st)); d.moves.push({ rigid: nm, step: st, d: dd }); }
        touched(); return { text: T(`${nm}: 스텝 ${st} 동안 ${dd} 더 움직임 (스텝 수는 step 명령으로)`, `${nm}: moves ${dd} more during step ${st} (steps: step command)`) }; }
      if (sub === 'tie' || sub === '묶음') { if (!kv.slave || !kv.master) throw ERR('nl tie [이름] slave:<파트|세트> master:<파트|세트> [tol:mm]', 'nl tie [name] slave: master: [tol:]');
        const t = { name: newName(P[1], 'TIE'), slave: String(kv.slave), master: String(kv.master), tol: kv.tol != null ? num(kv.tol, 'tol') : 0 }; d.tie.push(t); touched();
        return { text: T(`Tie ${t.name}: ${t.slave} 겉면 절점을 ${t.master} 겉면에 붙임 (거리 ${t.tol || '자동 0.5×요소 크기'} 안)`, `tie ${t.name}: ${t.slave} surface nodes glued to ${t.master} (within ${t.tol || 'auto 0.5×element size'})`) }; }
      if (sub === 'contact' || sub === '접촉') {
        if (!kv.slave && !kv.master) { const L = need(), H = csv(L.files.get('hist.csv')).rows; if (!H.length) throw ERR('hist.csv 가 비었습니다', 'empty hist.csv');
          return { text: T('스텝·증분별 접촉 절점 수 (강체 + 접촉 쌍)\n', 'contact nodes per step/increment (rigid + pairs)\n') + table(['step', 'inc', 'time', 'ncont', 'wc(mJ)'], H.map(r => [r.step, r.inc, r.time, r.ncont, r.wc])) }; }
        if (!kv.slave || !kv.master) throw ERR('nl contact [이름] slave:<파트|세트> master:<파트|세트> [mu:0.2] [kn:N/mm³] [stick]', 'nl contact [name] slave: master: [mu:] [kn:] [stick]');
        const c = { name: newName(P[1], 'CP'), slave: String(kv.slave), master: String(kv.master), mu: kv.mu != null ? num(kv.mu, 'mu') : 0, kn: kv.kn != null ? num(kv.kn, 'kn') : 0, kt: kv.kt != null ? num(kv.kt, 'kt') : 0, stick: P.slice(2).some(x => /^stick|rough$/i.test(x)) || /^(1|true|yes)$/i.test(String(kv.stick || '')) };
        d.contact.push(c); touched();
        return { text: T(`접촉 ${c.name}: ${c.slave}(절점) → ${c.master}(면)${c.stick ? ' · 붙음(미끄럼 없음)' : c.mu ? ' · 마찰 μ ' + c.mu : ' · 마찰 없음'} · 벌칙 ${c.kn || '자동(100·G/요소 크기)'}`, `contact ${c.name}: ${c.slave} (nodes) → ${c.master} (faces)${c.stick ? ' · stick' : c.mu ? ' · μ ' + c.mu : ' · frictionless'} · penalty ${c.kn || 'auto'}`) }; }
      if (sub === 'erosion' || sub === '침식') { if (/^off|끔$/i.test(P[1] || '')) { d.ero = null; touched(); return { text: T('침식 끔', 'erosion off') }; }
        const e = { peeq: kv.peeq != null ? num(kv.peeq, 'peeq') : 0, mises: kv.mises != null ? num(kv.mises, 'mises') : 0 }; if (!e.peeq && !e.mises) throw ERR('nl erosion peeq:0.5 [mises:MPa] | off', 'nl erosion peeq:0.5 [mises:MPa] | off');
        d.ero = e; touched(); return { text: T(`침식: 요소 평균 ${e.peeq ? '소성 변형률 ≥ ' + e.peeq : ''}${e.peeq && e.mises ? ' 또는 ' : ''}${e.mises ? 'Mises ≥ ' + e.mises + ' MPa' : ''} 이면 그 증분 뒤 지움 (nl removed 로 확인)`, `erosion: element mean ${e.peeq ? 'PEEQ ≥ ' + e.peeq : ''}${e.mises ? ' Mises ≥ ' + e.mises : ''} → removed after that increment`) }; }
      if (sub === 'controls' || sub === '설정') { const c = d.ctl; if (kv.maxit != null) c.maxit = Math.max(2, Math.round(num(kv.maxit, 'maxit'))); if (kv.rtol != null) c.rtol = num(kv.rtol, 'rtol');
        if (kv.solver != null) { const s = String(kv.solver).toLowerCase(); if (!['auto', 'cholesky', 'lu'].includes(s)) throw ERR('solver:auto|cholesky|lu', 'solver:auto|cholesky|lu'); c.solver = s === 'auto' ? undefined : s; }
        if (kv.fbar != null) c.fbar = /^(off|0|no)$/i.test(kv.fbar) ? 'off' : 'on'; Object.keys(c).forEach(k => c[k] == null && delete c[k]); touched();
        return { text: T('풀이 설정: ', 'controls: ') + (JSON.stringify(c) === '{}' ? T('기본 (반복 25 · 잔차 1e-6 · 자동 솔버)', 'default (maxit 25 · rtol 1e-6 · auto)') : JSON.stringify(c)) + T(' — 증분 크기·한도는 analysis opt (inc·incmin·incmax·nmax)', ' — increment sizes: analysis options') }; }
      if (sub === 'remesh' || sub === '재격자') { if (/^off|끔$/i.test(P[1] || '')) { d.remesh = null; touched(); return { text: T('재격자 끔', 'remesh off') }; }
        const r = { h: kv.h != null ? num(kv.h, 'h') : 0, minj: kv.minj != null ? num(kv.minj, 'minj') : 0, maxang: kv.maxang != null ? num(kv.maxang, 'maxang') : 0, at: kv.at != null ? num(kv.at, 'at') : 0, max: kv.max != null ? Math.round(num(kv.max, 'max')) : 5 };
        d.remesh = r; touched(); return { text: T(`재격자: 격자가 찌그러지면(최소 자코비안 ${r.minj || 0.3}·최대 각 ${r.maxang || 160}°, 3D 는 이면각·시작 품질 기준) 멈추고 새 격자(크기 ${r.h || "자동"})로 상태를 옮겨 이어 풂, 최대 ${r.max}번. 2D = 사각형·삼각형 다시 나눔, 3D = 겉면을 뽑아 FEM 격자기로 사면체를 다시 채움(한 덩어리 + 강체 금형, 지운 요소는 빠짐)`, `remesh: stop when distorted, remesh (h ${r.h || "auto"}), map state, continue — up to ${r.max} times. 2D quads/tris; 3D: outer surface → femmesh tets (one body + rigid dies; removed elements are dropped)`) }; }
      if (sub === 'delete' || sub === '지우기') { const nm = key(P[1] || ''); let n = 0; ['rigid', 'tie', 'contact'].forEach(k => { const b = d[k].length; d[k] = d[k].filter(x => key(x.name) !== nm); n += b - d[k].length; }); d.moves = d.moves.filter(m => key(m.rigid) !== nm);
        if (/^all|전부$/i.test(P[1] || '')) { F().model().nl = D0(); n = 1; } if (!n) throw ERR(`없음: ${P[1]} — nl list`, `not found: ${P[1]}`); touched(); return { text: T('지웠습니다 — ', 'deleted — ') + show() }; }
      // ── 결과 ──
      const L = need();
      if (sub === 'status' || sub === '상태') { const st = stat(), J = json();
        return { text: [T(`swnl ${st.state || '?'} (${st.reason || ''}) · 시각 ${st.time}/${st.time_end} · 증분 ${st.increments} · 절점 ${st.nodes} 요소 ${st.elements}${L.segs > 1 ? ' · 재격자 구간 ' + L.segs : ''} · ${(L.ms / 1000).toFixed(1)} 초`, `swnl ${st.state || '?'} (${st.reason || ''}) · t ${st.time}/${st.time_end} · ${st.increments} incs · ${st.nodes} nodes ${st.elements} elems${L.segs > 1 ? ' · segments ' + L.segs : ''} · ${(L.ms / 1000).toFixed(1)} s`),
          T(`격자 품질(끝): 최소 자코비안 ${st.mesh_minJ} · 최대 각/변 비 ${st.mesh_maxAngle} (요소 ${st.worst_elem})`, `mesh (end): min J ${st.mesh_minJ} · max angle/aspect ${st.mesh_maxAngle} (elem ${st.worst_elem})`),
          table(['step', 'time', 'umax', 'mises', 'peeq', 'ie', 'we', 'wc', 'bal', 'ncont', 'removed'], J.steps.map(s => [s.step, s.time, s.umax, s.mises, s.peeq, s.ie, s.we, s.wc, s.bal, s.ncont, s.removed])),
          T('자세히: nl hist · nl node <번호> · nl contact · nl quality · nl removed · energy · set <단계> 뒤 prnsol/get', 'more: nl hist · nl node <id> · nl contact · nl quality · nl removed · energy · set <stage> then prnsol/get')].join('\n') }; }
      if (sub === 'hist' || sub === '이력') { const C = csv(L.files.get('hist.csv')), hk = c => C.h.find(h => h.toLowerCase() === String(c).toLowerCase()), want = P.slice(1), cols = want.length ? ['step', 'inc', 'time', ...want.map(hk).filter(c => c && !['step', 'inc', 'time'].includes(c))] : C.h;
        const bad = want.filter(c => !hk(c)); if (bad.length) throw ERR(`열 없음: ${bad} — 있는 열: ${C.h.join(',')}`, `no column ${bad} — columns: ${C.h.join(',')}`);
        const sz = Math.max(1, Math.min(5000, +(kv.size || 200))), pg = Math.max(1, +(kv.page || 1)), n = Math.ceil(C.rows.length / sz) || 1;
        return { text: table(cols, C.rows.slice((pg - 1) * sz, pg * sz).map(r => cols.map(c => r[c]))) + (n > 1 ? `\n— ${pg}/${n} (page:${pg + 1})` : '') + T('\n파일: 보관함 nl_hist.csv', '\nfile: nl_hist.csv in the result store') }; }
      if (sub === 'node' || sub === '절점') { const id = Math.round(num(P[1], T('절점 번호', 'node id'))), R = frdNode(L.files.get('result.frd') || '', id); if (!R.length) throw ERR(`절점 ${id} 결과 없음 (.frd 번호 = .inp 번호)`, `no result for node ${id}`);
        return { text: T(`절점 ${id} 증분별 (변위 mm · 응력 MPa, 적분점 → 절점 평균)\n`, `node ${id} per increment (mm · MPa)\n`) + table(['time', 'ux', 'uy', 'uz', 'usum', 'mises', 'peeq'], R.map(r => { const u = r.u || [NaN, NaN, NaN]; return [r.time, u[0], u[1], u[2] || 0, Math.hypot(u[0], u[1], u[2] || 0), mises(r.s), r.pe == null ? '-' : r.pe]; })) }; }
      if (sub === 'quality' || sub === '품질') { const H = csv(L.files.get('hist.csv')).rows;
        return { text: T('증분별 격자 품질: minJ = 요소 최소 축척 자코비안(1 좋음, 0 이하 뒤집힘) · maxAR = 3D 변 길이 비 최대 / 2D 최대 내각\n', 'mesh quality per increment: minJ = min scaled Jacobian · maxAR = 3D max edge ratio / 2D max angle\n') + table(['step', 'inc', 'time', 'minJ', 'maxAR'], H.map(r => [r.step, r.inc, r.time, r.minJ, r.maxAR])) }; }
      if (sub === 'removed' || sub === '지운요소') { const t = L.files.get('removed.csv'); return { text: t ? t.trim() : T('지운 요소 없음', 'no removed elements') }; }
      if (sub === 'files' || sub === '파일') return { text: [...L.files.keys()].map(k => `nl_${k}\t${L.files.get(k).length} B`).join('\n') + T('\n읽기: result read nl_<이름>', '\nread: result read nl_<name>') };
      if (sub === 'log' || sub === '기록') return { text: String(L.log).split('\n').slice(-Math.max(5, +(kv.n || 60))).join('\n') };
      throw ERR('nl list|rigid|move|tie|contact|erosion|controls|remesh|delete|status|hist|node|quality|removed|files|log', 'nl list|rigid|move|tie|contact|erosion|controls|remesh|delete|status|hist|node|quality|removed|files|log');
    });
})();
