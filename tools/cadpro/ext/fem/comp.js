/* 스타캐드 크래프트 — FEM 작업대 안 복합재 적층(Composite Laminate) 화면 (131번 기획, 대표님 12/16 03:04~03:12 KST)
   대표님: "플라이별로 자르고, 로제트, 아이콘, 섬유·층별 방향 보기, 교차부·리브에서 어디를 끊고 어디를 재설계하는지"
           "인터페이스는 간단하게, 어떤 알고리즘을 썼는지 — 그 개념이 CAD 안에 들어가 있는 것이 제1 중요, 그것을 AI 통신에 줘서 설계를 유도"
   - 아이콘 5개: comp_rosette(로제트) comp_ply(플라이·적층표) comp_stack(적층 계산) comp_fiber(섬유 방향 보기) comp_result(적층 결과)
   - 계산은 laminate.wasm(Rust, 저장소 starworks-cae-library MOD-012 tools/laminate 와 같은 소스). 층별 고체·박리 풀이는 MOD-012 swx_laminate(포트란).
   - 창마다 [?] = 개념·알고리즘·출처(지식 카드 knowledge/COMP-00·ALG·DR 요약). 규칙 위반에는 번호(DR-0xx)와 이유.
   - 글 명령: comp … (SW.defCommand). AI 안내 조각: ext/ai/modules/comp.md
   - fem.js 는 고치지 않음: 막대 단추는 window.FEM_TB_EXTRA 로 붙임(fem.js 의 FEM_TB getter 가 읽음).
   규칙(46번): eval·동적 import 없음, 알림은 say/notice. */
(() => {
'use strict';
if (typeof WB === 'undefined' || typeof ACT === 'undefined') return;
const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[?#].*$/, '').replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
const LSKEY = 'swcad.comp';
const ko = () => !(window.SWLang && SWLang.lang === 'en');
const T = (k, e) => (ko() ? k : e);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $id = id => document.getElementById(id);
const tell = t => { if (typeof say === 'function') say(t); else { const m = $id('msg'); if (m) m.textContent = t; } };
const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const sig = v => { if (v == null || !isFinite(v)) return '—'; const a = Math.abs(v); return a === 0 ? '0' : a >= 1000 ? v.toFixed(0) : a >= 100 ? v.toFixed(1) : a >= 1 ? v.toFixed(2) : v.toPrecision(3); };
const nrm = a => { a = ((a % 180) + 180) % 180; return a > 90 ? a - 180 : a; };

/* ───── 개념 카드 (지식 카드 knowledge/COMP-*.md 요약 — 고치면 두 곳 같이) ───── */
const HELP = {
  flow: [T('복합재는 "그린 형상을 바로 해석"하지 않습니다', 'Composites are not analysed "as drawn"'), T(`<ol>
<li><b>로제트</b> — 0° 기준 방향을 정합니다. 섬유 각도는 모두 이 방향에서 잰 값입니다.</li>
<li><b>플라이</b> — 한 장씩 각도·소재·영역(덮는 범위)을 정합니다. 영역이 다르면 두께가 다른 <b>구역</b>이 자동으로 생깁니다.</li>
<li><b>규칙 검사</b> — 대칭·균형·10 %·연속 4장·표면 ±45(DR-001~005). 위반은 먼저 고칩니다.</li>
<li><b>적층 계산</b> — 고전 적층판 이론(ABD)으로 장마다 응력과 파손 지수(IRF = 1/여유율, 1 이상 파손).</li>
<li><b>두께가 바뀌는 곳</b> — 드롭 계획(어느 장을 어디서 끊나), 경사 1:20, 박리는 층별 고체 모델(MOD-012)로.</li>
<li><b>재설계</b> — 지배 모드에 맞춰 장을 더하거나 순서를 바꾸고 다시 계산. IRF < 1/안전율 이 될 때까지.</li></ol>`, `<ol><li><b>Rosette</b> — 0° reference; every fibre angle is measured from it.</li><li><b>Plies</b> — angle, material, region per ply; different regions make thickness <b>zones</b> automatically.</li><li><b>Rule check</b> — symmetry, balance, 10 %, ≤4 in a row, ±45 outside (DR-001..005).</li><li><b>Laminate calc</b> — classical laminate theory (ABD) → ply stresses and failure index IRF = 1/RF (≥1 fails).</li><li><b>Thickness changes</b> — drop plan, taper 1:20, delamination with the ply-by-ply solid model (MOD-012).</li><li><b>Redesign</b> — add or reorder plies by governing mode, recompute until IRF < 1/SF.</li></ol>`)],
  rosette: [T('로제트 (기준 방향)', 'Rosette (reference direction)'), T(`요소마다 0° 방향을 이렇게 구합니다 [COMP-ALG-005]:
<ul><li><b>평행</b>: 정한 0° 벡터를 요소 면에 수직 투영 — 평평하거나 완만한 판.</li><li><b>원통</b>: 원통 축 방향이 0° — 파이프 길이 방향.</li><li><b>원주</b>: 축 둘레(후프) 방향이 0° — 파이프 감기 방향.</li><li><b>반경</b>: 원점에서 바깥쪽이 0° — 원판.</li></ul>
0° 벡터가 면과 거의 수직이면(85° 넘게) 그 요소는 <b>약한 투영</b>으로 표시합니다 → 로제트를 바꾸거나 영역을 나누십시오. 쌓는 방향(위)은 법선 기준 벡터로 정합니다(금형면 OML → 안쪽).`, `Per element the 0° direction is [COMP-ALG-005]: <b>parallel</b> = project the 0° vector on the face; <b>cylindrical</b> = axis direction; <b>hoop</b> = around the axis; <b>radial</b> = outward from origin. If the vector is within 5° of the normal the projection is <b>weak</b> — change the rosette or split the region. The up vector sets the stacking direction (tool surface → inside).`)],
  ply: [T('플라이 (한 장)와 구역', 'Plies and zones'), T(`플라이 = 각도 + 소재 + 두께 + <b>영역</b>(덮는 범위). 영역이 "전체"가 아닌 장이 있으면 요소마다 덮는 장의 조합이 달라지고, 같은 조합끼리 <b>구역</b>이 됩니다 [COMP-ALG-005]. 쉘 해석은 구역마다 다른 ABD 를 씁니다.
<br>적어 넣는 법: <code>[45/-45/0/90]s</code> = 8장 대칭, <code>[0/±45/90]2s</code>, <code>[0_2/90]s</code> (0° 2장).
<br>기존 프로그램(ACP·CPD·Fibersim)처럼 "형상 → 쉘 → 적층을 다시 정의"하지 않고, <b>플라이가 곧 설계 피처</b>입니다.`, `Ply = angle + material + thickness + <b>region</b>. Plies with partial regions create <b>zones</b> (same set of plies) automatically [COMP-ALG-005]; each zone has its own ABD. Notation: <code>[45/-45/0/90]s</code>, <code>[0/±45/90]2s</code>, <code>[0_2/90]s</code>.`)],
  rules: [T('적층 설계 규칙 (DR 번호)', 'Stacking rules (DR codes)'), `<table class="cmpt"><tr><th>DR</th><th>${T('규칙', 'Rule')}</th><th>${T('왜', 'Why')}</th></tr>
<tr><td>001</td><td>${T('대칭', 'Symmetric')}</td><td>${T('B≠0 이면 당겨도 휘고 경화 뒤 휨 [Jones1999]', 'B≠0: tension bends, cure warpage')}</td></tr>
<tr><td>002</td><td>${T('균형 +θ 마다 −θ', 'Balanced')}</td><td>${T('당기면 뒤틀림(A16·A26)', 'extension–shear coupling')}</td></tr>
<tr><td>003</td><td>${T('방향마다 10 % 이상', '≥10 % each direction')}</td><td>${T('예상 못 한 하중을 수지만 버팀', 'resin-only load paths')}</td></tr>
<tr><td>004</td><td>${T('같은 각 4장 이하 연속', '≤4 same angle in a row')}</td><td>${T('기지 균열이 두께로 커져 박리', 'matrix cracks grow → delamination')}</td></tr>
<tr><td>005</td><td>${T('표면 ±45 또는 직물', '±45/fabric outside')}</td><td>${T('충격·좌굴', 'impact, buckling')}</td></tr>
<tr><td>011</td><td>${T('표면 장 끊지 않음', 'never drop surface ply')}</td><td>${T('끊긴 끝이 드러나 박리 [Cairns1999]', 'exposed ply end')}</td></tr>
<tr><td>012</td><td>${T('붙은 장 같은 위치에서 끊지 않음', 'no adjacent drops at one station')}</td><td>${T('수지 쐐기가 커짐', 'large resin pocket')}</td></tr>
<tr><td>013</td><td>${T('계단 ≥ 끊는 두께 3배', 'step ≥ 3× dropped t')}</td><td>[Mukherjee2001]</td></tr>
<tr><td>014</td><td>${T('경사 1:20 (설정)', 'taper 1:20 (setting)')}</td><td>${T('우리 시험: 1:4 박리 1.06, 1:20 0.61', 'our test: 1:4 delam 1.06, 1:20 0.61')}</td></tr>
<tr><td>020~022</td><td>${T('T-조인트: 평탄 착좌·R≥3~5·누들·탭 계단 20', 'T-joint: flat seat, R≥3–5, noodle, tab step 20')}</td><td>${T('착좌면 드롭·코너 수지 포켓 방지 [SW34]', 'no drops under the seat [SW34]')}</td></tr></table>`],
  calc: [T('적층 계산 — 고전 적층판 이론(CLT)과 파손 기준', 'Laminate calc — CLT and failure criteria'), T(`<b>ABD</b> [COMP-ALG-001, Jones1999 4.2]: A = Σ Q̄ₖ tₖ (면내), B = ½Σ Q̄ₖ(zₖ²−zₖ₋₁²) (결합, 대칭이면 0), D = ⅓Σ Q̄ₖ(zₖ³−zₖ₋₁³) (굽힘).
<br>하중 N(N/mm)·M(N·mm/mm) → 중립면 변형률·곡률 → 장마다 재료 축 응력 σ₁ σ₂ τ₁₂ → 파손 지수:
<ul><li><b>Tsai-Wu</b> [Tsai1971] 2차식, F₁₂ = −½√(F₁₁F₂₂)</li><li><b>Hashin</b> [Hashin1980] 섬유·기지 × 인장·압축 4모드 — <b>어느 모드가 지배하는지</b> 알려 줌</li><li><b>최대 응력</b>, <b>Tsai-Hill</b>, <b>Hoffman</b></li><li><b>층간 박리</b> [Brewer1988]: 층간 전단을 평형식 적분으로 복원 [Rolfes1997]</li></ul>
IRF = 1/RF (역여유율). 1 이상이면 파손, 안전율 1.5 면 0.67 이하가 목표.
<br><b>처방</b>: fiber → 하중 방향 0° 추가 · matrix_t → 90° 추가, 연속 줄이기 · shear/matrix_c → ±45 짝 추가 · delam → 드롭 경사 완만, 표면 장 연속, 드롭을 중립면 쪽으로.`, `<b>ABD</b> [Jones1999 4.2]; loads N (N/mm), M (N·mm/mm) → mid-plane strains → ply stresses → failure indices: Tsai-Wu [Tsai1971], Hashin 4 modes [Hashin1980] (tells the governing mode), max stress, Tsai-Hill, Hoffman, delamination [Brewer1988] with recovered interlaminar shear [Rolfes1997]. IRF = 1/RF. Remedies: fibre → add 0°; matrix_t → add 90°; shear → add ±45 pair; delam → gentler taper, continuous surface plies.`)],
  drop: [T('플라이 드롭 (두께가 바뀌는 곳)', 'Ply drops'), T(`두꺼운 구역 → 얇은 구역으로 갈 때 장을 <b>한 번에 끊지 않고 계단</b>으로 끊습니다.
<br>계획 알고리즘(우리 것, 규칙은 문헌): 대칭 짝과 ±θ 짝을 함께 빼고, 표면 장은 남기고, <b>중립면에 가까운 장부터</b> 끊습니다. 계단 간격 = max(끊는 두께 × 경사, 끊는 두께 × 3) [Mukherjee2001].
<br>끊긴 장 끝에는 수지 쐐기가 생기고 그 옆 층 사이에서 박리가 시작됩니다 → <b>드롭 국부 모델</b>(장마다 고체 요소, 수지 쐐기 포함)을 만들어 MOD-012 로 풀어 박리 지수를 봅니다.
<br>우리 시험(16→12장, εx 0.002): 1:4 박리 1.06(위험) · 1:10 0.59 · <b>1:20 0.61</b> · 1:100 0.63 → 1:20 보다 완만해도 이득이 거의 없습니다.`, `Drop plies in steps, not at once. Plan: drop symmetric and ±θ pairs together, keep surface plies, drop plies nearest the mid-plane first; step = max(t×taper, 3t) [Mukherjee2001]. The ply end leaves a resin pocket where delamination starts → build the drop local model and solve with MOD-012. Our test: 1:4 delam 1.06, 1:20 0.61, 1:100 0.63.`)],
  tjoint: [T('T-조인트·리브가 올라가는 곳', 'T-joints and ribs'), T(`<ul><li>웹(리브) 플라이를 양쪽으로 갈라 L 탭으로 스킨에 붙입니다. 탭 길이는 장마다 <b>계단 20 mm</b>(15~25) [SW34 2.1].</li><li>코너 R 은 3~5 mm 이상, 갈라진 곳의 빈 삼각형(<b>누들</b>, 면적 R²(2−π/2))은 UD 로 채웁니다.</li><li>스킨은 착좌면(웹 반두께 + R + 가장 긴 탭 + 여유) 밑에서 <b>드롭하지 않습니다</b> — 평탄 구역.</li><li>교차부에서는 한쪽 리브를 연속, 다른 쪽을 끊고 탭으로 잇거나, 패드업(국부 보강 장)을 넣습니다.</li></ul>`, `Split web plies into L-tabs with 20 mm steps; corner R ≥ 3–5 mm; fill the noodle (area R²(2−π/2)); no skin drops under the flange seat; at crossings keep one rib continuous and tab the other, or add pad-up plies.`)],
  fiber: [T('섬유 방향 보기', 'Fibre display'), T('요소 면마다 짧은 선 = 고른 장의 섬유 방향(로제트 0° 를 법선 둘레로 장 각도만큼 돌린 것). 회색 점선 = 0° 기준. 빨간 ✕ = 약한 투영(로제트가 면과 거의 수직). 구역 색을 켜면 덮는 장 조합(구역)마다 다른 색 점.', 'Short line per face = fibre direction of the chosen ply (rosette 0° rotated by the ply angle about the normal). Grey = 0° reference. Red ✕ = weak projection. Zone colours show which ply set covers each face.')],
  result: [T('적층 결과 (MOD-012 층별 고체)', 'Laminate results (MOD-012)'), T(`swx_laminate 출력 폴더의 파일을 엽니다: <code>.inp</code>(격자) · <code>result.frd</code>(변위·응력·파손 지수) · <code>plies.csv</code>(장마다) · <code>delam.csv</code>(층 사이마다) · <code>summary.txt</code>.
<br>색으로 볼 값: irf_tsaiwu · irf_hashin · irf_maxstress · <b>irf_delam</b>(박리) · irf_max. 표는 가장 위험한 장·층 사이를 위에서부터 보여 주고 처방을 붙입니다.
<br>푸는 법: <code>swx_laminate model.inp out/</code> (저장소 starworks-cae-library, modules/MOD-012_swx_laminate).`, `Open files from a swx_laminate output folder: .inp, result.frd, plies.csv, delam.csv, summary.txt. Colour by irf_tsaiwu, irf_hashin, irf_maxstress, irf_delam, irf_max. Run: swx_laminate model.inp out/ (starworks-cae-library MOD-012).`)],
};
const helpBtn = k => `<button class="cmphelp" data-help="${k}" title="${T('개념·알고리즘', 'Concept and algorithm')}">?</button>`;
function showHelp(k) { const h = HELP[k]; if (!h) return; win('help', '? ' + h[0], `<div class="cmphelpbody">${h[1]}</div><div class="nt">${T('자세히: 지식 카드 COMP-00(작업 흐름)·COMP-ALG(알고리즘)·COMP-DR(설계 규칙), 출처 키는 저장소 references/REFERENCES.md', 'More: knowledge cards COMP-00, COMP-ALG, COMP-DR; source keys in references/REFERENCES.md')}</div>`); }

/* ───── 스타일 (fem.js 의 .femwin 위에 조금) ───── */
{ const st = document.createElement('style'); st.textContent = `
.cmpwin{max-width:min(560px,94vw)} .cmpwin .femdlg{max-height:min(72vh,640px);overflow:auto}
.cmpt{border-collapse:collapse;font-size:12px;width:100%} .cmpt td,.cmpt th{border-bottom:1px solid #E2E8F0;padding:2px 4px;text-align:left;white-space:nowrap} .cmpt th{background:#F1F5F9;font-weight:600}
.cmpt input,.cmpt select{width:58px;font-size:12px} .cmpt input.w{width:84px} .cmpt .bad{background:#FEE2E2;color:#991B1B;font-weight:600} .cmpt .ok{color:#166534}
.cmprow{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:5px 0} .cmprow input{width:64px} .cmprow input.w{width:150px}
.cmpbadge{display:inline-block;min-width:52px;text-align:center;border-radius:4px;padding:0 4px;margin-right:4px;font:600 11px monospace;color:#fff}
.cmpbadge.error{background:#DC2626}.cmpbadge.warn{background:#D97706}.cmpbadge.info{background:#2563EB}.cmpbadge.ok{background:#16A34A}
.cmphelp{width:22px;height:22px;border-radius:11px;border:1px solid #94A3B8;background:#fff;font-weight:700;cursor:pointer;padding:0;margin-left:4px}
.cmphelpbody{font-size:12.5px;line-height:1.5;max-width:520px} .cmphelpbody code{background:#F1F5F9;padding:0 3px}
.cmpsec{font-weight:600;margin:9px 0 3px;border-top:1px solid #E2E8F0;padding-top:6px;display:flex;align-items:center}
#cmpov{position:fixed;pointer-events:none;z-index:5}`; document.head.append(st); }

/* ───── 창 (fem.js fwin 과 같은 모양, id 만 따로) ───── */
function win(key, title, html) {
  let d = $id('cmpwin-' + key), first = !d;
  if (first) { d = document.createElement('div'); d.id = 'cmpwin-' + key; d.className = 'femwin cmpwin';
    d.innerHTML = '<div class="dt"><span></span><button aria-label="close" style="margin-left:auto">×</button></div><div class="femdlg"></div><div class="fembtn"><button data-a="close"></button></div>';
    document.body.append(d); const close = () => d.remove(); d.querySelector('.dt button').onclick = close; d.querySelector('[data-a=close]').onclick = close;
    const t = d.querySelector('.dt'); let o = null; t.onpointerdown = e => { if (e.target.tagName === 'BUTTON') return; t.setPointerCapture(e.pointerId); const r = d.getBoundingClientRect(); o = [e.clientX - r.left, e.clientY - r.top]; };
    t.onpointermove = e => { if (!o) return; d.style.left = Math.max(-d.offsetWidth + 60, Math.min(innerWidth - 60, e.clientX - o[0])) + 'px'; d.style.top = Math.max(0, Math.min(innerHeight - 30, e.clientY - o[1])) + 'px'; }; t.onpointerup = () => { o = null; };
    const n = document.querySelectorAll('.femwin').length - 1, v = $id('view'); const r = v ? v.getBoundingClientRect() : { top: 60, left: 0 };
    d.style.left = Math.max(8, r.left + 12 + n * 28) + 'px'; d.style.top = Math.max(8, r.top + 8 + n * 24) + 'px'; }
  d.querySelector('.dt span').textContent = title; d.querySelector('[data-a=close]').textContent = T('닫기', 'Close');
  const b = d.querySelector('.femdlg'); b.innerHTML = html;
  b.querySelectorAll('[data-help]').forEach(x => { x.onclick = () => showHelp(x.dataset.help); });
  return b;
}

/* ───── laminate.wasm (가져오는 것 없음: lam_alloc → lam_call → lam_out_len → lam_free) ───── */
let WM = null;
async function wasm() { if (WM) return WM; const r = await fetch(BASE + 'laminate.wasm'); if (!r.ok) throw new Error('laminate.wasm ' + r.status); const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {}); WM = instance.exports; return WM; }
async function lam(req) {
  const E = await wasm(), b = new TextEncoder().encode(JSON.stringify(req)), p = E.lam_alloc(b.length);
  new Uint8Array(E.memory.buffer, p, b.length).set(b); const o = E.lam_call(p, b.length), n = E.lam_out_len();
  const s = new TextDecoder().decode(new Uint8Array(E.memory.buffer, o, n).slice()); E.lam_free(p, b.length);
  const j = JSON.parse(s); if (!j.ok) throw new Error(j.error || 'laminate error'); return j;
}

/* ───── 상태 (localStorage, 제품마다 하나 — 1차는 하나) ───── */
let S = null, LIB = null;
const blank = () => ({ name: 'Laminate.1', mats: [], plies: [], rosette: { name: 'Rosette.1', kind: 'parallel', origin: [0, 0, 0], x: [1, 0, 0], up: [0, 0, 1] },
  N: [100, 0, 0], M: [0, 0, 0], opts: { max_contig: 4, min_frac: 0.1, slope: 20, k45: 1, pair_same_pos: true }, ndrop: 4, strain: 0.002,
  tj: { flange: 30, step: 20, r: 5, margin: 10 }, show: { fiber: false, ros: true, ply: 0, zones: false, max: 1500 } });
function save() { try { localStorage.setItem(LSKEY, JSON.stringify(S)); } catch (e) { } }
async function ready() {
  if (!S) { try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(LSKEY) || 'null') || {}); } catch (e) { S = blank(); } }
  if (!LIB) LIB = (await lam({ op: 'library' })).mats;
  if (!S.mats.length) S.mats = LIB.map(m => Object.assign({}, m));
  if (!S.plies.length) setStack(parseStack('[45/-45/0/90]2s'), 0);
  return S;
}
const lay = (plies) => ({ mats: S.mats, plies: (plies || S.plies).map(p => ({ name: p.name, mat: p.mat, angle: p.angle, t: p.t || 0 })), opts: S.opts });
const tply = p => p.t || (S.mats[p.mat] && S.mats[p.mat].t) || 0.125;

/* 적층 표기 읽기: [45/-45/0/90]s, [0/±45/90]2s, [0_2/90]s, 45,-45,0 */
function parseStack(txt) {
  const s = String(txt).replace(/\s+/g, '').replace(/\+-|\+\/-/g, '±'); if (!s) throw new Error(T('적층이 비었습니다', 'empty stack'));
  const m = s.match(/^\[(.+)\](\d*)([sS]?)$/); const body = m ? m[1] : s, rep = m ? (+m[2] || 1) : 1, sym = m ? !!m[3] : false;
  const one = []; body.split(/[\/,;]/).filter(Boolean).forEach(tok => { const q = tok.match(/^(±)?(-?\d+(?:\.\d+)?)(?:_(\d+))?$/); if (!q) throw new Error(T('읽을 수 없는 장: ', 'bad ply: ') + tok);
    for (let i = 0; i < (+q[3] || 1); i++) { if (q[1]) one.push(+q[2], -q[2]); else one.push(+q[2]); } });
  let a = []; for (let i = 0; i < rep; i++) a = a.concat(one); if (sym) a = a.concat(a.slice().reverse()); return a;
}
function stackText(ang) { const n = ang.length; const sym = n > 1 && n % 2 === 0 && ang.every((v, i) => nrm(v) === nrm(ang[n - 1 - i])); const f = v => String(nrm(v)); return sym ? `[${ang.slice(0, n / 2).map(f).join('/')}]s` : `[${ang.map(f).join('/')}]`; }
function setStack(ang, mat) { const m = mat == null ? (S.plies[0] ? S.plies[0].mat : 0) : mat; S.plies = ang.map((a, i) => ({ name: 'P' + (i + 1), mat: m, angle: a, t: 0, reg: null })); save(); }

/* ───── 구역: 면(삼각형)마다 덮는 장 조합 ───── */
function faces() {
  const F = window.SWFem; if (!F || !F.model) return null; const out = { c: [], n: [], tri: [] };
  const keys = (F.model().parts || []).map(p => p.comp); if (F.imp && F.imp()) keys.push("imp");   // 읽은 .inp 격자(fem.js IKEY)도
  for (const ck of keys) { const M = F.mesh(ck); if (!M || !M.btri) continue; const N = M.nodes, B = M.btri, fn = M.fn;
    for (let f = 0; f < B.length / 3; f++) { const a = B[f * 3] * 3, b = B[f * 3 + 1] * 3, c = B[f * 3 + 2] * 3;
      out.c.push([(N[a] + N[b] + N[c]) / 3, (N[a + 1] + N[b + 1] + N[c + 1]) / 3, (N[a + 2] + N[b + 2] + N[c + 2]) / 3]);
      let nx, ny, nz; if (fn) { nx = fn[f * 3]; ny = fn[f * 3 + 1]; nz = fn[f * 3 + 2]; } else { const ux = N[b] - N[a], uy = N[b + 1] - N[a + 1], uz = N[b + 2] - N[a + 2], vx = N[c] - N[a], vy = N[c + 1] - N[a + 1], vz = N[c + 2] - N[a + 2]; nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
      out.n.push([nx, ny, nz]); } }
  return out.c.length ? out : null;
}
const inReg = (p, c) => !p.reg || (c[0] >= p.reg.lo[0] && c[0] <= p.reg.hi[0] && c[1] >= p.reg.lo[1] && c[1] <= p.reg.hi[1] && c[2] >= p.reg.lo[2] && c[2] <= p.reg.hi[2]);
function zones(fc) {
  const by = new Map(), ez = []; const list = [];
  const key = c => S.plies.map((p, i) => (inReg(p, c) ? i : -1)).filter(i => i >= 0);
  if (!fc) { const all = S.plies.map((_, i) => i); list.push({ plies: all, n: 0 }); return { list, ez }; }
  fc.c.forEach((c, f) => { const k = key(c), s = k.join(','); let z = by.get(s); if (z == null) { z = list.length; by.set(s, z); list.push({ plies: k, n: 0 }); } list[z].n++; ez[f] = z; });
  list.forEach((z, i) => { z.id = i; }); list.sort((a, b) => b.plies.length - a.plies.length); return { list, ez };
}
const regionAll = () => S.plies.every(p => !p.reg);

/* ───── 계산 묶음 ───── */
async function rules(plies) { return (await lam(Object.assign({ op: 'rules' }, lay(plies)))); }
async function stress(plies, crit) { const r = await lam(Object.assign({ op: 'stress', N: S.N, M: S.M, Q: [0, 0] }, crit ? { criteria: crit } : {}, lay(plies)));
  if (r.worst && (!r.worst.mode || r.worst.mode === '-')) { const q = r.plies.find(x => x.ply === r.worst.ply), h = q && q.fi.find(f => f.crit === 'hashin'); if (h) r.worst.mode = h.mode; }   // Tsai-Wu 는 모드를 모름 → 같은 장의 Hashin 모드로 처방
  return r; }
const badge = v => `<div style="margin:2px 0"><span class="cmpbadge ${v.level}">${v.code}</span>${esc(ko() ? v.ko : v.en)}</div>`;
const CURE = { fiber_t: T('하중 방향(0°) 장 추가', 'add 0° plies in load direction'), fiber_c: T('0° 장 추가, 좌굴 확인', 'add 0° plies, check buckling'), matrix_t: T('그 방향 90° 장 추가, 같은 각 연속 줄이기', 'add 90° plies, break up blocks'), matrix_c: T('±45 짝 추가', 'add ±45 pair'), shear: T('±45 짝 추가', 'add ±45 pair'), delam: T('드롭 경사 완만히(1:20), 표면 장 연속, 드롭을 중립면 쪽으로', 'gentler taper, continuous surface, drops near mid-plane') };

/* ───── 1. 로제트 ───── */
let PICK = null;
ACT.comp_rosette = async () => { await ready(); const R = S.rosette; const v3 = (k, a) => a.map((x, i) => `<input data-k="${k}${i}" value="${+x.toFixed(4)}">`).join('');
  const b = win('ros', T('로제트 (Rosette)', 'Rosette'), `<div class="cmprow"><b>${esc(R.name)}</b>${helpBtn('rosette')}${helpBtn('flow')}</div>
  <div class="cmprow">${T('종류', 'Type')} <select data-k="kind">${[['parallel', T('평행', 'Parallel')], ['cylindrical', T('원통(축 = 0°)', 'Cylindrical (axis = 0°)')], ['hoop', T('원주(후프 = 0°)', 'Hoop')], ['radial', T('반경', 'Radial')]].map(([k, l]) => `<option value="${k}"${R.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
  <div class="cmprow">${T('원점', 'Origin')} ${v3('o', R.origin)} <button data-a="pick">${T('3D 에서 찍기', 'Pick in 3D')}</button></div>
  <div class="cmprow">${T('0° 방향 / 축', '0° dir / axis')} ${v3('x', R.x)} ${['X', 'Y', 'Z'].map((a, i) => `<button data-ax="${i}">${a}</button>`).join('')}</div>
  <div class="cmprow">${T('쌓는 방향(위)', 'Up (stacking)')} ${v3('u', R.up)}</div>
  <div class="cmprow"><label><input type="checkbox" data-k="show"${S.show.ros ? ' checked' : ''}> ${T('3D 에 로제트 보이기', 'Show rosette in 3D')}</label> <button data-a="fit">${T('모델 가운데로', 'Center on model')}</button></div>
  <div class="nt">${T('빨강 = 0°, 초록 = 90°, 파랑 = 쌓는 방향.', 'Red = 0°, green = 90°, blue = stacking direction.')}</div>`);
  const rd = () => { R.kind = b.querySelector('[data-k=kind]').value; for (let i = 0; i < 3; i++) { R.origin[i] = num(b.querySelector(`[data-k=o${i}]`).value, 0); R.x[i] = num(b.querySelector(`[data-k=x${i}]`).value, 0); R.up[i] = num(b.querySelector(`[data-k=u${i}]`).value, 0); } S.show.ros = b.querySelector('[data-k=show]').checked; save(); ov(); };
  b.querySelectorAll('input,select').forEach(e => { e.onchange = rd; });
  b.querySelectorAll('[data-ax]').forEach(e => { e.onclick = () => { R.x = [0, 0, 0]; R.x[+e.dataset.ax] = 1; save(); ACT.comp_rosette(); }; });
  b.querySelector('[data-a=fit]').onclick = () => { const fc = faces(); if (!fc) return tell(T('격자가 없습니다 — FEM 격자를 먼저 만드세요', 'no mesh yet')); const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; fc.c.forEach(c => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); } }); R.origin = lo.map((v, i) => (v + hi[i]) / 2); save(); ACT.comp_rosette(); ov(); };
  b.querySelector('[data-a=pick]').onclick = () => { PICK = p => { R.origin = p.slice(); save(); ACT.comp_rosette(); ov(); }; tell(T('3D 에서 원점을 누르십시오', 'Click the origin in 3D')); };
  ov(); };
document.addEventListener('pointerdown', e => { if (!PICK || !window.SWFem) return; const v = $id('view'); if (!v || !v.contains(e.target) && e.target.id !== 'view') return; const h = SWFem.hitAt(e.clientX, e.clientY); if (h && h.p) { const f = PICK; PICK = null; e.stopPropagation(); f(h.p); } }, true);

/* ───── 2. 플라이·적층표 ───── */
ACT.comp_ply = async () => { await ready(); const P = S.plies; const fc = faces(); const Z = zones(regionAll() ? null : fc);
  let rv = []; try { rv = (await rules()).rules; } catch (e) { rv = [{ code: 'ERR', level: 'error', ko: e.message, en: e.message }]; }
  let k = null; try { k = (await lam(Object.assign({ op: 'abd' }, lay()))).abd; } catch (e) { }
  const bad = new Set(); rv.forEach(v => (v.plies || []).forEach(i => bad.add(i)));
  const matOpt = sel => S.mats.map((m, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(m.name)}</option>`).join('');
  const rows = P.map((p, i) => `<tr${bad.has(i) ? ' style="background:#FEF3C7"' : ''}><td>${i + 1}</td><td><input class="w" data-i="${i}" data-k="name" value="${esc(p.name)}"></td><td><input data-i="${i}" data-k="angle" value="${p.angle}"></td><td><select data-i="${i}" data-k="mat">${matOpt(p.mat)}</select></td><td><input data-i="${i}" data-k="t" value="${p.t || ''}" placeholder="${tply(p)}"></td>
    <td><button data-reg="${i}">${p.reg ? T('상자', 'Box') : T('전체', 'All')}</button></td><td><button data-mv="${i},-1">↑</button><button data-mv="${i},1">↓</button><button data-del="${i}">✕</button></td></tr>`).join('');
  const zt = Z.list.length > 1 ? `<div class="cmpsec">${T('구역 (자동)', 'Zones (automatic)')}</div><table class="cmpt"><tr><th>${T('구역', 'Zone')}</th><th>${T('장 수', 'Plies')}</th><th>${T('두께', 't')} mm</th><th>${T('면 수', 'Faces')}</th><th>${T('적층', 'Stack')}</th></tr>${Z.list.map((z, i) => `<tr><td>Z${i + 1}</td><td>${z.plies.length}</td><td>${sig(z.plies.reduce((s, j) => s + tply(P[j]), 0))}</td><td>${z.n}</td><td>${stackText(z.plies.map(j => P[j].angle))}</td></tr>`).join('')}</table>` : '';
  const b = win('ply', T('플라이·적층표 (Plies / Stacking)', 'Plies / Stacking'), `<div class="cmprow"><b>${esc(S.name)}</b>${helpBtn('ply')}${helpBtn('rules')}${helpBtn('flow')}</div>
  <div class="cmprow">${T('적어 넣기', 'Notation')} <input class="w" data-k="txt" value="${stackText(P.map(p => p.angle))}"> <select data-k="m0">${matOpt(P[0] ? P[0].mat : 0)}</select> <button data-a="set">${T('적용', 'Apply')}</button> <button data-a="mat">${T('소재…', 'Materials…')}</button></div>
  <table class="cmpt"><tr><th>#</th><th>${T('이름', 'Name')}</th><th>${T('각도', 'Angle')}°</th><th>${T('소재', 'Material')}</th><th>t mm</th><th>${T('영역', 'Region')}</th><th></th></tr>${rows}</table>
  <div class="cmprow"><button data-a="add">+ ${T('장 추가', 'Add ply')}</button> <span class="nt">${T('1번 = 금형면(아래)', 'Ply 1 = tool side (bottom)')}</span></div>
  <div class="cmpsec">${T('규칙 검사', 'Rule check')}${helpBtn('rules')}</div>${rv.length ? rv.map(badge).join('') : `<div><span class="cmpbadge ok">OK</span>${T('DR-001~005 모두 통과', 'DR-001..005 passed')}</div>`}
  ${k ? `<div class="cmpsec">${T('등가 물성 (ABD 에서)', 'Equivalent properties (from ABD)')}${helpBtn('calc')}</div><div class="nt">h = ${sig(k.h)} mm · Ex ${sig(k.ex)} · Ey ${sig(k.ey)} · Gxy ${sig(k.gxy)} MPa · νxy ${sig(k.nuxy)} · ${T('굽힘', 'bending')} Exb ${sig(k.exb)} · Eyb ${sig(k.eyb)} MPa · B ${k.b.flat().some(v => Math.abs(v) > 1e-6 * Math.abs(k.a[0][0] * k.h)) ? T('≠ 0 (결합 있음)', '≠ 0 (coupled)') : '= 0'}</div>` : ''}${zt}`);
  const upd = () => { save(); ACT.comp_ply(); ov(); };
  b.querySelectorAll('[data-i]').forEach(e => { e.onchange = () => { const p = P[+e.dataset.i], kk = e.dataset.k; if (kk === 'name') p.name = e.value; else if (kk === 'mat') p.mat = +e.value; else p[kk] = num(e.value, kk === 't' ? 0 : p[kk]); upd(); }; });
  b.querySelector('[data-a=set]').onclick = () => { try { setStack(parseStack(b.querySelector('[data-k=txt]').value), +b.querySelector('[data-k=m0]').value); upd(); } catch (e) { tell(e.message); } };
  b.querySelector('[data-a=add]').onclick = () => { P.push({ name: 'P' + (P.length + 1), mat: P.length ? P[P.length - 1].mat : 0, angle: 0, t: 0, reg: null }); upd(); };
  b.querySelector('[data-a=mat]').onclick = matDlg;
  b.querySelectorAll('[data-mv]').forEach(e => { e.onclick = () => { const [i, d] = e.dataset.mv.split(',').map(Number), j = i + d; if (j < 0 || j >= P.length) return; [P[i], P[j]] = [P[j], P[i]]; upd(); }; });
  b.querySelectorAll('[data-del]').forEach(e => { e.onclick = () => { P.splice(+e.dataset.del, 1); upd(); }; });
  b.querySelectorAll('[data-reg]').forEach(e => { e.onclick = () => regDlg(+e.dataset.reg); });
};
function regDlg(i) { const p = S.plies[i], fc = faces(); const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; if (fc) fc.c.forEach(c => { for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], c[q]); hi[q] = Math.max(hi[q], c[q]); } });
  const r = p.reg || { lo: fc ? lo : [0, 0, 0], hi: fc ? hi : [100, 100, 100] };
  const b = win('reg', T('플라이 영역 — ', 'Ply region — ') + p.name, `<div class="nt">${T('이 장이 덮는 범위(상자, 전역 mm). 밖의 면에는 이 장이 없습니다 → 구역이 자동으로 나뉩니다.', 'Box this ply covers (global mm). Faces outside do not get this ply → zones split automatically.')}${helpBtn('ply')}</div>
  ${['X', 'Y', 'Z'].map((a, q) => `<div class="cmprow">${a} <input data-l="${q}" value="${+r.lo[q].toFixed(3)}"> ~ <input data-h="${q}" value="${+r.hi[q].toFixed(3)}"></div>`).join('')}
  <div class="cmprow"><button data-a="ok">${T('상자 적용', 'Apply box')}</button> <button data-a="all">${T('전체로', 'Whole part')}</button></div>${fc ? '' : `<div class="nt">${T('FEM 격자가 없어 모델 범위를 모릅니다.', 'No FEM mesh — model extent unknown.')}</div>`}`);
  b.querySelector('[data-a=ok]').onclick = () => { p.reg = { lo: [0, 1, 2].map(q => num(b.querySelector(`[data-l="${q}"]`).value, 0)), hi: [0, 1, 2].map(q => num(b.querySelector(`[data-h="${q}"]`).value, 0)) }; save(); $id('cmpwin-reg').remove(); ACT.comp_ply(); ov(); };
  b.querySelector('[data-a=all]').onclick = () => { p.reg = null; save(); $id('cmpwin-reg').remove(); ACT.comp_ply(); ov(); };
}
function matDlg() { const K = [['e1', 'E1'], ['e2', 'E2'], ['nu12', 'ν12'], ['g12', 'G12'], ['xt', 'Xt'], ['xc', 'Xc'], ['yt', 'Yt'], ['yc', 'Yc'], ['s12', 'S12'], ['t', 't']];
  const b = win('mat', T('소재 (한 장, MPa·mm)', 'Lamina materials (MPa, mm)'), `<table class="cmpt"><tr><th>${T('이름', 'Name')}</th>${K.map(k => `<th>${k[1]}</th>`).join('')}</tr>${S.mats.map((m, i) => `<tr><td><input class="w" data-m="${i}" data-k="name" value="${esc(m.name)}"></td>${K.map(k => `<td><input data-m="${i}" data-k="${k[0]}" value="${m[k[0]]}"></td>`).join('')}</tr>`).join('')}</table>
  <div class="cmprow"><button data-a="add">+ ${T('소재 추가(1번 복사)', 'Add (copy of first)')}</button></div><div class="nt">${T('기본 2개는 교재 공개 물성(T300/5208, E-glass/epoxy: Tsai1980·Kaw2006). 실제 설계는 제조사 TDS 값으로 바꾸십시오. 압축 강도도 양수. 두께 방향(E3·ν23·G23·층간 강도)은 빈 값이면 횡등방 가정으로 채웁니다.', 'Defaults are textbook values (Tsai1980, Kaw2006). Use your supplier TDS. Compressive strengths positive. Through-thickness values filled by transverse-isotropy assumptions.')}</div>`);
  b.querySelectorAll('[data-m]').forEach(e => { e.onchange = () => { const m = S.mats[+e.dataset.m]; m[e.dataset.k] = e.dataset.k === 'name' ? e.value : num(e.value, m[e.dataset.k]); save(); }; });
  b.querySelector('[data-a=add]').onclick = () => { S.mats.push(Object.assign({}, S.mats[0], { name: 'MAT' + (S.mats.length + 1) })); save(); matDlg(); };
}

/* ───── 3. 적층 계산: 하중 → 층별 파손 · 드롭 계획 · T-조인트 · 드롭 국부 모델 ───── */
let LASTCALC = null;
async function calc(plies, crit) { const r = await stress(plies, crit); LASTCALC = r; return r; }
ACT.comp_stack = async () => { await ready(); const P = S.plies; let r = null, err = '';
  try { r = await calc(null, ['maxstress', 'tsaiwu', 'hashin']); } catch (e) { err = e.message; }
  const crit = r && r.plies[0] ? r.plies[0].fi.map(f => f.crit) : [];
  const tb = r ? `<table class="cmpt"><tr><th>#</th><th>θ</th><th>σ₁</th><th>σ₂</th><th>τ₁₂</th>${crit.map(c => `<th>${c}</th>`).join('')}<th>${T('모드', 'mode')}</th></tr>${r.plies.map(q => { const s = q.s.reduce((a, b) => Math.abs(b[0]) + Math.abs(b[1]) > Math.abs(a[0]) + Math.abs(a[1]) ? b : a); const hm = q.fi.find(f => f.crit === 'hashin') || q.fi[0];
    return `<tr><td>${q.ply + 1}</td><td>${nrm(P[q.ply].angle)}</td><td>${sig(s[0])}</td><td>${sig(s[1])}</td><td>${sig(s[2])}</td>${q.fi.map(f => `<td class="${f.irf >= 1 ? 'bad' : 'ok'}">${sig(f.irf)}</td>`).join('')}<td>${hm.mode}</td></tr>`; }).join('')}</table>
    <div class="cmprow"><b>${T('최대', 'Worst')} IRF ${sig(r.worst.irf)}</b> (RF ${sig(r.worst.rf)}) · ${T('장', 'ply')} ${r.worst.ply + 1} · ${r.worst.crit} · ${r.worst.mode} → ${esc(CURE[r.worst.mode] || '')}</div>
    <div class="nt">${T('층간 박리 최대', 'Max interlaminar delam')} ${sig(Math.max(0, ...r.delam.map(d => d.irf)))} (${T('Q 횡전단 하중이 0 이면 0', '0 when transverse shear Q = 0')})</div>` : `<div class="bad">${esc(err)}</div>`;
  const b = win('calc', T('적층 계산 (Laminate Calc)', 'Laminate Calc'), `<div class="cmprow"><b>${stackText(P.map(p => p.angle))}</b> · ${P.length} ${T('장', 'plies')}${helpBtn('calc')}</div>
  <div class="cmprow">N (N/mm) ${['Nx', 'Ny', 'Nxy'].map((k, i) => `${k}<input data-n="${i}" value="${S.N[i]}">`).join(' ')}</div>
  <div class="cmprow">M (N·mm/mm) ${['Mx', 'My', 'Mxy'].map((k, i) => `${k}<input data-mm="${i}" value="${S.M[i]}">`).join(' ')} <button data-a="go">${T('계산', 'Compute')}</button></div>${tb}
  <div class="cmpsec">${T('플라이 드롭 계획', 'Ply-drop plan')}${helpBtn('drop')}</div>
  <div class="cmprow">${T('뺄 장 수', 'Plies to drop')} <input data-k="nd" value="${S.ndrop}"> ${T('경사 1:', 'Taper 1:')}<input data-k="sl" value="${S.opts.slope}"> <button data-a="plan">${T('계획', 'Plan')}</button></div><div data-o="plan"></div>
  <div class="cmprow">${T('국부 모델 인장 변형률', 'Local model strain')} <input data-k="eps" value="${S.strain}"> <button data-a="dm">${T('드롭 국부 모델 .inp 내려받기 (MOD-012 용)', 'Download drop local model .inp (MOD-012)')}</button></div>
  <div class="cmpsec">${T('T-조인트·리브', 'T-joint / rib')}${helpBtn('tjoint')}</div>
  <div class="cmprow">${T('플랜지', 'Flange')} <input data-t="flange" value="${S.tj.flange}"> ${T('탭 계단', 'Tab step')} <input data-t="step" value="${S.tj.step}"> R <input data-t="r" value="${S.tj.r}"> ${T('여유', 'Margin')} <input data-t="margin" value="${S.tj.margin}"> <button data-a="tj">${T('계산', 'Compute')}</button></div><div data-o="tj"></div>`);
  const rd = () => { for (let i = 0; i < 3; i++) { S.N[i] = num(b.querySelector(`[data-n="${i}"]`).value, 0); S.M[i] = num(b.querySelector(`[data-mm="${i}"]`).value, 0); } S.ndrop = Math.max(1, Math.round(num(b.querySelector('[data-k=nd]').value, 4))); S.opts.slope = num(b.querySelector('[data-k=sl]').value, 20); S.strain = num(b.querySelector('[data-k=eps]').value, 0.002); ['flange', 'step', 'r', 'margin'].forEach(k => { S.tj[k] = num(b.querySelector(`[data-t=${k}]`).value, S.tj[k]); }); save(); };
  b.querySelector('[data-a=go]').onclick = () => { rd(); ACT.comp_stack(); };
  b.querySelector('[data-a=plan]').onclick = async () => { rd(); const o = b.querySelector('[data-o=plan]'); try { o.innerHTML = planHtml((await lam(Object.assign({ op: 'drops', n_drop: S.ndrop }, lay()))).plan); } catch (e) { o.innerHTML = `<div class="bad">${esc(e.message)}</div>`; } };
  b.querySelector('[data-a=dm]').onclick = async () => { rd(); try { const f = await dropModel(); tell(T('내려받음: ', 'saved: ') + f); } catch (e) { tell(e.message); } };
  b.querySelector('[data-a=tj]').onclick = async () => { rd(); const o = b.querySelector('[data-o=tj]'); try { o.innerHTML = tjHtml((await lam(Object.assign({ op: 'tjoint' }, S.tj, lay()))).tjoint); } catch (e) { o.innerHTML = `<div class="bad">${esc(e.message)}</div>`; } };
};
const planHtml = p => `<table class="cmpt"><tr><th>${T('계단', 'Step')}</th><th>${T('끊는 장', 'Plies dropped')}</th><th>${T('위치', 'Position')} mm</th></tr>${p.groups.map((g, i) => `<tr><td>${i + 1}</td><td>${g.map(j => `${j + 1}(${nrm(S.plies[j].angle)}°)`).join(', ')}</td><td>${sig(p.pos[i])}</td></tr>`).join('')}</table>
  <div class="nt">${T('얇은 쪽', 'Thin side')} ${stackText(p.thin.map(j => S.plies[j].angle))} · ${T('경사 길이', 'ramp length')} ${sig(p.ramp_len)} mm</div>${(p.violations || []).map(badge).join('')}`;
const tjHtml = t => `<div class="nt">${T('평탄 착좌 구역(이 안에서 스킨 드롭 금지)', 'Flat seat zone (no skin drops inside)')}: <b>±${sig(t.clearance)} mm</b> · ${T('누들 면적', 'noodle area')} ${sig(t.noodle_area)} mm²</div>
  <div class="nt">${T('왼쪽 탭', 'Left tabs')}: ${t.left.map((j, i) => `${j + 1}→${sig(t.tab_len_left[i])}`).join(', ')} · ${T('오른쪽', 'right')}: ${t.right.map((j, i) => `${j + 1}→${sig(t.tab_len_right[i])}`).join(', ')}</div>${(t.notes_ko || []).map(n => `<div class="nt">· ${esc(n)}</div>`).join('')}`;
async function dropModel() { const p = (await lam(Object.assign({ op: 'drops', n_drop: S.ndrop }, lay()))).plan; if (!p.groups.length) throw new Error(T('드롭 계획이 비었습니다', 'empty drop plan'));
  const drops = []; p.groups.forEach((g, i) => g.forEach(j => drops.push([j, p.pos[i]])));
  const r = await lam(Object.assign({ op: 'dropmodel', model: { l_thick: 20, l_thin: 20, width: 1, ny: 1, dx: 0.5, drops, load: 'tension', value: S.strain } }, lay()));
  const name = `${S.name.replace(/\W+/g, '_')}_drop.inp`; if (window.SW && SW.download) await SW.download(name, 'text/plain', new TextEncoder().encode(r.inp)); return name; }

/* ───── 4. 섬유 방향 보기 (3D 위 겹 캔버스) ───── */
let OV = null, RAF = 0, ORI = null, ORIKEY = '';
function ovCanvas() { if (OV) return OV; OV = document.createElement('canvas'); OV.id = 'cmpov'; document.body.append(OV); return OV; }
async function orients(fc) { const key = fc.c.length + ':' + JSON.stringify(S.rosette) + ':' + S.show.max; if (ORI && ORIKEY === key) return ORI;
  const st = Math.max(1, Math.ceil(fc.c.length / S.show.max)), idx = []; for (let i = 0; i < fc.c.length; i += st) idx.push(i);
  const nodes = [], elems = []; idx.forEach(i => { const c = fc.c[i], n = fc.n[i]; let t = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const u = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]; const ul = Math.hypot(...u) || 1; const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const b = nodes.length; nodes.push(c, [c[0] + u[0] / ul, c[1] + u[1] / ul, c[2] + u[2] / ul], [c[0] + w[0] / ul, c[1] + w[1] / ul, c[2] + w[2] / ul]); elems.push([b, b + 1, b + 2]); });
  const r = await lam({ op: 'orient', nodes, elems, rosette: S.rosette }); ORI = { idx, o: r.orient }; ORIKEY = key; return ORI; }
const ZC = ['#2563EB', '#16A34A', '#D97706', '#9333EA', '#DB2777', '#0891B2', '#65A30D', '#B91C1C'];
async function ov() {
  const want = S && (S.show.fiber || S.show.ros) && window.SWFem && SWFem.on && SWFem.on();
  if (!want) { if (OV) { OV.getContext('2d').clearRect(0, 0, OV.width, OV.height); OV.style.display = 'none'; } cancelAnimationFrame(RAF); RAF = 0; return; }
  const cv = ovCanvas(); cv.style.display = ''; const fc = faces(); let O = null; if (S.show.fiber && fc) { try { O = await orients(fc); } catch (e) { tell(e.message); } }
  const Z = S.show.zones && fc && !regionAll() ? zones(fc) : null;
  const frame = () => { const v = $id('view'); if (!v) return; const r = v.getBoundingClientRect(), dpr = devicePixelRatio || 1; if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    Object.assign(cv.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
    const P = p => { const s = SWFem.project(p); return s ? [s[0] - r.left, s[1] - r.top] : null; };
    let L = 1; if (fc) { const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; fc.c.forEach(c => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i]); hi[i] = Math.max(hi[i], c[i]); } }); L = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1; }
    if (O) { const ply = S.plies[Math.min(S.show.ply, S.plies.length - 1)], th = (ply ? ply.angle : 0) * Math.PI / 180, a = 0.012 * L * Math.sqrt(1500 / Math.max(300, O.idx.length));
      O.idx.forEach((i, k) => { const e = O.o[k], c = fc.c[i]; if (ply && !inReg(ply, c)) return; const n = e.n, d0 = e.d0; const nd = [n[1] * d0[2] - n[2] * d0[1], n[2] * d0[0] - n[0] * d0[2], n[0] * d0[1] - n[1] * d0[0]];
        const d = [0, 1, 2].map(j => d0[j] * Math.cos(th) + nd[j] * Math.sin(th)); const p0 = P(c.map((x, j) => x - d[j] * a)), p1 = P(c.map((x, j) => x + d[j] * a)); if (!p0 || !p1) return;
        if (Z) { g.fillStyle = ZC[Z.ez[i] % ZC.length]; g.fillRect(p0[0] / 2 + p1[0] / 2 - 2, p0[1] / 2 + p1[1] / 2 - 2, 4, 4); }
        g.strokeStyle = e.weak ? '#DC2626' : '#0F172A'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); });
      g.fillStyle = '#0F172A'; g.font = '12px sans-serif'; g.fillText(`${T('섬유', 'Fibre')}: ${ply ? ply.name + ' ' + nrm(ply.angle) + '°' : '—'}`, 10, r.height - 10); }
    if (S.show.ros) { const R = S.rosette, a = 0.12 * L, o = R.origin; const up = Math.hypot(...R.up) > 0 ? R.up : [0, 0, 1], ul = Math.hypot(...up); const n = up.map(x => x / ul);
      const xd = R.x.map((x, j) => x - n[j] * (R.x[0] * n[0] + R.x[1] * n[1] + R.x[2] * n[2])), xl = Math.hypot(...xd) || 1, x0 = xd.map(v => v / xl); const y0 = [n[1] * x0[2] - n[2] * x0[1], n[2] * x0[0] - n[0] * x0[2], n[0] * x0[1] - n[1] * x0[0]];
      [[x0, '#DC2626', '0°'], [y0, '#16A34A', '90°'], [n, '#2563EB', '']].forEach(([d, col, lb]) => { const p0 = P(o), p1 = P(o.map((v, j) => v + d[j] * a)); if (!p0 || !p1) return; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); g.fillStyle = col; g.font = 'bold 12px sans-serif'; if (lb) g.fillText(lb, p1[0] + 4, p1[1]); }); }
    RAF = requestAnimationFrame(frame); };
  cancelAnimationFrame(RAF); frame();
}
ACT.comp_fiber = async () => { await ready(); S.show.fiber = !S.show.fiber || !!$id('cmpwin-fib'); save();
  if (!S.show.fiber) { $id('cmpwin-fib') && $id('cmpwin-fib').remove(); ov(); return; } fibDlg(); ov(); };
function fibDlg() { const b = win('fib', T('섬유 방향 보기 (Fibre Display)', 'Fibre Display'), `<div class="cmprow">${T('장', 'Ply')} <button data-d="-1">◀</button> <select data-k="ply">${S.plies.map((p, i) => `<option value="${i}"${i === S.show.ply ? ' selected' : ''}>${i + 1} ${esc(p.name)} ${nrm(p.angle)}°</option>`).join('')}</select> <button data-d="1">▶</button>${helpBtn('fiber')}</div>
  <div class="cmprow"><label><input type="checkbox" data-k="zones"${S.show.zones ? ' checked' : ''}> ${T('구역 색', 'Zone colours')}</label> <label><input type="checkbox" data-k="ros"${S.show.ros ? ' checked' : ''}> ${T('로제트', 'Rosette')}</label> ${T('선 수', 'Lines')} <input data-k="max" value="${S.show.max}"></div>
  <div class="cmprow"><button data-a="off">${T('보기 끄기', 'Turn off')}</button></div>${faces() ? '' : `<div class="nt">${T('FEM 격자가 있어야 3D 에 그립니다 — 격자 생성 뒤 다시 누르십시오.', 'Needs an FEM mesh — mesh first.')}</div>`}`);
  const rd = () => { S.show.ply = +b.querySelector('[data-k=ply]').value; S.show.zones = b.querySelector('[data-k=zones]').checked; S.show.ros = b.querySelector('[data-k=ros]').checked; S.show.max = Math.max(50, Math.round(num(b.querySelector('[data-k=max]').value, 1500))); save(); ov(); };
  b.querySelectorAll('input,select').forEach(e => { e.onchange = rd; });
  b.querySelectorAll('[data-d]').forEach(e => { e.onclick = () => { S.show.ply = (S.show.ply + +e.dataset.d + S.plies.length) % S.plies.length; save(); fibDlg(); ov(); }; });
  b.querySelector('[data-a=off]').onclick = () => { S.show.fiber = false; save(); $id('cmpwin-fib').remove(); ov(); };
}

/* ───── 5. 적층 결과 (MOD-012 출력 열기) ───── */
let LRES = null;   // {sum, plies:[...], delam:[...]}
function frdToCsv(text) {   // DISP·STRESS·LAMFI → node,… 한 표 (fem.js parseRes 가 읽는 꼴)
  const by = new Map(); let blk = null; const row = n => { let r = by.get(n); if (!r) { r = new Array(15).fill(0); r[0] = n; by.set(n, r); } return r; };
  for (const ln of text.split(/\r?\n/)) { const m = ln.match(/^\s*-4\s+(\S+)/); if (m) { blk = m[1]; continue; } if (/^\s*-3/.test(ln)) { blk = null; continue; } if (!blk || !/^ -1/.test(ln)) continue;
    const nlong = (ln.length - 13) % 12 === 0, w = nlong ? 10 : 5, n = +ln.slice(3, 3 + w), v = []; for (let o = 3 + w; o + 12 <= ln.length; o += 12) v.push(+ln.slice(o, o + 12)); const r = row(n);
    if (blk === 'DISP') { r[1] = v[0]; r[2] = v[1]; r[3] = v[2]; } else if (blk === 'STRESS') { for (let q = 0; q < 6; q++) r[4 + q] = v[q]; } else if (blk === 'LAMFI') { for (let q = 0; q < 4; q++) r[10 + q] = v[q]; r[14] = Math.max(v[0], v[1], v[2], v[3]); } }
  if (!by.size) throw new Error(T('.frd 에 값이 없습니다', 'empty .frd'));
  return 'node,ux,uy,uz,sxx,syy,szz,sxy,syz,szx,irf_tsaiwu,irf_hashin,irf_maxstress,irf_delam,irf_max\n' + [...by.values()].map(r => r.map(x => +(+x).toPrecision(7)).join(',')).join('\n'); }
const csvRows = t => { const L = t.trim().split(/\r?\n/), h = L[0].split(',').map(s => s.trim()); return L.slice(1).map(l => { const v = l.split(','), o = {}; h.forEach((k, i) => { o[k] = isNaN(+v[i]) ? (v[i] || '').trim() : +v[i]; }); return o; }); };
async function openResults(files) {
  const by = k => files.find(f => k.test(f.name)); const inp = by(/\.inp$/i), frd = by(/\.frd$/i), pl = by(/plies\.csv$/i), dl = by(/delam\.csv$/i), sm = by(/summary\.txt$/i);
  const F = window.SWFem; if (F && !F.on()) await F.enter();
  if (inp && F) F.importInp(inp.name, inp.text);
  if (frd && F) F.applyRes(frd.name.replace(/\.frd$/i, '_lam.csv'), frdToCsv(frd.text));
  LRES = { sum: sm ? sm.text : '', plies: pl ? csvRows(pl.text) : [], delam: dl ? csvRows(dl.text) : [] };
  return LRES; }
function resHtml() { if (!LRES) return `<div class="nt">${T('아직 열린 결과가 없습니다.', 'No result yet.')}</div>`;
  const top = (a, k, n) => a.slice().sort((x, y) => y[k] - x[k]).slice(0, n);
  const pw = top(LRES.plies, 'irf_hashin', 8), dw = top(LRES.delam, 'irf_delam', 8);
  return `${LRES.sum ? `<pre style="font-size:11px;background:#F8FAFC;padding:4px;margin:4px 0">${esc(LRES.sum)}</pre>` : ''}
  ${pw.length ? `<div class="cmpsec">${T('위험한 장 (Hashin 순)', 'Worst plies (by Hashin)')}</div><table class="cmpt"><tr><th>${T('요소', 'elem')}</th><th>${T('장', 'ply')}</th><th>x,y,z</th><th>Tsai-Wu</th><th>Hashin</th><th>${T('모드', 'mode')}</th><th>${T('처방', 'remedy')}</th></tr>${pw.map(r => `<tr><td>${r.elem}</td><td>${esc(r.ply)}</td><td>${sig(r.x)},${sig(r.y)},${sig(r.z)}</td><td class="${r.irf_tsaiwu >= 1 ? 'bad' : 'ok'}">${sig(r.irf_tsaiwu)}</td><td class="${r.irf_hashin >= 1 ? 'bad' : 'ok'}">${sig(r.irf_hashin)}</td><td>${esc(r.mode)}</td><td>${esc(CURE[r.mode] || '')}</td></tr>`).join('')}</table>` : ''}
  ${dw.length ? `<div class="cmpsec">${T('위험한 층 사이 (박리)', 'Worst interfaces (delamination)')}</div><table class="cmpt"><tr><th>${T('사이', 'between')}</th><th>x,y,z</th><th>σ₃₃</th><th>τ₁₃</th><th>τ₂₃</th><th>IRF</th></tr>${dw.map(r => `<tr><td>${esc(r.plyA)}/${esc(r.plyB)}</td><td>${sig(r.x)},${sig(r.y)},${sig(r.z)}</td><td>${sig(r.s33)}</td><td>${sig(r.t13)}</td><td>${sig(r.t23)}</td><td class="${r.irf_delam >= 1 ? 'bad' : 'ok'}">${sig(r.irf_delam)}</td></tr>`).join('')}</table><div class="nt">${T('박리 처방: ', 'Delam remedy: ')}${esc(CURE.delam)}</div>` : ''}`; }
ACT.comp_result = async () => { await ready();
  const b = win('res', T('적층 결과 (Laminate Results)', 'Laminate Results'), `<div class="cmprow"><button data-a="open">${T('MOD-012 결과 파일 열기 (.inp·.frd·plies.csv·delam.csv·summary.txt 한꺼번에)', 'Open MOD-012 files (.inp, .frd, plies.csv, delam.csv, summary.txt)')}</button>${helpBtn('result')}</div><div data-o="r">${resHtml()}</div>`);
  b.querySelector('[data-a=open]').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.inp,.frd,.csv,.txt';
    i.onchange = async () => { try { const files = await Promise.all([...i.files].map(async f => ({ name: f.name, text: await f.text() }))); await openResults(files); b.querySelector('[data-o=r]').innerHTML = resHtml(); tell(T('적층 결과를 열었습니다 — 색 값 irf_max(박리 포함)', 'Laminate results opened — colour irf_max')); } catch (e) { tell(e.message); } }; i.click(); };
};

/* ───── 막대 단추·이름표 (fem.js 의 FEM_TB 가 window.FEM_TB_EXTRA 를 붙여 읽음) ───── */
const ICONS = { comp_rosette: ['로제트 (0° 기준 방향)', 'Rosette (0° reference)'], comp_ply: ['플라이·적층표 (각도·소재·영역, 규칙 검사)', 'Plies / stacking table (angle, material, region, rule check)'], comp_stack: ['적층 계산 (ABD·층별 파손·드롭 계획·T-조인트)', 'Laminate calc (ABD, ply failure, drop plan, T-joint)'], comp_fiber: ['섬유 방향 보기 (층별)', 'Fibre direction display (per ply)'], comp_result: ['적층 결과 (층별 고체 MOD-012: 파손·박리)', 'Laminate results (MOD-012: failure, delamination)'] };
if (typeof LABEL !== 'undefined') Object.keys(ICONS).forEach(k => { LABEL[k] = ICONS[k][1]; });
try { if (window.SWLang && SWLang.add) SWLang.add(Object.fromEntries(Object.keys(ICONS).map(k => [ICONS[k][1], ICONS[k][0]]))); } catch (e) { }
window.FEM_TB_EXTRA = ' | comp_rosette comp_ply comp_stack comp_fiber comp_result';
try { if (typeof TBNAME !== 'undefined') { /* 묶음 이름은 첫 단추 기준(GNAME) */ } if (typeof GNAME !== 'undefined') GNAME.comp_rosette = 'Composite'; } catch (e) { }
setInterval(() => { if (S && (S.show.fiber || S.show.ros) && !RAF && window.SWFem && SWFem.on && SWFem.on()) ov(); else if (RAF && !(window.SWFem && SWFem.on && SWFem.on())) ov(); }, 1000);

/* ───── 글 명령 comp … (AI·커맨드 터미널) ───── */
function kvNum(o, k, d) { return o.kv && o.kv[k] != null ? num(o.kv[k], d) : d; }
async function cmd(o) { await ready(); const sub = String(o.pos[0] || 'help').toLowerCase(), rest = o.pos.slice(1);
  if (sub === 'help' || sub === '도움') return { text: T('복합재 순서: comp mat → comp stack "[45/-45/0/90]2s" → comp rules → comp calc nx=… → comp drop n=4 → comp dropmodel → (MOD-012 풀기) → comp result. 규칙 DR-001~005(대칭·균형·10 %·연속 4장·표면 ±45), DR-011~014(드롭), DR-020~022(T-조인트).', 'Composite order: comp mat → comp stack "[45/-45/0/90]2s" → comp rules → comp calc nx=… → comp drop n=4 → comp dropmodel → (solve MOD-012) → comp result. Rules DR-001..005, DR-011..014 (drops), DR-020..022 (T-joint).') };
  if (sub === 'mat') { const q = String(rest[0] || 'list').toLowerCase(); if (q === 'list') return { text: S.mats.map((m, i) => `${i}: ${m.name} E1 ${m.e1} E2 ${m.e2} G12 ${m.g12} ν12 ${m.nu12} Xt ${m.xt} Xc ${m.xc} Yt ${m.yt} Yc ${m.yc} S12 ${m.s12} t ${m.t}`).join('\n') };
    const i = S.mats.findIndex(m => m.name.toLowerCase().includes(q)); if (i < 0) throw new Error(T('없는 소재: ', 'unknown material: ') + q);
    const keys = ['e1', 'e2', 'nu12', 'g12', 'xt', 'xc', 'yt', 'yc', 's12', 't']; keys.forEach(k => { if (o.kv[k] != null) S.mats[i][k] = num(o.kv[k], S.mats[i][k]); }); S.plies.forEach(p => { p.mat = i; }); save(); return { text: T('소재: ', 'material: ') + S.mats[i].name }; }
  if (sub === 'stack') { const txt = rest.join('') || o.kv.s; const mi = o.kv.mat != null ? S.mats.findIndex(m => m.name.toLowerCase().includes(String(o.kv.mat).toLowerCase())) : null; setStack(parseStack(txt), mi != null && mi >= 0 ? mi : null);
    const r = await rules(); return { text: `${stackText(S.plies.map(p => p.angle))} (${S.plies.length} ${T('장', 'plies')}, h ${sig(S.plies.reduce((s, p) => s + tply(p), 0))} mm)` + (r.rules.length ? '\n' + r.rules.map(v => `${v.code} ${ko() ? v.ko : v.en}`).join('\n') : T(' · 규칙 통과', ' · rules OK')) }; }
  if (sub === 'ply') { const i = Math.round(kvNum(o, 'i', 0)) - 1, p = S.plies[i]; if (!p) throw new Error(T('장 번호 i=1… 필요', 'need ply i=1…')); if (o.kv.angle != null) p.angle = num(o.kv.angle, p.angle); if (o.kv.t != null) p.t = num(o.kv.t, 0);
    if (o.kv.box) { const v = String(o.kv.box).split(',').map(Number); if (v.length !== 6 || v.some(x => !isFinite(x))) throw new Error('box=xmin,xmax,ymin,ymax,zmin,zmax'); p.reg = { lo: [v[0], v[2], v[4]], hi: [v[1], v[3], v[5]] }; } if (rest[0] === 'all' || o.kv.region === 'all') p.reg = null; save(); return { text: `${i + 1} ${p.name} ${p.angle}° ${p.reg ? 'box' : T('전체', 'whole')}` }; }
  if (sub === 'rules') { const r = await rules(); return { text: r.rules.length ? r.rules.map(v => `${v.code} [${v.level}] ${ko() ? v.ko : v.en}`).join('\n') : T('DR-001~005 통과', 'DR-001..005 passed') }; }
  if (sub === 'calc') { ['nx', 'ny', 'nxy'].forEach((k, i) => { if (o.kv[k] != null) S.N[i] = num(o.kv[k], 0); }); ['mx', 'my', 'mxy'].forEach((k, i) => { if (o.kv[k] != null) S.M[i] = num(o.kv[k], 0); }); save();
    const r = await calc(), k = r.abd; return { text: `h ${sig(k.h)} mm · Ex ${sig(k.ex)} Ey ${sig(k.ey)} Gxy ${sig(k.gxy)} MPa\n` + r.plies.map(q => `${q.ply + 1} ${nrm(S.plies[q.ply].angle)}°: ` + q.fi.map(f => `${f.crit} ${sig(f.irf)}`).join(' ') + ` (${(q.fi.find(f => f.crit === 'hashin') || q.fi[0]).mode})`).join('\n') + `\n${T('최대', 'worst')} IRF ${sig(r.worst.irf)} RF ${sig(r.worst.rf)} ${T('장', 'ply')} ${r.worst.ply + 1} ${r.worst.crit} ${r.worst.mode} → ${CURE[r.worst.mode] || ''}`, worst: r.worst }; }
  if (sub === 'drop') { S.ndrop = Math.round(kvNum(o, 'n', S.ndrop)); if (o.kv.slope) S.opts.slope = num(o.kv.slope, 20); save(); const p = (await lam(Object.assign({ op: 'drops', n_drop: S.ndrop }, lay()))).plan;
    return { text: p.groups.map((g, i) => `${T('계단', 'step')} ${i + 1} @ ${sig(p.pos[i])} mm: ${g.map(j => `${j + 1}(${nrm(S.plies[j].angle)}°)`).join(', ')}`).join('\n') + `\n${T('얇은 쪽', 'thin')} ${stackText(p.thin.map(j => S.plies[j].angle))} · ${T('경사 길이', 'ramp')} ${sig(p.ramp_len)} mm` + (p.violations.length ? '\n' + p.violations.map(v => `${v.code} ${ko() ? v.ko : v.en}`).join('\n') : '') }; }
  if (sub === 'tjoint') { ['flange', 'step', 'r', 'margin'].forEach(k => { if (o.kv[k] != null) S.tj[k] = num(o.kv[k], S.tj[k]); }); save(); const t = (await lam(Object.assign({ op: 'tjoint' }, S.tj, lay()))).tjoint;
    return { text: `${T('평탄 착좌', 'flat seat')} ±${sig(t.clearance)} mm · ${T('누들', 'noodle')} ${sig(t.noodle_area)} mm² · ${T('탭', 'tabs')} L ${t.tab_len_left.map(sig).join('/')} R ${t.tab_len_right.map(sig).join('/')}` + (t.notes_ko || []).map(n => '\n· ' + n).join('') }; }
  if (sub === 'dropmodel') { if (o.kv.strain) S.strain = num(o.kv.strain, 0.002); save(); const f = await dropModel(); return { text: T(`${f} 저장 → swx_laminate ${f} out/ 로 푸십시오(MOD-012)`, `${f} saved → solve: swx_laminate ${f} out/ (MOD-012)`) }; }
  if (sub === 'rosette') { const R = S.rosette, v3 = s => String(s).split(',').map(Number); if (o.kv.kind) R.kind = o.kv.kind; if (o.kv.origin) R.origin = v3(o.kv.origin); if (o.kv.x) R.x = v3(o.kv.x); if (o.kv.up) R.up = v3(o.kv.up); save(); ov(); return { text: `${R.name} ${R.kind} o(${R.origin}) 0°(${R.x}) up(${R.up})` }; }
  if (sub === 'fiber') { const on = !/^(off|끔)$/i.test(rest[0] || ''); S.show.fiber = on; if (o.kv.ply) S.show.ply = Math.max(0, Math.round(num(o.kv.ply, 1)) - 1); save(); ov(); return { text: on ? T(`섬유 방향 보기: ${S.show.ply + 1}번 장`, `fibre display: ply ${S.show.ply + 1}`) : T('섬유 보기 끔', 'fibre display off') }; }
  if (sub === 'result') { if (!LRES) throw new Error(T('열린 결과 없음 — 적층 결과 단추로 MOD-012 출력 폴더 파일을 여십시오', 'no result — open MOD-012 files with Laminate Results')); const p = LRES.plies.slice().sort((a, b) => b.irf_hashin - a.irf_hashin)[0], d = LRES.delam.slice().sort((a, b) => b.irf_delam - a.irf_delam)[0];
    return { text: (LRES.sum || '') + (p ? `\n${T('최악 장', 'worst ply')} ${p.ply} Hashin ${sig(p.irf_hashin)} ${p.mode} → ${CURE[p.mode] || ''}` : '') + (d ? `\n${T('최악 박리', 'worst delam')} ${d.plyA}/${d.plyB} ${sig(d.irf_delam)} @ ${sig(d.x)},${sig(d.y)},${sig(d.z)}` : '') }; }
  throw new Error('comp help|mat|stack|ply|rules|calc|drop|tjoint|dropmodel|rosette|fiber|result'); }
const defc = () => { if (window.SW && SW.defCommand) { SW.defCommand('comp', '복합재', 'help|mat|stack|ply|rules|calc|drop|tjoint|dropmodel|rosette|fiber|result …', ['복합재 적층: comp stack "[45/-45/0/90]2s" → comp rules → comp calc nx=100 → comp drop n=4 → comp dropmodel', 'Composite laminate: comp stack "[45/-45/0/90]2s" → rules → calc nx=100 → drop n=4 → dropmodel'], cmd); return true; } return false; };
if (!defc()) { let n = 0; const t = setInterval(() => { if (defc() || ++n > 40) clearInterval(t); }, 250); }

window.SWComp = { ready, lam, state: () => S, parseStack, stackText, calc, openResults, frdToCsv, cmd, ov };
})();
