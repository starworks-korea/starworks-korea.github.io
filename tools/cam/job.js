'use strict';
// 작업 만들기의 핵심: 장비·공구 기본값, 소재 맞춤, 작업 초깃값, 계산·NC·검사 순서.
// 화면(web/app.js)과 터미널(cli/starcam.mjs)이 똑같이 이것을 쓴다. 화면 코드는 넣지 않는다.
// call(이름, ...값) 은 계산부(camcore)를 부르는 함수. 화면에서는 Worker, 터미널에서는 바로 부른다.
globalThis.CamJob = (() => {
const MATS = { al6061: '알루미늄 6061', s45c: 'S45C', ss400: 'SS400', sts304: '스테인리스 304', gfrp: 'GFRP', cfrp: 'CFRP', fr4: 'FR4', acryl: '아크릴', pc: 'PC·ABS', pp: 'PP·PE', mdf: 'MDF', wood: '합판·원목' };
const TK = { flat: '평 엔드밀', ball: '볼 엔드밀', bull: '코너R 엔드밀', face: '페이스밀', chamfer: '챔퍼밀', spot: '스팟드릴', drill: '드릴', tap: '탭', thread: '나사 밀', tslot: 'T홈 커터', dove: '더브테일 커터' };
const T = (no, kind, d, z, fl, o = {}) => ({ no, name: '', kind, d, r: 0, angle: kind === 'drill' ? 118 : 90, z, fl, pitch: 1, neck: 0, stick: 0, hold: 0, ...o });
const MACH = {
  fanuc: { label: '머시닝센터 (두산 DNM 4500)', m: { post: 'fanuc', name: 'MCT', rpm_max: 8000, travel: [800, 450, 510], rapid: 30000, tool_change: 6, power: 11, rpm_base: 1500 }, safe: 50, retract: 5, cool: true, mat: 'al6061',
    tools: () => [T(1, 'face', 80, 6, 10), T(2, 'flat', 8, 4, 25), T(3, 'flat', 8, 4, 25), T(4, 'flat', 20, 4, 60), T(5, 'flat', 6, 4, 25), T(6, 'spot', 10, 2, 20), T(7, 'drill', 9, 2, 90), T(8, 'drill', 3.3, 2, 40), T(9, 'tap', 4, 1, 20, { pitch: 0.7 }), T(10, 'ball', 8, 2, 25), T(11, 'ball', 8, 4, 25), T(12, 'ball', 4, 4, 15), T(13, 'drill', 5, 2, 60), T(14, 'tap', 6, 1, 25, { pitch: 1 }), T(15, 'drill', 6.8, 2, 70), T(16, 'tap', 8, 1, 30, { pitch: 1.25 }), T(17, 'drill', 8, 2, 80), T(18, 'chamfer', 10, 4, 5)] },
  richauto: { label: '조각기 (RichAuto A11)', m: { post: 'richauto', name: 'ROUTER', rpm_max: 18000, travel: [590, 890, 100], rapid: 6000, tool_change: 120 }, safe: 20, retract: 5, cool: false, mat: 'gfrp',
    tools: () => [T(1, 'flat', 3, 2, 12), T(2, 'flat', 2, 2, 8), T(3, 'flat', 4, 2, 15), T(4, 'flat', 6, 2, 22), T(5, 'ball', 3, 2, 12), T(6, 'ball', 6, 2, 22), T(7, 'drill', 3, 2, 20), T(8, 'chamfer', 6, 2, 3), T(9, 'flat', 1, 2, 4)] },
};
const KN = { contour: '윤곽', chamfer: '모따기', pocket: '포켓', dyn: '동적 포켓', vcarve: 'V카브', slot: 'T홈·더브테일', taper: '구배 벽', drill: '드릴', bore: '구멍 넓히기', thread: '나사 밀링', face: '면삭', engrave: '선 위 가공', rough: '면 황삭', finish: '평행 정삭', waterline: '등고선 정삭' };
const SN = { loft: '이어 붙이기', revolve: '눕힌 회전', dome: '세운 회전', sweep: '따라가기' };
// 미터 보통나사 [바깥지름, 피치]. 도면 원이 바깥지름이든 밑구멍이든 가까운 것을 고른다
const MTH = [[3, .5], [4, .7], [5, .8], [6, 1], [8, 1.25], [10, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [22, 2.5], [24, 3], [27, 3], [30, 3.5], [36, 4]];
const threadOf = (d) => { const e = ([m, p]) => Math.min(Math.abs(m - d), Math.abs(m - p - d)); return [...MTH].sort((a, b) => e(a) - e(b))[0]; };
const isHole = (k) => ['drill', 'bore', 'thread'].includes(k);
const HOLES = ['drill', 'bore', 'thread'], NEEDS = ['contour', 'chamfer', 'pocket', 'dyn', 'vcarve', 'taper', 'engrave', 'slot'], SURF = ['rough', 'finish', 'waterline'];
const fresh = (m = 'fanuc') => ({ name: 'PART', prog: 1, material: 'al6061', stock: [0, 0, 100, 100], thick: 20, origin: [0, 0], org: 'draw', auto: true, machine: { ...MACH[m].m }, tools: MACH[m].tools(), ops: [], surfs: [], fixtures: [], copies: [], nest: null });
const cref = (c, z = 0) => ({ ids: c.ids, rev: !!c.rev, z });
const join = (cs) => cs.reduce((a, { bbox: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [1e9, 1e9, -1e9, -1e9]);
function setOrg(P, k) { P.org = k; const s = P.stock; P.origin = k === 'draw' ? [0, 0] : k === 'xy' ? P.origin : [s[0] + (s[2] - s[0]) * k[0] / 2, s[1] + (s[3] - s[1]) * k[1] / 2]; }
/** 소재를 b(도면·모델 크기)에 맞춘다 */
function fitStock(P, b) {
  const g = P.machine.post === 'fanuc' ? 5 : 10;
  P.stock = [b[0] - g, b[1] - g, b[2] + g, b[3] + g].map((v) => Math.round(v * 1000) / 1000); setOrg(P, P.org === 'draw' ? '00' : P.org);
}
function toolFor(P, kind, s, rest = 0) {
  const f = (k) => P.tools.filter((t) => k.includes(t.kind)), big = (v, m) => v.filter((t) => t.d <= m).sort((a, b) => b.d - a.d)[0] || v.sort((a, b) => a.d - b.d)[0];
  const w = s?.chains?.length ? Math.min(...s.chains.map((c) => Math.min(c.bbox[2] - c.bbox[0], c.bbox[3] - c.bbox[1]))) : 1e9, cap = P.machine.post === 'fanuc' ? 8 : 3;
  if (kind === 'face') return big(f(['face']).length ? f(['face']) : f(['flat']), 1e9);
  if (kind === 'slot') return f(['tslot', 'dove'])[0];
  if (kind === 'chamfer' || kind === 'vcarve') return f(['chamfer'])[0];
  if (kind === 'pocket' && rest) { const v = f(['flat']).filter((t) => t.d < rest - .01).sort((a, b) => b.d - a.d); return v.find((t) => t.d <= rest * .6) || v[0]; }
  if (kind === 'drill') { const d = s?.dia; return f(['drill']).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d))[0]; }
  if (kind === 'bore') return f(['flat']).filter((t) => t.d <= s.dia * .75).sort((a, b) => Math.min(b.d, cap) - Math.min(a.d, cap) || a.d - b.d)[0];
  if (kind === 'thread') return f(['thread']).filter((t) => t.d < s.thread[0] - 1.0825 * s.thread[1] - .2).sort((a, b) => b.d - a.d)[0];
  if (kind === 'pocket' || kind === 'taper') return big(f(['flat', 'bull']), Math.min(cap, w * .6));
  if (kind === 'dyn') return big(f(['flat']), Math.min(cap, w * .4));
  if (kind === 'finish' || kind === 'waterline') return big(f(['ball']), cap) || big(f(['flat']), cap);
  if (kind === 'engrave') return f(['flat', 'ball']).sort((a, b) => a.d - b.d)[0];
  return big(f(['flat']), cap);
}
/** 포켓 잔삭의 앞 공구: 같은 선을 비운 포켓, 없으면 가장 굵은 포켓 공구의 지름 */
function restOf(P, s) {
  const d = (o) => P.tools.find((t) => t.no === o.tool)?.d || 0, all = P.ops.filter((o) => ['pocket', 'dyn'].includes(o.kind) && !o.rest), ids = new Set(s.chains.flatMap((c) => c.ids));
  const same = all.filter((o) => o.chains.some((c) => c.ids.some((h) => ids.has(h)))), big = Math.max(0, ...(same.length ? same : all).map(d));
  if (!big) throw new Error('포켓 잔삭은 큰 공구로 비우는 포켓이 먼저 있어야 합니다.');
  return { rest: big, depth: (same[0] || all[0]).depth, top: (same[0] || all[0]).top, finish: 0 };
}
/** 절삭 조건 제안을 받아 넣는다 */
async function advise(call, P, o, all = true) {
  const r = await call('suggest', JSON.stringify(P), JSON.stringify(o)); Object.assign(o, { s: r.s, f: r.f, fp: r.fp });
  if (all) { if (r.step) o.step = r.step; if (r.over) o.over = r.over; if (r.peck && o.kind === 'drill') o.peck = r.peck; if (o.kind === 'waterline') o.step = Math.max(.1, r.over); }
  o.note = r.note; return o;
}
/** 새 작업의 초깃값. s = { chains, points, dia, thread }, low = 입체 바닥 높이 */
async function draft(call, P, kind, s, over = {}, low = null) {
  if (!KN[kind]) throw new Error('모르는 가공: ' + kind);
  const t = over.tool ? P.tools.find((x) => x.no === over.tool) : toolFor(P, kind, s, over.rest);
  if (!t && kind === 'thread') throw new Error(`M${s.thread[0]} 밑구멍에 들어갈 나사 밀이 공구표에 없습니다. 「공구표」에서 종류를 나사 밀로 넣어 주십시오.`);
  if (!t && kind === 'slot') throw new Error('공구표에 T홈 커터나 더브테일 커터가 없습니다. 「공구표」에서 종류를 바꾸고 지름, 날길이(머리 높이), 목 지름을 넣어 주십시오.');
  if (!t) throw new Error(`공구표에 ${KN[kind]}에 쓸 공구가 없습니다. 공구표에 먼저 넣어 주십시오.`);
  const lowest = -P.thick, M = MACH[P.machine.post], router = P.machine.post === 'richauto', id = Math.max(0, ...P.ops.map((o) => o.id)) + 1, face = P.ops.filter((o) => o.kind === 'face').reduce((a, o) => Math.min(a, o.depth), 0), half = Math.max(lowest, face - Math.min(5, P.thick / 2));
  const o = { id, name: '', kind, on: true, tool: t.no, chains: (s?.chains || []).map((c) => cref(c)), points: s?.points || [], s: 1, f: 1, fp: 1, coolant: M.cool, safe: M.safe, retract: M.retract, top: kind === 'face' ? 0 : face, depth: router ? lowest - .2 : lowest, step: 1, side: 'out', climb: true, leave: 0, leave_z: 0, finish: 0, passes: 1, over: 1, entry: 'ramp', angle: 3, lead: Math.min(2, t.d / 2), tabs: 0, tab_w: 5, tab_h: 1, method: 'offset', width: .5, tip: .5, cycle: 'drill', peck: 1, through: false, dwell: 0, bore: 0, pitch: 1, taper: 3, dir: 0, cross: false, convex: false, margin: 0, rest: 0, tol: .005, center: null };
  if (kind === 'contour') Object.assign(o, s.chains.some((c) => !c.closed) ? { side: 'left', entry: 'plunge' } : { finish: .2, tabs: router ? 4 : 0, tab_h: Math.min(1, P.thick / 3) });
  if (kind === 'pocket') Object.assign(o, { side: 'in', depth: half, finish: .2 });
  if (kind === 'vcarve') Object.assign(o, { depth: Math.max(half, face - Math.min(3, t.d / 2 / Math.tan(t.angle * Math.PI / 360))) });
  if (kind === 'slot') Object.assign(o, { depth: t.kind === 'dove' ? Math.max(lowest, face - t.fl) : Math.max(lowest, face - t.fl * 2), bore: t.d, entry: 'plunge' });
  if (kind === 'dyn') Object.assign(o, { side: 'in', depth: half, finish: .2, method: 'engagement' });
  if (kind === 'taper') Object.assign(o, { side: 'in', depth: half, leave: .2, peck: .3 });
  if (kind === 'chamfer') Object.assign(o, { depth: face - 1, entry: 'plunge' });
  if (kind === 'engrave') Object.assign(o, { depth: face - .3, side: 'on', entry: 'plunge' });
  if (kind === 'face') o.depth = -.5;
  if (kind === 'drill') Object.assign(o, { through: true, depth: lowest, cycle: (o.top - o.depth) > 3 * t.d ? 'peck' : 'drill' });
  if (kind === 'bore') Object.assign(o, { through: true, depth: lowest, bore: s.dia, bd: s.dia, finish: .2 });
  if (kind === 'thread') Object.assign(o, { through: true, depth: lowest, bore: s.thread[0], pitch: s.thread[1], side: 'right', passes: 3 });
  if (SURF.includes(kind)) Object.assign(o, { depth: Math.max(lowest, low === null ? lowest : Math.floor(low * 1000) / 1000), leave: kind === 'rough' ? .3 : 0 });
  Object.assign(o, over); await advise(call, P, o);
  if (kind === 'chamfer') o.depth = o.top - 1;
  return o;
}
/** 구멍을 지름마다 묶는다 */
function byDia(ents, points) {
  const by = new Map();
  for (const p of points) { const d = ents.find((x) => x.d && Math.hypot(x.cx[0] - p[0], x.cx[1] - p[1]) < 1e-4)?.d; if (d) by.set(+d.toFixed(3), [...(by.get(+d.toFixed(3)) || []), p]); }
  return [...by].map(([dia, points]) => ({ dia, points, thread: threadOf(dia), chains: [] }));
}
/** 바이스 조 두 개를 소재 앞뒤에 놓는다. 윗면은 소재 윗면에서 grip 만큼 아래 */
function vise(P, drop = Math.min(5, P.thick / 2)) {
  const s = P.stock, m = 10, w = 40;
  return [{ name: '바이스 앞 조', on: true, b: [s[0] - m, s[1] - w, s[2] + m, s[1]], z: -drop }, { name: '바이스 뒤 조', on: true, b: [s[0] - m, s[3], s[2] + m, s[3] + w], z: -drop }];
}
/** 판재 배치: 부품 바깥 선 s.chains 를 판(가로, 세로)에 채우고 소재를 판 크기로 바꾼다 */
async function nest(call, P, s, { sheet, qty = 1, gap = 0, edge = 5, rot = true }) {
  // 틈은 공구가 부품 바깥으로 나가는 거리보다 좁을 수 없다. 작업을 먼저 계산해 두어야 한다
  const ids = s.chains.map((c) => cref(c)), need = Math.ceil((await call('reach', JSON.stringify(P), JSON.stringify(ids)) + .1) * 10) / 10; gap = Math.max(gap, need); edge = Math.max(edge, 0);
  if (P.surfs.length) throw new Error('판재 배치는 2D 선 가공만 됩니다.');
  const r = await call('nest', JSON.stringify(ids), JSON.stringify({ sheet, qty, gap, edge, rot }));
  P.copies = r.copies; P.nest = { chains: ids, gap, sig: r.sig }; r.gap = gap; P.stock = [0, 0, sheet[0], sheet[1]]; P.auto = false; setOrg(P, P.org === 'draw' || P.org === 'xy' ? '00' : P.org); return r;
}
/** NC 에 넣을 작업만 켠 사본 */
// 0.4 까지 저장한 작업은 다른 장비(이동 1350x670)로 적혀 있다
const tidy = (P) => { if (P.machine?.post === 'fanuc' && P.machine.travel?.[0] === 1350) P.machine = { ...MACH.fanuc.m }; return P; };
const ready = (P, res) => { const ok = P.ops.filter((o) => o.on && res[o.id] && !res[o.id].err); return ok.length ? { ...P, ops: P.ops.map((o) => ({ ...o, on: ok.includes(o) })) } : null; };
const round = (v) => Math.round(v * 1000) / 1000;
/** 도면의 이어진 선을 c1, c2 … 로 이름 붙인다. 같은 도면이면 늘 같은 이름 */
async function chainsOf(call, D) {
  const seen = new Set(), out = [];
  for (let i = 0; i < D.ents.length; i++) {
    const e = D.ents[i]; if (seen.has(e.h) || e.k === '글자' || e.k === '점' || !(D.on ? D.on[e.l] : D.layers.find((l) => l[0] === e.l)?.[2])) continue;
    let c; try { c = await call('chain', i); } catch { continue; }
    c.ids.forEach((h) => seen.add(h)); out.push({ name: 'c' + (out.length + 1), ...c, layer: e.l });
  }
  return out;
}
const holesOf = (D) => { const m = new Map(); for (const e of D.ents) if (e.d) m.set(e.d, [...(m.get(e.d) || []), e.cx]); return [...m].sort((a, b) => a[0] - b[0]).map(([dia, points]) => ({ dia, points })); };
const chainInfo = (c) => ({ name: c.name, closed: c.closed, layer: c.layer, bbox: c.bbox.map(round), count: c.ids.length });
/** 가공 종류, 장비, 소재, 기본 공구표 */
const kinds = () => ({ kinds: KN, machines: Object.fromEntries(Object.entries(MACH).map(([k, m]) => [k, { name: m.label, tools: m.tools() }])), materials: MATS });
/** 작업 글(JSON)로 작업(P)을 만든다. 도면 D 와 모델 model 은 미리 열어 둔다. 터미널과 Claude 연결이 함께 쓴다 */
async function fromJob(call, job, { D, model, name }) {
  const P = fresh(MACH[job.machine] ? job.machine : 'fanuc'); if (job.machine && !Object.hasOwn(MACH, job.machine)) throw new Error('장비는 fanuc 또는 richauto 입니다.');
  P.material = job.material || MACH[P.machine.post].mat; if (!MATS[P.material]) throw new Error('모르는 소재: ' + P.material + ' (' + Object.keys(MATS).join(' ') + ')');
  P.name = job.name || name.replace(/\.[^.]+$/, ''); P.prog = job.prog || 1;
  if (job.thick) P.thick = job.thick; else if (model) P.thick = Math.max(1, Math.ceil(-model.bbox[2]));
  for (const t of job.tools || []) { const i = P.tools.findIndex((x) => x.no === t.no); const v = { name: '', r: 0, angle: t.kind === 'drill' ? 118 : t.kind === 'dove' ? 60 : 90, neck: 0, stick: 0, hold: 0, z: 2, fl: 25, pitch: 1, ...(i < 0 ? {} : P.tools[i]), ...t }; if (i < 0) P.tools.push(v); else P.tools[i] = v; }
  const cs = D ? await chainsOf(call, D) : [], by = new Map(cs.map((c) => [c.name, c]));
  const pick = async (v) => { const out = []; for (const x of v) { if (Array.isArray(x)) out.push(...await call('group', JSON.stringify(x))); else { const c = by.get(x.replace(/^-/, '')); if (!c) throw new Error('도면에 없는 선: ' + x); out.push({ ...c, rev: x[0] === '-' }); } } return out; };
  const first = (job.ops || []).find((o) => o.kind === 'contour' && o.chains);
  if (job.stock) { P.stock = job.stock; P.auto = false; setOrg(P, job.org || '00'); }
  else { if (job.org) P.org = job.org; const c = first && await pick(first.chains); P.fitTo = !!c?.every((x) => x.closed); fitStock(P, P.fitTo ? join(c) : D ? D.bbox : [model.bbox[0], model.bbox[1], model.bbox[3], model.bbox[4]]); }
  if (job.origin) { P.org = 'xy'; P.origin = job.origin; }
  for (const { chains: ch, points, dia, thread, on, kind, ...over } of job.ops || []) {
    if (over.depth === 'through') over.depth = P.machine.post === 'richauto' ? -P.thick - .2 : -P.thick;
    let v = [null];
    if (isHole(kind)) {
      const p = points || holesOf(D).filter((h) => dia === undefined || Math.abs(h.dia - dia) < .005).flatMap((h) => h.points); if (!p.length) throw new Error(`${kind}: 구멍이 없습니다.`);
      v = kind === 'drill' ? [{ points: p, dia: dia || D.ents.find((e) => e.d && p.some((q) => Math.hypot(q[0] - e.cx[0], q[1] - e.cx[1]) < 1e-4))?.d || 5, chains: [] }] : byDia(D.ents, p); if (!v.length) throw new Error(`${kind}: 지름을 알 수 있는 원이 아닙니다.`);
      if (kind === 'thread' && !thread && v.some((s) => !s.thread)) throw new Error('thread: 나사를 알 수 없습니다. "thread":[지름,피치] 를 적어 주십시오.');
    } else if (ch) v = [{ chains: await pick(ch) }]; else if (NEEDS.includes(kind)) throw new Error(`${kind}: chains 를 적어 주십시오.`);
    if (thread) v = v.map((s) => ({ ...s, thread })); // [지름, 피치]
    if (kind === 'pocket' && over.rest === true) { delete over.rest; Object.assign(over, { ...restOf(P, v[0]), ...over }); } // 앞 포켓에서 지름과 깊이를 받는다
    for (const s of v) P.ops.push(await draft(call, P, kind, s, over, model?.bbox[2]));
  }
  if (job.fixtures === 'vise') P.fixtures = vise(P); else P.fixtures = (job.fixtures || []).map((f, i) => ({ name: 'F' + (i + 1), on: true, ...f }));
  if (job.nest) { const { chains: ch, ...q } = job.nest; for (const o of P.ops) await call('compute', JSON.stringify(P), o.id); const r = await nest(call, P, { chains: await pick(ch) }, q); job.nested = { placed: r.copies.length, asked: q.qty || 1, used: round(r.used), gap: r.gap, copies: r.copies }; }
  return P;
}
/** 계산 결과 요약 */
const report = (P, res, nc, ck, errors) => ({ ok: ck.ok && !errors.length, errors, warnings: nc.warn, files: nc.files, minutes: round(nc.time / 60), gouge_mm: ck.check.gouge, gouge_at: ck.check.gouge_at, left_mm2: round(ck.check.left_area), crashes: ck.crash,
  ops: P.ops.filter((o) => o.on).map((o) => ({ id: o.id, kind: o.kind, name: KN[o.kind], tool: o.tool, depth: o.depth, error: res[o.id].err, warnings: res[o.id].warn, minutes: round((nc.ops.find((x) => x[0] === o.id)?.[1] || 0) / 60) })) });
/** 절삭 분석(camcore analyze) 결과를 글로: cut 작업별 모음·경고·센 줄, path 줄 목록, get 한 값. o: {op, line:"100-140", kind:"cut|ramp", at:"entry|exit", top, sort, page, size, mm, key} */
const ROWK = ['line', 'op', 'tool', 'kind', 'at', 'x', 'y', 'z', 'f', 's', 'ap', 'ae', 'phi', 'fz', 'hm', 'hex', 'kc', 'force', 'power', 'torque', 'mrr', 'vol', 'len', 'dt', 'dz', 'short'];
const r3 = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const rowOut = (w, keys = ROWK) => Object.fromEntries(keys.map((k) => [k, k === 'phi' ? Math.round(w[k] * 1800 / Math.PI) / 10 : r3(w[k])]));
function cutPick(A, o) {
  let w = A.rows; const [l0, l1] = String(o.line || '').split('-').map(Number);
  if (o.op) w = w.filter((x) => x.op === +o.op);
  if (o.line) w = w.filter((x) => x.line >= l0 && x.line <= (l1 || l0));
  if (o.kind) w = w.filter((x) => String(o.kind).split('|').includes(x.kind));
  if (o.at) w = w.filter((x) => String(o.at).split('|').includes(x.at));
  return w;
}
function cutView(A, cmd, o = {}) {
  const head = { material: A.material, kc11: A.kc11, mc: A.mc, kc_note: A.kc_note, machine_kw: A.machine_kw, cell_mm: r3(A.cell), note: A.note };
  if (cmd === 'get') {
    if (!['max', 'min'].includes(o.mm) || !ROWK.includes(o.key)) throw new Error('get max|min <ap|ae|hm|fz|force|power|torque|mrr|…> [op:] [kind:]');
    const w = cutPick(A, { kind: 'cut|plunge|ramp|helix', ...o }).filter((x) => !['air', 'skim'].includes(x.kind) && !x.short); if (!w.length) throw new Error('깎는 줄이 없습니다.');
    const b = w.reduce((a, c) => ((o.mm === 'max' ? c[o.key] > a[o.key] : c[o.key] < a[o.key]) ? c : a));
    return { ok: true, get: `${o.mm} ${o.key}`, value: rowOut(b)[o.key], at: rowOut(b), ...head };
  }
  if (cmd === 'path') {
    const w = cutPick(A, o), page = Math.max(1, +(o.page || 1)), size = +(o.size || 50);
    return { ok: true, total: w.length, page, size, rows: w.slice((page - 1) * size, page * size).map((x) => rowOut(x, ['line', 'op', 'kind', 'at', 'x', 'y', 'z', 'f', 'ap', 'ae', 'len'])), legend: 'kind: cut 옆으로 깎음 · plunge 수직 진입 · ramp 경사 진입 · helix 나선 진입 · skim 칸보다 얇게 스침 · air 공중 이송 / at: entry 진입 · exit 이탈', ...head };
  }
  const top = +(o.top || 10), by = o.sort || 'force', w = cutPick(A, o).filter((x) => !['air', 'skim'].includes(x.kind) && !x.short);
  const ops = A.ops.filter((x) => !o.op || x.op === +o.op).map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, r3(v)])));
  return { ok: true, ops, warn: A.warn, top: { sort: by, rows: [...w].sort((a, b) => b[by] - a[by]).slice(0, top).map((x) => rowOut(x)) }, ...head };
}
const cutCsv = (A, o = {}) => '\ufeff' + ROWK.join(',') + '\n' + cutPick(A, o).map((w) => ROWK.map((k) => rowOut(w)[k]).join(',')).join('\n') + '\n';
return { cutView, cutCsv, chainsOf, holesOf, chainInfo, kinds, fromJob, report, MATS, TK, MACH, KN, SN, MTH, HOLES, NEEDS, SURF, threadOf, isHole, fresh, cref, join, setOrg, fitStock, toolFor, advise, draft, byDia, restOf, vise, nest, tidy, ready };
})();
