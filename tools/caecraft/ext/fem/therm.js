/* 과도 열전달·수지 경화 발열·스프링인 글 명령 — therm …  (flowrtm.js 를 틀로, 12/26)
   솔버 = starworks-cae-library MOD-011 swtherm (Rust) 의 wasm(swtherm.wasm: st_alloc·st_free·st_run·st_check·st_pid·st_demo·st_out_ptr·st_out_len). 크롬 안에서 바로 풂.
   열 모델 = LS-DYNA 꼴 .k 덱 글(*NODE·*ELEMENT_SOLID·*MAT_THERMAL_*·*BOUNDARY_*·*SW_CURE …). 결과 = 보고 # 줄 + [history] 표 + [field] 절점 csv.
   스프링인 모델 = .pid 덱 글(*SW_PID_SECTION·MAT·TOOL·STAGE 또는 *SW_PID_CURE = 열 결과 기록에서 겔·유리화 단계 자동).
   명령은 모델을 바꾸고 → write 로 파일, read 로 다시 읽기(대표님 12/25 "파일로 뱉고 다시 읽어 확인"). 화면 창 없음(글 전용). 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.therm';
  const HELP = T(
    'therm example cure-plate|nafems-t3|nafems-t4 → therm check → therm solve → therm get T|alpha|T_peak|eps_th|tg [max|min|x y z] · therm hist · therm write · therm read <덱.k>\n' +
    '스프링인: therm springin example → therm springin solve (단계: 고무 → 유리, 금형 마찰) · therm springin cure node=<절점> agel=<α> [dref= demold=END|VITR|<s> troom=] = 열 결과 기록에서 겔·유리화 단계 자동 · therm springin text|read|write',
    'therm example cure-plate|nafems-t3|nafems-t4 → therm check → therm solve → therm get T|alpha|T_peak|eps_th|tg [max|min|x y z] · therm hist · therm write · therm read <deck.k>\n' +
    'spring-in: therm springin example → therm springin solve (stages rubbery → glassy, tool friction) · therm springin cure node=<id> agel=<a> [dref= demold=END|VITR|<s> troom=] = stages from the thermal history (gel, vitrification) · therm springin text|read|write');
  const LIMITS = T('한계: 열전도만(복사·잠열·대류 없음), 육면체·사면체, 스프링인은 2D 휜 단면(원호+날개)·단계 안 선형. 검증: NAFEMS T3 36.59/36.60 ℃, T4 18.247/18.25 ℃, 스프링인 AS4/8552 1~4 mm 측정과 −10~+9 %.',
    'Limits: conduction only (no radiation, latent heat, convection), hex/tet; spring-in = 2D curved section (arc + flanges), linear within a stage. Verified: NAFEMS T3 36.59/36.60 C, T4 18.247/18.25 C, spring-in AS4/8552 1-4 mm within -10…+9 % of tests.');
  let K = null, P = null, RES = null, PRES = null;
  const load = () => { if (K != null) return; try { const s = JSON.parse(localStorage.getItem(LS) || 'null'); if (s) { K = s.k || ''; P = s.p || ''; } } catch (e) { } if (K == null) K = ''; if (P == null) P = ''; };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify({ k: K, p: P })); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swtherm.wasm', location.href).href); if (!r.ok) throw new Error(T('swtherm.wasm 을 받지 못했습니다', 'cannot fetch swtherm.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function call(fn, text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.st_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X[fn](p, b.length); X.st_free(p, b.length); return new TextDecoder().decode(new Uint8Array(X.memory.buffer, X.st_out_ptr(), X.st_out_len()).slice()); }
  const err = rep => { const l = rep.split('\n').find(x => /^# error/.test(x)); if (l) throw new Error(l.replace(/^# error\s*/, '')); };
  // 열 보고서 → { head: [# 줄], hist: {cols, rows}, field: {cols, rows} }
  function parse(rep) { const i = rep.indexOf('[field]\n'), body = i >= 0 ? rep.slice(0, i) : rep, fld = i >= 0 ? rep.slice(i + 8) : '';
    const j = body.indexOf('[history]\n'), top = j >= 0 ? body.slice(0, j) : body, hs = j >= 0 ? body.slice(j + 10) : '';
    const tab = (s, sep) => { const L = s.split('\n').filter(x => x.trim()); if (!L.length) return null; return { cols: L[0].split(sep), rows: L.slice(1).map(x => x.split(sep)) }; };
    return { head: top.split('\n').filter(x => x.startsWith('#')).map(x => x.slice(2)), hist: tab(hs, '\t'), field: tab(fld, ','), histText: hs }; }
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }
  const num = v => (isFinite(+v) ? +v : v);
  const pickHead = (L, re) => { const l = L.find(x => re.test(x)); return l || ''; };

  async function springin(a, o) {
    const sub = String(a[0] || 'help').toLowerCase();
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { P = await call('st_demo', 'pid-ersoy'); PRES = null; save(); return { text: T('예제 스프링인 덱(AS4/8552 UD 1 mm, 270° C 단면, 알루미늄 관 안) — therm springin text 로 보기, therm springin solve', 'example spring-in deck (AS4/8552 UD 1 mm, 270° C-section in an aluminium tube) — therm springin text, therm springin solve') }; }
    if (sub === 'text' || sub === 'show' || sub === '글') return { text: P || T('(빈 덱 — therm springin example)', '(empty — therm springin example)') };
    if (sub === 'read' || sub === '읽기') { if (!a[1]) throw new Error('therm springin read <file.pid>'); P = String(await readAny(a[1])); PRES = null; save(); return { text: T(`${a[1]} 읽음 — therm springin solve`, `${a[1]} read — therm springin solve`) }; }
    if (sub === 'cure' || sub === '경화') {
      if (!P) throw new Error(T('먼저 therm springin example 또는 read', 'therm springin example or read first'));
      const node = o.kv.node, ag = o.kv.agel; if (node == null || ag == null) throw new Error('therm springin cure node=<절점 id> agel=<겔 α> [dref=1] [demold=END|VITR|<s>] [troom=20] [toolnode=0] [tvoff=0]');
      const line = [ 'history.tsv', node, ag, o.kv.dref || 1, o.kv.demold || 'END', o.kv.troom || 20, o.kv.toolnode || 0, o.kv.tvoff || 0 ].join(' ');
      const L = P.split('\n'), out = []; let skip = false;
      for (const l of L) { const u = l.trim().toUpperCase(); if (u.startsWith('*')) { skip = u === '*SW_PID_STAGE' || u === '*SW_PID_CURE'; if (u === '*END') out.push('*SW_PID_CURE', line); if (skip) continue; } else if (skip) continue; out.push(l); }
      if (!out.some(l => l.trim().toUpperCase() === '*SW_PID_CURE')) out.push('*SW_PID_CURE', line);
      P = out.join('\n'); PRES = null; save();
      return { text: T(`단계를 열 결과 기록(절점 ${node})에서 만들게 바꿈: 겔 α ${ag} → 유리화(Tg ≥ T) → 탈형 ${o.kv.demold || 'END'}. 열 결과가 있어야 함(therm solve, 그 절점이 *DATABASE_HISTORY_NODE 에). 다음: therm springin solve`, `stages now come from the thermal history (node ${node}): gel alpha ${ag} → vitrification (Tg ≥ T) → demold ${o.kv.demold || 'END'}. Needs a thermal result (therm solve, node in *DATABASE_HISTORY_NODE). next: therm springin solve`) }; }
    if (sub === 'solve' || sub === '풀기') {
      if (!P) throw new Error(T('먼저 therm springin example 또는 read', 'therm springin example or read first'));
      let tx = P; if (/^\*SW_PID_CURE/im.test(P)) { if (!RES || !RES.P.histText) throw new Error(T('*SW_PID_CURE 는 열 결과 기록이 필요 — 먼저 therm solve (덱에 *DATABASE_HISTORY_NODE)', '*SW_PID_CURE needs a thermal history — therm solve first (deck with *DATABASE_HISTORY_NODE)')); tx = P.replace(/\s+$/, '') + '\n@history\n' + RES.P.histText; }
      const t0 = performance.now(), rep = await call('st_pid', tx); err(rep); PRES = { rep, ms: performance.now() - t0 };
      const fin = pickHead(rep.split('\n'), /^# 스프링인/), m1 = /:\s*(-?[\d.]+)°/.exec(fin), m2 = /등가 90°\s*(-?[\d.]+)°/.exec(fin), au = pickHead(rep.split('\n'), /^# 자동 단계/);
      const rows = rep.split('\n').filter(l => l && !l.startsWith('#'));
      return { text: rep.trim() + T(` \n· 크롬 안 ${Math.round(PRES.ms)} ms`, `\n· ${Math.round(PRES.ms)} ms in the browser`) + '\n' + LIMITS, springin_deg: m1 ? +m1[1] : null, eq90_deg: m2 ? +m2[1] : null, stages: rows.length - 1, auto: au ? au.slice(2) : null }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(o.kv.name || 'springin').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, t, kind) => { const e = await SWOut.put(n2, t, { kind, note: 'therm springin write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      if (P) await put(nm + '.pid', P, 'model'); if (PRES) await put(nm + '_pid_summary.tsv', PRES.rep, 'result');
      return { text: T('썼습니다: ', 'written: ') + (out.join(', ') || T('(없음)', '(nothing)')) }; }
    throw new Error(T('모르는 낱말: ', 'unknown word: ') + 'springin ' + sub + '\n' + HELP);
  }

  async function cmd(o) {
    load();
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase();
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'springin' || sub === 'spring-in' || sub === '스프링인') return springin(a.slice(1), o);
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'cure-plate').toLowerCase(); const d = await call('st_demo', w); if (!d) throw new Error('therm example cure-plate|nafems-t3|nafems-t4'); K = d; RES = null; save(); return { text: T(`예제 덱 ${w} (${K.split('\n').length}줄) — therm check → therm solve`, `example deck ${w} (${K.split('\n').length} lines) — therm check → therm solve`) }; }
    if (sub === 'text' || sub === 'show' || sub === '글') { if (!K) return { text: T('(빈 덱 — therm example 또는 therm read)', '(empty — therm example or therm read)') }; const L = K.split('\n'), big = L.length > 80; return { text: big ? L.filter(l => !/^\s*\d/.test(l)).join('\n') + T(`\n(숫자 줄 ${L.filter(l => /^\s*\d/.test(l)).length}개 줄임 — therm write 로 전부)`, `\n(${L.filter(l => /^\s*\d/.test(l)).length} number lines hidden — therm write for all)`) : K, lines: L.length }; }
    if (sub === 'read' || sub === '읽기') { if (!a[1]) throw new Error('therm read <deck.k>'); K = String(await readAny(a[1])); RES = null; save(); return { text: T(`${a[1]} 읽음 — ${K.split('\n').length}줄. therm check → therm solve`, `${a[1]} read — ${K.split('\n').length} lines. therm check → therm solve`) }; }
    if (sub === 'check' || sub === '확인') { if (!K) throw new Error(T('먼저 therm example 또는 therm read', 'therm example or therm read first')); const rep = await call('st_check', K); err(rep); return { text: rep.trim() + T('\n보고 풀지 / 바로 풀지: therm solve', '\nlook first or solve: therm solve') }; }
    if (sub === 'solve' || sub === '풀기') { if (!K) throw new Error(T('먼저 therm example 또는 therm read', 'therm example or therm read first'));
      const t0 = performance.now(), rep = await call('st_run', K); err(rep); const Pp = parse(rep); RES = { rep, P: Pp, ms: performance.now() - t0 };
      const H = Pp.head, g = re => { const l = H.find(x => re.test(x)); return l; };
      const tl = g(/^T_end/), tp = g(/^T_peak/), cu = H.filter(x => /^경화 파트/.test(x));
      const mm = tl ? /min\s+(-?[\d.]+)\s+max\s+(-?[\d.]+)/.exec(tl) : null, pk = tp ? /^T_peak\s+(-?[\d.]+)/.exec(tp) : null;
      return { text: H.filter(x => !/조건 확인|^절점|^해석/.test(x)).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + T('\n확인: therm get T max · therm get alpha min · therm hist · therm write · 스프링인: therm springin …', '\ncheck: therm get T max · therm get alpha min · therm hist · therm write · spring-in: therm springin …') + '\n' + LIMITS,
        T_end_min: mm ? +mm[1] : null, T_end_max: mm ? +mm[2] : null, T_peak: pk ? +pk[1] : null, cure_parts: cu.length, history_rows: Pp.hist ? Pp.hist.rows.length : 0, nodes: Pp.field ? Pp.field.rows.length : 0 }; }
    const need = () => { if (!RES) throw new Error(T('먼저 therm solve', 'therm solve first')); return RES.P; };
    if (sub === 'get' || sub === '값') { const Pp = need(), f = Pp.field, q = a[1] || 'T', c = f.cols.indexOf(q); if (c < 0) throw new Error(T('칸 이름: ', 'columns: ') + f.cols.join(' '));
      let row = null; const w = String(a[2] || '').toLowerCase();
      if (w === 'max' || w === 'min') { row = f.rows.reduce((b, r) => (!b || (w === 'max' ? +r[c] > +b[c] : +r[c] < +b[c]) ? r : b), null); }
      else if (o.kv.node != null) row = f.rows.find(r => r[0] === String(o.kv.node));
      else { const x = [a[2], a[3], a[4]].map(v => +(v || 0)); let bd = Infinity; f.rows.forEach(r => { const d = (+r[1] - x[0]) ** 2 + (+r[2] - x[1]) ** 2 + (+r[3] - x[2]) ** 2; if (d < bd) { bd = d; row = r; } }); }
      if (!row) throw new Error(T('그 절점이 없습니다', 'no such node'));
      return { text: `${q} = ${row[c]} @ node ${row[0]} (${row[1]}, ${row[2]}, ${row[3]})`, value: +row[c], node: +row[0] }; }
    if (sub === 'hist' || sub === '이력') { const Pp = need(); if (!Pp.hist) throw new Error(T('기록 없음 — 덱에 *DATABASE_HISTORY_NODE·*DATABASE_TPRINT', 'no history — add *DATABASE_HISTORY_NODE / *DATABASE_TPRINT')); const n = Math.max(1, +(o.kv.last || 10) | 0), r = Pp.hist.rows;
      return { text: T(`기록 ${r.length}줄 중 마지막 ${Math.min(n, r.length)}\n`, `last ${Math.min(n, r.length)} of ${r.length} rows\n`) + Pp.hist.cols.join('\t') + '\n' + r.slice(-n).map(x => x.join('\t')).join('\n'), rows: r.length, cols: Pp.hist.cols }; }
    if (sub === 'info' || sub === '정보') { const Pp = need(); return { text: Pp.head.join('\n') }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(o.kv.name || 'therm').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, t, kind) => { const e = await SWOut.put(n2, t, { kind, note: 'therm write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      if (K) await put(nm + '.k', K, 'model');
      if (RES) { await put(nm + '_summary.txt', RES.P.head.join('\n') + '\n', 'result'); if (RES.P.histText) await put(nm + '_history.tsv', RES.P.histText, 'result'); const fi = RES.rep.indexOf('[field]\n'); if (fi >= 0) await put(nm + '_field.csv', RES.rep.slice(fi + 8), 'result'); }
      return { text: T('썼습니다: ', 'written: ') + (out.join(', ') || T('(없음)', '(nothing)')) + T(' — field.csv 는 구조(swnl **SW EIGENSTRAIN)·수지 채움(flow rtm temp file=)으로 넘김', ' — field.csv feeds structure (swnl **SW EIGENSTRAIN) and resin filling (flow rtm temp file=)'), files: out.length }; }
    throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
  }
  window.SWTherm = { cmd, call, model: () => { load(); return { k: K, pid: P }; }, result: () => RES, springin: () => PRES };
  if (window.SW && SW.defCommand) SW.defCommand('therm', '열해석', 'example cure-plate|nafems-t3|nafems-t4 | read <k> | text | check | solve | get <칸> [max|min|x y z] | hist | info | write | springin example|text|read|cure node= agel=|solve|write | help',
    ['과도 열전달·금형 접촉 열전달·수지 경화 발열(브라우저 Rust, MOD-011 swtherm)과 경화 단계별 스프링인(고무 → 유리, 금형 마찰). 예: therm example cure-plate → therm solve → therm get T_peak max → therm springin example → therm springin solve',
      'Transient heat transfer, mold contact conductance, resin cure exotherm (browser Rust, MOD-011 swtherm) and cure-stage spring-in (rubbery → glassy, tool friction). e.g. therm example cure-plate → therm solve → therm get T_peak max → therm springin example → therm springin solve'], o => cmd(o));
})();
