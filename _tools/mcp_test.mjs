// 외부 AI 연결(starcad-mcp) 시험: 설치 → 실제 크롬 페이지와 연결 → CAD·CAM·오피스 작업. 윈도우·맥·리눅스 공통
//   node _tools/mcp_test.mjs [크롬 실행 파일]
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..'), work = mkdtempSync(join(tmpdir(), 'swmcp-')), win = process.platform === 'win32', mac = process.platform === 'darwin';
let bad = 0; const test = (name, ok, note = '') => { if (!ok) bad++; console.log(ok ? '합격' : '실패', name, ok ? '' : String(note).slice(0, 600)); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = createServer((q, r) => {
  let f = join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  try { if (statSync(f).isDirectory()) f = join(f, 'index.html'); const b = readFileSync(f); r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://localhost:${server.address().port}`;

// 1. 설치: 빈 홈 폴더에서
const home = join(work, 'home'), desk = win ? join(home, 'AppData', 'Roaming', 'Claude') : mac ? join(home, 'Library', 'Application Support', 'Claude') : join(home, '.config', 'Claude');
mkdirSync(desk, { recursive: true }); writeFileSync(join(desk, 'claude_desktop_config.json'), '{"mcpServers":{"other":{"command":"x"}}}');
const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, 'AppData', 'Roaming'), LOCALAPPDATA: join(home, 'AppData', 'Local'), STARCAD_BASE: base + '/tools/starcad-mcp', SWCAE_URL: pathToFileURL(join(root, 'tools/starcad-cae')).href + '/' };
const run = (cmd, args) => new Promise((r) => { const p = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (o += d)); p.on('error', (e) => r({ code: -1, o: String(e) })); p.on('close', (code) => r({ code, o })); });
let exe;
if (win) { const f = join(work, 'starcad-mcp.exe'); copyFileSync(join(root, 'tools/starcad-mcp/starcad-mcp.exe'), f); const r = await run(f, ['setup']); exe = join(home, 'AppData', 'Local', 'StarCAD', 'bin', 'starcad-mcp.exe'); test('설치', r.code === 0 && existsSync(exe), r.o); }
else { const r = await run('sh', ['-c', `curl -fsSL ${base}/tools/starcad-mcp/install.sh | sh`]); exe = join(home, '.local', 'bin', 'starcad-mcp'); test('설치', r.code === 0 && existsSync(exe), r.o); }
const conf = JSON.parse(readFileSync(join(desk, 'claude_desktop_config.json'), 'utf8'));
test('Claude 데스크톱에 등록, 원래 설정 유지', conf.mcpServers.starcad?.command === exe && conf.mcpServers.other?.command === 'x', JSON.stringify(conf));
{ // 0.3: 미리 보기는 바꾸지 않음 · 빼기는 우리 줄만 빼고 사본을 남김 · 다시 넣기
  const d = await run(exe, ['setup', '--dry-run', '--json']); let j = {}; try { j = JSON.parse(d.o.trim().split('\n').pop()); } catch {}
  test('미리 보기(--dry-run --json)', d.code === 0 && Array.isArray(j.apps) && j.apps.some((a) => a.app === 'claude-desktop' && a.action === 'unchanged'), d.o);
  const u = await run(exe, ['uninstall', '--yes', '--only', 'claude-desktop', '--json']); let k = {}; try { k = JSON.parse(u.o.trim().split('\n').pop()); } catch {}
  const c2 = JSON.parse(readFileSync(join(desk, 'claude_desktop_config.json'), 'utf8'));
  test('빼기: 우리 줄만 빠지고 사본 남음', u.code === 0 && !c2.mcpServers.starcad && c2.mcpServers.other?.command === 'x' && k.backup_dir && existsSync(k.backup_dir), u.o);
  const r2 = await run(exe, ['setup', '--yes', '--only', 'claude-desktop']);
  test('다시 넣기(--yes --only)', r2.code === 0 && JSON.parse(readFileSync(join(desk, 'claude_desktop_config.json'), 'utf8')).mcpServers.starcad?.command === exe, r2.o);
}

// 2. AI 앱처럼 말 걸기
const mcp = spawn(exe, ['--no-open'], { env, stdio: ['pipe', 'pipe', 'inherit'] }); let buf = '', n = 0; const wait = new Map();
mcp.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); wait.get(m.id)?.(m); wait.delete(m.id); } });
const ask = (method, params) => new Promise((r, j) => { const id = ++n, t = setTimeout(() => j(new Error('답 없음: ' + method + ' ' + (params?.name || ''))), 180000); wait.set(id, (m) => { clearTimeout(t); r(m); }); mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const tool = async (name, args = {}) => { const r = (await ask('tools/call', { name, arguments: args })).result; return { bad: !!r.isError, text: r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), image: r.content.some((c) => c.type === 'image') }; };
const chrome = process.argv[2] || process.env.CHROME_PATH || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const open = [];
/** 페이지를 열고 연결될 때까지 기다린다 */
async function page(app, path) {
  const p = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1500,900', '--lang=ko', '--remote-debugging-port=0', `--user-data-dir=${join(work, app)}`, base + path], { stdio: 'ignore' }); open.push(p);
  for (let i = 0; i < 90; i++) { if (JSON.parse((await tool('app_status')).text).find((a) => a.app === app)?.connected) return test(app + ' 연결', true); await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error(app + ' 페이지가 연결되지 않음');
}
// 그래픽카드 없는 시험 컴퓨터에서 크롬 네 개를 함께 켜면 너무 느려 하나씩 한다
const step = async (name, f) => { const t = Date.now(); try { await f(); } catch (e) { test(name, false, e.stack || e); } open.splice(0).forEach((p) => p.kill()); console.log(`  ${name} ${Math.round((Date.now() - t) / 1000)}초`); };
await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
const names = (await ask('tools/list', {})).result.tools.map((t) => t.name);
test('도구 목록', ['cad_run', 'draft_run', 'cam_run', 'office_run'].every((t) => names.includes(t)), names.join(' '));

const out = join(work, 'out'); mkdirSync(out);
const saved = (f, head) => existsSync(f) && readFileSync(f).subarray(0, head.length).toString('latin1') === head;
// 솔버 묶음(0.3.3): 물어본 뒤에만 받아 놓고, 놓은 솔버로 실제 해석 — 윈도우·리눅스. 맥은 없다고 알려야 함
await step('PC 솔버', async () => {
    test('도구 목록에 cae_solver', names.includes('cae_solver'), names.join(' '));
    const a = await tool('cae_solver', { command: 'install' }); const l0 = await tool('cae_solver', { command: 'list' });
    if (mac) { const m = await tool('cae_solver', { command: 'install', yes: true }); return test('맥: 솔버 묶음이 없다고 알림', m.bad && /Windows/.test(m.text), m.text); }
    test('동의 전에는 받지 않음', !a.bad && /ASK FIRST/.test(a.text) && /No Starworks solver/.test(l0.text), a.text + l0.text);
    const i = await tool('cae_solver', { command: 'install', yes: true }); test('솔버 묶음 설치', !i.bad && /Installed solver set/.test(i.text) && /swtherm/.test(i.text) && /swblank/.test(i.text) && /swform/.test(i.text) && /swdrape/.test(i.text), i.text);
    const cae = join(home, 'AppData', 'Local', 'StarCAD', 'cae')   // 이 시험은 모든 OS 에서 LOCALAPPDATA 를 주므로 자리가 같음;
    const r = await tool('cae_solver', { command: 'start', solver: 'swtherm', args: ['run', join(cae, 'examples', 'swtherm', 'nafems-t3.k'), 't3'], folder: out, wait_s: 50 }); test('열전달 예제(NAFEMS T3) 61.32', !r.bad && /exit 0/.test(r.text) && /61\.32/.test(r.text), r.text);
    const d = await tool('cae_solver', { command: 'start', solver: 'swstep', args: ['demo', 'block'], out: 'block.step', folder: out }); const m = await tool('cae_solver', { command: 'start', solver: 'swstep', args: ['mesh', 'block.step', '--h', '10', '-o', 'block.k'], folder: out, wait_s: 50 });
    test('STEP 예제 → 격자', !d.bad && !m.bad && existsSync(join(out, 'block.k')), d.text + m.text);
    const p = await tool('cae_solver', { command: 'start', solver: 'swshow', args: [join('t3', 'result.vtk'), '--png', 't3.png'], folder: out }); test('결과 그림', !p.bad && saved(join(out, 't3.png'), '\x89PNG'), p.text);
    const b = await tool('cae_solver', { command: 'start', solver: 'swblank', args: ['blk', '--deck-only'], folder: out }); test('블랭킹 덱 만들기', !b.bad && existsSync(join(out, 'blk', 'blank.k')), b.text);
    // 긴 해석: 'still running' 이면 건 번호로 끝날 때까지 이어 봄(최대 12분)
    const longRun = async (args) => { let r = await tool('cae_solver', { ...args, command: 'start', folder: out, wait_s: 50 }); const id = (r.text.match(/job (\d+)/) || [])[1];
      for (let n = 0; n < 16 && id && /still running/.test(r.text); n++) r = await tool('cae_solver', { command: 'status', id: +id, wait_s: 50 }); return r; };
    const g = await tool('cae_solver', { command: 'start', solver: 'rdcup', args: ['RC01.k'], folder: out }); const f = await longRun({ solver: 'swform', args: ['--run', 'RC01.k', 'rc'] });
    let peak = 0; if (existsSync(join(out, 'rc', 'rcforc'))) for (const l of readFileSync(join(out, 'rc', 'rcforc'), 'latin1').split('\n')) { const m = l.match(/^\s*master\s+1\s+time\s+\S+\s+x\s+\S+\s+y\s+\S+\s+z\s+(\S+)/); if (m) peak = Math.max(peak, Math.abs(+m[1]) * 4 / 1000); }
    let sm = 0; const gc = join(out, 'rc', 'glstat.csv'); if (existsSync(gc)) { const t = readFileSync(gc, 'utf8').trim().split('\n'); const c = t[0].split(',').findIndex(x => x.trim() === 'F_blank-punch_N'); const v = t.slice(1).map(l => Math.abs(+l.split(',')[c]) * 4 / 1000); for (let i = 4; i < v.length - 4; i++) { let q = 0; for (let j = -4; j <= 4; j++) q += v[i + j]; sm = Math.max(sm, q / 9); } }
    // 접촉 힘은 시점마다 흔들림: 한 시점 최댓값(rcforc)은 17 kN 안팎, 9개 시점 이동 평균 최댓값(glstat.csv)이 보고값 14.7 kN
    test('둥근 펀치 성형(rdcup → swform) 최대 힘: 다듬은 값 ' + sm.toFixed(2) + ' kN(13.7~15.7), 한 시점 ' + peak.toFixed(2) + ' kN(15~19)', !g.bad && !f.bad && /exit 0/.test(f.text) && sm > 13.7 && sm < 15.7 && peak > 15 && peak < 19, g.text + f.text);
    const dr = await longRun({ solver: 'swdrape', args: ['drape', '--mesh', '6'] }); const rf = join(out, 'drape', '결과_반구드레이핑.md'); const sh = existsSync(rf) ? (readFileSync(rf, 'utf8').match(/최대 전단각 \*\*([0-9.]+)/) || [])[1] : '';
    test('PCM 반구 드레이핑(평직) 최대 전단각 30~36°: ' + sh, !dr.bad && /exit 0/.test(dr.text) && +sh > 30 && +sh < 36, dr.text);
  });
await step('3D CAD', async () => {
    await page('cad', '/tools/cadpro/index.html?mcp=1');
    await new Promise((r) => setTimeout(r, 4000));
    const r = await tool('cad_run', { commands: 'sketch xy; rect 0,0 100,50; exit; pad length:20' }); test('3D CAD 돌출', !r.bad && /OK pad/i.test(r.text), r.text);
    const s = await tool('cad_screenshot'); test('3D CAD 화면 그림', s.image, s.text);
  });
await step('CAM', async () => {
    await page('cam', '/tools/cam/?mcp=1');
    const dxf = join(work, 'plate.dxf'), L = (a, b, c, d) => `0\nLINE\n8\n0\n10\n${a}\n20\n${b}\n11\n${c}\n21\n${d}\n`;
    writeFileSync(dxf, '0\nSECTION\n2\nENTITIES\n' + L(0, 0, 80, 0) + L(80, 0, 80, 50) + L(80, 50, 0, 50) + L(0, 50, 0, 0) + '0\nCIRCLE\n8\n0\n10\n40\n20\n25\n40\n4\n0\nENDSEC\n0\nEOF\n');
    const o = await tool('cam_open', { path: dxf }); test('CAM 도면 열기', !o.bad, o.text);
    const r = await tool('cam_run', { job: { thick: 10, ops: [{ kind: 'drill', dia: 8 }, { kind: 'contour', chains: ['c1'], depth: 'through' }] }, out_dir: out }); test('CAM 경로와 NC 검사', !r.bad && saved(join(out, 'O0001.nc'), '%'), r.text);
  });
await step('한글', async () => {
    await page('hwp', '/tools/hwp/?mcp=1&lang=ko');
    const r = await tool('office_run', { app: 'hwp', calls: [{ tool: 'insert_paragraphs', args: { position: 'end', paragraphs: ['시험 보고서'] } }] }); test('한글 쓰기', !r.bad, r.text);
    const f = join(out, 't.hwp'), s = await tool('office_save', { app: 'hwp', path: f }); test('한글 저장', !s.bad && saved(f, '\xd0\xcf\x11\xe0'), s.text);
  });
await step('엑셀', async () => {
    await page('excel', '/tools/office-editor/?app=excel&lang=ko&mcp=1');
    const r = await tool('office_run', { app: 'excel', calls: [{ tool: 'xlsx_set_cells', args: { sheet: 'Sheet1', range: 'A1:A3', values: [[2], [3], ['=A1*A2']] } }, { tool: 'xlsx_get_cells', args: { sheet: 'Sheet1', range: 'A3' } }] }); test('엑셀 계산', !r.bad && /\[\[6/.test(r.text), r.text);
    const f = join(out, 't.xlsx'), s = await tool('office_save', { app: 'excel', path: f }); test('엑셀 저장', !s.bad && saved(f, 'PK'), s.text);
  });
mcp.kill(); server.close();
console.log(bad ? `실패 ${bad}건` : '모든 시험 통과'); process.exit(bad ? 1 : 0);
