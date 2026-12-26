// 터미널용 CAM: 자동 업데이트로 받은 새 CAM 이 있으면 그것을, 없으면 설치된 것을 씀. 설치할 때 bin/ 에 들어갑니다.
// 고르는 규칙은 launcher/src/update.rs 의 active 와 같음.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = path.join(import.meta.dirname, '..');
const update = process.platform === 'darwin' ? path.join(os.homedir(), 'Library/Application Support/StarWorksOffline/update') : path.join(dir, 'update');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
let main = path.join(dir, 'www/tools/cam/starcam.mjs');
const base = read(path.join(dir, 'www/__units/cam')).split(' ')[0];
const unit = read(path.join(update, 'active.txt')).split('\n').map((l) => l.split(' ')).find(([n]) => n === 'cam');
if (base && unit && Number(unit[1]) >= Number(base)) {
  const newer = path.join(update, 'units', `cam-${unit[2]}`, 'tools/cam/starcam.mjs');
  if (fs.existsSync(newer)) main = newer;
}
process.argv[1] = main;
await import(pathToFileURL(main));
