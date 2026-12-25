// 리눅스 apt 꾸러미(.deb)와 apt 저장소 목록 만들기 — 리눅스에서 실행 (dpkg-deb, dpkg-scanpackages 필요)
//   node _offline/linux/deb.mjs <bundle.mjs·programs.mjs 결과> <starworks 실행 파일> <node 실행 파일> <node LICENSE> <판 번호> <나갈 폴더>
// 받는 사람: sudo apt install starcad-cad (프로그램 하나) / sudo apt install starworks-all (전부), sudo apt upgrade 로 새 판.
//
// 짜임: 모든 프로그램이 /opt/starworks 한 폴더의 실행기·화면 서버(47620)를 나눠 씀(윈도우·맥·.run 과 같음).
//   starworks-base           실행기, 첫 화면(www 바탕)
//   starcad-<프로그램>        그 프로그램만 쓰는 화면 파일, www/__installed/<key>, 메뉴 항목(.desktop), 아이콘
//   starworks-share-<…>      두 프로그램 이상이 같이 쓰는 파일 (dpkg 는 한 파일을 두 꾸러미가 가지면 설치를 거부하므로 따로 뗌)
//   starworks-starcam        터미널용 CAM (node 포함)
//   starworks-all            위를 모두 까는 묶음 꾸러미 + 「스타웍스 프로그램」 메뉴 항목
// 판 번호: <판>-<DEB_REV>(기본 1). 같은 날 다시 만들면 DEB_REV 를 올려야 apt upgrade 가 새 것으로 봄.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [stageArg, EXE, NODE, NODE_LIC, VERSION, outArg] = process.argv.slice(2);
if (!outArg) { console.error('쓰는 법: node deb.mjs <stage> <starworks> <node> <node LICENSE> <판> <나갈 폴더>'); process.exit(2); }
const STAGE = path.resolve(stageArg), OUT = path.resolve(outArg);
const VER = `${VERSION}-${process.env.DEB_REV || '1'}`;
const OPT = 'opt/starworks';
const programs = JSON.parse(fs.readFileSync(process.env.PROGRAMS_JSON || path.join(HERE, '..', 'programs.json'), 'utf8'));   // PROGRAMS_JSON: 시험용
const apps = JSON.parse(fs.readFileSync(path.join(STAGE, 'base', 'apps.json'), 'utf8'));
const MAINT = 'STAR Works <noreply@starworks-korea.github.io>';
const HOME = 'https://starworks-korea.github.io/ko/tools.html';
const W = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || '/tmp', 'swdeb-'));
fs.mkdirSync(OUT, { recursive: true });

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
/** "구성/경로" 를 www 안 상대 경로 → 실제 파일 목록으로 */
function expand(part) {
  const [comp, ...rest] = part.split('/'), rel = rest.join('/'), src = path.join(STAGE, comp, rel);
  if (!fs.existsSync(src)) throw new Error(`묶음에 없는 경로 ${part}`);
  return (fs.statSync(src).isDirectory() ? walk(src) : [src]).map((f) => [path.posix.join(...path.relative(path.join(STAGE, comp), f).split(path.sep)), f]);
}
const pkgName = (p) => p.file.toLowerCase().replace(/[^a-z0-9.+-]/g, '-');

// 1. 파일마다 어느 프로그램이 쓰는지
const owners = new Map();   // www 상대 경로 → { src, keys:Set }
for (const p of programs) for (const part of p.parts) for (const [rel, src] of expand(part)) {
  const o = owners.get(rel) ?? { src, keys: new Set() };
  o.keys.add(p.key); owners.set(rel, o);
}
const baseFiles = walk(path.join(STAGE, 'base')).map((f) => [path.posix.join(...path.relative(path.join(STAGE, 'base'), f).split(path.sep)), f]);
const baseSet = new Set(baseFiles.map(([r]) => r));
// 전체 묶음 구성에는 있지만 어느 프로그램에도 없는 파일 → starworks-all-extra
const extra = [];
for (const c of apps.components ?? []) {
  const dir = path.join(STAGE, c.id);
  if (!fs.existsSync(dir)) continue;
  for (const f of walk(dir)) {
    const rel = path.posix.join(...path.relative(dir, f).split(path.sep));
    if (!owners.has(rel) && !baseSet.has(rel)) extra.push([rel, f]);
  }
}

// 2. 같이 쓰는 파일 묶음 (주인 모음이 같은 파일끼리)
const shares = new Map();   // "k1+k2" → [[rel, src]]
const own = new Map(programs.map((p) => [p.key, []]));
for (const [rel, { src, keys }] of owners) {
  if (baseSet.has(rel)) continue;   // 첫 화면이 이미 가짐 (예: 프로그램 아이콘)
  if (keys.size === 1) own.get([...keys][0]).push([rel, src]);
  else { const id = [...keys].sort().join('+'); (shares.get(id) ?? shares.set(id, []).get(id)).push([rel, src]); }
}
const shareName = (id) => 'starworks-share-' + id.split('+').join('-');

// 3. 꾸러미 만들기
const built = [];
function deb(name, { files = [], extraFiles = [], depends = [], desc, section = 'graphics', priority = 'optional', postinst }) {
  const root = path.join(W, name);
  fs.mkdirSync(path.join(root, 'DEBIAN'), { recursive: true });
  for (const [rel, src] of files) {
    const to = path.join(root, OPT, 'www', rel);
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(src, to);
  }
  for (const [to, data, mode = 0o644] of extraFiles) {
    const f = path.join(root, to);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    typeof data === 'string' && data.startsWith('@') ? fs.copyFileSync(data.slice(1), f) : fs.writeFileSync(f, data);
    fs.chmodSync(f, mode);
  }
  const size = Math.ceil(walk(root).filter((f) => !f.includes('/DEBIAN/')).reduce((s, f) => s + fs.statSync(f).size, 0) / 1024);
  const control = [
    `Package: ${name}`, `Version: ${VER}`, 'Architecture: amd64', `Maintainer: ${MAINT}`, `Installed-Size: ${size}`,
    depends.length ? `Depends: ${depends.join(', ')}` : null, `Section: ${section}`, `Priority: ${priority}`, `Homepage: ${HOME}`,
    `Description: ${desc.split('\n')[0]}`, ...desc.split('\n').slice(1).map((l) => ' ' + (l || '.')),
  ].filter(Boolean).join('\n') + '\n';
  fs.writeFileSync(path.join(root, 'DEBIAN', 'control'), control);
  if (postinst) { fs.writeFileSync(path.join(root, 'DEBIAN', 'postinst'), postinst); fs.chmodSync(path.join(root, 'DEBIAN', 'postinst'), 0o755); }
  const file = `${name}_${VER}_amd64.deb`;
  execFileSync('dpkg-deb', ['--root-owner-group', '-Zxz', '-z6', '--build', root, path.join(OUT, file)], { stdio: ['ignore', 'ignore', 'inherit'] });
  fs.rmSync(root, { recursive: true, force: true });
  built.push(file);
  return name;
}
const exact = (n) => `${n} (= ${VER})`;
const dq = (s) => '"' + s.replace(/[\\"`$]/g, (c) => '\\\\' + c).replace(/%/g, '%%') + '"';
const desktop = (key, name, url, icon) => [
  '[Desktop Entry]', 'Type=Application', 'Version=1.0', `Name=${name}`, `Comment=STAR Works ${VERSION} (offline)`,
  `Exec=${dq(`/${OPT}/starworks`)} open ${dq(url)}`, `Icon=${icon}`, 'Terminal=false', 'Categories=Graphics;Engineering;Office;', 'StartupNotify=false', `X-StarWorks-Key=${key}`, '',
].join('\n');
// 새 판을 깔면 켜져 있던 옛 화면 서버는 다음에 아이콘을 누를 때 실행기가 판을 보고 다시 띄움(실행기 open). 따로 할 일 없음.

deb('starworks-base', {
  files: baseFiles,
  extraFiles: [[`${OPT}/starworks`, '@' + EXE, 0o755]],
  desc: 'STAR Works offline programs - launcher and start page\nRuns the STAR Works web programs on this computer (127.0.0.1) without internet\nand opens them in Chrome. Installed by the starcad-* packages.',
});
for (const [id, files] of shares) deb(shareName(id), { files, depends: [exact('starworks-base')], desc: `STAR Works offline programs - files shared by ${id.split('+').join(', ')}` });
for (const p of programs) {
  const name = pkgName(p), icon = `/usr/share/icons/hicolor/192x192/apps/starworks-${p.key}.png`;
  const deps = [exact('starworks-base'), ...[...shares.keys()].filter((id) => id.split('+').includes(p.key)).map((id) => exact(shareName(id)))];
  deb(name, {
    files: own.get(p.key),
    extraFiles: [
      [`${OPT}/www/__installed/${p.key}`, VERSION],
      [`usr/share/applications/starworks-${p.key}.desktop`, desktop(p.key, p.name, p.url, icon)],
      [icon.slice(1), '@' + path.join(STAGE, 'prog', `${p.key}.png`)],
    ],
    depends: deps,
    desc: `${p.en}\n${p.name} - STAR Works offline edition. Open it from the applications menu.`,
  });
}
// 터미널용 CAM: tools/cam 은 2D CAD CAM 꾸러미가 가짐
const camOwner = programs.find((p) => p.parts.some((x) => x.endsWith('/tools/cam')));
deb('starworks-starcam', {
  extraFiles: [
    [`${OPT}/bin/node`, '@' + NODE, 0o755], [`${OPT}/bin/node-LICENSE.txt`, '@' + NODE_LIC],
    ['usr/bin/starcam', `#!/bin/sh\nexec /${OPT}/bin/node /${OPT}/www/tools/cam/starcam.mjs "$@"\n`, 0o755],
  ],
  depends: camOwner ? [exact(pkgName(camOwner))] : [exact('starworks-base')],
  section: 'utils', desc: 'STAR Works CAM for the terminal (starcam)\nMakes NC code from a job file: starcam run job.json -o out',
});
// AI 앱 연결 (starcad-mcp): 홈페이지 tools/starcad-mcp 의 리눅스 파일을 SHA256SUMS.txt 로 맞춰 넣음.
// 설정 파일이 사용자 홈에 있으므로 설치 때(root) setup 을 부르지 않고, 메뉴 「AI 앱 연결」(터미널)에서 사용자가 부름.
const MCP = path.join(HERE, '..', '..', 'tools', 'starcad-mcp'), mcpBin = path.join(MCP, 'starcad-mcp-linux-x64');
let mcpName = null;
if (fs.existsSync(mcpBin)) {
  const want = fs.readFileSync(path.join(MCP, 'SHA256SUMS.txt'), 'utf8').split('\n').find((l) => l.trim().endsWith(' starcad-mcp-linux-x64'))?.split(/\s+/)[0];
  const got = createHash('sha256').update(fs.readFileSync(mcpBin)).digest('hex');
  if (want !== got) throw new Error(`starcad-mcp-linux-x64 해시가 SHA256SUMS.txt 와 다릅니다 (${got})`);
  mcpName = deb('starcad-mcp', {
    extraFiles: [
      ['usr/bin/starcad-mcp', '@' + mcpBin, 0o755],
      ['usr/share/applications/starworks-mcp.desktop', ['[Desktop Entry]', 'Type=Application', 'Version=1.0', 'Name=스타캐드 AI 앱 연결', 'Name[en]=Star CAD AI app connection',
        'Comment=Claude·Codex·Gemini·Cursor 에 스타캐드 CAD 를 연결 (starcad-mcp setup)', 'Exec=starcad-mcp setup', 'Icon=/usr/share/icons/hicolor/192x192/apps/starworks-cad.png',
        'Terminal=true', 'Categories=Development;Engineering;', ''].join('\n')],
    ],
    section: 'utils', desc: 'Star CAD AI app connection (starcad-mcp)\nLets AI apps (Claude, Codex, Gemini, Cursor) drive Star CAD Craft through MCP.\nRun "starcad-mcp setup" as your own user (not root); undo with "starcad-mcp uninstall".',
  });
}
const extraName = extra.length ? deb('starworks-all-extra', { files: extra, depends: [exact('starworks-base')], desc: 'STAR Works offline programs - extra files of the full bundle' }) : null;
deb('starworks-all', {
  extraFiles: [
    [`${OPT}/www/__installed/all`, VERSION],
    ['usr/share/applications/starworks-all.desktop', desktop('all', '스타웍스 프로그램', '/', '/usr/share/icons/hicolor/512x512/apps/starworks-all.png')],
    ['usr/share/icons/hicolor/512x512/apps/starworks-all.png', '@' + path.join(HERE, '..', '..', 'images', 'icons', 'icon-512.png')],
  ],
  depends: [...programs.map((p) => exact(pkgName(p))), exact('starworks-starcam'), ...(extraName ? [exact(extraName)] : []), ...(mcpName ? [exact(mcpName)] : [])],
  desc: 'STAR Works offline programs - everything\nInstalls every STAR Works program (3D CAD, 2D CAD CAM, robot simulators,\nHWP / Word / Excel / PowerPoint editors, viewers, converter).',
});

// 4. apt 저장소 목록 (평평한 저장소: deb <주소> ./)
const packages = execFileSync('dpkg-scanpackages', ['--multiversion', '.', '/dev/null'], { cwd: OUT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
fs.writeFileSync(path.join(OUT, 'Packages'), packages);
fs.writeFileSync(path.join(OUT, 'Packages.gz'), zlib.gzipSync(packages, { level: 9 }));
const sums = (algo) => ['Packages', 'Packages.gz'].map((f) => { const b = fs.readFileSync(path.join(OUT, f)); return ` ${createHash(algo).update(b).digest('hex')} ${String(b.length).padStart(16)} ${f}`; }).join('\n');
fs.writeFileSync(path.join(OUT, 'Release'), [
  'Origin: STAR Works', 'Label: STAR Works', 'Suite: stable', `Version: ${VER}`, 'Architectures: amd64',
  `Date: ${new Date().toUTCString()}`, 'Description: STAR Works offline programs', 'MD5Sum:', sums('md5'), 'SHA1:', sums('sha1'), 'SHA256:', sums('sha256'), '',
].join('\n'));
fs.rmSync(W, { recursive: true, force: true });
console.log(`apt 꾸러미 ${built.length}개 (${VER}): 같이 쓰는 묶음 ${shares.size}개, 전체 묶음에만 있는 파일 ${extra.length}개`);
for (const f of built) console.log(' ', f, Math.round(fs.statSync(path.join(OUT, f)).size / 1048576 * 10) / 10, 'MB');
