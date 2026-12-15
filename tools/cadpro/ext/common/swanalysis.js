/* SWAnalysis — 해석 저장 공통 약속 (127번 기획서, 대표님 12/16 "해석 모듈은 하나, 해석 타입만 파일 속성").
   - 파일 형식은 하나: <Product 이름>.<해석 이름>.Analysis_SW (JSON 글). 속성 "type" 만 해석마다 다름.
   - Product 를 저장하면(저장 관리 창·Ctrl+S) 함께 저장되고, Product 를 열면 함께 살아남. 새 단추 없음.
   - 결과(.frd·.vtk·csv)는 크므로 파일 안에 넣지 않고 결과 폴더·파일 이름만 적음.
   해석 모듈 쪽 약속 (구조·진동·유동·복합재·전자기장 모두 같음):
     SWAnalysis.add({ id: 'fem', items: product => [{ name: 'FEM.1', type: 'static', model: {...}, results?: {folder, files[], summary{}}, extra?: {...} }],
                      load: (doc, product) => true|false|null(아직 준비 안 됨) })
   type: static · modal · frf · flow · em_static (복합재는 static 안의 extra.composite) */
(function () {
  'use strict';
  const MODS = new Map(), LAST = new Map();   // 저장한 때의 내용 지문 → 바뀌었는지
  const VER = 1, EXT = '.Analysis_SW';
  const clean = s => String(s || '').replace(/[^\w가-힣.-]+/g, '').replace(/\./g, '') || 'Analysis';
  const stemOf = p => String(p || 'Product1').split('/').pop().replace(/\.[^.]+$/, '');
  const fileOf = (stem, name) => stemOf(stem) + '.' + clean(name) + EXT;
  const TYPE_KO = { static: '구조', modal: '진동', frf: '주파수 응답', flow: '유동', em_static: '전자기장' };
  const docOf = (mod, it, prod) => ({ format: 'Analysis_SW', v: VER, type: it.type || 'static', name: it.name, module: mod, product: stemOf(prod), saved: new Date().toISOString(),
    app: 'Star CAD Craft ' + ((document.getElementById('ver') || {}).textContent || ''), model: it.model || {}, extra: it.extra || undefined, results: it.results || undefined });
  const sig = it => { try { return JSON.stringify([it.type, it.model, it.extra]); } catch (e) { return String(Math.random()); } };
  function all(prod) { const out = []; MODS.forEach((m, id) => { let L = []; try { L = m.items(prod) || []; } catch (e) { } L.forEach(it => it && it.name && out.push({ mod: id, it })); }); return out; }
  const ADAPTER = {
    id: 'analysis',
    rows: prod => all(prod).map(({ mod, it }) => ({ key: mod + ':' + it.name, label: `${it.name} · ${TYPE_KO[it.type] || it.type} 해석`, ext: '.' + clean(it.name) + EXT, dirty: LAST.get(mod + ':' + it.name) !== sig(it), sub: it.results && it.results.folder ? ['결과 폴더: ' + it.results.folder] : [] })),
    files: (prod, stem) => all(prod).map(({ mod, it }) => ({ key: mod + ':' + it.name, ext: '.' + clean(it.name) + EXT, file: fileOf(stem || prod, it.name), u8: new TextEncoder().encode(JSON.stringify(docOf(mod, it, stem || prod), null, 1)) })),
    saved: prod => all(prod).forEach(({ mod, it }) => LAST.set(mod + ':' + it.name, sig(it))),
    loadAll: async (L, prod) => { let ok = 0, wait = false;
      for (const f of L) { let d; try { d = JSON.parse(new TextDecoder().decode(f.u8)); } catch (e) { continue; } if (!d || d.format !== 'Analysis_SW') continue;
        const m = MODS.get(d.module) || [...MODS.values()].find(x => (x.types || []).includes(d.type)); if (!m) { wait = true; continue; }
        let r = null; try { r = await m.load(d, prod); } catch (e) { r = false; } if (r === null) wait = true; else if (r) { ok++; LAST.set((d.module || '') + ':' + d.name, null); } }
      if (!ok && wait) return null; setTimeout(() => all(prod).forEach(({ mod, it }) => LAST.set(mod + ':' + it.name, sig(it))), 300); return ok > 0; } };
  let reg = false; const tryReg = () => { if (reg) return true; if (window.swAsmFiles && swAsmFiles.register) { swAsmFiles.register(ADAPTER); reg = true; return true; } return false; };
  if (!tryReg()) { const t = setInterval(() => { if (tryReg()) clearInterval(t); }, 300); setTimeout(() => clearInterval(t), 60000); }
  /* 유동 화면(flow.js)이 스스로 add 하기 전까지 쓰는 임시 연결: SWFlow.model() 을 그대로 저장, 열 때 그 자리에 덮고 rebuild */
  const flowFallback = () => { if (MODS.has('flow') || !window.SWFlow || !SWFlow.model) return;
    MODS.set('flow', { types: ['flow'], fallback: true,
      items: () => { const F = window.SWFlow, M = F.model(); if (!M || !(F.domain() || (M.bcs || []).length || (M.mons || []).length || F.on())) return []; const R = F.res && F.res();
        return [{ name: M.name || 'Flow.1', type: 'flow', model: M, results: R ? { name: R.name, frames: R.n || (R.frames && R.frames.length) || undefined } : undefined }]; },
      load: async d => { const F = window.SWFlow; if (!F || !F.model) return null; const M = F.model(); Object.keys(M).forEach(k => delete M[k]); Object.assign(M, d.model || {}); try { await F.rebuild(); } catch (e) { } return true; } }); };
  setTimeout(flowFallback, 0); addEventListener('load', flowFallback);
  window.SWAnalysis = { add: m => { if (m && m.id) MODS.set(m.id, m); tryReg(); }, list: all, fileOf, ext: EXT, types: TYPE_KO,
    /* 파일 하나만 열 때(드래그·열기): Product 없이 그 해석만 되살림 */
    open: async (name, u8) => ADAPTER.loadAll([{ file: name, u8 }], ''), doc: (mod, it, prod) => docOf(mod, it, prod) };
})();
