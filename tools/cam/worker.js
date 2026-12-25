importScripts('camcore.js?v=aa0468b9ad');
self.CAM_WASM = 'camcore_bg.wasm?v=aa0468b9ad';
// 계산은 따로 도는 일꾼(Worker)에서 한다. 부탁 하나에 답 하나
let cam = null;
const ready = (async () => { await wasm_bindgen({ module_or_path: self.CAM_WASM }); cam = new wasm_bindgen.Cam(); })();
self.onmessage = async (ev) => {
  const { id, fn, args } = ev.data;
  try {
    await ready;
    let r;
    if (fn === 'geometry') r = { lines: cam.drawLines(), index: cam.drawIndex() };
    else if (fn === 'path') r = { lines: cam.pathLines(), info: cam.pathInfo() };
    else if (fn === 'sim') { const m = JSON.parse(cam.simTo(args[0], args[1])); r = { m, h: cam.simHeights(), who: cam.simWho() }; }
    else r = cam[fn](...args);
    if (typeof r === 'string') r = JSON.parse(r);
    self.postMessage({ id, r });
  } catch (e) {
    // 계산부가 멈추면(panic) 다시 띄워야 한다
    const s = String(e && e.message || e);
    self.postMessage({ id, e: s, dead: e instanceof WebAssembly.RuntimeError });
  }
};
