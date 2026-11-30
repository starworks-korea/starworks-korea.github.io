/**
 * @OnlyCurrentDoc
 *
 * 스타웍스 툴 리뷰 게시판 — 구글 시트에 묶인 앱스 스크립트 웹 앱
 * (홈페이지 tools.html · ko/tools.html 의 「리뷰 남기기」 창이 씀. 지금은 Starworks CAD-Pro)
 *
 * 하는 일: 리뷰 1건을 시트 feedback 에 1줄로 적고, 대표 메일로 내용과 화면 캡처(첨부 파일)를 보냅니다.
 *          사진은 시트·페이지에 올리지 않고 메일 첨부로만 갑니다(페이지에는 「사진 n장」만 표시).
 *
 * 배포 (처음 한 번) — 시편 주문 때와 같은 순서
 *   1) 구글 시트 새로 만들기 (이름 예: 스타웍스 툴 리뷰)
 *   2) 확장 프로그램 → Apps Script → 이 파일 내용 전체 붙여넣기 → 저장
 *   3) 편집기에서 setup 함수를 한 번 실행 → 권한 승인 (이 시트 읽고 쓰기 + 메일 보내기)
 *   4) 배포 → 새 배포 → 유형 「웹 앱」
 *        다음 사용자 인증 정보로 실행: 나 / 액세스 권한이 있는 사용자: 모든 사용자
 *   5) 웹 앱 URL(https://script.google.com/macros/s/…/exec)을 _tools/make_tools.py 의 FEEDBACK_API 에 넣고
 *      python3 _tools/make_tools.py → push
 *
 * 시트 열: 시각 | 프로그램 | 언어 | 이름 | 소속 | 메일 | 전화 | 상황 | 내용 | 사진 수 | 숨김
 *   - 2026-11-30: 이름·소속(회사명 또는 학교)·메일·전화·개인정보 동의가 모두 있어야 접수 (화면을 거치지 않은 요청도 여기서 막음)
 *   - 열이 바뀌어 옛 feedback 탭은 feedback_old_날짜 로 이름이 바뀌고 새 탭을 만듦
 *   - 숨김 칸에 아무 글자나 쓰면 페이지에서 안 보임 (지우면 다시 보임). 행을 지워도 됨
 *   - 소속·메일·전화는 페이지에 나오지 않음
 * 코드를 고치면: 배포 → 배포 관리 → 수정(연필) → 버전 「새 버전」 → 배포 (URL 그대로)
 */
var TO = '';                      // 비워 두면 이 시트 주인(배포한 계정) 메일로 보냄
var SHEET_NAME = 'feedback';
var HEAD = ['시각', '프로그램', '언어', '이름', '소속', '메일', '전화', '상황', '내용', '사진 수', '숨김'];
var MAX_NAME = 30, MAX_CONTACT = 80, MAX_ORG = 60, MAX_PHONE = 30, MAX_WHERE = 300, MAX_TEXT = 2000, PER_MIN = 20, MAX_LIST = 2000;
var MAX_IMG = 3, MAX_IMG_B64 = 2800000;   // 사진 3장, 장당 약 2 MB (페이지에서 줄여서 보냄)

function to_() { return TO || Session.getEffectiveUser().getEmail(); }
function setup() { sheet_(); MailApp.getRemainingDailyQuota(); Logger.log(to_()); }   // 편집기에서 한 번 실행: 시트 준비 + 권한 승인

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (sh && String(sh.getRange(1, 5).getValue()) !== HEAD[4]) {   // 옛 열 배치 → 따로 보관하고 새로 만듦
    sh.setName(SHEET_NAME + '_old_' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MMdd_HHmmss'));
    sh = null;
  }
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME, 0);
    sh.appendRow(HEAD);
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
    sh.setColumnWidth(8, 320); sh.setColumnWidth(9, 480);
  }
  return sh;
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// 제어 문자 제거 · 줄바꿈 통일 · 앞뒤 공백 · 길이 제한
function clean_(s, n) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n').replace(/\n{4,}/g, '\n\n\n')
    .trim().slice(0, n);
}

// 앞에 ' 를 붙여 시트가 글자 그대로 저장 (수식 주입 차단)
function txt_(s) { return "'" + s; }

// 목록 (숨김 아닌 것, 연락처 빼고) — ?tool=cadpro
function doGet(e) {
  var tool = String((e && e.parameter && e.parameter.tool) || '');
  var v = sheet_().getDataRange().getValues(), list = [];
  for (var i = 1; i < v.length; i++) {
    var r = v[i];
    if (!r[1] || String(r[10]).trim()) continue;
    if (tool && String(r[1]) !== tool) continue;
    var t = r[0] instanceof Date ? r[0].getTime() : (Number(r[0]) || 0);
    list.push({ tool: String(r[1]), name: String(r[3]), where: String(r[7]), text: String(r[8]), img: Number(r[9]) || 0, t: t });
  }
  if (list.length > MAX_LIST) list = list.slice(-MAX_LIST);
  return out_({ ok: true, reviews: list });
}

// 리뷰 쓰기 — 본문(JSON 글자): {tool, lang, name, org, email, phone, agree(true), where, text, images:[{name, type, data(base64)}], website(봇 함정, 비어야 함)}
function doPost(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, error: 'fail' }); }
  var tool = String(d.tool || ''), lang = d.lang === 'ko' ? 'ko' : 'en';
  var name = clean_(d.name, MAX_NAME), contact = clean_(d.email, MAX_CONTACT).replace(/\n/g, ' ');
  var org = clean_(d.org, MAX_ORG).replace(/\n/g, ' '), phone = clean_(d.phone, MAX_PHONE).replace(/\n/g, ' ');
  var where = clean_(d.where, MAX_WHERE), text = clean_(d.text, MAX_TEXT);
  var now = new Date(), back = { tool: tool, name: name, where: where, text: text, img: 0, t: now.getTime() };
  if (d.website) return out_({ ok: true, review: back });   // 봇: 저장 안 함
  if (!/^[a-z0-9_-]{2,20}$/.test(tool)) return out_({ ok: false, error: 'fail' });
  if (d.agree !== true) return out_({ ok: false, error: 'needagree' });
  if (!name) return out_({ ok: false, error: 'needname' });
  if (!org) return out_({ ok: false, error: 'needorg' });
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(contact)) return out_({ ok: false, error: 'needmail' });
  if (phone.replace(/\D/g, '').length < 9) return out_({ ok: false, error: 'needphone' });
  if (text.length < 2) return out_({ ok: false, error: 'needtext' });

  var blobs = [], imgs = d.images instanceof Array ? d.images.slice(0, MAX_IMG) : [];
  for (var i = 0; i < imgs.length; i++) {
    var im = imgs[i] || {}, type = String(im.type || '');
    if (!/^image\/(png|jpeg|webp)$/.test(type) || typeof im.data !== 'string' || im.data.length > MAX_IMG_B64) return out_({ ok: false, error: 'badimg' });
    try {
      blobs.push(Utilities.newBlob(Utilities.base64Decode(im.data), type, 'capture_' + (i + 1) + '.' + type.split('/')[1].replace('jpeg', 'jpg')));
    } catch (x) { return out_({ ok: false, error: 'badimg' }); }
  }
  back.img = blobs.length;

  var cache = CacheService.getScriptCache();
  var dupKey = 'd' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256, tool + '\n' + name + '\n' + where + '\n' + text, Utilities.Charset.UTF_8));
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return out_({ ok: false, error: 'rate' });
  try {
    if (cache.get(dupKey)) return out_({ ok: false, error: 'dup' });
    var minKey = 'm' + Math.floor(Date.now() / 60000), n = Number(cache.get(minKey) || 0);
    if (n >= PER_MIN) return out_({ ok: false, error: 'rate' });
    sheet_().appendRow([now, txt_(tool), lang, txt_(name), txt_(org), txt_(contact), txt_(phone), txt_(where), txt_(text), blobs.length, '']);
    cache.put(minKey, String(n + 1), 120);
    cache.put(dupKey, '1', 21600);
  } finally {
    lock.releaseLock();
  }
  try {   // 메일이 실패해도 시트에는 남음
    var body = '프로그램: ' + tool + '\n이름: ' + name + '\n소속: ' + org + '\n메일: ' + contact + '\n전화: ' + phone + '\n언어: ' + lang +
               '\n\n[어느 상황]\n' + (where || '(없음)') + '\n\n[내용]\n' + text + '\n\n사진: ' + blobs.length + '장 (첨부)';
    var mail = { to: to_(), subject: '[스타웍스 툴 리뷰] ' + tool + ' · ' + name, body: body, name: '스타웍스 툴 리뷰' };
    if (blobs.length) mail.attachments = blobs;
    mail.replyTo = contact;
    MailApp.sendEmail(mail);
  } catch (x) {}
  return out_({ ok: true, review: back });
}
