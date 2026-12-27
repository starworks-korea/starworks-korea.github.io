// 오프라인 설치판의 화면 파일(www) 만들기.
//   CAD2D_REPO=<starworks-2dcad 를 받아 둔 폴더> node _offline/bundle.mjs <나갈 폴더> [판 번호]
// 홈페이지에 게시된 파일을 구성별(components.json)로 모으고, 외부에서 받아 오던 것(three.js, 글꼴, 변환 엔진)을 함께 넣습니다.
// 결과: <폴더>/base (첫 화면·아이콘·라이선스) 와 <폴더>/<구성 id>. 설치 파일이 이것들을 한 www 로 합칩니다.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), REPO = path.join(HERE, '..');
const OUT = path.resolve(process.argv[2] ?? 'out'), VERSION = process.argv[3] ?? 'dev';
const SITE = 'https://starworks-korea.github.io', CAD = '/starworks-2dcad/';
const PYODIDE = '0.27.7';
const components = JSON.parse(fs.readFileSync(path.join(HERE, 'components.json'), 'utf8'));
const read = (p) => fs.readFileSync(p, 'utf8');
const write = (p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true }); };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);

async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, 2000 * (i + 1))); }
  }
}
/** npm 묶음을 받아 풀어 둔 폴더 (npm 이 내용 해시를 확인함) */
function npm(name) {
  const dir = path.join(OUT, '.npm', name.replace(/\W/g, '_'));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    const [{ filename }] = JSON.parse(execFileSync('npm', ['pack', name, '--json', '--silent', '--pack-destination', dir], { encoding: 'utf8', shell: process.platform === 'win32' }));
    execFileSync('tar', ['-xzf', path.basename(filename)], { cwd: dir });
  }
  return path.join(dir, 'package');
}
function swap(text, from, to, where) {
  if (!text.includes(from)) throw new Error(`고칠 자리를 찾지 못했습니다: ${where}: ${from}`);
  return text.split(from).join(to);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const base = path.join(OUT, 'base');

// 1. 홈페이지 파일
for (const c of components) for (const p of c.paths) {
  const skip = (c.skip ?? []).map((s) => path.join(REPO, s));
  const to = path.join(OUT, c.id, p);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(path.join(REPO, p), to, { recursive: true, filter: (f) => !skip.includes(f) });
}

// 오피스 뷰어는 pdf.js 를 자기 폴더 → 홈페이지 주소 순서로 찾으므로 자기 폴더에 넣어 줌
copy(path.join(REPO, 'tools/pdfjs'), path.join(OUT, 'view/tools/office/web/pdfjs'));

// 2. 2D CAD: 게시된 판. 파일 목록은 첫 화면과, 그 판 소스의 복사 목록(web-app.html)에서 얻음
{
  const dir = path.join(OUT, 'cad2d', CAD), html = (await get(SITE + CAD)).toString();
  const release = JSON.parse(await get(SITE + CAD + 'release.json'));
  const raw = `https://raw.githubusercontent.com/starworks-korea/starworks-2dcad/${release.commit}/`;
  const files = new Set(['release.json', 'supporters.json']);
  for (const m of html.matchAll(/["'](?:\/starworks-2dcad\/)([^"'?#]+)["']/g)) files.add(m[1]);
  for (const m of (await get(raw + 'web-app.html')).toString().matchAll(/rel="copy-(file|dir)" href="([^"]+)"/g)) {
    if (m[1] === 'file') { files.add(path.posix.basename(m[2])); continue; }
    const list = execFileSync('git', ['ls-tree', '-r', '--name-only', '-z', release.commit, m[2] + '/'], { cwd: process.env.CAD2D_REPO, encoding: 'utf8' }).split('\0').filter(Boolean);
    for (const f of list) files.add(path.posix.join(path.posix.basename(m[2]), path.posix.relative(m[2], f)));
  }
  write(path.join(dir, 'index.html'), html);
  // 스크립트가 './…' 로 부르는 파일도 따라가며 받음(도면 읽기 worker_pkg 는 빌드 때 생겨 위 목록에 없음). Set 은 도는 중에 더한 것도 돎
  for (const f of files) {
    const data = await get(SITE + CAD + f);
    write(path.join(dir, f), data);
    if (f.endsWith('.js')) for (const m of data.toString().matchAll(/(?:from|import|new URL\()[\s(]*["'](\.\/[\w./-]+\.(?:js|wasm))(?:\?[^"']*)?["']/g)) files.add(path.posix.join(path.posix.dirname(f), m[1]));
  }
  if (!files.has('worker_pkg/ocs_web_worker_bg.wasm')) throw new Error('도면 읽기 부품(worker_pkg)을 찾지 못했습니다');
  // 게시가 바뀌는 도중에 받아 섞이지 않았는지 확인
  for (const m of html.matchAll(/href="\/starworks-2dcad\/([^"]+)"[^>]*integrity="sha384-([^"]+)"/g)) {
    const h = createHash('sha384').update(fs.readFileSync(path.join(dir, m[1]))).digest('base64');
    if (h !== m[2]) throw new Error(`내용이 맞지 않습니다: ${m[1]}`);
  }
  components.find((c) => c.id === 'cad2d').commit = release.commit;
  console.log('2D CAD', release.upstream, release.commit.slice(0, 8), files.size + 1, '개 파일');
}

// 3. 외부에서 받던 것
{
  const three = npm('three@0.128.0'), dir = path.join(OUT, 'cad3d');
  copy(path.join(three, 'build/three.min.js'), path.join(dir, 'tools/robot/vendor/three.min.js'));
  copy(path.join(three, 'LICENSE'), path.join(dir, 'tools/robot/vendor/three-LICENSE.txt'));
  // 글꼴: 구글 글꼴 주소 대신 같은 글꼴을 폴더째
  const sheets = { ubuntu: ['ubuntu@5', [400, 500, 700]], plex: ['ibm-plex-sans-kr@5', [400, 500, 600]], mono: ['ibm-plex-mono@5', [400, 500]] };
  const fontDir = path.join(dir, 'tools/robot/vendor/fonts');
  const css = {};
  for (const [k, [pkg, weights]] of Object.entries(sheets)) {
    const p = npm('@fontsource/' + pkg);
    css[k] = weights.map((w) => read(path.join(p, `${w}.css`))).join('\n').replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, '').replaceAll('./files/', `${k}/`);
    for (const m of css[k].matchAll(/url\(([^)]+)\)/g)) copy(path.join(p, 'files', path.basename(m[1])), path.join(fontDir, m[1]));
    copy(path.join(p, 'LICENSE'), path.join(fontDir, k, 'LICENSE'));
  }
  write(path.join(fontDir, 'ubuntu.css'), css.ubuntu);
  write(path.join(fontDir, 'plex.css'), css.plex + css.mono);
  const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
  const FONT = /https:\/\/fonts\.googleapis\.com\/css2\?family=(Ubuntu|IBM\+Plex)[^"']*/g;
  for (const f of walk(dir).filter((f) => /\.(html|js)$/.test(f))) {
    const old = read(f);
    const now = old.replaceAll(CDN, '/tools/robot/vendor/three.min.js').replace(FONT, (_, n) => `/tools/robot/vendor/fonts/${n === 'Ubuntu' ? 'ubuntu' : 'plex'}.css`);
    if (now !== old) write(f, now);
  }
  // 고친 파일에 맞춰 3D CAD 의 판 목록을 다시
  const root = path.join(dir, 'tools/cadpro'), list = JSON.parse(read(path.join(root, 'swver.json')));
  for (const k of Object.keys(list.files)) {
    if (fs.existsSync(path.join(root, k))) list.files[k] = createHash('sha256').update(fs.readFileSync(path.join(root, k))).digest('hex').slice(0, 16);
    else delete list.files[k];
  }
  write(path.join(root, 'swver.json'), JSON.stringify(list) + '\n');
}
if (process.env.SKIP_PYODIDE) fs.rmSync(path.join(OUT, 'convert'), { recursive: true });
else {
  const dir = path.join(OUT, 'convert/tools/convert'), to = path.join(dir, 'pyodide'), src = npm('pyodide@' + PYODIDE);
  for (const f of ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) copy(path.join(src, f), path.join(to, f));
  const { packages } = JSON.parse(read(path.join(to, 'pyodide-lock.json')));
  const need = new Set(), add = (n) => { if (!need.has(n)) { need.add(n); packages[n].depends.forEach(add); } };
  ['lxml', 'pillow'].forEach(add);
  for (const n of need) {
    const { file_name, sha256 } = packages[n], data = await get(`https://cdn.jsdelivr.net/pyodide/v${PYODIDE}/full/${file_name}`);
    if (createHash('sha256').update(data).digest('hex') !== sha256) throw new Error(`내용이 맞지 않습니다: ${file_name}`);
    write(path.join(to, file_name), data);
  }
  const page = path.join(dir, 'docx2hwpx.html');
  write(page, read(page).replace(/var PYODIDE = \[[^\]]*\];/, "var PYODIDE = ['/tools/convert/pyodide/'];"));
  if (/cdn\.jsdelivr/.test(read(page))) throw new Error('변환 화면이 아직 외부 주소를 부릅니다');
  console.log('변환 엔진', [...need].join(', '));
}

// 4. 첫 화면, 아이콘, 라이선스
for (const f of ['index.html', 'start.js']) copy(path.join(HERE, 'start', f), path.join(base, f));
copy(path.join(REPO, 'favicon.ico'), path.join(base, 'favicon.ico'));
copy(path.join(REPO, 'tools/icons'), path.join(base, 'tools/icons'));
copy(path.join(REPO, 'tools/starcad-mcp/swlink.js'), path.join(base, 'tools/starcad-mcp/swlink.js'));   // CAM, 2D CAD, 오피스 화면이 함께 부름
const kept = components.filter((c) => fs.existsSync(path.join(OUT, c.id)));
for (const a of kept.flatMap((c) => c.apps)) if (!a.icon.startsWith('tools/icons/')) copy(path.join(REPO, a.icon), path.join(base, a.icon));
write(path.join(base, 'apps.json'), JSON.stringify({ version: VERSION, components: kept }));
const cad = components.find((c) => c.id === 'cad2d').commit;
write(path.join(base, 'licenses/index.html'), swap(read(path.join(HERE, 'start/licenses.html')), '{{CAD2D}}', cad, 'licenses.html'));
copy(path.join(REPO, 'tools/office-editor/LICENSE'), path.join(base, 'licenses/AGPL-3.0.txt'));
copy(path.join(OUT, 'cad2d', CAD, 'LICENSE'), path.join(base, 'licenses/GPL-3.0.txt'));

// 윈도우 아이콘 (PNG 를 그대로 담는 ico)
{
  const pngs = [32, 48, 64, 128, 256].map((n) => [n, fs.readFileSync(path.join(REPO, `images/icons/icon-${n}.png`))]);
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let at = head.length;
  pngs.forEach(([n, d], i) => {
    const o = 6 + 16 * i;
    head[o] = head[o + 1] = n % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(d.length, o + 8); head.writeUInt32LE(at, o + 12); at += d.length;
  });
  write(path.join(OUT, 'app.ico'), Buffer.concat([head, ...pngs.map(([, d]) => d)]));
}
// 윈도우 설치 파일의 선택 목록
write(path.join(OUT, 'parts.nsh'), '\uFEFF' + kept.map((c) => `LangString P_${c.id} \${LANG_KOREAN} "${c.name}"\r\nLangString P_${c.id} \${LANG_ENGLISH} "${c.en}"\r\n!insertmacro PART ${c.id} "$(P_${c.id})"\r\n`).join(''));

fs.rmSync(path.join(OUT, '.npm'), { recursive: true });
// 5. 확인: 고친 뒤에도 외부 스크립트·글꼴을 부르는 곳이 남았는지 (한글 편집기의 추가 글꼴은 없으면 들어 있는 글꼴로 바뀜)
const left = walk(OUT).filter((f) => /\.(html|js|css)$/.test(f) && !f.includes(`${path.sep}hwp${path.sep}`) && !/cadpro[\\/]sw\.js$|[\\/]pyodide\.js$/.test(f))   // pyodide.js 는 주소를 정해 주지 않았을 때만 외부로 감
 
  .filter((f) => /https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|unpkg\.com)\//.test(read(f)));
if (left.length) throw new Error('외부 주소가 남아 있습니다:\n' + left.join('\n'));
for (const c of [{ id: 'base' }, ...kept]) {
  const size = walk(path.join(OUT, c.id)).reduce((s, f) => s + fs.statSync(f).size, 0);
  console.log(c.id.padEnd(8), (size / 1e6).toFixed(1).padStart(6), 'MB');
}
