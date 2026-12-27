// 스타웍스크래프트 CAD 설치판(PWA) 자동 업데이트 목록 만들기 — 새 판을 tools/cadpro 에 넣은 뒤 commit 전에 꼭 돌릴 것.
//   node _tools/make_swver.mjs [cadpro|caecraft]   (저장소 맨 위에서, 기본 cadpro — 184번 12/27 스타CAE 크래프트 tools/caecraft 도)
// tools/cadpro/swver.json = { ver: 'V218', made, files: { '경로': sha256 앞 16자 } }
// 설치된 앱(sw.js)은 이 목록과 파일 내용 해시를 비교해 바뀐 파일만 새로 받습니다.
// 잊어도 앱은 망가지지 않지만(첫 화면 해시가 안 맞으면 모든 파일을 서버에 다시 물어봄) 갱신이 느려집니다.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', process.argv[2] || 'cadpro');
const SKIP = new Set(['swver.json', 'sw.js', 'coi-serviceworker.js']);
const files = {};
(function walk(d) {
  for (const n of readdirSync(d).sort()) {
    if (n.startsWith('.')) continue;
    const p = join(d, n), st = statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    const rel = relative(ROOT, p).split('\\').join('/');
    if (SKIP.has(rel)) continue;
    files[rel] = createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16);
  }
})(ROOT);
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const m = html.match(/id="ver"[^>]*>\s*([^<\s]+)\s*</);
const ver = m ? m[1] : '?';
writeFileSync(join(ROOT, 'swver.json'), JSON.stringify({ ver, made: new Date().toISOString(), files }, null, 0) + '\n');
console.log('swver.json:', ver, Object.keys(files).length, '개 파일');
