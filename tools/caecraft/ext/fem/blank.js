/* 블랭킹(원형 타발) 해석 글 명령 — blank …  (therm.js 를 틀로, 12/27)
   솔버 = starworks-cae-library MOD-021 swdyna (Rust) 의 swblank 함수(swdyna::blank — 실행 파일 swblank 와 같은 코드)·form2d(2D 축대칭 양해법, 연성 파괴 지우기·재격자)를 wasm(swdyna.wasm: sd_alloc·sd_free·sd_blank_check·sd_blank_deck·sd_blank·sd_run·sd_out_ptr·sd_out_len)으로.
   결과 글·JSON·"검증 전 참고값"·"검증 범위 밖" 문구는 솔버(blank.rs result_text·outside)가 만든 것을 그대로 보임 — 검증이 더 되면 솔버만 고침.
   치수만 넣으면 덱(.k)을 만들어 풀고 결과를 요약. 풀이는 일꾼(swdyna_worker.js)에서 — 한 건 7~25분(PC 실행 파일과 같은 속도), 그동안 화면은 그대로 씀.
   대표님 12/27 "블랭킹 우선 적용, 검증이 더 되면 업데이트": 최대 펀치 힘·처짐은 그대로, 전단면·파단면은 "검증 전 참고값",
   검증한 조건(TS275 0.5 mm, 다이 Ø16, 틈새 3~5 %) 밖이면 "검증 범위 밖". 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
  const LS = 'swcad.blank';
  const DEF = { t: 0.5, die: 16, cl: 5 };   // 나머지는 솔버 기본(TS275 σy 275 K 550 n 0.18, Dc 1.5 NCL, mesh mid)
  const HELP = T(
    'blank set t=<두께 mm> die=<다이 지름 mm> cl=<틈새 %> [sy=275 k=550 n=0.18 (σ = K(ε0+εp)^n) e= nu= rho= dc=1.5 mesh=coarse|mid|fine stroke= mu= redge=] → blank check → blank solve → blank result · blank hist · blank deck · blank write · blank status · blank reset',
    'blank set t=<thickness mm> die=<die dia mm> cl=<clearance %> [sy=275 k=550 n=0.18 (sigma = K(e0+ep)^n) e= nu= rho= dc=1.5 mesh=coarse|mid|fine stroke= mu= redge=] → blank check → blank solve → blank result · blank hist · blank deck · blank write · blank status · blank reset');
  const LIMITS = T('믿을 값: 최대 펀치 힘(검증 ±1 %)·처짐·슬러그 분리. 전단면·파단면은 검증 전 참고값(틈새 3 % 시험 검증 실패, 2D 축대칭 원형 타발만). 검증한 조건: TS275 0.5 mm, 다이 Ø16, 틈새 3~5 %.',
    'Trusted: max punch force (verified ±1 %), rollover, slug separation. Burnish/fracture zones are reference values before validation (3 % clearance test failed; 2D axisymmetric round blanking only). Verified: TS275 0.5 mm, die Ø16, clearance 3-5 %.');
  let P = null, RES = null, RUN = null;
  const load = () => { if (P) return; try { P = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { } if (!P || typeof P !== 'object') P = { ...DEF }; };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(P)); } catch (e) { } };
  const ptext = () => Object.entries(P).map(([k, v]) => `${k}=${v}`).join(' ');
  let W = null;
  const wurl = () => new URL(BASE + 'swdyna.wasm' + VERQ, location.href).href;
  async function wasm() { if (W) return W; const r = await fetch(wurl()); if (!r.ok) throw new Error(T('swdyna.wasm 을 받지 못했습니다', 'cannot fetch swdyna.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function call(fn, text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.sd_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X[fn](p, b.length); X.sd_free(p, b.length); return new TextDecoder().decode(new Uint8Array(X.memory.buffer, X.sd_out_ptr(), X.sd_out_len()).slice()); }
  const err = rep => { const l = rep.split('\n').find(x => /^# error/.test(x)); if (l) throw new Error(l.replace(/^# error\s*/, '')); };
  const sect = (rep, name) => { const i = rep.indexOf('[' + name + ']\n'); if (i < 0) return ''; const j = rep.indexOf('\n[', i + name.length + 3); return rep.slice(i + name.length + 3, j < 0 ? undefined : j + 1); };
  // 솔버 답 [text] 요약 글 · [json] blank_result.json · [hist] [mesh] [log]
  function parse(rep) { const t = sect(rep, 'text'), j = sect(rep, 'json'); let J = null; try { J = j ? JSON.parse(j) : null; } catch (e) { } return { text: t.trim(), J }; }
  const report = (R) => R.S.text + (R.ms != null ? T(`\n  크롬 안 ${(R.ms / 60000).toFixed(1)}분`, `\n  ${(R.ms / 60000).toFixed(1)} min in the browser`) : '');
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다`, `${nm} not found`)); }

  function start(text, fn) {
    return new Promise((res, rej) => { let w; try { w = new Worker(new URL(BASE + 'swdyna_worker.js' + VERQ, location.href).href); } catch (e) { return rej(new Error(T('이 브라우저는 일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message)); }
      RUN = { w, t0: Date.now(), p: { ...P }, fn };
      const J = window.SWLive ? SWLive.begin({ title: T('블랭킹(원형 타발)', 'Blanking'), kind: 'log', solver: 'swdyna', cond: Object.entries(P).map(([k, v]) => ({ g: T('조건', 'Conditions'), k, n: ({ t: T('판 두께', 'Thickness'), die: T('다이 지름', 'Die dia.'), cl: T('틈새', 'Clearance'), mu: T('마찰', 'Friction'), stroke: T('펀치 이동', 'Stroke'), mesh: T('격자', 'Mesh') })[k] || k, v, u: ({ t: 'mm', die: 'mm', cl: '%', stroke: 'mm' })[k] || '', fixed: true })), act: { stop: () => { if (RUN) { RUN.w.terminate(); RUN = null; J.stopped(T('멈췄습니다', 'cancelled')); rej(new Error(T('멈췄습니다', 'cancelled'))); } } } }) : null; if (J) { J.stage = T('자르는 중(7~25분)', 'solving (7-25 min)'); RUN.J = J; }
      w.onmessage = e => { w.terminate(); const r = e.data; RUN = null; if (J) { if (r.err) J.fail(r.err); else { String(sect(r.out || '', 'log')).split('\n').forEach(l => l && J.log(l)); J.done(T('끝 — blank result', 'done — blank result')); } } if (r.err) return rej(new Error('swdyna: ' + r.err)); try { err(r.out); } catch (x) { return rej(x); } res(r); };
      w.onerror = e => { w.terminate(); RUN = null; rej(new Error('swdyna: ' + (e.message || 'worker error'))); };
      w.postMessage({ wasm: wurl(), fn, text }); });
  }
  const done = (r, p, deck) => { RES = { rep: r.out, S: parse(r.out), ms: r.ms, p, deck, at: new Date().toISOString() }; return RES; };
  const say = t => { try { if (typeof window.notice === 'function') window.notice(t); } catch (e) { } };

  async function cmd(o) {
    load();
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase();
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'set' || sub === '설정') { const kv = o.kv || {}; const ks = Object.keys(kv); if (!ks.length) return { text: ptext() };
      const np = { ...P }; ks.forEach(k => { let key = k.toLowerCase(), v = kv[k]; if (key === 'd') key = 'die'; if (key === 'rd') { key = 'die'; v = 2 * +v; } np[key] = key === 'mesh' || key === 'dty' ? String(v) : +v; });
      const c = await call('sd_blank_check', Object.entries(np).map(([k, v]) => `${k}=${v}`).join(' ')); err(c); P = np; RES = null; save();
      return { text: ptext() + '\n' + c.trim() + T('\n다음: blank check 또는 blank solve', '\nnext: blank check or blank solve'), params: { ...P } }; }
    if (sub === 'reset' || sub === '처음') { P = { ...DEF }; RES = null; save(); return { text: ptext() }; }
    if (sub === 'check' || sub === '확인') { const c = await call('sd_blank_check', ptext()); err(c);
      const out = /# range out/.test(c);
      return { text: c.replace(/^# /gm, '').trim() + T('\n보고 풀지 / 바로 풀지: blank solve (끝나면 알림, 기다리려면 blank solve wait)', '\nlook first or solve: blank solve (notifies when done; blank solve wait to block)'), range: out ? 'out' : 'in', params: { ...P } }; }
    if (sub === 'deck' || sub === '덱') { const k = await call('sd_blank_deck', ptext()); err(k); const L = k.split('\n');
      return { text: L.filter(l => !/^\s*-?\d/.test(l)).join('\n') + T(`\n(숫자 줄 ${L.filter(l => /^\s*-?\d/.test(l)).length}개 줄임 — blank write 로 전부)`, `\n(${L.filter(l => /^\s*-?\d/.test(l)).length} number lines hidden — blank write for all)`), lines: L.length }; }
    if (sub === 'solve' || sub === '풀기') {
      if (RUN) throw new Error(T('이미 풀고 있습니다 — blank status', 'already solving — blank status'));
      const p = { ...P }, deck = await call('sd_blank_deck', ptext()); err(deck);
      const c = await call('sd_blank_check', ptext()); const oor = /# range out/.test(c);
      const job = start(ptext(), 'sd_blank').then(r => { done(r, p, deck); say(T('블랭킹 풀이 끝 — blank result', 'Blanking solve finished — blank result')); return RES; },
        e => { say(T('블랭킹 풀이 실패: ', 'Blanking solve failed: ') + e.message); throw e; });
      const wait = a.slice(1).some(x => /^(wait|기다림)$/i.test(x));
      if (wait) { const R = await job; return { text: report(R), ...summaryObj(R) }; }
      job.catch(() => { });
      const est = (c.match(/걸음 약[^\n]*/) || [''])[0];
      return { text: (oor ? T('⚠ 검증 범위 밖 조건으로 풉니다 — ', '⚠ solving outside the validated range — ') + (c.match(/검증 범위 밖: ([^\n]*)/) || ['', ''])[1] + '\n' : '') + T(`풀이 시작 (크롬 안, 화면은 그대로 씀). ${est}\n끝나면 알림 → blank result · 지금 상태 blank status`, `Solving started (in the browser, the screen stays usable). ~7-25 min for the validated deck.\nNotifies when done → blank result · progress: blank status`), started: true, range: oor ? 'out' : 'in' }; }
    if (sub === 'status' || sub === '상태') { if (RUN) return { text: T(`풀이 중 ${((Date.now() - RUN.t0) / 60000).toFixed(1)}분째 (${Object.entries(RUN.p).map(([k, v]) => `${k}=${v}`).join(' ')})`, `solving for ${((Date.now() - RUN.t0) / 60000).toFixed(1)} min`), running: true };
      return { text: RES ? T(`끝남 ${RES.at} — blank result`, `done ${RES.at} — blank result`) : T('풀지 않음 — blank solve', 'not solved — blank solve'), running: false }; }
    if (sub === 'cancel' || sub === '멈춤') { if (!RUN) return { text: T('풀고 있지 않습니다', 'not solving') }; if (RUN.J) RUN.J.stopped(T('멈췄습니다', 'cancelled')); RUN.w.terminate(); RUN = null; return { text: T('멈췄습니다', 'cancelled') }; }
    const need = () => { if (!RES) throw new Error(RUN ? T('아직 풀고 있습니다 — blank status', 'still solving — blank status') : T('먼저 blank solve', 'blank solve first')); return RES; };
    if (sub === 'result' || sub === '결과') { const R = need(); return { text: report(R), ...summaryObj(R) }; }
    if (sub === 'hist' || sub === '이력') { const R = need(), h = sect(R.rep, 'hist').split('\n').filter(x => x.trim()); if (h.length < 2) throw new Error(T('기록 없음', 'no history'));
      const c = h[0].split(','), iu = c.indexOf('die1_dy'), iy = c.indexOf('die1_fy'), it = c.indexOf('time'), ie = c.indexOf('n_eroded'), n = Math.max(2, +(o.kv.n || 20) | 0), st = Math.max(1, Math.floor((h.length - 1) / n)), TWO_PI = 2 * Math.PI;   // die*_fy = 1 rad 값 → 전체 ×2π
      const rows = []; for (let i = 1; i < h.length; i += st) { const w = h[i].split(','); rows.push([(+w[it]).toExponential(3), (-w[iu]).toFixed(4), (Math.abs(+w[iy]) * TWO_PI).toFixed(0), w[ie]].join('\t')); }
      return { text: T('시간 s\t펀치 mm\t펀치 힘 N\t지운 요소\n', 'time s\tpunch mm\tpunch force N\teroded\n') + rows.join('\n'), rows: h.length - 1 }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(o.kv.name || 'blank').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, t, kind) => { const e = await SWOut.put(n2, t, { kind, note: 'blank write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      await put(nm + '.k', RES ? RES.deck : await call('sd_blank_deck', ptext()), 'model');
      if (RES) { await put(nm + '_result.txt', report(RES) + '\n', 'result'); if (RES.S.J) await put(nm + '_result.json', JSON.stringify(RES.S.J, null, 1) + '\n', 'result'); await put(nm + '_hist.csv', sect(RES.rep, 'hist'), 'result'); await put(nm + '_mesh.txt', sect(RES.rep, 'mesh'), 'result'); await put(nm + '_log.txt', sect(RES.rep, 'log'), 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — .k 는 PC 의 swdyna 실행 파일로도 같은 답 (swdyna blank.k 출력폴더, 또는 swblank 출력폴더 --t … --die … --cl …)', ' — the .k gives the same answer with the swdyna executable on a PC (or swblank <folder> --t … --die … --cl …)'), files: out.length }; }
    if (sub === 'read' || sub === '읽기') { if (!a[1]) throw new Error('blank read <deck.k>'); const k = String(await readAny(a[1]));
      if (RUN) throw new Error(T('이미 풀고 있습니다', 'already solving'));
      const job = start(k, 'sd_run').then(r => { RES = { rep: r.out, S: parse(r.out), ms: r.ms, p: null, deck: k, at: new Date().toISOString() }; say(T('2D 덱 풀이 끝 — blank result', '2D deck solved — blank result')); }); job.catch(e => say(e.message));
      return { text: T(`${a[1]} 를 풉니다 (2D 축대칭·평면변형 덱만). 이 길은 자른 면을 재지 않고 힘·기록만 — 끝나면 blank hist`, `solving ${a[1]} (2D decks only). Forces and history only — blank hist when done`) }; }
    throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
  }
  function summaryObj(R) { const J = R.S.J || {}, ref = J.reference_only || {}; const oor = J.outside_validated_range || [];
    return { range: oor.length ? 'out' : 'in', outside: oor, fmax_N: J.punch_force_max_N, at_u_mm: J.u_at_fmax, rollover_mm: J.rollover, separated: !!J.separated, u_separation: J.u_separation, u_first_crack: J.u_first_crack, energy_err: J.energy_balance_err_max,
      reference_only: { note: ref.note, shear_zone_mm: ref.shear_zone, fracture_zone_mm: ref.fracture_zone, burr_mm: ref.burr }, validated: J.validated, minutes: R.ms != null ? +(R.ms / 60000).toFixed(2) : null, json: J }; }
  window.SWBlank = { cmd, call, params: () => { load(); return { ...P }; }, result: () => RES, running: () => !!RUN };
  if (window.SW && SW.defCommand) SW.defCommand('blank', '블랭킹', 'set t= die= cl= [sy= k= n= e= dc= mesh= stroke= mu= redge=] | check | solve [wait] | status | cancel | result | hist [n=] | deck | write [name=] | read <2D.k> | reset | help',
    ['원형 블랭킹(타발) 해석 — 치수만 넣으면 2D 축대칭 덱을 만들어 크롬 안에서 풂(Rust swdyna swblank, 연성 파괴·재격자). 최대 펀치 힘·처짐·분리, 전단면은 검증 전 참고값. 예: blank set t=0.5 die=16 cl=5 → blank check → blank solve → blank result',
      'Round blanking (punching) — give the sizes, a 2D axisymmetric deck is built and solved in the browser (Rust swdyna, ductile fracture + remeshing). Max punch force, rollover, separation; burnish is a reference value. e.g. blank set t=0.5 die=16 cl=5 → blank check → blank solve → blank result'], o => cmd(o));
})();
