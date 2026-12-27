// 이랑산업 홈페이지(?brand=erang)에서 보이는 프로그램 아이콘 만들기 (2026-12-25 대표 지시)
// 사용: node _tools/make_erang_icons.mjs   (playwright + 크롬, 한글 글꼴 필요)
// 출력: tools/icons/erang/<원래 아이콘 이름>.png (192) — 툴 페이지가 원래 이름으로 찾아 바꿔 끼움. 없는 이름은 원래 아이콘 그대로.
// 새 프로그램 = 아래 표에 한 줄 추가. 띠 색은 스타웍스 아이콘과 같게.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'tools/icons/erang');
const NAVY = '#1E3252';
// 이랑 마크: 이랑 홈페이지 mark-erang.svg 의 경로 그대로 (폭 699974, 높이 575469 × 0.82)
const MARK = 'M699974 422275 L448284 422275 L155573 218422 L155573 210201 L457399 0 L699974 0 L435159 211137 Z M169008 575469 L0 575469 L184503 420688 L0 265907 L175359 265907 L379298 415348 L379298 421375 Z';
const mark = (x, y, w) => { const s = w / 699974; return `<path fill="#FFFFFF" transform="translate(${x} ${y}) scale(${s} ${s * 0.82})" d="${MARK}"/>`; };
const FONT = `font-family="Arial, 'Liberation Sans', 'Noto Sans KR', 'Noto Sans CJK KR', 'Malgun Gothic', sans-serif" font-weight="900" text-anchor="middle"`;
const P = [ // [파일 이름, 띠 글자, 띠 색, 글자 색]
  ['cadpro-192', 'CAD', '#FACC15', NAVY], ['caecraft-192', 'CAE', '#22D3EE', NAVY], ['cad2d-192', '2D CAD', '#0369A1'], ['cam-192', 'CAM', '#F97316'],
  ['viewer-192', 'VIEWER', '#0EA5E9'], ['doc-192', 'OFFICE', '#16A34A'], ['convert-192', 'MS→한글', '#2563EB'],
  ['hwp-192', '한글', '#DB2777'], ['word-192', 'WORD', '#2563EB'], ['excel-192', 'EXCEL', '#15803D'], ['ppt-192', 'PPT', '#C2410C'],
];
const ROBOT = ['robot-cobot-192', 'robot-scara-192'];   // 로봇 그림은 그대로 두고 왼쪽 위 작은 별 마크만 이랑 마크로
const icon = (t, c, tc = '#FFFFFF') => `<defs><clipPath id="c"><rect width="512" height="512" rx="92"/></clipPath></defs><g clip-path="url(#c)"><rect width="512" height="512" fill="${NAVY}"/><rect y="400" width="512" height="112" fill="${c}"/></g>`
  + mark(141, 72, 230) + `<text x="256" y="352" ${FONT} font-size="84" letter-spacing="5" fill="#FFFFFF">ERANG</text>`
  + `<text x="256" y="482" ${FONT} font-size="${Math.min(76, 400 / (t.length * 0.78))}" letter-spacing="4" fill="${tc}">${t}</text>`;
const robot = f => `<image href="data:image/png;base64,${fs.readFileSync(path.join(ROOT, 'tools/icons', f + '.png')).toString('base64')}" width="512" height="512"/><rect x="30" y="46" width="90" height="86" fill="${NAVY}"/><rect x="40" y="30" width="80" height="24" fill="${NAVY}"/>` + mark(40, 52, 84);
// 2D CAD CAM: 스타웍스 아이콘처럼 띠를 둘로 나눔 (왼쪽 2D CAD 하늘 + 오른쪽 CAM 주황)
const cam2d = () => icon('', '#F97316') + `<g clip-path="url(#c)"><rect y="400" width="197" height="112" fill="#0369A1"/></g>`
  + `<text x="106" y="480" ${FONT} font-size="70" letter-spacing="3" fill="#FFFFFF">2D</text><text x="346" y="480" ${FONT} font-size="70" letter-spacing="3" fill="#FFFFFF">CAM</text>`;
fs.mkdirSync(OUT, { recursive: true });
const b = await pw.chromium.launch(), page = await b.newPage({ viewport: { width: 192, height: 192 } });
for (const [f, s] of [...P.map(([f, ...a]) => [f, icon(...a)]), ['cam2d-192', cam2d()], ...ROBOT.map(f => [f, robot(f)])]) {
  await page.setContent(`<style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="192" height="192">${s}</svg>`);
  await page.screenshot({ path: path.join(OUT, f + '.png'), omitBackground: true });
}
await b.close();
