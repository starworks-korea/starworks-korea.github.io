/* 복합재 파괴·에너지 흡수 글 명령 — frac …  (flowrtm.js 를 틀로, 12/26, 대표님 "복합소재 솔버도 올려")
   솔버 = starworks-cae-library MOD-018 swfrac (Rust) 의 wasm(swfrac.wasm, fr_alloc·fr_run·fr_out_ptr·fr_out_len·fr_free). 크롬 안에서 바로 풂(한 스레드).
   세 길: *DCB (모드 I 박리 한 팔) · *SPECIMEN TYPE=DCB|ENF|MMB (혼합 모드 박리) · *OHT/*LAYUP (플라이 점진 손상: 구멍 판·무노치 띠, 인장·압축).
   모델 = 솔버 입력 글(.frac 줄) 그 자체. 명령은 줄을 더하거나 바꿈 → write 로 파일, read 로 다시 읽기.
   경고: 결과는 설계값이 아님, 경향 비교용 — solve 답·summary 답에 늘 붙임(솔버 보고서 맨 앞 ## warning).
   규칙(46번): eval·동적 import 없음, 화면 창 없음(글 전용). */
(function () {
  'use strict';
  const KO = () => !(window.SWLang && SWLang.lang === 'en'), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[?#].*$/, '').replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.frac';
  const WARN = () => T('⚠ 설계값 아님, 경향 비교용 — 플라이 손상 강도는 시험과 −6~+15 %(권장 세트), 계수는 시편 하나로 맞춤. 박리(DCB·ENF·MMB)는 파괴역학 정해와 4 % 안.',
    '⚠ NOT design values, trends/comparisons only — ply-damage strengths −6..+15 % vs tests (recommended set), coefficients fitted on one coupon. Delamination (DCB/ENF/MMB) within 4 % of LEFM.');
  // 예제 = 해석 창고 modules/MOD-018_swfrac/verification 의 입력 (문헌 시험값 비교 포함)
  const EX = {
    dcb: ['** DCB 모드 I — T300/977-2 (0)24, Camanho·Dávila 2002 NASA/TM-2002-211737', '*DCB, L=150, B=20, H=1.98, A0=55', '*MESH, DX=0.25, NY=4', '*ELASTIC, E1=150000, E2=11000, G12=6000, NU12=0.25', '*COHESIVE, K=1e5, T=45, GIC=0.268', '*STEP, DMAX=10, INC=1000', '*OUTPUT, EVERY=50', '*COMPARE, EXP_PMAX=62.52, REF_PMAX=63.11'],
    mmb: ['** MMB 혼합 모드 50 % — AS4/PEEK, Camanho·Dávila 2002 표 2~5', '*SPECIMEN, TYPE=MMB, L=51, B=25.4, H=1.56, A0=34.1, C=44.4', '*ELASTIC, E1=122700, E2=10100, G12=5500, NU12=0.25', '*COHESIVE, K=1e6, T=80, S=100, GIC=0.969, GIIC=1.719, ETA=2.284', '*MESH, DX=0.25, NY=4', '*STEP, DMAX=6, INC=800', '*COMPARE, EXP_PMAX=275.35, REF_PMAX=236.60'],
    enf: ['** ENF 모드 II — AS4/PEEK, Camanho·Dávila 2002', '*SPECIMEN, TYPE=ENF, L=51, B=25.4, H=1.56, A0=39.3', '*ELASTIC, E1=122700, E2=10100, G12=5500, NU12=0.25', '*COHESIVE, K=1e6, T=80, S=100, GIC=0.969, GIIC=1.719, ETA=2.284', '*MESH, DX=0.25, NY=4', '*STEP, DMAX=6, INC=800'],
    strip: ['** IM7/8552 [90/0/±45]3s 무노치 띠 인장 (Camanho 2007, 시험 845.1 MPa)', '*OHT D=0 W=12 L=24', '*MESH H=0.5', '*SOFT EXP FXT=0.25 FGT=0.15', '*NONLOCAL R=0.5', '*COMPARE EXP=845.1'],
    oht: ['** IM7/8552 [90/0/±45]3s 구멍 판 인장 D=2 W=12 (Camanho 2007, 시험 555.7 MPa)', '*OHT D=2 W=12', '*LAYUP 90 0.25 0 0.25 45 0.25 -45 0.25', '*SOFT EXP FXT=0.25 FGT=0.15', '*NONLOCAL R=0.5', '*EXPLICIT SLOW=0.1', '*COMPARE EXP=555.7 REF=553.6'],
    comp: ['** IM7/8552 190 gsm [45/0/-45/90]2s 무노치 압축 (NCAMP CAM-RP-2009-015, 시험 599.5 MPa), LaRC03', '*OHT D=0 W=12 L=24', '*MESH H=0.5', '*LAYUP 45 0.25 0 0.25 -45 0.25 90 0.25', '*STRENGTH XC=1716 YT=136.7 SL=111.1', '*CRITERION LARC', '*LOAD COMP', '*SOFT EXP', '*COMPARE EXP=599.5'],
  };
  let M = null, RES = null;
  const load = () => { if (M) return M; try { const s = localStorage.getItem(LS); if (s) return (M = JSON.parse(s)); } catch (e) { } return (M = EX.dcb.slice()); };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(M)); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swfrac.wasm', location.href).href); if (!r.ok) throw new Error(T('swfrac.wasm 을 받지 못했습니다', 'cannot fetch swfrac.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.fr_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.fr_run(p, b.length); X.fr_free(p, b.length); return new TextDecoder().decode(new Uint8Array(X.memory.buffer, X.fr_out_ptr(), X.fr_out_len()).slice()); }
  // 보고서 → { warning, summary(줄), curve(csv 글), map(svg), error }
  function parse(rep) { const P = { warning: '', summary: [], curve: '', map: '', error: '' }; let cur = '';
    for (const l of rep.split('\n')) { if (l.startsWith('## ')) { cur = l.slice(3).trim(); continue; }
      if (cur === 'warning') P.warning += l; else if (cur === 'summary') { if (l.trim()) P.summary.push(l); } else if (cur === 'curve') P.curve += l + '\n'; else if (cur === 'map') P.map += l + '\n'; else if (cur === 'error') P.error += l; }
    return P; }
  // 요약 줄에서 숫자 뽑기: 키 다음 첫 숫자
  const pick = (S, k) => { const l = S.find(x => x.startsWith(k + ' ') || x.startsWith(k + '=')); if (!l) return null; const m = l.slice(k.length).match(/-?\d+(\.\d+)?(e[-+]?\d+)?/i); return m ? +m[0] : null; };
  const key = l => { const t = l.trim(); if (t.startsWith('**')) return '**' + t; return t.split(/[\s,]+/)[0].toUpperCase(); };
  const HELP = T('frac (복합재 파괴·에너지 흡수, 크롬 안 Rust 솔버 MOD-018 swfrac): example dcb|mmb|enf|strip|oht|comp · new · text · <*카드 줄> (같은 카드는 바꿈, 예: frac *OHT D=4 W=24) · remove <*카드> · solve · summary · curve [n=] · warning · write [name=] · read <파일.frac>\n카드: *DCB · *SPECIMEN TYPE=DCB|ENF|MMB · *ELASTIC · *COHESIVE (T S GIC GIIC ETA) · *OHT D W L · *LAYUP 각 비율… · *PLY · *STRENGTH · *FRACTURE · *SOFT EXP|LIN FXT= FGT= · *NONLOCAL R= · *CRITERION HASHIN|LARC · *LOAD COMP · *MESH · *STEP · *COMPARE',
    'frac (composite fracture & energy absorption, in-browser Rust solver MOD-018 swfrac): example dcb|mmb|enf|strip|oht|comp · new · text · <*card line> (same card is replaced, e.g. frac *OHT D=4 W=24) · remove <*card> · solve · summary · curve [n=] · warning · write [name=] · read <file.frac>\ncards: *DCB · *SPECIMEN TYPE=DCB|ENF|MMB · *ELASTIC · *COHESIVE · *OHT D W L · *LAYUP · *PLY · *STRENGTH · *FRACTURE · *SOFT · *NONLOCAL R= · *CRITERION HASHIN|LARC · *LOAD COMP · *MESH · *STEP · *COMPARE');
  const LIMITS = T('한계: 2D(박리 시편, 막 적층판 — 굽힘·층간 박리 같이 없음), 전단 선형, 브라우저는 한 스레드라 플라이 손상 큰 판은 느림(구멍 지름 2~4 mm 권장, 큰 것은 PC swfrac).',
    'limits: 2D (delamination coupons, membrane laminates without bending or inter-ply delamination), linear shear, browser = one thread so large ply-damage plates are slow (holes 2–4 mm; bigger on PC swfrac).');
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }

  async function cmd(o) {
    o = o || { pos: [], kv: {} }; o.kv = o.kv || {};
    const a = (o.pos || []).slice(0), sub0 = String(a[0] || 'help'), sub = sub0.toLowerCase(), m = load();
    const raw = () => a.join(' ') + Object.keys(o.kv).map(x => ` ${x}=${o.kv[x]}`).join('');   // aicmd 가 kv 를 떼어 냄 → 다시 붙임
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS + '\n' + WARN() };
    if (sub === 'warning' || sub === '경고') return { text: WARN(), design_values: false };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'dcb').toLowerCase(); if (!EX[w]) throw new Error('frac example ' + Object.keys(EX).join('|')); M = EX[w].slice(); RES = null; save(); return { text: T('예제 모델 — ', 'example model — ') + M.join(' | ') + T('\n다음: frac solve', '\nnext: frac solve') }; }
    if (sub === 'new' || sub === '새') { M = []; RES = null; save(); return { text: T('빈 모델 — frac *OHT D=… 처럼 카드 줄을 더하십시오\n', 'empty model — add card lines like frac *OHT D=…\n') + HELP }; }
    if (sub === 'text' || sub === 'show' || sub === '글') return { text: m.join('\n') || T('(빈 모델)', '(empty)'), lines: m.length };
    if (sub === 'remove' || sub === '빼기') { const w = String(a[1] || '').toUpperCase(); if (!w) throw new Error('frac remove <*CARD>'); const before = m.length; M = m.filter(l => key(l) !== w); if (M.length === before) throw new Error(T('그 카드가 없습니다: ', 'no such card: ') + w); RES = null; save(); return { text: T('뺐습니다: ', 'removed: ') + w + T(` (남은 ${M.length}줄)`, ` (${M.length} lines left)`) }; }
    if (sub === 'read' || sub === '읽기') { const nm = a[1]; if (!nm) throw new Error('frac read <file.frac>'); const tx = await readAny(nm); M = tx.split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim() && !l.trim().startsWith('#')); RES = null; save(); return { text: T(`${nm} 읽음 — ${M.length}줄. frac solve`, `${nm} read — ${M.length} lines. frac solve`) }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(o.kv.name || 'frac_model').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, tx, kind) => { const e = await SWOut.put(n2, tx, { kind, note: 'frac write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      await put(nm + '.frac', m.join('\n') + '\n', 'model');
      if (RES) { await put(nm + '_summary.txt', '# ' + WARN() + '\n' + RES.P.summary.join('\n') + '\n', 'result'); await put(nm + '_curve.csv', RES.P.curve, 'result'); if (RES.P.map.trim()) await put(nm + '_map.svg', RES.P.map, 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — result read <이름> 으로 확인, frac read <이름>.frac 로 다시 모델로', ' — check with result read <name>; reload with frac read <name>.frac'), files: out.length }; }
    if (sub === 'solve' || sub === 'run' || sub === '풀기') {
      if (!m.length) throw new Error(T('모델이 비었습니다 — frac example dcb', 'empty model — frac example dcb'));
      const t0 = performance.now(), rep = await run(m.join('\n') + '\n'), P = parse(rep);
      if (P.error) throw new Error(P.error + '\n' + WARN());
      RES = { rep, P, ms: performance.now() - t0 }; const S = P.summary;
      const r = { text: WARN() + '\n' + S.filter(l => !/^(#|band_limit|explicit|mesh)/.test(l)).slice(0, 14).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + '\n' + LIMITS + T('\n확인: frac summary · curve · write', '\ncheck: frac summary · curve · write'), design_values: false, warning: WARN(), ms: Math.round(RES.ms) };
      for (const [k, n] of [['P_max_N', 'p_max_n'], ['sigma_max_MPa', 'sigma_max_mpa'], ['sigma_experiment_MPa', 'exp_mpa'], ['P_max_experiment_N', 'exp_n'], ['first_damage_static', 'first_damage_u_mm']]) { const v = pick(S, k); if (v != null) r[n] = v; }
      const dl = S.find(l => /^sigma_experiment_MPa|^P_max_experiment_N/.test(l)); if (dl) { const mm = dl.match(/diff\s*([-+]?\d+(\.\d+)?)/); if (mm) r.diff_vs_test_pct = +mm[1]; }
      return r; }
    const need = () => { if (!RES) throw new Error(T('먼저 frac solve', 'frac solve first')); return RES.P; };
    if (sub === 'summary' || sub === '요약') { const P = need(); return { text: WARN() + '\n' + P.summary.join('\n'), design_values: false }; }
    if (sub === 'curve' || sub === '곡선') { const P = need(), L = P.curve.trim().split('\n'), n = Math.max(2, +(o.kv.n || 20) | 0), step = Math.max(1, Math.floor((L.length - 1) / n)); const rows = [L[0]].concat(L.slice(1).filter((_, i) => i % step === 0)); return { text: rows.join('\n') + T(`\n(${L.length - 1}줄 중 ${rows.length - 1}, 전부는 frac write)`, `\n(${rows.length - 1} of ${L.length - 1} rows, all with frac write)`) }; }
    // 그 밖 = 카드 줄 (*로 시작): 같은 카드가 있으면 바꾸고 없으면 더함
    if (!sub0.startsWith('*')) throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub0 + '\n' + HELP);
    const line = raw(), kk = key(line), at = m.findIndex(l => key(l) === kk); if (at >= 0) m[at] = line; else m.push(line); M = m; RES = null; save();
    return { text: (at >= 0 ? T('바꿈: ', 'changed: ') : T('더함: ', 'added: ')) + line + T(` (모두 ${m.length}줄)`, ` (${m.length} lines)`) };
  }
  const defc = () => { if (window.SW && SW.defCommand) { SW.defCommand('frac', '파괴', 'help|example|new|text|*카드…|remove|solve|summary|curve|warning|write|read', ['복합재 파괴·흡수 에너지: frac example dcb → frac solve → frac summary (설계값 아님, 경향 비교용)', 'Composite fracture & energy: frac example dcb → frac solve → frac summary (not design values)'], cmd); return true; } return false; };
  if (!defc()) { let n = 0; const t = setInterval(() => { if (defc() || ++n > 40) clearInterval(t); }, 250); }
  window.SWFrac = { cmd, run, model: () => load(), result: () => RES, warning: WARN };
})();
