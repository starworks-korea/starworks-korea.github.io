/* 169번 위상 최적화 글 명령 topo (대표님 12/25 21:56 KST "메쉬 덩어리 한번 해석한 다음에 하중되는 부분만 쪼개고 다시",
   "인터페이스를 만들 필요는 없지만 커맨드 상에서 할 수 있는 방법")
   - 계산 = 브라우저 안 Rust 솔버 femsolve.wasm 의 fs_topo (SIMP p=3 + 민감도 필터 + OC, Sigmund 99줄·Andreassen 88줄 공식), fs_cut (밀도로 잘라 새 .inp·겉면 STL)
   - 지금 해석 모델(analysis …·d·f 로 정한 정적 해석)을 그대로 씀. 설계 영역·남길 곳·비울 곳은 esel 로 고른 요소 → .inp 에 *ELSET TOPO_DESIGN/KEEP/VOID 를 붙여 넘김
   - 결과 = 요소 밀도 x(0~1). 절점 평균 밀도를 결과 색(dens)으로 보임. 내보낸 파일은 결과 보관함(result list)·작업 폴더로
   - 2단계 topo refine (V233.126): 밀도 ≥ thr 인 하중 길과 이웃 ring 겹만 요소를 쪼갬(fs_refine, 걸린 절점은 *EQUATION 으로 이웃 면에 묶음).
     쪼갠 격자는 이 창 안에만 두고(REF) 그 뒤 run·cut 이 그것을 씀. 모델(격자·하중·영역)이 바뀌면 자동으로 버림. 필터 반경은 성긴 격자 값으로 고정(격자 무관 모양)
   규칙(46번): eval·동적 import 없음. 화면 창 열지 않음. */
(function () {
  'use strict';
  if (!window.SW || !SW.defCommand) return;
  const KO = () => !!(window.SWLang && SWLang.ko);
  const T = (ko, en) => (KO() ? ko : en);
  const ERR = (ko, en) => new Error(T(ko, en));
  const F = () => { if (!window.SWFem || !SWFem.model) throw ERR('FEM 이 아직 준비되지 않았습니다', 'FEM not ready yet'); return SWFem; };
  const g6 = v => (v == null || !isFinite(v) ? '-' : Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? (+v).toExponential(4) : String(+(+v).toPrecision(6)));
  const BASE = 'ext/fem/';
  const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
  const ids = s => { const o = []; String(s || '').split(/[,\s]+/).forEach(t => { if (!t) return; const m = /^(\d+)(?:-(\d+))?$/.exec(t); if (!m) throw ERR(`번호: ${t}`, `ids: ${t}`); const a = +m[1], b = m[2] != null ? +m[2] : a; for (let i = a; i <= b; i++) o.push(i); }); return o; };
  const DEF = { vol: 0.4, p: 3, rmin: 0, move: 0.2, tol: 0.01, maxit: 100, emin: 1e-6, thr: 0.5, keepbc: 1 };
  const S = () => { const M = F().model(); if (!M.topo || typeof M.topo !== 'object') M.topo = {}; const t = M.topo; Object.keys(DEF).forEach(k => { if (t[k] == null) t[k] = DEF[k]; }); return t; };
  const save = () => { try { F().saveModel && F().saveModel(); } catch (e) { } };
  let LAST = null, CUT = null, CHECK = null, REF = null;   // REF = 쪼갠 격자 {base(원래 입력 지문), text, levels, elems, hanging}   // 마지막 반복 결과(JSON), 잘라낸 결과 {inp, stl, elems, vol}
  const say = m => { try { if (typeof notice === 'function') notice(m); } catch (e) { } };

  const selected = (a) => { const w = String(a[0] || 'sel').toLowerCase(); if (w === 'sel' || w === '고른것') { const A = F().apdl; const s = A && A.eSel ? [...A.eSel()] : []; if (!s.length) throw ERR('고른 요소가 없습니다 — esel s … 먼저', 'no elements selected — esel s … first'); return s; } if (w === 'none' || w === '없음' || w === 'clear') return []; return ids(a.join(',')); };
  const elsetText = (nm, L) => { if (!L || !L.length) return ''; const o = ['*ELSET, ELSET=' + nm]; for (let i = 0; i < L.length; i += 16) o.push(L.slice(i, i + 16).join(', ')); return o.join('\n') + '\n'; };
  const hash = s0 => { const s = s0.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '');   // 머리줄 내보낸 시각은 빼고 비교
    let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h + ':' + s.length; };
  function input() {   // 쪼갠 격자가 있고 원래 모델이 그대로면 쪼갠 격자
    const b = baseInput(); if (!REF) return b;
    if (REF.base === hash(b.text)) return { name: b.name, text: REF.text, refined: true };
    REF = null; const t = S(); t.x = null; t.ids = null; say(T('모델이 바뀌어 쪼갠 격자를 버렸습니다 (topo refine 다시)', 'model changed — refined mesh dropped (topo refine again)')); return b;
  }
  function baseInput() {
    const t = S(); let r; try { r = F().input(); } catch (e) { throw ERR('해석 모델이 없습니다 — 격자·구속·하중을 먼저 (analysis … · d · f)', 'no analysis model — mesh, restraints and loads first'); }
    let txt = r.text; const add = elsetText('TOPO_DESIGN', t.design) + elsetText('TOPO_KEEP', t.keep) + elsetText('TOPO_VOID', t.void);
    if (add) { const i = txt.search(/^\s*\*STEP\b/im); if (i < 0) throw ERR('.inp 에 *STEP 이 없습니다', 'no *STEP'); txt = txt.slice(0, i) + add + txt.slice(i); }
    return { name: r.name, text: txt };
  }
  const optText = (t, x, chunk) => [`vol=${t.vol} p=${t.p} move=${t.move} tol=${t.tol} emin=${t.emin} keepbc=${t.keepbc ? 1 : 0} maxit=${chunk}`, t.rmin > 0 ? `rmin=${t.rmin}` : '', t.design && t.design.length ? 'design=TOPO_DESIGN' : '', t.keep && t.keep.length ? 'keep=TOPO_KEEP' : '', t.void && t.void.length ? 'void=TOPO_VOID' : ''].filter(Boolean).join(' ') + (x ? '\nX=' + x.join(',') : '');
  function work(op, text, opt) {
    return new Promise(res => { let w; try { w = new Worker(new URL(BASE + 'femsolve_worker.js' + VERQ, location.href).href); } catch (e) { return res({ err: T('일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message }); }
      w.onmessage = e => { w.terminate(); res(e.data); }; w.onerror = e => { w.terminate(); res({ err: T('브라우저 메모리가 모자라거나 일꾼이 멈췄습니다', 'worker stopped or out of memory') + (e.message ? ' (' + e.message + ')' : '') }); };
      w.postMessage({ wasm: new URL(BASE + 'femsolve.wasm' + VERQ, location.href).href, text, op, opt }); });
  }
  function show(J) {   // 절점 밀도 → 결과 색 dens
    try { const rows = J.nodes.map((n, i) => n + ' ' + J.nd[i]).join('\n'); F().applyRes && F().applyRes('topo_density', 'COLUMNS node dens\n' + rows); } catch (e) { }
  }
  const statusText = () => { const t = S(); const n = a => (a && a.length ? a.length + T('개', '') : '-');
    const head = T(`설계 영역 ${t.design && t.design.length ? t.design.length + '개 요소' : '전부'} · 남김 ${n(t.keep)} · 비움 ${n(t.void)} · 부피 ${t.vol} · p ${t.p} · rmin ${t.rmin || '자동(평균 요소 ×1.5)'} · move ${t.move} · tol ${t.tol} · maxit ${t.maxit}`,
      `design ${t.design && t.design.length ? t.design.length + ' elems' : 'all'} · keep ${n(t.keep)} · void ${n(t.void)} · vol ${t.vol} · p ${t.p} · rmin ${t.rmin || 'auto (1.5× mean size)'} · move ${t.move} · tol ${t.tol} · maxit ${t.maxit}`);
    const rf = REF ? '\n' + T(`쪼갠 격자: ${REF.levels}번 쪼갬 · 요소 ${REF.elems} · 걸린 절점 ${REF.hanging} (topo refine off 로 되돌림)`, `refined mesh: ${REF.levels} level(s) · ${REF.elems} elements · ${REF.hanging} hanging nodes (topo refine off to undo)`) : '';
    if (!LAST) return head + rf + (t.x ? T(`\n— 저장된 밀도 ${t.x.length}개 (topo run 으로 이어서)`, `\n— stored densities ${t.x.length} (topo run continues)`) : T('\n— 아직 풀지 않음: topo run', '\n— not run yet: topo run'));
    return head + rf + '\n' + T(`반복 ${t.it || LAST.it} · c(컴플라이언스, N·mm) ${g6(LAST.c)} · 부피 ${g6(LAST.vol)} · 변화 ${g6(LAST.change)} · 회색(0.1~0.9) ${(LAST.gray * 100).toFixed(1)} % · ${LAST.done ? '수렴' : '아직'}`,
      `iterations ${t.it || LAST.it} · c (compliance, N·mm) ${g6(LAST.c)} · vol ${g6(LAST.vol)} · change ${g6(LAST.change)} · gray ${(LAST.gray * 100).toFixed(1)} % · ${LAST.done ? 'converged' : 'not yet'}`); };

  async function run(o) {
    const t = S(), inp = input(); const want = o.pos[1] != null && isFinite(+o.pos[1]) ? +o.pos[1] : t.maxit; const chunk = Math.max(1, Math.min(10, want));
    if (o.kv.fresh != null || o.kv.new != null) { t.x = null; t.hist = []; t.it = 0; }
    if (t.x && t.ids && t.ids.length !== t.x.length) { t.x = null; }
    let done = 0, J = null; const t0 = performance.now(); t.hist = t.hist || []; t.it = t.it || 0;
    while (done < want) {
      const r = await work('topo', inp.text, optText(t, t.x, Math.min(chunk, want - done))); if (r.err) { if (/이어 풀 밀도 수|격자가 바뀌었/.test(r.err)) { t.x = null; continue; } throw new Error(r.err); }
      J = JSON.parse(r.json); if (t.ids && J.ids.length !== t.ids.length) t.hist = [];
      t.x = J.x; t.ids = J.ids; J.hist.forEach(h => { t.it++; t.hist.push([t.it, h[0], h[1], h[2]]); }); done += J.it; LAST = J;
      say(T(`위상 최적화 ${t.it}회 · c ${g6(J.c)} · 부피 ${g6(J.vol)} · 변화 ${g6(J.change)} · ${((performance.now() - t0) / 1000).toFixed(1)} 초`, `topology ${t.it} it · c ${g6(J.c)} · vol ${g6(J.vol)} · change ${g6(J.change)} · ${((performance.now() - t0) / 1000).toFixed(1)} s`));
      if (J.done) break;
    }
    CUT = null; save(); show(J);
    const H = t.hist, pick = H.filter((h, i) => i === 0 || h[0] % 10 === 0 || i === H.length - 1).slice(-12);
    return { text: [T(`위상 최적화 ${done}회 더 풂 (모두 ${t.it}회, ${((performance.now() - t0) / 1000).toFixed(1)} 초) — ${J.done ? '수렴 (밀도 변화 < tol)' : '아직 수렴 안 함: topo run 으로 이어서'}`, `${done} more iterations (total ${t.it}, ${((performance.now() - t0) / 1000).toFixed(1)} s) — ${J.done ? 'converged' : 'not converged: topo run again'}`),
      T(`요소 ${J.elems} (바뀌는 것 ${J.free}, 하중·구속 닿아 남김 ${J.keepbc || 0}) · 필터 반경 ${g6(J.rmin)} mm`, `elements ${J.elems} (design ${J.free}, kept at loads/supports ${J.keepbc || 0}) · filter radius ${g6(J.rmin)} mm`) + (J.elems < 600 ? T(' · 요소가 적어 모양이 거칠게 나옵니다 — 육면체 격자는 같은 크기에서 사면체보다 요소가 1/6 이니 mesh size 를 반으로 줄이거나 mesh elem tet', ' · few elements, coarse shape — hex meshes have ~1/6 the elements of tets at the same size: halve mesh size or use mesh elem tet') : ''),
      T('반복\tc (N·mm)\t부피\t변화', 'it\tc (N·mm)\tvol\tchange'), ...pick.map(h => `${h[0]}\t${g6(h[1])}\t${g6(h[2])}\t${g6(h[3])}`),
      T(`회색(0.1~0.9) ${(J.gray * 100).toFixed(1)} % · 결과 색 = 밀도(dens) · 다음: topo cut 0.5 → topo check → topo export stl`, `gray ${(J.gray * 100).toFixed(1)} % · colour = density (dens) · next: topo cut 0.5 → topo check → topo export stl`),
      ...(J.warn || []).map(w => '⚠ ' + w)].join('\n'), c: J.c, vol: J.vol, it: t.it, done: J.done };
  }
  async function cut(o) {
    const t = S(); if (!t.x) throw ERR('밀도가 없습니다 — topo run 먼저', 'no densities — topo run first');
    const thr = o.pos[1] != null && isFinite(+o.pos[1]) ? +o.pos[1] : t.thr; if (!(thr > 0 && thr < 1)) throw ERR('자르는 값은 0 과 1 사이 (보통 0.5)', 'threshold in (0,1), usually 0.5');
    const inp = input(); const r = await work('cut', inp.text, thr + '\n' + t.x.join(',')); if (r.err) throw new Error(r.err);
    const J = JSON.parse(r.json); CUT = { inp: r.frd, stl: r.stl || '', elems: J.elems, vol: J.vol, thr, name: inp.name.replace(/\.inp$/i, '') + '_topo' }; t.thr = thr; save();
    return { text: T(`밀도 ${thr} 이상만 남긴 새 모델: 요소 ${J.elems}개 · 부피 ${(J.vol * 100).toFixed(1)} % (요소 세트 TOPO_SOLID)${J.islands ? ` · 떠 있는 조각 요소 ${J.islands}개 뺌` : ''}${CUT.stl ? ' · 겉면 STL 준비' : ' · 2D 라 STL 없음'} — topo check 로 다시 풀어 확인, topo export inp|stl 로 내보내기`,
      `new model with density ≥ ${thr}: ${J.elems} elements · volume ${(J.vol * 100).toFixed(1)} % (elset TOPO_SOLID)${J.islands ? ` · ${J.islands} floating elements removed` : ''}${CUT.stl ? ' · surface STL ready' : ' · 2D: no STL'} — topo check to re-solve, topo export inp|stl`), elems: J.elems, vol: J.vol };
  }
  async function refine(o) {
    const t = S(), a1 = String(o.pos[1] || '').toLowerCase();
    if (a1 === 'off' || a1 === '끔' || a1 === 'undo') { const had = !!REF; REF = null; t.x = null; t.ids = null; LAST = null; CUT = null; save(); return { text: had ? T('쪼갠 격자를 버리고 원래 격자로 (밀도도 지움 — topo run)', 'refined mesh dropped, back to the original mesh (densities cleared — topo run)') : T('쪼갠 격자가 없습니다', 'no refined mesh') }; }
    if (!t.x) throw ERR('밀도가 없습니다 — 먼저 성긴 격자로 topo run', 'no densities — topo run on the coarse mesh first');
    const thr = o.kv.thr != null ? +o.kv.thr : (a1 && isFinite(+a1) ? +a1 : 0.3), ring = o.kv.ring != null ? Math.max(0, Math.round(+o.kv.ring)) : 1;
    if (!(thr >= 0 && thr < 1)) throw ERR('topo refine [thr:0.3] [ring:1] — thr 는 0~1 (이 밀도 이상을 쪼갬)', 'topo refine [thr:0.3] [ring:1] — thr in 0..1');
    const b = baseInput(), inp = input(); const t0 = performance.now();
    const r = await work('refine', inp.text, thr + '\n' + ring + '\n' + t.x.join(',')); if (r.err) throw new Error(r.err);
    const J = JSON.parse(r.json);
    if (!(t.rmin > 0) && LAST && LAST.rmin) t.rmin = +(+LAST.rmin).toPrecision(4);   // 필터 반경을 성긴 격자 값으로 고정 → 쪼개도 같은 굵기의 모양
    REF = { base: hash(b.text), text: r.frd, levels: (REF ? REF.levels : 0) + 1, elems: J.elems, hanging: J.hanging };
    t.x = J.x; t.ids = J.ids; t.refine = { thr, ring, levels: REF.levels }; LAST = null; CUT = null; CHECK = null; save();
    return { text: [T(`하중 길 쪼갬 (${REF.levels}번째): 밀도 ≥ ${thr} 와 이웃 ${ring}겹 요소 ${J.refined}개 → 요소 ${J.elems0} → ${J.elems} · 새 절점 ${J.nodes_added} · 걸린 절점 ${J.hanging}개는 이웃 면에 묶음(*EQUATION) · ${((performance.now() - t0) / 1000).toFixed(1)} 초`,
        `refined load paths (level ${REF.levels}): ${J.refined} elements with density ≥ ${thr} plus ${ring} ring(s) → elements ${J.elems0} → ${J.elems} · new nodes ${J.nodes_added} · ${J.hanging} hanging nodes tied (*EQUATION) · ${((performance.now() - t0) / 1000).toFixed(1)} s`),
      J.skipped_bc ? T(`하중·구속이 닿은 요소 ${J.skipped_bc}개는 쪼개지 않음 (힘·구속 그대로)`, `${J.skipped_bc} elements at loads/supports left as is`) : '',
      T(`필터 반경 ${g6(t.rmin)} mm 로 고정 · 밀도는 부모 값을 이어받음 · 다음: topo run (이어서) → topo cut 0.5 → topo check`, `filter radius fixed at ${g6(t.rmin)} mm · densities inherited · next: topo run → topo cut 0.5 → topo check`),
      ...(J.warn || []).map(w => '⚠ ' + w)].filter(Boolean).join('\n'), elems: J.elems, hanging: J.hanging, refined: J.refined };
  }
  async function check() {
    if (!CUT) throw ERR('잘라낸 모델이 없습니다 — topo cut 먼저', 'no cut model — topo cut first');
    const full = F().input(); const [a, b] = await Promise.all([work(null, CUT.inp), work(null, full.text)]); if (a.err) throw new Error(a.err); if (b.err) throw new Error(b.err);
    const A = JSON.parse(a.json), B = JSON.parse(b.json); const cA = 2 * A.ie, cB = 2 * B.ie; CHECK = { umax: A.umax, c: cA, full_umax: B.umax, full_c: cB, elems: A.elems, vol: CUT.vol };
    return { text: [T('잘라낸 모델을 다시 풂 (같은 구속·하중, 진짜 소재)', 'cut model re-solved (same restraints/loads, real material)'),
      T('모델\t요소\t부피\t최대 변위 mm\tc (N·mm)', 'model\telements\tvolume\tumax mm\tc (N·mm)'),
      `${T('꽉 찬 덩어리', 'full block')}\t${B.elems}\t100 %\t${g6(B.umax)}\t${g6(cB)}`,
      `${T('위상 최적화', 'optimised')}\t${A.elems}\t${(CUT.vol * 100).toFixed(1)} %\t${g6(A.umax)}\t${g6(cA)}`,
      T(`무게 ${(100 - CUT.vol * 100).toFixed(1)} % 줄임 · 처짐 ${g6(A.umax / B.umax)} 배 · 무게당 강성(c×부피) ${g6((cB) / (cA * CUT.vol))} 배`, `mass −${(100 - CUT.vol * 100).toFixed(1)} % · deflection ×${g6(A.umax / B.umax)} · stiffness per mass (c×vol) ×${g6(cB / (cA * CUT.vol))}`),
      ...(A.warn || []).map(w => '⚠ ' + w)].join('\n'), umax: A.umax, c: cA, full_umax: B.umax, full_c: cB };
  }
  async function exportIt(o) {
    const what = String(o.pos[1] || 'stl').toLowerCase(), t = S();
    if (what === 'hist' || what === 'csv') { const nm = o.pos[2] || 'topo_hist.csv'; const txt = 'it,c_Nmm,vol,change\n' + (t.hist || []).map(h => h.join(',')).join('\n') + '\n'; if (window.SWOut) await SWOut.put(nm, txt, { note: 'topo hist' }); return { text: T(`반복 기록 ${(t.hist || []).length}줄 → ${nm} (결과 보관함)`, `history ${(t.hist || []).length} rows → ${nm}`) }; }
    if (what === 'dens' || what === 'x') { const nm = o.pos[2] || 'topo_density.csv'; if (!t.x) throw ERR('밀도가 없습니다', 'no densities'); const txt = 'elem,x\n' + t.ids.map((id, i) => id + ',' + t.x[i]).join('\n') + '\n'; if (window.SWOut) await SWOut.put(nm, txt, { note: 'topo density' }); return { text: T(`요소 밀도 ${t.x.length}개 → ${nm}`, `element densities ${t.x.length} → ${nm}`) }; }
    if (!CUT) throw ERR('잘라낸 모델이 없습니다 — topo cut 먼저', 'no cut model — topo cut first');
    if (what === 'mesh' || what === 'refined') { if (!REF) throw ERR('쪼갠 격자가 없습니다 — topo refine', 'no refined mesh — topo refine'); const nm = o.pos[2] || 'topo_refined.inp'; if (window.SWOut) await SWOut.put(nm, REF.text, { note: 'topo refined mesh' }); return { text: T(`쪼갠 격자 .inp (걸린 절점 *EQUATION 포함) → ${nm}`, `refined mesh .inp (hanging-node *EQUATION) → ${nm}`) }; }
    if (what === 'inp') { const nm = o.pos[2] || CUT.name + '.inp'; if (window.SWOut) await SWOut.put(nm, CUT.inp, { note: 'topo cut' }); return { text: T(`잘라낸 격자 .inp → ${nm} (cdread ${nm} 로 다시 읽어 확인)`, `cut mesh .inp → ${nm} (cdread ${nm} to read back)`) }; }
    if (what === 'stl') { if (!CUT.stl) throw ERR('2D 모델은 STL 이 없습니다 — topo export inp', '2D model has no STL — topo export inp'); const nm = o.pos[2] || CUT.name + '.stl'; if (window.SWOut) await SWOut.put(nm, CUT.stl, { note: 'topo surface' }); return { text: T(`겉면 STL ${(CUT.stl.match(/facet normal/g) || []).length}개 삼각형 → ${nm} (격자 그대로의 계단 겉면 — 매끈하게는 2단계)`, `surface STL ${(CUT.stl.match(/facet normal/g) || []).length} triangles → ${nm} (stair-step surface; smoothing in stage 2)`) }; }
    throw ERR('topo export stl|inp|mesh|hist|dens [파일 이름]', 'topo export stl|inp|mesh|hist|dens [file]');
  }

  window.SWTopo = { state: () => S(), last: () => LAST, cutModel: () => CUT, checked: () => CHECK, refined: () => REF, input, baseInput };
  SW.defCommand('topo', '위상최적화', 'status | region sel|all|1-20 | keep sel|none | void sel|none | vol 0.4 | opt p:3 rmin:3 move:0.2 tol:0.01 maxit:100 | run [n] [fresh:] | refine [thr:0.3] [ring:1] | refine off | get c|vol|it|change|gray | hist | cut [0.5] | check | export stl|inp|mesh|hist|dens [file] | reset',
    ['위상 최적화(SIMP, Ansys Topology Optimization·OptiStruct DTPL 같은 일): 지금 정적 해석 모델(구속·하중)에서 남길 부피만큼 가장 단단한 모양을 찾음. 예: topo vol 0.4 → topo run → topo refine (하중 길만 쪼갬) → topo run → topo cut 0.5 → topo check → topo export stl. 설계 영역·남길 곳은 esel 로 골라 topo region sel / topo keep sel',
      'Topology optimisation (SIMP, like Ansys Topology Optimization / OptiStruct DTPL): stiffest layout for the volume fraction on the current static model. e.g. topo vol 0.4 → topo run → topo refine (refine load paths) → topo run → topo cut 0.5 → topo check → topo export stl'], async o => {
      const a = o.pos.map(String), w = (a[0] || 'status').toLowerCase(), t = S();
      if (w === 'status' || w === '상태') return { text: statusText() };
      if (w === 'region' || w === 'design' || w === '영역') { const all = /^(all|전부)$/i.test(a[1] || ''); t.design = all ? null : selected(a.slice(1)); t.x = null; t.hist = []; t.it = 0; LAST = null; save(); return { text: T(`설계 영역: ${all ? '전부' : t.design.length + '개 요소'} (밖은 그대로 남김)`, `design region: ${all ? 'all' : t.design.length + ' elements'} (others kept solid)`) + '\n' + statusText() }; }
      if (w === 'keep' || w === '남김') { t.keep = selected(a.slice(1)); t.x = null; save(); return { text: T(`꼭 남길 요소 ${t.keep.length}개 (밀도 1 고정 — 볼트 자리·하중 면)`, `keep ${t.keep.length} elements (density fixed 1)`) }; }
      if (w === 'void' || w === '비움') { t.void = selected(a.slice(1)); t.x = null; save(); return { text: T(`꼭 비울 요소 ${t.void.length}개 (밀도 0 고정)`, `void ${t.void.length} elements (density fixed 0)`) }; }
      if (w === 'vol' || w === '부피') { const v = +a[1]; if (!(v > 0 && v < 1)) throw ERR('topo vol 0.4 (남길 부피 비율 0~1)', 'topo vol 0.4 (volume fraction 0..1)'); t.vol = v; save(); return { text: statusText() }; }
      if (w === 'opt' || w === 'option' || w === '옵션') { Object.keys(o.kv).forEach(k => { const kk = k === 'penal' ? 'p' : k === 'mv' ? 'move' : k; if (!(kk in DEF)) throw ERR(`모르는 옵션 ${k} — p rmin move tol maxit emin thr vol keepbc`, `unknown option ${k}`); const v = +o.kv[k]; if (!isFinite(v) || v < 0) throw ERR(`${k}: 숫자`, `${k}: number`); t[kk] = kk === 'maxit' ? Math.max(1, Math.round(v)) : v; }); save(); return { text: statusText() }; }
      if (w === 'run' || w === '풀기') return run(o);
      if (w === 'get') { if (!LAST) throw ERR('결과 없음 — topo run', 'no result — topo run'); const k = (a[1] || 'c').toLowerCase(); const v = k === 'it' ? t.it : LAST[k]; if (v == null) throw ERR('topo get c|vol|it|change|gray', 'topo get c|vol|it|change|gray'); return { text: String(typeof v === 'number' ? g6(v) : v), value: v }; }
      if (w === 'hist' || w === '기록') { const H = t.hist || []; if (!H.length) throw ERR('기록 없음 — topo run', 'no history — topo run'); return { text: T('반복\tc (N·mm)\t부피\t변화\n', 'it\tc (N·mm)\tvol\tchange\n') + H.map(h => `${h[0]}\t${g6(h[1])}\t${g6(h[2])}\t${g6(h[3])}`).join('\n') }; }
      if (w === 'refine' || w === '쪼개기' || w === '세분') return refine(o);
      if (w === 'cut' || w === '자르기') return cut(o);
      if (w === 'check' || w === '확인') return check();
      if (w === 'export' || w === '내보내기') return exportIt(o);
      if (w === 'show' || w === '보기') { if (!LAST) throw ERR('결과 없음 — topo run', 'no result — topo run'); show(LAST); return { text: T('결과 색 = 밀도(dens)', 'colour = density (dens)') }; }
      if (w === 'reset' || w === '지움') { F().model().topo = {}; LAST = null; CUT = null; REF = null; save(); return { text: T('위상 최적화 설정·밀도를 지웠습니다', 'topology settings and densities cleared') }; }
      throw ERR('topo status | region | keep | void | vol | opt | run | refine | get | hist | cut | check | export | reset', 'topo status | region | keep | void | vol | opt | run | refine | get | hist | cut | check | export | reset');
    }, { read: false });
})();
