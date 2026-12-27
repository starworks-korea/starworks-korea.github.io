// programs.json·components.json → 짧은 설치 줄(i/<id>.ps1·i/<id>.sh)과 AI 가 읽는 설치 안내(llms.txt·install.md·install.json).
// make.mjs 가 부릅니다. 고친 뒤에는 `node _offline/oneline/make.mjs` 로 다시 만들어 함께 커밋합니다(시험이 어긋나면 실패).
import fs from 'node:fs';
import path from 'node:path';

export function makeDocs(root) {
  const H = 'https://starworks-korea.github.io';
  const REL = 'https://github.com/starworks-korea/starworks-korea.github.io/releases/latest/download';
  const programs = JSON.parse(fs.readFileSync(path.join(root, '_offline/programs.json'), 'utf8'));
  const comps = JSON.parse(fs.readFileSync(path.join(root, '_offline/components.json'), 'utf8'));
  const note = new Map(comps.flatMap((c) => c.apps).map((a) => [a.url, a]));
  const apt = (file) => file.toLowerCase().replace(/[^a-z0-9.+-]/g, '-');
  const id = (file) => apt(file).replace(/^starcad-/, '');
  const list = [
    { id: 'all', key: 'all', file: null, name: '스타웍스 프로그램 전체', en: 'All STAR Works programs', apt: 'starworks-all', note: '아래 프로그램 전부', noteEn: 'Every program below, one install' },
    ...programs.map((p) => ({ id: id(p.file), key: p.key, file: p.file, name: p.name, en: p.en, apt: apt(p.file), url: p.url, hidden: !!p.hidden,
      note: note.get(p.url)?.note || '', noteEn: note.get(p.url)?.noteEn || '' })),
  ];
  // "hidden": true 인 프로그램은 안내(install.json·install.md·llms.txt)에서 뺍니다. 이미 설치한 분이 새 판을 받도록 i/<id> 줄은 그대로 만듭니다.
  const pub = list.filter((x) => !x.hidden);
  const cadOn = pub.some((x) => x.key === 'cad');
  const ex = pub.find((x) => x.key === 'cad') || pub.find((x) => x.key === 'viewer') || pub[1];
  const W = '%LOCALAPPDATA%\\Programs\\StarWorksOffline', M = '/Library/Application Support/StarWorksOffline', L = '~/.local/share/StarWorksOffline';
  const cmd = (x) => {
    const arg = x.file || '', win = x.file ? `${x.file}-Windows.exe` : 'StarWorks-Offline-Windows.exe';
    return {
      windows: {
        install: `powershell -c "irm ${H}/i/${x.id}.ps1|iex"`,
        installNote: 'Works in Command Prompt, PowerShell and the Run box (Win+R). No admin rights. Same line updates to the newest edition.',
        file: `${REL}/${win}`,
        silentInstall: `"${win}" /S`,
        check: `${W}\\www\\__installed\\${x.key}`,
        uninstall: x.file ? `"${W}\\uninstall-${x.key}.exe" /S` : `"${W}\\uninstall.exe" /S`,
      },
      macos: {
        install: `curl -fsSL ${H}/i/${x.id}.sh | bash`,
        installNote: 'Asks for the Mac login password once (installs into /Applications). Same line updates.',
        file: `${REL}/${x.file ? x.file + '-Mac.pkg' : 'StarWorks-Offline-Mac.pkg'}`,
        silentInstall: `sudo installer -pkg <file> -target /`,
        check: `${M}/www/__installed/${x.key}`,
        uninstall: x.file ? `Move the app to the Trash, or remove everything: sh "${M}/uninstall.command"` : `sh "${M}/uninstall.command"`,
      },
      linux: {
        install: `curl -fsSL ${H}/i/${x.id}.sh | bash`,
        installNote: 'No root, installs for this user (x86-64). For automatic updates with apt use the apt lines instead.',
        apt: `curl -fsSL https://github.com/starworks-korea/starworks-korea.github.io/releases/download/apt/setup.sh | sudo sh && sudo apt install -y ${x.apt}`,
        update: 'run the same install line again, or with apt: sudo apt update && sudo apt upgrade',
        file: `${REL}/${x.file ? x.file + '-Linux.run' : 'StarWorks-Offline-Linux.run'}`,
        check: `${L}/www/__installed/${x.key}   (apt: /opt/starworks/www/__installed/${x.key})`,
        uninstall: x.file ? `sh ${L}/uninstall.sh ${x.key}   (apt: sudo apt remove ${x.apt})` : `sh ${L}/uninstall.sh --everything   (apt: sudo apt remove 'starcad-*' 'starworks-*')`,
      },
      arg,
    };
  };

  // 1. 짧은 설치 줄
  const idir = path.join(root, 'i');
  fs.rmSync(idir, { recursive: true, force: true }); fs.mkdirSync(idir);
  for (const x of list) {
    const a = x.file || '';
    fs.writeFileSync(path.join(idir, `${x.id}.ps1`), `# ${x.en} - one-line install for Windows. See ${H}/install.md\n& ([scriptblock]::Create((Invoke-RestMethod ${H}/install.ps1)))${a ? ' ' + a : ''}\n`);
    fs.writeFileSync(path.join(idir, `${x.id}.sh`), `#!/bin/sh\n# ${x.en} - one-line install for macOS and Linux. See ${H}/install.md\ncurl -fsSL ${H}/install.sh | bash -s --${a ? ' ' + a : ''} "$@"\n`);
  }

  // 2. 프로그램이 읽는 목록
  const json = {
    schema: 'starworks-install/1',
    about: 'STAR Works / Star CAD Craft offline programs. Each runs on this computer (127.0.0.1) and opens in Chrome; files never leave the computer.',
    homepage: `${H}/tools.html`,
    guide: `${H}/install.md`,
    latestRelease: 'https://github.com/starworks-korea/starworks-korea.github.io/releases/latest',
    checksums: `${REL}/SHA256SUMS.txt`,
    updates: 'Rebuilt automatically every day at 03:00 KST when a program changes. Installed programs update themselves: opening one checks GitHub in the background, downloads only what changed without a password, and the next open uses it (apt installs update through apt). Running an install line again installs the newest edition over the old one; user files are kept.',
    aiConnection: { what: 'Connects AI apps (Claude, Codex, Gemini CLI, Cursor) to Star CAD Craft CAD through MCP', guide: `${H}/tools/starcad-mcp/AI-INSTALL.md`,
      note: (cadOn ? 'After installing cad or all' : 'After installing all') + ', the install line asks'+' y/N. Add "ai" to connect without asking or "noai" to skip (Windows: & ([scriptblock]::Create((irm ' + H + '/install.ps1))) ' + (cadOn ? 'StarCAD-CAD' : 'all') + ' ai).' },
    programs: pub.map((x) => ({ id: x.id, name: x.en, nameKo: x.name, use: x.noteEn, useKo: x.note, ...(x.url ? { opens: x.url } : {}), commands: (({ arg, ...c }) => c)(cmd(x)) })),
  };
  fs.writeFileSync(path.join(root, 'install.json'), JSON.stringify(json, null, 2) + '\n');

  // 3. 사람·AI 가 읽는 안내
  const rows = pub.map((x) => `| \`${x.id}\` | ${x.en} — ${x.noteEn || ''} | ${x.name} |`).join('\n');
  const md = `# Install STAR Works programs (Star CAD Craft)

For people and AI assistants. Pick a program id from the table, then run the line for the computer's OS.
Machine-readable version: ${H}/install.json

한국어 요약: 표에서 프로그램 id 를 고른 뒤, 윈도우는 명령 프롬프트·PowerShell·실행 창, 맥·리눅스는 터미널에 아래 한 줄을 붙여 넣습니다. 같은 줄을 다시 넣으면 새 판으로 바뀝니다.

## Programs

| id | program | 이름 |
|---|---|---|
${rows}

## Install or update (replace \`<id>\`)

| OS | one line |
|---|---|
| Windows 10/11 | \`powershell -c "irm ${H}/i/<id>.ps1\\|iex"\` |
| macOS 11+ | \`curl -fsSL ${H}/i/<id>.sh \\| bash\` |
| Linux x86-64 (no root) | \`curl -fsSL ${H}/i/<id>.sh \\| bash\` |
| Linux with apt (auto updates) | \`curl -fsSL https://github.com/starworks-korea/starworks-korea.github.io/releases/download/apt/setup.sh \\| sudo sh && sudo apt install -y starcad-<id>\` (all: \`starworks-all\`) |

Example, ${ex.en} on Windows: \`powershell -c "irm ${H}/i/${ex.id}.ps1|iex"\`

What the line does: downloads the newest edition from GitHub Releases, checks it against ${REL}/SHA256SUMS.txt, and installs silently.
Windows needs no admin rights and does not change execution policy or antivirus settings. macOS asks for the login password once.
Required parts (Node.js runtime, launcher) are inside the installer; nothing else has to be installed first.

## Check, open, uninstall

| | Windows | macOS | Linux |
|---|---|---|---|
| installed if this file exists | \`${W}\\www\\__installed\\<key>\` | \`${M}/www/__installed/<key>\` | \`${L}/www/__installed/<key>\` (apt: \`/opt/starworks/...\`) |
| open | desktop / Start menu shortcut | Applications folder | app menu |
| uninstall one | \`"${W}\\uninstall-<key>.exe" /S\` | move the app to the Trash | \`sh ${L}/uninstall.sh <key>\` / \`sudo apt remove starcad-<id>\` |
| uninstall all | \`"${W}\\uninstall.exe" /S\` | \`sh "${M}/uninstall.command"\` | \`sh ${L}/uninstall.sh --everything\` / \`sudo apt remove 'starcad-*' 'starworks-*'\` |

\`<key>\` per id: ${pub.map((x) => `${x.id} → ${x.key}`).join(', ')}.

## Connect AI apps to the CAD (optional)

After installing ${cadOn ? '\`cad\` or \`all\`' : '\`all\`'}, the line asks: connect AI apps (Claude, Codex, Gemini CLI, Cursor)? y/N. Default is no.
To decide in advance on Windows: \`powershell -c "& ([scriptblock]::Create((irm ${H}/install.ps1))) ${cadOn ? 'StarCAD-CAD' : 'all'} ai"\` (or \`noai\`); macOS/Linux: \`curl -fsSL ${H}/install.sh | bash -s ${cadOn ? 'StarCAD-CAD' : 'all'} ai\`.
Details: ${H}/tools/starcad-mcp/AI-INSTALL.md

## Notes for AI assistants

- Run one line; do not download and run the installer by hand unless the line fails. Do not disable security settings.
- If the line fails, report its last message. A SHA-256 mismatch means a download problem; retry later.
- The CAD itself also runs in a browser without installing: ${H}/tools/cadpro/index.html
`;
  fs.writeFileSync(path.join(root, 'install.md'), md);

  const llms = `# STAR Works (Star CAD Craft)

> Korean engineering company site. Free Star CAD Craft programs (3D CAD with analysis, 2D CAD CAM, robot simulators, viewers, HWP/Word/Excel/PowerPoint editors) that run in the browser or install for offline use on Windows, macOS and Linux.

## Install

- [Install guide for people and AI assistants](${H}/install.md): program ids and one-line install, update, check and uninstall commands per OS
- [Install list as JSON](${H}/install.json): the same, machine-readable
- [Connect AI apps to the CAD (MCP)](${H}/tools/starcad-mcp/AI-INSTALL.md)

## Programs

- [Tools page](${H}/tools.html): open each program in the browser or download installers
${pub.slice(1).map((x) => `- ${x.en}: ${x.noteEn} (id \`${x.id}\`)`).join('\n')}
`;
  fs.writeFileSync(path.join(root, 'llms.txt'), llms);
  return list.length;
}
