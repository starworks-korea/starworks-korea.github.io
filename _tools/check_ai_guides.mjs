// AI 안내 조각 검사: index.json 에 있는 파일이 있는지, 4 KB 이하, ### 머리, 조각에 적힌 `명령 …` 의 첫 단어가 aicmd.js def 에 있는지
import fs from 'fs'; const R = process.argv[2] || 'tools/cadpro';
const ix = JSON.parse(fs.readFileSync(`${R}/ext/ai/modules/index.json`, 'utf8'));
const defs = new Set([...fs.readFileSync(`${R}/aicmd.js`, 'utf8').matchAll(/def\('([a-z0-9_]+)'/g)].map(m => m[1]));
// ext/ 아래 확장이 SW.defCommand('이름', …) 로 넣는 명령도 (comp.js·usage.js 등)
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : /\.js$/.test(e.name) ? [`${d}/${e.name}`] : []);
for (const f of walk(`${R}/ext`)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/defCommand\('([a-z0-9_]+)'/g)) defs.add(m[1]);
let bad = 0; const say = (ok, m) => { console.log((ok ? 'OK   ' : 'FAIL ') + m); if (!ok) bad++; };
for (const m of ix.modules) {
  const f = `${R}/ext/ai/modules/${m}.md`; if (!fs.existsSync(f)) { say(false, `${m}: 파일 없음`); continue; }
  const t = fs.readFileSync(f, 'utf8'); say(t.length <= 4096, `${m}: ${t.length} B (≤ 4096)`); say(/^### /.test(t), `${m}: ### 머리`);
  const blk = [...t.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].flatMap(b => b[1].split('\n').map(l => (l.match(/^([a-z][a-z0-9_]*) /) || [])[1]).filter(Boolean));
  const used = new Set([...[...t.matchAll(/`([a-z][a-z0-9_]*) [^`]*`/g)].map(x => x[1]), ...blk].filter(w => w === m || defs.has(w) || /^(fem|robot|cam|scan|cfd|vib|em)$/.test(w)));
  for (const w of used) say(defs.has(w), `${m}: 명령 '${w}' 이 커맨드 터미널에 있음`);
}
process.exit(bad ? 1 : 0);
