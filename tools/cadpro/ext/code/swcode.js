/* 스타캐드 크래프트 — 코드 모델링 (VC 기획서, 대표님 12/15 "모델링은 코드, VS Code 에서 AI 에게 시키면 실시간으로 바뀌게")
   - 폴더를 한 번 연결하면 그 폴더의 .swcad 파일을 감시한다. 저장될 때마다 모델을 비우고 처음부터 다시 실행해 그린다.
   - .swcad = 글 명령(aicmd.js, help 목록) + let 변수 · {식} · for/repeat … end
   - 실행 결과를 같은 폴더에 이름.result.json + 이름.png 로 쓴다 → VS Code 의 AI(Claude Code·Codex·Gemini CLI 아무거나)가 읽고 스스로 고친다.
   - 폴더에 AI 안내 파일(SWCAD_GUIDE.md, CLAUDE.md·AGENTS.md·GEMINI.md)을 놓는다. 이미 있으면 덮어쓰지 않는다.
   규칙(46번): eval·동적 import 없음(식 계산기는 아래에 직접), 알림은 say/notice. 폴더 고르기가 막힌 아티팩트 틀 안에서는 안내만. */
(() => {
'use strict';
if (!window.SW || typeof SW.run !== 'function') return;
const ko = () => !(window.SWLang && SWLang.lang === 'en') && !(window.SWLang && SWLang.ko === false);
const T = (k, e) => (ko() ? k : e);
const tell = t => { if (typeof say === 'function') say(t); else { const m = document.getElementById('msg'); if (m) m.textContent = t; } };
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
// 12/29 대표님 "다른 데서 만들어 준 파일을 열었는데 안 열린다": 맥·채팅에서 받으면 head.swcad.txt 처럼 .txt 가 붙는 일이 많아 그것도 .swcad 로 읽는다
const EXT = /\.swcad(\.txt)?$/i;

/* ───────── 1. 식 계산기 (eval 없음) ───────── */
const FN = { sin: x => Math.sin(x * Math.PI / 180), cos: x => Math.cos(x * Math.PI / 180), tan: x => Math.tan(x * Math.PI / 180),
  asin: x => Math.asin(x) * 180 / Math.PI, acos: x => Math.acos(x) * 180 / Math.PI, atan: x => Math.atan(x) * 180 / Math.PI, atan2: (y, x) => Math.atan2(y, x) * 180 / Math.PI,
  sqrt: Math.sqrt, abs: Math.abs, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor, ceil: Math.ceil, pow: Math.pow, hypot: Math.hypot };
const CONST = { pi: Math.PI, PI: Math.PI };
function calc(src, vars) {
  const s = String(src); let i = 0;
  const err = m => { throw new Error(T(`식 "${s}": ${m}`, `expression "${s}": ${m}`)); };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const peek = () => { ws(); return s[i]; };
  const primary = () => {
    ws(); const c = s[i];
    if (c === '(') { i++; const v = add(); if (peek() !== ')') err(T(') 가 없습니다', 'missing )')); i++; return v; }
    if (c === '-') { i++; return -power(); }
    if (c === '+') { i++; return power(); }
    const mn = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i)); if (mn) { i += mn[0].length; return +mn[0]; }
    const mi = /^[A-Za-z_가-힣][A-Za-z0-9_가-힣]*/.exec(s.slice(i));
    if (mi) { i += mi[0].length; const id = mi[0];
      if (peek() === '(') { const f = FN[id.toLowerCase()]; if (!f) err(T(`모르는 함수 ${id}`, `unknown function ${id}`)); i++; const a = []; if (peek() !== ')') { a.push(add()); while (peek() === ',') { i++; a.push(add()); } } if (peek() !== ')') err(T(') 가 없습니다', 'missing )')); i++; return f(...a); }
      if (Object.prototype.hasOwnProperty.call(vars, id)) return vars[id];
      if (Object.prototype.hasOwnProperty.call(CONST, id)) return CONST[id];
      err(T(`정하지 않은 변수 ${id} (let ${id} = … 먼저)`, `undefined variable ${id} (use let ${id} = … first)`)); }
    err(T(`${c === undefined ? '끝' : c} 을(를) 읽을 수 없습니다`, `unexpected ${c === undefined ? 'end' : c}`));
  };
  const power = () => { const b = primary(); if (peek() === '^') { i++; return Math.pow(b, power()); } return b; };
  const mul = () => { let v = power(); for (;;) { const c = peek(); if (c === '*' || c === '/' || c === '%') { i++; const r = power(); v = c === '*' ? v * r : c === '/' ? v / r : v % r; } else return v; } };
  const add = () => { let v = mul(); for (;;) { const c = peek(); if (c === '+' || c === '-') { i++; const r = mul(); v = c === '+' ? v + r : v - r; } else return v; } };
  const v = add(); ws(); if (i < s.length) err(T(`"${s.slice(i)}" 을(를) 읽을 수 없습니다`, `cannot read "${s.slice(i)}"`));
  if (!isFinite(v)) err(T('값이 숫자가 아닙니다(0 으로 나눔?)', 'not a finite number (division by 0?)'));
  return v;
}
const fmt = v => { const r = Math.round(v * 1e6) / 1e6; return String(Object.is(r, -0) ? 0 : r); };

/* ───────── 2. 펼치기: let · {식} · for/repeat … end → 실행할 줄 목록 [{n, src, text}] ───────── */
function expand(text) {
  const raw = String(text).replace(/^﻿/, '').split(/\r?\n/);
  const L = raw.map((s, k) => ({ n: k + 1, s: (/^\s*ipc\s/i.test(s) ? s : s.replace(/\s+(#|\/\/).*$/, '')).trim() })).filter(o => o.s && !/^(#|\/\/)/.test(o.s));
  const vars = {}, out = [];
  const sub = (s, n) => s.replace(/\{([^{}"':]+)\}/g, (_, e) => { try { return fmt(calc(e, vars)); } catch (x) { x.line = n; throw x; } });
  const blockEnd = (k) => { let d = 0; for (let j = k; j < L.length; j++) { if (/^(for|repeat)\b/i.test(L[j].s)) d++; else if (/^end\b/i.test(L[j].s)) { d--; if (d === 0) return j; } } const e = new Error(T(`${L[k].n}째 줄의 ${L[k].s.split(/\s/)[0]} 에 맞는 end 가 없습니다`, `line ${L[k].n}: no matching end`)); e.line = L[k].n; throw e; };
  let guard = 0;
  const walk = (a, b) => {
    for (let k = a; k < b; k++) {
      const { n, s } = L[k]; if (++guard > 20000) { const e = new Error(T('줄이 2만 개를 넘습니다(반복이 너무 큼)', 'more than 20000 lines (loop too big)')); e.line = n; throw e; }
      let m;
      if ((m = /^let\s+([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)\s*=\s*(.+)$/i.exec(s))) { try { vars[m[1]] = calc(m[2], vars); } catch (x) { x.line = n; throw x; } continue; }
      if ((m = /^for\s+([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)\s*=\s*(.+?)\s+to\s+(.+?)(?:\s+step\s+(.+))?$/i.exec(s))) {
        const e = blockEnd(k); let a0, b0, st; try { a0 = calc(m[2], vars); b0 = calc(m[3], vars); st = m[4] ? calc(m[4], vars) : (b0 >= a0 ? 1 : -1); } catch (x) { x.line = n; throw x; }
        if (!st) { const x = new Error('step = 0'); x.line = n; throw x; }
        for (let v = a0; st > 0 ? v <= b0 + 1e-9 : v >= b0 - 1e-9; v += st) { vars[m[1]] = v; walk(k + 1, e); }
        k = e; continue; }
      if ((m = /^repeat\s+(.+?)(?:\s+as\s+([A-Za-z_가-힣][A-Za-z0-9_가-힣]*))?$/i.exec(s))) {
        const e = blockEnd(k); let N; try { N = Math.round(calc(m[1], vars)); } catch (x) { x.line = n; throw x; }
        const nm = m[2] || 'i'; for (let v = 0; v < N; v++) { vars[nm] = v; walk(k + 1, e); } k = e; continue; }
      if (/^end\b/i.test(s)) { const x = new Error(T('짝 없는 end', 'end without for/repeat')); x.line = n; throw x; }
      out.push({ n, src: s, text: sub(s, n) });
    }
  };
  walk(0, L.length);
  return { lines: out, vars };
}

/* ───────── 3. 폴더·파일 ───────── */
const S = { running: 0, dirty: false, pend: [], flushT: 0, emb: false, dir: null, file: null, stamp: {}, obs: null, poll: 0, busy: false, again: false, last: null, fitted: false, on: false, deb: 0 };
const canFS = (() => { try { return typeof window.showDirectoryPicker === 'function' && window.self === window.top; } catch (e) { return false; } })();
const idb = (mode, fn) => new Promise((ok, no) => { const r = indexedDB.open('swcode', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onerror = () => no(r.error);
  r.onsuccess = () => { try { const tx = r.result.transaction('h', mode); const q = fn(tx.objectStore('h')); tx.oncomplete = () => ok(q && q.result); tx.onerror = () => no(tx.error); } catch (e) { no(e); } }; });
const writeFile = async (name, data) => { const h = await S.dir.getFileHandle(name, { create: true }); const w = await h.createWritable(); await w.write(data); await w.close(); };
// 164번 cdread: 작업 폴더(또는 <이름>_results/) 의 글 파일 읽기 — 하위 폴더는 a/b.inp 꼴
const readBytes = async name => { if (!S.dir) return null; const parts = String(name).split(/[\\/]+/).filter(Boolean); try { let d = S.dir; for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p); const f = await (await d.getFileHandle(parts[parts.length - 1])).getFile(); return { bytes: new Uint8Array(await f.arrayBuffer()), path: S.dir.name + '/' + parts.join('/') }; } catch (e) { return null; } };   // 사진 깔기(photo add file:) — 작업 폴더의 그림
const readFile = async name => { if (!S.dir) return null; const tryAt = async (dir, parts) => { let d = dir; for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p); const f = await (await d.getFileHandle(parts[parts.length - 1])).getFile(); return f.text(); };
  const parts = String(name).split(/[\\/]+/).filter(Boolean); try { return { text: await tryAt(S.dir, parts), path: S.dir.name + '/' + parts.join('/') }; } catch (e) { }
  try { const od = outDir(); return { text: await tryAt(await S.dir.getDirectoryHandle(od), parts), path: S.dir.name + '/' + od + '/' + parts.join('/') }; } catch (e) { } return null; };
const exists = async name => { try { await S.dir.getFileHandle(name); return true; } catch (e) { return false; } };
const listSw = async () => { const o = []; for await (const [nm, h] of S.dir.entries()) if (h.kind === 'file' && EXT.test(nm)) { const f = await h.getFile(); o.push({ nm, t: f.lastModified, size: f.size, f }); } return o; };
// 12/29: 맨 위에 .swcad 가 없을 때 — 압축을 풀면 하위 폴더 안에 들어가는 일이 잦다. 두 단계 아래까지 찾아 .swcad 가 든 폴더를 돌려준다(가장 최근 것)
const SKIP = /^(\.|node_modules$|__MACOSX$|.*_results$)/;
const findSub = async (dir, depth) => { let best = null;
  for await (const [nm, h] of dir.entries()) { if (h.kind !== 'directory' || SKIP.test(nm)) continue;
    let t = 0; try { for await (const [n2, h2] of h.entries()) if (h2.kind === 'file' && EXT.test(n2)) t = Math.max(t, (await h2.getFile()).lastModified); } catch (e) { continue; }
    if (t && (!best || t > best.t)) best = { h, t, path: nm };
    if (!t && depth > 1) { const b = await findSub(h, depth - 1).catch(() => null); if (b && (!best || b.t > best.t)) best = { h: b.h, t: b.t, path: nm + '/' + b.path }; } }
  return best; };
// .swcad 가 끝내 없으면: 폴더에 무엇이 있는지 알려 준다(AI 안내 파일·결과 파일은 빼고)
const OURS = /^(SWCAD_GUIDE\.md|SWCAD_RULES\.md|CLAUDE\.md|AGENTS\.md|GEMINI\.md|\.DS_Store)$|\.result\.json$/i;
const CADF = /\.(stl|stp|step|igs|iges|obj|ply|3mf|glb|catpart|catproduct|catdrawing|part_sw|product_sw|drawing_sw|dxf|dwg)$/i;
const others = async () => { const o = []; try { for await (const [nm, h] of S.dir.entries()) if (h.kind === 'file' && !OURS.test(nm)) o.push(nm); } catch (e) {} return o.sort(); };

const EXAMPLE = `# ★ 예제입니다 — 판 + 구멍 2개 + 필렛. 지우고 새로 쓰셔도 됩니다.
# 3D 는 Product(조립) 안의 Part 로 그려집니다(조립·FEM·로봇을 같은 문서에서 이어서).
# 스타캐드 크래프트 코드 모델 (.swcad) — 저장하면 CAD 화면이 바로 다시 그려집니다
# 문법: 글 명령 한 줄에 하나 + let 변수, {식}, for/repeat … end.  명령 목록은 SWCAD_GUIDE.md
let W = 80      # 가로 mm
let H = 40      # 세로 mm
let T = 10      # 두께 mm
let D = 8       # 구멍 지름

sketch xy
rect 0,0 {W},{H}
pad length={T}
hole d={D} depth={T} x={-(W/2-15)} y=0   # hole x,y = 윗면 가운데 기준
hole d={D} depth={T} x={W/2-15} y=0
fillet r=2
view iso
`;
// AI 안내서 — 한 곳에서 만들고 모든 길에 같은 글을 준다 (12/15 대표님 "처음 AI 시스템에 접속할 때 AI 가 스스로 알게, 내가 주는 게 아니라")
//  · VS Code 폴더: CLAUDE.md·AGENTS.md·GEMINI.md 자동(Claude Code·Codex·Gemini CLI 가 세션 시작 때 스스로 읽음) + SWCAD_GUIDE.md·SWCAD_RULES.md
//  · 크롬 AI: CAD.help() 첫 호출 / 페이지 숨은 글 #ai-guide,  · WebMCP: 첫 도구 호출 답 앞,  · CAD 안 API 대화: 시스템 글
// 모듈 안내 조각 — ext/ai/modules/<모듈>.md (index.json 순서). 각 모듈 스레드가 코드와 같은 커밋에서 고침 (12/16 대표님 "해석 프로그램을 만들면 AI 안내서도 같이")
const MODS = { text: '', at: 0 };
const MODBASE = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + '../ai/modules/' : location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'ext/ai/modules/';
async function loadMods() {
  try {
    const ix = await (await fetch(MODBASE + 'index.json', { cache: 'no-cache' })).json(); const out = [];
    for (const m of ix.modules || []) { try { const r = await fetch(MODBASE + m + '.md', { cache: 'no-cache' }); if (r.ok) out.push((await r.text()).trim()); } catch (e) {} }
    MODS.text = out.join('\n\n'); MODS.at = Date.now();
  } catch (e) {}
  return MODS.text;
}
const modsReady = loadMods();
// 따로 떼어 낼 수 있는 확장(예: ext/usage)은 자기 안내 조각을 window.SWGuideParts 에 넣는다 → 그 파일을 빼면 안내서에서도 함께 빠짐
const modText = () => [MODS.text, ...(window.SWGuideParts || [])].filter(Boolean).join('\n\n') || '(module guides are loading — ask again in a moment, or read ext/ai/modules/*.md)';
function guide(kind) {
  const cmds = (SW.commands ? SW.commands() : []).filter(c => !/^(ipc|cmd|macro|wait)$/.test(c.name));
  const folder = kind !== 'browser';
  return `# Star CAD Craft (스타 CAD 크래프트, formerly Starworks Craft CAD) — AI guide

**Rule 0 — work folder and modeling standard first, by command (대표님 12/25, the CAD default):** at startup the CAD shows "작업 폴더부터 정하세요" and then the Precision window. Do NOT click them — settle both with commands: \`workdir\` (JSON: mode folder|browser|vscode|none|unsupported, startWindow, precisionWindow) → \`workdir last\` (the remembered disk folder; works without a click while the browser still allows it, else it answers needsClick) or \`workdir browser\` (browser storage folder StarCAD, never needs a click; read files with \`workdir files\` / \`workdir read <path>\`, download with \`workdir get <path>\`) or \`workdir none\` → \`precision fast|0.1|0.01\` (closes the Precision window; \`precision\` alone = state). Opening the CAD with \`?workdir=browser&precision=0.1\` in the address does both without any window. A new disk folder can only be chosen by a person (browser rule) — then ask the user to press the button once. In VS Code the opened folder is the work folder.

**Rule 1 — text commands first (always, without being told):** when you are connected to this CAD (VS Code folder, Claude in Chrome, WebMCP, the CAD chat panel), drive it with Command Terminal text commands (in a .swcad file, \`CAD.run("…")\`, or the cad_run tool). Every workbench — Part, Sketch, Assembly, Drafting, Robot, FEM, Flow, Scan — has commands that do in one line what its dialogs do field by field. Do not click menus or fill dialogs one field at a time. Use the mouse/screenshots only when the user asks for it or no command exists; then tell the user which command is missing. **Show the conditions, then ask before solving (대표님 12/16):** this tool exists so the user can SEE the model, mesh, constraints and loads (boundary conditions) and catch a wrong face or direction. For an analysis, build model + mesh + fixes + loads (or \`flow example knife\` + its walls/speeds) with commands so the symbols are visible in the 3D view, then STOP and ask one question: "3D 창에서 조건(구속·하중·속도)을 보시고 풀까요, 아니면 바로 풀까요?" Run \`fem solve\` / \`flow solve\` only after the answer — unless the user already said to solve automatically. In a .swcad file, save it first WITHOUT the solve line and add the solve line after the answer. Examples/defaults are fine for setting it up; do not write plan documents or ask a list of questions before showing it. **Analysis is one module (only the analysis type changes):** the menus/commands give mesh + analysis domain and the combined conditions (loads, flow speed …). Anything the menus and commands do not cover — a new algorithm, a missing analysis type, refining the mesh during a run — is the AI's job: build it with the procedures in the Starworks CAE library (starworks-cae-library: AGENTS.md first, then MODULES.md section 7 (how the AI adds algorithms and material models), nonlinear/numerical/NUM-010_AI_ADAPTIVE_REMESH.md (mesh refinement during a run), module AI_GUIDE.md; new solvers are Rust), run it, and bring the result back into this CAD.

Star CAD Craft is an AI-connected CAE system that runs in the browser: it analyzes the physics of robots and products, drives the robot from the results, and shows how the product deforms and moves (scan comparison, inspection, structural/flow/EM/composite analysis, robot control; Rust/WebAssembly engine; workbenches Part Design, Sketcher, GSD, Assembly, Drafting, Robot, FEM, Flow, Scan). Modeling is the means; review, inspection, analysis and prediction are the purpose.
Units are **mm and degrees**. Put the bottom face on the XY plane (Z=0) and main edges along X/Y. Reply to the user in Korean (polite 존댓말) when they write Korean.

## How you can drive it
1. **Code file (.swcad)** — the model *is* a text program. In a folder connected from the CAD (Tools > Code Modeling: Connect Folder), every save of a \`*.swcad\` file makes the CAD run it — it continues from where the last run left off when the lines that already ran are unchanged (see **result** below), otherwise it redraws from the start — then writes back
   - \`<name>.result.json\` — \`ok\`, \`error {line, msg, src}\`, every executed line with OK/ERR, created tree names, final tree, variables, elapsed ms, \`time\`
   - \`<name>.png\` — picture of the 3D view after the run
   Loop: edit + save → wait ~2 s → read result.json (its \`time\` must be newer than your save) → fix \`error.line\` → save again.
   **New task → new file.** Start every new job in its own new file (e.g. \`knife_flow.swcad\`) — never overwrite, back up or reuse another .swcad (robot, block…) to make the view run it. In VS Code the 3D view always runs the .swcad that was saved or written last (also files your tools write to disk), and a run that cannot continue starts from an empty Product, so you do not need \`new product\` / \`newpart enter\` before flow or fem.
   In VS Code, saving a .swcad opens the 3D view by itself. While it runs, result.json says \`"status": "opening"\` or \`"running"\` — wait 3 s and read again (FEM solve can take 5–30 s); \`"status": "done"\` is the real result. Do not ask the user to open the view.
2. **Command Terminal** (status bar input, "커맨드 터미널") — the same commands, typed one line at a time.
3. **In the page with JavaScript** (Claude in Chrome etc.): \`await CAD.run("sketch xy; rect 0,0 100,50; pad length=20")\`, \`await CAD.state()\`, \`await CAD.look()\`, \`CAD.click / drag / type / key / menu\`. \`SW.run(text)\` is the raw form. \`SWCode.runText(swcadText)\` runs a whole .swcad program (variables and loops included).

## .swcad syntax
| line | meaning |
|---|---|
| \`# …\` or \`// …\` | comment (also at line end) |
| \`let NAME = expr\` | variable (can be set again) |
| \`{expr}\` | replaced by the computed number inside any command line |
| \`for i = 0 to 3 [step 1]\` … \`end\` | loop |
| \`repeat N [as k]\` … \`end\` | loop N times, counter \`i\` (or k) = 0,1,… |
| anything else | one CAD command (table below); \`;\` also separates commands |

Expressions: \`+ - * / % ^ ( )\`, \`sin cos tan asin acos atan atan2\` (degrees), \`sqrt abs min max round floor ceil pow hypot\`, \`pi\`.

\`\`\`
# bracket.swcad
let W = 80
let H = 40
let T = 10
sketch xy
rect 0,0 {W},{H}
pad length={T}
for k = 0 to 2
  hole d=6 depth={T} x={(k-1)*25} y=0   # hole x,y are measured from the CENTER of the body top face
end
fillet r=2
view iso
\`\`\`

## Commands (from the running CAD, ${new Date().toISOString().slice(0, 10)})
| command | args | meaning |
|---|---|---|
${cmds.map(c => `| \`${c.name}\` | ${String(c.args || '').replace(/\|/g, '\\|')} | ${String(c.desc || '').replace(/\|/g, '/')} |`).join('\n')}

Start state: each run starts a fresh **Product (assembly) with one Part edited in place** — so assembly, FEM, robot, CAM and scan work can follow in the same document. Use \`back\` to return to the Product, \`newpart enter\` for another part. If the first line is \`new part\` / \`new product\`, that line decides instead.
Two-way: work done on the screen (menus, buttons, Command Terminal) is appended to the end of the .swcad — typed commands as they are, menu actions as \`ipc {…}\` lines (replayable; keep them as they are or rewrite them as commands). Work the code cannot rebuild (opened files, FEM, scan, robot) is written as a \`# (screen) …\` comment; the next run redraws from the code without asking and result.json \`warn\` says what screen work was dropped. View-only actions (camera, robot view) are not written.
Notes: enter a sketch with \`sketch xy|yz|zx|Plane.N\`; points are \`x,y\` in that sketch plane (yz: H→Y V→Z, zx: H→Z V→X). \`pad\`/\`pocket\` close the sketch themselves and use the last closed sketch.
\`hole\`, \`fillet\`, \`chamfer\`, \`shell\` act on the active body. **\`hole x= y=\` are offsets from the center of the body's top face**, not sketch coordinates (a 80×40 block made by \`rect 0,0 80,40\` has its holes at x=-25…25, y=-5…5). Tree names look like Sketch.1, Pad.1, Pocket.1. The CAD often starts in a Product (Product1 with Part1); in a Product, \`sketch xy\` edits the current part in place.
## Analysis, robot and other modules in the same file
${modText()}
Keep the modeling lines above the fem/robot lines and **append** new lines at the end — then only the new lines run. result.json gets \`fem\` (maxDisp/maxMises with node and coordinates, ux/uy/uz ranges) and \`out\` (result files) after fem solve; read any result as text with \`result fem\` / \`result read <name>\`.

Only the commands in this table exist — do not invent others; if something is missing, say so to the user.

## Starworks design rules
${folder ? 'The full design rules built into the CAD are in **SWCAD_RULES.md** in this folder — read it once and follow it for the whole session.' : 'The design rules built into the CAD: `await CAD.help("rules",1)` and the next pages (browser tool results are cut near 1000 characters, so read in pages). Write options as key:value (key=value also works).'}
`;
}
const MARK_A = '<!-- STAR-CAD-CRAFT GUIDE START (written by the CAD; edits inside are replaced) -->', MARK_B = '<!-- STAR-CAD-CRAFT GUIDE END -->';
async function placeGuides() {
  await modsReady;
  const g = guide('folder');
  await writeFile('SWCAD_GUIDE.md', g);                         // 명령 목록은 CAD 판에 맞춰 늘 새로
  let rules = ''; try { rules = window.SWAIRules ? await SWAIRules.text() : ''; } catch (e) {}
  if (rules) await writeFile('SWCAD_RULES.md', '# Starworks design rules (built into Star CAD Craft)\n\n' + rules);
  // 각 AI 도구가 세션 시작 때 스스로 읽는 이름. 사람이 쓴 글이 있으면 그대로 두고 표시한 칸만 바꿈
  for (const [f, imp] of [['CLAUDE.md', '@SWCAD_RULES.md'], ['AGENTS.md', 'Also read SWCAD_RULES.md in this folder once.'], ['GEMINI.md', '@SWCAD_RULES.md']]) {
    let old = ''; try { old = await (await (await S.dir.getFileHandle(f)).getFile()).text(); } catch (e) {}
    const block = MARK_A + '\n' + g + (rules ? '\n' + imp + '\n' : '') + MARK_B;
    const i = old.indexOf(MARK_A), j = old.indexOf(MARK_B);
    const out = i >= 0 && j > i ? old.slice(0, i) + block + old.slice(j + MARK_B.length) : (old ? old.replace(/\s*$/, '\n\n') : '') + block + '\n';
    if (out !== old) await writeFile(f, out);
  }
}

/* ───────── 4. 실행 ───────── */
const shot = async () => {
  try { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const v = document.getElementById('view') || document.body; const cv = [...v.querySelectorAll('canvas')].filter(c => c.width > 40 && c.height > 40).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!cv) return null; const k = Math.min(1, 1280 / cv.width), c2 = document.createElement('canvas'); c2.width = Math.round(cv.width * k); c2.height = Math.round(cv.height * k);
    const g = c2.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c2.width, c2.height); g.drawImage(cv, 0, 0, c2.width, c2.height);
    return await new Promise(r => c2.toBlob(r, 'image/png'));
  } catch (e) { return null; }
};
// 12/16 대표님 "처음에 어셈블리 상태로 여는 게 목적" → 코드도 Product1 조립 안의 새 Part 를 제자리 편집하며 그린다(조립·FEM·로봇을 같은 문서에서 이어 씀).
// 코드 첫 줄이 new part / new product 면 그 줄이 정한 대로(자동 Product 없음).
const resetModel = async (own) => {
  const st = () => SW.state() || {};
  try { if (window.SWFem && SWFem.reset) SWFem.reset(); } catch (e) { }
  if ((st().docs || []).length) { SW.cmd('CloseAllDocuments'); for (let k = 0; k < 40 && (st().docs || []).length; k++) await sleep(50); }
  if (st().wb === 'sk') SW.cmd('ExitSketcher');
  if (own) return;
  const r1 = await SW.run('new product'); if (!r1.ok) return;
  for (let k = 0; k < 40 && !(SW.tree && SW.tree().some(n => n.kind === 'prod' || /^Product/.test(n.name))); k++) await sleep(50);
  await SW.run('newpart enter');
};
/* 12/25 대표님 "명령을 할 때마다 왜 처음부터 다시 하지?" → 이어서 실행.
   지난번에 성공한 줄이 그대로 앞에 있으면 그 뒤(새로 붙인 줄·지난번에 틀린 줄부터)만 실행한다.
   해석 줄(fem·analysis·material·result)만 바뀌었으면 모델은 그대로 두고 해석만 비우고 첫 해석 줄부터 다시.
   보기 줄(view·fit 등)만 바뀐 것은 그 줄부터 이어서. 그 밖(모델 줄이 바뀜·화면에서 코드로 못 되살리는 작업·문서가 바뀜)은 처음부터.
   처음부터 하려면: VS Code "이 파일 실행"(Star CAD Craft: Run), 화면 칩 누르기, 또는 파일에 #@full 줄. */
const NEU = /^(view|fit|shade|edges|wire|measure|tree|state|sel|help|wait|iconcols|asm\s+list|analysis\s+status|fem\s+(result|mesh\s+quality|play|stop|vtu|video)|result)\b/i;
const ANA = /^(fem|analysis|material|result)\b/i;
const fingerprint = () => { try { return JSON.stringify([(SW.state() || {}).docs || [], SW.tree ? SW.tree().map(n => n.name) : []]); } catch (e) { return ''; } };
function plan(ex, name, force) {
  const P = S.prev, B = ex.lines.map(l => l.text);
  if (force || !P || P.file !== name || S.dirty) return { mode: 'full', start: 0 };
  if (P.fp !== fingerprint()) return { mode: 'full', start: 0, why: 'screen' };
  const A = P.lines; let k = 0; while (k < A.length && k < B.length && A[k] === B[k]) k++;
  if (k === A.length || A.slice(k).every(t => NEU.test(t))) return { mode: 'append', start: k };
  const fa = A.findIndex(t => ANA.test(t));
  if (fa >= 0 && fa <= k && A.slice(fa).every(t => ANA.test(t) || NEU.test(t))) return { mode: 'analysis', start: fa };
  return { mode: 'full', start: 0 };
}
async function runText(text, name, force) {
  const t0 = performance.now(), res = { file: name || '(text)', time: new Date().toISOString(), ok: true, ms: 0, lines: [], error: null, tree: [], vars: {} };
  let ex;
  try { ex = expand(text); res.vars = Object.fromEntries(Object.entries(ex.vars).map(([k, v]) => [k, +fmt(v)])); }
  catch (e) { res.ok = false; res.error = { line: e.line || 0, msg: String(e.message || e) }; res.ms = Math.round(performance.now() - t0); return res; }
  // 12/16 대표님: 코드 실행이 확인 창에 막혀 AI 가 멈춤 → 묻지 않고 코드대로 다시 그리고, 지운 화면 작업은 결과에 적는다
  if (S.dirty) res.warn = T('코드로 되살릴 수 없는 화면 작업(# (화면) 줄)은 다시 그리며 지웠습니다 — 필요하면 그 작업을 글 명령으로 코드에 적으세요', 'On-screen work the code cannot rebuild (# (screen) lines) was cleared by the redraw — write it as commands in the code if needed');
  const pl = plan(ex, res.file, force || /^\s*#@full\b/im.test(String(text))), P = S.prev;
  res.run = { mode: pl.mode, from: pl.start < ex.lines.length ? ex.lines[pl.start].n : null, reused: pl.start };
  res.run.note = pl.mode === 'full' ? T('처음부터 다시 그렸습니다', 'Redrawn from the start') + (pl.why === 'screen' ? T(' (화면에서 모델이 바뀜)', ' (the model was changed on screen)') : '')
    : pl.mode === 'analysis' ? T(`모델은 그대로 두고 해석만 ${res.run.from}째 줄부터 다시 했습니다`, `Kept the model; re-ran the analysis from line ${res.run.from}`)
    : T(`앞 ${pl.start}줄은 지난번 상태를 그대로 쓰고 ${res.run.from || '-'}째 줄부터 이어서 실행했습니다`, `Reused the first ${pl.start} lines; continued from line ${res.run.from || '-'}`);
  const done = pl.mode === 'full' ? [] : P.lines.slice(0, pl.start), kept = pl.mode === 'full' ? [] : P.entries.slice(0, pl.start);
  kept.forEach(e => res.lines.push(Object.assign({}, e, { cached: true })));
  S.running++; try {
  if (pl.mode === 'full') { await resetModel(ex.lines.length && /^new\b/i.test(ex.lines[0].text)); S.dirty = false; S.pend = []; try { if (window.SWOut) SWOut.clear(); } catch (e) { } }
  else if (pl.mode === 'analysis') { try { if (window.SWFem && SWFem.reset) SWFem.reset(); } catch (e) { } }
  for (const L of ex.lines.slice(pl.start)) {
    const r = await SW.run(L.text); const ln = (r.lines || [])[0] || {};
    const one = { line: L.n, src: L.src, run: L.text, ok: !!r.ok, msg: String(r.msg || ''), created: r.created || [] };
    if (L.text !== L.src) one.run = L.text; else delete one.run;
    res.lines.push(one);
    if (!r.ok) { res.ok = false; res.error = { line: L.n, msg: one.msg, src: L.src }; break; }
    done.push(L.text); kept.push(one);
    if (!S.on && !S.manual) break;
  }
  if (!S.fitted && res.ok) { SW.cmd('FitAll'); S.fitted = true; await sleep(150); }
  } finally { await sleep(60); S.running--; }
  res.tree = SW.tree ? SW.tree().map(n => n.name) : [];
  try { res.docs = (SW.state() || {}).docs || []; } catch (e) { res.docs = []; }
  try { const f = window.SWFemSummary && SWFemSummary(); if (f) res.fem = f; } catch (e) { }
  // 12/25 결과 보관함(ext/common/swout.js): 해석 요약(최대값의 절점·좌표, 방향별 변위)과 이번 실행에서 생긴 파일 목록
  try { if (window.SWOut) { const d = SWOut.last(); if (d && res.fem) res.fem = Object.assign({}, res.fem, d);
    const fl = SWOut.list().filter(e => e.at >= res.time);
    res.out = { dir: SWOut.sink() ? outDir() : null, files: fl,
      how: SWOut.sink() ? T('파일은 dir 폴더에 있습니다. 글로 보려면 커맨드 result read <이름>', 'Files are in the dir folder. To read as text: command result read <name>')
        : T('이 판에서는 파일이 보관함(메모리)에만 있습니다 — .swcad 에 result read <이름> [page:N] 줄을 넣거나 터미널에서 읽으십시오. 명령으로 내려받은 것은 브라우저 내려받기 폴더(Downloads)에도 갑니다', 'Files are only in the in-memory store here — add a line "result read <name> [page:N]" or type it in the terminal. Downloads made by commands also go to the browser Downloads folder') }; } } catch (e) { }
  S.prev = { file: res.file, lines: done, entries: kept, fp: fingerprint() };
  res.ms = Math.round(performance.now() - t0);
  return res;
}
async function runFile(force) {
  if (!S.dir) return;
  if (S.busy) { S.again = true; return; }
  S.busy = true;
  try {
    do {
      S.again = false;
      let files = await listSw();
      if (!files.length) {
        const sub = await findSub(S.dir, 2).catch(() => null);
        if (sub) {   // 하위 폴더에 있으면 그 폴더를 작업 폴더로 옮겨 잇는다
          const from = S.dir.name; S.dir = sub.h; S.stamp = {}; S.file = null; useSink(); try { await idb('readwrite', st => st.put(sub.h, 'dir')); } catch (e) {} watch();
          tell(T(`"${from}" 맨 위에는 .swcad 가 없고 하위 폴더 "${sub.path}" 안에 있어 그 폴더로 옮겨 이었습니다`, `No .swcad at the top of "${from}" — found one in subfolder "${sub.path}", so that folder is now connected`));
          files = await listSw(); force = true;
        }
      }
      if (!files.length) {
        const L = await others(); S.others = L;
        if (S.noneFor !== S.dir) { S.noneFor = S.dir;   // 칩만으로는 놓치기 쉬워 한 번은 알림으로
          const cad = L.filter(n => CADF.test(n)), txt = L.filter(n => /\.(txt|md|py|js|scad)$/i.test(n) || !/\./.test(n));
          const list = L.length ? L.slice(0, 8).join(', ') + (L.length > 8 ? ` … (${L.length})` : '') : T('(빈 폴더)', '(empty)');
          const how = cad.length ? T(`3D·도면 파일(${cad.slice(0, 3).join(', ')})은 코드가 아니라서 파일 > 열기로 엽니다.`, `3D/drawing files (${cad.slice(0, 3).join(', ')}) are not code — open them with File > Open.`)
            : txt.length ? T(`글 파일이면 이름 끝을 .swcad 로 바꿔 주세요 (예: ${txt[0].replace(/\.[^.]*$/, '')}.swcad).`, `If it is a text model, rename it to end in .swcad (e.g. ${txt[0].replace(/\.[^.]*$/, '')}.swcad).`)
            : T('코드 모델은 이름이 .swcad 로 끝나야 합니다.', 'A code model must end in .swcad.');
          if (typeof notice === 'function') notice(T(`작업 폴더 "${S.dir.name}" 에 .swcad 파일이 없습니다`, `No .swcad file in work folder "${S.dir.name}"`), T('폴더에 있는 것: ', 'In the folder: ') + list + ' — ' + how);
          else tell(how); }
        chip('none'); break; }
      // 고른 파일이 없거나 사라졌으면 가장 최근에 바뀐 .swcad
      let f = files.find(x => x.nm === S.file);
      const changed = files.filter(x => S.stamp[x.nm] !== x.t + ':' + x.size);
      if (changed.length && !force) f = changed.sort((a, b) => b.t - a.t)[0];
      if (!f) f = files.sort((a, b) => b.t - a.t)[0];
      files.forEach(x => { S.stamp[x.nm] = x.t + ':' + x.size; });
      if (!force && !changed.length) break;
      S.file = f.nm; const full = !!force; force = false;
      chip('run');
      const text = await f.f.text();
      const res = await runText(text, f.nm, full);
      S.last = res;
      const base = f.nm.replace(EXT, '');
      try { await writeFile(base + '.result.json', JSON.stringify(res, null, 2));
        const png = await shot(); if (png) await writeFile(base + '.png', png); } catch (e) { console.warn('swcode 결과 파일', e); }
      chip(res.ok ? 'ok' : 'err');
      tell(res.ok ? T(`코드 ${f.nm}: ${res.lines.length} 명령 실행 (${(res.ms / 1000).toFixed(1)}초)`, `Code ${f.nm}: ran ${res.lines.length} commands (${(res.ms / 1000).toFixed(1)} s)`)
                  : T(`코드 ${f.nm}: ${res.error.line}째 줄 오류 — ${res.error.msg}`, `Code ${f.nm}: error at line ${res.error.line} — ${res.error.msg}`));
    } while (S.again);
  } finally { S.busy = false; }
}
const kick = () => { clearTimeout(S.deb); S.deb = setTimeout(() => runFile(false), 300); };

/* ───────── 5. 감시 ───────── */
function watch() {
  unwatch(); S.on = true;
  if (typeof window.FileSystemObserver === 'function') {
    try { S.obs = new FileSystemObserver(recs => { if (recs.some(r => EXT.test((r.relativePathComponents || []).join('/') || (r.changedHandle && r.changedHandle.name) || ''))) kick(); });
      S.obs.observe(S.dir).catch(() => { S.obs = null; }); } catch (e) { S.obs = null; }
  }
  // 감시 API 가 없거나 놓치는 경우를 대비해 0.8초 간격 비교도 함께 (가벼움: 파일 이름·시각만)
  S.poll = setInterval(() => { if (!S.busy) runFile(false); }, 800);
}
function unwatch() { S.on = false; if (S.obs) { try { S.obs.disconnect(); } catch (e) {} S.obs = null; } clearInterval(S.poll); S.poll = 0; }

async function connect(h, o) {   // o.noExample: 시작 작업 폴더(workdir.js)로 연결할 때는 예제 model.swcad 를 만들지 않음
  if (!h) {
    if (!canFS) { if (window.notice) notice(T('코드 모델링', 'Code modeling'), T('폴더 연결은 홈페이지판·설치판(크롬·엣지)에서 됩니다. 아티팩트 틀 안에서는 브라우저가 막습니다.', 'Folder connection works in the homepage / installed app (Chrome, Edge). It is blocked inside the artifact frame.')); return false; }
    try { h = await window.showDirectoryPicker({ id: 'swcode', mode: 'readwrite' }); } catch (e) { return false; }
  }
  if (h.requestPermission && await h.queryPermission({ mode: 'readwrite' }) !== 'granted' && await h.requestPermission({ mode: 'readwrite' }) !== 'granted') { chip('perm'); S.pending = h; return false; }
  S.dir = h; S.pending = null; S.stamp = {}; S.file = null; S.fitted = false; useSink();
  try { await idb('readwrite', s => s.put(h, 'dir')); } catch (e) {}
  const files = await listSw();
  if (!files.length && !(o && o.noExample)) await writeFile('model.swcad', EXAMPLE);
  await placeGuides().catch(e => console.warn('swcode 안내 파일', e));
  watch();
  tell(T(`코드 모델링: 폴더 "${h.name}" 연결 — .swcad 를 저장하면 바로 다시 그립니다`, `Code modeling: folder "${h.name}" connected — saving a .swcad redraws at once`));
  await runFile(true);
  return true;
}
function stop() { unwatch(); S.dir = null; useSink(); chip('off'); tell(T('코드 모델링 감시를 껐습니다', 'Code modeling watch stopped')); }
async function appendMacro() {
  if (!S.dir || !S.file) return tell(T('먼저 코드 폴더를 연결하세요', 'Connect a code folder first'));
  const lines = SW.macro ? SW.macro.lines() : []; if (!lines.length) return tell(T('매크로 기록이 없습니다 — 명령 칸에 macro start 로 기록을 시작하세요', 'No macro lines — start with "macro start"'));
  const h = await S.dir.getFileHandle(S.file); const old = await (await h.getFile()).text();
  await writeFile(S.file, old.replace(/\s*$/, '\n') + `\n# ── 화면에서 기록한 조작 (${new Date().toLocaleString()}) ──\n` + lines.join('\n') + '\n');
  tell(T(`${lines.length} 줄을 ${S.file} 끝에 붙였습니다`, `Appended ${lines.length} lines to ${S.file}`));
}


/* ───────── 5b. 화면 → 코드 (12/16 대표님 "양방향"): 화면에서 한 작업을 .swcad 끝에 한 줄씩 붙인다 ─────────
   - 명령 칸(커맨드 터미널)에 친 줄은 그 글 그대로, 메뉴·단추로 한 모델 작업은 "ipc {…}" 줄(다시 실행 가능)로.
   - 코드로 다시 만들 수 없는 작업(파일 열기·FEM·스캔·로봇 등)은 주석으로만 남기고 S.dirty 표시 → 다음 다시 그릴 때 묻지 않고 result.warn 에 적는다(12/16).
   - 로봇 보기·동기화(cam·mesh·pose_mesh 등)는 적지 않는다.
   - 보기(회전·확대·고르기) 같은 것은 적지 않는다. */
const NOISE = /^(pick|drag|wheel|view|hide|mode|ready|skview|lat|save|measure|sketchcancel|robotframe)$/;
const NOREP = /^(file|fem|scan|robot|subd|material)$/;
const ROBOTVIEW = /^(cam|mesh|pose_mesh|frame|curve|view|sel|select|hide|show|state|tree|sync|overlay|pick)/i;   // 로봇 보기·화면 맞춤 — 코드에 안 적음
const FEMVIEW = /^(view|show|hide|sel|select|state|tree|pick|play|stop|legend|scale)/i;
const VIEWCMD = /^(Fit|View|Zoom|Pan|Rotate|Select|Clear|Highlight|Camera|Persp|Ortho|Power|Undo|Redo)/;
const recOn = () => !!S.file && !S.running && (S.emb || (S.on && S.dir));
function onRec(o) {
  if (o.kind === 'error' || o.kind === 'read' || !recOn()) return;
  let line = '';
  if (o.kind === 'line') line = o.text;
  else if (o.kind === 'ipc') {
    const v = o.v || {}, t = String(v.t || '');
    if (NOISE.test(t)) return;
    if (t === 'robot' && ROBOTVIEW.test(String(v.op || ''))) return;
    if (t === 'fem' && FEMVIEW.test(String(v.op || ''))) return;
    if (NOREP.test(t) || !o.keep) {
      if (NOISE.test(t)) return;
      const what = t === 'file' ? T(`파일 열기 ${v.name || ''}`, `opened file ${v.name || ''}`) : `${t} ${v.op || v.c || ''}`.trim();
      line = '# ' + T(`(화면) ${what} — 코드로 다시 만들 수 없는 작업`, `(screen) ${what} — not reproducible from code`);
      S.dirty = true;
      if (S.pend[S.pend.length - 1] === line) return;
    } else {
      if (t === 'cmd' && VIEWCMD.test(String(v.c || ''))) return;
      line = 'ipc ' + o.s;
    }
  }
  if (!line) return;
  if (S.prev && S.prev.file === S.file && !/^#/.test(line)) { S.prev.lines.push(line); S.prev.entries.push({ line: 0, src: line, ok: true, msg: 'on screen', created: [] }); clearTimeout(S.fpT); S.fpT = setTimeout(() => { if (S.prev) S.prev.fp = fingerprint(); }, 1500); }   // 12/25 화면에서 한 줄은 이미 실행된 것 → 다음 실행 때 다시 하지 않음
  S.pend.push(line); clearTimeout(S.flushT); S.flushT = setTimeout(flushRec, 1200);
}
async function flushRec() {
  const lines = S.pend.splice(0); if (!lines.length || !S.file) return;
  const head = '# ── ' + T('화면에서 한 작업', 'done on screen') + ' ' + new Date().toLocaleString() + ' ──';
  if (S.emb) { postEmb({ op: 'append', name: S.file, head, lines }); return; }
  if (!S.dir) return;
  try {
    const h = await S.dir.getFileHandle(S.file); const old = await (await h.getFile()).text();
    const add = (S.lastHead && old.trimEnd().endsWith(S.lastTail || '\u0000')) ? lines.join('\n') : head + '\n' + lines.join('\n');
    const txt = old.replace(/\s*$/, '\n') + add + '\n';
    await writeFile(S.file, txt); S.lastHead = head; S.lastTail = lines[lines.length - 1];
    const f = await (await S.dir.getFileHandle(S.file)).getFile(); S.stamp[S.file] = f.lastModified + ':' + f.size;   // 내가 쓴 것은 다시 그리지 않음
    tell(T(`화면 작업 ${lines.length}줄을 ${S.file} 에 적었습니다`, `Wrote ${lines.length} on-screen line(s) to ${S.file}`));
  } catch (e) { console.warn('swcode 기록', e); }
}
if (SW.onRecord) SW.onRecord(onRec);
let postEmb = () => {};

/* ───────── 6. 화면: 상태 칩 · Tools 메뉴 ───────── */
const css = document.createElement('style');
// 칩은 아래 상태줄(#status) 안 맨 왼쪽에 붙임 — 떠 있으면 아래 도구 막대 아이콘을 가림(12/27 대표님 지적). 상태줄이 없을 때만 떠 있게.
css.textContent = '#swcode-chip{position:fixed;left:8px;bottom:28px;z-index:59;font:12px var(--ui,sans-serif);background:var(--field,#fff);color:var(--ink,#0f172a);border:1px solid var(--line,#b9c4d6);border-radius:4px;padding:2px 8px;cursor:pointer;box-shadow:0 2px 6px rgba(15,23,42,.15);max-width:60vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
  '#status>#swcode-chip{position:static;flex:0 1 auto;max-width:40%;font-size:11px;line-height:15px;padding:0 6px;box-shadow:none;margin-right:2px}' +
  '#swcode-chip[hidden]{display:none}#swcode-chip .ok{color:var(--ok,#16a34a)}#swcode-chip .er{color:var(--cancel,#dc2626)}';
document.head.append(css);
const chipEl = document.createElement('span'); chipEl.id = 'swcode-chip'; chipEl.hidden = true; chipEl.setAttribute('role', 'status');
{ const st = document.getElementById('status'); if (st) st.prepend(chipEl); else document.body.append(chipEl); }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function chip(k) {
  const f = esc(S.file || ''), r = S.last;
  const m = { off: '', none: T(`작업 폴더 ${esc((S.dir && S.dir.name) || '')} (.swcad 없음${S.others && S.others.length ? ' · 다른 파일 ' + S.others.length + '개' : ''})`, `Work folder ${esc((S.dir && S.dir.name) || '')} (no .swcad${S.others && S.others.length ? ' · ' + S.others.length + ' other file(s)' : ''})`), run: T(`코드 ${f} … 실행 중`, `Code ${f} … running`),
    ok: r ? T(`코드 ${f} <b class="ok">✓</b> ${r.lines.length}줄 ${(r.ms / 1000).toFixed(1)}초`, `Code ${f} <b class="ok">✓</b> ${r.lines.length} lines ${(r.ms / 1000).toFixed(1)} s`) : '',
    err: r && r.error ? T(`코드 ${f} <b class="er">✗ ${r.error.line}째 줄</b> ${esc(r.error.msg)}`, `Code ${f} <b class="er">✗ line ${r.error.line}</b> ${esc(r.error.msg)}`) : '',
    perm: T('코드 폴더: <b>다시 연결</b> (눌러서 허락)', 'Code folder: <b>reconnect</b> (click to allow)') }[k] || '';
  chipEl.innerHTML = m; chipEl.hidden = !m; chipEl.dataset.k = k; chipEl.title = r && r.error && r.error.src ? r.error.src : '';
}
chipEl.onclick = () => { if (chipEl.dataset.k === 'perm' && S.pending) return connect(S.pending); runFile(true); };

const items = () => [{ sep: true },
  { label: T('코드 모델링: 폴더 연결...', 'Code Modeling: Connect Folder...'), en: 'Code Modeling: Connect Folder...', fn: () => connect() },
  { label: T('코드 모델링: 지금 다시 실행', 'Code Modeling: Run Now'), en: 'Code Modeling: Run Now', fn: () => runFile(true) },
  { label: T('코드 모델링: 매크로 기록을 코드에 붙이기', 'Code Modeling: Append Macro to Code'), en: 'Code Modeling: Append Macro to Code', fn: appendMacro },
  { label: T('코드 모델링: 감시 끄기', 'Code Modeling: Stop Watching'), en: 'Code Modeling: Stop Watching', fn: stop }];
const mi0 = window.menuItems;
if (typeof mi0 === 'function') window.menuItems = n => { const it = mi0(n); return n === 'Tools' && Array.isArray(it) ? it.concat(items()) : it; };

// 다음에 켤 때: 기억한 폴더의 허락이 살아 있으면 바로 감시, 아니면 칩으로 "다시 연결"
(async () => { if (!canFS || navigator.webdriver) return; try { const h = await idb('readonly', s => s.get('dir')); if (!h) return;
  for (let k = 0; k < 900 && !(window.SWWEB ? SWWEB.ready : true); k++) await sleep(100);
  if (window.SWWorkDir) return;   // 12/25: 시작 작업 폴더 창(ext/common/workdir.js)이 기억한 폴더 다시 잇기를 맡음
  if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') connect(h); else { S.pending = h; S.file = h.name; chip('perm'); } } catch (e) {} })();

// VS Code 확장(Star CAD Craft)의 웹뷰 안 틀(iframe)로 열렸을 때: 확장이 파일 글을 보내면 실행하고 결과·그림을 돌려준다(파일 쓰기는 확장이 함)
/* 12/25 결과 파일 자리: <이름>_results/ (VS Code = 확장이 .swcad 옆에 씀, 홈페이지 폴더 연결 = 그 폴더 안) */
const SAVEJOB = new Map(); let saveSeq = 0;
const outDir = () => (S.file ? S.file.replace(EXT, '') : 'model') + '_results';
const b64u8 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const sinkExt = e => new Promise((ok, no) => { const id = 'sv' + (++saveSeq); SAVEJOB.set(id, { ok, no }); setTimeout(() => { if (SAVEJOB.has(id)) { SAVEJOB.delete(id); no(new Error('no answer from the VS Code extension')); } }, 60000);
  postEmb(Object.assign({ op: 'save', id, dir: outDir(), name: e.name, file: S.file }, e.text != null ? { text: e.text } : { b64: b64u8(e.bytes || new Uint8Array(0)) })); });
const sinkDir = async e => { const d = await S.dir.getDirectoryHandle(outDir(), { create: true }); const h = await d.getFileHandle(e.name, { create: true }); const w = await h.createWritable(); await w.write(e.text != null ? e.text : (e.bytes || new Uint8Array(0))); await w.close(); return outDir() + '/' + e.name; };
function useSink() { if (!window.SWOut) return; if (S.emb && S.saveCap) SWOut.setSink(sinkExt); else if (!S.emb && S.dir) SWOut.setSink(sinkDir); else SWOut.setSink(null); }
const PCJOB = new Map(); let pcSeq = 0;
// 내 PC 로 풀기(VS Code 확장): .inp 를 확장에 넘기면 확장이 포트란 솔버(없으면 한 번 설치)로 풀고 .frd 를 돌려줌 — 대표님 12/16
function pcSolve(inp, onStatus) { if (!S.emb || !postEmb) return Promise.resolve({ err: 'VS Code 확장 안에서만 내 PC 로 풀 수 있습니다' });
  return new Promise(ok => { const id = 'pc' + (++pcSeq); PCJOB.set(id, { ok, onStatus }); postEmb({ op: 'pcsolve', id, name: inp.name, text: inp.text, module: inp.module }); }); }
const EMB = (() => { try { return window.parent !== window && /[?&]source=vscode\b/.test(location.search); } catch (e) { return false; } })();
if (EMB) {
  const post = m => window.parent.postMessage(Object.assign({ sw: 'swcad' }, m), '*');
  S.emb = true; postEmb = post;
  addEventListener('message', async e => {
    if (e.source !== window.parent || !(/^vscode-webview:\/\//.test(String(e.origin)) || (navigator.webdriver && /[?&]swtest=1\b/.test(location.search))) || !e.data || e.data.sw !== 'swcad') return;
    const d = e.data;
    if (d.op === 'run') { if (S.pend.length) { clearTimeout(S.flushT); await flushRec(); } S.file = d.name; chip('run'); S.manual = true; let res; try { res = await runText(String(d.text || ''), d.name, !!d.force); } finally { S.manual = false; }
      S.last = res; chip(res.ok ? 'ok' : 'err');
      let png = null; try { const b = await shot(); if (b) png = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); } catch (x) {}
      post({ op: 'result', name: d.name, seq: d.seq, res, png }); }
    if (d.op === 'caps') { S.pcCap = !!d.pcsolve; S.saveCap = !!d.save; useSink(); }   // 0.1.8+: save = .swcad 옆 <이름>_results/ 에 파일 쓰기
    if (d.op === 'saved' && SAVEJOB.has(d.id)) { const j = SAVEJOB.get(d.id); SAVEJOB.delete(d.id); d.err ? j.no(new Error(d.err)) : j.ok(d.path || null); }   // 확장 0.1.6+ 만 내 PC 풀기를 앎 (옛 확장이면 브라우저로)
    if (d.op === 'pcsolve-status' && PCJOB.has(d.id)) { const j = PCJOB.get(d.id); if (j.onStatus) j.onStatus(d.text); }
    if (d.op === 'pcsolve-result' && PCJOB.has(d.id)) { const j = PCJOB.get(d.id); PCJOB.delete(d.id); j.ok(d.err ? { err: d.err } : { frd: d.frd, json: d.json, ms: d.ms }); }
    if (d.op === 'guide') { await modsReady; let rules = ''; try { rules = window.SWAIRules ? await SWAIRules.text() : ''; } catch (x) {} post({ op: 'guide', guide: guide('folder'), rules }); }
  });
  (async () => { for (let k = 0; k < 1200 && !(window.SWWEB ? SWWEB.ready : true); k++) await sleep(100); await sleep(800); post({ op: 'ready', ver: (document.getElementById('ver') || {}).textContent || '' }); })();
}

window.SWCode = { dir: () => S.dir, readFile, readBytes, pcSolve, canPc: () => !!(S.emb && S.pcCap), canSave: () => !!(window.SWOut && SWOut.sink()), outDir, plan: () => S.prev && { file: S.prev.file, lines: S.prev.lines.length }, busy: () => !!(S.busy || S.running), modsReady, reloadMods: loadMods, connect, stop, runNow: () => runFile(true), runText: (t, o) => { S.manual = true; return runText(t, undefined, !!(o && o.full)).finally(() => { S.manual = false; }); }, expand, calc, guide: k => guide(k || 'browser'), state: () => ({ on: S.on, file: S.file, last: S.last, folder: S.dir && S.dir.name, dirty: S.dirty, pending: S.pend.length }) };
})();
