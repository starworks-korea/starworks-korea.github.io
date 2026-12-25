/* 스타웍스크래프트 CAD 서비스 워커 (홈페이지판 전용 — 아티팩트에 넣지 말 것)
 * 1) 설치(PWA): 바탕화면·시작 메뉴 아이콘으로 열고, 인터넷이 없어도 한 번 쓴 기능은 캐시로 열림
 * 2) 자동 업데이트: swver.json(파일별 내용 해시)을 보고 바뀐 파일만 새로 받음. 켤 때마다 새 판 확인, 쓰는 중에도 주기 확인
 * 3) 여러 스레드: 모든 응답에 COOP/COEP 를 붙여 crossOriginIsolated (coi-serviceworker v0.1.7, MIT, Guido Zuidhof 방식을 합침)
 * 새 판을 올릴 때: node _tools/make_swver.mjs 로 swver.json 을 다시 만들 것.
 */
'use strict';
const SWV = 'sw-2026-12-25a';               // 이 파일의 판(바꾸면 브라우저가 새 워커로 바꿈)
const FILES = 'swcad-files';                 // 같은 출처 파일(경로 → 응답, 머리글 x-sw-h = 내용 해시)
const META = 'swcad-meta';                   // 목록·설정
const XO = 'swcad-xo';                       // 다른 출처(three.js·글꼴) — 오프라인용
const BASE = new URL('./', self.location).href;   // .../tools/cadpro/
let CUR = null;          // 지금 쓰는 swver.json
let TRUST = true;        // 목록과 실제 파일이 맞는지(첫 화면 해시로 판단)
let COEP = null;         // 'credentialless' | 'require-corp'
let CACHEFAIL = 0;      // 캐시에 못 적은 횟수(저장 공간 부족 등) — info 로 알림
let BUSY = null;         // 진행 중인 업데이트(Promise)

self.addEventListener('install', e => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('swcad-') && ![FILES, META, XO].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

/* ---------- 작은 도구 ---------- */
const meta = async (k, v) => {
  const c = await caches.open(META), u = BASE + '__meta/' + k;
  if (v === undefined) { const r = await c.match(u); return r ? r.json() : null; }
  try { await c.put(u, new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })); } catch (e) { CACHEFAIL++; }   // 못 적어도 멈추지 않음
};
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha16 = async buf => hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 16);
const keyOf = url => {                               // 범위 안 경로(쿼리 뺌). 범위 밖이면 null
  if (!url.startsWith(BASE)) return null;
  let k = url.slice(BASE.length).split('#')[0].split('?')[0];
  if (k === '' || k.endsWith('/')) k += 'index.html';
  try { k = decodeURIComponent(k); } catch (e) {}
  return k;
};
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function getCoep() {
  if (!COEP) COEP = (await meta('coep').catch(() => null)) || 'credentialless';
  return COEP;
}
/* 모든 응답에 격리 머리글을 붙임(여러 스레드 WASM 용) */
async function iso(resp) {
  if (!resp || resp.status === 0 || resp.type === 'opaqueredirect') return resp;
  const coep = await getCoep();
  const h = new Headers(resp.headers);
  h.set('Cross-Origin-Embedder-Policy', coep);
  if (coep !== 'credentialless') h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.delete('x-sw-h'); h.delete('x-sw-t'); h.delete('x-sw-len');
  return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
}
async function store(key, resp, hash) {
  const h = new Headers(resp.headers); h.set('x-sw-h', hash || '?'); h.set('x-sw-t', String(Date.now()));
  const body = await resp.arrayBuffer();
  h.set('x-sw-len', String(body.byteLength));
  const r = new Response(body, { status: resp.status, statusText: resp.statusText, headers: h });
  // 캐시에 못 적어도(저장 공간 꽉 참·사파리 개인 정보 보호 창 등) 받은 파일은 그대로 화면에 돌려줌.
  // 전에는 여기서 오류가 나면 처음 받는 파일(예: 메쉬 작업대 아이콘)이 모두 깨진 그림으로 나왔음 (12/25 V233.92)
  try { await (await caches.open(FILES)).put(BASE + key, r.clone()); } catch (e) { CACHEFAIL++; }
  return r;
}

/* ---------- 판 목록 ---------- */
async function loadManifest(fresh, ms) {
  if (fresh) {
    try {
      const r = await withTimeout(fetch(BASE + 'swver.json?t=' + Date.now(), { cache: 'no-store' }), ms || 4000);
      if (r.ok) { const m = await r.json(); if (m && m.files) { await meta('manifest', m); return m; } }
    } catch (e) { /* 오프라인·느림 → 저장된 목록 */ }
  }
  return (await meta('manifest')) || null;
}
async function ensureCur() {
  if (!CUR) { CUR = await meta('manifest'); const t = await meta('trust'); TRUST = !t || t.ok !== false || !CUR || t.ver !== CUR.ver + CUR.made; }
  return CUR;
}

/* ---------- 파일 한 개 가져오기 ---------- */
async function getFile(key, req, nav) {
  const cache = await caches.open(FILES);
  const M = await ensureCur();
  const want = M && M.files[key];
  const hit = await cache.match(BASE + key);
  if (want && TRUST) {
    if (hit && hit.headers.get('x-sw-h') === want) return hit;            // 같은 판 → 바로
    try {
      const r = await fetch(BASE + key + '?swv=' + want, { cache: 'no-store', credentials: 'same-origin' });
      if (r.ok) {
        const s = await store(key, r, want);
        if (nav) {                                                         // 첫 화면은 목록과 실제가 맞는지 확인
          const got = await sha16(await s.clone().arrayBuffer());
          if (got !== want) { TRUST = false; await meta('trust', { ok: false, ver: M.ver + M.made }); }
        }
        return s;
      }
      if (hit) return hit;
      return r;
    } catch (e) { if (hit) return hit; throw e; }
  }
  // 목록에 없거나(새 파일·쿼리 있는 페이지) 목록을 못 믿을 때: 서버 먼저, 안 되면 캐시
  try {
    const r = await fetch(nav ? BASE + key + '?t=' + Date.now() : new Request(req, { cache: 'no-cache' }), nav ? { cache: 'no-store' } : undefined);
    if (r.ok && r.type === 'basic') return await store(key, r, '?');
    if (!r.ok && hit) return hit;
    return r;
  } catch (e) { if (hit) return hit; throw e; }
}

/* ---------- 업데이트: 새 목록을 받아 이미 받아 둔 파일 중 바뀐 것을 새로 받음 ---------- */
const CORE = k => /^[^/]+\.(js|json|html|wasm)$/.test(k) && !/^(cadview|probe|cadpro_brep_bg\.wasm)/.test(k) || /^icons\//.test(k);
async function update(opts) {
  if (BUSY) return BUSY;
  BUSY = (async () => {
    const old = await ensureCur();
    const M = await loadManifest(true, 8000);
    if (!M) return { ok: false, offline: true };
    const cache = await caches.open(FILES);
    const changed = !old || old.ver !== M.ver || old.made !== M.made;
    const keys = (await cache.keys()).map(r => keyOf(r.url)).filter(Boolean);
    const todo = new Set();
    for (const k of keys) {
      const want = M.files[k];
      if (!want) { await cache.delete(BASE + k); continue; }      // 새 판에서 빠진 파일
      const r = await cache.match(BASE + k);
      if (!r || r.headers.get('x-sw-h') !== want) todo.add(k);
    }
    if (opts && opts.fill) for (const k of Object.keys(M.files)) if (CORE(k)) {
      const r = await cache.match(BASE + k);
      if (!r || r.headers.get('x-sw-h') !== M.files[k]) todo.add(k);
    }
    const list = [...todo]; let done = 0, fail = 0, bytes = 0;
    const tell = (type, extra) => self.clients.matchAll({ includeUncontrolled: true }).then(cs => cs.forEach(c => c.postMessage(Object.assign({ type, ver: M.ver, done, total: list.length, fail, bytes }, extra || {}))));
    let i = 0;
    const worker = async () => {
      while (i < list.length) {
        const k = list[i++];
        try {
          const r = await fetch(BASE + k + '?swv=' + M.files[k], { cache: 'no-store' });
          if (r.ok) { const s = await store(k, r, M.files[k]); bytes += Number(s.headers.get('x-sw-len')) || 0; } else fail++;
        } catch (e) { fail++; }
        done++;
        if (opts && opts.fill && (done % 5 === 0 || done === list.length)) tell('sw-fill');
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    // 서버의 첫 화면을 직접 받아 목록과 맞는지 확인(새 판을 올리며 swver.json 갱신을 잊은 경우도 알아챔)
    let trust = true, realVer = M.ver, idxChanged = false;
    try {
      const r = await fetch(BASE + 'index.html?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) {
        const buf = await r.clone().arrayBuffer(), h = await sha16(buf);
        if (h !== M.files['index.html']) {
          trust = false;
          const mm = new TextDecoder().decode(buf).match(/id="ver"[^>]*>\s*([^<\s]+)\s*</); if (mm) realVer = mm[1];
          const cur = await cache.match(BASE + 'index.html');
          const curH = cur ? await sha16(await cur.clone().arrayBuffer()) : '';
          if (curH !== h) { await store('index.html', r, '?'); idxChanged = true; }
        }
      }
    } catch (e) { /* 오프라인 */ }
    CUR = M; TRUST = trust; await meta('trust', { ok: trust, ver: M.ver + M.made });
    const res = { ok: fail === 0, changed: changed || idxChanged, ver: realVer, trust, oldVer: old && old.ver, files: list.length, fail };
    if ((changed && old) || idxChanged) tell('sw-ready', res);
    if (opts && opts.fill) tell('sw-filled', res);
    return res;
  })();
  try { return await BUSY; } finally { BUSY = null; }
}

/* ---------- 요청 처리 ---------- */
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const url = req.url;
  const key = keyOf(url);
  if (key && key.startsWith('__meta/')) return;
  if (key === 'swver.json' || key === 'sw.js' || key === 'coi-serviceworker.js') return;   // 늘 서버
  if (key) {
    const nav = req.mode === 'navigate';
    event.respondWith((async () => {
      try {
        if (nav) {                                       // 켤 때: 새 목록을 짧게 기다려 확인(오프라인이면 바로 넘어감)
          const old = await ensureCur();
          const M = await loadManifest(true, 2500);
          if (M && (!old || old.ver !== M.ver || old.made !== M.made)) {
            CUR = M; TRUST = true;
            const t = await meta('trust'); if (t && t.ver === M.ver + M.made && t.ok === false) TRUST = false;
          }
        }
        return await iso(await getFile(key, req, nav));
      } catch (e) {
        if (nav) return iso(new Response('<!doctype html><meta charset=utf-8><title>오프라인</title><body style="font:16px sans-serif;padding:40px">인터넷 연결이 없고, 이 화면은 아직 이 컴퓨터에 받아 두지 않았습니다.<br>인터넷에 연결한 뒤 다시 열어 주세요.<br><br>You are offline and this page has not been saved on this computer yet.', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }));
        try { return await iso(await fetch(req)); } catch (e2) { return Response.error(); }   // 캐시 쪽이 탈 나도 서버에서 바로 받아 돌려줌
      }
    })());
    return;
  }
  // 다른 출처(three.js·글꼴 등): 서버 먼저, 안 되면 캐시. credentialless 면 no-cors 는 쿠키 없이
  event.respondWith((async () => {
    const coep = await getCoep();
    const r2 = (coep === 'credentialless' && req.mode === 'no-cors') ? new Request(req, { credentials: 'omit' }) : req;
    const cacheable = /^https:\/\/(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)\//.test(url);
    try {
      const r = await fetch(r2);
      if (cacheable && r.ok && r.type === 'cors') (await caches.open(XO)).put(url, r.clone()).catch(() => {});
      return iso(r);
    } catch (e) {
      const hit = cacheable && await (await caches.open(XO)).match(url);
      if (hit) return iso(hit);
      throw e;
    }
  })());
});

self.addEventListener('message', event => {
  const d = event.data || {}, src = event.source;
  const reply = m => { try { src && src.postMessage(m); } catch (e) {} };
  if (d.type === 'coepCredentialless' || d.type === 'coep') {            // 사파리 등 credentialless 가 안 되면 require-corp 로
    const v = d.type === 'coep' ? d.value : (d.value ? 'credentialless' : 'require-corp');
    COEP = v; event.waitUntil(meta('coep', v));
  } else if (d.type === 'check') {
    event.waitUntil(update().then(r => reply(Object.assign({ type: 'sw-checked' }, r))).catch(() => {}));
  } else if (d.type === 'fill') {
    event.waitUntil(update({ fill: true }).catch(() => {}));
  } else if (d.type === 'info') {
    event.waitUntil((async () => {
      let M = await ensureCur(); if (!M) { M = await loadManifest(true, 4000); CUR = M; }
      const c = await caches.open(FILES); const n = (await c.keys()).length;
      reply({ type: 'sw-info', sw: SWV, ver: M && M.ver, trust: TRUST, cached: n, total: M ? Object.keys(M.files).length : 0, coep: await getCoep(), cacheFail: CACHEFAIL });
    })());
  } else if (d.type === 'deregister') {
    event.waitUntil(self.registration.unregister());
  }
});
