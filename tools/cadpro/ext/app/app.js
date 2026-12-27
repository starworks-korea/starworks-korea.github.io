/* 184번 (12/27 대표님 "홈페이지에서 프로그램을 구분해서 다시 만들어야"): 두 프로그램 공용 —
 *   스타캐드 크래프트 (CAD, tools/cadpro) · 스타CAE 크래프트 (CAE, tools/caecraft)
 * 소스와 3D 엔진은 하나. scripts/build_app.mjs 가 index.html 맨 위에 window.SW_APP 를 넣고, 상대 쪽 파일을 뺀다.
 * 이 파일이 하는 일
 *   1) 프로그램 이름을 상태줄·제목에 맞춤 (이름은 cad-shell/apps.json 한 곳)
 *   2) 지금 3D 문서를 상대 프로그램으로 넘기기: 한 파일(.Product_SW/.Part_SW)로 묶어 같은 출처 IndexedDB 에 두고
 *      상대 주소를 ?from=<cad|cae>&h=<열쇠> 로 엶 → 상대가 열리면 꺼내서 연다(서버로 안 보냄)
 *   3) 글 명령: app (정보) · cae send|open (CAD 에서) · cad send|open (CAE 에서)
 */
(function () {
  'use strict';
  const A = window.SW_APP = Object.assign({ id: 'dev', ko: '스타캐드 크래프트', en: 'Star CAD Craft', short: 'CAD', dirs: { cad: 'cadpro', cae: 'caecraft' }, names: {} }, window.SW_APP || {});
  const KO = () => { try { return (localStorage.getItem('swcad.lang') || 'ko').slice(0, 2) !== 'en'; } catch (e) { return true; } };
  const T = (ko, en) => KO() ? ko : en;
  const isCae = A.id === 'cae', other = isCae ? 'cad' : 'cae';
  const nameOf = id => { const n = (A.names || {})[id]; return n ? T(n.ko, n.en) : (id === 'cae' ? T('스타CAE 크래프트', 'Star CAE Craft') : T('스타캐드 크래프트', 'Star CAD Craft')); };

  /* 1) 이름 — 상태줄 오른쪽 #brand */
  const brand = () => { const b = document.getElementById('brand'); if (!b) return; b.textContent = A.en; b.title = A.en + ' (' + A.ko + ')'; if (A.color) b.style.color = A.color; };
  if (A.id !== 'dev') { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', brand); else brand(); }

  /* 2) 넘기기 */
  const DB = 'sw-handoff', ST = 'files';
  const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const db = await idb(); try { return await new Promise((ok, no) => { const t = db.transaction(ST, mode), s = t.objectStore(ST); let v; const q = f(s); if (q) q.onsuccess = () => { v = q.result; }; t.oncomplete = () => ok(v); t.onerror = () => no(t.error); }); } finally { db.close(); } };
  const put = (k, v) => tx('readwrite', s => s.put(v, k));
  const take = async k => { const v = await tx('readonly', s => s.get(k)); await tx('readwrite', s => s.delete(k)); return v; };
  const sweep = () => tx('readwrite', s => { const q = s.openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return; if (!c.value || Date.now() - (c.value.t || 0) > 864e5) c.delete(); c.continue(); }; return null; }).catch(() => {});   // 하루 넘은 것 지움
  const urlOf = id => { if (A.id === 'dev') { const u = new URL(location.href); u.search = ''; return u.href; } return new URL('../' + ((A.dirs || {})[id] || id) + '/index.html', location.href).href; };

  async function send(to) {
    if (!window.SWProj || !SWProj.bundle) throw new Error('SWProj.bundle');
    const files = await SWProj.bundle(); const key = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    await put(key, { from: A.id, to, t: Date.now(), files: files.map(f => ({ name: f.name, u8: f.u8 })) });
    const u = urlOf(to) + '?from=' + A.id + '&h=' + key; let w = null;
    try { w = window.open(u, '_blank'); } catch (e) { }
    const size = files.reduce((a, f) => a + f.u8.length, 0);
    const link = () => { if (!window.notice) return; notice(nameOf(to), T(`${files[0].name} (${(size / 1024).toFixed(0)} KB) 를 넘겼습니다.`, `Sent ${files[0].name} (${(size / 1024).toFixed(0)} KB).`) + (w ? '' : T(' 새 창이 막혔습니다 — 이 주소를 여세요: ', ' The new window was blocked — open: ') + u)); };
    link();
    return { text: T(`${nameOf(to)} 로 넘김: ${files.map(f => f.name).join(', ')} (${(size / 1024).toFixed(0)} KB)\n주소: ${u}${w ? '' : '\n(새 창이 막혀 직접 여셔야 합니다)'}`, `Sent to ${nameOf(to)}: ${files.map(f => f.name).join(', ')} (${(size / 1024).toFixed(0)} KB)\nURL: ${u}${w ? '' : '\n(the new window was blocked — open it yourself)'}`), url: u, opened: !!w };
  }

  async function receive() {
    const q = new URLSearchParams(location.search), key = q.get('h'), from = q.get('from'); if (!key || !from) return;
    for (let i = 0; i < 600 && !(window.SWWEB && SWWEB.ready && window.SW && SW.state && SW.state() && SW.state().docs && SW.openList); i++) await new Promise(z => setTimeout(z, 100));
    await new Promise(z => setTimeout(z, 600));
    let v = null; try { v = await take(key); } catch (e) { }
    try { const u = new URL(location.href); u.searchParams.delete('h'); u.searchParams.delete('from'); history.replaceState(null, '', u.href); } catch (e) { }
    if (!v || !v.files || !v.files.length) { if (window.notice) notice(A.en, T('넘겨받을 형상을 찾지 못했습니다(이미 열었거나 하루가 지남). 상대 프로그램에서 다시 보내 주세요.', 'Nothing to receive (already opened or older than a day). Send it again.')); return; }
    window.SW_RECEIVED = { from: v.from, names: v.files.map(f => f.name), t: v.t };
    await SW.openList(v.files.map(f => ({ name: f.name, u8: f.u8 })));
    if (window.say) say(T(`${nameOf(v.from)} 에서 받음: `, `Received from ${nameOf(v.from)}: `) + v.files.map(f => f.name).join(', '));
    sweep();
  }

  /* 3) 글 명령 */
  const info = () => ({ app: A.id, name: T(A.ko, A.en), version: (document.getElementById('ver') || {}).textContent || A.ver || '', other: { app: other, name: nameOf(other), url: urlOf(other) }, received: window.SW_RECEIVED || null });
  function defs() {
    if (!window.SW || !SW.defCommand) return false;
    SW.defCommand('app', '프로그램', '', ['지금 프로그램(CAD·CAE)·판 번호·상대 프로그램 주소', 'Which program this is (CAD or CAE), version and the other program\'s URL'], () => ({ text: JSON.stringify(info(), null, 2) }), { read: true });
    const k = other, ko = other === 'cae' ? 'CAE로' : 'CAD로';
    SW.defCommand(k, ko, 'send | open', [`${nameOf(other)} 로 지금 3D 문서를 넘겨 열기(send) 또는 빈 창 열기(open)`, `Open ${nameOf(other)} with the current 3D document (send) or empty (open)`], async o => {
      const sub = String(o.pos[0] || 'send').toLowerCase();
      if (sub === 'open' || sub === '열기') { const u = urlOf(other); let w = null; try { w = window.open(u, '_blank'); } catch (e) { } return { text: (w ? T('열었습니다: ', 'Opened: ') : T('이 주소를 여세요: ', 'Open: ')) + u }; }
      if (sub === 'send' || sub === '보내기' || sub === '넘기기') return send(other);
      if (sub === 'url' || sub === '주소') return { text: urlOf(other) };
      throw new Error(`${k}: send | open | url`);
    });
    return true;
  }
  if (!defs()) addEventListener('load', defs);
  if (document.readyState === 'complete') receive(); else addEventListener('load', receive);
  window.SWAppLink = { info, send, urlOf, receive, nameOf };
})();
