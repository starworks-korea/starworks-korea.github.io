/* 해석 중간 결과 GIF (대표님 12/18 "중간에 결과 보여줘 하면 자동으로 되게, 자연어 기반으로")
   swform 결과 폴더(results/<케이스>_swform/: frames.bin · frames_topology.txt · glstat.csv)와 덱(solver/lsdyna/<케이스>.k)을 읽어
   부품별 색(블랭크+펀치 · 블랭크+홀더 · 블랭크+다이 · 전체)과 블랭크 응력 GIF 를 만든다.
   그리기·GIF 묶기는 Rust swgif.wasm(소스 /mnt/project-files/fem-wb/swgif, 명령줄 swgif 와 같은 코드). 풀이 중에도 저장된 시점까지 읽힌다.
   글 명령: analysis progress [케이스] [dt:0.001] [t0:] [t1:] [mode:all|punch|holder|die|stress|thin] [front] · 자연어 "중간 결과 보여줘" */
(function () {
  'use strict';
  const VERQ = (() => { try { const s = document.currentScript && document.currentScript.src; const m = s && s.match(/\?v=[\w.]+/); return m ? m[0] : ''; } catch (e) { return ''; } })();
  const KO = () => { try { return (document.documentElement.lang || 'ko').startsWith('ko') && !(window.SWLang && SWLang.lang && SWLang.lang() === 'en'); } catch (e) { return true; } };
  const T = (k, e) => (KO() ? k : e);
  const tell = t => { if (typeof window.say === 'function') window.say(t); else { const m = document.getElementById('msg'); if (m) m.textContent = t; } };
  let W = null;
  async function wasm() { if (!W) { const r = await fetch(new URL('ext/fem/swgif.wasm' + VERQ, location.href).href); W = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; } return W; }

  /* ── 파일 목록: 연결한 저장 폴더(swAsmFiles.files) 또는 고른 폴더 ── */
  let PICKED = null;   // 마지막에 고른 폴더(같은 세션 동안 다시 묻지 않음)
  function pickAll() { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.webkitdirectory = true; i.setAttribute('webkitdirectory', '');
    i.onchange = () => { const o = []; for (const f of i.files || []) { const p = f.webkitRelativePath || f.name; o.push({ path: p, name: f.name, get: async () => f, size: f.size, mtime: f.lastModified }); } res(o); }; i.oncancel = () => res([]); i.click(); }); }
  async function listFiles(pick) {
    if (!pick && window.swAsmFiles && swAsmFiles.dir && swAsmFiles.dir() && swAsmFiles.files) { const L = await swAsmFiles.files(6); if (L.some(f => f.name === 'frames.bin')) return { list: L, where: 'dir' }; }
    if (!pick && PICKED && PICKED.some(f => f.name === 'frames.bin')) return { list: PICKED, where: 'picked' };
    const L = await pickAll(); if (L.length) PICKED = L; return { list: L, where: 'picked' };
  }
  const dirOf = p => p.split('/').slice(0, -1).join('/'), base = p => p.split('/').pop();
  async function findCase(list, want) {
    const fb = list.filter(f => f.name === 'frames.bin');
    if (!fb.length) throw new Error(T('결과 폴더(frames.bin)가 없습니다 — 해석 폴더(<Product>.<해석>/results/…)를 고르십시오', 'no result folder (frames.bin) — pick the analysis folder'));
    let c = fb;
    if (want) { const w = String(want).toLowerCase(); c = fb.filter(f => base(dirOf(f.path)).toLowerCase().startsWith(w)); if (!c.length) throw new Error(T('케이스 결과 없음: ', 'no result for case: ') + want + ' — ' + fb.map(f => base(dirOf(f.path))).join(', ')); }
    // 가장 최근에 바뀐 것(지금 풀고 있는 것)
    for (const f of c) if (f.mtime == null) { try { f.mtime = (await f.get()).lastModified; } catch (e) { f.mtime = 0; } }
    c.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
    const R = dirOf(c[0].path), rname = base(R), cas = rname.replace(/_swform.*$|_lsdyna.*$|_radioss.*$/i, '');
    const A = dirOf(dirOf(R));   // <해석> 폴더 (results 의 위)
    const inR = n => list.find(f => f.path === R + '/' + n);
    // 덱: <해석>/solver/*/<케이스>.k → 없으면 목록 어디든 같은 이름
    const kName = (cas + '.k').toLowerCase();
    const k = list.find(f => f.path.toLowerCase() === (A + '/solver/lsdyna/' + kName).toLowerCase()) || list.find(f => f.path.toLowerCase().startsWith((A + '/solver/').toLowerCase()) && f.name.toLowerCase() === kName) || list.find(f => f.name.toLowerCase() === kName);
    if (!k) throw new Error(T(`덱 ${cas}.k 를 찾지 못했습니다 (${A}/solver/lsdyna/)`, `deck ${cas}.k not found`));
    return { R, rname, cas, A, frames: c[0], topo: inR('frames_topology.txt'), gl: inR('glstat.csv'), k, list };
  }
  async function readText(f) { return f ? await (await f.get()).text() : ''; }
  async function slice(file, a, n) { return new Uint8Array(await file.slice(a, a + n).arrayBuffer()); }

  /* ── 상태 한 줄: glstat.csv 마지막 줄 + 끝 시간 ── */
  function status(glText, kText) {
    const L = glText.trim().split(/\r?\n/); if (L.length < 2) return null;
    const h = L[0].split(','), r = L[L.length - 1].split(',').map(Number), col = re => h.findIndex(x => re.test(x));
    const m = kText.match(/^\*CONTROL_TERMINATION[^\n]*\n(?:\$[^\n]*\n)*\s*([-+0-9.eE]+)/im); const tend = m ? +m[1] : 0;
    const ke = r[col(/^ke|kinetic/i)], ie = r[col(/^ie|internal/i)], hg = r[col(/^hg|hourglass/i)];
    return { t: r[0], tend, pct: tend ? r[0] / tend * 100 : 0, keie: ie ? ke / ie : NaN, hgie: ie ? hg / ie : NaN };
  }

  /* ── GIF 하나 만들기 ── */
  const TITLE = { punch: ['블랭크 + 펀치', 'Blank + Punch'], holder: ['블랭크 + 홀더', 'Blank + Holder'], die: ['블랭크 + 다이', 'Blank + Die'], all: ['전체', 'All parts'], stress: ['블랭크 응력 (von Mises)', 'Blank stress (von Mises)'], thin: ['블랭크 두께 감소', 'Blank thinning'], eps: ['블랭크 소성 변형률', 'Blank plastic strain'] };
  async function makeGif(C, D, mode, picks, opt, onp) {
    const w = W, en = new TextEncoder();
    const put = u8 => { const p = w.sg_alloc(u8.length); new Uint8Array(w.memory.buffer, p, u8.length).set(u8); return [p, u8.length]; };
    const [pk, nk] = put(en.encode(D.kText)), [pi, ni] = put(en.encode(D.inc)), [pt, nt] = put(en.encode(D.topo)), [pg, ng] = put(en.encode(D.gl)), [pm, nm] = put(en.encode(mode));
    const rc = w.sg_init(pk, nk, pi, ni, pt, nt, pg, ng, D.nn, D.ne, D.nv, pm, nm, opt.w, opt.h, opt.front ? 1 : 0);
    [[pk, nk], [pi, ni], [pt, nt], [pg, ng], [pm, nm]].forEach(([p, n]) => w.sg_free(p, n));
    if (rc) throw new Error(new TextDecoder().decode(new Uint8Array(w.memory.buffer, w.sg_err_ptr(), w.sg_err_len())));
    const file = await C.frames.get(), load = async i => { const u = await slice(file, 8 + i * D.fsz, D.fsz); new Uint8Array(w.memory.buffer, w.sg_frame_buf(), D.fsz).set(u); };
    const tEnd = D.times[picks[picks.length - 1]], step = Math.max(1, Math.floor(picks.length / 30));
    for (let j = 0; j < picks.length; j++) if (j % step === 0 || j === picks.length - 1) { await load(picks[j]); w.sg_scan(tEnd); }
    if (opt.smax) w.sg_set_vmax(opt.smax);
    const cv = document.createElement('canvas'); cv.width = opt.w; cv.height = opt.h; const g = cv.getContext('2d', { willReadFrequently: true });
    const title = (KO() ? TITLE[mode][0] : TITLE[mode][1]) + '  ·  ' + C.cas;
    w.sg_gif_begin(Math.round(100 / (opt.fps || 12)));
    for (let j = 0; j < picks.length; j++) {
      await load(picks[j]); const p = w.sg_render(), n = opt.w * opt.h, rgb = new Uint8Array(w.memory.buffer, p, n * 3);
      const im = g.createImageData(opt.w, opt.h); for (let i = 0; i < n; i++) { im.data[4 * i] = rgb[3 * i]; im.data[4 * i + 1] = rgb[3 * i + 1]; im.data[4 * i + 2] = rgb[3 * i + 2]; im.data[4 * i + 3] = 255; }
      g.putImageData(im, 0, 0); g.fillStyle = '#141414'; g.font = 'bold 26px "Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif'; g.fillText(title, 16, 36);
      const d = g.getImageData(0, 0, opt.w, 50).data;   // 제목 띠만 다시 씀
      for (let i = 0; i < opt.w * 50; i++) { rgb[3 * i] = d[4 * i]; rgb[3 * i + 1] = d[4 * i + 1]; rgb[3 * i + 2] = d[4 * i + 2]; }
      w.sg_gif_add(); if (onp) onp(j + 1, picks.length);
      if (j % 4 === 3) await new Promise(r => setTimeout(r, 0));   // 화면이 멈추지 않게
    }
    const len = w.sg_gif_end(); return { bytes: new Uint8Array(w.memory.buffer, w.sg_out(), len).slice(), vmax: w.sg_vmax() };
  }

  /* ── 결과 창 ── */
  function showPanel(head, items) {
    let P = document.getElementById('swgifpanel'); if (P) P.remove();
    P = document.createElement('div'); P.id = 'swgifpanel'; P.className = 'sw-selectable';
    P.style.cssText = 'position:fixed;left:50%;top:56px;transform:translateX(-50%);z-index:9999;background:#fff;border:1px solid #889;border-radius:8px;box-shadow:0 6px 24px rgba(0,0,0,.25);padding:10px 12px;width:min(96vw,1240px);box-sizing:border-box;max-height:86vh;overflow:auto;font:13px sans-serif;color:#222';
    const top = document.createElement('div'); top.style.cssText = 'display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:8px';
    const h = document.createElement('div'); h.style.whiteSpace = 'pre-wrap'; h.textContent = head; const x = document.createElement('button'); x.textContent = '✕'; x.onclick = () => P.remove(); top.append(h, x); P.append(top);
    const grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:8px';
    for (const it of items) { const c = document.createElement('figure'); c.style.margin = '0'; const im = document.createElement('img'); im.src = it.url; im.style.cssText = 'width:100%;border:1px solid #ddd;border-radius:4px';
      const cap = document.createElement('figcaption'); cap.style.cssText = 'display:flex;justify-content:space-between;font-size:12px;margin-top:2px'; const a = document.createElement('a'); a.href = it.url; a.download = it.name; a.textContent = T('내려받기', 'download');
      const s = document.createElement('span'); s.textContent = it.name; cap.append(s, a); c.append(im, cap); grid.append(c); }
    P.append(grid); document.body.append(P); return P;
  }

  /* ── 본체: analysis progress ── */
  async function progress(q) {
    q = q || {}; await wasm();
    const { list, where } = await listFiles(!!q.pick);
    if (!list.length) throw new Error(T('고른 폴더 없음', 'no folder'));
    const C = await findCase(list, q.case);
    const kText = await readText(C.k), incNames = [...kText.matchAll(/^\*INCLUDE[^\n]*\n(?:\$[^\n]*\n)*\s*(\S+)/gim)].map(m => base(m[1].replace(/\\/g, '/')).toLowerCase());
    const incs = []; for (const n of incNames) { const f = list.find(x => x.path.toLowerCase() === (dirOf(C.k.path) + '/' + n).toLowerCase()) || list.find(x => x.name.toLowerCase() === n); if (f) incs.push(f.name + '\0' + (await readText(f)) + '\0'); }
    const file = await C.frames.get(), hd = new Uint32Array((await slice(file, 0, 8)).buffer), nn = hd[0], ne = hd[1];
    const fs5 = 8 + 12 * nn + 20 * ne, nv = (file.size - 8) % fs5 === 0 ? 5 : 4, fsz = 8 + 12 * nn + 4 * nv * ne, nfr = Math.floor((file.size - 8) / fsz);
    if (!nfr) throw new Error(T('아직 저장된 시점이 없습니다', 'no frame saved yet'));
    const times = new Float64Array(nfr); for (let i = 0; i < nfr; i += 64) { const ps = []; for (let j = i; j < Math.min(nfr, i + 64); j++) ps.push(slice(file, 8 + j * fsz, 8).then(u => { times[j] = new DataView(u.buffer).getFloat64(0, true); })); await Promise.all(ps); }
    const D = { kText, inc: incs.join(''), topo: await readText(C.topo), gl: await readText(C.gl), nn, ne, nv, fsz, times };
    if (!D.topo) throw new Error('frames_topology.txt');
    const st = status(D.gl, kText) || { t: times[nfr - 1], tend: 0, pct: 0 };
    const tLast = times[nfr - 1], t0 = q.t0 != null ? +q.t0 : 0, t1 = Math.min(q.t1 != null ? +q.t1 : tLast, tLast);
    const maxN = +q.max || 120; let dt = q.dt ? +q.dt : Math.max(0.001, Math.ceil((t1 - t0) / maxN * 1000) / 1000);
    const picks = []; for (let t = t0; t <= t1 + 1e-9; t += dt) { let b = 0, bd = 1e9; for (let i = 0; i < nfr; i++) { const d = Math.abs(times[i] - t); if (d < bd) { bd = d; b = i; } } if (picks[picks.length - 1] !== b) picks.push(b); }
    const modes = q.mode ? String(q.mode).split(/[,+]/) : ['punch', 'holder', 'die', 'all', nv === 5 ? 'stress' : 'thin'];
    const opt = { w: +q.w || 960, h: +q.h || 600, fps: +q.fps || 12, front: !!q.front, smax: +q.smax || 0 };
    const sub = `report/gif_${C.cas}_t${tLast.toFixed(3)}s`, out = [];
    for (let m = 0; m < modes.length; m++) {
      const mode = modes[m]; if (!TITLE[mode]) throw new Error('mode: all|punch|holder|die|stress|thin|eps');
      const r = await makeGif(C, D, mode, picks, opt, (j, n) => tell(T(`중간 결과 GIF ${m + 1}/${modes.length} (${TITLE[mode][0]}) ${j}/${n} 장`, `GIF ${m + 1}/${modes.length} (${mode}) ${j}/${n}`)));
      const name = `${C.cas}_${KO() ? TITLE[mode][0].replace(/[ ()]+/g, '').replace(/\+/g, '_') : mode}.gif`;
      out.push({ mode, name, bytes: r.bytes, vmax: r.vmax, url: URL.createObjectURL(new Blob([r.bytes], { type: 'image/gif' })) });
    }
    let saved = '';
    if (where === 'dir' && window.swAsmFiles && swAsmFiles.writePath && q.save !== false) { try { for (const o of out) await swAsmFiles.writePath(`${C.A}/${sub}/${o.name}`, o.bytes); saved = `${C.A}/${sub}/`; } catch (e) { saved = ''; } }
    const head = T(`${C.cas} 중간 결과 — t ${st.t.toFixed(3)} s` + (st.tend ? ` / ${st.tend} s (${st.pct.toFixed(0)} %)` : '') + (isFinite(st.keie) ? ` · 운동/내부 ${(st.keie * 100).toFixed(1)} % · 아워글래스/내부 ${(st.hgie * 100).toFixed(1)} %` : '') + `\nGIF ${out.length}개 · ${picks.length}장 (${t0.toFixed(3)}~${t1.toFixed(3)} s, ${dt} s 마다)` + (saved ? `\n저장: ${saved}` : `\n(저장 폴더를 연결하면 ${C.A}/${sub}/ 에 저장됩니다 — 지금은 내려받기)`),
      `${C.cas} progress — t ${st.t.toFixed(3)} s` + (st.tend ? ` / ${st.tend} s (${st.pct.toFixed(0)} %)` : '') + `\n${out.length} GIFs · ${picks.length} frames` + (saved ? `\nsaved: ${saved}` : ''));
    showPanel(head, out); tell(head.split('\n')[0]);
    return { text: head + '\n' + out.map(o => o.name + (o.mode === 'stress' ? ` (최대 ${o.vmax.toFixed(0)} MPa)` : '')).join('\n'), case: C.cas, t: st.t, pct: st.pct, files: out.map(o => o.name), saved };
  }
  window.SWResultGif = { progress, status: async q => { const { list } = await listFiles(false); const C = await findCase(list, q && q.case); return status(await readText(C.gl), await readText(C.k)); } };
})();
