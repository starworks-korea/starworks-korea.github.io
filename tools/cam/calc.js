'use strict';
// 밖에서 가져온 엔진과 우리 계산부를 잇는 자리. 화면의 Worker 와 터미널이 똑같이 쓴다
globalThis.CamCalc = {
  /** 동적 포켓은 Oficina CAM 엔진이 길을 내고, 정삭·NC·검사는 우리 계산부가 한다. getOFC 는 처음 쓸 때만 부른다 */
  compute(cam, getOFC, p, id) {
    const pr = JSON.parse(p), o = pr.ops.find((x) => x.id === id), t = o && pr.tools.find((x) => x.no === o.tool);
    if (!t || o.kind !== 'dyn') return cam.compute(p, id);
    if (t.kind !== 'flat') throw new Error('동적 포켓은 평 엔드밀을 골라 주십시오.');
    const depth = o.top - o.depth; if (!(depth > 0)) throw new Error('깊이가 윗면보다 높습니다.');
    const mv = getOFC().dynamic(JSON.parse(cam.rooms(JSON.stringify(o))), { method: o.method, d: t.d, fl: t.fl, depth, step: Math.min(o.step, depth), over: o.over, leave: o.leave + o.finish, s: o.s, f: o.f, fp: o.fp, angle: o.angle, up: o.retract, top: o.top });
    return cam.computeExt(p, id, mv);
  },
};
