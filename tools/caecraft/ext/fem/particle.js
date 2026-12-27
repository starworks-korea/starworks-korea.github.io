/* 입자 모델(SPH·DEM) 글 명령 — particle …  (12/25, 대표님 "SPH·입자 모델 풀려면 모델링 강화", flowrtm.js 를 틀로)
   솔버 = starworks-cae-library MOD-022 swpart (Rust) 의 wasm(swpart.wasm, sp_alloc·sp_run·sp_out_ptr·sp_out_len·sp_free). 크롬 안에서 바로 풂.
   입자 만드는 길 셋: ① 닫힌 솔리드(지금 파트·STL·상자·구·원통) 안 바둑판·이완 채움(SPH) ② 격자 요소(.inp/.k) → 입자 ③ 크기 분포 RSA(DEM 분말).
   + 구 입자 DEM(옛 배터리 전극 압착 포트란 이식: Hertz·Mindlin·Tsuji·Thornton–Ning) 등속 압축·단계 압착·그릇 퇴적.
   모델 = 솔버 입력 글(.part 줄) 그 자체. 명령은 줄을 더하거나 바꿈 → write 로 파일, read 로 다시 읽기(12/25 "파일로 뱉고 다시 읽어 확인").
   화면 창 없음(글 전용). 규칙(46번): eval·동적 import 없음. */
(function () {
  'use strict';
  const KO = () => !!(window.SWLang && SWLang.ko), T = (ko, en) => (KO() ? ko : en);
  const BASE = (() => { try { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/[^/]*$/, '') : 'ext/fem/'; } catch (e) { return 'ext/fem/'; } })();
  const LS = 'swcad.particle';
  const EX = {
    sph: ['swpart | sph_box', 'box lo=0,0,0 hi=100,50,40', 'fill relax dx=2 iters=100', 'export k sph pid=1 file=water_sph.k'],
    dem: ['swpart | dem_cyl', 'seed 7', 'cyl r=20 h=60 n=96', 'fill psd d50=9.35 d10=4.96 d90=16.59 dmin=2 dmax=25 phi=0.30', 'export k dem pid=2 rho=4.75 file=powder_des.k', 'export lammps rho=4.75 file=powder.data'],
    sphere: ['swpart | sphere_fcc', 'sphere c=0,0,0 r=10 sub=4', 'fill lattice dx=1 fcc', 'export k sph pid=1 file=sphere_sph.k'],
    electrode: ['swpart | electrode_tn', 'seed 20261114', 'box lo=0,0,0 hi=60,60,330', 'fill psd d50=9.35 d10=4.96 d90=16.59 dmin=2 dmax=25 phi=0.15', 'dem press model=tn e=1.42e8 nu=0.25 rest=0.25 mu=0.3 py=1.21978e6 dt=2e-4 gam=2e-2 muside=0 box=60 z0=330 vel=3 vpress=2 hset=180 p=19.82 nrelax=5000 tag=tn'],
    binder: ['swpart | electrode_binder', 'seed 20261114', 'box lo=0,0,0 hi=60,60,330', 'fill psd d50=9.35 d10=4.96 d90=16.59 dmin=2 dmax=25 phi=0.15', 'dem press model=tn e=1.42e8 nu=0.25 rest=0.25 mu=0.3 py=1.21978e6 dt=2e-4 gam=2e-2 muside=0 box=60 z0=330 vel=3 vpress=2 hset=180 p=19.82 nrelax=5000 bond sb=1.35e5 sigc=3e4 fb=0.24 tag=tnb'],
  };
  let M = null, RES = null; const FILES = {};   // 넣은 파일(@file) — 크기가 커 localStorage 에 두지 않음
  const load = () => { if (M) return M; try { const s = localStorage.getItem(LS); if (s) return (M = JSON.parse(s)); } catch (e) { } return (M = EX.sph.slice()); };
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(M)); } catch (e) { } };
  let W = null;
  async function wasm() { if (W) return W; const r = await fetch(new URL(BASE + 'swpart.wasm', location.href).href); if (!r.ok) throw new Error(T('swpart.wasm 을 받지 못했습니다', 'cannot fetch swpart.wasm')); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; return W; }
  async function run(text) { const X = await wasm(), b = new TextEncoder().encode(text), p = X.sp_alloc(b.length); new Uint8Array(X.memory.buffer, p, b.length).set(b); X.sp_run(p, b.length); X.sp_free(p, b.length); const o = new Uint8Array(X.memory.buffer, X.sp_out_ptr(), X.sp_out_len()); return new TextDecoder().decode(o.slice()); }
  // 결과 묶음 → { head:{키:값}, headLines, files:{이름:글} }
  function parse(rep) { const head = {}, headLines = [], files = {}; let cur = null;
    for (const l of rep.split('\n')) { if (l.startsWith('## file ')) { cur = l.slice(8).trim(); files[cur] = []; continue; } if (cur) { files[cur].push(l); continue; }
      if (l.startsWith('# ')) { headLines.push(l.slice(2)); l.slice(2).split(/\s+(?=\w+=)/).forEach(kv => { const i = kv.indexOf('='); if (i > 0) head[kv.slice(0, i).replace(/^.*\s/, '')] = kv.slice(i + 1); }); } }
    Object.keys(files).forEach(k => { files[k] = files[k].join('\n'); }); return { head, headLines, files }; }
  // 이진 STL → 글 STL (솔버 묶음은 글만 넣음)
  function stlText(u8) { const head = new TextDecoder().decode(u8.slice(0, Math.min(u8.length, 512)));
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = u8.length >= 84 ? dv.getUint32(80, true) : 0;
    if (u8.length === 84 + 50 * n && n > 0) { const f = x => x.toExponential(9); let s = 'solid part\n'; for (let i = 0; i < n; i++) { const o = 84 + 50 * i; s += ' facet normal 0 0 0\n  outer loop\n'; for (let k = 0; k < 3; k++) { const q = o + 12 + 12 * k; s += `   vertex ${f(dv.getFloat32(q, true))} ${f(dv.getFloat32(q + 4, true))} ${f(dv.getFloat32(q + 8, true))}\n`; } s += '  endloop\n endfacet\n'; } return s + 'endsolid part\n'; }
    if (/^\s*solid/i.test(head)) return new TextDecoder().decode(u8); throw new Error(T('STL 이 아닙니다', 'not an STL')); }
  async function readAny(nm) { if (window.SWCode && SWCode.readFile) { try { const r = await SWCode.readFile(nm); if (r) return r.text; } catch (e) { } } if (window.SWOut) { const e = SWOut.find(nm); if (e) return SWOut.text(e.name); } throw new Error(T(`${nm} 을(를) 못 찾았습니다 — 작업 폴더(workdir) 또는 result list`, `${nm} not found — work folder (workdir) or result list`)); }
  const GEO = /^(stl|box|sphere|cyl|cylinder|mesh)$/;
  // 같은 열쇠 줄은 바꿈: 형상(stl·box·sphere·cyl) 하나, mesh 하나, fill 하나, seed 하나, 제목 하나. export 는 형식+파일, dem 은 tag 로
  const key = l => { const t = l.trim().split(/\s+/), w = (t[0] || '').toLowerCase(); if (w === 'swpart' || w === 'title') return 'title'; if (/^(stl|box|sphere|cyl|cylinder)$/.test(w)) return 'geo'; if (w === 'export') return 'export:' + (t[1] || '').toLowerCase() + ':' + ((t.find(x => /^file=/i.test(x)) || '')); if (w === 'dem') return 'dem:' + ((t.find(x => /^tag=/i.test(x)) || 'tag=dem')); return w; };
  const ITEM = ['swpart', 'title', 'seed', 'stl', 'box', 'sphere', 'cyl', 'cylinder', 'mesh', 'fill', 'export', 'dem'];
  const HELP = T('particle (입자 모델 SPH·DEM, 크롬 안 Rust MOD-022 swpart): example sph|dem|sphere|electrode|binder · new · from part (지금 CAD 파트·조립 겉면) | from stl <파일> | from inp <파일.inp|.k> (격자) · box lo=x,y,z hi=x,y,z | sphere c=x,y,z r= | cyl r= h= · fill lattice dx= [fcc] [gap=] [cellvol] | fill relax dx= [iters=] | fill mesh n=3 [dem] | fill psd d50= d10= d90= [dmin= dmax=] phi=0.35 | fill psd classes=5:0.2,8:0.3 | fill psd d= · export k [sph|dem] [pid=] [rho=] [file=] | export lammps|csv|pack|stl [rho=] [file=] · dem const|press|settle … (구 DEM: e= nu= rest= mu= py= dt= gam= model=tn|hertz p=<MPa…> vel= hset= · 바인더 결합 bond sb= sigc= [fb=0.24 st= tauc= sigy=]) · seed <n> · remove <낱말> · text · run · info · get <키> · files · write [name=] · read <파일.part>. 단위는 한 벌로(mm·t·s 또는 μm·μs·pg)',
    'particle (SPH / DEM particle models, in-browser Rust MOD-022 swpart): example sph|dem|sphere|electrode|binder · new · from part (current CAD part/product surface) | from stl <file> | from inp <file.inp|.k> (mesh) · box | sphere | cyl · fill lattice|relax|mesh|psd … · export k [sph|dem]|lammps|csv|pack|stl · dem const|press|settle … · seed · remove · text · run · info · get <key> · files · write [name=] · read <file.part>. Use one consistent unit set');
  const LIMITS = T('한계: SPH 는 입자를 만들어 LS-DYNA 로 내보내기만(SPH 풀이는 아직), DEM 은 구 입자·한 재료, 바인더 결합 값(sb·sigc)은 옛 전극에 맞춘 가정, 무작위 채움(RSA)은 채움률 0.30~0.38 에서 막힘(더 촘촘히는 dem press·settle), 안팎 판정은 닫힌 겉면(STL 구멍 없음)이 필요',
    'Limits: SPH particles are generated and exported only (no SPH solver yet); DEM = spheres, one material, binder bond values (sb, sigc) are fitted to the old electrode case; RSA jams at 0.30–0.38 (densify with dem press / settle); the inside test needs a watertight surface');

  async function cmd(o) {
    const a = o.pos.map(String), sub = String(a[0] || 'help').toLowerCase(), m = load();
    const raw = () => a.join(' ') + Object.keys(o.kv).map(x => ` ${x}=${o.kv[x]}`).join('');
    if (sub === 'help' || sub === '도움') return { text: HELP + '\n' + LIMITS };
    if (sub === 'example' || sub === '예제') { const w = String(a[1] || 'sph').toLowerCase(); if (!EX[w]) throw new Error('particle example sph|dem|sphere|electrode|binder'); M = EX[w].slice(); RES = null; save(); return { text: T('예제 모델 — ', 'example model — ') + M.join(' | ') + T('\n다음: particle run', '\nnext: particle run') }; }
    if (sub === 'new' || sub === '새') { M = ['swpart | part']; RES = null; save(); return { text: T('새 입자 모델. 다음: particle from part (지금 파트 겉면) 또는 box·sphere·cyl → fill … → export … → run\n', 'new particle model. next: particle from part or box/sphere/cyl → fill … → export … → run\n') + HELP }; }
    if (sub === 'text' || sub === 'show' || sub === '글') return { text: m.join('\n') || T('(빈 모델)', '(empty)'), lines: m.length, files: Object.keys(FILES) };
    if (sub === 'remove' || sub === '빼기') { const w = a.slice(1).join(' ').toLowerCase(); if (!w) throw new Error('particle remove <word…> (e.g. remove export, remove dem)'); const before = m.length; M = m.filter(l => !l.toLowerCase().startsWith(w)); if (M.length === before) throw new Error(T('그 줄이 없습니다: ', 'no such line: ') + w); RES = null; save(); return { text: T(`뺐습니다 ${before - M.length}줄. 남은 줄 `, `removed ${before - M.length}. lines left `) + M.length }; }
    if (sub === 'from' || sub === '가져오기') { const w = String(a[1] || '').toLowerCase(); let nm, tx, kind = 'stl';
      if (w === 'part' || w === 'cad' || w === '파트') { if (!window.SWProj || !SWProj.stl) throw new Error('SWProj.stl'); const f = await SWProj.stl(); if (!f) throw new Error(T('지금 문서의 STL 을 얻지 못했습니다 — 파트·조립을 열고 다시', 'no STL from the current document — open a part/product first')); nm = 'part.stl'; tx = stlText(f.u8); }
      else if (w === 'stl') { if (!a[2]) throw new Error('particle from stl <file.stl>'); nm = a[2].split('/').pop(); const t2 = await readAny(a[2]); tx = typeof t2 === 'string' ? t2 : stlText(t2); }
      else if (w === 'inp' || w === 'mesh' || w === 'k') { if (!a[2]) throw new Error('particle from inp <file.inp|file.k>'); nm = a[2].split('/').pop(); tx = await readAny(a[2]); kind = 'mesh'; }
      else throw new Error('particle from part | from stl <file> | from inp <file>');
      FILES[nm] = tx; const line = (kind === 'mesh' ? 'mesh ' : 'stl ') + nm;
      M = kind === 'mesh' ? m.filter(l => !/^mesh\s/i.test(l)) : m.filter(l => key(l) !== 'geo'); const i = Math.max(1, M.findIndex(l => /^(fill|export|dem)\s/i.test(l))); M.splice(M.findIndex(l => /^(fill|export|dem)\s/i.test(l)) < 0 ? M.length : i, 0, line); RES = null; save();
      const ntri = kind === 'stl' ? (tx.match(/facet/g) || []).length / 2 : 0;
      return { text: (kind === 'mesh' ? T(`격자 ${nm} 를 넣었습니다. 다음: particle fill mesh n=3`, `mesh ${nm} added. next: particle fill mesh n=3`) : T(`겉면 ${nm} (삼각형 ${ntri}) 를 그릇·솔리드로 넣었습니다. 다음: particle fill lattice dx=… 또는 fill psd …`, `surface ${nm} (${ntri} triangles) set as the solid. next: particle fill lattice dx=… or fill psd …`)), file: nm, triangles: ntri }; }
    if (sub === 'run' || sub === 'solve' || sub === '풀기' || sub === '만들기') {
      const used = m.filter(l => /^(stl|mesh)\s/i.test(l)).map(l => l.trim().split(/\s+/)[1]); const emb = [];
      for (const n of used) { if (FILES[n] == null) { try { FILES[n] = await readAny(n); } catch (e) { throw new Error(T(`${n} 이 없습니다 — particle from part|stl|inp 로 다시 넣으세요`, `${n} missing — add it again with particle from part|stl|inp`)); } } emb.push('@file ' + n + '\n' + String(FILES[n]).replace(/\n?$/, '\n') + '@end'); }
      const t0 = performance.now(), rep = await run(m.join('\n') + '\n' + emb.join('\n') + '\n'); if (/^ERROR/.test(rep)) throw new Error(rep.replace(/^ERROR:\s*/, '').trim());
      const P = parse(rep); RES = { rep, P, ms: performance.now() - t0 }; const H = P.head;
      const n = +(H.particles || 0), fl = P.headLines.find(l => /^fill=/.test(l)) || '';
      return { text: P.headLines.filter(l => !/^swpart|^file=/.test(l)).join('\n') + T(` · 크롬 안 ${Math.round(RES.ms)} ms`, ` · ${Math.round(RES.ms)} ms in the browser`) + '\n' + T('파일: ', 'files: ') + (Object.keys(P.files).join(', ') || T('(없음 — export 줄을 넣으세요)', '(none — add export lines)')) + '\n' + LIMITS + T('\n확인: particle info · get <키> · files · write', '\ncheck: particle info · get <key> · files · write'),
        particles: n, kind: H.kind, fill: fl, solid_volume: +H.solid_volume || undefined, particle_volume_sum: +(H.particle_volume_sum || H.volume_sum) || undefined, phi_reached: H.phi_reached != null ? +H.phi_reached : undefined, files: Object.keys(P.files) }; }
    const need = () => { if (!RES) throw new Error(T('먼저 particle run', 'particle run first')); return RES.P; };
    if (sub === 'info' || sub === '정보') { const P = need(); return { text: P.headLines.join('\n'), head: P.head }; }
    if (sub === 'get' || sub === '값') { const P = need(), k = a[1] || ''; if (!k || P.head[k] == null) throw new Error(T('particle get <키> — 키: ', 'particle get <key> — keys: ') + Object.keys(P.head).join(' ')); const v = P.head[k]; return { text: k + '=' + v, value: isFinite(+v) ? +v : v }; }
    if (sub === 'files' || sub === '파일') { const P = need(); return { text: Object.keys(P.files).map(k => `${k}  ${P.files[k].length} B  ${P.files[k].split('\n').length} lines`).join('\n') || T('(파일 없음)', '(no files)'), files: Object.keys(P.files) }; }
    if (sub === 'write' || sub === '쓰기') { const nm = (o.kv.name || ((m.find(l => /^(swpart|title)\b/i.test(l)) || 'swpart | part').split('|').pop().trim() || 'part')).replace(/[^\w.-]+/g, '_'), out = []; if (!window.SWOut) throw new Error('SWOut');
      const put = async (n2, tx, kind) => { const e = await SWOut.put(n2, tx, { kind, note: 'particle write' }); out.push(e.name + (e.path ? ' → ' + e.path : '')); };
      await put(nm + '.part', m.join('\n') + '\n', 'model'); for (const f of Object.keys(FILES)) if (m.some(l => l.trim().split(/\s+/)[1] === f)) await put(f, FILES[f], 'model');
      if (RES) { await put(nm + '_summary.txt', RES.P.headLines.join('\n') + '\n', 'result'); for (const f of Object.keys(RES.P.files)) await put(f, RES.P.files[f], 'result'); }
      return { text: T('썼습니다: ', 'written: ') + out.join(', ') + T(' — result read <이름> 으로 확인, particle read <이름>.part 로 다시 모델로', ' — check with result read <name>; reload with particle read <name>.part'), files: out.length }; }
    if (sub === 'read' || sub === '읽기') { const nm = a[1]; if (!nm) throw new Error('particle read <file.part>'); const tx = await readAny(nm); M = String(tx).split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim() && !/^@/.test(l)); RES = null; save(); return { text: T(`${nm} 읽음 — ${M.length}줄. particle run`, `${nm} read — ${M.length} lines. particle run`) }; }
    if (!ITEM.includes(sub)) throw new Error(T('모르는 낱말: ', 'unknown word: ') + sub + '\n' + HELP);
    const line = raw(), kk = key(line), L2 = M;
    let at = L2.findIndex(l => key(l) === kk);
    if (at >= 0) L2[at] = line; else if (GEO.test(sub) || sub === 'seed') { const f = L2.findIndex(l => /^(fill|export|dem)\s/i.test(l)); L2.splice(f < 0 ? L2.length : f, 0, line); } else if (sub === 'fill') { const f = L2.findIndex(l => /^(export|dem)\s/i.test(l)); L2.splice(f < 0 ? L2.length : f, 0, line); } else L2.push(line);
    RES = null; save();
    return { text: (at >= 0 ? T('바꿈: ', 'changed: ') : T('더함: ', 'added: ')) + line + T(` (모두 ${L2.length}줄)`, ` (${L2.length} lines)`) };
  }
  window.SWParticle = { cmd, run, model: () => load(), result: () => RES, files: () => FILES };
  if (window.SW && SW.defCommand) SW.defCommand('particle', '입자모델', 'example sph|dem|sphere|electrode|binder | new | from part|stl <f>|inp <f> | box|sphere|cyl … | fill lattice|relax|mesh|psd … | export k|lammps|csv|pack|stl … | dem const|press|settle … | text | remove <w> | run | info | get <key> | files | write [name=] | read <f.part>',
    ['입자 모델(SPH·DEM) 만들기: 닫힌 솔리드(지금 파트·STL·기본 도형) 안 바둑판·이완 채움, 격자 요소 → 입자, 크기 분포 무작위 채움 → LS-DYNA *ELEMENT_SPH·*ELEMENT_DISCRETE_SPHERE·LAMMPS 로 내보내기 + 구 입자 DEM 압착·퇴적(옛 배터리 전극 포트란과 같은 값). 예: particle new → particle from part → particle fill lattice dx=2 → particle export k sph → particle run → particle write',
      'Particle models (SPH / DEM): lattice/relaxed fill inside a closed solid (current part, STL, primitives), mesh elements → particles, size-distribution random fill → LS-DYNA *ELEMENT_SPH / *ELEMENT_DISCRETE_SPHERE / LAMMPS, plus sphere DEM pressing / settling. e.g. particle new → particle from part → particle fill lattice dx=2 → particle export k sph → particle run → particle write'], o => cmd(o));
})();
