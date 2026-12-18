/* 스타 CAD 크래프트 설치판·자동 업데이트(페이지 쪽) — 홈페이지판 index.html 첫 줄에서 읽음. 아티팩트에는 넣지 않음.
 * - sw.js 등록(여러 스레드용 격리 머리글 + 캐시 + 자동 업데이트). 예전 coi-serviceworker.js 등록은 같은 범위라 자동으로 바뀜
 * - 새 판이 나오면 "새 판 받음 · 다시 열기" 안내, 새 판으로 열리면 "갱신됨" 안내
 * - 설치한 앱(바탕화면 아이콘)으로 열면 오프라인용 기본 파일을 미리 받아 둠
 * - 설치한 앱에 .Part_SW 등 파일을 끌어 놓거나 더블 클릭하면 바로 엶(launchQueue)
 */
(function () {
  'use strict';
  if (window.SWApp) return;
  const n = navigator, ss = window.sessionStorage, ls = window.localStorage;
  const KO = () => { try { return (ls.getItem('swcad.lang') || document.documentElement.lang || 'ko').slice(0, 2) !== 'en'; } catch (e) { return true; } };
  const T = (ko, en) => KO() ? ko : en;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || n.standalone === true;
  const pageVer = () => { const e = document.getElementById('ver'); return e ? e.textContent.trim() : ''; };
  const isApp = !/install\.html$/.test(location.pathname);
  const SWApp = window.SWApp = { ready: null, standalone, check: () => post({ type: 'check' }), fill: () => post({ type: 'fill' }), info: () => post({ type: 'info' }) };

  /* ---------- 서비스 워커 ---------- */
  if (!('serviceWorker' in n) || !window.isSecureContext) { SWApp.ready = Promise.resolve(null); return; }
  const reloadedBySelf = ss.getItem('swReloadedBySelf'); ss.removeItem('swReloadedBySelf');
  const controlled = !!n.serviceWorker.controller;
  // 격리(여러 스레드)가 안 되면 한 번만 require-corp 로 바꿔 다시 읽음(사파리 등 credentialless 미지원)
  if (isApp && window === window.top && controlled && window.crossOriginIsolated === false && reloadedBySelf !== 'coepdegrade' && !ss.getItem('swCoepTried')) {
    ss.setItem('swCoepTried', '1');
    n.serviceWorker.controller.postMessage({ type: 'coep', value: 'require-corp' });
    ss.setItem('swReloadedBySelf', 'coepdegrade');
    location.reload();
    return;
  }
  function post(m) { return SWApp.ready.then(r => { const w = n.serviceWorker.controller || (r && r.active); if (w) w.postMessage(m); }); }
  SWApp.ready = n.serviceWorker.register(new URL('sw.js', document.currentScript ? document.currentScript.src : location.href).href, { scope: './', updateViaCache: 'none' })
    .then(reg => {
      // 처음 방문: 워커가 이 페이지를 맡으면 한 번 다시 읽어 격리 머리글을 받음(작업 중일 때는 다시 읽지 않음)
      if (isApp && window === window.top && !controlled && !reloadedBySelf) {
        n.serviceWorker.addEventListener('controllerchange', () => {
          if (window.crossOriginIsolated) return;
          ss.setItem('swReloadedBySelf', 'first'); location.reload();
        }, { once: true });
      }
      return n.serviceWorker.ready;
    }).catch(e => { console.warn('[swapp] 서비스 워커 등록 실패', e); return null; });

  /* ---------- 안내 띠 ---------- */
  let box = null;
  function toast(html, buttons, ms) {
    if (!document.body) { addEventListener('DOMContentLoaded', () => toast(html, buttons, ms), { once: true }); return; }
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'swapp-toast'; box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;right:16px;bottom:44px;z-index:2147483000;max-width:420px;background:#1E3252;color:#fff;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);padding:12px 14px;font:14px/1.45 "Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:8px;align-items:center';
    const t = document.createElement('div'); t.style.cssText = 'flex:1 1 100%'; t.innerHTML = html; box.appendChild(t);
    (buttons || []).concat([{ label: '✕', title: T('닫기', 'Close'), fn: () => {} }]).forEach(b => {
      const el = document.createElement('button'); el.type = 'button'; el.textContent = b.label; if (b.title) el.title = b.title;
      el.style.cssText = b.main ? 'border:0;border-radius:6px;background:#FACC15;color:#1E3252;font-weight:700;padding:6px 12px;cursor:pointer' : 'border:1px solid #9fb0cc;border-radius:6px;background:transparent;color:#fff;padding:5px 10px;cursor:pointer';
      if (b.label === '✕') el.style.marginLeft = 'auto';
      el.onclick = () => { box && box.remove(); box = null; b.fn(); };
      box.appendChild(el);
    });
    document.body.appendChild(box);
    if (ms) setTimeout(() => { if (box && box.contains(t)) { box.remove(); box = null; } }, ms);
  }
  SWApp.toast = toast;

  /* 새 판으로 열렸으면 한 번 알림 */
  function announce() {
    const v = pageVer(); if (!v) return;
    let last = ''; try { last = ls.getItem('swcad.lastver') || ''; ls.setItem('swcad.lastver', v); } catch (e) {}
    if (last && last !== v) toast(T('✅ <b>새 판 ' + v + '</b> 로 갱신되었습니다. (이전 ' + last + ')', '✅ Updated to <b>' + v + '</b> (was ' + last + ').'), null, 7000);
  }

  /* 워커가 보내는 소식 */
  let readyShown = '';
  n.serviceWorker.addEventListener('message', ev => {
    const d = ev.data || {};
    if (d.type === 'sw-ready' && isApp && d.ver && d.ver !== pageVer() && readyShown !== d.ver) {
      readyShown = d.ver;
      toast(T('🔄 <b>새 판 ' + d.ver + '</b> 를 받아 두었습니다.<br>지금 바꾸려면 [다시 열기] — 저장하지 않은 작업은 먼저 저장하세요. 다음에 켤 때는 자동으로 새 판입니다.',
              '🔄 New version <b>' + d.ver + '</b> downloaded.<br>Press [Reload] to switch now — save your work first. It will also open automatically next time.'),
        [{ label: T('다시 열기', 'Reload'), main: true, fn: () => location.reload() }, { label: T('나중에', 'Later'), fn: () => {} }]);
    }
    window.dispatchEvent(new CustomEvent('swapp', { detail: d }));
  });

  /* 주기 확인: 켜고 20초 뒤, 30분마다, 창을 다시 볼 때(10분 간격 이상) */
  let lastCheck = 0;
  const check = () => { lastCheck = Date.now(); SWApp.check(); };
  if (isApp) {
    const start = () => {
      announce();
      setTimeout(check, 20000);
      setInterval(check, 30 * 60000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastCheck > 10 * 60000) check(); });
      // 설치한 앱으로 열었으면 오프라인용 기본 파일을 판마다 한 번 미리 받음
      if (standalone()) {
        let f = ''; try { f = ls.getItem('swcad.filled') || ''; } catch (e) {}
        const v = pageVer();
        if (f !== v) setTimeout(() => { SWApp.fill(); try { ls.setItem('swcad.filled', v); } catch (e) {} }, 30000);
      }
    };
    if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true });
  }

  /* 설치한 앱에 파일을 열어 달라고 할 때(바탕화면에서 .Part_SW 더블 클릭 등) */
  async function openFiles(files) {
      if (!files || !files.length) return;
      const wait = () => new Promise(res => { const t0 = Date.now(); (function poll() { const S = window.SW; if (S && S.send && S.b64 && S.state && S.state() && Object.keys(S.state()).length) return res(S); if (Date.now() - t0 > 60000) return res(window.SW || null); setTimeout(poll, 300); })(); });
      const S = await wait(); if (!S) return;
      if (S.openList && S.sniff) {   // V233.3: bridge.js 한 길로(파일 머리 판별, Product·3D 스캔 비교 파일은 어셈블리 길)
        const items = [];
        for (const h of files) { try { const f = await h.getFile(); const u8 = new Uint8Array(await f.arrayBuffer()); if (S.fileHandles && S.fileHandles.set && h.kind === 'file') S.fileHandles.set(f.name.toLowerCase(), h); items.push({ name: await S.sniff(f.name, u8), u8, handle: h.kind === 'file' ? h : undefined }); } catch (e) { console.warn('[swapp] 파일 읽기 실패', e); } }
        if (items.length && SWApp.toast) toast(T('📂 여는 중: ', '📂 Opening: ') + items.map(f => f.name).join(', ').replace(/[<>&]/g, ''), null, 4000);
        try { await S.openList(items); } catch (e) { console.warn('[swapp] 파일 열기 실패', e); }
        return;
      }
      for (const h of files) {
        try {
          const f = await h.getFile(); const u8 = new Uint8Array(await f.arrayBuffer());
          if (S.fileHandles && S.fileHandles.set) S.fileHandles.set(f.name.toLowerCase(), h);   // Ctrl+S 하면 같은 파일에 덮어씀
          const drw = /\.(drawing_sw|dxf|dwg)$/i.test(f.name);   // 2D(도면·DXF·DWG)는 드래프팅 새 Drawing 탭, 나머지는 3D 열기
          if (S.open2D && /\.(dxf|dwg|svg|ai|pdf)$/i.test(f.name)) await S.open2D(f.name, u8);   // bridge.js V218: AI·PDF 는 선만 꺼내 SVG 로
          else S.send(drw ? { t: 'draft', c: 'open', name: f.name, into: false, b64: S.b64(u8) } : { t: 'file', op: 'open', name: f.name, b64: S.b64(S.catiaFix ? S.catiaFix(f.name, u8) : u8) });
          if (SWApp.toast) toast(T('📂 여는 중: ', '📂 Opening: ') + f.name.replace(/[<>&]/g, ''), null, 4000);
          await new Promise(r => setTimeout(r, 400));
        } catch (e) { console.warn('[swapp] 파일 열기 실패', e); }
      }
  }
  SWApp.openFiles = openFiles;   // FileSystemFileHandle 목록(또는 getFile() 이 있는 것)
  if (isApp && 'launchQueue' in window) window.launchQueue.setConsumer(params => openFiles(params && params.files));
})();
