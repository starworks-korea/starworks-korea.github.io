'use strict';
// Claude 연결: 같은 PC 의 starcad-mcp 가 보낸 일을 화면의 작업으로 옮긴다. 연결 자체는 홈페이지의 swlink.js 가 맡고,
// 사용자가 켜기 전에는(2D CAD 주소의 ?mcp=1) 아무것도 열지 않는다. 우리 홈페이지나 이 컴퓨터에서 연 것이 아니면 swlink.js 도 부르지 않는다.
(() => {
  const HELP = `CAM guide. Order: cam_info (names of outlines and holes) -> cam_run (job) -> cam_screenshot.
Z0 is the stock top; depths are negative mm, or "through". Leave out what you do not know: the CAM fills in the same defaults as its screen (tool, speeds, step, stock margin 5 mm on the MCT, 10 mm on the router).
job = {"machine":"fanuc"|"richauto","material":"al6061","thick":15,"ops":[
  {"kind":"face"},{"kind":"pocket","chains":["c2","c3"],"depth":-8},{"kind":"drill","dia":5},{"kind":"contour","chains":["c1"],"depth":"through"},{"kind":"chamfer","chains":["c1"]}]}
chains: names from cam_info; "-c1" reverses the direction. A pocket lists its boundary and then its islands. drill/bore/thread use dia (every circle of that diameter) or points [[x,y],...]; thread also takes "thread":[8,1.25].
Pocket corner clean-up: after a pocket, the same chains with a smaller "tool" and "rest":true. rough/finish/waterline need a STEP or STL model (cam_open).
Other fields of an op: tool (number in the tool table), s, f, fp, step, over, finish, leave, side in|out|on|left|right, climb, tabs, tab_w, tab_h, entry ramp|helix|plunge, cycle, peck, safe, retract.
Other fields of the job: name, prog, stock [x0,y0,x1,y1], org ("00" = left front corner, "11" = centre, "draw" = drawing zero), origin [x,y], tools [{no,kind,d,z,fl,...}], fixtures "vise" or [{b:[x0,y0,x1,y1],z}], nest {chains,sheet:[w,h],qty,gap,edge,rot}.
cam_run answers ok:true only when every operation was calculated, there is no warning, gouging is within 0.03 mm and nothing collides. Otherwise change the job (smaller tool, other depth, side or entry) and run again. Never call a failed result ready to cut.
The check re-reads the NC and cuts it virtually; it does not know the real clamps, tool lengths or zero point. The user must confirm those and dry-run first.
After cam_run, read the cutting itself as text with cam_cut instead of screenshots: mode "cut" = per operation the measured axial depth ap, radial engagement ae, chip thickness, force, power, entries (plunge/ramp/helix/arc/line) and exits, plus warnings and the heaviest NC lines; mode "path" = NC lines with position, feed, ap, ae, entry/exit (filters op, line "100-140", kind, at); mode "get" with get "max force" = one value and its NC line. Forces and power are estimates from material constants (Kienzle); say so.`;
  const VIEWS = { top: 'top', front: 'front', right: 'right', iso: 'iso' };
  /** 2D CAD 옆 창이면 지금 그린 것까지 받은 뒤에 일한다 */
  async function ready(need = true) {
    if (CAD) { if (cadMode === 'cad') goMode('split'); const t = await cadSync(); if (t === 'busy') throw new Error('The 2D CAD has a command or a dialog in progress. Finish it first.'); if (t) throw new Error(t); await cadQ; }
    if (need && !D && !model) throw new Error('No drawing is open. Draw one with draft_run, or use draft_open / cam_open.');
  }
  const tools = {
    cam_help: async () => ({ text: HELP + '\n' + JSON.stringify(CamJob.kinds()) }),
    async cam_info() {
      await ready();
      const m = model && { bbox: model.bbox, triangles: model.tris };
      if (!D) return { text: JSON.stringify({ model: m }) };
      const v = await CamJob.chainsOf(call, D);
      return { text: JSON.stringify({ drawing: src.d?.name, bbox: D.bbox, unit_was_metre: D.metre, skipped: D.skipped, layers: D.layers.map((l) => ({ name: l[0], on: D.on[l[0]] })), circles: CamJob.holesOf(D), model: m || undefined }) + '\nchains:\n' + v.map((c) => JSON.stringify(CamJob.chainInfo(c))).join('\n') };
    },
    async cam_run({ job, simulate }) {
      if (!job || typeof job !== 'object' || !Array.isArray(job.ops)) throw new Error('job.ops is needed. See cam_help.');
      if (job.drawing || job.model) throw new Error('job works on the open drawing. Open files with draft_open or cam_open.');
      await ready(); if (sel) endPick(false);
      // 만들다 실패하면 하던 작업으로 돌아간다
      const old = P;
      let next; try { if (old.surfs.length) { P = { ...old, surfs: [] }; await surfs(); } next = await CamJob.fromJob(call, job, { D, model, name: src.d?.name || old.name || 'PART' }); } catch (e) { P = old; if (old.surfs.length) await surfs(); throw e; }
      P = old; mark(); P = next; for (const o of P.ops) bindPts(o); cur = null; tab = 'ops';
      await showModel(); await recalc(); setV(model ? 'iso' : 'top'); ui();
      const errors = P.ops.filter((o) => res[o.id]?.err).map((o) => `${o.id}. ${KN[o.kind]}: ${res[o.id].err}`); if (ncErr) errors.push(ncErr);
      if (!nc) return { ok: false, error: JSON.stringify({ ok: false, errors: errors.length ? errors : ['no operation'] }) };
      await runCheck(); tab = 'nc'; ui();
      const r = CamJob.report(P, res, nc, ck, errors); r.ok = r.ok && !r.warnings.length;
      const files = r.files.map((f) => ({ name: f.name, data_base64: b64(new TextEncoder().encode(f.text.replace(/\n/g, '\r\n'))) }));
      r.files = r.files.map((f) => ({ name: f.name, lines: f.text.split('\n').length, tool: f.tool })); r.stock = P.stock; r.thick = P.thick; r.zero = P.origin; r.machine = MACH[P.machine.post].label; r.material = MATS[P.material]; if (job.nested) r.nest = job.nested;
      if (simulate) await startSim();
      const text = JSON.stringify(r); return r.ok ? { text, files } : { ok: false, text, error: text };
    },
    async cam_cut({ mode = 'cut', get, ...o } = {}) {
      await ready(false); if (!nc?.p) throw new Error('Run cam_run first: there is no NC to analyse.');
      const A = await call('analyze', JSON.stringify(nc.p)), [mm, key] = String(get || '').split(/\s+/);
      return { text: JSON.stringify(CamJob.cutView(A, mode, { ...o, mm, key })) };
    },
    async cam_screenshot({ view: v } = {}) {
      await ready(false); if (v) setV(VIEWS[v] || 'top');
      await new Promise((r) => setTimeout(r, 60)); view.draw();
      const a = $('cv'), w = a.width, h = a.height; if (!w || !h) throw new Error('The CAM window is hidden.');
      const k = Math.min(1, 1400 / Math.max(w, h)), c = el('canvas', { width: Math.round(w * k), height: Math.round(h * k) }), g = c.getContext('2d');
      for (const x of [a, $('ov')]) g.drawImage(x, 0, 0, c.width, c.height);
      return { image: c.toDataURL('image/png'), text: `${P.name}: ${P.ops.length} operation(s), ${ck ? (ck.ok && !nc.warn.length ? 'check passed' : 'check NOT passed') : 'not checked'}` };
    },
    async cam_open({ name, data_base64 }) {
      if (CAD && cadMode === 'cad') goMode('split');
      if (!CAD && dirty && P.ops.length) mark();
      await openFile(name, unb64(data_base64)); return { text: `Opened ${name}. ` + (D ? `${D.ents.length} entities. ` : '') + (model ? `Model box ${JSON.stringify(model.bbox)}` : '') };
    },
    async cam_save({ name }) {
      if (!/\.swcam$/i.test(name)) throw new Error('The file name must end in .swcam. NC files are saved by cam_run with out_dir.');
      await ready(); if (!P.ops.length) throw new Error('There is no operation to save.');
      const data_base64 = b64(new TextEncoder().encode(jobData())); return { file: { data_base64 }, text: `${P.ops.length} operation(s).` };
    },
  };
  if (!/^(https:\/\/starworks-korea\.github\.io|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(location.origin)) return;
  const s = el('script', { src: '/tools/starcad-mcp/swlink.js' });
  s.onload = () => window.SWLink.serve('cam', (t, a) => { if (!Object.hasOwn(tools, t)) throw new Error('unknown tool ' + t); return tools[t](a); });
  document.head.append(s);
})();
