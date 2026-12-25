/* 스타 CAD 크래프트 — 해석 풀 곳 고르기 `remote` (178번 기획, 12/26 대표님 "직접 서버 연동은 복잡하니 AI 를 통해서")
   CAD 는 얇게: 풀 곳(브라우저·내 PC·Kaggle·자동)을 고르고 보여 주기만 한다. 서버로 보내기·로그인·결과 받기는
   사용자 PC 의 AI 앱(Kaggle 공식 커넥터) 또는 Rust 도구 swdispatch(starworks-cae-library tools/swdispatch)가 한다.
   로그인 정보는 이 페이지에 두지 않는다(저장소·localStorage 에도 없음). 고른 풀 곳 이름만 localStorage 'sw.remote.where'.
   보안 표시(remote secret on)는 이 문서를 외부로 보내지 말라는 표시 — swdispatch 쪽 잠금(.swsecret 파일)과 같은 뜻으로 AI 에게 보임.
   규칙(46번): eval·동적 import 없음. */
(() => {
'use strict';
if (!window.SW || typeof SW.defCommand !== 'function') return;
const ko = () => !(window.SWLang && SWLang.lang === 'en') && !(window.SWLang && SWLang.ko === false);
const T = (k, e) => (ko() ? k : e);
const KEY = 'sw.remote.where', SKEY = 'sw.remote.secret';
const PLACES = {
  auto:    ['자동 — 브라우저·내 PC 중 빠른 곳 (Kaggle 은 직접 고를 때만)', 'auto — browser or my PC, whichever is faster (Kaggle only when chosen by hand)'],
  browser: ['브라우저 안 — 지금 이 페이지의 솔버(작은 모델)', 'browser — the solver in this page (small models)'],
  local:   ['내 PC — 코어 전부, 보안 자료도 됨', 'my PC — all cores, secret data allowed'],
  claude:  ['Claude 가 바로 풂 — AI 의 작업 상자(CPU 4개·메모리 약 15 GB·GPU 없음). 작은 해석용: 절점 약 20만 개·30분 이내 권장(대략)', 'Claude solves it — the AI work box (4 CPUs, about 15 GB, no GPU). Small jobs: about 200k nodes and 30 min or less (rough)'],
  kaggle:  ['Kaggle 무료 CPU 세션(4 vCPU·31 GB·12시간, 자기 계정)', 'Kaggle free CPU session (4 vCPU, 31 GB, 12 h, own account)'],
};
const NOTICE = () => T('주의: Kaggle 이용약관에 개인·비상업 용도 제한이 있을 수 있습니다(원문 kaggle.com/terms 를 직접 확인하세요). 회사·고객 의뢰 해석은 내 PC 나 자기 계정 유료 클라우드를 권합니다. 한 사람 한 계정.', 'Note: Kaggle terms may limit use to personal, non-commercial purposes (check kaggle.com/terms yourself). For company or customer jobs use your PC or your own paid cloud. One account per person.');
const CLAUDE_NOTE = () => T('Claude 가 바로 풀기: 작업 묶음(remote job)을 AI 대화에 올리면 AI 가 자기 클라우드 작업 상자에서 swdispatch 로 풀고 결과를 돌려줍니다. 파일이 이 PC 밖(Anthropic 클라우드)으로 나가므로 보안 표시 문서는 막습니다. 큰 해석은 내 PC 로.', 'Claude solves it: hand the job bundle (remote job) to the AI chat; the AI solves it with swdispatch in its cloud work box and returns the results. Files leave this PC (Anthropic cloud), so secret documents are blocked. Big jobs: my PC.');
const GUIDE = 'https://starworks-korea.github.io/tools/cadpro/ext/ai/kaggle-connect.md';
const GUIDE_TXT = () => T('Kaggle 연결은 각자 자기 계정·자기 AI 앱(Claude·ChatGPT·Gemini CLI 등)으로 합니다. 안내: remote guide  (' + GUIDE + ')', 'Connect Kaggle with your own account in your own AI app (Claude, ChatGPT, Gemini CLI …). Guide: remote guide  (' + GUIDE + ')');
const OUTSIDE = { kaggle: 1, claude: 1 };
const get = () => { try { return localStorage.getItem(KEY) || 'browser'; } catch (_) { return 'browser'; } };
const docName = () => { try { const s = SW.state && SW.state(); const d = s && s.docs && s.active != null ? s.docs[s.active] : null; return String((d && (d.name || d.title)) || (typeof d === 'string' && d) || (typeof s.active === 'string' && s.active) || 'Product1'); } catch (_) { return 'Product1'; } };
const secretSet = () => { try { return JSON.parse(localStorage.getItem(SKEY) || '[]'); } catch (_) { return []; } };
const isSecret = () => secretSet().includes(docName());
const info = () => ({ where: get(), secret: isSecret(), doc: docName(),
  how: get() === 'claude' ? 'remote job → give the job folder to Claude (chat upload or starcad-mcp); Claude runs swdispatch run job.toml in its own box and returns out_<name>/'
    : get() === 'kaggle'
    ? 'AI app with the Kaggle connector: swdispatch kaggle-mcp job.toml → save_notebook → status → collect. Without AI: swdispatch solve job.toml --where kaggle --yes'
    : get() === 'local' ? 'swdispatch run job.toml (all cores on this PC)' : get() === 'auto' ? 'swdispatch solve job.toml (auto never picks Kaggle by itself)' : 'solve here: fem solve / analysis solve' });
window.SWRemote = { where: get, secret: isSecret, info };

SW.defCommand('remote', '풀곳', '[where] | set auto|browser|local|kaggle [yes] | secret on|off | job [이름]', ['해석을 어디서 풀지 고르기·보기 (보내기·로그인은 AI 앱 Kaggle 커넥터나 swdispatch 가 함)', 'Choose/show where analyses are solved (sending and sign-in are done by the AI app Kaggle connector or swdispatch)'], async o => {
  const sub = String(o.pos[0] || 'where').toLowerCase();
  if (sub === 'where' || sub === '보기' || sub === 'info') {
    const w = get(), lines = [T('풀 곳: ', 'Solve at: ') + w + '  — ' + T(PLACES[w][0], PLACES[w][1])];
    if (isSecret()) lines.push(T('이 문서는 보안 표시 → 내 PC·브라우저에서만 풉니다', 'This document is marked secret → solve only on my PC or in the browser'));
    lines.push(T('고를 수 있는 곳:', 'Places:')); for (const k of Object.keys(PLACES)) lines.push(`  ${k.padEnd(8)} ${T(PLACES[k][0], PLACES[k][1])}`);
    lines.push(T('보내는 법: ', 'How: ') + info().how);
    if (w === 'claude') lines.push(CLAUDE_NOTE());
    lines.push(NOTICE());
    lines.push(GUIDE_TXT());
    lines.push(T('로그인은 AI 앱 커넥터 화면이나 kaggle auth login 에서 본인이 합니다(이 CAD 는 로그인 정보를 갖지 않음).', 'Sign in yourself in the AI app connector screen or with kaggle auth login (this CAD holds no credentials).'));
    return { text: lines.join('\n'), data: info() };
  }
  if (sub === 'guide' || sub === '안내' || sub === 'help') {
    const L = T(['Kaggle 에서 풀기 — 각자 연결 (우리 프로그램은 추천·안내만, 로그인 정보는 받지 않음)',
      '1. kaggle.com 가입 → 휴대폰 인증(GPU·인터넷에 필요)',
      '2. AI 앱에 Kaggle 연결(공식 MCP https://www.kaggle.com/mcp): Claude = Customize → Connectors / ChatGPT = 개발자 모드 chatgpt.com/plugins / Gemini CLI = gemini mcp add --transport http kaggle https://www.kaggle.com/mcp (Gemini 앱은 미국·영어만 → 한국 계정 안 됨)',
      '3. remote set kaggle yes → remote job 이름 → result save all',
      '4. AI 에게: "Kaggle 커넥터로 job_이름.toml 을 풀어 주세요. 보낼 파일을 먼저 보여 주세요. 비공개·인터넷 끔·CPU." (붙여 넣을 문구 전체는 안내 4장)',
      '5. 결과: AI 가 받아 out_이름/ 에 모음 (AI 없이: swdispatch solve|status|pull job_이름.toml)',
      '주의: 개인·비상업 용도 제한이 있을 수 있음 · 보안 표시 자료는 안 보냄 · 한 사람 한 계정 · 무료 CPU 4 vCPU·31 GB·12시간, GPU 주 약 30시간',
      '자세한 안내(어떤 AI 든 읽을 수 있는 글): ' + GUIDE],
      ['Solve on Kaggle — everyone connects their own (we only recommend and guide; no credentials here)',
      '1. Sign up at kaggle.com → phone verification (needed for GPU/internet)',
      '2. Connect Kaggle in your AI app (official MCP https://www.kaggle.com/mcp): Claude = Customize → Connectors / ChatGPT = developer mode chatgpt.com/plugins / Gemini CLI = gemini mcp add --transport http kaggle https://www.kaggle.com/mcp (Gemini app: US, English only)',
      '3. remote set kaggle yes → remote job <name> → result save all',
      '4. Tell the AI: "Solve job_<name>.toml with the Kaggle connector. Show me the files first. Private, internet off, CPU." (full prompt in section 4 of the guide)',
      '5. Results: the AI collects them in out_<name>/ (without AI: swdispatch solve|status|pull job_<name>.toml)',
      'Note: personal/non-commercial limits may apply · secret data is never sent · one account per person · free CPU 4 vCPU, 31 GB, 12 h; GPU about 30 h/week',
      'Full guide (plain text any AI can read): ' + GUIDE]);
    return { text: L.join('\n'), data: { guide: GUIDE, mcp: 'https://www.kaggle.com/mcp' } };
  }
  if (sub === 'set' || sub === '고르기') {
    const w = String(o.pos[1] || '').toLowerCase();
    if (!PLACES[w]) throw new Error('remote set auto|browser|local|claude|kaggle');
    if (OUTSIDE[w] && isSecret()) throw new Error(T(`보안 표시 문서는 ${w === 'kaggle' ? 'Kaggle' : 'Claude 작업 상자'} 에 보낼 수 없습니다`, `A secret document cannot go to ${w === 'kaggle' ? 'Kaggle' : 'the Claude work box'}`));
    if (w === 'kaggle' && !/^(yes|ok|예|확인)$/i.test(String(o.pos[2] || ''))) return { text: NOTICE() + '\n' + GUIDE_TXT() + '\n' + T('알고 쓰시려면: remote set kaggle yes', 'To go on: remote set kaggle yes'), data: Object.assign(info(), { needs: 'remote set kaggle yes' }) };
    try { localStorage.setItem(KEY, w); } catch (_) {}
    return { text: T('풀 곳 = ', 'Solve at = ') + w + '  — ' + T(PLACES[w][0], PLACES[w][1]) + (w === 'claude' ? '\n' + CLAUDE_NOTE() : w === 'kaggle' ? '\n' + GUIDE_TXT() : ''), data: info() };
  }
  if (sub === 'secret' || sub === '보안') {
    const on = !/^(off|끔|no|0)$/i.test(String(o.pos[1] || 'on')); const s = secretSet().filter(n => n !== docName()); if (on) s.push(docName());
    try { localStorage.setItem(SKEY, JSON.stringify(s)); if (on && OUTSIDE[get()]) localStorage.setItem(KEY, 'local'); } catch (_) {}
    return { text: on ? T(`보안 표시 켬: ${docName()} — 외부 서버로 보내지 않음(풀 곳이 kaggle·claude 이면 local 로 바꿈). 작업 폴더에도 .swsecret 파일을 두면 swdispatch 가 막습니다.`, `Secret on: ${docName()} — never sent to outside servers (kaggle/claude → local). Put a .swsecret file in the job folder so swdispatch refuses too.`) : T('보안 표시 끔: ', 'Secret off: ') + docName(), data: info() };
  }
  if (sub === 'job' || sub === '작업') {
    /* 지금 해석을 작업 폴더 묶음으로: <이름>.inp + job_<이름>.toml (+ 보안이면 .swsecret). 결과 보관함에 넣어 result save 로 폴더(연결 폴더·VS Code)나 내려받기로 감 */
    if (!window.SWFem || !SWFem.input || !window.SWOut) throw new Error(T('FEM 해석이 아직 없습니다 — 먼저 fem 으로 해석을 만드세요', 'No FEM analysis yet — build one with fem first'));
    let inp; try { inp = SWFem.input(); } catch (e) { throw new Error(T('해석 입력을 만들지 못했습니다: ', 'Cannot build the solver input: ') + e.message); }
    if (!inp || !inp.text) throw new Error(T('해석 입력이 비었습니다', 'The solver input is empty'));
    const name = String(o.pos[1] || String(inp.name || 'job').replace(/\.inp$/i, '')).replace(/[^\w\-가-힣]+/g, '_');
    const S = { module: 'MOD-013', exe: './swnl', cmd: '{exe} {input} {outdir}', note: 'swnl = 해석 모듈 창고 MOD-013 (cargo build --release). Kaggle 로 보낼 때는 리눅스용 swnl 실행 파일을 이 폴더에 두고 src = ["swnl"] 로 적습니다(빌드 없음)' };
    const sec = isSecret();
    const toml = [`# 스타 CAD 크래프트 해석 작업 묶음 — remote job (${new Date().toISOString().slice(0, 10)})`, `# 쓰는 법: swdispatch where job_${name}.toml → swdispatch solve job_${name}.toml (내 PC) / --where kaggle --yes / Claude 작업 상자: swdispatch run job_${name}.toml`, `# ${S.note}`,
      `module = "${S.module}"`, `exe = "${S.exe}"`, `src = []`, `build = ""`, `input = "${name}.inp"`, `cmd = "${S.cmd}"`, `out = "out_${name}"`, '',
      '[vary]', '# 조건을 바꿔 여러 케이스로: .inp 안 값 자리에 {{T}} 처럼 쓰고 아래에 T = [1.0, 2.0]', '',
      '[backend]', 'sessions = 1', '', '[kaggle]', 'machine = "cpu"', 'internet = false', '# personal = true  # 개인·비상업 용도일 때만: auto 가 Kaggle 을 고를 수 있게', '',
      '[security]', `level = "${sec ? 'secret' : 'normal'}"`, ''].join('\n');
    await SWOut.put(name + '.inp', inp.text, { kind: 'job', note: 'remote job' });
    await SWOut.put('job_' + name + '.toml', toml, { kind: 'job', note: 'remote job' });
    if (sec) await SWOut.put('.swsecret', 'secret — swdispatch never sends this folder outside\n', { kind: 'job' });
    const saved = SWOut.sink && SWOut.sink();
    return { text: T(`작업 묶음: ${name}.inp, job_${name}.toml${sec ? ', .swsecret(보안)' : ''} — ${saved ? '작업 폴더에 저장됨' : 'result save all 로 저장(또는 내려받기)'}\n다음: swdispatch solve job_${name}.toml  (풀 곳: ${get()})`, `Job: ${name}.inp, job_${name}.toml${sec ? ', .swsecret (secret)' : ''} — ${saved ? 'saved in the work folder' : 'save with result save all (or download)'}\nNext: swdispatch solve job_${name}.toml  (place: ${get()})`), data: Object.assign(info(), { job: { name, inp: name + '.inp', toml: 'job_' + name + '.toml', saved: !!saved } }) };
  }
  throw new Error('remote [where] | guide | set auto|browser|local|claude|kaggle [yes] | secret on|off | job [name]');
}, { read: true });
})();
