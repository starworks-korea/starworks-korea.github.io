/* PCM·직물 반구 드레이핑 해석 글 명령 — drape …  (blank.js 를 틀로, 12/27, 스타CAE 크래프트 전용)
   솔버 = starworks-cae-library MOD-021 swdyna 의 swdyna::drape (PC 실행 파일 swdrape 와 같은 함수, DRAPE.md)를 wasm(swdyna.wasm:
   sd_drape_check·sd_drape_deck·sd_drape — 블랭킹과 같은 파일)으로. 풀이는 일꾼(swdyna_worker.js)에서 — 평직 격자 6 mm 약 1.5~2분.
   결과 글·"검증 상태"·"검증 전 참고값" 문구는 솔버(drape.rs)가 만든 것을 그대로 보임 — 검증이 더 되면 솔버만 고침.
   약속(대표님 카드 "스타캐드 화면 명령도 같이", 12/27): 평직 한 장만 검증됨(그물 정해, 격자 6 mm 최대 전단각 33.1~33.5°), UD 적층은 "검증 전 참고값".
   규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
  const LS = 'swcae.drape';
  const DEF = { fabric: 'woven', mesh: 6 };   // 나머지(time 0.1 · friction coulomb · temp 80 · vreal 0.5)는 솔버 기본
  const KEYS = ['fabric', 'mesh', 'time', 'friction', 'temp', 'vreal'];
  const HELP = T(
    'drape set fabric=woven|ud090 mesh=<격자 mm 2~12, 6> [time=0.1 friction=coulomb|film temp=80 vreal=0.5] → drape check → drape solve → drape result · drape show [ply=1|2] [view=iso|top] · drape write · drape deck · drape status · drape cancel · drape reset',
    'drape set fabric=woven|ud090 mesh=<mesh mm 2-12, 6> [time=0.1 friction=coulomb|film temp=80 vreal=0.5] → drape check → drape solve → drape result · drape show [ply=1|2] [view=iso|top] · drape write · drape deck · drape status · drape cancel · drape reset');
  const LIMITS = T('고정 형상: 반구 펀치 Ø100·깊이 50·장 240×240(1/4 대칭)·다이 구멍 R 55(가정). 평직 한 장 = 그물(fishnet) 정해로 검증됨(격자 6 mm 최대 전단각 33.1~33.5°, 공개 시험 39°와는 다이·장·물성 가정 몫 약 6° 차이). UD 적층 [0/90] = 검증 전 참고값(성형 시간을 바꾸면 값이 달라짐).',
    'Fixed shape: hemisphere punch Ø100, depth 50, sheet 240×240 (quarter symmetry), die opening R 55 (assumed). Woven single ply = verified against the fishnet solution (6 mm mesh max shear 33.1-33.5°; the public test 39° differs ~6° by die/sheet/material assumptions). UD [0/90] stack = reference value before validation (changes with forming time).');
  let P = null, RES = null, RUN = null;
  const load = () => { if (P) return; try { P = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { } if (!P || typeof P !== 'object') P = { ...DEF }; };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(P)); } catch (e) { } };
  const ptext = (q) => Object.entries(q || P).map(([k, v]) => `${k}=${v}`).join(' ');
  let W = null;
  const wurl = () => new URL(BASE + 'swdyna.wasm' + VERQ, location.href).href;
  async function wasm() { if (W) return W; const r = await fetch(wurl()); if (!r.ok) throw new Error(T('swdyna.wasm 을 받지 못했습니다', 'cannot fetch swdyna.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; if (!W.sd_drape_check) throw new Error(T('이 swdyna.wasm 에 드레이핑 입구가 없습니다(0.8.4 전 판)', 'this swdyna.wasm has no draping entry (before 0.8.4)')); return W; }
  async function call(fn, text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.sd_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X[fn](p, b.length); X.sd_free(p, b.length); return new TextDecoder().decode(new Uint8Array(X.memory.buffer, X.sd_out_ptr(), X.sd_out_len()).slice()); }
  const err = rep => { const l = rep.split('\n').find(x => /^# error/.test(x)); if (l) throw new Error(l.replace(/^# error\s*/, '')); };
  // 솔버 답: [text] 요약 · [file 이름] 내용 …
  function split(rep) { const o = { text: '', files: {} }; let cur = null, buf = [];
    const flush = () => { if (cur === 'text') o.text = buf.join('\n'); else if (cur) o.files[cur] = buf.join('\n'); };
    rep.split('\n').forEach(l => { const m = /^\[(text|file ([^\]]+))\]$/.exec(l); if (m) { flush(); cur = m[2] || 'text'; buf = []; } else buf.push(l); }); flush(); return o; }
  // 요약 글에서 수만 뽑음(글 자체는 그대로 보임)
  function nums(text) { const J = { plies: [] }; const n = re => { const m = re.exec(text); return m ? +m[1] : null; };
    J.energy_ratio = n(/에너지 비 ([\d.]+)/); J.ke_pct = n(/운동\/외부 일 ([\d.]+) %/); J.hg_pct = n(/아워글래스 [\d.]+ \(외부 일의 ([\d.]+) %\)/); J.steps = n(/걸음 (\d+)/);
    const st = /- 검증 상태: ([^\n]*)/.exec(text); J.status = st ? st[1].replace(/\*\*/g, '') : '';
    J.validated = /검증됨/.test(J.status) && !/검증 전/.test(J.status);
    const L = text.split('\n'); let cur = null;
    L.forEach(l => { const m = /층 (\d+) \(각 ([\d.-]+)°\): 반구 위 최대 전단각 \*\*([\d.]+)°\*\* \(x ([\d.-]+), y ([\d.-]+) mm\)[^\n]*?시험 ([\d.]+)°[^\n]*?가장자리 ([\d.]+) mm, 45° 모서리 ([\d.]+) mm/.exec(l);
      if (m) { cur = { ply: +m[1], angle: +m[2], shear_max_deg: +m[3], at_mm: [+m[4], +m[5]], test_deg: +m[6], drawin_edge_mm: +m[7], drawin_corner_mm: +m[8], rms_fishnet_deg: null }; J.plies.push(cur); return; }
      const r = /그물 정해와 차이[^\n]*RMS ([\d.]+)°/.exec(l); if (r && cur) cur.rms_fishnet_deg = +r[1]; });
    J.shear_max_deg = J.plies.length ? Math.max(...J.plies.map(p => p.shear_max_deg)) : null; return J; }
  const energyWarn = J => { const w = []; if (J.energy_ratio != null && Math.abs(J.energy_ratio - 1) > 0.02) w.push(T(`에너지 비 ${J.energy_ratio}`, `energy ratio ${J.energy_ratio}`)); if (J.ke_pct != null && J.ke_pct > 5) w.push(T(`운동/외부 일 ${J.ke_pct} %`, `kinetic/external ${J.ke_pct} %`));
    return w.length ? T(`⚠ 풀이 품질: ${w.join(' · ')} — 기준(에너지 비 1±0.02, 운동 5 % 이하) 밖. time 을 늘려(예: drape set time=0.2) 다시 풀어 보십시오.`, `⚠ solve quality: ${w.join(' · ')} — outside (energy ratio 1±0.02, kinetic ≤5 %). Increase time (drape set time=0.2) and solve again.`) : ''; };
  const clean = t => t.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/계산 0\.0 s · /, '').trim();
  function report(R) { const J = R.J, head = [];
    if (!J.validated) head.push(T('⚠ 검증 전 참고값 — ', '⚠ reference value before validation — ') + (J.status || T('UD 적층', 'UD stack')));
    const ew = energyWarn(J); if (ew) head.push(ew);
    return (head.length ? head.join('\n') + '\n' : '') + clean(R.S.text) + (R.ms != null ? T(`\n크롬 안 ${(R.ms / 60000).toFixed(1)}분 · 그림: drape show`, `\n${(R.ms / 60000).toFixed(1)} min in the browser · picture: drape show`) : ''); }
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다`, `${nm} not found`)); }
  void readAny;

  function start(text) {
    return new Promise((res, rej) => { let w; try { w = new Worker(new URL(BASE + 'swdyna_worker.js' + VERQ, location.href).href); } catch (e) { return rej(new Error(T('이 브라우저는 일꾼(Worker)을 못 씁니다: ', 'Web Worker unavailable: ') + e.message)); }
      RUN = { w, t0: Date.now(), p: { ...P } };
      w.onmessage = e => { w.terminate(); const r = e.data; RUN = null; if (r.err) return rej(new Error('swdyna: ' + r.err)); try { err(r.out); } catch (x) { return rej(x); } res(r); };
      w.onerror = e => { w.terminate(); RUN = null; rej(new Error('swdyna: ' + (e.message || 'worker error'))); };
      w.postMessage({ wasm: wurl(), fn: 'sd_drape', text }); });
  }
  const say = t => { try { if (typeof window.notice === 'function') window.notice(t); } catch (e) { } };

  /* ───── 전단각 그림: _shear.vtk(칸마다 네 점, 점 자료 shear_deg·ply) → 캔버스. 1/4 풀이를 앞뒤·좌우로 뒤집어 전체로 보임 ───── */
  function vtk(txt) { const L = txt.split('\n'); let i = 0; const P3 = [], S = [], PL = [];
    while (i < L.length && !/^POINTS/.test(L[i])) i++; const np = +(L[i] || '').split(/\s+/)[1] || 0; i++;
    for (let k = 0; k < np; k++, i++) { const v = L[i].trim().split(/\s+/).map(Number); P3.push(v); }
    const rd = (name, arr) => { let j = L.findIndex(l => l.startsWith('SCALARS ' + name)); if (j < 0) return; j += 2; for (let k = 0; k < np; k++) arr.push(+L[j + k]); };
    rd('shear_deg', S); rd('ply', PL); const q = []; for (let k = 0; k + 3 < np; k += 4) q.push({ p: [P3[k], P3[k + 1], P3[k + 2], P3[k + 3]], g: S[k], ply: PL[k] || 1 }); return q; }
  const cmap = g => { const t = Math.max(0, Math.min(1, g / 45)); const st = [[0, [49, 54, 149]], [0.25, [69, 117, 180]], [0.45, [145, 191, 219]], [0.6, [254, 224, 144]], [0.75, [252, 141, 89]], [1, [215, 48, 39]]];
    for (let k = 1; k < st.length; k++) if (t <= st[k][0]) { const a = st[k - 1], b = st[k], u = (t - a[0]) / (b[0] - a[0]); return `rgb(${a[1].map((c, m) => Math.round(c + u * (b[1][m] - c))).join(',')})`; } return 'rgb(215,48,39)'; };
  function draw(cv, quads, view) {
    const ctx = cv.getContext('2d'), Wd = cv.width, Hd = cv.height; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, Wd, Hd);
    const all = []; [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([sx, sy]) => quads.forEach(q => all.push({ p: q.p.map(v => [v[0] * sx, v[1] * sy, v[2]]), g: q.g })));
    const az = -Math.PI / 4, el = view === 'top' ? Math.PI / 2 : 0.6, ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const pr = v => { const x = v[0] * ca - v[1] * sa, y = v[0] * sa + v[1] * ca; return [x, y * se + v[2] * ce, y * ce - v[2] * se]; };   // [화면 x, 화면 y(위+), 깊이]
    const pj = all.map(q => { const s = q.p.map(pr); return { s, d: s.reduce((a, v) => a + v[2], 0) / 4, g: q.g }; });
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; pj.forEach(q => q.s.forEach(v => { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }));
    const sc = Math.min((Wd - 90) / (x1 - x0 || 1), (Hd - 30) / (y1 - y0 || 1)), ox = 15 - x0 * sc, oy = Hd - 15 + y0 * sc;
    pj.sort((a, b) => b.d - a.d).forEach(q => { ctx.beginPath(); q.s.forEach((v, k) => { const X = ox + v[0] * sc, Y = oy - v[1] * sc; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.fillStyle = cmap(Math.abs(q.g)); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 0.5; ctx.stroke(); });
    const lx = Wd - 60, ly = 34, lh = Hd - 70; for (let k = 0; k <= 45; k++) { ctx.fillStyle = cmap(k); ctx.fillRect(lx, ly + lh * (1 - k / 45) - lh / 45, 14, lh / 45 + 1); }
    ctx.fillStyle = '#222'; ctx.font = '11px sans-serif'; [0, 15, 30, 45].forEach(k => ctx.fillText(k + '°', lx + 18, ly + lh * (1 - k / 45) + 4)); ctx.fillText(T('전단각', 'shear'), lx - 8, ly - 14);
  }
  function show(R, ply, view) {
    const f = Object.keys(R.S.files).find(n => /_shear\.vtk$/.test(n)); if (!f) throw new Error(T('전단각 파일이 없습니다', 'no shear file'));
    const Q = vtk(R.S.files[f]), plies = [...new Set(Q.map(q => q.ply))].sort(), pl = plies.includes(ply) ? ply : plies[0], q = Q.filter(x => x.ply === pl);
    const gmax = Math.max(...q.map(x => Math.abs(x.g))), sp = (R.J.plies.find(x => x.ply === pl) || {}).shear_max_deg; let w = document.getElementById('swdrapewin');
    if (!w) { w = document.createElement('div'); w.id = 'swdrapewin'; w.style.cssText = 'position:fixed;right:24px;top:80px;z-index:9000;background:#fff;border:1px solid #9aa;box-shadow:0 4px 18px rgba(0,0,0,.25);font:12px sans-serif;';
      w.innerHTML = '<div class="dt" style="display:flex;align-items:center;gap:6px;padding:4px 8px;background:#e8eef4;cursor:move"><b style="flex:1"></b><button title="close">✕</button></div><canvas width="560" height="420"></canvas><div class="nt" style="padding:4px 8px;max-width:544px;color:#333"></div>';
      document.body.appendChild(w); w.querySelector('button').onclick = () => w.remove();
      const h = w.querySelector('.dt'); h.onpointerdown = e => { const r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; const mv = ev => { w.style.left = (ev.clientX - dx) + 'px'; w.style.top = (ev.clientY - dy) + 'px'; w.style.right = 'auto'; }; const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); }; }
    const fab = R.p && R.p.fabric === 'ud090' ? T('UD [0/90]', 'UD [0/90]') : T('평직 한 장', 'woven ply');
    w.querySelector('b').textContent = T(`드레이핑 전단각 — ${fab} · 층 ${pl}/${plies.length} · 반구 위 최대 ${sp != null ? sp : gmax.toFixed(1)}°`, `Draping shear angle — ${fab} · ply ${pl}/${plies.length} · max on dome ${sp != null ? sp : gmax.toFixed(1)}°`);
    w.querySelector('.nt').textContent = (R.J.validated ? '' : T('⚠ 검증 전 참고값. ', '⚠ reference value before validation. ')) + T('1/4 풀이를 좌우·앞뒤로 뒤집어 전체로 보임. 잠김 45° 가까운 빨간 곳이 주름 위험.', 'Quarter solution mirrored to the full sheet. Red near the 45° locking angle = wrinkle risk.');
    draw(w.querySelector('canvas'), q, view); return { ply: pl, plies: plies.length, cells: q.length, shear_max_deg: sp != null ? sp : +gmax.toFixed(2), cell_max_deg: +gmax.toFixed(2), file: f };
  }

  async function cmd(o) {
    load();
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase(), kv = o.kv || {};
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'set' || sub === '설정') { const ks = Object.keys(kv); if (!ks.length) return { text: ptext() };
      const np = { ...P }; ks.forEach(k => { const key = k.toLowerCase(); if (!KEYS.includes(key)) throw new Error(T('모르는 낱말: ', 'unknown word: ') + k + ' (' + KEYS.join('·') + ')'); np[key] = key === 'fabric' || key === 'friction' ? String(kv[k]).toLowerCase() : +kv[k]; });
      const c = await call('sd_drape_check', ptext(np)); err(c); P = np; RES = null; save();
      return { text: ptext() + '\n' + c.replace(/^# /gm, '').trim() + T('\n다음: drape check 또는 drape solve', '\nnext: drape check or drape solve'), params: { ...P } }; }
    if (sub === 'reset' || sub === '처음') { P = { ...DEF }; RES = null; save(); return { text: ptext() }; }
    if (sub === 'check' || sub === '확인') { const c = await call('sd_drape_check', ptext()); err(c); const ok = /검증됨/.test(c) && !/검증 전/.test(c);
      return { text: c.replace(/^# /gm, '').trim() + T('\n보고 풀지 / 바로 풀지: drape solve (끝나면 알림, 기다리려면 drape solve wait)', '\nlook first or solve: drape solve (notifies when done; drape solve wait to block)'), validated: ok, params: { ...P } }; }
    if (sub === 'deck' || sub === '덱') { const k = await call('sd_drape_deck', ptext()); err(k); const L = k.split('\n'), isn = l => /^\s*-?\d/.test(l);
      return { text: L.filter(l => !isn(l)).join('\n') + T(`\n(숫자 줄 ${L.filter(isn).length}개 줄임 — drape write 로 전부)`, `\n(${L.filter(isn).length} number lines hidden — drape write for all)`), lines: L.length }; }
    if (sub === 'solve' || sub === '풀기') {
      if (RUN) throw new Error(T('이미 풀고 있습니다 — drape status', 'already solving — drape status'));
      const p = { ...P }, c = await call('sd_drape_check', ptext()); err(c); const ok = /검증됨/.test(c) && !/검증 전/.test(c);
      const job = start(ptext()).then(r => { const S = split(r.out); RES = { rep: r.out, S, J: nums(S.text), ms: r.ms, p, at: new Date().toISOString() }; say(T('드레이핑 풀이 끝 — drape result · drape show', 'Draping solve finished — drape result · drape show')); return RES; },
        e => { say(T('드레이핑 풀이 실패: ', 'Draping solve failed: ') + e.message); throw e; });
      if (a.slice(1).some(x => /^(wait|기다림)$/i.test(x))) { const R = await job; return { text: report(R), ...summaryObj(R) }; }
      job.catch(() => { });
      const est = (c.match(/걸음 약[^\n]*/) || [''])[0];
      return { text: (ok ? '' : T('⚠ UD 적층 = 검증 전 참고값으로 풉니다\n', '⚠ UD stack = solving as a reference value before validation\n')) + T(`풀이 시작 (크롬 안, 화면은 그대로 씀). ${est}\n끝나면 알림 → drape result · drape show · 지금 상태 drape status`, `Solving started (in the browser, the screen stays usable). Woven 6 mm ≈ 1.5-2 min.\nNotifies when done → drape result · drape show · progress: drape status`), started: true, validated: ok }; }
    if (sub === 'status' || sub === '상태') { if (RUN) return { text: T(`풀이 중 ${((Date.now() - RUN.t0) / 60000).toFixed(1)}분째 (${ptext(RUN.p)})`, `solving for ${((Date.now() - RUN.t0) / 60000).toFixed(1)} min`), running: true };
      return { text: RES ? T(`끝남 ${RES.at} — drape result`, `done ${RES.at} — drape result`) : T('풀지 않음 — drape solve', 'not solved — drape solve'), running: false }; }
    if (sub === 'cancel' || sub === '멈춤') { if (!RUN) return { text: T('풀고 있지 않습니다', 'not solving') }; RUN.w.terminate(); RUN = null; return { text: T('멈췄습니다', 'cancelled') }; }
    const need = () => { if (!RES) throw new Error(RUN ? T('아직 풀고 있습니다 — drape status', 'still solving — drape status') : T('먼저 drape solve', 'drape solve first')); return RES; };
    if (sub === 'result' || sub === '결과') { const R = need(); return { text: report(R), ...summaryObj(R) }; }
    if (sub === 'show' || sub === '그림' || sub === '보기') { const R = need(); const s = show(R, +(kv.ply || 1), String(kv.view || 'iso'));
      return { text: T(`전단각 그림 — 층 ${s.ply}/${s.plies} · 칸 ${s.cells} · 반구 위 최대 ${s.shear_max_deg}° (칸 최대 ${s.cell_max_deg}°, 플랜지 포함)${R.J.validated ? '' : ' (검증 전 참고값)'}`, `shear picture — ply ${s.ply}/${s.plies} · ${s.cells} cells · max ${s.shear_max_deg}°${R.J.validated ? '' : ' (reference before validation)'}`), ...s }; }
    if (sub === 'write' || sub === '쓰기') { if (!window.SWOut) throw new Error('SWOut'); const nm = String(kv.name || 'drape').replace(/[^\w.-]+/g, '_'), out = [];
      const put = async (n2, t, kind) => { const e = await SWOut.put(n2, t, { kind, note: 'drape write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      if (!RES) await put(nm + '.k', await call('sd_drape_deck', ptext()), 'model');
      else { for (const [fn, t] of Object.entries(RES.S.files)) { const n2 = /^결과_/.test(fn) ? nm + '_결과.md' : fn.replace(/^(woven|ud090)/, nm); await put(n2, t, /\.k$/.test(fn) ? 'model' : 'result'); }
        await put(nm + '_result.txt', report(RES) + '\n', 'result'); await put(nm + '_result.json', JSON.stringify(summaryObj(RES), null, 1) + '\n', 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — PC 에서도 같은 풀이: swdrape 출력폴더 --fabric … --mesh … (starcad-mcp cae_solver)', ' — same solve on a PC: swdrape <folder> --fabric … --mesh … (starcad-mcp cae_solver)'), files: out.length }; }
    throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
  }
  function summaryObj(R) { const J = R.J; return { validated: J.validated, status: J.status, fabric: R.p && R.p.fabric, shear_max_deg: J.shear_max_deg, plies: J.plies, energy_ratio: J.energy_ratio, kinetic_pct: J.ke_pct, hourglass_pct: J.hg_pct, steps: J.steps, quality_ok: !energyWarn(J), minutes: R.ms != null ? +(R.ms / 60000).toFixed(2) : null, files: Object.keys(R.S.files), params: R.p }; }
  window.SWDrape = { cmd, call, params: () => { load(); return { ...P }; }, result: () => RES, running: () => !!RUN };
  if (window.SW && SW.defCommand) SW.defCommand('drape', '드레이핑', 'set fabric=woven|ud090 mesh= [time= friction=coulomb|film temp= vreal=] | check | solve [wait] | status | cancel | result | show [ply=] [view=iso|top] | deck | write [name=] | reset | help',
    ['PCM·직물 반구 드레이핑 해석 — 직물 종류·격자만 고르면 덱을 만들어 크롬 안에서 풂(Rust swdyna swdrape, 쉘 양해법·직물 전단 잠김). 최대 전단각·끌려 들어감·그림. 평직 한 장은 검증됨, UD 적층은 검증 전 참고값. 예: drape set fabric=woven mesh=6 → drape check → drape solve → drape result → drape show',
      'PCM / fabric hemisphere draping — pick the fabric and mesh, a deck is built and solved in the browser (Rust swdyna swdrape, explicit shells, fabric shear locking). Max shear angle, draw-in, picture. Woven single ply verified; UD stack is a reference value. e.g. drape set fabric=woven mesh=6 → drape check → drape solve → drape result → drape show'], o => cmd(o));
})();
