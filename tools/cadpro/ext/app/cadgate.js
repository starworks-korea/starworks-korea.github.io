/* 184번: 스타캐드 크래프트(CAD) 판에만 들어가는 파일 — 해석 파일(ext/fem 등)을 읽지 않는 대신
 *   1) 해석 글 명령을 치면 막지 않고 "스타CAE 크래프트 쪽 명령" 이라고 한 줄로 알리고, cae send 로 지금 형상을 넘기는 길을 알려 줌
 *      (대표님 카드 권고안 "알림만" — CAD 에는 해석 모듈이 없어 그대로 실행할 수는 없음. AI 가 읽고 다음 일을 고르게 오류로 돌려줌)
 *   2) fem.js 가 그리던 위 [트리 −/+] 단추를 CAD 에서도 그리고, 옆에 [CAE ▸] 단추(지금 형상을 들고 스타CAE 크래프트로)
 * 해석 명령 목록은 아래 CAE_CMDS — CAE 쪽에 새 명령이 생기면 여기에도 이름을 더해 주세요(검수/앱나누기/x_app_split.cjs 가 확인).
 */
(function () {
  'use strict';
  if (!window.SW || !SW.defCommand || window.SWFem) return;   // 해석 모듈이 들어 있으면(CAE·개발 폴더 그대로) 아무것도 안 함
  const KO = () => { try { return (localStorage.getItem('swcad.lang') || 'ko').slice(0, 2) !== 'en'; } catch (e) { return true; } };
  const T = (ko, en) => KO() ? ko : en;
  const CAE = () => (window.SWAppLink ? SWAppLink.nameOf('cae') : T('스타CAE 크래프트', 'Star CAE Craft'));
  const CAE_CMDS = [
    ['fem', '구조해석'], ['analysis', '해석'], ['nl', '비선형'], ['blank', '블랭킹'], ['drape', '드레이핑'], ['form', '성형'], ['report', '보고서'], ['flow', '유동'], ['therm', '열해석'], ['acoustic', '소음'], ['crack', '균열'], ['comp', '복합재'], ['frac', '파괴'],
    ['particle', '입자모델'], ['sph', '입자충격'], ['em', '전자기장'], ['topo', '위상최적화'], ['step', '스텝'], ['energy', '에너지'], ['remote', '풀곳'],
    ['material', '소재'], ['nsel', '절점선택'], ['nlist', '절점목록'], ['esel', '요소선택'], ['elist', '요소목록'], ['nmodif', '절점이동'], ['cm', '세트'],
    ['d', '구속'], ['f', '절점힘'], ['prnsol', '결과목록'], ['get', '값'], ['path', '경로'], ['post', '결과창'], ['set', '단계'], ['rp', '기준점'],
    ['cerig', '강체묶음'], ['rbe3', '분포묶음'], ['fields', '결과값'], ['thresh', '문턱'], ['vint', '부피값'], ['iso', '등치면'], ['slice', '단면'], ['sint', '면값'],
    ['expand', '펼치기'], ['seed', '씨앗'], ['stream', '유선'], ['ptrack', '입자'], ['postsave', '보기저장'], ['postread', '보기읽기'], ['postout', '보기내보내기'], ['amp', '시간함수'], ['cdwrite', '모델쓰기'], ['cdread', '모델읽기']];
  const gate = name => () => { throw new Error(T(`"${name}" 은(는) ${CAE()} (해석) 쪽 명령입니다. 이 CAD 에는 해석 모듈을 넣지 않았습니다. 지금 형상을 들고 가려면 cae send, 빈 창은 cae open (주소: cae url).`,
    `"${name}" is a ${CAE()} (analysis) command; this CAD does not load the analysis modules. Take the current shape there with: cae send (empty window: cae open, URL: cae url).`)); };
  CAE_CMDS.forEach(([n, ko]) => SW.defCommand(n, ko, '→ ' + CAE(), [`${CAE()} 쪽 명령 (cae send 로 넘겨서)`, `${CAE()} command (use cae send)`], gate(n)));
  /* mesh: 스캔 메쉬 고치기(mesh holes·fill·clean …)는 CAD 몫이라 그대로, 해석 격자(mesh add·size·make …)만 CAE 로 안내 */
  const mesh0 = SW.cmdRun && SW.cmdRun('mesh');
  SW.defCommand('mesh', '메쉬', 'holes|fill|clean|cut|cutball|keep|reduce|revert|apply|copy|export|planes|rebuild (스캔 메쉬) — 해석 격자는 ' + CAE(), ['스캔 메쉬 고치기. 해석 격자(mesh add·size·make·quality)는 CAE 쪽', 'Scan mesh repair. Analysis meshing (mesh add, size, make, quality) is in the CAE'], o => {
    const sub = String(o.pos[0] || '').toLowerCase();
    if (window.SWScan && SWScan.meshSubs && SWScan.meshSubs.includes(sub)) return SWScan.meshCmd(o);
    if (mesh0 && /^(view|보기)$/.test(sub)) return mesh0(o);
    return gate('mesh ' + sub)();
  });
  /* 해석 파일 보관 (184번, 대표님 12/27 "코드는 서로 호환해야"): CAD 판에는 해석 화면이 없지만, CAE 에서 만든 .Analysis_SW 를
     지우지 않는다. Product 와 함께 열리면(묶음 extras·폴더 곁 파일·직접 열기) 바이트 그대로 들고 있다가, 저장·cae send 때 같은 이름으로 다시 싣는다.
     CAE 판은 swanalysis.js 가 같은 id('analysis')로 진짜 어댑터를 등록하므로 이 보관함은 CAD 판에서만 쓰인다. */
  const KEEP = new Map();   // 파일 이름 → Uint8Array
  const keep = L => { (L || []).forEach(f => { if (f && f.file && f.u8) KEEP.set(String(f.file).split('/').pop(), f.u8); }); return true; };
  const KEEPER = { id: 'analysis',
    rows: () => [...KEEP.keys()].map(n => ({ key: 'keep:' + n, label: n + T(' · 해석 (CAE 에서 고침, 그대로 보관)', ' · analysis (edited in CAE, kept as is)'), ext: '.' + n.split('.').slice(-2).join('.'), dirty: false })),
    files: () => [...KEEP].map(([n, u8]) => ({ key: 'keep:' + n, ext: '', file: n, u8 })),
    saved: () => {},
    loadAll: async L => keep(L),
    load: async (name, u8) => keep([{ file: name, u8 }]) };
  let kreg = false; const kTry = () => { if (kreg) return true; if (window.SWAnalysis) return (kreg = true); if (window.swAsmFiles && swAsmFiles.register) { swAsmFiles.register(KEEPER); return (kreg = true); } return false; };
  if (!kTry()) { const t = setInterval(() => { if (kTry()) clearInterval(t); }, 300); setTimeout(() => clearInterval(t), 60000); }
  window.SWCadGate = { list: () => CAE_CMDS.map(c => c[0]).concat('mesh'), keep, kept: () => [...KEEP.keys()] };

  /* 위 단추: [트리 −] [트리 +] [CAE ▸] — fem.js 가 없는 CAD 판에서만 */
  function treeLevel(dir) {
    const box = document.getElementById('tree'); if (!box) return;
    const rows = [...box.querySelectorAll('.row')].map(r => { const tw = r.querySelector('.tw'); let d = 0, e = r; while (e && e !== box) { if (e.tagName === 'UL') d++; e = e.parentElement; } return { tw, d, s: tw ? tw.textContent.trim() : '' }; }).filter(x => x.tw && (x.s === '−' || x.s === '+'));
    const open = rows.filter(x => x.s === '−' && x.d > 1), shut = rows.filter(x => x.s === '+'); let pk;
    if (dir < 0) { if (!open.length) return window.say && say(T('더 접을 단계가 없습니다', 'Nothing more to collapse')); const d = Math.max(...open.map(x => x.d)); pk = open.filter(x => x.d === d); }
    else { if (!shut.length) return window.say && say(T('모두 펼쳐져 있습니다', 'Fully expanded')); const d = Math.min(...shut.map(x => x.d)); pk = shut.filter(x => x.d === d); }
    pk.forEach(x => x.tw.click());
  }
  function topBar() {
    const tb = document.getElementById('tabbar'); if (!tb || document.getElementById('cadTopBox') || document.getElementById('femTopBox')) return;
    const box = document.createElement('div'); box.id = 'cadTopBox'; box.style.cssText = 'display:flex;gap:4px;align-items:center;margin:0 10px;flex:none';
    const mk = (id, txt, tt, fn, css) => { const b = document.createElement('button'); b.id = id; b.textContent = txt; b.title = tt; b.setAttribute('aria-label', tt);
      b.style.cssText = 'height:26px;min-width:30px;padding:0 9px;border:1px solid #8a94a6;border-radius:3px;background:#f3f5f8;color:#1d2733;font:bold 12px sans-serif;cursor:pointer;' + (css || '');
      b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
    const cc = ((window.SW_APP || {}).names || {}).cae || {};
    box.append(mk('treeLess', T('트리 −', 'Tree −'), T('트리 아래 단계를 한 단계 접기', 'Collapse the tree by one level'), () => treeLevel(-1)),
      mk('treeMore', T('트리 +', 'Tree +'), T('트리 아래 단계를 한 단계 펴기', 'Expand the tree by one level'), () => treeLevel(1)),
      mk('toCae', 'CAE ▸', T(`해석은 ${CAE()} 에서 — 지금 형상을 들고 새 창으로 엽니다 (글 명령 cae send)`, `Analysis is in ${CAE()} — opens it in a new window with the current shape (cae send)`),
        () => SW.run('cae send').then(r => { if (r && !r.ok && window.notice) notice(CAE(), r.msg); }), `background:${cc.color || '#B45309'};border-color:${cc.color || '#B45309'};color:#fff`));
    const wbs = document.getElementById('wbs'); if (wbs && wbs.parentElement === tb) tb.insertBefore(box, wbs); else tb.append(box);
  }
  let n = 0; const tick = () => { topBar(); if (!document.getElementById('cadTopBox') && n++ < 100) setTimeout(tick, 200); }; tick();
})();
