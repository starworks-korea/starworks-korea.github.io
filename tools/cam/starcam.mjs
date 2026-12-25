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
  if (job.drawing) { D = await E.call('open', basename(job.drawing), read(job.drawing)); if (!D.ents.length) throw new Error('도면에 읽을 수 있는 선이 없습니다.'); }
  if (job.model) model = await E.call('open', basename(job.model), read(job.model));
  if (!D && !model) throw new Error('drawing 이나 model 을 적어 주십시오.');
  const P = await J.fromJob(E.call, job, { D, model, name: basename(job.drawing || job.model) });
  return { P, D, model, job };
}
/** 계산 → NC → 검사 */
export async function run(E, P) {
  const res = {}, errors = [];
  for (const o of P.ops) if (o.on) try { res[o.id] = await E.call('compute', JSON.stringify(P), o.id); } catch (e) { res[o.id] = { err: e.message }; errors.push(`${o.id}. ${J.KN[o.kind]}: ${e.message}`); }
  const q = J.ready(P, res); if (!q) return { ok: false, errors: errors.length ? errors : ['작업이 없습니다.'], files: [], ops: [] };
  const nc = await E.call('post', JSON.stringify(q)), ck = await E.call('check', JSON.stringify(q));
  const rep = J.report(P, res, nc, ck, errors); Object.defineProperty(rep, 'q', { value: q }); return rep;
}
/** 도면과 경로를 위에서 본 그림 */
function svg(E, P) {
  const l = E.cam.drawLines(), g = E.cam.pathLines(), f = E.cam.pathInfo(), [x0, y0, x1, y1] = P.stock, m = 5, C = ['#e4572e', '#2e86de', '#28a745', '#b0129b', '#e6a100', '#008b8b', '#7048e8', '#a0522d'], seg = {};
  for (let i = 0; i < f.length / 6; i++) { if (g[i * 6 + 2] > 100 || g[i * 6 + 5] > 100) continue; const k = f[i * 6] ? 'r' : f[i * 6 + 1]; (seg[k] ||= []).push(`M${round(g[i * 6])} ${round(g[i * 6 + 1])}L${round(g[i * 6 + 3])} ${round(g[i * 6 + 4])}`); }
  let d = ''; for (let i = 0; i < l.length; i += 4) d += `M${round(l[i])} ${round(l[i + 1])}L${round(l[i + 2])} ${round(l[i + 3])}`;
  const w = Math.max(x1 - x0, y1 - y0) / 700, p = (s, c, k) => `<path d="${s}" fill="none" stroke="${c}" stroke-width="${round(w * k)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 - m} ${-y1 - m} ${x1 - x0 + 2 * m} ${y1 - y0 + 2 * m}" width="1000"><rect x="${x0 - m}" y="${-y1 - m}" width="100%" height="100%" fill="#fff"/><g transform="scale(1 -1)"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#f1f3f4" stroke="#999" stroke-width="${round(w)}"/>${p((seg.r || []).join(''), '#c9b400', .5)}${Object.entries(seg).filter(([k]) => k !== 'r').map(([k, v]) => p(v.join(''), C[(k - 1) % C.length], .9)).join('')}${p(d, '#000', 1.5)}</g></svg>`;
}
/** 글 명령 인자 "op:2 top:20 line:100-140" → { op:'2', ... } */
const opts = (a) => Object.fromEntries(a.filter((x) => x.includes(':')).map((x) => [x.slice(0, x.indexOf(':')), x.slice(x.indexOf(':') + 1)]));
/** 절삭 분석(cut)·줄 목록(path)·한 값(get). 글 꾸미기는 화면과 같은 core/job.js 의 cutView */
async function analysis(E, r, cmd, rest) {
  const A = await E.call('analyze', JSON.stringify(r.q)), o = opts(rest), [mm, key] = rest.filter((x) => !x.includes(':'));
  const v = J.cutView(A, cmd, { ...o, mm, key });
  if (o.csv) { writeFileSync(o.csv, J.cutCsv(A, o)); v.csv = resolve(o.csv); }
  return v;
}
const HELP = `스타캐드 크래프트 CAM 터미널판
  starcam info <도면·모델>          선 묶음(c1, c2 …), 원, 크기를 보여 줍니다
  starcam run <작업.json|.swcam> [-o 폴더]   경로 계산, NC 저장, 과삭·충돌 검사, 그림(SVG) 저장
  starcam check <작업.json|.swcam>  저장하지 않고 검사만 합니다
  starcam kinds                     가공 종류, 장비, 소재, 기본 공구표
  starcam cut <작업> [op:2] [top:10] [sort:force|ap|ae|power|mrr|hm] [csv:파일]
                                    절삭 분석: 작업별 실제 ap·ae·칩 두께·힘·동력, 진입·이탈 종류, 경고
  starcam path <작업> [op:] [line:100-140] [kind:plunge|ramp|…] [at:entry|exit] [page:] [size:50]
                                    NC 줄마다 움직임을 글로(위치·이송·깎은 두께·진입/이탈)
  starcam get <작업> max|min <값> [op:] [kind:]   가장 큰·작은 값 한 개와 그 NC 줄·위치
작업.json 예:
  {"drawing":"plate.dxf","machine":"fanuc","material":"al6061","thick":15,
   "ops":[{"kind":"face"},{"kind":"pocket","chains":["c2","c3"],"depth":-8},{"kind":"drill","dia":5},{"kind":"contour","chains":["c1"],"depth":"through"}]}
  Z0 은 소재 윗면, 깊이는 음수(mm)입니다. 적지 않은 값은 화면과 같은 초깃값을 씁니다.`;

async function main([cmd, file, ...rest]) {
  const out = (v) => process.stdout.write(JSON.stringify(v, null, 1) + '\n');
  if (cmd === 'kinds') return out(J.kinds());
  if (!['info', 'run', 'check', 'cut', 'path', 'get'].includes(cmd) || !file) { process.stdout.write(HELP + '\n'); if (cmd && cmd !== 'help') process.exitCode = 1; return; }
  const E = engine();
  if (cmd === 'info') {
    const r = await E.call('open', basename(file), readFileSync(file)); if (r.type === 'model') return out(r);
    return out({ type: 'drawing', bbox: r.bbox, unit_was_metre: r.metre, skipped: r.skipped, layers: r.layers.map((l) => ({ name: l[0], on: l[2] })), chains: (await J.chainsOf(E.call, r)).map(J.chainInfo), circles: J.holesOf(r) });
  }
  const job = JSON.parse(readFileSync(file, 'utf8')), { P } = await build(E, job, dirname(resolve(file))), r = await run(E, P);
  if (cmd === 'run' && r.files.length) {
    const i = rest.indexOf('-o'), dir = resolve(i < 0 ? '.' : rest[i + 1]); mkdirSync(dir, { recursive: true });
    const put = (n, t) => { writeFileSync(join(dir, n), t); return join(dir, n); };
    r.saved = r.files.map((f) => put(f.name, f.text)); r.picture = put(P.name + '.svg', svg(E, P));
    // 화면에서 이어서 열 수 있는 작업 파일
    if (job.app !== 'starcad-cam') { const b = (f) => ({ name: basename(f), data: readFileSync(resolve(dirname(resolve(file)), f)).toString('base64') }); r.job = put(P.name + '.swcam', JSON.stringify({ app: 'starcad-cam', v: 1, project: P, ...(job.drawing ? { drawing: b(job.drawing) } : {}), ...(job.model ? { model: { ...b(job.model), turn: [] } } : {}) })); }
  }
  if (['cut', 'path', 'get'].includes(cmd)) { if (!r.q) return out(r); return out(await analysis(E, r, cmd, rest)); }
  if (job.nested) r.nest = job.nested;
  r.files = r.files.map((f) => ({ name: f.name, lines: f.text.split('\n').length })); out(r); if (!r.ok) process.exitCode = 2;
}
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main(process.argv.slice(2)).catch((e) => { process.stdout.write(JSON.stringify({ ok: false, errors: [e.message] }) + '\n'); process.exitCode = 1; });
export { build };
