// Star CAD Craft 사용 기록 받는 곳 — Google Apps Script 웹 앱 (대표님 Google 계정, 무료)
// 쓰는 법: README.md 2장. 받은 usage_record.toml 을 시트 "usage" 에 한 줄씩 쌓는다.
// 비밀 키 없음: 아무나 보낼 수 있으므로 형식(schema)·크기만 확인하고 그 밖은 버림.
const SHEET = 'usage';
function doPost(e) {
  const body = (e && e.postData && e.postData.contents) || '';
  if (body.length > 20000 || body.indexOf('schema = "swx-record/1"') !== 0) return out('bad');
  const get = k => { const m = body.match(new RegExp('^' + k + ' = "?([^"\\n]*)"?', 'm')); return m ? m[1] : ''; };
  const sum = sec => { const m = body.match(new RegExp('(?:^|\\n)\\[' + sec.replace('.', '\\.') + '\\]\\n([\\s\\S]*?)(?=\\n\\[|$)')); return m ? m[1].split('\n').reduce((a, l) => a + (Number((l.match(/= (\d+)$/) || [])[1]) || 0), 0) : 0; };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  if (sh.getLastRow() === 0) sh.appendRow(['received', 'version', 'period', 'platform', 'input', 'lang', 'minutes_total',
    'branch', 'branches', 'cad_commands', 'robot_commands', 'analysis_commands', 'usage_record.toml']);
  sh.appendRow([new Date(), get('version'), get('period'), get('platform'), get('input'), get('lang'), Number(get('minutes_total')) || 0,
    get('branch'), (body.match(/^branches = (.*)$/m) || ['', ''])[1], sum('cad.commands'), sum('robot.commands'), sum('analysis.commands'), body]);
  return out('ok');
}
function doGet() { return out('Star CAD Craft usage receiver: ok'); }
function out(t) { return ContentService.createTextOutput(t).setMimeType(ContentService.MimeType.TEXT); }
