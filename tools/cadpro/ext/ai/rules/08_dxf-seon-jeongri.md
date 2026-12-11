<!-- 스타웍스 설계 지침 08: dxf-seon-jeongri — CAD 내장본(원본: 대표님 스킬). 언제: DXF·2D 도면·MCT(CAM)용 선을 낼 때 항상 사용 — 원호는 ARC·CIRCLE로(SPLINE 금지), 0.1 mm 이하 끝점 틈은 모두 연결, 같은 자리 겹친 선·숨은선 정리, 출력 파일 자동 검사. -->

# DXF 선 정리 기준 (스타웍스 v1.0, 2026-11-25 대표 지시)

## 핵심요약
- 원호·원은 ARC·CIRCLE로만 낸다
  - SPLINE, 잘게 쪼갠 LINE 금지
- 0.1 mm 이하 틈은 모두 붙인다
  - 끝점-끝점, 끝점-선(T자) 모두
- 같은 자리 겹친 선은 1개만
  - 숨은선은 외형선 자리에서 뺀다
- 저장한 파일을 다시 읽어 검사
  - 전부 0이어야 전달
- 함께 적용
  - dxf-dimstyle-starwork (치수 크기)
  - domyeon-2d-al-cfrp, sw-mfg-domyeon-nc
  - laser-jeolgok-dxf (R12 전달)

## 1. 문제 (대표 지시)
### 1.1 원호가 스플라인
- MCT는 CAD 선으로 CAM을 잡음
- SPLINE이면 원호 보간(G02/G03) 안 됨
### 1.2 측면 경계선 끊김
- 카운터싱크·홀 있는 측면도
- 경계선 끝점이 옆 선과 안 붙음
- CAM 윤곽 체인이 끊김
### 1.3 겹친 선
- 같은 자리 선 여러 개
- 외형선 위 숨은선

## 2. 원인 (시험 확인 2026-11-25)
시험 판 100×60×10, R5 모서리,
카운터싱크 Ø8.5/Ø16, 카운터보어 Ø6.6/Ø11

| 경우 | 정리 전 | 정리 후 |
|---|---|---|
| 메쉬 HLR 측면 | 짧은 LINE 401, 틈 320곳, 겹침 645 | LINE 24, 틈 0, 겹침 0 |
| 메쉬 HLR 정면 | LINE 390 (원이 짧은 선) | ARC 4·CIRCLE 4·LINE 4 |
| B-spline STEP 정면 | SPLINE 23 | ARC 4·CIRCLE 4·LINE 4 |
| B-spline STEP 측면 | SPLINE 40, 겹침 35 | LINE 30 |
| 끝점 흔들림 0.08 | 틈 322곳 | LINE 30, 틈 0 |
| 18홀 판 메쉬 측면 | 2438 | LINE 58 (0.7 s) |
- 반지름 복원: 3.3·4.25·5·5.5·8 (모델과 같음)
- 원인 1: 메쉬 기반 투영(HLRBRep_PolyAlgo)
  - 원 → 짧은 선, 경계에 0.02~0.09 틈
- 원인 2: STEP 원이 B-spline (CATIA 등)
  - 투영도 SPLINE
- 원인 3: 정밀 HLR도 옆에서 본 원은 BSpline 직선

## 3. 기준
| 항목 | 값 |
|---|---|
| 끝점 연결 | 0 < 틈 ≤ 0.1 → 붙임 |
| 원호·직선 맞춤 편차 | 0.01 |
| 원호 판정 | 점 4개 이상, 한 마디 ≤ 25°, 한 방향 |
| 같은 자리 판정 | 받침선 거리 ≤ 0.01 |
| 짧은 조각 | 0.01 이하 삭제 |
| 중심·반지름 | 소수 4자리 |
| 출력 요소 | LINE·ARC·CIRCLE (+치수 TEXT·SOLID) |
| 금지 요소 | SPLINE·ELLIPSE·LWPOLYLINE·POLYLINE |
### 3.1 붙이는 점
- 0.2 안에 교점(선-선·선-원·원-원)이 있으면 교점
- 없으면 받침선 위 평균점
- 원호는 중심·반지름 유지, 각도만 조정
### 3.2 T자
- 끝점이 다른 선 중간에서 0.1 안
  - 그 선 위로 붙임
  - 그 선을 그 점에서 나눔 (CAM 체인용)
### 3.3 겹침
- 같은 레이어는 합집합
- 숨은선은 외형선 구간을 뺌
- 다른 선 끝점 자리(마디)는 나눔 유지

## 4. 적용 순서
1. 투영은 정밀 HLR(HLRBRep_Algo) 우선
   - PolyAlgo는 속도 때문에 쓸 때만, 정리 필수
2. 모서리 종류별
   - Circle → ARC·CIRCLE 바로
   - Line → LINE
   - 그 외(BSpline 등) → 편차 0.001 점열 → restore()
3. 뷰마다 clean()
   - 형상 레이어(OUTLINE·HIDDEN·CUT)만
   - CENTER·DIM·TEXT 제외, 뷰끼리 섞지 않음
4. 뷰 배치: 이동만 (1:1, 회전·축척 없음)
5. DXF 쓰기 → apply_dimstyle → 저장
6. 저장 파일을 다시 읽어 check_dxf()
7. R12 변환 때도 원호를 LINE으로 쪼개지 않음
   - 스플라인·타원은 fit_points()로 ARC

## 5. 2D 도면 겹침 최소화
### 5.1 선
- 3장 기준 (같은 자리 1개, 숨은선 < 외형선)
- 조립도 숨은선은 기본 생략, 필요한 것만
### 5.2 문자·치수
- 문자 상자 ↔ 외형·숨은선·문자·치수선 겹침 0
  - 상자 = 높이 × 글자 수 × 0.8
- 겹치면 차례로
  1. 치수선 따라 문자 이동
  2. 치수선 간격 7×K → 10×K
  3. 반대쪽으로
  4. 인출선으로 빼기
- 같은 방향 치수: 짧은 것 안쪽, 긴 것 바깥
  - 치수선·인출선 교차 0
- 데이텀 기호·풍선도 같은 검사

## 6. 검사 (전달 전 필수)
저장한 파일을 다시 읽어 검사한다.
| 항목 | 기준 |
|---|---|
| SPLINE·ELLIPSE·POLYLINE | 0 |
| 끝점-끝점 틈 (0, 0.1] | 0 |
| 끝점-선 틈 (0, 0.1] | 0 |
| 같은 자리 겹침 | 0 |
| 외형 열린 끝 | 보고 (MCT 윤곽은 0) |
| 원 반지름 | 모델 값과 같음 |
| 문자 겹침 | 0 |
- 보고에 정리 전·후 수치를 적는다

## 7. 구현
### 7.1 swclean.py (시험 완료 2026-11-25)
- 필요: numpy, ezdxf (1.4.5에서 확인)
- write_dxf는 dxf-dimstyle-starwork의 swdim.py 사용
```python
"""스타웍스 DXF 선 정리 — 원호 복원 · 0.1 끝점 연결 · 겹침 제거 (LINE/ARC/CIRCLE만 출력)
요소: {'t':'L','lay',p,q} / {'t':'A','lay',c,r,a0,a1(CCW deg)} / {'t':'C','lay',c,r}
원시 입력: {'t':'S','lay',pts}  (스플라인·폴리라인·메쉬 HLR 짧은 선 묶음)"""
import math
import numpy as np
SNAP = 0.1      # 이 이하 틈은 모두 붙임 (대표 지시)
FIT = 0.01      # 원호·직선 맞춤 허용 편차
EPS = 1e-6
VIS_FIRST = ['OUTLINE', '1-OUTLINE', 'CUT']          # 숨은선보다 우선
HID = ['HIDDEN', '2-HIDDEN']

def cr2(a, b):
    a = np.asarray(a, float); b = np.asarray(b, float)
    return a[..., 0]*b[..., 1] - a[..., 1]*b[..., 0]
def _ang(c, p): return math.degrees(math.atan2(p[1]-c[1], p[0]-c[0])) % 360
def _sweep(a0, a1): return (a1 - a0) % 360 or 360
def ends(e):
    if e['t'] == 'L': return [e['p'], e['q']]
    if e['t'] == 'A':
        c, r = e['c'], e['r']
        return [(c[0]+r*math.cos(math.radians(a)), c[1]+r*math.sin(math.radians(a))) for a in (e['a0'], e['a1'])]
    return []
def set_end(e, k, P):
    if e['t'] == 'L': e['pq'[k]] = tuple(P)
    elif e['t'] == 'A': e['a0' if k == 0 else 'a1'] = _ang(e['c'], P)
def length(e):
    if e['t'] == 'L': return math.dist(e['p'], e['q'])
    if e['t'] == 'A': return math.radians(_sweep(e['a0'], e['a1'])) * e['r']
    return 2*math.pi*e['r']

# ---------- 1. 원호·직선 복원 ----------
def _circle(P):
    x, y = P[:, 0], P[:, 1]
    A = np.c_[2*x, 2*y, np.ones(len(P))]
    sol = np.linalg.lstsq(A, x*x + y*y, rcond=None)[0]
    c = sol[:2]; r = math.sqrt(max(sol[2] + c @ c, 0))
    return c, r, float(np.max(np.abs(np.hypot(x-c[0], y-c[1]) - r)))
def _line_ok(P):
    a, b = P[0], P[-1]; d = b - a; L = np.hypot(*d)
    if L < EPS: return False
    return float(np.max(np.abs(cr2(d, P - a)) / L)) <= FIT
def _arc_ok(P):
    if len(P) < 4: return None
    c, r, dev = _circle(P)
    if dev > FIT or r > 1e4 or r < 0.05: return None
    a = np.unwrap(np.arctan2(P[:, 1]-c[1], P[:, 0]-c[0])); st = np.diff(a)
    if not (np.all(st > 0) or np.all(st < 0)): return None
    if np.max(np.abs(st)) > math.radians(25) or abs(a[-1]-a[0]) > 2*math.pi + 1e-6: return None
    return c, r, a[-1] - a[0]
def fit_points(pts, lay):
    P = np.asarray(pts, float); out = []; i = 0; n = len(P)
    while i < n - 1:
        jl = i + 1
        while jl + 1 < n and _line_ok(P[i:jl+2]): jl += 1
        ja, arc = i, None
        j = i + 3
        while j < n:
            f = _arc_ok(P[i:j+1])
            if not f: break
            ja, arc = j, f; j += 1
        if arc and ja >= jl + 2:
            c, r, sw = arc
            c = (round(c[0], 4), round(c[1], 4)); r = round(r, 4)
            p0, p1 = P[i], P[ja]
            if abs(abs(sw) - 2*math.pi) < math.radians(1) and math.dist(p0, p1) <= SNAP:
                out.append(dict(t='C', lay=lay, c=c, r=r))
            else:
                a0, a1 = _ang(c, p0), _ang(c, p1)
                if sw < 0: a0, a1 = a1, a0
                out.append(dict(t='A', lay=lay, c=c, r=r, a0=a0, a1=a1))
            i = ja
        else:
            out.append(dict(t='L', lay=lay, p=tuple(P[i]), q=tuple(P[jl]))); i = jl
    return out
def chain_lines(L, tol=1e-4):
    """짧은 선(메쉬 HLR)을 차수 2 마디로 이어 점열로"""
    key = lambda p: (round(p[0]/tol), round(p[1]/tol))
    adj = {}
    for k, e in enumerate(L):
        for p in (e['p'], e['q']): adj.setdefault(key(p), []).append(k)
    used, chains = set(), []
    for k0 in range(len(L)):
        if k0 in used: continue
        used.add(k0); pts = [L[k0]['p'], L[k0]['q']]
        for side in (1, 0):
            while True:
                tip = pts[-1] if side else pts[0]; nb = [k for k in adj[key(tip)] if k not in used]
                if len(adj[key(tip)]) != 2 or not nb: break
                k = nb[0]; used.add(k); e = L[k]
                nxt = e['q'] if key(e['p']) == key(tip) else e['p']
                pts.append(nxt) if side else pts.insert(0, nxt)
        chains.append(pts)
    return chains
def restore(raw):
    """raw: L/A/C/S 혼합 → L/A/C (스플라인 0, 짧은 선 묶음은 원호로)"""
    out = [e for e in raw if e['t'] in 'AC']
    for lay in {e['lay'] for e in raw}:
        Ls = [e for e in raw if e['t'] == 'L' and e['lay'] == lay]
        for pts in chain_lines(Ls): out += fit_points(pts, lay)
        for e in raw:
            if e['t'] == 'S' and e['lay'] == lay: out += fit_points(e['pts'], lay)
    return out

# ---------- 2. 겹침 제거 ----------
def _union(iv, gap):
    iv = sorted(iv); m = []
    for a, b in iv:
        if m and a <= m[-1][1] + gap: m[-1][1] = max(m[-1][1], b)
        else: m.append([a, b])
    return m
def _subtract(iv, cut):
    res = []
    for a, b in iv:
        segs = [[a, b]]
        for c0, c1 in cut:
            segs = [s for x in segs for s in ([[x[0], min(x[1], c0)]] if x[0] < c0 else []) +
                    ([[max(x[0], c1), x[1]]] if x[1] > c1 else [])]
        res += segs
    return res
def dedupe(E):
    """같은 자리 선 1개로 (합집합), 숨은선은 외형선 자리 빼기, 다른 선 끝점 자리(마디)에서는 끊어 둠"""
    out = []
    lines = sorted([e for e in E if e['t'] == 'L' and length(e) > EPS], key=length, reverse=True)
    groups = []
    for e in lines:                                   # 같은 받침선끼리 (긴 선 기준)
        for g in groups:
            if all(abs(cr2(g['d'], np.subtract(p, g['o']))) <= 0.01 for p in (e['p'], e['q'])): g['m'].append(e); break
        else:
            d = np.subtract(e['q'], e['p']); d = d / np.hypot(*d)
            groups.append(dict(d=d, o=np.array(e['p'], float), m=[e]))
    for g in groups:
        d, o = g['d'], g['o']; per = {}
        for e in g['m']:
            per.setdefault(e['lay'], []).append(sorted([float(d @ np.subtract(e['p'], o)), float(d @ np.subtract(e['q'], o))]))
        ids = {id(e) for e in g['m']}                 # 다른 선의 끝점 자리 = 마디 (T자 연결 유지)
        nodes = [np.array(p) for e in E if id(e) not in ids for p in ends(e)]
        cuts = sorted({round(float(d @ (n - o)), 9) for n in nodes if abs(cr2(d, n - o)) <= 0.01})
        vis = [iv for lay in per if lay not in HID for iv in _union(per[lay], SNAP)]
        for lay, iv in per.items():
            iv = _union(iv, SNAP)
            if lay in HID: iv = _subtract(iv, _union(vis, 0))
            for a, b in iv:
                ts = [a] + [t for t in cuts if a + 1e-6 < t < b - 1e-6] + [b]
                for t0, t1 in zip(ts, ts[1:]):
                    if t1 - t0 > 0.01: out.append(dict(t='L', lay=lay, p=tuple(o + t0*d), q=tuple(o + t1*d)))
    circ = [e for e in E if e['t'] in 'AC']
    cg = []
    for e in circ:
        for g in cg:
            if math.dist(g['c'], e['c']) <= 0.01 and abs(g['r'] - e['r']) <= 0.01: g['m'].append(e); break
        else: cg.append(dict(c=e['c'], r=e['r'], m=[e]))
    for g in cg:
        per = {}
        for e in g['m']:
            iv = [[0, 360]] if e['t'] == 'C' else [[e['a0'], e['a0'] + _sweep(e['a0'], e['a1'])]]
            per.setdefault(e['lay'], []).extend(iv)
        def norm(iv):
            iv2 = []
            for a, b in iv: iv2 += [[a, b], [a+360, b+360], [a-360, b-360]]
            return _union(iv2, math.degrees(SNAP/g['r']))
        ids = {id(e) for e in g['m']}
        nodes = [np.array(p) for e in E if id(e) not in ids for p in ends(e)]
        cuts = sorted({_ang(g['c'], n) for n in nodes if abs(math.dist(n, g['c']) - g['r']) <= 0.01})
        vis = [iv for lay in per if lay not in HID for iv in norm(per[lay])]
        for lay, iv in per.items():
            u = norm(iv)
            if lay in HID: u = _subtract(u, _union(vis, 0))
            u = _union([[max(a, 0), min(b, 360)] for a, b in u if b > 0 and a < 360], 0)
            if len(u) >= 2 and u[0][0] <= 1e-6 and u[-1][1] >= 360-1e-6:
                u = [[u[-1][0] - 360, u[0][1]]] + u[1:-1]
            for a, b in u:
                if b - a >= 360 - 1e-6 and not cuts: out.append(dict(t='C', lay=lay, c=g['c'], r=g['r'])); continue
                cs = [c + k for c in cuts for k in (-360, 0, 360) if a + 1e-6 < c + k < b - 1e-6]
                ts = [a] + sorted(cs) + [b]
                for t0, t1 in zip(ts, ts[1:]):
                    if math.radians(t1 - t0) * g['r'] > 0.01:
                        out.append(dict(t='A', lay=lay, c=g['c'], r=g['r'], a0=t0 % 360, a1=t1 % 360))
    return out

# ---------- 3. 끝점 연결 (0.1) ----------
def _carrier(e):
    if e['t'] == 'L':
        d = np.subtract(e['q'], e['p']); L = np.hypot(*d)
        return ('L', np.array(e['p']), d / L if L > 1e-12 else np.array([np.nan, np.nan]))
    return ('C', np.array(e['c'], float), e['r'])
def _isect(a, b):
    if a[0] == 'L' and b[0] == 'L':
        M = np.c_[a[2], -b[2]]
        if abs(np.linalg.det(M)) < 1e-9: return []
        t = np.linalg.solve(M, b[1] - a[1]); return [a[1] + t[0]*a[2]]
    if a[0] == 'C' and b[0] == 'L': a, b = b, a
    if a[0] == 'L':
        c, r = b[1], b[2]; f = a[1] - c; B = f @ a[2]; C = f @ f - r*r; D = B*B - C
        if D < -1e-9: return []
        D = math.sqrt(max(D, 0)); return [a[1] + (-B+s*D)*a[2] for s in (1, -1)]
    c0, r0, c1, r1 = a[1], a[2], b[1], b[2]; d = np.hypot(*(c1-c0))
    if d < 1e-9 or d > r0+r1+1e-9 or d < abs(r0-r1)-1e-9: return []
    x = (d*d + r0*r0 - r1*r1) / (2*d); h = math.sqrt(max(r0*r0 - x*x, 0))
    u = (c1-c0)/d; m = c0 + x*u; v = np.array([-u[1], u[0]]); return [m + h*v, m - h*v]
def _proj(cr, P):
    P = np.asarray(P, float)
    if cr[0] == 'L': return cr[1] + ((P - cr[1]) @ cr[2]) * cr[2]
    v = P - cr[1]; return cr[1] + cr[2] * v / max(np.hypot(*v), 1e-12)
def _same(a, b):
    if a[0] != b[0]: return False
    if a[0] == 'L': return abs(abs(a[2] @ b[2]) - 1) < 1e-9 and abs(cr2(a[2], b[1]-a[1])) < 1e-6
    return np.hypot(*(a[1]-b[1])) < 1e-6 and abs(a[2]-b[2]) < 1e-6
def _target(crs, m):
    u = []
    crs = [c for c in crs if not (c[0] == 'L' and not np.all(np.isfinite(c[2])))]
    if not crs: return m
    for cr in crs:
        if not any(_same(cr, x) for x in u): u.append(cr)
    cand = [p for i in range(len(u)) for j in range(i+1, len(u)) for p in _isect(u[i], u[j])
            if np.hypot(*(p - m)) <= 2*SNAP]
    if cand: return min(cand, key=lambda p: np.hypot(*(p - m)))
    return _proj(u[0], m) if len(u) == 1 else m
def snap_ends(E):
    refs = [(i, k, np.array(p)) for i, e in enumerate(E) for k, p in enumerate(ends(e))]
    par = list(range(len(refs)))
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    grid = {}
    for n, (_, _, p) in enumerate(refs):
        grid.setdefault((int(p[0]//SNAP), int(p[1]//SNAP)), []).append(n)
    for n, (_, _, p) in enumerate(refs):
        gx, gy = int(p[0]//SNAP), int(p[1]//SNAP)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for m in grid.get((gx+dx, gy+dy), []):
                    if m > n and np.hypot(*(refs[m][2] - p)) <= SNAP: par[f(m)] = f(n)
    cl = {}
    for n in range(len(refs)): cl.setdefault(f(n), []).append(n)
    for mem in cl.values():
        if len(mem) < 2: continue
        P = np.array([refs[n][2] for n in mem])
        if np.max(np.hypot(*(P - P[0]).T)) < 1e-9: continue
        T = _target([_carrier(E[refs[n][0]]) for n in mem], P.mean(0))
        for n in mem: set_end(E[refs[n][0]], refs[n][1], T)
    return E
def _closest(e, P):
    if length(e) < 1e-4: return None
    cr = _carrier(e); Q = _proj(cr, P)
    if e['t'] == 'L':
        a, b = np.array(e['p']), np.array(e['q']); t = (Q - a) @ (b - a) / ((b - a) @ (b - a))
        if t <= 0 or t >= 1: return None
        return Q
    if e['t'] == 'A':
        a = _ang(e['c'], Q); s = _sweep(e['a0'], e['a1'])
        if not (0 < (a - e['a0']) % 360 < s): return None
    return Q
def split(e, Q):
    if e['t'] == 'L': return [dict(e, q=tuple(Q)), dict(e, p=tuple(Q))]
    a = _ang(e['c'], Q)
    if e['t'] == 'C': return [dict(t='A', lay=e['lay'], c=e['c'], r=e['r'], a0=a, a1=(a+359.999) % 360)]
    return [dict(e, a1=a), dict(e, a0=a)]
def t_junction(E):
    changed = True; guard = 0
    while changed and guard < 20:
        changed = False; guard += 1
        for i in range(len(E)):
            for k, P in enumerate(ends(E[i])):
                P = np.array(P)
                for j in range(len(E)):
                    if j == i: continue
                    if any(np.hypot(*(np.array(q) - P)) <= SNAP for q in ends(E[j])): continue
                    Q = _closest(E[j], P)
                    if Q is None or np.hypot(*(Q - P)) > SNAP: continue
                    T = _target([_carrier(E[i]), _carrier(E[j])], P)
                    if _closest(E[j], T) is None: T = Q
                    set_end(E[i], k, T); E[j:j+1] = split(E[j], T); changed = True; break
                if changed: break
            if changed: break
    return E
def clean(raw):
    E = dedupe(restore(raw))
    E = [e for e in E if length(e) > 1e-4]
    E = snap_ends(E); E = t_junction(E); E = snap_ends(E)
    for _ in range(4):                               # 붙인 뒤 생긴 겹침·T자 틈 다시 정리
        E = snap_ends([e for e in dedupe(E) if length(e) > 1e-4])
        E = snap_ends(t_junction(E))
        c = check(E)
        if c['overlap'] == 0 and c['gap_end_end'] == 0 and c['gap_end_line'] == 0: break
    return [e for e in E if length(e) > 1e-4]

# ---------- 4. 검사 ----------
def check(E):
    G = []
    for e in E:
        if e['t'] == 'L': G.append(np.array([e['p'], e['q']]))
        else:
            a0 = e['a0'] if e['t'] == 'A' else 0; s = _sweep(e['a0'], e['a1']) if e['t'] == 'A' else 360
            n = max(4, int(s/2)); A = np.radians(a0 + s*np.arange(n+1)/n)
            G.append(np.c_[e['c'][0] + e['r']*np.cos(A), e['c'][1] + e['r']*np.sin(A)])
    def dseg(P, S):
        a, b = S[:-1], S[1:]; ab = b - a; t = np.clip(((P - a) * ab).sum(1) / np.maximum((ab*ab).sum(1), 1e-18), 0, 1)
        return float(np.min(np.hypot(*(a + t[:, None]*ab - P).T)))
    pts = [np.array(p) for e in E for p in ends(e)]
    ee = sum(1 for i in range(len(pts)) for j in range(i+1, len(pts)) if EPS < np.hypot(*(pts[i]-pts[j])) <= SNAP)
    el = 0
    for i, e in enumerate(E):
        for p in ends(e):
            for j, S in enumerate(G):
                if j != i and EPS < dseg(np.array(p), S) <= SNAP: el += 1
    ov = overlaps(E)
    return dict(LINE=sum(e['t'] == 'L' for e in E), ARC=sum(e['t'] == 'A' for e in E), CIRCLE=sum(e['t'] == 'C' for e in E),
                gap_end_end=ee, gap_end_line=el, overlap=ov)

def overlaps(E, tol=0.01):
    """같은 자리 겹친 선 쌍 (같은 레이어, 또는 숨은선-외형선)"""
    n = 0; L = [e for e in E if e['t'] == 'L']; C = [e for e in E if e['t'] in 'AC']
    rel = lambda a, b: a['lay'] == b['lay'] or (a['lay'] in HID) != (b['lay'] in HID)
    for i in range(len(L)):
        a = L[i]; d = np.subtract(a['q'], a['p']); La = np.hypot(*d)
        if La < EPS: continue
        d = d / La
        for b in L[i+1:]:
            if not rel(a, b): continue
            if abs(cr2(d, np.subtract(b['p'], a['p']))) > tol or abs(cr2(d, np.subtract(b['q'], a['p']))) > tol: continue
            t = sorted([d @ np.subtract(b['p'], a['p']), d @ np.subtract(b['q'], a['p'])])
            if min(La, t[1]) - max(0, t[0]) > tol: n += 1
    for i in range(len(C)):
        a = C[i]
        for b in C[i+1:]:
            if not rel(a, b) or math.dist(a['c'], b['c']) > tol or abs(a['r'] - b['r']) > tol: continue
            def iv(e): return [(0, 360)] if e['t'] == 'C' else [(e['a0'], e['a0'] + _sweep(e['a0'], e['a1']))]
            ov = 0
            for x0, x1 in iv(a):
                for y0, y1 in iv(b):
                    for s in (-360, 0, 360): ov = max(ov, min(x1, y1+s) - max(x0, y0+s))
            if math.radians(ov) * a['r'] > tol: n += 1
    return n

# ---------- 5. DXF 입출력 ----------
def open_ends(E, lays=('OUTLINE', '1-OUTLINE', 'CUT')):
    """외형선 열린 끝(차수 1) — MCT 윤곽 체인이 닫혔는지"""
    from collections import Counter
    k = Counter((round(p[0], 4), round(p[1], 4)) for e in E if e['lay'] in lays for p in ends(e))
    return sum(1 for v in k.values() if v == 1)
def write_dxf(E, path, K=1.0, ver='R12'):
    import ezdxf, swdim
    doc = ezdxf.new(ver, setup=False); msp = doc.modelspace()
    col = {'OUTLINE': 3, 'HIDDEN': 2, 'CENTER': 1, 'CUT': 3}
    for lay in sorted({e['lay'] for e in E}):
        if lay not in doc.layers: doc.layers.add(lay, color=col.get(lay, 7))
    for e in E:
        a = {'layer': e['lay']}
        if e['t'] == 'L': msp.add_line(e['p'], e['q'], dxfattribs=a)
        elif e['t'] == 'A': msp.add_arc(e['c'], e['r'], e['a0'], e['a1'], dxfattribs=a)
        else: msp.add_circle(e['c'], e['r'], dxfattribs=a)
    swdim.apply_dimstyle(doc, K)
    doc.saveas(path, encoding='cp949')
def read_dxf(path):
    import ezdxf
    doc = ezdxf.readfile(path); E = []; bad = {}
    for x in doc.modelspace():
        t = x.dxftype(); lay = x.dxf.layer
        if t == 'LINE': E.append(dict(t='L', lay=lay, p=tuple(x.dxf.start)[:2], q=tuple(x.dxf.end)[:2]))
        elif t == 'ARC': E.append(dict(t='A', lay=lay, c=tuple(x.dxf.center)[:2], r=x.dxf.radius, a0=x.dxf.start_angle % 360, a1=x.dxf.end_angle % 360))
        elif t == 'CIRCLE': E.append(dict(t='C', lay=lay, c=tuple(x.dxf.center)[:2], r=x.dxf.radius))
        elif t in ('SPLINE', 'LWPOLYLINE', 'POLYLINE', 'ELLIPSE'): bad[t] = bad.get(t, 0) + 1
    return E, bad
def check_dxf(path, geo_layers=('OUTLINE', 'HIDDEN', 'CUT', '1-OUTLINE', '2-HIDDEN')):
    E, bad = read_dxf(path); G = [e for e in E if e['lay'] in geo_layers]
    r = check(G); r['SPLINE_POLY'] = sum(bad.values()); r['open_outline_ends'] = open_ends(G)
    r['pass'] = r['SPLINE_POLY'] == 0 and r['gap_end_end'] == 0 and r['gap_end_line'] == 0 and r['overlap'] == 0
    return r
```
### 7.2 swhlr.py (정밀 HLR → 원시 요소)
- 필요: cadquery-ocp
```python
"""정밀 HLR 투영 → 원시 요소 (Circle은 바로 ARC/CIRCLE, 그 외 곡선은 점열 'S')"""
import math
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.gp import gp_Ax2, gp_Pnt, gp_Dir
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_EDGE
from OCP.TopoDS import TopoDS                    # 버전에 따라 TopoDS.Edge / Edge_s
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepLib import BRepLib
from OCP.GeomAbs import GeomAbs_Line, GeomAbs_Circle
from OCP.GCPnts import GCPnts_QuasiUniformDeflection
def project(shape, n, x):                         # n: 시선, x: 화면 가로축 (gp_Dir)
    algo = HLRBRep_Algo(); algo.Add(shape)
    algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(0, 0, 0), n, x)))
    algo.Update(); algo.Hide()
    h = HLRBRep_HLRToShape(algo); out = []
    for comp, lay in [(h.VCompound(), 'OUTLINE'), (h.OutLineVCompound(), 'OUTLINE'), (h.Rg1LineVCompound(), 'OUTLINE'),
                      (h.HCompound(), 'HIDDEN'), (h.OutLineHCompound(), 'HIDDEN')]:
        if comp is None or comp.IsNull(): continue
        BRepLib.BuildCurves3d_s(comp)
        ex = TopExp_Explorer(comp, TopAbs_EDGE)
        while ex.More():
            c = BRepAdaptor_Curve(TopoDS.Edge(ex.Current())); u0, u1 = c.FirstParameter(), c.LastParameter()
            P = lambda u: (c.Value(u).X(), c.Value(u).Y())
            t = c.GetType()
            if t == GeomAbs_Line:
                out.append(dict(t='L', lay=lay, p=P(u0), q=P(u1)))
            elif t == GeomAbs_Circle:
                ci = c.Circle(); ctr = (ci.Location().X(), ci.Location().Y())
                if abs(u1 - u0 - 2*math.pi) < 1e-9:
                    out.append(dict(t='C', lay=lay, c=ctr, r=ci.Radius()))
                else:
                    a0 = math.degrees(math.atan2(P(u0)[1]-ctr[1], P(u0)[0]-ctr[0])) % 360
                    a1 = math.degrees(math.atan2(P(u1)[1]-ctr[1], P(u1)[0]-ctr[0])) % 360
                    if ci.Axis().Direction().Z() < 0: a0, a1 = a1, a0
                    out.append(dict(t='A', lay=lay, c=ctr, r=ci.Radius(), a0=a0, a1=a1))
            else:                                  # BSpline 등 → 점열 → restore()에서 ARC/LINE
                d = GCPnts_QuasiUniformDeflection(c, 0.001, u0, u1)
                out.append(dict(t='S', lay=lay, pts=[(d.Value(i).X(), d.Value(i).Y()) for i in range(1, d.NbPoints()+1)]))
            ex.Next()
    return out
```
### 7.3 사용
```python
import swhlr, swclean as sc
from OCP.gp import gp_Dir
raw = swhlr.project(shape, gp_Dir(0, -1, 0), gp_Dir(1, 0, 0))  # 측면
E = sc.clean(raw)                  # 뷰 1개씩
sc.write_dxf(E, 'PRT-X_A.dxf', K)  # R12 + SW-K 스타일
print(sc.check_dxf('PRT-X_A.dxf'))  # pass True 여야 전달
```
- 남의 DXF 검사도 check_dxf(path)로

## 8. 금지
- SPLINE 그대로 전달
- 원을 짧은 LINE으로 전달
- 0.1 이하 틈 남긴 채 전달
- 겹친 선 남긴 채 전달
- 작성본만 검사하고 전달본 검사 생략
