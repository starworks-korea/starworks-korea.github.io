# 스타 CAD 크래프트 로봇 작업대 — 엡손 실시간 연동 패치 (2026-12-20)

원본: https://starworks-korea.github.io/tools/cadpro/ 의 ext/robot/robot.js (v233.69) 와 ext/robot/models/epson_t6b602s.Robot_SW.
이 폴더의 같은 경로에 고친 파일이 있습니다. 아래는 바꾼 곳 전부입니다 (robot.js 14곳, 로봇 파일 1개).

## 넣는 법

1. CAD 저장소의 tools/cadpro/ext/robot/robot.js 와 tools/cadpro/ext/robot/models/epson_t6b602s.Robot_SW 를 이 폴더의 파일로 바꿉니다. 저장소의 robot.js 가 v233.69 보다 새것이면 덮어쓰지 말고 make_patch.ps1 -Orig <저장소의 tools/cadpro 폴더> -Out <새 폴더> 로 다시 만듭니다 (바꿀 곳을 정확히 한 번씩 못 찾으면 멈추고 알려 줍니다).
2. index.html 에서 robot.js 의 ?v= 값을 올립니다 (브라우저가 옛 파일을 쓰지 않게).
3. PC 에서 이 묶음의 helper\epson_cad_helper.bat (epson_link helper --live) 를 켜고, CAD 의 로봇 작업대 > 실제 로봇 연결 창에서 연결 대상을 실제 로봇 (PC 도우미)로 고릅니다.

## 알아 둘 것

- 좌표: 이 모델은 정면이 +X (J1 0도 = 정면, 범위 -132~132), 실제 제어기는 정면이 +Y (J1 90도 = 정면, 범위 -42~222) 입니다. 같은 로봇을 90도 돌려 본 것이라 모델의 관절 범위는 그대로 두고, 로봇 파일에 ctrlYaw 90 을 넣어 SPEL+ 프로그램만 제어기 좌표로 냅니다 (R11). 실시간 연동은 도우미가 같은 90도를 더합니다. 고치기 전의 CAD 가 쓴 SPEL+ 프로그램은 실제 로봇에서 90도 돌아간 자리로 갑니다.
- R12~R14 는 엡손만이 아니라 모든 로봇의 실시간 연동에 해당합니다: 전에는 robot play·궤적 재생 중에 정지를 눌러도 지금 구간만 멈추고 다음 점으로 다시 출발했습니다 (가짜 엡손 제어기로 본 것이고, 같은 코드 길이라 두산도 같을 것으로 봅니다. 두산으로는 확인하지 않았습니다).
- 시험: 2026-12-20, 가짜 제어기(epson_link sim, 실제 로봇 아님)로 연결, 범위 안으로, 조그 실시간, 재생(MoveJ, MoveL), 재생 중 정지를 확인했습니다. 두산 로봇과 실제 엡손 로봇으로는 시험하지 않았습니다. epson_ls6b602s (LS6) 로봇 파일은 고치지 않았습니다 (실물 확인 전).

## 바꾼 곳

### R1 연동 방식 판별 (두산 + 엡손)

바꾸기 전:

```js
const HELPER = 'http://127.0.0.1:8770'; let logEl = null;
```

바꾼 뒤:

```js
const HELPER = 'http://127.0.0.1:8770'; let logEl = null;
/* 엡손 Remote Ethernet: PC 도우미 epson_link helper 가 같은 주소에서 줄 명령(PING·STATUS·GETJ·GETX·MJ·LJ·RECOVER·MOTOR·STOP)을 받는다 (12/20) */
const isLive = c => !!c && (c.type === 'doosan-drl-line-v2' || c.type === 'epson-remote-eth-v1'), isEpson = c => !!c && c.type === 'epson-remote-eth-v1';
```

### R2 연결: 엡손도 받기

바꾸기 전:

```js
async connect(mode, ip, port) { if (!R.comm || R.comm.type !== 'doosan-drl-line-v2') return T(
```

바꾼 뒤:

```js
async connect(mode, ip, port) { if (!isLive(R.comm)) return T(
```

### R3 연결: 도우미의 답을 기록 창에 남기기 (엡손 도우미는 포장 자세·보기 전용 같은 안내를 답에 담는다)

바꾸기 전:

```js
const r = await Helper.open(ip, port); if (r.slice(0, 2) !== 'OK') return T(
```

바꾼 뒤:

```js
const r = await Helper.open(ip, port); log('← ' + r); if (r.slice(0, 2) !== 'OK') return T(
```

### R4 연결: 도우미에 닿지 않을 때 엡손용 안내

바꾸기 전:

```js
catch (e) { return T('PC 도우미(127.0.0.1:8770)에 닿지 않습니다. sw_robot_link.exe 가 켜져 있어야 합니다.
```

바꾼 뒤:

```js
catch (e) { if (isEpson(R.comm)) return T('PC 도우미(127.0.0.1:8770)에 닿지 않습니다. PC 에서 epson_link.exe helper --live 가 켜져 있어야 합니다. 크롬이 로컬 네트워크 기기 허용을 물으면 허용하십시오. 모의 로봇으로는 바로 시험할 수 있습니다.', 'Cannot reach the PC helper (127.0.0.1:8770). Start "epson_link.exe helper --live" on the PC and allow the local network prompt in Chrome. The mock robot works right away.');
      return T('PC 도우미(127.0.0.1:8770)에 닿지 않습니다. sw_robot_link.exe 가 켜져 있어야 합니다.
```

### R5 연결: PING 답이 다를 때 엡손은 받은 답(까닭)을 보여 주기

바꾸기 전:

```js
if (r !== 'OK PONG') { this.connected = false; return T('서버 무응답: DRL 서버가
```

바꾼 뒤:

```js
if (r !== 'OK PONG') { this.connected = false; if (isEpson(R.comm)) return T('제어기 응답 이상: ', 'Unexpected controller reply: ') + r; return T('서버 무응답: DRL 서버가
```

### R6 모의 로봇: 6축이 아닌 로봇의 MJ·LJ 와 엡손 줄 명령

바꾸기 전:

```js
    if (line.slice(0, 2) === 'MJ' || line.slice(0, 2) === 'ML') { const v = nf(line.slice(2)); if (v.length < 6 || v.some(isNaN)) return 'ERR format';
```

바꾼 뒤:

```js
    if (line === 'STATUS') return 'OK ' + T('모의 로봇', 'mock robot'); if (line === 'RECOVER') return 'OK DONE'; if (line.slice(0, 5) === 'MOTOR') return 'OK MOTOR';
    if (nJ() !== 6 && (line.slice(0, 2) === 'MJ' || line.slice(0, 2) === 'LJ')) { const v = nf(line.slice(2)), n = nJ(); if (v.length < n || v.some(isNaN)) return 'ERR format'; return this.move(v.slice(0, n), Math.min(line[0] === 'M' && v[n] > 0 ? v[n] : 30, c.jVelMax || 60)); }
    if (line.slice(0, 2) === 'MJ' || line.slice(0, 2) === 'ML') { const v = nf(line.slice(2)); if (v.length < 6 || v.some(isNaN)) return 'ERR format';
```

### R7 이동: 엡손의 직선 이동은 LJ (관절 값으로 준 목표까지 직선)

바꾸기 전:

```js
robot = Link.send(type === 'L' ? 'ML ' + poseOf(q).map(f3).join(',')
```

바꾼 뒤:

```js
robot = Link.send(type === 'L' && isEpson(c) ? 'LJ ' + q.map(f3).join(',') + ',' + f1(Math.min(v || m.lv, c.lVelMax || 1000)) + ',' + f1(m.la) : type === 'L' ? 'ML ' + poseOf(q).map(f3).join(',')
```

### R12 정지: 정지를 누른 뒤 남은 점으로 다시 출발하지 않게 (모든 로봇 공통, 12/20 시험에서 발견)

바꾸기 전:

```js
  stop() { this.jog = null; if (!this.connected) return; log('→ STOP'); this.tr.stop(); },
```

바꾼 뒤:

```js
  /* 12/20: 정지를 누르면 진행 중이던 이동의 답이 올 때까지, 그리고 그 뒤 0.6초 동안 새 이동을 보내지 않는다.
     전에는 stopFlag 가 0.3초 뒤 풀려서, 로봇의 정지 답이 늦으면 재생이 다음 점으로 다시 출발했다 (robot play·궤적 재생은 stopFlag 도 보지 않았다) */
  hold() { this.halt = true; clearTimeout(this.haltT); this.haltT = setTimeout(() => { this.halt = false; }, 600); },
  stop() { this.jog = null; if (!this.connected) return; this.halt = true; clearTimeout(this.haltT); const rel = () => this.hold(); this.queue.then(rel, rel); log('→ STOP'); this.tr.stop(); },
```

### R13 이동: 정지 중에는 출발하지 않기

바꾸기 전:

```js
async function goTo(q, type, v, pt) { if (playing) return false; playing = true; stopFlag = false; let robot = null;
```

바꾼 뒤:

```js
async function goTo(q, type, v, pt) { if (playing) return false; if (Link.connected && Link.halt) return false; playing = true; stopFlag = false; let robot = null;
```

### R14 이동: 로봇이 이동을 마치지 못했으면(정지·거절) 재생을 멈추고 까닭을 보여 주기

바꾸기 전:

```js
: v); if (robot) await robot; playing = false; return ok; }
```

바꾼 뒤:

```js
: v); let done = ok; if (robot) { const rr = await robot; if (rr !== 'OK DONE') { done = false; Link.hold(); if (rr && rr !== 'OK STOP') tell(T('로봇이 이동을 마치지 못했습니다: ', 'The robot did not finish the move: ') + rr); } } playing = false; return done; }
```

### R8 실시간 연동 창: 엡손도 열기

바꾸기 전:

```js
  const c = R.comm || {}; if (c.type !== 'doosan-drl-line-v2') { body.append(row('note', esc(c.note ||
```

바꾼 뒤:

```js
  const c = R.comm || {}; if (!isLive(c)) { body.append(row('note', esc(c.note ||
```

### R9 실시간 연동 창: 엡손 단추 (제어기 상태, 범위 안으로, 모터 끄기)

바꾸기 전:

```js
use the E-stop for an immediate stop.'), true); }, 'stop'));
  const l1 = document.createElement('label'); l1.className = 'ck'; l1.append(ckj,
```

바꾼 뒤:

```js
use the E-stop for an immediate stop.'), true); }, 'stop'));
  if (isEpson(c)) { const shown = r => setMsg(m, r || T('응답 없음', 'no reply'), !r || r.slice(0, 2) !== 'OK');
    const readJ = async () => { const j = await Link.send('GETJ'); if (j && j[0] === 'J') { const v = j.slice(1).replace(/,/g, ' ').trim().split(/\s+/).map(Number); if (v.length === nJ()) { setQ(v, true); ghostPose(v); Link.jog = null; } } };
    bs.append(btn(T('제어기 상태', 'Controller status'), async () => { if (!need()) return; shown(await Link.send('STATUS')); }),
      btn(T('범위 안으로 (포장 자세)', 'Into range (shipping pose)'), () => { if (!need()) return; conf.hidden = false; conf.innerHTML = ''; conf.append(document.createTextNode(T('상자에서 막 꺼낸 로봇은 팔이 동작 범위 밖에 있어 다른 이동이 거절됩니다. 범위 밖 관절을 범위 안으로 몇 도 옮깁니다(속도 1 %). 로봇 주변을 정리했고 비상정지 단추에 손이 닿습니까?', 'A robot fresh out of the box sits outside its motion range, so other moves are refused. This moves the out-of-range joints a few degrees into range (speed 1 %). Is the area clear and the E-stop within reach?')));
        const b2 = row('bs'); b2.append(btn(T('예, 옮깁니다', 'Yes, move'), async () => { conf.hidden = true; setMsg(m, T('옮기는 중… (오래 켜지 않은 로봇은 모터 충전에 약 2분)', 'Moving… (a robot left off for long charges for about 2 minutes first)')); const r = await Link.send('RECOVER'); await readJ(); shown(r); }, 'pri'), btn(T('아니오', 'No'), () => { conf.hidden = true; })); conf.append(b2); }),
      btn(T('모터 끄기', 'Motors off'), async () => { if (!need()) return; shown(await Link.send('MOTOR OFF')); })); }
  const l1 = document.createElement('label'); l1.className = 'ck'; l1.append(ckj,
```

### R10 통신 프로그램 창: 엡손 안내

바꾸기 전:

```js
  if (c.type === 'doosan-drl-line-v2') body.append(row('note', T('PC 쪽은 sw_robot_link.exe(Rust)가
```

바꾼 뒤:

```js
  if (isEpson(c)) body.append(row('note', T('엡손은 로봇에 넣을 통신 프로그램이 없습니다. 제어기의 Remote Ethernet(포트 5000)을 켜고 Control Device 를 Remote Ethernet 으로 한 뒤, PC 에서 epson_link.exe helper --live 를 켭니다. 주소 127.0.0.1:8770.', 'EPSON needs no program on the robot. Enable Remote Ethernet (port 5000) with Control Device = Remote Ethernet on the controller, then start "epson_link.exe helper --live" on the PC at 127.0.0.1:8770.')));
  if (c.type === 'doosan-drl-line-v2') body.append(row('note', T('PC 쪽은 sw_robot_link.exe(Rust)가
```

### R11 SPEL+ 프로그램: 제어기 좌표로 돌려서 내기 (모델 정면 +X = 제어기 +Y)

바꾸기 전:

```js
    const xy = q => { const fq = flangeM(q).elements, u = q[0] + q[1] + q[3]; return 'XY(' + f3(fq[12]) + ', ' + f3(fq[13]) + ', ' + f3(-q[2]) + ', ' + f3(u) + ') ' + (q[1] >= 0 ? '/R' : '/L'); };
```

바꾼 뒤:

```js
    /* 12/20 실물 확인: 이 모델은 정면이 +X(J1 0°)이고 엡손 제어기는 정면이 +Y(J1 90°)다. 로봇 파일의 ctrlYaw(도)만큼 Z 로 돌려 제어기 좌표로 낸다 */
    const cyw = R.ctrlYaw || 0, cc = Math.cos(cyw * D), cs = Math.sin(cyw * D);
    const xy = q => { const fq = flangeM(q).elements, u0 = q[0] + q[1] + q[3] + cyw, u = u0 > 360 ? u0 - 360 : u0; return 'XY(' + f3(fq[12] * cc - fq[13] * cs) + ', ' + f3(fq[12] * cs + fq[13] * cc) + ', ' + f3(-q[2]) + ', ' + f3(u) + ') ' + (q[1] >= 0 ? '/R' : '/L'); };
    if (cyw) L.splice(1, 0, "' frame: controller (" + T('모델 +X = 로봇 정면 = 제어기 +Y, 돌린 각 ', 'model +X = robot front = controller +Y, yaw ') + cyw + ')');
```

### M1 로봇 파일 ext/robot/models/epson_t6b602s.Robot_SW

- `"home":[0,0,0,0],` 뒤에 `"ctrlYaw":90,` 을 넣음 (모델 정면 +X 를 제어기 좌표로 돌리는 각).
- comm 을 바꿈.

바꾸기 전:

```json
"comm":{"type":"epson-spel-text","note":"엡손은 아직 실시간 연동이 없습니다. 티칭 포인트를 SPEL+ 프로그램 글로 만들어 EPSON RC+ 에 붙여 넣습니다.","programName":"","program":""}
```

바꾼 뒤:

```json
"comm":{"type":"epson-remote-eth-v1","ip":"192.168.0.1","port":5000,"jogVel":10,"jogAcc":60,"jVelMax":30,"lVelMax":100,"programName":"","program":"","note":"제어기에서 Remote Ethernet(포트 5000)을 켜고 Control Device 를 Remote Ethernet 으로 한 뒤, PC 에서 epson_link.exe helper --live 를 켭니다. 줄 명령: PING, STATUS, GETJ, GETX, MJ, LJ, RECOVER, MOTOR, STOP. 속도는 도우미가 저전력·상한(기본 10 %)으로 다시 줄입니다."}
```
