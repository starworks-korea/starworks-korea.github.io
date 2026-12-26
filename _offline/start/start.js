(async () => {
  const T = {
    ko: { title: '스타웍스 프로그램', lead: '인터넷 없이 이 컴퓨터 안에서만 작동합니다. 연 파일은 밖으로 나가지 않습니다.', lang: 'English', ver: '설치판', lic: '라이선스와 소스', quit: '프로그램 끝내기', bye: '프로그램을 끝냈습니다. 이 창을 닫으세요. 다시 쓰려면 바탕화면이나 응용 프로그램의 「스타웍스 프로그램」을 누르세요.', auto: { latest: '자동 업데이트: 최신 판입니다.', downloading: (v) => `자동 업데이트: 새 판 ${v} 을 받고 있습니다. 그대로 쓰셔도 됩니다.`, ready: (v) => `새 판 ${v} 준비가 끝났습니다. 작업을 저장한 뒤 프로그램 아이콘을 다시 누르면 새 판으로 열립니다.`, failed: '자동 업데이트: 이번에는 받지 못했습니다. 다음에 열 때 다시 받습니다.', apt: '업데이트: 터미널에서 sudo apt update && sudo apt upgrade' }, sure: '열어 둔 프로그램 창에서 저장하지 않은 작업이 없는지 확인하세요. 한 번 더 누르면 끝냅니다.' },
    en: { title: 'STAR Works programs', lead: 'Everything runs on this computer without internet. Files you open never leave it.', lang: '한국어', ver: 'Offline edition', lic: 'Licenses and source', quit: 'Quit', bye: 'The programs have been closed. You can close this window.', auto: { latest: 'Automatic updates: you have the latest edition.', downloading: (v) => `Automatic updates: downloading ${v}. You can keep working.`, ready: (v) => `Edition ${v} is ready. Save your work, then open the program icon again to switch to it.`, failed: 'Automatic updates: the download did not finish. It will be tried again next time.', apt: 'To update: sudo apt update && sudo apt upgrade' }, sure: 'Check that your other program windows are saved, then press again to quit.' },
  };
  const $ = (id) => document.getElementById(id);
  let lang = localStorage.getItem('starworks.offline.lang') || (navigator.language.startsWith('ko') ? 'ko' : 'en');
  const { version, components, programs = [] } = await (await fetch('apps.json')).json();
  const has = async (u) => (await fetch(u, { method: 'HEAD' }).catch(() => ({ ok: false }))).ok;
  // 프로그램별 설치판은 www/__installed/<key> 로, 전체 묶음(__installed/all)은 설치할 때 뺀 프로그램의 파일이 없는 것으로 가립니다
  const all = await has('/__installed/all');
  const marked = new Map(programs.map((p) => [p.url, p.key]));
  const apps = (await Promise.all(components.flatMap((c) => c.apps).map(async (a) => {
    const key = marked.get(a.url);
    if (all || !key) return await has(a.url) ? a : null;   // 전체 묶음: 예전처럼 파일이 있는지만
    return await has('/__installed/' + key) ? a : null;
  }))).filter(Boolean);

  function draw() {
    const t = T[lang];
    document.documentElement.lang = lang;
    document.title = t.title;
    for (const k of ['title', 'lead', 'lang', 'lic', 'quit']) $(k).textContent = t[k];
    $('ver').textContent = `${t.ver} ${version}`;
    $('apps').replaceChildren(...apps.map((a) => {
      const li = document.createElement('li'), link = document.createElement('a'), img = new Image(), box = document.createElement('span');
      const name = document.createElement('b'), note = document.createElement('small');
      link.href = lang === 'en' ? a.url.replace('lang=ko', 'lang=en') : a.url;
      link.target = '_blank'; link.rel = 'noopener';
      img.src = '/' + a.icon; img.alt = '';
      name.textContent = lang === 'en' ? a.en : a.name;
      note.textContent = lang === 'en' ? a.noteEn : a.note;
      box.append(name, note); link.append(img, box); li.append(link);
      return li;
    }));
  }
  $('lang').onclick = () => { lang = lang === 'ko' ? 'en' : 'ko'; localStorage.setItem('starworks.offline.lang', lang); draw(); };
  let armed = false;
  $('quit').onclick = async () => {
    if (!armed) { armed = true; $('lead').textContent = T[lang].sure; return; }
    await fetch('/__sw/quit', { method: 'POST', headers: { 'X-StarWorks': '1' } }).catch(() => {});
    $('apps').replaceChildren(); $('quit').remove(); $('lead').textContent = T[lang].bye;
  };
  draw();
  // 자동 업데이트 상태. 실행기가 뒤에서 받아 두고, 다음에 아이콘을 누를 때 바뀝니다. apt 로 깐 것은 apt 가 맡음
  const line = document.createElement('p');
  line.id = 'upd'; line.setAttribute('role', 'status');
  let now = { auto: false };
  const show = () => {
    const words = T[lang].auto[now.auto ? now.state : 'apt'] || '';
    line.textContent = typeof words === 'function' ? words(now.version) : words;
    line.className = now.state === 'ready' ? 'upd' : 'lead'; line.hidden = !line.textContent;
  };
  const ask = async () => {
    try { now = await (await fetch('/__sw/update')).json(); } catch { return; }
    show();
    if (now.auto && now.state !== 'ready') setTimeout(ask, 5000);
  };
  $('lead').after(line);
  $('lang').addEventListener('click', show);
  await ask();
})();
