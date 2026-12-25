#!/usr/bin/env node
// 스타캐드 크래프트 CAM 터미널판. 화면과 같은 계산부(camcore)와 같은 작업 초깃값(core/job.js)을 쓴다.
// 결과는 모두 JSON 으로 낸다. 끝난 값: 0 합격, 2 과삭·충돌·계산 실패, 1 잘못 부름
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const here = import.meta.dirname, at = (...c) => c.map((f) => join(here, f)).find(existsSync) || (() => { throw new Error('빠진 파일: ' + c[0]); })();
const script = (f, ret) => new Function(readFileSync(f, 'utf8') + `\n;return ${ret};`)();
await import(pathToFileURL(at('job.js', '../core/job.js'))); await import(pathToFileURL(at('calc.js', '../core/calc.js')));
const J = globalThis.CamJob;

/** 계산부 하나를 띄운다 */
export function engine() {
  const wb = script(at('camcore.js'), 'wasm_bindgen'); wb.initSync({ module: readFileSync(at('camcore_bg.wasm')) });
  const cam = new wb.Cam(); let ofc;
  const getOFC = () => (ofc ||= script(at('ofc.js'), 'OFC'));
  const call = async (fn, ...a) => { let r; try { r = fn === 'compute' ? globalThis.CamCalc.compute(cam, getOFC, ...a) : cam[fn](...a); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); } return typeof r === 'string' ? JSON.parse(r) : r; };
  return { cam, call };
}
const round = (v) => Math.round(v * 1000) / 1000;
/** 도면의 이어진 선을 c1, c2 … 로 이름 붙인다. 같은 도면이면 늘 같은 이름 */
async function chains(E, D) {
  const seen = new Set(), out = [];
  for (let i = 0; i < D.ents.length; i++) {
    const e = D.ents[i]; if (seen.has(e.h) || e.k === '글자' || e.k === '점' || !D.layers.find((l) => l[0] === e.l)?.[2]) continue;
    let c; try { c = await E.call('chain', i); } catch { continue; }
    c.ids.forEach((h) => seen.add(h)); out.push({ name: 'c' + (out.length + 1), ...c, layer: e.l });
  }
  return out;
}
const holes = (D) => { const m = new Map(); for (const e of D.ents) if (e.d) m.set(e.d, [...(m.get(e.d) || []), e.cx]); return [...m].sort((a, b) => a[0] - b[0]).map(([dia, points]) => ({ dia, points })); };

/** 작업 글(JSON)을 읽어 화면의 작업(P)과 같은 것을 만든다 */
async function build(E, job, dir) {
  const read = (f) => readFileSync(resolve(dir, f)), un = (s) => Uint8Array.from(Buffer.from(s, 'base64'));
  let D = null, model = null;
  if (job.app === 'starcad-cam') { // 화면에서 저장한 작업(.swcam)
    const P = J.tidy({ ...J.fresh(), ...job.project });
    if (job.drawing) D = await E.call('open', job.drawing.name, un(job.drawing.data));
    if (job.model) { model = await E.call('open', job.model.name, un(job.model.data)); for (const [x, y] of job.model.turn || []) model = await E.call('place', x, y); }
    if (P.surfs?.length) model = await E.call('setSurfs', JSON.stringify(P.surfs));
    return { P, D, model, job };
  }
  const P = J.fresh(job.machine || 'fanuc'); if (!J.MACH[job.machine || 'fanuc']) throw new Error('장비는 fanuc 또는 richauto 입니다.');
  P.material = job.material || J.MACH[P.machine.post].mat; if (!J.MATS[P.material]) throw new Error('모르는 소재: ' + P.material + ' (' + Object.keys(J.MATS).join(' ') + ')');
  if (job.drawing) { D = await E.call('open', basename(job.drawing), read(job.drawing)); if (!D.ents.length) throw new Error('도면에 읽을 수 있는 선이 없습니다.'); }
  if (job.model) model = await E.call('open', basename(job.model), read(job.model));
  if (!D && !model) throw new Error('drawing 이나 model 을 적어 주십시오.');
  P.name = job.name || basename(job.drawing || job.model).replace(/\.[^.]+$/, ''); P.prog = job.prog || 1;
  if (job.thick) P.thick = job.thick; else if (model) P.thick = Math.max(1, Math.ceil(-model.bbox[2]));
  for (const t of job.tools || []) { const i = P.tools.findIndex((x) => x.no === t.no); const v = { name: '', r: 0, angle: t.kind === 'drill' ? 118 : t.kind === 'dove' ? 60 : 90, neck: 0, stick: 0, hold: 0, z: 2, fl: 25, pitch: 1, ...(i < 0 ? {} : P.tools[i]), ...t }; if (i < 0) P.tools.push(v); else P.tools[i] = v; }
  const cs = D ? await chains(E, D) : [], by = new Map(cs.map((c) => [c.name, c]));
  const pick = async (v) => { const out = []; for (const x of v) { if (Array.isArray(x)) out.push(...await E.call('group', JSON.stringify(x))); else { const c = by.get(x.replace(/^-/, '')); if (!c) throw new Error('도면에 없는 선: ' + x); out.push({ ...c, rev: x[0] === '-' }); } } return out; };
  const first = (job.ops || []).find((o) => o.kind === 'contour' && o.chains);
  if (job.stock) { P.stock = job.stock; P.auto = false; J.setOrg(P, job.org || '00'); }
  else { if (job.org) P.org = job.org; const c = first && await pick(first.chains); J.fitStock(P, c?.every((x) => x.closed) ? J.join(c) : D ? D.bbox : [model.bbox[0], model.bbox[1], model.bbox[3], model.bbox[4]]); }
  if (job.origin) { P.org = 'xy'; P.origin = job.origin; }
  for (const { chains: ch, points, dia, thread, on, kind, ...over } of job.ops || []) {
    if (over.depth === 'through') over.depth = P.machine.post === 'richauto' ? -P.thick - .2 : -P.thick;
    let v = [null];
    if (J.isHole(kind)) {
      const p = points || holes(D).filter((h) => dia === undefined || Math.abs(h.dia - dia) < .005).flatMap((h) => h.points); if (!p.length) throw new Error(`${kind}: 구멍이 없습니다.`);
      v = kind === 'drill' ? [{ points: p, dia: dia || D.ents.find((e) => e.d && p.some((q) => Math.hypot(q[0] - e.cx[0], q[1] - e.cx[1]) < 1e-4))?.d || 5, chains: [] }] : J.byDia(D.ents, p); if (!v.length) throw new Error(`${kind}: 지름을 알 수 있는 원이 아닙니다.`);
      if (kind === 'thread' && !thread && v.some((s) => !s.thread)) throw new Error('thread: 나사를 알 수 없습니다. "thread":[지름,피치] 를 적어 주십시오.');
    } else if (ch) v = [{ chains: await pick(ch) }]; else if (J.NEEDS.includes(kind)) throw new Error(`${kind}: chains 를 적어 주십시오.`);
    if (thread) v = v.map((s) => ({ ...s, thread })); // [지름, 피치]
    if (kind === 'pocket' && over.rest === true) { delete over.rest; Object.assign(over, { ...J.restOf(P, v[0]), ...over }); } // 앞 포켓에서 지름과 깊이를 받는다
    for (const s of v) P.ops.push(await J.draft(E.call, P, kind, s, over, model?.bbox[2]));
  }
  if (job.fixtures === 'vise') P.fixtures = J.vise(P); else P.fixtures = (job.fixtures || []).map((f, i) => ({ name: 'F' + (i + 1), on: true, ...f }));
  if (job.nest) { const { chains: ch, ...q } = job.nest; for (const o of P.ops) await E.call('compute', JSON.stringify(P), o.id); const r = await J.nest(E.call, P, { chains: await pick(ch) }, q); job.nested = { placed: r.copies.length, asked: q.qty || 1, used: round(r.used), gap: r.gap, copies: r.copies }; }
  return { P, D, model, job };
}
/** 계산 → NC → 검사 */
export async function run(E, P) {
  const res = {}, errors = [];
  for (const o of P.ops) if (o.on) try { res[o.id] = await E.call('compute', JSON.stringify(P), o.id); } catch (e) { res[o.id] = { err: e.message }; errors.push(`${o.id}. ${J.KN[o.kind]}: ${e.message}`); }
  const q = J.ready(P, res); if (!q) return { ok: false, errors: errors.length ? errors : ['작업이 없습니다.'], files: [], ops: [] };
  const nc = await E.call('post', JSON.stringify(q)), ck = await E.call('check', JSON.stringify(q));
  return { ok: ck.ok && !errors.length, errors, warnings: nc.warn, files: nc.files, minutes: round(nc.time / 60), gouge_mm: ck.check.gouge, gouge_at: ck.check.gouge_at, left_mm2: round(ck.check.left_area), crashes: ck.crash,
    ops: P.ops.filter((o) => o.on).map((o) => ({ id: o.id, kind: o.kind, name: J.KN[o.kind], tool: o.tool, depth: o.depth, error: res[o.id].err, warnings: res[o.id].warn, minutes: round((nc.ops.find((x) => x[0] === o.id)?.[1] || 0) / 60) })) };
}
/** 도면과 경로를 위에서 본 그림 */
function svg(E, P) {
  const l = E.cam.drawLines(), g = E.cam.pathLines(), f = E.cam.pathInfo(), [x0, y0, x1, y1] = P.stock, m = 5, C = ['#e4572e', '#2e86de', '#28a745', '#b0129b', '#e6a100', '#008b8b', '#7048e8', '#a0522d'], seg = {};
  for (let i = 0; i < f.length / 6; i++) { if (g[i * 6 + 2] > 100 || g[i * 6 + 5] > 100) continue; const k = f[i * 6] ? 'r' : f[i * 6 + 1]; (seg[k] ||= []).push(`M${round(g[i * 6])} ${round(g[i * 6 + 1])}L${round(g[i * 6 + 3])} ${round(g[i * 6 + 4])}`); }
  let d = ''; for (let i = 0; i < l.length; i += 4) d += `M${round(l[i])} ${round(l[i + 1])}L${round(l[i + 2])} ${round(l[i + 3])}`;
  const w = Math.max(x1 - x0, y1 - y0) / 700, p = (s, c, k) => `<path d="${s}" fill="none" stroke="${c}" stroke-width="${round(w * k)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 - m} ${-y1 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}" width="1000"><rect x="${x0 - m}" y="${-y1 - m}" width="100%" height="100%" fill="#fff"/><g transform="scale(1 -1)"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#f1f3f4" stroke="#999" stroke-width="${round(w)}"/>${p((seg.r || []).join(''), '#c9b400', .5)}${Object.entries(seg).filter(([k]) => k !== 'r').map(([k, v]) => p(v.join(''), C[(k - 1) % C.length], .9)).join('')}${p(d, '#000', 1.5)}</g></svg>`;
}
const HELP = `스타캐드 크래프트 CAM 터미널판
  starcam info <도면·모델>          선 묶음(c1, c2 …), 원, 크기를 보여 줍니다
  starcam run <작업.json|.swcam> [-o 폴더]   경로 계산, NC 저장, 과삭·충돌 검사, 그림(SVG) 저장
  starcam check <작업.json|.swcam>  저장하지 않고 검사만 합니다
  starcam kinds                     가공 종류, 장비, 소재, 기본 공구표
작업.json 예:
  {"drawing":"plate.dxf","machine":"fanuc","material":"al6061","thick":15,
   "ops":[{"kind":"face"},{"kind":"pocket","chains":["c2","c3"],"depth":-8},{"kind":"drill","dia":5},{"kind":"contour","chains":["c1"],"depth":"through"}]}
  Z0 은 소재 윗면, 깊이는 음수(mm)입니다. 적지 않은 값은 화면과 같은 초깃값을 씁니다.`;

async function main([cmd, file, ...rest]) {
  const out = (v) => process.stdout.write(JSON.stringify(v, null, 1) + '\n');
  if (cmd === 'kinds') return out({ kinds: J.KN, machines: Object.fromEntries(Object.entries(J.MACH).map(([k, m]) => [k, { name: m.label, tools: m.tools() }])), materials: J.MATS });
  if (!['info', 'run', 'check'].includes(cmd) || !file) { process.stdout.write(HELP + '\n'); if (cmd && cmd !== 'help') process.exitCode = 1; return; }
  const E = engine();
  if (cmd === 'info') {
    const r = await E.call('open', basename(file), readFileSync(file)); if (r.type === 'model') return out(r);
    return out({ type: 'drawing', bbox: r.bbox, unit_was_metre: r.metre, skipped: r.skipped, layers: r.layers.map((l) => ({ name: l[0], on: l[2] })), chains: (await chains(E, r)).map((c) => ({ name: c.name, closed: c.closed, layer: c.layer, bbox: c.bbox.map(round), count: c.ids.length })), circles: holes(r) });
  }
  const job = JSON.parse(readFileSync(file, 'utf8')), { P } = await build(E, job, dirname(resolve(file))), r = await run(E, P);
  if (cmd === 'run' && r.files.length) {
    const i = rest.indexOf('-o'), dir = resolve(i < 0 ? '.' : rest[i + 1]); mkdirSync(dir, { recursive: true });
    const put = (n, t) => { writeFileSync(join(dir, n), t); return join(dir, n); };
    r.saved = r.files.map((f) => put(f.name, f.text)); r.picture = put(P.name + '.svg', svg(E, P));
    // 화면에서 이어서 열 수 있는 작업 파일
    if (job.app !== 'starcad-cam') { const b = (f) => ({ name: basename(f), data: readFileSync(resolve(dirname(resolve(file)), f)).toString('base64') }); r.job = put(P.name + '.swcam', JSON.stringify({ app: 'starcad-cam', v: 1, project: P, ...(job.drawing ? { drawing: b(job.drawing) } : {}), ...(job.model ? { model: { ...b(job.model), turn: [] } } : {}) })); }
  }
  if (job.nested) r.nest = job.nested;
  r.files = r.files.map((f) => ({ name: f.name, lines: f.text.split('\n').length })); out(r); if (!r.ok) process.exitCode = 2;
}
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main(process.argv.slice(2)).catch((e) => { process.stdout.write(JSON.stringify({ ok: false, errors: [e.message] }) + '\n'); process.exitCode = 1; });
export { build, chains };
