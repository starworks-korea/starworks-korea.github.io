// 자동 업데이트용 묶음. 설치한 프로그램이 여기서 바뀐 것만 받아 갑니다(launcher/src/update.rs).
//   node _offline/units.mjs stage <bundle.mjs·programs.mjs 결과> <빌드 번호> <나갈 폴더>
//        programs.json 의 경로마다 묶음 하나. stage 에 표시 파일(__units/<이름> = "<빌드 번호> <내용 해시>")을 넣고,
//        <나갈 폴더>에 <파일>.tar.gz 와 units.txt 를 만듭니다. 설치 파일을 만들기 전에 부를 것.
//   node _offline/units.mjs launcher <windows|mac|linux> <실행 파일> <나갈 폴더>
//   node _offline/units.mjs manifest <빌드 번호> <판 번호> <Release 이름> <폴더>   → <폴더>/update.txt
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha = (d) => createHash('sha256').update(d).digest('hex');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const [mode, ...args] = process.argv.slice(2);

function record(out, kind, name, hash, file) {
  const data = fs.readFileSync(path.join(out, file));
  fs.appendFileSync(path.join(out, `${kind}-${name}.txt`), `${kind} ${name} ${hash} ${sha(data)} ${data.length} ${file}\n`);
}

if (mode === 'stage') {
  const STAGE = path.resolve(args[0]), BUILD = args[1], OUT = path.resolve(args[2]);
  if (!/^[1-9]\d*$/.test(BUILD)) throw new Error('빌드 번호가 이상합니다: ' + BUILD);
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const programs = JSON.parse(fs.readFileSync(path.join(HERE, 'programs.json'), 'utf8'));
  const parts = [...new Set(programs.flatMap((p) => p.parts))];
  const inside = (a, b) => a !== b && a.startsWith(b + '/');
  // 묶음 이름 → { comp, files }. 낱개 파일들은 구성마다 한 묶음으로, 다른 묶음 안의 폴더는 그 묶음에서 뺌
  const units = new Map(), owner = new Map();
  for (const part of parts) {
    const comp = part.split('/')[0], src = path.join(STAGE, part), dir = fs.statSync(src).isDirectory();
    const name = dir ? part.split('/').slice(1).filter((x, i) => !(i === 0 && x === 'tools')).join('-') : comp + '-files';
    const nested = parts.filter((x) => inside(x, part)).map((x) => path.join(STAGE, x) + path.sep);
    const files = (dir ? walk(src) : [src]).filter((f) => !nested.some((n) => f.startsWith(n)));
    const u = units.get(name) ?? { comp, files: [] };
    if (u.comp !== comp || !/^[a-z0-9-]+$/.test(name)) throw new Error('묶음 이름이 겹치거나 이상합니다: ' + name);
    u.files.push(...files); units.set(name, u); owner.set(part, name);
  }
  units.set('base', { comp: 'base', files: walk(path.join(STAGE, 'base')) });
  // 전체 묶음에 있는데 어느 묶음에도 없는 파일은 업데이트되지 않으므로 막음
  for (const comp of new Set([...units.values()].map((u) => u.comp))) {
    const known = new Set([...units.values()].filter((u) => u.comp === comp).flatMap((u) => u.files));
    const lost = walk(path.join(STAGE, comp)).filter((f) => !known.has(f));
    if (lost.length) throw new Error('programs.json 의 parts 에 없는 파일: ' + lost.slice(0, 5).join(', '));
  }
  for (const [name, { comp, files }] of units) {
    const cwd = path.join(STAGE, comp), rel = files.map((f) => path.relative(cwd, f).split(path.sep).join('/')).sort();
    const hash = sha(rel.map((f) => `${f}\0${sha(fs.readFileSync(path.join(cwd, f)))}\n`).join('')).slice(0, 16);
    const file = `update-${name}-${hash}.tar.gz`;
    const tar = execFileSync('tar', ['--format=gnu', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '--mode=644', '--no-recursion', '--null', '-T', '-', '-cf', '-'],
      { cwd, input: rel.join('\0') + '\0', maxBuffer: 2 ** 31 - 1 });
    fs.writeFileSync(path.join(OUT, file), zlib.gzipSync(tar, { level: 9 }));
    record(OUT, 'unit', name, hash, file);
    fs.mkdirSync(path.join(cwd, '__units'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '__units', name), `${BUILD} ${hash}\n`);
    console.log(name.padEnd(18), hash, (fs.statSync(path.join(OUT, file)).size / 1e6).toFixed(1).padStart(6), 'MB', rel.length, '개 파일');
  }
  // 프로그램별 설치 파일에도 그 프로그램이 쓰는 묶음의 표시 파일을 넣음. 큰 폴더가 품은 작은 묶음도 포함
  for (const p of programs) {
    const names = new Set(parts.filter((x) => p.parts.some((y) => x === y || inside(x, y))).map((x) => owner.get(x)));
    for (const name of names) {
      const { comp } = units.get(name);
      fs.appendFileSync(path.join(STAGE, 'prog', `${p.key}.parts`), `${comp}/__units/${name}\n`);
      fs.appendFileSync(path.join(STAGE, 'prog', `${p.key}.nsh`), `SetOutPath "$INSTDIR\\www\\__units"\r\nFile "\${STAGE}/${comp}/__units/${name}"\r\n`);
    }
  }
} else if (mode === 'launcher') {
  const [os, exe, out] = args, data = fs.readFileSync(exe), hash = sha(data).slice(0, 16), file = `update-launcher-${os}-${hash}.gz`;
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, file), zlib.gzipSync(data, { level: 9 }));
  record(out, 'launcher', os, hash, file);
} else if (mode === 'manifest') {
  const [build, version, tag, dir] = args;
  const lines = fs.readdirSync(dir).filter((f) => /^(unit|launcher)-.*\.txt$/.test(f)).sort().map((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim());
  for (const l of lines) if (!fs.existsSync(path.join(dir, l.split(' ')[5]))) throw new Error('파일이 없습니다: ' + l);
  if (!lines.some((l) => l.startsWith('unit base '))) throw new Error('묶음 목록이 비었습니다');
  fs.writeFileSync(path.join(dir, 'update.txt'), ['starworks-update 1', `build ${build}`, `version ${version}`, `tag ${tag}`, ...lines].join('\n') + '\n');
  console.log(fs.readFileSync(path.join(dir, 'update.txt'), 'utf8'));
} else throw new Error('units.mjs stage | launcher | manifest');
