/* 조립(Assembly)을 글 명령으로 — 커맨드 터미널·.swcad·AI(크롬 Claude 등)가 마우스 없이 조립을 끝까지 하게 (12/16 대표님
   "조립하고 어셈블리 보는 기능도 커맨드로", "AI 가 조립할 때 명령이 없으니 마우스로 움직이더라")
   순서: 부품 넣기(asm insert·newpart) → 자리 잡기(asm move·rotate·snap) → 구속(asm coincide·contact·offset·angle·fix) → 확인(asm list·cons·check·measure)
   면 이름: <부품>:<면>  면 = top|bottom|left|right|front|back · xmax|xmin|ymax|ymin|zmax|zmin · xy|yz|zx(부품 기준 평면) · cyl·cyl2…(원통, 넓은 순) · face12(번호) · near=x,y,z
   계산은 엔진(asm.rs text_op: faces·compInfo·facePick·place) — 여기서는 글 → 엔진 입력 번역과 결과 글만. eval·동적 import 없음 */
(function () {
  'use strict';
  const go = () => {
    if (!window.SW || typeof SW.defCommand !== 'function' || !SW.send) return false;
    const KO = () => !!(window.SWLang && SWLang.ko);
    const T = (ko, en) => (KO() ? ko : en);
    const st = () => SW.state() || {};
    const A = () => ((st().ext || {}).asm) || {};
    const sleep = ms => new Promise(ok => setTimeout(ok, ms));
    let nState = 0; SW.onState(() => { nState++; });
    // 엔진에 보내고 상태가 한 번 이상 오고 잠잠해질 때까지
    const settle = async (max) => { const n0 = nState, t0 = performance.now(); let last = n0, lt = t0;
      for (;;) { await sleep(25); const now = performance.now(); if (nState !== last) { last = nState; lt = now; }
        if ((nState > n0 && now - lt > 120) || (nState === n0 && now - t0 > 600) || now - t0 > (max || 3000)) return; } };
    const asm = (op, o) => SW.send(Object.assign({ t: 'asm', op }, o || {}));
    const msg = () => String(st().msg || '');
    const num = (v, what) => { const x = Number(String(v).replace(/mm$|°$|deg$/i, '')); if (!isFinite(x)) throw new Error(T(`${what}: 숫자가 아닙니다 (${v})`, `${what}: not a number (${v})`)); return x; };
    const kvn = (o, ks) => { for (const k of ks) if (o.kv[k] !== undefined) return num(o.kv[k], k); return undefined; };
    const isProd = () => { const s = st(); const k = (s.docKinds || {})[s.active]; return k ? k === 'prod' : A().kind === 'prod' || /^Product/.test(String((s.tree || {}).label || '')); };
    const needProd = () => { if (!isProd()) throw new Error(T('Product(조립) 문서에서 쓰는 명령입니다 — back(부품 편집 끝)·doc <Product 이름>(다른 문서에서) 또는 new product', 'works in a Product (assembly) — use back, doc <Product> or new product')); };
    let seq = Date.now() % 100000;
    const ask = async (op, o) => { const s = ++seq; asm(op, Object.assign({ seq: s }, o || {}));
      for (let i = 0; i < 120; i++) { await sleep(25); const a = A().ask; if (a && a.seq === s) return a.data; }
      throw new Error(T('엔진 답이 없습니다 (이 판의 엔진에 조립 글 명령이 없을 수 있음 — 페이지를 새로 고치세요)', 'no answer from the engine (reload the page)')); };
    // ---- 부품 찾기 (이름: 트리 이름, 인스턴스 이름, "Part1 (Part1.1)" 의 둘 다, 대소문자 무시)
    const comps = () => ask('compInfo');
    const findComp = async nm => { const L = await comps(); const s = String(nm || '').toLowerCase().replace(/^"|"$/g, '');
      const nm1 = c => c.name.toLowerCase(), pn = c => String(c.part || '').toLowerCase();
      let hit = L.find(c => nm1(c) === s) || L.find(c => { const m = /^(.*?) \((.*)\)$/.exec(c.name); return m && (m[1].toLowerCase() === s || m[2].toLowerCase() === s); });
      if (!hit) { const same = L.filter(c => pn(c) === s); if (same.length > 1) throw new Error(T(`"${nm}" 은(는) ${same.length}개입니다 — 인스턴스 이름으로 쓰세요: ${same.map(c => c.name).join(', ')}`, `"${nm}" has ${same.length} instances — use one of: ${same.map(c => c.name).join(', ')}`)); hit = same[0]; }
      if (!hit) throw new Error(T(`부품 "${nm}" 이(가) 없습니다 — asm list 로 이름을 보세요 (있는 것: ${L.map(c => c.name).join(', ') || '없음'})`, `no component "${nm}" — see asm list (${L.map(c => c.name).join(', ') || 'none'})`));
      return hit; };
    // ---- 면 찾기 <부품>:<면>
    const DIRS = { top: [0, 0, 1], zmax: [0, 0, 1], bottom: [0, 0, -1], zmin: [0, 0, -1], right: [1, 0, 0], xmax: [1, 0, 0], left: [-1, 0, 0], xmin: [-1, 0, 0], back: [0, 1, 0], ymax: [0, 1, 0], front: [0, -1, 0], ymin: [0, -1, 0],
      윗면: [0, 0, 1], 아랫면: [0, 0, -1], 오른쪽: [1, 0, 0], 왼쪽: [-1, 0, 0], 뒷면: [0, 1, 0], 앞면: [0, -1, 0] };
    const REF = { xy: 0, yz: 1, zx: 2, xz: 2 };
    const REF0 = 4294967040;   // cad_core::assembly::REF_FACE_XY
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const len = a => Math.hypot(a[0], a[1], a[2]);
    const faceList = async c => { const d = await ask('faces', { inst: c.id }); return (d && d.faces) || []; };
    const splitRef = s => { const i = String(s).lastIndexOf(':'); if (i <= 0) throw new Error(T(`면은 <부품>:<면> 꼴로 쓰세요 (예 Part1:top, Part2:cyl, Part1:face12) — "${s}"`, `write a face as <component>:<face> (e.g. Part1:top) — "${s}"`)); return [s.slice(0, i), s.slice(i + 1)]; };
    const findFace = async ref => {
      let [cn, fw] = splitRef(ref); fw = fw.toLowerCase();
      // near=x,y,z 는 ":" 가 또 있을 수 있어 따로
      const nm = /^(.*?):near[=:](-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/i.exec(ref); if (nm) { cn = nm[1]; fw = 'near'; }
      const c = await findComp(cn);
      if (c.group) throw new Error(T(`${c.name} 은(는) 묶음입니다 — 그 안의 부품 면을 고르세요`, `${c.name} is a group — pick a face of a part inside`));
      if (fw in REF) return { c, face: REF0 + REF[fw], label: `${c.name} / ${fw} plane`, kind: 'plane', ref: true };
      const F = await faceList(c);
      if (!F.length) throw new Error(T(`${c.name} 에 형상(면)이 없습니다 — xy·yz·zx 기준 평면은 쓸 수 있습니다`, `${c.name} has no faces — xy/yz/zx planes still work`));
      let f = null;
      let m;
      if ((m = /^(?:face|f|면)\.?(\d+)$/.exec(fw))) { f = F.find(x => x.face === +m[1]); if (!f) throw new Error(T(`${c.name} 에 face${m[1]} 이(가) 없습니다 — asm faces ${c.name}`, `no face${m[1]} on ${c.name} — asm faces ${c.name}`)); }
      else if ((m = /^(?:cyl|원통|hole|구멍)(\d*)$/.exec(fw))) { const cy = F.filter(x => x.kind === 'cyl').sort((a, b) => b.area - a.area); f = cy[(+m[1] || 1) - 1]; if (!f) throw new Error(T(`${c.name} 에 원통 면이 ${cy.length}개뿐입니다`, `${c.name} has only ${cy.length} cylinder face(s)`)); }
      else if (DIRS[fw]) { const d = DIRS[fw]; const pl = F.filter(x => x.kind === 'plane' && dot(x.n, d) > 0.999);
        if (!pl.length) throw new Error(T(`${c.name} 에 ${fw} 쪽을 보는 평면이 없습니다 — asm faces ${c.name} 로 번호를 보고 face<N> 으로 쓰세요`, `no plane facing ${fw} on ${c.name} — use asm faces and face<N>`));
        pl.sort((a, b) => dot(b.c, d) - dot(a.c, d) || b.area - a.area); f = pl[0]; }
      else if (fw === 'near') { const p = [+nm[2], +nm[3], +nm[4]]; f = F.slice().sort((a, b) => len(sub(a.c, p)) - len(sub(b.c, p)))[0]; }
      else throw new Error(T(`면 "${fw}" 을(를) 모릅니다 — top·bottom·left·right·front·back·xmax…·xy·yz·zx·cyl·cyl2·face12·near=x,y,z`, `unknown face "${fw}" — top|bottom|left|right|front|back|xmax…|xy|yz|zx|cyl|cyl2|face12|near=x,y,z`));
      return { c, face: f.face, f, label: `${c.name} / Face.${f.face}`, kind: f.kind };
    };
    const fmt = a => '(' + a.map(x => +(+x).toFixed(3)).join(', ') + ')';
    const faceText = f => f.kind === 'plane' ? `face${f.face} ${T('평면', 'plane')} ${T('가운데', 'center')} ${fmt(f.c)} ${T('법선', 'normal')} ${fmt(f.n)} ${T('넓이', 'area')} ${f.area}`
      : f.kind === 'cyl' ? `face${f.face} ${T('원통', 'cylinder')} R${f.r} ${T('축', 'axis')} ${fmt(f.p)}→${fmt(f.d)} ${T('넓이', 'area')} ${f.area}` : `face${f.face} ${T('곡면', 'curved')} ${fmt(f.c)} ${T('넓이', 'area')} ${f.area}`;
    // ---- 구속: 도구를 켜고 면 둘을 차례로 (둘째 면의 부품이 움직임 — CATIA 와 같음)
    const conTool = { coincide: 'Coincidence', coincidence: 'Coincidence', 일치: 'Coincidence', contact: 'Contact', 접촉: 'Contact', offset: 'Offset', 거리: 'Offset', angle: 'Angle', 각도: 'Angle', quick: 'Quick', 빠른구속: 'Quick', snap: 'Snap', 붙이기: 'Snap' };
    const CONMEMO = new Map();   // 글 명령으로 만든 구속: 종류|면|면 → 구속 번호
    const consList = () => { const o = []; const k = n => { if (!n) return; if (n.k === 'con') o.push(n); (n.c || []).forEach(k); }; k(A().tree); return o; };
    const conText = c => `${c.name}  ${c.ctype}  (${c.who})${c.val != null ? ' = ' + (+c.val).toFixed(3) + (c.unit === 'deg' ? '°' : ' mm') : ''}  ${c.bad ? T('안 맞음', 'NOT met') : T('맞음', 'ok')}`;
    const pickTwo = async (tool, a, b) => {
      const fa = await findFace(a), fb = await findFace(b);
      if (fa.c.id === fb.c.id) throw new Error(T('서로 다른 부품의 면 둘을 쓰세요', 'name faces of two different components'));
      const n0 = consList().length;
      SW.cmd('AsmStartCommand', tool); await settle(1500);
      asm('facePick', { inst: fa.c.id, face: fa.face }); await settle(1500);
      if (!(A().cmd && A().cmd.step === 2)) { asm('cancel'); throw new Error((msg() || T('첫째 면을 받지 않았습니다', 'first face refused')) + ` (${fa.label}, ${fa.kind})`); }
      asm('facePick', { inst: fb.c.id, face: fb.face }); await settle(3000);
      return { fa, fb, n0 };
    };
    const after = async (tool, r, o) => {
      // 12/31: 「asm offset A:top B:bottom 5」 처럼 값을 셋째 자리에 주면 버리고 0 으로 두던 것
      const posV = (o.pos || []).slice(3).find(q => /^-?[\d.]+(mm|°|deg)?$/i.test(q)); if (posV !== undefined && kvn(o, ['value', 'v']) === undefined) o = { ...o, kv: { ...(o.kv || {}), value: String(parseFloat(posV)) } };
      const L = consList();
      if (tool === 'Snap') return T(`${r.fb.c.name} 을(를) ${r.fa.label} 에 맞붙여 옮겼습니다 (구속 없음)`, `moved ${r.fb.c.name} onto ${r.fa.label} (no constraint)`);
      if (tool === 'Offset') {
        const dl = (A().dlg || {}); const v = kvn(o, ['value', 'v', 'd', 'dist', '거리']);
        if (dl.kind === 'AsmOffset') { SW.cmd('AsmAddOffset', v !== undefined ? { value: v } : {}); await settle(3000); }
      }
      const L2 = consList(); if (L2.length <= r.n0) { asm('cancel'); throw new Error(msg() || T('구속이 생기지 않았습니다 — 면 종류를 확인하세요(평면끼리, Coincidence 는 원통끼리도)', 'no constraint created — check the face kinds')); }
      let c = L2[L2.length - 1];
      if (tool === 'Angle') { const v = kvn(o, ['value', 'v', 'deg', 'angle', '각도']); if (v !== undefined) { SW.cmd('AsmEditConstraint', { id: c.con, value: v }); await settle(3000); c = consList().find(x => x.con === c.con) || c; } }
      return T('구속 ', 'constraint ') + conText(c) + ' · ' + msg();
    };
    const listText = L => L.map(c => `${c.group ? '[묶음] ' : ''}${c.name}${c.part && !c.group && c.part !== c.name ? ' (' + c.part + ')' : ''}  ${T('원점', 'origin')} ${fmt(c.pos)}  ${T('회전', 'rot')} ${fmt(c.rot)}°` + (c.min ? `  ${T('크기', 'size')} ${fmt(sub(c.max, c.min))}` : '') + (c.fixed ? T('  [고정]', '  [fixed]') : '') + (c.visible ? '' : T('  (숨김)', '  (hidden)'))).join('\n') || T('부품 없음', 'no components');
    const xyzArg = (o, i) => { const s = o.pos[i]; const m = s && /^(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/.exec(s); return m ? [+m[1], +m[2], +m[3]] : null; };

    // ---- 분해도(분해 장면): 조립 자리·구속은 그대로 두고 화면 배치만 바꾼 이름 붙은 장면. Product 와 함께 저장되고 도면(드래프팅)에서 장면 이름으로 뷰를 그림
    const SC = () => A().scene || { active: null, list: [] };
    const scName = (P, i) => { const nm = P[i]; const L = SC().list; if (nm) { const x = L.find(s => s.name.toLowerCase() === String(nm).toLowerCase()); if (!x) throw new Error(T(`분해 장면 "${nm}" 이(가) 없습니다 — asm explode list`, `no exploded scene "${nm}" — asm explode list`)); return x.name; }
      if (SC().active) return SC().active; if (L.length) return L[L.length - 1].name; throw new Error(T('분해 장면이 없습니다 — asm explode 로 먼저 만드세요', 'no exploded scene — run asm explode first')); };
    const scText = () => { const S = SC(); if (!S.list.length) return T('분해 장면 없음 (asm explode 로 만듦)', 'no exploded scenes (asm explode makes one)');
      return S.list.map(x => `${x.name === S.active ? '▶ ' : '  '}${x.name}  ${T('배율', 'coef')} ${+(+x.coef).toFixed(3)}  ${T('안내선', 'lines')} ${x.trails ? 'on' : 'off'}\n` + x.items.map(i => `      ${i.inst}  ${T('이동', 'offset')} ${fmt(i.off)}  (${i.why}${i.manual ? ' +' + i.manual + T('구간', ' legs') : ''})`).join('\n')).join('\n') + (S.active ? '' : T('\n(지금은 조립 상태 — asm explode on <이름> 으로 보기)', '\n(assembled view — asm explode on <name>)')); };
    const explode = async (P, o) => {
      const w = String(P[0] || '').toLowerCase(); const Q = P.slice(1); const coef = kvn(o, ['coef', '배율']);
      const m0 = msg(); const done = async (ms) => { await settle(ms || 3000); const m = msg(); return { text: (m !== m0 && m ? m + '\n' : '') + scText() }; };
      if (!w || w === 'new' || w === '새' || /^[\d.]+$/.test(w)) { const name = o.kv.name || o.kv['이름'] || (w === 'new' || w === '새' ? Q.find(q => !/^(empty|빈)$/i.test(q)) : undefined);
        asm('sceneNew', { name, auto: !P.some(q => /^(empty|빈)$/i.test(q)), coef: coef ?? (/^[\d.]+$/.test(w) ? +w : 1.2) }); return done(); }
      if (w === 'list' || w === '목록') return { text: scText() };
      if (w === 'off' || w === '끄기') { asm('sceneOff'); return done(); }
      if (w === 'on' || w === '켜기') { asm('sceneOn', { name: scName(Q, 0) }); return done(); }
      if (w === 'auto' || w === '자동') { const name = scName(Q, 0); asm('sceneAuto', { name, coef, on: true }); return done(); }
      if (w === 'coef' || w === '배율' || w === 'set') { const name = scName(Q.filter(q => !/^[\d.]+$/.test(q)), 0); const c = coef ?? (Q.find(q => /^[\d.]+$/.test(q)) !== undefined ? +Q.find(q => /^[\d.]+$/.test(q)) : undefined);
        if (c === undefined) throw new Error('asm explode coef 1.5 [장면]'); asm('sceneSet', { name, coef: c }); return done(); }
      if (w === 'lines' || w === '안내선') { const on = !/^(off|끄기|0|false)$/i.test(Q[0] || 'on'); asm('sceneSet', { name: scName(Q.slice(1), 0), trails: on }); return done(); }
      if (w === 'move' || w === '이동' || w === 'reset' || w === '되돌림') { const c = await findComp(Q[0]); const name = o.kv.scene ? scName([o.kv.scene], 0) : scName([], 0);
        if (/reset|되돌림/.test(w)) { asm('sceneReset', { name, id: c.id }); return done(); }
        const along = kvn(o, ['along', '빠짐']); const v = xyzArg({ pos: Q }, 1); const d = v || ['x', 'y', 'z'].map(k => kvn(o, [k]) || 0);
        if (along === undefined && d.every(x => !x)) throw new Error(T('asm explode move <부품> x: y: z: (또는 along:mm = 빠지는 방향으로) — 여러 번 하면 꺾인 안내선', 'asm explode move <part> x: y: z: (or along:mm) — repeat for a bent leader'));
        asm('sceneMove', along !== undefined ? { name, id: c.id, along } : { name, id: c.id, d }); return done(); }
      if (w === 'rename' || w === '이름') { if (Q.length < 2) throw new Error('asm explode rename <장면> <새 이름>'); asm('sceneRename', { name: scName(Q, 0), to: Q[1] }); return done(); }
      if (w === 'delete' || w === 'del' || w === '지움') { asm('sceneDelete', { name: scName(Q, 0) }); return done(); }
      throw new Error(T('asm explode [coef:1.2] [name:<이름>] | new <이름> [empty] | list | on <이름> | off | auto | coef <배율> | lines on|off | move <부품> x: y: z: | move <부품> along:mm | reset <부품> | rename <이름> <새> | delete <이름>',
        'asm explode [coef:1.2] [name:<n>] | new <n> [empty] | list | on <n> | off | auto | coef <k> | lines on|off | move <part> x: y: z: | move <part> along:mm | reset <part> | rename <n> <new> | delete <n>'));
    };
    const USE = 'asm list | faces <부품> | insert file|url:<주소>|<열린 Part> | delete <부품> | move <부품> [x:] [y:] [z:] [to] [respect] | rotate <부품> axis:x|y|z angle:<도> | snap <면> <면> | coincide|contact|offset|angle|quick <면> <면> [value:] | fix|unfix <부품> | cons | setcon <구속> value: | delcon <구속> | update | hide|show <부품>|all | measure <면> <면> | check | explode [list|on|off|auto|coef|lines|move|reset|rename|delete]';

    SW.defCommand('asm', '조립', 'list|faces|insert|move|rotate|snap|coincide|contact|offset|angle|quick|fix|unfix|cons|setcon|delcon|update|hide|show|measure|check|explode …',
      ['조립을 글로 (마우스 없이): 넣기 → 옮기기 → 구속 → 확인. 면 = <부품>:top|bottom|left|right|front|back|xy|cyl|face12. 예) asm move Part2 z:50; asm contact Part1:top Part2:bottom; asm cons',
        'Assembly by text (no mouse): insert → move → constrain → check. Face = <comp>:top|bottom|left|right|front|back|xy|cyl|face12. e.g. asm move Part2 z:50; asm contact Part1:top Part2:bottom; asm cons'], async o => {
      // 12/31: 「Part1:top」 은 공용 글 읽기가 key:value(part1=top)로 먹어 P 에서 빠졌음(도움말 예 asm contact Part1:top Part2:bottom 이 안 됨, Part1.1:top 만 됨).
      //        값이 면 이름이면 원래 자리 그대로 부품:면 으로 되돌림
      const FACEV = /^(top|bottom|left|right|front|back|[xyz](max|min)|xy|yz|zx|cyl\d*|face\d+|near=.*)$/i, KV = /^([A-Za-z_가-힣][A-Za-z0-9_가-힣]*)(?:=|:(?![\\/]))(.*)$/;
      const pos = []; ((o.raw || '').trim().match(/"[^"]*"|\S+/g) || []).slice(1).forEach(t => { t = t.replace(/^"|"$/g, ''); const m = KV.exec(t); if (!m) pos.push(t); else if (FACEV.test(m[2]) || /^(part|product|부품)\d*$/i.test(m[1]) && !/^-?[\d.]+$/.test(m[2])) {   /* 12/31: Part2:side 처럼 틀린 면 이름도 자리에 남겨 「모르는 면」 으로 알림(전에는 쓰는 법만) */ pos.push(t); void o.kv[m[1].toLowerCase()]; /* 읽어 두어 「모르는 값 이름」으로 안 잡히게 */ } });
      if (o.raw) o.pos = pos;
      const sub0 = String(o.pos[0] || 'list').toLowerCase(); const P = o.pos.slice(1);
      const r = await body(sub0, P, o); if (r && r.text !== undefined && !/^(list|ls|목록|faces|면|cons|constraints|구속|measure|재기|check|확인)$/.test(sub0) && !(/^(explode|분해)$/.test(sub0) && /^(list|목록)$/i.test(P[0] || ''))) r.keep = true; return r;
    });
    const body = async (sub0, P, o) => {
      needProd();
      if (sub0 === 'list' || sub0 === 'ls' || sub0 === '목록') { const sa = (A().scene || {}).active; return { text: (sa ? T(`(분해 장면 ${sa} 를 보는 중 — 아래는 화면 자리, 조립 자리는 asm explode off 뒤)\n`, `(viewing exploded scene ${sa} — positions below are the scene; asm explode off for assembled)\n`) : '') + listText(await comps()) }; }
      if (sub0 === 'faces' || sub0 === '면') { const c = await findComp(P[0]); const F = await faceList(c); const k = String(P[1] || '').toLowerCase();
        const G = F.filter(f => !k || f.kind === (k === 'plane' || k === '평면' ? 'plane' : k === 'cyl' || k === '원통' ? 'cyl' : k)).sort((a, b) => b.area - a.area);
        return { text: `${c.name}: ${T('면', 'faces')} ${G.length}${T('개 (넓은 순, 조립 좌표 mm)', ' (largest first, assembly mm)')}\n` + G.slice(0, 80).map(faceText).join('\n') + (G.length > 80 ? `\n… +${G.length - 80}` : '') + T('\n+ 기준 평면 xy·yz·zx (예 ' + c.name + ':xy)', '\n+ reference planes xy, yz, zx (e.g. ' + c.name + ':xy)') }; }
      if (sub0 === 'insert' || sub0 === '넣기') {
        const w = String(P[0] || ''); const url = o.kv.url || (/^https?:/i.test(w) ? w : null);
        const before = (await comps()).length;
        let file = null;
        if (url) { const u = /^https?:/.test(url) ? url : 'https:' + url; const r = await fetch(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); file = { name: decodeURIComponent(u.split('/').pop().split('?')[0]) || 'part.stp', u8: new Uint8Array(await r.arrayBuffer()) }; }
        else if (!w || /^(file|파일)$/i.test(w)) { file = await SW.pickFile('.stp,.step,.stl,.Part_SW,.Product_SW,.obj,.ply,.igs,.iges,.CATPart,.CATProduct,.FCStd'); if (!file) throw new Error(T('파일을 고르지 않았습니다', 'no file chosen')); }
        else { const D = A().partDocs || []; const d = D.find(([, n]) => String(n).toLowerCase() === w.toLowerCase()); if (!d) throw new Error(T(`열린 Part 문서 "${w}" 이(가) 없습니다 — insert file 이나 url:주소 를 쓰세요 (열린 것: ${D.map(x => x[1]).join(', ') || '없음'})`, `no open Part "${w}" (open: ${D.map(x => x[1]).join(', ') || 'none'})`)); SW.cmd('AsmInsertFromDoc', d[0]); await settle(4000); }
        if (file) { let t = ''; for (let i = 0; i < file.u8.length; i += 0x8000) t += String.fromCharCode.apply(null, file.u8.subarray(i, i + 0x8000));
          SW.send({ t: 'file', op: 'component', name: file.name, b64: btoa(t) });
          for (let i = 0; i < 240 && (await comps()).length <= before; i++) await sleep(250); }
        const L = await comps(); if (L.length <= before) throw new Error(msg() || T('부품이 들어오지 않았습니다', 'nothing inserted'));
        return { text: T('넣음: ', 'inserted: ') + L.slice(before).map(c => c.name).join(', ') + ' · ' + T('다음: asm move <부품> … 또는 asm contact …', 'next: asm move … or asm contact …') };
      }
      if (sub0 === 'move' || sub0 === 'rotate' || sub0 === '이동' || sub0 === '회전') {
        if ((A().scene || {}).active) throw new Error(T(`분해 장면 ${A().scene.active} 를 보는 중입니다 — 조립 자리를 옮기려면 asm explode off 뒤에, 장면 안에서 옮기려면 asm explode move <부품> x: y: z:`, `exploded scene ${A().scene.active} is on — asm explode off first, or asm explode move <part> x: y: z:`));
        const c = await findComp(P[0]); if (c.fixed) throw new Error(T(`${c.name} 은(는) 고정(Fix)된 부품이라 옮길 수 없습니다 — asm unfix ${c.name} 뒤에 옮기거나 다른 부품을 옮기세요`, `${c.name} is fixed — asm unfix it first or move another part`)); const to = P.some(p => /^(to|abs|절대)$/i.test(p)); const respect = P.some(p => /^(respect|구속유지)$/i.test(p));
        const q = { inst: c.id, mode: to ? 'to' : 'by', respect, about: P.some(p => /^origin$/i.test(p)) || o.kv.about === 'origin' ? 'origin' : 'center' };
        const v = xyzArg({ pos: P }, 1); if (v) [q.x, q.y, q.z] = v;
        ['x', 'y', 'z', 'rx', 'ry', 'rz'].forEach(k => { const n = kvn(o, [k]); if (n !== undefined) q[k] = n; });
        if (sub0 === 'rotate' || sub0 === '회전') { const ax = String(o.kv.axis || o.kv['축'] || 'z').toLowerCase(); const ang = kvn(o, ['angle', 'a', 'deg', '각도']) ?? (P[1] !== undefined && isFinite(+P[1]) ? +P[1] : undefined);
          if (ang === undefined || !/^[xyz]$/.test(ax)) throw new Error('asm rotate <부품> axis:x|y|z angle:<도>'); q['r' + ax] = ang; }
        if (['x', 'y', 'z', 'rx', 'ry', 'rz'].every(k => q[k] === undefined)) throw new Error(T('옮길 값을 쓰세요 — 예 asm move Part2 z:50 · asm move Part2 0,0,50 · asm move Part2 to x:0 y:0 z:0 · asm rotate Part2 axis:z angle:90', 'give values — e.g. asm move Part2 z:50 · asm move Part2 to x:0 y:0 z:0 · asm rotate Part2 axis:z angle:90'));
        const m0 = msg(); asm('place', q); await settle(3000); const m = msg();
        if (/고정|fixed|않습니다|맞지/.test(m) && m !== m0) throw new Error(m);
        const c2 = (await comps()).find(x => x.id === c.id) || c; return { text: `${c2.name} ${T('원점', 'origin')} ${fmt(c2.pos)} ${T('회전', 'rot')} ${fmt(c2.rot)}°` + (respect ? ' · ' + m : '') };
      }
      if (conTool[sub0]) { const tool = conTool[sub0]; if (P.length < 2) throw new Error(T(`asm ${sub0} <부품>:<면> <부품>:<면> — 둘째 면의 부품이 움직입니다`, `asm ${sub0} <comp>:<face> <comp>:<face> — the second one moves`));
        // 12/31: 같은 두 면에 같은 구속을 또 주면 겹쳐 생기던 것(Surface contact.2·.3) → 있던 것을 알려 주고 새로 만들지 않음. value 가 다르면 asm setcon
        const ck = [tool, ...[P[0], P[1]].map(x => String(x).toLowerCase().replace(/\.1(?=:|$)/, '')).sort()].join('|'), had = CONMEMO.get(ck), L0 = consList();
        if (had != null) { const c = L0.find(x => x.con === had); if (c) return { text: T(`${c.name} 이(가) 이미 같은 두 면에 있습니다 — 새로 만들지 않았습니다(값 바꾸기: asm setcon "${c.name}" value:…, 지우기: asm delcon "${c.name}")`, `${c.name} already joins these faces — not added again (asm setcon / delcon)`) }; }
        const r = await pickTwo(tool, P[0], P[1]); const txt = await after(tool, r, o); const nw = consList().find(x => !L0.some(y => y.con === x.con) && x.ctype !== 'Fix'); if (nw) CONMEMO.set(ck, nw.con); return { text: txt }; }
      if (sub0 === 'fix' || sub0 === '고정') { const c = await findComp(P[0]); if (c.fixed) return { text: T(`${c.name} 은(는) 이미 고정입니다`, `${c.name} is already fixed`) };
        SW.cmd('SelectFeature', c.id); await settle(1000); SW.cmd('AsmStartCommand', 'Fix'); await settle(1500); if (A().cmd) { asm('facePick', { inst: c.id, face: REF0 }); await settle(2000); }
        const c2 = (await comps()).find(x => x.id === c.id); if (!c2 || !c2.fixed) throw new Error(msg() || T('고정하지 못했습니다', 'could not fix')); return { text: T(`${c.name} 고정`, `${c.name} fixed`) }; }
      if (sub0 === 'delete' || sub0 === 'remove' || sub0 === 'del' || sub0 === '지우기') {   // 12/31: 글로 부품을 뺄 길이 없었음(delete Part1.2 는 트리 이름이 달라 못 찾음)
        if (!P[0]) throw new Error(T('asm delete <부품> (예 Part1.2)', 'asm delete <component>')); const c = await findComp(P[0]); const n0 = (await comps()).length; SW.cmd('DeleteFeature', c.id); await settle(2000);
        if ((await comps()).some(x => x.id === c.id)) throw new Error(msg() || T(`${c.name} 을(를) 지우지 못했습니다`, `could not delete ${c.name}`));
        return { text: T(`${c.name} 지움 (부품 ${n0} → ${(await comps()).length}개, 되돌리기 undo)`, `${c.name} deleted (undo to restore)`) }; }
      if (sub0 === 'unfix' || sub0 === '고정풀기') { const c = await findComp(P[0]); const k = consList().find(x => x.ctype === 'Fix' && (x.comps || []).includes(c.id)); if (!k) return { text: T(`${c.name} 은(는) 고정이 아닙니다`, `${c.name} is not fixed`) };
        SW.cmd('AsmDeleteConstraint', k.con); await settle(2000); return { text: T(`${c.name} 고정 풂 (${k.name} 지움)`, `${c.name} unfixed`) }; }
      const conBy = nm => { const s = String(nm || '').toLowerCase(); const L = consList(); const c = L.find(x => String(x.name).toLowerCase() === s || String(x.con) === s.replace(/\D/g, '') && /^\d+$/.test(s)); if (!c) throw new Error(T(`구속 "${nm}" 이(가) 없습니다 — asm cons`, `no constraint "${nm}" — asm cons`)); return c; };
      if (sub0 === 'cons' || sub0 === 'constraints' || sub0 === '구속') { const L = consList(); const bad = L.filter(c => c.bad).length;
        return { text: L.length ? L.map(conText).join('\n') + '\n' + (bad ? T(`안 맞음 ${bad}개 — asm update 로 다시 맞추기`, `${bad} not met — asm update`) : T(`${L.length}개 모두 맞음`, `all ${L.length} met`)) : T('구속 없음', 'no constraints') }; }
      if (sub0 === 'setcon' || sub0 === '구속값') { const c = conBy(P[0]); const v = kvn(o, ['value', 'v']) ?? (P[1] !== undefined ? num(P[1], 'value') : undefined); if (v === undefined) throw new Error('asm setcon <구속> value:<값>');
        SW.cmd('AsmEditConstraint', { id: c.con, value: v }); await settle(3000); return { text: conText(consList().find(x => x.con === c.con) || c) + ' · ' + msg() }; }
      if (sub0 === 'delcon' || sub0 === '구속지움') { const c = conBy(P[0]); SW.cmd('AsmDeleteConstraint', c.con); await settle(2000); return { text: T(`${c.name} 지움`, `${c.name} deleted`) }; }
      if (sub0 === 'update' || sub0 === '갱신') { SW.cmd('AsmUpdate'); await settle(4000); return { text: msg() || T('갱신했습니다', 'updated') }; }
      if (sub0 === 'hide' || sub0 === 'show' || sub0 === '숨기기' || sub0 === '보이기') { const show = /show|보이기/.test(sub0);
        if (!P[0] || /^all$|^모두$/i.test(P[0])) { if (!show) throw new Error('asm hide <부품>'); SW.cmd('AsmSetAllVisible', true); await settle(2000); return { text: T('모두 보이기', 'all shown') }; }
        const c = await findComp(P[0]); if (c.visible === show) return { text: `${c.name} ${show ? T('이미 보임', 'already shown') : T('이미 숨김', 'already hidden')}` };
        SW.cmd('ToggleFeatureVisibility', c.id); await settle(2000); return { text: `${c.name} ${show ? T('보임', 'shown') : T('숨김', 'hidden')}` }; }
      if (sub0 === 'measure' || sub0 === '재기') { const fa = await findFace(P[0]), fb = await findFace(P[1]);
        if (fa.ref || fb.ref) throw new Error(T('measure 는 형상 면끼리만 — 기준 평면은 안 됩니다', 'measure works on real faces only'));
        const a = fa.f, b = fb.f;
        if (a.kind === 'plane' && b.kind === 'plane') { const ang = Math.acos(Math.max(-1, Math.min(1, dot(a.n, b.n)))) * 180 / Math.PI; const par = Math.abs(dot(a.n, b.n)) > 0.9999;
          return { text: `${fa.label} ↔ ${fb.label}: ${T('각', 'angle')} ${ang.toFixed(3)}°` + (par ? ` · ${T('거리', 'distance')} ${Math.abs(dot(sub(b.c, a.c), a.n)).toFixed(3)} mm` + (dot(a.n, b.n) < 0 ? T(' (마주 봄)', ' (facing)') : T(' (같은 쪽)', ' (same side)')) : '') }; }
        if (a.kind === 'cyl' && b.kind === 'cyl') { const w = sub(b.p, a.p); const off = len(sub(w, a.d.map(x => x * dot(w, a.d)))); const ang = Math.acos(Math.min(1, Math.abs(dot(a.d, b.d)))) * 180 / Math.PI;
          return { text: `${fa.label} R${a.r} ↔ ${fb.label} R${b.r}: ${T('축 사이', 'axis offset')} ${off.toFixed(3)} mm, ${T('축 각', 'axis angle')} ${ang.toFixed(3)}°` }; }
        return { text: `${fa.label} ↔ ${fb.label}: ${T('가운데 거리', 'center distance')} ${len(sub(b.c, a.c)).toFixed(3)} mm` }; }
      if (sub0 === 'check' || sub0 === '확인') { const L = (await comps()).filter(c => !c.group); const K = consList(); const fixed = L.filter(c => c.fixed);
        const free = L.filter(c => !c.fixed && !K.some(k => (k.comps || []).includes(c.id)));
        // 부품 상자끼리 겹침 (대강 — 정확한 간섭 아님)
        const ov = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (!a.min || !b.min) continue;
          const d = [0, 1, 2].map(k => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])); if (d.every(x => x > 0.01)) ov.push(`${a.name} ↔ ${b.name} (${d.map(x => x.toFixed(1)).join('×')})`); }
        return { text: [T(`부품 ${L.length}개 · 고정 ${fixed.length} · 구속 ${K.length}개(안 맞음 ${K.filter(k => k.bad).length})`, `${L.length} parts · ${fixed.length} fixed · ${K.length} constraints (${K.filter(k => k.bad).length} not met)`),
          fixed.length ? '' : T('! 고정된 부품이 없습니다 — asm fix <기준 부품>', '! nothing fixed — asm fix <base part>'),
          free.length ? T('구속 없는 부품: ', 'unconstrained: ') + free.map(c => c.name).join(', ') : '',
          ov.length ? T('상자가 겹치는 짝(간섭 의심, 대강): ', 'bounding boxes overlap (possible interference): ') + ov.join('; ') : T('상자 겹침 없음', 'no bounding-box overlap')].filter(Boolean).join('\n') }; }
      if (sub0 === 'explode' || sub0 === '분해') return explode(P, o);
      throw new Error(USE);
    };
    return true;
  };
  if (!go()) addEventListener('load', go, { once: true });
})();
