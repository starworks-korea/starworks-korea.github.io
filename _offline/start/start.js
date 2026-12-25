(async () => {
  const T = {
    ko: { title: '스타웍스 프로그램', lead: '인터넷 없이 이 컴퓨터 안에서만 작동합니다. 연 파일은 밖으로 나가지 않습니다.', lang: 'English', ver: '설치판', lic: '라이선스와 소스', quit: '프로그램 끝내기', bye: '프로그램을 끝냈습니다. 이 창을 닫으세요. 다시 쓰려면 바탕화면이나 응용 프로그램의 「스타웍스 프로그램」을 누르세요.', sure: '열어 둔 프로그램 창에서 저장하지 않은 작업이 없는지 확인하세요. 한 번 더 누르면 끝냅니다.' },
    en: { title: 'STAR Works programs', lead: 'Everything runs on this computer without internet. Files you open never leave it.', lang: '한국어', ver: 'Offline edition', lic: 'Licenses and source', quit: 'Quit', bye: 'The programs have been closed. You can close this window.', sure: 'Check that your other program windows are saved, then press again to quit.' },
  };
  const $ = (id) => document.getElementById(id);
  let lang = localStorage.getItem('starworks.offline.lang') || (navigator.language.startsWith('ko') ? 'ko' : 'en');
  const { version, components } = await (await fetch('apps.json')).json();
  // 설치할 때 뺀 프로그램은 파일이 없으므로 목록에서도 뺍니다
  const apps = (await Promise.all(components.flatMap((c) => c.apps).map(async (a) =>
    (await fetch(a.url, { method: 'HEAD' })).ok ? a : null))).filter(Boolean);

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
})();
