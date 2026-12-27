// 설치된 판 자동 시험: node _offline/check.mjs <주소> <크롬 실행 파일> [화면 저장 폴더]
// 내 컴퓨터 밖으로 나가는 요청을 모두 끊고, 프로그램마다 화면이 열리는지와 대표 작업을 확인합니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const [site, exe, shots = 'offline-shots'] = process.argv.slice(2);
fs.mkdirSync(shots, { recursive: true });
const origin = new URL(site).origin;
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const say = (ok, name, note = '') => { if (!ok) bad++; console.log(`${ok ? '통과' : '실패'}  ${name}${note ? '  — ' + note : ''}`); };

async function visit(name, url, act) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 860 }, locale: 'ko-KR', acceptDownloads: true });
  await context.route((u) => /^(https?|wss?):$/.test(u.protocol) && u.origin !== origin, (r) => r.abort('internetdisconnected'));
  const page = await context.newPage(), outside = new Set(), missing = new Set(), errors = [];
  context.on('request', (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && u.origin !== origin) outside.add(u.host + u.pathname); });
  context.on('response', (r) => { if (r.status() >= 400) missing.add(new URL(r.url()).pathname); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  page.on('dialog', (d) => d.accept().catch(() => {}));
  let note = '', ok = true;
  try {
    await page.goto(origin + url, { waitUntil: 'load', timeout: 120000 });
    note = await act(page) ?? '';
  } catch (e) { ok = false; note = String(e).split('\n')[0].slice(0, 200); }
  await page.screenshot({ path: path.join(shots, name + '.png') }).catch(() => {});
  for (const p of missing) if (/(sw|_sw|coi-serviceworker)\.js$/.test(p) || p.startsWith('/__installed/')) missing.delete(p);   // 첫 화면이 깐 프로그램 표시 파일을 물어봄(없으면 404 가 정상)
  if (missing.size) ok = false;
  say(ok, name, [note, missing.size && '없는 파일 ' + [...missing].slice(0, 5), outside.size && '끊은 외부 요청 ' + [...outside].slice(0, 5), errors.length && '화면 오류 ' + errors.slice(0, 3).join(' | ')].filter(Boolean).join(' / '));
  await context.close();
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const only = process.env.ONLY?.split(',');
const tests = {
  첫화면: () => visit('첫화면', '/', async (p) => { await p.waitForSelector('.apps a'); return `${await p.locator('.apps a').count()}개 프로그램`; }),
  '2D_CAD': () => visit('2D_CAD', '/starworks-2dcad/', async (p) => {
    await p.evaluate(() => localStorage.setItem('opencadstudio.automation', '1')); await p.reload();
    const plate = fs.readFileSync(fileURLToPath(new URL('sample/plate.dxf', import.meta.url))).toString('base64');
    const r = await p.evaluate(async (plate) => {
      await window.ocsControl.ready;
      const ask = (q) => window.ocsControl.request({ request_id: 'c' + Math.random(), ...q }, { timeoutMs: 90000 });
      const opened = await ask({ op: 'open', name: 'plate.dxf', data_base64: plate });
      if (!opened.ok) throw new Error('DXF 열기 실패: ' + opened.error);
      await ask({ op: 'new' });
      const s = await ask({ op: 'state' });
      const f = await ask({ op: 'save', name: 't.dwg', target_format: 'dwg', target_version: 'AC1032', document_id: s.document_id });
      const again = await ask({ op: 'open', name: 't.dwg', data_base64: f.result.data_base64 });
      if (!again.ok) throw new Error('DWG 열기 실패: ' + again.error);
      return f.result.data_base64;
    }, plate);
    const dwg = path.join(shots, '시험.dwg');
    fs.writeFileSync(dwg, Buffer.from(r, 'base64'));
    if (fs.readFileSync(dwg).subarray(0, 6).toString() !== 'AC1032') throw new Error('DWG 저장 결과가 다름');
    // 2D CAD 만 깐 설치판에는 뷰어가 없음: 그때는 저장까지만 확인
    if (!(await p.request.head(origin + '/tools/sw_viewer.html')).ok()) return 'DXF·DWG 열기, DWG 저장 (뷰어 없음)';
    await p.goto(origin + '/tools/sw_viewer.html');
    await p.locator('input[type=file]').first().setInputFiles(dwg);
    await p.getByText('DWG 2018').first().waitFor({ timeout: 60000 });
    return 'DXF·DWG 열기, DWG 저장, 뷰어에서 열기';
  }),
};
const pages = { CAM: '/tools/cam/', 조각기_CAM: '/coupon-tool/cam.html', '3D_CAD': '/tools/cadpro/index.html', 로봇_A0509: '/tools/robot/a0509.html', 로봇_T6: '/tools/robot/t6b602s.html', 한글_편집기: '/tools/hwp/', 워드: '/tools/office-editor/?app=word&lang=ko', 엑셀: '/tools/office-editor/?app=excel&lang=ko', 파워포인트: '/tools/office-editor/?app=ppt&lang=ko', CAD_뷰어: '/tools/sw_viewer.html', 오피스_뷰어: '/tools/office/doc_viewer.html', 라이선스: '/licenses/' };
const special = {
  // 뷰어만 깔아도 DXF·PDF(pdf.js)·STL 이 열리는지 (홈페이지로 새지 않는지는 visit 이 봄)
  CAD_뷰어: async (p) => {
    const maker = await browser.newPage(), pdf = path.join(shots, 'viewer-test.pdf'), stl = path.join(shots, 'viewer-test.stl');
    await maker.setContent('<h1>PDF 시험</h1>'); await maker.pdf({ path: pdf }); await maker.close();
    fs.writeFileSync(stl, 'solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid t\n');
    const file = p.locator('input[type=file]').first();
    const shown = (...words) => p.waitForFunction((w) => w.every((s) => document.body.innerText.includes(s)), words, { timeout: 30000, polling: 500 });
    await file.setInputFiles(fileURLToPath(new URL('sample/plate.dxf', import.meta.url)));
    await shown('plate.dxf', '474');
    await p.goto(origin + '/tools/sw_viewer.html', { waitUntil: 'load' }); await wait(1500); await file.setInputFiles(pdf);
    await p.waitForFunction(() => window.pdfjsLib, null, { timeout: 30000, polling: 500 }); await shown('viewer-test.pdf', 'PDF');
    await p.goto(origin + '/tools/sw_viewer.html', { waitUntil: 'load' }); await wait(1500); await file.setInputFiles(stl);
    await shown('viewer-test.stl', 'ASCII STL');
    return 'DXF·PDF·STL 열기';
  },
  오피스_뷰어: async (p) => {
    const maker = await browser.newPage(), pdf = path.join(shots, 'office-test.pdf');
    await maker.setContent('<h1>PDF 시험</h1>'); await maker.pdf({ path: pdf }); await maker.close();
    await p.locator('input[type=file]').first().setInputFiles(pdf);
    await p.waitForFunction(() => window.pdfjsLib, null, { timeout: 30000, polling: 500 }); await wait(2000);
    return 'PDF 열기';
  },
  한글_편집기: async (p) => { await wait(8000); await p.mouse.click(560, 420); await p.keyboard.type('오프라인 한글 편집 시험 ABC', { delay: 20 }); await wait(1500); return '글 입력 (화면으로 확인)'; },
  '3D_CAD': async (p) => { await wait(8000); const c = await p.evaluate(() => crossOriginIsolated); if (!c) throw new Error('여러 스레드가 꺼져 있음'); return '여러 스레드 켜짐'; },
  로봇_A0509: async (p) => { await wait(3000); if (!await p.evaluate(() => !!window.THREE)) throw new Error('three.js 없음'); },
};
for (const [n, u] of Object.entries(pages)) tests[n] = () => visit(n, u, special[n] ?? (async () => { await wait(9000); }));
tests.변환 = () => visit('변환', '/tools/convert/docx2hwpx.html', async (p) => {
  const t = await p.evaluate(async () => { const py = await window.swEngine(); return py.runPython('import lxml, PIL; PIL.__version__'); });
  return '엔진 준비됨, Pillow ' + t;
});
const queue = Object.entries(tests).filter(([n]) => only ? only.includes(n) : true);
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await queue.shift()[1](); }));
await browser.close();
process.exit(bad ? 1 : 0);
