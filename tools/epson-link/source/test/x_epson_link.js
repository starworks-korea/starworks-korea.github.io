// 스타 CAD [실제 로봇 연결] 창 → epson_link helper → 가짜 제어기(epson_link sim) 통합 시험 (실제 로봇 아님)
// 준비 (창 세 개):
//   epson_link sim --scenario packing --port 5905 --sim-fast 2
//   epson_link helper --live --yes --ip 127.0.0.1 --no-open > helper.log     (--yes 는 --ip 127.0.0.1 일 때만 됨)
//   python3 -m http.server 8899 --bind 127.0.0.1                             (홈페이지 저장소 맨 위에서)
// 실행: node x_epson_link.js <three.min.js(r128) 경로> <helper.log 경로> [CAD 주소]
//   three.js 는 CAD 가 cdnjs 에서 받는데, 막힌 곳에서는 npm 의 three@0.128.0/build/three.min.js 를 준다.
// 확인: 연결 → 포장 자세에서 이동 거절 → [범위 안으로] → 화면 자세 맞춤 → 점 4개 재생 중 [로봇 정지] → 남은 점을 다시 보내지 않음
const { chromium } = require('playwright'); const fs = require('fs');
const THREE = process.argv[2], HLOG = process.argv[3], URL = process.argv[4] || 'http://127.0.0.1:8899/tools/cadpro/index.html';
if (!THREE || !HLOG) { console.error('쓰는 법: node x_epson_link.js <three.min.js> <helper.log> [CAD 주소]'); process.exit(2); }
let bad = 0; const say = (ok, m) => { console.log((ok ? 'OK   ' : 'FAIL ') + m); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL, { waitUntil: 'load' });
  await p.waitForFunction(() => window.CAD && window.SWRobotWB, null, { timeout: 60000 }); await p.waitForTimeout(3000);
  await p.addScriptTag({ path: THREE });
  await p.evaluate(async () => { SWRobotWB.enter(); await new Promise(r => setTimeout(r, 500)); await SWRobotWB.ready(); }); await p.waitForTimeout(4000);
  const run = c => p.evaluate(async c => { try { const r = await CAD.run(c); return typeof r === 'string' ? r : JSON.stringify(r); } catch (e) { return 'THROW ' + e.message; } }, c);
  const q = () => p.evaluate(() => SWRobotWB.state().q.map(v => +v.toFixed(1)).join(','));
  const send = l => p.evaluate(l => SWRobotWB._t.Link.send(l), l);
  const hl = () => fs.readFileSync(HLOG, 'utf8');
  await run('robot load epson_t6b602s'); await p.waitForTimeout(4000);
  say(await p.evaluate(() => { const R = SWRobotWB._t.R(); return R.comm.type === 'epson-remote-eth-v1' && R.ctrlYaw === 90; }), '로봇 파일: epson-remote-eth-v1, ctrlYaw 90');
  await p.locator('[title*="실제 로봇 연결"], [aria-label*="실제 로봇 연결"]').first().click(); await p.waitForTimeout(600);
  const w = p.locator('.rbw').filter({ hasText: '연결 대상' }).first();
  await w.locator('select').first().selectOption('helper'); const ins = w.locator('.g3 input'); await ins.nth(0).fill('127.0.0.1'); await ins.nth(1).fill('5905');
  await w.getByRole('button', { name: '연결', exact: true }).click(); await p.waitForTimeout(2500);
  say(await p.evaluate(() => SWRobotWB._t.Link.connected), '연결 (도우미 → 가짜 제어기)');
  say(/^ERR/.test(await send('MJ 10,10,0,0,30,60')), '포장 자세에서는 이동 거절');
  await w.getByRole('button', { name: /범위 안으로/ }).click(); await p.waitForTimeout(300);
  await w.getByRole('button', { name: '예, 옮깁니다' }).click();
  for (let i = 0; i < 100 && !/OK DONE 범위 안으로/.test(await w.locator('.log').textContent()); i++) await p.waitForTimeout(300);   // 첫 모터 켜기는 충전 대기 포함
  await p.waitForTimeout(1500);
  say(/^J -130\.000,148\.000/.test(await send('GETJ')) && (await q()) === '-130,148,0,0', '[범위 안으로] 뒤 로봇과 화면 자세가 같음 (' + await q() + ')');
  for (const c of ['robot clear', 'robot joints 0 0 0 0', 'robot point J', 'robot joints 100 60 100 0', 'robot point J', 'robot joints -100 -60 0 0', 'robot point J', 'robot joints 0 0 0 0', 'robot point J']) await run(c);
  const prog = await run('robot program'); say(/' frame: controller/.test(prog) && /XY\(0\.000, 600\.000, 0\.000, 90\.000\)/.test(prog), "robot program: ' frame: controller, P1 = XY(0, 600, 0, 90)");
  await w.locator('input[type=checkbox]').nth(1).check().catch(() => { }); await p.waitForTimeout(300); await w.getByRole('button', { name: '예, 켭니다' }).click(); await p.waitForTimeout(300);
  const mark = hl().length; const playP = run('robot play');
  for (let i = 0; i < 200 && !/MJ 100\.000,60\.000/.test(hl().slice(mark)); i++) await p.waitForTimeout(100);
  await p.waitForTimeout(700); await w.getByRole('button', { name: /로봇 정지/ }).click(); await playP; await p.waitForTimeout(4000);
  const t = hl().slice(mark);
  say(/Pulse 327680, 0, 0, 0/.test(t), 'CAD q 0 → Pulse 327680, 0, 0, 0 (제어기 J1 90°)');
  say(/\[cad\] STOP/.test(t) && /#Abort,0/.test(t), '재생 중 정지 → $Abort');
  say(!/MJ -100\.000/.test(t) && (t.match(/\[cad\] → MJ/g) || []).length === 2, '정지 뒤 남은 점을 다시 보내지 않음');
  say(errs.length === 0, '화면 오류 0건' + (errs.length ? ': ' + errs[0] : ''));
  await b.close(); console.log(bad ? '실패 ' + bad + '건' : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
