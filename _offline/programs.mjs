// 프로그램별 설치 파일 준비: node _offline/programs.mjs <bundle.mjs 결과 폴더>
// programs.json 의 프로그램마다 <폴더>/prog/<key>.nsh (윈도우 설치 목록), <key>.ico, <key>.parts (맥용 "구성/경로" 줄) 를 만들고
// base/apps.json 에 프로그램 목록을 넣습니다. 한 프로그램 = 설치 파일 한 쌍(윈도우 .exe, 맥 .pkg).
// 모든 프로그램은 한 폴더(StarWorksOffline)의 같은 실행기·같은 화면 서버를 나눠 쓰고, www/__installed/<key> 표시 파일로 깔린 것을 압니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STAGE = path.resolve(process.argv[2] ?? 'stage');
const programs = JSON.parse(fs.readFileSync(path.join(HERE, 'programs.json'), 'utf8'));
const out = path.join(STAGE, 'prog');
fs.mkdirSync(out, { recursive: true });
const win = (p) => p.split('/').join('\\');

function ico(png) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  head[6] = w >= 256 ? 0 : w; head[7] = h >= 256 ? 0 : h;
  head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

const keys = new Set();
for (const p of programs) {
  if (keys.has(p.key) || !/^[a-z0-9]+$/.test(p.key)) throw new Error(`프로그램 key 가 겹치거나 이상합니다: ${p.key}`);
  keys.add(p.key);
  const lines = [];
  for (const part of p.parts) {
    const [comp, ...rest] = part.split('/'), rel = rest.join('/'), src = path.join(STAGE, comp, rel);
    if (!fs.existsSync(src)) throw new Error(`${p.key}: 묶음에 없는 경로 ${part}`);
    if (fs.statSync(src).isDirectory()) {
      lines.push(`RMDir /r "$INSTDIR\\www\\${win(rel)}"`, `SetOutPath "$INSTDIR\\www\\${win(rel)}"`, `File /r "\${STAGE}/${comp}/${rel}/*.*"`);
    } else {
      lines.push(`SetOutPath "$INSTDIR\\www\\${win(path.posix.dirname(rel))}"`, `File "\${STAGE}/${comp}/${rel}"`);
    }
  }
  fs.writeFileSync(path.join(out, `${p.key}.nsh`), '\uFEFF' + lines.join('\r\n') + '\r\n');
  fs.writeFileSync(path.join(out, `${p.key}.parts`), p.parts.join('\n') + '\n');
  const icon = [path.join(STAGE, 'base', p.icon), path.join(HERE, '..', p.icon)].find((f) => fs.existsSync(f));
  if (!icon) throw new Error(`${p.key}: 아이콘이 없습니다 ${p.icon}`);
  fs.writeFileSync(path.join(out, `${p.key}.png`), fs.readFileSync(icon));
  fs.writeFileSync(path.join(out, `${p.key}.ico`), ico(fs.readFileSync(icon)));
}
// 빌드 스크립트가 읽기 쉬운 줄 목록: key<TAB>file<TAB>name<TAB>url
fs.writeFileSync(path.join(out, 'list.tsv'), programs.map((p) => [p.key, p.file, p.name, p.url].join('\t')).join('\n') + '\n');
const appsFile = path.join(STAGE, 'base', 'apps.json');
const apps = JSON.parse(fs.readFileSync(appsFile, 'utf8'));
apps.programs = programs.map(({ key, name, en, url, icon }) => ({ key, name, en, url, icon }));
fs.writeFileSync(appsFile, JSON.stringify(apps));
// 첫 화면이 프로그램 아이콘을 보여 주도록 base 에 아이콘이 있는지 확인
for (const p of programs) {
  const to = path.join(STAGE, 'base', p.icon);
  if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(out, `${p.key}.png`), to); }
}
console.log('프로그램별 설치 목록', programs.length, '개:', programs.map((p) => p.key).join(', '));
