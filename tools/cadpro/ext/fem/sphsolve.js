/* SPH 충격·소성·파괴 + 유체(물·수지) 글 명령 `sph` (12/26, SPH·입자 모델 스레드; 0.2.0 유체)
   솔버 = starworks-cae-library MOD-023 swsph (Rust) 의 wasm(swsph.wasm, ss_alloc·ss_run·ss_out_ptr·ss_out_len·ss_free). 크롬 안에서 바로 풂.
   입자는 자체 cyl·block, 또는 particle(MOD-022) 이 만든 입자(`sph from particle`). */
(function () {
  'use strict';
  const T = (k, e) => ((window.SWLang && SWLang.get && SWLang.get() === 'en') || (localStorage.getItem('swcad.lang') === 'en') ? e : k);
  const BASE = (document.currentScript && document.currentScript.src) ? new URL('.', document.currentScript.src).href : 'ext/fem/';
  const LS = 'swcad.sph';
  const EX = {
    taylor: ['swsph | taylor_cu', 'tag taylor', 'dx 0.8e-3', 'mat 1 rho=8970 e=110e9 nu=0.3 sy=314e6', 'cyl part=1 mat=1 r=3.2e-3 h=32.4e-3 v=0,0,-227', 'wall n=0,0,1 d=0', 'run t=80e-6 hist=80'],
    bar: ['swsph | bar_1d', 'tag bar', 'dx 1e-3', 'mat 1 rho=8970 e=110e9 nu=0.3', 'block part=1 mat=1 lo=0,0,0 hi=4e-3,4e-3,32e-3 v=0,0,-10', 'wall n=0,0,1 d=0', 'wall n=1,0,0 d=0 sym', 'wall n=-1,0,0 d=-4e-3 sym', 'wall n=0,1,0 d=0 sym', 'wall n=0,-1,0 d=-4e-3 sym', 'run t=25e-6 hist=250'],
    dambreak: ['swsph | dambreak', 'tag dambreak', 'dx 1e-2', 'opt av=0.05,0 as=0 delta=0.1', 'fluid 1 rho=1000 c0=20 gamma=7', 'gravity 0,0,-9.81', 'block part=1 mat=1 lo=0,0,0 hi=0.1,0.03,0.2', 'hydrostatic zs=0.2', 'wall n=0,0,1 d=0 sym', 'wall n=1,0,0 d=0 sym', 'wall n=-1,0,0 d=-0.6 sym', 'wall n=0,1,0 d=0 sym', 'wall n=0,-1,0 d=-0.03 sym', 'run t=0.3 hist=60'],
    resin: ['swsph | resin_spread', 'tag resin', 'dx 1e-2', 'opt av=0.05,0 as=0 delta=0.1', 'fluid 1 rho=1000 c0=10 gamma=7 mu=10', 'gravity 0,0,-9.81', 'block part=1 mat=1 lo=0,0,0 hi=0.1,0.03,0.1', 'hydrostatic zs=0.1', 'wall n=0,0,1 d=0 noslip', 'wall n=1,0,0 d=0 sym', 'wall n=0,1,0 d=0 sym', 'wall n=0,-1,0 d=-0.03 sym', 'run t=2 hist=40'],
    spall: ['swsph | spall', 'tag spall', 'dx 0.2e-3', 'mat 1 rho=8970 e=110e9 nu=0.3 pcut=1.5e9', 'block part=1 mat=1 lo=0,0,0 hi=1e-3,1e-3,6e-3', 'block part=2 mat=1 lo=0,0,6e-3 hi=1e-3,1e-3,8e-3 v=0,0,-200', 'wall n=1,0,0 d=0 sym', 'wall n=-1,0,0 d=-1e-3 sym', 'wall n=0,1,0 d=0 sym', 'wall n=0,-1,0 d=-1e-3 sym', 'run t=2.5e-6 hist=50']
  };
  const ITEM = ['tag', 'dx', 'opt', 'mat', 'fluid', 'gravity', 'cyl', 'block', 'csv', 'hydrostatic', 'wall', 'run'];
  const HELP = T('sph (SPH 충격·소성·파괴, 크롬 안 Rust MOD-023 swsph): example taylor|bar|spall|dambreak|resin · new · dx <간격> · mat <id> rho= e= nu= [sy= hard= epsf= pcut=] [eos=mg c0= s= g0=] · fluid <id> rho= c0= [gamma=7] [mu=점성 Pa·s] (물·수지, 약압축 Tait) · gravity gx,gy,gz · hydrostatic zs=<수면 높이> (유체 처음 압력) · cyl part= mat= r= h= [c=] [v=vx,vy,vz] · block part= mat= lo= hi= [v=] · from particle [part= mat= v=] (particle run 이 낸 csv 입자) · wall n=nx,ny,nz d= [sym|noslip] · opt h=1.3 cfl=0.3 av=1,2 as=0.3 [delta=0.1 유체 밀도 확산] · run t=<끝 시간> · text · remove <낱말> · solve · info · get <키> · files · write [name=]. 단위 한 벌(m·s·kg·Pa)',
    'sph (SPH impact / plasticity / fracture + water·resin flow, in-browser Rust MOD-023 swsph): example taylor|bar|spall|dambreak|resin · new · dx · mat · fluid <id> rho= c0= [gamma=] [mu=] · gravity · hydrostatic zs= · cyl · block · from particle · wall [sym|noslip] · opt [delta=] · run t= · text · remove · solve · info · get <key> · files · write [name=]. One consistent unit set (m·s·kg·Pa)');
  const LIMITS = T('한계: h 고정, 평면 벽만(마찰 없음; 유체는 noslip 붙는 벽), 같은 소재 물체끼리는 붙음, 약압축 유체라 압력이 조금 출렁임(c0 ≥ 10×최대 속도), 벽 힘 열(wall1_force)은 낮게 나옴, 한 코어. 입자 수만 개 × 수천 스텝은 브라우저보다 PC 실행 파일(swsph)',
    'Limits: constant h, planar walls only (frictionless; noslip for fluids), same-material bodies stick, weakly compressible fluid so pressure ripples (c0 ≥ 10× max speed), wall1_force reads low, single core. Use the PC exe for tens of thousands of particles');
  let M = null, RES = null; const FILES = {};
  const load = () => { if (M) return M; try { const s = localStorage.getItem(LS); if (s) return (M = JSON.parse(s)); } catch (e) { } return (M = EX.taylor.slice()); };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(M)); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swsph.wasm', location.href).href); if (!r.ok) throw new Error(T('swsph.wasm 을 받지 못했습니다', 'cannot fetch swsph.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.ss_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.ss_run(p, b.length); X.ss_free(p, b.length); const o = new Uint8Array(X.memory.buffer, X.ss_out_ptr(), X.ss_out_len()); return new TextDecoder().decode(o.slice()); }
  function parse(rep) { const head = {}, headLines = [], files = {}; let cur = null;
    for (const l of rep.split('\n')) { if (l.startsWith('## file ')) { cur = l.slice(8).trim(); files[cur] = []; continue; } if (cur) { files[cur].push(l); continue; }
      if (l.startsWith('# ')) { headLines.push(l.slice(2)); l.slice(2).split(/\s+(?=\w+=)/).forEach(kv => { const i = kv.indexOf('='); if (i > 0) head[kv.slice(0, i).replace(/^.*\s/, '')] = kv.slice(i + 1); }); } }
    Object.keys(files).forEach(k => { files[k] = files[k].join('\n'); }); return { head, headLines, files }; }
  // 같은 열쇠 줄은 바꿈: tag·dx·opt·run 하나, mat 은 id 마다. 모양·벽은 더함
  const key = l => { const w = l.trim().split(/\s+/); const c = (w[0] || '').toLowerCase(); if (c === 'mat' || c === 'fluid') return 'mat ' + w[1]; if (['tag', 'dx', 'opt', 'run', 'gravity', 'hydrostatic'].includes(c)) return c; if (/^swsph/i.test(c)) return 'title'; return null; };
  const ORDER = ['title', 'tag', 'dx', 'opt', 'mat', 'fluid', 'gravity', 'cyl', 'block', 'csv', 'hydrostatic', 'wall', 'run'];
  const rank = l => { const c = /^swsph/i.test(l) ? 'title' : l.trim().split(/\s+/)[0].toLowerCase(); const i = ORDER.indexOf(c); return i < 0 ? 99 : i; };
  async function cmd(o) {
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase(), m = load();
    const raw = () => a.join(' ') + Object.keys(o.kv).map(x => ` ${x}=${o.kv[x]}`).join('');
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'taylor').toLowerCase(); if (!EX[w]) throw new Error('sph example taylor|bar|spall|dambreak|resin'); M = EX[w].slice(); RES = null; save(); return { text: T('예제 모델 — ', 'example model — ') + M.join(' | ') + T('\n다음: sph solve', '\nnext: sph solve') }; }
    if (sub === 'new' || sub === '새') { M = ['swsph | case', 'tag case']; RES = null; save(); return { text: T('새 SPH 모델. 다음: sph dx … → sph mat 1 … → sph cyl|block|from particle … → sph wall … → sph run t=… → sph solve', 'new SPH model. next: dx → mat → cyl|block|from particle → wall → run t= → solve') }; }
    if (sub === 'text' || sub === 'show' || sub === '글') return { text: m.join('\n') || T('(빈 모델)', '(empty)'), lines: m.length };
    if (sub === 'remove' || sub === '빼기') { const w = a.slice(1).join(' ').toLowerCase(); if (!w) throw new Error('sph remove <word…>'); const b = m.length; M = m.filter(l => !l.toLowerCase().startsWith(w)); if (M.length === b) throw new Error(T('그런 줄이 없습니다: ', 'no such line: ') + w); RES = null; save(); return { text: T(`${b - M.length}줄 뺌`, `removed ${b - M.length}`) }; }
    if (sub === 'from' || sub === '가져오기') {
      if (String(a[1] || '').toLowerCase() !== 'particle') throw new Error('sph from particle [part= mat= v=]');
      const R = window.SWParticle && SWParticle.result && SWParticle.result(); if (!R) throw new Error(T('먼저 particle … export csv → particle run', 'run particle … export csv first'));
      const nm = Object.keys(R.P.files).find(f => /\.csv$/i.test(f)); if (!nm) throw new Error(T('particle 모델에 export csv 줄이 없습니다 — particle export csv 넣고 particle run', 'no csv in the particle result — add particle export csv and run'));
      FILES[nm] = R.P.files[nm]; const line = `csv ${nm} part=${o.kv.part || 1} mat=${o.kv.mat || 1}` + (o.kv.v ? ` v=${o.kv.v}` : '');
      M = m.filter(l => !(l.startsWith('csv ' + nm))).concat([line]).sort((x, y) => rank(x) - rank(y)); RES = null; save();
      const n = FILES[nm].split('\n').length - 2; return { text: T(`입자 ${n}개(${nm})를 넣었습니다. dx 는 particle 의 dx 와 같게: sph dx …`, `${n} particles (${nm}) added. set sph dx to the particle spacing`), particles: n };
    }
    if (sub === 'solve' || sub === '풀기') {
      if (!m.some(l => /^run\s/i.test(l))) throw new Error(T('run t=<끝 시간> 줄이 없습니다', 'no run t=<end> line'));
      const emb = []; for (const l of m) { const w = l.trim().split(/\s+/); if (w[0].toLowerCase() === 'csv') { if (FILES[w[1]] == null) throw new Error(T(`${w[1]} 이 없습니다 — sph from particle 로 다시`, `${w[1]} missing — sph from particle again`)); emb.push('@file ' + w[1] + '\n' + FILES[w[1]] + '\n@end'); } }
      const t0 = performance.now(), rep = await run(m.join('\n') + '\n' + emb.join('\n') + '\n'); if (/^ERROR/.test(rep)) throw new Error(rep.split('\n')[0].replace(/^ERROR\s*/, '').trim());
      const P = parse(rep); RES = { rep, P, ms: performance.now() - t0 }; const H = P.head;
      return { text: P.headLines.filter(l => !/^title|^file=/.test(l)).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + '\n' + T('파일: ', 'files: ') + Object.keys(P.files).join(', '),
        particles: +(H.particles || 0), shortening: +H.shortening, widening: +H.widening, max_ep: +H.max_ep, damaged: +H.damaged, files: Object.keys(P.files) }; }
    const need = () => { if (!RES) throw new Error(T('먼저 sph solve', 'sph solve first')); return RES.P; };
    if (sub === 'info' || sub === '정보') { const P = need(); return { text: P.headLines.join('\n'), head: P.head }; }
    if (sub === 'get' || sub === '값') { const P = need(), k = a[1] || ''; if (!k || P.head[k] == null) throw new Error(T('sph get <키> — 키: ', 'sph get <key> — keys: ') + Object.keys(P.head).join(' ')); const v = P.head[k]; return { text: k + '=' + v, value: isFinite(+v) ? +v : v }; }
    if (sub === 'files' || sub === '파일') { const P = need(); return { text: Object.keys(P.files).map(k => `${k}  ${P.files[k].length} B  ${P.files[k].split('\n').length} lines`).join('\n'), files: Object.keys(P.files) }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = (o.kv.name || (m[0] || 'swsph | case').split('|').pop().trim() || 'case').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, tx, kind) => { const e = await SWOut.put(n2, tx, { kind, note: 'sph write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      await put(nm + '.sph', m.join('\n') + '\n', 'model'); for (const f of Object.keys(FILES)) if (m.some(l => l.trim().split(/\s+/)[1] === f)) await put(f, FILES[f], 'model');
      if (RES) { await put(nm + '_summary.txt', RES.P.headLines.join('\n') + '\n', 'result'); for (const f of Object.keys(RES.P.files)) await put(f, RES.P.files[f], 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', '), files: out.length }; }
    if (!ITEM.includes(sub)) throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
    const line = raw(), kk = key(line); let at = kk ? m.findIndex(l => key(l) === kk) : -1;
    if (at >= 0) m[at] = line; else { m.push(line); m.sort((x, y) => rank(x) - rank(y)); }
    M = m; RES = null; save();
    return { text: (at >= 0 ? T('바꿈: ', 'changed: ') : T('더함: ', 'added: ')) + line + T(` (모두 ${m.length}줄)`, ` (${m.length} lines)`) };
  }
  window.SWSph = { cmd, run, model: () => load(), result: () => RES };
  if (window.SW && SW.defCommand) SW.defCommand('sph', '입자충격', 'example taylor|bar|spall|dambreak|resin | new | dx | mat | fluid | gravity | hydrostatic | cyl | block | from particle | wall [sym|noslip] | opt | run t= | text | remove <w> | solve | info | get <key> | files | write [name=]',
    ['SPH 충격·소성·파괴와 물·수지 유동 풀기(크롬 안 Rust swsph): 막대 충돌·판 충돌 스폴·낙하·댐 붕괴·고점도 수지 퍼짐. 입자는 원통·상자 또는 particle 로 만든 솔리드 채움. e.g. sph example taylor → sph solve → sph get shortening',
      'SPH impact / plasticity / fracture and water·resin flow solver (in-browser Rust swsph): rod impact, plate-impact spall, drops, dam break, viscous resin spreading. Particles from cyl/block or particle fills. e.g. sph example taylor → sph solve → sph get shortening'], o => cmd(o));
})();
