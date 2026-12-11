/* 스타웍스크래프트 CAD — AI 설계 지침 묶음 (V229, 대표님 12/11 "모든 설계 스킬을 내 캐드 프로그램에 넣고, AI 처음 연결 때 한 번에")
   지침 파일은 CAD 안 ext/ai/rules/*.md 에 들어 있음(외부에 두지 않음).
   window.SWAIRules
     .list()            파일 이름 목록
     .ready             모두 읽힌 뒤 풀리는 Promise
     .text()            Promise<묶음 글 전체>
     .textSync()        읽힌 뒤면 묶음 글(아니면 '')
     .files()           Promise<[{name, text}]>
     .first(channel)    처음 부를 때만 묶음 글, 그 뒤로는 '' (channel: 'chrome' | 'api' | 'sample' 등 따로 셈)
     .mark(channel)     다른 곳(예: API 시스템 글)에 이미 넣었다고 표시 → first(channel) 가 '' 를 줌
     .reset(channel)    새 대화 시작 때 다시 한 번 주도록
   채널 약속: 'api' = 왼쪽 대화 창(본인 키), 'chrome' = 크롬 Claude 의 CAD.help() 첫 호출, 'sample' = 아티팩트 구독 길
   다른 AI(Gemini·GPT 등)에 줄 첨부 묶음에는 묶음마다 design_rules.md 로 한 번씩 넣음(scan.js aiFiles).
   규칙(46번): eval·동적 import 없음. */
(function () {
'use strict';
const SRC = (document.currentScript && document.currentScript.src) || '';
const BASE = SRC.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'rules/';
const VQ = (SRC.match(/\?v=[^&#]*/) || [''])[0];
const LIST = [
  '01_md-plan-first-starwork.md',
  '02_file-save-location-report.md',
  '03_scan-yeoksulgye-jichim.md',
  '04_model-jwapyo-jeongryeol.md',
  '05_3d-modeling-render-set.md',
  '06_modeling-gijun-ifc.md',
  '07_domyeon-2d-al-cfrp.md',
  '08_dxf-seon-jeongri.md',
  '09_dxf-dimstyle-starwork.md',
  '10_judge-error-intent.md',
];
const HEAD = '# 스타웍스 설계 지침 묶음 (스타웍스크래프트 CAD 내장, ' + LIST.length + '개 파일)\n\n'
  + '이 CAD 로 3D 모델·스캔 역설계·2D 도면·DXF·STEP 을 만들거나 고칠 때 아래 지침을 모두 지키십시오.\n'
  + '- 이 묶음은 연결을 시작할 때 한 번만 드립니다. 뒤 요청에서는 다시 보내지 않으니 이 대화 내내 기억해 적용하십시오.\n'
  + '- 다시 보려면 CAD.rules() (크롬 Claude) 또는 SWAIRules.text() 를 부르십시오.\n'
  + '- 순서: 기획 MD 먼저 → 사진 → 큰 형상(각도 맞춤: 수평·수직 ±3° → 30/45/60 ±2° → 1° 단위) → 작은 형상(반복 형상 분석 먼저) → 구배·R·필렛·활 구배 마지막 → 변형·편차 → 좌표 정렬(밑면 Z=0, 긴 쪽 X) → 도면(치수 스타일·선 정리).\n'
  + '- 판정 문턱 0.2 mm(간격 0.3 mm), 한 번 잰 값이 아니라 띠·구역 평균으로. 측정 오차와 설계 의도는 8가지 기준 점수로 가름(10번 파일).\n'
  + '- 파일을 만들면 보고에 전체 경로와 파일 이름, 어느 PC 인지를 적으십시오.\n'
  + '- CAD 안 명령: 스캔 역설계는 SWScan.ops / 글 명령 scanops 의 snap·crown·pattern·align·judge·solid·edges·deform (ext/scan/ai_guide.md).\n';
let FILES = null, TXT = '';
const ready = (async () => {
  const out = [];
  for (const n of LIST) {
    let t = '';
    try { const r = await fetch(BASE + n + VQ, { cache: 'no-cache' }); if (r.ok) t = await r.text(); } catch (e) { }
    out.push({ name: n, text: t });
  }
  FILES = out;
  TXT = HEAD + out.filter(f => f.text).map(f => '\n\n---\n## 파일: ' + f.name + '\n\n' + f.text.trim()).join('') + '\n';
  return TXT;
})();
const sent = {};
window.SWAIRules = Object.freeze({
  list: () => LIST.slice(),
  ready,
  text: () => ready,
  textSync: () => TXT,
  files: async () => { await ready; return FILES.map(f => ({ name: f.name, text: f.text })); },
  first: async (ch) => { ch = ch || 'default'; if (sent[ch]) return ''; sent[ch] = true; return ready; },
  mark: (ch) => { sent[ch || 'default'] = true; },
  wasSent: (ch) => !!sent[ch || 'default'],
  reset: (ch) => { if (ch) delete sent[ch]; else Object.keys(sent).forEach(k => delete sent[k]); },
  bytes: () => new TextEncoder().encode(TXT).length,
});
})();
