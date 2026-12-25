/* 165번 여러 스텝 하중·에너지 확인 글 명령 (대표님 12/25 "중간에 하중을 뺄 때도 있고, 노드를 언로딩해서 지운 다음에 할 때도 있고",
   "비선형 해석하게 되면 에너지도 봐야 되고 아워글래스도 확인해야 되고, 각 스텝마다 확인")
   - step : 스텝 계획(시간·조건 켜기/끄기/배율·요소 빼기/되살리기). 풀 때 .inp 를 CalculiX 표준 *STEP 여러 개로 펼침
            (둘째 스텝부터 *BOUNDARY·*CLOAD·*DLOAD, OP=NEW 로 그 스텝 상태를 전부 다시 적음, *MODEL CHANGE, TYPE=ELEMENT, REMOVE|ADD)
   - energy : 마지막 풀이의 스텝별 변형 에너지(ie)·외부 일(we)·균형 오차, 요소 종류별 아워글래스 있음/없음,
              energy file <glstat.csv|energy.csv> = 성형(swform)·비선형(swnl) 에너지 표 요약(KE/IE·HG/IE)
   - 조건 이름 = .inp 주석 "** 이름:" · N_<이름> 세트 · 기준점 결합 이름 · (읽은 .inp 는) 첫 칸 세트 이름. step conds 로 목록.
   - 브라우저 솔버(femsolve)는 선형이라 스텝마다 그때 하중 상태로 풂(경로 무관) — CalculiX 2.21 과 절점 변위 같음(검수/x_fem_step.js).
   규칙(46번): eval·동적 import 없음. 화면 창 열지 않음. */
(function () {
  'use strict';
  if (!window.SW || !SW.defCommand) return;
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);
  const ERR = (ko, en) => new Error(T(ko, en));
  const F = () => { if (!window.SWFem || !SWFem.model) throw ERR('FEM 이 아직 준비되지 않았습니다', 'FEM not ready yet'); return SWFem; };
  const key = s => String(s).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();
  const g6 = v => (v == null || !isFinite(v) ? '-' : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? (+v).toExponential(4) : String(+(+v).toPrecision(6)));
  const wrap = a => { const o = []; for (let i = 0; i < a.length; i += 16) o.push(a.slice(i, i + 16).join(', ')); return o; };
  const ids = s => { const o = []; String(s || '').split(/[,\s]+/).forEach(t => { if (!t) return; const m = /^(\d+)(?:-(\d+)(?::(\d+))?)?$/.exec(t); if (!m) throw ERR(`번호: ${t}`, `ids: ${t}`); const a = +m[1], b = m[2] != null ? +m[2] : a, st = +(m[3] || 1) || 1; for (let i = a; i <= b; i += st) o.push(i); }); return o; };
  const fmtIds = a => { a = [...a].sort((x, y) => x - y); const o = []; for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; o.push(j > i ? `${a[i]}-${a[j]}` : `${a[i]}`); i = j + 1; } return o.join(','); };

  /* ── 계획: MODEL.steps = [{ t, f: {조건키: 배율 | 'off'}, dead: [요소 번호…] }] (스텝 1 = 정의한 그대로) ── */
  const plan = () => { const M = F().model(); if (!Array.isArray(M.steps)) M.steps = []; return M.steps; };
  const save = () => { try { F().saveModel && F().saveModel(); } catch (e) { } };
  const ensure = () => { const S = plan(); if (!S.length) S.push({ t: 1, f: {}, dead: [] }); return S; };
  const active = () => { try { const S = window.SWFem && SWFem.model && SWFem.model().steps; return !!(S && (S.length > 1 || (S[0] && (Object.keys(S[0].f || {}).length || (S[0].dead || []).length)))); } catch (e) { return false; } };

  /* ── .inp 읽기: 첫 *STEP … *END STEP 을 나누고 하중 줄마다 주인 조건을 붙임 ── */
  const LOADKW = { BOUNDARY: 1, CLOAD: 1, DLOAD: 1, CFLUX: 1, DFLUX: 1 };
  function scan(text) {
    const L = text.replace(/\r/g, '').split('\n'); const isKw = l => /^\s*\*[^*]/.test(l), kwOf = l => l.trim().slice(1).split(',')[0].trim().toUpperCase();
    const iS = L.findIndex(l => isKw(l) && kwOf(l) === 'STEP'); if (iS < 0) throw ERR('.inp 에 *STEP 이 없습니다', 'no *STEP in the .inp');
    let iE = -1; for (let j = iS + 1; j < L.length; j++) if (isKw(L[j]) && kwOf(L[j]) === 'END STEP') { iE = j; break; } if (iE < 0) throw ERR('.inp 에 *END STEP 이 없습니다', 'no *END STEP');
    const nSteps = L.filter(l => isKw(l) && kwOf(l) === 'STEP').length;
    // 기준점(RP) 번호 → 결합 이름: "** 이름: Ø…" 다음 "*NODE, NSET=…" 다음 줄 번호
    const rpOwner = new Map(); let lastCm = null;
    for (let j = 0; j < iS; j++) { const t = L[j].trim(); const m = /^\*\*\s*([^:]+?)\s*:/.exec(t); if (m) { lastCm = m[1]; continue; }
      if (isKw(t) && kwOf(t) === 'NODE' && /NSET=/i.test(t) && lastCm && j + 1 < iS) { const n = parseInt(L[j + 1], 10); if (isFinite(n)) rpOwner.set(n, lastCm); }
      if (isKw(t)) lastCm = null; }
    // 요소 번호 (전체 세트·되살리기 확인용)
    const elems = []; let inEl = false; for (let j = 0; j < iS; j++) { const t = L[j].trim(); if (isKw(t)) { inEl = kwOf(t) === 'ELEMENT'; continue; } if (inEl && t && !t.startsWith('**')) { const n = parseInt(t, 10); if (isFinite(n) && /^\s*\d/.test(t)) elems.push(n); } }
    const body = []; let kw = null, owner = null, stat = null;
    for (let j = iS + 1; j < iE; j++) { const l = L[j], t = l.trim();
      if (isKw(t)) { kw = kwOf(t); owner = null; body.push({ k: 'kw', kw, line: l }); if (kw === 'STATIC') stat = body.length - 1; continue; }
      if (t.startsWith('**')) { const m = /^\*\*\s*([^:]+?)\s*:/.exec(t); if (m && LOADKW[kw]) owner = m[1]; body.push({ k: 'cm', line: l }); continue; }
      if (!t) continue;
      if (LOADKW[kw]) { const f = t.split(',').map(s => s.trim()); let o = owner;
        if (!o) { const m = /^N_(.+)$/i.exec(f[0]); if (m) o = m[1]; else if (/^\d+$/.test(f[0]) && rpOwner.has(+f[0])) o = rpOwner.get(+f[0]); else o = f[0]; }
        body.push({ k: 'd', kw, line: l, f, owner: o, key: key(o) }); continue; }
      body.push({ k: 'x', kw, line: l }); }
    return { L, iS, iE, head: L[iS], body, stat, nSteps, elems };
  }
  function conds(text) { const S = scan(text), m = new Map(); S.body.forEach(b => { if (b.k !== 'd') return; const c = m.get(b.key) || { name: b.owner, key: b.key, kws: new Set(), n: 0 }; c.kws.add(b.kw); c.n++; m.set(b.key, c); }); return [...m.values()]; }
  const rawInp = () => { const S = plan(), keep = S.splice(0, S.length); try { return F().input().text; } finally { S.push(...keep); } };

  // 스텝 k(0부터)의 조건 배율: 1 → 앞 스텝 값을 이어받지 않고 스텝마다 저장(step add 가 앞 스텝을 베낌)
  const fac = (st, k) => (st.f && Object.prototype.hasOwnProperty.call(st.f, k) ? st.f[k] : 1);
  function scaled(b, f) {   // 하중 줄 값에 배율
    const v = b.f.slice(); const at = b.kw === 'BOUNDARY' ? 3 : 2; if (v.length <= at) return b.line; const x = +v[at]; if (!isFinite(x)) return b.line;
    v[at] = String(+(x * f).toPrecision(12)); return v.join(', ');
  }
  /* 펼치기: 스텝 1 = 원래 블록(배율·끈 조건 적용), 2.. = *STEP 머리 그대로 + *STATIC 기간 바꿈 + 하중 종류마다 OP=NEW 로 다시 적음 */
  function apply(text) {
    const P = plan(); if (!active()) return text; const S = scan(text);
    if (S.nSteps > 1) return '** 주의: 이 .inp 는 이미 스텝이 여럿이라 step 계획을 넣지 않았습니다 (165번)\n' + text;
    const known = new Set(conds(text).map(c => c.key)); const miss = new Set(); P.forEach(st => Object.keys(st.f || {}).forEach(k => { if (!known.has(k)) miss.add(k); }));
    const out = S.L.slice(0, S.iS); const all = S.elems;
    out.push('** ---- 165번 여러 스텝 하중 (step 명령) — 스텝 ' + P.length + '개 ----');
    if (miss.size) out.push('** 주의: .inp 에 없는 조건 이름(무시): ' + [...miss].join(', '));
    if (all.length) { const s = [...all].sort((p, q) => p - q), run = s[s.length - 1] - s[0] + 1 === s.length;   // 전체 요소 세트 (에너지 합계용)
      out.push(run ? '*ELSET, ELSET=SW_EALL, GENERATE' : '*ELSET, ELSET=SW_EALL', ...(run ? [`${s[0]}, ${s[s.length - 1]}`] : wrap(s))); }
    let prevDead = new Set();
    P.forEach((st, k) => {
      const t = +st.t > 0 ? +st.t : 1, dead = new Set(st.dead || []);
      out.push(`** ---- ${T('스텝', 'step')} ${k + 1}${st.name ? ' ' + st.name : ''} · ${T('기간', 'period')} ${t} ----`, S.head);
      let at = out.length;   // *MODEL CHANGE 넣을 자리 (*STATIC 자료 줄 다음, 없으면 *STEP 바로 다음)
      const firstOp = new Set(); let lastKw = null;
      S.body.forEach((b, i) => {
        if (b.k === 'kw') { lastKw = b.kw;
          if (b.kw === 'STATIC') { out.push(b.line); const nx = S.body[i + 1]; if (!nx || nx.k !== 'x') { if (t !== 1) out.push(`${t}, ${t}`); } at = out.length; return; }   // 자료 줄 없는 *STATIC(선형) = 기간 1 → 다르면 줄을 넣음
          if (LOADKW[b.kw]) { if (k > 0 && !firstOp.has(b.kw)) { firstOp.add(b.kw); out.push(/OP\s*=/i.test(b.line) ? b.line.replace(/OP\s*=\s*\w+/i, 'OP=NEW') : b.line.replace(/\s*$/, '') + ', OP=NEW'); } else out.push(b.line.replace(/,\s*OP\s*=\s*\w+/i, '')); return; }
          out.push(b.line); return; }
        if (b.k === 'x' && lastKw === 'STATIC' && S.body[i - 1] && S.body[i - 1].k === 'kw') {   // *STATIC 자료 줄: 둘째 칸 = 기간
          const f = b.line.split(',').map(s => s.trim()); if (f.length >= 2) { f[1] = String(t); if (f[0] && +f[0] > t) f[0] = String(t); out.push(f.join(', ')); } else out.push(`${Math.min(1, t)}, ${t}`); at = out.length; return; }
        if (b.k === 'd') { const f = fac(st, b.key); if (f === 'off') return; out.push(f === 1 ? b.line : scaled(b, +f)); return; }
        out.push(b.line); });
      // 요소 빼기·되살리기 (앞 스텝과의 차이만)
      const rem = [...dead].filter(x => !prevDead.has(x)), add = [...prevDead].filter(x => !dead.has(x));
      const mc = []; if (rem.length) mc.push('*MODEL CHANGE, TYPE=ELEMENT, REMOVE', ...wrap(rem)); if (add.length) mc.push('*MODEL CHANGE, TYPE=ELEMENT, ADD', ...wrap(add));
      if (mc.length) out.splice(at, 0, `** ${T('요소', 'elements')} ${rem.length ? T('빼기 ', 'remove ') + rem.length : ''}${add.length ? T(' 되살리기 ', ' add ') + add.length : ''}`, ...mc);
      if (all.length) out.push('*EL PRINT, ELSET=SW_EALL, TOTALS=ONLY', 'ELSE');   // CalculiX .dat 에 스텝마다 내부 에너지 합계
      out.push('*END STEP'); prevDead = dead; });
    out.push(...S.L.slice(S.iE + 1));
    return out.join('\n').replace(/\n*$/, '\n');
  }
  window.SWFemStep = { active, apply, scan, conds: t => conds(t || rawInp()) };

  /* ── 글 명령 step ── */
  const range = (s, n) => { const m = /^(\d+)(?:-(\d*))?$/.exec(String(s)); if (!m) return null; const a = +m[1], b = m[2] === undefined ? a : m[2] === '' ? n : +m[2]; if (a < 1 || b > n || a > b) throw ERR(`스텝 번호 ${s} — 1~${n}`, `step ${s} — 1..${n}`); const o = []; for (let i = a; i <= b; i++) o.push(i - 1); return o; };
  function listText() { const P = ensure(), C = (() => { try { return conds(rawInp()); } catch (e) { return []; } })(); let cum = 0;
    const lines = P.map((st, k) => { cum += +st.t || 1; const on = C.map(c => { const f = fac(st, c.key); return f === 'off' ? `${c.name} ${T('끔', 'off')}` : f === 1 ? `${c.name}` : `${c.name} ×${f}`; });
      return `${k + 1}\t${+st.t || 1}\t${g6(cum)}\t${on.join(' · ') || '-'}${(st.dead || []).length ? T(` · 빠진 요소 ${st.dead.length} (${fmtIds(st.dead).slice(0, 60)})`, ` · removed elems ${st.dead.length}`) : ''}`; });
    return T('스텝\t기간\t끝 시각\t조건 (이름 · ×배율 · 끔)\n', 'step\tperiod\tend time\tconditions (name · ×factor · off)\n') + lines.join('\n') + (P.length === 1 && !active() ? T('\n— 지금은 스텝 하나. step add 로 스텝을 늘림', '\n— single step now. step add to add one') : ''); }
  const findCond = (nm) => { const k = key(nm); if (/^ALL$|^전부$/i.test(nm)) return null; let C = []; try { C = conds(rawInp()); } catch (e) { } const c = C.find(x => x.key === k); if (!c && C.length) throw ERR(`조건 없음: ${nm} — 있는 조건: ${C.map(x => x.name).join(', ')}`, `no condition ${nm} — have: ${C.map(x => x.name).join(', ')}`); return k; };
  const deadFrom = (o, a) => { const w = String(a[0] || '').toLowerCase(), A = SWFem.apdl;
    if (w === 'sel' || w === '고른것' || !w) { const S = A && A.eSel ? [...A.eSel()] : []; if (!S.length) throw ERR('고른 요소가 없습니다 — esel s … 먼저 (예 esel s part Part2, esel s elem 1-20)', 'no elements selected — esel s … first'); return S; }
    return ids(a.join(',')); };

  SW.defCommand('step', '스텝', 'list | conds | add [t:1] [name] | <n|n-m|n-> off|on <조건|all> | <n…> scale <조건|all> <배율> | <n…> ekill [sel|1-20] | <n…> ealive [sel|1-20|all] | <n> time <t> | delete <n> | clear | show',
    ['여러 스텝 하중(APDL LSWRITE·Abaqus *STEP): 하중을 중간에 넣고 빼기·배율, 요소 빼기(EKILL)/되살리기(EALIVE). 예: step add → step 2 off F1 → step add → step 3 ekill sel → analysis solve → set 2 → prnsol u · energy',
      'Multi-step loads (APDL LSWRITE / Abaqus *STEP): turn loads off/on or scale them mid-analysis, kill/revive elements. e.g. step add → step 2 off F1 → analysis solve → energy'], o => {
      const a = o.pos.map(String), w = (a[0] || 'list').toLowerCase();
      if (w === 'list' || w === '목록') return { text: listText() };
      if (w === 'conds' || w === '조건') { const C = conds(rawInp()); return { text: C.length ? T('조건\t키워드\t줄 수\n', 'condition\tkeyword\tlines\n') + C.map(c => `${c.name}\t${[...c.kws].join('/')}\t${c.n}`).join('\n') + T('\n— step <n> off <조건> 처럼 이름으로 (대소문자·점 무시)', '\n— refer by name: step <n> off <condition>') : T('구속·하중 줄이 없습니다', 'no restraint/load lines') }; }
      if (w === 'show' || w === 'inp') { const t = F().input().text; const s = t.indexOf('** ---- 165번'); return { text: active() ? t.slice(s >= 0 ? s : 0) : T('스텝 계획이 없습니다 (스텝 하나)', 'no step plan (single step)') }; }
      if (w === 'clear' || w === '지움') { plan().splice(0); save(); return { text: T('스텝 계획을 지웠습니다 — 다시 스텝 하나로 풉니다', 'step plan cleared — single step again') }; }
      if (w === 'add' || w === '더하기') { const P = ensure(), prev = P[P.length - 1]; const t = o.kv.t != null ? +o.kv.t : o.kv.time != null ? +o.kv.time : 1; if (!(t > 0)) throw ERR('t: 0 보다 큰 기간', 't: period > 0');
        P.push({ t, f: Object.assign({}, prev.f || {}), dead: [...(prev.dead || [])], name: a[1] || o.kv.name || '' }); save();
        return { text: T(`스텝 ${P.length} 더함 (기간 ${t}, 앞 스텝 조건 그대로) — 이어서 step ${P.length} off <조건> · scale · ekill`, `step ${P.length} added (period ${t}, copies step ${P.length - 1}) — next: step ${P.length} off <cond> · scale · ekill`) + '\n' + listText() }; }
      if (w === 'delete' || w === 'del' || w === '지우기') { const P = ensure(), r = range(a[1], P.length); if (!r) throw ERR('step delete <n>', 'step delete <n>'); if (r.includes(0) && P.length > 1) throw ERR('스텝 1 은 지우지 못합니다 (step clear)', 'cannot delete step 1 (use step clear)'); r.reverse().forEach(i => P.splice(i, 1)); save(); return { text: listText() }; }
      const P = ensure(), R = range(a[0], P.length); if (!R) throw ERR('step list | add | <n> off|on|scale|ekill|ealive|time …', 'step list | add | <n> off|on|scale|ekill|ealive|time …');
      const v = (a[1] || '').toLowerCase(), rest = a.slice(2);
      if (v === 'off' || v === 'on' || v === '끔' || v === '켬') { const nm = rest[0]; if (!nm) throw ERR(`step ${a[0]} ${v} <조건|all>`, `step ${a[0]} ${v} <cond|all>`); const k = findCond(nm); const C = k ? [k] : conds(rawInp()).map(c => c.key);
        R.forEach(i => C.forEach(c => { if (v === 'off' || v === '끔') P[i].f[c] = 'off'; else delete P[i].f[c]; })); save();
        return { text: T(`스텝 ${a[0]}: ${nm} ${v === 'off' || v === '끔' ? '끔 (그 스텝에서 줄을 뺌 — 구속이면 풀림, 하중이면 0)' : '켬 (정의한 값 ×1)'}`, `step ${a[0]}: ${nm} ${v === 'off' || v === '끔' ? 'off (line removed — a restraint is released, a load goes to 0)' : 'on (defined value ×1)'}`) + '\n' + listText() }; }
      if (v === 'scale' || v === '배율') { const nm = rest[0], x = +rest[1]; if (!nm || !isFinite(x)) throw ERR(`step ${a[0]} scale <조건|all> <배율> (예 0.5, 0 = 값 0 으로 붙잡음)`, `step ${a[0]} scale <cond|all> <factor>`); const k = findCond(nm); const C = k ? [k] : conds(rawInp()).map(c => c.key);
        R.forEach(i => C.forEach(c => { if (x === 1) delete P[i].f[c]; else P[i].f[c] = x; })); save(); return { text: T(`스텝 ${a[0]}: ${nm} ×${x}`, `step ${a[0]}: ${nm} ×${x}`) + (x === 0 ? T(' (값 0 으로 남김 — 변위 구속이면 0 자리에 붙잡음, 풀려면 off)', ' (kept at 0 — use off to release)') : '') + '\n' + listText() }; }
      if (v === 'ekill' || v === '요소빼기') { const L = deadFrom(o, rest); R.forEach(i => { const S = new Set(P[i].dead || []); L.forEach(x => S.add(x)); P[i].dead = [...S].sort((p, q) => p - q); });
        for (let i = R[R.length - 1] + 1; i < P.length; i++) { const S = new Set(P[i].dead || []); L.forEach(x => S.add(x)); P[i].dead = [...S].sort((p, q) => p - q); } save();
        return { text: T(`스텝 ${a[0]}부터 요소 ${L.length}개 뺌 (*MODEL CHANGE REMOVE) — 되살리려면 step <n> ealive`, `${L.length} elements removed from step ${a[0]} on (*MODEL CHANGE REMOVE)`) + '\n' + listText() }; }
      if (v === 'ealive' || v === '요소살리기') { const all = /^(all|전부)$/i.test(rest[0] || ''); const L = all ? null : deadFrom(o, rest);
        for (let i = R[0]; i < P.length; i++) { P[i].dead = all ? [] : (P[i].dead || []).filter(x => !L.includes(x)); } save();
        return { text: T(`스텝 ${a[0]}부터 요소 ${all ? '전부' : L.length + '개'} 되살림 (*MODEL CHANGE ADD — 응력 없이 처음 모양으로 돌아옴)`, `elements ${all ? 'all' : L.length} revived from step ${a[0]} (*MODEL CHANGE ADD)`) + '\n' + listText() }; }
      if (v === 'time' || v === '기간') { const t = +rest[0]; if (!(t > 0)) throw ERR('기간은 0 보다 큼', 'period > 0'); R.forEach(i => { P[i].t = t; }); save(); return { text: listText() }; }
      throw ERR(`step ${a[0]} off|on|scale|ekill|ealive|time …`, `step ${a[0]} off|on|scale|ekill|ealive|time …`);
    }, { read: false });

  /* ── 글 명령 energy ── */
  // 감차 적분(아워글래스 모드가 생길 수 있는) 요소 = 이름 끝 R (C3D8R C3D20R S4R S8R CPS4R CPE4R CAX4R M3D4R …)
  const REDUCED = /^(C3D8R|C3D20R|C3D27R|S4R|S4R5|S8R|S8R5|S9R5|CPS4R|CPE4R|CAX4R|CPS8R|CPE8R|CAX8R|M3D4R|M3D8R|SC8R)$/i;
  const elemTypes = text => { const m = new Map(); const re = /^\s*\*ELEMENT\s*,([^\n]*)/gim; let x; while ((x = re.exec(text))) { const t = /TYPE\s*=\s*([A-Za-z0-9]+)/i.exec(x[1]); if (!t) continue; const ty = t[1].toUpperCase(); let n = 0; for (const l of text.slice(re.lastIndex).split('\n').slice(1)) { const s = l.trim(); if (!s) continue; if (s[0] === '*' && s[1] !== '*') break; if (/^\d/.test(s)) n++; } m.set(ty, (m.get(ty) || 0) + n); } return m; };
  function hgText(text, solver) { const m = elemTypes(text); if (!m.size) return T('요소 종류를 못 읽었습니다', 'element types unknown');
    const rows = [...m].map(([ty, n]) => { const red = REDUCED.test(ty);
      const why = !red ? T('완전 적분 — 아워글래스 없음 (해당 없음)', 'full integration — no hourglass (n/a)')
        : solver === 'web' ? T('감차 적분 이름이지만 브라우저 솔버는 완전 적분(2×2×2·DKT 쉘)으로 풂 → 아워글래스 에너지 0 (해당 없음)', 'reduced name, but the browser solver integrates fully → hourglass energy 0 (n/a)')
          : T('감차 적분 — 아워글래스 있음: CalculiX 는 아워글래스 에너지를 따로 안 냄 → 변형 모양(모래시계 무늬)을 보거나 swnl·swform 의 hg 열(energy file)로 확인', 'reduced integration — hourglass possible; CalculiX does not report it → inspect the shape or use swnl/swform hg (energy file)');
      return `${ty}\t${n}\t${red ? T('감차', 'reduced') : T('완전', 'full')}\t${why}`; });
    return T('요소\t개수\t적분\t아워글래스\n', 'element\tcount\tintegration\thourglass\n') + rows.join('\n'); }
  async function fileText(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return { text: r.text, from: r.path }; } catch (e) { } }
    if (window.SWOut && SWOut.find) { const e = SWOut.find(nm); if (e) return { text: SWOut.text(e.name), from: e.name }; } return null; }
  function csvSummary(text, nm) {   // glstat.csv(swform: t_s,KE_mJ,IE_mJ,HGE_mJ,CE_mJ,KE_IE,HG_IE…) · energy.csv(swnl: step,inc,time,ie,we,wc,ke,hg,bal)
    const L = text.replace(/\r/g, '').split('\n').filter(l => l.trim()); if (L.length < 2) throw ERR('표가 비었습니다', 'empty table'); const H = L[0].split(',').map(s => s.trim()), R = L.slice(1).map(l => l.split(',').map(Number));
    const col = (...ks) => { for (const k of ks) { const i = H.findIndex(h => h.toLowerCase() === k.toLowerCase()); if (i >= 0) return i; } return -1; };
    const it = col('time', 't_s', 't'), ie = col('ie', 'IE_mJ', 'internal'), ke = col('ke', 'KE_mJ', 'kinetic'), hg = col('hg', 'HGE_mJ', 'hourglass'), we = col('we', 'external'), bl = col('bal');
    const last = R[R.length - 1], mx = i => (i < 0 ? null : R.reduce((s, r) => Math.max(s, Math.abs(r[i]) || 0), 0));
    const ratio = (a, b) => { if (a < 0 || b < 0) return null; let m = 0, at = null; R.forEach(r => { const d = Math.abs(r[b]); if (d > 1e-12 * (mx(b) || 1)) { const q = Math.abs(r[a]) / d; if (q > m) { m = q; at = r[it]; } } }); return { m, at }; };
    const hr = ratio(hg, ie), kr = ratio(ke, ie);
    const judge = (q, lim, ko, en) => (q == null ? '' : `${T(ko, en)} ${(q.m * 100).toFixed(2)} %${q.at != null ? ' @ t=' + g6(q.at) : ''} → ${q.m <= lim ? T('좋음', 'OK') : T('큼 — 확인', 'high — check')} (${T('기준', 'limit')} ${lim * 100} %)`);
    const out = [`${nm}: ${R.length} ${T('줄', 'rows')}, ${T('열', 'columns')} ${H.join(' ')}`,
      `${T('끝', 'end')}${it >= 0 ? ' t=' + g6(last[it]) : ''}: ${[['IE', ie], ['KE', ke], ['HG', hg], ['WE', we]].filter(x => x[1] >= 0).map(([n, i]) => `${n} ${g6(last[i])}`).join(' · ')}`,
      judge(hr, 0.10, '아워글래스/내부 에너지 최대', 'max hourglass/internal'), judge(kr, 0.10, '운동/내부 에너지 최대(준정적 기준)', 'max kinetic/internal (quasi-static)'),
      bl >= 0 ? `${T('균형 오차 최대', 'max balance error')} ${(mx(bl) * 100).toFixed(3)} %` : ''].filter(Boolean);
    const n = Math.min(12, R.length), pick = [...new Set(Array.from({ length: n }, (_, i) => Math.round(i * (R.length - 1) / Math.max(1, n - 1))))];
    out.push(H.join('\t'), ...pick.map(i => R[i].map(g6).join('\t'))); return out.join('\n'); }

  SW.defCommand('energy', '에너지', '[hg] | file <glstat.csv|energy.csv>', ['에너지 확인: 마지막 풀이의 스텝별 변형 에너지 ie·외부 일 we·균형 오차, 요소 종류별 아워글래스 있음/없음(hg). file = 성형(swform glstat.csv)·비선형(swnl energy.csv) 표 요약(HG/IE·KE/IE 판정)',
    'Energy check: per-step strain energy ie, external work we, balance error, hourglass by element type (hg). file = summarise swform glstat.csv / swnl energy.csv (HG/IE, KE/IE)'], async o => {
    const a = o.pos.map(String), w = (a[0] || '').toLowerCase();
    if (w === 'file' || w === '파일') { const nm = a[1] || 'glstat.csv'; const r = await fileText(nm); if (!r) throw ERR(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir)·결과 보관함(result list) 확인`, `${nm} not found — check workdir / result list`); return { text: T('읽음: ', 'read: ') + r.from + '\n' + csvSummary(r.text, nm) }; }
    let text = ''; try { text = F().input().text; } catch (e) { }
    const run = (() => { try { return localStorage.getItem('swcad.fem.run') || 'web'; } catch (e) { return 'web'; } })();
    if (w === 'hg' || w === '아워글래스') return { text: text ? hgText(text, run) : T('해석 모델이 없습니다', 'no model') };
    const J = F().lastSolve ? F().lastSolve() : null; if (!J || J.ie == null) throw ERR('에너지가 든 풀이 결과가 없습니다 — analysis solve 먼저 (브라우저·내 PC Rust 솔버). 성형·비선형은 energy file glstat.csv · energy.csv', 'no solve result with energy — analysis solve first; forming/nonlinear: energy file …');
    const rows = (J.steps && J.steps.length ? J.steps : [{ step: 1, time: 1, ie: J.ie, we: J.we, umax: J.umax, elems: J.elems, removed: 0 }]);
    const bal = r => { const d = Math.max(Math.abs(r.ie), Math.abs(r.we)); return d > 0 ? (r.we - r.ie) / d : 0; };
    const worst = rows.reduce((s, r) => Math.max(s, Math.abs(bal(r))), 0);
    const head = T('스텝\t끝 시각\tie 변형 에너지 (mJ = N·mm)\twe 외부 일\t균형 오차\t최대 변위 mm\t요소(빠짐)', 'step\tend time\tie strain energy (mJ)\twe external work\tbalance\tumax mm\telements (removed)');
    const tx = rows.map(r => `${r.step}\t${g6(r.time)}\t${g6(r.ie)}\t${g6(r.we)}\t${(bal(r) * 100).toFixed(4)} %\t${g6(r.umax)}\t${r.elems != null ? r.elems : '-'}${r.removed ? ' (' + r.removed + ')' : ''}`);
    return { text: [head, ...tx, T(`균형 오차 최대 ${(worst * 100).toFixed(4)} % → ${worst < 1e-3 ? '좋음' : '큼 — 구속·결합 확인'} · 선형 정적이라 운동 에너지 0, 접촉 일 0`, `max balance error ${(worst * 100).toFixed(4)} % → ${worst < 1e-3 ? 'OK' : 'high — check restraints/couplings'} · linear static: no kinetic energy, no contact work`), text ? '\n' + hgText(text, run) : ''].join('\n'), steps: rows };
  }, { read: true });
})();
