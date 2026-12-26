// 자동 업데이트 시험: 설치된 판이 새 판을 받아 다음에 열 때 바뀌는지.
//   node _offline/update-test.mjs <설치된 starworks 실행 파일> <설치된 www> [빌드 번호가 하나 큰 실행 파일]
// 뷰어가 깔려 있어야 합니다. 이 컴퓨터 안에 가짜 Release 를 띄우고, 뷰어에 표시를 넣은 새 묶음을 내줍니다.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

const [exe, www, exe2] = process.argv.slice(2);
const sha = (d) => createHash('sha256').update(d).digest('hex');
const SITE = 'http://127.0.0.1:47620', MARK = '<!-- 자동 업데이트 시험 -->', PAGE = '/tools/sw_viewer.html';
const OS = { win32: 'windows', darwin: 'mac' }[process.platform] ?? 'linux';
const marker = (n) => fs.readFileSync(path.join(www, '__units', n), 'utf8').trim().split(' ');
const build = Number(marker('view-files')[0]);

const served = new Map(), asked = [];
const server = http.createServer((q, r) => {
  asked.push(q.url);
  const d = served.get(q.url);
  if (!d) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'Content-Length': d.length }); r.end(d);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const env = { ...process.env, STARWORKS_NO_BROWSER: '1', STARWORKS_UPDATE_URL: `http://127.0.0.1:${server.address().port}` };

function tar(files) {
  const out = [];
  for (const [name, data] of files) {
    const h = Buffer.alloc(512);
    h.write(name, 0); h.write('0000644\0' + '0000000\0' + '0000000\0' + data.length.toString(8).padStart(11, '0') + '\0' + '00000000000\0' + '        0', 100); h.write('ustar\x0000', 257);
    h.write([...h].reduce((a, b) => a + b, 0).toString(8).padStart(6, '0') + '\0 ', 148);
    out.push(h, data, Buffer.alloc((512 - data.length % 512) % 512));
  }
  return Buffer.concat([...out, Buffer.alloc(1024)]);
}
const names = ['sw_viewer.html', 'cad_viewer.html', 'dxf_viewer.html', 'manifest.webmanifest', 'manifest.en.webmanifest'].map((n) => 'tools/' + n);
function release(b, mark, { broken = false, launcher = null } = {}) {
  const unit = zlib.gzipSync(tar(names.map((n) => [n, Buffer.concat([fs.readFileSync(path.join(www, n)), Buffer.from(n === names[0] ? mark : '')])])));
  const lines = ['starworks-update 1', `build ${b}`, 'version 2099.1.1', 'tag offline-2099.1.1',
    `unit view-files test${b} ${broken ? sha('x') : sha(unit)} ${unit.length} view.tar.gz`,
    `unit dwg ${marker('dwg')[1]} ${sha('x')} 1 same.tar.gz`,                 // 바뀌지 않은 것: 받지 않아야 함
    `unit not-installed abcd ${sha('x')} 1 other.tar.gz`];                     // 깔지 않은 것: 받지 않아야 함
  served.clear(); served.set('/view.tar.gz', unit);
  if (launcher) {
    const d = fs.readFileSync(launcher), z = zlib.gzipSync(d);
    lines.push(`launcher ${OS} ${sha(d).slice(0, 16)} ${sha(z)} ${z.length} launcher.gz`); served.set('/launcher.gz', z);
  }
  served.set('/update.txt', Buffer.from(lines.join('\n') + '\n'));
}
// 윈도우에서는 뒤에 띄운 서버가 출력 통로를 물려받아 닫히지 않으므로, 실행 파일이 끝나는 것(exit)까지만 기다림
const run = (...a) => new Promise((ok) => {
  const p = spawn(exe, a, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('exit', (code) => setTimeout(() => { p.stdout.destroy(); p.stderr.destroy(); ok({ code, out: out.trim() }); }, 200));
});
const text = async (p) => { const r = await fetch(SITE + p); return r.ok ? r.text() : `(${r.status})`; };
const until = async (what, f) => { for (let i = 0; i < 60; i++) { try { if (await f()) return; } catch {} await new Promise((r) => setTimeout(r, 500)); } throw new Error('기다려도 안 됨: ' + what); };
const check = (ok, what) => { if (!ok) throw new Error('실패: ' + what); console.log('통과 ', what); };

// 켤 때 뒤에서 도는 확인이 시험에 끼지 않도록 먼저 빈 Release(404)로 켬
await run('quit'); await run('open', PAGE);
await until('서버', async () => (await text('/__sw/ping')).startsWith('starworks-offline'));
await new Promise((r) => setTimeout(r, 2000));
const before = await text('/__sw/ping');
check(!(await text(PAGE)).includes(MARK), '처음에는 설치된 화면');

release(build + 1, MARK, { broken: true });
let r = await run('update');
check(r.code === 1 && (await text('/__sw/ping')) === before && JSON.parse(await text('/__sw/update')).state === 'failed', '내용이 다른 파일은 쓰지 않음 — ' + r.out);

release(build + 1, MARK, { launcher: exe2 }); asked.length = 0;
r = await run('update');
check(r.code === 0, '새 판 받기 — ' + r.out);
check(!asked.includes('/same.tar.gz') && !asked.includes('/other.tar.gz'), '바뀐 것만 받음 ' + asked.join(' '));
check(!(await text(PAGE)).includes(MARK), '켜져 있는 동안은 옛 화면 그대로');
check(JSON.parse(await text('/__sw/update')).state === 'ready', '첫 화면에 「준비됨」');

await run('open', PAGE);
await until('새 화면', async () => (await text(PAGE)).includes(MARK));
check(true, '다시 열면 새 화면 — ' + (await text('/__sw/ping')).trim());
check((await text('/tools/dwg/')) !== undefined && (await fetch(SITE + '/favicon.ico')).ok, '나머지는 설치된 파일');
if (exe2) {
  const v = await text('/__sw/ping'); check(v !== before, '실행 파일도 새것');
}
asked.length = 0; r = await run('update');
check(r.code === 0 && asked.join() === '/update.txt', '이미 최신이면 목록만 봄 — ' + r.out);

release(build + 1, '<!-- x -->', { launcher: exe2 }); served.set('/update.txt', Buffer.from('<html>인터넷 로그인 화면</html>'));
r = await run('update'); check(r.code === 1 && (await text(PAGE)).includes(MARK), '엉뚱한 답이 와도 그대로');
server.close(); server.closeAllConnections();
r = await run('update'); check(r.code === 1 && (await text(PAGE)).includes(MARK), '인터넷이 없어도 그대로');
await run('quit'); await run('open', PAGE);
await until('인터넷 없이 다시 열기', async () => (await text(PAGE)).includes(MARK));
check(true, '인터넷 없이 다시 열어도 새 화면');
await run('quit');
process.exit(0);
