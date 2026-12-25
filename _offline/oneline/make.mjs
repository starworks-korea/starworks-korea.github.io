// install.src.ps1(한글 원본) → 홈페이지 맨 위 install.ps1(ASCII 만).
// 한글이 든 작은따옴표 글은 (K '<Base64>') 로, 한글 주석 줄은 뺍니다. 쓰는 법: node _offline/oneline/make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const src = fs.readFileSync(path.join(here, 'install.src.ps1'), 'utf8');
const ascii = (s) => /^[\x00-\x7f]*$/.test(s);
const head = `# STAR Works programs - one-line install for Windows 10/11 (source: _offline/oneline/install.src.ps1)
#
# Command Prompt, PowerShell or the Run box (Win+R), the same line:
#   all programs:  powershell -NoProfile -Command "& ([scriptblock]::Create((irm https://starworks-korea.github.io/install.ps1)))"
#   one program:   powershell -NoProfile -Command "& ([scriptblock]::Create((irm https://starworks-korea.github.io/install.ps1))) StarCAD-CAD"
#   (after CAD or all, it asks y/N before connecting AI apps; add "ai" to connect without asking, "noai" to skip)
# Inside PowerShell, shorter:  irm https://starworks-korea.github.io/install.ps1 | iex   (one program: put $env:STARCAD='StarCAD-CAD'; first)
#
# Downloads the latest edition from GitHub Releases, checks its SHA-256, installs silently for this user without admin rights.
# Running it again installs the new edition over the old one. Execution policy and antivirus settings are not touched.
# This file is ASCII only on purpose: Windows PowerShell 5.1 misreads UTF-8 text without a BOM.
`;
const out = [];
for (const line of src.split('\n')) {
  if (/^\s*#/.test(line)) { if (ascii(line)) out.push(line); continue; }
  const conv = line.replace(/'((?:[^']|'')*)'/g, (m, body) => ascii(body) ? m : `(K '${Buffer.from(body.replace(/''/g, "'"), 'utf8').toString('base64')}')`);
  if (!ascii(conv)) throw new Error('한글이 작은따옴표 밖에 있습니다: ' + line);
  out.push(conv);
}
fs.writeFileSync(path.join(root, 'install.ps1'), head + out.join('\n').replace(/^\n+/, ''));
console.log('install.ps1', fs.statSync(path.join(root, 'install.ps1')).size, 'bytes');
const { makeDocs } = await import('./docs.mjs');
console.log('docs', makeDocs(root), 'programs');
