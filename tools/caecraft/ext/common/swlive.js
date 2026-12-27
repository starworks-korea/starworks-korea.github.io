/* 스타 CAD 크래프트 — 해석 진행 창 SWLive (기획서 186, 2026-12-27)
   대표님 "풀리는 과정을 프로그램에서 볼 수 있도록 · 프로그램의 기본값으로 · AI 가 어떻게 작업하는지, 조건을 어떻게 주었는지, 중간에 바꿀 수 있는지 확인하는 인터페이스"
   해석을 풀면(사람이든 AI 든) 저절로 열림: 상태·단추 → 그래프 → 값 → 조건(누가 준 값인지, 바꾸기) → AI 작업 기록 → 솔버 글.
   솔버 쪽은 SWLive.begin({...}) 로 일을 만들고 job.meta·frame·point·log·done·fail 만 부름. 3D 는 자기 WebGL 겹(#swlive3d) — CAD 모델·카메라를 건드리지 않음.
   끄기: live off (기본 켜짐, 이 브라우저가 기억). 규칙(46번): eval·동적 import 없음. */
(() => {
'use strict';
const KO = () => !(window.SWLang && SWLang.ko === false), T = (k, e) => (KO() ? k : e);
const $ = i => document.getElementById(i), esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LS = { get(k) { try { return localStorage.getItem('swcad.live.' + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('swcad.live.' + k, v); } catch (e) { } } };
const FEA = () => !!window.SWFem;   // CAD 판(해석 모듈 없음)에서는 AI 작업 기록만
const isOn = () => LS.get('on') !== '0';
const num = (v, d = 3) => { v = +v; if (!isFinite(v)) return '–'; const a = Math.abs(v); return a >= 1000 ? Math.round(v).toLocaleString('en-US') : a && a < 1e-3 ? v.toExponential(2) : String(+v.toPrecision(d)); };
const clock = t => { const d = new Date(t), z = v => String(v).padStart(2, '0'); return `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
const hms = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? T(s + '초', s + ' s') : T(`${Math.floor(s / 60)}분 ${s % 60}초`, `${Math.floor(s / 60)} min ${s % 60} s`); };

/* ── AI 작업 기록: 모든 글 명령은 SW.run 한 곳으로 들어옴 → 누가(외부 AI·사람)·무엇을·결과 ── */
const ACTS = []; let VIA = null;
const who = v => (v === 'mcp' || v === 'ai' ? 'AI' : v ? String(v) : T('사람', 'user'));
function hookRun() {
  if (!window.SW || !SW.run || SW.run._live) return; const run0 = SW.run;
  const f = async (text, ...rest) => { const via = (rest[0] && rest[0].via) || null, up = VIA, t0 = Date.now(); if (via || !up) VIA = via;
    const a = { t: t0, who: who(via), via, cmd: String(text || '').trim(), state: 'run' }; const top = !up || via; if (top && a.cmd) { ACTS.push(a); if (ACTS.length > 400) ACTS.shift(); paintActs(); if (via && isOn() && LS.get('seen') !== 'fold') autoOpen(); }
    try { const r = await run0(text, ...rest); const L = (r && r.lines) || []; a.state = L.some(l => !l.ok) || (r && r.ok === false) ? 'err' : 'ok'; const bad = L.find(l => !l.ok), last = L[L.length - 1]; a.msg = String((bad || last || {}).msg || (r && r.msg) || '').split('\n').slice(0, 3).join(' ').slice(0, 260); return r; }
    catch (e) { a.state = 'err'; a.msg = String(e.message || e); throw e; } finally { a.ms = Date.now() - t0; if (via || !up) VIA = up; paintActs(); } };
  f._live = true; SW.run = f;
}

/* ── 작은 3D 그리기 (화면과 보고서가 같이 씀) ── */
function rainbow(t) { t = Math.max(0, Math.min(1, t)); const h = (1 - t) * 4, k = n => Math.max(0, Math.min(1, Math.abs(((h + n) % 6) - 3) - 1)); return [k(0), k(4), k(2)]; }
class GL3 {
  constructor(cv) { this.cv = cv; const gl = this.gl = cv.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true, alpha: false }); if (!gl) throw new Error('WebGL2');
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }; const p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
in vec3 aP; in vec3 aC; uniform mat4 uPV, uV; uniform float uB; out vec3 vC, vE; void main(){ gl_Position = uPV*vec4(aP,1.0); gl_Position.z -= uB*gl_Position.w; vC = aC; vE = (uV*vec4(aP,1.0)).xyz; }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; in vec3 vC, vE; uniform float uL; out vec4 o; void main(){ vec3 c = vC; if (uL > 0.5) { vec3 n = normalize(cross(dFdx(vE), dFdy(vE))); float d = abs(dot(n, normalize(vec3(0.25,0.45,1.0)))); c *= 0.42 + 0.66*d; } o = vec4(c, 1.0); }`));
    gl.bindAttribLocation(p, 0, 'aP'); gl.bindAttribLocation(p, 1, 'aC'); gl.linkProgram(p); this.u = {}; ['uPV', 'uV', 'uL', 'uB'].forEach(k => { this.u[k] = gl.getUniformLocation(p, k); });
    this.items = []; this.cam = { t: [0, 0, 0], yaw: -Math.PI / 2 + 0.5, pitch: 0.42, h: 100 }; this.bg = [0.955, 0.968, 0.985]; }
  set(items) { const gl = this.gl; this.items.forEach(i => { gl.deleteVertexArray(i.v); i.b.forEach(b => gl.deleteBuffer(b)); });
    this.items = items.map(it => { const v = gl.createVertexArray(); gl.bindVertexArray(v); const b = [it.pos, it.col].map((d, k) => { const o = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, o); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, gl.FLOAT, false, 0, 0); return o; }); gl.bindVertexArray(null); return { v, b, n: it.pos.length / 3, line: !!it.line }; }); }
  mats(w, h) { const { t, yaw, pitch, h: H } = this.cam, cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), D = H * 4;   // 등각(직교) 투영: 치수 비가 거리로 달라지지 않게
    const z = [cp * cy, cp * sy, sp], x = [-sy, cy, 0], y = [-sp * cy, -sp * sy, cp], e = t.map((v, i) => v + D * z[i]), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const V = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dt(x, e), -dt(y, e), -dt(z, e), 1]), sx = 2 / (H * w / h), s2 = 2 / H, sz = -2 / (D * 2), M = new Float32Array(16);
    for (let c = 0; c < 4; c++) { M[c * 4] = V[c * 4] * sx; M[c * 4 + 1] = V[c * 4 + 1] * s2; M[c * 4 + 2] = V[c * 4 + 2] * sz - (c === 3 ? 1 : 0); M[c * 4 + 3] = V[c * 4 + 3]; } return { V, M, x, y, z }; }
  draw(w, h) { const gl = this.gl, cv = this.cv; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } gl.viewport(0, 0, w, h); gl.clearColor(...this.bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(this.p);
    const m = this.mats(w, h); gl.uniformMatrix4fv(this.u.uPV, false, m.M); gl.uniformMatrix4fv(this.u.uV, false, m.V);
    for (const i of this.items) { gl.uniform1f(this.u.uL, i.line ? 0 : 1); gl.uniform1f(this.u.uB, i.line ? 4e-4 : 0); gl.bindVertexArray(i.v); gl.drawArrays(i.line ? gl.LINES : gl.TRIANGLES, 0, i.n); } gl.bindVertexArray(null); return m; }
  project(p, w, h) { const { M } = this.mats(w, h); return [(M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12] + 1) / 2 * w, (1 - (M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13])) / 2 * h]; }
}
/* 판재 성형 장면: 1/4 대칭 결과를 거울로 펼침. o = {frame, field, half, tools, mesh, lo, hi, ghost} */
const FIELDS = { thin: [0, '두께 감소', 'Thinning', '%'], ep: [1, '유효 소성 변형률', 'Eq. plastic strain', ''], mises: [4, 'von Mises 응력', 'von Mises stress', 'MPa'], fld: [-1, '성형한계 사용률', 'FLD use', '%'] };
function flcAt(F, e2) { if (!F || F.length < 2) return NaN; if (e2 <= F[0][0]) return F[0][1]; for (let i = 1; i < F.length; i++) if (e2 <= F[i][0]) { const [a, b] = [F[i - 1], F[i]]; return a[1] + (b[1] - a[1]) * (e2 - a[0]) / (b[0] - a[0]); } return F[F.length - 1][1]; }
function fieldVal(J, ev, i, f) { const o = i * 5; if (f === 'fld') { const l = flcAt(J.fld, ev[o + 3]); return l > 0 ? Math.max(0, ev[o + 2] / l * 100) : 0; } const v = ev[o + FIELDS[f][0]]; return f === 'thin' && v > 500 ? v - 1000 : v; }
function fieldRange(J, fr, f) { let lo = 0, hi = 1e-6; for (let i = 0, n = fr.ev.length / 5; i < n; i++) { if (fr.ev[i * 5] > 500) continue; const v = fieldVal(J, fr.ev, i, f); if (v > hi) hi = v; if (v < lo && f === 'thin') lo = v; } return [lo, hi]; }
/* 금형 삼각형을 1/4 면(x ≥ 0, y ≥ 0)에서 반듯하게 자름 — 접촉용으로 대칭면을 8° 넘겨 만든 면이라 그대로 그리면 톱니가 보임. 한 번만 계산 */
function clip4(t, top) { if (t.cut) return t.cut; const out = [], g = t.tri; for (let k = 0; k < g.length; k += 9) { let P = [[g[k], g[k + 1], g[k + 2]], [g[k + 3], g[k + 4], g[k + 5]], [g[k + 6], g[k + 7], g[k + 8]]]; if (t.title === 'punch' && Math.min(P[0][2], P[1][2], P[2][2]) > top) continue;
    for (const f of [p => p[0], p => p[1]]) { const Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], u = f(a), v = f(b); if (u >= -1e-7) Q.push(a); if ((u > 1e-7 && v < -1e-7) || (u < -1e-7 && v > 1e-7)) { const s = u / (u - v); Q.push([0, 1, 2].map(q => a[q] + s * (b[q] - a[q]))); } } P = Q; if (P.length < 3) break; }
    for (let i = 1; i + 1 < P.length; i++) out.push(...P[0], ...P[i], ...P[i + 1]); } return (t.cut = new Float32Array(out)); }
function scene(J, o) {
  const fr = o.frame, x = fr ? fr.x : J.x0, Q = J.quads, ne = Q.length / 4, F = o.field || 'thin', R = o.range || (fr ? fieldRange(J, fr, F) : [0, 1]), items = [];
  const mir = o.half ? [[1, 1], [-1, 1]] : [[1, 1], [-1, 1], [-1, -1], [1, -1]], sym = J.sym !== false ? mir : [[1, 1]];
  const pos = new Float32Array(ne * 18 * sym.length), col = new Float32Array(ne * 18 * sym.length), ln = []; let p = 0;
  for (const [sx, sy] of sym) for (let e = 0; e < ne; e++) { if (fr && fr.ev[e * 5] > 500) continue; const c = fr ? rainbow((fieldVal(J, fr.ev, e, F) - R[0]) / ((R[1] - R[0]) || 1)) : [0.72, 0.8, 0.9], q = [Q[e * 4], Q[e * 4 + 1], Q[e * 4 + 2], Q[e * 4 + 3]];
    for (const k of [0, 1, 2, 0, 2, 3]) { const a = q[k] * 3; pos[p] = sx * x[a]; pos[p + 1] = sy * x[a + 1]; pos[p + 2] = x[a + 2]; col[p] = c[0]; col[p + 1] = c[1]; col[p + 2] = c[2]; p += 3; }
    if (o.mesh !== false) for (let k = 0; k < 4; k++) { const a = q[k] * 3, b = q[(k + 1) % 4] * 3; if (a < b || e < 0) ln.push(sx * x[a], sy * x[a + 1], x[a + 2], sx * x[b], sy * x[b + 1], x[b + 2]); } }
  items.push({ pos: pos.subarray(0, p), col: col.subarray(0, p) });
  if (ln.length) { const lc = new Float32Array(ln.length); for (let i = 0; i < lc.length; i += 3) { lc[i] = 0.1; lc[i + 1] = 0.16; lc[i + 2] = 0.24; } items.push({ pos: new Float32Array(ln), col: lc, line: true }); }
  if (o.tools !== false && J.tools) { const C = { die: [0.56, 0.61, 0.68], punch: [0.8, 0.83, 0.87], holder: [0.68, 0.73, 0.79] }, two = J.sym !== false ? [[1, 1], [-1, 1]] : [[1, 1]];
    J.tools.forEach((t, i) => { if (t.title === 'holder' && !o.holder) return; const uz = (fr ? fr.tool[i * 2] : 0) + ((o.explode || {})[t.title] || 0), g = J.sym !== false ? clip4(t, J.punchTop || 1e9) : t.tri, out = new Float32Array(g.length * two.length); let q = 0;
      for (const [sx, sy] of two) for (let k = 0; k < g.length; k += 3) { out[q++] = sx * g[k]; out[q++] = sy * g[k + 1]; out[q++] = g[k + 2] + uz; }
      const c = new Float32Array(out.length), cc = C[t.title] || [0.7, 0.74, 0.8]; for (let q = 0; q < c.length; q += 3) { c[q] = cc[0]; c[q + 1] = cc[1]; c[q + 2] = cc[2]; } items.push({ pos: out, col: c }); }); }
  return { items, range: R };
}

/* ── 일(job) ── */
let JOB = null; const JOBS = []; let UI = { field: 'thin', half: true, tools: true, holder: false, mesh: true, at: -1, cad: false }, G = null, drawQ = 0;
function begin(o) {
  hookRun(); const J = { id: JOBS.length + 1, title: o.title, kind: o.kind || 'generic', solver: o.solver || '', cond: o.cond || [], act: o.act || {}, t0: Date.now(), state: 'run', pct: 0, frames: [], pts: [], logs: [], changes: [], meta: {}, xy: o.xy, by: who(VIA), acts0: ACTS.length, params: o.params, fld: o.fld, sym: o.sym, info: o.info || {}, punchTop: o.punchTop };
  J.set = p => { Object.assign(J, p); paint(); }; J.log = s => { J.logs.push(String(s)); if (J.logs.length > 3000) J.logs.splice(0, 500); paintLog(); };
  J.meta3 = m => { Object.assign(J, m); UI.at = -1; UI.cad = false; fit(); req(); paint(); };
  J.frame = f => { J.frames.push(f); if (J.frames.length > 420) J.frames.splice(1, 1); if (UI.at < 0) req(); paint(); };
  J.point = p => { J.pts.push(p); paint(); };
  J.change = c => { J.changes.push({ at: Date.now(), ...c }); paintCond(); };
  J.end = (state, msg) => { if (J.t1) return J; J.state = state; J.msg = msg || ''; J.t1 = Date.now(); if (state === 'ok') J.pct = 1; paint(); paintCond(); if (o.onend) o.onend(J); return J; };
  J.done = m => J.end('ok', m); J.fail = m => J.end('err', m); J.stopped = m => J.end('stop', m);
  JOB = J; JOBS.push(J); if (P) note(''); if (JOBS.length > 6) { const old = JOBS.shift(); old.frames = old.frames.slice(-1); } UI.at = -1; UI.cad = false; if (isOn()) open(true); else if (G) show3d(); paintAll(); return J;
}

/* ── 창 ── */
const CSS = `#swlive{position:absolute;right:0;top:0;bottom:0;width:348px;z-index:40;background:#fff;border-left:1px solid var(--line,#b9c4d6);box-shadow:-6px 0 18px #0f172a14;display:flex;flex-direction:column;font:12.5px/1.45 var(--ui,"Malgun Gothic",sans-serif);color:#0f172a;user-select:text;-webkit-user-select:text}
#swlive[hidden],#swlive3d[hidden],#swlivetab[hidden]{display:none}
#swlive .lv-hd{padding:9px 12px 8px;border-bottom:1px solid #dbe3ee;background:#f3f6fb}#swlive .lv-hd b{font-size:13.5px}
#swlive .lv-top{display:flex;align-items:center;gap:8px}#swlive .lv-top b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#swlive .lv-st{font-size:11.5px;font-weight:700;padding:1px 8px;border-radius:9px;background:#e2e8f0;white-space:nowrap}#swlive .lv-st.run{background:#0070C0;color:#fff}#swlive .lv-st.pause{background:#f59e0b;color:#1c1917}#swlive .lv-st.ok{background:#15803d;color:#fff}#swlive .lv-st.err{background:#b91c1c;color:#fff}
#swlive .lv-bar{height:6px;background:#dbe3ee;border-radius:3px;margin:8px 0 5px;overflow:hidden}#swlive .lv-bar i{display:block;height:100%;background:#0070C0;width:0}#swlive .lv-bar.un i{width:30%;animation:swlv 1.4s linear infinite}@keyframes swlv{from{margin-left:-30%}to{margin-left:100%}}
#swlive .lv-sub{display:flex;justify-content:space-between;color:#475569;font-size:11.5px;font-variant-numeric:tabular-nums}
#swlive .lv-bt{display:flex;gap:5px;flex-wrap:wrap;align-items:center;justify-content:flex-start;margin-top:8px}#swlive button{font:12px var(--ui,sans-serif);border:1px solid #94a3b8;background:#fff;color:#0f172a;border-radius:4px;padding:3px 9px;cursor:pointer;white-space:nowrap;flex:none;line-height:1.5}#swlive button:hover{border-color:#0070C0}#swlive button.lv-pr{background:#1E3A8A;border-color:#1E3A8A;color:#fff}#swlive button:disabled{opacity:.42;cursor:default}#swlive button.x{border:1px solid #94a3b8;background:#fff;padding:1px 8px;font-size:12px;color:#334155;font-weight:600}#swlive button.x:hover{background:#fee2e2;border-color:#b91c1c;color:#b91c1c}#swlive button:focus-visible,#swlive input:focus-visible,#swlive select:focus-visible,#swlive summary:focus-visible{outline:2px solid #0070C0;outline-offset:1px}
#swlive .lv-bd{flex:1;overflow-y:auto;min-height:0;overscroll-behavior:contain}#swlive section{padding:9px 12px 11px;border-bottom:1px solid #e6ecf4}#swlive h4{margin:0 0 6px;font-size:12.5px;display:flex;justify-content:space-between;gap:8px;align-items:baseline}#swlive h4 small{font-weight:400;color:#64748b}
#swlive canvas{width:100%;height:150px;display:block}#swlive .kv{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;font-variant-numeric:tabular-nums}#swlive .kv div{display:flex;justify-content:space-between;gap:6px}#swlive .kv span{color:#475569}
#swlive table{width:100%;border-collapse:collapse}#swlive td{padding:3px 0;border-bottom:1px solid #eef2f7;vertical-align:middle}#swlive td.v{text-align:right;font-variant-numeric:tabular-nums}#swlive td.g{color:#475569;font-weight:700;padding-top:8px;border:0}
#swlive td input,#swlive td select{width:82px;text-align:right;font:12px var(--mono,monospace);border:1px solid #94a3b8;border-radius:3px;padding:1px 4px;background:#fff;color:#0f172a}#swlive td select{width:112px}#swlive td input.ch,#swlive td select.ch{border-color:#d97706;background:#fffbeb}
#swlive .by{display:inline-block;font-size:10.5px;border-radius:3px;padding:0 5px;margin-left:5px;background:#eef2f7;color:#475569}#swlive .by.AI{background:#dbeafe;color:#1E3A8A;font-weight:700}#swlive .by.u{background:#dcfce7;color:#166534;font-weight:700}
#swlive .dot{color:#15803d;font-size:10.5px;margin-left:4px}#swlive .note{color:#64748b;font-size:11.5px;margin:6px 0 0}
#swlive .act{padding:4px 0;border-bottom:1px solid #eef2f7}#swlive .act code{font:11.5px var(--mono,monospace);word-break:break-all;color:#0f172a}#swlive .act small{display:block;color:#64748b;overflow-wrap:anywhere}#swlive .act.err small{color:#b91c1c}#swlive .act time{color:#64748b;font-size:11px;margin-right:5px}
#swlive pre{margin:6px 0 0;font:11px/1.45 var(--mono,monospace);white-space:pre-wrap;word-break:break-all;max-height:220px;overflow:auto;background:#f8fafc;padding:6px 8px;border:1px solid #e6ecf4}#swlive summary{cursor:pointer;font-weight:700}
#swlivetab{position:absolute;right:0;top:34%;z-index:42;writing-mode:vertical-rl;display:flex;align-items:center;gap:7px;border:1px solid #1E3A8A;border-right:0;background:#1E3A8A;color:#fff;border-radius:8px 0 0 8px;padding:14px 7px;font:600 13px var(--ui,sans-serif);letter-spacing:.5px;cursor:pointer;box-shadow:-3px 2px 10px #0f172a33;transition:background .12s,padding .12s}#swlivetab:hover{background:#2563EB;border-color:#2563EB;padding-right:10px}#swlivetab:focus-visible{outline:2px solid #f59e0b;outline-offset:2px}#swlivetab .ar{writing-mode:horizontal-tb;display:grid;place-items:center;width:18px;height:18px;border-radius:50%;background:#ffffff2e;font:700 15px/1 sans-serif}#swlivetab .lb{text-orientation:upright;letter-spacing:-1px}#swlivetab.on{right:348px;background:#fff;color:#1E3A8A;border-color:#94a3b8;box-shadow:-3px 2px 8px #0f172a22}#swlivetab.on:hover{background:#eff6ff;color:#1d4ed8;border-color:#1E3A8A}#swlivetab.on .ar{background:#1E3A8A;color:#fff}
#swlive3d{position:absolute;inset:0;z-index:30;background:#f4f7fb;touch-action:none;cursor:grab}#swlive3d canvas{position:absolute;inset:0;width:100%;height:100%}
#swlive3d .tl{position:absolute;left:12px;top:10px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;font:12px var(--ui,sans-serif);color:#0f172a;cursor:default}#swlive3d .tl button,#swlive3d .tl select{font:12px var(--ui,sans-serif);border:1px solid #94a3b8;background:#fff;border-radius:4px;padding:3px 8px;cursor:pointer;color:#0f172a}#swlive3d .tl button.on{background:#dbeafe;border-color:#1E3A8A;color:#1E3A8A;font-weight:700}
#swlive3d .lg{position:absolute;left:12px;top:52px;font:12px var(--ui,sans-serif);color:#0f172a;font-variant-numeric:tabular-nums;pointer-events:none}#swlive3d .lg i{display:block;width:15px;height:150px;margin:4px 0;background:linear-gradient(#f00,#ff0,#0f0,#0ff,#00f);border:1px solid #475569}
#swlive3d .cap{position:absolute;left:12px;bottom:46px;font:600 15px var(--ui,sans-serif);color:#0f172a;font-variant-numeric:tabular-nums;pointer-events:none}#swlive3d .cap small{display:block;font-weight:400;font-size:12px;color:#475569}
#swlive3d .sl{position:absolute;left:12px;bottom:12px;display:flex;gap:8px;align-items:center;cursor:default}#swlive3d .sl input{flex:1;accent-color:#1E3A8A}#swlive3d .sl button{font:12px var(--ui,sans-serif);border:1px solid #94a3b8;background:#fff;border-radius:4px;padding:3px 9px;cursor:pointer;color:#0f172a}
@media(max-width:820px){#swlive{left:0;width:auto;top:44%;border-left:0;border-top:1px solid #b9c4d6}#swlivetab.on{right:10px;top:calc(44% - 34px);writing-mode:horizontal-tb;border:1px solid #94a3b8;border-bottom:0;border-radius:8px 8px 0 0;padding:6px 12px}#swlivetab.on .ar{transform:rotate(90deg)}}@media(prefers-reduced-motion:reduce){#swlive .lv-bar.un i{animation:none;width:100%;opacity:.4}}`;
let P = null, tick = 0;
function build() {
  if (P) return P; const host = $('view') || document.body; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
  P = document.createElement('aside'); P.id = 'swlive'; P.setAttribute('aria-label', T('해석 진행', 'Solver monitor')); P.hidden = true;
  P.innerHTML = `<div class="lv-hd"><div class="lv-top"><b></b><span class="lv-st"></span><button class="x" data-a="fold" title="${T('이 창 닫기 (Esc)', 'Close this panel (Esc)')}" aria-label="${T('닫기', 'Close')}">${T('닫기', 'Close')} ✕</button></div><div class="lv-bar"><i></i></div><div class="lv-sub"><span class="s1"></span><span class="s2"></span></div><div class="lv-bt"><button data-a="pause"></button><button data-a="stop">${T('그만', 'Stop')}</button><button data-a="again">${T('처음부터 다시', 'Restart')}</button><button data-a="report" class="lv-pr">${T('보고서', 'Report')}</button></div><div class="lv-msg note"></div></div>
  <div class="lv-bd"><section class="gr"><h4><span></span><small></small></h4><canvas></canvas></section><section class="vals"><h4>${T('지금 값', 'Current values')}</h4><div class="kv"></div></section><section class="cd"><h4><span>${T('해석 조건', 'Conditions')}</span><small>${T('누가 준 값인지 함께 보임', 'with who set them')}</small></h4><div class="ct"></div></section><section class="ac"><h4><span>${T('AI 작업 기록', 'What the AI did')}</span><small></small></h4><div class="al"></div></section><section><details><summary>${T('솔버가 쓴 글', 'Solver log')}</summary><pre></pre></details></section></div>`;
  host.append(P); const tab = document.createElement('button'); tab.id = 'swlivetab'; tab.type = 'button'; tab.hidden = false; tab.onclick = () => { if (P.hidden) { LS.set('seen', 'open'); open(); } else fold(); }; host.append(tab); setTab();
  ['pointerdown', 'wheel', 'contextmenu', 'dblclick', 'keydown', 'mousedown', 'mouseup', 'pointerup'].forEach(k => { P.addEventListener(k, e => e.stopPropagation()); tab.addEventListener(k, e => e.stopPropagation()); });
  P.addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (a) act(a.dataset.a, a); });
  P.addEventListener('change', e => { const i = e.target.closest('[data-k]'); if (i) edit(i); }); P.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-k]')) e.target.blur(); else if (e.key === 'Escape' && !e.target.matches('input,select,textarea')) fold(); });
  if (!tick) tick = setInterval(() => { if (JOB && !JOB.t1 && !P.hidden) paintHead(); }, 500); return P;
}
function autoOpen() { if (P && !P.hidden) return; build(); if (P.hidden) open(); }
/* 탭 손잡이(12/27 대표님 "열 때·닫을 때 어디를 누를지 알게"): 늘 보이고, 닫힘 = 오른쪽 끝 파란 탭 「‹ 해석 진행 · AI 작업」, 열림 = 창 왼쪽 가장자리에 붙은 흰 탭 「› 닫기」. 같은 탭을 누르면 열고 닫음. */
function setTab() { const t = $('swlivetab'); if (!t || !P) return; const on = !P.hidden, nm = FEA() ? T('해석 진행 · AI 작업', 'Solver · AI') : T('AI 작업', 'AI activity'); t.classList.toggle('on', on); t.innerHTML = `<span class="ar" aria-hidden="true">${on ? '›' : '‹'}</span><span class="lb">${on ? T('닫기', 'Close') : esc(nm)}</span>`; t.title = on ? T(nm + ' 창 닫기 (Esc)', 'Close ' + nm + ' (Esc)') : T(nm + ' 창 열기', 'Open ' + nm); t.setAttribute('aria-expanded', on ? 'true' : 'false'); t.setAttribute('aria-label', t.title); t.hidden = false; }
function toggle() { build(); if (P.hidden) { LS.set('seen', 'open'); open(); } else fold(); }
function open(solve) { build(); P.hidden = false; setTab(); if (solve) LS.set('seen', 'open'); paintAll(); layout(); }
function fold() { if (!P) return; P.hidden = true; setTab(); LS.set('seen', 'fold'); layout(); }
async function act(a) {
  const J = JOB; if (a === 'fold') return fold(); if (!J) return;
  try { if (a === 'pause') { if (J.state === 'pause') { J.act.resume && J.act.resume(); J.set({ state: 'run' }); } else { J.act.pause && J.act.pause(); J.set({ state: 'pause' }); } }
    else if (a === 'stop') J.act.stop && J.act.stop(); else if (a === 'again') { const ch = pend(); await (J.act.restart && J.act.restart(ch, 'user')); }
    else if (a === 'report') window.SWReport && SWReport.dialog(J); } catch (e) { note(String(e.message || e)); }
}
const note = t => { if (P) P.querySelector('.lv-msg').textContent = t; };
/* 조건 바꾸기: 푸는 중 바로 되는 것(live)은 다음 걸음부터, 나머지는 [처음부터 다시]를 눌러야 */
const pend = () => { const o = {}; if (JOB) JOB.cond.forEach(c => { if (c.next != null) o[c.k] = c.next; }); return o; };
function edit(i) { const J = JOB, c = J && J.cond.find(x => x.k === i.dataset.k); if (!c) return; const v = c.opts ? i.value : +i.value;
  if (!c.opts && (!isFinite(v) || i.value.trim() === '' || (c.min != null && v < c.min) || (c.max != null && v > c.max))) { note(T(`${c.n}: ${c.min ?? ''} ~ ${c.max ?? ''} 사이 숫자`, `${c.n}: a number in ${c.min ?? ''} ~ ${c.max ?? ''}`)); i.value = c.v; return; }
  if (String(v) === String(c.v)) { c.next = null; paintCond(); return; }
  try { change(c.k, v, 'user'); } catch (e) { note(String(e.message || e)); i.value = c.v; } }
function change(k, v, by) { const J = JOB, c = J && J.cond.find(x => x.k === k); if (!c) throw new Error(T('그런 조건이 없습니다: ', 'no such condition: ') + k);
  const w = by === 'user' ? T('사람', 'user') : who(by || VIA);
  if (c.live && !J.t1 && J.act.change) { const old = c.v; J.act.change(k, v); c.v = v; c.by = w; c.next = null; J.change({ k, n: c.n, from: old, to: v, u: c.u, by: w, x: J.pts.length ? J.pts[J.pts.length - 1].x : 0 }); note(T(`${c.n} ${old} → ${v} ${c.u || ''} : 지금부터 적용`, `${c.n} ${old} → ${v} ${c.u || ''}: applied from now`)); return 'live'; }
  if (c.fixed) throw new Error(T(c.n + ' 은(는) 여기서 못 바꿉니다', c.n + ' cannot be changed here')); c.next = v; c.nby = w; paintCond(); note(T(`${c.n} 은(는) [처음부터 다시]를 누르면 적용됩니다 — 이미 지나온 변형이 옛 값으로 계산됐기 때문입니다`, `${c.n} applies when you press [Restart]`)); return 'restart'; }

function paintAll() { if (!P || P.hidden) return; paint(); paintCond(); paintActs(); paintLog(); }
let pq = 0; function paint() { if (!P || P.hidden || pq) return; pq = requestAnimationFrame(() => { pq = 0; paintHead(); paintGraph(); paintVals(); }); }
const STN = { run: ['푸는 중', 'Solving'], pause: ['멈춤', 'Paused'], ok: ['끝남', 'Done'], err: ['실패', 'Failed'], stop: ['그만둠', 'Stopped'] };
function paintHead() { const J = JOB, q = s => P.querySelector(s); q('.lv-top b').textContent = J ? J.title : FEA() ? T('해석 진행 · AI 작업', 'Solver · AI activity') : T('AI 작업', 'AI activity'); const s = q('.lv-st'); s.className = 'lv-st ' + (J ? J.state : ''); s.textContent = J ? T(...STN[J.state]) : T('대기', 'Idle');
  q('.lv-bar').style.display = q('.lv-bt').style.display = J ? '' : 'none'; q('details').parentNode.style.display = J ? '' : 'none'; if (!J) { q('.s1').textContent = FEA() ? T('해석을 풀면 여기에 과정이 보입니다', 'Solving shows here') : T('AI 와 커맨드 터미널이 내린 명령입니다', 'Commands from the AI and the terminal'); q('.s2').textContent = ''; return; }
  q('.lv-bar').classList.toggle('un', !J.t1 && !(J.pct > 0)); q('.lv-bar i').style.width = J.pct > 0 ? (J.pct * 100).toFixed(1) + '%' : '';
  const el = (J.t1 || Date.now()) - J.t0 - 0; q('.s1').textContent = (J.stage ? J.stage + ' · ' : '') + hms(el); q('.s2').textContent = J.t1 ? '' : J.pct > 0.03 && J.state === 'run' ? T('남은 시간 약 ', 'about ') + hms(el / J.pct * (1 - J.pct)) + T('', ' left') : '';
  const b = a => q(`[data-a=${a}]`); b('pause').textContent = J.state === 'pause' ? T('이어서', 'Resume') : T('잠시 멈춤', 'Pause'); b('pause').disabled = !!J.t1 || !J.act.pause; b('stop').disabled = !!J.t1 || !J.act.stop; b('again').disabled = !J.act.restart; b('report').disabled = !J.t1 && !J.frames.length; if (J.t1 && J.msg) q('.lv-msg').textContent = J.msg; }
function paintGraph() { const J = JOB, S = P.querySelector('.gr'); if (!J || !J.xy || J.pts.length < 2) { S.style.display = 'none'; return; } S.style.display = ''; S.querySelector('h4 span').textContent = T(...J.xy.title); S.querySelector('h4 small').textContent = T(...(J.xy.sub || ['', '']));
  plot(S.querySelector('canvas'), J.pts.map(p => [p.x, p.y]), { xl: T(...J.xy.x), yl: T(...J.xy.y), xmax: J.xy.xmax, marks: J.changes.map(c => c.x), at: UI.at >= 0 && J.frames[UI.at] ? J.frames[UI.at].px : null }); }
/* 선 그래프 하나 (창·보고서 공용) */
function plot(cv, pts, o) { const d = o.dpr || Math.min(devicePixelRatio || 1, 2), w = o.w || cv.clientWidth || 320, h = o.h || cv.clientHeight || 150, f = o.fs || 11; cv.width = w * d; cv.height = h * d; const g = cv.getContext('2d'); g.scale(d, d); if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, w, h); }
  const sets = o.sets || [{ pts }], all = sets.flatMap(s => s.pts); let x1 = o.xmax || Math.max(...all.map(p => p[0]), 1e-9), x0 = o.xmin ?? 0, y0 = o.ymin ?? Math.min(0, ...all.map(p => p[1])), y1 = o.ymax ?? Math.max(...all.map(p => p[1]), 1e-9) * 1.08;
  const step = r => { const a = Math.pow(10, Math.floor(Math.log10(r))); return r / a > 5 ? a * 2 : r / a > 2 ? a : a / 2; }, L = f * 4, B = f * 2.9, Tt = f * 1.5, R = f * 1.1, X = v => L + (v - x0) / (x1 - x0) * (w - L - R), Y = v => h - B - (v - y0) / (y1 - y0) * (h - B - Tt);
  g.font = `${f}px "Malgun Gothic","Noto Sans KR",sans-serif`; g.lineWidth = 1; const sy = step((y1 - y0) / 2.2), sx = step((x1 - x0) / 2.2); g.textBaseline = 'middle'; g.textAlign = 'right';
  for (let v = Math.ceil(y0 / sy) * sy; v <= y1 + 1e-12; v += sy) { g.strokeStyle = '#e2e8f0'; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - R, Y(v)); g.stroke(); g.fillStyle = '#475569'; g.fillText(+v.toPrecision(4), L - 5, Y(v)); }
  g.textAlign = 'center'; g.textBaseline = 'top'; for (let v = Math.ceil(x0 / sx) * sx; v <= x1 + 1e-12; v += sx) { g.fillStyle = '#475569'; g.fillText(+v.toPrecision(4), X(v), h - B + 4); }
  g.strokeStyle = '#94a3b8'; g.beginPath(); g.moveTo(L, Tt); g.lineTo(L, h - B); g.lineTo(w - R, h - B); g.stroke(); g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillStyle = '#334155'; g.fillText(o.xl || '', w - R, h - 1); g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(o.yl || '', 2, 0);
  (o.marks || []).forEach(v => { if (v == null) return; g.strokeStyle = '#d97706'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(v), Tt); g.lineTo(X(v), h - B); g.stroke(); g.setLineDash([]); });
  const C = ['#1E3A8A', '#c2410c', '#15803d', '#7c3aed']; g.save(); g.beginPath(); g.rect(L - 2, Tt - 4, w - L - R + 6, h - B - Tt + 6); g.clip(); sets.forEach((s, i) => { g.strokeStyle = g.fillStyle = s.color || C[i % 4]; if (s.dots) { s.pts.forEach(p => { g.beginPath(); g.arc(X(p[0]), Y(p[1]), s.r || 2, 0, 7); g.fill(); }); return; } g.lineWidth = s.w || 2; g.lineJoin = 'round'; if (s.dash) g.setLineDash(s.dash); g.beginPath(); s.pts.forEach((p, k) => (k ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.stroke(); g.setLineDash([]); }); g.restore();
  if (sets.length > 1 || sets[0].name) { let lx = L + 8; g.textBaseline = 'middle'; sets.forEach((s, i) => { if (!s.name) return; g.fillStyle = s.color || C[i % 4]; g.fillRect(lx, Tt + 1, f * 1.2, 3); g.fillStyle = '#0f172a'; g.fillText(s.name, lx + f * 1.6, Tt + 3); lx += f * 2.6 + g.measureText(s.name).width; }); }
  const e = o.at != null ? pts.reduce((a, p) => (Math.abs(p[0] - o.at) < Math.abs(a[0] - o.at) ? p : a), pts[0]) : !o.sets && pts.length ? pts[pts.length - 1] : null; if (e && !o.nodot) { g.fillStyle = '#c2410c'; g.beginPath(); g.arc(X(e[0]), Y(e[1]), 4, 0, 7); g.fill(); } }
function paintVals() { const J = JOB, S = P.querySelector('.vals'), L = J && J.values ? J.values(UI.at >= 0 ? J.frames[UI.at] : null) : []; S.style.display = L.length ? '' : 'none'; S.querySelector('.kv').innerHTML = L.map(([n, v]) => `<div><span>${esc(n)}</span><b>${esc(v)}</b></div>`).join(''); }
function paintCond() { if (!P || P.hidden) return; const J = JOB, S = P.querySelector('.cd'), B = S.querySelector('.ct'); S.style.display = J && J.cond.length ? '' : 'none'; if (!J) return; if (B.contains(document.activeElement) && document.activeElement.matches('[data-k]') && document.activeElement.type === 'number') { document.activeElement.onblur = () => setTimeout(paintCond); return; }
  let g = null; const run = !J.t1; B.innerHTML = '<table>' + J.cond.map(c => { let h = ''; if (c.g !== g) { g = c.g; h = `<tr><td class="g" colspan="2">${esc(g)}</td></tr>`; } const v = c.next != null ? c.next : c.v, by = c.next != null ? c.nby : c.by, cls = by === 'AI' ? 'AI' : by === T('사람', 'user') ? 'u' : '';
    const ed = c.fixed || (!J.act.restart && !(c.live && run)) ? esc(typeof v === 'number' ? num(v, 5) : v) : c.opts ? `<select data-k="${esc(c.k)}" class="${c.next != null ? 'ch' : ''}" aria-label="${esc(c.n)}">${c.opts.map(o => `<option value="${esc(o[0])}"${String(o[0]) === String(v) ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : `<input type="number" step="any" data-k="${esc(c.k)}" value="${esc(v)}" class="${c.next != null ? 'ch' : ''}" aria-label="${esc(c.n)}">`;
    return h + `<tr title="${esc(c.why || '')}"><td>${esc(c.n)}${by ? `<span class="by ${cls}">${esc(by)}</span>` : ''}${c.live && run ? `<span class="dot" title="${T('푸는 중에 바꿀 수 있음', 'changeable while solving')}">● ${T('바로', 'live')}</span>` : ''}</td><td class="v">${ed} ${esc(c.u || '')}</td></tr>`; }).join('') + '</table>'
    + (J.act.restart ? `<p class="note">${run && J.act.change ? T('● 바로: 값을 고치면 다음 걸음부터 적용합니다. 나머지는 [처음부터 다시]를 누르면 적용합니다.', '● live: applied from the next step. Others apply on Restart.') : T('값을 고친 뒤 [처음부터 다시]를 누르면 그 조건으로 풉니다.', 'Edit values, then press Restart.')}</p>` : '')
    + (J.changes.length ? `<p class="note"><b>${T('푸는 중에 바꾼 것', 'Changed while solving')}</b><br>${J.changes.map(c => `${esc(c.n)} ${esc(c.from)} → ${esc(c.to)} ${esc(c.u || '')} (${esc(c.by)}${c.x ? ' · ' + num(c.x) + ' mm' : ''})`).join('<br>')}</p>` : ''); }
function paintActs() { if (!P || P.hidden) return; const B = P.querySelector('.al'); P.querySelector('.ac h4 small').textContent = ACTS.length ? T(ACTS.length + '건', ACTS.length + ' items') : ''; B.innerHTML = ACTS.length ? ACTS.slice(-30).reverse().map(a => `<div class="act ${a.state}"><time>${clock(a.t)}</time><span class="by ${a.via ? 'AI' : 'u'}">${esc(a.who)}</span> <code>${esc(a.cmd.length > 220 ? a.cmd.slice(0, 220) + '…' : a.cmd)}</code><small>${a.state === 'run' ? T('하는 중…', 'running…') : (a.state === 'err' ? '✕ ' : '✓ ') + esc(a.msg || '')}</small></div>`).join('') : `<p class="note">${T('외부 AI(MCP)나 커맨드 터미널이 내린 명령과 그 결과가 차례로 남습니다.', 'Commands from the AI (MCP) or the terminal are listed here.')}</p>`; }
let lq = 0; function paintLog() { if (!P || P.hidden || lq) return; lq = setTimeout(() => { lq = 0; const pre = P.querySelector('pre'), J = JOB; const end = pre.scrollTop + pre.clientHeight > pre.scrollHeight - 30; pre.textContent = J ? J.logs.slice(-250).join('\n') : ''; if (end) pre.scrollTop = pre.scrollHeight; }, 250); }

/* ── 3D 화면 ── */
let V = null;
function show3d() { if (V) return V; const host = $('view'); if (!host) return null; V = document.createElement('div'); V.id = 'swlive3d'; V.hidden = true;
  V.innerHTML = `<canvas></canvas><div class="tl"><select data-v="field" aria-label="${T('색으로 볼 값', 'Colour by')}">${Object.keys(FIELDS).map(k => `<option value="${k}">${T(FIELDS[k][1], FIELDS[k][2])}</option>`).join('')}</select><button data-v="half">${T('단면', 'Section')}</button><button data-v="tools">${T('금형', 'Tools')}</button><button data-v="holder">${T('홀더', 'Holder')}</button><button data-v="mesh">${T('격자선', 'Mesh')}</button><button data-v="fit">${T('맞춤', 'Fit')}</button><button data-v="cad">${T('CAD 모델 보기', 'Show CAD model')}</button></div><div class="lg"><b></b><div class="hi"></div><i></i><div class="lo"></div></div><div class="cap"></div><div class="sl"><button data-v="play"></button><input type="range" min="0" value="0" aria-label="${T('시점', 'Time')}"><button data-v="now">${T('지금', 'Latest')}</button></div>`;
  host.append(V); const cv = V.querySelector('canvas'); try { G = new GL3(cv); } catch (e) { V.remove(); V = null; note(T('3D 를 그릴 WebGL2 가 없습니다', 'No WebGL2')); return null; }
  V.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.target !== cv) return; e.preventDefault(); V.setPointerCapture(e.pointerId); const c = G.cam, b = e.button, s = { x: e.clientX, y: e.clientY, yaw: c.yaw, pitch: c.pitch, t: [...c.t] }; V.style.cursor = 'grabbing';
    const mv = q => { const dx = q.clientX - s.x, dy = q.clientY - s.y; if (b === 1 || q.shiftKey) { const m = G.mats(cv.clientWidth, cv.clientHeight), k = c.h / cv.clientHeight; c.t = s.t.map((v, i) => v - (m.x[i] * dx - m.y[i] * dy) * k); } else { c.yaw = s.yaw - dx * 0.008; c.pitch = Math.max(-1.55, Math.min(1.55, s.pitch + dy * 0.008)); } req(); };
    const up = () => { V.removeEventListener('pointermove', mv); V.removeEventListener('pointerup', up); V.removeEventListener('pointercancel', up); V.style.cursor = ''; }; V.addEventListener('pointermove', mv); V.addEventListener('pointerup', up); V.addEventListener('pointercancel', up); });
  V.addEventListener('wheel', e => { e.stopPropagation(); e.preventDefault(); G.cam.h *= Math.exp(e.deltaY * 0.001); req(); }, { passive: false }); ['contextmenu', 'dblclick', 'mousedown', 'mouseup', 'pointerup', 'click'].forEach(k => V.addEventListener(k, e => { e.stopPropagation(); if (k === 'contextmenu') e.preventDefault(); }));
  V.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; const k = b.dataset.v; if (k === 'fit') fit(); else if (k === 'cad') { UI.cad = true; layout(); } else if (k === 'now') { play(0); UI.at = -1; } else if (k === 'play') play(!PLAY); else UI[k] = !UI[k]; req(); paint(); });
  V.querySelector('select').onchange = e => { UI.field = e.target.value; req(); }; V.querySelector('input').oninput = e => { play(0); UI.at = +e.target.value; req(); paint(); }; new ResizeObserver(() => req()).observe(V); return V; }
let PLAY = 0; function play(on) { clearInterval(PLAY); PLAY = 0; if (on && JOB && JOB.frames.length > 1) { if (UI.at < 0 || UI.at >= JOB.frames.length - 1) UI.at = 0; PLAY = setInterval(() => { const n = JOB ? JOB.frames.length : 0; if (!n) return play(0); UI.at = (UI.at + Math.max(1, Math.round(n / 120))) % n; req(); paint(); }, 60); } req(); }
function fit(g) { const J = JOB, c = (g || G || {}).cam; if (!J || !J.x0 || !c) return; let R = 0; for (let i = 0; i < J.x0.length; i += 3) R = Math.max(R, Math.hypot(J.x0[i], J.x0[i + 1])); c.t = [0, 0, -(J.depth || 0) * 0.3]; c.yaw = -Math.PI / 2 + 0.45; c.pitch = 0.4; c.h = Math.max(R * 1.75, (J.depth || 0) * 3.4); }
const has3d = () => !!(JOB && JOB.x0 && !UI.cad);
function layout() { if (has3d()) show3d(); if (!V) return; V.hidden = !has3d() || (P && P.hidden && !isOn()); const w = P && !P.hidden && innerWidth > 820 ? 348 : 0; V.style.right = w + 'px'; V.style.bottom = P && !P.hidden && innerWidth <= 820 ? '56%' : 0; V.querySelector('.sl').style.width = 'min(560px, calc(100% - 24px))'; let b = $('swliveback'); if (UI.cad && JOB && JOB.x0) { if (!b) { b = document.createElement('button'); b.id = 'swliveback'; b.type = 'button'; b.textContent = T('해석 3D 보기', 'Show solver 3D'); b.style.cssText = 'position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:41;border:1px solid #1E3A8A;background:#1E3A8A;color:#fff;border-radius:4px;padding:5px 12px;font:600 12px sans-serif;cursor:pointer'; b.onclick = () => { UI.cad = false; layout(); req(); }; $('view').append(b); } } else if (b) b.remove(); req(); }
function req() { if (drawQ) return; drawQ = requestAnimationFrame(() => { drawQ = 0; draw(); }); }
function draw() { const J = JOB; if (!has3d()) { if (V) V.hidden = true; return; } if (!V) { layout(); return; } if (V.hidden) { V.hidden = false; } const n = J.frames.length, fr = UI.at >= 0 ? J.frames[Math.min(UI.at, n - 1)] : J.frames[n - 1], cv = G.cv, d = Math.min(devicePixelRatio || 1, 2);
  if (!G.fitted || G.fitted !== J) { G.fitted = J; fit(); } const S = scene(J, { frame: fr, field: UI.field, half: UI.half, tools: UI.tools, holder: UI.holder, mesh: UI.mesh }); G.set(S.items); G.draw(Math.max(2, Math.round(cv.clientWidth * d)), Math.max(2, Math.round(cv.clientHeight * d)));
  const q = s => V.querySelector(s), F = FIELDS[UI.field]; q('select').value = UI.field; ['half', 'tools', 'holder', 'mesh'].forEach(k => q(`[data-v=${k}]`).classList.toggle('on', !!UI[k])); q('.lg').style.display = fr ? '' : 'none'; q('.lg b').textContent = T(F[1], F[2]) + (F[3] ? ` (${F[3]})` : ''); q('.hi').textContent = num(S.range[1]); q('.lo').textContent = num(S.range[0]);
  q('.cap').innerHTML = fr && J.caption ? J.caption(fr) : T('푸는 준비', 'Preparing'); const r = q('input'); r.max = Math.max(0, n - 1); r.value = UI.at >= 0 ? UI.at : n - 1; q('.sl').style.display = n > 1 ? '' : 'none'; q('[data-v=play]').textContent = PLAY ? T('■ 멈춤', '■ Stop') : T('▶ 처음부터 보기', '▶ Replay'); q('[data-v=now]').style.display = J.t1 ? 'none' : ''; }

/* ── 일반 해석(fem.js 정적·진동·열·비선형): 조건을 해석 정의에서 뽑음 ── */
function femCond() { const F = window.SWFem, o = []; if (!F) return o; let M; try { M = F.model(); } catch (e) { return o; } const add = (g, n, v, u, why) => o.push({ g, k: g + n, n, v, u, fixed: true, why, by: '' });
  const ph = (F.physList && F.physList().find(x => x.key === F.phys())) || {}; add(T('해석', 'Analysis'), T('해석 종류', 'Type'), ph.name || F.phys(), ''); try { if (F.optText()) add(T('해석', 'Analysis'), T('옵션', 'Options'), F.optText(), ''); } catch (e) { }
  (M.parts || []).forEach(p => { const m = F.mesh(p.comp); add(T('파트·격자', 'Parts and mesh'), p.name || p.comp, m ? `${T('절점', 'nodes')} ${num(m.nodes.length / 3, 6)}${p.mat ? ' · ' + p.mat : ''}` : (p.mat || ''), ''); });
  const im = F.imp && F.imp(); if (im) add(T('파트·격자', 'Parts and mesh'), T('읽은 입력', 'Imported'), im.name, '');
  (M.bcs || []).forEach(b => { const v = b.type === 'force' ? [b.fx, b.fy, b.fz].map(x => +x || 0).join(', ') + ' N' : b.type === 'pressure' ? b.p + ' MPa' : b.type === 'disp' ? [b.ux, b.uy, b.uz].map(x => (x === '' || x == null ? T('자유', 'free') : x)).join(', ') + ' mm' : b.type === 'fixed' ? T('고정', 'fixed') : b.type; add(T('구속·하중', 'Restraints and loads'), F.bcName ? F.bcName(b) : b.name, v, ''); }); return o; }
function femBegin(o) { let title = o.title; const J = begin({ title, kind: 'fem', solver: o.solver, cond: femCond(), act: o.act || {}, xy: o.xy, info: { inp: o.inp } }); J.stage = o.stage || T('행렬 만들고 푸는 중', 'assembling and solving'); return J; }

window.SWLive = { clock, begin, femBegin, femCond, change, open, fold, toggle, on: v => { if (v != null) { LS.set('on', v ? '1' : '0'); if (!v) fold(); } return isOn(); }, job: () => JOB, jobs: () => JOBS, acts: () => ACTS, via: () => VIA, who, GL3, scene, plot, FIELDS, fieldVal, fieldRange, flcAt, num, hms, rainbow, ui: UI, view: () => (G && V && !V.hidden ? G.cv : null), redraw: () => { layout(); req(); }, fit };
const boot = () => { hookRun(); build(); P.hidden = true; if (window.SW && SW.defCommand) SW.defCommand('live', '해석진행', 'on|off | open|fold|toggle | status | pause|resume|stop|restart | set <조건>=<값> … | field thin|ep|mises|fld | section on|off | acts [n=]',
    ['해석 진행 창(기본 켜짐): 푸는 과정 3D·그래프, 조건과 누가 준 값인지, AI 작업 기록. 푸는 중에 멈춤·이어서·조건 바꾸기. 예: live set bhf=5000 · live pause', 'Solver monitor (on by default): live 3D, graph, conditions and who set them, AI activity; pause/resume/change while solving. e.g. live set bhf=5000'], async o => { const a = String(o.pos[0] || 'status').toLowerCase(), J = JOB;
      if (a === 'on' || a === 'off') { SWLive.on(a === 'on'); if (a === 'on') open(); return { text: T('해석 진행 창 ', 'solver monitor ') + a }; } if (a === 'open') { open(); return { text: 'open' }; } if (a === 'fold' || a === 'close') { fold(); return { text: 'fold' }; } if (a === 'toggle') { toggle(); return { text: P.hidden ? 'fold' : 'open' }; }
      if (a === 'acts') return { text: ACTS.slice(-(+o.kv.n || 20)).map(x => `${clock(x.t)} ${x.who}\t${x.cmd}\t${x.state} ${x.msg || ''}`).join('\n') || T('기록 없음', 'none') };
      if (a === 'field') { if (!FIELDS[o.pos[1]]) throw new Error(Object.keys(FIELDS).join(' | ')); UI.field = o.pos[1]; req(); return { text: UI.field }; } if (a === 'section') { UI.half = o.pos[1] !== 'off'; req(); return { text: 'section ' + (UI.half ? 'on' : 'off') }; }
      if (!J) return { text: T('푼 해석이 없습니다', 'no solve yet') };
      if (a === 'pause' || a === 'resume' || a === 'stop') { const f = J.act[a]; if (J.t1 || !f) throw new Error(T('지금은 할 수 없습니다', 'not available now')); f(); if (a !== 'stop') J.set({ state: a === 'pause' ? 'pause' : 'run' }); return { text: a }; }
      if (a === 'restart') { if (!J.act.restart) throw new Error(T('이 해석은 여기서 다시 못 풉니다', 'cannot restart this job')); await J.act.restart(pend(), VIA ? 'ai' : 'user'); return { text: T('바꾼 조건으로 처음부터 다시 풉니다', 'restarted') }; }
      if (a === 'set') { const r = Object.entries(o.kv).map(([k, v]) => `${k}: ${change(k, isFinite(+v) ? +v : v, VIA) === 'live' ? T('지금부터 적용', 'applied now') : T('이미 지나온 변형이 옛 값이라 처음부터 다시 풀어야 적용 — live restart', 'needs a restart — live restart')}`); return { text: r.join('\n') || T('바꿀 값이 없습니다', 'nothing to change') }; }
      const p = J.pts[J.pts.length - 1]; return { text: `${J.title} · ${T(...STN[J.state])} · ${(J.pct * 100).toFixed(0)}% · ${hms((J.t1 || Date.now()) - J.t0)}${J.stage ? ' · ' + J.stage : ''}${J.msg ? '\n' + J.msg : ''}` + (J.values ? '\n' + J.values(null).map(v => v.join(' ')).join(' · ') : ''), state: J.state, pct: J.pct, last: p }; });
};
if (document.readyState === 'complete') boot(); else addEventListener('load', boot);
})();
