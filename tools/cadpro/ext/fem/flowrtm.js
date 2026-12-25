/* RTM·인퓨전 수지 채움 글 명령 — flow rtm …  (flowshell.js 를 틀로, 12/25)
   솔버 = starworks-cae-library MOD-020 swrtm (Rust) 의 wasm(swrtm.wasm, rt_alloc·rt_run·rt_out_ptr·rt_out_len·rt_free). 크롬 안에서 바로 풂.
   얇은 쉘 다공질 Darcy 채움: 이방 투과율·공극률·압력/유량 주입구·배출구(진공)·갇힌 공기(건조 영역). 결과 끝 ## judge = 한국어 판정 ok/check/bad.
   모델 = 솔버 입력 글 그 자체(.rtm 줄). 명령은 줄을 더하거나 바꿈 → write 로 파일, read 로 다시 읽기(대표님 12/25 "파일로 뱉고 다시 읽어 확인").
   격자: mesh disk|rect|cyl (솔버가 만듦), node/tri 줄, 또는 from fem / from inp <파일> (FEM 쉘 격자 .inp 의 S3·S6·S4·S8 → 삼각형, *SHELL SECTION 두께).
   flow.js 의 flow 명령이 pos[0] 이 rtm·인퓨전 이면 SWRtm.cmd(o) 로 넘김. 화면 창은 없음(글 전용). 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.flow.rtm';
  const EX = {
    plate: ['rtm plate_line', 'mesh rect l=500 w=300 nx=60 ny=36', 'thick 4', 'vf 0.52', 'resin mu=0.15', 'inlet line x=0 p=3', 'vent line x=500 p=1'],
    disk: ['rtm disk_center', 'mesh disk r=200 n=40', 'thick 3', 'perm k1=4e-11 k2=2e-11', 'resin mu=0.2', 'inlet x=0 y=0 r=8 p=4', 'vent x=200 y=0 p=1', 'vent x=-200 y=0 p=1'],
    infusion: ['infusion strip', 'mesh rect l=800 w=200 nx=80 ny=20', 'thick 3', 'vf 0.5', 'perm k1=3e-11 k2=2e-11', 'region y 195 200 k1=3e-10 k2=3e-10', 'resin mu=0.3', 'inlet line x=0 p=1', 'vent x=800 y=100 p=0.05'],
    cure: ['rtm plate_cure_80C', 'mesh rect l=600 w=300 nx=60 ny=30', 'thick 3', 'vf 0.5', 'perm k1=2e-10 k2=1e-10', 'cure card=RES-OLIN-AIRSTONE-780E', 'temp mold=80', 'inlet line x=0 p=3', 'vent line x=600 p=1', 'probe x=300 y=150'],
    bag: ['infusion panel_bag_medium', 'mesh rect l=800 w=300 nx=80 ny=30', 'thick 4', 'perm ka1=6.2923e-3 kb1=-10.188 ka2=5.9672e-3 kb2=-10.602', 'resin mu=0.2', 'bag p=1 card=COMPACT-GLASS-NCF-444-WET', 'medium h=0.8 k=5e-9 phi=0.8 x 0 750', 'inlet line x=0 p=1', 'vent line x=800 p=0.05', 'probe x=400 y=150'],
    thick: ['infusion thick_3d', 'mesh rect l=400 w=200 nx=40 ny=10', 'thick 12', 'vf 0.5', 'resin mu=0.2', 'medium h=0.8 k=5e-9 phi=0.8 x 0 350', 'solid layers=6 mlayers=1', 'inlet line x=0 p=1 side=top', 'vent line x=400 p=0.05', 'probe x=200 y=100'],
    postfill: ['infusion panel_postfill', 'mesh rect l=800 w=300 nx=80 ny=30', 'thick 4', 'perm ka1=6.2923e-3 kb1=-10.188 ka2=5.9672e-3 kb2=-10.602', 'resin mu=0.2', 'bag p=1 card=COMPACT-GLASS-NCF-444-WET', 'medium h=0.8 k=5e-9 phi=0.8 x 0 750', 'inlet line x=0 p=1', 'vent line x=800 p=0.05', 'postfill inlet=closed'],
  };
  let M = null, RES = null;
  const load = () => { if (M) return M; try { const s = localStorage.getItem(LS); if (s) return (M = JSON.parse(s)); } catch (e) { } return (M = EX.plate.slice()); };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(M)); } catch (e) { } };
  // 수지 경화 카드 (해석 창고 materials/cards/composite/forming/RES-*.toml, SW_042 [Barcenas2023]) — 크롬 안에서는 파일을 못 읽어 값을 여기에 둠
  const RES_CARDS = {
    'RES-OLIN-AIRSTONE-780E': 'A2=56940 E2=49300 M=0.28 N=2.32 DC=1300 ALC0=0.958 AMU=2.23e-11 EMU=23670 AGEL=0.69 VA=-1.77 VB=5.07 MUMAX=1',
    'RES-HEXION-EPIKOTE-50475': 'A1=0 A2=94100 E2=48070 M=0.34 N=1.67 DC=100 ALC0=0.911 ALCT=0 AMU=6.99e-13 EMU=39640 AGEL=0.65 VA=-1.96 VB=9.80 MUMAX=1',
    'RES-GURIT-PRIME130-FAST': 'A2=1.9e7 E2=61290 M=0.15 N=2.63 DC=40 ALC0=0.820 AMU=2.30e-9 EMU=14790 AGEL=0.67 VA=1.00 VB=4.40 MUMAX=1',
  };
  // 예비성형체 압축 카드 (SW_041 [Yong2025])
  const COMPACT_CARDS = { 'COMPACT-GLASS-NCF-444-WET': 'vf0=0.531 p0=0.1 bb=0.1044 vfmax=0.70', 'COMPACT-GLASS-NCF-444-DRY': 'vf0=0.532 p0=0.1 bb=0.1164 vfmax=0.70' };
  // 풀기 전에 카드 이름·온도 파일을 솔버 글로 풂 (cure card=RES-… → 값, temp file=<결과> → tpoint 줄)
  async function expand(lines) { const out = [];
    for (const l of lines) { const t = l.trim().split(/\s+/), w = (t[0] || '').toLowerCase();
      if (w === 'cure') { const c = (t.find(x => /^card=/i.test(x)) || '').slice(5).replace(/\.toml$/i, '') || (t[1] && /^RES-/i.test(t[1]) ? t[1] : '');
        if (c) { const k = Object.keys(RES_CARDS).find(n => n.toLowerCase() === c.toLowerCase()); if (!k) throw new Error(T('모르는 수지 카드: ', 'unknown resin card: ') + c + ' (' + Object.keys(RES_CARDS).join(', ') + ')'); out.push('cure id=' + k + ' ' + RES_CARDS[k]); continue; } }
      if ((w === 'bag' || w === 'vacuumbag') && t.some(x => /^card=/i.test(x))) { const c = t.find(x => /^card=/i.test(x)).slice(5).replace(/\.toml$/i, ''); const k = Object.keys(COMPACT_CARDS).find(n => n.toLowerCase() === c.toLowerCase());
        if (!k) throw new Error(T('모르는 압축 카드: ', 'unknown compaction card: ') + c + ' (' + Object.keys(COMPACT_CARDS).join(', ') + ')'); out.push(t.filter(x => !/^card=/i.test(x)).join(' ') + ' id=' + k + ' ' + COMPACT_CARDS[k]); continue; }
      if ((w === 'temp' || w === 'temperature') && t.some(x => /^file=/i.test(x))) { const nm = t.find(x => /^file=/i.test(x)).slice(5), tx = await readAny(nm); const L = tx.split(/\r?\n/).filter(x => x.trim() && !x.startsWith('#'));
        const sp = x => x.split(/[,\t ]+/).filter(Boolean), h = sp(L[0]); const ci = ns => h.findIndex(c => ns.includes(c.toLowerCase())); const cx = ci(['x', 'x_mm']), cy = ci(['y', 'y_mm']), cz = ci(['z', 'z_mm']), ct = h.findIndex(c => c === 'T' || /^(t_c|temp)$/i.test(c));
        if (cx < 0 || cy < 0 || cz < 0 || ct < 0) throw new Error(T(nm + ' 에 x y z T 열이 없습니다 (swtherm field.csv 꼴)', nm + ' has no x y z T columns (swtherm field.csv)'));
        L.slice(1).forEach(x => { const v = sp(x); if (v.length > ct) out.push(`tpoint ${v[cx]} ${v[cy]} ${v[cz]} ${v[ct]}`); }); continue; }
      out.push(l); }
    return out; }
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swrtm.wasm', location.href).href); if (!r.ok) throw new Error(T('swrtm.wasm 을 받지 못했습니다', 'cannot fetch swrtm.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.rt_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.rt_run(p, b.length); X.rt_free(p, b.length); const o = new Uint8Array(X.memory.buffer, X.rt_out_ptr(), X.rt_out_len()); return new TextDecoder().decode(o.slice()); }
  // 보고서 → { head:{키:값}, headLines, nodes:{cols,rows}, hist:{cols,rows} }
  function parse(rep) { const head = {}, headLines = [], tb = {}, judge = []; let cur = null, name = '';
    for (const l of rep.split('\n')) { if (!l.trim()) continue; if (l.startsWith('## ')) { name = l.slice(3).trim(); cur = null; continue; } if (l.startsWith('# ')) { headLines.push(l.slice(2)); l.slice(2).split(/\s+(?=\w+=)/).forEach(kv => { const i = kv.indexOf('='); if (i > 0) head[kv.slice(0, i)] = kv.slice(i + 1); }); continue; }
      if (name === 'judge') { judge.push(l); continue; }
      const c = l.split('\t'); if (!cur) { cur = tb[name] = { cols: c, rows: [] }; continue; } cur.rows.push(c); }
    return { head, headLines, nodes: tb.nodes, hist: tb.hist, judge }; }
  const key = l => { const t = l.trim().split(/\s+/), w = (t[0] || '').toLowerCase(); if (['node', 'tri', 'quad'].includes(w)) return w + ':' + (t[1] || ''); if (w === 'medium' || w === 'dm') return 'medium:' + t.slice(1).filter(x => !x.includes('=')).join(' ').toLowerCase(); if (w === 'vacuumbag') return 'bag'; if (w === 'tpoint') return 'tpoint:' + t.slice(1, 4).join(' '); if (w === 'temperature') return 'temp'; if (w === 'region' || w === 'inlet' || w === 'vent' || w === 'probe') return w + ':' + t.slice(1).filter(x => !/^(q|p|h|vf|k1|k2|ka1|kb1|ka2|kb2|ang|side)=/i.test(x)).join(' ').toLowerCase(); if (w === 'title' || w === 'infusion') return 'rtm'; if (w === '3d' || w === 'thick3d') return 'solid'; if (w === 'bleed' || w === 'postfilling') return 'postfill'; return w; };   // 같은 열쇠 줄은 바꿈 (inlet·vent·region·probe 는 자리가 같으면 바꿈, 다르면 더함)
  const ITEM = ['rtm', 'infusion', 'title', 'mesh', 'node', 'tri', 'quad', 'thick', 'vf', 'region', 'perm', 'resin', 'inlet', 'vent', 'pamb', 'pmax', 'probe', 'steps', 'ftol', 'tmax', 'cure', 'temp', 'temperature', 'tpoint', 'alpha0', 'bag', 'vacuumbag', 'medium', 'dm', 'solid', '3d', 'thick3d', 'postfill', 'bleed', 'postfilling'];
  const fmtTab = (t, rows) => t.cols.join('\t') + '\n' + rows.map(r => r.join('\t')).join('\n');
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }
  // CalculiX/Abaqus .inp 쉘 격자 → node/tri 줄 (S3·STRI3·M3D3·S6 = 꼭짓점 셋, S4·S4R·S8·S8R·M3D4 = 사각형 → 삼각형 둘), 두께는 *SHELL SECTION ELSET= 다음 줄 첫 값
  function inpToShell(tx) {
    const L = tx.split(/\r?\n/), nodes = [], els = [], elset = {}, thick = {}; let mode = '', ty = '', es = '', secSet = null;
    for (let i = 0; i < L.length; i++) { const l = L[i].trim(); if (!l || l.startsWith('**')) continue;
      if (l.startsWith('*')) { const u = l.toUpperCase(); secSet = null; mode = '';
        if (/^\*NODE\b/.test(u) && !/^\*NODE\s*(PRINT|FILE|OUTPUT)/.test(u)) mode = 'n';
        else if (/^\*ELEMENT\b/.test(u)) { ty = ((/TYPE\s*=\s*([\w]+)/.exec(u) || [])[1] || ''); es = ((/ELSET\s*=\s*([^,\s]+)/.exec(u) || [])[1] || ''); mode = /^(S3|S3R|STRI3|M3D3|S6|STRI65|M3D6|S4|S4R|S8|S8R|M3D4|M3D4R|M3D8)$/.test(ty) ? 'e' : 'skip'; }
        else if (/^\*SHELL\s*SECTION\b/.test(u)) { secSet = ((/ELSET\s*=\s*([^,\s]+)/.exec(u) || [])[1] || ''); mode = 'sec'; }
        continue; }
      const v = l.split(',').map(s => s.trim()).filter(s => s !== '');
      if (mode === 'n' && v.length >= 3) nodes.push([v[0], +v[1], +v[2], +(v[3] || 0)]);
      else if (mode === 'e') { const id = v[0], n = v.slice(1); const quad = /^(S4|S4R|S8|S8R|M3D4|M3D4R|M3D8)$/.test(ty); els.push({ id, n: quad ? n.slice(0, 4) : n.slice(0, 3), es }); }
      else if (mode === 'sec' && secSet != null) { if (isFinite(+v[0])) thick[secSet.toUpperCase()] = +v[0]; mode = ''; secSet = null; }
    }
    if (!nodes.length || !els.length) throw new Error(T('.inp 에 쉘 요소(S3·S6·S4·S8)와 절점이 없습니다 — FEM 을 쉘(analysis model shell)로 격자 만든 뒤 다시', 'no shell elements (S3/S6/S4/S8) or nodes in the .inp — mesh the FEM model as shell first'));
    const out = []; nodes.forEach(n => out.push(`node ${n[0]} ${n[1]} ${n[2]} ${n[3]}`));
    let k = 0; els.forEach(e => { const h = thick[(e.es || '').toUpperCase()]; const hs = isFinite(h) && h > 0 ? ' h=' + h : ''; if (e.n.length === 4) { out.push(`tri ${++k} ${e.n[0]} ${e.n[1]} ${e.n[2]}${hs}`); out.push(`tri ${++k} ${e.n[0]} ${e.n[2]} ${e.n[3]}${hs}`); } else out.push(`tri ${++k} ${e.n.join(' ')}${hs}`); });
    const anyT = Object.values(thick).find(v => v > 0);
    return { lines: out, nodes: nodes.length, tris: k, thick: anyT };
  }
  const HELP = T('flow rtm (RTM·인퓨전 수지 채움, 크롬 안 Rust 솔버 MOD-020): example plate|disk|infusion|cure|bag|thick|postfill · new [empty] · mesh rect l= w= nx= ny= | disk r= n= | cyl r= l= ang= nx= ny= | annulus r0= r= nr= · from fem | from inp <파일> · thick <mm> · vf <섬유 체적률> · perm k1=<m²> k2= ang=<°> dir=x|y|z (또는 ka1= kb1= ka2= kb2= 카드 꼴 mm²) · region x|y|z <아래> <위> h= vf= k1= k2= · resin mu=<Pa·s> · cure card=RES-OLIN-AIRSTONE-780E|RES-HEXION-EPIKOTE-50475|RES-GURIT-PRIME130-FAST | cure default | cure A2= E2= M= N= AMU=<MPa·s> EMU= AGEL= VA= VB= (경화에 따른 점도, resin mu 대신) · temp mold=<℃> | temp file=<swtherm field.csv> | tpoint x y z T · alpha0 <넣는 수지 경화도> · bag p=1 [card=COMPACT-GLASS-NCF-444-WET|DRY | vf0= p0= bb=] (진공백 인퓨전: 두께가 수지 압력 따라) · postfill [inlet=closed|open] [tmax=<s>] (진공백 인퓨전 채운 뒤 블리딩: 두께·Vf 가 다 눌린 값으로, 평형 시간·빠진 수지) · solid layers=8 [mlayers=2] (두꺼운 3D: 두께 방향 층, 분배 매체–바닥 앞뒤 차이) · perm … k3=<m²> | k3r=<K3/K2> (두께 방향, 기본 K2/10) · inlet|vent … side=all|top|bottom (3D) · medium h=<mm> k=<m²> phi= [x <아래> <위>] (분배 매체) · inlet line x= p=<bar 절대> | inlet x= y= r=<mm> p= | inlet … q=<cm³/s> · vent line x= p=1 | vent x= y= p=0.05(진공) · pmax <bar> · probe x= y= · steps <n> · tmax <s> · remove <낱말…> · text · solve · judge · get node=<번호> | at=x,y,z · list [n=] · hist [last=] · write [name=] · read <파일>. 압력은 bar 절대(대기 1). 격자·주입구·배출구만 넣어도 기본값으로 풀림',
    'flow rtm (RTM / infusion resin filling, in-browser Rust solver MOD-020): example plate|disk|infusion|cure|bag|thick|postfill · new [empty] · mesh rect|disk|cyl|annulus … · from fem | from inp <file> · thick <mm> · vf <fibre fraction> · perm k1=<m2> k2= ang=<deg> dir=x|y|z (or ka1= kb1= ka2= kb2= card form mm2) · region x|y|z <lo> <hi> h= vf= k1= k2= · postfill [inlet=closed|open] [tmax=<s>] (bleeding after fill with a bag) · solid layers=8 [mlayers=2] (thick 3D, medium/bottom lead-lag) · perm … k3=<m2> | k3r= · inlet|vent … side=all|top|bottom · resin mu=<Pa.s> · inlet line x= p=<bar abs> | inlet x= y= r=<mm> p= | inlet … q=<cm3/s> · vent line x= p=1 | vent x= y= p=0.05 (vacuum) · pmax <bar> · probe x= y= · steps <n> · tmax <s> · remove <words…> · text · solve · judge · get node=<id> | at=x,y,z · list [n=] · hist [last=] · write [name=] · read <file>. Pressures in bar absolute. Mesh + inlet + vent alone runs with defaults');
  const LIMITS = T('한계: 온도는 채우는 동안 일정(금형 온도 또는 열 해석 표, 경화 발열이 채움 중 온도를 바꾸는 것은 안 셈), 진공백 압축 이력(누를 때·뗄 때) 없음, 블리딩(postfill)은 쉘만·블리딩 동안 경화 진행 안 셈, 분배 매체는 쉘에서 층 합(두께 방향 앞뒤 차는 solid 3D 에서), 3D 는 진공백 두께 변화 없음·걸음 한도로 채움 시간 1 % 안쪽 짧을 수 있음(steps 0 정확), 모세관·미세 기공 없음', 'Limits: temperature fixed during filling (mold or thermal-analysis table; no cure exotherm feedback while filling), no compaction hysteresis, bleeding (postfill) shell only without cure progress, distribution medium as a parallel layer in shells (lead-lag with solid 3D), 3D has no bag thickness change and the step cap may shorten fill time < 1 % (steps 0 exact), no capillary / micro-voids');

  async function cmd(o) {
    const a = o.pos.slice(1), sub = String(a[0] || 'help').toLowerCase(), m = load();
    const raw = () => a.join(' ') + Object.keys(o.kv).map(x => ` ${x}=${o.kv[x]}`).join('');   // aicmd 가 kv 를 떼어 냄 → 다시 붙임
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'plate').toLowerCase(); if (!EX[w]) throw new Error('flow rtm example plate|disk|infusion|cure|bag|thick|postfill'); M = EX[w].slice(); RES = null; save(); return { text: T('예제 모델 — ', 'example model — ') + M.join(' | ') + T('\n다음: flow rtm solve', '\nnext: flow rtm solve') }; }
    if (sub === 'new' || sub === '새') { M = /^(empty|빈)$/i.test(a[1] || '') ? [] : ['rtm part', 'thick 4', 'vf 0.52', 'resin mu=0.1']; RES = null; save(); return { text: T('새 수지 채움 모델 — ', 'new resin filling model — ') + (M.join(' | ') || T('(빈)', '(empty)')) + '\n' + HELP }; }
    if (sub === 'text' || sub === 'show' || sub === '글') { const big = m.length > 60; return { text: (big ? m.filter(l => !/^(node|tri|quad)\s/.test(l)).join('\n') + T(`\n(격자 줄 ${m.filter(l => /^(node|tri|quad)\s/.test(l)).length}개 줄임 — flow rtm write 로 전부)`, `\n(${m.filter(l => /^(node|tri|quad)\s/.test(l)).length} mesh lines hidden — flow rtm write for all)`) : m.join('\n')) || T('(빈 모델)', '(empty)'), lines: m.length }; }
    if (sub === 'remove' || sub === '빼기') { const w = a.slice(1).join(' ').toLowerCase(); if (!w) throw new Error('flow rtm remove <word…> (e.g. remove vent, remove mesh)'); const before = m.length; M = m.filter(l => !l.toLowerCase().startsWith(w)); if (M.length === before) throw new Error(T('그 줄이 없습니다: ', 'no such line: ') + w); RES = null; save(); return { text: T(`뺐습니다 ${before - M.length}줄. 남은 줄 `, `removed ${before - M.length}. lines left `) + M.length }; }
    if (sub === 'from' || sub === '가져오기') { const w = String(a[1] || '').toLowerCase(); let tx = '', src = '';
      if (w === 'fem') { if (!window.SWFem || !SWFem.input) throw new Error(T('FEM 작업대가 없습니다', 'FEM workbench not loaded')); const r = await SWFem.input(); tx = r && (r.text || r); src = 'FEM'; }
      else if (w === 'inp') { if (!a[2]) throw new Error('flow rtm from inp <file.inp>'); tx = await readAny(a[2]); src = a[2]; }
      else throw new Error('flow rtm from fem | from inp <file>');
      const r = inpToShell(String(tx || '')); M = m.filter(l => !/^(mesh|node|tri|quad)\s/.test(l)).concat(r.lines); if (r.thick && !M.some(l => /^thick\s/.test(l))) M.splice(1, 0, 'thick ' + r.thick); RES = null; save();
      return { text: T(`${src} 쉘 격자를 가져왔습니다: 절점 ${r.nodes} · 삼각형 ${r.tris}`, `shell mesh from ${src}: ${r.nodes} nodes · ${r.tris} triangles`) + (r.thick ? T(` · 두께 ${r.thick} mm`, ` · thickness ${r.thick} mm`) : '') + T('. 다음: inlet … p= · vent … → flow rtm solve', '. next: inlet … p= · vent … → flow rtm solve'), nodes: r.nodes, tris: r.tris }; }
    if (sub === 'write' || sub === '쓰기') { const nm = (o.kv.name || ((m.find(l => /^(rtm|infusion)\s/.test(l)) || 'rtm part').split(/\s+/)[1] || 'part')).replace(/[^\w.-]+/g, '_'), out = []; if (!window.SWOut) throw new Error('SWOut');
      const put = async (n2, tx, kind) => { const e = await SWOut.put(n2, tx, { kind, note: 'flow rtm write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      await put(nm + '.rtm', m.join('\n') + '\n', 'model');
      if (RES) { await put(nm + '_summary.txt', RES.P.headLines.join('\n') + '\n', 'result'); await put(nm + '_nodes.tsv', fmtTab(RES.P.nodes, RES.P.nodes.rows) + '\n', 'result'); await put(nm + '_hist.tsv', fmtTab(RES.P.hist, RES.P.hist.rows) + '\n', 'result'); await put(nm + '_judge.txt', RES.P.judge.join('\n') + '\n', 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — result read <이름> 으로 확인, flow rtm read <이름>.rtm 로 다시 모델로', ' — check with result read <name>; reload with flow rtm read <name>.rtm'), files: out.length }; }
    if (sub === 'read' || sub === '읽기') { const nm = a[1]; if (!nm) throw new Error('flow rtm read <file>'); const tx = await readAny(nm); if (/\.inp$/i.test(nm)) return cmd({ pos: ['rtm', 'from', 'inp', nm], kv: {} }); M = tx.split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim()); RES = null; save(); return { text: T(`${nm} 읽음 — ${M.length}줄. flow rtm solve`, `${nm} read — ${M.length} lines. flow rtm solve`) }; }
    if (sub === 'solve' || sub === '풀기') { const t0 = performance.now(), rep = await run((await expand(m)).join('\n')); if (/^ERROR/.test(rep)) throw new Error(rep.replace(/^ERROR:\s*/, ''));
      const P = parse(rep); RES = { rep, P, ms: performance.now() - t0 }; const H = P.head;
      const ok = H.status === 'filled';
      return { text: P.headLines.filter(l => !/^swrtm|^(nodes|steps)=/.test(l)).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + '\n' + P.judge.join('\n') + '\n' + LIMITS + T('\n확인: flow rtm get node=… | at=x,y,z · hist · list · judge · write', '\ncheck: flow rtm get node=… | at=x,y,z · hist · list · judge · write'),
        filled: ok, trust: H.trust, fill_time_s: +H.fill_time_s, filled_frac: +H.filled_frac, dry_spots: +H.dry_spots, p_inlet_max_bar: +H.p_inlet_max_bar, volume_error: +H.volume_error, nodes: +H.nodes,
        cure: H.cure || 'off', gelled: H.gelled ? H.gelled !== 'no' : false, gel_time_s: +H.gel_time_s, fill_to_gel: +H.fill_to_gel, alpha_max: +H.alpha_max,
        bag: H.bag !== 'off' && H.bag_bar != null, thick_min_mm: +H.thick_min_mm, thick_max_mm: +H.thick_max_mm, resin_volume_mm3: +H.resin_volume_mm3, medium_elements: +(H.medium_elements || 0),
        solid: H.solid || null, lead_lag_max_s: H.lead_lag_max_s == null ? null : +H.lead_lag_max_s, lead_lag_mean_s: H.lead_lag_mean_s == null ? null : +H.lead_lag_mean_s, top_filled_frac_t_half: H.top_filled_frac_t_half == null ? null : +H.top_filled_frac_t_half, bottom_filled_frac_t_half: H.bottom_filled_frac_t_half == null ? null : +H.bottom_filled_frac_t_half, micro_voids: +(H.micro_voids || 0),
        postfill: H.postfill || null, t_eq_s: H.t_eq_s == null ? null : +H.t_eq_s, bled_mm3: H.bled_mm3 == null ? null : +H.bled_mm3, thick_fill_max_mm: H.thick_fill_max_mm == null ? null : +H.thick_fill_max_mm, thick_end_min_mm: H.thick_end_min_mm == null ? null : +H.thick_end_min_mm, thick_end_max_mm: H.thick_end_max_mm == null ? null : +H.thick_end_max_mm }; }
    const need = () => { if (!RES) throw new Error(T('먼저 flow rtm solve', 'flow rtm solve first')); return RES.P; };
    if (sub === 'list' || sub === '목록') { const P = need(), n = Math.max(1, Math.min(100000, +(o.kv.n || 50) | 0)); return { text: fmtTab(P.nodes, P.nodes.rows.slice(0, n)) + (P.nodes.rows.length > n ? T(`\n… ${P.nodes.rows.length}개 중 ${n} (n= 으로 더, write 로 파일)`, `\n… ${n} of ${P.nodes.rows.length} (n= for more, write for a file)`) : '') }; }
    if (sub === 'hist' || sub === '이력') { const P = need(), n = Math.max(1, +(o.kv.last || 10) | 0), r = P.hist.rows; return { text: T(`이력 ${r.length}줄 중 마지막 ${Math.min(n, r.length)}\n`, `last ${Math.min(n, r.length)} of ${r.length} rows\n`) + fmtTab(P.hist, r.slice(-n)) }; }
    if (sub === 'get' || sub === '값') { const P = need(), t = P.nodes; let row = null;
      const id = o.kv.node != null ? String(o.kv.node) : (/^\d+$/.test(a[1] || '') ? a[1] : null);
      if (id != null) row = t.rows.find(r => r[0] === id);
      else { const at = String(o.kv.at || a[1] || '').split(',').map(Number); if (at.length < 2 || at.some(v => !isFinite(v))) throw new Error('flow rtm get node=<id> | at=x,y[,z]'); const z = at[2] || 0; let bd = Infinity; t.rows.forEach(r => { const d = (+r[1] - at[0]) ** 2 + (+r[2] - at[1]) ** 2 + (+r[3] - z) ** 2; if (d < bd) { bd = d; row = r; } }); }
      if (!row) throw new Error(T('그 절점이 없습니다', 'no such node')); const o2 = {}; t.cols.forEach((c, i) => { o2[c] = isFinite(+row[i]) ? +row[i] : row[i]; });
      return Object.assign({ text: t.cols.map((c, i) => c + '=' + row[i]).join(' · ') }, o2); }
    // 그 밖 = 모델 줄 (입력 글과 같은 낱말): 같은 열쇠 줄이 있으면 바꾸고 없으면 더함
    if (sub === 'judge' || sub === '판정') { const P = need(); return { text: P.judge.join('\n'), trust: P.head.trust }; }
    if (!ITEM.includes(sub)) throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
    const line = raw(), kk = key(line); if (sub === 'mesh') M = m.filter(l => !/^(node|tri|quad)\s/.test(l));
    const L2 = M, at = L2.findIndex(l => key(l) === kk); if (at >= 0) L2[at] = line; else L2.push(line); RES = null; save();
    return { text: (at >= 0 ? T('바꿈: ', 'changed: ') : T('더함: ', 'added: ')) + line + T(` (모두 ${L2.length}줄)`, ` (${L2.length} lines)`) };
  }
  window.SWRtm = { cmd, run, model: () => load(), result: () => RES, inpToShell };
})();
