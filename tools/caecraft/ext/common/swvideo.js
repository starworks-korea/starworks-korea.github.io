/* SWVideo — 해석 결과(구조·유동 공용) 영상 저장: MP4(H.264) 와 GIF.
   화면을 프레임마다 그려 받아(실시간 녹화 아님 → 느린 PC 에서도 끊김 없음) 파일 하나로 만든다.
   MP4 = 브라우저 VideoEncoder(H.264) 덩이를 Rust wasm(swvideo.wasm)이 .mp4 로 묶음. GIF = wasm 이 팔레트·LZW 까지.
   쓰는 법:
     await SWVideo.record({ format: 'mp4'|'gif', name: 'result', fps: 20, count: N, w, h,
                            frame: async (i, ctx, W, H) => 초(없으면 1/fps) })   // ctx 에 i 번째 장면을 그린다
     → { bytes, name, mime } 를 돌려주고 save:true(기본)면 SW.download 로 저장
   파이썬·서버 없음. 휴대폰·태블릿 크롬에서도 됨(H.264 인코더 없으면 GIF 로 바꿔 알림). */
(function () {
  'use strict';
  const BASE = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^/]*$/, '') : 'ext/common/';
  let WP = null;
  const wasm = () => WP || (WP = fetch(BASE + 'swvideo.wasm').then(r => { if (!r.ok) throw new Error('swvideo.wasm ' + r.status); return r.arrayBuffer(); }).then(b => WebAssembly.instantiate(b, {})).then(r => r.instance.exports));
  const put = (X, u8) => { const p = X.sv_alloc(u8.length); new Uint8Array(X.memory.buffer, p, u8.length).set(u8); return p; };
  const take = (X, n) => { const o = new Uint8Array(X.memory.buffer, X.sv_out_ptr(), n).slice(); X.sv_out_free(); return o; };
  const even = v => Math.max(2, Math.floor(v / 2) * 2);
  const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42002a', 'avc1.42001f'];
  async function h264(w, h, fps) {
    if (typeof VideoEncoder === 'undefined') return null;
    for (const codec of CODECS) { const c = { codec, width: w, height: h, framerate: fps, bitrate: Math.round(Math.min(12e6, Math.max(1.5e6, w * h * fps * 0.2))), avc: { format: 'avc' } };
      try { const s = await VideoEncoder.isConfigSupported(c); if (s && s.supported) return c; } catch (e) { } }
    return null;
  }
  async function record(o) {
    const fmt = (o.format || 'mp4').toLowerCase(), fps = Math.max(1, Math.min(60, o.fps || 20)), n = Math.max(1, o.count | 0);
    let w = even(o.w || 960), h = even(o.h || 540);
    const maxW = fmt === 'gif' ? (o.maxW || 800) : (o.maxW || 1920); if (w > maxW) { h = even(h * maxW / w); w = even(maxW); }
    const cnv = document.createElement('canvas'); cnv.width = w; cnv.height = h; const ctx = cnv.getContext('2d', { willReadFrequently: fmt === 'gif' });
    const X = await wasm(); const prog = o.progress || (() => { });
    let out, mime, ext;
    if (fmt === 'gif') {
      X.gif_new(w, h); let acc = 0;
      for (let i = 0; i < n; i++) { ctx.clearRect(0, 0, w, h); const sec = (await o.frame(i, ctx, w, h)) || 1 / fps;
        acc += sec * 100; const cs = Math.max(2, Math.round(acc)); acc -= cs;
        const px = ctx.getImageData(0, 0, w, h).data; const p = put(X, px); X.gif_add(p, px.length, cs); X.sv_free(p, px.length); prog(i + 1, n); }
      out = take(X, X.gif_finish()); mime = 'image/gif'; ext = '.gif';
    } else {
      const cfg = await h264(w, h, fps);
      if (!cfg) { if (o.fallbackGif !== false) { if (o.tell) o.tell('이 브라우저에는 H.264(MP4) 인코더가 없어 GIF 로 저장합니다'); return record({ ...o, format: 'gif' }); } throw new Error('H.264 인코더 없음'); }
      const TS = 90000, chunks = []; let avcc = null, err = null;
      const enc = new VideoEncoder({ output: (ch, meta) => { if (meta && meta.decoderConfig && meta.decoderConfig.description && !avcc) avcc = new Uint8Array(meta.decoderConfig.description.buffer ? meta.decoderConfig.description.buffer : meta.decoderConfig.description).slice(); const b = new Uint8Array(ch.byteLength); ch.copyTo(b); chunks.push({ b, key: ch.type === 'key', t: ch.timestamp }); }, error: e => { err = e; } });
      enc.configure(cfg); let t = 0; const durs = [];
      for (let i = 0; i < n; i++) { ctx.clearRect(0, 0, w, h); const sec = (await o.frame(i, ctx, w, h)) || 1 / fps; const d = Math.max(1, Math.round(sec * TS)); durs.push(d);
        const vf = new VideoFrame(cnv, { timestamp: Math.round(t * 1e6 / TS), duration: Math.round(d * 1e6 / TS) }); enc.encode(vf, { keyFrame: i % Math.max(1, fps * 2) === 0 }); vf.close(); t += d;
        while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 5)); if (err) throw err; prog(i + 1, n); }
      await enc.flush(); enc.close(); if (err) throw err; if (!avcc) throw new Error('avcC 없음');
      chunks.sort((a, b) => a.t - b.t);
      const pa = put(X, avcc); X.mp4_new(w, h, TS, pa, avcc.length); X.sv_free(pa, avcc.length);
      chunks.forEach((c, i) => { const p = put(X, c.b); X.mp4_add(p, c.b.length, c.key ? 1 : 0, durs[i] || Math.round(TS / fps)); X.sv_free(p, c.b.length); });
      out = take(X, X.mp4_finish()); mime = 'video/mp4'; ext = '.mp4';
    }
    const name = String(o.name || 'video').replace(/[^\w.-]+/g, '_').replace(/\.(mp4|gif|webm)$/i, '').slice(0, 60) + ext;
    if (o.save !== false) await save(name, out, mime);
    return { bytes: out, name, mime, w, h, frames: n };
  }
  async function save(name, bytes, mime) {
    if (window.SW && SW.download) { try { await SW.download(name, bytes); return; } catch (e) { } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /* 범례(색 막대): 결과 영상 공통 모양 */
  function legend(ctx, W, H, o) {
    const x = W - 70, y0 = 40, hh = Math.min(260, H - 90), col = o.color;
    for (let k = 0; k < hh; k++) { const c = col(1 - k / hh); ctx.fillStyle = `rgb(${c.map(v => Math.round(v * 255)).join(',')})`; ctx.fillRect(x, y0 + k, 18, 1); }
    ctx.strokeStyle = '#333'; ctx.strokeRect(x + .5, y0 + .5, 18, hh);
    ctx.fillStyle = '#111'; ctx.font = '13px sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(o.title || '', x + 18, y0 - 12); ctx.fillText(o.hi, x - 4, y0 + 10); ctx.fillText(o.lo, x - 4, y0 + hh);
  }
  window.SWVideo = { record, save, legend, h264Supported: async (w = 1280, h = 720) => !!(await h264(even(w), even(h), 20)) };
})();
